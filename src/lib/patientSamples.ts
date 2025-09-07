import type { PatientPersona } from './sessionStore';

function pick<T>(arr: T[]) { return arr[Math.floor(Math.random() * arr.length)]; }

export function makeSamplePersona(): { persona: PatientPersona; initialContext: string } {
  const names = ['Avery', 'Morgan', 'Jamie', 'Riley', 'Taylor', 'Jordan'];
  const sexes: PatientPersona['sex'][] = ['M', 'F', 'Other'];
  const traitsPool = ['guarded', 'chatty', 'anxious', 'stoic', 'detail-oriented'];

  const name = pick(names);
  const age = 18 + Math.floor(Math.random() * 60);
  const sex = pick(sexes);

  const persona: PatientPersona = {
    id: `p-${Date.now()}`,
    name,
    age,
    sex,
    comfort: 0.6,
    trust: 0.5,
    traits: [pick(traitsPool), pick(traitsPool)].filter((v, i, a) => a.indexOf(v) === i),
    chiefComplaint: 'My throat is really sore and it hurts to swallow.',
    background: 'No significant past medical history. Non-smoker. No recent travel.',
    pmh: Math.random() > 0.5 ? 'Seasonal allergic rhinitis.' : '',
    meds: Math.random() > 0.5 ? 'Cetirizine PRN.' : '',
    allergies: Math.random() > 0.7 ? 'NKDA.' : 'Penicillin—rash in childhood.',
    surgeries: Math.random() > 0.7 ? 'Appendectomy (2016).' : '',
    familyHistory: 'Father: HTN; Mother: T2DM.',
    socialHistory: 'Non-smoker; alcohol socially; lives with partner.',
    immunizations: 'Up to date.',
    travel: Math.random() > 0.7 ? 'No recent travel.' : 'Visited a rural area 2 months ago.',
    occupation: 'Childcare worker',
    vitals: { temp: '37.8°C', hr: '88 bpm', bp: '118/74', rr: '16', spo2: '98%', bmi: '24' },
  };

  const initialContext =
    `Patient ${persona.name} (${persona.age} ${persona.sex}) says: "${persona.chiefComplaint}" ` +
    `Background: ${persona.background}`;

  return { persona, initialContext };
}
