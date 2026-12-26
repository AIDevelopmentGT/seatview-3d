import * as THREE from 'three';
import './ui/styles.css';

import {
  getPresetById,
  getPresetsForVenue,
  getVenueById,
  registerCustomVenue,
} from './data/registry';
import { GRADE_META } from './data/sightlineRules';
import { SceneManager } from './engine/SceneManager';
import {
  VenueMeshBuilder,
  type VenueBuildResult,
} from './engine/VenueMeshBuilder';
import { StageBuilder, type StageBuildResult } from './engine/StageBuilder';
import {
  computePolygonCentroid,
  StandingEngine,
} from './engine/StandingEngine';
import {
  computeEyeOffsetMeters,
  OcclusionAnalyzer,
} from './engine/OcclusionAnalyzer';
import { CameraController } from './engine/CameraController';
import {
  AcousticsEngine,
  evaluateAcoustics,
  getVenueAcoustics,
} from './engine/AcousticsEngine';
import { PngBlueprintTool } from './mapper/PngBlueprintTool';
import { VenueCreatorTool } from './mapper/VenueCreatorTool';
import { AppStore, type AppState, type CandidateSnapshot } from './state/store';
import { parseUrlState, syncStateToUrl } from './state/urlSync';
import { HudController } from './ui/HudController';
import type { ConcertPreset } from './types/concert';
import type { ComputedSeat } from './types/venue';
import { TransportBuilder, type TransportBuildResult } from './transport/TransportBuilder';
import {
  DEFAULT_TRANSPORT_CONFIG,
  getTransportConfig,
  getTransportLayout,
} from './transport/data';
import type {
  TransportConfigDef,
  TransportMode,
  VehicleMode,
} from './transport/types';
import type { GazePreset } from './ui/TransportHudController';

class SeatViewApp {
  private sceneManager: SceneManager;
  private venueBuilder = new VenueMeshBuilder();
  private stageBuilder = new StageBuilder();
  private standingEngine = new StandingEngine();
  private occlusionAnalyzer = new OcclusionAnalyzer();
  private acousticsEngine = new AcousticsEngine();
  private cameraController: CameraController;
  private blueprintTool: PngBlueprintTool;
  private venueCreatorTool: VenueCreatorTool;
  private store: AppStore;
  private hud: HudController;

  private overlay2DCanvas: HTMLCanvasElement;
  private overlay2DCtx: CanvasRenderingContext2D;

  private currentVenueBuild: VenueBuildResult | null = null;
  private currentStageBuild: StageBuildResult | null = null;
  private pickRaycaster = new THREE.Raycaster();
  private toastTimer: number | null = null;

  // Transport (KTX·SRT / 고속버스 / 비행기) 3D sub-modes
  private transportBuilder = new TransportBuilder();
  private currentTransportBuild: TransportBuildResult | null = null;
  private lastTransportConfigByMode: Partial<Record<VehicleMode, string>> = {};
  private venueBackground: THREE.Color | THREE.Texture | null = null;
  private venueFog: THREE.Fog | THREE.FogExp2 | null = null;

