import { Hono } from 'hono'
import * as mapConfigController from '../controllers/mapConfig.controller'
import { requireRole } from '../middlewares/auth'

/** /api/v1/map-config — konfigurasi Peta 3D server-driven & preset overlay */
export const mapConfigRoutes = new Hono()

mapConfigRoutes.get('/', ...mapConfigController.getConfig)
mapConfigRoutes.patch('/', requireRole('admin'), ...mapConfigController.patchConfig)
mapConfigRoutes.post('/presets', requireRole('admin'), ...mapConfigController.postPreset)
mapConfigRoutes.delete('/presets/:id', requireRole('admin'), ...mapConfigController.deletePreset)
