/**
 * Peran pengguna. `anon` = pengunjung tanpa login (tidak disimpan di tabel users);
 * `warga` = login Google di app (kirim laporan); `admin` = login kata sandi di web (verifikasi & kelola).
 */
export type UserRole = 'anon' | 'warga' | 'admin'

export type ClientType = 'web' | 'mobile'

/** Identitas yang diteruskan ke PostgreSQL (app.user_id & app.user_role) untuk Row Level Security. */
export interface RlsContext {
  userId: string
  role: UserRole | 'warga_web'
}

export const ANON_RLS_CONTEXT: RlsContext = Object.freeze({
  userId: '00000000-0000-0000-0000-000000000000',
  role: 'anon',
})

export const PUBLIC_WEB_REPORT_RLS_CONTEXT: RlsContext = Object.freeze({
  userId: '00000000-0000-0000-0000-000000000000',
  role: 'warga_web',
})

/** Identitas request yang diekstrak middleware auth dan disimpan di context Hono. */
export interface AuthContextState {
  userId: string
  role: UserRole
  client: ClientType
  isAuthenticated: boolean
}

export interface AccessTokenPayload {
  sub: string
  role: UserRole
  client: ClientType
  iat: number
  exp: number
}
