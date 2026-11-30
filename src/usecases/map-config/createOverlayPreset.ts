import type { RlsContext } from '../../entities/auth'
import type { CreateOverlayPresetInput, OverlayPresetRecord } from '../../entities/mapConfig'
import { withPgRls } from '../../infrastructure/database/client'
import { insertOverlayPreset } from '../../repositories/overlayPreset.repository'

export async function createOverlayPreset(
  input: CreateOverlayPresetInput,
  rls: RlsContext
): Promise<OverlayPresetRecord> {
  if (rls.role !== 'admin') {
    throw new Error('FORBIDDEN')
  }

  return withPgRls(rls, (tx) =>
    insertOverlayPreset(tx, {
      id: crypto.randomUUID(),
      slug: input.slug,
      name: input.name,
      description: input.description ?? '',
      layersConfig: input.layersConfig,
      isPublic: input.isPublic ?? true,
      createdBy: rls.userId,
    })
  )
}
