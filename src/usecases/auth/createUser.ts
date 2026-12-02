import { toPublicUser, type PublicUserProfile } from '../../entities/user'
import { getPgPool } from '../../infrastructure/database/client'
import { findUserByUsername, insertAdminUser, isUniqueViolation } from '../../repositories/user.repository'
import { hashPassword } from '../../utils/crypto'

export type CreateUserResult =
  | { status: 'username_exists' }
  | { status: 'ok'; user: PublicUserProfile }

/**
 * Membuat akun admin baru (oleh admin), login web dengan username + kata sandi. Akun warga tidak
 * dibuat di sini — warga mendaftar sendiri lewat POST /auth/register di app.
 */
export async function createAdminAccount(params: {
  username: string
  password: string
  name: string
}): Promise<CreateUserResult> {
  const pool = getPgPool()
  if (await findUserByUsername(pool, params.username)) return { status: 'username_exists' }

  try {
    const created = await insertAdminUser(pool, {
      id: crypto.randomUUID(),
      username: params.username,
      passwordHash: await hashPassword(params.password),
      name: params.name,
    })
    return { status: 'ok', user: toPublicUser(created) }
  } catch (err) {
    if (isUniqueViolation(err)) return { status: 'username_exists' }
    throw err
  }
}
