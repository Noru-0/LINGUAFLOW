import { NextResponse } from 'next/server'
import { requireSpeakingUser, apiError } from '@/lib/speaking/api-auth'
import { checkSpeakingRateLimit } from '@/lib/speaking/rate-limit'
import {
  appendSessionTurn,
  createSpeakingSession,
  fetchUserVocabularyCardsForSenses,
  getSpeakingTopicById,
  getUserPreferences,
  listUserSessions,
} from '@/lib/speaking/repository'
import { getConversationProvider, getSpeakingLimits } from '@/lib/speaking/providers'
import { SPEAKING_CONTENT_VERSION } from '@/lib/speaking/content/starter-topics'
import type {
  SpeakingCorrectionPolicy,
  SpeakingMode,
  SpeakingTutorPersona,
} from '@/lib/speaking/domain/types'

export const dynamic = 'force-dynamic'

const VALID_MODES = new Set<SpeakingMode>(['general', 'ielts', 'roleplay', 'debate'])
const VALID_PERSONAS = new Set<SpeakingTutorPersona>([
  'friendly',
  'patient',
  'examiner',
  'conversation_partner',
])
const VALID_CORRECTION = new Set<SpeakingCorrectionPolicy>([
  'after_each_answer',
  'session_end',
  'on_request',
])

export async function GET() {
  const { user, errorResponse } = await requireSpeakingUser()
  if (errorResponse) return errorResponse

  try {
    const sessions = await listUserSessions(user.userId, 50)
    return NextResponse.json({ sessions })
  } catch (err) {
    console.error('[GET /api/speaking/sessions] Error:', err)
    return apiError('SESSIONS_LOAD_FAILED', 'Could not load speaking sessions.', 500)
  }
}

export async function POST(req: Request) {
  const { user, errorResponse } = await requireSpeakingUser()
  if (errorResponse) return errorResponse

  const rate = checkSpeakingRateLimit(`create_session:${user.userId}`, 20, 60_000)
  if (!rate.allowed) {
    return apiError('RATE_LIMITED', 'Too many speaking sessions created. Please wait a moment.', 429, {
      retryAfterSeconds: rate.retryAfterSeconds,
    })
  }

  try {
    const body = await req.json()
    const prefs = await getUserPreferences(user.userId)
    const limits = getSpeakingLimits()

    const topicId: string | null = typeof body.topicId === 'string' && body.topicId.trim() ? body.topicId.trim() : null
    const topic = topicId ? await getSpeakingTopicById(topicId) : null
    if (topicId && !topic) {
      return apiError('TOPIC_NOT_FOUND', 'Selected speaking topic was not found.', 404)
    }

    const mode: SpeakingMode = VALID_MODES.has(body.mode)
      ? body.mode
      : topic?.mode || 'general'
    const persona: SpeakingTutorPersona = VALID_PERSONAS.has(body.persona)
      ? body.persona
      : prefs.defaultPersona
    const correctionPolicy: SpeakingCorrectionPolicy = VALID_CORRECTION.has(body.correctionPolicy)
      ? body.correctionPolicy
      : prefs.correctionPolicy

    const requestedSenseIds: string[] = Array.isArray(body.targetSenseIds)
      ? body.targetSenseIds.filter((s: unknown): s is string => typeof s === 'string').slice(0, 8)
      : []

    const targetSenses =
      requestedSenseIds.length > 0
        ? await fetchUserVocabularyCardsForSenses(user.userId, requestedSenseIds, 8)
        : []

    const maxSessionMinutes = Math.min(
      limits.maxSessionMinutes,
      Math.max(3, Number(body.maxSessionMinutes || topic?.estimatedMinutes || limits.defaultSessionMinutes))
    )

    const session = await createSpeakingSession({
      userId: user.userId,
      topicId: topic?.id || null,
      topicTitle: topic?.title || (typeof body.customTitle === 'string' && body.customTitle.trim() ? body.customTitle.trim() : 'Free English Conversation'),
      mode,
      persona,
      voiceConfig: {
        lang: 'en-US',
        rate: Number(body.speakingSpeed || prefs.speakingSpeed || 1.0),
        correctionPolicy,
        audioStorageConsent:
          body.audioStorageConsent !== undefined
            ? Boolean(body.audioStorageConsent)
            : prefs.audioStorageConsent,
        maxSessionMinutes,
      },
      contentVersion: topic?.contentVersion || SPEAKING_CONTENT_VERSION,
      targetSenses,
    })

    // Generate opening AI tutor turn
    const conversationProvider = getConversationProvider()
    const opening = await conversationProvider.generateReply({
      sessionId: session.id,
      topic,
      mode,
      persona,
      correctionPolicy,
      learnerLevel: prefs.preferredLevel,
      turns: [],
      targetSenses,
      remainingSeconds: maxSessionMinutes * 60,
      userAction: 'start',
    })

    const openingTurn = await appendSessionTurn({
      sessionId: session.id,
      speaker: 'ai',
      transcriptText: opening.replyText,
      promptId: opening.suggestedFollowUpPromptId || topic?.prompts[0]?.id || null,
      metadata: {
        provider: opening.provider,
        model: opening.model,
        isOpening: true,
      },
    })

    return NextResponse.json(
      {
        session,
        openingTurn,
        targetSenses,
        topic,
      },
      { status: 201 }
    )
  } catch (err) {
    console.error('[POST /api/speaking/sessions] Error:', err)
    return apiError('SESSION_CREATE_FAILED', 'Could not create speaking session.', 500)
  }
}
