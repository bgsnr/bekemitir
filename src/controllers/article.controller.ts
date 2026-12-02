import { zValidator } from '@hono/zod-validator'
import { createFactory } from 'hono/factory'
import { z } from 'zod'
import { ARTICLE_SLUG_REGEX } from '../entities/article'
import { getArticle } from '../usecases/article/getArticle'
import { listArticles } from '../usecases/article/listArticles'
import { fail, ok } from '../utils/response'
import { zodErrorHook } from '../validators/zodErrorHook'

const factory = createFactory()

const listQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
  kategori: z.string().trim().min(1).max(40).optional(),
})

/** GET /articles?limit=&kategori= — headline artikel terbit, pengumuman disematkan di atas */
export const getArticles = factory.createHandlers(
  zValidator('query', listQuerySchema, zodErrorHook),
  async (c) => {
    const { limit, kategori } = c.req.valid('query')
    return ok(c, { items: await listArticles({ limit, kategori: kategori ?? null }) })
  }
)

/** GET /articles/:slug — isi lengkap satu artikel terbit */
export const getArticleBySlug = factory.createHandlers(
  zValidator('param', z.object({ slug: z.string().regex(ARTICLE_SLUG_REGEX) }), zodErrorHook),
  async (c) => {
    const article = await getArticle(c.req.valid('param').slug)
    if (!article) return fail(c, 'ARTICLE_NOT_FOUND', 'Artikel tidak ditemukan.', 404)
    return ok(c, { article })
  }
)
