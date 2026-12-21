/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * BS 8110-1:1997 & BS 8110-2:1985 Structural Engineering Type Definitions
 */

export type ElementType = 'slab' | 'stairs' | 'beam' | 'column' | 'footing';

export interface ProjectHeader {
  projectName: string;
  sheetNo: string;
  elementName: string;
  designer: string;
  checker: string;
  date: string;
  jobRef: string;
}

export interface MaterialProperties {
  fcu: number; // Concrete characteristic strength, N/mm² (20, 25, 30, 35, 40, etc.)
  fy: number;  // Main reinforcement characteristic strength, N/mm² (250, 410, 460, 500)
  fyv: number; // Shear link characteristic strength, N/mm² (250 for mild steel R-bars, 410/460/500 for high yield T/Y-bars)
  cover: number; // Nominal concrete cover, mm (e.g. 20, 25, 30, 35, 40)
  aggregateSize: number; // mm (typically 20)
}

export type BarDiameter = 8 | 10 | 12 | 16 | 20 | 25 | 32;

export interface RebarOption {
  diameter: BarDiameter;
  spacing: number; // mm (100, 125, 150, 175, 200, 225, 250, 275, 300)
  areaPerMeter: number; // mm²/m
  label: string;
}

export interface BeamRebarConfig {
  topCount: number;
  topDiameter: BarDiameter;
  bottomCount: number;
  bottomDiameter: BarDiameter;
  linkDiameter: BarDiameter;
  linkSpacing: number;
  linkLegs: number;
}

export interface ColumnRebarConfig {
  barCount: number;
  barDiameter: BarDiameter;
  linkDiameter: BarDiameter;
  linkSpacing: number;
}

// ------------------- SLAB MODULE -------------------
export type SlabType = 'two-way' | 'one-way' | 'cantilever';

export type OneWaySupportCondition = 'simply-supported' | 'continuous';

export type TwoWayEdgeCondition =
  | 'interior'                    // 1: Interior panels
  | 'one_short_discontinuous'      // 2: One short edge discontinuous
  | 'one_long_discontinuous'       // 3: One long edge discontinuous
  | 'two_adjacent_discontinuous'   // 4: Two adjacent edges discontinuous
  | 'two_short_discontinuous'      // 5: Two short edges discontinuous
  | 'two_long_discontinuous'       // 6: Two long edges discontinuous
  | 'three_edges_discontinuous_one_long_cont'  // 7: Three edges discontinuous (one long continuous)
  | 'three_edges_discontinuous_one_short_cont' // 8: Three edges discontinuous (one short continuous)
  | 'four_edges_discontinuous';    // 9: Four edges discontinuous (simply supported)

export interface SlabInput {
  panelId: string; // e.g. "Panel 1", "Panel 2", or custom text
  type: SlabType;
  lx: number; // Short / main span, mm
  ly: number; // Long / secondary span, mm
  thickness: number; // Overall thickness h, mm
  deadSuperimposed: number; // kN/m² (Finishes & Partition Loads)
  liveLoad: number; // kN/m² (Imposed load)
  edgeCondition: TwoWayEdgeCondition;

  // One-Way Slab specific
  oneWaySupportCondition?: OneWaySupportCondition;

  // Cantilever Slab specific
  cantileverSpan?: number; // Effective cantilever projection Lc, mm
  cantileverEdgeLoadGk?: number; // Optional free-edge line load (parapet/balustrade), kN/m

  // Short-Span / Main-Span (lx) Reinforcement
  providedBarX_span: BarDiameter;
  providedSpacingX_span: number;
  providedBarX_supp: BarDiameter;
  providedSpacingX_supp: number;

  // Long-Span (ly) Reinforcement (Two-Way)
  providedBarY_span: BarDiameter;
  providedSpacingY_span: number;
  providedBarY_supp: BarDiameter;
  providedSpacingY_supp: number;

  // Secondary / Distribution Reinforcement (One-Way & Cantilever)
  providedBarDist?: BarDiameter;
  providedSpacingDist?: number;

  // Cantilever Main Top Reinforcement (Hogging at support)
  providedBarCant_top?: BarDiameter;
  providedSpacingCant_top?: number;

