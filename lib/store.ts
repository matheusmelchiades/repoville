import { promises as fs } from 'fs';
import path from 'path';
import type { RepoInfo } from './github';
import { adminApp } from './admin';
import { chooseLot, take } from './neighborhood.mjs';

// Where the city lives. With FIREBASE_SERVICE_ACCOUNT set, buildings go to Firestore
// (collection "repos") and every visitor sees the same city. Without it they go to
// data/repos.json, which is enough to run on one machine.

export type Building = RepoInfo & { lot: number };

interface Store {
  /** Changes whenever a building is added. Cheap: one small read. */
  version(): Promise<number>;
  /** The whole city and its version, re-reading buildings only when the version moved. */
  city(): Promise<{ version: number; repos: Building[] }>;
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
  async version() {
    try {
      return (await fs.stat(FILE)).mtimeMs;
    } catch {
      return 0;
    }
  }
  async city() {
    return { version: await this.version(), repos: await this.read() };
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
      // Next to the owner's other repos, if any (lib/neighborhood.mjs).
      const taken = new Set(all.map((x) => x.lot));
      const end = all.reduce((e, x) => Math.max(e, x.lot + 1), 0);
      const b: Building = { ...info, lot: chooseLot(info.name, all, (k) => taken.has(k), end) };
      all.push(b);
      await fs.mkdir(path.dirname(FILE), { recursive: true });
      await fs.writeFile(FILE, JSON.stringify(all, null, 2));
      return b;
    });
    this.chain = run.catch(() => undefined);
    return run;
  }
}

// Firestore layout, built so that reading the city costs the same whether it has 200
// buildings or 20,000, and whether one person or a thousand are looking:
//   meta/city          { nextLot, holes, version, chunks }  one small doc, read on every refresh.
//                      Lots below nextLot are taken, except the few `holes` (kept for a neighborhood).
//   city/chunk_N       { buildings: Building[] }      lots N*CHUNK .. N*CHUNK+CHUNK-1
//   repos/owner__repo  one doc per building, used only to stop duplicates
// A refresh reads meta/city (1 read). Only when `version` moved does it read the chunks.
const CHUNK = 400; // ~1 KB per building keeps each chunk well under Firestore's 1 MiB doc limit
const chunkId = (lot: number) => `chunk_${String(Math.floor(lot / CHUNK)).padStart(4, '0')}`;

type Meta = { nextLot?: number; holes?: number[]; version?: number; chunks?: number };

class FirestoreStore implements Store {
  private db: import('firebase-admin/firestore').Firestore | null = null;
  private snap: { version: number; buildings: Building[] } | null = null;

  private async fs() {
    if (!this.db) {
      const { getFirestore } = await import('firebase-admin/firestore');
      this.db = getFirestore(await adminApp());
    }
    return this.db;
  }

  async version(): Promise<number> {
    const db = await this.fs();
    const meta = (await db.collection('meta').doc('city').get()).data() as Meta | undefined;
    if (meta && meta.chunks === undefined && (meta.nextLot || 0) > 0) return this.migrate();
    return meta?.version || 0;
  }

  async city() {
    const v = await this.version();
    if (this.snap && this.snap.version === v) return { version: v, repos: this.snap.buildings };
    const db = await this.fs();
    const docs = await db.collection('city').get();
    const buildings = docs.docs.flatMap((d) => (d.data().buildings || []) as Building[]).sort((a, b) => a.lot - b.lot);
    this.snap = { version: v, buildings };
    return { version: v, repos: buildings };
  }

  async get(name: string) {
    const hit = this.snap?.buildings.find((b) => b.name === name);
    if (hit) return hit;
    const d = await (await this.fs()).collection('repos').doc(name.replace('/', '__')).get();
    return d.exists ? (d.data() as Building) : null;
  }

  async add(info: RepoInfo) {
    const db = await this.fs();
    const { FieldValue } = await import('firebase-admin/firestore');
    // Also runs the one-time migration first if the city predates chunks. The city only says where
    // the owner's repos are, so a snapshot a few seconds old is fine; which lots are free comes from meta.
    const { repos } = await this.city();
    const counter = db.collection('meta').doc('city');
    return db.runTransaction(async (tx) => {
      const ref = db.collection('repos').doc(info.name.replace('/', '__'));
      const [cur, meta] = await Promise.all([tx.get(ref), tx.get(counter)]);
      if (cur.exists) return cur.data() as Building;
      const m = (meta.data() || {}) as Meta;
      const end = m.nextLot || 0, holes = m.holes || [];
      const lot = chooseLot(info.name, repos, (k) => k < end && !holes.includes(k), end);
      const b: Building = { ...info, lot };
      tx.set(ref, b);
      tx.set(db.collection('city').doc(chunkId(lot)), { buildings: FieldValue.arrayUnion(b) }, { merge: true });
      tx.set(counter, { ...take(end, holes, lot), version: (m.version || 0) + 1, chunks: Math.max(m.chunks || 0, Math.floor(lot / CHUNK) + 1) }, { merge: true });
      return b;
    });
  }

  // Cities created before chunks have only repos/*. Copy them into chunks once.
  private async migrate(): Promise<number> {
    const db = await this.fs();
    const all = (await db.collection('repos').orderBy('lot').get()).docs.map((d) => d.data() as Building);
    const groups = new Map<string, Building[]>();
    for (const b of all) groups.set(chunkId(b.lot), [...(groups.get(chunkId(b.lot)) || []), b]);
    const batch = db.batch();
    for (const [id, buildings] of groups) batch.set(db.collection('city').doc(id), { buildings });
    const nextLot = all.length ? all[all.length - 1].lot + 1 : 0;
    const version = Date.now();
    batch.set(db.collection('meta').doc('city'), { nextLot, version, chunks: groups.size }, { merge: true });
    await batch.commit();
    console.log(`migrated ${all.length} buildings into ${groups.size} chunk(s)`);
    return version;
  }
}

let store: Store | null = null;
export function getStore(): Store {
  if (!store) store = process.env.FIREBASE_SERVICE_ACCOUNT ? new FirestoreStore() : new FileStore();
  return store;
}
