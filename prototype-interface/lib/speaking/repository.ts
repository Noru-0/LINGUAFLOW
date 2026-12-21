import crypto from 'crypto'
import { and, asc, desc, eq, inArray } from 'drizzle-orm'
import { db, getPgClient, isPostgresDb } from '@/lib/db'
import * as sqliteSchema from '@/lib/db/schema'
import * as pgSchema from '@/lib/db/pg_schema'
import { safeJsonParse } from '@/lib/utils'
import { STARTER_SPEAKING_TOPICS, SPEAKING_CONTENT_VERSION, getStarterTopicById } from './content/starter-topics'
import { sortTurnsInOrder } from './domain/recommendations'
import type {
  CriterionSummary,
  PronunciationAssessmentStatus,
  SpeakingAudioAsset,
  SpeakingCorrectionPolicy,
  SpeakingFeedback,
  SpeakingFeedbackItem,
  SpeakingMode,
  SpeakingSession,
  SpeakingSessionStatus,
  SpeakingSessionTargetSense,
  SpeakingTopic,
  SpeakingTurn,
  SpeakingTurnSpeaker,
  SpeakingTutorPersona,
  SpeakingUserPreferences,
  SpeakingVoiceConfig,
} from './domain/types'
import type { ValidatedEvaluationResult } from './domain/evidence-validator'
import type { EvaluatedTargetSense, TargetSenseInput } from './domain/vocabulary-evaluator'
import { getSpeakingLimits } from './providers'

const globalForSpeakingInit = globalThis as unknown as {
  __lfSpeakingPgInitPromise?: Promise<void>
  __lfSpeakingPgReady?: boolean
  __lfSpeakingTopicsCache?: { data: SpeakingTopic[]; expiresAt: number }
}

const PG_SPEAKING_DDL = `
CREATE TABLE IF NOT EXISTS public.speaking_topics (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  category_id TEXT NOT NULL,
  mode TEXT NOT NULL DEFAULT 'general',
  level_min TEXT NOT NULL DEFAULT 'B1',
  level_max TEXT NOT NULL DEFAULT 'B2',
  estimated_minutes INTEGER NOT NULL DEFAULT 6,
  objectives_json TEXT NOT NULL DEFAULT '[]',
  content_version TEXT NOT NULL DEFAULT '1.0.0',
  is_published BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS public.speaking_topic_prompts (
  id TEXT PRIMARY KEY,
  topic_id TEXT NOT NULL REFERENCES public.speaking_topics(id) ON DELETE CASCADE,
  prompt_text TEXT NOT NULL,
  prompt_type TEXT NOT NULL DEFAULT 'main',
  order_index INTEGER NOT NULL DEFAULT 0,
  expected_response_seconds INTEGER DEFAULT 60,
  metadata_json TEXT DEFAULT '{}',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_speaking_topic_prompts_topic
  ON public.speaking_topic_prompts(topic_id, order_index);

CREATE TABLE IF NOT EXISTS public.speaking_sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  topic_id TEXT,
  topic_title TEXT,
  mode TEXT NOT NULL DEFAULT 'general',
  status TEXT NOT NULL DEFAULT 'created',
  persona TEXT NOT NULL DEFAULT 'friendly',
  voice_config_json TEXT NOT NULL DEFAULT '{}',
  started_at TEXT NOT NULL,
  ended_at TEXT,
  duration_seconds INTEGER NOT NULL DEFAULT 0,
  provider TEXT NOT NULL DEFAULT 'browser_web_speech',
  provider_session_id TEXT,
  content_version TEXT NOT NULL DEFAULT '1.0.0',
  retry_of_session_id TEXT,
  retry_prompt_text TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_speaking_sessions_user_started
  ON public.speaking_sessions(user_id, started_at DESC);

CREATE TABLE IF NOT EXISTS public.speaking_turns (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES public.speaking_sessions(id) ON DELETE CASCADE,
  sequence_number INTEGER NOT NULL,
  speaker TEXT NOT NULL,
  transcript_text TEXT NOT NULL,
  transcript_status TEXT NOT NULL DEFAULT 'final',
  started_at TEXT NOT NULL,
  ended_at TEXT,
  audio_asset_id TEXT,
  prompt_id TEXT,
  metadata_json TEXT DEFAULT '{}'
);

CREATE INDEX IF NOT EXISTS idx_speaking_turns_session_seq
  ON public.speaking_turns(session_id, sequence_number ASC);

CREATE TABLE IF NOT EXISTS public.speaking_feedback (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL UNIQUE REFERENCES public.speaking_sessions(id) ON DELETE CASCADE,
  rubric_version TEXT NOT NULL,
  overall_estimate DOUBLE PRECISION,
  estimate_label TEXT NOT NULL DEFAULT 'Practice estimate',
  limitations_json TEXT NOT NULL DEFAULT '[]',
  confidence TEXT NOT NULL DEFAULT 'medium',
  summary TEXT NOT NULL,
  strengths_json TEXT NOT NULL DEFAULT '[]',
  improvements_json TEXT NOT NULL DEFAULT '[]',
  criteria_summaries_json TEXT NOT NULL DEFAULT '[]',
  pronunciation_json TEXT NOT NULL DEFAULT '{}',
  evaluation_status TEXT NOT NULL DEFAULT 'completed',
  error_message TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS public.speaking_feedback_items (
  id TEXT PRIMARY KEY,
  feedback_id TEXT NOT NULL REFERENCES public.speaking_feedback(id) ON DELETE CASCADE,
  criterion TEXT NOT NULL,
  priority TEXT NOT NULL DEFAULT 'medium',
  observation TEXT NOT NULL,
  evidence_turn_id TEXT NOT NULL,
  quote TEXT NOT NULL,
  evidence_start_offset INTEGER,
  evidence_end_offset INTEGER,
  audio_start_ms INTEGER,
  audio_end_ms INTEGER,
  suggested_correction TEXT NOT NULL,
  explanation TEXT NOT NULL,
  practice_tip TEXT NOT NULL,
  confidence TEXT NOT NULL DEFAULT 'medium'
);

CREATE INDEX IF NOT EXISTS idx_speaking_feedback_items_fb
  ON public.speaking_feedback_items(feedback_id);

CREATE TABLE IF NOT EXISTS public.speaking_session_target_senses (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES public.speaking_sessions(id) ON DELETE CASCADE,
  sense_id TEXT NOT NULL,
  target_word TEXT NOT NULL,
  intended_definition TEXT NOT NULL,
  outcome TEXT NOT NULL DEFAULT 'not_used',
  evidence_turn_id TEXT,
  evidence_text TEXT,
  explanation TEXT,
  confidence TEXT NOT NULL DEFAULT 'low',
  evaluation_version TEXT NOT NULL DEFAULT 'speaking-sense-eval-v1.0.0'
);

CREATE INDEX IF NOT EXISTS idx_speaking_target_senses_session
  ON public.speaking_session_target_senses(session_id);

CREATE TABLE IF NOT EXISTS public.speaking_user_preferences (
  user_id TEXT PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  default_persona TEXT NOT NULL DEFAULT 'friendly',
  speaking_speed DOUBLE PRECISION NOT NULL DEFAULT 1.0,
  correction_policy TEXT NOT NULL DEFAULT 'session_end',
  daily_goal_minutes INTEGER NOT NULL DEFAULT 10,
  preferred_level TEXT NOT NULL DEFAULT 'B1',
  audio_storage_consent BOOLEAN NOT NULL DEFAULT FALSE,
  audio_retention_days INTEGER NOT NULL DEFAULT 30,
  show_transcript_default BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS public.speaking_audio_assets (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  session_id TEXT NOT NULL REFERENCES public.speaking_sessions(id) ON DELETE CASCADE,
  turn_id TEXT,
  storage_key TEXT NOT NULL,
  mime_type TEXT NOT NULL DEFAULT 'audio/webm',
  duration_seconds INTEGER NOT NULL DEFAULT 0,
  size_bytes INTEGER NOT NULL DEFAULT 0,
  retention_expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_speaking_audio_user
  ON public.speaking_audio_assets(user_id, session_id);
`