  constructor() {
    const sceneCanvas = document.getElementById(
      'scene-canvas',
    ) as HTMLCanvasElement;
    this.overlay2DCanvas = document.getElementById(
      'overlay-2d-canvas',
    ) as HTMLCanvasElement;
    const blueprintLayer = document.getElementById(
      'blueprint-layer',
    ) as HTMLElement;
    const hudRoot = document.getElementById('hud-root') as HTMLElement;

    const ctx2d = this.overlay2DCanvas.getContext('2d');
    if (!ctx2d) throw new Error('Failed to create 2D overlay canvas context');
    this.overlay2DCtx = ctx2d;

    this.sceneManager = new SceneManager(sceneCanvas);
    this.sceneManager.scene.add(this.standingEngine.root);
    this.sceneManager.scene.add(this.occlusionAnalyzer.frontSeatGroup);
    this.venueBackground = this.sceneManager.scene.background;
    this.venueFog = this.sceneManager.scene.fog;

    // Initialize state from URL query & zero-server shared custom venue/concert hash
    const urlInit = parseUrlState();
    if (urlInit.customVenue) {
      registerCustomVenue(urlInit.customVenue);
    }
    const initialVenue = getVenueById(urlInit.venueId ?? 'kspo-dome');
    const initialPreset =
      urlInit.customConcert && urlInit.customConcert.venueId === initialVenue.id
        ? urlInit.customConcert
        : getPresetById(urlInit.presetId ?? '', initialVenue.id);
    const defaultAcousticGenre = getVenueAcoustics(initialVenue).defaultGenre;
    this.acousticsEngine.setGenre(defaultAcousticGenre);

    const initialTransportMode: TransportMode = urlInit.transportMode ?? 'concert';
    let initialTransportConfig: TransportConfigDef | null = null;
    if (initialTransportMode !== 'concert') {
      const requested = getTransportConfig(urlInit.transportConfigId);
      initialTransportConfig =
        requested && requested.mode === initialTransportMode
          ? requested
          : getTransportConfig(DEFAULT_TRANSPORT_CONFIG[initialTransportMode]);
    }

    const initialState: AppState = {
      venueId: initialVenue.id,
      presetId: initialPreset.id,
      customConcert:
        urlInit.customConcert && urlInit.customConcert.venueId === initialVenue.id
          ? urlInit.customConcert
          : null,
      viewMode: initialTransportMode !== 'concert' ? 'overview' : (urlInit.viewMode ?? 'overview'),
      blueprintMode: false,
      recordMode: false,
      mobileToolsOpen: false,

      selectedSectionId: null,
      selectedSeatId: initialTransportMode !== 'concert' ? null : (urlInit.seatId ?? null),
      selectedStandingZoneId: initialTransportMode !== 'concert' ? null : (urlInit.standingZoneId ?? null),
      standingEntryNumber: urlInit.entryNumber ?? 120,
      standingDensity: urlInit.density ?? 4.0,

      heightCm: urlInit.heightCm ?? 165,
      heelCm: urlInit.heelCm ?? 3,
      posture: urlInit.posture ?? 'seated',
      frontPersonMode: urlInit.frontPersonMode ?? 'average',
      frontDevicesRaised: urlInit.frontDevicesRaised ?? false,
      fovDeg: urlInit.fovDeg ?? 54,

      sheetExpanded: false,
      activeTab: 'viewer',
      compareMode: 'none',

      candidateA: null,
      candidateB: null,
      capturePreviewUrl: null,

      acousticsPlaying: false,
      acousticGenre: defaultAcousticGenre,
      acoustics: null,

      transportMode: initialTransportMode,
      transportConfigId: initialTransportConfig?.id ?? null,
      transportSeatCode: null,
      transportConfig: initialTransportConfig,
      transportSeat: null,

      venue: initialVenue,
      concert: initialPreset,
      selectedSeat: null,
      standingPlacement: null,
      analysis: null,
      statusToast: null,
    };

    this.store = new AppStore(initialState);

    this.cameraController = new CameraController(sceneCanvas, {
      onModeCameraChange: (cam) => {
        this.sceneManager.setActiveCamera(cam);
        this.redraw2DOverlay();
      },
      onFovChange: (fov) => {
        this.store.setState({ fovDeg: fov });
      },
      onClick: (ndcX, ndcY) => this.handleViewportClick(ndcX, ndcY),
      onHover: (ndcX, ndcY) => this.handleViewportHover(ndcX, ndcY),
      onPlanTransformChange: () => {
        this.redraw2DOverlay();
        this.blueprintTool.redraw();
      },
    });

    this.blueprintTool = new PngBlueprintTool(
      blueprintLayer,
      this.cameraController,
      {
        onApplyConcert: (customConcert) => this.applyCustomConcert(customConcert),
        onClose: () => this.setBlueprintMode(false),
        onToast: (msg) => this.showToast(msg),
      },
    );

    this.venueCreatorTool = new VenueCreatorTool({
      onVenueRegistered: (venue) => {
        this.switchVenue(venue.id);
        this.showToast(`새 공연장 "${venue.name}" 등록 및 3D 로드 완료`);
      },
      onVenueDeleted: (deletedId) => {
        if (this.store.getState().venueId === deletedId) {
          this.switchVenue('kspo-dome');
        } else {
          this.hud.setAvailableSeats(this.currentVenueBuild?.seats ?? []);
          this.hud.render(this.store.getState());
        }
        this.showToast('커스텀 공연장이 삭제되었습니다.');
      },
      onToast: (msg) => this.showToast(msg),
    });

    this.hud = new HudController(hudRoot, {
      onSelectVenue: (venueId) => this.switchVenue(venueId),
      onOpenVenueCreator: () => this.venueCreatorTool.open(),
      onSelectPreset: (presetId) => this.switchPreset(presetId),
      onSetViewMode: (mode) => {
        this.store.setState({ mobileToolsOpen: false });
        this.switchViewMode(mode);
      },
      onToggleBlueprintMode: () => {
        this.store.setState({ mobileToolsOpen: false });
        this.setBlueprintMode(!this.store.getState().blueprintMode);
      },
      onToggleRecordMode: () => {
        const next = !this.store.getState().recordMode;
        this.store.setState({ recordMode: next, mobileToolsOpen: false });
      },
      onToggleMobileTools: () =>
        this.store.setState({
          mobileToolsOpen: !this.store.getState().mobileToolsOpen,
        }),
      onCapturePng: () => this.capturePng(),
      onCloseCapturePreview: () =>
        this.store.setState({ capturePreviewUrl: null }),
      onShareCapturedPng: () => void this.shareCapturedPng(),
      onCopyShareUrl: () => this.copyShareUrl(),
      onToggleComparePrice: () => this.togglePriceComparison(),
      onSaveCandidate: (slot) => this.saveCandidateSlot(slot),
      onJumpCandidate: (slot) => this.jumpToCandidateSlot(slot),
      onClearCandidates: () => {
        this.store.setState({ candidateA: null, candidateB: null });
        this.showToast('후보 A/B 비교 목록을 초기화했습니다.');
      },
      onBackToOverview: () => this.returnToOverview(),
      onResetGaze: () => {
        this.cameraController.resetFirstPersonGaze();
        this.showToast('무대 정면으로 시선을 맞췄습니다.');
      },
      onQuickJumpQuery: (q) => this.handleQuickJumpQuery(q),
      onAdjustFov: (delta) =>
        this.cameraController.setFpFov(this.cameraController.getFpFov() + delta),
      onSetFovPreset: (fov, label) => {
        this.cameraController.setFpFov(fov);
        if (label) this.showToast(`${label} 배율 (FOV ${fov}°) 적용`);
      },
      onToggleAcoustics: () => {
        void this.acousticsEngine.toggle().then((playing) => {
          this.store.setState({ acousticsPlaying: playing });
          this.showToast(
            playing
              ? '3D 공간음향 시뮬레이션 재생 중 (이어폰 권장)'
              : '공간음향 재생을 정지했습니다.',
          );
        });
      },
      onSelectAcousticGenre: (genre) => {
        this.acousticsEngine.setGenre(genre);
        this.store.setState({ acousticGenre: genre });
        if (!this.acousticsEngine.getIsPlaying()) {
          void this.acousticsEngine.start().then(() => {
            this.store.setState({ acousticsPlaying: true });
          });
        }
      },

      onToggleSheet: () =>
        this.store.setState({
          sheetExpanded: !this.store.getState().sheetExpanded,
        }),
      onSelectTab: (tab) => this.store.setState({ activeTab: tab }),

      onHeightChange: (heightCm) => {
        this.store.setState({ heightCm });
        this.recomputeActiveSightline(false);
      },
      onHeelChange: (heelCm) => {
        this.store.setState({ heelCm });
        this.recomputeActiveSightline(false);
      },
      onPostureChange: (posture) => {
        this.store.setState({ posture });
        this.recomputeActiveSightline(false);
      },
      onFrontPersonChange: (frontPersonMode) => {
        this.store.setState({ frontPersonMode });
        this.recomputeActiveSightline(false);
      },
      onFrontDevicesChange: (frontDevicesRaised) => {
        this.store.setState({ frontDevicesRaised });
        this.recomputeActiveSightline(false);
      },

      onSelectStandingZone: (zoneId) => this.selectStandingZone(zoneId, true),
      onStandingEntryChange: (entry) => {
        const s = this.store.getState();
        const zone = s.selectedStandingZoneId
          ? this.standingEngine.getZoneById(s.selectedStandingZoneId)
          : null;
        const clamped = zone
          ? Math.max(1, Math.min(zone.capacity, Math.round(entry)))
          : Math.max(1, Math.round(entry));
        this.store.setState({ standingEntryNumber: clamped });
        this.recomputeActiveSightline(false);
      },
      onStandingDensityChange: (density) => {
        this.store.setState({ standingDensity: density });
        this.recomputeActiveSightline(false);
      },

      onFocusSection: (sectionId) => this.focusSection(sectionId),
      onJumpToSeat: (seatId) => this.selectSeatById(seatId, true),
      onJumpToSectionRowSeat: (sectionId, row, seatNum) =>
        this.jumpToSectionRowSeat(sectionId, row, seatNum),

      onSetTransportMode: (mode) => this.setTransportMode(mode),
      onSelectTransportConfig: (configId) => this.switchTransportConfig(configId),
      onSelectTransportSeat: (code) => this.selectTransportSeat(code, true),
      onTransportQuickJump: (q) => this.handleTransportQuickJump(q),
      onTransportBackOverview: () => this.returnToTransportOverview(),
      onTransportOpenSeatMap: () => {
        this.store.setState({ mobileToolsOpen: false });
        this.hud.expandTransportSheet();
      },
      onTransportGaze: (preset) => this.handleTransportGaze(preset),
    });

    this.store.subscribe((state) => {
      this.hud.render(state);
      syncStateToUrl(state);
      this.redraw2DOverlay();
    });

    this.sceneManager.onResize((w, h) => {
      this.cameraController.resize(w, h);
      this.resize2DOverlay(w, h);
      this.blueprintTool.resizeCanvas();
    });

    this.sceneManager.onTick((dt) => {
      this.cameraController.update(dt);
    });

    // Build initial scene and apply any URL-restored seat/standing/mode
    this.rebuildVenueAndConcert(initialVenue.id, initialPreset);
    if (initialTransportMode !== 'concert' && initialTransportConfig) {
      this.enterTransportMode(
        initialTransportMode,
        initialTransportConfig.id,
        urlInit.transportSeatCode ?? null,
      );
      if (urlInit.fovDeg !== undefined) {
        this.cameraController.setFpFov(urlInit.fovDeg);
      }
    } else {
      this.restoreInitialSelection(urlInit);
    }

    const vp = this.sceneManager.getViewportSize();
    this.cameraController.resize(vp.width, vp.height);
    this.resize2DOverlay(vp.width, vp.height);
    this.sceneManager.setActiveCamera(this.cameraController.getActiveCamera());
    this.sceneManager.start();
    this.hud.render(this.store.getState());
  }

  private restoreInitialSelection(urlInit: ReturnType<typeof parseUrlState>): void {
    if (urlInit.fovDeg !== undefined) {
      this.cameraController.setFpFov(urlInit.fovDeg);
    }
    if (urlInit.standingZoneId) {
      const zone = this.standingEngine.getZoneById(urlInit.standingZoneId);
      if (zone) {
        this.selectStandingZone(zone.id, false);
        if (urlInit.viewMode === 'plan-2d') {
          this.switchViewMode('plan-2d');
        }
        return;
      }
    }
    if (urlInit.seatId && this.currentVenueBuild?.seatById.has(urlInit.seatId)) {
      this.selectSeatById(urlInit.seatId, false);
      if (urlInit.viewMode === 'plan-2d') {
        this.switchViewMode('plan-2d');
      }
      return;
    }
    if (urlInit.viewMode === 'plan-2d') {
      this.switchViewMode('plan-2d');
    }
  }

