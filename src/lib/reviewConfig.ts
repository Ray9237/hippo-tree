// src/lib/reviewConfig.ts

// λ for Risk(d) = λ * P(d) + (1-λ) * S(d)
export const LAMBDA_RISK = 0.7 as const;

export const COVERAGE = {
  S_high: 0.70,      // a Dx is "high severity" if S(d) >= 0.70
  risk_floor: 0.20,  // we expect risk to at least touch this at some point
} as const;

export const EFFICIENCY = {
  // average regret bands (bits)
  grades: [
    { band: 'A', max: 0.03 },
    { band: 'B', max: 0.07 },
    { band: 'C', max: 0.12 },
    { band: 'D', max: Infinity },
  ],
} as const;

export const DISCRIMINATORS = {
  topK: 5,        // look at top-5 risk Dx when suggesting missed discriminators
  eig_min: 0.05,  // only show if EIG >= 0.05 bits
} as const;

export const QUALITY = {
  low_eig: 0.02,                 // questions with EIG < 0.02 are "low-value"
  warn_on_leading_or_compound: true,
} as const;

export const FLOW = {
  followup_window: 2, // must follow-up within 2 turns after a red flag
  // Feature IDs -> list of required follow-up feature/test IDs
  redFlags: {
    // Example (fill with your real feature IDs later):
    // 'feat.neck_stiffness': ['feat.photophobia', 'test.ct_head', 'test.lumbar_puncture'],
    // 'feat.hemoptysis': ['feat.pleuritic_pain', 'test.ctpa'],
  } as Record<string, string[]>,
} as const;

// Optional defaults for common Dx severities (safe even if those IDs don’t exist)
export type Severity = Record<string, number>;
export const DEFAULT_SEVERITY: Severity = {
  'dx.common_cold': 0.10,
  'dx.strep': 0.30,
  'dx.pneumonia': 0.60,
  'dx.pe': 0.90,
  'dx.meningitis': 0.95,
};