  // Additional Partition Wall Load (Optional)
  enablePartitionWall?: boolean;
  partitionWallHeight?: number; // H in metres (e.g. 2.8, 3.0)
  partitionWallLength?: number; // Lw in metres (e.g. 3.5)
  partitionWallThickness?: 150 | 230; // mm (150 mm -> 2.75 kN/m², 230 mm -> 3.47 kN/m²)

  // Backward compatibility aliases (optional)
  providedBarX?: BarDiameter;
  providedSpacingX?: number;
  providedBarY?: BarDiameter;
  providedSpacingY?: number;
}

// ------------------- STAIRCASE MODULE (BS 8110-1:1997 HALF-TURN / DOG-LEGGED) -------------------
export type StairSupportCondition = 'simply-supported' | 'continuous';
export type LandingLoadModel = 'uniform-conservative';
export type FlightEndSupportType = 'beam-wall' | 'floor-slab' | 'second-landing';

export interface StairInput {
  // Step 1 & 2: Stairwell & Step Geometry
  floorHeight: number; // H_floor, mm (e.g. 3000)
  wellLength: number; // L_well, mm (e.g. 4000)
  wellWidth: number; // B_well, mm (e.g. 2550)
  stairwellGap: number; // g_gap between flights, mm (e.g. 150)
  flightWidth1: number; // B_flight,1, mm (e.g. 1200)
  flightWidth2: number; // B_flight,2, mm (e.g. 1200)
  riser: number; // Riser R, mm (e.g. 150)
  going: number; // Going G, mm (e.g. 290)
  waist: number; // Flight waist thickness h, mm (e.g. 175)
  finishes: number; // g_fin, kN/m² (e.g. 1.0)
  liveLoad: number; // q_k, kN/m² (e.g. 3.0)

  // Step 3: Flight Modelling (Flight 1 & Flight 2)
  flightSupportCondition?: StairSupportCondition; // Defaults to 'simply-supported' (Basic l/d = 20)
  applyFlightDeflectionBoost?: boolean; // Optional Cl. 3.10.2.3 1.15x flight factor (default false -> Basic l/d = 20)
  flight1EndSupport?: FlightEndSupportType; // Bottom end support of Flight 1
  flight1SupportWidth?: number; // Beam / wall width b_sup,1 (mm, e.g. 230 -> adds b_sup/2 = 115 mm)
  flight2EndSupport?: FlightEndSupportType; // Top end support of Flight 2
  flight2SupportWidth?: number; // Beam / wall width b_sup,2 (mm, e.g. 230 -> adds b_sup/2 = 115 mm)
  flightSupportBearing: number; // Legacy bearing centre offset, mm (retained for backward compatibility)
  flightLandingLoadShare?: 0.5; // Locked at 50% shared load on perpendicular landing strip (BS 8110 Cl. 3.10.1.2)
  identicalFlights: boolean; // If false, allow asymmetric riser split & separate Flight 2 rebar
  flight1Risers?: number; // Flight 1 riser count when asymmetric (N_R,2 = N_R,total - N_R,1)
  flight2Risers?: number; // Auto-computed N_R,total - N_R,1 (retained for backward compatibility)
  flight2SupportBearing?: number; // Legacy override (retained for backward compatibility)
  providedFlightBarDiameter?: BarDiameter; // Omit for automatic optimal selection (T12+)
  providedFlightSpacing?: number; // Omit for automatic optimal spacing (300 -> 100 mm)
  providedFlightDistDiameter?: BarDiameter; // Omit for automatic optimal selection (T10+)
  providedFlightDistSpacing?: number;
  providedFlight2BarDiameter?: BarDiameter;
  providedFlight2Spacing?: number;
  providedFlight2DistDiameter?: BarDiameter;
  providedFlight2DistSpacing?: number;

