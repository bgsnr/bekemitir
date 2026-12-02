import { toPublicUser, type PublicUserProfile } from '../../entities/user'
import { getPgPool } from '../../infrastructure/database/client'
import { isDusun } from '../../repositories/adminUnit.repository'
import { findUserByPhone, isUniqueViolation, updateUserProfile } from '../../repositories/user.repository'

export type UpdateProfileResult =
  | { status: 'invalid_dusun' }
  | { status: 'phone_taken' }
  | { status: 'not_found' }
  | { status: 'ok'; user: PublicUserProfile }

/** Pengguna mengubah profil sendiri (FR-AUTH-03): nama, nomor HP, domisili dusun. */
export async function updateOwnProfile(
  userId: string,
  input: { name?: string; phone?: string; adminUnitId?: string }
): Promise<UpdateProfileResult> {
  const pool = getPgPool()

  if (input.adminUnitId && !(await isDusun(pool, input.adminUnitId))) {
    return { status: 'invalid_dusun' }
  }
  if (input.phone) {
    const owner = await findUserByPhone(pool, input.phone)
    if (owner && owner.id !== userId) return { status: 'phone_taken' }
  }

  try {
    const user = await updateUserProfile(pool, userId, {
      name: input.name ?? null,
      phone: input.phone ?? null,
      adminUnitId: input.adminUnitId ?? null,
    })
    return user ? { status: 'ok', user: toPublicUser(user) } : { status: 'not_found' }
  } catch (err) {
    if (isUniqueViolation(err)) return { status: 'phone_taken' }
    throw err
  }
}
