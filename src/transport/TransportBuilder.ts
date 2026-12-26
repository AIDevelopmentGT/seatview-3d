import * as THREE from 'three';
import type {
  TransportLayout,
  TransportSeatInfo,
  TransportSpecial,
  TransportWindow,
  VehicleMode,
} from './types';

interface Palette {
  wall: number;
  wallTrim: number;
  floor: number;
  aisle: number;
  ceiling: number;
  seat: number;
  seatBack: number;
  headrest: number;
  frame: number;
  metal: number;
  accent: number;
  bin: number;
  shell: number;
}

function paletteFor(layout: TransportLayout): Palette {
  const c = layout.config;
  if (c.mode === 'rail') {
    const first = c.classLabel === '특실';
    return {
      wall: 0xb4b9c1,
      wallTrim: 0x8c929b,
      floor: 0x2e323a,
      aisle: 0x3c424c,
      ceiling: 0xc0c4ca,
      seat: first ? 0x6d4b3e : 0x3e516b,
      seatBack: first ? 0x5e4034 : 0x35465c,
      headrest: first ? 0xc9c0b0 : 0xc2c8d1,
      frame: 0x8f959f,
      metal: 0xb4b9c1,
      accent: 0xe5ae49,
      bin: 0xa6abb2,
      shell: 0x40444c,
    };
  }
  if (c.mode === 'bus') {
    const style = c.bus?.busStyle ?? 'standard';
    if (style === 'premium') {
      return {
        wall: 0xa9a8a3,
        wallTrim: 0x7c7b77,
        floor: 0x2a2c30,
        aisle: 0x33363b,
        ceiling: 0xb3b2ad,
        seat: 0x2f3338,
        seatBack: 0x272b30,
        headrest: 0xa39d90,
        frame: 0x86898e,
        metal: 0xa9aeb4,
        accent: 0xd8c7a8,
        bin: 0xb0aea8,
        shell: 0x393d43,
      };
    }
    if (style === 'deluxe') {
      return {
        wall: 0xb6b5af,
        wallTrim: 0x84837f,
        floor: 0x2c2e33,
        aisle: 0x383b41,
        ceiling: 0xbdbcb6,
        seat: 0x524940,
        seatBack: 0x453c35,
        headrest: 0xb2ab9d,
        frame: 0x8a8d92,
        metal: 0xaab0b6,
        accent: 0xe5ae49,
        bin: 0xb5b4ae,
        shell: 0x41444a,
      };
    }
    return {
      wall: 0xb8b7b1,
      wallTrim: 0x84837f,
      floor: 0x2c2f34,
      aisle: 0x3a3d43,
      ceiling: 0xbfbeb8,
      seat: 0x364253,
      seatBack: 0x2d3848,
      headrest: 0xb9bcc0,
      frame: 0x8a8d92,
      metal: 0xaab0b6,
      accent: 0xe5ae49,
      bin: 0x9e9d97,
      shell: 0x41444a,
    };
  }
  return {
    wall: 0xc4c9d1,
    wallTrim: 0x8d949e,
    floor: 0x2e3138,
    aisle: 0x3b3f47,
    ceiling: 0xc2c7ce,
    seat: 0x2f3f59,
    seatBack: 0x28364c,
    headrest: 0x3a4a63,
    frame: 0x8d949e,
    metal: 0xa7aeb7,
    accent: 0xe5ae49,
    bin: 0xbcc2ca,
    shell: 0x565b64,
  };
}

export interface TransportBuildResult {
  layout: TransportLayout;
  root: THREE.Group;
  roofGroup: THREE.Group;
  seatPickMesh: THREE.InstancedMesh;
  setSelectedSeat: (code: string | null) => void;
  setHoverSeat: (code: string | null) => void;
  setRoofVisible: (visible: boolean) => void;
  dispose: () => void;
}

interface SignTexture {
  texture: THREE.CanvasTexture;
  aspect: number;
}

function makeSignTexture(
  text: string,
  bg: string,
  fg: string,
  w = 512,
  h = 128,
  fontSize = 0.42,
): SignTexture {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = fg;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `700 ${Math.round(h * fontSize)}px Pretendard, -apple-system, sans-serif`;
    ctx.fillText(text, w / 2, h / 2 + h * 0.02);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 2;
  return { texture, aspect: w / h };
}

class TransportBuildContext {
  public readonly layout: TransportLayout;
  public readonly config: TransportLayout['config'];
  public readonly root = new THREE.Group();
  public readonly roofGroup = new THREE.Group();
  public readonly materials: THREE.Material[] = [];
  public readonly textures: THREE.Texture[] = [];
  public readonly palette: Palette;
  public readonly seatW: number;
  public readonly halfW: number;
  public readonly height: number;

  constructor(layout: TransportLayout) {
    this.layout = layout;
    this.config = layout.config;
    this.palette = paletteFor(layout);
    this.seatW = layout.config.widthMm / 1000;
    this.halfW = layout.halfWidthM;
    this.height = layout.heightM;
  }

  public mat(color: number, opts: Partial<THREE.MeshStandardMaterialParameters> = {}): THREE.MeshStandardMaterial {
    const m = new THREE.MeshStandardMaterial({
      color,
      roughness: 0.82,
      metalness: 0.03,
      ...opts,
    });
    this.materials.push(m);
    return m;
  }

  public basicMat(color: number, opts: Partial<THREE.MeshBasicMaterialParameters> = {}): THREE.MeshBasicMaterial {
    const m = new THREE.MeshBasicMaterial({ color, ...opts });
    this.materials.push(m);
    return m;
  }

  public box(
    w: number,
    h: number,
    d: number,
    material: THREE.Material,
    x: number,
    y: number,
    z: number,
    parent: THREE.Object3D = this.root,
  ): THREE.Mesh {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  }

  public sign(
    text: string,
    bg: string,
    fg: string,
    width: number,
    height: number,
    x: number,
    y: number,
    z: number,
    rotationY: number,
    parent: THREE.Object3D = this.root,
    fontSize?: number,
  ): THREE.Mesh {
    const sign = makeSignTexture(text, bg, fg, 512, Math.max(96, Math.round(512 * (height / width))), fontSize);
    this.textures.push(sign.texture);
    const m = new THREE.MeshBasicMaterial({ map: sign.texture, toneMapped: false });
    this.materials.push(m);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), m);
    mesh.position.set(x, y, z);
    mesh.rotation.y = rotationY;
    parent.add(mesh);
    return mesh;
  }

  public plane(
    w: number,
    h: number,
    material: THREE.Material,
    x: number,
    y: number,
    z: number,
    rotY = 0,
    rotX = 0,
    parent: THREE.Object3D = this.root,
  ): THREE.Mesh {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
    mesh.position.set(x, y, z);
    mesh.rotation.set(rotX, rotY, 0, 'YXZ');
    parent.add(mesh);
    return mesh;
  }
}

