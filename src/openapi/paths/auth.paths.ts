/** OpenAPI paths — Autentikasi: admin (username, web/cookie) & warga (Google + data diri, app/token) */

const errorJson = {
  'application/json': { schema: { $ref: '#/components/schemas/ErrorEnvelope' } },
}
const secured = [{ bearerAuth: [] }, { cookieAuth: [] }]
const userResponse = (description: string) => ({
  description,
  content: {
    'application/json': {
      schema: {
        type: 'object',
        properties: {
          success: { type: 'boolean', const: true },
          data: { type: 'object', properties: { user: { $ref: '#/components/schemas/UserProfile' } } },
        },
      },
    },
  },
})
/** Sesi mobile: access token (simpan di memori) + refresh token (simpan di expo-secure-store). */
const mobileSessionResponse = (description: string) => ({
  description,
  content: {
    'application/json': {
      schema: {
        type: 'object',
        properties: {
          success: { type: 'boolean', const: true },
          data: {
            type: 'object',
            properties: {
              clientType: { type: 'string', const: 'mobile' },
              accessToken: { type: 'string' },
              refreshToken: { type: 'string' },
              expiresIn: { type: 'integer', example: 900 },
              user: { $ref: '#/components/schemas/UserProfile' },
            },
          },
        },
      },
    },
  },
})
const jsonBody = (schema: Record<string, unknown>) => ({
  required: true,
  content: { 'application/json': { schema } },
})
const passwordProp = { type: 'string', minLength: 8, maxLength: 128 }
const phoneProp = {
  type: 'string',
  description: 'Nomor HP Indonesia (08…, 628…, +628…); disimpan sebagai +628…',
  example: '081234567890',
}

