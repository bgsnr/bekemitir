import type { RlsContext } from '../../entities/auth'
import { withPgRls } from '../../infrastructure/database/client'
import { putObject } from '../../infrastructure/storage/objectStorage'
import {
  deleteArticleAdmin,
  findAllArticlesAdmin,
  insertArticleAdmin,
  registerArticleCoverMedia,
  updateArticleAdmin,
  type AdminArticleDetail,
} from '../../repositories/article.repository'
import { detectMimeAndExt } from '../../utils/uploadGuard'

const MAX_COVER_BYTES = 10 * 1024 * 1024

export async function listArticlesForAdmin(rls: RlsContext): Promise<AdminArticleDetail[]> {
  return withPgRls(rls, (tx) => findAllArticlesAdmin(tx))
}

export async function createArticleForAdmin(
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
  rls: RlsContext
): Promise<AdminArticleDetail> {
  return withPgRls(rls, (tx) => insertArticleAdmin(tx, input, rls.userId!))
}

export async function updateArticleForAdmin(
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
  },
  rls: RlsContext
): Promise<AdminArticleDetail | null> {
  return withPgRls(rls, (tx) => updateArticleAdmin(tx, id, patch))
}

export async function deleteArticleForAdmin(id: string, rls: RlsContext): Promise<boolean> {
  return withPgRls(rls, (tx) => deleteArticleAdmin(tx, id))
}

export async function uploadArticleCoverForAdmin(
  readBytes: () => Promise<Uint8Array>,
  rls: RlsContext
): Promise<
  | { status: 'invalid_size' }
  | { status: 'invalid_magic_bytes' }
  | { status: 'ok'; coverKey: string; uploadedBytes: number }
> {
  const bytes = await readBytes()
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_COVER_BYTES) {
    return { status: 'invalid_size' }
  }
  const detected = detectMimeAndExt(bytes)
  if (!detected) return { status: 'invalid_magic_bytes' }

  const coverKey = `photos/articles/${crypto.randomUUID()}.${detected.ext}`
  await putObject(coverKey, new Uint8Array(bytes))
  await withPgRls(rls, (tx) =>
    registerArticleCoverMedia(tx, {
      key: coverKey,
      mime: detected.mime,
      sizeBytes: bytes.byteLength,
      uploadedBy: rls.userId!,
    })
  )
  return { status: 'ok', coverKey, uploadedBytes: bytes.byteLength }
}
