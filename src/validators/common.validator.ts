/** Pola UUID (v1–v5) untuk parameter path seperti /layers/:id. */
export const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Slug layer pada URL tile (huruf, angka, tanda hubung, garis bawah; 2–64 karakter). */
export const TILE_SLUG_REGEX = /^[a-z0-9-_]{2,64}$/i

/** Kode grup panel layer (tabel layer_groups). */
export const LAYER_GROUP_CODES = [
  'peta_dasar',
  'ancaman',
  'risiko',
  'sumber_air',
  'aksesibilitas',
  'partisipatif',
  'prioritas',
  'laporan',
] as const
