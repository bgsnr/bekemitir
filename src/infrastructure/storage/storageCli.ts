import { config } from '../../config/env'
import { ensureBucket } from './objectStorage'

/** CLI storage: `bun run storage:init` membuat bucket RustFS (atau folder uploads/) bila belum ada. */
async function main(): Promise<void> {
  const [command] = Bun.argv.slice(2)
  const target = config.isS3Configured
    ? `bucket "${config.S3_BUCKET}" di ${config.S3_ENDPOINT}`
    : `folder ${config.LOCAL_UPLOAD_DIR}`

  if (command === 'init') {
    await ensureBucket()
    console.log(`[STORAGE] Siap: ${target}`)
    return
  }

  throw new Error('Pemakaian: bun run storage:init')
}

if (import.meta.main) {
  main()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('[STORAGE ERROR]', err instanceof Error ? err.message : err)
      process.exit(1)
    })
}
