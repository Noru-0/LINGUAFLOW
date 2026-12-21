import axios from 'axios'

export interface SpeechToTextInput {
  audioBase64: string
  mimeType: string
  lang?: string
}

export interface SpeechToTextOutput {
  transcriptText: string
  provider: string
  model: string
}

export interface SpeechToTextProvider {
  readonly name: string
  transcribe(input: SpeechToTextInput): Promise<SpeechToTextOutput>
}

export class GeminiSpeechToTextProvider implements SpeechToTextProvider {
  readonly name = 'gemini_stt'

  private getApiKey(): string | undefined {
    return (
      process.env.STT_PROVIDER_API_KEY ||
      process.env.EVALUATION_PROVIDER_API_KEY ||
      process.env.GEMINI_API_KEY
    )
  }

  async transcribe(input: SpeechToTextInput): Promise<SpeechToTextOutput> {
    const apiKey = this.getApiKey()
    if (!apiKey) {
      throw new Error('STT_NOT_CONFIGURED')
    }

    const cleanMime = (input.mimeType || 'audio/webm').split(';')[0].trim()
    const model = 'gemini-2.5-flash'

    const response = await axios.post(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
      {
        contents: [
          {
            parts: [
              {
                text:
                  'Transcribe the exact English words spoken in this audio clip verbatim. ' +
                  'Preserve the speaker’s actual grammar and phrasing without correcting mistakes. ' +
                  'Return ONLY the plain transcript text with no quotes, labels, timestamps, or commentary. ' +
                  'If the audio is silent, noise-only, or contains no intelligible speech, return an empty string.',
              },
              {
                inlineData: {
                  mimeType: cleanMime,
                  data: input.audioBase64,
                },
              },
            ],
          },
        ],
        generationConfig: {
          temperature: 0,
          maxOutputTokens: 400,
        },
      },
      {
        headers: { 'Content-Type': 'application/json' },
        timeout: 25000,
      }
    )

    const rawText: string =
      response.data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || ''

    // Strip accidental surrounding quotes if model added them
    const cleaned = rawText.replace(/^["'`]+|["'`]+$/g, '').trim()

    return {
      transcriptText: cleaned,
      provider: this.name,
      model,
    }
  }
}
