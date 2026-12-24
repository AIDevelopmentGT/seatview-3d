import type { SeatGrade, Vec2 } from './venue';

export type Polygon2D = Vec2[];

export interface SideScreenConfig {
  x: number;
  y: number;
  z: number;
  width: number;
  height: number;
  yawDeg: number;
}

export interface MainStageConfig {
  polygon: Polygon2D;
  height: number;
  performerPoint: Vec2;
  ledWall: {
    width: number;
    height: number;
    z: number;
    x?: number;
  };
  sideScreens: SideScreenConfig[];
  trussHeight: number;
}

export interface ExtendedStageConfig {
  id: string;
  name: string;
  polygon: Polygon2D;
  height: number;
  performerPoint?: Vec2;
}

export interface FohBoothConfig {
  polygon: Polygon2D;
  height: number;
  label: string;
}

export interface StandingZoneConfig {
  id: string;
  code: string;
  name: string;
  polygon: Polygon2D;
  fenceEdges: [number, number][];
  capacity: number;
  grade: SeatGrade;
}

export interface ConcertPreset {
  id: string;
  venueId: string;
  concertName: string;
  description: string;
  mainStage: MainStageConfig;
  extendedStages: ExtendedStageConfig[];
  fohBooth: FohBoothConfig | null;
  standingZones: StandingZoneConfig[];
  gradeOverrides: Record<string, SeatGrade>;
}
