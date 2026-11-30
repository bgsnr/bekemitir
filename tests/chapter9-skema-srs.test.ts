import { beforeEach, describe, expect, test } from 'bun:test'
import { getPgPool } from '../src/infrastructure/database/client'
import { listMigrationFiles, runMigrations } from '../src/infrastructure/database/migrate'
import { SEED_IDS, seedDatabase } from '../src/infrastructure/database/seed'
import { execTestSql, resetTestDatabase } from './helpers/db'

const DUSUN_WKT =
  'MULTIPOLYGON(((110.28 -7.23,110.30 -7.23,110.30 -7.22,110.28 -7.22,110.28 -7.23)))'

async function insertDusun(kode: string, wkt = DUSUN_WKT): Promise<string> {
  const rows = (await execTestSql(
    `INSERT INTO admin_units (kode, nama, level, geom)
     VALUES ($1, $2, 'dusun', ST_GeomFromText($3, 4326)) RETURNING id`,
    [kode, `Dusun ${kode}`, wkt]
  )) as { id: string }[]
  return rows[0].id
}

async function insertReport(params: {
  userId: string
  lng: number
  lat: number
  status?: string
}): Promise<string> {
  const rows = (await execTestSql(
    `INSERT INTO drought_reports (client_id, user_id, jenis_kondisi, severity, status, observed_at, geom)
     VALUES (gen_random_uuid(), $1::uuid, 'air_sumur_habis', 'siaga', $2, NOW(),
             ST_SetSRID(ST_MakePoint($3, $4), 4326))
     RETURNING id`,
    [params.userId, params.status ?? 'terkirim', params.lng, params.lat]
  )) as { id: string }[]
  return rows[0].id
}

async function insertFeature(params: {
  kategori: string
  wkt: string
  dampak?: string | null
  status?: string
}): Promise<string> {
  const rows = (await execTestSql(
    `INSERT INTO participatory_features (client_id, user_id, category_kode, dampak, status_validasi, geom)
     VALUES (gen_random_uuid(), $1::uuid, $2, $3, $4, ST_GeomFromText($5, 4326))
     RETURNING id`,
    [
      SEED_IDS.wargaUserId,
      params.kategori,
      params.dampak ?? null,
      params.status ?? 'menunggu_validasi',
      params.wkt,
    ]
  )) as { id: string }[]
  return rows[0].id
}

