import type { RlsContext } from '../../entities/auth'
import { withPgRls } from '../../infrastructure/database/client'
import { deleteOverlayPresetById } from '../../repositories/overlayPreset.repository'

export async function deleteOverlayPreset(id: string, rls: RlsContext): Promise<boolean> {
  if (rls.role !== 'admin') {
    throw new Error('FORBIDDEN')
  }
  return withPgRls(rls, (tx) => deleteOverlayPresetById(tx, id))
}
