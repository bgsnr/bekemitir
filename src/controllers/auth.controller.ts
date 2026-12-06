import { zValidator } from '@hono/zod-validator'
import type { Context } from 'hono'
import { getCookie } from 'hono/cookie'
import { createFactory } from 'hono/factory'
import type { ClientType } from '../entities/auth'
import type { PublicUserProfile } from '../entities/user'
import { changeOwnPassword } from '../usecases/auth/changePassword'
import type { SessionTokens } from '../usecases/auth/createSession'
import { createAdminAccount } from '../usecases/auth/createUser'
import { getCurrentUser } from '../usecases/auth/getCurrentUser'
import { listUsers } from '../usecases/auth/listUsers'
import { loginAdmin, loginWargaWithPassword, type LoginResult } from '../usecases/auth/login'
import { loginWithGoogle } from '../usecases/auth/loginWithGoogle'
import { revokeRefreshTokenFamily } from '../usecases/auth/logout'
import { rotateRefreshToken } from '../usecases/auth/refreshSession'
import { registerWarga } from '../usecases/auth/registerWarga'
import { updateOwnProfile } from '../usecases/auth/updateProfile'
import { changeUserAccess } from '../usecases/auth/updateUserAccess'
import { clearWebAuthCookies, COOKIE_NAMES, setWebAuthCookies } from '../utils/authCookies'
import { fail, ok } from '../utils/response'
import {
  adminLoginSchema,
  changePasswordSchema,
  createAdminSchema,
  googleLoginSchema,
  listUsersQuerySchema,
  refreshBodySchema,
  registerSchema,
  updateProfileSchema,
  updateUserAccessSchema,
  wargaLoginSchema,
} from '../validators/auth.validator'
import { UUID_REGEX } from '../validators/common.validator'
import { zodErrorHook } from '../validators/zodErrorHook'

const factory = createFactory()

/**
 * Web (admin): token hanya di cookie httpOnly. Mobile (warga): access + refresh token di JSON
 * (access di memori, refresh di expo-secure-store).
 */
function sessionResponse(
  c: Context,
  clientType: ClientType,
  session: SessionTokens,
  user: PublicUserProfile,
  status: 200 | 201 = 200
) {
  if (clientType === 'web') {
    setWebAuthCookies(c, session.accessToken, session.refreshToken)
    return ok(c, { clientType, expiresIn: session.expiresIn, user }, undefined, status)
  }
  return ok(
    c,
    {
      clientType,
      accessToken: session.accessToken,
      refreshToken: session.refreshToken,
      expiresIn: session.expiresIn,
      user,
    },
    undefined,
    status
  )
}

function loginResponse(c: Context, clientType: ClientType, result: LoginResult, invalidMessage: string) {
  if (result.status === 'locked') {
    c.header('Retry-After', String(result.retryAfterSec))
    return fail(
      c,
      'RATE_LIMIT_EXCEEDED',
      `Terlalu banyak percobaan gagal untuk akun ini. Coba lagi dalam ${result.retryAfterSec} detik.`,
      429
    )
  }
  if (result.status === 'invalid') return fail(c, 'INVALID_CREDENTIALS', invalidMessage, 401)
  return sessionResponse(c, clientType, result.session, result.user)
}

/** Refresh token diambil dari cookie (web) atau body JSON (mobile). */
async function readRefreshToken(c: Context): Promise<string | undefined> {
  const fromCookie = getCookie(c, COOKIE_NAMES.refreshToken)
  if (fromCookie) return fromCookie
  try {
    const parsed = refreshBodySchema.safeParse(await c.req.json())
    if (parsed.success && parsed.data.refreshToken) {
      return parsed.data.refreshToken
    }
  } catch {
    // Body kosong saat menggunakan cookie web
  }
  return undefined
}

/** POST /auth/login — admin di web: username + kata sandi → cookie. */
export const login = factory.createHandlers(
  zValidator('json', adminLoginSchema, zodErrorHook),
  async (c) => {
    const body = c.req.valid('json')
    const result = await loginAdmin(body.username, body.password)
    return loginResponse(c, 'web', result, 'Username atau kata sandi tidak valid.')
  }
)

/** POST /auth/warga/login — warga di app: email Google + kata sandi → token mobile. */
export const wargaLogin = factory.createHandlers(
  zValidator('json', wargaLoginSchema, zodErrorHook),
  async (c) => {
    const body = c.req.valid('json')
    const result = await loginWargaWithPassword(body.email, body.password)
    return loginResponse(c, 'mobile', result, 'Email atau kata sandi tidak valid.')
  }
)

