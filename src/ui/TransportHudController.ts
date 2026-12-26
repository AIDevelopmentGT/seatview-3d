import type { AppState } from '../state/store';
import type {
  Badge,
  TransportConfigDef,
  TransportLayout,
  TransportSeatInfo,
  VehicleMode,
} from '../transport/types';

export type GazePreset = 'forward' | 'window' | 'legroom' | 'reset';

export interface TransportHudActions {
  onSelectSeat: (code: string) => void;
  onQuickJump: (query: string) => void;
  onBackToOverview: () => void;
  onGaze: (preset: GazePreset) => void;
  onAdjustFov: (delta: number) => void;
  onSetFovPreset: (fov: number, label: string) => void;
}

type TransportSheetTab = 'seats' | 'specs';

const MODE_ACCENT: Record<VehicleMode, string> = {
  rail: '#4fa8ee',
  bus: '#48ba87',
  air: '#e5ae49',
};

const MODE_BADGE: Record<VehicleMode, string> = {
  rail: 'KTX',
  bus: 'BUS',
  air: 'AIR',
};

const MODE_TAB_LABEL: Record<VehicleMode, string> = {
  rail: 'KTX·SRT',
  bus: '고속버스',
  air: '비행기',
};

export function layoutLabelOf(config: TransportConfigDef): string {
  const blocks: string[] = [];
  for (const b of ['left', 'center', 'right'] as const) {
    const n = config.columns.filter((c) => c.block === b).length;
    if (n > 0) blocks.push(String(n));
  }
  return blocks.length >= 3 ? blocks.join('-') : blocks.join('+');
}

