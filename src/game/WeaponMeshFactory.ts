import * as THREE from 'three';
import { getPbrTextures, isSharedPbrTexture, makePbrMaterial, tagSharedPbr } from './PbrAssetLibrary';
import type {
  BallSnapshot,
  CandySnapshot,
  CrateSnapshot,
  ProjectileSnapshot,
  WeaponSnapshot,
  WeaponType,
} from '../../shared/types';

export interface WeaponVisual {
  id: string;
  type: WeaponType;
  root: THREE.Group;
  bodyGroup: THREE.Group;
  parachuteGroup: THREE.Group;
  targetRing: THREE.Mesh;
  fuseSpark: THREE.Mesh | null;
  bombBodyMat: THREE.MeshStandardMaterial | null;
  candyGlowMat: THREE.MeshStandardMaterial | null;
  bombDangerAura: THREE.Mesh | null;
  bombDangerRing: THREE.Mesh | null;
  candyOrbiters: THREE.Group | null;
  turbineFanL?: THREE.Object3D | null;
  turbineFanR?: THREE.Object3D | null;
  renderPos: THREE.Vector3;
}

export interface ProjectileVisual {
  id: string;
  kind: ProjectileSnapshot['kind'];
  root: THREE.Group;
  bodyGroup: THREE.Group;
  dangerRing: THREE.Mesh | null;
  ledMat?: THREE.MeshStandardMaterial | null;
  fuseSpark?: THREE.Mesh | null;
  emberTail?: THREE.Object3D | null;
  orbRingA?: THREE.Object3D | null;
  orbRingB?: THREE.Object3D | null;
  renderPos: THREE.Vector3;
}

export interface BallVisual {
  kind: 'soccer' | 'puck';
  radius: number;
  root: THREE.Group;
  ballMesh: THREE.Mesh;
  shadowMesh: THREE.Mesh;
  renderPos: THREE.Vector3;
  hasInitPos?: boolean;
  groundY?: number;
  lastRayX?: number;
  lastRayZ?: number;
  overVoid?: boolean;
}

export interface CandyVisual {
  id: string;
  kind: CandySnapshot['kind'];
  root: THREE.Group;
  bodyGroup: THREE.Group;
  auraRing: THREE.Mesh | null;
  topper: THREE.Object3D | null;
  shadowMesh: THREE.Mesh;
  renderPos: THREE.Vector3;
  hasInitPos?: boolean;
  groundY?: number;
  lastRayX?: number;
  lastRayZ?: number;
  overVoid?: boolean;
}

export interface CrateVisual {
  id: string;
  kind: CrateSnapshot['kind'];
  root: THREE.Group;
  bodyGroup: THREE.Group;
  bodyMat: THREE.MeshStandardMaterial;
  glowMat: THREE.MeshStandardMaterial | null;
  topperGroup?: THREE.Object3D | null;
  auraMesh?: THREE.LineSegments | null;
  baseColor: THREE.Color;
  renderPos: THREE.Vector3;
  hasInitPos?: boolean;
}

interface WeaponTextureCache {
  panBumpMap: THREE.CanvasTexture;
  panRoughnessMap: THREE.CanvasTexture;
  walnutMap: THREE.CanvasTexture;
  ashWoodMap: THREE.CanvasTexture;
  ashWoodBumpMap: THREE.CanvasTexture;
  gripTapeMap: THREE.CanvasTexture;
  gripTapeBumpMap: THREE.CanvasTexture;
  ropeMap: THREE.CanvasTexture;
  ropeBumpMap: THREE.CanvasTexture;
  malletDrumMap: THREE.CanvasTexture;
  candySwirlMap: THREE.CanvasTexture;
  candyFoilMap: THREE.CanvasTexture;
  peppermintGlazeMap: THREE.CanvasTexture;
  gaugeDialMap: THREE.CanvasTexture;
  crimsonRibbonMap: THREE.CanvasTexture;
  giftTagMap: THREE.CanvasTexture;
  taserHazardMap: THREE.CanvasTexture;
  soccerBallMap: THREE.CanvasTexture;
  soccerBallBumpMap: THREE.CanvasTexture;
  softShadowMap: THREE.CanvasTexture;
  woodCrateMap: THREE.CanvasTexture;
  woodCrateBumpMap: THREE.CanvasTexture;
  mysteryCrateMap: THREE.CanvasTexture;
  puckMap: THREE.CanvasTexture;
  cakeFrostingMap: THREE.CanvasTexture;
}

let cachedTextures: WeaponTextureCache | null = null;

function createCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function makeTexture(
  canvas: HTMLCanvasElement,
  srgb: boolean,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  return tagSharedPbr(tex);
}

function markSharedWeaponProto<T extends THREE.Object3D>(root: T): T {
  root.traverse((obj) => {
    if (
      obj instanceof THREE.Mesh ||
      obj instanceof THREE.Line ||
      obj instanceof THREE.LineSegments ||
      obj instanceof THREE.Points
    ) {
      if (obj.geometry) {
        obj.geometry.userData = obj.geometry.userData ?? {};
        obj.geometry.userData.sharedWeaponCache = true;
      }
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (m) {
          m.userData = m.userData ?? {};
          m.userData.sharedWeaponCache = true;
        }
      }
    }
  });
  return root;
}

function cloneUniqueMaterial<T extends THREE.Material>(mat: T): T {
  const cloned = mat.clone() as T;
  cloned.userData = { ...(mat.userData ?? {}), sharedWeaponCache: false };
  return cloned;
}

const SCRATCH_DECK_RAY = new THREE.Raycaster();
const SCRATCH_RAY_ORIGIN = new THREE.Vector3();
const SCRATCH_RAY_DOWN = new THREE.Vector3(0, -1, 0);
const SCRATCH_RAY_HITS: THREE.Intersection[] = [];
const arenaDeckMeshCache = new WeakMap<
  THREE.Object3D,
  { topChildCount: number; meshes: THREE.Mesh[] }
>();

function getArenaDeckMeshes(matchParent: THREE.Object3D): THREE.Mesh[] {
  const arenaRoot = matchParent.children[0];
  if (!arenaRoot) return [];
  const topCount = arenaRoot.children.length;
  const cached = arenaDeckMeshCache.get(arenaRoot);
  if (cached && cached.topChildCount === topCount) {
    return cached.meshes;
  }
  const meshes: THREE.Mesh[] = [];
  arenaRoot.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh) || !obj.visible || !obj.receiveShadow) return;
    const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
    if (!mat || mat.transparent) return;
    meshes.push(obj);
  });
  arenaDeckMeshCache.set(arenaRoot, { topChildCount: topCount, meshes });
  return meshes;
}

function resolveSurfaceShadowState(
  root: THREE.Object3D,
  x: number,
  bottomY: number,
  z: number,
  vy: number,
  isSettledOnSurface: boolean,
  state: {
    groundY?: number;
    lastRayX?: number;
    lastRayZ?: number;
    overVoid?: boolean;
  }
): { surfaceY: number; overVoid: boolean } {
  const hasPrev = state.groundY !== undefined;
  const movedFar =
    state.lastRayX === undefined ||
    state.lastRayZ === undefined ||
    Math.abs(x - state.lastRayX) + Math.abs(z - state.lastRayZ) > 0.18;

  const parent = root.parent;
  const deckMeshes = parent ? getArenaDeckMeshes(parent) : [];

  if (deckMeshes.length > 0 && (!hasPrev || movedFar || Math.abs(vy) > 0.15)) {
    state.lastRayX = x;
    state.lastRayZ = z;
    SCRATCH_RAY_ORIGIN.set(x, bottomY + 1.15, z);
    SCRATCH_DECK_RAY.set(SCRATCH_RAY_ORIGIN, SCRATCH_RAY_DOWN);
    SCRATCH_DECK_RAY.near = 0;
    SCRATCH_DECK_RAY.far = 20;
    SCRATCH_RAY_HITS.length = 0;
    SCRATCH_DECK_RAY.intersectObjects(deckMeshes, false, SCRATCH_RAY_HITS);
    if (SCRATCH_RAY_HITS.length > 0) {
      state.groundY = SCRATCH_RAY_HITS[0].point.y;
      state.overVoid = false;
    } else if (isSettledOnSurface) {
      state.groundY = bottomY;
      state.overVoid = false;
    } else {
      state.overVoid = true;
    }
  } else if (deckMeshes.length === 0) {
    if (isSettledOnSurface || !hasPrev) {
      state.groundY = isSettledOnSurface ? bottomY : state.groundY ?? 0;
    }
    state.overVoid = false;
  } else if (isSettledOnSurface && !state.overVoid && Math.abs(bottomY - (state.groundY ?? 0)) < 0.35) {
    state.groundY = bottomY;
  }

  return {
    surfaceY: state.groundY ?? 0,
    overVoid: Boolean(state.overVoid),
  };
}

