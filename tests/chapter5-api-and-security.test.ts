import { beforeEach, describe, expect, test } from 'bun:test'
import { execTestSql, resetTestDatabase } from './helpers/db'
import { clearAllTileCache } from '../src/infrastructure/cache/tileCache'
import { seedDatabase } from '../src/infrastructure/database/seed'
import { app } from '../src/index'
import { hashTokenSha256 } from '../src/utils/crypto'
import { lngLatToTileXY } from '../src/utils/tileMath'
import { clearRateLimitBucketsForTests } from '../src/middlewares/rateLimit'
import { reportItem, syncReports, wargaAuth, wargaPasswordLogin } from './helpers/auth'

describe('Chapter 5 — Security Headers, O(1) CORS Allowlist & Rate Limiter', () => {
  beforeEach(async () => {
    await resetTestDatabase()
    clearAllTileCache()
    clearRateLimitBucketsForTests()
    await seedDatabase()
  })

  test('memasang security headers dan menghormati CORS allowlist O(1)', async () => {
    // Origin yang diizinkan di default config: http://localhost:5173
    const allowedRes = await app.request('/api/v1/health', {
      headers: { Origin: 'http://localhost:5173' },
    })
    expect(allowedRes.status).toBe(200)
    expect(allowedRes.headers.get('Access-Control-Allow-Origin')).toBe('http://localhost:5173')
    expect(allowedRes.headers.get('Access-Control-Allow-Credentials')).toBe('true')
    expect(allowedRes.headers.get('X-Content-Type-Options')).toBe('nosniff')
    expect(allowedRes.headers.get('X-Frame-Options')).toBe('DENY')

    // Origin asing harus ditolak dari header Access-Control-Allow-Origin
    const evilRes = await app.request('/api/v1/health', {
      headers: { Origin: 'https://evil-attacker.com' },
    })
    expect(evilRes.headers.get('Access-Control-Allow-Origin')).toBeNull()
  })

  test('rate limit memisahkan bucket per IP socket saat TRUST_PROXY=false', async () => {
    const fakeServer = (address: string) => ({ requestIP: () => ({ address }) })
    const hitLogin = (address: string) =>
      app.request(
        '/api/v1/auth/login',
        { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' },
        fakeServer(address)
      )

    for (let i = 0; i < 10; i++) {
      expect((await hitLogin('10.0.0.1')).status).not.toBe(429)
    }
    expect((await hitLogin('10.0.0.1')).status).toBe(429)
    expect((await hitLogin('10.0.0.2')).status).not.toBe(429)
  })

  test('menolak payload JSON > 1 MB dengan 413 PAYLOAD_TOO_LARGE dalam O(1)', async () => {
    const res = await app.request('/api/v1/auth/login', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': String(2 * 1024 * 1024),
      },
      body: JSON.stringify({ email: 'a@b.c', password: '12345678' }),
    })
    expect(res.status).toBe(413)
    const body = (await res.json()) as { error: { code: string } }
    expect(body.error.code).toBe('PAYLOAD_TOO_LARGE')
  })

  test('menolak body chunked (tanpa Content-Length) > 1 MB dengan 413', async () => {
    const chunk = new Uint8Array(256 * 1024).fill(32)
    let sent = 0
    const body = new ReadableStream<Uint8Array>({
      pull(ctrl) {
        if (sent++ < 8) ctrl.enqueue(chunk) // 2 MB total
        else ctrl.close()
      },
    })
    const res = await app.request('/api/v1/priorities/calculate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
      duplex: 'half',
    } as RequestInit)
    expect(res.status).toBe(413)
  })

  test('body JSON rusak dijawab 400 BAD_REQUEST, bukan 500', async () => {
    const res = await app.request('/api/v1/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: 'bukan json',
    })
    expect(res.status).toBe(400)
    const body = (await res.json()) as { error: { code: string } }
    expect(body.error.code).toBe('BAD_REQUEST')
  })

  test('rate limiter membatasi brute-force login > 10 request / menit dengan 429 + Retry-After', async () => {
    for (let i = 0; i < 10; i++) {
      const r = await app.request('/api/v1/auth/login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Forwarded-For': '203.0.113.77',
        },
        body: JSON.stringify({ username: 'admin', password: 'WrongPassword123!' }),
      })
      expect(r.status).toBe(401)
    }

    // Request ke-11 dari IP yang sama harus langsung ditolak 429 dalam O(1)
    const blocked = await app.request('/api/v1/auth/login', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Forwarded-For': '203.0.113.77',
      },
      body: JSON.stringify({ username: 'admin', password: 'WrongPassword123!' }),
    })
    expect(blocked.status).toBe(429)
    expect(blocked.headers.get('Retry-After')).not.toBeNull()
  })
})