describe('Chapter 9 — Skema Database SRS v1.0 (Tabel, PostGIS, Relasi)', () => {
  beforeEach(async () => {
    await resetTestDatabase()
    await seedDatabase()
    // Tes skema membuat dusun sendiri; dusun contoh dari seed dikosongkan agar tidak tumpang tindih
    await execTestSql(`DELETE FROM admin_units`)
  })

  test('seluruh 23 tabel SRS tersedia', async () => {
    const rows = (await execTestSql(
      `SELECT table_name FROM information_schema.tables
       WHERE table_schema = 'public' AND table_type = 'BASE TABLE'`
    )) as { table_name: string }[]
    const tables = new Set(rows.map((r) => r.table_name))

    const expected = [
      'users', 'refresh_tokens', 'device_tokens', 'audit_logs',
      'admin_units', 'layer_groups', 'spatial_layers', 'vector_features',
      'overlay_presets', 'map_settings', 'app_settings',
      'water_sources', 'water_source_reports', 'drought_reports', 'report_supports',
      'participatory_categories', 'participatory_features', 'media', 'status_history',
      'road_edges', 'priority_runs', 'priority_scores', 'articles',
    ]
    for (const name of expected) {
      expect(`${name}:${tables.has(name)}`).toBe(`${name}:true`)
    }
    // Dihapus: import_jobs (pipeline shapefile) & field_observations (diganti drought_reports)
    expect(tables.has('import_jobs')).toBe(false)
    expect(tables.has('field_observations')).toBe(false)
  })

  test('kolom geometri PostGIS memakai tipe & SRID 4326 yang benar', async () => {
    const rows = (await execTestSql(
      `SELECT f_table_name AS t, f_geometry_column AS c, type, srid
       FROM geometry_columns WHERE f_table_schema = 'public'`
    )) as { t: string; c: string; type: string; srid: number }[]
    const byKey = new Map(rows.map((r) => [`${r.t}.${r.c}`, `${r.type}/${r.srid}`]))

    expect(byKey.get('admin_units.geom')).toBe('MULTIPOLYGON/4326')
    expect(byKey.get('vector_features.geom')).toBe('GEOMETRY/4326')
    expect(byKey.get('water_sources.geom')).toBe('POINT/4326')
    expect(byKey.get('drought_reports.geom')).toBe('POINT/4326')
    expect(byKey.get('drought_reports.geom_public')).toBe('POINT/4326')
    expect(byKey.get('participatory_features.geom')).toBe('GEOMETRY/4326')
    expect(byKey.get('road_edges.geom')).toBe('LINESTRING/4326')
  })

  test('relasi foreign key antar tabel terpasang lengkap', async () => {
    const rows = (await execTestSql(
      `SELECT conrelid::regclass::text AS tabel, confrelid::regclass::text AS rujukan
       FROM pg_constraint WHERE contype = 'f' AND connamespace = 'public'::regnamespace`
    )) as { tabel: string; rujukan: string }[]
    const pairs = new Set(rows.map((r) => `${r.tabel}->${r.rujukan}`))

    const expected = [
      'users->admin_units',
      'admin_units->admin_units',
      'device_tokens->users',
      'audit_logs->users',
      'app_settings->users',
      'water_sources->admin_units',
      'water_sources->users',
      'water_source_reports->water_sources',
      'water_source_reports->users',
      'drought_reports->users',
      'drought_reports->admin_units',
      'report_supports->drought_reports',
      'report_supports->users',
      'participatory_features->users',
      'participatory_features->participatory_categories',
      'participatory_features->spatial_layers',
      'participatory_features->admin_units',
      'media->drought_reports',
      'media->participatory_features',
      'media->water_sources',
      'media->water_source_reports',
      'media->articles',
      'status_history->drought_reports',
      'status_history->participatory_features',
      'status_history->water_source_reports',
      'articles->users',
      'priority_runs->users',
      'priority_scores->priority_runs',
      'priority_scores->admin_units',
      'spatial_layers->layer_groups',
      'vector_features->spatial_layers',
    ]
    for (const pair of expected) {
      expect(`${pair}:${pairs.has(pair)}`).toBe(`${pair}:true`)
    }
  })

  test('users: warga login Google tanpa kata sandi, admin wajib kata sandi, peran petugas/anon ditolak', async () => {
    await execTestSql(
      `INSERT INTO users (email, google_sub, name, role) VALUES ('w@kemitir.id', 'sub-w', 'Warga', 'warga')`
    )

    for (const role of ['anon', 'petugas']) {
      await expect(
        execTestSql(
          `INSERT INTO users (email, password_hash, name, role) VALUES ($1, 'hash', 'X', $2)`,
          [`${role}@kemitir.id`, role]
        )
      ).rejects.toThrow('users_role_check')
    }

    await expect(
      execTestSql(`INSERT INTO users (email, google_sub, name, role) VALUES ('a@kemitir.id', 'sub-a', 'A', 'admin')`)
    ).rejects.toThrow('users_admin_password_check')

    await expect(
      execTestSql(`INSERT INTO users (email, name, role) VALUES ('n@kemitir.id', 'Tanpa Login', 'warga')`)
    ).rejects.toThrow('users_login_method_check')

    await expect(
      execTestSql(`INSERT INTO users (google_sub, name, role) VALUES ('sub-y', 'Y', 'warga')`)
    ).rejects.toThrow('users_contact_check')
  })
})

