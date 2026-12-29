import { NextResponse } from 'next/server'
import { searchContextualImages, ImageProvider } from '@/services/unsplash-service'

export const dynamic = 'force-dynamic'

type ApiImageResult = {
  url: string
  thumbUrl: string
  alt: string
  author: string
  authorUrl: string
  pageUrl: string
  source: ImageProvider
}

// In-memory cache so repeated reviews of the same word don't re-hit external APIs.
const cache = new Map<string, { at: number; images: ApiImageResult[] }>()
const CACHE_TTL_MS = 1000 * 60 * 60 * 6 // 6 hours

function normalizeQuery(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9\s'-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .slice(0, 3)
    .join(' ')
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const raw = searchParams.get('q') || ''
  const query = normalizeQuery(raw)

  if (!query) {
    return NextResponse.json({ images: [] })
  }

  const cached = cache.get(query)
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) {
    return NextResponse.json({ query, images: cached.images, cached: true })
  }

  try {
    let rawResults = await searchContextualImages(query, 6)
    // Fall back to a broader query if the exact multi-word term has no results.
    if (rawResults.length === 0 && query.includes(' ')) {
      rawResults = await searchContextualImages(query.split(' ')[0], 6)
    }

    const images: ApiImageResult[] = rawResults.map((item) => ({
      url: item.imageUrl,
      thumbUrl: item.thumbnailUrl,
      alt: item.alt || query,
      author: item.photographer || 'Unknown',
      authorUrl: item.authorUrl || item.sourceUrl,
      pageUrl: item.sourceUrl,
      source: item.source || 'fallback',
    }))

    if (images.length > 0) {
      cache.set(query, { at: Date.now(), images })
    }
    return NextResponse.json({ query, images })
  } catch (error) {
    console.error('Image search error:', error)
    return NextResponse.json({ query, images: [], error: 'Image search failed' }, { status: 200 })
  }
}
