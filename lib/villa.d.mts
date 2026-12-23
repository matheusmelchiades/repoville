export function ownerOf(name: string): string;
type Ring = { inner: number; outer: number };
type Hood = { rows: { r: number; at: number[] }[]; rings: Ring[]; spokes: number[]; plaza: number; road: number; R: number };
export function hoodPlan(owner: string, n: number): Hood;
export function modelPlan(buildings: { name: string; stars?: number }[]): {
  spots: Map<string, { x: number; z: number; angle: number }>;
  hoods: (Hood & { owner: string; x: number; z: number })[];
  avenues: { from: { x: number; z: number }; via: { x: number; z: number }; to: { x: number; z: number } }[];
  R: number;
};