export async function ensureSpeakingTablesReady(): Promise<void> {
  if (!isPostgresDb() || globalForSpeakingInit.__lfSpeakingPgReady) return

  if (!globalForSpeakingInit.__lfSpeakingPgInitPromise) {
    globalForSpeakingInit.__lfSpeakingPgInitPromise = (async () => {
      const client = getPgClient()
      if (!client) return
      try {
        const probe = await client`
          SELECT
            to_regclass('public.speaking_sessions') AS sessions_tbl,
            to_regclass('public.speaking_audio_assets') AS audio_tbl
        `
        const row = probe?.[0]
        if (!row?.sessions_tbl || !row?.audio_tbl) {
          await client.unsafe(PG_SPEAKING_DDL)
          console.log('[SpeakingRepo] Provisioned PostgreSQL speaking tables.')
        }
        globalForSpeakingInit.__lfSpeakingPgReady = true
      } catch (err) {
        globalForSpeakingInit.__lfSpeakingPgInitPromise = undefined
        console.warn('[SpeakingRepo] PostgreSQL speaking table check warning:', err)
      }
    })()
  }

  await globalForSpeakingInit.__lfSpeakingPgInitPromise
}

function getTables() {
  return isPostgresDb() ? pgSchema : sqliteSchema
}

function makeId(prefix: string): string {
  return `${prefix}_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`
}

export function getDefaultPreferences(userId: string): SpeakingUserPreferences {
  const limits = getSpeakingLimits()
  return {
    userId,
    defaultPersona: 'friendly',
    speakingSpeed: 1.0,
    correctionPolicy: 'session_end',
    dailyGoalMinutes: limits.defaultSessionMinutes,
    preferredLevel: 'B1',
    audioStorageConsent: false,
    audioRetentionDays: limits.audioRetentionDays,
    showTranscriptDefault: true,
    updatedAt: new Date().toISOString(),
  }
}

