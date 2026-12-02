import { toPublicUser, type PublicUserProfile } from '../../entities/user'
import { getPgPool } from '../../infrastructure/database/client'
import { findUserById } from '../../repositories/user.repository'

/** null bila akun tidak ada atau sudah dinonaktifkan admin. */
export async function getCurrentUser(userId: string): Promise<PublicUserProfile | null> {
  const user = await findUserById(getPgPool(), userId)
  return user?.isActive ? toPublicUser(user) : null
}
