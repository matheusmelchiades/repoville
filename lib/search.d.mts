export function searchRepos<T extends { name: string; description?: string | null; language?: string | null; kind: string; stars?: number }>(query: string, repos: T[], limit?: number): T[];
export function warmSearch(repos: { name: string }[]): () => void;