  private rebuildVenueAndConcert(venueId: string, concert: ConcertPreset): void {
    const venue = getVenueById(venueId);

    if (this.currentVenueBuild) {
      this.sceneManager.scene.remove(this.currentVenueBuild.root);
      this.currentVenueBuild.dispose();
    }
    if (this.currentStageBuild) {
      this.sceneManager.scene.remove(this.currentStageBuild.root);
      this.currentStageBuild.dispose();
    }
    this.occlusionAnalyzer.clearFrontSpectators();

    this.currentVenueBuild = this.venueBuilder.build(
      venue,
      concert.gradeOverrides,
    );
    this.sceneManager.scene.add(this.currentVenueBuild.root);

    this.currentStageBuild = this.stageBuilder.build(concert);
    this.sceneManager.scene.add(this.currentStageBuild.root);

    this.standingEngine.setZones(concert.standingZones);

    this.hud.setAvailableSeats(this.currentVenueBuild.seats);

    const venueRadius = Math.max(
      venue.architecture.wallRadiusX,
      venue.architecture.wallRadiusZ,
    );
    this.cameraController.frameVenueOverview(
      venueRadius,
      venue.floorBounds.center[1],
    );

    const nextDefaultGenre = getVenueAcoustics(venue).defaultGenre;
    this.acousticsEngine.setGenre(nextDefaultGenre);

    this.store.setState({
      venueId: venue.id,
      presetId: concert.id,
      venue,
      concert,
      viewMode: 'overview',
      selectedSectionId: null,
      selectedSeatId: null,
      selectedStandingZoneId: null,
      selectedSeat: null,
      standingPlacement: null,
      analysis: null,
      acoustics: null,
      acousticGenre: nextDefaultGenre,
      compareMode: 'none',
      candidateA: null,
      candidateB: null,
      mobileToolsOpen: false,
    });
  }

  private switchVenue(venueId: string): void {
    const presets = getPresetsForVenue(venueId);
    const preset = presets[0];
    this.setBlueprintMode(false);
    this.store.setState({ customConcert: null });
    this.rebuildVenueAndConcert(venueId, preset);
    this.showToast(`${this.store.getState().venue.name} 로드 완료`);
  }

  private switchPreset(presetId: string): void {
    const s = this.store.getState();
    const preset = getPresetById(presetId, s.venueId);
    this.setBlueprintMode(false);
    this.store.setState({ customConcert: null });
    this.rebuildVenueAndConcert(s.venueId, preset);
    this.showToast(`${preset.concertName} 적용`);
  }

  private applyCustomConcert(customConcert: ConcertPreset): void {
    const s = this.store.getState();
    this.blueprintTool.close();
    this.store.setState({
      blueprintMode: false,
      customConcert,
    });
    this.rebuildVenueAndConcert(s.venueId, customConcert);

    if (customConcert.standingZones.length > 0) {
      const latestZone =
        customConcert.standingZones[customConcert.standingZones.length - 1];
      this.selectStandingZone(latestZone.id, true);
      this.showToast(`PNG 매핑 배치 적용됨 · ${latestZone.name} 시야 진입`);
    } else {
      this.showToast('PNG 매핑 무대 배치가 3D 공연장에 적용되었습니다.');
    }
  }

  private switchViewMode(target: 'overview' | 'plan-2d'): void {
    if (this.store.getState().blueprintMode) {
      this.blueprintTool.close();
    }
    const v = this.store.getState().venue;
    const radius = Math.max(
      v.architecture.wallRadiusX,
      v.architecture.wallRadiusZ,
    );

    if (target === 'plan-2d') {
      this.cameraController.enterPlan2D(radius, v.floorBounds.center[1]);
      this.store.setState({ viewMode: 'plan-2d', blueprintMode: false });
    } else {
      this.cameraController.transitionToOverview(
        radius,
        v.floorBounds.center[1],
      );
      this.store.setState({ viewMode: 'overview', blueprintMode: false });
    }
  }

  private setBlueprintMode(open: boolean): void {
    const s = this.store.getState();
    if (open) {
      const radius = Math.max(
        s.venue.architecture.wallRadiusX,
        s.venue.architecture.wallRadiusZ,
      );
      this.cameraController.enterPlan2D(radius, s.venue.floorBounds.center[1]);
      this.store.setState({ blueprintMode: true, viewMode: 'plan-2d' });
      this.blueprintTool.open(s.venue, s.concert);
    } else {
      this.blueprintTool.close();
      const radius = Math.max(
        s.venue.architecture.wallRadiusX,
        s.venue.architecture.wallRadiusZ,
      );
      this.cameraController.transitionToOverview(
        radius,
        s.venue.floorBounds.center[1],
      );
      this.store.setState({ blueprintMode: false, viewMode: 'overview' });
    }
  }

  private returnToOverview(): void {
    const s = this.store.getState();
    const radius = Math.max(
      s.venue.architecture.wallRadiusX,
      s.venue.architecture.wallRadiusZ,
    );
    this.cameraController.transitionToOverview(
      radius,
      s.venue.floorBounds.center[1],
    );
    this.store.setState({ viewMode: 'overview' });
  }

  private focusSection(sectionId: string): void {
    const info = this.currentVenueBuild?.sectionInfos.get(sectionId);
    if (!info) return;
    this.cameraController.transitionToSection(info.center, info.radius);
    this.store.setState({
      viewMode: 'section',
      selectedSectionId: sectionId,
    });
    this.showToast(`${info.tierId} ${info.sectionName} 확대 · 좌석을 클릭하세요`);
  }

  private jumpToSectionRowSeat(
    sectionId: string,
    row: number,
    seatNum: number,
  ): void {
    if (!this.currentVenueBuild) return;
    const sectionSeats = this.currentVenueBuild.seats.filter(
      (s) => s.sectionId === sectionId,
    );
    if (sectionSeats.length === 0) return;

    // Exact match or closest seat in that section
    let best = sectionSeats[0];
    let bestScore = Infinity;
    for (const s of sectionSeats) {
      const score = Math.abs(s.row - row) * 10 + Math.abs(s.seatNumber - seatNum);
      if (score < bestScore) {
        bestScore = score;
        best = s;
      }
    }
    this.selectSeatById(best.seatId, true);
  }

