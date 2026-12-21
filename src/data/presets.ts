/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Real Standard Engineering Presets for BS 8110 Design Suite
 */

import {
  BeamInput,
  ColumnInput,
  FootingInput,
  MaterialProperties,
  ProjectHeader,
  SlabInput,
  StairInput,
} from '../types/structural';

export const DEFAULT_MATERIALS: MaterialProperties = {
  fcu: 25, // C25 concrete
  fy: 410, // High yield steel fy = 410 N/mm² (or 460)
  fyv: 250, // Mild steel links R250 (or T460)
  cover: 25, // 25 mm cover
  aggregateSize: 20,
};

export const DEFAULT_HEADER: ProjectHeader = {
  projectName: 'Multi-Storey Commercial Development',
  sheetNo: '32',
  elementName: 'Beam 12 (Span AB)',
  designer: 'ENG/16/CIV/00287',
  checker: 'ENG/12/CIV/00104',
  date: 'May 2026',
  jobRef: 'PRJ-2026-LON-8110',
};

// Preset from Reference Sheet: Beam 12 (Continuous Beam AB-BC-CD-DE)
export const PRESET_BEAM_SCREENSHOT: BeamInput = {
  subModule: 'continuous',
  sectionType: 'l-beam',
  spans: [
    {
      id: 'span-1',
      name: 'Span AB',
      sectionType: 'l-beam',
      length: 5180,
      width: 225,
      depth: 450,
      slabThickness: 150,
      flangeWidth: 587.6,
      wallHeight: 3.0,
      wallThickness: 225,
      wallDensity: 20,
      includePlaster: true,
      slabTransferType: 'trapezoidal',
      slabLx: 3930,
      slabLy: 5110,
      slabGk: 6.0,
      slabQk: 1.5,
      deadLoadGk: 26.23,
      liveLoadQk: 2.37,
      leftSupport: 'pinned',
      rightSupport: 'continuous',
      providedBottomBarCount: 3,
      providedBottomBarDiameter: 16,
      providedLinkDiameter: 8,
      providedLinkSpacing: 125,
    },
    {
      id: 'span-2',
      name: 'Span BC',
      sectionType: 'l-beam',
      length: 2460,
      width: 225,
      depth: 450,
      slabThickness: 150,
      flangeWidth: 397.2,
      wallHeight: 3.0,
      wallThickness: 225,
      wallDensity: 20,
      includePlaster: true,
      slabTransferType: 'none',
      deadLoadGk: 16.77,
      liveLoadQk: 0,
      leftSupport: 'continuous',
      rightSupport: 'continuous',
      providedBottomBarCount: 2,
      providedBottomBarDiameter: 16,
      providedLinkDiameter: 8,
      providedLinkSpacing: 200,
    },
    {
      id: 'span-3',
      name: 'Span CD',
      sectionType: 'l-beam',
      length: 5180,
      width: 225,
      depth: 450,
      slabThickness: 150,
      flangeWidth: 587.6,
      wallHeight: 3.0,
      wallThickness: 225,
      wallDensity: 20,
      includePlaster: true,
      slabTransferType: 'trapezoidal',
      slabLx: 3930,
      slabLy: 5110,
      slabGk: 6.0,
      slabQk: 1.5,
      deadLoadGk: 26.23,
      liveLoadQk: 2.37,
      leftSupport: 'continuous',
      rightSupport: 'continuous',
      providedBottomBarCount: 3,
      providedBottomBarDiameter: 16,
      providedLinkDiameter: 8,
      providedLinkSpacing: 200,
    },
    {
      id: 'span-4',
      name: 'Span DE',
      sectionType: 'l-beam',
      length: 2990,
      width: 225,
      depth: 450,
      slabThickness: 150,
      flangeWidth: 434.3,
      wallHeight: 3.0,
      wallThickness: 225,
      wallDensity: 20,
      includePlaster: true,
      slabTransferType: 'triangular',
      slabLx: 2990,
      slabGk: 6.0,
      slabQk: 1.5,
      deadLoadGk: 22.75,
      liveLoadQk: 1.495,
      leftSupport: 'continuous',
      rightSupport: 'pinned',
      providedBottomBarCount: 3,
      providedBottomBarDiameter: 12,
      providedLinkDiameter: 8,
      providedLinkSpacing: 200,
    },
  ],
  useSimplifiedTable35IfEligible: false,
  torsionMoment: 0,
  selectedSpanIndex: 0,
  supportReinforcements: [
    { supportIndex: 1, supportName: 'Support B', providedTopBarCount: 6, providedTopBarDiameter: 12 },
    { supportIndex: 2, supportName: 'Support C', providedTopBarCount: 4, providedTopBarDiameter: 12 },
    { supportIndex: 3, supportName: 'Support D', providedTopBarCount: 5, providedTopBarDiameter: 12 },
  ],
  providedTopBarCount: 6,
  providedTopBarDiameter: 12,
  providedBottomBarCount: 3,
  providedBottomBarDiameter: 16,
  providedLinkDiameter: 8,
  providedLinkSpacing: 125,
};

