import { ANON_RLS_CONTEXT, type RlsContext } from '../../entities/auth'
import type { SpatialLayerRecord } from '../../entities/layer'
import { withPgRls } from '../../infrastructure/database/client'
import { findLayers } from '../../repositories/layer.repository'

/** Daftar layer spasial sesuai hak akses: publik untuk semua, privat hanya untuk admin. */
export async function listLayers(
  rls: RlsContext = ANON_RLS_CONTEXT
): Promise<SpatialLayerRecord[]> {
  return withPgRls(rls, (tx) => findLayers(tx, rls.role === 'admin'))
}
