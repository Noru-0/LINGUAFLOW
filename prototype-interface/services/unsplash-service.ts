import axios from 'axios';

export type ImageProvider = 'unsplash' | 'pexels' | 'pixabay' | 'wikipedia' | 'wikimedia' | 'openverse' | 'fallback';

export interface ImageResult {
  imageUrl: string;
  thumbnailUrl: string;
  photographer: string;
  sourceUrl: string;
  authorUrl?: string;
  alt?: string;
  source?: ImageProvider;
}

const RATE_LIMIT_COOLDOWN_MS = 15 * 60 * 1000; // 15 minutes cooldown after 403/429
const providerCooldownUntil = new Map<ImageProvider, number>();
const WIKI_USER_AGENT = 'LinguaFlowVocabApp/1.6 (https://github.com/Noru-0/LINGUAFLOW)';

function isProviderCoolingDown(provider: ImageProvider): boolean {
  const until = providerCooldownUntil.get(provider);
  if (!until) return false;
  if (Date.now() >= until) {
    providerCooldownUntil.delete(provider);
    return false;
  }
  return true;
}

function markRateLimited(provider: ImageProvider, reason?: string) {
  providerCooldownUntil.set(provider, Date.now() + RATE_LIMIT_COOLDOWN_MS);
  console.warn(`[Image Service] ${provider} rate-limited (${reason || '429/403'}), cooling down for 15m.`);
}

function checkAxiosRateLimit(provider: ImageProvider, error: any) {
  const status = error?.response?.status;
  const remaining = error?.response?.headers?.['x-ratelimit-remaining'];
  if (status === 429 || status === 403 || remaining === '0') {
    markRateLimited(provider, `HTTP ${status}`);
  }
}

function buildSearchQuery(term: string, contextHint?: string): string {
  const cleanTerm = term.trim().toLowerCase();
  if (!contextHint) return cleanTerm;
  const keywords = contextHint
    .replace(/[^\w\s]/gi, '')
    .split(/\s+/)
    .filter((w) => w.length > 4 && !['something', 'someone', 'action', 'state', 'process', 'thing'].includes(w.toLowerCase()));
  return keywords.length > 0 ? `${cleanTerm} ${keywords[0]}` : cleanTerm;
}

async function searchUnsplash(query: string, limit: number): Promise<ImageResult[]> {
  const key = process.env.UNSPLASH_ACCESS_KEY;
  if (!key || isProviderCoolingDown('unsplash')) return [];

  try {
    const res = await axios.get('https://api.unsplash.com/search/photos', {
      params: {
        query,
        page: 1,
        per_page: limit,
        orientation: 'landscape',
        content_filter: 'high',
      },
      headers: {
        Authorization: `Client-ID ${key}`,
        'Accept-Version': 'v1',
      },
      timeout: 5000,
    });

    if (res.headers?.['x-ratelimit-remaining'] === '0') {
      markRateLimited('unsplash', 'x-ratelimit-remaining=0');
    }

    const photos = Array.isArray(res.data?.results) ? res.data.results : [];
    return photos
      .filter((p: any) => p?.urls?.small || p?.urls?.regular)
      .map((photo: any) => ({
        imageUrl: photo.urls.small || photo.urls.regular,
        thumbnailUrl: photo.urls.thumb || photo.urls.small,
        photographer: photo.user?.name || 'Unsplash',
        authorUrl: photo.user?.links?.html || 'https://unsplash.com',
        sourceUrl: photo.links?.html || 'https://unsplash.com',
        alt: photo.alt_description || photo.description || query,
        source: 'unsplash' as const,
      }));
  } catch (error: any) {
    checkAxiosRateLimit('unsplash', error);
    return [];
  }
}

