import { promises as fs } from 'fs';
import path from 'path';
import type { RepoInfo } from './github';

// Where the city lives. With FIREBASE_SERVICE_ACCOUNT set, buildings go to Firestore
// (collection "repos") and every visitor sees the same city. Without it, they go to
// data/repos.json, which is enough to run the MVP on one machine.

export type Building = RepoInfo & { lot: number };

interface Store {
  list(): Promise<Building[]>;
  get(name: string): Promise<Building | null>;
  add(info: RepoInfo): Promise<Building>;
}

const FILE = path.join(process.cwd(), 'data', 'repos.json');

class FileStore implements Store {
  private chain: Promise<unknown> = Promise.resolve();
  private async read(): Promise<Building[]> {
    try {
      return JSON.parse(await fs.readFile(FILE, 'utf8'));
    } catch {
      return [];
    }
  }
  async list() {
    return this.read();
  }
  async get(name: string) {
    return (await this.read()).find((b) => b.name === name) || null;
  }
  add(info: RepoInfo) {
    // Serialize writes so two pastes at once don't take the same lot.
    const run = this.chain.then(async () => {
      const all = await this.read();
      const old = all.find((b) => b.name === info.name);
      if (old) return old;
      const b: Building = { ...info, lot: all.length ? Math.max(...all.map((x) => x.lot)) + 1 : 0 };
      all.push(b);
      await fs.mkdir(path.dirname(FILE), { recursive: true });
      await fs.writeFile(FILE, JSON.stringify(all, null, 2));
      return b;
    });
    this.chain = run.catch(() => undefined);
    return run;
  }
}

class FirestoreStore implements Store {
  private db: import('firebase-admin/firestore').Firestore | null = null;
  private async col() {
    if (!this.db) {
      const { initializeApp, getApps, cert } = await import('firebase-admin/app');
      const { getFirestore } = await import('firebase-admin/firestore');
      const app = getApps()[0] || initializeApp({ credential: cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT as string)) });
      this.db = getFirestore(app);
    }
    return this.db.collection('repos');
  }
  async list() {
    const snap = await (await this.col()).orderBy('lot').get();
    return snap.docs.map((d) => d.data() as Building);
  }
  async get(name: string) {
    const d = await (await this.col()).doc(name.replace('/', '__')).get();
    return d.exists ? (d.data() as Building) : null;
  }
  async add(info: RepoInfo) {
    const col = await this.col();
    const db = this.db!;
    const counter = db.collection('meta').doc('city');
    return db.runTransaction(async (tx) => {
      const ref = col.doc(info.name.replace('/', '__'));
      const [cur, meta] = await Promise.all([tx.get(ref), tx.get(counter)]);
      if (cur.exists) return cur.data() as Building;
      const lot = meta.exists ? (meta.data()!.nextLot as number) : 0;
      const b: Building = { ...info, lot };
      tx.set(ref, b);
      tx.set(counter, { nextLot: lot + 1 }, { merge: true });
      return b;
    });
  }
}

let store: Store | null = null;
export function getStore(): Store {
  if (!store) store = process.env.FIREBASE_SERVICE_ACCOUNT ? new FirestoreStore() : new FileStore();
  return store;
}
