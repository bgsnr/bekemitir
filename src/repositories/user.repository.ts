import type { SQL } from 'bun'
import type { UserRole } from '../entities/auth'
import type { UserRecord } from '../entities/user'

interface UserRow {
  id: string
  email: string
  password_hash: string | null
  google_sub: string | null
  name: string
  role: UserRole
  is_active: boolean
  created_at: string | Date
}

function mapUserRow(row: UserRow): UserRecord {
  return {
    id: row.id,
    email: row.email,
    passwordHash: row.password_hash,
    googleSub: row.google_sub,
    name: row.name,
    role: row.role,
    isActive: row.is_active,
    createdAt:
      row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
  }
}

/** Mencari user berdasarkan email (sudah dinormalisasi) dalam O(log N) via UNIQUE(email). */
export async function findUserByEmail(db: SQL, normalizedEmail: string): Promise<UserRecord | null> {
  const rows = await db.unsafe(`SELECT * FROM users WHERE email = $1 LIMIT 1`, [normalizedEmail])
  return rows && rows.length > 0 ? mapUserRow(rows[0] as UserRow) : null
}

/** Mencari user berdasarkan ID dalam O(log N) via PRIMARY KEY. */
export async function findUserById(db: SQL, id: string): Promise<UserRecord | null> {
  const rows = await db.unsafe(`SELECT * FROM users WHERE id = $1::uuid LIMIT 1`, [id])
  return rows && rows.length > 0 ? mapUserRow(rows[0] as UserRow) : null
}

/** Mencari warga berdasarkan ID akun Google ("sub") via UNIQUE(google_sub). */
export async function findUserByGoogleSub(db: SQL, googleSub: string): Promise<UserRecord | null> {
  const rows = await db.unsafe(`SELECT * FROM users WHERE google_sub = $1 LIMIT 1`, [googleSub])
  return rows && rows.length > 0 ? mapUserRow(rows[0] as UserRow) : null
}

export async function listUsers(db: SQL, limit: number): Promise<UserRecord[]> {
  const rows = await db.unsafe(`SELECT * FROM users ORDER BY created_at DESC LIMIT $1`, [limit])
  return (rows as UserRow[]).map(mapUserRow)
}

/** Akun admin (login email + kata sandi). */
export async function insertAdminUser(
  db: SQL,
  params: { id: string; email: string; passwordHash: string; name: string }
): Promise<UserRecord> {
  const rows = await db.unsafe(
    `INSERT INTO users (id, email, password_hash, name, role)
     VALUES ($1::uuid, $2, $3, $4, 'admin')
     RETURNING *`,
    [params.id, params.email, params.passwordHash, params.name]
  )
  return mapUserRow((rows as UserRow[])[0])
}

/** Akun warga dari login Google pertama; consent_at dicatat saat itu (UU PDP). */
export async function insertGoogleWargaUser(
  db: SQL,
  params: { id: string; googleSub: string; email: string; name: string }
): Promise<UserRecord> {
  const rows = await db.unsafe(
    `INSERT INTO users (id, email, google_sub, name, role, consent_at)
     VALUES ($1::uuid, $2, $3, $4, 'warga', NOW())
     RETURNING *`,
    [params.id, params.email, params.googleSub, params.name]
  )
  return mapUserRow((rows as UserRow[])[0])
}
