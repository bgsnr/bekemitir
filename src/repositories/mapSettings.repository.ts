import type { SQL } from 'bun'
import type {
  BasemapItem,
  TerrainEncoding,
  TerrainMode,
  UpdateMapSettingsPatch,
} from '../entities/mapConfig'

/** Baris mentah tabel map_settings (singleton 'default'). */
export interface MapSettingsRow {
  default_center: string | [number, number]
  default_zoom: number | string
  default_pitch: number | string
  default_bearing: number | string
  terrain_mode: TerrainMode
  terrain_url: string
  terrain_encoding: TerrainEncoding
  terrain_exaggeration: number | string
  orthophoto_pmtiles_key: string | null
  orthophoto_opacity: number | string
  basemaps: string | BasemapItem[]
  updated_at: string | Date
}

export async function findMapSettings(db: SQL): Promise<MapSettingsRow | null> {
  const rows = await db.unsafe(`SELECT * FROM map_settings WHERE id = 'default' LIMIT 1`)
  return Array.isArray(rows) && rows.length > 0 ? (rows[0] as MapSettingsRow) : null
}

export async function ensureDefaultMapSettings(db: SQL): Promise<void> {
  await db.unsafe(`INSERT INTO map_settings (id) VALUES ('default') ON CONFLICT (id) DO NOTHING`)
}

/** Kolom yang tidak dikirim (undefined) tetap memakai nilai lama. */
export async function updateMapSettingsRow(
  db: SQL,
  patch: UpdateMapSettingsPatch,
  updatedBy: string
): Promise<void> {
  const updateOrthoKey = patch.orthophotoPmtilesKey !== undefined
  await db.unsafe(
    `UPDATE map_settings
     SET default_center = COALESCE($1::text::jsonb, default_center),
         default_zoom = COALESCE($2, default_zoom),
         default_pitch = COALESCE($3, default_pitch),
         default_bearing = COALESCE($4, default_bearing),
         terrain_mode = COALESCE($5, terrain_mode),
         terrain_url = COALESCE($6, terrain_url),
         terrain_encoding = COALESCE($7, terrain_encoding),
         terrain_exaggeration = COALESCE($8, terrain_exaggeration),
         orthophoto_pmtiles_key = CASE WHEN $9::boolean THEN $10 ELSE orthophoto_pmtiles_key END,
         orthophoto_opacity = COALESCE($11, orthophoto_opacity),
         basemaps = COALESCE($12::text::jsonb, basemaps),
         updated_by = $13::uuid,
         updated_at = NOW()
     WHERE id = 'default'`,
    [
      patch.center ? JSON.stringify(patch.center) : null,
      patch.zoom ?? null,
      patch.pitch ?? null,
      patch.bearing ?? null,
      patch.terrainMode ?? null,
      patch.terrainUrl ?? null,
      patch.terrainEncoding ?? null,
      patch.terrainExaggeration ?? null,
      updateOrthoKey,
      patch.orthophotoPmtilesKey ?? null,
      patch.orthophotoOpacity ?? null,
      patch.basemaps ? JSON.stringify(patch.basemaps) : null,
      updatedBy,
    ]
  )
}
