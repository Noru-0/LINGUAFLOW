import { NextResponse } from 'next/server'
import { requireSpeakingUser, apiError } from '@/lib/speaking/api-auth'
import {
  appendSessionTurn,
  createSpeakingSession,
  getOwnedSession,
  getSessionTargetSenses,
  listSessionTurns,
} from '@/lib/speaking/repository'

export const dynamic = 'force-dynamic'

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { user, errorResponse } = await requireSpeakingUser()
  if (errorResponse) return errorResponse

  try {
    const { id } = await context.params
    const original = await getOwnedSession(user.userId, id)
    if (!original) {
      return apiError('SESSION_NOT_FOUND', 'Original speaking session not found.', 404)
    }

    const body = await req.json().catch(() => ({}))
    const turns = await listSessionTurns(original.id)
    const targetSenses = await getSessionTargetSenses(original.id)

    let retryPromptText =
      typeof body.promptText === 'string' && body.promptText.trim()
        ? body.promptText.trim()
        : ''

    if (!retryPromptText && typeof body.turnId === 'string') {
      const targetIdx = turns.findIndex((t) => t.id === body.turnId)
      if (targetIdx > 0) {
        const prevAi = [...turns.slice(0, targetIdx)].reverse().find((t) => t.speaker === 'ai')
        if (prevAi) retryPromptText = prevAi.transcriptText
      }
    }

    if (!retryPromptText) {
      const firstAi = turns.find((t) => t.speaker === 'ai')
      retryPromptText =
        firstAi?.transcriptText ||
        `Let's retry practicing "${original.topicTitle || 'your previous topic'}". Share your improved answer!`
    }

    const retrySession = await createSpeakingSession({
      userId: user.userId,
      topicId: original.topicId,
      topicTitle: `Retry: ${original.topicTitle || 'Speaking Practice'}`,
      mode: original.mode,
      persona: original.persona,
      voiceConfig: original.voiceConfig,
      contentVersion: original.contentVersion,
      targetSenses: targetSenses.map((s) => ({
        senseId: s.senseId,
        term: s.targetWord,
        intendedDefinition: s.intendedDefinition,
      })),
      retryOfSessionId: original.id,
      retryPromptText,
    })

    const openingTurn = await appendSessionTurn({
      sessionId: retrySession.id,
      speaker: 'ai',
      transcriptText: `Let's retry this question with a stronger, clearer answer: ${retryPromptText}`,
      metadata: { isRetryOpening: true, retryOfSessionId: original.id },
    })

    return NextResponse.json(
      {
        session: retrySession,
        openingTurn,
      },
      { status: 201 }
    )
  } catch (err) {
    console.error('[POST /api/speaking/sessions/:id/retry] Error:', err)
    return apiError('RETRY_CREATE_FAILED', 'Could not create retry session.', 500)
  }
}
