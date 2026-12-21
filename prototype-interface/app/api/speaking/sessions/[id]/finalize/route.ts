import { NextResponse } from 'next/server'
import { requireSpeakingUser, apiError } from '@/lib/speaking/api-auth'
import { checkSpeakingRateLimit } from '@/lib/speaking/rate-limit'
import {
  getOwnedSession,
  getSessionFeedback,
  getSessionTargetSenses,
  getUserPreferences,
  listSessionTurns,
  saveSessionFeedback,
  saveTargetSenseOutcomes,
  updateSessionLifecycle,
} from '@/lib/speaking/repository'
import { getEvaluationProvider } from '@/lib/speaking/providers'
import { validateEvaluationResult } from '@/lib/speaking/domain/evidence-validator'

export const dynamic = 'force-dynamic'

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { user, errorResponse } = await requireSpeakingUser()
  if (errorResponse) return errorResponse

  const rate = checkSpeakingRateLimit(`finalize:${user.userId}`, 15, 60_000)
  if (!rate.allowed) {
    return apiError('RATE_LIMITED', 'Too many evaluation requests. Please wait a moment.', 429, {
      retryAfterSeconds: rate.retryAfterSeconds,
    })
  }

  try {
    const { id } = await context.params
    const session = await getOwnedSession(user.userId, id)
    if (!session) {
      return apiError('SESSION_NOT_FOUND', 'Speaking session not found.', 404)
    }

    // Idempotent finalization: if already completed and feedback exists, return existing result
    if (session.status === 'completed') {
      const [existingFeedback, turns, targetSenses] = await Promise.all([
        getSessionFeedback(session.id),
        listSessionTurns(session.id),
        getSessionTargetSenses(session.id),
      ])
      if (existingFeedback && existingFeedback.evaluationStatus === 'completed') {
        return NextResponse.json({
          session,
          turns,
          feedback: existingFeedback,
          targetSenses,
          idempotentReplay: true,
        })
      }
    }

    let durationSeconds = session.durationSeconds
    try {
      const body = await req.json()
      if (typeof body?.durationSeconds === 'number' && body.durationSeconds >= 0) {
        durationSeconds = Math.round(body.durationSeconds)
      }
    } catch {
      // Body is optional
    }

    const endedAt = session.endedAt || new Date().toISOString()
    if (!durationSeconds) {
      const startMs = new Date(session.startedAt).getTime()
      const endMs = new Date(endedAt).getTime()
      durationSeconds = Math.max(1, Math.round((endMs - startMs) / 1000))
    }

    // Step 1: Persist completed lifecycle first so transcript is NEVER lost if evaluation fails
    await updateSessionLifecycle(user.userId, session.id, {
      status: 'completed',
      endedAt,
      durationSeconds,
    })

    const [turns, targetSenses, prefs] = await Promise.all([
      listSessionTurns(session.id),
      getSessionTargetSenses(session.id),
      getUserPreferences(user.userId),
    ])

    // Step 2: Run separate post-session evidence-based evaluation
    try {
      const evaluator = getEvaluationProvider()
      const result = await evaluator.evaluate({
        sessionId: session.id,
        topicTitle: session.topicTitle || 'English Speaking Practice',
        mode: session.mode,
        learnerLevel: prefs.preferredLevel,
        turns,
        targetSenses: targetSenses.map((s) => ({
          senseId: s.senseId,
          term: s.targetWord,
          intendedDefinition: s.intendedDefinition,
        })),
        hasValidatedAudioAssessment: false,
      })

      const savedFeedback = await saveSessionFeedback(session.id, result.evaluation, 'completed', null)
      await saveTargetSenseOutcomes(session.id, result.targetSenseOutcomes)
      const updatedTargetSenses = await getSessionTargetSenses(session.id)
      const updatedSession = await getOwnedSession(user.userId, session.id)

      return NextResponse.json({
        session: updatedSession,
        turns,
        feedback: savedFeedback,
        targetSenses: updatedTargetSenses,
        idempotentReplay: false,
      })
    } catch (evalErr: any) {
      console.error('[POST /api/speaking/sessions/:id/finalize] Evaluation error:', evalErr)
      // Preserve transcript and record failed evaluation status so user can retry evaluation later
      const emptyFallback = validateEvaluationResult(
        { summary: 'Evaluation could not be completed. Your transcript is safely saved — click Retry Evaluation.' },
        turns,
        { hasValidatedAudioAssessment: false }
      )
      const failedFeedback = await saveSessionFeedback(
        session.id,
        emptyFallback,
        'failed',
        evalErr?.message || 'Evaluation provider unavailable'
      )
      const updatedSession = await getOwnedSession(user.userId, session.id)
      return NextResponse.json({
        session: updatedSession,
        turns,
        feedback: failedFeedback,
        targetSenses,
      })
    }
  } catch (err) {
    console.error('[POST /api/speaking/sessions/:id/finalize] Error:', err)
    return apiError('FINALIZE_FAILED', 'Could not finalize speaking session.', 500)
  }
}
