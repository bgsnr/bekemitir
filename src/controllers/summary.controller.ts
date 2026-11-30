import { createFactory } from 'hono/factory'
import { getRlsFromContext } from '../middlewares/auth'
import { getDroughtSummary } from '../usecases/summary/getDroughtSummary'
import { ok } from '../utils/response'

const factory = createFactory()

/** GET /summaries/drought */
export const getDrought = factory.createHandlers(async (c) => {
  const summary = await getDroughtSummary(getRlsFromContext(c))
  return ok(c, summary)
})
