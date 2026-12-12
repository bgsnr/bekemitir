/** Memeriksa magic bytes JPEG / PNG / WebP (bukan sekadar ekstensi file). */
export function isValidImageMagicBytes(buf: Uint8Array): boolean {
  if (buf.byteLength < 12) return false
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return true
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47
  ) {
    return true
  }
  // WebP: RIFF....WEBP
  if (
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x45 &&
    buf[10] === 0x42 &&
    buf[11] === 0x50
  ) {
    return true
  }
  return false
}

/** Jenis gambar (MIME & ekstensi file) dari magic bytes; null bila bukan JPEG / PNG / WebP. */
export function detectMimeAndExt(bytes: Uint8Array): { mime: string; ext: string } | null {
  if (!isValidImageMagicBytes(bytes)) return null
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return { mime: 'image/jpeg', ext: 'jpg' }
  if (bytes[0] === 0x89 && bytes[1] === 0x50) return { mime: 'image/png', ext: 'png' }
  return { mime: 'image/webp', ext: 'webp' }
}

/**
 * Memastikan storage key foto berada di folder milik user (`photos/<userId>/<uuid>.<ext>`).
 * Admin boleh merujuk foto milik siapa pun.
 */
export function isValidPhotoKeyForUser(photoKey: string, userId: string, isAdmin: boolean): boolean {
  if (photoKey.includes('..') || photoKey.includes('\\')) return false
  const pattern = isAdmin
    ? /^photos\/[a-f0-9-]+\/[a-f0-9-]+\.(jpg|png|webp)$/i
    : new RegExp(`^photos/${userId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/[a-f0-9-]+\\.(jpg|png|webp)$`, 'i')
  return pattern.test(photoKey)
}
