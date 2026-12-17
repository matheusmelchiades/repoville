'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createCity } from '@/components/cityEngine';
import { TYPES } from '@/lib/classify.mjs';
import type { Building } from '@/lib/store';

type City = ReturnType<typeof createCity>;
const KIND_TEXT: Record<string, string> = {
  casa: 'Projeto solo',
  sobrado: 'App com banco, login ou pagamento',
  predio: 'Time e vários módulos',
  condominio: 'Monorepo ou microserviços',
  arranha: 'Projeto de que muitos dependem',
};

export default function Home() {
  const stage = useRef<HTMLDivElement>(null);
  const labels = useRef<HTMLDivElement>(null);
  const city = useRef<City | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const [repos, setRepos] = useState<Building[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [sel, setSel] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<{ text: string; err?: boolean } | null>(null);
  const [night, setNight] = useState(false);
  const [noGl, setNoGl] = useState(false);

  const say = useCallback((text: string, err = false) => {
    setToast({ text, err });
    window.clearTimeout((say as unknown as { t?: number }).t);
    (say as unknown as { t?: number }).t = window.setTimeout(() => setToast(null), 4200);
  }, []);

  useEffect(() => {
    let c: City | null = null;
    try {
      c = createCity(stage.current!, labels.current!, {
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
    let alive = true;
    const load = async () => {
      try {
        const res = await fetch('/api/repos', { cache: 'no-store' });
        const { repos } = await res.json();
        if (!alive) return;
        c?.setRepos(repos);
        setRepos(repos);
      } finally {
        if (alive) setLoaded(true);
      }
    };
    load();
    // Other people keep adding repos: pick them up every 20 s.
    const poll = window.setInterval(load, 20000);
    const keys = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).tagName === 'INPUT') return;
      if (e.key === '/') { e.preventDefault(); input.current?.focus(); }
      if (e.key === 'n' || e.key === 'N') setNight((n) => !n);
      if (e.key === 'Escape') { c?.select(null, false); setSel(null); }
    };
    window.addEventListener('keydown', keys);
    return () => { alive = false; window.clearInterval(poll); window.removeEventListener('keydown', keys); c?.dispose(); city.current = null; };
  }, []);

  useEffect(() => { city.current?.setNight(night); document.body.classList.toggle('noite', night); }, [night]);

  const looksLikeUrl = q.includes('/');
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const v = q.trim();
    if (!v || busy) return;
    if (!looksLikeUrl) {
      const hit = repos.find((r) => r.name.includes(v.toLowerCase()));
      if (hit) { city.current?.select(hit.name, true); setSel(hit.name); }
      else say(`Nada com “${v}” na cidade. Cole a URL de um repo público para construir.`, true);
      return;
    }
    setBusy(true);
    say('Lendo o repositório no GitHub…');
    try {
      const res = await fetch('/api/repos', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url: v }) });
      const data = await res.json();
      if (!res.ok) { say(data.error || 'Não deu para construir esse repo.', true); return; }
      const b: Building = data.repo;
      if (!data.existed) {
        city.current?.add(b);
        setRepos((rs) => (rs.some((r) => r.name === b.name) ? rs : [...rs, b]));
        say(`${b.displayName} virou ${TYPES[b.kind].toLowerCase()} no lote ${b.lot + 1}.`);
      } else {
        city.current?.setRepos([b]);
        say(`${b.displayName} já está na cidade. Indo até lá.`);
      }
      city.current?.select(b.name, true);
      setSel(b.name);
      setQ('');
    } catch {
      say('Sem conexão com o servidor. Tente de novo.', true);
    } finally {
      setBusy(false);
    }
  }

  const s = repos.find((r) => r.name === sel) || null;

  return (
    <>
      <div className="stage" ref={stage} />
      <div className="labels" ref={labels} aria-hidden="false" />

      <div className="hud brand">
        <b>
          <svg width="24" height="24" viewBox="0 0 28 28" aria-hidden="true"><rect x="3" y="11" width="22" height="14" fill="currentColor" /><rect x="1" y="8" width="26" height="3" fill="currentColor" /><rect x="6" y="14" width="7" height="5" fill="#e2531f" /></svg>
          RepoVille
        </b>
        <span className="mono small muted">{repos.length} {repos.length === 1 ? 'repo' : 'repos'} na cidade</span>
      </div>

      <form className="hud search" onSubmit={submit} autoComplete="off">
        <label htmlFor="q" className="sr">Buscar ou adicionar repositório público</label>
        <input id="q" ref={input} value={q} onChange={(e) => setQ(e.target.value)} placeholder="cole github.com/dono/repo" />
        <button className="btn pri" disabled={busy}>{busy ? 'Construindo…' : looksLikeUrl ? 'Construir' : 'Buscar'}</button>
      </form>

      <div className="hud right">
        <button className="btn" aria-pressed={night} onClick={() => setNight(!night)}>{night ? 'Dia' : 'Noite'}</button>
      </div>

      {toast && <p className={'hud toast' + (toast.err ? ' err' : '')} role="status">{toast.text}</p>}

      {noGl && (
        <div className="hud nogl">
          <p className="ov">Sem 3D neste navegador</p>
          <p className="small" style={{ margin: 0 }}>Seu navegador não liberou WebGL, então a cidade aparece como lista. Ative a aceleração de hardware para ver em 3D.</p>
          <ul>{repos.map((r) => <li key={r.name}><button className="lb" style={{ position: 'static' }} onClick={() => setSel(r.name)}>{r.displayName}</button> <span className="small muted">{TYPES[r.kind]}</span></li>)}</ul>
        </div>
      )}

      {loaded && repos.length === 0 && (
        <div className="hud empty">
          <p className="ov">Cidade vazia</p>
          <p style={{ margin: 0, fontWeight: 700, fontSize: 18 }}>Cole a URL de um repositório público para erguer o primeiro prédio.</p>
          <p className="small muted" style={{ margin: 0 }}>Ele fica na cidade e todo mundo que entrar vai ver.</p>
        </div>
      )}

      {s && (
        <aside className="hud panel" aria-live="polite">
          <p className="ov">{TYPES[s.kind]} · lote {s.lot + 1}</p>
          <h2>{s.displayName}</h2>
          {s.description && <p className="small">{s.description}</p>}
          <p className="mono small muted">{[s.language, `${s.stars.toLocaleString('pt-BR')} ★`, `${s.forks.toLocaleString('pt-BR')} forks`].filter(Boolean).join(' · ')}</p>
          <p className="small"><b>Por que {TYPES[s.kind].toLowerCase()}:</b> {KIND_TEXT[s.kind].toLowerCase()}.</p>
          <div className="tags">{s.reasons.map((r) => <span key={r}>{r}</span>)}</div>
          <a className="btn" href={s.url} target="_blank" rel="noopener noreferrer">Ver no GitHub</a>
          <p className="note">Segurança vem depois: o estado real do prédio só o dono vai ver.</p>
        </aside>
      )}

      <div className="hud keys"><span className="kbd">WASD</span> andar · arraste girar · roda zoom · <span className="kbd">/</span> buscar · <span className="kbd">N</span> noite</div>
    </>
  );
}
