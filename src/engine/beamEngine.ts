/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * BS 8110-1:1997 & BS 8110-2:1985 Continuous Beams Analysis & Design Engine (Up to 15 Spans)
 *
 * Implements:
 * 1. Multi-span Hardy Cross Moment Distribution with simply supported exterior ends.
 * 2. Critical Envelope analysis across the six standard BS 8110 load pattern combinations:
 *    - Pattern 1: Max all through (1.4Gk + 1.6Qk)
 *    - Pattern 2: Max-min-max-min...
 *    - Pattern 3: Min-max-min-max...
 *    - Pattern 4: Max-max-min-min...
 *    - Pattern 5: Min-min-max-max...
 *    - Pattern 6: Min-max-max-min...
 * 3. Transparent 3-column Calculation Sheet generation following the BS 8110 standard:
 *    - Initial sizing and effective depth
 *    - Loadings breakdown (beam self weight, wall load, plaster, slab yield-line transfers)
 *    - Load combinations table for all 6 permutations
 *    - Moment Distribution tables (K, DF, FEM, balancing iterations)
 *    - Shear and Bending Moment envelope derivation
 *    - Flexural design for spans (bf, d, K, z, Ast, chosen rebar)
 *    - Deflection checks (fs, M.F., allowable vs actual)
 *    - Shear checks (v, vc, criteria, Asv/Sv, chosen links)
 *    - Support top reinforcement design (Mmax, K, z, Ast, chosen rebar)
 */

import {
  BarDiameter,
  BeamInput,
  BeamSectionType,
  BeamSpan,
  CalcLine,
  MaterialProperties,
  SheetCalculationResult,
} from '../types/structural';
import {
  calculateDeflectionMF,
  calculateVc,
  designFlexure,
  getBarArea,
  getLinkAsvOverSv,
  getMemberAsProvided,
  getMinimumSteelRatio,
} from './bs8110';
import { applyVerdictGating } from '../utils/sheetIntegrity';

export interface HardyCrossCycleRow {
  label: string;
  values: number[]; // 2 values per span: [left_end, right_end]
}

export interface HardyCrossCaseResult {
  patternId: string;
  patternName: string;
  spanLoads: number[]; // w per span (kN/m)
  K_vals: number[];
  DF: number[];
  FEM: number[];
  rows: HardyCrossCycleRow[];
  finalMoments: number[]; // 2 values per span
  supportMoments: number[]; // Support 0, 1, ..., N (kNm)
  spanShears: { leftShear: number; rightShear: number }[];
  reactions: number[]; // Support reactions (kN)
  spanSaggingMoments: number[]; // governing positive sagging design moment per span (>= 0, kNm)
  spanMidMoments: number[]; // signed extremum/midspan moment per span for BMD plotting (+ = sagging, - = hogging, kNm)
  zeroShearPositions: number[]; // x0 from left support of span (m)
}

export interface BeamLoadCaseDescriptor {
  id: string;
  name: string;
  loads: number[];
  spanModes: Array<'max' | 'min'>;
}

export interface BeamEnvelopeResult {
  cases: HardyCrossCaseResult[];
  envelopeCases?: HardyCrossCaseResult[];
  totalAvailableCases?: number;
  governingEnvelope: {
    maxSpanSaggingMoments: number[]; // per span (>= 0)
    maxSupportHoggingMoments: number[]; // per support 0..N (>= 0)
    maxSpanShearLeft: number[]; // per span (max magnitude)
    maxSpanShearRight: number[]; // per span (max magnitude)
    maxSpanShearGov: number[]; // per span (max magnitude)
    maxSupportReactions: number[]; // per support 0..N
  };
}

/**
 * Calculates effective flange width bf (mm) per BS 8110-1:1997 cl. 3.4.1.5
 * - L-Beam (edge/spandrel): bf = bw + 0.1 * lz = bw + 0.1 * (0.7 * L)
 * - T-Beam (internal): bf = bw + 0.2 * lz = bw + 0.2 * (0.7 * L)
 * - Rectangular: bf = bw
 */
export function calculateEffectiveFlangeWidth(
  sectionType: BeamSectionType | undefined,
  bw: number,
  length: number
): number {
  const sec = sectionType || 'l-beam';
  if (sec === 't-beam') {
    return Number((bw + 0.2 * 0.7 * length).toFixed(1));
  }
  if (sec === 'l-beam') {
    return Number((bw + 0.1 * 0.7 * length).toFixed(1));
  }
  return bw;
}

/**
 * Calculates BS 8110-1:1997 Table 3.9 Basic span/effective depth ratio for rectangular or flanged beams.
 * - Rectangular (bw/bf = 1.0): 26 (continuous), 20 (simply supported)
 * - Flanged (bw/bf <= 0.3): 20.8 (continuous), 16.0 (simply supported) = 0.8 * rect
 * - Intermediate (0.3 < bw/bf < 1.0): linear interpolation between 0.8 * rect and 1.0 * rect
 */
export function getBeamBasicSpanDepthRatio(
  sectionType: BeamSectionType | undefined,
  bw: number,
  bf: number,
  isContinuous: boolean = true
): number {
  const rectBasic = isContinuous ? 26 : 20;
  const sec = sectionType || 'l-beam';
  if (sec === 'rectangular' || bf <= bw || bf <= 0) {
    return rectBasic;
  }
  const webRatio = bw / bf;
  if (webRatio <= 0.3) {
    return Number((0.8 * rectBasic).toFixed(2));
  }
  if (webRatio >= 1.0) {
    return rectBasic;
  }
  const factor = 0.8 + 0.2 * ((webRatio - 0.3) / 0.7);
  return Number((rectBasic * factor).toFixed(2));
}

export interface SingleSideSlabTransfer {
  transferType: string;
  gks: number;
  qk: number;
  lxM: number;
  lyM: number;
  wG: number;
  wQ: number;
  kAspect?: number;
}

export function calculateSingleSideSlabTransfer(
  transferType: string | undefined,
  slabLx: number | undefined,
  slabLy: number | undefined,
  slabGk: number | undefined,
  slabQk: number | undefined,
  uniformSlabGk: number | undefined,
  uniformSlabQk: number | undefined
): SingleSideSlabTransfer {
  const tType = transferType || 'none';
  const wG = slabGk !== undefined ? slabGk : 6.0;
  const wQ = slabQk !== undefined ? slabQk : 1.5;

  if (tType === 'uniform') {
    const gks = Number((uniformSlabGk || 0).toFixed(2));
    const qk = Number((uniformSlabQk || 0).toFixed(2));
    return { transferType: tType, gks, qk, lxM: 0, lyM: 0, wG: gks, wQ: qk };
  }

  if (tType === 'trapezoidal') {
    const lxM = slabLx ? (slabLx > 50 ? slabLx / 1000 : slabLx) : 3.93;
    const lyM = slabLy ? (slabLy > 50 ? slabLy / 1000 : slabLy) : 5.11;
    const k = Math.max(1.0, lyM / lxM);
    const kAspect = Number(k.toFixed(2));
    const factor = 1 - 1 / (3 * k * k);
    const gks = Number((wG * lxM * 0.5 * factor).toFixed(2));
    const qk = Number((wQ * lxM * 0.5 * factor).toFixed(2));
    return { transferType: tType, gks, qk, lxM, lyM, wG, wQ, kAspect };
  }

  if (tType === 'triangular') {
    const lxM = slabLx ? (slabLx > 50 ? slabLx / 1000 : slabLx) : 2.99;
    const gks = Number(((wG * lxM) / 3).toFixed(2));
    const qk = Number(((wQ * lxM) / 3).toFixed(2));
    return { transferType: tType, gks, qk, lxM, lyM: 0, wG, wQ };
  }

  return { transferType: 'none', gks: 0, qk: 0, lxM: 0, lyM: 0, wG: 0, wQ: 0 };
}

/**
 * Computes exact loading breakdown for a single span according to BS 8110
 * (T-beams account for slab loads from both Side 1 and Side 2)
 */
export function calculateSpanLoads(span: BeamSpan): {
  selfWeight: number;
  wallLoad: number;
  plasterLoad: number;
  beamDeadGkb: number;
  slabGks: number;
  slabQk: number;
  side1: SingleSideSlabTransfer;
  side2: SingleSideSlabTransfer;
  isTwoSided: boolean;
  isSide2Mirrored: boolean;
  totalGk: number;
  totalQk: number;
  maxLoadW: number;
  minLoadW: number;
  kAspect?: number;
  flangeBf: number;
} {
  const bw = span.width / 1000; // m
  const h = span.depth / 1000; // m
  const hf = (span.slabThickness || 150) / 1000; // m
  const spanSec = span.sectionType || 'l-beam';
  const isRect = spanSec === 'rectangular';

  // 1. Beam self-weight (24 kN/m³)
  const hw = isRect ? h : Math.max(0, h - hf);
  const selfWeight = Number((hw * bw * 24).toFixed(2));

  // 2. Wall load
  const wallH = span.wallHeight !== undefined ? span.wallHeight : 3.0;
  const wallT = (span.wallThickness !== undefined ? span.wallThickness : 225) / 1000;
  const wallRho = span.wallDensity !== undefined ? span.wallDensity : 20;
  const wallLoad = Number((wallH * wallT * wallRho).toFixed(2));

  // 3. Plaster load (12.5 mm plaster at 20 kN/m³)
  const includePlaster = span.includePlaster !== false;
  let beamPlaster = 0;
  let wallPlaster = 0;
  if (includePlaster) {
    beamPlaster = 2 * (0.0125 * 20 * hw);
    wallPlaster = 2 * (0.0125 * 20 * wallH);
  }
  const plasterLoad = Number((beamPlaster + wallPlaster).toFixed(2));

  // Total beam dead load
  const beamDeadGkb = span.manualBeamDeadGkb !== undefined
    ? span.manualBeamDeadGkb
    : Number((selfWeight + wallLoad + plasterLoad).toFixed(2));

  // 4. Slab load transferred to beam (Side 1 always, plus Side 2 for T-Beams)
  const side1 = calculateSingleSideSlabTransfer(
    span.slabTransferType,
    span.slabLx,
    span.slabLy,
    span.slabGk,
    span.slabQk,
    span.uniformSlabGk,
    span.uniformSlabQk
  );

  const isTwoSided = spanSec === 't-beam';
  const isSide2Mirrored = span.slab2SameAsSide1 === true;

  const side2: SingleSideSlabTransfer = isTwoSided
    ? isSide2Mirrored
      ? { ...side1 }
      : calculateSingleSideSlabTransfer(
          span.slab2TransferType,
          span.slab2Lx,
          span.slab2Ly,
          span.slab2Gk,
          span.slab2Qk,
          span.uniformSlab2Gk,
          span.uniformSlab2Qk
        )
    : { transferType: 'none', gks: 0, qk: 0, lxM: 0, lyM: 0, wG: 0, wQ: 0 };

  const slabGks = Number((side1.gks + side2.gks).toFixed(2));
  const slabQk = Number((side1.qk + side2.qk).toFixed(2));

  // Total characteristic loads
  const totalGk = Number((beamDeadGkb + slabGks).toFixed(2));
  const totalQk = Number(slabQk.toFixed(2));
  const maxLoadW = Number((1.4 * totalGk + 1.6 * totalQk).toFixed(2));
  const minLoadW = Number((1.0 * totalGk).toFixed(2));

  // Effective flange width (bf) in mm per BS 8110-1:1997 cl. 3.4.1.5
  const flangeBf = calculateEffectiveFlangeWidth(spanSec, span.width, span.length);

  return {
    selfWeight,
    wallLoad,
    plasterLoad,
    beamDeadGkb,
    slabGks,
    slabQk,
    side1,
    side2,
    isTwoSided,
    isSide2Mirrored,
    totalGk,
    totalQk,
    maxLoadW,
    minLoadW,
    kAspect: side1.kAspect,
    flangeBf,
  };
}

