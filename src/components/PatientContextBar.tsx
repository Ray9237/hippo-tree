import React, { useState } from 'react';
import { useSessionStore } from '../lib/sessionStore';
import PatientDetailsModal from './PatientDetailsModal';

type Props = { onClearClick?: () => void };

export default function PatientContextBar({ onClearClick }: Props) {
  const persona = useSessionStore(s => s.persona);
  const [openDetails, setOpenDetails] = useState(false);

  return (
    <>
      <div className="patient-card">
        {persona ? (
          <>
            <div className="pc-top">
              <div className="pc-id">
                <Avatar name={persona.name} />
                <div className="pc-id-text">
                  <div className="pc-name">{persona.name}</div>
                  <div className="pc-sub">
                    {persona.age} · {persona.sex}{persona.occupation ? ` · ${persona.occupation}` : ''}
                  </div>
                </div>
              </div>
              <div className="pc-actions">
                <button className="btn subtle" onClick={() => setOpenDetails(true)}>View history</button>
                {onClearClick && <button className="btn subtle" onClick={onClearClick}>Clear</button>}
              </div>
            </div>

            <div className="pc-rows">
              <div className="pc-row">
                <span className="muted">Reason for visit:</span>
                <span>{persona.chiefComplaint || '—'}</span>
              </div>

              {Array.isArray(persona.traits) && persona.traits.length > 0 && (
                <div className="pc-row">
                  <span className="muted">Traits:</span>
                  <div className="pc-chips">
                    {persona.traits.map((t, i) => (
                      <span key={i} className="chip">{t}</span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </>
        ) : (
          <div className="pc-empty">
            <strong>No patient selected</strong>
          </div>
        )}
      </div>

      <PatientDetailsModal open={openDetails} onClose={() => setOpenDetails(false)} />
    </>
  );
}

function Avatar({ name }: { name: string }) {
  const initials = (name || '?').split(' ').map(s => s[0]).join('').slice(0,2).toUpperCase();
  return <div className="pc-avatar">{initials}</div>;
}
