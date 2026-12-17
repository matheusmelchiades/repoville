type Kind = 'casa' | 'sobrado' | 'predio' | 'condominio' | 'arranha';
export const TYPES: Record<Kind, string>;
export const KIND_TEXT: Record<Kind, string>;
export function classify(input: { stars?: number; forks?: number; contributors?: number; rootFiles?: string[]; packageJson?: Record<string, unknown> | null; deps?: string[] }): { kind: string; reasons: string[] };
export function parseRepo(input: unknown): string | null;
export function depsFromRequirements(text: string): string[];
export function depsFromGoMod(text: string): string[];
