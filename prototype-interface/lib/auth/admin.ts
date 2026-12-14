import { NextResponse } from 'next/server'
import { getSession, UserSessionPayload } from './session'
import { db } from '@/lib/db'
import { users } from '@/lib/db/schema'
import { eq } from 'drizzle-orm'

const ADMIN_CACHE_TTL_MS = 30_000
const globalForAdminCache = globalThis as unknown as {
  __lfAdminRoleCache?: Map<string, { isAdmin: boolean; expiresAt: number }>
}

function getAdminCache() {
  if (!globalForAdminCache.__lfAdminRoleCache) {
    globalForAdminCache.__lfAdminRoleCache = new Map()
  }
  return globalForAdminCache.__lfAdminRoleCache
}

export function invalidateAdminCache(userId?: string) {
  const cache = getAdminCache()
  if (userId) {
    cache.delete(userId)
  } else {
    cache.clear()
  }
}

export async function verifyAdminSession(): Promise<{ isAdmin: boolean; user: UserSessionPayload | null }> {
  const session = await getSession()
  if (!session) return { isAdmin: false, user: null }

  const cache = getAdminCache()
  const cached = cache.get(session.userId)
  if (cached && cached.expiresAt > Date.now()) {
    return {
      isAdmin: cached.isAdmin,
      user: cached.isAdmin ? { ...session, role: 'admin' } : session,
    }
  }

  try {
    const foundUsers = await db
      .select({ role: users.role, email: users.email })
      .from(users)
      .where(eq(users.id, session.userId))
      .limit(1)
    const user = foundUsers[0]

    const isAdmin = Boolean(user && (user.role === 'admin' || user.email === 'admin@linguaflow.com'))
    cache.set(session.userId, { isAdmin, expiresAt: Date.now() + ADMIN_CACHE_TTL_MS })

    if (isAdmin) {
      return { isAdmin: true, user: { ...session, role: 'admin' } }
    }
  } catch {
    // If DB check fails, fallback to session role check
    if (session.role === 'admin' || session.email === 'admin@linguaflow.com') {
      return { isAdmin: true, user: session }
    }
  }

  return { isAdmin: false, user: session }
}

export function unauthorizedAdminResponse() {
  return NextResponse.json(
    { success: false, error: 'Truy cập bị từ chối! Chức năng này chỉ dành riêng cho Quản trị viên (Admin).' },
    { status: 403 }
  )
}
