/** Hasil tile vektor MVT dari cache atau PostGIS. Buffer kosong = tile tanpa fitur (HTTP 204). */
export interface TileResult {
  buffer: Uint8Array
  etag: string
  cacheHit: boolean
  isDynamic: boolean
}
