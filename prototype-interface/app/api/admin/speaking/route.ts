import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { speakingPrompts } from '@/lib/db/schema'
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
          sql`LOWER(${speakingPrompts.topic}) LIKE ${`%${search}%`}`,
          sql`LOWER(${speakingPrompts.questionPrompt}) LIKE ${`%${search}%`}`
        )
      : undefined

    const selectFields = {
      id: speakingPrompts.id,
      part: speakingPrompts.part,
      topic: speakingPrompts.topic,
      questionPrompt: speakingPrompts.questionPrompt,
      createdAt: speakingPrompts.createdAt,
    }

    const list = whereClause
      ? await db
          .select(selectFields)
          .from(speakingPrompts)
          .where(whereClause)
          .orderBy(desc(speakingPrompts.createdAt))
          .limit(limit)
          .offset(offset)
      : await db
          .select(selectFields)
          .from(speakingPrompts)
          .orderBy(desc(speakingPrompts.createdAt))
          .limit(limit)
          .offset(offset)

    const countRows = whereClause
      ? await db.select({ value: count() }).from(speakingPrompts).where(whereClause)
      : await db.select({ value: count() }).from(speakingPrompts)

    const total = Number(countRows[0]?.value ?? list.length)
    const totalPages = Math.max(1, Math.ceil(total / limit))

    return NextResponse.json({
      success: true,
      prompts: list,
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
    const { part, topic, questionPrompt, cuePoints, modelResponse, suggestedVocabulary } = body

    if (!part || !topic || !questionPrompt) {
      return NextResponse.json({ success: false, error: 'Thiếu trường dữ liệu bắt buộc!' }, { status: 400 })
    }

    const newId = `spk_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`

    await db.insert(speakingPrompts).values({
      id: newId,
      part: parseInt(part, 10),
      topic,
      questionPrompt,
      cuePointsJson: typeof cuePoints === 'string' ? cuePoints : JSON.stringify(cuePoints || []),
      modelResponse: modelResponse || '',
      suggestedVocabularyJson: typeof suggestedVocabulary === 'string' ? suggestedVocabulary : JSON.stringify(suggestedVocabulary || []),
      createdAt: new Date().toISOString(),
    })

    return NextResponse.json({ success: true, message: 'Đã thêm bài Speaking thành công!' })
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

    await db.delete(speakingPrompts).where(eq(speakingPrompts.id, id))
    return NextResponse.json({ success: true, message: 'Đã xóa bài Speaking thành công!' })
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 })
  }
}
