import { GRADE_META, RANK_COLOR } from '../data/sightlineRules';
import { getAllVenues, getPresetsForVenue } from '../data/registry';
import { computeEyeOffsetMeters, type ViewingPosture } from '../engine/OcclusionAnalyzer';
import type { FrontPersonMode } from '../engine/StandingEngine';
import type { AppState, SheetTab } from '../state/store';
import type { AcousticGenre, ComputedSeat } from '../types/venue';
import type { TransportMode } from '../transport/types';
import { getTransportConfigsForMode, getTransportLayout } from '../transport/data';
import {
  TransportHudController,
  type GazePreset,
} from './TransportHudController';

export interface HudActions {
  onSelectVenue: (venueId: string) => void;
  onOpenVenueCreator: () => void;
  onSelectPreset: (presetId: string) => void;
  onSetViewMode: (mode: 'overview' | 'plan-2d') => void;

  // Transport sub-modes (KTX·SRT / 고속버스 / 비행기)
  onSetTransportMode: (mode: TransportMode) => void;
  onSelectTransportConfig: (configId: string) => void;
  onSelectTransportSeat: (code: string) => void;
  onTransportQuickJump: (query: string) => void;
  onTransportBackOverview: () => void;
  onTransportOpenSeatMap: () => void;
  onTransportGaze: (preset: GazePreset) => void;
  onToggleBlueprintMode: () => void;
  onToggleRecordMode: () => void;
  onToggleMobileTools: () => void;
  onCapturePng: () => void;
  onCloseCapturePreview: () => void;
  onShareCapturedPng: () => void;
  onCopyShareUrl: () => void;
  onToggleComparePrice: () => void;
  onSaveCandidate: (slot: 'A' | 'B') => void;
  onJumpCandidate: (slot: 'A' | 'B') => void;
  onClearCandidates: () => void;
  onBackToOverview: () => void;
  onResetGaze: () => void;
  onQuickJumpQuery: (query: string) => void;
  onAdjustFov: (delta: number) => void;
  onSetFovPreset: (fov: number, label: string) => void;
  onToggleAcoustics: () => void;
  onSelectAcousticGenre: (genre: AcousticGenre) => void;

  onToggleSheet: () => void;
  onSelectTab: (tab: SheetTab) => void;

  onHeightChange: (cm: number) => void;
  onHeelChange: (cm: number) => void;
  onPostureChange: (posture: ViewingPosture) => void;
  onFrontPersonChange: (mode: FrontPersonMode) => void;
  onFrontDevicesChange: (raised: boolean) => void;

  onSelectStandingZone: (zoneId: string) => void;
  onStandingEntryChange: (entry: number) => void;
  onStandingDensityChange: (density: number) => void;

  onFocusSection: (sectionId: string) => void;
  onJumpToSeat: (seatId: string) => void;
  onJumpToSectionRowSeat: (sectionId: string, row: number, seatNum: number) => void;
}

export class HudController {
  private root: HTMLElement;
  private actions: HudActions;

  private topbarEl!: HTMLElement;
  private modeSwitchEl!: HTMLElement;
  private infoCardEl!: HTMLElement;
  private transportInfoCardEl!: HTMLElement;
  private transportSheetEl!: HTMLElement;
  private transportHud!: TransportHudController;
  private recordBarEl!: HTMLElement;
  private bottomSheetEl!: HTMLElement;
  private sheetHandleSummaryEl!: HTMLElement;
  private sheetHandleToggleEl!: HTMLElement;
  private sheetContentEl!: HTMLElement;
  private toastEl!: HTMLElement;
  private captureModalEl!: HTMLElement;

  private lastStructureKey = '';
  private lastTopbarKey = '';
  private lastModeSwitchKey = '';
  private currentSeats: ComputedSeat[] = [];
  private infoCollapsed = false;

  constructor(root: HTMLElement, actions: HudActions) {
    this.root = root;
    this.actions = actions;
    this.buildShell();
    this.transportHud = new TransportHudController(
      this.transportInfoCardEl,
      this.transportSheetEl,
      {
        onSelectSeat: (code) => this.actions.onSelectTransportSeat(code),
        onQuickJump: (q) => this.actions.onTransportQuickJump(q),
        onBackToOverview: () => this.actions.onTransportBackOverview(),
        onGaze: (p) => this.actions.onTransportGaze(p),
        onAdjustFov: (d) => this.actions.onAdjustFov(d),
        onSetFovPreset: (fov, label) => this.actions.onSetFovPreset(fov, label),
      },
    );
  }

  public setAvailableSeats(seats: ComputedSeat[]): void {
    this.currentSeats = seats;
    this.lastStructureKey = '';
    this.lastTopbarKey = '';
  }

  public expandTransportSheet(): void {
    this.transportHud.expandSheet();
  }

  private buildShell(): void {
    this.root.innerHTML = `
      <div class="hud-top-stack">
        <header class="hud-topbar" id="hud-topbar"></header>
        <nav class="mode-switch-bar" id="hud-mode-switch" aria-label="시뮬레이터 모드 전환"></nav>
        <section class="info-card-wrap" id="hud-info-card"></section>
        <section class="info-card-wrap transport-info hidden" id="transport-info-card"></section>
      </div>
      <div class="record-exit-bar hidden" id="hud-record-bar"></div>
      <div class="hud-toast hidden" id="hud-toast"></div>
      <div class="capture-modal-backdrop hidden" id="hud-capture-modal"></div>
      <div class="hud-bottom-stack" id="hud-bottom-stack">
        <section class="bottom-sheet" id="hud-bottom-sheet">
          <button class="sheet-handle-bar" id="sheet-handle-btn" type="button">
            <span class="sheet-handle-summary" id="sheet-handle-summary"></span>
            <span class="sheet-handle-toggle" id="sheet-handle-toggle">상세 설정</span>
          </button>
          <div class="sheet-content collapsed" id="sheet-content"></div>
        </section>
        <section class="bottom-sheet transport-sheet hidden" id="transport-bottom-sheet"></section>
        <footer class="disclaimer-bar">
          비공식 3D 예상 시야 · 실제 좌석도와 다를 수 있음 · 공연장·운수사·예매처와 무관
        </footer>
      </div>
    `;

    this.topbarEl = this.root.querySelector('#hud-topbar')!;
    this.modeSwitchEl = this.root.querySelector('#hud-mode-switch')!;
    this.infoCardEl = this.root.querySelector('#hud-info-card')!;
    this.transportInfoCardEl = this.root.querySelector('#transport-info-card')!;
    this.transportSheetEl = this.root.querySelector('#transport-bottom-sheet')!;
    this.recordBarEl = this.root.querySelector('#hud-record-bar')!;
    this.bottomSheetEl = this.root.querySelector('#hud-bottom-sheet')!;
    this.sheetHandleSummaryEl = this.root.querySelector('#sheet-handle-summary')!;
    this.sheetHandleToggleEl = this.root.querySelector('#sheet-handle-toggle')!;
    this.sheetContentEl = this.root.querySelector('#sheet-content')!;
    this.toastEl = this.root.querySelector('#hud-toast')!;
    this.captureModalEl = this.root.querySelector('#hud-capture-modal')!;

    this.root
      .querySelector('#sheet-handle-btn')
      ?.addEventListener('click', () => this.actions.onToggleSheet());

    this.captureModalEl.addEventListener('click', (e) => {
      if (e.target === this.captureModalEl) {
        this.actions.onCloseCapturePreview();
      }
    });
  }

