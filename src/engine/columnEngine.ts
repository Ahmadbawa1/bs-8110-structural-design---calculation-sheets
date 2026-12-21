/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * BS 8110-1:1997 Multi-Storey Column Design Engines:
 *  - Axial Engine (cl. 3.8.4.3 / 3.8.4.4 + cl. 3.8.3 slenderness)
 *  - Uniaxial Engine (cl. 3.8.2, 3.8.3, 3.8.4.4 + strain compatibility)
 *  - Biaxial Engine (cl. 3.8.2, 3.8.3, 3.8.4.5 + strain compatibility)
 * Supports Braced (Table 3.19, short limit < 15) and Unbraced (Table 3.20, short limit < 10) columns.
 */

import {
  AxialDesignClause,
  CalcLine,
  ColumnDesignCase,
  ColumnFirePeriodHours,
  ColumnInput,
  ColumnStoreyInput,
  ColumnStoreyResult,
  ColumnType,
  FramingBeamInput,
  MaterialProperties,
  SheetCalculationResult,
  UniaxialAxis,
} from '../types/structural';
import { getColumnBeta, getMemberAsProvided } from './bs8110';
import { applyVerdictGating, formatSciLatex } from '../utils/sheetIntegrity';

export interface ColumnBarLayer {
  y: number;        // Distance from compression face (mm)
  fraction: number; // Fraction of total Asc in this layer (sums to 1.0)
}

export interface StrainCompatibilityOutput {
  requiredSteelPct: number;
  minSteelPct: number;
  ascReq: number;
  isSectionAdequate: boolean;
  neutralAxisDepth: number;
  barLayers: ColumnBarLayer[];
  layoutLabel: string;
}

/**
 * Compute perimeter reinforcement layer depths and fractions matching the rendered cross-section
 * (4 corners + symmetric face bars for 6, 8, 10, 12+ bars).
 */
export function getColumnBarLayers(
  barCount: number,
  effH: number,
  dc: number,
  isBendingAboutX: boolean
): { layers: ColumnBarLayer[]; layoutLabel: string; nHoriz: number; nVert: number } {
  const nTotal = Math.max(4, Math.round(barCount));
  const extraBars = Math.max(0, nTotal - 4);
  const extraPerSide = Math.floor(extraBars / 4);
  const extraPerHoriz = Math.ceil((extraBars - 2 * extraPerSide) / 2);
  const nHoriz = 2 + extraPerHoriz; // bars along width b (top & bottom faces)
  const nVert = 2 + extraPerSide;   // bars along depth h (left & right faces)

  const d = Math.max(dc + 1, effH - dc);
  const outerFaceBars = isBendingAboutX ? nHoriz : nVert;
  const midRowCount = isBendingAboutX ? extraPerSide : extraPerHoriz;
  const totalModelBars = 2 * outerFaceBars + 2 * midRowCount;

  const layers: ColumnBarLayer[] = [{ y: dc, fraction: outerFaceBars / totalModelBars }];
  for (let k = 1; k <= midRowCount; k++) {
    const t = k / (midRowCount + 1);
    layers.push({ y: dc + t * (d - dc), fraction: 2 / totalModelBars });
  }
  layers.push({ y: d, fraction: outerFaceBars / totalModelBars });

  const layoutLabel =
    midRowCount === 0
      ? `2-layer (${outerFaceBars} top / ${outerFaceBars} bot)`
      : `${layers.length}-layer perimeter (${outerFaceBars} top / ${midRowCount}×2 mid / ${outerFaceBars} bot)`;

  return { layers, layoutLabel, nHoriz, nVert };
}

/**
 * Evaluate BS 8110-1:1997 Cl. 3.8.4.4 rectangular stress-block (0.45 fcu, depth 0.9x)
 * and multi-layer reinforcement capacity (N_cap, M_cap) at a given neutral axis depth x.
 */
function evaluateSectionCapacityAtX(
  b: number,
  h: number,
  layers: ColumnBarLayer[],
  fcu: number,
  fy: number,
  ascTotal: number,
  x: number
): { nCapKn: number; mCapKnm: number } {
  const Es = 200000;
  const fyd = fy / 1.05; // BS 8110-1:1997 partial safety factor gamma_m = 1.05
  const epsCu = 0.0035;

  const s = Math.min(0.9 * x, h);
  const fcConcrete = 0.45 * fcu * b * s; // N

  let nCapN = fcConcrete;
  let mCapNmm = fcConcrete * (h / 2 - s / 2);

  for (const layer of layers) {
    const eps = epsCu * ((x - layer.y) / x);
    const fs = Math.max(-fyd, Math.min(fyd, eps * Es));
    // Subtract displaced concrete stress when steel layer lies within rectangular stress block (0.9x)
    const fLayerNet = ascTotal * layer.fraction * (fs - (s >= layer.y ? 0.45 * fcu : 0));
    nCapN += fLayerNet;
    mCapNmm += fLayerNet * (h / 2 - layer.y);
  }

  return {
    nCapKn: nCapN / 1000,
    mCapKnm: Math.max(0, mCapNmm / 1e6),
  };
}

/**
 * Check whether a given steel percentage (100 * Asc / (b * h)) safely resists (nTargetKn, mTargetKnm).
 */
function canPercentageResistLoad(
  b: number,
  h: number,
  layers: ColumnBarLayer[],
  fcu: number,
  fy: number,
  pct: number,
  nTargetKn: number,
  mTargetKnm: number
): { adequate: boolean; xFound: number } {
  const ascTotal = (pct / 100) * b * h;
  const maxX = 50 * h;
  const squash = evaluateSectionCapacityAtX(b, h, layers, fcu, fy, ascTotal, maxX);
  if (nTargetKn > squash.nCapKn) {
    return { adequate: false, xFound: maxX };
  }

  const minCap = evaluateSectionCapacityAtX(b, h, layers, fcu, fy, ascTotal, 0.001);
  if (nTargetKn <= minCap.nCapKn) {
    return { adequate: minCap.mCapKnm >= mTargetKnm, xFound: 0.001 };
  }

  let lo = 0.001;
  let hi = maxX;
  for (let iter = 0; iter < 42; iter++) {
    const mid = 0.5 * (lo + hi);
    const { nCapKn } = evaluateSectionCapacityAtX(b, h, layers, fcu, fy, ascTotal, mid);
    if (nCapKn < nTargetKn) lo = mid;
    else hi = mid;
  }

  const xStar = 0.5 * (lo + hi);
  const { mCapKnm } = evaluateSectionCapacityAtX(b, h, layers, fcu, fy, ascTotal, xStar);
  return { adequate: mCapKnm >= mTargetKnm, xFound: xStar };
}

/**
 * BS 8110-1:1997 Cl. 3.8.4.4 & Part 3 Chart Replica:
 * Finds exact required 100 * Asc / (b * h) bounded below by Table 3.25 minimum steel (0.4% for all grades)
 * and capped at 6.0% (cl. 3.12.6.1), accounting for multi-layer perimeter bars.
 */
export function solveColumnStrainCompatibility(
  b: number,
  h: number,
  dc: number,
  fcu: number,
  fy: number,
  nKn: number,
  mKnm: number,
  barCount: number = 4,
  isBendingAboutX: boolean = true
): StrainCompatibilityOutput {
  const minSteelPct = 0.4; // BS 8110-1:1997 Table 3.25 (0.4% of gross area for all column grades)
  const maxSteelPct = 6.0; // BS 8110-1:1997 cl. 3.12.6.1
  const { layers, layoutLabel } = getColumnBarLayers(barCount, h, dc, isBendingAboutX);

  const checkMin = canPercentageResistLoad(b, h, layers, fcu, fy, minSteelPct, nKn, mKnm);
  if (checkMin.adequate) {
    return {
      requiredSteelPct: minSteelPct,
      minSteelPct,
      ascReq: Math.ceil((minSteelPct / 100) * b * h),
      isSectionAdequate: true,
      neutralAxisDepth: checkMin.xFound,
      barLayers: layers,
      layoutLabel,
    };
  }

  const checkMax = canPercentageResistLoad(b, h, layers, fcu, fy, maxSteelPct, nKn, mKnm);
  if (!checkMax.adequate) {
    return {
      requiredSteelPct: maxSteelPct,
      minSteelPct,
      ascReq: Math.round((maxSteelPct / 100) * b * h),
      isSectionAdequate: false,
      neutralAxisDepth: checkMax.xFound,
      barLayers: layers,
      layoutLabel,
    };
  }

  let lo = minSteelPct;
  let hi = maxSteelPct;
  let xFinal = checkMax.xFound;

  for (let iter = 0; iter < 32; iter++) {
    const mid = 0.5 * (lo + hi);
    const res = canPercentageResistLoad(b, h, layers, fcu, fy, mid, nKn, mKnm);
    if (res.adequate) {
      hi = mid;
      xFinal = res.xFound;
    } else {
      lo = mid;
    }
  }

  const exactPct = Math.max(minSteelPct, hi);
  const ascReq = Math.ceil((exactPct / 100) * b * h);
  const requiredSteelPct = Number(((ascReq / (b * h)) * 100).toFixed(2));
  return {
    requiredSteelPct,
    minSteelPct,
    ascReq,
    isSectionAdequate: true,
    neutralAxisDepth: xFinal,
    barLayers: layers,
    layoutLabel,
  };
}

interface ComputedBeamMetrics {
  beam: FramingBeamInput;
  spanM: number;
  bM: number;
  hM: number;
  hasSeparateGkQk: boolean;
  wMax: number;
  wMin: number;
  reactionGk: number;
  reactionQk: number;
  reactionKn: number;
  femKnm: number;
  femMinKnm: number;
  iM4: number;
  kM3: number;
  kFullM3: number; // Full I/L used for BS 8110-2 Cl. 2.5 alpha_c stiffness ratios
}

interface Pass1StoreyData {
  storey: ColumnStoreyInput;
  idx: number;
  b: number;
  h: number;
  L: number;
  bM: number;
  hM: number;
  LM: number;
  colSelfWeight: number;
  iColX: number;
  iColY: number;
  kColX: number;
  kColY: number;
  beamMetricsX: ComputedBeamMetrics[];
  beamMetricsY: ComputedBeamMetrics[];
  beamAxialLoad: number;
  directAxialLoadKn: number;
  unbalX: { unbalanced: number; formulaText: string; isPatternLoaded: boolean };
  unbalY: { unbalanced: number; formulaText: string; isPatternLoaded: boolean };
  loadFromAbove: number;
  unreducedLoadFromAbove: number;
  unreducedCumulativeN: number;
  cumulativeQk: number;
  imposedReductionPct: number;
  imposedReductionKn: number;
  designAxialLoadN: number;
}

interface JointDistributionData {
  kUpperX: number;
  kUpperY: number;
  kLowerX: number;
  kLowerY: number;
  sumKbX: number;
  sumKbY: number;
  sumKbFullX: number;
  sumKbFullY: number;
  sumKx: number;
  sumKy: number;
  dfLowerX: number;
  dfLowerY: number;
  dfUpperX: number;
  dfUpperY: number;
  mTopX: number;
  mTopY: number;
  mToUpperColBotX: number;
  mToUpperColBotY: number;
}

interface SlendernessMetrics {
  betaEx: number;
  betaEy: number;
  autoBetaUsed: boolean;
  alphaC1X: number;
  alphaC2X: number;
  alphaC1Y: number;
  alphaC2Y: number;
  lex: number;
  ley: number;
  slendernessX: number;
  slendernessY: number;
  slendernessLimit: number;
  isSlenderX: boolean;
  isSlenderY: boolean;
  isShort: boolean;
  isClearHeightOk: boolean;
  betaAx: number;
  betaAy: number;
  auX: number;
  auY: number;
  mAddX: number;
  mAddY: number;
}

function computeBeamMetrics(beam: FramingBeamInput, beamFactor: number): ComputedBeamMetrics {
  const bM = Math.max(beam.width, 50) / 1000;
  const hM = Math.max(beam.depth, 50) / 1000;
  const spanM = Math.max(beam.spanLength, 100) / 1000;
  const hasSeparateGkQk = beam.loadGk !== undefined || beam.loadQk !== undefined;
  const gk = hasSeparateGkQk ? Math.max(0, beam.loadGk || 0) : 0;
  const qk = hasSeparateGkQk ? Math.max(0, beam.loadQk || 0) : 0;
  const wMax = hasSeparateGkQk ? 1.4 * gk + 1.6 * qk : Math.max(beam.loadW, 0);
  const wMin = hasSeparateGkQk ? 1.0 * gk : wMax;

  const reactionGk = (gk * spanM) / 2;
  const reactionQk = (qk * spanM) / 2;
  const reactionKn = (wMax * spanM) / 2;
  const femKnm = (wMax * spanM * spanM) / 12;
  const femMinKnm = (wMin * spanM * spanM) / 12;
  const iM4 = (bM * Math.pow(hM, 3)) / 12;
  const kFullM3 = iM4 / spanM;
  const kM3 = beamFactor * kFullM3;

  return {
    beam,
    spanM,
    bM,
    hM,
    hasSeparateGkQk,
    wMax,
    wMin,
    reactionGk,
    reactionQk,
    reactionKn,
    femKnm,
    femMinKnm,
    iM4,
    kM3,
    kFullM3,
  };
}

function getUnbalancedFem(metrics: ComputedBeamMetrics[]): {
  unbalanced: number;
  formulaText: string;
  isPatternLoaded: boolean;
} {
  if (metrics.length === 0) {
    return { unbalanced: 0, formulaText: '0', isPatternLoaded: false };
  }
  if (metrics.length === 1) {
    return {
      unbalanced: metrics[0].femKnm,
      formulaText: `${metrics[0].femKnm.toFixed(2)}`,
      isPatternLoaded: false,
    };
  }
  let leftMax = 0;
  let leftMin = 0;
  let rightMax = 0;
  let rightMin = 0;
  let hasPattern = false;
  metrics.forEach((m, idx) => {
    if (m.hasSeparateGkQk && Math.abs(m.femKnm - m.femMinKnm) > 1e-6) hasPattern = true;
    if (idx % 2 === 0) {
      leftMax += m.femKnm;
      leftMin += m.femMinKnm;
    } else {
      rightMax += m.femKnm;
      rightMin += m.femMinKnm;
    }
  });
  // BS 8110 cl. 3.2.1.2.2 pattern loading: max(|Max_left - Min_right|, |Min_left - Max_right|)
  const patA = Math.abs(leftMax - rightMin);
  const patB = Math.abs(leftMin - rightMax);
  const unbal = Math.max(patA, patB);
  const formulaText = hasPattern
    ? `\\max(|${leftMax.toFixed(2)} - ${rightMin.toFixed(2)}|,\\; |${leftMin.toFixed(2)} - ${rightMax.toFixed(2)}|) = ${unbal.toFixed(2)}`
    : `|${leftMax.toFixed(2)} - ${rightMax.toFixed(2)}| = ${unbal.toFixed(2)}`;
  return {
    unbalanced: unbal,
    formulaText,
    isPatternLoaded: hasPattern,
  };
}

function getBs6399ImposedReductionPct(floorsSupported: number): number {
  if (floorsSupported <= 1) return 0;
  if (floorsSupported === 2) return 10;
  if (floorsSupported === 3) return 20;
  if (floorsSupported === 4) return 30;
  if (floorsSupported <= 10) return 40;
  return 50;
}

function formatSci(val: number): string {
  return formatSciLatex(val, 2);
}

