import { zValidator } from '@hono/zod-validator'
import { createFactory } from 'hono/factory'
import { getRlsFromContext } from '../middlewares/auth'
import { deleteLayer } from '../usecases/layer/deleteLayer'
import { getLayerBySlug } from '../usecases/layer/getLayer'
import { importGeoJsonLayer } from '../usecases/layer/importGeoJsonLayer'
import { listLayers } from '../usecases/layer/listLayers'
import { registerPmTilesLayer } from '../usecases/layer/registerPmTilesLayer'
import { updateLayer } from '../usecases/layer/updateLayer'
import { fail, ok } from '../utils/response'
import { UUID_REGEX } from '../validators/common.validator'
import {
  importGeoJsonSchema,
  registerPmTilesSchema,
  updateLayerSchema,
} from '../validators/layer.validator'
import { zodErrorHook } from '../validators/zodErrorHook'

const factory = createFactory()

/** POST /layers/import-geojson (admin) — buat/ganti layer vektor dari GeoJSON FeatureCollection. */
export const postImportGeoJson = factory.createHandlers(
  zValidator('json', importGeoJsonSchema, zodErrorHook),
  async (c) => {
    const result = await importGeoJsonLayer(c.req.valid('json'), getRlsFromContext(c))
    if (result.status === 'invalid_geometry') {
      return fail(c, 'INVALID_GEOMETRY', result.message, 400)
    }
    return ok(c, { layer: result.layer }, undefined, 201)
  }
)

/** POST /layers/register-pmtiles (admin) — daftarkan arsip raster PMTiles Opsi B. */
export const postRegisterPmTiles = factory.createHandlers(
  zValidator('json', registerPmTilesSchema, zodErrorHook),
  async (c) => {
    const result = await registerPmTilesLayer(c.req.valid('json'), getRlsFromContext(c))
    if (result.status === 'invalid_zoom_range') {
      return fail(c, 'VALIDATION_ERROR', 'minZoom tidak boleh lebih besar dari maxZoom.', 400)
    }
    return ok(c, { layer: result.layer, archiveDetected: result.archiveDetected }, undefined, 201)
  }
)

/** GET /layers */
export const getLayers = factory.createHandlers(async (c) => {
  const items = await listLayers(getRlsFromContext(c))
  return ok(c, { items })
})

/** GET /layers/:slug */
export const getLayer = factory.createHandlers(async (c) => {
  const slug = c.req.param('slug') ?? ''
  const layer = await getLayerBySlug(slug, getRlsFromContext(c))
  if (!layer) {
    return fail(c, 'LAYER_NOT_FOUND', `Layer spasial "${slug}" tidak ditemukan.`, 404)
  }
  return ok(c, { layer })
})

/** PATCH /layers/:id (admin) */
export const patchLayer = factory.createHandlers(
  zValidator('json', updateLayerSchema, zodErrorHook),
  async (c) => {
    const id = c.req.param('id') ?? ''
    if (!UUID_REGEX.test(id)) {
      return fail(c, 'VALIDATION_ERROR', 'Parameter id harus berformat UUID yang valid.', 400)
    }
    const updated = await updateLayer(id, c.req.valid('json'), getRlsFromContext(c))
    if (!updated) {
      return fail(c, 'LAYER_NOT_FOUND', 'Layer spasial tidak ditemukan.', 404)
    }
    return ok(c, { layer: updated })
  }
)

/** DELETE /layers/:id (admin) */
export const removeLayer = factory.createHandlers(async (c) => {
  const id = c.req.param('id') ?? ''
  if (!UUID_REGEX.test(id)) {
    return fail(c, 'VALIDATION_ERROR', 'Parameter id harus berformat UUID yang valid.', 400)
  }
  const deleted = await deleteLayer(id, getRlsFromContext(c))
  if (!deleted) {
    return fail(c, 'LAYER_NOT_FOUND', 'Layer spasial tidak ditemukan.', 404)
  }
  return ok(c, { deleted: true })
})
