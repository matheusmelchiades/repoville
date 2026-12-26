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
| `FIREBASE_DATABASE_URL` | Optional. Realtime Database URL (`https://<project>-default-rtdb.firebaseio.com`). With it, the server pings open tabs when a repo is added. |
| `NEXT_PUBLIC_FIREBASE_CONFIG` | Optional. Firebase web config JSON on one line, including `databaseURL`. With it, tabs get new buildings within a second; without it they poll every 30 s. |
| `GITHUB_APP_CLIENT_ID`, `GITHUB_APP_CLIENT_SECRET`, `GITHUB_APP_SLUG` | Optional. A GitHub App for "Sign in with GitHub" (see below). Without them the sign-in button is hidden. |
| `SESSION_SECRET` | Required with sign-in. 32+ random characters; encrypts the session cookie. `openssl rand -hex 32`. |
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

## My villa and World

A lot, once given, never changes: like a deed, it keeps its repo and its place. So your repos stand wherever they landed, in the order they arrived, and the city has no empty lots kept for anyone.

**My villa** is a view: a scale model of your buildings and your orgs', as small neighbourhoods (one per owner, named by a street sign, round a roundabout with a green square, ring roads and a few streets running out like spokes; the biggest repos nearest the square, curved avenues between neighbourhoods), built apart from the city. Open a building there and *See on the map* flies to its real lot. **World** is the whole city from above, as everyone sees it, with your buildings marked in orange; zooming far out gets there too.

Yours comes from sign-in, or from a GitHub user typed once and kept in the browser. `?as=owner1,owner2` in the URL, or an owner picked in the search, is a visit: it shows that villa without replacing yours, and *My villa* ends it.

**Sign in with GitHub** uses a GitHub App with read-only access. Installing it is where you pick the account or org and which repos to share; GitHub decides who may (org owners install, members can only ask). Then *Add repos* lists what you shared and builds the public ones you pick. Private repos stay out of the city.

The screens follow the design "Login e visões":

1. **Welcome.** The first visit of someone signed out opens on the mark and the name at the centre, with *Continue with GitHub* or *Just look around* below. There is no card.
2. **Where from (step 1 of 2).** Your account and your orgs. One that shares repos with RepoVille opens its list; for the others, an admin gets *Add*, a member gets *Ask an admin*, and both go to GitHub. The org list comes from `/user/memberships/orgs`; if GitHub won't give it to the app's token, only your own account shows.
3. **Pick the buildings (step 2 of 2).** Each repo shows its language and the building it becomes (`/api/me/preview` reads it without building it).
4. **World.** The city's numbers and the search: an owner opens their villa, `owner/repo` flies to the building, and a repo URL not in the city builds it. Plus *Back to my villa*, or to the one you are visiting. If the city can't be read, it says so and offers to try again.

While the welcome is up there is nothing else on screen but day/night. The centre of the city darkens behind the words and the edges stay clear, while the camera cruises low over the streets, rising over any tower in its way.

To set it up: GitHub → Settings → Developer settings → GitHub Apps → New.
- Callback URL: `https://<your site>/api/auth/callback`. Tick *Request user authorization (OAuth) during installation*.
- Setup URL: the same callback, with *Redirect on update*.
- Permissions: Repository → Metadata: read-only. Nothing else. No webhook.
- Then set `GITHUB_APP_CLIENT_ID`, `GITHUB_APP_CLIENT_SECRET` (generate one), `GITHUB_APP_SLUG` (from the app's URL) and `SESSION_SECRET`.

## Layout

- `app/page.tsx`: the single page: the welcome, My villa and World (with the search), the building panel and day/night.
- `components/cityEngine.js`: the Three.js city, free camera with eased zoom, and the five Concreto buildings.
- `app/api/repos/route.ts`: `GET` lists the city, `POST { url }` adds a repo.
- `app/api/repos/version/route.ts`: the city's version, for polling.
- `lib/wire.mjs`: the compact format the city travels in. Descriptions and reasons go apart (`?text=1`), fetched on the first search or open building.
- `lib/github.ts`: reads the repo, its contributors, root files and dependencies.
- `lib/store.ts`: Firestore or a local file, with race-free lot numbers.
- `lib/ping.ts`: server side of the push; writes `{ version, last }` to the Realtime Database.
- `lib/villa.mjs`: the scale model of a villa (where each building stands in it). Pure and tested.
- `lib/layout.mjs`: the city plan. Lot n always has the same spot, picked at random inside the area being built at the edge, in districts with their own angle, blocks of mixed sizes, diagonal avenues, parks and plazas. Pure and tested.
- `lib/form.mjs`: turns a repo into its building (height, footprint, variants). Pure and tested.
- `lib/live.ts`: keeps the city fresh: Realtime Database ping, with polling of the cached API as fallback.
- `lib/search.mjs`: ranked search over owner, name, description, language and building type, tolerant of typos.

## Not there yet

The security layer and vulnerability checks (OSV); real state only for the signed-in owner. The security game is still open on purpose.
