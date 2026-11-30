import { createRemoteJWKSet, jwtVerify } from 'jose'
import { FIREBASE_CONFIG } from '../../../shared/firebase.ts'

// Google's public keys for Firebase ID tokens (cached and refreshed by jose).
const JWKS = createRemoteJWKSet(new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'))

/**
 * Checks a Firebase ID token from an email-link sign-in and returns the proven email address.
 * Only tokens issued for our own Firebase project, with a verified email, are accepted.
 */
export async function verifiedEmailFromToken(idToken: string): Promise<string> {
  const projectId = FIREBASE_CONFIG.projectId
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
