/**
 * Menyiapkan key foto laporan milik pengguna: photos/<userId>/<uuid>.<ext>, tidak bisa ditentukan klien.
 * File lalu diunggah ke backend (PUT uploadUrl, wajib login) yang menyimpannya ke storage (RustFS);
 * storage tidak pernah diakses langsung oleh klien.
 */
export async function createPhotoUpload(params: {
  userId: string
  contentType: 'image/jpeg' | 'image/png' | 'image/webp'
}): Promise<{ key: string; uploadUrl: string; expiresInSeconds: number }> {
  const ext =
    params.contentType === 'image/png' ? 'png' : params.contentType === 'image/webp' ? 'webp' : 'jpg'
  const key = `photos/${params.userId}/${crypto.randomUUID()}.${ext}`
  return {
    key,
    uploadUrl: `/api/v1/reports/photo-upload?key=${encodeURIComponent(key)}`,
    expiresInSeconds: 900,
  }
}
