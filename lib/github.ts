import { classify, depsFromGoMod, depsFromRequirements } from './classify.mjs';

export type Kind = 'casa' | 'sobrado' | 'predio' | 'condominio' | 'arranha';

export type RepoInfo = {
  name: string; // owner/repo, lower case
  displayName: string; // owner/Repo as GitHub writes it
  description: string | null;
  language: string | null;
  stars: number;
  forks: number;
  contributors: number;
  /** Repo size in KB, as GitHub reports it. Older buildings may not have it. */
  size?: number;
  /** KB of actual source code, summed from GitHub's languages breakdown (no history, no binaries). */
  code?: number;
  /** Workspace packages or services, for monorepos. */
  packages?: number;
  kind: Kind;
  reasons: string[];
  url: string;
  addedAt: string;
};

export class RepoError extends Error {
  constructor(public code: 'invalid' | 'not_found' | 'private' | 'rate_limit' | 'upstream', message: string, public status = 400) {
    super(message);
  }
}

const API = process.env.GITHUB_API_URL || 'https://api.github.com';

function headers(): Record<string, string> {
  const h: Record<string, string> = { Accept: 'application/vnd.github+json', 'User-Agent': 'repoville', 'X-GitHub-Api-Version': '2022-11-28' };
  if (process.env.GITHUB_TOKEN) h.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  return h;
}

async function gh(path: string) {
  const res = await fetch(API + path, { headers: headers(), cache: 'no-store' });
  if (res.status === 404) return null;
  if (res.status === 403 || res.status === 429) {
    const left = res.headers.get('x-ratelimit-remaining');
    if (left === '0' || res.status === 429) throw new RepoError('rate_limit', 'GitHub is rate limiting us right now. Try again in a few minutes.', 429);
  }
  if (!res.ok) throw new RepoError('upstream', `GitHub answered ${res.status}.`, 502);
  return res;
}

async function raw(full: string, branch: string, file: string): Promise<string | null> {
  const res = await fetch(`https://raw.githubusercontent.com/${full}/${encodeURIComponent(branch)}/${file}`, { cache: 'no-store', headers: { 'User-Agent': 'repoville' } });
  return res.ok ? res.text() : null;
}

// A detail the building can do without: if GitHub fails to answer, use the fallback. Running
// out of quota is the exception, because every other answer would be missing too.
async function optional<T>(fallback: T, ask: () => Promise<T>): Promise<T> {
  try {
    return await ask();
  } catch (e) {
    if (e instanceof RepoError && e.code === 'rate_limit') throw e;
    return fallback;
  }
}

export async function fetchRepo(name: string): Promise<RepoInfo> {
  const res = await gh(`/repos/${name}`);
  if (!res) throw new RepoError('not_found', "We couldn't find that repository. Does it exist, and is it public?", 404);
  const r = await res.json();
  if (r.private) throw new RepoError('private', 'That repository is private. RepoVille only shows public repos.', 403);
  const full: string = r.full_name;
  const branch: string = r.default_branch || 'main';

  // Everything below asks for different things about the same repo, so it is asked at once:
  // building a house takes three round trips, not one per question.
  const [contributors, rootFiles, code] = await Promise.all([
    // One per page: the "last" page number in the Link header is the total. One request
    // whatever the size of the team.
    optional(0, async () => {
      const c = await gh(`/repos/${full}/contributors?per_page=1&anon=1`);
      if (!c || c.status === 204) return 0;
      const last = (c.headers.get('link') || '').match(/[?&]page=(\d+)>;\s*rel="last"/);
      return last ? Number(last[1]) : ((await c.json()) as unknown[]).length;
    }),
    optional<string[]>([], async () => {
      const t = await gh(`/repos/${full}/contents/?ref=${encodeURIComponent(branch)}`);
      return t ? ((await t.json()) as { name: string }[]).map((f) => f.name) : [];
    }),
    // Code size: GitHub's `size` counts git history and binaries (images, datasets), so a small
    // repo full of PNGs looks huge. The languages endpoint gives bytes of real code. One request.
    optional(0, async () => {
      const l = await gh(`/repos/${full}/languages`);
      return l ? Math.round(Object.values((await l.json()) as Record<string, number>).reduce((a, b) => a + b, 0) / 1024) : 0;
    }),
  ]);
  const read = async (f: string) => (rootFiles.some((x) => x.toLowerCase() === f) ? raw(full, branch, f) : null);

  const [pkgText, requirements, goMod, pyproject, ...folders] = await Promise.all([
    read('package.json'), read('requirements.txt'), read('go.mod'), read('pyproject.toml'),
    // Monorepos: count the packages/apps/services folders' children, to size the condo.
    ...['packages', 'apps', 'services', 'libs'].filter((dir) => rootFiles.includes(dir)).map((dir) => optional(0, async () => {
      const p = await gh(`/repos/${full}/contents/${dir}?ref=${encodeURIComponent(branch)}`);
      return p ? ((await p.json()) as { type: string }[]).filter((x) => x.type === 'dir').length : 0;
    })),
  ]);
  const packages = (folders as number[]).reduce((a, n) => a + n, 0);

  let packageJson: Record<string, unknown> | null = null;
  try {
    packageJson = pkgText ? JSON.parse(pkgText) : null;
  } catch { /* a broken package.json counts as none */ }
  const deps: string[] = [];
  if (packageJson) for (const k of ['dependencies', 'devDependencies', 'peerDependencies']) deps.push(...Object.keys((packageJson[k] as object) || {}));
  deps.push(...depsFromRequirements(requirements || ''), ...depsFromGoMod(goMod || ''));
  deps.push(...[...(pyproject || '').matchAll(/["']([A-Za-z0-9_.-]+)\s*[<>=~!\[;"']/g)].map((m) => m[1].toLowerCase()));

  const { kind, reasons } = classify({ stars: r.stargazers_count, forks: r.forks_count, contributors, rootFiles, packageJson, deps });
  return {
    name: full.toLowerCase(),
    displayName: full,
    description: r.description,
    language: r.language,
    stars: r.stargazers_count,
    forks: r.forks_count,
    contributors,
    size: r.size,
    code,
    packages,
    kind: kind as Kind,
    reasons,
    url: r.html_url,
    addedAt: new Date().toISOString(),
  };
}