/** POST /auth/google — warga terdaftar masuk dengan ID token Google. */
export const googleLogin = factory.createHandlers(
  zValidator('json', googleLoginSchema, zodErrorHook),
  async (c) => {
    const result = await loginWithGoogle(c.req.valid('json').idToken)

    if (result.status === 'not_configured') {
      return fail(c, 'GOOGLE_LOGIN_NOT_CONFIGURED', 'Login Google belum dikonfigurasi di server.', 503)
    }
    if (result.status === 'invalid_token') {
      return fail(c, 'INVALID_GOOGLE_TOKEN', 'Token Google tidak valid atau sudah kedaluwarsa.', 401)
    }
    if (result.status === 'not_registered') {
      return fail(c, 'NOT_REGISTERED', 'Akun Google ini belum terdaftar. Silakan daftar terlebih dahulu.', 404)
    }
    if (result.status === 'inactive') {
      return fail(c, 'ACCOUNT_DISABLED', 'Akun ini dinonaktifkan. Hubungi admin desa.', 403)
    }
    return sessionResponse(c, 'mobile', result.session, result.user)
  }
)

/** POST /auth/register — registrasi warga: Google + nama, HP, kata sandi, dusun. */
export const register = factory.createHandlers(
  zValidator('json', registerSchema, zodErrorHook),
  async (c) => {
    const result = await registerWarga(c.req.valid('json'))

    switch (result.status) {
      case 'not_configured':
        return fail(c, 'GOOGLE_LOGIN_NOT_CONFIGURED', 'Login Google belum dikonfigurasi di server.', 503)
      case 'invalid_token':
        return fail(c, 'INVALID_GOOGLE_TOKEN', 'Token Google tidak valid atau sudah kedaluwarsa.', 401)
      case 'already_registered':
        return fail(c, 'ALREADY_REGISTERED', 'Akun Google ini sudah terdaftar. Silakan masuk.', 409)
      case 'email_taken':
        return fail(c, 'EMAIL_ALREADY_REGISTERED', 'Email ini sudah dipakai akun lain.', 409)
      case 'phone_taken':
        return fail(c, 'PHONE_ALREADY_REGISTERED', 'Nomor HP ini sudah dipakai akun lain.', 409)
      case 'invalid_dusun':
        return fail(c, 'INVALID_DUSUN', 'Dusun tidak ditemukan.', 400)
      case 'ok':
        return sessionResponse(c, 'mobile', result.session, result.user, 201)
    }
  }
)

/** POST /auth/refresh */
export const refresh = factory.createHandlers(async (c) => {
  const rawRefreshToken = await readRefreshToken(c)
  if (!rawRefreshToken) {
    return fail(c, 'MISSING_REFRESH_TOKEN', 'Refresh token tidak ditemukan.', 401)
  }

  const rotated = await rotateRefreshToken(rawRefreshToken)

  if (rotated.status === 'reuse_detected') {
    clearWebAuthCookies(c)
    return fail(
      c,
      'TOKEN_REUSE_DETECTED',
      'Deteksi penggunaan ulang refresh token di luar grace window. Seluruh sesi telah dicabut demi keamanan.',
      401
    )
  }

  if (rotated.status !== 'ok') {
    clearWebAuthCookies(c)
    return fail(c, 'INVALID_REFRESH_TOKEN', 'Sesi telah berakhir atau tidak valid.', 401)
  }

  if (rotated.clientType === 'web') {
    setWebAuthCookies(c, rotated.accessToken, rotated.refreshToken)
    return ok(c, {
      clientType: 'web',
      expiresIn: rotated.expiresIn,
      user: rotated.user,
      graceRetry: rotated.graceRetry,
    })
  }

  return ok(c, {
    clientType: 'mobile',
    accessToken: rotated.accessToken,
    refreshToken: rotated.refreshToken,
    expiresIn: rotated.expiresIn,
    user: rotated.user,
    graceRetry: rotated.graceRetry,
  })
})

/** POST /auth/logout */
export const logout = factory.createHandlers(async (c) => {
  const rawRefreshToken = await readRefreshToken(c)
  if (rawRefreshToken) {
    await revokeRefreshTokenFamily(rawRefreshToken)
  }
  clearWebAuthCookies(c)
  return ok(c, { loggedOut: true })
})