async function searchPexels(query: string, limit: number): Promise<ImageResult[]> {
  const key = process.env.PEXELS_API_KEY;
  if (!key || isProviderCoolingDown('pexels')) return [];

  try {
    const res = await axios.get('https://api.pexels.com/v1/search', {
      params: {
        query,
        per_page: limit,
        orientation: 'landscape',
      },
      headers: {
        Authorization: key,
      },
      timeout: 5000,
    });

    if (res.headers?.['x-ratelimit-remaining'] === '0') {
      markRateLimited('pexels', 'x-ratelimit-remaining=0');
    }

    const photos = Array.isArray(res.data?.photos) ? res.data.photos : [];
    return photos
      .filter((p: any) => p?.src?.medium || p?.src?.large)
      .map((photo: any) => ({
        imageUrl: photo.src.medium || photo.src.large,
        thumbnailUrl: photo.src.small || photo.src.tiny || photo.src.medium,
        photographer: photo.photographer || 'Pexels',
        authorUrl: photo.photographer_url || 'https://www.pexels.com',
        sourceUrl: photo.url || 'https://www.pexels.com',
        alt: photo.alt || query,
        source: 'pexels' as const,
      }));
  } catch (error: any) {
    checkAxiosRateLimit('pexels', error);
    return [];
  }
}

async function searchPixabay(query: string, limit: number): Promise<ImageResult[]> {
  const key = process.env.PIXABAY_API_KEY;
  if (!key || isProviderCoolingDown('pixabay')) return [];

  try {
    const res = await axios.get('https://pixabay.com/api/', {
      params: {
        key,
        q: query,
        image_type: 'photo',
        orientation: 'horizontal',
        safesearch: 'true',
        per_page: Math.max(3, limit), // Pixabay requires per_page >= 3
      },
      timeout: 5000,
    });

    if (res.headers?.['x-ratelimit-remaining'] === '0') {
      markRateLimited('pixabay', 'x-ratelimit-remaining=0');
    }

    const hits = Array.isArray(res.data?.hits) ? res.data.hits : [];
    return hits
      .slice(0, limit)
      .filter((h: any) => h?.webformatURL || h?.previewURL)
      .map((hit: any) => ({
        imageUrl: hit.webformatURL || hit.previewURL,
        thumbnailUrl: hit.previewURL || hit.webformatURL,
        photographer: hit.user || 'Pixabay',
        authorUrl: hit.user_id ? `https://pixabay.com/users/${hit.user}-${hit.user_id}/` : 'https://pixabay.com',
        sourceUrl: hit.pageURL || 'https://pixabay.com',
        alt: hit.tags || query,
        source: 'pixabay' as const,
      }));
  } catch (error: any) {
    checkAxiosRateLimit('pixabay', error);
    return [];
  }
}

async function searchWikipedia(query: string, limit: number): Promise<ImageResult[]> {
  if (isProviderCoolingDown('wikipedia')) return [];

  try {
    const res = await axios.get('https://en.wikipedia.org/w/api.php', {
      params: {
        action: 'query',
        generator: 'search',
        gsrsearch: query,
        gsrlimit: Math.min(10, Math.max(4, limit * 2)),
        prop: 'pageimages',
        piprop: 'thumbnail',
        pithumbsize: 640,
        format: 'json',
      },
      headers: { 'User-Agent': WIKI_USER_AGENT },
      timeout: 4500,
    });

    const pages = Object.values(res.data?.query?.pages || {}) as any[];
    const valid = pages
      .filter((p) => p?.thumbnail?.source && !/\.svg(\?|$)/i.test(p.thumbnail.source))
      .sort((a, b) => (a.index ?? 999) - (b.index ?? 999))
      .slice(0, limit);

    return valid.map((p) => ({
      imageUrl: p.thumbnail.source,
      thumbnailUrl: p.thumbnail.source,
      photographer: 'Wikipedia / Wikimedia',
      authorUrl: `https://en.wikipedia.org/?curid=${p.pageid}`,
      sourceUrl: `https://en.wikipedia.org/?curid=${p.pageid}`,
      alt: p.title || query,
      source: 'wikipedia' as const,
    }));
  } catch (error: any) {
    checkAxiosRateLimit('wikipedia', error);
    return [];
  }
}

