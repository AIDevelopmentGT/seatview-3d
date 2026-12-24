import type {
  ConcertPreset,
  ExtendedStageConfig,
  Polygon2D,
  StandingZoneConfig,
} from '../types/concert';
import type { SeatGrade, Vec2, VenueDefinition } from '../types/venue';
import type { CameraController } from '../engine/CameraController';
import { computePolygonArea } from '../engine/StandingEngine';

type DrawTargetType = 'standing' | 'mainStage' | 'extendedStage' | 'fohBooth';

interface CalibrationTransform {
  offsetX: number; // world meters
  offsetZ: number; // world meters
  scaleWorldWidth: number; // total image width in meters
  rotationDeg: number;
  opacity: number;
}

export interface BlueprintToolCallbacks {
  onApplyConcert: (concert: ConcertPreset) => void;
  onClose: () => void;
  onToast: (message: string) => void;
}

export class PngBlueprintTool {
  private container: HTMLElement;
  private cameraController: CameraController;
  private callbacks: BlueprintToolCallbacks;

  private venue!: VenueDefinition;
  private draftConcert!: ConcertPreset;
  private isOpen = false;

  private image: HTMLImageElement | null = null;
  private imageLabel = '업로드된 이미지 없음';
  private transform: CalibrationTransform = {
    offsetX: 0,
    offsetZ: 0,
    scaleWorldWidth: 72,
    rotationDeg: 0,
    opacity: 0.56,
  };

  // Interactive 4-point calibration handles (in world meters, initialized from venue anchors)
  private anchorHandles: [Vec2, Vec2, Vec2, Vec2] = [
    [-22, -23],
    [22, -23],
    [22, 24],
    [-22, 24],
  ];
  private draggingHandleIdx: number | null = null;

  // Polygon drawing state
  private drawMode: 'calibrate' | 'draw' = 'calibrate';
  private targetType: DrawTargetType = 'standing';
  private activeVertices: Vec2[] = [];
  private standingCode = 'E';
  private standingCapacity = 600;
  private standingGrade: SeatGrade = 'VIP';
  private standingFenceEdgeIdx = 0;
  private stageHeight = 1.6;
  private extName = '커스텀 돌출무대';

  private overlayCanvas!: HTMLCanvasElement;
  private ctx!: CanvasRenderingContext2D;
  private panelEl!: HTMLElement;

  constructor(
    container: HTMLElement,
    cameraController: CameraController,
    callbacks: BlueprintToolCallbacks,
  ) {
    this.container = container;
    this.cameraController = cameraController;
    this.callbacks = callbacks;
    this.buildDom();
  }

  private buildDom(): void {
    this.container.innerHTML = '';

    this.overlayCanvas = document.createElement('canvas');
    this.overlayCanvas.className = 'blueprint-canvas';
    this.container.appendChild(this.overlayCanvas);
    const context = this.overlayCanvas.getContext('2d');
    if (!context) {
      throw new Error('Could not initialize 2D context for PNG blueprint mapper');
    }
    this.ctx = context;

    this.panelEl = document.createElement('aside');
    this.panelEl.className = 'blueprint-panel';
    this.container.appendChild(this.panelEl);

    this.overlayCanvas.addEventListener('pointerdown', this.onCanvasPointerDown);
    window.addEventListener('pointermove', this.onCanvasPointerMove);
    window.addEventListener('pointerup', this.onCanvasPointerUp);
    this.overlayCanvas.addEventListener('dblclick', this.onCanvasDoubleClick);
  }

  public open(venue: VenueDefinition, currentConcert: ConcertPreset): void {
    this.venue = venue;
    this.draftConcert = JSON.parse(JSON.stringify(currentConcert)) as ConcertPreset;
    this.isOpen = true;
    this.activeVertices = [];
    this.resetCalibrationToVenue();

    this.container.classList.remove('hidden');
    this.resizeCanvas();
    this.renderPanel();
    this.redraw();
  }

  public close(): void {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.draggingHandleIdx = null;
    this.activeVertices = [];
    this.container.classList.add('hidden');
  }

  public isActive(): boolean {
    return this.isOpen;
  }