// ---------------------------------------------------------------------------
// Sky & exterior environment
// ---------------------------------------------------------------------------

function createSkyTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, 512);
    grad.addColorStop(0.0, '#2d5fa3');
    grad.addColorStop(0.3, '#4f86c6');
    grad.addColorStop(0.48, '#8cb7de');
    grad.addColorStop(0.545, '#d3e5f1');
    grad.addColorStop(0.6, '#9db8ca');
    grad.addColorStop(0.75, '#71838f');
    grad.addColorStop(1.0, '#55636c');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 512);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function addSky(ctx: TransportBuildContext): void {
  const tex = createSkyTexture();
  ctx.textures.push(tex);
  const skyMat = new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, fog: false, depthWrite: false });
  ctx.materials.push(skyMat);
  const sky = new THREE.Mesh(new THREE.SphereGeometry(360, 32, 20), skyMat);
  sky.position.y = -12;
  sky.renderOrder = -10;
  ctx.root.add(sky);

  // Sun disc
  const sunMat = ctx.basicMat(0xfff6dc, { fog: false });
  const sun = new THREE.Mesh(new THREE.SphereGeometry(9, 16, 12), sunMat);
  sun.position.set(120, 150, -210);
  ctx.root.add(sun);
}

function addLights(ctx: TransportBuildContext): void {
  const isAir = ctx.config.mode === 'air';
  const hemi = new THREE.HemisphereLight(0xeaf2ff, 0x7e838c, isAir ? 0.62 : 0.78);
  hemi.position.set(0, 30, 0);
  ctx.root.add(hemi);

  const sun = new THREE.DirectionalLight(0xfff3df, isAir ? 0.72 : 0.88);
  sun.position.set(34, 42, -26);
  ctx.root.add(sun);

  const fill = new THREE.DirectionalLight(0xbcd6f6, isAir ? 0.22 : 0.32);
  fill.position.set(-28, 16, 22);
  ctx.root.add(fill);

  if (ctx.config.mode !== 'air') {
    // Interior cabin fill lights along the aisle (roof zone) — placed below the ceiling so bins/racks catch light
    for (const frac of [0.2, 0.5, 0.8]) {
      const light = new THREE.PointLight(0xfff4e4, 1.7, ctx.layout.lengthM * 0.9, 1.5);
      light.position.set(
        0,
        ctx.height - 0.62,
        ctx.layout.zFront + ctx.layout.lengthM * frac,
      );
      ctx.roofGroup.add(light);
    }
  } else {
    for (const frac of [0.18, 0.5, 0.82]) {
      const cabinLight = new THREE.PointLight(
        0xfff7ec,
        1.6,
        ctx.layout.lengthM * 0.7,
        1.5,
      );
      cabinLight.position.set(
        0,
        1.28,
        ctx.layout.zFront + ctx.layout.lengthM * frac,
      );
      ctx.roofGroup.add(cabinLight);
    }
  }
}

