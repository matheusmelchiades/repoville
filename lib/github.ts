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

export async function fetchRepo(name: string): Promise<RepoInfo> {
  const res = await gh(`/repos/${name}`);
  if (!res) throw new RepoError('not_found', "We couldn't find that repository. Does it exist, and is it public?", 404);
  const r = await res.json();
  if (r.private) throw new RepoError('private', 'That repository is private. RepoVille only shows public repos.', 403);
  const full: string = r.full_name;
  const branch: string = r.default_branch || 'main';

  // Contributors: ask for one per page; the "last" page number in the Link header is the
  // total. One request whatever the size of the team.
  let contributors = 0;
  try {
    const c = await gh(`/repos/${full}/contributors?per_page=1&anon=1`);
    if (c && c.status !== 204) {
      const last = (c.headers.get('link') || '').match(/[?&]page=(\d+)>;\s*rel="last"/);
      contributors = last ? Number(last[1]) : ((await c.json()) as unknown[]).length;
    }
  } catch (e) {
    if (e instanceof RepoError && e.code === 'rate_limit') throw e;
  }

  let rootFiles: string[] = [];
  try {
    const t = await gh(`/repos/${full}/contents/?ref=${encodeURIComponent(branch)}`);
    if (t) rootFiles = ((await t.json()) as { name: string }[]).map((f) => f.name);
  } catch (e) {
    if (e instanceof RepoError && e.code === 'rate_limit') throw e;
  }
  const has = (f: string) => rootFiles.some((x) => x.toLowerCase() === f);

  let packageJson: Record<string, unknown> | null = null;
  let deps: string[] = [];
  if (has('package.json')) {
    const txt = await raw(full, branch, 'package.json');
    try {
      packageJson = txt ? JSON.parse(txt) : null;
    } catch {
      packageJson = null;
    }
    if (packageJson) {
      for (const k of ['dependencies', 'devDependencies', 'peerDependencies']) deps.push(...Object.keys((packageJson[k] as object) || {}));
    }
  }
  if (has('requirements.txt')) deps.push(...depsFromRequirements((await raw(full, branch, 'requirements.txt')) || ''));
  if (has('go.mod')) deps.push(...depsFromGoMod((await raw(full, branch, 'go.mod')) || ''));
  if (has('pyproject.toml')) {
    const t = (await raw(full, branch, 'pyproject.toml')) || '';
    deps.push(...[...t.matchAll(/["']([A-Za-z0-9_.-]+)\s*[<>=~!\[;"']/g)].map((m) => m[1].toLowerCase()));
  }

  // Code size: GitHub's `size` counts git history and binaries (images, datasets), so a small
  // repo full of PNGs looks huge. The languages endpoint gives bytes of real code. One request.
  let code = 0;
  try {
    const l = await gh(`/repos/${full}/languages`);
    if (l) code = Math.round(Object.values((await l.json()) as Record<string, number>).reduce((a, b) => a + b, 0) / 1024);
  } catch (e) {
    if (e instanceof RepoError && e.code === 'rate_limit') throw e;
  }

  // Monorepos: count the packages/apps/services folders' children, to size the condo.
  let packages = 0;
  for (const dir of ['packages', 'apps', 'services', 'libs']) {
    if (!rootFiles.includes(dir)) continue;
    try {
      const p = await gh(`/repos/${full}/contents/${dir}?ref=${encodeURIComponent(branch)}`);
      if (p) packages += ((await p.json()) as { type: string }[]).filter((x) => x.type === 'dir').length;
    } catch (e) {
      if (e instanceof RepoError && e.code === 'rate_limit') throw e;
    }
  }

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