  public render(state: AppState): void {
    this.renderToast(state.statusToast);
    this.renderCaptureModal(state);
    this.renderModeSwitch(state);

    const isTransport = state.transportMode !== 'concert';

    // Clean Reels/Shorts recording mode
    this.topbarEl.classList.toggle('hidden', state.recordMode);
    this.modeSwitchEl.classList.toggle('hidden', state.recordMode);
    this.infoCardEl.classList.toggle(
      'hidden',
      state.blueprintMode || state.recordMode || isTransport,
    );
    this.transportInfoCardEl.classList.toggle(
      'hidden',
      !isTransport || state.recordMode,
    );
    this.infoCardEl.classList.toggle('collapsed', this.infoCollapsed);
    this.bottomSheetEl.classList.toggle(
      'hidden',
      state.blueprintMode || state.recordMode || isTransport,
    );
    this.transportSheetEl.classList.toggle('hidden', !isTransport || state.recordMode);
    this.recordBarEl.classList.toggle('hidden', !state.recordMode);

    if (state.recordMode) {
      this.renderRecordBar(state);
      return;
    }

    this.renderTopbar(state);

    if (isTransport) {
      const layout = state.transportConfigId
        ? getTransportLayout(state.transportConfigId)
        : null;
      this.transportHud.render(state, layout);
      return;
    }

    if (!state.blueprintMode) {
      this.renderInfoCard(state);
      this.renderSheetHeader(state);
      this.renderSheetBody(state);
    }
  }

  private renderModeSwitch(state: AppState): void {
    const key = state.transportMode;
    if (key === this.lastModeSwitchKey) return;
    this.lastModeSwitchKey = key;
    const items: Array<{ mode: TransportMode; label: string }> = [
      { mode: 'concert', label: '공연장' },
      { mode: 'rail', label: 'KTX·SRT' },
      { mode: 'bus', label: '고속버스' },
      { mode: 'air', label: '비행기' },
    ];
    this.modeSwitchEl.innerHTML = `
      <div class="mode-switch-tabs" role="tablist" aria-label="모드 선택">
        ${items
          .map(
            (it) =>
              `<button class="mode-switch-btn ${state.transportMode === it.mode ? 'active' : ''}" data-tmode="${it.mode}" role="tab" aria-selected="${state.transportMode === it.mode ? 'true' : 'false'}" type="button">${it.label}</button>`,
          )
          .join('')}
      </div>
      <span class="mode-switch-note">${
        state.transportMode === 'concert'
          ? '공연장 메인 · 교통수단 3D 좌석 시야'
          : '교통수단 3D 좌석 시야 · 공연장은 상단 「공연장」'
      }</span>
    `;
    this.modeSwitchEl
      .querySelectorAll<HTMLButtonElement>('[data-tmode]')
      .forEach((btn) => {
        btn.addEventListener('click', () =>
          this.actions.onSetTransportMode(btn.dataset.tmode as TransportMode),
        );
      });
  }

  private renderRecordBar(state: AppState): void {
    const loc = state.standingPlacement
      ? `${state.standingPlacement.zone.name} ${state.standingPlacement.entryNumber}번`
      : state.selectedSeat
        ? `${state.selectedSeat.tierId} ${state.selectedSeat.sectionName} ${state.selectedSeat.row}열 ${state.selectedSeat.seatNumber}번`
        : state.venue.shortName;
    const dist = state.analysis
      ? `본무대 ${state.analysis.mainStageDistanceM.toFixed(1)}m · 가림 ${state.analysis.occlusionTotalPercent}%`
      : '';
    this.recordBarEl.innerHTML = `
      <div class="record-stamp">
        <strong>${state.venue.shortName} · ${loc}</strong>
        ${dist ? `<span>${dist} · 키 ${state.heightCm}+${state.heelCm}cm</span>` : ''}
      </div>
      <button class="btn-outline" id="btn-exit-record" type="button">녹화 모드 종료</button>
    `;
    this.recordBarEl
      .querySelector('#btn-exit-record')
      ?.addEventListener('click', () => this.actions.onToggleRecordMode());
  }

  private renderCaptureModal(state: AppState): void {
    if (!state.capturePreviewUrl) {
      this.captureModalEl.classList.add('hidden');
      this.captureModalEl.innerHTML = '';
      return;
    }
    this.captureModalEl.classList.remove('hidden');
    const canWebShare = typeof navigator.share === 'function';
    this.captureModalEl.innerHTML = `
      <div class="capture-modal glass-surface">
        <div class="bp-header">
          <div>
            <div class="bp-kicker">SIGHTLINE SNAPSHOT</div>
            <div class="bp-title">시야 카드 이미지 저장 및 공유</div>
          </div>
          <button class="btn-ghost-sm" id="cap-close" type="button">닫기</button>
        </div>
        <div class="capture-img-wrap">
          <img src="${state.capturePreviewUrl}" alt="SEATVIEW 3D 시야 캡처" />
        </div>
        <div class="specs-note" style="text-align:center;">
          카톡·인스타 인앱 브라우저에서는 위 이미지를 <strong>길게 눌러 사진첩에 저장</strong>할 수 있습니다.
        </div>
        <div class="bp-row">
          ${canWebShare ? `<button class="btn-primary" id="cap-web-share" type="button">모바일 공유 / 사진 저장</button>` : ''}
          <a class="btn-outline bp-file-btn" id="cap-download" href="${state.capturePreviewUrl}" download="seatview-${state.venueId}.png" style="text-decoration:none;">PNG 다운로드</a>
        </div>
      </div>
    `;
    this.captureModalEl
      .querySelector('#cap-close')
      ?.addEventListener('click', () => this.actions.onCloseCapturePreview());
    this.captureModalEl
      .querySelector('#cap-web-share')
      ?.addEventListener('click', () => this.actions.onShareCapturedPng());
  }

