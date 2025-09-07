// server/scoring.ts
import type { Request } from 'express';

export type Vec = number[];

// ---------- Vector math ----------
export function cosSim(a: Vec, b: Vec): number {
  if (!a?.length || !b?.length || a.length !== b.length) return 0;
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) {
    const x = a[i], y = b[i];
    dot += x * y; na += x * x; nb += y * y;
  }
  if (na === 0 || nb === 0) return 0;
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}

export function minutesSince(ts: number) {
  return (Date.now() - ts) / (60_000);
}

export function recencyBoost(updatedAt: number, halfLifeMin = 30) {
  const m = minutesSince(updatedAt);
  // exponential decay: 2^(-t/halfLife)
  return Math.pow(2, -m / halfLifeMin);
}

// ---------- Type compatibility ----------
export type NodeType = 'symptom' | 'question' | 'response' | 'chunk';

export function typeCompatibility(from: NodeType, to: NodeType): number {
  // tweakable matrix
  if (from === 'symptom' && to === 'question') return 1.0;
  if (from === 'question' && to === 'response') return 0.9;
  if (from === 'response' && to === 'question') return 0.6;
  if (to === 'chunk') return 0.7; // chunks are generally useful context
  return 0.5; // neutral baseline
}

// ---------- Hybrid score ----------
export function hybridScore(opts: {
  cos: number;
  compat: number;
  engineRel?: number; // optional extra scalar if you later add LLM scoring
  recency?: number;   // [0..1]
}) {
  const { cos, compat, engineRel = 0.8, recency = 1 } = opts;
  // Weighted geometric-ish blend (stable + bounded)
  const wCos = 0.55, wCompat = 0.25, wEng = 0.10, wRec = 0.10;
  const s = (Math.pow(Math.max(cos, 0), wCos) *
             Math.pow(Math.max(compat, 0.01), wCompat) *
             Math.pow(Math.max(engineRel, 0.01), wEng) *
             Math.pow(Math.max(recency, 0.01), wRec));
  return s;
}

// ---------- Helpers ----------
export function pickBaseUrl(req: Request) {
  const proto = (req.headers['x-forwarded-proto'] as string) || 'http';
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  return `${proto}://${host}`;
}
