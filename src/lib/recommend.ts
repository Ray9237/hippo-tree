// src/lib/recommend.ts

// --- Minimal shapes so we don't import from App and cause cycles ---
export type NodeType = "symptom" | "question" | "response";
export type SimpleNode = { id: string; text: string; type: NodeType };
export type SimpleEdge = { id: string; from: string; to: string; weight?: number };

// What FlowChart/FlowCanvas expect:
export type Suggestion =
  | {
      id: string;
      kind: "add-node";
      label: string;
      confidence: number;
      addNode: { type: NodeType; text: string };
    }
  | {
      id: string;
      kind: "link-to";
      label: string;
      confidence: number;
      linkToId: string;
    }
  | {
      id: string;
      kind: "set-weight";
      label: string;
      confidence: number;
      weight: number;
    };

/**
 * Chat-aware suggestions (lightweight):
 * - keeps your curated symptom banks
 * - boosts items that appear in the live chat caseContext
 */
export async function getSuggestions({
  nodes,
  connections, // kept for signature compatibility
  focus,
  caseContext = "",
}: {
  nodes: SimpleNode[];
  connections: SimpleEdge[];
  focus: SimpleNode | null | undefined;
  caseContext?: string; // NEW
}): Promise<Suggestion[]> {
  if (!focus || focus.type !== "symptom") return [];

  const ctx = caseContext.toLowerCase();

  const haveSymptom = new Set(
    nodes.filter((n) => n.type === "symptom").map((n) => norm(n.text))
  );

  // Curated, concise symptom banks (expand as needed)
  const BANK: Array<{ test: RegExp; items: Array<[string, number]> }> = [
    {
      // sore throat / pharyngitis
      test: /\b(sore throat|pharyng|odynophagia|throat pain)\b/i,
      items: [
        ["Fever", 0.92],
        ["Painful swallowing", 0.9],
        ["Tonsillar exudate", 0.88],
        ["Tender anterior cervical lymph nodes", 0.86],
        ["Absence of cough", 0.84],
        ["Tonsillar swelling", 0.8],
        ["Palatal petechiae", 0.72],
        ["Recent strep exposure", 0.65],
        ["Rhinorrhea", 0.55],
      ],
    },
    {
      test: /\b(cough|coughing)\b/i,
      items: [
        ["Fever", 0.85],
        ["Sputum production", 0.78],
        ["Shortness of breath", 0.76],
        ["Chest pain", 0.7],
        ["Wheezing", 0.68],
        ["Sore throat", 0.6],
        ["Nasal congestion", 0.58],
        ["Hemoptysis", 0.42],
      ],
    },
    {
      test: /\b(fever|febrile)\b/i,
      items: [
        ["Chills / rigors", 0.78],
        ["Headache", 0.68],
        ["Myalgias", 0.66],
        ["Cough", 0.6],
        ["Sore throat", 0.6],
        ["Rash", 0.48],
      ],
    },
  ];

  const GENERIC: Array<[string, number]> = [
    ["Onset (sudden vs gradual)", 0.52],
    ["Duration of symptoms", 0.5],
    ["Severity (0–10)", 0.48],
  ];

  const bank = BANK.find((b) => b.test.test(focus.text));
  const pool = (bank?.items ?? GENERIC)
    .map(([t, c]) => ({ text: truncate(t, 60), conf: c }))
    .filter((p) => !haveSymptom.has(norm(p.text)));

  // NEW: simple keyword boosts from chat context (heavily bias output toward conversation)
  const BOOSTS: Record<string, string[]> = {
    "Fever": ["fever", "temperature", "hot", "chills", "rigors"],
    "Sputum production": ["sputum", "phlegm", "mucus"],
    "Shortness of breath": ["short of breath", "sob", "breathless", "dyspnea", "dyspnoea"],
    "Chest pain": ["chest pain", "tightness"],
    "Wheezing": ["wheeze", "wheezing"],
    "Sore throat": ["sore throat", "throat", "odynophagia"],
    "Nasal congestion": ["stuffy", "blocked nose", "congested"],
    "Hemoptysis": ["blood", "coughing blood", "hemoptysis", "haemoptysis"],
    "Tonsillar exudate": ["exudate", "white spots"],
    "Tender anterior cervical lymph nodes": ["tender nodes", "neck glands", "lymph"],
    "Painful swallowing": ["painful swallowing", "hurts to swallow", "odynophagia"],
    "Onset (sudden vs gradual)": ["onset", "since", "started", "began"],
    "Duration of symptoms": ["days", "weeks", "duration", "how long"],
    "Severity (0–10)": ["how bad", "severity", "0-10", "0–10"],
  };

  const boosted = pool
    .map((p) => {
      const kws = BOOSTS[p.text] || [];
      let bump = 0;
      for (const k of kws) {
        if (ctx.includes(k)) bump += 0.08;
      }
      return { ...p, conf: Math.min(0.98, p.conf + bump) };
    })
    // stable sort by confidence, highest first
    .sort((a, b) => b.conf - a.conf);

  const makeId = () =>
    `sug_${Math.random().toString(36).slice(2, 8)}_${Date.now().toString(36)}`;

  return boosted.slice(0, 10).map((p) => ({
    id: makeId(),
    kind: "add-node",
    label: p.text,
    confidence: p.conf,
    addNode: { type: "symptom", text: p.text }, // <- ALWAYS Symptom (kept as-is)
  }));
}

// --- utils ---
function truncate(s: string, max: number): string {
  const t = s.trim();
  return t.length <= max ? t : t.slice(0, max - 1).trimEnd() + "…";
}
function norm(s: string): string {
  return s.toLowerCase().replace(/\s+/g, " ").trim();
}
