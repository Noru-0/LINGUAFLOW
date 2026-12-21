import axios from 'axios'

export interface TextToSpeechInput {
  text: string
  voiceName: string
  styleInstruction?: string
}

export interface TextToSpeechOutput {
  audioBuffer: Buffer
  mimeType: string
  provider: string
  model: string
}

export interface TextToSpeechProvider {
  readonly name: string
  synthesize(input: TextToSpeechInput): Promise<TextToSpeechOutput>
}

const ALLOWED_GEMINI_VOICES = new Set([
  'Zephyr',
  'Aoede',
  'Kore',
  'Puck',
  'Charon',
  'Fenrir',
  'Leda',
  'Orus',
])

// Small in-memory LRU cache so replaying a turn or previewing a voice is instant
const ttsCache = new Map<string, { buffer: Buffer; mimeType: string }>()
const MAX_CACHE_ENTRIES = 60

function wrapPcm16ToWav(pcmBuffer: Buffer, sampleRate = 24000, numChannels = 1): Buffer {
  const byteRate = sampleRate * numChannels * 2
  const blockAlign = numChannels * 2
  const header = Buffer.alloc(44)

  header.write('RIFF', 0, 'ascii')
  header.writeUInt32LE(36 + pcmBuffer.length, 4)
  header.write('WAVE', 8, 'ascii')
  header.write('fmt ', 12, 'ascii')
  header.writeUInt32LE(16, 16) // PCM chunk size
  header.writeUInt16LE(1, 20) // PCM format
  header.writeUInt16LE(numChannels, 22)
  header.writeUInt32LE(sampleRate, 24)
  header.writeUInt32LE(byteRate, 28)
  header.writeUInt16LE(blockAlign, 32)
  header.writeUInt16LE(16, 34) // 16-bit
  header.write('data', 36, 'ascii')
  header.writeUInt32LE(pcmBuffer.length, 40)

  return Buffer.concat([header, pcmBuffer])
}

export class GeminiTextToSpeechProvider implements TextToSpeechProvider {
  readonly name = 'gemini_tts'

  private getApiKey(): string | undefined {
    return (
      process.env.TTS_PROVIDER_API_KEY ||
      process.env.EVALUATION_PROVIDER_API_KEY ||
      process.env.GEMINI_API_KEY
    )
  }

  async synthesize(input: TextToSpeechInput): Promise<TextToSpeechOutput> {
    const apiKey = this.getApiKey()
    if (!apiKey) {
      throw new Error('TTS_NOT_CONFIGURED')
    }

    const voiceName = ALLOWED_GEMINI_VOICES.has(input.voiceName) ? input.voiceName : 'Zephyr'
    const cleanText = input.text.trim().slice(0, 1200)
    const style =
      input.styleInstruction ||
      'Speak naturally like an attentive native English tutor: use expressive intonation, clear word stress, natural connected speech (linking between words), and brief realistic pauses at commas and sentences.'

    const cacheKey = `${voiceName}::${style}::${cleanText}`
    const cached = ttsCache.get(cacheKey)
    if (cached) {
      return {
        audioBuffer: cached.buffer,
        mimeType: cached.mimeType,
        provider: this.name,
        model: 'gemini-2.5-flash-preview-tts',
      }
    }

    const model = 'gemini-2.5-flash-preview-tts'
    const response = await axios.post(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
      {
        contents: [
          {
            parts: [
              {
                text: `${style}\n\nSay the following naturally:\n${cleanText}`,
              },
            ],
          },
        ],
        generationConfig: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: {
                voiceName,
              },
            },
          },
        },
      },
      {
        headers: { 'Content-Type': 'application/json' },
        timeout: 25000,
      }
    )

    const inlineData =
      response.data?.candidates?.[0]?.content?.parts?.[0]?.inlineData
    if (!inlineData?.data) {
      throw new Error('TTS_EMPTY_AUDIO')
    }

    const rawBuffer: Buffer = Buffer.from(inlineData.data, 'base64')
    const rawMime: string = inlineData.mimeType || 'audio/L16;rate=24000'

    let audioBuffer: Buffer = rawBuffer
    let mimeType = rawMime

    if (rawMime.toLowerCase().includes('l16') || rawMime.toLowerCase().includes('pcm')) {
      const rateMatch = rawMime.match(/rate=(\d+)/i)
      const sampleRate = rateMatch ? Number(rateMatch[1]) : 24000
      audioBuffer = wrapPcm16ToWav(rawBuffer, sampleRate, 1)
      mimeType = 'audio/wav'
    }

    if (ttsCache.size >= MAX_CACHE_ENTRIES) {
      const firstKey = ttsCache.keys().next().value
      if (firstKey) ttsCache.delete(firstKey)
    }
    ttsCache.set(cacheKey, { buffer: audioBuffer, mimeType })

    return {
      audioBuffer,
      mimeType,
      provider: this.name,
      model,
    }
  }
}
