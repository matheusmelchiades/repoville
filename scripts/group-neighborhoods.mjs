// One-time move for a local city (data/repos.json): puts each owner's repos side by side, on
// the lots the city already uses. A copy of the file is kept next to it first.
//   node scripts/group-neighborhoods.mjs
// The Firestore city is not touched: moving it is a separate decision.
import fs from 'node:fs';
import path from 'node:path';
import { groupByOwner, ownerOf } from '../lib/neighborhood.mjs';

const file = path.join(process.cwd(), 'data', 'repos.json');
const repos = JSON.parse(fs.readFileSync(file, 'utf8'));
const stamp = new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 13);
const copy = file.replace(/\.json$/, `.bak-${stamp}-pre-neighborhoods.json`);
fs.copyFileSync(file, copy);

const moved = groupByOwner(repos);
const out = repos.map((r) => ({ ...r, lot: moved.get(r.name) })).sort((a, b) => a.lot - b.lot);
fs.writeFileSync(file, JSON.stringify(out, null, 2));

const owners = new Set(repos.map((r) => ownerOf(r.name)));
const changed = repos.filter((r) => moved.get(r.name) !== r.lot).length;
console.log(`${repos.length} repos of ${owners.size} owners, ${changed} moved. Copy of the old city: ${path.relative(process.cwd(), copy)}`);
