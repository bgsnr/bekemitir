import { zValidator } from '@hono/zod-validator'
import { createFactory } from 'hono/factory'
import { getRlsFromContext } from '../middlewares/auth'
import {
  createWaterSource,
  deleteWaterSource,
  listWaterSources,
  updateWaterSource,
} from '../usecases/waterSource/manageWaterSources'
import { fail, ok } from '../utils/response'
import { UUID_REGEX } from '../validators/common.validator'
import {
  createWaterSourceSchema,
  listWaterSourcesQuerySchema,
  updateWaterSourceSchema,
} from '../validators/waterSource.validator'
import { zodErrorHook } from '../validators/zodErrorHook'

const factory = createFactory()

export const getWaterSources = factory.createHandlers(
  zValidator('query', listWaterSourcesQuerySchema, zodErrorHook),
  async (c) => {
    const query = c.req.valid('query')
    const items = await listWaterSources(query, getRlsFromContext(c))
    return ok(c, { items })
  }
)

export const postWaterSource = factory.createHandlers(
  zValidator('json', createWaterSourceSchema, zodErrorHook),
  async (c) => {
    try {
      const item = await createWaterSource(c.req.valid('json'), getRlsFromContext(c))
      return ok(c, { item }, undefined, 201)
    } catch (err) {
      const msg = err instanceof Error ? err.message : ''
      if (msg.includes('unique') || msg.includes('duplicate')) {
        return fail(c, 'DUPLICATE_WATER_SOURCE_CODE', 'Kode sumber air sudah dipakai.', 409)
      }
      throw err
    }
  }
)

export const patchWaterSource = factory.createHandlers(
  zValidator('json', updateWaterSourceSchema, zodErrorHook),
  async (c) => {
    const id = c.req.param('id') ?? ''
    if (!UUID_REGEX.test(id)) {
      return fail(c, 'VALIDATION_ERROR', 'Parameter id harus berformat UUID yang valid.', 400)
    }
    const item = await updateWaterSource(id, c.req.valid('json'), getRlsFromContext(c))
    if (!item) return fail(c, 'WATER_SOURCE_NOT_FOUND', 'Sumber air tidak ditemukan.', 404)
    return ok(c, { item })
  }
)

export const removeWaterSource = factory.createHandlers(async (c) => {
  const id = c.req.param('id') ?? ''
  if (!UUID_REGEX.test(id)) {
    return fail(c, 'VALIDATION_ERROR', 'Parameter id harus berformat UUID yang valid.', 400)
  }
  const deleted = await deleteWaterSource(id, getRlsFromContext(c))
  if (!deleted) return fail(c, 'WATER_SOURCE_NOT_FOUND', 'Sumber air tidak ditemukan.', 404)
  return ok(c, { deleted: true })
})