function addGroundAndScenery(ctx: TransportBuildContext): void {
  const mode: VehicleMode = ctx.config.mode;
  const groundY = -ctx.layout.floorAboveGroundM;
  const zMin = ctx.layout.zFront - 120;
  const zMax = ctx.layout.zRear + 120;
  const centerZ = (zMin + zMax) / 2;
  const span = zMax - zMin;

  if (mode === 'rail') {
    // Ground
    const ground = ctx.plane(400, span, ctx.mat(0x5d6b56, { roughness: 1 }), 0, groundY - 0.02, centerZ, 0, -Math.PI / 2);
    ground.renderOrder = -2;
    // Ballast bed
    ctx.box(7.2, 0.14, span, ctx.mat(0x6c6862, { roughness: 1 }), 0, groundY + 0.05, centerZ);
    // Rails
    const railMat = ctx.mat(0x9aa0a8, { roughness: 0.4, metalness: 0.65 });
    ctx.box(0.08, 0.14, span, railMat, -0.72, groundY + 0.18, centerZ);
    ctx.box(0.08, 0.14, span, railMat, 0.72, groundY + 0.18, centerZ);
    // Sleepers
    const sleeperMat = ctx.mat(0x504d49, { roughness: 1 });
    const sleeperGeo = new THREE.BoxGeometry(2.5, 0.09, 0.24);
    const sleeperCount = Math.floor(span / 0.62);
    const sleepers = new THREE.InstancedMesh(sleeperGeo, sleeperMat, sleeperCount);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < sleeperCount; i++) {
      dummy.position.set(0, groundY + 0.12, zMin + i * 0.62);
      dummy.updateMatrix();
      sleepers.setMatrixAt(i, dummy.matrix);
    }
    ctx.root.add(sleepers);
    // Catenary poles
    const poleMat = ctx.mat(0x7d828a, { roughness: 0.6, metalness: 0.3 });
    for (let z = zMin + 12 + 8; z < zMax; z += 24) {
      for (const side of [-1, 1] as const) {
        ctx.box(0.14, 6.4, 0.14, poleMat, side * 3.1, groundY + 3.2, z);
        ctx.box(3.1, 0.1, 0.1, poleMat, side * 1.6, groundY + 6.2, z);
      }
    }
    // Trackside trees and hedges for passing scenery
    const treeMat = ctx.mat(0x44593c, { roughness: 1 });
    const trunkMat = ctx.mat(0x5c4a3a, { roughness: 1 });
    for (let i = 0; i < 34; i++) {
      const side = i % 2 === 0 ? 1 : -1;
      const tx = side * (9 + ((i * 7) % 23));
      const tz = zMin + 14 + i * 7.4 + ((i * 13) % 5);
      const th = 4.5 + ((i * 5) % 4);
      const crown = new THREE.Mesh(new THREE.ConeGeometry(1.7 + (i % 3) * 0.5, th, 7), treeMat);
      crown.position.set(tx, groundY + 1.4 + th / 2, tz);
      ctx.root.add(crown);
      ctx.box(0.22, 1.4, 0.22, trunkMat, tx, groundY + 0.7, tz);
    }
    // Field patches / low hedges
    const patchMat = ctx.mat(0x6a7d55, { roughness: 1 });
    for (let i = 0; i < 12; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      ctx.box(6 + (i % 4) * 3, 0.5, 9, patchMat, side * (18 + (i % 4) * 9), groundY + 0.25, zMin + 20 + i * 21);
    }
    // Distant hills
    const hillMat = ctx.mat(0x64755f, { roughness: 1 });
    for (let i = 0; i < 8; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const h = new THREE.Mesh(new THREE.ConeGeometry(40 + (i % 3) * 14, 20 + (i % 4) * 6, 9), hillMat);
      h.position.set(side * (70 + (i % 3) * 30), groundY + 6, zMin + 20 + i * 42);
      ctx.root.add(h);
    }
    // Distant farmhouses / buildings
    const bMat = ctx.mat(0xb9b5ad, { roughness: 0.9 });
    for (let i = 0; i < 10; i++) {
      const side = i % 2 === 0 ? 1 : -1;
      ctx.box(9 + (i % 3) * 4, 5 + (i % 2) * 3, 8, bMat, side * (26 + (i % 5) * 12), groundY + 3, zMin + 30 + i * 35);
    }
  } else if (mode === 'bus') {
    const ground = ctx.plane(400, span, ctx.mat(0x5b6a55, { roughness: 1 }), 0, groundY - 0.02, centerZ, 0, -Math.PI / 2);
    ground.renderOrder = -2;
    // Highway
    ctx.box(9.4, 0.06, span, ctx.mat(0x4a4c51, { roughness: 0.95 }), 0, groundY + 0.03, centerZ);
    const lineMat = ctx.basicMat(0xd9dadb);
    const dashGeo = new THREE.BoxGeometry(0.16, 0.02, 3.2);
    const dashCount = Math.floor(span / 8);
    const dashes = new THREE.InstancedMesh(dashGeo, lineMat, dashCount * 3);
    const dummy = new THREE.Object3D();
    let di = 0;
    for (let i = 0; i < dashCount; i++) {
      for (const x of [-2.4, 0, 2.4]) {
        dummy.position.set(x, groundY + 0.07, zMin + 4 + i * 8);
        dummy.updateMatrix();
        dashes.setMatrixAt(di++, dummy.matrix);
      }
    }
    ctx.root.add(dashes);
    // Guardrails
    const railMat = ctx.mat(0xaeb3ba, { roughness: 0.45, metalness: 0.5 });
    for (const side of [-1, 1] as const) {
      ctx.box(0.08, 0.32, span, railMat, side * 4.8, groundY + 0.62, centerZ);
      for (let z = zMin + 4; z < zMax; z += 6) {
        ctx.box(0.1, 0.72, 0.1, railMat, side * 4.8, groundY + 0.36, z);
      }
    }
    // Distant hills & trees
    const hillMat = ctx.mat(0x60705a, { roughness: 1 });
    for (let i = 0; i < 8; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const h = new THREE.Mesh(new THREE.ConeGeometry(46 + (i % 3) * 16, 20 + (i % 4) * 7, 9), hillMat);
      h.position.set(side * (72 + (i % 3) * 28), groundY + 6, zMin + 22 + i * 38);
      ctx.root.add(h);
    }
    const treeMat = ctx.mat(0x48603f, { roughness: 1 });
    for (let i = 0; i < 16; i++) {
      const side = i % 2 === 0 ? 1 : -1;
      const t = new THREE.Mesh(new THREE.ConeGeometry(2.2, 6.5, 7), treeMat);
      t.position.set(side * (14 + (i % 5) * 9), groundY + 3.2, zMin + 14 + i * 22);
      ctx.root.add(t);
    }
  } else {
    // Plane: cloud deck far below + sea/land far below
    const sea = ctx.plane(900, 900, ctx.mat(0x68869d, { roughness: 1 }), 0, -280, 0, 0, -Math.PI / 2);
    sea.renderOrder = -3;
    const cloudMat = ctx.mat(0xdfe6ec, { roughness: 1, emissive: 0x6e7f8e, emissiveIntensity: 0.16 });
    const cloudGeo = new THREE.SphereGeometry(1, 14, 9);
    const clouds = new THREE.InstancedMesh(cloudGeo, cloudMat, 54);
    const dummy = new THREE.Object3D();
    const rnd = (seed: number): number => {
      const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
      return x - Math.floor(x);
    };
    for (let i = 0; i < 54; i++) {
      const r1 = rnd(i + 1);
      const r2 = rnd(i + 51);
      const r3 = rnd(i + 99);
      const r4 = rnd(i + 151);
      dummy.position.set((r1 - 0.5) * 260, -46 - r2 * 16, (r3 - 0.5) * 320 - 40);
      dummy.scale.set(10 + r4 * 18, 1.8 + r2 * 2.2, 8 + r1 * 13);
      dummy.updateMatrix();
      clouds.setMatrixAt(i, dummy.matrix);
    }
    ctx.root.add(clouds);
  }
}

function addWings(ctx: TransportBuildContext): void {
  if (ctx.config.mode !== 'air') return;
  const air = ctx.config.air!;
  const layout = ctx.layout;
  const wingMidRow = Math.round((air.wingRows[0] + air.wingRows[1]) / 2);
  const midSeat = layout.seats.find((s) => s.row === wingMidRow && s.windowSided) ?? layout.seats[0];
  const wingCenterZ = midSeat ? midSeat.z : 0;
  const wide = !air.narrowBody;

  const span = wide ? 29.5 : 16.6;
  const rootChord = wide ? 8.5 : 5.6;
  const tipChord = wide ? 2.2 : 1.5;
  const sweep = wide ? 8.4 : 4.6;
  const rootX = ctx.halfW + (wide ? 0.55 : 0.32);
  const wingY = wide ? -0.75 : -0.58;
  const dihedral = wide ? 0.09 : 0.09;

  const wingMat = ctx.mat(0x9fa9b4, { roughness: 0.55, metalness: 0.25, side: THREE.DoubleSide });
  const edgeMat = ctx.mat(0x6f7a86, { roughness: 0.5, metalness: 0.35 });
  const engineMat = ctx.mat(0xaeb7c0, { roughness: 0.42, metalness: 0.25 });
  const darkMat = ctx.mat(0x1e2228, { roughness: 0.6, metalness: 0.2 });

  for (const side of [-1, 1] as const) {
    const wing = new THREE.Group();
    const shape = new THREE.Shape();
    // local x = distance outboard from root, local y = z coordinate (forward is negative)
    const leRoot = wingCenterZ - rootChord * 0.42;
    const teRoot = leRoot + rootChord;
    const leTip = leRoot + sweep;
    const teTip = leTip + tipChord;
    shape.moveTo(rootX, leRoot);
    shape.lineTo(rootX + span, leTip);
    shape.lineTo(rootX + span, teTip);
    shape.lineTo(rootX, teRoot);
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.16, bevelEnabled: false });
    // Extrude is along local +Z (thickness). Rotate so shape (x,z) lies horizontal: rotateX(Math.PI/2) → local y (z-dir) maps to +Z? 
    const wingMesh = new THREE.Mesh(geo, wingMat);
    wingMesh.rotation.x = Math.PI / 2;
    wingMesh.position.y = 0.08;
    wing.add(wingMesh);

    // Flap / trailing edge hint
    const flap = new THREE.Mesh(new THREE.BoxGeometry(span * 0.82, 0.06, rootChord * 0.16), edgeMat);
    flap.position.set(rootX + span * 0.5, 0.02, teRoot - rootChord * 0.08 - (teRoot - teTip) * 0.4);
    flap.rotation.y = Math.atan2(sweep, span) * 0.0;
    wing.add(flap);

    // Winglet
    const winglet = new THREE.Mesh(new THREE.BoxGeometry(0.08, wide ? 1.6 : 1.1, tipChord * 0.9), wingMat);
    winglet.position.set(rootX + span, wide ? 0.9 : 0.65, (leTip + teTip) / 2);
    winglet.rotation.z = side * -0.08;
    wing.add(winglet);

    // Engine nacelle (leading edge, inboard from mid-span)
    const engX = wide ? 9.2 : 5.4;
    const engR = wide ? 1.5 : 0.92;
    const engL = wide ? 5.0 : 3.3;
    const engZ = leRoot - (wide ? 1.8 : 1.05);
    const engDrop = wide ? 0.95 : 0.62;
    const nacelle = new THREE.Mesh(new THREE.CylinderGeometry(engR * 0.88, engR, engL, 20, 1, false), engineMat);
    nacelle.rotation.x = Math.PI / 2;
    nacelle.position.set(engX, -engDrop, engZ);
    wing.add(nacelle);
    const inlet = new THREE.Mesh(new THREE.CylinderGeometry(engR * 0.88, engR * 0.88, 0.1, 20), darkMat);
    inlet.rotation.x = Math.PI / 2;
    inlet.position.set(engX, -engDrop, engZ - engL / 2 + 0.02);
    wing.add(inlet);
    const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(engR * 0.45, engR * 0.55, wide ? 1.4 : 1.0, 14), edgeMat);
    exhaust.rotation.x = Math.PI / 2;
    exhaust.position.set(engX, -engDrop, engZ + engL / 2 + (wide ? 0.55 : 0.4));
    wing.add(exhaust);
    // Pylon
    const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.22, engDrop + 0.2, wide ? 2.6 : 1.8), edgeMat);
    pylon.position.set(engX, -engDrop / 2, engZ + (wide ? 0.9 : 0.6));
    wing.add(pylon);

    if (side === -1) wing.scale.x = -1;
    const holder = new THREE.Group();
    holder.position.set(0, wingY, 0);
    wing.rotation.z = side * dihedral;
    holder.add(wing);
    ctx.root.add(holder);
  }
}

