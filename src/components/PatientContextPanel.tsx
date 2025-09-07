// src/components/PatientContextPanel.tsx
import React, { useState } from 'react';
import { useSessionStore } from '../lib/sessionStore';
import { makeSamplePersona } from '../lib/patientSamples';
import ContextModal from './ContextModal';
import type { ConceptNode } from '../lib/types';
import { processContext } from '../lib/update';

type Props = {
  catalog: Record<string, ConceptNode>;
  diagnosisIds: string[];
};

export default function PatientContextPanel({ catalog, diagnosisIds }: Props) {
  const { persona, setPersona, clearPersona } = useSessionStore();
  const [openModal, setOpenModal] = useState(false);
  const [lastContext, setLastContext] = useState<string | null>(null);

  const generate = async () => {
    const { persona, initialContext } = makeSamplePersona();
    setPersona(persona);
    setLastContext(initialContext);
  };

  const injectToAlgorithm = async () => {
    if (!lastContext) return;
    await processContext(lastContext, 'user', catalog, diagnosisIds);
  };

  return (
    <div className="p-3 border rounded-xl bg-white/5">
      <div className="flex items-center justify-between mb-2">
        <h3 className="font-semibold">Patient Context</h3>
        <div className="flex gap-2">
          <button className="px-3 py-1.5 rounded bg-emerald-600 text-white" onClick={generate}>
            Generate sample
          </button>
          <button className="px-3 py-1.5 rounded bg-sky-600 text-white" onClick={() => setOpenModal(true)}>
            Custom context
          </button>
        </div>
      </div>

      {persona ? (
        <div className="text-sm space-y-1">
          <div><span className="text-gray-400">Name:</span> {persona.name} · {persona.age} · {persona.sex}</div>
          <div><span className="text-gray-400">Traits:</span> {persona.traits.join(', ')}</div>
          <div><span className="text-gray-400">Chief complaint:</span> {persona.chiefComplaint}</div>
          <div><span className="text-gray-400">Background:</span> {persona.background}</div>
          {lastContext && (
            <>
              <div className="mt-2 text-gray-400">Composed context:</div>
              <pre className="whitespace-pre-wrap text-xs bg-black/30 p-2 rounded">{lastContext}</pre>
            </>
          )}
          <div className="flex gap-2 pt-2">
            <button className="px-3 py-1.5 rounded bg-indigo-600 text-white" onClick={injectToAlgorithm} disabled={!lastContext}>
              Use in session
            </button>
            <button className="px-3 py-1.5 rounded bg-gray-700 text-white" onClick={clearPersona}>
              Clear
            </button>
          </div>
        </div>
      ) : (
        <p className="text-sm text-gray-400">No patient selected yet. Generate a sample or create your own.</p>
      )}

      <ContextModal
        open={openModal}
        onClose={() => setOpenModal(false)}
        onSave={(p, ctx) => { setPersona(p); setLastContext(ctx); setOpenModal(false); }}
      />
    </div>
  );
}
