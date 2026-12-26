import * as THREE from 'three';

export type CameraViewMode = 'overview' | 'section' | 'first-person' | 'plan-2d';

interface TransitionState {
  active: boolean;
  elapsed: number;
  duration: number;
  startPos: THREE.Vector3;
  endPos: THREE.Vector3;
  startTarget: THREE.Vector3;
  endTarget: THREE.Vector3;
  startFov: number;
  endFov: number;
}

export class CameraController {
  public readonly perspectiveCamera: THREE.PerspectiveCamera;
  public readonly orthoCamera: THREE.OrthographicCamera;

  private canvas: HTMLCanvasElement;
  private mode: CameraViewMode = 'overview';
  private aspect = 1;

  // Orbit state (current + smooth damped targets)
  private orbitTarget = new THREE.Vector3(0, 3, 0);
  private targetOrbitTarget = new THREE.Vector3(0, 3, 0);
  private orbitYaw = 0.0;
  private targetOrbitYaw = 0.0;
  private orbitPitch = 0.68;
  private targetOrbitPitch = 0.68;
  private orbitDistance = 96;
  private targetOrbitDistance = 96;
  private minOrbitDist = 10;
  private maxOrbitDist = 190;

  // First-person state (current + smooth damped targets + stage look reset)
  private fpPosition = new THREE.Vector3(0, 2, 10);
  private fpYaw = 0;
  private targetFpYaw = 0;
  private fpPitch = 0;
  private targetFpPitch = 0;
  private defaultFpYaw = 0;
  private defaultFpPitch = 0;
  private fpPitchDownLimit = 0.72;
  private fpPitchUpLimit = 0.72;
  private fpFov = 54;
  private targetFpFov = 54;
  public readonly minFpFov = 14;
  public readonly maxFpFov = 70;

  // 2D Orthographic plan state
  private orthoCenter = new THREE.Vector2(0, 0);
  private targetOrthoCenter = new THREE.Vector2(0, 0);
  private orthoHalfHeight = 52;
  private targetOrthoHalfHeight = 52;
  private minOrthoHalfHeight = 14;
  private maxOrthoHalfHeight = 115;

  // Pointer drag / pinch state
  private activePointers = new Map<number, { x: number; y: number }>();
  private isDragging = false;
  private isPanning = false;
  private dragMoved = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private lastPinchDist = 0;

  // Smooth transition
  private transition: TransitionState = {
    active: false,
    elapsed: 0,
    duration: 0.65,
    startPos: new THREE.Vector3(),
    endPos: new THREE.Vector3(),
    startTarget: new THREE.Vector3(),
    endTarget: new THREE.Vector3(),
    startFov: 50,
    endFov: 50,
  };

  private onModeCameraChange?: (camera: THREE.Camera) => void;
  private onFovChange?: (fov: number) => void;
  private onClickCallback?: (ndcX: number, ndcY: number) => void;
  private onHoverCallback?: (ndcX: number, ndcY: number) => void;
  private onPlanTransformChange?: () => void;

  constructor(
    canvas: HTMLCanvasElement,
    callbacks: {
      onModeCameraChange?: (camera: THREE.Camera) => void;
      onFovChange?: (fov: number) => void;
      onClick?: (ndcX: number, ndcY: number) => void;
      onHover?: (ndcX: number, ndcY: number) => void;
      onPlanTransformChange?: () => void;
    } = {},
  ) {
    this.canvas = canvas;
    this.onModeCameraChange = callbacks.onModeCameraChange;
    this.onFovChange = callbacks.onFovChange;
    this.onClickCallback = callbacks.onClick;
    this.onHoverCallback = callbacks.onHover;
    this.onPlanTransformChange = callbacks.onPlanTransformChange;

    this.perspectiveCamera = new THREE.PerspectiveCamera(50, 1, 0.12, 500);
    this.orthoCamera = new THREE.OrthographicCamera(-50, 50, 50, -50, 1, 300);
    this.orthoCamera.up.set(0, 0, -1);

    this.bindEvents();
    this.applyOrbitCamera();
  }

  public getActiveCamera(): THREE.Camera {
    return this.mode === 'plan-2d'
      ? this.orthoCamera
      : this.perspectiveCamera;
  }

  public getMode(): CameraViewMode {
    return this.mode;
  }

  public getFpFov(): number {
    return Math.round(this.targetFpFov);
  }

