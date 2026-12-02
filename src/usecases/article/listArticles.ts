import { ANON_RLS_CONTEXT } from '../../entities/auth'
import type { ArticleSummary } from '../../entities/article'
import { withPgRls } from '../../infrastructure/database/client'
import { findPublishedArticles } from '../../repositories/article.repository'

/**
 * Headline artikel/pengumuman terbit untuk Beranda app & web (publik, FR-EDU-01/04).
 * shortcut: tanpa paginasi cursor (artikel desa hanya puluhan), tambahkan bila arsip > ratusan.
 */
export async function listArticles(filter: { limit: number; kategori: string | null }): Promise<ArticleSummary[]> {
  return withPgRls(ANON_RLS_CONTEXT, (tx) => findPublishedArticles(tx, filter.limit, filter.kategori))
}
