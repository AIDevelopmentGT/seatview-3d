import * as THREE from 'three';
import type { Polygon2D, StandingZoneConfig } from '../types/concert';
import type { Vec2 } from '../types/venue';
import { GRADE_META } from '../data/sightlineRules';

export type FrontPersonMode = 'off' | 'average' | 'random' | 'worst';

export interface StandingSlot {
  entryNumber: number;
  x: number;
  z: number;
  distFromFenceM: number;
  isFenceRow: boolean;
}

export interface StandingPlacementResult {
  zone: StandingZoneConfig;
  entryNumber: number;
  x: number;
  z: number;
  areaSqm: number;
  fenceLengthM: number;
  fenceRowCapacity: number;
  distFromFenceM: number;
  estimatedRowFromFence: number;
  densityPerSqm: number;
  aheadCount: number;
}

export function computePolygonArea(poly: Polygon2D): number {
  if (poly.length < 3) return 0;
  let sum = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x1, z1] = poly[i];
    const [x2, z2] = poly[(i + 1) % poly.length];
    sum += x1 * z2 - x2 * z1;
  }
  return Math.abs(sum) * 0.5;
}

export function computePolygonCentroid(poly: Polygon2D): Vec2 {
  if (poly.length === 0) return [0, 0];
  let cx = 0;
  let cz = 0;
  for (const [x, z] of poly) {
    cx += x;
    cz += z;
  }
  return [cx / poly.length, cz / poly.length];
}

export function pointInPolygon(x: number, z: number, poly: Polygon2D): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i];
    const [xj, zj] = poly[j];
    const intersect =
      zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function distToSegment(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
): number {
  const dx = bx - ax;
  const dz = bz - az;
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 1e-9) return Math.hypot(px - ax, pz - az);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / lenSq));
  const projX = ax + t * dx;
  const projZ = az + t * dz;
  return Math.hypot(px - projX, pz - projZ);
}

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Unit-height (1.0m) anatomical human silhouette geometry (feet at y=0, crown at y=1.0).
 * Uses smooth rounded cylinders/sphere so close-up first-person views look sleek & realistic.
 */
export function createHumanSilhouetteGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // Lower torso / legs (0.00 ~ 0.50)
  const lower = new THREE.CylinderGeometry(0.15, 0.13, 0.50, 10);
  lower.scale(1.1, 1, 0.65);
  lower.translate(0, 0.25, 0);
  parts.push(lower);

  // Upper torso / shoulders (0.50 ~ 0.82)
  const torso = new THREE.CylinderGeometry(0.20, 0.15, 0.32, 12);
  torso.scale(1.05, 1, 0.58);
  torso.translate(0, 0.66, 0);
  parts.push(torso);

  // Neck (0.82 ~ 0.865)
  const neck = new THREE.CylinderGeometry(0.052, 0.058, 0.05, 8);
  neck.translate(0, 0.845, 0);
  parts.push(neck);

  // Rounded Head (0.865 ~ 1.00 -> ~22cm tall for 170cm person)
  const head = new THREE.SphereGeometry(0.068, 12, 10);
  head.scale(1.12, 1.0, 1.18);
  head.translate(0, 0.932, 0);
  parts.push(head);

  let totalVerts = 0;
  let totalIdx = 0;
  for (const g of parts) {
    totalVerts += g.attributes.position.count;
    totalIdx += g.index ? g.index.count : g.attributes.position.count;
  }
  const pos = new Float32Array(totalVerts * 3);
  const norm = new Float32Array(totalVerts * 3);
  const idx = new Uint32Array(totalIdx);

  let vOff = 0;
  let iOff = 0;
  for (const g of parts) {
    pos.set(g.attributes.position.array as Float32Array, vOff * 3);
    norm.set(g.attributes.normal.array as Float32Array, vOff * 3);
    if (g.index) {
      const a = g.index.array;
      for (let i = 0; i < a.length; i++) idx[iOff + i] = a[i] + vOff;
      iOff += a.length;
    }
    vOff += g.attributes.position.count;
    g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
  merged.setIndex(new THREE.BufferAttribute(idx, 1));
  merged.computeBoundingSphere();
  return merged;
}

/**
 * Raised arm + smartphone / lightstick silhouette geometry (origin at person's head top).
 */
