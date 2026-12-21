/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Interactive Bending Moment Diagram (BMD) & Shear Force Diagram (SFD)
 * Renders interactive continuous beam envelope curves with peak callouts,
 * case switcher (6 load pattern cases + governing envelope), and live hover cursor.
 */

import React, { useState, useMemo } from 'react';
import { BeamEnvelopeResult } from '../../engine/beamEngine';
import { BeamSpan } from '../../types/structural';

interface InteractiveBeamDiagramsProps {
  spans: BeamSpan[];
  envelopeData?: BeamEnvelopeResult;
  selectedSpanIndex?: number;
  onSelectSpan?: (index: number) => void;
}

export const InteractiveBeamDiagrams: React.FC<InteractiveBeamDiagramsProps> = ({
  spans,
  envelopeData,
  selectedSpanIndex,
  onSelectSpan,
}) => {
  const [selectedCaseId, setSelectedCaseId] = useState<string>('envelope');
  const [hoverX, setHoverX] = useState<number | null>(null);

  const numSpans = spans.length;
  const totalLengthM = useMemo(() => {
    return spans.reduce((sum, s) => sum + s.length / 1000, 0);
  }, [spans]);

  // Ensure selectedCaseId stays valid when user toggles load cases on/off
  const effectiveSelectedCaseId = useMemo(() => {
    if (selectedCaseId === 'envelope') return 'envelope';
    const exists = (envelopeData?.cases || []).some((c) => c.patternId === selectedCaseId);
    return exists ? selectedCaseId : 'envelope';
  }, [envelopeData, selectedCaseId]);

  // Active dataset depending on case selected
  const activeCase = useMemo(() => {
    if (!envelopeData) return null;
    if (effectiveSelectedCaseId === 'envelope') return null;
    return envelopeData.cases.find((c) => c.patternId === effectiveSelectedCaseId) || null;
  }, [envelopeData, effectiveSelectedCaseId]);

  // Support moments & span moments to render
  const supportMoments = useMemo(() => {
    if (activeCase) {
      return activeCase.supportMoments;
    }
    return envelopeData?.governingEnvelope.maxSupportHoggingMoments || new Array(numSpans + 1).fill(0);
  }, [activeCase, envelopeData, numSpans]);

  const spanSaggingMoments = useMemo(() => {
    if (activeCase) {
      return activeCase.spanSaggingMoments;
    }
    return envelopeData?.governingEnvelope.maxSpanSaggingMoments || new Array(numSpans).fill(0);
  }, [activeCase, envelopeData, numSpans]);

  const spanShears = useMemo(() => {
    if (activeCase) {
      return activeCase.spanShears;
    }
    if (!envelopeData) return spans.map(() => ({ leftShear: 0, rightShear: 0 }));
    return spans.map((_, i) => ({
      leftShear: envelopeData.governingEnvelope.maxSpanShearLeft[i] || 0,
      rightShear: envelopeData.governingEnvelope.maxSpanShearRight[i] || 0,
    }));
  }, [activeCase, envelopeData, spans]);

  // Canvas dimensions
  const svgWidth = 840;
  const bmdHeight = 200;
  const sfdHeight = 160;
  const padX = 50;
  const padY = 32;
  const graphWidth = svgWidth - 2 * padX;

  // Max values for scale
  const allEnvelopeCases = envelopeData?.envelopeCases || envelopeData?.cases || [];
  const maxAbsM = Math.max(
    ...supportMoments.map(Math.abs),
    ...spanSaggingMoments.map(Math.abs),
    ...allEnvelopeCases.flatMap((c) => [
      ...c.supportMoments.map(Math.abs),
      ...(c.spanMidMoments || c.spanSaggingMoments).map(Math.abs),
    ]),
    15
  );
  const maxAbsV = Math.max(
    ...spanShears.flatMap((s) => [Math.abs(s.leftShear), Math.abs(s.rightShear)]),
    ...allEnvelopeCases.flatMap((c) =>
      c.spanShears.flatMap((s) => [Math.abs(s.leftShear), Math.abs(s.rightShear)])
    ),
    20
  );

  const bmdScaleY = ((bmdHeight - 2 * padY) * 0.44) / maxAbsM;
  const sfdScaleY = ((sfdHeight - 2 * padY) * 0.44) / maxAbsV;
  const bmdBaselineY = padY + (bmdHeight - 2 * padY) * 0.52;
  const sfdBaselineY = padY + (sfdHeight - 2 * padY) * 0.5;

  // Compute support X positions along svg
  const supportXPositions = useMemo(() => {
    const pos: number[] = [padX];
    let cum = 0;
    spans.forEach((s) => {
      cum += s.length / 1000;
      pos.push(padX + (cum / totalLengthM) * graphWidth);
    });
    return pos;
  }, [spans, totalLengthM, graphWidth]);

  // Helper to evaluate exact moment M(x) (sagging +ve, hogging -ve) and shear V(x) for a case on span i
  const evalCaseSpan = (c: NonNullable<typeof activeCase>, spanIdx: number, xLocalM: number) => {
    const w = c.spanLoads[spanIdx] || 0;
    const vL = c.spanShears[spanIdx]?.leftShear || 0;
    const mL = c.supportMoments[spanIdx] || 0; // + = hogging
    const mVal = vL * xLocalM - 0.5 * w * xLocalM * xLocalM - mL;
    const vVal = vL - w * xLocalM;
    return { mVal, vVal };
  };

  // Build exact BMD path & envelope
  const { bmdPath, bmdFillPath, bmdPeakPoints } = useMemo(() => {
    const SAMPLES = 24;
    const peaks: { x: number; y: number; label: string; isHog: boolean; spanIdx?: number }[] = [];

    if (activeCase) {
      let d = '';
      for (let i = 0; i < numSpans; i++) {
        const xLeft = supportXPositions[i];
        const xRight = supportXPositions[i + 1];
        const L = spans[i].length / 1000;

        for (let k = 0; k <= SAMPLES; k++) {
          if (i > 0 && k === 0) continue;
          const xLocal = (k / SAMPLES) * L;
          const px = xLeft + (k / SAMPLES) * (xRight - xLeft);
          const { mVal } = evalCaseSpan(activeCase, i, xLocal);
          // Sagging (+mVal) drawn downwards (+y), Hogging (-mVal) drawn upwards (-y)
          const py = bmdBaselineY + mVal * bmdScaleY;
          d += d === '' ? `M ${px.toFixed(2)} ${py.toFixed(2)}` : ` L ${px.toFixed(2)} ${py.toFixed(2)}`;
        }

        const mSag = activeCase.spanSaggingMoments[i] || 0;
        if (mSag > 0.5) {
          const x0 = activeCase.zeroShearPositions[i] ?? L / 2;
          const pxPeak = xLeft + (Math.min(Math.max(x0, 0), L) / L) * (xRight - xLeft);
          peaks.push({
            x: pxPeak,
            y: bmdBaselineY + mSag * bmdScaleY,
            label: `${mSag.toFixed(1)} kNm`,
            isHog: false,
            spanIdx: i,
          });
        }
      }

      activeCase.supportMoments.forEach((m, idx) => {
        const x = supportXPositions[idx];
        const y = bmdBaselineY - m * bmdScaleY;
        if (m > 0.1) {
          peaks.push({ x, y, label: `${m.toFixed(1)} kNm`, isHog: true });
        } else if (m < -0.1) {
          peaks.push({ x, y, label: `${Math.abs(m).toFixed(1)} kNm`, isHog: false });
        }
      });

      const fill = d ? `${d} L ${svgWidth - padX} ${bmdBaselineY} L ${padX} ${bmdBaselineY} Z` : '';
      return { bmdPath: d, bmdFillPath: fill, bmdPeakPoints: peaks };
    }

    // Envelope mode across all load pattern cases
    const cases = envelopeData?.envelopeCases || envelopeData?.cases || [];
    if (cases.length === 0) {
      return { bmdPath: `M ${padX} ${bmdBaselineY} L ${svgWidth - padX} ${bmdBaselineY}`, bmdFillPath: '', bmdPeakPoints: [] };
    }

    const topPts: { x: number; y: number }[] = []; // Hogging (min M, upwards)
    const botPts: { x: number; y: number }[] = []; // Sagging (max M, downwards)

    for (let i = 0; i < numSpans; i++) {
      const xLeft = supportXPositions[i];
      const xRight = supportXPositions[i + 1];
      const L = spans[i].length / 1000;

      for (let k = 0; k <= SAMPLES; k++) {
        if (i > 0 && k === 0) continue;
        const xLocal = (k / SAMPLES) * L;
        const px = xLeft + (k / SAMPLES) * (xRight - xLeft);
        let minM = Infinity;
        let maxM = -Infinity;
        for (const c of cases) {
          const { mVal } = evalCaseSpan(c, i, xLocal);
          if (mVal < minM) minM = mVal;
          if (mVal > maxM) maxM = mVal;
        }
        topPts.push({ x: px, y: bmdBaselineY + minM * bmdScaleY });
        botPts.push({ x: px, y: bmdBaselineY + maxM * bmdScaleY });
      }

      // Peak sagging label for span i
      const govSag = envelopeData?.governingEnvelope.maxSpanSaggingMoments[i] || 0;
      if (govSag > 0.5) {
        let bestX = (xLeft + xRight) / 2;
        let bestSag = -Infinity;
        for (const c of cases) {
          if ((c.spanSaggingMoments[i] || 0) > bestSag) {
            bestSag = c.spanSaggingMoments[i] || 0;
            const x0 = c.zeroShearPositions[i] ?? L / 2;
            bestX = xLeft + (Math.min(Math.max(x0, 0), L) / L) * (xRight - xLeft);
          }
        }
        peaks.push({
          x: bestX,
          y: bmdBaselineY + govSag * bmdScaleY,
          label: `${govSag.toFixed(1)} kNm`,
          isHog: false,
          spanIdx: i,
        });
      }
    }

    supportMoments.forEach((m, idx) => {
      if (m > 0.1) {
        peaks.push({
          x: supportXPositions[idx],
          y: bmdBaselineY - m * bmdScaleY,
          label: `${m.toFixed(1)} kNm`,
          isHog: true,
        });
      }
    });

    const topPath = topPts.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(2)} ${p.y.toFixed(2)}`).join(' ');
    const botPath = botPts.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(2)} ${p.y.toFixed(2)}`).join(' ');
    const reversedTop = [...topPts].reverse().map((p) => `L ${p.x.toFixed(2)} ${p.y.toFixed(2)}`).join(' ');
    const fill = `${botPath} ${reversedTop} Z`;

    return {
      bmdPath: `${topPath} ${botPath}`,
      bmdFillPath: fill,
      bmdPeakPoints: peaks,
    };
  }, [activeCase, envelopeData, supportXPositions, bmdBaselineY, supportMoments, bmdScaleY, numSpans, spans, svgWidth, padX]);

  // Build exact SFD path
  const { sfdPath, sfdPeakPoints } = useMemo(() => {
    let d = '';
    const peaks: { x: number; y: number; label: string; isTop: boolean }[] = [];

    for (let i = 0; i < numSpans; i++) {
      const x1 = supportXPositions[i];
      const x2 = supportXPositions[i + 1];
      const vLeft = spanShears[i].leftShear;
      const vRight = spanShears[i].rightShear;

      const yLeft = sfdBaselineY - vLeft * sfdScaleY;
      const yRight = sfdBaselineY + vRight * sfdScaleY;

      if (i === 0) {
        d += `M ${x1} ${sfdBaselineY} L ${x1} ${yLeft} L ${x2} ${yRight} L ${x2} ${sfdBaselineY}`;
      } else {
        d += ` L ${x1} ${yLeft} L ${x2} ${yRight} L ${x2} ${sfdBaselineY}`;
      }

      peaks.push({ x: x1 + 8, y: yLeft, label: `${vLeft.toFixed(1)} kN`, isTop: vLeft >= 0 });
      peaks.push({ x: x2 - 8, y: yRight, label: `${vRight.toFixed(1)} kN`, isTop: vRight < 0 });
    }

    return { sfdPath: d, sfdPeakPoints: peaks };
  }, [numSpans, supportXPositions, spanShears, sfdBaselineY, sfdScaleY]);

  // Helper for hover tooltip values
  const hoverData = useMemo(() => {
    if (hoverX === null) return null;
    const clampedX = Math.max(padX, Math.min(svgWidth - padX, hoverX));
    const frac = (clampedX - padX) / graphWidth;
    const distM = frac * totalLengthM;

    // Locate span
    let cum = 0;
    let foundSpanIdx = 0;
    for (let i = 0; i < spans.length; i++) {
      const spL = spans[i].length / 1000;
      if (distM <= cum + spL || i === spans.length - 1) {
        foundSpanIdx = i;
        break;
      }
      cum += spL;
    }

    const localX = distM - cum;
    const sName = `Span ${String.fromCharCode(65 + foundSpanIdx)}${String.fromCharCode(66 + foundSpanIdx)}`;

    if (activeCase) {
      const { mVal, vVal } = evalCaseSpan(activeCase, foundSpanIdx, localX);
      return {
        pixelX: clampedX,
        distM: distM.toFixed(2),
        spanName: sName,
        vVal: vVal.toFixed(1),
        mVal: mVal.toFixed(1),
        spanIdx: foundSpanIdx,
      };
    }

    // Envelope hover: pick peak magnitude across all cases at this x
    const cases = envelopeData?.envelopeCases || envelopeData?.cases || [];
    let bestM = 0;
    let bestV = 0;
    for (const c of cases) {
      const { mVal, vVal } = evalCaseSpan(c, foundSpanIdx, localX);
      if (Math.abs(mVal) > Math.abs(bestM)) bestM = mVal;
      if (Math.abs(vVal) > Math.abs(bestV)) bestV = vVal;
    }

    return {
      pixelX: clampedX,
      distM: distM.toFixed(2),
      spanName: sName,
      vVal: bestV.toFixed(1),
      mVal: bestM.toFixed(1),
      spanIdx: foundSpanIdx,
    };
  }, [hoverX, padX, svgWidth, graphWidth, totalLengthM, spans, activeCase, envelopeData]);

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5 sm:p-5 shadow-xs space-y-4">
      {/* 1. Header & Case Selector */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
        <div className="min-w-0">
          <div className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider flex flex-wrap items-center gap-2">
            <span>Critical Bending Moment & Shear Force Envelopes</span>
            <span className="text-[10px] font-normal normal-case px-2 py-0.5 rounded-full bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
              BS 8110 Hardy Cross Solver
            </span>
          </div>
        </div>

        {/* Load Pattern Selector */}
        <div className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 w-full sm:w-auto shrink-0">
          <label className="text-[11px] font-medium text-slate-600 dark:text-slate-400 shrink-0">View Pattern:</label>
          <select
            value={effectiveSelectedCaseId}
            onChange={(e) => setSelectedCaseId(e.target.value)}
            className="flex-1 sm:flex-none max-w-full min-w-0 text-xs font-mono py-1 px-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-blue-500"
          >
            <option value="envelope">★ Critical Governing Envelope</option>
            {(envelopeData?.cases || []).map((c) => (
              <option key={c.patternId} value={c.patternId}>
                {c.patternName}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* 2. Interactive SVG Canvas for BMD & SFD */}
      <div
        className="relative bg-slate-50/60 dark:bg-slate-950/40 rounded-xl p-3 border border-slate-200/80 dark:border-slate-800 overflow-x-auto cursor-crosshair select-none"
        onMouseMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const svgX = ((e.clientX - rect.left) / rect.width) * svgWidth;
          setHoverX(svgX);
        }}
        onMouseLeave={() => setHoverX(null)}
      >
        {/* Hover Readout Tooltip Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono px-2 py-1 mb-2 bg-white/90 dark:bg-slate-900/90 rounded-lg border border-slate-200 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="text-slate-500">
              Mode: <strong className="text-slate-900 dark:text-white">{selectedCaseId === 'envelope' ? 'Governing Envelope' : activeCase?.patternName}</strong>
            </span>
            {hoverData ? (
              <>
                <span className="text-blue-600 dark:text-blue-400">
                  x = <strong>{hoverData.distM} m</strong> ({hoverData.spanName})
                </span>
                <span className="text-indigo-600 dark:text-indigo-400">
                  M(x) = <strong>{hoverData.mVal} kNm</strong>
                </span>
                <span className="text-emerald-600 dark:text-emerald-400">
                  V(x) = <strong>{hoverData.vVal} kN</strong>
                </span>
              </>
            ) : (
              <span className="text-slate-400 italic">Move mouse over charts to inspect values</span>
            )}
          </div>
          <span className="text-[10px] text-slate-400">Total Length: {totalLengthM.toFixed(2)} m</span>
        </div>

        {/* Diagram 1: Bending Moment Diagram (BMD) */}
        <div className="mb-4 min-w-[540px]">
          <div className="flex flex-wrap justify-between items-center gap-1 text-[10px] font-mono text-slate-500 uppercase tracking-wider mb-1 px-1">
            <span className="font-bold text-slate-700 dark:text-slate-300">Bending Moment Diagram (BMD)</span>
            <span>Hogging: (-) Top | Sagging: (+) Bottom • Units: kNm</span>
          </div>

          <svg viewBox={`0 0 ${svgWidth} ${bmdHeight}`} className="w-full h-auto overflow-visible">
            {/* Zero Baseline */}
            <line
              x1={padX}
              y1={bmdBaselineY}
              x2={svgWidth - padX}
              y2={bmdBaselineY}
              stroke="#94a3b8"
              strokeWidth="1.2"
              strokeDasharray="4 3"
            />

            {/* Support Vertical Lines & Triangles */}
            {supportXPositions.map((x, idx) => {
              const isSupportSelected =
                selectedSpanIndex !== undefined &&
                (idx === selectedSpanIndex || idx === selectedSpanIndex + 1);

              return (
                <g key={`bmd-supp-${idx}`}>
                  <line
                    x1={x}
                    y1={padY - 10}
                    x2={x}
                    y2={bmdHeight - padY + 12}
                    stroke={isSupportSelected ? '#3b82f6' : '#cbd5e1'}
                    strokeWidth={isSupportSelected ? '1.5' : '1'}
                    className="dark:stroke-slate-700"
                  />
                  {/* Pin triangle */}
                  <polygon
                    points={`${x - 6},${bmdBaselineY + 12} ${x + 6},${bmdBaselineY + 12} ${x},${bmdBaselineY + 2}`}
                    fill={isSupportSelected ? '#2563eb' : '#64748b'}
                  />
                  <text
                    x={x}
                    y={bmdBaselineY + 24}
                    textAnchor="middle"
                    fontSize="10"
                    fontWeight="700"
                    fill={isSupportSelected ? '#2563eb' : '#475569'}
                    fontFamily="monospace"
                  >
                    {String.fromCharCode(65 + idx)}
                  </text>
                </g>
              );
            })}

            {/* Shaded Area under Moment Curve */}
            {bmdFillPath && (
              <path
                d={bmdFillPath}
                fill="#3b82f6"
                fillOpacity="0.08"
              />
            )}

            {/* Moment Curve Line */}
            <path
              d={bmdPath}
              fill="none"
              stroke="#2563eb"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />

            {/* Labeled Peak Markers */}
            {bmdPeakPoints.map((pt, idx) => (
              <g key={`bmd-pt-${idx}`}>
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={pt.isHog ? 4.5 : 4}
                  fill={pt.isHog ? '#dc2626' : '#2563eb'}
                  stroke="#ffffff"
                  strokeWidth="1.5"
                />
                <rect
                  x={pt.x - 28}
                  y={pt.isHog ? pt.y - 20 : pt.y + 6}
                  width="56"
                  height="16"
                  rx="4"
                  fill={pt.isHog ? '#fee2e2' : '#dbeafe'}
                  stroke={pt.isHog ? '#f87171' : '#93c5fd'}
                  strokeWidth="0.8"
                />
                <text
                  x={pt.x}
                  y={pt.isHog ? pt.y - 8 : pt.y + 18}
                  textAnchor="middle"
                  fontSize="9.5"
                  fontWeight="bold"
                  fill={pt.isHog ? '#991b1b' : '#1e40af'}
                  fontFamily="monospace"
                >
                  {pt.label}
                </text>
              </g>
            ))}

            {/* Hover Cursor Vertical Line */}
            {hoverData && (
              <line
                x1={hoverData.pixelX}
                y1={padY - 8}
                x2={hoverData.pixelX}
                y2={bmdHeight - padY + 8}
                stroke="#6366f1"
                strokeWidth="1.5"
                strokeDasharray="2 2"
              />
            )}
          </svg>
        </div>

        {/* Diagram 2: Shear Force Diagram (SFD) */}
        <div className="border-t border-slate-200 dark:border-slate-800 pt-3 min-w-[540px]">
          <div className="flex flex-wrap justify-between items-center gap-1 text-[10px] font-mono text-slate-500 uppercase tracking-wider mb-1 px-1">
            <span className="font-bold text-slate-700 dark:text-slate-300">Shear Force Diagram (SFD)</span>
            <span>Shear Stress Check: V ≤ 0.8√fcu • Units: kN</span>
          </div>

          <svg viewBox={`0 0 ${svgWidth} ${sfdHeight}`} className="w-full h-auto overflow-visible">
            {/* Zero Baseline */}
            <line
              x1={padX}
              y1={sfdBaselineY}
              x2={svgWidth - padX}
              y2={sfdBaselineY}
              stroke="#94a3b8"
              strokeWidth="1.2"
              strokeDasharray="4 3"
            />

            {/* Support Lines */}
            {supportXPositions.map((x, idx) => (
              <line
                key={`sfd-supp-${idx}`}
                x1={x}
                y1={padY - 8}
                x2={x}
                y2={sfdHeight - padY + 8}
                stroke="#cbd5e1"
                strokeWidth="1"
                className="dark:stroke-slate-700"
              />
            ))}

            {/* Shaded Area for Shear */}
            <path
              d={`${sfdPath} Z`}
              fill="#10b981"
              fillOpacity="0.08"
            />

            {/* Shear Steps & Slopes Line */}
            <path
              d={sfdPath}
              fill="none"
              stroke="#059669"
              strokeWidth="2"
              strokeLinejoin="round"
            />

            {/* Peak Support Shears */}
            {sfdPeakPoints.map((pt, idx) => (
              <g key={`sfd-pt-${idx}`}>
                <circle cx={pt.x} cy={pt.y} r="3" fill="#059669" stroke="#ffffff" strokeWidth="1" />
                <text
                  x={pt.x}
                  y={pt.isTop ? pt.y - 6 : pt.y + 12}
                  textAnchor="middle"
                  fontSize="8.5"
                  fontWeight="600"
                  fill="#047857"
                  fontFamily="monospace"
                >
                  {pt.label}
                </text>
              </g>
            ))}

            {/* Hover Cursor Vertical Line */}
            {hoverData && (
              <line
                x1={hoverData.pixelX}
                y1={padY - 8}
                x2={hoverData.pixelX}
                y2={sfdHeight - padY + 8}
                stroke="#6366f1"
                strokeWidth="1.5"
                strokeDasharray="2 2"
              />
            )}
          </svg>
        </div>
      </div>
    </div>
  );
};
