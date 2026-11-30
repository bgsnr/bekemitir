import type { RlsContext } from '../../entities/auth'
import type { SpatialLayerRecord, UpdateLayerPatch } from '../../entities/layer'
import { invalidateRasterLayerMetaCache } from '../../infrastructure/cache/rasterLayerCache'
import { invalidateTileCacheForLayer } from '../../infrastructure/cache/tileCache'
import { withPgRls } from '../../infrastructure/database/client'
import { updateLayerById } from '../../repositories/layer.repository'

/** Memperbarui metadata/gaya/visibilitas layer (admin) lalu membersihkan cache tile layer tersebut. */
export async function updateLayer(
  id: string,
  patch: UpdateLayerPatch,
  rls: RlsContext
): Promise<SpatialLayerRecord | null> {
  if (rls.role !== 'admin') {
    throw new Error('FORBIDDEN')
  }

  const updated = await withPgRls(rls, (tx) => updateLayerById(tx, id, patch))
  if (updated) {
    invalidateTileCacheForLayer(updated.slug)
    invalidateRasterLayerMetaCache(updated.slug)
  }
  return updated
}