function pseudoNoise(seed: number): number {
  const s = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function getWeaponTextureCache(): WeaponTextureCache {
  if (cachedTextures) return cachedTextures;

  // 1. Seasoned hammered cast-iron bump & roughness maps
  const [panBumpCanvas, panBumpCtx] = createCanvas(256, 256);
  const [panRoughCanvas, panRoughCtx] = createCanvas(256, 256);
  panBumpCtx.fillStyle = '#808080';
  panBumpCtx.fillRect(0, 0, 256, 256);
  panRoughCtx.fillStyle = '#686868';
  panRoughCtx.fillRect(0, 0, 256, 256);

  // Subtle concentric lathe seasoning rings
  for (let i = 0; i < 48; i++) {
    const y = (i / 48) * 256;
    const tone = 112 + Math.floor(pseudoNoise(i * 1.7) * 28);
    panBumpCtx.strokeStyle = `rgb(${tone},${tone},${tone})`;
    panBumpCtx.lineWidth = 1.5;
    panBumpCtx.beginPath();
    panBumpCtx.moveTo(0, y);
    panBumpCtx.lineTo(256, y);
    panBumpCtx.stroke();
  }

  // Hammered dimples & metallic oil speckle variation
  for (let i = 0; i < 520; i++) {
    const x = pseudoNoise(i * 3.1) * 256;
    const y = pseudoNoise(i * 7.3) * 256;
    const r = 2.5 + pseudoNoise(i * 11.9) * 5.5;
    const grad = panBumpCtx.createRadialGradient(x, y, 0.5, x, y, r);
    const bright = 148 + Math.floor(pseudoNoise(i * 5.7) * 40);
    grad.addColorStop(0, 'rgb(88,88,88)');
    grad.addColorStop(0.7, 'rgb(122,122,122)');
    grad.addColorStop(1, `rgba(${bright},${bright},${bright},0)`);
    panBumpCtx.fillStyle = grad;
    panBumpCtx.beginPath();
    panBumpCtx.arc(x, y, r, 0, Math.PI * 2);
    panBumpCtx.fill();

    const roughVal = 72 + Math.floor(pseudoNoise(i * 13.3) * 110);
    panRoughCtx.fillStyle = `rgba(${roughVal},${roughVal},${roughVal},0.42)`;
    panRoughCtx.beginPath();
    panRoughCtx.arc(x, y, r * 0.9, 0, Math.PI * 2);
    panRoughCtx.fill();
  }

  // Fine metallic speckle grit
  for (let i = 0; i < 900; i++) {
    const x = pseudoNoise(i * 19.1) * 256;
    const y = pseudoNoise(i * 23.7) * 256;
    const g = 140 + Math.floor(pseudoNoise(i * 29.3) * 95);
    panRoughCtx.fillStyle = `rgba(${g},${g},${g},0.35)`;
    panRoughCtx.fillRect(x, y, 1.5, 1.5);
  }

  // 2. Oiled walnut wood texture for pan handle
  const [walnutCanvas, walnutCtx] = createCanvas(256, 256);
  walnutCtx.fillStyle = '#5c341b';
  walnutCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 120; i++) {
    const x = (i / 120) * 256;
    const shade = pseudoNoise(i * 4.3);
    walnutCtx.strokeStyle = shade > 0.5 ? 'rgba(138, 86, 48, 0.35)' : 'rgba(54, 27, 12, 0.42)';
    walnutCtx.lineWidth = 1 + pseudoNoise(i * 8.1) * 3;
    walnutCtx.beginPath();
    walnutCtx.moveTo(x, 0);
    walnutCtx.bezierCurveTo(
      x + (pseudoNoise(i * 2.1) - 0.5) * 14,
      85,
      x + (pseudoNoise(i * 6.9) - 0.5) * 14,
      170,
      x,
      256
    );
    walnutCtx.stroke();
  }

  // 3. Hardwood ash grain texture + bump for baseball bat
  const [ashCanvas, ashCtx] = createCanvas(256, 256);
  const [ashBumpCanvas, ashBumpCtx] = createCanvas(256, 256);
  const ashGrad = ashCtx.createLinearGradient(0, 0, 256, 0);
  ashGrad.addColorStop(0, '#deb072');
  ashGrad.addColorStop(0.5, '#ebbf84');
  ashGrad.addColorStop(1, '#deb072');
  ashCtx.fillStyle = ashGrad;
  ashCtx.fillRect(0, 0, 256, 256);
  ashBumpCtx.fillStyle = '#808080';
  ashBumpCtx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 140; i++) {
    const x = (i / 140) * 256;
    const wave = (pseudoNoise(i * 3.7) - 0.5) * 10;
    const dark = pseudoNoise(i * 9.1) > 0.45;
    ashCtx.strokeStyle = dark ? 'rgba(164, 106, 48, 0.36)' : 'rgba(255, 229, 186, 0.32)';
    ashCtx.lineWidth = 1 + pseudoNoise(i * 5.3) * 2.2;
    ashCtx.beginPath();
    ashCtx.moveTo(x, 0);
    ashCtx.bezierCurveTo(x + wave, 90, x - wave, 175, x, 256);
    ashCtx.stroke();

    const bumpLum = dark ? 105 : 150;
    ashBumpCtx.strokeStyle = `rgba(${bumpLum},${bumpLum},${bumpLum},0.35)`;
    ashBumpCtx.lineWidth = 1.4;
    ashBumpCtx.beginPath();
    ashBumpCtx.moveTo(x, 0);
    ashBumpCtx.bezierCurveTo(x + wave, 90, x - wave, 175, x, 256);
    ashBumpCtx.stroke();
  }
  // Subtle cathedral grain arches
  for (let a = 0; a < 5; a++) {
    const cx = 30 + a * 52;
    for (let r = 1; r <= 4; r++) {
      ashCtx.strokeStyle = 'rgba(155, 96, 40, 0.16)';
      ashCtx.lineWidth = 1.5;
      ashCtx.beginPath();
      ashCtx.ellipse(cx, 128, r * 6, r * 26, 0, 0, Math.PI * 2);
      ashCtx.stroke();
    }
  }

  // 4. Diamond-stitched crimson athletic grip tape + bump
  const [gripCanvas, gripCtx] = createCanvas(256, 256);
  const [gripBumpCanvas, gripBumpCtx] = createCanvas(256, 256);
  gripCtx.fillStyle = '#c41d42';
  gripCtx.fillRect(0, 0, 256, 256);
  gripBumpCtx.fillStyle = '#707070';
  gripBumpCtx.fillRect(0, 0, 256, 256);

  const step = 24;
  for (let offset = -256; offset < 512; offset += step) {
    // Crimson quilted ridges
    gripCtx.strokeStyle = '#7a0f28';
    gripCtx.lineWidth = 3;
    gripCtx.beginPath();
    gripCtx.moveTo(offset, 0);
    gripCtx.lineTo(offset + 256, 256);
    gripCtx.stroke();

    gripCtx.beginPath();
    gripCtx.moveTo(offset + 256, 0);
    gripCtx.lineTo(offset, 256);
    gripCtx.stroke();

    // Subtle specular highlight along diamond bevel
    gripCtx.strokeStyle = 'rgba(255, 130, 158, 0.25)';
    gripCtx.lineWidth = 1.4;
    gripCtx.beginPath();
    gripCtx.moveTo(offset + 2, 0);
    gripCtx.lineTo(offset + 258, 256);
    gripCtx.stroke();

    gripBumpCtx.strokeStyle = '#383838';
    gripBumpCtx.lineWidth = 3.5;
    gripBumpCtx.beginPath();
    gripBumpCtx.moveTo(offset, 0);
    gripBumpCtx.lineTo(offset + 256, 256);
    gripBumpCtx.stroke();
    gripBumpCtx.beginPath();
    gripBumpCtx.moveTo(offset + 256, 0);
    gripBumpCtx.lineTo(offset, 256);
    gripBumpCtx.stroke();
  }
  // Tiny cream-gold athletic stitch dashes at diamond intersections
  gripCtx.fillStyle = '#ffd6a5';
  for (let x = 0; x < 256; x += step) {
    for (let y = 0; y < 256; y += step) {
      gripCtx.fillRect(x - 1.5, y - 1.5, 3, 3);
      gripCtx.fillRect(x + step * 0.5 - 1.5, y + step * 0.5 - 1.5, 3, 3);
    }
  }

  // 5. Braided cotton rope fuse texture + bump
  const [ropeCanvas, ropeCtx] = createCanvas(128, 128);
  const [ropeBumpCanvas, ropeBumpCtx] = createCanvas(128, 128);
  ropeCtx.fillStyle = '#e5cfa7';
  ropeCtx.fillRect(0, 0, 128, 128);
  ropeBumpCtx.fillStyle = '#757575';
  ropeBumpCtx.fillRect(0, 0, 128, 128);
  for (let i = -128; i < 256; i += 14) {
    ropeCtx.strokeStyle = '#bfa171';
    ropeCtx.lineWidth = 4.5;
    ropeCtx.beginPath();
    ropeCtx.moveTo(i, 0);
    ropeCtx.lineTo(i + 96, 128);
    ropeCtx.stroke();

    ropeCtx.strokeStyle = '#f8ecd4';
    ropeCtx.lineWidth = 2.5;
    ropeCtx.beginPath();
    ropeCtx.moveTo(i + 4, 0);
    ropeCtx.lineTo(i + 100, 128);
    ropeCtx.stroke();

    ropeBumpCtx.strokeStyle = '#c8c8c8';
    ropeBumpCtx.lineWidth = 4.5;
    ropeBumpCtx.beginPath();
    ropeBumpCtx.moveTo(i + 4, 0);
    ropeBumpCtx.lineTo(i + 100, 128);
    ropeBumpCtx.stroke();
  }

  // 6. Carnival striped mallet drum texture
  const [malletCanvas, malletCtx] = createCanvas(256, 256);
  const stripeCount = 12;
  const stripeW = 256 / stripeCount;
  for (let i = 0; i < stripeCount; i++) {
    malletCtx.fillStyle = i % 2 === 0 ? '#ff3355' : '#fff6e3';
    malletCtx.fillRect(i * stripeW, 0, stripeW + 1, 256);
    malletCtx.fillStyle = '#f0ba4e';
    malletCtx.fillRect(i * stripeW - 1, 0, 2, 256);
  }
  // Subtle circus diamond band along top/bottom perimeter
  malletCtx.fillStyle = 'rgba(130, 18, 42, 0.22)';
  malletCtx.fillRect(0, 0, 256, 16);
  malletCtx.fillRect(0, 240, 256, 16);

  // 7. Iridescent rainbow swirl texture for candy
  const [candyCanvas, candyCtx] = createCanvas(512, 512);
  const imgData = candyCtx.createImageData(512, 512);
  const data = imgData.data;
  const palette: Array<[number, number, number]> = [
    [255, 77, 148],   // Candy pink
    [255, 166, 43],   // Tangerine
    [255, 232, 102],  // Lemon sugar
    [82, 224, 196],   // Mint fizz
    [86, 176, 255],   // Sky berry
    [186, 110, 255],  // Grape sparkle
  ];
  for (let py = 0; py < 512; py++) {
    for (let px = 0; px < 512; px++) {
      const nx = (px / 512) * 2 - 1;
      const ny = (py / 512) * 2 - 1;
      const rad = Math.hypot(nx, ny);
      const ang = Math.atan2(ny, nx);
      const swirl = (ang / (Math.PI * 2) + 1) * palette.length + rad * 4.4;
      const idxF = ((swirl % palette.length) + palette.length) % palette.length;
      const i0 = Math.floor(idxF) % palette.length;
      const i1 = (i0 + 1) % palette.length;
      const blend = idxF - Math.floor(idxF);
      const smooth = blend * blend * (3 - 2 * blend);
      const c0 = palette[i0];
      const c1 = palette[i1];
      // Glossy sugar-coat highlight ribbon
      const rib = Math.pow(Math.max(0, Math.sin(swirl * Math.PI)), 6) * 55;
      const r = Math.min(255, Math.round(c0[0] + (c1[0] - c0[0]) * smooth + rib));
      const g = Math.min(255, Math.round(c0[1] + (c1[1] - c0[1]) * smooth + rib));
      const b = Math.min(255, Math.round(c0[2] + (c1[2] - c0[2]) * smooth + rib));
      const off = (py * 512 + px) * 4;
      data[off] = r;
      data[off + 1] = g;
      data[off + 2] = b;
      data[off + 3] = 255;
    }
  }
  candyCtx.putImageData(imgData, 0, 0);

  // 8. Gleaming pleated cellophane foil texture
  const [foilCanvas, foilCtx] = createCanvas(128, 128);
  const foilPalette = ['#ff74b8', '#ffc2e2', '#fff1fa', '#9ad9ff', '#ffd6a5'];
  for (let i = 0; i < 16; i++) {
    foilCtx.fillStyle = foilPalette[i % foilPalette.length];
    foilCtx.fillRect(i * 8, 0, 8, 128);
    foilCtx.fillStyle = 'rgba(255,255,255,0.45)';
    foilCtx.fillRect(i * 8 + 1, 0, 2, 128);
  }

  // 9. Taser yellow/black hazard chevron stripe texture
  const [hazardCanvas, hazardCtx] = createCanvas(128, 128);
  hazardCtx.fillStyle = '#ffc300';
  hazardCtx.fillRect(0, 0, 128, 128);
  hazardCtx.fillStyle = '#1b1f29';
  for (let i = -128; i < 256; i += 32) {
    hazardCtx.beginPath();
    hazardCtx.moveTo(i, 0);
    hazardCtx.lineTo(i + 16, 0);
    hazardCtx.lineTo(i + 144, 128);
    hazardCtx.lineTo(i + 128, 128);
    hazardCtx.closePath();
    hazardCtx.fill();
  }

  // 10. 512x512 procedural classic stitched pentagon soccer ball texture + bumpMap
  const [soccerCanvas, soccerCtx] = createCanvas(512, 512);
  const [soccerBumpCanvas, soccerBumpCtx] = createCanvas(512, 512);
  soccerCtx.fillStyle = '#f8fafc';
  soccerCtx.fillRect(0, 0, 512, 512);
  soccerBumpCtx.fillStyle = '#b4b4b4';
  soccerBumpCtx.fillRect(0, 0, 512, 512);

  // Subtle pebbled leather grain on white panels
  for (let i = 0; i < 1400; i++) {
    const gx = pseudoNoise(i * 4.1) * 512;
    const gy = pseudoNoise(i * 9.7) * 512;
    const gShade = 232 + Math.floor(pseudoNoise(i * 15.3) * 20);
    soccerCtx.fillStyle = `rgba(${gShade},${gShade + 2},248,0.45)`;
    soccerCtx.fillRect(gx, gy, 2, 2);
  }

  // Equirectangular pentagon centers + stitched seam network
  const drawPentagon = (
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    rot: number,
    fillBlack: boolean
  ) => {
    for (const wrapX of [-512, 0, 512]) {
      const px0 = cx + wrapX;
      soccerCtx.beginPath();
      soccerBumpCtx.beginPath();
      for (let k = 0; k < 5; k++) {
        const a = rot + (k / 5) * Math.PI * 2;
        const vx = px0 + Math.cos(a) * rx;
        const vy = cy + Math.sin(a) * ry;
        if (k === 0) {
          soccerCtx.moveTo(vx, vy);
          soccerBumpCtx.moveTo(vx, vy);
        } else {
          soccerCtx.lineTo(vx, vy);
          soccerBumpCtx.lineTo(vx, vy);
        }
      }
      soccerCtx.closePath();
      soccerBumpCtx.closePath();
      if (fillBlack) {
        soccerCtx.fillStyle = '#1b202b';
        soccerCtx.fill();
      }
      soccerCtx.strokeStyle = '#94a3b8';
      soccerCtx.lineWidth = 3;
      soccerCtx.stroke();
      soccerBumpCtx.strokeStyle = '#404040';
      soccerBumpCtx.lineWidth = 5;
      soccerBumpCtx.stroke();

      // Radiating panel seams from pentagon vertices
      for (let k = 0; k < 5; k++) {
        const a = rot + (k / 5) * Math.PI * 2;
        const vx = px0 + Math.cos(a) * rx;
        const vy = cy + Math.sin(a) * ry;
        const ex = px0 + Math.cos(a) * rx * 1.95;
        const ey = cy + Math.sin(a) * ry * 1.95;
        soccerCtx.strokeStyle = '#cbd5e1';
        soccerCtx.lineWidth = 2.6;
        soccerCtx.beginPath();
        soccerCtx.moveTo(vx, vy);
        soccerCtx.lineTo(ex, ey);
        soccerCtx.stroke();

        soccerBumpCtx.strokeStyle = '#4e4e4e';
        soccerBumpCtx.lineWidth = 4;
        soccerBumpCtx.beginPath();
        soccerBumpCtx.moveTo(vx, vy);
        soccerBumpCtx.lineTo(ex, ey);
        soccerBumpCtx.stroke();
      }
    }
  };

  // Top & bottom polar black bands
  soccerCtx.fillStyle = '#1b202b';
  soccerCtx.fillRect(0, 0, 512, 34);
  soccerCtx.fillRect(0, 478, 512, 34);
  soccerBumpCtx.strokeStyle = '#404040';
  soccerBumpCtx.lineWidth = 4;
  soccerBumpCtx.beginPath();
  soccerBumpCtx.moveTo(0, 34);
  soccerBumpCtx.lineTo(512, 34);
  soccerBumpCtx.moveTo(0, 478);
  soccerBumpCtx.lineTo(512, 478);
  soccerBumpCtx.stroke();

  // Upper & lower pentagon rings (5 panels each)
  for (let i = 0; i < 5; i++) {
    const uUpper = ((i + 0.2) / 5) * 512;
    drawPentagon(uUpper, 158, 36, 31, -Math.PI / 2, true);
    const uLower = ((i + 0.7) / 5) * 512;
    drawPentagon(uLower, 354, 36, 31, Math.PI / 2, true);
  }
  // Equatorial pentagon row (5 panels)
  for (let i = 0; i < 5; i++) {
    const uMid = ((i + 0.45) / 5) * 512;
    drawPentagon(uMid, 256, 33, 33, 0, i % 2 === 0);
  }

  // 11. Soft radial shadow texture for ball ground shadow
  const [shadowCanvas, shadowCtx] = createCanvas(128, 128);
  const sGrad = shadowCtx.createRadialGradient(64, 64, 8, 64, 64, 60);
  sGrad.addColorStop(0, 'rgba(15, 23, 42, 0.56)');
  sGrad.addColorStop(0.65, 'rgba(15, 23, 42, 0.22)');
  sGrad.addColorStop(1, 'rgba(15, 23, 42, 0)');
  shadowCtx.fillStyle = sGrad;
  shadowCtx.fillRect(0, 0, 128, 128);

  // 12. Wooden cargo crate plank & bump maps
  const [crateCanvas, crateCtx] = createCanvas(256, 256);
  const [crateBumpCanvas, crateBumpCtx] = createCanvas(256, 256);
  crateCtx.fillStyle = '#c48347';
  crateCtx.fillRect(0, 0, 256, 256);
  crateBumpCtx.fillStyle = '#909090';
  crateBumpCtx.fillRect(0, 0, 256, 256);
  for (let p = 0; p < 4; p++) {
    const py = p * 64;
    crateCtx.fillStyle = p % 2 === 0 ? '#ca894b' : '#bc7b3e';
    crateCtx.fillRect(0, py + 2, 256, 60);
    for (let g = 0; g < 14; g++) {
      const gy = py + 6 + (g / 14) * 52;
      crateCtx.strokeStyle = 'rgba(92, 50, 18, 0.22)';
      crateCtx.lineWidth = 1.4;
      crateCtx.beginPath();
      crateCtx.moveTo(0, gy);
      crateCtx.bezierCurveTo(85, gy + (pseudoNoise(g * 3.1 + p) - 0.5) * 6, 170, gy - (pseudoNoise(g * 5.7 + p) - 0.5) * 6, 256, gy);
      crateCtx.stroke();
    }
    crateCtx.fillStyle = '#5c3314';
    crateCtx.fillRect(0, py, 256, 3);
    crateBumpCtx.fillStyle = '#383838';
    crateBumpCtx.fillRect(0, py, 256, 4);
  }

  // 13. Royal-emerald & brushed-gold luxury Christmas Mystery Present ? texture
  const [mysteryCanvas, mysteryCtx] = createCanvas(256, 256);
  const mGrad = mysteryCtx.createRadialGradient(128, 128, 12, 128, 128, 154);
  mGrad.addColorStop(0, '#1fa368');
  mGrad.addColorStop(0.55, '#0f6841');
  mGrad.addColorStop(1, '#073621');
  mysteryCtx.fillStyle = mGrad;
  mysteryCtx.fillRect(0, 0, 256, 256);

  // Subtle foil diamond lattice pattern across emerald gift paper
  mysteryCtx.strokeStyle = 'rgba(244, 196, 78, 0.22)';
  mysteryCtx.lineWidth = 2.5;
  for (let o = -256; o < 512; o += 32) {
    mysteryCtx.beginPath();
    mysteryCtx.moveTo(o, 0);
    mysteryCtx.lineTo(o + 256, 256);
    mysteryCtx.moveTo(o + 256, 0);
    mysteryCtx.lineTo(o, 256);
    mysteryCtx.stroke();
  }

  mysteryCtx.strokeStyle = '#f4c44e';
  mysteryCtx.lineWidth = 20;
  mysteryCtx.strokeRect(10, 10, 236, 236);
  mysteryCtx.strokeStyle = '#fff0b3';
  mysteryCtx.lineWidth = 4;
  mysteryCtx.strokeRect(28, 28, 200, 200);
  mysteryCtx.font = '900 156px "Baloo 2", "Be Vietnam Pro", system-ui, sans-serif';
  mysteryCtx.textAlign = 'center';
  mysteryCtx.textBaseline = 'middle';
  mysteryCtx.lineJoin = 'round';
  mysteryCtx.lineWidth = 14;
  mysteryCtx.strokeStyle = '#062618';
  mysteryCtx.strokeText('?', 128, 136);
  mysteryCtx.fillStyle = '#ffe066';
  mysteryCtx.fillText('?', 128, 136);

  // 13b. Glossy spiral peppermint glaze texture
  const [pepCanvas, pepCtx] = createCanvas(256, 256);
  pepCtx.fillStyle = '#fff9f5';
  pepCtx.fillRect(0, 0, 256, 256);
  for (let k = -4; k <= 6; k++) {
    const y0 = k * 96;
    pepCtx.strokeStyle = '#e01e37';
    pepCtx.lineWidth = 36;
    pepCtx.beginPath();
    pepCtx.moveTo(0, y0);
    pepCtx.lineTo(256, y0 + 256);
    pepCtx.stroke();

    pepCtx.strokeStyle = '#ff6b81';
    pepCtx.lineWidth = 8;
    pepCtx.beginPath();
    pepCtx.moveTo(0, y0 + 20);
    pepCtx.lineTo(256, y0 + 276);
    pepCtx.stroke();
  }

  // 13c. Printed instrument pressure/voltage dial texture
  const [dialCanvas, dialCtx] = createCanvas(128, 128);
  dialCtx.fillStyle = '#f8f5ec';
  dialCtx.beginPath();
  dialCtx.arc(64, 64, 60, 0, Math.PI * 2);
  dialCtx.fill();
  dialCtx.strokeStyle = '#252b34';
  dialCtx.lineWidth = 5;
  dialCtx.stroke();
  dialCtx.strokeStyle = '#ef4444';
  dialCtx.lineWidth = 8;
  dialCtx.beginPath();
  dialCtx.arc(64, 64, 44, -0.4, 0.72);
  dialCtx.stroke();
  dialCtx.strokeStyle = '#1e293b';
  dialCtx.lineWidth = 3;
  for (let i = 0; i <= 8; i++) {
    const a = Math.PI * 0.75 + (i / 8) * Math.PI * 1.5;
    dialCtx.beginPath();
    dialCtx.moveTo(64 + Math.cos(a) * 35, 64 + Math.sin(a) * 35);
    dialCtx.lineTo(64 + Math.cos(a) * 48, 64 + Math.sin(a) * 48);
    dialCtx.stroke();
  }
  dialCtx.strokeStyle = '#d92638';
  dialCtx.lineWidth = 4;
  dialCtx.beginPath();
  dialCtx.moveTo(64, 64);
  dialCtx.lineTo(94, 42);
  dialCtx.stroke();
  dialCtx.fillStyle = '#1e293b';
  dialCtx.beginPath();
  dialCtx.arc(64, 64, 6, 0, Math.PI * 2);
  dialCtx.fill();

  // 13d. Crimson satin ribbon with gold edge piping
  const [ribCanvas, ribCtx] = createCanvas(128, 128);
  ribCtx.fillStyle = '#cf1b30';
  ribCtx.fillRect(0, 0, 128, 128);
  ribCtx.fillStyle = '#f4c542';
  ribCtx.fillRect(0, 0, 12, 128);
  ribCtx.fillRect(116, 0, 12, 128);
  ribCtx.fillStyle = 'rgba(255, 190, 198, 0.16)';
  for (let y = 0; y < 128; y += 6) {
    ribCtx.fillRect(14, y, 100, 2);
  }

  // 13e. Brushed-gold parchment holiday gift tag
  const [tagCanvas, tagCtx] = createCanvas(128, 64);
  tagCtx.fillStyle = '#fff3d6';
  tagCtx.fillRect(0, 0, 128, 64);
  tagCtx.strokeStyle = '#d49a35';
  tagCtx.lineWidth = 6;
  tagCtx.strokeRect(4, 4, 120, 56);
  tagCtx.fillStyle = '#b91c1c';
  tagCtx.font = '800 26px "Baloo 2", "Be Vietnam Pro", system-ui, sans-serif';
  tagCtx.textAlign = 'center';
  tagCtx.textBaseline = 'middle';
  tagCtx.fillText('NOEL ★', 66, 33);

  // 14. Hockey puck vulcanized rubber face with icy star & cyan trim ring
  const [puckCanvas, puckCtx] = createCanvas(256, 256);
  const puckGrad = puckCtx.createRadialGradient(128, 128, 18, 128, 128, 128);
  puckGrad.addColorStop(0, '#272c36');
  puckGrad.addColorStop(0.7, '#161a22');
  puckGrad.addColorStop(1, '#0d1016');
  puckCtx.fillStyle = puckGrad;
  puckCtx.fillRect(0, 0, 256, 256);
  puckCtx.strokeStyle = '#38bdf8';
  puckCtx.lineWidth = 10;
  puckCtx.beginPath();
  puckCtx.arc(128, 128, 92, 0, Math.PI * 2);
  puckCtx.stroke();
  puckCtx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
  puckCtx.lineWidth = 3;
  puckCtx.beginPath();
  puckCtx.arc(128, 128, 72, 0, Math.PI * 2);
  puckCtx.stroke();
  puckCtx.fillStyle = '#e0f2fe';
  puckCtx.beginPath();
  for (let i = 0; i < 10; i++) {
    const rad = i % 2 === 0 ? 44 : 20;
    const ang = (i / 10) * Math.PI * 2 - Math.PI / 2;
    const px = 128 + Math.cos(ang) * rad;
    const py = 128 + Math.sin(ang) * rad;
    if (i === 0) puckCtx.moveTo(px, py);
    else puckCtx.lineTo(px, py);
  }
  puckCtx.closePath();
  puckCtx.fill();

  // 15. Golden cake frosted drizzle stripe texture
  const [cakeCanvas, cakeCtx] = createCanvas(256, 128);
  cakeCtx.fillStyle = '#fff5d6';
  cakeCtx.fillRect(0, 0, 256, 128);
  const drizzleGrad = cakeCtx.createLinearGradient(0, 0, 0, 74);
  drizzleGrad.addColorStop(0, '#ffd15c');
  drizzleGrad.addColorStop(1, '#f4a21d');
  cakeCtx.fillStyle = drizzleGrad;
  cakeCtx.fillRect(0, 0, 256, 52);
  for (let i = 0; i < 8; i++) {
    const dx = i * 32 + 16;
    const dripLen = 20 + pseudoNoise(i * 4.3) * 28;
    cakeCtx.beginPath();
    cakeCtx.arc(dx, 52 + dripLen * 0.5, 11, 0, Math.PI * 2);
    cakeCtx.fill();
    cakeCtx.fillRect(dx - 9, 48, 18, dripLen * 0.55);
  }
  const sprinkleColors = ['#ff5983', '#38bdf8', '#a3e635', '#fbbf24'];
  for (let s = 0; s < 36; s++) {
    cakeCtx.fillStyle = sprinkleColors[s % sprinkleColors.length];
    const sx = pseudoNoise(s * 7.1) * 244 + 6;
    const sy = pseudoNoise(s * 11.9) * 112 + 8;
    cakeCtx.save();
    cakeCtx.translate(sx, sy);
    cakeCtx.rotate(pseudoNoise(s * 3.7) * Math.PI);
    cakeCtx.fillRect(-5, -2, 10, 4);
    cakeCtx.restore();
  }

  cachedTextures = {
    panBumpMap: makeTexture(panBumpCanvas, false, 2, 2),
    panRoughnessMap: makeTexture(panRoughCanvas, false, 2, 2),
    walnutMap: makeTexture(walnutCanvas, true, 1, 1),
    ashWoodMap: makeTexture(ashCanvas, true, 1, 1),
    ashWoodBumpMap: makeTexture(ashBumpCanvas, false, 1, 1),
    gripTapeMap: makeTexture(gripCanvas, true, 2, 2),
    gripTapeBumpMap: makeTexture(gripBumpCanvas, false, 2, 2),
    ropeMap: makeTexture(ropeCanvas, true, 3, 1),
    ropeBumpMap: makeTexture(ropeBumpCanvas, false, 3, 1),
    malletDrumMap: makeTexture(malletCanvas, true, 1, 1),
    candySwirlMap: makeTexture(candyCanvas, true, 1, 1),
    candyFoilMap: makeTexture(foilCanvas, true, 2, 1),
    peppermintGlazeMap: makeTexture(pepCanvas, true, 3, 1),
    gaugeDialMap: makeTexture(dialCanvas, true, 1, 1),
    crimsonRibbonMap: makeTexture(ribCanvas, true, 1, 3),
    giftTagMap: makeTexture(tagCanvas, true, 1, 1),
    taserHazardMap: makeTexture(hazardCanvas, true, 2, 1),
    soccerBallMap: makeTexture(soccerCanvas, true, 1, 1),
    soccerBallBumpMap: makeTexture(soccerBumpCanvas, false, 1, 1),
    softShadowMap: makeTexture(shadowCanvas, true, 1, 1),
    woodCrateMap: makeTexture(crateCanvas, true, 1, 1),
    woodCrateBumpMap: makeTexture(crateBumpCanvas, false, 1, 1),
    mysteryCrateMap: makeTexture(mysteryCanvas, true, 1, 1),
    puckMap: makeTexture(puckCanvas, true, 1, 1),
    cakeFrostingMap: makeTexture(cakeCanvas, true, 1, 1),
  };
  return cachedTextures;
}

function createStarShapeGeometry(
  outerR: number,
  innerR: number,
  points: number,
  depth: number
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const a = (i / (points * 2)) * Math.PI * 2 - Math.PI / 2;
    const px = Math.cos(a) * r;
    const py = Math.sin(a) * r;
    if (i === 0) shape.moveTo(px, py);
    else shape.lineTo(px, py);
  }
  shape.closePath();

  if (depth <= 0) {
    return new THREE.ShapeGeometry(shape);
  }
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: depth * 0.28,
    bevelSize: depth * 0.22,
    bevelSegments: 2,
  });
  geo.center();
  return geo;
}

function createPourSpoutGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  // Concave U-channel pouring spout cross-section opening upward (+Y)
  shape.moveTo(-0.068, 0.024);
  shape.lineTo(-0.046, -0.02);
  shape.lineTo(0.046, -0.02);
  shape.lineTo(0.068, 0.024);
  shape.lineTo(0.048, 0.028);
  shape.lineTo(0.032, -0.002);
  shape.lineTo(-0.032, -0.002);
  shape.lineTo(-0.048, 0.028);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.072,
    bevelEnabled: true,
    bevelThickness: 0.006,
    bevelSize: 0.005,
    bevelSegments: 2,
  });
  geo.center();
  return geo;
}

function addWeaponHollySprig(parent: THREE.Object3D, x: number, y: number, z: number, scale = 1): void {
  const leafMat = makePbrMaterial('pineNeedles', { color: 0x1d6832, roughness: 0.5 });
  const berryMat = new THREE.MeshPhysicalMaterial({
    color: 0xd91c34,
    roughness: 0.14,
    clearcoat: 0.9,
  });
  const leafGeo = new THREE.SphereGeometry(0.036 * scale, 6, 5);
  for (const ang of [-0.58, 0.58]) {
    const leaf = new THREE.Mesh(leafGeo, leafMat);
    leaf.position.set(x + Math.sin(ang) * 0.03 * scale, y, z);
    leaf.rotation.z = ang;
    leaf.scale.set(1.55, 0.62, 0.24);
    parent.add(leaf);
  }
  const berryGeo = new THREE.SphereGeometry(0.017 * scale, 6, 5);
  for (const [bx, by, bz] of [
    [0, 0.01, 0.016],
    [-0.015, -0.01, 0.014],
    [0.015, -0.01, 0.014],
  ]) {
    const berry = new THREE.Mesh(berryGeo, berryMat);
    berry.position.set(x + bx * scale, y + by * scale, z + bz * scale);
    parent.add(berry);
  }
}

function buildGiftBowGroup(colorHex: number, scale = 1, metallic = false): THREE.Group {
  const bow = new THREE.Group();
  const mat = metallic
    ? makePbrMaterial('brushedGoldMetal', { color: colorHex, roughness: 0.2, metalness: 0.85, clearcoat: 0.6 })
    : new THREE.MeshPhysicalMaterial({
        color: colorHex,
        roughness: 0.26,
        metalness: 0.16,
        clearcoat: 0.65,
        clearcoatRoughness: 0.2,
      });

  const loopGeo = new THREE.TorusGeometry(0.115 * scale, 0.034 * scale, 8, 16);
  for (const [lx, rz, ry] of [
    [0.092 * scale, 0.36, 0.26],
    [-0.092 * scale, -0.36, -0.26],
    [0.078 * scale, 0.58, -0.34],
    [-0.078 * scale, -0.58, 0.34],
  ]) {
    const loop = new THREE.Mesh(loopGeo, mat);
    loop.position.set(lx, 0.025 * scale, 0);
    loop.rotation.set(0.32, ry, rz);
    loop.scale.set(1.18, 0.76, 0.65);
    bow.add(loop);
  }

  const knot = new THREE.Mesh(new THREE.SphereGeometry(0.046 * scale, 10, 8), mat);
  knot.scale.set(1.15, 0.9, 1.0);
  bow.add(knot);

  const tailGeo = new THREE.BoxGeometry(0.048 * scale, 0.2 * scale, 0.014 * scale);
  for (const side of [-1, 1]) {
    const tail = new THREE.Mesh(tailGeo, mat);
    tail.position.set(side * 0.062 * scale, -0.092 * scale, 0.016 * scale);
    tail.rotation.set(-0.2, side * 0.24, -side * 0.32);
    bow.add(tail);
  }
  return bow;
}

function addPressureGaugeAssembly(
  parent: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  dialMap: THREE.Texture,
  brassMat: THREE.Material,
  scale = 1
): void {
  const gg = new THREE.Group();
  gg.position.set(x, y, z);
  const bezel = new THREE.Mesh(new THREE.CylinderGeometry(0.044 * scale, 0.046 * scale, 0.028 * scale, 16), brassMat);
  bezel.rotation.z = Math.PI / 2;
  const face = new THREE.Mesh(
    new THREE.CircleGeometry(0.036 * scale, 14),
    new THREE.MeshStandardMaterial({ map: dialMap, roughness: 0.28 })
  );
  face.rotation.y = Math.PI / 2;
  face.position.x = 0.016 * scale;
  gg.add(bezel, face);
  parent.add(gg);
}

/**
 * Builds a tactile, toy-box 3D weapon model centered near its grip/center.
 * Shared by both ground weapon pickups and fighter hand-mounted weapons.
 */
const cachedWeaponModelProtos = new Map<WeaponType, THREE.Group>();

