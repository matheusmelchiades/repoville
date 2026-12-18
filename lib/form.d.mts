export type Form = {
  kind: string; roof: string; facade: string; crown: string; layout: string; turn: number; seed: number;
  floors?: number; w?: number; d?: number; garage?: boolean; cantilever?: number;
  blocks?: number; heights?: number[]; setbacks?: number; podium?: number;
};
export function hash(s: string): number;
export function logT(v: number, lo: number, hi: number): number;
export const VARIANTS: Record<string, string[]>;
export function form(b: { name: string; kind: string; stars?: number; forks?: number; contributors?: number; size?: number; packages?: number }): Form;
