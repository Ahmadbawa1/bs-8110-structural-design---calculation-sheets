/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * High-Precision Vector SVG Diagrams for BS 8110 Calculation Sheets
 */

import React from 'react';

/**
 * Clean Beam Span Schematic (Free-Body Line Diagram showing ONLY Spans & Support Arrows)
 */
export interface BeamSpanSchematicProps {
  spans: { length: number; name?: string }[];
  width?: number;
  height?: number;
}

export const BeamSpanSchematic: React.FC<BeamSpanSchematicProps> = ({
  spans,
  width = 650,
  height = 108,
}) => {
  const padX = 46;
  const graphWidth = width - 2 * padX;
  const beamY = 52;
  const dimY = 26;
  const arrowLen = 24;

  const totalLengthMm = Math.max(
    1,
    spans.reduce((sum, s) => sum + (s.length || 0), 0)
  );

  const supportXs: number[] = [padX];
  let cum = 0;
  spans.forEach((s) => {
    cum += s.length || 0;
    supportXs.push(padX + (cum / totalLengthMm) * graphWidth);
  });

  return (
    <div className="my-2 border border-slate-300 bg-white rounded p-2">
      <div className="flex justify-between items-center text-[9.5px] font-mono text-slate-600 uppercase tracking-wider mb-1 px-1">
        <span className="font-bold text-slate-800">Beam Geometry Schematic (Spans &amp; Supports)</span>
        <span>Total Length: {(totalLengthMm / 1000).toFixed(2)} m ({spans.length} Span{spans.length > 1 ? 's' : ''})</span>
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto overflow-visible select-none">
        {/* Continuous beam centerline */}
        <line
          x1={padX}
          y1={beamY}
          x2={width - padX}
          y2={beamY}
          stroke="#0f172a"
          strokeWidth="3.2"
          strokeLinecap="round"
        />

        {/* Span dimension lines & labels */}
        {spans.map((s, i) => {
          const x1 = supportXs[i];
          const x2 = supportXs[i + 1];
          const wPx = x2 - x1;
          const xMid = (x1 + x2) / 2;
          const lenM = ((s.length || 0) / 1000).toFixed(2);
          const spanCode = `${String.fromCharCode(65 + i)}${String.fromCharCode(66 + i)}`;
          const isTight = wPx < 74;
          const labelText = isTight ? `${lenM}m` : `${spanCode}: ${lenM} m`;
          const pillW = isTight ? Math.min(34, Math.max(24, wPx - 4)) : 68;
          const liftY = isTight && i % 2 === 1 ? -10 : 0;
          return (
            <g key={`dim-span-${i}`}>
              {/* Extension ticks */}
              <line x1={x1} y1={dimY - 4} x2={x1} y2={beamY - 4} stroke="#94a3b8" strokeWidth="0.9" strokeDasharray="2 2" />
              <line x1={x2} y1={dimY - 4} x2={x2} y2={beamY - 4} stroke="#94a3b8" strokeWidth="0.9" strokeDasharray="2 2" />
              {/* Horizontal dimension line */}
              <line x1={x1 + 3} y1={dimY} x2={x2 - 3} y2={dimY} stroke="#475569" strokeWidth="1" />
              {/* Left & right dimension arrowheads */}
              <polygon points={`${x1},${dimY} ${x1 + 4},${dimY - 2} ${x1 + 4},${dimY + 2}`} fill="#475569" />
              <polygon points={`${x2},${dimY} ${x2 - 4},${dimY - 2} ${x2 - 4},${dimY + 2}`} fill="#475569" />
              {/* Span length label */}
              <rect x={xMid - pillW / 2} y={dimY - 14 + liftY} width={pillW} height="11" rx="2" fill="#ffffff" />
              <text
                x={xMid}
                y={dimY - 5.5 + liftY}
                textAnchor="middle"
                fontSize={isTight ? 7.2 : 8.8}
                fontWeight="700"
                fill="#1e293b"
                fontFamily="monospace"
              >
                {labelText}
              </text>
            </g>
          );
        })}

        {/* Support upward arrows & labels */}
        {supportXs.map((x, idx) => {
          const label = String.fromCharCode(65 + idx);
          const tipY = beamY + 2;
          const tailY = tipY + arrowLen;
          return (
            <g key={`supp-arrow-${idx}`}>
              {/* Upward arrow shaft */}
              <line x1={x} y1={tailY} x2={x} y2={tipY + 6} stroke="#0284c7" strokeWidth="2" />
              {/* Upward arrowhead pointing to beam */}
              <polygon
                points={`${x},${tipY} ${x - 4.5},${tipY + 8} ${x + 4.5},${tipY + 8}`}
                fill="#0284c7"
              />
              {/* Support letter label */}
              <text
                x={x}
                y={tailY + 13}
                textAnchor="middle"
                fontSize="10"
                fontWeight="700"
                fill="#0f172a"
                fontFamily="monospace"
              >
                {label}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
};

/**
 * Per-Case BS 8110 Load Pattern Diagram (Textbook Stepped UDL Block Style with Critical * Markers)
 */
export interface BeamLoadCaseSpanInfo {
  length: number;   // mm
  gk: number;       // characteristic dead load Gk (kN/m)
  qk: number;       // characteristic imposed load Qk (kN/m)
  appliedW: number; // factored UDL applied in this load case (kN/m)
  isMax: boolean;   // true = 1.4Gk + 1.6Qk (tall block), false = 1.0Gk (short block)
}

export interface BeamLoadCaseDiagramProps {
  caseNumber: number;
  patternId: string;
  patternName: string;
  spans: BeamLoadCaseSpanInfo[];
  width?: number;
  height?: number;
}

export const BeamLoadCaseDiagram: React.FC<BeamLoadCaseDiagramProps> = ({
  caseNumber,
  patternId,
  patternName,
  spans,
  width = 650,
  height = 132,
}) => {
  const padLeft = 42;
  const padRight = 22;
  const graphWidth = width - padLeft - padRight;
  const baseY = 92;

  const totalLengthMm = Math.max(
    1,
    spans.reduce((sum, s) => sum + (s.length || 0), 0)
  );

  const supportXs: number[] = [padLeft];
  let cum = 0;
  spans.forEach((s) => {
    cum += s.length || 0;
    supportXs.push(padLeft + (cum / totalLengthMm) * graphWidth);
  });

  const maxW = Math.max(
    1,
    ...spans.map((s) => Math.max(s.appliedW, 1.4 * s.gk + 1.6 * s.qk))
  );

  // Determine critical '*' marker x-positions (matches BS 8110 / Mosley & Bungey convention)
  const asteriskXs: number[] = [];
  if (patternId.startsWith('case-supp-')) {
    const suppIdx = parseInt(patternId.replace('case-supp-', ''), 10);
    if (!Number.isNaN(suppIdx) && suppIdx >= 0 && suppIdx < supportXs.length) {
      asteriskXs.push(supportXs[suppIdx]);
    }
  } else {
    for (let i = 0; i < spans.length; i++) {
      asteriskXs.push((supportXs[i] + supportXs[i + 1]) / 2);
    }
  }

  // Precompute block heights so adjacent same-height narrow spans can stagger formula labels cleanly
  const boxHeights = spans.map((s) => {
    const ratio = s.appliedW / maxW;
    if (s.isMax) {
      return Math.max(36, Math.min(46, 30 + ratio * 16));
    }
    return Math.max(22, Math.min(27, 18 + ratio * 12));
  });

  return (
    <div className="my-1.5 border border-slate-300 bg-white rounded p-2">
      <div className="flex justify-between items-center text-[9px] font-mono text-slate-600 uppercase tracking-wider mb-0.5 px-1">
        <span className="font-bold text-slate-800">
          Load Pattern Diagram — {patternName}
        </span>
        <span className="text-[8px] text-slate-500">
          * = Critical design region(s)
        </span>
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto overflow-visible select-none">
        {/* Case number on the left: (1), (2), ... */}
        <text
          x={18}
          y={baseY - 12}
          textAnchor="middle"
          fontSize="10.5"
          fontWeight="700"
          fill="#0f172a"
          fontFamily="monospace"
        >
          ({caseNumber})
        </text>

        {/* Stepped rectangular UDL load blocks */}
        {spans.map((s, i) => {
          const x1 = supportXs[i];
          const x2 = supportXs[i + 1];
          const wPx = x2 - x1;
          const xMid = (x1 + x2) / 2;
          const Lm = (s.length || 0) / 1000;
          const totalLoadKN = s.appliedW * Lm;
          const boxH = boxHeights[i];
          const boxTop = baseY - boxH;

          const isVeryNarrow = wPx < 88;
          const formulaText = isVeryNarrow
            ? `${s.appliedW.toFixed(1)}×${Lm.toFixed(1)}`
            : s.isMax
              ? `(1.4×${s.gk.toFixed(1)} + 1.6×${s.qk.toFixed(1)})×${Lm.toFixed(2)}`
              : `(1.0×${s.gk.toFixed(1)})×${Lm.toFixed(2)}`;

          // Avoid horizontal collisions between adjacent narrow labels of similar height
          const prevClose =
            i > 0 &&
            Math.abs(boxHeights[i - 1] - boxH) < 6 &&
            Math.min(wPx, supportXs[i] - supportXs[i - 1]) < 155;
          const liftFormula = (prevClose || isVeryNarrow) && i % 2 === 1;
          const formulaY = liftFormula ? boxTop - 15 : boxTop - 5;
          const formulaFont = wPx < 65 ? 5.8 : wPx < 105 ? 6.4 : wPx < 140 ? 7.1 : 7.8;
          const singleLineInside = wPx >= 158;

          return (
            <g key={`load-blk-${i}`}>
              {/* Rectangular load block */}
              <rect
                x={x1}
                y={boxTop}
                width={wPx}
                height={boxH}
                fill={s.isMax ? '#f1f5f9' : '#ffffff'}
                stroke="#0f172a"
                strokeWidth="1.2"
              />

              {/* Tiny leader line if formula was staggered up */}
              {liftFormula && (
                <line
                  x1={xMid}
                  y1={formulaY + 2}
                  x2={xMid}
                  y2={boxTop - 1}
                  stroke="#94a3b8"
                  strokeWidth="0.7"
                />
              )}

              {/* Load formula above block */}
              <text
                x={xMid}
                y={formulaY}
                textAnchor="middle"
                fontSize={formulaFont}
                fontWeight="600"
                fill="#1e293b"
                fontFamily="monospace"
              >
                {formulaText}
              </text>

              {/* Total load + UDL inside block */}
              {singleLineInside ? (
                <text
                  x={xMid}
                  y={boxTop + boxH / 2 + 3}
                  textAnchor="middle"
                  fontSize="8.2"
                  fontWeight="700"
                  fill="#0f172a"
                  fontFamily="monospace"
                >
                  = {totalLoadKN.toFixed(1)} kN ({s.appliedW.toFixed(2)} kN/m)
                </text>
              ) : (
                <>
                  <text
                    x={xMid}
                    y={boxTop + boxH / 2 - 1}
                    textAnchor="middle"
                    fontSize={wPx < 60 ? 6.2 : wPx < 95 ? 7.2 : 8}
                    fontWeight="700"
                    fill="#0f172a"
                    fontFamily="monospace"
                  >
                    ={wPx < 60 ? `${totalLoadKN.toFixed(0)}kN` : ` ${totalLoadKN.toFixed(1)} kN`}
                  </text>
                  <text
                    x={xMid}
                    y={boxTop + boxH / 2 + 8}
                    textAnchor="middle"
                    fontSize={wPx < 60 ? 5.6 : wPx < 95 ? 6.2 : 7}
                    fontWeight="500"
                    fill="#475569"
                    fontFamily="monospace"
                  >
                    {wPx < 60 ? `(${s.appliedW.toFixed(1)})` : `(${s.appliedW.toFixed(2)} kN/m)`}
                  </text>
                </>
              )}
            </g>
          );
        })}

        {/* Heavy continuous beam baseline */}
        <line
          x1={padLeft}
          y1={baseY}
          x2={width - padRight}
          y2={baseY}
          stroke="#0f172a"
          strokeWidth="2"
        />

        {/* Subtle support ticks & letter labels */}
        {supportXs.map((x, idx) => (
          <g key={`ld-supp-${idx}`}>
            <line x1={x} y1={baseY} x2={x} y2={baseY + 4} stroke="#334155" strokeWidth="1.2" />
            <text
              x={x}
              y={baseY + 13}
              textAnchor="middle"
              fontSize="8"
              fontWeight="700"
              fill="#64748b"
              fontFamily="monospace"
            >
              {String.fromCharCode(65 + idx)}
            </text>
          </g>
        ))}

        {/* Critical region '*' markers below beam */}
        {asteriskXs.map((x, idx) => (
          <text
            key={`ast-${idx}`}
            x={x}
            y={baseY + 30}
            textAnchor="middle"
            fontSize="16"
            fontWeight="700"
            fill="#0f172a"
            fontFamily="monospace"
          >
            *
          </text>
        ))}
      </svg>
    </div>
  );
};

export interface BeamCaseDiagramInput {
  patternName: string;
  spanLoads: number[];
  supportMoments: number[];
  spanShears: { leftShear: number; rightShear: number }[];
  reactions: number[];
  spanSaggingMoments: number[];
  spanMidMoments: number[];
  zeroShearPositions: number[];
}

/**
 * Exact Per-Case Bending Moment Diagram (Parabolic M(x) = VL*x - 0.5*w*x² - ML)
 */
export const ExactCaseBMDDiagram: React.FC<{
  spans: { length: number }[];
  caseData: BeamCaseDiagramInput;
  title?: string;
  width?: number;
  height?: number;
}> = ({ spans, caseData, title, width = 650, height = 135 }) => {
  const padX = 44;
  const padY = 24;
  const graphWidth = width - 2 * padX;
  const graphHeight = height - 2 * padY;
  const baselineY = padY + graphHeight * 0.52;
  const totalLengthM = Math.max(0.01, spans.reduce((s, sp) => s + sp.length / 1000, 0));

  const supportXs: number[] = [padX];
  let cum = 0;
  spans.forEach((s) => {
    cum += s.length / 1000;
    supportXs.push(padX + (cum / totalLengthM) * graphWidth);
  });

  const SAMPLES = 24;
  const allM: number[] = [...caseData.supportMoments.map((m) => -m)];
  const spanPts: { px: number; mVal: number }[][] = [];

  spans.forEach((s, i) => {
    const L = s.length / 1000;
    const w = caseData.spanLoads[i] || 0;
    const vL = caseData.spanShears[i]?.leftShear || 0;
    const mL = caseData.supportMoments[i] || 0;
    const x1 = supportXs[i];
    const x2 = supportXs[i + 1];
    const pts: { px: number; mVal: number }[] = [];
    for (let k = 0; k <= SAMPLES; k++) {
      const xLoc = (k / SAMPLES) * L;
      const mVal = vL * xLoc - 0.5 * w * xLoc * xLoc - mL; // + sagging, - hogging
      allM.push(mVal);
      pts.push({ px: x1 + (k / SAMPLES) * (x2 - x1), mVal });
    }
    spanPts.push(pts);
  });

  const maxAbsM = Math.max(...allM.map(Math.abs), 10);
  const scaleY = (graphHeight * 0.42) / maxAbsM;

  let pathD = '';
  spanPts.forEach((pts, i) => {
    pts.forEach((pt, k) => {
      if (i > 0 && k === 0) return;
      const py = baselineY + pt.mVal * scaleY; // + sagging downward, - hogging upward
      pathD += pathD === '' ? `M ${pt.px.toFixed(1)} ${py.toFixed(1)}` : ` L ${pt.px.toFixed(1)} ${py.toFixed(1)}`;
    });
  });

  return (
    <div className="my-1 border border-slate-200 bg-white rounded p-1.5">
      <div className="flex justify-between items-center text-[9px] font-mono text-slate-600 uppercase px-1 mb-0.5">
        <span className="font-bold text-slate-800">{title || `BMD — ${caseData.patternName}`}</span>
        <span>Hogging (−) Top | Sagging (+) Bottom • kNm</span>
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto overflow-visible select-none">
        <line x1={padX} y1={baselineY} x2={width - padX} y2={baselineY} stroke="#94a3b8" strokeWidth="1" strokeDasharray="3 3" />
        {supportXs.map((x, idx) => (
          <g key={`cbmd-s-${idx}`}>
            <line x1={x} y1={padY - 6} x2={x} y2={height - padY + 6} stroke="#e2e8f0" strokeWidth="0.9" />
            <text x={x} y={height - 4} textAnchor="middle" fontSize="8" fontWeight="700" fill="#64748b" fontFamily="monospace">
              {String.fromCharCode(65 + idx)}
            </text>
          </g>
        ))}
        <path d={`${pathD} L ${width - padX} ${baselineY} L ${padX} ${baselineY} Z`} fill="#2563eb" fillOpacity="0.09" />
        <path d={pathD} fill="none" stroke="#2563eb" strokeWidth="1.8" strokeLinejoin="round" />

        {/* Support hogging moment labels */}
        {caseData.supportMoments.map((m, idx) => {
          if (Math.abs(m) < 0.1) return null;
          const dense = spans.length >= 6;
          const x = supportXs[idx];
          const py = baselineY - m * scaleY;
          return (
            <g key={`cbmd-h-${idx}`}>
              <circle cx={x} cy={py} r={dense ? 2.1 : 2.6} fill="#dc2626" stroke="#fff" strokeWidth="1" />
              <text x={x} y={m > 0 ? py - 5 : py + 10} textAnchor="middle" fontSize={dense ? 6.4 : 8} fontWeight="700" fill="#b91c1c" fontFamily="monospace">
                {m.toFixed(dense ? 0 : 1)}
              </text>
            </g>
          );
        })}

        {/* Span sagging peak labels */}
        {spans.map((s, i) => {
          const L = s.length / 1000;
          const mSag = caseData.spanSaggingMoments[i] || 0;
          if (mSag <= 0.1) return null;
          const dense = spans.length >= 6;
          const x0 = Math.min(Math.max(caseData.zeroShearPositions[i] ?? L / 2, 0), L);
          const px = supportXs[i] + (x0 / L) * (supportXs[i + 1] - supportXs[i]);
          const py = baselineY + mSag * scaleY;
          return (
            <g key={`cbmd-sag-${i}`}>
              <circle cx={px} cy={py} r={dense ? 2.1 : 2.6} fill="#2563eb" stroke="#fff" strokeWidth="1" />
              <text x={px} y={py + 9} textAnchor="middle" fontSize={dense ? 6.4 : 8} fontWeight="700" fill="#1d4ed8" fontFamily="monospace">
                +{mSag.toFixed(dense ? 0 : 1)}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
};

/**
 * Exact Per-Case Shear Force Diagram (Linear V(x) = VL - w*x + Support Reactions)
 */
export const ExactCaseSFDDiagram: React.FC<{
  spans: { length: number }[];
  caseData: BeamCaseDiagramInput;
  title?: string;
  width?: number;
  height?: number;
}> = ({ spans, caseData, title, width = 650, height = 128 }) => {
  const padX = 44;
  const padY = 22;
  const graphWidth = width - 2 * padX;
  const graphHeight = height - 2 * padY;
  const baselineY = padY + graphHeight * 0.48;
  const totalLengthM = Math.max(0.01, spans.reduce((s, sp) => s + sp.length / 1000, 0));

  const supportXs: number[] = [padX];
  let cum = 0;
  spans.forEach((s) => {
    cum += s.length / 1000;
    supportXs.push(padX + (cum / totalLengthM) * graphWidth);
  });

  const maxV = Math.max(
    ...caseData.spanShears.flatMap((sh) => [Math.abs(sh.leftShear), Math.abs(sh.rightShear)]),
    10
  );
  const scaleY = (graphHeight * 0.40) / maxV;

  let pathD = '';
  spans.forEach((_, i) => {
    const x1 = supportXs[i];
    const x2 = supportXs[i + 1];
    const vL = caseData.spanShears[i]?.leftShear || 0;
    const vR = -(caseData.spanShears[i]?.rightShear || 0); // V(L) = -rightReaction
    const yL = baselineY - vL * scaleY;
    const yR = baselineY - vR * scaleY;
    pathD += (i === 0 ? `M ${x1.toFixed(1)} ${baselineY.toFixed(1)}` : ` L ${x1.toFixed(1)} ${baselineY.toFixed(1)}`) +
      ` L ${x1.toFixed(1)} ${yL.toFixed(1)} L ${x2.toFixed(1)} ${yR.toFixed(1)} L ${x2.toFixed(1)} ${baselineY.toFixed(1)}`;
  });

  return (
    <div className="my-1 border border-slate-200 bg-white rounded p-1.5">
      <div className="flex justify-between items-center text-[9px] font-mono text-slate-600 uppercase px-1 mb-0.5">
        <span className="font-bold text-slate-800">{title || `SFD — ${caseData.patternName}`}</span>
        <span>Units: kN (Reactions shown at supports)</span>
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto overflow-visible select-none">
        <line x1={padX} y1={baselineY} x2={width - padX} y2={baselineY} stroke="#94a3b8" strokeWidth="1" strokeDasharray="3 3" />
        {supportXs.map((x, idx) => {
          const dense = spans.length >= 6;
          const rY = dense ? (idx % 2 === 0 ? height - 10 : height - 2) : height - 3;
          return (
            <g key={`csfd-s-${idx}`}>
              <line x1={x} y1={padY - 5} x2={x} y2={height - (dense ? 19 : 16)} stroke="#e2e8f0" strokeWidth="0.9" />
              <text x={x} y={rY} textAnchor="middle" fontSize={dense ? 6.4 : 7.5} fontWeight="700" fill="#0f172a" fontFamily="monospace">
                R{String.fromCharCode(65 + idx)}={(caseData.reactions[idx] || 0).toFixed(dense ? 0 : 1)}
              </text>
            </g>
          );
        })}
        <path d={pathD} fill="#059669" fillOpacity="0.10" stroke="#059669" strokeWidth="1.6" strokeLinejoin="miter" />
        {spans.map((_, i) => {
          const x1 = supportXs[i];
          const x2 = supportXs[i + 1];
          const dense = spans.length >= 6;
          const vL = caseData.spanShears[i]?.leftShear || 0;
          const vR = -(caseData.spanShears[i]?.rightShear || 0);
          const yL = baselineY - vL * scaleY;
          const yR = baselineY - vR * scaleY;
          return (
            <g key={`csfd-lbl-${i}`}>
              <text x={x1 + 2} y={yL <= baselineY ? yL - 3 : yL + 8} fontSize={dense ? 6.2 : 7.8} fontWeight="700" fill="#047857" fontFamily="monospace">
                {vL >= 0 ? `+${vL.toFixed(dense ? 0 : 1)}` : vL.toFixed(dense ? 0 : 1)}
              </text>
              <text x={x2 - 2} y={yR >= baselineY ? yR + 8 : yR - 3} textAnchor="end" fontSize={dense ? 6.2 : 7.8} fontWeight="700" fill="#047857" fontFamily="monospace">
                {vR > 0 ? `+${vR.toFixed(dense ? 0 : 1)}` : vR.toFixed(dense ? 0 : 1)}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
};

/**
 * Combined Governing Critical Envelope BMD across all load pattern cases
 */
export const EnvelopeBMDDiagram: React.FC<{
  spans: { length: number }[];
  cases: BeamCaseDiagramInput[];
  maxSupportHoggingMoments: number[];
  maxSpanSaggingMoments: number[];
  width?: number;
  height?: number;
}> = ({ spans, cases, maxSupportHoggingMoments, maxSpanSaggingMoments, width = 650, height = 165 }) => {
  const padX = 44;
  const padY = 26;
  const graphWidth = width - 2 * padX;
  const graphHeight = height - 2 * padY;
  const baselineY = padY + graphHeight * 0.52;
  const totalLengthM = Math.max(0.01, spans.reduce((s, sp) => s + sp.length / 1000, 0));

  const supportXs: number[] = [padX];
  let cum = 0;
  spans.forEach((s) => {
    cum += s.length / 1000;
    supportXs.push(padX + (cum / totalLengthM) * graphWidth);
  });

  const SAMPLES = 24;
  const topPts: { px: number; val: number }[] = []; // min M(x) = hogging bound
  const botPts: { px: number; val: number }[] = []; // max M(x) = sagging bound

  spans.forEach((s, i) => {
    const L = s.length / 1000;
    const x1 = supportXs[i];
    const x2 = supportXs[i + 1];
    for (let k = 0; k <= SAMPLES; k++) {
      if (i > 0 && k === 0) continue;
      const xLoc = (k / SAMPLES) * L;
      const px = x1 + (k / SAMPLES) * (x2 - x1);
      let minM = Infinity;
      let maxM = -Infinity;
      for (const c of cases) {
        const w = c.spanLoads[i] || 0;
        const vL = c.spanShears[i]?.leftShear || 0;
        const mL = c.supportMoments[i] || 0;
        const mVal = vL * xLoc - 0.5 * w * xLoc * xLoc - mL;
        if (mVal < minM) minM = mVal;
        if (mVal > maxM) maxM = mVal;
      }
      topPts.push({ px, val: Number.isFinite(minM) ? minM : 0 });
      botPts.push({ px, val: Number.isFinite(maxM) ? maxM : 0 });
    }
  });

  const maxAbsM = Math.max(
    ...topPts.map((p) => Math.abs(p.val)),
    ...botPts.map((p) => Math.abs(p.val)),
    ...maxSupportHoggingMoments.map(Math.abs),
    ...maxSpanSaggingMoments.map(Math.abs),
    10
  );
  const scaleY = (graphHeight * 0.42) / maxAbsM;

  const topPath = topPts.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.px.toFixed(1)} ${(baselineY + p.val * scaleY).toFixed(1)}`).join(' ');
  const botPath = botPts.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.px.toFixed(1)} ${(baselineY + p.val * scaleY).toFixed(1)}`).join(' ');
  const fillPath = `${botPath} ${[...topPts].reverse().map((p) => `L ${p.px.toFixed(1)} ${(baselineY + p.val * scaleY).toFixed(1)}`).join(' ')} Z`;

  return (
    <div className="my-1.5 border border-slate-300 bg-white rounded p-2">
      <div className="flex justify-between items-center text-[9.5px] font-mono text-slate-600 uppercase px-1 mb-1">
        <span className="font-bold text-slate-900">Governing Bending Moment Envelope (All {cases.length} Load Cases)</span>
        <span>Hogging (−) Red | Sagging (+) Blue • kNm</span>
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto overflow-visible select-none">
        <line x1={padX} y1={baselineY} x2={width - padX} y2={baselineY} stroke="#94a3b8" strokeWidth="1" strokeDasharray="3 3" />
        {supportXs.map((x, idx) => (
          <g key={`ebmd-s-${idx}`}>
            <line x1={x} y1={padY - 6} x2={x} y2={height - padY + 6} stroke="#cbd5e1" strokeWidth="1" />
            <text x={x} y={height - 4} textAnchor="middle" fontSize="8.5" fontWeight="700" fill="#475569" fontFamily="monospace">
              {String.fromCharCode(65 + idx)}
            </text>
          </g>
        ))}
        <path d={fillPath} fill="#3b82f6" fillOpacity="0.10" />
        <path d={topPath} fill="none" stroke="#dc2626" strokeWidth="1.9" strokeLinejoin="round" />
        <path d={botPath} fill="none" stroke="#2563eb" strokeWidth="1.9" strokeLinejoin="round" />

        {maxSupportHoggingMoments.map((m, idx) => {
          if (m <= 0.1) return null;
          const dense = spans.length >= 6;
          const x = supportXs[idx];
          const py = baselineY - m * scaleY;
          return (
            <g key={`ebmd-h-${idx}`}>
              <circle cx={x} cy={py} r={dense ? 2.2 : 3} fill="#dc2626" stroke="#fff" strokeWidth="1" />
              <text x={x} y={py - 5} textAnchor="middle" fontSize={dense ? 6.5 : 8.5} fontWeight="700" fill="#b91c1c" fontFamily="monospace">
                −{m.toFixed(dense ? 0 : 1)}
              </text>
            </g>
          );
        })}

        {spans.map((s, i) => {
          const L = s.length / 1000;
          const govSag = maxSpanSaggingMoments[i] || 0;
          if (govSag <= 0.1) return null;
          const dense = spans.length >= 6;
          let bestX0 = L / 2;
          let bestVal = -Infinity;
          for (const c of cases) {
            if ((c.spanSaggingMoments[i] || 0) > bestVal) {
              bestVal = c.spanSaggingMoments[i] || 0;
              bestX0 = Math.min(Math.max(c.zeroShearPositions[i] ?? L / 2, 0), L);
            }
          }
          const px = supportXs[i] + (bestX0 / L) * (supportXs[i + 1] - supportXs[i]);
          const py = baselineY + govSag * scaleY;
          return (
            <g key={`ebmd-sag-${i}`}>
              <circle cx={px} cy={py} r={dense ? 2.2 : 3} fill="#2563eb" stroke="#fff" strokeWidth="1" />
              <text x={px} y={py + 10} textAnchor="middle" fontSize={dense ? 6.5 : 8.5} fontWeight="700" fill="#1d4ed8" fontFamily="monospace">
                +{govSag.toFixed(dense ? 0 : 1)}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
};

/**
 * Combined Governing Critical Envelope SFD across all load pattern cases
 */
export const EnvelopeSFDDiagram: React.FC<{
  spans: { length: number }[];
  cases: BeamCaseDiagramInput[];
  maxSpanShearLeft: number[];
  maxSpanShearRight: number[];
  maxSupportReactions: number[];
  width?: number;
  height?: number;
}> = ({ spans, cases, maxSpanShearLeft, maxSpanShearRight, maxSupportReactions, width = 650, height = 150 }) => {
  const padX = 44;
  const padY = 24;
  const graphWidth = width - 2 * padX;
  const graphHeight = height - 2 * padY;
  const baselineY = padY + graphHeight * 0.48;
  const totalLengthM = Math.max(0.01, spans.reduce((s, sp) => s + sp.length / 1000, 0));

  const supportXs: number[] = [padX];
  let cum = 0;
  spans.forEach((s) => {
    cum += s.length / 1000;
    supportXs.push(padX + (cum / totalLengthM) * graphWidth);
  });

  const SAMPLES = 12;
  const spanPolys: { fill: string; top: string; bot: string }[] = [];
  let maxAbsV = Math.max(...maxSpanShearLeft, ...maxSpanShearRight, 10);

  const spanSamples = spans.map((s, i) => {
    const L = s.length / 1000;
    const x1 = supportXs[i];
    const x2 = supportXs[i + 1];
    const pts: { px: number; vMax: number; vMin: number }[] = [];
    for (let k = 0; k <= SAMPLES; k++) {
      const xLoc = (k / SAMPLES) * L;
      const px = x1 + (k / SAMPLES) * (x2 - x1);
      let vMax = -Infinity;
      let vMin = Infinity;
      for (const c of cases) {
        const w = c.spanLoads[i] || 0;
        const vL = c.spanShears[i]?.leftShear || 0;
        const vVal = vL - w * xLoc;
        if (vVal > vMax) vMax = vVal;
        if (vVal < vMin) vMin = vVal;
      }
      maxAbsV = Math.max(maxAbsV, Math.abs(vMax), Math.abs(vMin));
      pts.push({ px, vMax: Number.isFinite(vMax) ? vMax : 0, vMin: Number.isFinite(vMin) ? vMin : 0 });
    }
    return pts;
  });

  const scaleY = (graphHeight * 0.40) / maxAbsV;
  spanSamples.forEach((pts) => {
    const top = pts.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.px.toFixed(1)} ${(baselineY - p.vMax * scaleY).toFixed(1)}`).join(' ');
    const bot = pts.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.px.toFixed(1)} ${(baselineY - p.vMin * scaleY).toFixed(1)}`).join(' ');
    const fill = `${top} ${[...pts].reverse().map((p) => `L ${p.px.toFixed(1)} ${(baselineY - p.vMin * scaleY).toFixed(1)}`).join(' ')} Z`;
    spanPolys.push({ fill, top, bot });
  });

  return (
    <div className="my-1.5 border border-slate-300 bg-white rounded p-2">
      <div className="flex justify-between items-center text-[9.5px] font-mono text-slate-600 uppercase px-1 mb-1">
        <span className="font-bold text-slate-900">Governing Shear Force Envelope (All {cases.length} Load Cases)</span>
        <span>Units: kN (Max Envelope Reactions at Supports)</span>
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto overflow-visible select-none">
        <line x1={padX} y1={baselineY} x2={width - padX} y2={baselineY} stroke="#94a3b8" strokeWidth="1" strokeDasharray="3 3" />
        {supportXs.map((x, idx) => {
          const dense = spans.length >= 6;
          const rY = dense ? (idx % 2 === 0 ? height - 10 : height - 2) : height - 3;
          return (
            <g key={`esfd-s-${idx}`}>
              <line x1={x} y1={padY - 5} x2={x} y2={height - (dense ? 19 : 16)} stroke="#cbd5e1" strokeWidth="1" />
              <text x={x} y={rY} textAnchor="middle" fontSize={dense ? 6.5 : 8} fontWeight="700" fill="#0f172a" fontFamily="monospace">
                R{String.fromCharCode(65 + idx)}={(maxSupportReactions[idx] || 0).toFixed(dense ? 0 : 1)}
              </text>
            </g>
          );
        })}
        {spanPolys.map((poly, idx) => (
          <g key={`esfd-p-${idx}`}>
            <path d={poly.fill} fill="#059669" fillOpacity="0.14" />
            <path d={poly.top} fill="none" stroke="#059669" strokeWidth="1.7" />
            <path d={poly.bot} fill="none" stroke="#047857" strokeWidth="1.7" />
          </g>
        ))}
        {spans.map((_, i) => {
          const x1 = supportXs[i];
          const x2 = supportXs[i + 1];
          const dense = spans.length >= 6;
          const vL = maxSpanShearLeft[i] || 0;
          const vR = maxSpanShearRight[i] || 0;
          const yL = baselineY - vL * scaleY;
          const yR = baselineY + vR * scaleY;
          return (
            <g key={`esfd-lbl-${i}`}>
              <text x={x1 + 2} y={yL - 3} fontSize={dense ? 6.2 : 8} fontWeight="700" fill="#047857" fontFamily="monospace">
                +{vL.toFixed(dense ? 0 : 1)}
              </text>
              <text x={x2 - 2} y={yR + 9} textAnchor="end" fontSize={dense ? 6.2 : 8} fontWeight="700" fill="#047857" fontFamily="monospace">
                −{vR.toFixed(dense ? 0 : 1)}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
};

interface BMDDiagramProps {
  spans: { length: number }[];
  moments: {
    mHogLeft: number;
    mHogRight: number;
    mSag: number;
  }[];
  width?: number;
  height?: number;
}

export const BMDDiagram: React.FC<BMDDiagramProps> = ({
  spans,
  moments,
  width = 650,
  height = 160,
}) => {
  const padX = 40;
  const padY = 30;
  const graphWidth = width - 2 * padX;
  const graphHeight = height - 2 * padY;
  const baselineY = padY + graphHeight / 2;

  const totalLength = spans.reduce((sum, s) => sum + s.length, 0);
  const maxM = Math.max(
    ...moments.flatMap((m) => [Math.abs(m.mHogLeft), Math.abs(m.mHogRight), Math.abs(m.mSag)]),
    10
  );
  const scaleY = (graphHeight * 0.42) / maxM;

  // Build SVG path
  let currentX = padX;
  let pathD = `M ${currentX} ${baselineY}`;
  const points: { x: number; y: number; val: number; type: 'hog' | 'sag' }[] = [];

  spans.forEach((span, i) => {
    const spanWidth = (span.length / totalLength) * graphWidth;
    const m = moments[i] || { mHogLeft: 0, mHogRight: 0, mSag: 0 };

    const xLeft = currentX;
    const xRight = currentX + spanWidth;
    const xMid = currentX + spanWidth / 2;

    // Hogging is drawn UPWARDS (-y), Sagging is drawn DOWNWARDS (+y)
    const yLeft = baselineY - m.mHogLeft * scaleY;
    const yRight = baselineY - m.mHogRight * scaleY;
    const yMid = baselineY + m.mSag * scaleY;

    // Cubic bezier or quadratic curve through midspan
    pathD += ` C ${xLeft + spanWidth * 0.25} ${yLeft + (yMid - yLeft) * 0.9}, ${xRight - spanWidth * 0.25} ${yRight + (yMid - yRight) * 0.9}, ${xRight} ${yRight}`;

    points.push({ x: xLeft, y: yLeft, val: m.mHogLeft, type: 'hog' });
    points.push({ x: xMid, y: yMid, val: m.mSag, type: 'sag' });
    if (i === spans.length - 1) {
      points.push({ x: xRight, y: yRight, val: m.mHogRight, type: 'hog' });
    }

    currentX = xRight;
  });

  return (
    <div className="my-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 rounded p-2">
      <div className="flex justify-between items-center text-[10px] font-mono text-slate-500 uppercase tracking-wider mb-1 px-1">
        <span>Bending Moment Diagram (BMD)</span>
        <span>Units: kNm</span>
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto overflow-visible select-none">
        {/* Zero baseline */}
        <line x1={padX} y1={baselineY} x2={width - padX} y2={baselineY} stroke="#94a3b8" strokeWidth="1" strokeDasharray="3 3" />

        {/* Support vertical tick lines */}
        {spans.map((span, idx) => {
          const x = padX + (spans.slice(0, idx).reduce((s, c) => s + c.length, 0) / totalLength) * graphWidth;
          return (
            <g key={`supp-${idx}`}>
              <line x1={x} y1={padY - 8} x2={x} y2={height - padY + 8} stroke="#cbd5e1" strokeWidth="1" />
              <polygon points={`${x - 5},${baselineY + 12} ${x + 5},${baselineY + 12} ${x},${baselineY + 4}`} fill="#64748b" />
              <text x={x} y={baselineY + 22} textAnchor="middle" fontSize="9" fill="#64748b" fontFamily="monospace">
                {String.fromCharCode(65 + idx)}
              </text>
            </g>
          );
        })}
        {/* Last support */}
        <g>
          <line x1={width - padX} y1={padY - 8} x2={width - padX} y2={height - padY + 8} stroke="#cbd5e1" strokeWidth="1" />
          <polygon points={`${width - padX - 5},${baselineY + 12} ${width - padX + 5},${baselineY + 12} ${width - padX},${baselineY + 4}`} fill="#64748b" />
          <text x={width - padX} y={baselineY + 22} textAnchor="middle" fontSize="9" fill="#64748b" fontFamily="monospace">
            {String.fromCharCode(65 + spans.length)}
          </text>
        </g>

        {/* Shaded area between curve and baseline */}
        <path d={`${pathD} L ${width - padX} ${baselineY} L ${padX} ${baselineY} Z`} fill="#0284c7" fillOpacity="0.08" />

        {/* Curve stroke */}
        <path d={pathD} fill="none" stroke="#0284c7" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />

        {/* Labeled peak points */}
        {points.map((pt, idx) => {
          if (pt.val === 0 && pt.type === 'hog') return null;
          const isUp = pt.type === 'hog';
          return (
            <g key={`pt-${idx}`}>
              <circle cx={pt.x} cy={pt.y} r="3" fill="#0284c7" stroke="#ffffff" strokeWidth="1.5" />
              <text
                x={pt.x}
                y={isUp ? pt.y - 7 : pt.y + 13}
                textAnchor="middle"
                fontSize="9"
                fontWeight="600"
                fill={isUp ? '#dc2626' : '#0284c7'}
                fontFamily="monospace"
              >
                {pt.val.toFixed(1)}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
};

interface SFDDiagramProps {
  spans: { length: number }[];
  reactions: number[]; // R at each joint
  spanShears: { leftShear: number; rightShear: number }[];
  width?: number;
  height?: number;
}

export const SFDDiagram: React.FC<SFDDiagramProps> = ({
  spans,
  spanShears,
  width = 650,
  height = 140,
}) => {
  const padX = 40;
  const padY = 25;
  const graphWidth = width - 2 * padX;
  const graphHeight = height - 2 * padY;
  const baselineY = padY + graphHeight / 2;

  const totalLength = spans.reduce((sum, s) => sum + s.length, 0);
  const maxV = Math.max(
    ...spanShears.flatMap((s) => [Math.abs(s.leftShear), Math.abs(s.rightShear)]),
    10
  );
  const scaleY = (graphHeight * 0.42) / maxV;

  let currentX = padX;
  let sfdPath = '';

  spanShears.forEach((sh, i) => {
    const spanWidth = (spans[i].length / totalLength) * graphWidth;
    const x1 = currentX;
    const x2 = currentX + spanWidth;

    const yLeft = baselineY - sh.leftShear * scaleY;
    const yRight = baselineY - sh.rightShear * scaleY;

    if (i === 0) {
      sfdPath += `M ${x1} ${baselineY} L ${x1} ${yLeft} L ${x2} ${yRight} L ${x2} ${baselineY}`;
    } else {
      sfdPath += ` L ${x1} ${yLeft} L ${x2} ${yRight} L ${x2} ${baselineY}`;
    }

    currentX = x2;
  });

  return (
    <div className="my-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 rounded p-2">
      <div className="flex justify-between items-center text-[10px] font-mono text-slate-500 uppercase tracking-wider mb-1 px-1">
        <span>Shear Force Diagram (SFD)</span>
        <span>Units: kN</span>
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto overflow-visible select-none">
        <line x1={padX} y1={baselineY} x2={width - padX} y2={baselineY} stroke="#94a3b8" strokeWidth="1" strokeDasharray="3 3" />

        {/* Stepped fill & outline */}
        <path d={sfdPath} fill="#059669" fillOpacity="0.08" stroke="#059669" strokeWidth="1.8" strokeLinejoin="miter" />

        {/* Peak shear labels */}
        {(() => {
          let cx = padX;
          return spanShears.map((sh, idx) => {
            const sw = (spans[idx].length / totalLength) * graphWidth;
            const x1 = cx;
            const x2 = cx + sw;
            const y1 = baselineY - sh.leftShear * scaleY;
            const y2 = baselineY - sh.rightShear * scaleY;
            cx = x2;

            return (
              <g key={`sh-${idx}`}>
                <text x={x1 + 4} y={y1 < baselineY ? y1 - 4 : y1 + 10} fontSize="9" fontWeight="600" fill="#059669" fontFamily="monospace">
                  +{sh.leftShear.toFixed(1)}
                </text>
                <text x={x2 - 4} y={y2 > baselineY ? y2 + 10 : y2 - 4} textAnchor="end" fontSize="9" fontWeight="600" fill="#059669" fontFamily="monospace">
                  {sh.rightShear.toFixed(1)}
                </text>
              </g>
            );
          });
        })()}
      </svg>
    </div>
  );
};

interface SectionDiagramProps {
  b: number; // mm
  h: number; // mm
  cover: number; // mm
  topBars: { count: number; diameter: number };
  bottomBars: { count: number; diameter: number };
  linkDiameter: number;
  linkSpacing: number;
  linkGrade?: string;
  width?: number;
  height?: number;
}

export const SectionDiagram: React.FC<SectionDiagramProps> = ({
  b,
  h,
  cover,
  topBars,
  bottomBars,
  linkDiameter,
  linkSpacing,
  linkGrade = 'R',
  width = 240,
  height = 240,
}) => {
  const pad = 36;
  const availW = width - 2 * pad;
  const availH = height - 2 * pad;

  const scale = Math.min(availW / b, availH / h);
  const dw = b * scale;
  const dh = h * scale;
  const ox = (width - dw) / 2;
  const oy = (height - dh) / 2;

  const linkPad = cover * scale;
  const linkW = dw - 2 * linkPad;
  const linkH = dh - 2 * linkPad;

  // Rebar positions
  const topRebarY = oy + linkPad + (linkDiameter * scale) + (topBars.diameter * scale) / 2;
  const botRebarY = oy + dh - linkPad - (linkDiameter * scale) - (bottomBars.diameter * scale) / 2;

  const getBarPositions = (count: number, startX: number, spanW: number) => {
    if (count <= 1) return [startX + spanW / 2];
    const step = spanW / (count - 1);
    return Array.from({ length: count }, (_, i) => startX + i * step);
  };

  const rebarSpanW = linkW - (linkDiameter * scale * 2) - 8;
  const rebarStartX = ox + linkPad + (linkDiameter * scale) + 4;

  const topXPositions = getBarPositions(topBars.count, rebarStartX, rebarSpanW);
  const botXPositions = getBarPositions(bottomBars.count, rebarStartX, rebarSpanW);

  return (
    <div className="border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 rounded p-2 flex flex-col items-center">
      <div className="text-[10px] font-mono text-slate-500 uppercase tracking-wider mb-1 w-full text-left">
        Reinforced Section ({b} x {h} mm)
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full max-w-[240px] h-auto overflow-visible select-none">
        {/* Concrete hatch & rectangle */}
        <rect x={ox} y={oy} width={dw} height={dh} fill="#f1f5f9" stroke="#334155" strokeWidth="1.5" />

        {/* Shear Link (stirrup) */}
        <rect
          x={ox + linkPad}
          y={oy + linkPad}
          width={linkW}
          height={linkH}
          rx={6}
          fill="none"
          stroke="#0284c7"
          strokeWidth="1.5"
          strokeDasharray="none"
        />

        {/* Top Reinforcement Bars */}
        {topXPositions.map((bx, i) => (
          <circle
            key={`top-${i}`}
            cx={bx}
            cy={topRebarY}
            r={Math.max(2.5, (topBars.diameter * scale) / 2)}
            fill="#1e293b"
            stroke="#0f172a"
            strokeWidth="1"
          />
        ))}

        {/* Bottom Reinforcement Bars */}
        {botXPositions.map((bx, i) => (
          <circle
            key={`bot-${i}`}
            cx={bx}
            cy={botRebarY}
            r={Math.max(2.5, (bottomBars.diameter * scale) / 2)}
            fill="#1e293b"
            stroke="#0f172a"
            strokeWidth="1"
          />
        ))}

        {/* Dimension Line - Width b */}
        <line x1={ox} y1={oy - 12} x2={ox + dw} y2={oy - 12} stroke="#64748b" strokeWidth="1" />
        <line x1={ox} y1={oy - 16} x2={ox} y2={oy - 8} stroke="#64748b" strokeWidth="1" />
        <line x1={ox + dw} y1={oy - 16} x2={ox + dw} y2={oy - 8} stroke="#64748b" strokeWidth="1" />
        <text x={ox + dw / 2} y={oy - 16} textAnchor="middle" fontSize="9" fill="#475569" fontFamily="monospace">
          b = {b} mm
        </text>

        {/* Dimension Line - Depth h */}
        <line x1={ox + dw + 14} y1={oy} x2={ox + dw + 14} y2={oy + dh} stroke="#64748b" strokeWidth="1" />
        <line x1={ox + dw + 10} y1={oy} x2={ox + dw + 18} y2={oy} stroke="#64748b" strokeWidth="1" />
        <line x1={ox + dw + 10} y1={oy + dh} x2={ox + dw + 18} y2={oy + dh} stroke="#64748b" strokeWidth="1" />
        <text
          x={ox + dw + 22}
          y={oy + dh / 2}
          textAnchor="middle"
          fontSize="9"
          fill="#475569"
          fontFamily="monospace"
          transform={`rotate(90 ${ox + dw + 22} ${oy + dh / 2})`}
        >
          h = {h} mm
        </text>

        {/* Leader callouts */}
        {/* Top bar callout */}
        <line x1={topXPositions[0]} y1={topRebarY} x2={ox - 14} y2={topRebarY - 8} stroke="#0284c7" strokeWidth="0.8" />
        <text x={ox - 16} y={topRebarY - 6} textAnchor="end" fontSize="8" fontWeight="600" fill="#0f172a" fontFamily="monospace">
          {topBars.count}Y{topBars.diameter} (Top)
        </text>

        {/* Bottom bar callout */}
        <line x1={botXPositions[0]} y1={botRebarY} x2={ox - 14} y2={botRebarY + 8} stroke="#0284c7" strokeWidth="0.8" />
        <text x={ox - 16} y={botRebarY + 10} textAnchor="end" fontSize="8" fontWeight="600" fill="#0f172a" fontFamily="monospace">
          {bottomBars.count}Y{bottomBars.diameter} (Btm)
        </text>

        {/* Links callout */}
        <text x={ox + dw / 2} y={oy + dh + 14} textAnchor="middle" fontSize="8" fill="#0284c7" fontWeight="600" fontFamily="monospace">
          {linkGrade}{linkDiameter} @ {linkSpacing} c/c (c = {cover}mm)
        </text>
      </svg>
    </div>
  );
};

interface FootingDiagramProps {
  provL: number;
  provB: number;
  h: number;
  cx: number;
  cy: number;
  avgD: number;
  dx?: number;
  dy?: number;
  isCombined?: boolean;
  col2X?: number;
  col2Y?: number;
  x1Mm?: number;
  x2Mm?: number;
  colDistance?: number;
}

export const FootingDiagram: React.FC<FootingDiagramProps> = ({
  provL,
  provB,
  h,
  cx,
  cy,
  avgD,
  dx,
  dy,
  isCombined = false,
  col2X = 350,
  col2Y = 350,
  x1Mm,
  x2Mm,
  colDistance,
}) => {
  const width = 480;
  const height = 210;
  const padX = 52;
  const padY = 30;

  const safeL = Math.max(100, provL);
  const safeB = Math.max(100, provB);
  const effDx = dx ?? avgD;
  const effDy = dy ?? avgD;

  const scale = Math.min((width - 2 * padX) / safeL, (height - 2 * padY - 12) / safeB);
  const dw = safeL * scale;
  const dh = safeB * scale;
  const ox = (width - dw) / 2;
  const oy = (height - dh) / 2 - 4;

  const cols = isCombined
    ? [
        { label: 'C1', xMm: x1Mm ?? safeL * 0.25, wMm: cx, hMm: cy },
        { label: 'C2', xMm: x2Mm ?? safeL * 0.75, wMm: col2X, hMm: col2Y },
      ]
    : [{ label: 'Col', xMm: safeL / 2, wMm: cx, hMm: cy }];

  return (
    <div className="border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 rounded p-2 my-2">
      <div className="flex justify-between items-center text-[10px] font-mono text-slate-500 uppercase tracking-wider mb-1 px-1">
        <span>{isCombined ? 'Combined Foundation Plan & Critical Shear Perimeters' : 'Pad Foundation Plan & Critical Shear Perimeters'}</span>
        <span>{provL} × {provB} × {h} mm</span>
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto overflow-visible select-none max-h-[210px]">
        {/* Footing boundary */}
        <rect x={ox} y={oy} width={dw} height={dh} fill="#f8fafc" stroke="#334155" strokeWidth="1.6" />

        {/* Per-column 1.5d punching perimeters (clipped to footing boundary) & 1.0d wide-beam shear lines */}
        {cols.map((col, idx) => {
          const px1Mm = Math.max(0, col.xMm - col.wMm / 2 - 1.5 * avgD);
          const px2Mm = Math.min(safeL, col.xMm + col.wMm / 2 + 1.5 * avgD);
          const py1Mm = Math.max(0, safeB / 2 - col.hMm / 2 - 1.5 * avgD);
          const py2Mm = Math.min(safeB, safeB / 2 + col.hMm / 2 + 1.5 * avgD);
          const punchRectX = ox + px1Mm * scale;
          const punchRectY = oy + py1Mm * scale;
          const punchRectW = Math.max(0, (px2Mm - px1Mm) * scale);
          const punchRectH = Math.max(0, (py2Mm - py1Mm) * scale);

          const colRectW = col.wMm * scale;
          const colRectH = col.hMm * scale;
          const colRectX = ox + (col.xMm - col.wMm / 2) * scale;
          const colRectY = oy + (safeB / 2 - col.hMm / 2) * scale;

          const beamShearRightMm = col.xMm + col.wMm / 2 + effDx;
          const beamShearLeftMm = col.xMm - col.wMm / 2 - effDx;
          const beamShearTopMm = safeB / 2 - col.hMm / 2 - effDy;

          return (
            <g key={`fcol-${idx}`}>
              {/* 1.5d Punching perimeter (clipped inside base) */}
              {punchRectW > 1 && punchRectH > 1 && (
                <rect
                  x={punchRectX}
                  y={punchRectY}
                  width={punchRectW}
                  height={punchRectH}
                  fill="#d946ef"
                  fillOpacity="0.06"
                  stroke="#c026d3"
                  strokeWidth="1.2"
                  strokeDasharray="4 2"
                />
              )}

              {/* 1.0d Wide-beam shear line (X-direction) */}
              {beamShearRightMm < safeL - 5 && (
                <line
                  x1={ox + beamShearRightMm * scale}
                  y1={oy}
                  x2={ox + beamShearRightMm * scale}
                  y2={oy + dh}
                  stroke="#d97706"
                  strokeWidth="1.2"
                  strokeDasharray="3 3"
                />
              )}
              {isCombined && idx === 1 && beamShearLeftMm > 5 && (
                <line
                  x1={ox + beamShearLeftMm * scale}
                  y1={oy}
                  x2={ox + beamShearLeftMm * scale}
                  y2={oy + dh}
                  stroke="#d97706"
                  strokeWidth="1.2"
                  strokeDasharray="3 3"
                />
              )}

              {/* 1.0d Wide-beam shear line (Y-direction, for isolated pad) */}
              {!isCombined && beamShearTopMm > 5 && (
                <line
                  x1={ox}
                  y1={oy + beamShearTopMm * scale}
                  x2={ox + dw}
                  y2={oy + beamShearTopMm * scale}
                  stroke="#0284c7"
                  strokeWidth="1.1"
                  strokeDasharray="3 3"
                />
              )}

              {/* Column stub */}
              <rect x={colRectX} y={colRectY} width={colRectW} height={colRectH} fill="#64748b" stroke="#0f172a" strokeWidth="1.2" />
              <text
                x={colRectX + colRectW / 2}
                y={colRectY + colRectH / 2 + 3}
                textAnchor="middle"
                fontSize="7.5"
                fontWeight="700"
                fill="#ffffff"
                fontFamily="monospace"
              >
                {col.label}
              </text>
            </g>
          );
        })}

        {/* Combined footing column spacing callout */}
        {isCombined && cols.length === 2 && (
          <g>
            <line
              x1={ox + cols[0].xMm * scale}
              y1={oy - 10}
              x2={ox + cols[1].xMm * scale}
              y2={oy - 10}
              stroke="#475569"
              strokeWidth="0.9"
            />
            <text
              x={ox + ((cols[0].xMm + cols[1].xMm) / 2) * scale}
              y={oy - 14}
              textAnchor="middle"
              fontSize="8"
              fontWeight="700"
              fill="#334155"
              fontFamily="monospace"
            >
              s = {colDistance ?? Math.round(cols[1].xMm - cols[0].xMm)} mm
            </text>
          </g>
        )}

        {/* Base dimensions L & B */}
        <text x={ox + dw / 2} y={oy + dh + 14} textAnchor="middle" fontSize="9" fontWeight="700" fill="#1e293b" fontFamily="monospace">
          L = {provL} mm
        </text>
        <text
          x={ox - 12}
          y={oy + dh / 2}
          textAnchor="middle"
          fontSize="9"
          fontWeight="700"
          fill="#1e293b"
          fontFamily="monospace"
          transform={`rotate(-90 ${ox - 12} ${oy + dh / 2})`}
        >
          B = {provB} mm
        </text>

        {/* Legend at bottom */}
        <g transform={`translate(${padX}, ${height - 7})`}>
          <line x1="0" y1="-3" x2="14" y2="-3" stroke="#c026d3" strokeWidth="1.4" strokeDasharray="4 2" />
          <text x="18" y="0" fontSize="7.5" fill="#86198f" fontFamily="monospace">1.5d Punching</text>
          <line x1="100" y1="-3" x2="114" y2="-3" stroke="#d97706" strokeWidth="1.4" strokeDasharray="3 3" />
          <text x="118" y="0" fontSize="7.5" fill="#92400e" fontFamily="monospace">1.0d Beam Shear (X)</text>
          {!isCombined && (
            <>
              <line x1="226" y1="-3" x2="240" y2="-3" stroke="#0284c7" strokeWidth="1.4" strokeDasharray="3 3" />
              <text x="244" y="0" fontSize="7.5" fill="#0369a1" fontFamily="monospace">1.0d Beam Shear (Y)</text>
            </>
          )}
        </g>
      </svg>
    </div>
  );
};
