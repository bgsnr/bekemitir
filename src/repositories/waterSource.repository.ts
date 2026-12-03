import type { SQL } from 'bun'
import type {
  AksesAir,
  CreateWaterSourceInput,
  JenisSumberAir,
  KondisiAir,
  KualitasAir,
  UpdateWaterSourceInput,
  WaterSourceItem,
} from '../entities/waterSource'

interface WaterSourceRow {
  id: string
  kode: string
  nama: string
  jenis: JenisSumberAir
  akses: AksesAir
  pengelola: string | null
  admin_unit_id: string | null
  dusun_nama: string | null
  kondisi_hujan: KondisiAir | null
  kondisi_kemarau: KondisiAir | null
  kondisi_terkini: KondisiAir | null
  debit: string | number | null
  kapasitas: string | number | null
  kualitas: KualitasAir | null
  kk_pengguna: number | null
  jam_akses: string | null
  catatan: string
  survei_terakhir: string | Date | null
  lng: number
  lat: number
  updated_at: string | Date
}

function mapRow(r: WaterSourceRow): WaterSourceItem {
  const survei =
    r.survei_terakhir instanceof Date
      ? r.survei_terakhir.toISOString().slice(0, 10)
      : r.survei_terakhir
        ? String(r.survei_terakhir).slice(0, 10)
        : null
  return {
    id: r.id,
    kode: r.kode,
    nama: r.nama,
    jenis: r.jenis,
    akses: r.akses,
    pengelola: r.pengelola,
    adminUnitId: r.admin_unit_id,
    dusunNama: r.dusun_nama,
    kondisiHujan: r.kondisi_hujan,
    kondisiKemarau: r.kondisi_kemarau,
    kondisiTerkini: r.kondisi_terkini,
    debit: r.debit !== null ? Number(r.debit) : null,
    kapasitas: r.kapasitas !== null ? Number(r.kapasitas) : null,
    kualitas: r.kualitas,
    kkPengguna: r.kk_pengguna !== null ? Number(r.kk_pengguna) : null,
    jamAkses: r.jam_akses,
    catatan: r.catatan,
    surveiTerakhir: survei,
    lng: Number(r.lng),
    lat: Number(r.lat),
    updatedAt: r.updated_at instanceof Date ? r.updated_at.toISOString() : String(r.updated_at),
  }
}

export async function findWaterSources(
  db: SQL,
  filter: { jenis?: JenisSumberAir; kondisi?: KondisiAir; akses?: AksesAir }
): Promise<WaterSourceItem[]> {
  const rows = (await db.unsafe(
    `SELECT
       ws.id, ws.kode, ws.nama, ws.jenis, ws.akses, ws.pengelola,
       ws.admin_unit_id, au.nama AS dusun_nama,
       ws.kondisi_hujan, ws.kondisi_kemarau, ws.kondisi_terkini,
       ws.debit, ws.kapasitas, ws.kualitas, ws.kk_pengguna, ws.jam_akses,
       ws.catatan, ws.survei_terakhir, ws.updated_at,
       ST_X(ws.geom) AS lng, ST_Y(ws.geom) AS lat
     FROM water_sources ws
     LEFT JOIN admin_units au ON au.id = ws.admin_unit_id
     WHERE ws.deleted_at IS NULL
       AND ($1::text IS NULL OR ws.jenis = $1)
       AND ($2::text IS NULL OR ws.kondisi_terkini = $2)
       AND ($3::text IS NULL OR ws.akses = $3)
     ORDER BY ws.kode ASC
     LIMIT 1000`, // shortcut: batas keras tanpa paginasi, cukup untuk 1 desa; tambah paginasi bila sumber air > 1000
    [filter.jenis ?? null, filter.kondisi ?? null, filter.akses ?? null]
  )) as WaterSourceRow[]
  return rows.map(mapRow)
}

