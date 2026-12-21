/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * BS 8110 Structural Design Suite
 * Single-Page Full-Width Design Interface with Direct Calculation & PDF Export
 */

import React, { Suspense, lazy, useMemo, useRef, useState } from 'react';
import { ElementType, MaterialProperties, ProjectHeader, SheetCalculationResult, SlabType } from '../types/structural';
import {
  DEFAULT_HEADER,
  DEFAULT_MATERIALS,
  PRESET_BEAM_SCREENSHOT,
  PRESET_COLUMN,
  PRESET_FOOTING,
  PRESET_SLAB,
  PRESET_STAIR,
} from '../data/presets';
import { runBeamDesign } from '../engine/beamEngine';
import { runSlabDesign } from '../engine/slabEngine';
import { runStairDesign } from '../engine/stairEngine';
import { runColumnDesign } from '../engine/columnEngine';
import { runFootingDesign } from '../engine/footingEngine';
import { HeaderBar } from './HeaderBar';
import { HeaderEditorModal } from './HeaderEditorModal';
import { DesignResultsCard } from './DesignResultsCard';
import { buildSheetKey } from '../utils/sheetIntegrity';
import { MaterialInspector } from './Inspector/MaterialInspector';
import {
  BeamInspector,
  BeamSubModulesCard,
  ColumnDesignModeCard,
  ColumnIdentificationCard,
  ColumnInspector,
  FootingInspector,
  SlabInspector,
  SlabPanelIdCard,
  SlabTypeSelectorCard,
  StairInspector,
} from './Inspector/ElementInspectors';
import { Calculator, Download, Loader2, AlertTriangle } from 'lucide-react';

const CalculationSheetView = lazy(() =>
  import('./CalculationSheet/CalculationSheetView').then((m) => ({ default: m.CalculationSheetView }))
);

