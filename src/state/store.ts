import type { ConcertPreset } from '../types/concert';
import type {
  AcousticGenre,
  ComputedSeat,
  SeatGrade,
  VenueDefinition,
} from '../types/venue';
import type { SightlineRank } from '../data/sightlineRules';
import type { AcousticEvaluation } from '../engine/AcousticsEngine';
import type { CameraViewMode } from '../engine/CameraController';
import type {
  SightlineAnalysis,
  ViewingPosture,
} from '../engine/OcclusionAnalyzer';
import type {
  FrontPersonMode,
  StandingPlacementResult,
} from '../engine/StandingEngine';
import type {
  TransportConfigDef,
  TransportMode,
  TransportSeatInfo,
} from '../transport/types';

export type SheetTab = 'viewer' | 'select' | 'specs';

export type CompareTier = 'none' | 'highest' | 'lowest';

export interface CandidateSnapshot {
  venueId: string;
  label: string;
  grade: SeatGrade;
  seatId: string | null;
  standingZoneId: string | null;
  standingEntryNumber: number | null;
  rank: SightlineRank;
  mainDistM: number;
  effectiveDistM: number;
  occlusionPercent: number;
  angleDeg: number;
}

export interface AppState {
  venueId: string;
  presetId: string;
  customConcert: ConcertPreset | null;

  viewMode: CameraViewMode;
  blueprintMode: boolean;
  recordMode: boolean;
  mobileToolsOpen: boolean;

  selectedSectionId: string | null;
  selectedSeatId: string | null;
  selectedStandingZoneId: string | null;
  standingEntryNumber: number;
  standingDensity: number;

  heightCm: number;
  heelCm: number;
  posture: ViewingPosture;
  frontPersonMode: FrontPersonMode;
  frontDevicesRaised: boolean;
  fovDeg: number;

  sheetExpanded: boolean;
  activeTab: SheetTab;
  compareMode: CompareTier;

  candidateA: CandidateSnapshot | null;
  candidateB: CandidateSnapshot | null;
  capturePreviewUrl: string | null;

  acousticsPlaying: boolean;
  acousticGenre: AcousticGenre;
  acoustics: AcousticEvaluation | null;

  // Transport (KTX·SRT / 고속버스 / 비행기) sub-modes — 'concert' keeps the venue app untouched
  transportMode: TransportMode;
  transportConfigId: string | null;
  transportSeatCode: string | null;
  transportConfig: TransportConfigDef | null;
  transportSeat: TransportSeatInfo | null;

  // Derived runtime data
  venue: VenueDefinition;
  concert: ConcertPreset;
  selectedSeat: ComputedSeat | null;
  standingPlacement: StandingPlacementResult | null;
  analysis: SightlineAnalysis | null;
  statusToast: string | null;
}

type Listener = (state: AppState, prev: AppState) => void;

export class AppStore {
  private state: AppState;
  private listeners = new Set<Listener>();

  constructor(initial: AppState) {
    this.state = initial;
  }

  public getState(): AppState {
    return this.state;
  }

  public setState(partial: Partial<AppState>): void {
    const prev = this.state;
    this.state = { ...prev, ...partial };
    for (const listener of this.listeners) {
      listener(this.state, prev);
    }
  }

  public subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}
