import { ANON_RLS_CONTEXT, type RlsContext } from '../../entities/auth'
import type {
  AksesAir,
  CreateWaterSourceInput,
  JenisSumberAir,
  KondisiAir,
  UpdateWaterSourceInput,
  WaterSourceItem,
} from '../../entities/waterSource'
import { bumpDynamicTileVersion, WATER_SOURCES_LAYER_SLUG } from '../../infrastructure/cache/tileCache'
import { withPgRls } from '../../infrastructure/database/client'
import { refreshSummaryViews } from '../../repositories/summary.repository'
import {
  findWaterSources,
  insertWaterSource,
  softDeleteWaterSource,
  updateWaterSourceById,
} from '../../repositories/waterSource.repository'

export async function listWaterSources(
  filter: { jenis?: JenisSumberAir; kondisi?: KondisiAir; akses?: AksesAir },
  rls: RlsContext = ANON_RLS_CONTEXT
): Promise<WaterSourceItem[]> {
  return withPgRls(rls, (tx) => findWaterSources(tx, filter))
}

export async function createWaterSource(
  input: CreateWaterSourceInput,
  rls: RlsContext
): Promise<WaterSourceItem> {
  const created = await withPgRls(rls, async (tx) => {
    const item = await insertWaterSource(tx, input, rls.userId!)
    await refreshSummaryViews(tx)
    return item
  })
  bumpDynamicTileVersion(WATER_SOURCES_LAYER_SLUG)
  return created
}

export async function updateWaterSource(
  id: string,
  patch: UpdateWaterSourceInput,
  rls: RlsContext
): Promise<WaterSourceItem | null> {
  const updated = await withPgRls(rls, async (tx) => {
    const item = await updateWaterSourceById(tx, id, patch)
    if (item) await refreshSummaryViews(tx)
    return item
  })
  if (updated) bumpDynamicTileVersion(WATER_SOURCES_LAYER_SLUG)
  return updated
}

export async function deleteWaterSource(id: string, rls: RlsContext): Promise<boolean> {
  const deleted = await withPgRls(rls, async (tx) => {
    const ok = await softDeleteWaterSource(tx, id)
    if (ok) await refreshSummaryViews(tx)
    return ok
  })
  if (deleted) bumpDynamicTileVersion(WATER_SOURCES_LAYER_SLUG)
  return deleted
}
