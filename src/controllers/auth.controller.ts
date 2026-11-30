import { zValidator } from '@hono/zod-validator'
import type { Context } from 'hono'
import { getCookie } from 'hono/cookie'
import { createFactory } from 'hono/factory'
import type { ClientType } from '../entities/auth'
import { createAdminAccount } from '../usecases/auth/createUser'
import { getCurrentUser } from '../usecases/auth/getCurrentUser'
import { listUsers } from '../usecases/auth/listUsers'
import { loginWithPassword } from '../usecases/auth/login'
import { loginWithGoogle } from '../usecases/auth/loginWithGoogle'
import { revokeRefreshTokenFamily } from '../usecases/auth/logout'
import { rotateRefreshToken } from '../usecases/auth/refreshSession'
import { clearWebAuthCookies, COOKIE_NAMES, setWebAuthCookies } from '../utils/authCookies'
import { fail, ok } from '../utils/response'
import {
  createAdminSchema,
  googleLoginSchema,
  loginSchema,
  refreshBodySchema,
} from '../validators/auth.validator'
import { zodErrorHook } from '../validators/zodErrorHook'

const factory = createFactory()

function resolveClientType(c: Context, bodyClientType?: ClientType): ClientType {
  if (bodyClientType === 'mobile' || bodyClientType === 'web') {
    return bodyClientType
  }
  const headerClient = c.req.header('X-Client-Type')?.toLowerCase()
  return headerClient === 'mobile' ? 'mobile' : 'web'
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

/** POST /auth/login */
export const login = factory.createHandlers(
  zValidator('json', loginSchema, zodErrorHook),
  async (c) => {
    const body = c.req.valid('json')
    const clientType = resolveClientType(c, body.clientType)
    const result = await loginWithPassword({
      email: body.email,
      password: body.password,
      clientType,
    })

    if (result.status === 'locked') {
      c.header('Retry-After', String(result.retryAfterSec))
      return fail(
        c,
        'RATE_LIMIT_EXCEEDED',
        `Terlalu banyak percobaan gagal untuk akun ini. Coba lagi dalam ${result.retryAfterSec} detik.`,
        429
      )
    }
    if (result.status === 'invalid') {
      return fail(c, 'INVALID_CREDENTIALS', 'Email atau kata sandi tidak valid.', 401)
    }

    if (clientType === 'web') {
      setWebAuthCookies(c, result.session.accessToken, result.session.refreshToken)
      return ok(c, {
        clientType: 'web',
        expiresIn: result.session.expiresIn,
        user: result.user,
      })
    }

    // Mobile client menerima accessToken (simpan di memori) + refreshToken (simpan di expo-secure-store)
    return ok(c, {
      clientType: 'mobile',
      accessToken: result.session.accessToken,
      refreshToken: result.session.refreshToken,
      expiresIn: result.session.expiresIn,
      user: result.user,
    })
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

/** GET /auth/me */
export const me = factory.createHandlers(async (c) => {
  const auth = c.get('auth')
  const user = await getCurrentUser(auth.userId)
  if (!user) {
    return fail(c, 'USER_NOT_FOUND', 'Akun pengguna tidak ditemukan.', 404)
  }
  return ok(c, { user, clientType: auth.client })
})

/** GET /auth/users (admin) */
export const getUsers = factory.createHandlers(async (c) => {
  const users = await listUsers(50)
  return ok(c, { items: users })
})

/** POST /auth/google — login warga di app dengan ID token Google (akun dibuat otomatis). */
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
    if (result.status === 'inactive') {
      return fail(c, 'ACCOUNT_DISABLED', 'Akun ini dinonaktifkan. Hubungi admin desa.', 403)
    }
    if (result.status === 'email_taken') {
      return fail(
        c,
        'EMAIL_ALREADY_REGISTERED',
        'Email ini sudah dipakai akun lain (mis. admin). Gunakan akun Google lain.',
        409
      )
    }

    return ok(
      c,
      {
        clientType: 'mobile',
        accessToken: result.session.accessToken,
        refreshToken: result.session.refreshToken,
        expiresIn: result.session.expiresIn,
        user: result.user,
        isNewUser: result.isNewUser,
      },
      undefined,
      result.isNewUser ? 201 : 200
    )
  }
)

/** POST /auth/users (admin) — membuat akun admin lain. */
export const postUser = factory.createHandlers(
  zValidator('json', createAdminSchema, zodErrorHook),
  async (c) => {
    const result = await createAdminAccount(c.req.valid('json'))
    if (result.status === 'email_exists') {
      return fail(c, 'EMAIL_ALREADY_EXISTS', 'Email sudah terdaftar.', 409)
    }
    return ok(c, { user: result.user }, undefined, 201)
  }
)
