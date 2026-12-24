import * as THREE from 'three';
import type { ComputedSeat } from '../types/venue';
import type { PerformerTarget } from './StageBuilder';
import {
  createHumanSilhouetteGeometry,
  createRaisedDeviceGeometry,
  type FrontPersonMode,
} from './StandingEngine';
import {
  evaluateSightline,
  type SightlineEvaluationResult,
} from '../data/sightlineRules';

export type ViewingPosture = 'seated' | 'seat-standing' | 'standing';

export interface ViewerPhysiology {
  heightCm: number;
  heelCm: number;
  posture: ViewingPosture;
  frontPersonMode: FrontPersonMode;
  frontDevicesRaised: boolean;
}

export interface SightlineAnalysis extends SightlineEvaluationResult {
  eyeHeightM: number;
  eyeWorldPosition: THREE.Vector3;
  mainStageDistanceM: number;
  extendedStageDistanceM: number | null;
  effectiveDistanceM: number;
  horizontalAngleDeg: number;
  elevationDiffM: number;
  occlusionTotalPercent: number;
  occlusionPeoplePercent: number;
  occlusionRailingPercent: number;
  occlusionOverhangPercent: number;
  occlusionFohPercent: number;
  upperBodyBlocked: boolean;
  lowerBodyBlocked: boolean;
  targetPerformerLabel: string;
}

/**
 * Physical eye-height offset above floor (or seat base) in meters:
 * - Standing / Seat-standing: (heightCm + heelCm - 11) / 100
 * - Seated: (45 + heightCm * 0.49 - 11) / 100
 */
export function computeEyeOffsetMeters(
  heightCm: number,
  heelCm: number,
  posture: ViewingPosture,
): number {
  if (posture === 'seated') {
    return (45 + heightCm * 0.49 - 11) / 100;
  }
  return (heightCm + heelCm - 11) / 100;
}

function seatedTopHeightMeters(heightCm: number): number {
  // Seated crown height: 45cm seat pan + ~52% of standing stature
  return (45 + heightCm * 0.52) / 100;
}

