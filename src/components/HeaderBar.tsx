/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Apple-Styled Top Navigation Bar following the Top Bar Contract
 */

import React from 'react';
import { ElementType, BeamSubModule, SlabType } from '../types/structural';
import { Edit3, Download, Loader2, ChevronDown, Check, Lock } from 'lucide-react';

interface HeaderBarProps {
  activeElement: ElementType;
  onSelectElement: (type: ElementType) => void;
  onOpenHeaderModal: () => void;
  onPrint?: () => void;
  onExportPdf?: () => void;
  sheetNo: string;
  isExporting?: boolean;
  activeBeamSubModule?: BeamSubModule;
  onSelectBeamSubModule?: (sub: BeamSubModule) => void;
  activeSlabType?: SlabType;
  onSelectSlabType?: (slabType: SlabType) => void;
}

const SLAB_TYPE_SHORT_LABELS: Record<SlabType, string> = {
  'two-way': 'Two-Way',
  'one-way': 'One-Way',
  cantilever: 'Cantilever',
};

export const HeaderBar: React.FC<HeaderBarProps> = ({
  activeElement,
  onSelectElement,
  onOpenHeaderModal,
  onPrint,
  onExportPdf,
  sheetNo,
  isExporting = false,
  activeBeamSubModule = 'continuous',
  onSelectBeamSubModule,
  activeSlabType = 'two-way',
  onSelectSlabType,
}) => {
  const [isSlabMenuOpen, setIsSlabMenuOpen] = React.useState(false);
  const [isBeamMenuOpen, setIsBeamMenuOpen] = React.useState(false);
  const headerRef = React.useRef<HTMLElement>(null);

  // Close dropdowns when clicking outside header
  React.useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (headerRef.current && !headerRef.current.contains(e.target as Node)) {
        setIsSlabMenuOpen(false);
        setIsBeamMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const slabOptions = [
    { id: 'two-way' as SlabType, label: 'Two-Way Slab', ref: 'Table 3.14' },
    { id: 'one-way' as SlabType, label: 'One-Way Slab', ref: 'Cl. 3.5.2' },
    { id: 'cantilever' as SlabType, label: 'Cantilever Slab', ref: 'Cl. 3.5.2' },
  ] as const;

  const renderSlabDropdownContent = () => (
    <>
      <div className="px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400 border-b border-slate-100 dark:border-slate-800 mb-1">
        Select Slab Design Type
      </div>
      {slabOptions.map((item) => {
        const isSelected = activeElement === 'slab' && activeSlabType === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              if (activeElement !== 'slab') {
                onSelectElement('slab');
              }
              if (onSelectSlabType) onSelectSlabType(item.id);
              setIsSlabMenuOpen(false);
            }}
            className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-xs font-medium cursor-pointer transition-colors text-left my-0.5 ${
              isSelected
                ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-semibold border border-blue-200 dark:border-blue-800'
                : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <div className="flex items-center gap-2">
              {isSelected ? (
                <Check className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              ) : (
                <span className="w-3.5 h-3.5 inline-block" />
              )}
              <span>{item.label}</span>
            </div>
            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400">
              {item.ref}
            </span>
          </button>
        );
      })}
    </>
  );

  const renderBeamDropdownContent = () => (
    <>
      <div className="px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400 border-b border-slate-100 dark:border-slate-800 mb-1">
        Beam Design Sub-Modules
      </div>

      {/* 1. Simply Supported Beam (Disabled / Coming Soon) */}
      <div
        className="flex items-center justify-between px-2.5 py-2 rounded-lg text-xs text-slate-400 dark:text-slate-500 cursor-not-allowed select-none bg-slate-50/50 dark:bg-slate-800/30"
        title="Simply Supported Beam - Coming Soon"
      >
        <div className="flex items-center gap-2">
          <Lock className="w-3.5 h-3.5 text-slate-400" />
          <span>Simply Supported Beam</span>
        </div>
        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-400">
          Coming Soon
        </span>
      </div>

      {/* 2. Continuous Beam (Active) */}
      <button
        type="button"
        onClick={() => {
          onSelectElement('beam');
          if (onSelectBeamSubModule) onSelectBeamSubModule('continuous');
          setIsBeamMenuOpen(false);
        }}
        className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-xs font-medium cursor-pointer transition-colors text-left my-1 ${
          activeElement === 'beam' && activeBeamSubModule === 'continuous'
            ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-semibold border border-blue-200 dark:border-blue-800'
            : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
        }`}
      >
        <div className="flex items-center gap-2">
          <Check className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
          <span>Continuous Beam</span>
        </div>
        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-blue-100 dark:bg-blue-900/60 text-blue-700 dark:text-blue-300 font-bold">
          Active
        </span>
      </button>

      {/* 3. Torsional Beam (Disabled / Coming Soon) */}
      <div
        className="flex items-center justify-between px-2.5 py-2 rounded-lg text-xs text-slate-400 dark:text-slate-500 cursor-not-allowed select-none bg-slate-50/50 dark:bg-slate-800/30"
        title="Torsional Beam - Coming Soon"
      >
        <div className="flex items-center gap-2">
          <Lock className="w-3.5 h-3.5 text-slate-400" />
          <span>Torsional Beam</span>
        </div>
        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-400">
          Coming Soon
        </span>
      </div>
    </>
  );

  return (
    <header
      ref={headerRef}
      className="no-print relative bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 shrink-0 z-30 w-full max-w-full"
    >
      {/* Top Row: Brand + Desktop Nav + Primary Actions */}
      <div className="h-12 md:h-14 px-3 sm:px-4 md:px-6 flex items-center justify-between gap-2 md:gap-6">
        {/* Zone 1: Brand Wordmark */}
        <div className="flex items-center gap-2 shrink-0 min-w-0">
          <span className="text-sm sm:text-base font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap">
            Bawa RCD Suite
          </span>
        </div>

        {/* Zone 2: Desktop Navigation Links (md and up) */}
        <nav className="hidden md:flex items-center gap-1 lg:gap-2">
          {/* Parent Category: Slabs with Type Selector Dropdown */}
          <div className="relative">
            <button
              onClick={() => {
                if (activeElement !== 'slab') {
                  onSelectElement('slab');
                }
                setIsBeamMenuOpen(false);
                setIsSlabMenuOpen((prev) => !prev);
              }}
              className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap transition-all cursor-pointer ${
                activeElement === 'slab'
                  ? 'bg-slate-900 text-white dark:bg-blue-600 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
              title="Slab Design (Two-Way, One-Way, Cantilever)"
            >
              <span>Slabs</span>
              {activeElement === 'slab' && (
                <span className="hidden lg:inline text-[10px] opacity-80 font-normal">
                  ({SLAB_TYPE_SHORT_LABELS[activeSlabType]})
                </span>
              )}
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform duration-200 ${
                  isSlabMenuOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {isSlabMenuOpen && (
              <div className="absolute left-0 top-full mt-1.5 w-64 bg-white dark:bg-slate-900 rounded-xl shadow-xl border border-slate-200 dark:border-slate-800 p-1.5 z-50">
                {renderSlabDropdownContent()}
              </div>
            )}
          </div>

          {/* Staircases */}
          <button
            onClick={() => {
              setIsSlabMenuOpen(false);
              setIsBeamMenuOpen(false);
              onSelectElement('stairs');
            }}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap transition-colors cursor-pointer ${
              activeElement === 'stairs'
                ? 'bg-slate-900 text-white dark:bg-blue-600 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            Staircases
          </button>

          {/* Parent Category: Beam Design with Sub-Modules */}
          <div className="relative">
            <button
              onClick={() => {
                if (activeElement !== 'beam') {
                  onSelectElement('beam');
                }
                setIsSlabMenuOpen(false);
                setIsBeamMenuOpen((prev) => !prev);
              }}
              className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap transition-all cursor-pointer ${
                activeElement === 'beam'
                  ? 'bg-slate-900 text-white dark:bg-blue-600 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
              title="Beam Design (Continuous, Simply Supported, Torsional)"
            >
              <span>Beam Design</span>
              {activeElement === 'beam' && (
                <span className="hidden lg:inline text-[10px] opacity-80 font-normal">
                  (Continuous)
                </span>
              )}
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform duration-200 ${
                  isBeamMenuOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {isBeamMenuOpen && (
              <div className="absolute left-0 top-full mt-1.5 w-64 bg-white dark:bg-slate-900 rounded-xl shadow-xl border border-slate-200 dark:border-slate-800 p-1.5 z-50">
                {renderBeamDropdownContent()}
              </div>
            )}
          </div>

          {/* Columns */}
          <button
            onClick={() => {
              setIsSlabMenuOpen(false);
              setIsBeamMenuOpen(false);
              onSelectElement('column');
            }}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap transition-colors cursor-pointer ${
              activeElement === 'column'
                ? 'bg-slate-900 text-white dark:bg-blue-600 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            Columns
          </button>

          {/* Footings */}
          <button
            onClick={() => {
              setIsSlabMenuOpen(false);
              setIsBeamMenuOpen(false);
              onSelectElement('footing');
            }}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap transition-colors cursor-pointer ${
              activeElement === 'footing'
                ? 'bg-slate-900 text-white dark:bg-blue-600 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            Footings
          </button>
        </nav>

        {/* Zone 3: 1 Primary Action + Quick Header Editor Trigger */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            onClick={onOpenHeaderModal}
            className="flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300 hover:text-slate-900 px-2 sm:px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap cursor-pointer"
            title="Edit Sheet No, Designer, Checker & Project details"
          >
            <Edit3 className="w-3.5 h-3.5 text-slate-500" />
            <span className="hidden sm:inline">Sheet </span>
            <span>#{sheetNo}</span>
          </button>

          <button
            onClick={onExportPdf || onPrint}
            disabled={isExporting}
            className="flex items-center gap-1.5 px-2.5 sm:px-3.5 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 rounded-lg shadow-xs transition-colors whitespace-nowrap cursor-pointer disabled:cursor-not-allowed"
            title="Download Print-Ready Multi-Page PDF"
          >
            {isExporting ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span className="hidden sm:inline">Exporting...</span>
                <span className="sm:hidden">PDF...</span>
              </>
            ) : (
              <>
                <Download className="w-3.5 h-3.5" />
                <span>Export PDF</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Mobile Navigation Bar (< md) */}
      <nav
        aria-label="Structural elements"
        className="md:hidden border-t border-slate-100 dark:border-slate-800 px-2 py-1.5 flex items-center gap-1 overflow-x-auto no-scrollbar bg-slate-50/70 dark:bg-slate-900/80"
      >
        <button
          type="button"
          onClick={() => {
            if (activeElement !== 'slab') {
              onSelectElement('slab');
            }
            setIsBeamMenuOpen(false);
            setIsSlabMenuOpen((prev) => !prev);
          }}
          className={`flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 transition-all cursor-pointer ${
            activeElement === 'slab'
              ? 'bg-slate-900 text-white dark:bg-blue-600 shadow-xs'
              : 'text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/70'
          }`}
        >
          <span>Slabs</span>
          <ChevronDown
            className={`w-3 h-3 transition-transform duration-200 ${isSlabMenuOpen ? 'rotate-180' : ''}`}
          />
        </button>

        <button
          type="button"
          onClick={() => {
            setIsSlabMenuOpen(false);
            setIsBeamMenuOpen(false);
            onSelectElement('stairs');
          }}
          className={`px-2.5 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
            activeElement === 'stairs'
              ? 'bg-slate-900 text-white dark:bg-blue-600 shadow-xs'
              : 'text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/70'
          }`}
        >
          Staircases
        </button>

        <button
          type="button"
          onClick={() => {
            if (activeElement !== 'beam') {
              onSelectElement('beam');
            }
            setIsSlabMenuOpen(false);
            setIsBeamMenuOpen((prev) => !prev);
          }}
          className={`flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 transition-all cursor-pointer ${
            activeElement === 'beam'
              ? 'bg-slate-900 text-white dark:bg-blue-600 shadow-xs'
              : 'text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/70'
          }`}
        >
          <span>Beams</span>
          <ChevronDown
            className={`w-3 h-3 transition-transform duration-200 ${isBeamMenuOpen ? 'rotate-180' : ''}`}
          />
        </button>

        <button
          type="button"
          onClick={() => {
            setIsSlabMenuOpen(false);
            setIsBeamMenuOpen(false);
            onSelectElement('column');
          }}
          className={`px-2.5 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
            activeElement === 'column'
              ? 'bg-slate-900 text-white dark:bg-blue-600 shadow-xs'
              : 'text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/70'
          }`}
        >
          Columns
        </button>

        <button
          type="button"
          onClick={() => {
            setIsSlabMenuOpen(false);
            setIsBeamMenuOpen(false);
            onSelectElement('footing');
          }}
          className={`px-2.5 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
            activeElement === 'footing'
              ? 'bg-slate-900 text-white dark:bg-blue-600 shadow-xs'
              : 'text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/70'
          }`}
        >
          Footings
        </button>
      </nav>

      {/* Mobile Dropdown Drawer (anchored safely inside viewport width, never clipped by horizontal scroll) */}
      {(isSlabMenuOpen || isBeamMenuOpen) && (
        <div className="md:hidden border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 shadow-lg">
          {isSlabMenuOpen ? renderSlabDropdownContent() : renderBeamDropdownContent()}
        </div>
      )}
    </header>
  );
};
