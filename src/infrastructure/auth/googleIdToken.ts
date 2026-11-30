/**
 * Verifikasi ID token Google (login warga di app) dengan WebCrypto, tanpa library tambahan.
 * Token sah bila: tanda tangan RS256 cocok dengan kunci publik Google (JWKS), iss = Google,
 * aud = salah satu client ID kita, belum kedaluwarsa, dan email sudah diverifikasi Google.
 * Ref: https://developers.google.com/identity/sign-in/android/backend-auth
 */

const GOOGLE_JWKS_URL = 'https://www.googleapis.com/oauth2/v3/certs'
const GOOGLE_ISSUERS = new Set(['accounts.google.com', 'https://accounts.google.com'])
const CLOCK_SKEW_SEC = 60

export interface GoogleJwk {
  kid: string
  kty: string
  n: string
  e: string
}

export interface GoogleIdentity {
  sub: string
  email: string
  name: string
}

let keyCache: { keys: Map<string, CryptoKey>; expiresAt: number } | null = null
let jwksOverride: GoogleJwk[] | null = null

/** Khusus tes: pakai kunci publik buatan sendiri, bukan JWKS asli Google. null = kembali normal. */
export function overrideGoogleJwksForTests(keys: GoogleJwk[] | null): void {
  jwksOverride = keys
  keyCache = null
}

function base64UrlToBytes(value: string): Uint8Array<ArrayBuffer> {
  const buf = Buffer.from(value, 'base64url')
  const out = new Uint8Array(buf.byteLength)
  out.set(buf)
  return out
}

async function loadKeys(nowMs: number): Promise<Map<string, CryptoKey>> {
  if (keyCache && keyCache.expiresAt > nowMs) return keyCache.keys

  let jwks: GoogleJwk[]
  let maxAgeMs = 60 * 60 * 1000
  if (jwksOverride) {
    jwks = jwksOverride
  } else {
    const res = await fetch(GOOGLE_JWKS_URL)
    if (!res.ok) throw new Error(`Gagal mengambil kunci publik Google (HTTP ${res.status}).`)
    const maxAge = /max-age=(\d+)/.exec(res.headers.get('cache-control') ?? '')
    if (maxAge) maxAgeMs = Number(maxAge[1]) * 1000
    jwks = ((await res.json()) as { keys: GoogleJwk[] }).keys
  }

  const keys = new Map<string, CryptoKey>()
  for (const jwk of jwks) {
    if (jwk.kty !== 'RSA') continue
    keys.set(
      jwk.kid,
      await crypto.subtle.importKey(
        'jwk',
        { kty: 'RSA', n: jwk.n, e: jwk.e, alg: 'RS256', ext: true },
        { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
        false,
        ['verify']
      )
    )
  }
  keyCache = { keys, expiresAt: nowMs + maxAgeMs }
  return keys
}

/** Mengembalikan identitas Google bila token sah untuk salah satu `audiences`, selain itu null. */
export async function verifyGoogleIdToken(
  idToken: string,
  audiences: readonly string[],
  nowMs = Date.now()
): Promise<GoogleIdentity | null> {
  const parts = idToken.split('.')
  if (parts.length !== 3 || audiences.length === 0) return null

  try {
    const header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8')) as {
      alg?: string
      kid?: string
    }
    if (header.alg !== 'RS256' || typeof header.kid !== 'string') return null

    let key = (await loadKeys(nowMs)).get(header.kid)
    if (!key && !jwksOverride) {
      // Google merotasi kunci: muat ulang sekali bila kid belum dikenal
      keyCache = null
      key = (await loadKeys(nowMs)).get(header.kid)
    }
    if (!key) return null

    const signatureValid = await crypto.subtle.verify(
      'RSASSA-PKCS1-v1_5',
      key,
      base64UrlToBytes(parts[2]),
      new TextEncoder().encode(`${parts[0]}.${parts[1]}`)
    )
    if (!signatureValid) return null

    const claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as Record<
      string,
      unknown
    >
    const nowSec = Math.floor(nowMs / 1000)
    if (typeof claims.iss !== 'string' || !GOOGLE_ISSUERS.has(claims.iss)) return null
    if (typeof claims.aud !== 'string' || !audiences.includes(claims.aud)) return null
    if (typeof claims.exp !== 'number' || claims.exp + CLOCK_SKEW_SEC < nowSec) return null
    if (typeof claims.sub !== 'string' || claims.sub.length === 0) return null
    if (claims.email_verified !== true || typeof claims.email !== 'string') return null

    const email = claims.email.trim().toLowerCase()
    const name =
      typeof claims.name === 'string' && claims.name.trim().length >= 2
        ? claims.name.trim().slice(0, 120)
        : email.split('@')[0]
    return { sub: claims.sub, email, name }
  } catch {
    return null
  }
}
