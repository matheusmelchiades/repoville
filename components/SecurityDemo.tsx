'use client';
import { useEffect, useReducer, useRef, useState, type RefObject } from 'react';
import type { createCity, SecurityView } from '@/components/cityEngine';
import { FAST, HOLD, HOUR, PROTECTIONS, SAMPLE_FLAW, canHold, clock, nextProtection, start, step, type Security } from '@/lib/security.mjs';

// The security game, played on a sample building that exists only in this tab. Everything is
// simulated: no real repo is read, and no real flaw is ever shown here. The real thing needs the
// owner to be signed in first.
const NAME = 'demo/shop-api';
const SAMPLE = {
  name: NAME, displayName: NAME, description: null, language: 'TypeScript', stars: 420, forks: 20, contributors: 4, code: 1500,
  kind: 'sobrado' as const, reasons: [], url: '', addedAt: '',
};
const STEPS = ['Normal day', 'Intruder', 'Fix', 'Lights on'];
const SKIP = 12; // hours

type City = ReturnType<typeof createCity>;
type Props = { city: RefObject<City | null>; panel: RefObject<HTMLElement | null>; setNight: (on: boolean) => void; onLeave: () => void };

const LIGHTS = { fast: true, steady: null, late: false };
function view(s: Security, replay: boolean): SecurityView {
  const next = s.phase === 'calm' ? nextProtection(s)?.id ?? null : null;
  const base = { have: s.have, next, works: false, outline: null, lights: s.reputation ? LIGHTS[s.reputation] : null };
  if (s.phase === 'attack') return { ...base, outline: '#e2531f', thief: 'arrive' };
  if (s.phase === 'invaded') return { ...base, outline: '#c4372f', thief: 'enter', lights: false };
  if (s.phase === 'fixed') return { ...base, outline: s.late ? '#8fa3b5' : '#4fb394', works: s.late, thief: replay ? 'replay' : s.late ? 'escape' : 'leave' };
  return { ...base, thief: null };
}

const Check = () => <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="M3 9.5l4 4 8-9" fill="none" stroke="currentColor" strokeWidth="2.2" /></svg>;
const Box = () => <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><rect x="3.5" y="3.5" width="11" height="11" fill="none" stroke="currentColor" strokeWidth="1.5" /></svg>;

