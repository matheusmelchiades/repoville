import type { Building } from '@/lib/store';
import type { ProtectionId } from '@/lib/security.mjs';
/** What the owner sees around a building. */
export type SecurityView = {
  have: ProtectionId[];
  next: ProtectionId | null;
  outline: string | null;
  works: boolean;
  thief: 'arrive' | 'enter' | 'leave' | 'escape' | 'replay' | null;
  lights: boolean | null;
};
export function createCity(
  container: HTMLElement,
  labels: HTMLElement,
  opts: { onSelect: (name: string | null, what?: string) => void; avoid?: () => DOMRect[] },
): {
  setRepos(list: Building[]): void;
  add(b: Building): void;
  /** Adds a building to this tab only, past the edge of the city. */
  addSample(b: Omit<Building, 'lot'>): void;
  remove(name: string): void;
  security(name: string, view: SecurityView | null): void;
  select(name: string | null, fly: boolean): void;
  setClear(px: { top: number; right: number; bottom: number; left: number }): void;
  setNight(night: boolean): void;
  dispose(): void;
};