export async function listSpeakingTopics(): Promise<SpeakingTopic[]> {
  const cached = globalForSpeakingInit.__lfSpeakingTopicsCache
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data
  }

  try {
    await ensureSpeakingTablesReady()
    const t = getTables()
    const rows = await db.select().from(t.speakingTopics)
    if (rows && rows.length > 0) {
      const promptRows = await db
        .select()
        .from(t.speakingTopicPrompts)
        .orderBy(asc(t.speakingTopicPrompts.orderIndex))

      const promptsByTopic = new Map<string, any[]>()
      for (const p of promptRows) {
        const list = promptsByTopic.get(p.topicId) || []
        list.push(p)
        promptsByTopic.set(p.topicId, list)
      }

      const mapped: SpeakingTopic[] = rows.map((r: any) => ({
        id: r.id,
        slug: r.slug,
        title: r.title,
        description: r.description,
        categoryId: r.categoryId,
        levelMin: r.levelMin,
        levelMax: r.levelMax,
        estimatedMinutes: r.estimatedMinutes,
        mode: r.mode as SpeakingMode,
        objectives: safeJsonParse<string[]>(r.objectivesJson, []),
        isPublished: Boolean(r.isPublished),
        contentVersion: r.contentVersion || SPEAKING_CONTENT_VERSION,
        prompts: (promptsByTopic.get(r.id) || []).map((p: any) => {
          const meta = safeJsonParse<Record<string, any>>(p.metadataJson, {})
          return {
            id: p.id,
            topicId: p.topicId,
            orderIndex: p.orderIndex,
            promptText: p.promptText,
            promptType: p.promptType,
            expectedResponseSeconds: p.expectedResponseSeconds ?? 60,
            hintOptions: Array.isArray(meta.hintOptions) ? meta.hintOptions : undefined,
          }
        }),
      }))

      globalForSpeakingInit.__lfSpeakingTopicsCache = {
        data: mapped,
        expiresAt: Date.now() + 5 * 60 * 1000,
      }
      return mapped
    }
  } catch (err) {
    console.warn('[SpeakingRepo] Reading speaking_topics fell back to starter seed:', err)
  }

  globalForSpeakingInit.__lfSpeakingTopicsCache = {
    data: STARTER_SPEAKING_TOPICS,
    expiresAt: Date.now() + 5 * 60 * 1000,
  }
  return STARTER_SPEAKING_TOPICS
}

export async function getSpeakingTopicById(topicId: string): Promise<SpeakingTopic | null> {
  const topics = await listSpeakingTopics()
  return topics.find((t) => t.id === topicId || t.slug === topicId) || getStarterTopicById(topicId) || null
}

export async function getUserPreferences(userId: string): Promise<SpeakingUserPreferences> {
  const defaults = getDefaultPreferences(userId)
  try {
    await ensureSpeakingTablesReady()
    const t = getTables()
    const rows = await db
      .select()
      .from(t.speakingUserPreferences)
      .where(eq(t.speakingUserPreferences.userId, userId))
      .limit(1)
    if (!rows || rows.length === 0) return defaults
    const r = rows[0]
    return {
      userId: r.userId,
      defaultPersona: (r.defaultPersona as SpeakingTutorPersona) || defaults.defaultPersona,
      speakingSpeed: typeof r.speakingSpeed === 'number' ? r.speakingSpeed : defaults.speakingSpeed,
      correctionPolicy: (r.correctionPolicy as SpeakingCorrectionPolicy) || defaults.correctionPolicy,
      dailyGoalMinutes: typeof r.dailyGoalMinutes === 'number' ? r.dailyGoalMinutes : defaults.dailyGoalMinutes,
      preferredLevel: r.preferredLevel || defaults.preferredLevel,
      audioStorageConsent: Boolean(r.audioStorageConsent),
      audioRetentionDays: typeof r.audioRetentionDays === 'number' ? r.audioRetentionDays : defaults.audioRetentionDays,
      showTranscriptDefault: r.showTranscriptDefault !== undefined ? Boolean(r.showTranscriptDefault) : true,
      updatedAt: r.updatedAt || defaults.updatedAt,
    }
  } catch {
    return defaults
  }
}

