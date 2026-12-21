/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Comprehensive Multi-Page PDF Generation Engine for BS 8110 Calculation Sheets
 *
 * Implements a robust multi-page PDF generation strategy using jsPDF and autoTable:
 *  - 100% of all calculation sections are captured from first row to final output.
 *  - Content automatically flows across multiple pages (Page 1 of N, Page 2 of N, etc.)
 *    without being restricted by or truncated at the initial viewport scroll area.
 *  - Authentic 3-column engineering layout: REFERENCES | CALCULATIONS | OUTPUT.
 *  - Page 1 features the complete standard British engineering title header block.
 *  - Subsequent pages feature repeating running mini-headers with job, element, and sheet details.
 *  - Mathematical equations and expressions are cleanly formatted with tight, proportional typography.
 *  - Embedded vector detailing cross-sections (Slab, Beam BMD/SFD, Column, Stair, Footing).
 *  - Final summary compliance verdict banner.
 *  - Dynamic page numbering ("Page X of Y") in the footer of every page.
 */

import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { toCanvas } from 'html-to-image';
import { ProjectHeader, SheetCalculationResult } from '../types/structural';
import { splitHardyCrossByJoints } from './hardyTableSplit';
import { buildSheetKey, getMaterialOverrideNote } from './sheetIntegrity';

// Helper to extract braced contents { ... } handling nested braces
function extractBraced(str: string, startIndex: number): { content: string; endIndex: number } | null {
  if (str[startIndex] !== '{') return null;
  let depth = 0;
  for (let i = startIndex; i < str.length; i++) {
    if (str[i] === '{') depth++;
    else if (str[i] === '}') {
      depth--;
      if (depth === 0) {
        return { content: str.slice(startIndex + 1, i), endIndex: i };
      }
    }
  }
  return null;
}

// Recursively convert LaTeX fractions \frac{num}{den} -> num / (den)
function replaceFractions(str: string): string {
  let res = '';
  let i = 0;
  while (i < str.length) {
    if (str.startsWith('\\frac', i)) {
      const numObj = extractBraced(str, i + 5);
      if (numObj) {
        const denObj = extractBraced(str, numObj.endIndex + 1);
        if (denObj) {
          const num = replaceFractions(numObj.content);
          const den = replaceFractions(denObj.content);
          res += `${num} / (${den})`;
          i = denObj.endIndex + 1;
          continue;
        }
      }
    }
    res += str[i];
    i++;
  }
  return res;
}

// Recursively convert LaTeX square roots \sqrt{val} -> √(val)
function replaceSquareRoots(str: string): string {
  let res = '';
  let i = 0;
  while (i < str.length) {
    if (str.startsWith('\\sqrt', i)) {
      const valObj = extractBraced(str, i + 5);
      if (valObj) {
        const inner = replaceSquareRoots(valObj.content);
        res += `√(${inner})`;
        i = valObj.endIndex + 1;
        continue;
      }
    }
    res += str[i];
    i++;
  }
  return res;
}

// Format LaTeX and technical mathematical formulas into clean, readable typography for PDF
export function formatMathForPdf(text: string): string {
  if (!text) return '';

  let res = text;

  // Brackets
  res = res.replace(/\\left\[/g, '[').replace(/\\right\]/g, ']');
  res = res.replace(/\\left\(/g, '(').replace(/\\right\)/g, ')');

  // Fractions and square roots
  res = replaceFractions(res);
  res = replaceSquareRoots(res);

  // Common math symbols and Greek letters
  res = res
    .replace(/\\text\{([^{}]+)\}/g, '$1')
    .replace(/\\times/g, '×')
    .replace(/\\cdot/g, '·')
    .replace(/\\checkmark/g, '✔')
    .replace(/\\le\b/g, '≤')
    .replace(/\\ge\b/g, '≥')
    .replace(/\\quad/g, '   ')
    .replace(/\\beta/g, 'β')
    .replace(/\\alpha/g, 'α')
    .replace(/\\phi/g, 'φ')
    .replace(/\\max\b/g, 'max')
    .replace(/\\min\b/g, 'min');

  // BS 8110 specific indices
  res = res
    .replace(/M_\{sx\}\^\+/g, 'Msx⁺')
    .replace(/M_\{sx\}\^-/g, 'Msx⁻')
    .replace(/M_\{sy\}\^\+/g, 'Msy⁺')
    .replace(/M_\{sy\}\^-/g, 'Msy⁻')
    .replace(/A_\{s,\\min\}/g, 'As,min')
    .replace(/A_\{s,req\}/g, 'As,req')
    .replace(/A_\{s,prov\}/g, 'As,prov')
    .replace(/A_\{st\}/g, 'Ast')
    .replace(/f_\{cu\}/g, 'fcu')
    .replace(/f_y/g, 'fy')
    .replace(/f_s/g, 'fs')
    .replace(/_\{([^{}]+)\}/g, '_$1')
    .replace(/\^\{([^{}]+)\}/g, '^$1')
    .replace(/\^2\b/g, '²')
    .replace(/\^3\b/g, '³')
    .replace(/\^6\b/g, '⁶')
    .replace(/\\/g, '');

  return res;
}

