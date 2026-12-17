import * as THREE from 'three';
import { ANIMALS } from '../../shared/constants';
import type { AccessoryId, AnimalId, FighterSnapshot, WeaponType } from '../../shared/types';
import type { CustomModelLoader } from './CustomModelLoader';
import { createWeaponModel, disposeHierarchy } from './WeaponMeshFactory';

export type PunchVariant = 'jab' | 'hook' | 'haymaker' | 'throw';

export interface WeaponModelHandle {
  group: THREE.Group;
  fuseSpark: THREE.Mesh | null;
  bombBodyMat: THREE.MeshStandardMaterial | null;
  candyGlowMat: THREE.MeshStandardMaterial | null;
}

export interface AnimalRig {
  id: string;
  animal: AnimalId;
  accessory: AccessoryId;
  root: THREE.Group;
  bodyPivot: THREE.Group;
  headPivot: THREE.Group;
  leftArmPivot: THREE.Group;
  rightArmPivot: THREE.Group;
  leftArmLimb: THREE.Group;
  rightArmLimb: THREE.Group;
  leftLegPivot: THREE.Group;
  rightLegPivot: THREE.Group;
  tailPivot: THREE.Group;
  earLeftPivot: THREE.Group | null;
  earRightPivot: THREE.Group | null;
  headTuftGroup: THREE.Group | null;
  weaponMount: THREE.Group;
  weaponCache: Map<WeaponType, THREE.Group>;
  weaponHandles: Map<WeaponType, WeaponModelHandle>;
  activeWeapon: WeaponType | null;
  awakeEyes: THREE.Group;
  koEyes: THREE.Group;
  leftEyelid: THREE.Mesh;
  rightEyelid: THREE.Mesh;
  leftBrow: THREE.Object3D;
  rightBrow: THREE.Object3D;
  dizzyRing: THREE.Group;
  powerAura: THREE.Group;
  crownMesh: THREE.Group;
  contactShadow: THREE.Mesh;
  localRing: THREE.Mesh;
  nameSprite: THREE.Sprite;
  nameCanvas: HTMLCanvasElement;
  nameCtx: CanvasRenderingContext2D;
  nameTexture: THREE.CanvasTexture;
  lastHudKey: string;
  builtInCollar: THREE.Object3D | null;
  accessoryNodes: Record<Exclude<AccessoryId, 'none'>, THREE.Object3D>;
  scarfTailPivot: THREE.Group;
  capePivot: THREE.Group;
  proceduralParts: THREE.Object3D[];
  customModelContainer: THREE.Group;
  customMixer: THREE.AnimationMixer | null;
  hasCustomModel: boolean;
  // Spring & smooth exponential damping joint state
  earAngle: number;
  earVel: number;
  squash: number;
  squashVel: number;
  wasGrounded: boolean;
  walkPhase: number;
  blinkOffset: number;
  baseEarRotX: number;
  baseEarRotZ: number;
  curBodyY: number;
  curBodyRotX: number;
  curBodyRotY: number;
  curBodyRotZ: number;
  curHeadRotX: number;
  curHeadRotY: number;
  curHeadRotZ: number;
  curHeadScaleX: number;
  curHeadScaleY: number;
  curHeadScaleZ: number;
  curLArmX: number;
  curLArmZ: number;
  curRArmX: number;
  curRArmZ: number;
  curLArmPosX: number;
  curLArmPosY: number;
  curLArmPosZ: number;
  curLArmScaleY: number;
  curRArmPosX: number;
  curRArmPosY: number;
  curRArmPosZ: number;
  curRArmScaleY: number;
  curMountPosX: number;
  curMountPosY: number;
  curMountPosZ: number;
  curMountRotX: number;
  curMountRotY: number;
  curMountRotZ: number;
  curLLegX: number;
  curRLegX: number;
  curTailX: number;
  curTailY: number;
  curScarfX: number;
  curScarfZ: number;
  curCapeX: number;
  curCapeZ: number;
  koRollAngle: number;
  koPitchAngle: number;
  koBounceTimer: number;
  wasKoGrounded: boolean;
  // Combat feel state tracking
  prevVx: number;
  prevVy: number;
  prevVz: number;
  prevHp: number;
  prevPowerTimer: number;
  prevAction: FighterSnapshot['action'];
  prevActionTimer: number;
  prevWeaponType: WeaponType | null;
  punchVariant: PunchVariant;
  punchDuration: number;
  bellyFlopTimer: number;
  candyChompTimer: number;
}

export interface RigUpdateOptions {
  isLeader?: boolean;
  isLocalPlayer?: boolean;
  showHud?: boolean;
  renderPos?: THREE.Vector3;
  renderFacing?: number;
  heldBombUrgency?: number;
}

interface PlushTextureSet {
  albedoMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

interface KnitTextureSet {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
}

let cachedPlushTextures: PlushTextureSet | null = null;
let cachedKnitTextures: KnitTextureSet | null = null;
let cachedShadowTexture: THREE.CanvasTexture | null = null;
let cachedBlushTexture: THREE.CanvasTexture | null = null;

function getShadowTexture(): THREE.CanvasTexture {
  if (cachedShadowTexture) return cachedShadowTexture;

  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(size / 2, size / 2, 6, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(18, 22, 34, 0.72)');
  grad.addColorStop(0.55, 'rgba(18, 22, 34, 0.34)');
  grad.addColorStop(1, 'rgba(18, 22, 34, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  cachedShadowTexture = new THREE.CanvasTexture(canvas);
  return cachedShadowTexture;
}

function getBlushTexture(): THREE.CanvasTexture {
  if (cachedBlushTexture) return cachedBlushTexture;

  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, size, size);
  const grad = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size * 0.48);
  grad.addColorStop(0, 'rgba(255, 105, 145, 0.62)');
  grad.addColorStop(0.48, 'rgba(255, 122, 158, 0.32)');
  grad.addColorStop(1, 'rgba(255, 135, 168, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  cachedBlushTexture = tex;
  return tex;
}

/**
 * Generates singleton tileable 256x256 painterly plush albedo, micro-fur bump, and roughness maps.
 */
function getPlushTextures(): PlushTextureSet {
  if (cachedPlushTextures) return cachedPlushTextures;

  const size = 256;
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const aCtx = albedoCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;

  aCtx.fillStyle = '#faf7f2';
  aCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#eaeaea';
  rCtx.fillRect(0, 0, size, size);

  let seed = 1337;
  const rand = (): number => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  // Soft painterly mottled felt variation on albedo
  for (let i = 0; i < 110; i++) {
    const cx = rand() * size;
    const cy = rand() * size;
    const rad = 16 + rand() * 28;
    const warm = rand() > 0.45;
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        const px = cx + ox;
        const py = cy + oy;
        if (px < -rad || px > size + rad || py < -rad || py > size + rad) continue;
        const g = aCtx.createRadialGradient(px, py, 1, px, py, rad);
        g.addColorStop(0, warm ? 'rgba(255, 253, 249, 0.22)' : 'rgba(226, 216, 206, 0.18)');
        g.addColorStop(1, 'rgba(250, 247, 242, 0.0)');
        aCtx.fillStyle = g;
        aCtx.beginPath();
        aCtx.arc(px, py, rad, 0, Math.PI * 2);
        aCtx.fill();
      }
    }
  }

  // Fine directional plush fiber pile strokes
  for (let i = 0; i < 4800; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const len = 2.4 + rand() * 4.4;
    const angle = Math.PI * 0.5 + (rand() - 0.5) * 0.85;
    const dx = Math.cos(angle) * len;
    const dy = Math.sin(angle) * len;

    const isLight = rand() > 0.48;
    aCtx.strokeStyle = isLight ? 'rgba(255, 255, 255, 0.25)' : 'rgba(204, 194, 184, 0.19)';
    aCtx.lineWidth = 0.85 + rand() * 0.75;
    aCtx.lineCap = 'round';

    const shade = Math.floor(100 + rand() * 64);
    bCtx.strokeStyle = `rgb(${shade},${shade},${shade})`;
    bCtx.lineWidth = 0.8 + rand() * 0.8;
    bCtx.lineCap = 'round';

    const rShade = Math.floor(214 + rand() * 36);
    rCtx.strokeStyle = `rgb(${rShade},${rShade},${rShade})`;
    rCtx.lineWidth = 1.0 + rand() * 0.7;
    rCtx.lineCap = 'round';

    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        const px = x + ox;
        const py = y + oy;
        if (px < -8 || px > size + 8 || py < -8 || py > size + 8) continue;
        aCtx.beginPath();
        aCtx.moveTo(px, py);
        aCtx.lineTo(px + dx, py + dy);
        aCtx.stroke();

        bCtx.beginPath();
        bCtx.moveTo(px, py);
        bCtx.lineTo(px + dx, py + dy);
        bCtx.stroke();

        rCtx.beginPath();
        rCtx.moveTo(px, py);
        rCtx.lineTo(px + dx, py + dy);
        rCtx.stroke();
      }
    }
  }

  const albedoMap = new THREE.CanvasTexture(albedoCanvas);
  albedoMap.colorSpace = THREE.SRGBColorSpace;
  albedoMap.wrapS = THREE.RepeatWrapping;
  albedoMap.wrapT = THREE.RepeatWrapping;
  albedoMap.repeat.set(3.2, 3.2);

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(3.5, 3.5);

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(3.5, 3.5);

  cachedPlushTextures = { albedoMap, bumpMap, roughnessMap };
  return cachedPlushTextures;
}

function getKnitTextures(): KnitTextureSet {
  if (cachedKnitTextures) return cachedKnitTextures;

  const size = 128;
  const cCanvas = document.createElement('canvas');
  cCanvas.width = size;
  cCanvas.height = size;
  const cCtx = cCanvas.getContext('2d')!;

  const bCanvas = document.createElement('canvas');
  bCanvas.width = size;
  bCanvas.height = size;
  const bCtx = bCanvas.getContext('2d')!;

  cCtx.fillStyle = '#f4f0ea';
  cCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#787878';
  bCtx.fillRect(0, 0, size, size);

  const cols = 8;
  const rows = 10;
  const cw = size / cols;
  const rh = size / rows;

  for (let ix = 0; ix < cols; ix++) {
    const x = ix * cw;
    cCtx.fillStyle = ix % 2 === 0 ? 'rgba(255,255,255,0.2)' : 'rgba(180,170,160,0.22)';
    cCtx.fillRect(x, 0, cw * 0.85, size);

    for (let iy = -1; iy <= rows; iy++) {
      const y = iy * rh;
      // V-shaped knit stitch
      cCtx.strokeStyle = 'rgba(255,255,255,0.55)';
      cCtx.lineWidth = 2.6;
      cCtx.lineCap = 'round';
      cCtx.beginPath();
      cCtx.moveTo(x + 2, y + 2);
      cCtx.lineTo(x + cw * 0.48, y + rh * 0.78);
      cCtx.lineTo(x + cw - 2, y + 2);
      cCtx.stroke();

      bCtx.strokeStyle = '#d4d4d4';
      bCtx.lineWidth = 3.2;
      bCtx.lineCap = 'round';
      bCtx.beginPath();
      bCtx.moveTo(x + 2, y + 2);
      bCtx.lineTo(x + cw * 0.48, y + rh * 0.78);
      bCtx.lineTo(x + cw - 2, y + 2);
      bCtx.stroke();
    }
  }

  const map = new THREE.CanvasTexture(cCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(4, 3);

  const bumpMap = new THREE.CanvasTexture(bCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(4, 3);

  cachedKnitTextures = { map, bumpMap };
  return cachedKnitTextures;
}

function plushMat(color: string | number, roughness = 0.9): THREE.MeshPhysicalMaterial {
  const { albedoMap, bumpMap, roughnessMap } = getPlushTextures();
  const base = new THREE.Color(color);
  const sheenColor = base.clone().lerp(new THREE.Color(0xfff6ea), 0.62);

  return new THREE.MeshPhysicalMaterial({
    color: base,
    map: albedoMap,
    roughness,
    metalness: 0,
    sheen: 1.0,
    sheenRoughness: 0.48,
    sheenColor,
    bumpMap,
    bumpScale: 0.022,
    roughnessMap,
  });
}

function knitMat(color: string | number): THREE.MeshPhysicalMaterial {
  const { map, bumpMap } = getKnitTextures();
  const base = new THREE.Color(color);
  const sheenColor = base.clone().lerp(new THREE.Color(0xfff6ea), 0.55);
  return new THREE.MeshPhysicalMaterial({
    color: base,
    map,
    roughness: 0.93,
    metalness: 0,
    sheen: 0.95,
    sheenRoughness: 0.52,
    sheenColor,
    bumpMap,
    bumpScale: 0.032,
  });
}

function acrylicMat(color: string | number, roughness = 0.05): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    color,
    roughness,
    metalness: 0.03,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
  });
}

function makeCapsule(radius: number, length: number, mat: THREE.Material): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.CapsuleGeometry(radius, length, 10, 16), mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function dampVal(cur: number, target: number, speed: number, dt: number): number {
  return cur + (target - cur) * (1 - Math.exp(-speed * dt));
}

// =========================================================================
// ORGANIC SCULPTED PLUSH GEOMETRY PRIMITIVES
// =========================================================================

/**
 * Evaluates the exact sculpted plush head surface point for unit direction (ux, uy, uz).
 * Gives soft baby-cheek jowl fullness, cozy crown taper, and subtle eye-socket nesting.
 */
function evalHeadPoint(
  ux: number,
  uy: number,
  uz: number,
  isCroc: boolean,
  out: THREE.Vector3
): THREE.Vector3 {
  const Rx = isCroc ? 0.375 : 0.392;
  const Ry = isCroc ? 0.335 : 0.356;
  const Rz = isCroc ? 0.355 : 0.365;

  const cheekBand = Math.exp(-Math.pow((uy + 0.22) / 0.38, 2));
  const frontWeight = 0.42 + 0.58 * Math.max(0, uz);
  const crownTaper = Math.max(0, uy) * 0.055;

  let rx = Rx * (1 + (isCroc ? 0.09 : 0.145) * cheekBand * frontWeight - crownTaper);
  let ry = Ry * (1 - 0.035 * Math.max(0, -uy));
  let rz = Rz * (1 + 0.068 * cheekBand * Math.max(0, uz));

  // Subtle plush eye-socket indentation so glassy eyes sit nestled inside fur
  const exU = isCroc ? 0.43 : 0.375;
  const eyU = isCroc ? 0.26 : 0.135;
  const ezU = Math.sqrt(Math.max(0.05, 1 - exU * exU - eyU * eyU));
  const dL = (ux + exU) ** 2 + (uy - eyU) ** 2 + (uz - ezU) ** 2;
  const dR = (ux - exU) ** 2 + (uy - eyU) ** 2 + (uz - ezU) ** 2;
  const socketIndent = 0.042 * (Math.exp(-dL / 0.024) + Math.exp(-dR / 0.024));

  const scale = 1 - socketIndent;
  rx *= scale;
  ry *= scale;
  rz *= scale;

  out.set(ux * rx, uy * ry, uz * rz);
  return out;
}

function evalHeadNormal(
  ux: number,
  uy: number,
  uz: number,
  isCroc: boolean,
  out: THREE.Vector3
): THREE.Vector3 {
  const eps = 0.02;
  const p0 = evalHeadPoint(ux, uy, uz, isCroc, new THREE.Vector3());
  // Build two orthogonal tangent vectors on unit sphere
  const up = Math.abs(uy) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
  const uDir = new THREE.Vector3(ux, uy, uz).normalize();
  const t1 = new THREE.Vector3().crossVectors(up, uDir).normalize();
  const t2 = new THREE.Vector3().crossVectors(uDir, t1).normalize();

  const u1 = uDir.clone().addScaledVector(t1, eps).normalize();
  const u2 = uDir.clone().addScaledVector(t2, eps).normalize();
  const p1 = evalHeadPoint(u1.x, u1.y, u1.z, isCroc, new THREE.Vector3()).sub(p0);
  const p2 = evalHeadPoint(u2.x, u2.y, u2.z, isCroc, new THREE.Vector3()).sub(p0);
  out.crossVectors(p1, p2).normalize();
  return out;
}

function makeSculptedHeadGeometry(isCroc: boolean): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1, 36, 28);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const tmp = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    const v = tmp.set(pos.getX(i), pos.getY(i), pos.getZ(i)).normalize();
    evalHeadPoint(v.x, v.y, v.z, isCroc, tmp);
    pos.setXYZ(i, tmp.x, tmp.y, tmp.z);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a skin-tight curved plush patch/decal conforming 100% to the sculpted head surface
 * so eye patches, facial blazes, tabby markings, and rosy cheek blushes never float off in side profile.
 */
function makeHeadConformPatchGeometry(
  centerUx: number,
  centerUy: number,
  halfWidthU: number,
  halfHeightV: number,
  tiltRad: number,
  surfaceOffset: number,
  isCroc: boolean,
  pinchTop = 0
): THREE.BufferGeometry {
  const segs = 12;
  const geo = new THREE.PlaneGeometry(2, 2, segs, segs);
  const pos = geo.attributes.position as THREE.BufferAttribute;

  const cz = Math.sqrt(Math.max(0.05, 1 - centerUx * centerUx - centerUy * centerUy));
  const centerDir = new THREE.Vector3(centerUx, centerUy, cz).normalize();
  const worldUp = new THREE.Vector3(0, 1, 0);
  const rightAxis = new THREE.Vector3().crossVectors(worldUp, centerDir).normalize();
  const upAxis = new THREE.Vector3().crossVectors(centerDir, rightAxis).normalize();

  const cosT = Math.cos(tiltRad);
  const sinT = Math.sin(tiltRad);
  const pTmp = new THREE.Vector3();
  const nTmp = new THREE.Vector3();
  const dirTmp = new THREE.Vector3();

  for (let i = 0; i < pos.count; i++) {
    // PlaneGeometry coords in [-1, 1]
    const rawX = pos.getX(i);
    const rawY = pos.getY(i);

    // Map square [-1, 1]^2 onto smooth elliptical disc so patch edges are rounded
    const rSq = Math.min(1, rawX * rawX + rawY * rawY);
    const discX = rawX * Math.sqrt(Math.max(0, 1 - 0.5 * rawY * rawY));
    const discY = rawY * Math.sqrt(Math.max(0, 1 - 0.5 * rawX * rawX));

    const taper = pinchTop !== 0 ? 1 - pinchTop * (discY * 0.5 + 0.5) : 1;
    const lx = discX * halfWidthU * taper;
    const ly = discY * halfHeightV;

    const rx = lx * cosT - ly * sinT;
    const ry = lx * sinT + ly * cosT;

    dirTmp
      .copy(centerDir)
      .addScaledVector(rightAxis, rx)
      .addScaledVector(upAxis, ry)
      .normalize();

    evalHeadPoint(dirTmp.x, dirTmp.y, dirTmp.z, isCroc, pTmp);
    evalHeadNormal(dirTmp.x, dirTmp.y, dirTmp.z, isCroc, nTmp);

    // Feather edge thickness down to 0 at perimeter so patch tucks seamlessly into fur
    const edgeFeather = Math.max(0, 1 - Math.pow(rSq, 1.8));
    const lift = surfaceOffset * (0.18 + 0.82 * edgeFeather);
    pTmp.addScaledVector(nTmp, lift);

    pos.setXYZ(i, pTmp.x, pTmp.y, pTmp.z);
  }

  geo.computeVertexNormals();
  return geo;
}

/**
 * Evaluates seamless pear-teardrop plush torso surface at height t in [0, 1] and azimuth phi around Y (0 = +Z front).
 */
function evalTorsoProfile(t: number): { y: number; rx: number; rz: number } {
  const theta = THREE.MathUtils.clamp(t, 0, 1) * Math.PI;
  const y = -0.355 * Math.cos(theta) - 0.015;
  // Plump hip/tummy fullness around t = 0.36, cozy tapered round shoulders near t = 0.82
  const pearBoost =
    1 + 0.145 * Math.sin(Math.pow(1 - t, 0.92) * Math.PI * 0.88) - 0.105 * Math.pow(t, 1.55);
  const baseR = 0.398 * Math.sin(theta) * pearBoost;
  return {
    y,
    rx: baseR * 1.045,
    rz: baseR * 0.965,
  };
}

