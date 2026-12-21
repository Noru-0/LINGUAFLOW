interface Bucket {
  timestamps: number[]
}

const buckets = new Map<string, Bucket>()

/**
 * Lightweight in-memory sliding-window rate limiter for speaking endpoints
 * (session creation, voice-token issuance, and evaluation).
 */
export function checkSpeakingRateLimit(
  key: string,
  limit: number,
  windowMs: number
): { allowed: boolean; retryAfterSeconds: number } {
  const now = Date.now()
  const cutoff = now - windowMs
  const bucket = buckets.get(key) || { timestamps: [] }
  bucket.timestamps = bucket.timestamps.filter((t) => t > cutoff)

  if (bucket.timestamps.length >= limit) {
    const oldest = bucket.timestamps[0]
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000))
    buckets.set(key, bucket)
    return { allowed: false, retryAfterSeconds }
  }

  bucket.timestamps.push(now)
  buckets.set(key, bucket)
  return { allowed: true, retryAfterSeconds: 0 }
}

export function resetSpeakingRateLimits() {
  buckets.clear()
}
