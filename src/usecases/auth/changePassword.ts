import { config } from '../../config/env'
import type { ClientType } from '../../entities/auth'
import { toPublicUser, type PublicUserProfile } from '../../entities/user'
import { verifyGoogleIdToken } from '../../infrastructure/auth/googleIdToken'
import { getPgPool } from '../../infrastructure/database/client'
import { revokeAllUserTokens } from '../../repositories/refreshToken.repository'
import { findUserById, updateUserPasswordHash } from '../../repositories/user.repository'
import { hashPassword, verifyPasswordTimingSafe } from '../../utils/crypto'
import { createSessionTokens, type SessionTokens } from './createSession'

export type ChangePasswordResult =
  | { status: 'unavailable' }
  | { status: 'wrong_password' }
  | { status: 'google_mismatch' }
  | { status: 'ok'; session: SessionTokens; user: PublicUserProfile }

/**
 * Ganti kata sandi dengan salah satu bukti identitas:
 * - kata sandi lama (admin & warga), atau
 * - ID token Google yang baru dipilih ulang (warga lupa kata sandi; harus akun Google pemilik akun).
 * Semua sesi lama dicabut (perangkat lain keluar), lalu perangkat ini mendapat sesi baru.
 */
export async function changeOwnPassword(params: {
  userId: string
  clientType: ClientType
  newPassword: string
  currentPassword?: string
  googleIdToken?: string
}): Promise<ChangePasswordResult> {
  const pool = getPgPool()
  const user = await findUserById(pool, params.userId)
  // Akun nonaktif yang access token-nya belum kedaluwarsa tidak boleh mendapat sesi baru
  if (!user?.isActive) return { status: 'unavailable' }

  if (params.currentPassword !== undefined) {
    if (!(await verifyPasswordTimingSafe(params.currentPassword, user.passwordHash))) {
      return { status: 'wrong_password' }
    }
  } else {
    const identity = params.googleIdToken
      ? await verifyGoogleIdToken(params.googleIdToken, config.googleClientIds)
      : null
    if (!identity || !user.googleSub || identity.sub !== user.googleSub) {
      return { status: 'google_mismatch' }
    }
  }

  const newHash = await hashPassword(params.newPassword)
  await pool.begin(async (tx) => {
    await updateUserPasswordHash(tx, user.id, newHash)
    await revokeAllUserTokens(tx, user.id)
  })
  return {
    status: 'ok',
    session: await createSessionTokens(user, params.clientType),
    user: toPublicUser(user),
  }
}
