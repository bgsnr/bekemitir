import { createFactory } from 'hono/factory'
import { getAccessibilityOverview } from '../usecases/accessibility/getAccessibility'
import { ok } from '../utils/response'

const factory = createFactory()

export const getAccessibility = factory.createHandlers(async (c) => {
  return ok(c, await getAccessibilityOverview())
})