// Convert SVG elements from live DOM into high-res PNG data URLs
async function captureSvgAsDataUrl(svg: SVGElement): Promise<{ dataUrl: string; width: number; height: number } | null> {
  try {
    const rect = svg.getBoundingClientRect();
    const width = Math.max(rect.width || 0, svg.clientWidth || 0, 500);
    const height = Math.max(rect.height || 0, svg.clientHeight || 0, 140);

    const svgClone = svg.cloneNode(true) as SVGElement;
    svgClone.setAttribute('width', `${width}`);
    svgClone.setAttribute('height', `${height}`);

    const svgString = new XMLSerializer().serializeToString(svgClone);
    const svgBlob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);

    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = width * 2;
        canvas.height = height * 2;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          const dataUrl = canvas.toDataURL('image/png');
          URL.revokeObjectURL(url);
          resolve({ dataUrl, width, height });
        } else {
          URL.revokeObjectURL(url);
          resolve(null);
        }
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        resolve(null);
      };
      img.src = url;
    });
  } catch (err) {
    console.warn('SVG diagram capture warning:', err);
    return null;
  }
}

// Top Page 1 full engineering header box
function drawPage1HeaderBox(
  pdf: jsPDF,
  header: ProjectHeader,
  result: SheetCalculationResult,
  margin: number,
  usableWidth: number,
  rightMargin: number
) {
  // Header box outline (32 mm tall)
  pdf.setDrawColor(80, 80, 80);
  pdf.setLineWidth(0.4);
  pdf.rect(margin, margin, usableWidth, 32);

  // Divider between project info and metadata
  pdf.line(margin, margin + 21, rightMargin, margin + 21);

  // Top Brand & Title (Left)
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8.5);
  pdf.setTextColor(30, 58, 138);
  pdf.text('BAWA RCD SUITE', margin + 3, margin + 5);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7);
  pdf.setTextColor(100, 100, 100);
  pdf.text('STRUCTURAL DESIGN CALCULATIONS (BS 8110-1:1997)', margin + 3, margin + 9.5);

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(10.5);
  pdf.setTextColor(20, 20, 20);
  pdf.text(header.projectName || 'Civil & Structural Design', margin + 3, margin + 15);

  if (header.jobRef) {
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(7.5);
    pdf.setTextColor(100, 100, 100);
    pdf.text(`Job Ref: ${header.jobRef}`, margin + 3, margin + 19.5);
  }

  // Top Sheet No & Code Standard (Right)
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(10.5);
  pdf.setTextColor(30, 58, 138); // Blue
  pdf.text(`Sheet No: ${header.sheetNo || '01'}`, rightMargin - 3, margin + 9, { align: 'right' });

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7);
  pdf.setTextColor(100, 100, 100);
  pdf.text('Standard: BS 8110-1:1997 / BS 8110-2', rightMargin - 3, margin + 15, { align: 'right' });

  // Lower metadata row: Designer, Checker, Date
  const metaY = margin + 27;
  const thirdW = usableWidth / 3;

  pdf.line(margin + thirdW, margin + 21, margin + thirdW, margin + 32);
  pdf.line(margin + thirdW * 2, margin + 21, margin + thirdW * 2, margin + 32);

  pdf.setFontSize(7);
  pdf.setFont('helvetica', 'normal');
  pdf.setTextColor(100, 100, 100);
  pdf.text('Designer:', margin + 3, metaY - 1.5);
  pdf.setFont('helvetica', 'bold');
  pdf.setTextColor(20, 20, 20);
  pdf.text(header.designer || 'ENG/CIV/001', margin + 3, metaY + 3);

  pdf.setFont('helvetica', 'normal');
  pdf.setTextColor(100, 100, 100);
  pdf.text('Checker:', margin + thirdW + 3, metaY - 1.5);
  pdf.setFont('helvetica', 'bold');
  pdf.setTextColor(20, 20, 20);
  pdf.text(header.checker || 'PRINCIPAL_ENG', margin + thirdW + 3, metaY + 3);

  pdf.setFont('helvetica', 'normal');
  pdf.setTextColor(100, 100, 100);
  pdf.text('Date:', margin + thirdW * 2 + 3, metaY - 1.5);
  pdf.setFont('helvetica', 'bold');
  pdf.setTextColor(20, 20, 20);
  pdf.text(header.date || 'May 2026', margin + thirdW * 2 + 3, metaY + 3);

  // Material properties strip + explicit material override note (if non-standard/legacy fy)
  if (result.materials) {
    const m = result.materials;
    const overrideNote = getMaterialOverrideNote(m);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(6.8);
    pdf.setTextColor(40, 50, 70);
    pdf.text(
      `Materials: fcu = ${m.fcu} N/mm² | fy = ${m.fy} N/mm² | fyv = ${m.fyv} N/mm² | c_nom = ${m.cover} mm`,
      margin + 1,
      margin + 35.5
    );
    if (overrideNote) {
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(6.5);
      pdf.setTextColor(161, 98, 7);
      pdf.text(overrideNote, margin + 1, margin + 39);
    }
  }
}

