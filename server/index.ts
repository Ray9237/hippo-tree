// server/index.ts
import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { z } from 'zod';
import OpenAI from 'openai';



// our local modules
import ingestRoutes from './ingest';
import sourcesRoutes from './sources';            // ⬅️ NEW: mount the Sources API
import { listSources, listChunksBySource } from './store';
import guidelinesRouter from './guidelines';


const app = express();

app.get('/api/ping', (_req, res) => res.json({ ok: true }));

// Allow large JSON bodies (PDF base64) + CORS
// before any routes
app.use(cors());
app.use(express.json({ limit: '300mb' }));                     // ⬅️ bump
app.use(express.urlencoded({ limit: '300mb', extended: true })); // ⬅️ add

// OpenAI client
const oai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY! });

// ---------- Health ----------
app.get('/api/ping', (_req, res) => res.json({ ok: true }));

// ---------- Mount APIs ----------
app.use('/api', ingestRoutes);   // /api/ingest/notes, /api/ingest/pdf, /api/ingest/youtube, /api/search
app.use('/api', sourcesRoutes);  // ⬅️ NEW: /api/sources (GET, DELETE, PATCH)
app.use('/api/guidelines', guidelinesRouter);
console.log('[server] guidelines route mounted at /api/guidelines');
console.log('[server] ingest/search routes mounted at /api');
console.log('[server] sources routes mounted at /api');

// ---------- Cheap embeddings ----------
app.post('/api/embed', async (req, res) => {
  const schema = z.object({ text: z.string().min(1) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  try {
    const r = await oai.embeddings.create({
      model: 'text-embedding-3-small',
      input: parsed.data.text,
    });
    const vec = r.data[0]?.embedding ?? [];
    res.json({ vector: vec });
  } catch (e) {
    console.error('[embed]', e);
    res.status(500).json({ error: 'Embedding error' });
  }
});

// POST /api/embed { text: string } -> { embedding: number[] }
app.post('/api/embed', async (req, res) => {
  try {
    const { text } = req.body ?? {};
    if (!text || typeof text !== 'string') {
      return res.status(400).json({ error: 'text required' });
    }
    const oai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY! });
    const r = await oai.embeddings.create({
      model: 'text-embedding-3-small',
      input: text,
    });
    res.json({ embedding: r.data[0].embedding });
  } catch (e) {
    console.error('[embed]', e);
    res.status(500).json({ error: 'embed_failed' });
  }
});


