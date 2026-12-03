import { Hono } from 'hono'
import * as participatoryController from '../controllers/participatory.controller'
import { requireRole } from '../middlewares/auth'

export const participatoryRoutes = new Hono()

participatoryRoutes.get('/categories', ...participatoryController.getCategories)
participatoryRoutes.get('/queue', requireRole('admin'), ...participatoryController.getQueue)
participatoryRoutes.get('/', ...participatoryController.getPublicParticipatory)
participatoryRoutes.post('/', requireRole('warga', 'admin'), ...participatoryController.postParticipatory)
participatoryRoutes.patch(
  '/:id/validate',
  requireRole('admin'),
  ...participatoryController.patchValidate
)
