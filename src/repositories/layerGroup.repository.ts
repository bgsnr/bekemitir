import type { SQL } from 'bun'
import type { LayerGroupRecord } from '../entities/mapConfig'

interface LayerGroupRow {
  code: string
  name: string
  description: string
  display_order: number | string
}

export async function listLayerGroups(db: SQL): Promise<LayerGroupRecord[]> {
  const rows = await db.unsafe(
    `SELECT code, name, description, display_order FROM layer_groups ORDER BY display_order ASC LIMIT 50`
  )
  return (rows as LayerGroupRow[]).map((g) => ({
    code: g.code,
    name: g.name,
    description: g.description,
    displayOrder: Number(g.display_order),
  }))
}