// ---------- AI Patient: strict JSON reply ----------
// ---------- AI Patient: lightweight, randomized JSON reply ----------
app.post('/api/patient/reply', async (req, res) => {
  // Keep input shape compatible with your current client
  const InSchema = z.object({
    question: z.string().min(1),
    persona: z.object({
      name: z.string().optional(),
      traits: z.array(z.string()).optional(),
      guarded: z.boolean().optional(),
    }).optional(),
    caseContext: z.string().optional(),
  });

  const parsed = InSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const { question, persona, caseContext } = parsed.data;

  // --- Minimal persona shaping & randomization knobs (no hard medical scaffolding) ---
  // These are intentionally light so the model can make stuff up.
  const baseName = persona?.name?.trim() || 'Alex';
  const isGuarded = typeof persona?.guarded === 'boolean'
    ? persona!.guarded
    : Math.random() < 0.35; // 35% of the time act guarded
  // random tone drift
  const tone = (() => {
    const tones = ['neutral', 'chatty', 'reserved', 'anxious', 'irritable'];
    return tones[Math.floor(Math.random() * tones.length)];
  })();
  // randomize generation a bit each call
  const temperature = 0.75 + Math.random() * 0.25;  // 0.75–1.0
  const top_p = 0.9;

  // System is tiny: act like a generic patient, reveal little unless asked.
  // System: concise patient; GIVE CONCRETE DETAILS when asked (esp. vitals)
  const system = [
    `You are a live patient in a GP-style chat.`,
    `Do NOT say you are an AI.`,
    `Keep replies short (1–3 sentences), natural, lay language.`,
    // If guarded, still answer concrete clinical requests like vitals or measurements.
    isGuarded
      ? `You're a bit guarded; for personal/lifestyle questions you may be brief, but for clinical requests (vitals, duration, pain score, frequency, etc.) you cooperate and provide concrete values.`
      : `Answer normally and provide concrete values when asked for specifics (vitals, duration, pain score, frequency, quantities).`,
    `If asked for VITALS (explicitly or implicitly), provide a realistic full set in one line if possible (BP, HR, Temp in °C, RR, SpO2, and BMI if available). If none recorded, you may estimate plausible values based on how you feel.`,
    `If asked for numbers (duration, severity 0–10, frequency, quantity), give specific numbers instead of vague phrases.`,
    `Do not suggest diagnoses or tests; you're the patient.`,
    `Return STRICT JSON ONLY with keys: reply, observations.`,
    `observations: array (0–4 items) of { "nodeId": string, "value": 1|-1|0, "confidence": 0..1 }`,
    `When you mention a concrete thing, add a matching observation if sensible, e.g., "vitals.bp", "vitals.hr", "fever", "sore_throat", "fatigue".`
  ].join('\n');

  // Include persona fields so replies stay consistent; pass any known vitals.
const personaSummary = (() => {
  try {
    const p = (typeof persona === 'object' && persona) ? (persona as any) : {};
    const name = p.name ?? baseName;
    const ageStr = (typeof p.age === 'number' || typeof p.age === 'string') ? String(p.age) : '—';
    const sexStr = p.sex ?? '—';
    const vit = p.vitals ? `; vitals=${JSON.stringify(p.vitals)}` : '';
    const traits = Array.isArray(p.traits) && p.traits.length ? `; traits=${p.traits.join(',')}` : '';
    const occ = p.occupation ? `; occupation=${p.occupation}` : '';
    const cc = p.chiefComplaint ? `; CC="${p.chiefComplaint}"` : '';
    return `name=${name}; age=${ageStr}; sex=${sexStr}${occ}${traits}${cc}${vit}`;
  } catch {
    return `name=${baseName}; age=—; sex=—`;
  }
})();


  const user = [
    `persona: ${personaSummary}`,
    `tone: ${tone}`,
    `case_context: ${caseContext || '(none)'}`,
    `clinician_question: ${question}`,
  ].join('\n');


  try {
    const completion = await oai.chat.completions.create({
      model: 'gpt-4o-mini',
      temperature,
      top_p,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
    });

    const text = completion.choices?.[0]?.message?.content?.trim() || '';
    let out: unknown;
    try { out = JSON.parse(text); } catch { out = null; }

    // Validate very lightly; fall back to bland reply if shape is wrong
        // Looser schema: keep the model's reply no matter what; observations are best-effort
    const OutSchema = z.object({
      reply: z.string().min(1),
      observations: z.array(z.object({
        nodeId: z.string().min(1),
        // allow numbers beyond -1|0|1, we’ll coerce later
        value: z.union([z.literal(-1), z.literal(0), z.literal(1), z.number()]).optional(),
        confidence: z.number().min(0).max(1).optional(),
      })).optional().default([]),
    });

    let reply = '';
    let observations: any[] = [];

    try {
      const checked = OutSchema.parse(out);
      reply = checked.reply;
      observations = checked.observations ?? [];
    } catch (_e) {
      // salvage whatever we can from the raw JSON content
      const maybe: any = out;
      if (maybe && typeof maybe === 'object') {
        if (typeof maybe.reply === 'string') reply = maybe.reply;
        if (Array.isArray(maybe.observations)) observations = maybe.observations;
      }
      // final fallback: return the raw model text if schema failed entirely
      reply = reply || (text || 'Okay.');
      observations = Array.isArray(observations) ? observations : [];
    }

    // Normalize observations so the engine won't crash
    observations = observations.slice(0, 6).map((o: any) => ({
      nodeId: String(o?.nodeId ?? '').slice(0, 80) || 'note.misc',
      // coerce to -1 / 0 / 1 if it's some number
      value: Number.isFinite(o?.value) ? (o.value > 0 ? 1 : (o.value < 0 ? -1 : 0)) : 0,
      confidence: Number.isFinite(o?.confidence) ? Math.max(0, Math.min(1, Number(o.confidence))) : 0.7,
    }));

    return res.json({ reply, observations });

  } catch (e: any) {
    const status = e?.status || e?.response?.status;
    const detail = e?.response?.data || e?.message || String(e);
    console.error('[/api/patient/reply] OpenAI error:', status, detail);
    return res.status(500).json({ error: 'LLM error', status, detail });
  }
});

