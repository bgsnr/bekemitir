import type { ClientType, UserRole } from '../../entities/auth'
import { toPublicUser, type PublicUserProfile, type UserRecord } from '../../entities/user'
import {
  clearEmailLoginFailures,
  isEmailLoginRateLimited,
  recordEmailLoginFailure,
} from '../../infrastructure/cache/loginAttemptCache'
import { getPgPool } from '../../infrastructure/database/client'
import { findUserByEmail, findUserByUsername } from '../../repositories/user.repository'
import { verifyPasswordTimingSafe } from '../../utils/crypto'
import { createSessionTokens, type SessionTokens } from './createSession'

export type LoginResult =
  | { status: 'locked'; retryAfterSec: number }
  | { status: 'invalid' }
  | { status: 'ok'; session: SessionTokens; user: PublicUserProfile }

/**
 * Login kata sandi dengan proteksi brute-force per akun (lintas IP). Peran dikunci per jalur:
 * admin hanya lewat username (web), warga hanya lewat email (app). Verifikasi Argon2id selalu
 * dijalankan (constant-time) meskipun akun tidak ditemukan atau perannya salah.
 */
async function loginWithPassword(params: {
  lockKey: string
  password: string
  role: Exclude<UserRole, 'anon'>
  clientType: ClientType
  find: () => Promise<UserRecord | null>
}): Promise<LoginResult> {
  const limit = isEmailLoginRateLimited(params.lockKey)
  if (limit.limited) return { status: 'locked', retryAfterSec: limit.retryAfterSec }

  const user = await params.find()
  const isPasswordValid = await verifyPasswordTimingSafe(params.password, user?.passwordHash ?? null)
  if (!user || !isPasswordValid || !user.isActive || user.role !== params.role) {
    recordEmailLoginFailure(params.lockKey)
    return { status: 'invalid' }
  }

  clearEmailLoginFailures(params.lockKey)
  const session = await createSessionTokens(user, params.clientType)
  return { status: 'ok', session, user: toPublicUser(user) }
}

/** Admin di web: username + kata sandi → sesi cookie. */
export function loginAdmin(username: string, password: string): Promise<LoginResult> {
  return loginWithPassword({
    lockKey: `admin:${username}`,
    password,
    role: 'admin',
    clientType: 'web',
    find: () => findUserByUsername(getPgPool(), username),
  })
}

/** Warga di app: email Google + kata sandi → token mobile. */
export function loginWargaWithPassword(email: string, password: string): Promise<LoginResult> {
  return loginWithPassword({
    lockKey: `warga:${email}`,
    password,
    role: 'warga',
    clientType: 'mobile',
    find: () => findUserByEmail(getPgPool(), email),
  })
}
