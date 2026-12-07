import type { Context, MiddlewareHandler } from 'hono'
import { config } from '../config/env'
import { clearAllLoginAttempts } from '../infrastructure/cache/loginAttemptCache'
import { BoundedLruCache } from '../utils/lruCache'
import { fail } from '../utils/response'

export interface RateLimitOptions {
  keyPrefix: string
  windowMs: number
  maxRequests: number
}

interface RateBucket {
  count: number
  resetAt: number
}

// shortcut: bucket rate-limit di memori 1 proses (1 VPS); pindah ke Redis bila API dijalankan multi-instance
const rateBuckets = new BoundedLruCache<RateBucket>({
  maxEntries: 10_000,
})

export function clearRateLimitBucketsForTests(): void {
  rateBuckets.clear()
  clearAllLoginAttempts()
}

/**
 * Mengekstrak IP klien dalam O(1).
 * Hanya mempercayai header proxy (CF-Connecting-IP / X-Forwarded-For) jika trustProxy = true,
 * sehingga mencegah bypass rate-limit melalui spoofing header X-Forwarded-For.
 */
export function extractClientIp(c: Context, trustProxy = config.trustProxy): string {
  if (trustProxy) {
    const cfIp = c.req.header('CF-Connecting-IP')
    if (cfIp) return cfIp.trim()
    const xff = c.req.header('X-Forwarded-For')
    if (xff) {
      const firstComma = xff.indexOf(',')
      return (firstComma >= 0 ? xff.slice(0, firstComma) : xff).trim()
    }
  }
  // Bun meneruskan instance server sebagai c.env; tanpa ini semua klien berbagi satu bucket
  const server = c.env as
    | { requestIP?: (req: Request) => { address: string } | null }
    | undefined
  return server?.requestIP?.(c.req.raw)?.address ?? '127.0.0.1'
}

/**
 * Rate Limiter Fixed-Window di atas BoundedLruCache dengan kompleksitas waktu O(1)
 * dan kompleksitas ruang terbatas O(K) (K <= 10.000).
 */
export function rateLimit(options: RateLimitOptions): MiddlewareHandler {
  const { keyPrefix, windowMs, maxRequests } = options

  return async (c, next) => {
    const ip = extractClientIp(c)
    const key = `${keyPrefix}:${ip}`
    const now = Date.now()

    let bucket = rateBuckets.get(key, now)
    if (!bucket || now >= bucket.resetAt) {
      bucket = { count: 1, resetAt: now + windowMs }
      rateBuckets.set(key, bucket, 32, windowMs, now)
    } else {
      bucket.count += 1
    }

    const remaining = Math.max(0, maxRequests - bucket.count)
    c.header('X-RateLimit-Limit', String(maxRequests))
    c.header('X-RateLimit-Remaining', String(remaining))

    if (bucket.count > maxRequests) {
      const retryAfterSec = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000))
      c.header('Retry-After', String(retryAfterSec))
      return fail(
        c,
        'RATE_LIMIT_EXCEEDED',
        `Terlalu banyak permintaan. Silakan coba lagi dalam ${retryAfterSec} detik.`,
        429
      )
    }

    await next()
  }
}
