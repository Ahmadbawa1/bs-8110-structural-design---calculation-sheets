/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * BS 8110-1:1997 Cl. 3.11 Foundations Engine (Isolated Pad & Combined Footings)
 *
 * Full BS 8110-1:1997 Compliance:
 *  - Exact concrete self-weight + trapezoidal bearing pressure & middle-third check (momentMx / eccentricity)
 *  - Three-Tier Shear Verification with BS 8110 Table 3.8 Note 2 (minDepthFactor = 0.67 for bases without links):
 *      1. Column Face Shear (Cl. 3.11.4.2 / Cl. 3.4.5.2) — both columns checked for combined footings
 *      2. Punching Shear at 1.5d (Cl. 3.11.4.3 / Cl. 3.7.7.2) — edge-clipped to footing boundary + moment magnification
 *      3. Wide-Beam Shear at 1.0d (Cl. 3.11.4.3) — BOTH X-direction and Y-direction checked
 *  - Flexural Design (Cl. 3.11.3.1 / Cl. 3.4.4.4) with explicit K <= 0.156 failure guard:
 *      - Isolated Pad: X & Y bottom steel (exact trapezoidal integration when Mx > 0)
 *      - Combined Footing: Longitudinal Top Steel (midspan hogging), Longitudinal Bottom Steel (cantilevers),
 *        and Transverse Bottom Steel (under governing column strip)
 *  - Detailing Checks: Cover (Table 3.4), Bar Spacing (Cl. 3.12.11.2.7), Cl. 3.11.3.2 Band Concentration,
 *    and Tension Anchorage Length (Cl. 3.12.8.4 / Table 3.27)
 */

import { CalcLine, FootingInput, MaterialProperties, SheetCalculationResult } from '../types/structural';
import {
  calculateMaxShearStress,
  calculateVc,
  designFlexure,
  getMinimumSteelRatio,
  getSlabAsProvided,
} from './bs8110';
import { applyVerdictGating } from '../utils/sheetIntegrity';

interface PressureProfile {
  wLeft: number;       // pressure at x = 0 (kN/m²)
  wRight: number;      // pressure at x = Lm (kN/m²)
  wMax: number;        // peak pressure (kN/m²)
  wMin: number;        // min pressure (kN/m²)
  wAvg: number;        // average pressure N / (B * L) (kN/m²)
  activeStart: number; // start of active contact zone along [0, Lm] (m)
  activeEnd: number;   // end of active contact zone along [0, Lm] (m)
  isPartialContact: boolean;
  eccentricityM: number; // signed eccentricity (m): + shifts peak toward x = Lm (right)
  pressureAt: (xM: number) => number;
  integrateForce: (aM: number, bM: number) => number;              // kN over [aM, bM]
  integrateMomentAbout: (aM: number, bM: number, xRefM: number) => number; // kNm = integral of w(x)*B*(x - xRef) dx
}

/**
 * Exact linear/triangular soil pressure profile over x in [0, Lm] for vertical load N (kN)
 * and signed moment M (kNm, positive shifts heavier pressure toward x = Lm).
 */
function buildPressureProfile(
  N: number,
  Msigned: number,
  Lm: number,
  Bm: number
): PressureProfile {
  const area = Math.max(0.01, Lm * Bm);
  const wAvg = N / area;
  const eSigned = N > 0 ? Msigned / N : 0;
  const eAbs = Math.abs(eSigned);
  const isPartialContact = eAbs > Lm / 6 + 1e-6;

  let activeStart = 0;
  let activeEnd = Lm;
  let wAtStart = wAvg;
  let wAtEnd = wAvg;

  if (!isPartialContact) {
    wAtStart = wAvg * (1 - (6 * eSigned) / Lm);
    wAtEnd = wAvg * (1 + (6 * eSigned) / Lm);
  } else {
    // Triangular contact over effective length 3 * (Lm/2 - |e|)
    const effLen = Math.max(0.05, 3 * (Lm / 2 - eAbs));
    const wPeak = (2 * N) / (Bm * effLen);
    if (eSigned >= 0) {
      activeStart = Math.max(0, Lm - effLen);
      activeEnd = Lm;
      wAtStart = 0;
      wAtEnd = wPeak;
    } else {
      activeStart = 0;
      activeEnd = Math.min(Lm, effLen);
      wAtStart = wPeak;
      wAtEnd = 0;
    }
  }

  const pressureAt = (xM: number): number => {
    if (xM < activeStart - 1e-9 || xM > activeEnd + 1e-9) return 0;
    const span = Math.max(1e-9, activeEnd - activeStart);
    const t = Math.min(1, Math.max(0, (xM - activeStart) / span));
    return wAtStart + (wAtEnd - wAtStart) * t;
  };

  const integrateForce = (aM: number, bM: number): number => {
    const lo = Math.max(Math.min(aM, bM), activeStart);
    const hi = Math.min(Math.max(aM, bM), activeEnd);
    if (hi <= lo) return 0;
    const wa = pressureAt(lo);
    const wb = pressureAt(hi);
    return ((wa + wb) / 2) * (hi - lo) * Bm;
  };

  // Exact analytical integral of w(x) * Bm * (x - xRefM) dx over [aM, bM]
  const integrateMomentAbout = (aM: number, bM: number, xRefM: number): number => {
    const lo = Math.max(Math.min(aM, bM), activeStart);
    const hi = Math.min(Math.max(aM, bM), activeEnd);
    if (hi <= lo) return 0;
    const wa = pressureAt(lo);
    const wb = pressureAt(hi);
    const len = hi - lo;
    const force = ((wa + wb) / 2) * len * Bm;
    if (force <= 1e-9) return 0;
    // Centroid of trapezoid [lo, hi] with heights wa at lo, wb at hi
    const xCent = lo + (len * (wa + 2 * wb)) / (3 * (wa + wb));
    return force * (xCent - xRefM);
  };

  const wLeft = pressureAt(0);
  const wRight = pressureAt(Lm);

  return {
    wLeft,
    wRight,
    wMax: Math.max(wLeft, wRight, wAtStart, wAtEnd),
    wMin: isPartialContact ? 0 : Math.min(wLeft, wRight),
    wAvg,
    activeStart,
    activeEnd,
    isPartialContact,
    eccentricityM: eSigned,
    pressureAt,
    integrateForce,
    integrateMomentAbout,
  };
}

export interface FootingEconomySummary {
  recommendedL: number;
  recommendedB: number;
  recommendedMinH: number;
  recommendedTrialH: number;
  minPassingDepthForCurrentPlan: number | null;
  limitingCheckIfReduced: string;
  bearingUtilPct: number;
  governingShearUtilPct: number;
  governingShearLabel: string;
  flexureKUtilPct: number;
  concreteVolumeM3: number;
  potentialConcreteSavingsM3: number;
  isBearingPass: boolean;
  isConcreteDepthPass: boolean;
  depthStatus: 'optimal' | 'conservative' | 'insufficient';
}

