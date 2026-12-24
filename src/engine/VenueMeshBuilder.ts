import * as THREE from 'three';
import type {
  ComputedSeat,
  SeatGrade,
  SectionDefinition,
  TierDefinition,
  VenueDefinition,
} from '../types/venue';
import { GRADE_META } from '../data/sightlineRules';

export interface SectionBoundsInfo {
  tierId: string;
  tierName: string;
  sectionId: string;
  sectionName: string;
  center: THREE.Vector3;
  radius: number;
  defaultGrade: SeatGrade;
  seatCount: number;
  frontRowCenter: THREE.Vector3;
}

export interface VenueBuildResult {
  root: THREE.Group;
  seats: ComputedSeat[];
  seatById: Map<string, ComputedSeat>;
  seatInstancedMesh: THREE.InstancedMesh;
  photoMarkersMesh: THREE.InstancedMesh | null;
  sectionHitMeshes: THREE.Mesh[];
  sectionInfos: Map<string, SectionBoundsInfo>;
  railingOccluders: THREE.Object3D[];
  overhangOccluders: THREE.Object3D[];
  dispose: () => void;
}

function degToRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

function getSeatsInRow(section: SectionDefinition, rowIndex: number): number {
  if (typeof section.seatsPerRow === 'number') {
    return section.seatsPerRow;
  }
  const idx = Math.min(rowIndex, section.seatsPerRow.length - 1);
  return section.seatsPerRow[Math.max(0, idx)] ?? 10;
}

/**
 * Merges seat pan + backrest + subtle side arms into a single low-poly BufferGeometry
 * so all seats in a venue render in ONE InstancedMesh draw call.
 */
function createMergedSeatGeometry(): THREE.BufferGeometry {
  const parts: THREE.BoxGeometry[] = [];

  // Seat pan: centered at y=0.43m (top at 0.45m matching seated eye formula)
  const pan = new THREE.BoxGeometry(0.46, 0.08, 0.44);
  pan.translate(0, 0.41, 0.02);
  parts.push(pan);

  // Backrest: behind pan along -Z in local space (seat faces +Z)
  const back = new THREE.BoxGeometry(0.46, 0.46, 0.08);
  back.translate(0, 0.66, -0.18);
  parts.push(back);

  // Pedestal support
  const leg = new THREE.BoxGeometry(0.28, 0.37, 0.24);
  leg.translate(0, 0.185, 0);
  parts.push(leg);

  let totalVerts = 0;
  let totalIndices = 0;
  for (const g of parts) {
    totalVerts += g.attributes.position.count;
    totalIndices += g.index ? g.index.count : g.attributes.position.count;
  }

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const indices = new Uint32Array(totalIndices);

  let vOffset = 0;
  let iOffset = 0;
  for (const g of parts) {
    const pos = g.attributes.position.array as Float32Array;
    const norm = g.attributes.normal.array as Float32Array;
    positions.set(pos, vOffset * 3);
    normals.set(norm, vOffset * 3);

    if (g.index) {
      const idx = g.index.array;
      for (let i = 0; i < idx.length; i++) {
        indices[iOffset + i] = idx[i] + vOffset;
      }
      iOffset += idx.length;
    }
    vOffset += g.attributes.position.count;
    g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setIndex(new THREE.BufferAttribute(indices, 1));
  merged.computeBoundingSphere();
  return merged;
}

function createFloorGridTexture(width: number, depth: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#141821';
    ctx.fillRect(0, 0, size, size);

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.045)';
    ctx.lineWidth = 1;
    const step = size / 16;
    for (let i = 0; i <= 16; i++) {
      const p = i * step;
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, p);
      ctx.lineTo(size, p);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(Math.max(2, Math.round(width / 12)), Math.max(2, Math.round(depth / 12)));
  return tex;
}

/**
 * Builds an extruded curved arc strip mesh (used for concrete riser steps,
 * balcony slabs, overhangs, and section click targets).
 */