  public setFpFov(fov: number): void {
    this.targetFpFov = Math.max(this.minFpFov, Math.min(this.maxFpFov, fov));
    this.onFovChange?.(Math.round(this.targetFpFov));
  }

  public resetFirstPersonGaze(): void {
    if (this.mode !== 'first-person') return;
    this.targetFpYaw = this.defaultFpYaw;
    this.targetFpPitch = this.defaultFpPitch;
  }

  /** Frame an arbitrary custom scene (transport cabin) immediately in orbit overview. */
  public frameCustomOverview(
    target: THREE.Vector3,
    distance: number,
    yaw: number,
    pitch: number,
  ): void {
    this.mode = 'overview';
    this.transition.active = false;
    this.orbitTarget.copy(target);
    this.targetOrbitTarget.copy(target);
    this.orbitYaw = yaw;
    this.targetOrbitYaw = yaw;
    this.orbitPitch = pitch;
    this.targetOrbitPitch = pitch;
    this.orbitDistance = distance;
    this.targetOrbitDistance = distance;
    this.minOrbitDist = Math.max(2, distance * 0.06);
    this.maxOrbitDist = Math.max(120, distance * 3.2);
    this.perspectiveCamera.fov = 50;
    this.perspectiveCamera.updateProjectionMatrix();
    this.applyOrbitCamera();
    this.onModeCameraChange?.(this.perspectiveCamera);
  }

  /** Smoothly return to a custom overview target from any perspective mode. */
  public transitionToCustomOverview(
    target: THREE.Vector3,
    distance: number,
    yaw: number,
    pitch: number,
    duration = 0.6,
  ): void {
    const prevMode = this.mode;
    this.mode = 'overview';
    const endPos = this.sphericalToPos(target, distance, yaw, pitch);
    this.orbitTarget.copy(target);
    this.targetOrbitTarget.copy(target);
    this.orbitDistance = distance;
    this.targetOrbitDistance = distance;
    this.orbitYaw = yaw;
    this.targetOrbitYaw = yaw;
    this.orbitPitch = pitch;
    this.targetOrbitPitch = pitch;
    if (prevMode === 'first-person' || prevMode === 'overview' || prevMode === 'section') {
      this.startTransition(endPos, target, 50, duration);
    } else {
      this.transition.active = false;
      this.perspectiveCamera.fov = 50;
      this.perspectiveCamera.updateProjectionMatrix();
      this.applyOrbitCamera();
    }
    this.onModeCameraChange?.(this.perspectiveCamera);
    this.onFovChange?.(Math.round(this.targetFpFov));
  }

  /** Point the first-person camera at an absolute yaw/pitch (radians). */
  public setFirstPersonGaze(yaw: number, pitch: number): void {
    this.targetFpYaw = yaw;
    this.targetFpPitch = Math.max(
      -this.fpPitchDownLimit,
      Math.min(this.fpPitchUpLimit, pitch),
    );
  }

  /** Move the first-person eye to another seated pose (e.g. leaning forward). */
  public moveFirstPersonEye(eyePos: THREE.Vector3): void {
    this.fpPosition.copy(eyePos);
    if (this.mode === 'first-person' && !this.transition.active) {
      this.applyFirstPersonCamera();
    }
  }

  /** Adjust how far the first-person camera can tilt down/up (radians). */
  public setFirstPersonPitchLimits(down: number, up: number): void {
    this.fpPitchDownLimit = Math.max(0.3, down);
    this.fpPitchUpLimit = Math.max(0.3, up);
    this.targetFpPitch = Math.max(
      -this.fpPitchDownLimit,
      Math.min(this.fpPitchUpLimit, this.targetFpPitch),
    );
  }

  public getFirstPersonGaze(): { yaw: number; pitch: number } {
    return { yaw: this.targetFpYaw, pitch: this.targetFpPitch };
  }

  public resize(width: number, height: number): void {
    this.aspect = Math.max(0.1, width / Math.max(1, height));
    this.perspectiveCamera.aspect = this.aspect;
    this.perspectiveCamera.updateProjectionMatrix();
    this.updateOrthoFrustum();
    this.onPlanTransformChange?.();
  }

