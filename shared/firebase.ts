/**
 * Firebase is used only to prove a player owns an email address (Google sends the link mail for free).
 * Game data never goes to Firebase. These web config values are public by design (they ship in every web app).
 * Fill them in from Firebase console → 프로젝트 설정 → 내 앱(웹).
 */
export const FIREBASE_CONFIG = {
  apiKey: '',
  authDomain: 'cool-d3c2d.firebaseapp.com',
  projectId: 'cool-d3c2d',
  appId: '',
}

export const firebaseReady = () => Boolean(FIREBASE_CONFIG.apiKey && FIREBASE_CONFIG.projectId)
