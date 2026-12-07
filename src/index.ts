import { Hono } from 'hono'
import { logger } from 'hono/logger'
import { config } from './config/env'
import { assertSafeApiDatabaseRole } from './infrastructure/database/client'
import { authenticateContext } from './middlewares/auth'
import { globalErrorHandler, globalNotFoundHandler } from './middlewares/errorHandler'
import { rateLimit } from './middlewares/rateLimit'
import { bodySizeLimit, securityAndCorsMiddleware } from './middlewares/security'
import { apiRoutes } from './routes'

const app = new Hono()

// 0. Request Logger bawaan Hono khusus /api/v1/* (tidak melog token/body atau ping nyasar di luar /api/v1)
if (config.NODE_ENV !== 'test') {
  app.use('/api/v1/*', logger())
}

// 1. Global Security Headers & O(1) CORS Allowlist
app.use('*', securityAndCorsMiddleware())

// 2. Tiered Rate Limiter (O(1) Bounded LRU)
// Pisahkan trafik tile/storage yang bursty (3.000 req/menit) dari endpoint JSON API (300 req/menit)
const tilesRateLimiter = rateLimit({
  keyPrefix: 'api_tiles',
  windowMs: 60_000,
  maxRequests: 3_000,
})
const jsonApiRateLimiter = rateLimit({
  keyPrefix: 'api_global',
  windowMs: 60_000,
  maxRequests: 300,
})

app.use('/api/v1/*', async (c, next) => {
  const path = c.req.path
  if (
    path.startsWith('/api/v1/tiles/') ||
    path.startsWith('/api/v1/raster-tiles/') ||
    path.startsWith('/api/v1/storage/')
  ) {
    return tilesRateLimiter(c, next)
  }
  return jsonApiRateLimiter(c, next)
})

// 3. Batasi ukuran body: 1 MB umum, 10 MB untuk import GeoJSON & unggah foto
const defaultBodyLimit = bodySizeLimit(1_048_576)
const uploadBodyLimit = bodySizeLimit(10 * 1_048_576)
app.use('/api/v1/*', async (c, next) => {
  if (
    c.req.path === '/api/v1/layers/import-geojson' ||
    c.req.path === '/api/v1/reports/photo-upload' ||
    c.req.path === '/api/v1/reports/public-photo-upload' ||
    c.req.path === '/api/v1/articles/cover-upload'
  ) {
    return uploadBodyLimit(c, next)
  }
  return defaultBodyLimit(c, next)
})

// 4. Ekstraksi konteks autentikasi O(1) (Cookie Web / Bearer Mobile)
app.use('/api/v1/*', authenticateContext())

// 5. Seluruh endpoint (lihat src/routes/index.ts)
app.route('/api/v1', apiRoutes)

// 6. Global Error & 404 Handlers
app.onError(globalErrorHandler)
app.notFound(globalNotFoundHandler)

// Saat dijalankan sebagai server (bukan diimpor tes): tolak akun DB yang melewati RLS di production
if (import.meta.main) {
  await assertSafeApiDatabaseRole()
}

export { app }
export default {
  port: config.PORT,
  fetch: app.fetch,
}