export const EngineeringWorkspace: React.FC = () => {
  const [activeElement, setActiveElement] = useState<ElementType>('slab');
  const [header, setHeader] = useState<ProjectHeader>({
    ...DEFAULT_HEADER,
    elementName: 'Panel 1',
    sheetNo: '15',
  });
  const [materials, setMaterials] = useState<MaterialProperties>(DEFAULT_MATERIALS);

  // Element Inputs
  const [beamInput, setBeamInput] = useState(PRESET_BEAM_SCREENSHOT);
  const [slabInput, setSlabInput] = useState(PRESET_SLAB);
  const [stairInput, setStairInput] = useState(PRESET_STAIR);
  const [columnInput, setColumnInput] = useState(PRESET_COLUMN);
  const [footingInput, setFootingInput] = useState(PRESET_FOOTING);

  const [isHeaderModalOpen, setIsHeaderModalOpen] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [isDesigning, setIsDesigning] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);

  // Completed calculation result (stored when Design Member is executed)
  const [completedResult, setCompletedResult] = useState<SheetCalculationResult | null>(null);
  const [hasDesigned, setHasDesigned] = useState(false);
  const [showColumnSheetPreview, setShowColumnSheetPreview] = useState(false);
  const [showBeamSheetPreview, setShowBeamSheetPreview] = useState(false);
  const [showFootingSheetPreview, setShowFootingSheetPreview] = useState(false);

  const resultsRef = useRef<HTMLDivElement>(null);

  // Helper to execute the BS 8110 engine for an element type
  const calculateElement = (elem: ElementType): SheetCalculationResult => {
    switch (elem) {
      case 'slab':
        return runSlabDesign(slabInput, materials);
      case 'stairs':
        return runStairDesign(stairInput, materials);
      case 'beam':
        return runBeamDesign(beamInput, materials);
      case 'column':
        return runColumnDesign(columnInput, materials);
      case 'footing':
        return runFootingDesign(footingInput, materials);
      default:
        return runSlabDesign(slabInput, materials);
    }
  };

  // Live calculation for feeding input inspectors (e.g. required rebar areas for dropdowns)
  const liveCalculationResult = useMemo(() => {
    return calculateElement(activeElement);
  }, [activeElement, beamInput, slabInput, stairInput, columnInput, footingInput, materials]);

  const handleUpdateSlabInput = (updated: typeof slabInput) => {
    setSlabInput(updated);
    if (activeElement === 'slab' && updated.panelId && header.elementName !== updated.panelId) {
      setHeader((prev) => ({ ...prev, elementName: updated.panelId }));
    }
  };

  const handleSelectSlabType = (newType: SlabType) => {
    setSlabInput((prev) => ({ ...prev, type: newType }));
    setValidationError(null);
    setHasDesigned(false);
    setCompletedResult(null);
  };

  // Update header element name when switching element tab
  const handleSelectElement = (elem: ElementType) => {
    setActiveElement(elem);
    setValidationError(null);
    setHasDesigned(false);
    setCompletedResult(null);

    let newElemName = header.elementName;
    if (elem === 'beam') newElemName = 'Beam 12 (Span AB)';
    else if (elem === 'slab') newElemName = slabInput.panelId || 'Panel 1';
    else if (elem === 'stairs') newElemName = 'Stair Flight ST-01';
    else if (elem === 'column') newElemName = columnInput.columnName || 'Column A1';
    else if (elem === 'footing') newElemName = 'Pad Footing F-01';

    setHeader((prev) => ({
      ...prev,
      elementName: newElemName,
      sheetNo:
        elem === 'beam' ? '32' : elem === 'slab' ? '15' : elem === 'stairs' ? '22' : elem === 'column' ? '41' : '53',
    }));
  };

  // 1. DESIGN MEMBER ACTION
  const handleDesignMember = () => {
    setValidationError(null);
    setIsDesigning(true);

    try {
      // Validate common material properties
      if (materials.fcu < 15 || materials.fcu > 80) {
        throw new Error('Concrete compressive strength fcu must be between 15 and 80 N/mm².');
      }
      if (materials.fy < 200 || materials.fy > 600) {
        throw new Error('Main steel yield strength fy must be between 200 and 600 N/mm².');
      }
      if (materials.cover < 10) {
        throw new Error('Nominal concrete cover must be at least 10 mm.');
      }

      // Member-specific parameter validation
      if (activeElement === 'slab') {
        if (slabInput.type === 'cantilever') {
          if (!slabInput.cantileverSpan || slabInput.cantileverSpan <= 0) {
            throw new Error('Cantilever projection Lc must be a positive value.');
          }
        } else if (slabInput.type === 'one-way') {
          if (slabInput.lx <= 0) {
            throw new Error('One-way slab main span Lx must be a positive value.');
          }
        } else if (slabInput.lx <= 0 || slabInput.ly <= 0) {
          throw new Error('Slab span dimensions (Lx, Ly) must be positive values.');
        }
        if (slabInput.thickness < 75) {
          throw new Error('Slab overall thickness must be at least 75 mm.');
        }
      } else if (activeElement === 'beam') {
        if (!beamInput.spans || beamInput.spans.length === 0) {
          throw new Error('At least one beam span must be defined.');
        }
        for (const s of beamInput.spans) {
          if (s.length <= 0) throw new Error('Beam span length must be greater than 0.');
          if (s.width <= 0 || s.depth <= 0) throw new Error('Beam cross-section dimensions must be greater than 0.');
        }
      } else if (activeElement === 'column') {
        if (!columnInput.storeys || columnInput.storeys.length === 0) {
          throw new Error('At least one column storey lift must be defined.');
        }
        for (const st of columnInput.storeys) {
          if (st.b <= 0 || st.h <= 0 || st.clearHeight <= 0) {
            throw new Error(`Column breadth, depth, and clear height for ${st.liftName || 'storey'} must be positive.`);
          }
          for (const bm of [...(st.beamsX || []), ...(st.beamsY || [])]) {
            if (bm.width <= 0 || bm.depth <= 0 || bm.spanLength <= 0) {
              throw new Error(`Framing beam "${bm.label || 'Beam'}" must have positive dimensions and span.`);
            }
          }
        }
      } else if (activeElement === 'stairs') {
        if (stairInput.waist < 75 || stairInput.landingThickness < 75) {
          throw new Error('Flight waist and half-landing thicknesses must be at least 75 mm.');
        }
        if (stairInput.riser <= 0 || stairInput.going <= 0) {
          throw new Error('Riser and going must be positive dimensions.');
        }
        if (stairInput.floorHeight <= 0 || stairInput.wellLength <= 0 || stairInput.wellWidth <= 0) {
          throw new Error('Floor-to-floor height and stairwell dimensions must be positive.');
        }
      } else if (activeElement === 'footing') {
        if (footingInput.providedLengthL <= 0 || footingInput.providedWidthB <= 0 || footingInput.thickness <= 0) {
          throw new Error('Footing plan dimensions and thickness must be positive.');
        }
      }

      // Execute calculation engine and store results
      const res = calculateElement(activeElement);
      setCompletedResult(res);
      setHasDesigned(true);

      // Scroll smoothly to results card
      setTimeout(() => {
        resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }, 80);
    } catch (err: any) {
      setValidationError(err.message || 'An error occurred during structural member design.');
    } finally {
      setIsDesigning(false);
    }
  };

  // 2. EXPORT CALCULATION SHEET (DIRECT PDF DOWNLOAD)
  const handleExportPdf = async () => {
    setIsExporting(true);
    setValidationError(null);

    try {
      // Ensure calculations have run using the latest input parameters
      const resultToExport = calculateElement(activeElement);
      setCompletedResult(resultToExport);
      setHasDesigned(true);

      const cleanName = (header.elementName || resultToExport.elementRef || 'Calculation_Sheet')
        .replace(/[/\\?%*:|"<>]/g, '_')
        .replace(/\s+/g, '_');
      const filename = `BS8110_${cleanName}_Sheet_${header.sheetNo || '01'}.pdf`;

      const targetSheetKey = buildSheetKey(header, resultToExport);

      // Load PDF exporter & CalculationSheetView chunks on demand before capturing
      const [{ exportSheetToPdf }] = await Promise.all([
        import('../utils/exportPdf'),
        import('./CalculationSheet/CalculationSheetView'),
      ]);

      // Wait two animation frames so the offscreen PDF sheet finishes mounting/rendering KaTeX before capture
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
      );

      // Export strictly the isolated sheet matching targetSheetKey to downloadable PDF
      await exportSheetToPdf(header, resultToExport, filename, targetSheetKey);
    } catch (err: any) {
      console.error('PDF generation error:', err);
      setValidationError('Failed to generate PDF. Please try again.');
    } finally {
      setIsExporting(false);
    }
  };

  // Active result used for offscreen PDF rendering
  const activePdfResult = completedResult || liveCalculationResult;

  return (
    <div className="flex flex-col h-dvh w-full max-w-full overflow-hidden bg-slate-100 dark:bg-slate-950 font-sans text-slate-900 dark:text-slate-100">
      {/* 1. Top Navigation Bar */}
      <HeaderBar
        activeElement={activeElement}
        onSelectElement={handleSelectElement}
        onOpenHeaderModal={() => setIsHeaderModalOpen(true)}
        onExportPdf={handleExportPdf}
        sheetNo={header.sheetNo}
        isExporting={isExporting}
        activeBeamSubModule={beamInput.subModule || 'continuous'}
        onSelectBeamSubModule={(sub) => setBeamInput((prev) => ({ ...prev, subModule: sub }))}
        activeSlabType={slabInput.type}
        onSelectSlabType={handleSelectSlabType}
      />

      {/* 2. Main Full-Width Single-Page Interface */}
      <main className="flex-1 overflow-y-auto overflow-x-hidden bg-[#F5F5F7] dark:bg-slate-950">
        <div className="max-w-4xl mx-auto w-full px-3 sm:px-6 py-4 sm:py-6 space-y-5 sm:space-y-6">
          {/* Section Banner */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
            <div className="min-w-0">
              <h1 className="text-lg sm:text-xl font-bold tracking-tight text-slate-900 dark:text-white leading-snug">
                {activeElement === 'slab' &&
                  `Reinforced Concrete Slab Design — ${
                    slabInput.type === 'cantilever'
                      ? 'Cantilever Slab'
                      : slabInput.type === 'one-way'
                        ? 'One-Way Slab'
                        : 'Two-Way Slab'
                  }`}
                {activeElement === 'stairs' && 'Half-Turn (Dog-Legged) Staircase Design'}
                {activeElement === 'beam' && 'Beam Design: Continuous Beam Analysis & Design'}
                {activeElement === 'column' && 'Multi-Storey Column Design'}
                {activeElement === 'footing' && 'Pad & Combined Foundation Design'}
              </h1>
            </div>
            <button
              onClick={() => setIsHeaderModalOpen(true)}
              className="text-xs text-blue-600 dark:text-blue-400 font-medium hover:underline flex items-center gap-1 cursor-pointer"
            >
              Edit Sheet Header
            </button>
          </div>

          {/* 1. DESIGN INPUT SECTIONS (Full available width) */}
          <div className="space-y-4">
            {/* Slab Type Selector + Panel Identification Card (Top of Slab Design Inputs) */}
            {activeElement === 'slab' && (
              <>
                <SlabTypeSelectorCard
                  activeType={slabInput.type}
                  onSelectType={handleSelectSlabType}
                />
                <SlabPanelIdCard
                  input={slabInput}
                  onChange={handleUpdateSlabInput}
                />
              </>
            )}

            {/* Beam Design Category Sub-Modules (Top of Beam Design Inputs) */}
            {activeElement === 'beam' && <BeamSubModulesCard />}

            {/* Column Type & Design Case Pane + Column Identification (Top of Column Design Inputs) */}
            {activeElement === 'column' && (
              <>
                <ColumnDesignModeCard input={columnInput} onChange={setColumnInput} />
                <ColumnIdentificationCard
                  input={columnInput}
                  onChange={(updated) => {
                    setColumnInput(updated);
                    if (updated.columnName && header.elementName !== updated.columnName) {
                      setHeader((prev) => ({ ...prev, elementName: updated.columnName }));
                    }
                  }}
                />
              </>
            )}

            {/* Material Strengths Card */}
            <MaterialInspector materials={materials} onChange={setMaterials} />

            {/* Member-Specific Parameter Inputs (Inputs Only) */}
            {activeElement === 'slab' && (
              <SlabInspector
                input={slabInput}
                onChange={handleUpdateSlabInput}
                calculationData={liveCalculationResult.diagramData}
                mode="inputs"
                hidePanelId
              />
            )}

            {activeElement === 'stairs' && (
              <StairInspector
                input={stairInput}
                onChange={setStairInput}
                reqAst={liveCalculationResult.diagramData?.asReq}
                calculationData={liveCalculationResult.diagramData}
                mode="inputs"
              />
            )}

            {activeElement === 'beam' && (
              <BeamInspector
                input={beamInput}
                onChange={setBeamInput}
                reqAstBottom={liveCalculationResult.diagramData?.asReqBottom}
                calculationData={liveCalculationResult.diagramData}
                mode="inputs"
                hideSubModules
              />
            )}

            {activeElement === 'column' && (
              <ColumnInspector
                input={columnInput}
                onChange={(updated) => {
                  setColumnInput(updated);
                  if (updated.columnName && header.elementName !== updated.columnName) {
                    setHeader((prev) => ({ ...prev, elementName: updated.columnName }));
                  }
                }}
                reqAsc={liveCalculationResult.diagramData?.ascReq}
                calculationData={liveCalculationResult.diagramData}
                mode="inputs"
                hideIdentification
              />
            )}

            {activeElement === 'footing' && (
              <FootingInspector
                input={footingInput}
                onChange={setFootingInput}
                calculationData={liveCalculationResult.diagramData}
                mode="inputs"
              />
            )}
          </div>

          {/* Validation Alert (if any parameter fails validation) */}
          {validationError && (
            <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 dark:bg-rose-950/40 dark:border-rose-800 text-rose-800 dark:text-rose-300 text-xs flex items-center gap-2.5">
              <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600" />
              <span>{validationError}</span>
            </div>
          )}

          {/* 2. PROMINENT "DESIGN MEMBER" BUTTON */}
          <div className="pt-2">
            <button
              type="button"
              onClick={handleDesignMember}
              disabled={isDesigning}
              className="w-full py-4 px-6 bg-slate-900 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-700 text-white font-semibold text-sm rounded-xl shadow-md transition-all flex items-center justify-center gap-2.5 cursor-pointer active:scale-[0.99] disabled:opacity-75 disabled:cursor-not-allowed"
            >
              {isDesigning ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin text-white" />
                  <span>Executing BS 8110 Design Calculations...</span>
                </>
              ) : (
                <>
                  <Calculator className="w-4 h-4 text-blue-400 dark:text-white" />
                  <span>Design Member</span>
                </>
              )}
            </button>
          </div>

          {/* 3. RELEVANT DESIGN RESULTS & REINFORCEMENT (Displayed only after clicking Design Member) */}
          {hasDesigned && (
            <div ref={resultsRef} className="pt-2 space-y-4">
              <DesignResultsCard
                result={liveCalculationResult}
                activeElement={activeElement}
              />

              {/* Reinforcement Configuration & Detailed Checks (Revealed after Design) */}
              {activeElement === 'slab' && (
                <SlabInspector
                  input={slabInput}
                  onChange={handleUpdateSlabInput}
                  calculationData={liveCalculationResult.diagramData}
                  mode="reinforcement"
                />
              )}

              {activeElement === 'stairs' && (
                <StairInspector
                  input={stairInput}
                  onChange={setStairInput}
                  reqAst={liveCalculationResult.diagramData?.asReq}
                  calculationData={liveCalculationResult.diagramData}
                  mode="reinforcement"
                />
              )}

              {activeElement === 'beam' && (
                <>
                  <BeamInspector
                    input={beamInput}
                    onChange={setBeamInput}
                    reqAstBottom={liveCalculationResult.diagramData?.asReqBottom}
                    reqAstTop={liveCalculationResult.diagramData?.asReqTop}
                    calculationData={liveCalculationResult.diagramData}
                    mode="reinforcement"
                  />

                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 sm:p-4 shadow-xs space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                      <div>
                        <div className="text-xs font-semibold text-slate-900 dark:text-white uppercase tracking-wider">
                          3-Column BS 8110 Calculation Sheet Preview
                        </div>
                        <div className="text-[11px] text-slate-500">
                          Inspect beam schematic, full Hardy Cross tables, per-case BMD/SFD, and governing envelopes before PDF export.
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowBeamSheetPreview((prev) => !prev)}
                        className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-slate-900 text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-700 cursor-pointer shrink-0"
                      >
                        {showBeamSheetPreview ? 'Hide Calculation Sheet' : 'Show Calculation Sheet'}
                      </button>
                    </div>
                    {showBeamSheetPreview && (
                      <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl bg-slate-100 p-2 sm:p-4">
                        <Suspense fallback={<div className="py-10 text-center text-xs text-slate-500">Loading calculation sheet...</div>}>
                          <CalculationSheetView
                            header={header}
                            result={liveCalculationResult}
                            materials={materials}
                            sheetKey={buildSheetKey(header, liveCalculationResult)}
                            sheetRole="preview"
                            onEditHeader={() => setIsHeaderModalOpen(true)}
                            onExportPdf={handleExportPdf}
                            isExporting={isExporting}
                          />
                        </Suspense>
                      </div>
                    )}
                  </div>
                </>
              )}

              {activeElement === 'column' && (
                <>
                  <ColumnInspector
                    input={columnInput}
                    onChange={(updated) => {
                      setColumnInput(updated);
                      if (updated.columnName && header.elementName !== updated.columnName) {
                        setHeader((prev) => ({ ...prev, elementName: updated.columnName }));
                      }
                    }}
                    reqAsc={liveCalculationResult.diagramData?.ascReq}
                    calculationData={liveCalculationResult.diagramData}
                    mode="reinforcement"
                  />

                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 sm:p-4 shadow-xs space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                      <div>
                        <div className="text-xs font-semibold text-slate-900 dark:text-white uppercase tracking-wider">
                          3-Column BS 8110 Calculation Sheet Preview
                        </div>
                        <div className="text-[11px] text-slate-500">
                          Inspect all Reference, Calculations, and Output steps across every storey before PDF export.
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowColumnSheetPreview((prev) => !prev)}
                        className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-slate-900 text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-700 cursor-pointer shrink-0"
                      >
                        {showColumnSheetPreview ? 'Hide Calculation Sheet' : 'Show Calculation Sheet'}
                      </button>
                    </div>
                    {showColumnSheetPreview && (
                      <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl bg-slate-100 p-2 sm:p-4">
                        <Suspense fallback={<div className="py-10 text-center text-xs text-slate-500">Loading calculation sheet...</div>}>
                          <CalculationSheetView
                            header={header}
                            result={liveCalculationResult}
                            materials={materials}
                            sheetKey={buildSheetKey(header, liveCalculationResult)}
                            sheetRole="preview"
                            onEditHeader={() => setIsHeaderModalOpen(true)}
                            onExportPdf={handleExportPdf}
                            isExporting={isExporting}
                          />
                        </Suspense>
                      </div>
                    )}
                  </div>
                </>
              )}

              {activeElement === 'footing' && (
                <>
                  <FootingInspector
                    input={footingInput}
                    onChange={setFootingInput}
                    reqAstX={liveCalculationResult.diagramData?.asReqX}
                    reqAstY={liveCalculationResult.diagramData?.asReqY}
                    reqAstTopX={liveCalculationResult.diagramData?.asReqTopX}
                    calculationData={liveCalculationResult.diagramData}
                    mode="reinforcement"
                  />

                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 sm:p-4 shadow-xs space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                      <div>
                        <div className="text-xs font-semibold text-slate-900 dark:text-white uppercase tracking-wider">
                          3-Column BS 8110 Calculation Sheet Preview
                        </div>
                        <div className="text-[11px] text-slate-500">
                          Inspect bearing pressure, three-tier shear checks, reinforcement, detailing, and foundation plan before PDF export.
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowFootingSheetPreview((prev) => !prev)}
                        className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-slate-900 text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-700 cursor-pointer shrink-0"
                      >
                        {showFootingSheetPreview ? 'Hide Calculation Sheet' : 'Show Calculation Sheet'}
                      </button>
                    </div>
                    {showFootingSheetPreview && (
                      <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl bg-slate-100 p-2 sm:p-4">
                        <Suspense fallback={<div className="py-10 text-center text-xs text-slate-500">Loading calculation sheet...</div>}>
                          <CalculationSheetView
                            header={header}
                            result={liveCalculationResult}
                            materials={materials}
                            sheetKey={buildSheetKey(header, liveCalculationResult)}
                            sheetRole="preview"
                            onEditHeader={() => setIsHeaderModalOpen(true)}
                            onExportPdf={handleExportPdf}
                            isExporting={isExporting}
                          />
                        </Suspense>
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          )}

          {/* 4. PROMINENT "EXPORT CALCULATION SHEET" BUTTON */}
          <div className="pt-1 pb-12">
            <button
              type="button"
              onClick={handleExportPdf}
              disabled={isExporting}
              className="w-full py-4 px-6 bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 text-white font-semibold text-sm rounded-xl shadow-md transition-all flex items-center justify-center gap-2.5 cursor-pointer active:scale-[0.99] disabled:cursor-not-allowed"
            >
              {isExporting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin text-white" />
                  <span>Generating Complete Calculation Sheet PDF...</span>
                </>
              ) : (
                <>
                  <Download className="w-4 h-4" />
                  <span>Export Calculation Sheet</span>
                </>
              )}
            </button>
            <p className="text-center text-[11px] text-slate-500 dark:text-slate-400 mt-2">
              Exports complete multi-page calculation sheet in professional PDF format with LaTeX equations, BS 8110 references, and vector detailing diagrams.
            </p>
          </div>
        </div>
      </main>

      {/* 5. Header Editor Modal */}
      <HeaderEditorModal
        isOpen={isHeaderModalOpen}
        header={header}
        onSave={(newH) => setHeader(newH)}
        onClose={() => setIsHeaderModalOpen(false)}
      />

      {/* 6. Offscreen Engine Container (Mounted only during PDF export when no live preview is already on screen) */}
      {isExporting && !(activeElement === 'column' && showColumnSheetPreview) && !(activeElement === 'beam' && showBeamSheetPreview) && !(activeElement === 'footing' && showFootingSheetPreview) && (
        <div
          aria-hidden="true"
          className="no-print pointer-events-none select-none fixed -top-[99999px] -left-[99999px] opacity-0"
          style={{ width: '794px' }}
        >
          <Suspense fallback={null}>
            <CalculationSheetView
              header={header}
              result={activePdfResult}
              materials={materials}
              sheetKey={buildSheetKey(header, activePdfResult)}
              sheetRole="export"
              onEditHeader={() => setIsHeaderModalOpen(true)}
            />
          </Suspense>
        </div>
      )}
    </div>
  );
};

export default EngineeringWorkspace;
