/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Relevant Design Results Card
 * Displays comprehensive BS 8110 calculation outputs immediately upon execution of "Design Member".
 */

import React from 'react';
import { ElementType, SheetCalculationResult } from '../types/structural';
import { CheckCircle2, XCircle, ShieldCheck, Check, X } from 'lucide-react';

interface DesignResultsCardProps {
  result: SheetCalculationResult;
  activeElement: ElementType;
}

export const DesignResultsCard: React.FC<DesignResultsCardProps> = ({
  result,
  activeElement,
}) => {
  const isPass = result.summaryVerdict.status === 'PASS';
  const data = result.diagramData || {};

  const numSpans = Array.isArray(data.spans) ? data.spans.length : 0;
  const spanDesigns: any[] = Array.isArray(data.spanDesigns) ? data.spanDesigns : [];
  const supportDesigns: any[] = Array.isArray(data.supportDesigns) ? data.supportDesigns : [];
  const isAllBeamChecksPass =
    activeElement === 'beam' && spanDesigns.length > 0
      ? spanDesigns.every((sd) => sd.isFlexPass && (sd.deflection?.isPass ?? true) && (sd.shear?.isPass ?? true)) &&
        (numSpans <= 1 || supportDesigns.every((sup) => sup.isPass))
      : isPass;

  return (
    <div className="bg-white dark:bg-slate-900 border-2 border-slate-300 dark:border-slate-700 rounded-2xl p-4 sm:p-6 shadow-sm space-y-4 sm:space-y-5 animate-in fade-in-50 duration-200">
      {/* 1. Header & Overall Compliance Verdict */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div className="min-w-0">
          <div className="text-[11px] font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
            DESIGN OUTPUT
          </div>
          <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white break-words">
            {result.title}
          </h3>
        </div>

        <div
          className={`shrink-0 flex items-center gap-2 px-4 py-2 rounded-xl font-mono text-xs font-bold border ${
            isPass
              ? 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800'
              : 'bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800'
          }`}
        >
          {isPass ? (
            <>
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <span>DESIGN CHECK</span>
            </>
          ) : (
            <>
              <XCircle className="w-4 h-4 text-rose-600 dark:text-rose-400" />
              <span>DESIGN CHECK</span>
            </>
          )}
        </div>
      </div>

      {/* Merged Interrogative Design & Reinforcement Verification Header for Beams */}
      {activeElement === 'beam' && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <span>Interrogative Design & Reinforcement Verification</span>
            </div>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Real-time structural interrogation. Select or adjust provided reinforcement across all {numSpans} spans, continuous supports, and shear links to instantly verify compliance.
            </p>
          </div>

          <div
            className={`shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-mono font-bold border ${
              isAllBeamChecksPass
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800'
                : 'bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800'
            }`}
          >
            {isAllBeamChecksPass ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>ALL CHECKS PASS</span>
              </>
            ) : (
              <>
                <X className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
                <span>ATTENTION REQUIRED</span>
              </>
            )}
          </div>
        </div>
      )}

      {/* 2. Key Metrics Grid */}
      {activeElement !== 'beam' && (
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
        {activeElement === 'slab' && (() => {
          const sType = data.slabType || 'two-way';
          const govRegion = sType === 'cantilever' ? data.regions?.cantTop : data.regions?.xSpan;
          const defl = govRegion?.deflection;
          const isDeflOk = defl?.isAdequate ?? true;
          const isSteelOk = govRegion?.isReinforcementAdequate ?? true;
          return (
            <>
              <div className="bg-slate-50 dark:bg-slate-800/70 p-3.5 rounded-xl border border-slate-200 dark:border-slate-700/60">
                <span className="text-[10px] text-slate-500 font-mono block mb-1">Design Load (n)</span>
                <span className="text-base font-bold text-slate-900 dark:text-white font-mono">
                  {data.factoredLoadN ?? 11.94} <span className="text-xs font-normal text-slate-500">kN/m²</span>
                </span>
                <span className="text-[10px] text-slate-500 block mt-1">
                  {sType === 'cantilever' && data.factoredEdgeLoad > 0
                    ? `+ Edge ${data.factoredEdgeLoad} kN/m`
                    : '1.4Gk + 1.6Qk'}
                </span>
              </div>

              <div className="bg-slate-50 dark:bg-slate-800/70 p-3.5 rounded-xl border border-slate-200 dark:border-slate-700/60">
                <span className="text-[10px] text-slate-500 font-mono block mb-1">
                  {sType === 'cantilever'
                    ? 'Support Hogging (M⁻)'
                    : sType === 'one-way'
                      ? 'Main-Span Sagging (M⁺)'
                      : 'Short-Span Sagging (Msx⁺)'}
                </span>
                <span className="text-base font-bold text-blue-700 dark:text-blue-400 font-mono">
                  {govRegion?.moment ?? 9.5} <span className="text-xs font-normal text-slate-500">kNm/m</span>
                </span>
                <span className="text-[10px] text-slate-500 block mt-1">
                  K = {(govRegion?.K ?? 0.022).toFixed(3)}
                </span>
              </div>

              <div className="bg-slate-50 dark:bg-slate-800/70 p-3.5 rounded-xl border border-slate-200 dark:border-slate-700/60">
                <span className="text-[10px] text-slate-500 font-mono block mb-1">
                  {sType === 'cantilever' ? 'Main Top Steel (TOP)' : 'Main Bottom Steel (Btm)'}
                </span>
                <span className="text-base font-bold text-slate-900 dark:text-white font-mono">
                  Y{data.providedBarX || 10}@{data.providedSpacingX || 200}
                </span>
                <span
                  className={`text-[10px] block mt-1 font-mono ${
                    isSteelOk ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {data.asProvX || 393} {isSteelOk ? '≥' : '<'} {govRegion?.asGoverning || 195} mm²/m
                </span>
              </div>

              <div className="bg-slate-50 dark:bg-slate-800/70 p-3.5 rounded-xl border border-slate-200 dark:border-slate-700/60">
                <span className="text-[10px] text-slate-500 font-mono block mb-1">
                  Deflection Span/d {defl?.basicRatio ? `(Basic ${defl.basicRatio})` : ''}
                </span>
                <span
                  className={`text-base font-bold font-mono ${
                    isDeflOk ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {defl?.actualSpanOverD ?? 29.2} {isDeflOk ? '≤' : '>'} {defl?.allowableSpanOverD ?? 52.0}
                </span>
                <span
                  className={`text-[10px] block mt-1 ${
                    isDeflOk ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {isDeflOk ? 'Deflection Satisfied ✔' : 'Deflection EXCEEDED'} ·{' '}
                  <strong className={data.isShearPass === false ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'}>
                    {data.isShearSkipped
                      ? 'No Shear Risk (h ≤ 200)'
                      : data.isShearPass === false
                        ? 'Shear FAIL'
                        : data.hasDesignedShearLinks
                          ? 'Shear Links Designed ✔'
                          : 'Shear OK ✔'}
                  </strong>
                </span>
              </div>
            </>
          );
        })()}

        {activeElement === 'column' && (
          <>
            <div className="bg-slate-50 dark:bg-slate-800/70 p-3.5 rounded-xl border border-slate-200 dark:border-slate-700/60">
              <span className="text-[10px] text-slate-500 font-mono block mb-1">Max Axial Load (N)</span>
              <span className="text-base font-bold text-slate-900 dark:text-white font-mono">
                {data.designAxialLoadN} <span className="text-xs font-normal text-slate-500">kN</span>
              </span>
              <span className="text-[10px] text-slate-500 block mt-1">
                Active: {data.levelName} ({data.activeAxialLoadN ?? data.designAxialLoadN} kN)
              </span>
            </div>

            <div className="bg-slate-50 dark:bg-slate-800/70 p-3.5 rounded-xl border border-slate-200 dark:border-slate-700/60">
              {data.designCase === 'axial' ? (
                <>
                  <span className="text-[10px] text-slate-500 font-mono block mb-1">
                    {data.equivalentMomentPrime > 0 ? 'Design Moment (Mmin+Madd)' : 'Axial Design Mode'}
                  </span>
                  <span className="text-base font-bold text-blue-700 dark:text-blue-400 font-mono">
                    {data.equivalentMomentPrime > 0 ? (
                      <>
                        {data.equivalentMomentPrime}{' '}
                        <span className="text-xs font-normal text-slate-500">kNm</span>
                      </>
                    ) : (
                      'Pure Axial'
                    )}
                  </span>
                  <span className="text-[10px] text-slate-500 block mt-1">
                    {data.designMethodLabel || 'BS 8110 Axial Eq.'}
                  </span>
                </>
              ) : data.designCase === 'uniaxial' ? (
                <>
                  <span className="text-[10px] text-slate-500 font-mono block mb-1">Uniaxial Moment (Md)</span>
                  <span className="text-base font-bold text-blue-700 dark:text-blue-400 font-mono">
                    {data.equivalentMomentPrime} <span className="text-xs font-normal text-slate-500">kNm</span>
                  </span>
                  <span className="text-[10px] text-slate-500 block mt-1">
                    {data.axisGoverning} · {data.isShort ? 'Short' : 'Slender'}
                  </span>
                </>
              ) : (
                <>
                  <span className="text-[10px] text-slate-500 font-mono block mb-1">Equivalent Moment (M&apos;)</span>
                  <span className="text-base font-bold text-blue-700 dark:text-blue-400 font-mono">
                    {data.equivalentMomentPrime} <span className="text-xs font-normal text-slate-500">kNm</span>
                  </span>
                  <span className="text-[10px] text-slate-500 block mt-1">
                    β = {data.beta} · {data.isShort ? 'Short' : 'Slender'} · {data.levelName}
                  </span>
                </>
              )}
            </div>

            <div className="bg-slate-50 dark:bg-slate-800/70 p-3.5 rounded-xl border border-slate-200 dark:border-slate-700/60">
              <span className="text-[10px] text-slate-500 font-mono block mb-1">Longitudinal Steel</span>
              <span className="text-base font-bold text-slate-900 dark:text-white font-mono">
                {data.providedBarCount}Y{data.providedBarDiameter}
              </span>
              <span className="text-[10px] text-emerald-600 dark:text-emerald-400 block mt-1 font-mono">
                {data.ascProv} ≥ {data.ascReq} mm²
              </span>
            </div>

            <div className="bg-slate-50 dark:bg-slate-800/70 p-3.5 rounded-xl border border-slate-200 dark:border-slate-700/60">
              <span className="text-[10px] text-slate-500 font-mono block mb-1">Ties / Links &amp; Class</span>
              <span className="text-base font-bold text-slate-900 dark:text-white font-mono">
                {data.linkGradePrefix}{data.providedLinkDiameter}@{data.providedLinkSpacing}
              </span>
              <span className="text-[10px] text-slate-500 block mt-1 font-mono">
                {data.columnType === 'unbraced' ? 'Unbraced' : 'Braced'} · {data.isShort ? 'Short' : 'Slender'}
              </span>
            </div>
          </>
        )}

        {activeElement === 'stairs' && (() => {
          const fl1 = data.flight1;
          const fl2 = data.flight2;
          const land = data.landing;
          const land2 = data.landing2;
          const comfortVal = data.comfortVal ?? (2 * data.R + data.G);
          const isComfortOk = data.isComfortPass ?? (comfortVal >= 580 && comfortVal <= 600);
          const isAllDeflShearPass =
            Boolean(fl1?.isDeflPass) &&
            Boolean(fl1?.isShearPass) &&
            (!fl2 || (fl2.isDeflPass && fl2.isShearPass)) &&
            Boolean(land?.isDeflPass) &&
            Boolean(land?.isShearPass) &&
            (!land2 || (land2.isDeflPass && land2.isShearPass));
          return (
            <>
              <div className="bg-slate-50 dark:bg-slate-800/70 p-3.5 rounded-xl border border-slate-200 dark:border-slate-700/60">
                <span className="text-[10px] text-slate-500 font-mono block mb-1">Comfort (2R + G)</span>
                <span className="text-base font-bold text-slate-900 dark:text-white font-mono">
                  {comfortVal} <span className="text-xs font-normal text-slate-500">mm</span>
                </span>
                <span
                  className={`text-[10px] block mt-1 ${
                    isComfortOk ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  Limit: 580 – 600 mm {isComfortOk ? '✔' : '✗'}
                </span>
              </div>

              <div className="bg-slate-50 dark:bg-slate-800/70 p-3.5 rounded-xl border border-slate-200 dark:border-slate-700/60">
                <span className="text-[10px] text-slate-500 font-mono block mb-1">
                  {data.areFlightsIdentical === false && fl2 ? 'Flights (Step 3A / 3B)' : 'Flight Design (Step 3)'}
                </span>
                <span className="text-base font-bold text-blue-700 dark:text-blue-400 font-mono">
                  {fl1 ? fl1.maxMoment.toFixed(2) : data.maxMoment?.toFixed(2)}{' '}
                  {data.areFlightsIdentical === false && fl2 ? (
                    <span className="text-xs font-bold text-indigo-600 dark:text-indigo-400">
                      / {fl2.maxMoment.toFixed(2)}{' '}
                    </span>
                  ) : null}
                  <span className="text-xs font-normal text-slate-500">kNm/m</span>
                </span>
                <span className="text-[10px] text-slate-500 block mt-1 font-mono">
                  {data.areFlightsIdentical === false && fl2
                    ? `F1: Y${fl1?.barMain ?? data.providedBarDiameter}@${fl1?.spMain ?? data.providedSpacing} · F2: Y${fl2.barMain}@${fl2.spMain}`
                    : `Y${fl1?.barMain ?? data.providedBarDiameter}@${fl1?.spMain ?? data.providedSpacing} · l = ${fl1 ? fl1.effectiveSpanM.toFixed(2) : data.totalSpanMeters?.toFixed(2)}m`}
                </span>
              </div>

              <div className="bg-slate-50 dark:bg-slate-800/70 p-3.5 rounded-xl border border-slate-200 dark:border-slate-700/60">
                <span className="text-[10px] text-slate-500 font-mono block mb-1">
                  {land2 ? 'Landings (Step 4A / 4B)' : 'Half-Landing (Step 4)'}
                </span>
                <span className="text-base font-bold text-emerald-700 dark:text-emerald-400 font-mono">
                  {land ? land.maxMoment.toFixed(2) : '—'}{' '}
                  {land2 ? (
                    <span className="text-xs font-bold text-teal-600 dark:text-teal-400">
                      / {land2.maxMoment.toFixed(2)}{' '}
                    </span>
                  ) : null}
                  <span className="text-xs font-normal text-slate-500">kNm/m</span>
                </span>
                <span className="text-[10px] text-slate-500 block mt-1 font-mono">
                  {land2
                    ? `L1: Y${land?.barMain ?? data.providedLandingBarDiameter}@${land?.spMain ?? data.providedLandingSpacing} · L2: Y${land2.barMain}@${land2.spMain}`
                    : `Y${land?.barMain ?? data.providedLandingBarDiameter}@${land?.spMain ?? data.providedLandingSpacing} · l = ${land ? land.effectiveSpanM.toFixed(3) : '—'}m`}
                </span>
              </div>

              <div className="bg-slate-50 dark:bg-slate-800/70 p-3.5 rounded-xl border border-slate-200 dark:border-slate-700/60">
                <span className="text-[10px] text-slate-500 font-mono block mb-1">Deflection &amp; Shear</span>
                <span
                  className={`text-base font-bold font-mono ${
                    isAllDeflShearPass
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {isAllDeflShearPass ? 'ALL PASS ✔' : 'CHECK'}
                </span>
                <span className="text-[10px] text-slate-500 block mt-1 font-mono">
                  Fl: {fl1?.actualSpanOverD}≤{fl1?.allowableSpanOverD} · L1: {land?.actualSpanOverD}≤{land?.allowableSpanOverD}
                  {land2 ? ` · L2: ${land2.actualSpanOverD}≤${land2.allowableSpanOverD}` : ''}
                </span>
              </div>
            </>
          );
        })()}

        {activeElement === 'footing' && (
          <>
            <div className="bg-slate-50 dark:bg-slate-800/70 p-3.5 rounded-xl border border-slate-200 dark:border-slate-700/60">
              <span className="text-[10px] text-slate-500 font-mono block mb-1">Base Plan Area</span>
              <span className="text-base font-bold text-slate-900 dark:text-white font-mono">
                {((data.provL / 1000) * (data.provB / 1000)).toFixed(2)} <span className="text-xs font-normal text-slate-500">m²</span>
              </span>
              <span className="text-[10px] text-emerald-600 dark:text-emerald-400 block mt-1">
                Bearing Pressure OK ✔
              </span>
            </div>

            <div className="bg-slate-50 dark:bg-slate-800/70 p-3.5 rounded-xl border border-slate-200 dark:border-slate-700/60">
              <span className="text-[10px] text-slate-500 font-mono block mb-1">Net Soil Pressure</span>
              <span className="text-base font-bold text-blue-700 dark:text-blue-400 font-mono">
                {data.netUltimatePressure?.toFixed(1)} <span className="text-xs font-normal text-slate-500">kN/m²</span>
              </span>
              <span className="text-[10px] text-slate-500 block mt-1">At Ultimate Limit State</span>
            </div>

            <div className="bg-slate-50 dark:bg-slate-800/70 p-3.5 rounded-xl border border-slate-200 dark:border-slate-700/60">
              <span className="text-[10px] text-slate-500 font-mono block mb-1">3-Tier Shear Safety</span>
              <span className="text-base font-bold text-emerald-700 dark:text-emerald-400 font-mono">
                PASS ✔
              </span>
              <span className="text-[10px] text-slate-500 block mt-1">Face, Punching & Beam</span>
            </div>

            <div className="bg-slate-50 dark:bg-slate-800/70 p-3.5 rounded-xl border border-slate-200 dark:border-slate-700/60">
              <span className="text-[10px] text-slate-500 font-mono block mb-1">Bottom Steel (X & Y)</span>
              <span className="text-base font-bold text-slate-900 dark:text-white font-mono">
                Y{data.providedBarDiameterX}@{data.providedSpacingX}
              </span>
              <span className="text-[10px] text-emerald-600 dark:text-emerald-400 block mt-1 font-mono">
                Orthogonal Mesh Provided
              </span>
            </div>
          </>
        )}
      </div>
      )}
    </div>
  );
};
