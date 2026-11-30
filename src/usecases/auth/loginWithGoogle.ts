import { config } from '../../config/env'
import { toPublicUser, type PublicUserProfile } from '../../entities/user'
import { verifyGoogleIdToken } from '../../infrastructure/auth/googleIdToken'
import { getPgPool } from '../../infrastructure/database/client'
import {
  findUserByEmail,
  findUserByGoogleSub,
  insertGoogleWargaUser,
} from '../../repositories/user.repository'
import { createSessionTokens, type SessionTokens } from './createSession'

export type GoogleLoginResult =
  | { status: 'not_configured' }
  | { status: 'invalid_token' }
  | { status: 'inactive' }
  | { status: 'email_taken' }
  | { status: 'ok'; session: SessionTokens; user: PublicUserProfile; isNewUser: boolean }

/**
 * Login warga di app dengan ID token Google. Login pertama membuat akun warga otomatis
 * (persetujuan kebijakan privasi sudah divalidasi di controller). Sesi selalu tipe mobile.
 * Email yang sudah dipakai akun non-Google (mis. admin) ditolak agar tidak bisa diambil alih.
 */
export async function loginWithGoogle(idToken: string): Promise<GoogleLoginResult> {
  if (config.googleClientIds.length === 0) return { status: 'not_configured' }

  const identity = await verifyGoogleIdToken(idToken, config.googleClientIds)
  if (!identity) return { status: 'invalid_token' }

  const pool = getPgPool()
  let user = await findUserByGoogleSub(pool, identity.sub)
  let isNewUser = false

  if (!user) {
    if (await findUserByEmail(pool, identity.email)) return { status: 'email_taken' }
    user = await insertGoogleWargaUser(pool, {
      id: crypto.randomUUID(),
      googleSub: identity.sub,
      email: identity.email,
      name: identity.name,
    })
    isNewUser = true
  }

  if (!user.isActive) return { status: 'inactive' }

  const session = await createSessionTokens(user, 'mobile')
  return { status: 'ok', session, user: toPublicUser(user), isNewUser }
}