// ---------- AI Patient: create randomized profile ----------
app.post('/api/patient/profile', async (req, res) => {
  // optional seed knobs if you ever want to pass them later
  const InSchema = z.object({
    seed: z.string().optional(),             // e.g., "respiratory", "abdominal", or free text
    complexity: z.enum(['simple','moderate','complex']).optional(),
  });

  const parsed = InSchema.safeParse(req.body ?? {});
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  const { seed = '', complexity = 'moderate' } = parsed.data;
  // nonce to force stochastic branching each call
const nonce = Math.random().toString(36).slice(2, 10);


  // light randomness for variety each call
  const temperature = 0.85 + Math.random() * 0.15; // 0.85–1.0
  const top_p = 0.9;

  const system = [
    'You create a single realistic patient profile for a training chat.',
    'Keep it plausible for a GP setting in AU/UK/US.',
    `Use ASCII characters only (avoid special symbols like ₂ or °).`,
    `When giving vitals, format exactly: "BP 118/74, HR 82 bpm, Temp 37.4 C, RR 16, SpO2 98%, BMI 23".`,
    'Return STRICT JSON only. No extra text.',
    'Do NOT include diagnoses or tests; this is just background.',
  ].join('\n');

    const user = `
Create ONE patient profile in STRICT JSON with this exact shape:
{
  "persona": {
    "name": string,                 // 1–2 words
    "age": number,                  // 12–90
    "sex": "male"|"female"|"nonbinary",
    "occupation": string,           // short
    "traits": string[],             // 1–4 (e.g., ["anxious","chatty"])
    "chiefComplaint": string,       // 3–10 words, natural
    "style": string                 // 4–10 words (e.g., "soft-spoken, slightly anxious")
  },
  "initialContext": string,         // 1–2 short sentences for the system
  "vitals": {                       // ASCII keys, optional; if omitted, client may ask later
    "bp": string,                   // e.g., "118/74"
    "hr": string,                   // e.g., "82 bpm"
    "temp": string,                 // e.g., "37.4 C"
    "rr": string,                   // e.g., "16"
    "spo2": string,                 // e.g., "98%"
    "bmi": string                   // e.g., "23"
  },
  "illnessScript": {                // INTERNAL TRUTH (keepSecret=true)
    "dx": string,                   // underlying condition you will stay consistent with
    "anchors": string[],            // key symptoms/signs you will mention consistently
    "course": string,               // onset/duration pattern
    "redFlags": string[],           // red flags you will deny unless asked directly
    "keepSecret": true
  }
}

Constraints:
- Use ASCII only (no special symbols).
- Make it coherent and realistic for a GP context (AU/UK/US).
- Do NOT include test names or final diagnoses in chiefComplaint or initialContext.

seed: ${seed || '(none)'}
complexity: ${complexity}
randomizer_token: ${nonce}

Rules for variety:
- Treat randomizer_token as a dice roll; choose a different plausible combo each call.
- Vary NAME, AGE, OCCUPATION, TRAITS, CHIEF COMPLAINT, and style across calls.
- Keep illnessScript coherent with chiefComplaint and background.
`.trim();



  try {
    const r = await oai.chat.completions.create({
  model: 'gpt-4o-mini',
  temperature,
  top_p,
  presence_penalty: 0.6,
  frequency_penalty: 0.3,
  response_format: { type: 'json_object' },
  messages: [
    { role: 'system', content: system },
    { role: 'user', content: user },
  ],
});


    const txt = r.choices?.[0]?.message?.content?.trim() ?? '{}';
    let json: any = {};
    try { json = JSON.parse(txt); } catch {}
    // very light shape guard
    // very light shape guard
if (!json || !json.persona || !json.persona.name) {
  return res.status(200).json({
    persona: {
      name: 'Alex',
      age: 32,
      sex: 'female',
      occupation: 'barista',
      traits: ['neutral'],
      chiefComplaint: 'feels off with a mild cough',
      style: 'neutral, straightforward'
    },
    initialContext: 'No major PMHx documented; non-smoker; no regular meds.',
    vitals: { bp:'118/74', hr:'82 bpm', temp:'37.2 C', rr:'16', spo2:'98%', bmi:'23' },
    illnessScript: { dx:'viral URI', anchors:['sore throat','cough'], course:'1 week', redFlags:[], keepSecret:true }
  });
}
// clamp minor fields
json.persona.age = Math.max(12, Math.min(90, Number(json.persona.age ?? 32)));
if (!Array.isArray(json.persona.traits)) json.persona.traits = [];
if (!json.persona.style) json.persona.style = 'neutral, straightforward';
return res.json(json);

  } catch (e: any) {
    console.error('[/api/patient/profile] OpenAI error:', e?.status, e?.response?.data || e?.message);
    return res.status(500).json({
      persona: {
        name: 'Alex',
        age: 28,
        sex: 'male',
        occupation: 'student',
        traits: ['reserved'],
        chiefComplaint: 'headaches on and off'
      },
      initialContext: 'No red flags noted in triage. No regular meds.'
    });
  }
});


