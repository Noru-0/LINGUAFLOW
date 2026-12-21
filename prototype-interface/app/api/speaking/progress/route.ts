import { NextResponse } from 'next/server'
import { requireSpeakingUser, apiError } from '@/lib/speaking/api-auth'
import { getSpeakingProgressAnalytics } from '@/lib/speaking/repository'

export const dynamic = 'force-dynamic'

export async function GET() {
  const { user, errorResponse } = await requireSpeakingUser()
  if (errorResponse) return errorResponse

  try {
    const progress = await getSpeakingProgressAnalytics(user.userId)
    return NextResponse.json({ progress })
  } catch (err) {
    console.error('[GET /api/speaking/progress] Error:', err)
    return apiError('PROGRESS_LOAD_FAILED', 'Could not load speaking progress.', 500)
  }
}