  private renderTopbar(state: AppState): void {
    if (state.transportMode !== 'concert') {
      this.renderTransportTopbar(state);
      return;
    }
    const allVenues = getAllVenues();
    const presets = getPresetsForVenue(state.venueId);
    const key = [
      allVenues.map((v) => v.id).join(','),
      state.venueId,
      state.presetId,
      state.customConcert?.id ?? '',
      state.viewMode,
      state.blueprintMode ? '1' : '0',
      state.mobileToolsOpen ? '1' : '0',
    ].join('|');

    if (key === this.lastTopbarKey) return;
    this.lastTopbarKey = key;

    const venueOptions = allVenues
      .map(
        (v) =>
          `<option value="${v.id}" ${v.id === state.venueId ? 'selected' : ''}>${v.shortName}${v.isCustom ? ' (사용자)' : ''}</option>`,
      )
      .join('');

    const presetOptions = [
      ...presets.map(
        (p) =>
          `<option value="${p.id}" ${!state.customConcert && p.id === state.presetId ? 'selected' : ''}>${p.concertName}</option>`,
      ),
      ...(state.customConcert
        ? `<option value="${state.customConcert.id}" selected>${state.customConcert.concertName}</option>`
        : ''),
    ].join('');

    this.topbarEl.innerHTML = `
      <div class="topbar-primary">
        <div class="brand-mark">SEATVIEW <span>3D</span></div>
        <select class="hud-select" id="sel-venue" aria-label="공연장 선택">${venueOptions}</select>
        <button class="btn-outline mobile-only-btn ${state.mobileToolsOpen ? 'active' : ''}" id="btn-mobile-tools" type="button">${state.mobileToolsOpen ? '도구 닫기' : '도구 · 배치'}</button>
      </div>
      <div class="topbar-collapsible ${state.mobileToolsOpen ? 'open' : ''}">
        <div class="topbar-group">
          <button class="btn-outline btn-add-venue" id="btn-add-venue" type="button">+ 공연장 추가</button>
          <select class="hud-select" id="sel-preset" aria-label="공연 배치 프리셋">${presetOptions}</select>
        </div>
        <div class="topbar-group">
          <div class="mode-tabs">
            <button class="mode-tab ${!state.blueprintMode && state.viewMode !== 'plan-2d' ? 'active' : ''}" id="btn-mode-3d" type="button">조감 3D</button>
            <button class="mode-tab ${!state.blueprintMode && state.viewMode === 'plan-2d' ? 'active' : ''}" id="btn-mode-2d" type="button">2D 평면도</button>
            <button class="mode-tab ${state.blueprintMode ? 'active' : ''}" id="btn-mode-bp" type="button">배치도 PNG 매퍼</button>
          </div>
          <button class="btn-outline" id="btn-record-mode" type="button">녹화 모드</button>
          <button class="btn-outline" id="btn-capture" type="button">PNG 저장</button>
          <button class="btn-outline" id="btn-share" type="button">링크 복사</button>
        </div>
      </div>
    `;

    this.topbarEl
      .querySelector<HTMLSelectElement>('#sel-venue')
      ?.addEventListener('change', (e) =>
        this.actions.onSelectVenue((e.target as HTMLSelectElement).value),
      );
    this.topbarEl
      .querySelector('#btn-mobile-tools')
      ?.addEventListener('click', () => this.actions.onToggleMobileTools());
    this.topbarEl
      .querySelector('#btn-add-venue')
      ?.addEventListener('click', () => this.actions.onOpenVenueCreator());
    this.topbarEl
      .querySelector<HTMLSelectElement>('#sel-preset')
      ?.addEventListener('change', (e) =>
        this.actions.onSelectPreset((e.target as HTMLSelectElement).value),
      );
    this.topbarEl
      .querySelector('#btn-mode-3d')
      ?.addEventListener('click', () => this.actions.onSetViewMode('overview'));
    this.topbarEl
      .querySelector('#btn-mode-2d')
      ?.addEventListener('click', () => this.actions.onSetViewMode('plan-2d'));
    this.topbarEl
      .querySelector('#btn-mode-bp')
      ?.addEventListener('click', () => this.actions.onToggleBlueprintMode());
    this.topbarEl
      .querySelector('#btn-record-mode')
      ?.addEventListener('click', () => this.actions.onToggleRecordMode());
    this.topbarEl
      .querySelector('#btn-capture')
      ?.addEventListener('click', () => this.actions.onCapturePng());
    this.topbarEl
      .querySelector('#btn-share')
      ?.addEventListener('click', () => this.actions.onCopyShareUrl());
  }

  private renderTransportTopbar(state: AppState): void {
    const configs = getTransportConfigsForMode(state.transportMode as 'rail' | 'bus' | 'air');
    const key = [
      'transport',
      state.transportMode,
      configs.map((c) => c.id).join(','),
      state.transportConfigId ?? '',
      state.viewMode,
      state.mobileToolsOpen ? '1' : '0',
    ].join('|');
    if (key === this.lastTopbarKey) return;
    this.lastTopbarKey = key;

    const options = configs
      .map(
        (c) =>
          `<option value="${c.id}" ${c.id === state.transportConfigId ? 'selected' : ''}>${c.name}</option>`,
      )
      .join('');

    this.topbarEl.innerHTML = `
      <div class="topbar-primary">
        <div class="brand-mark">SEATVIEW <span>3D</span></div>
        <select class="hud-select" id="sel-transport-config" aria-label="차량·기종 선택">${options}</select>
        <button class="btn-outline mobile-only-btn ${state.mobileToolsOpen ? 'active' : ''}" id="btn-mobile-tools" type="button">${state.mobileToolsOpen ? '도구 닫기' : '도구'}</button>
      </div>
      <div class="topbar-collapsible ${state.mobileToolsOpen ? 'open' : ''}">
        <div class="topbar-group">
          <button class="btn-outline ${state.viewMode !== 'first-person' ? 'active' : ''}" id="btn-transport-overview" type="button">조감 3D</button>
          <button class="btn-outline" id="btn-transport-seatmap" type="button">좌석 지도 · 제원</button>
          <button class="btn-outline" id="btn-capture" type="button">PNG 저장</button>
          <button class="btn-outline" id="btn-share" type="button">링크 복사</button>
        </div>
      </div>
    `;

    this.topbarEl
      .querySelector<HTMLSelectElement>('#sel-transport-config')
      ?.addEventListener('change', (e) =>
        this.actions.onSelectTransportConfig((e.target as HTMLSelectElement).value),
      );
    this.topbarEl
      .querySelector('#btn-mobile-tools')
      ?.addEventListener('click', () => this.actions.onToggleMobileTools());
    this.topbarEl
      .querySelector('#btn-transport-overview')
      ?.addEventListener('click', () => this.actions.onTransportBackOverview());
    this.topbarEl
      .querySelector('#btn-transport-seatmap')
      ?.addEventListener('click', () => this.actions.onTransportOpenSeatMap());
    this.topbarEl
      .querySelector('#btn-capture')
      ?.addEventListener('click', () => this.actions.onCapturePng());
    this.topbarEl
      .querySelector('#btn-share')
      ?.addEventListener('click', () => this.actions.onCopyShareUrl());
  }

  private renderToast(message: string | null): void {
    if (!message) {
      this.toastEl.classList.add('hidden');
      return;
    }
    this.toastEl.textContent = message;
    this.toastEl.classList.remove('hidden');
  }

