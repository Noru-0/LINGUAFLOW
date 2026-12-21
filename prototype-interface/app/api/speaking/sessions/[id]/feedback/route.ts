import { NextResponse } from 'next/server'
import { requireSpeakingUser, apiError } from '@/lib/speaking/api-auth'
import {
  getOwnedSession,
  getSessionFeedback,
  getSessionTargetSenses,
  getUserPreferences,
  listSessionTurns,
  saveSessionFeedback,
  saveTargetSenseOutcomes,
} from '@/lib/speaking/repository'
import { getEvaluationProvider } from '@/lib/speaking/providers'

export const dynamic = 'force-dynamic'

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { user, errorResponse } = await requireSpeakingUser()
  if (errorResponse) return errorResponse

  try {
    const { id } = await context.params
    const session = await getOwnedSession(user.userId, id)
    if (!session) {
      return apiError('SESSION_NOT_FOUND', 'Speaking session not found.', 404)
    }

    const [feedback, targetSenses] = await Promise.all([
      getSessionFeedback(session.id),
      getSessionTargetSenses(session.id),
    ])

    return NextResponse.json({
      evaluationStatus: feedback?.evaluationStatus || (session.status === 'completed' ? 'queued' : 'queued'),
      feedback,
      targetSenses,
    })
  } catch (err) {
    console.error('[GET /api/speaking/sessions/:id/feedback] Error:', err)
    return apiError('FEEDBACK_LOAD_FAILED', 'Could not load speaking feedback.', 500)
  }
}

/**
 * Allows retrying evaluation on a completed session without repeating the conversation.
 */
export async function POST(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { user, errorResponse } = await requireSpeakingUser()
  if (errorResponse) return errorResponse

  try {
    const { id } = await context.params
    const session = await getOwnedSession(user.userId, id)
    if (!session) {
      return apiError('SESSION_NOT_FOUND', 'Speaking session not found.', 404)
    }

    const [turns, targetSenses, prefs] = await Promise.all([
      listSessionTurns(session.id),
      getSessionTargetSenses(session.id),
      getUserPreferences(user.userId),
    ])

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

    const feedback = await saveSessionFeedback(session.id, result.evaluation, 'completed', null)
    await saveTargetSenseOutcomes(session.id, result.targetSenseOutcomes)
    const updatedTargetSenses = await getSessionTargetSenses(session.id)

    return NextResponse.json({
      feedback,
      targetSenses: updatedTargetSenses,
    })
  } catch (err) {
    console.error('[POST /api/speaking/sessions/:id/feedback] Retry error:', err)
    return apiError('FEEDBACK_RETRY_FAILED', 'Could not re-run evaluation.', 500)
  }
}