// ---------------------------------------------------------------------------
// Cabin shell (walls with window openings, floor, ceiling, bins/racks)
// ---------------------------------------------------------------------------

function windowVerticalBounds(ctx: TransportBuildContext): { yb: number; yt: number } {
  const c = ctx.config;
  if (c.mode === 'air') return { yb: c.air!.windowSpec.yBottom, yt: c.air!.windowSpec.yTop };
  if (c.mode === 'bus') return { yb: 0.98, yt: 1.72 };
  return { yb: 1.02, yt: 1.76 };
}

function addCabinShell(ctx: TransportBuildContext): void {
  const { halfW, height, layout, palette, config } = ctx;
  const { zFront, zRear } = layout;
  const windows = layout.windowsRight;
  const { yb, yt } = windowVerticalBounds(ctx);
  const wallT = 0.07;

  const wallMat = ctx.mat(palette.wall, { roughness: 0.9 });
  const trimMat = ctx.mat(palette.wallTrim, { roughness: 0.8 });
  const floorMat = ctx.mat(palette.floor, { roughness: 1 });
  const aisleMat = ctx.mat(palette.aisle, { roughness: 1 });
  const ceilingMat = ctx.mat(palette.ceiling, { roughness: 0.95 });
  const glassMat = new THREE.MeshBasicMaterial({
    color: 0xb9dcf8,
    transparent: true,
    opacity: c_windowOpacity(config.mode),
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  ctx.materials.push(glassMat);

  // Floor
  ctx.box(halfW * 2 + wallT * 2, 0.08, layout.lengthM + 0.1, floorMat, 0, -0.04, 0);
  // Floor side kick strips
  for (const side of [-1, 1] as const) {
    ctx.box(0.05, 0.14, layout.lengthM, trimMat, side * (halfW - 0.025), 0.07, 0);
  }
  // Aisle strips
  const colXs = layout.seats.length > 0 ? uniqueSorted(layout.seats.filter((s) => s.row === layout.seats[0].row).map((s) => s.x)) : [0];
  const aisleCenters: number[] = [];
  for (let i = 0; i < colXs.length - 1; i++) {
    const gap = colXs[i + 1] - colXs[i];
    if (gap > ctx.seatW * 1.5) aisleCenters.push((colXs[i] + colXs[i + 1]) / 2);
  }
  const aisleWidth = config.aisleWidthMm / 1000;
  for (const ax of aisleCenters) {
    ctx.box(aisleWidth, 0.012, layout.lengthM - 0.2, aisleMat, ax, 0.008, 0);
  }
  if (aisleCenters.length === 0) {
    ctx.box(aisleWidth, 0.012, layout.lengthM - 0.2, aisleMat, 0, 0.008, 0);
  }

  // Side walls with window holes
  for (const sideSign of [-1, 1] as const) {
    const shape = new THREE.Shape();
    const tx = (z: number): number => (sideSign === 1 ? z : -z);
    const za = Math.min(tx(zFront), tx(zRear));
    const zb = Math.max(tx(zFront), tx(zRear));
    shape.moveTo(za, 0);
    shape.lineTo(zb, 0);
    shape.lineTo(zb, height);
    shape.lineTo(za, height);
    shape.closePath();

    for (const w of windows) {
      const cx = tx(w.z);
      const hw = w.width / 2;
      const holeYTop = w.kind === 'exit-hatch' ? Math.min(yt, yb + 0.52) : yt;
      const hole = new THREE.Path();
      hole.moveTo(cx - hw, yb);
      hole.lineTo(cx + hw, yb);
      hole.lineTo(cx + hw, holeYTop);
      hole.lineTo(cx - hw, holeYTop);
      hole.closePath();
      shape.holes.push(hole);
    }

    const geo = new THREE.ExtrudeGeometry(shape, { depth: wallT, bevelEnabled: false });
    const wall = new THREE.Mesh(geo, wallMat);
    if (sideSign === 1) {
      wall.rotation.y = -Math.PI / 2;
      wall.position.x = halfW + wallT;
    } else {
      wall.rotation.y = Math.PI / 2;
      wall.position.x = -halfW - wallT;
    }
    ctx.root.add(wall);

    // Window glass panes
    for (const w of windows) {
      const holeYTop = w.kind === 'exit-hatch' ? Math.min(yt, yb + 0.52) : yt;
      const gh = holeYTop - yb - 0.02;
      const gw = w.width - 0.02;
      const pane = new THREE.Mesh(new THREE.PlaneGeometry(gw, gh), glassMat);
      pane.position.set(sideSign * (halfW - 0.01), (yb + holeYTop) / 2, w.z);
      pane.rotation.y = sideSign === 1 ? -Math.PI / 2 : Math.PI / 2;
      ctx.root.add(pane);
      // Thin inner window frame (top & bottom sill) for depth
      const sillMat = trimMat;
      ctx.box(0.09, 0.04, w.width + 0.08, sillMat, sideSign * (halfW - 0.045), yb - 0.02, w.z);
      ctx.box(0.09, 0.04, w.width + 0.08, sillMat, sideSign * (halfW - 0.045), holeYTop + 0.02, w.z);
    }
  }

  // End walls (front & rear) — leave door zones visually via panels added in specials
  if (config.mode === 'bus') {
    // Bus front: windshield opening (lower cowl below 1.02 m, header strip above 1.78 m)
    ctx.box(halfW * 2 + wallT * 2, 1.02, 0.08, wallMat, 0, 0.51, zFront - 0.04);
    ctx.box(halfW * 2 + wallT * 2, Math.max(0.05, height - 1.78), 0.08, wallMat, 0, (height + 1.78) / 2, zFront - 0.04);
  } else {
    ctx.box(halfW * 2 + wallT * 2, height, 0.08, wallMat, 0, height / 2, zFront - 0.04);
  }
  ctx.box(halfW * 2 + wallT * 2, height, 0.08, wallMat, 0, height / 2, zRear + 0.04);

  // ---- Ceiling (roof group: hidden in cutaway overview) ----
  ctx.root.add(ctx.roofGroup);
  const ceilY = height + 0.04;
  ctx.box(halfW * 2 + 0.24, 0.08, layout.lengthM + 0.3, ceilingMat, 0, ceilY, (zFront + zRear) / 2, ctx.roofGroup);
  // Light strips
  const lightMat = ctx.mat(0xf6f8ff, { emissive: 0xf2f6ff, emissiveIntensity: 0.85, roughness: 0.4 });
  if (config.mode === 'air') {
    for (const bx of [-halfW * 0.56, 0, halfW * 0.56]) {
      if (bx !== 0 || config.air!.narrowBody === false) {
        ctx.box(0.22, 0.03, layout.lengthM - 2.2, lightMat, bx, height - 0.005, 0, ctx.roofGroup);
      }
    }
  } else if (config.mode === 'rail') {
    for (const bx of [-halfW * 0.35, halfW * 0.35]) {
      ctx.box(0.16, 0.035, layout.lengthM - 1.4, lightMat, bx, height - 0.01, 0, ctx.roofGroup);
    }
  } else {
    ctx.box(0.26, 0.03, layout.lengthM - 1.8, lightMat, 0, height - 0.01, 0, ctx.roofGroup);
  }

  // ---- Mode-specific ceiling furniture ----
  if (config.mode === 'rail') {
    // Overhead luggage racks along both sides
    const rackMat = ctx.mat(palette.bin, { roughness: 0.6, metalness: 0.25 });
    const rackW = 0.44;
    for (const side of [-1, 1] as const) {
      const rx = side * (halfW - rackW / 2 - 0.03);
      ctx.box(rackW, 0.045, layout.lengthM - 0.7, rackMat, rx, 1.9, 0);
      ctx.box(0.035, 0.09, layout.lengthM - 0.7, rackMat, side * (halfW - rackW - 0.02), 2.0, 0);
      // Rack support brackets
      for (let z = zFront + 1.0; z < zRear - 0.5; z += 2.2) {
        ctx.box(0.03, 0.24, 0.03, rackMat, side * (halfW - rackW - 0.02), 1.78, z);
      }
    }
  } else if (config.mode === 'air') {
    // Overhead bins: side bins + (wide-body) center bin
    const binMat = ctx.mat(palette.bin, { roughness: 0.7, metalness: 0.08 });
    const binD = layout.lengthM - 1.2;
    for (const side of [-1, 1] as const) {
      const bx = side * (halfW - 0.3);
      ctx.box(0.58, 0.48, binD, binMat, bx, height - 0.42, 0, ctx.roofGroup);
      ctx.box(0.06, 0.1, binD, ctx.mat(0xb7bdc4, { roughness: 0.5, metalness: 0.3 }), side * (halfW - 0.6), height - 0.64, 0, ctx.roofGroup);
    }
    if (!config.air!.narrowBody) {
      ctx.box(1.15, 0.44, binD, binMat, 0, height - 0.4, 0, ctx.roofGroup);
      ctx.box(0.08, 0.08, binD, ctx.mat(0xb7bdc4, { roughness: 0.5, metalness: 0.3 }), 0, height - 0.6, 0, ctx.roofGroup);
    }
  } else if (config.mode === 'bus') {
    // Bus overhead parcel shelves with individual A/C vents
    const shelfMat = ctx.mat(palette.bin, { roughness: 0.7 });
    for (const side of [-1, 1] as const) {
      const sx = side * (halfW - 0.2);
      ctx.box(0.36, 0.05, layout.lengthM - 1.4, shelfMat, sx, height - 0.22, 0, ctx.roofGroup);
      ctx.box(0.04, 0.12, layout.lengthM - 1.4, shelfMat, side * (halfW - 0.38), height - 0.16, 0, ctx.roofGroup);
    }
  }
}

function c_windowOpacity(mode: VehicleMode): number {
  if (mode === 'air') return 0.05;
  if (mode === 'bus') return 0.12;
  return 0.1;
}

function uniqueSorted(values: number[]): number[] {
  return Array.from(new Set(values.map((v) => Math.round(v * 1000) / 1000))).sort((a, b) => a - b);
}

// ---------------------------------------------------------------------------
// Seats (instanced)
// ---------------------------------------------------------------------------

function addSeats(ctx: TransportBuildContext): THREE.InstancedMesh {
  const { layout, palette, seatW, config } = ctx;
  const seats = layout.seats;
  const mode = config.mode;
  const busStyle = config.bus?.busStyle;
  const premium = mode === 'bus' && busStyle === 'premium';
  const backH = premium ? 0.72 : mode === 'air' ? 0.64 : 0.66;
  // Visual recline is kept gentler than the max spec angle so the seat in front does not crowd the eye position
  const tiltRad = THREE.MathUtils.degToRad(Math.min(40, config.reclineDeg * 0.62));
  const seatThick = 0.46;

  const cushionMat = ctx.mat(palette.seat, { roughness: 0.92 });
  const backMat = ctx.mat(palette.seatBack, { roughness: 0.92 });
  const headMat = ctx.mat(palette.headrest, { roughness: 0.95 });
  const baseMat = ctx.mat(0x3b3f46, { roughness: 0.7, metalness: 0.2 });
  const trayMat = ctx.mat(0x6f757e, { roughness: 0.6, metalness: 0.15 });
  const screenMat = ctx.mat(0x141a22, { roughness: 0.3, metalness: 0.2, emissive: 0x22303f, emissiveIntensity: 0.35 });
  const shellMat = ctx.mat(palette.shell, { roughness: 0.6, metalness: 0.1 });

  const cushionMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), cushionMat, seats.length);
  const backMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), backMat, seats.length);
  const headMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), headMat, seats.length);
  const baseMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), baseMat, seats.length);
  const trayMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), trayMat, seats.length);
  const screenMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), screenMat, seats.length);
  const shellMesh = premium || (mode === 'rail' && config.classLabel === '특실')
    ? new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), shellMat, seats.length)
    : null;

  const dummy = new THREE.Object3D();

  seats.forEach((s, i) => {
    const sign = s.facing === -1 ? 1 : -1; // direction from seat centre toward the backrest
    // Cushion
    dummy.position.set(s.x, 0.4, s.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(seatW - 0.03, 0.13, seatThick);
    dummy.updateMatrix();
    cushionMesh.setMatrixAt(i, dummy.matrix);

    // Pedestal / base
    dummy.position.set(s.x, 0.19, s.z + sign * 0.04);
    dummy.scale.set(seatW * 0.58, 0.34, 0.32);
    dummy.updateMatrix();
    baseMesh.setMatrixAt(i, dummy.matrix);

    // Backrest
    const backBaseY = 0.45;
    const backZBase = s.z + sign * 0.235;
    dummy.rotation.set(sign * tiltRad, 0, 0);
    dummy.position.set(
      s.x,
      backBaseY + (backH / 2) * Math.cos(tiltRad),
      backZBase + sign * (backH / 2) * Math.sin(tiltRad),
    );
    dummy.scale.set(seatW - 0.04, backH, 0.09);
    dummy.updateMatrix();
    backMesh.setMatrixAt(i, dummy.matrix);

    // Headrest
    const headAlong = backH + 0.06;
    dummy.position.set(
      s.x,
      backBaseY + headAlong * Math.cos(tiltRad),
      backZBase + sign * headAlong * Math.sin(tiltRad),
    );
    dummy.scale.set(seatW * 0.56, 0.14, 0.1);
    dummy.updateMatrix();
    headMesh.setMatrixAt(i, dummy.matrix);

    // Tray table on the rear face of the backrest
    const trayAlong = backH * 0.34;
    const by = backBaseY + trayAlong * Math.cos(tiltRad);
    const bz = backZBase + sign * trayAlong * Math.sin(tiltRad);
    const nY = -sign * Math.sin(tiltRad);
    const nZ = Math.cos(tiltRad);
    dummy.position.set(s.x, by + nY * 0.064, bz + sign * nZ * 0.064);
    dummy.rotation.set(sign * tiltRad, 0, 0);
    dummy.scale.set(seatW * 0.56, 0.22, 0.022);
    dummy.updateMatrix();
    trayMesh.setMatrixAt(i, dummy.matrix);

    // Seat-back screen (aircraft / premium bus)
    const hasScreen = mode === 'air' || (premium && config.bus?.hasMonitor);
    if (hasScreen) {
      dummy.position.set(
        s.x,
        by + 0.23 * Math.cos(tiltRad) + nY * 0.075,
        bz + sign * 0.23 * Math.sin(tiltRad) + sign * nZ * 0.075,
      );
      dummy.rotation.set(sign * tiltRad, 0, 0);
      dummy.scale.set(seatW * 0.46, 0.16, 0.012);
      dummy.updateMatrix();
      screenMesh.setMatrixAt(i, dummy.matrix);
    } else {
      dummy.position.set(0, -50, 0);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(0.001, 0.001, 0.001);
      dummy.updateMatrix();
      screenMesh.setMatrixAt(i, dummy.matrix);
    }

    // Privacy shell / partition
    if (shellMesh) {
      dummy.position.set(s.x, 0.78, s.z + sign * 0.33);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(seatW + 0.05, 1.14, 0.07);
      dummy.updateMatrix();
      shellMesh.setMatrixAt(i, dummy.matrix);
    }
  });

  for (const m of [cushionMesh, backMesh, headMesh, baseMesh, trayMesh, screenMesh]) {
    m.instanceMatrix.needsUpdate = true;
    m.frustumCulled = false;
    ctx.root.add(m);
  }
  if (shellMesh) {
    shellMesh.instanceMatrix.needsUpdate = true;
    shellMesh.frustumCulled = false;
    ctx.root.add(shellMesh);
  }
  // Pick target = cushion mesh (stored index aligns with layout.seats order)
  (cushionMesh as THREE.InstancedMesh).userData.seatPick = true;
  return cushionMesh;
}