function makeSculptedTorsoGeometry(): THREE.BufferGeometry {
  const rings = 24;
  const radialSegs = 32;
  const points: THREE.Vector2[] = [];
  for (let i = 0; i <= rings; i++) {
    const t = i / rings;
    const { y, rx } = evalTorsoProfile(t);
    points.push(new THREE.Vector2(Math.max(0.0001, rx), y));
  }
  const geo = new THREE.LatheGeometry(points, radialSegs);
  // Gently ovalize X vs Z to match evalTorsoProfile
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const ratioZ = 0.965 / 1.045;
  for (let i = 0; i < pos.count; i++) {
    pos.setZ(i, pos.getZ(i) * ratioZ);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Conforming oval belly patch sewn seamlessly onto the front (+Z) of the pear torso.
 */
function makeConformingBellyGeometry(): THREE.BufferGeometry {
  const segsU = 16;
  const segsV = 16;
  const geo = new THREE.PlaneGeometry(2, 2, segsU, segsV);
  const pos = geo.attributes.position as THREE.BufferAttribute;

  for (let i = 0; i < pos.count; i++) {
    const rawX = pos.getX(i);
    const rawY = pos.getY(i);
    const rSq = Math.min(1, rawX * rawX + rawY * rawY);
    const discX = rawX * Math.sqrt(Math.max(0, 1 - 0.5 * rawY * rawY));
    const discY = rawY * Math.sqrt(Math.max(0, 1 - 0.5 * rawX * rawX));

    // Span t from 0.16 (lower tummy) to 0.77 (upper chest)
    const t = 0.465 + discY * 0.305;
    const { y, rx, rz } = evalTorsoProfile(t);
    const phi = discX * 0.76;

    const edgeFeather = Math.max(0, 1 - Math.pow(rSq, 1.9));
    const lift = 0.0085 * (0.15 + 0.85 * edgeFeather);

    const sx = Math.sin(phi) * (rx + lift);
    const sz = Math.cos(phi) * (rz + lift);
    pos.setXYZ(i, sx, y, sz);
  }

  geo.computeVertexNormals();
  return geo;
}

/**
 * Seamless torso-conforming Giant Panda black shoulder bolero/vest (replaces floating rubber torus).
 */
function makePandaBoleroGeometry(): THREE.BufferGeometry {
  const radial = 32;
  const heightSegs = 10;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let iy = 0; iy <= heightSegs; iy++) {
    const v = iy / heightSegs;
    for (let ix = 0; ix <= radial; ix++) {
      const u = ix / radial;
      const phi = u * Math.PI * 2;
      // Saddle dips slightly lower over chest & upper back
      const saddleDip = 0.045 * Math.cos(phi * 2);
      const t = THREE.MathUtils.lerp(0.61 + saddleDip, 0.94, v);
      const { y, rx, rz } = evalTorsoProfile(t);
      const edgeTuck = Math.sin(v * Math.PI);
      const lift = 0.003 + 0.011 * Math.pow(edgeTuck, 0.55);

      const x = Math.sin(phi) * (rx + lift);
      const z = Math.cos(phi) * (rz + lift);
      positions.push(x, y, z);
      uvs.push(u * 2, v);
    }
  }

  for (let iy = 0; iy < heightSegs; iy++) {
    for (let ix = 0; ix < radial; ix++) {
      const a = iy * (radial + 1) + ix;
      const b = a + radial + 1;
      indices.push(a, a + 1, b);
      indices.push(a + 1, b + 1, b);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a soft, rounded-tip cupped plush ear (no spiky ConeGeometry pyramids!).
 */
function makeRoundedCuppedEar(
  width: number,
  height: number,
  depth: number,
  cupStrength: number,
  outerMat: THREE.Material,
  innerMat: THREE.Material
): THREE.Group {
  const group = new THREE.Group();

  const sculptLobe = (w: number, h: number, d: number, cup: number, zShift: number): THREE.BufferGeometry => {
    const geo = new THREE.SphereGeometry(1, 22, 18);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      // u in [0, 1] from ear base to rounded ear tip
      const u = (vy + 1) * 0.5;
      // Wide cozy base tapering gently into a soft rounded plush tip
      const arch = Math.pow(Math.sin(Math.min(1, u * 0.88 + 0.08) * Math.PI), 0.62);
      const tipSoftTaper = 1 - 0.34 * Math.pow(u, 1.35);
      const sx = vx * w * arch * tipSoftTaper;
      const sy = u * h;

      let sz = vz * d * (1 - 0.25 * u);
      // Cupped hollow scoop on front (+Z) face
      if (vz > 0) {
        const centerMask = Math.max(0, 1 - vx * vx) * Math.sin(u * Math.PI);
        sz -= cup * centerMask;
      } else {
        // Gentle rounded back convex curve
        sz -= cup * 0.28 * Math.sin(u * Math.PI);
      }
      pos.setXYZ(i, sx, sy, sz + zShift);
    }
    geo.computeVertexNormals();
    return geo;
  };

  const outerMesh = new THREE.Mesh(sculptLobe(width, height, depth, cupStrength, 0), outerMat);
  outerMesh.castShadow = true;
  outerMesh.receiveShadow = true;
  group.add(outerMesh);

  const innerMesh = new THREE.Mesh(
    sculptLobe(width * 0.64, height * 0.76, depth * 0.42, cupStrength * 0.55, depth * 0.38),
    innerMat
  );
  innerMesh.position.y = height * 0.06;
  group.add(innerMesh);

  return group;
}

/**
 * Builds a continuous, plump, seamless 2-segment floppy plush Bunny ear using
 * concentric circular-YZ capsule ball-and-socket caps at the bend pivot so there
 * is zero pinched hourglass waist or crease at any bend angle.
 */
function makeBunnyFloppyEar(
  outerMat: THREE.Material,
  innerMat: THREE.Material,
  tipRotX: number,
  tipRotZ: number
): { earGroup: THREE.Group; tipGroup: THREE.Group } {
  const earGroup = new THREE.Group();
  const yJoint = 0.205;
  const wJoint = 0.096;
  const dJoint = 0.054;
  const rCap = dJoint;
  const wIn = 0.072;
  const zFront = 0.063;

  // 1. Lower outer segment: full-width plush shaft topped by circular-YZ joint ball at yJoint
  const lowerOuterGeo = new THREE.CapsuleGeometry(1, 2, 14, 24);
  const loPos = lowerOuterGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < loPos.count; i++) {
    const vx = loPos.getX(i);
    const vy = loPos.getY(i);
    const vz = loPos.getZ(i);
    if (vy <= 1) {
      const t = (vy + 2) / 3; // [0, 1] from skull root (-0.05) to joint (yJoint)
      const flare = 1 + 0.05 * (1 - t) * (1 - t); // C1 smooth zero-slope match at t = 1
      const dFlare = 1 + 0.04 * (1 - t) * (1 - t);
      loPos.setXYZ(
        i,
        vx * wJoint * flare,
        -0.05 + t * (yJoint + 0.05),
        vz * dJoint * dFlare
      );
    } else {
      const du = vy - 1; // (0, 1] concentric circular-YZ ball cap
      loPos.setXYZ(i, vx * wJoint, yJoint + du * rCap, vz * dJoint);
    }
  }
  lowerOuterGeo.computeVertexNormals();
  const lowerOuter = new THREE.Mesh(lowerOuterGeo, outerMat);
  lowerOuter.castShadow = true;
  lowerOuter.receiveShadow = true;
  earGroup.add(lowerOuter);

  // 2. Lower inner lining: concentric circular-YZ front shell centered on z = 0
  const lowerInnerGeo = new THREE.CapsuleGeometry(1, 2, 12, 22);
  const liPos = lowerInnerGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < liPos.count; i++) {
    const vx = liPos.getX(i);
    const vy = liPos.getY(i);
    const vz = liPos.getZ(i);
    if (vy <= 1) {
      const t = (vy + 2) / 3;
      const baseTaper = 0.72 + 0.28 * Math.sin(Math.min(1, t * 1.45) * Math.PI * 0.5);
      const sy = 0.02 + t * (yJoint - 0.02);
      const sz = vz > 0 ? vz * zFront * (0.94 + 0.06 * t) : vz * 0.008;
      liPos.setXYZ(i, vx * wIn * baseTaper, sy, sz);
    } else {
      const du = vy - 1;
      const sz = vz > 0 ? vz * zFront : vz * 0.008;
      liPos.setXYZ(i, vx * wIn, yJoint + du * zFront, sz);
    }
  }
  lowerInnerGeo.computeVertexNormals();
  const lowerInner = new THREE.Mesh(lowerInnerGeo, innerMat);
  earGroup.add(lowerInner);

  // 3. Upper floppy ear tip group pivoted directly at the concentric joint center
  const tipGroup = new THREE.Group();
  tipGroup.position.set(0, yJoint, 0);
  tipGroup.rotation.set(tipRotX, 0, tipRotZ);
  tipGroup.userData.baseRotX = tipRotX;
  tipGroup.userData.baseRotZ = tipRotZ;
  earGroup.add(tipGroup);

  const upperOuterGeo = new THREE.CapsuleGeometry(1, 2, 14, 24);
  const uoPos = upperOuterGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < uoPos.count; i++) {
    const vx = uoPos.getX(i);
    const vy = uoPos.getY(i);
    const vz = uoPos.getZ(i);
    if (vy < -1) {
      // Concentric bottom socket cap (0.995 scale prevents co-spherical z-fighting)
      const du = vy + 1; // [-1, 0)
      uoPos.setXYZ(i, vx * wJoint * 0.995, du * rCap * 0.995, vz * dJoint * 0.995);
    } else if (vy <= 1) {
      // Plump spoon-paddle floppy lobe shaft
      const s = (vy + 1) * 0.5; // [0, 1]
      const swell = 0.995 + 0.09 * Math.sin(s * Math.PI);
      uoPos.setXYZ(
        i,
        vx * wJoint * swell,
        s * 0.165,
        vz * dJoint * (0.995 - 0.08 * s)
      );
    } else {
      // Soft wide rounded plush ear tip
      const du = vy - 1; // (0, 1]
      uoPos.setXYZ(
        i,
        vx * wJoint * 0.995,
        0.165 + du * 0.077,
        vz * dJoint * 0.915
      );
    }
  }
  upperOuterGeo.computeVertexNormals();
  const upperOuter = new THREE.Mesh(upperOuterGeo, outerMat);
  upperOuter.castShadow = true;
  upperOuter.receiveShadow = true;
  tipGroup.add(upperOuter);

  const upperInnerGeo = new THREE.CapsuleGeometry(1, 2, 12, 22);
  const uiPos = upperInnerGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < uiPos.count; i++) {
    const vx = uiPos.getX(i);
    const vy = uiPos.getY(i);
    const vz = uiPos.getZ(i);
    if (vy < -1) {
      const du = vy + 1;
      const sz = vz > 0 ? vz * zFront * 0.994 : vz * 0.008;
      uiPos.setXYZ(i, vx * wIn * 0.994, du * zFront * 0.994, sz);
    } else if (vy <= 1) {
      const s = (vy + 1) * 0.5;
      const swell = 0.994 + 0.08 * Math.sin(s * Math.PI);
      const zDepth = zFront * (0.994 - 0.09 * s);
      const sz = vz > 0 ? vz * zDepth : vz * 0.008;
      uiPos.setXYZ(i, vx * wIn * swell, s * 0.142, sz);
    } else {
      // Rounded inner lining tip leaving a plush pink border around the outer ear tip
      const du = vy - 1;
      const zDepth = zFront * 0.904;
      const sz = vz > 0 ? vz * zDepth : vz * 0.008;
      uiPos.setXYZ(i, vx * wIn * 0.994, 0.142 + du * 0.052, sz);
    }
  }
  upperInnerGeo.computeVertexNormals();
  const upperInner = new THREE.Mesh(upperInnerGeo, innerMat);
  tipGroup.add(upperInner);

  return { earGroup, tipGroup };
}

