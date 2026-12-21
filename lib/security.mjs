// The rules of the security game, as a pure state machine: step(state, action) -> state.
// Today it only runs a simulation on a sample building. Nothing here reads a real repo.
//
// What it stands for:
// - Real protections in the repo become pieces of the building. Each one gives more time.
// - A flaw brings an intruder with a deadline, shorter when the flaw is worse.
// - Playing only buys time. Only the fix in the repo sends the intruder away, and an empty
//   commit is not a fix.
// - Reputation is how fast you answer. It shows as lights in the windows, never as size.
// - An invasion destroys nothing: the building goes into renovation, with a replay.
export const HOUR = 3600000;

export const DEADLINE = { critical: 24, high: 48, medium: 168 }; // hours
export const FAST = 24; // answering within this many hours lights the whole building
export const HOLD = 12; // hours won by holding the gate, once per attack

/** What to do in the repo, the piece it becomes, and the extra hours it gives. */
export const PROTECTIONS = [
  { id: 'camera', piece: 'Camera', task: 'Turn on Dependabot alerts', gives: 'You hear about flaws sooner', hours: 24 },
  { id: 'gate', piece: 'New gate', task: 'Protect the main branch', gives: `Can be held once per attack for ${HOLD}\u00a0h`, hours: 0 },
  { id: 'intercom', piece: 'Intercom', task: 'Add a SECURITY.md', gives: 'People can warn you first', hours: 6 },
  { id: 'patrol', piece: 'Night guard', task: 'Run code scanning in CI', gives: 'Someone is always looking', hours: 12 },
];

// A public advisory, used as the example: GHSA-35jh-r3h4-6jhm (CVE-2021-23337).
export const SAMPLE_FLAW = {
  id: 'GHSA-35jh-r3h4-6jhm', severity: 'high', title: 'Contractor with a copy of your key',
  text: 'A dependency you installed has a known flaw. Whoever steals its key gets in as you.',
  pkg: 'lodash', bad: '4.17.20', good: '4.17.21',
  replay: [
    ['The contractor had a key', 'You installed lodash 4.17.20.'],
    ['The gate opened', 'Untrusted text reached its template function.'],
    ['The house was next', 'The text ran as code on your server.'],
    ['Then every room', 'Everything the server can reach was open.'],
  ],
};

export const start = () => ({ phase: 'calm', have: [], flaw: null, left: 0, elapsed: 0, held: false, emptyPush: false, late: false, reputation: null });

/** Hours until the intruder gets in, for a flaw and the protections in place. */
export const deadline = (severity, have) => DEADLINE[severity] + PROTECTIONS.reduce((h, p) => h + (have.includes(p.id) ? p.hours : 0), 0);

export const nextProtection = (s) => PROTECTIONS.find((p) => !s.have.includes(p.id)) || null;
export const canHold = (s) => s.phase === 'attack' && s.have.includes('gate') && !s.held;

export function step(s, a) {
  const open = s.phase === 'attack' || s.phase === 'invaded';
  switch (a.type) {
    case 'protect':
      if (s.phase !== 'calm' || s.have.includes(a.id) || !PROTECTIONS.some((p) => p.id === a.id)) return s;
      return { ...s, have: [...s.have, a.id] };
    case 'attack':
      if (s.phase !== 'calm') return s;
      return { ...s, phase: 'attack', flaw: a.flaw, left: deadline(a.flaw.severity, s.have) * HOUR, elapsed: 0, held: false, emptyPush: false, late: false };
    case 'wait': {
      if (!open) return s;
      const left = Math.max(0, s.left - a.ms), elapsed = s.elapsed + a.ms;
      return { ...s, left, elapsed, phase: left ? 'attack' : 'invaded', late: !left };
    }
    case 'hold':
      return canHold(s) ? { ...s, held: true, left: s.left + HOLD * HOUR } : s;
    case 'push':
      if (!open) return s;
      // The version in the lockfile is what counts, not that there was a commit.
      if (a.version !== s.flaw.good) return { ...s, emptyPush: true };
      return { ...s, phase: 'fixed', emptyPush: false, reputation: s.late ? 'late' : s.elapsed <= FAST * HOUR ? 'fast' : 'steady' };
    case 'done':
      return s.phase === 'fixed' ? { ...s, phase: 'calm', flaw: null } : s;
    default:
      return s;
  }
}

/** 49:05:09 */
export function clock(ms) {
  const t = Math.ceil(ms / 1000), p = (n) => String(n).padStart(2, '0');
  return `${p(Math.floor(t / 3600))}:${p(Math.floor((t % 3600) / 60))}:${p(t % 60)}`;
}
