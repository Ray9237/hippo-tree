// src/lib/review.ts
import { COVERAGE, DISCRIMINATORS, EFFICIENCY, FLOW, LAMBDA_RISK, QUALITY } from './reviewConfig';

export type Beliefs = Record<string, number>;   // P(d)
export type Severity = Record<string, number>;  // S(d)

export type TurnLog = {
  turn: number;
  questionId: string;                 // feature asked
  answer: 'yes'|'no'|'unknown'|number;
  chosenEIG: number;                  // your engine's EIG for the asked question
  bestEIG?: number;                   // best available EIG at that turn (if you compute it)
  bestQuestionId?: string;            // optional: which question had bestEIG
  timeMs?: number;

  redFlagTriggered?: string[];        // feature IDs flagged positive on this turn
  followUpsAsked?: string[];          // features/tests asked in the next L turns

  beliefsBefore: Beliefs;             // copy prior P(d) at turn start
  beliefsAfter:  Beliefs;             // posterior after applying the answer
  riskAfter:     Record<string, number>; // Risk(d) = λP + (1-λ)S, if you computed it; optional
  quality?: { leading?: boolean; compound?: boolean; vague?: boolean };
};

export type Discriminator = { featureId: string; eig: number; rationale?: string };
export type CoverageGap = { dx: string; reason: 'never_attended' | 'never_discriminated'; peakRisk: number };

export type ReviewReport = {
  summaryGrade: 'A'|'B'|'C'|'D';
  avgRegret: number;
  lowEIGRate: number;                    // % low-value questions
  leadingOrCompoundCount: number;
  coverageGaps: CoverageGap[];
  missedDiscriminators: Discriminator[];
  flowViolations: { flagId: string; missed: string[]; atTurn: number }[];
  timeline: {
    turn: number;
    topRisk: Array<{ dx: string; risk: number }>;
    asked: string;
    chosenEIG: number;
    bestEIG?: number;
  }[];
};

const EPS = 1e-9;

function normalize(m: Record<string, number>) {
  const s = Object.values(m).reduce((a, b) => a + b, 0) || EPS;
  const out: Record<string, number> = {};
  for (const k of Object.keys(m)) out[k] = Math.max(m[k], 0) / s;
  return out;
}

function riskFrom(beliefs: Beliefs, severity: Severity) {
  const out: Record<string, number> = {};
  for (const d of Object.keys({ ...beliefs, ...severity })) {
    const p = beliefs[d] ?? 0;
    const s = severity[d] ?? 0.5;
    out[d] = LAMBDA_RISK * p + (1 - LAMBDA_RISK) * s;
  }
  return out;
}

function bandFromAvgRegret(avg: number): 'A'|'B'|'C'|'D' {
  for (const g of EFFICIENCY.grades) if (avg <= g.max) return g.band as 'A'|'B'|'C'|'D';
  return 'D';
}

export function summarize(
  turns: TurnLog[],
  severity: Severity,
  diagnosisIds: string[],
  // optional: supply missed discriminators if you compute EIGs for not-asked features
  getMissedDiscriminators?: () => Discriminator[],
): ReviewReport {
  // --- Efficiency / low-value / leading|compound ---
  let regretSum = 0, regretCount = 0, lowEIGCount = 0, leadingCompound = 0;
  const timeline: ReviewReport['timeline'] = [];

  for (const t of turns) {
    if (typeof t.bestEIG === 'number') { regretSum += Math.max(0, t.bestEIG - t.chosenEIG); regretCount++; }
    if (t.chosenEIG < QUALITY.low_eig) lowEIGCount++;
    if (t.quality?.leading || t.quality?.compound) leadingCompound++;

    const risks = normalize(riskFrom(t.beliefsAfter, severity));
    const topRisk = Object.entries(risks)
      .filter(([dx]) => diagnosisIds.includes(dx))
      .sort((a,b)=>b[1]-a[1])
      .slice(0,5)
      .map(([dx, risk]) => ({ dx, risk }));

    timeline.push({
      turn: t.turn,
      topRisk,
      asked: t.questionId,
      chosenEIG: t.chosenEIG,
      bestEIG: t.bestEIG,
    });
  }

  const avgRegret = regretCount ? regretSum / regretCount : 0;
  const lowEIGRate = turns.length ? lowEIGCount / turns.length : 0;
  const summaryGrade = bandFromAvgRegret(avgRegret);

  // --- Coverage ---
  const gaps: CoverageGap[] = [];
  const S_high = COVERAGE.S_high, floor = COVERAGE.risk_floor;

  for (const dx of diagnosisIds) {
    const s = severity[dx] ?? 0.5;
    if (s < S_high) continue;

    let peak = 0, everDiscriminated = false;
    for (const t of turns) {
      const risk = riskFrom(t.beliefsAfter, severity)[dx] ?? 0;
      peak = Math.max(peak, risk);
      // crude discriminator test: if chosenEIG was non-trivial on any feature that might affect this dx,
      // approximate by EIG magnitude threshold for v0:
      if (t.chosenEIG >= DISCRIMINATORS.eig_min) everDiscriminated = true;
    }
    if (peak < floor) gaps.push({ dx, reason: 'never_attended', peakRisk: peak });
    else if (!everDiscriminated) gaps.push({ dx, reason: 'never_discriminated', peakRisk: peak });
  }

  // --- Missed discriminators (optional callback) ---
  const missedDiscriminators = getMissedDiscriminators ? getMissedDiscriminators() : [];

  // --- Flow (red-flag follow-ups) ---
  const L = FLOW.followup_window;
  const violations: ReviewReport['flowViolations'] = [];
  for (const t of turns) {
    const flags = t.redFlagTriggered ?? [];
    for (const f of flags) {
      const required = FLOW.redFlags[f] ?? [];
      if (!required.length) continue;
      const window = turns.filter(u => u.turn > t.turn && u.turn <= t.turn + L);
      const askedInWindow = new Set(window.flatMap(u => u.followUpsAsked ?? []));
      const missed = required.filter(x => !askedInWindow.has(x));
      if (missed.length) violations.push({ flagId: f, missed, atTurn: t.turn });
    }
  }

  return {
    summaryGrade,
    avgRegret,
    lowEIGRate,
    leadingOrCompoundCount: leadingCompound,
    coverageGaps: gaps,
    missedDiscriminators,
    flowViolations: violations,
    timeline,
  };
}