export class AnimalMeshFactory {
  public createRig(
    id: string,
    animal: AnimalId,
    displayName: string,
    playerColor: string,
    showHud = true,
    accessory: AccessoryId = 'none',
    customLoader?: CustomModelLoader
  ): AnimalRig {
    const meta = ANIMALS[animal];
    const primary = plushMat(meta.primaryColor);
    const secondary = plushMat(meta.secondaryColor);
    const accent = plushMat(meta.accentColor);
    const pawPadMat = plushMat('#ff8fab', 0.84);
    const isCroc = animal === 'croc';

    const root = new THREE.Group();
    const bodyPivot = new THREE.Group();
    bodyPivot.position.set(0, -0.06, 0);
    root.add(bodyPivot);

    const proceduralParts: THREE.Object3D[] = [];

    // Seamless sculpted pear-teardrop plush torso
    const torso = new THREE.Mesh(makeSculptedTorsoGeometry(), primary);
    torso.castShadow = true;
    torso.receiveShadow = true;
    bodyPivot.add(torso);
    proceduralParts.push(torso);

    // Conforming plush belly patch + soft downy chest ruff
    const bellyColor = animal === 'panda' ? meta.primaryColor : meta.secondaryColor;
    const bellyMat = plushMat(bellyColor);
    if (animal !== 'panda') {
      const belly = new THREE.Mesh(makeConformingBellyGeometry(), bellyMat);
      belly.receiveShadow = true;
      bodyPivot.add(belly);
      proceduralParts.push(belly);
    }

    // Layered soft chest fur tuft
    const chestRuff = new THREE.Group();
    const mainTuft = new THREE.Mesh(new THREE.SphereGeometry(0.115, 14, 12), bellyMat);
    mainTuft.scale.set(1.22, 0.86, 0.58);
    mainTuft.position.set(0, 0.175, 0.31);
    chestRuff.add(mainTuft);
    for (const side of [-1, 1]) {
      const subTuft = new THREE.Mesh(new THREE.SphereGeometry(0.082, 10, 10), bellyMat);
      subTuft.scale.set(1.05, 0.78, 0.52);
      subTuft.position.set(side * 0.088, 0.19, 0.295);
      subTuft.rotation.z = side * -0.28;
      chestRuff.add(subTuft);
    }
    bodyPivot.add(chestRuff);
    proceduralParts.push(chestRuff);

    // Seamless Panda charcoal plush shoulder bolero
    if (animal === 'panda') {
      const bolero = new THREE.Mesh(makePandaBoleroGeometry(), secondary);
      bolero.castShadow = true;
      bolero.receiveShadow = true;
      bodyPivot.add(bolero);
      proceduralParts.push(bolero);
    }

    // Sculpted chubby baby-cheek plush head
    const headPivot = new THREE.Group();
    headPivot.position.set(0, 0.44, 0.04);
    bodyPivot.add(headPivot);
    proceduralParts.push(headPivot);

    const headMat = animal === 'panda' ? plushMat(meta.primaryColor) : primary;
    const head = new THREE.Mesh(makeSculptedHeadGeometry(isCroc), headMat);
    head.castShadow = true;
    head.receiveShadow = true;
    headPivot.add(head);

    // Soft airbrushed radial-gradient rosy cheek blush decals hugging the sculpted cheeks
    const blushDecalMat = new THREE.MeshBasicMaterial({
      map: getBlushTexture(),
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
    });
    for (const side of [-1, 1]) {
      const blushGeo = makeHeadConformPatchGeometry(
        side * (isCroc ? 0.58 : 0.56),
        isCroc ? -0.05 : -0.17,
        0.19,
        0.14,
        0,
        0.005,
        isCroc
      );
      const blushMesh = new THREE.Mesh(blushGeo, blushDecalMat);
      blushMesh.renderOrder = 4;
      headPivot.add(blushMesh);
    }

    // Soulful Pixar / Party Animals acrylic eyes, 3-point catchlights, lashes, eyelids & brows
    const browColor =
      animal === 'panda'
        ? ANIMALS.panda.secondaryColor
        : animal === 'corgi'
        ? '#fff5e4'
        : animal === 'cat'
        ? '#c86d3b'
        : meta.primaryColor;
    const { awakeEyes, koEyes, leftEyelid, rightEyelid, leftBrow, rightBrow } = this.buildEyes(
      headPivot,
      animal,
      headMat,
      plushMat(browColor)
    );

    // Plush arms & weapon mount
    const armMat = animal === 'panda' ? secondary : primary;
    const { leftArmPivot, rightArmPivot, leftArmLimb, rightArmLimb, weaponMount } = this.buildArms(
      bodyPivot,
      animal,
      armMat,
      secondary,
      pawPadMat
    );
    proceduralParts.push(leftArmPivot, rightArmPivot);

    // Plush legs & feet with sculpted toe-beans / scalloped webbed feet
    const legMat = animal === 'panda' ? secondary : animal === 'duck' ? accent : primary;
    const footMat =
      animal === 'duck' ? accent : animal === 'corgi' || animal === 'cat' || animal === 'bunny' ? secondary : legMat;
    const { leftLegPivot, rightLegPivot } = this.buildLegs(
      bodyPivot,
      animal,
      legMat,
      footMat,
      pawPadMat
    );
    proceduralParts.push(leftLegPivot, rightLegPivot);

    // Tail pivot
    const tailPivot = new THREE.Group();
    tailPivot.position.set(0, -0.15, -0.35);
    bodyPivot.add(tailPivot);
    proceduralParts.push(tailPivot);

    const {
      earLeftPivot,
      earRightPivot,
      baseEarRotX,
      baseEarRotZ,
      builtInCollar,
      headTuftGroup,
    } = this.addSpeciesDetails(animal, bodyPivot, headPivot, tailPivot, primary, secondary, accent);

    const { accessoryNodes, scarfTailPivot, capePivot } = this.buildAccessories(
      animal,
      headPivot,
      bodyPivot
    );

    const crownMesh = this.buildCrown();
    crownMesh.position.set(0, 0.44, 0);
    crownMesh.visible = false;
    headPivot.add(crownMesh);

    const dizzyRing = this.buildDizzyRing();
    dizzyRing.position.set(0, 1.02, 0);
    dizzyRing.visible = false;
    root.add(dizzyRing);

    const powerAura = this.buildPowerAura();
    powerAura.position.set(0, -0.2, 0);
    powerAura.visible = false;
    root.add(powerAura);

    // Soft radial contact shadow & local player floor ring
    const shadowGeo = new THREE.PlaneGeometry(1.22, 1.22);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: getShadowTexture(),
      transparent: true,
      opacity: 0.46,
      depthWrite: false,
    });
    const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
    contactShadow.position.set(0, -0.52, 0);
    contactShadow.renderOrder = 2;
    contactShadow.visible = showHud;
    root.add(contactShadow);

    const localRingGeo = new THREE.RingGeometry(0.56, 0.69, 28);
    localRingGeo.rotateX(-Math.PI / 2);
    const localRingMat = new THREE.MeshBasicMaterial({
      color: 0x38e8ff,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const localRing = new THREE.Mesh(localRingGeo, localRingMat);
    localRing.position.set(0, -0.51, 0);
    localRing.renderOrder = 3;
    localRing.visible = false;
    root.add(localRing);

    const customModelContainer = new THREE.Group();
    customModelContainer.visible = false;
    bodyPivot.add(customModelContainer);

    const nameCanvas = document.createElement('canvas');
    nameCanvas.width = 256;
    nameCanvas.height = 84;
    const nameCtx = nameCanvas.getContext('2d')!;
    const nameTexture = new THREE.CanvasTexture(nameCanvas);
    nameTexture.colorSpace = THREE.SRGBColorSpace;
    const spriteMat = new THREE.SpriteMaterial({
      map: nameTexture,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    });
    const nameSprite = new THREE.Sprite(spriteMat);
    nameSprite.scale.set(1.85, 0.61, 1);
    nameSprite.position.set(0, 1.28, 0);
    nameSprite.renderOrder = 20;
    nameSprite.visible = showHud;
    root.add(nameSprite);

    const rig: AnimalRig = {
      id,
      animal,
      accessory: 'none',
      root,
      bodyPivot,
      headPivot,
      leftArmPivot,
      rightArmPivot,
      leftArmLimb,
      rightArmLimb,
      leftLegPivot,
      rightLegPivot,
      tailPivot,
      earLeftPivot,
      earRightPivot,
      headTuftGroup,
      weaponMount,
      weaponCache: new Map(),
      weaponHandles: new Map(),
      activeWeapon: null,
      awakeEyes,
      koEyes,
      leftEyelid,
      rightEyelid,
      leftBrow,
      rightBrow,
      dizzyRing,
      powerAura,
      crownMesh,
      contactShadow,
      localRing,
      nameSprite,
      nameCanvas,
      nameCtx,
      nameTexture,
      lastHudKey: '',
      builtInCollar,
      accessoryNodes,
      scarfTailPivot,
      capePivot,
      proceduralParts,
      customModelContainer,
      customMixer: null,
      hasCustomModel: false,
      earAngle: 0,
      earVel: 0,
      squash: 0,
      squashVel: 0,
      wasGrounded: true,
      walkPhase: 0,
      blinkOffset: Math.random() * 3.5,
      baseEarRotX,
      baseEarRotZ,
      curBodyY: -0.06,
      curBodyRotX: 0,
      curBodyRotY: 0,
      curBodyRotZ: 0,
      curHeadRotX: 0,
      curHeadRotY: 0,
      curHeadRotZ: 0,
      curHeadScaleX: 1,
      curHeadScaleY: 1,
      curHeadScaleZ: 1,
      curLArmX: 0,
      curLArmZ: 0.24,
      curRArmX: 0,
      curRArmZ: -0.24,
      curLArmPosX: -0.355,
      curLArmPosY: 0.12,
      curLArmPosZ: 0.02,
      curLArmScaleY: 1,
      curRArmPosX: 0.355,
      curRArmPosY: 0.12,
      curRArmPosZ: 0.02,
      curRArmScaleY: 1,
      curMountPosX: 0.025,
      curMountPosY: -0.22,
      curMountPosZ: 0.055,
      curMountRotX: 0,
      curMountRotY: 0,
      curMountRotZ: 0,
      curLLegX: 0,
      curRLegX: 0,
      curTailX: 0.25,
      curTailY: 0,
      curScarfX: 0.16,
      curScarfZ: 0,
      curCapeX: 0.12,
      curCapeZ: 0,
      koRollAngle: 0,
      koPitchAngle: 0,
      koBounceTimer: 0,
      wasKoGrounded: true,
      prevVx: 0,
      prevVy: 0,
      prevVz: 0,
      prevHp: -1,
      prevPowerTimer: 0,
      prevAction: 'idle',
      prevActionTimer: 0,
      prevWeaponType: null,
      punchVariant: 'jab',
      punchDuration: 0.26,
      bellyFlopTimer: 0,
      candyChompTimer: 0,
    };

    this.setRigAccessory(rig, accessory);
    if (customLoader) {
      this.applyCustomModel(rig, customLoader);
    }

    if (showHud) {
      this.redrawHudSprite(rig, displayName, playerColor, 1, 0, false);
    }

    return rig;
  }

  public setRigAccessory(rig: AnimalRig, accessory: AccessoryId): void {
    rig.accessory = accessory;

    for (const [key, node] of Object.entries(rig.accessoryNodes)) {
      node.visible = key === accessory;
    }

    if (rig.builtInCollar) {
      rig.builtInCollar.visible = accessory !== 'scarf';
    }

    if (rig.headTuftGroup) {
      rig.headTuftGroup.visible = accessory !== 'beanie';
    }

    rig.crownMesh.position.y = accessory === 'beanie' ? 0.57 : 0.44;
  }

  public applyCustomModel(rig: AnimalRig, customLoader: CustomModelLoader): void {
    const inst = customLoader.instantiate(rig.animal);
    if (rig.customMixer) {
      rig.customMixer.stopAllAction();
      rig.customMixer = null;
    }
    rig.customModelContainer.clear();

    if (!inst) {
      rig.hasCustomModel = false;
      rig.customModelContainer.visible = false;
      for (const part of rig.proceduralParts) part.visible = true;
      this.setRigAccessory(rig, rig.accessory);
      if (rig.weaponMount.parent !== rig.rightArmPivot) {
        rig.rightArmPivot.add(rig.weaponMount);
        rig.weaponMount.position.set(0.025, -0.22, 0.055);
        rig.weaponMount.rotation.set(0, 0, 0);
      }
      return;
    }

    rig.hasCustomModel = true;
    rig.customModelContainer.add(inst.group);
    rig.customModelContainer.visible = true;
    rig.customMixer = inst.mixer;

    for (const part of rig.proceduralParts) part.visible = false;
    for (const node of Object.values(rig.accessoryNodes)) {
      node.visible = false;
    }
    if (rig.weaponMount.parent !== rig.bodyPivot) {
      rig.bodyPivot.add(rig.weaponMount);
      rig.weaponMount.position.set(0.42, -0.04, 0.25);
      rig.weaponMount.rotation.set(0, 0, 0);
    }
  }

  public updateRigShadow(
    rig: AnimalRig,
    groundY: number | null,
    currentY: number,
    isLocalPlayer = false,
    time = 0
  ): void {
    if (!rig.root.visible) {
      rig.contactShadow.visible = false;
      rig.localRing.visible = false;
      return;
    }

    if (groundY === null) {
      rig.contactShadow.visible = false;
      if (isLocalPlayer) {
        rig.localRing.visible = true;
        rig.localRing.position.y = -0.5;
        const pulse = 0.94 + Math.sin(time * 6) * 0.06;
        rig.localRing.scale.setScalar(pulse);
      } else {
        rig.localRing.visible = false;
      }
      return;
    }

    const heightAbove = Math.max(0, currentY - groundY - 0.55);
    const localSurfaceY = groundY - currentY;

    rig.contactShadow.visible = heightAbove < 6.5;
    if (rig.contactShadow.visible) {
      rig.contactShadow.position.y = localSurfaceY + 0.022;
      const scale = THREE.MathUtils.clamp(1 - heightAbove * 0.11, 0.36, 1.0);
      rig.contactShadow.scale.setScalar(scale);
      const mat = rig.contactShadow.material as THREE.MeshBasicMaterial;
      mat.opacity = 0.46 * THREE.MathUtils.clamp(1 - heightAbove * 0.15, 0.12, 1.0);
    }

    if (isLocalPlayer) {
      rig.localRing.visible = true;
      rig.localRing.position.y = localSurfaceY + 0.03;
      const pulse = 0.95 + Math.sin(time * 5.5) * 0.06;
      rig.localRing.scale.setScalar(pulse);
    } else {
      rig.localRing.visible = false;
    }
  }

  public updateRig(
    rig: AnimalRig,
    snapshot: FighterSnapshot,
    dt: number,
    time: number,
    options?: RigUpdateOptions
  ): void {
    const pos = options?.renderPos;
    if (pos) {
      rig.root.position.copy(pos);
    } else {
      rig.root.position.set(snapshot.x, snapshot.y, snapshot.z);
    }

    const visible = snapshot.alive || snapshot.action !== 'eliminated';
    rig.root.visible = visible;
    if (!visible) return;

    const facing = options?.renderFacing ?? snapshot.facing;
    rig.root.rotation.y = facing + snapshot.spinY;

    const desiredAcc = snapshot.accessory ?? 'none';
    if (!rig.hasCustomModel && rig.accessory !== desiredAcc) {
      this.setRigAccessory(rig, desiredAcc);
    }

    if (rig.customMixer) {
      rig.customMixer.update(dt);
    }

    if (rig.wasGrounded && !snapshot.grounded && snapshot.vy > 3.5) {
      rig.squash = 0.24;
    } else if (!rig.wasGrounded && snapshot.grounded) {
      rig.squash = -0.26;
    }
    rig.wasGrounded = snapshot.grounded;

    // Impact squash-and-stretch on sudden knockback spikes or sudden high-speed launch
    if (rig.prevHp >= 0 && snapshot.alive) {
      const dv = Math.hypot(
        snapshot.vx - rig.prevVx,
        snapshot.vy - rig.prevVy,
        snapshot.vz - rig.prevVz
      );
      const hpDrop = rig.prevHp - snapshot.hp;
      if (dv > 5.5 || hpDrop > 6) {
        rig.squash = -Math.min(0.38, 0.19 + dv * 0.015);
      } else if (
        !snapshot.grounded &&
        Math.hypot(snapshot.vx, snapshot.vy, snapshot.vz) > 10.5 &&
        rig.squash < 0.12
      ) {
        rig.squash = 0.12;
      }
    }

    // Candy pickup cheerful chomp detection
    if (rig.prevHp >= 0 && snapshot.powerTimer > rig.prevPowerTimer + 0.5) {
      rig.candyChompTimer = 0.48;
      rig.squash = 0.22;
    }
    if (rig.candyChompTimer > 0) {
      rig.candyChompTimer = Math.max(0, rig.candyChompTimer - dt);
    }

    // Latch punch combo variant & throw follow-through
    if (
      snapshot.action === 'punch' &&
      (rig.prevAction !== 'punch' || snapshot.actionTimer > rig.prevActionTimer + 0.08)
    ) {
      if (rig.prevAction === 'carrying' || rig.prevWeaponType === 'bomb') {
        rig.punchVariant = 'throw';
        rig.punchDuration = snapshot.actionTimer > 0.225 ? 0.24 : 0.22;
      } else if (!snapshot.weaponType && snapshot.actionTimer > 0.265) {
        rig.punchVariant = 'haymaker';
        rig.punchDuration = 0.34;
      } else if (!snapshot.weaponType && snapshot.punchHand === 'right') {
        rig.punchVariant = 'hook';
        rig.punchDuration = 0.26;
      } else {
        rig.punchVariant = 'jab';
        rig.punchDuration = 0.26;
      }
    }

    // Comedic belly-flop recovery when dropkick lands early
    if (rig.prevAction === 'dropkick' && snapshot.action !== 'dropkick' && snapshot.grounded) {
      rig.bellyFlopTimer = 0.2;
      rig.squash = -0.28;
    }
    if (rig.bellyFlopTimer > 0) {
      rig.bellyFlopTimer = Math.max(0, rig.bellyFlopTimer - dt);
    }

    // Normalize bodyRotY after 360° haymaker spin so we never unwind backward
    if (snapshot.action !== 'punch' || rig.punchVariant !== 'haymaker') {
      rig.curBodyRotY = Math.atan2(Math.sin(rig.curBodyRotY), Math.cos(rig.curBodyRotY));
    }

    const squashForce = -rig.squash * 120 - rig.squashVel * 14;
    rig.squashVel += squashForce * dt;
    rig.squash += rig.squashVel * dt;
    const sy = 1 + rig.squash;
    const sxz = 1 / Math.sqrt(Math.max(0.65, sy));

    const isCarried = snapshot.grabbedById !== null;
    let earTarget = THREE.MathUtils.clamp(-snapshot.vy * 0.045, -0.45, 0.45);
    if (isCarried) earTarget += 0.45;
    const earAccel = (earTarget - rig.earAngle) * 85 - rig.earVel * 9.5;
    rig.earVel += earAccel * dt;
    rig.earAngle += rig.earVel * dt;

    this.syncEquippedWeapon(rig, snapshot.weaponType);

    // Animate held bomb spark & pulsing red fuse warning
    if (snapshot.weaponType === 'bomb') {
      const bombHandle = rig.weaponHandles.get('bomb');
      if (bombHandle) {
        const urgency = options?.heldBombUrgency ?? 0.25;
        const flashFreq = 7 + urgency * 24;
        const flash = 0.5 + 0.5 * Math.sin(time * flashFreq);
        if (bombHandle.bombBodyMat) {
          bombHandle.bombBodyMat.emissive.setHex(0xff2a2a);
          bombHandle.bombBodyMat.emissiveIntensity = flash * (0.45 + urgency * 1.1);
        }
        if (bombHandle.fuseSpark) {
          bombHandle.fuseSpark.visible = true;
          bombHandle.fuseSpark.scale.setScalar(0.85 + flash * (0.55 + urgency * 0.65));
          bombHandle.fuseSpark.rotation.y = time * (10 + urgency * 12);
          bombHandle.fuseSpark.rotation.z = time * 9;
        }
      }
    }

    const isKo = snapshot.action === 'ko';
    rig.awakeEyes.visible = !isKo;
    rig.koEyes.visible = isKo;

    this.updateFacialExpressions(
      rig,
      time,
      snapshot.action,
      snapshot.emote,
      snapshot.weaponType === 'bomb',
      rig.candyChompTimer > 0
    );

    rig.dizzyRing.visible = isKo;
    if (isKo) {
      rig.dizzyRing.rotation.y = time * 4.5;
      rig.dizzyRing.position.y = 0.74 + Math.sin(time * 6) * 0.05;
    }

    const hasPower = snapshot.powerTimer > 0;
    const isInvuln = snapshot.invulnTimer > 0;
    rig.powerAura.visible = hasPower || isInvuln;
    if (rig.powerAura.visible) {
      rig.powerAura.rotation.y = time * (hasPower ? 3.8 : 2.6);
      const pulse = hasPower
        ? 1 + Math.sin(time * 10) * 0.09
        : 0.92 + Math.sin(time * 22) * 0.07;
      rig.powerAura.scale.set(pulse, 1, pulse);
      const ring = rig.powerAura.children[0] as THREE.Mesh | undefined;
      if (ring) {
        const rMat = ring.material as THREE.MeshBasicMaterial;
        rMat.color.setHex(hasPower ? 0xffd13b : 0x9bf6ff);
        rMat.opacity = hasPower ? 0.78 : 0.42 + Math.sin(time * 22) * 0.22;
      }
      for (let i = 1; i < rig.powerAura.children.length; i++) {
        rig.powerAura.children[i].visible = hasPower;
      }
    }

    rig.crownMesh.visible = !rig.hasCustomModel && Boolean(options?.isLeader && snapshot.score > 0);
    rig.localRing.visible = Boolean(options?.isLocalPlayer && snapshot.alive);

    const horizSpeed = Math.hypot(snapshot.vx, snapshot.vz);
    const isMoving = horizSpeed > 0.65;
    if (isMoving && snapshot.grounded) {
      rig.walkPhase += dt * (5.5 + horizSpeed * 1.12);
    }

    if (snapshot.action !== 'ko') {
      rig.koRollAngle = dampVal(rig.koRollAngle, 0, 12, dt);
      rig.koPitchAngle = dampVal(rig.koPitchAngle, 0, 12, dt);
      rig.koBounceTimer = 0;
      rig.wasKoGrounded = snapshot.grounded;
    }

    let bodyPosY = -0.06;
    let bodyRotX = snapshot.tiltX;
    let bodyRotZ = snapshot.tiltZ;
    let bodyRotY = 0;
    let headRotX = 0;
    let headRotY = 0;
    let headRotZ = 0;
    let headScaleX = 1;
    let headScaleY = 1;
    let headScaleZ = 1;
    let lArmX = 0;
    let lArmZ = 0.24;
    let rArmX = 0;
    let rArmZ = -0.24;
    let lArmPosX = -0.355;
    let lArmPosY = 0.12;
    let lArmPosZ = 0.02;
    let lArmScaleY = 1;
    let rArmPosX = 0.355;
    let rArmPosY = 0.12;
    let rArmPosZ = 0.02;
    let rArmScaleY = 1;
    let mountPosX = 0.025;
    let mountPosY = -0.22;
    let mountPosZ = 0.055;
    let mountRotX = 0;
    let mountRotY = 0;
    let mountRotZ = 0;
    let lLegX = 0;
    let rLegX = 0;
    let tailX = 0.25;
    let tailY = Math.sin(time * 5.2) * 0.28;

    const swing = Math.sin(rig.walkPhase);

    if (isCarried) {
      if (isKo) {
        // Hilarious rapid-kicking dangling KO ragdoll held overhead
        bodyPosY = 0.02;
        bodyRotX = 0.95 + Math.sin(time * 9) * 0.22;
        bodyRotZ = Math.sin(time * 12) * 0.34;
        headRotX = -0.45;
        headRotZ = Math.cos(time * 11) * 0.3;
        lArmZ = -1.15 - Math.sin(time * 18) * 0.42;
        rArmZ = 1.15 + Math.cos(time * 18) * 0.42;
        lArmX = -0.55 + Math.sin(time * 15) * 0.35;
        rArmX = -0.55 + Math.cos(time * 15) * 0.35;
        lLegX = Math.sin(time * 26) * 0.9;
        rLegX = -Math.sin(time * 26) * 0.9;
        tailY = Math.sin(time * 16) * 0.55;
      } else {
        // Awake fighter struggling frantically while grappled
        bodyPosY = -0.04;
        bodyRotX = -0.22;
        bodyRotZ = Math.sin(time * 15) * 0.22;
        headRotX = -0.28;
        headRotZ = Math.sin(time * 16) * 0.22;
        lArmZ = -1.05 - Math.sin(time * 18) * 0.38;
        rArmZ = 1.05 + Math.cos(time * 18) * 0.38;
        lArmX = -0.6 + Math.sin(time * 14) * 0.35;
        rArmX = -0.6 + Math.cos(time * 14) * 0.35;
        lLegX = Math.sin(time * 24) * 0.8;
        rLegX = -Math.sin(time * 24) * 0.8;
        tailY = Math.sin(time * 14) * 0.5;
      }
    } else {
      const weapon = snapshot.weaponType;

      switch (snapshot.action) {
        case 'idle': {
          const breathe = Math.sin(time * 3.2) * 0.025;
          bodyPosY = -0.06 + breathe;
          lArmX = Math.sin(time * 2.4) * 0.08;
          rArmX = -Math.sin(time * 2.4) * 0.08;
          headRotZ = Math.sin(time * 1.6) * 0.05;
          break;
        }

        case 'run': {
          const waddle = Math.sin(rig.walkPhase);
          const isSprinting = horizSpeed > 6.5 && snapshot.grounded;
          bodyPosY = -0.06 + Math.abs(waddle) * (isSprinting ? 0.105 : 0.085);
          bodyRotZ += waddle * (isSprinting ? 0.15 : 0.12);
          bodyRotX += weapon === 'mallet' ? -0.14 : isSprinting ? 0.26 : 0.12;
          lLegX = waddle * (isSprinting ? 0.88 : 0.74);
          rLegX = -waddle * (isSprinting ? 0.88 : 0.74);
          lArmX = -waddle * (isSprinting ? 0.82 : 0.68);
          rArmX = waddle * (isSprinting ? 0.82 : 0.68);
          tailY = Math.sin(rig.walkPhase * 1.3) * 0.45;
          break;
        }

        case 'jump': {
          if (!snapshot.grounded && snapshot.vy < -2.5) {
            lArmZ = -1.15 - Math.sin(time * 18) * 0.45;
            rArmZ = 1.15 + Math.cos(time * 18) * 0.45;
            lArmX = Math.sin(time * 16) * 0.75;
            rArmX = -Math.sin(time * 16) * 0.75;
            lLegX = Math.sin(time * 20) * 0.75;
            rLegX = -Math.sin(time * 20) * 0.75;
            headRotX = -0.22;
          } else {
            lArmZ = -0.82;
            rArmZ = 0.82;
            lArmX = -0.45;
            rArmX = -0.45;
            lLegX = -0.35;
            rLegX = 0.38;
            headRotX = -0.15;
          }
          break;
        }

        case 'punch': {
          const progress = 1 - THREE.MathUtils.clamp(snapshot.actionTimer / rig.punchDuration, 0, 1);

          if (rig.punchVariant === 'throw') {
            // Crisp two-handed forward lob / carry throw follow-through
            if (progress < 0.42) {
              const u = progress / 0.42;
              lArmX = THREE.MathUtils.lerp(-2.35, -0.68, u);
              rArmX = THREE.MathUtils.lerp(-2.35, -0.68, u);
              lArmZ = THREE.MathUtils.lerp(0.2, 0.16, u);
              rArmZ = THREE.MathUtils.lerp(-0.2, -0.16, u);
              bodyRotX += THREE.MathUtils.lerp(-0.1, 0.38, u);
              bodyPosY = THREE.MathUtils.lerp(-0.04, -0.1, u);
            } else {
              const u = (progress - 0.42) / 0.58;
              lArmX = THREE.MathUtils.lerp(-0.68, -0.12, u);
              rArmX = THREE.MathUtils.lerp(-0.68, -0.12, u);
              lArmZ = THREE.MathUtils.lerp(0.16, 0.24, u);
              rArmZ = THREE.MathUtils.lerp(-0.16, -0.24, u);
              bodyRotX += THREE.MathUtils.lerp(0.38, 0.05, u);
            }
          } else if (weapon === 'pan') {
            // High overhead wind-up -> crisp flat-face downward BONK slam + torso dip
            const dur = 0.28;
            const p = 1 - THREE.MathUtils.clamp(snapshot.actionTimer / dur, 0, 1);
            if (p < 0.34) {
              const u = p / 0.34;
              rArmX = THREE.MathUtils.lerp(-0.64, -2.72, u);
              rArmZ = THREE.MathUtils.lerp(0.16, 0.34, u);
              lArmX = THREE.MathUtils.lerp(0, 0.5, u);
              lArmZ = -0.28;
              bodyRotY = THREE.MathUtils.lerp(0, -0.38, u);
              bodyRotX += -0.18 * u;
              mountRotX = THREE.MathUtils.lerp(-0.42, -0.25, u);
            } else if (p < 0.68) {
              const u = (p - 0.34) / 0.34;
              rArmX = THREE.MathUtils.lerp(-2.72, -0.28, u);
              rArmZ = THREE.MathUtils.lerp(0.34, -0.1, u);
              lArmX = THREE.MathUtils.lerp(0.5, 0.25, u);
              lArmZ = -0.35;
              bodyRotY = THREE.MathUtils.lerp(-0.38, 0.28, u);
              bodyRotX += THREE.MathUtils.lerp(-0.18, 0.46, u);
              bodyPosY = THREE.MathUtils.lerp(-0.06, -0.14, u);
              mountRotX = THREE.MathUtils.lerp(-0.25, -0.18, u);
            } else {
              const u = (p - 0.68) / 0.32;
              rArmX = THREE.MathUtils.lerp(-0.28, -0.64, u);
              rArmZ = THREE.MathUtils.lerp(-0.1, 0.16, u);
              lArmX = THREE.MathUtils.lerp(0.25, 0, u);
              lArmZ = THREE.MathUtils.lerp(-0.35, -0.12, u);
              bodyRotY = THREE.MathUtils.lerp(0.28, 0, u);
              bodyRotX += THREE.MathUtils.lerp(0.46, 0.06, u);
              bodyPosY = THREE.MathUtils.lerp(-0.14, -0.06, u);
              mountRotX = THREE.MathUtils.lerp(-0.18, -0.42, u);
            }
          } else if (weapon === 'bat') {
            // Wide ~200° horizontal homerun baseball sweep with full hip/shoulder twist
            const dur = 0.3;
            const p = 1 - THREE.MathUtils.clamp(snapshot.actionTimer / dur, 0, 1);
            lArmPosX = -0.15;
            lArmPosZ = 0.24;
            rArmPosX = 0.3;
            rArmPosZ = 0.14;
            if (p < 0.22) {
              const u = p / 0.22;
              bodyRotY = THREE.MathUtils.lerp(-0.48, -0.95, u);
              headRotY = THREE.MathUtils.lerp(0.38, 0.72, u);
              rArmX = THREE.MathUtils.lerp(-1.32, -1.52, u);
              rArmZ = THREE.MathUtils.lerp(-0.5, 0.12, u);
              lArmX = THREE.MathUtils.lerp(-1.32, -1.42, u);
              lArmZ = THREE.MathUtils.lerp(0.98, 0.84, u);
              mountRotX = THREE.MathUtils.lerp(0.32, 0.55, u);
              mountRotY = THREE.MathUtils.lerp(0.45, 0.72, u);
            } else if (p < 0.68) {
              const u = (p - 0.22) / 0.46;
              bodyRotY = THREE.MathUtils.lerp(-0.95, 1.42, u);
              headRotY = THREE.MathUtils.lerp(0.72, -0.85, u);
              bodyRotX += 0.18 * Math.sin(u * Math.PI);
              rArmX = THREE.MathUtils.lerp(-1.52, -1.48, u);
              rArmZ = THREE.MathUtils.lerp(0.12, -0.78, u);
              lArmX = THREE.MathUtils.lerp(-1.42, -1.45, u);
              lArmZ = THREE.MathUtils.lerp(0.84, 1.18, u);
              mountRotX = THREE.MathUtils.lerp(0.55, 1.18, Math.min(1, u * 1.4));
              mountRotY = THREE.MathUtils.lerp(0.72, -0.62, u);
              mountRotZ = THREE.MathUtils.lerp(0, -0.35, u);
            } else {
              const u = (p - 0.68) / 0.32;
              bodyRotY = THREE.MathUtils.lerp(1.42, -0.48, u);
              headRotY = THREE.MathUtils.lerp(-0.85, 0.38, u);
              rArmX = THREE.MathUtils.lerp(-1.48, -1.32, u);
              rArmZ = THREE.MathUtils.lerp(-0.78, -0.5, u);
              lArmX = THREE.MathUtils.lerp(-1.45, -1.32, u);
              lArmZ = THREE.MathUtils.lerp(1.18, 0.98, u);
              mountRotX = THREE.MathUtils.lerp(1.18, 0.32, u);
              mountRotY = THREE.MathUtils.lerp(-0.62, 0.45, u);
              mountRotZ = THREE.MathUtils.lerp(-0.35, 0, u);
            }
          } else if (weapon === 'mallet') {
            // Dramatic overhead double-arm ground-pound smash
            const dur = 0.34;
            const p = 1 - THREE.MathUtils.clamp(snapshot.actionTimer / dur, 0, 1);
            lArmPosX = -0.22;
            lArmPosZ = 0.14;
            rArmPosX = 0.22;
            rArmPosZ = 0.14;
            mountPosX = 0.0;
            if (p < 0.34) {
              const u = p / 0.34;
              lArmX = THREE.MathUtils.lerp(-1.18, -2.75, u);
              rArmX = THREE.MathUtils.lerp(-1.18, -2.75, u);
              lArmZ = THREE.MathUtils.lerp(0.58, 0.42, u);
              rArmZ = THREE.MathUtils.lerp(-0.58, -0.42, u);
              bodyRotX += THREE.MathUtils.lerp(0, -0.34, u);
              bodyPosY = THREE.MathUtils.lerp(-0.06, 0.06, u);
              mountRotX = THREE.MathUtils.lerp(-0.35, -0.1, u);
              mountRotY = THREE.MathUtils.lerp(0.28, 0.18, u);
            } else if (p < 0.68) {
              const u = (p - 0.34) / 0.34;
              lArmX = THREE.MathUtils.lerp(-2.75, -0.38, u);
              rArmX = THREE.MathUtils.lerp(-2.75, -0.38, u);
              lArmZ = THREE.MathUtils.lerp(0.42, 0.56, u);
              rArmZ = THREE.MathUtils.lerp(-0.42, -0.56, u);
              bodyRotX += THREE.MathUtils.lerp(-0.34, 0.54, u);
              bodyPosY = THREE.MathUtils.lerp(0.06, -0.16, u);
              mountRotX = THREE.MathUtils.lerp(-0.1, 0.18, u);
              mountRotY = THREE.MathUtils.lerp(0.18, 0.22, u);
            } else {
              const u = (p - 0.68) / 0.32;
              lArmX = THREE.MathUtils.lerp(-0.38, -1.18, u);
              rArmX = THREE.MathUtils.lerp(-0.38, -1.18, u);
              lArmZ = THREE.MathUtils.lerp(0.56, 0.58, u);
              rArmZ = THREE.MathUtils.lerp(-0.56, -0.58, u);
              bodyRotX += THREE.MathUtils.lerp(0.54, 0.06, u);
              bodyPosY = THREE.MathUtils.lerp(-0.16, -0.06, u);
              mountRotX = THREE.MathUtils.lerp(0.18, -0.35, u);
              mountRotY = THREE.MathUtils.lerp(0.22, 0.28, u);
            }
          } else if (rig.punchVariant === 'haymaker') {
            // 3-Hit Finisher: dramatic crouch wind-up -> spinning 360° uppercut haymaker -> follow-through
            if (progress < 0.26) {
              const u = progress / 0.26;
              bodyPosY = THREE.MathUtils.lerp(-0.06, -0.14, u);
              bodyRotX += 0.22 * u;
              bodyRotY = THREE.MathUtils.lerp(0, -0.82, u);
              rArmX = THREE.MathUtils.lerp(0, 0.68, u);
              rArmZ = THREE.MathUtils.lerp(-0.24, 0.55, u);
              lArmX = THREE.MathUtils.lerp(0, -0.95, u);
              lArmZ = 0.25;
            } else if (progress < 0.72) {
              const u = (progress - 0.26) / 0.46;
              bodyPosY = THREE.MathUtils.lerp(-0.14, 0.1, Math.sin(u * Math.PI));
              bodyRotX += THREE.MathUtils.lerp(0.22, -0.18, u);
              bodyRotY = THREE.MathUtils.lerp(-0.82, Math.PI * 2 + 0.42, u);
              rArmX = THREE.MathUtils.lerp(0.68, -2.45, u);
              rArmZ = THREE.MathUtils.lerp(0.55, -0.25, u);
              lArmX = THREE.MathUtils.lerp(-0.95, 0.45, u);
              lArmZ = -0.45;
            } else {
              const u = (progress - 0.72) / 0.28;
              bodyPosY = THREE.MathUtils.lerp(0.02, -0.06, u);
              bodyRotY = THREE.MathUtils.lerp(Math.PI * 2 + 0.42, Math.PI * 2, u);
              rArmX = THREE.MathUtils.lerp(-2.45, -0.2, u);
              rArmZ = THREE.MathUtils.lerp(-0.25, -0.24, u);
              lArmX = THREE.MathUtils.lerp(0.45, 0, u);
              lArmZ = THREE.MathUtils.lerp(-0.45, 0.24, u);
            }
          } else if (rig.punchVariant === 'hook') {
            // Combo Step 2: wide sweeping right hook
            if (progress < 0.24) {
              const u = progress / 0.24;
              rArmX = THREE.MathUtils.lerp(0, -1.15, u);
              rArmZ = THREE.MathUtils.lerp(-0.24, 0.85, u);
              bodyRotY = THREE.MathUtils.lerp(0, -0.55, u);
              lArmX = -0.75;
              lArmZ = 0.35;
            } else if (progress < 0.64) {
              const u = (progress - 0.24) / 0.4;
              rArmX = THREE.MathUtils.lerp(-1.15, -1.52, u);
              rArmZ = THREE.MathUtils.lerp(0.85, -0.78, u);
              bodyRotY = THREE.MathUtils.lerp(-0.55, 0.68, u);
              bodyRotX += 0.26 * u;
              lArmX = 0.45;
              lArmZ = -0.28;
            } else {
              const u = (progress - 0.64) / 0.36;
              rArmX = THREE.MathUtils.lerp(-1.52, -0.15, u);
              rArmZ = THREE.MathUtils.lerp(-0.78, -0.24, u);
              bodyRotY = THREE.MathUtils.lerp(0.68, 0, u);
              bodyRotX += THREE.MathUtils.lerp(0.26, 0.04, u);
              lArmX = THREE.MathUtils.lerp(0.45, 0, u);
              lArmZ = 0.24;
            }
          } else {
            // Combo Step 1: snappy left jab with boxing guard right paw
            if (progress < 0.2) {
              const u = progress / 0.2;
              lArmX = THREE.MathUtils.lerp(0, 0.55, u);
              bodyRotY = THREE.MathUtils.lerp(0, 0.25, u);
              rArmX = -0.95;
              rArmZ = -0.35;
            } else if (progress < 0.58) {
              const u = (progress - 0.2) / 0.38;
              lArmX = THREE.MathUtils.lerp(0.55, -1.78, u);
              lArmZ = THREE.MathUtils.lerp(0.24, 0.2, u);
              bodyRotY = THREE.MathUtils.lerp(0.25, -0.52, u);
              bodyRotX += 0.22 * u;
              rArmX = -0.95;
              rArmZ = -0.35;
            } else {
              const u = (progress - 0.58) / 0.42;
              lArmX = THREE.MathUtils.lerp(-1.78, -0.12, u);
              lArmZ = 0.24;
              bodyRotY = THREE.MathUtils.lerp(-0.52, 0, u);
              bodyRotX += THREE.MathUtils.lerp(0.22, 0.04, u);
              rArmX = THREE.MathUtils.lerp(-0.95, 0, u);
              rArmZ = THREE.MathUtils.lerp(-0.35, -0.24, u);
            }
          }

          if (isMoving && weapon !== 'mallet') {
            lLegX = swing * 0.5;
            rLegX = -swing * 0.5;
          }
          break;
        }

        case 'dropkick': {
          // 3-Phase Flying Dropkick: 0..0.18 tuck knees -> 0.18..0.75 horizontal two-foot kick + splayed arms -> 0.75..1.0 belly-flop recovery
          const progress = 1 - THREE.MathUtils.clamp(snapshot.actionTimer / 0.55, 0, 1);
          if (progress < 0.18) {
            const u = progress / 0.18;
            bodyPosY = THREE.MathUtils.lerp(-0.04, 0.1, u);
            bodyRotX = THREE.MathUtils.lerp(0, -0.38, u);
            lLegX = THREE.MathUtils.lerp(0, -1.35, u);
            rLegX = THREE.MathUtils.lerp(0, -1.2, u);
            lArmX = -0.95 * u;
            rArmX = -0.95 * u;
            lArmZ = 0.2;
            rArmZ = -0.2;
          } else if (progress < 0.75) {
            const u = Math.min(1, (progress - 0.18) / 0.16);
            bodyPosY = 0.08;
            bodyRotX = THREE.MathUtils.lerp(-0.38, -Math.PI * 0.43, u);
            lLegX = THREE.MathUtils.lerp(-1.35, -0.4, u);
            rLegX = THREE.MathUtils.lerp(-1.2, -0.48, u);
            lArmX = -0.35;
            rArmX = -0.35;
            lArmZ = -1.08;
            rArmZ = 1.08;
            headRotX = 0.54;
          } else {
            const u = (progress - 0.75) / 0.25;
            bodyPosY = THREE.MathUtils.lerp(0.04, -0.18, u);
            bodyRotX = THREE.MathUtils.lerp(-Math.PI * 0.43, 1.18, u);
            lLegX = THREE.MathUtils.lerp(-0.4, 0.42, u);
            rLegX = THREE.MathUtils.lerp(-0.48, 0.42, u);
            lArmX = THREE.MathUtils.lerp(-0.35, -1.32, u);
            rArmX = THREE.MathUtils.lerp(-0.35, -1.32, u);
            lArmZ = -0.78;
            rArmZ = 0.78;
            headRotX = -0.42;
          }
          break;
        }

        case 'headbutt': {
          // Deep pull-back wind-up -> explosive diving head-smash + subtle head squash -> springy dazed recoil
          const progress = 1 - THREE.MathUtils.clamp(snapshot.actionTimer / 0.34, 0, 1);
          if (progress < 0.28) {
            const u = progress / 0.28;
            bodyPosY = THREE.MathUtils.lerp(-0.06, -0.12, u);
            bodyRotX = THREE.MathUtils.lerp(0, -0.46, u);
            headRotX = THREE.MathUtils.lerp(0, -0.42, u);
            lArmX = 0.65 * u;
            rArmX = 0.65 * u;
            lArmZ = -0.35 * u;
            rArmZ = 0.35 * u;
          } else if (progress < 0.64) {
            const u = (progress - 0.28) / 0.36;
            bodyPosY = -0.02 + Math.sin(u * Math.PI) * 0.08;
            bodyRotX = THREE.MathUtils.lerp(-0.46, 0.92, u);
            headRotX = THREE.MathUtils.lerp(-0.42, 0.52, u);
            lArmX = THREE.MathUtils.lerp(0.65, 1.05, u);
            rArmX = THREE.MathUtils.lerp(0.65, 1.05, u);
            lArmZ = -0.35;
            rArmZ = 0.35;
            lLegX = -0.45 * u;
            rLegX = 0.4 * u;
            const impact = Math.max(0, (u - 0.45) / 0.55);
            headScaleX = 1 + impact * 0.14;
            headScaleY = 1 - impact * 0.09;
            headScaleZ = 1 - impact * 0.18;
          } else {
            const u = (progress - 0.64) / 0.36;
            bodyRotX = THREE.MathUtils.lerp(0.92, 0.08, u);
            headRotX = THREE.MathUtils.lerp(0.52, -0.14, Math.sin(u * Math.PI));
            headRotZ = Math.sin(u * Math.PI * 3) * 0.16 * (1 - u);
            lArmX = THREE.MathUtils.lerp(1.05, 0.12, u);
            rArmX = THREE.MathUtils.lerp(1.05, 0.12, u);
          }
          break;
        }

        case 'grabbing': {
          // Tense leaning tug-of-war stance
          bodyPosY = -0.1;
          bodyRotX = 0.28 + Math.sin(time * 24) * 0.05;
          bodyRotZ = Math.sin(time * 17) * 0.1;
          headRotX = -0.18;
          headRotZ = Math.sin(time * 20) * 0.08;
          lArmX = -1.35 + Math.sin(time * 18) * 0.12;
          rArmX = -1.35 - Math.sin(time * 18) * 0.12;
          lArmZ = 0.36;
          rArmZ = -0.36;
          lLegX = isMoving ? -0.3 + swing * 0.55 : -0.35;
          rLegX = isMoving ? 0.25 - swing * 0.55 : 0.3;
          break;
        }

        case 'carrying': {
          // Heavy side-to-side waddle stagger + bent knees while holding KO'd victim overhead
          lArmPosX = -0.33;
          lArmPosY = 0.2;
          lArmPosZ = 0.08;
          rArmPosX = 0.33;
          rArmPosY = 0.2;
          rArmPosZ = 0.08;
          lArmScaleY = 1.45;
          rArmScaleY = 1.45;
          lArmX = -2.6;
          rArmX = -2.6;
          lArmZ = -0.22;
          rArmZ = 0.22;
          bodyRotX = -0.12;
          bodyRotZ = (isMoving ? swing * 0.24 : 0) + Math.sin(time * 6.5) * 0.07;
          bodyPosY = -0.14 + (isMoving ? Math.abs(swing) * 0.06 : 0);
          lLegX = -0.32 + (isMoving ? swing * 0.5 : 0);
          rLegX = -0.32 - (isMoving ? swing * 0.5 : 0);
          break;
        }

        case 'ko': {
          // Realistic mid-air velocity tumble + soft landing bounce
          if (!snapshot.grounded) {
            rig.koRollAngle += (horizSpeed * 1.1 + Math.abs(snapshot.vy) * 0.55 + 1.4) * dt * 2.4;
            rig.koPitchAngle += (horizSpeed * 0.7 + 2.0) * dt * 1.8;
          } else {
            if (!rig.wasKoGrounded) {
              rig.koBounceTimer = 0.28;
              rig.squash = -0.32;
            }
            if (horizSpeed > 1.2) {
              rig.koRollAngle += horizSpeed * dt * 1.9;
            }
            rig.koPitchAngle = dampVal(rig.koPitchAngle, Math.PI * 0.44, 14, dt);
          }
          rig.wasKoGrounded = snapshot.grounded;
          if (rig.koBounceTimer > 0) {
            rig.koBounceTimer = Math.max(0, rig.koBounceTimer - dt);
          }
          const bounceLift =
            rig.koBounceTimer > 0 ? Math.abs(Math.sin((rig.koBounceTimer / 0.28) * Math.PI)) * 0.16 : 0;
          bodyPosY = -0.2 + bounceLift;
          bodyRotX = snapshot.grounded ? rig.koPitchAngle : Math.PI * 0.44 + rig.koPitchAngle;
          bodyRotZ = rig.koRollAngle + Math.sin(time * 3.5) * 0.22 + 0.55;
          lArmZ = -1.15 - Math.sin(time * 10) * 0.25;
          rArmZ = 1.15 + Math.cos(time * 10) * 0.25;
          lLegX = Math.sin(time * 7) * 0.35;
          rLegX = -Math.sin(time * 7) * 0.35;
          break;
        }

        case 'celebrate': {
          const hop = Math.abs(Math.sin(time * 7.2));
          bodyPosY = -0.06 + hop * 0.28;
          bodyRotY = Math.sin(time * 3.6) * 0.35;
          lArmZ = -0.95 - Math.sin(time * 12) * 0.28;
          rArmZ = 0.95 + Math.sin(time * 12) * 0.28;
          lArmX = -1.6;
          rArmX = -1.6;
          lLegX = Math.sin(time * 7.2) * 0.35;
          rLegX = -Math.sin(time * 7.2) * 0.35;
          tailY = Math.sin(time * 14) * 0.65;
          break;
        }
      }

      // Belly-flop recovery if dropkick landed early into idle/run
      if (rig.bellyFlopTimer > 0 && (snapshot.action === 'idle' || snapshot.action === 'run')) {
        const u = rig.bellyFlopTimer / 0.2;
        bodyPosY = THREE.MathUtils.lerp(bodyPosY, -0.18, u);
        bodyRotX = THREE.MathUtils.lerp(bodyRotX, 1.05, u);
        lArmX = THREE.MathUtils.lerp(lArmX, -1.25, u);
        rArmX = THREE.MathUtils.lerp(rArmX, -1.25, u);
        lArmZ = THREE.MathUtils.lerp(lArmZ, -0.7, u);
        rArmZ = THREE.MathUtils.lerp(rArmZ, 0.7, u);
        headRotX = THREE.MathUtils.lerp(headRotX, -0.4, u);
      }

      // Per-weapon distinct holding stances & mount offsets (non-KO, non-dropkick, non-headbutt)
      const canHoldPose =
        !isKo &&
        snapshot.action !== 'dropkick' &&
        snapshot.action !== 'headbutt' &&
        snapshot.action !== 'carrying' &&
        snapshot.action !== 'grabbing';

      // Keep skillet tilted cleanly away from forearm even during jump/headbutt/dropkick
      if (weapon === 'pan' && snapshot.action !== 'punch') {
        mountRotX = -0.38;
      }

      if (canHoldPose && weapon && snapshot.action !== 'punch') {
        if (weapon === 'pan') {
          // Natural tilted-up skillet grip in right paw (zero forearm clipping)
          rArmX = -0.64 + (isMoving ? swing * 0.22 : 0);
          rArmZ = 0.16;
          mountRotX = -0.42;
        } else if (weapon === 'bat') {
          // Two-handed batter ready stance (both paws drawn neatly to the right holding the bat grip!)
          lArmPosX = -0.15;
          lArmPosZ = 0.24;
          rArmPosX = 0.3;
          rArmPosZ = 0.14;
          lArmX = -1.32;
          lArmZ = 0.98;
          rArmX = -1.32;
          rArmZ = -0.5;
          bodyRotY = -0.48;
          headRotY = 0.38;
          mountRotX = 0.32;
          mountRotY = 0.45;
          mountRotZ = 0;
        } else if (weapon === 'mallet') {
          // Heavy two-handed hold centered in front
          lArmPosX = -0.22;
          lArmPosZ = 0.14;
          rArmPosX = 0.22;
          rArmPosZ = 0.14;
          lArmX = -1.18;
          lArmZ = 0.58;
          rArmX = -1.18;
          rArmZ = -0.58;
          mountPosX = 0;
          mountRotX = -0.35;
          mountRotY = 0.28;
        } else if (weapon === 'bomb') {
          // Carried overhead with BOTH paws + frantic panicking wiggle & wobble!
          const urgency = options?.heldBombUrgency ?? 0.25;
          const panic = Math.sin(time * (20 + urgency * 10));
          const panic2 = Math.cos(time * 18);
          lArmPosX = -0.3;
          lArmPosY = 0.24;
          lArmPosZ = 0.1;
          rArmPosX = 0.3;
          rArmPosY = 0.24;
          rArmPosZ = 0.1;
          lArmScaleY = 1.95;
          rArmScaleY = 1.95;
          lArmX = -2.38 + panic * 0.08;
          rArmX = -2.38 - panic * 0.08;
          lArmZ = 0.22 + panic2 * 0.08;
          rArmZ = -0.22 + panic2 * 0.08;
          bodyRotZ += panic * (0.09 + urgency * 0.08);
          headRotX = -0.14;
          headRotZ += panic2 * 0.12;
          mountPosX = -0.18;
          mountPosY = -0.78;
          mountPosZ = -0.05;
          mountRotX = 2.38;
          mountRotY = 0;
          mountRotZ = panic * 0.18;
          if (isMoving) {
            lLegX = Math.sin(rig.walkPhase * 1.35) * 0.85;
            rLegX = -Math.sin(rig.walkPhase * 1.35) * 0.85;
          }
        }
      }

      // Cheerful raised-paw chomp pose on candy pickup
      if (canHoldPose && !weapon && rig.candyChompTimer > 0 && snapshot.action !== 'punch') {
        rArmX = -2.05;
        rArmZ = -0.45;
        lArmX = -0.95;
        lArmZ = -0.65;
        headRotX = -0.22 + Math.sin(time * 28) * 0.15;
        bodyPosY += Math.abs(Math.sin(time * 16)) * 0.05;
      }

      if (
        !snapshot.grounded &&
        snapshot.vy < -2.5 &&
        snapshot.action !== 'dropkick' &&
        snapshot.action !== 'headbutt' &&
        snapshot.action !== 'ko' &&
        snapshot.action !== 'carrying'
      ) {
        if (!weapon) {
          lArmZ = -1.15 - Math.sin(time * 18) * 0.45;
          rArmZ = 1.15 + Math.cos(time * 18) * 0.45;
          lArmX = Math.sin(time * 16) * 0.75;
          rArmX = -Math.sin(time * 16) * 0.75;
        }
        lLegX = Math.sin(time * 20) * 0.75;
        rLegX = -Math.sin(time * 20) * 0.75;
      }
    }

    if (snapshot.emote && snapshot.emoteTimer > 0 && !isKo && !isCarried) {
      if (snapshot.emote === 'wave') {
        rArmZ = 0.85 + Math.sin(time * 15) * 0.35;
        rArmX = -2.0;
        headRotZ = 0.14;
      } else if (snapshot.emote === 'dance') {
        const groove = Math.sin(time * 11);
        bodyPosY += Math.abs(groove) * 0.12;
        bodyRotZ += groove * 0.22;
        lArmZ = -0.7 + groove * 0.4;
        rArmZ = 0.7 + groove * 0.4;
        lArmX = -1.35;
        rArmX = -1.35;
        tailY = groove * 0.7;
      } else if (snapshot.emote === 'angry') {
        bodyPosY += Math.abs(Math.sin(time * 18)) * 0.08;
        headRotZ = Math.sin(time * 24) * 0.16;
        lArmX = -0.85;
        rArmX = -0.85;
        lArmZ = -0.45;
        rArmZ = 0.45;
      }
    }

    rig.bodyPivot.visible = true;

    const flutterSpeed = 4.5 + horizSpeed * 1.4;
    const flutterAmp = Math.min(0.65, 0.08 + horizSpeed * 0.065 + (snapshot.grounded ? 0 : 0.16));
    const targetScarfX = 0.18 + flutterAmp * 0.75 + Math.sin(time * flutterSpeed) * flutterAmp * 0.45;
    const targetScarfZ = Math.cos(time * flutterSpeed * 0.85) * flutterAmp * 0.4;
    const targetCapeX = 0.14 + flutterAmp * 0.95 + Math.sin(time * (flutterSpeed + 1.5)) * flutterAmp * 0.35;
    const targetCapeZ = Math.sin(time * flutterSpeed * 0.7) * flutterAmp * 0.22;

    const isStrike =
      snapshot.action === 'punch' || snapshot.action === 'headbutt' || snapshot.action === 'dropkick';
    const dampSpeed = isStrike ? 26 : 14;

    this.applyDampedJoints(
      rig,
      dt,
      dampSpeed,
      bodyPosY,
      sxz,
      sy,
      bodyRotX,
      bodyRotY,
      bodyRotZ,
      headRotX,
      headRotY,
      headRotZ,
      headScaleX,
      headScaleY,
      headScaleZ,
      lArmX,
      lArmZ,
      rArmX,
      rArmZ,
      lArmPosX,
      lArmPosY,
      lArmPosZ,
      lArmScaleY,
      rArmPosX,
      rArmPosY,
      rArmPosZ,
      rArmScaleY,
      mountPosX,
      mountPosY,
      mountPosZ,
      mountRotX,
      mountRotY,
      mountRotZ,
      lLegX,
      rLegX,
      tailX,
      tailY,
      targetScarfX,
      targetScarfZ,
      targetCapeX,
      targetCapeZ
    );

    rig.prevVx = snapshot.vx;
    rig.prevVy = snapshot.vy;
    rig.prevVz = snapshot.vz;
    rig.prevHp = snapshot.hp;
    rig.prevPowerTimer = snapshot.powerTimer;
    rig.prevAction = snapshot.action;
    rig.prevActionTimer = snapshot.actionTimer;
    rig.prevWeaponType = snapshot.weaponType;

    if (rig.earLeftPivot && rig.earRightPivot) {
      const bounce = rig.earAngle + (isMoving ? Math.sin(rig.walkPhase * 2) * 0.09 : 0);
      rig.earLeftPivot.rotation.x = rig.baseEarRotX + bounce;
      rig.earRightPivot.rotation.x = rig.baseEarRotX + bounce;
      rig.earLeftPivot.rotation.z = rig.baseEarRotZ + bounce * 0.25;
      rig.earRightPivot.rotation.z = -rig.baseEarRotZ - bounce * 0.25;
      this.updateEarTips(
        rig,
        bounce * 1.35,
        isMoving ? Math.cos(rig.walkPhase * 2) * 0.06 : 0
      );
    }

    const showHud = options?.showHud ?? true;
    rig.nameSprite.visible = showHud && snapshot.alive;
    if (rig.nameSprite.visible) {
      const barRatio = isKo
        ? 1 - Math.max(0, Math.min(1, snapshot.koTimer / Math.max(0.1, snapshot.maxKoTimer)))
        : Math.max(0, Math.min(1, snapshot.stamina / Math.max(1, snapshot.maxStamina)));
      const quantized = Math.round(barRatio * 24);
      const hudKey = `${snapshot.name}|${snapshot.color}|${isKo ? 1 : 0}|${quantized}`;
      if (hudKey !== rig.lastHudKey) {
        rig.lastHudKey = hudKey;
        this.redrawHudSprite(rig, snapshot.name, snapshot.color, barRatio, snapshot.hp, isKo);
      }
    }
  }

  public updateMenuPose(rig: AnimalRig, dt: number, time: number, celebrate: boolean): void {
    rig.dizzyRing.visible = false;
    rig.powerAura.visible = false;
    rig.crownMesh.visible = false;
    rig.contactShadow.visible = false;
    rig.localRing.visible = false;
    rig.nameSprite.visible = false;
    rig.awakeEyes.visible = true;
    rig.koEyes.visible = false;
    rig.bodyPivot.visible = true;
    this.syncEquippedWeapon(rig, null);

    if (rig.customMixer) {
      rig.customMixer.update(dt);
    }

    this.updateFacialExpressions(rig, time, celebrate ? 'celebrate' : 'idle', null);

    let bodyY = -0.06;
    let sxz = 1;
    let sy = 1;
    let bodyRotY = 0;
    let bodyRotZ = 0;
    let headRotX = 0;
    let headRotY = 0;
    let headRotZ = 0;
    let lArmX = 0;
    let lArmZ = 0.25;
    let rArmX = 0;
    let rArmZ = -0.25;
    let lLegX = 0;
    let rLegX = 0;
    let tailY = 0;
    let scarfX = 0.16;
    let capeX = 0.12;

    if (celebrate) {
      const jumpWave = Math.abs(Math.sin(time * 7.2));
      bodyY = -0.06 + jumpWave * 0.24;
      bodyRotY = Math.sin(time * 4.2) * 0.22;
      bodyRotZ = Math.sin(time * 6) * 0.07;
      sxz = 1 - jumpWave * 0.05;
      sy = 1 + jumpWave * 0.08;
      lArmX = -1.55;
      lArmZ = -0.82 - Math.sin(time * 14) * 0.26;
      rArmX = -1.55;
      rArmZ = 0.82 + Math.sin(time * 14) * 0.26;
      lLegX = Math.sin(time * 7.2) * 0.26;
      rLegX = -Math.sin(time * 7.2) * 0.26;
      tailY = Math.sin(time * 15) * 0.6;
      scarfX = 0.4 + jumpWave * 0.3;
      capeX = 0.44 + jumpWave * 0.38;
      if (rig.earLeftPivot && rig.earRightPivot) {
        const earBounce = -jumpWave * 0.28;
        rig.earLeftPivot.rotation.x = rig.baseEarRotX + earBounce;
        rig.earRightPivot.rotation.x = rig.baseEarRotX + earBounce;
        this.updateEarTips(rig, -jumpWave * 0.32, Math.sin(time * 7.2) * 0.06);
      }
    } else {
      const breathe = Math.sin(time * 2.8) * 0.024;
      bodyY = -0.06 + breathe;
      bodyRotY = Math.sin(time * 1.1) * 0.12;
      sy = 1 + breathe * 0.35;
      headRotX = Math.sin(time * 1.9) * 0.05;
      headRotY = Math.sin(time * 1.3) * 0.1;
      headRotZ = Math.sin(time * 1.5) * 0.05;
      lArmX = -0.15 + Math.sin(time * 2.5) * 0.08;
      rArmX = -0.32;
      rArmZ = 0.22 + Math.abs(Math.sin(time * 3.1)) * 0.16;
      tailY = Math.sin(time * 5.2) * 0.35;
      scarfX = 0.16 + Math.sin(time * 3.4) * 0.08;
      capeX = 0.12 + Math.sin(time * 2.8) * 0.07;
      if (rig.earLeftPivot && rig.earRightPivot) {
        const earIdle = Math.sin(time * 2.8) * 0.06;
        rig.earLeftPivot.rotation.x = rig.baseEarRotX + earIdle;
        rig.earRightPivot.rotation.x = rig.baseEarRotX + earIdle;
        this.updateEarTips(rig, Math.sin(time * 2.8 - 0.65) * 0.085, Math.sin(time * 1.6) * 0.03);
      }
    }

    this.applyDampedJoints(
      rig,
      dt,
      13,
      bodyY,
      sxz,
      sy,
      0,
      bodyRotY,
      bodyRotZ,
      headRotX,
      headRotY,
      headRotZ,
      1,
      1,
      1,
      lArmX,
      lArmZ,
      rArmX,
      rArmZ,
      -0.355,
      0.12,
      0.02,
      1,
      0.355,
      0.12,
      0.02,
      1,
      0.025,
      -0.22,
      0.055,
      0,
      0,
      0,
      lLegX,
      rLegX,
      0.25,
      tailY,
      scarfX,
      0,
      capeX,
      0
    );
  }

  public updatePodiumPose(rig: AnimalRig, dt: number, time: number, rank: number): void {
    rig.dizzyRing.visible = false;
    rig.powerAura.visible = false;
    rig.contactShadow.visible = false;
    rig.localRing.visible = false;
    rig.nameSprite.visible = false;
    rig.awakeEyes.visible = true;
    rig.koEyes.visible = false;
    rig.bodyPivot.visible = true;
    rig.crownMesh.visible = !rig.hasCustomModel && rank === 0;
    this.syncEquippedWeapon(rig, null);
    rig.leftArmPivot.position.set(-0.355, 0.12, 0.02);
    rig.rightArmPivot.position.set(0.355, 0.12, 0.02);
    rig.leftArmLimb.scale.set(1, 1, 1);
    rig.rightArmLimb.scale.set(1, 1, 1);
    rig.headPivot.scale.set(1, 1, 1);

    if (rig.customMixer) {
      rig.customMixer.update(dt);
    }

    const phase = time + rank * 0.7;
    this.updateFacialExpressions(rig, phase, 'celebrate', null);

    if (rank === 0) {
      const hop = Math.abs(Math.sin(phase * 6.5));
      rig.bodyPivot.position.y = -0.06 + hop * 0.28;
      rig.bodyPivot.rotation.set(0, Math.sin(phase * 2.5) * 0.28, 0);
      rig.leftArmPivot.rotation.set(-1.6, 0, -0.88 - Math.sin(phase * 12) * 0.32);
      rig.rightArmPivot.rotation.set(-1.6, 0, 0.88 + Math.sin(phase * 12) * 0.32);
      rig.leftLegPivot.rotation.set(Math.sin(phase * 6.5) * 0.25, 0, 0);
      rig.rightLegPivot.rotation.set(-Math.sin(phase * 6.5) * 0.25, 0, 0);
      rig.capePivot.rotation.x = 0.35 + hop * 0.3;
      rig.scarfTailPivot.rotation.x = 0.35 + hop * 0.25;
    } else {
      const bounce = Math.abs(Math.sin(phase * 4.5));
      rig.bodyPivot.position.y = -0.06 + bounce * 0.12;
      rig.bodyPivot.rotation.set(0, Math.sin(phase * 1.8) * 0.15, 0);
      rig.leftArmPivot.rotation.set(-1.1, 0, -0.52 - Math.sin(phase * 9) * 0.2);
      rig.rightArmPivot.rotation.set(-1.1, 0, 0.52 + Math.sin(phase * 9) * 0.2);
      rig.leftLegPivot.rotation.set(0, 0, 0);
      rig.rightLegPivot.rotation.set(0, 0, 0);
      rig.capePivot.rotation.x = 0.2 + bounce * 0.15;
      rig.scarfTailPivot.rotation.x = 0.2 + bounce * 0.12;
    }
    rig.tailPivot.rotation.set(0.25, Math.sin(phase * 8) * 0.45, 0);
    this.updateEarTips(rig, -Math.abs(Math.sin(phase * 5.5)) * 0.26, Math.sin(phase * 3.2) * 0.05);
  }

  private updateEarTips(rig: AnimalRig, tipBounce: number, tipSway = 0): void {
    for (const [idx, pivot] of [rig.earLeftPivot, rig.earRightPivot].entries()) {
      const tip = pivot?.userData.earTip as THREE.Group | undefined;
      if (!tip) continue;
      const side = idx === 0 ? 1 : -1;
      tip.rotation.x = (tip.userData.baseRotX as number) + tipBounce;
      tip.rotation.z = (tip.userData.baseRotZ as number) + tipSway * side;
    }
  }

  public disposeRig(rig: AnimalRig): void {
    if (rig.customMixer) {
      rig.customMixer.stopAllAction();
      rig.customMixer = null;
    }
    disposeHierarchy(rig.root);
    rig.nameTexture.dispose();
  }

  private applyDampedJoints(
    rig: AnimalRig,
    dt: number,
    speed: number,
    bodyY: number,
    sxz: number,
    sy: number,
    bodyRotX: number,
    bodyRotY: number,
    bodyRotZ: number,
    headRotX: number,
    headRotY: number,
    headRotZ: number,
    headScaleX: number,
    headScaleY: number,
    headScaleZ: number,
    lArmX: number,
    lArmZ: number,
    rArmX: number,
    rArmZ: number,
    lArmPosX: number,
    lArmPosY: number,
    lArmPosZ: number,
    lArmScaleY: number,
    rArmPosX: number,
    rArmPosY: number,
    rArmPosZ: number,
    rArmScaleY: number,
    mountPosX: number,
    mountPosY: number,
    mountPosZ: number,
    mountRotX: number,
    mountRotY: number,
    mountRotZ: number,
    lLegX: number,
    rLegX: number,
    tailX: number,
    tailY: number,
    scarfX: number,
    scarfZ: number,
    capeX: number,
    capeZ: number
  ): void {
    rig.curBodyY = dampVal(rig.curBodyY, bodyY, speed, dt);
    rig.curBodyRotX = dampVal(rig.curBodyRotX, bodyRotX, speed, dt);
    rig.curBodyRotY = dampVal(rig.curBodyRotY, bodyRotY, speed, dt);
    rig.curBodyRotZ = dampVal(rig.curBodyRotZ, bodyRotZ, speed, dt);
    rig.curHeadRotX = dampVal(rig.curHeadRotX, headRotX, speed, dt);
    rig.curHeadRotY = dampVal(rig.curHeadRotY, headRotY, speed, dt);
    rig.curHeadRotZ = dampVal(rig.curHeadRotZ, headRotZ, speed, dt);
    rig.curHeadScaleX = dampVal(rig.curHeadScaleX, headScaleX, 24, dt);
    rig.curHeadScaleY = dampVal(rig.curHeadScaleY, headScaleY, 24, dt);
    rig.curHeadScaleZ = dampVal(rig.curHeadScaleZ, headScaleZ, 24, dt);
    rig.curLArmX = dampVal(rig.curLArmX, lArmX, speed, dt);
    rig.curLArmZ = dampVal(rig.curLArmZ, lArmZ, speed, dt);
    rig.curRArmX = dampVal(rig.curRArmX, rArmX, speed, dt);
    rig.curRArmZ = dampVal(rig.curRArmZ, rArmZ, speed, dt);
    rig.curLArmPosX = dampVal(rig.curLArmPosX, lArmPosX, 18, dt);
    rig.curLArmPosY = dampVal(rig.curLArmPosY, lArmPosY, 18, dt);
    rig.curLArmPosZ = dampVal(rig.curLArmPosZ, lArmPosZ, 18, dt);
    rig.curLArmScaleY = dampVal(rig.curLArmScaleY, lArmScaleY, 18, dt);
    rig.curRArmPosX = dampVal(rig.curRArmPosX, rArmPosX, 18, dt);
    rig.curRArmPosY = dampVal(rig.curRArmPosY, rArmPosY, 18, dt);
    rig.curRArmPosZ = dampVal(rig.curRArmPosZ, rArmPosZ, 18, dt);
    rig.curRArmScaleY = dampVal(rig.curRArmScaleY, rArmScaleY, 18, dt);
    rig.curMountPosX = dampVal(rig.curMountPosX, mountPosX, 22, dt);
    rig.curMountPosY = dampVal(rig.curMountPosY, mountPosY, 22, dt);
    rig.curMountPosZ = dampVal(rig.curMountPosZ, mountPosZ, 22, dt);
    rig.curMountRotX = dampVal(rig.curMountRotX, mountRotX, 22, dt);
    rig.curMountRotY = dampVal(rig.curMountRotY, mountRotY, 22, dt);
    rig.curMountRotZ = dampVal(rig.curMountRotZ, mountRotZ, 22, dt);
    rig.curLLegX = dampVal(rig.curLLegX, lLegX, speed, dt);
    rig.curRLegX = dampVal(rig.curRLegX, rLegX, speed, dt);
    rig.curTailX = dampVal(rig.curTailX, tailX, speed, dt);
    rig.curTailY = dampVal(rig.curTailY, tailY, speed, dt);
    rig.curScarfX = dampVal(rig.curScarfX, scarfX, 12, dt);
    rig.curScarfZ = dampVal(rig.curScarfZ, scarfZ, 12, dt);
    rig.curCapeX = dampVal(rig.curCapeX, capeX, 12, dt);
    rig.curCapeZ = dampVal(rig.curCapeZ, capeZ, 12, dt);

    rig.bodyPivot.position.y = rig.curBodyY;
    rig.bodyPivot.scale.set(sxz, sy, sxz);
    rig.bodyPivot.rotation.set(rig.curBodyRotX, rig.curBodyRotY, rig.curBodyRotZ);
    rig.headPivot.rotation.set(rig.curHeadRotX, rig.curHeadRotY, rig.curHeadRotZ);
    rig.headPivot.scale.set(rig.curHeadScaleX, rig.curHeadScaleY, rig.curHeadScaleZ);
    rig.leftArmPivot.position.set(rig.curLArmPosX, rig.curLArmPosY, rig.curLArmPosZ);
    rig.rightArmPivot.position.set(rig.curRArmPosX, rig.curRArmPosY, rig.curRArmPosZ);
    rig.leftArmLimb.scale.set(1, rig.curLArmScaleY, 1);
    rig.rightArmLimb.scale.set(1, rig.curRArmScaleY, 1);
    rig.leftArmPivot.rotation.set(rig.curLArmX, 0, rig.curLArmZ);
    rig.rightArmPivot.rotation.set(rig.curRArmX, 0, rig.curRArmZ);
    if (!rig.hasCustomModel) {
      rig.weaponMount.position.set(rig.curMountPosX, rig.curMountPosY, rig.curMountPosZ);
      rig.weaponMount.rotation.set(rig.curMountRotX, rig.curMountRotY, rig.curMountRotZ);
    }
    rig.leftLegPivot.rotation.set(rig.curLLegX, 0, 0);
    rig.rightLegPivot.rotation.set(rig.curRLegX, 0, 0);
    rig.tailPivot.rotation.set(rig.curTailX, rig.curTailY, 0);
    rig.scarfTailPivot.rotation.set(rig.curScarfX, 0, rig.curScarfZ);
    rig.capePivot.rotation.set(rig.curCapeX, 0, rig.curCapeZ);
  }

  private updateFacialExpressions(
    rig: AnimalRig,
    time: number,
    action: FighterSnapshot['action'],
    emote: FighterSnapshot['emote'],
    panicking = false,
    chompHappy = false
  ): void {
    const cycle = (time + rig.blinkOffset) % 3.1;
    let blinkClose = 0;
    if (cycle < 0.16) {
      blinkClose = Math.sin((cycle / 0.16) * Math.PI);
    }
    const lidRot = THREE.MathUtils.lerp(-1.15, 0.56, blinkClose);
    rig.leftEyelid.rotation.x = lidRot;
    rig.rightEyelid.rotation.x = lidRot;

    // Brow CapsuleGeometry base rotation is Math.PI / 2 (horizontal)
    const fierce =
      action === 'punch' ||
      action === 'headbutt' ||
      action === 'dropkick' ||
      action === 'grabbing' ||
      emote === 'angry';
    const happy = chompHappy || action === 'celebrate' || emote === 'wave' || emote === 'dance';
    if (panicking) {
      rig.leftBrow.rotation.z = Math.PI / 2 + 0.34;
      rig.rightBrow.rotation.z = Math.PI / 2 - 0.34;
      rig.leftBrow.position.y = rig.leftBrow.userData.baseY + 0.024;
      rig.rightBrow.position.y = rig.rightBrow.userData.baseY + 0.024;
    } else if (fierce) {
      rig.leftBrow.rotation.z = Math.PI / 2 - 0.36;
      rig.rightBrow.rotation.z = Math.PI / 2 + 0.36;
      rig.leftBrow.position.y = rig.leftBrow.userData.baseY - 0.014;
      rig.rightBrow.position.y = rig.rightBrow.userData.baseY - 0.014;
    } else if (happy) {
      rig.leftBrow.rotation.z = Math.PI / 2 + 0.18;
      rig.rightBrow.rotation.z = Math.PI / 2 - 0.18;
      rig.leftBrow.position.y = rig.leftBrow.userData.baseY + 0.018;
      rig.rightBrow.position.y = rig.rightBrow.userData.baseY + 0.018;
    } else {
      rig.leftBrow.rotation.z = Math.PI / 2 + 0.08;
      rig.rightBrow.rotation.z = Math.PI / 2 - 0.08;
      rig.leftBrow.position.y = rig.leftBrow.userData.baseY;
      rig.rightBrow.position.y = rig.rightBrow.userData.baseY;
    }
  }

  private syncEquippedWeapon(rig: AnimalRig, weaponType: WeaponType | null): void {
    if (rig.activeWeapon === weaponType) return;
    if (rig.activeWeapon) {
      const oldMesh = rig.weaponCache.get(rig.activeWeapon);
      if (oldMesh) oldMesh.visible = false;
    }
    rig.activeWeapon = weaponType;
    if (!weaponType) return;

    let cached = rig.weaponCache.get(weaponType);
    if (!cached) {
      const handle = createWeaponModel(weaponType);
      const group = handle.group;
      group.scale.setScalar(0.74);
      if (weaponType === 'pan') {
        group.position.set(0, 0, 0.14);
      } else if (weaponType === 'bat') {
        group.position.set(0, 0, 0.04);
      } else if (weaponType === 'mallet') {
        group.position.set(0, 0, -0.02);
      } else if (weaponType === 'bomb') {
        group.position.set(0, 0, -0.08);
      }
      cached = group;
      rig.weaponCache.set(weaponType, cached);
      rig.weaponHandles.set(weaponType, handle);
      rig.weaponMount.add(cached);
    }
    cached.visible = true;
  }

  private buildEyes(
    headPivot: THREE.Group,
    animal: AnimalId,
    lidMat: THREE.Material,
    browMat: THREE.Material
  ): {
    awakeEyes: THREE.Group;
    koEyes: THREE.Group;
    leftEyelid: THREE.Mesh;
    rightEyelid: THREE.Mesh;
    leftBrow: THREE.Object3D;
    rightBrow: THREE.Object3D;
  } {
    const awakeEyes = new THREE.Group();
    const koEyes = new THREE.Group();
    koEyes.visible = false;
    headPivot.add(awakeEyes);
    headPivot.add(koEyes);

    const isCroc = animal === 'croc';
    const eyeAcrylic = acrylicMat(0x0f0d14, 0.04);
    const irisGlowMat = new THREE.MeshBasicMaterial({
      color: 0x382218,
      transparent: true,
      opacity: 0.65,
    });
    const eyeSpec = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const lashMat = plushMat(0x1b1722, 0.85);
    const koMat = new THREE.MeshBasicMaterial({ color: 0x1f2430 });

    // Panda tilted charcoal eye patches hugging the sculpted head contour
    if (animal === 'panda') {
      const patchMat = plushMat(ANIMALS.panda.secondaryColor);
      for (const side of [-1, 1]) {
        const patchGeo = makeHeadConformPatchGeometry(
          side * 0.39,
          0.13,
          0.25,
          0.34,
          side * -0.34,
          0.008,
          false
        );
        const patch = new THREE.Mesh(patchGeo, patchMat);
        patch.castShadow = true;
        patch.receiveShadow = true;
        headPivot.add(patch);
      }
    }

    const exU = isCroc ? 0.43 : 0.375;
    const eyU = isCroc ? 0.255 : 0.135;
    const ezU = Math.sqrt(Math.max(0.05, 1 - exU * exU - eyU * eyU));

    const eyelids: THREE.Mesh[] = [];
    const brows: THREE.Object3D[] = [];
    const surfPos = new THREE.Vector3();
    const surfNorm = new THREE.Vector3();

    for (const side of [-1, 1]) {
      evalHeadPoint(side * exU, eyU, ezU, isCroc, surfPos);
      evalHeadNormal(side * exU, eyU, ezU, isCroc, surfNorm);

      // Eye socket nested slightly inward along normal so eyeball never floats off
      const eyeCenter = surfPos.clone().addScaledVector(surfNorm, -0.008);
      const eyeYaw = Math.atan2(surfNorm.x, surfNorm.z) * 0.65;

      const eyeSocket = new THREE.Group();
      eyeSocket.position.copy(eyeCenter);
      eyeSocket.rotation.y = eyeYaw;
      awakeEyes.add(eyeSocket);

      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.061, 20, 18), eyeAcrylic);
      eye.scale.set(0.96, 1.06, 0.88);
      eyeSocket.add(eye);

      // Subtle warm lower-iris crescent depth
      const iris = new THREE.Mesh(new THREE.CircleGeometry(0.028, 14), irisGlowMat);
      iris.scale.set(1.1, 0.65, 1);
      iris.position.set(0, -0.02, 0.051);
      eyeSocket.add(iris);

      // 3-point Pixar catchlights (large oval window glint + secondary sparkle + soft lower gleam)
      const glintMain = new THREE.Mesh(new THREE.SphereGeometry(0.019, 10, 10), eyeSpec);
      glintMain.scale.set(1.16, 0.9, 0.45);
      glintMain.rotation.z = 0.35;
      glintMain.position.set(0.018, 0.022, 0.049);
      eyeSocket.add(glintMain);

      const glintMid = new THREE.Mesh(new THREE.SphereGeometry(0.0085, 8, 8), eyeSpec);
      glintMid.position.set(-0.019, 0.024, 0.05);
      eyeSocket.add(glintMid);

      const glintLower = new THREE.Mesh(new THREE.SphereGeometry(0.007, 8, 8), eyeSpec);
      glintLower.position.set(-0.015, -0.022, 0.05);
      eyeSocket.add(glintLower);

      // Soft dark plush upper lash-arc hugging top of eye
      const lash = new THREE.Mesh(
        new THREE.TorusGeometry(0.06, 0.007, 6, 16, Math.PI * 0.84),
        lashMat
      );
      lash.rotation.z = Math.PI * 0.08;
      lash.position.set(0, 0.004, 0.016);
      eyeSocket.add(lash);

      // Blinking upper eyelid
      const lid = new THREE.Mesh(
        new THREE.SphereGeometry(0.065, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.54),
        lidMat
      );
      lid.scale.set(0.98, 1.06, 0.92);
      lid.rotation.x = -1.15;
      eyeSocket.add(lid);
      eyelids.push(lid);

      // Surface-conforming horizontal eyebrow positioned right on the forehead fur
      const browUy = eyU + 0.24;
      const browUx = side * (exU * 0.96);
      const browUz = Math.sqrt(Math.max(0.05, 1 - browUx * browUx - browUy * browUy));
      const bPos = evalHeadPoint(browUx, browUy, browUz, isCroc, new THREE.Vector3());
      const bNorm = evalHeadNormal(browUx, browUy, browUz, isCroc, new THREE.Vector3());
      bPos.addScaledVector(bNorm, 0.007);

      const brow = new THREE.Mesh(new THREE.CapsuleGeometry(0.017, 0.052, 6, 10), browMat);
      brow.scale.set(1, 1, 0.58);
      brow.rotation.y = Math.atan2(bNorm.x, bNorm.z) * 0.85;
      brow.rotation.x = -Math.asin(THREE.MathUtils.clamp(bNorm.y, -0.8, 0.8)) * 0.55;
      brow.rotation.z = Math.PI / 2;
      brow.position.copy(bPos);
      brow.userData.baseY = bPos.y;
      headPivot.add(brow);
      brows.push(brow);

      // Crossed X bars for KO state
      const xGroup = new THREE.Group();
      xGroup.position.copy(eyeCenter).addScaledVector(surfNorm, 0.045);
      xGroup.rotation.y = eyeYaw;
      for (const rot of [Math.PI / 4, -Math.PI / 4]) {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.026, 0.02), koMat);
        bar.rotation.z = rot;
        xGroup.add(bar);
      }
      koEyes.add(xGroup);
    }

    return {
      awakeEyes,
      koEyes,
      leftEyelid: eyelids[0],
      rightEyelid: eyelids[1],
      leftBrow: brows[0],
      rightBrow: brows[1],
    };
  }

  /**
   * Builds twin plump plush ':3' muzzle cheek puffs, glossy heart/button nose, and curved stitched smile.
   */
  private addPlushMuzzle(
    headPivot: THREE.Group,
    muzzleMat: THREE.Material,
    noseMat: THREE.Material,
    options: {
      y?: number;
      z?: number;
      scale?: number;
      withTongue?: boolean;
      triangleNose?: boolean;
    } = {}
  ): void {
    const my = options.y ?? -0.095;
    const mz = options.z ?? 0.315;
    const s = options.scale ?? 1.0;

    // Central soft bridge + twin overlapping plump ':3' whisker-pad puffs
    const bridge = new THREE.Mesh(new THREE.SphereGeometry(0.118 * s, 14, 12), muzzleMat);
    bridge.scale.set(1.15, 0.85, 0.82);
    bridge.position.set(0, my + 0.015 * s, mz);
    bridge.castShadow = true;
    headPivot.add(bridge);

    for (const side of [-1, 1]) {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(0.096 * s, 14, 12), muzzleMat);
      puff.scale.set(1.06, 0.86, 0.84);
      puff.position.set(side * 0.062 * s, my - 0.008 * s, mz + 0.028 * s);
      puff.castShadow = true;
      headPivot.add(puff);
    }

    // Sculpted heart/button glossy nose
    if (options.triangleNose) {
      const nose = new THREE.Mesh(new THREE.SphereGeometry(0.042 * s, 12, 10), noseMat);
      nose.scale.set(1.22, 0.82, 0.78);
      nose.position.set(0, my + 0.048 * s, mz + 0.104 * s);
      headPivot.add(nose);
    } else {
      const nose = new THREE.Mesh(new THREE.SphereGeometry(0.05 * s, 14, 12), noseMat);
      nose.scale.set(1.18, 0.88, 0.86);
      nose.position.set(0, my + 0.052 * s, mz + 0.108 * s);
      headPivot.add(nose);
    }

    // Cute curved ':3' dark stitched plush smile
    const stitchMat = plushMat(0x322429, 0.85);
    for (const side of [-1, 1]) {
      const arc = new THREE.Mesh(
        new THREE.TorusGeometry(0.032 * s, 0.0075 * s, 6, 14, Math.PI * 0.96),
        stitchMat
      );
      arc.rotation.z = Math.PI;
      arc.rotation.y = side * 0.22;
      arc.rotation.x = 0.18;
      arc.position.set(side * 0.031 * s, my - 0.005 * s, mz + 0.102 * s);
      headPivot.add(arc);
    }

    if (options.withTongue) {
      const tongueMat = plushMat('#ff638e', 0.75);
      const tongue = new THREE.Mesh(new THREE.SphereGeometry(0.042 * s, 10, 10), tongueMat);
      tongue.scale.set(0.92, 1.15, 0.48);
      tongue.rotation.x = 0.25;
      tongue.position.set(0, my - 0.052 * s, mz + 0.082 * s);
      headPivot.add(tongue);
    }
  }

  private buildArms(
    bodyPivot: THREE.Group,
    animal: AnimalId,
    armMat: THREE.Material,
    pawMat: THREE.Material,
    pawPadMat: THREE.Material
  ): {
    leftArmPivot: THREE.Group;
    rightArmPivot: THREE.Group;
    leftArmLimb: THREE.Group;
    rightArmLimb: THREE.Group;
    weaponMount: THREE.Group;
  } {
    const leftArmPivot = new THREE.Group();
    leftArmPivot.position.set(-0.355, 0.12, 0.02);
    bodyPivot.add(leftArmPivot);

    const rightArmPivot = new THREE.Group();
    rightArmPivot.position.set(0.355, 0.12, 0.02);
    bodyPivot.add(rightArmPivot);

    const leftArmLimb = new THREE.Group();
    leftArmPivot.add(leftArmLimb);

    const rightArmLimb = new THREE.Group();
    rightArmPivot.add(rightArmLimb);

    const buildSingleArm = (limbGroup: THREE.Group, side: -1 | 1): void => {
      if (animal === 'duck') {
        // Sculpted curved plush paddle wing with soft primary-feather scalloped tip
        const wingGroup = new THREE.Group();
        const mainWing = new THREE.Mesh(new THREE.SphereGeometry(0.145, 16, 14), armMat);
        mainWing.scale.set(0.52, 1.42, 0.92);
        mainWing.position.set(side * 0.035, -0.13, 0.01);
        mainWing.rotation.z = side * 0.14;
        mainWing.castShadow = true;
        mainWing.receiveShadow = true;
        wingGroup.add(mainWing);

        for (let f = 0; f < 2; f++) {
          const tip = new THREE.Mesh(new THREE.SphereGeometry(0.058, 10, 8), armMat);
          tip.scale.set(0.48, 1.25, 0.75);
          tip.position.set(side * 0.045, -0.26 - f * 0.03, -0.02 + f * 0.045);
          wingGroup.add(tip);
        }
        limbGroup.add(wingGroup);
      } else {
        const arm = makeCapsule(0.106, 0.155, armMat);
        arm.position.set(side * 0.028, -0.115, 0);
        limbGroup.add(arm);

        const tipMat =
          animal === 'corgi' || animal === 'cat' || animal === 'bunny' ? pawMat : armMat;
        const paw = new THREE.Mesh(new THREE.SphereGeometry(0.112, 14, 12), tipMat);
        paw.scale.set(0.96, 1.02, 1.06);
        paw.position.set(side * 0.028, -0.22, 0.02);
        paw.castShadow = true;
        limbGroup.add(paw);

        // Heart-like central palm pad + 3 tiny toe-beans
        const mainPad = new THREE.Mesh(new THREE.SphereGeometry(0.042, 10, 8), pawPadMat);
        mainPad.scale.set(0.55, 0.88, 0.88);
        mainPad.position.set(side * -0.024, -0.225, 0.062);
        limbGroup.add(mainPad);

        for (const ty of [-0.195, -0.225, -0.255]) {
          const bean = new THREE.Mesh(new THREE.SphereGeometry(0.017, 6, 6), pawPadMat);
          bean.scale.set(0.55, 0.8, 0.8);
          bean.position.set(side * -0.018, ty, 0.098);
          limbGroup.add(bean);
        }
      }
    };

    buildSingleArm(leftArmLimb, -1);
    buildSingleArm(rightArmLimb, 1);

    const weaponMount = new THREE.Group();
    weaponMount.position.set(0.025, -0.22, 0.055);
    rightArmPivot.add(weaponMount);

    return { leftArmPivot, rightArmPivot, leftArmLimb, rightArmLimb, weaponMount };
  }

  private buildLegs(
    bodyPivot: THREE.Group,
    animal: AnimalId,
    legMat: THREE.Material,
    footMat: THREE.Material,
    pawPadMat: THREE.Material
  ): { leftLegPivot: THREE.Group; rightLegPivot: THREE.Group } {
    const leftLegPivot = new THREE.Group();
    leftLegPivot.position.set(-0.185, -0.22, 0.02);
    bodyPivot.add(leftLegPivot);

    const rightLegPivot = new THREE.Group();
    rightLegPivot.position.set(0.185, -0.22, 0.02);
    bodyPivot.add(rightLegPivot);

    for (const pivot of [leftLegPivot, rightLegPivot]) {
      const leg = makeCapsule(0.118, 0.11, legMat);
      leg.position.set(0, -0.12, 0);
      pivot.add(leg);

      if (animal === 'duck') {
        // Scalloped 3-toed webbed orange duck foot
        const webBase = new THREE.Mesh(new THREE.SphereGeometry(0.125, 14, 12), footMat);
        webBase.scale.set(1.26, 0.54, 1.45);
        webBase.position.set(0, -0.225, 0.075);
        webBase.castShadow = true;
        webBase.receiveShadow = true;
        pivot.add(webBase);

        for (const [tx, rotY] of [
          [-0.08, -0.28],
          [0, 0],
          [0.08, 0.28],
        ]) {
          const toeRidge = makeCapsule(0.036, 0.11, footMat);
          toeRidge.rotation.x = Math.PI / 2;
          toeRidge.rotation.z = rotY;
          toeRidge.scale.set(1, 1, 0.65);
          toeRidge.position.set(tx, -0.23, 0.155);
          pivot.add(toeRidge);
        }
      } else {
        const foot = new THREE.Mesh(new THREE.SphereGeometry(0.128, 14, 12), footMat);
        foot.scale.set(1.04, 0.62, 1.3);
        foot.position.set(0, -0.22, 0.052);
        foot.castShadow = true;
        foot.receiveShadow = true;
        pivot.add(foot);

        const solePad = new THREE.Mesh(new THREE.SphereGeometry(0.052, 8, 8), pawPadMat);
        solePad.scale.set(1.0, 0.35, 1.05);
        solePad.position.set(0, -0.285, 0.04);
        pivot.add(solePad);

        for (const toeX of [-0.046, 0, 0.046]) {
          const toe = new THREE.Mesh(new THREE.SphereGeometry(0.023, 6, 6), pawPadMat);
          toe.scale.set(1, 0.4, 1);
          toe.position.set(toeX, -0.285, 0.122);
          pivot.add(toe);
        }
      }
    }

    return { leftLegPivot, rightLegPivot };
  }

  private addSpeciesDetails(
    animal: AnimalId,
    bodyPivot: THREE.Group,
    headPivot: THREE.Group,
    tailPivot: THREE.Group,
    primary: THREE.Material,
    secondary: THREE.Material,
    accent: THREE.Material
  ): {
    earLeftPivot: THREE.Group | null;
    earRightPivot: THREE.Group | null;
    baseEarRotX: number;
    baseEarRotZ: number;
    builtInCollar: THREE.Object3D | null;
    headTuftGroup: THREE.Group | null;
  } {
    const noseAcrylic = acrylicMat(0x1e2028, 0.07);
    const pinkInner = plushMat(0xffa8c2, 0.88);
    const peachInner = plushMat(0xffbfa8, 0.88);

    let earLeftPivot: THREE.Group | null = null;
    let earRightPivot: THREE.Group | null = null;
    let baseEarRotX = 0;
    let baseEarRotZ = 0;
    let builtInCollar: THREE.Object3D | null = null;
    let headTuftGroup: THREE.Group | null = null;

    switch (animal) {
      case 'corgi': {
        // Nemo-inspired snowy white facial blaze rising smoothly between the eyes
        const blazeGeo = makeHeadConformPatchGeometry(0, 0.12, 0.145, 0.36, 0, 0.007, false, 0.55);
        const blaze = new THREE.Mesh(blazeGeo, secondary);
        blaze.receiveShadow = true;
        headPivot.add(blaze);

        this.addPlushMuzzle(headPivot, secondary, noseAcrylic, {
          y: -0.095,
          z: 0.312,
          scale: 1.04,
          withTongue: true,
        });

        // Stitched red bandana collar + gold ring clasp
        const bandanaGroup = new THREE.Group();
        const bandana = new THREE.Mesh(new THREE.TorusGeometry(0.285, 0.048, 10, 22), accent);
        bandana.rotation.x = Math.PI / 2 + 0.14;
        bandana.position.set(0, 0.255, 0.025);
        bandana.castShadow = true;
        bandanaGroup.add(bandana);

        // Rounded plush triangular kerchief bib in front
        const bib = new THREE.Mesh(new THREE.SphereGeometry(0.115, 12, 10), accent);
        bib.scale.set(1.12, 0.95, 0.36);
        bib.position.set(0, 0.185, 0.305);
        bib.rotation.x = -0.25;
        bandanaGroup.add(bib);

        const goldRing = new THREE.Mesh(
          new THREE.TorusGeometry(0.028, 0.008, 8, 14),
          new THREE.MeshStandardMaterial({ color: 0xffd166, roughness: 0.22, metalness: 0.82 })
        );
        goldRing.position.set(0, 0.22, 0.328);
        bandanaGroup.add(goldRing);

        bodyPivot.add(bandanaGroup);
        builtInCollar = bandanaGroup;

        // Soft rounded-tip cupped Corgi ears (zero pyramid cones!)
        earLeftPivot = new THREE.Group();
        earRightPivot = new THREE.Group();
        earLeftPivot.position.set(-0.215, 0.235, -0.01);
        earRightPivot.position.set(0.215, 0.235, -0.01);
        headPivot.add(earLeftPivot, earRightPivot);
        baseEarRotX = 0.06;
        baseEarRotZ = 0.25;

        for (const pivot of [earLeftPivot, earRightPivot]) {
          const ear = makeRoundedCuppedEar(0.155, 0.33, 0.072, 0.048, primary, peachInner);
          pivot.add(ear);
        }

        // Cute heart-like snowy Corgi rump patch + bouncy cream-tipped nub tail
        const rumpPatch = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 10), secondary);
        rumpPatch.scale.set(1.15, 0.82, 0.45);
        rumpPatch.position.set(0, -0.17, -0.34);
        bodyPivot.add(rumpPatch);

        const nubBase = new THREE.Mesh(new THREE.SphereGeometry(0.095, 12, 10), primary);
        nubBase.position.set(0, 0.03, -0.02);
        tailPivot.add(nubBase);

        const nubTip = new THREE.Mesh(new THREE.SphereGeometry(0.115, 12, 10), secondary);
        nubTip.position.set(0, 0.055, -0.065);
        nubTip.castShadow = true;
        tailPivot.add(nubTip);
        break;
      }

      case 'cat': {
        // Macchiato-inspired conforming calico patches & forehead tabby markings
        const caramelMat = plushMat(0xc46835);

        const calicoPatchGeo = makeHeadConformPatchGeometry(
          0.46,
          0.44,
          0.32,
          0.3,
          -0.25,
          0.006,
          false
        );
        const calicoPatch = new THREE.Mesh(calicoPatchGeo, accent);
        headPivot.add(calicoPatch);

        for (const [sx, hLen] of [
          [-0.18, 0.16],
          [0, 0.21],
          [0.18, 0.16],
        ]) {
          const stripeGeo = makeHeadConformPatchGeometry(
            sx,
            0.54,
            0.052,
            hLen,
            sx * -0.35,
            0.0065,
            false,
            0.35
          );
          headPivot.add(new THREE.Mesh(stripeGeo, caramelMat));
        }

        this.addPlushMuzzle(headPivot, secondary, acrylicMat(0xff7aa2, 0.08), {
          y: -0.09,
          z: 0.312,
          scale: 0.96,
          triangleNose: true,
        });

        // Curved cheek-hugging whiskers (angled backward along cheek contour!)
        const whiskerMat = plushMat(0x3a2e39, 0.7);
        for (const side of [-1, 1]) {
          for (const [wy, pitch] of [
            [-0.075, 0.08],
            [-0.115, -0.1],
          ]) {
            const w = makeCapsule(0.0065, 0.13, whiskerMat);
            w.rotation.z = Math.PI / 2 + side * pitch;
            w.rotation.y = side * -0.52;
            w.position.set(side * 0.275, wy, 0.245);
            headPivot.add(w);
          }
        }

        // Plum collar + shiny gold bell + cute red bow loops
        const collarGroup = new THREE.Group();
        const collar = new THREE.Mesh(new THREE.TorusGeometry(0.275, 0.04, 10, 20), accent);
        collar.rotation.x = Math.PI / 2 + 0.12;
        collar.position.set(0, 0.255, 0.02);
        collarGroup.add(collar);

        const bowMat = plushMat('#ef476f', 0.85);
        for (const side of [-1, 1]) {
          const loop = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), bowMat);
          loop.scale.set(1.25, 0.72, 0.45);
          loop.position.set(side * 0.058, 0.22, 0.285);
          loop.rotation.z = side * 0.22;
          collarGroup.add(loop);
        }

        const bell = new THREE.Mesh(
          new THREE.SphereGeometry(0.062, 14, 12),
          new THREE.MeshStandardMaterial({ color: 0xffd166, roughness: 0.18, metalness: 0.85 })
        );
        bell.position.set(0, 0.195, 0.305);
        collarGroup.add(bell);
        bodyPivot.add(collarGroup);
        builtInCollar = collarGroup;

        // Soft rounded cupped kitty ears (one apricot, one cocoa calico) + cream ear fluff tufts
        earLeftPivot = new THREE.Group();
        earRightPivot = new THREE.Group();
        earLeftPivot.position.set(-0.22, 0.235, -0.01);
        earRightPivot.position.set(0.22, 0.235, -0.01);
        headPivot.add(earLeftPivot, earRightPivot);
        baseEarRotX = 0.04;
        baseEarRotZ = 0.3;

        for (const [idx, pivot] of [earLeftPivot, earRightPivot].entries()) {
          const ear = makeRoundedCuppedEar(
            0.135,
            0.255,
            0.065,
            0.042,
            idx === 1 ? accent : primary,
            pinkInner
          );
          const fluff = new THREE.Mesh(new THREE.SphereGeometry(0.042, 8, 8), secondary);
          fluff.scale.set(1.2, 0.7, 0.6);
          fluff.position.set(0, 0.05, 0.038);
          ear.add(fluff);
          pivot.add(ear);
        }

        // Smooth curved S-shaped plush cat tail with cream tip
        const tailCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(0, 0.0, 0.02),
          new THREE.Vector3(0, 0.08, -0.14),
          new THREE.Vector3(0, 0.23, -0.24),
          new THREE.Vector3(0, 0.37, -0.2),
        ]);
        const tailTube = new THREE.Mesh(
          new THREE.TubeGeometry(tailCurve, 18, 0.058, 12, false),
          primary
        );
        tailTube.castShadow = true;
        tailPivot.add(tailTube);

        const tailTip = new THREE.Mesh(new THREE.SphereGeometry(0.068, 12, 10), secondary);
        tailTip.position.set(0, 0.38, -0.195);
        tailTip.castShadow = true;
        tailPivot.add(tailTip);
        break;
      }

      case 'duck': {
        // Harry-inspired sculpted smiling satin-orange duck bill with nostrils
        const billMat = new THREE.MeshPhysicalMaterial({
          color: ANIMALS.duck.accentColor,
          roughness: 0.36,
          metalness: 0.02,
          sheen: 0.55,
          sheenColor: new THREE.Color(0xffb566),
          clearcoat: 0.35,
          clearcoatRoughness: 0.28,
        });

        const upperGeo = new THREE.SphereGeometry(0.165, 22, 16);
        const uPos = upperGeo.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < uPos.count; i++) {
          const x = uPos.getX(i);
          const y = uPos.getY(i);
          const z = uPos.getZ(i);
          // Wide rounded bill with upturned smiling cheek corners
          const smileLift = (x * x) * 0.85;
          uPos.setXYZ(i, x * 1.36, y * 0.44 + smileLift, z * 1.12);
        }
        upperGeo.computeVertexNormals();
        const upperBill = new THREE.Mesh(upperGeo, billMat);
        upperBill.position.set(0, -0.055, 0.345);
        upperBill.castShadow = true;
        headPivot.add(upperBill);

        const lowerBill = new THREE.Mesh(new THREE.SphereGeometry(0.128, 16, 12), billMat);
        lowerBill.scale.set(1.18, 0.34, 0.94);
        lowerBill.position.set(0, -0.105, 0.325);
        headPivot.add(lowerBill);

        const nostrilMat = plushMat(0xb84a00, 0.7);
        for (const side of [-1, 1]) {
          const nostril = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 6), nostrilMat);
          nostril.scale.set(0.8, 0.6, 1.3);
          nostril.position.set(side * 0.055, -0.015, 0.465);
          headPivot.add(nostril);
        }

        // Bouncy 3-feather curved top tuft (hidden cleanly under beanie)
        headTuftGroup = new THREE.Group();
        for (const [tx, rz, h] of [
          [-0.048, 0.34, 0.105],
          [0, 0, 0.13],
          [0.048, -0.34, 0.105],
        ]) {
          const feather = makeCapsule(0.036, h, primary);
          feather.position.set(tx, 0.37, 0.02);
          feather.rotation.z = rz;
          feather.rotation.x = -0.18;
          headTuftGroup.add(feather);
        }
        headPivot.add(headTuftGroup);

        // Rounded upturned downy duckling tail tuft
        for (const [tx, ty, rz] of [
          [0, 0.06, 0],
          [-0.055, 0.03, 0.32],
          [0.055, 0.03, -0.32],
        ]) {
          const plume = makeCapsule(0.052, 0.1, primary);
          plume.rotation.x = -0.95;
          plume.rotation.z = rz;
          plume.position.set(tx, ty, -0.05);
          tailPivot.add(plume);
        }
        break;
      }

      case 'panda': {
        // Bob-inspired plump snow-white muzzle, fuzzy round pom-pom ears & 3-leaf bamboo sprout
        this.addPlushMuzzle(headPivot, primary, noseAcrylic, {
          y: -0.092,
          z: 0.312,
          scale: 1.0,
        });

        earLeftPivot = new THREE.Group();
        earRightPivot = new THREE.Group();
        earLeftPivot.position.set(-0.265, 0.25, -0.01);
        earRightPivot.position.set(0.265, 0.25, -0.01);
        headPivot.add(earLeftPivot, earRightPivot);
        baseEarRotX = 0;
        baseEarRotZ = 0.2;

        for (const pivot of [earLeftPivot, earRightPivot]) {
          const puff = new THREE.Mesh(new THREE.SphereGeometry(0.132, 16, 14), secondary);
          puff.scale.set(1.04, 1.0, 0.68);
          puff.position.set(0, 0.05, 0);
          puff.castShadow = true;
          pivot.add(puff);
        }

        headTuftGroup = new THREE.Group();
        const stem = makeCapsule(0.016, 0.12, accent);
        stem.position.set(0, 0.39, 0);
        headTuftGroup.add(stem);

        for (const [lx, ly, rz, ry] of [
          [-0.075, 0.455, 0.48, 0.2],
          [0.075, 0.455, -0.48, -0.2],
          [0.015, 0.485, -0.15, 0.9],
        ]) {
          const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.068, 10, 8), accent);
          leaf.scale.set(1.48, 0.36, 0.62);
          leaf.position.set(lx, ly, 0);
          leaf.rotation.set(0, ry, rz);
          headTuftGroup.add(leaf);
        }
        headPivot.add(headTuftGroup);

        const tail = new THREE.Mesh(new THREE.SphereGeometry(0.112, 12, 12), secondary);
        tail.position.set(0, 0.02, -0.02);
        tail.castShadow = true;
        tailPivot.add(tail);
        break;
      }

      case 'bunny': {
        // Carrot-inspired 2-segment gracefully bent floppy plush bunny ears
        this.addPlushMuzzle(headPivot, secondary, acrylicMat(ANIMALS.bunny.accentColor, 0.07), {
          y: -0.09,
          z: 0.312,
          scale: 0.96,
        });

        // Cute pastel forehead fluff curl (hidden under beanie)
        headTuftGroup = new THREE.Group();
        for (const [fx, fy, rz] of [
          [-0.03, 0.345, 0.3],
          [0.025, 0.355, -0.25],
        ]) {
          const curl = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), secondary);
          curl.scale.set(0.95, 1.15, 0.72);
          curl.position.set(fx, fy, 0.11);
          curl.rotation.z = rz;
          headTuftGroup.add(curl);
        }
        headPivot.add(headTuftGroup);

        earLeftPivot = new THREE.Group();
        earRightPivot = new THREE.Group();
        earLeftPivot.position.set(-0.168, 0.272, -0.015);
        earRightPivot.position.set(0.168, 0.272, -0.015);
        headPivot.add(earLeftPivot, earRightPivot);
        baseEarRotX = -0.1;
        baseEarRotZ = 0.15;
        earLeftPivot.rotation.set(baseEarRotX, 0, 0.11);
        earRightPivot.rotation.set(baseEarRotX, 0, -0.13);

        for (const [idx, pivot] of [earLeftPivot, earRightPivot].entries()) {
          const tipRotX = idx === 0 ? 0.44 : 0.58;
          const tipRotZ = idx === 0 ? 0.06 : -0.08;
          const { earGroup, tipGroup } = makeBunnyFloppyEar(primary, secondary, tipRotX, tipRotZ);
          pivot.userData.earTip = tipGroup;
          pivot.add(earGroup);
        }

        // Oversized cloud-like multi-puff cotton pom-pom tail
        const mainCotton = new THREE.Mesh(new THREE.SphereGeometry(0.142, 14, 12), secondary);
        mainCotton.position.set(0, 0.025, -0.045);
        mainCotton.castShadow = true;
        tailPivot.add(mainCotton);
        for (const [cx, cy] of [
          [-0.065, 0.04],
          [0.065, 0.04],
          [0, 0.085],
        ]) {
          const sub = new THREE.Mesh(new THREE.SphereGeometry(0.078, 10, 8), secondary);
          sub.position.set(cx, cy, -0.055);
          tailPivot.add(sub);
        }
        break;
      }

      case 'croc': {
        // Underbite-inspired 100% organic rounded pillowy snout + chubby underbite lower jaw (NO BoxGeometry!)
        const upperSnoutGeo = new THREE.SphereGeometry(0.21, 22, 16);
        const sPos = upperSnoutGeo.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < sPos.count; i++) {
          const x = sPos.getX(i);
          const y = sPos.getY(i);
          const z = sPos.getZ(i);
          const forwardBulb = z > 0 ? 1 + 0.14 * (z / 0.21) : 0.92;
          sPos.setXYZ(i, x * 1.06 * forwardBulb, y * 0.52, z * 1.15);
        }
        upperSnoutGeo.computeVertexNormals();
        const upperSnout = new THREE.Mesh(upperSnoutGeo, primary);
        upperSnout.position.set(0, -0.058, 0.345);
        upperSnout.castShadow = true;
        upperSnout.receiveShadow = true;
        headPivot.add(upperSnout);

        // Chubby cream-lined underbite lower jaw extending slightly wider & forward
        const lowerJaw = new THREE.Mesh(new THREE.SphereGeometry(0.195, 20, 14), secondary);
        lowerJaw.scale.set(1.12, 0.42, 1.18);
        lowerJaw.position.set(0, -0.125, 0.35);
        lowerJaw.castShadow = true;
        headPivot.add(lowerJaw);

        const chinCap = new THREE.Mesh(new THREE.SphereGeometry(0.18, 16, 12), primary);
        chinCap.scale.set(1.08, 0.32, 1.12);
        chinCap.position.set(0, -0.142, 0.34);
        headPivot.add(chinCap);

        // Cute rounded nostril puffs on top of snout
        const darkGreenMat = plushMat(0x235935, 0.8);
        for (const side of [-1, 1]) {
          const bump = new THREE.Mesh(new THREE.SphereGeometry(0.042, 10, 8), primary);
          bump.scale.set(1, 0.72, 1);
          bump.position.set(side * 0.088, 0.025, 0.485);
          headPivot.add(bump);

          const hole = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 8), darkGreenMat);
          hole.position.set(side * 0.088, 0.035, 0.512);
          headPivot.add(hole);
        }

        // 2 adorable smooth rounded ivory underbite baby teeth peeking UPWARD from lower jaw!
        const toothMat = acrylicMat(0xfffdf7, 0.1);
        for (const side of [-1, 1]) {
          const tooth = makeCapsule(0.026, 0.035, toothMat);
          tooth.position.set(side * 0.125, -0.072, 0.525);
          tooth.rotation.x = -0.15;
          tooth.rotation.z = side * -0.08;
          headPivot.add(tooth);
        }

        // Cute dark stitched croc smile crease along snout side
        const smileMat = plushMat(0x1f4d2e, 0.85);
        const grinArc = new THREE.Mesh(
          new THREE.TorusGeometry(0.205, 0.008, 6, 18, Math.PI * 0.82),
          smileMat
        );
        grinArc.rotation.x = Math.PI / 2 + 0.12;
        grinArc.rotation.z = Math.PI * 0.09;
        grinArc.position.set(0, -0.095, 0.355);
        headPivot.add(grinArc);

        // Soft rounded plush belly rib bands
        for (let r = 0; r < 3; r++) {
          const rib = makeCapsule(0.016, 0.24 - r * 0.035, accent);
          rib.rotation.z = Math.PI / 2;
          rib.scale.set(1, 1, 0.55);
          rib.position.set(0, 0.07 - r * 0.11, 0.375 - r * 0.008);
          bodyPivot.add(rib);
        }

        // Soft rounded gumdrop dorsal plush crests along spine (no sharp spikes!)
        for (let i = 0; i < 3; i++) {
          const gumdrop = new THREE.Mesh(new THREE.SphereGeometry(0.068 - i * 0.006, 12, 10), accent);
          gumdrop.scale.set(0.68, 1.15, 0.92);
          gumdrop.rotation.x = -0.65 - i * 0.18;
          gumdrop.position.set(0, 0.17 - i * 0.135, -0.32 - i * 0.038);
          gumdrop.castShadow = true;
          bodyPivot.add(gumdrop);
        }

        // Plump curved swishing plush croc tail with gumdrop crests
        const crocTailCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(0, 0.02, 0.04),
          new THREE.Vector3(0, -0.03, -0.18),
          new THREE.Vector3(0, -0.04, -0.38),
          new THREE.Vector3(0, 0.02, -0.54),
        ]);
        const crocTailGeo = new THREE.TubeGeometry(crocTailCurve, 16, 0.145, 12, false);
        const ctPos = crocTailGeo.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < ctPos.count; i++) {
          const z = ctPos.getZ(i);
          const u = THREE.MathUtils.clamp((0.04 - z) / 0.58, 0, 1);
          const taper = 1 - 0.72 * Math.pow(u, 1.15);
          ctPos.setX(i, ctPos.getX(i) * taper);
          ctPos.setY(i, ctPos.getY(i) * taper);
        }
        crocTailGeo.computeVertexNormals();
        const tailBody = new THREE.Mesh(crocTailGeo, primary);
        tailBody.castShadow = true;
        tailPivot.add(tailBody);

        const tailTipBall = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), primary);
        tailTipBall.position.set(0, 0.015, -0.54);
        tailPivot.add(tailTipBall);

        for (let i = 0; i < 2; i++) {
          const tCrest = new THREE.Mesh(new THREE.SphereGeometry(0.048 - i * 0.008, 10, 8), accent);
          tCrest.scale.set(0.65, 1.1, 0.9);
          tCrest.position.set(0, 0.085 - i * 0.035, -0.16 - i * 0.18);
          tailPivot.add(tCrest);
        }
        break;
      }
    }

    return {
      earLeftPivot,
      earRightPivot,
      baseEarRotX,
      baseEarRotZ,
      builtInCollar,
      headTuftGroup,
    };
  }

  private buildAccessories(
    animal: AnimalId,
    headPivot: THREE.Group,
    bodyPivot: THREE.Group
  ): {
    accessoryNodes: Record<Exclude<AccessoryId, 'none'>, THREE.Object3D>;
    scarfTailPivot: THREE.Group;
    capePivot: THREE.Group;
  } {
    const leatherMat = new THREE.MeshStandardMaterial({
      color: 0x5c3a21,
      roughness: 0.62,
      metalness: 0.08,
    });
    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xf4b942,
      roughness: 0.22,
      metalness: 0.82,
    });
    const cyanGlassMat = new THREE.MeshPhysicalMaterial({
      color: 0x4fd1e8,
      roughness: 0.06,
      metalness: 0.12,
      clearcoat: 1.0,
      transparent: true,
      opacity: 0.86,
    });
    const darkShadesMat = acrylicMat(0x14161e, 0.04);
    const frameMat = new THREE.MeshPhysicalMaterial({
      color: 0x222632,
      roughness: 0.22,
      metalness: 0.25,
      clearcoat: 0.7,
    });
    const glintBarMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.65,
    });

    // 1. Stitched Leather & Brass-Riveted Aviator Goggles
    const goggles = new THREE.Group();
    const strap = new THREE.Mesh(new THREE.TorusGeometry(0.365, 0.034, 10, 32), leatherMat);
    strap.rotation.x = Math.PI / 2 - 0.35;
    strap.position.set(0, 0.15, 0.0);
    goggles.add(strap);

    const goggleBridge = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.028, 0.032), brassMat);
    goggleBridge.position.set(0, 0.21, 0.342);
    goggleBridge.rotation.x = -0.35;
    goggles.add(goggleBridge);

    for (const side of [-1, 1]) {
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.086, 0.092, 0.045, 18), leatherMat);
      cup.rotation.x = Math.PI / 2 - 0.35;
      cup.rotation.z = side * -0.2;
      cup.position.set(side * 0.125, 0.205, 0.322);
      goggles.add(cup);

      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.084, 0.018, 10, 20), brassMat);
      rim.position.set(side * 0.125, 0.212, 0.338);
      rim.rotation.x = -0.35;
      rim.rotation.y = side * 0.2;
      rim.castShadow = true;
      goggles.add(rim);

      const lens = new THREE.Mesh(
        new THREE.SphereGeometry(0.078, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.42),
        cyanGlassMat
      );
      lens.rotation.x = Math.PI / 2 - 0.35;
      lens.rotation.z = side * -0.2;
      lens.position.set(side * 0.125, 0.206, 0.312);
      goggles.add(lens);

      const glint = new THREE.Mesh(new THREE.PlaneGeometry(0.055, 0.015), glintBarMat);
      glint.position.set(side * 0.125 + 0.015, 0.225, 0.362);
      glint.rotation.set(-0.35, side * 0.2, 0.55);
      goggles.add(glint);
    }
    goggles.visible = false;
    headPivot.add(goggles);

    // 2. Chunky Beveled Retro Shades with Specular Glint Streak
    const sunglasses = new THREE.Group();
    const sgY = animal === 'croc' ? 0.085 : 0.044;
    const sgZ = animal === 'croc' ? 0.375 : 0.388;
    const sgHalfW = animal === 'croc' ? 0.16 : 0.142;

    const sgBridge = makeCapsule(0.015, 0.07, frameMat);
    sgBridge.rotation.z = Math.PI / 2;
    sgBridge.position.set(0, sgY + 0.024, sgZ);
    sunglasses.add(sgBridge);

    const browBar = makeCapsule(0.015, sgHalfW * 2 + 0.14, frameMat);
    browBar.rotation.z = Math.PI / 2;
    browBar.position.set(0, sgY + 0.048, sgZ);
    sunglasses.add(browBar);

    const lensShape = new THREE.Shape();
    const lw = 0.068;
    const lh = 0.046;
    const lr = 0.022;
    lensShape.moveTo(-lw + lr, -lh);
    lensShape.lineTo(lw - lr, -lh);
    lensShape.quadraticCurveTo(lw, -lh, lw, -lh + lr);
    lensShape.lineTo(lw, lh - lr);
    lensShape.quadraticCurveTo(lw, lh, lw - lr, lh);
    lensShape.lineTo(-lw + lr, lh);
    lensShape.quadraticCurveTo(-lw, lh, -lw, lh - lr);
    lensShape.lineTo(-lw, -lh + lr);
    lensShape.quadraticCurveTo(-lw, -lh, -lw + lr, -lh);

    const rimGeo = new THREE.ExtrudeGeometry(lensShape, {
      depth: 0.016,
      bevelEnabled: true,
      bevelThickness: 0.008,
      bevelSize: 0.008,
      bevelSegments: 3,
    });
    const glassGeo = new THREE.ExtrudeGeometry(lensShape, {
      depth: 0.022,
      bevelEnabled: false,
    });

    for (const side of [-1, 1]) {
      const rimMesh = new THREE.Mesh(rimGeo, frameMat);
      rimMesh.position.set(side * sgHalfW, sgY, sgZ - 0.008);
      rimMesh.rotation.y = side * 0.12;
      rimMesh.castShadow = true;
      sunglasses.add(rimMesh);

      const glassMesh = new THREE.Mesh(glassGeo, darkShadesMat);
      glassMesh.scale.set(0.9, 0.88, 1);
      glassMesh.position.set(side * sgHalfW, sgY, sgZ - 0.008);
      glassMesh.rotation.y = side * 0.12;
      sunglasses.add(glassMesh);

      const streak = new THREE.Mesh(new THREE.PlaneGeometry(0.065, 0.014), glintBarMat);
      streak.position.set(side * sgHalfW + 0.012, sgY + 0.01, sgZ + 0.018);
      streak.rotation.set(0, side * 0.12, 0.6);
      sunglasses.add(streak);

      const arm = makeCapsule(0.012, 0.3, frameMat);
      arm.rotation.x = Math.PI / 2;
      arm.position.set(side * (sgHalfW + 0.074), sgY + 0.02, sgZ - 0.155);
      sunglasses.add(arm);
    }
    sunglasses.visible = false;
    headPivot.add(sunglasses);

    // 3. Cozy Cable-Knit Beanie with Ribbed Folded Cuff & Multi-Tuft Pom-Pom
    const beanie = new THREE.Group();
    beanie.position.set(0, 0.215, -0.02);
    beanie.rotation.x = -0.14;
    const knitRed = knitMat('#e63946');
    const knitCream = knitMat('#fff3dc');

    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(0.308, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.56),
      knitRed
    );
    dome.scale.set(1.04, 0.96, 1.0);
    dome.castShadow = true;
    beanie.add(dome);

    const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.296, 0.058, 12, 26), knitCream);
    cuff.rotation.x = Math.PI / 2;
    cuff.scale.set(1.04, 1.0, 1.0);
    cuff.position.y = 0.012;
    cuff.castShadow = true;
    beanie.add(cuff);

    const pomGroup = new THREE.Group();
    pomGroup.position.set(0, 0.315, -0.01);
    pomGroup.add(new THREE.Mesh(new THREE.SphereGeometry(0.092, 12, 10), knitCream));
    for (let p = 0; p < 5; p++) {
      const a = (p / 5) * Math.PI * 2;
      const tuft = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), knitCream);
      tuft.position.set(Math.cos(a) * 0.045, Math.sin(a * 2) * 0.02, Math.sin(a) * 0.045);
      pomGroup.add(tuft);
    }
    beanie.add(pomGroup);

    beanie.visible = false;
    headPivot.add(beanie);

    // 4. Cozy Cable-Knit Striped Scarf with Fringed Swaying Tail
    const scarf = new THREE.Group();
    const scarfPrimary = knitMat('#ff4d6d');
    const scarfStripe = knitMat('#ffd166');

    const neckWrap = new THREE.Mesh(new THREE.TorusGeometry(0.296, 0.072, 12, 24), scarfPrimary);
    neckWrap.rotation.x = Math.PI / 2 + 0.14;
    neckWrap.position.set(0, 0.252, 0.022);
    neckWrap.castShadow = true;
    scarf.add(neckWrap);

    const frontKnot = new THREE.Mesh(new THREE.SphereGeometry(0.078, 12, 10), scarfStripe);
    frontKnot.scale.set(1.1, 0.9, 0.85);
    frontKnot.position.set(0.16, 0.215, 0.265);
    scarf.add(frontKnot);

    const scarfTailPivot = new THREE.Group();
    scarfTailPivot.position.set(0.15, 0.22, -0.28);
    scarf.add(scarfTailPivot);

    const tailStrip = makeCapsule(0.068, 0.22, scarfPrimary);
    tailStrip.scale.set(1, 1, 0.42);
    tailStrip.position.set(0, -0.15, -0.11);
    tailStrip.rotation.z = 0.16;
    scarfTailPivot.add(tailStrip);

    const tailBand = new THREE.Mesh(new THREE.BoxGeometry(0.142, 0.055, 0.058), scarfStripe);
    tailBand.position.set(0.015, -0.24, -0.11);
    tailBand.rotation.z = 0.16;
    scarfTailPivot.add(tailBand);

    for (const fx of [-0.045, 0, 0.045]) {
      const fringe = makeCapsule(0.014, 0.045, scarfStripe);
      fringe.position.set(fx + 0.025, -0.325, -0.11);
      fringe.rotation.z = 0.16;
      scarfTailPivot.add(fringe);
    }

    scarf.visible = false;
    bodyPivot.add(scarf);

    // 5. Draped Pleated Velvet Hero Cape with Gold Medallion Clasps
    const cape = new THREE.Group();
    const capeMat = new THREE.MeshPhysicalMaterial({
      color: 0xe63946,
      map: getPlushTextures().albedoMap,
      roughness: 0.72,
      metalness: 0.03,
      sheen: 0.88,
      sheenRoughness: 0.45,
      sheenColor: new THREE.Color(0xffacc0),
      side: THREE.DoubleSide,
    });
    const clasp = new THREE.Mesh(
      new THREE.TorusGeometry(0.285, 0.032, 10, 22, Math.PI * 1.4),
      brassMat
    );
    clasp.rotation.x = Math.PI / 2 + 0.15;
    clasp.rotation.z = Math.PI * 0.8;
    clasp.position.set(0, 0.25, 0.02);
    cape.add(clasp);

    for (const side of [-1, 1]) {
      const medallion = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.024, 14), brassMat);
      medallion.rotation.x = Math.PI / 2;
      medallion.position.set(side * 0.18, 0.23, 0.23);
      cape.add(medallion);
    }

    const capePivot = new THREE.Group();
    capePivot.position.set(0, 0.24, -0.22);
    cape.add(capePivot);

    const cloakGeo = new THREE.CylinderGeometry(
      0.28,
      0.5,
      0.64,
      24,
      8,
      true,
      Math.PI * 0.68,
      Math.PI * 0.64
    );
    // Sculpt soft flowing vertical fabric pleats into the lower cape
    const cPos = cloakGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < cPos.count; i++) {
      const x = cPos.getX(i);
      const y = cPos.getY(i);
      const z = cPos.getZ(i);
      const lowerWeight = THREE.MathUtils.clamp((0.32 - y) / 0.64, 0, 1);
      const angle = Math.atan2(x, z);
      const pleat = Math.sin(angle * 11) * 0.022 * lowerWeight;
      cPos.setXYZ(i, x * (1 + pleat), y, z + pleat);
    }
    cloakGeo.computeVertexNormals();

    const cloak = new THREE.Mesh(cloakGeo, capeMat);
    cloak.position.set(0, -0.32, 0.2);
    cloak.castShadow = true;
    cloak.receiveShadow = true;
    capePivot.add(cloak);

    const capeHem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.49, 0.51, 0.052, 24, 1, true, Math.PI * 0.68, Math.PI * 0.64),
      brassMat
    );
    capeHem.position.set(0, -0.62, 0.2);
    capePivot.add(capeHem);

    cape.visible = false;
    bodyPivot.add(cape);

    return {
      accessoryNodes: {
        goggles,
        sunglasses,
        beanie,
        scarf,
        cape,
      },
      scarfTailPivot,
      capePivot,
    };
  }

  private buildCrown(): THREE.Group {
    const group = new THREE.Group();
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xffd13b,
      roughness: 0.22,
      metalness: 0.78,
      emissive: 0xaa6c00,
      emissiveIntensity: 0.2,
    });
    const gemMat = new THREE.MeshStandardMaterial({
      color: 0xff3b5c,
      roughness: 0.16,
      metalness: 0.25,
      emissive: 0x99112a,
      emissiveIntensity: 0.32,
    });

    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.14, 0.1, 16), goldMat);
    group.add(base);

    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const point = new THREE.Mesh(new THREE.ConeGeometry(0.046, 0.11, 8), goldMat);
      point.position.set(Math.cos(a) * 0.12, 0.09, Math.sin(a) * 0.12);
      group.add(point);

      const pearl = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 8), goldMat);
      pearl.position.set(Math.cos(a) * 0.12, 0.148, Math.sin(a) * 0.12);
      group.add(pearl);
    }

    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.045, 0), gemMat);
    gem.position.set(0, 0.01, 0.155);
    group.add(gem);
    return group;
  }

  private buildDizzyRing(): THREE.Group {
    const group = new THREE.Group();
    const starMat = new THREE.MeshBasicMaterial({ color: 0xffde3b });

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.36, 0.016, 6, 24),
      new THREE.MeshBasicMaterial({ color: 0xfff3b0, transparent: true, opacity: 0.55 })
    );
    ring.rotation.x = Math.PI / 2;
    group.add(ring);

    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.075, 0), starMat);
      star.position.set(Math.cos(a) * 0.36, 0, Math.sin(a) * 0.36);
      group.add(star);
    }
    return group;
  }

  private buildPowerAura(): THREE.Group {
    const group = new THREE.Group();
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xffd13b,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
    });
    const innerRing = new THREE.Mesh(new THREE.RingGeometry(0.54, 0.7, 24), ringMat);
    innerRing.rotation.x = -Math.PI / 2;
    group.add(innerRing);

    const sparkMat = new THREE.MeshBasicMaterial({ color: 0xfff07c });
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      const spark = new THREE.Mesh(new THREE.OctahedronGeometry(0.08, 0), sparkMat);
      spark.position.set(Math.cos(a) * 0.68, 0.25 + (i % 2) * 0.3, Math.sin(a) * 0.68);
      group.add(spark);
    }
    return group;
  }

  private redrawHudSprite(
    rig: AnimalRig,
    name: string,
    color: string,
    barRatio: number,
    _hp: number,
    isKo: boolean
  ): void {
    const ctx = rig.nameCtx;
    const w = rig.nameCanvas.width;
    const h = rig.nameCanvas.height;
    ctx.clearRect(0, 0, w, h);

    ctx.fillStyle = 'rgba(18, 22, 34, 0.72)';
    this.roundRect(ctx, 18, 8, w - 36, 54, 22);
    ctx.fill();

    ctx.strokeStyle = isKo ? '#ffca3a' : 'rgba(255, 255, 255, 0.25)';
    ctx.lineWidth = 3;
    this.roundRect(ctx, 18, 8, w - 36, 54, 22);
    ctx.stroke();

    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(42, 29, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.font = 'bold 22px Nunito, system-ui, sans-serif';
    ctx.fillStyle = isKo ? '#ffd166' : '#ffffff';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const label = isKo ? `💫 ${name}` : name;
    ctx.fillText(label, 59, 30, w - 88);

    const barX = 34;
    const barY = 47;
    const barW = w - 68;
    const barH = 8;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.18)';
    this.roundRect(ctx, barX, barY, barW, barH, 4);
    ctx.fill();

    const fillW = Math.max(0, barW * barRatio);
    if (fillW > 2) {
      ctx.fillStyle = isKo ? '#ffbe0b' : '#4cc9f0';
      this.roundRect(ctx, barX, barY, fillW, barH, 4);
      ctx.fill();
    }

    rig.nameTexture.needsUpdate = true;
  }

  private roundRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number
  ): void {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }
}
