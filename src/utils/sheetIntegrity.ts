/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Global Sheet Integrity, Scientific Formatting, Material Override & Verdict Gating Utilities
 */

import { MaterialProperties, ProjectHeader, SheetCalculationResult } from '../types/structural';

/**
 * Deterministic sheet isolation key combining jobRef, sheetNo, element type, and elementRef.
 * Prevents DOM-wide querySelectorAll from ever concatenating unrelated calculation sheets.
 */
export function buildSheetKey(header: ProjectHeader, result: SheetCalculationResult): string {
  const sanitize = (v?: string) =>
    (v || 'unknown')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'unknown';

  return [
    sanitize(header.jobRef),
    sanitize(header.sheetNo),
    sanitize(result.diagramType || 'sheet'),
    sanitize(result.elementRef || header.elementName),
  ].join('::');
}

/**
 * Single-source-of-truth scientific notation formatter for LaTeX output.
 * Always derives mantissa (1.00 <= |m| < 10.00) and integer exponent strictly from the numeric value.
 */
export function formatSciLatex(val: number, decimals: number = 2): string {
  if (!Number.isFinite(val) || val === 0) return '0';
  const sign = val < 0 ? '-' : '';
  const absVal = Math.abs(val);
  let exp = Math.floor(Math.log10(absVal));
  let mant = absVal / Math.pow(10, exp);
  const rounded = Number(mant.toFixed(decimals));
  if (rounded >= 10) {
    mant = rounded / 10;
    exp += 1;
  } else {
    mant = rounded;
  }
  return `${sign}${mant.toFixed(decimals)} \\times 10^{${exp}}`;
}

/**
 * Flags non-standard or legacy reinforcement grades relative to BS 8110-1:1997 Table 3.1
 * (standard high-yield fy = 460 N/mm² or mild steel fy = 250 N/mm²).
 */
export function getMaterialOverrideNote(materials?: MaterialProperties): string | null {
  if (!materials) return null;
  const notes: string[] = [];
  if (materials.fy !== 460 && materials.fy !== 250) {
    const label = materials.fy === 410 ? 'legacy high-yield' : 'non-standard/custom';
    notes.push(
      `fy = ${materials.fy} N/mm² (${label} grade; BS 8110-1:1997 Table 3.1 standard high-yield grade is 460 N/mm²)`
    );
  }
  if (materials.fyv !== 250 && materials.fyv !== 460) {
    notes.push(
      `fyv = ${materials.fyv} N/mm² (custom link grade; standard BS 8110 grades are 250 or 460 N/mm²)`
    );
  }
  return notes.length > 0 ? `MATERIAL GRADE OVERRIDE: ${notes.join(' | ')}` : null;
}

/**
 * Global verdict gating: prevents a sheet from displaying PASS if any check failed,
 * summary tables are incomplete, durability/cover rules failed, or drawings disagree with governing steel.
 */
export function applyVerdictGating(
  result: SheetCalculationResult,
  extraIssues: string[] = []
): SheetCalculationResult {
  const issues: string[] = [...(result.integrityIssues || []), ...extraIssues];

  // Check if any emitted calculation line explicitly failed
  const hasFailedLine = result.lines.some((l) => l.isCheckPassed === false);
  if (hasFailedLine && result.summaryVerdict.status === 'PASS') {
    issues.push('One or more calculation checks returned FAIL.');
  }

  // Element-specific structural integrity checks
  if (result.diagramType === 'column' && result.diagramData) {
    const storeys = Array.isArray(result.diagramData.storeyResults)
      ? result.diagramData.storeyResults
      : [];
    const tableRows = Array.isArray(result.diagramData.loadAccumulationTable)
      ? result.diagramData.loadAccumulationTable
      : [];
    if (storeys.length > 0 && tableRows.length !== storeys.length) {
      issues.push(
        `Incomplete column summary table: rendered ${tableRows.length} of ${storeys.length} analyzed storeys.`
      );
    }
  }

  if (result.diagramType === 'beam' && result.diagramData) {
    const supDesigns = Array.isArray(result.diagramData.supportDesigns)
      ? result.diagramData.supportDesigns
      : [];
    const spanDesigns = Array.isArray(result.diagramData.spanDesigns)
      ? result.diagramData.spanDesigns
      : [];
    if (supDesigns.length > 0) {
      const govSup = supDesigns.reduce(
        (best: any, cur: any) => (cur.mHog > best.mHog ? cur : best),
        supDesigns[0]
      );
      if (
        result.diagramData.providedTopBarCount !== govSup.barCount ||
        result.diagramData.providedTopBarDiameter !== govSup.barDiameter
      ) {
        issues.push(
          `Beam section drawing top steel (${result.diagramData.providedTopBarCount}Y${result.diagramData.providedTopBarDiameter}) disagrees with governing support schedule (${govSup.barCount}Y${govSup.barDiameter}).`
        );
      }
    }
    if (spanDesigns.length > 0) {
      const govSpan = spanDesigns.reduce(
        (best: any, cur: any) => (cur.mSag > best.mSag ? cur : best),
        spanDesigns[0]
      );
      if (
        result.diagramData.providedBottomBarCount !== govSpan.barCount ||
        result.diagramData.providedBottomBarDiameter !== govSpan.barDiameter
      ) {
        issues.push(
          `Beam section drawing bottom steel (${result.diagramData.providedBottomBarCount}Y${result.diagramData.providedBottomBarDiameter}) disagrees with governing span schedule (${govSpan.barCount}Y${govSpan.barDiameter}).`
        );
      }
    }
  }

  if (result.diagramType === 'footing' && result.diagramData) {
    if (result.diagramData.isCoverDurabilityOk === false) {
      issues.push(
        `Nominal cover c = ${result.diagramData.cover} mm fails BS 8110 Table 3.4 minimum (${result.diagramData.minCoverReq ?? 50} mm).`
      );
    }
  }

  const uniqueIssues = Array.from(new Set(issues));
  if (uniqueIssues.length === 0) {
    return {
      ...result,
      integrityIssues: [],
    };
  }

  const nextStatus: 'PASS' | 'FAIL' | 'WARNING' =
    result.summaryVerdict.status === 'PASS' ? 'FAIL' : result.summaryVerdict.status;

  const baseMsg = result.summaryVerdict.message || '';
  const suffix = `Gating issues: ${uniqueIssues.join(' ')}`;
  const nextMessage = baseMsg.includes(uniqueIssues[0])
    ? baseMsg
    : `${baseMsg ? `${baseMsg} ` : ''}${suffix}`;

  return {
    ...result,
    integrityIssues: uniqueIssues,
    summaryVerdict: {
      status: nextStatus,
      message: nextMessage,
    },
  };
}