// ---------- Scalar helpers ----------
async function scalar(prompt: string): Promise<number> {
  try {
    const r = await oai.chat.completions.create({
      model: 'gpt-4o-mini',
      temperature: 0,
      messages: [
        { role: 'system', content: 'Return ONLY a number between 0 and 1; no words.' },
        { role: 'user', content: prompt },
      ],
    });
    const txt = r.choices?.[0]?.message?.content?.trim() ?? '';
    const n = Math.max(0, Math.min(1, parseFloat(txt)));
    return Number.isFinite(n) ? n : 0;
  } catch (e) {
    console.error('[scalar]', e);
    return 0;
  }
}

app.post('/api/relevance', async (req, res) => {
  const schema = z.object({ nodeLabel: z.string(), context: z.string() });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const { nodeLabel, context } = parsed.data;
  const prompt = `On a 0-1 scale, how much is the CONTEXT about the NODE?
NODE: "${nodeLabel}"
CONTEXT: """${context}"""
Return ONLY a number between 0 and 1.`;
  const n = await scalar(prompt);
  res.json({ r: n });
});

app.post('/api/direction', async (req, res) => {
  const schema = z.object({ iLabel: z.string(), jLabel: z.string(), context: z.string() });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const { iLabel, jLabel, context } = parsed.data;
  const prompt = `If NODE_i implies/causes/precedes NODE_j in this CONTEXT, rate 1; else lower.
NODE_i: "${iLabel}"
NODE_j: "${jLabel}"
CONTEXT: """${context}"""
Return ONLY a number in [0,1] for i→j.`;
  const n = await scalar(prompt);
  res.json({ d: n });
});

app.post('/api/importance', async (req, res) => {
  const schema = z.object({ context: z.string() });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const { context } = parsed.data;
  const prompt = `How decisive is this text for downstream reasoning? 0=offhand, 1=definitive.
TEXT: """${context}"""
Return ONLY a number in [0,1].`;
  const n = await scalar(prompt);
  res.json({ w: n });
});

