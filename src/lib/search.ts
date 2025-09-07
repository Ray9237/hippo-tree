// src/lib/search.ts
export type Vec = number[];

export type SearchHit = {
  id: string;
  kind: 'chunk';
  sourceId: string;
  text: string;
  embedding: number[];
  score: number;
  updatedAt: number;
};

const BASE = import.meta.env.VITE_API_BASE ?? 'http://localhost:5175';

export async function searchCorpusByEmbedding(
  q: Vec,
  opts?: { topK?: number; minSim?: number }
): Promise<SearchHit[]> {
  const r = await fetch(`${BASE}/api/search/by-embedding`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ q, ...opts }),
  });
  if (!r.ok) {
    const msg = await r.text().catch(() => r.statusText);
    throw new Error(`search failed: ${r.status} ${msg}`);
  }
  const data = await r.json();
  return data.hits as SearchHit[];
}
