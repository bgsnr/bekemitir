/** OpenAPI components: securitySchemes & schemas bersama */
export const components = {
  securitySchemes: {
    bearerAuth: {
      type: 'http',
      scheme: 'bearer',
      bearerFormat: 'JWT',
      description: 'Access Token JWT (HS256) untuk aplikasi mobile (`appgiskemitir`).',
    },
    cookieAuth: {
      type: 'apiKey',
      in: 'cookie',
      name: 'kemitir_at',
      description: 'Cookie `httpOnly` Access Token untuk klien web (`webgiskemitir`).',
    },
  },
  schemas: {
    ErrorEnvelope: {
      type: 'object',
      required: ['success', 'error'],
      properties: {
        success: { type: 'boolean', const: false },
        error: {
          type: 'object',
          required: ['code', 'message'],
          properties: {
            code: { type: 'string', example: 'VALIDATION_ERROR' },
            message: { type: 'string', example: 'Input permintaan tidak valid.' },
            details: { type: 'array', items: { type: 'object' } },
          },
        },
      },
    },
    PaginationMeta: {
      type: 'object',
      required: ['limit'],
      properties: {
        limit: { type: 'integer', example: 25 },
        nextCursor: {
          type: ['string', 'null'],
          example: 'MjAyNi0xMC0xOFQxMDoxNTowMC4wMDBafDQ0NDQ0NDQ0LTQ0NDQtNDQ0NC04NDQ0LTQ0NDQ0NDQ0NDQwMg',
        },
      },
    },
    UserProfile: {
      type: 'object',
      required: ['id', 'username', 'email', 'phone', 'name', 'role', 'isActive', 'adminUnitId'],
      properties: {
        id: { type: 'string', format: 'uuid' },
        username: { type: ['string', 'null'], description: 'Login admin di web; null untuk warga', example: 'admin' },
        email: {
          type: ['string', 'null'],
          format: 'email',
          description: 'Email Google warga; boleh null untuk admin',
          example: 'warga@kemitir.id',
        },
        phone: { type: ['string', 'null'], description: 'Wajib untuk warga, format +628…', example: '+6281200000001' },
        name: { type: 'string', example: 'Warga Contoh Kemitir' },
        role: { type: 'string', enum: ['warga', 'admin'] },
        isActive: { type: 'boolean' },
        adminUnitId: {
          type: ['string', 'null'],
          format: 'uuid',
          description: 'Dusun domisili dari GET /admin-units?level=dusun (wajib untuk warga)',
        },
      },
    },
    SpatialLayer: {
      type: 'object',
      required: [
        'id',
        'slug',
        'name',
        'description',
        'geometryType',
        'tileUrlTemplate',
        'minZoom',
        'maxZoom',
        'bbox',
        'styleConfig',
        'isPublic',
        'featureCount',
        'updatedAt',
        'createdAt',
      ],
      properties: {
        id: { type: 'string', format: 'uuid' },
        slug: { type: 'string', example: 'batas-dusun-kemitir' },
        name: {
          type: 'string',
          example: 'Batas Administrasi & Kerawanan Dusun Kemitir',
        },
        description: { type: 'string' },
        geometryType: {
          type: 'string',
          enum: ['Point', 'LineString', 'Polygon', 'MultiPolygon', 'Geometry'],
        },
        tileUrlTemplate: {
          type: 'string',
          example: '/api/v1/tiles/batas-dusun-kemitir/{z}/{x}/{y}.mvt?v=1796972319991',
        },
        minZoom: { type: 'integer', minimum: 0, maximum: 22, example: 0 },
        maxZoom: { type: 'integer', minimum: 0, maximum: 22, example: 18 },
        bbox: {
          type: 'array',
          items: { type: 'number' },
          minItems: 4,
          maxItems: 4,
          example: [110.285, -7.235, 110.312, -7.208],
        },
        styleConfig: {
          type: 'object',
          additionalProperties: true,
          description:
            'Gaya tampilan untuk klien. outlineOnly (boolean): poligon digambar sebagai garis batas (tanpa isian kecuali fillColors); strokeColor, strokeWidth, strokeDasharray (array angka): gaya garis; labelProp: nama atribut fitur untuk label; fillColors (objek nilai labelProp -> warna): isian tipis per fitur.',
          example: {
            outlineOnly: true,
            strokeColor: '#ffffff',
            strokeWidth: 2.5,
            labelProp: 'nama_dusun',
            fillColors: { 'Dusun Kemitir': '#facc15', 'Dusun Ngoho': '#22c55e' },
          },
        },
        analysisRole: {
          type: ['string', 'null'],
          enum: ['ancaman', 'keterpaparan', 'kerentanan', 'kapasitas', 'risiko', null],
          description:
            'Komponen rumus risiko kekeringan. Klien menaruh layer selain "risiko" di bagian "Detail analisis"; null = bukan layer analisis.',
          example: 'risiko',
        },
        isPublic: { type: 'boolean', example: true },
        featureCount: { type: 'integer', example: 3 },
        updatedAt: { type: 'string', format: 'date-time' },
        createdAt: { type: 'string', format: 'date-time' },
      },
    },
    PublicReport: {
      type: 'object',
      description:
        'Laporan warga terverifikasi untuk publik: lokasi dikaburkan (±50 m), tanpa identitas pelapor.',
      required: [
        'id',
        'jenisKondisi',
        'severity',
        'keterangan',
        'kkTerdampak',
        'status',
        'observedAt',
        'lng',
        'lat',
        'photoKeys',
      ],
      properties: {
        id: { type: 'string', format: 'uuid' },
        jenisKondisi: {
          type: 'string',
          enum: [
            'air_sumur_berkurang',
            'air_sumur_habis',
            'sumber_air_kering',
            'gagal_panen',
            'butuh_air_bersih',
            'lainnya',
          ],
        },
        severity: { type: 'string', enum: ['normal', 'waspada', 'siaga', 'awas'] },
        keterangan: { type: 'string' },
        kkTerdampak: { type: ['integer', 'null'] },
        status: {
          type: 'string',
          enum: ['terkirim', 'diverifikasi', 'ditindaklanjuti', 'selesai', 'ditolak'],
        },
        observedAt: { type: 'string', format: 'date-time' },
        lng: { type: 'number', example: 110.304 },
        lat: { type: 'number', example: -7.228 },
        photoKeys: {
          type: 'array',
          items: { type: 'string' },
          description: 'Key foto; buka lewat GET /api/v1/storage/{key}',
        },
      },
    },
    ReportDetail: {
      description:
        'Laporan untuk pelapornya sendiri (/reports/mine) atau admin (/reports/queue): lokasi asli + catatan status.',
      allOf: [
        { $ref: '#/components/schemas/PublicReport' },
        {
          type: 'object',
          properties: {
            clientId: { type: 'string', format: 'uuid' },
            createdAt: { type: 'string', format: 'date-time' },
            updatedAt: { type: 'string', format: 'date-time' },
            catatanStatus: {
              type: ['string', 'null'],
              description: 'Catatan admin pada perubahan status terakhir (mis. alasan ditolak)',
            },
            riwayat: {
              type: 'array',
              description: 'Riwayat status lengkap, urut dari yang paling lama (FR-REP-03)',
              items: {
                type: 'object',
                properties: {
                  dari: { type: ['string', 'null'], description: 'null untuk status pertama' },
                  ke: { type: 'string' },
                  catatan: { type: 'string', description: 'Tanggapan admin (kosong bila tidak ada)' },
                  waktu: { type: 'string', format: 'date-time' },
                },
              },
            },
            dusun: {
              type: ['object', 'null'],
              description: 'Wilayah tempat laporan, diisi otomatis dari lokasi',
              properties: {
                id: { type: 'string', format: 'uuid' },
                kode: { type: 'string', example: 'KMT-01' },
                nama: { type: 'string' },
              },
            },
            reporter: {
              type: ['object', 'null'],
              description: 'Hanya untuk admin',
              properties: { id: { type: 'string', format: 'uuid' }, name: { type: 'string' } },
            },
          },
        },
      ],
    },
  },
}
