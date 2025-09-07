// sessionCorpus.ts
import { embedText } from "./embedding";

export type LiveDatum = {
  id: string;              // node.id
  text: string;
  type: "symptom"|"question"|"response";
  v?: number[];            // embedding (on demand)
  meta?: {
    conceptId?: string;    // if mapped to catalog id (symptom.fever)
    nodeType?: "Symptom"|"Diagnosis"|"RiskFactor"|"Test"|"Mechanism"|"Concept";
    tags?: string[];
    prior?: number;        // optional ontology prior
    severity?: number;
    createdAt?: number;
  };
};

type SessionCorpus = {
  byId: Record<string, LiveDatum>;
  order: string[]; // stable iteration
};

const corpus: SessionCorpus = { byId: {}, order: [] };

export async function upsertLiveDatum(d: Omit<LiveDatum,"v"> & { v?: number[] }) {
  const existing = corpus.byId[d.id];
  let v = d.v ?? existing?.v;
  if (!v) v = await embedText(d.text); // lazy embed
  const merged: LiveDatum = { ...(existing ?? {}), ...d, v };
  corpus.byId[d.id] = merged;
  if (!existing) corpus.order.push(d.id);
  return merged;
}

export function getAllLive(): LiveDatum[] {
  return corpus.order.map(id => corpus.byId[id]).filter(Boolean);
}

export function getLive(id: string) { return corpus.byId[id]; }

export function resetSessionCorpus() {
  corpus.order = [];
  corpus.byId = {};
}