/**
 * Executes Hardy Cross Moment Distribution for a single load case across up to 15 spans
 */
export function solveHardyCrossCase(
  spans: BeamSpan[],
  patternLoads: number[],
  patternId: string,
  patternName: string
): HardyCrossCaseResult {
  const numSpans = spans.length;
  const numMembers = numSpans * 2; // Member indices: Span 0: (0, 1), Span 1: (2, 3), ...

  // 1. Stiffness K = I/L (relative stiffness accounting for per-span section dimensions)
  // End A (Joint 0) pinned: K1 = 0.75 * I_rel / L1
  // End E (Joint N) pinned: KN = 0.75 * I_rel / LN
  // Interior spans: Ki = 1.0 * I_rel / Li
  const baseI = Math.max(1, (spans[0]?.width || 225) * Math.pow(spans[0]?.depth || 450, 3));
  const K_raw = spans.map((span, i) => {
    const L = span.length / 1000;
    if (numSpans === 1 || L <= 0) return 0;
    const relI = ((span.width || 225) * Math.pow(span.depth || 450, 3)) / baseI;
    const endFactor = i === 0 || i === numSpans - 1 ? 0.75 : 1.0;
    return (endFactor * relI) / L;
  });
  const K_vals = K_raw.map((k) => Number(k.toFixed(4)));

  // 2. Distribution Factors (DF)
  const DF_raw: number[] = new Array(numMembers).fill(0);
  if (numSpans > 1) {
    // Exterior pinned supports: DF = 0 because far-end pinned FEM formula wL²/8 is used directly
    DF_raw[0] = 0;
    DF_raw[numMembers - 1] = 0;

    // Interior joints: Joint j (1 to numSpans-1)
    for (let j = 0; j < numSpans - 1; j++) {
      const leftMember = j * 2 + 1; // Right end of span j
      const rightMember = (j + 1) * 2; // Left end of span j+1
      const totalK = K_raw[j] + K_raw[j + 1];
      DF_raw[leftMember] = totalK > 0 ? K_raw[j] / totalK : 0.5;
      DF_raw[rightMember] = 1.0 - DF_raw[leftMember];
    }
  }
  const DF = DF_raw.map((d) => Number(d.toFixed(3)));

  // 3. Fixed End Moments (FEM) in kNm
  // Sign convention: clockwise is positive (+), counter-clockwise is negative (-)
  const FEM_raw: number[] = new Array(numMembers).fill(0);
  for (let i = 0; i < numSpans; i++) {
    const L = spans[i].length / 1000;
    const w = patternLoads[i];

    if (numSpans === 1) {
      FEM_raw[0] = 0;
      FEM_raw[1] = 0;
    } else if (i === 0) {
      // Pinned exterior left: M^F_AB = 0, M^F_BA = +wL²/8
      FEM_raw[0] = 0;
      FEM_raw[1] = (w * L * L) / 8;
    } else if (i === numSpans - 1) {
      // Pinned exterior right: M^F_DE = -wL²/8, M^F_ED = 0
      FEM_raw[i * 2] = -(w * L * L) / 8;
      FEM_raw[i * 2 + 1] = 0;
    } else {
      // Continuous interior span: -wL²/12 and +wL²/12
      const femMag = (w * L * L) / 12;
      FEM_raw[i * 2] = -femMag;
      FEM_raw[i * 2 + 1] = +femMag;
    }
  }
  const FEM = FEM_raw.map((m) => Number(m.toFixed(2)));

  // 4. Balancing & Carry-Over Iterations (exact floating-point; converges to < 0.005 kNm without trailing zero rows)
  const cleanZero = (v: number): number => {
    const r = Number(v.toFixed(2));
    return Math.abs(r) < 0.005 ? 0 : r;
  };
  const rows: HardyCrossCycleRow[] = [];
  const currentMoments = [...FEM_raw];

  if (numSpans > 1) {
    for (let cycle = 1; cycle <= 40; cycle++) {
      // A. Balance all interior joints
      const balanceVals: number[] = new Array(numMembers).fill(0);
      let maxBal = 0;
      for (let j = 0; j < numSpans - 1; j++) {
        const leftMember = j * 2 + 1;
        const rightMember = (j + 1) * 2;
        const unbalanced = currentMoments[leftMember] + currentMoments[rightMember];
        balanceVals[leftMember] = -unbalanced * DF_raw[leftMember];
        balanceVals[rightMember] = -unbalanced * DF_raw[rightMember];
        maxBal = Math.max(maxBal, Math.abs(balanceVals[leftMember]), Math.abs(balanceVals[rightMember]));
      }

      if (maxBal < 0.005 && cycle > 1) {
        break;
      }

      const cleanedBal = balanceVals.map(cleanZero);
      if (cleanedBal.some((v) => v !== 0)) {
        rows.push({
          label: `Bal ${cycle}`,
          values: cleanedBal,
        });
      }

      for (let m = 0; m < numMembers; m++) {
        currentMoments[m] += balanceVals[m];
      }

      // B. Carry-Over (Factor = 0.5 between interior spans, 0 to/from pinned exterior ends using 0.75K)
      const carryOverVals: number[] = new Array(numMembers).fill(0);
      let maxCO = 0;
      for (let i = 0; i < numSpans; i++) {
        const leftMember = i * 2;
        const rightMember = i * 2 + 1;

        if (i > 0) {
          carryOverVals[leftMember] = balanceVals[rightMember] * 0.5;
          maxCO = Math.max(maxCO, Math.abs(carryOverVals[leftMember]));
        }
        if (i < numSpans - 1) {
          carryOverVals[rightMember] = balanceVals[leftMember] * 0.5;
          maxCO = Math.max(maxCO, Math.abs(carryOverVals[rightMember]));
        }
      }

      // If no carry-over occurs (e.g., 2-span beam after 1st balance), equilibrium is already exact
      if (maxCO < 0.005) {
        break;
      }

      const cleanedCO = carryOverVals.map(cleanZero);
      if (cleanedCO.some((v) => v !== 0)) {
        rows.push({
          label: `C.O. ${cycle}`,
          values: cleanedCO,
        });
      }

      for (let m = 0; m < numMembers; m++) {
        currentMoments[m] += carryOverVals[m];
      }

      // Check residual joint imbalance after carry-over
      let maxUnbal = 0;
      for (let j = 0; j < numSpans - 1; j++) {
        const u = Math.abs(currentMoments[j * 2 + 1] + currentMoments[(j + 1) * 2]);
        if (u > maxUnbal) maxUnbal = u;
      }
      if (maxUnbal < 0.005) {
        break;
      }
    }

    // Final balance only if residual imbalance remains after last carry-over
    let residualUnbal = 0;
    for (let j = 0; j < numSpans - 1; j++) {
      const u = Math.abs(currentMoments[j * 2 + 1] + currentMoments[(j + 1) * 2]);
      if (u > residualUnbal) residualUnbal = u;
    }
    if (residualUnbal >= 0.005) {
      const finalBal: number[] = new Array(numMembers).fill(0);
      for (let j = 0; j < numSpans - 1; j++) {
        const leftMember = j * 2 + 1;
        const rightMember = (j + 1) * 2;
        const unbalanced = currentMoments[leftMember] + currentMoments[rightMember];
        finalBal[leftMember] = -unbalanced * DF_raw[leftMember];
        finalBal[rightMember] = -unbalanced * DF_raw[rightMember];
      }
      const cleanedFinalBal = finalBal.map(cleanZero);
      if (cleanedFinalBal.some((v) => v !== 0)) {
        rows.push({
          label: `Final Bal`,
          values: cleanedFinalBal,
        });
      }
      for (let m = 0; m < numMembers; m++) {
        currentMoments[m] += finalBal[m];
      }
    }
  }
  const finalMoments = currentMoments.map(cleanZero);

  // 5. Support Moments (0, 1, ..., N): positive = hogging, negative = sagging
  // Under clockwise-positive convention, at interior support j:
  //   left span right-end moment (>0 is hogging) = currentMoments[(j - 1) * 2 + 1]
  //   right span left-end moment (<0 is hogging) = -currentMoments[j * 2]
  const supportMoments: number[] = new Array(numSpans + 1).fill(0);
  supportMoments[0] = 0; // Pinned
  supportMoments[numSpans] = 0; // Pinned
  for (let j = 1; j < numSpans; j++) {
    const leftHog = currentMoments[(j - 1) * 2 + 1];
    const rightHog = -currentMoments[j * 2];
    supportMoments[j] = Number(((leftHog + rightHog) / 2).toFixed(2));
  }

  // 6. Span Shear Forces & Maximum Bending Moments
  const spanShears: { leftShear: number; rightShear: number }[] = [];
  const spanSaggingMoments: number[] = [];
  const spanMidMoments: number[] = [];
  const zeroShearPositions: number[] = [];

  for (let i = 0; i < numSpans; i++) {
    const L = spans[i].length / 1000;
    const w = patternLoads[i];
    const mLeft = supportMoments[i]; // + = hogging, - = sagging
    const mRight = supportMoments[i + 1]; // + = hogging, - = sagging

    // V_left = (wL)/2 + (M_left - M_right)/L
    const vLeftRaw = (w * L) / 2 + (mLeft - mRight) / L;
    const vRightRaw = w * L - vLeftRaw;
    const vLeft = Number(vLeftRaw.toFixed(2));
    const vRight = Number(vRightRaw.toFixed(2));
    spanShears.push({ leftShear: vLeft, rightShear: vRight });

    if (w > 1e-6) {
      const x0 = vLeftRaw / w;
      zeroShearPositions.push(Number(Math.min(Math.max(x0, 0), L).toFixed(3)));

      const mAtZeroShear = (vLeftRaw * vLeftRaw) / (2 * w) - mLeft;
      const mMidspan = (w * L * L) / 8 - (mLeft + mRight) / 2;

      if (x0 > 0 && x0 < L) {
        spanMidMoments.push(Number(mAtZeroShear.toFixed(2)));
        spanSaggingMoments.push(Number(Math.max(0, mAtZeroShear, -mLeft, -mRight).toFixed(2)));
      } else {
        spanMidMoments.push(Number(mMidspan.toFixed(2)));
        spanSaggingMoments.push(Number(Math.max(0, -mLeft, -mRight).toFixed(2)));
      }
    } else {
      zeroShearPositions.push(Number((L / 2).toFixed(3)));
      const mMidspan = -(mLeft + mRight) / 2;
      spanMidMoments.push(Number(mMidspan.toFixed(2)));
      spanSaggingMoments.push(Number(Math.max(0, -mLeft, -mRight).toFixed(2)));
    }
  }

  // 7. Reactions at Supports
  const reactions: number[] = new Array(numSpans + 1).fill(0);
  reactions[0] = spanShears[0].leftShear;
  for (let j = 1; j < numSpans; j++) {
    reactions[j] = Number((spanShears[j - 1].rightShear + spanShears[j].leftShear).toFixed(2));
  }
  reactions[numSpans] = spanShears[numSpans - 1].rightShear;

  return {
    patternId,
    patternName,
    spanLoads: patternLoads,
    K_vals,
    DF,
    FEM,
    rows,
    finalMoments,
    supportMoments,
    spanShears,
    reactions,
    spanSaggingMoments,
    spanMidMoments,
    zeroShearPositions,
  };
}