function computePass1TopDown(
  storeys: ColumnStoreyInput[],
  beamFactor: number,
  enableImposedReduction: boolean = false
): Pass1StoreyData[] {
  const pass1: Pass1StoreyData[] = storeys.map((st, idx) => {
    const b = Math.max(st.b, 100);
    const h = Math.max(st.h, 100);
    const L = Math.max(st.clearHeight, 500);
    const bM = b / 1000;
    const hM = h / 1000;
    const LM = L / 1000;

    const colSelfWeight = bM * hM * LM * 24 * 1.4; // Factored concrete SW = b*h*L*24*1.4
    const iColX = (bM * Math.pow(hM, 3)) / 12;
    const iColY = (hM * Math.pow(bM, 3)) / 12;
    const kColX = iColX / LM;
    const kColY = iColY / LM;

    const beamMetricsX = (st.beamsX || []).map((bm) => computeBeamMetrics(bm, beamFactor));
    const beamMetricsY = (st.beamsY || []).map((bm) => computeBeamMetrics(bm, beamFactor));

    const beamReactionX = beamMetricsX.reduce((s, m) => s + m.reactionKn, 0);
    const beamReactionY = beamMetricsY.reduce((s, m) => s + m.reactionKn, 0);
    const beamAxialLoad = beamReactionX + beamReactionY;
    const directAxialLoadKn = Math.max(0, st.directAxialLoadKn || 0);

    const unbalX = getUnbalancedFem(beamMetricsX);
    const unbalY = getUnbalancedFem(beamMetricsY);

    return {
      storey: st,
      idx,
      b,
      h,
      L,
      bM,
      hM,
      LM,
      colSelfWeight,
      iColX,
      iColY,
      kColX,
      kColY,
      beamMetricsX,
      beamMetricsY,
      beamAxialLoad,
      directAxialLoadKn,
      unbalX,
      unbalY,
      loadFromAbove: 0,
      unreducedLoadFromAbove: 0,
      unreducedCumulativeN: 0,
      cumulativeQk: 0,
      imposedReductionPct: 0,
      imposedReductionKn: 0,
      designAxialLoadN: 0,
    };
  });

  // Top-down cumulative axial load buildup (with optional BS 6399-1 multi-storey Qk reduction)
  let unreducedCumul = 0;
  let cumulQk = 0;
  for (let i = 0; i < pass1.length; i++) {
    const floorQk =
      pass1[i].beamMetricsX.reduce((s, m) => s + m.reactionQk, 0) +
      pass1[i].beamMetricsY.reduce((s, m) => s + m.reactionQk, 0);
    pass1[i].loadFromAbove = i === 0 ? 0 : pass1[i - 1].designAxialLoadN;
    pass1[i].unreducedLoadFromAbove = unreducedCumul;
    unreducedCumul += pass1[i].beamAxialLoad + pass1[i].directAxialLoadKn + pass1[i].colSelfWeight;
    pass1[i].unreducedCumulativeN = unreducedCumul;
    cumulQk += floorQk;
    pass1[i].cumulativeQk = cumulQk;

    const redPct = enableImposedReduction && cumulQk > 0 ? getBs6399ImposedReductionPct(i + 1) : 0;
    const redKn = 1.6 * cumulQk * (redPct / 100);
    pass1[i].imposedReductionPct = redPct;
    pass1[i].imposedReductionKn = redKn;
    pass1[i].designAxialLoadN = Math.max(0, unreducedCumul - redKn);
  }

  return pass1;
}

function computePass2JointDistribution(pass1: Pass1StoreyData[]): JointDistributionData[] {
  return pass1.map((p, j) => {
    const kUpperX = j > 0 ? pass1[j - 1].kColX : 0;
    const kUpperY = j > 0 ? pass1[j - 1].kColY : 0;
    const kLowerX = p.kColX;
    const kLowerY = p.kColY;

    const sumKbX = p.beamMetricsX.reduce((s, m) => s + m.kM3, 0);
    const sumKbY = p.beamMetricsY.reduce((s, m) => s + m.kM3, 0);
    const sumKbFullX = p.beamMetricsX.reduce((s, m) => s + m.kFullM3, 0);
    const sumKbFullY = p.beamMetricsY.reduce((s, m) => s + m.kFullM3, 0);

    const sumKx = kUpperX + kLowerX + sumKbX;
    const sumKy = kUpperY + kLowerY + sumKbY;

    const dfLowerX = sumKx > 0 ? kLowerX / sumKx : 0;
    const dfLowerY = sumKy > 0 ? kLowerY / sumKy : 0;
    const dfUpperX = j > 0 && sumKx > 0 ? kUpperX / sumKx : 0;
    const dfUpperY = j > 0 && sumKy > 0 ? kUpperY / sumKy : 0;

    const mTopX = p.unbalX.unbalanced * dfLowerX;
    const mTopY = p.unbalY.unbalanced * dfLowerY;
    const mToUpperColBotX = p.unbalX.unbalanced * dfUpperX;
    const mToUpperColBotY = p.unbalY.unbalanced * dfUpperY;

    return {
      kUpperX,
      kUpperY,
      kLowerX,
      kLowerY,
      sumKbX,
      sumKbY,
      sumKbFullX,
      sumKbFullY,
      sumKx,
      sumKy,
      dfLowerX,
      dfLowerY,
      dfUpperX,
      dfUpperY,
      mTopX,
      mTopY,
      mToUpperColBotX,
      mToUpperColBotY,
    };
  });
}

function computeAutoBetaFromAlphaC(a1: number, a2: number, columnType: ColumnType): number {
  const aMin = Math.min(a1, a2);
  if (columnType === 'braced') {
    return Math.min(0.7 + 0.05 * (a1 + a2), 0.85 + 0.05 * aMin, 1.0);
  }
  return Math.min(1.0 + 0.15 * (a1 + a2), 2.0 + 0.3 * aMin);
}

function computeSlenderness(
  p: Pass1StoreyData,
  columnType: ColumnType,
  input: ColumnInput,
  jointDistributions?: JointDistributionData[]
): SlendernessMetrics {
  const defaultBeta = columnType === 'braced' ? 0.85 : 1.2;
  let betaEx = input.effectiveHeightRatioX ?? defaultBeta;
  let betaEy = input.effectiveHeightRatioY ?? defaultBeta;
  let autoBetaUsed = false;
  let alphaC1X = 0;
  let alphaC2X = 0;
  let alphaC1Y = 0;
  let alphaC2Y = 0;

  // BS 8110-2:1985 Cl. 2.5 rigorous effective height from joint stiffness ratios alpha_c
  if (input.autoEffectiveHeight && jointDistributions && jointDistributions[p.idx]) {
    autoBetaUsed = true;
    const topJd = jointDistributions[p.idx];
    const botJd = jointDistributions[p.idx + 1];
    alphaC1X = topJd.sumKbFullX > 0 ? Math.min(10, (topJd.kUpperX + topJd.kLowerX) / topJd.sumKbFullX) : 10;
    alphaC2X = botJd
      ? botJd.sumKbFullX > 0
        ? Math.min(10, (botJd.kUpperX + botJd.kLowerX) / botJd.sumKbFullX)
        : 10
      : 1.0; // Fixed foundation base per BS 8110-2 Cl. 2.5.4
    alphaC1Y = topJd.sumKbFullY > 0 ? Math.min(10, (topJd.kUpperY + topJd.kLowerY) / topJd.sumKbFullY) : 10;
    alphaC2Y = botJd
      ? botJd.sumKbFullY > 0
        ? Math.min(10, (botJd.kUpperY + botJd.kLowerY) / botJd.sumKbFullY)
        : 10
      : 1.0;
    betaEx = Number(computeAutoBetaFromAlphaC(alphaC1X, alphaC2X, columnType).toFixed(3));
    betaEy = Number(computeAutoBetaFromAlphaC(alphaC1Y, alphaC2Y, columnType).toFixed(3));
  }

  const lex = betaEx * p.L;
  const ley = betaEy * p.L;
  const slendernessX = lex / p.h;
  const slendernessY = ley / p.b;
  const slendernessLimit = columnType === 'braced' ? 15 : 10; // BS 8110-1:1997 cl. 3.8.1.3

  const isSlenderX = slendernessX >= slendernessLimit;
  const isSlenderY = slendernessY >= slendernessLimit;
  const isShort = !isSlenderX && !isSlenderY;
  const isClearHeightOk = p.L <= 60 * Math.min(p.b, p.h); // BS 8110-1:1997 cl. 3.8.1.7

  // BS 8110-1:1997 cl. 3.8.3.1 (K = 1.0 conservatively)
  const betaAx = isSlenderX ? (slendernessX * slendernessX) / 2000 : 0;
  const betaAy = isSlenderY ? (slendernessY * slendernessY) / 2000 : 0;
  const auX = isSlenderX ? betaAx * 1.0 * p.h : 0; // mm
  const auY = isSlenderY ? betaAy * 1.0 * p.b : 0; // mm
  const mAddX = (p.designAxialLoadN * auX) / 1000; // kNm
  const mAddY = (p.designAxialLoadN * auY) / 1000; // kNm

  return {
    betaEx,
    betaEy,
    autoBetaUsed,
    alphaC1X,
    alphaC2X,
    alphaC1Y,
    alphaC2Y,
    lex,
    ley,
    slendernessX,
    slendernessY,
    slendernessLimit,
    isSlenderX,
    isSlenderY,
    isShort,
    isClearHeightOk,
    betaAx,
    betaAy,
    auX,
    auY,
    mAddX,
    mAddY,
  };
}

function combineEndMomentsWithSlenderness(
  mTop: number,
  mBot: number,
  mMin: number,
  mAdd: number,
  columnType: ColumnType,
  isSlender: boolean
): { m1: number; m2: number; mComb: number; designM: number; formulaLatex: string } {
  const m1 = Math.min(mTop, mBot);
  const m2 = Math.max(mTop, mBot);

  if (columnType === 'braced') {
    if (!isSlender) {
      // BS 8110-1:1997: Short braced columns are designed for the maximum end moment M2 (not reduced to 0.4M1 + 0.6M2)
      const mComb = m2;
      const designM = Math.max(mComb, mMin);
      return {
        m1,
        m2,
        mComb,
        designM,
        formulaLatex: `M_2 = \\max(M_{\\text{top}},\\; M_{\\text{bot}}) = \\max(${mTop.toFixed(2)},\\; ${mBot.toFixed(2)}) = ${mComb.toFixed(2)}\\text{ kNm}`,
      };
    } else {
      const mi = Math.max(0.4 * m1 + 0.6 * m2, 0.4 * m2);
      const mComb = Math.max(m2, mi + mAdd, m1 + 0.5 * mAdd);
      const designM = Math.max(mComb, mMin);
      return {
        m1,
        m2,
        mComb,
        designM,
        formulaLatex: `\\max(M_2,\\; M_i + M_{\\text{add}},\\; M_1 + 0.5 M_{\\text{add}}) = \\max(${m2.toFixed(2)},\\; ${mi.toFixed(2)} + ${mAdd.toFixed(2)},\\; ${m1.toFixed(2)} + ${(0.5 * mAdd).toFixed(2)}) = ${mComb.toFixed(2)}\\text{ kNm}`,
      };
    }
  } else {
    // Unbraced column (BS 8110 cl. 3.8.3.6)
    const mComb = isSlender ? m2 + mAdd : m2;
    const designM = Math.max(mComb, mMin);
    return {
      m1,
      m2,
      mComb,
      designM,
      formulaLatex: isSlender
        ? `M_2 + M_{\\text{add}} = ${m2.toFixed(2)} + ${mAdd.toFixed(2)} = ${mComb.toFixed(2)}\\text{ kNm}`
        : `M_2 = \\max(M_{\\text{top}}, M_{\\text{bot}}) = ${mComb.toFixed(2)}\\text{ kNm}`,
    };
  }
}

function buildAxialLoadCalcLine(p: Pass1StoreyData): CalcLine {
  const axialCalcLines: string[] = [
    `\\text{1. Axial Load (N) — Cumulative Top-Down:}`,
    `N_{sw} = b \\times h \\times L \\times 24 \\times 1.4 = ${p.bM.toFixed(3)} \\times ${p.hM.toFixed(3)} \\times ${p.LM.toFixed(2)} \\times 24 \\times 1.4 = ${p.colSelfWeight.toFixed(2)}\\text{ kN}`,
    `N_{\\text{above}} = ${p.loadFromAbove.toFixed(2)}\\text{ kN}`,
  ];
  p.beamMetricsX.forEach((bm) => {
    axialCalcLines.push(
      bm.hasSeparateGkQk
        ? `\\text{X-Beam } (\\text{${bm.beam.label}}): w_{\\max} = 1.4(${(bm.beam.loadGk || 0).toFixed(1)}) + 1.6(${(bm.beam.loadQk || 0).toFixed(1)}) = ${bm.wMax.toFixed(2)}\\text{ kN/m} \\implies R = ${bm.reactionKn.toFixed(2)}\\text{ kN}`
        : `\\text{X-Beam } (\\text{${bm.beam.label}}): R = \\frac{w L}{2} = \\frac{${bm.wMax.toFixed(2)} \\times ${bm.spanM.toFixed(2)}}{2} = ${bm.reactionKn.toFixed(2)}\\text{ kN}`
    );
  });
  p.beamMetricsY.forEach((bm) => {
    axialCalcLines.push(
      bm.hasSeparateGkQk
        ? `\\text{Y-Beam } (\\text{${bm.beam.label}}): w_{\\max} = 1.4(${(bm.beam.loadGk || 0).toFixed(1)}) + 1.6(${(bm.beam.loadQk || 0).toFixed(1)}) = ${bm.wMax.toFixed(2)}\\text{ kN/m} \\implies R = ${bm.reactionKn.toFixed(2)}\\text{ kN}`
        : `\\text{Y-Beam } (\\text{${bm.beam.label}}): R = \\frac{w L}{2} = \\frac{${bm.wMax.toFixed(2)} \\times ${bm.spanM.toFixed(2)}}{2} = ${bm.reactionKn.toFixed(2)}\\text{ kN}`
    );
  });
  if (p.directAxialLoadKn > 0) {
    axialCalcLines.push(`N_{\\text{direct}} = ${p.directAxialLoadKn.toFixed(2)}\\text{ kN}`);
  }
  if (p.imposedReductionPct > 0) {
    axialCalcLines.push(
      `N_{\\text{unred}} = ${p.unreducedLoadFromAbove.toFixed(2)} + ${p.beamAxialLoad.toFixed(2)}${p.directAxialLoadKn > 0 ? ` + ${p.directAxialLoadKn.toFixed(2)}` : ''} + ${p.colSelfWeight.toFixed(2)} = ${p.unreducedCumulativeN.toFixed(2)}\\text{ kN}`,
      `\\text{BS 6399-1 Imposed Reduction (${p.idx + 1} floors): } ${p.imposedReductionPct}\\% \\times 1.6(${p.cumulativeQk.toFixed(1)}) = -${p.imposedReductionKn.toFixed(2)}\\text{ kN}`,
      `N = ${p.unreducedCumulativeN.toFixed(2)} - ${p.imposedReductionKn.toFixed(2)} = ${p.designAxialLoadN.toFixed(2)}\\text{ kN}`
    );
  } else {
    axialCalcLines.push(
      `N = ${p.loadFromAbove.toFixed(2)} + ${p.beamAxialLoad.toFixed(2)}${p.directAxialLoadKn > 0 ? ` + ${p.directAxialLoadKn.toFixed(2)}` : ''} + ${p.colSelfWeight.toFixed(2)} = ${p.designAxialLoadN.toFixed(2)}\\text{ kN}`
    );
  }

  return {
    ref: p.imposedReductionPct > 0 ? 'cl. 2.4.1.2\nBS 6399-1' : 'cl. 2.4.1.2\ncl. 3.8',
    calc: axialCalcLines,
    output: `N = ${p.designAxialLoadN.toFixed(1)} kN${p.imposedReductionPct > 0 ? `\n(-${p.imposedReductionPct}% Qk)` : ''}`,
  };
}

