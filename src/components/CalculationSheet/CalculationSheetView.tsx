/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Live 3-Column BS 8110 Engineering Calculation Sheet Canvas
 * Implements exact References | Calculations | Output structure strictly matching
 * British structural engineering hand calculation sheets.
 *
 * Automatically paginates into discrete A4 calculation sheets (Page 1 of N, etc.)
 * with authentic KaTeX-rendered mathematical equations, fractions, and square roots.
 */

import React, { useMemo, useState } from 'react';
import { CalcLine, MaterialProperties, ProjectHeader, SheetCalculationResult } from '../../types/structural';
import {
  BeamLoadCaseDiagram,
  BeamSpanSchematic,
  BMDDiagram,
  EnvelopeBMDDiagram,
  EnvelopeSFDDiagram,
  ExactCaseBMDDiagram,
  ExactCaseSFDDiagram,
  FootingDiagram,
  SectionDiagram,
  SFDDiagram,
} from '../Diagrams/VectorDiagrams';
import { ColumnDiagram, StairDiagram } from '../Diagrams/StairAndColumnDiagrams';
import { Copy, Check, FileText, Download, Loader2 } from 'lucide-react';
import { HardyTableChunk, splitHardyCrossByJoints } from '../../utils/hardyTableSplit';
import { buildSheetKey, getMaterialOverrideNote } from '../../utils/sheetIntegrity';
import katex from 'katex';
import 'katex/dist/katex.min.css';

interface CalculationSheetViewProps {
  header: ProjectHeader;
  result: SheetCalculationResult;
  materials?: MaterialProperties;
  sheetKey?: string;
  sheetRole?: 'preview' | 'export';
  onEditHeader: () => void;
  onExportPdf?: () => void;
  isExporting?: boolean;
}

interface PageItem {
  type:
    | 'line'
    | 'beam-schematic'
    | 'beam-case-load-diagram'
    | 'hardy-table'
    | 'beam-case-diagrams'
    | 'beam-envelope-diagrams'
    | 'column-table'
    | 'diagram'
    | 'verdict';
  data?: any;
  height: number;
}

interface SheetPage {
  pageNumber: number;
  isFirstPage: boolean;
  items: PageItem[];
}

function estimateLineHeight(line: CalcLine): number {
  if (line.isHeader) return 38;
  const calcs = Array.isArray(line.calc) ? line.calc : [line.calc];
  const outLines = line.output ? line.output.split('\n') : [];
  const refLines = line.ref ? line.ref.split('\n') : [];
  const count = Math.max(calcs.length, outLines.length, refLines.length, 1);
  return count * 26 + 14;
}

function paginateCalculationSheet(result: SheetCalculationResult): SheetPage[] {
  const allItems: PageItem[] = [];

  // 1. Calculation lines (including inline beam schematic, per-case Hardy Cross tables, and diagrams)
  let hasInlineHardyTables = false;
  let hasInlineBeamEnvelopes = false;
  result.lines.forEach((line) => {
    if (line.visualBlock) {
      const vb = line.visualBlock;
      if (vb.type === 'beam-schematic') {
        allItems.push({ type: 'beam-schematic', data: vb.data, height: 145 });
      } else if (vb.type === 'beam-case-load-diagram') {
        allItems.push({ type: 'beam-case-load-diagram', data: vb.data, height: 170 });
      } else if (vb.type === 'beam-case-table') {
        hasInlineHardyTables = true;
        const rowCount = Array.isArray(vb.data?.rows) ? vb.data.rows.length : 4;
        const numMembers = Array.isArray(vb.data?.finalMoments) ? vb.data.finalMoments.length : 0;
        const jointLabels: string[] = Array.isArray(vb.data?.jointLabels) ? vb.data.jointLabels : [];
        const chunks = splitHardyCrossByJoints(jointLabels, numMembers);
        const itemHeight = Math.min(720, 134 + rowCount * 19);
        if (chunks.length > 0) {
          chunks.forEach((chunk) => {
            allItems.push({
              type: 'hardy-table',
              data: { ...vb.data, _chunk: chunk },
              height: itemHeight,
            });
          });
        } else {
          allItems.push({
            type: 'hardy-table',
            data: vb.data,
            height: itemHeight,
          });
        }
      } else if (vb.type === 'beam-case-diagrams') {
        allItems.push({ type: 'beam-case-diagrams', data: vb.data, height: 300 });
      } else if (vb.type === 'beam-envelope-diagrams') {
        hasInlineBeamEnvelopes = true;
        allItems.push({ type: 'beam-envelope-diagrams', data: vb.data, height: 350 });
      }
      return;
    }
    allItems.push({
      type: 'line',
      data: line,
      height: estimateLineHeight(line),
    });
  });

  // 2. Specialty tables (fallback only if not already embedded inline)
  const hardyData = result.diagramData?.hardyCross;
  if (!hasInlineHardyTables && result.diagramType === 'beam' && hardyData && Array.isArray(hardyData.jointLabels)) {
    const numMembers = Array.isArray(hardyData.finalMoments) ? hardyData.finalMoments.length : 0;
    const chunks = splitHardyCrossByJoints(hardyData.jointLabels, numMembers);
    if (chunks.length > 0) {
      chunks.forEach((chunk) => {
        allItems.push({
          type: 'hardy-table',
          data: { ...hardyData, _chunk: chunk },
          height: 230,
        });
      });
    } else {
      allItems.push({
        type: 'hardy-table',
        data: hardyData,
        height: 230,
      });
    }
  }

  const colTable = result.diagramData?.loadAccumulationTable;
  if (result.diagramType === 'column' && Array.isArray(colTable)) {
    allItems.push({
      type: 'column-table',
      data: colTable,
      height: Math.max(180, 90 + colTable.length * 34),
    });
  }

  // 3. Vector Detailing Diagram
  if (result.diagramType && result.diagramData) {
    let diagHeight = 170;
    if (result.diagramType === 'beam') diagHeight = hasInlineBeamEnvelopes ? 225 : 310;
    else if (result.diagramType === 'column') diagHeight = 220;
    else if (result.diagramType === 'stair') diagHeight = 220;
    else if (result.diagramType === 'footing') diagHeight = 220;

    allItems.push({
      type: 'diagram',
      data: { type: result.diagramType, data: result.diagramData, sectionOnly: hasInlineBeamEnvelopes },
      height: diagHeight,
    });
  }

  // 4. Final Verdict Banner
  if (result.summaryVerdict) {
    allItems.push({
      type: 'verdict',
      data: result.summaryVerdict,
      height: 75,
    });
  }

  // Distribute items across discrete A4 pages
  const pages: SheetPage[] = [];
  let currentItems: PageItem[] = [];
  let currentHeight = 0;
  let isFirst = true;

  // Available height budgets for standard A4 sheet
  const getBudget = (first: boolean) => (first ? 750 : 870);

  for (let i = 0; i < allItems.length; i++) {
    const item = allItems[i];
    const budget = getBudget(isFirst);

    // Prevent orphan section headers at bottom of page
    let spaceNeeded = item.height;
    if (item.type === 'line' && item.data.isHeader && i + 1 < allItems.length) {
      spaceNeeded += allItems[i + 1].height;
    }

    if (currentHeight + spaceNeeded > budget && currentItems.length > 0) {
      pages.push({
        pageNumber: pages.length + 1,
        isFirstPage: isFirst,
        items: currentItems,
      });
      currentItems = [item];
      currentHeight = item.height;
      isFirst = false;
    } else {
      currentItems.push(item);
      currentHeight += item.height;
    }
  }

  if (currentItems.length > 0) {
    pages.push({
      pageNumber: pages.length + 1,
      isFirstPage: isFirst,
      items: currentItems,
    });
  }

  return pages;
}