export function createWeaponModel(type: WeaponType): {
  group: THREE.Group;
  fuseSpark: THREE.Mesh | null;
  bombBodyMat: THREE.MeshStandardMaterial | null;
  candyGlowMat: THREE.MeshStandardMaterial | null;
  bombDangerAura: THREE.Mesh | null;
  bombDangerRing: THREE.Mesh | null;
  candyOrbiters: THREE.Group | null;
} {
  let proto = cachedWeaponModelProtos.get(type);
  if (!proto) {
    proto = buildWeaponModelPrototype(type);
    markSharedWeaponProto(proto);
    cachedWeaponModelProtos.set(type, proto);
  }

  const group = proto.clone(true);
  const fuseSpark = (group.getObjectByName('__protoFuseSpark') as THREE.Mesh | undefined) ?? null;
  const bombBodyMesh =
    (group.getObjectByName('__protoBombBody') as THREE.Mesh | undefined) ?? null;
  const candyCoreMesh =
    (group.getObjectByName('__protoCandyCore') as THREE.Mesh | undefined) ?? null;
  const bombDangerAura =
    (group.getObjectByName('__protoBombDangerAura') as THREE.Mesh | undefined) ?? null;
  const bombDangerRing =
    (group.getObjectByName('__protoBombDangerRing') as THREE.Mesh | undefined) ?? null;
  const candyOrbiters =
    (group.getObjectByName('__protoCandyOrbiters') as THREE.Group | undefined) ?? null;

  let bombBodyMat: THREE.MeshStandardMaterial | null = null;
  if (bombBodyMesh) {
    bombBodyMat = cloneUniqueMaterial(bombBodyMesh.material as THREE.MeshStandardMaterial);
    bombBodyMesh.material = bombBodyMat;
  }
  if (type === 'sticky_bomb' && fuseSpark) {
    fuseSpark.material = cloneUniqueMaterial(fuseSpark.material as THREE.MeshStandardMaterial);
  }
  if (bombDangerAura) {
    bombDangerAura.material = cloneUniqueMaterial(bombDangerAura.material as THREE.MeshBasicMaterial);
    bombDangerAura.visible = false;
  }
  if (bombDangerRing) {
    bombDangerRing.material = cloneUniqueMaterial(bombDangerRing.material as THREE.MeshBasicMaterial);
    bombDangerRing.visible = false;
  }
  let candyGlowMat: THREE.MeshStandardMaterial | null = null;
  if (candyCoreMesh) {
    candyGlowMat = cloneUniqueMaterial(candyCoreMesh.material as THREE.MeshStandardMaterial);
    candyCoreMesh.material = candyGlowMat;
  }

  return {
    group,
    fuseSpark,
    bombBodyMat,
    candyGlowMat,
    bombDangerAura,
    bombDangerRing,
    candyOrbiters,
  };
}