function createArcSlabGeometry(
  cx: number,
  cz: number,
  innerRx: number,
  innerRz: number,
  outerRx: number,
  outerRz: number,
  startDeg: number,
  endDeg: number,
  yBottom: number,
  yTop: number,
  segments = 16,
): THREE.BufferGeometry {
  const startRad = degToRad(startDeg);
  const endRad = degToRad(endDeg);

  const vertices: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const a = startRad + (endRad - startRad) * t;
    const sinA = Math.sin(a);
    const cosA = Math.cos(a);

    const ix = cx + innerRx * sinA;
    const iz = cz + innerRz * cosA;
    const ox = cx + outerRx * sinA;
    const oz = cz + outerRz * cosA;

    // 4 verts per slice: 0=innerTop, 1=outerTop, 2=innerBot, 3=outerBot
    vertices.push(ix, yTop, iz);
    vertices.push(ox, yTop, oz);
    vertices.push(ix, yBottom, iz);
    vertices.push(ox, yBottom, oz);
  }

  for (let i = 0; i < segments; i++) {
    const a = i * 4;
    const b = (i + 1) * 4;
    // Top face
    indices.push(a + 0, a + 1, b + 1, a + 0, b + 1, b + 0);
    // Bottom face
    indices.push(a + 2, b + 3, a + 3, a + 2, b + 2, b + 3);
    // Inner face (facing audience/stage)
    indices.push(a + 0, b + 0, b + 2, a + 0, b + 2, a + 2);
    // Outer face
    indices.push(a + 1, a + 3, b + 3, a + 1, b + 3, b + 1);
  }

  // Start & end caps
  indices.push(0, 2, 3, 0, 3, 1);
  const last = segments * 4;
  indices.push(last + 0, last + 1, last + 3, last + 0, last + 3, last + 2);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export class VenueMeshBuilder {
  private selectedSeatId: string | null = null;
  private hoveredSeatId: string | null = null;
  private currentBuild: VenueBuildResult | null = null;
  private baseGradeColors = new Map<number, THREE.Color>();

  public build(
    venue: VenueDefinition,
    gradeOverrides: Record<string, SeatGrade> = {},
  ): VenueBuildResult {
    const root = new THREE.Group();
    root.name = `venue-${venue.id}`;

    const geometriesToDispose: THREE.BufferGeometry[] = [];
    const materialsToDispose: THREE.Material[] = [];
    const texturesToDispose: THREE.Texture[] = [];

    const railingOccluders: THREE.Object3D[] = [];
    const overhangOccluders: THREE.Object3D[] = [];
    const sectionHitMeshes: THREE.Mesh[] = [];
    const sectionInfos = new Map<string, SectionBoundsInfo>();

    // 1. Floor
    const floorTex = createFloorGridTexture(
      venue.floorBounds.width,
      venue.floorBounds.depth,
    );
    texturesToDispose.push(floorTex);
    const floorMat = new THREE.MeshStandardMaterial({
      map: floorTex,
      roughness: 0.92,
      metalness: 0.08,
    });
    materialsToDispose.push(floorMat);

    let floorGeo: THREE.BufferGeometry;
    if (venue.floorBounds.shape === 'ellipse') {
      floorGeo = new THREE.CylinderGeometry(1, 1, 0.25, 64);
      floorGeo.scale(
        venue.architecture.wallRadiusX,
        1,
        venue.architecture.wallRadiusZ,
      );
      floorGeo.translate(
        venue.floorBounds.center[0],
        -0.125,
        venue.floorBounds.center[1],
      );
    } else {
      floorGeo = new THREE.BoxGeometry(
        venue.architecture.wallRadiusX * 2.1,
        0.25,
        venue.architecture.wallRadiusZ * 2.1,
      );
      floorGeo.translate(
        venue.floorBounds.center[0],
        -0.125,
        venue.floorBounds.center[1],
      );
    }
    geometriesToDispose.push(floorGeo);
    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.name = 'venue-floor';
    root.add(floorMesh);

    // 2. Architectural perimeter shell & roof ring (subtle dark enclosure)
    this.buildArchitectureShell(
      venue,
      root,
      geometriesToDispose,
      materialsToDispose,
    );

    // 3. Shared structural materials
    const concreteMat = new THREE.MeshStandardMaterial({
      color: 0x1b202b,
      roughness: 0.88,
      metalness: 0.06,
    });
    const overhangMat = new THREE.MeshStandardMaterial({
      color: 0x151923,
      roughness: 0.92,
      metalness: 0.05,
      side: THREE.DoubleSide,
    });
    const railMetalMat = new THREE.MeshStandardMaterial({
      color: 0x8f9aa8,
      roughness: 0.35,
      metalness: 0.72,
    });
    const railGlassMat = new THREE.MeshStandardMaterial({
      color: 0x7cb0d8,
      transparent: true,
      opacity: 0.28,
      roughness: 0.15,
      metalness: 0.1,
      side: THREE.DoubleSide,
    });
    const hitMat = new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    materialsToDispose.push(
      concreteMat,
      overhangMat,
      railMetalMat,
      railGlassMat,
      hitMat,
    );

    // 4. Compute all seat coordinates + build concrete risers, railings, overhangs
    const photoMap = new Map<string, string>();
    for (const marker of venue.photoSeatMarkers) {
      photoMap.set(marker.seatId, marker.note);
    }

    const seats: ComputedSeat[] = [];
    const seatById = new Map<string, ComputedSeat>();

    for (const tier of venue.tiers) {
      this.buildTierStructure(
        venue,
        tier,
        gradeOverrides,
        photoMap,
        seats,
        seatById,
        root,
        concreteMat,
        overhangMat,
        railMetalMat,
        railGlassMat,
        hitMat,
        sectionHitMeshes,
        sectionInfos,
        railingOccluders,
        overhangOccluders,
        geometriesToDispose,
      );
    }

    // 5. Build single InstancedMesh for ALL seats
    const seatGeo = createMergedSeatGeometry();
    geometriesToDispose.push(seatGeo);
    const seatMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.62,
      metalness: 0.12,
    });
    materialsToDispose.push(seatMat);

    const seatInstancedMesh = new THREE.InstancedMesh(
      seatGeo,
      seatMat,
      Math.max(1, seats.length),
    );
    seatInstancedMesh.name = 'venue-seats-instanced';
    seatInstancedMesh.instanceMatrix.setUsage(THREE.StaticDrawUsage);

    const dummy = new THREE.Object3D();
    this.baseGradeColors.clear();

    for (let i = 0; i < seats.length; i++) {
      const s = seats[i];
      dummy.position.set(s.x, s.y, s.z);
      dummy.rotation.set(0, s.yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      seatInstancedMesh.setMatrixAt(i, dummy.matrix);

      const baseCol = new THREE.Color(GRADE_META[s.grade].colorInt);
      this.baseGradeColors.set(i, baseCol);
      seatInstancedMesh.setColorAt(i, baseCol);
    }
    seatInstancedMesh.instanceMatrix.needsUpdate = true;
    if (seatInstancedMesh.instanceColor) {
      seatInstancedMesh.instanceColor.needsUpdate = true;
    }
    root.add(seatInstancedMesh);

    // 6. Photo seat markers (blue floating dots above registered seats)
    const photoSeats = seats.filter((s) => s.hasPhotoMarker);
    let photoMarkersMesh: THREE.InstancedMesh | null = null;
    if (photoSeats.length > 0) {
      const markerGeo = new THREE.SphereGeometry(0.18, 12, 10);
      const markerMat = new THREE.MeshBasicMaterial({
        color: 0x3b9ee5,
      });
      geometriesToDispose.push(markerGeo);
      materialsToDispose.push(markerMat);

      photoMarkersMesh = new THREE.InstancedMesh(
        markerGeo,
        markerMat,
        photoSeats.length,
      );
      photoMarkersMesh.name = 'photo-seat-markers';
      photoMarkersMesh.userData.seatIds = photoSeats.map((s) => s.seatId);

      for (let i = 0; i < photoSeats.length; i++) {
        const s = photoSeats[i];
        dummy.position.set(s.x, s.y + 1.12, s.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        photoMarkersMesh.setMatrixAt(i, dummy.matrix);
      }
      photoMarkersMesh.instanceMatrix.needsUpdate = true;
      root.add(photoMarkersMesh);
    }

    const result: VenueBuildResult = {
      root,
      seats,
      seatById,
      seatInstancedMesh,
      photoMarkersMesh,
      sectionHitMeshes,
      sectionInfos,
      railingOccluders,
      overhangOccluders,
      dispose: () => {
        for (const g of geometriesToDispose) g.dispose();
        for (const m of materialsToDispose) m.dispose();
        for (const t of texturesToDispose) t.dispose();
      },
    };

    this.currentBuild = result;
    this.selectedSeatId = null;
    this.hoveredSeatId = null;
    return result;
  }

  private buildArchitectureShell(
    venue: VenueDefinition,
    root: THREE.Group,
    geos: THREE.BufferGeometry[],
    mats: THREE.Material[],
  ): void {
    const wallMat = new THREE.MeshStandardMaterial({
      color: 0x10141e,
      roughness: 0.94,
      metalness: 0.08,
      side: THREE.BackSide,
    });
    const ribMat = new THREE.LineBasicMaterial({
      color: 0x38455d,
      transparent: true,
      opacity: 0.78,
    });
    const beamMat = new THREE.MeshStandardMaterial({
      color: 0x242c3c,
      roughness: 0.65,
      metalness: 0.45,
    });
    const suiteGlassMat = new THREE.MeshStandardMaterial({
      color: 0x456287,
      emissive: 0x263a57,
      emissiveIntensity: 0.55,
      roughness: 0.2,
      metalness: 0.25,
      side: THREE.DoubleSide,
    });
    const warmAccentMat = new THREE.MeshStandardMaterial({
      color: 0x7c5d33,
      roughness: 0.5,
      metalness: 0.45,
    });
    const darkAcousticMat = new THREE.MeshStandardMaterial({
      color: 0x161b26,
      roughness: 0.9,
      metalness: 0.1,
    });
    mats.push(
      wallMat,
      ribMat,
      beamMat,
      suiteGlassMat,
      warmAccentMat,
      darkAcousticMat,
    );

    const { wallRadiusX, wallRadiusZ, ceilingHeight, roofStyle, signature } =
      venue.architecture;
    const [cx, cz] = venue.floorBounds.center;
    const resolvedSig =
      signature ??
      (venue.id === 'kspo-dome'
        ? 'kspo-cable-dome'
        : venue.id === 'gocheok-dome'
          ? 'gocheok-baseball-dome'
          : venue.id === 'jamsil-arena'
            ? 'jamsil-spaceframe'
            : venue.id === 'inspire-arena'
              ? 'inspire-horseshoe'
              : venue.id === 'bluesquare'
                ? 'bluesquare-modern-hall'
                : venue.id === 'charlotte'
                  ? 'charlotte-classic-theater'
                  : venue.id === 'sac-concert-hall'
                    ? 'sac-vineyard-hall'
                    : 'generic');

    // Outer perimeter enclosure
    if (resolvedSig === 'inspire-horseshoe' || resolvedSig === 'jamsil-spaceframe') {
      // Architectural octagonal / rounded-box shell distinct from circular domes
      const sides = resolvedSig === 'jamsil-spaceframe' ? 8 : 12;
      const wallGeo = new THREE.CylinderGeometry(1, 1, ceilingHeight, sides, 1, true);
      wallGeo.scale(wallRadiusX, 1, wallRadiusZ);
      wallGeo.translate(cx, ceilingHeight / 2, cz);
      geos.push(wallGeo);
      root.add(new THREE.Mesh(wallGeo, wallMat));
    } else if (roofStyle === 'dome' || roofStyle === 'arena') {
      const wallGeo = new THREE.CylinderGeometry(1, 1, ceilingHeight, 48, 1, true);
      wallGeo.scale(wallRadiusX, 1, wallRadiusZ);
      wallGeo.translate(cx, ceilingHeight / 2, cz);
      geos.push(wallGeo);
      root.add(new THREE.Mesh(wallGeo, wallMat));
    } else {
      const wallGeo = new THREE.BoxGeometry(
        wallRadiusX * 2,
        ceilingHeight,
        wallRadiusZ * 2,
      );
      wallGeo.translate(cx, ceilingHeight / 2, cz);
      geos.push(wallGeo);
      root.add(new THREE.Mesh(wallGeo, wallMat));
    }

    // 1) KSPO DOME: World-famous Geiger radial tension cable dome + central oculus ring + 2F box fascia
    if (resolvedSig === 'kspo-cable-dome') {
      const rings = [0.22, 0.5, 0.78, 0.98];
      for (const frac of rings) {
        const y = ceilingHeight - (frac * frac) * 6.5;
        const rx = wallRadiusX * frac;
        const rz = wallRadiusZ * frac;
        const pts: THREE.Vector3[] = [];
        for (let i = 0; i <= 48; i++) {
          const a = (i / 48) * Math.PI * 2;
          pts.push(new THREE.Vector3(cx + Math.sin(a) * rx, y, cz + Math.cos(a) * rz));
        }
        const lineGeo = new THREE.BufferGeometry().setFromPoints(pts);
        geos.push(lineGeo);
        root.add(new THREE.Line(lineGeo, ribMat));
      }
      // 24 radial tension cables converging to central skylight oculus
      const spokes = 24;
      for (let i = 0; i < spokes; i++) {
        const a = (i / spokes) * Math.PI * 2;
        const sinA = Math.sin(a);
        const cosA = Math.cos(a);
        const pts = [
          new THREE.Vector3(cx + sinA * wallRadiusX * 0.22, ceilingHeight - 0.3, cz + cosA * wallRadiusZ * 0.22),
          new THREE.Vector3(cx + sinA * wallRadiusX * 0.55, ceilingHeight - 2.1, cz + cosA * wallRadiusZ * 0.55),
          new THREE.Vector3(cx + sinA * wallRadiusX * 0.98, ceilingHeight - 6.5, cz + cosA * wallRadiusZ * 0.98),
        ];
        const cableGeo = new THREE.BufferGeometry().setFromPoints(pts);
        geos.push(cableGeo);
        root.add(new THREE.Line(cableGeo, ribMat));
      }
      // Central translucent oculus drum
      const oculusGeo = new THREE.TorusGeometry(wallRadiusX * 0.22, 0.45, 8, 36);
      oculusGeo.rotateX(Math.PI / 2);
      oculusGeo.translate(cx, ceilingHeight - 0.4, cz);
      geos.push(oculusGeo);
      root.add(new THREE.Mesh(oculusGeo, beamMat));
      return;
    }

    // 2) GOCHEOK SKY DOME: Huge 58m arched baseball dome roof ribs + 3F Skybox glass suite ribbon + outfield scoreboard frame
    if (resolvedSig === 'gocheok-baseball-dome') {
      // 7 massive parallel steel arch ribs spanning East-West across the baseball dome roof
      const archZSteps = [-52, -35, -18, 0, 18, 35, 52];
      for (const az of archZSteps) {
        const spanFactor = Math.sqrt(Math.max(0.18, 1 - (az / wallRadiusZ) ** 2));
        const halfSpanX = wallRadiusX * spanFactor * 0.96;
        const pts: THREE.Vector3[] = [];
        const segs = 24;
        for (let i = 0; i <= segs; i++) {
          const u = (i / segs) * 2 - 1; // -1 to +1
          const x = cx + u * halfSpanX;
          const y = ceilingHeight * (0.58 + 0.42 * (1 - u * u)) * (0.85 + 0.15 * spanFactor);
          pts.push(new THREE.Vector3(x, y, cz + az));
        }
        const curve = new THREE.CatmullRomCurve3(pts);
        const archGeo = new THREE.TubeGeometry(curve, 24, 0.55, 6, false);
        geos.push(archGeo);
        root.add(new THREE.Mesh(archGeo, beamMat));
      }
      // Illuminated 3F Skybox Suite glass band wrapping the upper infield arc
      const skyboxGeo = createArcSlabGeometry(
        cx,
        cz,
        59.5,
        64.2,
        60.2,
        64.9,
        -105,
        105,
        21.8,
        24.2,
        32,
      );
      geos.push(skyboxGeo);
      root.add(new THREE.Mesh(skyboxGeo, suiteGlassMat));
      // Baseball dome suspended lighting catwalk ring
      const catwalkGeo = new THREE.TorusGeometry(42, 0.45, 6, 40);
      catwalkGeo.rotateX(Math.PI / 2);
      catwalkGeo.translate(cx, ceilingHeight * 0.72, cz);
      geos.push(catwalkGeo);
      root.add(new THREE.Mesh(catwalkGeo, beamMat));
      return;
    }

    // 3) JAMSIL INDOOR STADIUM: Iconic 1979 retro rectangular space-frame grid truss ceiling + perimeter concrete ribs
    if (resolvedSig === 'jamsil-spaceframe') {
      const gridY = ceilingHeight - 1.5;
      const spanX = wallRadiusX * 0.86;
      const spanZ = wallRadiusZ * 0.86;
      const step = 7.5;
      const pts: THREE.Vector3[] = [];
      for (let x = -spanX; x <= spanX; x += step) {
        pts.push(new THREE.Vector3(cx + x, gridY, cz - spanZ));
        pts.push(new THREE.Vector3(cx + x, gridY, cz + spanZ));
      }
      for (let z = -spanZ; z <= spanZ; z += step) {
        pts.push(new THREE.Vector3(cx - spanX, gridY, cz + z));
        pts.push(new THREE.Vector3(cx + spanX, gridY, cz + z));
      }
      const gridGeo = new THREE.BufferGeometry().setFromPoints(pts);
      geos.push(gridGeo);
      root.add(new THREE.LineSegments(gridGeo, ribMat));

      // 8 heavy octagonal perimeter structural concrete pilasters
      const pilasterGeo = new THREE.BoxGeometry(1.4, ceilingHeight, 1.4);
      geos.push(pilasterGeo);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
        const p = new THREE.Mesh(pilasterGeo, beamMat);
        p.position.set(
          cx + Math.sin(a) * (wallRadiusX - 0.8),
          ceilingHeight / 2,
          cz + Math.cos(a) * (wallRadiusZ - 0.8),
        );
        root.add(p);
      }
      return;
    }

    // 4) INSPIRE ARENA: Modern horseshoe blackbox concert arena + illuminated VIP suite glass ribbon + rigging catwalk grid
    if (resolvedSig === 'inspire-horseshoe') {
      // Overhead concert rigging catwalk bridges (parallel acoustic/lighting catwalks)
      const catGeo = new THREE.BoxGeometry(wallRadiusX * 1.65, 0.5, 1.1);
      geos.push(catGeo);
      for (let z = -34; z <= 34; z += 11) {
        const cat = new THREE.Mesh(catGeo, beamMat);
        cat.position.set(cx, ceilingHeight - 3.2, cz + z);
        root.add(cat);
      }
      // Illuminated VIP Suite / Hospitality Club glass fascia between 200 and 300 tiers
      const suiteGeo = createArcSlabGeometry(
        cx,
        cz,
        34.0,
        37.3,
        34.6,
        37.9,
        -112,
        112,
        8.6,
        10.2,
        28,
      );
      geos.push(suiteGeo);
      root.add(new THREE.Mesh(suiteGeo, suiteGlassMat));
      // Acoustic vertical fin wall baffles around perimeter
      const finGeo = new THREE.BoxGeometry(0.45, ceilingHeight * 0.72, 1.8);
      geos.push(finGeo);
      for (let i = 0; i < 18; i++) {
        const deg = -118 + (236 * i) / 17;
        const rad = degToRad(deg);
        const fin = new THREE.Mesh(finGeo, darkAcousticMat);
        fin.position.set(
          cx + Math.sin(rad) * (wallRadiusX - 1.2),
          ceilingHeight * 0.42,
          cz + Math.cos(rad) * (wallRadiusZ - 1.2),
        );
        fin.rotation.y = rad;
        root.add(fin);
      }
      return;
    }

    // 5) BLUESQUARE WOORI BANK HALL: Modern dark proscenium frame + angled acoustic side wall baffles
    if (resolvedSig === 'bluesquare-modern-hall') {
      const stageZ = venue.stageReference[1] + 3.2;
      const archTopGeo = new THREE.BoxGeometry(24, 2.2, 1.4);
      const archSideGeo = new THREE.BoxGeometry(2.6, 15, 1.6);
      geos.push(archTopGeo, archSideGeo);
      const topBar = new THREE.Mesh(archTopGeo, beamMat);
      topBar.position.set(0, 13.8, stageZ);
      const leftPillar = new THREE.Mesh(archSideGeo, beamMat);
      leftPillar.position.set(-12.2, 7.5, stageZ);
      const rightPillar = new THREE.Mesh(archSideGeo, beamMat);
      rightPillar.position.set(12.2, 7.5, stageZ);
      root.add(topBar, leftPillar, rightPillar);

      // Angled modern acoustic wall ribs along left/right auditorium walls
      const baffleGeo = new THREE.BoxGeometry(0.5, 14, 3.2);
      geos.push(baffleGeo);
      for (let z = -6; z <= 16; z += 5.5) {
        const lb = new THREE.Mesh(baffleGeo, darkAcousticMat);
        lb.position.set(-18.5, 8, z);
        lb.rotation.y = 0.22;
        const rb = new THREE.Mesh(baffleGeo, darkAcousticMat);
        rb.position.set(18.5, 8, z);
        rb.rotation.y = -0.22;
        root.add(lb, rb);
      }
      return;
    }

    // 6) CHARLOTTE THEATER: Classic European musical theater warm brass proscenium + side opera box balconies
    if (resolvedSig === 'charlotte-classic-theater') {
      const stageZ = venue.stageReference[1] + 2.6;
      const archTopGeo = new THREE.BoxGeometry(21, 1.8, 1.3);
      const archTrimGeo = new THREE.BoxGeometry(21.4, 0.28, 1.45);
      const archSideGeo = new THREE.BoxGeometry(2.4, 13.5, 1.5);
      geos.push(archTopGeo, archTrimGeo, archSideGeo);

      const topBar = new THREE.Mesh(archTopGeo, darkAcousticMat);
      topBar.position.set(0, 12.2, stageZ);
      const topTrim = new THREE.Mesh(archTrimGeo, warmAccentMat);
      topTrim.position.set(0, 11.25, stageZ);
      const leftPillar = new THREE.Mesh(archSideGeo, darkAcousticMat);
      leftPillar.position.set(-10.8, 6.75, stageZ);
      const rightPillar = new THREE.Mesh(archSideGeo, darkAcousticMat);
      rightPillar.position.set(10.8, 6.75, stageZ);
      root.add(topBar, topTrim, leftPillar, rightPillar);

      // Classic Opera Box balconies flanking left & right near stage
      const boxSlabGeo = new THREE.BoxGeometry(2.4, 1.1, 6.4);
      const boxTrimGeo = new THREE.BoxGeometry(2.5, 0.16, 6.5);
      geos.push(boxSlabGeo, boxTrimGeo);
      for (const side of [-1, 1]) {
        for (const by of [4.6, 8.2]) {
          const box = new THREE.Mesh(boxSlabGeo, darkAcousticMat);
          box.position.set(side * 14.2, by, -3.5);
          const trim = new THREE.Mesh(boxTrimGeo, warmAccentMat);
          trim.position.set(side * 14.2, by + 0.56, -3.5);
          root.add(box, trim);
        }
      }
      return;
    }

    // 7) SEOUL ARTS CENTER CONCERT HALL: Warm acoustic wood panels + towering pipe organ + suspended canopy clouds
    if (resolvedSig === 'sac-vineyard-hall') {
      const woodMat = new THREE.MeshStandardMaterial({
        color: 0x4b3624,
        roughness: 0.72,
        metalness: 0.08,
      });
      const pipeMat = new THREE.MeshStandardMaterial({
        color: 0x9aa4b2,
        roughness: 0.3,
        metalness: 0.8,
      });
      mats.push(woodMat, pipeMat);

      // Towering Pipe Organ facade behind the choir seats
      const organCaseGeo = new THREE.BoxGeometry(11.5, 9.5, 1.2);
      geos.push(organCaseGeo);
      const organCase = new THREE.Mesh(organCaseGeo, woodMat);
      organCase.position.set(0, 10.5, -26.5);
      root.add(organCase);

      const pipeGeo = new THREE.CylinderGeometry(0.14, 0.14, 7.6, 8);
      geos.push(pipeGeo);
      for (let i = -9; i <= 9; i++) {
        const pipe = new THREE.Mesh(pipeGeo, pipeMat);
        const hScale = 1 - Math.abs(i) * 0.045;
        pipe.scale.set(1, hScale, 1);
        pipe.position.set(i * 0.54, 10.6 - (1 - hScale) * 2.2, -25.75);
        root.add(pipe);
      }

      // Suspended wooden acoustic ceiling canopy clouds above stage & hall
      const canopyGeo = new THREE.BoxGeometry(16, 0.35, 3.6);
      geos.push(canopyGeo);
      for (let z = -16; z <= 8; z += 6) {
        const cloud = new THREE.Mesh(canopyGeo, woodMat);
        cloud.position.set(0, 14.2 + (z + 16) * 0.08, z);
        cloud.rotation.x = 0.08;
        root.add(cloud);
      }

      // Warm vertical acoustic wood wall panels along auditorium flanks
      const panelGeo = new THREE.BoxGeometry(0.6, 15, 3.4);
      geos.push(panelGeo);
      for (let z = -18; z <= 18; z += 5.2) {
        const lp = new THREE.Mesh(panelGeo, woodMat);
        lp.position.set(-22.5, 9.5, z);
        lp.rotation.y = 0.15;
        const rp = new THREE.Mesh(panelGeo, woodMat);
        rp.position.set(22.5, 9.5, z);
        rp.rotation.y = -0.15;
        root.add(lp, rp);
      }
      return;
    }

    // Fallback generic roof ribs for custom user-added venues
    if (roofStyle === 'dome' || roofStyle === 'arena') {
      for (let r = 1; r <= 2; r++) {
        const frac = r / 2.4;
        const y = ceilingHeight * (0.76 + frac * 0.22);
        const rx = wallRadiusX * (1 - frac * 0.52);
        const rz = wallRadiusZ * (1 - frac * 0.52);
        const pts: THREE.Vector3[] = [];
        for (let i = 0; i <= 48; i++) {
          const a = (i / 48) * Math.PI * 2;
          pts.push(new THREE.Vector3(cx + Math.sin(a) * rx, y, cz + Math.cos(a) * rz));
        }
        const lineGeo = new THREE.BufferGeometry().setFromPoints(pts);
        geos.push(lineGeo);
        root.add(new THREE.Line(lineGeo, ribMat));
      }
    }
  }

  private buildTierStructure(
    venue: VenueDefinition,
    tier: TierDefinition,
    gradeOverrides: Record<string, SeatGrade>,
    photoMap: Map<string, string>,
    seats: ComputedSeat[],
    seatById: Map<string, ComputedSeat>,
    root: THREE.Group,
    concreteMat: THREE.Material,
    overhangMat: THREE.Material,
    railMetalMat: THREE.Material,
    railGlassMat: THREE.Material,
    hitMat: THREE.Material,
    sectionHitMeshes: THREE.Mesh[],
    sectionInfos: Map<string, SectionBoundsInfo>,
    railingOccluders: THREE.Object3D[],
    overhangOccluders: THREE.Object3D[],
    geos: THREE.BufferGeometry[],
  ): void {
    const tierGroup = new THREE.Group();
    tierGroup.name = `tier-${tier.id}`;
    root.add(tierGroup);

    for (const sec of tier.sections) {
      const [cx, cz] = sec.center;
      const baseElev = tier.floorElevation + (sec.floorElevationOffset ?? 0);
      const effectiveGrade: SeatGrade =
        gradeOverrides[sec.id] ?? sec.defaultGrade;
      const facing = sec.facingTarget ?? venue.stageReference;
      const rowStart = sec.rowStartNumber ?? 1;
      const seatStart = sec.seatStartNumber ?? 1;

      const secBox = new THREE.Box3();
      let secSeatCount = 0;

      // Build stepped riser slabs + seats per row
      for (let r = 0; r < sec.rowCount; r++) {
        const rowNum = rowStart + r;
        const rx = sec.innerRadiusX + r * tier.treadDepth;
        const rz = sec.innerRadiusZ + r * tier.treadDepth;
        const y = baseElev + r * tier.riserHeight;

        const slabGeo = createArcSlabGeometry(
          cx,
          cz,
          rx - tier.treadDepth * 0.45,
          rz - tier.treadDepth * 0.45,
          rx + tier.treadDepth * 0.56,
          rz + tier.treadDepth * 0.56,
          sec.angleStartDeg - 0.3,
          sec.angleEndDeg + 0.3,
          r === 0 ? Math.max(0, y - 0.55) : y - tier.riserHeight - 0.12,
          y,
          10,
        );
        geos.push(slabGeo);
        const slabMesh = new THREE.Mesh(slabGeo, concreteMat);
        tierGroup.add(slabMesh);

        // Seat positions along arc with aisle gap support
        const count = getSeatsInRow(sec, r);
        const aisleSet = new Set(sec.aisleAfterSeats);
        const aisleCount = sec.aisleAfterSeats.filter(
          (a) => a >= seatStart && a < seatStart + count - 1,
        ).length;
        const aisleWeight = 0.85;
        const totalUnits = Math.max(1, count - 1) + aisleCount * aisleWeight;

        let cursor = 0;
        for (let sIdx = 0; sIdx < count; sIdx++) {
          const seatNum = seatStart + sIdx;
          const u = count === 1 ? 0.5 : cursor / totalUnits;
          const deg =
            sec.angleStartDeg + (sec.angleEndDeg - sec.angleStartDeg) * u;
          const rad = degToRad(deg);

          const x = cx + rx * Math.sin(rad);
          const z = cz + rz * Math.cos(rad);
          const yaw = Math.atan2(facing[0] - x, facing[1] - z);

          const seatId = `${tier.id}-${sec.id}-R${rowNum}-N${seatNum}`;
          const photoNote = photoMap.get(seatId);
          const seat: ComputedSeat = {
            seatId,
            instanceId: seats.length,
            venueId: venue.id,
            tierId: tier.id,
            tierName: tier.name,
            sectionId: sec.id,
            sectionName: sec.name,
            row: rowNum,
            seatNumber: seatNum,
            grade: effectiveGrade,
            x,
            y,
            z,
            yaw,
            rowIndex: r,
            riserHeight: tier.riserHeight,
            treadDepth: tier.treadDepth,
            hasPhotoMarker: photoNote !== undefined,
            photoNote,
          };

          seats.push(seat);
          seatById.set(seatId, seat);
          secBox.expandByPoint(new THREE.Vector3(x, y + 0.8, z));
          secSeatCount++;

          cursor += 1 + (aisleSet.has(seatNum) ? aisleWeight : 0);
        }
      }

      // Front balcony railing along row 1 inner rim
      if (tier.railingHeight > 0.05) {
        this.buildCurvedRailing(
          tierGroup,
          cx,
          cz,
          sec.innerRadiusX - tier.treadDepth * 0.44,
          sec.innerRadiusZ - tier.treadDepth * 0.44,
          sec.angleStartDeg - 0.3,
          sec.angleEndDeg + 0.3,
          baseElev,
          tier.railingHeight,
          tier.railingType,
          railMetalMat,
          railGlassMat,
          concreteMat,
          railingOccluders,
          geos,
          `railing-${tier.id}-${sec.id}`,
        );
      }

      // Intermediate railings (e.g., Charlotte Theater 2F Row 8 mid-aisle safety railing)
      if (tier.midRailings && tier.midRailings.length > 0) {
        for (const mid of tier.midRailings) {
          if (mid.sections && !mid.sections.includes(sec.id)) continue;
          const targetRowIdx = mid.beforeRow - rowStart;
          if (targetRowIdx <= 0 || targetRowIdx >= sec.rowCount) continue;

          const rx =
            sec.innerRadiusX +
            targetRowIdx * tier.treadDepth -
            tier.treadDepth * 0.46;
          const rz =
            sec.innerRadiusZ +
            targetRowIdx * tier.treadDepth -
            tier.treadDepth * 0.46;
          const yBase = baseElev + targetRowIdx * tier.riserHeight;

          this.buildCurvedRailing(
            tierGroup,
            cx,
            cz,
            rx,
            rz,
            sec.angleStartDeg - 0.2,
            sec.angleEndDeg + 0.2,
            yBase,
            mid.height,
            'bar',
            railMetalMat,
            railGlassMat,
            concreteMat,
            railingOccluders,
            geos,
            `mid-railing-${mid.id}-${sec.id}`,
            true,
          );
        }
      }

      // Ceiling overhang slab above rear rows of this tier
      if (tier.overhangY !== null && tier.overhangY !== undefined) {
        const startRow = Math.max(1, tier.overhangStartRow ?? 10);
        const rIdx = Math.min(sec.rowCount - 1, startRow - rowStart);
        const ohInnerRx = sec.innerRadiusX + rIdx * tier.treadDepth;
        const ohInnerRz = sec.innerRadiusZ + rIdx * tier.treadDepth;
        const ohOuterRx =
          sec.innerRadiusX + (sec.rowCount + 3) * tier.treadDepth;
        const ohOuterRz =
          sec.innerRadiusZ + (sec.rowCount + 3) * tier.treadDepth;

        const ohGeo = createArcSlabGeometry(
          cx,
          cz,
          ohInnerRx,
          ohInnerRz,
          ohOuterRx,
          ohOuterRz,
          sec.angleStartDeg - 0.6,
          sec.angleEndDeg + 0.6,
          tier.overhangY,
          tier.overhangY + 0.42,
          12,
        );
        geos.push(ohGeo);
        const ohMesh = new THREE.Mesh(ohGeo, overhangMat);
        ohMesh.name = `overhang-${tier.id}-${sec.id}`;
        ohMesh.userData.occluderType = 'overhang';
        tierGroup.add(ohMesh);
        overhangOccluders.push(ohMesh);
      }

      // Invisible clickable section envelope for overview -> section zoom
      const midDeg = (sec.angleStartDeg + sec.angleEndDeg) / 2;
      const midRad = degToRad(midDeg);
      const frontRowCenter = new THREE.Vector3(
        cx + sec.innerRadiusX * Math.sin(midRad),
        baseElev + 0.5,
        cz + sec.innerRadiusZ * Math.cos(midRad),
      );
      const secCenter = new THREE.Vector3();
      const secSphere = new THREE.Sphere();
      secBox.getCenter(secCenter);
      secBox.getBoundingSphere(secSphere);

      sectionInfos.set(sec.id, {
        tierId: tier.id,
        tierName: tier.name,
        sectionId: sec.id,
        sectionName: sec.name,
        center: secCenter,
        radius: Math.max(4, secSphere.radius),
        defaultGrade: effectiveGrade,
        seatCount: secSeatCount,
        frontRowCenter,
      });

      const hitGeo = createArcSlabGeometry(
        cx,
        cz,
        sec.innerRadiusX - 0.4,
        sec.innerRadiusZ - 0.4,
        sec.innerRadiusX + sec.rowCount * tier.treadDepth + 0.4,
        sec.innerRadiusZ + sec.rowCount * tier.treadDepth + 0.4,
        sec.angleStartDeg,
        sec.angleEndDeg,
        baseElev,
        baseElev + sec.rowCount * tier.riserHeight + 1.2,
        8,
      );
      geos.push(hitGeo);
      const hitMesh = new THREE.Mesh(hitGeo, hitMat);
      hitMesh.name = `section-hit-${sec.id}`;
      hitMesh.userData.sectionId = sec.id;
      hitMesh.userData.tierId = tier.id;
      tierGroup.add(hitMesh);
      sectionHitMeshes.push(hitMesh);
    }
  }

  private buildCurvedRailing(
    parent: THREE.Group,
    cx: number,
    cz: number,
    rx: number,
    rz: number,
    startDeg: number,
    endDeg: number,
    baseY: number,
    height: number,
    railingType: 'bar' | 'glass-bar' | 'solid-wall',
    metalMat: THREE.Material,
    glassMat: THREE.Material,
    concreteMat: THREE.Material,
    occluders: THREE.Object3D[],
    geos: THREE.BufferGeometry[],
    name: string,
    isMidRailing = false,
  ): void {
    const group = new THREE.Group();
    group.name = name;
    const segments = 14;
    const startRad = degToRad(startDeg);
    const endRad = degToRad(endDeg);

    // Concrete knee wall at bottom of balcony railing (open bar mid-railings skip the solid knee wall)
    const kneeH = isMidRailing
      ? 0.04
      : railingType === 'solid-wall'
        ? height
        : Math.min(0.38, height * 0.38);
    if (!isMidRailing) {
      const kneeGeo = createArcSlabGeometry(
        cx,
        cz,
        rx - 0.08,
        rz - 0.08,
        rx + 0.08,
        rz + 0.08,
        startDeg,
        endDeg,
        baseY,
        baseY + kneeH,
        segments,
      );
      geos.push(kneeGeo);
      const kneeMesh = new THREE.Mesh(kneeGeo, concreteMat);
      kneeMesh.userData.occluderType = 'railing';
      group.add(kneeMesh);
      occluders.push(kneeMesh);
    }

    if (railingType !== 'solid-wall') {
      // Top metal handrail tube
      const makeRailTube = (yPos: number, radius: number) => {
        const pts: THREE.Vector3[] = [];
        for (let i = 0; i <= segments; i++) {
          const a = startRad + ((endRad - startRad) * i) / segments;
          pts.push(
            new THREE.Vector3(cx + rx * Math.sin(a), yPos, cz + rz * Math.cos(a)),
          );
        }
        const curve = new THREE.CatmullRomCurve3(pts);
        const tubeGeo = new THREE.TubeGeometry(curve, segments * 2, radius, 6, false);
        geos.push(tubeGeo);
        const mesh = new THREE.Mesh(tubeGeo, metalMat);
        mesh.userData.occluderType = 'railing';
        group.add(mesh);
        occluders.push(mesh);
      };

      // Top bar + intermediate safety bars
      makeRailTube(baseY + height, isMidRailing ? 0.032 : 0.036);
      makeRailTube(baseY + kneeH + (height - kneeH) * 0.56, 0.022);

      if (railingType === 'bar' && !isMidRailing) {
        makeRailTube(baseY + kneeH + (height - kneeH) * 0.25, 0.02);
      } else if (railingType === 'glass-bar') {
        const glassGeo = createArcSlabGeometry(
          cx,
          cz,
          rx - 0.015,
          rz - 0.015,
          rx + 0.015,
          rz + 0.015,
          startDeg,
          endDeg,
          baseY + kneeH,
          baseY + height - 0.03,
          segments,
        );
        geos.push(glassGeo);
        const glassMesh = new THREE.Mesh(glassGeo, glassMat);
        // Glass slightly distorts but metal bars are the primary hard occluder; keep top rail as hard occluder
        group.add(glassMesh);
      }

      // Vertical stanchion posts
      const postCount = Math.max(3, Math.round(Math.abs(endDeg - startDeg) / 4.5));
      const postGeo = new THREE.CylinderGeometry(0.024, 0.024, height - kneeH, 6);
      geos.push(postGeo);
      for (let i = 0; i <= postCount; i++) {
        const a = startRad + ((endRad - startRad) * i) / postCount;
        const post = new THREE.Mesh(postGeo, metalMat);
        post.position.set(
          cx + rx * Math.sin(a),
          baseY + kneeH + (height - kneeH) / 2,
          cz + rz * Math.cos(a),
        );
        post.userData.occluderType = 'railing';
        group.add(post);
        occluders.push(post);
      }
    }

    parent.add(group);
  }

  public setSeatHighlights(
    selectedSeatId: string | null,
    hoveredSeatId: string | null,
  ): void {
    if (!this.currentBuild) return;
    const { seatById, seatInstancedMesh } = this.currentBuild;
    const idsToReset = [this.selectedSeatId, this.hoveredSeatId];

    for (const id of idsToReset) {
      if (!id) continue;
      const seat = seatById.get(id);
      if (!seat) continue;
      const base = this.baseGradeColors.get(seat.instanceId);
      if (base) {
        seatInstancedMesh.setColorAt(seat.instanceId, base);
      }
    }

    this.selectedSeatId = selectedSeatId;
    this.hoveredSeatId = hoveredSeatId;

    if (hoveredSeatId && hoveredSeatId !== selectedSeatId) {
      const seat = seatById.get(hoveredSeatId);
      if (seat) {
        seatInstancedMesh.setColorAt(
          seat.instanceId,
          new THREE.Color(0xdbe8ff),
        );
      }
    }

    if (selectedSeatId) {
      const seat = seatById.get(selectedSeatId);
      if (seat) {
        seatInstancedMesh.setColorAt(
          seat.instanceId,
          new THREE.Color(0xffffff),
        );
      }
    }

    if (seatInstancedMesh.instanceColor) {
      seatInstancedMesh.instanceColor.needsUpdate = true;
    }
  }
}
