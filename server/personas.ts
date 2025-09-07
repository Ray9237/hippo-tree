export type PersonaId = 'patient'|'doctor'|'student'|'researcher';

export const PERSONAS: Record<PersonaId, {
  style: string;
  guarded?: boolean;
  disclosureBias?: number; // 0..1 likelihood to answer directly
  miniGraph?: Array<{i:string;j:string;rel:string;beta:{a:number;b:number}}>;
}> = {
  patient: {
    style: 'Be concise and realistic. Answer directly unless intrusive.',
    guarded: true,
    disclosureBias: 0.75,
    miniGraph: [
      { i:'symptom.sore_throat', j:'dx.strep', rel:'supports', beta:{a:3,b:2} },
      { i:'symptom.fever', j:'dx.strep', rel:'supports', beta:{a:3,b:2} },
      { i:'symptom.cough', j:'dx.common_cold', rel:'supports', beta:{a:3,b:2} },
    ]
  },
  doctor: { style: 'Speak like an experienced clinician; concise pearls; avoid overconfidence.' },
  student: { style: 'Curious, tentative, asks clarifying questions.' },
  researcher: { style: 'Cite mechanisms briefly; prioritize evidence and uncertainty statements.' },
};
