# RepoVille

An open 3D city where every public GitHub repository becomes a building. Paste a repo URL: the server reads GitHub, picks a building type and raises it on the next free lot. Everyone in the city sees it appear in real time.

## Run it

```bash
npm install
cp .env.example .env.local   # optional, see below
npm run dev                  # http://localhost:3000
npm test                     # building rules, URL parsing and search
```

## Environment

| Variable | What for |
|---|---|
| `GITHUB_TOKEN` | Optional. Without it GitHub allows 60 calls an hour per IP, and each new repo uses 3. A fine-grained token with read-only access to public repositories raises that to 5,000. |
| `FIREBASE_SERVICE_ACCOUNT` | Service account JSON on one line. With it the city lives in Firestore (`meta/city`, chunked snapshots in `city`, and `repos` for duplicates). Without it, in `data/repos.json`. Required on Vercel, whose disk is read-only. |

Publish `firestore.rules`: it blocks all browser access, since only the server reads the database.

**Cost.** Browsers poll `/api/repos` every 10 s, and the CDN caches that answer for 10 s, so the database sees about one refresh per region every 10 s however many people are watching. Each refresh reads one small doc (`meta/city`); the city itself (one doc per 400 buildings) is only re-read after a building is added. Adding a repo costs 3 reads and 3 writes.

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
- `lib/github.ts`: reads the repo, its contributors, root files and dependencies.
- `lib/store.ts`: Firestore or a local file, with race-free lot numbers.
- `lib/live.ts`: keeps the city fresh by polling the cached API; pauses in hidden tabs.
- `lib/search.mjs`: ranked search over owner, name, description, language and building type, tolerant of typos.

## Not there yet

Owner login, the security layer and vulnerability checks (OSV). The security game is still open on purpose.
