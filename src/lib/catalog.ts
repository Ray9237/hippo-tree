import type { ConceptNode } from './types';

export const catalog: Record<string, ConceptNode> = {
  'symptom.cough':        { id:'symptom.cough', type:'Symptom',  label:'Cough' },
  'symptom.sore_throat':  { id:'symptom.sore_throat', type:'Symptom', label:'Sore throat' },
  'symptom.fever':        { id:'symptom.fever', type:'Symptom',  label:'Fever' },
  'dx.common_cold':       { id:'dx.common_cold', type:'Diagnosis', label:'Common cold', attrs:{ prior:0.15, severity:0.15 } },
  'dx.strep':             { id:'dx.strep', type:'Diagnosis',      label:'Strep throat', attrs:{ prior:0.10, severity:0.35 } }
};

export const diagnosisIds = ['dx.common_cold','dx.strep'];
