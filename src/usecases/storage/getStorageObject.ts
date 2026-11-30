import type { RlsContext } from '../../entities/auth'
import { withPgRls } from '../../infrastructure/database/client'
import {
  getObject,
  type ByteRange,
  type StoredObject,
} from '../../infrastructure/storage/objectStorage'
import { isPhotoVisible } from '../../repositories/photo.repository'

export type StorageObjectResult =
  | { status: 'forbidden' }
  | { status: 'not_found' }
  | { status: 'ok'; object: StoredObject }

/**
 * Foto boleh dibuka oleh admin, pengunggahnya, atau siapa pun bila laporan pemiliknya terlihat
 * menurut RLS (laporan warga baru publik setelah diverifikasi admin).
 */
async function canViewPhoto(key: string, rls: RlsContext): Promise<boolean> {
  if (rls.role === 'admin') return true
  return withPgRls(rls, (tx) => isPhotoVisible(tx, key))
}

/**
 * File dari storage (RustFS atau folder lokal): hanya folder pmtiles/ (publik) dan photos/
 * (sesuai hak akses di atas), tanpa path traversal. Mendukung HTTP Range untuk pembaca PMTiles.
 * Foto yang tidak boleh dilihat dijawab not_found agar keberadaannya tidak terungkap.
 */
export async function getStorageObject(
  relKey: string,
  rls: RlsContext,
  range?: ByteRange
): Promise<StorageObjectResult> {
  if (
    !relKey ||
    relKey.includes('..') ||
    (!relKey.startsWith('pmtiles/') && !relKey.startsWith('photos/'))
  ) {
    return { status: 'forbidden' }
  }

  if (relKey.startsWith('photos/') && !(await canViewPhoto(relKey, rls))) {
    return { status: 'not_found' }
  }

  const object = await getObject(relKey, range)
  return object ? { status: 'ok', object } : { status: 'not_found' }
}