describe('Chapter 5 — Dual-Client Auth (Web Cookie vs Mobile Token) & Token Reuse Detection', () => {
  beforeEach(async () => {
    await resetTestDatabase()
    clearAllTileCache()
    clearRateLimitBucketsForTests()
    await seedDatabase()
  })

  test('Admin login web (username) hanya mendapat httpOnly Cookie; warga login app mendapat token di JSON', async () => {
    const post = (path: string, body: unknown) =>
      app.request(path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })

    // 1. Admin di web: cookie httpOnly, tanpa token di body (meskipun klien minta "mobile")
    const webRes = await post('/api/v1/auth/login', {
      username: 'ADMIN',
      password: 'AdminKemitir2026!',
      clientType: 'mobile',
    })
    expect(webRes.status).toBe(200)
    const setCookieHeader = webRes.headers.get('set-cookie') ?? ''
    expect(setCookieHeader).toContain('kemitir_at=')
    expect(setCookieHeader).toContain('kemitir_rt=')
    expect(setCookieHeader).toContain('HttpOnly')
    const webBody = (await webRes.json()) as { data: Record<string, unknown> }
    expect(webBody.data.accessToken).toBeUndefined()
    expect(webBody.data.refreshToken).toBeUndefined()

    // 2. Warga di app: email Google + kata sandi → pasangan token di JSON
    const mobileRes = await post('/api/v1/auth/warga/login', {
      email: 'Warga@Kemitir.id',
      password: 'WargaKemitir2026!',
    })
    expect(mobileRes.status).toBe(200)
    expect(mobileRes.headers.get('set-cookie')).toBeNull()
    const mobileBody = (await mobileRes.json()) as {
      data: { accessToken: string; refreshToken: string; user: { role: string; phone: string } }
    }
    expect(mobileBody.data.refreshToken).toBeDefined()
    expect(mobileBody.data.user).toMatchObject({ role: 'warga', phone: '+6281200000001' })

    const meRes = await app.request('/api/v1/auth/me', {
      headers: { Authorization: `Bearer ${mobileBody.data.accessToken}` },
    })
    expect(meRes.status).toBe(200)

    // 3. Peran dikunci per jalur: admin tidak bisa masuk lewat app, warga tidak bisa lewat web
    expect((await post('/api/v1/auth/warga/login', { email: 'admin@kemitir.id', password: 'AdminKemitir2026!' })).status).toBe(401)
    expect((await post('/api/v1/auth/login', { username: 'warga@kemitir.id', password: 'WargaKemitir2026!' })).status).toBe(401)
  })

  test('Refresh Token mendukung Grace Window (< 15s) untuk sinyal lemah dan mencabut seluruh keluarga sesi jika dipakai ulang di luar Grace Window', async () => {
    const { refreshToken: rt1 } = await wargaPasswordLogin()

    // Rotasi pertama (valid) -> menghasilkan rt2
    const rot1Res = await app.request('/api/v1/auth/refresh', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken: rt1 }),
    })
    expect(rot1Res.status).toBe(200)
    const { refreshToken: rt2 } = ((await rot1Res.json()) as { data: { refreshToken: string } }).data
    expect(rt2).not.toBe(rt1)

    // 1. Di dalam Grace Window (mis. paket HTTP hilang di sinyal lemah lalu klien retry < 15 detik):
    // Harus sukses (200 OK) dengan graceRetry: true dan tidak memutus sesi!
    const graceRes = await app.request('/api/v1/auth/refresh', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken: rt1 }),
    })
    expect(graceRes.status).toBe(200)
    const graceBody = (await graceRes.json()) as {
      data: { refreshToken: string; graceRetry: boolean }
    }
    expect(graceBody.data.graceRetry).toBe(true)

    // 2. Simulasikan waktu telah lewat 30 detik (melewati Grace Window 15 detik):
    const rt1Hash = hashTokenSha256(rt1)
    const pastIso = new Date(Date.now() - 30_000).toISOString()
    await execTestSql(
      `UPDATE refresh_tokens SET revoked_at = $1::timestamptz WHERE token_hash = $2`,
      [pastIso, rt1Hash]
    )

    // Penyerang mencoba memakai ulang rt1 di luar Grace Window -> Reuse Detection aktif!
    const replayRes = await app.request('/api/v1/auth/refresh', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken: rt1 }),
    })
    expect(replayRes.status).toBe(401)
    const replayBody = (await replayRes.json()) as { error: { code: string } }
    expect(replayBody.error.code).toBe('TOKEN_REUSE_DETECTED')

    // Pastikan rt2 juga otomatis ikut tercabut karena satu family_id dengan rt1!
    const afterCompromiseRes = await app.request('/api/v1/auth/refresh', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken: rt2 }),
    })
    expect(afterCompromiseRes.status).toBe(401)
  })
})

