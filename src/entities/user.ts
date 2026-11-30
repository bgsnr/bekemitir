import type { UserRole } from './auth'

export interface UserRecord {
  id: string
  email: string
  /** Kosong untuk warga (login Google). */
  passwordHash: string | null
  googleSub: string | null
  name: string
  role: UserRole
  isActive: boolean
  createdAt: string
}

/** Data pengguna yang aman dikirim ke klien (tanpa password hash / ID Google). */
export interface PublicUserProfile {
  id: string
  email: string
  name: string
  role: UserRole
}

export function toPublicUser(user: UserRecord): PublicUserProfile {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
  }
}
