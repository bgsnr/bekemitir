import { z } from 'zod'
import { AKSES_AIR, JENIS_SUMBER_AIR, KONDISI_AIR, KUALITAS_AIR } from '../entities/waterSource'

export const listWaterSourcesQuerySchema = z.object({
  jenis: z.enum(JENIS_SUMBER_AIR).optional(),
  kondisi: z.enum(KONDISI_AIR).optional(),
  akses: z.enum(AKSES_AIR).optional(),
})

export const createWaterSourceSchema = z.object({
  kode: z.string().trim().regex(/^[A-Za-z0-9_-]{1,32}$/),
  nama: z.string().trim().min(2).max(160),
  jenis: z.enum(JENIS_SUMBER_AIR),
  akses: z.enum(AKSES_AIR).default('umum'),
  pengelola: z.string().trim().max(120).nullable().optional(),
  kondisiHujan: z.enum(KONDISI_AIR).nullable().optional(),
  kondisiKemarau: z.enum(KONDISI_AIR).nullable().optional(),
  kondisiTerkini: z.enum(KONDISI_AIR).nullable().optional(),
  debit: z.number().min(0).max(100000).nullable().optional(),
  kapasitas: z.number().min(0).max(10000000).nullable().optional(),
  kualitas: z.enum(KUALITAS_AIR).nullable().optional(),
  kkPengguna: z.number().int().min(0).max(100000).nullable().optional(),
  jamAkses: z.string().trim().max(120).nullable().optional(),
  catatan: z.string().trim().max(1000).default(''),
  surveiTerakhir: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  lng: z.number().min(-180).max(180),
  lat: z.number().min(-90).max(90),
})

export const updateWaterSourceSchema = createWaterSourceSchema.omit({ kode: true }).partial()