function buildWeaponModelPrototype(type: WeaponType): THREE.Group {
  const tex = getWeaponTextureCache();
  const group = new THREE.Group();
  let fuseSpark: THREE.Mesh | null = null;
  let bombBodyMat: THREE.MeshStandardMaterial | null = null;
  let candyGlowMat: THREE.MeshStandardMaterial | null = null;
  let bombDangerAura: THREE.Mesh | null = null;
  let bombDangerRing: THREE.Mesh | null = null;
  let candyOrbiters: THREE.Group | null = null;

  switch (type) {
    case 'pan': {
      const ironMat = makePbrMaterial('rivetedNavalSteel', {
        color: 0x313846,
        roughness: 0.34,
        roughnessMap: tex.panRoughnessMap,
        bumpMap: tex.panBumpMap,
        bumpScale: 0.024,
        metalness: 0.84,
        clearcoat: 0.48,
        clearcoatRoughness: 0.2,
        repeatX: 2,
        repeatY: 2,
        normalStrength: 0.75,
      });
      const rimMat = makePbrMaterial('rivetedNavalSteel', {
        color: 0xc2cedf,
        roughness: 0.16,
        metalness: 0.92,
        clearcoat: 0.62,
        clearcoatRoughness: 0.14,
        normalStrength: 0.35,
      });
      const brassMat = makePbrMaterial('ceramicGlazeBrass', {
        color: 0xe0ac46,
        roughness: 0.2,
        metalness: 0.88,
        clearcoat: 0.54,
        clearcoatRoughness: 0.16,
        normalStrength: 0.5,
      });
      const walnutMat = makePbrMaterial('agedOakPlanks', {
        color: 0x734427,
        roughness: 0.44,
        metalness: 0.04,
        clearcoat: 0.38,
        clearcoatRoughness: 0.22,
        repeatX: 1,
        repeatY: 2,
        normalStrength: 0.65,
      });

      // Seasoned hammered cast-iron skillet dish via LatheGeometry
      const panProfile = [
        new THREE.Vector2(0.001, -0.052),
        new THREE.Vector2(0.26, -0.052),
        new THREE.Vector2(0.305, -0.042),
        new THREE.Vector2(0.335, -0.018),
        new THREE.Vector2(0.376, 0.048),
        new THREE.Vector2(0.362, 0.062),
        new THREE.Vector2(0.338, 0.048),
        new THREE.Vector2(0.288, -0.022),
        new THREE.Vector2(0.001, -0.022),
      ];
      const panDish = new THREE.Mesh(new THREE.LatheGeometry(panProfile, 30), ironMat);
      panDish.position.set(0, 0, 0.46);
      panDish.castShadow = true;
      panDish.receiveShadow = true;
      group.add(panDish);

      // Machined stainless rim ring
      const panRim = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.019, 10, 30), rimMat);
      panRim.rotation.x = Math.PI / 2;
      panRim.position.set(0, 0.053, 0.46);
      group.add(panRim);

      // Dual side pouring spouts on ±X
      const spoutGeo = createPourSpoutGeometry();
      for (const side of [-1, 1]) {
        const spout = new THREE.Mesh(spoutGeo, ironMat);
        spout.rotation.order = 'YXZ';
        spout.position.set(side * 0.365, 0.046, 0.46);
        spout.rotation.y = side * (Math.PI / 2);
        spout.rotation.x = -0.18;
        spout.castShadow = true;
        group.add(spout);
      }

      // Riveted brass collar bracket + support gusset
      const collar = new THREE.Mesh(new THREE.BoxGeometry(0.116, 0.052, 0.175), brassMat);
      collar.position.set(0, 0.014, 0.112);
      collar.castShadow = true;
      group.add(collar);

      const collarBolster = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.058, 0.048, 16), brassMat);
      collarBolster.rotation.x = Math.PI / 2;
      collarBolster.position.set(0, 0.016, 0.03);
      group.add(collarBolster);

      const rivetGeo = new THREE.SphereGeometry(0.017, 8, 8);
      for (const side of [-1, 1]) {
        for (const rz of [0.115, 0.165]) {
          const rivet = new THREE.Mesh(rivetGeo, brassMat);
          rivet.scale.set(1, 0.72, 1);
          rivet.position.set(side * 0.034, 0.044, rz);
          group.add(rivet);
        }
      }

      // Riveted brass bolster collar plate & underside foundry stamp
      const bolsterSeal = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.012, 12), brassMat);
      bolsterSeal.position.set(0, -0.014, 0.08);
      group.add(bolsterSeal);

      // Turned ergonomic walnut handle via LatheGeometry
      const handleProfile = [
        new THREE.Vector2(0.001, -0.355),
        new THREE.Vector2(0.046, -0.345),
        new THREE.Vector2(0.052, -0.285),
        new THREE.Vector2(0.044, -0.15),
        new THREE.Vector2(0.04, -0.02),
        new THREE.Vector2(0.046, 0.03),
        new THREE.Vector2(0.001, 0.035),
      ];
      const handle = new THREE.Mesh(new THREE.LatheGeometry(handleProfile, 18), walnutMat);
      handle.rotation.x = Math.PI / 2;
      handle.position.set(0, 0.017, 0);
      handle.castShadow = true;
      handle.receiveShadow = true;
      group.add(handle);

      const pommelCap = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.048, 0.025, 16), brassMat);
      pommelCap.rotation.x = Math.PI / 2;
      pommelCap.position.set(0, 0.017, -0.35);
      group.add(pommelCap);

      // Brass hanging loop ring + reinforced eyelet grommet
      const hangLoop = new THREE.Mesh(new THREE.TorusGeometry(0.034, 0.01, 8, 18), brassMat);
      hangLoop.rotation.x = Math.PI / 2;
      hangLoop.position.set(0, 0.017, -0.386);
      group.add(hangLoop);

      const eyelet = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.006, 6, 14), rimMat);
      eyelet.rotation.x = Math.PI / 2;
      eyelet.position.set(0, 0.017, -0.386);
      group.add(eyelet);
      break;
    }

    case 'bat': {
      const woodMat = makePbrMaterial('agedOakPlanks', {
        map: tex.ashWoodMap,
        bumpMap: tex.ashWoodBumpMap,
        bumpScale: 0.018,
        color: 0xf7e2c4,
        roughness: 0.22,
        metalness: 0.05,
        clearcoat: 0.88,
        clearcoatRoughness: 0.08,
        repeatX: 1,
        repeatY: 2,
        normalStrength: 0.58,
      });
      const tapeMat = makePbrMaterial('stitchedLeather', {
        map: tex.gripTapeMap,
        bumpMap: tex.gripTapeBumpMap,
        bumpScale: 0.024,
        color: 0xffffff,
        roughness: 0.68,
        metalness: 0.04,
        repeatX: 2,
        repeatY: 2,
        normalStrength: 0.85,
      });
      const goldMat = makePbrMaterial('brushedGoldMetal', {
        color: 0xf4c44e,
        roughness: 0.18,
        metalness: 0.92,
        clearcoat: 0.6,
        clearcoatRoughness: 0.14,
      });
      const trimMat = makePbrMaterial('stitchedLeather', {
        color: 0x7c1026,
        roughness: 0.52,
        metalness: 0.1,
      });
      const cupMat = makePbrMaterial('brushedSciFiCarbon', {
        color: 0x2a201c,
        roughness: 0.42,
        metalness: 0.36,
      });

      // Pro sculpted lathe barrel silhouette with concave stamped end-cup
      const batProfile = [
        new THREE.Vector2(0.001, -0.225),
        new THREE.Vector2(0.068, -0.21),
        new THREE.Vector2(0.069, -0.172),
        new THREE.Vector2(0.042, -0.145),
        new THREE.Vector2(0.044, 0.12),
        new THREE.Vector2(0.064, 0.34),
        new THREE.Vector2(0.095, 0.6),
        new THREE.Vector2(0.101, 0.79),
        new THREE.Vector2(0.092, 0.865),
        new THREE.Vector2(0.072, 0.885),
        new THREE.Vector2(0.056, 0.868),
        new THREE.Vector2(0.001, 0.864),
      ];
      const batMesh = new THREE.Mesh(new THREE.LatheGeometry(batProfile, 24), woodMat);
      batMesh.rotation.x = Math.PI / 2;
      batMesh.castShadow = true;
      batMesh.receiveShadow = true;
      group.add(batMesh);

      // Stamped end-cup emblem + gold knob medallion
      const endCup = new THREE.Mesh(new THREE.CircleGeometry(0.054, 18), cupMat);
      endCup.position.set(0, 0, 0.866);
      group.add(endCup);

      const endCupRing = new THREE.Mesh(new THREE.TorusGeometry(0.042, 0.006, 6, 18), goldMat);
      endCupRing.position.set(0, 0, 0.868);
      group.add(endCupRing);

      const knobSeal = new THREE.Mesh(new THREE.CircleGeometry(0.036, 14), goldMat);
      knobSeal.rotation.y = Math.PI;
      knobSeal.position.set(0, 0, -0.226);
      group.add(knobSeal);

      // Diamond-stitched crimson athletic grip tape wrap (lathed snug over handle taper)
      const gripProfile = [
        new THREE.Vector2(0.047, -0.145),
        new THREE.Vector2(0.049, 0.115),
      ];
      const grip = new THREE.Mesh(new THREE.LatheGeometry(gripProfile, 20), tapeMat);
      grip.rotation.x = Math.PI / 2;
      group.add(grip);

      for (const zCap of [-0.146, 0.116]) {
        const capBand = new THREE.Mesh(new THREE.TorusGeometry(0.048, 0.006, 6, 18), trimMat);
        capBand.position.set(0, 0, zCap);
        group.add(capBand);
      }

      // Metallic gold pro-league collar band with crisp crimson pinstripes
      const barrelBand = new THREE.Mesh(new THREE.CylinderGeometry(0.097, 0.092, 0.072, 22), goldMat);
      barrelBand.rotation.x = Math.PI / 2;
      barrelBand.position.set(0, 0, 0.585);
      group.add(barrelBand);

      for (const zOff of [0.547, 0.623]) {
        const pin = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.0055, 6, 22), trimMat);
        pin.position.set(0, 0, zOff);
        group.add(pin);
      }
      // Subtle burned-ash wood grain growth rings along barrel taper
      for (const [gz, gr] of [
        [0.24, 0.055],
        [0.36, 0.068],
        [0.48, 0.083],
        [0.72, 0.099],
      ]) {
        const grainRing = new THREE.Mesh(new THREE.TorusGeometry(gr, 0.0032, 5, 20), trimMat);
        grainRing.position.set(0, 0, gz);
        group.add(grainRing);
      }
      break;
    }

    case 'bomb': {
      bombBodyMat = makePbrMaterial('rivetedNavalSteel', {
        color: 0x212836,
        roughness: 0.2,
        metalness: 0.74,
        clearcoat: 0.58,
        clearcoatRoughness: 0.16,
        emissive: 0x000000,
        emissiveIntensity: 0,
        repeatX: 2,
        repeatY: 1,
        normalStrength: 0.72,
      });
      const brassMat = makePbrMaterial('brushedGoldMetal', {
        color: 0xf0ba4e,
        roughness: 0.2,
        metalness: 0.88,
        clearcoat: 0.55,
        clearcoatRoughness: 0.14,
      });
      const seamMat = makePbrMaterial('rivetedNavalSteel', {
        color: 0x2c3446,
        roughness: 0.34,
        metalness: 0.74,
      });
      const ropeMat = new THREE.MeshStandardMaterial({
        map: tex.ropeMap,
        bumpMap: tex.ropeBumpMap,
        bumpScale: 0.015,
        color: 0xffffff,
        roughness: 0.86,
      });

      const sphere = new THREE.Mesh(new THREE.SphereGeometry(0.295, 28, 22), bombBodyMat);
      sphere.name = '__protoBombBody';
      sphere.position.set(0, 0.05, 0.14);
      sphere.castShadow = true;
      sphere.receiveShadow = true;
      group.add(sphere);

      // Equatorial & vertical meridian riveted iron weld seams
      const eqSeam = new THREE.Mesh(new THREE.TorusGeometry(0.296, 0.014, 8, 32), seamMat);
      eqSeam.rotation.x = Math.PI / 2;
      eqSeam.position.set(0, 0.05, 0.14);
      group.add(eqSeam);

      const merSeam = new THREE.Mesh(new THREE.TorusGeometry(0.296, 0.012, 8, 32), seamMat);
      merSeam.rotation.y = Math.PI / 2;
      merSeam.position.set(0, 0.05, 0.14);
      group.add(merSeam);

      const rivetGeo = new THREE.SphereGeometry(0.019, 8, 8);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const rivet = new THREE.Mesh(rivetGeo, brassMat);
        rivet.position.set(Math.cos(a) * 0.304, 0.05, 0.14 + Math.sin(a) * 0.304);
        group.add(rivet);
        if (i % 2 === 1) {
          const mRivet = new THREE.Mesh(rivetGeo, seamMat);
          mRivet.position.set(0, 0.05 + Math.cos(a) * 0.302, 0.14 + Math.sin(a) * 0.302);
          group.add(mRivet);
        }
      }

      const collarRim = new THREE.Mesh(new THREE.TorusGeometry(0.112, 0.022, 8, 20), brassMat);
      collarRim.rotation.x = Math.PI / 2;
      collarRim.position.set(0, 0.32, 0.14);
      group.add(collarRim);

      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.092, 0.115, 0.09, 18), brassMat);
      cap.position.set(0, 0.355, 0.14);
      cap.castShadow = true;
      group.add(cap);

      // Tiny festive holly sprig tucked onto the fuse collar
      addWeaponHollySprig(group, -0.095, 0.36, 0.19, 1.3);

      // Braided cotton S-curve rope fuse + braided sleeve wrap
      const fuseCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0.39, 0.14),
        new THREE.Vector3(0.032, 0.47, 0.155),
        new THREE.Vector3(0.072, 0.515, 0.132),
        new THREE.Vector3(0.108, 0.545, 0.142),
      ]);
      const fuse = new THREE.Mesh(new THREE.TubeGeometry(fuseCurve, 16, 0.025, 8, false), ropeMat);
      group.add(fuse);

      const fuseClamp = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.036, 0.035, 10), brassMat);
      fuseClamp.position.set(0.008, 0.405, 0.144);
      fuseClamp.rotation.z = -0.35;
      group.add(fuseClamp);

      // Dynamic flickering multi-star plasma fuse spark
      const sparkCoreMat = new THREE.MeshBasicMaterial({ color: 0xfff8c9 });
      const sparkOuterMat = new THREE.MeshBasicMaterial({
        color: 0xff6a1a,
        side: THREE.DoubleSide,
      });
      const sparkHaloMat = new THREE.MeshBasicMaterial({
        color: 0xff9f1c,
        transparent: true,
        opacity: 0.46,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });

      fuseSpark = new THREE.Mesh(new THREE.OctahedronGeometry(0.052, 0), sparkCoreMat);
      fuseSpark.position.set(0.108, 0.548, 0.142);

      const flareGeo = createStarShapeGeometry(0.11, 0.032, 4, 0);
      const flareA = new THREE.Mesh(flareGeo, sparkOuterMat);
      const flareB = new THREE.Mesh(flareGeo, sparkOuterMat);
      flareB.rotation.y = Math.PI / 2;
      const flareC = new THREE.Mesh(flareGeo, sparkCoreMat);
      flareC.scale.setScalar(0.75);
      flareC.rotation.x = Math.PI / 2;
      flareC.rotation.z = Math.PI / 4;
      const sparkHalo = new THREE.Mesh(new THREE.SphereGeometry(0.095, 10, 8), sparkHaloMat);

      fuseSpark.add(flareA, flareB, flareC, sparkHalo);
      group.add(fuseSpark);

      // Pulsing red danger aura sphere & warning ring (activated on lit fuse)
      bombDangerAura = new THREE.Mesh(
        new THREE.SphereGeometry(0.45, 18, 14),
        new THREE.MeshBasicMaterial({
          color: 0xff2a2a,
          transparent: true,
          opacity: 0.25,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.BackSide,
        })
      );
      bombDangerAura.position.set(0, 0.05, 0.14);
      bombDangerAura.visible = false;
      group.add(bombDangerAura);

      const dangerRingGeo = new THREE.RingGeometry(0.36, 0.5, 28);
      dangerRingGeo.rotateX(-Math.PI / 2);
      bombDangerRing = new THREE.Mesh(
        dangerRingGeo,
        new THREE.MeshBasicMaterial({
          color: 0xff3b30,
          transparent: true,
          opacity: 0.65,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      bombDangerRing.position.set(0, -0.2, 0.14);
      bombDangerRing.visible = false;
      group.add(bombDangerRing);

      // Front & rear crisp danger emblems
      const badgeMat = new THREE.MeshBasicMaterial({ color: 0xff4757 });
      const badgeRingMat = new THREE.MeshStandardMaterial({
        color: 0xf4c44e,
        roughness: 0.3,
        metalness: 0.75,
      });
      for (const zDir of [-1, 1]) {
        const badge = new THREE.Mesh(new THREE.CircleGeometry(0.078, 16), badgeMat);
        badge.position.set(0, 0.065, 0.14 + zDir * 0.296);
        if (zDir < 0) badge.rotation.y = Math.PI;
        group.add(badge);

        const badgeRim = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.008, 6, 18), badgeRingMat);
        badgeRim.position.set(0, 0.065, 0.14 + zDir * 0.295);
        group.add(badgeRim);
      }
      break;
    }

    case 'mallet': {
      const drumMat = new THREE.MeshPhysicalMaterial({
        map: tex.malletDrumMap,
        normalMap: getPbrTextures('stitchedLeather').normalMap,
        normalScale: new THREE.Vector2(0.35, 0.35),
        color: 0xffffff,
        roughness: 0.36,
        metalness: 0.06,
        clearcoat: 0.45,
        clearcoatRoughness: 0.2,
      });
      const brassMat = makePbrMaterial('brushedGoldMetal', {
        color: 0xf6c954,
        roughness: 0.16,
        metalness: 0.92,
        clearcoat: 0.65,
        clearcoatRoughness: 0.12,
      });
      const creamMat = makePbrMaterial('stitchedLeather', {
        color: 0xfff6e5,
        roughness: 0.44,
        metalness: 0.04,
      });
      const crimsonMat = makePbrMaterial('stitchedLeather', {
        color: 0xe6294b,
        roughness: 0.34,
        clearcoat: 0.52,
        clearcoatRoughness: 0.18,
      });
      const gripMat = makePbrMaterial('stitchedLeather', {
        color: 0x2e7dff,
        roughness: 0.44,
        metalness: 0.08,
        clearcoat: 0.32,
        repeatX: 1,
        repeatY: 2,
      });
      const rubberMat = makePbrMaterial('brushedSciFiCarbon', {
        color: 0x232836,
        roughness: 0.82,
        metalness: 0.08,
      });

      // Turned springy handle (ergonomic ribbed grip + flexible accordion shock neck)
      const handleProfile = [
        new THREE.Vector2(0.001, -0.14),
        new THREE.Vector2(0.052, -0.13),
        new THREE.Vector2(0.046, -0.04),
        new THREE.Vector2(0.054, 0.04),
        new THREE.Vector2(0.046, 0.12),
        new THREE.Vector2(0.048, 0.24),
        new THREE.Vector2(0.036, 0.28),
        new THREE.Vector2(0.052, 0.31),
        new THREE.Vector2(0.036, 0.34),
        new THREE.Vector2(0.052, 0.37),
        new THREE.Vector2(0.042, 0.42),
        new THREE.Vector2(0.001, 0.43),
      ];
      const handle = new THREE.Mesh(new THREE.LatheGeometry(handleProfile, 18), gripMat);
      handle.rotation.x = Math.PI / 2;
      handle.castShadow = true;
      group.add(handle);

      // Rubber pommel cap + brass collar
      const pommelCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.054, 0.056, 0.028, 16), brassMat);
      pommelCollar.rotation.x = Math.PI / 2;
      pommelCollar.position.set(0, 0, -0.138);
      group.add(pommelCollar);

      const pommel = new THREE.Mesh(new THREE.SphereGeometry(0.072, 14, 12), rubberMat);
      pommel.scale.set(1, 1, 0.78);
      pommel.position.set(0, 0, -0.175);
      pommel.castShadow = true;
      group.add(pommel);

      // Giant carnival striped drum head
      const head = new THREE.Mesh(new THREE.CylinderGeometry(0.245, 0.245, 0.56, 28), drumMat);
      head.rotation.z = Math.PI / 2;
      head.position.set(0, 0, 0.58);
      head.castShadow = true;
      head.receiveShadow = true;
      group.add(head);

      // Central metallic brass studded collar band
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.258, 0.258, 0.115, 26), brassMat);
      band.rotation.z = Math.PI / 2;
      band.position.set(0, 0, 0.58);
      group.add(band);

      const studGeo = new THREE.SphereGeometry(0.025, 8, 8);
      for (let s = 0; s < 8; s++) {
        const a = (s / 8) * Math.PI * 2;
        const stud = new THREE.Mesh(studGeo, creamMat);
        stud.position.set(0, Math.cos(a) * 0.258, 0.58 + Math.sin(a) * 0.258);
        group.add(stud);
      }

      // Embossed double brass end-bands + perimeter tension rivets + cushioned drum faces
      const starGeo = createStarShapeGeometry(0.135, 0.058, 5, 0.02);
      const endStudGeo = new THREE.SphereGeometry(0.015, 6, 6);
      for (const side of [-1, 1]) {
        const innerBand = new THREE.Mesh(new THREE.CylinderGeometry(0.252, 0.252, 0.042, 24), brassMat);
        innerBand.rotation.z = Math.PI / 2;
        innerBand.position.set(side * 0.245, 0, 0.58);
        group.add(innerBand);

        const rimBand = new THREE.Mesh(new THREE.TorusGeometry(0.254, 0.025, 10, 28), brassMat);
        rimBand.rotation.y = Math.PI / 2;
        rimBand.position.set(side * 0.272, 0, 0.58);
        group.add(rimBand);

        for (let r = 0; r < 10; r++) {
          const ra = (r / 10) * Math.PI * 2;
          const lug = new THREE.Mesh(endStudGeo, creamMat);
          lug.position.set(side * 0.246, Math.cos(ra) * 0.256, 0.58 + Math.sin(ra) * 0.256);
          group.add(lug);
        }

        const drumPad = new THREE.Mesh(new THREE.CylinderGeometry(0.228, 0.238, 0.068, 24), creamMat);
        drumPad.rotation.z = Math.PI / 2;
        drumPad.position.set(side * 0.305, 0, 0.58);
        drumPad.castShadow = true;
        group.add(drumPad);

        const faceBacking = new THREE.Mesh(new THREE.CircleGeometry(0.175, 22), crimsonMat);
        faceBacking.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
        faceBacking.position.set(side * 0.34, 0, 0.58);
        group.add(faceBacking);

        const medRing = new THREE.Mesh(new THREE.TorusGeometry(0.172, 0.012, 8, 24), brassMat);
        medRing.rotation.y = Math.PI / 2;
        medRing.position.set(side * 0.341, 0, 0.58);
        group.add(medRing);

        const starMedallion = new THREE.Mesh(starGeo, brassMat);
        starMedallion.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
        starMedallion.position.set(side * 0.344, 0, 0.58);
        group.add(starMedallion);
      }
      break;
    }

    case 'candy': {
      candyGlowMat = new THREE.MeshPhysicalMaterial({
        map: tex.candySwirlMap,
        color: 0xffffff,
        roughness: 0.14,
        metalness: 0.08,
        clearcoat: 1.0,
        clearcoatRoughness: 0.06,
        iridescence: 0.9,
        iridescenceIOR: 1.38,
        emissive: 0xff9f1c,
        emissiveIntensity: 0.42,
      });
      const foilMat = new THREE.MeshPhysicalMaterial({
        map: tex.candyFoilMap,
        color: 0xffffff,
        roughness: 0.22,
        metalness: 0.38,
        clearcoat: 1.0,
        transparent: true,
        opacity: 0.88,
        side: THREE.DoubleSide,
      });
      const starMat = makePbrMaterial('brushedGoldMetal', {
        color: 0xffe66d,
        emissive: 0xffb703,
        emissiveIntensity: 0.65,
        roughness: 0.18,
        metalness: 0.6,
      });
      const stickMat = makePbrMaterial('agedOakPlanks', {
        color: 0xfff6ec,
        roughness: 0.36,
        metalness: 0.02,
      });

      // Plump giant twisted power lollipop/candy medallion core
      const core = new THREE.Mesh(new THREE.SphereGeometry(0.24, 28, 22), candyGlowMat);
      core.name = '__protoCandyCore';
      core.scale.set(1.06, 1.06, 0.72);
      core.position.set(0, 0.2, 0);
      core.castShadow = true;
      group.add(core);

      // Glossy spiral peppermint glaze ring & sugar-crystal rim halo
      const peppermintMat = new THREE.MeshPhysicalMaterial({
        map: tex.peppermintGlazeMap,
        roughness: 0.1,
        metalness: 0.06,
        clearcoat: 1.0,
        clearcoatRoughness: 0.05,
      });
      const pepGlaze = new THREE.Mesh(new THREE.TorusGeometry(0.236, 0.032, 12, 30), peppermintMat);
      pepGlaze.position.set(0, 0.2, 0);
      group.add(pepGlaze);

      const sugarRim = new THREE.Mesh(new THREE.TorusGeometry(0.252, 0.016, 8, 28), foilMat);
      sugarRim.position.set(0, 0.2, 0);
      group.add(sugarRim);

      // Cute candy stick base + festive crimson holly bow tied at neck
      const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.26, 12), stickMat);
      stick.position.set(0, -0.06, 0);
      group.add(stick);

      const neckBow = buildGiftBowGroup(0xd0182b, 0.72, false);
      neckBow.position.set(0, -0.035, 0.036);
      group.add(neckBow);
      addWeaponHollySprig(group, 0, -0.018, 0.055, 1.15);

      // Gleaming twisted cellophane foil tail wraps on top & bottom
      for (const dir of [-1, 1]) {
        const twist = new THREE.Mesh(
          new THREE.ConeGeometry(0.185, 0.23, 12, 1, true),
          foilMat
        );
        twist.position.set(0, 0.2 + dir * 0.34, 0);
        twist.rotation.x = dir > 0 ? Math.PI : 0;
        twist.rotation.y = dir * 0.45;
        twist.castShadow = true;
        group.add(twist);

        const knotRing = new THREE.Mesh(new THREE.TorusGeometry(0.066, 0.02, 8, 16), foilMat);
        knotRing.rotation.x = Math.PI / 2;
        knotRing.position.set(0, 0.2 + dir * 0.24, 0);
        group.add(knotRing);
      }

      // Raised golden star crests on front & back
      const badgeStarGeo = createStarShapeGeometry(0.115, 0.052, 5, 0.022);
      for (const zSide of [-1, 1]) {
        const starBadge = new THREE.Mesh(badgeStarGeo, starMat);
        starBadge.position.set(0, 0.2, zSide * 0.175);
        if (zSide < 0) starBadge.rotation.y = Math.PI;
        group.add(starBadge);
      }

      // Gently orbiting golden star sparkles
      candyOrbiters = new THREE.Group();
      candyOrbiters.position.set(0, 0.2, 0);
      const miniStarGeo = createStarShapeGeometry(0.056, 0.022, 4, 0.01);
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2;
        const rad = 0.34 + (i % 2) * 0.06;
        const orbiter = new THREE.Mesh(miniStarGeo, starMat);
        orbiter.position.set(Math.cos(a) * rad, Math.sin(a * 2) * 0.11, Math.sin(a) * rad);
        orbiter.rotation.y = -a;
        candyOrbiters.add(orbiter);
      }
      group.add(candyOrbiters);
      break;
    }

    case 'freeze': {
      const cryoShellMat = makePbrMaterial('brushedSciFiCarbon', {
        color: 0x5cc9ff,
        roughness: 0.24,
        metalness: 0.24,
        clearcoat: 0.68,
        repeatX: 2,
        repeatY: 1,
      });
      const snowTrimMat = makePbrMaterial('frostedCandyTile', {
        color: 0xeef9ff,
        roughness: 0.3,
        metalness: 0.1,
      });
      const chromeMat = makePbrMaterial('rivetedNavalSteel', {
        color: 0xd8e4f0,
        roughness: 0.18,
        metalness: 0.9,
      });
      const gripMat = makePbrMaterial('stitchedLeather', {
        color: 0x1d3557,
        roughness: 0.6,
        metalness: 0.1,
      });
      const cryoCoreMat = makePbrMaterial('glacialIceCrystal', {
        color: 0x7cf5ff,
        emissive: 0x00ccf5,
        emissiveIntensity: 1.04,
        roughness: 0.08,
        clearcoat: 1.0,
        transparent: true,
        opacity: 0.88,
      });
      const gaugeBrassMat = makePbrMaterial('brushedGoldMetal', { roughness: 0.24, metalness: 0.88 });
      const glassSleeveMat = new THREE.MeshPhysicalMaterial({
        color: 0xe6fbff,
        roughness: 0.06,
        metalness: 0.05,
        clearcoat: 1.0,
        transparent: true,
        opacity: 0.36,
      });

      // Ergonomic grip
      const grip = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.22, 0.11), gripMat);
      grip.position.set(0, -0.07, 0.01);
      grip.rotation.x = -0.24;
      grip.castShadow = true;
      group.add(grip);

      // Rounded sci-fi blaster receiver & snow-blue barrel housing
      const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.095, 0.28, 8, 16), cryoShellMat);
      body.rotation.x = Math.PI / 2;
      body.position.set(0, 0.08, 0.18);
      body.castShadow = true;
      group.add(body);

      const shroud = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.12, 0.26), snowTrimMat);
      shroud.position.set(0, 0.11, 0.22);
      shroud.castShadow = true;
      group.add(shroud);

      // Glowing translucent icy crystal barrel core inside clear glass coolant sleeve
      const iceCore = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.34, 14), cryoCoreMat);
      iceCore.rotation.x = Math.PI / 2;
      iceCore.position.set(0, 0.08, 0.34);
      group.add(iceCore);

      const glassSleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.072, 0.31, 14), glassSleeveMat);
      glassSleeve.rotation.x = Math.PI / 2;
      glassSleeve.position.set(0, 0.08, 0.35);
      group.add(glassSleeve);

      // Brushed chrome cooling fins & flared cryo nozzle
      for (let f = 0; f < 3; f++) {
        const fin = new THREE.Mesh(new THREE.TorusGeometry(0.086, 0.012, 6, 18), chromeMat);
        fin.position.set(0, 0.08, 0.28 + f * 0.085);
        group.add(fin);
      }

      const muzzle = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.075, 0.11, 16), chromeMat);
      muzzle.rotation.x = Math.PI / 2;
      muzzle.position.set(0, 0.08, 0.54);
      muzzle.castShadow = true;
      group.add(muzzle);

      // Translucent cryo canister slung beneath barrel
      const canister = new THREE.Mesh(new THREE.CapsuleGeometry(0.056, 0.16, 6, 12), cryoCoreMat);
      canister.rotation.x = Math.PI / 2;
      canister.position.set(0, -0.02, 0.26);
      group.add(canister);

      const canisterCap = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.03, 12), chromeMat);
      canisterCap.rotation.x = Math.PI / 2;
      canisterCap.position.set(0, -0.02, 0.36);
      group.add(canisterCap);

      const muzzleIceGlow = new THREE.Mesh(new THREE.TorusGeometry(0.062, 0.014, 8, 16), cryoCoreMat);
      muzzleIceGlow.position.set(0, 0.08, 0.59);
      group.add(muzzleIceGlow);

      // Side brass pressure gauge dial with calibrated face & needle
      addPressureGaugeAssembly(group, 0.095, 0.09, 0.12, tex.gaugeDialMap, gaugeBrassMat, 1.05);
      break;
    }

    case 'taser': {
      const yellowMat = makePbrMaterial('brushedSciFiCarbon', {
        color: 0xffc300,
        roughness: 0.34,
        metalness: 0.16,
        clearcoat: 0.44,
      });
      const hazardMat = new THREE.MeshStandardMaterial({
        map: tex.taserHazardMap,
        color: 0xffffff,
        roughness: 0.46,
        metalness: 0.1,
      });
      const charcoalMat = makePbrMaterial('stitchedLeather', {
        color: 0x20242e,
        roughness: 0.56,
        metalness: 0.18,
        repeatX: 2,
        repeatY: 2,
      });
      const chromeMat = makePbrMaterial('rivetedNavalSteel', {
        color: 0xdbe4ee,
        roughness: 0.16,
        metalness: 0.92,
      });
      const copperMat = makePbrMaterial('ceramicGlazeBrass', {
        color: 0xd97736,
        roughness: 0.22,
        metalness: 0.88,
      });
      const arcMat = new THREE.MeshStandardMaterial({
        color: 0x7af5ff,
        emissive: 0x22d3ee,
        emissiveIntensity: 1.18,
        roughness: 0.14,
      });

      // Tactical ribbed handle
      const grip = new THREE.Mesh(new THREE.BoxGeometry(0.082, 0.21, 0.11), charcoalMat);
      grip.position.set(0, -0.065, 0.0);
      grip.rotation.x = -0.22;
      grip.castShadow = true;
      group.add(grip);

      const gripRibGeo = new THREE.BoxGeometry(0.092, 0.016, 0.118);
      for (let r = 0; r < 4; r++) {
        const rib = new THREE.Mesh(gripRibGeo, charcoalMat);
        const ry = -0.13 + r * 0.042;
        rib.position.set(0, ry, -ry * 0.22);
        rib.rotation.x = -0.22;
        group.add(rib);
      }

      // Rugged stunner frame + hazard warning top plate
      const frame = new THREE.Mesh(new THREE.BoxGeometry(0.145, 0.145, 0.34), yellowMat);
      frame.position.set(0, 0.075, 0.16);
      frame.castShadow = true;
      group.add(frame);

      const stripePlate = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.048, 0.22), hazardMat);
      stripePlate.position.set(0, 0.075, 0.15);
      group.add(stripePlate);

      const frontBlock = new THREE.Mesh(new THREE.BoxGeometry(0.135, 0.13, 0.09), charcoalMat);
      frontBlock.position.set(0, 0.075, 0.36);
      frontBlock.castShadow = true;
      group.add(frontBlock);

      // Twin chrome electrode prongs + wound helical copper Tesla coils + glowing electric blue arc
      for (const side of [-1, 1]) {
        const prong = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.018, 0.17, 10), chromeMat);
        prong.rotation.x = Math.PI / 2;
        prong.position.set(side * 0.046, 0.082, 0.48);
        group.add(prong);

        const helixPts: THREE.Vector3[] = [];
        for (let s = 0; s <= 18; s++) {
          const u = s / 18;
          const a = u * Math.PI * 6;
          helixPts.push(
            new THREE.Vector3(
              side * 0.046 + Math.cos(a) * 0.024,
              0.082 + Math.sin(a) * 0.024,
              0.405 + u * 0.095
            )
          );
        }
        const coilMesh = new THREE.Mesh(
          new THREE.TubeGeometry(new THREE.CatmullRomCurve3(helixPts), 20, 0.0055, 6, false),
          copperMat
        );
        group.add(coilMesh);

        const tip = new THREE.Mesh(new THREE.SphereGeometry(0.02, 8, 8), arcMat);
        tip.position.set(side * 0.046, 0.082, 0.565);
        group.add(tip);
      }

      // Top copper Tesla capacitor drum + side voltage gauge dial
      const teslaCore = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.16, 12), copperMat);
      teslaCore.rotation.x = Math.PI / 2;
      teslaCore.position.set(0, 0.145, 0.24);
      group.add(teslaCore);

      addPressureGaugeAssembly(group, 0.08, 0.095, 0.22, tex.gaugeDialMap, copperMat, 0.92);

      const arcCoil = new THREE.Mesh(new THREE.TorusGeometry(0.056, 0.014, 6, 16), arcMat);
      arcCoil.rotation.x = Math.PI / 2;
      arcCoil.position.set(0, 0.082, 0.48);
      group.add(arcCoil);

      const arcBridge = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.018, 0.018), arcMat);
      arcBridge.position.set(0, 0.082, 0.555);
      arcBridge.rotation.z = 0.22;
      group.add(arcBridge);
      break;
    }

    case 'plunger': {
      const woodMat = makePbrMaterial('agedOakPlanks', {
        color: 0xd99b66,
        roughness: 0.42,
        metalness: 0.04,
        clearcoat: 0.38,
        repeatX: 1,
        repeatY: 2,
      });
      const brassMat = makePbrMaterial('brushedGoldMetal', {
        color: 0xe6b64c,
        roughness: 0.24,
        metalness: 0.86,
      });
      const rubberMat = new THREE.MeshPhysicalMaterial({
        color: 0xe6294b,
        roughness: 0.3,
        metalness: 0.04,
        clearcoat: 0.7,
      });
      const stringMat = new THREE.MeshStandardMaterial({
        color: 0xfff3d6,
        roughness: 0.72,
      });

      // Varnished crossbow stock + grip
      const grip = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.2, 0.1), woodMat);
      grip.position.set(0, -0.06, -0.02);
      grip.rotation.x = -0.25;
      grip.castShadow = true;
      group.add(grip);

      const stock = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.085, 0.54), woodMat);
      stock.position.set(0, 0.055, 0.18);
      stock.castShadow = true;
      group.add(stock);

      // Curved brass bow limbs spanning ±X
      const bowCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.3, 0.06, 0.26),
        new THREE.Vector3(-0.16, 0.065, 0.4),
        new THREE.Vector3(0, 0.07, 0.43),
        new THREE.Vector3(0.16, 0.065, 0.4),
        new THREE.Vector3(0.3, 0.06, 0.26),
      ]);
      const bowLimb = new THREE.Mesh(new THREE.TubeGeometry(bowCurve, 18, 0.022, 8, false), brassMat);
      bowLimb.castShadow = true;
      group.add(bowLimb);

      // Taut bowstring
      const stringMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.6, 6), stringMat);
      stringMesh.rotation.z = Math.PI / 2;
      stringMesh.position.set(0, 0.065, 0.26);
      group.add(stringMesh);

      // Loaded wooden dart shaft + glossy crimson rubber suction cup plunger
      const dartShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.44, 10), woodMat);
      dartShaft.rotation.x = Math.PI / 2;
      dartShaft.position.set(0, 0.115, 0.34);
      group.add(dartShaft);

      const cupProfile = [
        new THREE.Vector2(0.001, -0.02),
        new THREE.Vector2(0.042, -0.02),
        new THREE.Vector2(0.068, 0.04),
        new THREE.Vector2(0.132, 0.115),
        new THREE.Vector2(0.142, 0.135),
        new THREE.Vector2(0.122, 0.138),
        new THREE.Vector2(0.065, 0.06),
        new THREE.Vector2(0.001, 0.045),
      ];
      const suctionCup = new THREE.Mesh(new THREE.LatheGeometry(cupProfile, 22), rubberMat);
      suctionCup.rotation.x = Math.PI / 2;
      suctionCup.position.set(0, 0.115, 0.54);
      suctionCup.castShadow = true;
      group.add(suctionCup);

      // Ribbed rubber compression rings on suction cup exterior
      for (const [rz, rr] of [
        [0.57, 0.068],
        [0.615, 0.102],
      ]) {
        const rib = new THREE.Mesh(new THREE.TorusGeometry(rr, 0.011, 8, 22), rubberMat);
        rib.position.set(0, 0.115, rz);
        group.add(rib);
      }
      break;
    }

    case 'banana': {
      const yellowMat = new THREE.MeshPhysicalMaterial({
        color: 0xffe135,
        roughness: 0.26,
        metalness: 0.04,
        clearcoat: 0.65,
        sheen: 0.25,
      });
      const innerMat = new THREE.MeshStandardMaterial({
        color: 0xfff5bd,
        roughness: 0.68,
      });
      const tipMat = makePbrMaterial('agedOakPlanks', {
        color: 0x5c3a1e,
        roughness: 0.84,
      });

      // Curved glossy cartoon banana arc
      const bananaCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, -0.08, -0.14),
        new THREE.Vector3(0.05, 0.07, 0.08),
        new THREE.Vector3(0.03, 0.15, 0.3),
        new THREE.Vector3(-0.04, 0.08, 0.48),
      ]);
      const body = new THREE.Mesh(new THREE.TubeGeometry(bananaCurve, 18, 0.088, 12, false), yellowMat);
      body.castShadow = true;
      group.add(body);

      // Dark stem & tip caps
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.046, 0.1, 8), tipMat);
      stem.position.set(0, -0.11, -0.17);
      stem.rotation.x = 0.85;
      group.add(stem);

      const blossom = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.09, 8), tipMat);
      blossom.position.set(-0.055, 0.05, 0.51);
      blossom.rotation.x = 2.05;
      group.add(blossom);

      // Playful peeled petal collar
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2;
        const petal = new THREE.Mesh(new THREE.CapsuleGeometry(0.032, 0.13, 6, 8), yellowMat);
        petal.position.set(-0.02 + Math.cos(a) * 0.095, 0.11 + Math.sin(a) * 0.06, 0.37);
        petal.rotation.z = a + 0.8;
        petal.rotation.x = 0.55;
        group.add(petal);
      }

      const fruitTip = new THREE.Mesh(new THREE.SphereGeometry(0.058, 10, 8), innerMat);
      fruitTip.position.set(0.01, 0.13, 0.35);
      group.add(fruitTip);
      break;
    }

    case 'nunchucks': {
      const batonWoodMat = makePbrMaterial('agedOakPlanks', {
        color: 0xeeb86e,
        roughness: 0.34,
        metalness: 0.05,
        clearcoat: 0.52,
        repeatX: 1,
        repeatY: 2,
      });
      const gripWrapMat = makePbrMaterial('stitchedLeather', {
        color: 0xb82222,
        roughness: 0.62,
        metalness: 0.05,
        repeatX: 2,
        repeatY: 2,
      });
      const chainSteelMat = makePbrMaterial('rivetedNavalSteel', {
        color: 0xd0dae6,
        roughness: 0.18,
        metalness: 0.92,
        clearcoat: 0.58,
        clearcoatRoughness: 0.14,
      });
      const brassCollarMat = makePbrMaterial('brushedGoldMetal', {
        color: 0xf4c44e,
        roughness: 0.18,
        metalness: 0.92,
        clearcoat: 0.6,
        clearcoatRoughness: 0.12,
      });
      const accentRingMat = makePbrMaterial('stitchedLeather', {
        color: 0xd62828,
        roughness: 0.42,
        metalness: 0.15,
      });

      // Near held baton centered around grip (0,0,0), extending forward +Z
      const nearBaton = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.038, 0.42, 16), batonWoodMat);
      nearBaton.rotation.x = Math.PI / 2;
      nearBaton.position.set(0, 0.02, 0.06);
      nearBaton.castShadow = true;
      group.add(nearBaton);

      const nearWrap = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.043, 0.17, 16), gripWrapMat);
      nearWrap.rotation.x = Math.PI / 2;
      nearWrap.position.set(0, 0.02, -0.02);
      group.add(nearWrap);

      const nearCap = new THREE.Mesh(new THREE.SphereGeometry(0.042, 12, 10), brassCollarMat);
      nearCap.position.set(0, 0.02, -0.15);
      group.add(nearCap);

      const nearCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.042, 16), brassCollarMat);
      nearCollar.rotation.x = Math.PI / 2;
      nearCollar.position.set(0, 0.02, 0.27);
      group.add(nearCollar);

      // Curved steel chain links arching forward to the swinging baton
      const linkGeo = new THREE.TorusGeometry(0.034, 0.011, 8, 14);
      const linkOffsets: Array<[number, number, number, number, number, number]> = [
        [0, 0.03, 0.315, 0, Math.PI / 2, 0],
        [0.022, 0.05, 0.365, Math.PI / 2, 0.4, 0.3],
        [0.055, 0.055, 0.415, 0.25, Math.PI / 2, -0.45],
        [0.095, 0.025, 0.455, Math.PI / 2, -0.5, 0.25],
      ];
      for (const [lx, ly, lz, rx, ry, rz] of linkOffsets) {
        const link = new THREE.Mesh(linkGeo, chainSteelMat);
        link.position.set(lx, ly, lz);
        link.rotation.set(rx, ry, rz);
        link.castShadow = true;
        group.add(link);
      }

      // Swinging outer baton angled dynamically forward & slightly outward
      const outerGroup = new THREE.Group();
      outerGroup.position.set(0.11, 0.01, 0.48);
      outerGroup.rotation.set(0.58, -0.32, -0.44);

      const outerCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.046, 0.04, 16), brassCollarMat);
      outerCollar.rotation.x = Math.PI / 2;
      outerCollar.position.z = 0.02;
      outerGroup.add(outerCollar);

      const outerBaton = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.046, 0.42, 16), batonWoodMat);
      outerBaton.rotation.x = Math.PI / 2;
      outerBaton.position.z = 0.23;
      outerBaton.castShadow = true;
      outerGroup.add(outerBaton);

      const outerStripe = new THREE.Mesh(new THREE.CylinderGeometry(0.047, 0.047, 0.05, 16), accentRingMat);
      outerStripe.rotation.x = Math.PI / 2;
      outerStripe.position.z = 0.37;
      outerGroup.add(outerStripe);

      const outerCap = new THREE.Mesh(new THREE.SphereGeometry(0.046, 12, 10), brassCollarMat);
      outerCap.position.z = 0.44;
      outerGroup.add(outerCap);

      group.add(outerGroup);
      break;
    }

    case 'shovel': {
      const ashMat = makePbrMaterial('agedOakPlanks', {
        color: 0xd9a773,
        roughness: 0.42,
        metalness: 0.04,
        clearcoat: 0.28,
        repeatX: 1,
        repeatY: 3,
      });
      const spadeSteelMat = makePbrMaterial('rivetedNavalSteel', {
        color: 0xc8d2de,
        roughness: 0.22,
        metalness: 0.86,
        clearcoat: 0.48,
        clearcoatRoughness: 0.18,
        repeatX: 2,
        repeatY: 2,
        normalStrength: 0.65,
      });
      const handlePlasticMat = makePbrMaterial('stitchedLeather', {
        color: 0xd9480f,
        roughness: 0.48,
        metalness: 0.08,
      });
      const rivetMat = makePbrMaterial('rivetedNavalSteel', {
        color: 0x3b4252,
        roughness: 0.35,
        metalness: 0.8,
      });

      // Ergonomic D-grip handle at butt (-Z)
      const dCross = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.2, 14), handlePlasticMat);
      dCross.rotation.z = Math.PI / 2;
      dCross.position.set(0, 0.02, -0.355);
      dCross.castShadow = true;
      group.add(dCross);

      const dYoke = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.036, 0.036), rivetMat);
      dYoke.position.set(0, 0.02, -0.235);
      group.add(dYoke);

      for (const side of [-1, 1]) {
        const dArm = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.022, 0.13, 10), handlePlasticMat);
        dArm.rotation.x = Math.PI / 2;
        dArm.position.set(side * 0.095, 0.02, -0.295);
        group.add(dArm);
      }

      const tCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.04, 0.06, 14), rivetMat);
      tCollar.rotation.x = Math.PI / 2;
      tCollar.position.set(0, 0.02, -0.21);
      group.add(tCollar);

      // Sturdy straight hardwood shaft through hand grip (0,0,0) forward
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.038, 0.74, 16), ashMat);
      shaft.rotation.x = Math.PI / 2;
      shaft.position.set(0, 0.02, 0.14);
      shaft.castShadow = true;
      group.add(shaft);

      // Riveted steel hosel/socket collar
      const socket = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.042, 0.14, 16), spadeSteelMat);
      socket.rotation.x = Math.PI / 2;
      socket.position.set(0, 0.02, 0.51);
      socket.castShadow = true;
      group.add(socket);

      for (const rz of [0.47, 0.54]) {
        const rivet = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.1, 8), rivetMat);
        rivet.rotation.z = Math.PI / 2;
        rivet.position.set(0, 0.02, rz);
        group.add(rivet);
      }

      // Broad curved brushed-steel spade scoop blade
      const bladeShape = new THREE.Shape();
      bladeShape.moveTo(-0.2, 0.0);
      bladeShape.lineTo(-0.2, 0.24);
      bladeShape.quadraticCurveTo(-0.18, 0.4, 0.0, 0.46);
      bladeShape.quadraticCurveTo(0.18, 0.4, 0.2, 0.24);
      bladeShape.lineTo(0.2, 0.0);
      bladeShape.closePath();

      const bladeGeo = new THREE.ExtrudeGeometry(bladeShape, {
        depth: 0.024,
        bevelEnabled: true,
        bevelThickness: 0.008,
        bevelSize: 0.006,
        bevelSegments: 2,
      });
      const blade = new THREE.Mesh(bladeGeo, spadeSteelMat);
      blade.rotation.x = Math.PI / 2 + 0.14;
      blade.position.set(0, 0.02, 0.54);
      blade.castShadow = true;
      blade.receiveShadow = true;
      group.add(blade);

      // Upturned side scoop lips + top boot-kick ledge for silhouette readability
      const ledge = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.044, 0.045), spadeSteelMat);
      ledge.position.set(0, 0.04, 0.56);
      ledge.castShadow = true;
      group.add(ledge);

      for (const side of [-1, 1]) {
        const flange = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.048, 0.26), spadeSteelMat);
        flange.position.set(side * 0.195, 0.03, 0.68);
        flange.rotation.z = side * 0.35;
        flange.rotation.x = 0.12;
        group.add(flange);
      }
      break;
    }

    case 'sticky_bomb': {
      const rubberMat = makePbrMaterial('brushedSciFiCarbon', {
        color: 0x202530,
        roughness: 0.68,
        metalness: 0.14,
        normalStrength: 0.65,
      });
      const suctionMat = makePbrMaterial('brushedSciFiCarbon', {
        color: 0x3b4252,
        roughness: 0.72,
        metalness: 0.08,
      });
      const hazardMat = new THREE.MeshStandardMaterial({
        map: tex.taserHazardMap,
        roughness: 0.42,
        metalness: 0.18,
      });
      const metalBoltMat = makePbrMaterial('rivetedNavalSteel', {
        color: 0xb0bac8,
        roughness: 0.28,
        metalness: 0.85,
      });
      const ledMat = new THREE.MeshStandardMaterial({
        color: 0xff2233,
        emissive: 0xff1e34,
        emissiveIntensity: 1.0,
        roughness: 0.18,
      });

      // Grip handle stalk + suction cup base at rear (-Z / near hand)
      const gripStem = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.18, 14), suctionMat);
      gripStem.rotation.x = Math.PI / 2;
      gripStem.position.set(0, 0.03, 0.02);
      gripStem.castShadow = true;
      group.add(gripStem);

      const suctionCup = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.08, 0.075, 20), suctionMat);
      suctionCup.rotation.x = Math.PI / 2;
      suctionCup.position.set(0, 0.03, 0.11);
      suctionCup.castShadow = true;
      group.add(suctionCup);

      // Chunky dark rubber mine sphere slightly forward of hand
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.21, 20, 16), rubberMat);
      body.scale.set(1, 0.86, 1);
      body.position.set(0, 0.06, 0.26);
      body.castShadow = true;
      group.add(body);

      const hazardBand = new THREE.Mesh(new THREE.CylinderGeometry(0.214, 0.214, 0.075, 22, 1, true), hazardMat);
      hazardBand.position.set(0, 0.06, 0.26);
      group.add(hazardBand);

      const boltGeo = new THREE.CylinderGeometry(0.02, 0.02, 0.025, 6);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const bolt = new THREE.Mesh(boltGeo, metalBoltMat);
        bolt.position.set(Math.cos(a) * 0.145, 0.17, 0.26 + Math.sin(a) * 0.145);
        bolt.rotation.set(Math.sin(a) * 0.55, 0, -Math.cos(a) * 0.55);
        group.add(bolt);
      }

      // Top bezel & blinking crimson LED dome
      const bezel = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.082, 0.04, 16), metalBoltMat);
      bezel.position.set(0, 0.235, 0.26);
      group.add(bezel);

      const led = new THREE.Mesh(new THREE.SphereGeometry(0.056, 14, 12), ledMat);
      led.position.set(0, 0.26, 0.26);
      group.add(led);
      fuseSpark = led;
      break;
    }

    case 'leaf_blower': {
      const yellowShellMat = makePbrMaterial('brushedSciFiCarbon', {
        color: 0xffc300,
        roughness: 0.3,
        metalness: 0.16,
        clearcoat: 0.55,
      });
      const darkHousingMat = makePbrMaterial('brushedSciFiCarbon', {
        color: 0x22262f,
        roughness: 0.54,
        metalness: 0.22,
      });
      const chromeTrimMat = makePbrMaterial('rivetedNavalSteel', {
        color: 0xd0d7e2,
        roughness: 0.24,
        metalness: 0.86,
      });
      const chargeMat = new THREE.MeshStandardMaterial({
        color: 0x38e54d,
        emissive: 0x1fbf38,
        emissiveIntensity: 0.72,
        roughness: 0.25,
      });

      // Ergonomic main hand grip at origin
      const grip = new THREE.Mesh(new THREE.BoxGeometry(0.078, 0.21, 0.11), darkHousingMat);
      grip.position.set(0, -0.05, 0.0);
      grip.rotation.x = -0.2;
      grip.castShadow = true;
      group.add(grip);

      const topHandle = new THREE.Mesh(new THREE.BoxGeometry(0.086, 0.055, 0.24), darkHousingMat);
      topHandle.position.set(0, 0.23, 0.1);
      group.add(topHandle);

      // Sunny yellow volute turbine blower body
      const turbine = new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.165, 0.17, 22), yellowShellMat);
      turbine.rotation.z = Math.PI / 2;
      turbine.position.set(0, 0.09, 0.14);
      turbine.castShadow = true;
      group.add(turbine);

      const rearDome = new THREE.Mesh(new THREE.SphereGeometry(0.145, 16, 14), yellowShellMat);
      rearDome.scale.set(0.92, 0.96, 1.18);
      rearDome.position.set(0, 0.09, 0.06);
      rearDome.castShadow = true;
      group.add(rearDome);

      // Dark circular side intake grille & visible multi-blade chrome turbine intake fan + shell bolts
      const bladeGeo = new THREE.BoxGeometry(0.012, 0.095, 0.03);
      const boltGeo = new THREE.SphereGeometry(0.014, 6, 6);
      for (const side of [-1, 1]) {
        const grilleRim = new THREE.Mesh(new THREE.TorusGeometry(0.125, 0.015, 8, 20), darkHousingMat);
        grilleRim.rotation.y = Math.PI / 2;
        grilleRim.position.set(side * 0.088, 0.09, 0.14);
        group.add(grilleRim);

        const intakePlate = new THREE.Mesh(new THREE.CylinderGeometry(0.118, 0.118, 0.018, 18), darkHousingMat);
        intakePlate.rotation.z = Math.PI / 2;
        intakePlate.position.set(side * 0.072, 0.09, 0.14);
        group.add(intakePlate);

        const fanGroup = new THREE.Group();
        fanGroup.name = side < 0 ? 'turbineFanL' : 'turbineFanR';
        fanGroup.position.set(side * 0.086, 0.09, 0.14);
        const fanHub = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.024, 12), chromeTrimMat);
        fanHub.rotation.z = Math.PI / 2;
        fanGroup.add(fanHub);
        for (let b = 0; b < 6; b++) {
          const ang = (b / 6) * Math.PI * 2;
          const blade = new THREE.Mesh(bladeGeo, chromeTrimMat);
          blade.position.set(0, Math.cos(ang) * 0.062, Math.sin(ang) * 0.062);
          blade.rotation.x = ang;
          blade.rotation.y = 0.42;
          fanGroup.add(blade);
        }
        group.add(fanGroup);

        for (let h = 0; h < 6; h++) {
          const ha = (h / 6) * Math.PI * 2 + 0.25;
          const bolt = new THREE.Mesh(boltGeo, chromeTrimMat);
          bolt.position.set(side * 0.092, 0.09 + Math.cos(ha) * 0.142, 0.14 + Math.sin(ha) * 0.142);
          group.add(bolt);
        }
      }

      // Rear green-lit battery pack
      const battery = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.13, 0.12), darkHousingMat);
      battery.position.set(0, -0.02, -0.08);
      battery.castShadow = true;
      group.add(battery);

      const chargeBar = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.024, 0.02), chargeMat);
      chargeBar.position.set(0, 0.01, -0.142);
      group.add(chargeBar);

      // Long air-stream blower tube + flared duckbill nozzle along +Z
      const tubeCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.1, 0.12, 16), yellowShellMat);
      tubeCollar.rotation.x = Math.PI / 2;
      tubeCollar.position.set(0, 0.075, 0.28);
      tubeCollar.castShadow = true;
      group.add(tubeCollar);

      const mainTube = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.082, 0.42, 16), darkHousingMat);
      mainTube.rotation.x = Math.PI / 2;
      mainTube.position.set(0, 0.07, 0.5);
      mainTube.castShadow = true;
      group.add(mainTube);

      const accentBand = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.077, 0.05, 16), yellowShellMat);
      accentBand.rotation.x = Math.PI / 2;
      accentBand.position.set(0, 0.07, 0.56);
      group.add(accentBand);

      const nozzleFlare = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.068, 0.12, 16), darkHousingMat);
      nozzleFlare.rotation.x = Math.PI / 2;
      nozzleFlare.scale.set(1.24, 0.78, 1);
      nozzleFlare.position.set(0, 0.07, 0.74);
      nozzleFlare.castShadow = true;
      group.add(nozzleFlare);
      break;
    }
  }

  if (fuseSpark) fuseSpark.name = '__protoFuseSpark';
  if (bombDangerAura) bombDangerAura.name = '__protoBombDangerAura';
  if (bombDangerRing) bombDangerRing.name = '__protoBombDangerRing';
  if (candyOrbiters) candyOrbiters.name = '__protoCandyOrbiters';
  void bombBodyMat;
  void candyGlowMat;
  return group;
}

