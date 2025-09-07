import { Router } from 'express';
import OpenAI from 'openai';
import { z } from 'zod';
import {
  listAllChunks,
  listChunksBySource,
  upsertChunks,
  listSources
} from './store.js';


const router = Router();
const oai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY! });

router.post('/relate', async (req, res) => {
  const schema = z.object({ iLabel: z.string(), jLabel: z.string(), context: z.string() });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  const { iLabel, jLabel, context } = parsed.data;

  const sys = 'Output JSON only: {"rel": "...", "score": 0..1}. rel ∈ ["supports","rules_out","suggests_test","tests_for","causes","leads_to","co_occurs"]';
  const usr = `Label the relation between "${iLabel}" → "${jLabel}" given CONTEXT:\n"""${context}"""`;

  try {
    const r = await oai.chat.completions.create({
      model: 'gpt-4o-mini', temperature: 0,
      response_format: { type: 'json_object' },
      messages: [{ role:'system', content: sys }, { role:'user', content: usr }]
    });
    const out = JSON.parse(r.choices[0].message?.content ?? '{}') as { rel?: string; score?: number };
    const rel = out.rel || 'supports';
    const score = Math.max(0, Math.min(1, out.score ?? 0.6));

    // Update (or create) an edge with Beta posterior
    const id = `e:${iLabel}->${jLabel}:${rel}`;

    res.json({ rel, score, id });
  } catch (e) {
    console.error('[relate]', e);
    res.status(500).json({ error: 'relate_failed' });
  }
});

router.post('/extract-findings', async (req, res) => {
  const schema = z.object({
    context: z.string(),
    catalog: z.array(z.object({ id: z.string(), label: z.string() })),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const sys = 'Output STRICT JSON array of {"nodeId":"...","state":"present|absent|unknown","confidence":0..1}';
  const usr = `TEXT:\n"""${parsed.data.context}"""\nCATALOG:\n${parsed.data.catalog.map(c=>`${c.id}:${c.label}`).join(', ')}`;

  try {
    const r = await oai.chat.completions.create({
      model: 'gpt-4o-mini', temperature: 0,
      response_format: { type: 'json_object' },
      messages: [{ role:'system', content: sys }, { role:'user', content: usr }]
    });
    const json = JSON.parse(r.choices[0].message?.content ?? '[]');
    res.json({ findings: Array.isArray(json) ? json : [] });
  } catch (e) {
    console.error('[extract-findings]', e);
    res.json({ findings: [] });
  }
});

export default router;
