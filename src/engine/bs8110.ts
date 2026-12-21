/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * BS 8110-1:1997 & BS 8110-2:1985 Standard Tables & Formula Utilities
 */

import { BarDiameter, TwoWayEdgeCondition } from '../types/structural';

export const REBAR_DIAMETERS: BarDiameter[] = [8, 10, 12, 16, 20, 25, 32];
export const REBAR_SPACINGS = [100, 125, 150, 175, 200, 225, 250, 275, 300];

/**
 * Calculates cross-sectional area of a single rebar
 */
export function getBarArea(diameter: BarDiameter): number {
  return (Math.PI * diameter * diameter) / 4;
}

/**
 * Calculates provided area of slab reinforcement per meter width (mm²/m)
 */
export function getSlabAsProvided(diameter: BarDiameter, spacing: number): number {
  const singleBarArea = getBarArea(diameter);
  return Math.round((1000 / spacing) * singleBarArea);
}

/**
 * Calculates provided beam/column longitudinal steel area (mm²)
 */
export function getMemberAsProvided(count: number, diameter: BarDiameter): number {
  return Math.round(count * getBarArea(diameter));
}

/**
 * Calculates provided shear links Asv / sv (mm²/mm)
 */
export function getLinkAsvOverSv(legs: number, diameter: BarDiameter, spacing: number): number {
  const singleBarArea = getBarArea(diameter);
  return (legs * singleBarArea) / spacing;
}

/**
 * Computes design concrete shear stress vc strictly per BS 8110-1:1997 Table 3.8 / cl. 3.4.5.4
 * vc = (0.79 / gamma_m) * (100 * As / (b * d))^(1/3) * (400 / d)^(1/4) * (fcu / 25)^(1/3)
 * Limits: 100*As/(b*d) <= 3.0, fcu <= 40, (400/d)^(1/4) >= minDepthFactor (0.67 for slabs without links; 1.0 for members with minimum links)
 */
export function calculateVc(
  fcu: number,
  As: number,
  b: number,
  d: number,
  minDepthFactor: number = 1.0
): number {
  const effectiveFcu = Math.min(Math.max(fcu, 20), 40); // cl 3.4.5.4: fcu <= 40
  const gamma_m = 1.25;
  const p = Math.min(Math.max((100 * As) / (b * d), 0.15), 3.0); // 100As/bd <= 3.0
  const depthFactor = Math.max(Math.pow(400 / Math.max(d, 50), 0.25), minDepthFactor);
  const fcuFactor = Math.pow(effectiveFcu / 25, 1 / 3);

  const vc = (0.79 / gamma_m) * Math.pow(p, 1 / 3) * depthFactor * fcuFactor;
  return Number(vc.toFixed(3));
}

/**
 * Maximum permissible design shear stress per BS 8110-1:1997 cl. 3.4.5.2 / cl. 3.5.5.2
 * v_max = min(0.8 * sqrt(fcu), 5.0) N/mm²
 */
export function calculateMaxShearStress(fcu: number): number {
  return Number(Math.min(0.8 * Math.sqrt(Math.max(fcu, 0)), 5.0).toFixed(3));
}

/**
 * Computes Service Stress fs and Modification Factor MF for deflection strictly per cl. 3.4.6.3
 * fs = (2/3) * fy * (Ast_req / Ast_prov) * (1 / beta_b)
 * MF = 0.55 + (477 - fs) / [120 * (0.9 + M / (b * d^2))] <= 2.0
 */
export function calculateDeflectionMF(
  fy: number,
  AstReq: number,
  AstProv: number,
  M_kNm: number,
  b_mm: number,
  d_mm: number,
  beta_b: number = 1.0
): { fs: number; MF: number; rawMF: number; m_bd2: number } {
  const fs = (2 / 3) * fy * (AstReq / Math.max(AstProv, AstReq)) * (1 / beta_b);
  const m_bd2 = (Math.abs(M_kNm) * 1e6) / (b_mm * d_mm * d_mm);
  const rawMFVal = 0.55 + (477 - fs) / (120 * (0.9 + m_bd2));
  const MF = Math.min(Math.max(rawMFVal, 0.55), 2.0);

  return {
    fs: Number(fs.toFixed(1)),
    MF: Number(MF.toFixed(3)),
    rawMF: Number(rawMFVal.toFixed(3)),
    m_bd2: Number(m_bd2.toFixed(3)),
  };
}

/**
 * Computes minimum reinforcement percentage per Table 3.25
 */
export function getMinimumSteelRatio(fy: number): number {
  return fy <= 250 ? 0.0024 : 0.0013; // 0.24% for mild steel, 0.13% for high yield
}

/**
 * Column beta factor from BS 8110-1:1997 Table 3.22 for biaxial bending conversion (cl. 3.8.4.5).
 * Uses exact piecewise linear interpolation between Table 3.22 rows.
 */
