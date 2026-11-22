import { config } from '../../config'
import { DESIGN_TOKENS, type DesignTokens } from '../../lib/design-tokens'
import {
  ANON_RLS_CONTEXT,
  getSqliteStmt,
  withPgRls,
  type RlsContext,
} from '../client'

export type TerrainMode = 'external_dem' | 'pmtiles_dtm' | 'off'
export type TerrainEncoding = 'terrarium' | 'mapbox'

export interface BasemapItem {
  id: string
  name: string
  type: 'raster' | 'vector'
  tiles?: string[]
  styleUrl?: string
  tileSize?: number
  attribution: string
  isDefault: boolean
}

export interface OverlayPresetLayerItem {
  layerSlug: string
  opacity: number
  order: number
}

export interface OverlayPresetRecord {
  id: string
  slug: string
  name: string
  description: string
  layersConfig: OverlayPresetLayerItem[]
  isPublic: boolean
  createdAt: string
  updatedAt: string
}

export interface LayerGroupRecord {
  code: string
  name: string
  description: string
  displayOrder: number
}

export interface MapConfigPayload {
  camera: {
    center: [number, number]
    zoom: number
    pitch: number
    bearing: number
  }
  terrain: {
    enabled: boolean
    mode: TerrainMode
    type: 'raster-dem'
    url: string | null
    encoding: TerrainEncoding
    tileSize: number
    exaggeration: number
  }
  orthophoto: {
    enabled: boolean
    r2PmtilesKey: string | null
    pmtilesUrl: string | null
    opacity: number
  }
  basemaps: BasemapItem[]
  layerGroups: LayerGroupRecord[]
  overlayPresets: OverlayPresetRecord[]
  designTokens: DesignTokens
  updatedAt: string
}

export interface UpdateMapSettingsPatch {
  center?: [number, number]
  zoom?: number
  pitch?: number
  bearing?: number
  terrainMode?: TerrainMode
  terrainUrl?: string
  terrainEncoding?: TerrainEncoding
  terrainExaggeration?: number
  orthophotoPmtilesKey?: string | null
  orthophotoOpacity?: number
  basemaps?: BasemapItem[]
}

