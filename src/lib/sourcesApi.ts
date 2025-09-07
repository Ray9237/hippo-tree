// src/lib/sourcesApi.ts
const API_BASE = import.meta.env.VITE_API_BASE ?? 'http://localhost:5175';

export type SourceRow = {
  id: string;
  name: string;
  bytes: number | null;
  createdAt: string | null;
  chunkCount: number;
};

export async function fetchSources(): Promise<SourceRow[]> {
  const r = await fetch(`${API_BASE}/api/sources`);
  if (!r.ok) throw new Error(`failed to load sources: ${r.status}`);
  const j = await r.json();
  const raw = Array.isArray(j) ? j : j.sources ?? [];
  return raw.map((s: any) => ({
    id: s.id,
    name: s.name ?? s.title ?? '(untitled)',
    bytes: s.bytes ?? null,
    createdAt: s.createdAt ?? null,
    chunkCount: s.chunkCount ?? 0,
  }));
}

export async function deleteSource(id: string) {
  const r = await fetch(`${API_BASE}/api/sources/${id}`, { method: 'DELETE' });
  if (!r.ok) throw new Error(`delete failed: ${r.status}`);
  return r.json();
}

export async function renameSource(id: string, name: string) {
  const r = await fetch(`${API_BASE}/api/sources/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name }),
  });
  if (!r.ok) throw new Error(`rename failed: ${r.status}`);
  return r.json();
}
