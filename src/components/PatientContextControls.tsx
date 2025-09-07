// src/components/PatientContextControls.tsx
import React, { useState } from 'react';
import { useSessionStore } from '../lib/sessionStore';
import type { PatientPersona, Sex } from '../lib/sessionStore';
import ContextModal from './ContextModal';
import { processContext } from '../lib/update';
import { catalog, diagnosisIds } from '../lib/catalog';

const API_BASE = 'http://localhost:5175';

export default function PatientContextControls() {
  const { setPersona, clearPersona } = useSessionStore();
  const [open, setOpen] = useState(false);

  // ---- Sample (AI-generated) patient ----
  async function handleSample() {
    // helper: map server sex -> local Sex
    const mapSex = (s: string): Sex => {
      if (s === 'male') return 'M';
      if (s === 'female') return 'F';
      return 'Other';
    };

    try {
      const resp = await fetch(`${API_BASE}/api/patient/profile`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}) // keep empty for full randomisation
      });

      if (!resp.ok) {
        const errTxt = await resp.text().catch(() => '');
        throw new Error(errTxt || `HTTP ${resp.status}`);
      }

      const payload = await resp.json() as {
  persona: {
    name: string;
    age: number;
    sex: 'male'|'female'|'nonbinary';
    occupation?: string;
    traits?: string[];
    chiefComplaint?: string;
    style?: string;
  };
  initialContext?: string;
  vitals?: { bp?: string; hr?: string; temp?: string; rr?: string; spo2?: string; bmi?: string };
  illnessScript?: { dx: string; anchors?: string[]; course?: string; redFlags?: string[]; keepSecret?: boolean };
};

      console.log('[Sample Patient] payload:', payload);

      const srv = payload.persona;

      // Conform to PatientPersona expected by the store
      const p: PatientPersona = {
  id: `p-${Date.now()}`,
  name: srv.name,
  age: srv.age,
  sex: mapSex(srv.sex),
  comfort: 0.6,
  trust: 0.5,
  traits: Array.isArray(srv.traits) ? srv.traits : [],
  chiefComplaint: srv.chiefComplaint ?? '',
  background: payload.initialContext ?? '',
  occupation: srv.occupation ?? '',
  style: srv.style ?? undefined,               // NEW
  illnessScript: payload.illnessScript ?? undefined, // NEW
  pmh: '',
  meds: '',
  allergies: '',
  surgeries: '',
  familyHistory: '',
  socialHistory: '',
  travel: '',
  immunizations: '',
  vitals: {
    ...((payload.vitals ?? {}) as any)         // NEW: take API vitals if present
  }
};


      // 1) Set persona immediately so the UI shows it (avoid flash-and-clear).
      setPersona(p);

      // 2) Process initial context, but DON'T clear persona if this fails.
      if (payload.initialContext && payload.initialContext.trim()) {
        try {
          await processContext(payload.initialContext, 'user', catalog, diagnosisIds);
        } catch (e) {
          console.warn('[Sample Patient] processContext failed; keeping persona anyway:', e);
        }
      }
    } catch (e) {
      console.error('[Sample Patient] fetch/profile failed:', e);
      // Do NOT clearPersona() here — keep the visible card if we already set it.
      // You can surface a toast/snackbar if you want feedback.
    }
  }

  return (
    <>
      <div style={{ display:'flex', gap:8, alignItems:'center' }}>
        <button onClick={handleSample} title="Generate a random patient" style={{ padding:'6px 10px' }}>
          Sample Patient
        </button>
        <button onClick={() => setOpen(true)} title="Enter your own case" style={{ padding:'6px 10px' }}>
          Custom Patient
        </button>
        <button onClick={clearPersona} title="Remove current patient" style={{ padding:'6px 10px' }}>
          Clear
        </button>
      </div>

      <ContextModal
        open={open}
        onClose={() => setOpen(false)}
        onSave={async (persona, initialContext) => {
          setPersona(persona);
          setOpen(false);
          try {
            await processContext(initialContext, 'user', catalog, diagnosisIds);
          } catch (e) {
            console.warn('[Custom Patient] processContext failed; keeping persona anyway:', e);
          }
        }}
      />
    </>
  );
}
