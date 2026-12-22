// Sign in with GitHub through a GitHub App with read-only access. Installing the app is where
// the person picks the account or org and which repos to share (all, or only some), and GitHub
// decides who may do it: org owners install, members can only ask.
// https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-a-user-access-token-for-a-github-app
import type { Session } from './session';

export const appConfig = () => {
  const id = process.env.GITHUB_APP_CLIENT_ID, secret = process.env.GITHUB_APP_CLIENT_SECRET, slug = process.env.GITHUB_APP_SLUG;
  return id && secret && slug && process.env.SESSION_SECRET ? { id, secret, slug } : null;
};

export const installUrl = (slug: string) => `https://github.com/apps/${slug}/installations/new`;

export function authorizeUrl(id: string, redirect: string, state: string) {
  const u = new URL('https://github.com/login/oauth/authorize');
  u.searchParams.set('client_id', id);
  u.searchParams.set('redirect_uri', redirect);
  u.searchParams.set('state', state);
  return u.toString();
}

type TokenReply = { access_token?: string; refresh_token?: string; expires_in?: number; error?: string; error_description?: string };
async function token(params: Record<string, string>): Promise<TokenReply> {
  const res = await fetch('https://github.com/login/oauth/access_token', {
    method: 'POST', headers: { Accept: 'application/json', 'Content-Type': 'application/json' }, body: JSON.stringify(params), cache: 'no-store',
  });
  return res.json();
}

export async function signIn(code: string, redirect: string): Promise<Session> {
  const cfg = appConfig()!;
  const t = await token({ client_id: cfg.id, client_secret: cfg.secret, code, redirect_uri: redirect });
  if (!t.access_token) throw new Error(t.error_description || t.error || 'GitHub did not sign you in.');
  const me = await asUser(t.access_token, '/user');
  return { login: me.login, avatar: me.avatar_url, token: t.access_token, refresh: t.refresh_token, expires: t.expires_in ? Date.now() + t.expires_in * 1000 : undefined };
}

/** A fresh session if the token has expired and can be renewed; the same one otherwise. */
export async function renew(s: Session): Promise<Session | null> {
  if (!s.expires || s.expires > Date.now() + 60000) return s;
  const cfg = appConfig();
  if (!cfg || !s.refresh) return null;
  const t = await token({ client_id: cfg.id, client_secret: cfg.secret, grant_type: 'refresh_token', refresh_token: s.refresh });
  if (!t.access_token) return null;
  return { ...s, token: t.access_token, refresh: t.refresh_token || s.refresh, expires: t.expires_in ? Date.now() + t.expires_in * 1000 : undefined };
}

export class SignedOut extends Error {}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function asUser(tokenValue: string, path: string): Promise<any> {
  const res = await fetch('https://api.github.com' + path, {
    headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${tokenValue}`, 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'repoville' },
    cache: 'no-store',
  });
  if (res.status === 401) throw new SignedOut('GitHub signed you out.');
  if (!res.ok) throw new Error(`GitHub answered ${res.status} for ${path}`);
  return res.json();
}

export type Account = { owner: string; type: 'User' | 'Organization'; installation: number; all: boolean };

/** The accounts and orgs where the person installed the app (or can see an installation). */
export async function accounts(s: Session): Promise<Account[]> {
  const out: Account[] = [];
  for (let page = 1; page < 10; page++) {
    const r = await asUser(s.token, `/user/installations?per_page=100&page=${page}`);
    for (const i of r.installations || []) out.push({ owner: i.account.login, type: i.account.type, installation: i.id, all: i.repository_selection === 'all' });
    if ((r.installations || []).length < 100) break;
  }
  return out;
}

export type ShareableRepo = { name: string; displayName: string; private: boolean; language: string | null };

export async function reposOf(s: Session, installation: number): Promise<ShareableRepo[]> {
  const out: ShareableRepo[] = [];
  for (let page = 1; page < 20; page++) {
    const r = await asUser(s.token, `/user/installations/${installation}/repositories?per_page=100&page=${page}`);
    for (const x of r.repositories || []) out.push({ name: x.full_name.toLowerCase(), displayName: x.full_name, private: x.private, language: x.language });
    if ((r.repositories || []).length < 100) break;
  }
  return out;
}

/** Install (or ask to install) the app on one account: GitHub picks admin or member, and a member's ask goes to the org's owners. */
export const installFor = (slug: string, id: number) => `https://github.com/apps/${slug}/installations/new/permissions?target_id=${id}`;

export type Place = { owner: string; type: 'User' | 'Organization'; id: number; role?: 'admin' | 'member' };

/**
 * The person's own account and the orgs they belong to, with their role in each. GitHub doesn't
 * promise the org list to an app's token, so when it says no, only the personal account comes back.
 */
export async function places(s: Session): Promise<Place[]> {
  const me = await asUser(s.token, '/user');
  const out: Place[] = [{ owner: me.login, type: 'User', id: me.id }];
  try {
    const m = await asUser(s.token, '/user/memberships/orgs?state=active&per_page=100');
    for (const x of Array.isArray(m) ? m : []) out.push({ owner: x.organization.login, type: 'Organization', id: x.organization.id, role: x.role === 'admin' ? 'admin' : 'member' });
  } catch (e) {
    if (e instanceof SignedOut) throw e;
  }
  return out;
}