  /**
   * Parses natural Korean seat / standing queries such as:
   * - "8구역 12열 10번", "8 12 10", "33구역 1열 7번"
   * - "2층 B구역 8열 7번", "2층 B 8 7", "1F-B 5 10"
   * - "스탠딩 A 220", "A구역 220번", "스탠딩 B구역 15번"
   */
  private handleQuickJumpQuery(rawQuery: string): void {
    if (!this.currentVenueBuild) return;
    const q = rawQuery.trim().replace(/\s+/g, ' ');
    if (!q) return;

    const s = this.store.getState();
    const zones = s.concert.standingZones;
    const hasRowWord = /열|row/i.test(q);
    const hasStandingWord = /스탠딩|standing|스텐딩/i.test(q);

    // 1. Try standing zone match when "스탠딩" is specified or no "열" + matches standing zone code
    if (zones.length > 0 && (hasStandingWord || !hasRowWord)) {
      const standMatch = q.match(
        /(?:스탠딩|스텐딩|standing)?\s*([A-Za-z가-힣0-9]{1,3})\s*(?:구역)?\s*(?:(\d+)\s*번?)?$/i,
      );
      if (standMatch) {
        const codeToken = standMatch[1].toUpperCase();
        const matchedZone = zones.find(
          (z) =>
            z.code.toUpperCase() === codeToken ||
            z.name.toUpperCase().includes(codeToken),
        );
        if (matchedZone) {
          const entry = standMatch[2]
            ? Math.max(1, Math.min(matchedZone.capacity, Number(standMatch[2])))
            : 1;
          this.store.setState({ standingEntryNumber: entry });
          this.selectStandingZone(matchedZone.id, true);
          this.showToast(`${matchedZone.name} ${entry}번 시야로 이동했습니다.`);
          return;
        }
      }
    }

    // 2. Parse optional tier (e.g. 1층, 2층, 2F)
    let tierFilter: string | null = null;
    const tierMatch = q.match(/([1-4])\s*(?:층|F)/i);
    if (tierMatch) {
      tierFilter = `${tierMatch[1]}F`;
    }

    // Strip tier prefix so remaining tokens describe section, row, seat
    const rest = q.replace(/([1-4])\s*(?:층|F)/gi, '').trim();

    // Parse explicit row & seat numbers if labeled ("12열", "10번")
    const explicitRow = rest.match(/(\d+)\s*열/);
    const explicitSeat = rest.match(/(\d+)\s*번/);
    const explicitSec = rest.match(/([A-Za-z0-9-]+)\s*(?:구역|블록)/);

    let sectionToken: string | null = explicitSec ? explicitSec[1] : null;
    let rowNum: number | null = explicitRow ? Number(explicitRow[1]) : null;
    let seatNum: number | null = explicitSeat ? Number(explicitSeat[1]) : null;

    // Fallback positional parsing: e.g. "8 12 10" or "B 8 7" or "33 1"
    const bareTokens = rest
      .replace(/구역|블록|열|번/g, ' ')
      .trim()
      .split(/[\s,-]+/)
      .filter(Boolean);

    if (!sectionToken && bareTokens.length >= 1) {
      sectionToken = bareTokens[0];
    }
    if (rowNum === null && bareTokens.length >= 2 && /^\d+$/.test(bareTokens[1])) {
      rowNum = Number(bareTokens[1]);
    }
    if (seatNum === null && bareTokens.length >= 3 && /^\d+$/.test(bareTokens[2])) {
      seatNum = Number(bareTokens[2]);
    }

    if (!sectionToken) {
      this.showToast('예: "8구역 12열 10번" 또는 "스탠딩 A 220" 형식으로 입력하세요.');
      return;
    }

    const tokenUpper = sectionToken.toUpperCase();
    const candidates = Array.from(this.currentVenueBuild.sectionInfos.values()).filter(
      (info) => {
        if (tierFilter && info.tierId.toUpperCase() !== tierFilter) return false;
        const secIdUp = info.sectionId.toUpperCase();
        const secNameUp = info.sectionName.toUpperCase();
        const secDigits = secNameUp.replace(/[^0-9]/g, '');
        const secLetters = secNameUp
          .replace(/[1-4]층/g, '')
          .replace(/구역|블록/g, '')
          .trim();

        return (
          secIdUp === tokenUpper ||
          secIdUp === `S${tokenUpper}` ||
          secIdUp === `J${tokenUpper}` ||
          secIdUp === `${tierFilter ?? ''}-${tokenUpper}` ||
          secNameUp === `${tokenUpper}구역` ||
          secNameUp === `${tokenUpper}블록` ||
          secLetters === tokenUpper ||
          (secDigits.length > 0 && secDigits === tokenUpper)
        );
      },
    );

    if (candidates.length === 0) {
      this.showToast(
        `"${rawQuery}" 구역을 찾지 못했습니다. (예: ${this.store.getState().venue.tiers[0]?.sections[0]?.name ?? '8구역'} 5열 8번)`,
      );
      return;
    }

    const chosen = candidates[0];
    if (rowNum === null) {
      this.focusSection(chosen.sectionId);
      return;
    }

    const secSeats = this.currentVenueBuild.seats.filter(
      (seat) => seat.sectionId === chosen.sectionId,
    );
    const sameRowSeats = secSeats.filter((seat) => seat.row === rowNum);
    const defaultMidSeat =
      sameRowSeats.length > 0
        ? sameRowSeats[Math.floor(sameRowSeats.length / 2)].seatNumber
        : 8;
    const targetSeatNum = seatNum ?? defaultMidSeat;

    this.jumpToSectionRowSeat(chosen.sectionId, rowNum, targetSeatNum);
    const landed = this.store.getState().selectedSeat;
    if (landed) {
      this.showToast(
        `${landed.tierId} ${landed.sectionName} ${landed.row}열 ${landed.seatNumber}번 시야로 이동했습니다.`,
      );
    }
  }

  private selectSeatById(seatId: string, animate: boolean): void {
    if (!this.currentVenueBuild || !this.currentStageBuild) return;
    const seat = this.currentVenueBuild.seatById.get(seatId);
    if (!seat) return;

    this.standingEngine.clearCrowd();
    this.venueBuilder.setSeatHighlights(seat.seatId, null);

    const prevPosture = this.store.getState().posture;
    const nextPosture = prevPosture === 'standing' ? 'seated' : prevPosture;

    this.store.setState({
      selectedSectionId: seat.sectionId,
      selectedSeatId: seat.seatId,
      selectedStandingZoneId: null,
      selectedSeat: seat,
      standingPlacement: null,
      posture: nextPosture,
      viewMode: 'first-person',
    });

    this.recomputeActiveSightline(animate);
  }

  private selectStandingZone(zoneId: string, animate: boolean): void {
    const zone = this.standingEngine.getZoneById(zoneId);
    if (!zone || !this.currentStageBuild) return;

    this.occlusionAnalyzer.clearFrontSpectators();
    this.venueBuilder.setSeatHighlights(null, null);

    const s = this.store.getState();
    const clampedEntry = Math.max(
      1,
      Math.min(zone.capacity, s.standingEntryNumber),
    );

    this.store.setState({
      selectedStandingZoneId: zone.id,
      selectedSeatId: null,
      selectedSeat: null,
      standingEntryNumber: clampedEntry,
      posture: 'standing',
      viewMode: 'first-person',
      compareMode: 'none',
    });

    this.recomputeActiveSightline(animate);
  }

  private recomputeActiveSightline(animateCamera: boolean): void {
    if (!this.currentVenueBuild || !this.currentStageBuild) return;
    const s = this.store.getState();
    const physiology = {
      heightCm: s.heightCm,
      heelCm: s.heelCm,
      posture: s.posture,
      frontPersonMode: s.frontPersonMode,
      frontDevicesRaised: s.frontDevicesRaised,
    };

    if (s.selectedStandingZoneId) {
      const placement = this.standingEngine.renderStandingCrowd(
        s.selectedStandingZoneId,
        s.standingEntryNumber,
        s.standingDensity,
        s.frontPersonMode,
        s.frontDevicesRaised,
        s.concert.mainStage.performerPoint,
      );
      if (!placement) return;

      const analysis = this.occlusionAnalyzer.analyze({
        baseX: placement.x,
        baseY: 0,
        baseZ: placement.z,
        physiology: { ...physiology, posture: 'standing' },
        performers: this.currentStageBuild.performers,
        mainPerformer: this.currentStageBuild.mainPerformer,
        railingOccluders: this.currentVenueBuild.railingOccluders,
        overhangOccluders: this.currentVenueBuild.overhangOccluders,
        fohOccluders: this.currentStageBuild.fohOccluders,
        crowdOccluders: this.standingEngine.crowdOccluders,
        isStanding: true,
      });

      const acoustics = evaluateAcoustics({
        venue: s.venue,
        distanceM: analysis.effectiveDistanceM,
        horizontalAngleDeg: analysis.horizontalAngleDeg,
        overhangBlockedPercent: analysis.occlusionOverhangPercent,
      });
      this.acousticsEngine.updateSeatAcoustics(acoustics);

      this.store.setState({
        standingPlacement: placement,
        analysis,
        acoustics,
      });

      if (s.viewMode === 'first-person') {
        const lookTarget = this.currentStageBuild.mainPerformer.centerPosition;
        if (animateCamera) {
          this.cameraController.enterFirstPerson(
            analysis.eyeWorldPosition,
            lookTarget,
            true,
          );
        } else {
          this.cameraController.enterFirstPerson(
            analysis.eyeWorldPosition,
            lookTarget,
            false,
          );
        }
      }
      return;
    }

    if (s.selectedSeat) {
      const seat = s.selectedSeat;
      const effectivePosture =
        s.posture === 'standing' ? 'seat-standing' : s.posture;

      this.occlusionAnalyzer.buildFrontSpectatorsForSeat(
        seat,
        this.currentVenueBuild.seats,
        { ...physiology, posture: effectivePosture },
      );

      const analysis = this.occlusionAnalyzer.analyze({
        baseX: seat.x,
        baseY: seat.y,
        baseZ: seat.z,
        physiology: { ...physiology, posture: effectivePosture },
        performers: this.currentStageBuild.performers,
        mainPerformer: this.currentStageBuild.mainPerformer,
        railingOccluders: this.currentVenueBuild.railingOccluders,
        overhangOccluders: this.currentVenueBuild.overhangOccluders,
        fohOccluders: this.currentStageBuild.fohOccluders,
        crowdOccluders: [],
        isStanding: false,
      });

      const isBehindStage =
        seat.z < s.concert.mainStage.performerPoint[1] - 2.0;
      const acoustics = evaluateAcoustics({
        venue: s.venue,
        distanceM: analysis.effectiveDistanceM,
        horizontalAngleDeg: analysis.horizontalAngleDeg,
        overhangBlockedPercent: analysis.occlusionOverhangPercent,
        isBehindStage,
      });
      this.acousticsEngine.updateSeatAcoustics(acoustics);

      this.store.setState({ analysis, acoustics });

      if (s.viewMode === 'first-person') {
        const lookTarget = this.currentStageBuild.mainPerformer.centerPosition;
        if (animateCamera) {
          this.cameraController.enterFirstPerson(
            analysis.eyeWorldPosition,
            lookTarget,
            true,
          );
        } else {
          this.cameraController.updateFirstPersonEyeHeight(
            analysis.eyeWorldPosition,
          );
        }
      }
    }
  }