describe('Chapter 9 — Trigger Otomatis (wilayah, lokasi publik, geometri kategori)', () => {
  beforeEach(async () => {
    await resetTestDatabase()
    await seedDatabase()
    // Tes skema membuat dusun sendiri; dusun contoh dari seed dikosongkan agar tidak tumpang tindih
    await execTestSql(`DELETE FROM admin_units`)
  })

  test('drought_reports: admin_unit_id terisi otomatis & geom_public dikaburkan maks ±50 m', async () => {
    const dusunId = await insertDusun('KMT-01')
    const reportId = await insertReport({
      userId: SEED_IDS.wargaUserId,
      lng: 110.29137,
      lat: -7.22913,
    })

    const [row] = (await execTestSql(
      `SELECT admin_unit_id,
              ST_Distance(geom::geography, geom_public::geography) AS jarak_m,
              ST_X(geom_public) AS lng_publik
       FROM drought_reports WHERE id = $1::uuid`,
      [reportId]
    )) as { admin_unit_id: string; jarak_m: number; lng_publik: number }[]

    expect(row.admin_unit_id).toBe(dusunId)
    expect(row.jarak_m).toBeGreaterThan(0)
    expect(row.jarak_m).toBeLessThanOrEqual(75) // grid 0,0009° → maks ~50 m per sumbu
    expect(row.lng_publik).not.toBe(110.29137)

    // Lokasi dipindah keluar dusun → admin_unit_id & geom_public dihitung ulang
    await execTestSql(
      `UPDATE drought_reports SET geom = ST_SetSRID(ST_MakePoint(110.40, -7.30), 4326) WHERE id = $1::uuid`,
      [reportId]
    )
    const [moved] = (await execTestSql(
      `SELECT admin_unit_id, ST_Distance(geom::geography, geom_public::geography) AS jarak_m
       FROM drought_reports WHERE id = $1::uuid`,
      [reportId]
    )) as { admin_unit_id: string | null; jarak_m: number }[]
    expect(moved.admin_unit_id).toBeNull()
    expect(moved.jarak_m).toBeLessThanOrEqual(75)
  })

  test('participatory_features: tipe geometri wajib sesuai kategori & catatan wajib saat menolak', async () => {
    await expect(
      insertFeature({
        kategori: 'lahan_terdampak',
        wkt: 'LINESTRING(110.29 -7.225, 110.295 -7.226)',
      })
    ).rejects.toThrow('tidak diizinkan')

    const id = await insertFeature({
      kategori: 'lahan_terdampak',
      wkt: 'POLYGON((110.29 -7.226,110.292 -7.226,110.292 -7.224,110.29 -7.224,110.29 -7.226))',
      dampak: 'tinggi',
    })

    await expect(
      execTestSql(
        `UPDATE participatory_features SET status_validasi = 'ditolak' WHERE id = $1::uuid`,
        [id]
      )
    ).rejects.toThrow('participatory_features_catatan_check')

    await execTestSql(
      `UPDATE participatory_features
       SET status_validasi = 'ditolak', catatan_validator = 'Lokasi di luar desa'
       WHERE id = $1::uuid`,
      [id]
    )

    await expect(
      insertFeature({
        kategori: 'lainnya',
        wkt: 'POLYGON((110.29 -7.226,110.292 -7.224,110.292 -7.226,110.29 -7.224,110.29 -7.226))',
      })
    ).rejects.toThrow('participatory_features_geom_check') // poligon self-intersect (ST_IsValid)

    // Geometri multi-bagian ditolak meski kategori "lainnya" mengizinkan titik/garis/poligon
    await expect(
      insertFeature({ kategori: 'lainnya', wkt: 'MULTIPOINT((110.29 -7.225),(110.291 -7.226))' })
    ).rejects.toThrow('tidak diizinkan')
  })

  test('media hanya boleh punya satu pemilik & status_history wajib tepat satu pemilik', async () => {
    const reportId = await insertReport({ userId: SEED_IDS.wargaUserId, lng: 110.29, lat: -7.225 })
    const [article] = (await execTestSql(
      `INSERT INTO articles (slug, judul) VALUES ('hemat-air', 'Hemat Air') RETURNING id`
    )) as { id: string }[]

    await expect(
      execTestSql(
        `INSERT INTO media (storage_key, mime, size_bytes, report_id, article_id)
         VALUES ('photos/x/a.jpg', 'image/jpeg', 1000, $1::uuid, $2::uuid)`,
        [reportId, article.id]
      )
    ).rejects.toThrow('media_single_owner_check')

    // Foto boleh belum ditautkan (diunggah dulu saat offline)
    await execTestSql(
      `INSERT INTO media (storage_key, mime, size_bytes) VALUES ('photos/x/b.jpg', 'image/jpeg', 1000)`
    )

    await expect(
      execTestSql(`INSERT INTO status_history (ke) VALUES ('diverifikasi')`)
    ).rejects.toThrow('status_history_single_owner_check')
  })
})