/**
 * Manages ground & parachuting weapon visuals in the arena.
 */
export class WeaponMeshFactory {
  private readonly crateVisuals = new Map<string, CrateVisual>();
  private readonly projectileVisuals = new Map<string, ProjectileVisual>();
  private readonly candyVisuals = new Map<string, CandyVisual>();
  private readonly scratchActiveCandyIds = new Set<string>();
  private readonly scratchActiveCrateIds = new Set<string>();
  private readonly scratchActiveProjectileIds = new Set<string>();

  public syncCandies(
    parent: THREE.Object3D,
    candies: CandySnapshot[] | undefined,
    time: number,
    dt = 1 / 60,
    leadTime = 0
  ): void {
    const activeIds = this.scratchActiveCandyIds;
    activeIds.clear();
    const list = candies ?? [];
    for (const c of list) {
      activeIds.add(c.id);
      let cv = this.candyVisuals.get(c.id);
      if (!cv || cv.kind !== c.kind) {
        if (cv) {
          parent.remove(cv.root);
          disposeCandyVisual(cv);
        }
        cv = createCandyVisual(c);
        this.candyVisuals.set(c.id, cv);
        parent.add(cv.root);
      }
      updateCandyVisual(cv, c, time, dt, leadTime);
    }

    for (const [id, cv] of this.candyVisuals.entries()) {
      if (!activeIds.has(id)) {
        parent.remove(cv.root);
        disposeCandyVisual(cv);
        this.candyVisuals.delete(id);
      }
    }
  }

  public clearCandies(parent?: THREE.Object3D): void {
    for (const cv of this.candyVisuals.values()) {
      parent?.remove(cv.root);
      disposeCandyVisual(cv);
    }
    this.candyVisuals.clear();
  }

  public syncCrates(
    parent: THREE.Object3D,
    crates: CrateSnapshot[] | undefined,
    time: number,
    dt = 1 / 60,
    leadTime = 0
  ): void {
    const activeIds = this.scratchActiveCrateIds;
    activeIds.clear();
    const list = crates ?? [];
    for (const c of list) {
      activeIds.add(c.id);
      let cv = this.crateVisuals.get(c.id);
      if (!cv || cv.kind !== c.kind) {
        if (cv) {
          parent.remove(cv.root);
          disposeCrateVisual(cv);
        }
        cv = createCrateVisual(c);
        this.crateVisuals.set(c.id, cv);
        parent.add(cv.root);
      }
      updateCrateVisual(cv, c, time, dt, leadTime);
    }

    for (const [id, cv] of this.crateVisuals.entries()) {
      if (!activeIds.has(id)) {
        parent.remove(cv.root);
        disposeCrateVisual(cv);
        this.crateVisuals.delete(id);
      }
    }
  }

  public clearCrates(parent?: THREE.Object3D): void {
    for (const cv of this.crateVisuals.values()) {
      parent?.remove(cv.root);
      disposeCrateVisual(cv);
    }
    this.crateVisuals.clear();
  }

  public syncProjectiles(
    parent: THREE.Object3D,
    projectiles: ProjectileSnapshot[] | undefined,
    time: number,
    dt = 1 / 60,
    leadTime = 0,
    attachedTargets?: Map<string, { x: number; y: number; z: number }>
  ): void {
    const activeIds = this.scratchActiveProjectileIds;
    activeIds.clear();
    const list = projectiles ?? [];
    for (const p of list) {
      activeIds.add(p.id);
      let pv = this.projectileVisuals.get(p.id);
      if (!pv || pv.kind !== p.kind) {
        if (pv) {
          parent.remove(pv.root);
          disposeProjectileVisual(pv);
        }
        pv = createProjectileVisual(p);
        this.projectileVisuals.set(p.id, pv);
        parent.add(pv.root);
      }
      const attached =
        p.attachedToId && attachedTargets ? attachedTargets.get(p.attachedToId) : undefined;
      updateProjectileVisual(pv, p, time, dt, leadTime, attached);
    }

    for (const [id, pv] of this.projectileVisuals.entries()) {
      if (!activeIds.has(id)) {
        parent.remove(pv.root);
        disposeProjectileVisual(pv);
        this.projectileVisuals.delete(id);
      }
    }
  }

  public clearProjectiles(parent?: THREE.Object3D): void {
    for (const pv of this.projectileVisuals.values()) {
      parent?.remove(pv.root);
      disposeProjectileVisual(pv);
    }
    this.projectileVisuals.clear();
  }

  public createWeaponVisual(snapshot: WeaponSnapshot): WeaponVisual {
    const root = new THREE.Group();
    const bodyGroup = new THREE.Group();
    root.add(bodyGroup);

    const {
      group,
      fuseSpark,
      bombBodyMat,
      candyGlowMat,
      bombDangerAura,
      bombDangerRing,
      candyOrbiters,
    } = createWeaponModel(snapshot.type);
    group.position.set(0, 0.12, snapshot.type === 'candy' ? 0 : -0.2);
    bodyGroup.add(group);

    const parachuteGroup = this.buildParachute();
    parachuteGroup.visible = snapshot.dropping;
    bodyGroup.add(parachuteGroup);

    const ringGeo = WeaponMeshFactory.getSharedDropTargetRingGeo();
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xffd13b,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const targetRing = new THREE.Mesh(ringGeo, ringMat);
    targetRing.visible = snapshot.dropping;
    root.add(targetRing);

    const visual: WeaponVisual = {
      id: snapshot.id,
      type: snapshot.type,
      root,
      bodyGroup,
      parachuteGroup,
      targetRing,
      fuseSpark,
      bombBodyMat,
      candyGlowMat,
      bombDangerAura,
      bombDangerRing,
      candyOrbiters,
      turbineFanL: snapshot.type === 'leaf_blower' ? bodyGroup.getObjectByName('turbineFanL') ?? null : null,
      turbineFanR: snapshot.type === 'leaf_blower' ? bodyGroup.getObjectByName('turbineFanR') ?? null : null,
      renderPos: new THREE.Vector3(snapshot.x, snapshot.y, snapshot.z),
    };
    this.updateWeaponVisual(visual, snapshot, 0, 1 / 60, 0);
    return visual;
  }

