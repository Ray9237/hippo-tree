// src/lib/reasonApi.ts
import type { Fact, EdgeFact } from "./facts";

export type ReasonNextStep = {
  action: { type: "question" | "test" | "diagnosis" | "link"; label: string };
  targetNodeId?: string | null;
  confidence: number;
  rationale: string;
};

const BASE = import.meta.env.VITE_API_BASE ?? "http://localhost:5175";

/** Ask the server to recommend the next diagnostic step. */
export async function fetchNextStep(facts: Fact[], edges: EdgeFact[]): Promise<ReasonNextStep | null> {
  try {
    const r = await fetch(`${BASE}/api/reason/next-step`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ facts, edges }),
    });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const j = (await r.json()) as ReasonNextStep;
    return j;
  } catch (e) {
    console.error("[fetchNextStep] failed:", e);
    return null;
  }
}
