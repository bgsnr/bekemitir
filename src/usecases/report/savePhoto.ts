import type { RlsContext } from '../../entities/auth'
import { withPgRls } from '../../infrastructure/database/client'
import { contentTypeForKey, putObject } from '../../infrastructure/storage/objectStorage'
import { insertUploadedPhoto } from '../../repositories/media.repository'
import { isValidImageMagicBytes, isValidPhotoKeyForUser } from '../../utils/uploadGuard'

const MAX_PHOTO_BYTES = 10 * 1024 * 1024

export type SavePhotoResult =
  | { status: 'invalid_key' }
  | { status: 'invalid_size' }
  | { status: 'invalid_magic_bytes' }
  | { status: 'ok'; uploadedBytes: number; key: string }

/**
 * Menyimpan foto laporan ke storage (RustFS atau folder lokal) setelah cek kepemilikan & magic bytes,
 * lalu mencatatnya di tabel media (belum ditautkan; ditautkan saat laporannya di-sync).
 * Foto yang belum ditautkan hanya terlihat oleh pengunggah & admin.
 */
export async function savePhoto(params: {
  key: string | undefined
  rls: RlsContext
  readBytes: () => Promise<Uint8Array<ArrayBuffer>>
}): Promise<SavePhotoResult> {
  const { key, rls } = params
  if (!key || !isValidPhotoKeyForUser(key, rls.userId, rls.role === 'admin')) {
    return { status: 'invalid_key' }
  }

  const bytes = await params.readBytes()
  if (bytes.byteLength < 12 || bytes.byteLength > MAX_PHOTO_BYTES) {
    return { status: 'invalid_size' }
  }
  if (!isValidImageMagicBytes(bytes)) {
    return { status: 'invalid_magic_bytes' }
  }

  await putObject(key, bytes)
  await withPgRls(rls, (tx) =>
    insertUploadedPhoto(tx, {
      storageKey: key,
      mime: contentTypeForKey(key),
      sizeBytes: bytes.byteLength,
      uploadedBy: rls.userId,
    })
  )
  return { status: 'ok', uploadedBytes: bytes.byteLength, key }
}