// ---------------------------------------------------------------------------
// Specials (doors, lavatories, galleys, driver, TV, wheelhouses, tables, signs)
// ---------------------------------------------------------------------------

function addSpecials(ctx: TransportBuildContext): void {
  const { layout, palette, config, halfW, height } = ctx;
  const doorMat = ctx.mat(palette.metal, { roughness: 0.45, metalness: 0.35 });
  const darkMat = ctx.mat(0x2c3036, { roughness: 0.7 });
  const panelMat = ctx.mat(0xe9ebee, { roughness: 0.6 });
  const accentMat = ctx.mat(palette.accent, { roughness: 0.5 });
  const redMat = ctx.mat(0xc8473f, { roughness: 0.6 });
  const glassMat = ctx.mat(0x2c3a48, { roughness: 0.15, metalness: 0.2, transparent: true, opacity: 0.75 });

  for (const sp of layout.specials) {
    switch (sp.kind) {
      case 'table': {
        const mat = ctx.mat(0x8a7a66, { roughness: 0.75 });
        ctx.box(sp.w, sp.h, sp.d, mat, sp.x, sp.y, sp.z);
        ctx.box(0.08, 0.72, 0.08, doorMat, sp.x, 0.37, sp.z);
        break;
      }
      case 'door': {
        if (config.mode === 'rail') {
          // Side entrance door with a small window and green indicator lamp
          const z = sp.z;
          ctx.box(0.06, 1.98, 0.95, doorMat, sp.x - Math.sign(sp.x) * 0.02, 0.99, z);
          ctx.box(0.075, 0.62, 0.56, glassMat, sp.x - Math.sign(sp.x) * 0.02, 1.42, z);
          ctx.box(0.08, 0.2, 0.8, darkMat, sp.x - Math.sign(sp.x) * 0.02, 0.42, z);
          const lampMat = ctx.mat(0x4fd08a, { emissive: 0x2fae66, emissiveIntensity: 0.9, roughness: 0.4 });
          ctx.box(0.06, 0.08, 0.22, lampMat, sp.x - Math.sign(sp.x) * 0.07, 2.06, z);
          ctx.sign('출입문', '#1b2a22', '#bdeed3', 0.5, 0.13, sp.x - Math.sign(sp.x) * 0.075, 1.86, z, Math.sign(sp.x) === -1 ? Math.PI / 2 : -Math.PI / 2);
        } else if (config.mode === 'bus' && sp.side === 'right') {
          // Front entrance door (glass door on the right wall)
          const sx = halfW - 0.02;
          ctx.box(0.06, 1.95, 0.92, doorMat, sx, 0.98, sp.z);
          ctx.box(0.07, 1.3, 0.7, glassMat, sx - 0.01, 1.25, sp.z);
          ctx.box(0.08, 0.12, 0.9, accentMat, sx - 0.01, 0.5, sp.z);
          // Entry step
          ctx.box(0.42, 0.13, 0.92, darkMat, halfW - 0.22, 0.065, sp.z);
        } else if (config.mode === 'air') {
          // Aircraft door: tall panel with handle and EXIT sign
          const sx = sp.x;
          const rot = Math.sign(sx) === 1 ? -Math.PI / 2 : Math.PI / 2;
          ctx.box(0.07, 1.86, 0.88, panelMat, sx - Math.sign(sx) * 0.03, 1.05, sp.z);
          ctx.box(0.08, 0.22, 0.06, darkMat, sx - Math.sign(sx) * 0.08, 1.05, sp.z + 0.25);
          ctx.box(0.08, 0.05, 0.6, accentMat, sx - Math.sign(sx) * 0.08, 1.92, sp.z);
          ctx.sign('EXIT', '#1c7a4c', '#f4fff9', 0.42, 0.14, sx - Math.sign(sx) * 0.09, 2.02, sp.z, rot);
        } else {
          ctx.box(sp.w, sp.h, sp.d, doorMat, sp.x, sp.y, sp.z);
        }
        break;
      }
      case 'exit': {
        // Overwing emergency exit hatch
        const sx = sp.x;
        const rot = Math.sign(sx) === 1 ? -Math.PI / 2 : Math.PI / 2;
        ctx.box(0.07, 0.66, 0.58, panelMat, sx - Math.sign(sx) * 0.04, sp.y, sp.z);
        ctx.box(0.085, 0.05, 0.62, redMat, sx - Math.sign(sx) * 0.045, sp.y + 0.36, sp.z);
        ctx.box(0.085, 0.05, 0.62, redMat, sx - Math.sign(sx) * 0.045, sp.y - 0.36, sp.z);
        ctx.box(0.085, 0.72, 0.05, redMat, sx - Math.sign(sx) * 0.045, sp.y, sp.z + 0.31);
        ctx.box(0.085, 0.72, 0.05, redMat, sx - Math.sign(sx) * 0.045, sp.y, sp.z - 0.31);
        ctx.sign('EXIT', '#b6382f', '#fff6f4', 0.38, 0.12, sx - Math.sign(sx) * 0.1, sp.y + 0.48, sp.z, rot);
        break;
      }
      case 'lavatory': {
        ctx.box(sp.w, sp.h, sp.d, panelMat, sp.x, sp.y, sp.z);
        const facingFront = sp.z > layout.zRear; // rear lavatory faces forward (toward -Z)
        const faceZ = sp.z + (facingFront ? -sp.d / 2 - 0.01 : sp.d / 2 + 0.01);
        const rot = facingFront ? 0 : Math.PI;
        ctx.box(Math.min(0.62, sp.w - 0.12), 1.85, 0.05, doorMat, sp.x, 0.98, faceZ);
        ctx.sign('LAVATORY', '#2a2f37', '#eef2f6', Math.min(0.54, sp.w - 0.2), 0.14, sp.x, 1.62, faceZ + (facingFront ? -0.035 : 0.035), rot);
        break;
      }
      case 'galley': {
        const gm = ctx.mat(0xaeb3ba, { roughness: 0.45, metalness: 0.4 });
        ctx.box(sp.w, sp.h, sp.d, gm, sp.x, sp.y, sp.z);
        const faceZ = sp.z > 0 ? sp.z - sp.d / 2 - 0.01 : sp.z + sp.d / 2 + 0.01;
        const rot = sp.z > 0 ? 0 : Math.PI;
        // Cart outlines
        const cartW = Math.min(0.42, sp.w / 2 - 0.1);
        for (const ox of [-cartW * 0.75, cartW * 0.75]) {
          if (Math.abs(ox) + cartW / 2 > sp.w / 2) continue;
          ctx.box(cartW, 1.0, 0.05, ctx.mat(0x7f858d, { roughness: 0.5, metalness: 0.4 }), sp.x + ox * 2, 0.62, faceZ);
        }
        ctx.sign('GALLEY', '#2a2f37', '#eef2f6', Math.min(0.62, sp.w * 0.5), 0.14, sp.x, 1.72, faceZ + (sp.z > 0 ? -0.035 : 0.035), rot);
        break;
      }
      case 'driver': {
        // Bus driver seat, dashboard, steering wheel, windshield
        const seatMat = ctx.mat(0x2e333a, { roughness: 0.9 });
        ctx.box(0.6, 0.14, 0.55, seatMat, sp.x, 0.48, sp.z);
        ctx.box(0.56, 0.72, 0.1, seatMat, sp.x, 0.92, sp.z + 0.25);
        ctx.box(0.42, 0.16, 0.1, ctx.mat(palette.headrest, { roughness: 0.9 }), sp.x, 1.3, sp.z + 0.27);
        // Dashboard across the front
        ctx.box(halfW * 2 - 0.3, 0.48, 0.55, darkMat, 0, 0.72, layout.zFront + 0.32);
        ctx.box(halfW * 2 - 0.3, 0.08, 0.6, ctx.mat(0x3a3e45, { roughness: 0.7 }), 0, 0.99, layout.zFront + 0.34);
        // Steering wheel
        const wheelMat = ctx.mat(0x1f2226, { roughness: 0.7 });
        const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.21, 0.028, 10, 22), wheelMat);
        wheel.position.set(sp.x, 0.97, layout.zFront + 0.66);
        wheel.rotation.x = -0.42;
        ctx.root.add(wheel);
        // Windshield (framed glass between cowl and header)
        const windshieldMat = ctx.mat(0x9fc4e0, { roughness: 0.08, metalness: 0.2, transparent: true, opacity: 0.22 });
        ctx.box(halfW * 2 - 0.24, 0.74, 0.04, windshieldMat, 0, 1.4, layout.zFront + 0.02);
        ctx.box(halfW * 2 - 0.2, 0.05, 0.06, darkMat, 0, 1.78, layout.zFront + 0.03);
        ctx.box(halfW * 2 - 0.2, 0.05, 0.06, darkMat, 0, 1.02, layout.zFront + 0.03);
        break;
      }
      case 'tv': {
        ctx.box(0.05, 0.34, 0.05, doorMat, sp.x - 0.26, sp.y + 0.34, sp.z);
        ctx.box(0.05, 0.34, 0.05, doorMat, sp.x + 0.26, sp.y + 0.34, sp.z);
        ctx.box(sp.w, sp.h, sp.d, ctx.mat(0x15181d, { roughness: 0.35 }), sp.x, sp.y, sp.z);
        const screenMat = ctx.mat(0x0f1620, { roughness: 0.2, emissive: 0x1c2a3a, emissiveIntensity: 0.4 });
        ctx.plane(sp.w - 0.06, sp.h - 0.06, screenMat, sp.x, sp.y, sp.z + 0.035, Math.PI);
        break;
      }
      case 'wheelhouse': {
        ctx.box(sp.w, sp.h, sp.d, ctx.mat(0x3a3d42, { roughness: 0.95 }), sp.x, sp.y, sp.z);
        break;
      }
      case 'bulkhead': {
        if (config.mode === 'air') {
          // already in shell (end wall) — add a clean front bulkhead panel finish
          const panel = ctx.mat(0xe6e8eb, { roughness: 0.9 });
          ctx.box(sp.w - 0.1, sp.h - 0.1, 0.05, panel, sp.x, sp.y, sp.z + 0.045);
        } else {
          // Rail end door to vestibule
          ctx.box(sp.w, sp.h, 0.06, doorMat, sp.x, sp.y, sp.z);
          ctx.box(sp.w * 0.5, 0.6, 0.075, glassMat, sp.x, 1.45, sp.z + (sp.z < 0 ? 0.005 : -0.005));
        }
        break;
      }
      case 'counter': {
        ctx.box(sp.w, sp.h, sp.d, panelMat, sp.x, sp.y, sp.z);
        break;
      }
    }
  }

  // Rail: LED destination display above the front end door
  if (config.mode === 'rail') {
    const isFirst = config.classLabel === '특실';
    const label = isFirst
      ? `${config.shortName} · 다음 역 대전`
      : `${config.shortName} · 다음 역 대전`;
    ctx.sign(label, '#0a0f14', '#ffb347', Math.min(1.9, halfW * 1.35), 0.24, 0, height - 0.52, layout.zRear - 0.12, Math.PI, ctx.root, 0.34);
    // Small door warning strips
    for (const z of [layout.zFront + 0.09, layout.zRear - 0.09]) {
      ctx.box(halfW * 2 - 0.2, 0.06, 0.03, accentMat, 0, 0.09, z);
    }
  }

  // Aircraft: red floor exit-row marking strips + overwing exit row locator
  if (config.mode === 'air') {
    const air = config.air!;
    for (const r of air.exitRows) {
      const s = layout.seats.find((seat) => seat.row === r && seat.windowSided);
      if (!s) continue;
      for (const side of [-1, 1] as const) {
        ctx.box(0.7, 0.01, 0.12, redMat, side * (halfW - 0.38), 0.012, s.z);
      }
    }
    // PSU panels under bins (small strip)
    const psu = ctx.mat(0xcfd3d8, { roughness: 0.7 });
    for (const side of [-1, 1] as const) {
      ctx.box(0.16, 0.04, layout.lengthM - 1.6, psu, side * (halfW - 0.62), height - 0.68, 0, ctx.roofGroup);
    }
  }

  // Bus: rear engine cover rail & grab poles
  if (config.mode === 'bus') {
    const pole = ctx.mat(0xb7bcc2, { roughness: 0.4, metalness: 0.5 });
    for (const side of [-1, 1] as const) {
      ctx.box(0.035, height - 0.3, 0.035, pole, side * (halfW - 0.42), height / 2 + 0.1, layout.zFront + 1.5);
      ctx.box(0.035, height - 0.3, 0.035, pole, side * (halfW - 0.42), height / 2 + 0.1, layout.zRear - 0.5);
    }
  }
}