export function runFootingDesign(
  input: FootingInput,
  materials: MaterialProperties,
  options?: { skipEconomy?: boolean }
): SheetCalculationResult {
  const lines: CalcLine[] = [];
  const { fcu, fy, cover } = materials;
  const {
    type = 'pad',
    allowableBearingCapacity: qa,
    thickness: h,
    columnX: cx,
    columnY: cy,
    axialLoadGk: Gk1,
    axialLoadQk: Qk1,
    momentMx = 0,
    providedLengthL: provL,
    providedWidthB: provB,
    col2X = 350,
    col2Y = 350,
    col2AxialGk = 600,
    col2AxialQk = 250,
    colDistance = 3500,
    col1EdgeOffset = 0,
    providedBarDiameterX,
    providedSpacingX,
    providedBarDiameterY,
    providedSpacingY,
    providedBarDiameterTopX = 16,
    providedSpacingTopX = 150,
  } = input;

  const isCombined = type === 'combined';

  // BS 8110-1:1997 Table 3.4 Cover Durability Gate (enforced BEFORE computing dx / dy)
  const castOnBlinding = input.castOnBlinding !== false;
  const minCoverReq = castOnBlinding ? 50 : 75;
  const coverBasisLabel = castOnBlinding ? 'cast on blinding layer' : 'cast directly against earth';
  const isCoverDurabilityOk = cover >= minCoverReq;

  const Lm = Math.max(0.2, provL / 1000);
  const Bm = Math.max(0.2, provB / 1000);
  const providedArea = Lm * Bm;

  // Effective depths (mm)
  const dx = Math.max(50, h - cover - providedBarDiameterX / 2);
  const dy = Math.max(50, h - cover - providedBarDiameterX - providedBarDiameterY / 2);
  const avgD = (dx + dy) / 2;
  const dTopX = Math.max(50, h - cover - providedBarDiameterTopX / 2);

  // Provided bar areas per metre width (mm²/m)
  const asProvXPerM = getSlabAsProvided(providedBarDiameterX, providedSpacingX);
  const asProvYPerM = getSlabAsProvided(providedBarDiameterY, providedSpacingY);
  const asProvTopXPerM = getSlabAsProvided(providedBarDiameterTopX, providedSpacingTopX);
  const asProvAvgPerM = (asProvXPerM + asProvYPerM) / 2;

  // -------------------------------------------------------------------------
  // 1. SERVICE LOADS, EXACT SELF-WEIGHT, ECCENTRICITY & BEARING PRESSURE (SLS)
  // -------------------------------------------------------------------------
  const serviceLoad1 = Gk1 + Qk1;
  const ultimateLoad1 = 1.4 * Gk1 + 1.6 * Qk1;

  const serviceLoad2 = isCombined ? col2AxialGk + col2AxialQk : 0;
  const ultimateLoad2 = isCombined ? 1.4 * col2AxialGk + 1.6 * col2AxialQk : 0;

  const totalServiceLoad = serviceLoad1 + serviceLoad2;
  const totalUltimateLoad = ultimateLoad1 + ultimateLoad2;

  // Exact footing self-weight (24 kN/m³)
  const selfWeightKN = 24 * (h / 1000) * providedArea;
  const totalServiceWithSW = totalServiceLoad + selfWeightKN;

  // Column positions along X (mm from left edge)
  let x1Mm = provL / 2;
  let x2Mm = provL / 2;
  let isColFitOk = true;
  let xBarServMm = provL / 2;
  let xBarUltMm = provL / 2;
  let isAutoCentred = false;

  if (isCombined) {
    if (col1EdgeOffset && col1EdgeOffset > 0) {
      x1Mm = col1EdgeOffset;
    } else {
      isAutoCentred = true;
      const x1Ideal =
        totalServiceLoad > 0
          ? provL / 2 - (serviceLoad2 / totalServiceLoad) * colDistance
          : (provL - colDistance) / 2;
      x1Mm = Math.max(cx / 2, Math.min(provL - col2X / 2 - colDistance, x1Ideal));
    }
    x2Mm = x1Mm + colDistance;

    isColFitOk =
      x1Mm >= cx / 2 - 0.5 &&
      x2Mm + col2X / 2 <= provL + 0.5 &&
      x1Mm + cx / 2 < x2Mm - col2X / 2;

    xBarServMm =
      totalServiceLoad > 0
        ? (serviceLoad1 * x1Mm + serviceLoad2 * x2Mm) / totalServiceLoad
        : provL / 2;
    xBarUltMm =
      totalUltimateLoad > 0
        ? (ultimateLoad1 * x1Mm + ultimateLoad2 * x2Mm) / totalUltimateLoad
        : provL / 2;
  }

  // Signed service moment about footing centroid (x = L/2)
  const mServResultant = isCombined
    ? totalServiceLoad * ((xBarServMm - provL / 2) / 1000) + momentMx
    : momentMx;

  const slsProfile = buildPressureProfile(totalServiceWithSW, mServResultant, Lm, Bm);
  const absEccServ = Math.abs(slsProfile.eccentricityM);
  const isMiddleThirdOk = !slsProfile.isPartialContact;
  const isBearingPass = slsProfile.wMax <= qa + 0.05 && isMiddleThirdOk && isColFitOk;

  const estSelfWeightKN = 0.1 * totalServiceLoad;
  const estTotalServKN = 1.1 * totalServiceLoad;
  const prelimReqArea = estTotalServKN / Math.max(qa, 1);
  const requiredAreaEst = totalServiceWithSW / Math.max(qa, 1);

  // STEP 1: Design Data, Materials & Column Loading
  const designDataLines: string[] = [
    `${isCombined ? 'COMBINED FOOTING DESIGN (2-Column Base)' : 'PAD FOOTING DESIGN (Isolated Base)'}`,
    `f_{cu} = ${fcu}\\text{ N/mm}^2,\\quad f_y = ${fy}\\text{ N/mm}^2,\\quad c = ${cover}\\text{ mm},\\quad \\gamma_c = 24\\text{ kN/m}^3`,
    `\\text{Allowable soil bearing capacity } q_a = ${qa}\\text{ kN/m}^2`,
    `\\text{Column 1: } c_x \\times c_y = ${cx} \\times ${cy}\\text{ mm},\\quad G_k = ${Gk1.toFixed(1)}\\text{ kN},\\quad Q_k = ${Qk1.toFixed(1)}\\text{ kN}${Math.abs(momentMx) > 0.05 ? `,\\quad M_x = ${momentMx.toFixed(1)}\\text{ kNm}` : ''}`,
  ];
  if (isCombined) {
    designDataLines.push(
      `\\text{Column 2: } c_{x2} \\times c_{y2} = ${col2X} \\times ${col2Y}\\text{ mm},\\quad G_{k2} = ${col2AxialGk.toFixed(1)}\\text{ kN},\\quad Q_{k2} = ${col2AxialQk.toFixed(1)}\\text{ kN}`
    );
    designDataLines.push(
      `\\text{Column centre-to-centre spacing } s = ${colDistance}\\text{ mm}`
    );
  }

  lines.push({
    ref: 'BS 8110-1:1997\nDesign Data',
    calc: designDataLines,
    output: `fcu = ${fcu} N/mm²\nfy = ${fy} N/mm²\nqa = ${qa} kN/m²`,
  });

  // STEP 2: Preliminary Base Sizing (Serviceability Limit State)
  const sizingLines: string[] = [
    `\\mathbf{\\text{1. Preliminary Base Sizing (SLS):}}`,
    isCombined
      ? `N_{\\text{serv},1} = ${Gk1.toFixed(1)} + ${Qk1.toFixed(1)} = ${serviceLoad1.toFixed(1)}\\text{ kN},\\quad N_{\\text{serv},2} = ${col2AxialGk.toFixed(1)} + ${col2AxialQk.toFixed(1)} = ${serviceLoad2.toFixed(1)}\\text{ kN}`
      : `N_{\\text{serv}} = G_k + Q_k = ${Gk1.toFixed(1)} + ${Qk1.toFixed(1)} = ${totalServiceLoad.toFixed(1)}\\text{ kN}`,
    ...(isCombined
      ? [`N_{\\text{serv}} = N_{\\text{serv},1} + N_{\\text{serv},2} = ${serviceLoad1.toFixed(1)} + ${serviceLoad2.toFixed(1)} = ${totalServiceLoad.toFixed(1)}\\text{ kN}`]
      : []),
    `\\text{Allow 10\\% for footing self-weight: } W_{f,\\text{est}} = 0.10(${totalServiceLoad.toFixed(1)}) = ${estSelfWeightKN.toFixed(1)}\\text{ kN}`,
    `A_{\\text{req,est}} = \\frac{1.10 N_{\\text{serv}}}{q_a} = \\frac{${estTotalServKN.toFixed(1)}}{${qa}} = ${prelimReqArea.toFixed(2)}\\text{ m}^2`,
    `\\text{Adopt trial base: } L = ${provL}\\text{ mm},\\quad B = ${provB}\\text{ mm},\\quad h = ${h}\\text{ mm}`,
    `A_{\\text{prov}} = ${Lm.toFixed(2)} \\times ${Bm.toFixed(2)} = ${providedArea.toFixed(2)}\\text{ m}^2 ${providedArea >= prelimReqArea ? '\\ge ' + prelimReqArea.toFixed(2) + '\\text{ m}^2\\;\\checkmark' : '< ' + prelimReqArea.toFixed(2) + '\\text{ m}^2'}`,
  ];

  lines.push({
    ref: 'cl. 3.11.2.1\nBase Sizing',
    calc: sizingLines,
    output: `A_req = ${prelimReqArea.toFixed(2)} m²\nTry ${Lm.toFixed(2)}×${Bm.toFixed(2)}m\nh = ${h} mm`,
  });

  // STEP 3: Exact Footing Self-Weight, Eccentricity & Soil Bearing Verification (SLS)
  const bearingCalcLines: string[] = [
    `\\mathbf{\\text{2. Exact Self-Weight \\& Soil Bearing Check (SLS):}}`,
    `W_f = \\gamma_c \\times h \\times A_{\\text{prov}} = 24 \\times ${(h / 1000).toFixed(2)} \\times (${Lm.toFixed(2)} \\times ${Bm.toFixed(2)}) = ${selfWeightKN.toFixed(1)}\\text{ kN}`,
    `N_{\\text{tot,serv}} = N_{\\text{serv}} + W_f = ${totalServiceLoad.toFixed(1)} + ${selfWeightKN.toFixed(1)} = ${totalServiceWithSW.toFixed(1)}\\text{ kN}`,
  ];

  if (isCombined) {
    bearingCalcLines.push(
      `\\text{Col 1 at } x_1 = ${(x1Mm / 1000).toFixed(3)}\\text{ m},\\; \\text{Col 2 at } x_2 = ${(x2Mm / 1000).toFixed(3)}\\text{ m}\\; (${isAutoCentred ? '\\text{auto-centred}' : '\\text{user offset}'})`
    );
    bearingCalcLines.push(
      `\\bar{x}_{\\text{serv}} = ${(xBarServMm / 1000).toFixed(3)}\\text{ m},\\quad L/2 = ${(Lm / 2).toFixed(3)}\\text{ m}`
    );
    if (!isColFitOk) {
      bearingCalcLines.push(
        `\\text{FAIL: Columns do not fit inside base length } L = ${provL}\\text{ mm (increase } L\\text{ or adjust spacing).}`
      );
    }
  }

  if (Math.abs(mServResultant) > 0.05) {
    bearingCalcLines.push(
      `M_{\\text{serv}} = ${mServResultant.toFixed(2)}\\text{ kNm} \\implies e = \\frac{|M_{\\text{serv}}|}{N_{\\text{tot,serv}}} = ${absEccServ.toFixed(3)}\\text{ m } ${isMiddleThirdOk ? '\\le' : '>'} \\frac{L}{6} = ${(Lm / 6).toFixed(3)}\\text{ m}`
    );
    bearingCalcLines.push(
      isMiddleThirdOk
        ? `q_{\\max,\\min} = \\frac{${totalServiceWithSW.toFixed(1)}}{${providedArea.toFixed(2)}}\\left(1 \\pm \\frac{6(${absEccServ.toFixed(3)})}{${Lm.toFixed(2)}}\\right) = ${slsProfile.wMax.toFixed(1)} / ${slsProfile.wMin.toFixed(1)}\\text{ kN/m}^2`
        : `\\text{Uplift (} e > L/6 \\text{): } q_{\\max} = ${slsProfile.wMax.toFixed(1)}\\text{ kN/m}^2\\text{ (increase } L\\text{ to stay in middle third)}`
    );
  } else {
    bearingCalcLines.push(
      `q_{\\text{act}} = \\frac{N_{\\text{tot,serv}}}{L \\times B} = \\frac{${totalServiceWithSW.toFixed(1)}}{${providedArea.toFixed(2)}} = ${slsProfile.wMax.toFixed(1)}\\text{ kN/m}^2\\quad (A_{\\text{req}} = ${requiredAreaEst.toFixed(2)}\\text{ m}^2)`
    );
  }

  bearingCalcLines.push(
    `q_{\\max} = ${slsProfile.wMax.toFixed(1)}\\text{ kN/m}^2 ${slsProfile.wMax <= qa + 0.05 && isMiddleThirdOk ? '\\le q_a = ' + qa + '\\text{ kN/m}^2\\quad \\checkmark' : '> q_a\\text{ or uplift}\\quad \\text{FAIL}'}`
  );

  lines.push({
    ref: 'cl. 3.11.2\nBearing',
    calc: bearingCalcLines,
    output: `q_max = ${slsProfile.wMax.toFixed(1)} kN/m²\n${isBearingPass ? 'Bearing OK ✔' : 'Bearing FAIL ✘'}`,
    isCheckPassed: isBearingPass,
  });

  // -------------------------------------------------------------------------
  // 2. NET ULTIMATE SOIL PRESSURE DISTRIBUTION & EFFECTIVE DEPTHS (ULS — cl. 3.11.2.2)
  // -------------------------------------------------------------------------
  const loadRatio = totalServiceLoad > 0 ? totalUltimateLoad / totalServiceLoad : 1.45;
  const momentMxUlt = momentMx * loadRatio;
  const mUltResultant = isCombined
    ? totalUltimateLoad * ((xBarUltMm - provL / 2) / 1000) + momentMxUlt
    : momentMxUlt;

  const ulsProfile = buildPressureProfile(totalUltimateLoad, mUltResultant, Lm, Bm);
  const netUltimatePressure = ulsProfile.wAvg;

  lines.push({
    ref: 'cl. 3.11.2.2\nTable 3.4\nULS Pressure',
    calc: [
      `\\mathbf{\\text{3. Ultimate Loads, Cover Durability Gate \\& Effective Depths (ULS):}}`,
      isCombined
        ? `N_{\\text{ult},1} = 1.4(${Gk1.toFixed(1)}) + 1.6(${Qk1.toFixed(1)}) = ${ultimateLoad1.toFixed(1)}\\text{ kN},\\quad N_{\\text{ult},2} = 1.4(${col2AxialGk.toFixed(1)}) + 1.6(${col2AxialQk.toFixed(1)}) = ${ultimateLoad2.toFixed(1)}\\text{ kN}`
        : `N_{\\text{ult}} = 1.4 G_k + 1.6 Q_k = 1.4(${Gk1.toFixed(1)}) + 1.6(${Qk1.toFixed(1)}) = ${totalUltimateLoad.toFixed(1)}\\text{ kN}`,
      ...(isCombined
        ? [`N_{\\text{ult}} = N_{\\text{ult},1} + N_{\\text{ult},2} = ${ultimateLoad1.toFixed(1)} + ${ultimateLoad2.toFixed(1)} = ${totalUltimateLoad.toFixed(1)}\\text{ kN}`]
        : []),
      Math.abs(mUltResultant) > 0.05
        ? `w_{\\text{avg}} = ${ulsProfile.wAvg.toFixed(2)}\\text{ kN/m}^2,\\quad w_{\\max} = ${ulsProfile.wMax.toFixed(2)}\\text{ kN/m}^2,\\quad w_{\\min} = ${ulsProfile.wMin.toFixed(2)}\\text{ kN/m}^2`
        : `w = \\frac{N_{\\text{ult}}}{L \\times B} = \\frac{${totalUltimateLoad.toFixed(1)}}{${Lm.toFixed(2)} \\times ${Bm.toFixed(2)}} = ${ulsProfile.wAvg.toFixed(2)}\\text{ kN/m}^2`,
      `\\text{Cover Durability Gate (BS 8110 Table 3.4, ${coverBasisLabel}): } c = ${cover}\\text{ mm } ${isCoverDurabilityOk ? '\\ge ' + minCoverReq + '\\text{ mm}\\;\\checkmark' : '< ' + minCoverReq + '\\text{ mm}\\;\\text{FAIL (increase cover to } \\ge ' + minCoverReq + '\\text{ mm)}'}`,
      `d_x = h - c - \\frac{\\phi_x}{2} = ${h} - ${cover} - \\frac{${providedBarDiameterX}}{2} = ${dx.toFixed(1)}\\text{ mm}`,
      `d_y = h - c - \\phi_x - \\frac{\\phi_y}{2} = ${h} - ${cover} - ${providedBarDiameterX} - \\frac{${providedBarDiameterY}}{2} = ${dy.toFixed(1)}\\text{ mm},\\quad d_{\\text{avg}} = ${avgD.toFixed(1)}\\text{ mm}`,
    ],
    output: `${
      Math.abs(mUltResultant) > 0.05
        ? `w_max = ${ulsProfile.wMax.toFixed(1)}\nw_min = ${ulsProfile.wMin.toFixed(1)} kN/m²`
        : `w = ${ulsProfile.wAvg.toFixed(1)} kN/m²`
    }\nd_avg = ${avgD.toFixed(0)} mm\n${isCoverDurabilityOk ? `Cover ${cover}mm OK ✔` : `Cover FAIL (<${minCoverReq}mm)`}`,
    isCheckPassed: isCoverDurabilityOk,
  });

  // -------------------------------------------------------------------------
  // 3. THREE-TIER SHEAR VERIFICATION (Table 3.8 Note 2: minDepthFactor = 0.67)
  // -------------------------------------------------------------------------
  const maxFaceShearLimit = calculateMaxShearStress(fcu);

  // Build column list (1 column for Pad; BOTH Column 1 & Column 2 for Combined!)
  const columnsToCheck = isCombined
    ? [
        { idx: 1, cxMm: cx, cyMm: cy, xMm: x1Mm, nUlt: ultimateLoad1, mUlt: 0 },
        { idx: 2, cxMm: col2X, cyMm: col2Y, xMm: x2Mm, nUlt: ultimateLoad2, mUlt: 0 },
      ]
    : [{ idx: 1, cxMm: cx, cyMm: cy, xMm: provL / 2, nUlt: ultimateLoad1, mUlt: Math.abs(momentMxUlt) }];

  // TIER 1: Column Face Shear (cl. 3.11.4.2 / cl. 3.4.5.2)
  let maxFaceStress = 0;
  let isFaceShearPass = true;
  const faceLines: string[] = [
    `\\mathbf{\\text{Tier 1: Column Face Shear (cl. 3.11.4.2):}}`,
    `v_{\\max} = \\min(0.8\\sqrt{f_{cu}}, 5.0) = ${maxFaceShearLimit.toFixed(2)}\\text{ N/mm}^2,\\quad d_{\\text{avg}} = ${avgD.toFixed(1)}\\text{ mm}`,
  ];

  columnsToCheck.forEach((col) => {
    const u0 = 2 * (col.cxMm + col.cyMm);
    const xPerM = Math.min(provL, col.cxMm + 3 * avgD) / 1000;
    const betaV = col.mUlt > 0.05 && col.nUlt > 0 ? 1 + (1.5 * col.mUlt) / (col.nUlt * Math.max(0.2, xPerM)) : 1.0;
    const vEff = col.nUlt * betaV;
    const vFace = (vEff * 1e3) / (u0 * avgD);
    if (vFace > maxFaceStress) maxFaceStress = vFace;
    const pass = vFace <= maxFaceShearLimit;
    if (!pass) isFaceShearPass = false;

    const colPrefix = isCombined ? `\\text{Col ${col.idx}: }` : '';
    faceLines.push(
      `${colPrefix}u_0 = 2(${col.cxMm} + ${col.cyMm}) = ${u0}\\text{ mm}${
        betaV > 1.001
          ? `,\\; \\beta_v = 1 + \\frac{1.5 M_u}{N_u x} = ${betaV.toFixed(3)},\\; V_{\\text{eff}} = \\beta_v N_u = ${betaV.toFixed(3)} \\times ${col.nUlt.toFixed(1)} = ${vEff.toFixed(1)}\\text{ kN}`
          : `,\\; V_{\\text{eff}} = N_u = ${vEff.toFixed(1)}\\text{ kN}`
      }`
    );
    faceLines.push(
      `${colPrefix}v_{\\text{face}} = \\frac{V_{\\text{eff}} \\times 10^3}{u_0 d_{\\text{avg}}} = \\frac{${vEff.toFixed(1)} \\times 10^3}{${u0} \\times ${avgD.toFixed(1)}} = ${vFace.toFixed(3)}\\text{ N/mm}^2 ${pass ? '\\le ' + maxFaceShearLimit.toFixed(2) + '\\;\\checkmark' : '> ' + maxFaceShearLimit.toFixed(2) + '\\;\\text{FAIL}'}`
    );
  });

  lines.push({
    ref: 'cl. 3.11.4.2\ncl. 3.4.5.2',
    calc: faceLines,
    output: isFaceShearPass ? `v = ${maxFaceStress.toFixed(2)}\nFace Shear OK ✔` : `v = ${maxFaceStress.toFixed(2)}\nFace Shear FAIL ✘`,
    isCheckPassed: isFaceShearPass,
  });

  // TIER 2: Punching Shear at 1.5d from Column Face (Edge-Clipped + minDepthFactor = 0.67)
  // For combined footings, top steel or bottom steel can be in tension around the column; use conservative min of avg bottom & top
  const punchAsPerM = isCombined ? Math.min(asProvAvgPerM, (asProvTopXPerM + asProvYPerM) / 2) : asProvAvgPerM;
  const vcPunch = calculateVc(fcu, punchAsPerM, 1000, avgD, 0.67);
  const punchDepthFactor = Math.max(Math.pow(400 / Math.max(avgD, 50), 0.25), 0.67);

  let isPunchingPass = true;
  let maxPunchStress = 0;
  let diagPunchBx = cx + 3 * avgD;
  let diagPunchBy = cy + 3 * avgD;
  let diagPunchPerimeter = 2 * (diagPunchBx + diagPunchBy);

  const punchLines: string[] = [
    `\\mathbf{\\text{Tier 2: 1.5d Punching Shear (cl. 3.11.4.3 / Table 3.8):}}`,
    `v_c = ${vcPunch.toFixed(3)}\\text{ N/mm}^2\\quad \\left(\\left(\\frac{400}{${avgD.toFixed(0)}}\\right)^{1/4} = ${punchDepthFactor.toFixed(3)} \\ge 0.67\\right)`,
  ];

  columnsToCheck.forEach((col) => {
    const rawX1 = col.xMm - col.cxMm / 2 - 1.5 * avgD;
    const rawX2 = col.xMm + col.cxMm / 2 + 1.5 * avgD;
    const rawY1 = provB / 2 - col.cyMm / 2 - 1.5 * avgD;
    const rawY2 = provB / 2 + col.cyMm / 2 + 1.5 * avgD;

    const effX1 = Math.max(0, rawX1);
    const effX2 = Math.min(provL, rawX2);
    const effY1 = Math.max(0, rawY1);
    const effY2 = Math.min(provB, rawY2);

    const effBx = Math.max(0, effX2 - effX1);
    const effBy = Math.max(0, effY2 - effY1);

    // Only count perimeter sides that lie strictly inside the concrete base
    const sideLeftInside = rawX1 > 0.5;
    const sideRightInside = rawX2 < provL - 0.5;
    const sideBotInside = rawY1 > 0.5;
    const sideTopInside = rawY2 < provB - 0.5;

    const uEff =
      (sideLeftInside ? effBy : 0) +
      (sideRightInside ? effBy : 0) +
      (sideBotInside ? effBx : 0) +
      (sideTopInside ? effBx : 0);

    if (col.idx === 1) {
      diagPunchBx = effBx;
      diagPunchBy = effBy;
      diagPunchPerimeter = uEff;
    }

    const colPrefix = isCombined ? `\\text{Col ${col.idx}: }` : '';

    if (uEff <= 1) {
      punchLines.push(
        `${colPrefix}\\text{1.5d perimeter lies outside base boundary } (${(col.cxMm + 3 * avgD).toFixed(0)} \\times ${(col.cyMm + 3 * avgD).toFixed(0)}\\text{ mm}) \\implies \\text{Not critical } \\checkmark`
      );
      return;
    }

    // Exact soil relief inside clipped punching rectangle
    const forceFullWidth = ulsProfile.integrateForce(effX1 / 1000, effX2 / 1000);
    const soilRelief = forceFullWidth * (effBy / provB);
    const vPunchNet = Math.max(0, col.nUlt - soilRelief);
    const betaV = col.mUlt > 0.05 && col.nUlt > 0 ? 1 + (1.5 * col.mUlt) / (col.nUlt * Math.max(0.2, effBx / 1000)) : 1.0;
    const vPunchEff = vPunchNet * betaV;
    const vPunchStress = (vPunchEff * 1e3) / (uEff * avgD);

    if (vPunchStress > maxPunchStress) maxPunchStress = vPunchStress;
    const pass = vPunchStress <= vcPunch && vPunchStress <= maxFaceShearLimit;
    if (!pass) isPunchingPass = false;

    const clippedNote = !sideLeftInside || !sideRightInside || !sideBotInside || !sideTopInside ? '\\;\\text{(edge-clipped)}' : '';
    punchLines.push(
      `${colPrefix}u_{\\text{eff}} = ${uEff.toFixed(0)}\\text{ mm}${clippedNote},\\quad V_{\\text{punch}} = ${col.nUlt.toFixed(1)} - ${soilRelief.toFixed(1)} = ${vPunchNet.toFixed(1)}\\text{ kN}`
    );
    if (betaV > 1.001) {
      punchLines.push(
        `${colPrefix}\\beta_v = 1 + \\frac{1.5 M_u}{N_u x} = ${betaV.toFixed(3)} \\implies V_{\\text{eff}} = \\beta_v \\times V_{\\text{punch}} = ${betaV.toFixed(3)} \\times ${vPunchNet.toFixed(1)} = ${vPunchEff.toFixed(1)}\\text{ kN}`
      );
    }
    punchLines.push(
      `${colPrefix}v_p = \\frac{${betaV > 1.001 ? '\\beta_v V_{\\text{punch}}' : 'V_{\\text{punch}}'} \\times 10^3}{u_{\\text{eff}} d_{\\text{avg}}} = \\frac{${vPunchEff.toFixed(1)} \\times 10^3}{${uEff.toFixed(0)} \\times ${avgD.toFixed(1)}} = ${vPunchStress.toFixed(3)}\\text{ N/mm}^2 ${pass ? '\\le v_c = ' + vcPunch.toFixed(3) + '\\;\\checkmark' : '> v_c = ' + vcPunch.toFixed(3) + '\\;\\text{FAIL}'}`
    );
  });

  lines.push({
    ref: 'cl. 3.11.4.3\ncl. 3.7.7.2',
    calc: punchLines,
    output: isPunchingPass ? `v = ${maxPunchStress.toFixed(2)}\nPunching OK ✔` : `v = ${maxPunchStress.toFixed(2)}\nPunching FAIL ✘`,
    isCheckPassed: isPunchingPass,
  });

  // -------------------------------------------------------------------------
  // 4. FLEXURAL ANALYSIS & TIER 3 WIDE-BEAM SHEAR (BOTH X & Y DIRECTIONS!)
  // -------------------------------------------------------------------------
  const minSteelRatio = getMinimumSteelRatio(fy);
  const bCant = Math.max(0, (provB - Math.min(cy, isCombined ? col2Y : cy)) / 2);
  let lCant = Math.max(0, (provL - cx) / 2);
  let shearSpanX = Math.max(0, lCant - dx);

  let isBeamShearPass = true;
  let isSteelXPass = true;
  let isSteelYPass = true;
  let isSteelTopXPass = true;
  let isKAllPass = true;
  let maxKVal = 0;

  let asReqXPerM = 0;
  let asReqYPerM = 0;
  let asReqTopXPerM = 0;

  let beamShearUtilX = 0;
  let beamShearUtilY = 0;

  if (!isCombined) {
    // ==================== ISOLATED PAD: TIER 3 WIDE-BEAM SHEAR (X & Y) ====================
    // X-Direction at 1.0 dx from heavier column face
    const heavyRight = ulsProfile.eccentricityM >= 0;
    const xCritA = heavyRight ? (provL / 2 + cx / 2 + dx) / 1000 : 0;
    const xCritB = heavyRight ? Lm : (provL / 2 - cx / 2 - dx) / 1000;
    const avxM = Math.max(0, xCritB - xCritA);
    shearSpanX = avxM * 1000;
    const vBeamX = avxM > 0 ? ulsProfile.integrateForce(xCritA, xCritB) : 0;
    const vBeamXStress = (vBeamX * 1e3) / (provB * dx);
    const vcBeamX = calculateVc(fcu, asProvXPerM, 1000, dx, 0.67);
    const isBeamShearXPass = vBeamXStress <= vcBeamX && vBeamXStress <= maxFaceShearLimit;

    // Y-Direction at 1.0 dy from column face
    const bCantPad = Math.max(0, (provB - cy) / 2);
    const avyMm = Math.max(0, bCantPad - dy);
    const vBeamY = ulsProfile.wAvg * Lm * (avyMm / 1000);
    const vBeamYStress = (vBeamY * 1e3) / (provL * dy);
    const vcBeamY = calculateVc(fcu, asProvYPerM, 1000, dy, 0.67);
    const isBeamShearYPass = vBeamYStress <= vcBeamY && vBeamYStress <= maxFaceShearLimit;

    isBeamShearPass = isBeamShearXPass && isBeamShearYPass;
    beamShearUtilX = vcBeamX > 0 ? vBeamXStress / vcBeamX : 0;
    beamShearUtilY = vcBeamY > 0 ? vBeamYStress / vcBeamY : 0;

    lines.push({
      ref: 'cl. 3.11.4.3\nTable 3.8',
      calc: [
        `\\mathbf{\\text{Tier 3: 1.0d Wide-Beam Shear (Both X \\& Y Axes):}}`,
        `\\text{X-Dir: } a_{vx} = L_{\\text{cant}} - d_x = ${lCant.toFixed(1)} - ${dx.toFixed(1)} = ${(avxM * 1000).toFixed(1)}\\text{ mm},\\quad V_x = ${vBeamX.toFixed(1)}\\text{ kN}`,
        `v_x = \\frac{${vBeamX.toFixed(1)} \\times 10^3}{${provB} \\times ${dx.toFixed(1)}} = ${vBeamXStress.toFixed(3)}\\text{ N/mm}^2 ${isBeamShearXPass ? '\\le v_{cx} = ' + vcBeamX.toFixed(3) + '\\;\\checkmark' : '> v_{cx} = ' + vcBeamX.toFixed(3) + '\\;\\text{FAIL}'}`,
        `\\text{Y-Dir: } a_{vy} = B_{\\text{cant}} - d_y = ${bCantPad.toFixed(1)} - ${dy.toFixed(1)} = ${avyMm.toFixed(1)}\\text{ mm},\\quad V_y = ${vBeamY.toFixed(1)}\\text{ kN}`,
        `v_y = \\frac{${vBeamY.toFixed(1)} \\times 10^3}{${provL} \\times ${dy.toFixed(1)}} = ${vBeamYStress.toFixed(3)}\\text{ N/mm}^2 ${isBeamShearYPass ? '\\le v_{cy} = ' + vcBeamY.toFixed(3) + '\\;\\checkmark' : '> v_{cy} = ' + vcBeamY.toFixed(3) + '\\;\\text{FAIL}'}`,
      ],
      output: isBeamShearPass
        ? `vx=${vBeamXStress.toFixed(2)}, vy=${vBeamYStress.toFixed(2)}\nBeam Shear OK ✔`
        : `vx=${vBeamXStress.toFixed(2)}, vy=${vBeamYStress.toFixed(2)}\nBeam Shear FAIL ✘`,
      isCheckPassed: isBeamShearPass,
    });

    // ==================== ISOLATED PAD: FLEXURAL REINFORCEMENT (X & Y) ====================
    // Exact moment at heavier column face
    const colFaceM = heavyRight ? (provL / 2 + cx / 2) / 1000 : (provL / 2 - cx / 2) / 1000;
    const designMomentX = heavyRight
      ? Math.abs(ulsProfile.integrateMomentAbout(colFaceM, Lm, colFaceM))
      : Math.abs(ulsProfile.integrateMomentAbout(0, colFaceM, colFaceM));
    const designMomentY = (ulsProfile.wAvg * Lm * Math.pow(bCantPad / 1000, 2)) / 2;

    const flexX = designFlexure(designMomentX, provB, dx, fcu, fy);
    const isKxOk = flexX.K <= 0.156;
    maxKVal = Math.max(maxKVal, flexX.K);
    if (!isKxOk) isKAllPass = false;
    const asMinX = Math.round(minSteelRatio * provB * h);
    const asReqXTotal = Math.max(flexX.AstReq, asMinX);
    const asProvTotalX = Math.round(asProvXPerM * Bm);
    asReqXPerM = Math.ceil(asReqXTotal / Bm);
    isSteelXPass = isKxOk && asProvTotalX >= asReqXTotal;

    lines.push({
      ref: 'cl. 3.11.3.1\ncl. 3.4.4.4',
      calc: [
        `\\mathbf{\\text{Flexural Reinforcement (X-Direction, Bottom):}}`,
        `M_x = ${designMomentX.toFixed(2)}\\text{ kNm}\\quad (L_{\\text{cant}} = ${(lCant / 1000).toFixed(3)}\\text{ m})`,
        `K = \\frac{M_x}{B d_x^2 f_{cu}} = \\frac{${designMomentX.toFixed(2)} \\times 10^6}{${provB} \\times ${dx.toFixed(1)}^2 \\times ${fcu}} = ${flexX.K.toFixed(4)} ${isKxOk ? '\\le 0.156\\;\\checkmark' : '> 0.156\\;\\text{FAIL (increase h)}'}`,
        `z = ${flexX.z.toFixed(1)}\\text{ mm}\\;(\\le 0.95d_x),\\quad A_{st} = ${flexX.AstReq}\\text{ mm}^2`,
        `A_{s,\\min} = ${(minSteelRatio * 100).toFixed(2)}\\% \\times B \\times h = ${asMinX}\\text{ mm}^2 \\implies A_{s,\\text{req}} = ${asReqXTotal}\\text{ mm}^2\\;(${asReqXPerM}\\text{ mm}^2\\text{/m})`,
        `\\text{Provide Y}${providedBarDiameterX}\\text{ @ }${providedSpacingX}\\text{ c/c}\\quad (A_{s,\\text{prov}} = ${asProvTotalX}\\text{ mm}^2)`,
        `${asProvTotalX}\\text{ mm}^2 ${asProvTotalX >= asReqXTotal ? '\\ge ' + asReqXTotal + '\\text{ mm}^2\\quad \\checkmark' : '< ' + asReqXTotal + '\\text{ mm}^2\\quad \\text{FAIL}'}`,
      ],
      output: `Mx = ${designMomentX.toFixed(1)} kNm\nProvide Y${providedBarDiameterX}@${providedSpacingX}`,
      isCheckPassed: isSteelXPass,
    });

    const flexY = designFlexure(designMomentY, provL, dy, fcu, fy);
    const isKyOk = flexY.K <= 0.156;
    maxKVal = Math.max(maxKVal, flexY.K);
    if (!isKyOk) isKAllPass = false;
    const asMinY = Math.round(minSteelRatio * provL * h);
    const asReqYTotal = Math.max(flexY.AstReq, asMinY);
    const asProvTotalY = Math.round(asProvYPerM * Lm);
    asReqYPerM = Math.ceil(asReqYTotal / Lm);
    isSteelYPass = isKyOk && asProvTotalY >= asReqYTotal;

    lines.push({
      ref: 'cl. 3.11.3.1\ncl. 3.4.4.4',
      calc: [
        `\\mathbf{\\text{Flexural Reinforcement (Y-Direction, Bottom):}}`,
        `M_y = \\frac{w_{\\text{avg}} L B_{\\text{cant}}^2}{2} = ${designMomentY.toFixed(2)}\\text{ kNm}\\quad (B_{\\text{cant}} = ${(bCantPad / 1000).toFixed(3)}\\text{ m})`,
        `K = \\frac{M_y}{L d_y^2 f_{cu}} = \\frac{${designMomentY.toFixed(2)} \\times 10^6}{${provL} \\times ${dy.toFixed(1)}^2 \\times ${fcu}} = ${flexY.K.toFixed(4)} ${isKyOk ? '\\le 0.156\\;\\checkmark' : '> 0.156\\;\\text{FAIL (increase h)}'}`,
        `z = ${flexY.z.toFixed(1)}\\text{ mm}\\;(\\le 0.95d_y),\\quad A_{st} = ${flexY.AstReq}\\text{ mm}^2`,
        `A_{s,\\min} = ${asMinY}\\text{ mm}^2 \\implies A_{s,\\text{req}} = ${asReqYTotal}\\text{ mm}^2\\;(${asReqYPerM}\\text{ mm}^2\\text{/m})`,
        `\\text{Provide Y}${providedBarDiameterY}\\text{ @ }${providedSpacingY}\\text{ c/c}\\quad (A_{s,\\text{prov}} = ${asProvTotalY}\\text{ mm}^2)`,
        `${asProvTotalY}\\text{ mm}^2 ${asProvTotalY >= asReqYTotal ? '\\ge ' + asReqYTotal + '\\text{ mm}^2\\quad \\checkmark' : '< ' + asReqYTotal + '\\text{ mm}^2\\quad \\text{FAIL}'}`,
      ],
      output: `My = ${designMomentY.toFixed(1)} kNm\nProvide Y${providedBarDiameterY}@${providedSpacingY}`,
      isCheckPassed: isSteelYPass,
    });
  } else {
    // ==================== COMBINED FOOTING: EXACT LONGITUDINAL BEAM ANALYSIS ====================
    const x1M = x1Mm / 1000;
    const x2M = x2Mm / 1000;
    const c1LeftFaceM = Math.max(0, (x1Mm - cx / 2) / 1000);
    const c1RightFaceM = Math.min(Lm, (x1Mm + cx / 2) / 1000);
    const c2LeftFaceM = Math.max(0, (x2Mm - col2X / 2) / 1000);
    const c2RightFaceM = Math.min(Lm, (x2Mm + col2X / 2) / 1000);

    lCant = Math.max(x1Mm - cx / 2, provL - (x2Mm + col2X / 2));

    // Exact shear V(x) = integral_0^x p(t) dt - N1*(x > x1) - N2*(x > x2) (upward soil positive)
    const shearAt = (xM: number, includeN1: boolean, includeN2: boolean): number => {
      let v = ulsProfile.integrateForce(0, xM);
      if (includeN1) v -= ultimateLoad1;
      if (includeN2) v -= ultimateLoad2;
      return v;
    };

    // Exact moment M(x): positive = upward soil bending ends UP (bottom tension / sagging in cantilevers),
    // negative = downward columns bending middle UP (TOP TENSION / hogging between columns!)
    const momentAt = (xM: number, includeN1: boolean, includeN2: boolean): number => {
      // Moment of upward soil on [0, xM] about xM = integral_0^xM w(t)*B*(xM - t) dt = -integrateMomentAbout(0, xM, xM)
      let m = -ulsProfile.integrateMomentAbout(0, xM, xM);
      if (includeN1) m -= ultimateLoad1 * (xM - x1M);
      if (includeN2) m -= ultimateLoad2 * (xM - x2M);
      return m;
    };

    // Cantilever bottom-tension moments at outer column faces
    const mCant1 = Math.max(0, momentAt(c1LeftFaceM, false, false));
    const mCant2 = Math.max(0, ulsProfile.integrateMomentAbout(c2RightFaceM, Lm, c2RightFaceM));
    const maxCantBottomM = Math.max(mCant1, mCant2);

    // Find zero-shear location x0 in [x1M, x2M] via bisection for exact peak hogging moment
    let lo = x1M;
    let hi = x2M;
    for (let iter = 0; iter < 40; iter++) {
      const mid = (lo + hi) / 2;
      if (shearAt(mid, true, false) < 0) lo = mid;
      else hi = mid;
    }
    const xZeroShearM = (lo + hi) / 2;
    const mAtZeroShear = momentAt(xZeroShearM, true, false);
    const mHogMid = Math.max(0, -mAtZeroShear); // magnitude of hogging (top tension)

    lines.push({
      ref: 'cl. 3.11.3\nCombined',
      calc: [
        `\\mathbf{\\text{Combined Footing Longitudinal Statics (ULS):}}`,
        `\\text{Cantilever Moments (Bottom Tension): } M_{\\text{cant},1} = ${mCant1.toFixed(1)}\\text{ kNm},\\quad M_{\\text{cant},2} = ${mCant2.toFixed(1)}\\text{ kNm}`,
        `\\text{Zero-Shear Point between Columns: } x_0 = ${xZeroShearM.toFixed(3)}\\text{ m from left edge}`,
        `\\text{Peak Midspan Hogging Moment (Top Tension): } M_{\\text{hog,mid}} = ${mHogMid.toFixed(1)}\\text{ kNm}`,
      ],
      output: `M_hog = ${mHogMid.toFixed(1)} kNm\nM_cant = ${maxCantBottomM.toFixed(1)} kNm`,
    });

    // TIER 3: Combined Wide-Beam Shear at 1.0d (All 4 Longitudinal Sections + Transverse Y-Direction)
    const dxM = dx / 1000;
    const xCrit1L = c1LeftFaceM - dxM;
    const xCrit1R = c1RightFaceM + dxM;
    const xCrit2L = c2LeftFaceM - dxM;
    const xCrit2R = c2RightFaceM + dxM;

    const v1L = xCrit1L > 0.005 ? Math.abs(shearAt(xCrit1L, false, false)) : 0;
    const v1R = xCrit1R < x2M ? Math.abs(shearAt(xCrit1R, true, false)) : 0;
    const v2L = xCrit2L > x1M ? Math.abs(shearAt(xCrit2L, true, false)) : 0;
    const v2R = xCrit2R < Lm - 0.005 ? Math.abs(ulsProfile.integrateForce(xCrit2R, Lm)) : 0;

    // Tension steel at interior span shear sections vs cantilever sections
    const vcBeamTopX = calculateVc(fcu, asProvTopXPerM, 1000, dTopX, 0.67);
    const vcBeamBotX = calculateVc(fcu, asProvXPerM, 1000, dx, 0.67);

    const vCantMax = Math.max(v1L, v2R);
    const vIntMax = Math.max(v1R, v2L);
    const stressCantX = (vCantMax * 1e3) / (provB * dx);
    const stressIntX = (vIntMax * 1e3) / (provB * dTopX);
    const isBeamXCantPass = stressCantX <= vcBeamBotX && stressCantX <= maxFaceShearLimit;
    const isBeamXIntPass = stressIntX <= vcBeamTopX && stressIntX <= maxFaceShearLimit;

    // Transverse Y-Direction Wide-Beam Shear at 1.0 dy under governing column strip
    const bCantComb = Math.max(0, (provB - Math.min(cy, col2Y)) / 2);
    const avyMm = Math.max(0, bCantComb - dy);
    const bEffCol1M = Math.min(Lm, (cx + 3 * avgD) / 1000);
    const bEffCol2M = Math.min(Lm, (col2X + 3 * avgD) / 1000);
    const qTrans1 = ultimateLoad1 / (Bm * bEffCol1M);
    const qTrans2 = ultimateLoad2 / (Bm * bEffCol2M);
    const govQTrans = Math.max(qTrans1, qTrans2, ulsProfile.wAvg);
    const vBeamYPerM = govQTrans * (avyMm / 1000); // kN/m
    const vBeamYStress = (vBeamYPerM * 1e3) / (1000 * dy);
    const vcBeamY = calculateVc(fcu, asProvYPerM, 1000, dy, 0.67);
    const isBeamYPass = vBeamYStress <= vcBeamY && vBeamYStress <= maxFaceShearLimit;

    isBeamShearPass = isBeamXCantPass && isBeamXIntPass && isBeamYPass;
    shearSpanX = Math.max(0, xCrit1L * 1000, (Lm - xCrit2R) * 1000);
    beamShearUtilX = Math.max(
      vcBeamTopX > 0 ? stressIntX / vcBeamTopX : 0,
      vcBeamBotX > 0 ? stressCantX / vcBeamBotX : 0
    );
    beamShearUtilY = vcBeamY > 0 ? vBeamYStress / vcBeamY : 0;

    lines.push({
      ref: 'cl. 3.11.4.3\nTable 3.8',
      calc: [
        `\\mathbf{\\text{Tier 3: 1.0d Wide-Beam Shear (Longitudinal X \\& Transverse Y):}}`,
        `\\text{Interior Span } 1.0d:\\; V_{1R} = ${v1R.toFixed(1)}\\text{ kN},\\; V_{2L} = ${v2L.toFixed(1)}\\text{ kN} \\implies v_{x,\\text{int}} = ${stressIntX.toFixed(3)}\\text{ N/mm}^2 ${isBeamXIntPass ? '\\le v_c = ' + vcBeamTopX.toFixed(3) + '\\;\\checkmark' : '> v_c = ' + vcBeamTopX.toFixed(3) + '\\;\\text{FAIL}'}`,
        `\\text{Cantilevers } 1.0d:\\; V_{1L} = ${v1L.toFixed(1)}\\text{ kN},\\; V_{2R} = ${v2R.toFixed(1)}\\text{ kN} \\implies v_{x,\\text{cant}} = ${stressCantX.toFixed(3)}\\text{ N/mm}^2 ${isBeamXCantPass ? '\\le v_c = ' + vcBeamBotX.toFixed(3) + '\\;\\checkmark' : '> v_c = ' + vcBeamBotX.toFixed(3) + '\\;\\text{FAIL}'}`,
        `\\text{Transverse Y-Dir } 1.0d_y:\\; a_{vy} = ${avyMm.toFixed(1)}\\text{ mm},\\; v_y = ${vBeamYStress.toFixed(3)}\\text{ N/mm}^2 ${isBeamYPass ? '\\le v_{cy} = ' + vcBeamY.toFixed(3) + '\\;\\checkmark' : '> v_{cy} = ' + vcBeamY.toFixed(3) + '\\;\\text{FAIL}'}`,
      ],
      output: isBeamShearPass
        ? `vx=${Math.max(stressIntX, stressCantX).toFixed(2)}, vy=${vBeamYStress.toFixed(2)}\nBeam Shear OK ✔`
        : `vx=${Math.max(stressIntX, stressCantX).toFixed(2)}, vy=${vBeamYStress.toFixed(2)}\nBeam Shear FAIL ✘`,
      isCheckPassed: isBeamShearPass,
    });

    // Flexural 1: TOP Longitudinal Steel (X-Direction Hogging between columns)
    const flexTopX = designFlexure(mHogMid, provB, dTopX, fcu, fy);
    const isKTopOk = flexTopX.K <= 0.156;
    maxKVal = Math.max(maxKVal, flexTopX.K);
    if (!isKTopOk) isKAllPass = false;
    const asMinX = Math.round(minSteelRatio * provB * h);
    const asReqTopXTotal = Math.max(flexTopX.AstReq, asMinX);
    const asProvTotalTopX = Math.round(asProvTopXPerM * Bm);
    asReqTopXPerM = Math.ceil(asReqTopXTotal / Bm);
    isSteelTopXPass = isKTopOk && asProvTotalTopX >= asReqTopXTotal;

    lines.push({
      ref: 'cl. 3.11.3.1\ncl. 3.4.4.4',
      calc: [
        `\\mathbf{\\text{Top Longitudinal Steel (X-Dir Hogging Between Columns):}}`,
        `M_{\\text{hog,mid}} = ${mHogMid.toFixed(2)}\\text{ kNm},\\quad d_{\\text{top}} = ${dTopX.toFixed(1)}\\text{ mm}`,
        `K = \\frac{${mHogMid.toFixed(2)} \\times 10^6}{${provB} \\times ${dTopX.toFixed(1)}^2 \\times ${fcu}} = ${flexTopX.K.toFixed(4)} ${isKTopOk ? '\\le 0.156\\;\\checkmark' : '> 0.156\\;\\text{FAIL (increase h)}'}`,
        `z = ${flexTopX.z.toFixed(1)}\\text{ mm},\\quad A_{st} = ${flexTopX.AstReq}\\text{ mm}^2,\\quad A_{s,\\min} = ${asMinX}\\text{ mm}^2`,
        `A_{s,\\text{req,top}} = ${asReqTopXTotal}\\text{ mm}^2\\;(${asReqTopXPerM}\\text{ mm}^2\\text{/m})`,
        `\\text{Provide Top Y}${providedBarDiameterTopX}\\text{ @ }${providedSpacingTopX}\\text{ c/c}\\quad (A_{s,\\text{prov}} = ${asProvTotalTopX}\\text{ mm}^2)`,
        `${asProvTotalTopX}\\text{ mm}^2 ${asProvTotalTopX >= asReqTopXTotal ? '\\ge ' + asReqTopXTotal + '\\text{ mm}^2\\quad \\checkmark' : '< ' + asReqTopXTotal + '\\text{ mm}^2\\quad \\text{FAIL}'}`,
      ],
      output: `M_hog = ${mHogMid.toFixed(1)} kNm\nTop Y${providedBarDiameterTopX}@${providedSpacingTopX}`,
      isCheckPassed: isSteelTopXPass,
    });

    // Flexural 2: BOTTOM Longitudinal Steel (X-Direction Cantilevers)
    const flexBotX = designFlexure(maxCantBottomM, provB, dx, fcu, fy);
    const isKBotOk = flexBotX.K <= 0.156;
    maxKVal = Math.max(maxKVal, flexBotX.K);
    if (!isKBotOk) isKAllPass = false;
    const asReqBotXTotal = Math.max(flexBotX.AstReq, asMinX);
    const asProvTotalBotX = Math.round(asProvXPerM * Bm);
    asReqXPerM = Math.ceil(asReqBotXTotal / Bm);
    isSteelXPass = isKBotOk && asProvTotalBotX >= asReqBotXTotal;

    lines.push({
      ref: 'cl. 3.11.3.1\ncl. 3.4.4.4',
      calc: [
        `\\mathbf{\\text{Bottom Longitudinal Steel (X-Dir Cantilevers):}}`,
        `M_{x,\\text{cant}} = \\max(${mCant1.toFixed(1)}, ${mCant2.toFixed(1)}) = ${maxCantBottomM.toFixed(2)}\\text{ kNm}`,
        `K = \\frac{${maxCantBottomM.toFixed(2)} \\times 10^6}{${provB} \\times ${dx.toFixed(1)}^2 \\times ${fcu}} = ${flexBotX.K.toFixed(4)} ${isKBotOk ? '\\le 0.156\\;\\checkmark' : '> 0.156\\;\\text{FAIL (increase h)}'}`,
        `z = ${flexBotX.z.toFixed(1)}\\text{ mm},\\quad A_{st} = ${flexBotX.AstReq}\\text{ mm}^2,\\quad A_{s,\\text{req}} = ${asReqBotXTotal}\\text{ mm}^2\\;(${asReqXPerM}\\text{ mm}^2\\text{/m})`,
        `\\text{Provide Btm Y}${providedBarDiameterX}\\text{ @ }${providedSpacingX}\\text{ c/c}\\quad (A_{s,\\text{prov}} = ${asProvTotalBotX}\\text{ mm}^2)`,
        `${asProvTotalBotX}\\text{ mm}^2 ${asProvTotalBotX >= asReqBotXTotal ? '\\ge ' + asReqBotXTotal + '\\text{ mm}^2\\quad \\checkmark' : '< ' + asReqBotXTotal + '\\text{ mm}^2\\quad \\text{FAIL}'}`,
      ],
      output: `M_cant = ${maxCantBottomM.toFixed(1)} kNm\nBtm Y${providedBarDiameterX}@${providedSpacingX}`,
      isCheckPassed: isSteelXPass,
    });

    // Flexural 3: TRANSVERSE Bottom Steel (Y-Direction under governing column strip, per metre)
    const mTransPerM = (govQTrans * Math.pow(bCantComb / 1000, 2)) / 2; // kNm/m under governing column strip
    const flexYPerM = designFlexure(mTransPerM, 1000, dy, fcu, fy);
    const isKyOk = flexYPerM.K <= 0.156;
    maxKVal = Math.max(maxKVal, flexYPerM.K);
    if (!isKyOk) isKAllPass = false;
    const asMinYPerM = Math.round(minSteelRatio * 1000 * h);
    asReqYPerM = Math.max(flexYPerM.AstReq, asMinYPerM);
    isSteelYPass = isKyOk && asProvYPerM >= asReqYPerM;

    lines.push({
      ref: 'cl. 3.11.3.1\ncl. 3.4.4.4',
      calc: [
        `\\mathbf{\\text{Transverse Bottom Steel (Y-Dir Under Governing Column Strip):}}`,
        `\\text{Effective strip pressure } q_{\\text{trans}} = ${govQTrans.toFixed(1)}\\text{ kN/m}^2,\\quad B_{\\text{cant}} = ${(bCantComb / 1000).toFixed(3)}\\text{ m}`,
        `M_y = \\frac{q_{\\text{trans}} B_{\\text{cant}}^2}{2} = ${mTransPerM.toFixed(2)}\\text{ kNm/m}`,
        `K = \\frac{${mTransPerM.toFixed(2)} \\times 10^6}{1000 \\times ${dy.toFixed(1)}^2 \\times ${fcu}} = ${flexYPerM.K.toFixed(4)} ${isKyOk ? '\\le 0.156\\;\\checkmark' : '> 0.156\\;\\text{FAIL (increase h)}'}`,
        `A_{st} = ${flexYPerM.AstReq}\\text{ mm}^2\\text{/m},\\quad A_{s,\\min} = ${asMinYPerM}\\text{ mm}^2\\text{/m} \\implies A_{s,\\text{req}} = ${asReqYPerM}\\text{ mm}^2\\text{/m}`,
        `\\text{Provide Y}${providedBarDiameterY}\\text{ @ }${providedSpacingY}\\text{ c/c}\\quad (A_{s,\\text{prov}} = ${asProvYPerM}\\text{ mm}^2\\text{/m})`,
        `${asProvYPerM}\\text{ mm}^2\\text{/m} ${asProvYPerM >= asReqYPerM ? '\\ge ' + asReqYPerM + '\\text{ mm}^2\\text{/m}\\quad \\checkmark' : '< ' + asReqYPerM + '\\text{ mm}^2\\text{/m}\\quad \\text{FAIL}'}`,
      ],
      output: `My = ${mTransPerM.toFixed(1)} kNm/m\nProvide Y${providedBarDiameterY}@${providedSpacingY}`,
      isCheckPassed: isSteelYPass,
    });
  }

  // -------------------------------------------------------------------------
  // 5. BS 8110 DETAILING, SPACING, BAND CONCENTRATION & ANCHORAGE CHECKS
  // -------------------------------------------------------------------------
  const maxAllowedSpacingX = Math.min(Math.round(3 * dx), 750);
  const maxAllowedSpacingY = Math.min(Math.round(3 * dy), 750);
  const maxAllowedSpacingTop = Math.min(Math.round(3 * dTopX), 750);
  const isSpacingMaxOk =
    providedSpacingX <= maxAllowedSpacingX &&
    providedSpacingY <= maxAllowedSpacingY &&
    (!isCombined || providedSpacingTopX <= maxAllowedSpacingTop);

  const minClearSpacingX = providedSpacingX - providedBarDiameterX;
  const minClearSpacingY = providedSpacingY - providedBarDiameterY;
  const minClearSpacingTop = providedSpacingTopX - providedBarDiameterTopX;
  const minAllowedClear = 25; // h_agg (20 mm) + 5 mm per Cl. 3.12.11.1
  const isClearSpacingOk =
    minClearSpacingX >= minAllowedClear &&
    minClearSpacingY >= minAllowedClear &&
    (!isCombined || minClearSpacingTop >= minAllowedClear);

  // Tension Anchorage Length (Cl. 3.12.8.4 & Table 3.27)
  const fcuBond = Math.min(40, Math.max(20, fcu));
  const betaTens = fy > 250 ? 0.50 : 0.28;
  const fbu = betaTens * Math.sqrt(fcuBond);
  const maxDia = Math.max(providedBarDiameterX, providedBarDiameterY);
  const anchorageReqMm = Math.ceil(((0.95 * fy) / (4 * fbu)) * maxDia);
  const availEmbedX = Math.max(0, lCant - cover);
  const availEmbedY = Math.max(0, bCant - cover);
  const straightAnchorageOk = availEmbedX >= anchorageReqMm && availEmbedY >= anchorageReqMm;

  // BS 8110 Cl. 3.11.3.2 Band Concentration Check (Isolated rectangular pads)
  const bandLimitX = 1.5 * (cx + 3 * avgD);
  const bandLimitY = 1.5 * (cy + 3 * avgD);
  const needsBandX = !isCombined && lCant > bandLimitX;
  const needsBandY = !isCombined && bCant > bandLimitY;

  const isDetailingPass = isCoverDurabilityOk && isSpacingMaxOk && isClearSpacingOk;

  const detailingCalcLines: string[] = [
    `\\mathbf{\\text{BS 8110 Cover, Spacing, Distribution \\& Anchorage Checks:}}`,
    `\\text{Cover Durability (Table 3.4, ${coverBasisLabel}): } c = ${cover}\\text{ mm } ${isCoverDurabilityOk ? '\\ge ' + minCoverReq + '\\text{ mm}\\;\\checkmark' : '< ' + minCoverReq + '\\text{ mm}\\;\\text{FAIL (50 mm blinding / 75 mm earth)}'}`,
    `\\text{Max Bar Spacing (cl. 3.12.11.2.7): } s_x = ${providedSpacingX} \\le ${maxAllowedSpacingX}\\text{ mm},\\; s_y = ${providedSpacingY} \\le ${maxAllowedSpacingY}\\text{ mm}\\;${isSpacingMaxOk ? '\\checkmark' : '\\text{FAIL}'}`,
    `\\text{Min Clear Spacing (cl. 3.12.11.1): } s_{\\text{clear}} = ${Math.min(minClearSpacingX, minClearSpacingY)}\\text{ mm } ${isClearSpacingOk ? '\\ge' : '<'} ${minAllowedClear}\\text{ mm}\\;${isClearSpacingOk ? '\\checkmark' : '\\text{FAIL}'}`,
    `\\text{Tension Anchorage (cl. 3.12.8.4): } f_{bu} = ${fbu.toFixed(2)}\\text{ N/mm}^2,\\; l_a = ${anchorageReqMm}\\text{ mm}\\;(\\text{avail: } ${Math.min(availEmbedX, availEmbedY).toFixed(0)}\\text{ mm} \\implies ${straightAnchorageOk ? '\\text{Straight OK}' : '\\text{Provide 90}^\\circ\\text{ end bobs}'})`,
  ];

  if (!isCombined) {
    detailingCalcLines.push(
      needsBandX || needsBandY
        ? `\\text{Distribution (cl. 3.11.3.2): } l_c > 1.5(c+3d) \\implies \\text{Place } 2/3\\text{ of steel in central } (c+3d)\\text{ band}`
        : `\\text{Distribution (cl. 3.11.3.2): } l_c \\le 1.5(c+3d) \\implies \\text{Uniform bar spacing across full width OK}`
    );
  }

  lines.push({
    ref: 'Table 3.4\ncl. 3.11.3.2\ncl. 3.12.8',
    calc: detailingCalcLines,
    output: `${isDetailingPass ? 'Detailing OK ✔' : 'Detailing FAIL ✘'}\nla = ${anchorageReqMm} mm`,
    isCheckPassed: isDetailingPass,
  });

  const overallPassed =
    isCoverDurabilityOk &&
    isBearingPass &&
    isFaceShearPass &&
    isPunchingPass &&
    isBeamShearPass &&
    isSteelXPass &&
    isSteelYPass &&
    (!isCombined || isSteelTopXPass) &&
    isDetailingPass;

  const failedReasons: string[] = [];
  if (!isCoverDurabilityOk) failedReasons.push(`cover durability (c = ${cover} mm < ${minCoverReq} mm per BS 8110 Table 3.4)`);
  if (!isBearingPass) failedReasons.push(isColFitOk ? 'soil bearing / eccentricity' : 'column geometry fit');
  if (!isFaceShearPass) failedReasons.push('column face shear');
  if (!isPunchingPass) failedReasons.push('1.5d punching shear');
  if (!isBeamShearPass) failedReasons.push('1.0d wide-beam shear');
  if (!isSteelXPass || !isSteelYPass || (isCombined && !isSteelTopXPass)) failedReasons.push('flexural steel / K > 0.156');
  if (!isSpacingMaxOk || !isClearSpacingOk) failedReasons.push('bar spacing');

  const faceShearUtil = maxFaceShearLimit > 0 ? maxFaceStress / maxFaceShearLimit : 0;
  const punchShearUtil = vcPunch > 0 ? maxPunchStress / vcPunch : 0;
  const shearTiers: Array<{ label: string; util: number }> = [
    { label: 'Column Face Shear', util: faceShearUtil },
    { label: '1.5d Punching Shear', util: punchShearUtil },
    { label: '1.0d Wide-Beam Shear (X)', util: beamShearUtilX },
    { label: '1.0d Wide-Beam Shear (Y)', util: beamShearUtilY },
  ];
  const govShear = shearTiers.reduce((best, cur) => (cur.util > best.util ? cur : best), shearTiers[0]);
  const bearingUtilPct = Math.round((slsProfile.wMax / Math.max(qa, 1)) * 1000) / 10;
  const governingShearUtilPct = Math.round(govShear.util * 1000) / 10;
  const flexureKUtilPct = Math.round((maxKVal / 0.156) * 1000) / 10;
  const concreteVolumeM3 = Number((Lm * Bm * (h / 1000)).toFixed(2));
  const isConcreteDepthPass = isFaceShearPass && isPunchingPass && isBeamShearPass && isKAllPass;

  const economy: FootingEconomySummary | undefined = options?.skipEconomy
    ? undefined
    : computeFootingEconomySummary(input, materials, {
        bearingUtilPct,
        governingShearUtilPct,
        governingShearLabel: govShear.label,
        flexureKUtilPct,
        concreteVolumeM3,
        isBearingPass,
        isConcreteDepthPass,
      });

  return applyVerdictGating({
    title: `${isCombined ? 'Combined Foundation' : 'Pad Footing'} Design (${provL} x ${provB} x ${h} mm)`,
    elementRef: `Foundation Base (${Lm.toFixed(2)}m x ${Bm.toFixed(2)}m)`,
    lines,
    materials,
    diagramType: 'footing',
    diagramData: {
      isCombined,
      provL,
      provB,
      h,
      cx,
      cy,
      col2X,
      col2Y,
      x1Mm,
      x2Mm,
      colDistance,
      momentMx,
      dx,
      dy,
      avgD,
      netUltimatePressure,
      punchBx: diagPunchBx,
      punchBy: diagPunchBy,
      punchPerimeter: diagPunchPerimeter,
      lCant,
      bCant,
      shearSpanX,
      asReqX: asReqXPerM,
      asReqY: asReqYPerM,
      asReqTopX: isCombined ? asReqTopXPerM : undefined,
      providedBarDiameterX,
      providedSpacingX,
      providedBarDiameterY,
      providedSpacingY,
      providedBarDiameterTopX,
      providedSpacingTopX,
      cover,
      minCoverReq,
      isCoverDurabilityOk,
      checks: {
        isCoverDurabilityOk,
        isBearingPass,
        isFaceShearPass,
        isPunchingPass,
        isBeamShearPass,
        isKAllPass,
        isConcreteDepthPass,
        governingShearLabel: govShear.label,
        governingShearUtilPct,
      },
      economy,
    },
    summaryVerdict: {
      status: overallPassed ? 'PASS' : 'FAIL',
      message: overallPassed
        ? `Footing complies with BS 8110-1:1997 Table 3.4 cover durability, soil bearing, three-tier shear, flexure, and detailing criteria.`
        : `Design check failed (${failedReasons.join(', ')}). Increase base dimensions, depth, cover, or reinforcement.`,
    },
  });
}

