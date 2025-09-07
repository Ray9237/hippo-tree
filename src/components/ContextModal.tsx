// src/components/ContextModal.tsx
import React, { useState, useEffect } from 'react';
import type { PatientPersona, Sex } from '../lib/sessionStore';

type Props = {
  open: boolean;
  onClose: () => void;
  onSave: (persona: PatientPersona, initialContext: string) => void;
};

export default function ContextModal({ open, onClose, onSave }: Props) {
  const [name, setName] = useState('Pat');
  const [age, setAge] = useState(22);
  const [sex, setSex] = useState<Sex>('Other');
  const [chiefComplaint, setChiefComplaint] = useState('');
  const [background, setBackground] = useState('');
  const [comfort, setComfort] = useState(0.5);
  const [trust, setTrust] = useState(0.5);
  const [traits, setTraits] = useState('calm,forthcoming');

  useEffect(() => {
    if (!open) return;
    const onEsc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [open, onClose]);

  if (!open) return null;

  const save = () => {
    const persona: PatientPersona = {
      id: `p-${Date.now()}`,
      name, age, sex, comfort, trust,
      traits: traits.split(',').map(s => s.trim()).filter(Boolean),
      background, chiefComplaint
    };
    const initialContext =
      `Chief complaint: ${chiefComplaint}\n` +
      `Background: ${background}\n` +
      `Persona: ${persona.traits.join(', ')}; comfort=${comfort.toFixed(2)} trust=${trust.toFixed(2)}`;
    onSave(persona, initialContext);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <div className="absolute inset-0 bg-black/60" onClick={onClose} />
      <div className="relative w-full max-w-xl rounded-2xl bg-white text-black p-4">
        <h3 className="text-lg font-semibold mb-3">Create custom patient context</h3>

        <div className="grid grid-cols-2 gap-3">
          <label className="flex flex-col text-sm">
            Name
            <input className="border rounded p-2" value={name} onChange={e=>setName(e.target.value)} />
          </label>
          <label className="flex flex-col text-sm">
            Age
            <input type="number" className="border rounded p-2" value={age} onChange={e=>setAge(Number(e.target.value))} />
          </label>
          <label className="flex flex-col text-sm">
            Sex
            <select className="border rounded p-2" value={sex} onChange={e=>setSex(e.target.value as Sex)}>
              <option>M</option><option>F</option><option>Other</option>
            </select>
          </label>
          <label className="flex flex-col text-sm">
            Comfort (0–1)
            <input type="number" step="0.05" className="border rounded p-2" value={comfort} onChange={e=>setComfort(Number(e.target.value))} />
          </label>
          <label className="flex flex-col text-sm">
            Trust (0–1)
            <input type="number" step="0.05" className="border rounded p-2" value={trust} onChange={e=>setTrust(Number(e.target.value))} />
          </label>
          <label className="flex flex-col text-sm col-span-2">
            Traits (comma-separated)
            <input className="border rounded p-2" value={traits} onChange={e=>setTraits(e.target.value)} />
          </label>
        </div>

        <label className="flex flex-col text-sm mt-3">
          Chief complaint
          <textarea className="border rounded p-2" rows={2} value={chiefComplaint} onChange={e=>setChiefComplaint(e.target.value)} />
        </label>

        <label className="flex flex-col text-sm mt-3">
          Background / history (free text)
          <textarea className="border rounded p-2" rows={3} value={background} onChange={e=>setBackground(e.target.value)} />
        </label>

        <div className="mt-4 flex justify-end gap-2">
          <button className="px-3 py-2 rounded bg-gray-200" onClick={onClose}>Cancel</button>
          <button className="px-3 py-2 rounded bg-blue-600 text-white" onClick={save} disabled={!chiefComplaint}>
            Save & Use
          </button>
        </div>
      </div>
    </div>
  );
}
