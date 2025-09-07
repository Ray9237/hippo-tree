// src/lib/reasoner.ts
export type NodeType = 'Symptom' | 'Sign' | 'Risk' | 'Test' | 'Diagnosis';
export type RelType = 'causes' | 'leads_to' | 'supports' | 'rules_out' | 'suggests_test' | 'tests_for';

export type Edge = {
  i: string;  // feature/source node id
  j: string;  // target node id (often a diagnosis)
  rel: RelType;
  beta: { a: number; b: number }; // Beta posterior params
};

export type Beliefs = Record<string, number>;
export type Severity = Record<string, number>;

const EPS = 1e-3;
export const sigmoid = (z: number) => 1 / (1 + Math.exp(-z));
export const logit = (p: number) => Math.log((p + EPS) / (1 - p + EPS));
export const entropy = (dist: Record<string, number>) =>
  -Object.values(dist).reduce((acc, p) => acc + (p > 0 ? p * Math.log2(p) : 0), 0);
export const normalize = (m: Record<string, number>) => {
  const s = Object.values(m).reduce((a, b) => a + b, 0) || EPS;
  const out: Record<string, number> = {};
  for (const k of Object.keys(m)) out[k] = Math.max(m[k], 0) / s;
  return out;
};

export const edgeWeight = (e: Edge) => e.beta.a / (e.beta.a + e.beta.b + EPS);

export function updateEdgeBeta(e: Edge, relevanceScore01: number): Edge {
  return { ...e, beta: { a: e.beta.a + relevanceScore01, b: e.beta.b + (1 - relevanceScore01) } };
}

/** obs = +1 present, -1 absent, 0 unknown */
export function updateBeliefsFromObs(
  beliefs: Beliefs,
  diagnosisIds: string[],
  edgesFromFeature: Edge[],
  obs: -1 | 0 | 1
): Beliefs {
  if (obs === 0) return beliefs;
  const logodds: Record<string, number> = {};
  for (const d of diagnosisIds) logodds[d] = logit(beliefs[d] ?? EPS);

  for (const e of edgesFromFeature) {
    if (!diagnosisIds.includes(e.j)) continue;
    const d = e.j;
    const w = edgeWeight(e);
    const delta = Math.log((EPS + w) / (EPS + (1 - w)));
    logodds[d] += obs * delta;
  }

  const unnorm: Record<string, number> = {};
  for (const d of diagnosisIds) unnorm[d] = sigmoid(logodds[d]);
  return normalize(unnorm);
}

// ---------- Next-question helpers ----------
export type Question = { id: string; text: string; featureNodeId: string; pYes?: number };

export function expectedInfoGain(
  beliefs: Beliefs,
  diagnosisIds: string[],
  edgesFromFeature: Edge[],
  q: Question
): number {
  const H = entropy(beliefs);
  const pYes = q.pYes ?? 0.5;
  const bYes = updateBeliefsFromObs(beliefs, diagnosisIds, edgesFromFeature, +1);
  const bNo  = updateBeliefsFromObs(beliefs, diagnosisIds, edgesFromFeature, -1);
  const Hcond = pYes * entropy(bYes) + (1 - pYes) * entropy(bNo);
  return H - Hcond;
}

export function chooseNextQuestion(
  candidates: Question[],
  beliefs: Beliefs,
  diagnosisIds: string[],
  featureEdges: Record<string, Edge[]>,
): Question | null {
  let best: Question | null = null;
  let bestScore = -Infinity;
  for (const q of candidates) {
    const edges = featureEdges[q.featureNodeId] ?? [];
    if (!edges.length) continue;
    const eig = expectedInfoGain(beliefs, diagnosisIds, edges, q);
    if (eig > bestScore) { bestScore = eig; best = q; }
  }
  return best;
}
