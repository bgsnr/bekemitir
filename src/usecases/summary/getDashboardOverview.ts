import { ANON_RLS_CONTEXT, type RlsContext } from '../../entities/auth'
import type { DashboardOverview } from '../../entities/summary'
import { withPgRls } from '../../infrastructure/database/client'
import { queryDashboardOverview } from '../../repositories/summary.repository'

export async function getDashboardOverview(
  rls: RlsContext = ANON_RLS_CONTEXT
): Promise<DashboardOverview> {
  return withPgRls(rls, (tx) => queryDashboardOverview(tx, rls.role === 'admin'))
}
