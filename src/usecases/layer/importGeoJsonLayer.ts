import type { RlsContext } from '../../entities/auth'
import type {
  BBox,
  ImportGeoJsonLayerInput,
  LayerGeometryType,
  SpatialLayerRecord,
  VectorFeatureInput,
} from '../../entities/layer'
import { invalidateRasterLayerMetaCache } from '../../infrastructure/cache/rasterLayerCache'
import { invalidateTileCacheForLayer } from '../../infrastructure/cache/tileCache'
import { withPgRls } from '../../infrastructure/database/client'
import { upsertVectorLayer } from '../../repositories/layer.repository'
import { deleteFeaturesByLayer, insertFeatures } from '../../repositories/vectorFeature.repository'
import {
  computeGeoJsonBBox,
  findGeometryProblem,
  normalizeGeometryToWgs84,
  parseGeoJsonCrsSrid,
} from '../../utils/geojson'

export type ImportGeoJsonResult =
  | { status: 'invalid_geometry'; message: string }
  | { status: 'ok'; layer: SpatialLayerRecord }

/** Tipe geometri layer untuk gaya peta klien: Point → lingkaran, LineString → garis, lainnya → area. */
function layerGeometryType(features: readonly VectorFeatureInput[]): LayerGeometryType {
  const families = new Set(features.map((f) => f.geometry.type.replace('Multi', '')))
  if (families.size !== 1) return 'Geometry'
  const family = [...families][0]
  if (family === 'Point') return 'Point'
  if (family === 'LineString') return 'LineString'
  return features.some((f) => f.geometry.type === 'MultiPolygon') ? 'MultiPolygon' : 'Polygon'
}

function toTitleCaseWords(text: string): string {
  return text
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ')
}

/** Menormalkan atribut GIS/BPS (Kelas -> kelas, nmsls -> label_singkat) agar konsisten di MVT & SQL. */
export function normalizeFeatureProperties(
  raw: Record<string, unknown> | null | undefined
): Record<string, unknown> {
  const out: Record<string, unknown> = { ...(raw ?? {}) }
  const rawKelas = out.kelas ?? out.Kelas ?? out.KELAS
  if (typeof rawKelas === 'string' && rawKelas.trim().length > 0 && typeof out.kelas !== 'string') {
    out.kelas = rawKelas.trim().toLowerCase()
  }
  const rawSkor = out.skor ?? out.Skor ?? out.SKOR
  if (typeof rawSkor === 'number' && Number.isFinite(rawSkor) && out.skor === undefined) {
    out.skor = Number(rawSkor.toFixed(3))
  }
  if (typeof out.nmsls === 'string' && !out.label_singkat) {
    const nmsls = out.nmsls.trim()
    const rtMatch = /^RT\s*0*(\d+)\s*RW\s*0*(\d+)\s*DUSUN\s+(.+)$/i.exec(nmsls)
    if (rtMatch) {
      const rt = rtMatch[1]!.padStart(2, '0')
      const rw = rtMatch[2]!.padStart(2, '0')
      const dusun = toTitleCaseWords(rtMatch[3]!)
      out.label_singkat = `RT ${rt}/${rw} ${dusun}`
      if (!out.dusun) out.dusun = `Dusun ${dusun}`
    } else {
      out.label_singkat = toTitleCaseWords(nmsls)
    }
  }
  if (typeof out.Shape_Area === 'number' && Number.isFinite(out.Shape_Area) && out.luas_ha === undefined) {
    out.luas_ha = Number((out.Shape_Area / 10000).toFixed(2))
  }
  return out
}

/**
 * Membuat / mengganti layer vektor dari GeoJSON FeatureCollection dalam satu transaksi.
 * Mendukung EPSG:4326 langsung maupun proyeksi UTM Selatan (EPSG:32748/32749/32750/23879) bila `crs` disertakan.
 */
export async function importGeoJsonLayer(
  input: ImportGeoJsonLayerInput,
  rls: RlsContext
): Promise<ImportGeoJsonResult> {
  if (rls.role !== 'admin') {
    throw new Error('FORBIDDEN')
  }

  const rawCrsName = input.geojson.crs?.properties?.name
  const parsedSrid = rawCrsName !== undefined ? parseGeoJsonCrsSrid(rawCrsName) : 4326
  if (rawCrsName !== undefined && parsedSrid === null) {
    return {
      status: 'invalid_geometry',
      message: `CRS "${String(rawCrsName)}" belum didukung. Gunakan EPSG:4326 (WGS 84) atau EPSG:32749 (UTM 49S).`,
    }
  }
  const srid = parsedSrid ?? 4326

  const features: VectorFeatureInput[] = []
  const rawFeatures = input.geojson.features
  for (let i = 0; i < rawFeatures.length; i++) {
    const { geometry: rawGeom, properties } = rawFeatures[i]!
    if (!rawGeom) continue
    const geometry = srid !== 4326 ? normalizeGeometryToWgs84(rawGeom, srid) : rawGeom
    const problem = findGeometryProblem(geometry)
    if (problem) {
      return {
        status: 'invalid_geometry',
        message: `Fitur ke-${i + 1}: ${problem}. Pastikan file diekspor dengan CRS EPSG:4326 (WGS 84) atau menyertakan CRS EPSG:32749.`,
      }
    }
    features.push({ properties: normalizeFeatureProperties(properties), geometry })
  }

  if (features.length === 0) {
    return { status: 'invalid_geometry', message: 'Tidak ada fitur yang memiliki geometri.' }
  }

  const bbox: BBox = [Infinity, Infinity, -Infinity, -Infinity]
  for (const f of features) {
    const [minLng, minLat, maxLng, maxLat] = computeGeoJsonBBox(f.geometry)
    bbox[0] = Math.min(bbox[0], minLng)
    bbox[1] = Math.min(bbox[1], minLat)
    bbox[2] = Math.max(bbox[2], maxLng)
    bbox[3] = Math.max(bbox[3], maxLat)
  }

  const layer = await withPgRls(rls, async (tx) => {
    const saved = await upsertVectorLayer(tx, {
      id: crypto.randomUUID(),
      slug: input.slug,
      name: input.name,
      description: input.description,
      groupCode: input.groupCode,
      layerCode: input.layerCode,
      displayOrder: input.displayOrder,
      defaultOpacity: input.defaultOpacity,
      styleConfig: input.styleConfig,
      metadata: input.metadata,
      geometryType: layerGeometryType(features),
      bbox,
      featureCount: features.length,
    })
    await deleteFeaturesByLayer(tx, saved.id)
    await insertFeatures(tx, saved.id, features)
    return saved
  })

  invalidateTileCacheForLayer(layer.slug)
  invalidateRasterLayerMetaCache(layer.slug) // slug ini mungkin sebelumnya layer raster
  return { status: 'ok', layer }
}