function buildSlendernessCalcLine(
  p: Pass1StoreyData,
  sl: SlendernessMetrics,
  columnType: ColumnType,
  stepNum: number
): CalcLine {
  const typeLabel = columnType === 'braced' ? 'Braced' : 'Unbraced';
  const tableRef = sl.autoBetaUsed ? 'Part 2 cl. 2.5' : columnType === 'braced' ? 'Table 3.19' : 'Table 3.20';
  const calcLines: string[] = [
    `\\text{${stepNum}. Slenderness Classification (${typeLabel} Column, Limit } < ${sl.slendernessLimit}\\text{):}`,
  ];
  if (sl.autoBetaUsed) {
    calcLines.push(
      `\\text{Auto } \\beta_e\\text{ (BS 8110-2 cl. 2.5): } \\alpha_{c1,x} = ${sl.alphaC1X.toFixed(2)},\\; \\alpha_{c2,x} = ${sl.alphaC2X.toFixed(2)} \\implies \\beta_{ex} = ${sl.betaEx.toFixed(3)};\\quad \\alpha_{c1,y} = ${sl.alphaC1Y.toFixed(2)},\\; \\alpha_{c2,y} = ${sl.alphaC2Y.toFixed(2)} \\implies \\beta_{ey} = ${sl.betaEy.toFixed(3)}`
    );
  }
  calcLines.push(
    `l_{ex} = \\beta_{ex} L = ${sl.betaEx.toFixed(3)} \\times ${p.L} = ${sl.lex.toFixed(0)}\\text{ mm},\\quad \\frac{l_{ex}}{h} = \\frac{${sl.lex.toFixed(0)}}{${p.h}} = ${sl.slendernessX.toFixed(2)}\\; (${sl.isSlenderX ? `\\ge ${sl.slendernessLimit}\\text{ Slender}` : `< ${sl.slendernessLimit}\\text{ Short}`})`,
    `l_{ey} = \\beta_{ey} L = ${sl.betaEy.toFixed(3)} \\times ${p.L} = ${sl.ley.toFixed(0)}\\text{ mm},\\quad \\frac{l_{ey}}{b} = \\frac{${sl.ley.toFixed(0)}}{${p.b}} = ${sl.slendernessY.toFixed(2)}\\; (${sl.isSlenderY ? `\\ge ${sl.slendernessLimit}\\text{ Slender}` : `< ${sl.slendernessLimit}\\text{ Short}`})`,
    `\\text{Clear Height Check: } L = ${p.L}\\text{ mm} ${sl.isClearHeightOk ? '\\le' : '>'} 60\\min(b, h) = ${60 * Math.min(p.b, p.h)}\\text{ mm}`
  );

  if (sl.isSlenderX) {
    calcLines.push(
      `\\beta_{ax} = \\frac{1}{2000}\\left(${sl.slendernessX.toFixed(2)}\\right)^2 = ${sl.betaAx.toFixed(4)},\\quad a_{ux} = ${sl.betaAx.toFixed(4)} \\times 1.0 \\times ${p.h} = ${sl.auX.toFixed(2)}\\text{ mm} \\implies M_{\\text{add},x} = \\frac{${p.designAxialLoadN.toFixed(1)} \\times ${sl.auX.toFixed(2)}}{1000} = ${sl.mAddX.toFixed(2)}\\text{ kNm}`
    );
  }
  if (sl.isSlenderY) {
    calcLines.push(
      `\\beta_{ay} = \\frac{1}{2000}\\left(${sl.slendernessY.toFixed(2)}\\right)^2 = ${sl.betaAy.toFixed(4)},\\quad a_{uy} = ${sl.betaAy.toFixed(4)} \\times 1.0 \\times ${p.b} = ${sl.auY.toFixed(2)}\\text{ mm} \\implies M_{\\text{add},y} = \\frac{${p.designAxialLoadN.toFixed(1)} \\times ${sl.auY.toFixed(2)}}{1000} = ${sl.mAddY.toFixed(2)}\\text{ kNm}`
    );
  }

  return {
    ref: `cl. 3.8.1.3\n${tableRef}${!sl.isShort ? '\ncl. 3.8.3.1' : ''}`,
    calc: calcLines,
    output: `${sl.isShort ? 'Short' : 'Slender'} ${typeLabel}\nlex/h = ${sl.slendernessX.toFixed(1)}\nley/b = ${sl.slendernessY.toFixed(1)}${!sl.isShort ? `\nMadd = ${Math.max(sl.mAddX, sl.mAddY).toFixed(2)} kNm` : ''}`,
    isCheckPassed: sl.isClearHeightOk,
  };
}

function buildColumnShearCalcLine(
  p: Pass1StoreyData,
  st: ColumnStoreyInput,
  materials: MaterialProperties,
  effB: number,
  effH: number,
  dc: number,
  mTopGov: number,
  mBotGov: number,
  designMGov: number,
  ascProv: number,
  tensionFraction: number,
  stepNum: number
): {
  line: CalcLine;
  shearForceV: number;
  shearStressV: number;
  shearStressVcPrime: number;
  isShearPass: boolean;
} {
  const { fcu, fyv } = materials;
  const d = Math.max(20, effH - dc);
  // Conservative storey shear force assuming double-curvature end moments across clear height L
  const shearForceV = p.LM > 0 ? (mTopGov + mBotGov) / p.LM : 0; // kN
  const v = (shearForceV * 1e3) / (effB * d); // N/mm²
  const vMax = Math.min(0.8 * Math.sqrt(fcu), 5.0);
  const mOverNMm = p.designAxialLoadN > 0 ? (designMGov * 1e3) / p.designAxialLoadN : Infinity;
  const limit06h = 0.6 * effH;

  // BS 8110-1:1997 Cl. 3.4.5.12 enhanced concrete shear stress vc'
  const asTension = Math.max(1, ascProv * tensionFraction);
  const steelPct = Math.min(3.0, Math.max(0.15, (100 * asTension) / (effB * d)));
  const depthFactor = Math.max(0.67, Math.pow(400 / d, 0.25));
  const fcuEff = Math.min(40, fcu);
  const vc = (0.79 / 1.25) * Math.pow(steelPct, 1 / 3) * depthFactor * Math.pow(fcuEff / 25, 1 / 3);
  const vhOverM = designMGov > 0 ? Math.min(1.0, (shearForceV * effH) / (designMGov * 1000)) : 1.0;
  const axialStress = (p.designAxialLoadN * 1e3) / (p.b * p.h);
  const vcPrime = vc + 0.6 * axialStress * vhOverM;

  const asvProv2Leg = 2 * (Math.PI / 4) * st.providedLinkDiameter * st.providedLinkDiameter;
  const asvOverSvProv = st.providedLinkSpacing > 0 ? asvProv2Leg / st.providedLinkSpacing : 0;
  const asvOverSvReq = v > vcPrime ? (effB * (v - vcPrime)) / (0.95 * fyv) : 0;

  let isShearPass = v <= vMax;
  const calcLines: string[] = [
    `\\text{${stepNum}. Column Shear Check (BS 8110 cl. 3.8.4.6 \\& cl. 3.4.5.12):}`,
    `V = \\frac{M_{\\text{top}} + M_{\\text{bot}}}{L} = \\frac{${mTopGov.toFixed(2)} + ${mBotGov.toFixed(2)}}{${p.LM.toFixed(2)}} = ${shearForceV.toFixed(2)}\\text{ kN}`,
    `v = \\frac{V \\times 10^3}{b_v d} = \\frac{${shearForceV.toFixed(2)} \\times 10^3}{${effB} \\times ${d.toFixed(1)}} = ${v.toFixed(2)}\\text{ N/mm}^2 ${v <= vMax ? '\\le' : '>'} v_{\\max} = \\min(0.8\\sqrt{${fcu}}, 5.0) = ${vMax.toFixed(2)}\\text{ N/mm}^2`,
    `\\frac{M}{N} = ${Number.isFinite(mOverNMm) ? mOverNMm.toFixed(1) : '\\infty'}\\text{ mm}\\; ${mOverNMm <= limit06h ? '\\le' : '>'} \\; 0.6 h = ${limit06h.toFixed(1)}\\text{ mm}`,
  ];

  let outputText = `V = ${shearForceV.toFixed(1)} kN\nv = ${v.toFixed(2)} N/mm²\n`;

  if (v > vMax) {
    isShearPass = false;
    calcLines.push(`\\text{FAIL: } v = ${v.toFixed(2)} > v_{\\max} = ${vMax.toFixed(2)}\\text{ N/mm}^2\\text{ — increase column section!}`);
    outputText += `FAIL (v > vmax)`;
  } else if (mOverNMm <= limit06h) {
    isShearPass = true;
    calcLines.push(
      `\\text{Per cl. 3.8.4.6: } M/N \\le 0.6h\\text{ and } v \\le v_{\\max} \\implies \\text{No shear reinforcement check required (nominal links OK)}`
    );
    outputText += `M/N <= 0.6h\nShear OK`;
  } else {
    calcLines.push(
      `\\frac{100 A_s}{b_v d} = ${steelPct.toFixed(2)}\\%,\\quad v_c = ${vc.toFixed(2)}\\text{ N/mm}^2,\\quad \\frac{N}{A_c} = ${axialStress.toFixed(2)}\\text{ N/mm}^2,\\quad \\frac{V h}{M} = ${vhOverM.toFixed(2)}`,
      `v_c' = v_c + 0.6 \\frac{N}{A_c}\\frac{V h}{M} = ${vc.toFixed(2)} + 0.6(${axialStress.toFixed(2)})(${vhOverM.toFixed(2)}) = ${vcPrime.toFixed(2)}\\text{ N/mm}^2`
    );
    if (v <= vcPrime) {
      isShearPass = true;
      calcLines.push(`v = ${v.toFixed(2)} \\le v_c' = ${vcPrime.toFixed(2)}\\text{ N/mm}^2 \\implies \\text{Concrete shear capacity adequate (nominal links OK)}`);
      outputText += `vc' = ${vcPrime.toFixed(2)}\nShear OK`;
    } else {
      isShearPass = asvOverSvProv >= asvOverSvReq;
      calcLines.push(
        `\\left(\\frac{A_{sv}}{s_v}\\right)_{\\text{req}} = \\frac{b_v(v - v_c')}{0.95 f_{yv}} = \\frac{${effB}(${v.toFixed(2)} - ${vcPrime.toFixed(2)})}{0.95 \\times ${fyv}} = ${asvOverSvReq.toFixed(3)}\\text{ mm}^2/\\text{mm}\\; \\text{vs Prov (2-leg)} = ${asvOverSvProv.toFixed(3)}\\text{ mm}^2/\\text{mm}`
      );
      outputText += isShearPass ? `Links OK` : `FAIL (Links)`;
    }
  }

  return {
    line: {
      ref: 'cl. 3.8.4.6\ncl. 3.4.5.12',
      calc: calcLines,
      output: outputText,
      isCheckPassed: isShearPass,
    },
    shearForceV: Number(shearForceV.toFixed(2)),
    shearStressV: Number(v.toFixed(2)),
    shearStressVcPrime: Number(vcPrime.toFixed(2)),
    isShearPass,
  };
}

function buildLinksCalcLine(
  p: Pass1StoreyData,
  st: ColumnStoreyInput,
  cover: number,
  linkGradePrefix: string,
  stepNum: number
): { line: CalcLine; minLinkDia: number; maxLinkSpacing: number; isLinkPass: boolean } {
  const minLinkDia = Math.max(6, Math.ceil(st.providedBarDiameter / 4));
  const maxLinkSpacing = Math.min(12 * st.providedBarDiameter, Math.min(p.b, p.h));
  const isLinkPass = st.providedLinkDiameter >= minLinkDia && st.providedLinkSpacing <= maxLinkSpacing;

  // BS 8110-1:1997 Cl. 3.12.7.2 bar-restraint spacing check (150 mm rule)
  const dc = cover + st.providedLinkDiameter + st.providedBarDiameter / 2;
  const barCount = Math.max(4, st.providedBarCount);
  const { nHoriz, nVert } = getColumnBarLayers(barCount, p.h, dc, true);
  const spacingB = nHoriz > 1 ? Math.max(0, p.b - 2 * dc) / (nHoriz - 1) : 0;
  const spacingH = nVert > 1 ? Math.max(0, p.h - 2 * dc) / (nVert - 1) : 0;
  const needsSecondaryTieB = nHoriz >= 4 || (nHoriz === 3 && spacingB > 150);
  const needsSecondaryTieH = nVert >= 4 || (nVert === 3 && spacingH > 150);
  const needsSecondaryTie = needsSecondaryTieB || needsSecondaryTieH;

  const restraintNote = needsSecondaryTie
    ? `\\text{Cl. 3.12.7.2 Restraint: } s_b = ${spacingB.toFixed(0)}\\text{ mm},\\; s_h = ${spacingH.toFixed(0)}\\text{ mm} \\implies \\text{Provide secondary internal link / diamond tie (}>150\\text{ mm or }\\ge 4\\text{ bars/face)}`
    : `\\text{Cl. 3.12.7.2 Restraint: } s_b = ${spacingB.toFixed(0)}\\text{ mm},\\; s_h = ${spacingH.toFixed(0)}\\text{ mm} \\implies \\text{Outer perimeter link satisfies 150 mm restraint rule}`;

  const line: CalcLine = {
    ref: 'cl. 3.12.7.1\ncl. 3.12.7.2',
    calc: [
      `\\text{${stepNum}. Shear Links / Containment Ties:}`,
      `\\phi_{\\text{link,min}} = \\max\\left(6, \\left\\lceil \\frac{${st.providedBarDiameter}}{4} \\right\\rceil\\right) = ${minLinkDia}\\text{ mm}\\; (\\text{Provided: } ${st.providedLinkDiameter}\\text{ mm})`,
      `s_{v,\\max} = \\min(12\\phi, b, h) = \\min(${12 * st.providedBarDiameter}, ${p.b}, ${p.h}) = ${maxLinkSpacing}\\text{ mm}`,
      restraintNote,
      `\\text{Provide } ${linkGradePrefix}${st.providedLinkDiameter} @ ${st.providedLinkSpacing}\\text{ mm c/c}`,
    ],
    output: `Provide ${linkGradePrefix}${st.providedLinkDiameter}@${st.providedLinkSpacing} c/c${needsSecondaryTie ? '\n+ Secondary Tie' : ''}`,
    isCheckPassed: isLinkPass,
  };

  return { line, minLinkDia, maxLinkSpacing, isLinkPass };
}

const BS8110_COLUMN_FIRE_LIMITS: Record<ColumnFirePeriodHours, { bMin: number; cMin: number }> = {
  0.5: { bMin: 150, cMin: 20 },
  1: { bMin: 200, cMin: 20 },
  1.5: { bMin: 250, cMin: 25 },
  2: { bMin: 300, cMin: 30 },
  3: { bMin: 400, cMin: 40 },
  4: { bMin: 450, cMin: 50 },
};

interface ColumnDetailingComplianceResult {
  line: CalcLine;
  aspectRatio: number;
  isAspectRatioOk: boolean;
  isMinBarSizeOk: boolean;
  isCoverOk: boolean;
  isFireResistanceOk: boolean;
  minClearBarSpacing: number;
  isBarSpacingOk: boolean;
  isCrackingCheckRequired: boolean;
  isCrackingPass: boolean;
  anchorageLengthCompMm: number;
  lapLengthCompMm: number;
  anchorageLengthTensMm: number;
  lapLengthTensMm: number;
  lapZoneSteelPct: number;
  isAllCompliancePass: boolean;
}

/**
 * BS 8110-1:1997 Comprehensive Column Compliance Checks:
 * - Cl. 3.8.1.1 Column vs. Wall aspect ratio (max/min <= 4.0)
 * - Cl. 3.12.5.3 Minimum longitudinal bar size (>= 12 mm)
 * - Cl. 3.3.1.2 Nominal cover >= main bar diameter
 * - Cl. 3.3.6 / Table 3.4 / Fig. 3.2 Fire resistance minimum dimension & cover
 * - Cl. 3.12.11.1 Minimum clear bar spacing >= max(phi, h_agg + 5 mm)
 * - Cl. 3.8.4.7 & Cl. 3.12.11.2.7 Cracking check when N < 0.2 fcu Ac
 * - Cl. 3.12.8.4 / 3.12.8.9 / 3.12.8.13 Compression & tension anchorage / lap lengths
 * - Cl. 3.12.6.1 Explicit 10% lap-zone steel ratio check (2 * rho_prov)
 */
