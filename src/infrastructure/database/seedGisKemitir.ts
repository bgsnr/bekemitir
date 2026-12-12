import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type { RlsContext } from '../../entities/auth'
import type { ImportGeoJsonLayerInput } from '../../entities/layer'
import { clearAllTileCache } from '../cache/tileCache'
import { importGeoJsonLayer } from '../../usecases/layer/importGeoJsonLayer'
import { getOwnerPool } from './client'
import { SEED_IDS } from './seed'

interface CuratedGisSpec {
  fileName: string
  slug: string
  name: string
  description: string
  groupCode: string
  layerCode: string
  displayOrder: number
  defaultOpacity: number
  styleConfig: Record<string, unknown>
  metadata: Record<string, unknown>
  /** Komponen rumus risiko; klien menaruh selain 'risiko' di bagian "Detail analisis". */
  analysisRole: 'ancaman' | 'keterpaparan' | 'kerentanan' | 'kapasitas' | 'risiko'
}

// Hanya layer inti mitigasi kekeringan yang dimuat ke WebGIS.
// Sub-komponen antara Progeo (Kerentanan Ekonomi, Lingkungan, Sosial) tidak dimasukkan
// karena sudah teragregasi di dalam Hasil Kerentanan Keseluruhan & Hasil Resiko.
const LADANG_LABEL = 'Ladang & Kebun (belum dibagi per dusun)'

const CURATED_GIS_LAYERS: readonly CuratedGisSpec[] = [
  {
    fileName: 'Hasil Ancaman.geojson',
    slug: 'ancaman-kekeringan',
    name: 'Peta Ancaman Kekeringan',
    description:
      'Tingkat ancaman fisik kekeringan per RT/RW dan blok lahan Desa Kemitir (Tinggi, Sedang, Rendah).',
    groupCode: 'ancaman',
    layerCode: 'L-10',
    displayOrder: 22,
    defaultOpacity: 0.62,
    styleConfig: { fillColorProp: 'kelas', strokeColor: '#10271b' },
    metadata: { sumber: 'Tim GIS & Progeo KKN-T UNDIP 2026', unit: 'SLS BPS Desa Kemitir' },
    analysisRole: 'ancaman',
  },
  {
    fileName: 'Hasil Ketepaparan.geojson',
    slug: 'keterpaparan-kekeringan',
    name: 'Peta Keterpaparan Kekeringan',
    description:
      'Sebaran keterpaparan permukiman dan lahan pertanian terhadap bahaya kekeringan per RT/RW.',
    groupCode: 'risiko',
    layerCode: 'L-20',
    displayOrder: 24,
    defaultOpacity: 0.58,
    styleConfig: { fillColorProp: 'kelas', strokeColor: '#10271b' },
    metadata: { sumber: 'Tim GIS & Progeo KKN-T UNDIP 2026', unit: 'SLS BPS Desa Kemitir' },
    analysisRole: 'keterpaparan',
  },
  {
    fileName: 'Hasil Kerentanan Keseluruhan.geojson',
    slug: 'kerentanan-kekeringan',
    name: 'Peta Kerentanan Kekeringan',
    description:
      'Indeks gabungan kerentanan sosial, ekonomi, dan lingkungan per RT/RW Desa Kemitir.',
    groupCode: 'risiko',
    layerCode: 'L-21',
    displayOrder: 26,
    defaultOpacity: 0.58,
    styleConfig: { fillColorProp: 'kelas', strokeColor: '#10271b' },
    metadata: {
      sumber: 'Tim GIS & Progeo KKN-T UNDIP 2026',
      komponen: ['Sosial', 'Ekonomi', 'Lingkungan'],
    },
    analysisRole: 'kerentanan',
  },
  {
    fileName: 'Hasil Keapasitas.geojson',
    slug: 'kapasitas-desa',
    name: 'Peta Kapasitas Penanggulangan',
    description:
      'Kapasitas kesiapsiagaan dan daya dukung wilayah Desa Kemitir dalam menghadapi musim kemarau.',
    groupCode: 'risiko',
    layerCode: 'L-22',
    displayOrder: 28,
    defaultOpacity: 0.55,
    styleConfig: { fillColorProp: 'kelas', strokeColor: '#0f766e' },
    metadata: { sumber: 'Tim GIS & Progeo KKN-T UNDIP 2026', unit: 'SLS BPS Desa Kemitir' },
    analysisRole: 'kapasitas',
  },
  {
    fileName: 'Hasil Resiko.geojson',
    slug: 'risiko-kekeringan',
    name: 'Peta Risiko Kekeringan',
    description:
      'Skor dan kelas indeks risiko bencana kekeringan per RT/RW hasil sintesis ancaman, kerentanan, keterpaparan, dan kapasitas.',
    groupCode: 'risiko',
    layerCode: 'L-23',
    displayOrder: 30,
    defaultOpacity: 0.62,
    styleConfig: { fillColorProp: 'kelas', strokeColor: '#10271b' },
    metadata: { sumber: 'Tim GIS & Progeo KKN-T UNDIP 2026', unit: 'SLS BPS Desa Kemitir' },
    analysisRole: 'risiko',
  },
]