  // Step 4: Intermediate Half-Landing Modelling
  landingThickness: number; // Half-landing slab thickness h_land, mm (typically equal to waist)
  landingSupportCondition?: 'simply-supported';
  landingSupportBearing: number; // Side bearing offset per side, mm (span = B_well + 2 * side_offset)
  landingLoadModel?: LandingLoadModel; // Locked at 'uniform-conservative'
  providedLandingBarDiameter?: BarDiameter;
  providedLandingSpacing?: number;
  providedLandingDistDiameter?: BarDiameter;
  providedLandingDistSpacing?: number;

  // Step 4B (Optional): Second Landing (Floor-Level Landing) Modelling
  enableSecondLanding?: boolean;
  secondLandingLength?: number; // L_land,2 depth/width along stairwell length, mm (e.g. 1200)
  secondLandingThickness?: number; // h_land,2 slab thickness, mm (defaults to landingThickness)
  secondLandingSupportBearing?: number; // Side bearing offset per side, mm (span = B_well + 2 * side_offset)
  providedLanding2BarDiameter?: BarDiameter;
  providedLanding2Spacing?: number;
  providedLanding2DistDiameter?: BarDiameter;
  providedLanding2DistSpacing?: number;

  // Backward compatibility aliases (optional)
  flightGoingSpan?: number;
  landingSpan1?: number;
  landingSpan2?: number;
  providedBarDiameter?: BarDiameter;
  providedSpacing?: number;
}

// ------------------- BEAM MODULE -------------------
export type BeamSectionType = 'rectangular' | 't-beam' | 'l-beam';
export type BeamSubModule = 'continuous' | 'simply-supported' | 'torsional';
export type SlabTransferType = 'none' | 'uniform' | 'trapezoidal' | 'triangular';

export interface BeamSpan {
  id: string;
  name?: string; // e.g. "Span AB", "Span BC"
  length: number; // mm
  width: number; // Web width bw, mm
  depth: number; // Overall depth h, mm
  flangeWidth?: number; // Actual provided flange width or slab tributary width
  slabThickness?: number; // For T/L beams, mm
  sectionType?: BeamSectionType; // 'rectangular' | 't-beam' | 'l-beam'
  leftSupport: 'pinned' | 'continuous' | 'fixed';
  rightSupport: 'pinned' | 'continuous' | 'fixed';

  // Sizing & Loading breakdown per span
  wallHeight?: number; // m (e.g. 3.0)
  wallThickness?: number; // mm (e.g. 225 or 150)
  wallDensity?: number; // kN/m³ (e.g. 20)
  includePlaster?: boolean;
  manualBeamDeadGkb?: number; // Override beam dead load if specified

  // Slab transfer (Side 1; also used by L-Beam / Rectangular)
  slabTransferType?: SlabTransferType;
  slabLx?: number; // Short span, mm or m (e.g. 3930 mm)
  slabLy?: number; // Long span, mm or m (e.g. 5110 mm)
  slabGk?: number; // Slab dead load, kN/m² (e.g. 6.0)
  slabQk?: number; // Slab live load, kN/m² (e.g. 1.5)
  uniformSlabGk?: number; // Directly specified slab dead, kN/m
  uniformSlabQk?: number; // Directly specified slab live, kN/m

  // Slab transfer Side 2 (for T-Beam two-sided slab loading)
  slab2SameAsSide1?: boolean; // When true/undefined on T-beam with no explicit Side 2 type, Side 2 mirrors Side 1
  slab2TransferType?: SlabTransferType;
  slab2Lx?: number; // Short span Side 2, mm or m
  slab2Ly?: number; // Long span Side 2, mm or m
  slab2Gk?: number; // Slab dead load Side 2, kN/m²
  slab2Qk?: number; // Slab live load Side 2, kN/m²
  uniformSlab2Gk?: number; // Directly specified slab dead Side 2, kN/m
  uniformSlab2Qk?: number; // Directly specified slab live Side 2, kN/m

  // Resulting total characteristic loads on this span
  deadLoadGk: number; // kN/m (total Gk = Gkb + Gks)
  liveLoadQk: number; // kN/m (total Qk)

  // Per-span provided reinforcement (bottom tension & links)
  providedBottomBarCount?: number;
  providedBottomBarDiameter?: BarDiameter;
  providedLinkDiameter?: BarDiameter;
  providedLinkSpacing?: number;
}