export async function upsertUserPreferences(
  userId: string,
  patch: Partial<Omit<SpeakingUserPreferences, 'userId' | 'updatedAt'>>
): Promise<SpeakingUserPreferences> {
  const current = await getUserPreferences(userId)
  const next: SpeakingUserPreferences = {
    ...current,
    ...patch,
    userId,
    speakingSpeed: Math.min(1.5, Math.max(0.7, Number(patch.speakingSpeed ?? current.speakingSpeed) || 1.0)),
    dailyGoalMinutes: Math.min(120, Math.max(3, Number(patch.dailyGoalMinutes ?? current.dailyGoalMinutes) || 10)),
    audioRetentionDays: Math.min(90, Math.max(1, Number(patch.audioRetentionDays ?? current.audioRetentionDays) || 30)),
    updatedAt: new Date().toISOString(),
  }

  await ensureSpeakingTablesReady()
  const t = getTables()
  const existing = await db
    .select({ userId: t.speakingUserPreferences.userId })
    .from(t.speakingUserPreferences)
    .where(eq(t.speakingUserPreferences.userId, userId))
    .limit(1)

  if (existing && existing.length > 0) {
    await db
      .update(t.speakingUserPreferences)
      .set({
        defaultPersona: next.defaultPersona,
        speakingSpeed: next.speakingSpeed,
        correctionPolicy: next.correctionPolicy,
        dailyGoalMinutes: next.dailyGoalMinutes,
        preferredLevel: next.preferredLevel,
        audioStorageConsent: next.audioStorageConsent,
        audioRetentionDays: next.audioRetentionDays,
        showTranscriptDefault: next.showTranscriptDefault,
        updatedAt: next.updatedAt,
      })
      .where(eq(t.speakingUserPreferences.userId, userId))
  } else {
    await db.insert(t.speakingUserPreferences).values({
      userId: next.userId,
      defaultPersona: next.defaultPersona,
      speakingSpeed: next.speakingSpeed,
      correctionPolicy: next.correctionPolicy,
      dailyGoalMinutes: next.dailyGoalMinutes,
      preferredLevel: next.preferredLevel,
      audioStorageConsent: next.audioStorageConsent,
      audioRetentionDays: next.audioRetentionDays,
      showTranscriptDefault: next.showTranscriptDefault,
      updatedAt: next.updatedAt,
    })
  }

  return next
}

function mapSessionRow(r: any): SpeakingSession {
  const voiceConfig = safeJsonParse<SpeakingVoiceConfig>(r.voiceConfigJson, {
    lang: 'en-US',
    rate: 1.0,
    correctionPolicy: 'session_end',
    audioStorageConsent: false,
    maxSessionMinutes: 15,
  })
  return {
    id: r.id,
    userId: r.userId,
    topicId: r.topicId ?? null,
    topicTitle: r.topicTitle ?? undefined,
    mode: (r.mode as SpeakingMode) || 'general',
    status: (r.status as SpeakingSessionStatus) || 'created',
    persona: (r.persona as SpeakingTutorPersona) || 'friendly',
    voiceConfig,
    startedAt: r.startedAt,
    endedAt: r.endedAt ?? null,
    durationSeconds: Number(r.durationSeconds || 0),
    provider: r.provider || 'browser_web_speech',
    providerSessionId: r.providerSessionId ?? null,
    contentVersion: r.contentVersion || SPEAKING_CONTENT_VERSION,
    retryOfSessionId: r.retryOfSessionId ?? null,
    retryPromptText: r.retryPromptText ?? null,
    createdAt: r.createdAt,
  }
}

export async function listUserSessions(userId: string, limit = 50): Promise<SpeakingSession[]> {
  await ensureSpeakingTablesReady()
  const t = getTables()
  const rows = await db
    .select()
    .from(t.speakingSessions)
    .where(eq(t.speakingSessions.userId, userId))
    .orderBy(desc(t.speakingSessions.startedAt))
    .limit(limit)
  return (rows || []).map(mapSessionRow)
}

export async function getOwnedSession(
  userId: string,
  sessionId: string
): Promise<SpeakingSession | null> {
  await ensureSpeakingTablesReady()
  const t = getTables()
  const rows = await db
    .select()
    .from(t.speakingSessions)
    .where(and(eq(t.speakingSessions.id, sessionId), eq(t.speakingSessions.userId, userId)))
    .limit(1)
  if (!rows || rows.length === 0) return null
  return mapSessionRow(rows[0])
}

export async function fetchUserVocabularyCardsForSenses(
  userId: string,
  senseIds?: string[],
  limit = 16
): Promise<TargetSenseInput[]> {
  try {
    const t = getTables()
    const userDecks = await db
      .select({ id: t.decks.id })
      .from(t.decks)
      .where(eq(t.decks.userId, userId))

    if (!userDecks || userDecks.length === 0) return []
    const deckIds = userDecks.map((d: any) => d.id)

    let cardRows: any[] = []
    if (senseIds && senseIds.length > 0) {
      cardRows = await db
        .select()
        .from(t.cards)
        .where(and(inArray(t.cards.deckId, deckIds), inArray(t.cards.id, senseIds)))
    } else {
      cardRows = await db
        .select()
        .from(t.cards)
        .where(inArray(t.cards.deckId, deckIds))
        .orderBy(desc(t.cards.createdAt))
        .limit(limit)
    }

    return cardRows.map((c: any) => ({
      senseId: c.id,
      term: c.term,
      intendedDefinition: c.englishMeaning || c.vietnameseDefinition || c.term,
      partOfSpeech: c.partOfSpeech ?? null,
    }))
  } catch (err) {
    console.warn('[SpeakingRepo] Could not fetch user cards for target senses:', err)
    return []
  }
}

