export interface GeoJsonGeometry {
  type: 'Point' | 'MultiPoint' | 'LineString' | 'MultiLineString' | 'Polygon' | 'MultiPolygon'
  coordinates: unknown
}

export type SupportedProjectedSrid = 32748 | 32749 | 32750 | 23879

const WGS84_A = 6378137.0
const WGS84_F = 1 / 298.257223563
const UTM_K0 = 0.9996
const WGS84_E2 = WGS84_F * (2 - WGS84_F)
const WGS84_EP2 = WGS84_E2 / (1 - WGS84_E2)
const WGS84_E1 = (1 - Math.sqrt(1 - WGS84_E2)) / (1 + Math.sqrt(1 - WGS84_E2))

/** Mengenali kode EPSG dari properti `crs.properties.name` hasil ekspor QGIS/GDAL. */
export function parseGeoJsonCrsSrid(crsName: unknown): 4326 | SupportedProjectedSrid | null {
  if (typeof crsName !== 'string') return null
  const upper = crsName.toUpperCase()
  if (upper.includes('CRS84') || /EPSG:+4326\b/.test(upper)) return 4326
  if (/EPSG:+32748\b/.test(upper)) return 32748
  if (/EPSG:+32749\b/.test(upper)) return 32749
  if (/EPSG:+32750\b/.test(upper)) return 32750
  if (/EPSG:+23879\b/.test(upper)) return 23879
  return null
}

/** Konversi koordinat UTM Selatan (Zona 48S/49S/50S, WGS84/DGN95) ke [lng, lat] EPSG:4326. */
export function utmSouthToWgs84(
  easting: number,
  northing: number,
  zone: 48 | 49 | 50
): [number, number] {
  const x = easting - 500000.0
  const y = northing - 10000000.0
  const m =
    y /
    (UTM_K0 *
      WGS84_A *
      (1 - WGS84_E2 / 4 - (3 * WGS84_E2 ** 2) / 64 - (5 * WGS84_E2 ** 3) / 256))

  const phi1 =
    m +
    ((3 * WGS84_E1) / 2 - (27 * WGS84_E1 ** 3) / 32) * Math.sin(2 * m) +
    ((21 * WGS84_E1 ** 2) / 16 - (55 * WGS84_E1 ** 4) / 32) * Math.sin(4 * m) +
    ((151 * WGS84_E1 ** 3) / 96) * Math.sin(6 * m) +
    ((1097 * WGS84_E1 ** 4) / 512) * Math.sin(8 * m)

  const sinPhi1 = Math.sin(phi1)
  const cosPhi1 = Math.cos(phi1)
  const tanPhi1 = Math.tan(phi1)
  const n1 = WGS84_A / Math.sqrt(1 - WGS84_E2 * sinPhi1 * sinPhi1)
  const t1 = tanPhi1 * tanPhi1
  const c1 = WGS84_EP2 * cosPhi1 * cosPhi1
  const r1 = (WGS84_A * (1 - WGS84_E2)) / Math.pow(1 - WGS84_E2 * sinPhi1 * sinPhi1, 1.5)
  const d = x / (n1 * UTM_K0)

  const latRad =
    phi1 -
    ((n1 * tanPhi1) / r1) *
      ((d * d) / 2 -
        ((5 + 3 * t1 + 10 * c1 - 4 * c1 * c1 - 9 * WGS84_EP2) * d ** 4) / 24 +
        ((61 + 90 * t1 + 298 * c1 + 45 * t1 * t1 - 252 * WGS84_EP2 - 3 * c1 * c1) * d ** 6) / 720)

  const lon0Rad = (((zone - 1) * 6 - 180 + 3) * Math.PI) / 180
  const lonRad =
    lon0Rad +
    (d -
      ((1 + 2 * t1 + c1) * d ** 3) / 6 +
      ((5 - 2 * c1 + 28 * t1 - 3 * c1 * c1 + 8 * WGS84_EP2 + 24 * t1 * t1) * d ** 5) / 120) /
      cosPhi1

  return [
    Number(((lonRad * 180) / Math.PI).toFixed(7)),
    Number(((latRad * 180) / Math.PI).toFixed(7)),
  ]
}

/** Mengubah geometri UTM Selatan (termasuk koordinat 3D [x, y, z]) menjadi 2D WGS84 EPSG:4326. */
export function normalizeGeometryToWgs84(
  geom: GeoJsonGeometry,
  srid: 4326 | SupportedProjectedSrid
): GeoJsonGeometry {
  const zone: 48 | 49 | 50 | null =
    srid === 32748 ? 48 : srid === 32749 || srid === 23879 ? 49 : srid === 32750 ? 50 : null

  const mapCoords = (node: unknown, depth: number): unknown => {
    if (depth === 0) {
      if (!Array.isArray(node) || typeof node[0] !== 'number' || typeof node[1] !== 'number') {
        return node
      }
      return zone ? utmSouthToWgs84(node[0], node[1], zone) : [node[0], node[1]]
    }
    if (!Array.isArray(node)) return node
    const mapped = node.map((child) => mapCoords(child, depth - 1))
    if (
      depth === 1 &&
      (geom.type === 'Polygon' || geom.type === 'MultiPolygon') &&
      mapped.length >= 4 &&
      Array.isArray(mapped[0])
    ) {
      mapped[mapped.length - 1] = [...(mapped[0] as number[])]
    }
    return mapped
  }

  return {
    type: geom.type,
    coordinates: mapCoords(geom.coordinates, POSITION_DEPTH[geom.type]),
  }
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