export interface SupportReinforcementConfig {
  supportIndex: number; // 0, 1, 2...
  supportName: string; // "Support B", "Support C", etc.
  providedTopBarCount: number;
  providedTopBarDiameter: BarDiameter;
}

export interface BeamInput {
  subModule?: BeamSubModule; // 'continuous' (Active), 'simply-supported', 'torsional'
  sectionType: BeamSectionType;
  spans: BeamSpan[];
  useSimplifiedTable35IfEligible: boolean;
  torsionMoment: number; // kNm (optional torsion check)
  slabTributaryLx?: number; // For trapezoidal/triangular decomposition, mm
  slabTributaryLy?: number; // mm
  slabLoad?: number; // kN/m²
  decompositionType?: 'none' | 'trapezoidal' | 'triangular';
  selectedSpanIndex: number;
  selectedLoadCaseIds?: string[]; // Optional subset of BS 8110 load case IDs (undefined = all available cases)
  supportReinforcements?: SupportReinforcementConfig[];
  providedTopBarCount: number;
  providedTopBarDiameter: BarDiameter;
  providedBottomBarCount: number;
  providedBottomBarDiameter: BarDiameter;
  providedLinkDiameter: BarDiameter;
  providedLinkSpacing: number;
}

// ------------------- COLUMN MODULE -------------------
export type ColumnType = 'braced' | 'unbraced';
export type ColumnDesignCase = 'axial' | 'uniaxial' | 'biaxial';
export type UniaxialAxis = 'x-x' | 'y-y';
export type AxialDesignClause = '3.8.4.3' | '3.8.4.4';

export type ColumnFirePeriodHours = 0.5 | 1 | 1.5 | 2 | 3 | 4;

export interface FramingBeamInput {
  id: string;
  label: string;       // e.g. "Roof Beam 1 (BA)", "Floor Beam 1 (BC)"
  width: number;       // Beam breadth b, mm
  depth: number;       // Beam overall depth h, mm
  spanLength: number;  // Beam span L, mm
  loadW: number;       // Ultimate uniformly distributed load w, kN/m (used if loadGk/loadQk unset)
  loadGk?: number;     // Optional characteristic dead load Gk, kN/m (enables cl. 3.2.1.2.2 pattern loading)
  loadQk?: number;     // Optional characteristic imposed load Qk, kN/m (enables BS 6399-1 reduction)
}

export interface ColumnStoreyInput {
  id: string;
  liftName: string;              // e.g. "Roof to 2nd Floor"
  jointName: string;             // Upper framing joint name, e.g. "Roof", "2nd Floor"
  b: number;                     // Column breadth b, mm
  h: number;                     // Column depth h, mm
  clearHeight: number;           // Clear height L, mm
  beamsX: FramingBeamInput[];    // Framing beams along X-X axis at upper joint
  beamsY: FramingBeamInput[];    // Framing beams along Y-Y axis at upper joint
  directAxialLoadKn: number;     // Optional direct axial/point load at joint, kN
  providedBarCount: number;      // Main longitudinal bars (minimum 4 for rectangular)
  providedBarDiameter: BarDiameter;
  providedLinkDiameter: BarDiameter;
  providedLinkSpacing: number;
}

