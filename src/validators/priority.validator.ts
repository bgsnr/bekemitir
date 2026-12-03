import { z } from 'zod'

export const calculatePrioritySchema = z.object({
  bobot: z.object({
    risiko: z.number().min(0).max(100),
    kondisi_sumber_air: z.number().min(0).max(100),
    aksesibilitas: z.number().min(0).max(100),
    partisipatif: z.number().min(0).max(100),
  }),
  mode: z.enum(['simulasi', 'terbit']).default('simulasi'),
  metodeKlasifikasi: z.enum(['natural_breaks', 'kuantil']).default('kuantil'),
  catatan: z.string().trim().max(500).default(''),
})
