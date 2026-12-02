import { toPublicUser, type PublicUserProfile } from '../../entities/user'
import { getPgPool } from '../../infrastructure/database/client'
import { revokeAllUserTokens } from '../../repositories/refreshToken.repository'
import { updateUserActive } from '../../repositories/user.repository'

export type UpdateUserAccessResult =
  | { status: 'self' }
  | { status: 'not_found' }
  | { status: 'ok'; user: PublicUserProfile }

/**
 * Admin mengaktifkan / menonaktifkan pengguna lain (FR-AUTH-04). Admin tidak bisa menonaktifkan
 * dirinya sendiri (mencegah admin terakhir terkunci). Menonaktifkan mencabut semua sesinya; access
 * token yang sudah terbit tetap berlaku sampai kedaluwarsa (maks. ACCESS_TOKEN_TTL_SECONDS).
 * Peran tidak bisa diubah: admin (username, web) dan warga (Google, app) punya cara login berbeda.
 */
export async function changeUserAccess(
  actorId: string,
  targetId: string,
  isActive: boolean
): Promise<UpdateUserAccessResult> {
  if (actorId === targetId) return { status: 'self' }

  const updated = await getPgPool().begin(async (tx) => {
    const row = await updateUserActive(tx, targetId, isActive)
    if (row && !isActive) await revokeAllUserTokens(tx, targetId)
    return row
  })
  return updated ? { status: 'ok', user: toPublicUser(updated) } : { status: 'not_found' }
}
