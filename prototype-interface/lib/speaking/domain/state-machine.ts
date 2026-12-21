import type { SpeakingSessionStatus, VoiceConnectionState } from './types'

const VALID_VOICE_TRANSITIONS: Record<VoiceConnectionState, readonly VoiceConnectionState[]> = {
  connecting: ['ready', 'error', 'reconnecting', 'completed'],
  ready: ['user_listening', 'ai_speaking', 'paused', 'completed', 'error', 'reconnecting'],
  user_listening: ['user_speaking', 'processing', 'paused', 'ai_speaking', 'ready', 'reconnecting', 'completed', 'error'],
  user_speaking: ['processing', 'user_listening', 'paused', 'reconnecting', 'completed', 'error'],
  processing: ['ai_speaking', 'ready', 'user_listening', 'reconnecting', 'completed', 'error'],
  ai_speaking: ['user_listening', 'ready', 'paused', 'reconnecting', 'completed', 'error'],
  paused: ['ready', 'user_listening', 'ai_speaking', 'completed', 'error'],
  reconnecting: ['ready', 'user_listening', 'error', 'completed'],
  completed: [],
  error: ['connecting', 'ready', 'reconnecting', 'completed'],
}

const VALID_SESSION_TRANSITIONS: Record<SpeakingSessionStatus, readonly SpeakingSessionStatus[]> = {
  created: ['active', 'interrupted', 'completed'],
  active: ['paused', 'completed', 'interrupted'],
  paused: ['active', 'completed', 'interrupted'],
  interrupted: ['active', 'completed'],
  completed: [],
}

export function canTransitionVoiceState(
  from: VoiceConnectionState,
  to: VoiceConnectionState
): boolean {
  if (from === to) return true
  return VALID_VOICE_TRANSITIONS[from].includes(to)
}

export function transitionVoiceState(
  from: VoiceConnectionState,
  to: VoiceConnectionState
): VoiceConnectionState {
  if (!canTransitionVoiceState(from, to)) {
    throw new Error(`Invalid voice state transition: ${from} -> ${to}`)
  }
  return to
}

export function canTransitionSessionStatus(
  from: SpeakingSessionStatus,
  to: SpeakingSessionStatus
): boolean {
  if (from === to) return true
  return VALID_SESSION_TRANSITIONS[from].includes(to)
}

export function transitionSessionStatus(
  from: SpeakingSessionStatus,
  to: SpeakingSessionStatus
): SpeakingSessionStatus {
  if (!canTransitionSessionStatus(from, to)) {
    throw new Error(`Invalid session status transition: ${from} -> ${to}`)
  }
  return to
}

export function getVoiceStateLabel(state: VoiceConnectionState): {
  label: string
  description: string
  isBusy: boolean
} {
  switch (state) {
    case 'connecting':
      return { label: 'Connecting', description: 'Setting up speaking session...', isBusy: true }
    case 'ready':
      return { label: 'Ready', description: 'Press the microphone or type to answer.', isBusy: false }
    case 'user_listening':
      return { label: 'Listening', description: 'Microphone is open. Speak clearly.', isBusy: false }
    case 'user_speaking':
      return { label: 'Speaking', description: 'Capturing your response...', isBusy: false }
    case 'processing':
      return { label: 'Thinking', description: 'Tutor is preparing a follow-up...', isBusy: true }
    case 'ai_speaking':
      return { label: 'Tutor Speaking', description: 'Listen to the tutor response.', isBusy: false }
    case 'paused':
      return { label: 'Paused', description: 'Session paused. Resume when ready.', isBusy: false }
    case 'reconnecting':
      return { label: 'Reconnecting', description: 'Connection interrupted. Transcript is safe.', isBusy: true }
    case 'completed':
      return { label: 'Completed', description: 'Session finished.', isBusy: false }
    case 'error':
      return { label: 'Attention Needed', description: 'Check microphone or connection, or use text fallback.', isBusy: false }
  }
}
