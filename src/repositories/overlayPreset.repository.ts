import type { SQL } from 'bun'
import type { OverlayPresetLayerItem, OverlayPresetRecord } from '../entities/mapConfig'

interface OverlayPresetRow {
  id: string
  slug: string
  name: string
  description: string
  layers_config: string | OverlayPresetLayerItem[]
  is_public: number | boolean
  created_at: string | Date
  updated_at: string | Date
}

function mapPresetRow(row: OverlayPresetRow): OverlayPresetRecord {
  const layersConfig: OverlayPresetLayerItem[] =
    typeof row.layers_config === 'string'
      ? (JSON.parse(row.layers_config) as OverlayPresetLayerItem[])
      : row.layers_config
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description,
    layersConfig,
    isPublic: Boolean(row.is_public),
    createdAt:
      row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
    updatedAt:
      row.updated_at instanceof Date ? row.updated_at.toISOString() : String(row.updated_at),
  }
}

/**
 * Filter is_public eksplisit (defense-in-depth): RLS tidak berlaku bila koneksi memakai superuser.
 */
export async function listOverlayPresets(
  db: SQL,
  includePrivate: boolean
): Promise<OverlayPresetRecord[]> {
  const rows = await db.unsafe(
    `SELECT * FROM overlay_presets
     WHERE is_public = true OR $1::boolean
     ORDER BY created_at ASC LIMIT 50`,
    [includePrivate]
  )
  return (rows as OverlayPresetRow[]).map(mapPresetRow)
}

export async function insertOverlayPreset(
  db: SQL,
  params: {
    id: string
    slug: string
    name: string
    description: string
    layersConfig: OverlayPresetLayerItem[]
    isPublic: boolean
    createdBy: string
  }
): Promise<OverlayPresetRecord> {
  const rows = await db.unsafe(
    `INSERT INTO overlay_presets (
       id, slug, name, description, layers_config, is_public, created_by
     ) VALUES ($1::uuid, $2, $3, $4, $5::text::jsonb, $6, $7::uuid)
     RETURNING *`,
    [
      params.id,
      params.slug,
      params.name,
      params.description,
      JSON.stringify(params.layersConfig),
      params.isPublic,
      params.createdBy,
    ]
  )
  return mapPresetRow((rows as OverlayPresetRow[])[0])
}

export async function deleteOverlayPresetById(db: SQL, id: string): Promise<boolean> {
  const rows = await db.unsafe(`DELETE FROM overlay_presets WHERE id = $1::uuid RETURNING id`, [id])
  return Array.isArray(rows) && rows.length > 0
}