function buildColumnDetailingComplianceCalcLine(
  p: Pass1StoreyData,
  st: ColumnStoreyInput,
  input: ColumnInput,
  materials: MaterialProperties,
  designCase: ColumnDesignCase,
  isBendingAboutX: boolean,
  ascReq: number,
  ascProv: number,
  provSteelPct: number,
  stepNum: number
): ColumnDetailingComplianceResult {
  const { fcu, fy, cover } = materials;
  const barCount = Math.max(4, st.providedBarCount);
  const barDia = st.providedBarDiameter;
  const dc = cover + st.providedLinkDiameter + barDia / 2;

  // 1. Cl. 3.8.1.1 Column vs. Wall Aspect Ratio
  const minDim = Math.min(p.b, p.h);
  const maxDim = Math.max(p.b, p.h);
  const aspectRatio = Number((maxDim / minDim).toFixed(2));
  const isAspectRatioOk = aspectRatio <= 4.0;

  // 2. Cl. 3.12.5.3 Minimum Bar Size (>= 12 mm)
  const isMinBarSizeOk = barDia >= 12;

  // 3. Cl. 3.3.1.2 Cover >= Bar Size & Cl. 3.3.6 / Table 3.4 / Fig. 3.2 Fire Resistance
  const fireHours: ColumnFirePeriodHours = input.fireResistanceHours ?? 1;
  const fireReq = BS8110_COLUMN_FIRE_LIMITS[fireHours] || BS8110_COLUMN_FIRE_LIMITS[1];
  const minCoverReq = Math.max(barDia, fireReq.cMin);
  const isCoverOk = cover >= minCoverReq;
  const isFireResistanceOk = minDim >= fireReq.bMin && cover >= fireReq.cMin;

  // 4. Cl. 3.12.11.1 Minimum Clear Bar Spacing (Congestion Check)
  const hAgg = Math.max(10, input.maxAggregateSize ?? 20);
  const minAllowedClear = Math.max(barDia, hAgg + 5);
  const { nHoriz, nVert } = getColumnBarLayers(barCount, p.h, dc, true);
  const ctcB = nHoriz > 1 ? (p.b - 2 * dc) / (nHoriz - 1) : p.b - 2 * dc;
  const ctcH = nVert > 1 ? (p.h - 2 * dc) / (nVert - 1) : p.h - 2 * dc;
  const clearB = ctcB - barDia;
  const clearH = ctcH - barDia;
  const minClearBarSpacing = Number(Math.min(clearB, clearH).toFixed(1));
  const isBarSpacingOk = minClearBarSpacing >= minAllowedClear;

  // 5. Cl. 3.8.4.7 & Cl. 3.12.11.2.7 Cracking Check when N < 0.2 fcu Ac
  const nCrackThresholdKn = (0.2 * fcu * p.b * p.h) / 1000;
  const isCrackingCheckRequired = designCase !== 'axial' && p.designAxialLoadN < nCrackThresholdKn;
  const tensionFaceClear = isBendingAboutX ? clearB : clearH;
  const fsCrack = Math.min(fy, (2 / 3) * fy * (ascReq / Math.max(1, ascProv)));
  const sMaxCrack = Math.min(300, Math.round(75000 / Math.max(100, fsCrack)));
  const isCrackingPass = !isCrackingCheckRequired || tensionFaceClear <= sMaxCrack;

  // 6. Cl. 3.12.8.4 / 3.12.8.9 / 3.12.8.13 Anchorage & Lap Lengths (Table 3.26/3.27)
  const fcuBond = Math.min(40, fcu);
  const betaComp = fy > 250 ? 0.63 : 0.35;
  const betaTens = fy > 250 ? 0.50 : 0.28;
  const fbuComp = betaComp * Math.sqrt(fcuBond);
  const fbuTens = betaTens * Math.sqrt(fcuBond);
  const fyd = fy / 1.05;
  const anchorageLengthCompMm = Math.ceil((fyd / (4 * fbuComp)) * barDia);
  const lapLengthCompMm = Math.ceil(1.25 * anchorageLengthCompMm);
  const anchorageLengthTensMm = Math.ceil((fyd / (4 * fbuTens)) * barDia);
  const lapLengthTensMm = Math.ceil(1.4 * anchorageLengthTensMm);

  // 7. Cl. 3.12.6.1 Explicit 10% Lap-Zone Steel Ratio Check
  const lapZoneSteelPct = Number((2 * provSteelPct).toFixed(2));

  const isAllCompliancePass =
    isAspectRatioOk &&
    isMinBarSizeOk &&
    isCoverOk &&
    isFireResistanceOk &&
    isBarSpacingOk &&
    isCrackingPass;

  const calcLines: string[] = [
    `\\text{${stepNum}. BS 8110 Section, Fire, Cracking, Bar Spacing \\& Anchorage Checks:}`,
    `\\text{Aspect Ratio (cl. 3.8.1.1): } \\frac{\\max(b,h)}{\\min(b,h)} = ${aspectRatio.toFixed(2)} ${isAspectRatioOk ? '\\le 4.0\\;(\\text{Column OK})' : '> 4.0\\;(\\text{FAIL: Design as Wall cl. 3.9})'}`,
    `\\text{Min Bar Size (cl. 3.12.5.3) \\& Cover (cl. 3.3.1.2): } \\phi = ${barDia}\\text{ mm } ${isMinBarSizeOk ? '\\ge' : '<'} \\phi_{\\min} = 12\\text{ mm},\\quad c_{\\text{nom}} = ${cover}\\text{ mm } ${isCoverOk ? '\\ge' : '<'} \\max(\\phi, c_{\\text{fire}}) = ${minCoverReq}\\text{ mm}`,
    `\\text{Fire Resistance (${fireHours} hr, Table 3.4 / Fig. 3.2): } \\min(b,h) = ${minDim}\\text{ mm } ${minDim >= fireReq.bMin ? '\\ge' : '<'} ${fireReq.bMin}\\text{ mm},\\quad c_{\\text{nom}} = ${cover}\\text{ mm } ${cover >= fireReq.cMin ? '\\ge' : '<'} ${fireReq.cMin}\\text{ mm}`,
    `\\text{Bar Congestion (cl. 3.12.11.1): } s_{\\text{clear},\\min} = ${minClearBarSpacing.toFixed(1)}\\text{ mm } ${isBarSpacingOk ? '\\ge' : '<'} \\max(\\phi, h_{\\text{agg}}+5) = ${minAllowedClear}\\text{ mm}`,
    isCrackingCheckRequired
      ? `\\text{Cracking (cl. 3.8.4.7): } N = ${p.designAxialLoadN.toFixed(1)} < 0.2 f_{cu} A_c = ${nCrackThresholdKn.toFixed(1)}\\text{ kN} \\implies s_{\\text{clear,tens}} = ${tensionFaceClear.toFixed(1)}\\text{ mm } ${isCrackingPass ? '\\le' : '>'} s_{\\max} = ${sMaxCrack}\\text{ mm}`
      : `\\text{Cracking (cl. 3.8.4.7): } ${designCase === 'axial' ? '\\text{Pure compression}' : `N = ${p.designAxialLoadN.toFixed(1)} \\ge 0.2 f_{cu} A_c = ${nCrackThresholdKn.toFixed(1)}\\text{ kN}`} \\implies \\text{No crack-width check required}`,
    `\\text{Anchorage \\& Laps (cl. 3.12.8): Comp } l_a = ${anchorageLengthCompMm}\\text{ mm},\\; l_{\\text{lap}} = ${lapLengthCompMm}\\text{ mm}` +
      (isCrackingCheckRequired
        ? `;\\quad \\text{Tens } l_a = ${anchorageLengthTensMm}\\text{ mm},\\; l_{\\text{lap}} = ${lapLengthTensMm}\\text{ mm}`
        : ''),
    `\\text{Lap Zone Steel (cl. 3.12.6.1): } 2\\rho_{\\text{prov}} = ${lapZoneSteelPct.toFixed(2)}\\% ${lapZoneSteelPct <= 10.0 ? '\\le 10\\%\\;(\\text{Standard laps OK})' : '> 10\\%\\;(\\text{Stagger 50\\% laps or use couplers})'}`,
  ];

  return {
    line: {
      ref: 'cl. 3.8.1.1\nTable 3.4\ncl. 3.8.4.7\ncl. 3.12.8',
      calc: calcLines,
      output: `${isAllCompliancePass ? 'Detailing OK' : 'Detailing FAIL'}\nlap(c) = ${lapLengthCompMm} mm${isCrackingCheckRequired ? `\nlap(t) = ${lapLengthTensMm} mm` : ''}`,
      isCheckPassed: isAllCompliancePass,
    },
    aspectRatio,
    isAspectRatioOk,
    isMinBarSizeOk,
    isCoverOk,
    isFireResistanceOk,
    minClearBarSpacing,
    isBarSpacingOk,
    isCrackingCheckRequired,
    isCrackingPass,
    anchorageLengthCompMm,
    lapLengthCompMm,
    anchorageLengthTensMm,
    lapLengthTensMm,
    lapZoneSteelPct,
    isAllCompliancePass,
  };
}

function finalizeColumnSheetResult(
  input: ColumnInput,
  materials: MaterialProperties,
  lines: CalcLine[],
  storeyResults: ColumnStoreyResult[],
  titlePrefix: string
): SheetCalculationResult {
  const colName = input.columnName?.trim() || 'Column A1';
  const columnType: ColumnType = input.columnType ?? 'braced';
  const designCase: ColumnDesignCase = input.designCase ?? 'biaxial';
  const activeIdx = Math.min(Math.max(input.selectedLevelIndex || 0, 0), storeyResults.length - 1);
  const activeRes = storeyResults[activeIdx];
  const criticalRes = storeyResults.reduce(
    (crit, cur) =>
      cur.ascReq > crit.ascReq ||
      (cur.ascReq === crit.ascReq && cur.designAxialLoadN > crit.designAxialLoadN)
        ? cur
        : crit,
    storeyResults[0]
  );
  const overallPassed = storeyResults.every((r) => r.isStoreyPass);

  const typeLabel = columnType === 'braced' ? 'Braced' : 'Unbraced';
  const caseLabel =
    designCase === 'axial' ? 'Axial' : designCase === 'uniaxial' ? 'Uniaxial' : 'Biaxial';

  const loadAccumulationTable = storeyResults.map((r) => ({
    level: r.liftName,
    colSelfWeight: r.colSelfWeight.toFixed(1),
    beamDirectLoad: (r.beamAxialLoad + r.directAxialLoadKn).toFixed(1),
    loadFromAbove: r.loadFromAbove.toFixed(1),
    axialN: r.designAxialLoadN.toFixed(1),
    designMoment:
      r.designCase === 'axial'
        ? 'Axial'
        : `${r.equivalentMomentPrime.toFixed(1)} kNm`,
    rebar: `${r.providedBarCount}Y${r.providedBarDiameter} (${r.ascReq}/${r.ascProv})`,
    status: r.isStoreyPass ? 'PASS' : 'FAIL',
  }));

  const isTableComplete =
    loadAccumulationTable.length === storeyResults.length &&
    storeyResults.length === (input.storeys?.length ?? storeyResults.length);

  const rawResult: SheetCalculationResult = {
    title: `${titlePrefix}: ${colName}`,
    elementRef: `${colName} (${activeRes.b}×${activeRes.h} mm)`,
    lines,
    materials,
    diagramType: 'column',
    diagramData: {
      columnName: colName,
      columnType,
      designCase,
      b: activeRes.b,
      h: activeRes.h,
      cover: materials.cover,
      levelName: activeRes.liftName,
      isShort: activeRes.isShort,
      slendernessX: activeRes.slendernessX,
      slendernessY: activeRes.slendernessY,
      slendernessLimit: activeRes.slendernessLimit,
      designMethodLabel: activeRes.designMethodLabel,
      designAxialLoadN: criticalRes.designAxialLoadN,
      activeAxialLoadN: activeRes.designAxialLoadN,
      designMx: activeRes.designMx,
      designMy: activeRes.designMy,
      equivalentMomentPrime: activeRes.equivalentMomentPrime,
      axisGoverning: activeRes.axisGoverning,
      beta: activeRes.beta,
      ascReq: activeRes.ascReq,
      ascProv: activeRes.ascProv,
      providedBarCount: activeRes.providedBarCount,
      providedBarDiameter: activeRes.providedBarDiameter,
      providedLinkDiameter: activeRes.providedLinkDiameter,
      providedLinkSpacing: activeRes.providedLinkSpacing,
      linkGradePrefix: activeRes.linkGradePrefix,
      storeyResults,
      loadAccumulationTable,
      isSummaryTableComplete: isTableComplete,
    },
    summaryVerdict: {
      status: overallPassed && isTableComplete ? 'PASS' : 'FAIL',
      message:
        overallPassed && isTableComplete
          ? `All ${storeyResults.length} ${typeLabel.toLowerCase()} ${caseLabel.toLowerCase()} column storeys satisfy BS 8110-1:1997 strength, slenderness, and detailing criteria.`
          : `One or more column storeys failed BS 8110 reinforcement, slenderness, or link checks. Review highlighted storey requirements.`,
    },
  };

  return applyVerdictGating(
    rawResult,
    isTableComplete
      ? []
      : [`Summary table row count (${loadAccumulationTable.length}) does not match analyzed storeys (${input.storeys?.length ?? storeyResults.length}).`]
  );
}

