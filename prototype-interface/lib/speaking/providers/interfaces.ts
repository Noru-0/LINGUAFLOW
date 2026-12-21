import type {
  SpeakingCorrectionPolicy,
  SpeakingMode,
  SpeakingTopic,
  SpeakingTurn,
  SpeakingTutorPersona,
} from '../domain/types'
import type { ValidatedEvaluationResult } from '../domain/evidence-validator'
import type { EvaluatedTargetSense, TargetSenseInput } from '../domain/vocabulary-evaluator'

export interface ConversationTurnInput {
  sessionId: string
  topic: SpeakingTopic | null
  mode: SpeakingMode
  persona: SpeakingTutorPersona
  correctionPolicy: SpeakingCorrectionPolicy
  learnerLevel: string
  turns: SpeakingTurn[]
  targetSenses: TargetSenseInput[]
  remainingSeconds: number
  userAction?: 'answer' | 'hint' | 'repeat' | 'start'
}

export interface ConversationTurnOutput {
  replyText: string
  hintText?: string
  suggestedFollowUpPromptId?: string | null
  shouldWrapUp: boolean
  provider: string
  model: string
}

export interface ConversationProvider {
  readonly name: string
  generateReply(input: ConversationTurnInput): Promise<ConversationTurnOutput>
}

export interface SpeakingEvaluationInput {
  sessionId: string
  topicTitle: string
  mode: SpeakingMode
  learnerLevel: string
  turns: SpeakingTurn[]
  targetSenses: TargetSenseInput[]
  hasValidatedAudioAssessment?: boolean
}

export interface SpeakingEvaluationOutput {
  evaluation: ValidatedEvaluationResult
  targetSenseOutcomes: EvaluatedTargetSense[]
  provider: string
  model: string
}

export interface SpeakingEvaluationProvider {
  readonly name: string
  evaluate(input: SpeakingEvaluationInput): Promise<SpeakingEvaluationOutput>
}

export interface VoiceSessionCredentials {
  provider: 'browser_web_speech' | 'openai_realtime' | 'deepgram'
  mode: 'chained_browser' | 'realtime_webrtc'
  sessionToken: string
  expiresAt: string
  capabilities: {
    stt: boolean
    tts: boolean
    bargeIn: boolean
  }
}

export interface VoiceTokenProvider {
  readonly name: string
  createCredentials(input: {
    sessionId: string
    userId: string
    maxDurationSeconds: number
  }): Promise<VoiceSessionCredentials>
}