// Running mini-header bar on Page 2, 3, etc.
function drawRunningHeaderBox(
  pdf: jsPDF,
  header: ProjectHeader,
  _result: SheetCalculationResult,
  margin: number,
  usableWidth: number,
  rightMargin: number
) {
  pdf.setFillColor(248, 250, 252);
  pdf.rect(margin, margin, usableWidth, 9, 'F');
  pdf.setDrawColor(80, 80, 80);
  pdf.setLineWidth(0.4);
  pdf.rect(margin, margin, usableWidth, 9);

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7.5);
  pdf.setTextColor(30, 58, 138);
  pdf.text('BAWA RCD SUITE', margin + 3, margin + 6);

  pdf.setFont('helvetica', 'normal');
  pdf.setTextColor(70, 70, 70);
  pdf.text(`|  Project: ${header.projectName || 'BS 8110 Structural Design'}`, margin + 34, margin + 6);

  pdf.setFont('helvetica', 'bold');
  pdf.setTextColor(30, 58, 138);
  pdf.text(`Sheet No: ${header.sheetNo || '01'} (cont.)`, rightMargin - 3, margin + 6, { align: 'right' });
}

/**
 * Resolves the exact list of .calc-sheet-page DOM nodes belonging ONLY to a single sheet container
 * matching `targetSheetKey` (jobRef + sheetNo + elementType + elementRef).
 * Guarantees unrelated member sheets or duplicate preview/export containers are NEVER concatenated.
 */
export function selectIsolatedSheetPages(
  root: Document | HTMLElement,
  targetSheetKey: string
): HTMLElement[] {
  const containers = Array.from(root.querySelectorAll<HTMLElement>('[data-sheet-key]')).filter(
    (el) => !el.classList.contains('calc-sheet-page') && el.getAttribute('data-sheet-key') === targetSheetKey
  );

  // Prefer dedicated export container if both preview & export containers exist for the same key
  const chosenContainer =
    containers.find((c) => c.getAttribute('data-sheet-role') === 'export') || containers[0];

  if (chosenContainer) {
    return Array.from(chosenContainer.querySelectorAll<HTMLElement>('.calc-sheet-page')).filter(
      (page) => page.getAttribute('data-sheet-key') === targetSheetKey
    );
  }

  // Fallback: match standalone page nodes carrying the exact targetSheetKey
  return Array.from(root.querySelectorAll<HTMLElement>('.calc-sheet-page')).filter(
    (page) => page.getAttribute('data-sheet-key') === targetSheetKey
  );
}

