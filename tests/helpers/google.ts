import { TEST_GOOGLE_CLIENT_ID } from '../../src/config/env'
import { overrideGoogleJwksForTests } from '../../src/infrastructure/auth/googleIdToken'

/** Kunci RSA buatan sendiri berperan sebagai "Google" agar tes tidak butuh internet. */
let signingKey: CryptoKey | null = null
const KID = 'kunci-uji-1'

/** Panggil di beforeAll; pasangkan dengan uninstallFakeGoogle() di afterAll. */
export async function installFakeGoogle(): Promise<void> {
  const pair = (await crypto.subtle.generateKey(
    { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
    true,
    ['sign', 'verify']
  )) as CryptoKeyPair
  signingKey = pair.privateKey
  const jwk = (await crypto.subtle.exportKey('jwk', pair.publicKey)) as JsonWebKey
  overrideGoogleJwksForTests([{ kid: KID, kty: 'RSA', n: jwk.n!, e: jwk.e! }])
}

export function uninstallFakeGoogle(): void {
  overrideGoogleJwksForTests(null)
}

/** ID token "Google" bertanda tangan kunci uji; default = warga baru Budi. */
export async function googleToken(claims: Record<string, unknown> = {}, kid = KID): Promise<string> {
  if (!signingKey) throw new Error('Panggil installFakeGoogle() di beforeAll terlebih dahulu.')
  const enc = (v: unknown) => Buffer.from(JSON.stringify(v)).toString('base64url')
  const nowSec = Math.floor(Date.now() / 1000)
  const head = enc({ alg: 'RS256', kid, typ: 'JWT' })
  const body = enc({
    iss: 'https://accounts.google.com',
    aud: TEST_GOOGLE_CLIENT_ID,
    sub: 'google-sub-budi',
    email: 'Budi.Warga@gmail.com',
    email_verified: true,
    name: 'Budi Warga',
    iat: nowSec,
    exp: nowSec + 3600,
    ...claims,
  })
  const sig = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    signingKey,
    new TextEncoder().encode(`${head}.${body}`)
  )
  return `${head}.${body}.${Buffer.from(sig).toString('base64url')}`
}
