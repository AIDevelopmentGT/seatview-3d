import type {
  SeatGrade,
  SectionDefinition,
  TierDefinition,
  VenueDefinition,
  VenueType,
} from '../types/venue';
import {
  getCustomVenues,
  registerCustomVenue,
  removeCustomVenue,
} from '../data/registry';
import { validateVenueDefinition } from '../data/venueValidator';

interface TierDraft {
  id: string;
  name: string;
  floorElevation: number;
  riserHeight: number;
  treadDepth: number;
  railingHeight: number;
  railingType: 'bar' | 'glass-bar' | 'solid-wall';
  overhangY: number | null;
  sectionCount: number;
  angleSpanDeg: number;
  rowCount: number;
  seatsPerRow: number;
  defaultGrade: SeatGrade;
  innerRadiusOffset: number;
}

interface VenueBuilderDraft {
  id: string;
  name: string;
  shortName: string;
  type: VenueType;
  floorWidth: number;
  floorDepth: number;
  sourceUrl: string;
  estimationNote: string;
  tiers: TierDraft[];
}

export interface VenueCreatorCallbacks {
  onVenueRegistered: (venue: VenueDefinition) => void;
  onVenueDeleted: (venueId: string) => void;
  onToast: (message: string) => void;
}

function createArchetypeDraft(
  kind: 'livehall' | 'arena' | 'theater' | 'classical',
): VenueBuilderDraft {
  if (kind === 'classical') {
    return {
      id: 'lotte-concert-custom',
      name: '커스텀 클래식 콘서트홀 (2,000석)',
      shortName: '클래식홀',
      type: 'concert-hall',
      floorWidth: 32,
      floorDepth: 40,
      sourceUrl: 'https://www.sac.or.kr/',
      estimationNote: '빈야드/슈박스 클래식 전용 홀 파라미터 템플릿으로 생성된 모델입니다.',
      tiers: [
        {
          id: '1F',
          name: '1층 오케스트라',
          floorElevation: 0.4,
          riserHeight: 0.16,
          treadDepth: 0.92,
          railingHeight: 0,
          railingType: 'solid-wall',
          overhangY: 6.4,
          sectionCount: 5,
          angleSpanDeg: 68,
          rowCount: 19,
          seatsPerRow: 11,
          defaultGrade: 'VIP',
          innerRadiusOffset: 2.0,
        },
        {
          id: '2F',
          name: '2층 발코니',
          floorElevation: 6.6,
          riserHeight: 0.36,
          treadDepth: 0.9,
          railingHeight: 0.96,
          railingType: 'bar',
          overhangY: null,
          sectionCount: 5,
          angleSpanDeg: 66,
          rowCount: 10,
          seatsPerRow: 11,
          defaultGrade: 'R',
          innerRadiusOffset: 13.0,
        },
      ],
    };
  }
  if (kind === 'livehall') {
    return {
      id: 'olympic-hall-custom',
      name: '올림픽홀 (커스텀 템플릿)',
      shortName: '올림픽홀',
      type: 'arena',
      floorWidth: 30,
      floorDepth: 34,
      sourceUrl: 'https://www.ksponco.or.kr/',
      estimationNote: '소형 콘서트홀 파라미터 템플릿으로 생성된 근사 모델입니다.',
      tiers: [
        {
          id: '1F',
          name: '1층 스탠드',
          floorElevation: 1.4,
          riserHeight: 0.34,
          treadDepth: 0.86,
          railingHeight: 1.0,
          railingType: 'glass-bar',
          overhangY: 7.4,
          sectionCount: 7,
          angleSpanDeg: 180,
          rowCount: 11,
          seatsPerRow: 14,
          defaultGrade: 'R',
          innerRadiusOffset: 2.0,
        },
        {
          id: '2F',
          name: '2층 스탠드',
          floorElevation: 7.2,
          riserHeight: 0.44,
          treadDepth: 0.84,
          railingHeight: 1.08,
          railingType: 'bar',
          overhangY: null,
          sectionCount: 9,
          angleSpanDeg: 190,
          rowCount: 9,
          seatsPerRow: 13,
          defaultGrade: 'S',
          innerRadiusOffset: 10.5,
        },
      ],
    };
  }

  if (kind === 'theater') {
    return {
      id: 'sejong-custom',
      name: '커스텀 대극장 뮤지컬홀',
      shortName: '커스텀 대극장',
      type: 'theater',
      floorWidth: 26,
      floorDepth: 30,
      sourceUrl: 'https://example.com',
      estimationNote: '대극장 프로시니엄 파라미터 템플릿으로 생성된 모델입니다.',
      tiers: [
        {
          id: '1F',
          name: '1층 오케스트라',
          floorElevation: 0.4,
          riserHeight: 0.14,
          treadDepth: 0.9,
          railingHeight: 0,
          railingType: 'solid-wall',
          overhangY: 5.4,
          sectionCount: 3,
          angleSpanDeg: 54,
          rowCount: 20,
          seatsPerRow: 14,
          defaultGrade: 'VIP',
          innerRadiusOffset: 2.0,
        },
        {
          id: '2F',
          name: '2층 발코니',
          floorElevation: 5.8,
          riserHeight: 0.35,
          treadDepth: 0.88,
          railingHeight: 0.96,
          railingType: 'bar',
          overhangY: null,
          sectionCount: 3,
          angleSpanDeg: 52,
          rowCount: 12,
          seatsPerRow: 14,
          defaultGrade: 'R',
          innerRadiusOffset: 12.0,
        },
      ],
    };
  }

  return {
    id: 'custom-arena-10k',
    name: '커스텀 중형 아레나 (10,000석)',
    shortName: '중형 아레나',
    type: 'arena',
    floorWidth: 42,
    floorDepth: 50,
    sourceUrl: 'https://example.com',
    estimationNote: '중형 아레나 템플릿으로 생성된 근사 모델입니다.',
    tiers: [
      {
        id: '1F',
        name: '1층 스탠드',
        floorElevation: 1.6,
        riserHeight: 0.35,
        treadDepth: 0.86,
        railingHeight: 1.04,
        railingType: 'glass-bar',
        overhangY: 9.2,
        sectionCount: 13,
        angleSpanDeg: 230,
        rowCount: 14,
        seatsPerRow: 16,
        defaultGrade: 'VIP',
        innerRadiusOffset: 2.0,
      },
      {
        id: '2F',
        name: '2층 스탠드',
        floorElevation: 9.0,
        riserHeight: 0.46,
        treadDepth: 0.84,
        railingHeight: 1.08,
        railingType: 'bar',
        overhangY: null,
        sectionCount: 15,
        angleSpanDeg: 240,
        rowCount: 13,
        seatsPerRow: 15,
        defaultGrade: 'S',
        innerRadiusOffset: 13.0,
      },
    ],
  };
}

