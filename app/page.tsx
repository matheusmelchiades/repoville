'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createCity } from '@/components/cityEngine';
import { TYPES, KIND_TEXT, parseRepo } from '@/lib/classify.mjs';
import { searchRepos, warmSearch } from '@/lib/search.mjs';
import { fetchText, watchRepos } from '@/lib/live';
import { ownerOf } from '@/lib/neighborhood.mjs';
import type { Building } from '@/lib/store';
import { VillaPicker } from '@/components/VillaPicker';

type City = ReturnType<typeof createCity>;
type Me = { signIn: boolean; user?: { login: string; avatar: string } | null; owners?: string[]; installUrl?: string };
type Option = { type: 'repo'; repo: Building } | { type: 'build'; name: string };

export default function Home() {
  const stage = useRef<HTMLDivElement>(null);
  const labels = useRef<HTMLDivElement>(null);
  const city = useRef<City | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const known = useRef<Set<string> | null>(null);
  const [list, setList] = useState<Building[]>([]);
  const [version, setVersion] = useState(0);
  const [text, setText] = useState<Awaited<ReturnType<typeof fetchText>> | null>(null);
  const textFor = useRef(0); // city version whose text was last asked for
  const [loaded, setLoaded] = useState(false);
  const [sel, setSel] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<{ text: string; err?: boolean } | null>(null);
  const [night, setNight] = useState(false);
  const [mini, setMini] = useState(false); // details hidden: the building stays selected, and so does the choice
  const panel = useRef<HTMLElement>(null);
  const [noGl, setNoGl] = useState(false);
  // The neighborhood on show, and the GitHub user who said it is theirs (kept in this browser only).
  const [hood, setHood] = useState<string | null>(null);
  const [guess, setGuess] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  useEffect(() => setGuess(localStorage.getItem('rv-me')), []);
  // Your villa: your buildings and your orgs'. "villa" flies there and fades the rest of the city;
  // "world" is the whole city as everyone sees it. ?as=owner1,owner2 previews a villa without signing in.
  const [me, setMe] = useState<Me | null>(null);
  const [preview, setPreview] = useState<string[] | null>(null);
  const [view, setView] = useState<'villa' | 'world' | null>(null);
  const [picking, setPicking] = useState(false);
  const owners = useMemo(() => preview || me?.owners || (guess ? [guess] : []), [preview, me, guess]);
  // The controls hint goes away a few seconds after someone first moves the city, and stays away.
  const [hint, setHint] = useState(false);
  useEffect(() => {
    if (localStorage.getItem('rv-hint') === 'seen') return;
    setHint(true);
    let timer = 0;
    const used = (e: Event) => {
      if (e instanceof KeyboardEvent && (e.target as HTMLElement).tagName === 'INPUT') return;
      if (e.type === 'pointerdown' && (e.target as HTMLElement).tagName !== 'CANVAS') return;
      off(); timer = window.setTimeout(() => { setHint(false); localStorage.setItem('rv-hint', 'seen'); }, 5000);
    };
    const kinds = ['pointerdown', 'wheel', 'keydown'], off = () => kinds.forEach((k) => window.removeEventListener(k, used));
    kinds.forEach((k) => window.addEventListener(k, used, { passive: true }));
    return () => { off(); window.clearTimeout(timer); };
  }, []);
  const toastTimer = useRef(0);

  const say = useCallback((text: string, err = false) => {
    setToast({ text, err });
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 4200);
  }, []);

  const go = useCallback((name: string) => {
    city.current?.select(name, true);
    setSel(name);
  }, []);

  useEffect(() => {
    let c: City | null = null;
    try {
      c = createCity(stage.current!, labels.current!, {
        // Labels keep clear of the boxes on top of the city.
        avoid: () => [...document.querySelectorAll('.hud')].map((el) => el.getBoundingClientRect()),
        onZoom: (zoom) => { if (zoom === 'world') setView((v) => (v === 'villa' ? 'world' : v)); },
        onSelect: (name: string | null, what?: string) => {
          if (what === 'free') { input.current?.focus(); return; }
          setSel(name);
        },
      });
    } catch {
      // No WebGL (old GPU, blocked by policy, headless): keep the page usable as a list.
      setNoGl(true);
    }
    city.current = c;

    const stop = watchRepos((list, v) => {
      const prev = known.current;
      const fresh = prev ? list.filter((r) => !prev.has(r.name)) : [];
      known.current = new Set(list.map((r) => r.name));
      // Existing buildings appear at once; ones added while you watch rise from the ground.
      const old = prev ? list.filter((r) => prev.has(r.name)) : list;
      c?.setRepos(old);
      fresh.forEach((r) => c?.add(r));
      setList(list);
      setVersion(v);
      setLoaded(true);
      if (fresh.length === 1) say(`${fresh[0].displayName} just joined the city.`);
      else if (fresh.length > 1) say(`${fresh.length} new repos just joined the city.`);
    }, () => setLoaded(true));

    const keys = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).tagName === 'INPUT') return;
      if (e.key === '/') { e.preventDefault(); input.current?.focus(); }
      if (e.key === 'n' || e.key === 'N') setNight((n) => !n);
      if (e.key === 'Escape') { c?.select(null, false); setSel((s) => { if (!s) { c?.setOwner(null); setHood(null); setAsking(false); } return null; }); }
    };
    window.addEventListener('keydown', keys);
    return () => { stop(); window.removeEventListener('keydown', keys); c?.dispose(); city.current = null; };
  }, [say]);

  useEffect(() => { city.current?.setNight(night); document.body.classList.toggle('noite', night); }, [night]);

  useEffect(() => {
    const params = new URLSearchParams(location.search), as = params.get('as'), after = params.get('villa');
    if (as) setPreview(as.split(',').map((o) => o.trim().toLowerCase()).filter(Boolean));
    fetch('/api/me').then((r) => r.json()).then((m: Me) => {
      setMe(m);
      if (after === 'pick' && m.user) setPicking(true);
      if (after) history.replaceState(null, '', location.pathname + (as ? `?as=${as}` : ''));
    }).catch(() => setMe({ signIn: false }));
    if (params.get('signin') === 'failed') say("GitHub didn't sign you in. Try again.", true);
  }, [say]);
  useEffect(() => { city.current?.setVilla(owners.length ? owners : null); }, [owners, loaded]);
  const mine = useMemo(() => list.filter((r) => owners.includes(ownerOf(r.name))), [list, owners]);
  // The first time the villa has buildings, go there.
  const wentHome = useRef(false);
  useEffect(() => {
    if (wentHome.current || !loaded || !mine.length || sel) return;
    wentHome.current = true; goVilla();
  }, [loaded, mine.length]); // eslint-disable-line react-hooks/exhaustive-deps
  function goVilla(next?: string[]) {
    const who = next || owners;
    if (!who.length) { if (me?.signIn) location.href = '/api/auth/login'; else setAsking(true); return; }
    if (next) city.current?.setVilla(next);
    city.current?.setOwner(null); setHood(null);
    setView('villa'); city.current?.setFocus(true);
    if (!city.current?.flyHome()) { if (me?.user) setPicking(true); else say(`No repos from ${who.join(', ')} in the city yet. Paste one to start your villa.`, true); }
  }
  function goWorld() { setView('world'); city.current?.setFocus(false); city.current?.flyWorld(); }
  async function signOut() { await fetch('/api/auth/logout', { method: 'POST' }); location.reload(); }
  function built(list: Building[]) {
    for (const b of list) if (!known.current?.has(b.name)) { known.current?.add(b.name); city.current?.add(b); }
    setList((rs) => [...rs, ...list.filter((b) => !rs.some((r) => r.name === b.name))]);
    setPicking(false);
    if (list.length) { say(`${list.length} ${list.length === 1 ? 'building' : 'buildings'} in your villa.`); setTimeout(goVilla, 300); }
  }

  // The city arrives without descriptions. Get them the first time someone searches or opens
  // a building, and again only if buildings without text joined since.
  const repos = useMemo(() => (text ? list.map((r) => (r.reasons.length ? r : { ...r, ...text.get(r.name) })) : list), [list, text]);
  const wantsText = open || sel !== null;
  useEffect(() => {
    if (!wantsText || !version || textFor.current === version || !repos.some((r) => !r.reasons.length)) return;
    textFor.current = version;
    fetchText(version).then(setText).catch(() => { textFor.current = 0; });
  }, [wantsText, version, repos]);
  useEffect(() => warmSearch(repos), [repos]);

  const showHood = useCallback((owner: string) => {
    const o = owner.trim().replace(/^@/, '').replace(/^https?:\/\/(www\.)?github\.com\//i, '').split('/')[0].toLowerCase();
    if (!o) return;
    setAsking(false);
    city.current?.setFocus(false); setView((v) => (v === 'villa' ? 'world' : v));
    const n = city.current ? city.current.setOwner(o) : repos.filter((r) => ownerOf(r.name) === o).length;
    if (!n) { city.current?.setOwner(null); setHood(null); say(`No repos from ${o} in the city yet. Paste one of them to start the neighborhood.`, true); return; }
    setHood(o);
  }, [repos, say]);
  const hoodCount = useMemo(() => (hood ? repos.filter((r) => ownerOf(r.name) === hood).length : 0), [hood, repos]);
  const closeHood = () => { city.current?.setOwner(null); setHood(null); };

  const byOwner = useMemo(() => owners.map((o) => ({ owner: o, repos: mine.filter((r) => ownerOf(r.name) === o) })).filter((g) => g.repos.length), [owners, mine]);
  const parsed = parseRepo(q);
  const options: Option[] = useMemo(() => {
    const hits = searchRepos(q, repos, 7).map((repo) => ({ type: 'repo' as const, repo }));
    if (parsed && !repos.some((r) => r.name === parsed)) return [{ type: 'build' as const, name: parsed }, ...hits];
    return hits;
  }, [q, repos, parsed]);
  useEffect(() => setActive(0), [q]);

  async function build(name: string) {
    if (busy) return;
    setBusy(true);
    setOpen(false);
    say(`Reading ${name} on GitHub…`);
    try {
      const res = await fetch('/api/repos', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url: name }) });
      const data = await res.json();
      if (!res.ok) { say(data.error || "Couldn't build that repo.", true); return; }
      const b: Building = data.repo;
      if (!known.current?.has(b.name)) {
        known.current?.add(b.name);
        city.current?.add(b);
        setList((rs) => (rs.some((r) => r.name === b.name) ? rs : [...rs, b]));
      }
      say(data.existed ? `${b.displayName} is already in the city. Taking you there.` : `${b.displayName} became a ${TYPES[b.kind].toLowerCase()} on lot ${b.lot + 1}.`);
      go(b.name);
      setQ('');
    } catch {
      say("Can't reach the server. Try again.", true);
    } finally {
      setBusy(false);
    }
  }

  function choose(o: Option | undefined) {
    if (!o) {
      if (q.trim()) say(`Nothing matches “${q.trim()}”. Paste a public repo URL to build it.`, true);
      return;
    }
    if (o.type === 'build') { build(o.name); return; }
    go(o.repo.name);
    setOpen(false);
    setQ('');
    input.current?.blur();
  }

  function onKey(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setActive((a) => Math.min(options.length - 1, a + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
    else if (e.key === 'Escape') { setOpen(false); }
  }

  const s = repos.find((r) => r.name === sel) || null;
  // Tell the city what the bar and the panel cover, so the selected building is framed in the rest.
  const picked = s?.name;
  useEffect(() => {
    const tell = () => {
      const box = panel.current?.getBoundingClientRect();
      if (!box) { city.current?.setClear({ top: 0, right: 0, bottom: 0, left: 0 }); return; }
      const across = box.width > window.innerWidth * 0.6; // on a phone it lies across the bottom, elsewhere it stands on the right
      const top = (document.querySelector('.bar')?.getBoundingClientRect().bottom || 0) + 44; // room for the label over the roof
      city.current?.setClear({ top, left: 0, bottom: across ? window.innerHeight - box.top : 16, right: !across && !mini ? window.innerWidth - box.left : 0 });
    };
    tell();
    const ro = new ResizeObserver(tell);
    if (panel.current) ro.observe(panel.current);
    window.addEventListener('resize', tell);
    return () => { ro.disconnect(); window.removeEventListener('resize', tell); };
  }, [picked, mini]);
  const showList = open && q.trim().length > 0;
  const cta = busy ? 'Building…' : options[active]?.type === 'build' || (parsed && !options.length) ? 'Build' : 'Go';

  return (
    <>
      <div className="stage" ref={stage} />
      <div className="labels" ref={labels} />

      <header className="bar">
        <div className="hud brand">
          <b>
            <svg width="24" height="24" viewBox="0 0 28 28" aria-hidden="true"><rect x="3" y="11" width="22" height="14" fill="currentColor" /><rect x="1" y="8" width="26" height="3" fill="currentColor" /><rect x="6" y="14" width="7" height="5" fill="#e2531f" /></svg>
            <span className="name">RepoVille</span>
          </b>
          <span className="count mono small muted">{repos.length} {repos.length === 1 ? 'repo' : 'repos'} in the city</span>
        </div>

        <form className="hud search" autoComplete="off" onSubmit={(e) => { e.preventDefault(); choose(options[active] || (parsed ? { type: 'build', name: parsed } : undefined)); }}>
          <label htmlFor="q" className="sr">Search the city or paste a public repo URL</label>
          <input
            id="q" ref={input} value={q} role="combobox" aria-expanded={showList} aria-controls="results" aria-autocomplete="list"
            aria-activedescendant={showList && options[active] ? `opt-${active}` : undefined}
            onChange={(e) => { setQ(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 120)} onKeyDown={onKey}
            placeholder="Search or paste a URL"
          />
          <button className={'btn pri' + (q.trim() || busy ? '' : ' idle')} disabled={busy}>{cta}</button>
          {showList && (
            <ul id="results" role="listbox" className="results">
              {options.map((o, i) => (
                <li key={o.type === 'build' ? 'build' : o.repo.name} id={`opt-${i}`} role="option" aria-selected={i === active}
                  className={i === active ? 'on' : ''} onMouseDown={(e) => { e.preventDefault(); choose(o); }} onMouseEnter={() => setActive(i)}>
                  {o.type === 'build' ? (
                    <><b className="mono">Build {o.name}</b><span className="small muted">New building from GitHub</span></>
                  ) : (
                    <><b className="mono">{o.repo.displayName}</b><span className="small muted">{[TYPES[o.repo.kind], o.repo.language, o.repo.description].filter(Boolean).join(' · ')}</span></>
                  )}
                </li>
              ))}
              {!options.length && <li className="none small muted">No repo in the city matches. Paste a GitHub URL to build one.</li>}
            </ul>
          )}
        </form>

        <div className="hud right">
          {me?.user ? (
            <button className="btn who" onClick={signOut} title="Sign out">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={me.user.avatar} alt="" width={24} height={24} /><span className="mono small">{me.user.login}</span>
            </button>
          ) : me?.signIn ? (
            <a className="btn" href="/api/auth/login">Sign in with GitHub</a>
          ) : null}
          <button className="btn icon" aria-label="Night mode" title={night ? 'Switch to day (N)' : 'Switch to night (N)'} aria-pressed={night} onClick={() => setNight(!night)}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              {night ? <><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></> : <path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z" />}
            </svg>
          </button>
        </div>
      </header>

      {asking && (
        <form className="hud ask" onSubmit={(e) => { e.preventDefault(); const v = (new FormData(e.currentTarget).get('me') as string || '').trim().replace(/^@/, '').toLowerCase(); if (!v) return; localStorage.setItem('rv-me', v); setGuess(v); setAsking(false); goVilla([v]); }}>
          <label htmlFor="me" className="small"><b>Your GitHub user</b></label>
          <div className="row">
            <input id="me" name="me" className="mono" autoFocus defaultValue={guess || ''} placeholder="octocat" autoComplete="off" autoCapitalize="none" spellCheck={false} />
            <button className="btn pri">Show</button>
          </div>
          <p className="small muted">Your public repos, side by side. Saved in this browser only.</p>
        </form>
      )}

      {hood && (
        <div className="hud hoodbar" role="status">
          <span className="small"><b className="mono">{hood}</b>{"'s neighborhood · "}{hoodCount} {hoodCount === 1 ? 'repo' : 'repos'}</span>
          {hood === guess && <button className="btn link small" onClick={() => setAsking(true)}>Not you?</button>}
          <button className="btn icon" aria-label="Close the neighborhood" title="Close (Esc)" onClick={closeHood}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </div>
      )}

      {toast && <p className={'hud toast' + (toast.err ? ' err' : '')} role="status">{toast.text}</p>}

      {loaded && (
        <div className="hud zoomseg" role="group" aria-label="View">
          <button aria-pressed={view === 'villa'} onClick={() => goVilla()}>My villa</button>
          <button aria-pressed={view === 'world'} onClick={goWorld}>World</button>
        </div>
      )}
      {view === 'villa' && (
        <aside className="hud villa" aria-label="Your villa">
          <p className="ov">Your villa · {mine.length}</p>
          {byOwner.map((g) => (
            <div key={g.owner} className="group">
              <button className="btn link small owner" onClick={() => { city.current?.flyHome(g.owner); }}>{g.owner}</button>
              <ul>{g.repos.map((r) => <li key={r.name}><button className="lb" style={{ position: 'static' }} onClick={() => go(r.name)}>{r.displayName.split('/')[1]}</button></li>)}</ul>
            </div>
          ))}
          {!mine.length && <p className="small muted">{me?.user ? 'Nothing here yet. Pick the repos that become your buildings.' : 'None of these owners has a building yet.'}</p>}
          {me?.user && <button className="btn" onClick={() => setPicking(true)}>Add repos</button>}
          {preview && !me?.user && <p className="small muted">Preview of the villa of {preview.join(', ')}.</p>}
          <p className="note">Everyone else&apos;s buildings are white models while you&apos;re here.</p>
        </aside>
      )}
      {picking && me?.user && <VillaPicker installUrl={me.installUrl!} inCity={new Set(list.map((r) => r.name))} onClose={() => setPicking(false)} onBuilt={built} />}

      {noGl && (
        <div className="hud nogl">
          <p className="ov">No 3D in this browser</p>
          <p className="small" style={{ margin: 0 }}>Your browser didn't allow WebGL, so the city is shown as a list. Turn on hardware acceleration to see it in 3D.</p>
          <ul>{repos.map((r) => <li key={r.name}><button className="lb" style={{ position: 'static' }} onClick={() => setSel(r.name)}>{r.displayName}</button> <span className="small muted">{TYPES[r.kind]}</span></li>)}</ul>
        </div>
      )}

      {loaded && repos.length === 0 && (
        <div className="hud empty">
          <p className="ov">Empty city</p>
          <p style={{ margin: 0, fontWeight: 700, fontSize: 18 }}>Paste a public repository URL to raise the first building.</p>
          <p className="small muted" style={{ margin: 0 }}>It stays in the city, and everyone who comes by will see it.</p>
        </div>
      )}

      {s && (
        <aside ref={panel} className={'hud panel' + (mini ? ' mini' : '')} aria-live="polite">
          <div className="head">
            <div>
              <p className="ov">{TYPES[s.kind]} · lot {s.lot + 1}</p>
              <h2>{s.displayName.split('/').map((part, i, all) => <span key={i}>{part}{i < all.length - 1 ? '/' : ''}</span>)}</h2>
            </div>
            <button className="btn icon" aria-expanded={!mini} aria-label={mini ? 'Show details' : 'Hide details'} title={mini ? 'Show details' : 'Hide details'} onClick={() => setMini(!mini)}>
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={mini ? 'M6 15l6-6 6 6' : 'M6 9l6 6 6-6'} /></svg>
            </button>
          </div>
          {!mini && <>
          {s.description && <p className="small">{s.description}</p>}
          <p className="mono small muted">{[s.language, `${s.stars.toLocaleString('en-US')} ★`, `${s.forks.toLocaleString('en-US')} forks`].filter(Boolean).join(' · ')}</p>
          <p className="small"><b>Why a {TYPES[s.kind].toLowerCase()}:</b> {KIND_TEXT[s.kind].toLowerCase()}.</p>
          <div className="tags">{s.reasons.map((r) => <span key={r}>{r}</span>)}</div>
          <div className="row">
            <a className="btn" href={s.url} target="_blank" rel="noopener noreferrer">View on GitHub</a>
            {hood !== ownerOf(s.name) && <button className="btn" onClick={() => showHood(s.name)}>Neighborhood</button>}
          </div>
          <p className="note">Security comes later: only the owner will see the building&apos;s real state.</p>
          </>}
        </aside>
      )}

      {hint && <>
      <div className="hud keys mouse"><span className="kbd">WASD</span> move · drag to turn · scroll or <span className="kbd">+</span><span className="kbd">-</span> zoom · <span className="kbd">/</span> search · <span className="kbd">N</span> night</div>
      <div className="hud keys touch">drag to turn · two fingers to zoom and move</div>
      </>}
    </>
  );
}
