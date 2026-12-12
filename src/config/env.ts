import { z } from 'zod'

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  // Akun database API (anggota grup kemitir_rw, tunduk RLS) — bukan akun pemilik tabel
  DATABASE_URL: z
    .string()
    .min(1, 'DATABASE_URL wajib diisi (PostgreSQL + PostGIS).')
    .refine(
      (v) => v.startsWith('postgres://') || v.startsWith('postgresql://'),
      'DATABASE_URL harus berawalan postgres:// atau postgresql://'
    ),
  // Akun pemilik tabel (kunci master) — hanya untuk `bun run migrate`, `bun run seed`, & persiapan tes
  MIGRATION_DATABASE_URL: z.string().optional(),
  // Database terpisah khusus `bun test`; nama database wajib berakhiran _test
  TEST_DATABASE_URL: z
    .string()
    .default('postgres://kemitir_app_test:kemitir_app_test@localhost:5433/bekemitir_test'),
  TEST_MIGRATION_DATABASE_URL: z
    .string()
    .default('postgres://kemitir:secretpassword@localhost:5433/bekemitir_test'),
  JWT_SECRET: z
    .string()
    .min(32, 'JWT_SECRET wajib minimal 32 karakter untuk keamanan HMAC-SHA256')
    .default('dev_only_secret_key_minimum_32_chars_long_kemitir'),
  // Kata sandi awal akun admin saat `bun run seed` di production (wajib di sana; lihat seed.ts)
  SEED_ADMIN_PASSWORD: z.string().optional(),
  ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().min(60).max(86400).default(900),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(30),
  REFRESH_GRACE_WINDOW_SECONDS: z.coerce.number().int().min(0).max(60).default(15),
  TRUST_PROXY: z.enum(['true', 'false']).default('false'),
  // Client ID OAuth Google tipe "Web application" (dipisah koma). ID token dari app warga harus
  // ditujukan (aud) ke salah satu ID ini. Kosong = login Google dinonaktifkan.
  GOOGLE_CLIENT_IDS: z.string().default(''),
  CORS_ORIGINS: z.string().default('http://localhost:5173,http://localhost:8081'),
  // Object storage S3-compatible (RustFS self-hosted; bisa juga R2/AWS S3). Hanya diakses backend.
  // Kosongkan S3_ENDPOINT untuk memakai folder LOCAL_UPLOAD_DIR (dev tanpa RustFS & bun test).
  S3_ENDPOINT: z.string().optional(),
  S3_ACCESS_KEY_ID: z.string().optional(),
  S3_SECRET_ACCESS_KEY: z.string().optional(),
  S3_BUCKET: z.string().min(3).default('kemitir-gis'),
  S3_REGION: z.string().default('us-east-1'),
  LOCAL_UPLOAD_DIR: z.string().default('./uploads'),
  MAP_DEFAULT_CENTER: z.string().default('110.281,-7.225'),
  MAP_DEFAULT_ZOOM: z.coerce.number().min(0).max(22).default(14),
  MAP_DEFAULT_PITCH: z.coerce.number().min(0).max(85).default(45),
  MAP_DEFAULT_BEARING: z.coerce.number().min(-180).max(360).default(0),
  MAP_TERRAIN_MODE: z.enum(['external_dem', 'off']).default('external_dem'),
  MAP_TERRAIN_EXAGGERATION: z.coerce.number().min(0.5).max(3.0).default(1.4),
})

function parseDefaultCenter(rawCenter: string): [number, number] {
  const parts = rawCenter.split(',').map((p) => Number(p.trim()))
  if (
    parts.length !== 2 ||
    !Number.isFinite(parts[0]) ||
    !Number.isFinite(parts[1]) ||
    parts[0] < -180 ||
    parts[0] > 180 ||
    parts[1] < -90 ||
    parts[1] > 90
  ) {
    throw new Error('MAP_DEFAULT_CENTER harus berformat "lng,lat" yang valid.')
  }
  return [parts[0], parts[1]]
}

// Nilai contoh di .env.example & docker-compose.yml: sudah publik di GitHub, jadi ditolak di production
const PUBLIC_DEFAULT_SECRETS: ReadonlySet<string> = new Set([
  'secretpassword',
  'kemitir_app_dev',
  'kemitir_app_test',
  'rustfsadmin',
  'ganti_access_key',
  'ganti_secret_key_minimal_8_karakter',
])

function passwordFromDbUrl(url: string | undefined): string | null {
  if (!url) return null
  try {
    return decodeURIComponent(new URL(url).password)
  } catch {
    return null
  }
}

