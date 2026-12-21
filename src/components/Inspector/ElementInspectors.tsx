/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Inspector Subcomponents for Slabs, Stairs, Beams, Columns, and Footings
 */

import React, { useState } from 'react';
import {
  AxialDesignClause,
  BarDiameter,
  BeamInput,
  BeamSectionType,
  BeamSpan,
  ColumnDesignCase,
  ColumnFirePeriodHours,
  ColumnInput,
  ColumnStoreyInput,
  ColumnStoreyResult,
  ColumnType,
  FlightEndSupportType,
  FootingInput,
  FramingBeamInput,
  OneWaySupportCondition,
  SlabInput,
  SlabType,
  StairInput,
  TwoWayEdgeCondition,
  UniaxialAxis,
} from '../../types/structural';
import { MemberRebarSelector, SlabRebarDropdown } from './MaterialInspector';
import { NumericInput } from './NumericInput';
import { REBAR_DIAMETERS, REBAR_SPACINGS, getBarArea, getSlabAsProvided, getMemberAsProvided, getLinkAsvOverSv } from '../../engine/bs8110';
import { CheckCircle2, AlertCircle, ArrowRight, Layers, Gauge, Plus, Trash2, Info, Check, X, ChevronDown, ChevronUp } from 'lucide-react';
import { calculateEffectiveFlangeWidth, calculateSpanLoads, getAvailableBeamLoadCases } from '../../engine/beamEngine';
import { InteractiveBeamDiagrams } from '../Diagrams/InteractiveBeamDiagrams';

interface SlabRegionControlProps {
  title: string;
  subtitle?: string;
  calcLabel?: string;
  minLabel?: string;
  govLabel?: string;
  hideNotice?: boolean;
  deflLabel?: string;
  moment: number;
  astCalc: number;
  asMin: number;
  asGoverning: number;
  minGoverns: boolean;
  barDiameter: BarDiameter;
  spacing: number;
  asProvided: number;
  isAdequate: boolean;
  onSelect: (diameter: BarDiameter, spacing: number) => void;
  deflection?: {
    basicRatio?: number;
    fs: number;
    MF: number;
    actualSpanOverD: number;
    allowableSpanOverD: number;
    isAdequate: boolean;
  };
}