async function searchWikimediaCommons(query: string, limit: number): Promise<ImageResult[]> {
  if (isProviderCoolingDown('wikimedia')) return [];

  try {
    const res = await axios.get('https://commons.wikimedia.org/w/api.php', {
      params: {
        action: 'query',
        generator: 'search',
        gsrsearch: query,
        gsrnamespace: 6,
        gsrlimit: Math.min(10, Math.max(5, limit * 2)),
        prop: 'imageinfo',
        iiprop: 'url',
        iiurlwidth: 640,
        format: 'json',
      },
      headers: { 'User-Agent': WIKI_USER_AGENT },
      timeout: 4500,
    });

    if (res.data?.error?.code === 'cirrussearch-too-busy-error') {
      return [];
    }

    const pages = Object.values(res.data?.query?.pages || {}) as any[];
    const valid = pages
      .filter((p) => {
        const info = p?.imageinfo?.[0];
        return info?.thumburl && /\.(jpe?g|png|webp)$/i.test(p.title || '');
      })
      .sort((a, b) => (a.index ?? 999) - (b.index ?? 999))
      .slice(0, limit);

    return valid.map((p) => {
      const info = p.imageinfo[0];
      return {
        imageUrl: info.thumburl,
        thumbnailUrl: info.thumburl,
        photographer: 'Wikimedia Commons',
        authorUrl: info.descriptionurl || 'https://commons.wikimedia.org',
        sourceUrl: info.descriptionurl || info.url || 'https://commons.wikimedia.org',
        alt: (p.title || query).replace(/^File:/i, ''),
        source: 'wikimedia' as const,
      };
    });
  } catch (error: any) {
    checkAxiosRateLimit('wikimedia', error);
    return [];
  }
}

async function searchOpenverse(query: string, limit: number): Promise<ImageResult[]> {
  if (isProviderCoolingDown('openverse')) return [];

  try {
    const res = await axios.get('https://api.openverse.org/v1/images/', {
      params: {
        q: query,
        page_size: limit,
        license_type: 'commercial',
        mature: 'false',
      },
      timeout: 4500,
    });

    const items = Array.isArray(res.data?.results) ? res.data.results : [];
    return items
      .filter((item: any) => item?.url)
      .map((item: any) => ({
        imageUrl: item.url,
        thumbnailUrl: item.thumbnail || item.url,
        photographer: item.creator || 'Openverse Community',
        authorUrl: item.creator_url || 'https://openverse.org',
        sourceUrl: item.foreign_landing_url || item.url,
        alt: item.title || query,
        source: 'openverse' as const,
      }));
  } catch (error: any) {
    checkAxiosRateLimit('openverse', error);
    return [];
  }
}

/**
 * Multi-provider free image search with automatic rate-limit cooldown fallback:
 * Unsplash -> Pexels -> Pixabay -> Wikipedia -> Wikimedia Commons -> Openverse
 */
export async function searchContextualImages(
  term: string,
  limit = 6,
  contextHint?: string
): Promise<ImageResult[]> {
  const cleanTerm = term.trim().toLowerCase();
  if (!cleanTerm) return [];

  const contextQuery = buildSearchQuery(cleanTerm, contextHint);
  const providers: Array<(q: string, n: number) => Promise<ImageResult[]>> = [
    searchUnsplash,
    searchPexels,
    searchPixabay,
    searchWikipedia,
    searchWikimediaCommons,
    searchOpenverse,
  ];

  for (const providerFn of providers) {
    let results = await providerFn(contextQuery, limit);
    if (results.length === 0 && contextQuery !== cleanTerm) {
      results = await providerFn(cleanTerm, limit);
    }
    if (results.length > 0) {
      return results;
    }
  }

  return [];
}

export async function fetchContextualImage(
  term: string,
  contextHint?: string
): Promise<ImageResult | null> {
  const cleanTerm = term.trim().toLowerCase();
  if (!cleanTerm) return null;

  const results = await searchContextualImages(cleanTerm, 1, contextHint);
  if (results.length > 0) {
    return results[0];
  }

  // Guaranteed visual fallback
  return {
    imageUrl: 'https://images.unsplash.com/photo-1456513080510-7bf3a84b82f8?w=400&auto=format&fit=crop&q=80',
    thumbnailUrl: 'https://images.unsplash.com/photo-1456513080510-7bf3a84b82f8?w=200&auto=format&fit=crop&q=80',
    photographer: 'Unsplash Community',
    sourceUrl: 'https://unsplash.com',
    source: 'fallback',
  };
}
