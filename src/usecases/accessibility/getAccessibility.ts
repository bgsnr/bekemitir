import { ANON_RLS_CONTEXT } from '../../entities/auth'
import type { AccessibilityOverview } from '../../entities/accessibility'
import { withPgRls } from '../../infrastructure/database/client'
import { queryAccessibilityOverview } from '../../repositories/accessibility.repository'

export async function getAccessibilityOverview(): Promise<AccessibilityOverview> {
  return withPgRls(ANON_RLS_CONTEXT, (tx) => queryAccessibilityOverview(tx))
}
