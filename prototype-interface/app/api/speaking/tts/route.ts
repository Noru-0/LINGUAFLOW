import { NextResponse } from 'next/server'
import { requireSpeakingUser, apiError } from '@/lib/speaking/api-auth'
import { checkSpeakingRateLimit } from '@/lib/speaking/rate-limit'
import { getTextToSpeechProvider } from '@/lib/speaking/providers'

export const dynamic = 'force-dynamic'

export async function POST(req: Request) {
  const { user, errorResponse } = await requireSpeakingUser()
  if (errorResponse) return errorResponse

  const rate = checkSpeakingRateLimit(`tts:${user.userId}`, 45, 60_000)
  if (!rate.allowed) {
    return apiError('RATE_LIMITED', 'Too many voice synthesis requests.', 429, {
      retryAfterSeconds: rate.retryAfterSeconds,
    })
  }

  try {
    const body = await req.json()
    const text = typeof body.text === 'string' ? body.text.trim() : ''
    const voiceName = typeof body.voiceName === 'string' ? body.voiceName.trim() : 'Zephyr'
    const styleInstruction =
      typeof body.styleInstruction === 'string' ? body.styleInstruction.trim() : undefined

    if (!text) {
      return apiError('TEXT_REQUIRED', 'Text is required for speech synthesis.', 400)
    }

    const tts = getTextToSpeechProvider()
    const result = await tts.synthesize({
      text,
      voiceName,
      styleInstruction,
    })

    return new NextResponse(new Uint8Array(result.audioBuffer), {
      status: 200,
      headers: {
        'Content-Type': result.mimeType,
        'Cache-Control': 'private, max-age=300',
      },
    })
  } catch (err: any) {
    if (err?.message === 'TTS_NOT_CONFIGURED') {
      return apiError('TTS_NOT_CONFIGURED', 'Neural TTS is not configured.', 503)
    }
    console.error('[POST /api/speaking/tts] Error:', err?.response?.data || err?.message || err)
    return apiError('TTS_FAILED', 'Neural TTS synthesis failed.', 502)
  }
}
