import { zValidator } from '@hono/zod-validator'
import { createFactory } from 'hono/factory'
import { getRlsFromContext } from '../middlewares/auth'
import { createOverlayPreset } from '../usecases/map-config/createOverlayPreset'
import { deleteOverlayPreset } from '../usecases/map-config/deleteOverlayPreset'
import { getMapConfig } from '../usecases/map-config/getMapConfig'
import { updateMapSettings } from '../usecases/map-config/updateMapSettings'
import { fail, ok } from '../utils/response'
import { UUID_REGEX } from '../validators/common.validator'
import { createPresetSchema, updateMapConfigSchema } from '../validators/mapConfig.validator'
import { zodErrorHook } from '../validators/zodErrorHook'

const factory = createFactory()

/**
 * GET /map-config — publik bagi WebGIS & Android: 3D Terrain (Opsi A/B), basemap,
 * orthofoto drone (jika aktif), grup layer, preset multi-layer, dan design tokens.
 */
export const getConfig = factory.createHandlers(async (c) => {
  const payload = await getMapConfig(getRlsFromContext(c))
  c.header('Cache-Control', 'public, max-age=60')
  return ok(c, payload)
})

/** PATCH /map-config (admin) — ganti mode terrain (Opsi A → B) atau pasang orthofoto secara live. */
export const patchConfig = factory.createHandlers(
  zValidator('json', updateMapConfigSchema, zodErrorHook),
  async (c) => {
    const updated = await updateMapSettings(c.req.valid('json'), getRlsFromContext(c))
    return ok(c, updated)
  }
)

/** POST /map-config/presets (admin) */
export const postPreset = factory.createHandlers(
  zValidator('json', createPresetSchema, zodErrorHook),
  async (c) => {
    const body = c.req.valid('json')
    try {
      const preset = await createOverlayPreset(body, getRlsFromContext(c))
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

/** DELETE /map-config/presets/:id (admin) */
export const deletePreset = factory.createHandlers(async (c) => {
  const id = c.req.param('id') ?? ''
  if (!UUID_REGEX.test(id)) {
    return fail(c, 'VALIDATION_ERROR', 'Parameter id harus berformat UUID yang valid.', 400)
  }
  const deleted = await deleteOverlayPreset(id, getRlsFromContext(c))
  if (!deleted) {
    return fail(c, 'PRESET_NOT_FOUND', 'Preset overlay tidak ditemukan.', 404)
  }
  return ok(c, { deleted: true })
})