export async function createSpeakingSession(input: {
  userId: string
  topicId: string | null
  topicTitle: string
  mode: SpeakingMode
  persona: SpeakingTutorPersona
  voiceConfig: SpeakingVoiceConfig
  contentVersion: string
  targetSenses?: TargetSenseInput[]
  retryOfSessionId?: string | null
  retryPromptText?: string | null
}): Promise<SpeakingSession> {
  await ensureSpeakingTablesReady()
  const t = getTables()
  const now = new Date().toISOString()
  const id = makeId('spk_sess')

  await db.insert(t.speakingSessions).values({
    id,
    userId: input.userId,
    topicId: input.topicId,
    topicTitle: input.topicTitle,
    mode: input.mode,
    status: 'active',
    persona: input.persona,
    voiceConfigJson: JSON.stringify(input.voiceConfig),
    startedAt: now,
    endedAt: null,
    durationSeconds: 0,
    provider: 'browser_web_speech',
    providerSessionId: null,
    contentVersion: input.contentVersion,
    retryOfSessionId: input.retryOfSessionId ?? null,
    retryPromptText: input.retryPromptText ?? null,
    createdAt: now,
  })

  if (input.targetSenses && input.targetSenses.length > 0) {
    for (const s of input.targetSenses.slice(0, 8)) {
      await db.insert(t.speakingSessionTargetSenses).values({
        id: makeId('spk_sense'),
        sessionId: id,
        senseId: s.senseId,
        targetWord: s.term,
        intendedDefinition: s.intendedDefinition,
        outcome: 'not_used',
        evidenceTurnId: null,
        evidenceText: null,
        explanation: null,
        confidence: 'low',
        evaluationVersion: 'pending',
      })
    }
  }

  return {
    id,
    userId: input.userId,
    topicId: input.topicId,
    topicTitle: input.topicTitle,
    mode: input.mode,
    status: 'active',
    persona: input.persona,
    voiceConfig: input.voiceConfig,
    startedAt: now,
    endedAt: null,
    durationSeconds: 0,
    provider: 'browser_web_speech',
    providerSessionId: null,
    contentVersion: input.contentVersion,
    retryOfSessionId: input.retryOfSessionId ?? null,
    retryPromptText: input.retryPromptText ?? null,
    createdAt: now,
  }
}

export async function listSessionTurns(sessionId: string): Promise<SpeakingTurn[]> {
  const t = getTables()
  const rows = await db
    .select()
    .from(t.speakingTurns)
    .where(eq(t.speakingTurns.sessionId, sessionId))
    .orderBy(asc(t.speakingTurns.sequenceNumber))

  const mapped: SpeakingTurn[] = (rows || []).map((r: any) => ({
    id: r.id,
    sessionId: r.sessionId,
    sequenceNumber: r.sequenceNumber,
    speaker: r.speaker as SpeakingTurnSpeaker,
    transcriptText: r.transcriptText,
    transcriptStatus: r.transcriptStatus,
    startedAt: r.startedAt,
    endedAt: r.endedAt ?? null,
    audioAssetId: r.audioAssetId ?? null,
    promptId: r.promptId ?? null,
    metadata: safeJsonParse<Record<string, unknown>>(r.metadataJson, {}),
  }))

  return sortTurnsInOrder(mapped)
}

export async function appendSessionTurn(input: {
  sessionId: string
  speaker: SpeakingTurnSpeaker
  transcriptText: string
  transcriptStatus?: 'interim' | 'final' | 'empty' | 'failed'
  promptId?: string | null
  metadata?: Record<string, unknown>
}): Promise<SpeakingTurn> {
  const t = getTables()
  const existing = await listSessionTurns(input.sessionId)
  const nextSeq = existing.length > 0 ? existing[existing.length - 1].sequenceNumber + 1 : 1
  const now = new Date().toISOString()
  const id = makeId('spk_turn')

  await db.insert(t.speakingTurns).values({
    id,
    sessionId: input.sessionId,
    sequenceNumber: nextSeq,
    speaker: input.speaker,
    transcriptText: input.transcriptText,
    transcriptStatus: input.transcriptStatus || 'final',
    startedAt: now,
    endedAt: now,
    audioAssetId: null,
    promptId: input.promptId ?? null,
    metadataJson: JSON.stringify(input.metadata || {}),
  })

  return {
    id,
    sessionId: input.sessionId,
    sequenceNumber: nextSeq,
    speaker: input.speaker,
    transcriptText: input.transcriptText,
    transcriptStatus: input.transcriptStatus || 'final',
    startedAt: now,
    endedAt: now,
    audioAssetId: null,
    promptId: input.promptId ?? null,
    metadata: input.metadata || {},
  }
}