// ============================================================================
// 1. AXIAL COLUMN DESIGN ENGINE (BS 8110-1:1997 cl. 3.8.4.3 / 3.8.4.4 / 3.8.3)
// ============================================================================
export function runAxialColumnDesign(
  input: ColumnInput,
  materials: MaterialProperties
): SheetCalculationResult {
  const lines: CalcLine[] = [];
  const { fcu, fy, fyv, cover } = materials;
  const storeys = input.storeys || [];
  const columnType: ColumnType = input.columnType ?? 'braced';
  const axialClause: AxialDesignClause = input.axialClause ?? '3.8.4.4';
  const beamFactor = input.beamStiffnessFactor ?? 0.5;
  const colName = input.columnName?.trim() || 'Column A1';
  const typeLabel = columnType === 'braced' ? 'Braced' : 'Unbraced';

  const pass1 = computePass1TopDown(storeys, beamFactor, input.enableImposedLoadReduction === true);
  const jointDistributions = computePass2JointDistribution(pass1);

  lines.push({
    ref: 'BS 8110-1:1997',
    calc: [
      `MULTI-STOREY ${typeLabel.toUpperCase()} AXIAL COLUMN DESIGN: ${colName.toUpperCase()}`,
      `f_{cu} = ${fcu}\\text{ N/mm}^2,\\quad f_y = ${fy}\\text{ N/mm}^2,\\quad f_{yv} = ${fyv}\\text{ N/mm}^2,\\quad c_{\\text{nom}} = ${cover}\\text{ mm}`,
      `\\text{Design Case: Axial Compression (${axialClause === '3.8.4.3' ? 'cl. 3.8.4.3 Eq. 38: Pure Axial' : 'cl. 3.8.4.4 Eq. 39: Symmetrical Beams'})},\\quad \\text{Storeys: } ${storeys.length}`,
    ],
    output: `${colName}\n${typeLabel} Axial`,
    isHeader: true,
  });

  const storeyResults: ColumnStoreyResult[] = [];
  const minSteelPct = 0.4; // BS 8110-1:1997 Table 3.25 (0.4% of gross area for all column grades)
  const cConc = axialClause === '3.8.4.3' ? 0.4 : 0.35;
  const cSteel = axialClause === '3.8.4.3' ? 0.8 : 0.7;
  const eqNo = axialClause === '3.8.4.3' ? 'Eq. 38' : 'Eq. 39';

  for (let i = 0; i < pass1.length; i++) {
    const p = pass1[i];
    const st = p.storey;
    const liftLabel = st.liftName || `Storey ${i + 1}`;
    const jointLabel = st.jointName || `Joint ${i + 1}`;
    const linkGradePrefix = fyv <= 250 ? 'R' : 'T';

    // Storey Banner
    lines.push({
      ref: 'BS 8110-1:1997',
      calc: [
        `STOREY ${i + 1}: ${liftLabel.toUpperCase()} \\quad (\\text{Upper Joint: } ${jointLabel})`,
        `\\text{Column Section: } b = ${p.b}\\text{ mm},\\quad h = ${p.h}\\text{ mm},\\quad L = ${p.L}\\text{ mm } (${p.LM.toFixed(2)}\\text{ m})`,
      ],
      output: `${liftLabel}\n${p.b}×${p.h} mm`,
      isHeader: true,
    });

    // Step 1: Axial Load Buildup
    lines.push(buildAxialLoadCalcLine(p));

    // Step 2: Slenderness Classification
    const sl = computeSlenderness(p, columnType, input, jointDistributions);
    lines.push(buildSlendernessCalcLine(p, sl, columnType, 2));

    const dc = cover + st.providedLinkDiameter + st.providedBarDiameter / 2;
    const hPrime = Math.max(20, p.h - dc);
    const bPrime = Math.max(20, p.b - dc);
    const eMinX = Math.min(0.05 * p.h, 20);
    const eMinY = Math.min(0.05 * p.b, 20);
    const mMinX = (p.designAxialLoadN * eMinX) / 1000;
    const mMinY = (p.designAxialLoadN * eMinY) / 1000;

    const barCount = Math.max(4, st.providedBarCount);
    const ascProv = getMemberAsProvided(barCount, st.providedBarDiameter);
    const provSteelPct = Number(((ascProv / (p.b * p.h)) * 100).toFixed(2));
    const ascMin = Math.round((minSteelPct / 100) * p.b * p.h);
    const ascMax = Math.round(0.06 * p.b * p.h);

    let ascReq = ascMin;
    let requiredSteelPct = minSteelPct;
    let isSectionAdequate = true;
    let designMx = mMinX;
    let designMy = mMinY;
    let equivalentMomentPrime = 0;
    let effB = p.b;
    let effH = p.h;
    let axisGoverning: 'x-x (Major axis)' | 'y-y (Minor axis)' | 'Axial (Pure Compression)' =
      'Axial (Pure Compression)';
    let designMethodLabel = `BS 8110 cl. ${axialClause} (${eqNo})`;

    // Step 3: Axial Reinforcement Calculation
    if (columnType === 'braced' && sl.isShort) {
      // Short Braced Axially Loaded Column — direct BS 8110-1:1997 cl. 3.8.4.3 / 3.8.4.4 equation
      const nConcKn = (cConc * fcu * p.b * p.h) / 1000;
      const denom = cSteel * fy - cConc * fcu;
      const ascCalcRaw = denom > 0 ? (p.designAxialLoadN * 1000 - cConc * fcu * p.b * p.h) / denom : 0;
      const ascCalc = Math.max(0, ascCalcRaw);
      ascReq = Math.max(Math.ceil(ascCalc), ascMin);
      requiredSteelPct = Number(((ascReq / (p.b * p.h)) * 100).toFixed(2));
      isSectionAdequate = ascReq <= ascMax;

      const nCapProvKn = (cConc * fcu * (p.b * p.h - ascProv) + cSteel * fy * ascProv) / 1000;
      const isSteelPass =
        sl.isClearHeightOk &&
        isSectionAdequate &&
        barCount >= 4 &&
        ascProv >= ascReq &&
        provSteelPct <= 6.0;

      lines.push({
        ref: `cl. ${axialClause}\nTable 3.25`,
        calc: [
          `\\text{3. Axial Reinforcement Design (Short Braced Column — ${eqNo}):}`,
          `N = ${cConc.toFixed(2)} f_{cu} A_c + ${cSteel.toFixed(2)} A_{sc} f_y,\\quad A_c = b h - A_{sc}`,
          `N_{\\text{conc}} = ${cConc.toFixed(2)} \\times ${fcu} \\times ${p.b} \\times ${p.h} \\times 10^{-3} = ${nConcKn.toFixed(1)}\\text{ kN}`,
          `A_{sc,\\text{calc}} = \\frac{N \\times 10^3 - ${cConc.toFixed(2)} f_{cu} b h}{${cSteel.toFixed(2)} f_y - ${cConc.toFixed(2)} f_{cu}} = \\frac{${(p.designAxialLoadN * 1000).toFixed(0)} - ${(cConc * fcu * p.b * p.h).toFixed(0)}}{${(cSteel * fy).toFixed(1)} - ${(cConc * fcu).toFixed(1)}} = ${ascCalcRaw.toFixed(1)}\\text{ mm}^2`,
          `A_{sc,\\min} = ${minSteelPct.toFixed(1)}\\% \\times ${p.b} \\times ${p.h} = ${ascMin}\\text{ mm}^2 \\implies A_{sc,\\text{req}} = \\max(${Math.ceil(ascCalc)},\\; ${ascMin}) = ${ascReq}\\text{ mm}^2\\; (${requiredSteelPct.toFixed(2)}\\%)`,
          isSectionAdequate
            ? `\\text{Provide } ${barCount}\\text{Y}${st.providedBarDiameter}\\; (A_{sc,\\text{prov}} = ${ascProv}\\text{ mm}^2,\\; N_{\\text{cap}} = ${nCapProvKn.toFixed(1)}\\text{ kN} \\ge ${p.designAxialLoadN.toFixed(1)}\\text{ kN})`
            : `\\text{WARNING: Required steel exceeds } 6\\%\\text{ limit (${ascMax} mm}^2\\text{) — increase column section!}`,
        ],
        output: `Asc,req = ${ascReq} mm²\nProvide ${barCount}Y${st.providedBarDiameter}\n(Ncap = ${nCapProvKn.toFixed(0)} kN)`,
        isCheckPassed: isSteelPass,
      });

      const linkRes = buildLinksCalcLine(p, st, cover, linkGradePrefix, 4);
      lines.push(linkRes.line);

      const compRes = buildColumnDetailingComplianceCalcLine(
        p, st, input, materials, 'axial', true, ascReq, ascProv, provSteelPct, 5
      );
      lines.push(compRes.line);

      const nOverBh = (p.designAxialLoadN * 1e3) / (p.b * p.h);
      const nOverBhFcu = nOverBh / fcu;

      storeyResults.push({
        id: st.id,
        liftName: liftLabel,
        jointName: jointLabel,
        columnType,
        designCase: 'axial',
        designMethodLabel,
        b: p.b,
        h: p.h,
        clearHeight: p.L,
        lex: Number(sl.lex.toFixed(0)),
        ley: Number(sl.ley.toFixed(0)),
        slendernessX: Number(sl.slendernessX.toFixed(2)),
        slendernessY: Number(sl.slendernessY.toFixed(2)),
        slendernessLimit: sl.slendernessLimit,
        isSlenderX: sl.isSlenderX,
        isSlenderY: sl.isSlenderY,
        isShort: sl.isShort,
        isClearHeightOk: sl.isClearHeightOk,
        mAddX: 0,
        mAddY: 0,
        loadFromAbove: Number(p.loadFromAbove.toFixed(2)),
        beamAxialLoad: Number(p.beamAxialLoad.toFixed(2)),
        directAxialLoadKn: Number(p.directAxialLoadKn.toFixed(2)),
        colSelfWeight: Number(p.colSelfWeight.toFixed(2)),
        designAxialLoadN: Number(p.designAxialLoadN.toFixed(2)),
        iColX: p.iColX,
        iColY: p.iColY,
        kColX: p.kColX,
        kColY: p.kColY,
        sumKx: 0,
        sumKy: 0,
        dfColTopX: 0,
        dfColTopY: 0,
        femUnbalX: 0,
        femUnbalY: 0,
        mTopX: 0,
        mTopY: 0,
        mBotX: 0,
        mBotY: 0,
        mCombX: 0,
        mCombY: 0,
        eMinX: Number(eMinX.toFixed(2)),
        eMinY: Number(eMinY.toFixed(2)),
        mMinX: Number(mMinX.toFixed(2)),
        mMinY: Number(mMinY.toFixed(2)),
        designMx: Number(mMinX.toFixed(2)),
        designMy: Number(mMinY.toFixed(2)),
        dc: Number(dc.toFixed(1)),
        hPrime: Number(hPrime.toFixed(1)),
        bPrime: Number(bPrime.toFixed(1)),
        axisGoverning,
        beta: 0,
        equivalentMomentPrime: 0,
        effB: p.b,
        effH: p.h,
        nOverBh: Number(nOverBh.toFixed(2)),
        mOverBh2: 0,
        nOverBhFcu: Number(nOverBhFcu.toFixed(3)),
        requiredSteelPct,
        minSteelPct,
        ascReq,
        ascProv,
        provSteelPct,
        providedBarCount: barCount,
        providedBarDiameter: st.providedBarDiameter,
        providedLinkDiameter: st.providedLinkDiameter,
        providedLinkSpacing: st.providedLinkSpacing,
        linkGradePrefix,
        minLinkDia: linkRes.minLinkDia,
        maxLinkSpacing: linkRes.maxLinkSpacing,
        aspectRatio: compRes.aspectRatio,
        isAspectRatioOk: compRes.isAspectRatioOk,
        isMinBarSizeOk: compRes.isMinBarSizeOk,
        isCoverOk: compRes.isCoverOk,
        isFireResistanceOk: compRes.isFireResistanceOk,
        minClearBarSpacing: compRes.minClearBarSpacing,
        isBarSpacingOk: compRes.isBarSpacingOk,
        isCrackingCheckRequired: compRes.isCrackingCheckRequired,
        isCrackingPass: compRes.isCrackingPass,
        anchorageLengthCompMm: compRes.anchorageLengthCompMm,
        lapLengthCompMm: compRes.lapLengthCompMm,
        anchorageLengthTensMm: compRes.anchorageLengthTensMm,
        lapLengthTensMm: compRes.lapLengthTensMm,
        lapZoneSteelPct: compRes.lapZoneSteelPct,
        imposedReductionPct: p.imposedReductionPct,
        betaExUsed: sl.betaEx,
        betaEyUsed: sl.betaEy,
        isSteelPass,
        isLinkPass: linkRes.isLinkPass,
        isSectionAdequate,
        isStoreyPass: isSteelPass && linkRes.isLinkPass && compRes.isAllCompliancePass,
      });
    } else {
      // Unbraced OR Slender Axial Column — Eq. 38/39 not valid; design for M_min + M_add via strain compatibility
      designMethodLabel = `BS 8110 cl. 3.8.2.4 + cl. 3.8.3 (${typeLabel} ${sl.isShort ? 'Short' : 'Slender'})`;
      designMx = mMinX + sl.mAddX;
      designMy = mMinY + sl.mAddY;
      const govX = designMx / hPrime >= designMy / bPrime;
      effB = govX ? p.b : p.h;
      effH = govX ? p.h : p.b;
      equivalentMomentPrime = govX ? designMx : designMy;
      axisGoverning = govX ? 'x-x (Major axis)' : 'y-y (Minor axis)';

      const nOverBh = (p.designAxialLoadN * 1e3) / (effB * effH);
      const mOverBh2 = (equivalentMomentPrime * 1e6) / (effB * effH * effH);
      const nOverBhFcu = nOverBh / fcu;
      const dOverH = (effH - dc) / effH;

      const sc = solveColumnStrainCompatibility(
        effB,
        effH,
        dc,
        fcu,
        fy,
        p.designAxialLoadN,
        equivalentMomentPrime,
        barCount,
        govX
      );

      ascReq = sc.ascReq;
      requiredSteelPct = sc.requiredSteelPct;
      isSectionAdequate = sc.isSectionAdequate;

      const isSteelPass =
        sl.isClearHeightOk &&
        sc.isSectionAdequate &&
        barCount >= 4 &&
        ascProv >= sc.ascReq &&
        provSteelPct <= 6.0;

      lines.push({
        ref: 'cl. 3.8.2.4\ncl. 3.8.3.1\ncl. 3.8.4.4',
        calc: [
          `\\text{3. Nominal Eccentricity \\& Slenderness Design (${typeLabel} ${sl.isShort ? 'Short' : 'Slender'} Column):}`,
          `\\text{Note: Eq. 38/39 applies only to short braced columns; design for } M_{\\min} + M_{\\text{add}}`,
          `M_{dx} = M_{\\min,x} + M_{\\text{add},x} = ${mMinX.toFixed(2)} + ${sl.mAddX.toFixed(2)} = ${designMx.toFixed(2)}\\text{ kNm}`,
          `M_{dy} = M_{\\min,y} + M_{\\text{add},y} = ${mMinY.toFixed(2)} + ${sl.mAddY.toFixed(2)} = ${designMy.toFixed(2)}\\text{ kNm} \\implies M_{\\text{gov}} = ${equivalentMomentPrime.toFixed(2)}\\text{ kNm}`,
          `\\frac{N}{b h} = ${nOverBh.toFixed(2)}\\text{ N/mm}^2,\\quad \\frac{M}{b h^2} = ${mOverBh2.toFixed(2)}\\text{ N/mm}^2,\\quad \\frac{d}{h} = ${dOverH.toFixed(2)}`,
          `\\text{Strain Compatibility: } \\frac{100 A_{sc}}{b h} = ${sc.requiredSteelPct.toFixed(2)}\\% \\implies A_{sc,\\text{req}} = ${sc.ascReq}\\text{ mm}^2`,
          sc.isSectionAdequate
            ? `\\text{Provide } ${barCount}\\text{Y}${st.providedBarDiameter}\\; (A_{sc,\\text{prov}} = ${ascProv}\\text{ mm}^2,\\; \\rho = ${provSteelPct.toFixed(2)}\\% \\le 6\\%)`
            : `\\text{WARNING: Section exceeds } 6\\%\\text{ steel limit — increase column size!}`,
        ],
        output: `M = ${equivalentMomentPrime.toFixed(2)} kNm\nAsc,req = ${sc.ascReq} mm²\nProvide ${barCount}Y${st.providedBarDiameter}`,
        isCheckPassed: isSteelPass,
      });

      const linkRes = buildLinksCalcLine(p, st, cover, linkGradePrefix, 4);
      lines.push(linkRes.line);

      const compRes = buildColumnDetailingComplianceCalcLine(
        p, st, input, materials, 'axial', true, ascReq, ascProv, provSteelPct, 5
      );
      lines.push(compRes.line);

      storeyResults.push({
        id: st.id,
        liftName: liftLabel,
        jointName: jointLabel,
        columnType,
        designCase: 'axial',
        designMethodLabel,
        b: p.b,
        h: p.h,
        clearHeight: p.L,
        lex: Number(sl.lex.toFixed(0)),
        ley: Number(sl.ley.toFixed(0)),
        slendernessX: Number(sl.slendernessX.toFixed(2)),
        slendernessY: Number(sl.slendernessY.toFixed(2)),
        slendernessLimit: sl.slendernessLimit,
        isSlenderX: sl.isSlenderX,
        isSlenderY: sl.isSlenderY,
        isShort: sl.isShort,
        isClearHeightOk: sl.isClearHeightOk,
        mAddX: Number(sl.mAddX.toFixed(2)),
        mAddY: Number(sl.mAddY.toFixed(2)),
        loadFromAbove: Number(p.loadFromAbove.toFixed(2)),
        beamAxialLoad: Number(p.beamAxialLoad.toFixed(2)),
        directAxialLoadKn: Number(p.directAxialLoadKn.toFixed(2)),
        colSelfWeight: Number(p.colSelfWeight.toFixed(2)),
        designAxialLoadN: Number(p.designAxialLoadN.toFixed(2)),
        iColX: p.iColX,
        iColY: p.iColY,
        kColX: p.kColX,
        kColY: p.kColY,
        sumKx: 0,
        sumKy: 0,
        dfColTopX: 0,
        dfColTopY: 0,
        femUnbalX: 0,
        femUnbalY: 0,
        mTopX: 0,
        mTopY: 0,
        mBotX: 0,
        mBotY: 0,
        mCombX: Number(designMx.toFixed(2)),
        mCombY: Number(designMy.toFixed(2)),
        eMinX: Number(eMinX.toFixed(2)),
        eMinY: Number(eMinY.toFixed(2)),
        mMinX: Number(mMinX.toFixed(2)),
        mMinY: Number(mMinY.toFixed(2)),
        designMx: Number(designMx.toFixed(2)),
        designMy: Number(designMy.toFixed(2)),
        dc: Number(dc.toFixed(1)),
        hPrime: Number(hPrime.toFixed(1)),
        bPrime: Number(bPrime.toFixed(1)),
        axisGoverning,
        beta: 0,
        equivalentMomentPrime: Number(equivalentMomentPrime.toFixed(2)),
        effB,
        effH,
        nOverBh: Number(nOverBh.toFixed(2)),
        mOverBh2: Number(mOverBh2.toFixed(2)),
        nOverBhFcu: Number(nOverBhFcu.toFixed(3)),
        requiredSteelPct,
        minSteelPct,
        ascReq,
        ascProv,
        provSteelPct,
        providedBarCount: barCount,
        providedBarDiameter: st.providedBarDiameter,
        providedLinkDiameter: st.providedLinkDiameter,
        providedLinkSpacing: st.providedLinkSpacing,
        linkGradePrefix,
        minLinkDia: linkRes.minLinkDia,
        maxLinkSpacing: linkRes.maxLinkSpacing,
        aspectRatio: compRes.aspectRatio,
        isAspectRatioOk: compRes.isAspectRatioOk,
        isMinBarSizeOk: compRes.isMinBarSizeOk,
        isCoverOk: compRes.isCoverOk,
        isFireResistanceOk: compRes.isFireResistanceOk,
        minClearBarSpacing: compRes.minClearBarSpacing,
        isBarSpacingOk: compRes.isBarSpacingOk,
        isCrackingCheckRequired: compRes.isCrackingCheckRequired,
        isCrackingPass: compRes.isCrackingPass,
        anchorageLengthCompMm: compRes.anchorageLengthCompMm,
        lapLengthCompMm: compRes.lapLengthCompMm,
        anchorageLengthTensMm: compRes.anchorageLengthTensMm,
        lapLengthTensMm: compRes.lapLengthTensMm,
        lapZoneSteelPct: compRes.lapZoneSteelPct,
        imposedReductionPct: p.imposedReductionPct,
        betaExUsed: sl.betaEx,
        betaEyUsed: sl.betaEy,
        isSteelPass,
        isLinkPass: linkRes.isLinkPass,
        isSectionAdequate,
        isStoreyPass: isSteelPass && linkRes.isLinkPass && compRes.isAllCompliancePass,
      });
    }
  }

  return finalizeColumnSheetResult(
    input,
    materials,
    lines,
    storeyResults,
    `Multi-Storey ${typeLabel} Axial Column Design`
  );
}

