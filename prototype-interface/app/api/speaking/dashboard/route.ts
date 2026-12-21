import { NextResponse } from 'next/server'
import { requireSpeakingUser, apiError } from '@/lib/speaking/api-auth'
import {
  getSpeakingProgressAnalytics,
  getUserPreferences,
  listSpeakingTopics,
  listUserSessions,
  fetchUserVocabularyCardsForSenses,
} from '@/lib/speaking/repository'
import { recommendDailyTopic } from '@/lib/speaking/domain/recommendations'

export const dynamic = 'force-dynamic'

export async function GET() {
  const { user, errorResponse } = await requireSpeakingUser()
  if (errorResponse) return errorResponse

  try {
    const [topics, sessions, preferences, suggestedSenses] = await Promise.all([
      listSpeakingTopics(),
      listUserSessions(user.userId, 50),
      getUserPreferences(user.userId),
      fetchUserVocabularyCardsForSenses(user.userId, undefined, 8),
    ])
    const progress = await getSpeakingProgressAnalytics(user.userId, sessions)

    const dailyTopic = recommendDailyTopic(topics, sessions, preferences.preferredLevel)
    const recentSessions = sessions.slice(0, 5)

    return NextResponse.json({
      dailyTopic,
      preferences,
      stats: {
        dailyGoalMinutes: preferences.dailyGoalMinutes,
        minutesToday: progress.minutesToday,
        totalMinutes: progress.totalMinutes,
        completedSessions: progress.completedSessions,
        currentStreak: progress.currentStreak,
      },
      recentSessions,
      recurringWeaknesses: progress.recurringWeaknesses.slice(0, 3),
      suggestedVocabularySenses: suggestedSenses,
    })
  } catch (err) {
    console.error('[GET /api/speaking/dashboard] Error:', err)
    return apiError('DASHBOARD_LOAD_FAILED', 'Could not load speaking dashboard.', 500)
  }
}