describe('Chapter 9 — Analisis Kesesuaian Partisipatif vs Ancaman & Ringkasan', () => {
  beforeEach(async () => {
    await resetTestDatabase()
    await seedDatabase()
    // Tes skema membuat dusun sendiri; dusun contoh dari seed dikosongkan agar tidak tumpang tindih
    await execTestSql(`DELETE FROM admin_units`)
  })

  test('hitung_kesesuaian_partisipatif mengikuti matriks SRS 4.9.1 dan mv_kesesuaian_per_dusun', async () => {
    // Layer ancaman: barat = rendah, timur = Tinggi (huruf besar sengaja untuk menguji normalisasi)
    const [layer] = (await execTestSql(
      `INSERT INTO spatial_layers (slug, name, layer_type, geometry_type, analysis_role)
       VALUES ('ancaman-kekeringan', 'Ancaman Kekeringan', 'vector_mvt', 'Polygon', 'ancaman')
       RETURNING id`
    )) as { id: string }[]
    await execTestSql(
      `INSERT INTO vector_features (layer_id, properties, geom) VALUES
        ($1::uuid, '{"nilai":0.2,"kelas":"rendah"}'::jsonb,
         ST_GeomFromText('POLYGON((110.28 -7.23,110.29 -7.23,110.29 -7.22,110.28 -7.22,110.28 -7.23))', 4326)),
        ($1::uuid, '{"nilai":0.9,"kelas":"Tinggi"}'::jsonb,
         ST_GeomFromText('POLYGON((110.29 -7.23,110.30 -7.23,110.30 -7.22,110.29 -7.22,110.29 -7.23))', 4326))`,
      [layer.id]
    )
    await execTestSql(
      `UPDATE app_settings SET value = to_jsonb($1::text) WHERE key = 'layer_ancaman_aktif'`,
      [layer.id]
    )
    await insertDusun('KMT-01')

    const underestimated = await insertFeature({
      kategori: 'kekurangan_air', wkt: 'POINT(110.285 -7.225)', dampak: 'tinggi', status: 'valid',
    })
    const perluVerifikasi = await insertFeature({
      kategori: 'lahan_terdampak',
      // 0,002° di zona rendah vs 0,007° di zona tinggi → kelas mayoritas = tinggi
      wkt: 'POLYGON((110.288 -7.226,110.297 -7.226,110.297 -7.224,110.288 -7.224,110.288 -7.226))',
      dampak: 'rendah', status: 'valid',
    })
    const sesuai = await insertFeature({
      kategori: 'kekurangan_air', wkt: 'POINT(110.295 -7.225)', dampak: 'tinggi', status: 'valid',
    })
    const bukanDampak = await insertFeature({
      kategori: 'sumber_air_baru', wkt: 'POINT(110.296 -7.226)', status: 'valid',
    })
    const tanpaDampak = await insertFeature({
      kategori: 'kekurangan_air', wkt: 'POINT(110.294 -7.227)', dampak: null,
    })

    const [first] = (await execTestSql(`SELECT hitung_kesesuaian_partisipatif() AS n`)) as {
      n: number
    }[]
    expect(first.n).toBe(4) // 4 fitur berubah; sumber_air_baru tetap NULL

    const rows = (await execTestSql(
      `SELECT id, hazard_class, kesesuaian, hazard_layer_id FROM participatory_features`
    )) as { id: string; hazard_class: string | null; kesesuaian: string | null; hazard_layer_id: string | null }[]
    const byId = new Map(rows.map((r) => [r.id, r]))

    expect(byId.get(underestimated)).toMatchObject({ hazard_class: 'rendah', kesesuaian: 'tidak_sesuai_underestimated', hazard_layer_id: layer.id })
    expect(byId.get(perluVerifikasi)).toMatchObject({ hazard_class: 'tinggi', kesesuaian: 'tidak_sesuai_perlu_verifikasi' })
    expect(byId.get(sesuai)).toMatchObject({ hazard_class: 'tinggi', kesesuaian: 'sesuai' })
    expect(byId.get(bukanDampak)).toMatchObject({ hazard_class: null, kesesuaian: null, hazard_layer_id: null })
    expect(byId.get(tanpaDampak)).toMatchObject({ hazard_class: 'tinggi', kesesuaian: null })

    // Dijalankan ulang tanpa perubahan data → tidak ada baris yang disentuh
    const [second] = (await execTestSql(`SELECT hitung_kesesuaian_partisipatif() AS n`)) as {
      n: number
    }[]
    expect(second.n).toBe(0)

    await execTestSql(`REFRESH MATERIALIZED VIEW mv_kesesuaian_per_dusun`)
    const [mv] = (await execTestSql(
      `SELECT total_dinilai, jumlah_sesuai, jumlah_underestimated, jumlah_perlu_verifikasi,
              persen_sesuai::float8 AS persen_sesuai
       FROM mv_kesesuaian_per_dusun WHERE kode = 'KMT-01'`
    )) as Record<string, number>[]
    expect(mv).toEqual({
      total_dinilai: 3,
      jumlah_sesuai: 1,
      jumlah_underestimated: 1,
      jumlah_perlu_verifikasi: 1,
      persen_sesuai: 33.3,
    })
  })

  test('priority_runs wajib published_at saat terbit & mv_dashboard merangkum data', async () => {
    const dusunId = await insertDusun('KMT-01')

    await expect(
      execTestSql(
        `INSERT INTO priority_runs (bobot, unit_level, metode_klasifikasi, status)
         VALUES ('{}'::jsonb, 'dusun', 'kuantil', 'terbit')`
      )
    ).rejects.toThrow('priority_runs_published_check')

    const [run] = (await execTestSql(
      `INSERT INTO priority_runs (bobot, unit_level, metode_klasifikasi, status, published_at)
       VALUES ('{"risiko":0.4}'::jsonb, 'dusun', 'kuantil', 'terbit', NOW()) RETURNING id`
    )) as { id: string }[]
    await execTestSql(
      `INSERT INTO priority_scores (run_id, admin_unit_id, komponen, skor, kelas)
       VALUES ($1::uuid, $2::uuid, '{"risiko":0.9}'::jsonb, 0.8125, 1)`,
      [run.id, dusunId]
    )
    await execTestSql(
      `INSERT INTO water_sources (kode, nama, jenis, kondisi_terkini, geom) VALUES
        ('SA001', 'Sumur Balai Desa', 'sumur_gali', 'baik', ST_SetSRID(ST_MakePoint(110.29, -7.225), 4326)),
        ('SA002', 'Mata Air Sendang', 'mata_air', 'kering', ST_SetSRID(ST_MakePoint(110.295, -7.226), 4326))`
    )
    await insertReport({ userId: SEED_IDS.wargaUserId, lng: 110.29, lat: -7.225, status: 'diverifikasi' })

    await execTestSql(`REFRESH MATERIALIZED VIEW CONCURRENTLY mv_dashboard`)
    const [dash] = (await execTestSql(`SELECT * FROM mv_dashboard`)) as Record<string, unknown>[]

    expect(dash.total_sumber_air).toBe(2)
    expect(dash.sumber_air_per_kondisi).toEqual({ baik: 1, kering: 1 })
    // Seed: 2 diverifikasi (awas, waspada), 1 ditindaklanjuti (siaga), 1 terkirim (waspada) + 1 laporan di atas
    expect(dash.laporan_per_status).toEqual({ diverifikasi: 3, ditindaklanjuti: 1, terkirim: 1 })
    expect(dash.laporan_per_keparahan).toEqual({ awas: 1, siaga: 2, waspada: 2 })
    expect(dash.wilayah_per_kelas_prioritas).toEqual({ '1': 1 })
    expect(dash.priority_run_id).toBe(run.id)
  })
})

