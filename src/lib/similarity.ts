// src/lib/similarity.ts
export function cosine(a: number[], b: number[]) {
  if (!a?.length || !b?.length || a.length !== b.length) return 0;
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  const denom = Math.sqrt(na) * Math.sqrt(nb) || 1;
  return dot / denom;
}

export function softmax(xs: number[], temp = 1) {
  if (!xs.length) return [];
  const t = Math.max(1e-6, temp);
  const mx = Math.max(...xs);
  const exps = xs.map(x => Math.exp((x - mx) / t));
  const sum = exps.reduce((a, b) => a + b, 0) || 1;
  return exps.map(e => e / sum);
}

export function normalize01(x: number, lo = -1, hi = 1) {
  const clamped = Math.max(lo, Math.min(hi, x));
  return (clamped - lo) / (hi - lo);
}
