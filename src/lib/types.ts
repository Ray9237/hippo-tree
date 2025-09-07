export type NodeType = 'Symptom'|'Diagnosis'|'RiskFactor'|'Test'|'Mechanism'|'Concept';

export interface ConceptNode {
  id: string;
  type: NodeType;
  label: string;
  v?: number[];                         // embedding
  attrs?: { prior?: number; severity?: number };
}

export interface EdgeScores {
  sem: number;      // cosine
  ctx: number;      // contextual co-mention sum (accumulated)
  cue: number;      // LLM direction/relation cue
  prior: number;    // ontology prior (0 if none)
  p_edge: number;   // logistic edge existence score
  dir_score: number;// [-1,1]
}

export interface DirectedEdge {
  id: string;
  src: string;
  dst: string;
  type: 'supports'|'causes'|'precedes'|'part_of'|'related';
  scores: EdgeScores;
  evidence: Array<{ contextId: string; r_src: number; r_dst: number; d: number; w: number; ts: number }>;
}

export interface Finding { nodeId: string; state: 'present'|'absent'|'unknown'; confidence: number; }

export interface HypoBelief { nodeId: string; p: number; logit: number; severity: number; priorityW: number; }

export interface ContextEvent { id: string; ts: number; speaker: 'user'|'ai'; text: string; }
