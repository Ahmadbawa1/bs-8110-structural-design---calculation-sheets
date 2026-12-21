/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Staircase Elevation Profile and Column Cross-Section Diagrams
 */

import React from 'react';

interface StairDiagramProps {
  R: number;
  G: number;
  h: number;
  hLand?: number;
  flightGoingSpan: number;
  landingSpan1: number;
  landingSpan2: number;
  slopeFactor: number;
  slopeAngleDeg: number;
  providedBarDiameter: number;
  providedSpacing: number;
  providedLandingBarDiameter?: number;
  providedLandingSpacing?: number;
  anchorageLengthMm?: number;
  cover: number;
}

export const StairDiagram: React.FC<StairDiagramProps> = ({
  R,
  G,
  h,
  hLand,
  flightGoingSpan,
  landingSpan1,
  landingSpan2,
  slopeAngleDeg,
  providedBarDiameter,
  providedSpacing,
  providedLandingBarDiameter,
  providedLandingSpacing,
  anchorageLengthMm,
  cover,
}) => {
  const width = 480;
  const height = 185;
  const padX = 25;
  const padY = 25;

  const l1 = Math.max(150, landingSpan1 || 150);
  const lf = Math.max(800, flightGoingSpan || 2610);
  const l2 = Math.max(600, landingSpan2 || 1390);
  const totalLength = l1 + lf + l2;
  const scaleX = (width - 2 * padX) / totalLength;

  const numSteps = Math.max(3, Math.min(10, Math.round(lf / Math.max(G, 150))));
  const riserPx = (height - 2 * padY - 12) / (numSteps + 2);
  const goingPx = (lf * scaleX) / numSteps;

  const l1Px = l1 * scaleX;
  const l2Px = l2 * scaleX;
  const waistPx = Math.max(10, h * scaleX * 1.4);

  // Flight path points
  const startX = padX;
  const bottomLandingY = height - padY - 22;

  let pathD = `M ${startX} ${bottomLandingY} L ${startX + l1Px} ${bottomLandingY}`;
  let cx = startX + l1Px;
  let cy = bottomLandingY;

  for (let s = 0; s < numSteps; s++) {
    cy -= riserPx;
    pathD += ` L ${cx} ${cy}`;
    cx += goingPx;
    pathD += ` L ${cx} ${cy}`;
  }

  // Half-landing top
  pathD += ` L ${cx + l2Px} ${cy}`;
  // Half-landing thickness
  pathD += ` L ${cx + l2Px} ${cy + waistPx}`;
  // Waist soffit going down
  pathD += ` L ${startX + l1Px + waistPx * 0.7} ${bottomLandingY + waistPx}`;
  // Bottom support soffit
  pathD += ` L ${startX} ${bottomLandingY + waistPx} Z`;

  return (
    <div className="border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 rounded p-2 my-2">
      <div className="flex justify-between items-center text-[10px] font-mono text-slate-500 uppercase tracking-wider mb-1 px-1">
        <span>Half-Turn Staircase Elevation &amp; Re-Entrant Corner Detailing (Cl. 3.12.8)</span>
        <span>θ = {slopeAngleDeg.toFixed(1)}° (2R+G = {2 * R + G}mm)</span>
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto overflow-visible select-none max-h-[165px]">
        {/* Concrete profile */}
        <path d={pathD} fill="#f1f5f9" stroke="#334155" strokeWidth="1.5" />

        {/* Flight bottom tension steel extending straight into half-landing (scissor bar at re-entrant corner) */}
        <path
          d={`M ${startX + 4} ${bottomLandingY + waistPx - Math.max(3, cover * 0.16)} L ${startX + l1Px + 6} ${bottomLandingY + waistPx - Math.max(3, cover * 0.16)} L ${cx + Math.min(28, l2Px * 0.35)} ${cy + 5}`}
          fill="none"
          stroke="#0284c7"
          strokeWidth="1.9"
        />
        {/* Half-landing transverse / top tie steel crossing the re-entrant corner */}
        <path
          d={`M ${cx - 18} ${cy + waistPx - 3} L ${cx + l2Px - 5} ${cy + waistPx - 3}`}
          fill="none"
          stroke="#059669"
          strokeWidth="1.9"
        />

        {/* Annotations */}
        <text x={startX + l1Px / 2} y={bottomLandingY - 6} textAnchor="middle" fontSize="7.5" fill="#64748b" fontFamily="monospace">
          Floor Support
        </text>
        <text x={startX + l1Px + (lf * scaleX) / 2} y={cy + (bottomLandingY - cy) / 2} textAnchor="middle" fontSize="8" fontWeight="600" fill="#0284c7" fontFamily="monospace">
          Flight Going ({lf}mm) · R = {R}mm, G = {G}mm
        </text>
        <text x={cx + l2Px / 2} y={cy - 6} textAnchor="middle" fontSize="8" fontWeight="600" fill="#059669" fontFamily="monospace">
          Half-Landing ({l2}mm)
        </text>

        {/* Rebar callouts */}
        <text x={width / 2} y={bottomLandingY + waistPx + 14} textAnchor="middle" fontSize="7.8" fontWeight="600" fill="#0f172a" fontFamily="monospace">
          Flight: Y{providedBarDiameter}@{providedSpacing} (h={h}mm) | Landing: Y{providedLandingBarDiameter || providedBarDiameter}@{providedLandingSpacing || providedSpacing} (h={hLand || h}mm) — Scissor bars{anchorageLengthMm ? ` (l_anch ≥ ${anchorageLengthMm}mm)` : ''}
        </text>
      </svg>
    </div>
  );
};

