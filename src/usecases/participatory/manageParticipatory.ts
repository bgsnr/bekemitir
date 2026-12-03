import { ANON_RLS_CONTEXT, type RlsContext } from '../../entities/auth'
import type {
  CreateParticipatoryInput,
  DusunConcordanceItem,
  KesesuaianAncaman,
  ParticipatoryCategory,
  ParticipatoryFeatureItem,
} from '../../entities/participatory'
import { bumpDynamicTileVersion, PARTICIPATORY_LAYER_SLUG } from '../../infrastructure/cache/tileCache'
import { withPgRls } from '../../infrastructure/database/client'
import {
  findAdminParticipatoryQueue,
  findDusunConcordance,
  findParticipatoryCategories,
  findPublicParticipatoryFeatures,
  insertParticipatoryFeature,
  validateParticipatoryById,
} from '../../repositories/participatory.repository'
import { refreshSummaryViews } from '../../repositories/summary.repository'

export async function listParticipatoryCategories(): Promise<ParticipatoryCategory[]> {
  return withPgRls(ANON_RLS_CONTEXT, (tx) => findParticipatoryCategories(tx))
}

export async function listPublicParticipatory(filter: {
  category?: string
  kesesuaian?: KesesuaianAncaman
}): Promise<{
  items: ParticipatoryFeatureItem[]
  concordancePerDusun: DusunConcordanceItem[]
}> {
  return withPgRls(ANON_RLS_CONTEXT, async (tx) => {
    const [items, concordancePerDusun] = await Promise.all([
      findPublicParticipatoryFeatures(tx, filter),
      findDusunConcordance(tx),
    ])
    return { items, concordancePerDusun }
  })
}

export async function listParticipatoryQueue(
  status: string | null,
  rls: RlsContext
): Promise<ParticipatoryFeatureItem[]> {
  return withPgRls(rls, (tx) => findAdminParticipatoryQueue(tx, status))
}

export async function createParticipatory(
  input: CreateParticipatoryInput,
  rls: RlsContext
): Promise<ParticipatoryFeatureItem> {
  const created = await withPgRls(rls, async (tx) => {
    const item = await insertParticipatoryFeature(tx, input, rls.userId!)
    await refreshSummaryViews(tx)
    return item
  })
  bumpDynamicTileVersion(PARTICIPATORY_LAYER_SLUG)
  return created
}

export async function validateParticipatory(
  id: string,
  statusValidasi: 'valid' | 'perlu_revisi' | 'ditolak',
  catatanValidator: string,
  rls: RlsContext
): Promise<ParticipatoryFeatureItem | null> {
  const updated = await withPgRls(rls, async (tx) => {
    const item = await validateParticipatoryById(
      tx,
      id,
      statusValidasi,
      catatanValidator,
      rls.userId!
    )
    if (item) await refreshSummaryViews(tx)
    return item
  })
  if (updated) bumpDynamicTileVersion(PARTICIPATORY_LAYER_SLUG)
  return updated
}