// ---------------------------------------------------------------------------
// Markers
// ---------------------------------------------------------------------------

interface SeatMarkers {
  select: THREE.Mesh;
  hover: THREE.Mesh;
}

function addMarkers(ctx: TransportBuildContext): SeatMarkers {
  const selMat = new THREE.MeshBasicMaterial({
    color: 0xe5ae49,
    transparent: true,
    opacity: 0.9,
    depthTest: false,
    toneMapped: false,
  });
  const hovMat = new THREE.MeshBasicMaterial({
    color: 0xf2f4f8,
    transparent: true,
    opacity: 0.36,
    depthTest: false,
    toneMapped: false,
  });
  ctx.materials.push(selMat, hovMat);
  const select = new THREE.Mesh(new THREE.BoxGeometry(ctx.seatW + 0.1, 0.04, 0.55), selMat);
  const hover = new THREE.Mesh(new THREE.BoxGeometry(ctx.seatW + 0.06, 0.03, 0.5), hovMat);
  select.visible = false;
  hover.visible = false;
  select.renderOrder = 5;
  hover.renderOrder = 4;
  ctx.root.add(select, hover);
  return { select, hover };
}

function placeMarker(marker: THREE.Mesh, seat: TransportSeatInfo | undefined): void {
  if (!seat) {
    marker.visible = false;
    return;
  }
  marker.visible = true;
  marker.position.set(seat.x, 0.49, seat.z);
}

