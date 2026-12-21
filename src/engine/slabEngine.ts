/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * BS 8110-1:1997 Slab Design Engine (Two-Way, One-Way & Cantilever Slabs)
 * - Two-Way Slab: BS 8110 Table 3.14 (Deflection check strictly on Short-Span Sagging only)
 * - One-Way Slab: Simply Supported (M_sag = wl²/8, M_hog = 0, V = 0.5wl) & Continuous Envelope (M_sag = M_hog = wl²/8, V = 0.625wl)
 * - Cantilever Slab: BS 8110 Cl. 3.5.2 & Table 3.9 (Basic L/d = 7; Deflection check on Main Top Hogging only)
 */

import {
  BarDiameter,
  CalcLine,
  MaterialProperties,
  OneWaySupportCondition,
  SheetCalculationResult,
  SlabInput,
  SlabType,
} from '../types/structural';
import {
  calculateDeflectionMF,
  calculateMaxShearStress,
  calculateVc,
  designFlexure,
  getBarArea,
  getMinimumSteelRatio,
  getSlabAsProvided,
  getTable314Coefficients,
  getTable315Coefficients,
} from './bs8110';
import { applyVerdictGating } from '../utils/sheetIntegrity';

export type SlabShearDesignMode = 'none-required' | 'min-links' | 'designed-links' | 'exceeds-vmax';

export interface SlabShearLinkDesign {
  fyvUsed: number; // N/mm² (capped at 460 per Cl. 3.5.5.1)
  asvOverSvReq: number; // mm²/mm per 1000 mm slab width
  barPrefix: 'R' | 'Y';
  barDiameter: BarDiameter;
  legsPerMeter: number;
  transverseSpacingMm: number; // <= d
  longitudinalSpacingMm: number; // sv <= 0.75d
  asvOverSvProv: number; // mm²/mm per 1000 mm slab width
  summaryLabel: string; // e.g., "Y8 links (5 legs/m @ 200mm transv., sv = 150mm)"
}

export interface SlabShearEdgeCheck {
  edgeLabel: string;
  direction: 'long-edge' | 'short-edge' | 'main-span' | 'support';
  edgeType: 'continuous' | 'discontinuous' | 'support';
  bvSymbol: 'βvx' | 'βvy' | 'coeff';
  bv: number;
  V: number; // kN/m
  d: number; // mm
  asProvided: number; // mm²/m
  steelRatioPct: number; // 100As/(bd)
  v: number; // N/mm²
  vc: number; // N/mm²
  vMax: number; // N/mm²
  shearDesignMode: SlabShearDesignMode;
  linkDesign?: SlabShearLinkDesign;
  isPass: boolean;
  exceedsVc: boolean;
  exceedsVmax: boolean;
  requiresThicknessIncrease: boolean;
}

/**
 * Designs vertical shear links per BS 8110-1:1997 Table 3.16 & Cl. 3.4.5.5 for solid slabs (h > 200 mm)
 * over a unit breadth b = 1000 mm when vc < v <= v_max.
 */
function designSlabShearLinks(
  vRaw: number,
  vcForDesign: number,
  d: number,
  fyvInput: number,
  mode: 'min-links' | 'designed-links'
): SlabShearLinkDesign {
  const b = 1000;
  const fyvUsed = Math.min(Math.max(fyvInput || 250, 250), 460); // Cl. 3.5.5.1: fyv <= 460 N/mm²
  const barPrefix: 'R' | 'Y' = fyvUsed <= 250 ? 'R' : 'Y';
  const minAsvOverSv = (0.4 * b) / (0.95 * fyvUsed);
  const asvOverSvReq =
    mode === 'min-links'
      ? minAsvOverSv
      : Math.max((b * (vRaw - vcForDesign)) / (0.95 * fyvUsed), minAsvOverSv);

  // Max longitudinal link spacing sv <= 0.75d (Cl. 3.4.5.5); max transverse leg spacing <= d (Table 3.16 / Cl. 3.4.5.5)
  const maxSv = Math.max(75, Math.floor((0.75 * d) / 25) * 25);
  const candidateSpacings = [250, 225, 200, 175, 150, 125, 100, 75].filter((s) => s <= maxSv);
  if (candidateSpacings.length === 0) candidateSpacings.push(75);

  const maxTransverse = Math.min(d, 250);
  const baseLegs = Math.max(4, Math.ceil(1000 / Math.max(maxTransverse, 100)));
  const legCandidates = [baseLegs, baseLegs + 1, baseLegs + 2, 8, 10];
  const diaCandidates: BarDiameter[] = [8, 10, 12, 16];

  let chosen: SlabShearLinkDesign | null = null;
  for (const dia of diaCandidates) {
    const areaOneLeg = getBarArea(dia);
    for (const legs of legCandidates) {
      for (const sv of candidateSpacings) {
        const prov = (legs * areaOneLeg) / sv;
        if (prov >= asvOverSvReq) {
          const st = Math.round(1000 / legs);
          chosen = {
            fyvUsed,
            asvOverSvReq: Number(asvOverSvReq.toFixed(3)),
            barPrefix,
            barDiameter: dia,
            legsPerMeter: legs,
            transverseSpacingMm: st,
            longitudinalSpacingMm: sv,
            asvOverSvProv: Number(prov.toFixed(3)),
            summaryLabel: `${barPrefix}${dia} links (${legs} legs/m @ ${st}mm transv., sv = ${sv}mm)`,
          };
          break;
        }
      }
      if (chosen) break;
    }
    if (chosen) break;
  }

  if (!chosen) {
    const dia: BarDiameter = 16;
    const legs = 10;
    const sv = candidateSpacings[candidateSpacings.length - 1];
    const prov = (legs * getBarArea(dia)) / sv;
    const st = Math.round(1000 / legs);
    chosen = {
      fyvUsed,
      asvOverSvReq: Number(asvOverSvReq.toFixed(3)),
      barPrefix,
      barDiameter: dia,
      legsPerMeter: legs,
      transverseSpacingMm: st,
      longitudinalSpacingMm: sv,
      asvOverSvProv: Number(prov.toFixed(3)),
      summaryLabel: `${barPrefix}${dia} links (${legs} legs/m @ ${st}mm transv., sv = ${sv}mm)`,
    };
  }

  return chosen;
}

interface EdgeShearSpec {
  edgeLabel: string;
  direction: 'long-edge' | 'short-edge' | 'main-span' | 'support';
  edgeType: 'continuous' | 'discontinuous' | 'support';
  bvSymbol: 'βvx' | 'βvy' | 'coeff';
  bv: number;
  V: number; // kN/m
  vFormulaTex: string;
  d: number; // mm
  asProvided: number; // mm²/m
}

/**
 * Unified BS 8110-1:1997 Cl. 3.5.5 & Table 3.16 Slab Shear Check & Design:
 * - First confirms whether h > 200 mm.
/**
 * Evaluates slab shear explicitly at every supported edge per BS 8110-1:1997 Cl. 3.5.5, Table 3.8 & Table 3.16:
 * - Always computes V, v = V/(bd), vc, and v_max = min(0.8*sqrt(fcu), 5.0).
 * - If v <= vc and v <= v_max: passes with no shear links required (and notes link omission for h <= 200 mm per Table 3.16 Note 1).
 * - If v > vc and h <= 200 mm: FAILS and requires increasing slab thickness h (links cannot be used in slabs <= 200 mm per Table 3.16 Note 1).
 * - If v > vc and h > 200 mm: designs vertical shear links per Table 3.16 (or fails if v > v_max).
 */
