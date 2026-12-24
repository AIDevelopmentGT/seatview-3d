import * as THREE from 'three';
import type { ConcertPreset, Polygon2D } from '../types/concert';

export interface PerformerSamplePoint {
  position: THREE.Vector3;
  zone: 'upper' | 'lower';
  label: string;
}

export interface PerformerTarget {
  id: string;
  label: string;
  isMainStage: boolean;
  basePosition: THREE.Vector3;
  centerPosition: THREE.Vector3;
  samples: PerformerSamplePoint[];
}

export interface StageBuildResult {
  root: THREE.Group;
  performers: PerformerTarget[];
  mainPerformer: PerformerTarget;
  fohOccluders: THREE.Object3D[];
  dispose: () => void;
}

function extrudePolygon2D(polygon: Polygon2D, height: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  if (polygon.length < 3) {
    return new THREE.BoxGeometry(1, height, 1);
  }
  // Map world (x, z) -> Shape (x, -z) so rotateX(-PI/2) restores exact (x, +y, z)
  shape.moveTo(polygon[0][0], -polygon[0][1]);
  for (let i = 1; i < polygon.length; i++) {
    shape.lineTo(polygon[i][0], -polygon[i][1]);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: height,
    bevelEnabled: false,
  });
  geo.rotateX(-Math.PI / 2);
  return geo;
}

