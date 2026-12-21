import { NextResponse } from 'next/server'
import { requireSpeakingUser, apiError } from '@/lib/speaking/api-auth'
import {
  getOwnedSession,
  getSessionFeedback,
  getSessionTargetSenses,
  getSpeakingTopicById,
  listOwnedAudioAssets,
  listSessionTurns,
  updateSessionLifecycle,
} from '@/lib/speaking/repository'
import { canTransitionSessionStatus } from '@/lib/speaking/domain/state-machine'
import type { SpeakingSessionStatus } from '@/lib/speaking/domain/types'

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

    const [turns, feedback, targetSenses, audioAssets, topic] = await Promise.all([
      listSessionTurns(session.id),
      getSessionFeedback(session.id),
      getSessionTargetSenses(session.id),
      listOwnedAudioAssets(user.userId, session.id),
      session.topicId ? getSpeakingTopicById(session.topicId) : Promise.resolve(null),
    ])

    return NextResponse.json({
      session,
      topic,
      turns,
      feedback,
      targetSenses,
      audioAssets,
    })
  } catch (err) {
    console.error('[GET /api/speaking/sessions/:id] Error:', err)
    return apiError('SESSION_DETAIL_FAILED', 'Could not load speaking session.', 500)
  }
}

export async function PATCH(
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

    const body = await req.json()
    const nextStatus = body.status as SpeakingSessionStatus | undefined
    if (nextStatus && !canTransitionSessionStatus(session.status, nextStatus)) {
      return apiError(
        'INVALID_STATE_TRANSITION',
        `Cannot transition session from ${session.status} to ${nextStatus}.`,
        409
      )
    }

    await updateSessionLifecycle(user.userId, session.id, {
      status: nextStatus,
      durationSeconds:
        typeof body.durationSeconds === 'number' ? body.durationSeconds : undefined,
    })

    const updated = await getOwnedSession(user.userId, session.id)
    return NextResponse.json({ session: updated })
  } catch (err) {
    console.error('[PATCH /api/speaking/sessions/:id] Error:', err)
    return apiError('SESSION_UPDATE_FAILED', 'Could not update speaking session.', 500)
  }
}
