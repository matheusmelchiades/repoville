'use client';
import { useEffect, useRef, useState } from 'react';
import type { Building } from '@/lib/store';
import { TYPES } from '@/lib/classify.mjs';

type Repo = { name: string; displayName: string; private: boolean; language: string | null };
type Account = { owner: string; type: 'User' | 'Organization'; role?: 'admin' | 'member'; all: boolean; repos: Repo[] };
type Other = { owner: string; type: 'User' | 'Organization'; role?: 'admin' | 'member'; url: string };

// Two steps. 1: where the villa comes from, your account and your orgs. An account that shared
// repos with RepoVille opens its list; the others go to GitHub, where an admin adds the org and a
// member asks its owners. 2: pick the repos that become buildings, each showing what it will be.
export function VillaPicker({ installUrl, inCity, onClose, onBuilt }: { installUrl: string; inCity: Map<string, Building>; onClose: () => void; onBuilt: (b: Building[]) => void }) {
  const [accounts, setAccounts] = useState<Account[] | null>(null);
  const [others, setOthers] = useState<Other[]>([]);
  const [step, setStep] = useState<1 | 2>(1);
  const [tab, setTab] = useState(0);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [kinds, setKinds] = useState<Record<string, string | null>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const opened = useRef(new Set<string>());

  useEffect(() => {
    fetch('/api/me/repos').then(async (r) => {
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'Could not list your repos.');
      setAccounts(d.accounts);
      setOthers(d.others || []);
    }).catch((e) => setError(e.message));
  }, []);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    addEventListener('keydown', esc); return () => removeEventListener('keydown', esc);
  }, [onClose]);

  const acc = accounts?.[tab];
  // What each repo of the open account will become: known for buildings already in the city, read from GitHub for the rest.
  useEffect(() => {
    if (step !== 2 || !acc) return;
    const names = acc.repos.filter((r) => !r.private && !inCity.has(r.name) && !(r.name in kinds)).map((r) => r.name);
    if (!names.length) return;
    let live = true;
    fetch('/api/me/preview', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ names }) })
      .then((r) => r.json()).then((d) => { if (live && d.kinds) setKinds((k) => ({ ...Object.fromEntries(names.map((n) => [n, null])), ...k, ...d.kinds })); })
      .catch(() => { if (live) setKinds((k) => ({ ...Object.fromEntries(names.map((n) => [n, null])), ...k })); });
    return () => { live = false; };
  }, [step, acc, inCity, kinds]);

  const flip = (n: string) => setPicked((p) => { const q = new Set(p); if (q.has(n)) q.delete(n); else q.add(n); return q; });
  function open(i: number) {
    setTab(i); setStep(2);
    // Everything public that isn't in the city yet starts ticked: untick what should stay out.
    const a = accounts![i];
    if (opened.current.has(a.owner)) return;
    opened.current.add(a.owner);
    setPicked((p) => { const q = new Set(p); for (const r of a.repos) if (!r.private && !inCity.has(r.name)) q.add(r.name); return q; });
  }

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

  const what = (a: { type: string; role?: string }, n?: number) => a.type === 'User'
    ? `Personal account${n === undefined ? '' : ` · ${n} public ${n === 1 ? 'repo' : 'repos'}`}`
    : `Organization${a.role ? ` · you are ${a.role === 'admin' ? 'an admin' : 'a member'}` : ''}${n === undefined ? '' : ` · ${n} public ${n === 1 ? 'repo' : 'repos'}`}`;
  const total = picked.size;

  return (
    <div className="scrim" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="hud picker" role="dialog" aria-modal="true" aria-labelledby="pick-title">
        <div className="head">
          <div>
            <p className="ov">Step {step} of 2</p>
            <h2 id="pick-title">{step === 1 ? 'Where should your villa come from?' : 'Pick the buildings'}</h2>
          </div>
          <button className="btn icon" aria-label="Close" onClick={onClose}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </div>

        {!accounts && !error && <p className="small muted">Asking GitHub…</p>}

        {step === 1 && accounts && (
          <>
            <ul className="where">
              {accounts.map((a, i) => (
                <li key={a.owner}>
                  <span className={'av' + (a.type === 'User' ? ' me' : '')} aria-hidden="true" />
                  <div><b className="mono">{a.owner}</b><span className="small muted">{what(a, a.repos.filter((r) => !r.private).length)}</span></div>
                  <button className="btn pri" onClick={() => open(i)}>Choose repos</button>
                </li>
              ))}
              {others.map((o) => (
                <li key={o.owner}>
                  <span className={'av' + (o.type === 'User' ? ' me' : '')} aria-hidden="true" />
                  <div><b className="mono">{o.owner}</b><span className="small muted">{what(o)}</span></div>
                  {o.type === 'Organization' && o.role !== 'admin'
                    ? <a className="btn" href={o.url}>Ask an admin</a>
                    : <a className="btn pri" href={o.url}>Add {o.type === 'User' ? 'my repos' : o.owner}</a>}
                </li>
              ))}
            </ul>
            <p className="note small">Next, GitHub asks which repos to share: <b>all</b>, or <b>only the ones you pick</b>. You can change it later in your GitHub settings.</p>
            <div className="foot">
              <a className="small" href={installUrl}>Another account or org</a>
            </div>
          </>
        )}

        {step === 2 && accounts && (
          <>
            {accounts.length > 1 && (
              <div className="seg" role="tablist" aria-label="Owner">
                {accounts.map((a, i) => (
                  <button key={a.owner} role="tab" aria-selected={i === tab} aria-pressed={i === tab} onClick={() => open(i)}>{a.owner} · {a.repos.filter((r) => !r.private).length}</button>
                ))}
              </div>
            )}
            <ul className="pick">
              {acc?.repos.map((r) => {
                const here = inCity.get(r.name), off = r.private || !!here;
                const k = here ? here.kind : kinds[r.name];
                return (
                  <li key={r.name}>
                    <label className={off ? 'off' : ''}>
                      <input type="checkbox" disabled={off} checked={!!here || picked.has(r.name)} onChange={() => flip(r.name)} />
                      <span className="mono name">{r.displayName}{r.private && <span className="tag">Private</span>}</span>
                      <span className="small muted lang">{r.language || ''}</span>
                      <span className="small kind">{r.private ? 'Stays out of the city' : here ? `${TYPES[here.kind]}, already built` : k ? TYPES[k as keyof typeof TYPES] : k === null ? '' : 'Reading…'}</span>
                    </label>
                  </li>
                );
              })}
              {acc && !acc.repos.length && <li className="small muted">No repos shared from {acc.owner}.</li>}
            </ul>
            <div className="foot">
              <button className="btn link" onClick={() => setStep(1)}>Back</button>
              <p className="small muted grow">{total} selected. The size of each building comes from its code.</p>
              <button className="btn pri" disabled={!total || busy} onClick={build}>{busy ? 'Building…' : 'Build my villa'}</button>
            </div>
          </>
        )}

        {error && <p className="note err" role="alert">{error}</p>}
      </div>
    </div>
  );
}
