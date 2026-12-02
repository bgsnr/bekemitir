import { config } from '../../config/env'
import type { ClientType } from '../../entities/auth'
import { toPublicUser, type PublicUserProfile } from '../../entities/user'
import { getPgPool } from '../../infrastructure/database/client'
import {
  countActiveTokensInFamily,
  findRefreshTokenByHash,
  insertRefreshToken,
  revokeActiveTokensInFamily,
  revokeRefreshTokenById,
} from '../../repositories/refreshToken.repository'
import { findUserById } from '../../repositories/user.repository'
import { generateRefreshTokenPair, hashTokenSha256, signAccessToken } from '../../utils/crypto'

export type RotateRefreshResult =
  | {
      status: 'ok'
      accessToken: string
      refreshToken: string
      expiresIn: number
      user: PublicUserProfile
      clientType: ClientType
      graceRetry: boolean
    }
  | { status: 'invalid' | 'expired' | 'reuse_detected' }

/**
 * Merotasi Refresh Token dalam O(log N) dengan fitur Refresh Token Reuse Detection
 * yang dilengkapi Grace Window (default 15 detik) untuk toleransi sinyal lemah / request paralel.
 * - Jika token sudah revoked <= graceWindowSeconds yang lalu: terbitkan token baru tanpa memutus sesi.
 * - Jika token sudah revoked > graceWindowSeconds yang lalu: cabut seluruh family_id (indikasi pencurian token!).
 */
export async function rotateRefreshToken(
  rawRefreshToken: string,
  options?: { now?: Date; graceWindowSeconds?: number }
): Promise<RotateRefreshResult> {
  if (!rawRefreshToken || rawRefreshToken.length > 256) {
    return { status: 'invalid' }
  }

  const incomingHash = hashTokenSha256(rawRefreshToken)
  const now = options?.now ?? new Date()
  const graceWindowSec = options?.graceWindowSeconds ?? config.REFRESH_GRACE_WINDOW_SECONDS

  const pool = getPgPool()
  const existing = await findRefreshTokenByHash(pool, incomingHash)
  if (!existing) {
    return { status: 'invalid' }
  }

  let isGraceRetry = false

  if (existing.revoked_at !== null) {
    const revokedAtMs = new Date(existing.revoked_at).getTime()
    const elapsedSec = (now.getTime() - revokedAtMs) / 1000

    if (elapsedSec > graceWindowSec) {
      await revokeActiveTokensInFamily(pool, existing.family_id)
      return { status: 'reuse_detected' }
    }

    // Pastikan keluarga sesi ini belum dicabut seluruhnya oleh reuse_detected sebelumnya
    if ((await countActiveTokensInFamily(pool, existing.family_id)) === 0) {
      return { status: 'reuse_detected' }
    }

    isGraceRetry = true
  }

  const expTime = new Date(existing.expires_at).getTime()
  if (now.getTime() >= expTime) {
    if (!isGraceRetry) {
      await revokeRefreshTokenById(pool, existing.id)
    }
    return { status: 'expired' }
  }

  const user = await findUserById(pool, existing.user_id)
  if (!user || !user.isActive) {
    // Akun dinonaktifkan admin: sesi ini tidak boleh diperpanjang lagi
    await revokeActiveTokensInFamily(pool, existing.family_id)
    return { status: 'invalid' }
  }

  const { rawToken: nextRawToken, tokenHash: nextHash } = generateRefreshTokenPair()
  const nextExpiresAt = new Date(
    now.getTime() + config.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000
  ).toISOString()

  await pool.begin(async (tx) => {
    if (!isGraceRetry) {
      await revokeRefreshTokenById(tx, existing.id)
    }
    await insertRefreshToken(tx, {
      id: crypto.randomUUID(),
      userId: user.id,
      familyId: existing.family_id,
      tokenHash: nextHash,
      clientType: existing.client_type,
      expiresAtIso: nextExpiresAt,
    })
  })

  const accessToken = await signAccessToken({
    userId: user.id,
    role: user.role,
    client: existing.client_type,
  })

  return {
    status: 'ok',
    accessToken,
    refreshToken: nextRawToken,
    expiresIn: config.ACCESS_TOKEN_TTL_SECONDS,
    user: toPublicUser(user),
    clientType: existing.client_type,
    graceRetry: isGraceRetry,
  }
}
