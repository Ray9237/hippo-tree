declare module 'pdf-parse';

// Let TypeScript know about the ESM import path with .js suffix.
declare module './search.js' {
  import type { Vec } from './scoring.js';
  export type SearchHit = {
    id: string;
    kind: 'chunk';
    sourceId: string;
    text: string;
    embedding: Vec;
    score: number;
    updatedAt: number;
  };
  export function searchCorpusByEmbedding(
    q: Vec,
    opts?: { topK?: number; minSim?: number }
  ): SearchHit[];
}
