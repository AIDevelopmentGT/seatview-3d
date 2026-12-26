export type TransportMode = 'concert' | 'rail' | 'bus' | 'air';
export type VehicleMode = 'rail' | 'bus' | 'air';

export type SeatSide = 'window' | 'aisle' | 'middle' | 'single';
export type WindowRelation = 'window' | 'partial' | 'none' | 'not-applicable';
export type SeatFacing = 1 | -1; // -1 = forward (toward the front of the vehicle, -Z), +1 = backward (+Z)

export interface ColumnDef {
  key: string;
  kind: SeatSide;
  block: 'left' | 'center' | 'right';
}

export interface TransportWindowSpec {
  /** Distance between window centers along the cabin (m) */
  pitchM: number;
  /** Window opening width along the cabin (m) */
  widthM: number;
  /** Window opening vertical bounds above cabin floor (m) */
  yBottom: number;
  yTop: number;
  /** Windows are skipped within this distance of a door / exit row center (m) */
  doorClearanceM: number;
}

export interface RailExtras {
  facingPattern: 'forward' | 'ktx1-mixed';
  /** Rows whose window seat sits against a window pillar / wall (verified rows only) */
  pillarRows: number[];
  /** Row pairs that face each other across a shared table */
  tableBayRows: [number, number][];
  /** Row-based shared wall outlet rows (e.g. KTX-1 general rows 1·3·5·10·12·14) */
  wallOutletRows: number[];
  outletMode: 'none' | 'all-seats' | 'wall-rows';
  outletNote: string;
  sideDoorRows: number[];
  carLabel: string;
}

export interface BusExtras {
  busStyle: 'standard' | 'deluxe' | 'premium';
  /** Rows near the rear wheel housing (seat tray raised / foot space reduced) */
  wheelRows: number[];
  /** Last row configuration */
  lastRowMode: 'normal' | 'five' | 'four';
  hasTv: boolean;
  hasCurtain: boolean;
  hasMonitor: boolean;
  hasPartition: boolean;
}

export interface AirExtras {
  narrowBody: boolean;
  exitRows: number[];
  /** Door / exit door row centers used to remove windows around door stations */
  doorRows: number[];
  wingRows: [number, number];
  engineRows: [number, number];
  lavAftCount: number;
  lavFrontCount: number;
  galleyFront: boolean;
  windowSpec: TransportWindowSpec;
}

export interface TransportConfigDef {
  id: string;
  mode: VehicleMode;
  name: string;
  shortName: string;
  classLabel: string;
  vehicle: string;
  operator: string;
  configNote: string;
  pitchMm: number;
  widthMm: number;
  aisleWidthMm: number;
  reclineDeg: number;
  reclineLabel: string;
  columns: ColumnDef[];
  rows: number;
  rowStartNumber: number;
  lengthM: number;
  interiorWidthM: number;
  interiorHeightM: number;
  floorAboveGroundM: number;
  wallGapM: number;
  frontOffsetM: number;
  rearOffsetM: number;
  features: string[];
  notes: string[];
  sourceNote: string;
  dataBasis: string;
  rail?: RailExtras;
  bus?: BusExtras;
  air?: AirExtras;
}

export interface Badge {
  label: string;
  tone: 'good' | 'warn' | 'neutral';
}

export interface TransportSeatInfo {
  id: string;
  code: string;
  row: number;
  colKey: string;
  x: number;
  y: number;
  z: number;
  facing: SeatFacing;
  directionLabel: '순방향' | '역방향';
  side: SeatSide;
  sideLabel: string;
  pitchMm: number;
  widthMm: number;
  seatClass: string;
  windowRel: WindowRelation;
  windowLabel: string;
  windowNote: string;
  outlet: boolean;
  outletNote: string;
  tableNote: string;
  exitRow: boolean;
  exitNote: string;
  overWing: boolean;
  wingNote: string;
  bulkhead: boolean;
  bulkheadNote: string;
  rearRow: boolean;
  rearNote: string;
  noiseLabel: string;
  nearLavatory: boolean;
  nearGalley: boolean;
  singleSeat: boolean;
  windowSided: boolean;
  badges: Badge[];
  summary: string;
}

export interface TransportWindow {
  z: number;
  width: number;
  kind: 'window' | 'exit-hatch';
}

export interface TransportSpecial {
  kind:
    | 'lavatory'
    | 'galley'
    | 'door'
    | 'exit'
    | 'driver'
    | 'tv'
    | 'wheelhouse'
    | 'counter'
    | 'bulkhead'
    | 'table'
    | 'rack';
  label: string;
  side: 'left' | 'right' | 'center';
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
}

export interface TransportLayout {
  config: TransportConfigDef;
  seats: TransportSeatInfo[];
  seatByCode: Map<string, TransportSeatInfo>;
  windowsLeft: TransportWindow[];
  windowsRight: TransportWindow[];
  specials: TransportSpecial[];
  zFront: number;
  zRear: number;
  lengthM: number;
  halfWidthM: number;
  heightM: number;
  floorAboveGroundM: number;
  bounds: {
    minX: number;
    maxX: number;
    minZ: number;
    maxZ: number;
  };
}
