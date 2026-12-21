import { NextResponse } from 'next/server'
import { requireSpeakingUser, apiError } from '@/lib/speaking/api-auth'
import { listSpeakingTopics, listUserSessions } from '@/lib/speaking/repository'
import { attachTopicUserStatus, filterSpeakingTopics } from '@/lib/speaking/domain/recommendations'

export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  const { user, errorResponse } = await requireSpeakingUser()
  if (errorResponse) return errorResponse

  try {
    const { searchParams } = new URL(req.url)
    const [allTopics, userSessions] = await Promise.all([
      listSpeakingTopics(),
      listUserSessions(user.userId, 100),
    ])

    const enriched = attachTopicUserStatus(allTopics, userSessions)
    const filtered = filterSpeakingTopics(enriched, {
      categoryId: searchParams.get('category'),
      level: searchParams.get('level'),
      mode: searchParams.get('mode'),
      durationBucket: searchParams.get('duration'),
      status: searchParams.get('status'),
      q: searchParams.get('q'),
    })

    return NextResponse.json({
      topics: filtered,
      total: filtered.length,
    })
  } catch (err) {
    console.error('[GET /api/speaking/topics] Error:', err)
    return apiError('TOPICS_LOAD_FAILED', 'Could not load speaking topics.', 500)
  }
}