export class VenueCreatorTool {
  private modalEl: HTMLElement;
  private callbacks: VenueCreatorCallbacks;
  private isOpen = false;
  private draft: VenueBuilderDraft = createArchetypeDraft('livehall');
  private activeTab: 'builder' | 'import' = 'builder';
  private importErrors: string[] = [];

  constructor(callbacks: VenueCreatorCallbacks) {
    this.callbacks = callbacks;
    this.modalEl = document.createElement('div');
    this.modalEl.className = 'venue-modal-backdrop hidden';
    this.modalEl.id = 'venue-creator-modal';
    document.body.appendChild(this.modalEl);

    this.modalEl.addEventListener('click', (e) => {
      if (e.target === this.modalEl) this.close();
    });
  }

  public open(): void {
    this.isOpen = true;
    this.importErrors = [];
    this.modalEl.classList.remove('hidden');
    this.render();
  }

  public close(): void {
    this.isOpen = false;
    this.modalEl.classList.add('hidden');
  }

  private compileDraftToVenue(): VenueDefinition {
    const isTheater =
      this.draft.type === 'theater' || this.draft.type === 'concert-hall';
    const halfW = this.draft.floorWidth * 0.5;
    const halfD = this.draft.floorDepth * 0.5;
    const stageZ = isTheater ? -12 : -halfD * 0.72;
    const arcCenter: [number, number] = isTheater ? [0, -23] : [0, 0];

    let totalSeats = 0;
    let maxRadiusX = halfW + 14;
    let maxRadiusZ = halfD + 14;
    let maxHeight = 18;

    const tiers: TierDefinition[] = this.draft.tiers.map((td, tierIdx) => {
      const sections: SectionDefinition[] = [];
      const count = Math.max(1, Math.round(td.sectionCount));
      const gap = isTheater ? 2.0 : 1.4;
      const totalSpan = Math.max(24, Math.min(280, td.angleSpanDeg));
      const secSpan = (totalSpan - gap * (count - 1)) / count;
      const startBase = -totalSpan / 2;

      const baseRx = isTheater
        ? 16 + td.innerRadiusOffset
        : halfW + td.innerRadiusOffset;
      const baseRz = isTheater
        ? 16 + td.innerRadiusOffset
        : halfD + td.innerRadiusOffset;

      maxRadiusX = Math.max(maxRadiusX, baseRx + td.rowCount * td.treadDepth + 5);
      maxRadiusZ = Math.max(maxRadiusZ, baseRz + td.rowCount * td.treadDepth + 5);
      maxHeight = Math.max(
        maxHeight,
        td.floorElevation + td.rowCount * td.riserHeight + 10,
      );

      for (let i = 0; i < count; i++) {
        const a0 = Number((startBase + i * (secSpan + gap)).toFixed(1));
        const a1 = Number((a0 + secSpan).toFixed(1));
        const secLabel = isTheater
          ? `${td.id} ${String.fromCharCode(65 + (i % 26))}구역`
          : `${tierIdx * 20 + i + 1}구역`;
        const secId = isTheater
          ? `${td.id}-${String.fromCharCode(65 + (i % 26))}`
          : `C${tierIdx + 1}-${i + 1}`;

        totalSeats += td.rowCount * td.seatsPerRow;

        sections.push({
          id: secId,
          name: secLabel,
          center: arcCenter,
          innerRadiusX: Number(baseRx.toFixed(1)),
          innerRadiusZ: Number(baseRz.toFixed(1)),
          angleStartDeg: a0,
          angleEndDeg: a1,
          rowCount: td.rowCount,
          seatsPerRow: td.seatsPerRow,
          aisleAfterSeats:
            td.seatsPerRow >= 12 ? [Math.floor(td.seatsPerRow / 2)] : [],
          defaultGrade: td.defaultGrade,
          facingTarget: [0, stageZ],
        });
      }

      return {
        id: td.id,
        name: td.name,
        floorElevation: td.floorElevation,
        riserHeight: td.riserHeight,
        treadDepth: td.treadDepth,
        railingHeight: td.railingHeight,
        railingType: td.railingType,
        overhangY: td.overhangY,
        overhangStartRow: td.overhangY !== null ? Math.max(6, Math.round(td.rowCount * 0.72)) : null,
        sections,
      };
    });

    const standingCap = isTheater ? 0 : Math.round(this.draft.floorWidth * this.draft.floorDepth * 0.65);

    const slug =
      this.draft.id
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9-]+/g, '-')
        .replace(/^-+|-+$/g, '') || `custom-venue-${Date.now().toString().slice(-4)}`;

    return {
      $schema: '../venue.schema.json',
      id: slug,
      name: this.draft.name.trim() || '새 공연장',
      shortName: this.draft.shortName.trim() || this.draft.name.trim().slice(0, 8) || '커스텀',
      type: this.draft.type,
      capacity: totalSeats + standingCap,
      sourceUrl: this.draft.sourceUrl.trim() || 'https://example.com',
      isEstimated: true,
      dataUpdatedAt: new Date().toISOString().slice(0, 7),
      verifiedFacts: [
        `앱 내 공연장 빌더로 생성 (스탠드 ${totalSeats.toLocaleString()}석${standingCap > 0 ? ` + 플로어 약 ${standingCap.toLocaleString()}명` : ''})`,
      ],
      estimationNote:
        this.draft.estimationNote.trim() || '사용자 파라미터 기반 커스텀 생성 모델입니다.',
      stageReference: [0, Number(stageZ.toFixed(1))],
      floorBounds: {
        width: this.draft.floorWidth,
        depth: this.draft.floorDepth,
        center: [0, isTheater ? 2 : 0],
        shape: isTheater ? 'rectangle' : 'ellipse',
        calibrationAnchors: [
          { id: 'nw', label: '좌상단', world: [-(halfW - 2), -(halfD - 2)] },
          { id: 'ne', label: '우상단', world: [halfW - 2, -(halfD - 2)] },
          { id: 'se', label: '우하단', world: [halfW - 2, halfD - 2] },
          { id: 'sw', label: '좌하단', world: [-(halfW - 2), halfD - 2] },
        ],
      },
      architecture: {
        ceilingHeight: Math.round(maxHeight),
        wallRadiusX: Math.round(maxRadiusX),
        wallRadiusZ: Math.round(maxRadiusZ),
        roofStyle: isTheater ? 'theater' : 'arena',
      },
      tiers,
      photoSeatMarkers: [],
    };
  }

  private getEstimatedSeatCount(): number {
    return this.draft.tiers.reduce(
      (sum, t) => sum + t.sectionCount * t.rowCount * t.seatsPerRow,
      0,
    );
  }

  private downloadVenueJson(venue: VenueDefinition): void {
    const clean = { ...venue };
    delete clean.isCustom;
    const blob = new Blob([JSON.stringify(clean, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${venue.id}.json`;
    a.click();
    URL.revokeObjectURL(url);
    this.callbacks.onToast(
      `${venue.id}.json 저장됨 (src/data/venues/에 넣으면 영구 반영)`,
    );
  }

  private handleImportFile(file: File): void {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as VenueDefinition;
        const check = validateVenueDefinition(parsed);
        if (!check.valid) {
          this.importErrors = check.errors;
          this.render();
          return;
        }
        const res = registerCustomVenue(parsed);
        if (!res.ok || !res.venue) {
          this.importErrors = res.errors;
          this.render();
          return;
        }
        this.close();
        this.callbacks.onVenueRegistered(res.venue);
      } catch (err) {
        this.importErrors = [
          err instanceof Error ? err.message : 'JSON 형식이 올바르지 않습니다.',
        ];
        this.render();
      }
    };
    reader.readAsText(file);
  }

  private render(): void {
    if (!this.isOpen) return;
    const estSeats = this.getEstimatedSeatCount();
    const customList = getCustomVenues();

    const tiersHtml = this.draft.tiers
      .map(
        (t, idx) => `
      <div class="vc-tier-card">
        <div class="vc-tier-head">
          <strong>${t.id} · ${t.name} (${(t.sectionCount * t.rowCount * t.seatsPerRow).toLocaleString()}석)</strong>
          ${
            this.draft.tiers.length > 1
              ? `<button class="btn-ghost-xs" data-del-tier="${idx}" type="button">층 삭제</button>`
              : ''
          }
        </div>
        <div class="vc-grid-4">
          <label>층 코드 <input data-t="${idx}" data-k="id" type="text" value="${t.id}" /></label>
          <label>기준고(m) <input data-t="${idx}" data-k="floorElevation" type="number" step="0.2" value="${t.floorElevation}" /></label>
          <label>단차(m) <input data-t="${idx}" data-k="riserHeight" type="number" step="0.02" value="${t.riserHeight}" /></label>
          <label>난간(m) <input data-t="${idx}" data-k="railingHeight" type="number" step="0.05" value="${t.railingHeight}" /></label>
          <label>구역 수 <input data-t="${idx}" data-k="sectionCount" type="number" min="1" max="24" value="${t.sectionCount}" /></label>
          <label>열 수 <input data-t="${idx}" data-k="rowCount" type="number" min="2" max="30" value="${t.rowCount}" /></label>
          <label>열당 좌석 <input data-t="${idx}" data-k="seatsPerRow" type="number" min="4" max="30" value="${t.seatsPerRow}" /></label>
          <label>기본 등급
            <select data-t="${idx}" data-k="defaultGrade">
              <option value="VIP" ${t.defaultGrade === 'VIP' ? 'selected' : ''}>VIP</option>
              <option value="R" ${t.defaultGrade === 'R' ? 'selected' : ''}>R석</option>
              <option value="S" ${t.defaultGrade === 'S' ? 'selected' : ''}>S석</option>
              <option value="A" ${t.defaultGrade === 'A' ? 'selected' : ''}>A석</option>
            </select>
          </label>
        </div>
      </div>`,
      )
      .join('');

    const savedRows = customList
      .map(
        (v) => `
      <div class="bp-list-item">
        <span><strong>${v.name}</strong> (${v.id} · ${v.capacity.toLocaleString()}명)</span>
        <div style="display:flex;gap:4px;">
          <button class="btn-ghost-xs" data-open-custom="${v.id}" type="button">열기</button>
          <button class="btn-ghost-xs" data-export-custom="${v.id}" type="button">JSON</button>
          <button class="btn-ghost-xs" data-remove-custom="${v.id}" type="button">삭제</button>
        </div>
      </div>`,
      )
      .join('');

    this.modalEl.innerHTML = `
      <div class="venue-modal glass-surface">
        <div class="bp-header">
          <div>
            <div class="bp-kicker">EXTENSIBLE VENUE STUDIO</div>
            <div class="bp-title">새 공연장 추가 및 확장 관리</div>
          </div>
          <button class="btn-ghost-sm" id="vc-close" type="button">닫기</button>
        </div>

        <div class="seg-group">
          <button class="seg-btn ${this.activeTab === 'builder' ? 'active' : ''}" id="vc-tab-builder" type="button">파라미터 생성 빌더</button>
          <button class="seg-btn ${this.activeTab === 'import' ? 'active' : ''}" id="vc-tab-import" type="button">JSON 가져오기 · 관리 (${customList.length})</button>
        </div>

        ${
          this.activeTab === 'builder'
            ? `
        <div class="vc-body">
          <div class="vc-archetypes">
            <span class="bp-section-label">빠른 시작 템플릿</span>
            <div class="chip-grid">
              <button class="chip-btn" data-arch="livehall" type="button">소형 라이브홀 (올림픽홀급)</button>
              <button class="chip-btn" data-arch="arena" type="button">중형 아레나 (1만석급)</button>
              <button class="chip-btn" data-arch="theater" type="button">대극장 뮤지컬홀 (1.5천석급)</button>
              <button class="chip-btn" data-arch="classical" type="button">클래식 콘서트홀 (2천석급)</button>
            </div>
          </div>

          <div class="vc-grid-3">
            <label>공연장 정식 명칭 <input id="vc-name" type="text" value="${this.draft.name}" /></label>
            <label>짧은 표시명 <input id="vc-short" type="text" value="${this.draft.shortName}" /></label>
            <label>영문 ID (파일명) <input id="vc-id" type="text" value="${this.draft.id}" /></label>
            <label>공연장 유형
              <select id="vc-type">
                <option value="arena" ${this.draft.type === 'arena' ? 'selected' : ''}>아레나 (스탠딩 지원)</option>
                <option value="theater" ${this.draft.type === 'theater' ? 'selected' : ''}>대극장 (뮤지컬·연극)</option>
                <option value="concert-hall" ${this.draft.type === 'concert-hall' ? 'selected' : ''}>클래식 콘서트홀 (자연음향)</option>
              </select>
            </label>
            <label>플로어 가로 (m) <input id="vc-fw" type="number" min="12" max="120" value="${this.draft.floorWidth}" /></label>
            <label>플로어 세로 (m) <input id="vc-fd" type="number" min="12" max="120" value="${this.draft.floorDepth}" /></label>
          </div>

          <div class="vc-tiers-header">
            <span class="bp-section-label">층별 골조 설계 · 예상 스탠드 ${estSeats.toLocaleString()}석</span>
            ${
              this.draft.tiers.length < 4
                ? `<button class="btn-outline" id="vc-add-tier" type="button">+ 층 추가</button>`
                : ''
            }
          </div>
          <div class="vc-tiers-list">${tiersHtml}</div>
        </div>

        <div class="vc-footer">
          <button class="btn-outline" id="vc-download-json" type="button">venue.json 내보내기</button>
          <button class="btn-primary" id="vc-register" type="button">3D에 즉시 등록 & 열기</button>
        </div>`
            : `
        <div class="vc-body">
          <div class="vc-import-box">
            <div class="bp-section-label">외부 venue.json 파일 가져오기</div>
            <p class="specs-note">
              스키마(<code>src/data/venue.schema.json</code>)에 맞는 JSON 파일을 업로드하면 즉시 3D 공연장으로 등록되며, <code>src/data/venues/</code> 폴더에 파일만 넣어도 자동 탐색(<code>import.meta.glob</code>)으로 영구 반영됩니다.
            </p>
            <label class="btn-primary bp-file-btn" style="margin-top:8px;">
              venue.json 파일 선택
              <input type="file" id="vc-file-import" accept="application/json" hidden />
            </label>
            ${
              this.importErrors.length > 0
                ? `<div class="vc-error-box">${this.importErrors.join('<br/>')}</div>`
                : ''
            }
          </div>

          <div class="bp-section">
            <div class="bp-section-label">사용자 추가 공연장 목록 (${customList.length})</div>
            <div class="bp-list">
              ${savedRows || '<div class="bp-meta">아직 추가된 커스텀 공연장이 없습니다.</div>'}
            </div>
          </div>
        </div>`
        }
      </div>
    `;

    this.bindEvents();
  }

  private bindEvents(): void {
    this.modalEl
      .querySelector('#vc-close')
      ?.addEventListener('click', () => this.close());

    this.modalEl
      .querySelector('#vc-tab-builder')
      ?.addEventListener('click', () => {
        this.activeTab = 'builder';
        this.render();
      });

    this.modalEl
      .querySelector('#vc-tab-import')
      ?.addEventListener('click', () => {
        this.activeTab = 'import';
        this.render();
      });

    this.modalEl
      .querySelectorAll<HTMLButtonElement>('[data-arch]')
      .forEach((btn) => {
        btn.addEventListener('click', () => {
          this.draft = createArchetypeDraft(
            btn.dataset.arch as 'livehall' | 'arena' | 'theater' | 'classical',
          );
          this.render();
        });
      });

    const bindInput = (id: string, cb: (v: string) => void) => {
      this.modalEl.querySelector<HTMLInputElement | HTMLSelectElement>(`#${id}`)?.addEventListener('change', (e) => {
        cb((e.target as HTMLInputElement).value);
        this.render();
      });
    };

    bindInput('vc-name', (v) => (this.draft.name = v));
    bindInput('vc-short', (v) => (this.draft.shortName = v));
    bindInput('vc-id', (v) => (this.draft.id = v));
    bindInput('vc-type', (v) => (this.draft.type = v as VenueType));
    bindInput('vc-fw', (v) => (this.draft.floorWidth = Math.max(12, Number(v) || 30)));
    bindInput('vc-fd', (v) => (this.draft.floorDepth = Math.max(12, Number(v) || 34)));

    this.modalEl
      .querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-t]')
      .forEach((el) => {
        el.addEventListener('change', () => {
          const idx = Number(el.dataset.t);
          const key = el.dataset.k as keyof TierDraft;
          const tier = this.draft.tiers[idx];
          if (!tier) return;
          if (key === 'id' || key === 'name' || key === 'defaultGrade') {
            (tier[key] as string) = el.value;
          } else {
            (tier[key] as number) = Number(el.value) || 0;
          }
          this.render();
        });
      });

    this.modalEl.querySelector('#vc-add-tier')?.addEventListener('click', () => {
      const n = this.draft.tiers.length + 1;
      const prev = this.draft.tiers[this.draft.tiers.length - 1];
      this.draft.tiers.push({
        ...prev,
        id: `${n}F`,
        name: `${n}층 스탠드`,
        floorElevation: Number((prev.floorElevation + 7.2).toFixed(1)),
        riserHeight: Number(Math.min(0.56, prev.riserHeight + 0.08).toFixed(2)),
        railingHeight: 1.08,
        railingType: 'bar',
        overhangY: null,
        innerRadiusOffset: prev.innerRadiusOffset + 9.5,
        defaultGrade: n >= 3 ? 'A' : 'S',
      });
      this.render();
    });

    this.modalEl
      .querySelectorAll<HTMLButtonElement>('[data-del-tier]')
      .forEach((btn) => {
        btn.addEventListener('click', () => {
          const idx = Number(btn.dataset.delTier);
          this.draft.tiers.splice(idx, 1);
          this.render();
        });
      });

    this.modalEl
      .querySelector('#vc-download-json')
      ?.addEventListener('click', () => {
        const venue = this.compileDraftToVenue();
        this.downloadVenueJson(venue);
      });

    this.modalEl
      .querySelector('#vc-register')
      ?.addEventListener('click', () => {
        const venue = this.compileDraftToVenue();
        const res = registerCustomVenue(venue);
        if (!res.ok || !res.venue) {
          this.callbacks.onToast(res.errors[0] ?? '등록 오류');
          return;
        }
        this.close();
        this.callbacks.onVenueRegistered(res.venue);
      });

    this.modalEl
      .querySelector<HTMLInputElement>('#vc-file-import')
      ?.addEventListener('change', (e) => {
        const file = (e.target as HTMLInputElement).files?.[0];
        if (file) this.handleImportFile(file);
      });

    this.modalEl
      .querySelectorAll<HTMLButtonElement>('[data-open-custom]')
      .forEach((btn) => {
        btn.addEventListener('click', () => {
          const v = getCustomVenues().find(
            (c) => c.id === btn.dataset.openCustom,
          );
          if (v) {
            this.close();
            this.callbacks.onVenueRegistered(v);
          }
        });
      });

    this.modalEl
      .querySelectorAll<HTMLButtonElement>('[data-export-custom]')
      .forEach((btn) => {
        btn.addEventListener('click', () => {
          const v = getCustomVenues().find(
            (c) => c.id === btn.dataset.exportCustom,
          );
          if (v) this.downloadVenueJson(v);
        });
      });

    this.modalEl
      .querySelectorAll<HTMLButtonElement>('[data-remove-custom]')
      .forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = btn.dataset.removeCustom!;
          if (removeCustomVenue(id)) {
            this.callbacks.onVenueDeleted(id);
            this.render();
          }
        });
      });
  }
}
