import type { RlsContext } from '../../entities/auth'
import { invalidateTileCacheForLayer } from '../../infrastructure/cache/tileCache'
import { withPgRls } from '../../infrastructure/database/client'
import { deleteLayerById } from '../../repositories/layer.repository'

export async function deleteLayer(id: string, rls: RlsContext): Promise<boolean> {
  if (rls.role !== 'admin') {
    throw new Error('FORBIDDEN')
  }

  const deletedSlug = await withPgRls(rls, (tx) => deleteLayerById(tx, id))
  if (deletedSlug === null) return false
  invalidateTileCacheForLayer(deletedSlug)
  return true
}