/**
 * Recommends preliminary BS 8110 plan dimensions (L x B, rounded to 100 mm) and depth (h, rounded to 50 mm)
 * directly from allowable soil bearing qa, column sizes, and column loads before designing the member.
 */
export function recommendFootingDimensions(
  input: FootingInput,
  materials: MaterialProperties
): {
  recL: number;
  recB: number;
  minH: number;
  trialH: number;
} {
  const isCombined = input.type === 'combined';
  const qa = Math.max(25, input.allowableBearingCapacity || 150);
  const cx = input.columnX || 350;
  const cy = input.columnY || 350;
  const col2X = input.col2X ?? 350;
  const col2Y = input.col2Y ?? 350;
  const colDist = input.colDistance ?? 3500;
  const s1 = (input.axialLoadGk || 0) + (input.axialLoadQk || 0);
  const s2 = isCombined ? (input.col2AxialGk || 0) + (input.col2AxialQk || 0) : 0;
  const totalS = Math.max(10, s1 + s2);

  const ceil100 = (mm: number) => Math.ceil(mm / 100) * 100;
  const estAreaM2 = (1.12 * totalS) / qa;

  let recL = 2000;
  let recB = 2000;

  if (!isCombined) {
    // Balanced cantilevers: L - cx ≈ B - cy
    const deltaM = (cx - cy) / 1000;
    const b0M = Math.max(0.8, (-deltaM + Math.sqrt(deltaM * deltaM + 4 * estAreaM2)) / 2);
    const l0M = Math.max(0.8, b0M + deltaM);
    recL = Math.max(ceil100(l0M * 1000), ceil100(cx + 400), 1000);
    recB = Math.max(ceil100(b0M * 1000), ceil100(cy + 400), 1000);
  } else {
    // Combined base: long enough for both columns + balanced centering around resultant
    const minLForCol1 = 2 * ((s2 / totalS) * colDist + cx / 2 + 250);
    const minLForCol2 = 2 * ((s1 / totalS) * colDist + col2X / 2 + 250);
    const minLFixed =
      input.col1EdgeOffset && input.col1EdgeOffset > 0
        ? Math.max(
            input.col1EdgeOffset + colDist + col2X / 2 + 250,
            2 * ((s1 * input.col1EdgeOffset + s2 * (input.col1EdgeOffset + colDist)) / totalS)
          )
        : 0;
    recL = Math.max(ceil100(Math.max(minLForCol1, minLForCol2, minLFixed, colDist + cx / 2 + col2X / 2 + 600)), 2000);
    const bNeededMm = (estAreaM2 / (recL / 1000)) * 1000;
    recB = Math.max(ceil100(bNeededMm), ceil100(Math.max(cy, col2Y) + 600), 1200);
  }

  // Refine L x B using exact bearing & eccentricity check (at nominal trial depth 500 mm)
  const probeBase: FootingInput = {
    ...input,
    providedLengthL: recL,
    providedWidthB: recB,
    thickness: isCombined ? 600 : 450,
    // Use practical nominal steel during preliminary concrete sizing so tiny preset bars don't distort h_min
    providedBarDiameterX: input.providedBarDiameterX >= 16 ? input.providedBarDiameterX : 16,
    providedSpacingX: Math.min(input.providedSpacingX || 175, 175),
    providedBarDiameterY: input.providedBarDiameterY >= 16 ? input.providedBarDiameterY : 16,
    providedSpacingY: Math.min(input.providedSpacingY || 175, 175),
    providedBarDiameterTopX: (input.providedBarDiameterTopX ?? 16) >= 20 ? (input.providedBarDiameterTopX ?? 20) : 20,
    providedSpacingTopX: Math.min(input.providedSpacingTopX ?? 150, 150),
  };

  for (let iter = 0; iter < 40; iter++) {
    const checkRes = runFootingDesign({ ...probeBase, providedLengthL: recL, providedWidthB: recB }, materials, {
      skipEconomy: true,
    });
    if (checkRes.diagramData?.checks?.isBearingPass) break;
    if (!isCombined) {
      if (Math.abs(input.momentMx || 0) > 1) {
        recL += 100;
        if (recL - recB > 800) recB += 100;
      } else if (recL - cx <= recB - cy) {
        recL += 100;
      } else {
        recB += 100;
      }
    } else {
      if (recB < recL * 0.55) recB += 100;
      else recL += 100;
    }
  }

  // Step depth h upward from practical minimum in 50 mm increments to find exact minimum compliant depth
  const startH = isCombined ? 400 : 300;
  let minH = startH;
  for (let hCand = startH; hCand <= 2000; hCand += 50) {
    const resH = runFootingDesign(
      { ...probeBase, providedLengthL: recL, providedWidthB: recB, thickness: hCand },
      materials,
      { skipEconomy: true }
    );
    const ch = resH.diagramData?.checks;
    if (ch?.isBearingPass && ch?.isConcreteDepthPass) {
      minH = hCand;
      break;
    }
    // If deeper self-weight pushed bearing slightly over qa, bump plan area by 100 mm once
    if (ch && !ch.isBearingPass && ch.isConcreteDepthPass) {
      if (!isCombined) {
        recL += 100;
        recB += 100;
      } else {
        recB += 100;
      }
      const retry = runFootingDesign(
        { ...probeBase, providedLengthL: recL, providedWidthB: recB, thickness: hCand },
        materials,
        { skipEconomy: true }
      );
      if (retry.diagramData?.checks?.isBearingPass && retry.diagramData?.checks?.isConcreteDepthPass) {
        minH = hCand;
        break;
      }
    }
    minH = hCand;
  }

  // Suggest conservative trial depth (+50 mm above minimum) so user can design & inspect depth economy
  const trialH = minH + 50;

  return { recL, recB, minH, trialH };
}

