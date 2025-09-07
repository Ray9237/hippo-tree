import React, { useEffect } from 'react';
import { useSessionStore } from '../lib/sessionStore';

type Props = { open: boolean; onClose: () => void };

export default function PatientDetailsModal({ open, onClose }: Props) {
  const persona = useSessionStore(s => s.persona);

  useEffect(() => {
    if (!open) return;
    const onEsc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onEsc);
    return () => { document.body.style.overflow = prev; window.removeEventListener('keydown', onEsc); };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div role="dialog" aria-modal="true" style={{ position: 'fixed', inset: 0, zIndex: 9999 }}>
      <div onClick={onClose}
           style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.45)', backdropFilter: 'blur(4px)' }} />
      <div style={{
        position: 'fixed', left: '50%', top: '50%', transform: 'translate(-50%,-50%)',
        width: 'min(760px, 95vw)', maxHeight: '85vh', overflow: 'auto',
        background: '#fff', color: '#111', borderRadius: 16,
        boxShadow: '0 20px 50px rgba(0,0,0,.35), 0 6px 20px rgba(0,0,0,.2)'
      }}>
        <div style={{
          display:'flex', justifyContent:'space-between', alignItems:'center',
          padding:'12px 16px', borderBottom:'1px solid #e5e7eb', position:'sticky', top:0, background:'#fff', zIndex:1
        }}>
          <h3 style={{ fontSize: 18, fontWeight: 700 }}>Patient history</h3>
          <button onClick={onClose} aria-label="Close" style={{ padding:8, border:'none', background:'transparent', cursor:'pointer' }}>
            <svg width="18" height="18" viewBox="0 0 24 24"><path d="M18 6L6 18M6 6l12 12" stroke="currentColor" strokeWidth="2" fill="none"/></svg>
          </button>
        </div>

        {!persona ? (
          <div style={{ padding:16, color:'#6b7280' }}>No patient selected.</div>
        ) : (
          <div style={{ padding: 16 }}>
            <Section title="Identifiers">
              <Row label="Name" value={persona.name} />
              <Row label="Age / Sex" value={`${persona.age} · ${persona.sex}`} />
              <Row label="Occupation" value={persona.occupation} />
            </Section>

            <Section title="Chief complaint"><p>{persona.chiefComplaint || '—'}</p></Section>
            <Section title="Background summary"><p>{persona.background || '—'}</p></Section>

            <Section title="Vitals (if available)">
              <Grid>
                <Chip label="Temp" value={persona.vitals?.temp} />
                <Chip label="HR"   value={persona.vitals?.hr} />
                <Chip label="BP"   value={persona.vitals?.bp} />
                <Chip label="RR"   value={persona.vitals?.rr} />
                <Chip label="SpO₂" value={persona.vitals?.spo2} />
                <Chip label="BMI"  value={persona.vitals?.bmi} />
              </Grid>
            </Section>

            <Section title="Past medical history"><p>{persona.pmh || '—'}</p></Section>
            <Section title="Medications"><p>{persona.meds || '—'}</p></Section>
            <Section title="Allergies"><p>{persona.allergies || '—'}</p></Section>
            <Section title="Surgeries"><p>{persona.surgeries || '—'}</p></Section>
            <Section title="Family history"><p>{persona.familyHistory || '—'}</p></Section>
            <Section title="Social history"><p>{persona.socialHistory || '—'}</p></Section>
            <Section title="Immunisations"><p>{persona.immunizations || '—'}</p></Section>
            <Section title="Travel / exposures"><p>{persona.travel || '—'}</p></Section>

            <div style={{ display:'flex', justifyContent:'flex-end', paddingTop:8 }}>
              <button onClick={onClose} style={{ padding:'8px 12px', borderRadius:8, border:'1px solid #e5e7eb' }}>Close</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div style={{ marginBottom: 14 }}>
      <div style={{ fontWeight: 600, marginBottom: 6, color: '#111' }}>{title}</div>
      <div style={{ padding: 12, border: '1px solid rgba(0,0,0,0.06)', borderRadius: 12, background: '#fff' }}>
        {children}
      </div>
    </div>
  );
}
function Row({ label, value }: { label: string; value?: string }) {
  return (
    <div style={{ display:'flex', gap:8, marginBottom:4 }}>
      <div style={{ width: 160, color:'#6b7280' }}>{label}</div>
      <div>{value || '—'}</div>
    </div>
  );
}
function Grid({ children }: { children: React.ReactNode }) {
  return <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fit, minmax(100px,1fr))', gap:8 }}>{children}</div>;
}
function Chip({ label, value }: { label: string; value?: string }) {
  return (
    <div style={{ display:'flex', gap:6, alignItems:'center', padding:'8px 10px', border:'1px solid #e5e7eb', borderRadius:10 }}>
      <span style={{ color:'#6b7280' }}>{label}</span>
      <strong>{value || '—'}</strong>
    </div>
  );
}
