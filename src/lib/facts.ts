// web/src/lib/facts.ts

// ---- Public types (used by server wrapper & callers) ----
export type FactRole = "symptom" | "risk" | "test" | "diagnosis" | "concept";
export type FactState = "present" | "absent" | "unknown";

/** A discrete, weighted clinical fact derived from a node. */
export interface Fact {
  id: string;           // node id
  label: string;        // concise text shown to the model
  role: FactRole;       // how to treat this fact in reasoning
  state: FactState;     // present / absent / unknown
  weight: number;       // 0..1 belief strength (confidence/prior)
  recency: number;      // 0..1 recency boost (auto-decayed by timestamp)
}

/** A directional relation between two facts (edge in the flow). */
export interface EdgeFact {
  fromId: string;
  toId: string;
  weight: number;       // 0..1 connection strength
}

// ---- Input shapes (kept loose so you can call from FlowChart/App) ----
type MaybeNodeData = {
  conceptId?: string;
  nodeType?: "Symptom" | "Diagnosis" | "RiskFactor" | "Test" | "Mechanism" | "Concept";
  findingState?: "present" | "absent" | "unknown";
  confidence?: number;
  tags?: string[];
  attrs?: { prior?: number; severity?: number };
};

type InNode = {
  id: string;
  text: string;
  type: "symptom" | "question" | "response";
  timestamp?: number;
  note?: string;
  data?: MaybeNodeData;
};

type InEdge = { id: string; from: string; to: string; weight?: number };

/**
 * Convert your current graph (nodes + connections) into a compact
 * fact/edge set for the reasoning endpoint.
 */
export function buildFactsFromGraph(nodes: InNode[], edges: InEdge[]) {
  const now = Date.now();
  const facts: Fact[] = nodes.map((n) => nodeToFact(n, now));
  const eFacts: EdgeFact[] = edges.map((e) => ({
    fromId: e.from,
    toId: e.to,
    weight: clamp01(e.weight ?? 0.5),
  }));
  return { facts, edges: eFacts };
}

// ---- Helpers ----

function nodeToFact(n: InNode, nowMs: number): Fact {
  // Prefer explicit NodeData.nodeType when present; otherwise map UI type.
  const explicit = n.data?.nodeType;
  const role: FactRole =
    explicit === "Symptom" ? "symptom"
      : explicit === "Diagnosis" ? "diagnosis"
      : explicit === "RiskFactor" ? "risk"
      : explicit === "Test" ? "test"
      : explicit === "Mechanism" || explicit === "Concept" ? "concept"
      : mapUiTypeToRole(n.type);

  const state: FactState = n.data?.findingState ?? defaultStateForRole(role);
  const conf = pickConfidence(n);
  const recency = recencyBoost(n.timestamp ?? nowMs, nowMs);

  // Keep the label short & crisp; prefer conceptId when provided.
  const base = n.data?.conceptId ? `${n.data.conceptId}: ${n.text}` : n.text;
  const label = toShortLabel(base, 84);

  return {
    id: n.id,
    label,
    role,
    state,
    weight: conf,
    recency,
  };
}

function mapUiTypeToRole(t: InNode["type"]): FactRole {
  // UI “question”/“response” nodes aren’t facts by themselves;
  // treat them as generic concepts unless user re-types them in the drawer.
  if (t === "symptom") return "symptom";
  return "concept";
}

function defaultStateForRole(role: FactRole): FactState {
  // Symptoms default unknown unless user marks present/absent.
  if (role === "symptom") return "unknown";
  return "unknown";
}

function pickConfidence(n: InNode): number {
  // precedence: explicit confidence > severity/prior hint > mild default
  if (typeof n.data?.confidence === "number") return clamp01(n.data.confidence);
  const prior = n.data?.attrs?.prior;
  if (typeof prior === "number") return clamp01(prior);
  return 0.6;
}

function recencyBoost(ts: number, now: number): number {
  // Half-life ~30 minutes → fresher notes get a boost.
  const dtMin = Math.max(0, (now - ts) / 60000);
  const halfLife = 30;
  const decay = Math.pow(0.5, dtMin / halfLife);
  // Keep within 0.2..1 so stale facts still contribute a bit.
  return clamp01(0.2 + 0.8 * decay);
}

export function toShortLabel(s: string, max = 28): string {
  const clean = (s || "").replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  return clean.slice(0, max - 1) + "…";
}

function clamp01(x: number) {
  return Math.max(0, Math.min(1, x));
}