describe('Chapter 9 — Row Level Security (diuji dengan akun API anggota kemitir_rw)', () => {
  beforeEach(async () => {
    await resetTestDatabase()
    await seedDatabase()
    // Tes skema membuat dusun sendiri; dusun contoh dari seed dikosongkan agar tidak tumpang tindih
    await execTestSql(`DELETE FROM admin_units`)
  })

  test('laporan & partisipatif: anon hanya melihat yang terverifikasi, warga melihat miliknya, admin melihat semua', async () => {
    // Seed sudah berisi 4 laporan milik warga contoh: 3 publik, 1 terkirim
    const [wargaB] = (await execTestSql(
      `INSERT INTO users (email, google_sub, name, role)
       VALUES ('b@kemitir.id', 'sub-b', 'Warga B', 'warga') RETURNING id`
    )) as { id: string }[]

    await insertReport({ userId: wargaB.id, lng: 110.29, lat: -7.225, status: 'terkirim' })
    await insertReport({ userId: SEED_IDS.wargaUserId, lng: 110.291, lat: -7.225, status: 'diverifikasi' })
    await insertReport({ userId: SEED_IDS.wargaUserId, lng: 110.292, lat: -7.225, status: 'terkirim' })
    await insertFeature({ kategori: 'kekurangan_air', wkt: 'POINT(110.29 -7.225)', dampak: 'sedang', status: 'valid' })
    await insertFeature({ kategori: 'kekurangan_air', wkt: 'POINT(110.291 -7.225)', dampak: 'sedang' })
    await execTestSql(
      `INSERT INTO articles (slug, judul, status, published_at) VALUES ('terbit', 'Terbit', 'terbit', NOW())`
    )
    await execTestSql(`INSERT INTO articles (slug, judul) VALUES ('draf', 'Draf')`)

    // getPgPool() = akun API sungguhan (bukan pemilik/superuser) → RLS benar-benar berlaku
    const counts = await getPgPool().begin(async (tx) => {
      const countAs = async (role: string, userId: string) => {
        await tx.unsafe(
          `SELECT set_config('app.user_role', $1, true), set_config('app.user_id', $2, true)`,
          [role, userId]
        )
        const [r] = (await tx.unsafe(
          `SELECT (SELECT COUNT(*)::int FROM drought_reports) AS laporan,
                  (SELECT COUNT(*)::int FROM participatory_features) AS partisipatif,
                  (SELECT COUNT(*)::int FROM articles) AS artikel`
        )) as { laporan: number; partisipatif: number; artikel: number }[]
        return r
      }
      return {
        anon: await countAs('anon', '00000000-0000-0000-0000-000000000000'),
        wargaB: await countAs('warga', wargaB.id),
        wargaSeed: await countAs('warga', SEED_IDS.wargaUserId),
        admin: await countAs('admin', SEED_IDS.adminUserId),
      }
    })

    // Publik: 3 seed + 1 baru = 4 laporan terverifikasi
    expect(counts.anon).toEqual({ laporan: 4, partisipatif: 1, artikel: 1 })
    // Warga B: 4 publik + 1 miliknya yang masih terkirim
    expect(counts.wargaB).toEqual({ laporan: 5, partisipatif: 1, artikel: 1 })
    // Warga contoh: seluruh 6 laporannya (yang terkirim juga) + fitur partisipatif miliknya
    expect(counts.wargaSeed).toEqual({ laporan: 6, partisipatif: 2, artikel: 1 })
    expect(counts.admin).toEqual({ laporan: 7, partisipatif: 2, artikel: 2 })
  })

  test('setiap migrasi tercatat di schema_migrations dan tidak dijalankan ulang', async () => {
    expect(await runMigrations()).toEqual([])

    const [counts] = (await execTestSql(
      `SELECT
         (SELECT COUNT(*)::int FROM schema_migrations) AS tercatat,
         (SELECT COUNT(*)::int FROM participatory_categories) AS kategori,
         (SELECT COUNT(*)::int FROM app_settings) AS pengaturan,
         (SELECT COUNT(*)::int FROM layer_groups) AS grup_layer`
    )) as { tercatat: number; kategori: number; pengaturan: number; grup_layer: number }[]

    expect(counts.tercatat).toBe(listMigrationFiles().length)
    expect(counts.kategori).toBe(8)
    expect(counts.pengaturan).toBe(7)
    expect(counts.grup_layer).toBe(8)
  })
})