  private getQuickJumpPlaceholder(state: AppState): string {
    if (state.venueId === 'charlotte') return '좌석 입력 예: 2층 B구역 8열 7번';
    if (state.venueId === 'bluesquare') return '좌석 입력 예: 1층 B구역 5열 10번';
    if (state.venueId === 'sac-concert-hall') return '좌석 입력 예: 1층 C블록 8열 7번 / 2층 C 1 6';
    if (state.venueId === 'gocheok-dome') return '예: 407구역 1열 8번 / 스탠딩 A 120';
    if (state.venueId === 'inspire-arena') return '예: 207구역 2열 8번 / 스탠딩 A 120';
    if (state.venueId === 'jamsil-arena') return '예: 8구역 2열 8번 / 스탠딩 A 120';
    return '예: 8구역 12열 10번 / 스탠딩 A 220';
  }

  private buildQuickJumpFormHtml(state: AppState): string {
    return `
      <form class="quick-jump-form" id="quick-jump-form">
        <input
          id="quick-jump-input"
          class="quick-jump-input"
          type="text"
          autocomplete="off"
          placeholder="${this.getQuickJumpPlaceholder(state)}"
          aria-label="좌석 또는 스탠딩 입장번호 바로가기 입력"
        />
        <button class="btn-primary quick-jump-btn" type="submit">이동</button>
      </form>
    `;
  }

  private bindQuickJumpForm(): void {
    const form = this.infoCardEl.querySelector<HTMLFormElement>('#quick-jump-form');
    const input = this.infoCardEl.querySelector<HTMLInputElement>('#quick-jump-input');
    form?.addEventListener('submit', (e) => {
      e.preventDefault();
      const q = input?.value.trim() ?? '';
      if (q) this.actions.onQuickJumpQuery(q);
    });
  }

  private buildCandidateCompareHtml(state: AppState): string {
    const a = state.candidateA;
    const b = state.candidateB;

    let diffHtml = '';
    if (a && b) {
      const distDiff = a.effectiveDistM - b.effectiveDistM;
      const occDiff = a.occlusionPercent - b.occlusionPercent;
      const distNote =
        Math.abs(distDiff) < 0.3
          ? '거리 동일'
          : distDiff < 0
            ? `A가 ${Math.abs(distDiff).toFixed(1)}m 더 가까움`
            : `B가 ${Math.abs(distDiff).toFixed(1)}m 더 가까움`;
      const occNote =
        occDiff === 0
          ? '가림률 동일'
          : occDiff < 0
            ? `A가 가림 ${Math.abs(occDiff)}%p 유리`
            : `B가 가림 ${Math.abs(occDiff)}%p 유리`;

      diffHtml = `
        <div class="ab-delta-box">
          <div class="ab-delta-line">
            <span><strong>A</strong> ${a.label} (${a.effectiveDistM.toFixed(1)}m · 가림 ${a.occlusionPercent}% · ${a.rank})</span>
            <button class="btn-ghost-xs" id="btn-go-a" type="button">A 보기</button>
          </div>
          <div class="ab-delta-line">
            <span><strong>B</strong> ${b.label} (${b.effectiveDistM.toFixed(1)}m · 가림 ${b.occlusionPercent}% · ${b.rank})</span>
            <button class="btn-ghost-xs" id="btn-go-b" type="button">B 보기</button>
          </div>
          <div class="ab-verdict">${distNote} · ${occNote}</div>
        </div>
      `;
    }

    return `
      <div class="ab-bar">
        <div class="ab-buttons">
          <button class="btn-ghost-xs ${a ? 'ab-filled' : ''}" id="btn-save-a" type="button">${a ? `후보 A 갱신` : '현재 자리 -> 후보 A'}</button>
          <button class="btn-ghost-xs ${b ? 'ab-filled' : ''}" id="btn-save-b" type="button">${b ? `후보 B 갱신` : '현재 자리 -> 후보 B'}</button>
          ${a && !b ? `<button class="btn-ghost-xs" id="btn-go-a" type="button">A 이동 (${a.label})</button>` : ''}
          ${b && !a ? `<button class="btn-ghost-xs" id="btn-go-b" type="button">B 이동 (${b.label})</button>` : ''}
          ${a || b ? `<button class="btn-ghost-xs" id="btn-clear-ab" type="button">초기화</button>` : ''}
        </div>
        ${diffHtml}
      </div>
    `;
  }

