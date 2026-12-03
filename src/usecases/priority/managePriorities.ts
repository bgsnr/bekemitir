import { ANON_RLS_CONTEXT, type RlsContext } from '../../entities/auth'
import {
  DEFAULT_PRIORITY_WEIGHTS,
  type PriorityOverview,
  type PriorityScoreItem,
  type PriorityWeights,
} from '../../entities/priority'
import { bumpDynamicTileVersion, PRIORITIES_LAYER_SLUG } from '../../infrastructure/cache/tileCache'
import { withPgRls } from '../../infrastructure/database/client'
import {
  findPublishedPriorityRun,
  queryDusunMetricsForPriority,
  savePriorityRun,
  type DusunRawMetricsRow,
} from '../../repositories/priority.repository'
import { refreshSummaryViews } from '../../repositories/summary.repository'

function normalizeWeights(raw: PriorityWeights): PriorityWeights {
  const sum = raw.risiko + raw.kondisi_sumber_air + raw.aksesibilitas + raw.partisipatif
  if (sum <= 0) return { ...DEFAULT_PRIORITY_WEIGHTS }
  return {
    risiko: Number((raw.risiko / sum).toFixed(4)),
    kondisi_sumber_air: Number((raw.kondisi_sumber_air / sum).toFixed(4)),
    aksesibilitas: Number((raw.aksesibilitas / sum).toFixed(4)),
    partisipatif: Number((raw.partisipatif / sum).toFixed(4)),
  }
}

function buildRekomendasi(kelas: 1 | 2 | 3 | 4, c: PriorityWeights): string {
  if (kelas === 1) {
    return 'Prioritas utama dropping air bersih terjadwal, penyediaan tandon darurat, dan audit sumber air dusun segera.'
  }
  if (kelas === 2) {
    return c.kondisi_sumber_air >= 0.5
      ? 'Perlu rehabilitasi sumur/mata air dusun, pengaturan gilir distribusi air, dan pemantauan mingguan.'
      : 'Siagakan distribusi cadangan air bersih dan verifikasi titik terdampak bersama ketua RT/dusun.'
  }
  if (kelas === 3) {
    return 'Edukasi penghematan air musim kemarau, pemeliharaan jaringan pipa/tandon, dan pemantauan berkala.'
  }
  return 'Kondisi relatif terkendali; lanjutkan pemantauan rutin sumber air dan pelaporan warga.'
}

function computeItemsFromRaw(
  rows: DusunRawMetricsRow[],
  weights: PriorityWeights
): PriorityScoreItem[] {
  const baseStatusScore: Record<string, number> = {
    awas: 0.9,
    siaga: 0.7,
    waspada: 0.45,
    normal: 0.15,
  }

  const items = rows.map((r) => {
    const statusKey = (r.status_kekeringan_dusun ?? '').toLowerCase()
    const baseRisk = baseStatusScore[statusKey] ?? 0.35
    const risiko = Number(Math.min(1, baseRisk + Number(r.severe_reports) * 0.1).toFixed(4))

    const totalWs = Number(r.total_water_sources)
    const badWs = Number(r.bad_water_sources)
    const kondisi_sumber_air = Number(
      (totalWs === 0 ? 0.65 : Math.min(1, badWs / totalWs)).toFixed(4)
    )

    const nearestM = r.nearest_water_m !== null ? Number(r.nearest_water_m) : null
    const aksesibilitas = Number(
      (nearestM === null ? 0.6 : Math.min(1, nearestM / 1500)).toFixed(4)
    )

    const partisipatif = Number(Math.min(1, Number(r.high_participatory) * 0.35).toFixed(4))

    const komponen: PriorityWeights = {
      risiko,
      kondisi_sumber_air,
      aksesibilitas,
      partisipatif,
    }

    const skor = Number(
      Math.min(
        1,
        Math.max(
          0,
          weights.risiko * komponen.risiko +
            weights.kondisi_sumber_air * komponen.kondisi_sumber_air +
            weights.aksesibilitas * komponen.aksesibilitas +
            weights.partisipatif * komponen.partisipatif
        )
      ).toFixed(4)
    )

    const kelas: 1 | 2 | 3 | 4 = skor >= 0.7 ? 1 : skor >= 0.5 ? 2 : skor >= 0.3 ? 3 : 4

    return {
      adminUnitId: r.admin_unit_id,
      kode: r.kode,
      nama: r.nama,
      jumlahKk: r.jumlah_kk !== null ? Number(r.jumlah_kk) : null,
      statusKekeringanDusun: r.status_kekeringan_dusun,
      komponen,
      skor,
      kelas,
      rekomendasi: buildRekomendasi(kelas, komponen),
      centroidLng: Number(r.centroid_lng),
      centroidLat: Number(r.centroid_lat),
    }
  })

  return items.sort((a, b) => a.kelas - b.kelas || b.skor - a.skor || a.kode.localeCompare(b.kode))
}

