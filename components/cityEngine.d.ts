import type { Building } from '@/lib/store';
export function createCity(
  container: HTMLElement,
  labels: HTMLElement,
  opts: { onSelect: (name: string | null, what?: string) => void; avoid?: () => DOMRect[]; onZoom?: (zoom: 'near' | 'world') => void },
): {
  setRepos(list: Building[]): void;
  add(b: Building): void;
  select(name: string | null, fly: boolean): void;
  setClear(px: { top: number; right: number; bottom: number; left: number }): void;
  setNight(night: boolean): void;
  /** The owners (a person and their orgs) whose buildings make your villa, or null. */
  setVilla(owners: string[] | null): void;
  /** Show your villa as a scale model of its buildings, one neighbourhood per owner (true), or the city. False when it has none. */
  setModel(on: boolean): boolean;
  flyWorld(): void;
  setSpin(on: boolean): void;
  dispose(): void;
};
