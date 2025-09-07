// src/lib/autolink.ts
import type { FlowNode as BaseFlowNode, FlowConnection } from "../App";
import { engine } from "../lib/engine";

// Locally allow optional note/data on nodes without over-constraining App types.
type FlowNode = BaseFlowNode & { note?: string; data?: any };

export type AutoLinkOpts = {
  topK?: number;       // how many neighbors to link
  minCos?: number;     // minimum cosine similarity to consider
  temperature?: number;// softmax temperature for weights
  direction?: "out" | "in" | "both"; // link direction from the new node
};

type AutoLinkResult = {
  nodes: Array<Partial<FlowNode> & { id: string }>; // patches to merge
  connections: FlowConnection[];                    // full updated list
};

/** Call your server embed endpoint. Returns a unit-length vector. */
const API_BASE =
  (import.meta as any)?.env?.VITE_API_BASE ?? 'http://127.0.0.1:5175';
/** Call your server embed endpoint. Returns a unit-length vector. */
async function embedText(text: string): Promise<number[]> {
  const r = await fetch(`${API_BASE}/api/embed`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text }),
  });
  if (!r.ok) throw new Error(`embed failed ${r.status}`);
  const { embedding } = (await r.json()) as { embedding: number[] }; // server returns { embedding }
  const v = Array.isArray(embedding) ? embedding : [];
  // normalize to unit length for cosine
  const n = Math.sqrt(v.reduce((s, x) => s + x * x, 0) || 1e-12);
  return v.map((x) => x / n);
}

/** Cosine similarity (assumes non-zero; we normalize beforehand). */
function cosine(a: number[], b: number[]) {
  const n = Math.min(a.length, b.length);
  let dot = 0;
  for (let i = 0; i < n; i++) dot += a[i] * b[i];
  return dot; // since both normalized, dot = cosine
}

function norm2(a: number[]) {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * a[i];
  return Math.sqrt(Math.max(1e-12, s));
}
function normalizeVec(a: number[]) {
  const n = norm2(a);
  return a.map((x) => x / n);
}

/** Softmax with temperature (higher temp -> flatter). */
function softmaxTemp(xs: number[], temperature = 0.35) {
  const t = Math.max(1e-6, temperature);
  const scaled = xs.map((x) => x / t);
  const m = Math.max(...scaled);
  const exps = scaled.map((x) => Math.exp(x - m));
  const Z = exps.reduce((s, x) => s + x, 0) || 1;
  return exps.map((x) => x / Z);
}

function genEdgeId() {
  return `edge-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

/** Avoid creating a duplicate connection (same direction). */
function hasEdge(conns: FlowConnection[], from: string, to: string) {
  return conns.some((c) => c.from === from && c.to === to);
}

/**
 * Auto-classify/soft-link a new node against existing nodes.
 * - Embeds the new node text (and lazily embeds neighbors missing data.v)
 * - Computes cosine sims, filters by minCos, picks topK
 * - Produces soft links with weights via softmax
 * - Returns node patches (to store vectors / conceptId, etc.) and FULL updated connections
 */
export async function autoClassifyAndLink(
  newNodeId: string,
  nodes: FlowNode[],
  connections: FlowConnection[],
  opts: AutoLinkOpts = {}
): Promise<AutoLinkResult> {
  const topK = opts.topK ?? 4;
  const minCos = opts.minCos ?? 0.15;
  const temperature = opts.temperature ?? 0.35;
  const direction = opts.direction ?? "out";

  const me = nodes.find((n) => n.id === newNodeId);
  if (!me) {
    // nothing to do
    return { nodes: [], connections };
  }

  // 1) Ensure new node has an embedding
  const patches: Array<Partial<FlowNode> & { id: string }> = [];
  let vNew: number[] | undefined = me.data?.v;
  if (!Array.isArray(vNew) || vNew.length === 0) {
    vNew = await embedText(me.text || "");
    patches.push({ id: me.id, data: { ...(me.data ?? {}), v: vNew } });
  }

  // 2) Collect candidate neighbors and ensure each has an embedding
  const neighborVecs: Array<{ id: string; v: number[]; node: FlowNode }> = [];
  for (const n of nodes) {
    if (n.id === me.id) continue;
    let v = n.data?.v as number[] | undefined;
    if (!Array.isArray(v) || v.length === 0) {
      // lazily embed & patch
      v = await embedText(n.text || "");
      patches.push({ id: n.id, data: { ...(n.data ?? {}), v } });
    }
    neighborVecs.push({ id: n.id, v, node: n });
  }

  // 3) Similarities
  const sims = neighborVecs
    .map((e) => ({ id: e.id, sim: cosine(vNew!, e.v), node: e.node }))
    .filter((x) => Number.isFinite(x.sim) && x.sim >= minCos)
    .sort((a, b) => b.sim - a.sim);

  const picked = sims.slice(0, topK);
  const weights = softmaxTemp(picked.map((p) => p.sim), temperature);

  // 4) Optional concept mapping (cheap heuristic + engine helper)
  //    If the node doesn't have a conceptId yet, try a simple match.
  const existingConceptId: string | undefined = me.data?.conceptId;
  if (!existingConceptId) {
    const guess = engine.tryMatchFeature(me.text || "");
    if (guess) {
      patches.push({
        id: me.id,
        data: { ...(me.data ?? {}), conceptId: guess },
      });
    }
  }

  // 5) Build updated connections (avoid duplicates)
  let outConns = connections.slice();
  picked.forEach((p, idx) => {
    const w = Math.max(0.05, Math.min(1, weights[idx]));
    if (direction === "out" || direction === "both") {
      if (!hasEdge(outConns, me.id, p.id)) {
        outConns.push({
          id: genEdgeId(),
          from: me.id,
          to: p.id,
          weight: w,
        });
      }
    }
    if (direction === "in" || direction === "both") {
      if (!hasEdge(outConns, p.id, me.id)) {
        outConns.push({
          id: genEdgeId(),
          from: p.id,
          to: me.id,
          weight: w,
        });
      }
    }
  });

  // 6) Confidence carry-through (optional, non-destructive)
  if (typeof me.data?.confidence === "number") {
    patches.push({
      id: me.id,
      data: { ...(me.data ?? {}), confidence: me.data.confidence },
    });
  }

  return { nodes: dedupePatches(patches), connections: outConns };
}

/** Deduplicate patches by id (last write wins). */
function dedupePatches(
  arr: Array<Partial<FlowNode> & { id: string }>
): Array<Partial<FlowNode> & { id: string }> {
  const map = new Map<string, Partial<FlowNode> & { id: string }>();
  for (const p of arr) {
    const prev = map.get(p.id);
    map.set(p.id, prev ? deepMerge(prev, p) : p);
  }
  return Array.from(map.values());
}

/** Tiny deep merge for plain objects (enough for data blobs). */
function deepMerge<T extends Record<string, any>>(a: T, b: T): T {
  const out: any = { ...a };
  for (const k of Object.keys(b)) {
    const av = (a as any)[k];
    const bv = (b as any)[k];
    if (isPlain(av) && isPlain(bv)) out[k] = deepMerge(av, bv);
    else out[k] = bv;
  }
  return out;
}
function isPlain(v: any) {
  return v && typeof v === "object" && !Array.isArray(v);
}
