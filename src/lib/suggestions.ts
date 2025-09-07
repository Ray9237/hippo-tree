// src/lib/suggestions.ts
import type { FlowConnection } from "../App";

export type FlowNodeType = "symptom" | "question" | "response";
export type SuggestionKind = "add-node" | "link-to" | "set-weight";

export interface Suggestion {
  id: string;
  label: string;            // what the chip shows
  kind: SuggestionKind;
  confidence: number;       // 0..1; used for visual prominence
  addNode?: { type: FlowNodeType; text: string };
  linkToId?: string;        // for link-to, target node id
  weight?: number;          // for set-weight, edge weight
}

export interface SuggestionContext<FlowNode> {
  nodes: FlowNode[];
  connections: FlowConnection[];
  focus: FlowNode;          // the clicked node we’re suggesting from
  // You can pass extra corpora here (guidelines, embeddings, etc.)
  // corpus?: YourCorpusType;
}

/**
 * Heuristic placeholder you can replace with the real algorithm.
 * Given a focus node, propose relevant questions/hypotheses/links.
 */
export function getSuggestions<FlowNode extends { id: string; text: string; type: FlowNodeType }>(
  ctx: SuggestionContext<FlowNode>
): Suggestion[] {
  const { nodes, focus } = ctx;
  const t = focus.text.toLowerCase();

  const out: Suggestion[] = [];

  // --- Symptom-driven canned prompts (toy example) ---
  if (focus.type === "symptom") {
    if (/\bfever|pyrexia\b/.test(t)) {
      out.push(
        sAdd("Ask duration of fever", "question", "How long have you had the fever?", 0.85),
        sAdd("Ask highest temp", "question", "What was the highest recorded temperature?", 0.78),
        sAdd("Ask red flags", "question", "Any neck stiffness, rash, confusion, or severe headache?", 0.76)
      );
    }
    if (/\bsore throat|pharyng|throat pain\b/.test(t)) {
      out.push(
        sAdd("Ask Centor features", "question", "Any cough, fever, tonsillar exudate, or tender anterior nodes?", 0.84),
        sAdd("Ask onset & exposure", "question", "When did it start? Any sick contacts?", 0.72),
        sAdd("Hypothesis: strep pharyngitis", "response", "Possible streptococcal pharyngitis—consider testing", 0.68)
      );
    }
  }

  // --- Opportunistic link: connect to semantically similar nodes already on canvas ---
  const similar = nodes
    .filter(n => n.id !== focus.id && textOverlap(n.text, focus.text) >= 0.25)
    .slice(0, 3);
  for (const n of similar) {
    out.push({
      id: rid(),
      label: `Link to “${truncate(n.text, 28)}”`,
      kind: "link-to",
      confidence: 0.6,
      linkToId: n.id,
    });
  }

  // Fall-backs if we have nothing
  if (out.length === 0) {
    out.push(
      sAdd("Ask onset", "question", "When did this start?", 0.6),
      sAdd("Ask severity", "question", "How severe is it (0–10)?", 0.55),
      sAdd("Ask associated sx", "question", "Any other symptoms accompanying this?", 0.53)
    );
  }

  // Sort by confidence (desc) and cap
  return out.sort((a, b) => b.confidence - a.confidence).slice(0, 12);
}

/* ---------------- helpers ---------------- */

function sAdd(label: string, type: FlowNodeType, text: string, c: number): Suggestion {
  return {
    id: rid(),
    label,
    kind: "add-node",
    confidence: c,
    addNode: { type, text },
  };
}

function rid() {
  return `sug-${Math.random().toString(36).slice(2, 8)}`;
}

function textOverlap(a: string, b: string) {
  const A = new Set(a.toLowerCase().split(/\W+/).filter(Boolean));
  const B = new Set(b.toLowerCase().split(/\W+/).filter(Boolean));
  let inter = 0;
  for (const x of A) if (B.has(x)) inter++;
  return inter / Math.max(1, Math.min(A.size, B.size));
}

function truncate(s: string, n: number) {
  return s.length > n ? s.slice(0, n - 1) + "…" : s;
}
