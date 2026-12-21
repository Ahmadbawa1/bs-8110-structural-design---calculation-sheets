/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * BAWA RCD Suite — Automated Global Audit & Regression Test Suite (BS 8110-1:1997)
 *
 * Covers all 5 structural elements + global pipeline invariants:
 *   1. Sheet-ID isolation & material override header detection
 *   2. Columns: summary-table completeness (all storeys incl. Storey 3), golden fixture
 *      for Storey 1 strain compatibility (N = 60.14 kN, M' = 34.82 kNm, Asc,req ≈ 1054 mm²),
 *      shear check cl. 3.8.4.6 / 3.4.5.12, scientific notation & badge parity, verdict gating
 *   3. Beams: governing cross-section bar binding (not hardcoded 6Y12), Table 3.7 shear link
 *      formula & sv <= 0.75d, clear bar spacing in bw, K_AB = 0.75, Span AB G_ks = 6.00
 *   4. Slabs: explicit BS 8110 cl. 3.5.5 / Table 3.16 shear check at h <= 200 mm (pass when v <= vc,
 *      fail when v > vc), pre-cap MF display, Qk loading item, Cl. 3.5.3.5 torsion note, Cl. 3.12.11.2.7 spacing
 *   5. Staircases: non-stacked half-landing load-share note, explicit 1.15x flight deflection omission note,
 *      fbu = 2.50 N/mm² printed beside anchorage, clean math strings
 *   6. Pad Footings: BS 8110 Table 3.4 cover durability gate (c = 25 mm MUST fail, c = 50 mm passes),
 *      β_v × V_punch numerator parity in Tier 2 shear, W_f self-weight formatting
 *   7. Strict KaTeX zero-error verification across every emitted equation in all 5 engines
 */

import assert from 'node:assert/strict';
import katex from 'katex';
import {
  DEFAULT_HEADER,
  DEFAULT_MATERIALS,
  PRESET_BEAM_SCREENSHOT,
  PRESET_COLUMN,
  PRESET_FOOTING,
  PRESET_SLAB,
  PRESET_STAIR,
} from '../src/data/presets';
import { runColumnDesign } from '../src/engine/columnEngine';
import { runBeamDesign } from '../src/engine/beamEngine';
import { runSlabDesign } from '../src/engine/slabEngine';
import { runStairDesign } from '../src/engine/stairEngine';
import { runFootingDesign } from '../src/engine/footingEngine';
import {
  applyVerdictGating,
  buildSheetKey,
  formatSciLatex,
  getMaterialOverrideNote,
} from '../src/utils/sheetIntegrity';
import { ProjectHeader, SheetCalculationResult } from '../src/types/structural';

let passed = 0;
let failed = 0;

function test(name: string, fn: () => void) {
  try {
    fn();
    passed++;
    console.log(`  PASS  ${name}`);
  } catch (err: any) {
    failed++;
    console.error(`  FAIL  ${name}`);
    console.error(`        ${err?.message || err}`);
  }
}

function flattenCalcStrings(result: SheetCalculationResult): string[] {
  const out: string[] = [];
  for (const line of result.lines) {
    if (line.visualBlock) continue;
    const arr = Array.isArray(line.calc) ? line.calc : [line.calc];
    for (const s of arr) {
      if (s && s.trim()) out.push(s.trim());
    }
  }
  return out;
}

function assertAllLatexRendersCleanly(label: string, result: SheetCalculationResult) {
  const calcs = flattenCalcStrings(result);
  let renderedCount = 0;
  for (const expr of calcs) {
    const hasLatex =
      expr.includes('\\') ||
      expr.includes('^') ||
      expr.includes('_');
    if (!hasLatex) continue;
    try {
      katex.renderToString(expr, { throwOnError: true, displayMode: false });
      renderedCount++;
    } catch (err: any) {
      throw new Error(`[${label}] KaTeX error on "${expr}": ${err?.message}`);
    }
  }
  assert.ok(renderedCount > 0, `[${label}] expected at least 1 KaTeX expression`);
}

console.log('\n=== BAWA RCD Suite Regression Tests ===\n');

// ---------------------------------------------------------------------------
// 1. GLOBAL PIPELINE: SHEET ISOLATION, SCI NOTATION & MATERIAL OVERRIDE
// ---------------------------------------------------------------------------
test('Global: Sheet-ID isolation keys strictly distinguish unrelated member sheets (Sheet 41 col vs Sheet 53 footing)', () => {
  const colRes = runColumnDesign(PRESET_COLUMN, DEFAULT_MATERIALS);
  const ftRes = runFootingDesign(PRESET_FOOTING, { ...DEFAULT_MATERIALS, cover: 50 });

  const colHeader: ProjectHeader = { ...DEFAULT_HEADER, sheetNo: '41', elementName: 'Column A1' };
  const ftHeader: ProjectHeader = { ...DEFAULT_HEADER, sheetNo: '53', elementName: 'Pad Footing F1' };

  const keyCol = buildSheetKey(colHeader, colRes);
  const keyFt = buildSheetKey(ftHeader, ftRes);

  assert.notEqual(keyCol, keyFt, 'Distinct sheets must produce distinct isolation keys');
  assert.ok(keyCol.includes('::41::column::'), `Unexpected column key: ${keyCol}`);
  assert.ok(keyFt.includes('::53::footing::'), `Unexpected footing key: ${keyFt}`);
});

test('Global: Material override header flags legacy fy = 410 N/mm² and clears standard fy = 460 N/mm²', () => {
  const legacyNote = getMaterialOverrideNote({ ...DEFAULT_MATERIALS, fy: 410, fyv: 250 });
  assert.ok(legacyNote && legacyNote.includes('410') && legacyNote.includes('460'));

  const standardNote = getMaterialOverrideNote({ ...DEFAULT_MATERIALS, fy: 460, fyv: 250 });
  assert.equal(standardNote, null);
});

test('Global: formatSciLatex derives exact mantissa and exponent from numeric value (no hardcoded exponents)', () => {
  assert.equal(formatSciLatex(0), '0');
  assert.equal(formatSciLatex(7.11914e-5), '7.12 \\times 10^{-5}');
  assert.equal(formatSciLatex(1.70859e-3), '1.71 \\times 10^{-3}');
  assert.equal(formatSciLatex(9.999e-4), '1.00 \\times 10^{-3}');
});

test('Global: Verdict gating downgrades PASS when summary table is incomplete or checks fail', () => {
  const colRes = runColumnDesign(PRESET_COLUMN, DEFAULT_MATERIALS);
  // Simulate a truncated summary table missing Storey 3
  const brokenCol: SheetCalculationResult = {
    ...colRes,
    diagramData: {
      ...colRes.diagramData,
      loadAccumulationTable: colRes.diagramData.loadAccumulationTable.slice(0, 2),
    },
    summaryVerdict: { status: 'PASS', message: 'Pretend pass' },
  };
  const gated = applyVerdictGating(brokenCol);
  assert.equal(gated.summaryVerdict.status, 'FAIL');
  assert.ok(
    gated.integrityIssues && gated.integrityIssues.some((i) => i.includes('Incomplete column summary table')),
    'Expected incomplete column summary table integrity issue'
  );
});

// ---------------------------------------------------------------------------
// 2. COLUMNS: SUMMARY COMPLETENESS, GOLDEN FIXTURE & EQUATION/BADGE PARITY
// ---------------------------------------------------------------------------
test('Columns: Summary table renders all 3 analyzed lifts including Storey 3 (1st Floor to Ground Floor)', () => {
  const res = runColumnDesign(PRESET_COLUMN, DEFAULT_MATERIALS);
  const table = res.diagramData?.loadAccumulationTable;
  const storeys = res.diagramData?.storeyResults;

  assert.equal(storeys.length, 3);
  assert.equal(table.length, 3, 'Summary table must match analyzed storey count');
  assert.equal(table[0].level, 'Roof to 2nd Floor');
  assert.equal(table[1].level, '2nd Floor to 1st Floor');
  assert.equal(table[2].level, '1st Floor to Ground Floor');
  assert.equal(res.diagramData?.isSummaryTableComplete, true);
  assert.deepEqual(res.materials, DEFAULT_MATERIALS);
});

test('Columns: Golden fixture for Storey 1 strain compatibility (N = 60.14 kN, M\' = 34.82 kNm, Asc,req ≈ 1054 mm²)', () => {
  const res = runColumnDesign(PRESET_COLUMN, DEFAULT_MATERIALS);
  const s1 = res.diagramData.storeyResults[0];

  assert.ok(Math.abs(s1.designAxialLoadN - 60.14) <= 0.1, `Expected N ≈ 60.14 kN, got ${s1.designAxialLoadN}`);
  assert.ok(
    Math.abs(s1.equivalentMomentPrime - 34.82) <= 0.25,
    `Expected M' ≈ 34.82 kNm, got ${s1.equivalentMomentPrime}`
  );
  assert.ok(
    Math.abs(s1.ascReq - 1054) <= 15,
    `Expected Asc,req ≈ 1054 mm², got ${s1.ascReq}`
  );
});

test('Columns: Equation, stiffness DF, shear cl. 3.8.4.6/3.4.5.12 & φ_min = 12 mm badge parity', () => {
  const res = runColumnDesign(PRESET_COLUMN, DEFAULT_MATERIALS);
  const text = flattenCalcStrings(res).join('\n');
  const outputs = res.lines.map((l) => l.output || '').join('\n');

  // Exact stiffness & DF scientific exponents for Storey 1 (225x225, L=3.0m -> K_col = 7.12e-5 m^3)
  assert.ok(text.includes('7.12 \\times 10^{-5}'), 'Expected exact K_col = 7.12 × 10^-5 m^3');
  assert.ok(text.includes('0.5\\, I/L'), 'Expected clean K_b = 0.5 I/L');
  assert.ok(text.includes('\\phi_{\\min} = 12\\text{ mm}'), 'Expected explicit φ_min = 12 mm (cl. 3.12.5.3)');
  assert.ok(text.includes("v_c' = v_c + 0.6 \\frac{N}{A_c}\\frac{V h}{M}"), 'Expected clean cl. 3.4.5.12 vc\' formula');
  assert.ok(!text.includes('0.13\\sqrt'), 'No garbled 0.13√vc string');
  assert.ok(outputs.includes('β = '), 'Expected Unicode β in column output badge');
});

// ---------------------------------------------------------------------------
// 3. BEAMS: GOVERNING SECTION BAR BINDING, TABLE 3.7 LINKS & LOAD TEXT
// ---------------------------------------------------------------------------
test('Beams: Final section drawing binds strictly to governing support & span schedules (not hardcoded 6Y12)', () => {
  const customBeam = {
    ...PRESET_BEAM_SCREENSHOT,
    // Deliberately leave legacy top-level field at 6Y12 while governing Support B is 3Y20!
    providedTopBarCount: 6,
    providedTopBarDiameter: 12 as const,
    supportReinforcements: [
      { supportIndex: 1, supportName: 'Support B', providedTopBarCount: 3, providedTopBarDiameter: 20 as const },
      { supportIndex: 2, supportName: 'Support C', providedTopBarCount: 3, providedTopBarDiameter: 16 as const },
      { supportIndex: 3, supportName: 'Support D', providedTopBarCount: 3, providedTopBarDiameter: 16 as const },
    ],
  };

  const res = runBeamDesign(customBeam, DEFAULT_MATERIALS);
  const d = res.diagramData;
  const govSup = d.supportDesigns.reduce((best: any, cur: any) => (cur.mHog > best.mHog ? cur : best), d.supportDesigns[0]);
  const govSpan = d.spanDesigns.reduce((best: any, cur: any) => (cur.mSag > best.mSag ? cur : best), d.spanDesigns[0]);

  assert.equal(d.providedTopBarCount, govSup.barCount, 'Top bar count must match governing support schedule');
  assert.equal(d.providedTopBarDiameter, govSup.barDiameter, 'Top bar diameter must match governing support schedule');
  assert.equal(d.providedTopBarCount, 3);
  assert.equal(d.providedTopBarDiameter, 20);
  assert.equal(d.providedBottomBarCount, govSpan.barCount, 'Bottom bar count must match governing span schedule');
  assert.equal(d.providedBottomBarDiameter, govSpan.barDiameter, 'Bottom bar diameter must match governing span schedule');
  assert.ok(d.governingSectionSummary.includes('3Y20'));
  assert.deepEqual(res.materials, DEFAULT_MATERIALS);
});

test('Beams: BS 8110 Table 3.7 shear formula, sv <= 0.75d, clear bar spacing, K_AB = 0.75 & Span AB G_ks = 6.00', () => {
  const res = runBeamDesign(PRESET_BEAM_SCREENSHOT, DEFAULT_MATERIALS);
  const text = flattenCalcStrings(res).join('\n');

  assert.ok(text.includes('\\frac{0.4 b_w}{0.95 f_{yv}}'), 'Expected BS 8110 Table 3.7 nominal link formula');
  assert.ok(text.includes('\\min(0.75d, 300)'), 'Expected explicit sv <= min(0.75d, 300) check');
  assert.ok(text.includes('s_{\\text{clear}}'), 'Expected explicit bar clear spacing check in bw');
  assert.ok(text.includes('K_{AB} = \\frac{0.75 I}{L_{AB}}'), 'Expected 0.75 I/L for pinned exterior Span AB');
  assert.ok(text.includes('6.00 \\times 3.93'), 'Expected exact slabGk = 6.00 in Span AB G_ks');
  assert.ok(!text.includes('0.95 A_{sv} f_{yv} / (b_w'), 'Must not contain inverted shear link formula');
});

// ---------------------------------------------------------------------------
// 4. SLABS: EXPLICIT SHEAR CHECK AT h <= 200mm, PRE-CAP MF, Qk & TORSION NOTE
// ---------------------------------------------------------------------------
test('Slabs: Two-Way h = 150 mm performs explicit v <= vc check (no blanket skip), prints pre-cap MF, Qk, spacing & torsion note', () => {
  const res = runSlabDesign(PRESET_SLAB, DEFAULT_MATERIALS);
  const text = flattenCalcStrings(res).join('\n');

  assert.equal(res.diagramData.isShearSkipped, false, 'Shear must NOT be skipped at h <= 200 mm');
  assert.ok(res.diagramData.shearChecks.length >= 2, 'Expected explicit per-edge shear checks');
  assert.ok(res.diagramData.shearStressV > 0 && res.diagramData.concreteVc > 0);
  assert.ok(text.includes('Imposed (Live) Load } Q_k = 3.00'), 'Expected explicit Qk line item');
  assert.ok(text.includes('No corner torsion reinforcement is required'), 'Expected Cl. 3.5.3.5 torsion note for interior panel');
  assert.ok(text.includes('capped at } 2.00'), 'Expected pre-cap raw MF displayed before clamping to 2.00');
  assert.ok(text.includes('\\min(3d,\\; 750\\text{ mm})'), 'Expected explicit Cl. 3.12.11.2.7 spacing inequality');
  assert.ok(text.includes('\\frac{L_y}{L_x}'), 'Expected Ly/Lx ratio');
  assert.equal(res.summaryVerdict.status, 'PASS');
});

test('Slabs: Thin slab (h <= 200 mm) FAILS shear when v > vc (requests thickness increase)', () => {
  const overloadedThinSlab = {
    ...PRESET_SLAB,
    thickness: 120,
    liveLoad: 60.0,
  };
  const res = runSlabDesign(overloadedThinSlab, DEFAULT_MATERIALS);
  assert.equal(res.diagramData.isShearPass, false);
  assert.equal(res.diagramData.requiresThicknessIncrease, true);
  assert.equal(res.summaryVerdict.status, 'FAIL');
});

// ---------------------------------------------------------------------------
// 5. STAIRCASES: NON-STACKED NOTE, 1.15x OMISSION NOTE & fbu = 2.50 N/mm²
// ---------------------------------------------------------------------------
test('Staircases: Prints non-stacked landing note, 1.15x deflection omission note, and f_bu = 2.50 N/mm² beside anchorage', () => {
  const res = runStairDesign(PRESET_STAIR, DEFAULT_MATERIALS);
  const text = flattenCalcStrings(res).join('\n');

  assert.ok(text.includes('not stacked'), 'Expected explicit non-stacked half-landing transfer note');
  assert.ok(
    text.includes('1.15\\times \\text{ flight deflection multiplier is intentionally omitted'),
    'Expected explicit documentation of omitted 1.15x flight deflection multiplier'
  );
  assert.ok(text.includes('f_{bu} = 2.50\\text{ N/mm}^2'), 'Expected f_bu = 2.50 N/mm² printed beside anchorage');
  assert.ok(text.includes('x_0^2'), 'Expected x_0^2 in M_flight formula');
  assert.equal(res.diagramData.fbu, 2.5);
  assert.deepEqual(res.materials, DEFAULT_MATERIALS);
});

// ---------------------------------------------------------------------------
// 6. PAD FOOTINGS: TABLE 3.4 COVER DURABILITY GATE & β_v × V_punch PARITY
// ---------------------------------------------------------------------------
test('Pad Footings: BS 8110 Table 3.4 cover durability gate FAILS at c = 25 mm and PASSES at c = 50 mm', () => {
  const resFail = runFootingDesign(PRESET_FOOTING, { ...DEFAULT_MATERIALS, cover: 25 });
  assert.equal(resFail.diagramData.isCoverDurabilityOk, false);
  assert.equal(resFail.summaryVerdict.status, 'FAIL', 'c = 25 mm MUST fail Table 3.4 cover durability gate');
  assert.ok(resFail.summaryVerdict.message.includes('cover durability'));

  const resPass = runFootingDesign(PRESET_FOOTING, { ...DEFAULT_MATERIALS, cover: 50 });
  assert.equal(resPass.diagramData.isCoverDurabilityOk, true);
  assert.equal(resPass.summaryVerdict.status, 'PASS', 'c = 50 mm on blinding should pass');
});

test('Pad Footings: Prints β_v × V_punch explicitly when momentMx > 0 so Tier 2 numerator matches V_eff', () => {
  const res = runFootingDesign(PRESET_FOOTING, { ...DEFAULT_MATERIALS, cover: 50 });
  const text = flattenCalcStrings(res).join('\n');

  assert.ok(text.includes('V_{\\text{eff}} = \\beta_v \\times V_{\\text{punch}}'), 'Expected explicit β_v × V_punch derivation');
  assert.ok(text.includes('v_p = \\frac{\\beta_v V_{\\text{punch}} \\times 10^3}'), 'Expected β_v V_punch in Tier 2 numerator');
  assert.ok(text.includes('W_f = \\gamma_c \\times h \\times A_{\\text{prov}}'), 'Expected clear W_f = γc × h × A_prov');
  assert.ok(!text.includes('v_\\phi'), 'Must not contain v_φ typo');
});

// ---------------------------------------------------------------------------
// 7. STRICT KATEX ZERO-ERROR VERIFICATION ACROSS ALL 5 ELEMENTS
// ---------------------------------------------------------------------------
test('KaTeX: 100% of emitted equations across all 5 elements render with throwOnError: true', () => {
  assertAllLatexRendersCleanly('Column', runColumnDesign(PRESET_COLUMN, DEFAULT_MATERIALS));
  assertAllLatexRendersCleanly('Beam', runBeamDesign(PRESET_BEAM_SCREENSHOT, DEFAULT_MATERIALS));
  assertAllLatexRendersCleanly('Two-Way Slab', runSlabDesign(PRESET_SLAB, DEFAULT_MATERIALS));
  assertAllLatexRendersCleanly('One-Way Slab', runSlabDesign({ ...PRESET_SLAB, type: 'one-way' }, DEFAULT_MATERIALS));
  assertAllLatexRendersCleanly('Cantilever Slab', runSlabDesign({ ...PRESET_SLAB, type: 'cantilever' }, DEFAULT_MATERIALS));
  assertAllLatexRendersCleanly('Staircase', runStairDesign(PRESET_STAIR, DEFAULT_MATERIALS));
  assertAllLatexRendersCleanly('Pad Footing', runFootingDesign(PRESET_FOOTING, { ...DEFAULT_MATERIALS, cover: 50 }));
  assertAllLatexRendersCleanly('Combined Footing', runFootingDesign({ ...PRESET_FOOTING, type: 'combined', providedLengthL: 5200, providedWidthB: 2400 }, { ...DEFAULT_MATERIALS, cover: 50 }));
});

console.log(`\nResult: ${passed} passed, ${failed} failed\n`);
if (failed > 0) {
  process.exit(1);
}