const mathHtmlCache = new Map<string, string | null>();

function renderMath(content: string): string | null {
  const trimmed = content.trim();
  if (mathHtmlCache.has(trimmed)) {
    return mathHtmlCache.get(trimmed) ?? null;
  }

  const hasLatex =
    trimmed.includes('\\') ||
    trimmed.includes('^') ||
    trimmed.includes('_') ||
    trimmed.includes('\\frac') ||
    trimmed.includes('\\times') ||
    trimmed.includes('\\sqrt') ||
    trimmed.includes('\\le') ||
    trimmed.includes('\\ge') ||
    trimmed.includes('\\checkmark') ||
    trimmed.includes('\\text') ||
    trimmed.includes('\\mathbf') ||
    trimmed.includes('\\phi') ||
    trimmed.includes('\\beta') ||
    trimmed.includes('\\quad');

  if (!hasLatex) {
    if (mathHtmlCache.size > 3000) mathHtmlCache.clear();
    mathHtmlCache.set(trimmed, null);
    return null;
  }

  try {
    const html = katex.renderToString(trimmed, {
      throwOnError: false,
      displayMode: false,
    });
    if (mathHtmlCache.size > 3000) mathHtmlCache.clear();
    mathHtmlCache.set(trimmed, html);
    return html;
  } catch {
    return null;
  }
}