  public frameVenueOverview(venueRadius: number, centerZ = 0): void {
    this.mode = 'overview';
    this.orbitTarget.set(0, 2.5, centerZ);
    this.targetOrbitTarget.copy(this.orbitTarget);
    this.orbitYaw = 0.0;
    this.targetOrbitYaw = 0.0;
    this.orbitPitch = 0.72;
    this.targetOrbitPitch = 0.72;
    this.orbitDistance = Math.max(36, venueRadius * 1.95);
    this.targetOrbitDistance = this.orbitDistance;
    this.maxOrbitDist = Math.max(120, venueRadius * 3.4);

    this.orthoCenter.set(0, centerZ);
    this.targetOrthoCenter.copy(this.orthoCenter);
    this.orthoHalfHeight = Math.max(24, venueRadius * 1.12);
    this.targetOrthoHalfHeight = this.orthoHalfHeight;
    this.transition.active = false;

    this.perspectiveCamera.fov = 50;
    this.perspectiveCamera.updateProjectionMatrix();
    this.applyOrbitCamera();
    this.updateOrthoFrustum();
    this.onModeCameraChange?.(this.perspectiveCamera);
  }

  public transitionToOverview(venueRadius: number, centerZ = 0): void {
    const prevMode = this.mode;
    this.mode = 'overview';
    const endTarget = new THREE.Vector3(0, 2.5, centerZ);
    const dist = Math.max(36, venueRadius * 1.95);
    const yaw = 0.0;
    const pitch = 0.72;
    const endPos = this.sphericalToPos(endTarget, dist, yaw, pitch);

    this.orbitTarget.copy(endTarget);
    this.targetOrbitTarget.copy(endTarget);
    this.orbitDistance = dist;
    this.targetOrbitDistance = dist;
    this.orbitYaw = yaw;
    this.targetOrbitYaw = yaw;
    this.orbitPitch = pitch;
    this.targetOrbitPitch = pitch;

    if (prevMode === 'plan-2d') {
      this.transition.active = false;
      this.perspectiveCamera.fov = 50;
      this.perspectiveCamera.updateProjectionMatrix();
      this.applyOrbitCamera();
    } else {
      this.startTransition(endPos, endTarget, 50, 0.65);
    }
    this.onModeCameraChange?.(this.perspectiveCamera);
  }

  public transitionToSection(
    sectionCenter: THREE.Vector3,
    sectionRadius: number,
  ): void {
    this.mode = 'section';
    const dirOut = new THREE.Vector3(sectionCenter.x, 0, sectionCenter.z);
    if (dirOut.lengthSq() < 0.1) {
      dirOut.set(0, 0, 1);
    } else {
      dirOut.normalize();
    }
    const dist = Math.max(13, sectionRadius * 2.1);
    const endPos = new THREE.Vector3(
      sectionCenter.x - dirOut.x * dist * 0.78,
      sectionCenter.y + dist * 0.56,
      sectionCenter.z - dirOut.z * dist * 0.78,
    );

    this.orbitTarget.copy(sectionCenter);
    this.targetOrbitTarget.copy(sectionCenter);
    const offset = endPos.clone().sub(sectionCenter);
    this.orbitDistance = offset.length();
    this.targetOrbitDistance = this.orbitDistance;
    this.orbitPitch = Math.asin(
      Math.max(
        -0.9,
        Math.min(0.95, offset.y / Math.max(0.1, this.orbitDistance)),
      ),
    );
    this.targetOrbitPitch = this.orbitPitch;
    this.orbitYaw = Math.atan2(offset.x, offset.z);
    this.targetOrbitYaw = this.orbitYaw;

    this.startTransition(endPos, sectionCenter, 48, 0.65);
    this.onModeCameraChange?.(this.perspectiveCamera);
  }

  public enterFirstPerson(
    eyePos: THREE.Vector3,
    lookAtPos: THREE.Vector3,
    animate = true,
  ): void {
    const prevMode = this.mode;
    this.mode = 'first-person';
    this.fpPosition.copy(eyePos);

    const dir = lookAtPos.clone().sub(eyePos);
    const horiz = Math.max(0.01, Math.hypot(dir.x, dir.z));
    this.defaultFpYaw = Math.atan2(-dir.x, -dir.z);
    this.defaultFpPitch = Math.max(
      -0.65,
      Math.min(0.65, Math.atan2(dir.y, horiz)),
    );
    this.fpYaw = this.defaultFpYaw;
    this.targetFpYaw = this.defaultFpYaw;
    this.fpPitch = this.defaultFpPitch;
    this.targetFpPitch = this.defaultFpPitch;
    this.fpFov = this.targetFpFov;

    if (animate && prevMode !== 'plan-2d' && prevMode !== 'first-person') {
      this.startTransition(eyePos, lookAtPos, this.targetFpFov, 0.6);
    } else {
      this.transition.active = false;
      this.perspectiveCamera.fov = this.fpFov;
      this.perspectiveCamera.updateProjectionMatrix();
      this.applyFirstPersonCamera();
    }
    this.onModeCameraChange?.(this.perspectiveCamera);
    this.onFovChange?.(Math.round(this.targetFpFov));
  }

