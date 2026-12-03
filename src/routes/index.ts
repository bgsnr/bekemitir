import { Hono } from 'hono'
import { accessibilityRoutes } from './accessibility.routes'
import { adminUnitRoutes } from './adminUnit.routes'
import { articleRoutes } from './article.routes'
import { authRoutes } from './auth.routes'
import { layerRoutes } from './layer.routes'
import { mapConfigRoutes } from './mapConfig.routes'
import { participatoryRoutes } from './participatory.routes'
import { priorityRoutes } from './priority.routes'
import { rasterTileRoutes } from './rasterTile.routes'
import { reportRoutes } from './report.routes'
import { storageRoutes } from './storage.routes'
import { summaryRoutes } from './summary.routes'
import { systemRoutes } from './system.routes'
import { tileRoutes } from './tile.routes'
import { waterSourceRoutes } from './waterSource.routes'

export const apiRoutes = new Hono()

apiRoutes.route('/', systemRoutes)
apiRoutes.route('/storage', storageRoutes)
apiRoutes.route('/auth', authRoutes)
apiRoutes.route('/map-config', mapConfigRoutes)
apiRoutes.route('/layers', layerRoutes)
apiRoutes.route('/tiles', tileRoutes)
apiRoutes.route('/raster-tiles', rasterTileRoutes)
apiRoutes.route('/reports', reportRoutes)
apiRoutes.route('/water-sources', waterSourceRoutes)
apiRoutes.route('/participatory', participatoryRoutes)
apiRoutes.route('/priorities', priorityRoutes)
apiRoutes.route('/accessibility', accessibilityRoutes)
apiRoutes.route('/summaries', summaryRoutes)
apiRoutes.route('/admin-units', adminUnitRoutes)
apiRoutes.route('/articles', articleRoutes)
