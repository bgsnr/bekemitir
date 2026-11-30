import { config } from '../../config/env'
import type { ClientType } from '../../entities/auth'
import type { UserRecord } from '../../entities/user'
import { getPgPool } from '../../infrastructure/database/client'
import { insertRefreshToken } from '../../repositories/refreshToken.repository'
import { generateRefreshTokenPair, signAccessToken } from '../../utils/crypto'

export interface SessionTokens {
  accessToken: string
  refreshToken: string
  expiresIn: number
}

/**
 * Menerbitkan pasangan Access Token + Refresh Token baru untuk sesi login.
 * Hanya SHA-256 hash dari refresh token yang disimpan di database.
 */
export async function createSessionTokens(
  user: UserRecord,
  clientType: ClientType
): Promise<SessionTokens> {
  const accessToken = await signAccessToken({
    userId: user.id,
    role: user.role,
    client: clientType,
  })

  const { rawToken, tokenHash } = generateRefreshTokenPair()
  const now = new Date()
  const expiresAt = new Date(now.getTime() + config.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000)

  await insertRefreshToken(getPgPool(), {
    id: crypto.randomUUID(),
    userId: user.id,
    familyId: crypto.randomUUID(),
    tokenHash,
    clientType,
    expiresAtIso: expiresAt.toISOString(),
  })

  return {
    accessToken,
    refreshToken: rawToken,
    expiresIn: config.ACCESS_TOKEN_TTL_SECONDS,
  }
}
