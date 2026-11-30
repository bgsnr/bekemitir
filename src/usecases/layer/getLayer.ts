import { ANON_RLS_CONTEXT, type RlsContext } from '../../entities/auth'
import type { SpatialLayerRecord } from '../../entities/layer'
import { withPgRls } from '../../infrastructure/database/client'
import { findLayerBySlug } from '../../repositories/layer.repository'

/** Mencari layer berdasarkan slug dalam O(log L) via UNIQUE index (layer privat hanya untuk admin). */
export async function getLayerBySlug(
  slug: string,
  rls: RlsContext = ANON_RLS_CONTEXT
): Promise<SpatialLayerRecord | null> {
  return withPgRls(rls, (tx) => findLayerBySlug(tx, slug, rls.role === 'admin'))
}
