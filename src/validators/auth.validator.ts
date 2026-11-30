import { z } from 'zod'

export const loginSchema = z.object({
  email: z.string().email().max(255),
  password: z.string().min(1).max(128),
  clientType: z.enum(['web', 'mobile']).optional(),
})

/** Login warga di app: ID token dari Google Sign-In + persetujuan kebijakan privasi. */
export const googleLoginSchema = z.object({
  idToken: z.string().min(20).max(4096),
  consent: z.literal(true, {
    error: 'Persetujuan kebijakan privasi wajib dicentang sebelum masuk dengan Google.',
  }),
})

/** Body opsional /refresh & /logout untuk klien mobile (web memakai cookie). */
export const refreshBodySchema = z.object({
  refreshToken: z.string().min(16).max(256).optional(),
})

/** Admin membuat akun admin lain (warga mendaftar sendiri lewat Google). */
export const createAdminSchema = z.object({
  email: z.string().email().max(255),
  password: z.string().min(8).max(128),
  name: z.string().min(2).max(120),
})
