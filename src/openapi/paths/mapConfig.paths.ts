/** OpenAPI paths — Konfigurasi Peta 3D & preset overlay */
export const mapConfigPaths = {
  '/api/v1/map-config': {
    get: {
      tags: ['MapConfig'],
      summary:
        'Ambil konfigurasi Peta 3D (Opsi A/B), basemap, orthofoto, grup layer, preset multi-layer, dan design tokens bersama',
      responses: {
        '200': {
          description: 'Konfigurasi peta 3D & design system Kemitir Tangguh Bencana',
        },
      },
    },
    patch: {
      tags: ['MapConfig'],
      summary:
        'Perbarui konfigurasi Peta 3D / transisi live Opsi A -> Opsi B Drone PMTiles (Khusus Admin)',
      security: [{ bearerAuth: [] }, { cookieAuth: [] }],
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: {
              type: 'object',
              properties: {
                center: {
                  type: 'array',
                  items: { type: 'number' },
                  minItems: 2,
                  maxItems: 2,
                  example: [110.281, -7.225],
                },
                zoom: { type: 'number', minimum: 0, maximum: 22, example: 14 },
                pitch: { type: 'number', minimum: 0, maximum: 85, example: 45 },
                bearing: { type: 'number', minimum: -180, maximum: 360, example: 0 },
                terrainMode: {
                  type: 'string',
                  enum: ['external_dem', 'pmtiles_dtm', 'off'],
                  example: 'external_dem',
                },
                terrainUrl: {
                  type: 'string',
                  example: 'mapbox://mapbox.mapbox-terrain-dem-v1',
                },
                terrainEncoding: {
                  type: 'string',
                  enum: ['terrarium', 'mapbox'],
                  example: 'mapbox',
                },
                terrainExaggeration: { type: 'number', minimum: 0.5, maximum: 3.0, example: 1.4 },
                orthophotoPmtilesKey: {
                  type: ['string', 'null'],
                  example: 'pmtiles/orthofoto-kemitir-2026.pmtiles',
                },
                orthophotoOpacity: { type: 'number', minimum: 0, maximum: 1, example: 1.0 },
              },
            },
          },
        },
      },
      responses: {
        '200': { description: 'Konfigurasi peta 3D berhasil diperbarui' },
        '400': { description: 'Validasi Zod gagal' },
        '401': { description: 'Belum terautentikasi' },
        '403': { description: 'Khusus peran admin' },
      },
    },
  },
  '/api/v1/map-config/presets': {
    post: {
      tags: ['MapConfig'],
      summary: 'Tambah preset kombinasi multi-layer overlay baru (Khusus Admin)',
      security: [{ bearerAuth: [] }, { cookieAuth: [] }],
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: {
              type: 'object',
              required: ['slug', 'name', 'layersConfig'],
              properties: {
                slug: { type: 'string', example: 'evaluasi-kemarau-2026' },
                name: { type: 'string', example: 'Evaluasi Kemarau 2026' },
                description: { type: 'string' },
                layersConfig: {
                  type: 'array',
                  items: {
                    type: 'object',
                    required: ['layerSlug', 'opacity', 'order'],
                    properties: {
                      layerSlug: { type: 'string' },
                      opacity: { type: 'number', minimum: 0, maximum: 1 },
                      order: { type: 'integer', minimum: 0 },
                    },
                  },
                },
                isPublic: { type: 'boolean', default: true },
              },
            },
          },
        },
      },
      responses: {
        '201': { description: 'Preset multi-layer berhasil dibuat' },
        '409': { description: 'Slug preset sudah digunakan' },
      },
    },
  },
  '/api/v1/map-config/presets/{id}': {
    delete: {
      tags: ['MapConfig'],
      summary: 'Hapus preset multi-layer overlay berdasarkan UUID (Khusus Admin)',
      security: [{ bearerAuth: [] }, { cookieAuth: [] }],
      parameters: [
        { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
      ],
      responses: {
        '200': { description: 'Preset berhasil dihapus' },
        '404': { description: 'Preset tidak ditemukan' },
      },
    },
  },
}
