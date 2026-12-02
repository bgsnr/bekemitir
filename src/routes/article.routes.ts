import { Hono } from 'hono'
import * as articleController from '../controllers/article.controller'

/** /api/v1/articles — artikel, edukasi & pengumuman desa (publik, hanya yang terbit) */
export const articleRoutes = new Hono()

articleRoutes.get('/', ...articleController.getArticles)
articleRoutes.get('/:slug', ...articleController.getArticleBySlug)
