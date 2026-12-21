export type SpeakingMode = 'general' | 'ielts' | 'roleplay' | 'debate'

export type SpeakingPromptType = 'warmup' | 'main' | 'follow_up' | 'cue_card' | 'discussion'

export type SpeakingTutorPersona = 'friendly' | 'patient' | 'examiner' | 'conversation_partner'

export type SpeakingCorrectionPolicy = 'after_each_answer' | 'session_end' | 'on_request'

export type SpeakingSessionStatus =
  | 'created'
  | 'active'
  | 'paused'
  | 'completed'
  | 'interrupted'

export type VoiceConnectionState =
  | 'connecting'
  | 'ready'
  | 'user_listening'
  | 'user_speaking'
  | 'processing'
  | 'ai_speaking'
  | 'paused'
  | 'reconnecting'
  | 'completed'
  | 'error'

export type SpeakingTurnSpeaker = 'user' | 'ai' | 'system'

export type SpeakingTranscriptStatus = 'interim' | 'final' | 'empty' | 'failed'

export type EvaluationStatus = 'queued' | 'processing' | 'completed' | 'failed'

export type FeedbackCriterion =
  | 'fluency_coherence'
  | 'lexical_resource'
  | 'grammatical_range_accuracy'
  | 'pronunciation'

export type FeedbackPriority = 'high' | 'medium' | 'low'

export type ConfidenceLevel = 'high' | 'medium' | 'low'

export type TargetSenseOutcome =
  | 'used_correctly'
  | 'used_with_error'
  | 'not_used'
  | 'used_with_alternative'

export type TopicProgressStatus = 'new' | 'in_progress' | 'completed' | 'revisit'

export interface SpeakingTopicPrompt {
  id: string
  topicId: string
  orderIndex: number
  promptText: string
  promptType: SpeakingPromptType
  expectedResponseSeconds?: number
  hintOptions?: string[]
  targetSenseIds?: string[]
}

export interface SpeakingTopic {
  id: string
  slug: string
  title: string
  description: string
  categoryId: string
  levelMin: string
  levelMax: string
  estimatedMinutes: number
  mode: SpeakingMode
  objectives: string[]
  prompts: SpeakingTopicPrompt[]
  targetSenseIds?: string[]
  isPublished: boolean
  contentVersion: string
  userStatus?: TopicProgressStatus
  completedCount?: number
}

export interface SpeakingVoiceConfig {
  lang: string
  rate: number
  voiceName?: string
  correctionPolicy: SpeakingCorrectionPolicy
  audioStorageConsent: boolean
  maxSessionMinutes: number
}

export interface SpeakingSession {
  id: string
  userId: string
  topicId: string | null
  topicTitle?: string
  mode: SpeakingMode
  status: SpeakingSessionStatus
  persona: SpeakingTutorPersona
  voiceConfig: SpeakingVoiceConfig
  startedAt: string
  endedAt: string | null
  durationSeconds: number
  provider: string
  providerSessionId?: string | null
  contentVersion: string
  retryOfSessionId?: string | null
  retryPromptText?: string | null
  createdAt: string
}

export interface SpeakingTurn {
  id: string
  sessionId: string
  sequenceNumber: number
  speaker: SpeakingTurnSpeaker
  transcriptText: string
  transcriptStatus: SpeakingTranscriptStatus
  startedAt: string
  endedAt: string | null
  audioAssetId?: string | null
  promptId?: string | null
  metadata?: Record<string, unknown>
}

export interface SpeakingFeedbackItem {
  id: string
  feedbackId: string
  criterion: FeedbackCriterion
  priority: FeedbackPriority
  observation: string
  evidenceTurnId: string
  quote: string
  evidenceStartOffset: number | null
  evidenceEndOffset: number | null
  audioStartMs?: number | null
  audioEndMs?: number | null
  suggestedCorrection: string
  explanation: string
  practiceTip: string
  confidence: ConfidenceLevel
}

export interface CriterionSummary {
  name: FeedbackCriterion
  estimate: number | null
  strengths: string[]
  improvements: string[]
}

export interface PronunciationAssessmentStatus {
  available: boolean
  reason: string
  estimate?: number | null
}

export interface SpeakingFeedback {
  id: string
  sessionId: string
  rubricVersion: string
  overallEstimate: number | null
  estimateLabel: string
  limitations: string[]
  confidence: ConfidenceLevel
  summary: string
  strengths: string[]
  improvements: string[]
  criteriaSummaries: CriterionSummary[]
  pronunciation: PronunciationAssessmentStatus
  evaluationStatus: EvaluationStatus
  errorMessage?: string | null
  items: SpeakingFeedbackItem[]
  createdAt: string
}

export interface SpeakingSessionTargetSense {
  id: string
  sessionId: string
  senseId: string
  targetWord: string
  intendedDefinition: string
  outcome: TargetSenseOutcome
  evidenceTurnId: string | null
  evidenceText: string | null
  explanation: string | null
  confidence: ConfidenceLevel
  evaluationVersion: string
}

export interface SpeakingUserPreferences {
  userId: string
  defaultPersona: SpeakingTutorPersona
  speakingSpeed: number
  correctionPolicy: SpeakingCorrectionPolicy
  dailyGoalMinutes: number
  preferredLevel: string
  audioStorageConsent: boolean
  audioRetentionDays: number
  showTranscriptDefault: boolean
  updatedAt: string
}

export interface SpeakingAudioAsset {
  id: string
  userId: string
  sessionId: string
  turnId: string | null
  storageKey: string
  mimeType: string
  durationSeconds: number
  sizeBytes: number
  retentionExpiresAt: string
  createdAt: string
}
