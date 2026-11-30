import { createFactory } from 'hono/factory'
import { OPENAPI_JSON_STRING, SCALAR_DOCS_HTML } from '../openapi'
import { ok } from '../utils/response'

const factory = createFactory()

/** GET /health */
export const health = factory.createHandlers((c) =>
  ok(c, {
    service: 'bekemitir',
    status: 'healthy',
    dbProvider: 'postgres',
    timestamp: new Date().toISOString(),
  })
)

/** GET /openapi.json — spesifikasi OpenAPI 3.1 (pre-serialized, O(1)) */
export const openApiJson = factory.createHandlers((c) =>
  c.body(OPENAPI_JSON_STRING, 200, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'public, max-age=3600',
  })
)

/** GET /docs — UI dokumentasi interaktif (Scalar) */
export const docs = factory.createHandlers((c) =>
  c.html(SCALAR_DOCS_HTML, 200, {
    'Cache-Control': 'public, max-age=3600',
  })
)
