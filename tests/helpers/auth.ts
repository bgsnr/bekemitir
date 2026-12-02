import { execTestSql } from './db'
import { SEED_ADMIN, SEED_IDS, SEED_WARGA } from '../../src/infrastructure/database/seed'
import { app } from '../../src/index'
import { COOKIE_NAMES } from '../../src/utils/authCookies'
import { signAccessToken } from '../../src/utils/crypto'

/**
 * Access token admin lewat login web sungguhan (username + kata sandi, akun seed). Admin hanya
 * menerima cookie; tes memakai nilai cookie itu sebagai Bearer agar header mudah disusun.
 */
export async function adminAccessToken(): Promise<string> {
  const res = await app.request('/api/v1/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: SEED_ADMIN.username, password: SEED_ADMIN.password }),
  })
  const token = new RegExp(`${COOKIE_NAMES.accessToken}=([^;]+)`).exec(res.headers.get('set-cookie') ?? '')?.[1]
  if (!token) throw new Error(`Login admin seed gagal (HTTP ${res.status})`)
  return token
}

export async function adminAuth(): Promise<Record<string, string>> {
  return { Authorization: `Bearer ${await adminAccessToken()}` }
}

/** Login warga seed lewat email + kata sandi (token mobile sungguhan, termasuk refresh token). */
export async function wargaPasswordLogin(): Promise<{ accessToken: string; refreshToken: string }> {
  const res = await app.request('/api/v1/auth/warga/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: SEED_WARGA.email, password: SEED_WARGA.password }),
  })
  if (res.status !== 200) throw new Error(`Login warga seed gagal (HTTP ${res.status})`)
  return ((await res.json()) as { data: { accessToken: string; refreshToken: string } }).data
}

/**
 * Header Bearer warga. Warga login lewat Google (diuji di chapter12); di tes lain token warga
 * diterbitkan langsung dengan kunci yang sama seperti hasil login Google.
 */
export async function wargaAuth(userId: string = SEED_IDS.wargaUserId): Promise<Record<string, string>> {
  const token = await signAccessToken({ userId, role: 'warga', client: 'mobile' })
  return { Authorization: `Bearer ${token}` }
}

/** Membuat akun warga baru (login Google tiruan) dan mengembalikan id + header Bearer-nya. */
export async function createWarga(
  email: string
): Promise<{ id: string; auth: Record<string, string> }> {
  const [row] = (await execTestSql(
    `INSERT INTO users (email, google_sub, name, role, consent_at)
     VALUES ($1, $2, 'Warga Uji', 'warga', NOW()) RETURNING id`,
    [email, `sub-${email}`]
  )) as { id: string }[]
  return { id: row.id, auth: await wargaAuth(row.id) }
}

/** Satu item laporan valid untuk /reports/sync. */
export function reportItem(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    clientId: crypto.randomUUID(),
    jenisKondisi: 'air_sumur_habis',
    severity: 'siaga',
    keterangan: 'Sumur kering sejak seminggu',
    kkTerdampak: 10,
    observedAt: new Date().toISOString(),
    lng: 110.29,
    lat: -7.225,
    ...overrides,
  }
}

export function syncReports(auth: Record<string, string>, items: unknown[]) {
  return app.request('/api/v1/reports/sync', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...auth },
    body: JSON.stringify({ items }),
  })
}
