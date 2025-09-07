// src/lib/guidelinesApi.ts
export type Guideline = {
  nodeId?: string;     // if present, this would be "link-to" an existing node
  text?: string;       // short symptom text we want to add
  relevance?: number;  // 0..1
};

export async function fetchGuidelines(
  focusedNodeId: string,
  nodes: Array<{ id: string; text: string; type: string }>,
  connections: Array<{ from: string; to: string }>,
  opts?: { signal?: AbortSignal }
): Promise<{ guidelines: Guideline[] }> {
  if (opts?.signal?.aborted) return { guidelines: [] };

  const focus = nodes.find(n => n.id === focusedNodeId);
  const focusText = (focus?.text || "").toLowerCase();

  // super simple keyword → related symptoms. expand as needed.
  const relatedByKeyword: Record<string, string[]> = {
    "sore throat": ["fever", "tonsillar exudates", "tender anterior cervical nodes", "absence of cough"],
    "cough": ["fever", "sputum production", "shortness of breath", "wheezing"],
    "fever": ["chills/rigors", "night sweats", "myalgias", "headache"],
  };

  // pick the first matching keyword bucket
  const bucket =
    Object.entries(relatedByKeyword).find(([k]) => focusText.includes(k))?.[1] ??
    guessFromText(focusText);

  // filter out any already-present nodes with identical text (case-insensitive)
  const existing = new Set(nodes.map(n => n.text.trim().toLowerCase()));
  const guidelines: Guideline[] = bucket
    .filter(s => !existing.has(s.toLowerCase()))
    .slice(0, 5)
    .map((s, i) => ({ text: s, relevance: 0.65 - i * 0.05 }));

  await sleep(80, opts?.signal).catch(() => {});
  return { guidelines };
}

function guessFromText(s: string): string[] {
  // fallback: return generic differentials / associated symptoms
  if (!s) return ["fever", "fatigue", "headache", "nausea"];
  return ["fever", "fatigue", "headache", "lymphadenopathy"].slice(0, 4);
}

function sleep(ms: number, signal?: AbortSignal) {
  return new Promise<void>((res, rej) => {
    const id = setTimeout(res, ms);
    if (signal) {
      const onAbort = () => { clearTimeout(id); rej(new DOMException("Aborted","AbortError")); };
      if (signal.aborted) return onAbort();
      signal.addEventListener("abort", onAbort, { once: true });
    }
  });
}