  public updateFirstPersonEyeHeight(eyePos: THREE.Vector3): void {
    this.fpPosition.copy(eyePos);
    if (this.mode === 'first-person' && !this.transition.active) {
      this.applyFirstPersonCamera();
    }
  }

  public enterPlan2D(venueRadius?: number, centerZ = 0): void {
    this.mode = 'plan-2d';
    this.transition.active = false;
    if (venueRadius !== undefined) {
      this.orthoCenter.set(0, centerZ);
      this.targetOrthoCenter.set(0, centerZ);
      this.orthoHalfHeight = Math.max(24, venueRadius * 1.15);
      this.targetOrthoHalfHeight = this.orthoHalfHeight;
    }
    this.updateOrthoFrustum();
    this.onModeCameraChange?.(this.orthoCamera);
    this.onPlanTransformChange?.();
  }

  public projectWorldToScreen(
    worldX: number,
    worldZ: number,
  ): { x: number; y: number } {
    const v = new THREE.Vector3(worldX, 0, worldZ);
    v.project(this.orthoCamera);
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    return {
      x: (v.x * 0.5 + 0.5) * w,
      y: (-v.y * 0.5 + 0.5) * h,
    };
  }

  public unprojectScreenToWorld(px: number, py: number): [number, number] {
    const w = Math.max(1, this.canvas.clientWidth);
    const h = Math.max(1, this.canvas.clientHeight);
    const ndcX = (px / w) * 2 - 1;
    const ndcY = -(py / h) * 2 + 1;
    const halfW = this.orthoHalfHeight * this.aspect;
    const worldX = this.orthoCenter.x + ndcX * halfW;
    const worldZ = this.orthoCenter.y - ndcY * this.orthoHalfHeight;
    return [worldX, worldZ];
  }

  public update(dt: number): void {
    if (this.transition.active) {
      this.transition.elapsed += dt;
      const t = Math.min(1, this.transition.elapsed / this.transition.duration);
      const eased = 1 - Math.pow(1 - t, 3);

      this.perspectiveCamera.position.lerpVectors(
        this.transition.startPos,
        this.transition.endPos,
        eased,
      );
      const curTarget = new THREE.Vector3().lerpVectors(
        this.transition.startTarget,
        this.transition.endTarget,
        eased,
      );
      this.perspectiveCamera.fov =
        this.transition.startFov +
        (this.transition.endFov - this.transition.startFov) * eased;
      this.perspectiveCamera.updateProjectionMatrix();
      this.perspectiveCamera.lookAt(curTarget);

      if (t >= 1) {
        this.transition.active = false;
        if (this.mode === 'first-person') {
          this.applyFirstPersonCamera();
        } else if (this.mode === 'overview' || this.mode === 'section') {
          this.applyOrbitCamera();
        }
      }
      return;
    }

    // Smooth exponential damping for surgical, jitter-free camera control
    const alpha = 1 - Math.exp(-13 * dt);

    if (this.mode === 'overview' || this.mode === 'section') {
      const dyaw = this.targetOrbitYaw - this.orbitYaw;
      const dpitch = this.targetOrbitPitch - this.orbitPitch;
      const ddist = this.targetOrbitDistance - this.orbitDistance;
      const dtgt = this.targetOrbitTarget.distanceToSquared(this.orbitTarget);

      if (
        Math.abs(dyaw) > 1e-4 ||
        Math.abs(dpitch) > 1e-4 ||
        Math.abs(ddist) > 1e-3 ||
        dtgt > 1e-5
      ) {
        this.orbitYaw += dyaw * alpha;
        this.orbitPitch += dpitch * alpha;
        this.orbitDistance += ddist * alpha;
        this.orbitTarget.lerp(this.targetOrbitTarget, alpha);
        this.applyOrbitCamera();
      }
    } else if (this.mode === 'first-person') {
      const dyaw = this.targetFpYaw - this.fpYaw;
      const dpitch = this.targetFpPitch - this.fpPitch;
      const dfov = this.targetFpFov - this.fpFov;

      if (
        Math.abs(dyaw) > 1e-4 ||
        Math.abs(dpitch) > 1e-4 ||
        Math.abs(dfov) > 1e-3
      ) {
        this.fpYaw += dyaw * alpha;
        this.fpPitch += dpitch * alpha;
        this.fpFov += dfov * alpha;
        if (Math.abs(this.perspectiveCamera.fov - this.fpFov) > 1e-3) {
          this.perspectiveCamera.fov = this.fpFov;
          this.perspectiveCamera.updateProjectionMatrix();
        }
        this.applyFirstPersonCamera();
      }
    } else if (this.mode === 'plan-2d') {
      const dc = this.targetOrthoCenter.distanceTo(this.orthoCenter);
      const dh = Math.abs(this.targetOrthoHalfHeight - this.orthoHalfHeight);
      if (dc > 1e-3 || dh > 1e-3) {
        this.orthoCenter.lerp(this.targetOrthoCenter, alpha);
        this.orthoHalfHeight +=
          (this.targetOrthoHalfHeight - this.orthoHalfHeight) * alpha;
        this.updateOrthoFrustum();
        this.onPlanTransformChange?.();
      }
    }
  }