export function createRaisedDeviceGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  // Raised forearm
  const arm = new THREE.BoxGeometry(0.06, 0.26, 0.06);
  arm.translate(0.14, 0.11, 0);
  parts.push(arm);
  // Phone screen / lightstick head
  const device = new THREE.BoxGeometry(0.12, 0.18, 0.05);
  device.translate(0.14, 0.27, 0);
  parts.push(device);

  let totalVerts = 0;
  let totalIdx = 0;
  for (const g of parts) {
    totalVerts += g.attributes.position.count;
    totalIdx += g.index ? g.index.count : g.attributes.position.count;
  }
  const pos = new Float32Array(totalVerts * 3);
  const norm = new Float32Array(totalVerts * 3);
  const idx = new Uint32Array(totalIdx);
  let vOff = 0;
  let iOff = 0;
  for (const g of parts) {
    pos.set(g.attributes.position.array as Float32Array, vOff * 3);
    norm.set(g.attributes.normal.array as Float32Array, vOff * 3);
    if (g.index) {
      const a = g.index.array;
      for (let i = 0; i < a.length; i++) idx[iOff + i] = a[i] + vOff;
      iOff += a.length;
    }
    vOff += g.attributes.position.count;
    g.dispose();
  }
  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
  merged.setIndex(new THREE.BufferAttribute(idx, 1));
  merged.computeBoundingSphere();
  return merged;
}

export class StandingEngine {
  public readonly root = new THREE.Group();
  public readonly zoneMeshes: THREE.Mesh[] = [];
  public crowdOccluders: THREE.Object3D[] = [];

  private zones: StandingZoneConfig[] = [];
  private slotCache = new Map<string, { slots: StandingSlot[]; areaSqm: number; fenceLengthM: number; fenceRowCap: number }>();

  private zoneGroup = new THREE.Group();
  private crowdGroup = new THREE.Group();
  private userMarker: THREE.Mesh | null = null;
  private zoneDisposables: Array<{ dispose: () => void }> = [];
  private crowdDisposables: Array<{ dispose: () => void }> = [];

  private humanGeo: THREE.BufferGeometry;
  private deviceGeo: THREE.BufferGeometry;

  constructor() {
    this.root.name = 'standing-engine-root';
    this.zoneGroup.name = 'standing-zones';
    this.crowdGroup.name = 'standing-crowd';
    this.root.add(this.zoneGroup, this.crowdGroup);

    this.humanGeo = createHumanSilhouetteGeometry();
    this.deviceGeo = createRaisedDeviceGeometry();
  }

