// embedding.ts
const cache = new Map<string, number[]>();
function hash(s: string) { return `h:${s.trim().toLowerCase()}`; }

export async function embedText(text: string): Promise<number[]> {
  const key = hash(text);
  if (cache.has(key)) return cache.get(key)!;

  // swap to your client; model name adjustable
  const r = await fetch("/api/embed", {
    method: "POST",
    headers: {"Content-Type":"application/json"},
    body: JSON.stringify({ input: text, model: "text-embedding-3-small" })
  }).then(r => r.json());

  const v = r?.data?.[0]?.embedding ?? r?.embedding ?? [];
  cache.set(key, v);
  return v;
}

export function cosine(a: number[], b: number[]) {
  let dot=0, na=0, nb=0;
  for (let i=0;i<a.length;i++){ const x=a[i]||0, y=b[i]||0; dot+=x*y; na+=x*x; nb+=y*y; }
  return dot / (Math.sqrt(na)*Math.sqrt(nb) + 1e-9);
}
