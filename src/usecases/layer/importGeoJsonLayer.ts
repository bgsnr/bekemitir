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
import { computeGeoJsonBBox, findGeometryProblem } from '../../utils/geojson'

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

/**
 * Membuat / mengganti layer vektor dari GeoJSON FeatureCollection (EPSG:4326) dalam satu transaksi.
 * File desa berukuran KB–MB sehingga diproses langsung di request (tanpa antrean worker).
 * Fitur tanpa geometri dilewati; slug yang sudah ada diganti seluruh fiturnya.
 */
export async function importGeoJsonLayer(
  input: ImportGeoJsonLayerInput,
  rls: RlsContext
): Promise<ImportGeoJsonResult> {
  if (rls.role !== 'admin') {
    throw new Error('FORBIDDEN')
  }

  const features: VectorFeatureInput[] = []
  const rawFeatures = input.geojson.features
  for (let i = 0; i < rawFeatures.length; i++) {
    const { geometry, properties } = rawFeatures[i]
    if (!geometry) continue
    const problem = findGeometryProblem(geometry)
    if (problem) {
      return {
        status: 'invalid_geometry',
        message: `Fitur ke-${i + 1}: ${problem}. Pastikan file diekspor dengan CRS EPSG:4326 (WGS 84).`,
      }
    }
    features.push({ properties: properties ?? {}, geometry })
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