  public setZones(zones: StandingZoneConfig[]): void {
    this.zones = zones;
    this.slotCache.clear();
    this.clearZoneMeshes();
    this.clearCrowd();

    const fenceRailMat = new THREE.MeshStandardMaterial({
      color: 0xb9c5d8,
      roughness: 0.35,
      metalness: 0.7,
    });
    const borderMat = new THREE.LineBasicMaterial({ color: 0x62738c });
    this.zoneDisposables.push(fenceRailMat, borderMat);

    for (const zone of zones) {
      if (zone.polygon.length < 3) continue;

      const shape = new THREE.Shape();
      shape.moveTo(zone.polygon[0][0], -zone.polygon[0][1]);
      for (let i = 1; i < zone.polygon.length; i++) {
        shape.lineTo(zone.polygon[i][0], -zone.polygon[i][1]);
      }
      shape.closePath();

      const padGeo = new THREE.ShapeGeometry(shape);
      padGeo.rotateX(-Math.PI / 2);
      const padMat = new THREE.MeshStandardMaterial({
        color: GRADE_META[zone.grade].colorInt,
        transparent: true,
        opacity: 0.24,
        roughness: 0.85,
        side: THREE.DoubleSide,
      });
      this.zoneDisposables.push(padGeo, padMat);

      const padMesh = new THREE.Mesh(padGeo, padMat);
      padMesh.position.y = 0.04;
      padMesh.name = `standing-pad-${zone.id}`;
      padMesh.userData.standingZoneId = zone.id;
      this.zoneGroup.add(padMesh);
      this.zoneMeshes.push(padMesh);

      // Perimeter outline
      const pts = zone.polygon.map(([x, z]) => new THREE.Vector3(x, 0.08, z));
      pts.push(pts[0].clone());
      const lineGeo = new THREE.BufferGeometry().setFromPoints(pts);
      this.zoneDisposables.push(lineGeo);
      this.zoneGroup.add(new THREE.Line(lineGeo, borderMat));

      // Barricade fence rail meshes along fenceEdges (stage-facing front line!)
      const edges =
        zone.fenceEdges.length > 0 ? zone.fenceEdges : [[0, 1] as [number, number]];
      for (const [i0, i1] of edges) {
        const p0 = zone.polygon[i0 % zone.polygon.length];
        const p1 = zone.polygon[i1 % zone.polygon.length];
        if (!p0 || !p1) continue;
        const len = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
        if (len < 0.2) continue;

        const barGeo = new THREE.BoxGeometry(len, 0.08, 0.08);
        const midBarGeo = new THREE.BoxGeometry(len, 0.05, 0.05);
        this.zoneDisposables.push(barGeo, midBarGeo);

        const midX = (p0[0] + p1[0]) / 2;
        const midZ = (p0[1] + p1[1]) / 2;
        const yaw = -Math.atan2(p1[1] - p0[1], p1[0] - p0[0]);

        const topBar = new THREE.Mesh(barGeo, fenceRailMat);
        topBar.position.set(midX, 1.05, midZ);
        topBar.rotation.y = yaw;
        const midBar = new THREE.Mesh(midBarGeo, fenceRailMat);
        midBar.position.set(midX, 0.55, midZ);
        midBar.rotation.y = yaw;
        this.zoneGroup.add(topBar, midBar);
      }
    }

    // Selected standing entry marker ring
    const markerGeo = new THREE.RingGeometry(0.28, 0.42, 24);
    markerGeo.rotateX(-Math.PI / 2);
    const markerMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      side: THREE.DoubleSide,
    });
    this.zoneDisposables.push(markerGeo, markerMat);
    this.userMarker = new THREE.Mesh(markerGeo, markerMat);
    this.userMarker.visible = false;
    this.userMarker.position.y = 0.09;
    this.zoneGroup.add(this.userMarker);
  }

  public getZones(): StandingZoneConfig[] {
    return this.zones;
  }

  public getZoneById(zoneId: string): StandingZoneConfig | undefined {
    return this.zones.find((z) => z.id === zoneId);
  }

  private generateSlotsForZone(
    zone: StandingZoneConfig,
    densityPerSqm: number,
  ): { slots: StandingSlot[]; areaSqm: number; fenceLengthM: number; fenceRowCap: number } {
    const cacheKey = `${zone.id}:${densityPerSqm.toFixed(2)}`;
    const cached = this.slotCache.get(cacheKey);
    if (cached) return cached;

    const poly = zone.polygon;
    const areaSqm = Math.max(1, computePolygonArea(poly));
    const fenceEdges =
      zone.fenceEdges.length > 0 ? zone.fenceEdges : [[0, 1] as [number, number]];
    const centroid = computePolygonCentroid(poly);

    const fenceSegs: Array<[Vec2, Vec2, number]> = [];
    let fenceLengthM = 0;
    for (const [i0, i1] of fenceEdges) {
      const a = poly[i0 % poly.length];
      const b = poly[i1 % poly.length];
      if (!a || !b) continue;
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len > 0.1) {
        fenceSegs.push([a, b, len]);
        fenceLengthM += len;
      }
    }

    const slots: StandingSlot[] = [];
    const fenceShoulderM = 0.48; // Prompt spec: 0.48m per person along barricade fence

    // 1. Fill fence front row first
    for (const [a, b, len] of fenceSegs) {
      const count = Math.max(1, Math.floor(len / fenceShoulderM));
      const dx = (b[0] - a[0]) / len;
      const dz = (b[1] - a[1]) / len;
      // Pick inward normal pointing toward polygon centroid
      let nx = -dz;
      let nz = dx;
      const mx = (a[0] + b[0]) / 2;
      const mz = (a[1] + b[1]) / 2;
      if ((centroid[0] - mx) * nx + (centroid[1] - mz) * nz < 0) {
        nx = -nx;
        nz = -nz;
      }

      for (let i = 0; i < count; i++) {
        const s = (i + 0.5) * (len / count);
        const px = a[0] + dx * s + nx * 0.36;
        const pz = a[1] + dz * s + nz * 0.36;
        if (pointInPolygon(px, pz, poly)) {
          slots.push({
            entryNumber: 0,
            x: px,
            z: pz,
            distFromFenceM: 0.36,
            isFenceRow: true,
          });
        }
      }
    }

    const fenceRowCap = Math.max(1, slots.length);

    // 2. Fill interior behind fence based on densityPerSqm
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const [x, z] of poly) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    }

    const safeDensity = Math.max(1.8, Math.min(7.0, densityPerSqm));
    const step = 1 / Math.sqrt(safeDensity);
    const rand = seededRand(hashString(zone.id) ^ Math.round(safeDensity * 100));

    const interior: StandingSlot[] = [];
    const maxNeeded = Math.max(zone.capacity + 40, Math.round(areaSqm * safeDensity));
    let rowParity = 0;

    for (let z = minZ + step * 0.5; z <= maxZ - step * 0.25; z += step) {
      const xOffset = (rowParity % 2) * (step * 0.5);
      rowParity++;
      for (let x = minX + step * 0.5 + xOffset; x <= maxX - step * 0.25; x += step) {
        const jx = x + (rand() - 0.5) * step * 0.28;
        const jz = z + (rand() - 0.5) * step * 0.28;
        if (!pointInPolygon(jx, jz, poly)) continue;

        let minFenceDist = Infinity;
        for (const [a, b] of fenceSegs) {
          const d = distToSegment(jx, jz, a[0], a[1], b[0], b[1]);
          if (d < minFenceDist) minFenceDist = d;
        }
        if (minFenceDist < 0.72) continue;

        interior.push({
          entryNumber: 0,
          x: jx,
          z: jz,
          distFromFenceM: minFenceDist,
          isFenceRow: false,
        });
      }
    }

    // Sort interior slots by distance to fence (closest first, natural wave expansion)
    interior.sort((a, b) => a.distFromFenceM - b.distFromFenceM);

    // Combine & assign sequential entry numbers 1..N
    const combined = slots.concat(interior.slice(0, maxNeeded));
    for (let i = 0; i < combined.length; i++) {
      combined[i].entryNumber = i + 1;
    }

    const entry = {
      slots: combined,
      areaSqm,
      fenceLengthM,
      fenceRowCap,
    };
    this.slotCache.set(cacheKey, entry);
    return entry;
  }

  public computePlacement(
    zoneId: string,
    entryNumber: number,
    densityPerSqm: number,
  ): StandingPlacementResult | null {
    const zone = this.getZoneById(zoneId);
    if (!zone) return null;

    const clampedEntry = Math.max(1, Math.min(zone.capacity, Math.round(entryNumber)));
    const { slots, areaSqm, fenceLengthM, fenceRowCap } =
      this.generateSlotsForZone(zone, densityPerSqm);

    if (slots.length === 0) {
      const [cx, cz] = computePolygonCentroid(zone.polygon);
      return {
        zone,
        entryNumber: clampedEntry,
        x: cx,
        z: cz,
        areaSqm,
        fenceLengthM,
        fenceRowCapacity: fenceRowCap,
        distFromFenceM: 0.4,
        estimatedRowFromFence: 1,
        densityPerSqm,
        aheadCount: clampedEntry - 1,
      };
    }

    const idx = Math.min(slots.length - 1, clampedEntry - 1);
    const slot = slots[idx];
    const rowDepthM = 1 / Math.sqrt(Math.max(1.8, densityPerSqm));
    const estimatedRowFromFence = slot.isFenceRow
      ? 1
      : Math.max(2, Math.round(slot.distFromFenceM / rowDepthM) + 1);

    return {
      zone,
      entryNumber: clampedEntry,
      x: slot.x,
      z: slot.z,
      areaSqm,
      fenceLengthM,
      fenceRowCapacity: fenceRowCap,
      distFromFenceM: slot.distFromFenceM,
      estimatedRowFromFence,
      densityPerSqm,
      aheadCount: clampedEntry - 1,
    };
  }

  /**
   * Renders the standing crowd silhouettes (InstancedMesh) in the active standing zone
   * ahead of (and slightly around) the user's entry number so first-person standing view
   * and raycast occlusion realistically reflect the crowd density, height distribution,
   * and raised phones/lightsticks.
   */
  public renderStandingCrowd(
    activeZoneId: string | null,
    entryNumber: number,
    densityPerSqm: number,
    frontMode: FrontPersonMode,
    devicesRaised: boolean,
    stageTarget: Vec2,
  ): StandingPlacementResult | null {
    this.clearCrowd();

    if (!activeZoneId) {
      if (this.userMarker) this.userMarker.visible = false;
      return null;
    }

    const placement = this.computePlacement(
      activeZoneId,
      entryNumber,
      densityPerSqm,
    );
    if (!placement) return null;

    if (this.userMarker) {
      this.userMarker.visible = true;
      this.userMarker.position.set(placement.x, 0.09, placement.z);
    }

    if (frontMode === 'off') {
      return placement;
    }

    const { slots } = this.generateSlotsForZone(placement.zone, densityPerSqm);
    // Render everyone ahead of the user + a few beside/behind for peripheral realism (cap 900 for crisp perf)
    const renderLimit = Math.min(slots.length, Math.max(placement.entryNumber + 60, 120), 900);
    const crowdSlots: StandingSlot[] = [];

    for (let i = 0; i < renderLimit; i++) {
      const s = slots[i];
      if (s.entryNumber === placement.entryNumber) continue;
      const distToUser = Math.hypot(s.x - placement.x, s.z - placement.z);
      if (distToUser < 0.42) continue; // Keep personal space clear of camera near plane
      crowdSlots.push(s);
    }

    if (crowdSlots.length === 0) return placement;

    const rand = seededRand(hashString(activeZoneId) ^ 0x9e3779b9);

    const bodyMat = new THREE.MeshStandardMaterial({
      color: 0x3a465c,
      roughness: 0.72,
      metalness: 0.12,
    });
    const deviceMat = new THREE.MeshStandardMaterial({
      color: 0xdce7f7,
      emissive: 0x6a8ab8,
      emissiveIntensity: 0.65,
      roughness: 0.3,
    });
    this.crowdDisposables.push(bodyMat, deviceMat);

    const bodyInst = new THREE.InstancedMesh(
      this.humanGeo,
      bodyMat,
      crowdSlots.length,
    );
    bodyInst.name = 'standing-crowd-bodies';
    bodyInst.userData.occluderType = 'people';

    const dummy = new THREE.Object3D();
    const devicePositions: Array<{ x: number; y: number; z: number; yaw: number }> = [];

    for (let i = 0; i < crowdSlots.length; i++) {
      const s = crowdSlots[i];

      let h = 1.70;
      if (frontMode === 'average') {
        h = 1.70;
      } else if (frontMode === 'worst') {
        // Worst case: tall audience 1.83~1.88m right in front
        const distToUser = Math.hypot(s.x - placement.x, s.z - placement.z);
        h = distToUser < 4.5 ? 1.85 : 1.78 + rand() * 0.08;
      } else {
        // Normal distribution (Box-Muller): mean 1.70m, std 0.075m
        const u1 = Math.max(1e-5, rand());
        const u2 = rand();
        const zNorm = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
        h = Math.max(1.52, Math.min(1.92, 1.70 + zNorm * 0.075));
      }

      const yaw = Math.atan2(stageTarget[0] - s.x, stageTarget[1] - s.z);
      dummy.position.set(s.x, 0, s.z);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(1, h, 1);
      dummy.updateMatrix();
      bodyInst.setMatrixAt(i, dummy.matrix);

      // Subtle shade variation so crowd silhouette reads with depth
      const shade = 0.85 + rand() * 0.3;
      bodyInst.setColorAt(
        i,
        new THREE.Color(0.18 * shade, 0.22 * shade, 0.29 * shade),
      );

      if (devicesRaised && rand() < 0.34) {
        devicePositions.push({ x: s.x, y: h, z: s.z, yaw });
      }
    }

    bodyInst.instanceMatrix.needsUpdate = true;
    if (bodyInst.instanceColor) bodyInst.instanceColor.needsUpdate = true;
    bodyInst.computeBoundingSphere();
    this.crowdGroup.add(bodyInst);
    this.crowdOccluders.push(bodyInst);

    if (devicePositions.length > 0) {
      const devInst = new THREE.InstancedMesh(
        this.deviceGeo,
        deviceMat,
        devicePositions.length,
      );
      devInst.name = 'standing-crowd-devices';
      devInst.userData.occluderType = 'people';

      for (let i = 0; i < devicePositions.length; i++) {
        const d = devicePositions[i];
        dummy.position.set(d.x, d.y, d.z);
        dummy.rotation.set(0, d.yaw, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        devInst.setMatrixAt(i, dummy.matrix);
      }
      devInst.instanceMatrix.needsUpdate = true;
      devInst.computeBoundingSphere();
      this.crowdGroup.add(devInst);
      this.crowdOccluders.push(devInst);
    }

    this.crowdGroup.updateMatrixWorld(true);
    return placement;
  }

  public clearCrowd(): void {
    while (this.crowdGroup.children.length > 0) {
      this.crowdGroup.remove(this.crowdGroup.children[0]);
    }
    for (const d of this.crowdDisposables) d.dispose();
    this.crowdDisposables = [];
    this.crowdOccluders = [];
  }

  private clearZoneMeshes(): void {
    while (this.zoneGroup.children.length > 0) {
      this.zoneGroup.remove(this.zoneGroup.children[0]);
    }
    for (const d of this.zoneDisposables) d.dispose();
    this.zoneDisposables = [];
    this.zoneMeshes.length = 0;
    this.userMarker = null;
  }

  public dispose(): void {
    this.clearCrowd();
    this.clearZoneMeshes();
    this.humanGeo.dispose();
    this.deviceGeo.dispose();
  }
}
