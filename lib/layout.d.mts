type Point = { x: number; z: number };
type Trees = { x: number; z: number; s: number }[];
export type Lot = Point & { angle: number; piece: number };
export type Piece = Point & { id: string; r: number; lots: Lot[]; trees: Trees } & (
  | { kind: 'block' | 'park'; pad: Point[]; road: Point[]; green: boolean }
  | { kind: 'plaza'; road: number; centre: boolean }
);
export const LOT: number;
export function lotAt(n: number): Lot;
export function piecesFor(n: number): number;
export function piecesUpTo(count: number): Piece[];
