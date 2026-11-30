/**
 * Helper matematika tile Web Mercator (z/x/y) tanpa ketergantungan DB.
 * Encoding MVT dilakukan oleh PostGIS (ST_AsMVT) di src/repositories/tile.repository.ts.
 */
export type BoundingBox = [number, number, number, number] // [minLng, minLat, maxLng, maxLat]

/**
 * Memvalidasi koordinat tile z/x/y dalam O(1).
 */
export function isValidTileCoord(z: number, x: number, y: number): boolean {
  if (!Number.isInteger(z) || !Number.isInteger(x) || !Number.isInteger(y)) {
    return false
  }
  if (z < 0 || z > 22) return false
  const maxCoord = 1 << z
  return x >= 0 && x < maxCoord && y >= 0 && y < maxCoord
}

/**
 * Menghitung bounding box WGS84 [minLng, minLat, maxLng, maxLat] dari tile (z, x, y) dalam O(1).
 */
export function tileToBBox(z: number, x: number, y: number): BoundingBox {
  const n = Math.pow(2, z)
  const minLng = (x / n) * 360 - 180
  const maxLng = ((x + 1) / n) * 360 - 180

  const latRadMax = Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / n)))
  const latRadMin = Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + 1)) / n)))

  const minLat = (latRadMin * 180) / Math.PI
  const maxLat = (latRadMax * 180) / Math.PI

  return [minLng, minLat, maxLng, maxLat]
}

/**
 * Mengonversi koordinat (lng, lat) ke indeks tile (x, y) pada zoom z dalam O(1).
 */
export function lngLatToTileXY(lng: number, lat: number, z: number): { x: number; y: number } {
  const n = Math.pow(2, z)
  const x = Math.floor(((lng + 180) / 360) * n)
  const latRad = (lat * Math.PI) / 180
  const y = Math.floor(
    ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n
  )
  const maxIdx = n - 1
  return {
    x: Math.max(0, Math.min(maxIdx, x)),
    y: Math.max(0, Math.min(maxIdx, y)),
  }
}