function evaluateSlabShear(
  h: number,
  fcu: number,
  fyv: number,
  isTwoWay: boolean,
  edgeSpecs: EdgeShearSpec[],
  lines: CalcLine[]
): {
  isShearSkipped: boolean;
  shearSkipReason?: string;
  shearChecks: SlabShearEdgeCheck[];
  vMaxLimit: number;
  isShearPass: boolean;
  requiresThicknessIncrease: boolean;
  hasDesignedShearLinks: boolean;
  shearForceV: number;
  shearStressV: number;
  concreteVc: number;
} {
  const vMaxLimit = calculateMaxShearStress(fcu);
  const isThinSlab = h <= 200;

  // Always check shear at every supported edge (no blanket h <= 200 mm skip)
  const shearChecks: SlabShearEdgeCheck[] = edgeSpecs.map((spec) => {
    const vRaw = (spec.V * 1e3) / (1000 * spec.d);
    const vcRaw = calculateVc(fcu, spec.asProvided, 1000, spec.d, 0.67);
    const exceedsVc = vRaw > vcRaw;
    const exceedsVmax = vRaw > vMaxLimit;

    let shearDesignMode: SlabShearDesignMode = 'none-required';
    let linkDesign: SlabShearLinkDesign | undefined = undefined;
    let isPass = true;
    let requiresThicknessIncrease = false;

    if (exceedsVmax) {
      shearDesignMode = 'exceeds-vmax';
      isPass = false;
      requiresThicknessIncrease = true;
    } else if (exceedsVc) {
      if (isThinSlab) {
        // BS 8110 Table 3.16 Note 1: shear reinforcement is not practicable / not permitted for h <= 200 mm -> increase h
        shearDesignMode = 'exceeds-vmax';
        isPass = false;
        requiresThicknessIncrease = true;
      } else {
        // BS 8110 Table 3.16: vc < v <= vc + 0.4 -> min links; vc + 0.4 < v <= v_max -> designed links
        const vcWithLinks = calculateVc(fcu, spec.asProvided, 1000, spec.d, 1.0); // Table 3.8 Note 2 for members with shear links
        shearDesignMode = vRaw <= vcRaw + 0.4 ? 'min-links' : 'designed-links';
        linkDesign = designSlabShearLinks(vRaw, vcWithLinks, spec.d, fyv, shearDesignMode);
        isPass = linkDesign.asvOverSvProv >= linkDesign.asvOverSvReq;
      }
    }

    return {
      edgeLabel: spec.edgeLabel,
      direction: spec.direction,
      edgeType: spec.edgeType,
      bvSymbol: spec.bvSymbol,
      bv: Number(spec.bv.toFixed(4)),
      V: Number(spec.V.toFixed(2)),
      d: Number(spec.d.toFixed(1)),
      asProvided: spec.asProvided,
      steelRatioPct: Number(((100 * spec.asProvided) / (1000 * spec.d)).toFixed(3)),
      v: Number(vRaw.toFixed(2)),
      vc: Number(vcRaw.toFixed(2)),
      vMax: Number(vMaxLimit.toFixed(2)),
      shearDesignMode,
      linkDesign,
      isPass,
      exceedsVc,
      exceedsVmax,
      requiresThicknessIncrease,
    };
  });

  const isShearPass = shearChecks.every((c) => c.isPass);
  const requiresThicknessIncrease = shearChecks.some((c) => c.requiresThicknessIncrease);
  const hasDesignedShearLinks = shearChecks.some(
    (c) => c.shearDesignMode === 'min-links' || c.shearDesignMode === 'designed-links'
  );
  const governingShear = shearChecks.reduce(
    (worst, cur) => (cur.v / Math.max(cur.vc, 0.01) > worst.v / Math.max(worst.vc, 0.01) ? cur : worst),
    shearChecks[0]
  );

  lines.push({
    ref: '',
    calc: [
      'SHEAR CHECK & DESIGN',
      isTwoWay
        ? 'Supported Edges — BS 8110 Cl. 3.5.5, Table 3.15, Table 3.8 & Table 3.16'
        : 'BS 8110 Cl. 3.5.5, Table 3.8 & Table 3.16',
    ],
    output: '',
    isHeader: true,
  });

  lines.push({
    ref: isTwoWay ? 'Clause 3.5.5\nTable 3.15\nTable 3.8' : 'Clause 3.5.5\nTable 3.8\nTable 3.16',
    calc: [
      isThinSlab
        ? `\\text{Slab thickness } h = ${h}\\text{ mm} \\le 200\\text{ mm: Verify } v \\le v_c \\text{ explicitly (shear links omitted per Table 3.16 Note 1 when } v \\le v_c\\text{)}`
        : `\\text{Slab thickness } h = ${h}\\text{ mm} > 200\\text{ mm: Verify } v \\le v_c \\text{ and design Table 3.16 links where } v > v_c`,
      `b = 1000\\text{ mm},\\quad v_{\\max} = \\min(0.8\\sqrt{f_{cu}},\\ 5.0) = \\min(0.8\\sqrt{${fcu}},\\ 5.0) = ${vMaxLimit.toFixed(2)}\\text{ N/mm}^2`,
      `v_c = \\frac{0.79}{1.25}\\left(\\frac{100 A_s}{b d}\\right)^{1/3}\\left(\\frac{400}{d}\\right)^{1/4}\\left(\\frac{f_{cu}}{25}\\right)^{1/3}\\quad \\left(\\frac{100A_s}{bd} \\le 3,\\ \\left(\\frac{400}{d}\\right)^{1/4} \\ge 0.67,\\ f_{cu} \\le 40\\right)`,
    ],
    output: `h = ${h} mm\nvmax = ${vMaxLimit.toFixed(2)} N/mm²\n${shearChecks.length} edge(s) checked`,
  });

  shearChecks.forEach((sc, idx) => {
    const spec = edgeSpecs[idx];
    const bvTex = sc.bvSymbol === 'βvx' ? '\\beta_{vx}' : sc.bvSymbol === 'βvy' ? '\\beta_{vy}' : '\\text{coeff}';
    const bvStr = Number(sc.bv.toFixed(4)).toString();
    const headerDetail =
      sc.bvSymbol === 'coeff'
        ? `\\mathbf{\\text{${sc.edgeLabel}}} \\quad (d = ${sc.d.toFixed(0)}\\text{ mm},\\ A_s = ${sc.asProvided}\\text{ mm}^2/\\text{m})`
        : `\\mathbf{\\text{${sc.edgeLabel}}} \\quad (${bvTex} = ${bvStr},\\ d = ${sc.d.toFixed(0)}\\text{ mm},\\ A_s = ${sc.asProvided}\\text{ mm}^2/\\text{m})`;

    const calcRows: string[] = [
      headerDetail,
      spec.vFormulaTex,
      `v = \\frac{V \\times 10^3}{b d} = \\frac{${sc.V.toFixed(2)} \\times 10^3}{1000 \\times ${sc.d.toFixed(0)}} = ${sc.v.toFixed(2)}\\text{ N/mm}^2`,
      `\\frac{100 A_s}{b d} = ${sc.steelRatioPct.toFixed(2)}\\%, \\quad v_c = ${sc.vc.toFixed(2)}\\text{ N/mm}^2`,
    ];

    let outputText = '';
    if (sc.shearDesignMode === 'none-required') {
      calcRows.push(
        `v = ${sc.v.toFixed(2)} \\le v_c = ${sc.vc.toFixed(2)}\\text{ N/mm}^2 \\text{ and } v \\le v_{\\max} = ${sc.vMax.toFixed(2)}\\text{ N/mm}^2 \\quad \\checkmark\\ (${isThinSlab ? '\\text{No shear links required; } h \\le 200\\text{ mm}' : '\\text{No shear links required}'})`
      );
      outputText = `V = ${sc.V.toFixed(2)} kN\nv = ${sc.v.toFixed(2)} ≤ vc = ${sc.vc.toFixed(2)}\nNo links req.\nPASS ✔`;
    } else if (sc.exceedsVmax) {
      calcRows.push(
        `v = ${sc.v.toFixed(2)} > v_{\\max} = ${sc.vMax.toFixed(2)}\\text{ N/mm}^2 \\quad (\\text{FAIL: Exceeds maximum permissible shear stress — increase slab thickness } h \\text{ or } f_{cu})`
      );
      outputText = `V = ${sc.V.toFixed(2)} kN\nv = ${sc.v.toFixed(2)} > vmax\nFAIL: Increase h`;
    } else if (isThinSlab && sc.exceedsVc) {
      calcRows.push(
        `v = ${sc.v.toFixed(2)} > v_c = ${sc.vc.toFixed(2)}\\text{ N/mm}^2 \\text{ with } h = ${h}\\text{ mm} \\le 200\\text{ mm} \\quad (\\text{FAIL: Shear links not permitted for } h \\le 200\\text{ mm per Table 3.16 Note 1 — increase slab thickness } h)`
      );
      outputText = `V = ${sc.V.toFixed(2)} kN\nv = ${sc.v.toFixed(2)} > vc = ${sc.vc.toFixed(2)}\nFAIL: Increase h`;
    } else if (sc.linkDesign) {
      const ld = sc.linkDesign;
      if (sc.shearDesignMode === 'min-links') {
        calcRows.push(
          `v_c < v = ${sc.v.toFixed(2)} \\le (v_c + 0.4) = ${(sc.vc + 0.4).toFixed(2)}\\text{ N/mm}^2 \\implies \\text{Minimum shear links required (Table 3.16)}`,
          `\\frac{A_{sv}}{s_v} \\ge \\frac{0.4 b}{0.95 f_{yv}} = \\frac{0.4 \\times 1000}{0.95 \\times ${ld.fyvUsed}} = ${ld.asvOverSvReq.toFixed(3)}\\text{ mm}^2/\\text{mm}`
        );
      } else {
        calcRows.push(
          `(v_c + 0.4) < v = ${sc.v.toFixed(2)} \\le v_{\\max} = ${sc.vMax.toFixed(2)}\\text{ N/mm}^2 \\implies \\text{Designed shear links required (Table 3.16)}`,
          `\\frac{A_{sv}}{s_v} \\ge \\frac{b (v - v_c)}{0.95 f_{yv}} = ${ld.asvOverSvReq.toFixed(3)}\\text{ mm}^2/\\text{mm}`
        );
      }
      calcRows.push(
        `\\text{Provide } ${ld.summaryLabel}\\ \\left(\\frac{A_{sv,\\text{prov}}}{s_v} = ${ld.asvOverSvProv.toFixed(3)} \\ge ${ld.asvOverSvReq.toFixed(3)}\\text{ mm}^2/\\text{mm}\\right) \\quad \\checkmark`
      );
      outputText = `V = ${sc.V.toFixed(2)} kN\nv = ${sc.v.toFixed(2)} > vc = ${sc.vc.toFixed(2)}\n${ld.barPrefix}${ld.barDiameter} (${ld.legsPerMeter} legs/m)\nsv = ${ld.longitudinalSpacingMm}mm ✔`;
    }

    lines.push({
      ref: isTwoWay ? 'Table 3.15\nTable 3.8\nTable 3.16' : 'Clause 3.5.5\nTable 3.8\nTable 3.16',
      calc: calcRows,
      output: outputText,
      isCheckPassed: sc.isPass,
    });
  });

  return {
    isShearSkipped: false,
    shearChecks,
    vMaxLimit: Number(vMaxLimit.toFixed(2)),
    isShearPass,
    requiresThicknessIncrease,
    hasDesignedShearLinks,
    shearForceV: governingShear.V,
    shearStressV: governingShear.v,
    concreteVc: governingShear.vc,
  };
}

export interface SlabRegionDesign {
  label: string;
  moment: number; // kNm/m
  d: number; // mm
  K: number;
  la: number;
  z: number;
  astCalc: number; // mm²/m
  asMin: number; // mm²/m
  asGoverning: number; // mm²/m: max(astCalc, asMin)
  minGoverns: boolean; // true if As,min > astCalc
  barDiameter: BarDiameter;
  spacing: number;
  asProvided: number; // mm²/m
  isReinforcementAdequate: boolean;
  deflection?: {
    basicRatio: number;
    fs: number;
    MF: number;
    rawMF: number;
    actualSpanOverD: number;
    allowableSpanOverD: number;
    isAdequate: boolean;
  };
}

const ONE_WAY_CONDITION_LABELS: Record<OneWaySupportCondition, string> = {
  'simply-supported': 'Simply Supported',
  continuous: 'Continuous (Worst-Case Envelope)',
};

