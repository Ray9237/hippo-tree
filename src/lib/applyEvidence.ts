import { engine } from './engine';

const API_BASE = import.meta.env.VITE_API_BASE ?? 'http://localhost:5175';

export async function applyEvidenceFromSearch(query: string) {
  // 1) retrieve top chunks for context
  const r = await fetch(`${API_BASE}/api/search`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, k: 8 }),
  }).then(r => r.json());

  const context = (r.results ?? []).map((x: any) => x.text).join('\n---\n');

  // 2) small catalog; extend later
  const catalog = [
    { id: 'symptom.sore_throat', label: 'sore throat' },
    { id: 'symptom.fever',       label: 'fever' },
    { id: 'symptom.cough',       label: 'cough' },
  ];

  // 3) extract findings
  const f = await fetch(`${API_BASE}/api/extract-findings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ context, catalog }),
  }).then(r => r.json());

  // 4) apply to engine
  for (const it of f.findings || []) {
    const obs: -1|0|1 = it.state === 'present' ? 1 : it.state === 'absent' ? -1 : 0;
    engine.observe(it.nodeId, obs, { relevance: it.confidence ?? 0.7 });
  }
}
