'use client';
import { useEffect, useMemo, useState } from 'react';
import type { Building } from '@/lib/store';

type Repo = { name: string; displayName: string; private: boolean; language: string | null };
type Account = { owner: string; type: 'User' | 'Organization'; all: boolean; repos: Repo[] };

// Pick which of the repos you shared with RepoVille become buildings in your villa.
// Which accounts and repos are shared is chosen on GitHub, when the app is installed.
export function VillaPicker({ installUrl, inCity, onClose, onBuilt }: { installUrl: string; inCity: Set<string>; onClose: () => void; onBuilt: (b: Building[]) => void }) {
  const [accounts, setAccounts] = useState<Account[] | null>(null);
  const [tab, setTab] = useState(0);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    fetch('/api/me/repos').then(async (r) => {
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'Could not list your repos.');
      setAccounts(d.accounts);
    }).catch((e) => setError(e.message));
  }, []);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    addEventListener('keydown', esc); return () => removeEventListener('keydown', esc);
  }, [onClose]);

  const acc = accounts?.[tab];
  const total = useMemo(() => picked.size, [picked]);
  const flip = (n: string) => setPicked((p) => { const q = new Set(p); if (q.has(n)) q.delete(n); else q.add(n); return q; });

  async function build() {
    setBusy(true); setError('');
    try {
      const r = await fetch('/api/villa', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ names: [...picked] }) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Couldn't build your villa.");
      if (d.skipped?.length && !d.added?.length) throw new Error(`Nothing was built: ${d.skipped.map((s: { name: string; why: string }) => `${s.name} (${s.why})`).join(', ')}`);
      onBuilt(d.added);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="scrim" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="hud picker" role="dialog" aria-modal="true" aria-labelledby="pick-title">
        <div className="head">
          <div><p className="ov">Your villa</p><h2 id="pick-title">Pick the buildings</h2></div>
          <button className="btn icon" aria-label="Close" onClick={onClose}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </div>
        {!accounts && !error && <p className="small muted">Asking GitHub…</p>}
        {accounts && !accounts.length && <p className="small">RepoVille isn&apos;t installed on any of your accounts yet. Install it and choose which repos to share.</p>}
        {accounts && accounts.length > 0 && (
          <>
            <div className="seg" role="tablist" aria-label="Account">
              {accounts.map((a, i) => (
                <button key={a.owner} role="tab" aria-selected={i === tab} aria-pressed={i === tab} onClick={() => setTab(i)}>{a.owner} · {a.repos.length}</button>
              ))}
            </div>
            <ul className="pick">
              {acc?.repos.map((r) => {
                const here = inCity.has(r.name), off = r.private || here;
                return (
                  <li key={r.name}>
                    <label className={off ? 'off' : ''}>
                      <input type="checkbox" disabled={off} checked={here || picked.has(r.name)} onChange={() => flip(r.name)} />
                      <span className="mono">{r.displayName.split('/')[1]}</span>
                      <span className="small muted">{r.private ? 'Private: stays out of the city' : here ? 'Already in the city' : r.language || ''}</span>
                    </label>
                  </li>
                );
              })}
              {acc && !acc.repos.length && <li className="small muted">No repos shared from {acc.owner}.</li>}
            </ul>
          </>
        )}
        {error && <p className="note err" role="alert">{error}</p>}
        <div className="foot">
          <a className="small" href={installUrl}>Add an account or org, or share more repos</a>
          <button className="btn pri" disabled={!total || busy} onClick={build}>{busy ? 'Building…' : `Build ${total || ''} ${total === 1 ? 'building' : 'buildings'}`}</button>
        </div>
      </div>
    </div>
  );
}
