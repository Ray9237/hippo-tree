import { create } from 'zustand';

export type Sex = 'M' | 'F' | 'Other';

export interface PatientPersona {
  id: string;
  name: string;
  age: number;
  sex: Sex;
  comfort: number; // 0..1
  trust: number;   // 0..1
  traits: string[];
  chiefComplaint: string;
  background: string;

  // NEW (LLM-led personality + hidden “truth” for consistency)
  style?: string;  // one-liner tone descriptor (e.g., "soft-spoken, slightly anxious")
  illnessScript?: {
    dx: string;             // underlying condition the LLM chose
    anchors?: string[];     // key symptoms/signs it will stay consistent with
    course?: string;        // onset/duration pattern
    redFlags?: string[];    // red flags it will deny unless asked directly
    keepSecret?: boolean;   // default true; do not reveal unless asked
  };

  // Optional richer history for modal
  pmh?: string;
  meds?: string;
  allergies?: string;
  surgeries?: string;
  familyHistory?: string;
  socialHistory?: string;
  occupation?: string;
  travel?: string;
  immunizations?: string;
  vitals?: { temp?: string; hr?: string; bp?: string; rr?: string; spo2?: string; bmi?: string };
}

type SessionState = {
  persona: PatientPersona | null;
  setPersona: (p: PatientPersona) => void;
  clearPersona: () => void;
};


export const useSessionStore = create<SessionState>()((set) => ({
  persona: null,
  setPersona: (p) => set({ persona: p }),
  clearPersona: () => set({ persona: null }),
}));
