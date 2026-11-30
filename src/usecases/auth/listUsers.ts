import { toPublicUser, type PublicUserProfile } from '../../entities/user'
import { getPgPool } from '../../infrastructure/database/client'
import { listUsers as listUserRows } from '../../repositories/user.repository'

/** Daftar pengguna untuk admin, dibatasi 1–100 baris. */
export async function listUsers(limit = 50): Promise<PublicUserProfile[]> {
  const safeLimit = Math.max(1, Math.min(100, limit))
  const users = await listUserRows(getPgPool(), safeLimit)
  return users.map(toPublicUser)
}