export async function updateSessionLifecycle(
  userId: string,
  sessionId: string,
  patch: { status?: SpeakingSessionStatus; endedAt?: string | null; durationSeconds?: number }
): Promise<void> {
  const t = getTables()
  const updateObj: Record<string, any> = {}
  if (patch.status !== undefined) updateObj.status = patch.status
  if (patch.endedAt !== undefined) updateObj.endedAt = patch.endedAt
  if (patch.durationSeconds !== undefined) updateObj.durationSeconds = Math.max(0, Math.round(patch.durationSeconds))

  if (Object.keys(updateObj).length === 0) return

  await db
    .update(t.speakingSessions)
    .set(updateObj)
    .where(and(eq(t.speakingSessions.id, sessionId), eq(t.speakingSessions.userId, userId)))
}

export async function getSessionTargetSenses(sessionId: string): Promise<SpeakingSessionTargetSense[]> {
  const t = getTables()
  const rows = await db
    .select()
    .from(t.speakingSessionTargetSenses)
    .where(eq(t.speakingSessionTargetSenses.sessionId, sessionId))

  return (rows || []).map((r: any) => ({
    id: r.id,
    sessionId: r.sessionId,
    senseId: r.senseId,
    targetWord: r.targetWord,
    intendedDefinition: r.intendedDefinition,
    outcome: r.outcome,
    evidenceTurnId: r.evidenceTurnId ?? null,
    evidenceText: r.evidenceText ?? null,
    explanation: r.explanation ?? null,
    confidence: r.confidence || 'low',
    evaluationVersion: r.evaluationVersion || 'pending',
  }))
}

export async function saveTargetSenseOutcomes(
  sessionId: string,
  outcomes: EvaluatedTargetSense[]
): Promise<void> {
  if (outcomes.length === 0) return
  const t = getTables()
  const existing = await getSessionTargetSenses(sessionId)

  for (const item of outcomes) {
    const row = existing.find((e) => e.senseId === item.senseId)
    if (row) {
      await db
        .update(t.speakingSessionTargetSenses)
        .set({
          outcome: item.outcome,
          evidenceTurnId: item.evidenceTurnId,
          evidenceText: item.evidenceText,
          explanation: item.explanation,
          confidence: item.confidence,
          evaluationVersion: item.evaluationVersion,
        })
        .where(eq(t.speakingSessionTargetSenses.id, row.id))
    } else {
      await db.insert(t.speakingSessionTargetSenses).values({
        id: makeId('spk_sense'),
        sessionId,
        senseId: item.senseId,
        targetWord: item.targetWord,
        intendedDefinition: item.intendedDefinition,
        outcome: item.outcome,
        evidenceTurnId: item.evidenceTurnId,
        evidenceText: item.evidenceText,
        explanation: item.explanation,
        confidence: item.confidence,
        evaluationVersion: item.evaluationVersion,
      })
    }
  }
}

export async function getSessionFeedback(sessionId: string): Promise<SpeakingFeedback | null> {
  const t = getTables()
  const rows = await db
    .select()
    .from(t.speakingFeedback)
    .where(eq(t.speakingFeedback.sessionId, sessionId))
    .limit(1)
  if (!rows || rows.length === 0) return null

  const fb = rows[0]
  const itemRows = await db
    .select()
    .from(t.speakingFeedbackItems)
    .where(eq(t.speakingFeedbackItems.feedbackId, fb.id))

  const items: SpeakingFeedbackItem[] = (itemRows || []).map((i: any) => ({
    id: i.id,
    feedbackId: i.feedbackId,
    criterion: i.criterion,
    priority: i.priority,
    observation: i.observation,
    evidenceTurnId: i.evidenceTurnId,
    quote: i.quote,
    evidenceStartOffset: i.evidenceStartOffset ?? null,
    evidenceEndOffset: i.evidenceEndOffset ?? null,
    audioStartMs: i.audioStartMs ?? null,
    audioEndMs: i.audioEndMs ?? null,
    suggestedCorrection: i.suggestedCorrection,
    explanation: i.explanation,
    practiceTip: i.practiceTip,
    confidence: i.confidence,
  }))

  return {
    id: fb.id,
    sessionId: fb.sessionId,
    rubricVersion: fb.rubricVersion,
    overallEstimate: fb.overallEstimate ?? null,
    estimateLabel: fb.estimateLabel || 'Practice estimate',
    limitations: safeJsonParse<string[]>(fb.limitationsJson, []),
    confidence: fb.confidence || 'medium',
    summary: fb.summary,
    strengths: safeJsonParse<string[]>(fb.strengthsJson, []),
    improvements: safeJsonParse<string[]>(fb.improvementsJson, []),
    criteriaSummaries: safeJsonParse<CriterionSummary[]>(fb.criteriaSummariesJson, []),
    pronunciation: safeJsonParse<PronunciationAssessmentStatus>(fb.pronunciationJson, {
      available: false,
      reason: 'No validated audio assessment was run.',
    }),
    evaluationStatus: fb.evaluationStatus || 'completed',
    errorMessage: fb.errorMessage ?? null,
    items,
    createdAt: fb.createdAt,
  }
}

