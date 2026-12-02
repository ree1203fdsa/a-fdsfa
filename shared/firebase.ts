/**
 * Firebase is used only to prove a player owns an email address (Google sends the link mail for free).
 * Game data never goes to Firebase. These web config values are public by design (they ship in every web app).
 * Fill them in from Firebase console → 프로젝트 설정 → 내 앱(웹).
 */
export const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyA1HUryl7p4dJ2-ISwag6YqjI8PTdbP55A',
  authDomain: 'cool-d3c2d.firebaseapp.com',
  projectId: 'cool-d3c2d',
  appId: '1:168059192237:web:5dc46b265809f16a62d724',
}

/** 웹 푸시 인증서 공개 키 (Firebase → 프로젝트 설정 → 클라우드 메시징 → 웹 구성). Public by design. */
export const FIREBASE_VAPID_KEY = 'BM4IrFGVQJvNr1WhJCDB1z_9h7btOtoG5sVR1mZIx2bNc184wtVw8bVVvfTwRtEd7zm0jWLo9t6_7ocQHR6otek'

export const firebaseReady = () => Boolean(FIREBASE_CONFIG.apiKey && FIREBASE_CONFIG.projectId)
