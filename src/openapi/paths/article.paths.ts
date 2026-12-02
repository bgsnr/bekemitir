/** OpenAPI paths — Artikel, edukasi & pengumuman (FR-EDU) */
const articleSummaryProperties = {
  id: { type: 'string', format: 'uuid' },
  slug: { type: 'string', example: 'tips-hemat-air-musim-kemarau' },
  judul: { type: 'string', example: 'Tips Hemat Air di Musim Kemarau untuk Rumah Tangga' },
  ringkasan: { type: 'string' },
  kategori: { type: 'string', example: 'edukasi' },
  coverKey: {
    type: ['string', 'null'],
    example: 'photos/articles/tips-hemat-air-musim-kemarau.jpg',
    description: 'Buka lewat GET /api/v1/storage/<coverKey>',
  },
  pinned: { type: 'boolean', description: 'Pengumuman yang disematkan di atas Beranda' },
  publishedAt: { type: ['string', 'null'], format: 'date-time' },
}

const notFound = {
  description: 'Artikel tidak ada atau belum terbit (ARTICLE_NOT_FOUND)',
  content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorEnvelope' } } },
}

export const articlePaths = {
  '/api/v1/articles': {
    get: {
      tags: ['Articles'],
      summary: 'Headline artikel terbit (publik): pengumuman disematkan dulu, lalu terbaru',
      parameters: [
        { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 50, default: 20 } },
        { name: 'kategori', in: 'query', schema: { type: 'string', example: 'edukasi' } },
      ],
      responses: {
        '200': {
          description: 'Daftar artikel tanpa isi lengkap',
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  success: { type: 'boolean', const: true },
                  data: {
                    type: 'object',
                    properties: {
                      items: { type: 'array', items: { type: 'object', properties: articleSummaryProperties } },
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
  '/api/v1/articles/{slug}': {
    get: {
      tags: ['Articles'],
      summary: 'Isi lengkap satu artikel terbit (publik)',
      parameters: [
        { name: 'slug', in: 'path', required: true, schema: { type: 'string', pattern: '^[a-z0-9-]{2,120}$' } },
      ],
      responses: {
        '200': {
          description: 'Artikel lengkap; `isi` berformat Markdown sederhana (## subjudul, - poin, **tebal**)',
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  success: { type: 'boolean', const: true },
                  data: {
                    type: 'object',
                    properties: {
                      article: {
                        type: 'object',
                        properties: {
                          ...articleSummaryProperties,
                          isi: { type: 'string' },
                          updatedAt: { type: 'string', format: 'date-time' },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
        '400': { description: 'Slug tidak valid' },
        '404': notFound,
      },
    },
  },
}