  private renderInfoCard(state: AppState): void {
    const analysis = state.analysis;
    const seat = state.selectedSeat;
    const standing = state.standingPlacement;
    const quickFormHtml = this.buildQuickJumpFormHtml(state);

    if (!analysis || (!seat && !standing)) {
      const standCount = state.concert.standingZones.length;
      this.infoCardEl.innerHTML = `
        <div class="info-card-head">
          <div class="info-title-block">
            <div class="info-kicker">${state.venue.name} · 수용 약 ${state.venue.capacity.toLocaleString()}명</div>
            <div class="info-location">구역·좌석 클릭 또는 자리 직접 입력</div>
          </div>
          ${this.infoCollapseBtnHtml()}
        </div>
        ${quickFormHtml}
        <div class="overview-hint">
          좌석·입장번호를 바로 입력하거나 3D 구역을 클릭해 진입하세요.
        </div>
        <div class="info-actions">
          <button class="btn-outline" id="btn-compare-price" type="button">최저가 vs 최고가 비교</button>
          ${
            standCount > 0
              ? `<button class="btn-outline" id="btn-quick-standing" type="button">스탠딩 ${state.concert.standingZones[0].code}구역 바로 체험</button>`
              : ''
          }
        </div>
      `;
      this.bindInfoCollapseBtn();
      this.bindQuickJumpForm();
      this.infoCardEl
        .querySelector('#btn-compare-price')
        ?.addEventListener('click', () => this.actions.onToggleComparePrice());
      this.infoCardEl
        .querySelector('#btn-quick-standing')
        ?.addEventListener('click', () => {
          const z = state.concert.standingZones[0];
          if (z) this.actions.onSelectStandingZone(z.id);
        });
      return;
    }

    const grade = standing ? standing.zone.grade : seat!.grade;
    const gradeMeta = GRADE_META[grade];
    const rankColor = RANK_COLOR[analysis.rank];
    const locationTitle = standing
      ? `${standing.zone.name} ${standing.entryNumber}번`
      : `${seat!.tierId} ${seat!.sectionName} ${seat!.row}열 ${seat!.seatNumber}번`;

    const breakdownParts: string[] = [];
    if (analysis.occlusionPeoplePercent > 0) {
      breakdownParts.push(`앞사람 ${analysis.occlusionPeoplePercent}%`);
    }
    if (analysis.occlusionRailingPercent > 0) {
      breakdownParts.push(`난간 ${analysis.occlusionRailingPercent}%`);
    }
    if (analysis.occlusionOverhangPercent > 0) {
      breakdownParts.push(`오버행 ${analysis.occlusionOverhangPercent}%`);
    }
    if (analysis.occlusionFohPercent > 0) {
      breakdownParts.push(`FOH ${analysis.occlusionFohPercent}%`);
    }
    const breakdownText =
      breakdownParts.length > 0 ? `(${breakdownParts.join(' · ')})` : '(가림 없음)';

    const compareLabel =
      state.compareMode === 'highest'
        ? '최고가 -> 최저가'
        : state.compareMode === 'lowest'
          ? '최저가 -> 최고가'
          : '최저 vs 최고가';

    const photoBadge = seat?.hasPhotoMarker
      ? `<span style="color:#4FA8EE;font-weight:700;">· 실측 기준좌석</span>`
      : '';

    this.infoCardEl.innerHTML = `
      <div class="info-card-head">
        <div class="rank-badge" style="color:${rankColor};border-color:${rankColor};">${analysis.rank}</div>
        <div class="info-title-block">
          <div class="info-kicker">
            <span class="grade-tag" style="background:${gradeMeta.colorHex};">${gradeMeta.label}</span>
            <span>${state.venue.shortName}</span>
            ${photoBadge}
          </div>
          <div class="info-location">${locationTitle}</div>
        </div>
        ${this.infoCollapseBtnHtml()}
      </div>

      <div class="info-verdict">${analysis.verdict}</div>

      <div class="metrics-grid">
        <div class="metric-cell">
          <span class="metric-label">본무대</span>
          <span class="metric-val">${analysis.mainStageDistanceM.toFixed(1)}m</span>
        </div>
        <div class="metric-cell">
          <span class="metric-label">${analysis.extendedStageDistanceM !== null ? '돌출무대' : '기준거리'}</span>
          <span class="metric-val">${(analysis.extendedStageDistanceM ?? analysis.effectiveDistanceM).toFixed(1)}m</span>
        </div>
        <div class="metric-cell">
          <span class="metric-label">수평각</span>
          <span class="metric-val">${Math.abs(analysis.horizontalAngleDeg).toFixed(0)}°</span>
        </div>
        <div class="metric-cell">
          <span class="metric-label">높이차</span>
          <span class="metric-val">${analysis.elevationDiffM >= 0 ? '+' : ''}${analysis.elevationDiffM.toFixed(1)}m</span>
        </div>
      </div>

      <div class="occlusion-block">
        <div class="occlusion-line">
          <span><strong>가림률 ${analysis.occlusionTotalPercent}%</strong> ${breakdownText}</span>
          <span>${analysis.bodyVisibilityLabel}</span>
        </div>
        <div class="occlusion-bar-track">
          <div class="occlusion-bar-fill ${analysis.occlusionTotalPercent > 40 ? 'high' : ''}" style="width:${analysis.occlusionTotalPercent}%;"></div>
        </div>
      </div>

      ${
        standing
          ? `
      <div class="standing-inline-bar">
        <label for="inline-entry-num">입장번호</label>
        <input id="inline-entry-num" type="number" min="1" max="${standing.zone.capacity}" value="${standing.entryNumber}" />
        <input id="inline-entry-range" type="range" min="1" max="${standing.zone.capacity}" value="${standing.entryNumber}" />
        <span style="font-size:11px;color:var(--text-secondary);white-space:nowrap;">펜스 ${standing.estimatedRowFromFence}열</span>
      </div>`
          : ''
      }

      ${
        state.viewMode === 'first-person'
          ? `
      <div class="lens-bar">
        <span class="lens-label">배율</span>
        <div class="lens-pills">
          <button class="lens-btn ${state.fovDeg >= 46 ? 'active' : ''}" data-fov="54" data-fov-lbl="맨눈 1x" type="button">맨눈 1x</button>
          <button class="lens-btn ${state.fovDeg < 46 && state.fovDeg > 20 ? 'active' : ''}" data-fov="28" data-fov-lbl="폰 3x 줌" type="button">폰 3x</button>
          <button class="lens-btn ${state.fovDeg <= 20 ? 'active' : ''}" data-fov="15" data-fov-lbl="쌍안경 8x" type="button">쌍안경 8x</button>
        </div>
        <span class="fov-chip">
          <button class="btn-ghost-xs" id="btn-fov-minus" type="button">-</button>
          ${state.fovDeg}°
          <button class="btn-ghost-xs" id="btn-fov-plus" type="button">+</button>
        </span>
      </div>`
          : ''
      }

      ${
        state.acoustics
          ? `
      <div class="acoustics-bar">
        <div class="acoustics-head">
          <div class="acoustics-meta">
            <strong>음향 ${state.acoustics.rank}</strong> · RT60 ${state.acoustics.rt60Sec.toFixed(1)}s · 지연 ${state.acoustics.delayMs}ms${state.acoustics.overhangMuffled ? ' · 고음 감쇠' : ''}
          </div>
          <button class="acoustics-play-btn ${state.acousticsPlaying ? 'playing' : ''}" id="btn-acoustics-toggle" type="button">${state.acousticsPlaying ? '공간음향 정지' : '3D 공간음향 듣기'}</button>
        </div>
        <div class="acoustics-meta">${state.acoustics.verdict}</div>
        <div class="acoustics-genres">
          <button class="lens-btn ${state.acousticGenre === 'classical' ? 'active' : ''}" data-genre="classical" type="button">오케스트라</button>
          <button class="lens-btn ${state.acousticGenre === 'musical' ? 'active' : ''}" data-genre="musical" type="button">뮤지컬</button>
          <button class="lens-btn ${state.acousticGenre === 'concert' ? 'active' : ''}" data-genre="concert" type="button">콘서트</button>
          <button class="lens-btn ${state.acousticGenre === 'piano' ? 'active' : ''}" data-genre="piano" type="button">피아노</button>
        </div>
      </div>`
          : ''
      }

      ${this.buildCandidateCompareHtml(state)}
      ${quickFormHtml}

      <div class="info-actions">
        <button class="btn-outline ${state.compareMode !== 'none' ? 'active' : ''}" id="btn-compare-price" type="button">${compareLabel}</button>
        <div style="display:flex;align-items:center;gap:5px;">
          ${
            state.viewMode === 'first-person'
              ? `<button class="btn-ghost-sm" id="btn-reset-gaze" type="button" title="더블클릭으로도 초기화 가능">시선 중앙</button>`
              : ''
          }
          <button class="btn-ghost-sm" id="btn-back-overview" type="button">조감 복귀</button>
        </div>
      </div>
    `;

    this.bindInfoCollapseBtn();
    this.bindQuickJumpForm();
    this.infoCardEl
      .querySelector('#btn-compare-price')
      ?.addEventListener('click', () => this.actions.onToggleComparePrice());
    this.infoCardEl
      .querySelector('#btn-reset-gaze')
      ?.addEventListener('click', () => this.actions.onResetGaze());
    this.infoCardEl
      .querySelector('#btn-back-overview')
      ?.addEventListener('click', () => this.actions.onBackToOverview());
    this.infoCardEl
      .querySelector('#btn-fov-minus')
      ?.addEventListener('click', () => this.actions.onAdjustFov(-4));
    this.infoCardEl
      .querySelector('#btn-fov-plus')
      ?.addEventListener('click', () => this.actions.onAdjustFov(4));

    this.infoCardEl
      .querySelectorAll<HTMLButtonElement>('[data-fov]')
      .forEach((btn) => {
        btn.addEventListener('click', () =>
          this.actions.onSetFovPreset(
            Number(btn.dataset.fov),
            btn.dataset.fovLbl ?? '',
          ),
        );
      });

    this.infoCardEl
      .querySelector('#btn-acoustics-toggle')
      ?.addEventListener('click', () => this.actions.onToggleAcoustics());

    this.infoCardEl
      .querySelectorAll<HTMLButtonElement>('[data-genre]')
      .forEach((btn) => {
        btn.addEventListener('click', () =>
          this.actions.onSelectAcousticGenre(btn.dataset.genre as AcousticGenre),
        );
      });

    this.infoCardEl
      .querySelector('#btn-save-a')
      ?.addEventListener('click', () => this.actions.onSaveCandidate('A'));
    this.infoCardEl
      .querySelector('#btn-save-b')
      ?.addEventListener('click', () => this.actions.onSaveCandidate('B'));
    this.infoCardEl
      .querySelector('#btn-go-a')
      ?.addEventListener('click', () => this.actions.onJumpCandidate('A'));
    this.infoCardEl
      .querySelector('#btn-go-b')
      ?.addEventListener('click', () => this.actions.onJumpCandidate('B'));
    this.infoCardEl
      .querySelector('#btn-clear-ab')
      ?.addEventListener('click', () => this.actions.onClearCandidates());

    const entryNumEl = this.infoCardEl.querySelector<HTMLInputElement>('#inline-entry-num');
    const entryRangeEl = this.infoCardEl.querySelector<HTMLInputElement>('#inline-entry-range');
    entryNumEl?.addEventListener('change', () => {
      const val = Number(entryNumEl.value) || 1;
      this.actions.onStandingEntryChange(val);
    });
    entryRangeEl?.addEventListener('input', () => {
      const val = Number(entryRangeEl.value) || 1;
      if (entryNumEl) entryNumEl.value = String(val);
      this.actions.onStandingEntryChange(val);
    });
  }