export const TABLE_3_22_BETA: ReadonlyArray<readonly [number, number]> = [
  [0.0, 1.00],
  [0.1, 0.88],
  [0.2, 0.77],
  [0.3, 0.65],
  [0.4, 0.53],
  [0.5, 0.42],
  [0.6, 0.30],
];

export function getColumnBeta(N: number, b: number, h: number, fcu: number): number {
  const ratio = (N * 1e3) / (b * h * fcu);
  if (ratio <= 0) return 1.0;
  if (ratio >= 0.6) return 0.3;

  for (let i = 0; i < TABLE_3_22_BETA.length - 1; i++) {
    const [r1, b1] = TABLE_3_22_BETA[i];
    const [r2, b2] = TABLE_3_22_BETA[i + 1];
    if (ratio >= r1 && ratio <= r2) {
      const beta = b1 + ((ratio - r1) / (r2 - r1)) * (b2 - b1);
      return Number(beta.toFixed(4));
    }
  }
  return 0.3;
}

/**
 * Table 3.14 Bending Moment Coefficients for Two-Way Slabs (BS 8110-1:1997)
 * Columns: ly/lx = [1.0, 1.1, 1.2, 1.3, 1.4, 1.5, 1.75, 2.0]
 * null ("none") indicates no continuous edge in that direction (no hogging moment).
 */
export interface Table314Coefficients {
  negContinuousX: number[] | null;
  posMidspanX: number[];
  negContinuousY: number | null;
  posMidspanY: number;
}

export const ASPECT_RATIOS = [1.0, 1.1, 1.2, 1.3, 1.4, 1.5, 1.75, 2.0] as const;

export const TABLE_3_14: Record<TwoWayEdgeCondition, Table314Coefficients> = {
  // 1. Interior panel
  interior: {
    negContinuousX: [0.031, 0.037, 0.042, 0.046, 0.050, 0.053, 0.059, 0.063],
    posMidspanX:    [0.024, 0.028, 0.032, 0.035, 0.037, 0.040, 0.044, 0.048],
    negContinuousY: 0.032,
    posMidspanY:    0.024,
  },
  // 2. One short edge discontinuous
  one_short_discontinuous: {
    negContinuousX: [0.039, 0.044, 0.048, 0.052, 0.055, 0.058, 0.063, 0.067],
    posMidspanX:    [0.029, 0.033, 0.036, 0.039, 0.041, 0.043, 0.047, 0.050],
    negContinuousY: 0.037,
    posMidspanY:    0.028,
  },
  // 3. One long edge discontinuous
  one_long_discontinuous: {
    negContinuousX: [0.039, 0.049, 0.056, 0.062, 0.068, 0.073, 0.082, 0.089],
    posMidspanX:    [0.030, 0.036, 0.042, 0.047, 0.051, 0.055, 0.062, 0.067],
    negContinuousY: 0.037,
    posMidspanY:    0.028,
  },
  // 4. Two adjacent edges discontinuous
  two_adjacent_discontinuous: {
    negContinuousX: [0.047, 0.056, 0.063, 0.069, 0.074, 0.078, 0.087, 0.093],
    posMidspanX:    [0.036, 0.042, 0.047, 0.051, 0.055, 0.059, 0.065, 0.070],
    negContinuousY: 0.045,
    posMidspanY:    0.034,
  },
  // 5. Two short edges discontinuous
  two_short_discontinuous: {
    negContinuousX: [0.046, 0.050, 0.054, 0.057, 0.060, 0.062, 0.067, 0.070],
    posMidspanX:    [0.034, 0.038, 0.040, 0.043, 0.045, 0.047, 0.050, 0.053],
    negContinuousY: null,
    posMidspanY:    0.034,
  },
  // 6. Two long edges discontinuous
  two_long_discontinuous: {
    negContinuousX: null,
    posMidspanX:    [0.034, 0.046, 0.056, 0.065, 0.072, 0.078, 0.091, 0.100],
    negContinuousY: 0.045,
    posMidspanY:    0.034,
  },
  // 7. Three edges discontinuous (one long edge continuous)
  three_edges_discontinuous_one_long_cont: {
    negContinuousX: [0.057, 0.065, 0.071, 0.076, 0.081, 0.084, 0.092, 0.098],
    posMidspanX:    [0.043, 0.048, 0.053, 0.057, 0.060, 0.063, 0.069, 0.074],
    negContinuousY: null,
    posMidspanY:    0.044,
  },
  // 8. Three edges discontinuous (one short edge continuous)
  three_edges_discontinuous_one_short_cont: {
    negContinuousX: null,
    posMidspanX:    [0.042, 0.054, 0.063, 0.071, 0.078, 0.084, 0.096, 0.105],
    negContinuousY: 0.058,
    posMidspanY:    0.044,
  },
  // 9. Four edges discontinuous
  four_edges_discontinuous: {
    negContinuousX: null,
    posMidspanX:    [0.055, 0.065, 0.074, 0.081, 0.087, 0.092, 0.103, 0.111],
    negContinuousY: null,
    posMidspanY:    0.056,
  },
};

