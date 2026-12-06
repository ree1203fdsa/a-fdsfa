import { createRemoteJWKSet, decodeProtectedHeader, jwtVerify } from 'jose'
import { FIREBASE_CONFIG } from '../../../shared/firebase.ts'

// Google's public keys for Firebase ID tokens (cached and refreshed by jose).
const JWKS = createRemoteJWKSet(new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'))

/** A real Firebase token names its signing key (kid); a token without one is rejected up front
 *  instead of failing inside jose with "multiple matching keys". */
function checkHeader(idToken: string) {
  let h: { kid?: string; alg?: string }
  try { h = decodeProtectedHeader(idToken) } catch { throw new Error('BAD_TOKEN') }
  if (!h.kid || h.alg !== 'RS256') throw new Error('BAD_TOKEN')
}

/**
 * Checks a Firebase ID token from an email-link sign-in and returns the proven email address.
 * Only tokens issued for our own Firebase project, with a verified email, are accepted.
 */
export async function verifiedEmailFromToken(idToken: string): Promise<string> {
  const projectId = FIREBASE_CONFIG.projectId
  checkHeader(idToken)
  const { payload } = await jwtVerify(idToken, JWKS, {
    issuer: `https://securetoken.google.com/${projectId}`,
    audience: projectId,
    algorithms: ['RS256'],
  })
  const email = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : ''
  if (!email || payload.email_verified !== true) throw new Error('EMAIL_NOT_VERIFIED')
  // email-link tokens are only good for a few minutes after the link is used
  const authTime = typeof payload.auth_time === 'number' ? payload.auth_time : 0
  if (Date.now() / 1000 - authTime > 15 * 60) throw new Error('TOKEN_TOO_OLD')
  return email
}

/** Checks a Firebase ID token from a Google sign-in and returns the Google account (uid, email, name). */
export async function googleFromToken(idToken: string): Promise<{ uid: string; email: string | null; name: string }> {
  const projectId = FIREBASE_CONFIG.projectId
  checkHeader(idToken)
  const { payload } = await jwtVerify(idToken, JWKS, { issuer: `https://securetoken.google.com/${projectId}`, audience: projectId, algorithms: ['RS256'] })
  const fb = payload.firebase as { sign_in_provider?: string } | undefined
  if (fb?.sign_in_provider !== 'google.com' || typeof payload.sub !== 'string') throw new Error('NOT_GOOGLE')
  const authTime = typeof payload.auth_time === 'number' ? payload.auth_time : 0
  if (Date.now() / 1000 - authTime > 10 * 60) throw new Error('TOKEN_TOO_OLD')
  const email = typeof payload.email === 'string' && payload.email_verified === true ? payload.email.trim().toLowerCase() : null
  return { uid: payload.sub, email, name: typeof payload.name === 'string' ? payload.name : '' }
}