  private infoCollapseBtnHtml(): string {
    return `<button class="info-collapse-btn" id="btn-info-collapse" type="button" aria-expanded="${this.infoCollapsed ? 'false' : 'true'}" aria-label="${this.infoCollapsed ? '시야 정보 펼치기' : '시야 정보 접기'}">${this.infoCollapsed ? '펼치기' : '접기'}</button>`;
  }

  private bindInfoCollapseBtn(): void {
    this.infoCardEl
      .querySelector('#btn-info-collapse')
      ?.addEventListener('click', () => {
        this.infoCollapsed = !this.infoCollapsed;
        this.infoCardEl.classList.toggle('collapsed', this.infoCollapsed);
        const btn = this.infoCardEl.querySelector<HTMLButtonElement>('#btn-info-collapse');
        if (btn) {
          btn.textContent = this.infoCollapsed ? '펼치기' : '접기';
          btn.setAttribute('aria-expanded', this.infoCollapsed ? 'false' : 'true');
          btn.setAttribute('aria-label', this.infoCollapsed ? '시야 정보 펼치기' : '시야 정보 접기');
        }
      });
  }

  private renderSheetHeader(state: AppState): void {
    const eyeCm = (
      computeEyeOffsetMeters(state.heightCm, state.heelCm, state.posture) * 100
    ).toFixed(1);
    const postureMap: Record<ViewingPosture, string> = {
      seated: '착석',
      'seat-standing': '좌석기립',
      standing: '스탠딩',
    };
    const frontMap: Record<FrontPersonMode, string> = {
      off: '앞사람 끄기',
      average: '앞 170cm',
      random: '앞 랜덤분포',
      worst: '앞 최악185cm',
    };

    this.sheetHandleSummaryEl.textContent = `키 ${state.heightCm}cm + 굽 ${state.heelCm}cm (눈 ${eyeCm}cm · ${postureMap[state.posture]}) · ${frontMap[state.frontPersonMode]}${state.frontDevicesRaised ? ' · 폰/응원봉' : ''}`;
    this.sheetHandleToggleEl.textContent = state.sheetExpanded
      ? '접기'
      : '상세 설정';
    this.sheetContentEl.classList.toggle('collapsed', !state.sheetExpanded);
  }

  private renderSheetBody(state: AppState): void {
    if (!state.sheetExpanded) return;

    const structureKey = [
      state.activeTab,
      state.venueId,
      state.concert.id,
      state.selectedStandingZoneId ?? '',
      state.selectedSeatId ?? '',
      state.posture,
      state.frontPersonMode,
      state.frontDevicesRaised ? '1' : '0',
    ].join('|');

    if (structureKey === this.lastStructureKey) {
      const hVal = this.sheetContentEl.querySelector('#lbl-height');
      const heelVal = this.sheetContentEl.querySelector('#lbl-heel');
      const eyeVal = this.sheetContentEl.querySelector('#lbl-eye');
      if (hVal) hVal.textContent = `${state.heightCm} cm`;
      if (heelVal) heelVal.textContent = `${state.heelCm} cm`;
      if (eyeVal) {
        const cm = (
          computeEyeOffsetMeters(state.heightCm, state.heelCm, state.posture) * 100
        ).toFixed(1);
        eyeVal.textContent = `물리 눈높이 ${cm} cm`;
      }
      const densVal = this.sheetContentEl.querySelector('#lbl-density');
      if (densVal) {
        densVal.textContent = `${state.standingDensity.toFixed(1)} 명/m²`;
      }
      const stEntryLbl = this.sheetContentEl.querySelector('#lbl-st-entry');
      if (stEntryLbl && state.standingPlacement) {
        stEntryLbl.textContent = `${state.standingPlacement.entryNumber}번 / 정원 ${state.standingPlacement.zone.capacity}명 (펜스 ${state.standingPlacement.estimatedRowFromFence}열 · 약 ${state.standingPlacement.distFromFenceM.toFixed(1)}m)`;
      }
      return;
    }

    this.lastStructureKey = structureKey;

    const tabsHtml = `
      <div class="sheet-tabs">
        <button class="sheet-tab-btn ${state.activeTab === 'viewer' ? 'active' : ''}" data-tab="viewer" type="button">신체 · 앞사람</button>
        <button class="sheet-tab-btn ${state.activeTab === 'select' ? 'active' : ''}" data-tab="select" type="button">좌석 · 스탠딩</button>
        <button class="sheet-tab-btn ${state.activeTab === 'specs' ? 'active' : ''}" data-tab="specs" type="button">공연장 제원</button>
      </div>
    `;

    let bodyHtml = '';
    if (state.activeTab === 'viewer') {
      bodyHtml = this.buildViewerTabHtml(state);
    } else if (state.activeTab === 'select') {
      bodyHtml = this.buildSelectTabHtml(state);
    } else {
      bodyHtml = this.buildSpecsTabHtml(state);
    }

    this.sheetContentEl.innerHTML = tabsHtml + bodyHtml;
    this.bindSheetEvents(state);
  }

