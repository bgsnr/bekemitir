import { z } from 'zod'

const passwordSchema = z.string().min(8, 'Kata sandi minimal 8 karakter.').max(128)
const idTokenSchema = z.string().min(20).max(4096)

/** Nomor HP Indonesia: 08…, 628…, atau +628… (spasi/tanda hubung diabaikan) → disimpan `+628…`. */
export const phoneSchema = z
  .string()
  .max(24)
  .transform((v) => v.replace(/[\s-]/g, ''))
  .pipe(z.string().regex(/^(\+62|62|0)8[0-9]{7,12}$/, 'Nomor HP tidak valid (contoh: 081234567890).'))
  .transform((v) => `+62${v.replace(/^(\+62|62|0)/, '')}`)

const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9._-]{3,32}$/, 'Username 3–32 karakter: huruf kecil, angka, titik, garis bawah, atau tanda hubung.')

/** POST /auth/login — admin, hanya web (cookie). */
export const adminLoginSchema = z.object({
  username: z.string().trim().toLowerCase().min(1).max(32),
  password: z.string().min(1).max(128),
})

/** POST /auth/warga/login — warga di app dengan email Google + kata sandi. */
export const wargaLoginSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(255),
  password: z.string().min(1).max(128),
})

/** POST /auth/google — warga yang sudah terdaftar masuk dengan ID token Google. */
export const googleLoginSchema = z.object({
  idToken: idTokenSchema,
})

/** POST /auth/register — registrasi warga: Google + data diri, semua wajib (FR-AUTH-01). */
export const registerSchema = z.object({
  idToken: idTokenSchema,
  name: z.string().trim().min(2).max(120),
  phone: phoneSchema,
  password: passwordSchema,
  adminUnitId: z.string().uuid(),
  consent: z.literal(true, {
    error: 'Persetujuan kebijakan privasi wajib dicentang.',
  }),
})

/** Body opsional /refresh & /logout untuk klien mobile (web memakai cookie). */
export const refreshBodySchema = z.object({
  refreshToken: z.string().min(16).max(256).optional(),
})

/** POST /auth/users — admin membuat akun admin lain. */
export const createAdminSchema = z.object({
  username: usernameSchema,
  password: passwordSchema,
  name: z.string().trim().min(2).max(120),
})

/** PATCH /auth/me — ubah profil sendiri (minimal satu field). */
export const updateProfileSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    phone: phoneSchema.optional(),
    adminUnitId: z.string().uuid().optional(),
  })
  .refine((v) => v.name !== undefined || v.phone !== undefined || v.adminUnitId !== undefined, {
    message: 'Isi minimal satu dari name, phone, atau adminUnitId.',
  })

/**
 * POST /auth/me/password — bukti identitas salah satu:
 * - currentPassword: masih ingat kata sandi lama;
 * - googleIdToken: lupa kata sandi, warga memilih akun Google-nya lagi saat itu juga.
 */
export const changePasswordSchema = z
  .object({
    newPassword: passwordSchema,
    currentPassword: z.string().min(1).max(128).optional(),
    googleIdToken: idTokenSchema.optional(),
  })
  .refine((v) => (v.currentPassword === undefined) !== (v.googleIdToken === undefined), {
    message: 'Isi tepat satu dari currentPassword atau googleIdToken.',
  })
  .refine((v) => v.currentPassword !== v.newPassword, {
    message: 'Kata sandi baru harus berbeda dari kata sandi lama.',
    path: ['newPassword'],
  })

/** PATCH /auth/users/:id (admin) — aktifkan / nonaktifkan pengguna. */
export const updateUserAccessSchema = z.object({
  isActive: z.boolean(),
})

/** GET /auth/users?q= — cari nama/email/username/HP. */
export const listUsersQuerySchema = z.object({
  q: z.string().max(100).optional(),
})