function computeFootingEconomySummary(
  input: FootingInput,
  materials: MaterialProperties,
  current: {
    bearingUtilPct: number;
    governingShearUtilPct: number;
    governingShearLabel: string;
    flexureKUtilPct: number;
    concreteVolumeM3: number;
    isBearingPass: boolean;
    isConcreteDepthPass: boolean;
  }
): FootingEconomySummary {
  const rec = recommendFootingDimensions(input, materials);
  const startH = input.type === 'combined' ? 350 : 250;

  // Find minimum passing depth for the user's CURRENT provided L x B and provided rebar
  let minPassingDepthForCurrentPlan: number | null = null;
  for (let hCand = startH; hCand <= 2000; hCand += 50) {
    const probe = runFootingDesign({ ...input, thickness: hCand }, materials, { skipEconomy: true });
    if (probe.diagramData?.checks?.isConcreteDepthPass) {
      minPassingDepthForCurrentPlan = hCand;
      break;
    }
  }

  // Identify which check fails if depth were reduced by 50 mm below minPassingDepthForCurrentPlan
  let limitingCheckIfReduced = current.governingShearLabel;
  if (minPassingDepthForCurrentPlan && minPassingDepthForCurrentPlan > startH) {
    const thinner = runFootingDesign(
      { ...input, thickness: minPassingDepthForCurrentPlan - 50 },
      materials,
      { skipEconomy: true }
    );
    const ch = thinner.diagramData?.checks;
    if (ch) {
      if (!ch.isKAllPass) limitingCheckIfReduced = 'Flexural Limit (K > 0.156)';
      else limitingCheckIfReduced = ch.governingShearLabel || current.governingShearLabel;
    }
  }

  const areaM2 = (input.providedLengthL / 1000) * (input.providedWidthB / 1000);
  const depthDiffMm =
    minPassingDepthForCurrentPlan !== null ? Math.max(0, input.thickness - minPassingDepthForCurrentPlan) : 0;
  const potentialConcreteSavingsM3 = Number((areaM2 * (depthDiffMm / 1000)).toFixed(2));

  let depthStatus: 'optimal' | 'conservative' | 'insufficient' = 'optimal';
  if (!current.isConcreteDepthPass) {
    depthStatus = 'insufficient';
  } else if (minPassingDepthForCurrentPlan !== null && input.thickness >= minPassingDepthForCurrentPlan + 50) {
    depthStatus = 'conservative';
  }

  return {
    recommendedL: rec.recL,
    recommendedB: rec.recB,
    recommendedMinH: rec.minH,
    recommendedTrialH: rec.trialH,
    minPassingDepthForCurrentPlan,
    limitingCheckIfReduced,
    bearingUtilPct: current.bearingUtilPct,
    governingShearUtilPct: current.governingShearUtilPct,
    governingShearLabel: current.governingShearLabel,
    flexureKUtilPct: current.flexureKUtilPct,
    concreteVolumeM3: current.concreteVolumeM3,
    potentialConcreteSavingsM3,
    isBearingPass: current.isBearingPass,
    isConcreteDepthPass: current.isConcreteDepthPass,
    depthStatus,
  };
}
