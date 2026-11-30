export const ADMIN_UNIT_LEVELS = ['desa', 'dusun', 'rw', 'rt', 'grid'] as const
export type AdminUnitLevel = (typeof ADMIN_UNIT_LEVELS)[number]

/** Wilayah administrasi ringkas (tanpa geometri) untuk pilihan filter di web/app. */
export interface AdminUnitSummary {
  id: string
  kode: string
  nama: string
  level: AdminUnitLevel
  parentId: string | null
}