function quickPlaceholder(mode: VehicleMode): string {
  if (mode === 'rail') return '좌석 입력 예: 12A · 5D';
  if (mode === 'bus') return '좌석 번호 입력 예: 3 · 12 · 27';
  return '좌석 입력 예: 12A · 24F';
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export class TransportHudController {
  private infoEl: HTMLElement;
  private sheetEl: HTMLElement;
  private actions: TransportHudActions;

  private infoCollapsed = false;
  private sheetExpanded = false;
  private tab: TransportSheetTab = 'seats';
  private lastSheetKey = '';
  private lastState: AppState | null = null;
  private lastConfig: TransportConfigDef | null = null;
  private lastLayout: TransportLayout | null = null;
  private summaryEl!: HTMLElement;
  private toggleEl!: HTMLElement;
  private contentEl!: HTMLElement;

  constructor(
    infoEl: HTMLElement,
    sheetEl: HTMLElement,
    actions: TransportHudActions,
  ) {
    this.infoEl = infoEl;
    this.sheetEl = sheetEl;
    this.actions = actions;
    this.buildSheetShell();
  }

  private buildSheetShell(): void {
    this.sheetEl.innerHTML = `
      <button class="sheet-handle-bar" id="tsheet-handle" type="button">
        <span class="sheet-handle-summary" id="tsheet-summary"></span>
        <span class="sheet-handle-toggle" id="tsheet-toggle">좌석 선택 · 제원</span>
      </button>
      <div class="sheet-content collapsed" id="tsheet-content"></div>
    `;
    this.summaryEl = this.sheetEl.querySelector('#tsheet-summary')!;
    this.toggleEl = this.sheetEl.querySelector('#tsheet-toggle')!;
    this.contentEl = this.sheetEl.querySelector('#tsheet-content')!;
    this.sheetEl
      .querySelector('#tsheet-handle')
      ?.addEventListener('click', () => {
        this.sheetExpanded = !this.sheetExpanded;
        this.lastSheetKey = '';
        this.applySheetExpanded();
        if (this.sheetExpanded && this.lastState && this.lastConfig && this.lastLayout) {
          this.renderSheet(this.lastState, this.lastConfig, this.lastLayout);
        }
      });
  }

  private applySheetExpanded(): void {
    this.contentEl.classList.toggle('collapsed', !this.sheetExpanded);
    this.toggleEl.textContent = this.sheetExpanded ? '접기' : '좌석 선택 · 제원';
  }

  /** Open the seat-map / specs bottom sheet (called from the top bar). */
  public expandSheet(): void {
    this.sheetExpanded = true;
    this.lastSheetKey = '';
    this.applySheetExpanded();
    if (this.lastState && this.lastConfig && this.lastLayout) {
      this.renderSheet(this.lastState, this.lastConfig, this.lastLayout);
    }
  }

  public render(state: AppState, layout: TransportLayout | null): void {
    if (state.transportMode === 'concert') return;
    const config = state.transportConfig;
    if (!config || !layout) return;
    this.lastState = state;
    this.lastConfig = config;
    this.lastLayout = layout;

    this.renderInfoCard(state, config, layout);
    this.renderSheet(state, config, layout);
  }

  private collapseBtnHtml(): string {
    return `<button class="info-collapse-btn" id="btn-transport-info-collapse" type="button" aria-expanded="${this.infoCollapsed ? 'false' : 'true'}" aria-label="${this.infoCollapsed ? '시야 정보 펼치기' : '시야 정보 접기'}">${this.infoCollapsed ? '펼치기' : '접기'}</button>`;
  }

  private bindCollapseBtn(): void {
    this.infoEl
      .querySelector('#btn-transport-info-collapse')
      ?.addEventListener('click', () => {
        this.infoCollapsed = !this.infoCollapsed;
        this.infoEl.classList.toggle('collapsed', this.infoCollapsed);
        const btn = this.infoEl.querySelector<HTMLButtonElement>(
          '#btn-transport-info-collapse',
        );
        if (btn) {
          btn.textContent = this.infoCollapsed ? '펼치기' : '접기';
          btn.setAttribute('aria-expanded', this.infoCollapsed ? 'false' : 'true');
          btn.setAttribute(
            'aria-label',
            this.infoCollapsed ? '시야 정보 펼치기' : '시야 정보 접기',
          );
        }
      });
  }

  private bindQuickForm(): void {
    const form = this.infoEl.querySelector<HTMLFormElement>('#t-quick-form');
    const input = this.infoEl.querySelector<HTMLInputElement>('#t-quick-input');
    form?.addEventListener('submit', (e) => {
      e.preventDefault();
      const q = input?.value.trim() ?? '';
      if (q) this.actions.onQuickJump(q);
    });
  }

  private renderInfoCard(
    state: AppState,
    config: TransportConfigDef,
    layout: TransportLayout,
  ): void {
    this.infoEl.classList.toggle('collapsed', this.infoCollapsed);
    this.infoEl.classList.add('transport-info-card');

    const seat = state.transportSeat;
    const mode = config.mode;
    const accent = MODE_ACCENT[mode];

    if (!seat || state.viewMode !== 'first-person') {
      const seatCount = layout.seats.length;
      this.infoEl.innerHTML = `
        <div class="info-card-head">
          <div class="rank-badge transport-mode-badge">${MODE_BADGE[mode]}</div>
          <div class="info-title-block">
            <div class="info-kicker">
              <span class="grade-tag" style="background:${accent};">${MODE_TAB_LABEL[mode]}</span>
              <span>${escapeHtml(config.operator)}</span>
            </div>
            <div class="info-location">${escapeHtml(config.name)}</div>
          </div>
          ${this.collapseBtnHtml()}
        </div>
        <div class="info-verdict">${escapeHtml(config.configNote)}</div>
        <div class="metrics-grid">
          <div class="metric-cell"><span class="metric-label">3D 좌석</span><span class="metric-val">${seatCount}석</span></div>
          <div class="metric-cell"><span class="metric-label">피치</span><span class="metric-val">${config.pitchMm}mm</span></div>
          <div class="metric-cell"><span class="metric-label">좌석 폭</span><span class="metric-val">${config.widthMm}mm</span></div>
          <div class="metric-cell"><span class="metric-label">배열</span><span class="metric-val">${layoutLabelOf(config)}</span></div>
        </div>
        <form class="quick-jump-form" id="t-quick-form">
          <input id="t-quick-input" class="quick-jump-input" type="text" autocomplete="off" placeholder="${quickPlaceholder(mode)}" aria-label="좌석 번호 바로가기" />
          <button class="btn-primary quick-jump-btn" type="submit">이동</button>
        </form>
        <div class="transport-feature-list">
          ${config.features.map((f) => `<div class="transport-feature">${escapeHtml(f)}</div>`).join('')}
        </div>
        <div class="overview-hint">
          객실의 좌석을 클릭하거나 좌석 번호를 입력하면 1인칭 착석 시야로 이동합니다. 드래그로 고개를 돌리고, 휠·핀치로 배율(FOV)을 조절하세요.
        </div>
      `;
      this.bindCollapseBtn();
      this.bindQuickForm();
      return;
    }

    const directionChip =
      mode === 'rail'
        ? `<span class="transport-dir-chip ${seat.facing === -1 ? 'fwd' : 'back'}">${seat.directionLabel}</span>`
        : '';
    const locTitle =
      mode === 'bus'
        ? `${seat.code}번 좌석 · ${seat.sideLabel}`
        : `${seat.row}열 ${seat.colKey}석 · ${seat.sideLabel}`;

    const verdictParts: string[] = [seat.sideLabel];
    if (mode === 'rail') verdictParts.push(seat.directionLabel);
    verdictParts.push(seat.windowLabel);
    if (mode === 'air' && seat.overWing) verdictParts.push(seat.exitRow ? '비상구 열' : '날개 구간');
    const verdict = verdictParts.join(' · ');

    const windowCellLabel = seat.windowSided
      ? mode === 'air'
        ? '창문·날개'
        : '창문'
      : '자리';
    const windowCellVal = seat.windowSided ? seat.windowLabel : seat.sideLabel;

    const rows: Array<[string, string, string?]> = [];
    if (seat.windowSided) {
      rows.push(['창문', `${seat.windowLabel}`, seat.windowNote]);
    } else {
      rows.push(['자리', seat.sideLabel, seat.windowNote]);
    }
    if (mode === 'rail') {
      rows.push([
        '좌석 방향',
        seat.directionLabel,
        seat.facing === -1
          ? '열차 진행 방향과 같은 방향을 바라봅니다 (하행 기준).'
          : '열차 진행 방향의 반대를 바라봅니다 (하행 기준). 상행 열차에서는 반대로 표시됩니다.',
      ]);
    }
    rows.push(['콘센트', seat.outlet ? '있음' : '확인 필요', seat.outletNote]);
    rows.push(['테이블', seat.tableNote]);
    if (seat.exitRow) rows.push(['비상구 열', '오버윙 비상구', seat.exitNote]);
    if (mode === 'air') rows.push(['날개·엔진 시야', seat.overWing ? '날개 구간' : '날개 없음', seat.wingNote]);
    if (seat.bulkhead) rows.push(['벌크헤드', '앞벽 첫 열', seat.bulkheadNote]);
    if (seat.rearRow) rows.push(['뒷열', '맨 뒷열', seat.rearNote]);
    if (seat.nearLavatory || seat.nearGalley) {
      const items: string[] = [];
      if (seat.nearLavatory) items.push('화장실');
      if (seat.nearGalley) items.push('갤리');
      rows.push(['인접 시설', items.join(' · '), '소음·동선이 생길 수 있는 구역입니다.']);
    }
    if (mode === 'bus' && config.bus?.busStyle === 'premium') {
      rows.push(['프리미엄 편의', '쉘·커튼·모니터', '독립 쉘·옆좌석 가림 커튼·개별 모니터(AVOD)·테이블·독서등·USB/C타입·발받침']);
    }
    rows.push(['소음 구역', seat.noiseLabel]);

    const badgeHtml = seat.badges
      .map((b) => `<span class="transport-badge ${this.badgeTone(b)}">${escapeHtml(b.label)}</span>`)
      .join('');

    this.infoEl.innerHTML = `
      <div class="info-card-head">
        <div class="rank-badge transport-seat-badge">${escapeHtml(seat.code)}</div>
        <div class="info-title-block">
          <div class="info-kicker">
            <span class="grade-tag" style="background:${accent};">${escapeHtml(seat.seatClass)}</span>
            <span>${escapeHtml(config.shortName)}</span>
            ${directionChip}
          </div>
          <div class="info-location">${escapeHtml(locTitle)}</div>
        </div>
        ${this.collapseBtnHtml()}
      </div>
      <div class="info-verdict">${escapeHtml(verdict)}</div>
      <div class="transport-badges">${badgeHtml}</div>
      <div class="metrics-grid">
        <div class="metric-cell"><span class="metric-label">피치</span><span class="metric-val">${seat.pitchMm}mm</span></div>
        <div class="metric-cell"><span class="metric-label">좌석 폭</span><span class="metric-val">${seat.widthMm}mm</span></div>
        <div class="metric-cell"><span class="metric-label">방향</span><span class="metric-val">${mode === 'rail' ? seat.directionLabel : '정면'}</span></div>
        <div class="metric-cell"><span class="metric-label">${windowCellLabel}</span><span class="metric-val transport-metric-text">${escapeHtml(windowCellVal)}</span></div>
      </div>
      <div class="transport-detail-list">
        ${rows
          .map(
            ([k, v, note]) => `
          <div class="transport-detail-row">
            <span class="transport-detail-key">${escapeHtml(k)}</span>
            <span class="transport-detail-val"><strong>${escapeHtml(v)}</strong>${note ? ` ${escapeHtml(note)}` : ''}</span>
          </div>`,
          )
          .join('')}
      </div>
      <div class="lens-bar">
        <span class="lens-label">배율</span>
        <div class="lens-pills">
          <button class="lens-btn ${state.fovDeg >= 46 ? 'active' : ''}" data-tfov="54" data-tfov-lbl="맨눈 1x" type="button">맨눈 1x</button>
          <button class="lens-btn ${state.fovDeg < 46 && state.fovDeg > 20 ? 'active' : ''}" data-tfov="28" data-tfov-lbl="폰 3x 줌" type="button">폰 3x</button>
          <button class="lens-btn ${state.fovDeg <= 20 ? 'active' : ''}" data-tfov="15" data-tfov-lbl="쌍안경 8x" type="button">쌍안경 8x</button>
        </div>
        <span class="fov-chip">
          <button class="btn-ghost-xs" id="t-fov-minus" type="button">-</button>
          ${state.fovDeg}°
          <button class="btn-ghost-xs" id="t-fov-plus" type="button">+</button>
        </span>
      </div>
      <div class="gaze-bar">
        <span class="lens-label">시선</span>
        <div class="gaze-buttons">
          <button class="btn-ghost-xs" data-gaze="forward" type="button">${mode === 'air' ? '정면(기수)' : '정면(진행 방향)'}</button>
          <button class="btn-ghost-xs" data-gaze="window" type="button">창밖 보기</button>
          <button class="btn-ghost-xs" data-gaze="legroom" type="button">레그룸 보기</button>
        </div>
      </div>
      <div class="info-actions">
        <div class="transport-quick-form">
          <form class="quick-jump-form" id="t-quick-form">
            <input id="t-quick-input" class="quick-jump-input" type="text" autocomplete="off" placeholder="${quickPlaceholder(mode)}" aria-label="좌석 번호 바로가기" />
            <button class="btn-primary quick-jump-btn" type="submit">이동</button>
          </form>
        </div>
        <button class="btn-ghost-sm" id="t-back-overview" type="button">조감 복귀</button>
      </div>
    `;

    this.bindCollapseBtn();
    this.bindQuickForm();
    this.infoEl
      .querySelector('#t-back-overview')
      ?.addEventListener('click', () => this.actions.onBackToOverview());
    this.infoEl
      .querySelector('#t-fov-minus')
      ?.addEventListener('click', () => this.actions.onAdjustFov(-4));
    this.infoEl
      .querySelector('#t-fov-plus')
      ?.addEventListener('click', () => this.actions.onAdjustFov(4));
    this.infoEl
      .querySelectorAll<HTMLButtonElement>('[data-tfov]')
      .forEach((btn) => {
        btn.addEventListener('click', () =>
          this.actions.onSetFovPreset(
            Number(btn.dataset.tfov),
            btn.dataset.tfovLbl ?? '',
          ),
        );
      });
    this.infoEl
      .querySelectorAll<HTMLButtonElement>('[data-gaze]')
      .forEach((btn) => {
        btn.addEventListener('click', () =>
          this.actions.onGaze(btn.dataset.gaze as GazePreset),
        );
      });
  }

  private badgeTone(b: Badge): string {
    if (b.tone === 'good') return 'good';
    if (b.tone === 'warn') return 'warn';
    return 'neutral';
  }

  private renderSheet(
    state: AppState,
    config: TransportConfigDef,
    layout: TransportLayout,
  ): void {
    const seat = state.transportSeat;
    this.summaryEl.textContent = `${config.vehicle} · ${layout.seats.length}석 · 피치 ${config.pitchMm}mm${seat ? ` · 선택 ${seat.code}` : ''}`;
    this.applySheetExpanded();
    if (!this.sheetExpanded) return;

    const key = [
      config.id,
      this.tab,
      state.transportSeatCode ?? '',
      state.transportMode,
    ].join('|');
    if (key === this.lastSheetKey) return;
    this.lastSheetKey = key;

    const tabsHtml = `
      <div class="sheet-tabs transport-sheet-tabs">
        <button class="sheet-tab-btn ${this.tab === 'seats' ? 'active' : ''}" data-ttab="seats" type="button">좌석 선택</button>
        <button class="sheet-tab-btn ${this.tab === 'specs' ? 'active' : ''}" data-ttab="specs" type="button">제원 · 근거</button>
      </div>
    `;

    let body = '';
    if (this.tab === 'seats') {
      body = this.buildSeatPickerHtml(config, layout, state.transportSeatCode);
    } else {
      body = this.buildSpecsHtml(config, layout);
    }

    this.contentEl.innerHTML = tabsHtml + body;
    this.contentEl
      .querySelectorAll<HTMLButtonElement>('[data-ttab]')
      .forEach((btn) => {
        btn.addEventListener('click', () => {
          this.tab = btn.dataset.ttab as TransportSheetTab;
          this.lastSheetKey = '';
          this.renderSheet(state, config, layout);
        });
      });

    if (this.tab === 'seats') {
      const form = this.contentEl.querySelector<HTMLFormElement>('#ts-quick-form');
      const input = this.contentEl.querySelector<HTMLInputElement>('#ts-quick-input');
      form?.addEventListener('submit', (e) => {
        e.preventDefault();
        const q = input?.value.trim() ?? '';
        if (q) this.actions.onQuickJump(q);
      });
      this.contentEl
        .querySelectorAll<HTMLButtonElement>('[data-seat-code]')
        .forEach((btn) => {
          btn.addEventListener('click', () =>
            this.actions.onSelectSeat(btn.dataset.seatCode!),
          );
        });
    }
  }

  private buildSeatPickerHtml(
    config: TransportConfigDef,
    layout: TransportLayout,
    selectedCode: string | null,
  ): string {
    const mode = config.mode;
    // Derive canonical column slots from seat x positions
    const xs = Array.from(
      new Set(layout.seats.map((s) => Math.round(s.x * 100) / 100)),
    ).sort((a, b) => a - b);
    const slotIndex = new Map<number, number>();
    xs.forEach((x, i) => slotIndex.set(x, i));

    const rowsMap = new Map<number, TransportSeatInfo[]>();
    for (const s of layout.seats) {
      const arr = rowsMap.get(s.row) ?? [];
      arr.push(s);
      rowsMap.set(s.row, arr);
    }
    const rowNumbers = Array.from(rowsMap.keys()).sort((a, b) => a - b);

    const rowsHtml = rowNumbers
      .map((rowNum) => {
        const rowSeats = rowsMap.get(rowNum)!;
        const cells: string[] = [];
        for (let i = 0; i < xs.length; i++) cells.push('<span class="tseat-empty"></span>');
        for (const s of rowSeats) {
          const idx = slotIndex.get(Math.round(s.x * 100) / 100) ?? 0;
          const cls = [
            'tseat-btn',
            `side-${s.side}`,
            s.singleSeat ? 'single' : '',
            s.exitRow ? 'exit' : '',
            s.overWing && s.windowSided ? 'wing' : '',
            s.facing === 1 ? 'backward' : '',
            selectedCode === s.code ? 'active' : '',
          ]
            .filter(Boolean)
            .join(' ');
          const label = mode === 'bus' ? s.code : s.colKey;
          const dirMark = mode === 'rail' && s.facing === 1 ? '<span class="tseat-dir">역</span>' : '';
          cells[idx] = `<button class="${cls}" data-seat-code="${escapeHtml(s.code)}" type="button" title="${escapeHtml(`${s.code} · ${s.summary}`)}">${escapeHtml(label)}${dirMark}</button>`;
        }
        const rowLabel = mode === 'bus' ? `${rowNum}` : `${rowNum}열`;
        return `<div class="tseat-row"><span class="tseat-row-label">${rowLabel}</span>${cells.join('')}</div>`;
      })
      .join('');

    const legend = `
      <div class="legend-row transport-legend">
        <span><span class="dot-swatch" style="background:#4fa8ee;"></span>창가</span>
        ${config.columns.some((c) => c.kind === 'single') ? '<span><span class="dot-swatch" style="background:#48ba87;"></span>1인석</span>' : ''}
        <span><span class="dot-swatch" style="background:#8f9bad;"></span>통로·가운데</span>
        ${config.mode === 'air' ? '<span><span class="dot-swatch" style="background:#dc5e5a;"></span>비상구 열</span>' : ''}
        ${config.mode === 'air' ? '<span><span class="dot-swatch" style="background:#e5ae49;"></span>날개 구간</span>' : ''}
        ${config.mode === 'rail' ? '<span><span class="dot-swatch" style="background:#0b0d12;border:1px solid #9ea9bb;"></span>역 = 역방향</span>' : ''}
      </div>`;

    return `
      <div class="ctrl-group">
        <form class="quick-jump-form transport-sheet-quick" id="ts-quick-form">
          <input id="ts-quick-input" class="quick-jump-input" type="text" autocomplete="off" placeholder="${quickPlaceholder(mode)}" aria-label="좌석 번호 바로가기" />
          <button class="btn-primary quick-jump-btn" type="submit">이동</button>
        </form>
      </div>
      <div class="ctrl-group">
        <div class="ctrl-label-row">
          <span>좌석 배치도 (클릭해서 1인칭 시야로)</span>
          <strong>${layout.seats.length}석</strong>
        </div>
        <div class="tseat-grid" style="grid-template-columns: 34px repeat(${xs.length}, minmax(0, 1fr));">
          ${rowsHtml}
        </div>
      </div>
      ${legend}
    `;
  }

  private buildSpecsHtml(
    config: TransportConfigDef,
    layout: TransportLayout,
  ): string {
    const rows: Array<[string, string]> = [
      ['차량 · 기종', config.vehicle],
      ['3D 좌석 수', `${layout.seats.length}석 (대표 배열)`],
      ['배열', layoutLabelOf(config)],
      ['좌석 간격(피치)', `${config.pitchMm} mm`],
      ['좌석 폭', `${config.widthMm} mm`],
      ['리클라이닝', config.reclineLabel],
      ['데이터 기준', config.dataBasis],
    ];
    return `
      <div class="specs-note">
        <strong>${escapeHtml(config.name)}</strong><br/>
        ${escapeHtml(config.configNote)}
      </div>
      <table class="specs-table">
        <tbody>
          ${rows
            .map(
              ([k, v]) => `<tr><th>${escapeHtml(k)}</th><td>${escapeHtml(v)}</td></tr>`,
            )
            .join('')}
        </tbody>
      </table>
      <ul class="verified-list">
        ${config.notes.map((n) => `<li>${escapeHtml(n)}</li>`).join('')}
      </ul>
      <div class="specs-note">${escapeHtml(config.sourceNote)}</div>
      <div class="specs-note">
        비공식 3D 예상 시야입니다. 실제 차량·기종·항공사·운송사 사양과 좌석 배치가 다를 수 있으며, 예매처·운수사와 무관합니다.
      </div>
    `;
  }
}
