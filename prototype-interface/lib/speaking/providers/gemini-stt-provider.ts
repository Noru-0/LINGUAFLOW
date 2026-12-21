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

    const cleanMime = (input.mimeType || 'audio/wav').split(';')[0].trim()
    const model = 'gemini-2.5-flash'

    const response = await axios.post(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
      {
        contents: [
          {
            parts: [
              {
                inlineData: {
                  mimeType: cleanMime,
                  data: input.audioBase64,
                },
              },
              {
                text:
                  'Listen carefully to the attached English audio recording and transcribe ONLY the exact words spoken by the speaker verbatim. ' +
                  'Do NOT correct grammar or paraphrase. ' +
                  'Do NOT invent, guess, or hallucinate any words that are not clearly spoken in the audio. ' +
                  'Do NOT repeat sentences. ' +
                  'Return ONLY the plain transcript text without quotes, labels, or commentary. ' +
                  'If the audio is silent or unintelligible, return an empty string.',
              },
            ],
          },
        ],
        generationConfig: {
          temperature: 0,
          maxOutputTokens: 512,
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
