import type { UserRole } from './auth'

export interface UserRecord {
  id: string
  /** Login admin di web; null untuk warga. */
  username: string | null
  /** Email Google (warga) atau opsional (admin). */
  email: string | null
  /** Nomor HP ternormalisasi `+628…`; wajib untuk warga. */
  phone: string | null
  passwordHash: string | null
  googleSub: string | null
  name: string
  role: UserRole
  isActive: boolean
  /** Domisili dusun (admin_units); wajib untuk warga. */
  adminUnitId: string | null
  createdAt: string
}

/** Data pengguna yang aman dikirim ke pemiliknya / admin (tanpa password hash / ID Google). */
export interface PublicUserProfile {
  id: string
  username: string | null
  email: string | null
  phone: string | null
  name: string
  role: UserRole
  isActive: boolean
  adminUnitId: string | null
}

export function toPublicUser(user: UserRecord): PublicUserProfile {
  return {
    id: user.id,
    username: user.username,
    email: user.email,
    phone: user.phone,
    name: user.name,
    role: user.role,
    isActive: user.isActive,
    adminUnitId: user.adminUnitId,
  }
}