export interface ColumnStoreyResult {
  id: string;
  liftName: string;
  jointName: string;
  columnType: ColumnType;
  designCase: ColumnDesignCase;
  designMethodLabel: string;
  b: number;
  h: number;
  clearHeight: number;
  lex: number;                   // mm
  ley: number;                   // mm
  slendernessX: number;          // lex / h
  slendernessY: number;          // ley / b
  slendernessLimit: number;      // 15 (braced) or 10 (unbraced)
  isSlenderX: boolean;
  isSlenderY: boolean;
  isShort: boolean;
  isClearHeightOk: boolean;      // lo <= 60 * min(b, h)
  mAddX: number;                 // Slenderness additional moment x-x, kNm
  mAddY: number;                 // Slenderness additional moment y-y, kNm
  loadFromAbove: number;         // kN
  beamAxialLoad: number;         // kN
  directAxialLoadKn: number;     // kN
  colSelfWeight: number;         // kN
  designAxialLoadN: number;      // kN (cumulative top-down)
  iColX: number;                 // m^4
  iColY: number;                 // m^4
  kColX: number;                 // m^3
  kColY: number;                 // m^3
  sumKx: number;                 // m^3
  sumKy: number;                 // m^3
  dfColTopX: number;
  dfColTopY: number;
  femUnbalX: number;             // kNm
  femUnbalY: number;             // kNm
  mTopX: number;                 // kNm
  mTopY: number;                 // kNm
  mBotX: number;                 // kNm
  mBotY: number;                 // kNm
  mCombX: number;                // kNm
  mCombY: number;                // kNm
  eMinX: number;                 // mm
  eMinY: number;                 // mm
  mMinX: number;                 // kNm
  mMinY: number;                 // kNm
  designMx: number;              // kNm
  designMy: number;              // kNm
  dc: number;                    // mm
  hPrime: number;                // mm
  bPrime: number;                // mm
  axisGoverning: 'x-x (Major axis)' | 'y-y (Minor axis)' | 'Axial (Pure Compression)';
  beta: number;
  equivalentMomentPrime: number; // kNm
  effB: number;                  // mm
  effH: number;                  // mm
  nOverBh: number;               // N/mm²
  mOverBh2: number;              // N/mm²
  nOverBhFcu: number;
  requiredSteelPct: number;      // %
  minSteelPct: number;           // %
  ascReq: number;                // mm²
  ascProv: number;               // mm²
  provSteelPct: number;          // %
  providedBarCount: number;
  providedBarDiameter: BarDiameter;
  providedLinkDiameter: BarDiameter;
  providedLinkSpacing: number;
  linkGradePrefix: string;
  minLinkDia: number;
  maxLinkSpacing: number;
  shearForceV?: number;          // kN (BS 8110 cl. 3.8.4.6)
  shearStressV?: number;         // N/mm²
  shearStressVcPrime?: number;   // N/mm² (cl. 3.4.5.12)
  isShearPass?: boolean;
  aspectRatio?: number;          // max(b,h)/min(b,h) <= 4.0 (cl. 3.8.1.1)
  isAspectRatioOk?: boolean;
  isMinBarSizeOk?: boolean;      // phi >= 12 mm (cl. 3.12.5.3)
  isCoverOk?: boolean;           // cover >= phi (cl. 3.3.1.2) & Table 3.4 fire cover
  isFireResistanceOk?: boolean;  // Fig 3.2 min dimension & Table 3.4 cover
  minClearBarSpacing?: number;   // mm (cl. 3.12.11.1)
  isBarSpacingOk?: boolean;
  isCrackingCheckRequired?: boolean; // N < 0.2 fcu Ac (cl. 3.8.4.7)
  isCrackingPass?: boolean;
  anchorageLengthCompMm?: number; // cl. 3.12.8.9 / Table 3.27
  lapLengthCompMm?: number;       // cl. 3.12.8.13 (1.25 * l_anch)
  anchorageLengthTensMm?: number; // cl. 3.12.8.9 (when tension occurs)
  lapLengthTensMm?: number;       // cl. 3.12.8.13 (1.4 * l_anch)
  lapZoneSteelPct?: number;       // 2 * provSteelPct vs 10% (cl. 3.12.6.1)
  imposedReductionPct?: number;   // BS 6399-1 multi-storey Qk reduction %
  betaExUsed?: number;
  betaEyUsed?: number;
  isSteelPass: boolean;
  isLinkPass: boolean;
  isSectionAdequate: boolean;
  isStoreyPass: boolean;
}

