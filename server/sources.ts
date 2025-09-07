// server/sources.ts
import { Router } from 'express';
import fs from 'fs';
import path from 'path';

const router = Router();
const STORE = path.join(process.cwd(), 'server', 'data', 'store.json');

type Store = {
  sources: Array<{ id: string; title: string; bytes?: number; createdAt?: string; meta?: any }>; // ← title
  chunks: Array<{ id: string; sourceId: string; /* sourceName?: string */ text: string; embedding?: number[] }>;
};

function readStore(): Store {
  const raw = fs.readFileSync(STORE, 'utf8');
  return JSON.parse(raw);
}
function writeStore(db: Store) {
  fs.writeFileSync(STORE, JSON.stringify(db, null, 2));
}

// GET /api/sources → list sources with counts
router.get('/sources', (_req, res) => {
  const db = readStore();
  const counts = db.chunks.reduce<Record<string, number>>((m, c) => {
    m[c.sourceId] = (m[c.sourceId] || 0) + 1;
    return m;
  }, {});
  const out = db.sources.map(s => ({
    id: s.id,
    name: (s as any).title ?? (s as any).name ?? '(untitled)', // ← robust
    bytes: (s as any).bytes ?? null,
    createdAt: (s as any).createdAt ?? null,
    chunkCount: counts[s.id] || 0,
  }));
  res.json({ sources: out });
});


// DELETE /api/sources/:id → remove a source and its chunks
router.delete('/sources/:id', (req, res) => {
  const id = req.params.id;
  const db = readStore();

  const beforeChunks = db.chunks.length;
  const exists = db.sources.find(s => s.id === id);
  if (!exists) return res.status(404).json({ error: 'not_found' });

  db.sources = db.sources.filter(s => s.id !== id);
  db.chunks  = db.chunks.filter(c => c.sourceId !== id);
  writeStore(db);

  res.json({
    ok: true,
    removedSourceId: id,
    removedChunks: beforeChunks - db.chunks.length,
    remainingSources: db.sources.length,
  });
});

// PATCH /api/sources/:id → rename
router.patch('/sources/:id', (req, res) => {
  const id = req.params.id;
  const { name } = req.body || {};
  if (!name || typeof name !== 'string' || !name.trim()) {
    return res.status(400).json({ error: 'invalid_name' });
  }
  const db = readStore();
  const s = db.sources.find(x => x.id === id);
  if (!s) return res.status(404).json({ error: 'not_found' });
  s.title = name.trim();                // ← set title
  writeStore(db);
  res.json({ ok: true, id, name: s.title });
});

export default router;
