// server/store.ts
import fs from 'node:fs';
import path from 'node:path';


export type Vec = number[];

export type ChunkRow = {
  id: string;
  sourceId: string;
  text: string;
  embedding: Vec;
  updatedAt: number; // epoch ms
};

export type SourceRow = {
  id: string;
  kind: 'pdf' | 'youtube' | 'notes' | string;
  name: string;
  createdAt: number;
};

type StoreShape = {
  sources: SourceRow[];
  chunks: ChunkRow[];
};

// ---------- resolve data path ----------
// ---------- resolve data path ----------
const DATA_DIR = path.join(__dirname, 'data'); // CJS provides __dirname
const STORE_PATH = path.join(DATA_DIR, 'store.json');


// ---------- helpers ----------
function ensureFile() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(STORE_PATH)) {
    const initial: StoreShape = { sources: [], chunks: [] };
    fs.writeFileSync(STORE_PATH, JSON.stringify(initial, null, 2), 'utf8');
  }
}

function readStore(): StoreShape {
  ensureFile();
  const raw = fs.readFileSync(STORE_PATH, 'utf8');
  try {
    const json = JSON.parse(raw);
    if (!json || typeof json !== 'object') return { sources: [], chunks: [] };
    if (!Array.isArray(json.sources)) json.sources = [];
    if (!Array.isArray(json.chunks)) json.chunks = [];
    return json as StoreShape;
  } catch {
    return { sources: [], chunks: [] };
  }
}

function writeStore(s: StoreShape) {
  ensureFile();
  fs.writeFileSync(STORE_PATH, JSON.stringify(s, null, 2), 'utf8');
}

// ---------- public API (sources) ----------
export function listSources(): SourceRow[] {
  return readStore().sources;
}

export function upsertSource(src: SourceRow): SourceRow {
  const s = readStore();
  const i = s.sources.findIndex(x => x.id === src.id);
  if (i >= 0) s.sources[i] = src; else s.sources.push(src);
  writeStore(s);
  return src; // <-- add this line and the return type above
}


export function removeSource(id: string) {
  const s = readStore();
  s.sources = s.sources.filter(x => x.id !== id);
  s.chunks = s.chunks.filter(c => c.sourceId !== id);
  writeStore(s);
}

// ---------- public API (chunks) ----------
export function listAllChunks(): ChunkRow[] {
  return readStore().chunks;
}

export function listChunksBySource(sourceId: string): ChunkRow[] {
  return readStore().chunks.filter(c => c.sourceId === sourceId);
}

export function upsertChunks(rows: ChunkRow[]) {
  const s = readStore();
  const byId = new Map<string, ChunkRow>(s.chunks.map(c => [c.id, c]));
  for (const r of rows) byId.set(r.id, r);
  s.chunks = Array.from(byId.values());
  writeStore(s);
}

export function removeChunk(id: string) {
  const s = readStore();
  s.chunks = s.chunks.filter(c => c.id !== id);
  writeStore(s);
}
