import type { Building } from '@/lib/store';
export function createCity(
  container: HTMLElement,
  labels: HTMLElement,
  opts: { onSelect: (name: string | null, what?: string) => void; avoid?: () => DOMRect[] },
): {
  setRepos(list: Building[]): void;
  add(b: Building): void;
  select(name: string | null, fly: boolean): void;
  setNight(night: boolean): void;
  dispose(): void;
};
