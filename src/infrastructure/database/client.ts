import { SQL } from 'bun'
import { config } from '../../config/env'
import type { RlsContext } from '../../entities/auth'

let pgPoolInstance: SQL | null = null
let ownerPoolInstance: SQL | null = null

/**
 * Pool koneksi API (DATABASE_URL): akun anggota grup `kemitir_rw` — boleh baca/tulis data,
 * tunduk pada Row Level Security, tidak bisa mengubah struktur tabel.
 */
export function getPgPool(): SQL {
  if (pgPoolInstance) return pgPoolInstance
  pgPoolInstance = new SQL(config.DATABASE_URL, {
    max: 20,
    idleTimeout: 30,
  })
  return pgPoolInstance
}

/**
 * Pool akun pemilik tabel (MIGRATION_DATABASE_URL, "kunci master"). Hanya untuk migrate, seed,
 * dan persiapan tes — JANGAN dipakai di kode yang melayani request API.
 */
export function getOwnerPool(): SQL {
  if (ownerPoolInstance) return ownerPoolInstance
  if (!config.MIGRATION_DATABASE_URL) {
    throw new Error(
      'MIGRATION_DATABASE_URL belum diisi di .env (akun pemilik tabel untuk migrate/seed). Lihat .env.example.'
    )
  }
  ownerPoolInstance = new SQL(config.MIGRATION_DATABASE_URL, { max: 4, idleTimeout: 30 })
  return ownerPoolInstance
}

/**
 * Menjalankan fungsi query di dalam transaksi PostgreSQL dengan konteks Row Level Security (RLS)
 * yang di-set melalui parameterized query (set_config app.user_id & app.user_role).
 * Semua query ke tabel ber-RLS wajib lewat sini; tanpa konteks, RLS memperlakukannya sebagai anonim.
 */
export async function withPgRls<T>(
  rls: RlsContext,
  fn: (tx: SQL) => Promise<T>
): Promise<T> {
  const pool = getPgPool()
  return pool.begin(async (tx) => {
    await tx.unsafe(
      `SELECT set_config('app.user_id', $1, true), set_config('app.user_role', $2, true)`,
      [rls.userId, rls.role]
    )
    return fn(tx)
  })
}

/**
 * Alasan akun database terlalu berkuasa untuk API (RLS akan dilewati): superuser, BYPASSRLS,
 * atau pemilik tabel. Array kosong = aman.
 */
export async function findUnsafeDatabaseRoleReasons(db: SQL): Promise<string[]> {
  const [row] = (await db.unsafe(
    `SELECT current_user AS name, r.rolsuper, r.rolbypassrls,
            EXISTS (SELECT 1 FROM pg_tables t
                    WHERE t.schemaname = 'public' AND t.tableowner = current_user) AS owns_tables
     FROM pg_roles r WHERE r.rolname = current_user`
  )) as { name: string; rolsuper: boolean; rolbypassrls: boolean; owns_tables: boolean }[]

  const reasons: string[] = []
  if (row.rolsuper) reasons.push(`"${row.name}" adalah superuser`)
  if (row.rolbypassrls) reasons.push(`"${row.name}" punya atribut BYPASSRLS`)
  if (row.owns_tables) reasons.push(`"${row.name}" adalah pemilik tabel`)
  return reasons
}

/**
 * Pengaman saat API start: di production menolak jalan bila DATABASE_URL memakai akun yang
 * melewati RLS; di development cukup memberi peringatan.
 */
export async function assertSafeApiDatabaseRole(): Promise<void> {
  const reasons = await findUnsafeDatabaseRoleReasons(getPgPool())
  if (reasons.length === 0) return
  const message =
    `DATABASE_URL memakai akun yang melewati Row Level Security (${reasons.join(', ')}). ` +
    'Pakai akun anggota kemitir_rw (mis. kemitir_app) untuk API; akun pemilik hanya untuk MIGRATION_DATABASE_URL.'
  if (config.NODE_ENV === 'production') {
    throw new Error(message)
  }
  console.warn(`[DB WARNING] ${message}`)
}
