type Placed = { name: string; lot: number };
export function ownerOf(name: string): string;
export function keeper(city: Placed[]): (lot: number) => string | null;
export function chooseLot(name: string, city: Placed[], taken: (lot: number) => boolean, end: number): number;
export function take(end: number, holes: number[], lot: number): { nextLot: number; holes: number[] };
export function walkOrder(lots: number[]): number[];
export function groupByOwner(repos: (Placed & { stars?: number })[]): Map<string, number>;
