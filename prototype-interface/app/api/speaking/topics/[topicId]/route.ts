import { NextResponse } from 'next/server'
import { requireSpeakingUser, apiError } from '@/lib/speaking/api-auth'
import {
  fetchUserVocabularyCardsForSenses,
  getSpeakingTopicById,
  listUserSessions,
} from '@/lib/speaking/repository'
import { attachTopicUserStatus } from '@/lib/speaking/domain/recommendations'

export const dynamic = 'force-dynamic'

export async function GET(
  _req: Request,
  context: { params: Promise<{ topicId: string }> }
) {
  const { user, errorResponse } = await requireSpeakingUser()
  if (errorResponse) return errorResponse

  try {
    const { topicId } = await context.params
    const topic = await getSpeakingTopicById(topicId)
    if (!topic) {
      return apiError('TOPIC_NOT_FOUND', 'Speaking topic not found.', 404)
    }

    const [sessions, candidateSenses] = await Promise.all([
      listUserSessions(user.userId, 50),
      fetchUserVocabularyCardsForSenses(user.userId, undefined, 12),
    ])

    const [enriched] = attachTopicUserStatus([topic], sessions)
    const topicSessions = sessions.filter((s) => s.topicId === topic.id).slice(0, 5)

    return NextResponse.json({
      topic: enriched,
      recentTopicSessions: topicSessions,
      availableVocabularySenses: candidateSenses,
    })
  } catch (err) {
    console.error('[GET /api/speaking/topics/:topicId] Error:', err)
    return apiError('TOPIC_DETAIL_FAILED', 'Could not load topic details.', 500)
  }
}