/**
 * Linearly interpolates a BS 8110 Table 3.14 / 3.15 row at exact unrounded ratio r = ly/lx.
 * - Matches exact column directly if r equals a column value.
 * - Linearly interpolates between nearest two columns without pre-rounding r.
 * - Does not extrapolate beyond r = 2.0 (caller must treat r > 2.0 as one-way).
 */
export function interpolateByAspectRatio(values: readonly number[] | null, r: number): number | null {
  if (!values) return null;
  if (r < 1.0 || r > 2.0) {
    throw new RangeError(`Aspect ratio r = ${r} is outside [1.0, 2.0]; do not extrapolate Table 3.14/3.15.`);
  }

  for (let i = 0; i < ASPECT_RATIOS.length; i++) {
    if (Math.abs(r - ASPECT_RATIOS[i]) < 1e-9) {
      return values[i];
    }
  }

  for (let i = 0; i < ASPECT_RATIOS.length - 1; i++) {
    const r1 = ASPECT_RATIOS[i];
    const r2 = ASPECT_RATIOS[i + 1];
    if (r > r1 && r < r2) {
      const b1 = values[i];
      const b2 = values[i + 1];
      const interpolated = b1 + ((r - r1) / (r2 - r1)) * (b2 - b1);
      return Number(interpolated.toFixed(6));
    }
  }

  return values[values.length - 1];
}

/**
 * Looks up and linearly interpolates Table 3.14 coefficients for exact aspect ratio r = ly / lx (1.0 <= r <= 2.0).
 * Returns null for neg coefficients when there is no continuous edge ("none").
 */
export function getTable314Coefficients(condition: TwoWayEdgeCondition, r: number): {
  betaSxNeg: number | null;
  betaSxPos: number;
  betaSyNeg: number | null;
  betaSyPos: number;
} {
  const table = TABLE_3_14[condition] || TABLE_3_14.interior;
  const betaSxNeg = interpolateByAspectRatio(table.negContinuousX, r);
  const betaSxPos = interpolateByAspectRatio(table.posMidspanX, r) as number;

  return {
    betaSxNeg,
    betaSxPos,
    betaSyNeg: table.negContinuousY,
    betaSyPos: table.posMidspanY,
  };
}

/**
 * Table 3.15 Shear Force Coefficients for Uniformly Loaded Rectangular Panels
 * Supported on Four Sides with Provision for Torsion at Corners (BS 8110-1:1997, p. 45)
 * Columns for bvx: ly/lx = [1.0, 1.1, 1.2, 1.3, 1.4, 1.5, 1.75, 2.0]
 * bvy is constant for all values of ly/lx.
 * null ("—") indicates that edge type does not occur for the panel condition.
 */
export interface Table315Coefficients {
  bvxContinuous: number[] | null;
  bvxDiscontinuous: number[] | null;
  bvyContinuous: number | null;
  bvyDiscontinuous: number | null;
}

