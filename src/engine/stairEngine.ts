/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * BS 8110-1:1997 Half-Turn (Dog-Legged) Reinforced Concrete Staircase Design Engine
 * Strictly implements the 5-step procedure:
 *   Step 1: Stair Geometry & Proportioning (580 <= 2R + G <= 600, stairwell space checks)
 *   Step 2: Trial Waist & Landing Thickness (h), Cover (c), and Effective Depth (d)
 *   Step 3: Design of Flight 1 & Flight 2 (Cl. 3.10.2.2 effective span, plan loads, reactions, M_flight,
 *           flexure, min/max & distribution steel, Cl. 3.10.2.3 1.15x deflection check, shear check)
 *   Step 4: Design of Intermediate Half-Landing (simply supported transverse span, conservative uniform load
 *           w_u,total = w_u,own + max(R_land/L_land), R_side = wl/2, M_land = wl²/8, Table 3.9 Basic l/d = 20, shear)
 *   Step 5: Detailing & Anchorage Checks (BS 8110-1:1997 Clause 3.12)
 */

import {
  BarDiameter,
  CalcLine,
  FlightEndSupportType,
  MaterialProperties,
  SheetCalculationResult,
  StairInput,
} from '../types/structural';
import {
  calculateDeflectionMF,
  calculateMaxShearStress,
  calculateVc,
  designFlexure,
  getMinimumSteelRatio,
  getSlabAsProvided,
} from './bs8110';
import { applyVerdictGating } from '../utils/sheetIntegrity';

const MAIN_BAR_SIZES: BarDiameter[] = [12, 16, 20, 25, 32];
const DIST_BAR_SIZES: BarDiameter[] = [10, 12, 16, 20];
const STANDARD_SPACINGS_DESC = [300, 275, 250, 225, 200, 175, 150, 125, 100];

function selectOptimalStairRebar(
  asReq: number,
  asMax: number,
  d: number,
  role: 'main' | 'dist'
): { bar: BarDiameter; spacing: number; asProv: number } {
  const sizes = role === 'main' ? MAIN_BAR_SIZES : DIST_BAR_SIZES;
  const maxSpacing = Math.min(Math.round(3 * d), 750);

  for (const bar of sizes) {
    for (const spacing of STANDARD_SPACINGS_DESC) {
      if (spacing > maxSpacing) continue;
      const asProv = getSlabAsProvided(bar, spacing);
      if (asProv >= asReq && asProv <= asMax) {
        return { bar, spacing, asProv };
      }
    }
  }
  const fallbackBar: BarDiameter = sizes[sizes.length - 1];
  return { bar: fallbackBar, spacing: 100, asProv: getSlabAsProvided(fallbackBar, 100) };
}

export interface FlightDesignOutput {
  name: string;
  numRisers: number;
  numGoings: number;
  riseMm: number;
  goingLengthMm: number;
  landingStripMm: number; // min(0.5 * L_landing, 900)
  secondLandingStripMm: number; // End strip when floor-slab (900) or second-landing (min(0.5*L_land2, 900)), else 0
  endSupport: FlightEndSupportType;
  supportWidthMm: number; // Beam/wall width b_sup (mm) when endSupport === 'beam-wall'
  endSupportStripMm: number; // b_sup/2, 900, or min(0.5*L_land2, 900)
  bearingOffsetMm: number;
  effectiveSpanMm: number;
  effectiveSpanM: number;
  goingRatio: number; // L_going / l_flight
  qualifiesFor115: boolean; // >= 0.60 per Cl. 3.10.2.3
  gWaist: number;
  gSteps: number;
  gkGoing: number;
  gkLand: number;
  wuGoing: number;
  wuLand: number;
  wuLand2: number;
  rFloor: number; // kN/m (transferred to second landing when enabled)
  rLand: number; // kN/m (transferred to intermediate half-landing)
  xZeroShearM: number;
  maxMoment: number; // kNm/m
  topSupportMoment: number; // 0.5 * M_flight
  barMain: BarDiameter;
  spMain: number;
  barDist: BarDiameter;
  spDist: number;
  d: number;
  K: number;
  z: number;
  astCalc: number;
  asMin: number;
  asMax: number;
  asReq: number;
  asProv: number;
  isSteelPass: boolean;
  asDistProv: number;
  isDistPass: boolean;
  basicRatio: number;
  fs: number;
  MF: number;
  actualSpanOverD: number;
  allowableSpanOverD: number;
  isDeflPass: boolean;
  vMax: number;
  shearStressV: number;
  vc: number;
  isShearPass: boolean;
  maxSpacingAllowed: number;
  isSpacingPass: boolean;
}

export interface LandingDesignOutput {
  thicknessMm: number;
  landingWidthMm: number; // L_landing
  effectiveSpanMm: number;
  effectiveSpanM: number;
  gSlab: number;
  gkLand: number;
  wuOwnFull: number;
  wuOwn: number; // 0.5 * wuOwnFull (BS 8110 Cl. 3.10.1.2 shared load)
  wuFromFlight1: number; // R_land,1 / L_landing
  wuFromFlight2: number; // R_land,2 / L_landing
  wuFromFlights: number; // max(wuFromFlight1, wuFromFlight2)
  wuTotalUniform: number;
  loadModel: 'uniform-conservative';
  rSideLeft: number; // kN/m
  rSideRight: number; // kN/m
  rSideMax: number; // kN/m
  maxMoment: number; // kNm/m
  barMain: BarDiameter;
  spMain: number;
  barDist: BarDiameter;
  spDist: number;
  d: number;
  K: number;
  z: number;
  astCalc: number;
  asMin: number;
  asMax: number;
  asReq: number;
  asProv: number;
  isSteelPass: boolean;
  asDistProv: number;
  isDistPass: boolean;
  basicRatio: number; // 20 or 26 (NO 1.15x multiplier)
  fs: number;
  MF: number;
  actualSpanOverD: number;
  allowableSpanOverD: number;
  isDeflPass: boolean;
  shearStressV: number;
  vc: number;
  isShearPass: boolean;
  maxSpacingAllowed: number;
  isSpacingPass: boolean;
}

