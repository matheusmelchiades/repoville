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
  /** Mark an owner's repos (null: none) and fly over them. Returns how many there are. */
  setOwner(owner: string | null): number;
  /** The owners (a person and their orgs) whose buildings make your villa, or null. */
  setVilla(owners: string[] | null): void;
  /** Fade everyone else's buildings to white models. */
  setFocus(on: boolean): void;
  /** Fly to one owner's part of your villa (the first with buildings if none is named). */
  flyHome(owner?: string): boolean;
  flyWorld(): void;
  dispose(): void;
};
