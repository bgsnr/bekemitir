import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test'
import { execTestSql, resetTestDatabase } from './helpers/db'
import { adminAuth, createWarga, wargaAuth, wargaPasswordLogin } from './helpers/auth'
import { googleToken, installFakeGoogle, uninstallFakeGoogle } from './helpers/google'
import { SEED_ADMIN, SEED_IDS, SEED_WARGA, seedDatabase } from '../src/infrastructure/database/seed'
import { app } from '../src/index'
import { clearRateLimitBucketsForTests } from '../src/middlewares/rateLimit'
import { COOKIE_NAMES } from '../src/utils/authCookies'

// Rate limit /auth/* diuji di chapter5; di sini setiap panggilan memakai bucket bersih
function json(method: string, path: string, body: unknown, headers: Record<string, string> = {}) {
  clearRateLimitBucketsForTests()
  return app.request(path, {
    method,
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  })
}

const bearer = (token: string) => ({ Authorization: `Bearer ${token}` })

/** Login admin web → nilai cookie access & refresh (tes memakai access token sebagai Bearer). */
async function adminWebLogin(username: string, password: string) {
  const res = await json('POST', '/api/v1/auth/login', { username, password })
  const cookies = res.headers.get('set-cookie') ?? ''
  const read = (name: string) => new RegExp(`${name}=([^;]+)`).exec(cookies)?.[1] ?? ''
  return {
    status: res.status,
    accessToken: read(COOKIE_NAMES.accessToken),
    refreshToken: read(COOKIE_NAMES.refreshToken),
  }
}

const refresh = (refreshToken: string) => json('POST', '/api/v1/auth/refresh', { refreshToken })

async function errorCode(res: Response): Promise<string> {
  return ((await res.json()) as { error: { code: string } }).error.code
}

beforeAll(installFakeGoogle)
afterAll(uninstallFakeGoogle)

beforeEach(async () => {
  await resetTestDatabase()
  clearRateLimitBucketsForTests()
  await seedDatabase()
})

describe('Chapter 13 — Profil sendiri (FR-AUTH-03)', () => {
  test('warga mengubah nama, nomor HP, dan dusun; data tidak valid / HP milik orang lain ditolak', async () => {
    const auth = await wargaAuth()
    const dusun = await app.request('/api/v1/admin-units?level=dusun')
    const ids = ((await dusun.json()) as { data: { items: { id: string }[] } }).data.items.map((d) => d.id)

    const res = await json('PATCH', '/api/v1/auth/me', { name: ' Budi Santoso ', phone: '0813 1111 2222', adminUnitId: ids[1] }, auth)
    expect(res.status).toBe(200)
    const { user } = ((await res.json()) as { data: { user: Record<string, unknown> } }).data
    expect(user).toMatchObject({ name: 'Budi Santoso', phone: '+6281311112222', adminUnitId: ids[1] })
    expect(user.avatarKey).toBeUndefined()

    const unknownDusun = await json('PATCH', '/api/v1/auth/me', { adminUnitId: crypto.randomUUID() }, auth)
    expect(unknownDusun.status).toBe(400)
    expect(await errorCode(unknownDusun)).toBe('INVALID_DUSUN')

    expect((await json('PATCH', '/api/v1/auth/me', { phone: '12345' }, auth)).status).toBe(400)
    expect((await json('PATCH', '/api/v1/auth/me', {}, auth)).status).toBe(400)
    expect((await json('PATCH', '/api/v1/auth/me', { name: 'Anon' })).status).toBe(401)

    const other = await createWarga('lain@kemitir.id')
    const taken = await json('PATCH', '/api/v1/auth/me', { phone: '081311112222' }, other.auth)
    expect(taken.status).toBe(409)
  })
})

