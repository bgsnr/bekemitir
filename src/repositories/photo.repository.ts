import type { SQL } from 'bun'

/**
 * Apakah foto dengan key ini terlihat oleh pemanggil. Wajib dijalankan di dalam withPgRls:
 * RLS tabel media yang memutuskan — foto terlihat bila diunggah pemanggil sendiri, pemanggil admin,
 * atau laporan pemiliknya terlihat (laporan warga baru publik setelah diverifikasi admin).
 */
export async function isPhotoVisible(db: SQL, key: string): Promise<boolean> {
  const [row] = (await db.unsafe(
    `SELECT EXISTS (SELECT 1 FROM media WHERE storage_key = $1) AS visible`,
    [key]
  )) as { visible: boolean }[]
  return row.visible
}
