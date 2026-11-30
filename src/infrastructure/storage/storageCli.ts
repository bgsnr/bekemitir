import { basename } from 'node:path'
import { config } from '../../config/env'
import { ensureBucket, putObject } from './objectStorage'

/**
 * CLI storage untuk tim teknis:
 *   bun run storage:init                         → buat bucket RustFS (atau folder uploads/) bila belum ada
 *   bun run storage:put <file.pmtiles> [key]     → unggah file; key default pmtiles/<nama-file>
 * Setelah unggah .pmtiles, daftarkan layer-nya sekali via POST /api/v1/layers/register-pmtiles (/api/v1/docs).
 */
async function main(): Promise<void> {
  const [command, filePath, keyArg] = Bun.argv.slice(2)
  const target = config.isS3Configured
    ? `bucket "${config.S3_BUCKET}" di ${config.S3_ENDPOINT}`
    : `folder ${config.LOCAL_UPLOAD_DIR}`

  if (command === 'init') {
    await ensureBucket()
    console.log(`[STORAGE] Siap: ${target}`)
    return
  }

  if (command === 'put' && filePath) {
    const file = Bun.file(filePath)
    if (!(await file.exists())) {
      throw new Error(`File tidak ditemukan: ${filePath}`)
    }
    const key = keyArg ?? `pmtiles/${basename(filePath)}`
    if (key.includes('..') || (!key.startsWith('pmtiles/') && !key.startsWith('photos/'))) {
      throw new Error('Key harus diawali "pmtiles/" atau "photos/" tanpa "..".')
    }
    await ensureBucket()
    await putObject(key, file)
    console.log(`[STORAGE] ${filePath} (${(file.size / 1_048_576).toFixed(1)} MB) → ${key} di ${target}`)
    return
  }

  throw new Error('Pemakaian: bun run storage:init | bun run storage:put <file> [key]')
}

if (import.meta.main) {
  main()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('[STORAGE ERROR]', err instanceof Error ? err.message : err)
      process.exit(1)
    })
}
