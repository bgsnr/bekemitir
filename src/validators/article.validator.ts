import { z } from 'zod'
import { ARTICLE_SLUG_REGEX } from '../entities/article'

export const upsertArticleSchema = z.object({
  slug: z.string().trim().regex(ARTICLE_SLUG_REGEX),
  judul: z.string().trim().min(3).max(200),
  ringkasan: z.string().trim().max(500).default(''),
  isi: z.string().trim().min(5).max(50000),
  kategori: z.string().trim().min(2).max(40).default('umum'),
  coverKey: z
    .string()
    .trim()
    .regex(/^photos\/articles\/[a-z0-9._-]+\.(jpg|jpeg|png|webp)$/i)
    .nullable()
    .optional(),
  status: z.enum(['draf', 'terbit']).default('terbit'),
  pinned: z.boolean().default(false),
})

export const patchArticleSchema = upsertArticleSchema.partial()
