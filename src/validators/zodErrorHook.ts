import type { Context } from 'hono'
import { fail } from '../utils/response'

/**
 * Hook standar untuk @hono/zod-validator agar semua kegagalan validasi Zod di route boundary
 * menghasilkan JSON envelope yang konsisten dengan HTTP 400.
 */
export function zodErrorHook(
  result: {
    success: boolean
    error?: { issues: readonly { path: readonly PropertyKey[]; message: string }[] }
  },
  c: Context
) {
  if (!result.success && result.error) {
    // Batasi 20 detail agar file besar yang rusak tidak menghasilkan respons ribuan baris
    const details = result.error.issues.slice(0, 20).map((issue) => ({
      field: issue.path.map(String).join('.'),
      message: issue.message,
    }))
    return fail(
      c,
      'VALIDATION_ERROR',
      'Input permintaan tidak valid.',
      400,
      details
    )
  }
}
