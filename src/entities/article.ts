/** Slug artikel di URL (sama dengan CHECK di tabel articles). */
export const ARTICLE_SLUG_REGEX = /^[a-z0-9-]{2,120}$/

/** Kartu artikel untuk daftar/headline (tanpa isi lengkap). */
export interface ArticleSummary {
  id: string
  slug: string
  judul: string
  ringkasan: string
  kategori: string
  /** Key foto sampul di storage; klien membukanya lewat GET /api/v1/storage/<coverKey>. */
  coverKey: string | null
  /** Pengumuman yang disematkan di atas Beranda/Dashboard. */
  pinned: boolean
  publishedAt: string | null
}

/** Artikel lengkap untuk halaman baca. `isi` berformat Markdown sederhana. */
export interface ArticleDetail extends ArticleSummary {
  isi: string
  updatedAt: string
}
