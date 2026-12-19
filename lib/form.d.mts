export type Form = {
  kind: string; shape: string; rhythm: string; tone: string; glass: string; storey: number; roof: string; facade: string; crown: string; layout: string; turn: number; seed: number;
  size?: number; depth?: number; floors?: number; w?: number; d?: number; garage?: boolean; cantilever?: number;
  blocks?: number; heights?: number[]; setbacks?: number; podium?: number;
};
export function hash(s: string): number;
export function logT(v: number, lo: number, hi: number): number;
export const VARIANTS: Record<string, string[]>;
export const TONE_BY_LANG: Record<string, string>;
export function form(b: { name: string; kind: string; language?: string | null; stars?: number; forks?: number; contributors?: number; size?: number; code?: number; packages?: number }): Form;
