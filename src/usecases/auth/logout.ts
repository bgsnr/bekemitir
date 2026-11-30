import { getPgPool } from '../../infrastructure/database/client'
import { revokeFamilyByTokenHash } from '../../repositories/refreshToken.repository'
import { hashTokenSha256 } from '../../utils/crypto'

/**
 * Mencabut seluruh refresh token dalam satu keluarga sesi saat user logout.
 */
export async function revokeRefreshTokenFamily(rawRefreshToken: string): Promise<void> {
  if (!rawRefreshToken || rawRefreshToken.length > 256) return
  await revokeFamilyByTokenHash(getPgPool(), hashTokenSha256(rawRefreshToken))
}