export function runStairDesign(input: StairInput, materials: MaterialProperties): SheetCalculationResult {
  const lines: CalcLine[] = [];
  const { fcu, fy, cover } = materials;
  const concreteDensity = 24; // kN/m³

  // Extract geometry & modelling inputs with safe defaults
  const Hfloor = input.floorHeight || 3000;
  const Lwell = input.wellLength || 4000;
  const Bwell = input.wellWidth || 2550;
  const gGap = input.stairwellGap ?? 150;
  const identicalFlights = input.identicalFlights !== false;
  const autoFlightWidth = Math.max(0, Bwell - gGap) / 2;
  const Bflight1 = autoFlightWidth;
  const Bflight2 = autoFlightWidth;
  const R = input.riser || 150;
  const G = input.going || 290;
  const h = input.waist || 175;
  const hLand = input.landingThickness || h;
  const finishes = input.finishes ?? 1.0;
  const qk = input.liveLoad ?? 3.0;

  const flightSupportBearing = input.flightSupportBearing ?? 115;
  const flightLandingLoadShare = 0.5; // Locked at 50% shared load on perpendicular landing strip (BS 8110 Cl. 3.10.1.2)

  const flight1EndSupport: FlightEndSupportType =
    input.flight1EndSupport || (input.enableSecondLanding ? 'second-landing' : 'beam-wall');
  const flight2EndSupport: FlightEndSupportType =
    input.flight2EndSupport || (input.enableSecondLanding ? 'second-landing' : 'beam-wall');
  const flight1SupportWidth =
    input.flight1SupportWidth ?? Math.round((input.flightSupportBearing ?? 115) * 2);
  const flight2SupportWidth =
    input.flight2SupportWidth ??
    Math.round((input.flight2SupportBearing ?? input.flightSupportBearing ?? 115) * 2);

  const landingSupportBearing = input.landingSupportBearing ?? 115; // Side bearing offset per side (mm)
  const landingLoadModel = 'uniform-conservative' as const;

  const enableSecondLanding =
    Boolean(input.enableSecondLanding) ||
    flight1EndSupport === 'second-landing' ||
    flight2EndSupport === 'second-landing';
  const Llanding2 = enableSecondLanding ? Math.max(300, input.secondLandingLength || 1200) : 0;
  const hLand2 = input.secondLandingThickness || hLand;
  const landing2SupportBearing = input.secondLandingSupportBearing ?? landingSupportBearing;

  const areFlightsIdentical =
    identicalFlights &&
    flight1EndSupport === flight2EndSupport &&
    (flight1EndSupport !== 'beam-wall' || flight1SupportWidth === flight2SupportWidth);

  const manualFlightBar: BarDiameter | undefined =
    input.providedFlightBarDiameter ?? input.providedBarDiameter;
  const manualFlightSpacing: number | undefined =
    input.providedFlightSpacing ?? input.providedSpacing;
  const manualFlightDistBar: BarDiameter | undefined = input.providedFlightDistDiameter;
  const manualFlightDistSpacing: number | undefined = input.providedFlightDistSpacing;

  const manualFlight2Bar: BarDiameter | undefined = areFlightsIdentical
    ? manualFlightBar
    : input.providedFlight2BarDiameter;
  const manualFlight2Spacing: number | undefined = areFlightsIdentical
    ? manualFlightSpacing
    : input.providedFlight2Spacing;
  const manualFlight2DistBar: BarDiameter | undefined = areFlightsIdentical
    ? manualFlightDistBar
    : input.providedFlight2DistDiameter;
  const manualFlight2DistSpacing: number | undefined = areFlightsIdentical
    ? manualFlightDistSpacing
    : input.providedFlight2DistSpacing;

  const manualLandBar: BarDiameter | undefined = input.providedLandingBarDiameter;
  const manualLandSpacing: number | undefined = input.providedLandingSpacing;
  const manualLandDistBar: BarDiameter | undefined = input.providedLandingDistDiameter;
  const manualLandDistSpacing: number | undefined = input.providedLandingDistSpacing;

  const manualLand2Bar: BarDiameter | undefined = input.providedLanding2BarDiameter;
  const manualLand2Spacing: number | undefined = input.providedLanding2Spacing;
  const manualLand2DistBar: BarDiameter | undefined = input.providedLanding2DistDiameter;
  const manualLand2DistSpacing: number | undefined = input.providedLanding2DistSpacing;

  // =========================================================================
  // STEP 1: STAIRCASE GEOMETRY & PROPORTIONING (580 <= 2R + G <= 600)
  // =========================================================================
  const comfortVal = 2 * R + G;
  const isComfortPass = comfortVal >= 580 && comfortVal <= 600;

  // Storey-height-first total riser calculation (same R and G across both flights)
  const rawTotalRisers = Hfloor / R;
  const totalRisers = Math.max(4, Math.round(rawTotalRisers));
  const isWholeTotalRisers = Math.abs(rawTotalRisers - totalRisers) < 0.05;
  const isEvenTotalRisers = totalRisers % 2 === 0;

  let NR1: number;
  let NR2: number;
  if (identicalFlights) {
    NR1 = Math.max(2, Math.floor(totalRisers / 2));
    NR2 = NR1;
  } else {
    const defaultNR1 = Math.ceil(totalRisers / 2);
    const requestedNR1 =
      input.flight1Risers !== undefined
        ? input.flight1Risers
        : input.flight2Risers !== undefined
          ? totalRisers - input.flight2Risers
          : defaultNR1;
    NR1 = Math.max(2, Math.min(totalRisers - 2, Math.round(requestedNR1)));
    NR2 = totalRisers - NR1;
  }

  const Hflight1 = NR1 * R;
  const Hflight2 = NR2 * R;
  const totalRiseCovered = Hflight1 + Hflight2;
  const Hflight = Hflight1; // Intermediate half-landing elevation
  const isStoreyHeightCovered =
    isWholeTotalRisers && Math.abs(totalRiseCovered - Hfloor) < 1;
  const isWholeRisers = isStoreyHeightCovered;

  const NG1 = NR1 - 1;
  const Lgoing1 = NG1 * G;

  const NG2 = NR2 - 1;
  const Lgoing2 = NG2 * G;

  const maxGoingMm = Math.max(Lgoing1, Lgoing2);
  const Llanding = Math.max(300, Lwell - maxGoingMm - (enableSecondLanding ? Llanding2 : 0));
  const maxFlightWidth = Math.max(Bflight1, Bflight2);
  const isLandingLengthPass =
    Llanding >= maxFlightWidth && (!enableSecondLanding || Llanding2 >= maxFlightWidth);

  const requiredWellWidth = Bflight1 + gGap + Bflight2;
  const isWellWidthPass = Bflight1 > 0 && Bflight2 > 0 && Bwell >= requiredWellWidth - 1e-6;

  const hyp = Math.sqrt(R * R + G * G);
  const cosTheta = G / hyp;
  const secTheta = hyp / G;
  const slopeAngleDeg = (Math.atan(R / G) * 180) / Math.PI;

  lines.push({
    ref: '',
    calc: ['STEP 1: STAIRCASE GEOMETRY & PROPORTIONING (HALF-TURN)'],
    output: '',
    isHeader: true,
  });

  lines.push({
    ref: 'BS 8110-1:1997\nSection 3.10',
    calc: [
      `H_{\\text{floor}} = ${Hfloor}\\text{ mm},\\quad R = ${R}\\text{ mm},\\quad G = ${G}\\text{ mm}`,
      `2R + G = 2(${R}) + ${G} = ${comfortVal}\\text{ mm}\\quad (580 \\le 2R + G \\le 600)`,
      `N_{R,\\text{total}} = \\frac{H_{\\text{floor}}}{R} = \\frac{${Hfloor}}{${R}} = ${rawTotalRisers.toFixed(2)} \\approx ${totalRisers}\\text{ risers}`,
      ...(identicalFlights
        ? [
            `N_{R,1} = N_{R,2} = ${NR1}\\text{ risers/flight},\\quad N_G = ${NG1}\\text{ goings},\\quad H_{\\text{flight}} = ${Hflight1}\\text{ mm}`,
            `H_1 + H_2 = (${NR1} + ${NR2}) \\times ${R} = ${totalRiseCovered}\\text{ mm} ${isStoreyHeightCovered ? '=' : '\\ne'} H_{\\text{floor}} (${Hfloor}\\text{ mm})`,
            `L_{\\text{going}} = N_G \\times G = ${NG1} \\times ${G} = ${Lgoing1}\\text{ mm}`,
          ]
        : [
            `\\text{Flight 1: } N_{R,1} = ${NR1},\\; N_{G,1} = ${NG1},\\; H_1 = ${Hflight1}\\text{ mm},\\; L_{\\text{going},1} = ${Lgoing1}\\text{ mm}`,
            `\\text{Flight 2: } N_{R,2} = ${totalRisers} - ${NR1} = ${NR2},\\; N_{G,2} = ${NG2},\\; H_2 = ${Hflight2}\\text{ mm},\\; L_{\\text{going},2} = ${Lgoing2}\\text{ mm}`,
            `H_1 + H_2 = (${NR1} + ${NR2}) \\times ${R} = ${totalRiseCovered}\\text{ mm} ${isStoreyHeightCovered ? '=' : '\\ne'} H_{\\text{floor}} (${Hfloor}\\text{ mm})`,
            `L_{\\text{going},\\max} = \\max(${Lgoing1},\\, ${Lgoing2}) = ${maxGoingMm}\\text{ mm}`,
          ]),
      ...(enableSecondLanding
        ? [
            `L_{\\text{landing},1} = ${Lwell} - ${maxGoingMm} - ${Llanding2} = ${Llanding}\\text{ mm} ${Llanding >= maxFlightWidth ? '\\ge' : '<'} B_{\\text{flight}} (${maxFlightWidth}\\text{ mm})`,
            `L_{\\text{landing},2} = ${Llanding2}\\text{ mm} ${Llanding2 >= maxFlightWidth ? '\\ge' : '<'} B_{\\text{flight}} (${maxFlightWidth}\\text{ mm})`,
          ]
        : [
            `L_{\\text{landing}} = ${Lwell} - ${maxGoingMm} = ${Llanding}\\text{ mm} ${isLandingLengthPass ? '\\ge' : '<'} B_{\\text{flight}} (${maxFlightWidth}\\text{ mm})`,
          ]),
      `B_{\\text{flight},1} = B_{\\text{flight},2} = \\frac{B_{\\text{well}} - g_{\\text{gap}}}{2} = \\frac{${Bwell} - ${gGap}}{2} = ${Bflight1}\\text{ mm}`,
      `\\cos\\theta = ${cosTheta.toFixed(4)},\\quad \\sec\\theta = ${secTheta.toFixed(4)},\\quad \\theta = ${slopeAngleDeg.toFixed(1)}^\\circ`,
    ],
    output: enableSecondLanding
      ? `2R+G = ${comfortVal} mm\n${isStoreyHeightCovered ? `H = ${totalRiseCovered} mm ✔` : 'Check Risers'}\nL1=${Llanding}, L2=${Llanding2}`
      : `2R+G = ${comfortVal} mm\n${isStoreyHeightCovered ? `H = ${totalRiseCovered} mm ✔` : 'Check Risers'}\nL_land = ${Llanding} mm`,
    isCheckPassed: isComfortPass && isStoreyHeightCovered && isWellWidthPass,
  });

  // =========================================================================
  // STEP 2 PARAMETERS & STEP 3 FLIGHT DESIGN (BS 8110-1:1997 Section 3.10)
  // =========================================================================
  const minSteelRatio = getMinimumSteelRatio(fy);
  const minSteelPctLabel = fy <= 250 ? '0.24' : '0.13';
  const vMaxLimit = calculateMaxShearStress(fcu);

  // Baseline basic span/d = 20 for simply supported flights; 1.15x only when explicitly enabled
  const baseFlightTable39 = 20;
  const applyFlight115Boost = Boolean(input.applyFlightDeflectionBoost);
  const flightEstBasicRatio = applyFlight115Boost
    ? Number((baseFlightTable39 * 1.15).toFixed(1))
    : baseFlightTable39;

  const getEndSupportStrip = (support: FlightEndSupportType, supWidthMm: number): number => {
    if (support === 'floor-slab') return 900;
    if (support === 'second-landing') return Math.min(0.5 * Llanding2, 900);
    return Math.max(0, supWidthMm) / 2;
  };
  const estSpan1Mm =
    getEndSupportStrip(flight1EndSupport, flight1SupportWidth) +
    Lgoing1 +
    Math.min(0.5 * Llanding, 900);
  const estSpan2Mm =
    getEndSupportStrip(flight2EndSupport, flight2SupportWidth) +
    Lgoing2 +
    Math.min(0.5 * Llanding, 900);
  const estFlightSpanMm = Math.max(estSpan1Mm, estSpan2Mm);
  const dEstFlight = Math.ceil(estFlightSpanMm / flightEstBasicRatio);

  // =========================================================================
  // STEP 3: DESIGN OF FLIGHT 1 & FLIGHT 2 (BS 8110-1:1997 Section 3.10 & 3.4)
  // =========================================================================
  const designFlight = (
    name: string,
    nRisers: number,
    endSupport: FlightEndSupportType,
    supportWidthMm: number,
    rebarOverride: {
      barMain?: BarDiameter;
      spMain?: number;
      barDist?: BarDiameter;
      spDist?: number;
    }
  ): FlightDesignOutput => {
    const nGoings = nRisers - 1;
    const riseMm = nRisers * R;
    const goingMm = nGoings * G;
    const landingStripMm = Math.min(0.5 * Llanding, 900); // Cl. 3.10.1.3 cap at 0.9 m
    const endSupportStripMm = getEndSupportStrip(endSupport, supportWidthMm);
    const hasFlatEndStrip = endSupport === 'floor-slab' || endSupport === 'second-landing';
    const secondLandingStripMm = hasFlatEndStrip ? endSupportStripMm : 0;
    const bearingOffsetMm = endSupport === 'beam-wall' ? endSupportStripMm : 0;
    const effectiveSpanMm = endSupportStripMm + goingMm + landingStripMm;
    const effectiveSpanM = effectiveSpanMm / 1000;

    // 3.2 Horizontal plan loads (per 1.0 m width)
    const gWaist = concreteDensity * (h / 1000) * secTheta;
    const gSteps = concreteDensity * (R / 2000);
    const gkGoing = gWaist + gSteps + finishes;
    const gkLand = concreteDensity * (h / 1000) + finishes;
    const endStripThickness = endSupport === 'second-landing' ? hLand2 : h;
    const gkEndStrip = concreteDensity * (endStripThickness / 1000) + finishes;

    const wuGoing = 1.4 * gkGoing + 1.6 * qk;
    const wuLandFull = 1.4 * gkLand + 1.6 * qk;
    const wuLand = flightLandingLoadShare * wuLandFull;
    const wuLand2 = hasFlatEndStrip ? flightLandingLoadShare * (1.4 * gkEndStrip + 1.6 * qk) : 0;

    // 3.3 Reactions & Maximum Sagging Bending Moment (Simply Supported Static Equilibrium)
    let rLand = 0;
    let rFloor = 0;
    let xZeroShearM = 0;
    let maxMoment = 0;

    if (hasFlatEndStrip) {
      const lEndStripM = secondLandingStripMm / 1000;
      const lGoingM = goingMm / 1000;
      const lLandStripM = landingStripMm / 1000;

      const totalLoadEnd = wuLand2 * lEndStripM;
      const totalLoadGoing = wuGoing * lGoingM;
      const totalLoadLand = wuLand * lLandStripM;

      const momentAboutStart =
        totalLoadEnd * (lEndStripM / 2) +
        totalLoadGoing * (lEndStripM + lGoingM / 2) +
        totalLoadLand * (lEndStripM + lGoingM + lLandStripM / 2);

      rLand = momentAboutStart / effectiveSpanM;
      rFloor = totalLoadEnd + totalLoadGoing + totalLoadLand - rLand;

      if (rFloor <= totalLoadEnd) {
        xZeroShearM = wuLand2 > 0 ? rFloor / wuLand2 : 0;
        maxMoment = rFloor * xZeroShearM - 0.5 * wuLand2 * xZeroShearM * xZeroShearM;
      } else if (rFloor <= totalLoadEnd + totalLoadGoing) {
        const xInGoing = (rFloor - totalLoadEnd) / wuGoing;
        xZeroShearM = lEndStripM + xInGoing;
        maxMoment =
          rFloor * xZeroShearM -
          totalLoadEnd * (xZeroShearM - lEndStripM / 2) -
          0.5 * wuGoing * xInGoing * xInGoing;
      } else {
        const xInLand = wuLand > 0 ? (rFloor - totalLoadEnd - totalLoadGoing) / wuLand : 0;
        xZeroShearM = lEndStripM + lGoingM + xInLand;
        maxMoment =
          rFloor * xZeroShearM -
          totalLoadEnd * (xZeroShearM - lEndStripM / 2) -
          totalLoadGoing * (xZeroShearM - lEndStripM - lGoingM / 2) -
          0.5 * wuLand * xInLand * xInLand;
      }
    } else {
      const lGoingM = (bearingOffsetMm + goingMm) / 1000; // zone carrying going UDL from beam/wall centreline
      const lLandStripM = landingStripMm / 1000;

      const totalLoadGoing = wuGoing * lGoingM;
      const totalLoadLand = wuLand * lLandStripM;
      const momentAboutFloor =
        totalLoadGoing * (lGoingM / 2) + totalLoadLand * (lGoingM + lLandStripM / 2);

      rLand = momentAboutFloor / effectiveSpanM;
      rFloor = totalLoadGoing + totalLoadLand - rLand;

      if (rFloor <= totalLoadGoing) {
        xZeroShearM = rFloor / wuGoing;
        maxMoment = rFloor * xZeroShearM - 0.5 * wuGoing * xZeroShearM * xZeroShearM;
      } else {
        const rem = rFloor - totalLoadGoing;
        const xInLand = wuLand > 0 ? rem / wuLand : 0;
        xZeroShearM = lGoingM + xInLand;
        maxMoment =
          rFloor * xZeroShearM -
          totalLoadGoing * (xZeroShearM - lGoingM / 2) -
          0.5 * wuLand * xInLand * xInLand;
      }
    }
    const topSupportMoment = 0.5 * maxMoment;

    // 3.4 Flexural design, Auto-Optimal Bar Selection & Min/Max limits
    const asMin = Math.round(minSteelRatio * 1000 * h);
    const asMax = Math.round(0.04 * 1000 * h);
    const hasManualMain =
      rebarOverride.barMain !== undefined && rebarOverride.spMain !== undefined;

    let selectedMainBar: BarDiameter = hasManualMain ? rebarOverride.barMain! : 12;
    let dThisFlight = h - cover - selectedMainBar / 2;
    let flex = designFlexure(maxMoment, 1000, dThisFlight, fcu, fy);
    let asReq = Math.max(flex.AstReq, asMin);
    let selectedMainSpacing: number;
    let asProv: number;

    if (hasManualMain) {
      selectedMainSpacing = rebarOverride.spMain!;
      asProv = getSlabAsProvided(selectedMainBar, selectedMainSpacing);
    } else {
      let opt = selectOptimalStairRebar(asReq, asMax, dThisFlight, 'main');
      if (opt.bar !== selectedMainBar) {
        selectedMainBar = opt.bar;
        dThisFlight = h - cover - selectedMainBar / 2;
        flex = designFlexure(maxMoment, 1000, dThisFlight, fcu, fy);
        asReq = Math.max(flex.AstReq, asMin);
        opt = selectOptimalStairRebar(asReq, asMax, dThisFlight, 'main');
      }
      selectedMainBar = opt.bar;
      selectedMainSpacing = opt.spacing;
      asProv = opt.asProv;
    }
    const isSteelPass = flex.K <= 0.156 && asProv >= asReq && asProv <= asMax;

    const hasManualDist =
      rebarOverride.barDist !== undefined && rebarOverride.spDist !== undefined;
    let selectedDistBar: BarDiameter;
    let selectedDistSpacing: number;
    let asDistProv: number;
    if (hasManualDist) {
      selectedDistBar = rebarOverride.barDist!;
      selectedDistSpacing = rebarOverride.spDist!;
      asDistProv = getSlabAsProvided(selectedDistBar, selectedDistSpacing);
    } else {
      const optDist = selectOptimalStairRebar(asMin, asMax, dThisFlight, 'dist');
      selectedDistBar = optDist.bar;
      selectedDistSpacing = optDist.spacing;
      asDistProv = optDist.asProv;
    }
    const isDistPass = asDistProv >= asMin;

    // 3.5 Deflection check (Basic l/d = 20 for simply supported flight; 1.15x only when explicitly enabled)
    const goingRatio = goingMm / effectiveSpanMm;
    const qualifiesFor115 = applyFlight115Boost && goingRatio >= 0.6;
    const basicRatio = Number((baseFlightTable39 * (qualifiesFor115 ? 1.15 : 1.0)).toFixed(2));
    const defl = calculateDeflectionMF(fy, asReq, asProv, maxMoment, 1000, dThisFlight);
    const allowableSpanOverD = Number((basicRatio * defl.MF).toFixed(2));
    const actualSpanOverD = Number((effectiveSpanMm / dThisFlight).toFixed(2));
    const isDeflPass = actualSpanOverD <= allowableSpanOverD;

    // 3.6 Shear check (using actual As_prov)
    const vMax = Math.max(rFloor, rLand);
    const shearStressV = (vMax * 1e3) / (1000 * dThisFlight);
    const vc = calculateVc(fcu, asProv, 1000, dThisFlight);
    const isShearPass = shearStressV <= vc && shearStressV <= vMaxLimit;

    // Step 5 Spacing check (Cl. 3.12.11.2.7)
    const maxSpacingAllowed = Math.min(Math.round(3 * dThisFlight), 750);
    const isSpacingPass =
      selectedMainSpacing <= maxSpacingAllowed && selectedDistSpacing <= maxSpacingAllowed;

    return {
      name,
      numRisers: nRisers,
      numGoings: nGoings,
      riseMm,
      goingLengthMm: goingMm,
      landingStripMm,
      secondLandingStripMm,
      endSupport,
      supportWidthMm,
      endSupportStripMm,
      bearingOffsetMm,
      effectiveSpanMm,
      effectiveSpanM,
      goingRatio,
      qualifiesFor115,
      gWaist,
      gSteps,
      gkGoing,
      gkLand,
      wuGoing,
      wuLand,
      wuLand2,
      rFloor,
      rLand,
      xZeroShearM,
      maxMoment,
      topSupportMoment,
      barMain: selectedMainBar,
      spMain: selectedMainSpacing,
      barDist: selectedDistBar,
      spDist: selectedDistSpacing,
      d: dThisFlight,
      K: flex.K,
      z: flex.z,
      astCalc: flex.AstReq,
      asMin,
      asMax,
      asReq,
      asProv,
      isSteelPass,
      asDistProv,
      isDistPass,
      basicRatio,
      fs: defl.fs,
      MF: defl.MF,
      actualSpanOverD,
      allowableSpanOverD,
      isDeflPass,
      vMax,
      shearStressV,
      vc,
      isShearPass,
      maxSpacingAllowed,
      isSpacingPass,
    };
  };

  const flight1 = designFlight(
    areFlightsIdentical ? 'Flight 1 & Flight 2 (Identical)' : 'Flight 1',
    NR1,
    flight1EndSupport,
    flight1SupportWidth,
    {
      barMain: manualFlightBar,
      spMain: manualFlightSpacing,
      barDist: manualFlightDistBar,
      spDist: manualFlightDistSpacing,
    }
  );
  const flight2 = areFlightsIdentical
    ? { ...flight1, name: 'Flight 2 (Symmetric to Flight 1)' }
    : designFlight('Flight 2', NR2, flight2EndSupport, flight2SupportWidth, {
        barMain: manualFlight2Bar,
        spMain: manualFlight2Spacing,
        barDist: manualFlight2DistBar,
        spDist: manualFlight2DistSpacing,
      });

  // =========================================================================
  // LANDING DESIGN HELPER (STEPS 4A & 4B: 50% SHARED OWN LOAD + B_well + 2*b_side)
  // =========================================================================
  const clearWellWidthMm = Bwell;
  const designLanding = (
    thicknessMm: number,
    landingWidthMm: number,
    sideBearingPerSideMm: number,
    rFromF1: number,
    rFromF2: number,
    rebarOverride: {
      barMain?: BarDiameter;
      spMain?: number;
      barDist?: BarDiameter;
      spDist?: number;
    }
  ): LandingDesignOutput => {
    const effectiveSpanMm = clearWellWidthMm + 2 * sideBearingPerSideMm;
    const effectiveSpanM = effectiveSpanMm / 1000;
    const landingWidthM = landingWidthMm / 1000;

    const gSlab = concreteDensity * (thicknessMm / 1000);
    const gkLand = gSlab + finishes;
    const wuOwnFull = 1.4 * gkLand + 1.6 * qk;
    // BS 8110 Cl. 3.10.1.2: 50% of landing own ULS load carried longitudinally by connected flights, 50% transversely
    const wuOwn = 0.5 * wuOwnFull;

    const wuFromFlight1 = rFromF1 / landingWidthM;
    const wuFromFlight2 = rFromF2 / landingWidthM;
    const wuFromFlights = Math.max(wuFromFlight1, wuFromFlight2);
    const wuTotalUniform = wuOwn + wuFromFlights;

    const rSideLeft = (wuTotalUniform * effectiveSpanM) / 2;
    const rSideRight = rSideLeft;
    const rSideMax = rSideLeft;
    const maxMoment = (wuTotalUniform * effectiveSpanM * effectiveSpanM) / 8;

    const asMin = Math.round(minSteelRatio * 1000 * thicknessMm);
    const asMax = Math.round(0.04 * 1000 * thicknessMm);
    const hasManualMain =
      rebarOverride.barMain !== undefined && rebarOverride.spMain !== undefined;

    let selectedMainBar: BarDiameter = hasManualMain ? rebarOverride.barMain! : 12;
    let dLandThis = thicknessMm - cover - selectedMainBar / 2;
    let flex = designFlexure(maxMoment, 1000, dLandThis, fcu, fy);
    let asReq = Math.max(flex.AstReq, asMin);
    let selectedMainSpacing: number;
    let asProv: number;

    if (hasManualMain) {
      selectedMainSpacing = rebarOverride.spMain!;
      asProv = getSlabAsProvided(selectedMainBar, selectedMainSpacing);
    } else {
      let opt = selectOptimalStairRebar(asReq, asMax, dLandThis, 'main');
      if (opt.bar !== selectedMainBar) {
        selectedMainBar = opt.bar;
        dLandThis = thicknessMm - cover - selectedMainBar / 2;
        flex = designFlexure(maxMoment, 1000, dLandThis, fcu, fy);
        asReq = Math.max(flex.AstReq, asMin);
        opt = selectOptimalStairRebar(asReq, asMax, dLandThis, 'main');
      }
      selectedMainBar = opt.bar;
      selectedMainSpacing = opt.spacing;
      asProv = opt.asProv;
    }
    const isSteelPass = flex.K <= 0.156 && asProv >= asReq && asProv <= asMax;

    const hasManualDist =
      rebarOverride.barDist !== undefined && rebarOverride.spDist !== undefined;
    let selectedDistBar: BarDiameter;
    let selectedDistSpacing: number;
    let asDistProv: number;
    if (hasManualDist) {
      selectedDistBar = rebarOverride.barDist!;
      selectedDistSpacing = rebarOverride.spDist!;
      asDistProv = getSlabAsProvided(selectedDistBar, selectedDistSpacing);
    } else {
      const optDist = selectOptimalStairRebar(asMin, asMax, dLandThis, 'dist');
      selectedDistBar = optDist.bar;
      selectedDistSpacing = optDist.spacing;
      asDistProv = optDist.asProv;
    }
    const isDistPass = asDistProv >= asMin;

    // Flat horizontal landing: Simply Supported Table 3.9 Basic l/d = 20 (NO 1.15x multiplier)
    const basicRatio = 20;
    const defl = calculateDeflectionMF(fy, asReq, asProv, maxMoment, 1000, dLandThis);
    const allowableSpanOverD = Number((basicRatio * defl.MF).toFixed(2));
    const actualSpanOverD = Number((effectiveSpanMm / dLandThis).toFixed(2));
    const isDeflPass = actualSpanOverD <= allowableSpanOverD;

    const shearStressV = (rSideMax * 1e3) / (1000 * dLandThis);
    const vc = calculateVc(fcu, asProv, 1000, dLandThis);
    const isShearPass = shearStressV <= vc && shearStressV <= vMaxLimit;

    const maxSpacingAllowed = Math.min(Math.round(3 * dLandThis), 750);
    const isSpacingPass =
      selectedMainSpacing <= maxSpacingAllowed && selectedDistSpacing <= maxSpacingAllowed;

    return {
      thicknessMm,
      landingWidthMm,
      effectiveSpanMm,
      effectiveSpanM,
      gSlab,
      gkLand,
      wuOwnFull,
      wuOwn,
      wuFromFlight1,
      wuFromFlight2,
      wuFromFlights,
      wuTotalUniform,
      loadModel: landingLoadModel,
      rSideLeft,
      rSideRight,
      rSideMax,
      maxMoment,
      barMain: selectedMainBar,
      spMain: selectedMainSpacing,
      barDist: selectedDistBar,
      spDist: selectedDistSpacing,
      d: dLandThis,
      K: flex.K,
      z: flex.z,
      astCalc: flex.AstReq,
      asMin,
      asMax,
      asReq,
      asProv,
      isSteelPass,
      asDistProv,
      isDistPass,
      basicRatio,
      fs: defl.fs,
      MF: defl.MF,
      actualSpanOverD,
      allowableSpanOverD,
      isDeflPass,
      shearStressV,
      vc,
      isShearPass,
      maxSpacingAllowed,
      isSpacingPass,
    };
  };

  const landing = designLanding(
    hLand,
    Llanding,
    landingSupportBearing,
    flight1.rLand,
    flight2.rLand,
    {
      barMain: manualLandBar,
      spMain: manualLandSpacing,
      barDist: manualLandDistBar,
      spDist: manualLandDistSpacing,
    }
  );

  const f1OnLand2 = flight1EndSupport === 'second-landing';
  const f2OnLand2 = flight2EndSupport === 'second-landing';
  const landing2: LandingDesignOutput | undefined = enableSecondLanding
    ? designLanding(
        hLand2,
        Llanding2,
        landing2SupportBearing,
        f1OnLand2 || !f2OnLand2 ? flight1.rFloor : 0,
        f2OnLand2 || !f1OnLand2 ? flight2.rFloor : 0,
        {
          barMain: manualLand2Bar,
          spMain: manualLand2Spacing,
          barDist: manualLand2DistBar,
          spDist: manualLand2DistSpacing,
        }
      )
    : undefined;

  // =========================================================================
  // STEP 2 CALCULATION LINES (USING EXACT SELECTED BAR EFFECTIVE DEPTHS)
  // =========================================================================
  lines.push({
    ref: '',
    calc: ['STEP 2: TRIAL WAIST & LANDING THICKNESS, COVER & EFFECTIVE DEPTH'],
    output: '',
    isHeader: true,
  });

  lines.push({
    ref: 'Table 3.3\nTable 3.9',
    calc: [
      applyFlight115Boost
        ? `\\text{Basic } \\frac{l}{d} \\text{ (Simply Supported)} = ${baseFlightTable39},\\quad \\text{with Cl. 3.10.2.3 } (\\times 1.15) = ${flightEstBasicRatio}`
        : `\\text{Basic } \\frac{l}{d} \\text{ (Simply Supported, Table 3.9)} = ${baseFlightTable39}`,
      `d_{\\text{est}} \\approx \\frac{l_{\\text{flight}}}{${flightEstBasicRatio}} = \\frac{${estFlightSpanMm.toFixed(0)}}{${flightEstBasicRatio}} = ${dEstFlight}\\text{ mm}`,
      enableSecondLanding
        ? `\\text{Trial waist } h = ${h}\\text{ mm},\\quad h_{\\text{land},1} = ${hLand}\\text{ mm},\\quad h_{\\text{land},2} = ${hLand2}\\text{ mm},\\quad c = ${cover}\\text{ mm}`
        : `\\text{Trial waist thickness } h = ${h}\\text{ mm},\\quad \\text{Half-landing thickness } h_{\\text{land}} = ${hLand}\\text{ mm},\\quad c = ${cover}\\text{ mm}`,
      `d_{\\text{flight}${!areFlightsIdentical ? ',1' : ''}} = h - c - \\frac{\\phi}{2} = ${h} - ${cover} - \\frac{${flight1.barMain}}{2} = ${flight1.d.toFixed(0)}\\text{ mm}`,
      ...(!areFlightsIdentical
        ? [
            `d_{\\text{flight},2} = h - c - \\frac{\\phi_2}{2} = ${h} - ${cover} - \\frac{${flight2.barMain}}{2} = ${flight2.d.toFixed(0)}\\text{ mm}`,
          ]
        : []),
      `d_{\\text{land}${enableSecondLanding ? ',1' : ''}} = h_{\\text{land}${enableSecondLanding ? ',1' : ''}} - c - \\frac{\\phi}{2} = ${hLand} - ${cover} - \\frac{${landing.barMain}}{2} = ${landing.d.toFixed(0)}\\text{ mm}`,
      ...(enableSecondLanding && landing2
        ? [
            `d_{\\text{land},2} = h_{\\text{land},2} - c - \\frac{\\phi}{2} = ${hLand2} - ${cover} - \\frac{${landing2.barMain}}{2} = ${landing2.d.toFixed(0)}\\text{ mm}`,
          ]
        : []),
    ],
    output:
      enableSecondLanding && landing2
        ? `h = ${h} mm\nd_fl = ${flight1.d.toFixed(0)} mm\nd_l1=${landing.d.toFixed(0)}, d_l2=${landing2.d.toFixed(0)}`
        : `h = ${h} mm\nd_fl = ${flight1.d.toFixed(0)} mm\nd_ld = ${landing.d.toFixed(0)} mm`,
  });

  // Append Flight Calculation Lines (Step 3)
  const appendFlightLines = (fl: FlightDesignOutput, heading: string) => {
    const flHasFlatEnd = fl.endSupport === 'floor-slab' || fl.endSupport === 'second-landing';
    const endFormulaLine =
      fl.endSupport === 'second-landing'
        ? `\\text{Effective span (2nd Landing): } l_{\\text{flight}} = \\min(0.5 L_{\\text{land},2},\\, 900) + L_{\\text{going}} + \\min(0.5 L_{\\text{land},1},\\, 900)`
        : fl.endSupport === 'floor-slab'
          ? `\\text{Effective span (Floor Slab, 900 mm): } l_{\\text{flight}} = 900 + L_{\\text{going}} + \\min(0.5 L_{\\text{land}},\\, 900)`
          : `\\text{Effective span (Beam/Wall } b_{\\text{sup}}=${fl.supportWidthMm}\\text{): } l_{\\text{flight}} = \\frac{b_{\\text{sup}}}{2} + L_{\\text{going}} + \\min(0.5 L_{\\text{land}},\\, 900)`;

    const endStripLabel =
      fl.endSupport === 'second-landing'
        ? 'Landing 2 centreline'
        : fl.endSupport === 'floor-slab'
          ? 'Floor Slab support'
          : 'Beam/Wall centreline';

    lines.push({
      ref: '',
      calc: [heading],
      output: '',
      isHeader: true,
    });

    lines.push({
      ref: 'cl. 3.10.1.3',
      calc: [
        endFormulaLine,
        `l_{\\text{flight}} = ${fl.endSupportStripMm} + ${fl.goingLengthMm} + ${fl.landingStripMm} = ${fl.effectiveSpanMm.toFixed(0)}\\text{ mm} = ${fl.effectiveSpanM.toFixed(2)}\\text{ m}`,
      ],
      output: `l_eff = ${fl.effectiveSpanM.toFixed(2)} m\n(${fl.effectiveSpanMm.toFixed(0)} mm)`,
    });

    lines.push({
      ref: 'cl. 3.10.1.2\nTable 2.1',
      calc: [
        `g_{\\text{waist}} = 24 \\times ${(h / 1000).toFixed(3)} \\times ${secTheta.toFixed(3)} = ${fl.gWaist.toFixed(2)}\\text{ kN/m}^2`,
        `g_{\\text{steps}} = 24 \\times \\frac{${R}}{2000} = ${fl.gSteps.toFixed(2)}\\text{ kN/m}^2`,
        `g_{k,\\text{going}} = ${fl.gWaist.toFixed(2)} + ${fl.gSteps.toFixed(2)} + ${finishes.toFixed(2)} = ${fl.gkGoing.toFixed(2)}\\text{ kN/m}^2`,
        `g_{k,\\text{land}} = ${(concreteDensity * h / 1000).toFixed(2)} + ${finishes.toFixed(2)} = ${fl.gkLand.toFixed(2)}\\text{ kN/m}^2`,
        `w_{u,\\text{going}} = 1.4(${fl.gkGoing.toFixed(2)}) + 1.6(${qk.toFixed(2)}) = ${fl.wuGoing.toFixed(2)}\\text{ kN/m}`,
        `w_{u,\\text{land}${fl.endSupport === 'second-landing' ? ',1' : ''}} = 0.5[1.4(${fl.gkLand.toFixed(2)}) + 1.6(${qk.toFixed(2)})] = ${fl.wuLand.toFixed(2)}\\text{ kN/m}`,
        ...(fl.endSupport === 'second-landing'
          ? [
              `w_{u,\\text{land},2} = 0.5[1.4(${(concreteDensity * (hLand2 / 1000) + finishes).toFixed(2)}) + 1.6(${qk.toFixed(2)})] = ${fl.wuLand2.toFixed(2)}\\text{ kN/m}`,
            ]
          : fl.endSupport === 'floor-slab'
            ? [
                `w_{u,\\text{slab}} = 0.5[1.4(${fl.gkLand.toFixed(2)}) + 1.6(${qk.toFixed(2)})] = ${fl.wuLand2.toFixed(2)}\\text{ kN/m}\\quad (\\text{900 mm floor strip})`,
              ]
            : []),
      ],
      output: `w_going = ${fl.wuGoing.toFixed(2)}\nw_land = ${fl.wuLand.toFixed(2)}`,
    });

    lines.push({
      ref: 'Simply\nSupported',
      calc: [
        `\\text{Span moment basis: Simply Supported (pin-supported ends)}`,
        fl.endSupport === 'second-landing'
          ? `R_{\\text{land},2} = ${fl.rFloor.toFixed(2)}\\text{ kN/m},\\quad R_{\\text{land},1} = ${fl.rLand.toFixed(2)}\\text{ kN/m}`
          : `R_{\\text{floor}} = ${fl.rFloor.toFixed(2)}\\text{ kN/m},\\quad R_{\\text{land}} = ${fl.rLand.toFixed(2)}\\text{ kN/m}`,
        flHasFlatEnd
          ? `\\text{Zero shear at } x_0 = ${fl.xZeroShearM.toFixed(2)}\\text{ m from ${endStripLabel}}`
          : `x_0 = \\frac{R_{\\text{floor}}}{w_{u,\\text{going}}} = ${fl.xZeroShearM.toFixed(2)}\\text{ m}\\quad (\\text{zero shear})`,
        flHasFlatEnd
          ? `M_{\\text{flight}} = ${fl.maxMoment.toFixed(2)}\\text{ kN}\\cdot\\text{m/m}\\quad (\\text{simply supported max sagging})`
          : `M_{\\text{flight}} = R_{\\text{floor}} x_0 - \\frac{w_{u,\\text{going}} x_0^2}{2} = ${fl.maxMoment.toFixed(2)}\\text{ kN}\\cdot\\text{m/m}`,
      ],
      output:
        fl.endSupport === 'second-landing'
          ? `R_l1 = ${fl.rLand.toFixed(2)}\nR_l2 = ${fl.rFloor.toFixed(2)}\nM_fl = ${fl.maxMoment.toFixed(2)} kNm`
          : `R_land = ${fl.rLand.toFixed(2)} kN/m\nM_fl = ${fl.maxMoment.toFixed(2)} kNm`,
    });

    lines.push({
      ref: 'cl. 3.4.4.4\nTable 3.25\ncl. 3.12.6.1',
      calc: [
        `K = \\frac{M_{\\text{flight}}}{f_{cu} b d^2} = \\frac{${fl.maxMoment.toFixed(2)} \\times 10^6}{${fcu} \\times 1000 \\times ${fl.d.toFixed(0)}^2} = ${fl.K.toFixed(3)} ${fl.K <= 0.156 ? '\\le 0.156' : '> 0.156'}`,
        `z = d\\left[0.5 + \\sqrt{0.25 - \\frac{K}{0.9}}\\right] = ${fl.z.toFixed(1)}\\text{ mm}\\quad (\\le 0.95d)`,
        `A_{st} = \\frac{M_{\\text{flight}}}{0.95 f_y z} = ${fl.astCalc}\\text{ mm}^2/\\text{m},\\quad A_{s,\\min} = ${minSteelPctLabel}\\%\\,bh = ${fl.asMin}\\text{ mm}^2/\\text{m},\\quad A_{s,\\max} = 4\\%\\,bh = ${fl.asMax}\\text{ mm}^2/\\text{m}`,
        `A_{s,\\text{req}} = \\max(A_{st}, A_{s,\\min}) = ${fl.asReq}\\text{ mm}^2/\\text{m}`,
        `\\text{Main Steel: Provide Y}${fl.barMain}\\text{ @ }${fl.spMain}\\text{ c/c } (A_{s,\\text{prov}} = ${fl.asProv}\\text{ mm}^2/\\text{m})`,
        `\\text{Distribution Steel: Provide Y}${fl.barDist}\\text{ @ }${fl.spDist}\\text{ c/c } (A_{s,\\text{dist}} = ${fl.asDistProv}\\text{ mm}^2/\\text{m} ${fl.isDistPass ? '\\ge' : '<'} ${fl.asMin})`,
      ],
      output: `Provide Y${fl.barMain}@${fl.spMain}\n(${fl.asProv} mm²/m)\nDist: Y${fl.barDist}@${fl.spDist}`,
      isCheckPassed: fl.isSteelPass && fl.isDistPass,
    });

    lines.push({
      ref: 'cl. 3.4.6.3\nTable 3.9\nTable 3.10',
      calc: [
        ...(applyFlight115Boost
          ? [
              `\\text{Going ratio } = \\frac{${fl.goingLengthMm}}{${fl.effectiveSpanMm.toFixed(0)}} = ${(fl.goingRatio * 100).toFixed(1)}\\% ${fl.qualifiesFor115 ? '\\ge 60\\% \\implies 1.15\\times \\text{ applied}' : '< 60\\%'}`,
            ]
          : [
              `\\text{Note: Cl. 3.10.2.3 } 1.15\\times \\text{ flight deflection multiplier is intentionally omitted (conservative basic } l/d = ${baseFlightTable39}\\text{)}`,
            ]),
        `\\text{Basic } \\frac{l}{d} = ${baseFlightTable39}${fl.qualifiesFor115 ? ' \\times 1.15' : ''} = ${fl.basicRatio}`,
        `f_s = \\frac{2}{3} f_y \\left(\\frac{A_{s,\\text{req}}}{A_{s,\\text{prov}}}\\right) = ${fl.fs.toFixed(1)}\\text{ N/mm}^2,\\quad MF = ${fl.MF.toFixed(2)} \\le 2.0`,
        `\\text{Permissible } \\frac{l}{d} = ${fl.basicRatio} \\times ${fl.MF.toFixed(2)} = ${fl.allowableSpanOverD}`,
        `\\text{Actual } \\frac{l}{d} = \\frac{${fl.effectiveSpanMm.toFixed(0)}}{${fl.d.toFixed(0)}} = ${fl.actualSpanOverD} ${fl.isDeflPass ? '\\le' : '>'} ${fl.allowableSpanOverD}`,
      ],
      output: fl.isDeflPass ? 'Flight Defl OK ✔' : 'Flight Defl FAIL',
      isCheckPassed: fl.isDeflPass,
    });

    lines.push({
      ref: 'cl. 3.5.5.2\ncl. 3.4.5.2\nTable 3.8',
      calc: [
        `V_{\\max} = \\max(R_{\\text{floor}}, R_{\\text{land}}) = ${fl.vMax.toFixed(2)}\\text{ kN/m}`,
        `v = \\frac{V_{\\max} \\times 10^3}{b d} = \\frac{${fl.vMax.toFixed(2)} \\times 10^3}{1000 \\times ${fl.d.toFixed(0)}} = ${fl.shearStressV.toFixed(2)}\\text{ N/mm}^2 ${fl.isShearPass ? '\\le' : '>'} v_c = ${fl.vc.toFixed(2)}\\text{ N/mm}^2`,
      ],
      output: fl.isShearPass ? 'Flight Shear OK ✔' : 'Flight Shear FAIL',
      isCheckPassed: fl.isShearPass,
    });
  };

  if (areFlightsIdentical) {
    appendFlightLines(flight1, 'STEP 3: DESIGN OF FLIGHT 1 & FLIGHT 2 (SYMMETRIC)');
  } else {
    appendFlightLines(flight1, 'STEP 3A: DESIGN OF FLIGHT 1');
    appendFlightLines(flight2, 'STEP 3B: DESIGN OF FLIGHT 2');
  }

  // =========================================================================
  // STEP 4A: CALCULATION SHEET LINES — INTERMEDIATE HALF-LANDING
  // =========================================================================
  const LlandingM = Llanding / 1000;
  lines.push({
    ref: '',
    calc: [
      enableSecondLanding
        ? 'STEP 4A: DESIGN OF INTERMEDIATE HALF-LANDING (TRANSVERSE SPAN)'
        : 'STEP 4: DESIGN OF INTERMEDIATE HALF-LANDING (TRANSVERSE SPAN)',
    ],
    output: '',
    isHeader: true,
  });

  lines.push({
    ref: 'cl. 3.4.1.2\ncl. 3.10.1.2\nTable 2.1',
    calc: [
      `\\text{Effective span: } l_{\\text{land}} = B_{\\text{well}} + 2 b_{\\text{side}} = ${Bwell} + 2(${landingSupportBearing}) = ${landing.effectiveSpanMm.toFixed(0)}\\text{ mm} = ${landing.effectiveSpanM.toFixed(3)}\\text{ m}`,
      `G_{k,\\text{land}} = 24(${(hLand / 1000).toFixed(3)}) + ${finishes.toFixed(2)} = ${landing.gkLand.toFixed(2)}\\text{ kN/m}^2`,
      `w_{u,\\text{own}} = 0.5[1.4(${landing.gkLand.toFixed(2)}) + 1.6(${qk.toFixed(2)})] = ${landing.wuOwn.toFixed(2)}\\text{ kN/m}\\quad (\\text{50\\% shared, cl. 3.10.1.2})`,
      `w_{u,\\text{from F1}} = \\frac{R_{\\text{land},1}}{L_{\\text{landing}}} = \\frac{${flight1.rLand.toFixed(2)}}{${LlandingM.toFixed(2)}} = ${landing.wuFromFlight1.toFixed(2)}\\text{ kN/m}^2`,
      `w_{u,\\text{from F2}} = \\frac{R_{\\text{land},2}}{L_{\\text{landing}}} = \\frac{${flight2.rLand.toFixed(2)}}{${LlandingM.toFixed(2)}} = ${landing.wuFromFlight2.toFixed(2)}\\text{ kN/m}^2`,
      `\\text{Non-stacked load transfer: Flights occupy adjacent strips } (b_1 = ${Bflight1}\\text{ mm},\\; b_2 = ${Bflight2}\\text{ mm}) \\text{ across } B_{\\text{well}} \\text{ (not stacked)} \\implies w_{u,\\text{flights}} = \\max(w_{u,\\text{F1}}, w_{u,\\text{F2}}) = ${landing.wuFromFlights.toFixed(2)}\\text{ kN/m}^2`,
    ],
    output: `l_land = ${landing.effectiveSpanM.toFixed(3)} m\nw_own = ${landing.wuOwn.toFixed(2)}\n${landing.wuFromFlight1 >= landing.wuFromFlight2 ? `w_from F1 = ${landing.wuFromFlight1.toFixed(2)}` : `w_from F2 = ${landing.wuFromFlight2.toFixed(2)}`}`,
  });

  lines.push({
    ref: 'Simply\nSupported',
    calc: [
      `\\text{Span moment basis: Simply Supported (conservative uniform load)}`,
      `w_{u,\\text{total}} = ${landing.wuOwn.toFixed(2)} + ${landing.wuFromFlights.toFixed(2)} = ${landing.wuTotalUniform.toFixed(2)}\\text{ kN/m}`,
      `R_{\\text{side}} = \\frac{w_{u,\\text{total}} l_{\\text{land}}}{2} = ${landing.rSideMax.toFixed(2)}\\text{ kN/m}`,
      `M_{\\text{land}} = \\frac{w_{u,\\text{total}} l_{\\text{land}}^2}{8} = ${landing.maxMoment.toFixed(2)}\\text{ kN}\\cdot\\text{m/m}`,
    ],
    output: `R_side = ${landing.rSideMax.toFixed(2)} kN/m\nM_land = ${landing.maxMoment.toFixed(2)} kNm`,
  });

  lines.push({
    ref: 'cl. 3.4.4.4\nTable 3.25\ncl. 3.12.6.1',
    calc: [
      `K = \\frac{M_{\\text{land}}}{f_{cu} b d_{\\text{land}}^2} = \\frac{${landing.maxMoment.toFixed(2)} \\times 10^6}{${fcu} \\times 1000 \\times ${landing.d.toFixed(0)}^2} = ${landing.K.toFixed(3)} ${landing.K <= 0.156 ? '\\le 0.156' : '> 0.156'}`,
      `z = ${landing.z.toFixed(1)}\\text{ mm}\\ (\\le 0.95d_{\\text{land}}),\\quad A_{st} = ${landing.astCalc}\\text{ mm}^2/\\text{m}`,
      `A_{s,\\min} = ${landing.asMin}\\text{ mm}^2/\\text{m},\\quad A_{s,\\max} = ${landing.asMax}\\text{ mm}^2/\\text{m},\\quad A_{s,\\text{req}} = ${landing.asReq}\\text{ mm}^2/\\text{m}`,
      `\\text{Main Transverse: Provide Y}${landing.barMain}\\text{ @ }${landing.spMain}\\text{ c/c } (A_{s,\\text{prov}} = ${landing.asProv}\\text{ mm}^2/\\text{m})`,
      `\\text{Distribution Steel: Provide Y}${landing.barDist}\\text{ @ }${landing.spDist}\\text{ c/c } (A_{s,\\text{dist}} = ${landing.asDistProv}\\text{ mm}^2/\\text{m})`,
    ],
    output: `Provide Y${landing.barMain}@${landing.spMain}\n(${landing.asProv} mm²/m)\nDist: Y${landing.barDist}@${landing.spDist}`,
    isCheckPassed: landing.isSteelPass && landing.isDistPass,
  });

  lines.push({
    ref: 'Table 3.9\nTable 3.10\ncl. 3.4.6.3',
    calc: [
      `\\text{Flat horizontal slab (no } 1.15\\times \\text{ flight multiplier): Basic } \\frac{l}{d} = ${landing.basicRatio}`,
      `f_s = \\frac{2}{3} f_y \\left(\\frac{A_{s,\\text{req}}}{A_{s,\\text{prov}}}\\right) = ${landing.fs.toFixed(1)}\\text{ N/mm}^2,\\quad MF = ${landing.MF.toFixed(2)} \\le 2.0`,
      `\\text{Permissible } \\frac{l}{d} = ${landing.basicRatio} \\times ${landing.MF.toFixed(2)} = ${landing.allowableSpanOverD}`,
      `\\text{Actual } \\frac{l}{d} = \\frac{${landing.effectiveSpanMm.toFixed(0)}}{${landing.d.toFixed(0)}} = ${landing.actualSpanOverD} ${landing.isDeflPass ? '\\le' : '>'} ${landing.allowableSpanOverD}`,
    ],
    output: landing.isDeflPass ? 'Landing Defl OK ✔' : 'Landing Defl FAIL',
    isCheckPassed: landing.isDeflPass,
  });

  lines.push({
    ref: 'cl. 3.5.5.2\ncl. 3.4.5.2\nTable 3.8',
    calc: [
      `V = R_{\\text{side}} = ${landing.rSideMax.toFixed(2)}\\text{ kN/m}`,
      `v = \\frac{R_{\\text{side}} \\times 10^3}{b d_{\\text{land}}} = ${landing.shearStressV.toFixed(2)}\\text{ N/mm}^2 ${landing.isShearPass ? '\\le' : '>'} v_c = ${landing.vc.toFixed(2)}\\text{ N/mm}^2`,
    ],
    output: landing.isShearPass ? 'Landing Shear OK ✔' : 'Landing Shear FAIL',
    isCheckPassed: landing.isShearPass,
  });

  // =========================================================================
  // STEP 4B (OPTIONAL): CALCULATION SHEET LINES — SECOND LANDING
  // =========================================================================
  if (enableSecondLanding && landing2) {
    const Llanding2M = Llanding2 / 1000;
    const land2TransferLabel =
      landing2.wuFromFlight1 >= landing2.wuFromFlight2 && (f1OnLand2 || !f2OnLand2)
        ? `w_from F1 = ${landing2.wuFromFlight1.toFixed(2)}`
        : `w_from F2 = ${landing2.wuFromFlight2.toFixed(2)}`;

    lines.push({
      ref: '',
      calc: ['STEP 4B: DESIGN OF SECOND LANDING (TRANSVERSE SPAN)'],
      output: '',
      isHeader: true,
    });

    lines.push({
      ref: 'cl. 3.4.1.2\ncl. 3.10.1.2\nTable 2.1',
      calc: [
        `\\text{Effective span: } l_{\\text{land},2} = B_{\\text{well}} + 2 b_{\\text{side},2} = ${Bwell} + 2(${landing2SupportBearing}) = ${landing2.effectiveSpanMm.toFixed(0)}\\text{ mm} = ${landing2.effectiveSpanM.toFixed(3)}\\text{ m}`,
        `G_{k,\\text{land},2} = 24(${(hLand2 / 1000).toFixed(3)}) + ${finishes.toFixed(2)} = ${landing2.gkLand.toFixed(2)}\\text{ kN/m}^2`,
        `w_{u,\\text{own},2} = 0.5[1.4(${landing2.gkLand.toFixed(2)}) + 1.6(${qk.toFixed(2)})] = ${landing2.wuOwn.toFixed(2)}\\text{ kN/m}\\quad (\\text{50\\% shared, cl. 3.10.1.2})`,
        ...(f1OnLand2 || !f2OnLand2
          ? [
              `w_{u,\\text{from F1}} = \\frac{R_{\\text{land},2}^{(F1)}}{L_{\\text{landing},2}} = \\frac{${flight1.rFloor.toFixed(2)}}{${Llanding2M.toFixed(2)}} = ${landing2.wuFromFlight1.toFixed(2)}\\text{ kN/m}^2`,
            ]
          : []),
        ...(f2OnLand2 || !f1OnLand2
          ? [
              `w_{u,\\text{from F2}} = \\frac{R_{\\text{land},2}^{(F2)}}{L_{\\text{landing},2}} = \\frac{${flight2.rFloor.toFixed(2)}}{${Llanding2M.toFixed(2)}} = ${landing2.wuFromFlight2.toFixed(2)}\\text{ kN/m}^2`,
            ]
          : []),
      ],
      output: `l_land2 = ${landing2.effectiveSpanM.toFixed(3)} m\nw_own2 = ${landing2.wuOwn.toFixed(2)}\n${land2TransferLabel}`,
    });

    lines.push({
      ref: 'Simply\nSupported',
      calc: [
        `\\text{Span moment basis: Simply Supported (conservative uniform load)}`,
        `w_{u,\\text{total},2} = ${landing2.wuOwn.toFixed(2)} + ${landing2.wuFromFlights.toFixed(2)} = ${landing2.wuTotalUniform.toFixed(2)}\\text{ kN/m}`,
        `R_{\\text{side},2} = \\frac{w_{u,\\text{total},2} l_{\\text{land},2}}{2} = ${landing2.rSideMax.toFixed(2)}\\text{ kN/m}`,
        `M_{\\text{land},2} = \\frac{w_{u,\\text{total},2} l_{\\text{land},2}^2}{8} = ${landing2.maxMoment.toFixed(2)}\\text{ kN}\\cdot\\text{m/m}`,
      ],
      output: `R_side2 = ${landing2.rSideMax.toFixed(2)} kN/m\nM_land2 = ${landing2.maxMoment.toFixed(2)} kNm`,
    });

    lines.push({
      ref: 'cl. 3.4.4.4\nTable 3.25\ncl. 3.12.6.1',
      calc: [
        `K = \\frac{M_{\\text{land},2}}{f_{cu} b d_{\\text{land},2}^2} = \\frac{${landing2.maxMoment.toFixed(2)} \\times 10^6}{${fcu} \\times 1000 \\times ${landing2.d.toFixed(0)}^2} = ${landing2.K.toFixed(3)} ${landing2.K <= 0.156 ? '\\le 0.156' : '> 0.156'}`,
        `z = ${landing2.z.toFixed(1)}\\text{ mm}\\ (\\le 0.95d_{\\text{land},2}),\\quad A_{st} = ${landing2.astCalc}\\text{ mm}^2/\\text{m}`,
        `A_{s,\\min} = ${landing2.asMin}\\text{ mm}^2/\\text{m},\\quad A_{s,\\max} = ${landing2.asMax}\\text{ mm}^2/\\text{m},\\quad A_{s,\\text{req}} = ${landing2.asReq}\\text{ mm}^2/\\text{m}`,
        `\\text{Main Transverse: Provide Y}${landing2.barMain}\\text{ @ }${landing2.spMain}\\text{ c/c } (A_{s,\\text{prov}} = ${landing2.asProv}\\text{ mm}^2/\\text{m})`,
        `\\text{Distribution Steel: Provide Y}${landing2.barDist}\\text{ @ }${landing2.spDist}\\text{ c/c } (A_{s,\\text{dist}} = ${landing2.asDistProv}\\text{ mm}^2/\\text{m})`,
      ],
      output: `Provide Y${landing2.barMain}@${landing2.spMain}\n(${landing2.asProv} mm²/m)\nDist: Y${landing2.barDist}@${landing2.spDist}`,
      isCheckPassed: landing2.isSteelPass && landing2.isDistPass,
    });

    lines.push({
      ref: 'Table 3.9\nTable 3.10\ncl. 3.4.6.3',
      calc: [
        `\\text{Flat horizontal slab (no } 1.15\\times \\text{ flight multiplier): Basic } \\frac{l}{d} = ${landing2.basicRatio}`,
        `f_s = \\frac{2}{3} f_y \\left(\\frac{A_{s,\\text{req}}}{A_{s,\\text{prov}}}\\right) = ${landing2.fs.toFixed(1)}\\text{ N/mm}^2,\\quad MF = ${landing2.MF.toFixed(2)} \\le 2.0`,
        `\\text{Permissible } \\frac{l}{d} = ${landing2.basicRatio} \\times ${landing2.MF.toFixed(2)} = ${landing2.allowableSpanOverD}`,
        `\\text{Actual } \\frac{l}{d} = \\frac{${landing2.effectiveSpanMm.toFixed(0)}}{${landing2.d.toFixed(0)}} = ${landing2.actualSpanOverD} ${landing2.isDeflPass ? '\\le' : '>'} ${landing2.allowableSpanOverD}`,
      ],
      output: landing2.isDeflPass ? 'Landing 2 Defl OK ✔' : 'Landing 2 Defl FAIL',
      isCheckPassed: landing2.isDeflPass,
    });

    lines.push({
      ref: 'cl. 3.5.5.2\ncl. 3.4.5.2\nTable 3.8',
      calc: [
        `V = R_{\\text{side},2} = ${landing2.rSideMax.toFixed(2)}\\text{ kN/m}`,
        `v = \\frac{R_{\\text{side},2} \\times 10^3}{b d_{\\text{land},2}} = ${landing2.shearStressV.toFixed(2)}\\text{ N/mm}^2 ${landing2.isShearPass ? '\\le' : '>'} v_c = ${landing2.vc.toFixed(2)}\\text{ N/mm}^2`,
      ],
      output: landing2.isShearPass ? 'Landing 2 Shear OK ✔' : 'Landing 2 Shear FAIL',
      isCheckPassed: landing2.isShearPass,
    });
  }

  // =========================================================================
  // STEP 5: DETAILING & ANCHORAGE CHECKS (BS 8110-1:1997 Clause 3.12)
  // =========================================================================
  // Table 3.26 tension anchorage length: f_bu = beta * sqrt(fcu), beta = 0.50 for deformed type 2
  const betaBond = fy <= 250 ? 0.28 : 0.5;
  const fbu = betaBond * Math.sqrt(Math.min(fcu, 40));
  const lAnchFlightMm = Math.ceil(((0.95 * fy) / (4 * fbu)) * flight1.barMain);
  const lAnchFlight2Mm = Math.ceil(((0.95 * fy) / (4 * fbu)) * flight2.barMain);
  const lAnchLandMm = Math.ceil(((0.95 * fy) / (4 * fbu)) * landing.barMain);
  const lAnchLand2Mm = landing2 ? Math.ceil(((0.95 * fy) / (4 * fbu)) * landing2.barMain) : 0;
  const isAllSpacingPass =
    flight1.isSpacingPass &&
    flight2.isSpacingPass &&
    landing.isSpacingPass &&
    (!landing2 || landing2.isSpacingPass);

  lines.push({
    ref: '',
    calc: ['STEP 5: DETAILING & ANCHORAGE CHECKS (BS 8110-1:1997 CLAUSE 3.12)'],
    output: '',
    isHeader: true,
  });

  lines.push({
    ref: 'cl. 3.12.8\nTable 3.26\ncl. 3.12.11.2.7\ncl. 3.12.9.4',
    calc: [
      `Re-entrant corner (Cl. 3.12.8): Cross (scissor) bottom tension bars straight into opposite compression face — never bend continuously around internal corner.`,
      `f_{bu} = \\beta \\sqrt{f_{cu}} = ${betaBond.toFixed(2)} \\sqrt{${Math.min(fcu, 40)}} = ${fbu.toFixed(2)}\\text{ N/mm}^2\\quad (\\text{Table 3.26})`,
      enableSecondLanding
        ? `l_{\\text{anch}} = \\frac{0.95 f_y}{4 f_{bu}} \\phi \\implies \\text{F1: } ${lAnchFlightMm}${!areFlightsIdentical ? `,\\; \\text{F2: } ${lAnchFlight2Mm}` : ''}\\text{ mm},\\; \\text{L1: } ${lAnchLandMm}\\text{ mm},\\; \\text{L2: } ${lAnchLand2Mm}\\text{ mm}\\quad (f_{bu} = ${fbu.toFixed(2)}\\text{ N/mm}^2)`
        : `l_{\\text{anch}} = \\frac{0.95 f_y}{4 f_{bu}} \\phi \\implies \\text{F1: } ${lAnchFlightMm}${!areFlightsIdentical ? `,\\; \\text{F2: } ${lAnchFlight2Mm}` : ''}\\text{ mm},\\; \\text{Landing: } ${lAnchLandMm}\\text{ mm}\\quad (f_{bu} = ${fbu.toFixed(2)}\\text{ N/mm}^2)`,
      enableSecondLanding && landing2
        ? `\\text{Max spacing: F1 } ${flight1.spMain} \\le ${flight1.maxSpacingAllowed}${!areFlightsIdentical ? `;\\; \\text{F2 } ${flight2.spMain} \\le ${flight2.maxSpacingAllowed}` : ''};\\; \\text{L1 } ${landing.spMain} \\le ${landing.maxSpacingAllowed};\\; \\text{L2 } ${landing2.spMain} \\le ${landing2.maxSpacingAllowed}\\text{ mm}`
        : `\\text{Max spacing: F1 } ${flight1.spMain} \\le ${flight1.maxSpacingAllowed}${!areFlightsIdentical ? `;\\; \\text{F2 } ${flight2.spMain} \\le ${flight2.maxSpacingAllowed}` : ''};\\; \\text{Landing } ${landing.spMain} \\le ${landing.maxSpacingAllowed}\\text{ mm}`,
      `End support anchorage (Cl. 3.12.9.4): Anchor ≥ 50% of mid-span bottom steel into supporting walls/beams.`,
    ],
    output: `${isAllSpacingPass ? 'Detailing OK ✔' : 'Check Spacing'}\nfbu = ${fbu.toFixed(2)} N/mm²\nl_anch = ${lAnchFlightMm} mm`,
    isCheckPassed: isAllSpacingPass,
  });

  // Final verdict checks ONLY actual structural/design checks (bending, shear, deflection, min/max steel, detailing)
  const overallPassed =
    flight1.isSteelPass &&
    flight1.isDistPass &&
    flight1.isDeflPass &&
    flight1.isShearPass &&
    flight2.isSteelPass &&
    flight2.isDistPass &&
    flight2.isDeflPass &&
    flight2.isShearPass &&
    landing.isSteelPass &&
    landing.isDistPass &&
    landing.isDeflPass &&
    landing.isShearPass &&
    (!landing2 ||
      (landing2.isSteelPass &&
        landing2.isDistPass &&
        landing2.isDeflPass &&
        landing2.isShearPass)) &&
    isAllSpacingPass;

  return applyVerdictGating({
    title: enableSecondLanding
      ? `Half-Turn (Dog-Legged) Staircase Design — Flights & Dual Landings`
      : `Half-Turn (Dog-Legged) Staircase Design — Flights & Half-Landing`,
    elementRef: `Half-Turn Staircase (H=${(Hfloor / 1000).toFixed(2)}m, Well ${(Lwell / 1000).toFixed(2)}m × ${(Bwell / 1000).toFixed(2)}m)`,
    lines,
    materials,
    diagramType: 'stair',
    diagramData: {
      R,
      G,
      h,
      hLand,
      hLand2,
      fbu: Number(fbu.toFixed(2)),
      enableSecondLanding,
      Hfloor,
      Hflight,
      Hflight1,
      Hflight2,
      totalRisers,
      isEvenTotalRisers,
      isStoreyHeightCovered,
      Lwell,
      Bwell,
      gGap,
      Bflight1,
      Bflight2,
      Llanding,
      Llanding2,
      comfortVal,
      isComfortPass,
      isWholeRisers,
      isLandingLengthPass,
      isWellWidthPass,
      requiredWellWidth,
      cosTheta,
      secTheta,
      slopeFactor: secTheta,
      slopeAngleDeg,
      dEstFlight,
      identicalFlights,
      areFlightsIdentical,
      flight1EndSupport,
      flight2EndSupport,
      flight1,
      flight2,
      landing,
      landing2,
      lAnchFlightMm,
      lAnchFlight2Mm,
      lAnchLandMm,
      lAnchLand2Mm,
      isAllSpacingPass,
      // Backward-compatible fields for diagram & summary consumers
      flightGoingSpan: flight1.goingLengthMm,
      landingSpan1: enableSecondLanding ? Llanding2 : flightSupportBearing,
      landingSpan2: Llanding,
      totalSpanMeters: flight1.effectiveSpanM,
      maxMoment: flight1.maxMoment,
      asReq: flight1.asReq,
      asProv: flight1.asProv,
      providedBarDiameter: flight1.barMain,
      providedSpacing: flight1.spMain,
      providedFlight2BarDiameter: flight2.barMain,
      providedFlight2Spacing: flight2.spMain,
      providedLandingBarDiameter: landing.barMain,
      providedLandingSpacing: landing.spMain,
      providedLanding2BarDiameter: landing2?.barMain ?? landing.barMain,
      providedLanding2Spacing: landing2?.spMain ?? landing.spMain,
      cover,
    },
    summaryVerdict: {
      status: overallPassed ? 'PASS' : 'FAIL',
      message: overallPassed
        ? `Half-turn staircase satisfies BS 8110-1:1997 structural checks (bending, shear, deflection, reinforcement limits, and Cl. 3.12 detailing) across Flight 1 & 2 and ${enableSecondLanding ? 'Intermediate & Second Landings' : 'Intermediate Half-Landing'}.`
        : `One or more structural design checks failed (bending, shear, deflection, steel limits, or spacing). Review highlighted Flight or Landing checks.`,
    },
  });
}