export const authPaths = {
  '/api/v1/auth/login': {
    post: {
      tags: ['Auth'],
      summary: 'Login admin (khusus web): username + kata sandi → cookie httpOnly',
      description:
        'Hanya akun admin. Token tidak pernah dikirim di body (cookie `kemitir_at` & `kemitir_rt`). Rate limit 10 req/menit per IP + penguncian per akun; verifikasi Argon2id constant-time.',
      requestBody: jsonBody({
        type: 'object',
        required: ['username', 'password'],
        properties: {
          username: { type: 'string', maxLength: 32, example: 'admin' },
          password: { type: 'string', example: 'AdminKemitir2026!' },
        },
      }),
      responses: {
        '200': userResponse('Login berhasil; cookie sesi disetel (data juga memuat clientType "web" & expiresIn)'),
        '401': { description: 'Username/kata sandi salah, atau akun bukan admin / nonaktif', content: errorJson },
        '429': { description: 'Terlalu banyak percobaan login', content: errorJson },
      },
    },
  },
  '/api/v1/auth/warga/login': {
    post: {
      tags: ['Auth'],
      summary: 'Login warga di app: email Google + kata sandi → token mobile',
      requestBody: jsonBody({
        type: 'object',
        required: ['email', 'password'],
        properties: {
          email: { type: 'string', format: 'email', example: 'warga@kemitir.id' },
          password: { type: 'string', example: 'WargaKemitir2026!' },
        },
      }),
      responses: {
        '200': mobileSessionResponse('Login berhasil'),
        '401': { description: 'Email/kata sandi salah, atau akun bukan warga / nonaktif', content: errorJson },
        '429': { description: 'Terlalu banyak percobaan login', content: errorJson },
      },
    },
  },
  '/api/v1/auth/google': {
    post: {
      tags: ['Auth'],
      summary: 'Login warga terdaftar dengan ID token Google (Google Sign-In, webClientId)',
      requestBody: jsonBody({
        type: 'object',
        required: ['idToken'],
        properties: { idToken: { type: 'string', description: 'ID token dari Google Sign-In' } },
      }),
      responses: {
        '200': mobileSessionResponse('Login berhasil'),
        '401': { description: 'Token Google tidak valid / kedaluwarsa / bukan untuk aplikasi ini', content: errorJson },
        '403': { description: 'Akun dinonaktifkan admin', content: errorJson },
        '404': { description: 'NOT_REGISTERED: akun Google belum terdaftar → arahkan ke form registrasi', content: errorJson },
        '503': { description: 'GOOGLE_CLIENT_IDS belum diisi di server', content: errorJson },
      },
    },
  },
  '/api/v1/auth/register': {
    post: {
      tags: ['Auth'],
      summary: 'Registrasi warga: ID token Google + nama, nomor HP, kata sandi, dusun (semua wajib)',
      description:
        'Email & identitas diambil dari token Google (bukan dari body). Persetujuan kebijakan privasi (UU PDP) wajib. Akun dan sesi mobile dibuat sekaligus.',
      requestBody: jsonBody({
        type: 'object',
        required: ['idToken', 'name', 'phone', 'password', 'adminUnitId', 'consent'],
        properties: {
          idToken: { type: 'string' },
          name: { type: 'string', minLength: 2, maxLength: 120, example: 'Budi Santoso' },
          phone: phoneProp,
          password: passwordProp,
          adminUnitId: { type: 'string', format: 'uuid', description: 'Dusun dari GET /admin-units?level=dusun' },
          consent: { type: 'boolean', const: true },
        },
      }),
      responses: {
        '201': mobileSessionResponse('Akun dibuat & langsung masuk'),
        '400': { description: 'Data tidak lengkap/tidak valid, atau INVALID_DUSUN', content: errorJson },
        '401': { description: 'Token Google tidak valid', content: errorJson },
        '409': {
          description: 'ALREADY_REGISTERED, EMAIL_ALREADY_REGISTERED, atau PHONE_ALREADY_REGISTERED',
          content: errorJson,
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
  '/api/v1/auth/session': {
    get: {
      tags: ['Auth'],
      summary: 'Cek status sesi aktif tanpa mengembalikan 401 untuk pengunjung publik',
      responses: {
        '200': {
          description: 'data: { authenticated: boolean, user: PublicUserProfile | null, canRefresh: boolean }',
        },
      },
    },
  },
  '/api/v1/auth/me': {
    get: {
      tags: ['Auth'],
      summary: 'Ambil profil pengguna yang sedang terautentikasi',
      security: secured,
      responses: {
        '200': userResponse('Profil pengguna aktif (data juga memuat clientType)'),
        '401': { description: 'Belum terautentikasi, atau akun dihapus/dinonaktifkan (ACCOUNT_UNAVAILABLE)' },
      },
    },
    patch: {
      tags: ['Auth'],
      summary: 'Ubah profil sendiri: nama, nomor HP, dusun domisili',
      security: secured,
      requestBody: jsonBody({
        type: 'object',
        minProperties: 1,
        properties: {
          name: { type: 'string', minLength: 2, maxLength: 120, example: 'Budi Santoso' },
          phone: phoneProp,
          adminUnitId: { type: 'string', format: 'uuid', description: 'Dusun dari GET /admin-units?level=dusun' },
        },
      }),
      responses: {
        '200': userResponse('Profil tersimpan'),
        '400': { description: 'Validasi gagal atau INVALID_DUSUN', content: errorJson },
        '401': { description: 'Belum terautentikasi' },
        '409': { description: 'PHONE_ALREADY_REGISTERED', content: errorJson },
      },
    },
  },
  '/api/v1/auth/me/password': {
    post: {
      tags: ['Auth'],
      summary: 'Ganti kata sandi: dengan kata sandi lama, atau (lupa) verifikasi ulang akun Google',
      description:
        'Isi tepat satu dari `currentPassword` atau `googleIdToken` (ID token Google yang baru dipilih ulang; harus akun Google pemilik akun). Semua sesi lama dicabut (perangkat lain keluar); perangkat ini mendapat sesi baru (cookie untuk web, token di body untuk mobile).',
      security: secured,
      requestBody: jsonBody({
        type: 'object',
        required: ['newPassword'],
        properties: {
          newPassword: passwordProp,
          currentPassword: { type: 'string', maxLength: 128 },
          googleIdToken: { type: 'string' },
        },
      }),
      responses: {
        '200': mobileSessionResponse('Kata sandi diganti; sesi baru (web: hanya cookie, tanpa token di body)'),
        '400': { description: 'Validasi gagal / bukti identitas tidak tepat satu', content: errorJson },
        '401': {
          description: 'Kata sandi lama salah, GOOGLE_ACCOUNT_MISMATCH, atau akun nonaktif',
          content: errorJson,
        },
        '429': { description: 'Terlalu banyak percobaan', content: errorJson },
      },
    },
  },
  '/api/v1/auth/users': {
    get: {
      tags: ['Auth'],
      summary: 'Daftar akun pengguna, maks. 100 terbaru (Khusus Admin)',
      security: secured,
      parameters: [
        {
          name: 'q',
          in: 'query',
          required: false,
          description: 'Cari nama/email/username/nomor HP (tanpa beda huruf besar-kecil)',
          schema: { type: 'string', maxLength: 100 },
        },
      ],
      responses: {
        '200': { description: 'data.items = UserProfile[]' },
        '403': { description: 'Bukan Admin' },
      },
    },
    post: {
      tags: ['Auth'],
      summary: 'Buat akun admin baru (Khusus Admin). Warga mendaftar sendiri lewat /auth/register',
      security: secured,
      requestBody: jsonBody({
        type: 'object',
        required: ['username', 'password', 'name'],
        properties: {
          username: {
            type: 'string',
            pattern: '^[a-z0-9._-]{3,32}$',
            description: 'Disimpan huruf kecil',
            example: 'admin.desa',
          },
          password: passwordProp,
          name: { type: 'string', example: 'Admin Desa Kemitir' },
        },
      }),
      responses: {
        '201': userResponse('Akun admin dibuat'),
        '400': { description: 'Validasi gagal', content: errorJson },
        '409': { description: 'USERNAME_ALREADY_EXISTS', content: errorJson },
      },
    },
  },
  '/api/v1/auth/users/{id}': {
    patch: {
      tags: ['Auth'],
      summary: 'Aktifkan / nonaktifkan pengguna lain (Khusus Admin)',
      description:
        'Menonaktifkan mencabut semua sesi pengguna tersebut. Access token yang sudah terbit tetap berlaku sampai kedaluwarsa (ACCESS_TOKEN_TTL_SECONDS). Peran tidak bisa diubah: admin dan warga memakai cara login berbeda.',
      security: secured,
      parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
      requestBody: jsonBody({
        type: 'object',
        required: ['isActive'],
        properties: { isActive: { type: 'boolean' } },
      }),
      responses: {
        '200': userResponse('Tersimpan'),
        '400': { description: 'Validasi gagal / id bukan UUID', content: errorJson },
        '403': { description: 'Bukan Admin' },
        '404': { description: 'Pengguna tidak ditemukan' },
        '409': { description: 'CANNOT_CHANGE_SELF: admin tidak bisa menonaktifkan akunnya sendiri', content: errorJson },
      },
    },
  },
}