  private buildViewerTabHtml(state: AppState): string {
    const eyeCm = (
      computeEyeOffsetMeters(state.heightCm, state.heelCm, state.posture) * 100
    ).toFixed(1);

    return `
      <div class="ctrl-group">
        <div class="ctrl-label-row">
          <span>내 키 (145~195cm)</span>
          <strong id="lbl-height">${state.heightCm} cm</strong>
        </div>
        <input id="rng-height" type="range" min="145" max="195" step="1" value="${state.heightCm}" />
      </div>

      <div class="ctrl-group">
        <div class="ctrl-label-row">
          <span>신발 굽 · 키높이 (0~10cm)</span>
          <strong id="lbl-heel">${state.heelCm} cm</strong>
        </div>
        <input id="rng-heel" type="range" min="0" max="10" step="1" value="${state.heelCm}" />
      </div>

      <div class="ctrl-group">
        <div class="ctrl-label-row">
          <span>관람 자세</span>
          <strong id="lbl-eye">물리 눈높이 ${eyeCm} cm</strong>
        </div>
        <div class="seg-group">
          <button class="seg-btn ${state.posture === 'seated' ? 'active' : ''}" data-posture="seated" type="button">착석</button>
          <button class="seg-btn ${state.posture === 'seat-standing' ? 'active' : ''}" data-posture="seat-standing" type="button">좌석 기립</button>
          <button class="seg-btn ${state.posture === 'standing' ? 'active' : ''}" data-posture="standing" type="button">스탠딩</button>
        </div>
      </div>

      <div class="ctrl-group">
        <div class="ctrl-label-row">
          <span>앞사람 시뮬레이션</span>
          <strong>Raycasting 실시간 반영</strong>
        </div>
        <div class="seg-group">
          <button class="seg-btn ${state.frontPersonMode === 'off' ? 'active' : ''}" data-front="off" type="button">끄기</button>
          <button class="seg-btn ${state.frontPersonMode === 'average' ? 'active' : ''}" data-front="average" type="button">평균(170)</button>
          <button class="seg-btn ${state.frontPersonMode === 'random' ? 'active' : ''}" data-front="random" type="button">랜덤분포</button>
          <button class="seg-btn ${state.frontPersonMode === 'worst' ? 'active' : ''}" data-front="worst" type="button">최악(185)</button>
        </div>
      </div>

      <div class="ctrl-group">
        <label class="toggle-row">
          <span>앞사람 스마트폰 · 응원봉 들기 시뮬레이션</span>
          <input id="chk-devices" type="checkbox" ${state.frontDevicesRaised ? 'checked' : ''} />
        </label>
      </div>
    `;
  }

  private buildSelectTabHtml(state: AppState): string {
    const zones = state.concert.standingZones;
    const standingHtml =
      zones.length > 0
        ? `
      <div class="ctrl-group">
        <div class="ctrl-label-row">
          <span>스탠딩 구역 선택</span>
          <strong>${zones.length}개 구역</strong>
        </div>
        <div class="chip-grid">
          ${zones
            .map(
              (z) =>
                `<button class="chip-btn ${state.selectedStandingZoneId === z.id ? 'active' : ''}" data-standing-id="${z.id}" type="button">${z.name} (${z.capacity}명)</button>`,
            )
            .join('')}
        </div>
      </div>
      ${
        state.standingPlacement
          ? `
      <div class="ctrl-group">
        <div class="ctrl-label-row">
          <span>입장번호 위치 산출 (면적 ${state.standingPlacement.areaSqm.toFixed(0)}m² · 펜스 1열 ${state.standingPlacement.fenceRowCapacity}명)</span>
          <strong id="lbl-st-entry">${state.standingPlacement.entryNumber}번 / 정원 ${state.standingPlacement.zone.capacity}명</strong>
        </div>
        <input id="rng-st-entry" type="range" min="1" max="${state.standingPlacement.zone.capacity}" value="${state.standingPlacement.entryNumber}" />
      </div>
      <div class="ctrl-group">
        <div class="ctrl-label-row">
          <span>스탠딩 밀집도 (쾌적 2.0 ~ 과밀 6.5)</span>
          <strong id="lbl-density">${state.standingDensity.toFixed(1)} 명/m²</strong>
        </div>
        <input id="rng-st-density" type="range" min="2.0" max="6.5" step="0.1" value="${state.standingDensity}" />
      </div>`
          : ''
      }`
        : '';

    const allSections = state.venue.tiers.flatMap((t) =>
      t.sections.map((s) => ({
        tierId: t.id,
        sectionId: s.id,
        label: `${t.id} ${s.name}`,
        maxRow: s.rowCount,
      })),
    );
    const activeSecId =
      state.selectedSeat?.sectionId ??
      state.selectedSectionId ??
      allSections[0]?.sectionId ??
      '';
    const activeRow = state.selectedSeat?.row ?? 5;
    const activeSeatNum = state.selectedSeat?.seatNumber ?? 8;

    const photoChips = state.venue.photoSeatMarkers
      .map(
        (m) =>
          `<button class="chip-btn photo-chip" data-seat-id="${m.seatId}" type="button" title="${m.note}"><span class="dot-swatch" style="background:#4FA8EE;"></span>${m.label}</button>`,
      )
      .join('');

    return `
      ${standingHtml}

      <div class="ctrl-group">
        <div class="ctrl-label-row">
          <span>좌석 직접 이동</span>
          <strong>전체 ${this.currentSeats.length.toLocaleString()}석</strong>
        </div>
        <div class="seat-jump-row">
          <select id="jump-section">
            ${allSections
              .map(
                (s) =>
                  `<option value="${s.sectionId}" ${s.sectionId === activeSecId ? 'selected' : ''}>${s.label}</option>`,
              )
              .join('')}
          </select>
          <input id="jump-row" type="number" min="1" max="30" value="${activeRow}" aria-label="열 번호" placeholder="열" />
          <input id="jump-seat" type="number" min="1" max="30" value="${activeSeatNum}" aria-label="좌석 번호" placeholder="번" />
          <button class="btn-primary" id="btn-jump-seat" type="button">이동</button>
        </div>
      </div>

      ${
        photoChips
          ? `
      <div class="ctrl-group">
        <div class="ctrl-label-row">
          <span>실측 시야 기준좌석 (파란 점 마커)</span>
          <strong>${state.venue.photoSeatMarkers.length}곳</strong>
        </div>
        <div class="chip-grid">${photoChips}</div>
      </div>`
          : ''
      }

      <div class="ctrl-group">
        <div class="ctrl-label-row">
          <span>구역 확대 바로가기</span>
        </div>
        <div class="chip-grid">
          ${allSections
            .slice(0, 18)
            .map(
              (s) =>
                `<button class="chip-btn ${state.selectedSectionId === s.sectionId ? 'active' : ''}" data-focus-sec="${s.sectionId}" type="button">${s.label}</button>`,
            )
            .join('')}
        </div>
      </div>

      <div class="legend-row">
        <span><span class="dot-swatch" style="background:${GRADE_META.VIP.colorHex};"></span>VIP</span>
        <span><span class="dot-swatch" style="background:${GRADE_META.R.colorHex};"></span>R석</span>
        <span><span class="dot-swatch" style="background:${GRADE_META.S.colorHex};"></span>S석</span>
        <span><span class="dot-swatch" style="background:${GRADE_META.A.colorHex};"></span>A석</span>
        <span><span class="dot-swatch" style="background:#4FA8EE;"></span>실측 사진 마커</span>
      </div>
    `;
  }

