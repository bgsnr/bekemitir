import type { BoundingBox } from './tileMath'

/** Mengurai query "minLng,minLat,maxLng,maxLat" dan memvalidasi rentang WGS84. */
export function parseBBoxParam(bboxStr: string): BoundingBox | null {
  const parts = bboxStr.split(',').map((s) => Number(s.trim()))
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return null
  const [minLng, minLat, maxLng, maxLat] = parts
  if (minLng < -180 || maxLng > 180 || minLng > maxLng) return null
  if (minLat < -90 || maxLat > 90 || minLat > maxLat) return null
  return [minLng, minLat, maxLng, maxLat]
}