  private togglePriceComparison(): void {
    if (!this.currentVenueBuild || !this.currentStageBuild) return;
    const seats = this.currentVenueBuild.seats;
    if (seats.length === 0) return;

    const mainPos = this.currentStageBuild.mainPerformer.basePosition;

    const performers = this.currentStageBuild.performers;

    const seatBestDist = (s: ComputedSeat): number => {
      let best = Infinity;
      for (const p of performers) {
        const d = Math.hypot(s.x - p.basePosition.x, s.z - p.basePosition.z);
        if (d < best) best = d;
      }
      return best;
    };

    const pickRepresentative = (pickHighest: boolean): ComputedSeat => {
      const sorted = [...seats].sort((a, b) => {
        const tierDiff =
          GRADE_META[b.grade].priceTierOrder -
          GRADE_META[a.grade].priceTierOrder;
        if (tierDiff !== 0) return pickHighest ? tierDiff : -tierDiff;
        const da = seatBestDist(a);
        const db = seatBestDist(b);
        const angleA = Math.abs(Math.atan2(a.x, Math.max(1, a.z - mainPos.z)));
        const angleB = Math.abs(Math.atan2(b.x, Math.max(1, b.z - mainPos.z)));
        return pickHighest
          ? da + angleA * 14 - (db + angleB * 14)
          : db - da;
      });
      return sorted[Math.min(Math.floor(sorted.length * 0.02), sorted.length - 1)];
    };

    const s = this.store.getState();
    const nextMode = s.compareMode === 'highest' ? 'lowest' : 'highest';
    const targetSeat = pickRepresentative(nextMode === 'highest');

    this.store.setState({ compareMode: nextMode });
    this.selectSeatById(targetSeat.seatId, true);
    this.showToast(
      nextMode === 'highest'
        ? `최고가 대표좌석 (${GRADE_META[targetSeat.grade].label} · ${targetSeat.sectionName} ${targetSeat.row}열)`
        : `최저가 대표좌석 (${GRADE_META[targetSeat.grade].label} · ${targetSeat.sectionName} ${targetSeat.row}열)`,
    );
  }

  // -------------------------------------------------------------------
  // Transport sub-modes (KTX·SRT / 고속버스 / 비행기)
  // -------------------------------------------------------------------

  private setVenueSceneVisible(visible: boolean): void {
    if (this.currentVenueBuild) this.currentVenueBuild.root.visible = visible;
    if (this.currentStageBuild) this.currentStageBuild.root.visible = visible;
    this.standingEngine.root.visible = visible;
    this.occlusionAnalyzer.frontSeatGroup.visible = visible;
  }

  private disposeTransportScene(): void {
    if (this.currentTransportBuild) {
      this.sceneManager.scene.remove(this.currentTransportBuild.root);
      this.currentTransportBuild.dispose();
      this.currentTransportBuild = null;
    }
  }

  private buildTransportScene(configId: string): TransportBuildResult | null {
    this.disposeTransportScene();
    const layout = getTransportLayout(configId);
    if (!layout) return null;
    const build = this.transportBuilder.build(layout);
    this.sceneManager.scene.add(build.root);
    this.currentTransportBuild = build;
    return build;
  }

  private applyTransportSceneState(): void {
    this.setVenueSceneVisible(false);
    this.sceneManager.setVenueLightsEnabled(false);
    this.sceneManager.scene.background = new THREE.Color('#a9c9e8');
    this.sceneManager.scene.fog = new THREE.FogExp2('#c3d8ea', 0.0012);
  }

  private restoreVenueSceneState(): void {
    this.setVenueSceneVisible(true);
    this.sceneManager.setVenueLightsEnabled(true);
    this.sceneManager.scene.background = this.venueBackground;
    this.sceneManager.scene.fog = this.venueFog;
  }

  private transportOverviewParams(layout: TransportBuildResult['layout']): {
    target: THREE.Vector3;
    distance: number;
    yaw: number;
    pitch: number;
  } {
    const aspect = Math.max(
      0.42,
      window.innerWidth / Math.max(1, window.innerHeight),
    );
    const tanHalfFov = Math.tan(THREE.MathUtils.degToRad(25));
    const yaw = 0.42;
    const pitch = 1.02;
    // Ground-plane extents projected onto the tilted camera view
    const projectedV =
      layout.lengthM * Math.cos(yaw) * Math.sin(pitch) +
      layout.halfWidthM * Math.sin(yaw) * Math.sin(pitch) +
      2.4;
    const projectedH =
      layout.lengthM * Math.sin(yaw) +
      layout.halfWidthM * 2 * Math.cos(yaw) +
      1.8;
    const distV = projectedV / (2 * tanHalfFov * 0.82);
    const distH = projectedH / (2 * tanHalfFov * aspect * 0.82);
    const distance = Math.max(distV, distH, 10);
    return {
      target: new THREE.Vector3(0, 0.75, 0),
      distance,
      yaw,
      pitch,
    };
  }

  private frameTransportOverview(animate: boolean): void {
    const build = this.currentTransportBuild;
    if (!build) return;
    build.setRoofVisible(false);
    const p = this.transportOverviewParams(build.layout);
    if (animate) {
      this.cameraController.transitionToCustomOverview(
        p.target,
        p.distance,
        p.yaw,
        p.pitch,
      );
    } else {
      this.cameraController.frameCustomOverview(
        p.target,
        p.distance,
        p.yaw,
        p.pitch,
      );
    }
  }

  private enterTransportMode(
    mode: VehicleMode,
    configId: string | null,
    seatCode: string | null,
  ): void {
    const requested = getTransportConfig(configId);
    const config =
      requested && requested.mode === mode
        ? requested
        : getTransportConfig(DEFAULT_TRANSPORT_CONFIG[mode]);
    if (!config) return;
    this.blueprintTool.close();
    this.standingEngine.clearCrowd();
    this.occlusionAnalyzer.clearFrontSpectators();
    this.cameraController.setFirstPersonPitchLimits(1.25, 0.82);
    const build = this.buildTransportScene(config.id);
    if (!build) return;
    this.applyTransportSceneState();
    this.lastTransportConfigByMode[mode] = config.id;
    this.store.setState({
      transportMode: mode,
      transportConfigId: config.id,
      transportConfig: config,
      transportSeatCode: null,
      transportSeat: null,
      blueprintMode: false,
      recordMode: false,
      mobileToolsOpen: false,
      viewMode: 'overview',
      selectedSectionId: null,
      selectedSeatId: null,
      selectedSeat: null,
      selectedStandingZoneId: null,
      standingPlacement: null,
      analysis: null,
      acoustics: null,
      compareMode: 'none',
    });
    this.frameTransportOverview(false);
    if (seatCode) {
      this.selectTransportSeat(seatCode, false);
    }
  }

  private setTransportMode(mode: TransportMode): void {
    const current = this.store.getState().transportMode;
    if (mode === current) return;
    if (mode === 'concert') {
      this.disposeTransportScene();
      this.restoreVenueSceneState();
      this.cameraController.setFirstPersonPitchLimits(0.72, 0.72);
      this.store.setState({
        transportMode: 'concert',
        transportConfigId: null,
        transportConfig: null,
        transportSeatCode: null,
        transportSeat: null,
        viewMode: 'overview',
        mobileToolsOpen: false,
        recordMode: false,
        selectedSeatId: null,
        selectedSeat: null,
        selectedStandingZoneId: null,
        standingPlacement: null,
        analysis: null,
        acoustics: null,
      });
      this.venueBuilder.setSeatHighlights(null, null);
      this.returnToOverview();
      this.showToast('공연장 모드로 돌아왔습니다.');
      return;
    }
    const previousConfig = this.lastTransportConfigByMode[mode];
    this.enterTransportMode(
      mode,
      previousConfig ?? DEFAULT_TRANSPORT_CONFIG[mode],
      null,
    );
    this.showToast(
      mode === 'rail'
        ? 'KTX·SRT 모드 — 차량과 좌석을 선택하세요.'
        : mode === 'bus'
          ? '고속버스 모드 — 차량과 좌석을 선택하세요.'
          : '비행기 모드 — 기종과 좌석을 선택하세요.',
    );
  }

