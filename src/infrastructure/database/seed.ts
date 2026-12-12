import { config } from '../../config/env'
import { hashPassword } from '../../utils/crypto'
import type { GeoJsonGeometry } from '../../utils/geojson'
import { getOwnerPool } from './client'
import { runMigrations } from './migrate'

export const SEED_IDS = Object.freeze({
  adminUserId: '11111111-1111-4111-8111-111111111111',
  wargaUserId: '22222222-2222-4222-8222-222222222222',
  dusunLayerId: '33333333-3333-4333-8333-333333333333',
})

/** Akun warga contoh (login Google) — `sub` tiruan, tidak bisa dipakai login sungguhan. */
export const SEED_WARGA = Object.freeze({
  email: 'warga@kemitir.id',
  googleSub: 'seed-google-sub-warga-kemitir',
  name: 'Warga Contoh Kemitir',
  phone: '+6281200000001',
  /** Untuk mencoba login manual (email + kata sandi) di app saat development. */
  password: 'WargaKemitir2026!',
})

/**
 * Admin seed: login web dengan username + kata sandi. Kata sandi ini publik (repo GitHub), jadi hanya
 * untuk development/test; production memakai SEED_ADMIN_PASSWORD (lihat resolveSeedAdminPassword).
 */
export const SEED_ADMIN = Object.freeze({
  username: 'admin',
  password: 'AdminKemitir2026!',
})

interface SampleDusunFeature {
  properties: Record<string, unknown>
  geometry: GeoJsonGeometry
}

const SAMPLE_DUSUN_FEATURES: readonly SampleDusunFeature[] = [
  {
    properties: {
      kode_dusun: 'KMT-01',
      nama_dusun: 'Dusun Krajan Kemitir',
      status_kekeringan: 'siaga',
      jumlah_kk: 145,
    },
    geometry: {
      type: 'Polygon',
      coordinates: [
        [
          [110.285, -7.235],
          [110.298, -7.235],
          [110.298, -7.222],
          [110.285, -7.222],
          [110.285, -7.235],
        ],
      ],
    },
  },
  {
    properties: {
      kode_dusun: 'KMT-02',
      nama_dusun: 'Dusun Tegalsari Kemitir',
      status_kekeringan: 'awas',
      jumlah_kk: 118,
    },
    geometry: {
      type: 'Polygon',
      coordinates: [
        [
          [110.298, -7.235],
          [110.312, -7.235],
          [110.312, -7.222],
          [110.298, -7.222],
          [110.298, -7.235],
        ],
      ],
    },
  },
  {
    properties: {
      kode_dusun: 'KMT-03',
      nama_dusun: 'Dusun Lembah Kemitir',
      status_kekeringan: 'waspada',
      jumlah_kk: 96,
    },
    geometry: {
      type: 'Polygon',
      coordinates: [
        [
          [110.285, -7.222],
          [110.312, -7.222],
          [110.312, -7.208],
          [110.285, -7.208],
          [110.285, -7.222],
        ],
      ],
    },
  },
]

/** Laporan warga contoh: 3 sudah diverifikasi (publik), 1 masih menunggu verifikasi admin. */
const SAMPLE_REPORTS = [
  {
    id: '44444444-4444-4444-8444-444444444401',
    clientId: '55555555-5555-4555-8555-555555555501',
    jenisKondisi: 'sumber_air_kering',
    severity: 'awas',
    keterangan: 'Mata air Sendang Atas mengering, debit turun drastis sejak awal kemarau.',
    kkTerdampak: 40,
    status: 'diverifikasi',
    observedAt: '2026-10-18T08:30:00.000Z',
    lng: 110.304,
    lat: -7.228,
  },
  {
    id: '44444444-4444-4444-8444-444444444402',
    clientId: '55555555-5555-4555-8555-555555555502',
    jenisKondisi: 'air_sumur_habis',
    severity: 'siaga',
    keterangan: 'Sumur gali RT 03 kering, warga butuh kiriman tangki air bersih mingguan.',
    kkTerdampak: 24,
    status: 'ditindaklanjuti',
    observedAt: '2026-10-18T10:15:00.000Z',
    lng: 110.291,
    lat: -7.229,
  },
  {
    id: '44444444-4444-4444-8444-444444444403',
    clientId: '55555555-5555-4555-8555-555555555503',
    jenisKondisi: 'gagal_panen',
    severity: 'waspada',
    keterangan: 'Irigasi tersier Dusun Lembah menyusut, kelembapan tanah mulai turun.',
    kkTerdampak: 12,
    status: 'diverifikasi',
    observedAt: '2026-10-19T07:00:00.000Z',
    lng: 110.296,
    lat: -7.214,
  },
  {
    id: '44444444-4444-4444-8444-444444444404',
    clientId: '55555555-5555-4555-8555-555555555504',
    jenisKondisi: 'air_sumur_berkurang',
    severity: 'waspada',
    keterangan: 'Air sumur dekat balai desa mulai berkurang di pagi hari.',
    kkTerdampak: 5,
    status: 'terkirim',
    observedAt: '2026-10-19T09:45:00.000Z',
    lng: 110.289,
    lat: -7.225,
  },
] as const