// ============================================================================
// 2. UNIAXIAL COLUMN DESIGN ENGINE (BS 8110-1:1997 cl. 3.8.2, 3.8.3, 3.8.4.4)
// ============================================================================
export function runUniaxialColumnDesign(
  input: ColumnInput,
  materials: MaterialProperties
): SheetCalculationResult {
  const lines: CalcLine[] = [];
  const { fcu, fy, fyv, cover } = materials;
  const storeys = input.storeys || [];
  const columnType: ColumnType = input.columnType ?? 'braced';
  const uniaxialAxis: UniaxialAxis = input.uniaxialAxis ?? 'x-x';
  const isX = uniaxialAxis === 'x-x';
  const beamFactor = input.beamStiffnessFactor ?? 0.5;
  const colName = input.columnName?.trim() || 'Column A1';
  const typeLabel = columnType === 'braced' ? 'Braced' : 'Unbraced';
  const axisLabel = isX ? 'x-x (Major axis)' : 'y-y (Minor axis)';

  const pass1 = computePass1TopDown(storeys, beamFactor, input.enableImposedLoadReduction === true);
  const jointDistributions = computePass2JointDistribution(pass1);

  lines.push({
    ref: 'BS 8110-1:1997',
    calc: [
      `MULTI-STOREY ${typeLabel.toUpperCase()} UNIAXIAL COLUMN DESIGN: ${colName.toUpperCase()}`,
      `f_{cu} = ${fcu}\\text{ N/mm}^2,\\quad f_y = ${fy}\\text{ N/mm}^2,\\quad f_{yv} = ${fyv}\\text{ N/mm}^2,\\quad c_{\\text{nom}} = ${cover}\\text{ mm}`,
      `\\text{Bending Axis: } ${uniaxialAxis},\\quad \\text{Storeys: } ${storeys.length},\\quad \\text{Beam Stiffness: } K_b = ${beamFactor === 0.5 ? '0.5\\, I/L' : 'I/L'}`,
    ],
    output: `${colName}\n${typeLabel} Uniaxial (${uniaxialAxis})`,
    isHeader: true,
  });

  const storeyResults: ColumnStoreyResult[] = [];

  for (let i = 0; i < pass1.length; i++) {
    const p = pass1[i];
    const jd = jointDistributions[i];
    const st = p.storey;
    const liftLabel = st.liftName || `Storey ${i + 1}`;
    const jointLabel = st.jointName || `Joint ${i + 1}`;
    const linkGradePrefix = fyv <= 250 ? 'R' : 'T';

    const hasLowerJoint = i + 1 < jointDistributions.length;
    const activeBeams = isX ? p.beamMetricsX : p.beamMetricsY;
    const activeUnbal = isX ? p.unbalX : p.unbalY;
    const activeICol = isX ? p.iColX : p.iColY;
    const activeKCol = isX ? p.kColX : p.kColY;
    const activeKUpper = isX ? jd.kUpperX : jd.kUpperY;
    const activeKLower = isX ? jd.kLowerX : jd.kLowerY;
    const activeSumKb = isX ? jd.sumKbX : jd.sumKbY;
    const activeSumK = isX ? jd.sumKx : jd.sumKy;
    const activeDf = isX ? jd.dfLowerX : jd.dfLowerY;

    const mTop = isX ? jd.mTopX : jd.mTopY;
    // BS 8110 Cl. 3.2.1.2.4 simplified subframe: fixed foundation base receives 0.5 * M_top carry-over
    const mBot = hasLowerJoint
      ? isX
        ? jointDistributions[i + 1].mToUpperColBotX
        : jointDistributions[i + 1].mToUpperColBotY
      : 0.5 * mTop;

    // Storey Banner
    lines.push({
      ref: 'BS 8110-1:1997',
      calc: [
        `STOREY ${i + 1}: ${liftLabel.toUpperCase()} \\quad (\\text{Upper Joint: } ${jointLabel})`,
        `\\text{Column Section: } b = ${p.b}\\text{ mm},\\quad h = ${p.h}\\text{ mm},\\quad L = ${p.L}\\text{ mm } (${p.LM.toFixed(2)}\\text{ m})`,
      ],
      output: `${liftLabel}\n${p.b}×${p.h} mm`,
      isHeader: true,
    });

    // Step 1: Axial Load
    lines.push(buildAxialLoadCalcLine(p));

    // Step 2: Slenderness Classification
    const sl = computeSlenderness(p, columnType, input, jointDistributions);
    lines.push(buildSlendernessCalcLine(p, sl, columnType, 2));

    // Step 3: Fixed-End Moments & Stiffnesses along Bending Axis
    const axSym = isX ? 'x' : 'y';
    const femStiffLines: string[] = [
      `\\text{3. Fixed-End Moments \\& Stiffnesses (${uniaxialAxis} Bending Axis) at Joint } \\text{${jointLabel}}:`,
      isX
        ? `I_{col,x} = \\frac{b h^3}{12} = \\frac{${p.bM.toFixed(3)} \\times ${p.hM.toFixed(3)}^3}{12} = ${formatSci(activeICol)}\\text{ m}^4,\\quad K_{col,x} = \\frac{I_{col,x}}{L} = ${formatSci(activeKCol)}\\text{ m}^3`
        : `I_{col,y} = \\frac{h b^3}{12} = \\frac{${p.hM.toFixed(3)} \\times ${p.bM.toFixed(3)}^3}{12} = ${formatSci(activeICol)}\\text{ m}^4,\\quad K_{col,y} = \\frac{I_{col,y}}{L} = ${formatSci(activeKCol)}\\text{ m}^3`,
    ];
    activeBeams.forEach((bm) => {
      femStiffLines.push(
        `\\text{${isX ? 'X' : 'Y'}-Beam } (\\text{${bm.beam.label}}):\\; FEM_{\\max} = \\frac{${bm.wMax.toFixed(2)} \\times ${bm.spanM.toFixed(2)}^2}{12} = ${bm.femKnm.toFixed(2)}\\text{ kNm}${bm.hasSeparateGkQk ? `,\\; FEM_{\\min} = ${bm.femMinKnm.toFixed(2)}\\text{ kNm}` : ''},\\; I_b = ${formatSci(bm.iM4)}\\text{ m}^4,\\; K_b = ${formatSci(bm.kM3)}\\text{ m}^3`
      );
    });
    if (activeUnbal.isPatternLoaded) {
      femStiffLines.push(
        `\\text{Pattern Loading (cl. 3.2.1.2.2): } FEM_{\\text{unbal},${axSym}} = ${activeUnbal.formulaText}\\text{ kNm}`
      );
    }
    if (activeBeams.length === 0) {
      femStiffLines.push(`\\text{No framing beams on } ${uniaxialAxis}\\text{ axis at } \\text{${jointLabel}} \\implies FEM_${axSym} = 0\\text{ kNm}`);
    }

    lines.push({
      ref: 'cl. 3.2.1.2\ncl. 3.8.2',
      calc: femStiffLines,
      output: `FEM${axSym} = ${activeUnbal.unbalanced.toFixed(2)} kNm`,
    });

    // Step 4: Distribution Factor & Column Moments
    lines.push({
      ref: 'cl. 3.8.2',
      calc: [
        `\\text{4. Distribution Factor \\& Transferred Column Moment (${uniaxialAxis}):}`,
        `\\sum K_${axSym} = K_{\\text{upper},${axSym}} + K_{\\text{lower},${axSym}} + \\sum K_{b${axSym}} = ${formatSci(activeKUpper)} + ${formatSci(activeKLower)} + ${formatSci(activeSumKb)} = ${formatSci(activeSumK)}\\text{ m}^3`,
        `DF_{col,${axSym}} = \\frac{K_{col,${axSym}}}{\\sum K_${axSym}} = \\frac{${formatSci(activeKLower)}}{${formatSci(activeSumK)}} = ${activeDf.toFixed(3)}`,
        `M_{\\text{top},${axSym}} = FEM_${axSym} \\times DF_{col,${axSym}} = ${activeUnbal.unbalanced.toFixed(2)} \\times ${activeDf.toFixed(3)} = ${mTop.toFixed(2)}\\text{ kNm}` +
          (hasLowerJoint
            ? `,\\quad M_{\\text{bot},${axSym}} = ${mBot.toFixed(2)}\\text{ kNm}`
            : `\\;(\\text{Fixed base C.O. } 0.5 M_{\\text{top}} = ${mBot.toFixed(2)}\\text{ kNm})`),
      ],
      output: `DF${axSym} = ${activeDf.toFixed(3)}\nMtop = ${mTop.toFixed(2)} kNm\nMbot = ${mBot.toFixed(2)} kNm`,
    });

    // Step 5: Uniaxial Design Moment (combining end moments, slenderness, and minimum eccentricity)
    const effB = isX ? p.b : p.h;
    const effH = isX ? p.h : p.b;
    const eMin = Math.min(0.05 * effH, 20);
    const mMin = (p.designAxialLoadN * eMin) / 1000;
    const activeSlender = isX ? sl.isSlenderX : sl.isSlenderY;
    const activeMAdd = isX ? sl.mAddX : sl.mAddY;

    const comb = combineEndMomentsWithSlenderness(
      mTop,
      mBot,
      mMin,
      activeMAdd,
      columnType,
      activeSlender
    );

    const designM = comb.designM;
    const designMx = isX ? designM : 0;
    const designMy = isX ? 0 : designM;

    lines.push({
      ref: `cl. 3.8.2.4${activeSlender ? '\ncl. 3.8.3' : ''}`,
      calc: [
        `\\text{5. Uniaxial Design Moment (${typeLabel} ${activeSlender ? 'Slender' : 'Short'} — ${uniaxialAxis}):}`,
        `M_{\\text{comb}} = ${comb.formulaLatex}`,
        `e_{\\min} = \\min(0.05 \\times ${effH}, 20) = ${eMin.toFixed(2)}\\text{ mm} \\implies M_{\\min} = \\frac{${p.designAxialLoadN.toFixed(1)} \\times ${eMin.toFixed(2)}}{1000} = ${mMin.toFixed(2)}\\text{ kNm}`,
        `M_{\\text{design}} = \\max(${comb.mComb.toFixed(2)},\\; ${mMin.toFixed(2)}) = ${designM.toFixed(2)}\\text{ kNm}\\; (\\text{Uniaxial — no biaxial enhancement})`,
      ],
      output: `M = ${designM.toFixed(2)} kNm\n(${uniaxialAxis})`,
    });

    // Step 6: Flexural Design via Strain Compatibility
    const dc = cover + st.providedLinkDiameter + st.providedBarDiameter / 2;
    const hPrime = Math.max(20, p.h - dc);
    const bPrime = Math.max(20, p.b - dc);
    const nOverBh = (p.designAxialLoadN * 1e3) / (effB * effH);
    const mOverBh2 = (designM * 1e6) / (effB * effH * effH);
    const nOverBhFcu = nOverBh / fcu;
    const dOverH = (effH - dc) / effH;

    const barCount = Math.max(4, st.providedBarCount);
    const sc = solveColumnStrainCompatibility(
      effB,
      effH,
      dc,
      fcu,
      fy,
      p.designAxialLoadN,
      designM,
      barCount,
      isX
    );

    const ascProv = getMemberAsProvided(barCount, st.providedBarDiameter);
    const provSteelPct = Number(((ascProv / (p.b * p.h)) * 100).toFixed(2));
    const isSteelPass =
      sl.isClearHeightOk &&
      sc.isSectionAdequate &&
      barCount >= 4 &&
      ascProv >= sc.ascReq &&
      provSteelPct <= 6.0;

    lines.push({
      ref: 'cl. 3.8.4.4\nTable 3.25\ncl. 3.12.6.1',
      calc: [
        `\\text{6. Flexural Design (Uniaxial Strain Compatibility — ${sc.layoutLabel}):}`,
        `d_c = ${cover} + ${st.providedLinkDiameter} + \\frac{${st.providedBarDiameter}}{2} = ${dc.toFixed(1)}\\text{ mm},\\quad \\frac{d}{h} = \\frac{${(effH - dc).toFixed(1)}}{${effH}} = ${dOverH.toFixed(2)}`,
        `\\frac{N}{b h} = \\frac{${p.designAxialLoadN.toFixed(1)} \\times 10^3}{${effB} \\times ${effH}} = ${nOverBh.toFixed(2)}\\text{ N/mm}^2,\\quad \\frac{M}{b h^2} = \\frac{${designM.toFixed(2)} \\times 10^6}{${effB} \\times ${effH}^2} = ${mOverBh2.toFixed(2)}\\text{ N/mm}^2`,
        `\\text{Strain Compatibility (BS 8110 Stress Block): } \\frac{100 A_{sc}}{b h} = ${sc.requiredSteelPct.toFixed(2)}\\%\\; (\\min ${sc.minSteelPct.toFixed(1)}\\%)`,
        `A_{sc,\\text{req}} = ${sc.ascReq}\\text{ mm}^2`,
        sc.isSectionAdequate
          ? `\\text{Provide } ${barCount}\\text{Y}${st.providedBarDiameter}\\; (A_{sc,\\text{prov}} = ${ascProv}\\text{ mm}^2,\\; \\rho = ${provSteelPct.toFixed(2)}\\% \\le 6\\%${provSteelPct > 5.0 ? ';\\text{ stagger laps/use couplers per cl. 3.12.6.1 } 10\\%\\text{ lap limit}' : ''})`
          : `\\text{WARNING: Section exceeds } 6\\%\\text{ steel limit — increase column size!}`,
      ],
      output: `Asc,req = ${sc.ascReq} mm²\nProvide ${barCount}Y${st.providedBarDiameter}\n(${ascProv} mm²)`,
      isCheckPassed: isSteelPass,
    });

    // Step 7: Column Shear Check (cl. 3.8.4.6 & cl. 3.4.5.12)
    const tensionFrac = sc.barLayers[sc.barLayers.length - 1]?.fraction ?? 0.5;
    const shearRes = buildColumnShearCalcLine(
      p,
      st,
      materials,
      effB,
      effH,
      dc,
      mTop,
      mBot,
      designM,
      ascProv,
      tensionFrac,
      7
    );
    lines.push(shearRes.line);

    // Step 8: Shear Links & Containment Ties
    const linkRes = buildLinksCalcLine(p, st, cover, linkGradePrefix, 8);
    lines.push(linkRes.line);

    // Step 9: BS 8110 Section, Fire, Cracking, Bar Spacing & Anchorage Compliance
    const compRes = buildColumnDetailingComplianceCalcLine(
      p, st, input, materials, 'uniaxial', isX, sc.ascReq, ascProv, provSteelPct, 9
    );
    lines.push(compRes.line);

    storeyResults.push({
      id: st.id,
      liftName: liftLabel,
      jointName: jointLabel,
      columnType,
      designCase: 'uniaxial',
      designMethodLabel: `BS 8110 cl. 3.8.4.4 Uniaxial (${uniaxialAxis})`,
      b: p.b,
      h: p.h,
      clearHeight: p.L,
      lex: Number(sl.lex.toFixed(0)),
      ley: Number(sl.ley.toFixed(0)),
      slendernessX: Number(sl.slendernessX.toFixed(2)),
      slendernessY: Number(sl.slendernessY.toFixed(2)),
      slendernessLimit: sl.slendernessLimit,
      isSlenderX: sl.isSlenderX,
      isSlenderY: sl.isSlenderY,
      isShort: sl.isShort,
      isClearHeightOk: sl.isClearHeightOk,
      mAddX: isX ? Number(sl.mAddX.toFixed(2)) : 0,
      mAddY: isX ? 0 : Number(sl.mAddY.toFixed(2)),
      loadFromAbove: Number(p.loadFromAbove.toFixed(2)),
      beamAxialLoad: Number(p.beamAxialLoad.toFixed(2)),
      directAxialLoadKn: Number(p.directAxialLoadKn.toFixed(2)),
      colSelfWeight: Number(p.colSelfWeight.toFixed(2)),
      designAxialLoadN: Number(p.designAxialLoadN.toFixed(2)),
      iColX: p.iColX,
      iColY: p.iColY,
      kColX: p.kColX,
      kColY: p.kColY,
      sumKx: isX ? jd.sumKx : 0,
      sumKy: isX ? 0 : jd.sumKy,
      dfColTopX: isX ? Number(activeDf.toFixed(3)) : 0,
      dfColTopY: isX ? 0 : Number(activeDf.toFixed(3)),
      femUnbalX: isX ? Number(activeUnbal.unbalanced.toFixed(2)) : 0,
      femUnbalY: isX ? 0 : Number(activeUnbal.unbalanced.toFixed(2)),
      mTopX: isX ? Number(mTop.toFixed(2)) : 0,
      mTopY: isX ? 0 : Number(mTop.toFixed(2)),
      mBotX: isX ? Number(mBot.toFixed(2)) : 0,
      mBotY: isX ? 0 : Number(mBot.toFixed(2)),
      mCombX: isX ? Number(comb.mComb.toFixed(2)) : 0,
      mCombY: isX ? 0 : Number(comb.mComb.toFixed(2)),
      eMinX: Number(Math.min(0.05 * p.h, 20).toFixed(2)),
      eMinY: Number(Math.min(0.05 * p.b, 20).toFixed(2)),
      mMinX: isX ? Number(mMin.toFixed(2)) : 0,
      mMinY: isX ? 0 : Number(mMin.toFixed(2)),
      designMx: Number(designMx.toFixed(2)),
      designMy: Number(designMy.toFixed(2)),
      dc: Number(dc.toFixed(1)),
      hPrime: Number(hPrime.toFixed(1)),
      bPrime: Number(bPrime.toFixed(1)),
      axisGoverning: axisLabel,
      beta: 0,
      equivalentMomentPrime: Number(designM.toFixed(2)),
      effB,
      effH,
      nOverBh: Number(nOverBh.toFixed(2)),
      mOverBh2: Number(mOverBh2.toFixed(2)),
      nOverBhFcu: Number(nOverBhFcu.toFixed(3)),
      requiredSteelPct: sc.requiredSteelPct,
      minSteelPct: sc.minSteelPct,
      ascReq: sc.ascReq,
      ascProv,
      provSteelPct,
      providedBarCount: barCount,
      providedBarDiameter: st.providedBarDiameter,
      providedLinkDiameter: st.providedLinkDiameter,
      providedLinkSpacing: st.providedLinkSpacing,
      linkGradePrefix,
      minLinkDia: linkRes.minLinkDia,
      maxLinkSpacing: linkRes.maxLinkSpacing,
      shearForceV: shearRes.shearForceV,
      shearStressV: shearRes.shearStressV,
      shearStressVcPrime: shearRes.shearStressVcPrime,
      isShearPass: shearRes.isShearPass,
      aspectRatio: compRes.aspectRatio,
      isAspectRatioOk: compRes.isAspectRatioOk,
      isMinBarSizeOk: compRes.isMinBarSizeOk,
      isCoverOk: compRes.isCoverOk,
      isFireResistanceOk: compRes.isFireResistanceOk,
      minClearBarSpacing: compRes.minClearBarSpacing,
      isBarSpacingOk: compRes.isBarSpacingOk,
      isCrackingCheckRequired: compRes.isCrackingCheckRequired,
      isCrackingPass: compRes.isCrackingPass,
      anchorageLengthCompMm: compRes.anchorageLengthCompMm,
      lapLengthCompMm: compRes.lapLengthCompMm,
      anchorageLengthTensMm: compRes.anchorageLengthTensMm,
      lapLengthTensMm: compRes.lapLengthTensMm,
      lapZoneSteelPct: compRes.lapZoneSteelPct,
      imposedReductionPct: p.imposedReductionPct,
      betaExUsed: sl.betaEx,
      betaEyUsed: sl.betaEy,
      isSteelPass,
      isLinkPass: linkRes.isLinkPass,
      isSectionAdequate: sc.isSectionAdequate,
      isStoreyPass: isSteelPass && linkRes.isLinkPass && shearRes.isShearPass && compRes.isAllCompliancePass,
    });
  }

  return finalizeColumnSheetResult(
    input,
    materials,
    lines,
    storeyResults,
    `Multi-Storey ${typeLabel} Uniaxial Column Design`
  );
}

