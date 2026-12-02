import { config } from '../../config/env'
import { toPublicUser, type PublicUserProfile } from '../../entities/user'
import { verifyGoogleIdToken } from '../../infrastructure/auth/googleIdToken'
import { getPgPool } from '../../infrastructure/database/client'
import { isDusun } from '../../repositories/adminUnit.repository'
import {
  findUserByEmail,
  findUserByGoogleSub,
  findUserByPhone,
  insertWargaUser,
  isUniqueViolation,
} from '../../repositories/user.repository'
import { hashPassword } from '../../utils/crypto'
import { createSessionTokens, type SessionTokens } from './createSession'

export type RegisterResult =
  | { status: 'not_configured' }
  | { status: 'invalid_token' }
  | { status: 'already_registered' }
  | { status: 'email_taken' }
  | { status: 'phone_taken' }
  | { status: 'invalid_dusun' }
  | { status: 'ok'; session: SessionTokens; user: PublicUserProfile }

/**
 * Registrasi warga (FR-AUTH-01): identitas & email dari Google, lalu nama, nomor HP, kata sandi,
 * dan dusun dari form — semuanya wajib. Akun dan sesi mobile dibuat sekaligus.
 */
export async function registerWarga(input: {
  idToken: string
  name: string
  phone: string
  password: string
  adminUnitId: string
}): Promise<RegisterResult> {
  if (config.googleClientIds.length === 0) return { status: 'not_configured' }

  const identity = await verifyGoogleIdToken(input.idToken, config.googleClientIds)
  if (!identity) return { status: 'invalid_token' }

  const pool = getPgPool()
  if (await findUserByGoogleSub(pool, identity.sub)) return { status: 'already_registered' }
  // Email Google yang sudah dipakai akun lain tidak boleh diambil alih
  if (await findUserByEmail(pool, identity.email)) return { status: 'email_taken' }
  if (await findUserByPhone(pool, input.phone)) return { status: 'phone_taken' }
  if (!(await isDusun(pool, input.adminUnitId))) return { status: 'invalid_dusun' }

  let user
  try {
    user = await insertWargaUser(pool, {
      id: crypto.randomUUID(),
      googleSub: identity.sub,
      email: identity.email,
      name: input.name,
      phone: input.phone,
      passwordHash: await hashPassword(input.password),
      adminUnitId: input.adminUnitId,
    })
  } catch (err) {
    // Dua permintaan daftar yang balapan dengan akun/HP yang sama
    if (isUniqueViolation(err)) return { status: 'already_registered' }
    throw err
  }

  const session = await createSessionTokens(user, 'mobile')
  return { status: 'ok', session, user: toPublicUser(user) }
}