const SlabRegionControl: React.FC<SlabRegionControlProps> = ({
  title,
  subtitle,
  calcLabel = 'Calculated Steel Ast,calc:',
  minLabel = 'Code Minimum Steel As,min:',
  govLabel = 'Governing As,required = max(Ast,calc, As,min):',
  hideNotice = false,
  deflLabel = 'Deflection Check (cl. 3.4.6.3):',
  moment,
  astCalc,
  asMin,
  asGoverning,
  minGoverns,
  barDiameter,
  spacing,
  asProvided,
  isAdequate,
  onSelect,
  deflection,
}) => {
  return (
    <div className="bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700/80 rounded-xl p-3.5 space-y-2.5">
      {/* Header & Moment */}
      <div className="flex justify-between items-start">
        <div>
          <div className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
            <span>{title}</span>
          </div>
          {subtitle && <div className="text-[10px] text-slate-500 font-mono">{subtitle}</div>}
        </div>
        <div className="text-right">
          <div className="text-[10px] text-slate-500 font-mono">Design Moment</div>
          <div className="text-xs font-bold font-mono text-blue-700 dark:text-blue-400">
            {moment.toFixed(2)} kNm/m
          </div>
        </div>
      </div>

      {/* Calculations & Minimum Check */}
      <div className="bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-700 rounded-lg p-2 text-[10.5px] font-mono space-y-1">
        <div className="flex justify-between text-slate-600 dark:text-slate-400">
          <span>{calcLabel}</span>
          <span className="font-semibold text-slate-800 dark:text-slate-200">{astCalc} mm²/m</span>
        </div>
        <div className="flex justify-between text-slate-600 dark:text-slate-400">
          <span>{minLabel}</span>
          <span className="font-semibold text-slate-800 dark:text-slate-200">{asMin} mm²/m</span>
        </div>
        <div className="pt-1 border-t border-slate-100 dark:border-slate-800 flex justify-between items-center">
          <span className="font-medium text-slate-700 dark:text-slate-300">
            {govLabel}
          </span>
          <span className="font-bold text-slate-900 dark:text-white bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded">
            {asGoverning} mm²/m
          </span>
        </div>
        {!hideNotice && (
          <div className="text-[9.5px] flex items-center gap-1">
            {minGoverns ? (
              <span className="text-amber-600 dark:text-amber-400 font-medium">
                Notice: Ast,calc ({astCalc}) &lt; As,min ({asMin}) &rarr; Code minimum governs
              </span>
            ) : (
              <span className="text-blue-600 dark:text-blue-400 font-medium">
                Notice: Ast,calc ({astCalc}) &ge; As,min ({asMin}) &rarr; Calculated flexure governs
              </span>
            )}
          </div>
        )}
      </div>

      {/* Interactive Rebar Selection */}
      <div className="space-y-1.5">
        <div className="text-[10px] font-medium text-slate-600 dark:text-slate-400">
          Interactive Provided Reinforcement:
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="text-[9.5px] text-slate-500 block mb-0.5">Bar Diameter</label>
            <select
              value={barDiameter}
              onChange={(e) => onSelect(Number(e.target.value) as BarDiameter, spacing)}
              className="w-full text-xs font-mono py-1 px-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
            >
              {REBAR_DIAMETERS.filter((d) => d <= 25).map((d) => (
                <option key={`d-${d}`} value={d}>
                  Y{d < 10 ? `0${d}` : d} (Area: {Math.round(getBarArea(d))} mm²)
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="text-[9.5px] text-slate-500 block mb-0.5">Spacing (c/c)</label>
            <select
              value={spacing}
              onChange={(e) => onSelect(barDiameter, Number(e.target.value))}
              className="w-full text-xs font-mono py-1 px-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
            >
              {REBAR_SPACINGS.map((sp) => {
                const prov = getSlabAsProvided(barDiameter, sp);
                return (
                  <option key={`sp-${sp}`} value={sp}>
                    @{sp} mm ({prov} mm²/m)
                  </option>
                );
              })}
            </select>
          </div>
        </div>

        {/* Provided Area & Adequacy Status */}
        <div className="flex justify-between items-center text-[10px] font-mono pt-1">
          <span className="text-slate-700 dark:text-slate-300">
            Provided: <strong>Y{barDiameter} @ {spacing} mm</strong> ({asProvided} mm²/m)
          </span>
          <span
            className={`flex items-center gap-1 font-bold px-2 py-0.5 rounded text-[10px] ${
              isAdequate
                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                : 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300 border border-rose-200 dark:border-rose-800'
            }`}
          >
            {isAdequate ? <CheckCircle2 className="w-3 h-3" /> : <AlertCircle className="w-3 h-3" />}
            {isAdequate ? 'ADEQUATE' : 'INADEQUATE'}
          </span>
        </div>
      </div>

      {/* Deflection Check (Span Only) */}
      {deflection && (
        <div className="pt-2 border-t border-slate-200 dark:border-slate-700 text-[10px] font-mono space-y-1">
          <div className="flex justify-between items-center">
            <span className="text-slate-600 dark:text-slate-400">
              {deflLabel}
            </span>
            <span
              className={`font-semibold ${
                deflection.isAdequate
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-rose-600 dark:text-rose-400'
              }`}
            >
              {deflection.isAdequate ? 'Deflection OK' : 'Deflection EXCEEDED'}
            </span>
          </div>
          <div className="flex justify-between text-slate-500 text-[9.5px]">
            <span>Actual Span/d = {deflection.actualSpanOverD}</span>
            <span>Allowable = {deflection.basicRatio ?? 26} * {deflection.MF.toFixed(2)} = {deflection.allowableSpanOverD}</span>
          </div>
        </div>
      )}
    </div>
  );
};

// ======================== SLAB TYPE SELECTOR CARD ========================
export const SlabTypeSelectorCard: React.FC<{
  activeType: SlabType;
  onSelectType: (t: SlabType) => void;
}> = ({ activeType, onSelectType }) => {
  const options: { id: SlabType; title: string; subtitle: string; badge: string }[] = [
    {
      id: 'two-way',
      title: 'Two-Way Slab',
      subtitle: 'Table 3.14 · Span & Support (lx, ly)',
      badge: 'ly/lx ≤ 2.0',
    },
    {
      id: 'one-way',
      title: 'One-Way Slab',
      subtitle: 'Simply Supported & Continuous',
      badge: 'Main + Dist',
    },
    {
      id: 'cantilever',
      title: 'Cantilever Slab',
      subtitle: 'Cl. 3.5.2 · Top Hogging Tension',
      badge: 'Basic L/d = 7',
    },
  ];

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 shadow-xs">
      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-2">
        Select Slab Design Type (BS 8110-1:1997)
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        {options.map((opt) => {
          const isSelected = activeType === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => onSelectType(opt.id)}
              className={`text-left p-2.5 rounded-xl border transition-all cursor-pointer ${
                isSelected
                  ? 'bg-slate-900 text-white border-slate-900 dark:bg-blue-600 dark:border-blue-500 shadow-xs'
                  : 'bg-slate-50 dark:bg-slate-800/70 text-slate-800 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-blue-400'
              }`}
            >
              <div className="flex items-center justify-between gap-1.5">
                <span className="text-xs font-bold">{opt.title}</span>
                <span
                  className={`text-[9.5px] font-mono px-1.5 py-0.5 rounded ${
                    isSelected
                      ? 'bg-white/15 text-white'
                      : 'bg-slate-200/80 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {opt.badge}
                </span>
              </div>
              <div
                className={`text-[10px] font-mono mt-1 ${
                  isSelected ? 'text-slate-300 dark:text-blue-100' : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {opt.subtitle}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};

// ======================== SLAB PANEL IDENTIFICATION ========================
export const SlabPanelIdCard: React.FC<{
  input: SlabInput;
  onChange: (val: SlabInput) => void;
}> = ({ input, onChange }) => {
  const panelId = input.panelId || 'Panel 1';
  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 shadow-xs">
      <div className="text-xs font-semibold text-slate-900 dark:text-white uppercase tracking-wider mb-2 flex items-center justify-between">
        <span>Panel Identification</span>
      </div>

      {/* Custom Input */}
      <div>
        <label className="block text-[10px] text-slate-500 mb-0.5">Custom Panel Name / Identification</label>
        <input
          type="text"
          value={panelId}
          onChange={(e) => onChange({ ...input, panelId: e.target.value })}
          placeholder="e.g. Panel 1, Panel S10, Roof Slab P1"
          className="w-full text-xs font-mono py-1.5 px-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-blue-500"
        />
      </div>
    </div>
  );
};

// ======================== SLAB INSPECTOR ========================
export const SlabInspector: React.FC<{
  input: SlabInput;
  onChange: (val: SlabInput) => void;
  calculationData?: any;
  mode?: 'inputs' | 'reinforcement' | 'all';
  hidePanelId?: boolean;
}> = ({ input, onChange, calculationData, mode = 'all', hidePanelId = false }) => {
  const slabType: SlabType = input.type || 'two-way';
  const rawOneWayCond = input.oneWaySupportCondition as string | undefined;
  const oneWayCond: OneWaySupportCondition =
    rawOneWayCond === 'continuous' || rawOneWayCond?.startsWith('continuous')
      ? 'continuous'
      : 'simply-supported';
  const cantileverSpan = input.cantileverSpan && input.cantileverSpan > 0 ? input.cantileverSpan : 1500;
  const cantileverEdgeLoadGk = Math.max(0, input.cantileverEdgeLoadGk || 0);
  const factoredEdgeLoad = 1.4 * cantileverEdgeLoadGk;

  // Partition wall load calculation (Step 1 to Step 4)
  const isWallEnabled = !!input.enablePartitionWall;
  const wallH = input.partitionWallHeight !== undefined ? input.partitionWallHeight : 3.0; // m
  const defaultWallSpanMm = slabType === 'cantilever' ? cantileverSpan : input.lx;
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
      ? (cantileverSpan / 1000) * Math.max(input.ly / 1000, 1.0)
      : (input.lx / 1000) * (input.ly / 1000); // m²
  const additionalWallLoad = isWallEnabled && slabArea > 0 ? totalWallLoad / slabArea : 0; // kN/m²

  // Live total factored loading calculation
  const concreteDensity = 24; // kN/m³
  const selfWeight = (input.thickness / 1000) * concreteDensity;
  const deadGk = selfWeight + input.deadSuperimposed + additionalWallLoad;
  const factoredLoadN = 1.4 * deadGk + 1.6 * input.liveLoad;
  const shortLx = slabType === 'two-way' ? Math.min(input.lx, input.ly) : input.lx;
  const longLy = slabType === 'two-way' ? Math.max(input.lx, input.ly) : input.ly;
  const aspectK = shortLx > 0 ? longLy / shortLx : 1.0;
  const treatedAsOneWay = !!calculationData?.treatedAsOneWay || (slabType === 'two-way' && aspectK > 2.0);

  // Region calculation results
  const regions = calculationData?.regions;
  const asMinDefault = Math.round(0.0013 * 1000 * input.thickness);

  const xSpanData = regions?.xSpan || {
    moment: 15.0,
    astCalc: 280,
    asMin: asMinDefault,
    asGoverning: Math.max(280, asMinDefault),
    minGoverns: asMinDefault > 280,
    asProvided: getSlabAsProvided(input.providedBarX_span || 10, input.providedSpacingX_span || 200),
    isReinforcementAdequate:
      getSlabAsProvided(input.providedBarX_span || 10, input.providedSpacingX_span || 200) >= Math.max(280, asMinDefault),
    deflection: { basicRatio: 26, fs: 220, MF: 1.5, actualSpanOverD: 25, allowableSpanOverD: 39, isAdequate: true },
  };

  const xSuppData = regions?.xSupp || {
    moment: 19.5,
    astCalc: 360,
    asMin: asMinDefault,
    asGoverning: Math.max(360, asMinDefault),
    minGoverns: asMinDefault > 360,
    asProvided: getSlabAsProvided(input.providedBarX_supp || 10, input.providedSpacingX_supp || 200),
    isReinforcementAdequate:
      getSlabAsProvided(input.providedBarX_supp || 10, input.providedSpacingX_supp || 200) >= Math.max(360, asMinDefault),
  };

  const ySpanData = regions?.ySpan || {
    moment: 11.2,
    astCalc: 210,
    asMin: asMinDefault,
    asGoverning: Math.max(210, asMinDefault),
    minGoverns: asMinDefault > 210,
    asProvided: getSlabAsProvided(input.providedBarY_span || 10, input.providedSpacingY_span || 200),
    isReinforcementAdequate:
      getSlabAsProvided(input.providedBarY_span || 10, input.providedSpacingY_span || 200) >= Math.max(210, asMinDefault),
  };

  const ySuppData = regions?.ySupp || {
    moment: 14.8,
    astCalc: 275,
    asMin: asMinDefault,
    asGoverning: Math.max(275, asMinDefault),
    minGoverns: asMinDefault > 275,
    asProvided: getSlabAsProvided(input.providedBarY_supp || 10, input.providedSpacingY_supp || 200),
    isReinforcementAdequate:
      getSlabAsProvided(input.providedBarY_supp || 10, input.providedSpacingY_supp || 200) >= Math.max(275, asMinDefault),
  };

  const distData = regions?.distSteel || {
    moment: 0,
    astCalc: 0,
    asMin: asMinDefault,
    asGoverning: asMinDefault,
    minGoverns: true,
    asProvided: getSlabAsProvided(input.providedBarDist || 8, input.providedSpacingDist || 200),
    isReinforcementAdequate:
      getSlabAsProvided(input.providedBarDist || 8, input.providedSpacingDist || 200) >= asMinDefault,
  };

  const cantTopData = regions?.cantTop || xSpanData;

  return (
    <div className="space-y-4">
      {mode !== 'reinforcement' && (
        <>
          {/* 1. Panel Identification Card */}
          {!hidePanelId && <SlabPanelIdCard input={input} onChange={onChange} />}

      {/* 2. Geometry Card (Adapted per Slab Type) */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 shadow-xs">
        <div className="text-xs font-semibold text-slate-900 dark:text-white uppercase tracking-wider mb-3">
          {slabType === 'two-way' && 'Two-Way Slab Geometry & Edge Condition'}
          {slabType === 'one-way' && 'One-Way Slab Geometry & Support Condition'}
          {slabType === 'cantilever' && 'Cantilever Slab Projection & Edge Load'}
        </div>

        {/* TWO-WAY GEOMETRY */}
        {slabType === 'two-way' && (
          <>
            <div className="grid grid-cols-2 gap-3 mb-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Short Span lx (mm)
                </label>
                <NumericInput
                  step="100"
                  value={input.lx}
                  onChange={(e) => onChange({ ...input, lx: Number(e.target.value) || 3000 })}
                  className="w-full text-xs font-mono py-1.5 px-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Long Span ly (mm)
                </label>
                <NumericInput
                  step="100"
                  value={input.ly}
                  onChange={(e) => onChange({ ...input, ly: Number(e.target.value) || 4500 })}
                  className="w-full text-xs font-mono py-1.5 px-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Slab Thickness h (mm)
                </label>
                <NumericInput
                  step="10"
                  value={input.thickness}
                  onChange={(e) => onChange({ ...input, thickness: Number(e.target.value) || 150 })}
                  className="w-full text-xs font-mono py-1.5 px-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Aspect Ratio k = ly/lx
                </label>
                <div className="py-1.5 px-2 text-xs font-mono bg-slate-100 dark:bg-slate-800 rounded-lg text-slate-800 dark:text-slate-300 font-semibold">
                  {aspectK.toFixed(2)}{' '}
                  <span className={`text-[10px] font-normal ${aspectK > 2.0 ? 'text-amber-600 font-semibold' : 'text-slate-500'}`}>
                    {aspectK > 2.0 ? '(> 2.0 — Consider One-Way)' : '(Two-Way)'}
                  </span>
                </div>
              </div>
            </div>

            {aspectK > 2.0 && (
              <div className="mb-3 p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 flex items-center justify-between gap-2 text-[11px] text-amber-800 dark:text-amber-300">
                <span>
                  Aspect ratio <strong>ly/lx = {aspectK.toFixed(2)} &gt; 2.0</strong>. Per BS 8110, panels with ly/lx &gt; 2.0 span predominantly one-way.
                </span>
                <button
                  type="button"
                  onClick={() => onChange({ ...input, type: 'one-way' })}
                  className="shrink-0 px-2.5 py-1 rounded-md bg-amber-600 hover:bg-amber-700 text-white font-semibold text-[10px] cursor-pointer"
                >
                  Switch to One-Way
                </button>
              </div>
            )}

            {/* Edge Condition Dropdown (Table 3.14) */}
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                Slab Edge Condition (BS 8110 Table 3.14)
              </label>
              <select
                value={input.edgeCondition}
                onChange={(e) => onChange({ ...input, edgeCondition: e.target.value as TwoWayEdgeCondition })}
                className="w-full text-xs font-mono py-1.5 px-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
              >
                <option value="interior">Case 1: Interior panels (4 continuous edges)</option>
                <option value="one_short_discontinuous">Case 2: One short edge discontinuous</option>
                <option value="one_long_discontinuous">Case 3: One long edge discontinuous</option>
                <option value="two_adjacent_discontinuous">Case 4: Two adjacent edges discontinuous</option>
                <option value="two_short_discontinuous">Case 5: Two short edges discontinuous</option>
                <option value="two_long_discontinuous">Case 6: Two long edges discontinuous</option>
                <option value="three_edges_discontinuous_one_long_cont">Case 7: Three edges discontinuous (1 long cont)</option>
                <option value="three_edges_discontinuous_one_short_cont">Case 8: Three edges discontinuous (1 short cont)</option>
                <option value="four_edges_discontinuous">Case 9: Four edges discontinuous (Simply Supported)</option>
              </select>
            </div>
          </>
        )}

        {/* ONE-WAY GEOMETRY */}
        {slabType === 'one-way' && (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Main Span Lx (mm)
                </label>
                <NumericInput
                  step="100"
                  value={input.lx}
                  onChange={(e) => onChange({ ...input, lx: Number(e.target.value) || 3000 })}
                  className="w-full text-xs font-mono py-1.5 px-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Panel Width Ly (mm)
                </label>
                <NumericInput
                  step="100"
                  value={input.ly}
                  onChange={(e) => onChange({ ...input, ly: Number(e.target.value) || 7000 })}
                  className="w-full text-xs font-mono py-1.5 px-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Slab Thickness h (mm)
                </label>
                <NumericInput
                  step="10"
                  value={input.thickness}
                  onChange={(e) => onChange({ ...input, thickness: Number(e.target.value) || 150 })}
                  className="w-full text-xs font-mono py-1.5 px-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                One-Way Support Condition (BS 8110 Cl. 3.5.2 / Table 3.9)
              </label>
              <select
                value={oneWayCond}
                onChange={(e) =>
                  onChange({ ...input, oneWaySupportCondition: e.target.value as OneWaySupportCondition })
                }
                className="w-full text-xs font-mono py-1.5 px-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
              >
                <option value="simply-supported">Simply Supported (M_sag = wl²/8, M_hog = 0, V = 0.5wl, Basic L/d = 20)</option>
                <option value="continuous">Continuous (M_sag = wl²/8, M_hog = wl²/8, V = 0.625wl, Basic L/d = 26)</option>
              </select>
            </div>

            <div className="mt-2.5 text-[10px] font-mono px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-2 text-slate-600 dark:text-slate-300">
              <span>
                {oneWayCond === 'continuous'
                  ? 'Continuous Worst-Case Envelope:'
                  : 'Simply Supported Envelope:'}
              </span>
              <strong className="text-slate-900 dark:text-white">
                {oneWayCond === 'continuous'
                  ? 'M_sag = wl²/8 · M_hog = wl²/8 · V = 0.625wl'
                  : 'M_sag = wl²/8 · M_hog = 0 · V = 0.5wl'}
              </strong>
            </div>
          </>
        )}

        {/* CANTILEVER GEOMETRY */}
        {slabType === 'cantilever' && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                Cantilever Projection Lc (mm)
              </label>
              <NumericInput
                step="100"
                value={cantileverSpan}
                onChange={(e) => onChange({ ...input, cantileverSpan: Number(e.target.value) || 1200 })}
                className="w-full text-xs font-mono py-1.5 px-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                Slab Thickness h (mm)
              </label>
              <NumericInput
                step="10"
                value={input.thickness}
                onChange={(e) => onChange({ ...input, thickness: Number(e.target.value) || 150 })}
                className="w-full text-xs font-mono py-1.5 px-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                Free-Edge Line Load Gk,edge (kN/m)
              </label>
              <NumericInput
                step="0.5"
                min="0"
                value={cantileverEdgeLoadGk}
                onChange={(e) => onChange({ ...input, cantileverEdgeLoadGk: Math.max(0, Number(e.target.value) || 0) })}
                placeholder="e.g. Parapet/balustrade"
                className="w-full text-xs font-mono py-1.5 px-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
              />
            </div>
          </div>
        )}
      </div>

      {/* 3. Applied Loading & Dedicated Total Factored Load Panel */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 shadow-xs space-y-3">
        <div className="text-xs font-semibold text-slate-900 dark:text-white uppercase tracking-wider">
          Applied Loading & Factored Load
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
              Finishes &amp; Partition Loads (kN/m²)
            </label>
            <NumericInput
              step="0.25"
              value={input.deadSuperimposed}
              onChange={(e) => onChange({ ...input, deadSuperimposed: Number(e.target.value) || 0 })}
              className="w-full text-xs font-mono py-1.5 px-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
              Characteristic Imposed Load Qk (kN/m²)
            </label>
            <NumericInput
              step="0.5"
              value={input.liveLoad}
              onChange={(e) => onChange({ ...input, liveLoad: Number(e.target.value) || 0 })}
              className="w-full text-xs font-mono py-1.5 px-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
            />
          </div>
        </div>

        {/* Dedicated Total Factored Loading Display Panel */}
        <div className="bg-gradient-to-br from-blue-50 to-slate-100 dark:from-slate-800/90 dark:to-blue-950/40 border border-blue-200/80 dark:border-blue-800/50 rounded-xl p-3.5">
          <div className="flex justify-between items-start mb-1">
            <span className="text-[10px] font-bold uppercase tracking-wider text-blue-900 dark:text-blue-300">
              Total Factored Loading (n = 1.4Gk + 1.6Qk)
            </span>
            <span className="text-[10px] font-mono text-slate-500">Live ULS</span>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono text-blue-800 dark:text-blue-200">
              {factoredLoadN.toFixed(2)}
            </span>
            <span className="text-xs font-mono text-blue-700 dark:text-blue-300">kN/m²</span>
            {slabType === 'cantilever' && cantileverEdgeLoadGk > 0 && (
              <span className="text-[10.5px] font-mono text-indigo-700 dark:text-indigo-300 ml-2">
                + Free-Edge F_edge = {factoredEdgeLoad.toFixed(2)} kN/m
              </span>
            )}
          </div>
          <div className="text-[10px] font-mono text-slate-600 dark:text-slate-400 mt-1.5 pt-1.5 border-t border-blue-200/60 dark:border-slate-700">
            <div>
              Gk: Self-Weight ({selfWeight.toFixed(2)}) + Finishes ({input.deadSuperimposed.toFixed(2)})
              {isWallEnabled && (
                <span className="text-blue-700 dark:text-blue-300 font-semibold">
                  {' '}+ Wall Load ({additionalWallLoad.toFixed(2)})
                </span>
              )} = {deadGk.toFixed(2)} kN/m²
            </div>
            <div>
              n = (1.4 * {deadGk.toFixed(2)}) + (1.6 * {input.liveLoad.toFixed(2)}) = <strong>{factoredLoadN.toFixed(2)} kN/m²</strong>
            </div>
          </div>
        </div>
      </div>

      {/* 4. Additional Partition Wall Load (Optional) */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 shadow-xs space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-xs font-semibold text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
              <span>Additional Partition Wall Load</span>
              <span className="text-[9.5px] font-normal normal-case px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400">
                Optional
              </span>
            </div>
            <div className="text-[10px] text-slate-500 font-mono mt-0.5">
              Direct blockwork/masonry wall built directly on slab panel
            </div>
          </div>

          {/* Toggle Switch */}
          <label className="relative inline-flex items-center cursor-pointer">
            <input
              type="checkbox"
              checked={isWallEnabled}
              onChange={(e) => onChange({ ...input, enablePartitionWall: e.target.checked })}
              className="sr-only peer"
            />
            <div className="w-9 h-5 bg-slate-200 peer-focus:outline-none rounded-full peer dark:bg-slate-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-blue-600"></div>
          </label>
        </div>

        {!isWallEnabled ? (
          <div className="text-[11px] text-slate-500 bg-slate-50 dark:bg-slate-800/50 p-2.5 rounded-lg border border-slate-200/60 dark:border-slate-700/60 flex items-center justify-between">
            <span>Section disabled: Partition walls contribute <strong>0.00 kN/m²</strong> to dead load.</span>
            <span className="text-[10px] font-mono text-slate-400">Enable switch above if required</span>
          </div>
        ) : (
          <div className="space-y-3 pt-1 border-t border-slate-100 dark:border-slate-800">
            {/* Wall Parameters Input Grid */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Wall Height H (m)
                </label>
                <NumericInput
                  step="0.1"
                  min="0.5"
                  value={wallH}
                  onChange={(e) =>
                    onChange({
                      ...input,
                      enablePartitionWall: true,
                      partitionWallHeight: Number(e.target.value) || 0,
                    })
                  }
                  className="w-full text-xs font-mono py-1.5 px-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Wall Length Lw (m)
                </label>
                <NumericInput
                  step="0.1"
                  min="0.5"
                  value={wallL}
                  onChange={(e) =>
                    onChange({
                      ...input,
                      enablePartitionWall: true,
                      partitionWallLength: Number(e.target.value) || 0,
                    })
                  }
                  className="w-full text-xs font-mono py-1.5 px-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Wall Thickness
                </label>
                <select
                  value={wallThick}
                  onChange={(e) =>
                    onChange({
                      ...input,
                      enablePartitionWall: true,
                      partitionWallThickness: Number(e.target.value) as 150 | 230,
                    })
                  }
                  className="w-full text-xs font-mono py-1.5 px-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                >
                  <option value={150}>150 mm (2.75 kN/m²)</option>
                  <option value={230}>230 mm (3.47 kN/m²)</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Unit Weight of Wall
                </label>
                <div className="py-1.5 px-2 text-xs font-mono bg-slate-100 dark:bg-slate-800 rounded-lg text-blue-700 dark:text-blue-300 font-bold border border-slate-200 dark:border-slate-700">
                  {wallUnitWeight.toFixed(2)} kN/m²
                </div>
              </div>
            </div>

            {/* Step 1 to Step 4 Automated Load Calculation Breakdown */}
            <div className="bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl p-3 text-[11px] font-mono space-y-1.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-1">
                Automated Load Calculation Steps:
              </div>

              <div className="flex justify-between items-center text-slate-600 dark:text-slate-400">
                <span>Step 1: Wall Area (H × Lw)</span>
                <span className="font-semibold text-slate-800 dark:text-slate-200">
                  {wallH.toFixed(2)} m × {wallL.toFixed(2)} m = <strong>{wallArea.toFixed(2)} m²</strong>
                </span>
              </div>

              <div className="flex justify-between items-center text-slate-600 dark:text-slate-400">
                <span>Step 2: Total Wall Load (Area × Unit Wt)</span>
                <span className="font-semibold text-slate-800 dark:text-slate-200">
                  {wallArea.toFixed(2)} m² × {wallUnitWeight.toFixed(2)} kN/m² = <strong>{totalWallLoad.toFixed(2)} kN</strong>
                </span>
              </div>

              <div className="flex justify-between items-center text-slate-600 dark:text-slate-400">
                <span>Step 3: Slab Area</span>
                <span className="font-semibold text-slate-800 dark:text-slate-200">
                  <strong>{slabArea.toFixed(2)} m²</strong>
                </span>
              </div>

              <div className="flex justify-between items-center text-blue-700 dark:text-blue-300 font-semibold pt-1 border-t border-slate-200 dark:border-slate-700">
                <span>Step 4: Additional Partition Wall Load</span>
                <span className="bg-blue-50 dark:bg-blue-950/60 px-2 py-0.5 rounded border border-blue-200 dark:border-blue-800">
                  {totalWallLoad.toFixed(2)} kN / {slabArea.toFixed(2)} m² = <strong>{additionalWallLoad.toFixed(3)} kN/m²</strong>
                </span>
              </div>

              <div className="pt-2 border-t border-slate-200 dark:border-slate-700 space-y-1 text-[10.5px]">
                <div className="flex justify-between text-slate-700 dark:text-slate-300">
                  <span>Revised Total Dead Load Gk:</span>
                  <span className="font-bold text-slate-900 dark:text-white">
                    {selfWeight.toFixed(2)} + {input.deadSuperimposed.toFixed(2)} + {additionalWallLoad.toFixed(2)} = <strong>{deadGk.toFixed(2)} kN/m²</strong>
                  </span>
                </div>
                <div className="flex justify-between text-slate-700 dark:text-slate-300">
                  <span>Revised Factored Load n (1.4Gk + 1.6Qk):</span>
                  <span className="font-bold text-blue-700 dark:text-blue-300">
                    <strong>{factoredLoadN.toFixed(2)} kN/m²</strong>
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </>
  )}

  {mode !== 'inputs' && (
    <>
      {/* ===== TWO-WAY REINFORCEMENT (Deflection Check ONLY on Short-Span Sagging) ===== */}
      {slabType === 'two-way' && !treatedAsOneWay && (
        <>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 shadow-xs space-y-3.5">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
              <div className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                SHORT SPAN (lx = {shortLx} mm)
              </div>
            </div>

            {/* Short-Span Span (Sagging) — ONLY REGION WITH DEFLECTION CHECK */}
            <SlabRegionControl
              title="A. Span Reinforcement (Sagging Moment)"
              subtitle="Mid-span bottom tension reinforcement (Governing deflection check)"
              calcLabel="Calculated Ast Req:"
              minLabel="Minimum Steel As,min:"
              govLabel="Governing Ast req:"
              hideNotice
              moment={xSpanData.moment}
              astCalc={xSpanData.astCalc}
              asMin={xSpanData.asMin}
              asGoverning={xSpanData.asGoverning}
              minGoverns={xSpanData.minGoverns}
              barDiameter={input.providedBarX_span || input.providedBarX || 10}
              spacing={input.providedSpacingX_span || input.providedSpacingX || 200}
              asProvided={xSpanData.asProvided}
              isAdequate={xSpanData.isReinforcementAdequate}
              onSelect={(d, s) =>
                onChange({ ...input, providedBarX_span: d, providedSpacingX_span: s, providedBarX: d, providedSpacingX: s })
              }
              deflection={xSpanData.deflection}
            />

            {/* Short-Span Support (Hogging) — ONLY WHEN CONTINUOUS EDGE EXISTS; NO DEFLECTION CHECK */}
            {regions?.xSupp ? (
              <SlabRegionControl
                title="B. Support Reinforcement (Hogging Moment)"
                subtitle="Continuous edge top reinforcement (No deflection check)"
                calcLabel="Calculated Ast Req:"
                minLabel="Minimum Steel As,min:"
                govLabel="Governing Ast req:"
                hideNotice
                moment={xSuppData.moment}
                astCalc={xSuppData.astCalc}
                asMin={xSuppData.asMin}
                asGoverning={xSuppData.asGoverning}
                minGoverns={xSuppData.minGoverns}
                barDiameter={input.providedBarX_supp || input.providedBarX_span || 10}
                spacing={input.providedSpacingX_supp || input.providedSpacingX_span || 200}
                asProvided={xSuppData.asProvided}
                isAdequate={xSuppData.isReinforcementAdequate}
                onSelect={(d, s) => onChange({ ...input, providedBarX_supp: d, providedSpacingX_supp: s })}
              />
            ) : (
              <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-[10.5px] font-mono text-slate-500">
                B. Support Reinforcement (Hogging): No continuous short-span edge (βsx⁻ = none — hogging moment not applicable).
              </div>
            )}
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 shadow-xs space-y-3.5">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
              <div className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                LONG SPAN (ly = {longLy} mm)
              </div>
            </div>

            {/* Long-Span Span (Sagging) — NO DEFLECTION CHECK */}
            <SlabRegionControl
              title="A. Span Reinforcement (Sagging Moment)"
              subtitle="Mid-span bottom tension reinforcement (No deflection check)"
              calcLabel="Calculated Ast Req:"
              minLabel="Minimum Steel As,min:"
              govLabel="Governing Ast req:"
              hideNotice
              moment={ySpanData.moment}
              astCalc={ySpanData.astCalc}
              asMin={ySpanData.asMin}
              asGoverning={ySpanData.asGoverning}
              minGoverns={ySpanData.minGoverns}
              barDiameter={input.providedBarY_span || input.providedBarY || 10}
              spacing={input.providedSpacingY_span || input.providedSpacingY || 200}
              asProvided={ySpanData.asProvided}
              isAdequate={ySpanData.isReinforcementAdequate}
              onSelect={(d, s) =>
                onChange({ ...input, providedBarY_span: d, providedSpacingY_span: s, providedBarY: d, providedSpacingY: s })
              }
            />

            {/* Long-Span Support (Hogging) — ONLY WHEN CONTINUOUS EDGE EXISTS; NO DEFLECTION CHECK */}
            {regions?.ySupp ? (
              <SlabRegionControl
                title="B. Support Reinforcement (Hogging Moment)"
                subtitle="Continuous edge top reinforcement (No deflection check)"
                calcLabel="Calculated Ast Req:"
                minLabel="Minimum Steel As,min:"
                govLabel="Governing Ast req:"
                hideNotice
                moment={ySuppData.moment}
                astCalc={ySuppData.astCalc}
                asMin={ySuppData.asMin}
                asGoverning={ySuppData.asGoverning}
                minGoverns={ySuppData.minGoverns}
                barDiameter={input.providedBarY_supp || input.providedBarY_span || 10}
                spacing={input.providedSpacingY_supp || input.providedSpacingY_span || 200}
                asProvided={ySuppData.asProvided}
                isAdequate={ySuppData.isReinforcementAdequate}
                onSelect={(d, s) => onChange({ ...input, providedBarY_supp: d, providedSpacingY_supp: s })}
              />
            ) : (
              <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-[10.5px] font-mono text-slate-500">
                B. Support Reinforcement (Hogging): No continuous long-span edge (βsy⁻ = none — hogging moment not applicable).
              </div>
            )}
          </div>
        </>
      )}

      {/* ===== ONE-WAY REINFORCEMENT (also shown when Two-Way has ly/lx > 2.0) ===== */}
      {(slabType === 'one-way' || treatedAsOneWay) && (
        <>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 shadow-xs space-y-3.5">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
              <div className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                MAIN SPAN DIRECTION (Lx = {shortLx} mm{treatedAsOneWay ? ' · Treated as One-Way since ly/lx > 2.0' : ''})
              </div>
            </div>

            <SlabRegionControl
              title="A. Main Span Reinforcement (Sagging — Bottom)"
              subtitle="Primary bottom tension steel with deflection check (cl. 3.4.6.3)"
              calcLabel="Calculated Ast Req:"
              minLabel="Minimum Steel As,min:"
              govLabel="Governing Ast req:"
              hideNotice
              moment={xSpanData.moment}
              astCalc={xSpanData.astCalc}
              asMin={xSpanData.asMin}
              asGoverning={xSpanData.asGoverning}
              minGoverns={xSpanData.minGoverns}
              barDiameter={input.providedBarX_span || input.providedBarX || 10}
              spacing={input.providedSpacingX_span || input.providedSpacingX || 200}
              asProvided={xSpanData.asProvided}
              isAdequate={xSpanData.isReinforcementAdequate}
              onSelect={(d, s) =>
                onChange({ ...input, providedBarX_span: d, providedSpacingX_span: s, providedBarX: d, providedSpacingX: s })
              }
              deflection={xSpanData.deflection}
            />

            {regions?.xSupp && (
              <SlabRegionControl
                title="B. Continuous Support Reinforcement (Hogging — Top)"
                subtitle="Continuous support top tension steel (No deflection check)"
                calcLabel="Calculated Ast Req:"
                minLabel="Minimum Steel As,min:"
                govLabel="Governing Ast req:"
                hideNotice
                moment={xSuppData.moment}
                astCalc={xSuppData.astCalc}
                asMin={xSuppData.asMin}
                asGoverning={xSuppData.asGoverning}
                minGoverns={xSuppData.minGoverns}
                barDiameter={input.providedBarX_supp || input.providedBarX_span || 10}
                spacing={input.providedSpacingX_supp || input.providedSpacingX_span || 200}
                asProvided={xSuppData.asProvided}
                isAdequate={xSuppData.isReinforcementAdequate}
                onSelect={(d, s) => onChange({ ...input, providedBarX_supp: d, providedSpacingX_supp: s })}
              />
            )}
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 shadow-xs space-y-3.5">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
              <div className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                SECONDARY / DISTRIBUTION REINFORCEMENT
              </div>
            </div>

            <SlabRegionControl
              title="Transverse Distribution Steel (Table 3.25)"
              subtitle="Perpendicular to main span — crack & temperature control (No deflection check)"
              calcLabel="Calculated Flexural Req:"
              minLabel="Minimum Steel As,min:"
              govLabel="Governing As,dist req:"
              hideNotice
              moment={0}
              astCalc={0}
              asMin={distData.asMin}
              asGoverning={distData.asGoverning}
              minGoverns={true}
              barDiameter={input.providedBarDist || 8}
              spacing={input.providedSpacingDist || 200}
              asProvided={distData.asProvided}
              isAdequate={distData.isReinforcementAdequate}
              onSelect={(d, s) => onChange({ ...input, providedBarDist: d, providedSpacingDist: s })}
            />
          </div>
        </>
      )}

      {/* ===== CANTILEVER REINFORCEMENT ===== */}
      {slabType === 'cantilever' && (
        <>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 shadow-xs space-y-3.5">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
              <div className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                CANTILEVER MAIN REINFORCEMENT (TOP FACE — Lc = {cantileverSpan} mm)
              </div>
            </div>

            <SlabRegionControl
              title="A. Support Hogging Reinforcement (Main Top Steel)"
              subtitle="Main top tension reinforcement with Cantilever deflection check (Basic L/d = 7)"
              calcLabel="Calculated Ast Req:"
              minLabel="Minimum Steel As,min:"
              govLabel="Governing Ast req:"
              hideNotice
              moment={cantTopData.moment}
              astCalc={cantTopData.astCalc}
              asMin={cantTopData.asMin}
              asGoverning={cantTopData.asGoverning}
              minGoverns={cantTopData.minGoverns}
              barDiameter={input.providedBarCant_top || 12}
              spacing={input.providedSpacingCant_top || 150}
              asProvided={cantTopData.asProvided}
              isAdequate={cantTopData.isReinforcementAdequate}
              onSelect={(d, s) => onChange({ ...input, providedBarCant_top: d, providedSpacingCant_top: s })}
              deflection={cantTopData.deflection}
            />

            <div className="p-2.5 rounded-lg bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800/60 text-[10.5px] font-mono text-blue-900 dark:text-blue-200 flex items-center justify-between">
              <span>Back-Span Anchorage Length (extend main top bars into adjacent span):</span>
              <strong>
                ≥ {calculationData?.backSpanAnchorageMm || Math.max(Math.round(1.5 * cantileverSpan), 45 * (input.providedBarCant_top || 12))} mm
              </strong>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 shadow-xs space-y-3.5">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
              <div className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                SECONDARY / DISTRIBUTION REINFORCEMENT (TOP TRANSVERSE)
              </div>
            </div>

            <SlabRegionControl
              title="B. Transverse Distribution Steel (Table 3.25)"
              subtitle="Perpendicular to cantilever projection — top face (No deflection check)"
              calcLabel="Calculated Flexural Req:"
              minLabel="Minimum Steel As,min:"
              govLabel="Governing As,dist req:"
              hideNotice
              moment={0}
              astCalc={0}
              asMin={distData.asMin}
              asGoverning={distData.asGoverning}
              minGoverns={true}
              barDiameter={input.providedBarDist || 8}
              spacing={input.providedSpacingDist || 200}
              asProvided={distData.asProvided}
              isAdequate={distData.isReinforcementAdequate}
              onSelect={(d, s) => onChange({ ...input, providedBarDist: d, providedSpacingDist: s })}
            />
          </div>
        </>
      )}

      {/* ===== SHEAR CHECK & DESIGN CARD (ONLY WHEN h > 200 mm; SKIPPED WITH NO SHEAR RISK WHEN h <= 200 mm) ===== */}
      {(calculationData?.isShearSkipped ||
        (Array.isArray(calculationData?.shearChecks) && calculationData.shearChecks.length > 0)) && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 shadow-xs space-y-3">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
            <div>
              <div className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                {calculationData?.isShearSkipped
                  ? 'SHEAR CHECK (BS 8110 CL. 3.5.5 & TABLE 3.16)'
                  : `SHEAR CHECK & DESIGN (${slabType === 'two-way' && !treatedAsOneWay ? 'BS 8110 Table 3.15, Table 3.8 & Table 3.16' : 'BS 8110 Cl. 3.5.5, Table 3.8 & Table 3.16'})`}
              </div>
              <div className="text-[10px] font-mono text-slate-500 mt-0.5">
                {calculationData?.isShearSkipped
                  ? `Thickness check: h = ${input.thickness} mm ≤ 200 mm · Shear check applies only when h > 200 mm`
                  : `h = ${input.thickness} mm > 200 mm · Checked at every supported edge · v_max = ${(calculationData.vMaxLimit ?? 4.0).toFixed(2)} N/mm²`}
              </div>
            </div>
            <span
              className={`flex items-center gap-1 font-mono font-bold px-2 py-0.5 rounded text-[10px] border ${
                calculationData.isShearSkipped
                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                  : calculationData.isShearPass
                    ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                    : 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300 border-rose-200 dark:border-rose-800'
              }`}
            >
              {calculationData.isShearPass ? <CheckCircle2 className="w-3 h-3" /> : <AlertCircle className="w-3 h-3" />}
              {calculationData.isShearSkipped
                ? 'NO SHEAR RISK'
                : calculationData.isShearPass
                  ? calculationData.hasDesignedShearLinks
                    ? 'SHEAR LINKS DESIGNED'
                    : 'SHEAR PASS'
                  : 'SHEAR FAIL'}
            </span>
          </div>

          {calculationData.isShearSkipped ? (
            <div className="p-3 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/70 text-[11px] text-emerald-900 dark:text-emerald-200 flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
              <span>
                <strong>No Shear Risk — Shear Check Skipped:</strong> Slab thickness{' '}
                <strong>h = {input.thickness} mm (≤ 200 mm)</strong>. Per BS 8110-1:1997 Cl. 3.5.5 &amp; Table 3.16 Note 1, shear check and shear reinforcement design are performed only when slab thickness <code>h &gt; 200 mm</code>.
              </span>
            </div>
          ) : (
            <>
              {calculationData.requiresThicknessIncrease && (
                <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-[11px] text-rose-800 dark:text-rose-300 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
                  <span>
                    <strong>Increase Slab Thickness or Concrete Grade:</strong> Shear stress <code>v &gt; v_max</code> ({(calculationData.vMaxLimit ?? 4.0).toFixed(2)} N/mm²). Per BS 8110 Cl. 3.5.5.2, <code>v</code> must never exceed <code>min(0.8√fcu, 5)</code> N/mm² even with shear links.
                  </span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {calculationData.shearChecks.map((sc: any, idx: number) => (
                  <div
                    key={`shear-edge-${idx}`}
                    className={`p-3 rounded-xl border text-[10.5px] font-mono space-y-1.5 ${
                      !sc.isPass
                        ? 'bg-rose-50/60 dark:bg-rose-950/25 border-rose-300 dark:border-rose-800'
                        : sc.linkDesign
                          ? 'bg-amber-50/60 dark:bg-amber-950/25 border-amber-300 dark:border-amber-800'
                          : 'bg-slate-50 dark:bg-slate-800/70 border-slate-200 dark:border-slate-700/80'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-900 dark:text-white text-[11px]">{sc.edgeLabel}</span>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[9.5px] font-bold ${
                          !sc.isPass
                            ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                            : sc.linkDesign
                              ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                              : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                        }`}
                      >
                        {!sc.isPass
                          ? 'FAIL'
                          : sc.shearDesignMode === 'min-links'
                            ? 'MIN LINKS'
                            : sc.shearDesignMode === 'designed-links'
                              ? 'LINKS DESIGNED'
                              : 'PASS'}
                      </span>
                    </div>
                    <div className="flex justify-between text-slate-600 dark:text-slate-400">
                      <span>
                        {sc.bvSymbol === 'coeff' ? 'Shear Coeff' : sc.bvSymbol} = {sc.bv}, d = {sc.d} mm
                      </span>
                      <span className="font-semibold text-slate-800 dark:text-slate-200">V = {sc.V.toFixed(2)} kN/m</span>
                    </div>
                    <div className="flex justify-between text-slate-600 dark:text-slate-400 pt-1 border-t border-slate-200/70 dark:border-slate-700/70">
                      <span>
                        v = <strong className={sc.isPass ? 'text-slate-900 dark:text-white' : 'text-rose-700 dark:text-rose-300'}>{sc.v.toFixed(2)}</strong> N/mm²
                      </span>
                      <span>
                        vc = <strong className="text-slate-900 dark:text-white">{sc.vc.toFixed(2)}</strong> N/mm²
                      </span>
                    </div>
                    <div className="text-[9.5px] text-slate-500">
                      As = {sc.asProvided} mm²/m ({sc.steelRatioPct.toFixed(2)}%) · {sc.v.toFixed(2)} {sc.v <= sc.vc ? '≤' : '>'} {sc.vc.toFixed(2)} &amp; {sc.v <= sc.vMax ? '≤' : '>'} {sc.vMax.toFixed(2)}
                    </div>
                    {sc.linkDesign && (
                      <div className="pt-1.5 border-t border-amber-200/80 dark:border-amber-800/60 text-[10px] text-amber-900 dark:text-amber-200 space-y-0.5">
                        <div className="font-bold">
                          Table 3.16 Shear Design: {sc.linkDesign.summaryLabel}
                        </div>
                        <div className="text-[9.5px] text-amber-800/90 dark:text-amber-300/90">
                          Asv/sv prov = {sc.linkDesign.asvOverSvProv.toFixed(3)} ≥ req {sc.linkDesign.asvOverSvReq.toFixed(3)} mm²/mm (fyv = {sc.linkDesign.fyvUsed} N/mm²)
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      )}
    </>
  )}
    </div>
  );
};

// ======================== STAIRCASE INSPECTOR (HALF-TURN / DOG-LEGGED BS 8110-1:1997) ========================
export const StairInspector: React.FC<{
  input: StairInput;
  onChange: (val: StairInput) => void;
  reqAst?: number;
  calculationData?: any;
  mode?: 'inputs' | 'reinforcement' | 'all';
}> = ({ input, onChange, calculationData, mode = 'all' }) => {
  // Live Step 1 geometry checks (storey-height-first total risers)
  const Hfloor = input.floorHeight || 3000;
  const R = input.riser || 150;
  const G = input.going || 290;
  const Lwell = input.wellLength || 4000;
  const Bwell = input.wellWidth || 2550;
  const gGap = input.stairwellGap ?? 150;
  const identicalFlights = input.identicalFlights !== false;
  const autoFlightW = Math.max(0, Bwell - gGap) / 2;
  const Bflight1 = autoFlightW;
  const Bflight2 = autoFlightW;

  const comfortFormula = 2 * R + G;
  const isComfortOk = comfortFormula >= 580 && comfortFormula <= 600;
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
  const isStoreyHeightCovered =
    isWholeTotalRisers && Math.abs(totalRiseCovered - Hfloor) < 1;

  const NG1 = NR1 - 1;
  const Lgoing1 = NG1 * G;
  const NG2 = NR2 - 1;
  const Lgoing2 = NG2 * G;
  const maxGoingMm = Math.max(Lgoing1, Lgoing2);

  const flight1EndSupport: FlightEndSupportType =
    input.flight1EndSupport || (input.enableSecondLanding ? 'second-landing' : 'beam-wall');
  const flight2EndSupport: FlightEndSupportType =
    input.flight2EndSupport || (input.enableSecondLanding ? 'second-landing' : 'beam-wall');
  const flight1SupportWidth =
    input.flight1SupportWidth ?? Math.round((input.flightSupportBearing ?? 115) * 2);
  const flight2SupportWidth =
    input.flight2SupportWidth ??
    Math.round((input.flight2SupportBearing ?? input.flightSupportBearing ?? 115) * 2);

  const enableSecondLanding =
    Boolean(input.enableSecondLanding) ||
    flight1EndSupport === 'second-landing' ||
    flight2EndSupport === 'second-landing';
  const areFlightsIdentical =
    identicalFlights &&
    flight1EndSupport === flight2EndSupport &&
    (flight1EndSupport !== 'beam-wall' || flight1SupportWidth === flight2SupportWidth);

  const Llanding2 = enableSecondLanding ? Math.max(300, input.secondLandingLength || 1200) : 0;
  const Llanding = Math.max(0, Lwell - maxGoingMm - (enableSecondLanding ? Llanding2 : 0));
  const maxFlightW = Math.max(Bflight1, Bflight2);
  const isLandingWidthOk = Llanding >= maxFlightW && (!enableSecondLanding || Llanding2 >= maxFlightW);
  const requiredWellW = Bflight1 + gGap + Bflight2;
  const isWellWidthOk = Bflight1 > 0 && Bflight2 > 0 && Bwell >= requiredWellW - 1e-6;

  const hyp = Math.sqrt(R * R + G * G);
  const cosTheta = G / hyp;
  const secTheta = hyp / G;
  const slopeDeg = (Math.atan(R / G) * 180) / Math.PI;

  const fl1 = calculationData?.flight1;
  const fl2 = calculationData?.flight2;
  const land = calculationData?.landing;
  const land2 = calculationData?.landing2;
  const suggestedWellLength = Math.ceil((maxGoingMm + Llanding2 + maxFlightW) / 50) * 50;

  return (
    <div className="space-y-4">
      {mode !== 'reinforcement' && (
        <>
          {/* SECTION 1: STEP 1 — STAIRWELL & STEP GEOMETRY */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 shadow-xs space-y-3">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
              <div className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                Step 1: Stairwell Plan &amp; Step Proportioning
              </div>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                {identicalFlights
                  ? `H_flight = ${Hflight1.toFixed(0)} mm`
                  : `H1 = ${Hflight1} · H2 = ${Hflight2} mm`}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-[10.5px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Floor-to-Floor H (mm)
                </label>
                <NumericInput
                  step="50"
                  value={input.floorHeight}
                  onChange={(e) => onChange({ ...input, floorHeight: Number(e.target.value) || 3000 })}
                  className="w-full text-xs font-mono py-1.5 px-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-[10.5px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Stairwell Length L_well (mm)
                </label>
                <NumericInput
                  step="100"
                  value={input.wellLength}
                  onChange={(e) => onChange({ ...input, wellLength: Number(e.target.value) || 4000 })}
                  className="w-full text-xs font-mono py-1.5 px-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-[10.5px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Stairwell Width B_well (mm)
                </label>
                <NumericInput
                  step="50"
                  value={input.wellWidth}
                  onChange={(e) => {
                    const nextWellW = Number(e.target.value) || 2550;
                    const nextB = Math.max(0, nextWellW - gGap) / 2;
                    onChange({
                      ...input,
                      wellWidth: nextWellW,
                      flightWidth1: nextB,
                      flightWidth2: nextB,
                    });
                  }}
                  className="w-full text-xs font-mono py-1.5 px-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label
                  className="block text-[10.5px] font-medium text-slate-600 dark:text-slate-400 mb-1"
                  title="Clear horizontal space between Flight 1 and Flight 2 (enter 0 if flights abut directly)"
                >
                  Gap Between Flights (mm)
                </label>
                <NumericInput
                  step="25"
                  min="0"
                  value={input.stairwellGap}
                  onChange={(e) => {
                    const nextGap = Math.max(0, Number(e.target.value) || 0);
                    const nextB = Math.max(0, Bwell - nextGap) / 2;
                    onChange({
                      ...input,
                      stairwellGap: nextGap,
                      flightWidth1: nextB,
                      flightWidth2: nextB,
                    });
                  }}
                  className="w-full text-xs font-mono py-1.5 px-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[10.5px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Flight Width B (Auto, mm)
                </label>
                <div
                  className={`w-full text-xs font-mono py-1.5 px-2 bg-slate-100 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 rounded-lg font-bold flex items-center justify-between ${
                    Bflight1 > 0 ? 'text-blue-700 dark:text-blue-300' : 'text-rose-600 dark:text-rose-400'
                  }`}
                  title="Auto-calculated for both flights: (B_well - Gap) / 2"
                >
                  <span>{Number.isInteger(Bflight1) ? Bflight1 : Bflight1.toFixed(1)} mm</span>
                  <span className="text-[9px] font-normal text-slate-500">
                    (B_well − gap)/2
                  </span>
                </div>
              </div>
              <div>
                <label className="block text-[10.5px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Riser R (mm)
                </label>
                <NumericInput
                  step="5"
                  value={input.riser}
                  onChange={(e) => onChange({ ...input, riser: Number(e.target.value) || 150 })}
                  className="w-full text-xs font-mono py-1.5 px-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-[10.5px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Going G (mm)
                </label>
                <NumericInput
                  step="5"
                  value={input.going}
                  onChange={(e) => onChange({ ...input, going: Number(e.target.value) || 290 })}
                  className="w-full text-xs font-mono py-1.5 px-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[10.5px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Finishes g_fin (kN/m²)
                </label>
                <NumericInput
                  step="0.25"
                  value={input.finishes}
                  onChange={(e) => onChange({ ...input, finishes: Number(e.target.value) || 0 })}
                  className="w-full text-xs font-mono py-1.5 px-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-[10.5px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Characteristic Live Load Qk (kN/m²)
                </label>
                <NumericInput
                  step="0.5"
                  value={input.liveLoad}
                  onChange={(e) => onChange({ ...input, liveLoad: Math.max(0, Number(e.target.value)) })}
                  className="w-full text-xs font-mono py-1.5 px-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                />
              </div>
            </div>

            {/* Live Geometry & Space Verification Dashboard */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-[10px] font-mono bg-slate-50 dark:bg-slate-800/80 p-2.5 rounded-lg border border-slate-200 dark:border-slate-700">
              <div>
                <span className="text-slate-500 block">2R + G (580–600):</span>
                <strong className={isComfortOk ? 'text-emerald-600' : 'text-rose-600'}>
                  {comfortFormula} mm {isComfortOk ? '✔' : '✗'}
                </strong>
              </div>
              <div>
                <span className="text-slate-500 block">Total Risers &amp; Split:</span>
                <strong className={isStoreyHeightCovered ? 'text-emerald-600' : 'text-amber-600'}>
                  {NR1} + {NR2} = {NR1 + NR2} ({totalRiseCovered} mm) {isStoreyHeightCovered ? '✔' : '✗'}
                </strong>
              </div>
              <div>
                <span className="text-slate-500 block">Going Length L_going:</span>
                <strong className="text-slate-900 dark:text-white">
                  {identicalFlights ? `${Lgoing1} mm` : `F1=${Lgoing1} · F2=${Lgoing2} mm`}
                </strong>
              </div>
              <div>
                <span className="text-slate-500 block">
                  {enableSecondLanding ? 'Landing 1 L_land,1 ≥ B_fl:' : 'Landing L_land ≥ B_fl:'}
                </span>
                <div className="flex items-center gap-1.5 flex-wrap">
                  <strong className={Llanding >= maxFlightW ? 'text-emerald-600' : 'text-rose-600'}>
                    {Llanding} mm {Llanding >= maxFlightW ? '≥' : '<'} {maxFlightW} mm
                  </strong>
                  {enableSecondLanding && Llanding < maxFlightW && (
                    <button
                      type="button"
                      onClick={() => onChange({ ...input, wellLength: suggestedWellLength })}
                      className="text-[9px] px-1.5 py-0.5 rounded bg-blue-600 text-white hover:bg-blue-700 cursor-pointer font-sans font-semibold"
                    >
                      Auto-fit L_well ({suggestedWellLength})
                    </button>
                  )}
                </div>
              </div>
              <div>
                <span className="text-slate-500 block">Auto Flight Width:</span>
                <strong className={isWellWidthOk ? 'text-emerald-600' : 'text-rose-600'}>
                  {Number.isInteger(Bflight1) ? Bflight1 : Bflight1.toFixed(1)} mm each
                </strong>
              </div>
              <div>
                <span className="text-slate-500 block">Slope (cosθ / secθ):</span>
                <strong className="text-blue-700 dark:text-blue-400">
                  {cosTheta.toFixed(3)} / {secTheta.toFixed(3)} ({slopeDeg.toFixed(1)}°)
                </strong>
              </div>
            </div>
          </div>

          {/* SECTION 2 (SEPARATED): FLIGHT MODELLING (FLIGHT 1 & FLIGHT 2) */}
          <div className="bg-white dark:bg-slate-900 border-2 border-blue-200/80 dark:border-blue-900/60 rounded-xl p-4 shadow-xs space-y-3">
            <div className="flex items-center justify-between border-b border-blue-100 dark:border-blue-900/50 pb-2">
              <div className="text-xs font-bold text-blue-900 dark:text-blue-300 uppercase tracking-wider">
                Section A — Flight Modelling (Flight 1 &amp; Flight 2)
              </div>
            </div>

            <div>
              <label className="block text-[10.5px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                Trial Waist Thickness h (mm)
              </label>
              <NumericInput
                step="5"
                value={input.waist}
                onChange={(e) => onChange({ ...input, waist: Number(e.target.value) || 175 })}
                className="w-full sm:w-1/2 text-xs font-mono py-1.5 px-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
              />
            </div>

            {/* Independent Flight 1 Bottom Support & Flight 2 Top Support */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Flight 1 Bottom Support */}
              <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-lg p-2.5 space-y-2">
                <label className="block text-[10.5px] font-semibold text-slate-700 dark:text-slate-200">
                  Flight 1 Bottom End Support
                </label>
                <select
                  aria-label="Flight 1 Bottom End Support"
                  value={flight1EndSupport}
                  onChange={(e) => {
                    const nextType = e.target.value as FlightEndSupportType;
                    const needsSecondLanding =
                      nextType === 'second-landing' || flight2EndSupport === 'second-landing';
                    onChange({
                      ...input,
                      flight1EndSupport: nextType,
                      enableSecondLanding: needsSecondLanding ? true : input.enableSecondLanding,
                      ...(nextType === 'second-landing'
                        ? {
                            secondLandingLength: input.secondLandingLength ?? 1200,
                            secondLandingThickness: input.secondLandingThickness ?? input.landingThickness ?? input.waist,
                            secondLandingSupportBearing: input.secondLandingSupportBearing ?? input.landingSupportBearing ?? 115,
                          }
                        : {}),
                    });
                  }}
                  className="w-full text-xs font-mono py-1.5 px-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                >
                  <option value="beam-wall">Beam/Wall</option>
                  <option value="second-landing">Second Landing</option>
                  <option value="floor-slab">Floor Slab</option>
                </select>
                {flight1EndSupport === 'beam-wall' ? (
                  <div>
                    <label className="block text-[10px] font-medium text-slate-500 dark:text-slate-400 mb-0.5">
                      Beam / Wall Width b_sup,1 (mm)
                    </label>
                    <div className="flex items-center gap-2">
                      <NumericInput
                        step="10"
                        min="0"
                        value={flight1SupportWidth}
                        onChange={(e) => {
                          const w = Math.max(0, Number(e.target.value) || 0);
                          onChange({
                            ...input,
                            flight1SupportWidth: w,
                            flightSupportBearing: w / 2,
                          });
                        }}
                        className="w-full text-xs font-mono py-1 px-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                      />
                      <span className="text-[10px] font-mono text-blue-700 dark:text-blue-300 shrink-0">
                        +{(flight1SupportWidth / 2).toFixed(0)} mm
                      </span>
                    </div>
                  </div>
                ) : flight1EndSupport === 'floor-slab' ? (
                  <div className="text-[10px] font-mono text-blue-700 dark:text-blue-300">
                    Adds +900 mm floor strip to l_flight,1
                  </div>
                ) : (
                  <div className="text-[10px] font-mono text-teal-700 dark:text-teal-300">
                    Adds +{Math.min(0.5 * Llanding2, 900).toFixed(0)} mm (½ L_land,2) to l_flight,1
                  </div>
                )}
              </div>

              {/* Flight 2 Top Support */}
              <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-lg p-2.5 space-y-2">
                <label className="block text-[10.5px] font-semibold text-slate-700 dark:text-slate-200">
                  Flight 2 Top End Support
                </label>
                <select
                  aria-label="Flight 2 Top End Support"
                  value={flight2EndSupport}
                  onChange={(e) => {
                    const nextType = e.target.value as FlightEndSupportType;
                    const needsSecondLanding =
                      nextType === 'second-landing' || flight1EndSupport === 'second-landing';
                    onChange({
                      ...input,
                      flight2EndSupport: nextType,
                      enableSecondLanding: needsSecondLanding ? true : input.enableSecondLanding,
                      ...(nextType === 'second-landing'
                        ? {
                            secondLandingLength: input.secondLandingLength ?? 1200,
                            secondLandingThickness: input.secondLandingThickness ?? input.landingThickness ?? input.waist,
                            secondLandingSupportBearing: input.secondLandingSupportBearing ?? input.landingSupportBearing ?? 115,
                          }
                        : {}),
                    });
                  }}
                  className="w-full text-xs font-mono py-1.5 px-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                >
                  <option value="beam-wall">Beam/Wall</option>
                  <option value="second-landing">Second Landing</option>
                  <option value="floor-slab">Floor Slab</option>
                </select>
                {flight2EndSupport === 'beam-wall' ? (
                  <div>
                    <label className="block text-[10px] font-medium text-slate-500 dark:text-slate-400 mb-0.5">
                      Beam / Wall Width b_sup,2 (mm)
                    </label>
                    <div className="flex items-center gap-2">
                      <NumericInput
                        step="10"
                        min="0"
                        value={flight2SupportWidth}
                        onChange={(e) => {
                          const w = Math.max(0, Number(e.target.value) || 0);
                          onChange({
                            ...input,
                            flight2SupportWidth: w,
                            flight2SupportBearing: w / 2,
                          });
                        }}
                        className="w-full text-xs font-mono py-1 px-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                      />
                      <span className="text-[10px] font-mono text-indigo-700 dark:text-indigo-300 shrink-0">
                        +{(flight2SupportWidth / 2).toFixed(0)} mm
                      </span>
                    </div>
                  </div>
                ) : flight2EndSupport === 'floor-slab' ? (
                  <div className="text-[10px] font-mono text-indigo-700 dark:text-indigo-300">
                    Adds +900 mm floor strip to l_flight,2
                  </div>
                ) : (
                  <div className="text-[10px] font-mono text-teal-700 dark:text-teal-300">
                    Adds +{Math.min(0.5 * Llanding2, 900).toFixed(0)} mm (½ L_land,2) to l_flight,2
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center justify-between bg-slate-50 dark:bg-slate-800/70 p-2.5 rounded-lg border border-slate-200 dark:border-slate-700">
              <div>
                <div className="text-[11px] font-semibold text-slate-800 dark:text-slate-200">
                  Identical Flight 1 &amp; Flight 2
                </div>
                <div className="text-[9.5px] text-slate-500 font-mono">
                  Uncheck to model asymmetric Flight 2
                </div>
              </div>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={identicalFlights}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    const defaultF1 = Math.ceil(totalRisers / 2);
                    const nextF1 = checked
                      ? Math.max(2, Math.floor(totalRisers / 2))
                      : Math.max(2, Math.min(totalRisers - 2, input.flight1Risers ?? defaultF1));
                    const nextF2 = checked ? nextF1 : totalRisers - nextF1;
                    onChange({
                      ...input,
                      identicalFlights: checked,
                      flightWidth1: autoFlightW,
                      flightWidth2: autoFlightW,
                      flight1Risers: nextF1,
                      flight2Risers: nextF2,
                      providedFlight2BarDiameter: input.providedFlight2BarDiameter ?? input.providedFlightBarDiameter,
                      providedFlight2Spacing: input.providedFlight2Spacing ?? input.providedFlightSpacing,
                      providedFlight2DistDiameter: input.providedFlight2DistDiameter ?? input.providedFlightDistDiameter,
                      providedFlight2DistSpacing: input.providedFlight2DistSpacing ?? input.providedFlightDistSpacing,
                    });
                  }}
                  className="sr-only peer"
                />
                <div className="w-9 h-5 bg-slate-200 rounded-full peer dark:bg-slate-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-blue-600"></div>
              </label>
            </div>

            {identicalFlights && isWholeTotalRisers && !isEvenTotalRisers && (
              <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-amber-900 dark:text-amber-200">
                <span>
                  Storey height <strong>H = {Hfloor} mm</strong> requires <strong>{totalRisers} risers</strong> (odd), which cannot be split equally across two identical flights ({NR1} + {NR2} = {NR1 + NR2} risers = {totalRiseCovered} mm).
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const f1 = Math.ceil(totalRisers / 2);
                    const f2 = totalRisers - f1;
                    onChange({
                      ...input,
                      identicalFlights: false,
                      flight1Risers: f1,
                      flight2Risers: f2,
                      providedFlight2BarDiameter: input.providedFlight2BarDiameter ?? input.providedFlightBarDiameter,
                      providedFlight2Spacing: input.providedFlight2Spacing ?? input.providedFlightSpacing,
                      providedFlight2DistDiameter: input.providedFlight2DistDiameter ?? input.providedFlightDistDiameter,
                      providedFlight2DistSpacing: input.providedFlight2DistSpacing ?? input.providedFlightDistSpacing,
                    });
                  }}
                  className="text-[10px] font-semibold px-2.5 py-1 rounded-md bg-amber-600 text-white hover:bg-amber-700 cursor-pointer shrink-0"
                >
                  Split as {Math.ceil(totalRisers / 2)} + {Math.floor(totalRisers / 2)} (Asymmetric)
                </button>
              </div>
            )}

            {!identicalFlights && (
              <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10.5px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Flight 1 Risers N_R,1 (2 – {Math.max(2, totalRisers - 2)})
                    </label>
                    <NumericInput
                      min={2}
                      max={Math.max(2, totalRisers - 2)}
                      value={NR1}
                      onChange={(e) => {
                        const rawVal = Number(e.target.value) || Math.ceil(totalRisers / 2);
                        const clampedF1 = Math.max(2, Math.min(Math.max(2, totalRisers - 2), Math.round(rawVal)));
                        const autoF2 = totalRisers - clampedF1;
                        onChange({
                          ...input,
                          flight1Risers: clampedF1,
                          flight2Risers: autoF2,
                        });
                      }}
                      className="w-full text-xs font-mono py-1.5 px-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                    />
                    <div className="text-[9.5px] text-slate-500 font-mono mt-0.5">
                      H1 = {Hflight1} mm · N_G,1 = {NG1} · L_going,1 = {Lgoing1} mm
                    </div>
                  </div>

                  <div>
                    <label className="block text-[10.5px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Flight 2 Risers N_R,2 (Auto)
                    </label>
                    <div
                      className="w-full text-xs font-mono py-1.5 px-2 bg-slate-100 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 rounded-lg font-bold text-indigo-700 dark:text-indigo-300 flex items-center justify-between"
                      title="Auto-calculated so H1 + H2 = H_floor"
                    >
                      <span>{NR2} risers</span>
                      <span className="text-[9px] font-normal text-slate-500">
                        {totalRisers} − {NR1}
                      </span>
                    </div>
                    <div className="text-[9.5px] text-slate-500 font-mono mt-0.5">
                      H2 = {Hflight2} mm · N_G,2 = {NG2} · L_going,2 = {Lgoing2} mm
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block text-[10.5px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Flight 2 Width B2 (Auto, mm)
                  </label>
                  <div
                    className={`w-full sm:w-1/2 text-xs font-mono py-1.5 px-2 bg-slate-100 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 rounded-lg font-bold flex items-center justify-between ${
                      Bflight2 > 0 ? 'text-blue-700 dark:text-blue-300' : 'text-rose-600 dark:text-rose-400'
                    }`}
                    title="Auto-calculated: (B_well - Gap) / 2"
                  >
                    <span>{Number.isInteger(Bflight2) ? Bflight2 : Bflight2.toFixed(1)} mm</span>
                    <span className="text-[9px] font-normal text-slate-500">(B_well − gap)/2</span>
                  </div>
                </div>
              </div>
            )}

            {/* Live Flight Modelling Preview Strip */}
            {fl1 && (
              <div className="bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200/80 dark:border-blue-800/50 rounded-lg p-2.5 text-[10.5px] font-mono grid grid-cols-2 sm:grid-cols-4 gap-2">
                <div>
                  <span className="text-slate-500 block">
                    {!areFlightsIdentical && fl2 ? 'Eff. Spans (F1 / F2):' : 'Eff. Span l_flight:'}
                  </span>
                  <strong className="text-blue-800 dark:text-blue-200">
                    {!areFlightsIdentical && fl2
                      ? `${fl1.effectiveSpanM.toFixed(2)} / ${fl2.effectiveSpanM.toFixed(2)} m`
                      : `${fl1.effectiveSpanM.toFixed(2)} m`}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500 block">ULS Going w_u:</span>
                  <strong className="text-slate-900 dark:text-white">{fl1.wuGoing.toFixed(2)} kN/m</strong>
                </div>
                <div>
                  <span className="text-slate-500 block">ULS Land Strip:</span>
                  <strong className="text-slate-900 dark:text-white">{fl1.wuLand.toFixed(2)} kN/m</strong>
                </div>
                <div>
                  <span className="text-slate-500 block">
                    {!areFlightsIdentical && fl2 ? 'Transferred R_land (F1/F2):' : 'Transferred R_land:'}
                  </span>
                  <strong className="text-indigo-700 dark:text-indigo-300">
                    {!areFlightsIdentical && fl2
                      ? `${fl1.rLand.toFixed(2)} / ${fl2.rLand.toFixed(2)} kN/m`
                      : `${fl1.rLand.toFixed(2)} kN/m →`}
                  </strong>
                </div>
              </div>
            )}
          </div>

          {/* SECTION 3 (SEPARATED): INTERMEDIATE HALF-LANDING MODELLING */}
          <div className="bg-white dark:bg-slate-900 border-2 border-emerald-200/80 dark:border-emerald-900/60 rounded-xl p-4 shadow-xs space-y-3">
            <div className="flex items-center justify-between border-b border-emerald-100 dark:border-emerald-900/50 pb-2">
              <div className="text-xs font-bold text-emerald-900 dark:text-emerald-300 uppercase tracking-wider">
                Section B — Intermediate Half-Landing Modelling
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[10.5px] font-medium text-slate-600 dark:text-slate-400">
                    Landing Thickness h_land (mm)
                  </label>
                  {input.landingThickness !== input.waist && (
                    <button
                      type="button"
                      onClick={() => onChange({ ...input, landingThickness: input.waist })}
                      className="text-[9.5px] text-blue-600 hover:underline cursor-pointer"
                    >
                      Match waist
                    </button>
                  )}
                </div>
                <NumericInput
                  step="5"
                  value={input.landingThickness}
                  onChange={(e) => onChange({ ...input, landingThickness: Number(e.target.value) || input.waist })}
                  className="w-full text-xs font-mono py-1.5 px-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-[10.5px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Side Bearing Offset (per side, mm)
                </label>
                <NumericInput
                  step="10"
                  min="0"
                  value={input.landingSupportBearing}
                  onChange={(e) =>
                    onChange({ ...input, landingSupportBearing: Math.max(0, Number(e.target.value) || 0) })
                  }
                  className="w-full text-xs font-mono py-1.5 px-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                />
              </div>
            </div>

            {/* Live Half-Landing Modelling Preview Strip */}
            {land && (
              <div className="bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-800/50 rounded-lg p-2.5 text-[10.5px] font-mono grid grid-cols-2 sm:grid-cols-4 gap-2">
                <div>
                  <span className="text-slate-500 block">Eff. Span l_land:</span>
                  <strong className="text-emerald-800 dark:text-emerald-200">{land.effectiveSpanM.toFixed(3)} m</strong>
                </div>
                <div>
                  <span className="text-slate-500 block">Own Load (50%):</span>
                  <strong className="text-slate-900 dark:text-white">{land.wuOwn.toFixed(2)} kN/m</strong>
                </div>
                <div>
                  <span className="text-slate-500 block">From Flights (R/L):</span>
                  <strong className="text-slate-900 dark:text-white">
                    +{(land.wuFromFlights ?? Math.max(land.wuFromFlight1, land.wuFromFlight2)).toFixed(2)} kN/m²
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500 block">Side Reaction R_side:</span>
                  <strong className="text-emerald-800 dark:text-emerald-200">{land.rSideMax.toFixed(2)} kN/m</strong>
                </div>
              </div>
            )}
          </div>

          {/* SECTION C (OPTIONAL): SECOND LANDING MODELLING */}
          <div
            className={`bg-white dark:bg-slate-900 rounded-xl p-4 shadow-xs space-y-3 transition-colors ${
              enableSecondLanding
                ? 'border-2 border-teal-200/80 dark:border-teal-900/60'
                : 'border border-slate-200 dark:border-slate-800'
            }`}
          >
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
                  <span>Section C — Second Landing</span>
                  <span className="text-[9.5px] font-mono font-normal normal-case px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400">
                    Optional
                  </span>
                </div>
                {!enableSecondLanding && (
                  <div className="text-[10px] text-slate-500 font-mono mt-0.5">
                    Enable to add and design a second landing at the opposite end of the flights
                  </div>
                )}
              </div>
              <label className="relative inline-flex items-center cursor-pointer shrink-0">
                <input
                  type="checkbox"
                  aria-label="Enable Second Landing"
                  checked={enableSecondLanding}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    onChange({
                      ...input,
                      enableSecondLanding: checked,
                      flight1EndSupport: !checked && flight1EndSupport === 'second-landing' ? 'beam-wall' : flight1EndSupport,
                      flight2EndSupport: checked
                        ? flight1EndSupport === 'second-landing'
                          ? flight2EndSupport
                          : 'second-landing'
                        : flight2EndSupport === 'second-landing'
                          ? 'beam-wall'
                          : flight2EndSupport,
                      secondLandingLength: input.secondLandingLength ?? 1200,
                      secondLandingThickness: input.secondLandingThickness ?? input.landingThickness ?? input.waist,
                      secondLandingSupportBearing: input.secondLandingSupportBearing ?? input.landingSupportBearing ?? 115,
                    });
                  }}
                  className="sr-only peer"
                />
                <div className="w-9 h-5 bg-slate-200 rounded-full peer dark:bg-slate-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-teal-600"></div>
              </label>
            </div>

            {enableSecondLanding && (
              <div className="space-y-3 pt-2 border-t border-teal-100 dark:border-teal-900/50">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[10.5px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Second Landing Length L_land,2 (mm)
                    </label>
                    <NumericInput
                      step="50"
                      min="300"
                      value={input.secondLandingLength ?? 1200}
                      onChange={(e) =>
                        onChange({ ...input, secondLandingLength: Math.max(300, Number(e.target.value) || 1200) })
                      }
                      className="w-full text-xs font-mono py-1.5 px-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-[10.5px] font-medium text-slate-600 dark:text-slate-400">
                        Thickness h_land,2 (mm)
                      </label>
                      {(input.secondLandingThickness ?? input.landingThickness) !== input.landingThickness && (
                        <button
                          type="button"
                          onClick={() => onChange({ ...input, secondLandingThickness: input.landingThickness })}
                          className="text-[9.5px] text-teal-600 hover:underline cursor-pointer"
                        >
                          Match Landing 1
                        </button>
                      )}
                    </div>
                    <NumericInput
                      step="5"
                      min="100"
                      value={input.secondLandingThickness ?? input.landingThickness}
                      onChange={(e) =>
                        onChange({
                          ...input,
                          secondLandingThickness: Number(e.target.value) || input.landingThickness,
                        })
                      }
                      className="w-full text-xs font-mono py-1.5 px-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                    />
                  </div>

                  <div>
                    <label className="block text-[10.5px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Side Bearing Offset (per side, mm)
                    </label>
                    <NumericInput
                      step="10"
                      min="0"
                      value={input.secondLandingSupportBearing ?? input.landingSupportBearing}
                      onChange={(e) =>
                        onChange({
                          ...input,
                          secondLandingSupportBearing: Math.max(0, Number(e.target.value) || 0),
                        })
                      }
                      className="w-full text-xs font-mono py-1.5 px-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                    />
                  </div>
                </div>

                {Llanding < maxFlightW && (
                  <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-amber-900 dark:text-amber-200">
                    <span>
                      Stairwell length <strong>L_well = {Lwell} mm</strong> leaves only{' '}
                      <strong>L_land,1 = {Llanding} mm</strong> (&lt; B_flight {maxFlightW} mm) once L_land,2 = {Llanding2} mm is added.
                    </span>
                    <button
                      type="button"
                      onClick={() => onChange({ ...input, wellLength: suggestedWellLength })}
                      className="text-[10px] font-semibold px-2.5 py-1 rounded-md bg-amber-600 text-white hover:bg-amber-700 cursor-pointer shrink-0"
                    >
                      Auto-fit L_well → {suggestedWellLength} mm
                    </button>
                  </div>
                )}

                {land2 && (
                  <div className="bg-teal-50/70 dark:bg-teal-950/30 border border-teal-200/80 dark:border-teal-800/50 rounded-lg p-2.5 text-[10.5px] font-mono grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <div>
                      <span className="text-slate-500 block">Eff. Span l_land,2:</span>
                      <strong className="text-teal-800 dark:text-teal-200">{land2.effectiveSpanM.toFixed(3)} m</strong>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Own Load (50%):</span>
                      <strong className="text-slate-900 dark:text-white">{land2.wuOwn.toFixed(2)} kN/m</strong>
                    </div>
                    <div>
                      <span className="text-slate-500 block">From Flights (R/L2):</span>
                      <strong className="text-slate-900 dark:text-white">
                        +{(land2.wuFromFlights ?? Math.max(land2.wuFromFlight1, land2.wuFromFlight2)).toFixed(2)} kN/m²
                      </strong>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Side Reaction R_side,2:</span>
                      <strong className="text-teal-800 dark:text-teal-200">{land2.rSideMax.toFixed(2)} kN/m</strong>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </>
      )}

      {/* POST-DESIGN SECTIONS (SEPARATED FLIGHT & LANDING REINFORCEMENT + DETAILING) */}
      {mode !== 'inputs' && fl1 && land && (
        <>
          {/* FLIGHT 1 & FLIGHT 2 DESIGN & REINFORCEMENT */}
          <div className="bg-white dark:bg-slate-900 border-2 border-blue-200/80 dark:border-blue-900/60 rounded-xl p-4 shadow-xs space-y-3.5">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
              <div>
                <div className="text-xs font-bold text-blue-900 dark:text-blue-300 uppercase tracking-wider">
                  {areFlightsIdentical
                    ? 'Step 3: Flight 1 & Flight 2 Design & Reinforcement'
                    : 'Step 3A: Flight 1 Design & Reinforcement'}
                </div>
                <div className="text-[10px] text-slate-500 font-mono">
                  {!areFlightsIdentical ? `N_R,1 = ${fl1.numRisers} (H1 = ${fl1.riseMm} mm) · ` : ''}l_flight = {fl1.effectiveSpanM.toFixed(2)} m · R_floor = {fl1.rFloor.toFixed(2)} kN/m · R_land = {fl1.rLand.toFixed(2)} kN/m
                </div>
              </div>
              <span className="text-xs font-mono font-bold text-blue-700 dark:text-blue-400">
                M_flight = {fl1.maxMoment.toFixed(2)} kNm/m
              </span>
            </div>

            <SlabRegionControl
              title="A. Flight Main Bottom Reinforcement (Longitudinal)"
              subtitle={`d = ${fl1.d.toFixed(0)} mm · K = ${fl1.K.toFixed(3)} · Min = ${fl1.asMin} mm²/m · Max = ${fl1.asMax} mm²/m`}
              calcLabel="Calculated Ast Req:"
              minLabel="Minimum Steel As,min:"
              govLabel="Governing As,req:"
              deflLabel={`Flight Deflection (Table 3.9, Basic l/d = ${fl1.basicRatio}${fl1.qualifiesFor115 ? ' · 1.15× applied' : ''}):`}
              hideNotice
              moment={fl1.maxMoment}
              astCalc={fl1.astCalc}
              asMin={fl1.asMin}
              asGoverning={fl1.asReq}
              minGoverns={fl1.asMin > fl1.astCalc}
              barDiameter={input.providedFlightBarDiameter ?? fl1.barMain}
              spacing={input.providedFlightSpacing ?? fl1.spMain}
              asProvided={fl1.asProv}
              isAdequate={fl1.isSteelPass}
              onSelect={(d, s) => onChange({ ...input, providedFlightBarDiameter: d, providedFlightSpacing: s })}
              deflection={{
                basicRatio: fl1.basicRatio,
                fs: fl1.fs,
                MF: fl1.MF,
                actualSpanOverD: fl1.actualSpanOverD,
                allowableSpanOverD: fl1.allowableSpanOverD,
                isAdequate: fl1.isDeflPass,
              }}
            />

            {/* Flight Distribution Steel + Shear Check */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl p-3 space-y-2">
                <div className="text-[11px] font-bold text-slate-800 dark:text-slate-200">
                  B. Flight Transverse Distribution Steel (Table 3.25)
                </div>
                <SlabRebarDropdown
                  label={`Distribution Bars (Req ≥ ${fl1.asMin} mm²/m)`}
                  selectedDiameter={input.providedFlightDistDiameter ?? fl1.barDist}
                  selectedSpacing={input.providedFlightDistSpacing ?? fl1.spDist}
                  reqArea={fl1.asMin}
                  onSelect={(d, s) => onChange({ ...input, providedFlightDistDiameter: d, providedFlightDistSpacing: s })}
                />
              </div>

              <div className="bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl p-3 text-[10.5px] font-mono space-y-1.5 flex flex-col justify-between">
                <div>
                  <div className="text-[11px] font-bold text-slate-800 dark:text-slate-200 font-sans mb-1.5">
                    C. Flight Shear Check (Table 3.8)
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Max Shear V_max:</span>
                    <strong>{fl1.vMax.toFixed(2)} kN/m</strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Shear Stress v vs vc:</span>
                    <strong className={fl1.isShearPass ? 'text-emerald-600' : 'text-rose-600'}>
                      {fl1.shearStressV.toFixed(2)} {fl1.isShearPass ? '≤' : '>'} {fl1.vc.toFixed(2)} N/mm² ({fl1.isShearPass ? 'OK ✔' : 'FAIL'})
                    </strong>
                  </div>
                </div>
                <div className="pt-1.5 border-t border-slate-200 dark:border-slate-700 text-[9.5px] text-slate-600 dark:text-slate-400">
                  Span Moment Basis: <strong>Simply Supported (pin-supported static equilibrium)</strong>
                </div>
              </div>
            </div>
          </div>

          {/* STEP 3B: FLIGHT 2 DESIGN & REINFORCEMENT (SEPARATE REBAR WHEN FLIGHTS DIFFER) */}
          {!areFlightsIdentical && fl2 && (
            <div className="bg-white dark:bg-slate-900 border-2 border-indigo-200/80 dark:border-indigo-900/60 rounded-xl p-4 shadow-xs space-y-3.5">
              <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
                <div>
                  <div className="text-xs font-bold text-indigo-900 dark:text-indigo-300 uppercase tracking-wider">
                    Step 3B: Flight 2 Design &amp; Reinforcement
                  </div>
                  <div className="text-[10px] text-slate-500 font-mono">
                    N_R,2 = {fl2.numRisers} (H2 = {fl2.riseMm} mm) · l_flight,2 = {fl2.effectiveSpanM.toFixed(2)} m · R_floor,2 = {fl2.rFloor.toFixed(2)} kN/m · R_land,2 = {fl2.rLand.toFixed(2)} kN/m
                  </div>
                </div>
                <span className="text-xs font-mono font-bold text-indigo-700 dark:text-indigo-400">
                  M_flight,2 = {fl2.maxMoment.toFixed(2)} kNm/m
                </span>
              </div>

              <SlabRegionControl
                title="A. Flight 2 Main Bottom Reinforcement (Longitudinal)"
                subtitle={`d = ${fl2.d.toFixed(0)} mm · K = ${fl2.K.toFixed(3)} · Min = ${fl2.asMin} mm²/m · Max = ${fl2.asMax} mm²/m`}
                calcLabel="Calculated Ast Req:"
                minLabel="Minimum Steel As,min:"
                govLabel="Governing As,req:"
                deflLabel={`Flight 2 Deflection (Table 3.9, Basic l/d = ${fl2.basicRatio}${fl2.qualifiesFor115 ? ' · 1.15× applied' : ''}):`}
                hideNotice
                moment={fl2.maxMoment}
                astCalc={fl2.astCalc}
                asMin={fl2.asMin}
                asGoverning={fl2.asReq}
                minGoverns={fl2.asMin > fl2.astCalc}
                barDiameter={input.providedFlight2BarDiameter ?? fl2.barMain}
                spacing={input.providedFlight2Spacing ?? fl2.spMain}
                asProvided={fl2.asProv}
                isAdequate={fl2.isSteelPass}
                onSelect={(d, s) =>
                  onChange({ ...input, providedFlight2BarDiameter: d, providedFlight2Spacing: s })
                }
                deflection={{
                  basicRatio: fl2.basicRatio,
                  fs: fl2.fs,
                  MF: fl2.MF,
                  actualSpanOverD: fl2.actualSpanOverD,
                  allowableSpanOverD: fl2.allowableSpanOverD,
                  isAdequate: fl2.isDeflPass,
                }}
              />

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl p-3 space-y-2">
                  <div className="text-[11px] font-bold text-slate-800 dark:text-slate-200">
                    B. Flight 2 Transverse Distribution Steel (Table 3.25)
                  </div>
                  <SlabRebarDropdown
                    label={`Distribution Bars (Req ≥ ${fl2.asMin} mm²/m)`}
                    selectedDiameter={input.providedFlight2DistDiameter ?? fl2.barDist}
                    selectedSpacing={input.providedFlight2DistSpacing ?? fl2.spDist}
                    reqArea={fl2.asMin}
                    onSelect={(d, s) =>
                      onChange({ ...input, providedFlight2DistDiameter: d, providedFlight2DistSpacing: s })
                    }
                  />
                </div>

                <div className="bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl p-3 text-[10.5px] font-mono space-y-1.5 flex flex-col justify-between">
                  <div>
                    <div className="text-[11px] font-bold text-slate-800 dark:text-slate-200 font-sans mb-1.5">
                      C. Flight 2 Shear Check (Table 3.8)
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Max Shear V_max:</span>
                      <strong>{fl2.vMax.toFixed(2)} kN/m</strong>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Shear Stress v vs vc:</span>
                      <strong className={fl2.isShearPass ? 'text-emerald-600' : 'text-rose-600'}>
                        {fl2.shearStressV.toFixed(2)} {fl2.isShearPass ? '≤' : '>'} {fl2.vc.toFixed(2)} N/mm² ({fl2.isShearPass ? 'OK ✔' : 'FAIL'})
                      </strong>
                    </div>
                  </div>
                  <div className="pt-1.5 border-t border-slate-200 dark:border-slate-700 text-[9.5px] text-slate-600 dark:text-slate-400">
                    Span Moment Basis: <strong>Simply Supported (pin-supported static equilibrium)</strong>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* INTERMEDIATE HALF-LANDING DESIGN & REINFORCEMENT */}
          <div className="bg-white dark:bg-slate-900 border-2 border-emerald-200/80 dark:border-emerald-900/60 rounded-xl p-4 shadow-xs space-y-3.5">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
              <div>
                <div className="text-xs font-bold text-emerald-900 dark:text-emerald-300 uppercase tracking-wider">
                  {enableSecondLanding && land2
                    ? 'Step 4A: Intermediate Half-Landing Design & Reinforcement'
                    : 'Step 4: Intermediate Half-Landing Design & Reinforcement'}
                </div>
                <div className="text-[10px] text-slate-500 font-mono">
                  l_land = {land.effectiveSpanM.toFixed(3)} m · R_side = {land.rSideMax.toFixed(2)} kN/m · Own ULS (50%) = {land.wuOwn.toFixed(2)} + Flight Transfer = {(land.wuFromFlights ?? Math.max(land.wuFromFlight1, land.wuFromFlight2)).toFixed(2)} kN/m²
                </div>
              </div>
              <span className="text-xs font-mono font-bold text-emerald-700 dark:text-emerald-400">
                M_land = {land.maxMoment.toFixed(2)} kNm/m
              </span>
            </div>

            <SlabRegionControl
              title="A. Half-Landing Main Transverse Reinforcement (Bottom)"
              subtitle={`d_land = ${land.d.toFixed(0)} mm · K = ${land.K.toFixed(3)} · Min = ${land.asMin} mm²/m · Max = ${land.asMax} mm²/m`}
              calcLabel="Calculated Ast Req:"
              minLabel="Minimum Steel As,min:"
              govLabel="Governing As,req:"
              deflLabel="Half-Landing Deflection (Standard Table 3.9 — No 1.15×):"
              hideNotice
              moment={land.maxMoment}
              astCalc={land.astCalc}
              asMin={land.asMin}
              asGoverning={land.asReq}
              minGoverns={land.asMin > land.astCalc}
              barDiameter={input.providedLandingBarDiameter ?? land.barMain}
              spacing={input.providedLandingSpacing ?? land.spMain}
              asProvided={land.asProv}
              isAdequate={land.isSteelPass}
              onSelect={(d, s) => onChange({ ...input, providedLandingBarDiameter: d, providedLandingSpacing: s })}
              deflection={{
                basicRatio: land.basicRatio,
                fs: land.fs,
                MF: land.MF,
                actualSpanOverD: land.actualSpanOverD,
                allowableSpanOverD: land.allowableSpanOverD,
                isAdequate: land.isDeflPass,
              }}
            />

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl p-3 space-y-2">
                <div className="text-[11px] font-bold text-slate-800 dark:text-slate-200">
                  B. Half-Landing Secondary Distribution Steel (Table 3.25)
                </div>
                <SlabRebarDropdown
                  label={`Distribution Bars (Req ≥ ${land.asMin} mm²/m)`}
                  selectedDiameter={input.providedLandingDistDiameter ?? land.barDist}
                  selectedSpacing={input.providedLandingDistSpacing ?? land.spDist}
                  reqArea={land.asMin}
                  onSelect={(d, s) => onChange({ ...input, providedLandingDistDiameter: d, providedLandingDistSpacing: s })}
                />
              </div>

              <div className="bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl p-3 text-[10.5px] font-mono space-y-1.5 flex flex-col justify-between">
                <div>
                  <div className="text-[11px] font-bold text-slate-800 dark:text-slate-200 font-sans mb-1.5">
                    C. Half-Landing Shear Check (Table 3.8)
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Side Wall Reaction R_side:</span>
                    <strong>{land.rSideMax.toFixed(2)} kN/m</strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Shear Stress v vs vc:</span>
                    <strong className={land.isShearPass ? 'text-emerald-600' : 'text-rose-600'}>
                      {land.shearStressV.toFixed(2)} {land.isShearPass ? '≤' : '>'} {land.vc.toFixed(2)} N/mm² ({land.isShearPass ? 'OK ✔' : 'FAIL'})
                    </strong>
                  </div>
                </div>
                <div className="pt-1.5 border-t border-slate-200 dark:border-slate-700 text-[9.5px] text-slate-600 dark:text-slate-400">
                  Support &amp; Load: <strong>Simply Supported · Conservative uniform UDL (M = wl²/8)</strong>
                </div>
              </div>
            </div>
          </div>

          {/* SECOND LANDING DESIGN & REINFORCEMENT (OPTIONAL — ONLY WHEN ENABLED) */}
          {enableSecondLanding && land2 && (
            <div className="bg-white dark:bg-slate-900 border-2 border-teal-200/80 dark:border-teal-900/60 rounded-xl p-4 shadow-xs space-y-3.5">
              <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
                <div>
                  <div className="text-xs font-bold text-teal-900 dark:text-teal-300 uppercase tracking-wider">
                    Step 4B: Second Landing Design &amp; Reinforcement
                  </div>
                  <div className="text-[10px] text-slate-500 font-mono">
                    l_land,2 = {land2.effectiveSpanM.toFixed(3)} m · R_side,2 = {land2.rSideMax.toFixed(2)} kN/m · Own ULS (50%) = {land2.wuOwn.toFixed(2)} + Flight Transfer = {(land2.wuFromFlights ?? Math.max(land2.wuFromFlight1, land2.wuFromFlight2)).toFixed(2)} kN/m²
                  </div>
                </div>
                <span className="text-xs font-mono font-bold text-teal-700 dark:text-teal-400">
                  M_land,2 = {land2.maxMoment.toFixed(2)} kNm/m
                </span>
              </div>

              <SlabRegionControl
                title="A. Second Landing Main Transverse Reinforcement (Bottom)"
                subtitle={`d_land,2 = ${land2.d.toFixed(0)} mm · K = ${land2.K.toFixed(3)} · Min = ${land2.asMin} mm²/m · Max = ${land2.asMax} mm²/m`}
                calcLabel="Calculated Ast Req:"
                minLabel="Minimum Steel As,min:"
                govLabel="Governing As,req:"
                deflLabel="Second Landing Deflection (Standard Table 3.9 — No 1.15×):"
                hideNotice
                moment={land2.maxMoment}
                astCalc={land2.astCalc}
                asMin={land2.asMin}
                asGoverning={land2.asReq}
                minGoverns={land2.asMin > land2.astCalc}
                barDiameter={input.providedLanding2BarDiameter ?? land2.barMain}
                spacing={input.providedLanding2Spacing ?? land2.spMain}
                asProvided={land2.asProv}
                isAdequate={land2.isSteelPass}
                onSelect={(d, s) =>
                  onChange({ ...input, providedLanding2BarDiameter: d, providedLanding2Spacing: s })
                }
                deflection={{
                  basicRatio: land2.basicRatio,
                  fs: land2.fs,
                  MF: land2.MF,
                  actualSpanOverD: land2.actualSpanOverD,
                  allowableSpanOverD: land2.allowableSpanOverD,
                  isAdequate: land2.isDeflPass,
                }}
              />

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl p-3 space-y-2">
                  <div className="text-[11px] font-bold text-slate-800 dark:text-slate-200">
                    B. Second Landing Secondary Distribution Steel (Table 3.25)
                  </div>
                  <SlabRebarDropdown
                    label={`Distribution Bars (Req ≥ ${land2.asMin} mm²/m)`}
                    selectedDiameter={input.providedLanding2DistDiameter ?? land2.barDist}
                    selectedSpacing={input.providedLanding2DistSpacing ?? land2.spDist}
                    reqArea={land2.asMin}
                    onSelect={(d, s) =>
                      onChange({ ...input, providedLanding2DistDiameter: d, providedLanding2DistSpacing: s })
                    }
                  />
                </div>

                <div className="bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl p-3 text-[10.5px] font-mono space-y-1.5 flex flex-col justify-between">
                  <div>
                    <div className="text-[11px] font-bold text-slate-800 dark:text-slate-200 font-sans mb-1.5">
                      C. Second Landing Shear Check (Table 3.8)
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Side Wall Reaction R_side,2:</span>
                      <strong>{land2.rSideMax.toFixed(2)} kN/m</strong>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Shear Stress v vs vc:</span>
                      <strong className={land2.isShearPass ? 'text-emerald-600' : 'text-rose-600'}>
                        {land2.shearStressV.toFixed(2)} {land2.isShearPass ? '≤' : '>'} {land2.vc.toFixed(2)} N/mm² ({land2.isShearPass ? 'OK ✔' : 'FAIL'})
                      </strong>
                    </div>
                  </div>
                  <div className="pt-1.5 border-t border-slate-200 dark:border-slate-700 text-[9.5px] text-slate-600 dark:text-slate-400">
                    Support &amp; Load: <strong>Simply Supported · Conservative uniform UDL (M = wl²/8)</strong>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* STEP 5: DETAILING & ANCHORAGE CHECKS (BS 8110-1:1997 Cl. 3.12) */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 shadow-xs space-y-2.5">
            <div className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider border-b border-slate-100 dark:border-slate-800 pb-2">
              Step 5: Detailing &amp; Anchorage Checks (BS 8110-1:1997 Clause 3.12)
            </div>
            <div className="space-y-2 text-[10.5px] font-mono">
              <div className="p-2.5 rounded-lg bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 text-amber-900 dark:text-amber-200">
                <strong>Re-entrant Corner Detailing (Cl. 3.12.8):</strong> Cross (scissor) bottom tension bars straight into the opposite compression face at the Flight 2 / Half-Landing junction — never bend continuously around the internal corner. Tension anchorage length: <strong>Flight 1 l_anch ≥ {calculationData.lAnchFlightMm} mm</strong>{!areFlightsIdentical && calculationData.lAnchFlight2Mm ? <>, <strong>Flight 2 l_anch ≥ {calculationData.lAnchFlight2Mm} mm</strong></> : null}, <strong>Landing 1 l_anch ≥ {calculationData.lAnchLandMm} mm</strong>{enableSecondLanding && calculationData.lAnchLand2Mm ? <>, <strong>Landing 2 l_anch ≥ {calculationData.lAnchLand2Mm} mm</strong></> : null} (Table 3.26).
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 flex justify-between items-center">
                  <span className="text-slate-600 dark:text-slate-400">Max Bar Spacing (≤ 3d, 750mm):</span>
                  <strong className={calculationData.isAllSpacingPass ? 'text-emerald-600' : 'text-rose-600'}>
                    {calculationData.isAllSpacingPass ? 'PASS ✔' : 'CHECK SPACING'}
                  </strong>
                </div>
                <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 flex justify-between items-center">
                  <span className="text-slate-600 dark:text-slate-400">End Support Anchorage (Cl. 3.12.9.4):</span>
                  <strong className="text-blue-700 dark:text-blue-400">≥ 50% Btm Bars</strong>
                </div>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
};

// ======================== BEAM SUB-MODULES CARD ========================
export const BeamSubModulesCard: React.FC = () => (
  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3 shadow-xs">
    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-2">
      Beam Design Category Sub-Modules
    </div>
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
      {/* Simply Supported Beam */}
      <div
        className="flex items-center justify-between px-3 py-2 rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 opacity-60 cursor-not-allowed select-none"
        title="Simply Supported Beam - Coming Soon"
      >
        <span className="text-xs font-medium text-slate-600 dark:text-slate-400">Simply Supported Beam</span>
        <span className="text-[9.5px] font-mono px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-400">
          Coming Soon
        </span>
      </div>

      {/* Continuous Beam */}
      <div
        className="flex items-center justify-between px-3 py-2 rounded-lg border border-blue-500 bg-blue-50/80 dark:bg-blue-950/60 shadow-xs cursor-default"
        title="Continuous Beam - Active BS 8110 Hardy Cross Engine"
      >
        <div className="flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-blue-600"></span>
          <span className="text-xs font-bold text-blue-900 dark:text-blue-200">Continuous Beam</span>
        </div>
        <span className="text-[9.5px] font-mono px-1.5 py-0.5 rounded bg-blue-600 text-white font-bold">
          Active
        </span>
      </div>

      {/* Torsional Beam */}
      <div
        className="flex items-center justify-between px-3 py-2 rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 opacity-60 cursor-not-allowed select-none"
        title="Torsional Beam - Coming Soon"
      >
        <span className="text-xs font-medium text-slate-600 dark:text-slate-400">Torsional Beam</span>
        <span className="text-[9.5px] font-mono px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-400">
          Coming Soon
        </span>
      </div>
    </div>
  </div>
);

// ======================== CONTINUOUS BEAM INSPECTOR ========================
export const BeamInspector: React.FC<{
  input: BeamInput;
  onChange: (val: BeamInput) => void;
  reqAstBottom?: number;
  reqAstTop?: number;
  calculationData?: any;
  mode?: 'inputs' | 'reinforcement' | 'all';
  hideSubModules?: boolean;
}> = ({ input, onChange, reqAstBottom, reqAstTop, calculationData, mode = 'all', hideSubModules = false }) => {
  const currentSpanIndex = Math.min(input.selectedSpanIndex || 0, input.spans.length - 1);
  const currentSpan = input.spans[currentSpanIndex] || input.spans[0];
  const numSpans = input.spans.length;
  const [showLoadCasePicker, setShowLoadCasePicker] = useState(false);

  const availableLoadCases = getAvailableBeamLoadCases(input.spans);
  const rawSelectedIds =
    Array.isArray(input.selectedLoadCaseIds) && input.selectedLoadCaseIds.length > 0
      ? input.selectedLoadCaseIds.filter((id) => availableLoadCases.some((c) => c.id === id))
      : [];
  const activeLoadCaseIds =
    rawSelectedIds.length > 0 ? rawSelectedIds : availableLoadCases.map((c) => c.id);
  const isAllCasesSelected = activeLoadCaseIds.length === availableLoadCases.length;

  const handleToggleLoadCase = (caseId: string) => {
    const isCurrentlySelected = activeLoadCaseIds.includes(caseId);
    if (isCurrentlySelected) {
      if (activeLoadCaseIds.length <= 1) return; // Always keep at least 1 load case active
      const next = activeLoadCaseIds.filter((id) => id !== caseId);
      onChange({ ...input, selectedLoadCaseIds: next });
    } else {
      const nextSet = new Set([...activeLoadCaseIds, caseId]);
      const ordered = availableLoadCases.map((c) => c.id).filter((id) => nextSet.has(id));
      onChange({
        ...input,
        selectedLoadCaseIds: ordered.length === availableLoadCases.length ? undefined : ordered,
      });
    }
  };

  const currentSpanLetter = String.fromCharCode(65 + currentSpanIndex);
  const nextSpanLetter = String.fromCharCode(66 + currentSpanIndex);
  const currentSpanName = `Span ${currentSpanLetter}${nextSpanLetter}`;

  // Add a new span (up to 15 spans)
  const handleAddSpan = () => {
    if (numSpans >= 15) return;
    const newIdx = numSpans;
    const newSpanLetter = String.fromCharCode(65 + newIdx);
    const endSpanLetter = String.fromCharCode(66 + newIdx);

    const newSpanSec = currentSpan.sectionType || input.sectionType || 'l-beam';
    const newSpanLength = 4500;
    const newSpanWidth = currentSpan.width || 225;

    const baseNewSpan: BeamSpan = {
      id: `span-${newIdx + 1}`,
      name: `Span ${newSpanLetter}${endSpanLetter}`,
      sectionType: newSpanSec,
      length: newSpanLength,
      width: newSpanWidth,
      depth: currentSpan.depth || 450,
      slabThickness: currentSpan.slabThickness || 150,
      flangeWidth: calculateEffectiveFlangeWidth(newSpanSec, newSpanWidth, newSpanLength),
      wallHeight: 3.0,
      wallThickness: 225,
      wallDensity: 20,
      includePlaster: true,
      slabTransferType: 'trapezoidal',
      slabLx: 3500,
      slabLy: 4500,
      slabGk: 6.0,
      slabQk: 1.5,
      ...(newSpanSec === 't-beam'
        ? {
            slab2SameAsSide1: false,
            slab2TransferType: 'trapezoidal' as const,
            slab2Lx: 3500,
            slab2Ly: 4500,
            slab2Gk: 6.0,
            slab2Qk: 1.5,
          }
        : {}),
      deadLoadGk: 24.5,
      liveLoadQk: 2.2,
      leftSupport: 'continuous',
      rightSupport: newIdx === 14 ? 'pinned' : 'continuous',
      providedBottomBarCount: 3,
      providedBottomBarDiameter: 16,
      providedLinkDiameter: 8,
      providedLinkSpacing: 150,
    };
    const newSpanLoads = calculateSpanLoads(baseNewSpan);
    const newSpan: BeamSpan = {
      ...baseNewSpan,
      deadLoadGk: newSpanLoads.totalGk,
      liveLoadQk: newSpanLoads.totalQk,
      flangeWidth: newSpanLoads.flangeBf,
    };

    // Update supports: previous last span rightSupport is now continuous
    const updatedSpans = input.spans.map((s, i) => {
      if (i === numSpans - 1) {
        return { ...s, rightSupport: 'continuous' as const };
      }
      return s;
    });

    onChange({
      ...input,
      spans: [...updatedSpans, newSpan],
      selectedSpanIndex: newIdx,
    });
  };

  // Remove a span
  const handleRemoveSpan = (idx: number) => {
    if (numSpans <= 1) return;
    const filtered = input.spans.filter((_, i) => i !== idx);

    // Ensure first left is pinned and last right is pinned
    filtered[0].leftSupport = 'pinned';
    filtered[filtered.length - 1].rightSupport = 'pinned';

    onChange({
      ...input,
      spans: filtered,
      selectedSpanIndex: Math.min(currentSpanIndex, filtered.length - 1),
    });
  };

  // Update parameters of the active span
  const handleUpdateSpan = (updates: Partial<BeamSpan>) => {
    const updatedSpans = input.spans.map((s, i) => {
      if (i !== currentSpanIndex) return s;
      const merged = { ...s, ...updates };

      // Recompute load values when geometry or loading parameters change
      const calculated = calculateSpanLoads(merged);
      return {
        ...merged,
        deadLoadGk: calculated.totalGk,
        liveLoadQk: calculated.totalQk,
        flangeWidth: calculated.flangeBf,
      };
    });

    onChange({ ...input, spans: updatedSpans });
  };

  // Update parameters of any span by index
  const handleUpdateSpanByIndex = (spanIdx: number, updates: Partial<BeamSpan>) => {
    const updatedSpans = input.spans.map((s, i) => {
      if (i !== spanIdx) return s;
      const merged = { ...s, ...updates };
      const calculated = calculateSpanLoads(merged);
      return {
        ...merged,
        deadLoadGk: calculated.totalGk,
        liveLoadQk: calculated.totalQk,
        flangeWidth: calculated.flangeBf,
      };
    });
    onChange({ ...input, spans: updatedSpans });
  };

  // Support reinforcement update
  const handleUpdateSupportRebar = (
    suppIdx: number,
    suppName: string,
    barCount: number,
    barDiam: BarDiameter
  ) => {
    const existing = input.supportReinforcements || [];
    const foundIdx = existing.findIndex((sr) => sr.supportIndex === suppIdx);
    let updated = [...existing];
    if (foundIdx >= 0) {
      updated[foundIdx] = { supportIndex: suppIdx, supportName: suppName, providedTopBarCount: barCount, providedTopBarDiameter: barDiam };
    } else {
      updated.push({ supportIndex: suppIdx, supportName: suppName, providedTopBarCount: barCount, providedTopBarDiameter: barDiam });
    }
    onChange({ ...input, supportReinforcements: updated });
  };

  // Active span calculated loads
  const activeSpanSectionType = currentSpan.sectionType || input.sectionType || 'l-beam';
  const currentLoads = calculateSpanLoads(
    currentSpan.sectionType ? currentSpan : { ...currentSpan, sectionType: activeSpanSectionType }
  );
  const envelopeData = calculationData?.envelope;

  return (
    <div className="space-y-4">
      {mode !== 'reinforcement' && (
        <>
          {/* Sub-Modules Category Selector */}
          {!hideSubModules && <BeamSubModulesCard />}

          {/* 1. Beam Spans Manager & Section Type Strip */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 shadow-xs">
            <div className="flex justify-between items-center mb-3">
              <div>
                <div className="text-xs font-semibold text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
                  <span>Continuous Beam Spans Manager</span>
                </div>
                <div className="text-[10px] text-slate-500 font-mono mt-0.5">
                  Configure up to 15 continuous spans with knife-edge column supports
                </div>
              </div>

              <button
                type="button"
                onClick={handleAddSpan}
                disabled={numSpans >= 15}
                className="flex items-center gap-1 text-[11px] font-medium text-blue-600 hover:text-blue-700 bg-blue-50 dark:bg-blue-950/40 px-2.5 py-1.5 rounded-lg border border-blue-200 dark:border-blue-800 disabled:opacity-50 transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Span ({numSpans}/15)</span>
              </button>
            </div>

            {/* Span Navigation Tabs with Per-Span Section Type Badges */}
            <div className="flex gap-1.5 overflow-x-auto pb-1 mb-3 scrollbar-thin">
              {input.spans.map((s, i) => {
                const sName = s.name || `Span ${String.fromCharCode(65 + i)}${String.fromCharCode(66 + i)}`;
                const isSelected = currentSpanIndex === i;
                return (
                  <button
                    key={`span-tab-${i}`}
                    type="button"
                    onClick={() => onChange({ ...input, selectedSpanIndex: i })}
                    className={`text-xs px-3 py-1.5 rounded-lg shrink-0 font-mono transition-all cursor-pointer border flex items-center gap-1.5 ${
                      isSelected
                        ? 'bg-slate-900 text-white dark:bg-blue-600 border-slate-900 dark:border-blue-600 font-bold shadow-xs'
                        : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <span>{sName}</span>
                  </button>
                );
              })}
            </div>

            {/* 2. Active Span Geometry Card */}
            <div className="bg-slate-50 dark:bg-slate-800/60 p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 space-y-3">
              <div className="flex justify-between items-center text-xs font-semibold text-slate-800 dark:text-slate-200 border-b border-slate-200/80 dark:border-slate-700 pb-2">
                <span>Configure Geometry & Section Type: {currentSpanName}</span>
                {numSpans > 1 && (
                  <button
                    type="button"
                    onClick={() => handleRemoveSpan(currentSpanIndex)}
                    className="text-rose-600 hover:text-rose-700 flex items-center gap-1 text-[11px] font-medium transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete {currentSpanName}</span>
                  </button>
                )}
              </div>

              {/* Per-Span Section Type Selector (L-Beam / T-Beam / Rectangular) */}
              {(() => {
                const activeSpanSec = currentSpan.sectionType || input.sectionType || 'l-beam';
                return (
                  <>
                    <div className="space-y-1.5">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                        <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300">
                          Section Type for {currentSpanName}
                        </label>
                        <span className="text-[10px] font-mono text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/60 px-2 py-0.5 rounded border border-blue-200 dark:border-blue-800 break-words">
                          {activeSpanSec === 'rectangular'
                            ? `bf = bw = ${currentSpan.width} mm (Rectangular)`
                            : activeSpanSec === 't-beam'
                            ? `bf = ${currentSpan.width} + 0.2(0.7 × ${currentSpan.length}) = ${currentLoads.flangeBf.toFixed(1)} mm (T-Beam)`
                            : `bf = ${currentSpan.width} + 0.1(0.7 × ${currentSpan.length}) = ${currentLoads.flangeBf.toFixed(1)} mm (L-Beam)`}
                        </span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        {(['l-beam', 't-beam', 'rectangular'] as BeamSectionType[]).map((sec) => {
                          const isSecSelected = activeSpanSec === sec;
                          return (
                            <button
                              key={sec}
                              type="button"
                              onClick={() => {
                                if (sec === 't-beam' && currentSpan.slab2TransferType === undefined) {
                                  handleUpdateSpan({
                                    sectionType: sec,
                                    slab2SameAsSide1: false,
                                    slab2TransferType: currentSpan.slabTransferType || 'none',
                                    slab2Lx: currentSpan.slabLx ?? 3930,
                                    slab2Ly: currentSpan.slabLy ?? 5110,
                                    slab2Gk: currentSpan.slabGk ?? 6.0,
                                    slab2Qk: currentSpan.slabQk ?? 1.5,
                                    uniformSlab2Gk: currentSpan.uniformSlabGk ?? 0,
                                    uniformSlab2Qk: currentSpan.uniformSlabQk ?? 0,
                                  });
                                } else {
                                  handleUpdateSpan({ sectionType: sec, slab2SameAsSide1: false });
                                }
                              }}
                              className={`text-xs py-2 px-2.5 rounded-lg font-medium capitalize border transition-all cursor-pointer text-center ${
                                isSecSelected
                                  ? 'bg-blue-600 text-white border-blue-600 font-bold shadow-xs'
                                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100'
                              }`}
                            >
                              {sec === 'l-beam' && 'L-Beam (Edge)'}
                              {sec === 't-beam' && 'T-Beam (Internal)'}
                              {sec === 'rectangular' && 'Rectangular'}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      <div>
                        <label className="block text-[10px] text-slate-500 mb-0.5 font-medium">Span Length L (mm)</label>
                        <NumericInput
                          step="100"
                          min="1000"
                          value={currentSpan.length}
                          onChange={(e) => handleUpdateSpan({ length: Number(e.target.value) || 4000 })}
                          className="w-full text-xs font-mono py-1.5 px-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-500 mb-0.5 font-medium">Web Width bw (mm)</label>
                        <NumericInput
                          step="25"
                          min="150"
                          value={currentSpan.width}
                          onChange={(e) => handleUpdateSpan({ width: Number(e.target.value) || 225 })}
                          className="w-full text-xs font-mono py-1.5 px-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-500 mb-0.5 font-medium">Total Depth h (mm)</label>
                        <NumericInput
                          step="25"
                          min="200"
                          value={currentSpan.depth}
                          onChange={(e) => handleUpdateSpan({ depth: Number(e.target.value) || 450 })}
                          className="w-full text-xs font-mono py-1.5 px-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-500 mb-0.5 font-medium">Slab Thickness hf (mm)</label>
                        <NumericInput
                          step="25"
                          min="75"
                          value={currentSpan.slabThickness ?? 150}
                          onChange={(e) => handleUpdateSpan({ slabThickness: Number(e.target.value) || 150 })}
                          className="w-full text-xs font-mono py-1.5 px-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                        />
                      </div>
                    </div>
                  </>
                );
              })()}
            </div>
          </div>

          {/* 3. Loading Inputs per Span (Wall, Plaster, Slab Transfer Yield-Lines) */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-2.5">
              <div>
                <div className="text-xs font-semibold text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
                  <span>Loading Inputs: {currentSpanName}</span>
                  <span className="text-[10px] font-normal normal-case px-2 py-0.5 rounded-full bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 font-mono">
                    Span {currentSpanIndex + 1} of {numSpans}
                  </span>
                </div>
                <div className="text-[10px] text-slate-500 font-mono mt-0.5">
                  Select a span below to configure self-weight, wall / plaster loads, and slab transfer
                </div>
              </div>
            </div>

            {/* Span Navigation Tabs for Loading Inputs */}
            <div>
              <div className="text-[10px] text-slate-500 uppercase tracking-wider font-semibold mb-1.5 flex items-center justify-between">
                <span>Select Span to Load:</span>
                <span className="text-[9.5px] font-mono text-blue-600 dark:text-blue-400">Click any span to edit its loading</span>
              </div>
              <div className="flex gap-1.5 overflow-x-auto pb-1 scrollbar-thin">
                {input.spans.map((s, i) => {
                  const sName = s.name || `Span ${String.fromCharCode(65 + i)}${String.fromCharCode(66 + i)}`;
                  const isSelected = currentSpanIndex === i;
                  return (
                    <button
                      key={`loading-span-tab-${i}`}
                      type="button"
                      onClick={() => onChange({ ...input, selectedSpanIndex: i })}
                      className={`text-xs px-3 py-1.5 rounded-lg shrink-0 font-mono transition-all cursor-pointer border flex items-center gap-1.5 ${
                        isSelected
                          ? 'bg-slate-900 text-white dark:bg-blue-600 border-slate-900 dark:border-blue-600 font-bold shadow-xs'
                          : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700/80'
                      }`}
                    >
                      <span>{sName}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* A. Beam Dead Loads (Self-weight, Wall & Plaster) */}
            <div className="space-y-2.5">
              <div className="text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wide">
                A. Beam Self-Weight & Wall / Plaster Dead Loads
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div>
                  <label className="block text-[10px] text-slate-500 mb-0.5 font-medium">Wall Height H (m)</label>
                  <NumericInput
                    step="0.1"
                    min="0"
                    value={currentSpan.wallHeight !== undefined ? currentSpan.wallHeight : 3.0}
                    onChange={(e) => handleUpdateSpan({ wallHeight: Number(e.target.value) || 0 })}
                    className="w-full text-xs font-mono py-1.5 px-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-slate-500 mb-0.5 font-medium">Wall Thickness (mm)</label>
                  <select
                    value={currentSpan.wallThickness || 225}
                    onChange={(e) => handleUpdateSpan({ wallThickness: Number(e.target.value) })}
                    className="w-full text-xs font-mono py-1.5 px-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                  >
                    <option value={150}>150 mm (Blockwork)</option>
                    <option value={225}>225 mm (Standard Wall)</option>
                    <option value={230}>230 mm (Solid Brick)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] text-slate-500 mb-0.5 font-medium">Wall Density (kN/m³)</label>
                  <NumericInput
                    step="1"
                    value={currentSpan.wallDensity ?? 20}
                    onChange={(e) => handleUpdateSpan({ wallDensity: Number(e.target.value) || 20 })}
                    className="w-full text-xs font-mono py-1.5 px-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-slate-500 mb-0.5 font-medium">Beam Dead Gkb (kN/m)</label>
                  <div className="py-1.5 px-2 text-xs font-mono bg-slate-100 dark:bg-slate-800 rounded-lg text-blue-700 dark:text-blue-300 font-bold border border-slate-200 dark:border-slate-700">
                    {currentLoads.beamDeadGkb.toFixed(2)} kN/m
                  </div>
                </div>
              </div>

              {/* Breakdown formula display */}
              <div className="bg-slate-50 dark:bg-slate-800/60 p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-mono space-y-1">
                <div className="flex justify-between text-slate-600 dark:text-slate-400">
                  <span>Beam self-weight (24 kN/m³):</span>
                  <span className="font-semibold text-slate-800 dark:text-slate-200">{currentLoads.selfWeight.toFixed(2)} kN/m</span>
                </div>
                <div className="flex justify-between text-slate-600 dark:text-slate-400">
                  <span>Wall load (H × t × ρ):</span>
                  <span className="font-semibold text-slate-800 dark:text-slate-200">{currentLoads.wallLoad.toFixed(2)} kN/m</span>
                </div>
                <div className="flex justify-between text-slate-600 dark:text-slate-400">
                  <span>Plaster & Finishes (wall + beam):</span>
                  <span className="font-semibold text-slate-800 dark:text-slate-200">{currentLoads.plasterLoad.toFixed(2)} kN/m</span>
                </div>
              </div>
            </div>

            {/* B. Slab Load Transfer (Uniform, Trapezoidal, Triangular — 1 side for L/Rect, 2 sides for T-Beam) */}
            <div className="space-y-3 border-t border-slate-100 dark:border-slate-800 pt-3">
              <div className="flex flex-wrap justify-between items-center gap-2">
                <div className="text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wide">
                  B. Slab Load Transferred to {currentSpanName}
                </div>
                <div className="flex items-center gap-2">
                  {currentLoads.isTwoSided && (
                    <span className="text-[10px] font-mono font-semibold px-2 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
                      T-Beam: 2-Sided Slab Load (Side 1 + Side 2)
                    </span>
                  )}
                  <span className="text-[10px] text-blue-600 dark:text-blue-400 font-mono">BS 8110 Yield-Line</span>
                </div>
              </div>

              {/* Slab Side 1 (or single side for L-Beam / Rectangular) */}
              <div className={currentLoads.isTwoSided ? 'space-y-2.5 p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/30' : 'space-y-2.5'}>
                {currentLoads.isTwoSided && (
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                    Slab Side 1 (Left / Top Adjacent Panel)
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] text-slate-500 mb-0.5 font-medium">
                      {currentLoads.isTwoSided ? 'Side 1 Transfer Pattern' : 'Slab Load Transfer Pattern'}
                    </label>
                    <select
                      value={currentSpan.slabTransferType || 'none'}
                      onChange={(e) => handleUpdateSpan({ slabTransferType: e.target.value as any })}
                      className="w-full text-xs font-mono py-1.5 px-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                    >
                      <option value="none">None (0.00 kN/m - Staircase Void / Opening)</option>
                      <option value="trapezoidal">Trapezoidal: w = (w*lx/2)(1 - 1/3k²)</option>
                      <option value="triangular">Triangular: w = (w*lx)/3</option>
                      <option value="uniform">Uniform Line Load (Direct Gks & Qk)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] text-slate-500 mb-0.5 font-medium">
                      {currentLoads.isTwoSided ? 'Side 1 Transferred Slab Load' : 'Transferred Slab Dead Gks'}
                    </label>
                    <div className="py-1.5 px-2 text-xs font-mono bg-slate-100 dark:bg-slate-800 rounded-lg text-slate-900 dark:text-white font-bold border border-slate-200 dark:border-slate-700">
                      {currentLoads.side1.gks.toFixed(2)} kN/m (Dead) + {currentLoads.side1.qk.toFixed(2)} kN/m (Live)
                    </div>
                  </div>
                </div>

                {/* Yield-Line parameters if Trapezoidal or Triangular (Side 1) */}
                {(currentSpan.slabTransferType === 'trapezoidal' || currentSpan.slabTransferType === 'triangular') && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 bg-slate-50 dark:bg-slate-800/80 p-2.5 rounded-lg border border-slate-200 dark:border-slate-700">
                    <div>
                      <label className="block text-[10px] text-slate-500 mb-0.5">Slab Short Span lx (mm)</label>
                      <NumericInput
                        step="100"
                        value={currentSpan.slabLx ?? 3930}
                        onChange={(e) => handleUpdateSpan({ slabLx: Number(e.target.value) })}
                        className="w-full text-xs font-mono py-1 px-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded"
                      />
                    </div>
                    {currentSpan.slabTransferType === 'trapezoidal' && (
                      <div>
                        <label className="block text-[10px] text-slate-500 mb-0.5">Slab Long Span ly (mm)</label>
                        <NumericInput
                          step="100"
                          value={currentSpan.slabLy ?? 5110}
                          onChange={(e) => handleUpdateSpan({ slabLy: Number(e.target.value) })}
                          className="w-full text-xs font-mono py-1 px-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded"
                        />
                      </div>
                    )}
                    <div>
                      <label className="block text-[10px] text-slate-500 mb-0.5">Slab Dead Load (kN/m²)</label>
                      <NumericInput
                        step="0.5"
                        value={currentSpan.slabGk !== undefined ? currentSpan.slabGk : 6.0}
                        onChange={(e) => handleUpdateSpan({ slabGk: Number(e.target.value) })}
                        className="w-full text-xs font-mono py-1 px-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-slate-500 mb-0.5">Slab Live Load (kN/m²)</label>
                      <NumericInput
                        step="0.5"
                        value={currentSpan.slabQk !== undefined ? currentSpan.slabQk : 1.5}
                        onChange={(e) => handleUpdateSpan({ slabQk: Number(e.target.value) })}
                        className="w-full text-xs font-mono py-1 px-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded"
                      />
                    </div>
                  </div>
                )}

                {/* Direct inputs if Uniform (Side 1) */}
                {currentSpan.slabTransferType === 'uniform' && (
                  <div className="grid grid-cols-2 gap-2.5 bg-slate-50 dark:bg-slate-800 p-2.5 rounded-lg border border-slate-200 dark:border-slate-700">
                    <div>
                      <label className="block text-[10px] text-slate-500 mb-0.5">Direct Slab Gks (kN/m)</label>
                      <NumericInput
                        step="0.5"
                        value={currentSpan.uniformSlabGk ?? 0}
                        onChange={(e) => handleUpdateSpan({ uniformSlabGk: Number(e.target.value) })}
                        className="w-full text-xs font-mono py-1 px-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-slate-500 mb-0.5">Direct Slab Qk (kN/m)</label>
                      <NumericInput
                        step="0.5"
                        value={currentSpan.uniformSlabQk ?? 0}
                        onChange={(e) => handleUpdateSpan({ uniformSlabQk: Number(e.target.value) })}
                        className="w-full text-xs font-mono py-1 px-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Slab Side 2 (always directly editable for T-Beams which carry slab loads on both sides) */}
              {currentLoads.isTwoSided && (() => {
                const side2Pattern = currentSpan.slab2TransferType || 'none';
                return (
                  <div className="space-y-2.5 p-3 rounded-xl border border-indigo-200 dark:border-indigo-900/70 bg-indigo-50/30 dark:bg-indigo-950/20">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-800 dark:text-indigo-300">
                        Slab Side 2 (Right / Bottom Adjacent Panel)
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          handleUpdateSpan({
                            slab2SameAsSide1: false,
                            slab2TransferType: currentSpan.slabTransferType || 'none',
                            slab2Lx: currentSpan.slabLx ?? 3930,
                            slab2Ly: currentSpan.slabLy ?? 5110,
                            slab2Gk: currentSpan.slabGk ?? 6.0,
                            slab2Qk: currentSpan.slabQk ?? 1.5,
                            uniformSlab2Gk: currentSpan.uniformSlabGk ?? 0,
                            uniformSlab2Qk: currentSpan.uniformSlabQk ?? 0,
                          })
                        }
                        className="text-[10px] font-mono text-indigo-700 dark:text-indigo-300 hover:underline cursor-pointer"
                      >
                        Copy values from Side 1
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[10px] text-slate-500 mb-0.5 font-medium">Side 2 Transfer Pattern</label>
                        <select
                          value={side2Pattern}
                          onChange={(e) => handleUpdateSpan({ slab2SameAsSide1: false, slab2TransferType: e.target.value as any })}
                          className="w-full text-xs font-mono py-1.5 px-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                        >
                          <option value="none">None (0.00 kN/m - Staircase Void / Opening)</option>
                          <option value="trapezoidal">Trapezoidal: w = (w*lx/2)(1 - 1/3k²)</option>
                          <option value="triangular">Triangular: w = (w*lx)/3</option>
                          <option value="uniform">Uniform Line Load (Direct Gks & Qk)</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-[10px] text-slate-500 mb-0.5 font-medium">Side 2 Transferred Slab Load</label>
                        <div className="py-1.5 px-2 text-xs font-mono bg-slate-100 dark:bg-slate-800 rounded-lg text-slate-900 dark:text-white font-bold border border-slate-200 dark:border-slate-700">
                          {currentLoads.side2.gks.toFixed(2)} kN/m (Dead) + {currentLoads.side2.qk.toFixed(2)} kN/m (Live)
                        </div>
                      </div>
                    </div>

                    {(side2Pattern === 'trapezoidal' || side2Pattern === 'triangular') && (
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 bg-white/80 dark:bg-slate-800/80 p-2.5 rounded-lg border border-slate-200 dark:border-slate-700">
                        <div>
                          <label className="block text-[10px] text-slate-500 mb-0.5">Side 2 Short Span lx (mm)</label>
                          <NumericInput
                            step="100"
                            value={currentSpan.slab2Lx ?? 3930}
                            onChange={(e) => handleUpdateSpan({ slab2SameAsSide1: false, slab2Lx: Number(e.target.value) })}
                            className="w-full text-xs font-mono py-1 px-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded"
                          />
                        </div>
                        {side2Pattern === 'trapezoidal' && (
                          <div>
                            <label className="block text-[10px] text-slate-500 mb-0.5">Side 2 Long Span ly (mm)</label>
                            <NumericInput
                              step="100"
                              value={currentSpan.slab2Ly ?? 5110}
                              onChange={(e) => handleUpdateSpan({ slab2SameAsSide1: false, slab2Ly: Number(e.target.value) })}
                              className="w-full text-xs font-mono py-1 px-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded"
                            />
                          </div>
                        )}
                        <div>
                          <label className="block text-[10px] text-slate-500 mb-0.5">Side 2 Dead Load (kN/m²)</label>
                          <NumericInput
                            step="0.5"
                            value={currentSpan.slab2Gk !== undefined ? currentSpan.slab2Gk : 6.0}
                            onChange={(e) => handleUpdateSpan({ slab2SameAsSide1: false, slab2Gk: Number(e.target.value) })}
                            className="w-full text-xs font-mono py-1 px-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] text-slate-500 mb-0.5">Side 2 Live Load (kN/m²)</label>
                          <NumericInput
                            step="0.5"
                            value={currentSpan.slab2Qk !== undefined ? currentSpan.slab2Qk : 1.5}
                            onChange={(e) => handleUpdateSpan({ slab2SameAsSide1: false, slab2Qk: Number(e.target.value) })}
                            className="w-full text-xs font-mono py-1 px-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded"
                          />
                        </div>
                      </div>
                    )}

                    {side2Pattern === 'uniform' && (
                      <div className="grid grid-cols-2 gap-2.5 bg-white/80 dark:bg-slate-800 p-2.5 rounded-lg border border-slate-200 dark:border-slate-700">
                        <div>
                          <label className="block text-[10px] text-slate-500 mb-0.5">Side 2 Direct Gks (kN/m)</label>
                          <NumericInput
                            step="0.5"
                            value={currentSpan.uniformSlab2Gk ?? 0}
                            onChange={(e) => handleUpdateSpan({ slab2SameAsSide1: false, uniformSlab2Gk: Number(e.target.value) })}
                            className="w-full text-xs font-mono py-1 px-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] text-slate-500 mb-0.5">Side 2 Direct Qk (kN/m)</label>
                          <NumericInput
                            step="0.5"
                            value={currentSpan.uniformSlab2Qk ?? 0}
                            onChange={(e) => handleUpdateSpan({ slab2SameAsSide1: false, uniformSlab2Qk: Number(e.target.value) })}
                            className="w-full text-xs font-mono py-1 px-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Combined Two-Sided Slab Transfer Readout for T-Beams */}
              {currentLoads.isTwoSided && (
                <div className="bg-slate-100 dark:bg-slate-800/80 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 flex flex-col sm:flex-row justify-between sm:items-center gap-1.5 text-[11px] font-mono">
                  <span className="text-slate-600 dark:text-slate-300 font-semibold">
                    Combined Slab Transfer (Side 1 + Side 2):
                  </span>
                  <div className="text-slate-900 dark:text-white font-bold">
                    Gks = {currentLoads.side1.gks.toFixed(2)} + {currentLoads.side2.gks.toFixed(2)} = {currentLoads.slabGks.toFixed(2)} kN/m
                    <span className="text-slate-400 mx-2">|</span>
                    Qk = {currentLoads.side1.qk.toFixed(2)} + {currentLoads.side2.qk.toFixed(2)} = {currentLoads.slabQk.toFixed(2)} kN/m
                  </div>
                </div>
              )}

              {/* Total factored loads summary */}
              <div className="bg-blue-50/70 dark:bg-blue-950/40 p-3 rounded-xl border border-blue-200 dark:border-blue-800 flex flex-col sm:flex-row justify-between sm:items-center gap-2 text-xs font-mono">
                <div>
                  <span className="text-slate-500">Total Dead Gk: </span>
                  <strong className="text-slate-900 dark:text-white">{currentLoads.totalGk.toFixed(2)} kN/m</strong>
                  <span className="text-slate-400 mx-2">|</span>
                  <span className="text-slate-500">Total Live Qk: </span>
                  <strong className="text-slate-900 dark:text-white">{currentLoads.totalQk.toFixed(2)} kN/m</strong>
                </div>
                <div className="text-blue-700 dark:text-blue-300">
                  <span>Factored Max (1.4G+1.6Q): </span>
                  <strong>{currentLoads.maxLoadW.toFixed(2)} kN/m</strong>
                </div>
              </div>
            </div>
          </div>

          {/* 3B. BS 8110 Load Cases Selector */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 shadow-xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-semibold text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
                  <span>BS 8110 Load Cases for Analysis</span>
                  <span
                    className={`text-[10px] font-mono px-2 py-0.5 rounded-full border ${
                      isAllCasesSelected
                        ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                        : 'bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800'
                    }`}
                  >
                    {activeLoadCaseIds.length} / {availableLoadCases.length} Active
                  </span>
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  {isAllCasesSelected
                    ? 'All BS 8110 critical load pattern cases selected (Full Envelope).'
                    : `Custom subset selected — Hardy Cross, envelopes, reinforcement design, and PDF will use only these ${activeLoadCaseIds.length} case${activeLoadCaseIds.length > 1 ? 's' : ''}.`}
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShowLoadCasePicker((prev) => !prev)}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-700 text-white transition-colors cursor-pointer shrink-0"
              >
                <span>{showLoadCasePicker ? 'Hide Load Cases' : 'Choose Load Cases'}</span>
                {showLoadCasePicker ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </button>
            </div>

            {showLoadCasePicker && (
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-3">
                {/* Quick Presets */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[10.5px] font-semibold text-slate-500 uppercase tracking-wider mr-1">
                    Quick Presets:
                  </span>
                  <button
                    type="button"
                    onClick={() => onChange({ ...input, selectedLoadCaseIds: undefined })}
                    className={`px-2.5 py-1 text-[11px] font-semibold rounded-md border transition-colors cursor-pointer ${
                      isAllCasesSelected
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    All BS 8110 Cases ({availableLoadCases.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => onChange({ ...input, selectedLoadCaseIds: ['case-1'] })}
                    className={`px-2.5 py-1 text-[11px] font-semibold rounded-md border transition-colors cursor-pointer ${
                      activeLoadCaseIds.length === 1 && activeLoadCaseIds[0] === 'case-1'
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    Case 1 Only (All Max)
                  </button>
                  {availableLoadCases.length >= 3 && (
                    <button
                      type="button"
                      onClick={() =>
                        onChange({
                          ...input,
                          selectedLoadCaseIds: availableLoadCases.slice(0, 3).map((c) => c.id),
                        })
                      }
                      className={`px-2.5 py-1 text-[11px] font-semibold rounded-md border transition-colors cursor-pointer ${
                        activeLoadCaseIds.length === 3 &&
                        availableLoadCases.slice(0, 3).every((c) => activeLoadCaseIds.includes(c.id))
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      Cases 1–3 (Max + Alternate)
                    </button>
                  )}
                </div>

                {/* Clickable Load Case Cards */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {availableLoadCases.map((lc) => {
                    const isChecked = activeLoadCaseIds.includes(lc.id);
                    const isLastRemaining = isChecked && activeLoadCaseIds.length === 1;
                    return (
                      <button
                        key={lc.id}
                        type="button"
                        onClick={() => handleToggleLoadCase(lc.id)}
                        disabled={isLastRemaining}
                        className={`text-left p-2.5 rounded-lg border transition-all space-y-1.5 ${
                          isChecked
                            ? 'bg-blue-50/70 dark:bg-blue-950/30 border-blue-400 dark:border-blue-700 shadow-2xs'
                            : 'bg-slate-50/60 dark:bg-slate-800/40 border-slate-200 dark:border-slate-700 opacity-65 hover:opacity-100'
                        } ${isLastRemaining ? 'cursor-not-allowed' : 'cursor-pointer'}`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className={`w-4 h-4 rounded flex items-center justify-center shrink-0 border ${
                                isChecked
                                  ? 'bg-blue-600 border-blue-600 text-white'
                                  : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-600'
                              }`}
                            >
                              {isChecked && <Check className="w-3 h-3" />}
                            </span>
                            <span className="text-[11px] font-semibold text-slate-900 dark:text-white truncate">
                              {lc.name}
                            </span>
                          </div>
                        </div>

                        {/* Visual MAX / MIN Span Pills */}
                        <div className="flex flex-wrap gap-1 pl-6">
                          {lc.spanModes.map((modeFlag, sIdx) => {
                            const spanCode = `${String.fromCharCode(65 + sIdx)}${String.fromCharCode(66 + sIdx)}`;
                            const isMax = modeFlag === 'max';
                            return (
                              <span
                                key={`${lc.id}-sp-${sIdx}`}
                                className={`text-[9.5px] font-mono px-1.5 py-0.5 rounded border ${
                                  isMax
                                    ? 'bg-blue-100 dark:bg-blue-900/50 text-blue-800 dark:text-blue-200 border-blue-200 dark:border-blue-700 font-semibold'
                                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700'
                                }`}
                              >
                                {spanCode}: {isMax ? 'MAX' : 'MIN'}
                              </span>
                            );
                          })}
                        </div>
                      </button>
                    );
                  })}
                </div>

                <p className="text-[10.5px] text-slate-500 dark:text-slate-400">
                  At least 1 load case must remain active. Unchecked cases are excluded from Hardy Cross distribution, governing envelopes, steel/shear/deflection design, and the exported calculation sheet.
                </p>
              </div>
            )}
          </div>

          {/* 4. Graphical Rendering: Interactive BMD & SFD Charts */}
          <InteractiveBeamDiagrams
            spans={input.spans}
            envelopeData={envelopeData}
            selectedSpanIndex={currentSpanIndex}
            onSelectSpan={(idx) => onChange({ ...input, selectedSpanIndex: idx })}
          />
        </>
      )}

      {/* 5. Interrogative Reinforcement Design & Real-Time Verification Suite */}
      {mode !== 'inputs' && (
        <div className="space-y-4">
          {/* ========================================================================= */}
          {/* SECTION 1: Mid-Span Sagging Reinforcement & Deflection Checks (All Spans) */}
          {/* ========================================================================= */}
          <div className="space-y-3">
              <div className="flex items-center justify-between px-1">
                <div className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-blue-600"></span>
                  <span>1. Mid-Span Sagging Reinforcement & Deflection Checks (All {numSpans} Spans)</span>
                </div>
                <span className="text-[10px] font-mono text-slate-500">BS 8110-1:1997 cl. 3.4.4.4 & 3.4.6</span>
              </div>

              <div className="grid grid-cols-1 gap-3">
                {input.spans.map((span, sIdx) => {
                  const spanLetter = String.fromCharCode(65 + sIdx);
                  const endLetter = String.fromCharCode(66 + sIdx);
                  const sName = span.name || `Span ${spanLetter}${endLetter}`;
                  const sType = span.sectionType || input.sectionType || 'l-beam';
                  const bw = span.width || 225;
                  const spanDesign = calculationData?.spanDesigns?.[sIdx];
                  const sBf = spanDesign?.bf ?? calculateEffectiveFlangeWidth(sType, bw, span.length);
                  const mSag = spanDesign?.mSag ?? (envelopeData?.governingEnvelope?.maxSpanSaggingMoments?.[sIdx] ?? 0);
                  const h = span.depth || 450;
                  const d = spanDesign?.d ?? (h - 25 - (span.providedLinkDiameter || 8) - 8);
                  
                  // Required Ast
                  const asReq = spanDesign?.astReq ?? Math.round(Math.max((mSag * 1e6) / (0.95 * 460 * 0.95 * d), 0.0013 * bw * h));
                  
                  // Provided Ast
                  const count = span.providedBottomBarCount || 3;
                  const diam = (span.providedBottomBarDiameter || 16) as BarDiameter;
                  const asProv = getMemberAsProvided(count, diam);
                  const isFlexPass = asProv >= asReq;
                  const marginPct = asReq > 0 ? Math.round(((asProv - asReq) / asReq) * 100) : 0;

                  // Deflection
                  const defl = spanDesign?.deflection;
                  const actualRatio = defl?.actual ?? Number((span.length / d).toFixed(1));
                  const allowableRatio = defl?.allowable ?? 26.0;
                  const isDeflPass = defl?.isPass ?? (actualRatio <= allowableRatio);

                  return (
                    <div
                      key={`span-rebar-${sIdx}`}
                      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 shadow-xs space-y-3"
                    >
                      {/* Span Card Header */}
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-2.5">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-sm text-slate-900 dark:text-white">{sName}</span>
                          <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-semibold border border-slate-200 dark:border-slate-700">
                            L = {(span.length / 1000).toFixed(2)}m • {bw}×{h}mm • bf = {sBf.toFixed(1)}mm ({sType === 't-beam' ? 'T-Beam' : sType === 'rectangular' ? 'Rect' : 'L-Beam'})
                          </span>
                        </div>
                        <div className="flex items-center gap-2 font-mono text-xs">
                          <span className="text-slate-500">Sagging Mmax:</span>
                          <span className="font-bold text-blue-700 dark:text-blue-400">{mSag.toFixed(1)} kNm</span>
                        </div>
                      </div>

                      {/* Interactive Bottom Rebar Selector */}
                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
                        <div className="sm:col-span-5 grid grid-cols-2 gap-2">
                          <div>
                            <label className="text-[10px] text-slate-500 block mb-0.5 font-medium">Bottom Bar Count</label>
                            <select
                              value={count}
                              onChange={(e) =>
                                handleUpdateSpanByIndex(sIdx, {
                                  providedBottomBarCount: Number(e.target.value),
                                })
                              }
                              className="w-full text-xs font-mono py-1.5 px-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                            >
                              {[2, 3, 4, 5, 6, 8].map((c) => (
                                <option key={`bc-${sIdx}-${c}`} value={c}>
                                  {c} Bars
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="text-[10px] text-slate-500 block mb-0.5 font-medium">Bar Diameter</label>
                            <select
                              value={diam}
                              onChange={(e) =>
                                handleUpdateSpanByIndex(sIdx, {
                                  providedBottomBarDiameter: Number(e.target.value) as BarDiameter,
                                })
                              }
                              className="w-full text-xs font-mono py-1.5 px-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                            >
                              {[10, 12, 16, 20, 25, 32].map((d) => (
                                <option key={`bd-${sIdx}-${d}`} value={d}>
                                  Y{d} ({getBarArea(d as BarDiameter).toFixed(0)} mm²)
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>

                        {/* Flexure Pass/Fail Badge */}
                        <div className="sm:col-span-4 bg-slate-50 dark:bg-slate-800/60 p-2 rounded-lg border border-slate-200 dark:border-slate-700/60">
                          <div className="flex justify-between items-center text-[10px] text-slate-500 font-mono mb-1">
                            <span>Req: <strong className="text-slate-800 dark:text-slate-200">{asReq} mm²</strong></span>
                            <span>Prov: <strong className="text-slate-800 dark:text-slate-200">{asProv} mm²</strong></span>
                          </div>
                          <div
                            className={`flex items-center gap-1.5 px-2 py-1 rounded text-[11px] font-mono font-bold border ${
                              isFlexPass
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800'
                                : 'bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800'
                            }`}
                          >
                            {isFlexPass ? (
                              <>
                                <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                                <span>FLEXURE PASS (+{marginPct}%)</span>
                              </>
                            ) : (
                              <>
                                <X className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" />
                                <span>FLEXURE FAIL ({asProv - asReq} mm²)</span>
                              </>
                            )}
                          </div>
                        </div>

                        {/* Deflection Pass/Fail Badge */}
                        <div className="sm:col-span-3 bg-slate-50 dark:bg-slate-800/60 p-2 rounded-lg border border-slate-200 dark:border-slate-700/60">
                          <div className="flex justify-between items-center text-[10px] text-slate-500 font-mono mb-1">
                            <span>L/d Actual: <strong>{actualRatio}</strong></span>
                            <span>Allow: <strong>{allowableRatio}</strong></span>
                          </div>
                          <div
                            className={`flex items-center gap-1.5 px-2 py-1 rounded text-[11px] font-mono font-bold border ${
                              isDeflPass
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800'
                                : 'bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800'
                            }`}
                          >
                            {isDeflPass ? (
                              <>
                                <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                                <span>DEFL PASS</span>
                              </>
                            ) : (
                              <>
                                <X className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" />
                                <span>DEFL FAIL</span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
          </div>

          {/* ========================================================================= */}
          {/* SECTION 2: Continuous Supports Top Reinforcement Checks (All Supports)    */}
          {/* ========================================================================= */}
          {numSpans > 1 && (
            <div className="space-y-3">
              <div className="flex items-center justify-between px-1">
                <div className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-indigo-600"></span>
                  <span>2. Continuous Supports Top Reinforcement (Hogging Steel at All {numSpans - 1} Intermediate Supports)</span>
                </div>
                <span className="text-[10px] font-mono text-slate-500">BS 8110-1:1997 cl. 3.4.4.4</span>
              </div>

              <div className="grid grid-cols-1 gap-3">
                {Array.from({ length: numSpans - 1 }).map((_, j) => {
                  const suppIdx = j + 1;
                  const suppLetter = String.fromCharCode(66 + j);
                  const suppName = `Support ${suppLetter}`;
                  const leftSpanName = `Span ${String.fromCharCode(65 + j)}${suppLetter}`;
                  const rightSpanName = `Span ${suppLetter}${String.fromCharCode(67 + j)}`;

                  const supportDesign = calculationData?.supportDesigns?.[j];
                  const mHog = supportDesign?.mHog ?? (envelopeData?.governingEnvelope?.maxSupportHoggingMoments?.[suppIdx] ?? 0);
                  const asReqTop = supportDesign?.astReq ?? 550;

                  const currentConf = input.supportReinforcements?.find((sr) => sr.supportIndex === suppIdx);
                  const count = currentConf?.providedTopBarCount || (j === 0 ? 6 : (j === 1 ? 4 : 5));
                  const diam = (currentConf?.providedTopBarDiameter || 12) as BarDiameter;
                  const asProvTop = getMemberAsProvided(count, diam);
                  const isSuppPass = asProvTop >= asReqTop;
                  const marginPct = asReqTop > 0 ? Math.round(((asProvTop - asReqTop) / asReqTop) * 100) : 0;

                  return (
                    <div
                      key={`supp-check-${suppIdx}`}
                      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 shadow-xs space-y-3"
                    >
                      {/* Support Header */}
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-2.5">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-sm text-slate-900 dark:text-white">{suppName}</span>
                          <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-semibold border border-slate-200 dark:border-slate-700">
                            Intermediate Knife-Edge Support between {leftSpanName} & {rightSpanName}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 font-mono text-xs">
                          <span className="text-slate-500">Hogging Mmax:</span>
                          <span className="font-bold text-rose-600 dark:text-rose-400">{mHog.toFixed(1)} kNm</span>
                        </div>
                      </div>

                      {/* Interactive Top Steel Selector & Verification */}
                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
                        <div className="sm:col-span-6 grid grid-cols-2 gap-2">
                          <div>
                            <label className="text-[10px] text-slate-500 block mb-0.5 font-medium">Top Bar Count</label>
                            <select
                              value={count}
                              onChange={(e) =>
                                handleUpdateSupportRebar(suppIdx, suppName, Number(e.target.value), diam)
                              }
                              className="w-full text-xs font-mono py-1.5 px-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                            >
                              {[2, 3, 4, 5, 6, 8].map((c) => (
                                <option key={`sc-${suppIdx}-${c}`} value={c}>
                                  {c} Bars
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="text-[10px] text-slate-500 block mb-0.5 font-medium">Top Bar Diameter</label>
                            <select
                              value={diam}
                              onChange={(e) =>
                                handleUpdateSupportRebar(suppIdx, suppName, count, Number(e.target.value) as BarDiameter)
                              }
                              className="w-full text-xs font-mono py-1.5 px-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                            >
                              {[10, 12, 16, 20, 25].map((d) => (
                                <option key={`sd-${suppIdx}-${d}`} value={d}>
                                  Y{d} ({getBarArea(d as BarDiameter).toFixed(0)} mm²)
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>

                        {/* Top Steel Pass/Fail Badge */}
                        <div className="sm:col-span-6 bg-slate-50 dark:bg-slate-800/60 p-2.5 rounded-lg border border-slate-200 dark:border-slate-700/60">
                          <div className="flex justify-between items-center text-[10px] text-slate-500 font-mono mb-1.5">
                            <span>Req Top Ast: <strong className="text-slate-800 dark:text-slate-200">{asReqTop} mm²</strong></span>
                            <span>Provided: <strong className="text-slate-800 dark:text-slate-200">{count}Y{diam} = {asProvTop} mm²</strong></span>
                          </div>
                          <div
                            className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-[11px] font-mono font-bold border ${
                              isSuppPass
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800'
                                : 'bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800'
                            }`}
                          >
                            {isSuppPass ? (
                              <>
                                <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                                <span>SUPPORT HOGGING PASS (+{marginPct}%)</span>
                              </>
                            ) : (
                              <>
                                <X className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" />
                                <span>SUPPORT HOGGING FAIL ({asProvTop - asReqTop} mm²)</span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* ========================================================================= */}
          {/* SECTION 3: Shear Links & Stresses (All Spans)                             */}
          {/* ========================================================================= */}
          <div className="space-y-3">
              <div className="flex items-center justify-between px-1">
                <div className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-amber-600"></span>
                  <span>3. Shear Links & Stresses (All {numSpans} Spans)</span>
                </div>
                <span className="text-[10px] font-mono text-slate-500">BS 8110-1:1997 cl. 3.4.5</span>
              </div>

              <div className="grid grid-cols-1 gap-3">
                {input.spans.map((span, sIdx) => {
                  const spanLetter = String.fromCharCode(65 + sIdx);
                  const endLetter = String.fromCharCode(66 + sIdx);
                  const sName = span.name || `Span ${spanLetter}${endLetter}`;
                  const bw = span.width || 225;
                  const h = span.depth || 450;
                  const spanDesign = calculationData?.spanDesigns?.[sIdx];
                  const d = spanDesign?.d ?? (h - 25 - (span.providedLinkDiameter || 8) - 8);
                  const shearData = spanDesign?.shear;
                  const vMax = shearData?.vMax ?? (envelopeData?.governingEnvelope?.maxSpanShearGov?.[sIdx] || 120.0);
                  const vStress = shearData?.shearStress ?? Number(((vMax * 1000) / (bw * d)).toFixed(2));
                  const vc = shearData?.vc ?? 0.58;
                  const asvOverSvReq = shearData?.asvOverSvReq ?? 0.35;

                  const linkDiam = (span.providedLinkDiameter || 8) as BarDiameter;
                  const linkSpacing = span.providedLinkSpacing || 150;
                  const asvOverSvProv = shearData?.asvOverSvProv ?? Number(getLinkAsvOverSv(2, linkDiam, linkSpacing).toFixed(3));
                  const d075 = shearData?.d075 ?? Math.round(0.75 * d);
                  const maxAllowedSpacing = shearData?.maxAllowedSpacing ?? Math.min(d075, 300);
                  const isSpacingOk = linkSpacing <= maxAllowedSpacing;
                  const isShearPass = shearData?.isPass ?? (asvOverSvProv >= asvOverSvReq && isSpacingOk);
                  const recLink = shearData?.recommendedLink;
                  const isOverDesigned =
                    isShearPass &&
                    recLink &&
                    (linkDiam > recLink.diameter || asvOverSvProv > Math.max(asvOverSvReq * 1.6, recLink.asvOverSv * 1.25));

                  return (
                    <div
                      key={`span-shear-${sIdx}`}
                      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 shadow-xs space-y-3"
                    >
                      {/* Shear Header */}
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-2.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold text-sm text-slate-900 dark:text-white">{sName} Stirrups</span>
                          <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-semibold border border-slate-200 dark:border-slate-700">
                            Vmax = {vMax.toFixed(1)} kN • v = {vStress.toFixed(2)} N/mm² (vc = {vc.toFixed(2)} N/mm²)
                          </span>
                          {shearData?.isNominalOnly !== undefined && (
                            <span className="text-[9.5px] font-mono px-1.5 py-0.5 rounded bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-700">
                              {shearData.isNominalOnly ? 'Minimum Nominal Links' : 'Designed Shear Links'}
                            </span>
                          )}
                        </div>
                        <div className={`text-[10px] font-mono font-semibold ${isSpacingOk ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                          s<sub>v</sub> = {linkSpacing} mm {isSpacingOk ? '≤' : '>'} min(0.75d={d075}, 300) = {maxAllowedSpacing} mm {isSpacingOk ? '✔' : '✘'}
                        </div>
                      </div>

                      {/* Interactive Link Selector & Verification */}
                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
                        <div className="sm:col-span-6 grid grid-cols-2 gap-2">
                          <div>
                            <label className="text-[10px] text-slate-500 block mb-0.5 font-medium">Link Diameter (2-Legged)</label>
                            <select
                              value={linkDiam}
                              onChange={(e) =>
                                handleUpdateSpanByIndex(sIdx, {
                                  providedLinkDiameter: Number(e.target.value) as BarDiameter,
                                })
                              }
                              className="w-full text-xs font-mono py-1.5 px-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                            >
                              {[8, 10, 12].map((ld) => (
                                <option key={`sld-${sIdx}-${ld}`} value={ld}>
                                  R{ld < 10 ? `0${ld}` : ld} / Y{ld < 10 ? `0${ld}` : ld} (2-Legged)
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="text-[10px] text-slate-500 block mb-0.5 font-medium">Spacing (mm c/c)</label>
                            <select
                              value={linkSpacing}
                              onChange={(e) =>
                                handleUpdateSpanByIndex(sIdx, {
                                  providedLinkSpacing: Number(e.target.value),
                                })
                              }
                              className="w-full text-xs font-mono py-1.5 px-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                            >
                              {[100, 125, 150, 175, 200, 225, 250, 300].map((lsp) => (
                                <option key={`sls-${sIdx}-${lsp}`} value={lsp}>
                                  @{lsp} mm c/c
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>

                        {/* Shear Links Pass/Fail Badge */}
                        <div className="sm:col-span-6 bg-slate-50 dark:bg-slate-800/60 p-2.5 rounded-lg border border-slate-200 dark:border-slate-700/60 space-y-1.5">
                          <div className="flex justify-between items-center text-[10px] text-slate-500 font-mono">
                            <span>Req Asv/sv: <strong>{asvOverSvReq.toFixed(3)} mm²/mm</strong></span>
                            <span>Prov Asv/sv: <strong>{asvOverSvProv.toFixed(3)} mm²/mm</strong></span>
                          </div>
                          <div
                            className={`flex items-center justify-between gap-1.5 px-2.5 py-1 rounded text-[11px] font-mono font-bold border ${
                              isShearPass
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800'
                                : 'bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800'
                            }`}
                          >
                            <div className="flex items-center gap-1.5">
                              {isShearPass ? (
                                <>
                                  <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                                  <span>SHEAR LINKS PASS (Capacity &amp; s<sub>v</sub> ≤ {maxAllowedSpacing}mm)</span>
                                </>
                              ) : (
                                <>
                                  <X className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" />
                                  <span>SHEAR LINKS FAIL (Capacity or s<sub>v</sub> &gt; {maxAllowedSpacing}mm)</span>
                                </>
                              )}
                            </div>
                          </div>
                          {recLink && (!isShearPass || isOverDesigned) && (
                            <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-blue-700 dark:text-blue-300 pt-0.5">
                              <span>
                                Economical: 2-leg Ø{recLink.diameter}@{recLink.spacing} ({recLink.asvOverSv.toFixed(3)} mm²/mm)
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  handleUpdateSpanByIndex(sIdx, {
                                    providedLinkDiameter: recLink.diameter,
                                    providedLinkSpacing: recLink.spacing,
                                  })
                                }
                                className="px-2 py-0.5 rounded bg-blue-600 hover:bg-blue-700 text-white font-semibold cursor-pointer shrink-0"
                              >
                                Apply Ø{recLink.diameter}@{recLink.spacing}
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
        </div>
      )}
    </div>
  );
};

// ======================== COLUMN INSPECTOR ========================
const BRACED_BETA_OPTIONS: { value: number; label: string }[] = [
  { value: 0.75, label: '0.75 — Cond. 1–1 (Monolithic beam ≥ col depth)' },
  { value: 0.80, label: '0.80 — Cond. 1–2 (Fixed / Partial restraint)' },
  { value: 0.85, label: '0.85 — Cond. 2–2 (Standard framed column)' },
  { value: 0.90, label: '0.90 — Cond. 2–3 (Partial / Nominal restraint)' },
  { value: 0.95, label: '0.95 — Cond. 1–3 / 3–3 (Nominal restraint)' },
  { value: 1.00, label: '1.00 — Pin-ended braced column' },
];

const UNBRACED_BETA_OPTIONS: { value: number; label: string }[] = [
  { value: 1.20, label: '1.20 — Cond. 1–1 (Stiff beams both ends)' },
  { value: 1.30, label: '1.30 — Cond. 1–2 (Fixed / Partial restraint)' },
  { value: 1.50, label: '1.50 — Cond. 2–2 (Standard unbraced frame)' },
  { value: 1.60, label: '1.60 — Cond. 1–3 (Fixed / Nominal)' },
  { value: 2.20, label: '2.20 — Cond. 1–4 (Cantilever / Free top)' },
];

export const ColumnDesignModeCard: React.FC<{
  input: ColumnInput;
  onChange: (val: ColumnInput) => void;
}> = ({ input, onChange }) => {
  const columnType: ColumnType = input.columnType ?? 'braced';
  const designCase: ColumnDesignCase = input.designCase ?? 'biaxial';
  const uniaxialAxis: UniaxialAxis = input.uniaxialAxis ?? 'x-x';
  const axialClause: AxialDesignClause = input.axialClause ?? '3.8.4.4';
  const betaOptions = columnType === 'braced' ? BRACED_BETA_OPTIONS : UNBRACED_BETA_OPTIONS;
  const defaultBeta = columnType === 'braced' ? 0.85 : 1.20;
  const betaX = input.effectiveHeightRatioX ?? defaultBeta;
  const betaY = input.effectiveHeightRatioY ?? defaultBeta;

  const handleSelectColumnType = (nextType: ColumnType) => {
    if (nextType === columnType) return;
    const nextBeta = nextType === 'braced' ? 0.85 : 1.20;
    onChange({
      ...input,
      columnType: nextType,
      effectiveHeightRatioX: nextBeta,
      effectiveHeightRatioY: nextBeta,
    });
  };

  const handleSelectDesignCase = (nextCase: ColumnDesignCase) => {
    if (nextCase === designCase) return;
    onChange({
      ...input,
      designCase: nextCase,
    });
  };

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 shadow-xs space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-xs font-semibold text-slate-900 dark:text-white uppercase tracking-wider">
            Column Type &amp; BS 8110 Design Case
          </div>
          <div className="text-[10.5px] text-slate-500">
            Select frame bracing condition (slenderness limit) and loading mode (Axial, Uniaxial, or Biaxial).
          </div>
        </div>
        <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400">
          BS 8110-1:1997 Cl. 3.8
        </span>
      </div>

      {/* Primary Selectors: Column Type & Design Case */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Column Type: Braced vs Unbraced */}
        <div className="space-y-1.5">
          <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300">
            Column Type (Bracing Condition)
          </label>
          <select
            value={columnType}
            onChange={(e) => handleSelectColumnType(e.target.value as ColumnType)}
            className="w-full text-xs font-semibold py-2 px-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white cursor-pointer"
          >
            <option value="braced">Braced</option>
            <option value="unbraced">Unbraced</option>
          </select>
        </div>

        {/* Design Case: Axial / Uniaxial / Biaxial */}
        <div className="space-y-1.5">
          <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300">
            Design Case
          </label>
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                { id: 'axial', title: 'Axial' },
                { id: 'uniaxial', title: 'Uniaxial' },
                { id: 'biaxial', title: 'Biaxial' },
              ] as const
            ).map((opt) => {
              const active = designCase === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleSelectDesignCase(opt.id)}
                  className={`text-center px-1.5 sm:px-2.5 py-2 rounded-lg border transition-all cursor-pointer ${
                    active
                      ? 'bg-slate-900 text-white border-slate-900 dark:bg-blue-600 dark:border-blue-600 shadow-xs'
                      : 'bg-slate-50 dark:bg-slate-800/70 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <div className="text-xs font-bold">{opt.title}</div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* End Restraint Factors & Contextual Case Controls */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
        <div>
          <label className="block text-[10.5px] font-medium text-slate-600 dark:text-slate-400 mb-1">
            Effective Height Factor βe (x-x)
          </label>
          <select
            value={betaX}
            disabled={input.autoEffectiveHeight === true}
            onChange={(e) => onChange({ ...input, effectiveHeightRatioX: Number(e.target.value) })}
            className="w-full text-xs font-mono py-1.5 px-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white disabled:opacity-50"
          >
            {betaOptions.map((o) => (
              <option key={`bx-${o.value}`} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[10.5px] font-medium text-slate-600 dark:text-slate-400 mb-1">
            Effective Height Factor βe (y-y)
          </label>
          <select
            value={betaY}
            disabled={input.autoEffectiveHeight === true}
            onChange={(e) => onChange({ ...input, effectiveHeightRatioY: Number(e.target.value) })}
            className="w-full text-xs font-mono py-1.5 px-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white disabled:opacity-50"
          >
            {betaOptions.map((o) => (
              <option key={`by-${o.value}`} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </div>

        {designCase === 'uniaxial' && (
          <div>
            <label className="block text-[10.5px] font-medium text-slate-600 dark:text-slate-400 mb-1">
              Active Bending Axis
            </label>
            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  { id: 'x-x', label: 'x-x (Major h)' },
                  { id: 'y-y', label: 'y-y (Minor b)' },
                ] as const
              ).map((ax) => (
                <button
                  key={ax.id}
                  type="button"
                  onClick={() => onChange({ ...input, uniaxialAxis: ax.id })}
                  className={`text-xs font-mono py-1.5 px-2 rounded-lg border cursor-pointer transition-colors ${
                    uniaxialAxis === ax.id
                      ? 'bg-blue-50 dark:bg-blue-950/60 border-blue-500 text-blue-700 dark:text-blue-300 font-bold'
                      : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {ax.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {designCase === 'axial' && (
          <div>
            <label className="block text-[10.5px] font-medium text-slate-600 dark:text-slate-400 mb-1">
              BS 8110 Axial Formula
            </label>
            <select
              value={axialClause}
              onChange={(e) => onChange({ ...input, axialClause: e.target.value as AxialDesignClause })}
              className="w-full text-xs font-mono py-1.5 px-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
            >
              <option value="3.8.4.4">cl. 3.8.4.4 Eq. 39 (0.35fcuAc + 0.7Ascfy)</option>
              <option value="3.8.4.3">cl. 3.8.4.3 Eq. 38 (0.40fcuAc + 0.8Ascfy)</option>
            </select>
          </div>
        )}

        {designCase === 'biaxial' && (
          <div className="flex items-end">
            <div className="w-full text-[10.5px] text-slate-600 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 font-mono">
              Enhanced uniaxial M&apos; via BS 8110 Table 3.22 (β)
            </div>
          </div>
        )}
      </div>

      {/* Auto-Beta & Multi-Storey Imposed Load Reduction */}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
        <label className="inline-flex items-center gap-2 text-[10.5px] font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
          <input
            type="checkbox"
            checked={input.autoEffectiveHeight === true}
            onChange={(e) => onChange({ ...input, autoEffectiveHeight: e.target.checked })}
            className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
          />
          <span>Auto βe (BS 8110-2 cl. 2.5 αc)</span>
        </label>
        <label className="inline-flex items-center gap-2 text-[10.5px] font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
          <input
            type="checkbox"
            checked={input.enableImposedLoadReduction === true}
            onChange={(e) => onChange({ ...input, enableImposedLoadReduction: e.target.checked })}
            className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
          />
          <span>BS 6399-1 Multi-Storey Qk Reduction</span>
        </label>
      </div>

      {designCase === 'axial' && columnType === 'unbraced' && (
        <div className="text-[11px] text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-lg px-3 py-2 flex items-start gap-2">
          <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />
          <span>
            BS 8110-1:1997 Eq. 38/39 applies strictly to <strong>short braced</strong> columns. For an{' '}
            <strong>unbraced</strong> axial column, the engine automatically designs each lift for minimum eccentricity
            plus slenderness additional moment (M<sub>min</sub> + M<sub>add</sub>) using strain compatibility.
          </span>
        </div>
      )}
    </div>
  );
};

export const ColumnIdentificationCard: React.FC<{
  input: ColumnInput;
  onChange: (val: ColumnInput) => void;
}> = ({ input, onChange }) => {
  const columnType: ColumnType = input.columnType ?? 'braced';
  const designCase: ColumnDesignCase = input.designCase ?? 'biaxial';
  const typeLabel = columnType === 'braced' ? 'Braced' : 'Unbraced';
  const caseLabel =
    designCase === 'axial' ? 'Axial' : designCase === 'uniaxial' ? 'Uniaxial' : 'Biaxial';

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 shadow-xs space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs font-semibold text-slate-900 dark:text-white uppercase tracking-wider">
          Column Identification &amp; Frame Model
        </div>
        <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400">
          Top-Down {typeLabel} {caseLabel} BS 8110
        </span>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
            Column Mark / Name
          </label>
          <input
            type="text"
            value={input.columnName}
            onChange={(e) => onChange({ ...input, columnName: e.target.value })}
            placeholder="e.g. Column A1"
            className="w-full text-xs font-semibold py-1.5 px-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
          />
        </div>
        {designCase !== 'axial' ? (
          <div>
            <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
              Beam Stiffness Convention
            </label>
            <select
              value={input.beamStiffnessFactor ?? 0.5}
              onChange={(e) =>
                onChange({ ...input, beamStiffnessFactor: Number(e.target.value) as 1.0 | 0.5 })
              }
              className="w-full text-xs font-mono py-1.5 px-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
            >
              <option value={0.5}>Subframe K = 0.5 (I / L) — BS 8110 Cl. 3.2.1.2.4 (Recommended)</option>
              <option value={1.0}>Full Member K = I / L</option>
            </select>
          </div>
        ) : (
          <div>
            <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
              Joint Moment Assumption
            </label>
            <div className="w-full text-xs font-mono py-1.5 px-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-600 dark:text-slate-400">
              Symmetrical Framing — Axial Load Only (No FEM Transfer)
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export const ColumnInspector: React.FC<{
  input: ColumnInput;
  onChange: (val: ColumnInput) => void;
  reqAsc?: number;
  calculationData?: any;
  mode?: 'inputs' | 'reinforcement' | 'all';
  hideIdentification?: boolean;
}> = ({ input, onChange, reqAsc, calculationData, mode = 'all', hideIdentification = false }) => {
  const storeys = input.storeys || [];
  const designCase: ColumnDesignCase = input.designCase ?? 'biaxial';
  const uniaxialAxis: UniaxialAxis = input.uniaxialAxis ?? 'x-x';
  const activeIdx = Math.min(Math.max(input.selectedLevelIndex || 0, 0), Math.max(storeys.length - 1, 0));
  const currentStorey = storeys[activeIdx];
  const storeyResults: ColumnStoreyResult[] = Array.isArray(calculationData?.storeyResults)
    ? calculationData.storeyResults
    : [];
  const activeResult = storeyResults[activeIdx];

  if (!currentStorey) return null;

  const handleUpdateStorey = (updates: Partial<ColumnStoreyInput>) => {
    const updated = storeys.map((s, i) => (i === activeIdx ? { ...s, ...updates } : s));
    onChange({ ...input, storeys: updated });
  };

  const handleApplyRebarAll = () => {
    const updated = storeys.map((s) => ({
      ...s,
      providedBarCount: currentStorey.providedBarCount,
      providedBarDiameter: currentStorey.providedBarDiameter,
      providedLinkDiameter: currentStorey.providedLinkDiameter,
      providedLinkSpacing: currentStorey.providedLinkSpacing,
    }));
    onChange({ ...input, storeys: updated });
  };

  const handleAddStorey = () => {
    const last = storeys[storeys.length - 1];
    const nextNum = storeys.length + 1;
    const newStorey: ColumnStoreyInput = {
      id: `storey-${Date.now()}`,
      liftName: `Level ${nextNum} Lift`,
      jointName: `Level ${nextNum}`,
      b: last?.b || 225,
      h: last?.h || 225,
      clearHeight: last?.clearHeight || 3000,
      beamsX: (last?.beamsX || []).map((bm, bi) => ({
        ...bm,
        id: `bx-${Date.now()}-${bi}`,
      })),
      beamsY: (last?.beamsY || []).map((bm, bi) => ({
        ...bm,
        id: `by-${Date.now()}-${bi}`,
      })),
      directAxialLoadKn: 0,
      providedBarCount: last?.providedBarCount || 4,
      providedBarDiameter: last?.providedBarDiameter || 16,
      providedLinkDiameter: last?.providedLinkDiameter || 8,
      providedLinkSpacing: last?.providedLinkSpacing || 200,
    };
    const updated = [...storeys, newStorey];
    onChange({
      ...input,
      storeys: updated,
      selectedLevelIndex: updated.length - 1,
    });
  };

  const handleRemoveStorey = (idx: number) => {
    if (storeys.length <= 1) return;
    const updated = storeys.filter((_, i) => i !== idx);
    onChange({
      ...input,
      storeys: updated,
      selectedLevelIndex: Math.min(activeIdx, updated.length - 1),
    });
  };

  const handleAddFramingBeam = (axis: 'X' | 'Y') => {
    const list = axis === 'X' ? currentStorey.beamsX : currentStorey.beamsY;
    if (list.length >= 2) return;
    const newBeam: FramingBeamInput = {
      id: `beam-${axis.toLowerCase()}-${Date.now()}`,
      label: `${currentStorey.jointName || 'Joint'} ${axis}-Beam ${list.length + 1}`,
      width: 225,
      depth: activeIdx === 0 ? 300 : 450,
      spanLength: axis === 'X' ? 5000 : 4000,
      loadW: activeIdx === 0 ? 12.5 : 40.0,
    };
    if (axis === 'X') {
      handleUpdateStorey({ beamsX: [...list, newBeam] });
    } else {
      handleUpdateStorey({ beamsY: [...list, newBeam] });
    }
  };

  const handleUpdateFramingBeam = (
    axis: 'X' | 'Y',
    beamId: string,
    updates: Partial<FramingBeamInput>
  ) => {
    const list = axis === 'X' ? currentStorey.beamsX : currentStorey.beamsY;
    const updated = list.map((b) => (b.id === beamId ? { ...b, ...updates } : b));
    if (axis === 'X') handleUpdateStorey({ beamsX: updated });
    else handleUpdateStorey({ beamsY: updated });
  };

  const handleRemoveFramingBeam = (axis: 'X' | 'Y', beamId: string) => {
    const list = axis === 'X' ? currentStorey.beamsX : currentStorey.beamsY;
    const updated = list.filter((b) => b.id !== beamId);
    if (axis === 'X') handleUpdateStorey({ beamsX: updated });
    else handleUpdateStorey({ beamsY: updated });
  };

  const renderBeamEditorList = (axis: 'X' | 'Y', beams: FramingBeamInput[]) => {
    const isBendingAxis =
      designCase === 'biaxial' ||
      (designCase === 'uniaxial' &&
        ((uniaxialAxis === 'x-x' && axis === 'X') || (uniaxialAxis === 'y-y' && axis === 'Y')));

    return (
    <div
      className={`border rounded-xl p-3 space-y-2.5 ${
        isBendingAxis
          ? 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700'
          : 'bg-slate-50/50 dark:bg-slate-900/40 border-dashed border-slate-200 dark:border-slate-700/80'
      }`}
    >
      <div className="flex items-center justify-between">
        <div>
          <div className="text-xs font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
            <span>
              {axis}-Axis Framing Beams ({axis === 'X' ? 'x-x' : 'y-y'})
            </span>
            {!isBendingAxis && (
              <span className="text-[9.5px] font-mono font-medium px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-400">
                Axial Only
              </span>
            )}
          </div>
          <div className="text-[10px] text-slate-500">
            {!isBendingAxis
              ? designCase === 'axial'
                ? 'Symmetrical framing — contributes wL/2 axial load only (zero net moment)'
                : 'Orthogonal axis — contributes wL/2 axial load only (no moment distributed)'
              : beams.length === 0
                ? 'No beam on this axis at joint'
                : beams.length === 1
                  ? 'Edge/Corner beam (Full FEM distributed)'
                  : 'Opposing beams (|FEM1 − FEM2| unbalanced)'}
          </div>
        </div>
        {beams.length < 2 && (
          <button
            type="button"
            onClick={() => handleAddFramingBeam(axis)}
            className="flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-blue-50 text-blue-700 hover:bg-blue-100 dark:bg-blue-950/60 dark:text-blue-300 border border-blue-200 dark:border-blue-800 cursor-pointer"
          >
            <Plus className="w-3 h-3" />
            <span>Add {axis}-Beam</span>
          </button>
        )}
      </div>

      {beams.length === 0 ? (
        <div className="text-[11px] text-slate-400 italic py-2 text-center border border-dashed border-slate-300 dark:border-slate-700 rounded-lg">
          Click &quot;Add {axis}-Beam&quot; to include framing beam {isBendingAxis ? 'stiffness & UDL' : 'axial reaction (wL/2)'} at{' '}
          {currentStorey.jointName}.
        </div>
      ) : (
        <div className="space-y-2">
          {beams.map((bm, bIdx) => {
            const spanM = Math.max(bm.spanLength, 100) / 1000;
            const useGkQk = bm.loadGk !== undefined || bm.loadQk !== undefined;
            const effW = useGkQk ? 1.4 * Math.max(0, bm.loadGk || 0) + 1.6 * Math.max(0, bm.loadQk || 0) : bm.loadW;
            const femPreview = (effW * spanM * spanM) / 12;
            const rxnPreview = (effW * spanM) / 2;
            return (
              <div
                key={bm.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg p-2.5 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-1">
                    <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                      {axis}
                      {bIdx + 1}
                    </span>
                    <input
                      type="text"
                      value={bm.label}
                      onChange={(e) => handleUpdateFramingBeam(axis, bm.id, { label: e.target.value })}
                      className="flex-1 text-xs font-medium py-0.5 px-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded text-slate-900 dark:text-white"
                      placeholder="Beam Ref"
                    />
                  </div>
                  <div className="flex items-center gap-1.5 text-[10px] font-mono text-slate-500">
                    <button
                      type="button"
                      onClick={() => {
                        if (useGkQk) {
                          handleUpdateFramingBeam(axis, bm.id, {
                            loadW: Number(effW.toFixed(2)),
                            loadGk: undefined,
                            loadQk: undefined,
                          });
                        } else {
                          const estGk = Number(((bm.loadW * 0.65) / 1.4).toFixed(2));
                          const estQk = Number(((bm.loadW * 0.35) / 1.6).toFixed(2));
                          handleUpdateFramingBeam(axis, bm.id, { loadGk: estGk, loadQk: estQk });
                        }
                      }}
                      className={`px-1.5 py-0.5 rounded border text-[9.5px] font-semibold cursor-pointer ${
                        useGkQk
                          ? 'bg-blue-50 border-blue-300 text-blue-700 dark:bg-blue-950/60 dark:border-blue-700 dark:text-blue-300'
                          : 'bg-slate-100 border-slate-200 text-slate-600 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-400'
                      }`}
                      title="Toggle between single factored load w and separate Gk/Qk for BS 8110 pattern loading & Qk reduction"
                    >
                      {useGkQk ? 'Gk/Qk' : 'Ult w'}
                    </button>
                    <span>R={rxnPreview.toFixed(1)}kN</span>
                    {isBendingAxis && <span>FEM={femPreview.toFixed(1)}kNm</span>}
                    <button
                      type="button"
                      onClick={() => handleRemoveFramingBeam(axis, bm.id)}
                      className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                      title="Remove beam"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className={`grid grid-cols-2 ${useGkQk ? 'sm:grid-cols-5' : 'sm:grid-cols-4'} gap-2`}>
                  <div>
                    <label className="block text-[10px] text-slate-500 mb-0.5">Width b (mm)</label>
                    <NumericInput
                      step="25"
                      value={bm.width}
                      onChange={(e) =>
                        handleUpdateFramingBeam(axis, bm.id, { width: Math.max(50, Number(e.target.value) || 0) })
                      }
                      className="w-full text-xs font-mono py-1 px-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-500 mb-0.5">Depth h (mm)</label>
                    <NumericInput
                      step="25"
                      value={bm.depth}
                      onChange={(e) =>
                        handleUpdateFramingBeam(axis, bm.id, { depth: Math.max(50, Number(e.target.value) || 0) })
                      }
                      className="w-full text-xs font-mono py-1 px-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-500 mb-0.5">Span L (mm)</label>
                    <NumericInput
                      step="50"
                      value={bm.spanLength}
                      onChange={(e) =>
                        handleUpdateFramingBeam(axis, bm.id, {
                          spanLength: Math.max(100, Number(e.target.value) || 0),
                        })
                      }
                      className="w-full text-xs font-mono py-1 px-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded text-slate-900 dark:text-white"
                    />
                  </div>
                  {useGkQk ? (
                    <>
                      <div>
                        <label className="block text-[10px] text-slate-500 mb-0.5">Dead Gk (kN/m)</label>
                        <NumericInput
                          step="0.5"
                          value={bm.loadGk ?? 0}
                          onChange={(e) => {
                            const nextGk = Math.max(0, Number(e.target.value) || 0);
                            const curQk = Math.max(0, bm.loadQk || 0);
                            handleUpdateFramingBeam(axis, bm.id, {
                              loadGk: nextGk,
                              loadW: Number((1.4 * nextGk + 1.6 * curQk).toFixed(2)),
                            });
                          }}
                          className="w-full text-xs font-mono py-1 px-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded text-slate-900 dark:text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-500 mb-0.5">Imposed Qk (kN/m)</label>
                        <NumericInput
                          step="0.5"
                          value={bm.loadQk ?? 0}
                          onChange={(e) => {
                            const nextQk = Math.max(0, Number(e.target.value) || 0);
                            const curGk = Math.max(0, bm.loadGk || 0);
                            handleUpdateFramingBeam(axis, bm.id, {
                              loadQk: nextQk,
                              loadW: Number((1.4 * curGk + 1.6 * nextQk).toFixed(2)),
                            });
                          }}
                          className="w-full text-xs font-mono py-1 px-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded text-slate-900 dark:text-white"
                        />
                      </div>
                    </>
                  ) : (
                    <div>
                      <label className="block text-[10px] text-slate-500 mb-0.5">Ult. Load w (kN/m)</label>
                      <NumericInput
                        step="0.5"
                        value={bm.loadW}
                        onChange={(e) =>
                          handleUpdateFramingBeam(axis, bm.id, { loadW: Math.max(0, Number(e.target.value) || 0) })
                        }
                        className="w-full text-xs font-mono py-1 px-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded text-slate-900 dark:text-white"
                      />
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
    );
  };

  const curSelfWeight =
    (currentStorey.b / 1000) * (currentStorey.h / 1000) * (currentStorey.clearHeight / 1000) * 24 * 1.4;

  return (
    <div className="space-y-4">
      {mode !== 'reinforcement' && (
        <>
          {!hideIdentification && <ColumnIdentificationCard input={input} onChange={onChange} />}

          {/* Dynamic Multi-Storey Input Manager */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-semibold text-slate-900 dark:text-white uppercase tracking-wider">
                  Multi-Storey Lifts &amp; Framing Joints (Top to Bottom)
                </div>
                <div className="text-[10.5px] text-slate-500">
                  Axial load N cumulates automatically from Roof down to Ground floor.
                </div>
              </div>
              <div className="flex items-center gap-2">
                {storeys.length > 1 && (
                  <button
                    type="button"
                    onClick={() => handleRemoveStorey(activeIdx)}
                    className="flex items-center gap-1 text-[11px] font-medium px-2.5 py-1 rounded-lg border border-rose-200 dark:border-rose-800 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Remove Storey</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleAddStorey}
                  className="flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-slate-900 text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-700 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Storey Below</span>
                </button>
              </div>
            </div>

            {/* Storey Selector Tabs */}
            <div className="flex gap-1.5 overflow-x-auto pb-1">
              {storeys.map((st, i) => {
                const stRes = storeyResults[i];
                return (
                  <button
                    key={st.id || `st-${i}`}
                    type="button"
                    onClick={() => onChange({ ...input, selectedLevelIndex: i })}
                    className={`text-xs px-3 py-1.5 rounded-lg shrink-0 font-medium transition-colors border cursor-pointer flex items-center gap-1.5 ${
                      activeIdx === i
                        ? 'bg-slate-900 text-white border-slate-900 dark:bg-blue-600 dark:border-blue-600 font-bold shadow-xs'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700'
                    }`}
                  >
                    <span>{st.liftName || `Storey ${i + 1}`}</span>
                    {stRes && (
                      <span
                        className={`text-[10px] font-mono px-1.5 py-0.2 rounded ${
                          activeIdx === i
                            ? 'bg-white/20 text-white'
                            : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        {stRes.designAxialLoadN.toFixed(1)} kN
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Active Storey Geometry & Axial Override */}
            <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-bold text-slate-900 dark:text-white">
                  Storey {activeIdx + 1}: {currentStorey.liftName}
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-mono text-slate-500">
                    Self-Wt = {curSelfWeight.toFixed(2)} kN
                    {activeResult ? ` | Cumul N = ${activeResult.designAxialLoadN.toFixed(1)} kN` : ''}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                <div className="col-span-2 sm:col-span-1">
                  <label className="block text-[10px] text-slate-500 mb-0.5">Storey Lift Name</label>
                  <input
                    type="text"
                    value={currentStorey.liftName}
                    onChange={(e) => handleUpdateStorey({ liftName: e.target.value })}
                    className="w-full text-xs font-medium py-1 px-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-slate-500 mb-0.5">Upper Joint Label</label>
                  <input
                    type="text"
                    value={currentStorey.jointName}
                    onChange={(e) => handleUpdateStorey({ jointName: e.target.value })}
                    className="w-full text-xs font-medium py-1 px-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-slate-500 mb-0.5">Direct Joint Axial Load (kN)</label>
                  <NumericInput
                    step="5"
                    value={currentStorey.directAxialLoadKn}
                    onChange={(e) =>
                      handleUpdateStorey({ directAxialLoadKn: Math.max(0, Number(e.target.value) || 0) })
                    }
                    className="w-full text-xs font-mono py-1 px-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-[10px] text-slate-500 mb-0.5">Column Breadth b (mm)</label>
                  <NumericInput
                    step="25"
                    value={currentStorey.b}
                    onChange={(e) => handleUpdateStorey({ b: Math.max(100, Number(e.target.value) || 225) })}
                    className="w-full text-xs font-mono py-1 px-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-slate-500 mb-0.5">Column Depth h (mm)</label>
                  <NumericInput
                    step="25"
                    value={currentStorey.h}
                    onChange={(e) => handleUpdateStorey({ h: Math.max(100, Number(e.target.value) || 225) })}
                    className="w-full text-xs font-mono py-1 px-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-slate-500 mb-0.5">Clear Height L (mm)</label>
                  <NumericInput
                    step="100"
                    value={currentStorey.clearHeight}
                    onChange={(e) =>
                      handleUpdateStorey({ clearHeight: Math.max(500, Number(e.target.value) || 3000) })
                    }
                    className="w-full text-xs font-mono py-1 px-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded text-slate-900 dark:text-white"
                  />
                </div>
              </div>
            </div>

            {/* Framing Beams at Upper Joint */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              {renderBeamEditorList('X', currentStorey.beamsX || [])}
              {renderBeamEditorList('Y', currentStorey.beamsY || [])}
            </div>
          </div>
        </>
      )}

      {mode !== 'inputs' && (
        <div className="space-y-4">
          {/* Multi-Storey Summary Schedule */}
          {storeyResults.length > 0 && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 shadow-xs space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-semibold text-slate-900 dark:text-white uppercase tracking-wider">
                  Multi-Storey Summary (Click a Storey to Detail Bars &amp; Links)
                </div>
                <span className="text-[10px] font-mono text-slate-500">
                  {designCase === 'axial'
                    ? 'BS 8110-1:1997 cl. 3.8.4.3 / 3.8.4.4'
                    : designCase === 'uniaxial'
                      ? 'BS 8110-1:1997 cl. 3.8.4.4 (Uniaxial)'
                      : 'BS 8110-1:1997 cl. 3.8.4.5 (Biaxial)'}
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-[11px] font-mono border-collapse">
                  <thead>
                    <tr className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700">
                      <th className="py-2 px-2 text-left">Storey Lift</th>
                      <th className="py-2 px-2 text-center">Class</th>
                      <th className="py-2 px-2 text-right">N (kN)</th>
                      {designCase === 'biaxial' ? (
                        <>
                          <th className="py-2 px-2 text-right">Mxx / Myy</th>
                          <th className="py-2 px-2 text-right">β</th>
                          <th className="py-2 px-2 text-right">M&apos; (kNm)</th>
                        </>
                      ) : designCase === 'uniaxial' ? (
                        <>
                          <th className="py-2 px-2 text-right">Madd (kNm)</th>
                          <th className="py-2 px-2 text-right">Md (kNm)</th>
                        </>
                      ) : (
                        <>
                          <th className="py-2 px-2 text-right">Madd (kNm)</th>
                          <th className="py-2 px-2 text-right">Design Basis</th>
                        </>
                      )}
                      <th className="py-2 px-2 text-right">100Asc/bh</th>
                      <th className="py-2 px-2 text-right">Asc,req</th>
                      <th className="py-2 px-2 text-center">Bars</th>
                      <th className="py-2 px-2 text-center">Links</th>
                      <th className="py-2 px-2 text-center">Check</th>
                    </tr>
                  </thead>
                  <tbody>
                    {storeyResults.map((sr, sIdx) => (
                      <tr
                        key={sr.id || `sr-${sIdx}`}
                        onClick={() => onChange({ ...input, selectedLevelIndex: sIdx })}
                        className={`border-b border-slate-100 dark:border-slate-800 cursor-pointer transition-colors ${
                          activeIdx === sIdx
                            ? 'bg-blue-50/80 dark:bg-blue-950/40 font-semibold'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                        }`}
                      >
                        <td className="py-2 px-2 text-left font-sans font-medium text-slate-900 dark:text-slate-100">
                          {sr.liftName}
                        </td>
                        <td className="py-2 px-2 text-center">
                          <span
                            className={`text-[10px] px-1.5 py-0.5 rounded font-semibold ${
                              sr.isShort
                                ? 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                                : 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                            }`}
                          >
                            {sr.isShort ? 'Short' : 'Slender'}
                          </span>
                        </td>
                        <td className="py-2 px-2 text-right">{sr.designAxialLoadN.toFixed(1)}</td>
                        {designCase === 'biaxial' ? (
                          <>
                            <td className="py-2 px-2 text-right">
                              {sr.designMx.toFixed(1)} / {sr.designMy.toFixed(1)}
                            </td>
                            <td className="py-2 px-2 text-right">{sr.beta.toFixed(2)}</td>
                            <td className="py-2 px-2 text-right font-bold text-blue-700 dark:text-blue-400">
                              {sr.equivalentMomentPrime.toFixed(2)}
                            </td>
                          </>
                        ) : designCase === 'uniaxial' ? (
                          <>
                            <td className="py-2 px-2 text-right">
                              {(uniaxialAxis === 'x-x' ? sr.mAddX : sr.mAddY).toFixed(2)}
                            </td>
                            <td className="py-2 px-2 text-right font-bold text-blue-700 dark:text-blue-400">
                              {sr.equivalentMomentPrime.toFixed(2)}
                            </td>
                          </>
                        ) : (
                          <>
                            <td className="py-2 px-2 text-right">
                              {Math.max(sr.mAddX, sr.mAddY).toFixed(2)}
                            </td>
                            <td className="py-2 px-2 text-right font-bold text-blue-700 dark:text-blue-400">
                              {sr.equivalentMomentPrime > 0
                                ? `M=${sr.equivalentMomentPrime.toFixed(1)} kNm`
                                : 'Axial Eq.'}
                            </td>
                          </>
                        )}
                        <td className="py-2 px-2 text-right">{sr.requiredSteelPct.toFixed(2)}%</td>
                        <td className="py-2 px-2 text-right">{sr.ascReq} mm²</td>
                        <td className="py-2 px-2 text-center">
                          {sr.providedBarCount}Y{sr.providedBarDiameter}
                        </td>
                        <td className="py-2 px-2 text-center">
                          {sr.linkGradePrefix}
                          {sr.providedLinkDiameter}@{sr.providedLinkSpacing}
                        </td>
                        <td className="py-2 px-2 text-center">
                          {sr.isStoreyPass ? (
                            <span className="inline-flex items-center gap-0.5 text-emerald-700 dark:text-emerald-400">
                              <Check className="w-3.5 h-3.5" /> OK
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-0.5 text-rose-600 dark:text-rose-400">
                              <X className="w-3.5 h-3.5" /> FAIL
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Selected Storey Rebar & Links */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold text-slate-900 dark:text-white uppercase tracking-wider">
                Reinforcement &amp; Links — {currentStorey.liftName}
              </div>
              {storeys.length > 1 && (
                <button
                  type="button"
                  onClick={handleApplyRebarAll}
                  className="text-[11px] font-medium px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Apply Bars &amp; Links to All Storeys
                </button>
              )}
            </div>

            <MemberRebarSelector
              label={`Longitudinal Main Bars (${currentStorey.liftName}) — Min 4 Bars`}
              count={Math.max(4, currentStorey.providedBarCount)}
              diameter={currentStorey.providedBarDiameter}
              reqArea={activeResult ? activeResult.ascReq : reqAsc}
              onCountChange={(c) => handleUpdateStorey({ providedBarCount: Math.max(4, c) })}
              onDiameterChange={(d) => handleUpdateStorey({ providedBarDiameter: d })}
            />

            <div className="border-t border-slate-100 dark:border-slate-800 pt-3 space-y-2">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] text-slate-500 block mb-0.5">Tie / Link Diameter (cl. 3.12.7.1)</label>
                  <select
                    value={currentStorey.providedLinkDiameter}
                    onChange={(e) =>
                      handleUpdateStorey({ providedLinkDiameter: Number(e.target.value) as BarDiameter })
                    }
                    className="w-full text-xs font-mono py-1.5 px-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                  >
                    {[8, 10, 12].map((td) => (
                      <option key={`tie-${td}`} value={td}>
                        {activeResult?.linkGradePrefix || 'R'}
                        {td}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-[10px] text-slate-500 block mb-0.5">Tie Spacing (mm c/c)</label>
                  <select
                    value={currentStorey.providedLinkSpacing}
                    onChange={(e) => handleUpdateStorey({ providedLinkSpacing: Number(e.target.value) })}
                    className="w-full text-xs font-mono py-1.5 px-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                  >
                    {REBAR_SPACINGS.map((tsp) => (
                      <option key={`tsp-${tsp}`} value={tsp}>
                        @{tsp} mm c/c
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              {activeResult && (
                <div className="space-y-2">
                  <div
                    className={`text-[10.5px] font-mono px-2.5 py-1.5 rounded-lg border flex items-center justify-between ${
                      activeResult.isLinkPass
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800 dark:bg-emerald-950/30 dark:border-emerald-800 dark:text-emerald-300'
                        : 'bg-rose-50 border-rose-200 text-rose-800 dark:bg-rose-950/30 dark:border-rose-800 dark:text-rose-300'
                    }`}
                  >
                    <span>
                      Min Link Dia: ≥ {activeResult.minLinkDia} mm | Max Spacing: ≤ {activeResult.maxLinkSpacing} mm
                    </span>
                    <span className="font-bold">
                      {activeResult.isLinkPass ? 'Links Compliant ✔' : 'Links FAIL ✘'}
                    </span>
                  </div>

                  {/* BS 8110 Compliance & Detailing Checks Grid */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 text-[10px] font-mono">
                    <div
                      className={`px-2 py-1 rounded border ${
                        activeResult.isAspectRatioOk !== false
                          ? 'bg-slate-50 border-slate-200 text-slate-700 dark:bg-slate-800/70 dark:border-slate-700 dark:text-slate-300'
                          : 'bg-rose-50 border-rose-300 text-rose-700 dark:bg-rose-950/40 dark:border-rose-800 dark:text-rose-300'
                      }`}
                    >
                      Aspect (cl.3.8.1.1): <strong>{activeResult.aspectRatio?.toFixed(2) ?? '1.00'}</strong> {activeResult.isAspectRatioOk !== false ? '✔' : '✘'}
                    </div>
                    <div
                      className={`px-2 py-1 rounded border ${
                        activeResult.isFireResistanceOk !== false && activeResult.isCoverOk !== false
                          ? 'bg-slate-50 border-slate-200 text-slate-700 dark:bg-slate-800/70 dark:border-slate-700 dark:text-slate-300'
                          : 'bg-rose-50 border-rose-300 text-rose-700 dark:bg-rose-950/40 dark:border-rose-800 dark:text-rose-300'
                      }`}
                    >
                      Fire &amp; Cover (T3.4): <strong>{activeResult.isFireResistanceOk !== false && activeResult.isCoverOk !== false ? 'OK ✔' : 'FAIL ✘'}</strong>
                    </div>
                    <div
                      className={`px-2 py-1 rounded border ${
                        activeResult.isBarSpacingOk !== false
                          ? 'bg-slate-50 border-slate-200 text-slate-700 dark:bg-slate-800/70 dark:border-slate-700 dark:text-slate-300'
                          : 'bg-rose-50 border-rose-300 text-rose-700 dark:bg-rose-950/40 dark:border-rose-800 dark:text-rose-300'
                      }`}
                    >
                      Bar Gap: <strong>{activeResult.minClearBarSpacing?.toFixed(0) ?? '—'}mm</strong> {activeResult.isBarSpacingOk !== false ? '✔' : '✘'}
                    </div>
                    <div
                      className={`px-2 py-1 rounded border ${
                        activeResult.isCrackingPass !== false
                          ? 'bg-slate-50 border-slate-200 text-slate-700 dark:bg-slate-800/70 dark:border-slate-700 dark:text-slate-300'
                          : 'bg-rose-50 border-rose-300 text-rose-700 dark:bg-rose-950/40 dark:border-rose-800 dark:text-rose-300'
                      }`}
                    >
                      Crack (cl.3.8.4.7): <strong>{activeResult.isCrackingCheckRequired ? (activeResult.isCrackingPass ? 'OK ✔' : 'FAIL ✘') : 'N/A ✔'}</strong>
                    </div>
                    <div className="px-2 py-1 rounded border bg-slate-50 border-slate-200 text-slate-700 dark:bg-slate-800/70 dark:border-slate-700 dark:text-slate-300">
                      Comp Lap: <strong>{activeResult.lapLengthCompMm ?? '—'}mm</strong>
                    </div>
                    <div
                      className={`px-2 py-1 rounded border ${
                        (activeResult.lapZoneSteelPct ?? 0) <= 10
                          ? 'bg-slate-50 border-slate-200 text-slate-700 dark:bg-slate-800/70 dark:border-slate-700 dark:text-slate-300'
                          : 'bg-amber-50 border-amber-300 text-amber-800 dark:bg-amber-950/40 dark:border-amber-800 dark:text-amber-300'
                      }`}
                    >
                      Lap 2ρ: <strong>{activeResult.lapZoneSteelPct?.toFixed(1) ?? '—'}%</strong> {(activeResult.lapZoneSteelPct ?? 0) <= 10 ? '✔' : '⚠'}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

// ======================== FOOTING INSPECTOR ========================
export const FootingInspector: React.FC<{
  input: FootingInput;
  onChange: (val: FootingInput) => void;
  reqAstX?: number;
  reqAstY?: number;
  reqAstTopX?: number;
  calculationData?: any;
  mode?: 'inputs' | 'reinforcement' | 'all';
}> = ({ input, onChange, reqAstX, reqAstY, reqAstTopX, calculationData, mode = 'all' }) => {
  const economy = calculationData?.economy;
  return (
    <div className="space-y-4">
      {mode !== 'reinforcement' && (
        <>
          {/* Footing Type & Soil Capacity */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 shadow-xs space-y-3">
            <div className="text-xs font-semibold text-slate-900 dark:text-white uppercase tracking-wider">
              Foundation Type & Soil Bearing
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onChange({ ...input, type: 'pad' })}
                className={`text-xs py-1.5 px-2 rounded-lg font-medium border transition-colors cursor-pointer ${
                  input.type === 'pad'
                    ? 'bg-blue-50 dark:bg-blue-950/40 border-blue-500 text-blue-700 dark:text-blue-300 font-semibold'
                    : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                }`}
              >
                Isolated Pad Footing
              </button>
              <button
                type="button"
                onClick={() => onChange({ ...input, type: 'combined' })}
                className={`text-xs py-1.5 px-2 rounded-lg font-medium border transition-colors cursor-pointer ${
                  input.type === 'combined'
                    ? 'bg-blue-50 dark:bg-blue-950/40 border-blue-500 text-blue-700 dark:text-blue-300 font-semibold'
                    : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                }`}
              >
                Combined Footing
              </button>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                Allowable Soil Bearing Capacity qa (kN/m²)
              </label>
              <NumericInput
                step="25"
                value={input.allowableBearingCapacity}
                onChange={(e) => onChange({ ...input, allowableBearingCapacity: Number(e.target.value) || 150 })}
                className="w-full text-xs font-mono py-1.5 px-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
              />
            </div>

            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Note: BS 8110 Table 3.4 recommends a minimum cover of 50 mm when cast on a blinding layer, or 75 mm when cast directly against earth.
            </p>
          </div>

          {/* Column Loads & Column Size */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 shadow-xs space-y-3">
            <div className="text-xs font-semibold text-slate-900 dark:text-white uppercase tracking-wider">
              Column 1 Loading & Dimensions
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[10px] text-slate-500 mb-0.5">Column cx (mm)</label>
                <NumericInput
                  value={input.columnX}
                  onChange={(e) => onChange({ ...input, columnX: Number(e.target.value) || 300 })}
                  className="w-full text-xs font-mono py-1 px-2 border rounded bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-[10px] text-slate-500 mb-0.5">Column cy (mm)</label>
                <NumericInput
                  value={input.columnY}
                  onChange={(e) => onChange({ ...input, columnY: Number(e.target.value) || 300 })}
                  className="w-full text-xs font-mono py-1 px-2 border rounded bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-[10px] text-slate-500 mb-0.5">Axial Dead Gk (kN)</label>
                <NumericInput
                  step="50"
                  value={input.axialLoadGk}
                  onChange={(e) => onChange({ ...input, axialLoadGk: Number(e.target.value) || 0 })}
                  className="w-full text-xs font-mono py-1 px-2 border rounded bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-[10px] text-slate-500 mb-0.5">Axial Live Qk (kN)</label>
                <NumericInput
                  step="25"
                  value={input.axialLoadQk}
                  onChange={(e) => onChange({ ...input, axialLoadQk: Number(e.target.value) || 0 })}
                  className="w-full text-xs font-mono py-1 px-2 border rounded bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>
              <div className="col-span-2">
                <label className="block text-[10px] text-slate-500 mb-0.5">
                  Service Moment Mx (kNm — along Length L, 0 for concentric)
                </label>
                <NumericInput
                  step="5"
                  value={input.momentMx ?? 0}
                  onChange={(e) => onChange({ ...input, momentMx: Number(e.target.value) || 0 })}
                  className="w-full text-xs font-mono py-1 px-2 border rounded bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>
            </div>

            {/* Combined Footing: Column 2 Parameters */}
            {input.type === 'combined' && (
              <div className="border-t border-slate-100 dark:border-slate-800 pt-3 space-y-2.5">
                <div className="text-[11px] font-semibold text-slate-800 dark:text-slate-200">
                  Column 2 Dimensions, Loads & Spacing
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] text-slate-500">Col 2 cx (mm)</label>
                    <NumericInput
                      value={input.col2X ?? 350}
                      onChange={(e) => onChange({ ...input, col2X: Number(e.target.value) || 350 })}
                      className="w-full text-xs font-mono py-1 px-1.5 border rounded bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-500">Col 2 cy (mm)</label>
                    <NumericInput
                      value={input.col2Y ?? 350}
                      onChange={(e) => onChange({ ...input, col2Y: Number(e.target.value) || 350 })}
                      className="w-full text-xs font-mono py-1 px-1.5 border rounded bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[10px] text-slate-500">Col 2 Gk (kN)</label>
                    <NumericInput
                      value={input.col2AxialGk ?? 600}
                      onChange={(e) => onChange({ ...input, col2AxialGk: Number(e.target.value) || 0 })}
                      className="w-full text-xs font-mono py-1 px-1.5 border rounded bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-500">Col 2 Qk (kN)</label>
                    <NumericInput
                      value={input.col2AxialQk ?? 250}
                      onChange={(e) => onChange({ ...input, col2AxialQk: Number(e.target.value) || 0 })}
                      className="w-full text-xs font-mono py-1 px-1.5 border rounded bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-500">Col Spacing (mm)</label>
                    <NumericInput
                      value={input.colDistance ?? 3500}
                      onChange={(e) => onChange({ ...input, colDistance: Number(e.target.value) || 3000 })}
                      className="w-full text-xs font-mono py-1 px-1.5 border rounded bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[10px] text-slate-500 mb-0.5">
                    Col 1 Left Edge Offset x₁ (mm — leave 0 to auto-centre resultant)
                  </label>
                  <NumericInput
                    step="50"
                    value={input.col1EdgeOffset ?? 0}
                    onChange={(e) => onChange({ ...input, col1EdgeOffset: Number(e.target.value) || 0 })}
                    className="w-full text-xs font-mono py-1 px-2 border rounded bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Footing Base Dimensions */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 shadow-xs space-y-3">
            <div className="text-xs font-semibold text-slate-900 dark:text-white uppercase tracking-wider">
              Footing Base Dimensions (L x B x h)
            </div>

            {economy && (
              <div className="rounded-lg border border-blue-200 dark:border-blue-900/60 bg-blue-50/70 dark:bg-blue-950/30 p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-[11px] font-semibold text-blue-900 dark:text-blue-200">
                    Recommended Preliminary Base Size (from loads &amp; qa)
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        onChange({
                          ...input,
                          providedLengthL: economy.recommendedL,
                          providedWidthB: economy.recommendedB,
                          thickness: economy.recommendedTrialH,
                        })
                      }
                      className="px-2.5 py-1 text-[11px] font-semibold rounded-md bg-blue-600 hover:bg-blue-700 text-white cursor-pointer"
                    >
                      Apply Trial ({economy.recommendedL} × {economy.recommendedB} × {economy.recommendedTrialH})
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onChange({
                          ...input,
                          providedLengthL: economy.recommendedL,
                          providedWidthB: economy.recommendedB,
                          thickness: economy.recommendedMinH,
                        })
                      }
                      className="px-2.5 py-1 text-[11px] font-semibold rounded-md bg-white dark:bg-slate-800 border border-blue-300 dark:border-blue-700 text-blue-800 dark:text-blue-200 hover:bg-blue-100/60 cursor-pointer"
                    >
                      Apply Min Depth ({economy.recommendedMinH} mm)
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5 sm:gap-2 text-[11px] font-mono text-slate-700 dark:text-slate-300">
                  <div>
                    Plan: <strong className="text-slate-900 dark:text-white">{economy.recommendedL} × {economy.recommendedB} mm</strong>
                  </div>
                  <div>
                    Suggested Trial h: <strong className="text-slate-900 dark:text-white">{economy.recommendedTrialH} mm</strong>
                  </div>
                  <div>
                    Min Passing h: <strong className="text-emerald-700 dark:text-emerald-400">{economy.recommendedMinH} mm</strong>
                  </div>
                </div>
                <p className="text-[10.5px] text-slate-600 dark:text-slate-400">
                  Sized for allowable bearing q<sub>a</sub>, moment eccentricity, and BS 8110 three-tier shear. Apply the suggested trial depth or enter your own dimensions, then click Design Member to check economy.
                </p>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <div>
                <label className="block text-[10px] text-slate-500 mb-0.5">Length L (mm)</label>
                <NumericInput
                  step="100"
                  value={input.providedLengthL}
                  onChange={(e) => onChange({ ...input, providedLengthL: Number(e.target.value) || 2000 })}
                  className="w-full text-xs font-mono py-1.5 px-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-[10px] text-slate-500 mb-0.5">Width B (mm)</label>
                <NumericInput
                  step="100"
                  value={input.providedWidthB}
                  onChange={(e) => onChange({ ...input, providedWidthB: Number(e.target.value) || 2000 })}
                  className="w-full text-xs font-mono py-1.5 px-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-[10px] text-slate-500 mb-0.5">Depth h (mm)</label>
                <NumericInput
                  step="50"
                  value={input.thickness}
                  onChange={(e) => onChange({ ...input, thickness: Number(e.target.value) || 450 })}
                  className="w-full text-xs font-mono py-1.5 px-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                />
              </div>
            </div>
          </div>
        </>
      )}

      {mode !== 'inputs' && (
        <>
          {/* Post-Design Utilization & Depth Economy Card */}
          {economy && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 shadow-xs space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-semibold text-slate-900 dark:text-white uppercase tracking-wider">
                  Base Utilization &amp; Depth Economy Check
                </div>
                <span className="text-[11px] font-mono text-slate-500">
                  Concrete Vol: <strong className="text-slate-800 dark:text-slate-200">{economy.concreteVolumeM3.toFixed(2)} m³</strong>
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {[
                  { label: 'Soil Bearing (q_max / qa)', pct: economy.bearingUtilPct, pass: economy.isBearingPass },
                  { label: `Shear (${economy.governingShearLabel})`, pct: economy.governingShearUtilPct, pass: economy.governingShearUtilPct <= 100 },
                  { label: 'Flexure Limit (K / 0.156)', pct: economy.flexureKUtilPct, pass: economy.flexureKUtilPct <= 100 },
                ].map((bar) => {
                  const clamped = Math.min(100, Math.max(0, bar.pct));
                  const tone = !bar.pass || bar.pct > 100 ? 'bg-rose-500' : bar.pct >= 85 ? 'bg-amber-500' : 'bg-emerald-500';
                  const textTone = !bar.pass || bar.pct > 100 ? 'text-rose-700 dark:text-rose-400' : 'text-slate-800 dark:text-slate-200';
                  return (
                    <div key={bar.label} className="space-y-1">
                      <div className="flex justify-between text-[10.5px]">
                        <span className="text-slate-600 dark:text-slate-400 truncate pr-1">{bar.label}</span>
                        <span className={`font-mono font-bold ${textTone}`}>{bar.pct.toFixed(1)}%</span>
                      </div>
                      <div className="w-full h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                        <div className={`h-full rounded-full transition-all ${tone}`} style={{ width: `${clamped}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>

              {!economy.isBearingPass && (
                <div className="rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50/70 dark:bg-rose-950/30 p-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-rose-800 dark:text-rose-200">
                  <span>
                    Plan size <strong>{input.providedLengthL} × {input.providedWidthB} mm</strong> fails soil bearing / eccentricity. Recommended minimum plan: <strong>{economy.recommendedL} × {economy.recommendedB} mm</strong>.
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      onChange({
                        ...input,
                        providedLengthL: economy.recommendedL,
                        providedWidthB: economy.recommendedB,
                      })
                    }
                    className="px-2.5 py-1 rounded-md bg-rose-600 hover:bg-rose-700 text-white font-semibold cursor-pointer shrink-0"
                  >
                    Apply {economy.recommendedL} × {economy.recommendedB}
                  </button>
                </div>
              )}

              {economy.depthStatus === 'insufficient' && economy.minPassingDepthForCurrentPlan !== null && (
                <div className="rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50/70 dark:bg-rose-950/30 p-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-rose-800 dark:text-rose-200">
                  <span>
                    Assumed depth <strong>h = {input.thickness} mm</strong> is insufficient ({economy.governingShearLabel} at {economy.governingShearUtilPct.toFixed(1)}%). Minimum adequate depth for this base is <strong>h = {economy.minPassingDepthForCurrentPlan} mm</strong>.
                  </span>
                  <button
                    type="button"
                    onClick={() => onChange({ ...input, thickness: economy.minPassingDepthForCurrentPlan! })}
                    className="px-2.5 py-1 rounded-md bg-rose-600 hover:bg-rose-700 text-white font-semibold cursor-pointer shrink-0"
                  >
                    Increase to {economy.minPassingDepthForCurrentPlan} mm
                  </button>
                </div>
              )}

              {economy.depthStatus === 'conservative' && economy.minPassingDepthForCurrentPlan !== null && (
                <div className="rounded-lg border border-amber-200 dark:border-amber-900 bg-amber-50/70 dark:bg-amber-950/30 p-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-amber-900 dark:text-amber-200">
                  <span>
                    Assumed depth <strong>h = {input.thickness} mm</strong> is conservative ({economy.governingShearLabel} at {economy.governingShearUtilPct.toFixed(1)}%). You can reduce depth to <strong>h = {economy.minPassingDepthForCurrentPlan} mm</strong> and save <strong>{economy.potentialConcreteSavingsM3.toFixed(2)} m³</strong> of concrete.
                  </span>
                  <button
                    type="button"
                    onClick={() => onChange({ ...input, thickness: economy.minPassingDepthForCurrentPlan! })}
                    className="px-2.5 py-1 rounded-md bg-amber-600 hover:bg-amber-700 text-white font-semibold cursor-pointer shrink-0"
                  >
                    Reduce Depth to {economy.minPassingDepthForCurrentPlan} mm
                  </button>
                </div>
              )}

              {economy.depthStatus === 'optimal' && (
                <div className="rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/30 p-2.5 text-[11px] text-emerald-800 dark:text-emerald-200">
                  <strong>Economical depth:</strong> h = {input.thickness} mm is optimal — reducing by 50 mm would fail <strong>{economy.limitingCheckIfReduced}</strong>.
                </div>
              )}
            </div>
          )}

          {/* Footing Reinforcement Mat */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 shadow-xs space-y-4">
            <div className="text-xs font-semibold text-slate-900 dark:text-white uppercase tracking-wider">
              Footing Reinforcement Mat
            </div>
            {input.type === 'combined' && (
              <div className="border-b border-slate-100 dark:border-slate-800 pb-3">
                <SlabRebarDropdown
                  label="Top Longitudinal Steel X (Hogging Between Columns)"
                  selectedDiameter={input.providedBarDiameterTopX ?? 16}
                  selectedSpacing={input.providedSpacingTopX ?? 150}
                  reqArea={reqAstTopX}
                  onSelect={(d, s) => onChange({ ...input, providedBarDiameterTopX: d, providedSpacingTopX: s })}
                />
              </div>
            )}
            <SlabRebarDropdown
              label={input.type === 'combined' ? 'Bottom Longitudinal Steel X (Cantilevers)' : 'Bottom Steel X (Longitudinal, along L)'}
              selectedDiameter={input.providedBarDiameterX}
              selectedSpacing={input.providedSpacingX}
              reqArea={reqAstX}
              onSelect={(d, s) => onChange({ ...input, providedBarDiameterX: d, providedSpacingX: s })}
            />
            <div className="border-t border-slate-100 dark:border-slate-800 pt-3">
              <SlabRebarDropdown
                label="Bottom Steel Y (Transverse, along B)"
                selectedDiameter={input.providedBarDiameterY}
                selectedSpacing={input.providedSpacingY}
                reqArea={reqAstY}
                onSelect={(d, s) => onChange({ ...input, providedBarDiameterY: d, providedSpacingY: s })}
              />
            </div>
          </div>
        </>
      )}
    </div>
  );
};