  private switchTransportConfig(configId: string): void {
    const config = getTransportConfig(configId);
    if (!config || this.store.getState().transportMode === 'concert') return;
    const build = this.buildTransportScene(config.id);
    if (!build) return;
    this.applyTransportSceneState();
    this.lastTransportConfigByMode[config.mode] = config.id;
    this.store.setState({
      transportConfigId: config.id,
      transportConfig: config,
      transportSeatCode: null,
      transportSeat: null,
      viewMode: 'overview',
      mobileToolsOpen: false,
    });
    this.frameTransportOverview(false);
    this.showToast(`${config.name} 로드 완료`);
  }

  private transportEyeHeightM(heightCm: number): number {
    // Seated eye height above the cabin floor (≈1.22 m at 165 cm, sitting height + seat cushion)
    return Math.max(1.10, Math.min(1.36, 1.22 + (heightCm - 165) * 0.0035));
  }

  private transportBaseEye(seat: { x: number; z: number; facing: 1 | -1 }, heightCm: number): THREE.Vector3 {
    // Seated eye sits nearly above the seat centre (≈3 cm forward)
    return new THREE.Vector3(seat.x, this.transportEyeHeightM(heightCm), seat.z + (seat.facing === -1 ? -0.03 : 0.03));
  }

  private selectTransportSeat(code: string, animate: boolean): void {
    const build = this.currentTransportBuild;
    if (!build) return;
    const seat = build.layout.seatByCode.get(code);
    if (!seat) return;
    const s = this.store.getState();
    const prevMode = s.viewMode;
    const eye = this.transportBaseEye(seat, s.heightCm);
    const eyeY = eye.y;
    const forwardYaw = seat.facing === -1 ? 0 : Math.PI;
    const look = new THREE.Vector3(
      eye.x - Math.sin(forwardYaw) * 3,
      eyeY + 0.02,
      eye.z - Math.cos(forwardYaw) * 3,
    );
    this.cameraController.setFirstPersonPitchLimits(1.25, 0.82);
    build.setRoofVisible(true);
    build.setSelectedSeat(code);
    build.setHoverSeat(null);
    if (!animate || prevMode === 'first-person') {
      this.cameraController.setFpFov(54);
    }
    this.cameraController.enterFirstPerson(
      eye,
      look,
      animate && prevMode !== 'first-person',
    );
    this.store.setState({
      transportSeatCode: seat.code,
      transportSeat: seat,
      viewMode: 'first-person',
      mobileToolsOpen: false,
    });
    if (animate && prevMode !== 'first-person') {
      const label =
        build.layout.config.mode === 'bus'
          ? `${seat.code}번 좌석`
          : `${seat.row}열 ${seat.colKey}석`;
      this.showToast(`${label} 시야로 이동합니다.`);
    }
  }

  private returnToTransportOverview(): void {
    const build = this.currentTransportBuild;
    if (!build || this.store.getState().transportMode === 'concert') return;
    build.setSelectedSeat(null);
    build.setHoverSeat(null);
    this.frameTransportOverview(true);
    this.store.setState({
      viewMode: 'overview',
      transportSeatCode: null,
      transportSeat: null,
    });
    this.sceneManager.canvas.style.cursor = 'grab';
  }

  private handleTransportGaze(preset: GazePreset): void {
    const s = this.store.getState();
    const seat = s.transportSeat;
    if (!seat || s.viewMode !== 'first-person') return;
    const forwardYaw = seat.facing === -1 ? 0 : Math.PI;
    const baseEye = this.transportBaseEye(seat, s.heightCm);
    if (preset === 'forward' || preset === 'reset') {
      this.cameraController.moveFirstPersonEye(baseEye);
      this.cameraController.setFirstPersonGaze(forwardYaw, 0);
      this.showToast(
        preset === 'reset'
          ? '시선을 정면으로 맞췄습니다.'
          : seat.facing === -1
            ? '진행 방향 정면을 바라봅니다.'
            : '역방향 좌석 — 좌석 정면(뒤쪽)을 바라봅니다.',
      );
    } else if (preset === 'window') {
      const left = seat.x <= 0.011;
      // Aim slightly forward of perpendicular so the window frame / pillar stays in view
      const offset = 0.32;
      const yaw = left ? Math.PI / 2 - offset : -(Math.PI / 2 - offset);
      this.cameraController.moveFirstPersonEye(baseEye);
      this.cameraController.setFirstPersonGaze(yaw, 0.0);
      this.showToast(
        seat.windowSided ? '창밖을 바라봅니다.' : '가까운 창문 쪽을 바라봅니다.',
      );
    } else {
      // Lean forward over the knees and look down into the legroom space
      const lean = new THREE.Vector3(
        seat.x,
        baseEye.y - 0.08,
        baseEye.z + (seat.facing === -1 ? -0.3 : 0.3),
      );
      this.cameraController.moveFirstPersonEye(lean);
      this.cameraController.setFirstPersonGaze(forwardYaw, -1.05);
      this.showToast('내 발밑 레그룸 공간을 내려다봅니다.');
    }
  }

  private handleTransportQuickJump(raw: string): void {
    const build = this.currentTransportBuild;
    if (!build) return;
    const layout = build.layout;
    const mode = layout.config.mode;
    const compact = raw.replace(/[^0-9A-Za-z]/g, '').toUpperCase();
    let code: string | null = null;
    if (mode === 'bus') {
      if (/^\d+$/.test(compact)) code = String(Number(compact));
    } else {
      const m = compact.match(/^(\d+)([A-Z])$/);
      if (m) code = `${Number(m[1])}${m[2]}`;
    }
    if (code && layout.seatByCode.has(code)) {
      this.selectTransportSeat(code, true);
      return;
    }
    this.showToast(
      mode === 'bus'
        ? '예: "12" (좌석 번호) 형식으로 입력하세요.'
        : '예: "12A" 형식으로 입력하세요.',
    );
  }

  private handleTransportViewportHover(ndcX: number, ndcY: number): void {
    const build = this.currentTransportBuild;
    if (!build) return;
    const s = this.store.getState();
    if (s.viewMode === 'first-person') {
      build.setHoverSeat(null);
      return;
    }
    this.pickRaycaster.setFromCamera(
      new THREE.Vector2(ndcX, ndcY),
      this.cameraController.getActiveCamera(),
    );
    const hits = this.pickRaycaster.intersectObject(build.seatPickMesh, false);
    if (hits.length > 0 && hits[0].instanceId !== undefined) {
      const seat = build.layout.seats[hits[0].instanceId];
      build.setHoverSeat(seat?.code ?? null);
      this.sceneManager.canvas.style.cursor = 'pointer';
      return;
    }
    build.setHoverSeat(null);
    this.sceneManager.canvas.style.cursor = 'grab';
  }

  private handleTransportViewportClick(ndcX: number, ndcY: number): void {
    const build = this.currentTransportBuild;
    if (!build) return;
    if (this.store.getState().viewMode === 'first-person') return;
    this.pickRaycaster.setFromCamera(
      new THREE.Vector2(ndcX, ndcY),
      this.cameraController.getActiveCamera(),
    );
    const hits = this.pickRaycaster.intersectObject(build.seatPickMesh, false);
    if (hits.length > 0 && hits[0].instanceId !== undefined) {
      const seat = build.layout.seats[hits[0].instanceId];
      if (seat) this.selectTransportSeat(seat.code, true);
    }
  }

  private handleViewportHover(ndcX: number, ndcY: number): void {
    if (this.store.getState().transportMode !== 'concert') {
      this.handleTransportViewportHover(ndcX, ndcY);
      return;
    }
    const s = this.store.getState();
    if (s.blueprintMode || s.viewMode === 'first-person' || !this.currentVenueBuild) {
      return;
    }
    this.pickRaycaster.setFromCamera(
      new THREE.Vector2(ndcX, ndcY),
      this.cameraController.getActiveCamera(),
    );

    const seatHits = this.pickRaycaster.intersectObject(
      this.currentVenueBuild.seatInstancedMesh,
      false,
    );
    if (seatHits.length > 0 && seatHits[0].instanceId !== undefined) {
      const seat = this.currentVenueBuild.seats[seatHits[0].instanceId];
      if (seat) {
        this.venueBuilder.setSeatHighlights(s.selectedSeatId, seat.seatId);
        this.sceneManager.canvas.style.cursor = 'pointer';
        return;
      }
    }

    const standingHits = this.pickRaycaster.intersectObjects(
      this.standingEngine.zoneMeshes,
      false,
    );
    if (standingHits.length > 0) {
      this.sceneManager.canvas.style.cursor = 'pointer';
      return;
    }

    this.venueBuilder.setSeatHighlights(s.selectedSeatId, null);
    this.sceneManager.canvas.style.cursor = 'grab';
  }

