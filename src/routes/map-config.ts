import { zValidator } from '@hono/zod-validator'
import { Hono } from 'hono'
import { z } from 'zod'
import {
  createOverlayPreset,
  deleteOverlayPreset,
  getMapConfig,
  updateMapSettings,
} from '../db/queries/map-config'
import { fail, ok } from '../lib/response'
import { getRlsFromContext, requireRole } from '../middleware/auth'
import { zodErrorHook } from '../middleware/error'

export const mapConfigRouter = new Hono()

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const basemapItemSchema = z
  .object({
    id: z.string().min(1).max(64).regex(/^[a-z0-9-]+$/),
    name: z.string().min(2).max(120),
    type: z.enum(['raster', 'vector']),
    tiles: z.array(z.string().url()).min(1).max(4).optional(),
    styleUrl: z
      .string()
      .min(8)
      .max(500)
      .refine(
        (v) => v.startsWith('https://') || v.startsWith('mapbox://'),
        'styleUrl harus berawalan https:// atau mapbox://'
      )
      .optional(),
    tileSize: z.number().int().min(128).max(1024).optional(),
    attribution: z.string().max(300),
    isDefault: z.boolean(),
  })
  .strict()

const updateMapConfigSchema = z
  .object({
    center: z
      .tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)])
      .optional(),
    zoom: z.number().min(0).max(22).optional(),
    pitch: z.number().min(0).max(85).optional(),
    bearing: z.number().min(-180).max(360).optional(),
    terrainMode: z.enum(['external_dem', 'pmtiles_dtm', 'off']).optional(),
    terrainUrl: z
      .string()
      .min(3)
      .max(500)
      .refine((v) => !v.includes('..'), 'terrainUrl tidak boleh mengandung path traversal.')
      .optional(),
    terrainEncoding: z.enum(['terrarium', 'mapbox']).optional(),
    terrainExaggeration: z.number().min(0.5).max(3.0).optional(),
    orthophotoPmtilesKey: z
      .string()
      .min(3)
      .max(255)
      .refine(
        (v) => !v.includes('..') && (v.startsWith('pmtiles/') || v.startsWith('https://')),
        'orthophotoPmtilesKey harus berawalan "pmtiles/" atau URL https://'
      )
      .nullable()
      .optional(),
    orthophotoOpacity: z.number().min(0).max(1).optional(),
    basemaps: z.array(basemapItemSchema).min(1).max(8).optional(),
  })
  .strict()

const createPresetSchema = z
  .object({
    slug: z
      .string()
      .min(2)
      .max(64)
      .regex(/^[a-z0-9-]+$/, 'slug hanya boleh huruf kecil, angka, dan tanda hubung (-)'),
    name: z.string().min(2).max(120),
    description: z.string().max(500).optional(),
    layersConfig: z
      .array(
        z
          .object({
            layerSlug: z.string().min(2).max(64).regex(/^[a-z0-9-]+$/),
            opacity: z.number().min(0).max(1),
            order: z.number().int().min(0).max(100),
          })
          .strict()
      )
      .min(1)
      .max(12),
    isPublic: z.boolean().optional(),
  })
  .strict()

/**
 * GET /api/v1/map-config
 * Endpoint publik bagi WebGIS & Android untuk mengambil konfigurasi 3D Terrain (Opsi A/B),
 * basemap, orthofoto drone (jika aktif), grup layer, preset multi-layer, dan design tokens.
 */
mapConfigRouter.get('/', async (c) => {
  const rls = getRlsFromContext(c)
  const payload = await getMapConfig(rls)
  c.header('Cache-Control', 'public, max-age=60')
  return ok(c, payload)
})

/**
 * PATCH /api/v1/map-config (Khusus Admin)
 * Memungkinkan Admin mengganti mode terrain (Opsi A -> Opsi B) atau memasang orthofoto drone secara live.
 */
mapConfigRouter.patch(
  '/',
  requireRole('admin'),
  zValidator('json', updateMapConfigSchema, zodErrorHook),
  async (c) => {
    const patch = c.req.valid('json')
    const rls = getRlsFromContext(c)
    const updated = await updateMapSettings(patch, rls)
    return ok(c, updated)
  }
)

/**
 * POST /api/v1/map-config/presets (Khusus Admin)
 */
mapConfigRouter.post(
  '/presets',
  requireRole('admin'),
  zValidator('json', createPresetSchema, zodErrorHook),
  async (c) => {
    const body = c.req.valid('json')
    const rls = getRlsFromContext(c)
    try {
      const preset = await createOverlayPreset(body, rls)
      return ok(c, { preset }, undefined, 201)
    } catch (err) {
      const msg = err instanceof Error ? err.message : ''
      if (msg.includes('UNIQUE') || msg.includes('unique') || msg.includes('duplicate key')) {
        return fail(c, 'PRESET_EXISTS', `Preset dengan slug "${body.slug}" sudah ada.`, 409)
      }
      throw err
    }
  }
)

/**
 * DELETE /api/v1/map-config/presets/:id (Khusus Admin)
 */
mapConfigRouter.delete('/presets/:id', requireRole('admin'), async (c) => {
  const id = c.req.param('id')
  if (!UUID_REGEX.test(id)) {
    return fail(c, 'VALIDATION_ERROR', 'Parameter id harus berformat UUID yang valid.', 400)
  }
  const rls = getRlsFromContext(c)
  const deleted = await deleteOverlayPreset(id, rls)
  if (!deleted) {
    return fail(c, 'PRESET_NOT_FOUND', 'Preset overlay tidak ditemukan.', 404)
  }
  return ok(c, { deleted: true })
})