export interface ColumnInput {
  columnName: string;              // e.g. "Column A1"
  columnType?: ColumnType;         // 'braced' | 'unbraced' (BS 8110 cl. 3.8.1.3)
  designCase?: ColumnDesignCase;   // 'axial' | 'uniaxial' | 'biaxial'
  uniaxialAxis?: UniaxialAxis;     // Active bending axis when designCase === 'uniaxial'
  axialClause?: AxialDesignClause; // '3.8.4.3' (0.4fcuAc+0.8Ascfy) | '3.8.4.4' (0.35fcuAc+0.7Ascfy)
  effectiveHeightRatioX?: number;  // beta_ex (Tables 3.19 / 3.20, e.g. 0.85 braced, 1.20 unbraced)
  effectiveHeightRatioY?: number;  // beta_ey
  autoEffectiveHeight?: boolean;   // Auto-compute beta_e via BS 8110-2 cl. 2.5 alpha_c stiffness ratios
  fireResistanceHours?: ColumnFirePeriodHours; // BS 8110 Table 3.4 & Fig. 3.2 (default 1 hr)
  maxAggregateSize?: number;       // h_agg in mm for cl. 3.12.11.1 min clear bar spacing (default 20 mm)
  enableImposedLoadReduction?: boolean; // BS 6399-1 Table 2 multi-storey Qk reduction (when Gk/Qk entered)
  storeys: ColumnStoreyInput[];    // Ordered Top to Bottom
  selectedLevelIndex: number;      // Active storey index in UI
  beamStiffnessFactor?: 1.0 | 0.5; // 0.5 = subframe 0.5*(I/L) BS 8110 cl. 3.2.1.2.4 (default), 1.0 = I/L
}

// ------------------- FOOTING MODULE -------------------
export type FootingType = 'pad' | 'combined';

export interface FootingInput {
  type: FootingType;
  allowableBearingCapacity: number; // qa, kN/m² (e.g. 150, 200, 250)
  thickness: number; // Footing depth h, mm
  footingCover?: number; // Nominal cover c, mm (BS 8110 Table 3.4: >= 50 mm on blinding, >= 75 mm against earth)
  castOnBlinding?: boolean; // true = 50 mm min cover (default), false = 75 mm cast directly against earth
  // Pad footing column (Column 1)
  columnX: number; // Column size in X dir, mm (e.g. 350)
  columnY: number; // Column size in Y dir, mm (e.g. 350)
  axialLoadGk: number; // kN
  axialLoadQk: number; // kN
  momentMx: number; // Service moment acting along length L (about Y-axis), kNm
  providedLengthL: number; // Length in X, mm
  providedWidthB: number; // Width in Y, mm
  // Combined footing additional parameters (Column 2)
  col2X?: number; // mm
  col2Y?: number; // mm
  col2AxialGk?: number; // kN
  col2AxialQk?: number; // kN
  colDistance?: number; // Centre-to-centre distance between Column 1 & Column 2, mm
  col1EdgeOffset?: number; // Optional left edge to Col 1 centre offset, mm (0 or undefined = auto-centre resultant)
  providedBarDiameterX: BarDiameter;
  providedSpacingX: number;
  providedBarDiameterY: BarDiameter;
  providedSpacingY: number;
  // Combined footing top longitudinal steel (for hogging between columns)
  providedBarDiameterTopX?: BarDiameter;
  providedSpacingTopX?: number;
}

// ------------------- CALCULATION SHEET LINE ITEM -------------------
export interface CalcLine {
  ref?: string;         // e.g. "BS 8110-1:1997", "cl. 3.4.1.5", "Table 3.14"
  calc: string | string[]; // Single or multi-line equation/explanation
  output?: string;      // Conclusive result e.g. "Ast = 631 mm²", "Singly Reinforced", "Deflection OK"
  isHighlight?: boolean;
  isHeader?: boolean;
  isCheckPassed?: boolean | null; // true = OK, false = FAIL, null = neutral
  visualBlock?: {
    type: 'beam-schematic' | 'beam-case-load-diagram' | 'beam-case-table' | 'beam-case-diagrams' | 'beam-envelope-diagrams';
    data: any;
  };
}

export interface SheetCalculationResult {
  title: string;
  elementRef: string;
  lines: CalcLine[];
  materials?: MaterialProperties;
  integrityIssues?: string[];
  diagramType?: 'beam' | 'column' | 'slab' | 'stair' | 'footing';
  diagramData?: any;
  summaryVerdict: {
    status: 'PASS' | 'FAIL' | 'WARNING';
    message: string;
  };
}
