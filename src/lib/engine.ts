// src/lib/engine.ts
import type { Beliefs, Edge, Question, Severity } from './reasoner';
import { chooseNextQuestion, expectedInfoGain, normalize, updateBeliefsFromObs, updateEdgeBeta } from './reasoner';

import type { TurnLog } from './review';
import { DEFAULT_SEVERITY } from './reviewConfig';

// --- Minimal toy catalog edges (works even if your catalog is empty).
// You can replace/extend this with your real edges later.
const FEATURE_QUESTIONS: Record<string, string> = {
  'symptom.cough': 'Are you coughing?',
  'symptom.sore_throat': 'Do you have a sore throat?',
  'symptom.fever': 'Have you had a fever?',
};

const INITIAL_EDGES: Edge[] = [
  // supports edges: feature -> diagnosis (init Beta ~ weight 0.6)
  { i: 'symptom.cough',       j: 'dx.common_cold', rel: 'supports', beta: { a: 3, b: 2 } },
  { i: 'symptom.sore_throat', j: 'dx.strep',       rel: 'supports', beta: { a: 3, b: 2 } },
  { i: 'symptom.fever',       j: 'dx.strep',       rel: 'supports', beta: { a: 3, b: 2 } },
  { i: 'symptom.fever',       j: 'dx.common_cold', rel: 'supports', beta: { a: 2, b: 2 } },
];

type EngineState = {
  diagnosisIds: string[];
  severity: Severity;
  beliefs: Beliefs;
  featureEdges: Record<string, Edge[]>;
  turn: number;
  turns: TurnLog[];
};

const state: EngineState = {
  diagnosisIds: ['dx.common_cold', 'dx.strep'],
  severity: DEFAULT_SEVERITY,
  beliefs: { 'dx.common_cold': 0.5, 'dx.strep': 0.5 },
  featureEdges: {},
  turn: 0,
  turns: [],
};

function indexEdges(edges: Edge[]) {
  const map: Record<string, Edge[]> = {};
  for (const e of edges) {
    if (!map[e.i]) map[e.i] = [];
    map[e.i].push({ ...e });
  }
  return map;
}

export const engine = {
  init(opts?: { diagnosisIds?: string[]; severity?: Severity; priors?: Beliefs; edges?: Edge[] }) {
    state.diagnosisIds = opts?.diagnosisIds ?? state.diagnosisIds;
    state.severity     = opts?.severity ?? state.severity;
    state.beliefs      = normalize(opts?.priors ?? state.beliefs);
    state.featureEdges = indexEdges(opts?.edges ?? INITIAL_EDGES);
    state.turn = 0;
    state.turns = [];
    console.log('[engine] initialized', { beliefs: state.beliefs });
  },

  getBeliefs() { return { ...state.beliefs }; },
  getTurns() { return [...state.turns]; },

  /** Record a Q/A on featureId with obs: +1 yes, -1 no (0 unknown) */
  observe(featureId: string, obs: -1 | 0 | 1, opts?: { relevance?: number; eigUsed?: number; bestEIG?: number; bestQuestionId?: string }) {
    state.turn += 1;
    const before = { ...state.beliefs };
    const edges = state.featureEdges[featureId] ?? [];

    // update edge betas using a relevance score (for now constant or caller-supplied)
    const r = Math.min(1, Math.max(0, opts?.relevance ?? 0.7));
    state.featureEdges[featureId] = edges.map(e => updateEdgeBeta(e, r));

    // compute EIG for the asked feature (for logging/quality)
    const eigAsked = expectedInfoGain(before, state.diagnosisIds, state.featureEdges[featureId], { id:`q-${featureId}`, text: FEATURE_QUESTIONS[featureId] ?? featureId, featureNodeId: featureId });

    // update beliefs
    state.beliefs = updateBeliefsFromObs(before, state.diagnosisIds, state.featureEdges[featureId], obs);

    // log turn
    const turnLog: TurnLog = {
      turn: state.turn,
      questionId: featureId,
      answer: obs === +1 ? 'yes' : obs === -1 ? 'no' : 'unknown',
      chosenEIG: typeof opts?.eigUsed === 'number' ? opts!.eigUsed : eigAsked,
      bestEIG: opts?.bestEIG,
      bestQuestionId: opts?.bestQuestionId,
      beliefsBefore: before,
      beliefsAfter: { ...state.beliefs },
      riskAfter: {}, // optional; review.summarize can compute risk itself
      quality: {},
    };
    state.turns.push(turnLog);
    console.log('[engine] obs', { featureId, obs, beliefs: state.beliefs });
  },

  /** Naive candidates = all features we know about */
  suggestNext(): { question: Question | null; eig?: number } {
    const candidates: Question[] = Object.keys(FEATURE_QUESTIONS).map(fid => ({
      id: `q-${fid}`,
      text: FEATURE_QUESTIONS[fid],
      featureNodeId: fid,
      pYes: 0.5,
    }));
    const q = chooseNextQuestion(candidates, state.beliefs, state.diagnosisIds, state.featureEdges);
    if (!q) return { question: null };
    const eig = expectedInfoGain(state.beliefs, state.diagnosisIds, state.featureEdges[q.featureNodeId] ?? [], q);
    return { question: q, eig };
  },

  // helper used by UI mapping free text -> feature id
  tryMatchFeature(str: string): string | null {
    const s = str.toLowerCase();
    if (s.includes('sore throat') || s.includes('throat')) return 'symptom.sore_throat';
    if (s.includes('fever') || s.includes('temperature')) return 'symptom.fever';
    if (s.includes('cough')) return 'symptom.cough';
    return null;
  }
};
