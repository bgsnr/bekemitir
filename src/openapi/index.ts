/**
 * Spesifikasi lengkap OpenAPI 3.1.0 untuk Backend GIS Desa Kemitir (bekemitir).
 * Disajikan secara O(1) melalui GET /api/v1/openapi.json dan UI interaktif di GET /api/v1/docs.
 * Tambah endpoint baru: buat/ubah file di ./paths lalu daftarkan di sini.
 */
import { components } from './components'
import { specInfo } from './info'
import { systemPaths } from './paths/system.paths'
import { authPaths } from './paths/auth.paths'
import { layerPaths } from './paths/layer.paths'
import { tilePaths } from './paths/tile.paths'
import { mapConfigPaths } from './paths/mapConfig.paths'
import { rasterTilePaths } from './paths/rasterTile.paths'
import { reportPaths } from './paths/report.paths'
import { summaryPaths } from './paths/summary.paths'
import { articlePaths } from './paths/article.paths'

export const openApiSpec = Object.freeze({
  ...specInfo,
  components,
  paths: {
    ...systemPaths,
    ...authPaths,
    ...layerPaths,
    ...tilePaths,
    ...reportPaths,
    ...mapConfigPaths,
    ...rasterTilePaths,
    ...summaryPaths,
    ...articlePaths,
  },
})

// Pre-serialize satu kali saat startup agar respons GET /api/v1/openapi.json berjalan O(1)
export const OPENAPI_JSON_STRING = JSON.stringify(openApiSpec, null, 2)

export const SCALAR_DOCS_HTML = `<!doctype html>
<html lang="id">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>bekemitir — OpenAPI Documentation</title>
    <style>body { margin: 0; padding: 0; }</style>
  </head>
  <body>
    <script id="api-reference" data-url="/api/v1/openapi.json"></script>
    <script src="https://cdn.jsdelivr.net/npm/@scalar/api-reference"></script>
  </body>
</html>`
