import type { Context } from 'hono'
import { deleteCookie, setCookie } from 'hono/cookie'
import { config } from '../config/env'

export const COOKIE_NAMES = Object.freeze({
  accessToken: 'kemitir_at',
  refreshToken: 'kemitir_rt',
})

/** Cookie httpOnly untuk klien web (mobile memakai Bearer token di header). */
export function setWebAuthCookies(c: Context, accessToken: string, refreshToken: string): void {
  const isProd = config.NODE_ENV === 'production'

  setCookie(c, COOKIE_NAMES.accessToken, accessToken, {
    httpOnly: true,
    secure: isProd,
    sameSite: 'Lax',
    path: '/api/v1',
    maxAge: config.ACCESS_TOKEN_TTL_SECONDS,
  })

  setCookie(c, COOKIE_NAMES.refreshToken, refreshToken, {
    httpOnly: true,
    secure: isProd,
    sameSite: 'Strict',
    path: '/api/v1/auth',
    maxAge: config.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60,
  })
}

export function clearWebAuthCookies(c: Context): void {
  deleteCookie(c, COOKIE_NAMES.accessToken, { path: '/api/v1' })
  deleteCookie(c, COOKIE_NAMES.refreshToken, { path: '/api/v1/auth' })
}
