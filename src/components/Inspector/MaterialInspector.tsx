/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Materials and Interactive Rebar Selector Components
 */

import React from 'react';
import { BarDiameter, MaterialProperties } from '../../types/structural';
import { REBAR_DIAMETERS, REBAR_SPACINGS, getBarArea, getSlabAsProvided } from '../../engine/bs8110';
import { NumericInput } from './NumericInput';

interface MaterialInspectorProps {
  materials: MaterialProperties;
  onChange: (updated: MaterialProperties) => void;
}

export const MaterialInspector: React.FC<MaterialInspectorProps> = ({ materials, onChange }) => {
  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 shadow-xs">
      <div className="text-xs font-semibold text-slate-900 dark:text-white uppercase tracking-wider mb-3">
        Material Strengths & Concrete Cover
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {/* Concrete Grade fcu */}
        <div>
          <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
            Concrete Grade f<sub>cu</sub> (N/mm²)
          </label>
          <div className="relative">
            <NumericInput
              value={materials.fcu}
              onValueChange={(val) => onChange({ ...materials, fcu: Math.max(15, Math.min(60, val)) })}
              className="w-full text-xs font-mono py-1.5 px-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
            <div className="flex flex-wrap gap-1 mt-1.5">
              {[20, 25, 30, 35, 40].map((grade) => (
                <button
                  key={`fcu-${grade}`}
                  type="button"
                  onClick={() => onChange({ ...materials, fcu: grade })}
                  className={`text-[9.5px] px-1.5 py-0.5 rounded font-mono transition-colors ${
                    materials.fcu === grade
                      ? 'bg-blue-600 text-white font-bold'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200'
                  }`}
                >
                  C{grade}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Main Steel fy */}
        <div>
          <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
            Main Steel f<sub>y</sub> (N/mm²)
          </label>
          <div className="relative">
            <NumericInput
              value={materials.fy}
              onValueChange={(val) => onChange({ ...materials, fy: Math.max(100, val) })}
              className="w-full text-xs font-mono py-1.5 px-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
            <div className="flex flex-wrap gap-1 mt-1.5">
              {[250, 410, 460, 500].map((fyVal) => (
                <button
                  key={`fy-${fyVal}`}
                  type="button"
                  onClick={() => onChange({ ...materials, fy: fyVal })}
                  className={`text-[9.5px] px-1.5 py-0.5 rounded font-mono transition-colors ${
                    materials.fy === fyVal
                      ? 'bg-blue-600 text-white font-bold'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200'
                  }`}
                >
                  {fyVal}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Shear Links fyv */}
        <div>
          <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
            Shear Links f<sub>yv</sub> (N/mm²)
          </label>
          <div className="relative">
            <NumericInput
              value={materials.fyv}
              onValueChange={(val) => onChange({ ...materials, fyv: Math.max(100, val) })}
              className="w-full text-xs font-mono py-1.5 px-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
            <div className="flex flex-wrap gap-1 mt-1.5">
              {[
                { label: 'Mild (R250)', val: 250 },
                { label: 'T410', val: 410 },
                { label: 'T460', val: 460 },
              ].map((linkType) => (
                <button
                  key={`fyv-${linkType.val}`}
                  type="button"
                  onClick={() => onChange({ ...materials, fyv: linkType.val })}
                  className={`text-[9.5px] px-1.5 py-0.5 rounded font-mono transition-colors ${
                    materials.fyv === linkType.val
                      ? 'bg-blue-600 text-white font-bold'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200'
                  }`}
                >
                  {linkType.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Nominal Cover */}
        <div>
          <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
            Nominal Cover c (mm)
          </label>
          <div className="relative">
            <NumericInput
              value={materials.cover}
              onValueChange={(val) => onChange({ ...materials, cover: Math.max(10, val) })}
              className="w-full text-xs font-mono py-1.5 px-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
            <div className="flex flex-wrap gap-1 mt-1.5">
              {[20, 25, 30, 35, 40].map((cVal) => (
                <button
                  key={`c-${cVal}`}
                  type="button"
                  onClick={() => onChange({ ...materials, cover: cVal })}
                  className={`text-[9.5px] px-1.5 py-0.5 rounded font-mono transition-colors ${
                    materials.cover === cVal
                      ? 'bg-blue-600 text-white font-bold'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200'
                  }`}
                >
                  {cVal}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

interface SlabRebarDropdownProps {
  label: string;
  selectedDiameter: BarDiameter;
  selectedSpacing: number;
  reqArea?: number;
  onSelect: (diameter: BarDiameter, spacing: number) => void;
}

export const SlabRebarDropdown: React.FC<SlabRebarDropdownProps> = ({
  label,
  selectedDiameter,
  selectedSpacing,
  reqArea,
  onSelect,
}) => {
  const currentProvArea = getSlabAsProvided(selectedDiameter, selectedSpacing);

  return (
    <div className="space-y-1">
      <div className="flex justify-between items-center text-[11px]">
        <span className="font-medium text-slate-700 dark:text-slate-300">{label}</span>
        {reqArea !== undefined && (
          <span className="text-[10px] font-mono text-slate-500">
            Req: <span className="font-semibold text-slate-800 dark:text-slate-200">{reqArea} mm²/m</span>
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {/* Diameter Selector */}
        <div>
          <label className="text-[10px] text-slate-500 block mb-0.5">Bar Diameter</label>
          <select
            value={selectedDiameter}
            onChange={(e) => onSelect(Number(e.target.value) as BarDiameter, selectedSpacing)}
            className="w-full text-xs font-mono py-1 px-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
          >
            {REBAR_DIAMETERS.filter((d) => d <= 25).map((d) => (
              <option key={`d-${d}`} value={d}>
                Y{d < 10 ? `0${d}` : d} (Area: {Math.round(getBarArea(d))} mm²)
              </option>
            ))}
          </select>
        </div>

        {/* Spacing Selector with Provided Area Display */}
        <div>
          <label className="text-[10px] text-slate-500 block mb-0.5">Spacing (c/c)</label>
          <select
            value={selectedSpacing}
            onChange={(e) => onSelect(selectedDiameter, Number(e.target.value))}
            className="w-full text-xs font-mono py-1 px-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
          >
            {REBAR_SPACINGS.map((sp) => {
              const prov = getSlabAsProvided(selectedDiameter, sp);
              return (
                <option key={`sp-${sp}`} value={sp}>
                  @{sp} mm ({prov} mm²/m)
                </option>
              );
            })}
          </select>
        </div>
      </div>

      {/* Provided Area Tag */}
      <div className="flex justify-between items-center text-[10px] font-mono pt-1 text-slate-600 dark:text-slate-400">
        <span>
          Provided: <strong className="text-blue-700 dark:text-blue-400">Y{selectedDiameter} @ {selectedSpacing} mm</strong>
        </span>
        <span
          className={`font-semibold ${
            reqArea !== undefined && currentProvArea >= reqArea
              ? 'text-emerald-600 dark:text-emerald-400'
              : reqArea !== undefined
              ? 'text-rose-600 dark:text-rose-400'
              : 'text-slate-900 dark:text-white'
          }`}
        >
          {currentProvArea} mm²/m
        </span>
      </div>
    </div>
  );
};

interface MemberRebarSelectorProps {
  label: string;
  count: number;
  diameter: BarDiameter;
  reqArea?: number;
  onCountChange: (count: number) => void;
  onDiameterChange: (diameter: BarDiameter) => void;
}

export const MemberRebarSelector: React.FC<MemberRebarSelectorProps> = ({
  label,
  count,
  diameter,
  reqArea,
  onCountChange,
  onDiameterChange,
}) => {
  const provArea = Math.round(count * getBarArea(diameter));

  return (
    <div className="space-y-1">
      <div className="flex justify-between items-center text-[11px]">
        <span className="font-medium text-slate-700 dark:text-slate-300">{label}</span>
        {reqArea !== undefined && (
          <span className="text-[10px] font-mono text-slate-500">
            Req: <span className="font-semibold text-slate-800 dark:text-slate-200">{reqArea} mm²</span>
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <div>
          <label className="text-[10px] text-slate-500 block mb-0.5">Bar Count</label>
          <select
            value={count}
            onChange={(e) => onCountChange(Number(e.target.value))}
            className="w-full text-xs font-mono py-1 px-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
          >
            {[2, 3, 4, 5, 6, 8, 10, 12].map((n) => (
              <option key={`count-${n}`} value={n}>
                {n} Bars
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="text-[10px] text-slate-500 block mb-0.5">Bar Size</label>
          <select
            value={diameter}
            onChange={(e) => onDiameterChange(Number(e.target.value) as BarDiameter)}
            className="w-full text-xs font-mono py-1 px-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
          >
            {REBAR_DIAMETERS.filter((d) => d >= 12).map((d) => (
              <option key={`dia-${d}`} value={d}>
                Y{d} ({Math.round(getBarArea(d))} mm²)
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="flex justify-between items-center text-[10px] font-mono pt-1 text-slate-600 dark:text-slate-400">
        <span>
          Provided: <strong className="text-blue-700 dark:text-blue-400">{count}Y{diameter}</strong>
        </span>
        <span
          className={`font-semibold ${
            reqArea !== undefined && provArea >= reqArea
              ? 'text-emerald-600 dark:text-emerald-400'
              : reqArea !== undefined
              ? 'text-rose-600 dark:text-rose-400'
              : 'text-slate-900 dark:text-white'
          }`}
        >
          {provArea} mm²
        </span>
      </div>
    </div>
  );
};
