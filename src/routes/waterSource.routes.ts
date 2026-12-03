import { Hono } from 'hono'
import * as waterSourceController from '../controllers/waterSource.controller'
import { requireRole } from '../middlewares/auth'

export const waterSourceRoutes = new Hono()

waterSourceRoutes.get('/', ...waterSourceController.getWaterSources)
waterSourceRoutes.post('/', requireRole('admin'), ...waterSourceController.postWaterSource)
waterSourceRoutes.patch('/:id', requireRole('admin'), ...waterSourceController.patchWaterSource)
waterSourceRoutes.delete('/:id', requireRole('admin'), ...waterSourceController.removeWaterSource)
