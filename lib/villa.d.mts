export function ownerOf(name: string): string;
export function modelPlan(buildings: { name: string; stars?: number }[]): {
  spots: Map<string, { x: number; z: number; angle: number }>;
  blocks: { owner: string; x: number; z: number; w: number; d: number }[];
};
