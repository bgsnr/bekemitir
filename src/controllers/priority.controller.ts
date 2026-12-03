import { zValidator } from '@hono/zod-validator'
import { createFactory } from 'hono/factory'
import { getRlsFromContext } from '../middlewares/auth'
import { calculatePriorities, getPriorityOverview } from '../usecases/priority/managePriorities'
import { fail, ok } from '../utils/response'
import { calculatePrioritySchema } from '../validators/priority.validator'
import { zodErrorHook } from '../validators/zodErrorHook'

const factory = createFactory()

export const getPriorities = factory.createHandlers(async (c) => {
  return ok(c, await getPriorityOverview())
})

export const postCalculatePriorities = factory.createHandlers(
  zValidator('json', calculatePrioritySchema, zodErrorHook),
  async (c) => {
    const body = c.req.valid('json')
    const rls = getRlsFromContext(c)
    if (body.mode === 'terbit' && rls.role !== 'admin') {
      return fail(
        c,
        'FORBIDDEN',
        'Hanya Admin Desa yang dapat menerbitkan hasil perhitungan prioritas secara resmi.',
        403
      )
    }
    const overview = await calculatePriorities(body, rls)
    return ok(c, overview)
  }
)