export const TABLE_3_15: Record<TwoWayEdgeCondition, Table315Coefficients> = {
  // 1. Four edges continuous (Interior panel)
  interior: {
    bvxContinuous:    [0.33, 0.36, 0.39, 0.41, 0.43, 0.45, 0.48, 0.50],
    bvxDiscontinuous: null,
    bvyContinuous:    0.33,
    bvyDiscontinuous: null,
  },
  // 2. One short edge discontinuous
  one_short_discontinuous: {
    bvxContinuous:    [0.36, 0.39, 0.42, 0.44, 0.45, 0.47, 0.50, 0.52],
    bvxDiscontinuous: null,
    bvyContinuous:    0.36,
    bvyDiscontinuous: 0.24,
  },
  // 3. One long edge discontinuous
  one_long_discontinuous: {
    bvxContinuous:    [0.36, 0.40, 0.44, 0.47, 0.49, 0.51, 0.55, 0.59],
    bvxDiscontinuous: [0.24, 0.27, 0.29, 0.31, 0.32, 0.34, 0.36, 0.38],
    bvyContinuous:    0.36,
    bvyDiscontinuous: null,
  },
  // 4. Two adjacent edges discontinuous
  two_adjacent_discontinuous: {
    bvxContinuous:    [0.40, 0.44, 0.47, 0.50, 0.52, 0.54, 0.57, 0.60],
    bvxDiscontinuous: [0.26, 0.29, 0.31, 0.33, 0.34, 0.35, 0.38, 0.40],
    bvyContinuous:    0.40,
    bvyDiscontinuous: 0.26,
  },
  // 5. Two short edges discontinuous
  two_short_discontinuous: {
    bvxContinuous:    [0.40, 0.43, 0.45, 0.47, 0.48, 0.49, 0.52, 0.54],
    bvxDiscontinuous: null,
    bvyContinuous:    null,
    bvyDiscontinuous: 0.26,
  },
  // 6. Two long edges discontinuous
  two_long_discontinuous: {
    bvxContinuous:    null,
    bvxDiscontinuous: [0.26, 0.30, 0.33, 0.36, 0.38, 0.40, 0.44, 0.47],
    bvyContinuous:    0.40,
    bvyDiscontinuous: null,
  },
  // 7. Three edges discontinuous (one long edge continuous)
  three_edges_discontinuous_one_long_cont: {
    bvxContinuous:    [0.45, 0.48, 0.51, 0.53, 0.55, 0.57, 0.60, 0.63],
    bvxDiscontinuous: [0.30, 0.32, 0.34, 0.35, 0.36, 0.37, 0.39, 0.41],
    bvyContinuous:    null,
    bvyDiscontinuous: 0.29,
  },
  // 8. Three edges discontinuous (one short edge continuous)
  three_edges_discontinuous_one_short_cont: {
    bvxContinuous:    null,
    bvxDiscontinuous: [0.29, 0.33, 0.36, 0.38, 0.40, 0.42, 0.45, 0.48],
    bvyContinuous:    0.45,
    bvyDiscontinuous: 0.30,
  },
  // 9. Four edges discontinuous
  four_edges_discontinuous: {
    bvxContinuous:    null,
    bvxDiscontinuous: [0.33, 0.36, 0.39, 0.41, 0.43, 0.45, 0.48, 0.50],
    bvyContinuous:    null,
    bvyDiscontinuous: 0.33,
  },
};

/**
 * Looks up and linearly interpolates Table 3.15 shear force coefficients for exact aspect ratio r = ly / lx (1.0 <= r <= 2.0).
 * Returns null where an edge type does not exist for that panel condition.
 */
export function getTable315Coefficients(condition: TwoWayEdgeCondition, r: number): {
  bvxContinuous: number | null;
  bvxDiscontinuous: number | null;
  bvyContinuous: number | null;
  bvyDiscontinuous: number | null;
} {
  const table = TABLE_3_15[condition] || TABLE_3_15.interior;
  return {
    bvxContinuous: interpolateByAspectRatio(table.bvxContinuous, r),
    bvxDiscontinuous: interpolateByAspectRatio(table.bvxDiscontinuous, r),
    bvyContinuous: table.bvyContinuous,
    bvyDiscontinuous: table.bvyDiscontinuous,
  };
}

/**
 * Flexural design strictly per BS 8110 cl. 3.4.4.4
 */
export function designFlexure(
  M_kNm: number,
  b_mm: number,
  d_mm: number,
  fcu: number,
  fy: number
): {
  K: number;
  Kprime: number;
  isDoublyReinforced: boolean;
  la: number;
  z: number;
  AstReq: number;
  AsPrimeReq: number;
} {
  const M_Nmm = Math.abs(M_kNm) * 1e6;
  const K = M_Nmm / (b_mm * d_mm * d_mm * fcu);
  const Kprime = 0.156;

  if (K <= Kprime) {
    // Singly reinforced
    const innerSqrt = Math.max(0, 0.25 - K / 0.9);
    const rawLa = 0.5 + Math.sqrt(innerSqrt);
    const la = Math.min(rawLa, 0.95);
    const z = la * d_mm;
    const AstReq = M_Nmm / (0.95 * fy * z);

    return {
      K: Number(K.toFixed(4)),
      Kprime,
      isDoublyReinforced: false,
      la: Number(la.toFixed(4)),
      z: Number(z.toFixed(1)),
      AstReq: Math.round(AstReq),
      AsPrimeReq: 0,
    };
  } else {
    // Doubly reinforced
    const dPrime = 50; // assumed compression steel depth mm
    const z = 0.775 * d_mm;
    const AsPrimeReq = ((K - Kprime) * fcu * b_mm * d_mm * d_mm) / (0.95 * fy * (d_mm - dPrime));
    const AstReq = (Kprime * fcu * b_mm * d_mm * d_mm) / (0.95 * fy * z) + AsPrimeReq;

    return {
      K: Number(K.toFixed(4)),
      Kprime,
      isDoublyReinforced: true,
      la: 0.775,
      z: Number(z.toFixed(1)),
      AstReq: Math.round(AstReq),
      AsPrimeReq: Math.round(AsPrimeReq),
    };
  }
}