  private buildSpecsTabHtml(state: AppState): string {
    const v = state.venue;
    const rows = v.tiers
      .map(
        (t) => `
      <tr>
        <td>${t.id}</td>
        <td>${t.floorElevation.toFixed(1)}m</td>
        <td>${(t.riserHeight * 100).toFixed(0)}cm</td>
        <td>${(t.treadDepth * 100).toFixed(0)}cm</td>
        <td>${t.railingHeight > 0 ? `${(t.railingHeight * 100).toFixed(0)}cm` : '없음'}</td>
        <td>${t.overhangY !== null ? `${t.overhangY.toFixed(1)}m` : '개방'}</td>
      </tr>`,
      )
      .join('');

    const verifiedHtml =
      v.verifiedFacts && v.verifiedFacts.length > 0
        ? `
      <ul class="verified-list">
        ${v.verifiedFacts.map((f) => `<li>${f}</li>`).join('')}
      </ul>`
        : '';

    return `
      <div class="specs-note">
        <strong>${v.name}</strong> (${v.type === 'arena' ? '아레나' : v.type === 'concert-hall' ? '클래식 콘서트홀' : '대극장'} · 플로어 ${v.floorBounds.width}m x ${v.floorBounds.depth}m · 3D 구현 좌석 ${this.currentSeats.length.toLocaleString()}석)<br/>
        데이터 구분: <strong>${v.isEstimated ? '공식 제원·좌석수 검증 + 세부 치수 근사' : '실측 도면 검증'}</strong>${v.dataUpdatedAt ? ` (${v.dataUpdatedAt} 기준)` : ''}<br/>
        ${v.estimationNote}<br/>
        공식 출처: <a class="specs-link" href="${v.sourceUrl}" target="_blank" rel="noopener noreferrer">${v.sourceUrl}</a>
      </div>
      ${verifiedHtml}
      <table class="specs-table">
        <thead>
          <tr>
            <th>층</th>
            <th>기준고</th>
            <th>단차</th>
            <th>열간격</th>
            <th>난간</th>
            <th>상단오버행</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    `;
  }

  private bindSheetEvents(state: AppState): void {
    this.sheetContentEl
      .querySelectorAll<HTMLButtonElement>('[data-tab]')
      .forEach((btn) => {
        btn.addEventListener('click', () => {
          this.actions.onSelectTab(btn.dataset.tab as SheetTab);
        });
      });

    if (state.activeTab === 'viewer') {
      this.sheetContentEl
        .querySelector<HTMLInputElement>('#rng-height')
        ?.addEventListener('input', (e) =>
          this.actions.onHeightChange(Number((e.target as HTMLInputElement).value)),
        );
      this.sheetContentEl
        .querySelector<HTMLInputElement>('#rng-heel')
        ?.addEventListener('input', (e) =>
          this.actions.onHeelChange(Number((e.target as HTMLInputElement).value)),
        );
      this.sheetContentEl
        .querySelectorAll<HTMLButtonElement>('[data-posture]')
        .forEach((btn) => {
          btn.addEventListener('click', () =>
            this.actions.onPostureChange(btn.dataset.posture as ViewingPosture),
          );
        });
      this.sheetContentEl
        .querySelectorAll<HTMLButtonElement>('[data-front]')
        .forEach((btn) => {
          btn.addEventListener('click', () =>
            this.actions.onFrontPersonChange(
              btn.dataset.front as FrontPersonMode,
            ),
          );
        });
      this.sheetContentEl
        .querySelector<HTMLInputElement>('#chk-devices')
        ?.addEventListener('change', (e) =>
          this.actions.onFrontDevicesChange(
            (e.target as HTMLInputElement).checked,
          ),
        );
    }

    if (state.activeTab === 'select') {
      this.sheetContentEl
        .querySelectorAll<HTMLButtonElement>('[data-standing-id]')
        .forEach((btn) => {
          btn.addEventListener('click', () =>
            this.actions.onSelectStandingZone(btn.dataset.standingId!),
          );
        });

      this.sheetContentEl
        .querySelector<HTMLInputElement>('#rng-st-entry')
        ?.addEventListener('input', (e) =>
          this.actions.onStandingEntryChange(
            Number((e.target as HTMLInputElement).value),
          ),
        );

      this.sheetContentEl
        .querySelector<HTMLInputElement>('#rng-st-density')
        ?.addEventListener('input', (e) =>
          this.actions.onStandingDensityChange(
            Number((e.target as HTMLInputElement).value),
          ),
        );

      this.sheetContentEl
        .querySelectorAll<HTMLButtonElement>('[data-seat-id]')
        .forEach((btn) => {
          btn.addEventListener('click', () =>
            this.actions.onJumpToSeat(btn.dataset.seatId!),
          );
        });

      this.sheetContentEl
        .querySelectorAll<HTMLButtonElement>('[data-focus-sec]')
        .forEach((btn) => {
          btn.addEventListener('click', () =>
            this.actions.onFocusSection(btn.dataset.focusSec!),
          );
        });

      this.sheetContentEl
        .querySelector('#btn-jump-seat')
        ?.addEventListener('click', () => {
          const sec =
            this.sheetContentEl.querySelector<HTMLSelectElement>('#jump-section')
              ?.value ?? '';
          const row =
            Number(
              this.sheetContentEl.querySelector<HTMLInputElement>('#jump-row')
                ?.value,
            ) || 1;
          const seatNum =
            Number(
              this.sheetContentEl.querySelector<HTMLInputElement>('#jump-seat')
                ?.value,
            ) || 1;
          if (sec) {
            this.actions.onJumpToSectionRowSeat(sec, row, seatNum);
          }
        });
    }
  }
}