  private startTransition(
    endPos: THREE.Vector3,
    endTarget: THREE.Vector3,
    endFov: number,
    duration: number,
  ): void {
    const currentLook = new THREE.Vector3(0, 0, -1)
      .applyQuaternion(this.perspectiveCamera.quaternion)
      .multiplyScalar(20)
      .add(this.perspectiveCamera.position);

    this.transition = {
      active: true,
      elapsed: 0,
      duration,
      startPos: this.perspectiveCamera.position.clone(),
      endPos: endPos.clone(),
      startTarget: currentLook,
      endTarget: endTarget.clone(),
      startFov: this.perspectiveCamera.fov,
      endFov,
    };
  }

  private sphericalToPos(
    target: THREE.Vector3,
    dist: number,
    yaw: number,
    pitch: number,
  ): THREE.Vector3 {
    const cosP = Math.cos(pitch);
    return new THREE.Vector3(
      target.x + dist * cosP * Math.sin(yaw),
      target.y + dist * Math.sin(pitch),
      target.z + dist * cosP * Math.cos(yaw),
    );
  }

  private applyOrbitCamera(): void {
    const pos = this.sphericalToPos(
      this.orbitTarget,
      this.orbitDistance,
      this.orbitYaw,
      this.orbitPitch,
    );
    this.perspectiveCamera.position.copy(pos);
    this.perspectiveCamera.lookAt(this.orbitTarget);
  }

  private applyFirstPersonCamera(): void {
    this.perspectiveCamera.position.copy(this.fpPosition);
    const euler = new THREE.Euler(this.fpPitch, this.fpYaw, 0, 'YXZ');
    this.perspectiveCamera.quaternion.setFromEuler(euler);
  }

  private updateOrthoFrustum(): void {
    const halfH = this.orthoHalfHeight;
    const halfW = halfH * this.aspect;
    this.orthoCamera.left = -halfW;
    this.orthoCamera.right = halfW;
    this.orthoCamera.top = halfH;
    this.orthoCamera.bottom = -halfH;
    this.orthoCamera.position.set(this.orthoCenter.x, 120, this.orthoCenter.y);
    this.orthoCamera.lookAt(this.orthoCenter.x, 0, this.orthoCenter.y);
    this.orthoCamera.updateProjectionMatrix();
  }

