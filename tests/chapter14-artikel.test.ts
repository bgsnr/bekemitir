import { beforeEach, describe, expect, test } from 'bun:test'
import { adminAuth } from './helpers/auth'
import { execTestSql, resetTestDatabase } from './helpers/db'
import { SEED_IDS, seedDatabase } from '../src/infrastructure/database/seed'
import { app } from '../src/index'

interface ArticleItem {
  slug: string
  judul: string
  kategori: string
  pinned: boolean
  coverKey: string | null
  isi?: string
}

async function insertArticle(a: {
  slug: string
  kategori?: string
  status: 'draf' | 'terbit'
  pinned?: boolean
  publishedAt: string | null
}) {
  await execTestSql(
    `INSERT INTO articles (slug, judul, ringkasan, isi, cover_key, kategori, status, pinned, published_at, created_by)
     VALUES ($1, $2, 'Ringkasan', '## Isi\n- poin', $3, $4, $5, $6, $7::timestamptz, $8::uuid)`,
    [
      a.slug,
      `Judul ${a.slug}`,
      `photos/articles/${a.slug}.jpg`,
      a.kategori ?? 'berita',
      a.status,
      a.pinned ?? false,
      a.publishedAt,
      SEED_IDS.adminUserId,
    ]
  )
}

const listArticles = async (query = '') => {
  const res = await app.request(`/api/v1/articles${query}`)
  return { status: res.status, items: res.ok ? ((await res.json()) as { data: { items: ArticleItem[] } }).data.items : [] }
}

describe('Chapter 14 — Artikel, edukasi & pengumuman (FR-EDU-01/04)', () => {
  beforeEach(async () => {
    await resetTestDatabase()
    await seedDatabase()
    await insertArticle({ slug: 'berita-lama', status: 'terbit', publishedAt: '2026-11-01T00:00:00Z' })
    await insertArticle({ slug: 'edukasi-baru', kategori: 'edukasi', status: 'terbit', publishedAt: '2026-11-20T00:00:00Z' })
    await insertArticle({
      slug: 'pengumuman-penting',
      kategori: 'pengumuman',
      status: 'terbit',
      pinned: true,
      publishedAt: '2026-10-01T00:00:00Z',
    })
    await insertArticle({ slug: 'rencana-rahasia', status: 'draf', publishedAt: null })
  })

  test('daftar publik hanya artikel terbit: disematkan dulu, lalu terbaru; tanpa isi lengkap', async () => {
    const { status, items } = await listArticles()
    expect(status).toBe(200)
    expect(items.map((a) => a.slug)).toEqual(['pengumuman-penting', 'edukasi-baru', 'berita-lama'])
    expect(items[0]).toMatchObject({ pinned: true, coverKey: 'photos/articles/pengumuman-penting.jpg' })
    expect(items[0].isi).toBeUndefined()
  })

  test('filter kategori & limit; parameter tidak valid ditolak', async () => {
    expect((await listArticles('?kategori=edukasi')).items.map((a) => a.slug)).toEqual(['edukasi-baru'])
    expect((await listArticles('?limit=1')).items).toHaveLength(1)
    expect((await listArticles('?limit=0')).status).toBe(400)
    expect((await listArticles('?limit=51')).status).toBe(400)
  })

  test('baca artikel lengkap; draf, slug tak dikenal → 404; slug rusak → 400', async () => {
    const res = await app.request('/api/v1/articles/edukasi-baru')
    expect(res.status).toBe(200)
    const { article } = ((await res.json()) as { data: { article: ArticleItem } }).data
    expect(article).toMatchObject({ slug: 'edukasi-baru', kategori: 'edukasi', isi: '## Isi\n- poin' })

    const draft = await app.request('/api/v1/articles/rencana-rahasia')
    expect(draft.status).toBe(404)
    expect(((await draft.json()) as { error: { code: string } }).error.code).toBe('ARTICLE_NOT_FOUND')
    expect((await app.request('/api/v1/articles/tidak-ada')).status).toBe(404)
    expect((await app.request('/api/v1/articles/Slug_Rusak!')).status).toBe(400)
  })

  test('admin dapat mengunggah sampul artikel berukuran > 1 MB (hingga 10 MB) tanpa ditolak 413', async () => {
    const bigJpeg = new Uint8Array(1_500_000)
    bigJpeg.set([0xff, 0xd8, 0xff, 0xe0])
    const res = await app.request('/api/v1/articles/cover-upload', {
      method: 'PUT',
      headers: { ...(await adminAuth()), 'Content-Type': 'image/jpeg' },
      body: bigJpeg,
    })
    expect(res.status).toBe(200)
    const json = (await res.json()) as { data: { coverKey: string; uploadedBytes: number } }
    expect(json.data.uploadedBytes).toBe(1_500_000)
    expect(json.data.coverKey).toStartWith('photos/articles/')
  })
})
