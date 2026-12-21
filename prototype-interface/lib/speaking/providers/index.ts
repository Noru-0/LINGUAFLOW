import crypto from 'crypto'
import type {
  ConversationProvider,
  SpeakingEvaluationProvider,
  VoiceSessionCredentials,
  VoiceTokenProvider,
} from './interfaces'
import { GeminiConversationProvider } from './gemini-conversation-provider'
import { GeminiEvaluationProvider } from './gemini-evaluation-provider'
import { GeminiSpeechToTextProvider, type SpeechToTextProvider } from './gemini-stt-provider'
import { GeminiTextToSpeechProvider, type TextToSpeechProvider } from './gemini-tts-provider'

class BrowserChainedVoiceTokenProvider implements VoiceTokenProvider {
  readonly name = 'browser_web_speech'

  async createCredentials(input: {
    sessionId: string
    userId: string
    maxDurationSeconds: number
  }): Promise<VoiceSessionCredentials> {
    const expiresAt = new Date(Date.now() + Math.min(input.maxDurationSeconds, 1800) * 1000).toISOString()
    // Short-lived opaque session token (never exposes any server API key)
    const sessionToken = crypto
      .createHash('sha256')
      .update(`${input.sessionId}:${input.userId}:${expiresAt}:${crypto.randomBytes(12).toString('hex')}`)
      .digest('hex')
      .slice(0, 40)

    return {
      provider: 'browser_web_speech',
      mode: 'chained_browser',
      sessionToken: `spk_tok_${sessionToken}`,
      expiresAt,
      capabilities: {
        stt: true,
        tts: true,
        bargeIn: false,
      },
    }
  }
}

export function getConversationProvider(): ConversationProvider {
  // Future providers (e.g., openai_realtime, deepgram) can be selected via SPEAKING_VOICE_PROVIDER
  return new GeminiConversationProvider()
}

export function getEvaluationProvider(): SpeakingEvaluationProvider {
  // Future providers can be selected via SPEAKING_EVALUATION_PROVIDER
  return new GeminiEvaluationProvider()
}

export function getVoiceTokenProvider(): VoiceTokenProvider {
  return new BrowserChainedVoiceTokenProvider()
}

export function getSpeechToTextProvider(): SpeechToTextProvider {
  return new GeminiSpeechToTextProvider()
}

export function getTextToSpeechProvider(): TextToSpeechProvider {
  return new GeminiTextToSpeechProvider()
}

export function getSpeakingLimits() {
  const defaultMinutes = Number(process.env.SPEAKING_DEFAULT_SESSION_MINUTES || 10)
  const maxMinutes = Number(process.env.SPEAKING_MAX_SESSION_MINUTES || 20)
  const dailyMinutesLimit = Number(process.env.SPEAKING_DAILY_MINUTES_LIMIT || 60)
  const audioRetentionDays = Number(process.env.SPEAKING_AUDIO_RETENTION_DAYS || 30)

  return {
    defaultSessionMinutes: Number.isFinite(defaultMinutes) && defaultMinutes > 0 ? defaultMinutes : 10,
    maxSessionMinutes: Number.isFinite(maxMinutes) && maxMinutes > 0 ? maxMinutes : 20,
    dailyMinutesLimit: Number.isFinite(dailyMinutesLimit) && dailyMinutesLimit > 0 ? dailyMinutesLimit : 60,
    audioRetentionDays: Number.isFinite(audioRetentionDays) && audioRetentionDays > 0 ? audioRetentionDays : 30,
  }
}
