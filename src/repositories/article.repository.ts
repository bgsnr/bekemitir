import type { SQL } from 'bun'
import type { ArticleDetail, ArticleSummary } from '../entities/article'

interface ArticleRow {
  id: string
  slug: string
  judul: string
  ringkasan: string
  kategori: string
  cover_key: string | null
  pinned: boolean
  published_at: string | Date | null
  isi?: string
  updated_at?: string | Date
}

const iso = (value: string | Date) => (value instanceof Date ? value.toISOString() : String(value))

function mapSummary(row: ArticleRow): ArticleSummary {
  return {
    id: row.id,
    slug: row.slug,
    judul: row.judul,
    ringkasan: row.ringkasan,
    kategori: row.kategori,
    coverKey: row.cover_key,
    pinned: row.pinned,
    publishedAt: row.published_at ? iso(row.published_at) : null,
  }
}

/** Artikel terbit: pengumuman disematkan dulu, lalu yang terbaru. */
export async function findPublishedArticles(
  db: SQL,
  limit: number,
  kategori: string | null
): Promise<ArticleSummary[]> {
  const rows = (await db.unsafe(
    `SELECT id, slug, judul, ringkasan, kategori, cover_key, pinned, published_at
     FROM articles
     WHERE status = 'terbit' AND ($2::text IS NULL OR kategori = $2)
     ORDER BY pinned DESC, published_at DESC
     LIMIT $1`,
    [limit, kategori]
  )) as ArticleRow[]
  return rows.map(mapSummary)
}

/** Satu artikel terbit; null bila tidak ada atau masih draf. */
export async function findPublishedArticleBySlug(db: SQL, slug: string): Promise<ArticleDetail | null> {
  const rows = (await db.unsafe(
    `SELECT id, slug, judul, ringkasan, kategori, cover_key, pinned, published_at, isi, updated_at
     FROM articles
     WHERE slug = $1 AND status = 'terbit'
     LIMIT 1`,
    [slug]
  )) as ArticleRow[]
  const row = rows[0]
  if (!row) return null
  return { ...mapSummary(row), isi: row.isi ?? '', updatedAt: iso(row.updated_at ?? new Date(0)) }
}
