export type Vec2 = [number, number];

export type VenueType = 'arena' | 'theater' | 'concert-hall';

export type AcousticGenre = 'classical' | 'musical' | 'concert' | 'piano';

export interface VenueAcoustics {
  rt60Sec: number;
  volumeM3: number;
  clarityBias: number;
  hasLineArrayPA: boolean;
  defaultGenre: AcousticGenre;
  acousticNote: string;
}

export type SeatGrade = 'VIP' | 'R' | 'S' | 'A';

export interface CalibrationAnchor {
  id: string;
  label: string;
  world: Vec2;
}

export interface FloorBounds {
  width: number;
  depth: number;
  center: Vec2;
  shape: 'ellipse' | 'rectangle' | 'rounded-rect';
  calibrationAnchors: [
    CalibrationAnchor,
    CalibrationAnchor,
    CalibrationAnchor,
    CalibrationAnchor,
  ];
}

export interface MidRailingDefinition {
  id: string;
  label: string;
  beforeRow: number;
  height: number;
  sections?: string[];
}

export interface SectionDefinition {
  id: string;
  name: string;
  center: Vec2;
  innerRadiusX: number;
  innerRadiusZ: number;
  angleStartDeg: number;
  angleEndDeg: number;
  rowCount: number;
  seatsPerRow: number | number[];
  aisleAfterSeats: number[];
  defaultGrade: SeatGrade;
  rowStartNumber?: number;
  seatStartNumber?: number;
  floorElevationOffset?: number;
  facingTarget?: Vec2;
}

export interface TierDefinition {
  id: string;
  name: string;
  floorElevation: number;
  riserHeight: number;
  treadDepth: number;
  railingHeight: number;
  railingType: 'bar' | 'glass-bar' | 'solid-wall';
  overhangY: number | null;
  overhangStartRow?: number | null;
  midRailings?: MidRailingDefinition[];
  sections: SectionDefinition[];
}

export interface PhotoSeatMarker {
  seatId: string;
  label: string;
  note: string;
}

export type ArchitecturalSignature =
  | 'kspo-cable-dome'
  | 'gocheok-baseball-dome'
  | 'jamsil-spaceframe'
  | 'inspire-horseshoe'
  | 'bluesquare-modern-hall'
  | 'charlotte-classic-theater'
  | 'sac-vineyard-hall'
  | 'generic';

export interface VenueArchitecture {
  ceilingHeight: number;
  wallRadiusX: number;
  wallRadiusZ: number;
  roofStyle: 'dome' | 'arena' | 'theater';
  signature?: ArchitecturalSignature;
}

export interface VenueDefinition {
  $schema?: string;
  id: string;
  name: string;
  shortName: string;
  type: VenueType;
  capacity: number;
  sourceUrl: string;
  isEstimated: boolean;
  estimationNote: string;
  verifiedFacts?: string[];
  dataUpdatedAt?: string;
  isCustom?: boolean;
  stageReference: Vec2;
  floorBounds: FloorBounds;
  architecture: VenueArchitecture;
  acoustics?: VenueAcoustics;
  tiers: TierDefinition[];
  photoSeatMarkers: PhotoSeatMarker[];
}

export interface ComputedSeat {
  seatId: string;
  instanceId: number;
  venueId: string;
  tierId: string;
  tierName: string;
  sectionId: string;
  sectionName: string;
  row: number;
  seatNumber: number;
  grade: SeatGrade;
  x: number;
  y: number;
  z: number;
  yaw: number;
  rowIndex: number;
  riserHeight: number;
  treadDepth: number;
  hasPhotoMarker: boolean;
  photoNote?: string;
}