export async function insertWaterSource(
  db: SQL,
  input: CreateWaterSourceInput,
  createdBy: string
): Promise<WaterSourceItem> {
  const rows = (await db.unsafe(
    `WITH inserted AS (
       INSERT INTO water_sources (
         kode, nama, jenis, akses, pengelola,
         kondisi_hujan, kondisi_kemarau, kondisi_terkini,
         debit, kapasitas, kualitas, kk_pengguna, jam_akses,
         catatan, survei_terakhir, created_by, geom
       ) VALUES (
         $1, $2, $3, $4, $5,
         $6, $7, $8,
         $9, $10, $11, $12, $13,
         $14, $15::date, $16::uuid, ST_SetSRID(ST_MakePoint($17, $18), 4326)
       )
       RETURNING *
     )
     SELECT
       i.id, i.kode, i.nama, i.jenis, i.akses, i.pengelola,
       i.admin_unit_id, au.nama AS dusun_nama,
       i.kondisi_hujan, i.kondisi_kemarau, i.kondisi_terkini,
       i.debit, i.kapasitas, i.kualitas, i.kk_pengguna, i.jam_akses,
       i.catatan, i.survei_terakhir, i.updated_at,
       ST_X(i.geom) AS lng, ST_Y(i.geom) AS lat
     FROM inserted i
     LEFT JOIN admin_units au ON au.id = i.admin_unit_id`,
    [
      input.kode,
      input.nama,
      input.jenis,
      input.akses,
      input.pengelola ?? null,
      input.kondisiHujan ?? null,
      input.kondisiKemarau ?? null,
      input.kondisiTerkini ?? null,
      input.debit ?? null,
      input.kapasitas ?? null,
      input.kualitas ?? null,
      input.kkPengguna ?? null,
      input.jamAkses ?? null,
      input.catatan ?? '',
      input.surveiTerakhir ?? null,
      createdBy,
      input.lng,
      input.lat,
    ]
  )) as WaterSourceRow[]
  return mapRow(rows[0]!)
}

export async function updateWaterSourceById(
  db: SQL,
  id: string,
  patch: UpdateWaterSourceInput
): Promise<WaterSourceItem | null> {
  const rows = (await db.unsafe(
    `WITH updated AS (
       UPDATE water_sources SET
         nama = COALESCE($2, nama),
         jenis = COALESCE($3, jenis),
         akses = COALESCE($4, akses),
         pengelola = CASE WHEN $5::boolean THEN $6 ELSE pengelola END,
         kondisi_hujan = CASE WHEN $7::boolean THEN $8 ELSE kondisi_hujan END,
         kondisi_kemarau = CASE WHEN $9::boolean THEN $10 ELSE kondisi_kemarau END,
         kondisi_terkini = CASE WHEN $11::boolean THEN $12 ELSE kondisi_terkini END,
         debit = CASE WHEN $13::boolean THEN $14::numeric ELSE debit END,
         kapasitas = CASE WHEN $15::boolean THEN $16::numeric ELSE kapasitas END,
         kualitas = CASE WHEN $17::boolean THEN $18 ELSE kualitas END,
         kk_pengguna = CASE WHEN $19::boolean THEN $20::int ELSE kk_pengguna END,
         jam_akses = CASE WHEN $21::boolean THEN $22 ELSE jam_akses END,
         catatan = COALESCE($23, catatan),
         survei_terakhir = CASE WHEN $24::boolean THEN $25::date ELSE survei_terakhir END,
         geom = CASE
           WHEN $26::double precision IS NOT NULL AND $27::double precision IS NOT NULL
           THEN ST_SetSRID(ST_MakePoint($26, $27), 4326)
           ELSE geom
         END
       WHERE id = $1::uuid AND deleted_at IS NULL
       RETURNING *
     )
     SELECT
       u.id, u.kode, u.nama, u.jenis, u.akses, u.pengelola,
       u.admin_unit_id, au.nama AS dusun_nama,
       u.kondisi_hujan, u.kondisi_kemarau, u.kondisi_terkini,
       u.debit, u.kapasitas, u.kualitas, u.kk_pengguna, u.jam_akses,
       u.catatan, u.survei_terakhir, u.updated_at,
       ST_X(u.geom) AS lng, ST_Y(u.geom) AS lat
     FROM updated u
     LEFT JOIN admin_units au ON au.id = u.admin_unit_id`,
    [
      id,
      patch.nama ?? null,
      patch.jenis ?? null,
      patch.akses ?? null,
      'pengelola' in patch,
      patch.pengelola ?? null,
      'kondisiHujan' in patch,
      patch.kondisiHujan ?? null,
      'kondisiKemarau' in patch,
      patch.kondisiKemarau ?? null,
      'kondisiTerkini' in patch,
      patch.kondisiTerkini ?? null,
      'debit' in patch,
      patch.debit ?? null,
      'kapasitas' in patch,
      patch.kapasitas ?? null,
      'kualitas' in patch,
      patch.kualitas ?? null,
      'kkPengguna' in patch,
      patch.kkPengguna ?? null,
      'jamAkses' in patch,
      patch.jamAkses ?? null,
      patch.catatan ?? null,
      'surveiTerakhir' in patch,
      patch.surveiTerakhir ?? null,
      patch.lng ?? null,
      patch.lat ?? null,
    ]
  )) as WaterSourceRow[]
  return rows[0] ? mapRow(rows[0]) : null
}

export async function softDeleteWaterSource(db: SQL, id: string): Promise<boolean> {
  const rows = (await db.unsafe(
    `UPDATE water_sources SET deleted_at = NOW()
     WHERE id = $1::uuid AND deleted_at IS NULL
     RETURNING id`,
    [id]
  )) as { id: string }[]
  return rows.length > 0
}
