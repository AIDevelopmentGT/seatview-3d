import * as THREE from 'three';

export interface CaptureOverlayInfo {
  venueName: string;
  concertName: string;
  locationLabel: string;
  rank: string;
  verdict: string;
  distanceLabel: string;
  occlusionLabel: string;
  userSpecLabel: string;
}

export class SceneManager {
  public readonly canvas: HTMLCanvasElement;
  public readonly renderer: THREE.WebGLRenderer;
  public readonly scene: THREE.Scene;
  private venueLightGroup = new THREE.Group();

  private activeCamera: THREE.Camera | null = null;
  private rafId: number | null = null;
  private lastTime = 0;
  private tickCallbacks: Set<(dt: number) => void> = new Set();
  private resizeCallbacks: Set<(width: number, height: number) => void> =
    new Set();
  private resizeObserver: ResizeObserver;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    });

    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = false;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#0B0D12');
    this.scene.fog = new THREE.FogExp2('#0B0D12', 0.0042);

    this.setupLighting();

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    const parent = canvas.parentElement ?? document.body;
    this.resizeObserver.observe(parent);
    this.handleResize();
  }

  private setupLighting(): void {
    const hemi = new THREE.HemisphereLight(0xdce6f5, 0x1a1f2b, 0.9);
    hemi.position.set(0, 45, 0);
    this.venueLightGroup.add(hemi);

    const keyDir = new THREE.DirectionalLight(0xf6f8fc, 1.15);
    keyDir.position.set(22, 42, 26);
    this.venueLightGroup.add(keyDir);

    const rimDir = new THREE.DirectionalLight(0x88a8d4, 0.55);
    rimDir.position.set(-28, 30, -24);
    this.venueLightGroup.add(rimDir);

    const stageSpot = new THREE.PointLight(0xfff1d6, 35, 65, 1.5);
    stageSpot.position.set(0, 11, -14);
    this.venueLightGroup.add(stageSpot);

    this.scene.add(this.venueLightGroup);
  }

  /** Venue lights are muted while a transport cabin (with its own lighting) is shown. */
  public setVenueLightsEnabled(enabled: boolean): void {
    this.venueLightGroup.visible = enabled;
  }

  public setActiveCamera(camera: THREE.Camera): void {
    this.activeCamera = camera;
  }

  public onTick(cb: (dt: number) => void): () => void {
    this.tickCallbacks.add(cb);
    return () => this.tickCallbacks.delete(cb);
  }

  public onResize(cb: (width: number, height: number) => void): () => void {
    this.resizeCallbacks.add(cb);
    return () => this.resizeCallbacks.delete(cb);
  }

  public handleResize(): void {
    const parent = this.canvas.parentElement;
    const width = Math.max(1, parent?.clientWidth ?? window.innerWidth);
    const height = Math.max(1, parent?.clientHeight ?? window.innerHeight);
    this.renderer.setSize(width, height, false);
    for (const cb of this.resizeCallbacks) {
      cb(width, height);
    }
  }

  public getViewportSize(): { width: number; height: number } {
    return {
      width: Math.max(1, this.canvas.clientWidth),
      height: Math.max(1, this.canvas.clientHeight),
    };
  }

  public start(): void {
    if (this.rafId !== null) return;
    this.lastTime = performance.now();
    const loop = (now: number) => {
      this.rafId = requestAnimationFrame(loop);
      const dt = Math.min(0.05, (now - this.lastTime) / 1000);
      this.lastTime = now;
      for (const cb of this.tickCallbacks) {
        cb(dt);
      }
      if (this.activeCamera) {
        this.renderer.render(this.scene, this.activeCamera);
      }
    };
    this.rafId = requestAnimationFrame(loop);
  }

  public renderOnce(): void {
    if (this.activeCamera) {
      this.renderer.render(this.scene, this.activeCamera);
    }
  }

  public captureCompositePng(info: CaptureOverlayInfo): string {
    this.renderOnce();
    const srcCanvas = this.renderer.domElement;
    const width = srcCanvas.width;
    const height = srcCanvas.height;

    const out = document.createElement('canvas');
    out.width = width;
    out.height = height;
    const ctx = out.getContext('2d');
    if (!ctx) return srcCanvas.toDataURL('image/png');

    ctx.drawImage(srcCanvas, 0, 0);

    const dpr = Math.max(1, width / Math.max(1, this.canvas.clientWidth));
    const pad = Math.round(18 * dpr);
    const cardW = Math.min(width - pad * 2, Math.round(420 * dpr));
    const cardH = Math.round(126 * dpr);

    // Top spec bar
    ctx.fillStyle = 'rgba(11, 13, 18, 0.86)';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.lineWidth = Math.max(1, dpr);
    ctx.fillRect(pad, pad, cardW, cardH);
    ctx.strokeRect(pad, pad, cardW, cardH);

    // Grade pill
    const badgeSize = Math.round(42 * dpr);
    const badgeX = pad + Math.round(14 * dpr);
    const badgeY = pad + Math.round(14 * dpr);
    ctx.fillStyle = '#181D27';
    ctx.fillRect(badgeX, badgeY, badgeSize, badgeSize);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
    ctx.strokeRect(badgeX, badgeY, badgeSize, badgeSize);

    ctx.fillStyle = '#F3F5F9';
    ctx.font = `700 ${Math.round(22 * dpr)}px Pretendard, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(info.rank, badgeX + badgeSize / 2, badgeY + badgeSize / 2 + dpr);

    // Titles
    const tx = badgeX + badgeSize + Math.round(12 * dpr);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#8F99AA';
    ctx.font = `500 ${Math.round(11 * dpr)}px Pretendard, sans-serif`;
    ctx.fillText(`${info.venueName} · ${info.concertName}`, tx, badgeY);

    ctx.fillStyle = '#F5F7FA';
    ctx.font = `700 ${Math.round(18 * dpr)}px Pretendard, sans-serif`;
    ctx.fillText(info.locationLabel, tx, badgeY + Math.round(17 * dpr));

    ctx.fillStyle = '#D5DCE6';
    ctx.font = `500 ${Math.round(12 * dpr)}px Pretendard, sans-serif`;
    ctx.fillText(
      `${info.distanceLabel} · ${info.occlusionLabel}`,
      pad + Math.round(14 * dpr),
      pad + Math.round(68 * dpr),
    );

    ctx.fillStyle = '#9BA6B8';
    ctx.font = `500 ${Math.round(11 * dpr)}px Pretendard, sans-serif`;
    ctx.fillText(
      `${info.verdict}  |  ${info.userSpecLabel}`,
      pad + Math.round(14 * dpr),
      pad + Math.round(92 * dpr),
    );

    // Bottom watermark bar
    const barH = Math.round(30 * dpr);
    ctx.fillStyle = 'rgba(11, 13, 18, 0.84)';
    ctx.fillRect(0, height - barH, width, barH);
    ctx.fillStyle = '#8E99A8';
    ctx.font = `500 ${Math.round(10.5 * dpr)}px Pretendard, sans-serif`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(
      'SEATVIEW 3D · 비공식 3D 예상 시야 · 실제 좌석도와 다를 수 있음 · 공연장·예매처와 무관',
      pad,
      height - barH / 2,
    );

    return out.toDataURL('image/png');
  }

  public dispose(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.resizeObserver.disconnect();
    this.renderer.dispose();
  }
}
