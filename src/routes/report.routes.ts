import { Hono } from 'hono'
import * as reportController from '../controllers/report.controller'
import { requireRole } from '../middlewares/auth'
import { rateLimit } from '../middlewares/rateLimit'

const publicReportRateLimit = rateLimit({
  keyPrefix: 'public_report',
  windowMs: 60_000,
  maxRequests: 10,
})

/**
 * /api/v1/reports — laporan kondisi kekeringan dari warga.
 * Warga dapat mengirim dari aplikasi Android maupun langsung dari WebGIS; admin memverifikasi.
 */
export const reportRoutes = new Hono()

reportRoutes.get('/', ...reportController.getPublicReports)
reportRoutes.post('/public', publicReportRateLimit, ...reportController.postPublicWebReport)
reportRoutes.put('/public-photo-upload', publicReportRateLimit, ...reportController.putPublicWebPhoto)
reportRoutes.get('/mine', requireRole('warga', 'admin'), ...reportController.getMyReports)
reportRoutes.get('/queue', requireRole('admin'), ...reportController.getReportQueue)
reportRoutes.post('/sync', requireRole('warga', 'admin'), ...reportController.postSync)
reportRoutes.patch('/:id/status', requireRole('admin'), ...reportController.patchStatus)
reportRoutes.post('/photo-presign', requireRole('warga', 'admin'), ...reportController.postPhotoPresign)
reportRoutes.put('/photo-upload', requireRole('warga', 'admin'), ...reportController.putPhoto)
