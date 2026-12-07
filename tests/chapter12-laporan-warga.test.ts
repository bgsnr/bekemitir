import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test'
import { execTestSql, resetTestDatabase } from './helpers/db'
import { adminAuth, createWarga, reportItem, syncReports, wargaAuth } from './helpers/auth'
import { googleToken, installFakeGoogle, uninstallFakeGoogle } from './helpers/google'
import { clearAllTileCache } from '../src/infrastructure/cache/tileCache'
import { SEED_IDS, SEED_WARGA, seedDatabase } from '../src/infrastructure/database/seed'
import { app } from '../src/index'
import { clearRateLimitBucketsForTests } from '../src/middlewares/rateLimit'

// Rate limit /auth/* diuji di chapter5; di sini setiap panggilan memakai bucket bersih
function post(path: string, body: unknown) {
  clearRateLimitBucketsForTests()
  return app.request(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

const loginGoogle = (idToken: string) => post('/api/v1/auth/google', { idToken })

async function dusunId(): Promise<string> {
  const res = await app.request('/api/v1/admin-units?level=dusun')
  return ((await res.json()) as { data: { items: { id: string }[] } }).data.items[0].id
}

async function registerBody(overrides: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
  return {
    idToken: await googleToken(),
    name: 'Budi Santoso',
    phone: '0812-3456-7890',
    password: 'RahasiaBudi2026',
    adminUnitId: await dusunId(),
    consent: true,
    ...overrides,
  }
}

beforeAll(installFakeGoogle)
afterAll(uninstallFakeGoogle)

describe('Chapter 12 — Registrasi & login warga (Google + data diri)', () => {
  beforeEach(async () => {
    await resetTestDatabase()
    clearRateLimitBucketsForTests()
    await seedDatabase()
  })

  test('Google belum terdaftar → 404; daftar (201) menyimpan data diri; lalu bisa masuk lewat Google & email', async () => {
    const notYet = await loginGoogle(await googleToken())
    expect(notYet.status).toBe(404)
    expect(((await notYet.json()) as { error: { code: string } }).error.code).toBe('NOT_REGISTERED')

    const reg = await post('/api/v1/auth/register', await registerBody())
    expect(reg.status).toBe(201)
    const regBody = (await reg.json()) as {
      data: { accessToken: string; refreshToken: string; user: Record<string, unknown> }
    }
    expect(regBody.data.refreshToken).toBeDefined()
    expect(regBody.data.user).toMatchObject({
      email: 'budi.warga@gmail.com',
      name: 'Budi Santoso',
      phone: '+6281234567890',
      role: 'warga',
    })

    const [row] = (await execTestSql(
      `SELECT google_sub, password_hash IS NOT NULL AS ada_sandi, admin_unit_id IS NOT NULL AS ada_dusun,
              consent_at IS NOT NULL AS setuju
       FROM users WHERE email = 'budi.warga@gmail.com'`
    )) as Record<string, unknown>[]
    expect(row).toEqual({ google_sub: 'google-sub-budi', ada_sandi: true, ada_dusun: true, setuju: true })

    expect((await loginGoogle(await googleToken())).status).toBe(200)
    expect((await post('/api/v1/auth/warga/login', { email: 'budi.warga@gmail.com', password: 'RahasiaBudi2026' })).status).toBe(200)

    // Token sesi langsung bisa dipakai mengirim laporan
    const sync = await syncReports({ Authorization: `Bearer ${regBody.data.accessToken}` }, [reportItem()])
    expect(sync.status).toBe(200)
  })

  test('semua data diri wajib; HP & dusun divalidasi; daftar ulang / email admin / HP ganda ditolak', async () => {
    for (const missing of ['name', 'phone', 'password', 'adminUnitId']) {
      const body = await registerBody()
      delete body[missing]
      expect((await post('/api/v1/auth/register', body)).status).toBe(400)
    }
    expect((await post('/api/v1/auth/register', await registerBody({ consent: false }))).status).toBe(400)
    expect((await post('/api/v1/auth/register', await registerBody({ phone: '12345' }))).status).toBe(400)
    expect((await post('/api/v1/auth/register', await registerBody({ password: 'pendek' }))).status).toBe(400)
    expect((await post('/api/v1/auth/register', await registerBody({ adminUnitId: crypto.randomUUID() }))).status).toBe(400)

    // Nomor HP milik warga seed (format berbeda tetap dikenali sama)
    const phoneTaken = await post('/api/v1/auth/register', await registerBody({ phone: '+62 812-0000-0001' }))
    expect(phoneTaken.status).toBe(409)

    // Email milik admin tidak bisa diambil alih lewat Google
    const takeover = await post(
      '/api/v1/auth/register',
      await registerBody({ idToken: await googleToken({ sub: 'sub-penyerang', email: 'admin@kemitir.id' }) })
    )
    expect(takeover.status).toBe(409)

    expect((await post('/api/v1/auth/register', await registerBody())).status).toBe(201)
    const again = await post('/api/v1/auth/register', await registerBody({ phone: '081299998888' }))
    expect(again.status).toBe(409)
    expect(((await again.json()) as { error: { code: string } }).error.code).toBe('ALREADY_REGISTERED')
  })

  test('token palsu, aud lain, kedaluwarsa, atau email belum diverifikasi ditolak 401', async () => {
    const valid = await googleToken()
    const [h, p] = valid.split('.')
    const forged = `${h}.${Buffer.from(JSON.stringify({ sub: 'x' })).toString('base64url')}.${valid.split('.')[2]}`

    for (const token of [
      forged,
      await googleToken({ aud: 'aplikasi-lain.apps.googleusercontent.com' }),
      await googleToken({ iss: 'https://evil.example.com' }),
      await googleToken({ exp: Math.floor(Date.now() / 1000) - 3600 }),
      await googleToken({ email_verified: false }),
      await googleToken({}, 'kid-tidak-dikenal'),
      `${h}.${p}.bukan-tanda-tangan-sah-sama-sekali`,
    ]) {
      expect((await loginGoogle(token)).status).toBe(401)
      expect((await post('/api/v1/auth/register', await registerBody({ idToken: token }))).status).toBe(401)
    }
  })

  test('akun warga yang dinonaktifkan ditolak 403 (Google) dan 401 (kata sandi)', async () => {
    await execTestSql(`UPDATE users SET is_active = false WHERE id = $1::uuid`, [SEED_IDS.wargaUserId])
    const res = await loginGoogle(await googleToken({ sub: SEED_WARGA.googleSub, email: SEED_WARGA.email }))
    expect(res.status).toBe(403)
    const pw = await post('/api/v1/auth/warga/login', { email: SEED_WARGA.email, password: SEED_WARGA.password })
    expect(pw.status).toBe(401)
  })
})

describe('Chapter 12 — Verifikasi laporan oleh admin', () => {
  beforeEach(async () => {
    await resetTestDatabase()
    clearAllTileCache()
    clearRateLimitBucketsForTests()
    await seedDatabase()
  })

  async function patchStatus(id: string, body: Record<string, unknown>, auth?: Record<string, string>) {
    return app.request(`/api/v1/reports/${id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', ...(auth ?? (await adminAuth())) },
      body: JSON.stringify(body),
    })
  }

  async function publicIds(): Promise<string[]> {
    const res = await app.request('/api/v1/reports?limit=100')
    return ((await res.json()) as { data: { items: { id: string }[] } }).data.items.map((i) => i.id)
  }

  test('laporan baru masuk antrean admin, tampil publik setelah diverifikasi dengan lokasi dikaburkan', async () => {
    const warga = await createWarga('siti@kemitir.id')
    const sync = await syncReports(warga.auth, [reportItem({ lng: 110.29137, lat: -7.22913 })])
    const reportId = ((await sync.json()) as { data: { items: { id: string }[] } }).data.items[0].id
    expect(await publicIds()).not.toContain(reportId)

    // Antrean default = terkirim, lengkap dengan nama pelapor
    const queue = await app.request('/api/v1/reports/queue?limit=100', { headers: await adminAuth() })
    const queueItems = ((await queue.json()) as {
      data: { items: { id: string; status: string; reporter: { id: string; name: string } }[] }
    }).data.items
    expect(queueItems.every((i) => i.status === 'terkirim')).toBe(true)
    expect(queueItems.find((i) => i.id === reportId)?.reporter).toEqual({ id: warga.id, name: 'Warga Uji' })

    const verified = await patchStatus(reportId, { status: 'diverifikasi' })
    expect(verified.status).toBe(200)
    expect(((await verified.json()) as { data: { report: { status: string } } }).data.report.status).toBe(
      'diverifikasi'
    )

    const list = await app.request('/api/v1/reports?limit=100')
    const item = ((await list.json()) as { data: { items: { id: string; lng: number; lat: number }[] } })
      .data.items.find((i) => i.id === reportId)!
    expect(item).toBeDefined()
    expect(item.lng).not.toBe(110.29137) // lokasi publik dikaburkan
    expect(Math.abs(item.lng - 110.29137)).toBeLessThan(0.001)

    // Riwayat status tercatat: terkirim → diverifikasi oleh admin
    const history = (await execTestSql(
      `SELECT ke, oleh FROM status_history WHERE report_id = $1::uuid ORDER BY id`,
      [reportId]
    )) as { ke: string; oleh: string }[]
    expect(history.map((h) => h.ke)).toEqual(['terkirim', 'diverifikasi'])
    expect(history[1].oleh).toBe(SEED_IDS.adminUserId)
  })

  test('menolak wajib alasan; alasan tampil di "Laporan Saya"; laporan ditolak tidak publik', async () => {
    const warga = await createWarga('joko@kemitir.id')
    const item = reportItem()
    const sync = await syncReports(warga.auth, [item])
    const reportId = ((await sync.json()) as { data: { items: { id: string }[] } }).data.items[0].id

    expect((await patchStatus(reportId, { status: 'ditolak' })).status).toBe(400)
    expect((await patchStatus(reportId, { status: 'ditolak', catatan: 'Lokasi di luar desa' })).status).toBe(200)

    const mine = await app.request('/api/v1/reports/mine', { headers: warga.auth })
    const myReport = ((await mine.json()) as {
      data: { items: { id: string; status: string; catatanStatus: string | null }[] }
    }).data.items.find((i) => i.id === reportId)
    expect(myReport).toMatchObject({ status: 'ditolak', catatanStatus: 'Lokasi di luar desa' })
    expect(await publicIds()).not.toContain(reportId)

    // Kirim ulang clientId yang sama setelah ditolak -> CLIENT_ID_CONFLICT, data tidak berubah
    const resend = await syncReports(warga.auth, [{ ...item, keterangan: 'Diubah setelah ditolak' }])
    const resendBody = (await resend.json()) as { data: { syncedCount: number; rejected: { code: string }[] } }
    expect(resendBody.data.syncedCount).toBe(0)
    expect(resendBody.data.rejected[0].code).toBe('CLIENT_ID_CONFLICT')
  })

  test('transisi status tidak valid 409, id rusak 400, tidak ditemukan 404, warga 403', async () => {
    const [terkirim] = (await execTestSql(
      `SELECT id FROM drought_reports WHERE status = 'terkirim' LIMIT 1`
    )) as { id: string }[]

    expect((await patchStatus(terkirim.id, { status: 'selesai' })).status).toBe(409)
    expect((await patchStatus('bukan-uuid', { status: 'diverifikasi' })).status).toBe(400)
    expect((await patchStatus(crypto.randomUUID(), { status: 'diverifikasi' })).status).toBe(404)
    expect((await patchStatus(terkirim.id, { status: 'diverifikasi' }, await wargaAuth())).status).toBe(403)
    expect((await app.request('/api/v1/reports/queue')).status).toBe(401)
  })

  test('tile laporan berubah setelah verifikasi (ETag baru)', async () => {
    const { lngLatToTileXY } = await import('../src/utils/tileMath')
    const { x, y } = lngLatToTileXY(110.289, -7.225, 14)
    const before = await app.request(`/api/v1/tiles/laporan/14/${x}/${y}.mvt`)
    const etagBefore = before.headers.get('ETag')

    const [terkirim] = (await execTestSql(
      `SELECT id FROM drought_reports WHERE status = 'terkirim' LIMIT 1`
    )) as { id: string }[]
    expect((await patchStatus(terkirim.id, { status: 'diverifikasi' })).status).toBe(200)

    const after = await app.request(`/api/v1/tiles/laporan/14/${x}/${y}.mvt`)
    expect(after.status).toBe(200)
    expect(after.headers.get('ETag')).not.toBe(etagBefore)
  })
})

describe('Chapter 12 — Riwayat status (FR-REP-03) & filter antrean admin (FR-REP-04)', () => {
  beforeEach(async () => {
    await resetTestDatabase()
    clearAllTileCache()
    clearRateLimitBucketsForTests()
    await seedDatabase()
  })

  type Detail = {
    id: string
    status: string
    catatanStatus: string | null
    riwayat: { dari: string | null; ke: string; catatan: string; waktu: string }[]
    dusun: { id: string; kode: string; nama: string } | null
  }

  async function dusunId(kode: string): Promise<string> {
    const res = await app.request('/api/v1/admin-units?level=dusun')
    const items = ((await res.json()) as { data: { items: { id: string; kode: string }[] } }).data.items
    return items.find((i) => i.kode === kode)!.id
  }

  async function queue(query: string): Promise<{ status: number; items: Detail[] }> {
    const res = await app.request(`/api/v1/reports/queue?${query}`, { headers: await adminAuth() })
    if (res.status !== 200) return { status: res.status, items: [] }
    return { status: 200, items: ((await res.json()) as { data: { items: Detail[] } }).data.items }
  }

  test('GET /admin-units publik, bisa disaring per level, urut kode', async () => {
    const res = await app.request('/api/v1/admin-units?level=dusun')
    expect(res.status).toBe(200)
    const items = ((await res.json()) as { data: { items: { kode: string; level: string }[] } }).data.items
    expect(items.map((i) => i.kode)).toEqual(['KMT-01', 'KMT-02', 'KMT-03'])
    expect(items.every((i) => i.level === 'dusun')).toBe(true)
    expect((await app.request('/api/v1/admin-units?level=kecamatan')).status).toBe(400)
  })

  test('"Laporan Saya" memuat riwayat status lengkap beserta tanggapan admin dan dusunnya', async () => {
    const warga = await createWarga('rina@kemitir.id')
    const sync = await syncReports(warga.auth, [reportItem({ lng: 110.29, lat: -7.225 })])
    const reportId = ((await sync.json()) as { data: { items: { id: string }[] } }).data.items[0].id

    const admin = await adminAuth()
    for (const body of [
      { status: 'diverifikasi', catatan: 'Sudah dicek ke lokasi' },
      { status: 'ditindaklanjuti', catatan: 'Dropping air hari Kamis' },
    ]) {
      const res = await app.request(`/api/v1/reports/${reportId}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...admin },
        body: JSON.stringify(body),
      })
      expect(res.status).toBe(200)
    }

    const mine = await app.request('/api/v1/reports/mine', { headers: warga.auth })
    const report = ((await mine.json()) as { data: { items: Detail[] } }).data.items.find(
      (i) => i.id === reportId
    )!
    expect(report.riwayat.map(({ dari, ke, catatan }) => ({ dari, ke, catatan }))).toEqual([
      { dari: null, ke: 'terkirim', catatan: '' },
      { dari: 'terkirim', ke: 'diverifikasi', catatan: 'Sudah dicek ke lokasi' },
      { dari: 'diverifikasi', ke: 'ditindaklanjuti', catatan: 'Dropping air hari Kamis' },
    ])
    expect(report.riwayat.every((h) => !Number.isNaN(Date.parse(h.waktu)))).toBe(true)
    expect(report.catatanStatus).toBe('Dropping air hari Kamis')
    expect(report.dusun?.kode).toBe('KMT-01')

    // Laporan contoh dari seed juga punya riwayat sesuai statusnya
    const seedMine = await app.request('/api/v1/reports/mine', { headers: await wargaAuth() })
    const seedItems = ((await seedMine.json()) as { data: { items: Detail[] } }).data.items
    const tindak = seedItems.find((i) => i.status === 'ditindaklanjuti')!
    expect(tindak.riwayat.map((h) => h.ke)).toEqual(['terkirim', 'diverifikasi', 'ditindaklanjuti'])
  })

  test('antrean admin bisa disaring keparahan, dusun, dan periode kejadian', async () => {
    // Seed: 401 awas KMT-02 (18 Okt), 402 siaga KMT-01 (18 Okt), 403 waspada KMT-03 (19 Okt),
    //       404 waspada KMT-01 (19 Okt, terkirim)
    const ids = (items: Detail[]) => items.map((i) => i.id.slice(-2)).sort()

    expect(ids((await queue('status=semua&severity=awas')).items)).toEqual(['01'])

    const kmt01 = await dusunId('KMT-01')
    const byDusun = await queue(`status=semua&adminUnitId=${kmt01}`)
    expect(ids(byDusun.items)).toEqual(['02', '04'])
    expect(byDusun.items.every((i) => i.dusun?.kode === 'KMT-01')).toBe(true)

    const period = 'from=2026-10-19T00:00:00Z&to=2026-10-19T23:59:59Z'
    expect(ids((await queue(`status=semua&${period}`)).items)).toEqual(['03', '04'])
    expect(ids((await queue(`status=semua&adminUnitId=${kmt01}&${period}`)).items)).toEqual(['04'])

    // Default status terkirim tetap berlaku bersama filter lain
    expect(ids((await queue(`adminUnitId=${kmt01}`)).items)).toEqual(['04'])

    expect((await queue('from=2026-10-20T00:00:00Z&to=2026-10-19T00:00:00Z')).status).toBe(400)
    expect((await queue('adminUnitId=bukan-uuid')).status).toBe(400)
    expect((await queue('severity=bencana')).status).toBe(400)
  })

  test('admin dapat menyesuaikan tingkat keparahan saat verifikasi maupun terpisah, dan GET /auth/session mengembalikan 200 untuk pengunjung anonim', async () => {
    const anonSession = await app.request('/api/v1/auth/session')
    expect(anonSession.status).toBe(200)
    expect(
      (await anonSession.json()) as { data: { authenticated: boolean; user: unknown } }
    ).toMatchObject({ data: { authenticated: false, user: null } })

    const admin = await adminAuth()
    const authedSession = await app.request('/api/v1/auth/session', { headers: admin })
    expect(authedSession.status).toBe(200)
    expect(
      ((await authedSession.json()) as { data: { authenticated: boolean; user: { role: string } } }).data
    ).toMatchObject({ authenticated: true, user: { role: 'admin' } })

    const warga = await createWarga('tono@kemitir.id')
    const sync = await syncReports(warga.auth, [reportItem({ severity: 'waspada' })])
    const reportId = ((await sync.json()) as { data: { items: { id: string }[] } }).data.items[0].id

    // Verifikasi sekaligus ubah keparahan dari waspada menjadi awas
    const res1 = await app.request(`/api/v1/reports/${reportId}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', ...admin },
      body: JSON.stringify({ status: 'diverifikasi', severity: 'awas', catatan: 'Cek lokasi kritis' }),
    })
    expect(res1.status).toBe(200)
    const body1 = (await res1.json()) as {
      data: { report: { status: string; severity: string; catatanStatus: string } }
    }
    expect(body1.data.report.status).toBe('diverifikasi')
    expect(body1.data.report.severity).toBe('awas')
    expect(body1.data.report.catatanStatus).toContain('Keparahan disesuaikan: waspada -> awas')

    // Koreksi keparahan terpisah tanpa mengubah status
    const res2 = await app.request(`/api/v1/reports/${reportId}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', ...admin },
      body: JSON.stringify({ severity: 'siaga' }),
    })
    expect(res2.status).toBe(200)
    const body2 = (await res2.json()) as { data: { report: { status: string; severity: string } } }
    expect(body2.data.report.status).toBe('diverifikasi')
    expect(body2.data.report.severity).toBe('siaga')
  })

  test('warga melapor langsung dari WebGIS publik + foto: kontak hanya terlihat admin & foto baru terbuka setelah diverifikasi', async () => {
    const fakeJpeg = new Uint8Array(64)
    fakeJpeg.set([0xff, 0xd8, 0xff, 0xe0])

    const photoRes = await app.request('/api/v1/reports/public-photo-upload', {
      method: 'PUT',
      headers: { 'Content-Type': 'image/jpeg' },
      body: fakeJpeg,
    })
    expect(photoRes.status).toBe(200)
    const { photoKey } = ((await photoRes.json()) as { data: { photoKey: string } }).data

    // Foto yang belum diverifikasi tertutup untuk publik
    expect((await app.request(`/api/v1/storage/${photoKey}`)).status).toBe(404)

    const pubRes = await app.request('/api/v1/reports/public', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jenisKondisi: 'air_sumur_habis',
        severity: 'siaga',
        keterangan: 'Sumur gali warga RT 03 RW 03 kering sejak tiga hari lalu.',
        kkTerdampak: 15,
        lng: 110.291,
        lat: -7.229,
        pelaporNama: 'Pak Sutrisno',
        pelaporKontak: '081234567890',
        photoKey,
      }),
    })
    expect(pubRes.status).toBe(201)
    const reportId = ((await pubRes.json()) as { data: { report: { id: string } } }).data.report.id

    // Masih tertutup bagi publik selama menunggu verifikasi
    expect((await app.request(`/api/v1/storage/${photoKey}`)).status).toBe(404)

    // Admin melihat nama & nomor kontak pelapor di antrean
    const admin = await adminAuth()
    const queueRes = await app.request('/api/v1/reports/queue', { headers: admin })
    const queueItems = (
      (await queueRes.json()) as {
        data: {
          items: {
            id: string
            reporter: { id: string | null; name: string; contact?: string } | null
          }[]
        }
      }
    ).data.items
    const queued = queueItems.find((it) => it.id === reportId)
    expect(queued?.reporter).toEqual({
      id: null,
      name: 'Pak Sutrisno',
      contact: '081234567890',
    })

    // Setelah diverifikasi admin, laporan & foto tampil ke publik TANPA membocorkan nama/nomor WA pelapor
    const verRes = await app.request(`/api/v1/reports/${reportId}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', ...admin },
      body: JSON.stringify({ status: 'diverifikasi', catatan: 'Dicek bersama Kadus' }),
    })
    expect(verRes.status).toBe(200)

    expect((await app.request(`/api/v1/storage/${photoKey}`)).status).toBe(200)
    const publicListRaw = await (await app.request('/api/v1/reports')).text()
    expect(publicListRaw).toContain(reportId)
    expect(publicListRaw).not.toContain('Sutrisno')
    expect(publicListRaw).not.toContain('081234567890')
  })
})