// Preset Slab: Two-Way Panel (with defaults for One-Way and Cantilever modes)
export const PRESET_SLAB: SlabInput = {
  panelId: 'Panel 1',
  type: 'two-way',
  lx: 3500,
  ly: 4500,
  thickness: 150,
  deadSuperimposed: 1.5,
  liveLoad: 3.0,
  edgeCondition: 'interior',
  oneWaySupportCondition: 'simply-supported',
  cantileverSpan: 1500,
  cantileverEdgeLoadGk: 0,
  enablePartitionWall: false,
  partitionWallHeight: 3.0,
  partitionWallLength: 3.5,
  partitionWallThickness: 150,
  providedBarX_span: 10,
  providedSpacingX_span: 200, // 393 mm²/m
  providedBarX_supp: 10,
  providedSpacingX_supp: 200, // 393 mm²/m
  providedBarY_span: 10,
  providedSpacingY_span: 200, // 393 mm²/m
  providedBarY_supp: 10,
  providedSpacingY_supp: 200, // 393 mm²/m
  providedBarDist: 8,
  providedSpacingDist: 200, // 251 mm²/m
  providedBarCant_top: 12,
  providedSpacingCant_top: 150, // 754 mm²/m
  providedBarX: 10,
  providedSpacingX: 200,
  providedBarY: 10,
  providedSpacingY: 200,
};

// Preset Staircase: Half-Turn (Dog-Legged) Staircase per BS 8110-1:1997
export const PRESET_STAIR: StairInput = {
  // Step 1 & 2: Stairwell & Step Geometry
  floorHeight: 3000, // H_floor = 3000 mm -> H_flight = 1500 mm
  wellLength: 4000, // L_well = 4000 mm -> L_landing = 4000 - 2610 = 1390 mm >= 1200 mm
  wellWidth: 2550, // B_well = 1200 + 150 + 1200 = 2550 mm
  stairwellGap: 150,
  flightWidth1: 1200,
  flightWidth2: 1200,
  riser: 150, // N_R = 1500 / 150 = 10 risers/flight
  going: 290, // 2R + G = 590 mm (within 580 - 600 mm); N_G = 9 -> L_going = 2610 mm
  waist: 175,
  finishes: 1.0,
  liveLoad: 3.0,

  // Step 3: Flight Modelling
  flightSupportCondition: 'simply-supported',
  applyFlightDeflectionBoost: false,
  flight1EndSupport: 'beam-wall',
  flight1SupportWidth: 230, // Beam/wall width -> adds b_sup / 2 = 115 mm
  flight2EndSupport: 'beam-wall',
  flight2SupportWidth: 230, // Beam/wall width -> adds b_sup / 2 = 115 mm
  flightSupportBearing: 115, // Legacy compatibility alias
  flightLandingLoadShare: 0.5,
  identicalFlights: true,
  flight1Risers: 10,
  flight2Risers: 10,
  flight2SupportBearing: 115,

  // Step 4: Intermediate Half-Landing Modelling
  landingThickness: 175,
  landingSupportCondition: 'simply-supported',
  landingSupportBearing: 115, // Side bearing offset per side (span = B_well + 2 * 115)
  landingLoadModel: 'uniform-conservative',

  // Step 4B (Optional): Second Landing
  enableSecondLanding: false,
  secondLandingLength: 1200,
  secondLandingThickness: 175,
  secondLandingSupportBearing: 115, // Side bearing offset per side (span = B_well + 2 * 115)
};