  private bindEvents(): void {
    this.canvas.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerUp);
    this.canvas.addEventListener('wheel', this.onWheel, { passive: false });
    this.canvas.addEventListener('dblclick', this.onDoubleClick);
    this.canvas.addEventListener('contextmenu', this.onContextMenu);
  }

  private onContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  private onDoubleClick = (): void => {
    if (this.mode === 'first-person') {
      this.resetFirstPersonGaze();
    }
  };

  private getPointerNdc(
    clientX: number,
    clientY: number,
  ): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    const x = ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    const y = -((clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
    return { x, y };
  }

  private onPointerDown = (e: PointerEvent): void => {
    this.canvas.setPointerCapture(e.pointerId);
    this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (this.activePointers.size === 1) {
      this.isDragging = true;
      this.isPanning = e.button === 2 || e.button === 1 || e.shiftKey;
      this.dragMoved = false;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
    } else if (this.activePointers.size === 2) {
      const pts = Array.from(this.activePointers.values());
      this.lastPinchDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      this.dragMoved = true;
    }
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (this.activePointers.has(e.pointerId)) {
      this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    // Pinch zoom
    if (this.activePointers.size === 2) {
      const pts = Array.from(this.activePointers.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const delta = this.lastPinchDist - dist;
      this.lastPinchDist = dist;
      this.applyZoomDelta(delta * 0.28);
      return;
    }

    if (!this.isDragging) {
      if (e.target === this.canvas && this.onHoverCallback) {
        const ndc = this.getPointerNdc(e.clientX, e.clientY);
        this.onHoverCallback(ndc.x, ndc.y);
      }
      return;
    }

    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    if (Math.hypot(dx, dy) > 5) {
      this.dragMoved = true;
    }
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    this.transition.active = false;

    if (this.mode === 'overview' || this.mode === 'section') {
      if (this.isPanning) {
        // Right-click or Shift+drag pans the orbit target smoothly along the ground plane
        const panScale = this.orbitDistance * 0.0012;
        const cosY = Math.cos(this.orbitYaw);
        const sinY = Math.sin(this.orbitYaw);
        this.targetOrbitTarget.x += (-dx * cosY - dy * sinY) * panScale;
        this.targetOrbitTarget.z += (dx * sinY - dy * cosY) * panScale;
      } else {
        // Precision calm orbit rotation
        this.targetOrbitYaw -= dx * 0.0030;
        this.targetOrbitPitch = Math.max(
          0.12,
          Math.min(1.42, this.targetOrbitPitch + dy * 0.0024),
        );
      }
    } else if (this.mode === 'first-person') {
      // Scale look speed with FOV so zoomed-in sightlines remain ultra-precise
      const fovScale = this.fpFov / 54;
      this.targetFpYaw += dx * 0.0017 * fovScale;
      this.targetFpPitch = Math.max(
        -this.fpPitchDownLimit,
        Math.min(this.fpPitchUpLimit, this.targetFpPitch + dy * 0.0015 * fovScale),
      );
    } else if (this.mode === 'plan-2d') {
      const worldPerPx =
        (this.orthoHalfHeight * 2) / Math.max(1, this.canvas.clientHeight);
      this.targetOrthoCenter.x -= dx * worldPerPx;
      this.targetOrthoCenter.y -= dy * worldPerPx;
    }
  };

  private onPointerUp = (e: PointerEvent): void => {
    const wasTracked = this.activePointers.delete(e.pointerId);
    if (!wasTracked) return;

    if (this.activePointers.size === 0) {
      const shouldClick = this.isDragging && !this.dragMoved && !this.isPanning;
      this.isDragging = false;
      this.isPanning = false;
      if (shouldClick && this.onClickCallback) {
        const ndc = this.getPointerNdc(e.clientX, e.clientY);
        this.onClickCallback(ndc.x, ndc.y);
      }
    }
  };

  private onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    const clamped = Math.max(-24, Math.min(24, e.deltaY * 0.075));
    this.applyZoomDelta(clamped);
  };

  private applyZoomDelta(delta: number): void {
    this.transition.active = false;
    if (this.mode === 'overview' || this.mode === 'section') {
      this.targetOrbitDistance = Math.max(
        this.minOrbitDist,
        Math.min(
          this.maxOrbitDist,
          this.targetOrbitDistance * (1 + delta * 0.0042),
        ),
      );
    } else if (this.mode === 'first-person') {
      this.setFpFov(this.targetFpFov + delta * 0.16);
    } else if (this.mode === 'plan-2d') {
      this.targetOrthoHalfHeight = Math.max(
        this.minOrthoHalfHeight,
        Math.min(
          this.maxOrthoHalfHeight,
          this.targetOrthoHalfHeight * (1 + delta * 0.0045),
        ),
      );
    }
  }

  public dispose(): void {
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointercancel', this.onPointerUp);
    this.canvas.removeEventListener('wheel', this.onWheel);
    this.canvas.removeEventListener('dblclick', this.onDoubleClick);
    this.canvas.removeEventListener('contextmenu', this.onContextMenu);
  }
}
