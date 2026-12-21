'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createCity } from '@/components/cityEngine';
import { SecurityDemo } from '@/components/SecurityDemo';
import { TYPES, KIND_TEXT, parseRepo } from '@/lib/classify.mjs';
import { searchRepos, warmSearch } from '@/lib/search.mjs';
import { fetchText, watchRepos } from '@/lib/live';
import type { Building } from '@/lib/store';

type City = ReturnType<typeof createCity>;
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
  const [demo, setDemo] = useState(false); // playing the security game on a sample building
  const dayOrNight = useRef(false); // what it was before the game
  const [mini, setMini] = useState(false); // details hidden: the building stays selected, and so does the choice
  const panel = useRef<HTMLElement>(null);
  const [noGl, setNoGl] = useState(false);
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
      if (e.key === 'Escape') { c?.select(null, false); setSel(null); }
    };
    window.addEventListener('keydown', keys);
    return () => { stop(); window.removeEventListener('keydown', keys); c?.dispose(); city.current = null; };
  }, [say]);

  const play = useCallback(() => { setNight((n) => { dayOrNight.current = n; return n; }); setSel(null); setOpen(false); setDemo(true); }, []);
  const leave = useCallback(() => { setDemo(false); setNight(dayOrNight.current); }, []);
  // ?play=security opens the game right away, so it can be shared as a link.
  useEffect(() => { if (loaded && new URLSearchParams(window.location.search).get('play') === 'security') play(); }, [loaded, play]);

  useEffect(() => { city.current?.setNight(night); document.body.classList.toggle('noite', night); }, [night]);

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
  const picked = demo ? 'demo' : s?.name;
  useEffect(() => {
    const tell = () => {
      const box = panel.current?.getBoundingClientRect();
      if (!box) { city.current?.setClear({ top: 0, right: 0, bottom: 0, left: 0 }); return; }
      const across = box.width > window.innerWidth * 0.6; // on a phone it lies across the bottom, elsewhere it stands on the right
      const top = (document.querySelector('.bar')?.getBoundingClientRect().bottom || 0) + 44; // room for the label over the roof
      city.current?.setClear({ top, left: 0, bottom: across ? window.innerHeight - box.top : 16, right: !across && (demo || !mini) ? window.innerWidth - box.left : 0 });
    };
    tell();
    const ro = new ResizeObserver(tell);
    if (panel.current) ro.observe(panel.current);
    window.addEventListener('resize', tell);
    return () => { ro.disconnect(); window.removeEventListener('resize', tell); };
  }, [picked, mini, demo]);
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
          <button className="btn icon" aria-label="Night mode" title={night ? 'Switch to day (N)' : 'Switch to night (N)'} aria-pressed={night} onClick={() => setNight(!night)}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              {night ? <><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></> : <path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z" />}
            </svg>
          </button>
        </div>
      </header>

      {toast && <p className={'hud toast' + (toast.err ? ' err' : '')} role="status">{toast.text}</p>}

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

      {demo && <SecurityDemo city={city} panel={panel} setNight={setNight} onLeave={leave} />}

      {!demo && loaded && !noGl && (
        <button className={'hud play' + (s ? ' aside' : '')} onClick={play}><span className="dot" aria-hidden="true" />Play the security demo</button>
      )}

      {s && !demo && (
        <aside ref={panel} className={'hud panel' + (mini ? ' mini' : '')} aria-live="polite">
          <div className="head">
            <div>
              <p className="ov">{TYPES[s.kind]} · lot {s.lot + 1}</p>
              <h2>{s.displayName}</h2>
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
          <a className="btn" href={s.url} target="_blank" rel="noopener noreferrer">View on GitHub</a>
          <p className="note">Security comes later: only the owner will see the building&apos;s real state.</p>
          </>}
        </aside>
      )}

      <div className="hud keys mouse"><span className="kbd">WASD</span> move · drag to turn · scroll or <span className="kbd">+</span><span className="kbd">-</span> zoom · <span className="kbd">/</span> search · <span className="kbd">N</span> night</div>
      <div className="hud keys touch">drag to turn · two fingers to zoom and move</div>
    </>
  );
}
