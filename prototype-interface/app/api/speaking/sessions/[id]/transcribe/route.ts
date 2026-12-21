import { NextResponse } from 'next/server'
import { requireSpeakingUser, apiError } from '@/lib/speaking/api-auth'
import { checkSpeakingRateLimit } from '@/lib/speaking/rate-limit'
import { getOwnedSession } from '@/lib/speaking/repository'
import { getSpeechToTextProvider } from '@/lib/speaking/providers'

export const dynamic = 'force-dynamic'

const MAX_AUDIO_BYTES = 10 * 1024 * 1024 // 10 MB safety cap

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { user, errorResponse } = await requireSpeakingUser()
  if (errorResponse) return errorResponse

  const rate = checkSpeakingRateLimit(`transcribe:${user.userId}`, 40, 60_000)
  if (!rate.allowed) {
    return apiError('RATE_LIMITED', 'Too many transcription requests. Please wait a moment.', 429, {
      retryAfterSeconds: rate.retryAfterSeconds,
    })
  }

  try {
    const { id } = await context.params
    const session = await getOwnedSession(user.userId, id)
    if (!session) {
      return apiError('SESSION_NOT_FOUND', 'Speaking session not found.', 404)
    }

    const contentType = req.headers.get('content-type') || ''
    let audioBase64 = ''
    let mimeType = 'audio/webm'

    if (contentType.includes('multipart/form-data')) {
      const formData = await req.formData()
      const file = formData.get('audio')
      if (!file || !(file instanceof Blob)) {
        return apiError('AUDIO_REQUIRED', 'Audio recording is required.', 400)
      }
      if (file.size === 0) {
        return apiError('EMPTY_AUDIO', 'Recorded audio clip was empty.', 400)
      }
      if (file.size > MAX_AUDIO_BYTES) {
        return apiError('AUDIO_TOO_LARGE', 'Audio clip exceeds the 10MB limit.', 413)
      }
      const arrayBuf = await file.arrayBuffer()
      audioBase64 = Buffer.from(arrayBuf).toString('base64')
      mimeType = file.type || 'audio/webm'
    } else {
      const body = await req.json()
      audioBase64 = typeof body.audioBase64 === 'string' ? body.audioBase64 : ''
      mimeType = typeof body.mimeType === 'string' ? body.mimeType : 'audio/webm'
      if (!audioBase64) {
        return apiError('AUDIO_REQUIRED', 'Audio payload is required.', 400)
      }
    }

    const stt = getSpeechToTextProvider()
    const result = await stt.transcribe({
      audioBase64,
      mimeType,
      lang: session.voiceConfig?.lang || 'en-US',
    })

    return NextResponse.json({
      transcriptText: result.transcriptText,
      provider: result.provider,
      model: result.model,
    })
  } catch (err: any) {
    if (err?.message === 'STT_NOT_CONFIGURED') {
      return apiError(
        'STT_NOT_CONFIGURED',
        'Server speech-to-text API key is not configured.',
        503
      )
    }
    console.error('[POST /api/speaking/sessions/:id/transcribe] Error:', err)
    return apiError(
      'TRANSCRIBE_FAILED',
      'Could not transcribe audio clip. Please try speaking again or type your response.',
      500
    )
  }
}
