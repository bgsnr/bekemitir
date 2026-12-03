export interface PriorityWeights {
  risiko: number
  kondisi_sumber_air: number
  aksesibilitas: number
  partisipatif: number
}

export const DEFAULT_PRIORITY_WEIGHTS: PriorityWeights = Object.freeze({
  risiko: 0.35,
  kondisi_sumber_air: 0.25,
  aksesibilitas: 0.2,
  partisipatif: 0.2,
})

export interface PriorityScoreItem {
  adminUnitId: string
  kode: string
  nama: string
  jumlahKk: number | null
  statusKekeringanDusun: string | null
  komponen: PriorityWeights
  skor: number
  kelas: 1 | 2 | 3 | 4
  rekomendasi: string
  centroidLng: number
  centroidLat: number
}

export interface PriorityOverview {
  runId: string | null
  status: 'terbit' | 'simulasi' | 'baseline_otomatis'
  bobot: PriorityWeights
  defaultBobot: PriorityWeights
  metodeKlasifikasi: 'natural_breaks' | 'kuantil'
  catatan: string
  publishedAt: string | null
  items: PriorityScoreItem[]
}
