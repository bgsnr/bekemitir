import { createFactory } from 'hono/factory'
import { getRlsFromContext } from '../middlewares/auth'
import type { ByteRange } from '../infrastructure/storage/objectStorage'
import { contentTypeForKey } from '../infrastructure/storage/objectStorage'
import { getStorageObject } from '../usecases/storage/getStorageObject'
import { fail } from '../utils/response'

const factory = createFactory()

/** Header "Range: bytes=start-end" (satu rentang) → ByteRange; selain itu undefined (kirim utuh). */
function parseRangeHeader(header: string | undefined): ByteRange | undefined {
  const match = header ? /^bytes=(\d+)-(\d*)$/.exec(header.trim()) : null
  if (!match) return undefined
  const start = Number(match[1])
  const end = match[2] ? Number(match[2]) : undefined
  if (end !== undefined && end < start) return undefined
  return { start, end }
}

/**
 * GET /storage/* — file PMTiles & foto dari storage (RustFS atau folder lokal),
 * mendukung HTTP Range agar pembaca PMTiles hanya mengambil potongan yang dibutuhkan.
 */
export const getObject = factory.createHandlers(async (c) => {
  const relKey = c.req.path.replace(/^\/api\/v1\/storage\//, '')
  const result = await getStorageObject(
    relKey,
    getRlsFromContext(c),
    parseRangeHeader(c.req.header('Range'))
  )

  if (result.status === 'forbidden') {
    return fail(c, 'FORBIDDEN', 'Akses objek tidak diizinkan.', 403)
  }
  if (result.status === 'not_found') {
    return fail(c, 'OBJECT_NOT_FOUND', 'File tidak ditemukan di storage.', 404)
  }

  const { body, totalSize, range } = result.object
  const headers: Record<string, string> = {
    'Accept-Ranges': 'bytes',
    // Foto: hak lihat bergantung pada siapa yang meminta & status laporannya → jangan di-cache bersama
    'Cache-Control': relKey.startsWith('photos/')
      ? 'private, max-age=300'
      : 'public, max-age=31536000, immutable',
    'Content-Type': contentTypeForKey(relKey),
  }

  if (range) {
    headers['Content-Range'] = `bytes ${range.start}-${range.end}/${totalSize}`
    headers['Content-Length'] = String(range.end - range.start + 1)
    return new Response(body, { status: 206, headers })
  }
  headers['Content-Length'] = String(totalSize)
  return new Response(body, { status: 200, headers })
})