function resolveGisDirectory(): string {
  const candidates = [
    process.env.KEMITIR_GIS_DIR,
    resolve(import.meta.dir, '../../../GIS'),
    resolve(import.meta.dir, '../../../../../GIS'),
    resolve(process.cwd(), 'GIS'),
    resolve(process.cwd(), '../../GIS'),
  ].filter((p): p is string => Boolean(p))

  for (const dir of candidates) {
    if (existsSync(resolve(dir, 'Hasil Ancaman.geojson'))) return dir
  }
  throw new Error(
    `Folder GIS tidak ditemukan. Pastikan folder GIS berisi Hasil Ancaman.geojson (dicari di: ${candidates.join(', ')}).`
  )
}

export async function seedGisKemitir(): Promise<void> {
  const gisDir = resolveGisDirectory()
  const adminRls: RlsContext = { userId: SEED_IDS.adminUserId, role: 'admin' }

  const importedIds = new Map<string, string>()

  for (const spec of CURATED_GIS_LAYERS) {
    const filePath = resolve(gisDir, spec.fileName)
    const parsed = JSON.parse(readFileSync(filePath, 'utf8')) as ImportGeoJsonLayerInput['geojson']
    const res = await importGeoJsonLayer(
      {
        slug: spec.slug,
        name: spec.name,
        description: spec.description,
        groupCode: spec.groupCode,
        layerCode: spec.layerCode,
        displayOrder: spec.displayOrder,
        defaultOpacity: spec.defaultOpacity,
        styleConfig: spec.styleConfig,
        metadata: spec.metadata,
        geojson: parsed,
      },
      adminRls
    )
    if (res.status !== 'ok') {
      throw new Error(`Gagal mengimpor ${spec.fileName}: ${res.message}`)
    }
    importedIds.set(spec.slug, res.layer.id)
    console.log(
      `[seed:gis] Layer ${spec.slug} (${res.layer.featureCount} fitur) -> bbox ${JSON.stringify(res.layer.bbox)}`
    )
  }

  // Layer batas RT/RW (Peta Dasar) dari file batas SLS terbaru tim GIS; juga sumber poligon dusun di bawah
  const baseRtSource = JSON.parse(
    readFileSync(resolve(gisDir, 'BATASRTRWBARU.geojson'), 'utf8')
  ) as ImportGeoJsonLayerInput['geojson']
  const cleanRtGeoJson: ImportGeoJsonLayerInput['geojson'] = {
    crs: baseRtSource.crs,
    features: baseRtSource.features.map((f) => {
      const p = f.properties ?? {}
      return {
        geometry: f.geometry,
        properties: {
          idsls: p.idsls,
          nmsls: p.nmsls,
          nmdesa: p.nmdesa,
          nmkec: p.nmkec,
          nmkab: p.nmkab,
          Shape_Area: p.Shape_Area,
        },
      }
    }),
  }

  const rtLayerRes = await importGeoJsonLayer(
    {
      slug: 'batas-rt-rw-kemitir',
      name: 'Batas Wilayah RT/RW & Blok Lahan (BPS)',
      description:
        'Batas administrasi 14 RT (Dusun Kemitir & Dusun Ngoho) serta 4 blok ladang/kebun Desa Kemitir.',
      groupCode: 'peta_dasar',
      layerCode: 'L-02',
      displayOrder: 12,
      defaultOpacity: 0.9,
      // Merah: beda dari batas desa (ungu) dan dusun (garis putih, isian kuning/hijau)
      styleConfig: {
        outlineOnly: true,
        strokeColor: '#ef4444',
        strokeWidth: 1.5,
        strokeDasharray: [2, 1.5],
        labelProp: 'nmsls',
      },
      metadata: { sumber: 'BPS & Tim GIS KKN-T UNDIP 2026' },
      geojson: cleanRtGeoJson,
    },
    adminRls
  )
  if (rtLayerRes.status !== 'ok') {
    throw new Error(`Gagal membuat batas-rt-rw-kemitir: ${rtLayerRes.message}`)
  }

  // Garis batas desa resmi BIG. Gabungan SLS BPS meleset hingga 440 m di batas kabupaten
  // Semarang–Temanggung (Permendagri 5/2010), jadi garis luar desa diambil dari BIG.
  const desaSource = JSON.parse(
    readFileSync(resolve(gisDir, 'Batas Desa Kemitir (BIG).geojson'), 'utf8')
  ) as ImportGeoJsonLayerInput['geojson']
  const desaLayerRes = await importGeoJsonLayer(
    {
      slug: 'batas-desa-kemitir',
      name: 'Batas Desa Kemitir (BIG)',
      description:
        'Batas administrasi Desa Kemitir hasil delineasi batas desa 2017 yang disepakati (Badan Informasi Geospasial).',
      groupCode: 'peta_dasar',
      layerCode: 'L-01',
      // Di atas poligon tematik (≤ 30), di bawah jalan desa & titik (≥ 50)
      displayOrder: 40,
      defaultOpacity: 0.95,
      // outlineOnly: klien menggambar garis saja (tanpa isian) agar tidak menutupi layer tematik
      styleConfig: {
        outlineOnly: true,
        strokeColor: '#9333ea',
        strokeWidth: 3.5,
        strokeDasharray: [3, 1.5],
      },
      metadata: {
        sumber: 'Badan Informasi Geospasial, Batas Wilayah Desa/Kelurahan edisi 12 Juni 2026',
        status: 'Batas indikatif hasil delineasi batas desa 2017, disepakati',
      },
      geojson: {
        crs: desaSource.crs,
        features: desaSource.features.map((f) => {
          const p = f.properties ?? {}
          return {
            geometry: f.geometry,
            properties: {
              nama: `Desa ${String(p.NAMOBJ)}`,
              kecamatan: p.WADMKC,
              kabupaten: p.WADMKK,
              provinsi: p.WADMPR,
              kode_kemendagri: p.KDEPUM,
              kode_bps: p.KDEBPS,
              luas_ha: Math.round(Number(p.LUASWH) * 10000) / 100,
              status_batas: p.REMARK,
            },
          }
        }),
      },
    },
    adminRls
  )
  if (desaLayerRes.status !== 'ok') {
    throw new Error(`Gagal membuat batas-desa-kemitir: ${desaLayerRes.message}`)
  }

  const ancamanLayerId = importedIds.get('ancaman-kekeringan')!
  const pool = getOwnerPool()

  await pool.begin(async (tx) => {
    await tx.unsafe(
      `SELECT set_config('app.user_id', $1, true), set_config('app.user_role', 'admin', true)`,
      [SEED_IDS.adminUserId]
    )

    // Tandai komponen rumus risiko (kolom analysis_role) untuk pengelompokan daftar layer di klien
    await tx.unsafe(
      `UPDATE spatial_layers sl
       SET analysis_role = v.role, updated_at = NOW()
       FROM unnest($1::text[], $2::text[]) AS v(slug, role)
       WHERE sl.slug = v.slug`,
      [CURATED_GIS_LAYERS.map((s) => s.slug), CURATED_GIS_LAYERS.map((s) => s.analysisRole)]
    )

    // Desa Kemitir hanya punya 2 dusun. Bentuk keduanya dari penggabungan (ST_Union) poligon SLS BPS:
    // 1. DSN-NGOHO (8 RT pada RW 03 & RW 04: mayoritas ancaman & keterpaparan Tinggi -> status siaga)
    // 2. DSN-KEMITIR (6 RT pada RW 01 & RW 02: kerentanan Sedang-Tinggi, ancaman Rendah -> status waspada)
    // 4 blok ladang/kebun SLS belum diketahui masuk dusun mana, jadi tidak dimasukkan ke dusun mana pun;
    // titik di sana tercatat ke unit desa (DESA-KEMITIR) lewat fill_admin_unit_id.
    const dissolvedRows = (await tx.unsafe(
      `WITH grouped AS (
         SELECT
           CASE
             WHEN vf.properties->>'nmsls' ILIKE '%DUSUN NGOHO%' THEN 'DSN-NGOHO'
             ELSE 'DSN-KEMITIR'
           END AS kode,
           CASE
             WHEN vf.properties->>'nmsls' ILIKE '%DUSUN NGOHO%' THEN 'Dusun Ngoho'
             ELSE 'Dusun Kemitir'
           END AS nama,
           CASE
             WHEN vf.properties->>'nmsls' ILIKE '%DUSUN NGOHO%' THEN 'siaga'
             ELSE 'waspada'
           END AS status_kekeringan,
           CASE
             WHEN vf.properties->>'nmsls' ILIKE '%DUSUN NGOHO%' THEN '8 RT (RW 03 & RW 04)'
             ELSE '6 RT (RW 01 & RW 02)'
           END AS cakupan_wilayah,
           COUNT(*)::int AS jumlah_sls,
           ROUND(SUM((vf.properties->>'luas_ha')::numeric), 2) AS luas_ha,
           ST_Multi(ST_MakeValid(ST_Union(vf.geom))) AS geom
         FROM vector_features vf
         WHERE vf.layer_id = $1::uuid
           AND (vf.properties->>'nmsls' ILIKE '%DUSUN NGOHO%'
                OR vf.properties->>'nmsls' ILIKE '%DUSUN KEMITIR%')
         GROUP BY 1, 2, 3, 4
       )
       SELECT
         kode,
         nama,
         status_kekeringan,
         cakupan_wilayah,
         jumlah_sls,
         luas_ha::float8 AS luas_ha,
         ST_AsGeoJSON(geom) AS geom_json,
         ST_XMin(geom) AS min_lng,
         ST_YMin(geom) AS min_lat,
         ST_XMax(geom) AS max_lng,
         ST_YMax(geom) AS max_lat
       FROM grouped
       ORDER BY kode`,
      [rtLayerRes.layer.id]
    )) as {
      kode: string
      nama: string
      status_kekeringan: string
      cakupan_wilayah: string
      jumlah_sls: number
      luas_ha: number
      geom_json: string
      min_lng: number
      min_lat: number
      max_lng: number
      max_lat: number
    }[]

    // 4 blok ladang/kebun ikut digambar (abu-abu) di layer dusun agar jelas belum dibagi, tapi bukan unit dusun
    const ladangRows = (await tx.unsafe(
      `SELECT
         ROUND(SUM((vf.properties->>'luas_ha')::numeric), 2)::float8 AS luas_ha,
         ST_AsGeoJSON(ST_Multi(ST_MakeValid(ST_Union(vf.geom)))) AS geom_json,
         ST_XMin(ST_Extent(vf.geom)) AS min_lng,
         ST_YMin(ST_Extent(vf.geom)) AS min_lat,
         ST_XMax(ST_Extent(vf.geom)) AS max_lng,
         ST_YMax(ST_Extent(vf.geom)) AS max_lat
       FROM vector_features vf
       WHERE vf.layer_id = $1::uuid
         AND vf.properties->>'nmsls' NOT ILIKE '%DUSUN %'
       HAVING COUNT(*) > 0`,
      [rtLayerRes.layer.id]
    )) as {
      luas_ha: number
      geom_json: string
      min_lng: number
      min_lat: number
      max_lng: number
      max_lat: number
    }[]

    const bboxRows = [...dissolvedRows, ...ladangRows]
    const dusunBbox: [number, number, number, number] = [
      Number(Math.min(...bboxRows.map((r) => Number(r.min_lng))).toFixed(6)),
      Number(Math.min(...bboxRows.map((r) => Number(r.min_lat))).toFixed(6)),
      Number(Math.max(...bboxRows.map((r) => Number(r.max_lng))).toFixed(6)),
      Number(Math.max(...bboxRows.map((r) => Number(r.max_lat))).toFixed(6)),
    ]

    // Perbarui layer batas-dusun-kemitir dengan geometri asli Desa Kemitir
    const dusunLayerRows = (await tx.unsafe(
      `INSERT INTO spatial_layers (
         id, slug, name, description, group_code, layer_code, display_order, default_opacity,
         geometry_type, min_zoom, max_zoom, bbox, style_config, is_public, feature_count
       ) VALUES (
         $1::uuid, 'batas-dusun-kemitir', 'Batas Wilayah Dusun',
         'Wilayah Dusun Ngoho dan Dusun Kemitir (penyatuan poligon SLS BPS per RT), plus blok ladang/kebun yang belum dibagi per dusun.',
         'peta_dasar', 'L-01', 10, 0.9,
         'MultiPolygon', 0, 14, $2::text::jsonb, $3::text::jsonb, true, $4
       )
       ON CONFLICT (slug) DO UPDATE SET
         name = EXCLUDED.name,
         description = EXCLUDED.description,
         group_code = EXCLUDED.group_code,
         layer_code = EXCLUDED.layer_code,
         display_order = EXCLUDED.display_order,
         default_opacity = EXCLUDED.default_opacity,
         geometry_type = 'MultiPolygon',
         bbox = EXCLUDED.bbox,
         style_config = EXCLUDED.style_config,
         feature_count = EXCLUDED.feature_count,
         updated_at = NOW()
       RETURNING id`,
      [
        SEED_IDS.dusunLayerId,
        JSON.stringify(dusunBbox),
        // Isian tipis per dusun (fillColors menurut labelProp) + garis putih agar kontras di citra satelit
        JSON.stringify({
          outlineOnly: true,
          strokeColor: '#ffffff',
          strokeWidth: 2.5,
          labelProp: 'nama_dusun',
          fillColors: {
            'Dusun Kemitir': '#facc15',
            'Dusun Ngoho': '#22c55e',
            [LADANG_LABEL]: '#9ca3af',
          },
        }),
        dissolvedRows.length + ladangRows.length,
      ]
    )) as { id: string }[]
    const dusunLayerId = dusunLayerRows[0]!.id

    await tx.unsafe(`DELETE FROM vector_features WHERE layer_id = $1::uuid`, [dusunLayerId])
    for (const row of dissolvedRows) {
      await tx.unsafe(
        `INSERT INTO vector_features (layer_id, properties, geom)
         VALUES ($1::uuid, $2::text::jsonb, ST_SetSRID(ST_GeomFromGeoJSON($3), 4326))`,
        [
          dusunLayerId,
          JSON.stringify({
            kode_dusun: row.kode,
            nama_dusun: row.nama,
            status_kekeringan: row.status_kekeringan,
            cakupan_wilayah: row.cakupan_wilayah,
            luas_ha: Number(row.luas_ha),
          }),
          row.geom_json,
        ]
      )
    }
    for (const row of ladangRows) {
      await tx.unsafe(
        `INSERT INTO vector_features (layer_id, properties, geom)
         VALUES ($1::uuid, $2::text::jsonb, ST_SetSRID(ST_GeomFromGeoJSON($3), 4326))`,
        [
          dusunLayerId,
          JSON.stringify({
            nama_dusun: LADANG_LABEL,
            cakupan_wilayah: 'Ladang Gumuk Pencu, Kebun Sekencur, Kebun Salaran, Ladang Setuking',
            keterangan: 'Belum dibagi per dusun; menunggu konfirmasi perangkat desa',
            luas_ha: Number(row.luas_ha),
          }),
          row.geom_json,
        ]
      )
    }

    // Unit desa dari batas BIG: induk kedua dusun sekaligus cadangan untuk titik di luar dusun
    // (blok ladang/kebun dan potongan barat yang tidak tercakup SLS)
    const desaUnitRows = (await tx.unsafe(
      `INSERT INTO admin_units (kode, nama, level, geom)
       SELECT 'DESA-KEMITIR', 'Desa Kemitir', 'desa', ST_Multi(ST_Union(vf.geom))
       FROM vector_features vf
       WHERE vf.layer_id = $1::uuid
       ON CONFLICT (kode) DO UPDATE SET nama = EXCLUDED.nama, geom = EXCLUDED.geom
       RETURNING id`,
      [desaLayerRes.layer.id]
    )) as { id: string }[]
    const desaUnitId = desaUnitRows[0]!.id

    for (const row of dissolvedRows) {
      await tx.unsafe(
        `INSERT INTO admin_units (kode, nama, level, parent_id, jumlah_kk, geom)
         VALUES ($1, $2, 'dusun', $4::uuid, NULL, ST_Multi(ST_SetSRID(ST_GeomFromGeoJSON($3), 4326)))
         ON CONFLICT (kode) DO UPDATE SET
           nama = EXCLUDED.nama,
           parent_id = EXCLUDED.parent_id,
           jumlah_kk = NULL,
           geom = EXCLUDED.geom`,
        [row.kode, row.nama, row.geom_json, desaUnitId]
      )
    }

    // Hapus unit lama: kotak sintetis KMT-01..03 dan "Kawasan Ladang & Kebun" yang dulu dianggap dusun.
    // FK ON DELETE SET NULL mengosongkan admin_unit_id; baris berlokasi lalu diisi ulang di bawah.
    await tx.unsafe(`DELETE FROM priority_runs`)
    await tx.unsafe(`DELETE FROM admin_units WHERE kode = ANY($1::text[])`, [
      ['KMT-01', 'KMT-02', 'KMT-03', 'KWS-LADANG'],
    ])
    // Trigger fill_admin_unit_id mengisi unit terkecil yang memuat lokasi (dusun, atau desa sebagai cadangan)
    await tx.unsafe(
      `UPDATE drought_reports SET admin_unit_id = NULL WHERE admin_unit_id IS NULL AND geom IS NOT NULL`
    )
    await tx.unsafe(
      `UPDATE water_sources SET admin_unit_id = NULL WHERE admin_unit_id IS NULL AND geom IS NOT NULL`
    )
    await tx.unsafe(
      `UPDATE participatory_features SET admin_unit_id = NULL WHERE admin_unit_id IS NULL AND geom IS NOT NULL`
    )

    await tx.unsafe(
      `UPDATE users
       SET admin_unit_id = (SELECT id FROM admin_units WHERE kode = 'DSN-KEMITIR' LIMIT 1)
       WHERE id = $1::uuid`,
      [SEED_IDS.wargaUserId]
    )

    // Pindahkan 4 laporan contoh bawaan seed ke titik koordinat nyata di dalam Desa Kemitir
    const relocatedSampleReports: readonly {
      id: string
      lng: number
      lat: number
      ket: string
    }[] = [
      {
        id: '44444444-4444-4444-8444-444444444401',
        lng: 110.27082,
        lat: -7.2275,
        ket: 'Debit mata air warga di RT 03 RW 03 Dusun Ngoho menyusut tajam sejak puncak kemarau.',
      },
      {
        id: '44444444-4444-4444-8444-444444444402',
        lng: 110.27443,
        lat: -7.22915,
        ket: 'Sumur warga RT 01 RW 03 Dusun Ngoho mengering, membutuhkan giliran suplai tandon air bersih.',
      },
      {
        id: '44444444-4444-4444-8444-444444444403',
        lng: 110.26761,
        lat: -7.22388,
        ket: 'Kelembapan lahan pertanian di blok Ladang Setuking menurun pada musim kemarau.',
      },
      {
        id: '44444444-4444-4444-8444-444444444404',
        lng: 110.28384,
        lat: -7.22663,
        ket: 'Air sumur dekat permukiman RT 02 RW 02 Dusun Kemitir mulai surut pada pagi hari.',
      },
    ]

    for (const r of relocatedSampleReports) {
      await tx.unsafe(
        `UPDATE drought_reports
         SET geom = ST_SetSRID(ST_MakePoint($2, $3), 4326),
             keterangan = $4,
             admin_unit_id = NULL
         WHERE id = $1::uuid`,
        [r.id, r.lng, r.lat, r.ket]
      )
    }

    // Daftarkan layer ancaman aktif untuk perhitungan kesesuaian peta partisipatif
    await tx.unsafe(
      `INSERT INTO app_settings (key, value, keterangan)
       VALUES ('layer_ancaman_aktif', to_jsonb($1::text), 'UUID layer ancaman kekeringan aktif')
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
      [ancamanLayerId]
    )
    await tx.unsafe(`SELECT hitung_kesesuaian_partisipatif(NULL)`)

    // Pusatkan kamera peta default tepat di tengah wilayah Desa Kemitir (Ngoho - Kemitir)
    await tx.unsafe(
      `UPDATE map_settings
       SET default_center = '[110.2795, -7.2265]'::jsonb,
           default_zoom = 14.10,
           updated_at = NOW()
       WHERE id = 'default'`
    )

    // Selaraskan slug preset multi-layer dengan slug layer aktif WebGIS
    await tx.unsafe(
      `UPDATE overlay_presets
       SET layers_config = '[{"layerSlug":"ancaman-kekeringan","opacity":0.62,"order":1},{"layerSlug":"keterpaparan-kekeringan","opacity":0.55,"order":2},{"layerSlug":"sumber-air","opacity":1.0,"order":3},{"layerSlug":"partisipatif","opacity":1.0,"order":4}]'::jsonb,
           updated_at = NOW()
       WHERE slug = 'ancaman-keterpaparan-air-partisipatif'`
    )
    await tx.unsafe(
      `UPDATE overlay_presets
       SET layers_config = '[{"layerSlug":"risiko-kekeringan","opacity":0.62,"order":1},{"layerSlug":"prioritas-dusun","opacity":0.65,"order":2}]'::jsonb,
           updated_at = NOW()
       WHERE slug = 'risiko-dan-prioritas'`
    )

    await tx.unsafe(`REFRESH MATERIALIZED VIEW mv_drought_summaries`)
    await tx.unsafe(`REFRESH MATERIALIZED VIEW mv_dashboard`)
    await tx.unsafe(`REFRESH MATERIALIZED VIEW mv_kesesuaian_per_dusun`)
  })

  clearAllTileCache()
  console.log('[seed:gis] Integrasi layer spasial Desa Kemitir selesai.')
}

if (import.meta.main) {
  seedGisKemitir()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('[seed:gis] Gagal:', err)
      process.exit(1)
    })
}
