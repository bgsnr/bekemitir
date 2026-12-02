import { toPublicUser, type PublicUserProfile } from '../../entities/user'
import { getPgPool } from '../../infrastructure/database/client'
import { listUsers as listUserRows } from '../../repositories/user.repository'

/** Daftar pengguna untuk admin (maks. 100 terbaru), bisa dicari per nama/email. */
export async function listUsers(search?: string): Promise<PublicUserProfile[]> {
  // shortcut: tanpa paginasi kursor; cukup untuk skala desa, tambah kursor bila pengguna > ribuan
  const users = await listUserRows(getPgPool(), 100, search?.trim() || null)
  return users.map(toPublicUser)
}