export async function saveSessionFeedback(
  sessionId: string,
  validated: ValidatedEvaluationResult,
  status: 'completed' | 'failed' = 'completed',
  errorMessage: string | null = null
): Promise<SpeakingFeedback> {
  const t = getTables()
  const existing = await db
    .select({ id: t.speakingFeedback.id })
    .from(t.speakingFeedback)
    .where(eq(t.speakingFeedback.sessionId, sessionId))
    .limit(1)

  const feedbackId = existing?.[0]?.id || makeId('spk_fb')
  const now = new Date().toISOString()

  if (existing && existing.length > 0) {
    await db
      .delete(t.speakingFeedbackItems)
      .where(eq(t.speakingFeedbackItems.feedbackId, feedbackId))

    await db
      .update(t.speakingFeedback)
      .set({
        rubricVersion: validated.rubricVersion,
        overallEstimate: validated.overallEstimate,
        estimateLabel: validated.estimateLabel,
        limitationsJson: JSON.stringify(validated.limitations),
        confidence: validated.confidence,
        summary: validated.summary,
        strengthsJson: JSON.stringify(validated.strengths),
        improvementsJson: JSON.stringify(validated.improvements),
        criteriaSummariesJson: JSON.stringify(validated.criteriaSummaries),
        pronunciationJson: JSON.stringify(validated.pronunciation),
        evaluationStatus: status,
        errorMessage,
        createdAt: now,
      })
      .where(eq(t.speakingFeedback.id, feedbackId))
  } else {
    await db.insert(t.speakingFeedback).values({
      id: feedbackId,
      sessionId,
      rubricVersion: validated.rubricVersion,
      overallEstimate: validated.overallEstimate,
      estimateLabel: validated.estimateLabel,
      limitationsJson: JSON.stringify(validated.limitations),
      confidence: validated.confidence,
      summary: validated.summary,
      strengthsJson: JSON.stringify(validated.strengths),
      improvementsJson: JSON.stringify(validated.improvements),
      criteriaSummariesJson: JSON.stringify(validated.criteriaSummaries),
      pronunciationJson: JSON.stringify(validated.pronunciation),
      evaluationStatus: status,
      errorMessage,
      createdAt: now,
    })
  }

  for (const item of validated.items) {
    await db.insert(t.speakingFeedbackItems).values({
      id: makeId('spk_fbi'),
      feedbackId,
      criterion: item.criterion,
      priority: item.priority,
      observation: item.observation,
      evidenceTurnId: item.evidenceTurnId,
      quote: item.quote,
      evidenceStartOffset: item.evidenceStartOffset,
      evidenceEndOffset: item.evidenceEndOffset,
      audioStartMs: null,
      audioEndMs: null,
      suggestedCorrection: item.suggestedCorrection,
      explanation: item.explanation,
      practiceTip: item.practiceTip,
      confidence: item.confidence,
    })
  }

  return (await getSessionFeedback(sessionId))!
}

export async function deleteOwnedAudioAsset(userId: string, assetId: string): Promise<boolean> {
  await ensureSpeakingTablesReady()
  const t = getTables()
  const rows = await db
    .select({ id: t.speakingAudioAssets.id })
    .from(t.speakingAudioAssets)
    .where(and(eq(t.speakingAudioAssets.id, assetId), eq(t.speakingAudioAssets.userId, userId)))
    .limit(1)

  if (!rows || rows.length === 0) return false

  await db
    .delete(t.speakingAudioAssets)
    .where(and(eq(t.speakingAudioAssets.id, assetId), eq(t.speakingAudioAssets.userId, userId)))
  return true
}

export async function listOwnedAudioAssets(userId: string, sessionId?: string): Promise<SpeakingAudioAsset[]> {
  await ensureSpeakingTablesReady()
  const t = getTables()
  const cond = sessionId
    ? and(eq(t.speakingAudioAssets.userId, userId), eq(t.speakingAudioAssets.sessionId, sessionId))
    : eq(t.speakingAudioAssets.userId, userId)
  const rows = await db.select().from(t.speakingAudioAssets).where(cond)
  return (rows || []).map((r: any) => ({
    id: r.id,
    userId: r.userId,
    sessionId: r.sessionId,
    turnId: r.turnId ?? null,
    storageKey: r.storageKey,
    mimeType: r.mimeType,
    durationSeconds: r.durationSeconds,
    sizeBytes: r.sizeBytes,
    retentionExpiresAt: r.retentionExpiresAt,
    createdAt: r.createdAt,
  }))
}