function createMainLedTexture(concertName: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#0F141D';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Subtle architectural vertical light panels (clean monochrome/warm amber)
    const cols = 12;
    for (let i = 0; i < cols; i++) {
      const x = (i / cols) * canvas.width;
      const w = canvas.width / cols - 6;
      const grad = ctx.createLinearGradient(0, 0, 0, canvas.height);
      grad.addColorStop(0, 'rgba(218, 228, 245, 0.14)');
      grad.addColorStop(0.55, 'rgba(229, 169, 59, 0.08)');
      grad.addColorStop(1, 'rgba(15, 20, 29, 0.02)');
      ctx.fillStyle = grad;
      ctx.fillRect(x + 3, 24, w, canvas.height - 48);
    }

    // Technical grid lines
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.lineWidth = 2;
    ctx.strokeRect(20, 20, canvas.width - 40, canvas.height - 40);

    // Center live-stage cue graphic
    ctx.fillStyle = 'rgba(243, 246, 250, 0.92)';
    ctx.font = '700 44px Pretendard, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('MAIN STAGE LED', canvas.width / 2, canvas.height * 0.44);

    ctx.fillStyle = 'rgba(176, 188, 206, 0.85)';
    ctx.font = '500 22px Pretendard, sans-serif';
    ctx.fillText(concertName.slice(0, 38), canvas.width / 2, canvas.height * 0.58);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSideScreenTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 384;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#121824';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Simulated close-up IMAG camera feed of 170cm performer
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.lineWidth = 3;
    ctx.strokeRect(12, 12, canvas.width - 24, canvas.height - 24);

    // Silhouette head + shoulders in close-up
    ctx.fillStyle = '#CFD8E6';
    ctx.beginPath();
    ctx.arc(256, 138, 44, 0, Math.PI * 2);
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(154, 344);
    ctx.quadraticCurveTo(164, 212, 256, 204);
    ctx.quadraticCurveTo(348, 212, 358, 344);
    ctx.closePath();
    ctx.fill();

    // REC / IMAG live indicator
    ctx.fillStyle = '#E5A93B';
    ctx.fillRect(28, 28, 12, 12);
    ctx.fillStyle = '#D7E0EE';
    ctx.font = '700 18px Pretendard, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('IMAG CAM 01', 48, 40);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildPerformer170cm(
  x: number,
  stageTopY: number,
  z: number,
  id: string,
  label: string,
  isMainStage: boolean,
  geos: THREE.BufferGeometry[],
  mats: THREE.Material[],
): { group: THREE.Group; target: PerformerTarget } {
  const group = new THREE.Group();
  group.name = `performer-${id}`;
  group.position.set(x, stageTopY, z);

  // High-contrast warm ivory figure so 170cm scale reads cleanly from 10m to 85m
  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0xeaf0fa,
    emissive: 0x3b4860,
    emissiveIntensity: 0.45,
    roughness: 0.4,
    metalness: 0.1,
  });
  const accentMat = new THREE.MeshBasicMaterial({
    color: 0xe5a93b,
  });
  mats.push(bodyMat, accentMat);

  // Total height = 1.70m exact
  // Legs: 0.00 ~ 0.84m
  const legGeo = new THREE.CylinderGeometry(0.068, 0.055, 0.84, 8);
  geos.push(legGeo);
  const leftLeg = new THREE.Mesh(legGeo, bodyMat);
  leftLeg.position.set(-0.11, 0.42, 0);
  const rightLeg = new THREE.Mesh(legGeo, bodyMat);
  rightLeg.position.set(0.11, 0.42, 0);
  group.add(leftLeg, rightLeg);

  // Torso: 0.84 ~ 1.40m
  const torsoGeo = new THREE.CylinderGeometry(0.19, 0.145, 0.56, 10);
  geos.push(torsoGeo);
  const torso = new THREE.Mesh(torsoGeo, bodyMat);
  torso.position.set(0, 1.12, 0);
  group.add(torso);

  // Arms: 0.85 ~ 1.38m
  const armGeo = new THREE.CylinderGeometry(0.048, 0.04, 0.52, 7);
  geos.push(armGeo);
  const leftArm = new THREE.Mesh(armGeo, bodyMat);
  leftArm.position.set(-0.24, 1.11, 0);
  leftArm.rotation.z = 0.08;
  const rightArm = new THREE.Mesh(armGeo, bodyMat);
  rightArm.position.set(0.24, 1.11, 0);
  rightArm.rotation.z = -0.08;
  group.add(leftArm, rightArm);

  // Head: center at 1.57m, radius 0.125m -> top at 1.70m exact
  const headGeo = new THREE.SphereGeometry(0.125, 14, 12);
  geos.push(headGeo);
  const head = new THREE.Mesh(headGeo, bodyMat);
  head.position.set(0, 1.575, 0);
  group.add(head);

  // Ground reference ring around performer feet
  const ringGeo = new THREE.RingGeometry(0.32, 0.4, 24);
  ringGeo.rotateX(-Math.PI / 2);
  geos.push(ringGeo);
  const ring = new THREE.Mesh(ringGeo, accentMat);
  ring.position.set(0, 0.015, 0);
  group.add(ring);

  // 18 anatomical sample points for Raycasting occlusion analysis
  const sampleOffsets: Array<{
    dx: number;
    dy: number;
    dz: number;
    zone: 'upper' | 'lower';
    label: string;
  }> = [
    // Upper body (9 points)
    { dx: 0, dy: 1.66, dz: 0, zone: 'upper', label: 'head-top' },
    { dx: 0, dy: 1.56, dz: 0.05, zone: 'upper', label: 'face' },
    { dx: 0, dy: 1.45, dz: 0, zone: 'upper', label: 'neck' },
    { dx: -0.18, dy: 1.36, dz: 0, zone: 'upper', label: 'shoulder-l' },
    { dx: 0.18, dy: 1.36, dz: 0, zone: 'upper', label: 'shoulder-r' },
    { dx: 0, dy: 1.28, dz: 0.04, zone: 'upper', label: 'chest-center' },
    { dx: -0.12, dy: 1.16, dz: 0, zone: 'upper', label: 'torso-l' },
    { dx: 0.12, dy: 1.16, dz: 0, zone: 'upper', label: 'torso-r' },
    { dx: 0, dy: 1.02, dz: 0.03, zone: 'upper', label: 'mid-torso' },
    // Lower body (9 points)
    { dx: 0, dy: 0.88, dz: 0, zone: 'lower', label: 'waist' },
    { dx: -0.12, dy: 0.78, dz: 0, zone: 'lower', label: 'hip-l' },
    { dx: 0.12, dy: 0.78, dz: 0, zone: 'lower', label: 'hip-r' },
    { dx: -0.11, dy: 0.62, dz: 0, zone: 'lower', label: 'thigh-l' },
    { dx: 0.11, dy: 0.62, dz: 0, zone: 'lower', label: 'thigh-r' },
    { dx: -0.11, dy: 0.44, dz: 0, zone: 'lower', label: 'knee-l' },
    { dx: 0.11, dy: 0.44, dz: 0, zone: 'lower', label: 'knee-r' },
    { dx: -0.11, dy: 0.18, dz: 0, zone: 'lower', label: 'foot-l' },
    { dx: 0.11, dy: 0.18, dz: 0, zone: 'lower', label: 'foot-r' },
  ];

  const samples: PerformerSamplePoint[] = sampleOffsets.map((o) => ({
    position: new THREE.Vector3(x + o.dx, stageTopY + o.dy, z + o.dz),
    zone: o.zone,
    label: o.label,
  }));

  const target: PerformerTarget = {
    id,
    label,
    isMainStage,
    basePosition: new THREE.Vector3(x, stageTopY, z),
    centerPosition: new THREE.Vector3(x, stageTopY + 1.15, z),
    samples,
  };

  return { group, target };
}