interface ColumnDiagramProps {
  b: number;
  h: number;
  cover: number;
  providedBarCount: number;
  providedBarDiameter: number;
  providedLinkDiameter: number;
  providedLinkSpacing: number;
  linkGradePrefix?: string;
  designMx: number;
  designMy: number;
  equivalentMomentPrime: number;
  axisGoverning: string;
}

export const ColumnDiagram: React.FC<ColumnDiagramProps> = ({
  b,
  h,
  cover,
  providedBarCount,
  providedBarDiameter,
  providedLinkDiameter,
  providedLinkSpacing,
  linkGradePrefix = 'R',
  designMx,
  designMy,
  equivalentMomentPrime,
  axisGoverning,
}) => {
  const width = 250;
  const height = 250;
  const pad = 38;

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

  // Generate rebar positions matching BS 8110 perimeter layout (4, 6, 8, 10, 12+ bars)
  const rebarPositions: { x: number; y: number }[] = [];
  const barR = Math.max(2.5, (providedBarDiameter * scale) / 2);

  const leftX = ox + linkPad + (providedLinkDiameter * scale) + barR;
  const rightX = ox + dw - linkPad - (providedLinkDiameter * scale) - barR;
  const topY = oy + linkPad + (providedLinkDiameter * scale) + barR;
  const botY = oy + dh - linkPad - (providedLinkDiameter * scale) - barR;

  const nTotal = Math.max(4, Math.round(providedBarCount));
  const extraBars = Math.max(0, nTotal - 4);
  const extraPerSide = Math.floor(extraBars / 4);
  const extraPerHoriz = Math.ceil((extraBars - 2 * extraPerSide) / 2);
  const nHoriz = 2 + extraPerHoriz; // bars along top face (and bottom face), including corners

  // Top & bottom faces (left to right)
  for (let k = 0; k < nHoriz; k++) {
    const t = nHoriz > 1 ? k / (nHoriz - 1) : 0;
    const xPos = leftX + t * (rightX - leftX);
    rebarPositions.push({ x: xPos, y: topY });
    rebarPositions.push({ x: xPos, y: botY });
  }
  // Left & right intermediate side bars (excluding corners)
  for (let k = 1; k <= extraPerSide; k++) {
    const t = k / (extraPerSide + 1);
    const yPos = topY + t * (botY - topY);
    rebarPositions.push({ x: leftX, y: yPos });
    rebarPositions.push({ x: rightX, y: yPos });
  }

  return (
    <div className="border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 rounded p-2 flex flex-col items-center">
      <div className="text-[10px] font-mono text-slate-500 uppercase tracking-wider mb-1 w-full text-left">
        Column Cross-Section & Biaxial Moments
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full max-w-[240px] h-auto overflow-visible select-none">
        {/* Concrete boundary */}
        <rect x={ox} y={oy} width={dw} height={dh} fill="#f1f5f9" stroke="#334155" strokeWidth="1.5" />

        {/* Rectangular Link tie */}
        <rect
          x={ox + linkPad}
          y={oy + linkPad}
          width={linkW}
          height={linkH}
          rx={5}
          fill="none"
          stroke="#0284c7"
          strokeWidth="1.5"
        />

        {/* Longitudinal rebar dots */}
        {rebarPositions.map((p, idx) => (
          <circle key={`col-bar-${idx}`} cx={p.x} cy={p.y} r={barR} fill="#1e293b" stroke="#0f172a" strokeWidth="1" />
        ))}

        {/* Dimension b */}
        <line x1={ox} y1={oy - 10} x2={ox + dw} y2={oy - 10} stroke="#64748b" strokeWidth="1" />
        <text x={ox + dw / 2} y={oy - 14} textAnchor="middle" fontSize="9" fill="#475569" fontFamily="monospace">
          b = {b} mm
        </text>

        {/* Dimension h */}
        <line x1={ox + dw + 12} y1={oy} x2={ox + dw + 12} y2={oy + dh} stroke="#64748b" strokeWidth="1" />
        <text
          x={ox + dw + 20}
          y={oy + dh / 2}
          textAnchor="middle"
          fontSize="9"
          fill="#475569"
          fontFamily="monospace"
          transform={`rotate(90 ${ox + dw + 20} ${oy + dh / 2})`}
        >
          h = {h} mm
        </text>

        {/* Moments vector indicators (Mx, My, and biaxial M') */}
        {designMx > 0 && (
          <>
            <line x1={ox + dw / 2 - 22} y1={oy + dh / 2} x2={ox + dw / 2 + 22} y2={oy + dh / 2} stroke="#dc2626" strokeWidth="1" strokeDasharray="2 2" />
            <text x={ox + dw / 2} y={oy + dh / 2 - (designMy > 0 ? 7 : 3)} textAnchor="middle" fontSize="7.5" fill="#dc2626" fontWeight="600" fontFamily="monospace">
              Mx = {designMx.toFixed(1)}
            </text>
          </>
        )}
        {designMy > 0 && (
          <>
            <line x1={ox + dw / 2} y1={oy + dh / 2 - 22} x2={ox + dw / 2} y2={oy + dh / 2 + 22} stroke="#7c3aed" strokeWidth="1" strokeDasharray="2 2" />
            <text x={ox + dw / 2} y={oy + dh / 2 + (designMx > 0 ? 6 : 3)} textAnchor="middle" fontSize="7.5" fill="#7c3aed" fontWeight="600" fontFamily="monospace">
              My = {designMy.toFixed(1)}
            </text>
          </>
        )}
        {equivalentMomentPrime > 0 && designMx > 0 && designMy > 0 && (
          <text x={ox + dw / 2} y={oy + dh / 2 + 16} textAnchor="middle" fontSize="7" fill="#0f172a" fontWeight="700" fontFamily="monospace">
            M&apos; = {equivalentMomentPrime.toFixed(1)} kNm
          </text>
        )}

        {/* Rebar schedule callout */}
        <text x={ox + dw / 2} y={oy + dh + 14} textAnchor="middle" fontSize="8.5" fontWeight="600" fill="#0284c7" fontFamily="monospace">
          {providedBarCount}Y{providedBarDiameter} | {linkGradePrefix}{providedLinkDiameter} @ {providedLinkSpacing} c/c
        </text>
      </svg>
    </div>
  );
};