// ============================================================================
// 3. BIAXIAL COLUMN DESIGN ENGINE (BS 8110-1:1997 cl. 3.8.2, 3.8.3, 3.8.4.5)
// ============================================================================
export function runBiaxialColumnDesign(
  input: ColumnInput,
  materials: MaterialProperties
): SheetCalculationResult {
  const lines: CalcLine[] = [];
  const { fcu, fy, fyv, cover } = materials;
  const storeys = input.storeys || [];
  const columnType: ColumnType = input.columnType ?? 'braced';
  const beamFactor = input.beamStiffnessFactor ?? 0.5;
  const colName = input.columnName?.trim() || 'Column A1';
  const typeLabel = columnType === 'braced' ? 'Braced' : 'Unbraced';

  const pass1 = computePass1TopDown(storeys, beamFactor, input.enableImposedLoadReduction === true);
  const jointDistributions = computePass2JointDistribution(pass1);

  lines.push({
    ref: 'BS 8110-1:1997',
    calc: [
      `MULTI-STOREY ${typeLabel.toUpperCase()} BIAXIAL COLUMN DESIGN: ${colName.toUpperCase()}`,
      `f_{cu} = ${fcu}\\text{ N/mm}^2,\\quad f_y = ${fy}\\text{ N/mm}^2,\\quad f_{yv} = ${fyv}\\text{ N/mm}^2,\\quad c_{\\text{nom}} = ${cover}\\text{ mm}`,
      `\\text{Storey Lifts Analyzed (Top to Bottom): } ${storeys.length},\\quad \\text{Beam Stiffness: } K_b = ${beamFactor === 0.5 ? '0.5\\, I/L' : 'I/L'}`,
    ],
    output: `${colName}\n${typeLabel} Biaxial`,
    isHeader: true,
  });

  const storeyResults: ColumnStoreyResult[] = [];

  for (let i = 0; i < pass1.length; i++) {
    const p = pass1[i];
    const jd = jointDistributions[i];
    const st = p.storey;
    const liftLabel = st.liftName || `Storey ${i + 1}`;
    const jointLabel = st.jointName || `Joint ${i + 1}`;
    const linkGradePrefix = fyv <= 250 ? 'R' : 'T';

    const mTopX = jd.mTopX;
    const mTopY = jd.mTopY;
    const hasLowerJoint = i + 1 < jointDistributions.length;
    // BS 8110 Cl. 3.2.1.2.4 simplified subframe: fixed foundation base receives 0.5 * M_top carry-over
    const mBotX = hasLowerJoint ? jointDistributions[i + 1].mToUpperColBotX : 0.5 * mTopX;
    const mBotY = hasLowerJoint ? jointDistributions[i + 1].mToUpperColBotY : 0.5 * mTopY;

    // Storey Banner
    lines.push({
      ref: 'BS 8110-1:1997',
      calc: [
        `STOREY ${i + 1}: ${liftLabel.toUpperCase()} \\quad (\\text{Upper Joint: } ${jointLabel})`,
        `\\text{Column Section: } b = ${p.b}\\text{ mm},\\quad h = ${p.h}\\text{ mm},\\quad L = ${p.L}\\text{ mm } (${p.LM.toFixed(2)}\\text{ m})`,
      ],
      output: `${liftLabel}\n${p.b}×${p.h} mm`,
      isHeader: true,
    });

    // Step 1: Axial Load (N)
    lines.push(buildAxialLoadCalcLine(p));

    // Step 2: Slenderness Classification (Braced / Unbraced)
    const sl = computeSlenderness(p, columnType, input, jointDistributions);
    lines.push(buildSlendernessCalcLine(p, sl, columnType, 2));

    // Step 3: Fixed-End Moments & Stiffnesses
    const femStiffLines: string[] = [
      `\\text{3. Fixed-End Moments \\& Member Stiffnesses at Joint } \\text{${jointLabel}}:`,
      `I_{col,x} = \\frac{b h^3}{12} = \\frac{${p.bM.toFixed(3)} \\times ${p.hM.toFixed(3)}^3}{12} = ${formatSci(p.iColX)}\\text{ m}^4,\\quad K_{col,x} = \\frac{I_{col,x}}{L} = ${formatSci(p.kColX)}\\text{ m}^3`,
    ];
    if (p.b !== p.h) {
      femStiffLines.push(
        `I_{col,y} = \\frac{h b^3}{12} = \\frac{${p.hM.toFixed(3)} \\times ${p.bM.toFixed(3)}^3}{12} = ${formatSci(p.iColY)}\\text{ m}^4,\\quad K_{col,y} = \\frac{I_{col,y}}{L} = ${formatSci(p.kColY)}\\text{ m}^3`
      );
    }
    p.beamMetricsX.forEach((bm) => {
      femStiffLines.push(
        `\\text{X-Beam } (\\text{${bm.beam.label}}):\\; FEM_{\\max} = \\frac{${bm.wMax.toFixed(2)} \\times ${bm.spanM.toFixed(2)}^2}{12} = ${bm.femKnm.toFixed(2)}\\text{ kNm}${bm.hasSeparateGkQk ? `,\\; FEM_{\\min} = ${bm.femMinKnm.toFixed(2)}\\text{ kNm}` : ''},\\; I_b = \\frac{${bm.bM.toFixed(3)}\\times${bm.hM.toFixed(3)}^3}{12} = ${formatSci(bm.iM4)}\\text{ m}^4,\\; K_b = ${formatSci(bm.kM3)}\\text{ m}^3`
      );
    });
    if (p.unbalX.isPatternLoaded) {
      femStiffLines.push(`\\text{X Pattern Loading (cl. 3.2.1.2.2): } FEM_{\\text{unbal},x} = ${p.unbalX.formulaText}\\text{ kNm}`);
    }
    p.beamMetricsY.forEach((bm) => {
      femStiffLines.push(
        `\\text{Y-Beam } (\\text{${bm.beam.label}}):\\; FEM_{\\max} = \\frac{${bm.wMax.toFixed(2)} \\times ${bm.spanM.toFixed(2)}^2}{12} = ${bm.femKnm.toFixed(2)}\\text{ kNm}${bm.hasSeparateGkQk ? `,\\; FEM_{\\min} = ${bm.femMinKnm.toFixed(2)}\\text{ kNm}` : ''},\\; I_b = \\frac{${bm.bM.toFixed(3)}\\times${bm.hM.toFixed(3)}^3}{12} = ${formatSci(bm.iM4)}\\text{ m}^4,\\; K_b = ${formatSci(bm.kM3)}\\text{ m}^3`
      );
    });
    if (p.unbalY.isPatternLoaded) {
      femStiffLines.push(`\\text{Y Pattern Loading (cl. 3.2.1.2.2): } FEM_{\\text{unbal},y} = ${p.unbalY.formulaText}\\text{ kNm}`);
    }
    if (p.beamMetricsX.length === 0 && p.beamMetricsY.length === 0) {
      femStiffLines.push(`\\text{No framing beams specified at } \\text{${jointLabel}} \\implies FEM_x = FEM_y = 0\\text{ kNm}`);
    }

    lines.push({
      ref: 'cl. 3.2.1.2\ncl. 3.8.2',
      calc: femStiffLines,
      output: `FEMx = ${p.unbalX.unbalanced.toFixed(2)} kNm\nFEMy = ${p.unbalY.unbalanced.toFixed(2)} kNm`,
    });

    // Step 4: Distribution Factors & Column Moments
    lines.push({
      ref: 'cl. 3.8.2',
      calc: [
        `\\text{4. Distribution Factors \\& Transferred Column Moments:}`,
        `\\sum K_x = K_{\\text{upper},x} + K_{\\text{lower},x} + \\sum K_{bx} = ${formatSci(jd.kUpperX)} + ${formatSci(jd.kLowerX)} + ${formatSci(jd.sumKbX)} = ${formatSci(jd.sumKx)}\\text{ m}^3`,
        `DF_{col,x} = \\frac{K_{col,x}}{\\sum K_x} = \\frac{${formatSci(jd.kLowerX)}}{${formatSci(jd.sumKx)}} = ${jd.dfLowerX.toFixed(3)}`,
        `M_{\\text{top},x} = FEM_x \\times DF_{col,x} = ${p.unbalX.unbalanced.toFixed(2)} \\times ${jd.dfLowerX.toFixed(3)} = ${mTopX.toFixed(2)}\\text{ kNm}` +
          (hasLowerJoint ? `,\\quad M_{\\text{bot},x} = ${mBotX.toFixed(2)}\\text{ kNm}` : `\\;(\\text{Fixed base C.O. } 0.5 M_{\\text{top},x} = ${mBotX.toFixed(2)}\\text{ kNm})`),
        `\\sum K_y = K_{\\text{upper},y} + K_{\\text{lower},y} + \\sum K_{by} = ${formatSci(jd.kUpperY)} + ${formatSci(jd.kLowerY)} + ${formatSci(jd.sumKbY)} = ${formatSci(jd.sumKy)}\\text{ m}^3`,
        `DF_{col,y} = \\frac{K_{col,y}}{\\sum K_y} = \\frac{${formatSci(jd.kLowerY)}}{${formatSci(jd.sumKy)}} = ${jd.dfLowerY.toFixed(3)}`,
        `M_{\\text{top},y} = FEM_y \\times DF_{col,y} = ${p.unbalY.unbalanced.toFixed(2)} \\times ${jd.dfLowerY.toFixed(3)} = ${mTopY.toFixed(2)}\\text{ kNm}` +
          (hasLowerJoint ? `,\\quad M_{\\text{bot},y} = ${mBotY.toFixed(2)}\\text{ kNm}` : `\\;(\\text{Fixed base C.O. } 0.5 M_{\\text{top},y} = ${mBotY.toFixed(2)}\\text{ kNm})`),
      ],
      output: `DFx = ${jd.dfLowerX.toFixed(3)} | DFy = ${jd.dfLowerY.toFixed(3)}\nMtop,x = ${mTopX.toFixed(2)} kNm\nMtop,y = ${mTopY.toFixed(2)} kNm`,
    });

    // Step 5: Design Moment Combination, Slenderness, Minimum Eccentricity & Biaxial Conversion
    const eMinX = Math.min(0.05 * p.h, 20);
    const eMinY = Math.min(0.05 * p.b, 20);
    const mMinX = (p.designAxialLoadN * eMinX) / 1000;
    const mMinY = (p.designAxialLoadN * eMinY) / 1000;

    const combX = combineEndMomentsWithSlenderness(mTopX, mBotX, mMinX, sl.mAddX, columnType, sl.isSlenderX);
    const combY = combineEndMomentsWithSlenderness(mTopY, mBotY, mMinY, sl.mAddY, columnType, sl.isSlenderY);

    const dc = cover + st.providedLinkDiameter + st.providedBarDiameter / 2;
    const hPrime = Math.max(20, p.h - dc);
    const bPrime = Math.max(20, p.b - dc);

    const nOverBhFcu = (p.designAxialLoadN * 1e3) / (p.b * p.h * fcu);
    const beta = getColumnBeta(p.designAxialLoadN, p.b, p.h, fcu);

    // BS 8110-1:1997 Cl. 3.8.2.4: Minimum eccentricity need NOT be applied about both axes simultaneously.
    const evalBiaxialCase = (mx: number, my: number) => {
      const rx = mx / hPrime;
      const ry = my / bPrime;
      const aboutX = rx >= ry;
      const mPrime = aboutX
        ? mx + beta * (hPrime / bPrime) * my
        : my + beta * (bPrime / hPrime) * mx;
      const eb = aboutX ? p.b : p.h;
      const eh = aboutX ? p.h : p.b;
      const demand = (mPrime * 1e6) / (eb * eh * eh);
      return { mx, my, rx, ry, aboutX, mPrime, eb, eh, demand };
    };

    const hasBothMoments = combX.mComb > 0 && combY.mComb > 0;
    const caseA = evalBiaxialCase(
      Math.max(combX.mComb, mMinX),
      hasBothMoments ? combY.mComb : 0
    );
    const caseB = evalBiaxialCase(
      hasBothMoments ? combX.mComb : 0,
      Math.max(combY.mComb, mMinY)
    );
    const gov = caseA.demand >= caseB.demand ? caseA : caseB;

    const designMx = gov.mx;
    const designMy = gov.my;
    const ratioX = gov.rx;
    const ratioY = gov.ry;
    const isBendingAboutX = gov.aboutX;
    const equivalentMomentPrime = gov.mPrime;
    const axisGoverning: 'x-x (Major axis)' | 'y-y (Minor axis)' = isBendingAboutX
      ? 'x-x (Major axis)'
      : 'y-y (Minor axis)';

    lines.push({
      ref: 'cl. 3.8.2.4\ncl. 3.8.4.5\nTable 3.22',
      calc: [
        `\\text{5. Design Moments \\& Biaxial Conversion (cl. 3.8.2.4 non-simultaneous } e_{\\min}\\text{):}`,
        `M_{\\text{comb},x} = ${combX.formulaLatex}`,
        `M_{\\text{comb},y} = ${combY.formulaLatex}`,
        `e_{\\min,x} = \\min(0.05 h, 20) = ${eMinX.toFixed(2)}\\text{ mm} \\implies M_{\\min,x} = ${mMinX.toFixed(2)}\\text{ kNm},\\quad e_{\\min,y} = ${eMinY.toFixed(2)}\\text{ mm} \\implies M_{\\min,y} = ${mMinY.toFixed(2)}\\text{ kNm}`,
        `\\text{Governing Load Case: } M_{xx} = ${designMx.toFixed(2)}\\text{ kNm},\\quad M_{yy} = ${designMy.toFixed(2)}\\text{ kNm}`,
        `d_c = ${cover} + ${st.providedLinkDiameter} + \\frac{${st.providedBarDiameter}}{2} = ${dc.toFixed(1)}\\text{ mm},\\quad h' = ${hPrime.toFixed(1)}\\text{ mm},\\quad b' = ${bPrime.toFixed(1)}\\text{ mm}`,
        `\\frac{M_{xx}}{h'} = ${ratioX.toFixed(4)}\\;\\text{ vs }\\;\\frac{M_{yy}}{b'} = ${ratioY.toFixed(4)} \\implies \\text{Governed by } ${isBendingAboutX ? 'x\\text{-}x' : 'y\\text{-}y'}`,
        `\\frac{N}{b h f_{cu}} = \\frac{${p.designAxialLoadN.toFixed(1)} \\times 10^3}{${p.b} \\times ${p.h} \\times ${fcu}} = ${nOverBhFcu.toFixed(3)} \\implies \\beta = ${beta.toFixed(3)}\\; (\\text{Table 3.22})`,
        isBendingAboutX
          ? `M_x' = M_{xx} + \\beta \\left(\\frac{h'}{b'}\\right) M_{yy} = ${designMx.toFixed(2)} + ${beta.toFixed(3)}\\left(\\frac{${hPrime.toFixed(1)}}{${bPrime.toFixed(1)}}\\right)(${designMy.toFixed(2)}) = ${equivalentMomentPrime.toFixed(2)}\\text{ kNm}`
          : `M_y' = M_{yy} + \\beta \\left(\\frac{b'}{h'}\\right) M_{xx} = ${designMy.toFixed(2)} + ${beta.toFixed(3)}\\left(\\frac{${bPrime.toFixed(1)}}{${hPrime.toFixed(1)}}\\right)(${designMx.toFixed(2)}) = ${equivalentMomentPrime.toFixed(2)}\\text{ kNm}`,
      ],
      output: `Mxx = ${designMx.toFixed(2)} kNm\nMyy = ${designMy.toFixed(2)} kNm\nβ = ${beta.toFixed(3)}\nM' = ${equivalentMomentPrime.toFixed(2)} kNm`,
    });

    // Step 6: Flexural Design via Multi-Layer Strain Compatibility
    const effB = isBendingAboutX ? p.b : p.h;
    const effH = isBendingAboutX ? p.h : p.b;
    const nOverBh = (p.designAxialLoadN * 1e3) / (effB * effH);
    const mOverBh2 = (equivalentMomentPrime * 1e6) / (effB * effH * effH);
    const dOverH = (effH - dc) / effH;

    const barCount = Math.max(4, st.providedBarCount);
    const sc = solveColumnStrainCompatibility(
      effB,
      effH,
      dc,
      fcu,
      fy,
      p.designAxialLoadN,
      equivalentMomentPrime,
      barCount,
      isBendingAboutX
    );

    const ascProv = getMemberAsProvided(barCount, st.providedBarDiameter);
    const provSteelPct = Number(((ascProv / (p.b * p.h)) * 100).toFixed(2));
    const isSteelPass =
      sl.isClearHeightOk &&
      sc.isSectionAdequate &&
      barCount >= 4 &&
      ascProv >= sc.ascReq &&
      provSteelPct <= 6.0;

    lines.push({
      ref: 'cl. 3.8.4.4\nTable 3.25\ncl. 3.12.6.1',
      calc: [
        `\\text{6. Flexural Design (Strain Compatibility — ${sc.layoutLabel}):}`,
        `\\frac{N}{b h} = \\frac{${p.designAxialLoadN.toFixed(1)} \\times 10^3}{${effB} \\times ${effH}} = ${nOverBh.toFixed(2)}\\text{ N/mm}^2,\\quad \\frac{M'}{b h^2} = \\frac{${equivalentMomentPrime.toFixed(2)} \\times 10^6}{${effB} \\times ${effH}^2} = ${mOverBh2.toFixed(2)}\\text{ N/mm}^2,\\quad \\frac{d}{h} = ${dOverH.toFixed(2)}`,
        `\\text{Strain Compatibility (BS 8110 Stress Block): } \\frac{100 A_{sc}}{b h} = ${sc.requiredSteelPct.toFixed(2)}\\%\\; (\\min ${sc.minSteelPct.toFixed(1)}\\%)`,
        `A_{sc,\\text{req}} = ${sc.ascReq}\\text{ mm}^2`,
        sc.isSectionAdequate
          ? `\\text{Provide } ${barCount}\\text{Y}${st.providedBarDiameter}\\; (A_{sc,\\text{prov}} = ${ascProv}\\text{ mm}^2,\\; \\rho = ${provSteelPct.toFixed(2)}\\% \\le 6\\%${provSteelPct > 5.0 ? ';\\text{ stagger laps/use couplers per cl. 3.12.6.1 } 10\\%\\text{ lap limit}' : ''})`
          : `\\text{WARNING: Section exceeds } 6\\%\\text{ steel limit — increase column size!}`,
      ],
      output: `Asc,req = ${sc.ascReq} mm²\nProvide ${barCount}Y${st.providedBarDiameter}\n(${ascProv} mm²)`,
      isCheckPassed: isSteelPass,
    });

    // Step 7: Column Shear Check along BOTH x-x and y-y axes (BS 8110 cl. 3.8.4.6 & cl. 3.4.5.12)
    const layersX = getColumnBarLayers(barCount, p.h, dc, true).layers;
    const layersY = getColumnBarLayers(barCount, p.b, dc, false).layers;
    const tensFracX = layersX[layersX.length - 1]?.fraction ?? 0.5;
    const tensFracY = layersY[layersY.length - 1]?.fraction ?? 0.5;
    const shearX = buildColumnShearCalcLine(
      p, st, materials, p.b, p.h, dc, mTopX, mBotX, designMx, ascProv, tensFracX, 7
    );
    const shearY = buildColumnShearCalcLine(
      p, st, materials, p.h, p.b, dc, mTopY, mBotY, designMy, ascProv, tensFracY, 7
    );
    const isBiaxialShearPass = shearX.isShearPass && shearY.isShearPass;
    // Governing shear axis: prefer failing axis, otherwise higher shear stress v
    const govShearIsX =
      (!shearX.isShearPass && shearY.isShearPass) ||
      (shearX.isShearPass === shearY.isShearPass && shearX.shearStressV >= shearY.shearStressV);
    const shearRes = {
      ...(govShearIsX ? shearX : shearY),
      isShearPass: isBiaxialShearPass,
    };
    const govCalcArr = Array.isArray(shearRes.line.calc) ? shearRes.line.calc : [shearRes.line.calc];
    lines.push({
      ...shearRes.line,
      calc: [
        `\\text{7. Column Shear Check — Both Axes (cl. 3.8.4.6 \\& cl. 3.4.5.12):}`,
        `\\text{x-x Axis: } V_x = ${shearX.shearForceV.toFixed(2)}\\text{ kN},\\; v_x = ${shearX.shearStressV.toFixed(2)}\\text{ N/mm}^2\\; (${shearX.isShearPass ? '\\text{OK}' : '\\text{FAIL}'})`,
        `\\text{y-y Axis: } V_y = ${shearY.shearForceV.toFixed(2)}\\text{ kN},\\; v_y = ${shearY.shearStressV.toFixed(2)}\\text{ N/mm}^2\\; (${shearY.isShearPass ? '\\text{OK}' : '\\text{FAIL}'})`,
        `\\text{Governing Shear Axis: } ${govShearIsX ? 'x\\text{-}x' : 'y\\text{-}y'}`,
        ...govCalcArr.slice(1),
      ],
      output: `Vx = ${shearX.shearForceV.toFixed(1)} kN (vx=${shearX.shearStressV.toFixed(2)})\nVy = ${shearY.shearForceV.toFixed(1)} kN (vy=${shearY.shearStressV.toFixed(2)})\n${isBiaxialShearPass ? 'Both Axes OK' : 'Shear FAIL'}`,
      isCheckPassed: isBiaxialShearPass,
    });

    // Step 8: Shear Links & Containment Ties
    const linkRes = buildLinksCalcLine(p, st, cover, linkGradePrefix, 8);
    lines.push(linkRes.line);

    // Step 9: BS 8110 Section, Fire, Cracking, Bar Spacing & Anchorage Compliance
    const compRes = buildColumnDetailingComplianceCalcLine(
      p, st, input, materials, 'biaxial', isBendingAboutX, sc.ascReq, ascProv, provSteelPct, 9
    );
    lines.push(compRes.line);

    storeyResults.push({
      id: st.id,
      liftName: liftLabel,
      jointName: jointLabel,
      columnType,
      designCase: 'biaxial',
      designMethodLabel: `BS 8110 cl. 3.8.4.5 Biaxial`,
      b: p.b,
      h: p.h,
      clearHeight: p.L,
      lex: Number(sl.lex.toFixed(0)),
      ley: Number(sl.ley.toFixed(0)),
      slendernessX: Number(sl.slendernessX.toFixed(2)),
      slendernessY: Number(sl.slendernessY.toFixed(2)),
      slendernessLimit: sl.slendernessLimit,
      isSlenderX: sl.isSlenderX,
      isSlenderY: sl.isSlenderY,
      isShort: sl.isShort,
      isClearHeightOk: sl.isClearHeightOk,
      mAddX: Number(sl.mAddX.toFixed(2)),
      mAddY: Number(sl.mAddY.toFixed(2)),
      loadFromAbove: Number(p.loadFromAbove.toFixed(2)),
      beamAxialLoad: Number(p.beamAxialLoad.toFixed(2)),
      directAxialLoadKn: Number(p.directAxialLoadKn.toFixed(2)),
      colSelfWeight: Number(p.colSelfWeight.toFixed(2)),
      designAxialLoadN: Number(p.designAxialLoadN.toFixed(2)),
      iColX: p.iColX,
      iColY: p.iColY,
      kColX: p.kColX,
      kColY: p.kColY,
      sumKx: jd.sumKx,
      sumKy: jd.sumKy,
      dfColTopX: Number(jd.dfLowerX.toFixed(3)),
      dfColTopY: Number(jd.dfLowerY.toFixed(3)),
      femUnbalX: Number(p.unbalX.unbalanced.toFixed(2)),
      femUnbalY: Number(p.unbalY.unbalanced.toFixed(2)),
      mTopX: Number(mTopX.toFixed(2)),
      mTopY: Number(mTopY.toFixed(2)),
      mBotX: Number(mBotX.toFixed(2)),
      mBotY: Number(mBotY.toFixed(2)),
      mCombX: Number(combX.mComb.toFixed(2)),
      mCombY: Number(combY.mComb.toFixed(2)),
      eMinX: Number(eMinX.toFixed(2)),
      eMinY: Number(eMinY.toFixed(2)),
      mMinX: Number(mMinX.toFixed(2)),
      mMinY: Number(mMinY.toFixed(2)),
      designMx: Number(designMx.toFixed(2)),
      designMy: Number(designMy.toFixed(2)),
      dc: Number(dc.toFixed(1)),
      hPrime: Number(hPrime.toFixed(1)),
      bPrime: Number(bPrime.toFixed(1)),
      axisGoverning,
      beta: Number(beta.toFixed(3)),
      equivalentMomentPrime: Number(equivalentMomentPrime.toFixed(2)),
      effB,
      effH,
      nOverBh: Number(nOverBh.toFixed(2)),
      mOverBh2: Number(mOverBh2.toFixed(2)),
      nOverBhFcu: Number(nOverBhFcu.toFixed(3)),
      requiredSteelPct: sc.requiredSteelPct,
      minSteelPct: sc.minSteelPct,
      ascReq: sc.ascReq,
      ascProv,
      provSteelPct,
      providedBarCount: barCount,
      providedBarDiameter: st.providedBarDiameter,
      providedLinkDiameter: st.providedLinkDiameter,
      providedLinkSpacing: st.providedLinkSpacing,
      linkGradePrefix,
      minLinkDia: linkRes.minLinkDia,
      maxLinkSpacing: linkRes.maxLinkSpacing,
      shearForceV: shearRes.shearForceV,
      shearStressV: shearRes.shearStressV,
      shearStressVcPrime: shearRes.shearStressVcPrime,
      isShearPass: shearRes.isShearPass,
      aspectRatio: compRes.aspectRatio,
      isAspectRatioOk: compRes.isAspectRatioOk,
      isMinBarSizeOk: compRes.isMinBarSizeOk,
      isCoverOk: compRes.isCoverOk,
      isFireResistanceOk: compRes.isFireResistanceOk,
      minClearBarSpacing: compRes.minClearBarSpacing,
      isBarSpacingOk: compRes.isBarSpacingOk,
      isCrackingCheckRequired: compRes.isCrackingCheckRequired,
      isCrackingPass: compRes.isCrackingPass,
      anchorageLengthCompMm: compRes.anchorageLengthCompMm,
      lapLengthCompMm: compRes.lapLengthCompMm,
      anchorageLengthTensMm: compRes.anchorageLengthTensMm,
      lapLengthTensMm: compRes.lapLengthTensMm,
      lapZoneSteelPct: compRes.lapZoneSteelPct,
      imposedReductionPct: p.imposedReductionPct,
      betaExUsed: sl.betaEx,
      betaEyUsed: sl.betaEy,
      isSteelPass,
      isLinkPass: linkRes.isLinkPass,
      isSectionAdequate: sc.isSectionAdequate,
      isStoreyPass: isSteelPass && linkRes.isLinkPass && shearRes.isShearPass && compRes.isAllCompliancePass,
    });
  }

  return finalizeColumnSheetResult(
    input,
    materials,
    lines,
    storeyResults,
    `Multi-Storey ${typeLabel} Biaxial Column Design`
  );
}

// ============================================================================
// MAIN COLUMN ENGINE DISPATCHER
// ============================================================================
export function runColumnDesign(
  input: ColumnInput,
  materials: MaterialProperties
): SheetCalculationResult {
  const storeys = input.storeys || [];
  const colName = input.columnName?.trim() || 'Column A1';

  if (storeys.length === 0) {
    return {
      title: `Multi-Storey Column Design: ${colName}`,
      elementRef: colName,
      lines: [
        {
          ref: 'BS 8110-1:1997',
          calc: 'No storeys defined for column analysis.',
          output: 'No Storeys',
          isHeader: true,
        },
      ],
      diagramType: 'column',
      diagramData: {},
      summaryVerdict: { status: 'FAIL', message: 'Define at least one storey lift.' },
    };
  }

  const designCase: ColumnDesignCase = input.designCase ?? 'biaxial';
  if (designCase === 'axial') {
    return runAxialColumnDesign(input, materials);
  }
  if (designCase === 'uniaxial') {
    return runUniaxialColumnDesign(input, materials);
  }
  return runBiaxialColumnDesign(input, materials);
}
