import { toPublicUser, type PublicUserProfile } from '../../entities/user'
import { getPgPool } from '../../infrastructure/database/client'
import { findUserByEmail, insertAdminUser } from '../../repositories/user.repository'
import { hashPassword } from '../../utils/crypto'

export type CreateUserResult =
  | { status: 'email_exists' }
  | { status: 'ok'; user: PublicUserProfile }

/**
 * Membuat akun admin baru (oleh admin). Akun warga tidak dibuat di sini — warga mendaftar
 * otomatis saat pertama kali login Google di app.
 */
export async function createAdminAccount(params: {
  email: string
  password: string
  name: string
}): Promise<CreateUserResult> {
  const pool = getPgPool()
  const normalizedEmail = params.email.trim().toLowerCase()

  if (await findUserByEmail(pool, normalizedEmail)) {
    return { status: 'email_exists' }
  }

  const created = await insertAdminUser(pool, {
    id: crypto.randomUUID(),
    email: normalizedEmail,
    passwordHash: await hashPassword(params.password),
    name: params.name.trim(),
  })
  return { status: 'ok', user: toPublicUser(created) }
}