export async function getPriorityOverview(): Promise<PriorityOverview> {
  return withPgRls(ANON_RLS_CONTEXT, async (tx) => {
    const published = await findPublishedPriorityRun(tx)
    if (published) {
      return {
        runId: published.runId,
        status: 'terbit',
        bobot: published.bobot,
        defaultBobot: { ...DEFAULT_PRIORITY_WEIGHTS },
        metodeKlasifikasi: published.metodeKlasifikasi,
        catatan: published.catatan,
        publishedAt: published.publishedAt,
        items: published.items,
      }
    }

    const raw = await queryDusunMetricsForPriority(tx)
    const bobot = { ...DEFAULT_PRIORITY_WEIGHTS }
    return {
      runId: null,
      status: 'baseline_otomatis',
      bobot,
      defaultBobot: { ...DEFAULT_PRIORITY_WEIGHTS },
      metodeKlasifikasi: 'kuantil',
      catatan: 'Perhitungan dasar otomatis berdasarkan bobot standar KKN dan data dusun terkini.',
      publishedAt: null,
      items: computeItemsFromRaw(raw, bobot),
    }
  })
}

export async function calculatePriorities(
  params: {
    bobot: PriorityWeights
    mode: 'simulasi' | 'terbit'
    metodeKlasifikasi: 'natural_breaks' | 'kuantil'
    catatan: string
  },
  rls: RlsContext
): Promise<PriorityOverview> {
  const normalized = normalizeWeights(params.bobot)

  if (params.mode === 'simulasi') {
    return withPgRls(ANON_RLS_CONTEXT, async (tx) => {
      const raw = await queryDusunMetricsForPriority(tx)
      return {
        runId: null,
        status: 'simulasi',
        bobot: normalized,
        defaultBobot: { ...DEFAULT_PRIORITY_WEIGHTS },
        metodeKlasifikasi: params.metodeKlasifikasi,
        catatan: params.catatan || 'Hasil simulasi bobot sementara (belum diterbitkan).',
        publishedAt: null,
        items: computeItemsFromRaw(raw, normalized),
      }
    })
  }

  const saved = await withPgRls(rls, async (tx) => {
    const raw = await queryDusunMetricsForPriority(tx)
    const items = computeItemsFromRaw(raw, normalized)
    const res = await savePriorityRun(tx, {
      bobot: normalized,
      metodeKlasifikasi: params.metodeKlasifikasi,
      status: 'terbit',
      catatan: params.catatan || 'Diterbitkan oleh Admin Desa Kemitir.',
      createdBy: rls.userId!,
      items,
    })
    await refreshSummaryViews(tx)
    return { items, ...res }
  })

  bumpDynamicTileVersion(PRIORITIES_LAYER_SLUG)
  return {
    runId: saved.runId,
    status: 'terbit',
    bobot: normalized,
    defaultBobot: { ...DEFAULT_PRIORITY_WEIGHTS },
    metodeKlasifikasi: params.metodeKlasifikasi,
    catatan: params.catatan || 'Diterbitkan oleh Admin Desa Kemitir.',
    publishedAt: saved.publishedAt,
    items: saved.items,
  }
}
