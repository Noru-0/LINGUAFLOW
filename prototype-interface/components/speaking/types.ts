import type {
  SpeakingFeedback,
  SpeakingMode,
  SpeakingSession,
  SpeakingSessionTargetSense,
  SpeakingTopic,
  SpeakingTurn,
  SpeakingTutorPersona,
  SpeakingUserPreferences,
} from '@/lib/speaking/domain/types'

export type SpeakingTab = 'home' | 'topics' | 'practice' | 'sessions' | 'progress'

export interface AvailableVocabSense {
  senseId: string
  term: string
  intendedDefinition: string
  partOfSpeech?: string | null
}

export interface SpeakingDashboardData {
  dailyTopic: SpeakingTopic | null
  preferences: SpeakingUserPreferences
  stats: {
    dailyGoalMinutes: number
    minutesToday: number
    totalMinutes: number
    completedSessions: number
    currentStreak: number
  }
  recentSessions: SpeakingSession[]
  recurringWeaknesses: Array<{ criterion: string; observation: string; count: number }>
  suggestedVocabularySenses: AvailableVocabSense[]
}

export interface SpeakingSessionDetailData {
  session: SpeakingSession
  topic: SpeakingTopic | null
  turns: SpeakingTurn[]
  feedback: SpeakingFeedback | null
  targetSenses: SpeakingSessionTargetSense[]
}

export interface StartSessionOptions {
  topicId: string | null
  customTitle?: string
  mode?: SpeakingMode
  persona?: SpeakingTutorPersona
  targetSenseIds?: string[]
  audioStorageConsent?: boolean
}

export const CATEGORY_LABELS: Record<string, string> = {
  life: 'Daily Life',
  edu: 'Education',
  tech: 'Technology',
  biz: 'Work & Business',
  travel: 'Travel & Culture',
  env: 'Environment',
  soc: 'Society',
  health: 'Health',
  urban: 'Urban & Housing',
  gov: 'Public Life',
  gen: 'General & Abstract',
}

export const MODE_LABELS: Record<SpeakingMode, string> = {
  general: 'General',
  ielts: 'IELTS',
  roleplay: 'Role-play',
  debate: 'Debate',
}

export const PERSONA_LABELS: Record<SpeakingTutorPersona, { name: string; desc: string }> = {
  friendly: { name: 'Friendly Tutor', desc: 'Warm, encouraging, relaxed pace' },
  patient: { name: 'Patient Coach', desc: 'Clear everyday English, extra support' },
  examiner: { name: 'IELTS Examiner', desc: 'Structured, neutral, probes for depth' },
  conversation_partner: { name: 'Conversation Partner', desc: 'Natural peer-like dialogue' },
}

export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds))
  const m = Math.floor(s / 60)
  const rem = s % 60
  return `${m}:${rem.toString().padStart(2, '0')}`
}
