import { Hono } from 'hono'
import * as articleController from '../controllers/article.controller'
import { requireRole } from '../middlewares/auth'

export const articleRoutes = new Hono()

articleRoutes.get('/', ...articleController.getArticles)
articleRoutes.get('/admin/all', requireRole('admin'), ...articleController.getAdminArticles)
articleRoutes.put('/cover-upload', requireRole('admin'), ...articleController.putAdminArticleCover)
articleRoutes.post('/', requireRole('admin'), ...articleController.postAdminArticle)
articleRoutes.patch('/:id', requireRole('admin'), ...articleController.patchAdminArticle)
articleRoutes.delete('/:id', requireRole('admin'), ...articleController.removeAdminArticle)
articleRoutes.get('/:slug', ...articleController.getArticleBySlug)
