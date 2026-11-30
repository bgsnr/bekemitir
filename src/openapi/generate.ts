import { resolve } from 'node:path'
import { OPENAPI_JSON_STRING } from './index'

/** `bun run openapi` — tulis ulang openapi.json di root repo dari sumber src/openapi/. */
if (import.meta.main) {
  const target = resolve(import.meta.dir, '../../openapi.json')
  await Bun.write(target, `${OPENAPI_JSON_STRING}\n`)
  console.log(`[OPENAPI] Ditulis ulang: ${target}`)
}
