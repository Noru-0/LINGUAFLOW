import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { collocations } from '@/lib/db/schema'
import { eq, desc, sql, or, count } from 'drizzle-orm'
import { verifyAdminSession, unauthorizedAdminResponse } from '@/lib/auth/admin'

export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  const { isAdmin } = await verifyAdminSession()
  if (!isAdmin) return unauthorizedAdminResponse()

  try {
    const { searchParams } = new URL(req.url)
    const search = (searchParams.get('search') || '').trim().toLowerCase()
    const limit = Math.min(Math.max(parseInt(searchParams.get('limit') || '50', 10) || 50, 1), 200)
    const page = Math.max(parseInt(searchParams.get('page') || '1', 10) || 1, 1)
    const offset = (page - 1) * limit

    const whereClause = search
      ? or(
          sql`LOWER(${collocations.fullPhrase}) LIKE ${`%${search}%`}`,
          sql`LOWER(${collocations.meaningVi}) LIKE ${`%${search}%`}`,
          sql`LOWER(${collocations.ieltsTopic}) LIKE ${`%${search}%`}`
        )
      : undefined

    const selectFields = {
      id: collocations.id,
      headWord: collocations.headWord,
      tailChunk: collocations.tailChunk,
      fullPhrase: collocations.fullPhrase,
      meaningVi: collocations.meaningVi,
      cefrLevel: collocations.cefrLevel,
      ieltsTopic: collocations.ieltsTopic,
      createdAt: collocations.createdAt,
    }

    const list = whereClause
      ? await db
          .select(selectFields)
          .from(collocations)
          .where(whereClause)
          .orderBy(desc(collocations.createdAt))
          .limit(limit)
          .offset(offset)
      : await db
          .select(selectFields)
          .from(collocations)
          .orderBy(desc(collocations.createdAt))
          .limit(limit)
          .offset(offset)

    const countRows = whereClause
      ? await db.select({ value: count() }).from(collocations).where(whereClause)
      : await db.select({ value: count() }).from(collocations)

    const total = Number(countRows[0]?.value ?? list.length)
    const totalPages = Math.max(1, Math.ceil(total / limit))

    return NextResponse.json({
      success: true,
      collocations: list,
      total,
      page,
      limit,
      totalPages,
    })
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 })
  }
}

export async function POST(req: Request) {
  const { isAdmin } = await verifyAdminSession()
  if (!isAdmin) return unauthorizedAdminResponse()

  try {
    const body = await req.json()
    const { headWord, tailChunk, fullPhrase, meaningVi, exampleSentence, cefrLevel, ieltsTopic } = body

    if (!headWord || !tailChunk || !fullPhrase || !meaningVi || !exampleSentence) {
      return NextResponse.json({ success: false, error: 'Thiếu trường dữ liệu bắt buộc!' }, { status: 400 })
    }

    const newId = `colloc_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`

    await db.insert(collocations).values({
      id: newId,
      headWord,
      tailChunk,
      fullPhrase,
      meaningVi,
      exampleSentence,
      cefrLevel: cefrLevel || 'C1',
      ieltsTopic: ieltsTopic || 'General IELTS',
      createdAt: new Date().toISOString(),
    })

    return NextResponse.json({ success: true, message: 'Đã thêm Collocation mới thành công!' })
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
      return NextResponse.json({ success: false, error: 'Thiếu ID' }, { status: 400 })
    }

    await db.delete(collocations).where(eq(collocations.id, id))
    return NextResponse.json({ success: true, message: 'Đã xóa Collocation thành công!' })
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 })
  }
}