describe('Chapter 13 — Ganti kata sandi warga (ingat sandi lama / lupa → verifikasi Google)', () => {
  test('dengan sandi lama: perangkat lain keluar, perangkat ini dapat sesi baru, sandi baru berlaku', async () => {
    const otherDevice = await wargaPasswordLogin()
    const thisDevice = await wargaPasswordLogin()

    const wrong = await json(
      'POST',
      '/api/v1/auth/me/password',
      { currentPassword: 'salah-total', newPassword: 'SandiBaru2026!' },
      bearer(thisDevice.accessToken)
    )
    expect(wrong.status).toBe(401)

    const changed = await json(
      'POST',
      '/api/v1/auth/me/password',
      { currentPassword: SEED_WARGA.password, newPassword: 'SandiBaru2026!' },
      bearer(thisDevice.accessToken)
    )
    expect(changed.status).toBe(200)
    const fresh = ((await changed.json()) as { data: { accessToken: string; refreshToken: string } }).data

    expect((await refresh(otherDevice.refreshToken)).status).toBe(401)
    expect((await refresh(thisDevice.refreshToken)).status).toBe(401)
    expect((await refresh(fresh.refreshToken)).status).toBe(200)

    const login = (password: string) => json('POST', '/api/v1/auth/warga/login', { email: SEED_WARGA.email, password })
    expect((await login(SEED_WARGA.password)).status).toBe(401)
    expect((await login('SandiBaru2026!')).status).toBe(200)
  })

  test('lupa sandi: verifikasi dengan akun Google pemilik akun; akun Google lain ditolak', async () => {
    const auth = await wargaAuth()
    const changeWithGoogle = async (claims: Record<string, unknown>) =>
      json(
        'POST',
        '/api/v1/auth/me/password',
        { googleIdToken: await googleToken(claims), newPassword: 'LewatGoogle2026!' },
        auth
      )

    const otherGoogle = await changeWithGoogle({ sub: 'google-sub-orang-lain', email: 'lain@gmail.com' })
    expect(otherGoogle.status).toBe(401)
    expect(await errorCode(otherGoogle)).toBe('GOOGLE_ACCOUNT_MISMATCH')

    const ok = await changeWithGoogle({ sub: SEED_WARGA.googleSub, email: SEED_WARGA.email })
    expect(ok.status).toBe(200)
    expect(
      (await json('POST', '/api/v1/auth/warga/login', { email: SEED_WARGA.email, password: 'LewatGoogle2026!' })).status
    ).toBe(200)
  })

  test('wajib tepat satu bukti; akun nonaktif tidak bisa mendapat sesi baru', async () => {
    const auth = await wargaAuth()
    const both = await json(
      'POST',
      '/api/v1/auth/me/password',
      { currentPassword: SEED_WARGA.password, googleIdToken: await googleToken(), newPassword: 'SandiBaru2026!' },
      auth
    )
    expect(both.status).toBe(400)
    expect((await json('POST', '/api/v1/auth/me/password', { newPassword: 'SandiBaru2026!' }, auth)).status).toBe(400)

    await execTestSql(`UPDATE users SET is_active = false WHERE id = $1::uuid`, [SEED_IDS.wargaUserId])
    const inactive = await json(
      'POST',
      '/api/v1/auth/me/password',
      { currentPassword: SEED_WARGA.password, newPassword: 'SandiBaru2026!' },
      auth
    )
    expect(inactive.status).toBe(401)
  })

  test('admin di web mengganti sandi dengan sandi lama dan tetap masuk (cookie baru)', async () => {
    const session = await adminWebLogin(SEED_ADMIN.username, SEED_ADMIN.password)
    const res = await json(
      'POST',
      '/api/v1/auth/me/password',
      { currentPassword: SEED_ADMIN.password, newPassword: 'AdminBaru2026!' },
      bearer(session.accessToken)
    )
    expect(res.status).toBe(200)
    expect(res.headers.get('set-cookie')).toContain(`${COOKIE_NAMES.accessToken}=`)
    expect((await adminWebLogin(SEED_ADMIN.username, 'AdminBaru2026!')).status).toBe(200)
  })
})