/**
 * Returns the deduplicated list of BS 8110-1:1997 Cl. 3.2.1.2.2 load pattern cases for the given spans.
 */
export function getAvailableBeamLoadCases(spans: BeamSpan[]): BeamLoadCaseDescriptor[] {
  const spanLoadParams = spans.map(calculateSpanLoads);
  const maxLoads = spanLoadParams.map((p) => p.maxLoadW);
  const minLoads = spanLoadParams.map((p) => p.minLoadW);
  const numSpans = spans.length;

  const available: BeamLoadCaseDescriptor[] = [];
  const seenLoadKeys = new Set<string>();
  const addDescriptor = (
    loads: number[],
    spanModes: Array<'max' | 'min'>,
    id: string,
    name: string
  ) => {
    const key = loads.map((w) => w.toFixed(2)).join(',');
    if (seenLoadKeys.has(key)) return;
    seenLoadKeys.add(key);
    available.push({ id, name, loads, spanModes });
  };

  // Case 1: All spans fully loaded (1.4Gk + 1.6Qk)
  addDescriptor(
    [...maxLoads],
    spans.map(() => 'max'),
    'case-1',
    'Case 1: All Spans Max (1.4G + 1.6Q)'
  );

  if (numSpans >= 2) {
    // Case 2 & 3: Alternate spans loaded (critical midspan sagging envelopes)
    const oddModes: Array<'max' | 'min'> = spans.map((_, i) => (i % 2 === 0 ? 'max' : 'min'));
    const evenModes: Array<'max' | 'min'> = spans.map((_, i) => (i % 2 === 0 ? 'min' : 'max'));
    addDescriptor(
      oddModes.map((m, i) => (m === 'max' ? maxLoads[i] : minLoads[i])),
      oddModes,
      'case-2',
      'Case 2: Alternate Spans (Max-Min-Max...)'
    );
    addDescriptor(
      evenModes.map((m, i) => (m === 'max' ? maxLoads[i] : minLoads[i])),
      evenModes,
      'case-3',
      'Case 3: Alternate Spans (Min-Max-Min...)'
    );

    // Critical adjacent-spans-loaded pattern for every interior support (j = 1 .. numSpans - 1)
    let caseCounter = available.length + 1;
    for (let j = 1; j < numSpans; j++) {
      const suppModes: Array<'max' | 'min'> = spans.map((_, i) => {
        if (i === j - 1 || i === j) return 'max';
        const dist = i < j - 1 ? (j - 1) - i : i - j;
        return dist % 2 === 1 ? 'min' : 'max';
      });
      const suppLabel = String.fromCharCode(65 + j);
      const prevLen = available.length;
      addDescriptor(
        suppModes.map((m, i) => (m === 'max' ? maxLoads[i] : minLoads[i])),
        suppModes,
        `case-supp-${j}`,
        `Case ${caseCounter}: Support ${suppLabel} Adjacent Spans Max`
      );
      if (available.length > prevLen) caseCounter++;
    }
  }

  return available;
}

/**
 * Runs the BS 8110 critical envelope analysis over the user-selected load cases (or all cases if unspecified)
 */
export function runContinuousBeamAnalysis(
  spans: BeamSpan[],
  selectedLoadCaseIds?: string[]
): BeamEnvelopeResult {
  const numSpans = spans.length;
  const availableCases = getAvailableBeamLoadCases(spans);

  // Filter to user-selected cases (always guarantees at least 1 active case)
  const selectedSet =
    Array.isArray(selectedLoadCaseIds) && selectedLoadCaseIds.length > 0
      ? new Set(selectedLoadCaseIds)
      : null;
  const activeDescriptors = selectedSet
    ? availableCases.filter((c) => selectedSet.has(c.id))
    : availableCases;
  const finalDescriptors = activeDescriptors.length > 0 ? activeDescriptors : availableCases;

  const allCases: HardyCrossCaseResult[] = finalDescriptors.map((desc) =>
    solveHardyCrossCase(spans, desc.loads, desc.id, desc.name)
  );

  const displayedCases = allCases;

  // Derive Critical Envelopes strictly from the active selected cases
  const maxSpanSaggingMoments: number[] = [];
  const maxSpanShearLeft: number[] = [];
  const maxSpanShearRight: number[] = [];
  const maxSpanShearGov: number[] = [];

  for (let i = 0; i < numSpans; i++) {
    const sagGov = Math.max(0, ...allCases.map((c) => c.spanSaggingMoments[i] || 0));
    const vLeftGov = Math.max(...allCases.map((c) => Math.abs(c.spanShears[i]?.leftShear || 0)));
    const vRightGov = Math.max(...allCases.map((c) => Math.abs(c.spanShears[i]?.rightShear || 0)));
    maxSpanSaggingMoments.push(Number(sagGov.toFixed(2)));
    maxSpanShearLeft.push(Number(vLeftGov.toFixed(2)));
    maxSpanShearRight.push(Number(vRightGov.toFixed(2)));
    maxSpanShearGov.push(Number(Math.max(vLeftGov, vRightGov).toFixed(2)));
  }

  const maxSupportHoggingMoments: number[] = [];
  const maxSupportReactions: number[] = [];
  for (let j = 0; j <= numSpans; j++) {
    const hogGov = Math.max(0, ...allCases.map((c) => c.supportMoments[j] || 0));
    const rGov = Math.max(...allCases.map((c) => Math.abs(c.reactions[j] || 0)));
    maxSupportHoggingMoments.push(Number(hogGov.toFixed(2)));
    maxSupportReactions.push(Number(rGov.toFixed(2)));
  }

  return {
    cases: displayedCases,
    envelopeCases: allCases,
    totalAvailableCases: availableCases.length,
    governingEnvelope: {
      maxSpanSaggingMoments,
      maxSupportHoggingMoments,
      maxSpanShearLeft,
      maxSpanShearRight,
      maxSpanShearGov,
      maxSupportReactions,
    },
  };
}

/**
 * Main BS 8110 Beam Design Runner
 * Produces full 3-column calculation sheet line items matching the reference PDF standard
 */
