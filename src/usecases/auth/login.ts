import type { ClientType } from '../../entities/auth'
import { toPublicUser, type PublicUserProfile } from '../../entities/user'
import {
  clearEmailLoginFailures,
  isEmailLoginRateLimited,
  recordEmailLoginFailure,
} from '../../infrastructure/cache/loginAttemptCache'
import { getPgPool } from '../../infrastructure/database/client'
import { findUserByEmail } from '../../repositories/user.repository'
import { verifyPasswordTimingSafe } from '../../utils/crypto'
import { createSessionTokens, type SessionTokens } from './createSession'

export type LoginResult =
  | { status: 'locked'; retryAfterSec: number }
  | { status: 'invalid' }
  | { status: 'ok'; session: SessionTokens; user: PublicUserProfile }

/**
 * Login email + kata sandi dengan proteksi brute-force per akun (lintas IP).
 * Verifikasi Argon2id selalu dijalankan (constant-time) meskipun email tidak ditemukan.
 */
export async function loginWithPassword(params: {
  email: string
  password: string
  clientType: ClientType
}): Promise<LoginResult> {
  const emailLimit = isEmailLoginRateLimited(params.email)
  if (emailLimit.limited) {
    return { status: 'locked', retryAfterSec: emailLimit.retryAfterSec }
  }

  const user = await findUserByEmail(getPgPool(), params.email.trim().toLowerCase())
  const isPasswordValid = await verifyPasswordTimingSafe(
    params.password,
    user?.passwordHash ?? null
  )

  // Akun warga tidak punya kata sandi (login Google) → selalu ditolak di sini
  if (!user || !isPasswordValid || !user.isActive) {
    recordEmailLoginFailure(params.email)
    return { status: 'invalid' }
  }

  clearEmailLoginFailures(params.email)
  const session = await createSessionTokens(user, params.clientType)
  return { status: 'ok', session, user: toPublicUser(user) }
}
