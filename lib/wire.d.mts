import type { Building } from './store';
export type Packed = { cols: string[]; rows: unknown[][] };
export type Text = { description: string | null; reasons: string[] };
export function packCity(repos: Building[]): Packed;
export function packText(repos: Building[]): Packed;
export function unpackCity(packed: Packed): Building[];
export function unpackText(packed: Packed): Map<string, Text>;
