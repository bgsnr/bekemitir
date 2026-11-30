import { Hono } from 'hono'
import * as layerController from '../controllers/layer.controller'
import { requireRole } from '../middlewares/auth'
import { rateLimit } from '../middlewares/rateLimit'

/** /api/v1/layers — katalog layer spasial (vektor MVT & raster PMTiles) */
export const layerRoutes = new Hono()

const uploadRateLimiter = rateLimit({
  keyPrefix: 'layer_upload',
  windowMs: 60_000,
  maxRequests: 15,
})

layerRoutes.post(
  '/import-geojson',
  requireRole('admin'),
  uploadRateLimiter,
  ...layerController.postImportGeoJson
)
layerRoutes.post('/register-pmtiles', requireRole('admin'), ...layerController.postRegisterPmTiles)
layerRoutes.get('/', ...layerController.getLayers)
layerRoutes.get('/:slug', ...layerController.getLayer)
layerRoutes.patch('/:id', requireRole('admin'), ...layerController.patchLayer)
layerRoutes.delete('/:id', requireRole('admin'), ...layerController.removeLayer)