export const CalculationSheetView: React.FC<CalculationSheetViewProps> = React.memo(({
  header,
  result,
  materials,
  sheetKey,
  sheetRole = 'preview',
  onEditHeader,
  onExportPdf,
  isExporting: externalIsExporting,
}) => {
  const [copied, setCopied] = useState(false);
  const [sheetStyle, setSheetStyle] = useState<'ruled' | 'cupertino'>('ruled');
  const [localIsExporting, setLocalIsExporting] = useState(false);

  const isExporting = externalIsExporting ?? localIsExporting;
  const effectiveMaterials = materials ?? result.materials;
  const materialOverrideNote = getMaterialOverrideNote(effectiveMaterials);
  const resolvedSheetKey = sheetKey ?? buildSheetKey(header, result);

  const pages = useMemo(() => paginateCalculationSheet(result), [result]);
  const totalPages = pages.length;

  const handleExportPdf = async () => {
    if (onExportPdf) {
      onExportPdf();
      return;
    }
    setLocalIsExporting(true);
    try {
      const cleanName = (header.elementName || result.elementRef || 'Calculation_Sheet')
        .replace(/[/\\?%*:|"<>]/g, '_')
        .replace(/\s+/g, '_');
      const filename = `BS8110_${cleanName}_Sheet_${header.sheetNo || '01'}.pdf`;
      const { exportSheetToPdf } = await import('../../utils/exportPdf');
      await exportSheetToPdf(header, result, filename, resolvedSheetKey);
    } finally {
      setLocalIsExporting(false);
    }
  };

  const handleCopyText = () => {
    let text = `========================================================================================\n`;
    text += `Bawa RCD Suite | Project: ${header.projectName} | Sheet No: ${header.sheetNo}\n`;
    text += `Designer: ${header.designer} | Checker: ${header.checker} | Date: ${header.date}\n`;
    text += `========================================================================================\n`;
    text += `REFERENCES     | CALCULATIONS                                              | OUTPUT\n`;
    text += `---------------+-----------------------------------------------------------+------------\n`;

    result.lines.forEach((line) => {
      if (line.visualBlock) return;
      const ref = (line.ref || '').padEnd(14, ' ');
      const calcs = Array.isArray(line.calc) ? line.calc : [line.calc];
      const out = (line.output || '').split('\n');

      calcs.forEach((c, idx) => {
        const r = idx === 0 ? ref : ''.padEnd(14, ' ');
        const o = out[idx] ? out[idx].padEnd(12, ' ') : ''.padEnd(12, ' ');
        text += `${r} | ${c.padEnd(57, ' ')} | ${o}\n`;
      });
      if (out.length > calcs.length) {
        for (let i = calcs.length; i < out.length; i++) {
          text += `${''.padEnd(14, ' ')} | ${''.padEnd(57, ' ')} | ${out[i]}\n`;
        }
      }
    });

    text += `----------------------------------------------------------------------------------------\n`;
    text += `VERDICT: ${result.summaryVerdict.status} - ${result.summaryVerdict.message}\n`;
    text += `========================================================================================\n`;

    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="flex flex-col h-full bg-slate-200/80 dark:bg-slate-950/60 overflow-hidden">
      {/* Top Sheet Toolbar */}
      <div className="no-print bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-3 sm:px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-0.5 rounded-lg text-xs">
            <button
              onClick={() => setSheetStyle('ruled')}
              className={`px-2 sm:px-2.5 py-1 rounded font-medium transition-colors ${
                sheetStyle === 'ruled'
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
              }`}
            >
              Ruled Sheet
            </button>
            <button
              onClick={() => setSheetStyle('cupertino')}
              className={`px-2 sm:px-2.5 py-1 rounded font-medium transition-colors ${
                sheetStyle === 'cupertino'
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
              }`}
            >
              Cupertino
            </button>
          </div>

          <button
            onClick={onEditHeader}
            className="text-xs text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1 font-medium whitespace-nowrap"
          >
            <FileText className="w-3.5 h-3.5" />
            Edit Header
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Total Pages Count */}
          <span className="text-xs text-slate-500 font-mono hidden sm:inline">
            {totalPages} {totalPages === 1 ? 'Page' : 'Pages'}
          </span>

          {/* Verdict indicator */}
          <span
            className={`text-xs px-2 py-0.5 rounded font-mono font-medium ${
              result.summaryVerdict.status === 'PASS'
                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                : result.summaryVerdict.status === 'WARNING'
                  ? 'bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
                  : 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300'
            }`}
          >
            {result.summaryVerdict.status}:{' '}
            {result.summaryVerdict.status === 'PASS'
              ? 'COMPLIANT'
              : result.summaryVerdict.status === 'WARNING'
                ? 'REVIEW REQUIRED'
                : 'CHECK FAILED'}
          </span>

          <button
            onClick={handleCopyText}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded hover:bg-slate-50 transition-colors"
            title="Copy calculations as ASCII engineering calculation text"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? 'Copied' : 'Copy Text'}</span>
          </button>

          <button
            onClick={handleExportPdf}
            disabled={isExporting}
            className="flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 rounded shadow-xs transition-colors cursor-pointer disabled:cursor-not-allowed"
            title="Download Print-Ready Multi-Page PDF"
          >
            {isExporting ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Exporting PDF...</span>
              </>
            ) : (
              <>
                <Download className="w-3.5 h-3.5" />
                <span>Export Multi-Page PDF</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Mobile Horizontal Scroll Hint for 794px A4 Sheet */}
      <div className="no-print md:hidden text-[10px] font-mono text-slate-500 dark:text-slate-400 text-center py-1 px-2 bg-slate-100 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800">
        Swipe left/right to view full A4 sheet · Export PDF for crisp A4 printout
      </div>

      {/* Sheet Viewport / Canvas Container */}
      <div
        className="flex-1 overflow-auto p-2 sm:p-4 md:p-6 flex flex-col items-start md:items-center print-container space-y-6"
        data-sheet-key={resolvedSheetKey}
        data-sheet-role={sheetRole}
      >
        {pages.map((page) => (
          <div
            key={`page-${page.pageNumber}`}
            data-sheet-key={resolvedSheetKey}
            data-sheet-page-index={page.pageNumber}
            className={`calc-sheet-page w-full max-w-[794px] bg-white text-slate-900 transition-all flex flex-col justify-between ${
              sheetStyle === 'ruled'
                ? 'border-2 border-slate-700 shadow-xl p-6 font-mono text-[11px] leading-relaxed select-text min-h-[1123px]'
                : 'border border-slate-200 rounded-xl shadow-md p-7 font-sans text-xs leading-relaxed select-text min-h-[1123px]'
            }`}
            style={{ width: '794px', boxSizing: 'border-box' }}
          >
            <div>
              {/* 1. Header Box */}
              {page.isFirstPage ? (
                <div className="border-b-2 border-slate-700 pb-2.5 mb-3">
                  <div className="flex justify-between items-start border-b border-slate-300 pb-2 mb-2">
                    <div>
                      <div className="text-xs font-extrabold uppercase tracking-widest text-blue-800 font-mono">
                        Bawa RCD Suite
                      </div>
                      <div className="text-[10px] text-slate-500 uppercase tracking-widest font-mono mt-0.5">
                        Structural Design Calculations (BS 8110-1:1997)
                      </div>
                      <div className="text-sm font-bold tracking-tight text-slate-900 font-mono">
                        {header.projectName || 'Civil & Structural Design'}
                      </div>
                      {header.jobRef && (
                        <div className="text-[10px] text-slate-500 font-mono">Job Ref: {header.jobRef}</div>
                      )}
                    </div>
                    <div className="text-right">
                      <div className="text-xs font-bold font-mono text-blue-700">
                        Sheet No: <span className="underline">{header.sheetNo || '01'}</span>
                      </div>
                      <div className="text-[10px] text-slate-500 font-mono mt-0.5">
                        Standard: BS 8110-1:1997 / BS 8110-2
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-[10px] font-mono text-slate-700 pt-0.5">
                    <div>
                      <span className="text-slate-500">Designer:</span>{' '}
                      <span className="font-semibold text-slate-900">{header.designer || 'ENG/CIV/001'}</span>
                    </div>
                    <div className="text-center">
                      <span className="text-slate-500">Checker:</span>{' '}
                      <span className="font-semibold text-slate-900">{header.checker || 'PRINCIPAL_ENG'}</span>
                    </div>
                    <div className="text-right">
                      <span className="text-slate-500">Date:</span>{' '}
                      <span className="font-semibold text-slate-900">{header.date || 'May 2026'}</span>
                    </div>
                  </div>

                  {effectiveMaterials && (
                    <div className="mt-2 pt-1.5 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono text-slate-700">
                      <div>
                        <span className="text-slate-500">Materials:</span>{' '}
                        <strong className="text-slate-900">fcu = {effectiveMaterials.fcu} N/mm²</strong>
                        {' | '}
                        <strong className="text-slate-900">fy = {effectiveMaterials.fy} N/mm²</strong>
                        {' | '}
                        <strong className="text-slate-900">fyv = {effectiveMaterials.fyv} N/mm²</strong>
                        {' | '}
                        <strong className="text-slate-900">c_nom = {effectiveMaterials.cover} mm</strong>
                      </div>
                      <div className="text-slate-500">Element: {result.elementRef || header.elementName}</div>
                    </div>
                  )}

                  {materialOverrideNote && (
                    <div className="mt-1.5 px-2 py-1 rounded bg-amber-50 border border-amber-400 text-amber-900 text-[9.5px] font-mono font-semibold">
                      {materialOverrideNote}
                    </div>
                  )}
                </div>
              ) : (
                /* Running Mini-Header for subsequent pages */
                <div className="border-b-2 border-slate-700 pb-1.5 mb-2.5 flex justify-between items-center text-[10px] font-mono text-slate-700">
                  <div className="flex items-center gap-3">
                    <span className="font-bold text-blue-800 uppercase tracking-wider">Bawa RCD Suite</span>
                    <span>|</span>
                    <span>
                      <strong className="text-slate-900">Project:</strong> {header.projectName || 'BS 8110 Structural Design'}
                    </span>
                  </div>
                  <div className="font-bold text-blue-800">
                    Sheet No: {header.sheetNo || '01'} (cont.)
                  </div>
                </div>
              )}

              {/* 2. Three-Column Header Row */}
              <div className="grid grid-cols-12 border-b-2 border-slate-700 text-[10px] font-bold uppercase tracking-wider text-slate-800 pb-1.5 mb-2 font-mono">
                <div className="col-span-2 border-r border-slate-300 pr-2">REFERENCES</div>
                <div className="col-span-7 px-3 border-r border-slate-300">CALCULATIONS</div>
                <div className="col-span-3 pl-3 text-right">OUTPUT</div>
              </div>

              {/* 3. Page Items */}
              <div className="divide-y divide-slate-100">
                {page.items.map((item, itIdx) => {
                  if (item.type === 'line') {
                    const line: CalcLine = item.data;
                    const calcs = Array.isArray(line.calc) ? line.calc : [line.calc];
                    const outputs = line.output ? line.output.split('\n') : [];

                    return (
                      <div
                        key={`page-${page.pageNumber}-line-${itIdx}`}
                        className={`grid grid-cols-12 py-2 items-start ${
                          line.isHeader ? 'bg-slate-50/90 font-semibold' : ''
                        }`}
                      >
                        {/* Left Column: References */}
                        <div className="col-span-2 border-r border-slate-300 pr-2 font-mono text-slate-600 text-[10px] break-words">
                          {line.ref && (
                            <span className="font-medium text-blue-900 tracking-tight">
                              {line.ref}
                            </span>
                          )}
                        </div>

                        {/* Middle Column: Calculations */}
                        <div className="col-span-7 px-3 border-r border-slate-300 text-slate-800 font-mono text-[11px] leading-relaxed">
                          {calcs.map((c, cIdx) => {
                            const trimmed = c.trim();
                            const isHeaderTitle =
                              /^(SLAB LOADING|SLAB DESIGN|CALCULATIONS|Short [sS]pan|Long [sS]pan|Continuous edge|Maximum Sagging Moment|Deflection Check|Shear Check|Crack Control|Panel \w+|SPAN [A-Z0-9-]+|COLUMN DESIGN|PAD FOOTING DESIGN|COMBINED FOOTING DESIGN|STAIR FLIGHT DESIGN|FOUNDATION DESIGN|Load Combinations & Pattern)/i.test(
                                trimmed
                              ) &&
                              !trimmed.includes('=') &&
                              !trimmed.includes('<=') &&
                              !trimmed.startsWith('NOTE:');

                            if (isHeaderTitle) {
                              return (
                                <div key={`c-${cIdx}`} className="pt-1.5 pb-1">
                                  <span className="font-bold text-slate-950 uppercase tracking-wide border-b-2 border-slate-800 pb-0.5 inline-block text-[11px]">
                                    {trimmed}
                                  </span>
                                </div>
                              );
                            }

                            const mathHtml = renderMath(trimmed);

                            return (
                              <div
                                key={`c-${cIdx}`}
                                className={`min-h-[22px] flex items-center ${
                                  c.startsWith('  ') ? 'pl-2 text-slate-700' : 'font-medium text-slate-900'
                                }`}
                              >
                                {mathHtml ? (
                                  <span
                                    className="inline-block my-0.5 leading-relaxed max-w-full align-middle font-sans text-[11px] overflow-visible"
                                    dangerouslySetInnerHTML={{ __html: mathHtml }}
                                  />
                                ) : (
                                  <span className="break-words whitespace-normal leading-snug">{c}</span>
                                )}
                              </div>
                            );
                          })}
                        </div>

                        {/* Right Column: Output / Verdicts */}
                        <div className="col-span-3 pl-3 font-mono text-right flex flex-col justify-start space-y-1">
                          {outputs.map((out, oIdx) => (
                            <div
                              key={`out-${oIdx}`}
                              className={`font-bold leading-snug break-words text-[11px] ${
                                line.isCheckPassed === true
                                  ? 'text-emerald-700'
                                  : line.isCheckPassed === false
                                  ? 'text-rose-700'
                                  : 'text-slate-900'
                              }`}
                            >
                              {out}
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  }

                  if (item.type === 'beam-schematic') {
                    return (
                      <div key={`page-${page.pageNumber}-schem-${itIdx}`} className="my-1">
                        <BeamSpanSchematic spans={item.data?.spans || []} />
                      </div>
                    );
                  }

                  if (item.type === 'beam-case-load-diagram') {
                    return (
                      <div key={`page-${page.pageNumber}-cload-${itIdx}`} className="my-1">
                        <BeamLoadCaseDiagram
                          caseNumber={item.data?.caseNumber ?? 1}
                          patternId={item.data?.patternId || ''}
                          patternName={item.data?.patternName || ''}
                          spans={item.data?.spans || []}
                        />
                      </div>
                    );
                  }

                  if (item.type === 'beam-case-diagrams') {
                    return (
                      <div key={`page-${page.pageNumber}-cdiag-${itIdx}`} className="my-1.5 space-y-1.5">
                        <ExactCaseBMDDiagram spans={item.data?.spans || []} caseData={item.data?.caseData} />
                        <ExactCaseSFDDiagram spans={item.data?.spans || []} caseData={item.data?.caseData} />
                      </div>
                    );
                  }

                  if (item.type === 'beam-envelope-diagrams') {
                    return (
                      <div key={`page-${page.pageNumber}-ediag-${itIdx}`} className="my-2 space-y-2">
                        <EnvelopeBMDDiagram
                          spans={item.data?.spans || []}
                          cases={item.data?.cases || []}
                          maxSupportHoggingMoments={item.data?.maxSupportHoggingMoments || []}
                          maxSpanSaggingMoments={item.data?.maxSpanSaggingMoments || []}
                        />
                        <EnvelopeSFDDiagram
                          spans={item.data?.spans || []}
                          cases={item.data?.cases || []}
                          maxSpanShearLeft={item.data?.maxSpanShearLeft || []}
                          maxSpanShearRight={item.data?.maxSpanShearRight || []}
                          maxSupportReactions={item.data?.maxSupportReactions || []}
                        />
                      </div>
                    );
                  }

                  if (item.type === 'hardy-table') {
                    const hardyData = item.data;
                    if (!hardyData || !Array.isArray(hardyData.finalMoments) || hardyData.finalMoments.length <= 2 || !Array.isArray(hardyData.jointLabels)) return null;
                    const totalMembers = hardyData.finalMoments.length;
                    const memberLabels: string[] =
                      Array.isArray(hardyData.memberLabels) && hardyData.memberLabels.length === totalMembers
                        ? hardyData.memberLabels
                        : Array.from({ length: totalMembers / 2 }, (_, idx) => {
                            const L = String.fromCharCode(65 + idx);
                            const R = String.fromCharCode(66 + idx);
                            return [`${L}${R}`, `${R}${L}`];
                          }).flat();
                    const stiffnessK: number[] | null = Array.isArray(hardyData.stiffnessK) ? hardyData.stiffnessK : null;
                    const chunk: HardyTableChunk =
                      hardyData._chunk ||
                      splitHardyCrossByJoints(hardyData.jointLabels, totalMembers)[0] || {
                        partIndex: 1,
                        totalParts: 1,
                        jointRangeLabel: '',
                        joints: hardyData.jointLabels.map((j: string, idx: number) => ({
                          jointIndex: idx,
                          label: j,
                          colIndices:
                            idx === 0
                              ? [0]
                              : idx === hardyData.jointLabels.length - 1
                                ? [totalMembers - 1]
                                : [2 * idx - 1, 2 * idx],
                        })),
                        colIndices: Array.from({ length: totalMembers }, (_, idx) => idx),
                      };
                    const isCompactCols = chunk.colIndices.length >= 10;
                    const cellPad = isCompactCols ? 'px-0.5 py-0.5' : 'p-1';
                    const tableFont = isCompactCols ? 'text-[7.8px]' : 'text-[8.5px]';
                    const partSuffix =
                      chunk.totalParts > 1
                        ? ` (Part ${chunk.partIndex} of ${chunk.totalParts}: ${chunk.jointRangeLabel})`
                        : '';
                    const fmtNum = (v: number) => {
                      const clean = Math.abs(v) < 0.005 ? 0 : v;
                      return clean === 0 ? '0.00' : clean > 0 ? `+${clean.toFixed(2)}` : clean.toFixed(2);
                    };
                    return (
                      <div key={`page-${page.pageNumber}-hardy-${itIdx}`} className="my-2 border border-slate-300 rounded p-2 bg-slate-50">
                        <div className="flex items-baseline justify-between gap-2 mb-1">
                          <div className="text-[9.5px] font-bold font-mono text-slate-800 uppercase">
                            {(hardyData.title || 'Table: Hardy Cross Moment Distribution (Load Case 1: 1.4Gk + 1.6Qk)') + partSuffix}
                          </div>
                          <div className="text-[8px] font-mono text-slate-500 shrink-0">
                            Pinned exterior ends: 0.75 I/L &amp; FEM = wL²/8
                          </div>
                        </div>
                        <div className="overflow-visible">
                          <table className={`w-full ${tableFont} font-mono text-center border-collapse`}>
                            <thead>
                              <tr className="bg-slate-200 border-b border-slate-300 text-slate-800">
                                <th className={`${cellPad} text-left whitespace-nowrap`}>Joint</th>
                                {chunk.joints.map((jg) => (
                                  <th key={`j-${jg.jointIndex}`} colSpan={jg.colIndices.length} className={`${cellPad} border-l border-slate-300 whitespace-nowrap`}>
                                    Joint {jg.label}
                                  </th>
                                ))}
                              </tr>
                              <tr className="bg-slate-100/90 text-slate-700 border-b border-slate-300 font-semibold">
                                <td className={`${cellPad} text-left whitespace-nowrap`}>Member</td>
                                {chunk.colIndices.map((colIdx) => (
                                  <td key={`m-${colIdx}`} className={`${cellPad} border-l border-slate-200 whitespace-nowrap`}>
                                    {memberLabels[colIdx]}
                                  </td>
                                ))}
                              </tr>
                              {stiffnessK && (
                                <tr className="bg-slate-50 text-slate-600 border-b border-slate-200">
                                  <td className={`${cellPad} text-left font-semibold whitespace-nowrap`}>Stiff. K</td>
                                  {chunk.colIndices.map((colIdx) => {
                                    const kVal = stiffnessK[Math.floor(colIdx / 2)] ?? 0;
                                    return (
                                      <td key={`k-${colIdx}`} className={`${cellPad} border-l border-slate-200 whitespace-nowrap`}>
                                        {kVal.toFixed(4)}
                                      </td>
                                    );
                                  })}
                                </tr>
                              )}
                              <tr className="bg-slate-100 text-slate-600 border-b border-slate-300">
                                <td className={`${cellPad} text-left font-semibold whitespace-nowrap`}>DF</td>
                                {chunk.colIndices.map((colIdx) => {
                                  const isExtPinned = colIdx === 0 || colIdx === totalMembers - 1;
                                  const df = hardyData.distributionFactors[colIdx] ?? 0;
                                  return (
                                    <td key={`df-${colIdx}`} className={`${cellPad} border-l border-slate-200 whitespace-nowrap`}>
                                      {isExtPinned ? 'Pinned' : df.toFixed(3)}
                                    </td>
                                  );
                                })}
                              </tr>
                              <tr className="text-slate-700 border-b border-slate-300">
                                <td className={`${cellPad} text-left font-semibold whitespace-nowrap`}>FEM</td>
                                {chunk.colIndices.map((colIdx) => (
                                  <td key={`fem-${colIdx}`} className={`${cellPad} border-l border-slate-200 whitespace-nowrap`}>
                                    {fmtNum(hardyData.fixedEndMoments[colIdx] ?? 0)}
                                  </td>
                                ))}
                              </tr>
                            </thead>
                            <tbody>
                              {hardyData.rows.map((row: any, rIdx: number) => (
                                <tr key={`hr-${rIdx}`} className={rIdx % 2 === 0 ? 'bg-white' : 'bg-slate-50/80'}>
                                  <td className={`${cellPad} text-left text-slate-500 whitespace-nowrap`}>{row.label}</td>
                                  {chunk.colIndices.map((colIdx) => (
                                    <td key={`v-${colIdx}`} className={`${cellPad} border-l border-slate-200 whitespace-nowrap`}>
                                      {fmtNum(row.values[colIdx] ?? 0)}
                                    </td>
                                  ))}
                                </tr>
                              ))}
                              <tr className="bg-blue-50 font-bold border-t-2 border-slate-400 text-blue-900">
                                <td className={`${cellPad} text-left whitespace-nowrap`}>Final (kNm)</td>
                                {chunk.colIndices.map((colIdx) => (
                                  <td key={`fm-${colIdx}`} className={`${cellPad} border-l border-slate-300 whitespace-nowrap`}>
                                    {fmtNum(hardyData.finalMoments[colIdx] ?? 0)}
                                  </td>
                                ))}
                              </tr>
                            </tbody>
                          </table>
                        </div>
                      </div>
                    );
                  }

                  if (item.type === 'column-table') {
                    const colTable = item.data;
                    return (
                      <div key={`page-${page.pageNumber}-col`} className="my-3 border border-slate-300 rounded p-2 bg-slate-50">
                        <div className="text-[10px] font-bold font-mono text-slate-700 uppercase mb-1">
                          Multi-Storey Column Load Accumulation &amp; Design Summary (Top to Bottom)
                        </div>
                        <div className="overflow-x-auto">
                          <table className="w-full text-[9px] font-mono text-center border-collapse">
                            <thead>
                              <tr className="bg-slate-200 text-slate-800 border-b border-slate-300">
                                <th className="p-1 text-left">Storey Lift</th>
                                <th className="p-1 border-l border-slate-300">Above (kN)</th>
                                <th className="p-1 border-l border-slate-300">Beams+Dir (kN)</th>
                                <th className="p-1 border-l border-slate-300">Col SW (kN)</th>
                                <th className="p-1 border-l border-slate-300 font-bold text-blue-900">Design N (kN)</th>
                                <th className="p-1 border-l border-slate-300">Design M</th>
                                <th className="p-1 border-l border-slate-300">Bars (Req/Prov)</th>
                                <th className="p-1 border-l border-slate-300">Status</th>
                              </tr>
                            </thead>
                            <tbody>
                              {colTable.map((row: any, idx: number) => (
                                <tr key={`col-r-${idx}`} className={idx % 2 === 0 ? 'bg-white' : 'bg-slate-50'}>
                                  <td className="p-1 text-left font-semibold text-slate-900">{row.level}</td>
                                  <td className="p-1 border-l border-slate-200">{row.loadFromAbove}</td>
                                  <td className="p-1 border-l border-slate-200">{row.beamDirectLoad}</td>
                                  <td className="p-1 border-l border-slate-200">{row.colSelfWeight}</td>
                                  <td className="p-1 border-l border-slate-300 font-bold text-blue-800 bg-blue-50/50">
                                    {row.axialN}
                                  </td>
                                  <td className="p-1 border-l border-slate-200">{row.designMoment}</td>
                                  <td className="p-1 border-l border-slate-200">{row.rebar}</td>
                                  <td className={`p-1 border-l border-slate-200 font-bold ${row.status === 'PASS' ? 'text-emerald-700' : 'text-rose-700'}`}>
                                    {row.status}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    );
                  }

                  if (item.type === 'diagram') {
                    const { type: dType, data: dData, sectionOnly } = item.data;
                    return (
                      <div key={`page-${page.pageNumber}-diag`} className="my-3 pt-2 border-t-2 border-slate-700">
                        <div className="text-[10px] font-bold font-mono text-slate-700 uppercase mb-2 flex justify-between items-center">
                          <span>Vector Engineering Detailing Cross-Section</span>
                          <span className="text-slate-400 font-normal">Auto-generated to scale</span>
                        </div>

                        {dType === 'slab' && (
                          <div className="my-1 border border-slate-200 bg-slate-50/50 rounded p-2">
                            <div className="text-[9.5px] font-mono text-slate-500 uppercase tracking-wider mb-1 flex justify-between items-center">
                              <span>
                                {dData.slabType === 'cantilever'
                                  ? `Cantilever Slab Section (Lc = ${dData.cantileverSpan}mm, h = ${dData.h}mm, c = ${dData.cover}mm)`
                                  : dData.slabType === 'one-way'
                                    ? `One-Way Slab Section (Lx = ${dData.lx}mm, h = ${dData.h}mm, c = ${dData.cover}mm)`
                                    : `Two-Way Slab Section (h = ${dData.h}mm, cover = ${dData.cover}mm)`}
                              </span>
                              {dData.partitionWall?.enabled && (
                                <span className="text-amber-800 font-semibold text-[9px]">
                                  + Partition Wall: {dData.partitionWall.additionalWallLoad} kN/m² ({dData.partitionWall.wallThickness}mm)
                                </span>
                              )}
                            </div>

                            {dData.slabType === 'cantilever' ? (
                              <svg viewBox="0 0 500 115" className="w-full h-auto overflow-visible select-none max-h-[115px]">
                                {/* Fixed Support Wall / Back-Span on left */}
                                <rect x="20" y="12" width="110" height="82" fill="#e2e8f0" stroke="#334155" strokeWidth="1.5" />
                                <text x="75" y="57" textAnchor="middle" fontSize="8" fill="#475569" fontFamily="monospace">
                                  Support / Back-Span
                                </text>
                                {/* Cantilever Projection */}
                                <rect x="130" y="25" width="330" height="50" fill="#f8fafc" stroke="#334155" strokeWidth="1.5" />
                                {/* Main TOP tension bar anchored into back-span */}
                                <line x1="35" y1="36" x2="452" y2="36" stroke="#dc2626" strokeWidth="2.8" />
                                <line x1="452" y1="36" x2="452" y2="62" stroke="#dc2626" strokeWidth="2.2" />
                                {/* Transverse TOP distribution dots */}
                                {[155, 205, 255, 305, 355, 405, 440].map((bx, i) => (
                                  <circle key={`cdist-${i}`} cx={bx} cy="43" r="3.2" fill="#0f172a" stroke="#0284c7" strokeWidth="1" />
                                ))}
                                <text x="295" y="19" textAnchor="middle" fontSize="8.5" fontWeight="700" fill="#dc2626" fontFamily="monospace">
                                  Main TOP Tension Steel: Y{dData.providedBarX} @ {dData.providedSpacingX} c/c ({dData.asProvX} mm²/m)
                                </text>
                                <text x="295" y="92" textAnchor="middle" fontSize="8" fontWeight="600" fill="#0284c7" fontFamily="monospace">
                                  Top Distribution: Y{dData.providedBarY} @ {dData.providedSpacingY} c/c · Back-span anchorage ≥ {dData.backSpanAnchorageMm || Math.round(1.5 * (dData.cantileverSpan || 1500))}mm
                                </text>
                                <line x1="472" y1="25" x2="472" y2="75" stroke="#64748b" strokeWidth="1" />
                                <text x="478" y="53" fontSize="8" fill="#475569" fontFamily="monospace">
                                  h={dData.h}
                                </text>
                              </svg>
                            ) : dData.slabType === 'one-way' ? (
                              <svg viewBox="0 0 500 110" className="w-full h-auto overflow-visible select-none max-h-[110px]">
                                <rect x="30" y="25" width="440" height="55" fill="#f8fafc" stroke="#334155" strokeWidth="1.5" />
                                {/* Main bottom steel line */}
                                <line x1="35" y1="68" x2="465" y2="68" stroke="#0284c7" strokeWidth="2.8" />
                                {/* Distribution steel dots above main bottom steel */}
                                {[65, 115, 165, 215, 265, 315, 365, 415].map((bx, i) => (
                                  <circle key={`owd-${i}`} cx={bx} cy="60" r="3.4" fill="#0f172a" stroke="#64748b" strokeWidth="1" />
                                ))}
                                {/* Top support bars if continuous */}
                                {dData.regions?.xSupp && (
                                  <>
                                    <line x1="35" y1="36" x2="145" y2="36" stroke="#dc2626" strokeWidth="2.4" />
                                    <line x1="355" y1="36" x2="465" y2="36" stroke="#dc2626" strokeWidth="2.4" />
                                    <text x="105" y="19" textAnchor="middle" fontSize="8" fontWeight="600" fill="#dc2626" fontFamily="monospace">
                                      Support Top: Y{dData.regions.xSupp.barDiameter} @ {dData.regions.xSupp.spacing} c/c
                                    </text>
                                  </>
                                )}
                                <text x="250" y="95" textAnchor="middle" fontSize="9" fontWeight="600" fill="#0284c7" fontFamily="monospace">
                                  Main Bottom (Lx): Y{dData.providedBarX} @ {dData.providedSpacingX} c/c ({dData.asProvX} mm²/m)
                                </text>
                                <text x="355" y="19" textAnchor="middle" fontSize="8" fill="#475569" fontFamily="monospace">
                                  Distribution: Y{dData.providedBarY} @ {dData.providedSpacingY} c/c
                                </text>
                                <line x1="478" y1="25" x2="478" y2="80" stroke="#64748b" strokeWidth="1" />
                                <text x="484" y="55" fontSize="8" fill="#475569" fontFamily="monospace">
                                  h={dData.h}
                                </text>
                              </svg>
                            ) : (
                              <svg viewBox="0 0 500 110" className="w-full h-auto overflow-visible select-none max-h-[110px]">
                                <rect x="30" y="25" width="440" height="55" fill="#f8fafc" stroke="#334155" strokeWidth="1.5" />
                                {dData.partitionWall?.enabled && (
                                  <g>
                                    <rect x="220" y="5" width="60" height="20" fill="#fed7aa" stroke="#c2410c" strokeWidth="1" strokeDasharray="3 2" />
                                    <text x="250" y="18" textAnchor="middle" fontSize="7.5" fontWeight="bold" fill="#9a3412" fontFamily="monospace">
                                      Wall {dData.partitionWall.wallThickness}mm
                                    </text>
                                  </g>
                                )}
                                {[60, 110, 160, 210, 260, 310, 360, 410].map((bx, i) => (
                                  <circle key={`sx-${i}`} cx={bx} cy="65" r="4" fill="#0f172a" stroke="#0284c7" strokeWidth="1.2" />
                                ))}
                                <line x1="35" y1="58" x2="465" y2="58" stroke="#0284c7" strokeWidth="2.5" />
                                {[60, 100, 140].map((bx, i) => (
                                  <circle key={`stx-${i}`} cx={bx} cy="38" r="3.5" fill="#ef4444" stroke="#7f1d1d" strokeWidth="1" />
                                ))}
                                {[360, 400, 440].map((bx, i) => (
                                  <circle key={`stxr-${i}`} cx={bx} cy="38" r="3.5" fill="#ef4444" stroke="#7f1d1d" strokeWidth="1" />
                                ))}
                                <text x="250" y="94" textAnchor="middle" fontSize="9" fontWeight="600" fill="#0284c7" fontFamily="monospace">
                                  Bottom Steel: Y{dData.providedBarX} @ {dData.providedSpacingX} c/c ({dData.asProvX} mm²/m)
                                </text>
                                <text x="100" y="20" textAnchor="middle" fontSize="8" fontWeight="600" fill="#dc2626" fontFamily="monospace">
                                  Top Steel: Y{dData.regions?.xSupp?.barDiameter || dData.providedBarX} @ {dData.regions?.xSupp?.spacing || dData.providedSpacingX} c/c
                                </text>
                                <text x="350" y="20" textAnchor="middle" fontSize="8" fill="#475569" fontFamily="monospace">
                                  Long-Span Steel: Y{dData.providedBarY} @ {dData.providedSpacingY} c/c
                                </text>
                                <line x1="478" y1="25" x2="478" y2="80" stroke="#64748b" strokeWidth="1" />
                                <text x="484" y="55" fontSize="8" fill="#475569" fontFamily="monospace">
                                  h={dData.h}
                                </text>
                              </svg>
                            )}
                          </div>
                        )}

                        {dType === 'beam' && sectionOnly && (
                          <div className="flex flex-col items-center my-2">
                            {dData.governingSectionSummary && (
                              <div className="text-[10px] font-mono font-semibold text-slate-700 mb-1">
                                {dData.governingSectionSummary}
                              </div>
                            )}
                            <SectionDiagram
                              b={dData.bw}
                              h={dData.h}
                              cover={dData.cover}
                              topBars={{
                                count: dData.providedTopBarCount,
                                diameter: dData.providedTopBarDiameter,
                              }}
                              bottomBars={{
                                count: dData.providedBottomBarCount,
                                diameter: dData.providedBottomBarDiameter,
                              }}
                              linkDiameter={dData.providedLinkDiameter}
                              linkSpacing={dData.providedLinkSpacing}
                              linkGrade={dData.linkGradePrefix}
                            />
                          </div>
                        )}

                        {dType === 'beam' && !sectionOnly && (
                          <div className="space-y-3">
                            <BMDDiagram
                              spans={dData.spans || []}
                              moments={(dData.spans || []).map((_: any, idx: number) => {
                                const govEnv = dData.envelope?.governingEnvelope;
                                const hogLeft =
                                  govEnv?.maxSupportHoggingMoments?.[idx] ??
                                  dData.hardyCross?.supportMoments?.[idx] ??
                                  0;
                                const hogRight =
                                  govEnv?.maxSupportHoggingMoments?.[idx + 1] ??
                                  dData.hardyCross?.supportMoments?.[idx + 1] ??
                                  0;
                                const sag =
                                  govEnv?.maxSpanSaggingMoments?.[idx] ??
                                  dData.hardyCross?.spanMidMoments?.[idx] ??
                                  0;
                                return {
                                  mHogLeft: hogLeft,
                                  mHogRight: hogRight,
                                  mSag: sag,
                                };
                              })}
                            />
                            <div className="grid grid-cols-12 gap-3 items-start">
                              <div className="col-span-8">
                                <SFDDiagram
                                  spans={dData.spans || []}
                                  reactions={
                                    dData.envelope?.governingEnvelope?.maxSupportReactions ||
                                    dData.hardyCross?.reactions ||
                                    (dData.spans || []).map((span: any) => {
                                      const L = span.length / 1000;
                                      const w = 1.4 * span.deadLoadGk + 1.6 * span.liveLoadQk;
                                      return Number((w * L).toFixed(1));
                                    })
                                  }
                                  spanShears={(dData.spans || []).map((span: any, sIdx: number) => {
                                    if (dData.envelope?.governingEnvelope?.maxSpanShearLeft?.[sIdx] !== undefined) {
                                      return {
                                        leftShear: dData.envelope.governingEnvelope.maxSpanShearLeft[sIdx],
                                        rightShear: -dData.envelope.governingEnvelope.maxSpanShearRight[sIdx],
                                      };
                                    }
                                    const L = span.length / 1000;
                                    const w = 1.4 * span.deadLoadGk + 1.6 * span.liveLoadQk;
                                    const vLeft = (w * L) / 2;
                                    return { leftShear: Number(vLeft.toFixed(1)), rightShear: Number((-vLeft).toFixed(1)) };
                                  })}
                                />
                              </div>
                              <div className="col-span-4 flex justify-center">
                                <SectionDiagram
                                  b={dData.bw}
                                  h={dData.h}
                                  cover={dData.cover}
                                  topBars={{
                                    count: dData.providedTopBarCount,
                                    diameter: dData.providedTopBarDiameter,
                                  }}
                                  bottomBars={{
                                    count: dData.providedBottomBarCount,
                                    diameter: dData.providedBottomBarDiameter,
                                  }}
                                  linkDiameter={dData.providedLinkDiameter}
                                  linkSpacing={dData.providedLinkSpacing}
                                  linkGrade={dData.linkGradePrefix}
                                />
                              </div>
                            </div>
                          </div>
                        )}

                        {dType === 'column' && (
                          <div className="flex justify-center my-2">
                            <ColumnDiagram
                              b={dData.b}
                              h={dData.h}
                              cover={dData.cover}
                              providedBarCount={dData.providedBarCount}
                              providedBarDiameter={dData.providedBarDiameter}
                              providedLinkDiameter={dData.providedLinkDiameter}
                              providedLinkSpacing={dData.providedLinkSpacing}
                              linkGradePrefix={dData.linkGradePrefix}
                              designMx={dData.designMx}
                              designMy={dData.designMy}
                              equivalentMomentPrime={dData.equivalentMomentPrime}
                              axisGoverning={dData.axisGoverning}
                            />
                          </div>
                        )}

                        {dType === 'stair' && (
                          <StairDiagram
                            R={dData.R}
                            G={dData.G}
                            h={dData.h}
                            hLand={dData.hLand}
                            flightGoingSpan={dData.flightGoingSpan}
                            landingSpan1={dData.landingSpan1}
                            landingSpan2={dData.Llanding ?? dData.landingSpan2}
                            slopeFactor={dData.slopeFactor}
                            slopeAngleDeg={dData.slopeAngleDeg}
                            providedBarDiameter={dData.providedBarDiameter}
                            providedSpacing={dData.providedSpacing}
                            providedLandingBarDiameter={dData.providedLandingBarDiameter}
                            providedLandingSpacing={dData.providedLandingSpacing}
                            anchorageLengthMm={dData.lAnchFlightMm}
                            cover={dData.cover}
                          />
                        )}

                        {dType === 'footing' && (
                          <FootingDiagram
                            provL={dData.provL}
                            provB={dData.provB}
                            h={dData.h}
                            cx={dData.cx}
                            cy={dData.cy}
                            avgD={dData.avgD}
                            dx={dData.dx}
                            dy={dData.dy}
                            isCombined={dData.isCombined}
                            col2X={dData.col2X}
                            col2Y={dData.col2Y}
                            x1Mm={dData.x1Mm}
                            x2Mm={dData.x2Mm}
                            colDistance={dData.colDistance}
                          />
                        )}
                      </div>
                    );
                  }

                  if (item.type === 'verdict') {
                    const verdict = item.data;
                    const isPass = verdict.status === 'PASS';
                    const isWarn = verdict.status === 'WARNING';
                    return (
                      <div
                        key={`page-${page.pageNumber}-verdict`}
                        className={`my-3 p-3 rounded border ${
                          isPass
                            ? 'bg-emerald-50/90 border-emerald-500 text-emerald-900'
                            : isWarn
                              ? 'bg-amber-50/90 border-amber-500 text-amber-900'
                              : 'bg-rose-50/90 border-rose-500 text-rose-900'
                        }`}
                      >
                        <div className="font-bold text-[11px] mb-0.5">
                          FINAL DESIGN VERDICT: {verdict.status} -{' '}
                          {isPass
                            ? 'COMPLIANT WITH BS 8110-1:1997'
                            : isWarn
                              ? 'REVIEW REQUIRED'
                              : 'CHECK FAILED'}
                        </div>
                        <div className="text-[10px] text-slate-700 leading-normal">
                          {verdict.message}
                        </div>
                      </div>
                    );
                  }

                  return null;
                })}
              </div>
            </div>

            {/* 4. Page Footer */}
            <div className="mt-4 pt-2 border-t border-slate-300 flex justify-between items-center text-[9px] font-mono text-slate-500">
              <div>BS 8110-1:1997 &amp; BS 8110-2:1985 Structural Engineering Compliance Suite</div>
              <div className="font-bold text-slate-800" data-sheet-pagination="true">
                Page {page.pageNumber} of {totalPages}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
});