export function parseConfig(envInput: Record<string, string | undefined> = Bun.env) {
  const parsed = envSchema.safeParse(envInput)
  if (!parsed.success) {
    console.error('[CONFIG ERROR] Variabel environment tidak valid:', parsed.error.issues)
    throw new Error('Konfigurasi environment gagal divalidasi.')
  }

  const raw = parsed.data

  if (raw.NODE_ENV === 'production') {
    if (raw.JWT_SECRET.startsWith('dev_only_') || raw.JWT_SECRET.startsWith('ganti_')) {
      throw new Error('Dilarang menggunakan default JWT_SECRET pada mode production!')
    }
    const dbPasswords = [raw.DATABASE_URL, raw.MIGRATION_DATABASE_URL].map(passwordFromDbUrl)
    if (dbPasswords.some((p) => p !== null && PUBLIC_DEFAULT_SECRETS.has(p))) {
      throw new Error(
        'Dilarang memakai kata sandi database contoh (publik di repo) pada mode production! Ganti DATABASE_URL / MIGRATION_DATABASE_URL / POSTGRES_PASSWORD.'
      )
    }
    if (
      raw.S3_ENDPOINT &&
      [raw.S3_ACCESS_KEY_ID, raw.S3_SECRET_ACCESS_KEY].some((v) => v && PUBLIC_DEFAULT_SECRETS.has(v))
    ) {
      throw new Error(
        'Dilarang memakai kunci S3/RustFS contoh (publik di repo) pada mode production! Ganti S3_ACCESS_KEY_ID / S3_SECRET_ACCESS_KEY.'
      )
    }
  }

  // O(C) satu kali saat startup -> lookup per-request menjadi O(1) via ReadonlySet
  const originsSet: ReadonlySet<string> = new Set(
    raw.CORS_ORIGINS.split(',')
      .map((o) => o.trim())
      .filter((o) => o.length > 0 && o !== '*')
  )

  const defaultMapCenter = parseDefaultCenter(raw.MAP_DEFAULT_CENTER)

  return Object.freeze({
    ...raw,
    trustProxy: raw.TRUST_PROXY === 'true',
    googleClientIds: raw.GOOGLE_CLIENT_IDS.split(',')
      .map((id) => id.trim())
      .filter((id) => id.length > 0),
    corsOriginsSet: originsSet,
    defaultMapCenter,
    isS3Configured: Boolean(raw.S3_ENDPOINT && raw.S3_ACCESS_KEY_ID && raw.S3_SECRET_ACCESS_KEY),
  })
}

/** Client ID Google tiruan yang dipakai `bun test` (token Google dibuat sendiri oleh tes). */
export const TEST_GOOGLE_CLIENT_ID = 'test-client.apps.googleusercontent.com'

/**
 * Saat `bun test` (NODE_ENV=test), DATABASE_URL & MIGRATION_DATABASE_URL selalu diganti versi TEST_*
 * agar tes yang mengosongkan tabel tidak pernah menyentuh database dev di .env.
 * Nama database tes wajib berakhiran `_test` sebagai pengaman.
 */
function resolveTestEnv(
  envInput: Record<string, string | undefined>
): Record<string, string | undefined> {
  const shape = envSchema.shape
  const appUrl = envInput.TEST_DATABASE_URL ?? shape.TEST_DATABASE_URL.parse(undefined)
  const ownerUrl =
    envInput.TEST_MIGRATION_DATABASE_URL ?? shape.TEST_MIGRATION_DATABASE_URL.parse(undefined)

  for (const [name, url] of [
    ['TEST_DATABASE_URL', appUrl],
    ['TEST_MIGRATION_DATABASE_URL', ownerUrl],
  ] as const) {
    const dbName = new URL(url).pathname.replace(/^\//, '')
    if (!dbName.endsWith('_test')) {
      throw new Error(`${name} harus menunjuk database berakhiran "_test" (sekarang: "${dbName}").`)
    }
  }

  // Tes selalu memakai folder lokal (walau .env dev mengarah ke RustFS) dan client ID Google tiruan
  return {
    ...envInput,
    DATABASE_URL: appUrl,
    MIGRATION_DATABASE_URL: ownerUrl,
    S3_ENDPOINT: undefined,
    GOOGLE_CLIENT_IDS: TEST_GOOGLE_CLIENT_ID,
  }
}

export const config = parseConfig(
  Bun.env.NODE_ENV === 'test' ? resolveTestEnv(Bun.env) : Bun.env
)
export type AppConfig = ReturnType<typeof parseConfig>