// Preset Column: 3-Storey Biaxial Column (Column A1: Roof to Ground)
export const PRESET_COLUMN: ColumnInput = {
  columnName: 'Column A1',
  columnType: 'braced',
  designCase: 'biaxial',
  uniaxialAxis: 'x-x',
  axialClause: '3.8.4.4',
  effectiveHeightRatioX: 0.85,
  effectiveHeightRatioY: 0.85,
  selectedLevelIndex: 0,
  beamStiffnessFactor: 0.5,
  storeys: [
    {
      id: 'storey-roof-2nd',
      liftName: 'Roof to 2nd Floor',
      jointName: 'Roof',
      b: 225,
      h: 225,
      clearHeight: 3000,
      beamsX: [
        {
          id: 'roof-bx-1',
          label: 'Roof Beam 1 (BA)',
          width: 225,
          depth: 300,
          spanLength: 5180,
          loadW: 12.48,
        },
      ],
      beamsY: [
        {
          id: 'roof-by-1',
          label: 'Roof Beam 3 (BC)',
          width: 225,
          depth: 300,
          spanLength: 3930,
          loadW: 11.56,
        },
      ],
      directAxialLoadKn: 0,
      providedBarCount: 4,
      providedBarDiameter: 20,
      providedLinkDiameter: 8,
      providedLinkSpacing: 175,
    },
    {
      id: 'storey-2nd-1st',
      liftName: '2nd Floor to 1st Floor',
      jointName: '2nd Floor',
      b: 225,
      h: 225,
      clearHeight: 3000,
      beamsX: [
        {
          id: 'flr2-bx-1',
          label: 'Floor Beam 1 (BA)',
          width: 225,
          depth: 450,
          spanLength: 5180,
          loadW: 40.51,
        },
      ],
      beamsY: [
        {
          id: 'flr2-by-1',
          label: 'Floor Beam 3 (BC)',
          width: 225,
          depth: 450,
          spanLength: 3930,
          loadW: 57.6,
        },
      ],
      directAxialLoadKn: 0,
      providedBarCount: 4,
      providedBarDiameter: 20,
      providedLinkDiameter: 8,
      providedLinkSpacing: 175,
    },
    {
      id: 'storey-1st-ground',
      liftName: '1st Floor to Ground Floor',
      jointName: '1st Floor',
      b: 225,
      h: 225,
      clearHeight: 3000,
      beamsX: [
        {
          id: 'flr1-bx-1',
          label: 'Floor Beam 1 (BA)',
          width: 225,
          depth: 450,
          spanLength: 5180,
          loadW: 40.51,
        },
      ],
      beamsY: [
        {
          id: 'flr1-by-1',
          label: 'Floor Beam 3 (BC)',
          width: 225,
          depth: 450,
          spanLength: 3930,
          loadW: 57.6,
        },
      ],
      directAxialLoadKn: 0,
      providedBarCount: 4,
      providedBarDiameter: 20,
      providedLinkDiameter: 8,
      providedLinkSpacing: 175,
    },
  ],
};

// Preset Footing: Pad Footing with 3-Tier Shear
export const PRESET_FOOTING: FootingInput = {
  type: 'pad',
  allowableBearingCapacity: 180,
  thickness: 500,
  columnX: 350,
  columnY: 350,
  axialLoadGk: 650,
  axialLoadQk: 300,
  momentMx: 20,
  providedLengthL: 2500,
  providedWidthB: 2500,
  col2X: 350,
  col2Y: 350,
  col2AxialGk: 600,
  col2AxialQk: 250,
  colDistance: 3500,
  col1EdgeOffset: 0,
  providedBarDiameterX: 16,
  providedSpacingX: 200,
  providedBarDiameterY: 16,
  providedSpacingY: 200,
  providedBarDiameterTopX: 16,
  providedSpacingTopX: 150,
};