export function SecurityDemo({ city, panel, setNight, onLeave }: Props) {
  const [s, act] = useReducer(step, null, start);
  const [replay, setReplay] = useState(false);
  const { phase } = s, open = phase === 'attack' || phase === 'invaded';
  const title = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const c = city.current; c?.addSample(SAMPLE); c?.select(NAME, true);
    return () => c?.remove(NAME);
  }, [city]);

  // Only what shows in the city, so the clock doesn't touch the scene every second.
  const shown = JSON.stringify(view(s, replay));
  useEffect(() => { city.current?.security(NAME, JSON.parse(shown)); }, [city, shown]);
  // Once there is a reputation it stays night, because it shows in the lights.
  const dark = phase !== 'calm' || s.reputation !== null;
  useEffect(() => { setNight(dark); }, [dark, setNight]);
  useEffect(() => { city.current?.select(NAME, true); title.current?.focus({ preventScroll: true }); if (panel.current) panel.current.scrollTop = 0; }, [phase, city, panel]);
  useEffect(() => {
    if (phase !== 'attack') return;
    let last = Date.now();
    const t = window.setInterval(() => { const now = Date.now(); act({ type: 'wait', ms: now - last }); last = now; }, 1000);
    return () => window.clearInterval(t);
  }, [phase]);

  const flaw = s.flaw, at = phase === 'calm' ? 0 : open ? 1 : s.late ? 2 : 3;
  const hours = Math.max(1, Math.round(s.elapsed / HOUR));

  return (
    <aside ref={panel} className="hud panel game" aria-label="Security demo">
      <div className="head">
        <div><p className="ov">Security demo</p><h2>{NAME}</h2></div>
        <button className="btn icon" aria-label="Leave the demo" title="Leave the demo" onClick={onLeave}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
        </button>
      </div>
      <ol className="steps">{STEPS.map((t, i) => <li key={t} className={i === at ? 'on' : i < at ? 'past' : ''} aria-current={i === at ? 'step' : undefined}>{t}</li>)}</ol>

      {phase === 'calm' && <>
        <span className="state"><i />Safe</span>
        <h3 ref={title} tabIndex={-1} style={{ outline: 'none' }}>{s.have.length === PROTECTIONS.length ? 'Your building is well guarded' : 'Make your building safer'}</h3>
        <p className="small">Each protection you turn on in the repo becomes a piece of the building, and gives you more time when someone shows up.</p>
        <ul className="pieces">{PROTECTIONS.map((p) => {
          const have = s.have.includes(p.id), next = nextProtection(s)?.id === p.id;
          return <li key={p.id}><button className={have ? 'have' : next ? 'next' : ''} aria-pressed={have} onClick={() => act({ type: 'protect', id: p.id })}>
            {have ? <Check /> : <Box />}<span><b>{p.task}</b><span className="small muted">{p.piece} · {p.gives}{p.hours ? `, +${p.hours}\u00a0h` : ''}</span></span>
          </button></li>;
        })}</ul>
        <button className="btn pri" onClick={() => { setReplay(false); act({ type: 'attack', flaw: SAMPLE_FLAW }); }}>Bring the intruder</button>
      </>}

      {open && flaw && <>
        <span className={'state ' + phase}><i />{phase === 'attack' ? 'Under attack' : 'Invaded'}</span>
        <div className="timer"><span className="ov">{phase === 'attack' ? 'The intruder gets in within' : 'Time is up'}</span><b>{clock(s.left)}</b></div>
        <h3 ref={title} tabIndex={-1} style={{ outline: 'none' }}>{phase === 'attack' ? flaw.title : 'The intruder is inside'}</h3>
        <p className="small">{phase === 'attack' ? flaw.text : 'Nothing is destroyed: the building goes into renovation. The fix still sends the intruder away.'}</p>
        <div><p className="diff"><del>{flaw.pkg} {flaw.bad}</del><br /><ins>{flaw.pkg} {flaw.good}</ins></p><p className="sim" style={{ marginTop: 4 }}>{flaw.id} · {flaw.severity}</p></div>
        {s.emptyPush && <p className="note" role="status"><b>The intruder is still here.</b> You pushed, but the lockfile still has {flaw.pkg} {flaw.bad}.</p>}
        <button className="btn pri" onClick={() => act({ type: 'push', version: flaw.good })}>Push the fix</button>
        <div className="pair">
          <button className="btn" onClick={() => act({ type: 'push', version: flaw.bad })}>Push an empty commit</button>
          {canHold(s) && <button className="btn" onClick={() => act({ type: 'hold' })}>Hold the gate, +{HOLD} h</button>}
          {phase === 'attack' && <button className="btn" onClick={() => act({ type: 'wait', ms: SKIP * HOUR })}>Skip {SKIP} h</button>}
        </div>
      </>}

      {phase === 'fixed' && flaw && !replay && <>
        <span className={'state' + (s.late ? ' works' : '')}><i />{s.late ? 'In renovation' : 'Safe'}</span>
        <h3 ref={title} tabIndex={-1} style={{ outline: 'none' }}>{s.late ? 'The intruder is gone, and the works begin' : s.reputation === 'fast' ? 'The intruder is gone, and every light is on' : 'The intruder is gone'}</h3>
        <p className="small">{s.late ? `The fix came after ${hours} h, past the deadline. The windows stay dark until you answer the next one in time.`
          : s.reputation === 'fast' ? `You answered within ${hours} h. The lights are what the city sees: someone takes care of this building.`
          : `You answered within ${hours} h, in time. Answer within ${FAST} h to light the whole building.`}</p>
        <button className="btn pri" onClick={() => setReplay(true)}>Watch the replay</button>
        <button className="btn" onClick={() => act({ type: 'done' })}>Back to a normal day</button>
      </>}

      {phase === 'fixed' && flaw && replay && <>
        <h3>{s.late ? 'How the intruder got in' : 'What you stopped'}</h3>
        <ol className="replay">{flaw.replay.map(([a, b], i) => <li key={a}><b>{i + 1}</b><span><b>{a}</b><i className="small muted">{b}</i></span></li>)}</ol>
        <button className="btn pri" onClick={() => { setReplay(false); act({ type: 'done' }); }}>Back to a normal day</button>
      </>}

      <p className="sim">Simulation. No real repo is being checked.</p>
    </aside>
  );
}