  private handleViewportClick(ndcX: number, ndcY: number): void {
    if (this.store.getState().transportMode !== 'concert') {
      this.handleTransportViewportClick(ndcX, ndcY);
      return;
    }
    const s = this.store.getState();
    if (s.blueprintMode || !this.currentVenueBuild) return;
    if (s.viewMode === 'first-person') return;

    this.pickRaycaster.setFromCamera(
      new THREE.Vector2(ndcX, ndcY),
      this.cameraController.getActiveCamera(),
    );

    // 1. Check standing floor zones first
    const standHits = this.pickRaycaster.intersectObjects(
      this.standingEngine.zoneMeshes,
      false,
    );
    if (standHits.length > 0) {
      const zoneId = standHits[0].object.userData.standingZoneId as
        | string
        | undefined;
      if (zoneId) {
        this.selectStandingZone(zoneId, true);
        return;
      }
    }

    // 2. Check photo markers (direct jump to verified seat)
    if (this.currentVenueBuild.photoMarkersMesh) {
      const photoHits = this.pickRaycaster.intersectObject(
        this.currentVenueBuild.photoMarkersMesh,
        false,
      );
      if (photoHits.length > 0 && photoHits[0].instanceId !== undefined) {
        const ids = this.currentVenueBuild.photoMarkersMesh.userData
          .seatIds as string[];
        const targetId = ids[photoHits[0].instanceId];
        if (targetId) {
          this.selectSeatById(targetId, true);
          return;
        }
      }
    }

    // 3. In overview mode: clicking a section zooms smoothly to section view
    if (s.viewMode === 'overview') {
      const seatHits = this.pickRaycaster.intersectObject(
        this.currentVenueBuild.seatInstancedMesh,
        false,
      );
      if (seatHits.length > 0 && seatHits[0].instanceId !== undefined) {
        const seat = this.currentVenueBuild.seats[seatHits[0].instanceId];
        if (seat) {
          this.focusSection(seat.sectionId);
          return;
        }
      }

      const secHits = this.pickRaycaster.intersectObjects(
        this.currentVenueBuild.sectionHitMeshes,
        false,
      );
      if (secHits.length > 0) {
        const secId = secHits[0].object.userData.sectionId as string | undefined;
        if (secId) {
          this.focusSection(secId);
          return;
        }
      }
      return;
    }

    // 4. In section view or 2D plan view: clicking an exact seat enters 1st-person sightline!
    const seatHits = this.pickRaycaster.intersectObject(
      this.currentVenueBuild.seatInstancedMesh,
      false,
    );
    if (seatHits.length > 0 && seatHits[0].instanceId !== undefined) {
      const seat = this.currentVenueBuild.seats[seatHits[0].instanceId];
      if (seat) {
        this.selectSeatById(seat.seatId, true);
      }
    }
  }

