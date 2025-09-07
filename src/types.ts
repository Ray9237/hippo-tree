export interface FlowNode {
  id: string;
  text: string;
  type: 'symptom' | 'question' | 'response';
  x: number;
  y: number;
  timestamp: number;
}

export interface FlowConnection {
  id: string;
  from: string;
  to: string;
  weight: number; // 0-1 scale
}