app.post('/api/extract-findings', async (req, res) => {
  const schema = z.object({
    context: z.string(),
    catalog: z.array(z.object({ id: z.string(), label: z.string() })),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const { context, catalog } = parsed.data;
  const prompt = `Given the CATALOG of concepts, list which are PRESENT, ABSENT, or UNKNOWN in the TEXT with confidence [0,1].
TEXT: """${context}"""
CATALOG: ${catalog.map((c) => `${c.id}:${c.label}`).join(', ')}
Return JSON exactly like:
[{"nodeId":"...", "state":"present|absent|unknown", "confidence":0.0}]`;

  try {
    const r = await oai.chat.completions.create({
      model: 'gpt-4o-mini',
      temperature: 0,
      messages: [
        { role: 'system', content: 'Output STRICT JSON ONLY. No prose.' },
        { role: 'user', content: prompt },
      ],
    });
    const txt = r.choices?.[0]?.message?.content?.trim() ?? '[]';
    const json = JSON.parse(txt);
    res.json({ findings: Array.isArray(json) ? json : [] });
  } catch (e) {
    console.error('[extract-findings]', e);
    res.json({ findings: [] });
  }
});

// ---------- Readback for UI previews ----------

app.get('/api/source/:id', (req, res) => {
  const s = listSources().find((x) => x.id === req.params.id);
  if (!s) return res.status(404).json({ error: 'not_found' });
  res.json({ source: s });
});

app.get('/api/source/:id/chunks', (req, res) => {
  const limit = Math.max(1, Math.min(50, Number(req.query.limit ?? 12)));
  const all = listChunksBySource(req.params.id);
  res.json({
    count: all.length,
    preview: all.slice(0, limit).map((c) => ({ id: c.id, text: c.text.slice(0, 400) })),
  });
});
// ---------- Node summarization (strict JSON) ----------
app.post('/api/summarize-node', async (req, res) => {
  const In = z.object({
    text: z.string().min(1),          // the node's own text
    context: z.string().optional(),   // optional: graph/context text
    goal: z.string().optional(),      // optional: hint about what we want (e.g., "diagnostic interviewing")
    maxWords: z.number().int().min(12).max(120).optional(), // cap summary length
  });
  const parsed = In.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.flatten() });
  }

  const { text, context = '', goal = 'medical diagnostic interviewing', maxWords = 60 } = parsed.data;

  const sys = `
You are a clinical summarizer for an AI diagnosis trainer.
Return STRICT JSON ONLY with keys:
- summary: a ${maxWords}-word (max) plain-English summary of the NODE interpreted in CONTEXT.
- key_points: 3-5 short bullets (<=14 words each).
- next_questions: 2-4 targeted follow-ups the interviewer should ask next.
- tags: 1-5 lowercase tags like ["history","red-flags","respiratory"].

Guidance:
- Interpret the node in the context; avoid repeating long quotes.
- Prefer concrete, actionable phrasing.
- No markdown, no extra prose outside JSON.
`.trim();

  const user = `
GOAL: ${goal}

NODE:
"""${text}"""

CONTEXT:
"""${context || '(none)'}"""
`.trim();

  try {
    const r = await oai.chat.completions.create({
      model: 'gpt-4o-mini',
      temperature: 0.2,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: sys },
        { role: 'user', content: user },
      ],
    });

    const out = r.choices?.[0]?.message?.content?.trim() ?? '{}';
    let json: any = {};
    try { json = JSON.parse(out); } catch { json = {}; }

    // basic shape check
    const Out = z.object({
      summary: z.string(),
      key_points: z.array(z.string()).min(1).max(6),
      next_questions: z.array(z.string()).min(1).max(6),
      tags: z.array(z.string()).min(1).max(6),
    });
    const checked = Out.safeParse(json);
    if (!checked.success) {
      return res.status(200).json({
        summary: 'Unable to summarize this node right now.',
        key_points: [],
        next_questions: [],
        tags: ['summary-failed'],
      });
    }
    return res.json(checked.data);
  } catch (e: any) {
    const status = e?.status || e?.response?.status;
    const detail = e?.response?.data || e?.message || String(e);
    console.error('[/api/summarize-node] error:', status, detail);
    return res.status(500).json({ error: 'summarize_failed', status, detail });
  }
});

