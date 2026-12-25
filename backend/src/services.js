const axios = require('axios')
const admin = require('firebase-admin')

// ── Firebase Admin init (lazy, singleton) ─────────
function firebase() {
  if (!admin.apps.length) {
    try {
      const serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT || '{}')
      admin.initializeApp({ credential: admin.credential.cert(serviceAccount) })
    } catch {
      // The original message can quote part of the service account, so drop it.
      throw Object.assign(new Error('Firebase Admin is not configured'), { code: 'app/not-configured' })
    }
  }
  return admin
}

module.exports = {
  http: axios,
  getDb: () => firebase().firestore(),
  verifyIdToken: async token => firebase().auth().verifyIdToken(token),
  serverTimestamp: () => admin.firestore.FieldValue.serverTimestamp(),
}
