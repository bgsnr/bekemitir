export interface GeoJsonGeometry {
  type: 'Point' | 'MultiPoint' | 'LineString' | 'MultiLineString' | 'Polygon' | 'MultiPolygon'
  coordinates: unknown
}

/** Kedalaman array sampai tingkat posisi [lng, lat] untuk tiap tipe geometri. */
const POSITION_DEPTH: Record<GeoJsonGeometry['type'], number> = {
  Point: 0,
  MultiPoint: 1,
  LineString: 1,
  MultiLineString: 2,
  Polygon: 2,
  MultiPolygon: 3,
}

function isLngLat(p: unknown): boolean {
  return (
    Array.isArray(p) &&
    p.length >= 2 &&
    typeof p[0] === 'number' &&
    typeof p[1] === 'number' &&
    Math.abs(p[0]) <= 180 &&
    Math.abs(p[1]) <= 90
  )
}

/**
 * Memeriksa struktur & rentang koordinat geometri GeoJSON sebelum dikirim ke PostGIS.
 * Mengembalikan null bila valid, atau pesan singkat penyebab kegagalan.
 * Koordinat meter (mis. UTM 430000, 9200000) tertangkap sebagai "bukan lon/lat".
 */
export function findGeometryProblem(geom: GeoJsonGeometry): string | null {
  const isPolygon = geom.type === 'Polygon' || geom.type === 'MultiPolygon'
  const isLine = geom.type === 'LineString' || geom.type === 'MultiLineString'

  const check = (node: unknown, depth: number): string | null => {
    if (depth === 0) {
      return isLngLat(node)
        ? null
        : `koordinat ${JSON.stringify(node)?.slice(0, 60)} bukan lon/lat WGS84`
    }
    if (!Array.isArray(node) || node.length === 0) {
      return 'struktur koordinat kosong atau rusak'
    }
    if (depth === 1) {
      if (isLine && node.length < 2) return 'garis butuh minimal 2 titik'
      if (isPolygon) {
        if (node.length < 4) return 'cincin poligon butuh minimal 4 titik'
        const first = node[0] as unknown[]
        const last = node[node.length - 1] as unknown[]
        if (!Array.isArray(first) || !Array.isArray(last) || first[0] !== last[0] || first[1] !== last[1]) {
          return 'cincin poligon tidak tertutup (titik awal ≠ titik akhir)'
        }
      }
    }
    for (const child of node) {
      const problem = check(child, depth - 1)
      if (problem) return problem
    }
    return null
  }

  return check(geom.coordinates, POSITION_DEPTH[geom.type])
}

/**
 * Menghitung bounding box [minLng, minLat, maxLng, maxLat] dari geometri GeoJSON
 * dalam satu lintasan O(V) (V = jumlah verteks) tanpa alokasi array rekursif.
 */
export function computeGeoJsonBBox(
  geom: GeoJsonGeometry
): [number, number, number, number] {
  let minLng = Infinity
  let minLat = Infinity
  let maxLng = -Infinity
  let maxLat = -Infinity

  // Stack iteratif O(depth) untuk menghindari call-stack overflow pada poligon besar
  const stack: unknown[] = [geom.coordinates]
  while (stack.length > 0) {
    const current = stack.pop()
    if (!Array.isArray(current) || current.length === 0) continue

    if (typeof current[0] === 'number' && typeof current[1] === 'number') {
      const lng = current[0]
      const lat = current[1]
      if (lng < minLng) minLng = lng
      if (lng > maxLng) maxLng = lng
      if (lat < minLat) minLat = lat
      if (lat > maxLat) maxLat = lat
    } else {
      for (let i = 0; i < current.length; i++) {
        stack.push(current[i])
      }
    }
  }

  if (!Number.isFinite(minLng) || !Number.isFinite(minLat)) {
    throw new Error('Geometri GeoJSON tidak memiliki koordinat valid.')
  }

  return [minLng, minLat, maxLng, maxLat]
}