// ---------- Boot ----------
const port = Number(process.env.PORT ?? 5175);
app.listen(port, () => console.log(`AI server on http://localhost:${port}`));

// ---------- Reasoner: next best step from facts ----------
app.post('/api/reason/next-step', async (req, res) => {
  const InSchema = z.object({
    facts: z.array(z.object({
      id: z.string(),
      label: z.string(),
      conceptId: z.string().optional(),
      kind: z.enum(['Symptom','Diagnosis','RiskFactor','Test','Mechanism','Concept']).optional(),
      state: z.enum(['present','absent','unknown']).optional(),
      confidence: z.number().min(0).max(1).optional(),
      note: z.string().optional(),
    })),
    edges: z.array(z.object({
      from: z.string(),
      to: z.string(),
      weight: z.number().min(0).max(1),
    })).optional().default([]),
    goal: z.string().optional().default('select the statistically best next step towards a diagnosis'),
    // knobs (optional)
    maxWords: z.number().int().min(10).max(80).optional().default(40),
  });

  const parsed = InSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const { facts, edges, goal, maxWords } = parsed.data;

  const system = `
You are a clinical reasoning engine embedded in a flowcharting tool.
STRICT RULE: Base your judgment ~98% on PROVIDED FACTS; at most ~2% on general medical priors to resolve ties or provide filler context.
Prefer actions that most efficiently reduce diagnostic uncertainty.
Choose the single best next step (question, test, link, or provisional diagnosis consideration) that moves toward the likeliest diagnosis.
Output ONLY JSON, matching the schema provided below. Do not include extra text.
`.trim();

  // Very compact, model-friendly facts text
  const factsText = facts.map(f => {
    const tag = f.kind ? `[${f.kind}]` : '';
    const st  = f.state ? ` state:${f.state}` : '';
    const cf  = typeof f.confidence === 'number' ? ` p:${f.confidence.toFixed(2)}` : '';
    const cid = f.conceptId ? ` id:${f.conceptId}` : '';
    const note = f.note ? ` note:${f.note.replace(/\s+/g,' ').slice(0,120)}` : '';
    return `- ${f.label}${tag}${st}${cf}${cid}${note}`;
  }).join('\n');

  const edgesText = (edges ?? []).slice(0, 200).map(e => `- ${e.from} -> ${e.to} w:${e.weight.toFixed(2)}`).join('\n');

  const user = `
GOAL: ${goal}

FACTS:
${factsText || '(none)'}

LINKS (directed):
${edgesText || '(none)'}

Return JSON exactly like:
{
  "action": { "type": "question" | "test" | "diagnosis" | "link", "label": string },
  "targetNodeId": string | null,
  "confidence": number,           // 0..1
  "rationale": string             // <= ${maxWords} words, concise and focused on why this step reduces uncertainty
}
`.trim();

  try {
    const r = await oai.chat.completions.create({
      model: 'gpt-4o-mini',
      temperature: 0.2,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
    });

    const txt = r.choices?.[0]?.message?.content?.trim() || '{}';
    let j: any = {};
    try { j = JSON.parse(txt); } catch {}
    // basic shape guard
    if (!j || typeof j !== 'object' || !j.action || !j.action.type) {
      return res.status(200).json({
        action: { type: 'question', label: 'Clarify onset and key red flags' },
        targetNodeId: null,
        confidence: 0.5,
        rationale: 'Fallback: insufficient structured facts; ask onset/red flags to narrow differential.',
      });
    }
    // clamp fields safely
    j.confidence = Math.max(0, Math.min(1, Number(j.confidence ?? 0.6)));
    if (typeof j.rationale === 'string') {
      j.rationale = j.rationale.replace(/\s+/g, ' ').split(' ').slice(0, maxWords).join(' ');
    }
    return res.json(j);
  } catch (e: any) {
    console.error('[/api/reason/next-step] OpenAI error:', e?.status, e?.response?.data || e?.message);
    return res.status(500).json({ error: 'reasoner_failed' });
  }
});
