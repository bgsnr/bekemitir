import type { SQL } from 'bun'
import type { ArticleDetail, ArticleSummary } from '../entities/article'

interface ArticleRow {
  id: string
  slug: string
  judul: string
  ringkasan: string
  kategori: string
  status?: 'draf' | 'terbit'
  cover_key: string | null
  pinned: boolean
  published_at: string | Date | null
  isi?: string
  updated_at?: string | Date
}

export interface AdminArticleDetail extends ArticleDetail {
  status: 'draf' | 'terbit'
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

export async function findAllArticlesAdmin(db: SQL): Promise<AdminArticleDetail[]> {
  const rows = (await db.unsafe(
    `SELECT id, slug, judul, ringkasan, kategori, status, cover_key, pinned, published_at, isi, updated_at
     FROM articles
     ORDER BY pinned DESC, updated_at DESC
     LIMIT 100`
  )) as ArticleRow[]
  return rows.map((row) => ({
    ...mapSummary(row),
    status: row.status ?? 'terbit',
    isi: row.isi ?? '',
    updatedAt: iso(row.updated_at ?? new Date(0)),
  }))
}

export async function insertArticleAdmin(
  db: SQL,
  input: {
    slug: string
    judul: string
    ringkasan: string
    isi: string
    kategori: string
    coverKey?: string | null
    status: 'draf' | 'terbit'
    pinned: boolean
  },
  createdBy: string
): Promise<AdminArticleDetail> {
  const rows = (await db.unsafe(
    `INSERT INTO articles (slug, judul, ringkasan, isi, kategori, cover_key, status, pinned, published_at, created_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, CASE WHEN $7 = 'terbit' THEN NOW() ELSE NULL END, $9::uuid)
     RETURNING id, slug, judul, ringkasan, kategori, status, cover_key, pinned, published_at, isi, updated_at`,
    [
      input.slug,
      input.judul,
      input.ringkasan,
      input.isi,
      input.kategori,
      input.coverKey ?? null,
      input.status,
      input.pinned,
      createdBy,
    ]
  )) as ArticleRow[]
  const row = rows[0]!
  if (row.cover_key) {
    await db.unsafe(
      `UPDATE media SET article_id = $1::uuid
       WHERE storage_key = $2 AND (article_id IS NULL OR article_id = $1::uuid)`,
      [row.id, row.cover_key]
    )
  }
  return {
    ...mapSummary(row),
    status: row.status ?? 'terbit',
    isi: row.isi ?? '',
    updatedAt: iso(row.updated_at ?? new Date(0)),
  }
}

export async function updateArticleAdmin(
  db: SQL,
  id: string,
  patch: {
    slug?: string
    judul?: string
    ringkasan?: string
    isi?: string
    kategori?: string
    coverKey?: string | null
    status?: 'draf' | 'terbit'
    pinned?: boolean
  }
): Promise<AdminArticleDetail | null> {
  const rows = (await db.unsafe(
    `UPDATE articles SET
       slug = COALESCE($2, slug),
       judul = COALESCE($3, judul),
       ringkasan = COALESCE($4, ringkasan),
       isi = COALESCE($5, isi),
       kategori = COALESCE($6, kategori),
       cover_key = CASE WHEN $7::boolean THEN $8 ELSE cover_key END,
       status = COALESCE($9, status),
       pinned = COALESCE($10::boolean, pinned),
       published_at = CASE
         WHEN COALESCE($9, status) = 'terbit' THEN COALESCE(published_at, NOW())
         ELSE published_at
       END
     WHERE id = $1::uuid
     RETURNING id, slug, judul, ringkasan, kategori, status, cover_key, pinned, published_at, isi, updated_at`,
    [
      id,
      patch.slug ?? null,
      patch.judul ?? null,
      patch.ringkasan ?? null,
      patch.isi ?? null,
      patch.kategori ?? null,
      'coverKey' in patch,
      patch.coverKey ?? null,
      patch.status ?? null,
      patch.pinned ?? null,
    ]
  )) as ArticleRow[]
  const row = rows[0]
  if (!row) return null
  if (row.cover_key) {
    await db.unsafe(
      `UPDATE media SET article_id = $1::uuid
       WHERE storage_key = $2 AND (article_id IS NULL OR article_id = $1::uuid)`,
      [row.id, row.cover_key]
    )
  }
  return {
    ...mapSummary(row),
    status: row.status ?? 'terbit',
    isi: row.isi ?? '',
    updatedAt: iso(row.updated_at ?? new Date(0)),
  }
}

export async function deleteArticleAdmin(db: SQL, id: string): Promise<boolean> {
  const rows = (await db.unsafe(`DELETE FROM articles WHERE id = $1::uuid RETURNING id`, [id])) as {
    id: string
  }[]
  return rows.length > 0
}

export async function registerArticleCoverMedia(
  db: SQL,
  params: { key: string; mime: string; sizeBytes: number; uploadedBy: string }
): Promise<void> {
  await db.unsafe(
    `INSERT INTO media (storage_key, mime, size_bytes, uploaded_by, confirmed_at)
     VALUES ($1, $2, $3, $4::uuid, NOW())
     ON CONFLICT (storage_key) DO UPDATE SET size_bytes = EXCLUDED.size_bytes, confirmed_at = NOW()`,
    [params.key, params.mime, params.sizeBytes, params.uploadedBy]
  )
}
