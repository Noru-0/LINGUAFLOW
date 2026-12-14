import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { users } from '@/lib/db/schema'
import { eq, desc, sql, or } from 'drizzle-orm'
import bcrypt from 'bcryptjs'
import { verifyAdminSession, unauthorizedAdminResponse, invalidateAdminCache } from '@/lib/auth/admin'

export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  const { isAdmin } = await verifyAdminSession()
  if (!isAdmin) return unauthorizedAdminResponse()
  try {
    const { searchParams } = new URL(req.url)
    const search = (searchParams.get('search') || '').trim().toLowerCase()
    const limit = Math.min(Math.max(parseInt(searchParams.get('limit') || '100', 10) || 100, 1), 500)
    const page = Math.max(parseInt(searchParams.get('page') || '1', 10) || 1, 1)
    const offset = (page - 1) * limit

    const whereClause = search
      ? or(
          sql`LOWER(${users.name}) LIKE ${`%${search}%`}`,
          sql`LOWER(${users.email}) LIKE ${`%${search}%`}`
        )
      : undefined

    const baseQuery = db
      .select({
        id: users.id,
        name: users.name,
        email: users.email,
        role: users.role,
        createdAt: users.createdAt,
      })
      .from(users)

    const userList = whereClause
      ? await baseQuery.where(whereClause).orderBy(desc(users.createdAt)).limit(limit).offset(offset)
      : await baseQuery.orderBy(desc(users.createdAt)).limit(limit).offset(offset)

    return NextResponse.json({ success: true, users: userList, page, limit })
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 })
  }
}

export async function POST(req: Request) {
  const { isAdmin } = await verifyAdminSession()
  if (!isAdmin) return unauthorizedAdminResponse()
  try {
    const body = await req.json()
    const { name, email, password } = body

    if (!name || !email || !password) {
      return NextResponse.json({ success: false, error: 'Thiếu thông tin người dùng!' }, { status: 400 })
    }

    const hashedPassword = await bcrypt.hash(password, 10)
    const userId = `usr_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`

    await db.insert(users).values({
      id: userId,
      name,
      email,
      passwordHash: hashedPassword,
      createdAt: new Date().toISOString(),
    })

    return NextResponse.json({ success: true, message: 'Đã tạo tài khoản người dùng thành công!' })
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 })
  }
}

export async function DELETE(req: Request) {
  const { isAdmin } = await verifyAdminSession()
  if (!isAdmin) return unauthorizedAdminResponse()
  try {
    const { searchParams } = new URL(req.url)
    const id = searchParams.get('id')

    if (!id) {
      return NextResponse.json({ success: false, error: 'Thiếu User ID' }, { status: 400 })
    }

    await db.delete(users).where(eq(users.id, id))
    invalidateAdminCache(id)

    return NextResponse.json({ success: true, message: 'Đã xóa người dùng thành công!' })
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 })
  }
}
