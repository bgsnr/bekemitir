import type { SQL } from 'bun'
import type { UserRole } from '../entities/auth'
import type { UserRecord } from '../entities/user'

interface UserRow {
  id: string
  username: string | null
  email: string | null
  phone: string | null
  password_hash: string | null
  google_sub: string | null
  name: string
  role: UserRole
  is_active: boolean
  admin_unit_id: string | null
  created_at: string | Date
}

function mapUserRow(row: UserRow): UserRecord {
  return {
    id: row.id,
    username: row.username,
    email: row.email,
    phone: row.phone,
    passwordHash: row.password_hash,
    googleSub: row.google_sub,
    name: row.name,
    role: row.role,
    isActive: row.is_active,
    adminUnitId: row.admin_unit_id,
    createdAt:
      row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
  }
}

const FIND_BY = {
  id: `SELECT * FROM users WHERE id = $1::uuid LIMIT 1`,
  email: `SELECT * FROM users WHERE email = $1 LIMIT 1`,
  username: `SELECT * FROM users WHERE username = $1 LIMIT 1`,
  googleSub: `SELECT * FROM users WHERE google_sub = $1 LIMIT 1`,
  phone: `SELECT * FROM users WHERE phone = $1 LIMIT 1`,
} as const

async function findOne(db: SQL, by: keyof typeof FIND_BY, value: string): Promise<UserRecord | null> {
  const rows = await db.unsafe(FIND_BY[by], [value])
  return rows && rows.length > 0 ? mapUserRow(rows[0] as UserRow) : null
}

/** Email sudah dinormalisasi (huruf kecil). */
export const findUserByEmail = (db: SQL, email: string) => findOne(db, 'email', email)
export const findUserById = (db: SQL, id: string) => findOne(db, 'id', id)
export const findUserByUsername = (db: SQL, username: string) => findOne(db, 'username', username)
export const findUserByGoogleSub = (db: SQL, googleSub: string) => findOne(db, 'googleSub', googleSub)
/** Nomor HP sudah dinormalisasi (`+628…`). */
export const findUserByPhone = (db: SQL, phone: string) => findOne(db, 'phone', phone)

/** `search` dicocokkan ke nama/email/username/HP (tanpa beda huruf besar-kecil); null = semua. */
export async function listUsers(db: SQL, limit: number, search: string | null): Promise<UserRecord[]> {
  const rows = await db.unsafe(
    `SELECT * FROM users
     WHERE $2::text IS NULL
        OR name ILIKE '%' || $2 || '%' OR email ILIKE '%' || $2 || '%'
        OR username ILIKE '%' || $2 || '%' OR phone LIKE '%' || $2 || '%'
        -- Admin biasa mengetik nomor lokal "0812…", tersimpan "+62812…"
        OR phone LIKE '%62' || regexp_replace($2, '^0', '') || '%'
     ORDER BY created_at DESC LIMIT $1`,
    [limit, search]
  )
  return (rows as UserRow[]).map(mapUserRow)
}

/** Akun admin (login web dengan username + kata sandi). */
export async function insertAdminUser(
  db: SQL,
  params: { id: string; username: string; passwordHash: string; name: string }
): Promise<UserRecord> {
  const rows = await db.unsafe(
    `INSERT INTO users (id, username, password_hash, name, role)
     VALUES ($1::uuid, $2, $3, $4, 'admin')
     RETURNING *`,
    [params.id, params.username, params.passwordHash, params.name]
  )
  return mapUserRow((rows as UserRow[])[0])
}

/** Akun warga hasil registrasi (Google + form data diri); consent_at dicatat saat itu (UU PDP). */
export async function insertWargaUser(
  db: SQL,
  params: {
    id: string
    googleSub: string
    email: string
    name: string
    phone: string
    passwordHash: string
    adminUnitId: string
  }
): Promise<UserRecord> {
  const rows = await db.unsafe(
    `INSERT INTO users (id, email, google_sub, name, phone, password_hash, admin_unit_id, role, consent_at)
     VALUES ($1::uuid, $2, $3, $4, $5, $6, $7::uuid, 'warga', NOW())
     RETURNING *`,
    [
      params.id,
      params.email,
      params.googleSub,
      params.name,
      params.phone,
      params.passwordHash,
      params.adminUnitId,
    ]
  )
  return mapUserRow((rows as UserRow[])[0])
}

/** Ubah profil sendiri; field null = tidak diubah. */
export async function updateUserProfile(
  db: SQL,
  id: string,
  params: { name: string | null; phone: string | null; adminUnitId: string | null }
): Promise<UserRecord | null> {
  const rows = await db.unsafe(
    `UPDATE users
     SET name = COALESCE($2, name),
         phone = COALESCE($3, phone),
         admin_unit_id = COALESCE($4::uuid, admin_unit_id)
     WHERE id = $1::uuid
     RETURNING *`,
    [id, params.name, params.phone, params.adminUnitId]
  )
  return rows && rows.length > 0 ? mapUserRow(rows[0] as UserRow) : null
}

export async function updateUserPasswordHash(db: SQL, id: string, passwordHash: string): Promise<void> {
  await db.unsafe(`UPDATE users SET password_hash = $2 WHERE id = $1::uuid`, [id, passwordHash])
}

/** Admin mengaktifkan / menonaktifkan pengguna lain. */
export async function updateUserActive(db: SQL, id: string, isActive: boolean): Promise<UserRecord | null> {
  const rows = await db.unsafe(
    `UPDATE users SET is_active = $2 WHERE id = $1::uuid RETURNING *`,
    [id, isActive]
  )
  return rows && rows.length > 0 ? mapUserRow(rows[0] as UserRow) : null
}

/** Pelanggaran UNIQUE (email/HP/username/Google ganda) saat dua permintaan balapan. */
export function isUniqueViolation(err: unknown): boolean {
  return (err as { errno?: string } | null)?.errno === '23505'
}
