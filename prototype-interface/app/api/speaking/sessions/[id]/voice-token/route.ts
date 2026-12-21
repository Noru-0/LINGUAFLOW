import { NextResponse } from 'next/server'
import { requireSpeakingUser, apiError } from '@/lib/speaking/api-auth'
import { checkSpeakingRateLimit } from '@/lib/speaking/rate-limit'
import { getOwnedSession } from '@/lib/speaking/repository'
import { getVoiceTokenProvider } from '@/lib/speaking/providers'

export const dynamic = 'force-dynamic'

export async function POST(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { user, errorResponse } = await requireSpeakingUser()
  if (errorResponse) return errorResponse

  const rate = checkSpeakingRateLimit(`voice_token:${user.userId}`, 30, 60_000)
  if (!rate.allowed) {
    return apiError('RATE_LIMITED', 'Too many voice token requests.', 429, {
      retryAfterSeconds: rate.retryAfterSeconds,
    })
  }

  try {
    const { id } = await context.params
    const session = await getOwnedSession(user.userId, id)
    if (!session) {
      return apiError('SESSION_NOT_FOUND', 'Speaking session not found.', 404)
    }
    if (session.status === 'completed') {
      return apiError('SESSION_ALREADY_COMPLETED', 'Cannot issue voice token for a completed session.', 409)
    }

    const provider = getVoiceTokenProvider()
    const credentials = await provider.createCredentials({
      sessionId: session.id,
      userId: user.userId,
      maxDurationSeconds: (session.voiceConfig.maxSessionMinutes || 10) * 60,
    })

    return NextResponse.json({ credentials })
  } catch (err) {
    console.error('[POST /api/speaking/sessions/:id/voice-token] Error:', err)
    return apiError('VOICE_TOKEN_FAILED', 'Could not issue voice credentials.', 500)
  }
}
