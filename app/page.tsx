'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createCity } from '@/components/cityEngine';
import { TYPES, KIND_TEXT, parseRepo } from '@/lib/classify.mjs';
import { searchRepos, warmSearch } from '@/lib/search.mjs';
import { fetchText, watchRepos } from '@/lib/live';
import { ownerOf } from '@/lib/villa.mjs';
import type { Building } from '@/lib/store';
import { VillaPicker } from '@/components/VillaPicker';

type City = ReturnType<typeof createCity>;
type Me = { signIn: boolean; user?: { login: string; avatar: string } | null; owners?: string[]; installUrl?: string };
type Option = { type: 'repo'; repo: Building } | { type: 'build'; name: string } | { type: 'villa'; owner: string; count: number };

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
  const [down, setDown] = useState(false); // the city could not be read, which is not the same as an empty one
  const [retrying, setRetrying] = useState(false);
  const feed = useRef<ReturnType<typeof watchRepos> | null>(null);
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
  // The GitHub user someone typed as theirs, kept in this browser only.
  const [guess, setGuess] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [askNote, setAskNote] = useState('');
  useEffect(() => setGuess(localStorage.getItem('rv-me')), []);
  // Your villa: your buildings and your orgs'. "villa" shows them as a scale model, round a square;
  // "world" is the whole city as everyone sees it, with yours marked where they stand. ?as=owner1,owner2 previews a villa without signing in.
  const [me, setMe] = useState<Me | null>(null);
  const [preview, setPreview] = useState<string[] | null>(null);
  const [view, setView] = useState<'villa' | 'world' | null>(null);
  const [picking, setPicking] = useState(false);
  // The first visit of someone who isn't signed in starts on the welcome: sign in, or just look around.
  const [welcome, setWelcome] = useState(false);
  const [more, setMore] = useState<Set<string>>(new Set()); // villa owners whose whole list is open
  // Yours, and the ones on show: someone else's villa is a visit, and "My villa" always leads back to yours.
  const own = useMemo(() => me?.owners || (guess ? [guess] : []), [me, guess]);
  const owners = useMemo(() => preview || own, [preview, own]);
  const visiting = !!preview && !preview.every((o) => own.includes(o));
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

    const live = feed.current = watchRepos((list, v) => {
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
      setDown(false);
      if (fresh.length === 1) say(`${fresh[0].displayName} just joined the city.`);
      else if (fresh.length > 1) say(`${fresh.length} new repos just joined the city.`);
    }, () => { setLoaded(true); setDown(true); });

    const keys = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).tagName === 'INPUT' || document.querySelector('dialog[open]')) return;
      if (e.key === '/' && !document.body.classList.contains('welcoming')) { e.preventDefault(); if (!input.current) { c?.setModel(false); setView('world'); } setTimeout(() => input.current?.focus(), 50); }
      if (e.key === 'n' || e.key === 'N') setNight((n) => !n);
      if (e.key === 'Escape') { c?.select(null, false); setSel((s) => { if (!s) setAsking(false); return null; }); }
    };
    window.addEventListener('keydown', keys);
    return () => { live.stop(); window.removeEventListener('keydown', keys); c?.dispose(); city.current = null; };
  }, [say]);

  useEffect(() => { document.body.classList.toggle('welcoming', welcome); }, [welcome]);
  // While the welcome is up the camera cruises over the streets behind it, as a showcase.
  useEffect(() => {
    if (!loaded) return;
    city.current?.setSpin(welcome);
    if (welcome) setView('world');
  }, [welcome, loaded]);
  // With no villa to open, the page starts on the World.
  useEffect(() => { if (loaded && me && !welcome) setView((v) => v || 'world'); }, [loaded, me, welcome]);
  useEffect(() => { city.current?.setNight(night); document.body.classList.toggle('noite', night); }, [night]);

  useEffect(() => {
    const params = new URLSearchParams(location.search), as = params.get('as'), after = params.get('villa');
    if (as) setPreview(as.split(',').map((o) => o.trim().toLowerCase()).filter(Boolean));
    fetch('/api/me').then((r) => r.json()).then((m: Me) => {
      setMe(m);
      if (m.signIn && !m.user && !as && !after && localStorage.getItem('rv-welcome') !== 'seen') setWelcome(true);
      if (after === 'pick' && m.user) setPicking(true);
      if (after) history.replaceState(null, '', location.pathname + (as ? `?as=${as}` : ''));
    }).catch(() => setMe({ signIn: false }));
    if (params.get('signin') === 'failed') say("GitHub didn't sign you in. Try again.", true);
  }, [say]);
  useEffect(() => { city.current?.setVilla(owners.length ? owners : null); }, [owners, loaded]);
  const byName = useMemo(() => new Map(list.map((r) => [r.name, r])), [list]);
  const villas = useMemo(() => new Set(list.map((r) => ownerOf(r.name))).size, [list]);
  const mine = useMemo(() => list.filter((r) => owners.includes(ownerOf(r.name))), [list, owners]);
  // The first time the villa has buildings, go there.
  const wentHome = useRef(false);
  useEffect(() => {
    if (wentHome.current || !loaded || !mine.length || sel) return;
    wentHome.current = true; showVilla(owners);
  }, [loaded, mine.length]); // eslint-disable-line react-hooks/exhaustive-deps
  function showVilla(who: string[]) {
    city.current?.setVilla(who);
    if (city.current && !city.current.setModel(true)) { setView('world'); return false; }
    setView('villa');
    return true;
  }
  function ask(note = '') { setAskNote(note); setAsking(true); }
  // Your own villa, ending any visit. Someone who isn't signed in is asked whose it is, never sent straight to GitHub.
  function goMine(who = own) {
    if (!who.length) { ask(); return; }
    setAsking(false);
    setPreview(null);
    history.replaceState(null, '', location.pathname);
    if (showVilla(who)) return;
    if (me?.user) setPicking(true); else ask(`No repos from ${who.join(', ')} in the city yet. Add one from the World's search.`);
  }
  function goWorld() { setView('world'); city.current?.setModel(false); city.current?.flyWorld(); }
  // From the model to the building's real lot in the city.
  function onMap(name: string) { setView('world'); city.current?.setModel(false); go(name); }
  function lookAround() { localStorage.setItem('rv-welcome', 'seen'); setWelcome(false); goWorld(); }
  // Someone's villa, from the World's search: a preview, as with ?as=owner.
  function openVilla(v: string) {
    setPreview([v]);
    history.replaceState(null, '', `${location.pathname}?as=${encodeURIComponent(v)}`);
    setAsking(false);
    showVilla([v]);
  }
  async function signOut() { await fetch('/api/auth/logout', { method: 'POST' }); location.reload(); }
  function built(list: Building[]) {
    for (const b of list) if (!known.current?.has(b.name)) { known.current?.add(b.name); city.current?.add(b); }
    setList((rs) => [...rs, ...list.filter((b) => !rs.some((r) => r.name === b.name))]);
    setPicking(false);
    if (list.length) { say(`${list.length} ${list.length === 1 ? 'building' : 'buildings'} in your villa.`); setTimeout(() => goMine(), 300); }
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


  const byOwner = useMemo(() => owners.map((o) => ({ owner: o, repos: mine.filter((r) => ownerOf(r.name) === o) })).filter((g) => g.repos.length), [owners, mine]);
  const parsed = parseRepo(q);
  const options: Option[] = useMemo(() => {
    const hits = searchRepos(q, repos, 7).map((repo) => ({ type: 'repo' as const, repo }));
    if (parsed && !repos.some((r) => r.name === parsed)) return [{ type: 'build' as const, name: parsed }, ...hits];
    // An owner on its own opens their villa.
    const who = q.trim().replace(/^@/, '').toLowerCase(), count = !who || who.includes('/') ? 0 : repos.filter((r) => ownerOf(r.name) === who).length;
    return count ? [{ type: 'villa' as const, owner: who, count }, ...hits] : hits;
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
    if (o.type === 'villa') { openVilla(o.owner); setOpen(false); setQ(''); input.current?.blur(); return; }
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
      if (!box) {
        // With nothing selected in the villa, its list covers the left, or the bottom on a phone.
        const list = view === 'villa' ? document.querySelector('.hud.villa')?.getBoundingClientRect() : null;
        const below = !!list && list.width > window.innerWidth * 0.6;
        city.current?.setClear({ top: list ? document.querySelector('.bar')?.getBoundingClientRect().bottom || 0 : 0, right: 0, bottom: list && below ? window.innerHeight - list.top : 0, left: list && !below ? list.right : 0 });
        return;
      }
      const across = box.width > window.innerWidth * 0.6; // on a phone it lies across the bottom, elsewhere it stands on the right
      const top = (document.querySelector('.bar')?.getBoundingClientRect().bottom || 0) + 44; // room for the label over the roof
      city.current?.setClear({ top, left: 0, bottom: across ? window.innerHeight - box.top : 16, right: !across && !mini ? window.innerWidth - box.left : 0 });
    };
    tell();
    const ro = new ResizeObserver(tell);
    if (panel.current) ro.observe(panel.current);
    const list = document.querySelector('.hud.villa'); if (list) ro.observe(list);
    window.addEventListener('resize', tell);
    return () => { ro.disconnect(); window.removeEventListener('resize', tell); };
  }, [picked, mini, view]);
  const showList = open && q.trim().length > 0;
  const cta = busy ? 'Building…' : options[active]?.type === 'build' || (parsed && !options.length) ? 'Build' : 'Go';

  return (
    <>
      <div className="stage" ref={stage} />
      <div className={'labels' + (me && !welcome ? '' : ' off')} ref={labels} />

      <header className="bar">
        <div className="hud brand">
          <b>
            <Mark size={24} />
            <span className="name">RepoVille</span>
          </b>
          {loaded && me && !welcome && (
            <div className="seg inbar" role="group" aria-label="View">
              <button aria-pressed={view === 'villa' && !visiting} onClick={() => goMine()}>My villa</button>
              <button aria-pressed={view === 'world'} onClick={goWorld}>World</button>
            </div>
          )}
        </div>

        <div className="hud right">
          {welcome ? null : me?.user ? (
            <button className="btn who" popoverTarget="account" aria-label={`Account: ${me.user.login}`}>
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
      {me?.user && (
        <div id="account" popover="auto" className="hud account">
          <p className="small muted">Signed in as <b className="mono">{me.user.login}</b></p>
          <button className="btn" onClick={signOut}>Sign out</button>
        </div>
      )}

      {asking && (
        <form className="hud ask" aria-label="Your villa" onKeyDown={(e) => { if (e.key === 'Escape') setAsking(false); }}
          onSubmit={(e) => { e.preventDefault(); const v = (new FormData(e.currentTarget).get('me') as string || '').trim().replace(/^@/, '').toLowerCase(); if (!v) return; localStorage.setItem('rv-me', v); setGuess(v); goMine([v]); }}>
          <div className="head">
            <p className="ov">Your villa</p>
            <Close label="Close" onClick={() => setAsking(false)} />
          </div>
          {askNote && <p className="note" role="status">{askNote}</p>}
          {me?.signIn && <a className="btn pri" href="/api/auth/login">Continue with GitHub</a>}
          <label htmlFor="me" className="small"><b>{me?.signIn ? 'Or type your GitHub user' : 'Your GitHub user'}</b></label>
          <div className="row">
            <input id="me" name="me" className="mono" autoFocus defaultValue={guess || ''} placeholder="octocat" autoComplete="off" autoCapitalize="none" spellCheck={false} />
            <button className={'btn' + (me?.signIn ? '' : ' pri')}>Show</button>
          </div>
          <p className="small muted">Your public repos, round a square. Saved in this browser only.</p>
        </form>
      )}

      {welcome && (
        <section className="welcome" aria-labelledby="welcome-title">
          <Mark size={96} />
          <h1 id="welcome-title">RepoVille</h1>
          <p className="lead">Your repos, as a city. Anyone can walk it. Sign in to build your villa.</p>
          <div className="go">
            <a className="btn pri" href="/api/auth/login" onClick={() => localStorage.setItem('rv-welcome', 'seen')}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 0 0-3.2 19.5c.5.1.7-.2.7-.5v-1.8c-2.8.6-3.4-1.2-3.4-1.2-.5-1.2-1.1-1.5-1.1-1.5-.9-.6.1-.6.1-.6 1 .1 1.5 1 1.5 1 .9 1.5 2.4 1.1 2.9.8.1-.7.4-1.1.6-1.3-2.2-.3-4.6-1.1-4.6-5 0-1.1.4-2 1-2.7-.1-.3-.4-1.3.1-2.7 0 0 .8-.3 2.7 1a9.4 9.4 0 0 1 5 0c1.9-1.3 2.7-1 2.7-1 .5 1.4.2 2.4.1 2.7.6.7 1 1.6 1 2.7 0 3.9-2.3 4.7-4.6 5 .4.3.7 1 .7 1.9V21c0 .3.2.6.7.5A10 10 0 0 0 12 2z" /></svg>
              Continue with GitHub
            </a>
            <button className="btn light" onClick={lookAround}>Just look around</button>
          </div>
          <p className="fine mono">Read-only · flaws only for the owner</p>
        </section>
      )}

      {view === 'world' && me && !welcome && (
        <aside className={'hud world' + (s ? ' busy' : '')} aria-label="World">
          <p className="ov">World</p>
          <div className="nums">
            <div><b className="mono">{down ? '–' : list.length.toLocaleString('en-US')}</b><span className="small muted">{list.length === 1 ? 'building' : 'buildings'}</span></div>
            <div><b className="mono">{down ? '–' : villas.toLocaleString('en-US')}</b><span className="small muted">{villas === 1 ? 'villa' : 'villas'}</span></div>
          </div>
          <p className="small muted">Facades and reputation only. Nobody sees a flaw here, not even yours.</p>
            <form className="search find" autoComplete="off" onSubmit={(e) => { e.preventDefault(); choose(options[active] || (parsed ? { type: 'build', name: parsed } : undefined)); }}>
              <label htmlFor="q" className="ov">Find a villa or repo</label>
              <input
                id="q" ref={input} value={q} role="combobox" aria-expanded={showList} aria-controls="results" aria-autocomplete="list"
                aria-activedescendant={showList && options[active] ? `opt-${active}` : undefined}
                onChange={(e) => { setQ(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 120)} onKeyDown={onKey}
                placeholder="owner, owner/repo or a URL"
              />
              <button className={'btn pri' + (q.trim() || busy ? '' : ' idle')} disabled={busy}>{cta}</button>
              {showList && (
                <ul id="results" role="listbox" className="results">
                  {options.map((o, i) => (
                    <li key={o.type === 'build' ? 'build' : o.type === 'villa' ? 'villa' : o.repo.name} id={`opt-${i}`} role="option" aria-selected={i === active}
                      className={i === active ? 'on' : ''} onMouseDown={(e) => { e.preventDefault(); choose(o); }} onMouseEnter={() => setActive(i)}>
                      {o.type === 'build' ? (
                        <><b className="mono">Build {o.name}</b><span className="small muted">New building from GitHub</span></>
                      ) : o.type === 'villa' ? (
                        <><b className="mono">{o.owner}</b><span className="small muted">Villa · {o.count} {o.count === 1 ? 'building' : 'buildings'}</span></>
                      ) : (
                        <><b className="mono">{o.repo.displayName}</b><span className="small muted">{[TYPES[o.repo.kind], o.repo.language, o.repo.description].filter(Boolean).join(' · ')}</span></>
                      )}
                    </li>
                  ))}
                  {!options.length && <li className="none small muted">No repo in the city matches. Paste a GitHub URL to build one.</li>}
                </ul>
              )}
            </form>
        </aside>
      )}
      {view === 'world' && mine.length > 0 && <button className={'hud btn back' + (visiting ? ' visit' : '')} onClick={() => showVilla(owners)}>Back to {visiting ? villaName(owners) : 'my villa'}</button>}

      {toast && <p className={'hud toast' + (toast.err ? ' err' : '')} role="status">{toast.text}</p>}

      {welcome && <div className="dim" aria-hidden="true" />}
      {loaded && me && !welcome && (
        <div className="hud zoomseg" role="group" aria-label="View">
          <button aria-pressed={view === 'villa' && !visiting} onClick={() => goMine()}>My villa</button>
          <button aria-pressed={view === 'world'} onClick={goWorld}>World</button>
        </div>
      )}
      {view === 'villa' && (
        <aside className={'hud villa' + (s ? ' busy' : '')} aria-label={visiting ? villaName(owners) : 'Your villa'}>
          <p className="ov">{visiting ? villaName(owners) : 'Your villa'} · {mine.length}</p>
          {byOwner.map((g) => (
            <div key={g.owner} className="group">
              <p className="small owner"><b>{g.owner}</b></p>
              <ul>{(more.has(g.owner) ? g.repos : g.repos.slice(0, 6)).map((r) => <li key={r.name}><button className={'row mono' + (sel === r.name ? ' on' : '')} onClick={() => go(r.name)}>{r.displayName.split('/')[1]}</button></li>)}</ul>
              {g.repos.length > 6 && !more.has(g.owner) && <button className="more small muted" onClick={() => setMore((m) => new Set(m).add(g.owner))}>+ {g.repos.length - 6} more</button>}
            </div>
          ))}
          {!mine.length && <p className="small muted">{me?.user ? 'Nothing here yet. Pick the repos that become your buildings.' : 'None of these owners has a building yet.'}</p>}
          {me?.user && !visiting && <button className="btn" onClick={() => setPicking(true)}>Add repos</button>}
          {visiting && <p className="small muted">You are visiting. My villa takes you back to yours.</p>}
          {!me?.user && !visiting && guess && <button className="more small" onClick={() => ask()}>Not {guess}? Change user</button>}
          <p className="note">A model of {visiting ? 'their' : 'your'} buildings: each owner a neighbourhood round its own square. In the city they stay on their own lots; open one and pick “See on the map”.</p>
        </aside>
      )}
      {picking && me?.user && <VillaPicker installUrl={me.installUrl!} inCity={byName} onClose={() => setPicking(false)} onBuilt={built} />}

      {noGl && (
        <div className="hud nogl">
          <p className="ov">No 3D in this browser</p>
          <p className="small" style={{ margin: 0 }}>Your browser didn't allow WebGL, so the city is shown as a list. Turn on hardware acceleration to see it in 3D.</p>
          <ul>{repos.map((r) => <li key={r.name}><button className="lb" style={{ position: 'static' }} onClick={() => setSel(r.name)}>{r.displayName}</button> <span className="small muted">{TYPES[r.kind]}</span></li>)}</ul>
        </div>
      )}

      {down && !welcome && (
        <div className="hud empty" role="alert">
          <p className="ov">City unavailable</p>
          <p style={{ margin: 0, fontWeight: 700, fontSize: 18 }}>The city didn&apos;t load.</p>
          <p className="small muted" style={{ margin: 0 }}>Our server didn&apos;t answer. Try again in a moment.</p>
          <button className="btn pri" disabled={retrying} onClick={() => { setRetrying(true); feed.current?.retry().finally(() => setRetrying(false)); }}>{retrying ? 'Trying…' : 'Try again'}</button>
        </div>
      )}
      {loaded && !down && !welcome && repos.length === 0 && (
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
            <div className="tools">
            <button className="btn icon" aria-expanded={!mini} aria-label={mini ? 'Show details' : 'Hide details'} title={mini ? 'Show details' : 'Hide details'} onClick={() => setMini(!mini)}>
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={mini ? 'M6 15l6-6 6 6' : 'M6 9l6 6 6-6'} /></svg>
            </button>
            <Close label="Close building" onClick={() => { city.current?.select(null, false); setSel(null); }} />
            </div>
          </div>
          {!mini && <>
          {s.description && <p className="small">{s.description}</p>}
          <p className="mono small muted">{[s.language, `${s.stars.toLocaleString('en-US')} ★`, `${s.forks.toLocaleString('en-US')} forks`].filter(Boolean).join(' · ')}</p>
          <p className="small"><b>Why a {TYPES[s.kind].toLowerCase()}:</b> {KIND_TEXT[s.kind].toLowerCase()}.</p>
          <div className="tags">{s.reasons.map((r) => <span key={r}>{r}</span>)}</div>
          <div className="row">
            <a className="btn" href={s.url} target="_blank" rel="noopener noreferrer">View on GitHub</a>
            {view === 'villa' && mine.some((r) => r.name === s.name) && <button className="btn" onClick={() => onMap(s.name)}>See on the map</button>}
          </div>
          <p className="note">Security comes later: only the owner will see the building&apos;s real state.</p>
          </>}
        </aside>
      )}

      {hint && me && !welcome && <>
      <div className="hud keys mouse"><span className="kbd">WASD</span> move · drag to turn · scroll or <span className="kbd">+</span><span className="kbd">-</span> zoom · <span className="kbd">/</span> search · <span className="kbd">N</span> night</div>
      <div className="hud keys touch">drag to turn · two fingers to zoom and move</div>
      </>}
    </>
  );
}

const villaName = (owners: string[]) => (owners.length === 1 ? `${owners[0]}'s villa` : `Villa of ${owners.join(', ')}`);

function Close({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" className="btn icon" aria-label={label} title={label} onClick={onClick}>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
    </button>
  );
}

// The mark: one concrete volume drawn like the city's buildings, with one window lit in orange.
function Mark({ size }: { size: number }) {
  return (
    <svg width={size * 84 / 96} height={size} viewBox="0 0 84 96" aria-hidden="true">
      <path d="M42 0 84 24 42 48 0 24Z" fill="#cfcac1" />
      <path d="M0 24 42 48V96L0 72Z" fill="#aca69c" />
      <path d="M84 24 42 48V96L84 72Z" fill="#7d776d" />
      <path d="M10 40l12 7v10l-12-7Z" fill="#e2531f" />
      <path d="M10 58l12 7v10l-12-7Z" fill="#3a3d40" />
      <path d="M58 52l14-8v10l-14 8Z" fill="#3a3d40" />
      <path d="M58 70l14-8v10l-14 8Z" fill="#3a3d40" />
    </svg>
  );
}