export async function getSpeakingProgressAnalytics(
  userId: string,
  prefetchedSessions?: SpeakingSession[]
) {
  const sessions = prefetchedSessions ?? (await listUserSessions(userId, 100))
  const completed = sessions.filter((s) => s.status === 'completed')
  const totalMinutes = Math.round(
    completed.reduce((sum, s) => sum + (s.durationSeconds || 0), 0) / 60
  )

  const todayIso = new Date().toISOString().slice(0, 10)
  const minutesToday = Math.round(
    completed
      .filter((s) => (s.startedAt || '').slice(0, 10) === todayIso)
      .reduce((sum, s) => sum + (s.durationSeconds || 0), 0) / 60
  )

  // Compute speaking streak from completed session dates
  const activeDates = Array.from(
    new Set(completed.map((s) => (s.startedAt || '').slice(0, 10)).filter(Boolean))
  ).sort((a, b) => b.localeCompare(a))

  let currentStreak = 0
  if (activeDates.length > 0) {
    const today = new Date(todayIso + 'T00:00:00Z')
    const yesterday = new Date(today.getTime() - 86400000).toISOString().slice(0, 10)
    if (activeDates[0] === todayIso || activeDates[0] === yesterday) {
      let cursor = new Date(activeDates[0] + 'T00:00:00Z')
      for (const dateStr of activeDates) {
        if (dateStr === cursor.toISOString().slice(0, 10)) {
          currentStreak++
          cursor = new Date(cursor.getTime() - 86400000)
        } else {
          break
        }
      }
    }
  }

  // Batched queries instead of N+1 loop to protect Supabase connection pool
  const recentCompleted = completed.slice(0, 12)
  const recentIds = recentCompleted.map((s) => s.id)
  const feedbacks: Array<{ session: SpeakingSession; feedback: SpeakingFeedback }> = []
  const weaknessCounts = new Map<string, { criterion: string; observation: string; count: number }>()
  let targetSensesAttempted = 0
  let targetSensesUsedCorrectly = 0

  if (recentIds.length > 0) {
    const t = getTables()
    const [fbRows, senseRows] = await Promise.all([
      db.select().from(t.speakingFeedback).where(inArray(t.speakingFeedback.sessionId, recentIds)),
      db
        .select()
        .from(t.speakingSessionTargetSenses)
        .where(inArray(t.speakingSessionTargetSenses.sessionId, recentIds)),
    ])

    const fbIds = (fbRows || []).map((f: any) => f.id)
    const itemRows =
      fbIds.length > 0
        ? await db
            .select()
            .from(t.speakingFeedbackItems)
            .where(inArray(t.speakingFeedbackItems.feedbackId, fbIds))
        : []

    const itemsByFb = new Map<string, any[]>()
    for (const item of itemRows || []) {
      const list = itemsByFb.get(item.feedbackId) || []
      list.push(item)
      itemsByFb.set(item.feedbackId, list)
    }

    const fbBySession = new Map<string, any>()
    for (const fb of fbRows || []) {
      fbBySession.set(fb.sessionId, fb)
    }

    for (const s of recentCompleted) {
      const fb = fbBySession.get(s.id)
      if (fb && fb.evaluationStatus === 'completed') {
        const items = itemsByFb.get(fb.id) || []
        feedbacks.push({
          session: s,
          feedback: {
            id: fb.id,
            sessionId: fb.sessionId,
            rubricVersion: fb.rubricVersion,
            overallEstimate: fb.overallEstimate ?? null,
            estimateLabel: fb.estimateLabel || 'Practice estimate',
            limitations: safeJsonParse<string[]>(fb.limitationsJson, []),
            confidence: fb.confidence || 'medium',
            summary: fb.summary,
            strengths: safeJsonParse<string[]>(fb.strengthsJson, []),
            improvements: safeJsonParse<string[]>(fb.improvementsJson, []),
            criteriaSummaries: safeJsonParse<CriterionSummary[]>(fb.criteriaSummariesJson, []),
            pronunciation: safeJsonParse<PronunciationAssessmentStatus>(fb.pronunciationJson, {
              available: false,
              reason: 'No validated audio assessment was run.',
            }),
            evaluationStatus: fb.evaluationStatus || 'completed',
            errorMessage: fb.errorMessage ?? null,
            items,
            createdAt: fb.createdAt,
          },
        })
        for (const item of items) {
          const key = `${item.criterion}::${String(item.observation || '').toLowerCase()}`
          const existing = weaknessCounts.get(key)
          if (existing) {
            existing.count++
          } else {
            weaknessCounts.set(key, {
              criterion: item.criterion,
              observation: item.observation,
              count: 1,
            })
          }
        }
      }
    }

    targetSensesAttempted = (senseRows || []).length
    targetSensesUsedCorrectly = (senseRows || []).filter((x: any) => x.outcome === 'used_correctly').length
  }

  const scoreTrend = feedbacks
    .slice()
    .reverse()
    .map(({ session, feedback }) => ({
      sessionId: session.id,
      date: session.startedAt.slice(0, 10),
      topicTitle: session.topicTitle || 'Free Conversation',
      overallEstimate: feedback.overallEstimate,
      confidence: feedback.confidence,
      criteria: feedback.criteriaSummaries,
    }))

  const recurringWeaknesses = Array.from(weaknessCounts.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, 6)

  return {
    totalSessions: sessions.length,
    completedSessions: completed.length,
    totalMinutes,
    minutesToday,
    currentStreak,
    scoreTrend,
    recurringWeaknesses,
    vocabularyEvidence: {
      targetSensesAttempted,
      targetSensesUsedCorrectly,
    },
  }
}