// ---------------------------------------------------------------------------
// Public builder
// ---------------------------------------------------------------------------

export class TransportBuilder {
  public build(layout: TransportLayout): TransportBuildResult {
    const ctx = new TransportBuildContext(layout);
    ctx.root.name = `transport-${layout.config.id}`;

    addSky(ctx);
    addLights(ctx);
    addGroundAndScenery(ctx);
    addWings(ctx);
    addCabinShell(ctx);
    const seatPickMesh = addSeats(ctx);
    addSpecials(ctx);
    const markers = addMarkers(ctx);

    // Expose seat lookup by code for marker placement
    const byCode = layout.seatByCode;

    const dispose = (): void => {
      ctx.root.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
      });
      for (const m of ctx.materials) m.dispose();
      for (const t of ctx.textures) t.dispose();
    };

    return {
      layout,
      root: ctx.root,
      roofGroup: ctx.roofGroup,
      seatPickMesh,
      setSelectedSeat: (code) => placeMarker(markers.select, code ? byCode.get(code) : undefined),
      setHoverSeat: (code) => placeMarker(markers.hover, code ? byCode.get(code) : undefined),
      setRoofVisible: (visible) => {
        ctx.roofGroup.visible = visible;
      },
      dispose,
    };
  }
}

export type { TransportSpecial, TransportWindow };
