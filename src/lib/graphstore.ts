import { create } from 'zustand';
import type { ConceptNode, DirectedEdge, HypoBelief, ContextEvent } from './types';

type GraphState = {
  nodes: Record<string, ConceptNode>;
  edges: Record<string, DirectedEdge>;
  beliefs: Record<string, HypoBelief>;
  events: ContextEvent[];
  upsertNode(n: ConceptNode): void;
  upsertEdge(e: DirectedEdge): void;
  setBelief(b: HypoBelief): void;
  addEvent(e: ContextEvent): void;
};

export const useGraphStore = create<GraphState>((set) => ({
  nodes: {}, edges: {}, beliefs: {}, events: [],
  upsertNode: (n) => set(s => ({ nodes: { ...s.nodes, [n.id]: { ...s.nodes[n.id], ...n } } })),
  upsertEdge: (e) => set(s => ({ edges: { ...s.edges, [e.id]: e } })),
  setBelief: (b) => set(s => ({ beliefs: { ...s.beliefs, [b.nodeId]: b } })),
  addEvent: (e) => set(s => ({ events: [...s.events, e] }))
}));
