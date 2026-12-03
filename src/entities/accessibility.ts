export interface RoadClassSummary {
  kelas: string
  segmenCount: number
  totalPanjangM: number
  bisaMotorCount: number
}

export interface DusunWaterReachItem {
  adminUnitId: string
  kode: string
  nama: string
  nearestSourceNama: string | null
  nearestSourceJenis: string | null
  nearestSourceKondisi: string | null
  jarakMeter: number | null
  centroidLng: number
  centroidLat: number
}

export interface AccessibilityOverview {
  totalSegmenJalan: number
  totalPanjangKm: number
  bisaMotorPersen: number | null
  byKelas: RoadClassSummary[]
  jangkauanSumberAirPerDusun: DusunWaterReachItem[]
}
