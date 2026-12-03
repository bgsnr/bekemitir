import { zValidator } from '@hono/zod-validator'
import { createFactory } from 'hono/factory'
import { z } from 'zod'
import { ARTICLE_SLUG_REGEX } from '../entities/article'
import { getRlsFromContext } from '../middlewares/auth'
import { getArticle } from '../usecases/article/getArticle'
import { listArticles } from '../usecases/article/listArticles'
import {
  createArticleForAdmin,
  deleteArticleForAdmin,
  listArticlesForAdmin,
  updateArticleForAdmin,
  uploadArticleCoverForAdmin,
} from '../usecases/article/manageArticles'
import { fail, ok } from '../utils/response'
import { patchArticleSchema, upsertArticleSchema } from '../validators/article.validator'
import { UUID_REGEX } from '../validators/common.validator'
import { zodErrorHook } from '../validators/zodErrorHook'

const factory = createFactory()

const listQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
  kategori: z.string().trim().min(1).max(40).optional(),
})

export const getArticles = factory.createHandlers(
  zValidator('query', listQuerySchema, zodErrorHook),
  async (c) => {
    const { limit, kategori } = c.req.valid('query')
    return ok(c, { items: await listArticles({ limit, kategori: kategori ?? null }) })
  }
)

export const getArticleBySlug = factory.createHandlers(
  zValidator('param', z.object({ slug: z.string().regex(ARTICLE_SLUG_REGEX) }), zodErrorHook),
  async (c) => {
    const article = await getArticle(c.req.valid('param').slug)
    if (!article) return fail(c, 'ARTICLE_NOT_FOUND', 'Artikel tidak ditemukan.', 404)
    return ok(c, { article })
  }
)

export const getAdminArticles = factory.createHandlers(async (c) => {
  return ok(c, { items: await listArticlesForAdmin(getRlsFromContext(c)) })
})

export const postAdminArticle = factory.createHandlers(
  zValidator('json', upsertArticleSchema, zodErrorHook),
  async (c) => {
    try {
      const article = await createArticleForAdmin(c.req.valid('json'), getRlsFromContext(c))
      return ok(c, { article }, undefined, 201)
    } catch (err) {
      const msg = err instanceof Error ? err.message : ''
      if (msg.includes('unique') || msg.includes('duplicate')) {
        return fail(c, 'DUPLICATE_ARTICLE_SLUG', 'Slug artikel sudah dipakai.', 409)
      }
      throw err
    }
  }
)

export const patchAdminArticle = factory.createHandlers(
  zValidator('json', patchArticleSchema, zodErrorHook),
  async (c) => {
    const id = c.req.param('id') ?? ''
    if (!UUID_REGEX.test(id)) {
      return fail(c, 'VALIDATION_ERROR', 'Parameter id harus berformat UUID yang valid.', 400)
    }
    try {
      const article = await updateArticleForAdmin(id, c.req.valid('json'), getRlsFromContext(c))
      if (!article) return fail(c, 'ARTICLE_NOT_FOUND', 'Artikel tidak ditemukan.', 404)
      return ok(c, { article })
    } catch (err) {
      const msg = err instanceof Error ? err.message : ''
      if (msg.includes('unique') || msg.includes('duplicate')) {
        return fail(c, 'DUPLICATE_ARTICLE_SLUG', 'Slug artikel sudah dipakai.', 409)
      }
      throw err
    }
  }
)

export const removeAdminArticle = factory.createHandlers(async (c) => {
  const id = c.req.param('id') ?? ''
  if (!UUID_REGEX.test(id)) {
    return fail(c, 'VALIDATION_ERROR', 'Parameter id harus berformat UUID yang valid.', 400)
  }
  const deleted = await deleteArticleForAdmin(id, getRlsFromContext(c))
  if (!deleted) return fail(c, 'ARTICLE_NOT_FOUND', 'Artikel tidak ditemukan.', 404)
  return ok(c, { deleted: true })
})

export const putAdminArticleCover = factory.createHandlers(async (c) => {
  const result = await uploadArticleCoverForAdmin(
    async () => new Uint8Array(await c.req.arrayBuffer()),
    getRlsFromContext(c)
  )
  if (result.status === 'invalid_size') {
    return fail(c, 'INVALID_IMAGE_SIZE', 'Ukuran sampul artikel maksimal 10 MB.', 400)
  }
  if (result.status === 'invalid_magic_bytes') {
    return fail(c, 'INVALID_IMAGE_MAGIC_BYTES', 'Sampul wajib berformat JPEG, PNG, atau WebP asli.', 400)
  }
  return ok(c, { coverKey: result.coverKey, uploadedBytes: result.uploadedBytes })
})
