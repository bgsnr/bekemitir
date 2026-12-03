import type { GeoJsonGeometry } from '../utils/geojson'

export const DAMPAK_PARTISIPATIF = ['rendah', 'sedang', 'tinggi'] as const
export type DampakPartisipatif = (typeof DAMPAK_PARTISIPATIF)[number]

export const STATUS_VALIDASI_PARTISIPATIF = [
  'draf',
  'menunggu_validasi',
  'valid',
  'perlu_revisi',
  'ditolak',
] as const
export type StatusValidasiPartisipatif = (typeof STATUS_VALIDASI_PARTISIPATIF)[number]

export const KESESUAIAN_ANCAMAN = [
  'sesuai',
  'tidak_sesuai_underestimated',
  'tidak_sesuai_perlu_verifikasi',
] as const
export type KesesuaianAncaman = (typeof KESESUAIAN_ANCAMAN)[number]

export interface ParticipatoryCategory {
  kode: string
  nama: string
  geometriDiizinkan: ('Point' | 'LineString' | 'Polygon')[]
  terkaitDampak: boolean
  ikon: string
  warna: string
  displayOrder: number
}

export interface ParticipatoryFeatureItem {
  id: string
  clientId: string
  categoryKode: string
  categoryNama: string
  categoryWarna: string
  keterangan: string
  dampak: DampakPartisipatif | null
  kkTerdampak: number | null
  statusValidasi: StatusValidasiPartisipatif
  catatanValidator: string | null
  hazardClass: 'rendah' | 'sedang' | 'tinggi' | null
  kesesuaian: KesesuaianAncaman | null
  adminUnitId: string | null
  dusunNama: string | null
  geometryType: 'Point' | 'LineString' | 'Polygon'
  geometry: GeoJsonGeometry
  centroidLng: number
  centroidLat: number
  photoKeys: string[]
  observedAt: string
  updatedAt: string
  reporterName: string | null
}

export interface DusunConcordanceItem {
  adminUnitId: string
  kode: string
  nama: string
  totalDinilai: number
  jumlahSesuai: number
  jumlahUnderestimated: number
  jumlahPerluVerifikasi: number
  persenSesuai: number | null
}

export interface CreateParticipatoryInput {
  clientId?: string
  categoryKode: string
  keterangan: string
  dampak?: DampakPartisipatif | null
  kkTerdampak?: number | null
  statusValidasi?: 'menunggu_validasi' | 'valid'
  observedAt?: string
  geometry: GeoJsonGeometry
}
