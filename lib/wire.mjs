// How the city travels to the browser. The list holds only what the 3D scene needs, as rows
// instead of objects, so field names aren't repeated for every building. Descriptions and
// reasons are most of the bytes and are read by few visitors: they travel apart, when someone
// searches or opens a building.
const COLS = ['displayName', 'lot', 'kind', 'stars', 'forks', 'contributors', 'size', 'code', 'packages', 'language'];
const TEXT = ['displayName', 'description', 'reasons'];

const rows = (repos, cols) => repos.map((b) => cols.map((c) => b[c] ?? null));
export const packCity = (repos) => ({ cols: COLS, rows: rows(repos, COLS) });
export const packText = (repos) => ({ cols: TEXT, rows: rows(repos, TEXT) });

const objects = ({ cols, rows }) => rows.map((r) => Object.fromEntries(cols.map((c, i) => [c, r[i]])));

// Buildings come back whole, with the text still empty.
export function unpackCity(packed) {
  return objects(packed).map((b) => ({ ...b, name: b.displayName.toLowerCase(), url: `https://github.com/${b.displayName}`, description: null, reasons: [], addedAt: '' }));
}

/** name -> { description, reasons } */
export function unpackText(packed) {
  return new Map(objects(packed).map((t) => [t.displayName.toLowerCase(), { description: t.description, reasons: t.reasons || [] }]));
}