/**
 * Mengisi database dengan data awal Desa Kemitir secara idempoten.
 * Dapat dipanggil berulang kali tanpa menduplikasi baris.
 */
/**
 * Kata sandi admin seed. Nilai contoh di atas sudah publik (repo GitHub), jadi di production wajib
 * dari SEED_ADMIN_PASSWORD.
 */
export function resolveSeedAdminPassword(nodeEnv: string, seedAdminPassword: string | undefined): string {
  if (nodeEnv !== 'production') return SEED_ADMIN.password
  if (!seedAdminPassword || seedAdminPassword.length < 12 || seedAdminPassword === SEED_ADMIN.password) {
    throw new Error(
      'SEED_ADMIN_PASSWORD wajib diisi di .env server (minimal 12 karakter, bukan kata sandi contoh) sebelum seed di production.'
    )
  }
  return seedAdminPassword
}

/**
 * Data contoh (akun warga contoh & laporan kekeringan palsu) hanya untuk development/test,
 * supaya tidak tampil di peta publik & dashboard desa sungguhan.
 */
export function includeDemoData(nodeEnv: string): boolean {
  return nodeEnv !== 'production'
}

export async function seedDatabase(): Promise<void> {
  const adminPassword = resolveSeedAdminPassword(config.NODE_ENV, config.SEED_ADMIN_PASSWORD)
  const demoData = includeDemoData(config.NODE_ENV)
  await runMigrations()

  const adminHash = await hashPassword(adminPassword)

  // Seed memakai akun pemilik (alat tim teknis, bukan jalur request API)
  const pool = getOwnerPool()
  await pool.begin(async (tx) => {
    await tx.unsafe(
      `SELECT set_config('app.user_id', $1, true), set_config('app.user_role', 'admin', true)`,
      [SEED_IDS.adminUserId]
    )

    await tx.unsafe(
      `INSERT INTO users (id, username, email, password_hash, name, role)
       VALUES ($1, $2, $3, $4, $5, 'admin')
       ON CONFLICT (email) DO UPDATE SET
         password_hash = CASE WHEN $6::boolean THEN users.password_hash ELSE EXCLUDED.password_hash END,
         username = EXCLUDED.username`,
      [
        SEED_IDS.adminUserId,
        SEED_ADMIN.username,
        'admin@kemitir.id',
        adminHash,
        'Admin GIS Kemitir',
        config.NODE_ENV === 'production',
      ]
    )
    if (demoData) {
      // Dusun warga contoh diisi setelah admin_units dibuat (lihat bawah)
      await tx.unsafe(
        `INSERT INTO users (id, email, google_sub, phone, password_hash, name, role, consent_at)
         VALUES ($1, $2, $3, $4, $5, $6, 'warga', NOW())
         ON CONFLICT (email) DO UPDATE SET phone = EXCLUDED.phone, password_hash = EXCLUDED.password_hash`,
        [
          SEED_IDS.wargaUserId,
          SEED_WARGA.email,
          SEED_WARGA.googleSub,
          SEED_WARGA.phone,
          await hashPassword(SEED_WARGA.password),
          SEED_WARGA.name,
        ]
      )
    } else {
      // Akun contoh dari seed lama (kata sandinya publik) dinonaktifkan bila masih ada
      await tx.unsafe(`UPDATE users SET is_active = false WHERE id = $1`, [SEED_IDS.wargaUserId])
    }

    await tx.unsafe(
      `INSERT INTO spatial_layers (
         id, slug, name, description, geometry_type,
         min_zoom, max_zoom, bbox, style_config, is_public, feature_count
       ) VALUES ($1, $2, $3, $4, 'Polygon', 0, 14, $5::text::jsonb, $6::text::jsonb, true, $7)
       ON CONFLICT (slug) DO UPDATE SET
         feature_count = EXCLUDED.feature_count,
         max_zoom = EXCLUDED.max_zoom,
         updated_at = NOW()`,
      [
        SEED_IDS.dusunLayerId,
        'batas-dusun-kemitir',
        'Batas Administrasi & Kerawanan Dusun Kemitir',
        'Peta poligon batas dusun beserta indikator status kekeringan di Desa Kemitir.',
        JSON.stringify([110.285, -7.235, 110.312, -7.208]),
        JSON.stringify({
          fillColorProp: 'status_kekeringan',
          fillOpacity: 0.45,
          strokeColor: '#1e293b',
        }),
        SAMPLE_DUSUN_FEATURES.length,
      ]
    )

    await tx.unsafe(`DELETE FROM vector_features WHERE layer_id = $1`, [SEED_IDS.dusunLayerId])
    for (const feat of SAMPLE_DUSUN_FEATURES) {
      await tx.unsafe(
        `INSERT INTO vector_features (layer_id, properties, geom)
         VALUES ($1, $2::text::jsonb, ST_SetSRID(ST_GeomFromGeoJSON($3), 4326))`,
        [SEED_IDS.dusunLayerId, JSON.stringify(feat.properties), JSON.stringify(feat.geometry)]
      )
    }

    // Dusun contoh sebagai unit wilayah (sebelum laporan: trigger mengisi admin_unit_id dari lokasi)
    for (const feat of SAMPLE_DUSUN_FEATURES) {
      await tx.unsafe(
        `INSERT INTO admin_units (kode, nama, level, jumlah_kk, geom)
         VALUES ($1, $2, 'dusun', $3, ST_Multi(ST_SetSRID(ST_GeomFromGeoJSON($4), 4326)))
         ON CONFLICT (kode) DO UPDATE SET nama = EXCLUDED.nama, geom = EXCLUDED.geom`,
        [
          feat.properties.kode_dusun,
          feat.properties.nama_dusun,
          feat.properties.jumlah_kk,
          JSON.stringify(feat.geometry),
        ]
      )
    }
    await tx.unsafe(
      `UPDATE users SET admin_unit_id = (SELECT id FROM admin_units WHERE kode = $2)
       WHERE id = $1 AND admin_unit_id IS NULL`,
      [SEED_IDS.wargaUserId, SAMPLE_DUSUN_FEATURES[0].properties.kode_dusun]
    )

    // Laporan contoh dimasukkan langsung dengan statusnya (akun pemilik melewati RLS)
    for (const r of demoData ? SAMPLE_REPORTS : []) {
      await tx.unsafe(
        `INSERT INTO drought_reports (
           id, client_id, user_id, jenis_kondisi, severity, keterangan, kk_terdampak, status,
           observed_at, geom
         ) VALUES (
           $1, $2, $3, $4, $5, $6, $7, $8, $9::timestamptz, ST_SetSRID(ST_MakePoint($10, $11), 4326)
         )
         ON CONFLICT (client_id) DO NOTHING`,
        [
          r.id,
          r.clientId,
          SEED_IDS.wargaUserId,
          r.jenisKondisi,
          r.severity,
          r.keterangan,
          r.kkTerdampak,
          r.status,
          r.observedAt,
          r.lng,
          r.lat,
        ]
      )

      // Riwayat status: terkirim (oleh warga) lalu tiap langkah verifikasi oleh admin
      const flow = ['terkirim', 'diverifikasi', 'ditindaklanjuti', 'selesai']
      const steps = flow.slice(0, flow.indexOf(r.status) + 1).map((ke, i) => ({
        dari: i === 0 ? null : flow[i - 1],
        ke,
        oleh: i === 0 ? SEED_IDS.wargaUserId : SEED_IDS.adminUserId,
        catatan: ke === 'ditindaklanjuti' ? 'Dropping air bersih dijadwalkan pekan ini.' : '',
      }))
      await tx.unsafe(
        `INSERT INTO status_history (report_id, dari, ke, oleh, catatan)
         SELECT $1::uuid, s.dari, s.ke, s.oleh::uuid, s.catatan
         FROM jsonb_to_recordset($2::text::jsonb) AS s(dari text, ke text, oleh text, catatan text)
         WHERE NOT EXISTS (SELECT 1 FROM status_history h WHERE h.report_id = $1::uuid)`,
        [r.id, JSON.stringify(steps)]
      )
    }

    await tx.unsafe(`REFRESH MATERIALIZED VIEW mv_drought_summaries`)
    await tx.unsafe(`REFRESH MATERIALIZED VIEW mv_dashboard`)
  })
}

if (import.meta.main) {
  seedDatabase()
    .then(() => {
      console.log('[SEED] Berhasil mengisi data awal Desa Kemitir.')
      process.exit(0)
    })
    .catch((err) => {
      console.error('[SEED ERROR]', err)
      process.exit(1)
    })
}