  public updateWeaponVisual(
    visual: WeaponVisual,
    snapshot: WeaponSnapshot,
    time: number,
    dt = 1 / 60,
    leadTime = 0
  ): void {
    const isHeld = snapshot.holderId !== null;
    visual.root.visible = !isHeld;
    if (isHeld) {
      visual.renderPos.set(snapshot.x, snapshot.y, snapshot.z);
      return;
    }

    const targetX = snapshot.x + snapshot.vx * leadTime;
    const targetY = snapshot.y + snapshot.vy * leadTime;
    const targetZ = snapshot.z + snapshot.vz * leadTime;
    const dx = targetX - visual.renderPos.x;
    const dy = targetY - visual.renderPos.y;
    const dz = targetZ - visual.renderPos.z;
    const distSq = dx * dx + dy * dy + dz * dz;

    if (distSq > 25) {
      visual.renderPos.set(targetX, targetY, targetZ);
    } else {
      const alpha = 1 - Math.exp(-20 * dt);
      visual.renderPos.x += dx * alpha;
      visual.renderPos.y += dy * alpha;
      visual.renderPos.z += dz * alpha;
    }

    visual.bodyGroup.position.copy(visual.renderPos);
    visual.bodyGroup.rotation.set(
      snapshot.dropping ? Math.sin(time * 3.2) * 0.12 : 0,
      snapshot.rotY + (snapshot.type === 'candy' ? time * 2.2 : 0),
      snapshot.dropping ? Math.cos(time * 2.6) * 0.12 : 0
    );

    visual.parachuteGroup.visible = snapshot.dropping;
    visual.targetRing.visible = snapshot.dropping;
    if (snapshot.dropping) {
      visual.targetRing.position.set(
        visual.renderPos.x,
        snapshot.dropTargetY + 0.04,
        visual.renderPos.z
      );
      const pulse = 0.88 + Math.sin(time * 7) * 0.14;
      visual.targetRing.scale.setScalar(pulse);
    }

    if (snapshot.type === 'bomb' && visual.bombBodyMat) {
      const lit = snapshot.fuseTimer > 0 && snapshot.maxFuse > 0;
      if (lit) {
        const urgency = 1 - Math.min(1, snapshot.fuseTimer / snapshot.maxFuse);
        const flashFreq = 6 + urgency * 24;
        const flash = 0.5 + 0.5 * Math.sin(time * flashFreq);
        visual.bombBodyMat.emissive.setHex(0xff2a2a);
        visual.bombBodyMat.emissiveIntensity = flash * (0.65 + urgency * 1.25);

        if (visual.fuseSpark) {
          visual.fuseSpark.visible = true;
          const flicker = 0.82 + flash * (0.6 + urgency * 0.65) + Math.sin(time * 37) * 0.18;
          visual.fuseSpark.scale.setScalar(flicker);
          visual.fuseSpark.rotation.y = time * (11 + urgency * 14);
          visual.fuseSpark.rotation.z = time * 9.5;
        }
        if (visual.bombDangerAura) {
          visual.bombDangerAura.visible = true;
          const auraMat = visual.bombDangerAura.material as THREE.MeshBasicMaterial;
          auraMat.opacity = (0.12 + urgency * 0.28) * (0.45 + 0.55 * flash);
          visual.bombDangerAura.scale.setScalar(0.92 + flash * (0.18 + urgency * 0.35));
        }
        if (visual.bombDangerRing) {
          visual.bombDangerRing.visible = true;
          const ringMat = visual.bombDangerRing.material as THREE.MeshBasicMaterial;
          ringMat.opacity = (0.3 + urgency * 0.55) * (0.4 + 0.6 * flash);
          visual.bombDangerRing.scale.setScalar(0.9 + flash * (0.25 + urgency * 0.45));
        }
      } else {
        visual.bombBodyMat.emissiveIntensity = 0;
        if (visual.fuseSpark) {
          visual.fuseSpark.visible = true;
          visual.fuseSpark.scale.setScalar(0.75 + Math.sin(time * 8) * 0.15);
          visual.fuseSpark.rotation.y = time * 5.5;
        }
        if (visual.bombDangerAura) {
          visual.bombDangerAura.visible = false;
        }
        if (visual.bombDangerRing) {
          visual.bombDangerRing.visible = false;
        }
      }
    } else if (snapshot.type === 'sticky_bomb' && visual.fuseSpark) {
      const blink = 0.5 + 0.5 * Math.sin(time * 7.5);
      (visual.fuseSpark.material as THREE.MeshStandardMaterial).emissiveIntensity =
        0.35 + blink * 0.65;
    }

    if (snapshot.type === 'leaf_blower') {
      if (visual.turbineFanL) visual.turbineFanL.rotation.x = time * 14;
      if (visual.turbineFanR) visual.turbineFanR.rotation.x = -time * 14;
    }

    if (snapshot.type === 'candy') {
      if (visual.candyGlowMat) {
        visual.candyGlowMat.emissiveIntensity = 0.42 + Math.sin(time * 5.2) * 0.24;
      }
      if (visual.candyOrbiters) {
        visual.candyOrbiters.rotation.y = -time * 3.1;
        visual.candyOrbiters.position.y = 0.2 + Math.sin(time * 4.2) * 0.04;
        const stars = visual.candyOrbiters.children;
        for (let i = 0; i < stars.length; i++) {
          const twinkle = 0.8 + 0.32 * Math.sin(time * 6.5 + i * 1.57);
          stars[i].scale.setScalar(twinkle);
          stars[i].rotation.z = time * 2.5 + i;
        }
      }
    }
  }

  public disposeWeaponVisual(visual: WeaponVisual): void {
    disposeHierarchy(visual.root);
  }

  private static sharedParachuteProto: THREE.Group | null = null;
  private static sharedDropTargetRingGeo: THREE.RingGeometry | null = null;

  private static getSharedDropTargetRingGeo(): THREE.RingGeometry {
    if (!WeaponMeshFactory.sharedDropTargetRingGeo) {
      const geo = new THREE.RingGeometry(0.45, 0.64, 24);
      geo.rotateX(-Math.PI / 2);
      geo.userData.sharedWeaponCache = true;
      WeaponMeshFactory.sharedDropTargetRingGeo = geo;
    }
    return WeaponMeshFactory.sharedDropTargetRingGeo;
  }

  private buildParachute(): THREE.Group {
    if (!WeaponMeshFactory.sharedParachuteProto) {
      const group = new THREE.Group();
      group.position.set(0, 0.35, 0);

      const colors = [0xff595e, 0xffca3a, 0x1982c4, 0xffffff];
      const canopyRadius = 0.68;

      for (let i = 0; i < 4; i++) {
        const wedgeGeo = new THREE.SphereGeometry(
          canopyRadius,
          8,
          6,
          (i * Math.PI) / 2,
          Math.PI / 2,
          0,
          Math.PI * 0.48
        );
        const wedgeMat = new THREE.MeshStandardMaterial({
          color: colors[i],
          roughness: 0.7,
          side: THREE.DoubleSide,
        });
        const wedge = new THREE.Mesh(wedgeGeo, wedgeMat);
        wedge.position.y = 0.95;
        wedge.castShadow = true;
        group.add(wedge);
      }

      const cordMat = new THREE.MeshBasicMaterial({ color: 0xf4f4f6 });
      const cordGeo = new THREE.CylinderGeometry(0.01, 0.01, 0.98, 4);
      const angles = [0.4, Math.PI / 2 + 0.4, Math.PI + 0.4, (3 * Math.PI) / 2 + 0.4];
      for (const angle of angles) {
        const cord = new THREE.Mesh(cordGeo, cordMat);
        const rx = Math.cos(angle) * 0.32;
        const rz = Math.sin(angle) * 0.32;
        cord.position.set(rx, 0.5, rz);
        cord.lookAt(0, 0, 0);
        cord.rotateX(Math.PI / 2);
        group.add(cord);
      }

      markSharedWeaponProto(group);
      WeaponMeshFactory.sharedParachuteProto = group;
    }
    return WeaponMeshFactory.sharedParachuteProto.clone(true);
  }
}

const cachedProjectileProtos = new Map<
  ProjectileSnapshot['kind'],
  { bodyProto: THREE.Group; ringGeo: THREE.RingGeometry | null; ringHex: number }
>();

export function createProjectileVisual(p: ProjectileSnapshot): ProjectileVisual {
  let entry = cachedProjectileProtos.get(p.kind);
  if (!entry) {
    entry = buildProjectilePrototype(p.kind);
    markSharedWeaponProto(entry.bodyProto);
    if (entry.ringGeo) {
      entry.ringGeo.userData.sharedWeaponCache = true;
    }
    cachedProjectileProtos.set(p.kind, entry);
  }

  const root = new THREE.Group();
  const bodyGroup = entry.bodyProto.clone(true);
  root.add(bodyGroup);

  let dangerRing: THREE.Mesh | null = null;
  if (entry.ringGeo) {
    dangerRing = new THREE.Mesh(
      entry.ringGeo,
      new THREE.MeshBasicMaterial({
        color: entry.ringHex,
        transparent: true,
        opacity: p.kind === 'banana_trap' ? 0.55 : 0.38,
        side: THREE.DoubleSide,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      })
    );
    if (p.kind === 'banana_trap') {
      dangerRing.position.y = 0.03;
      dangerRing.visible = Boolean(p.armed);
    } else {
      dangerRing.visible = false;
    }
    root.add(dangerRing);
  }

  let ledMat: THREE.MeshStandardMaterial | null = null;
  const beaconMesh =
    (bodyGroup.getObjectByName('__protoStickyBeacon') as THREE.Mesh | undefined) ?? null;
  if (beaconMesh) {
    ledMat = cloneUniqueMaterial(beaconMesh.material as THREE.MeshStandardMaterial);
    beaconMesh.material = ledMat;
  }
  const fuseSpark =
    (bodyGroup.getObjectByName('__protoProjFuseSpark') as THREE.Mesh | undefined) ?? null;

  const visual: ProjectileVisual = {
    id: p.id,
    kind: p.kind,
    root,
    bodyGroup,
    dangerRing,
    ledMat,
    fuseSpark,
    emberTail: p.kind === 'cannonball' ? bodyGroup.getObjectByName('emberTail') ?? null : null,
    orbRingA: p.kind === 'boss_orb' ? bodyGroup.getObjectByName('orbRingA') ?? null : null,
    orbRingB: p.kind === 'boss_orb' ? bodyGroup.getObjectByName('orbRingB') ?? null : null,
    renderPos: new THREE.Vector3(p.x, p.y, p.z),
  };
  updateProjectileVisual(visual, p, 0, 1 / 60, 0);
  return visual;
}

function buildProjectilePrototype(kind: ProjectileSnapshot['kind']): {
  bodyProto: THREE.Group;
  ringGeo: THREE.RingGeometry | null;
  ringHex: number;
} {
  const tex = getWeaponTextureCache();
  const bodyGroup = new THREE.Group();
  let ringGeoOut: THREE.RingGeometry | null = null;
  let ringHex = 0xffd13b;
  let ledMat: THREE.MeshStandardMaterial | null = null;
  let fuseSpark: THREE.Mesh | null = null;

  switch (kind) {
    case 'freeze_bolt': {
      const iceMat = makePbrMaterial('glacialIceCrystal', {
        color: 0x72efdd,
        emissive: 0x00b4d8,
        emissiveIntensity: 0.92,
        roughness: 0.1,
        clearcoat: 1.0,
        transparent: true,
        opacity: 0.88,
      });
      const coreMat = new THREE.MeshBasicMaterial({ color: 0xeaffff });
      const glowMat = new THREE.MeshBasicMaterial({
        color: 0x38e8ff,
        transparent: true,
        opacity: 0.36,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });

      const spear = new THREE.Mesh(new THREE.OctahedronGeometry(0.18, 0), iceMat);
      spear.scale.set(0.62, 0.62, 2.35);
      bodyGroup.add(spear);

      const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.09, 0), coreMat);
      core.scale.set(0.55, 0.55, 2.45);
      bodyGroup.add(core);

      const starGeo = createStarShapeGeometry(0.22, 0.065, 4, 0);
      const fins = new THREE.Mesh(starGeo, iceMat);
      fins.position.z = -0.14;
      bodyGroup.add(fins);

      const halo = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8), glowMat);
      halo.scale.set(1, 1, 1.8);
      bodyGroup.add(halo);
      break;
    }

    case 'plunger_dart': {
      const woodMat = makePbrMaterial('agedOakPlanks', {
        color: 0xd99b66,
        roughness: 0.45,
        repeatX: 1,
        repeatY: 2,
      });
      const rubberMat = new THREE.MeshPhysicalMaterial({
        color: 0xe6294b,
        roughness: 0.3,
        clearcoat: 0.7,
      });
      const brassMat = makePbrMaterial('brushedGoldMetal', {
        color: 0xe6b64c,
        roughness: 0.26,
        metalness: 0.85,
      });

      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.46, 10), woodMat);
      shaft.rotation.x = Math.PI / 2;
      shaft.position.z = -0.06;
      shaft.castShadow = true;
      bodyGroup.add(shaft);

      const tailRing = new THREE.Mesh(new THREE.TorusGeometry(0.036, 0.01, 6, 12), brassMat);
      tailRing.position.z = -0.28;
      bodyGroup.add(tailRing);

      const cupProfile = [
        new THREE.Vector2(0.001, -0.02),
        new THREE.Vector2(0.044, -0.02),
        new THREE.Vector2(0.072, 0.042),
        new THREE.Vector2(0.142, 0.12),
        new THREE.Vector2(0.152, 0.142),
        new THREE.Vector2(0.13, 0.145),
        new THREE.Vector2(0.068, 0.062),
        new THREE.Vector2(0.001, 0.045),
      ];
      const cup = new THREE.Mesh(new THREE.LatheGeometry(cupProfile, 22), rubberMat);
      cup.rotation.x = Math.PI / 2;
      cup.position.z = 0.16;
      cup.castShadow = true;
      bodyGroup.add(cup);

      for (const [rz, rr] of [
        [0.19, 0.07],
        [0.24, 0.108],
      ]) {
        const rib = new THREE.Mesh(new THREE.TorusGeometry(rr, 0.011, 8, 20), rubberMat);
        rib.position.z = rz;
        bodyGroup.add(rib);
      }
      break;
    }

    case 'banana_trap': {
      const yellowMat = new THREE.MeshPhysicalMaterial({
        color: 0xffe135,
        roughness: 0.28,
        clearcoat: 0.55,
      });
      const innerMat = new THREE.MeshStandardMaterial({
        color: 0xfff6c7,
        roughness: 0.72,
      });
      const stemMat = new THREE.MeshStandardMaterial({
        color: 0x4a2e16,
        roughness: 0.82,
      });

      // Splayed 3-petal yellow banana peel resting on floor
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2;
        const petalGroup = new THREE.Group();
        petalGroup.rotation.y = a;

        const petalCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(0, 0.17, 0.02),
          new THREE.Vector3(0, 0.12, 0.15),
          new THREE.Vector3(0, 0.03, 0.3),
          new THREE.Vector3(0, 0.055, 0.42),
        ]);
        const petal = new THREE.Mesh(
          new THREE.TubeGeometry(petalCurve, 10, 0.052, 8, false),
          yellowMat
        );
        petal.scale.set(1.25, 0.55, 1);
        petal.castShadow = true;
        petalGroup.add(petal);

        const tip = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), stemMat);
        tip.position.set(0, 0.04, 0.42);
        petalGroup.add(tip);

        bodyGroup.add(petalGroup);
      }

      const center = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), innerMat);
      center.position.y = 0.14;
      bodyGroup.add(center);

      const topStem = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.042, 0.09, 8), stemMat);
      topStem.position.y = 0.21;
      topStem.castShadow = true;
      bodyGroup.add(topStem);

      const ringGeo = new THREE.RingGeometry(0.55, 0.72, 24);
      ringGeo.rotateX(-Math.PI / 2);
      ringGeoOut = ringGeo;
      ringHex = 0xffd13b;
      break;
    }

    case 'tomato': {
      const tomatoMat = new THREE.MeshPhysicalMaterial({
        color: 0xef233c,
        roughness: 0.22,
        clearcoat: 0.78,
        clearcoatRoughness: 0.14,
      });
      const leafMat = new THREE.MeshStandardMaterial({
        color: 0x38b000,
        roughness: 0.65,
      });

      const fruit = new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 12), tomatoMat);
      fruit.scale.set(1.06, 0.84, 1.06);
      fruit.castShadow = true;
      bodyGroup.add(fruit);

      const calyxGeo = createStarShapeGeometry(0.11, 0.038, 5, 0.012);
      const calyx = new THREE.Mesh(calyxGeo, leafMat);
      calyx.rotation.x = Math.PI / 2;
      calyx.position.y = 0.18;
      bodyGroup.add(calyx);

      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.022, 0.06, 6), leafMat);
      stem.position.y = 0.21;
      bodyGroup.add(stem);
      break;
    }

    case 'cannonball': {
      const ironMat = makePbrMaterial('rivetedNavalSteel', {
        color: 0x242a36,
        roughness: 0.32,
        metalness: 0.82,
        clearcoat: 0.34,
      });
      const seamMat = makePbrMaterial('brushedGoldMetal', {
        color: 0xd9a441,
        roughness: 0.3,
        metalness: 0.84,
      });
      const emberCoreMat = new THREE.MeshBasicMaterial({ color: 0xfff3b0 });
      const emberTailMat = new THREE.MeshBasicMaterial({
        color: 0xff6a00,
        transparent: true,
        opacity: 0.88,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });

      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.35, 20, 16), ironMat);
      ball.castShadow = true;
      bodyGroup.add(ball);

      const band = new THREE.Mesh(new THREE.TorusGeometry(0.352, 0.018, 6, 22), seamMat);
      bodyGroup.add(band);

      // Glowing hot fuse ember tail trailing along -Z
      const tailGroup = new THREE.Group();
      tailGroup.name = 'emberTail';
      tailGroup.position.set(0, 0, -0.34);

      const emberSphere = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), emberCoreMat);
      tailGroup.add(emberSphere);

      const flameCone = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.56, 10), emberTailMat);
      flameCone.rotation.x = -Math.PI / 2;
      flameCone.position.z = -0.26;
      tailGroup.add(flameCone);

      const innerCone = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.34, 8), emberCoreMat);
      innerCone.rotation.x = -Math.PI / 2;
      innerCone.position.z = -0.15;
      tailGroup.add(innerCone);

      bodyGroup.add(tailGroup);
      break;
    }

    case 'sticky_bomb': {
      const rubberMat = makePbrMaterial('brushedSciFiCarbon', {
        color: 0x1e232e,
        roughness: 0.68,
        metalness: 0.14,
      });
      const suctionMat = makePbrMaterial('brushedSciFiCarbon', {
        color: 0x353c4a,
        roughness: 0.72,
        metalness: 0.08,
      });
      const hazardMat = new THREE.MeshStandardMaterial({
        map: tex.taserHazardMap,
        roughness: 0.42,
        metalness: 0.16,
      });
      const rimMetalMat = makePbrMaterial('rivetedNavalSteel', {
        color: 0xb8c2cf,
        roughness: 0.28,
        metalness: 0.85,
      });
      ledMat = new THREE.MeshStandardMaterial({
        color: 0xff2233,
        emissive: 0xff1e34,
        emissiveIntensity: 1.0,
        roughness: 0.18,
      });

      const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.25, 0.09, 18), suctionMat);
      pad.position.set(0, -0.13, 0);
      pad.castShadow = true;
      bodyGroup.add(pad);

      const casing = new THREE.Mesh(new THREE.SphereGeometry(0.24, 20, 16), rubberMat);
      casing.scale.set(1, 0.84, 1);
      casing.position.set(0, 0.02, 0);
      casing.castShadow = true;
      bodyGroup.add(casing);

      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.244, 0.244, 0.08, 22, 1, true), hazardMat);
      band.position.set(0, 0.02, 0);
      bodyGroup.add(band);

      const bezel = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.094, 0.045, 16), rimMetalMat);
      bezel.position.set(0, 0.2, 0);
      bodyGroup.add(bezel);

      const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.068, 14, 12), ledMat);
      beacon.name = '__protoStickyBeacon';
      beacon.position.set(0, 0.23, 0);
      bodyGroup.add(beacon);

      const ringGeo = new THREE.RingGeometry(0.95, 1.15, 24);
      ringGeo.rotateX(-Math.PI / 2);
      ringGeoOut = ringGeo;
      ringHex = 0xff3b47;
      break;
    }

    case 'slippery_fish': {
      const fishBodyMat = makePbrMaterial('glacialIceCrystal', {
        color: 0x38bdf8,
        roughness: 0.16,
        metalness: 0.42,
        clearcoat: 1.0,
        clearcoatRoughness: 0.1,
        iridescence: 0.65,
      });
      const bellyMat = new THREE.MeshPhysicalMaterial({
        color: 0xe0f2fe,
        roughness: 0.18,
        metalness: 0.35,
        clearcoat: 0.9,
      });
      const finMat = new THREE.MeshStandardMaterial({
        color: 0x0ea5e9,
        roughness: 0.28,
        metalness: 0.2,
        side: THREE.DoubleSide,
      });
      const eyeWhiteMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
      const pupilMat = new THREE.MeshBasicMaterial({ color: 0x0f172a });

      // Plump tapered fish body oriented nose toward +Z
      const bodyProfile = [
        new THREE.Vector2(0.001, -0.34),
        new THREE.Vector2(0.055, -0.28),
        new THREE.Vector2(0.11, -0.14),
        new THREE.Vector2(0.145, 0.04),
        new THREE.Vector2(0.128, 0.2),
        new THREE.Vector2(0.068, 0.31),
        new THREE.Vector2(0.001, 0.35),
      ];
      const fishGeo = new THREE.LatheGeometry(bodyProfile, 16);
      fishGeo.rotateX(Math.PI / 2);
      const fishMesh = new THREE.Mesh(fishGeo, fishBodyMat);
      fishMesh.scale.set(0.72, 1.08, 1);
      fishMesh.castShadow = true;
      bodyGroup.add(fishMesh);

      const belly = new THREE.Mesh(new THREE.SphereGeometry(0.115, 12, 10), bellyMat);
      belly.scale.set(0.68, 0.65, 1.85);
      belly.position.set(0, -0.05, 0.04);
      bodyGroup.add(belly);

      // Tail fin at -Z
      const tailShape = new THREE.Shape();
      tailShape.moveTo(0, 0);
      tailShape.lineTo(-0.18, 0.14);
      tailShape.lineTo(-0.08, 0);
      tailShape.lineTo(-0.18, -0.14);
      tailShape.closePath();
      const tailFin = new THREE.Mesh(
        new THREE.ExtrudeGeometry(tailShape, { depth: 0.018, bevelEnabled: false }),
        finMat
      );
      tailFin.rotation.y = Math.PI / 2;
      tailFin.position.set(-0.009, 0, -0.31);
      bodyGroup.add(tailFin);

      // Dorsal fin & side pectoral fins
      const dorsal = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.16, 4), finMat);
      dorsal.rotation.x = -0.5;
      dorsal.position.set(0, 0.16, -0.02);
      bodyGroup.add(dorsal);

      for (const side of [-1, 1]) {
        const pec = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.016, 0.08), finMat);
        pec.position.set(side * 0.11, -0.03, 0.06);
        pec.rotation.z = side * -0.45;
        pec.rotation.y = side * 0.4;
        bodyGroup.add(pec);

        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.036, 10, 8), eyeWhiteMat);
        eye.position.set(side * 0.066, 0.045, 0.22);
        bodyGroup.add(eye);

        const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.02, 8, 8), pupilMat);
        pupil.position.set(side * 0.082, 0.046, 0.238);
        bodyGroup.add(pupil);
      }
      break;
    }

    case 'mini_bomb': {
      const ironMat = makePbrMaterial('rivetedNavalSteel', {
        color: 0x202632,
        roughness: 0.28,
        metalness: 0.82,
        clearcoat: 0.32,
      });
      const brassMat = makePbrMaterial('brushedGoldMetal', {
        color: 0xd4a448,
        roughness: 0.26,
        metalness: 0.84,
      });
      const fuseMat = new THREE.MeshStandardMaterial({
        map: tex.ropeMap,
        bumpMap: tex.ropeBumpMap,
        bumpScale: 0.012,
        roughness: 0.84,
      });
      const sparkMat = new THREE.MeshStandardMaterial({
        color: 0xffe478,
        emissive: 0xffa62b,
        emissiveIntensity: 1.12,
        roughness: 0.2,
      });

      const sphere = new THREE.Mesh(new THREE.SphereGeometry(0.22, 18, 14), ironMat);
      sphere.castShadow = true;
      bodyGroup.add(sphere);

      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.082, 0.055, 14), brassMat);
      collar.position.set(0, 0.21, 0);
      bodyGroup.add(collar);

      const fuseCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0.235, 0),
        new THREE.Vector3(0.035, 0.295, 0.02),
        new THREE.Vector3(0.075, 0.34, 0.045),
      ]);
      const fuse = new THREE.Mesh(new THREE.TubeGeometry(fuseCurve, 8, 0.018, 8, false), fuseMat);
      bodyGroup.add(fuse);

      fuseSpark = new THREE.Mesh(createStarShapeGeometry(0.075, 0.028, 5, 0.012), sparkMat);
      fuseSpark.position.set(0.08, 0.35, 0.05);
      bodyGroup.add(fuseSpark);
      break;
    }

    case 'boss_orb': {
      const orbCoreMat = new THREE.MeshStandardMaterial({
        color: 0xf472b6,
        emissive: 0xa855f7,
        emissiveIntensity: 1.08,
        roughness: 0.14,
      });
      const outerAuraMat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.42,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const orbRingMat = makePbrMaterial('brushedSciFiCarbon', {
        color: 0x7df9ff,
        emissive: 0x22d3ee,
        emissiveIntensity: 0.95,
        roughness: 0.2,
      });

      const core = new THREE.Mesh(new THREE.SphereGeometry(0.38, 18, 14), orbCoreMat);
      core.castShadow = true;
      bodyGroup.add(core);

      const halo = new THREE.Mesh(new THREE.SphereGeometry(0.52, 16, 12), outerAuraMat);
      bodyGroup.add(halo);

      const ringA = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.04, 8, 24), orbRingMat);
      ringA.name = 'orbRingA';
      bodyGroup.add(ringA);

      const ringB = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.036, 8, 24), orbRingMat);
      ringB.name = 'orbRingB';
      ringB.rotation.x = Math.PI / 2;
      bodyGroup.add(ringB);
      break;
    }

    case 'egg_bomb': {
      const shellMat = new THREE.MeshPhysicalMaterial({
        color: 0xfff8dc,
        roughness: 0.22,
        metalness: 0.04,
        clearcoat: 0.85,
      });
      const goldBandMat = makePbrMaterial('brushedGoldMetal', {
        color: 0xffc300,
        roughness: 0.22,
        metalness: 0.78,
      });
      const sparkMat = new THREE.MeshStandardMaterial({
        color: 0xffea70,
        emissive: 0xff8c00,
        emissiveIntensity: 1.05,
        roughness: 0.2,
      });

      const eggMesh = new THREE.Mesh(new THREE.SphereGeometry(0.24, 18, 14), shellMat);
      eggMesh.scale.set(1, 1.32, 1);
      eggMesh.castShadow = true;
      bodyGroup.add(eggMesh);

      const belt = new THREE.Mesh(new THREE.TorusGeometry(0.242, 0.026, 8, 20), goldBandMat);
      belt.rotation.x = Math.PI / 2 + 0.25;
      belt.position.y = 0.02;
      bodyGroup.add(belt);

      fuseSpark = new THREE.Mesh(createStarShapeGeometry(0.085, 0.032, 5, 0.012), sparkMat);
      fuseSpark.position.set(0, 0.34, 0);
      bodyGroup.add(fuseSpark);
      break;
    }
  }

  if (fuseSpark) {
    fuseSpark.name = '__protoProjFuseSpark';
  }
  void ledMat;
  return {
    bodyProto: bodyGroup,
    ringGeo: ringGeoOut,
    ringHex,
  };
}

