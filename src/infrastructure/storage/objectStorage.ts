import { AwsClient } from 'aws4fetch'
import { mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { config } from '../../config/env'

/**
 * Penyimpanan objek (foto laporan, arsip .pmtiles) dengan dua backend:
 * - S3-compatible (RustFS self-hosted; juga R2/AWS S3) bila S3_ENDPOINT + kredensial diisi;
 * - folder LOCAL_UPLOAD_DIR bila tidak (dev tanpa RustFS & bun test).
 * Hanya backend yang mengakses storage; klien membaca lewat GET /api/v1/storage/* dan
 * /api/v1/raster-tiles, mengunggah foto lewat PUT /api/v1/reports/photo-upload.
 */

/** Rentang byte inklusif seperti header HTTP Range; end kosong = sampai akhir file. */
export interface ByteRange {
  start: number
  end?: number
}

export interface StoredObject {
  body: Blob | ReadableStream<Uint8Array>
  totalSize: number
  /** Rentang yang benar-benar dikirim; null = seluruh objek. */
  range: { start: number; end: number } | null
}

let s3ClientSingleton: AwsClient | null = null

function s3(): AwsClient {
  if (!s3ClientSingleton) {
    s3ClientSingleton = new AwsClient({
      accessKeyId: config.S3_ACCESS_KEY_ID!,
      secretAccessKey: config.S3_SECRET_ACCESS_KEY!,
      service: 's3',
      region: config.S3_REGION,
    })
  }
  return s3ClientSingleton
}

/** URL path-style: <endpoint>/<bucket>/<key> (default RustFS, juga didukung R2). */
function s3Url(key?: string): string {
  const base = `${config.S3_ENDPOINT!.replace(/\/$/, '')}/${config.S3_BUCKET}`
  if (!key) return base
  return `${base}/${key.replace(/^\/+/, '').split('/').map(encodeURIComponent).join('/')}`
}

export function getLocalStoragePath(objectKey: string): string {
  // Sanitasi agar objectKey tidak pernah keluar dari LOCAL_UPLOAD_DIR
  const safeKey = objectKey.replace(/\.\./g, '').replace(/^[/\\]+/, '')
  return resolve(config.LOCAL_UPLOAD_DIR, safeKey)
}

export function contentTypeForKey(key: string): string {
  const lower = key.toLowerCase()
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg'
  if (lower.endsWith('.png')) return 'image/png'
  if (lower.endsWith('.webp')) return 'image/webp'
  if (lower.endsWith('.pmtiles')) return 'application/vnd.pmtiles'
  return 'application/octet-stream'
}

/** Membuat bucket bila belum ada (S3) / folder upload (lokal). Aman dipanggil berulang. */
export async function ensureBucket(): Promise<void> {
  if (!config.isS3Configured) {
    mkdirSync(resolve(config.LOCAL_UPLOAD_DIR), { recursive: true })
    return
  }
  const head = await s3().fetch(s3Url(), { method: 'HEAD' })
  if (head.ok) return
  if (head.status !== 404) {
    throw new Error(`Gagal memeriksa bucket "${config.S3_BUCKET}" (HTTP ${head.status}).`)
  }
  const created = await s3().fetch(s3Url(), { method: 'PUT' })
  if (!created.ok) {
    throw new Error(`Gagal membuat bucket "${config.S3_BUCKET}" (HTTP ${created.status}).`)
  }
}

export async function putObject(key: string, data: Uint8Array<ArrayBuffer> | Blob): Promise<void> {
  if (!config.isS3Configured) {
    const destPath = getLocalStoragePath(key)
    mkdirSync(dirname(destPath), { recursive: true })
    await Bun.write(destPath, data)
    return
  }
  const res = await s3().fetch(s3Url(key), {
    method: 'PUT',
    headers: {
      'Content-Type': contentTypeForKey(key),
      // Payload tidak di-hash agar file besar (.pmtiles) bisa di-stream tanpa dibaca dua kali
      'X-Amz-Content-Sha256': 'UNSIGNED-PAYLOAD',
    },
    body: data,
  })
  if (!res.ok) {
    throw new Error(`Gagal menyimpan objek "${key}" (HTTP ${res.status}).`)
  }
}

export async function objectExists(key: string): Promise<boolean> {
  if (!config.isS3Configured) {
    return Bun.file(getLocalStoragePath(key)).exists()
  }
  const res = await s3().fetch(s3Url(key), { method: 'HEAD' })
  return res.ok
}

/**
 * Membaca objek (atau sebagian bila range diberikan). Range yang tidak valid / di luar ukuran
 * file diabaikan dan seluruh objek dikirim. Mengembalikan null bila objek tidak ada.
 */
export async function getObject(key: string, range?: ByteRange): Promise<StoredObject | null> {
  if (!config.isS3Configured) {
    const file = Bun.file(getLocalStoragePath(key))
    if (!(await file.exists())) return null
    const totalSize = file.size
    const end = Math.min(range?.end ?? totalSize - 1, totalSize - 1)
    if (!range || range.start > end) {
      return { body: file, totalSize, range: null }
    }
    return { body: file.slice(range.start, end + 1), totalSize, range: { start: range.start, end } }
  }

  const res = await s3().fetch(s3Url(key), {
    headers: range ? { Range: `bytes=${range.start}-${range.end ?? ''}` } : {},
  })
  if (res.status === 404) return null
  if (res.status === 416) return getObject(key)
  if (!res.ok || !res.body) {
    throw new Error(`Gagal membaca objek "${key}" (HTTP ${res.status}).`)
  }

  const contentRange = /bytes (\d+)-(\d+)\/(\d+)/.exec(res.headers.get('content-range') ?? '')
  if (res.status === 206 && contentRange) {
    return {
      body: res.body,
      totalSize: Number(contentRange[3]),
      range: { start: Number(contentRange[1]), end: Number(contentRange[2]) },
    }
  }
  return { body: res.body, totalSize: Number(res.headers.get('content-length') ?? 0), range: null }
}