interface RawMapSettingsRow {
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

interface RawLayerGroupRow {
  code: string
  name: string
  description: string
  display_order: number | string
}

interface RawPresetRow {
  id: string
  slug: string
  name: string
  description: string
  layers_config: string | OverlayPresetLayerItem[]
  is_public: number | boolean
  created_at: string | Date
  updated_at: string | Date
}

const DEFAULT_BASEMAPS: BasemapItem[] = [
  {
    id: 'satellite-streets',
    name: 'Satelit & Jalan (Mapbox)',
    type: 'vector',
    styleUrl: 'mapbox://styles/mapbox/satellite-streets-v12',
    attribution: '© Mapbox © OpenStreetMap',
    isDefault: true,
  },
  {
    id: 'outdoors',
    name: 'Topografi & Kontur (Mapbox)',
    type: 'vector',
    styleUrl: 'mapbox://styles/mapbox/outdoors-v12',
    attribution: '© Mapbox © OpenStreetMap',
    isDefault: false,
  },
  {
    id: 'streets',
    name: 'Peta Jalan (Mapbox)',
    type: 'vector',
    styleUrl: 'mapbox://styles/mapbox/streets-v12',
    attribution: '© Mapbox © OpenStreetMap',
    isDefault: false,
  },
]

function resolveTerrainUrl(mode: TerrainMode, rawUrl: string): string | null {
  if (mode === 'off') return null
  if (mode === 'external_dem') return rawUrl
  // Mode pmtiles_dtm (Opsi B: DTM drone di R2)
  if (
    rawUrl.startsWith('pmtiles://') ||
    rawUrl.startsWith('http://') ||
    rawUrl.startsWith('https://')
  ) {
    return rawUrl.startsWith('pmtiles://') ? rawUrl : `pmtiles://${rawUrl}`
  }
  const cleanBase = config.R2_PUBLIC_URL.replace(/\/$/, '')
  const cleanKey = rawUrl.replace(/^\//, '')
  return `pmtiles://${cleanBase}/${cleanKey}`
}

function resolveOrthophotoUrl(key: string | null): string | null {
  if (!key || key.trim().length === 0) return null
  if (key.startsWith('http://') || key.startsWith('https://')) return key
  const cleanBase = config.R2_PUBLIC_URL.replace(/\/$/, '')
  const cleanKey = key.replace(/^\//, '')
  return `${cleanBase}/${cleanKey}`
}

function mapPresetRow(row: RawPresetRow): OverlayPresetRecord {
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

function buildMapConfigPayload(
  settingsRow: RawMapSettingsRow | null,
  groups: RawLayerGroupRow[],
  presets: RawPresetRow[]
): MapConfigPayload {
  const center: [number, number] = settingsRow
    ? typeof settingsRow.default_center === 'string'
      ? (JSON.parse(settingsRow.default_center) as [number, number])
      : settingsRow.default_center
    : [...config.defaultMapCenter]

  const zoom = settingsRow ? Number(settingsRow.default_zoom) : config.MAP_DEFAULT_ZOOM
  const pitch = settingsRow ? Number(settingsRow.default_pitch) : config.MAP_DEFAULT_PITCH
  const bearing = settingsRow ? Number(settingsRow.default_bearing) : config.MAP_DEFAULT_BEARING
  const terrainMode: TerrainMode = settingsRow ? settingsRow.terrain_mode : config.MAP_TERRAIN_MODE
  const rawTerrainUrl = settingsRow ? settingsRow.terrain_url : config.MAP_TERRAIN_URL
  const terrainEncoding: TerrainEncoding = settingsRow
    ? settingsRow.terrain_encoding
    : config.MAP_TERRAIN_ENCODING
  const terrainExaggeration = settingsRow
    ? Number(settingsRow.terrain_exaggeration)
    : config.MAP_TERRAIN_EXAGGERATION
  const orthoKey =
    settingsRow !== null
      ? settingsRow.orthophoto_pmtiles_key
      : (config.MAP_ORTHOPHOTO_PMTILES_KEY ?? null)
  const orthoOpacity = settingsRow ? Number(settingsRow.orthophoto_opacity) : 1.0
  const basemaps: BasemapItem[] = settingsRow
    ? typeof settingsRow.basemaps === 'string'
      ? (JSON.parse(settingsRow.basemaps) as BasemapItem[])
      : settingsRow.basemaps
    : DEFAULT_BASEMAPS

  const orthoUrl = resolveOrthophotoUrl(orthoKey)
  const updatedAt = settingsRow
    ? settingsRow.updated_at instanceof Date
      ? settingsRow.updated_at.toISOString()
      : String(settingsRow.updated_at)
    : new Date().toISOString()

  return {
    camera: { center, zoom, pitch, bearing },
    terrain: {
      enabled: terrainMode !== 'off',
      mode: terrainMode,
      type: 'raster-dem',
      url: resolveTerrainUrl(terrainMode, rawTerrainUrl),
      encoding: terrainEncoding,
      tileSize: terrainEncoding === 'mapbox' ? 512 : 256,
      exaggeration: terrainExaggeration,
    },
    orthophoto: {
      enabled: orthoUrl !== null,
      r2PmtilesKey: orthoKey,
      pmtilesUrl: orthoUrl,
      opacity: orthoOpacity,
    },
    basemaps,
    layerGroups: groups.map((g) => ({
      code: g.code,
      name: g.name,
      description: g.description,
      displayOrder: Number(g.display_order),
    })),
    overlayPresets: presets.map(mapPresetRow),
    designTokens: DESIGN_TOKENS,
    updatedAt,
  }
}

/**
 * Mengambil konfigurasi lengkap Peta 3D (Opsi A default / Opsi B), grup layer,
 * preset multi-layer overlay, dan design tokens bersama.
 */
export async function getMapConfig(
  rls: RlsContext = ANON_RLS_CONTEXT
): Promise<MapConfigPayload> {
  if (config.DB_PROVIDER === 'sqlite') {
    const settingsRow =
      getSqliteStmt<RawMapSettingsRow, []>(
        `SELECT * FROM map_settings WHERE id = 'default' LIMIT 1`
      ).get() ?? null
    const groups = getSqliteStmt<RawLayerGroupRow, []>(
      `SELECT code, name, description, display_order FROM layer_groups ORDER BY display_order ASC LIMIT 50`
    ).all()
    const presets =
      rls.role === 'admin'
        ? getSqliteStmt<RawPresetRow, []>(
            `SELECT * FROM overlay_presets ORDER BY created_at ASC LIMIT 50`
          ).all()
        : getSqliteStmt<RawPresetRow, []>(
            `SELECT * FROM overlay_presets WHERE is_public = 1 ORDER BY created_at ASC LIMIT 50`
          ).all()

    return buildMapConfigPayload(settingsRow, groups, presets)
  }

  return withPgRls(rls, async (tx) => {
    const [settingsRows, groupRows, presetRows] = await Promise.all([
      tx.unsafe(`SELECT * FROM map_settings WHERE id = 'default' LIMIT 1`),
      tx.unsafe(
        `SELECT code, name, description, display_order FROM layer_groups ORDER BY display_order ASC LIMIT 50`
      ),
      tx.unsafe(`SELECT * FROM overlay_presets ORDER BY created_at ASC LIMIT 50`),
    ])

    const settingsRow =
      Array.isArray(settingsRows) && settingsRows.length > 0
        ? (settingsRows[0] as RawMapSettingsRow)
        : null
    return buildMapConfigPayload(
      settingsRow,
      groupRows as RawLayerGroupRow[],
      presetRows as RawPresetRow[]
    )
  })
}

/**
 * Memperbarui konfigurasi Peta 3D (Khusus Admin) — memungkinkan transisi live
 * dari Opsi A (external_dem) ke Opsi B (pmtiles_dtm + orthophoto drone R2).
 */
export async function updateMapSettings(
  patch: UpdateMapSettingsPatch,
  rls: RlsContext
): Promise<MapConfigPayload> {
  if (rls.role !== 'admin') {
    throw new Error('FORBIDDEN')
  }

  const nowIso = new Date().toISOString()

  if (config.DB_PROVIDER === 'sqlite') {
    const existing = getSqliteStmt<RawMapSettingsRow, []>(
      `SELECT * FROM map_settings WHERE id = 'default' LIMIT 1`
    ).get()

    const nextCenter =
      patch.center !== undefined
        ? JSON.stringify(patch.center)
        : existing
          ? typeof existing.default_center === 'string'
            ? existing.default_center
            : JSON.stringify(existing.default_center)
          : JSON.stringify(config.defaultMapCenter)
    const nextZoom = patch.zoom ?? (existing ? Number(existing.default_zoom) : config.MAP_DEFAULT_ZOOM)
    const nextPitch =
      patch.pitch ?? (existing ? Number(existing.default_pitch) : config.MAP_DEFAULT_PITCH)
    const nextBearing =
      patch.bearing ?? (existing ? Number(existing.default_bearing) : config.MAP_DEFAULT_BEARING)
    const nextMode = patch.terrainMode ?? existing?.terrain_mode ?? config.MAP_TERRAIN_MODE
    const nextTerrainUrl = patch.terrainUrl ?? existing?.terrain_url ?? config.MAP_TERRAIN_URL
    const nextEncoding =
      patch.terrainEncoding ?? existing?.terrain_encoding ?? config.MAP_TERRAIN_ENCODING
    const nextExag =
      patch.terrainExaggeration ??
      (existing ? Number(existing.terrain_exaggeration) : config.MAP_TERRAIN_EXAGGERATION)
    const nextOrthoKey =
      patch.orthophotoPmtilesKey !== undefined
        ? patch.orthophotoPmtilesKey
        : (existing?.orthophoto_pmtiles_key ?? null)
    const nextOrthoOpacity =
      patch.orthophotoOpacity ?? (existing ? Number(existing.orthophoto_opacity) : 1.0)
    const nextBasemaps =
      patch.basemaps !== undefined
        ? JSON.stringify(patch.basemaps)
        : existing
          ? typeof existing.basemaps === 'string'
            ? existing.basemaps
            : JSON.stringify(existing.basemaps)
          : JSON.stringify(DEFAULT_BASEMAPS)

    getSqliteStmt<
      unknown,
      [
        string,
        number,
        number,
        number,
        TerrainMode,
        string,
        TerrainEncoding,
        number,
        string | null,
        number,
        string,
        string,
        string,
      ]
    >(
      `INSERT INTO map_settings (
         id, default_center, default_zoom, default_pitch, default_bearing,
         terrain_mode, terrain_url, terrain_encoding, terrain_exaggeration,
         orthophoto_pmtiles_key, orthophoto_opacity, basemaps, updated_by, updated_at
       ) VALUES ('default', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         default_center = excluded.default_center,
         default_zoom = excluded.default_zoom,
         default_pitch = excluded.default_pitch,
         default_bearing = excluded.default_bearing,
         terrain_mode = excluded.terrain_mode,
         terrain_url = excluded.terrain_url,
         terrain_encoding = excluded.terrain_encoding,
         terrain_exaggeration = excluded.terrain_exaggeration,
         orthophoto_pmtiles_key = excluded.orthophoto_pmtiles_key,
         orthophoto_opacity = excluded.orthophoto_opacity,
         basemaps = excluded.basemaps,
         updated_by = excluded.updated_by,
         updated_at = excluded.updated_at`
    ).run(
      nextCenter,
      nextZoom,
      nextPitch,
      nextBearing,
      nextMode,
      nextTerrainUrl,
      nextEncoding,
      nextExag,
      nextOrthoKey,
      nextOrthoOpacity,
      nextBasemaps,
      rls.userId,
      nowIso
    )

    return getMapConfig(rls)
  }

  const updateOrthoKey = patch.orthophotoPmtilesKey !== undefined

  await withPgRls(rls, async (tx) => {
    await tx.unsafe(`INSERT INTO map_settings (id) VALUES ('default') ON CONFLICT (id) DO NOTHING`)
    await tx.unsafe(
      `UPDATE map_settings
       SET default_center = COALESCE($1::jsonb, default_center),
           default_zoom = COALESCE($2, default_zoom),
           default_pitch = COALESCE($3, default_pitch),
           default_bearing = COALESCE($4, default_bearing),
           terrain_mode = COALESCE($5, terrain_mode),
           terrain_url = COALESCE($6, terrain_url),
           terrain_encoding = COALESCE($7, terrain_encoding),
           terrain_exaggeration = COALESCE($8, terrain_exaggeration),
           orthophoto_pmtiles_key = CASE WHEN $9::boolean THEN $10 ELSE orthophoto_pmtiles_key END,
           orthophoto_opacity = COALESCE($11, orthophoto_opacity),
           basemaps = COALESCE($12::jsonb, basemaps),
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
        rls.userId,
      ]
    )
  })

  return getMapConfig(rls)
}

export async function createOverlayPreset(
  input: {
    slug: string
    name: string
    description?: string
    layersConfig: OverlayPresetLayerItem[]
    isPublic?: boolean
  },
  rls: RlsContext
): Promise<OverlayPresetRecord> {
  if (rls.role !== 'admin') {
    throw new Error('FORBIDDEN')
  }

  const id = crypto.randomUUID()
  const nowIso = new Date().toISOString()
  const description = input.description ?? ''
  const isPublic = input.isPublic ?? true

  if (config.DB_PROVIDER === 'sqlite') {
    getSqliteStmt<
      unknown,
      [string, string, string, string, string, number, string, string, string]
    >(
      `INSERT INTO overlay_presets (
         id, slug, name, description, layers_config, is_public, created_by, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      input.slug,
      input.name,
      description,
      JSON.stringify(input.layersConfig),
      isPublic ? 1 : 0,
      rls.userId,
      nowIso,
      nowIso
    )
    const row = getSqliteStmt<RawPresetRow, [string]>(
      `SELECT * FROM overlay_presets WHERE id = ? LIMIT 1`
    ).get(id)!
    return mapPresetRow(row)
  }

  return withPgRls(rls, async (tx) => {
    const rows = await tx.unsafe(
      `INSERT INTO overlay_presets (
         id, slug, name, description, layers_config, is_public, created_by
       ) VALUES ($1::uuid, $2, $3, $4, $5::jsonb, $6, $7::uuid)
       RETURNING *`,
      [
        id,
        input.slug,
        input.name,
        description,
        JSON.stringify(input.layersConfig),
        isPublic,
        rls.userId,
      ]
    )
    return mapPresetRow((rows as RawPresetRow[])[0])
  })
}

export async function deleteOverlayPreset(id: string, rls: RlsContext): Promise<boolean> {
  if (rls.role !== 'admin') {
    throw new Error('FORBIDDEN')
  }

  if (config.DB_PROVIDER === 'sqlite') {
    const res = getSqliteStmt<unknown, [string]>(
      `DELETE FROM overlay_presets WHERE id = ?`
    ).run(id)
    return res.changes > 0
  }

  return withPgRls(rls, async (tx) => {
    const rows = await tx.unsafe(
      `DELETE FROM overlay_presets WHERE id = $1::uuid RETURNING id`,
      [id]
    )
    return Array.isArray(rows) && rows.length > 0
  })
}
