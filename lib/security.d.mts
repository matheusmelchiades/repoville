export type Severity = 'critical' | 'high' | 'medium';
export type ProtectionId = 'camera' | 'gate' | 'intercom' | 'patrol';
export type Protection = { id: ProtectionId; piece: string; task: string; gives: string; hours: number };
export type Flaw = { id: string; severity: Severity; title: string; text: string; pkg: string; bad: string; good: string; replay: [string, string][] };
export type Security = {
  phase: 'calm' | 'attack' | 'invaded' | 'fixed';
  have: ProtectionId[]; flaw: Flaw | null; left: number; elapsed: number;
  held: boolean; emptyPush: boolean; late: boolean; reputation: 'fast' | 'steady' | 'late' | null;
};
export type Action =
  | { type: 'protect'; id: ProtectionId } | { type: 'attack'; flaw: Flaw } | { type: 'wait'; ms: number }
  | { type: 'hold' } | { type: 'push'; version: string } | { type: 'done' };
export const HOUR: number;
export const DEADLINE: Record<Severity, number>;
export const FAST: number;
export const HOLD: number;
export const PROTECTIONS: Protection[];
export const SAMPLE_FLAW: Flaw;
export function start(): Security;
export function deadline(severity: Severity, have: ProtectionId[]): number;
export function nextProtection(s: Security): Protection | null;
export function canHold(s: Security): boolean;
export function step(s: Security, a: Action): Security;
export function clock(ms: number): string;