  private resize2DOverlay(w: number, h: number): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.overlay2DCanvas.width = Math.round(w * dpr);
    this.overlay2DCanvas.height = Math.round(h * dpr);
    this.overlay2DCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.redraw2DOverlay();
  }

  private redraw2DOverlay(): void {
    const s = this.store.getState();
    const show2D = s.viewMode === 'plan-2d' && !s.blueprintMode;
    this.overlay2DCanvas.classList.toggle('hidden', !show2D);
    if (!show2D || !this.currentVenueBuild || !this.currentStageBuild) return;

    const w = this.overlay2DCanvas.clientWidth;
    const h = this.overlay2DCanvas.clientHeight;
    const ctx = this.overlay2DCtx;
    ctx.clearRect(0, 0, w, h);

    // 1. Meter Grid (every 10m major, 5m minor)
    const [wxMin, wzMin] = this.cameraController.unprojectScreenToWorld(0, 0);
    const [wxMax, wzMax] = this.cameraController.unprojectScreenToWorld(w, h);
    const xStart = Math.floor(Math.min(wxMin, wxMax) / 5) * 5;
    const xEnd = Math.ceil(Math.max(wxMin, wxMax) / 5) * 5;
    const zStart = Math.floor(Math.min(wzMin, wzMax) / 5) * 5;
    const zEnd = Math.ceil(Math.max(wzMin, wzMax) / 5) * 5;

    ctx.save();
    for (let x = xStart; x <= xEnd; x += 5) {
      const p = this.cameraController.projectWorldToScreen(x, 0);
      const isMajor = x % 10 === 0;
      ctx.strokeStyle = isMajor
        ? 'rgba(255, 255, 255, 0.12)'
        : 'rgba(255, 255, 255, 0.045)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(p.x, 0);
      ctx.lineTo(p.x, h);
      ctx.stroke();

      if (isMajor && p.x > 30 && p.x < w - 30) {
        ctx.fillStyle = 'rgba(162, 173, 190, 0.65)';
        ctx.font = '500 10px Pretendard, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(`${x}m`, p.x, h - 42);
      }
    }

    for (let z = zStart; z <= zEnd; z += 5) {
      const p = this.cameraController.projectWorldToScreen(0, z);
      const isMajor = z % 10 === 0;
      ctx.strokeStyle = isMajor
        ? 'rgba(255, 255, 255, 0.12)'
        : 'rgba(255, 255, 255, 0.045)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, p.y);
      ctx.lineTo(w, p.y);
      ctx.stroke();

      if (isMajor && p.y > 70 && p.y < h - 55) {
        ctx.fillStyle = 'rgba(162, 173, 190, 0.65)';
        ctx.font = '500 10px Pretendard, sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(`${z}m`, 10, p.y - 3);
      }
    }

    // 2. Section labels
    ctx.font = '700 10.5px Pretendard, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const info of this.currentVenueBuild.sectionInfos.values()) {
      const scr = this.cameraController.projectWorldToScreen(
        info.center.x,
        info.center.z,
      );
      if (scr.x < 0 || scr.x > w || scr.y < 0 || scr.y > h) continue;
      ctx.fillStyle = 'rgba(11, 13, 18, 0.72)';
      ctx.fillRect(scr.x - 20, scr.y - 8, 40, 16);
      ctx.fillStyle = '#E6ECF5';
      ctx.fillText(info.sectionName, scr.x, scr.y);
    }

    // 3. Standing zone labels
    for (const z of s.concert.standingZones) {
      const [cx, cz] = computePolygonCentroid(z.polygon);
      const scr = this.cameraController.projectWorldToScreen(cx, cz);
      ctx.fillStyle = 'rgba(11, 13, 18, 0.8)';
      ctx.fillRect(scr.x - 32, scr.y - 10, 64, 20);
      ctx.strokeStyle = GRADE_META[z.grade].colorHex;
      ctx.strokeRect(scr.x - 32, scr.y - 10, 64, 20);
      ctx.fillStyle = '#F4F6FA';
      ctx.fillText(`스탠딩 ${z.code}`, scr.x, scr.y);
    }

    // 4. Distance dimension line from selected seat/standing to stage center
    const origin: [number, number] | null = s.standingPlacement
      ? [s.standingPlacement.x, s.standingPlacement.z]
      : s.selectedSeat
        ? [s.selectedSeat.x, s.selectedSeat.z]
        : null;

    if (origin) {
      const [mx, mz] = s.concert.mainStage.performerPoint;
      const pA = this.cameraController.projectWorldToScreen(origin[0], origin[1]);
      const pB = this.cameraController.projectWorldToScreen(mx, mz);
      const distM = Math.hypot(origin[0] - mx, origin[1] - mz);

      ctx.strokeStyle = '#E5A93B';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(pA.x, pA.y);
      ctx.lineTo(pB.x, pB.y);
      ctx.stroke();
      ctx.setLineDash([]);

      // Endpoints
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(pA.x, pA.y, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#E5A93B';
      ctx.beginPath();
      ctx.arc(pB.x, pB.y, 5, 0, Math.PI * 2);
      ctx.fill();

      // Dimension badge at midpoint
      const midX = (pA.x + pB.x) / 2;
      const midY = (pA.y + pB.y) / 2;
      const label = `본무대 직선 ${distM.toFixed(1)}m`;
      const tw = ctx.measureText(label).width + 14;
      ctx.fillStyle = '#0B0D12';
      ctx.fillRect(midX - tw / 2, midY - 11, tw, 22);
      ctx.strokeStyle = '#E5A93B';
      ctx.lineWidth = 1;
      ctx.strokeRect(midX - tw / 2, midY - 11, tw, 22);
      ctx.fillStyle = '#F5F7FA';
      ctx.fillText(label, midX, midY);
    }

    ctx.restore();
  }

  private saveCandidateSlot(slot: 'A' | 'B'): void {
    const s = this.store.getState();
    if (!s.analysis) return;

    const snap: CandidateSnapshot | null = s.standingPlacement
      ? {
          venueId: s.venueId,
          label: `${s.standingPlacement.zone.code}구역 ${s.standingPlacement.entryNumber}번`,
          grade: s.standingPlacement.zone.grade,
          seatId: null,
          standingZoneId: s.standingPlacement.zone.id,
          standingEntryNumber: s.standingPlacement.entryNumber,
          rank: s.analysis.rank,
          mainDistM: s.analysis.mainStageDistanceM,
          effectiveDistM: s.analysis.effectiveDistanceM,
          occlusionPercent: s.analysis.occlusionTotalPercent,
          angleDeg: Math.abs(s.analysis.horizontalAngleDeg),
        }
      : s.selectedSeat
        ? {
            venueId: s.venueId,
            label: `${s.selectedSeat.sectionName} ${s.selectedSeat.row}열 ${s.selectedSeat.seatNumber}번`,
            grade: s.selectedSeat.grade,
            seatId: s.selectedSeat.seatId,
            standingZoneId: null,
            standingEntryNumber: null,
            rank: s.analysis.rank,
            mainDistM: s.analysis.mainStageDistanceM,
            effectiveDistM: s.analysis.effectiveDistanceM,
            occlusionPercent: s.analysis.occlusionTotalPercent,
            angleDeg: Math.abs(s.analysis.horizontalAngleDeg),
          }
        : null;

    if (!snap) return;
    if (slot === 'A') {
      this.store.setState({ candidateA: snap });
    } else {
      this.store.setState({ candidateB: snap });
    }
    this.showToast(`후보 ${slot}에 "${snap.label}" 저장됨`);
  }

  private jumpToCandidateSlot(slot: 'A' | 'B'): void {
    const s = this.store.getState();
    const target = slot === 'A' ? s.candidateA : s.candidateB;
    if (!target) return;
    if (target.standingZoneId) {
      this.store.setState({
        standingEntryNumber: target.standingEntryNumber ?? 1,
      });
      this.selectStandingZone(target.standingZoneId, true);
    } else if (target.seatId) {
      this.selectSeatById(target.seatId, true);
    }
    this.showToast(`후보 ${slot} (${target.label}) 시야로 전환했습니다.`);
  }

  private capturePng(): void {
    const s = this.store.getState();
    if (s.transportMode !== 'concert' && this.currentTransportBuild) {
      this.captureTransportPng(s);
      return;
    }
    const locationLabel = s.standingPlacement
      ? `${s.standingPlacement.zone.name} ${s.standingPlacement.entryNumber}번`
      : s.selectedSeat
        ? `${s.selectedSeat.tierId} ${s.selectedSeat.sectionName} ${s.selectedSeat.row}열 ${s.selectedSeat.seatNumber}번`
        : `${s.venue.shortName} 전체 조감`;

    const eyeCm = (
      computeEyeOffsetMeters(s.heightCm, s.heelCm, s.posture) * 100
    ).toFixed(1);

    const dataUrl = this.sceneManager.captureCompositePng({
      venueName: s.venue.shortName,
      concertName: s.concert.concertName,
      locationLabel,
      rank: s.analysis?.rank ?? '-',
      verdict: s.analysis?.verdict ?? '공연장 전체 조감 시야',
      distanceLabel: s.analysis
        ? `본무대 ${s.analysis.mainStageDistanceM.toFixed(1)}m · 각도 ${Math.abs(s.analysis.horizontalAngleDeg).toFixed(0)}°`
        : `플로어 ${s.venue.floorBounds.width}x${s.venue.floorBounds.depth}m`,
      occlusionLabel: s.analysis
        ? `가림률 ${s.analysis.occlusionTotalPercent}% (${s.analysis.bodyVisibilityLabel})`
        : '구역 선택 전',
      userSpecLabel: `키 ${s.heightCm}cm + 굽 ${s.heelCm}cm (눈높이 ${eyeCm}cm)`,
    });

    const isCoarsePointer =
      window.matchMedia && window.matchMedia('(pointer: coarse)').matches;

    if (isCoarsePointer) {
      // Mobile / in-app browser safe: show preview modal with Web Share + long-press save
      this.store.setState({
        capturePreviewUrl: dataUrl,
        mobileToolsOpen: false,
      });
      return;
    }

    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `seatview-${s.venueId}-${Date.now()}.png`;
    a.click();
    this.showToast('시야 스펙 합성 PNG 이미지를 저장했습니다.');
  }

  private captureTransportPng(s: AppState): void {
    const build = this.currentTransportBuild;
    if (!build) return;
    const cfg = build.layout.config;
    const seat = s.transportSeat;
    const eyeCm = (this.transportEyeHeightM(s.heightCm) * 100).toFixed(0);
    const locationLabel = seat
      ? cfg.mode === 'bus'
        ? `${seat.code}번 좌석 (${seat.sideLabel})`
        : `${seat.row}열 ${seat.colKey}석 (${seat.sideLabel})`
      : `${cfg.name} 전체 조감`;
    const distanceLabel = seat
      ? `피치 ${seat.pitchMm}mm · 폭 ${seat.widthMm}mm${cfg.mode === 'rail' ? ` · ${seat.directionLabel}` : ''}`
      : `대표 배열 ${build.layout.seats.length}석 · 피치 ${cfg.pitchMm}mm`;
    const occlusionLabel = seat
      ? `${seat.windowLabel}${seat.wingNote ? ` · ${seat.wingNote}` : ''}`
      : cfg.configNote;
    const dataUrl = this.sceneManager.captureCompositePng({
      venueName: cfg.shortName,
      concertName: `${cfg.classLabel} · ${build.layout.seats.length}석`,
      locationLabel,
      rank: seat ? (cfg.mode === 'bus' ? 'BUS' : seat.colKey) : '3D',
      verdict: seat ? seat.summary : '교통수단 3D 좌석 시야',
      distanceLabel,
      occlusionLabel,
      userSpecLabel: `키 ${s.heightCm}cm 기준 눈높이 ${eyeCm}cm`,
    });

    const isCoarsePointer =
      window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    if (isCoarsePointer) {
      this.store.setState({
        capturePreviewUrl: dataUrl,
        mobileToolsOpen: false,
      });
      return;
    }
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `seatview-${cfg.id}-${Date.now()}.png`;
    a.click();
    this.showToast('시야 스펙 합성 PNG 이미지를 저장했습니다.');
  }

  private async shareCapturedPng(): Promise<void> {
    const url = this.store.getState().capturePreviewUrl;
    if (!url || typeof navigator.share !== 'function') return;
    try {
      const res = await fetch(url);
      const blob = await res.blob();
      const file = new File([blob], `seatview-${this.store.getState().venueId}.png`, {
        type: 'image/png',
      });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: 'SEATVIEW 3D 예상 시야',
        });
      } else {
        await navigator.share({
          title: 'SEATVIEW 3D 예상 시야',
          url: window.location.href,
        });
      }
    } catch {
      this.showToast('이미지를 길게 눌러 사진첩에 저장하세요.');
    }
  }

  private copyShareUrl(): void {
    const url = window.location.href;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard
        .writeText(url)
        .then(() => this.showToast('현재 좌석·키 설정 링크가 복사되었습니다.'))
        .catch(() => this.showToast('주소창 URL을 복사해 공유하세요.'));
    } else {
      this.showToast('주소창 URL을 복사해 공유하세요.');
    }
  }

  private showToast(message: string): void {
    this.store.setState({ statusToast: message });
    if (this.toastTimer !== null) window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      this.store.setState({ statusToast: null });
      this.toastTimer = null;
    }, 2800);
  }
}

new SeatViewApp();
