const BASE = import.meta.env.VITE_API_BASE ?? "http://localhost:5175";

export interface SummarizeIn {
  text: string;
  context?: string;
  goal?: string;
  maxWords?: number;
}

export interface SummarizeOut {
  summary: string;
}

export async function summarizeNode(input: SummarizeIn): Promise<SummarizeOut> {
  const r = await fetch(`${BASE}/api/summarize-node`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  if (!r.ok) throw new Error(`summarizeNode failed: ${r.status}`);
  return r.json();
}
