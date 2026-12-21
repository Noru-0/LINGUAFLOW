import { NextResponse } from 'next/server'
import { requireSpeakingUser, apiError } from '@/lib/speaking/api-auth'
import {
  appendSessionTurn,
  getOwnedSession,
  getSessionTargetSenses,
  getSpeakingTopicById,
  getUserPreferences,
  listSessionTurns,
  updateSessionLifecycle,
} from '@/lib/speaking/repository'
import { getConversationProvider } from '@/lib/speaking/providers'

export const dynamic = 'force-dynamic'

export async function POST(
  req: Request,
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

    if (session.status === 'completed') {
      return apiError('SESSION_COMPLETED', 'Session is already finalized.', 409)
    }

    const body = await req.json()
    const action: 'answer' | 'hint' | 'repeat' =
      body.action === 'hint' || body.action === 'repeat' ? body.action : 'answer'
    const transcriptText = typeof body.transcriptText === 'string' ? body.transcriptText.trim() : ''
    const durationSeconds = typeof body.durationSeconds === 'number' ? body.durationSeconds : undefined

    if (action === 'answer' && !transcriptText) {
      return apiError(
        'EMPTY_TRANSCRIPT',
        'No speech was detected. Please try speaking again or type your response.',
        400
      )
    }

    if (durationSeconds !== undefined) {
      await updateSessionLifecycle(user.userId, session.id, {
        status: 'active',
        durationSeconds,
      })
    }

    let userTurn = null
    if (action === 'answer') {
      userTurn = await appendSessionTurn({
        sessionId: session.id,
        speaker: 'user',
        transcriptText,
        transcriptStatus: 'final',
        promptId: typeof body.promptId === 'string' ? body.promptId : null,
        metadata: {
          inputMethod: body.inputMethod === 'text' ? 'text' : 'voice',
        },
      })
    }

    const [turns, targetSenses, topic, prefs] = await Promise.all([
      listSessionTurns(session.id),
      getSessionTargetSenses(session.id),
      session.topicId ? getSpeakingTopicById(session.topicId) : Promise.resolve(null),
      getUserPreferences(user.userId),
    ])

    const maxSeconds = (session.voiceConfig.maxSessionMinutes || 10) * 60
    const elapsedSeconds = durationSeconds ?? session.durationSeconds ?? 0
    const remainingSeconds = Math.max(0, maxSeconds - elapsedSeconds)

    const conversationProvider = getConversationProvider()
    const reply = await conversationProvider.generateReply({
      sessionId: session.id,
      topic,
      mode: session.mode,
      persona: session.persona,
      correctionPolicy: session.voiceConfig.correctionPolicy || prefs.correctionPolicy,
      learnerLevel: prefs.preferredLevel,
      turns,
      targetSenses: targetSenses.map((s) => ({
        senseId: s.senseId,
        term: s.targetWord,
        intendedDefinition: s.intendedDefinition,
      })),
      remainingSeconds,
      userAction: action,
    })

    // Hint requests are text-only helper suggestions and should not pollute conversation turns
    if (action === 'hint') {
      return NextResponse.json({
        userTurn: null,
        aiTurn: null,
        shouldWrapUp: false,
        hintText: reply.hintText || reply.replyText,
      })
    }

    const aiTurn = await appendSessionTurn({
      sessionId: session.id,
      speaker: 'ai',
      transcriptText: reply.replyText,
      promptId: reply.suggestedFollowUpPromptId || null,
      metadata: {
        provider: reply.provider,
        model: reply.model,
        action,
        shouldWrapUp: reply.shouldWrapUp,
      },
    })

    return NextResponse.json({
      userTurn,
      aiTurn,
      shouldWrapUp: reply.shouldWrapUp,
      hintText: reply.hintText,
    })
  } catch (err) {
    console.error('[POST /api/speaking/sessions/:id/turns] Error:', err)
    return apiError('TURN_PERSIST_FAILED', 'Could not process speaking turn. Your transcript is preserved locally.', 500)
  }
}
