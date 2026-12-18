import type { Building } from './store';
import { adminApp } from './admin';

// Tells every open tab that the city changed, through one Realtime Database node:
//   /city = { version, last }   (~1 KB)
// Realtime Database bills by bytes sent, not by documents read, so a ping to 1,000 tabs
// costs about 1 MB. Tabs that get the ping add `last` straight to the scene; only a tab
// that missed something fetches the city, from a CDN-cached URL keyed by `version`.
export async function announce(version: number, last: Building) {
  if (!process.env.FIREBASE_DATABASE_URL || !process.env.FIREBASE_SERVICE_ACCOUNT) return;
  try {
    const { getDatabase } = await import('firebase-admin/database');
    await getDatabase(await adminApp()).ref('city').set({ version, last });
  } catch (e) {
    // The building is saved either way; tabs still catch up by polling.
    console.error('ping failed', (e as Error).message);
  }
}
