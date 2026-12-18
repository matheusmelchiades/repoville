// One Firebase Admin app for the server: Firestore holds the city, and the Realtime
// Database (optional, FIREBASE_DATABASE_URL) carries the tiny "something changed" ping.
export async function adminApp() {
  const { initializeApp, getApps, cert } = await import('firebase-admin/app');
  return (
    getApps()[0] ||
    initializeApp({
      credential: cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT as string)),
      databaseURL: process.env.FIREBASE_DATABASE_URL || undefined,
    })
  );
}
