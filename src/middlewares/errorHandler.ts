import type { ErrorHandler, NotFoundHandler } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { fail } from '../utils/response'

export const globalErrorHandler: ErrorHandler = (err, c) => {
  // Mis. zValidator melempar HTTPException(400) untuk body JSON yang rusak
  if (err instanceof HTTPException && err.status < 500) {
    return fail(c, 'BAD_REQUEST', 'Permintaan tidak valid.', err.status)
  }
  if (err.message === 'FORBIDDEN') {
    return fail(c, 'FORBIDDEN', 'Akses ditolak.', 403)
  }
  if (err.message === 'INVALID_TILE_COORD') {
    return fail(c, 'INVALID_TILE_COORD', 'Koordinat tile z/x/y berada di luar jangkauan.', 400)
  }

  console.error('[UNHANDLED ERROR]', err.message)
  return fail(
    c,
    'INTERNAL_SERVER_ERROR',
    'Terjadi kesalahan internal pada server.',
    500
  )
}

export const globalNotFoundHandler: NotFoundHandler = (c) => {
  return fail(
    c,
    'NOT_FOUND',
    `Endpoint ${c.req.method} ${c.req.path} tidak ditemukan.`,
    404
  )
}
