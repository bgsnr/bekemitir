/** OpenAPI paths — Autentikasi dual-client */
export const authPaths = {
  '/api/v1/auth/login': {
    post: {
      tags: ['Auth'],
      summary: 'Login pengguna (Cookie httpOnly untuk Web, Token Pair untuk Mobile)',
      description:
        'Dilindungi oleh Rate Limiter (maks 10 req/menit per IP) dan verifikasi Argon2id constant-time.',
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: {
              type: 'object',
              required: ['email', 'password'],
              properties: {
                email: { type: 'string', format: 'email', example: 'admin@kemitir.id' },
                password: { type: 'string', minLength: 8, example: 'AdminKemitir2026!' },
                clientType: {
                  type: 'string',
                  enum: ['web', 'mobile'],
                  default: 'web',
                },
              },
            },
          },
        },
      },
      responses: {
        '200': {
          description: 'Login berhasil',
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  success: { type: 'boolean', const: true },
                  data: {
                    type: 'object',
                    properties: {
                      clientType: { type: 'string', enum: ['web', 'mobile'] },
                      accessToken: {
                        type: 'string',
                        description: 'Hanya dikembalikan di body jika clientType === "mobile"',
                      },
                      refreshToken: {
                        type: 'string',
                        description: 'Hanya dikembalikan di body jika clientType === "mobile"',
                      },
                      expiresIn: { type: 'integer', example: 900 },
                      user: { $ref: '#/components/schemas/UserProfile' },
                    },
                  },
                },
              },
            },
          },
        },
        '401': {
          description: 'Email atau password salah',
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/ErrorEnvelope' } },
          },
        },
        '429': {
          description: 'Terlalu banyak percobaan login',
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/ErrorEnvelope' } },
          },
        },
      },
    },
  },
  '/api/v1/auth/refresh': {
    post: {
      tags: ['Auth'],
      summary:
        'Rotasi Access & Refresh Token (dilengkapi Token Reuse Detection & Grace Window)',
      description:
        'Untuk Web membaca cookie `kemitir_rt`. Untuk Mobile membaca `refreshToken` dari body JSON. Dilengkapi Grace Window (default 15 detik) agar retry akibat sinyal lemah tidak memutus sesi, namun tetap mencabut seluruh keluarga token jika terdeteksi replay di luar grace window.',
      requestBody: {
        required: false,
        content: {
          'application/json': {
            schema: {
              type: 'object',
              properties: {
                refreshToken: { type: 'string' },
              },
            },
          },
        },
      },
      responses: {
        '200': {
          description: 'Token berhasil dirotasi',
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  success: { type: 'boolean', const: true },
                  data: {
                    type: 'object',
                    properties: {
                      clientType: { type: 'string', enum: ['web', 'mobile'] },
                      accessToken: { type: 'string' },
                      refreshToken: { type: 'string' },
                      expiresIn: { type: 'integer', example: 900 },
                      graceRetry: {
                        type: 'boolean',
                        description:
                          'Bernilai true jika rotasi ditangani di dalam Grace Window (retry sinyal lemah).',
                      },
                      user: { $ref: '#/components/schemas/UserProfile' },
                    },
                  },
                },
              },
            },
          },
        },
        '401': {
          description: 'Token tidak valid, kedaluwarsa, atau terdeteksi Token Reuse',
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/ErrorEnvelope' } },
          },
        },
      },
    },
  },
  '/api/v1/auth/logout': {
    post: {
      tags: ['Auth'],
      summary: 'Logout & cabut keluarga refresh token aktif',
      requestBody: {
        required: false,
        content: {
          'application/json': {
            schema: {
              type: 'object',
              properties: {
                refreshToken: {
                  type: 'string',
                  description: 'Opsional untuk aplikasi mobile saat mencabut keluarga refresh token.',
                },
              },
            },
          },
        },
      },
      responses: {
        '200': { description: 'Sesi berhasil diakhiri' },
      },
    },
  },
  '/api/v1/auth/me': {
    get: {
      tags: ['Auth'],
      summary: 'Ambil profil pengguna yang sedang terautentikasi',
      security: [{ bearerAuth: [] }, { cookieAuth: [] }],
      responses: {
        '200': {
          description: 'Profil pengguna aktif',
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  success: { type: 'boolean', const: true },
                  data: {
                    type: 'object',
                    properties: {
                      user: { $ref: '#/components/schemas/UserProfile' },
                      clientType: { type: 'string', enum: ['web', 'mobile'] },
                    },
                  },
                },
              },
            },
          },
        },
        '401': { description: 'Belum terautentikasi' },
      },
    },
  },
  '/api/v1/auth/google': {
    post: {
      tags: ['Auth'],
      summary: 'Login warga di app dengan Google (akun warga dibuat otomatis saat login pertama)',
      description:
        'App memakai Google Sign-In (webClientId = GOOGLE_CLIENT_IDS) lalu mengirim ID token ke sini. Selalu mengembalikan token pair mobile. Rate limit 10 req/menit per IP.',
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: {
              type: 'object',
              required: ['idToken', 'consent'],
              properties: {
                idToken: { type: 'string', description: 'ID token dari Google Sign-In' },
                consent: {
                  type: 'boolean',
                  const: true,
                  description: 'Warga menyetujui kebijakan privasi (UU PDP)',
                },
              },
            },
          },
        },
      },
      responses: {
        '200': { description: 'Login berhasil (akun sudah ada)' },
        '201': { description: 'Login pertama: akun warga baru dibuat' },
        '401': { description: 'INVALID_GOOGLE_TOKEN' },
        '403': { description: 'ACCOUNT_DISABLED' },
        '409': { description: 'EMAIL_ALREADY_REGISTERED (email dipakai akun admin)' },
        '503': { description: 'GOOGLE_LOGIN_NOT_CONFIGURED (GOOGLE_CLIENT_IDS kosong)' },
      },
    },
  },
  '/api/v1/auth/users': {
    get: {
      tags: ['Auth'],
      summary: 'Daftar akun pengguna (Khusus Admin)',
      security: [{ bearerAuth: [] }, { cookieAuth: [] }],
      responses: {
        '200': { description: 'Daftar akun pengguna' },
        '403': { description: 'Bukan Admin' },
      },
    },
    post: {
      tags: ['Auth'],
      summary: 'Buat akun admin baru (Khusus Admin). Warga mendaftar sendiri lewat /auth/google',
      security: [{ bearerAuth: [] }, { cookieAuth: [] }],
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: {
              type: 'object',
              required: ['email', 'password', 'name'],
              properties: {
                email: { type: 'string', format: 'email', example: 'admin2@kemitir.id' },
                password: {
                  type: 'string',
                  minLength: 8,
                  maxLength: 128,
                  example: 'AdminBaru2026!',
                },
                name: { type: 'string', example: 'Admin Desa Kemitir' },
              },
            },
          },
        },
      },
      responses: {
        '201': { description: 'Akun berhasil dibuat' },
        '409': { description: 'Email sudah terdaftar' },
      },
    },
  },
}
