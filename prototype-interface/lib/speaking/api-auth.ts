import { NextResponse } from 'next/server'
import { getSession, type UserSessionPayload } from '@/lib/auth/session'

export function apiError(code: string, message: string, status: number, extra?: Record<string, unknown>) {
  return NextResponse.json(
    {
      error: {
        code,
        message,
        ...(extra || {}),
      },
    },
    { status }
  )
}

export async function requireSpeakingUser(): Promise<
  { user: UserSessionPayload; errorResponse: null } | { user: null; errorResponse: NextResponse }
> {
  const session = await getSession()
  if (!session || !session.userId) {
    return {
      user: null,
      errorResponse: apiError('UNAUTHORIZED', 'Authentication is required to access Speaking.', 401),
    }
  }
  return { user: session, errorResponse: null }
}
