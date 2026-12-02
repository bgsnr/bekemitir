import type { SQL } from 'bun'
import type { ClientType } from '../entities/auth'

export interface RefreshTokenRow {
  id: string
  user_id: string
  family_id: string
  token_hash: string
  client_type: ClientType
  expires_at: string | Date
  revoked_at: string | Date | null
}

export async function insertRefreshToken(
  db: SQL,
  params: {
    id: string
    userId: string
    familyId: string
    tokenHash: string
    clientType: ClientType
    expiresAtIso: string
  }
): Promise<void> {
  await db.unsafe(
    `INSERT INTO refresh_tokens (
       id, user_id, family_id, token_hash, client_type, expires_at
     ) VALUES ($1::uuid, $2::uuid, $3::uuid, $4, $5, $6::timestamptz)`,
    [
      params.id,
      params.userId,
      params.familyId,
      params.tokenHash,
      params.clientType,
      params.expiresAtIso,
    ]
  )
}

export async function findRefreshTokenByHash(
  db: SQL,
  tokenHash: string
): Promise<RefreshTokenRow | null> {
  const rows = await db.unsafe(`SELECT * FROM refresh_tokens WHERE token_hash = $1 LIMIT 1`, [
    tokenHash,
  ])
  return rows && rows.length > 0 ? (rows[0] as RefreshTokenRow) : null
}

/** Mencabut semua token aktif dalam satu keluarga sesi (indikasi pencurian token). */
export async function revokeActiveTokensInFamily(db: SQL, familyId: string): Promise<void> {
  await db.unsafe(
    `UPDATE refresh_tokens SET revoked_at = NOW() WHERE family_id = $1::uuid AND revoked_at IS NULL`,
    [familyId]
  )
}

export async function countActiveTokensInFamily(db: SQL, familyId: string): Promise<number> {
  const rows = await db.unsafe(
    `SELECT COUNT(*)::int AS cnt FROM refresh_tokens WHERE family_id = $1::uuid AND revoked_at IS NULL`,
    [familyId]
  )
  return Number(rows?.[0]?.cnt ?? 0)
}

export async function revokeRefreshTokenById(db: SQL, id: string): Promise<void> {
  await db.unsafe(`UPDATE refresh_tokens SET revoked_at = NOW() WHERE id = $1::uuid`, [id])
}

/** Mencabut seluruh keluarga sesi milik token dengan hash tertentu (logout). */
export async function revokeFamilyByTokenHash(db: SQL, tokenHash: string): Promise<void> {
  await db.unsafe(
    `UPDATE refresh_tokens
     SET revoked_at = NOW()
     WHERE family_id = (SELECT family_id FROM refresh_tokens WHERE token_hash = $1 LIMIT 1)
       AND revoked_at IS NULL`,
    [tokenHash]
  )
}

/** Mencabut semua sesi milik user (ganti kata sandi, dinonaktifkan, atau perannya diubah admin). */
export async function revokeAllUserTokens(db: SQL, userId: string): Promise<void> {
  await db.unsafe(
    `UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = $1::uuid AND revoked_at IS NULL`,
    [userId]
  )
}
