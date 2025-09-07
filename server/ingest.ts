import { Router } from 'express';
import pdfParse from 'pdf-parse';
import { YoutubeTranscript } from 'youtube-transcript';
import OpenAI from 'openai';
import {
  upsertSource,
  removeSource,
  listChunksBySource,
  listSources,
  type SourceRow,
  type ChunkRow
} from './store';
import { upsertChunks, listAllChunks } from './store';


const router = Router();
const oai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY! });

// ---- helpers ----
function chunkText(t: string, maxChars = 1200, overlap = 120) {
  // Clamp bad params
  if (!Number.isFinite(maxChars) || maxChars <= 0) maxChars = 1200;
  if (!Number.isFinite(overlap) || overlap < 0) overlap = 0;
  // Ensure we always advance
  const step = Math.max(1, maxChars - overlap);

  const out: string[] = [];
  let i = 0;

  while (i < t.length) {
    const end = Math.min(t.length, i + maxChars);
    out.push(t.slice(i, end));

    if (end === t.length) break; // we're at the end; don't loop forever
    i += step;                   // always move forward by (max - overlap)
  }

  return out.map(s => s.trim()).filter(Boolean);
}

async function embed(text: string) {
  const r = await oai.embeddings.create({
    model: 'text-embedding-3-small',
    input: text,
  });
  return r.data[0].embedding as number[];
}

function cosine(a: number[], b: number[]) {
  let dot = 0,
    na = 0,
    nb = 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return dot / (Math.sqrt(na) * Math.sqrt(nb) + 1e-9);
}

// ---- ingest: notes ----
router.post('/ingest/notes', async (req, res) => {
  const { title = 'Notes', text } = req.body ?? {};
  if (!text || typeof text !== 'string') return res.status(400).json({ error: 'text required' });

  const src = upsertSource({
  id: crypto.randomUUID(),
  kind: 'notes',
  name: title,
  createdAt: Date.now(),
});

  const parts = chunkText(text, 300, 50);
  const chunks = await Promise.all(
  parts.map(async (p) => ({
    id: crypto.randomUUID(),
    sourceId: src.id,
    text: p,
    embedding: await embed(p),
    updatedAt: Date.now(),
  })),
);
  upsertChunks(chunks);
  res.json({ ok: true, sourceId: src.id, chunks: chunks.length });
});

// ---- ingest: pdf (base64) ----
router.post('/ingest/pdf', async (req, res) => {
    console.log('[hit] /ingest/pdf', 'content-type=', req.headers['content-type']); // ✅ entry log
  let { title = 'PDF', pdfBase64 } = req.body ?? {};
  if (!pdfBase64) return res.status(400).json({ error: 'pdfBase64 required' });

  console.log(
    '[pdf] len=',
    typeof pdfBase64 === 'string' ? pdfBase64.length : -1,
    'startsWith=',
    String(pdfBase64).slice(0, 12)
  );

  const buf = Buffer.from(pdfBase64, 'base64');
  const parsed = await pdfParse(buf);

  const src = upsertSource({
  id: crypto.randomUUID(),
  kind: 'pdf',
  name: title,
  createdAt: Date.now(),
});
const parts = chunkText(parsed.text || '', 300, 50);
const chunks = await Promise.all(
  parts.map(async (p) => {
    try {
      return {
        id: crypto.randomUUID(),
        sourceId: src.id,
        text: p,
        embedding: await embed(p),
        updatedAt: Date.now(),
      };
    } catch (e) {
      console.error('[embed fail]', e);
      return {
        id: crypto.randomUUID(),
        sourceId: src.id,
        text: p,
        embedding: [] as number[],
        updatedAt: Date.now(),
      };
    }
  })
);

  upsertChunks(chunks);
  res.json({ ok: true, sourceId: src.id, chunks: chunks.length });
});

// ---- ingest: youtube (url or videoId) ----
router.post('/ingest/youtube', async (req, res) => {
  try {
    const { videoId, url, lang = 'en' } = req.body ?? {};
    const id =
      videoId ||
      (typeof url === 'string'
        ? (url.match(/(?:v=|youtu\.be\/|shorts\/)([A-Za-z0-9_\-]+)/)?.[1] ?? '')
        : '');

    if (!id) return res.status(400).json({ error: 'videoId_or_url_required' });

    // Try requested lang, then auto
    let transcript;
    try {
      transcript = await YoutubeTranscript.fetchTranscript(id, { lang });
    } catch {
      transcript = await YoutubeTranscript.fetchTranscript(id).catch(() => null);
    }
    if (!transcript || !transcript.length) {
      return res.status(400).json({ error: 'no_captions_found' });
    }

    const text = transcript.map((t: any) => t.text).join(' ').replace(/\s+/g, ' ').trim();

    const src = upsertSource({
  id: crypto.randomUUID(),
  kind: 'youtube',
  name: `YouTube ${id}`,
  createdAt: Date.now(),
});

    const parts = chunkText(text,300,50);
    const chunks = await Promise.all(
  parts.map(async (p) => ({
    id: crypto.randomUUID(),
    sourceId: src.id,
    text: p,
    embedding: await embed(p),
    updatedAt: Date.now(),
  })),
);

    upsertChunks(chunks);
    res.json({ ok: true, sourceId: src.id, chunks: chunks.length });
  } catch (e) {
    console.error('[ingest/youtube]', e);
    res.status(500).json({ error: 'ingest_youtube_failed' });
  }
});

// ---- search (vector) ----
router.post('/search', async (req, res) => {
  const { query, k = 6 } = req.body ?? {};
  if (!query) return res.status(400).json({ error: 'query required' });

  const q = await embed(query);
  const all = listAllChunks();
  const scored = all
    .map((c) => ({ chunk: c, score: cosine(q, c.embedding) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, k);

  res.json({
    results: scored.map((s) => ({
      id: s.chunk.id,
      sourceId: s.chunk.sourceId,
      score: s.score,
      text: s.chunk.text,
    })),
  });
});

export default router;
