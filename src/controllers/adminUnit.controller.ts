import { zValidator } from '@hono/zod-validator'
import { createFactory } from 'hono/factory'
import { z } from 'zod'
import { ADMIN_UNIT_LEVELS } from '../entities/adminUnit'
import { listAdminUnits } from '../usecases/adminUnit/listAdminUnits'
import { ok } from '../utils/response'
import { zodErrorHook } from '../validators/zodErrorHook'

const factory = createFactory()

/** GET /admin-units?level=dusun */
export const getAdminUnits = factory.createHandlers(
  zValidator('query', z.object({ level: z.enum(ADMIN_UNIT_LEVELS).optional() }), zodErrorHook),
  async (c) => ok(c, { items: await listAdminUnits(c.req.valid('query').level) })
)
