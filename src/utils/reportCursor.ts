/** Cursor keyset pagination laporan: base64url dari `${observedAt}|${id}`. */
export function encodeReportCursor(observedAt: string, id: string): string {
  return Buffer.from(`${observedAt}|${id}`).toString('base64url')
}

export function decodeReportCursor(cursor: string): { observedAt: string; id: string } | null {
  if (!cursor || cursor.length > 256) return null
  try {
    const decoded = Buffer.from(cursor, 'base64url').toString('utf8')
    const sepIdx = decoded.indexOf('|')
    if (sepIdx <= 0 || sepIdx === decoded.length - 1) return null
    const observedAt = decoded.slice(0, sepIdx)
    const id = decoded.slice(sepIdx + 1)
    if (Number.isNaN(Date.parse(observedAt))) return null
    return { observedAt, id }
  } catch {
    return null
  }
}
