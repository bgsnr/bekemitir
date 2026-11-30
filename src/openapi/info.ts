/** OpenAPI: versi, info, server, dan tag */
export const specInfo = {
  openapi: '3.1.0',
  info: {
    title: 'bekemitir — Drought Monitoring Web & Mobile GIS API',
    version: '1.0.0',
    description:
      'REST & Spatial Vector Tile (MVT) API untuk sistem pemantauan kekeringan Desa Kemitir (KKN). Warga melapor dari app (login Google), admin memverifikasi dari web (login kata sandi, cookie httpOnly), publik melihat laporan terverifikasi. Mendukung sinkronisasi laporan offline idempoten serta import layer vektor dari GeoJSON (EPSG:4326).',
  },
  servers: [
    {
      url: 'http://localhost:3000',
      description: 'Local Development Server (PostgreSQL + PostGIS)',
    },
  ],
  tags: [
    { name: 'System', description: 'Healthcheck & informasi status layanan' },
    {
      name: 'Auth',
      description:
        'Admin: email + kata sandi di web (cookie httpOnly). Warga: Google di app (Bearer + refresh token).',
    },
    {
      name: 'MapConfig',
      description:
        'Konfigurasi Peta 3D Server-Driven (Opsi A default Mapbox 3D Terrain -> upgrade Opsi B Drone PMTiles), grup layer, preset multi-layer overlay, & design tokens bersama',
    },
    {
      name: 'Layers',
      description: 'Katalog layer spasial dinamis (Vector MVT & Raster PMTiles)',
    },
    {
      name: 'Tiles',
      description:
        'Endpoint biner Mapbox Vector Tile (.mvt) dengan ETag 304 Not Modified & LRU Cache',
    },
    {
      name: 'Reports',
      description:
        'Laporan kekeringan warga: kirim dari app (offline sync), verifikasi admin, daftar publik terverifikasi, foto laporan',
    },
    {
      name: 'Summaries',
      description: 'Ringkasan statistik kekeringan instan dari Materialized View / indeks agregasi',
    },
  ],
}