export function runSlabDesign(input: SlabInput, materials: MaterialProperties): SheetCalculationResult {
  const lines: CalcLine[] = [];

  const panelId = input.panelId?.trim() || 'Panel 1';
  const slabType: SlabType = input.type || 'two-way';
  const {
    lx,
    ly,
    thickness: h,
    deadSuperimposed,
    liveLoad,
    edgeCondition,
  } = input;
  const { fcu, fy, fyv, cover } = materials;

  // Provided reinforcement inputs
  const barX_span = input.providedBarX_span || input.providedBarX || 10;
  const spX_span = input.providedSpacingX_span || input.providedSpacingX || 200;

  const barX_supp = input.providedBarX_supp || barX_span;
  const spX_supp = input.providedSpacingX_supp || spX_span;

  const barY_span = input.providedBarY_span || input.providedBarY || 10;
  const spY_span = input.providedSpacingY_span || input.providedSpacingY || 200;

  const barY_supp = input.providedBarY_supp || barY_span;
  const spY_supp = input.providedSpacingY_supp || spY_span;

  const barDist: BarDiameter = input.providedBarDist || 8;
  const spDist = input.providedSpacingDist || 200;

  const barCantTop: BarDiameter = input.providedBarCant_top || 12;
  const spCantTop = input.providedSpacingCant_top || 150;

  const rawOneWayCond = input.oneWaySupportCondition as string | undefined;
  const oneWayCond: OneWaySupportCondition =
    rawOneWayCond === 'continuous' || rawOneWayCond?.startsWith('continuous')
      ? 'continuous'
      : 'simply-supported';
  const cantileverSpan = input.cantileverSpan && input.cantileverSpan > 0 ? input.cantileverSpan : 1500;
  const cantileverEdgeLoadGk = Math.max(0, input.cantileverEdgeLoadGk || 0);
  const factoredEdgeLoad = 1.4 * cantileverEdgeLoadGk; // kN/m

  // Ensure lx is always the shorter span for two-way slabs; never round r before interpolating
  const shortLx = slabType === 'two-way' ? Math.min(lx, ly) : lx;
  const longLy = slabType === 'two-way' ? Math.max(lx, ly) : ly;
  const aspectK = shortLx > 0 ? longLy / shortLx : 1.0;
  const treatedAsOneWay = slabType === 'two-way' && aspectK > 2.0;

  // 1. Loading & Total Factored Load (with optional direct Partition Wall Load)
  const concreteDensity = 24; // kN/m³
  const slabSelfWeight = (h / 1000) * concreteDensity;

  const isWallEnabled = !!input.enablePartitionWall;
  const wallH = input.partitionWallHeight !== undefined ? input.partitionWallHeight : 3.0; // m
  const defaultWallSpanMm = slabType === 'cantilever' ? cantileverSpan : lx;
  const wallL =
    input.partitionWallLength !== undefined
      ? input.partitionWallLength
      : Number((defaultWallSpanMm / 1000).toFixed(2)); // m
  const wallThick = (input.partitionWallThickness === 230 ? 230 : 150) as 150 | 230;
  const wallUnitWeight = wallThick === 150 ? 2.75 : 3.47; // kN/m²

  const wallArea = wallH * wallL; // m²
  const totalWallLoad = wallArea * wallUnitWeight; // kN
  const slabArea =
    slabType === 'cantilever'
      ? (cantileverSpan / 1000) * Math.max(ly / 1000, 1.0)
      : (lx / 1000) * (ly / 1000); // m²
  const additionalWallLoad = isWallEnabled && slabArea > 0 ? totalWallLoad / slabArea : 0; // kN/m²

  const totalDeadGk = slabSelfWeight + deadSuperimposed + additionalWallLoad;
  const designLoadN = 1.4 * totalDeadGk + 1.6 * liveLoad;

  // Minimum Reinforcement Calculation per BS 8110 Table 3.25
  const minSteelRatio = getMinimumSteelRatio(fy);
  const minSteelPctLabel = fy <= 250 ? '0.24' : '0.13';
  const asMin = Math.round(minSteelRatio * 1000 * h); // mm²/m

  // Helper function to design a flexural region
  const designRegion = (
    label: string,
    M_kNm: number,
    effD: number,
    barDia: BarDiameter,
    spacing: number,
    runDeflection: boolean,
    spanLength: number,
    basicRatio: number = 26
  ): SlabRegionDesign => {
    let flex = { K: 0, la: 0.95, z: 0.95 * effD, AstReq: 0 };
    if (M_kNm > 0.001) {
      flex = designFlexure(M_kNm, 1000, effD, fcu, fy);
    }
    const astCalc = flex.AstReq;
    const asGoverning = Math.max(astCalc, asMin);
    const minGoverns = asMin > astCalc;
    const asProvided = getSlabAsProvided(barDia, spacing);
    const isReinforcementAdequate = asProvided >= asGoverning;

    let deflection: SlabRegionDesign['deflection'] = undefined;
    if (runDeflection) {
      const deflData = calculateDeflectionMF(fy, asGoverning, asProvided, M_kNm, 1000, effD);
      const allowableSpanOverD = Number((basicRatio * deflData.MF).toFixed(2));
      const actualSpanOverD = Number((spanLength / effD).toFixed(2));
      const isAdequate = actualSpanOverD <= allowableSpanOverD;

      deflection = {
        basicRatio,
        fs: deflData.fs,
        MF: deflData.MF,
        rawMF: deflData.rawMF,
        actualSpanOverD,
        allowableSpanOverD,
        isAdequate,
      };
    }

    return {
      label,
      moment: Number(M_kNm.toFixed(2)),
      d: Number(effD.toFixed(1)),
      K: flex.K,
      la: flex.la,
      z: flex.z,
      astCalc,
      asMin,
      asGoverning,
      minGoverns,
      barDiameter: barDia,
      spacing,
      asProvided,
      isReinforcementAdequate,
      deflection,
    };
  };

  // Helper: Explicit BS 8110 Cl. 3.12.11.2.7 Crack Control & Bar Spacing Check on the Calculation Sheet
  const appendCrackControlSpacingCheck = (
    layers: Array<{ label: string; barDia: number; spacing: number; d: number }>
  ): boolean => {
    const hLimitCrack = fy >= 500 ? 200 : 250; // BS 8110-1:1997 Cl. 3.12.11.2.7
    const isDepthDeemedOk = h <= hLimitCrack;
    const minClearReq = 25; // Cl. 3.12.11.1 (h_agg + 5 mm for 20 mm agg)

    let allLayersOk = true;
    const crackCalcLines: string[] = [
      `\\text{Slab thickness check: } h = ${h}\\text{ mm } ${isDepthDeemedOk ? '\\le ' + hLimitCrack + '\\text{ mm (deemed-to-satisfy crack control)}' : '> ' + hLimitCrack + '\\text{ mm (check bar spacing \\& crack width)}'}`,
      `\\text{Max spacing limit: } s \\le \\min(3d,\\; 750\\text{ mm}),\\quad \\text{Clear spacing: } s_{\\text{clear}} = s - \\phi \\ge ${minClearReq}\\text{ mm}`,
    ];

    layers.forEach((layer) => {
      const sMax = Math.min(Math.round(3 * layer.d), 750);
      const sClear = layer.spacing - layer.barDia;
      const isMaxOk = layer.spacing <= sMax;
      const isMinOk = sClear >= minClearReq;
      const layerOk = isMaxOk && isMinOk;
      if (!layerOk) allLayersOk = false;

      crackCalcLines.push(
        `\\text{${layer.label} (Y${layer.barDia}@${layer.spacing}): } s = ${layer.spacing}\\text{ mm } ${isMaxOk ? '\\le' : '>'} \\min(3 \\times ${layer.d.toFixed(0)}, 750) = ${sMax}\\text{ mm},\\; s_{\\text{clear}} = ${sClear}\\text{ mm } ${isMinOk ? '\\ge' : '<'} ${minClearReq}\\text{ mm}\\;${layerOk ? '\\checkmark' : '\\text{FAIL}'}`
      );
    });

    lines.push({
      ref: '',
      calc: ['Crack Control & Bar Spacing Check'],
      output: '',
      isHeader: true,
    });

    lines.push({
      ref: 'cl. 3.12.11.2.7\ncl. 3.12.11.1',
      calc: crackCalcLines,
      output: allLayersOk ? 'Crack Control OK ✔\nSpacing OK ✔' : 'Spacing FAIL ✘',
      isCheckPassed: allLayersOk,
    });

    return allLayersOk;
  };

  // ==================== 1. SLAB LOADING (COMMON TO ALL SLAB TYPES) ====================
  lines.push({
    ref: '',
    calc: ['SLAB LOADING'],
    output: '',
    isHeader: true,
  });

  const loadingCalcRows: string[] = [
    `\\text{Self-weight } = \\frac{${h}}{1000} \\times 24 = ${(h / 1000).toFixed(2)} \\times 24 = ${slabSelfWeight.toFixed(2)}\\text{ kN/m}^2`,
    `\\text{Finishes \\& Partition Loads} = ${deadSuperimposed.toFixed(2)}\\text{ kN/m}^2`,
  ];

  if (isWallEnabled) {
    loadingCalcRows.push(
      `\\text{Wall Area } = H \\times L_w = ${wallH.toFixed(2)} \\times ${wallL.toFixed(2)} = ${wallArea.toFixed(2)}\\text{ m}^2`,
      `\\text{Total Wall Load } = \\text{Area} \\times \\gamma_w = ${wallArea.toFixed(2)} \\times ${wallUnitWeight.toFixed(2)} = ${totalWallLoad.toFixed(2)}\\text{ kN}`,
      `\\text{Slab Area } = ${slabArea.toFixed(2)}\\text{ m}^2`,
      `\\text{Additional Partition Load } = \\frac{${totalWallLoad.toFixed(2)}}{${slabArea.toFixed(2)}} = ${additionalWallLoad.toFixed(2)}\\text{ kN/m}^2`
    );
  }

  loadingCalcRows.push(
    `\\text{Total Dead Load } G_k = ${totalDeadGk.toFixed(2)}\\text{ kN/m}^2`,
    `\\text{Imposed (Live) Load } Q_k = ${liveLoad.toFixed(2)}\\text{ kN/m}^2`,
    `\\text{Factored Design Load } n = 1.4 G_k + 1.6 Q_k`,
    `\\quad = 1.4(${totalDeadGk.toFixed(2)}) + 1.6(${liveLoad.toFixed(2)}) = ${designLoadN.toFixed(2)}\\text{ kN/m}^2`
  );

  if (slabType === 'cantilever' && cantileverEdgeLoadGk > 0) {
    loadingCalcRows.push(
      `\\text{Free-Edge Line Load } G_{k,\\text{edge}} = ${cantileverEdgeLoadGk.toFixed(2)}\\text{ kN/m}`,
      `\\text{Factored Edge Load } F_{\\text{edge}} = 1.4(${cantileverEdgeLoadGk.toFixed(2)}) = ${factoredEdgeLoad.toFixed(2)}\\text{ kN/m}`
    );
  }

  lines.push({
    ref: 'cl. 3.4.4.1',
    calc: loadingCalcRows,
    output: `Gk = ${totalDeadGk.toFixed(2)} kN/m²\nQk = ${liveLoad.toFixed(2)} kN/m²\nn = ${designLoadN.toFixed(2)} kN/m²`,
  });

  // =========================================================================
  // MODE A: CANTILEVER SLAB (BS 8110-1:1997 Cl. 3.5.2 & Table 3.9 Basic L/d = 7)
  // =========================================================================
  if (slabType === 'cantilever') {
    const lcM = cantileverSpan / 1000;
    const dCant = h - cover - barCantTop / 2;

    const mCant = (designLoadN * lcM * lcM) / 2 + factoredEdgeLoad * lcM;
    const vCant = designLoadN * lcM + factoredEdgeLoad;

    const cantTop = designRegion(
      'Cantilever Main Reinforcement (Top — Support Hogging)',
      mCant,
      dCant,
      barCantTop,
      spCantTop,
      true, // Deflection check ONLY here
      cantileverSpan,
      7 // BS 8110 Table 3.9 Basic L/d = 7 for cantilevers
    );

    const distSteel = designRegion(
      'Distribution Reinforcement (Top Transverse)',
      0,
      dCant - barCantTop / 2 - barDist / 2,
      barDist,
      spDist,
      false, // No deflection check
      cantileverSpan,
      7
    );

    lines.push({
      ref: '',
      calc: ['CANTILEVER SLAB DESIGN'],
      output: '',
      isHeader: true,
    });

    lines.push({
      ref: 'Table 3.3\nCl. 3.5.2',
      calc: [
        `\\mathbf{\\text{Panel ID: } ${panelId} \\text{ (Cantilever Slab)}}`,
        `L_c = ${cantileverSpan}\\text{ mm} = ${lcM.toFixed(2)}\\text{ m}, \\quad h = ${h}\\text{ mm}, \\quad c_{\\text{nom}} = ${cover}\\text{ mm}`,
        `\\text{Effective depth } d = h - c_{\\text{nom}} - \\frac{\\phi}{2} = ${h} - ${cover} - \\frac{${barCantTop}}{2} = ${dCant.toFixed(0)}\\text{ mm}`,
      ],
      output: `Cantilever Slab\nd = ${dCant.toFixed(0)} mm`,
    });

    // Main Top Hogging Flexure
    lines.push({
      ref: '',
      calc: ['Support Hogging Moment (Main Top Reinforcement)'],
      output: '',
      isHeader: true,
    });

    const mFormulaLine =
      cantileverEdgeLoadGk > 0
        ? `M^- = \\frac{n L_c^2}{2} + F_{\\text{edge}} L_c = \\frac{${designLoadN.toFixed(2)} \\times ${lcM.toFixed(2)}^2}{2} + ${factoredEdgeLoad.toFixed(2)} \\times ${lcM.toFixed(2)} = ${mCant.toFixed(2)}\\text{ kN}\\cdot\\text{m/m}`
        : `M^- = \\frac{n L_c^2}{2} = \\frac{${designLoadN.toFixed(2)} \\times ${lcM.toFixed(2)}^2}{2} = ${mCant.toFixed(2)}\\text{ kN}\\cdot\\text{m/m}`;

    lines.push({
      ref: 'Section 3.4.4.4\nTable 3.25',
      calc: [
        mFormulaLine,
        `K = \\frac{M}{b d^2 f_{cu}} = \\frac{${mCant.toFixed(2)} \\times 10^6}{1000 \\times ${dCant.toFixed(0)}^2 \\times ${fcu}} = ${cantTop.K.toFixed(3)} ${cantTop.K <= 0.156 ? '< 0.156' : '> 0.156'}`,
        `z = d\\left[0.5 + \\sqrt{0.25 - \\frac{K}{0.9}}\\right] = ${cantTop.la.toFixed(2)}d = ${cantTop.z.toFixed(1)}\\text{ mm}\\quad (\\le 0.95d)`,
        `A_{st} = \\frac{M}{0.95 f_y z} = \\frac{${mCant.toFixed(2)} \\times 10^6}{0.95 \\times ${fy} \\times ${cantTop.z.toFixed(1)}} = ${cantTop.astCalc}\\text{ mm}^2/\\text{m}`,
        `A_{s,\\min} = ${minSteelPctLabel}\\%\\, b h = ${asMin}\\text{ mm}^2/\\text{m} \\implies A_{s,\\text{req}} = \\max(A_{st}, A_{s,\\min}) = ${cantTop.asGoverning}\\text{ mm}^2/\\text{m}`,
        `\\text{Provide Y}${cantTop.barDiameter}\\text{ @ }${cantTop.spacing}\\text{ c/c TOP } (A_{s,\\text{prov}} = ${cantTop.asProvided}\\text{ mm}^2/\\text{m})`,
      ],
      output: `M⁻ = ${mCant.toFixed(2)} kN·m\nAst = ${cantTop.asGoverning} mm²\nProvide Y${cantTop.barDiameter}@${cantTop.spacing}\nTOP`,
      isCheckPassed: cantTop.isReinforcementAdequate,
    });

    // Cantilever Deflection Check (ONLY on Main Top Hogging)
    if (cantTop.deflection) {
      const mBd2 = ((mCant * 1e3) / (dCant * dCant)).toFixed(2);
      const { fs, MF, rawMF, actualSpanOverD, allowableSpanOverD, isAdequate } = cantTop.deflection;
      const mfFormulaStr =
        rawMF > 2.0
          ? `MF = 0.55 + \\frac{477 - f_s}{120\\left(0.9 + \\frac{M}{b d^2}\\right)} = ${rawMF.toFixed(2)} \\implies \\text{capped at } 2.00`
          : `MF = 0.55 + \\frac{477 - f_s}{120\\left(0.9 + \\frac{M}{b d^2}\\right)} = ${MF.toFixed(2)} \\le 2.00`;
      lines.push({
        ref: 'Table 3.9\nTable 3.10 Eq 7',
        calc: [
          `\\text{Actual } \\frac{L_c}{d} = \\frac{${cantileverSpan}}{${dCant.toFixed(0)}} = ${actualSpanOverD}`,
          `\\text{Basic } \\frac{\\text{Span}}{d} = 7.0 \\quad (\\text{Cantilever, Table 3.9})`,
          `f_s = \\frac{2}{3} f_y \\left(\\frac{A_{s,\\text{req}}}{A_{s,\\text{prov}}}\\right) = \\frac{2}{3} \\times ${fy} \\times \\left(\\frac{${cantTop.asGoverning}}{${cantTop.asProvided}}\\right) = ${fs.toFixed(2)}\\text{ N/mm}^2`,
          `\\frac{M}{b d^2} = \\frac{${mCant.toFixed(2)} \\times 10^6}{1000 \\times ${dCant.toFixed(0)}^2} = ${mBd2}\\text{ N/mm}^2`,
          mfFormulaStr,
          `\\text{Allowable } \\frac{L_c}{d} = 7.0 \\times ${MF.toFixed(2)} = ${allowableSpanOverD}`,
          `${actualSpanOverD} ${isAdequate ? '\\le' : '>'} ${allowableSpanOverD} \\quad ${isAdequate ? '\\checkmark\\ (\\text{Deflection Satisfied})' : '\\text{(Increase thickness or steel)}'}`,
        ],
        output: isAdequate ? 'Deflection OK ✔' : 'Deflection FAIL',
        isCheckPassed: isAdequate,
      });
    }

    // Secondary / Distribution Reinforcement (No Deflection Check)
    lines.push({
      ref: '',
      calc: ['Secondary / Distribution Reinforcement (Top Transverse)'],
      output: '',
      isHeader: true,
    });

    lines.push({
      ref: 'Table 3.25\ncl. 3.12.5.3',
      calc: [
        `A_{s,\\text{dist}} = A_{s,\\min} = ${minSteelPctLabel}\\%\\, b h = ${asMin}\\text{ mm}^2/\\text{m}`,
        `\\text{Provide Y}${distSteel.barDiameter}\\text{ @ }${distSteel.spacing}\\text{ c/c } (A_{s,\\text{prov}} = ${distSteel.asProvided}\\text{ mm}^2/\\text{m})`,
        `\\text{Back-span anchorage: Extend top bars into adjacent span } \\ge \\max(1.5 L_c, 45\\phi) = ${Math.max(Math.round(1.5 * cantileverSpan), 45 * barCantTop)}\\text{ mm}`,
      ],
      output: `Provide Y${distSteel.barDiameter}@${distSteel.spacing}\nDistribution`,
      isCheckPassed: distSteel.isReinforcementAdequate,
    });

    // Shear Check & Design (only performed when h > 200 mm; skipped with no shear risk if h <= 200 mm)
    const shearEval = evaluateSlabShear(
      h,
      fcu,
      fyv,
      false,
      [
        {
          edgeLabel: 'Cantilever Support Face',
          direction: 'support',
          edgeType: 'support',
          bvSymbol: 'coeff',
          bv: 1.0,
          V: vCant,
          vFormulaTex: `V = n L_c ${cantileverEdgeLoadGk > 0 ? '+ F_{\\text{edge}} ' : ''}= ${vCant.toFixed(2)}\\text{ kN/m}`,
          d: dCant,
          asProvided: cantTop.asProvided,
        },
      ],
      lines
    );

    const dCantDist = dCant - barCantTop / 2 - barDist / 2;
    const isSpacingPass = appendCrackControlSpacingCheck([
      { label: 'Main Top Steel', barDia: barCantTop, spacing: spCantTop, d: dCant },
      { label: 'Distribution Steel', barDia: barDist, spacing: spDist, d: dCantDist },
    ]);
    const overallPassed =
      cantTop.isReinforcementAdequate &&
      distSteel.isReinforcementAdequate &&
      (cantTop.deflection?.isAdequate ?? true) &&
      shearEval.isShearPass &&
      isSpacingPass;

    return applyVerdictGating({
      title: `${panelId}: ${h}mm Thick Cantilever Reinforced Concrete Slab`,
      elementRef: `${panelId} (Lc = ${lcM.toFixed(2)}m Cantilever)`,
      lines,
      materials,
      diagramType: 'slab',
      diagramData: {
        slabType: 'cantilever',
        panelId,
        lx: cantileverSpan,
        ly,
        cantileverSpan,
        cantileverEdgeLoadGk,
        factoredEdgeLoad: Number(factoredEdgeLoad.toFixed(2)),
        h,
        dx: dCant,
        dy: dCant - barCantTop / 2 - barDist / 2,
        cover,
        factoredLoadN: Number(designLoadN.toFixed(2)),
        deadLoadGk: Number(totalDeadGk.toFixed(2)),
        selfWeight: Number(slabSelfWeight.toFixed(2)),
        finishesLoad: Number(deadSuperimposed.toFixed(2)),
        liveLoadQk: Number(liveLoad.toFixed(2)),
        shearForceV: shearEval.shearForceV,
        shearStressV: shearEval.shearStressV,
        concreteVc: shearEval.concreteVc,
        vMaxLimit: shearEval.vMaxLimit,
        isShearPass: shearEval.isShearPass,
        isShearSkipped: shearEval.isShearSkipped,
        shearSkipReason: shearEval.shearSkipReason,
        hasDesignedShearLinks: shearEval.hasDesignedShearLinks,
        requiresThicknessIncrease: shearEval.requiresThicknessIncrease,
        shearChecks: shearEval.shearChecks,
        backSpanAnchorageMm: Math.max(Math.round(1.5 * cantileverSpan), 45 * barCantTop),
        regions: {
          cantTop,
          distSteel,
          xSpan: cantTop, // convenience alias
        },
        providedBarX: barCantTop,
        providedSpacingX: spCantTop,
        providedBarY: barDist,
        providedSpacingY: spDist,
        asProvX: cantTop.asProvided,
        asProvY: distSteel.asProvided,
        partitionWall: {
          enabled: isWallEnabled,
          wallHeight: wallH,
          wallLength: wallL,
          wallThickness: wallThick,
          unitWeight: wallUnitWeight,
          wallArea: Number(wallArea.toFixed(2)),
          totalWallLoad: Number(totalWallLoad.toFixed(2)),
          slabArea: Number(slabArea.toFixed(2)),
          additionalWallLoad: Number(additionalWallLoad.toFixed(3)),
          revisedDeadGk: Number(totalDeadGk.toFixed(3)),
          revisedFactoredN: Number(designLoadN.toFixed(2)),
        },
      },
      summaryVerdict: {
        status: overallPassed ? 'PASS' : 'FAIL',
        message: overallPassed
          ? `Cantilever ${panelId} complies with BS 8110-1:1997 hogging flexure, deflection (Basic L/d = 7), ${shearEval.hasDesignedShearLinks ? 'shear (links designed per Table 3.16)' : 'explicit shear (v ≤ vc)'}, crack control, and distribution requirements.`
          : shearEval.requiresThicknessIncrease
            ? `Shear check failed for h = ${h} mm. Increase slab thickness h or concrete grade fcu.`
            : `Cantilever design check failed in one or more criteria. Review highlighted parameters.`,
      },
    });
  }

  // =========================================================================
  // MODE B: ONE-WAY SLAB (Simply Supported & Continuous Worst-Case Envelope)
  // Also used when a Two-Way Slab has ly/lx > 2.0 (no extrapolation past 2.0)
  // =========================================================================
  if (slabType === 'one-way' || treatedAsOneWay) {
    const effLx = shortLx;
    const effLy = longLy;
    const lxM = effLx / 1000;
    const dx = h - cover - barX_span / 2;
    const dDist = dx - barX_span / 2 - barDist / 2;

    const effectiveOneWayCond: OneWaySupportCondition = treatedAsOneWay
      ? edgeCondition === 'four_edges_discontinuous' ||
        edgeCondition === 'two_long_discontinuous' ||
        edgeCondition === 'three_edges_discontinuous_one_short_cont'
        ? 'simply-supported'
        : 'continuous'
      : oneWayCond;

    const isContinuous = effectiveOneWayCond === 'continuous';
    const shearCoeff = isContinuous ? 0.625 : 0.5;
    const basicRatio = isContinuous ? 26 : 20;

    // Simply Supported: M_sag = w*l^2/8, M_hog = 0, V = 0.5*w*l
    // Continuous (Worst-Case Envelope): M_sag = w*l^2/8, M_hog = w*l^2/8, V = 0.625*w*l
    const mSpan = (designLoadN * lxM * lxM) / 8;
    const mSupp = isContinuous ? (designLoadN * lxM * lxM) / 8 : 0;
    const shearForceV = shearCoeff * designLoadN * lxM;

    // Main Span (Sagging) — Deflection Check ONLY here
    const xSpan = designRegion(
      'Main Span Reinforcement (Sagging — Bottom)',
      mSpan,
      dx,
      barX_span,
      spX_span,
      true,
      effLx,
      basicRatio
    );

    // Continuous Support (Hogging) — Only when Continuous (M_hog = w*l^2/8); NO deflection check
    const xSupp = isContinuous
      ? designRegion(
          'Continuous Support Reinforcement (Hogging — Top)',
          mSupp,
          dx,
          barX_supp,
          spX_supp,
          false,
          effLx,
          basicRatio
        )
      : undefined;

    // Distribution Reinforcement (Transverse) — NO deflection check
    const distSteel = designRegion(
      'Secondary / Distribution Reinforcement (Transverse)',
      0,
      dDist,
      barDist,
      spDist,
      false,
      effLy,
      basicRatio
    );

    lines.push({
      ref: '',
      calc: [treatedAsOneWay ? 'ONE-WAY SLAB DESIGN (ly/lx > 2.0)' : 'ONE-WAY SLAB DESIGN'],
      output: '',
      isHeader: true,
    });

    lines.push({
      ref: 'cl. 3.5.2\nTable 3.3',
      calc: [
        `\\mathbf{\\text{Panel ID: } ${panelId} \\text{ (One-Way Slab)}}`,
        ...(treatedAsOneWay
          ? [
              `\\frac{L_y}{L_x} = \\frac{${effLy}}{${effLx}} = ${aspectK.toFixed(2)} > 2.0 \\implies \\text{Do not extrapolate Table 3.14; treated as One-Way Slab}`,
            ]
          : []),
        `L_x = ${effLx}\\text{ mm} = ${lxM.toFixed(2)}\\text{ m}, \\quad h = ${h}\\text{ mm}, \\quad c_{\\text{nom}} = ${cover}\\text{ mm}`,
        `\\text{Support condition: } \\text{${ONE_WAY_CONDITION_LABELS[effectiveOneWayCond]}}`,
        isContinuous
          ? `\\text{Design Envelope: } M_{\\text{sag}} = \\frac{w l^2}{8}, \\quad M_{\\text{hog}} = \\frac{w l^2}{8}, \\quad V = 0.625 w l`
          : `\\text{Design Forces: } M_{\\text{sag}} = \\frac{w l^2}{8}, \\quad M_{\\text{hog}} = 0, \\quad V = \\frac{w l}{2} = 0.5 w l`,
        `\\text{Effective depth } d = h - c_{\\text{nom}} - \\frac{\\phi}{2} = ${h} - ${cover} - \\frac{${barX_span}}{2} = ${dx.toFixed(0)}\\text{ mm}`,
      ],
      output: `One-Way Slab\n${isContinuous ? 'Continuous' : 'Simply Supported'}\nd = ${dx.toFixed(0)} mm`,
    });

    // Main Span Sagging
    lines.push({
      ref: '',
      calc: ['Main Span', 'Maximum Sagging Moment (Bottom Steel)'],
      output: '',
      isHeader: true,
    });

    lines.push({
      ref: 'Section 3.4.4.4\nTable 3.25',
      calc: [
        `M_{\\text{sag}} = \\frac{w l^2}{8} = \\frac{${designLoadN.toFixed(2)} \\times ${lxM.toFixed(2)}^2}{8} = ${mSpan.toFixed(2)}\\text{ kN}\\cdot\\text{m/m}`,
        `K = \\frac{M}{b d^2 f_{cu}} = \\frac{${mSpan.toFixed(2)} \\times 10^6}{1000 \\times ${dx.toFixed(0)}^2 \\times ${fcu}} = ${xSpan.K.toFixed(3)} ${xSpan.K <= 0.156 ? '< 0.156' : '> 0.156'}`,
        `z = d\\left[0.5 + \\sqrt{0.25 - \\frac{K}{0.9}}\\right] = ${xSpan.la.toFixed(2)}d = ${xSpan.z.toFixed(1)}\\text{ mm}\\quad (\\le 0.95d)`,
        `A_{st} = \\frac{M}{0.95 f_y z} = \\frac{${mSpan.toFixed(2)} \\times 10^6}{0.95 \\times ${fy} \\times ${xSpan.z.toFixed(1)}} = ${xSpan.astCalc}\\text{ mm}^2/\\text{m}`,
        `A_{s,\\min} = ${minSteelPctLabel}\\%\\, b h = ${asMin}\\text{ mm}^2/\\text{m} \\implies A_{s,\\text{req}} = ${xSpan.asGoverning}\\text{ mm}^2/\\text{m}`,
        `\\text{Provide Y}${xSpan.barDiameter}\\text{ @ }${xSpan.spacing}\\text{ c/c Btm } (A_{s,\\text{prov}} = ${xSpan.asProvided}\\text{ mm}^2/\\text{m})`,
      ],
      output: `M_sag = ${mSpan.toFixed(2)} kN·m\nAst = ${xSpan.asGoverning} mm²\nProvide Y${xSpan.barDiameter}@${xSpan.spacing}\nBtm`,
      isCheckPassed: xSpan.isReinforcementAdequate,
    });

    // Main Span Deflection Check (ONLY here)
    if (xSpan.deflection) {
      const mBd2 = ((mSpan * 1e3) / (dx * dx)).toFixed(2);
      const { fs, MF, rawMF, actualSpanOverD, allowableSpanOverD, isAdequate } = xSpan.deflection;
      const mfFormulaStr =
        rawMF > 2.0
          ? `MF = 0.55 + \\frac{477 - f_s}{120\\left(0.9 + \\frac{M}{b d^2}\\right)} = ${rawMF.toFixed(2)} \\implies \\text{capped at } 2.00`
          : `MF = 0.55 + \\frac{477 - f_s}{120\\left(0.9 + \\frac{M}{b d^2}\\right)} = ${MF.toFixed(2)} \\le 2.00`;
      lines.push({
        ref: 'Table 3.9\nTable 3.10 Eq 7',
        calc: [
          `\\text{Actual } \\frac{\\text{Span}}{d} = \\frac{${effLx}}{${dx.toFixed(0)}} = ${actualSpanOverD}`,
          `\\text{Basic } \\frac{\\text{Span}}{d} = ${basicRatio} \\quad (${isContinuous ? '\\text{Continuous}' : '\\text{Simply Supported}'})`,
          `f_s = \\frac{2}{3} f_y \\left(\\frac{A_{s,\\text{req}}}{A_{s,\\text{prov}}}\\right) = \\frac{2}{3} \\times ${fy} \\times \\left(\\frac{${xSpan.asGoverning}}{${xSpan.asProvided}}\\right) = ${fs.toFixed(2)}\\text{ N/mm}^2`,
          `\\frac{M}{b d^2} = \\frac{${mSpan.toFixed(2)} \\times 10^6}{1000 \\times ${dx.toFixed(0)}^2} = ${mBd2}\\text{ N/mm}^2`,
          mfFormulaStr,
          `\\text{Allowable } \\frac{\\text{Span}}{d} = ${basicRatio} \\times ${MF.toFixed(2)} = ${allowableSpanOverD}`,
          `${actualSpanOverD} ${isAdequate ? '\\le' : '>'} ${allowableSpanOverD} \\quad ${isAdequate ? '\\checkmark\\ (\\text{Deflection Satisfied})' : '\\text{(Deflection Exceeded)}'}`,
        ],
        output: isAdequate ? 'Deflection OK ✔' : 'Deflection FAIL',
        isCheckPassed: isAdequate,
      });
    }

    // Continuous Support Hogging (only if continuous; M_hog = w*l^2/8; NO deflection check)
    if (xSupp) {
      lines.push({
        ref: '',
        calc: ['Continuous Support', 'Hogging Moment (Top Steel)'],
        output: '',
        isHeader: true,
      });

      lines.push({
        ref: 'Section 3.4.4.4\nTable 3.25',
        calc: [
          `M_{\\text{hog}} = \\frac{w l^2}{8} = \\frac{${designLoadN.toFixed(2)} \\times ${lxM.toFixed(2)}^2}{8} = ${mSupp.toFixed(2)}\\text{ kN}\\cdot\\text{m/m}`,
          `K = \\frac{${mSupp.toFixed(2)} \\times 10^6}{1000 \\times ${dx.toFixed(0)}^2 \\times ${fcu}} = ${xSupp.K.toFixed(3)} ${xSupp.K <= 0.156 ? '< 0.156' : '> 0.156'}`,
          `z = ${xSupp.z.toFixed(1)}\\text{ mm}, \\quad A_{st} = ${xSupp.astCalc}\\text{ mm}^2/\\text{m}`,
          `A_{s,\\text{req}} = \\max(A_{st}, A_{s,\\min}) = ${xSupp.asGoverning}\\text{ mm}^2/\\text{m}`,
          `\\text{Provide Y}${xSupp.barDiameter}\\text{ @ }${xSupp.spacing}\\text{ c/c TOP } (A_{s,\\text{prov}} = ${xSupp.asProvided}\\text{ mm}^2/\\text{m})`,
        ],
        output: `M_hog = ${mSupp.toFixed(2)} kN·m\nAst = ${xSupp.asGoverning} mm²\nProvide Y${xSupp.barDiameter}@${xSupp.spacing}\nTOP`,
        isCheckPassed: xSupp.isReinforcementAdequate,
      });
    }

    // Secondary / Distribution Reinforcement (NO deflection check)
    lines.push({
      ref: '',
      calc: ['Secondary / Distribution Reinforcement (Transverse)'],
      output: '',
      isHeader: true,
    });

    lines.push({
      ref: 'Table 3.25\ncl. 3.12.5.3',
      calc: [
        `A_{s,\\text{dist}} = A_{s,\\min} = ${minSteelPctLabel}\\%\\, b h = ${asMin}\\text{ mm}^2/\\text{m}`,
        `\\text{Provide Y}${distSteel.barDiameter}\\text{ @ }${distSteel.spacing}\\text{ c/c } (A_{s,\\text{prov}} = ${distSteel.asProvided}\\text{ mm}^2/\\text{m})`,
      ],
      output: `Provide Y${distSteel.barDiameter}@${distSteel.spacing}\nDistribution`,
      isCheckPassed: distSteel.isReinforcementAdequate,
    });

    // Shear Check & Design (only performed when h > 200 mm; skipped with no shear risk if h <= 200 mm)
    const oneWayShearAs = isContinuous && xSupp ? xSupp.asProvided : xSpan.asProvided;
    const shearEval = evaluateSlabShear(
      h,
      fcu,
      fyv,
      false,
      [
        {
          edgeLabel: isContinuous ? 'Supported Edge (Continuous)' : 'Supported Edge (Simply Supported)',
          direction: 'main-span',
          edgeType: isContinuous ? 'continuous' : 'discontinuous',
          bvSymbol: 'coeff',
          bv: shearCoeff,
          V: shearForceV,
          vFormulaTex: isContinuous
            ? `V = 0.625 w l = 0.625 \\times ${designLoadN.toFixed(2)} \\times ${lxM.toFixed(2)} = ${shearForceV.toFixed(2)}\\text{ kN/m}`
            : `V = \\frac{w l}{2} = 0.5 \\times ${designLoadN.toFixed(2)} \\times ${lxM.toFixed(2)} = ${shearForceV.toFixed(2)}\\text{ kN/m}`,
          d: dx,
          asProvided: oneWayShearAs,
        },
      ],
      lines
    );

    const oneWayCrackLayers: Array<{ label: string; barDia: number; spacing: number; d: number }> = [
      { label: 'Main Span Steel', barDia: barX_span, spacing: spX_span, d: dx },
    ];
    if (isContinuous) {
      oneWayCrackLayers.push({ label: 'Support Top Steel', barDia: barX_supp, spacing: spX_supp, d: dx });
    }
    oneWayCrackLayers.push({ label: 'Distribution Steel', barDia: barDist, spacing: spDist, d: dDist });
    const isSpacingPass = appendCrackControlSpacingCheck(oneWayCrackLayers);

    const overallPassed =
      xSpan.isReinforcementAdequate &&
      (!xSupp || xSupp.isReinforcementAdequate) &&
      distSteel.isReinforcementAdequate &&
      (xSpan.deflection?.isAdequate ?? true) &&
      shearEval.isShearPass &&
      isSpacingPass;

    return applyVerdictGating({
      title: `${panelId}: ${h}mm Thick One-Way Reinforced Concrete Slab${treatedAsOneWay ? ' (ly/lx > 2.0)' : ''}`,
      elementRef: `${panelId} (Lx = ${lxM.toFixed(2)}m One-Way)`,
      lines,
      materials,
      diagramType: 'slab',
      diagramData: {
        slabType: 'one-way',
        treatedAsOneWay,
        oneWaySupportCondition: effectiveOneWayCond,
        shearCoeff,
        panelId,
        lx: effLx,
        ly: effLy,
        h,
        dx,
        dy: dDist,
        cover,
        factoredLoadN: Number(designLoadN.toFixed(2)),
        deadLoadGk: Number(totalDeadGk.toFixed(2)),
        selfWeight: Number(slabSelfWeight.toFixed(2)),
        finishesLoad: Number(deadSuperimposed.toFixed(2)),
        liveLoadQk: Number(liveLoad.toFixed(2)),
        aspectK,
        shearForceV: shearEval.shearForceV,
        shearStressV: shearEval.shearStressV,
        concreteVc: shearEval.concreteVc,
        vMaxLimit: shearEval.vMaxLimit,
        isShearPass: shearEval.isShearPass,
        isShearSkipped: shearEval.isShearSkipped,
        shearSkipReason: shearEval.shearSkipReason,
        hasDesignedShearLinks: shearEval.hasDesignedShearLinks,
        requiresThicknessIncrease: shearEval.requiresThicknessIncrease,
        shearChecks: shearEval.shearChecks,
        regions: {
          xSpan,
          xSupp,
          distSteel,
        },
        providedBarX: barX_span,
        providedSpacingX: spX_span,
        providedBarY: barDist,
        providedSpacingY: spDist,
        asProvX: xSpan.asProvided,
        asProvY: distSteel.asProvided,
        partitionWall: {
          enabled: isWallEnabled,
          wallHeight: wallH,
          wallLength: wallL,
          wallThickness: wallThick,
          unitWeight: wallUnitWeight,
          wallArea: Number(wallArea.toFixed(2)),
          totalWallLoad: Number(totalWallLoad.toFixed(2)),
          slabArea: Number(slabArea.toFixed(2)),
          additionalWallLoad: Number(additionalWallLoad.toFixed(3)),
          revisedDeadGk: Number(totalDeadGk.toFixed(3)),
          revisedFactoredN: Number(designLoadN.toFixed(2)),
        },
      },
      summaryVerdict: {
        status: overallPassed ? 'PASS' : 'FAIL',
        message: overallPassed
          ? `One-Way ${panelId} complies with BS 8110-1:1997 flexure, deflection (main span), distribution steel, crack control, and ${shearEval.hasDesignedShearLinks ? 'shear (links designed per Table 3.16)' : 'explicit shear (v ≤ vc)'} requirements.`
          : shearEval.requiresThicknessIncrease
            ? `Shear check failed for h = ${h} mm. Increase slab thickness h or concrete grade fcu.`
            : `One-Way slab design check failed in one or more regions. Review highlighted parameters.`,
      },
    });
  }

  // =========================================================================
  // MODE C: TWO-WAY SLAB (BS 8110-1:1997 Table 3.14, 1.0 <= ly/lx <= 2.0)
  // Deflection check STRICTLY on Short-Span Sagging (xSpan) ONLY!
  // =========================================================================
  const dx = h - cover - barX_span / 2;
  const dy = dx - barX_span / 2 - barY_span / 2;
  const lxM = shortLx / 1000;

  const coeffs = getTable314Coefficients(edgeCondition, aspectK);
  const { betaSxPos, betaSxNeg, betaSyPos, betaSyNeg } = coeffs;

  const formatCoeff = (val: number | null) =>
    val === null ? '\\text{none}' : Number(val.toFixed(4)).toString();

  const msxSpan = betaSxPos * designLoadN * Math.pow(lxM, 2);
  const msxSupp = betaSxNeg !== null ? betaSxNeg * designLoadN * Math.pow(lxM, 2) : 0;
  const msySpan = betaSyPos * designLoadN * Math.pow(lxM, 2);
  const msySupp = betaSyNeg !== null ? betaSyNeg * designLoadN * Math.pow(lxM, 2) : 0;

  const basicRatioTwoWay = edgeCondition === 'four_edges_discontinuous' ? 20 : 26;

  // 1. Short-Span Span Design (Sagging) — ONLY region with Deflection Check!
  const xSpan = designRegion(
    'Short-Span (lx) Span Reinforcement (Sagging)',
    msxSpan,
    dx,
    barX_span,
    spX_span,
    true, // Deflection check ONLY for Short-Span Moment Design
    shortLx,
    basicRatioTwoWay
  );
  // 2. Short-Span Support Design (Hogging) — only if continuous edge exists (betaSxNeg !== null); NO Deflection Check
  const xSupp =
    betaSxNeg !== null
      ? designRegion(
          'Short-Span (lx) Support Reinforcement (Hogging)',
          msxSupp,
          dx,
          barX_supp,
          spX_supp,
          false,
          shortLx,
          basicRatioTwoWay
        )
      : undefined;
  // 3. Long-Span Span Design (Sagging) — NO Deflection Check
  const ySpan = designRegion(
    'Long-Span (ly) Span Reinforcement (Sagging)',
    msySpan,
    dy,
    barY_span,
    spY_span,
    false,
    longLy,
    basicRatioTwoWay
  );
  // 4. Long-Span Support Design (Hogging) — only if continuous edge exists (betaSyNeg !== null); NO Deflection Check
  const ySupp =
    betaSyNeg !== null
      ? designRegion(
          'Long-Span (ly) Support Reinforcement (Hogging)',
          msySupp,
          dy,
          barY_supp,
          spY_supp,
          false,
          longLy,
          basicRatioTwoWay
        )
      : undefined;

  // ==================== 2. SLAB DESIGN ====================
  lines.push({
    ref: '',
    calc: ['TWO-WAY SLAB DESIGN'],
    output: '',
    isHeader: true,
  });

  lines.push({
    ref: 'Table 3.3\nTable 3.4',
    calc: [
      `h = \\text{Assumed slab thickness} = ${h}\\text{ mm}`,
      `c_{\\text{nom}} = \\text{Specified nominal cover} = ${cover}\\text{ mm}`,
      `\\text{Reinforcement bar diameter: } \\phi = ${barX_span}\\text{ mm}`,
      `\\text{Effective depth } d_x = h - c_{\\text{nom}} - \\frac{\\phi}{2} = ${h} - ${cover} - \\frac{${barX_span}}{2} = ${dx.toFixed(0)}\\text{ mm}`,
    ],
    output: `d = ${dx.toFixed(0)} mm`,
  });

  lines.push({
    ref: 'Table 3.14',
    calc: [
      `\\mathbf{\\text{Panel ID: } ${panelId}}`,
      `L_y = ${longLy}\\text{ mm}, \\quad L_x = ${shortLx}\\text{ mm}`,
      `\\text{Edge condition: } \\text{${edgeCondition.replace(/_/g, ' ')}}`,
      `\\frac{L_y}{L_x} = \\frac{${longLy}}{${shortLx}} = ${Number(aspectK.toFixed(4))} \\quad (\\text{Two-way slab})`,
      `\\text{Short Span: } \\beta_{sx}^+ = ${formatCoeff(betaSxPos)}, \\quad \\beta_{sx}^- = ${formatCoeff(betaSxNeg)}`,
      `\\text{Long Span: } \\beta_{sy}^+ = ${formatCoeff(betaSyPos)}, \\quad \\beta_{sy}^- = ${formatCoeff(betaSyNeg)}`,
    ],
    output: 'Two-way slab',
  });

  // ==================== 3. SHORT SPAN SAGGING (WITH DEFLECTION CHECK) ====================
  lines.push({
    ref: '',
    calc: ['Short Span', 'Maximum Sagging Moment'],
    output: '',
    isHeader: true,
  });

  const kXSpanFormatted = xSpan.K.toFixed(3);
  const zXSpanFormatted = xSpan.z.toFixed(2);
  const mBd2XSpan = ((msxSpan * 1e3) / (dx * dx)).toFixed(2);

  lines.push({
    ref: 'Section 3.4.4.4',
    calc: [
      `M_{sx}^+ = \\beta_{sx}^+ n L_x^2 = ${formatCoeff(betaSxPos)} \\times ${designLoadN.toFixed(2)} \\times ${lxM.toFixed(2)}^2 = ${msxSpan.toFixed(2)}\\text{ kN}\\cdot\\text{m}`,
      `b = 1000\\text{ mm}, \\quad d = ${dx.toFixed(0)}\\text{ mm}, \\quad f_{cu} = ${fcu}\\text{ N/mm}^2`,
      `K = \\frac{M}{b d^2 f_{cu}} = \\frac{${msxSpan.toFixed(2)} \\times 10^6}{1000 \\times ${dx.toFixed(0)}^2 \\times ${fcu}} = ${kXSpanFormatted} < 0.156`,
      `z = d \\left[ 0.5 + \\sqrt{0.25 - \\frac{K}{0.9}} \\right] = ${xSpan.la.toFixed(2)}d`,
      `\\text{Use } z = ${zXSpanFormatted}\\text{ mm} \\quad (\\le 0.95d)`,
      `A_{st} = \\frac{M}{0.95 f_y z} = \\frac{${msxSpan.toFixed(2)} \\times 10^6}{0.95 \\times ${fy} \\times ${zXSpanFormatted}} = ${xSpan.astCalc}\\text{ mm}^2`,
    ],
    output: `M = ${msxSpan.toFixed(2)} kN·m\nz = ${zXSpanFormatted} mm\nAst = ${xSpan.astCalc} mm²`,
  });

  lines.push({
    ref: 'Table 3.25',
    calc: [
      `A_{s,\\min} = ${minSteelPctLabel}\\% \\, b h = \\frac{${minSteelPctLabel}}{100} \\times 1000 \\times ${h} = ${asMin}\\text{ mm}^2`,
      `A_{s,req} = \\max(A_{st}, A_{s,\\min}) = ${xSpan.asGoverning}\\text{ mm}^2`,
      `\\text{Provide } \\text{Y}${xSpan.barDiameter} @ ${xSpan.spacing}\\text{ c/c } (A_{s,prov} = ${xSpan.asProvided}\\text{ mm}^2\\text{/m})`,
    ],
    output: `Provide Y${xSpan.barDiameter} @ ${xSpan.spacing} c/c\nBtm`,
    isCheckPassed: xSpan.isReinforcementAdequate,
  });

  // Short Span Deflection Check (ONLY deflection check for Two-Way Slab)
  if (xSpan.deflection) {
    const fsX = xSpan.deflection.fs.toFixed(2);
    const mfX = xSpan.deflection.MF.toFixed(2);
    const rawMfX = xSpan.deflection.rawMF;
    const allowX = xSpan.deflection.allowableSpanOverD;
    const actX = xSpan.deflection.actualSpanOverD;
    const okX = xSpan.deflection.isAdequate;
    const mfTwoWayLine =
      rawMfX > 2.0
        ? `MF = 0.55 + \\frac{477 - f_s}{120 \\left(0.9 + \\frac{M}{b d^2}\\right)} = ${rawMfX.toFixed(2)} \\implies \\text{capped at } 2.00`
        : `MF = 0.55 + \\frac{477 - f_s}{120 \\left(0.9 + \\frac{M}{b d^2}\\right)} = ${mfX} \\le 2.00`;

    lines.push({
      ref: 'Table 3.9\nTable 3.10 Eq 7',
      calc: [
        `\\text{Actual } \\frac{\\text{Span}}{d} = \\frac{${shortLx}}{${dx.toFixed(0)}} = ${actX}`,
        `\\text{Basic } \\frac{\\text{Span}}{d} = ${basicRatioTwoWay}`,
        `f_s = \\frac{2}{3} f_y \\left( \\frac{A_{s,req}}{A_{s,prov}} \\right) = \\frac{2}{3} \\times ${fy} \\times \\left( \\frac{${xSpan.asGoverning}}{${xSpan.asProvided}} \\right) = ${fsX}\\text{ N/mm}^2`,
        `\\frac{M}{b d^2} = \\frac{${msxSpan.toFixed(2)} \\times 10^6}{1000 \\times ${dx.toFixed(0)}^2} = ${mBd2XSpan}\\text{ N/mm}^2`,
        mfTwoWayLine,
        `\\text{Allowable } \\frac{\\text{Span}}{d} = ${basicRatioTwoWay} \\times ${mfX} = ${allowX}`,
        `${actX} ${okX ? '\\le' : '>'} ${allowX} \\quad ${okX ? '\\checkmark \\quad (\\text{Deflection Satisfied})' : '(\\text{Deflection Exceeded})'}`,
      ],
      output: okX ? 'Deflection OK ✔' : 'Deflection FAIL',
      isCheckPassed: okX,
    });
  }

  // ==================== 4. SHORT SPAN HOGGING (NO DEFLECTION CHECK) ====================
  if (xSupp && betaSxNeg !== null) {
    lines.push({
      ref: '',
      calc: ['Short Span', 'Continuous edge'],
      output: '',
      isHeader: true,
    });

    const kXSupp = xSupp.K.toFixed(3);
    const zXSupp = xSupp.z.toFixed(2);

    lines.push({
      ref: 'Section 3.4.4.4\nTable 3.25',
      calc: [
        `M_{sx}^- = \\beta_{sx}^- n L_x^2 = ${formatCoeff(betaSxNeg)} \\times ${designLoadN.toFixed(2)} \\times ${lxM.toFixed(2)}^2 = ${msxSupp.toFixed(2)}\\text{ kN}\\cdot\\text{m}`,
        `K = \\frac{${msxSupp.toFixed(2)} \\times 10^6}{1000 \\times ${dx.toFixed(0)}^2 \\times ${fcu}} = ${kXSupp} < 0.156`,
        `\\text{Use } z = ${zXSupp}\\text{ mm} \\quad (\\le 0.95d)`,
        `A_{st} = \\frac{${msxSupp.toFixed(2)} \\times 10^6}{0.95 \\times ${fy} \\times ${zXSupp}} = ${xSupp.astCalc}\\text{ mm}^2`,
        `A_{s,req} = \\max(A_{st}, A_{s,\\min}) = ${xSupp.asGoverning}\\text{ mm}^2`,
        `\\text{Provide } \\text{Y}${xSupp.barDiameter} @ ${xSupp.spacing}\\text{ c/c } (A_{s,prov} = ${xSupp.asProvided}\\text{ mm}^2\\text{/m})`,
      ],
      output: `M = ${msxSupp.toFixed(2)} kN·m\nAst = ${xSupp.astCalc} mm²\nProvide Y${xSupp.barDiameter} @ ${xSupp.spacing}\nTOP`,
      isCheckPassed: xSupp.isReinforcementAdequate,
    });
  }

  // ==================== 5. LONG SPAN SAGGING (NO DEFLECTION CHECK) ====================
  lines.push({
    ref: '',
    calc: ['Long span', 'Maximum Sagging Moment'],
    output: '',
    isHeader: true,
  });

  const kYSpan = ySpan.K.toFixed(3);
  const zYSpan = ySpan.z.toFixed(2);

  lines.push({
    ref: 'Section 3.4.4.4\nTable 3.25',
    calc: [
      `M_{sy}^+ = \\beta_{sy}^+ n L_x^2 = ${formatCoeff(betaSyPos)} \\times ${designLoadN.toFixed(2)} \\times ${lxM.toFixed(2)}^2 = ${msySpan.toFixed(2)}\\text{ kN}\\cdot\\text{m}`,
      `d_y = d_x - \\frac{\\phi_x}{2} - \\frac{\\phi_y}{2} = ${dy.toFixed(0)}\\text{ mm}`,
      `K = \\frac{${msySpan.toFixed(2)} \\times 10^6}{1000 \\times ${dy.toFixed(0)}^2 \\times ${fcu}} = ${kYSpan} < 0.156`,
      `\\text{Use } z = ${zYSpan}\\text{ mm} \\quad (\\le 0.95d)`,
      `A_{st} = \\frac{${msySpan.toFixed(2)} \\times 10^6}{0.95 \\times ${fy} \\times ${zYSpan}} = ${ySpan.astCalc}\\text{ mm}^2`,
      `A_{s,req} = \\max(A_{st}, A_{s,\\min}) = ${ySpan.asGoverning}\\text{ mm}^2`,
      `\\text{Provide } \\text{Y}${ySpan.barDiameter} @ ${ySpan.spacing}\\text{ c/c } (A_{s,prov} = ${ySpan.asProvided}\\text{ mm}^2\\text{/m})`,
    ],
    output: `M = ${msySpan.toFixed(2)} kN·m\nAst = ${ySpan.astCalc} mm²\nProvide Y${ySpan.barDiameter} @ ${ySpan.spacing}\nBot`,
    isCheckPassed: ySpan.isReinforcementAdequate,
  });

  // ==================== 6. LONG SPAN HOGGING (NO DEFLECTION CHECK) ====================
  if (ySupp && betaSyNeg !== null) {
    lines.push({
      ref: '',
      calc: ['Long span', 'Continuous edge'],
      output: '',
      isHeader: true,
    });

    const kYSupp = ySupp.K.toFixed(3);
    const zYSupp = ySupp.z.toFixed(2);

    lines.push({
      ref: 'Section 3.4.4.4\nTable 3.25',
      calc: [
        `M_{sy}^- = \\beta_{sy}^- n L_x^2 = ${formatCoeff(betaSyNeg)} \\times ${designLoadN.toFixed(2)} \\times ${lxM.toFixed(2)}^2 = ${msySupp.toFixed(2)}\\text{ kN}\\cdot\\text{m}`,
        `K = \\frac{${msySupp.toFixed(2)} \\times 10^6}{1000 \\times ${dy.toFixed(0)}^2 \\times ${fcu}} = ${kYSupp} < 0.156`,
        `\\text{Use } z = ${zYSupp}\\text{ mm} \\quad (\\le 0.95d)`,
        `A_{st} = \\frac{${msySupp.toFixed(2)} \\times 10^6}{0.95 \\times ${fy} \\times ${zYSupp}} = ${ySupp.astCalc}\\text{ mm}^2`,
        `A_{s,req} = \\max(A_{st}, A_{s,\\min}) = ${ySupp.asGoverning}\\text{ mm}^2`,
        `\\text{Provide } \\text{Y}${ySupp.barDiameter} @ ${ySupp.spacing}\\text{ c/c } (A_{s,prov} = ${ySupp.asProvided}\\text{ mm}^2\\text{/m})`,
      ],
      output: `M = ${msySupp.toFixed(2)} kN·m\nAst = ${ySupp.astCalc} mm²\nProvide Y${ySupp.barDiameter} @ ${ySupp.spacing}\nTOP`,
      isCheckPassed: ySupp.isReinforcementAdequate,
    });
  }

  // ==================== 7. SHEAR CHECK & DESIGN (BS 8110 TABLE 3.15, TABLE 3.8 & TABLE 3.16) ====================
  // Perform shear check & design ONLY when h > 200 mm; if h <= 200 mm, skip and show no shear risk.
  const shearCoeffs = getTable315Coefficients(edgeCondition, aspectK);
  const twoWayEdgeSpecs: EdgeShearSpec[] = [];

  if (shearCoeffs.bvxContinuous !== null) {
    const bv = shearCoeffs.bvxContinuous;
    const V = bv * designLoadN * lxM;
    twoWayEdgeSpecs.push({
      edgeLabel: 'Long Edge (Continuous)',
      direction: 'long-edge',
      edgeType: 'continuous',
      bvSymbol: 'βvx',
      bv,
      V,
      vFormulaTex: `V = \\beta_{vx} n L_x = ${Number(bv.toFixed(4))} \\times ${designLoadN.toFixed(2)} \\times ${lxM.toFixed(2)} = ${V.toFixed(2)}\\text{ kN/m}`,
      d: dx,
      asProvided: xSupp ? xSupp.asProvided : xSpan.asProvided,
    });
  }
  if (shearCoeffs.bvxDiscontinuous !== null) {
    const bv = shearCoeffs.bvxDiscontinuous;
    const V = bv * designLoadN * lxM;
    twoWayEdgeSpecs.push({
      edgeLabel: 'Long Edge (Discontinuous)',
      direction: 'long-edge',
      edgeType: 'discontinuous',
      bvSymbol: 'βvx',
      bv,
      V,
      vFormulaTex: `V = \\beta_{vx} n L_x = ${Number(bv.toFixed(4))} \\times ${designLoadN.toFixed(2)} \\times ${lxM.toFixed(2)} = ${V.toFixed(2)}\\text{ kN/m}`,
      d: dx,
      asProvided: xSpan.asProvided,
    });
  }
  if (shearCoeffs.bvyContinuous !== null) {
    const bv = shearCoeffs.bvyContinuous;
    const V = bv * designLoadN * lxM;
    twoWayEdgeSpecs.push({
      edgeLabel: 'Short Edge (Continuous)',
      direction: 'short-edge',
      edgeType: 'continuous',
      bvSymbol: 'βvy',
      bv,
      V,
      vFormulaTex: `V = \\beta_{vy} n L_x = ${Number(bv.toFixed(4))} \\times ${designLoadN.toFixed(2)} \\times ${lxM.toFixed(2)} = ${V.toFixed(2)}\\text{ kN/m}`,
      d: dy,
      asProvided: ySupp ? ySupp.asProvided : ySpan.asProvided,
    });
  }
  if (shearCoeffs.bvyDiscontinuous !== null) {
    const bv = shearCoeffs.bvyDiscontinuous;
    const V = bv * designLoadN * lxM;
    twoWayEdgeSpecs.push({
      edgeLabel: 'Short Edge (Discontinuous)',
      direction: 'short-edge',
      edgeType: 'discontinuous',
      bvSymbol: 'βvy',
      bv,
      V,
      vFormulaTex: `V = \\beta_{vy} n L_x = ${Number(bv.toFixed(4))} \\times ${designLoadN.toFixed(2)} \\times ${lxM.toFixed(2)} = ${V.toFixed(2)}\\text{ kN/m}`,
      d: dy,
      asProvided: ySpan.asProvided,
    });
  }

  const shearEval = evaluateSlabShear(h, fcu, fyv, true, twoWayEdgeSpecs, lines);

  const twoWayCrackLayers: Array<{ label: string; barDia: number; spacing: number; d: number }> = [
    { label: 'Short-Span Midspan', barDia: barX_span, spacing: spX_span, d: dx },
  ];
  if (xSupp) {
    twoWayCrackLayers.push({ label: 'Short-Span Support', barDia: barX_supp, spacing: spX_supp, d: dx });
  }
  twoWayCrackLayers.push({ label: 'Long-Span Midspan', barDia: barY_span, spacing: spY_span, d: dy });
  if (ySupp) {
    twoWayCrackLayers.push({ label: 'Long-Span Support', barDia: barY_supp, spacing: spY_supp, d: dy });
  }
  const isSpacingPass = appendCrackControlSpacingCheck(twoWayCrackLayers);

  // ==================== 8. TORSION REINFORCEMENT NOTE (BS 8110 CL. 3.5.3.5) ====================
  const torsionExtentMm = Math.round(shortLx / 5);
  const asTorsionFull = Math.round(0.75 * xSpan.asGoverning);
  const asTorsionHalf = Math.round(0.375 * xSpan.asGoverning);
  const isInteriorPanel = edgeCondition === 'interior';
  lines.push({
    ref: '',
    calc: ['Torsion Reinforcement Check (Corner Restraint)'],
    output: '',
    isHeader: true,
  });
  lines.push({
    ref: 'cl. 3.5.3.5',
    calc: isInteriorPanel
      ? [
          `\\text{Interior panel (all 4 edges continuous): Corners are fully restrained by adjacent panels.}`,
          `\\text{Per BS 8110 cl. 3.5.3.5: No corner torsion reinforcement is required.}`,
        ]
      : [
          `\\text{Panel has discontinuous edge(s) — provide corner torsion mats over } \\frac{L_x}{5} = ${torsionExtentMm}\\text{ mm both ways (top \\& bottom):}`,
          `\\text{Corner with 2 discontinuous edges: } A_{s,\\text{tor}} = 0.75 A_{sx} = ${asTorsionFull}\\text{ mm}^2/\\text{m each layer}`,
          `\\text{Corner with 1 continuous + 1 discontinuous edge: } A_{s,\\text{tor}} = 0.375 A_{sx} = ${asTorsionHalf}\\text{ mm}^2/\\text{m each layer}`,
        ],
    output: isInteriorPanel ? 'Interior Panel\nNo Torsion Steel ✔' : `Corner Mats\nLx/5 = ${torsionExtentMm} mm`,
    isCheckPassed: true,
  });

  const overallPassed =
    xSpan.isReinforcementAdequate &&
    (!xSupp || xSupp.isReinforcementAdequate) &&
    ySpan.isReinforcementAdequate &&
    (!ySupp || ySupp.isReinforcementAdequate) &&
    (xSpan.deflection?.isAdequate ?? true) &&
    shearEval.isShearPass &&
    isSpacingPass;

  return applyVerdictGating({
    title: `${panelId}: ${h}mm Thick Two-Way Reinforced Concrete Slab`,
    elementRef: `${panelId} (${(shortLx / 1000).toFixed(1)}m x ${(longLy / 1000).toFixed(1)}m)`,
    lines,
    materials,
    diagramType: 'slab',
    diagramData: {
      slabType: 'two-way',
      panelId,
      lx: shortLx,
      ly: longLy,
      h,
      dx,
      dy,
      cover,
      factoredLoadN: Number(designLoadN.toFixed(2)),
      deadLoadGk: Number(totalDeadGk.toFixed(2)),
      selfWeight: Number(slabSelfWeight.toFixed(2)),
      finishesLoad: Number(deadSuperimposed.toFixed(2)),
      liveLoadQk: Number(liveLoad.toFixed(2)),
      aspectK,
      shearForceV: shearEval.shearForceV,
      shearStressV: shearEval.shearStressV,
      concreteVc: shearEval.concreteVc,
      vMaxLimit: shearEval.vMaxLimit,
      isShearPass: shearEval.isShearPass,
      isShearSkipped: shearEval.isShearSkipped,
      shearSkipReason: shearEval.shearSkipReason,
      hasDesignedShearLinks: shearEval.hasDesignedShearLinks,
      requiresThicknessIncrease: shearEval.requiresThicknessIncrease,
      table315Coeffs: shearCoeffs,
      shearChecks: shearEval.shearChecks,
      regions: {
        xSpan,
        xSupp,
        ySpan,
        ySupp,
      },
      // Aliases for cross-section drawing
      providedBarX: barX_span,
      providedSpacingX: spX_span,
      providedBarY: barY_span,
      providedSpacingY: spY_span,
      asProvX: xSpan.asProvided,
      asProvY: ySpan.asProvided,
      partitionWall: {
        enabled: isWallEnabled,
        wallHeight: wallH,
        wallLength: wallL,
        wallThickness: wallThick,
        unitWeight: wallUnitWeight,
        wallArea: Number(wallArea.toFixed(2)),
        totalWallLoad: Number(totalWallLoad.toFixed(2)),
        slabArea: Number(slabArea.toFixed(2)),
        additionalWallLoad: Number(additionalWallLoad.toFixed(3)),
        revisedDeadGk: Number(totalDeadGk.toFixed(3)),
        revisedFactoredN: Number(designLoadN.toFixed(2)),
      },
    },
    summaryVerdict: {
      status: overallPassed ? 'PASS' : 'FAIL',
      message: overallPassed
        ? `Panel ${panelId} complies with BS 8110-1:1997 flexural (span & support), ${shearEval.hasDesignedShearLinks ? 'per-edge shear (links designed per Table 3.16)' : 'explicit per-edge shear (Table 3.15, v ≤ vc)'}, torsion detailing (cl. 3.5.3.5), crack control, and short-span deflection requirements.`
        : shearEval.requiresThicknessIncrease
          ? `Shear check failed for h = ${h} mm (v exceeds concrete capacity / v_max). Increase slab thickness h or concrete grade fcu.`
          : !shearEval.isShearPass
            ? `Shear check failed at one or more supported edges. Increase slab thickness or review shear details.`
            : `Design check failed in one or more regions. Review highlighted parameters.`,
    },
  });
}