export function updateProjectileVisual(
  v: ProjectileVisual,
  p: ProjectileSnapshot,
  time: number,
  dt = 1 / 60,
  leadTime = 0,
  attachedTarget?: { x: number; y: number; z: number }
): void {
  const targetX = attachedTarget ? attachedTarget.x : p.x + p.vx * leadTime;
  const targetY = attachedTarget ? attachedTarget.y + 0.72 : p.y + p.vy * leadTime;
  const targetZ = attachedTarget ? attachedTarget.z : p.z + p.vz * leadTime;
  const dx = targetX - v.renderPos.x;
  const dy = targetY - v.renderPos.y;
  const dz = targetZ - v.renderPos.z;
  const distSq = dx * dx + dy * dy + dz * dz;

  if (distSq > 25 || attachedTarget) {
    v.renderPos.set(targetX, targetY, targetZ);
  } else {
    const alpha = 1 - Math.exp(-24 * dt);
    v.renderPos.x += dx * alpha;
    v.renderPos.y += dy * alpha;
    v.renderPos.z += dz * alpha;
  }

  v.bodyGroup.position.copy(v.renderPos);

  if (p.kind === 'freeze_bolt' || p.kind === 'plunger_dart' || p.kind === 'cannonball') {
    const speedSq = p.vx * p.vx + p.vy * p.vy + p.vz * p.vz;
    if (speedSq > 0.05) {
      v.bodyGroup.lookAt(
        v.renderPos.x + p.vx,
        v.renderPos.y + p.vy,
        v.renderPos.z + p.vz
      );
    } else {
      v.bodyGroup.rotation.set(0, p.rotY, 0);
    }
    if (p.kind === 'freeze_bolt') {
      v.bodyGroup.rotateZ(time * 14);
    } else if (p.kind === 'cannonball') {
      const tail = v.emberTail;
      if (tail) {
        const flicker = 0.85 + Math.sin(time * 28) * 0.18 + Math.cos(time * 41) * 0.1;
        tail.scale.set(flicker, flicker, 0.9 + Math.sin(time * 32) * 0.25);
        tail.rotation.z = time * 15;
      }
    }
  } else if (p.kind === 'banana_trap') {
    v.bodyGroup.rotation.set(0, p.rotY, 0);
    if (v.dangerRing) {
      v.dangerRing.visible = Boolean(p.armed);
      if (p.armed) {
        v.dangerRing.position.set(v.renderPos.x, v.renderPos.y + 0.03, v.renderPos.z);
        const pulse = 0.9 + Math.sin(time * 8.5) * 0.12;
        v.dangerRing.scale.setScalar(pulse);
        (v.dangerRing.material as THREE.MeshBasicMaterial).opacity =
          0.42 + Math.sin(time * 8.5) * 0.2;
      }
    }
  } else if (p.kind === 'tomato') {
    v.bodyGroup.rotation.set(time * 12, p.rotY + time * 9, time * 10);
  } else if (p.kind === 'sticky_bomb') {
    const attached = Boolean(p.attachedToId || attachedTarget);
    if (attached) {
      v.bodyGroup.rotation.set(Math.sin(time * 7) * 0.12, p.rotY, Math.cos(time * 6) * 0.12);
    } else {
      v.bodyGroup.rotation.set(0, p.rotY, 0);
    }
    const urgency =
      p.fuseTimer !== undefined ? Math.max(0, Math.min(1, 1 - p.fuseTimer / 2.2)) : attached ? 0.75 : 0.25;
    const blinkSpeed = 6 + urgency * 20;
    const blink = 0.5 + 0.5 * Math.sin(time * blinkSpeed);
    if (v.ledMat) {
      v.ledMat.emissiveIntensity = 0.3 + blink * (0.6 + urgency * 0.35);
    }
    if (v.dangerRing) {
      const showRing = Boolean(p.armed || p.attachedToId);
      v.dangerRing.visible = showRing;
      if (showRing) {
        const ringY = attachedTarget ? attachedTarget.y + 0.04 : Math.max(0.04, v.renderPos.y - 0.12);
        v.dangerRing.position.set(v.renderPos.x, ringY, v.renderPos.z);
        v.dangerRing.scale.setScalar(0.88 + blink * 0.24);
        (v.dangerRing.material as THREE.MeshBasicMaterial).opacity = 0.22 + blink * 0.35;
      }
    }
  } else if (p.kind === 'slippery_fish') {
    v.bodyGroup.rotation.set(
      Math.sin(time * 14) * 0.35,
      p.rotY + time * 11,
      Math.cos(time * 16) * 0.55
    );
  } else if (p.kind === 'mini_bomb' || p.kind === 'egg_bomb') {
    v.bodyGroup.rotation.set(time * 7, p.rotY + time * 5, time * 8);
    if (v.fuseSpark) {
      const s = 0.75 + Math.sin(time * 34) * 0.3;
      v.fuseSpark.scale.setScalar(s);
      v.fuseSpark.rotation.z = time * 16;
    }
  } else if (p.kind === 'boss_orb') {
    const pulse = 0.94 + Math.sin(time * 12) * 0.1;
    v.bodyGroup.scale.setScalar(pulse);
    v.bodyGroup.rotation.set(time * 3.5, time * 4.8, time * 2.5);
    if (v.orbRingA) v.orbRingA.rotation.x = time * 9.5;
    if (v.orbRingB) v.orbRingB.rotation.y = -time * 11.2;
  }
}

export function disposeProjectileVisual(v: ProjectileVisual): void {
  disposeHierarchy(v.root);
}

export function createSoccerBallVisual(
  radius = 1.15,
  kind: 'soccer' | 'puck' = 'soccer'
): BallVisual {
  const tex = getWeaponTextureCache();
  const root = new THREE.Group();

  let ballMesh: THREE.Mesh;
  if (kind === 'puck') {
    const height = Math.max(0.42, radius * 0.52);
    const rubberSideMat = makePbrMaterial('brushedSciFiCarbon', {
      color: 0x181c24,
      roughness: 0.58,
      metalness: 0.16,
      repeatX: 3,
      repeatY: 1,
    });
    const puckPbr = getPbrTextures('brushedSciFiCarbon');
    const puckTopMat = new THREE.MeshPhysicalMaterial({
      map: tex.puckMap,
      normalMap: puckPbr.normalMap,
      normalScale: new THREE.Vector2(0.35, 0.35),
      roughness: 0.26,
      metalness: 0.14,
      clearcoat: 0.55,
    });
    ballMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(radius, radius * 0.98, height, 32),
      [rubberSideMat, puckTopMat, puckTopMat]
    );
    ballMesh.castShadow = true;
    ballMesh.receiveShadow = true;
    ballMesh.position.set(0, height * 0.5, 0);

    // Metallic bevel rim rings + ice-blue arena side stripe
    const rimMat = makePbrMaterial('brushedGoldMetal', {
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 0.38,
      roughness: 0.26,
      metalness: 0.56,
    });
    const topRim = new THREE.Mesh(
      new THREE.TorusGeometry(radius * 0.99, Math.max(0.035, radius * 0.04), 8, 32),
      rimMat
    );
    topRim.rotation.x = Math.PI / 2;
    topRim.position.y = height * 0.48;
    ballMesh.add(topRim);

    const sideBand = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 1.008, radius * 1.008, height * 0.24, 32, 1, true),
      rimMat
    );
    ballMesh.add(sideBand);
    root.add(ballMesh);
  } else {
    const leatherPbr = getPbrTextures('stitchedLeather', 2, 2);
    const ballMat = new THREE.MeshPhysicalMaterial({
      map: tex.soccerBallMap,
      normalMap: leatherPbr.normalMap,
      normalScale: new THREE.Vector2(0.55, 0.55),
      bumpMap: tex.soccerBallBumpMap,
      bumpScale: 0.014,
      color: 0xffffff,
      roughness: 0.36,
      metalness: 0.04,
      clearcoat: 0.48,
      clearcoatRoughness: 0.22,
    });
    ballMesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 32, 24), ballMat);
    ballMesh.castShadow = true;
    ballMesh.receiveShadow = true;
    ballMesh.position.set(0, radius, 0);
    root.add(ballMesh);
  }

  const shadowGeo = new THREE.PlaneGeometry(radius * 2.2, radius * 2.2);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: tex.softShadowMap,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
  shadowMesh.position.set(0, 0.025, 0);
  root.add(shadowMesh);

  return {
    kind,
    radius,
    root,
    ballMesh,
    shadowMesh,
    renderPos: new THREE.Vector3(0, kind === 'puck' ? Math.max(0.21, radius * 0.26) : radius, 0),
    groundY: 0,
  };
}

export function updateSoccerBallVisual(
  v: BallVisual,
  ball: BallSnapshot,
  dt = 1 / 60,
  leadTime = 0
): void {
  const targetX = ball.x + ball.vx * leadTime;
  const targetY = ball.y + ball.vy * leadTime;
  const targetZ = ball.z + ball.vz * leadTime;
  const dx = targetX - v.renderPos.x;
  const dy = targetY - v.renderPos.y;
  const dz = targetZ - v.renderPos.z;
  const distSq = dx * dx + dy * dy + dz * dz;

  if (!v.hasInitPos || distSq > 25) {
    v.hasInitPos = true;
    v.renderPos.set(targetX, targetY, targetZ);
  } else {
    const alpha = 1 - Math.exp(-24 * dt);
    v.renderPos.x += dx * alpha;
    v.renderPos.y += dy * alpha;
    v.renderPos.z += dz * alpha;
  }

  v.ballMesh.position.copy(v.renderPos);
  if (v.kind === 'puck') {
    const speed = Math.hypot(ball.vx, ball.vz);
    v.ballMesh.rotation.y += (ball.spinX * 2.4 + speed * 0.35) * dt;
    v.ballMesh.rotation.x = THREE.MathUtils.clamp(ball.vz * 0.008, -0.1, 0.1);
    v.ballMesh.rotation.z = THREE.MathUtils.clamp(-ball.vx * 0.008, -0.1, 0.1);
  } else {
    const rollRadius = Math.max(0.4, ball.radius);
    v.ballMesh.rotation.x += (ball.vz / rollRadius) * dt;
    v.ballMesh.rotation.z -= (ball.vx / rollRadius) * dt;
  }

  const baseHeight = v.kind === 'puck' ? Math.max(0.2, ball.radius * 0.26) : ball.radius;
  const bottomY = v.renderPos.y - baseHeight;
  const settled = Math.abs(ball.vy) < 0.28;
  const surf = resolveSurfaceShadowState(
    v.root,
    v.renderPos.x,
    bottomY,
    v.renderPos.z,
    ball.vy,
    settled,
    v
  );
  v.shadowMesh.visible = !surf.overVoid;
  if (!surf.overVoid) {
    const heightAboveGround = Math.max(0, bottomY - surf.surfaceY);
    const shadowScale = Math.max(0.45, 1 - heightAboveGround * 0.14);
    v.shadowMesh.position.set(v.renderPos.x, surf.surfaceY + 0.024, v.renderPos.z);
    v.shadowMesh.scale.setScalar(shadowScale);
    (v.shadowMesh.material as THREE.MeshBasicMaterial).opacity = Math.max(
      0.18,
      0.72 - heightAboveGround * 0.12
    );
  }
}

const cachedCandyBodyProtos = new Map<string, THREE.Group>();
let sharedCandyShadowGeo: THREE.PlaneGeometry | null = null;
let sharedCakeAuraRingGeo: THREE.RingGeometry | null = null;

export function createCandyVisual(candy: CandySnapshot): CandyVisual {
  const tex = getWeaponTextureCache();
  const root = new THREE.Group();

  let idHash = 0;
  for (let i = 0; i < candy.id.length; i++) {
    idHash = (idHash * 31 + candy.id.charCodeAt(i)) | 0;
  }
  const isLime = (Math.abs(idHash) % 2) === 1;
  const protoKey =
    candy.kind === 'golden_cake' ? 'golden_cake' : isLime ? 'gummy_lime' : 'gummy_ruby';

  let proto = cachedCandyBodyProtos.get(protoKey);
  if (!proto) {
    proto = buildCandyBodyPrototype(candy.kind, isLime);
    markSharedWeaponProto(proto);
    cachedCandyBodyProtos.set(protoKey, proto);
  }

  const bodyGroup = proto.clone(true);
  root.add(bodyGroup);
  const topper = bodyGroup.getObjectByName('__protoCakeTopper') ?? null;

  let auraRing: THREE.Mesh | null = null;
  if (candy.kind === 'golden_cake') {
    if (!sharedCakeAuraRingGeo) {
      sharedCakeAuraRingGeo = new THREE.RingGeometry(0.76, 0.92, 28);
      sharedCakeAuraRingGeo.rotateX(-Math.PI / 2);
      sharedCakeAuraRingGeo.userData.sharedWeaponCache = true;
    }
    auraRing = new THREE.Mesh(
      sharedCakeAuraRingGeo,
      new THREE.MeshBasicMaterial({
        color: 0xffd15c,
        transparent: true,
        opacity: 0.42,
        side: THREE.DoubleSide,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      })
    );
    auraRing.position.y = 0.03;
    root.add(auraRing);
  }

  if (!sharedCandyShadowGeo) {
    sharedCandyShadowGeo = new THREE.PlaneGeometry(1.3, 1.3);
    sharedCandyShadowGeo.rotateX(-Math.PI / 2);
    sharedCandyShadowGeo.userData.sharedWeaponCache = true;
  }
  const shadowMesh = new THREE.Mesh(
    sharedCandyShadowGeo,
    new THREE.MeshBasicMaterial({
      map: tex.softShadowMap,
      transparent: true,
      opacity: 0.58,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  shadowMesh.position.y = candy.y + 0.024;
  root.add(shadowMesh);

  const visual: CandyVisual = {
    id: candy.id,
    kind: candy.kind,
    root,
    bodyGroup,
    auraRing,
    topper,
    shadowMesh,
    renderPos: new THREE.Vector3(candy.x, candy.y, candy.z),
    groundY: candy.carrierIds.length === 0 ? candy.y : 0,
  };
  updateCandyVisual(visual, candy, 0, 1 / 60, 0);
  return visual;
}

function buildCandyBodyPrototype(
  kind: CandySnapshot['kind'],
  isLime: boolean
): THREE.Group {
  const tex = getWeaponTextureCache();
  const bodyGroup = new THREE.Group();

  if (kind === 'golden_cake') {
    const frostingPbr = getPbrTextures('frostedCandyTile', 2, 1);
    const cakeMat = new THREE.MeshPhysicalMaterial({
      map: tex.cakeFrostingMap,
      normalMap: frostingPbr.normalMap,
      normalScale: new THREE.Vector2(0.42, 0.42),
      roughness: 0.38,
      metalness: 0.05,
      clearcoat: 0.38,
    });
    const goldGlazeMat = makePbrMaterial('brushedGoldMetal', {
      color: 0xffd45e,
      emissive: 0xd97706,
      emissiveIntensity: 0.4,
      roughness: 0.16,
      metalness: 0.62,
      clearcoat: 1.0,
    });
    const creamMat = new THREE.MeshPhysicalMaterial({
      color: 0xfffbeb,
      roughness: 0.48,
      metalness: 0.02,
      clearcoat: 0.25,
    });
    const starMat = makePbrMaterial('brushedGoldMetal', {
      color: 0xffe066,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.52,
      roughness: 0.2,
      metalness: 0.8,
    });
    const berryMat = new THREE.MeshPhysicalMaterial({
      color: 0xe11d48,
      roughness: 0.22,
      clearcoat: 0.85,
    });
    const berryLeafMat = new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.6 });
    const sprinkleColors = [0xff4d6d, 0x38bdf8, 0xfacc15, 0xa855f7];

    const platter = new THREE.Mesh(new THREE.CylinderGeometry(0.66, 0.6, 0.06, 24), goldGlazeMat);
    platter.position.y = 0.03;
    platter.castShadow = true;
    bodyGroup.add(platter);

    const tier1 = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.58, 0.36, 24), cakeMat);
    tier1.position.y = 0.24;
    tier1.castShadow = true;
    tier1.receiveShadow = true;
    bodyGroup.add(tier1);

    const tier2 = new THREE.Mesh(new THREE.CylinderGeometry(0.39, 0.41, 0.3, 22), cakeMat);
    tier2.position.y = 0.56;
    tier2.castShadow = true;
    bodyGroup.add(tier2);

    const topCap = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.05, 22), goldGlazeMat);
    topCap.position.y = 0.72;
    bodyGroup.add(topCap);

    // Whipped cream piping dots around lower and upper tiers
    const creamDotGeo = new THREE.SphereGeometry(0.065, 10, 8);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const dot1 = new THREE.Mesh(creamDotGeo, creamMat);
      dot1.position.set(Math.cos(a) * 0.54, 0.42, Math.sin(a) * 0.54);
      bodyGroup.add(dot1);
    }
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const dot2 = new THREE.Mesh(creamDotGeo, creamMat);
      dot2.scale.setScalar(0.8);
      dot2.position.set(Math.cos(a) * 0.36, 0.74, Math.sin(a) * 0.36);
      bodyGroup.add(dot2);
    }

    // Glazed strawberry berries & festive sugar sprinkles on cake crown
    const berryGeo = new THREE.SphereGeometry(0.052, 10, 8);
    const leafGeo = new THREE.ConeGeometry(0.036, 0.02, 5);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.25;
      const bx = Math.cos(a) * 0.26;
      const bz = Math.sin(a) * 0.26;
      const berry = new THREE.Mesh(berryGeo, berryMat);
      berry.scale.set(1, 1.15, 1);
      berry.position.set(bx, 0.77, bz);
      bodyGroup.add(berry);

      const leaf = new THREE.Mesh(leafGeo, berryLeafMat);
      leaf.position.set(bx, 0.825, bz);
      leaf.rotation.x = Math.PI;
      bodyGroup.add(leaf);
    }
    const sprinkleGeo = new THREE.CapsuleGeometry(0.014, 0.04, 4, 6);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + 0.1;
      const sMat = new THREE.MeshStandardMaterial({
        color: sprinkleColors[i % sprinkleColors.length],
        roughness: 0.35,
      });
      const spr = new THREE.Mesh(sprinkleGeo, sMat);
      spr.position.set(Math.cos(a) * 0.48, 0.44, Math.sin(a) * 0.48);
      spr.rotation.set(0.8, a, 0.5);
      bodyGroup.add(spr);
    }

    const starGroup = new THREE.Group();
    starGroup.name = '__protoCakeTopper';
    starGroup.position.set(0, 0.94, 0);
    const starMesh = new THREE.Mesh(createStarShapeGeometry(0.19, 0.085, 5, 0.045), starMat);
    starGroup.add(starMesh);
    bodyGroup.add(starGroup);
  } else {
    // Giant chewy translucent ruby / lime gummy treat
    const baseHex = isLime ? 0x65e83a : 0xff3b7f;
    const emissiveHex = isLime ? 0x22c55e : 0xe11d48;

    const gummyMat = new THREE.MeshPhysicalMaterial({
      color: baseHex,
      emissive: emissiveHex,
      emissiveIntensity: 0.24,
      roughness: 0.14,
      metalness: 0.02,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
      transparent: true,
      opacity: 0.9,
    });

    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 0.22, 8, 16), gummyMat);
    torso.position.y = 0.34;
    torso.castShadow = true;
    bodyGroup.add(torso);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 14), gummyMat);
    head.position.y = 0.64;
    head.castShadow = true;
    bodyGroup.add(head);

    const snout = new THREE.Mesh(new THREE.SphereGeometry(0.085, 12, 10), gummyMat);
    snout.scale.set(1.1, 0.85, 0.9);
    snout.position.set(0, 0.6, 0.18);
    bodyGroup.add(snout);

    for (const side of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.085, 12, 10), gummyMat);
      ear.position.set(side * 0.17, 0.82, 0);
      bodyGroup.add(ear);

      const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.072, 0.11, 6, 10), gummyMat);
      arm.position.set(side * 0.24, 0.41, 0.06);
      arm.rotation.z = side * 0.55;
      arm.rotation.x = 0.35;
      bodyGroup.add(arm);

      const foot = new THREE.Mesh(new THREE.SphereGeometry(0.095, 10, 8), gummyMat);
      foot.scale.set(1, 0.72, 1.35);
      foot.position.set(side * 0.13, 0.12, 0.11);
      bodyGroup.add(foot);
    }
  }

  return bodyGroup;
}