export async function exportSheetToPdf(
  header: ProjectHeader,
  result: SheetCalculationResult,
  customFilename?: string,
  sheetKey?: string
): Promise<boolean> {
  const targetKey = sheetKey || buildSheetKey(header, result);
  const filename =
    customFilename ||
    `BS8110_${(header.elementName || result.elementRef || 'Calculation_Sheet')
      .replace(/[/\\?%*:|"<>]/g, '_')
      .replace(/\s+/g, '_')}_Sheet_${header.sheetNo || '01'}.pdf`;

  // 1. Locate ONLY the discrete .calc-sheet-page elements belonging strictly to targetKey
  const pageElements =
    typeof document !== 'undefined' ? selectIsolatedSheetPages(document, targetKey) : [];

  if (pageElements.length > 0) {
    const savedFooters: Array<{ el: HTMLElement; text: string }> = [];
    try {
      const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4',
        compress: true,
      });

      const emittedTotal = pageElements.length;

      for (let i = 0; i < emittedTotal; i++) {
        if (i > 0) {
          pdf.addPage('a4', 'portrait');
        }
        const pageEl = pageElements[i];

        // Recompute Page X of Y strictly from the emitted pages of this single sheet
        const pagEl = pageEl.querySelector<HTMLElement>('[data-sheet-pagination="true"]');
        if (pagEl) {
          savedFooters.push({ el: pagEl, text: pagEl.textContent || '' });
          pagEl.textContent = `Page ${i + 1} of ${emittedTotal}`;
        }

        // Capture rendered A4 page element with KaTeX fonts at high resolution (lossless PNG for crisp math)
        let canvas: HTMLCanvasElement;
        try {
          canvas = await toCanvas(pageEl, {
            pixelRatio: 2.5,
            backgroundColor: '#ffffff',
            skipFonts: false,
            cacheBust: true,
          });
        } catch {
          canvas = await toCanvas(pageEl, {
            pixelRatio: 2.5,
            backgroundColor: '#ffffff',
            skipFonts: true,
            cacheBust: true,
          });
        }

        const imgData = canvas.toDataURL('image/png');
        pdf.addImage(imgData, 'PNG', 0, 0, 210, 297, undefined, 'FAST');
      }

      pdf.save(filename);
      return true;
    } catch (renderError) {
      console.warn('KaTeX canvas capture warning, using autoTable fallback:', renderError);
    } finally {
      savedFooters.forEach(({ el, text }) => {
        el.textContent = text;
      });
    }
  }

  try {
    const pdf = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
      compress: true,
    });

    const pageWidth = 210;
    const pageHeight = 297;
    const margin = 12;
    const rightMargin = pageWidth - margin; // 198 mm
    const usableWidth = rightMargin - margin; // 186 mm
    const bottomMargin = pageHeight - margin; // 285 mm

    // Column widths for 3-column engineering sheet (2 / 7 / 3 proportion)
    const col1Width = 34;
    const col2Width = 114;
    const col3Width = 38;

    // 1. Map all calculation lines into autoTable rows
    const tableRows: any[] = [];

    for (let i = 0; i < result.lines.length; i++) {
      const line = result.lines[i];
      if (line.visualBlock) continue;
      const calcs = Array.isArray(line.calc) ? line.calc : [line.calc];

      const isSectionHeader =
        line.isHeader ||
        (calcs.length <= 2 &&
          /^(SLAB LOADING|SLAB DESIGN|CALCULATIONS|Short [sS]pan|Long [sS]pan|Continuous edge|Maximum Sagging Moment|Deflection Check|Shear Check|Panel \w+|SPAN [A-Z0-9-]+|COLUMN DESIGN|PAD FOOTING DESIGN|STAIR FLIGHT DESIGN|FOUNDATION DESIGN)/i.test(
            calcs[0].trim()
          ) &&
          !calcs[0].includes('=') &&
          !calcs[0].includes('<=') &&
          !calcs[0].startsWith('NOTE:'));

      if (isSectionHeader) {
        const titleText = calcs.map((c) => c.trim()).join(' — ');
        tableRows.push([
          {
            content: titleText,
            colSpan: 3,
            styles: {
              fontStyle: 'bold',
              fillColor: [241, 245, 249],
              textColor: [15, 23, 42],
              fontSize: 8.5,
              halign: 'left',
              cellPadding: { top: 3.5, bottom: 2.5, left: 4, right: 4 },
            },
          },
        ]);
      } else {
        const refText = line.ref ? line.ref.trim() : '';
        const formattedCalc = calcs.map((c) => formatMathForPdf(c)).join('\n');
        const formattedOutput = line.output ? formatMathForPdf(line.output) : '';

        let outColor: [number, number, number] = [15, 23, 42];
        if (line.isCheckPassed === true) {
          outColor = [21, 128, 61]; // Green
        } else if (line.isCheckPassed === false) {
          outColor = [185, 28, 28]; // Red
        }

        tableRows.push([
          {
            content: refText,
            styles: {
              fontStyle: 'bold',
              textColor: [30, 58, 138],
              fontSize: 7.5,
              valign: 'top',
              cellPadding: { top: 2.5, bottom: 2.5, left: 3, right: 2 },
            },
          },
          {
            content: formattedCalc,
            styles: {
              fontStyle: 'normal',
              textColor: [30, 41, 59],
              fontSize: 8,
              valign: 'top',
              cellPadding: { top: 2.5, bottom: 2.5, left: 3, right: 3 },
            },
          },
          {
            content: formattedOutput,
            styles: {
              fontStyle: 'bold',
              textColor: outColor,
              fontSize: 8,
              halign: 'right',
              valign: 'top',
              cellPadding: { top: 2.5, bottom: 2.5, left: 2, right: 3 },
            },
          },
        ]);
      }
    }

    // 2. Generate multi-page calculations via autoTable
    autoTable(pdf, {
      head: [['REFERENCES', 'CALCULATIONS', 'OUTPUT']],
      body: tableRows,
      startY: 44, // Page 1 starts below header box
      margin: { top: 23, bottom: 18, left: margin, right: margin },
      styles: {
        font: 'helvetica',
        lineColor: [226, 232, 240],
        lineWidth: 0.2,
        overflow: 'linebreak',
      },
      headStyles: {
        fillColor: [241, 245, 249],
        textColor: [30, 41, 59],
        fontStyle: 'bold',
        fontSize: 8,
        halign: 'left',
        lineWidth: 0.3,
        lineColor: [100, 116, 139],
      },
      columnStyles: {
        0: { cellWidth: col1Width },
        1: { cellWidth: col2Width },
        2: { cellWidth: col3Width, halign: 'right' },
      },
      didDrawPage: (data) => {
        // Outer Sheet Border on every single page
        pdf.setDrawColor(60, 60, 60);
        pdf.setLineWidth(0.5);
        pdf.rect(margin, margin, usableWidth, bottomMargin - margin);

        if (data.pageNumber === 1) {
          drawPage1HeaderBox(pdf, header, result, margin, usableWidth, rightMargin);
        } else {
          drawRunningHeaderBox(pdf, header, result, margin, usableWidth, rightMargin);
        }
      },
    });

    // 3. Track position after calculation rows
    let currentY = (pdf as any).lastAutoTable?.finalY ? (pdf as any).lastAutoTable.finalY + 4 : 50;

    // Helper for page break detection when embedding tables/diagrams
    const ensureRemainingHeight = (requiredMm: number) => {
      if (currentY + requiredMm > bottomMargin - 16) {
        pdf.addPage();
        // Draw page border and running header
        pdf.setDrawColor(60, 60, 60);
        pdf.setLineWidth(0.5);
        pdf.rect(margin, margin, usableWidth, bottomMargin - margin);
        drawRunningHeaderBox(pdf, header, result, margin, usableWidth, rightMargin);
        currentY = 25;
      }
    };

    // 4. Specialty Sub-Tables
    // Hardy Cross Moment Distribution Tables for all cases (if multi-span continuous beam)
    const envCases: any[] = Array.isArray(result.diagramData?.envelope?.cases)
      ? result.diagramData.envelope.cases
      : [];
    const fallbackTables: Array<{
      title: string;
      jointLabels: string[];
      memberLabels: string[];
      stiffnessK?: number[];
      distributionFactors: number[];
      fixedEndMoments?: number[];
      rows: Array<{ label: string; values: number[] }>;
      finalMoments: number[];
    }> = envCases.length > 0
      ? envCases.map((cCase: any) => {
          const numMembers = Array.isArray(cCase.finalMoments) ? cCase.finalMoments.length : 0;
          const nSpans = Math.floor(numMembers / 2);
          return {
            title: cCase.patternName || 'Load Case',
            jointLabels: Array.from({ length: nSpans + 1 }, (_, i) => String.fromCharCode(65 + i)),
            memberLabels: Array.from({ length: nSpans }, (_, idx) => {
              const L = String.fromCharCode(65 + idx);
              const R = String.fromCharCode(66 + idx);
              return [`${L}${R}`, `${R}${L}`];
            }).flat(),
            stiffnessK: cCase.K_vals,
            distributionFactors: cCase.DF || [],
            fixedEndMoments: cCase.FEM,
            rows: cCase.rows || [],
            finalMoments: cCase.finalMoments || [],
          };
        })
      : result.diagramData?.hardyCross
        ? [{
            title: 'CASE 1: 1.4Gk + 1.6Qk',
            jointLabels: result.diagramData.hardyCross.jointLabels || [],
            memberLabels: result.diagramData.hardyCross.memberLabels || [],
            stiffnessK: result.diagramData.hardyCross.stiffnessK,
            distributionFactors: result.diagramData.hardyCross.distributionFactors || [],
            fixedEndMoments: result.diagramData.hardyCross.fixedEndMoments,
            rows: result.diagramData.hardyCross.rows || [],
            finalMoments: result.diagramData.hardyCross.finalMoments || [],
          }]
        : [];

    if (result.diagramType === 'beam' && fallbackTables.length > 0) {
      fallbackTables.forEach((hardyData) => {
        if (
          !Array.isArray(hardyData.jointLabels) ||
          !Array.isArray(hardyData.finalMoments) ||
          hardyData.finalMoments.length <= 2
        ) {
          return;
        }
        const stepWidth = 18;
        const numMembers = hardyData.distributionFactors.length;
        const memberLabels: string[] =
          Array.isArray(hardyData.memberLabels) && hardyData.memberLabels.length === numMembers
            ? hardyData.memberLabels
            : Array.from({ length: numMembers / 2 }, (_, idx) => {
                const L = String.fromCharCode(65 + idx);
                const R = String.fromCharCode(66 + idx);
                return [`${L}${R}`, `${R}${L}`];
              }).flat();
        const fmtPdfVal = (v: number) => {
          const clean = Math.abs(v) < 0.005 ? 0 : v;
          return clean === 0 ? '0.00' : clean > 0 ? `+${clean.toFixed(2)}` : clean.toFixed(2);
        };

        const chunks = splitHardyCrossByJoints(hardyData.jointLabels, numMembers);
        chunks.forEach((chunk) => {
          ensureRemainingHeight(45);

          const partSuffix =
            chunk.totalParts > 1
              ? ` (PART ${chunk.partIndex} OF ${chunk.totalParts}: ${chunk.jointRangeLabel.toUpperCase()})`
              : '';
          pdf.setFont('helvetica', 'bold');
          pdf.setFontSize(8);
          pdf.setTextColor(30, 41, 59);
          pdf.text(
            `TABLE: HARDY CROSS MOMENT DISTRIBUTION (${hardyData.title}${partSuffix} | PINNED ENDS: 0.75 I/L)`,
            margin + 3,
            currentY
          );
          currentY += 2;

          const jointHeadRow: any[] = [
            { content: 'Joint', styles: { halign: 'left', fontStyle: 'bold' } },
            ...chunk.joints.map((jg) => ({
              content: `Joint ${jg.label}`,
              colSpan: jg.colIndices.length,
              styles: { halign: 'center', fontStyle: 'bold' },
            })),
          ];
          const memberHeadRow: any[] = ['Member', ...chunk.colIndices.map((ci) => memberLabels[ci])];

          const hardyRows: any[] = [];
          // Stiffness K Row
          if (Array.isArray(hardyData.stiffnessK) && hardyData.stiffnessK.length > 0) {
            const kRow: any[] = ['Stiff. K'];
            chunk.colIndices.forEach((ci) => {
              const kVal =
                hardyData.stiffnessK!.length === numMembers
                  ? hardyData.stiffnessK![ci]
                  : (hardyData.stiffnessK![Math.floor(ci / 2)] ?? 0);
              kRow.push(kVal.toFixed(4));
            });
            hardyRows.push(kRow);
          }

          // DF Row
          const dfRow: any[] = ['DF'];
          chunk.colIndices.forEach((ci) => {
            const isExtPinned = ci === 0 || ci === numMembers - 1;
            const df = hardyData.distributionFactors[ci] ?? 0;
            dfRow.push(isExtPinned ? 'Pinned' : df.toFixed(3));
          });
          hardyRows.push(dfRow);

          // FEM Row
          if (Array.isArray(hardyData.fixedEndMoments)) {
            const femRow: any[] = ['FEM'];
            chunk.colIndices.forEach((ci) => femRow.push(fmtPdfVal(hardyData.fixedEndMoments![ci] ?? 0)));
            hardyRows.push(femRow);
          }

          // All convergence iteration rows
          hardyData.rows.forEach((r: any) => {
            const rowVals: any[] = [r.label.substring(0, 10)];
            chunk.colIndices.forEach((ci) => rowVals.push(fmtPdfVal(r.values[ci] ?? 0)));
            hardyRows.push(rowVals);
          });

          // Final moments row
          const finalRow: any[] = ['Final (kNm)'];
          chunk.colIndices.forEach((ci) => finalRow.push(fmtPdfVal(hardyData.finalMoments[ci] ?? 0)));
          hardyRows.push(finalRow);

          autoTable(pdf, {
            head: [jointHeadRow, memberHeadRow],
            body: hardyRows,
            startY: currentY,
            margin: { top: 23, bottom: 18, left: margin, right: margin },
            styles: { fontSize: 6.2, font: 'helvetica', halign: 'center' },
            headStyles: { fillColor: [226, 232, 240], textColor: [15, 23, 42], fontStyle: 'bold' },
            columnStyles: { 0: { halign: 'left', fontStyle: 'bold', cellWidth: stepWidth } },
          });

          currentY = (pdf as any).lastAutoTable.finalY + 4;
        });
      });
    }

    // Column Load Accumulation & Design Summary Table (if column)
    const colTable = result.diagramData?.loadAccumulationTable;
    if (result.diagramType === 'column' && Array.isArray(colTable) && colTable.length > 0) {
      ensureRemainingHeight(35);

      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(8);
      pdf.setTextColor(30, 41, 59);
      pdf.text('MULTI-STOREY COLUMN LOAD ACCUMULATION & DESIGN SUMMARY', margin + 3, currentY);
      currentY += 2;

      const headers = ['Storey Lift', 'Above (kN)', 'Beams+Dir', 'Col SW', 'Design N (kN)', 'Design M', 'Bars (Req/Prov)', 'Status'];
      const colRows = colTable.map((r: any) => [
        r.level,
        `${r.loadFromAbove}`,
        `${r.beamDirectLoad}`,
        `${r.colSelfWeight}`,
        `${r.axialN}`,
        `${r.designMoment}`,
        `${r.rebar}`,
        `${r.status}`,
      ]);

      autoTable(pdf, {
        head: [headers],
        body: colRows,
        startY: currentY,
        margin: { top: 23, bottom: 18, left: margin, right: margin },
        styles: { fontSize: 6.2, font: 'helvetica', halign: 'center' },
        headStyles: { fillColor: [226, 232, 240], textColor: [15, 23, 42], fontStyle: 'bold' },
      });

      currentY = (pdf as any).lastAutoTable.finalY + 4;
    }

    // 5. Embed Vector Detailing Diagrams (SVG) from the active document
    const svgElements =
      typeof document !== 'undefined'
        ? Array.from(document.querySelectorAll<SVGElement>('.calc-sheet-page svg, .print-container svg'))
        : [];
    if (svgElements.length > 0) {
      for (let sIdx = 0; sIdx < svgElements.length; sIdx++) {
        const svgEl = svgElements[sIdx];
        const captured = await captureSvgAsDataUrl(svgEl);
        if (captured) {
          const targetWidth = Math.min(160, usableWidth - 10);
          const aspectRatio = captured.height / (captured.width || 1);
          const targetHeight = Math.min(65, targetWidth * aspectRatio);

          ensureRemainingHeight(targetHeight + 8);

          pdf.setFont('helvetica', 'bold');
          pdf.setFontSize(7.5);
          pdf.setTextColor(71, 85, 105);
          pdf.text(`Vector Engineering Detailing Cross-Section [${sIdx + 1}]:`, margin + 3, currentY + 2);
          currentY += 4;

          try {
            pdf.addImage(captured.dataUrl, 'PNG', margin + 8, currentY, targetWidth, targetHeight, undefined, 'FAST');
            currentY += targetHeight + 5;
          } catch (imgErr) {
            console.warn('Diagram embed warning:', imgErr);
          }
        }
      }
    }

    // 6. Final Summary Verdict Banner
    ensureRemainingHeight(20);
    const verdictPass = result.summaryVerdict?.status === 'PASS';
    pdf.setFillColor(verdictPass ? 240 : 254, verdictPass ? 253 : 242, verdictPass ? 244 : 242);
    pdf.rect(margin + 2, currentY + 2, usableWidth - 4, 13, 'F');
    pdf.setDrawColor(verdictPass ? 34 : 220, verdictPass ? 197 : 38, verdictPass ? 94 : 38);
    pdf.setLineWidth(0.5);
    pdf.rect(margin + 2, currentY + 2, usableWidth - 4, 13, 'D');

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8.5);
    pdf.setTextColor(verdictPass ? 21 : 185, verdictPass ? 128 : 28, verdictPass ? 61 : 28);
    pdf.text(
      `FINAL DESIGN VERDICT: ${result.summaryVerdict?.status || 'PASS'} - ${verdictPass ? 'COMPLIANT WITH BS 8110-1:1997' : 'CHECK FAILED'}`,
      margin + 5,
      currentY + 7
    );

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(7);
    pdf.setTextColor(71, 85, 105);
    pdf.text(
      pdf.splitTextToSize(result.summaryVerdict?.message || '', usableWidth - 14),
      margin + 5,
      currentY + 11.5
    );

    // 7. Two-Pass Page Numbering: Apply "Page X of Y" and footer to every single page
    const totalPages = pdf.getNumberOfPages();
    for (let p = 1; p <= totalPages; p++) {
      pdf.setPage(p);
      pdf.setDrawColor(180, 180, 180);
      pdf.setLineWidth(0.3);
      pdf.line(margin, bottomMargin - 4, rightMargin, bottomMargin - 4);

      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(7);
      pdf.setTextColor(100, 100, 100);
      pdf.text('BS 8110-1:1997 & BS 8110-2:1985 Structural Engineering Compliance Suite', margin + 3, bottomMargin - 1);

      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(7.5);
      pdf.setTextColor(30, 41, 59);
      pdf.text(`Page ${p} of ${totalPages}`, rightMargin - 3, bottomMargin - 1, { align: 'right' });
    }

    // Save PDF
    pdf.save(filename);
    return true;
  } catch (error) {
    console.error('Multi-page autoTable PDF export error, falling back to window.print():', error);
    try {
      window.print();
    } catch {
      // ignore
    }
    return false;
  }
}
