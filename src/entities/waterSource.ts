export const JENIS_SUMBER_AIR = [
  'sumur_gali',
  'sumur_bor',
  'mata_air',
  'embung',
  'sungai',
  'tandon_pah',
  'pdam_pamsimas',
] as const
export type JenisSumberAir = (typeof JENIS_SUMBER_AIR)[number]

export const KONDISI_AIR = ['baik', 'berkurang', 'kering', 'rusak'] as const
export type KondisiAir = (typeof KONDISI_AIR)[number]

export const KUALITAS_AIR = ['jernih', 'keruh', 'berbau', 'berasa'] as const
export type KualitasAir = (typeof KUALITAS_AIR)[number]

export const AKSES_AIR = ['umum', 'pribadi'] as const
export type AksesAir = (typeof AKSES_AIR)[number]

export interface WaterSourceItem {
  id: string
  kode: string
  nama: string
  jenis: JenisSumberAir
  akses: AksesAir
  pengelola: string | null
  adminUnitId: string | null
  dusunNama: string | null
  kondisiHujan: KondisiAir | null
  kondisiKemarau: KondisiAir | null
  kondisiTerkini: KondisiAir | null
  debit: number | null
  kapasitas: number | null
  kualitas: KualitasAir | null
  kkPengguna: number | null
  jamAkses: string | null
  catatan: string
  surveiTerakhir: string | null
  lng: number
  lat: number
  updatedAt: string
}

export interface CreateWaterSourceInput {
  kode: string
  nama: string
  jenis: JenisSumberAir
  akses: AksesAir
  pengelola?: string | null
  kondisiHujan?: KondisiAir | null
  kondisiKemarau?: KondisiAir | null
  kondisiTerkini?: KondisiAir | null
  debit?: number | null
  kapasitas?: number | null
  kualitas?: KualitasAir | null
  kkPengguna?: number | null
  jamAkses?: string | null
  catatan?: string
  surveiTerakhir?: string | null
  lng: number
  lat: number
}

export interface UpdateWaterSourceInput {
  nama?: string
  jenis?: JenisSumberAir
  akses?: AksesAir
  pengelola?: string | null
  kondisiHujan?: KondisiAir | null
  kondisiKemarau?: KondisiAir | null
  kondisiTerkini?: KondisiAir | null
  debit?: number | null
  kapasitas?: number | null
  kualitas?: KualitasAir | null
  kkPengguna?: number | null
  jamAkses?: string | null
  catatan?: string
  surveiTerakhir?: string | null
  lng?: number
  lat?: number
}