export function runBeamDesign(input: BeamInput, materials: MaterialProperties): SheetCalculationResult {
  const { spans, selectedSpanIndex = 0, supportReinforcements, selectedLoadCaseIds } = input;
  const { fcu, fy, fyv, cover } = materials;
  const numSpans = spans.length;
  const lines: CalcLine[] = [];

  // Run Hardy Cross Analysis across selected BS 8110 load cases
  const envelope = runContinuousBeamAnalysis(spans, selectedLoadCaseIds);
  const gov = envelope.governingEnvelope;
  const case1 = envelope.cases[0]; // Max all through
  const case2 = envelope.cases[1]; // Max-min-max-min...

  const selectedSpan = spans[selectedSpanIndex] || spans[0];
  const selectedSpanLetter = String.fromCharCode(65 + selectedSpanIndex);
  const nextSpanLetter = String.fromCharCode(66 + selectedSpanIndex);
  const spanIdLabel = `Span ${selectedSpanLetter}${nextSpanLetter}`;

  // Sizing of selected span
  const bw = selectedSpan.width;
  const h = selectedSpan.depth;
  const L = selectedSpan.length;
  const hf = selectedSpan.slabThickness || 150;
  const spanSec = selectedSpan.sectionType || input.sectionType || 'l-beam';
  const isRect = spanSec === 'rectangular';

  // Flange width bf (cl. 3.4.1.5)
  const bf = calculateEffectiveFlangeWidth(spanSec, bw, L);

  // Effective depth: d = h - cover - link - bar/2
  const barBottom = selectedSpan.providedBottomBarDiameter || input.providedBottomBarDiameter || 16;
  const linkDiam = selectedSpan.providedLinkDiameter || input.providedLinkDiameter || 8;
  const linkSpacing = selectedSpan.providedLinkSpacing || input.providedLinkSpacing || 125;
  const bottomBarCount = selectedSpan.providedBottomBarCount || input.providedBottomBarCount || 3;
  const d = h - cover - linkDiam - Math.round(barBottom / 2);

  // -------------------------------------------------------------------------
  // SECTION 1: SPAN LAYOUT, INITIAL SIZING & SECTION FLANGE WIDTHS (bf)
  // -------------------------------------------------------------------------
  const spanSummaryStr = spans
    .map((s, idx) => `${String.fromCharCode(65 + idx)}${String.fromCharCode(66 + idx)} = ${(s.length / 1000).toFixed(2)}\\text{ m}`)
    .join(',\\quad ');

  const span1Sec = spans[0].sectionType || input.sectionType || 'l-beam';
  const span1Bf = calculateEffectiveFlangeWidth(span1Sec, spans[0].width, spans[0].length);
  const span1BasicRatio = getBeamBasicSpanDepthRatio(span1Sec, spans[0].width, span1Bf, numSpans > 1);

  // Opening Beam Geometry Schematic (Spans & Support Arrows only)
  lines.push({
    ref: 'Geometry',
    calc: '',
    output: '',
    visualBlock: {
      type: 'beam-schematic',
      data: {
        spans: spans.map((s) => ({ length: s.length, name: s.name })),
      },
    },
  });

  lines.push({
    ref: 'BS 8110-1:1997\ncl. 3.4.1.2\nTable 3.9',
    calc: [
      `\\mathbf{\\text{Continuous Beam Analysis: } ${numSpans} \\text{ Spans}}`,
      spanSummaryStr,
      `\\frac{\\text{Span}}{d} = \\text{Basic ratio} \\times \\text{M.F.} = ${span1BasicRatio} \\times 1.0 = ${span1BasicRatio}`,
      `\\frac{${(spans[0].length / 1000).toFixed(2)}}{d} = ${span1BasicRatio} \\implies d_{\\text{trial}} = \\frac{${spans[0].length}}{${span1BasicRatio}} = ${(spans[0].length / span1BasicRatio).toFixed(0)}\\text{ mm}`,
      `\\text{Use overall depth } h = ${h}\\text{ mm},\\quad \\text{beam web width } b_w = ${bw}\\text{ mm}`,
      `\\text{Effective depth } d = h - c_{\\text{nom}} - \\phi_{\\text{link}} - \\frac{\\phi_{\\text{bar}}}{2} = ${h} - ${cover} - ${linkDiam} - \\frac{${barBottom}}{2} = ${d}\\text{ mm}`,
    ],
    output: `Beam size =\n${h}mm x ${bw}mm\n\nd = ${d} mm`,
    isHeader: true,
  });

  // Effective flange width formulas for EACH span (BS 8110 cl. 3.4.1.5)
  spans.forEach((s, idx) => {
    const sName = `Span ${String.fromCharCode(65 + idx)}${String.fromCharCode(66 + idx)}`;
    const sSec = s.sectionType || input.sectionType || 'l-beam';
    const bfVal = calculateEffectiveFlangeWidth(sSec, s.width, s.length);
    let bfCalcText = '';

    if (sSec === 'l-beam') {
      bfCalcText = `\\text{L-Beam (Edge / Spandrel): } b_f = b_w + 0.1 l_z = b_w + 0.1(0.7 L) = ${s.width} + 0.1(0.7 \\times ${s.length}) = ${s.width} + ${(0.07 * s.length).toFixed(1)} = ${bfVal.toFixed(1)}\\text{ mm}`;
    } else if (sSec === 't-beam') {
      bfCalcText = `\\text{T-Beam (Internal): } b_f = b_w + 0.2 l_z = b_w + 0.2(0.7 L) = ${s.width} + 0.2(0.7 \\times ${s.length}) = ${s.width} + ${(0.14 * s.length).toFixed(1)} = ${bfVal.toFixed(1)}\\text{ mm}`;
    } else {
      bfCalcText = `\\text{Rectangular Section: } b_f = b_w = ${s.width}\\text{ mm}\\quad (\\text{No flanged beam action})`;
    }

    lines.push({
      ref: 'BS 8110-1:1997\ncl. 3.4.1.5',
      calc: [
        `\\mathbf{\\text{${sName} Flange Width } (b_f):}`,
        bfCalcText,
        `b_w = ${s.width}\\text{ mm},\\quad h = ${s.depth}\\text{ mm},\\quad h_f = ${s.slabThickness || 150}\\text{ mm},\\quad L = ${s.length}\\text{ mm}`,
      ],
      output: `bf = ${bfVal} mm\n(${sSec === 'l-beam' ? 'L-Beam' : sSec === 't-beam' ? 'T-Beam' : 'Rect.'})`,
    });
  });

  // -------------------------------------------------------------------------
  // SECTION 2: DETAILED LOADINGS BREAKDOWN (Reference PDF Page 1 & 2)
  // -------------------------------------------------------------------------
  const span1 = spans[0];
  const span1Params = calculateSpanLoads(span1);
  const s1Bw = span1.width;
  const s1H = span1.depth;
  const s1Hf = span1.slabThickness || 150;
  const s1IsRect = (span1.sectionType || input.sectionType || 'l-beam') === 'rectangular';
  const s1Hw = s1IsRect ? s1H / 1000 : Math.max(0, s1H - s1Hf) / 1000;
  const s1BeamPlaster = span1.includePlaster !== false ? 2 * 0.0125 * 20 * s1Hw : 0;
  const s1WallH = span1.wallHeight !== undefined ? span1.wallHeight : 3.0;
  const s1WallT = (span1.wallThickness !== undefined ? span1.wallThickness : 225) / 1000;
  const s1WallRho = span1.wallDensity !== undefined ? span1.wallDensity : 20;
  const s1WallPlaster = span1.includePlaster !== false ? 2 * 0.0125 * 20 * s1WallH : 0;
  lines.push({
    ref: 'cl. 3.2.1.2.1',
    calc: [
      `\\mathbf{\\text{1. Loadings Breakdown (Span AB):}}`,
      `\\text{Beam self weight} = ${s1Hw.toFixed(2)} \\times ${(s1Bw / 1000).toFixed(3)} \\times 24 = ${span1Params.selfWeight.toFixed(2)}\\text{ kN/m}`,
      `\\text{Wall load} = ${span1Params.wallLoad.toFixed(2)}\\text{ kN/m}\\quad (${s1WallT.toFixed(3)}\\text{m wall } \\times ${s1WallH.toFixed(1)}\\text{m } \\times ${s1WallRho}\\text{ kN/m}^3)`,
      `\\text{Beam plaster} = ${s1BeamPlaster.toFixed(2)}\\text{ kN/m},\\quad \\text{Wall plaster} = ${s1WallPlaster.toFixed(2)}\\text{ kN/m}`,
      `G_{kb} = ${span1Params.selfWeight.toFixed(2)} + ${span1Params.wallLoad.toFixed(2)} + ${span1Params.plasterLoad.toFixed(2)} = ${span1Params.beamDeadGkb.toFixed(2)}\\text{ kN/m}`,
    ],
    output: `G_kb =\n${span1Params.beamDeadGkb.toFixed(2)} kN/m`,
  });

  // Slab transfers for each span
  const formatSlabSideLines = (side: SingleSideSlabTransfer, prefix: string, gSym: string, qSym: string): string[] => {
    if (side.transferType === 'trapezoidal') {
      const kStr = (side.kAspect || 1.3).toFixed(2);
      return [
        `${prefix}\\text{Trapezoidal: } ${gSym} = \\frac{${side.wG.toFixed(2)} \\times ${side.lxM.toFixed(2)}}{2}\\left(1 - \\frac{1}{3(${kStr})^2}\\right) = ${side.gks.toFixed(2)}\\text{ kN/m}`,
        `${prefix}${qSym} = \\frac{${side.wQ.toFixed(2)} \\times ${side.lxM.toFixed(2)}}{2}\\left(1 - \\frac{1}{3(${kStr})^2}\\right) = ${side.qk.toFixed(2)}\\text{ kN/m}`,
      ];
    }
    if (side.transferType === 'triangular') {
      return [
        `${prefix}\\text{Triangular: } ${gSym} = \\frac{${side.wG.toFixed(2)} \\times ${side.lxM.toFixed(2)}}{3} = ${side.gks.toFixed(2)}\\text{ kN/m}`,
        `${prefix}${qSym} = \\frac{${side.wQ.toFixed(2)} \\times ${side.lxM.toFixed(2)}}{3} = ${side.qk.toFixed(2)}\\text{ kN/m}`,
      ];
    }
    if (side.transferType === 'uniform') {
      return [
        `${prefix}\\text{Uniform slab transfer: } ${gSym} = ${side.gks.toFixed(2)}\\text{ kN/m},\\quad ${qSym} = ${side.qk.toFixed(2)}\\text{ kN/m}`,
      ];
    }
    return [
      `${prefix}\\text{No slab transfer (void/opening): } ${gSym} = 0.00\\text{ kN/m},\\quad ${qSym} = 0.00\\text{ kN/m}`,
    ];
  };

  spans.forEach((s, idx) => {
    const sParams = calculateSpanLoads(s);
    const sName = `Span ${String.fromCharCode(65 + idx)}${String.fromCharCode(66 + idx)}`;
    const slabLines: string[] = [];

    if (sParams.isTwoSided) {
      slabLines.push(`\\text{T-Beam Section (2-Sided Slab Transfer: Side 1 + Side 2):}`);
      slabLines.push(...formatSlabSideLines(sParams.side1, '\\text{Side 1 } ', 'G_{ks,1}', 'Q_{k,1}'));
      slabLines.push(...formatSlabSideLines(sParams.side2, '\\text{Side 2 } ', 'G_{ks,2}', 'Q_{k,2}'));
      slabLines.push(
        `G_{ks} = G_{ks,1} + G_{ks,2} = ${sParams.side1.gks.toFixed(2)} + ${sParams.side2.gks.toFixed(2)} = ${sParams.slabGks.toFixed(2)}\\text{ kN/m}`
      );
      slabLines.push(
        `Q_k = Q_{k,1} + Q_{k,2} = ${sParams.side1.qk.toFixed(2)} + ${sParams.side2.qk.toFixed(2)} = ${sParams.slabQk.toFixed(2)}\\text{ kN/m}`
      );
    } else {
      slabLines.push(...formatSlabSideLines(sParams.side1, '', 'G_{ks}', 'Q_k'));
    }

    lines.push({
      ref: 'cl. 3.5.2.1',
      calc: [
        `\\mathbf{\\text{${sName}:}}`,
        ...slabLines,
        `G_k = G_{ks} + G_{kb} = ${sParams.slabGks.toFixed(2)} + ${sParams.beamDeadGkb.toFixed(2)} = ${sParams.totalGk.toFixed(2)}\\text{ kN/m}`,
        `w_{\\text{ultimate}} = 1.4(${sParams.totalGk.toFixed(2)}) + 1.6(${sParams.totalQk.toFixed(2)}) = ${sParams.maxLoadW.toFixed(2)}\\text{ kN/m}`,
      ],
      output: `w =\n${sParams.maxLoadW.toFixed(2)} kN/m`,
    });
  });

  // -------------------------------------------------------------------------
  // SECTION 3: LOAD COMBINATIONS & PATTERN ANALYSIS
  // -------------------------------------------------------------------------
  const totalAvailCases = envelope.totalAvailableCases ?? envelope.cases.length;
  const isCustomSubset = envelope.cases.length < totalAvailCases;
  lines.push({
    ref: 'cl. 3.2.1.2.2',
    calc: [
      `Load Combinations & Pattern`,
      isCustomSubset
        ? `User-selected load case analysis across all ${numSpans} span${numSpans > 1 ? 's' : ''}: ${envelope.cases.length} of ${totalAvailCases} BS 8110 load pattern case${envelope.cases.length > 1 ? 's' : ''} selected${numSpans > 1 ? ' for Hardy Cross moment distribution (modified 0.75 I/L for pinned ends) and governing design envelopes.' : '.'}`
        : `To capture the governing shear and bending moment envelopes across all ${numSpans} span${numSpans > 1 ? 's' : ''}, ${envelope.cases.length} critical BS 8110 load pattern case${envelope.cases.length > 1 ? 's are' : ' is'} analysed${numSpans > 1 ? ' with Hardy Cross moment distribution (modified 0.75 I/L for pinned ends).' : ' by static equilibrium.'}`,
      `\\text{Max Load } w_{\\max} = 1.4 G_k + 1.6 Q_k,\\quad \\text{Min Load } w_{\\min} = 1.0 G_k`,
    ],
    output: isCustomSubset
      ? `${envelope.cases.length} of ${totalAvailCases} Cases\nSelected`
      : `${envelope.cases.length} Load Case${envelope.cases.length > 1 ? 's' : ''}\nAnalysed`,
  });

  // Helper to chunk comma-separated math terms into lines of at most `perLine` items so they never overflow A4 width
  const chunkMathTerms = (items: string[], perLine: number, prefix?: string): string[] => {
    const out: string[] = [];
    for (let i = 0; i < items.length; i += perLine) {
      const joined = items.slice(i, i + perLine).join(',\\quad ');
      out.push(i === 0 && prefix ? `${prefix}${joined}` : joined);
    }
    return out;
  };

  // Full Load Pattern Diagram, Stiffness/DF/FEM derivation, Hardy Cross table, shear force calculations, and BMD/SFD plots for EVERY load pattern case
  const jointLabels = Array.from({ length: numSpans + 1 }, (_, i) => String.fromCharCode(65 + i));
  const memberLabels = spans.flatMap((_, i) => {
    const L = String.fromCharCode(65 + i);
    const R = String.fromCharCode(66 + i);
    return [`${L}${R}`, `${R}${L}`];
  });
  const schematicSpans = spans.map((s) => ({ length: s.length, name: s.name }));
  const allSpanLoadParams = spans.map(calculateSpanLoads);
  const baseIForK = Math.max(1, (spans[0]?.width || 225) * Math.pow(spans[0]?.depth || 450, 3));
  const spanRelIs = spans.map((s) => ((s.width || 225) * Math.pow(s.depth || 450, 3)) / baseIForK);
  const isUniformSectionI = spanRelIs.every((r) => Math.abs(r - 1) < 1e-4);

  envelope.cases.forEach((cCase, cIdx) => {
    const caseTitle = cCase.patternName;
    const loadItems = spans.map(
      (_, i) => `w_{${String.fromCharCode(65 + i)}${String.fromCharCode(66 + i)}} = ${cCase.spanLoads[i].toFixed(2)}\\text{ kN/m}`
    );
    const loadLines = chunkMathTerms(loadItems, 3, '\\text{Span Loads: } ');

    const suppMomentItems = cCase.supportMoments.map(
      (m, j) => `M_{${String.fromCharCode(65 + j)}} = ${m.toFixed(2)}\\text{ kNm}`
    );
    const suppMomentLines = chunkMathTerms(suppMomentItems, 3, '\\text{Balanced Support Moments: } ');

    const reactionItems = cCase.reactions.map(
      (r, j) => `R_{${String.fromCharCode(65 + j)}} = ${r.toFixed(2)}\\text{ kN}`
    );
    const reactionLines = chunkMathTerms(reactionItems, 3, '\\text{Support Reactions: } ');

    const shearCalcLines = spans.flatMap((s, i) => {
      const sL = String.fromCharCode(65 + i);
      const sR = String.fromCharCode(66 + i);
      const Lm = s.length / 1000;
      const w = cCase.spanLoads[i];
      const mL = cCase.supportMoments[i];
      const mR = cCase.supportMoments[i + 1];
      const vL = cCase.spanShears[i].leftShear;
      const vR = cCase.spanShears[i].rightShear;
      const x0 = cCase.zeroShearPositions[i];
      const mSag = cCase.spanSaggingMoments[i];
      return [
        `\\text{Span } ${sL}${sR}:\\; V_L = \\frac{${w.toFixed(2)}(${Lm.toFixed(2)})}{2} + \\frac{${mL.toFixed(2)} - ${mR.toFixed(2)}}{${Lm.toFixed(2)}} = ${vL.toFixed(2)}\\text{ kN},\\; V_R = ${vR.toFixed(2)}\\text{ kN}`,
        `\\quad x_0 = ${x0.toFixed(2)}\\text{ m},\\quad M_{\\text{sag}} = ${mSag.toFixed(2)}\\text{ kNm}`,
      ];
    });

    const loadDiagramSpans = spans.map((s, i) => {
      const lp = allSpanLoadParams[i];
      const appliedW = cCase.spanLoads[i];
      const isMax = Math.abs(appliedW - lp.maxLoadW) <= Math.abs(appliedW - lp.minLoadW);
      return {
        length: s.length,
        gk: lp.totalGk,
        qk: lp.totalQk,
        appliedW,
        isMax,
      };
    });

    lines.push({
      ref: `cl. 3.2.1.2.2\nCase ${cIdx + 1}`,
      calc: [
        `${caseTitle}`,
        ...loadLines,
      ],
      output: `Case ${cIdx + 1}\nAnalysis`,
      isHeader: true,
    });

    // Per-Case Load Pattern Diagram (Stepped UDL blocks + critical '*' markers)
    lines.push({
      ref: `Load Case\n(${cIdx + 1})`,
      calc: '',
      output: '',
      visualBlock: {
        type: 'beam-case-load-diagram',
        data: {
          caseNumber: cIdx + 1,
          patternId: cCase.patternId,
          patternName: caseTitle,
          spans: loadDiagramSpans,
        },
      },
    });

    // Computation of Stiffness (K), Distribution Factors (DF) & Fixed-End Moments (FEM) before Hardy Cross Table
    if (numSpans > 1) {
      const stiffnessLines = spans.map((s, i) => {
        const sL = String.fromCharCode(65 + i);
        const sR = String.fromCharCode(66 + i);
        const Lm = s.length / 1000;
        const isExt = i === 0 || i === numSpans - 1;
        const kVal = cCase.K_vals[i];
        const relI = spanRelIs[i];
        if (isUniformSectionI) {
          return isExt
            ? `K_{${sL}${sR}} = \\frac{0.75 I}{L_{${sL}${sR}}} = \\frac{0.75}{${Lm.toFixed(2)}} = ${kVal.toFixed(4)} I\\;\\text{(pinned exterior)}`
            : `K_{${sL}${sR}} = \\frac{I}{L_{${sL}${sR}}} = \\frac{1.00}{${Lm.toFixed(2)}} = ${kVal.toFixed(4)} I`;
        }
        return isExt
          ? `K_{${sL}${sR}} = \\frac{0.75 I_{\\text{rel}}}{L_{${sL}${sR}}} = \\frac{0.75(${relI.toFixed(3)})}{${Lm.toFixed(2)}} = ${kVal.toFixed(4)}\\;\\text{(pinned exterior)}`
          : `K_{${sL}${sR}} = \\frac{I_{\\text{rel}}}{L_{${sL}${sR}}} = \\frac{${relI.toFixed(3)}}{${Lm.toFixed(2)}} = ${kVal.toFixed(4)}`;
      });

      const firstSpanCode = `AB`;
      const lastSpanRevCode = `${String.fromCharCode(65 + numSpans)}${String.fromCharCode(64 + numSpans)}`;
      const dfLines: string[] = [
        `\\text{Exterior Supports: } DF_{${firstSpanCode}} = \\text{Pinned (released)},\\; DF_{${lastSpanRevCode}} = \\text{Pinned (released)}`,
      ];
      for (let j = 0; j < numSpans - 1; j++) {
        const jLabel = String.fromCharCode(66 + j);
        const leftSpanCode = `${String.fromCharCode(65 + j)}${jLabel}`;
        const rightSpanCode = `${jLabel}${String.fromCharCode(67 + j)}`;
        const leftMem = `${jLabel}${String.fromCharCode(65 + j)}`;
        const rightMem = rightSpanCode;
        const kL = cCase.K_vals[j];
        const kR = cCase.K_vals[j + 1];
        const dfL = cCase.DF[j * 2 + 1];
        const dfR = cCase.DF[(j + 1) * 2];
        dfLines.push(
          `\\text{Joint } ${jLabel}:\\; DF_{${leftMem}} = \\frac{${kL.toFixed(4)}}{${kL.toFixed(4)} + ${kR.toFixed(4)}} = ${dfL.toFixed(3)},\\; DF_{${rightMem}} = \\frac{${kR.toFixed(4)}}{${kL.toFixed(4)} + ${kR.toFixed(4)}} = ${dfR.toFixed(3)}`
        );
      }

      const femLines = spans.flatMap((s, i) => {
        const sL = String.fromCharCode(65 + i);
        const sR = String.fromCharCode(66 + i);
        const Lm = s.length / 1000;
        const w = cCase.spanLoads[i];
        const femL = cCase.FEM[i * 2];
        const femR = cCase.FEM[i * 2 + 1];
        if (i === 0) {
          return [
            `\\text{Span } ${sL}${sR}\\;(\\text{pinned } ${sL}):\\; FEM_{${sL}${sR}} = 0.00\\text{ kNm}`,
            `\\quad FEM_{${sR}${sL}} = +\\frac{wL^2}{8} = +\\frac{${w.toFixed(2)}(${Lm.toFixed(2)})^2}{8} = +${Math.abs(femR).toFixed(2)}\\text{ kNm}`,
          ];
        }
        if (i === numSpans - 1) {
          return [
            `\\text{Span } ${sL}${sR}\\;(\\text{pinned } ${sR}):\\; FEM_{${sL}${sR}} = -\\frac{wL^2}{8} = -\\frac{${w.toFixed(2)}(${Lm.toFixed(2)})^2}{8} = -${Math.abs(femL).toFixed(2)}\\text{ kNm}`,
            `\\quad FEM_{${sR}${sL}} = 0.00\\text{ kNm}`,
          ];
        }
        return [
          `\\text{Span } ${sL}${sR}:\\; FEM_{${sL}${sR}} = -\\frac{${w.toFixed(2)}(${Lm.toFixed(2)})^2}{12} = -${Math.abs(femL).toFixed(2)}\\text{ kNm},\\; FEM_{${sR}${sL}} = +${Math.abs(femR).toFixed(2)}\\text{ kNm}`,
        ];
      });

      lines.push({
        ref: `Stiffness K\nCase ${cIdx + 1}`,
        calc: [
          `\\mathbf{\\text{Stiffness } (K):}`,
          ...stiffnessLines,
        ],
        output: spans.map((_, i) => `K_${String.fromCharCode(65 + i)}${String.fromCharCode(66 + i)}=${cCase.K_vals[i].toFixed(3)}`).join('\n'),
      });

      lines.push({
        ref: `Dist. Factors\nCase ${cIdx + 1}`,
        calc: [
          `\\mathbf{\\text{Distribution Factors } (DF):}`,
          ...dfLines,
        ],
        output: Array.from({ length: numSpans - 1 }, (_, j) => {
          const jL = String.fromCharCode(66 + j);
          return `${jL}: ${cCase.DF[j * 2 + 1].toFixed(3)} / ${cCase.DF[(j + 1) * 2].toFixed(3)}`;
        }).join('\n'),
      });

      lines.push({
        ref: `Fixed-End M\nCase ${cIdx + 1}`,
        calc: [
          `\\mathbf{\\text{Fixed-End Moments } (FEM,\\; \\text{CW } +,\\; \\text{CCW } -):}`,
          ...femLines,
        ],
        output: `FEM\nCase ${cIdx + 1} OK`,
      });
    }

    // Full Hardy Cross Moment Distribution Table (K, DF, FEM, Bal/C.O., Final) for this case
    if (numSpans > 1) {
      lines.push({
        ref: `Hardy Cross\nCase ${cIdx + 1}`,
        calc: '',
        output: '',
        visualBlock: {
          type: 'beam-case-table',
          data: {
            title: `Hardy Cross Moment Distribution — ${caseTitle}`,
            jointLabels,
            memberLabels,
            stiffnessK: cCase.K_vals,
            distributionFactors: cCase.DF,
            fixedEndMoments: cCase.FEM,
            rows: cCase.rows,
            finalMoments: cCase.finalMoments,
          },
        },
      });
    }

    // Explicit Shear Forces, Reactions & Span Moments for this case
    lines.push({
      ref: `Statics\nCase ${cIdx + 1}`,
      calc: [
        ...suppMomentLines,
        `Shear Forces & Span Sagging Moments:`,
        ...shearCalcLines,
        ...reactionLines,
      ],
      output: `Shears & M\nCase ${cIdx + 1} OK`,
    });

    // Per-Case Bending Moment Diagram (BMD) & Shear Force Diagram (SFD)
    lines.push({
      ref: `BMD / SFD\nCase ${cIdx + 1}`,
      calc: '',
      output: '',
      visualBlock: {
        type: 'beam-case-diagrams',
        data: {
          spans: schematicSpans,
          caseData: cCase,
        },
      },
    });
  });

  // Critical Governing Envelopes
  const envSagList = spans.map((_, i) => `M_{\\text{sag},\\max}(${String.fromCharCode(65 + i)}${String.fromCharCode(66 + i)}) = ${gov.maxSpanSaggingMoments[i].toFixed(1)}\\text{ kNm}`);
  const envHogList = Array.from({ length: numSpans - 1 }).map((_, j) => `M_{\\text{hog},\\max}(${String.fromCharCode(66 + j)}) = ${gov.maxSupportHoggingMoments[j + 1].toFixed(1)}\\text{ kNm}`);
  const envShearList = spans.map((_, i) => `V_{\\max}(${String.fromCharCode(65 + i)}${String.fromCharCode(66 + i)}) = ${gov.maxSpanShearGov[i].toFixed(1)}\\text{ kN}`);

  lines.push({
    ref: 'BS 8110\nEnvelopes',
    calc: [
      `Governing Critical Envelopes (Across All ${envelope.cases.length} Load Cases):`,
      ...chunkMathTerms(envSagList, 2, '\\text{Peak Sagging: } '),
      ...(envHogList.length > 0 ? chunkMathTerms(envHogList, 2, '\\text{Peak Support Hogging: } ') : []),
      ...chunkMathTerms(envShearList, 2, '\\text{Peak Shears: } '),
    ],
    output: `Critical\nEnvelope OK`,
  });

  // Combined Governing Envelope BMD & SFD Diagrams on the report sheet
  lines.push({
    ref: 'Envelope\nBMD / SFD',
    calc: '',
    output: '',
    visualBlock: {
      type: 'beam-envelope-diagrams',
      data: {
        spans: schematicSpans,
        cases: envelope.cases,
        maxSupportHoggingMoments: gov.maxSupportHoggingMoments,
        maxSpanSaggingMoments: gov.maxSpanSaggingMoments,
        maxSpanShearLeft: gov.maxSpanShearLeft,
        maxSpanShearRight: gov.maxSpanShearRight,
        maxSupportReactions: gov.maxSupportReactions,
      },
    },
  });

  // Helper: Economical 2-leg shear link selector (prefers smallest diameter R8/Y8 at widest valid spacing <= 0.75d before stepping up bar size)
  const suggestEconomicalLinks = (
    asvOverSvReq: number,
    maxAllowedSpacing: number
  ): { diameter: BarDiameter; spacing: number; asvOverSv: number } => {
    const candidateDiams: BarDiameter[] = [8, 10, 12];
    const candidateSpacings = [300, 250, 225, 200, 175, 150, 125, 100];
    for (const diam of candidateDiams) {
      for (const sp of candidateSpacings) {
        if (sp > maxAllowedSpacing) continue;
        const prov = getLinkAsvOverSv(2, diam, sp);
        if (prov >= asvOverSvReq - 1e-6) {
          return { diameter: diam, spacing: sp, asvOverSv: prov };
        }
      }
    }
    return { diameter: 12, spacing: 100, asvOverSv: getLinkAsvOverSv(2, 12, 100) };
  };

  // Helper: BS 8110 Cl. 3.12.11.1 horizontal clear bar spacing check inside beam web width bw
  const checkBeamBarClearSpacing = (
    barCount: number,
    barDiam: number,
    beamBw: number,
    nomCover: number,
    stirrupDiam: number
  ): {
    sClearMm: number;
    sMinClearMm: number;
    layersRequired: 1 | 2;
    isPass: boolean;
    texLine: string;
  } => {
    const sMinClearMm = Math.max(barDiam, 25); // max(bar_dia, h_agg + 5 mm) per Cl. 3.12.11.1
    const cover2 = 2 * nomCover;
    const links2 = 2 * stirrupDiam;
    if (barCount <= 1) {
      return {
        sClearMm: Math.max(0, beamBw - cover2 - links2 - barDiam),
        sMinClearMm,
        layersRequired: 1,
        isPass: true,
        texLine: `\\text{Bar spacing (cl. 3.12.11.1): Single bar in } b_w = ${beamBw}\\text{ mm OK } \\checkmark`,
      };
    }
    const barsWidth1 = barCount * barDiam;
    const clearTotal1 = beamBw - cover2 - links2 - barsWidth1;
    const sClear1 = clearTotal1 / (barCount - 1);
    if (sClear1 >= sMinClearMm) {
      return {
        sClearMm: Number(sClear1.toFixed(1)),
        sMinClearMm,
        layersRequired: 1,
        isPass: true,
        texLine: `\\text{Clear spacing (cl. 3.12.11.1): } s_{\\text{clear}} = \\frac{${beamBw} - ${cover2} - ${links2} - ${barsWidth1}}{${barCount} - 1} = \\frac{${clearTotal1}}{${barCount - 1}} = ${sClear1.toFixed(1)}\\text{ mm} \\ge ${sMinClearMm}\\text{ mm}\\;(\\text{1 layer OK})\\;\\checkmark`,
      };
    }
    // Check 2-layer arrangement (ceil(n/2) + floor(n/2))
    const nOuter = Math.ceil(barCount / 2);
    const nInner = barCount - nOuter;
    const clearTotal2 = beamBw - cover2 - links2 - nOuter * barDiam;
    const sClear2 = nOuter > 1 ? clearTotal2 / (nOuter - 1) : clearTotal2;
    const isPass2 = sClear2 >= sMinClearMm;
    return {
      sClearMm: Number(sClear2.toFixed(1)),
      sMinClearMm,
      layersRequired: 2,
      isPass: isPass2,
      texLine: `\\text{Clear spacing (cl. 3.12.11.1): 1-layer } ${sClear1.toFixed(1)}\\text{ mm} < ${sMinClearMm}\\text{ mm} \\implies \\text{2 layers (${nOuter}+${nInner}): } s_{\\text{clear}} = ${sClear2.toFixed(1)}\\text{ mm} ${isPass2 ? '\\ge ' + sMinClearMm + '\\text{ mm OK}\\;\\checkmark' : '< ' + sMinClearMm + '\\text{ mm FAIL}'}`,
    };
  };

  // -------------------------------------------------------------------------
  // SECTION 7: FLEXURAL DESIGN FOR SPANS (Reference PDF Pages 9, 11, 13)
  // -------------------------------------------------------------------------
  spans.forEach((s, idx) => {
    const sName = `Span ${String.fromCharCode(65 + idx)}${String.fromCharCode(66 + idx)}`;
    const spanBw = s.width || bw;
    const spanSec = s.sectionType || input.sectionType || 'l-beam';
    const spanBf = calculateEffectiveFlangeWidth(spanSec, spanBw, s.length);
    const spanBarCount = s.providedBottomBarCount || bottomBarCount;
    const spanBarDiam = s.providedBottomBarDiameter || barBottom;
    const spanD = s.depth - cover - linkDiam - Math.round(spanBarDiam / 2);
    const mDesign = gov.maxSpanSaggingMoments[idx];

    const flex = designFlexure(mDesign, spanBf, spanD, fcu, fy);
    const asMin = Math.round(0.0013 * spanBw * s.depth);
    const asReq = Math.max(flex.AstReq, asMin);
    const asProv = getMemberAsProvided(spanBarCount, spanBarDiam);
    const isFlexPass = asProv >= asReq;

    const spanSpacingCheck = checkBeamBarClearSpacing(
      spanBarCount,
      spanBarDiam,
      spanBw,
      cover,
      s.providedLinkDiameter || linkDiam
    );
    const isSpanFlexAndSpacingPass = isFlexPass && spanSpacingCheck.isPass;

    lines.push({
      ref: 'BS 8110-1:1997\ncl. 3.4.4.4\ncl. 3.12.11.1',
      calc: [
        `\\mathbf{\\text{${sName} Flexural Design:}}`,
        `M_{\\max} = ${mDesign.toFixed(2)}\\text{ kNm} \\quad (\\text{from governing envelope})`,
        `b_f = ${spanBf.toFixed(1)}\\text{ mm } \\left[\\text{Formula: } ${
          spanSec === 'l-beam'
            ? `b_w + 0.1(0.7 L) = ${spanBw} + 0.07(${s.length}) = ${spanBf.toFixed(1)}\\text{ mm}`
            : spanSec === 't-beam'
            ? `b_w + 0.2(0.7 L) = ${spanBw} + 0.14(${s.length}) = ${spanBf.toFixed(1)}\\text{ mm}`
            : `b_w = ${spanBw}\\text{ mm (Rectangular)}`
        }\\right],\\quad d = ${spanD}\\text{ mm}`,
        `K = \\frac{M}{b_f d^2 f_{cu}} = \\frac{${mDesign.toFixed(2)} \\times 10^6}{${spanBf.toFixed(1)} \\times ${spanD}^2 \\times ${fcu}} = ${flex.K.toFixed(3)} ${flex.K <= 0.156 ? '\\le 0.156' : '> 0.156\\;\\text{(Compression steel req.)}'}`,
        `l.a. = 0.5 + \\sqrt{0.25 - \\frac{K}{0.9}} = ${(flex.z / spanD).toFixed(2)} \\le 0.95`,
        `z = ${(flex.z / spanD).toFixed(2)} \\times ${spanD} = ${flex.z.toFixed(1)}\\text{ mm}`,
        `A_{st} = \\frac{M}{0.95 f_y z} = \\frac{${mDesign.toFixed(2)} \\times 10^6}{0.95 \\times ${fy} \\times ${flex.z.toFixed(1)}} = ${flex.AstReq}\\text{ mm}^2`,
        `A_{s,\\min} = 0.13\\% b_w h = ${asMin}\\text{ mm}^2 \\implies A_{st,\\text{gov}} = ${asReq}\\text{ mm}^2`,
        `\\text{Provide } ${spanBarCount}\\text{Y}${spanBarDiam} \\quad (A_{s,\\text{prov}} = ${asProv}\\text{ mm}^2)`,
        spanSpacingCheck.texLine,
      ],
      output: `Ast = ${asReq} mm²\nProvide ${spanBarCount}Y${spanBarDiam}\n(As=${asProv}mm²)\ns_clr=${spanSpacingCheck.sClearMm}mm`,
      isCheckPassed: isSpanFlexAndSpacingPass,
    });

    // -----------------------------------------------------------------------
    // SECTION 8: DEFLECTION CHECK (BS 8110-1:1997 Table 3.9 & cl. 3.4.6.5)
    // -----------------------------------------------------------------------
    const defl = calculateDeflectionMF(fy, asReq, asProv, mDesign, spanBf, spanD);
    const basicRatio = getBeamBasicSpanDepthRatio(spanSec, spanBw, spanBf, numSpans > 1);
    const webFlangeRatio = spanBf > 0 ? spanBw / spanBf : 1.0;
    const isFlangedSection = spanSec !== 'rectangular' && spanBf > spanBw;
    const allowableRatio = Number((basicRatio * defl.MF).toFixed(2));
    const actualRatio = Number((s.length / spanD).toFixed(2));
    const isDeflPass = actualRatio <= allowableRatio;

    lines.push({
      ref: 'cl. 3.4.6.5\nTable 3.9\nTable 3.10',
      calc: [
        `\\mathbf{\\text{${sName} Deflection Check:}}`,
        isFlangedSection
          ? `\\frac{b_w}{b_f} = \\frac{${spanBw}}{${spanBf.toFixed(1)}} = ${webFlangeRatio.toFixed(3)} \\implies \\text{Basic } \\frac{l}{d} = ${basicRatio}\\text{ (Table 3.9 flanged)}`
          : `\\text{Rectangular section } \\implies \\text{Basic } \\frac{l}{d} = ${basicRatio}\\text{ (Table 3.9)}`,
        `f_s = \\frac{2}{3} f_y \\frac{A_{st}}{A_{s,\\text{prov}}} = \\frac{2}{3} \\times ${fy} \\times \\frac{${asReq}}{${asProv}} = ${defl.fs.toFixed(2)}\\text{ N/mm}^2`,
        `M.F. = 0.55 + \\frac{477 - f_s}{120\\left(0.9 + \\frac{M}{b_f d^2}\\right)} = ${defl.MF.toFixed(2)} \\le 2.0`,
        `\\text{Allowable } \\frac{\\text{Span}}{d} = ${basicRatio} \\times ${defl.MF.toFixed(2)} = ${allowableRatio}`,
        `\\text{Actual } \\frac{\\text{Span}}{d} = \\frac{${s.length}}{${spanD}} = ${actualRatio} ${isDeflPass ? '\\le' : '>'} ${allowableRatio}`,
        isDeflPass
          ? `\\text{Actual } \\le \\text{ Allowable } \\implies \\text{Deflection is okay } \\checkmark`
          : `\\text{Actual } > \\text{ Allowable } \\implies \\text{Deflection EXCEEDED}`,
      ],
      output: isDeflPass ? `Deflection is\nokay ✔` : `Deflection\nFAIL ✘`,
      isCheckPassed: isDeflPass,
    });

    // -----------------------------------------------------------------------
    // SECTION 9: SHEAR CHECK & LINK DESIGN (Reference PDF Pages 10, 12, 14)
    // -----------------------------------------------------------------------
    const vMax = gov.maxSpanShearGov[idx];
    const shearStress = (vMax * 1000) / (spanBw * spanD);
    const maxStressLimit = Math.min(0.8 * Math.sqrt(fcu), 5.0);
    const vc = calculateVc(fcu, asProv, spanBw, spanD);

    const sLinkDiam = s.providedLinkDiameter || linkDiam;
    const sLinkSpacing = s.providedLinkSpacing || linkSpacing;
    const asvOverSvProv = getLinkAsvOverSv(2, sLinkDiam, sLinkSpacing);

    let asvOverSvReq = 0;
    let linkCriteriaText = '';
    let asvFormulaText = '';
    if (shearStress <= 0.5 * vc) {
      asvOverSvReq = (0.4 * spanBw) / (0.95 * fyv);
      linkCriteriaText = `v = ${shearStress.toFixed(2)} \\le 0.5 v_c = ${(0.5 * vc).toFixed(2)}\\text{ N/mm}^2 \\implies \\text{Provide minimum nominal links}`;
      asvFormulaText = `\\frac{A_{sv}}{s_v} \\ge \\frac{0.4 b_w}{0.95 f_{yv}} = \\frac{0.4 \\times ${spanBw}}{0.95 \\times ${fyv}} = ${asvOverSvReq.toFixed(3)}\\text{ mm}^2/\\text{mm}`;
    } else if (shearStress <= vc + 0.4) {
      asvOverSvReq = (0.4 * spanBw) / (0.95 * fyv);
      linkCriteriaText = `0.5 v_c < v = ${shearStress.toFixed(2)} \\le (v_c + 0.4) = ${(vc + 0.4).toFixed(2)}\\text{ N/mm}^2 \\implies \\text{Provide minimum nominal links}`;
      asvFormulaText = `\\frac{A_{sv}}{s_v} \\ge \\frac{0.4 b_w}{0.95 f_{yv}} = \\frac{0.4 \\times ${spanBw}}{0.95 \\times ${fyv}} = ${asvOverSvReq.toFixed(3)}\\text{ mm}^2/\\text{mm}`;
    } else {
      asvOverSvReq = (spanBw * (shearStress - vc)) / (0.95 * fyv);
      linkCriteriaText = `v = ${shearStress.toFixed(2)} > (v_c + 0.4) = ${(vc + 0.4).toFixed(2)}\\text{ N/mm}^2 \\implies \\text{Provide designed shear links}`;
      asvFormulaText = `\\frac{A_{sv}}{s_v} \\ge \\frac{b_w (v - v_c)}{0.95 f_{yv}} = \\frac{${spanBw}(${shearStress.toFixed(2)} - ${vc.toFixed(2)})}{0.95 \\times ${fyv}} = ${asvOverSvReq.toFixed(3)}\\text{ mm}^2/\\text{mm}`;
    }

    const isShearStressPass = shearStress <= maxStressLimit;
    const isLinkAreaPass = asvOverSvProv >= asvOverSvReq;
    const d075 = Math.round(0.75 * spanD);
    const maxAllowedSpacing = Math.min(d075, 300);
    const isSpacingPass = sLinkSpacing <= maxAllowedSpacing;
    const isShearPass = isShearStressPass && isLinkAreaPass && isSpacingPass;
    const linkGradePrefix = fyv <= 250 ? 'R' : 'Y';

    lines.push({
      ref: 'cl. 3.4.5.3\ncl. 3.4.5.5\nTable 3.7',
      calc: [
        `\\mathbf{\\text{${sName} Shear Check:}}`,
        `\\text{Maximum shear force } V = ${vMax.toFixed(2)}\\text{ kN}`,
        `\\text{Shear stress } v = \\frac{V}{b_w d} = \\frac{${vMax.toFixed(2)} \\times 10^3}{${spanBw} \\times ${spanD}} = ${shearStress.toFixed(2)}\\text{ N/mm}^2 ${isShearStressPass ? '\\le' : '>'} ${maxStressLimit.toFixed(2)}\\text{ N/mm}^2`,
        `\\frac{100 A_s}{b_w d} = \\frac{100 \\times ${asProv}}{${spanBw} \\times ${spanD}} = ${((100 * asProv) / (spanBw * spanD)).toFixed(2)} \\implies v_c = ${vc.toFixed(2)}\\text{ N/mm}^2`,
        linkCriteriaText,
        asvFormulaText,
        `\\text{Provide } 2\\text{-leg } ${linkGradePrefix}${sLinkDiam}@${sLinkSpacing}\\text{ mm c/c } \\left(\\frac{A_{sv}}{s_v} = ${asvOverSvProv.toFixed(3)} ${isLinkAreaPass ? '\\ge' : '<'} ${asvOverSvReq.toFixed(3)}\\text{ mm}^2/\\text{mm}\\right)`,
        `\\text{Max link spacing (cl. 3.4.5.5): } s_v = ${sLinkSpacing}\\text{ mm} ${isSpacingPass ? '\\le' : '>'} \\min(0.75d, 300) = \\min(${d075}, 300) = ${maxAllowedSpacing}\\text{ mm}\\;${isSpacingPass ? '\\checkmark' : '\\text{FAIL}'}`,
      ],
      output: `${isShearPass ? 'Shear OK ✔' : 'Shear FAIL ✘'}\n${linkGradePrefix}${sLinkDiam}@${sLinkSpacing} c/c\nsv ≤ ${maxAllowedSpacing}mm`,
      isCheckPassed: isShearPass,
    });
  });

  // -------------------------------------------------------------------------
  // SECTION 10: SUPPORT MOMENTS & TOP REINFORCEMENT (Reference PDF Pages 15 & 16)
  // -------------------------------------------------------------------------
  for (let j = 1; j < numSpans; j++) {
    const suppName = `Support ${String.fromCharCode(65 + j)}`;
    const mHog = gov.maxSupportHoggingMoments[j];
    const suppConf = supportReinforcements?.find((sr) => sr.supportIndex === j);
    const topBarCount = suppConf?.providedTopBarCount || (j === 1 ? 6 : (j === 2 ? 4 : 5));
    const topBarDiam = suppConf?.providedTopBarDiameter || 12;

    // Under hogging, tension is at top and compression is at bottom web -> rectangular bw x h
    const suppD = h - cover - linkDiam - Math.round(topBarDiam / 2);
    const flexHog = designFlexure(mHog, bw, suppD, fcu, fy);
    const asMinSupp = Math.round(0.0013 * bw * h);
    const asReqSupp = Math.max(flexHog.AstReq, asMinSupp);
    const asProvSupp = getMemberAsProvided(topBarCount, topBarDiam);
    const suppSpacingCheck = checkBeamBarClearSpacing(topBarCount, topBarDiam, bw, cover, linkDiam);
    const isSuppPass = asProvSupp >= asReqSupp && suppSpacingCheck.isPass;

    lines.push({
      ref: 'cl. 3.4.4.4\ncl. 3.12.11.1\n(Top Steel)',
      calc: [
        `\\mathbf{\\text{${suppName} (Top Reinforcement):}}`,
        `M_{\\max} = ${mHog.toFixed(1)}\\text{ kNm},\\quad b = b_w = ${bw}\\text{ mm},\\quad d = ${suppD}\\text{ mm}`,
        `K = \\frac{M}{b_w d^2 f_{cu}} = \\frac{${mHog.toFixed(1)} \\times 10^6}{${bw} \\times ${suppD}^2 \\times ${fcu}} = ${flexHog.K.toFixed(3)} ${flexHog.K <= 0.156 ? '\\le 0.156' : '> 0.156\\;\\text{(Compression steel req.)}'}`,
        `l.a. = 0.5 + \\sqrt{0.25 - \\frac{K}{0.9}} = ${(flexHog.z / suppD).toFixed(2)} \\le 0.95`,
        `z = ${(flexHog.z / suppD).toFixed(2)} \\times ${suppD} = ${flexHog.z.toFixed(1)}\\text{ mm}`,
        `A_{st} = \\frac{M}{0.95 f_y z} = \\frac{${mHog.toFixed(1)} \\times 10^6}{0.95 \\times ${fy} \\times ${flexHog.z.toFixed(1)}} = ${flexHog.AstReq}\\text{ mm}^2`,
        `A_{s,\\min} = 0.13\\% b_w h = ${asMinSupp}\\text{ mm}^2 \\implies A_{st,\\text{gov}} = ${asReqSupp}\\text{ mm}^2`,
        `\\text{Provide } ${topBarCount}\\text{Y}${topBarDiam} \\quad (A_{s,\\text{prov}} = ${asProvSupp}\\text{ mm}^2\\text{ Top})`,
        suppSpacingCheck.texLine,
      ],
      output: `Ast = ${asReqSupp} mm²\nProvide ${topBarCount}Y${topBarDiam}\n(As=${asProvSupp}mm²)\ns_clr=${suppSpacingCheck.sClearMm}mm`,
      isCheckPassed: isSuppPass,
    });
  }

  // Pre-calculate per-span and per-support verification models for real-time interrogative UI
  const spanDesigns = spans.map((s, idx) => {
    const sBw = s.width || bw;
    const sSec = s.sectionType || input.sectionType || 'l-beam';
    const sBf = calculateEffectiveFlangeWidth(sSec, sBw, s.length);
    const sBarCount = s.providedBottomBarCount || bottomBarCount;
    const sBarDiam = s.providedBottomBarDiameter || barBottom;
    const sD = s.depth - cover - linkDiam - Math.round(sBarDiam / 2);
    const mSag = gov.maxSpanSaggingMoments[idx];

    const flex = designFlexure(mSag, sBf, sD, fcu, fy);
    const asMin = Math.round(0.0013 * sBw * s.depth);
    const asReq = Math.max(flex.AstReq, asMin);
    const asProv = getMemberAsProvided(sBarCount, sBarDiam);
    const isFlexPass = asProv >= asReq;

    const defl = calculateDeflectionMF(fy, asReq, asProv, mSag, sBf, sD);
    const sBasicRatio = getBeamBasicSpanDepthRatio(sSec, sBw, sBf, numSpans > 1);
    const allowableRatio = Number((sBasicRatio * defl.MF).toFixed(2));
    const actualRatio = Number((s.length / sD).toFixed(2));
    const isDeflPass = actualRatio <= allowableRatio;

    const vMax = gov.maxSpanShearGov[idx];
    const shearStress = (vMax * 1000) / (sBw * sD);
    const maxStressLimit = Math.min(0.8 * Math.sqrt(fcu), 5.0);
    const vc = calculateVc(fcu, asProv, sBw, sD);
    const sLinkDiam = s.providedLinkDiameter || linkDiam;
    const sLinkSpacing = s.providedLinkSpacing || linkSpacing;
    const asvOverSvProv = getLinkAsvOverSv(2, sLinkDiam, sLinkSpacing);

    let asvOverSvReq = 0;
    if (shearStress <= 0.5 * vc || shearStress <= vc + 0.4) {
      asvOverSvReq = (0.4 * sBw) / (0.95 * fyv);
    } else {
      asvOverSvReq = (sBw * (shearStress - vc)) / (0.95 * fyv);
    }
    const maxAllowedSpacing = Math.min(Math.round(0.75 * sD), 300);
    const isShearPass = shearStress <= maxStressLimit && asvOverSvProv >= asvOverSvReq && sLinkSpacing <= maxAllowedSpacing;
    const recLink = suggestEconomicalLinks(asvOverSvReq, maxAllowedSpacing);
    const sBarSpacing = checkBeamBarClearSpacing(sBarCount, sBarDiam, sBw, cover, sLinkDiam);

    return {
      spanIndex: idx,
      spanName: `Span ${String.fromCharCode(65 + idx)}${String.fromCharCode(66 + idx)}`,
      length: s.length,
      bw: sBw,
      depth: s.depth,
      d: sD,
      sectionType: sSec,
      bf: sBf,
      mSag,
      astReq: asReq,
      astProv: asProv,
      barCount: sBarCount,
      barDiameter: sBarDiam,
      isFlexPass,
      barSpacing: sBarSpacing,
      deflection: {
        basicRatio: sBasicRatio,
        actual: actualRatio,
        allowable: allowableRatio,
        isPass: isDeflPass,
        fs: defl.fs,
        mf: defl.MF,
      },
      shear: {
        vMax,
        shearStress,
        maxStressLimit,
        vc,
        asvOverSvReq,
        asvOverSvProv,
        linkDiameter: sLinkDiam,
        linkSpacing: sLinkSpacing,
        maxAllowedSpacing,
        d075: Math.round(0.75 * sD),
        isNominalOnly: shearStress <= vc + 0.4,
        recommendedLink: recLink,
        isPass: isShearPass,
      },
    };
  });

  const supportDesigns = Array.from({ length: numSpans - 1 }).map((_, j) => {
    const suppIdx = j + 1;
    const suppName = `Support ${String.fromCharCode(66 + j)}`;
    const mHog = gov.maxSupportHoggingMoments[suppIdx];
    const suppConf = supportReinforcements?.find((sr) => sr.supportIndex === suppIdx);
    const topBarCount = suppConf?.providedTopBarCount || (j === 0 ? 6 : (j === 1 ? 4 : 5));
    const topBarDiam = suppConf?.providedTopBarDiameter || 12;
    const suppD = h - cover - linkDiam - Math.round(topBarDiam / 2);
    const flexHog = designFlexure(mHog, bw, suppD, fcu, fy);
    const asMinSupp = Math.round(0.0013 * bw * h);
    const asReqSupp = Math.max(flexHog.AstReq, asMinSupp);
    const asProvSupp = getMemberAsProvided(topBarCount, topBarDiam);
    const suppBarSpacing = checkBeamBarClearSpacing(topBarCount, topBarDiam, bw, cover, linkDiam);
    const isPass = asProvSupp >= asReqSupp && suppBarSpacing.isPass;
    return {
      supportIndex: suppIdx,
      supportName: suppName,
      mHog,
      d: suppD,
      astReq: asReqSupp,
      astProv: asProvSupp,
      barCount: topBarCount,
      barDiameter: topBarDiam,
      barSpacing: suppBarSpacing,
      isPass,
    };
  });

  // Single-source-of-truth governing cross-section bar bindings (never hardcode legacy top bars)
  const govSupportDesign =
    supportDesigns.length > 0
      ? supportDesigns.reduce((best, cur) => (cur.mHog > best.mHog ? cur : best), supportDesigns[0])
      : null;
  const govSpanDesign =
    spanDesigns.length > 0
      ? spanDesigns.reduce((best, cur) => (cur.mSag > best.mSag ? cur : best), spanDesigns[0])
      : null;
  const govShearSpanDesign =
    spanDesigns.length > 0
      ? spanDesigns.reduce((best, cur) => (cur.shear.vMax > best.shear.vMax ? cur : best), spanDesigns[0])
      : null;

  const diagTopCount = govSupportDesign ? govSupportDesign.barCount : input.providedTopBarCount;
  const diagTopDiam = govSupportDesign ? govSupportDesign.barDiameter : input.providedTopBarDiameter;
  const diagBotCount = govSpanDesign ? govSpanDesign.barCount : bottomBarCount;
  const diagBotDiam = govSpanDesign ? govSpanDesign.barDiameter : barBottom;
  const diagLinkDiam = govShearSpanDesign ? govShearSpanDesign.shear.linkDiameter : linkDiam;
  const diagLinkSpacing = govShearSpanDesign ? govShearSpanDesign.shear.linkSpacing : linkSpacing;
  const linkGradePrefix = fyv <= 250 ? 'R' : 'Y';
  const governingSectionSummary =
    `Governing Section — Top: ${govSupportDesign ? `${govSupportDesign.supportName} ` : ''}${diagTopCount}Y${diagTopDiam}` +
    ` | Bottom: ${govSpanDesign ? `${govSpanDesign.spanName} ` : ''}${diagBotCount}Y${diagBotDiam}` +
    ` | Links: ${govShearSpanDesign ? `${govShearSpanDesign.spanName} ` : ''}${linkGradePrefix}${diagLinkDiam}@${diagLinkSpacing}`;

  // Summary Verdict
  const hasFails = lines.some((l) => l.isCheckPassed === false);
  const overallPassed = !hasFails;

  return applyVerdictGating({
    title: `Continuous Beam Analysis & Design: ${spans[0]?.name || 'Beam 12'} (${numSpans} Spans)`,
    elementRef: `Beam 12 (${bw}x${h})`,
    lines,
    materials,
    diagramType: 'beam',
    diagramData: {
      spans,
      selectedSpanIndex,
      bw,
      h,
      bf,
      d,
      cover,
      envelope,
      case1,
      case2,
      spanDesigns,
      supportDesigns,
      hardyCross:
        numSpans > 1
          ? {
              jointLabels: Array.from({ length: numSpans + 1 }, (_, i) => String.fromCharCode(65 + i)),
              memberLabels: spans.flatMap((_, i) => {
                const L = String.fromCharCode(65 + i);
                const R = String.fromCharCode(66 + i);
                return [`${L}${R}`, `${R}${L}`];
              }),
              stiffnessK: case1.K_vals,
              distributionFactors: case1.DF,
              fixedEndMoments: case1.FEM,
              rows: case1.rows,
              finalMoments: case1.finalMoments,
              reactions: case1.reactions,
              spanSaggingMoments: case1.spanSaggingMoments,
              spanMidMoments: case1.spanMidMoments,
              supportMoments: case1.supportMoments,
            }
          : undefined,
      maxSupportHogging: Math.max(0, ...gov.maxSupportHoggingMoments),
      maxMidspanSagging: gov.maxSpanSaggingMoments[selectedSpanIndex] ?? 0,
      maxShearV: gov.maxSpanShearGov[selectedSpanIndex] ?? 0,
      providedTopBarCount: diagTopCount,
      providedTopBarDiameter: diagTopDiam,
      providedBottomBarCount: diagBotCount,
      providedBottomBarDiameter: diagBotDiam,
      providedLinkDiameter: diagLinkDiam,
      providedLinkSpacing: diagLinkSpacing,
      linkGradePrefix,
      governingSectionSummary,
      supportReinforcements,
    },
    summaryVerdict: {
      status: overallPassed ? 'PASS' : 'FAIL',
      message: overallPassed
        ? `Continuous beam satisfies BS 8110-1:1997 flexural, deflection, shear links, and support top reinforcement limits across all ${envelope.cases.length} critical load pattern case${envelope.cases.length > 1 ? 's' : ''}.`
        : `One or more checks did not pass. Increase section size or provide heavier reinforcement.`,
    },
  });
}