describe('Chapter 13 — Admin mengelola pengguna (FR-AUTH-04)', () => {
  async function createSecondAdmin(): Promise<string> {
    const res = await json(
      'POST',
      '/api/v1/auth/users',
      { username: 'Admin.Kedua', password: 'AdminKedua2026!', name: 'Admin Kedua' },
      await adminAuth()
    )
    expect(res.status).toBe(201)
    const { user } = ((await res.json()) as { data: { user: { id: string; username: string } } }).data
    expect(user.username).toBe('admin.kedua')
    return user.id
  }

  test('username admin baru unik & berformat valid', async () => {
    await createSecondAdmin()
    const auth = await adminAuth()
    const dup = await json('POST', '/api/v1/auth/users', { username: 'admin.kedua', password: 'AdminKedua2026!', name: 'Dobel' }, auth)
    expect(dup.status).toBe(409)
    const bad = await json('POST', '/api/v1/auth/users', { username: 'a b', password: 'AdminKedua2026!', name: 'Spasi' }, auth)
    expect(bad.status).toBe(400)
  })

  test('menonaktifkan akun memutus sesinya: refresh, /me, dan login ditolak; diaktifkan lagi bisa masuk', async () => {
    const id = await createSecondAdmin()
    const session = await adminWebLogin('admin.kedua', 'AdminKedua2026!')
    expect(session.status).toBe(200)

    const res = await json('PATCH', `/api/v1/auth/users/${id}`, { isActive: false }, await adminAuth())
    expect(res.status).toBe(200)
    expect(((await res.json()) as { data: { user: { isActive: boolean } } }).data.user.isActive).toBe(false)

    expect((await refresh(session.refreshToken)).status).toBe(401)
    expect((await app.request('/api/v1/auth/me', { headers: bearer(session.accessToken) })).status).toBe(401)
    expect((await adminWebLogin('admin.kedua', 'AdminKedua2026!')).status).toBe(401)

    await json('PATCH', `/api/v1/auth/users/${id}`, { isActive: true }, await adminAuth())
    expect((await adminWebLogin('admin.kedua', 'AdminKedua2026!')).status).toBe(200)
  })

  test('refresh token lama ditolak bila akun dinonaktifkan langsung di database', async () => {
    const session = await wargaPasswordLogin()
    await execTestSql(`UPDATE users SET is_active = false WHERE id = $1::uuid`, [SEED_IDS.wargaUserId])
    expect((await refresh(session.refreshToken)).status).toBe(401)
  })

  test('akun sendiri, warga, id rusak, dan id tak dikenal ditolak; peran tidak bisa diubah', async () => {
    const auth = await adminAuth()
    const id = await createSecondAdmin()

    expect((await json('PATCH', `/api/v1/auth/users/${SEED_IDS.adminUserId}`, { isActive: false }, auth)).status).toBe(409)
    expect((await json('PATCH', `/api/v1/auth/users/${id}`, { isActive: false }, await wargaAuth())).status).toBe(403)
    expect((await json('PATCH', '/api/v1/auth/users/bukan-uuid', { isActive: false }, auth)).status).toBe(400)
    expect((await json('PATCH', `/api/v1/auth/users/${crypto.randomUUID()}`, { isActive: false }, auth)).status).toBe(404)
    expect((await json('PATCH', `/api/v1/auth/users/${id}`, { role: 'warga' }, auth)).status).toBe(400)
  })

  test('daftar pengguna bisa dicari per nama/email/username/HP dan memuat status aktif', async () => {
    const auth = await adminAuth()
    await createWarga('siti@kemitir.id')
    const search = async (q: string) => {
      const res = await app.request(`/api/v1/auth/users?q=${encodeURIComponent(q)}`, { headers: auth })
      return ((await res.json()) as { data: { items: { email: string | null; username: string | null; isActive: boolean }[] } }).data.items
    }
    expect((await search('SITI')).map((u) => u.email)).toEqual(['siti@kemitir.id'])
    expect((await search('81200000001')).map((u) => u.email)).toEqual([SEED_WARGA.email])
    expect((await search('0812000')).map((u) => u.email)).toEqual([SEED_WARGA.email])
    const admins = await search('admin')
    expect(admins.some((u) => u.username === 'admin' && u.isActive)).toBe(true)
  })
})
