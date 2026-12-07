/** OpenAPI paths — Laporan kekeringan warga (app) & verifikasi admin (web) */
const pageParams = [
  { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 100, default: 25 } },
  { name: 'cursor', in: 'query', schema: { type: 'string' }, description: 'meta.nextCursor halaman sebelumnya' },
]

const listResponse = (schemaRef: string, description: string) => ({
  description,
  content: {
    'application/json': {
      schema: {
        type: 'object',
        properties: {
          success: { type: 'boolean', const: true },
          data: { type: 'object', properties: { items: { type: 'array', items: { $ref: schemaRef } } } },
          meta: { $ref: '#/components/schemas/PaginationMeta' },
        },
      },
    },
  },
})

export const reportPaths = {
  '/api/v1/reports': {
    get: {
      tags: ['Reports'],
      summary: 'Daftar laporan warga TERVERIFIKASI (publik, lokasi dikaburkan ±50 m)',
      parameters: [
        ...pageParams,
        { name: 'severity', in: 'query', schema: { type: 'string', enum: ['normal', 'waspada', 'siaga', 'awas'] } },
        { name: 'bbox', in: 'query', schema: { type: 'string', example: '110.28,-7.24,110.32,-7.20' } },
      ],
      responses: { '200': listResponse('#/components/schemas/PublicReport', 'Laporan publik') },
    },
  },
  '/api/v1/reports/mine': {
    get: {
      tags: ['Reports'],
      summary: 'Laporan Saya — semua laporan milik warga yang login beserta status & catatan admin',
      security: [{ bearerAuth: [] }],
      parameters: pageParams,
      responses: {
        '200': listResponse('#/components/schemas/ReportDetail', 'Laporan milik pelapor'),
        '401': { description: 'Belum login' },
      },
    },
  },
  '/api/v1/reports/queue': {
    get: {
      tags: ['Reports'],
      summary: 'Antrean verifikasi laporan (Khusus Admin)',
      description: 'Filter (FR-REP-04): status, keparahan, dusun (adminUnitId dari GET /admin-units), periode kejadian (from/to).',
      security: [{ bearerAuth: [] }, { cookieAuth: [] }],
      parameters: [
        ...pageParams,
        { name: 'severity', in: 'query', schema: { type: 'string', enum: ['normal', 'waspada', 'siaga', 'awas'] } },
        { name: 'adminUnitId', in: 'query', schema: { type: 'string', format: 'uuid' } },
        { name: 'from', in: 'query', schema: { type: 'string', format: 'date-time' }, description: 'observedAt ≥ from' },
        { name: 'to', in: 'query', schema: { type: 'string', format: 'date-time' }, description: 'observedAt ≤ to' },
        {
          name: 'status',
          in: 'query',
          schema: {
            type: 'string',
            enum: ['terkirim', 'diverifikasi', 'ditindaklanjuti', 'selesai', 'ditolak', 'semua'],
            default: 'terkirim',
          },
        },
      ],
      responses: {
        '200': listResponse('#/components/schemas/ReportDetail', 'Laporan beserta pelapornya'),
        '403': { description: 'Bukan admin' },
      },
    },
  },
  '/api/v1/reports/sync': {
    post: {
      tags: ['Reports'],
      summary: 'Kirim batch laporan dari antrean offline app warga (idempoten via clientId)',
      description:
        'Tiap item divalidasi terpisah; item rusak masuk `rejected` tanpa menggagalkan item lain. Laporan baru berstatus `terkirim` dan belum tampil publik sampai diverifikasi admin. Kirim ulang clientId yang sama memperbarui laporan selama masih `terkirim`.',
      security: [{ bearerAuth: [] }],
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: {
              type: 'object',
              required: ['items'],
              properties: {
                items: {
                  type: 'array',
                  minItems: 1,
                  maxItems: 50,
                  items: {
                    type: 'object',
                    required: ['clientId', 'jenisKondisi', 'severity', 'observedAt', 'lng', 'lat'],
                    properties: {
                      clientId: { type: 'string', format: 'uuid' },
                      jenisKondisi: { $ref: '#/components/schemas/PublicReport/properties/jenisKondisi' },
                      severity: { type: 'string', enum: ['normal', 'waspada', 'siaga', 'awas'] },
                      keterangan: { type: 'string', maxLength: 2000 },
                      kkTerdampak: { type: 'integer', minimum: 0 },
                      observedAt: { type: 'string', format: 'date-time' },
                      lng: { type: 'number', minimum: -180, maximum: 180 },
                      lat: { type: 'number', minimum: -90, maximum: 90 },
                      photoKeys: {
                        type: 'array',
                        maxItems: 3,
                        items: { type: 'string' },
                        description: 'Key dari /reports/photo-presign yang sudah diunggah',
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
      responses: {
        '200': { description: 'data: { syncedCount, items: ReportDetail[], rejected[] }' },
        '400': { description: 'ALL_SYNC_ITEMS_INVALID' },
        '401': { description: 'Belum login' },
      },
    },
  },
  '/api/v1/reports/{id}/status': {
    patch: {
      tags: ['Reports'],
      summary: 'Verifikasi / tolak / tindak lanjuti laporan (Khusus Admin)',
      description:
        'Alur: terkirim → diverifikasi | ditolak; diverifikasi → ditindaklanjuti | ditolak; ditindaklanjuti → selesai. Menolak wajib menyertakan catatan. Setiap perubahan tercatat di status_history.',
      security: [{ bearerAuth: [] }, { cookieAuth: [] }],
      parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: {
              type: 'object',
              minProperties: 1,
              properties: {
                status: { type: 'string', enum: ['diverifikasi', 'ditindaklanjuti', 'selesai', 'ditolak'] },
                severity: { type: 'string', enum: ['normal', 'waspada', 'siaga', 'awas'] },
                catatan: { type: 'string', maxLength: 1000 },
              },
            },
          },
        },
      },
      responses: {
        '200': { description: 'data.report = ReportDetail terbaru' },
        '404': { description: 'REPORT_NOT_FOUND' },
        '409': { description: 'INVALID_STATUS_TRANSITION' },
      },
    },
  },
  '/api/v1/reports/photo-presign': {
    post: {
      tags: ['Reports'],
      summary: 'Siapkan key & uploadUrl foto laporan (langkah 1; lalu PUT file ke uploadUrl)',
      security: [{ bearerAuth: [] }],
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: {
              type: 'object',
              required: ['contentType', 'sizeBytes'],
              properties: {
                contentType: { type: 'string', enum: ['image/jpeg', 'image/png', 'image/webp'] },
                sizeBytes: { type: 'integer', minimum: 100, maximum: 10485760 },
              },
            },
          },
        },
      },
      responses: {
        '200': { description: 'data.key (kirim di photoKeys saat sync), data.uploadUrl' },
      },
    },
  },
  '/api/v1/reports/photo-upload': {
    put: {
      tags: ['Reports'],
      summary: 'Unggah foto (body biner JPEG/PNG/WebP, maks 10 MB) ke storage lewat backend (langkah 2)',
      description:
        'Foto yang belum ditautkan ke laporan hanya bisa dibuka pengunggah & admin; setelah laporannya diverifikasi, foto ikut publik.',
      security: [{ bearerAuth: [] }],
      parameters: [{ name: 'key', in: 'query', required: true, schema: { type: 'string' } }],
      requestBody: {
        required: true,
        content: { 'image/jpeg': {}, 'image/png': {}, 'image/webp': {} },
      },
      responses: {
        '200': { description: 'Foto tersimpan' },
        '400': { description: 'Key bukan milik pengguna, ukuran, atau magic bytes tidak valid' },
        '413': { description: 'Lebih dari 10 MB' },
      },
    },
  },
  '/api/v1/reports/public': {
    post: {
      tags: ['Reports'],
      summary: 'Kirim laporan kekeringan langsung dari WebGIS publik tanpa wajib login aplikasi Android',
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: {
              type: 'object',
              required: ['jenisKondisi', 'severity', 'keterangan', 'lng', 'lat'],
              properties: {
                jenisKondisi: { type: 'string' },
                severity: { type: 'string', enum: ['normal', 'waspada', 'siaga', 'awas'] },
                keterangan: { type: 'string', minLength: 5, maxLength: 2000 },
                kkTerdampak: { type: 'integer', minimum: 0 },
                lng: { type: 'number' },
                lat: { type: 'number' },
                pelaporNama: { type: 'string', maxLength: 80 },
                pelaporKontak: { type: 'string', maxLength: 24 },
                photoKey: { type: 'string' },
              },
            },
          },
        },
      },
      responses: {
        '201': { description: 'Laporan masuk antrean verifikasi admin' },
        '400': { description: 'VALIDATION_ERROR' },
        '429': { description: 'RATE_LIMIT_EXCEEDED' },
      },
    },
  },
  '/api/v1/reports/public-photo-upload': {
    put: {
      tags: ['Reports'],
      summary: 'Unggah foto bukti laporan WebGIS publik (JPEG/PNG/WebP maks 10 MB, tertutup sampai diverifikasi)',
      requestBody: {
        required: true,
        content: { 'image/jpeg': {}, 'image/png': {}, 'image/webp': {} },
      },
      responses: {
        '200': { description: 'data.photoKey untuk disertakan pada POST /reports/public' },
        '400': { description: 'Ukuran atau magic bytes gambar tidak valid' },
        '413': { description: 'Lebih dari 10 MB' },
      },
    },
  },
  '/api/v1/admin-units': {
    get: {
      tags: ['Reports'],
      summary: 'Daftar wilayah (desa/dusun/RW/RT) untuk filter laporan & dashboard (publik)',
      parameters: [
        { name: 'level', in: 'query', schema: { type: 'string', enum: ['desa', 'dusun', 'rw', 'rt', 'grid'] } },
      ],
      responses: {
        '200': { description: 'data.items: { id, kode, nama, level, parentId }[] urut kode' },
      },
    },
  },
}
