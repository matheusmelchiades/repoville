import type { Building } from '@/lib/store';
export function createCity(
  container: HTMLElement,
  labels: HTMLElement,
  opts: { onSelect: (name: string | null, what?: string) => void; avoid?: () => DOMRect[] },
): {
  setRepos(list: Building[]): void;
  add(b: Building): void;
  select(name: string | null, fly: boolean): void;
  setClear(px: { top: number; right: number; bottom: number; left: number }): void;
  setNight(night: boolean): void;
  /** Mark an owner's repos (null: none) and fly over them. Returns how many there are. */
  setOwner(owner: string | null): number;
  dispose(): void;
};
