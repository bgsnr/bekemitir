import { ANON_RLS_CONTEXT } from '../../entities/auth'
import type { ArticleDetail } from '../../entities/article'
import { withPgRls } from '../../infrastructure/database/client'
import { findPublishedArticleBySlug } from '../../repositories/article.repository'

/** Isi lengkap satu artikel terbit (publik); draf tidak terlihat → null. */
export async function getArticle(slug: string): Promise<ArticleDetail | null> {
  return withPgRls(ANON_RLS_CONTEXT, (tx) => findPublishedArticleBySlug(tx, slug))
}
