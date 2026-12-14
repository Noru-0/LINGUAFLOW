import { NextResponse } from 'next/server'
import { getSession } from '@/lib/auth/session'
import { verifyAdminSession } from '@/lib/auth/admin'
import { seedDatabase } from '@/lib/db/seed'

export const dynamic = 'force-dynamic'

export async function GET() {
  const session = await getSession()

  if (!session) {
    // Only ensure seed when unauthenticated (demo/first-boot path)
    await seedDatabase().catch(() => {})
    return NextResponse.json({ user: null, isDemo: false })
  }

  const { isAdmin } = await verifyAdminSession()

  return NextResponse.json({
    user: {
      ...session,
      role: isAdmin ? 'admin' : (session as any).role || 'user',
    },
    isDemo: false,
  })
}
