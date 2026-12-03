import { zValidator } from '@hono/zod-validator'
import { createFactory } from 'hono/factory'
import { getRlsFromContext } from '../middlewares/auth'
import {
  createParticipatory,
  listParticipatoryCategories,
  listParticipatoryQueue,
  listPublicParticipatory,
  validateParticipatory,
} from '../usecases/participatory/manageParticipatory'
import type { GeoJsonGeometry } from '../utils/geojson'
import { fail, ok } from '../utils/response'
import { UUID_REGEX } from '../validators/common.validator'
import {
  createParticipatorySchema,
  listParticipatoryQuerySchema,
  listParticipatoryQueueQuerySchema,
  validateParticipatorySchema,
} from '../validators/participatory.validator'
import { zodErrorHook } from '../validators/zodErrorHook'

const factory = createFactory()

export const getCategories = factory.createHandlers(async (c) => {
  return ok(c, { items: await listParticipatoryCategories() })
})

export const getPublicParticipatory = factory.createHandlers(
  zValidator('query', listParticipatoryQuerySchema, zodErrorHook),
  async (c) => {
    const data = await listPublicParticipatory(c.req.valid('query'))
    return ok(c, data)
  }
)

export const getQueue = factory.createHandlers(
  zValidator('query', listParticipatoryQueueQuerySchema, zodErrorHook),
  async (c) => {
    const { status } = c.req.valid('query')
    const items = await listParticipatoryQueue(
      status === 'semua' ? null : status,
      getRlsFromContext(c)
    )
    return ok(c, { items })
  }
)

export const postParticipatory = factory.createHandlers(
  zValidator('json', createParticipatorySchema, zodErrorHook),
  async (c) => {
    try {
      const body = c.req.valid('json')
      const item = await createParticipatory(
        {
          ...body,
          geometry: body.geometry as GeoJsonGeometry,
        },
        getRlsFromContext(c)
      )
      return ok(c, { item }, undefined, 201)
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Geometri tidak valid.'
      if (msg.includes('Geometri') || msg.includes('Kategori') || msg.includes('ST_')) {
        return fail(c, 'INVALID_PARTICIPATORY_GEOMETRY', msg, 400)
      }
      throw err
    }
  }
)

export const patchValidate = factory.createHandlers(
  zValidator('json', validateParticipatorySchema, zodErrorHook),
  async (c) => {
    const id = c.req.param('id') ?? ''
    if (!UUID_REGEX.test(id)) {
      return fail(c, 'VALIDATION_ERROR', 'Parameter id harus berformat UUID yang valid.', 400)
    }
    const body = c.req.valid('json')
    const item = await validateParticipatory(
      id,
      body.statusValidasi,
      body.catatanValidator,
      getRlsFromContext(c)
    )
    if (!item) return fail(c, 'PARTICIPATORY_NOT_FOUND', 'Fitur partisipatif tidak ditemukan.', 404)
    return ok(c, { item })
  }
)
