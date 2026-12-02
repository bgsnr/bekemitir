import { config } from '../../config/env'
import { toPublicUser, type PublicUserProfile } from '../../entities/user'
import { verifyGoogleIdToken } from '../../infrastructure/auth/googleIdToken'
import { getPgPool } from '../../infrastructure/database/client'
import { findUserByGoogleSub } from '../../repositories/user.repository'
import { createSessionTokens, type SessionTokens } from './createSession'

export type GoogleLoginResult =
  | { status: 'not_configured' }
  | { status: 'invalid_token' }
  | { status: 'not_registered' }
  | { status: 'inactive' }
  | { status: 'ok'; session: SessionTokens; user: PublicUserProfile }

/**
 * Warga yang sudah terdaftar masuk dengan ID token Google (sesi mobile). Akun TIDAK dibuat di sini:
 * warga baru harus melengkapi data diri lewat POST /auth/register.
 */
export async function loginWithGoogle(idToken: string): Promise<GoogleLoginResult> {
  if (config.googleClientIds.length === 0) return { status: 'not_configured' }

  const identity = await verifyGoogleIdToken(idToken, config.googleClientIds)
  if (!identity) return { status: 'invalid_token' }

  const user = await findUserByGoogleSub(getPgPool(), identity.sub)
  if (!user || user.role !== 'warga') return { status: 'not_registered' }
  if (!user.isActive) return { status: 'inactive' }

  const session = await createSessionTokens(user, 'mobile')
  return { status: 'ok', session, user: toPublicUser(user) }
}