function seededNorm(seed: number): number {
  let s = (seed ^ 0x5bd1e995) >>> 0;
  s = Math.imul(s ^ (s >>> 15), 2246822507);
  const u1 = Math.max(1e-4, ((s >>> 0) % 10000) / 10000);
  s = Math.imul(s ^ (s >>> 13), 3266489909);
  const u2 = ((s >>> 0) % 10000) / 10000;
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

export class OcclusionAnalyzer {
  public readonly frontSeatGroup = new THREE.Group();
  private raycaster = new THREE.Raycaster();
  private frontSeatOccluders: THREE.Object3D[] = [];
  private disposables: Array<{ dispose: () => void }> = [];

  private humanGeo: THREE.BufferGeometry;
  private deviceGeo: THREE.BufferGeometry;

  constructor() {
    this.frontSeatGroup.name = 'seated-front-people';
    this.humanGeo = createHumanSilhouetteGeometry();
    this.deviceGeo = createRaisedDeviceGeometry();
  }

  /**
   * Spawns physically accurate front-row spectator silhouettes in the rows
   * immediately ahead of the selected seat so both the 3D first-person view and
   * raycast occlusion respond to frontPersonMode and frontDevicesRaised.
   */
  public buildFrontSpectatorsForSeat(
    seat: ComputedSeat | null,
    allSeats: ComputedSeat[],
    physiology: ViewerPhysiology,
  ): void {
    this.clearFrontSpectators();
    if (!seat || physiology.frontPersonMode === 'off') return;
    if (seat.rowIndex <= 0) return;

    // Find seats in the same section within 1~3 rows ahead near the user's seatNumber
    const candidates = allSeats.filter(
      (s) =>
        s.sectionId === seat.sectionId &&
        s.tierId === seat.tierId &&
        s.rowIndex < seat.rowIndex &&
        s.rowIndex >= seat.rowIndex - 3 &&
        Math.hypot(s.x - seat.x, s.z - seat.z) <= 3.6,
    );

    if (candidates.length === 0) return;

    const bodyMat = new THREE.MeshStandardMaterial({
      color: 0x3a465c,
      roughness: 0.72,
      metalness: 0.12,
    });
    const deviceMat = new THREE.MeshStandardMaterial({
      color: 0xe3ecfa,
      emissive: 0x7aa0d4,
      emissiveIntensity: 0.7,
      roughness: 0.25,
    });
    this.disposables.push(bodyMat, deviceMat);

    const isStandingInSeats = physiology.posture === 'seat-standing';

    for (const front of candidates) {
      const seed =
        front.instanceId * 73856093 ^
        front.row * 19349663 ^
        front.seatNumber * 83492791;

      let personStatureCm = 170;
      if (physiology.frontPersonMode === 'average') {
        personStatureCm = 170;
      } else if (physiology.frontPersonMode === 'worst') {
        personStatureCm = 185;
      } else {
        personStatureCm = Math.max(
          152,
          Math.min(192, 170 + seededNorm(seed) * 7.5),
        );
      }

      const figureTopM = isStandingInSeats
        ? (personStatureCm + 2) / 100
        : seatedTopHeightMeters(personStatureCm);

      const mesh = new THREE.Mesh(this.humanGeo, bodyMat);
      mesh.position.set(front.x, front.y, front.z);
      mesh.rotation.y = front.yaw;
      mesh.scale.set(1, figureTopM, 1);
      mesh.userData.occluderType = 'people';
      this.frontSeatGroup.add(mesh);
      this.frontSeatOccluders.push(mesh);

      // Raised phone / lightstick for immediate front neighbors
      const isDirectFront =
        front.rowIndex === seat.rowIndex - 1 &&
        Math.abs(front.seatNumber - seat.seatNumber) <= 1;
      if (
        physiology.frontDevicesRaised &&
        (isDirectFront || (seed & 3) === 0)
      ) {
        const dev = new THREE.Mesh(this.deviceGeo, deviceMat);
        dev.position.set(front.x, front.y + figureTopM, front.z);
        dev.rotation.y = front.yaw;
        dev.userData.occluderType = 'people';
        this.frontSeatGroup.add(dev);
        this.frontSeatOccluders.push(dev);
      }
    }

    this.frontSeatGroup.updateMatrixWorld(true);
  }

  public clearFrontSpectators(): void {
    while (this.frontSeatGroup.children.length > 0) {
      this.frontSeatGroup.remove(this.frontSeatGroup.children[0]);
    }
    for (const d of this.disposables) d.dispose();
    this.disposables = [];
    this.frontSeatOccluders = [];
  }

  public analyze(params: {
    baseX: number;
    baseY: number;
    baseZ: number;
    physiology: ViewerPhysiology;
    performers: PerformerTarget[];
    mainPerformer: PerformerTarget;
    railingOccluders: THREE.Object3D[];
    overhangOccluders: THREE.Object3D[];
    fohOccluders: THREE.Object3D[];
    crowdOccluders: THREE.Object3D[];
    isStanding: boolean;
  }): SightlineAnalysis {
    const eyeOffsetM = computeEyeOffsetMeters(
      params.physiology.heightCm,
      params.physiology.heelCm,
      params.physiology.posture,
    );
    const eyePos = new THREE.Vector3(
      params.baseX,
      params.baseY + eyeOffsetM,
      params.baseZ,
    );

    const mainDist = eyePos.distanceTo(params.mainPerformer.centerPosition);

    // Check extended stage performers (if any)
    let closestExtended: PerformerTarget | null = null;
    let closestExtendedDist = Infinity;
    for (const p of params.performers) {
      if (p.isMainStage) continue;
      const d = eyePos.distanceTo(p.centerPosition);
      if (d < closestExtendedDist) {
        closestExtendedDist = d;
        closestExtended = p;
      }
    }

    // Effective target for raycast: main stage performer (unless extended stage is significantly closer and in front)
    const activeTarget =
      closestExtended && closestExtendedDist < mainDist * 0.72
        ? closestExtended
        : params.mainPerformer;
    const effectiveDist =
      activeTarget === params.mainPerformer ? mainDist : closestExtendedDist;

    // Horizontal viewing angle relative to main stage center normal (+Z axis)
    const dx = eyePos.x - params.mainPerformer.basePosition.x;
    const dz = eyePos.z - params.mainPerformer.basePosition.z;
    const horizontalAngleDeg = (Math.atan2(dx, Math.max(0.1, dz)) * 180) / Math.PI;
    const elevationDiffM = eyePos.y - activeTarget.basePosition.y;

    // Assemble all active occluders
    const occluders: THREE.Object3D[] = [
      ...params.railingOccluders,
      ...params.overhangOccluders,
      ...params.fohOccluders,
      ...params.crowdOccluders,
      ...this.frontSeatOccluders,
    ];

    for (const obj of occluders) {
      obj.updateMatrixWorld(true);
    }

    let blockedPeople = 0;
    let blockedRailing = 0;
    let blockedOverhang = 0;
    let blockedFoh = 0;
    let upperBlockedCount = 0;
    let upperTotalCount = 0;
    let lowerBlockedCount = 0;
    let lowerTotalCount = 0;

    const dir = new THREE.Vector3();

    for (const sample of activeTarget.samples) {
      if (sample.zone === 'upper') upperTotalCount++;
      else lowerTotalCount++;

      dir.subVectors(sample.position, eyePos);
      const dist = dir.length();
      if (dist < 0.25) continue;
      dir.divideScalar(dist);

      this.raycaster.set(eyePos, dir);
      this.raycaster.near = 0.12;
      this.raycaster.far = dist - 0.14;

      const hits = this.raycaster.intersectObjects(occluders, false);
      if (hits.length > 0) {
        const firstType = this.resolveOccluderType(hits[0].object);
        if (firstType === 'people') blockedPeople++;
        else if (firstType === 'railing') blockedRailing++;
        else if (firstType === 'overhang') blockedOverhang++;
        else if (firstType === 'foh') blockedFoh++;
        else blockedPeople++;

        if (sample.zone === 'upper') upperBlockedCount++;
        else lowerBlockedCount++;
      }
    }

    const totalSamples = Math.max(1, activeTarget.samples.length);
    const occlusionPeoplePercent = Math.round((blockedPeople / totalSamples) * 100);
    const occlusionRailingPercent = Math.round((blockedRailing / totalSamples) * 100);
    const occlusionOverhangPercent = Math.round(
      (blockedOverhang / totalSamples) * 100,
    );
    const occlusionFohPercent = Math.round((blockedFoh / totalSamples) * 100);
    const occlusionTotalPercent = Math.min(
      100,
      Math.round(
        ((blockedPeople + blockedRailing + blockedOverhang + blockedFoh) /
          totalSamples) *
          100,
      ),
    );

    const upperBodyBlocked =
      upperTotalCount > 0 && upperBlockedCount / upperTotalCount >= 0.34;
    const lowerBodyBlocked =
      lowerTotalCount > 0 && lowerBlockedCount / lowerTotalCount >= 0.45;

    const evalRes = evaluateSightline({
      effectiveDistanceM: effectiveDist,
      mainStageDistanceM: mainDist,
      extendedStageDistanceM: closestExtended ? closestExtendedDist : null,
      horizontalAngleDeg,
      elevationDiffM,
      occlusionTotalPercent,
      occlusionPeoplePercent,
      occlusionRailingPercent,
      occlusionOverhangPercent,
      occlusionFohPercent,
      upperBodyBlocked,
      lowerBodyBlocked,
      isStanding: params.isStanding,
    });

    return {
      ...evalRes,
      eyeHeightM: eyePos.y,
      eyeWorldPosition: eyePos,
      mainStageDistanceM: mainDist,
      extendedStageDistanceM: closestExtended ? closestExtendedDist : null,
      effectiveDistanceM: effectiveDist,
      horizontalAngleDeg,
      elevationDiffM,
      occlusionTotalPercent,
      occlusionPeoplePercent,
      occlusionRailingPercent,
      occlusionOverhangPercent,
      occlusionFohPercent,
      upperBodyBlocked,
      lowerBodyBlocked,
      targetPerformerLabel: activeTarget.label,
    };
  }

  private resolveOccluderType(obj: THREE.Object3D): string {
    let cur: THREE.Object3D | null = obj;
    while (cur) {
      if (typeof cur.userData.occluderType === 'string') {
        return cur.userData.occluderType;
      }
      cur = cur.parent;
    }
    return 'people';
  }

  public dispose(): void {
    this.clearFrontSpectators();
    this.humanGeo.dispose();
    this.deviceGeo.dispose();
  }
}
