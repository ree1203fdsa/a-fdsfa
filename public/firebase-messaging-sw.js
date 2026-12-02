/* 컬러워즈 웹 푸시: shows notifications while the site is closed (Firebase Cloud Messaging). */
importScripts('https://www.gstatic.com/firebasejs/11.10.0/firebase-app-compat.js')
importScripts('https://www.gstatic.com/firebasejs/11.10.0/firebase-messaging-compat.js')

firebase.initializeApp({
  apiKey: 'AIzaSyA1HUryl7p4dJ2-ISwag6YqjI8PTdbP55A',
  authDomain: 'cool-d3c2d.firebaseapp.com',
  projectId: 'cool-d3c2d',
  appId: '1:168059192237:web:5dc46b265809f16a62d724',
  messagingSenderId: '168059192237',
})

const messaging = firebase.messaging()
messaging.onBackgroundMessage((payload) => {
  // messages with a "notification" part are shown by Firebase itself
  if (payload.notification) return
  const d = payload.data || {}
  self.registration.showNotification(d.title || '컬러워즈', { body: d.body || '', icon: '/favicon.svg', data: { link: d.link || '/' } })
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const link = (event.notification.data && event.notification.data.link) || '/'
  event.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    for (const c of list) if ('focus' in c) { c.navigate(link); return c.focus() }
    return clients.openWindow(link)
  }))
})