describe('Chapter 5 — Spatial Routes, ETag 304 Not Modified, RBAC, & Offline Sync', () => {
  beforeEach(async () => {
    await resetTestDatabase()
    clearAllTileCache()
    clearRateLimitBucketsForTests()
    await seedDatabase()
  })

  test('GET /api/v1/tiles/:layer/:z/:x/:y.mvt mendukung ETag dan mengembalikan 304 Not Modified dalam O(1)', async () => {
    const { x, y } = lngLatToTileXY(110.295, -7.228, 14)
    const tileUrl = `/api/v1/tiles/batas-dusun-kemitir/14/${x}/${y}.mvt`

    const res1 = await app.request(tileUrl)
    expect(res1.status).toBe(200)
    expect(res1.headers.get('Content-Type')).toBe('application/vnd.mapbox-vector-tile')
    const etag = res1.headers.get('ETag')
    expect(etag).not.toBeNull()
    const bytes = new Uint8Array(await res1.arrayBuffer())
    expect(bytes.byteLength).toBeGreaterThan(20)

    // Kirim request kedua dengan header If-None-Match -> harus 304 Not Modified (0 byte)
    const res304 = await app.request(tileUrl, {
      headers: { 'If-None-Match': etag! },
    })
    expect(res304.status).toBe(304)
    expect(res304.headers.get('X-Tile-Cache')).toBe('HIT')
  })

  test('RBAC & Offline Sync: warga bisa sync laporan tapi ditolak di endpoint admin', async () => {
    const warga = await wargaAuth()

    // 1. Warga mengirim laporan dari antrean offline -> 200, status terkirim
    const syncRes = await syncReports(warga, [
      reportItem({ clientId: '88888888-8888-4888-8888-888888888801', lng: 110.302, lat: -7.227 }),
    ])
    expect(syncRes.status).toBe(200)
    const synced = (await syncRes.json()) as { data: { syncedCount: number; items: { status: string }[] } }
    expect(synced.data.syncedCount).toBe(1)
    expect(synced.data.items[0].status).toBe('terkirim')

    // 2. Warga mencoba endpoint khusus admin -> 403
    const forbiddenRes = await app.request('/api/v1/layers/import-geojson', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...warga },
      body: JSON.stringify({
        slug: 'irigasi-kemitir',
        name: 'Irigasi',
        geojson: { type: 'FeatureCollection', features: [] },
      }),
    })
    expect(forbiddenRes.status).toBe(403)
    const queueRes = await app.request('/api/v1/reports/queue', { headers: warga })
    expect(queueRes.status).toBe(403)

    // 3. Ringkasan & daftar publik hanya menghitung laporan terverifikasi (3 dari seed)
    const summaryRes = await app.request('/api/v1/summaries/drought')
    expect(summaryRes.status).toBe(200)
    const summaryBody = (await summaryRes.json()) as { data: { totalReports: number } }
    expect(summaryBody.data.totalReports).toBe(3)

    const listRes = await app.request('/api/v1/reports?limit=2&bbox=110.28,-7.24,110.32,-7.20')
    expect(listRes.status).toBe(200)
    const listBody = (await listRes.json()) as {
      data: { items: unknown[] }
      meta: { limit: number; nextCursor: string }
    }
    expect(listBody.data.items.length).toBe(2)
    expect(listBody.meta.nextCursor).not.toBeNull()
  })

  test('GET /api/v1/openapi.json dan GET /api/v1/docs menyajikan dokumentasi OpenAPI 3.1.0 dalam O(1)', async () => {
    const specRes = await app.request('/api/v1/openapi.json')
    expect(specRes.status).toBe(200)
    const spec = (await specRes.json()) as {
      openapi: string
      paths: Record<string, unknown>
    }
    expect(spec.openapi).toBe('3.1.0')
    expect(spec.paths['/api/v1/auth/login']).toBeDefined()
    expect(spec.paths['/api/v1/tiles/{layerSlug}/{z}/{x}/{y}.mvt']).toBeDefined()
    expect(spec.paths['/api/v1/reports/sync']).toBeDefined()
    expect(spec.paths['/api/v1/auth/google']).toBeDefined()
    expect(spec.paths['/api/v1/layers/import-geojson']).toBeDefined()
    expect(spec.paths['/api/v1/imports/presign']).toBeUndefined()

    const docsRes = await app.request('/api/v1/docs')
    expect(docsRes.status).toBe(200)
    expect(await docsRes.text()).toContain('/api/v1/openapi.json')
  })
})