export function updateCandyVisual(
  v: CandyVisual,
  candy: CandySnapshot,
  time: number,
  dt = 1 / 60,
  leadTime = 0
): void {
  const targetX = candy.x + candy.vx * leadTime;
  const targetY = candy.y + candy.vy * leadTime;
  const targetZ = candy.z + candy.vz * leadTime;
  const dx = targetX - v.renderPos.x;
  const dy = targetY - v.renderPos.y;
  const dz = targetZ - v.renderPos.z;
  const distSq = dx * dx + dy * dy + dz * dz;

  if (!v.hasInitPos || distSq > 25) {
    v.hasInitPos = true;
    v.renderPos.set(targetX, targetY, targetZ);
  } else {
    const alpha = 1 - Math.exp(-22 * dt);
    v.renderPos.x += dx * alpha;
    v.renderPos.y += dy * alpha;
    v.renderPos.z += dz * alpha;
  }

  const carried = candy.carrierIds.length > 0;
  const bob = carried
    ? Math.abs(Math.sin(time * 9.5)) * 0.08
    : Math.sin(time * 3.4 + v.renderPos.x) * 0.07 + 0.07;

  v.bodyGroup.position.set(v.renderPos.x, v.renderPos.y + bob, v.renderPos.z);
  v.bodyGroup.rotation.y = candy.yaw + (carried ? 0 : time * 0.65);

  if (v.kind === 'gummy') {
    const squash = 1 + Math.sin(time * (carried ? 10 : 4.2)) * 0.06;
    v.bodyGroup.scale.set(1 / Math.sqrt(squash), squash, 1 / Math.sqrt(squash));
  }

  if (v.topper) {
    v.topper.rotation.y = time * 2.2;
    v.topper.position.y = 0.94 + Math.sin(time * 4.2) * 0.04;
  }

  const settled = !carried && Math.abs(candy.vy) < 0.25;
  const surf = resolveSurfaceShadowState(
    v.root,
    v.renderPos.x,
    v.renderPos.y,
    v.renderPos.z,
    candy.vy,
    settled,
    v
  );

  if (v.auraRing) {
    v.auraRing.visible = !carried && !surf.overVoid;
    if (v.auraRing.visible) {
      v.auraRing.position.set(v.renderPos.x, surf.surfaceY + 0.03, v.renderPos.z);
      const pulse = 0.94 + Math.sin(time * 4.5) * 0.08;
      v.auraRing.scale.setScalar(pulse);
      (v.auraRing.material as THREE.MeshBasicMaterial).opacity =
        0.3 + Math.sin(time * 4.5) * 0.14;
    }
  }

  v.shadowMesh.visible = !surf.overVoid;
  if (!surf.overVoid) {
    const heightAbove = Math.max(0, v.renderPos.y - surf.surfaceY);
    v.shadowMesh.position.set(v.renderPos.x, surf.surfaceY + 0.024, v.renderPos.z);
    v.shadowMesh.scale.setScalar(Math.max(0.45, 1 - heightAbove * 0.12));
    (v.shadowMesh.material as THREE.MeshBasicMaterial).opacity = Math.max(
      0.18,
      0.58 - heightAbove * 0.1
    );
  }
}

export function disposeCandyVisual(v: CandyVisual): void {
  disposeHierarchy(v.root);
}

export function disposeBallVisual(v: BallVisual): void {
  disposeHierarchy(v.root);
}

const cachedCrateBodyProtos = new Map<CrateSnapshot['kind'], THREE.Group>();

export function createCrateVisual(crate: CrateSnapshot): CrateVisual {
  const isMystery = crate.kind === 'mystery';
  let proto = cachedCrateBodyProtos.get(crate.kind);
  if (!proto) {
    proto = buildCrateBodyPrototype(crate.kind);
    markSharedWeaponProto(proto);
    cachedCrateBodyProtos.set(crate.kind, proto);
  }

  const root = new THREE.Group();
  const bodyGroup = proto.clone(true);
  root.add(bodyGroup);

  const coreBox = bodyGroup.getObjectByName('__protoCrateCore') as THREE.Mesh;
  const bodyMat = cloneUniqueMaterial(coreBox.material as THREE.MeshStandardMaterial);
  coreBox.material = bodyMat;
  const glowMat = isMystery ? bodyMat : null;
  const topperGroup = bodyGroup.getObjectByName('__protoCrateTopper') ?? null;
  const auraMesh =
    (bodyGroup.getObjectByName('__protoCrateAura') as THREE.LineSegments | undefined) ?? null;
  if (auraMesh) {
    auraMesh.material = cloneUniqueMaterial(auraMesh.material as THREE.LineBasicMaterial);
  }

  const visual: CrateVisual = {
    id: crate.id,
    kind: crate.kind,
    root,
    bodyGroup,
    bodyMat,
    glowMat,
    topperGroup,
    auraMesh,
    baseColor: new THREE.Color(0xffffff),
    renderPos: new THREE.Vector3(crate.x, crate.y, crate.z),
  };
  updateCrateVisual(visual, crate, 0, 1 / 60, 0);
  return visual;
}

function buildCrateBodyPrototype(kind: CrateSnapshot['kind']): THREE.Group {
  const tex = getWeaponTextureCache();
  const bodyGroup = new THREE.Group();
  const isMystery = kind === 'mystery';
  const crateOakPbr = getPbrTextures('agedOakPlanks');
  const crateCarbonPbr = getPbrTextures('brushedSciFiCarbon');
  const bodyMat = new THREE.MeshPhysicalMaterial({
    map: isMystery ? tex.mysteryCrateMap : tex.woodCrateMap,
    normalMap: isMystery ? crateCarbonPbr.normalMap : crateOakPbr.normalMap,
    normalScale: new THREE.Vector2(isMystery ? 0.35 : 0.65, isMystery ? 0.35 : 0.65),
    bumpMap: isMystery ? null : tex.woodCrateBumpMap,
    bumpScale: isMystery ? 0 : 0.014,
    color: 0xffffff,
    roughness: isMystery ? 0.28 : 0.72,
    metalness: isMystery ? 0.32 : 0.05,
    clearcoat: isMystery ? 0.62 : 0.14,
    emissive: isMystery ? new THREE.Color(0x0d7a4a) : new THREE.Color(0x000000),
    emissiveIntensity: isMystery ? 0.42 : 0,
  });

  const coreBox = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.9, 0.9), bodyMat);
  coreBox.name = '__protoCrateCore';
  coreBox.castShadow = true;
  coreBox.receiveShadow = true;
  bodyGroup.add(coreBox);

  let auraMesh: THREE.LineSegments | null = null;

  if (isMystery) {
    const trimMat = makePbrMaterial('brushedGoldMetal', {
      color: 0xf4c44e,
      roughness: 0.16,
      metalness: 0.92,
      clearcoat: 0.62,
      clearcoatRoughness: 0.12,
    });
    const emeraldLidMat = makePbrMaterial('wrappingPaperFoil', {
      color: 0x0f6b43,
      roughness: 0.22,
      metalness: 0.36,
      clearcoat: 0.78,
      clearcoatRoughness: 0.12,
      sheen: 0.55,
    });
    const goldRibbonMat = new THREE.MeshPhysicalMaterial({
      color: 0xf7c948,
      roughness: 0.18,
      metalness: 0.76,
      clearcoat: 0.85,
      clearcoatRoughness: 0.1,
      sheen: 0.65,
    });

    // Shimmering royal-emerald & gold wireframe aura cage
    const auraBoxGeo = new THREE.BoxGeometry(1.08, 1.08, 1.08);
    const auraEdgesGeo = new THREE.EdgesGeometry(auraBoxGeo);
    auraBoxGeo.dispose();
    auraMesh = new THREE.LineSegments(
      auraEdgesGeo,
      new THREE.LineBasicMaterial({
        color: 0xffe066,
        transparent: true,
        opacity: 0.72,
      })
    );
    auraMesh.name = '__protoCrateAura';
    bodyGroup.add(auraMesh);

    // Overhanging luxury present lid collar
    const lidCollar = new THREE.Mesh(new THREE.BoxGeometry(0.97, 0.14, 0.97), emeraldLidMat);
    lidCollar.position.y = 0.41;
    lidCollar.castShadow = true;
    bodyGroup.add(lidCollar);

    // Golden satin ribbon cross-straps wrapping the gift box
    const gRibX = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.96, 0.99), goldRibbonMat);
    const gRibZ = new THREE.Mesh(new THREE.BoxGeometry(0.99, 0.96, 0.15), goldRibbonMat);
    bodyGroup.add(gRibX, gRibZ);

    // 4 Crisp luminous ? crest medallions on vertical faces so ? reads clearly over the gold ribbons
    const plaqueFrameGeo = new THREE.BoxGeometry(0.42, 0.42, 0.045);
    const plaqueFaceGeo = new THREE.PlaneGeometry(0.36, 0.36);
    const plaqueFaceMat = new THREE.MeshStandardMaterial({
      map: tex.mysteryCrateMap,
      emissive: 0x16a34a,
      emissiveIntensity: 0.48,
      roughness: 0.22,
    });
    for (const [px, pz, ry] of [
      [0, 0.485, 0],
      [0, -0.485, Math.PI],
      [0.485, 0, Math.PI / 2],
      [-0.485, 0, -Math.PI / 2],
    ]) {
      const plaque = new THREE.Mesh(plaqueFrameGeo, trimMat);
      plaque.position.set(px, -0.02, pz);
      plaque.rotation.y = ry;
      const face = new THREE.Mesh(plaqueFaceGeo, plaqueFaceMat);
      face.position.z = 0.024;
      plaque.add(face);
      bodyGroup.add(plaque);
    }

    // 12 metallic brushed-gold corner rails framing the mystery gift box
    const railH = new THREE.BoxGeometry(0.96, 0.075, 0.075);
    const railV = new THREE.BoxGeometry(0.075, 0.96, 0.075);
    const railD = new THREE.BoxGeometry(0.075, 0.075, 0.96);
    for (const sy of [-0.44, 0.44]) {
      for (const sz of [-0.44, 0.44]) {
        const rh = new THREE.Mesh(railH, trimMat);
        rh.position.set(0, sy, sz);
        bodyGroup.add(rh);
      }
      for (const sx of [-0.44, 0.44]) {
        const rd = new THREE.Mesh(railD, trimMat);
        rd.position.set(sx, sy, 0);
        bodyGroup.add(rd);
      }
    }
    for (const sx of [-0.44, 0.44]) {
      for (const sz of [-0.44, 0.44]) {
        const rv = new THREE.Mesh(railV, trimMat);
        rv.position.set(sx, 0, sz);
        bodyGroup.add(rv);
      }
    }

    // 3D Star-Bow Topper perched on lid center
    const topper = new THREE.Group();
    topper.name = '__protoCrateTopper';
    topper.position.set(0, 0.51, 0);
    const goldBow = buildGiftBowGroup(0xf4c44e, 1.55, true);
    topper.add(goldBow);

    const starMat = makePbrMaterial('brushedGoldMetal', {
      color: 0xffe066,
      emissive: 0xffb703,
      emissiveIntensity: 0.72,
      roughness: 0.18,
    });
    const topperStar = new THREE.Mesh(createStarShapeGeometry(0.16, 0.068, 5, 0.04), starMat);
    topperStar.position.y = 0.16;
    topper.add(topperStar);
    bodyGroup.add(topper);
  } else {
    const slatMat = makePbrMaterial('agedOakPlanks', {
      color: 0xb06c35,
      roughness: 0.74,
      metalness: 0.04,
      repeatX: 2,
      repeatY: 1,
    });
    const bracketMat = makePbrMaterial('rivetedNavalSteel', {
      color: 0x3b4454,
      roughness: 0.42,
      metalness: 0.75,
    });
    const ribbonMat = new THREE.MeshPhysicalMaterial({
      map: tex.crimsonRibbonMap,
      color: 0xffffff,
      roughness: 0.22,
      metalness: 0.16,
      clearcoat: 0.78,
      clearcoatRoughness: 0.14,
      sheen: 0.68,
    });
    const brassTagMat = makePbrMaterial('brushedGoldMetal', {
      color: 0xf4c44e,
      roughness: 0.18,
      metalness: 0.92,
      clearcoat: 0.6,
      clearcoatRoughness: 0.12,
    });

    // Raised outer wooden frame & diagonal cross-brace timber slats on 4 sides
    const edgeH = new THREE.BoxGeometry(0.96, 0.09, 0.09);
    const edgeV = new THREE.BoxGeometry(0.09, 0.96, 0.09);
    const edgeD = new THREE.BoxGeometry(0.09, 0.09, 0.96);
    for (const sy of [-0.43, 0.43]) {
      for (const sz of [-0.43, 0.43]) {
        const eh = new THREE.Mesh(edgeH, slatMat);
        eh.position.set(0, sy, sz);
        bodyGroup.add(eh);
      }
      for (const sx of [-0.43, 0.43]) {
        const ed = new THREE.Mesh(edgeD, slatMat);
        ed.position.set(sx, sy, 0);
        bodyGroup.add(ed);
      }
    }
    for (const sx of [-0.43, 0.43]) {
      for (const sz of [-0.43, 0.43]) {
        const ev = new THREE.Mesh(edgeV, slatMat);
        ev.position.set(sx, 0, sz);
        bodyGroup.add(ev);
      }
    }

    const diagGeo = new THREE.BoxGeometry(0.98, 0.095, 0.04);
    for (const side of [-1, 1]) {
      const braceZ = new THREE.Mesh(diagGeo, slatMat);
      braceZ.position.set(0, 0, side * 0.455);
      braceZ.rotation.z = side * (Math.PI / 4);
      bodyGroup.add(braceZ);

      const braceX = new THREE.Mesh(diagGeo, slatMat);
      braceX.position.set(side * 0.455, 0, 0);
      braceX.rotation.y = Math.PI / 2;
      braceX.rotation.x = side * (Math.PI / 4);
      bodyGroup.add(braceX);
    }

    const cornerGeo = new THREE.BoxGeometry(0.145, 0.145, 0.145);
    for (const sx of [-0.43, 0.43]) {
      for (const sy of [-0.43, 0.43]) {
        for (const sz of [-0.43, 0.43]) {
          const corner = new THREE.Mesh(cornerGeo, bracketMat);
          corner.position.set(sx, sy, sz);
          bodyGroup.add(corner);
        }
      }
    }

    // Crisp crimson satin ribbon cross-straps wrapping the holiday delivery crate
    const ribX = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.965, 0.975), ribbonMat);
    const ribZ = new THREE.Mesh(new THREE.BoxGeometry(0.975, 0.965, 0.16), ribbonMat);
    bodyGroup.add(ribX, ribZ);

    // Sculpted 3D crimson satin double-loop bow on top + tiny holly + brushed-gold gift tag
    const bow = buildGiftBowGroup(0xd0182b, 1.55, false);
    bow.position.set(0, 0.5, 0);
    bodyGroup.add(bow);
    addWeaponHollySprig(bodyGroup, -0.09, 0.51, 0.08, 1.25);

    const tagGroup = new THREE.Group();
    tagGroup.position.set(0.22, 0.495, 0.22);
    tagGroup.rotation.y = 0.48;
    const tagBack = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.018, 0.12), brassTagMat);
    const tagFace = new THREE.Mesh(
      new THREE.PlaneGeometry(0.19, 0.095),
      new THREE.MeshStandardMaterial({ map: tex.giftTagMap, roughness: 0.48 })
    );
    tagFace.rotation.x = -Math.PI / 2;
    tagFace.position.y = 0.011;
    tagGroup.add(tagBack, tagFace);
    bodyGroup.add(tagGroup);
  }

  return bodyGroup;
}

export function updateCrateVisual(
  v: CrateVisual,
  crate: CrateSnapshot,
  time: number,
  dt = 1 / 60,
  leadTime = 0
): void {
  const targetX = crate.x + crate.vx * leadTime;
  const targetY = crate.y + crate.vy * leadTime;
  const targetZ = crate.z + crate.vz * leadTime;
  const dx = targetX - v.renderPos.x;
  const dy = targetY - v.renderPos.y;
  const dz = targetZ - v.renderPos.z;
  const distSq = dx * dx + dy * dy + dz * dz;

  if (!v.hasInitPos || distSq > 25) {
    v.hasInitPos = true;
    v.renderPos.set(targetX, targetY, targetZ);
  } else {
    const alpha = 1 - Math.exp(-22 * dt);
    v.renderPos.x += dx * alpha;
    v.renderPos.y += dy * alpha;
    v.renderPos.z += dz * alpha;
  }

  const hpRatio = Math.max(0, Math.min(1, crate.hp / Math.max(1, crate.maxHp)));
  const dmg = 1 - hpRatio;
  const wobbleAmp = dmg > 0.02 ? 0.03 + dmg * 0.08 : 0;
  const wobbleFreq = 12 + dmg * 18;

  v.bodyGroup.position.copy(v.renderPos);
  v.bodyGroup.rotation.set(
    Math.sin(time * wobbleFreq) * wobbleAmp,
    crate.yaw,
    Math.cos(time * wobbleFreq * 1.15) * wobbleAmp
  );

  // Darken cleanly on damage without washing out
  const darkTint = 1 - dmg * 0.42;
  v.bodyMat.color.setRGB(darkTint, darkTint, darkTint);
  if (v.glowMat) {
    v.glowMat.emissiveIntensity = (0.36 + Math.sin(time * 4.5) * 0.12) * (0.58 + 0.42 * hpRatio);
  }
  if (v.topperGroup) {
    v.topperGroup.rotation.y = time * 1.4;
    v.topperGroup.position.y = 0.51 + Math.sin(time * 3.8) * 0.025;
  }
  if (v.auraMesh) {
    const auraScale = 1.0 + Math.sin(time * 3.2) * 0.025;
    v.auraMesh.scale.setScalar(auraScale);
    (v.auraMesh.material as THREE.LineBasicMaterial).opacity = (0.48 + Math.sin(time * 4.2) * 0.22) * hpRatio;
  }
}

export function disposeCrateVisual(v: CrateVisual): void {
  disposeHierarchy(v.root);
}

function disposeTextureIfOwned(tex: THREE.Texture | null | undefined): void {
  if (
    !tex ||
    isSharedPbrTexture(tex) ||
    tex.userData?.sharedCustomGlb === true ||
    tex.userData?.sharedPlushCache === true
  ) {
    return;
  }
  if (tex.userData?.disposeWithHierarchy === true) {
    tex.dispose();
  }
}

export function disposeHierarchy(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if (
      obj instanceof THREE.Mesh ||
      obj instanceof THREE.Sprite ||
      obj instanceof THREE.Line ||
      obj instanceof THREE.LineSegments ||
      obj instanceof THREE.Points
    ) {
      if (
        obj.geometry &&
        obj.geometry.userData?.sharedCustomGlb !== true &&
        obj.geometry.userData?.sharedPbr !== true &&
        obj.geometry.userData?.sharedWeaponCache !== true &&
        obj.geometry.userData?.sharedRigCache !== true
      ) {
        obj.geometry.dispose();
      }
      const materials = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of materials) {
        if (
          !mat ||
          mat.userData?.sharedWeaponCache === true ||
          mat.userData?.sharedRigCache === true ||
          mat.userData?.sharedPbr === true
        ) {
          continue;
        }
        if (
          mat instanceof THREE.SpriteMaterial &&
          mat.map &&
          !isSharedPbrTexture(mat.map) &&
          mat.map.userData?.sharedCustomGlb !== true &&
          mat.map.userData?.sharedPlushCache !== true
        ) {
          mat.map.dispose();
        } else if (
          mat instanceof THREE.MeshStandardMaterial ||
          mat instanceof THREE.MeshPhysicalMaterial
        ) {
          disposeTextureIfOwned(mat.map);
          disposeTextureIfOwned(mat.normalMap);
          disposeTextureIfOwned(mat.roughnessMap);
          disposeTextureIfOwned(mat.bumpMap);
          disposeTextureIfOwned(mat.emissiveMap);
          disposeTextureIfOwned(mat.metalnessMap);
          disposeTextureIfOwned(mat.aoMap);
          disposeTextureIfOwned(mat.alphaMap);
        } else if (mat instanceof THREE.MeshBasicMaterial) {
          disposeTextureIfOwned(mat.map);
          disposeTextureIfOwned(mat.alphaMap);
        } else if (mat instanceof THREE.PointsMaterial) {
          disposeTextureIfOwned(mat.map);
          disposeTextureIfOwned(mat.alphaMap);
        }
        mat.dispose();
      }
    }
  });
}
