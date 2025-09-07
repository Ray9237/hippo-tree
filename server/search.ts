// server/search.ts
import { listAllChunks, type ChunkRow, type Vec } from './store.js';

// Keep this type in server so index.ts can use it
export type SearchHit = {
  id: string;
  kind: 'chunk';
  sourceId: string;
  text: string;
  embedding: number[];
  score: number;
  updatedAt: number;
};

// Minimal local search over chunks (replace later if you want the client algo)
export function searchCorpusByEmbedding(_q: Vec, opts?: { topK?: number; minSim?: number }): SearchHit[] {
  const topK = opts?.topK ?? 12;
  const minSim = opts?.minSim ?? 0.15;

  const chunks: ChunkRow[] = listAllChunks ? listAllChunks() : [];
  const out: SearchHit[] = [];

  for (const c of chunks) {
    if (!c?.embedding?.length) continue;
    // temporary constant score; swap in your real cosSim when ready
    const score = 0.5;
    if (score >= minSim) {
      out.push({
        id: c.id,
        kind: 'chunk',
        sourceId: c.sourceId,
        text: c.text,
        embedding: c.embedding,
        score,
        updatedAt: (c as any).updatedAt ?? (c as any).createdAt ?? Date.now(),
      });
    }
  }

  out.sort((a, b) => b.score - a.score);
  return out.slice(0, topK);
}
