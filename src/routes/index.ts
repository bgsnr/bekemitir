import { Hono } from 'hono'
import { adminUnitRoutes } from './adminUnit.routes'
import { articleRoutes } from './article.routes'
import { authRoutes } from './auth.routes'
import { layerRoutes } from './layer.routes'
import { mapConfigRoutes } from './mapConfig.routes'
import { rasterTileRoutes } from './rasterTile.routes'
import { reportRoutes } from './report.routes'
import { storageRoutes } from './storage.routes'
import { summaryRoutes } from './summary.routes'
import { systemRoutes } from './system.routes'
import { tileRoutes } from './tile.routes'

/**
 * Seluruh endpoint API, dipasang di bawah prefix /api/v1 oleh src/index.ts.
 * Resource baru: buat <nama>.routes.ts lalu daftarkan di sini.
 */
export const apiRoutes = new Hono()

apiRoutes.route('/', systemRoutes) // /health, /openapi.json, /docs
apiRoutes.route('/storage', storageRoutes)
apiRoutes.route('/auth', authRoutes)
apiRoutes.route('/map-config', mapConfigRoutes)
apiRoutes.route('/layers', layerRoutes)
apiRoutes.route('/tiles', tileRoutes)
apiRoutes.route('/raster-tiles', rasterTileRoutes)
apiRoutes.route('/reports', reportRoutes)
apiRoutes.route('/summaries', summaryRoutes)
apiRoutes.route('/admin-units', adminUnitRoutes)
apiRoutes.route('/articles', articleRoutes)
