import { NextResponse } from 'next/server'
import { db, isPostgresDb } from '@/lib/db'
import {
  users,
  decks,
  reviewLogs,
  userStreaks,
  speakingSubmissions,
  translationParagraphSubmissions,
  speakingPrompts,
  translationParagraphs,
  translationLogs,
  translationPrompts,
} from '@/lib/db/schema'
import { eq, desc, sql } from 'drizzle-orm'
import { verifyAdminSession, unauthorizedAdminResponse } from '@/lib/auth/admin'

export const dynamic = 'force-dynamic'

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { isAdmin } = await verifyAdminSession()
  if (!isAdmin) {
    return unauthorizedAdminResponse()
  }

  try {
    const { id: userId } = await params

    // 1. Fetch User Profile (only needed columns, never passwordHash)
    const foundUsers = await db
      .select({
        id: users.id,
        name: users.name,
        email: users.email,
        role: users.role,
        createdAt: users.createdAt,
      })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1)
    const user = foundUsers[0]

    if (!user) {
      return NextResponse.json({ success: false, error: 'Không tìm thấy người dùng!' }, { status: 404 })
    }

    // 2. Single aggregated SQL query for all counts & memory stages (avoids loading thousands of rows into JS)
    const aggQuery = sql`
      SELECT
        (SELECT count(*) FROM decks WHERE user_id = ${userId}) AS total_decks,
        (SELECT count(*) FROM card_srs_states WHERE user_id = ${userId}) AS srs_total,
        (SELECT count(*) FROM card_srs_states WHERE user_id = ${userId} AND COALESCE(repetition, 0) = 0) AS srs_new,
        (SELECT count(*) FROM card_srs_states WHERE user_id = ${userId} AND COALESCE(repetition, 0) > 0 AND COALESCE(interval, 0) < 2) AS srs_learning,
        (SELECT count(*) FROM card_srs_states WHERE user_id = ${userId} AND COALESCE(repetition, 0) > 0 AND COALESCE(interval, 0) >= 2 AND COALESCE(interval, 0) < 30) AS srs_consolidating,
        (SELECT count(*) FROM card_srs_states WHERE user_id = ${userId} AND COALESCE(repetition, 0) > 0 AND COALESCE(interval, 0) >= 30) AS srs_mastered,
        (SELECT count(*) FROM review_logs WHERE user_id = ${userId}) AS total_card_reviews,
        (SELECT count(*) FROM review_logs WHERE user_id = ${userId} AND rating >= 3) AS correct_card_reviews,
        (SELECT count(*) FROM translation_logs WHERE user_id = ${userId}) AS total_sentence_logs,
        (SELECT COALESCE(SUM(CASE WHEN is_correct THEN 1 ELSE 0 END), 0) FROM translation_logs WHERE user_id = ${userId}) AS correct_sentence_logs,
        (SELECT count(*) FROM translation_paragraph_submissions WHERE user_id = ${userId}) AS total_paragraph_subs,
        (SELECT count(*) FROM speaking_submissions WHERE user_id = ${userId}) AS total_speaking_subs
    `
    const aggRows: any = isPostgresDb()
      ? await db.execute(aggQuery).catch(() => [])
      : await db.all(aggQuery).catch(() => [])
    const agg = (Array.isArray(aggRows) ? aggRows[0] : aggRows?.rows?.[0]) || {}

    const totalCards = Number(agg.srs_total ?? 0)
    const srsNew = Number(agg.srs_new ?? 0)
    const srsLearning = Number(agg.srs_learning ?? 0)
    const srsConsolidating = Number(agg.srs_consolidating ?? 0)
    const srsMastered = Number(agg.srs_mastered ?? 0)

    const memoryStages = {
      new: { count: srsNew, percentage: totalCards > 0 ? Math.round((srsNew / totalCards) * 100) : 0 },
      learning: { count: srsLearning, percentage: totalCards > 0 ? Math.round((srsLearning / totalCards) * 100) : 0 },
      consolidating: { count: srsConsolidating, percentage: totalCards > 0 ? Math.round((srsConsolidating / totalCards) * 100) : 0 },
      mastered: { count: srsMastered, percentage: totalCards > 0 ? Math.round((srsMastered / totalCards) * 100) : 0 },
    }

    const totalCardReviews = Number(agg.total_card_reviews ?? 0)
    const correctCardReviews = Number(agg.correct_card_reviews ?? 0)
    const totalSentenceLogs = Number(agg.total_sentence_logs ?? 0)
    const correctSentenceLogs = Number(agg.correct_sentence_logs ?? 0)
    const totalParagraphSubs = Number(agg.total_paragraph_subs ?? 0)
    const totalSpeakingSubs = Number(agg.total_speaking_subs ?? 0)

    const totalCompletedTurns = totalCardReviews + totalSentenceLogs
    const totalCorrectTurns = correctCardReviews + correctSentenceLogs
    const accuracyRate =
      totalCompletedTurns > 0 ? parseFloat(((totalCorrectTurns / totalCompletedTurns) * 100).toFixed(1)) : 0.0

    // 3. Fetch bounded recent details sequentially on the warm connection (fast, zero pool contention)
    const streakRow = await db
      .select()
      .from(userStreaks)
      .where(eq(userStreaks.userId, userId))
      .limit(1)
      .catch(() => [])
    const streak = streakRow[0] || { currentStreak: 0, longestStreak: 0, lastActivityDate: null }

    const userDecks = await db
      .select({
        id: decks.id,
        title: decks.title,
        description: decks.description,
        isPublic: decks.isPublic,
        createdAt: decks.createdAt,
      })
      .from(decks)
      .where(eq(decks.userId, userId))
      .orderBy(desc(decks.createdAt))
      .limit(50)
      .catch(() => [])

    const sentenceLogs = await db
      .select({
        id: translationLogs.id,
        userSubmission: translationLogs.userSubmission,
        isCorrect: translationLogs.isCorrect,
        matchedCanonical: translationLogs.matchedCanonical,
        createdAt: translationLogs.createdAt,
        vietnameseText: translationPrompts.vietnameseText,
        grammarCategory: translationPrompts.grammarCategory,
      })
      .from(translationLogs)
      .leftJoin(translationPrompts, eq(translationLogs.promptId, translationPrompts.id))
      .where(eq(translationLogs.userId, userId))
      .orderBy(desc(translationLogs.createdAt))
      .limit(30)
      .catch(() => [])

    const speakingSubs = await db
      .select({
        id: speakingSubmissions.id,
        promptId: speakingSubmissions.promptId,
        transcribedText: speakingSubmissions.transcribedText,
        estimatedBand: speakingSubmissions.estimatedBand,
        coherenceFeedback: speakingSubmissions.coherenceFeedback,
        lexicalFeedback: speakingSubmissions.lexicalFeedback,
        grammarFeedback: speakingSubmissions.grammarFeedback,
        improvedVersion: speakingSubmissions.improvedVersion,
        createdAt: speakingSubmissions.createdAt,
        questionPrompt: speakingPrompts.questionPrompt,
        topic: speakingPrompts.topic,
        part: speakingPrompts.part,
      })
      .from(speakingSubmissions)
      .leftJoin(speakingPrompts, eq(speakingSubmissions.promptId, speakingPrompts.id))
      .where(eq(speakingSubmissions.userId, userId))
      .orderBy(desc(speakingSubmissions.createdAt))
      .limit(20)
      .catch(() => [])

    const paragraphSubs = await db
      .select({
        id: translationParagraphSubmissions.id,
        userTranslation: translationParagraphSubmissions.userTranslation,
        overallFeedback: translationParagraphSubmissions.overallFeedback,
        estimatedCefr: translationParagraphSubmissions.estimatedCefr,
        createdAt: translationParagraphSubmissions.createdAt,
        subTopic: translationParagraphs.subTopic,
        vietnameseParagraph: translationParagraphs.vietnameseParagraph,
      })
      .from(translationParagraphSubmissions)
      .leftJoin(translationParagraphs, eq(translationParagraphSubmissions.paragraphId, translationParagraphs.id))
      .where(eq(translationParagraphSubmissions.userId, userId))
      .orderBy(desc(translationParagraphSubmissions.createdAt))
      .limit(20)
      .catch(() => [])

    const recentReviewLogs = await db
      .select()
      .from(reviewLogs)
      .where(eq(reviewLogs.userId, userId))
      .orderBy(desc(reviewLogs.createdAt))
      .limit(15)
      .catch(() => [])

    return NextResponse.json({
      success: true,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role || (user.email === 'admin@linguaflow.com' ? 'admin' : 'user'),
        createdAt: user.createdAt,
      },
      streak,
      overview: {
        totalDecks: Number(agg.total_decks ?? userDecks.length),
        totalSrsCardsTracked: totalCards,
        accuracyRate,
        totalCompletedTurns,
        singleSentence: {
          total: totalSentenceLogs,
          correct: correctSentenceLogs,
        },
        paragraph: {
          total: totalParagraphSubs,
        },
        speaking: {
          total: totalSpeakingSubs,
        },
        memoryStages,
      },
      decks: userDecks,
      speakingSubmissions: speakingSubs,
      paragraphSubmissions: paragraphSubs,
      sentenceLogs,
      recentReviewLogs,
    })
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 })
  }
}
