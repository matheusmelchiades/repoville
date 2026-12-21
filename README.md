# RepoVille

An open 3D city where every public GitHub repository becomes a building. Paste a repo URL: the server reads GitHub, picks a building type and raises it on the next free lot. Everyone in the city sees it appear in real time.

## Run it

```bash
npm install
cp .env.example .env.local   # optional, see below
npm run dev                  # http://localhost:3000
npm test                     # building rules, URL parsing, search and the security game
```

## Environment

| Variable | What for |
|---|---|
| `GITHUB_TOKEN` | Optional. Without it GitHub allows 60 calls an hour per IP, and each new repo uses 3. A fine-grained token with read-only access to public repositories raises that to 5,000. |
| `FIREBASE_DATABASE_URL` | Optional. Realtime Database URL (`https://<project>-default-rtdb.firebaseio.com`). With it, the server pings open tabs when a repo is added. |
| `NEXT_PUBLIC_FIREBASE_CONFIG` | Optional. Firebase web config JSON on one line, including `databaseURL`. With it, tabs get new buildings within a second; without it they poll every 30 s. |
| `FIREBASE_SERVICE_ACCOUNT` | Service account JSON on one line. With it the city lives in Firestore (`meta/city`, chunked snapshots in `city`, and `repos` for duplicates). Without it, in `data/repos.json`. Required on Vercel, whose disk is read-only. |

Publish `firestore.rules` (Firestore) and `database.rules.json` (Realtime Database). Browsers may only read the `/city` ping node; the server writes with the Admin SDK.

**How it stays fast and cheap**

- *Data:* the city lives in Firestore as chunk docs (400 buildings each) plus a `version` on `meta/city`. `GET /api/repos?v=<version>` is cached by the CDN for a year, because a version never changes, so each version is read from Firestore about once per region.
- *Push:* adding a repo writes `{ version, last }` (~1 KB) to the Realtime Database node `/city`. Open tabs receive it and add the building straight to the scene, with no fetch and no Firestore read. Realtime Database bills bytes sent, not documents, so 1,000 tabs cost ~1 MB per new building.
- *Fallback:* if push isn't configured or can't connect (the free plan allows 100 live connections), tabs poll `/api/repos/version` every 30 s: a few bytes, CDN-cached for 10 s, so viewers don't multiply reads. They download the city only when the version moved.
- Hidden tabs disconnect and stop polling.

`GET /api/repos` keeps the city in memory for 5 seconds and lets the CDN cache it, so open tabs don't burn the Firestore free quota.

## How the building type is chosen

First matching rule wins (`lib/classify.mjs`). Size is never a security score.

| Building | When |
|---|---|
| Skyscraper | 5,000+ stars or 1,000+ forks: a project many people depend on |
| Condo | a monorepo: `workspaces`, `pnpm-workspace.yaml`, `turbo.json`, `nx.json`, `lerna.json`, `go.work`, `packages/` |
| Townhouse | a database, login or payments in its dependencies (npm, requirements.txt, pyproject, go.mod) |
| Apartment block | 5+ contributors |
| House | everything else: a solo project |

## Layout

- `app/page.tsx`: the single page, with search, the building panel and day/night.
- `components/cityEngine.js`: the Three.js city, free camera with eased zoom, and the five Concreto buildings.
- `app/api/repos/route.ts`: `GET` lists the city, `POST { url }` adds a repo.
- `app/api/repos/version/route.ts`: the city's version, for polling.
- `lib/wire.mjs`: the compact format the city travels in. Descriptions and reasons go apart (`?text=1`), fetched on the first search or open building.
- `lib/github.ts`: reads the repo, its contributors, root files and dependencies.
- `lib/store.ts`: Firestore or a local file, with race-free lot numbers.
- `lib/ping.ts`: server side of the push; writes `{ version, last }` to the Realtime Database.
- `lib/layout.mjs`: the city plan. Lot n always has the same spot, picked at random inside the area being built at the edge, in districts with their own angle, blocks of mixed sizes, diagonal avenues, parks and plazas. Pure and tested.
- `lib/form.mjs`: turns a repo into its building (height, footprint, variants). Pure and tested.
- `lib/live.ts`: keeps the city fresh: Realtime Database ping, with polling of the cached API as fallback.
- `lib/search.mjs`: ranked search over owner, name, description, language and building type, tolerant of typos.

- `lib/security.mjs`: the rules of the security game as a pure state machine. Tested.
- `components/securityLayer.js`: what the game adds around a building: camera, gate, intruder, outline.
- `components/SecurityDemo.tsx`: the game's panel.

## Security demo

"Play the security demo", or `/?play=security`, runs the proposed game on a sample building that exists only in your tab. It is a simulation: no real repo is checked.

1. **Normal day.** Protections in the repo become pieces of the building, and each gives more time.
2. **Intruder.** A flaw arrives with a deadline, shorter when it is worse.
3. **Fix.** Only the fixed version sends the intruder away. An empty commit doesn't.
4. **Lights on.** The faster the answer, the more windows light up.

If time runs out the building goes into renovation, with a replay. Deadlines and bonuses are first guesses, in `lib/security.mjs`.

## Not there yet

Owner login and vulnerability checks on real repos (OSV).
