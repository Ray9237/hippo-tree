// server/guidelines.ts
import { Router } from "express";
import OpenAI from "openai";
import { z } from "zod";
import { listAllChunks, type ChunkRow } from "./store";

// ---------- types ----------
export type FlowNodeType = "symptom" | "question" | "response";
export type FlowNode = {
  id: string;
  text: string;
  type: FlowNodeType;
  x: number;
  y: number;
  timestamp: number;
  note?: string;
  data?: Record<string, unknown>;
};
export type FlowConnection = {
  id: string;
  from: string;
  to: string;
  weight: number;
};

export type Guideline = {
  nodeId: string;  // tie-back id (can be a node id or a synthetic id)
  text: string;    // short granular instruction / clue / next step
  relevance: number; // 0..1
};

// ---------- setup ----------
const router = Router();
const oai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY! });

// ---------- small helpers ----------
function clamp01(x: number) {
  return Math.max(0, Math.min(1, x));
}
function collapseWs(s: string) {
  return String(s ?? "").replace(/\s+/g, " ").trim();
}
function truncate(s: string, n: number) {
  const t = collapseWs(s);
  return t.length > n ? t.slice(0, n - 1) + "…" : t;
}

// cosine for local similarity
function cosine(a: number[], b: number[]) {
  let dot = 0, na = 0, nb = 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return dot / (Math.sqrt(na) * Math.sqrt(nb) + 1e-9);
}

// local embed helper (same model you used elsewhere)
async function embed(text: string) {
  const r = await oai.embeddings.create({
    model: "text-embedding-3-small",
    input: text,
  });
  return r.data[0].embedding as number[];
}

// search over already-ingested chunks (server-side, no HTTP hop)
async function searchChunks(query: string, k: number): Promise<Array<{ chunk: ChunkRow; score: number }>> {
  const q = await embed(query);
  const all = listAllChunks();
  const scored = all
    .map((c) => ({
      chunk: c,
      score: c.embedding && c.embedding.length ? cosine(q, c.embedding) : 0,
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, k);
  return scored;
}

// ---------- request schema ----------
const Req = z.object({
  focusId: z.string().min(1),
  nodes: z.array(
    z.object({
      id: z.string(),
      text: z.string(),
      type: z.enum(["symptom", "question", "response"]),
      x: z.number(),
      y: z.number(),
      timestamp: z.number(),
      note: z.string().optional(),
      data: z.record(z.any()).optional(),
    })
  ),
  connections: z.array(
    z.object({
      id: z.string(),
      from: z.string(),
      to: z.string(),
      weight: z.number().optional(),
    })
  ),
  // optional knobs
  topKCorpus: z.number().optional().default(6),
  maxNeighborFacts: z.number().optional().default(6),
});

// ---------- POST /api/guidelines ----------
router.post("/", async (req, res) => {
  try {
    const parsed = Req.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({ error: "bad_request", details: parsed.error.flatten() });
    }

    const { focusId, nodes, connections, topKCorpus, maxNeighborFacts } = parsed.data;

    const focus = nodes.find((n) => n.id === focusId);
    if (!focus) {
      return res.status(400).json({ error: "focus_not_found" });
    }

    // 1) Gather neighbor nodes around the focus
    const neighIds = new Set<string>();
    for (const e of connections) {
      if (e.from === focus.id) neighIds.add(e.to);
      if (e.to === focus.id) neighIds.add(e.from);
    }
    const neighbors = nodes
      .filter((n) => neighIds.has(n.id))
      .slice(0, maxNeighborFacts);

    // 2) Pull relevant corpus chunks (already-ingested data) to ground reasoning
    const hits = await searchChunks(focus.text || "", topKCorpus);
    const corpusFacts = hits.map((h, i) => `• ${truncate(h.chunk.text, 180)}  (score ${(h.score).toFixed(2)})`);

    // 3) Build the FACTS block (98% weight on provided content, minimal filler)
    const lines: string[] = [];
    lines.push(`FOCUS: ${focus.text} [${focus.type}]`);
    if (focus.note) lines.push(`FOCUS_NOTE: ${truncate(focus.note, 220)}`);

    if (neighbors.length) {
      lines.push(`NEIGHBORS (${neighbors.length}):`);
      for (const n of neighbors) {
        const tag = n.type.toUpperCase();
        const base = `- ${truncate(n.text, 140)} [${tag}]`;
        const extra = n.note ? `  | note: ${truncate(n.note, 120)}` : "";
        lines.push(base + extra);
      }
    }

    if (corpusFacts.length) {
      lines.push(`CORPUS (${corpusFacts.length}):`);
      lines.push(...corpusFacts);
    }

    const factsBlock = lines.join("\n");

    // 4) Ask OpenAI to interpret the facts into **short, granular next steps**
    const sys = `
You are a clinical decision assistant that reasons **almost entirely** from the provided facts (≈98%).
Use at most ≈2% general knowledge only as connective tissue.
Your goal: propose the statistically best **next step** that most efficiently narrows to the most likely diagnosis.
Prefer actionable questions, targeted tests, or links between existing clues.
Write very concise outputs.

Return STRICT JSON: an array like
[
  { "nodeId":"<suggest-id-or-existing-node-id>", "text":"<very short actionable item>", "relevance":0.90 }
]
Where:
- nodeId: tie-back id (use an existing node id if you are refining/connecting to it; otherwise synthesize like "guideline:1").
- text: ≤ 140 chars, one granular item (question/test/action/observation).
- relevance: 0..1 score for usefulness toward diagnosis.
`.trim();

    const user = `FACTS\n${factsBlock}`;

    const rsp = await oai.chat.completions.create({
      model: "gpt-4o-mini",
      temperature: 0.2,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: sys },
        { role: "user", content: user },
      ],
    });

    // 5) Parse + validate model output
    const content = rsp.choices?.[0]?.message?.content ?? "[]";

    // normalize array vs {items:[]}
    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(content);
    } catch {
      parsedJson = [];
    }

    const rawArray: unknown =
      Array.isArray(parsedJson)
        ? parsedJson
        : (parsedJson && typeof parsedJson === "object" && Array.isArray((parsedJson as any).items))
          ? (parsedJson as any).items
          : [];

    const Out = z.array(
      z.object({
        nodeId: z.string().min(1),
        text: z.string().min(1),
        relevance: z.number().min(0).max(1),
      })
    );

    // Coerce & validate
    const pre = (rawArray as any[]).map((x, i) => ({
      nodeId: String(x?.nodeId ?? `guideline:${i + 1}`),
      text: truncate(String(x?.text ?? ""), 140),
      relevance: clamp01(Number(x?.relevance ?? 0.6)),
    }));

    const safe = Out.safeParse(pre);
    if (!safe.success) {
      console.warn("[/api/guidelines] schema error:", safe.error.flatten());
      return res.json({ guidelines: [] as Guideline[], facts: factsBlock });
    }

    // 6) Return strict Guideline[]
    const guidelines: Guideline[] = safe.data.map((g) => ({
      nodeId: g.nodeId,
      text: g.text,
      relevance: g.relevance,
    }));

    return res.json({ guidelines, facts: factsBlock });
  } catch (e: any) {
    console.error("[/api/guidelines] failed:", e);
    return res.status(500).json({ error: "guidelines_failed" });
  }
});

export default router;