export class StageBuilder {
  public build(concert: ConcertPreset): StageBuildResult {
    const root = new THREE.Group();
    root.name = `concert-${concert.id}`;

    const geos: THREE.BufferGeometry[] = [];
    const mats: THREE.Material[] = [];
    const texs: THREE.Texture[] = [];
    const fohOccluders: THREE.Object3D[] = [];
    const performers: PerformerTarget[] = [];

    const stageDeckMat = new THREE.MeshStandardMaterial({
      color: 0x1e2431,
      roughness: 0.55,
      metalness: 0.25,
    });
    const stageTrimMat = new THREE.LineBasicMaterial({
      color: 0x7384a1,
    });
    const trussMat = new THREE.MeshStandardMaterial({
      color: 0x454e5e,
      roughness: 0.4,
      metalness: 0.78,
    });
    const fohMat = new THREE.MeshStandardMaterial({
      color: 0x202736,
      roughness: 0.72,
      metalness: 0.22,
    });
    mats.push(stageDeckMat, stageTrimMat, trussMat, fohMat);

    // 1. Main Stage Deck
    const mainGeo = extrudePolygon2D(
      concert.mainStage.polygon,
      concert.mainStage.height,
    );
    geos.push(mainGeo);
    const mainMesh = new THREE.Mesh(mainGeo, stageDeckMat);
    mainMesh.name = 'main-stage';
    root.add(mainMesh);

    const mainEdges = new THREE.EdgesGeometry(mainGeo, 25);
    geos.push(mainEdges);
    root.add(new THREE.LineSegments(mainEdges, stageTrimMat));

    // Main LED Screen
    const ledTex = createMainLedTexture(concert.concertName);
    texs.push(ledTex);
    const ledMat = new THREE.MeshBasicMaterial({ map: ledTex });
    mats.push(ledMat);
    const ledCfg = concert.mainStage.ledWall;
    const ledGeo = new THREE.BoxGeometry(ledCfg.width, ledCfg.height, 0.4);
    geos.push(ledGeo);
    const ledMesh = new THREE.Mesh(ledGeo, ledMat);
    ledMesh.position.set(
      ledCfg.x ?? 0,
      concert.mainStage.height + ledCfg.height / 2 + 0.35,
      ledCfg.z,
    );
    ledMesh.name = 'main-led-wall';
    root.add(ledMesh);

    // Auxiliary Side IMAG Screens
    if (concert.mainStage.sideScreens.length > 0) {
      const sideTex = createSideScreenTexture();
      texs.push(sideTex);
      const sideMat = new THREE.MeshBasicMaterial({ map: sideTex });
      mats.push(sideMat);

      for (let i = 0; i < concert.mainStage.sideScreens.length; i++) {
        const sc = concert.mainStage.sideScreens[i];
        const scGeo = new THREE.BoxGeometry(sc.width, sc.height, 0.28);
        geos.push(scGeo);
        const scMesh = new THREE.Mesh(scGeo, sideMat);
        scMesh.position.set(sc.x, sc.y, sc.z);
        scMesh.rotation.y = (sc.yawDeg * Math.PI) / 180;
        scMesh.name = `side-screen-${i}`;
        root.add(scMesh);
      }
    }

    // Overhead Stage Truss Rig
    const trussW = Math.max(12, ledCfg.width + 6);
    const trussY = concert.mainStage.trussHeight;
    const trussZ = ledCfg.z + 4.2;
    const beamGeo = new THREE.BoxGeometry(trussW, 0.55, 0.55);
    const pillarGeo = new THREE.BoxGeometry(0.5, trussY, 0.5);
    geos.push(beamGeo, pillarGeo);

    const frontBeam = new THREE.Mesh(beamGeo, trussMat);
    frontBeam.position.set(ledCfg.x ?? 0, trussY, trussZ);
    const backBeam = new THREE.Mesh(beamGeo, trussMat);
    backBeam.position.set(ledCfg.x ?? 0, trussY, ledCfg.z + 0.3);
    const leftPillar = new THREE.Mesh(pillarGeo, trussMat);
    leftPillar.position.set((ledCfg.x ?? 0) - trussW / 2, trussY / 2, trussZ);
    const rightPillar = new THREE.Mesh(pillarGeo, trussMat);
    rightPillar.position.set((ledCfg.x ?? 0) + trussW / 2, trussY / 2, trussZ);
    root.add(frontBeam, backBeam, leftPillar, rightPillar);

    // Main stage 170cm performer
    const [mpx, mpz] = concert.mainStage.performerPoint;
    const mainPerf = buildPerformer170cm(
      mpx,
      concert.mainStage.height,
      mpz,
      'main',
      '본무대 공연자 (170cm)',
      true,
      geos,
      mats,
    );
    root.add(mainPerf.group);
    performers.push(mainPerf.target);

    // 2. Extended Stages (runway, T-thrust, cross, island)
    for (const ext of concert.extendedStages) {
      const extGeo = extrudePolygon2D(ext.polygon, ext.height);
      geos.push(extGeo);
      const extMesh = new THREE.Mesh(extGeo, stageDeckMat);
      extMesh.name = `extended-stage-${ext.id}`;
      root.add(extMesh);

      const extEdges = new THREE.EdgesGeometry(extGeo, 25);
      geos.push(extEdges);
      root.add(new THREE.LineSegments(extEdges, stageTrimMat));

      if (ext.performerPoint) {
        const [epx, epz] = ext.performerPoint;
        const extPerf = buildPerformer170cm(
          epx,
          ext.height,
          epz,
          ext.id,
          `${ext.name} 공연자 (170cm)`,
          false,
          geos,
          mats,
        );
        root.add(extPerf.group);
        performers.push(extPerf.target);
      }
    }

    // 3. FOH Console Booth (occluder)
    if (concert.fohBooth && concert.fohBooth.polygon.length >= 3) {
      const fohGeo = extrudePolygon2D(
        concert.fohBooth.polygon,
        concert.fohBooth.height,
      );
      geos.push(fohGeo);
      const fohMesh = new THREE.Mesh(fohGeo, fohMat);
      fohMesh.name = 'foh-console-booth';
      fohMesh.userData.occluderType = 'foh';
      root.add(fohMesh);
      fohOccluders.push(fohMesh);

      const fohEdges = new THREE.EdgesGeometry(fohGeo, 25);
      geos.push(fohEdges);
      root.add(new THREE.LineSegments(fohEdges, stageTrimMat));
    }

    return {
      root,
      performers,
      mainPerformer: mainPerf.target,
      fohOccluders,
      dispose: () => {
        for (const g of geos) g.dispose();
        for (const m of mats) m.dispose();
        for (const t of texs) t.dispose();
      },
    };
  }
}
