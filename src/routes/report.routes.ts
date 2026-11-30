import { Hono } from 'hono'
import * as reportController from '../controllers/report.controller'
import { requireRole } from '../middlewares/auth'

/**
 * /api/v1/reports — laporan kondisi kekeringan dari warga.
 * Warga (app, login Google) mengirim; admin (web) memverifikasi; publik melihat yang terverifikasi.
 */
export const reportRoutes = new Hono()

reportRoutes.get('/', ...reportController.getPublicReports)
reportRoutes.get('/mine', requireRole('warga', 'admin'), ...reportController.getMyReports)
reportRoutes.get('/queue', requireRole('admin'), ...reportController.getReportQueue)
reportRoutes.post('/sync', requireRole('warga', 'admin'), ...reportController.postSync)
reportRoutes.patch('/:id/status', requireRole('admin'), ...reportController.patchStatus)
reportRoutes.post('/photo-presign', requireRole('warga', 'admin'), ...reportController.postPhotoPresign)
reportRoutes.put('/photo-upload', requireRole('warga', 'admin'), ...reportController.putPhoto)
