// web/src/lib/suggest.ts
const BASE = import.meta.env.VITE_API_BASE ?? 'http://localhost:5175';

export type SuggestionItem = {
  id: string;
  kind: 'chunk' | 'symptom' | 'question' | 'response';
  text: string;
  score: number; // 0..1
};

export async function fetchSuggestions(params: {
  focusText: string;
  focusType: 'symptom' | 'question' | 'response';
  topK?: number;
  minScore?: number;
}): Promise<SuggestionItem[]> {
  const r = await fetch(`${BASE}/api/suggest`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  if (!r.ok) {
    console.error('[suggest] failed', await r.text());
    return [];
  }
  const j = await r.json();
  return j.suggestions ?? [];
}
