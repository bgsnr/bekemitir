import { createFactory } from 'hono/factory'
import { getRlsFromContext } from '../middlewares/auth'
import { getDashboardOverview } from '../usecases/summary/getDashboardOverview'
import { getDroughtSummary } from '../usecases/summary/getDroughtSummary'
import { ok } from '../utils/response'

const factory = createFactory()

export const getDrought = factory.createHandlers(async (c) => {
  const summary = await getDroughtSummary(getRlsFromContext(c))
  return ok(c, summary)
})

export const getDashboard = factory.createHandlers(async (c) => {
  const overview = await getDashboardOverview(getRlsFromContext(c))
  return ok(c, overview)
})
