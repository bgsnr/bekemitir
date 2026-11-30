import { BoundedLruCache } from '../../utils/lruCache'

interface FailureBucket {
  count: number
  resetAt: number
}

// Melindungi dari distributed brute-force per akun email (lintas IP) dalam O(1)
const emailLoginFailureBuckets = new BoundedLruCache<FailureBucket>({
  maxEntries: 5_000,
})

/**
 * Mengecek apakah akun email sedang terkunci sementara akibat terlalu banyak gagal login (O(1)).
 */
export function isEmailLoginRateLimited(
  email: string,
  maxFailures = 10,
  now = Date.now()
): { limited: boolean; retryAfterSec: number } {
  const key = email.trim().toLowerCase()
  const bucket = emailLoginFailureBuckets.get(key, now)
  if (!bucket || now >= bucket.resetAt) {
    return { limited: false, retryAfterSec: 0 }
  }
  if (bucket.count >= maxFailures) {
    return {
      limited: true,
      retryAfterSec: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)),
    }
  }
  return { limited: false, retryAfterSec: 0 }
}

/**
 * Mencatat kegagalan login untuk akun email tertentu dalam O(1).
 */
export function recordEmailLoginFailure(
  email: string,
  windowMs = 5 * 60_000,
  now = Date.now()
): void {
  const key = email.trim().toLowerCase()
  const bucket = emailLoginFailureBuckets.get(key, now)
  if (!bucket || now >= bucket.resetAt) {
    emailLoginFailureBuckets.set(key, { count: 1, resetAt: now + windowMs }, 32, windowMs, now)
  } else {
    bucket.count += 1
  }
}

export function clearEmailLoginFailures(email: string): void {
  emailLoginFailureBuckets.delete(email.trim().toLowerCase())
}

export function clearAllLoginAttempts(): void {
  emailLoginFailureBuckets.clear()
}
