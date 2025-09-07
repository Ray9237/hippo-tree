import { HttpAI as AI } from './HttpAI';
import { useGraphStore } from './graphstore';
import type { ConceptNode, Finding } from './types';
import { cosine, logisticEdge, dirScore, logit, sigmoid } from './math';

type Catalog = Record<string, ConceptNode>;

export async function processContext(text: string, speaker:'user'|'ai', catalog: Catalog, diagnosisIds: string[]) {
  const store = useGraphStore.getState();
  const evtId = `ctx:${Date.now()}`;
  store.addEvent({ id: evtId, ts: Date.now(), speaker, text });

  // ensure vectors
  await Promise.all(Object.values(catalog).map(async n => {
    if (!n.v) { n.v = await AI.embed(n.label); store.upsertNode(n); }
  }));

  // relevance per node
  const relEntries = await Promise.all(Object.values(catalog).map(async n => [n.id, await AI.relevance(n.label, text)] as const));
  const rel: Record<string, number> = Object.fromEntries(relEntries);
  const top = Object.values(catalog).filter(n => (rel[n.id] ?? 0) > 0.2).slice(0, 12);
  const w = await AI.importance(text);

  // edges
  for (let i = 0; i < top.length; i++) {
    for (let j = 0; j < top.length; j++) {
      if (i === j) continue;
      const ni = top[i], nj = top[j];
      const d = await AI.direction(ni.label, nj.label, text);
      const sem = cosine(ni.v, nj.v);
      const ctx = (rel[ni.id] ?? 0) * (rel[nj.id] ?? 0) * d * w;

      const eid = `${ni.id}->${nj.id}`;
      const edges = useGraphStore.getState().edges;
      const prev = edges[eid];
      const accum = (prev?.scores.ctx ?? 0) + ctx;
      const reverseAccum = (edges[`${nj.id}->${ni.id}`]?.scores.ctx ?? 0);

      const scores = {
        sem, ctx: accum, cue: d, prior: 0,
        p_edge: 0, dir_score: dirScore(accum, reverseAccum)
      };
      scores.p_edge = logisticEdge(scores.sem, scores.ctx, scores.cue, scores.prior);

      useGraphStore.getState().upsertEdge({
        id: eid, src: ni.id, dst: nj.id, type: 'supports',
        scores,
        evidence: [
          ...(prev?.evidence ?? []),
          { contextId: evtId, r_src: rel[ni.id] ?? 0, r_dst: rel[nj.id] ?? 0, d, w, ts: Date.now() }
        ]
      });
    }
  }

  // findings → beliefs
  const findings: Finding[] = await AI.extractFindings(text, Object.values(catalog).map(n => ({ id: n.id, label: n.label })));
  for (const dxId of diagnosisIds) {
    const node = catalog[dxId];
    const prior = node.attrs?.prior ?? 0.1;
    const severity = node.attrs?.severity ?? 0.2;
    let L = logit(prior);
    for (const f of findings) {
      // placeholder weights; tune later
      if (f.state === 'present') L += Math.log(0.9);
      if (f.state === 'absent')  L -= Math.log(0.7);
    }
    const p = sigmoid(L);
    const priorityW = p * severity;
    useGraphStore.getState().setBelief({ nodeId: dxId, p, logit: L, severity, priorityW });
  }
}