  public resizeCanvas(): void {
    if (!this.isOpen) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.overlayCanvas.width = Math.round(w * dpr);
    this.overlayCanvas.height = Math.round(h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.redraw();
  }

  private resetCalibrationToVenue(): void {
    const anchors = this.venue.floorBounds.calibrationAnchors;
    this.anchorHandles = [
      [...anchors[0].world],
      [...anchors[1].world],
      [...anchors[2].world],
      [...anchors[3].world],
    ];
    this.transform = {
      offsetX: this.venue.floorBounds.center[0],
      offsetZ: this.venue.floorBounds.center[1],
      scaleWorldWidth: Math.max(36, this.venue.floorBounds.width * 1.45),
      rotationDeg: 0,
      opacity: 0.56,
    };
  }

  private syncTransformFromAnchors(): void {
    const [nw, ne, se, sw] = this.anchorHandles;
    const cx = (nw[0] + ne[0] + se[0] + sw[0]) / 4;
    const cz = (nw[1] + ne[1] + se[1] + sw[1]) / 4;
    const topWidth = Math.hypot(ne[0] - nw[0], ne[1] - nw[1]);
    const botWidth = Math.hypot(se[0] - sw[0], se[1] - sw[1]);
    const avgWidth = Math.max(10, (topWidth + botWidth) / 2);
    const rotRad = Math.atan2(ne[1] - nw[1], ne[0] - nw[0]);

    this.transform.offsetX = Number(cx.toFixed(2));
    this.transform.offsetZ = Number(cz.toFixed(2));
    this.transform.scaleWorldWidth = Number((avgWidth * 1.45).toFixed(2));
    this.transform.rotationDeg = Number(((rotRad * 180) / Math.PI).toFixed(1));
  }

  private syncAnchorsFromTransform(): void {
    const halfW = (this.transform.scaleWorldWidth / 1.45) * 0.5;
    const aspect =
      this.venue.floorBounds.depth / Math.max(1, this.venue.floorBounds.width);
    const halfH = halfW * aspect;
    const rad = (this.transform.rotationDeg * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const corners: Vec2[] = [
      [-halfW, -halfH],
      [halfW, -halfH],
      [halfW, halfH],
      [-halfW, halfH],
    ];
    this.anchorHandles = corners.map(([lx, lz]) => [
      this.transform.offsetX + lx * cos - lz * sin,
      this.transform.offsetZ + lx * sin + lz * cos,
    ]) as [Vec2, Vec2, Vec2, Vec2];
  }

  public redraw(): void {
    if (!this.isOpen) return;
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    const ctx = this.ctx;
    ctx.clearRect(0, 0, w, h);

    // 1. Draw calibrated uploaded PNG image on top of 2D ortho plan
    if (this.image) {
      const centerScr = this.cameraController.projectWorldToScreen(
        this.transform.offsetX,
        this.transform.offsetZ,
      );
      const rightScr = this.cameraController.projectWorldToScreen(
        this.transform.offsetX + this.transform.scaleWorldWidth * 0.5,
        this.transform.offsetZ,
      );
      const halfPxW = Math.hypot(
        rightScr.x - centerScr.x,
        rightScr.y - centerScr.y,
      );
      const drawW = halfPxW * 2;
      const imgAspect = this.image.naturalHeight / Math.max(1, this.image.naturalWidth);
      const drawH = drawW * imgAspect;

      ctx.save();
      ctx.globalAlpha = this.transform.opacity;
      ctx.translate(centerScr.x, centerScr.y);
      ctx.rotate((this.transform.rotationDeg * Math.PI) / 180);
      ctx.drawImage(this.image, -drawW / 2, -drawH / 2, drawW, drawH);
      ctx.restore();
    }

    // 2. Draw venue fixed calibration anchor reference frame
    const refAnchors = this.venue.floorBounds.calibrationAnchors;
    ctx.save();
    ctx.strokeStyle = 'rgba(59, 158, 229, 0.72)';
    ctx.lineWidth = 1.25;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    refAnchors.forEach((a, idx) => {
      const s = this.cameraController.projectWorldToScreen(a.world[0], a.world[1]);
      if (idx === 0) ctx.moveTo(s.x, s.y);
      else ctx.lineTo(s.x, s.y);
    });
    ctx.closePath();
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    // 3. Draw existing draft polygons (stages, FOH, standing zones)
    this.drawPolygonOverlay(
      this.draftConcert.mainStage.polygon,
      'rgba(229, 169, 59, 0.22)',
      '#E5A93B',
      'MAIN STAGE',
    );
    for (const ext of this.draftConcert.extendedStages) {
      this.drawPolygonOverlay(
        ext.polygon,
        'rgba(229, 169, 59, 0.14)',
        '#C69948',
        ext.name,
      );
    }
    if (this.draftConcert.fohBooth) {
      this.drawPolygonOverlay(
        this.draftConcert.fohBooth.polygon,
        'rgba(142, 153, 168, 0.25)',
        '#8E99A8',
        this.draftConcert.fohBooth.label,
      );
    }
    for (const z of this.draftConcert.standingZones) {
      const area = computePolygonArea(z.polygon);
      this.drawPolygonOverlay(
        z.polygon,
        'rgba(67, 181, 129, 0.20)',
        '#43B581',
        `${z.code} (${z.capacity}명 · ${area.toFixed(0)}m²)`,
        z.fenceEdges,
      );
    }

    // 4. Draw 4 draggable calibration handles in calibrate mode
    if (this.drawMode === 'calibrate') {
      ctx.save();
      ctx.strokeStyle = '#E5A93B';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      this.anchorHandles.forEach((pt, idx) => {
        const s = this.cameraController.projectWorldToScreen(pt[0], pt[1]);
        if (idx === 0) ctx.moveTo(s.x, s.y);
        else ctx.lineTo(s.x, s.y);
      });
      ctx.closePath();
      ctx.stroke();

      const labels = ['NW', 'NE', 'SE', 'SW'];
      this.anchorHandles.forEach((pt, idx) => {
        const s = this.cameraController.projectWorldToScreen(pt[0], pt[1]);
        ctx.fillStyle = '#0B0D12';
        ctx.beginPath();
        ctx.arc(s.x, s.y, 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#E5A93B';
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.fillStyle = '#F5F7FA';
        ctx.font = '700 9px Pretendard, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(labels[idx], s.x, s.y);
      });
      ctx.restore();
    }

    // 5. Draw active polygon being sketched
    if (this.activeVertices.length > 0) {
      ctx.save();
      ctx.strokeStyle = '#FFFFFF';
      ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      this.activeVertices.forEach((pt, i) => {
        const s = this.cameraController.projectWorldToScreen(pt[0], pt[1]);
        if (i === 0) ctx.moveTo(s.x, s.y);
        else ctx.lineTo(s.x, s.y);
      });
      if (this.activeVertices.length >= 3) {
        ctx.closePath();
        ctx.fill();
      }
      ctx.stroke();

      this.activeVertices.forEach((pt, i) => {
        const s = this.cameraController.projectWorldToScreen(pt[0], pt[1]);
        ctx.fillStyle = i === 0 ? '#E5A93B' : '#FFFFFF';
        ctx.beginPath();
        ctx.arc(s.x, s.y, 5, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#E6ECF5';
        ctx.font = '600 10px Pretendard, sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(
          `P${i} (${pt[0].toFixed(1)}, ${pt[1].toFixed(1)})`,
          s.x + 8,
          s.y - 6,
        );
      });
      ctx.restore();
    }
  }

  private drawPolygonOverlay(
    poly: Polygon2D,
    fill: string,
    stroke: string,
    label: string,
    fenceEdges?: [number, number][],
  ): void {
    if (poly.length < 3) return;
    const ctx = this.ctx;
    ctx.save();
    ctx.fillStyle = fill;
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1.5;

    let sx = 0;
    let sy = 0;
    ctx.beginPath();
    poly.forEach((pt, i) => {
      const scr = this.cameraController.projectWorldToScreen(pt[0], pt[1]);
      sx += scr.x;
      sy += scr.y;
      if (i === 0) ctx.moveTo(scr.x, scr.y);
      else ctx.lineTo(scr.x, scr.y);
    });
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    if (fenceEdges) {
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 3;
      for (const [i0, i1] of fenceEdges) {
        const a = poly[i0 % poly.length];
        const b = poly[i1 % poly.length];
        if (!a || !b) continue;
        const sa = this.cameraController.projectWorldToScreen(a[0], a[1]);
        const sb = this.cameraController.projectWorldToScreen(b[0], b[1]);
        ctx.beginPath();
        ctx.moveTo(sa.x, sa.y);
        ctx.lineTo(sb.x, sb.y);
        ctx.stroke();
      }
    }

    ctx.fillStyle = '#F3F6FA';
    ctx.font = '700 11px Pretendard, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, sx / poly.length, sy / poly.length);
    ctx.restore();
  }

  private onCanvasPointerDown = (e: PointerEvent): void => {
    if (!this.isOpen) return;
    const rect = this.overlayCanvas.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;

    if (this.drawMode === 'calibrate') {
      for (let i = 0; i < this.anchorHandles.length; i++) {
        const s = this.cameraController.projectWorldToScreen(
          this.anchorHandles[i][0],
          this.anchorHandles[i][1],
        );
        if (Math.hypot(px - s.x, py - s.y) <= 16) {
          this.draggingHandleIdx = i;
          this.overlayCanvas.setPointerCapture(e.pointerId);
          return;
        }
      }
      return;
    }

    if (this.drawMode === 'draw') {
      const [wx, wz] = this.cameraController.unprojectScreenToWorld(px, py);
      this.activeVertices.push([
        Number(wx.toFixed(2)),
        Number(wz.toFixed(2)),
      ]);
      this.renderPanel();
      this.redraw();
    }
  };

  private onCanvasPointerMove = (e: PointerEvent): void => {
    if (!this.isOpen || this.draggingHandleIdx === null) return;
    const rect = this.overlayCanvas.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    const [wx, wz] = this.cameraController.unprojectScreenToWorld(px, py);
    this.anchorHandles[this.draggingHandleIdx] = [
      Number(wx.toFixed(2)),
      Number(wz.toFixed(2)),
    ];
    this.syncTransformFromAnchors();
    this.updateCalibrationSliders();
    this.redraw();
  };

  private onCanvasPointerUp = (): void => {
    this.draggingHandleIdx = null;
  };

  private onCanvasDoubleClick = (): void => {
    if (!this.isOpen || this.drawMode !== 'draw') return;
    if (this.activeVertices.length >= 3) {
      this.commitActivePolygon();
    }
  };

  private commitActivePolygon(): void {
    if (this.activeVertices.length < 3) {
      this.callbacks.onToast('폴리곤을 생성하려면 최소 3개 꼭짓점을 클릭하세요.');
      return;
    }
    const poly: Polygon2D = this.activeVertices.map(([x, z]) => [x, z]);
    let cx = 0;
    let cz = 0;
    for (const [x, z] of poly) {
      cx += x;
      cz += z;
    }
    cx /= poly.length;
    cz /= poly.length;

    if (this.targetType === 'mainStage') {
      this.draftConcert.mainStage = {
        ...this.draftConcert.mainStage,
        polygon: poly,
        height: this.stageHeight,
        performerPoint: [Number(cx.toFixed(2)), Number(cz.toFixed(2))],
      };
      this.callbacks.onToast('본무대 폴리곤이 갱신되었습니다.');
    } else if (this.targetType === 'extendedStage') {
      const ext: ExtendedStageConfig = {
        id: `custom-ext-${Date.now()}`,
        name: this.extName.trim() || '돌출무대',
        polygon: poly,
        height: this.stageHeight,
        performerPoint: [Number(cx.toFixed(2)), Number(cz.toFixed(2))],
      };
      this.draftConcert.extendedStages.push(ext);
      this.callbacks.onToast(`${ext.name} 폴리곤이 추가되었습니다.`);
    } else if (this.targetType === 'fohBooth') {
      this.draftConcert.fohBooth = {
        polygon: poly,
        height: Math.max(1.5, this.stageHeight),
        label: 'FOH 콘솔',
      };
      this.callbacks.onToast('FOH 콘솔 폴리곤이 갱신되었습니다.');
    } else {
      const code = this.standingCode.trim().toUpperCase() || 'X';
      const edgeIdx = Math.max(0, Math.min(poly.length - 1, this.standingFenceEdgeIdx));
      const zone: StandingZoneConfig = {
        id: `STAND-${code}-${Date.now().toString().slice(-3)}`,
        code,
        name: `스탠딩 ${code}구역`,
        polygon: poly,
        fenceEdges: [[edgeIdx, (edgeIdx + 1) % poly.length]],
        capacity: Math.max(20, Math.round(this.standingCapacity)),
        grade: this.standingGrade,
      };
      this.draftConcert.standingZones.push(zone);
      // Auto-advance next zone code letter
      if (code.length === 1 && code >= 'A' && code < 'Z') {
        this.standingCode = String.fromCharCode(code.charCodeAt(0) + 1);
      }
      this.callbacks.onToast(
        `${zone.name} (${computePolygonArea(poly).toFixed(1)}m²) 추가됨`,
      );
    }

    this.activeVertices = [];
    this.renderPanel();
    this.redraw();
  }

  private generateBuiltInSamplePng(): void {
    const c = document.createElement('canvas');
    c.width = 800;
    c.height = 900;
    const g = c.getContext('2d');
    if (!g) return;
    g.fillStyle = '#151B26';
    g.fillRect(0, 0, 800, 900);
    g.strokeStyle = '#4B5B75';
    g.lineWidth = 4;
    g.beginPath();
    g.ellipse(400, 450, 340, 390, 0, 0, Math.PI * 2);
    g.stroke();

    // Sample stage
    g.fillStyle = '#33415C';
    g.fillRect(220, 120, 360, 110);
    g.fillRect(368, 230, 64, 210);
    g.fillRect(275, 430, 250, 65);
    g.fillStyle = '#F1F5F9';
    g.font = '700 22px sans-serif';
    g.textAlign = 'center';
    g.fillText('STAGE', 400, 182);

    // Sample standing zones
    g.strokeStyle = '#43B581';
    g.lineWidth = 3;
    g.strokeRect(195, 250, 160, 170);
    g.strokeRect(445, 250, 160, 170);
    g.strokeRect(215, 515, 175, 145);
    g.strokeRect(410, 515, 175, 145);
    g.fillStyle = '#43B581';
    g.fillText('A', 275, 340);
    g.fillText('B', 525, 340);
    g.fillText('C', 302, 592);
    g.fillText('D', 498, 592);

    const img = new Image();
    img.onload = () => {
      this.image = img;
      this.imageLabel = '샘플 배치도 (800x900 PNG)';
      this.renderPanel();
      this.redraw();
      this.callbacks.onToast('샘플 티켓팅 배치도 PNG가 로드되었습니다.');
    };
    img.src = c.toDataURL('image/png');
  }

  private handleImageUpload(file: File): void {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        this.image = img;
        this.imageLabel = `${file.name} (${img.naturalWidth}x${img.naturalHeight})`;
        this.renderPanel();
        this.redraw();
        this.callbacks.onToast('배치도 이미지가 오버레이에 로드되었습니다.');
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  }

  private exportConcertJson(): void {
    const payload = JSON.stringify(this.draftConcert, null, 2);
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `concert-${this.venue.id}-custom.json`;
    a.click();
    URL.revokeObjectURL(url);
    this.callbacks.onToast('concert.json 파일을 내보냈습니다.');
  }

  private importConcertJson(file: File): void {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as ConcertPreset;
        if (!parsed.mainStage || !Array.isArray(parsed.standingZones)) {
          throw new Error('유효한 concert.json 스키마가 아닙니다.');
        }
        parsed.venueId = this.venue.id;
        this.draftConcert = parsed;
        this.renderPanel();
        this.redraw();
        this.callbacks.onToast('JSON 배치를 불러왔습니다. 3D 적용을 눌러 반영하세요.');
      } catch (err) {
        this.callbacks.onToast(
          err instanceof Error ? err.message : 'JSON 파싱 실패',
        );
      }
    };
    reader.readAsText(file);
  }

  private updateCalibrationSliders(): void {
    const map: Record<string, number> = {
      'bp-off-x': this.transform.offsetX,
      'bp-off-z': this.transform.offsetZ,
      'bp-scale': this.transform.scaleWorldWidth,
      'bp-rot': this.transform.rotationDeg,
      'bp-alpha': Math.round(this.transform.opacity * 100),
    };
    for (const [id, val] of Object.entries(map)) {
      const input = this.panelEl.querySelector<HTMLInputElement>(`#${id}`);
      const label = this.panelEl.querySelector<HTMLElement>(`#${id}-val`);
      if (input) input.value = String(val);
      if (label) label.textContent = String(val);
    }
  }

  private renderPanel(): void {
    const standingRows = this.draftConcert.standingZones
      .map(
        (z, i) => `
      <div class="bp-list-item">
        <span>${z.name} · ${z.capacity}명 · ${computePolygonArea(z.polygon).toFixed(0)}m²</span>
        <button class="btn-ghost-xs" data-del-standing="${i}">삭제</button>
      </div>`,
      )
      .join('');

    const extRows = this.draftConcert.extendedStages
      .map(
        (e, i) => `
      <div class="bp-list-item">
        <span>${e.name} (H ${e.height}m)</span>
        <button class="btn-ghost-xs" data-del-ext="${i}">삭제</button>
      </div>`,
      )
      .join('');

    this.panelEl.innerHTML = `
      <div class="bp-header">
        <div>
          <div class="bp-kicker">PNG TO 3D BLUEPRINT MAPPER</div>
          <div class="bp-title">배치도 PNG 매퍼 · ${this.venue.shortName}</div>
        </div>
        <button class="btn-ghost-sm" id="bp-close">닫기</button>
      </div>

      <div class="bp-section">
        <div class="bp-section-label">1. 배치도 PNG/JPG 업로드</div>
        <div class="bp-row">
          <label class="btn-outline bp-file-btn">
            이미지 선택
            <input type="file" id="bp-file-input" accept="image/png,image/jpeg,image/webp" hidden />
          </label>
          <button class="btn-outline" id="bp-load-sample">샘플 PNG 로드</button>
        </div>
        <div class="bp-meta">${this.imageLabel}</div>
      </div>

      <div class="bp-section">
        <div class="bp-section-label">2. 작업 모드</div>
        <div class="seg-group">
          <button class="seg-btn ${this.drawMode === 'calibrate' ? 'active' : ''}" id="bp-mode-cal">정합(4점/슬라이더)</button>
          <button class="seg-btn ${this.drawMode === 'draw' ? 'active' : ''}" id="bp-mode-draw">폴리곤 추출</button>
        </div>
      </div>

      ${
        this.drawMode === 'calibrate'
          ? `
      <div class="bp-section">
        <div class="bp-section-label">오버레이 정합 (NW·NE·SE·SW 핸들 드래그 가능)</div>
        <div class="bp-slider-row">
          <span>X 이동 (m)</span>
          <input id="bp-off-x" type="range" min="-40" max="40" step="0.5" value="${this.transform.offsetX}" />
          <span id="bp-off-x-val">${this.transform.offsetX}</span>
        </div>
        <div class="bp-slider-row">
          <span>Z 이동 (m)</span>
          <input id="bp-off-z" type="range" min="-40" max="40" step="0.5" value="${this.transform.offsetZ}" />
          <span id="bp-off-z-val">${this.transform.offsetZ}</span>
        </div>
        <div class="bp-slider-row">
          <span>폭 스케일 (m)</span>
          <input id="bp-scale" type="range" min="20" max="150" step="1" value="${this.transform.scaleWorldWidth}" />
          <span id="bp-scale-val">${this.transform.scaleWorldWidth}</span>
        </div>
        <div class="bp-slider-row">
          <span>회전 (°)</span>
          <input id="bp-rot" type="range" min="-180" max="180" step="1" value="${this.transform.rotationDeg}" />
          <span id="bp-rot-val">${this.transform.rotationDeg}</span>
        </div>
        <div class="bp-slider-row">
          <span>투명도 (%)</span>
          <input id="bp-alpha" type="range" min="10" max="95" step="1" value="${Math.round(this.transform.opacity * 100)}" />
          <span id="bp-alpha-val">${Math.round(this.transform.opacity * 100)}</span>
        </div>
        <button class="btn-outline full-w" id="bp-reset-cal">기준점 초기화</button>
      </div>`
          : `
      <div class="bp-section">
        <div class="bp-section-label">3. 폴리곤 요소 선택 후 캔버스 클릭</div>
        <div class="bp-grid-2">
          <button class="seg-btn ${this.targetType === 'standing' ? 'active' : ''}" data-target="standing">스탠딩 구역</button>
          <button class="seg-btn ${this.targetType === 'mainStage' ? 'active' : ''}" data-target="mainStage">본무대</button>
          <button class="seg-btn ${this.targetType === 'extendedStage' ? 'active' : ''}" data-target="extendedStage">돌출무대</button>
          <button class="seg-btn ${this.targetType === 'fohBooth' ? 'active' : ''}" data-target="fohBooth">FOH 콘솔</button>
        </div>

        ${
          this.targetType === 'standing'
            ? `
        <div class="bp-form-grid">
          <label>구역 코드 <input id="bp-st-code" type="text" maxlength="4" value="${this.standingCode}" /></label>
          <label>정원 (명) <input id="bp-st-cap" type="number" min="20" max="5000" value="${this.standingCapacity}" /></label>
          <label>등급
            <select id="bp-st-grade">
              <option value="VIP" ${this.standingGrade === 'VIP' ? 'selected' : ''}>VIP</option>
              <option value="R" ${this.standingGrade === 'R' ? 'selected' : ''}>R석</option>
              <option value="S" ${this.standingGrade === 'S' ? 'selected' : ''}>S석</option>
              <option value="A" ${this.standingGrade === 'A' ? 'selected' : ''}>A석</option>
            </select>
          </label>
          <label>펜스 변 (P0→P1=0) <input id="bp-st-fence" type="number" min="0" max="8" value="${this.standingFenceEdgeIdx}" /></label>
        </div>`
            : `
        <div class="bp-form-grid">
          <label>높이 (m) <input id="bp-stage-h" type="number" step="0.1" min="0.5" max="5" value="${this.stageHeight}" /></label>
          ${
            this.targetType === 'extendedStage'
              ? `<label>명칭 <input id="bp-ext-name" type="text" value="${this.extName}" /></label>`
              : ''
          }
        </div>`
        }

        <div class="bp-meta">현재 꼭짓점: ${this.activeVertices.length}개 (캔버스 클릭 후 확정)</div>
        <div class="bp-row">
          <button class="btn-primary" id="bp-commit-poly" ${this.activeVertices.length < 3 ? 'disabled' : ''}>폴리곤 확정</button>
          <button class="btn-outline" id="bp-undo-pt" ${this.activeVertices.length === 0 ? 'disabled' : ''}>되돌리기</button>
          <button class="btn-outline" id="bp-clear-pt" ${this.activeVertices.length === 0 ? 'disabled' : ''}>취소</button>
        </div>
      </div>`
      }

      <div class="bp-section">
        <div class="bp-section-label">등록된 스탠딩 (${this.draftConcert.standingZones.length}) · 돌출 (${this.draftConcert.extendedStages.length})</div>
        <div class="bp-list">
          ${standingRows || '<div class="bp-meta">스탠딩 구역 없음</div>'}
          ${extRows}
        </div>
      </div>

      <div class="bp-actions">
        <button class="btn-primary full-w" id="bp-apply-3d">3D에 즉시 적용</button>
        <div class="bp-row">
          <button class="btn-outline" id="bp-export-json">JSON 내보내기</button>
          <label class="btn-outline bp-file-btn">
            JSON 불러오기
            <input type="file" id="bp-import-json" accept="application/json" hidden />
          </label>
        </div>
      </div>
    `;

    this.bindPanelEvents();
  }

  private bindPanelEvents(): void {
    this.panelEl
      .querySelector('#bp-close')
      ?.addEventListener('click', () => this.callbacks.onClose());

    this.panelEl
      .querySelector<HTMLInputElement>('#bp-file-input')
      ?.addEventListener('change', (e) => {
        const file = (e.target as HTMLInputElement).files?.[0];
        if (file) this.handleImageUpload(file);
      });

    this.panelEl
      .querySelector('#bp-load-sample')
      ?.addEventListener('click', () => this.generateBuiltInSamplePng());

    this.panelEl.querySelector('#bp-mode-cal')?.addEventListener('click', () => {
      this.drawMode = 'calibrate';
      this.renderPanel();
      this.redraw();
    });

    this.panelEl.querySelector('#bp-mode-draw')?.addEventListener('click', () => {
      this.drawMode = 'draw';
      this.renderPanel();
      this.redraw();
    });

    const bindSlider = (id: string, onChange: (v: number) => void) => {
      const el = this.panelEl.querySelector<HTMLInputElement>(`#${id}`);
      const valEl = this.panelEl.querySelector<HTMLElement>(`#${id}-val`);
      el?.addEventListener('input', () => {
        const n = Number(el.value);
        if (valEl) valEl.textContent = String(n);
        onChange(n);
        this.syncAnchorsFromTransform();
        this.redraw();
      });
    };

    bindSlider('bp-off-x', (v) => (this.transform.offsetX = v));
    bindSlider('bp-off-z', (v) => (this.transform.offsetZ = v));
    bindSlider('bp-scale', (v) => (this.transform.scaleWorldWidth = v));
    bindSlider('bp-rot', (v) => (this.transform.rotationDeg = v));
    bindSlider('bp-alpha', (v) => (this.transform.opacity = v / 100));

    this.panelEl.querySelector('#bp-reset-cal')?.addEventListener('click', () => {
      this.resetCalibrationToVenue();
      this.renderPanel();
      this.redraw();
    });

    this.panelEl.querySelectorAll<HTMLButtonElement>('[data-target]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.targetType = btn.dataset.target as DrawTargetType;
        this.activeVertices = [];
        this.renderPanel();
        this.redraw();
      });
    });

    this.panelEl
      .querySelector<HTMLInputElement>('#bp-st-code')
      ?.addEventListener('input', (e) => {
        this.standingCode = (e.target as HTMLInputElement).value;
      });
    this.panelEl
      .querySelector<HTMLInputElement>('#bp-st-cap')
      ?.addEventListener('input', (e) => {
        this.standingCapacity = Number((e.target as HTMLInputElement).value) || 500;
      });
    this.panelEl
      .querySelector<HTMLSelectElement>('#bp-st-grade')
      ?.addEventListener('change', (e) => {
        this.standingGrade = (e.target as HTMLSelectElement).value as SeatGrade;
      });
    this.panelEl
      .querySelector<HTMLInputElement>('#bp-st-fence')
      ?.addEventListener('input', (e) => {
        this.standingFenceEdgeIdx =
          Number((e.target as HTMLInputElement).value) || 0;
      });
    this.panelEl
      .querySelector<HTMLInputElement>('#bp-stage-h')
      ?.addEventListener('input', (e) => {
        this.stageHeight = Number((e.target as HTMLInputElement).value) || 1.6;
      });
    this.panelEl
      .querySelector<HTMLInputElement>('#bp-ext-name')
      ?.addEventListener('input', (e) => {
        this.extName = (e.target as HTMLInputElement).value;
      });

    this.panelEl
      .querySelector('#bp-commit-poly')
      ?.addEventListener('click', () => this.commitActivePolygon());
    this.panelEl.querySelector('#bp-undo-pt')?.addEventListener('click', () => {
      this.activeVertices.pop();
      this.renderPanel();
      this.redraw();
    });
    this.panelEl.querySelector('#bp-clear-pt')?.addEventListener('click', () => {
      this.activeVertices = [];
      this.renderPanel();
      this.redraw();
    });

    this.panelEl
      .querySelectorAll<HTMLButtonElement>('[data-del-standing]')
      .forEach((btn) => {
        btn.addEventListener('click', () => {
          const idx = Number(btn.dataset.delStanding);
          this.draftConcert.standingZones.splice(idx, 1);
          this.renderPanel();
          this.redraw();
        });
      });

    this.panelEl
      .querySelectorAll<HTMLButtonElement>('[data-del-ext]')
      .forEach((btn) => {
        btn.addEventListener('click', () => {
          const idx = Number(btn.dataset.delExt);
          this.draftConcert.extendedStages.splice(idx, 1);
          this.renderPanel();
          this.redraw();
        });
      });

    this.panelEl.querySelector('#bp-apply-3d')?.addEventListener('click', () => {
      const applied = JSON.parse(
        JSON.stringify(this.draftConcert),
      ) as ConcertPreset;
      applied.id = `custom-${Date.now()}`;
      applied.concertName = `${this.venue.shortName} 커스텀 PNG 매핑 배치`;
      this.callbacks.onApplyConcert(applied);
    });

    this.panelEl
      .querySelector('#bp-export-json')
      ?.addEventListener('click', () => this.exportConcertJson());

    this.panelEl
      .querySelector<HTMLInputElement>('#bp-import-json')
      ?.addEventListener('change', (e) => {
        const file = (e.target as HTMLInputElement).files?.[0];
        if (file) this.importConcertJson(file);
      });
  }

  public dispose(): void {
    this.overlayCanvas.removeEventListener('pointerdown', this.onCanvasPointerDown);
    window.removeEventListener('pointermove', this.onCanvasPointerMove);
    window.removeEventListener('pointerup', this.onCanvasPointerUp);
    this.overlayCanvas.removeEventListener('dblclick', this.onCanvasDoubleClick);
  }
}
