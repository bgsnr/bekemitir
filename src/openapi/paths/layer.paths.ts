/** OpenAPI paths — Katalog layer spasial */
export const layerPaths = {
  '/api/v1/layers': {
    get: {
      tags: ['Layers'],
      summary: 'Daftar seluruh layer spasial (Vector MVT & Raster PMTiles)',
      responses: {
        '200': {
          description: 'Katalog layer spasial',
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  success: { type: 'boolean', const: true },
                  data: {
                    type: 'object',
                    properties: {
                      items: {
                        type: 'array',
                        items: { $ref: '#/components/schemas/SpatialLayer' },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
  },
  '/api/v1/layers/{slug}': {
    get: {
      tags: ['Layers'],
      summary: 'Detail satu layer spasial berdasarkan slug',
      parameters: [
        {
          name: 'slug',
          in: 'path',
          required: true,
          schema: { type: 'string', example: 'batas-dusun-kemitir' },
        },
      ],
      responses: {
        '200': { description: 'Detail layer ditemukan' },
        '404': { description: 'Layer tidak ditemukan' },
      },
    },
  },
  '/api/v1/layers/{id}': {
    patch: {
      tags: ['Layers'],
      summary: 'Perbarui metadata atau konfigurasi style layer (Khusus Admin)',
      security: [{ bearerAuth: [] }, { cookieAuth: [] }],
      parameters: [
        { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
      ],
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: {
              type: 'object',
              properties: {
                name: { type: 'string' },
                description: { type: 'string' },
                styleConfig: { type: 'object', additionalProperties: true },
                isPublic: { type: 'boolean' },
              },
            },
          },
        },
      },
      responses: {
        '200': { description: 'Layer berhasil diperbarui & cache tile di-invalidation' },
        '400': { description: 'UUID atau payload tidak valid' },
        '403': { description: 'Bukan Admin' },
        '404': { description: 'Layer tidak ditemukan' },
      },
    },
    delete: {
      tags: ['Layers'],
      summary: 'Hapus layer spasial beserta fitur vektornya (Khusus Admin)',
      security: [{ bearerAuth: [] }, { cookieAuth: [] }],
      parameters: [
        { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
      ],
      responses: {
        '200': { description: 'Layer berhasil dihapus' },
        '400': { description: 'UUID tidak valid' },
        '403': { description: 'Bukan Admin' },
        '404': { description: 'Layer tidak ditemukan' },
      },
    },
  },
  '/api/v1/layers/import-geojson': {
    post: {
      tags: ['Layers'],
      summary:
        'Buat atau ganti layer vektor dari GeoJSON FeatureCollection (EPSG:4326 atau EPSG:32749), maks 10 MB (Khusus Admin)',
      description:
        'Diproses langsung tanpa antrean. Slug yang sudah ada diganti seluruh fiturnya. Mendukung reproyeksi otomatis bila properti crs menyertakan EPSG:32749 (UTM 49S); koordinat meter tanpa crs ditolak dengan INVALID_GEOMETRY.',
      security: [{ bearerAuth: [] }, { cookieAuth: [] }],
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: {
              type: 'object',
              required: ['slug', 'name', 'geojson'],
              properties: {
                slug: { type: 'string', pattern: '^[a-z0-9-]+$', example: 'ancaman-kekeringan' },
                name: { type: 'string', example: 'Peta Ancaman Kekeringan' },
                description: { type: 'string' },
                groupCode: { type: 'string', example: 'ancaman' },
                layerCode: { type: 'string', example: 'L-10' },
                displayOrder: { type: 'integer', example: 22 },
                defaultOpacity: { type: 'number', example: 0.62 },
                geojson: {
                  type: 'object',
                  required: ['type', 'features'],
                  properties: {
                    type: { type: 'string', const: 'FeatureCollection' },
                    crs: { type: 'object', additionalProperties: true },
                    features: { type: 'array', minItems: 1, maxItems: 50000 },
                  },
                },
              },
            },
          },
        },
      },
      responses: {
        '201': { description: 'Layer vektor tersimpan; data.layer berisi katalog layer' },
        '400': { description: 'VALIDATION_ERROR atau INVALID_GEOMETRY' },
        '403': { description: 'Hanya Admin' },
        '413': { description: 'File lebih dari 10 MB' },
      },
    },
  },
  '/api/v1/layers/register-pmtiles': {
    post: {
      tags: ['Layers'],
      summary: 'Daftarkan atau perbarui layer raster PMTiles Geodesi Opsi B (Khusus Admin)',
      security: [{ bearerAuth: [] }, { cookieAuth: [] }],
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: {
              type: 'object',
              required: ['slug', 'name', 'pmtilesKey'],
              properties: {
                slug: { type: 'string', example: 'orthofoto-rgb-kemitir' },
                name: { type: 'string', example: 'Orthofoto Drone Desa Kemitir (RGB)' },
                pmtilesKey: { type: 'string', example: 'pmtiles/orthofoto-rgb-kemitir.pmtiles' },
                groupCode: { type: 'string', example: 'peta_dasar' },
                layerCode: { type: 'string', example: 'L-06' },
                defaultOpacity: { type: 'number', example: 1.0 },
                minZoom: { type: 'integer', example: 12 },
                maxZoom: { type: 'integer', example: 18 },
                tileFormat: { type: 'string', enum: ['webp', 'png', 'jpg'] },
              },
            },
          },
        },
      },
      responses: {
        '201': { description: 'Layer raster PMTiles berhasil didaftarkan' },
        '400': { description: 'Validasi gagal / path traversal ditolak' },
        '403': { description: 'Hanya Admin' },
      },
    },
  },
}