/** GET /auth/session — cek sesi aktif tanpa melempar 401 pada pengunjung publik web */
export const session = factory.createHandlers(async (c) => {
  const auth = c.get('auth')
  if (!auth?.isAuthenticated || auth.role === 'anon') {
    const canRefresh = Boolean(getCookie(c, COOKIE_NAMES.refreshToken))
    return ok(c, { authenticated: false, user: null, canRefresh })
  }
  const user = await getCurrentUser(auth.userId)
  if (!user) {
    clearWebAuthCookies(c)
    return ok(c, { authenticated: false, user: null, canRefresh: false })
  }
  return ok(c, { authenticated: true, user, clientType: auth.client, canRefresh: false })
})

/** GET /auth/me */
export const me = factory.createHandlers(async (c) => {
  const auth = c.get('auth')
  const user = await getCurrentUser(auth.userId)
  if (!user) {
    // 401 agar klien membuang sesinya (akun dihapus atau dinonaktifkan admin)
    return fail(c, 'ACCOUNT_UNAVAILABLE', 'Akun tidak ditemukan atau sudah dinonaktifkan.', 401)
  }
  return ok(c, { user, clientType: auth.client })
})

/** PATCH /auth/me — ubah nama, nomor HP, atau dusun domisili sendiri. */
export const patchMe = factory.createHandlers(
  zValidator('json', updateProfileSchema, zodErrorHook),
  async (c) => {
    const result = await updateOwnProfile(c.get('auth').userId, c.req.valid('json'))
    if (result.status === 'invalid_dusun') {
      return fail(c, 'INVALID_DUSUN', 'Dusun tidak ditemukan.', 400)
    }
    if (result.status === 'phone_taken') {
      return fail(c, 'PHONE_ALREADY_REGISTERED', 'Nomor HP ini sudah dipakai akun lain.', 409)
    }
    if (result.status === 'not_found') {
      return fail(c, 'ACCOUNT_UNAVAILABLE', 'Akun tidak ditemukan.', 401)
    }
    return ok(c, { user: result.user })
  }
)

/** POST /auth/me/password — ganti kata sandi; perangkat lain keluar, perangkat ini dapat sesi baru. */
export const postMyPassword = factory.createHandlers(
  zValidator('json', changePasswordSchema, zodErrorHook),
  async (c) => {
    const auth = c.get('auth')
    const result = await changeOwnPassword({ userId: auth.userId, clientType: auth.client, ...c.req.valid('json') })
    if (result.status === 'unavailable') {
      return fail(c, 'ACCOUNT_UNAVAILABLE', 'Akun tidak ditemukan atau sudah dinonaktifkan.', 401)
    }
    if (result.status === 'wrong_password') {
      return fail(c, 'INVALID_CREDENTIALS', 'Kata sandi lama salah.', 401)
    }
    if (result.status === 'google_mismatch') {
      return fail(c, 'GOOGLE_ACCOUNT_MISMATCH', 'Verifikasi Google gagal: pilih akun Google yang dipakai saat mendaftar.', 401)
    }
    return sessionResponse(c, auth.client, result.session, result.user)
  }
)

/** GET /auth/users?q= (admin) */
export const getUsers = factory.createHandlers(
  zValidator('query', listUsersQuerySchema, zodErrorHook),
  async (c) => {
    const users = await listUsers(c.req.valid('query').q)
    return ok(c, { items: users })
  }
)

/** POST /auth/users (admin) — membuat akun admin lain (username + kata sandi). */
export const postUser = factory.createHandlers(
  zValidator('json', createAdminSchema, zodErrorHook),
  async (c) => {
    const result = await createAdminAccount(c.req.valid('json'))
    if (result.status === 'username_exists') {
      return fail(c, 'USERNAME_ALREADY_EXISTS', 'Username sudah dipakai.', 409)
    }
    return ok(c, { user: result.user }, undefined, 201)
  }
)

/** PATCH /auth/users/:id (admin) — aktifkan / nonaktifkan pengguna lain. */
export const patchUser = factory.createHandlers(
  zValidator('json', updateUserAccessSchema, zodErrorHook),
  async (c) => {
    const id = c.req.param('id') ?? ''
    if (!UUID_REGEX.test(id)) {
      return fail(c, 'VALIDATION_ERROR', 'Parameter id harus berformat UUID yang valid.', 400)
    }
    const result = await changeUserAccess(c.get('auth').userId, id, c.req.valid('json').isActive)
    if (result.status === 'self') {
      return fail(c, 'CANNOT_CHANGE_SELF', 'Admin tidak bisa menonaktifkan akunnya sendiri.', 409)
    }
    if (result.status === 'not_found') {
      return fail(c, 'USER_NOT_FOUND', 'Pengguna tidak ditemukan.', 404)
    }
    return ok(c, { user: result.user })
  }
)
