import * as THREE from 'three';
import {
  ANIMALS,
  BOSSES,
  CALLOUT_BUBBLES,
  DEFAULT_LOADOUT,
  loadoutPrimaryAccessory,
  normalizeLoadout,
  TITLES,
  ULTIMATES,
} from '../../shared/constants';
import type {
  AccessoryId,
  AccessoryLoadout,
  AnimalId,
  BossId,
  BossSnapshot,
  FighterSnapshot,
  SkinId,
  TeamId,
  TitleId,
  WeaponType,
} from '../../shared/types';
import type {
  CustomBoneBinding,
  CustomGlbFitMeta,
  CustomModelLoader,
  CustomRigExtras,
} from './CustomModelLoader';
import { getPbrTextures, isSharedPbrTexture, makePbrMaterial } from './PbrAssetLibrary';
import { createWeaponModel } from './WeaponMeshFactory';

export type PunchVariant = 'jab' | 'hook' | 'haymaker' | 'throw';

const SKIN_GOLD_LIGHT = new THREE.Color(0xffdc52);
const SKIN_SAKURA_LIGHT = new THREE.Color(0xffb8d4);
const COLOR_WHITE = new THREE.Color(0xffffff);
const PLUSH_WARM_RIM = new THREE.Color(0xfff8ee);
const KNIT_WARM_RIM = new THREE.Color(0xfff6ea);
const SCRATCH_PRIMARY_COLOR = new THREE.Color();
const SCRATCH_BRIGHT_COLOR = new THREE.Color();

// Exact normalized .glb sole Y in CustomModelLoader template space, and flush floor Y in rig.root space:
// - Menu cobblestone patioDisk top is world +0.006 with menuRig.root.y = 0.550 -> local floor = -0.544
// - Arena deck & Podium cap top are local -0.550 (FIGHTER_RADIUS = 0.55) -> -0.548 gives 2mm flush contact without Z-fight
const GLB_TEMPLATE_MIN_Y = -0.52;
const MENU_PATIO_ROOT_FLOOR_Y = -0.544;
const ARENA_DECK_ROOT_FLOOR_Y = -0.546;

interface GlbAccessoryTransform {
  pos: readonly [number, number, number];
  rotX?: number;
  scale: number;
}

interface CustomGlbSpeciesAnchors {
  headPivot: readonly [number, number, number];
  headScale: number;
  beanie: GlbAccessoryTransform;
  santaHat: GlbAccessoryTransform;
  reindeerAntlers: GlbAccessoryTransform;
  crown: GlbAccessoryTransform;
  crownLeaderY: number;
  crownLeaderHatY: number;
  sunglasses: GlbAccessoryTransform;
  goggles: GlbAccessoryTransform;
  scarf: GlbAccessoryTransform;
  cape: GlbAccessoryTransform;
  angelWings: GlbAccessoryTransform;
  weaponMount: readonly [number, number, number];
}

// 3D point-cloud verified per-species accessory & paw anchors across all 6 shipped CGTrader .glb animals
const CUSTOM_GLB_SPECIES_ANCHORS: Partial<Record<AnimalId, CustomGlbSpeciesAnchors>> = {
  corgi: {
    headPivot: [0, 0.376, -0.052],
    headScale: 0.68,
    beanie: { pos: [0, 0.156, -0.015], rotX: -0.15, scale: 0.88 },
    santaHat: { pos: [0, 0.162, -0.015], rotX: -0.14, scale: 0.88 },
    // Velvet headband tucked cleanly behind Corgi's upright ears, holly bow centered in front
    reindeerAntlers: { pos: [0, 0.122, -0.058], rotX: -0.04, scale: 1.0 },
    crown: { pos: [0, 0.244, 0.01], rotX: -0.05, scale: 0.78 },
    crownLeaderY: 0.268,
    crownLeaderHatY: 0.428,
    sunglasses: { pos: [0, 0.01, -0.055], rotX: 0, scale: 0.96 },
    goggles: { pos: [0, -0.032, -0.044], rotX: 0.04, scale: 0.88 },
    scarf: { pos: [0, -0.052, 0.002], scale: 0.82 },
    cape: { pos: [0, -0.048, -0.01], rotX: 0, scale: 0.82 },
    angelWings: { pos: [0, 0.14, -0.205], scale: 0.86 },
    weaponMount: [-0.32, -0.14, 0.12],
  },
  husky: {
    headPivot: [0, 0.382, 0.042],
    headScale: 0.68,
    beanie: { pos: [0, 0.166, -0.012], rotX: -0.15, scale: 0.86 },
    santaHat: { pos: [0, 0.171, -0.012], rotX: -0.14, scale: 0.86 },
    // Velvet headband tucked 6cm behind Husky's upright ears (Z = +0.066..+0.112), zero ear clipping, holly bow on forehead
    reindeerAntlers: { pos: [0, 0.128, -0.064], rotX: -0.04, scale: 1.0 },
    crown: { pos: [0, 0.252, -0.005], rotX: -0.05, scale: 0.76 },
    crownLeaderY: 0.275,
    crownLeaderHatY: 0.435,
    sunglasses: { pos: [0, 0.006, -0.055], rotX: 0, scale: 0.95 },
    goggles: { pos: [0, -0.036, -0.048], rotX: 0.04, scale: 0.86 },
    scarf: { pos: [0, -0.032, 0.072], scale: 0.8 },
    cape: { pos: [0, -0.032, 0.07], rotX: 0, scale: 0.82 },
    angelWings: { pos: [0, 0.148, -0.106], scale: 0.86 },
    weaponMount: [0.54, -0.08, 0.08],
  },
  golden: {
    headPivot: [0, 0.46, 0.058],
    headScale: 0.82,
    beanie: { pos: [0, 0.146, -0.024], rotX: -0.17, scale: 0.86 },
    santaHat: { pos: [0, 0.152, -0.024], rotX: -0.16, scale: 0.86 },
    reindeerAntlers: { pos: [0, 0.132, -0.008], rotX: -0.06, scale: 0.98 },
    crown: { pos: [0, 0.246, 0.008], rotX: -0.06, scale: 0.9 },
    crownLeaderY: 0.268,
    crownLeaderHatY: 0.425,
    sunglasses: { pos: [0, 0.012, -0.104], rotX: 0, scale: 0.96 },
    goggles: { pos: [0, -0.026, -0.095], rotX: 0.02, scale: 0.9 },
    scarf: { pos: [0, -0.03, 0.066], scale: 0.84 },
    cape: { pos: [0, -0.03, 0.068], rotX: 0, scale: 0.84 },
    angelWings: { pos: [0, 0.15, -0.138], scale: 0.88 },
    weaponMount: [0.58, -0.04, 0.08],
  },
  otter: {
    headPivot: [0, 0.468, 0.122],
    headScale: 0.78,
    beanie: { pos: [0, 0.15, -0.022], rotX: -0.18, scale: 0.86 },
    santaHat: { pos: [0, 0.156, -0.022], rotX: -0.17, scale: 0.86 },
    reindeerAntlers: { pos: [0, 0.134, -0.01], rotX: -0.06, scale: 0.98 },
    crown: { pos: [0, 0.25, 0.006], rotX: -0.06, scale: 0.9 },
    crownLeaderY: 0.272,
    crownLeaderHatY: 0.428,
    sunglasses: { pos: [0, 0.024, -0.012], rotX: 0, scale: 0.98 },
    goggles: { pos: [0, -0.02, -0.048], rotX: 0.02, scale: 0.9 },
    scarf: { pos: [0, -0.034, 0.052], scale: 0.82 },
    cape: { pos: [0, -0.034, 0.044], rotX: 0, scale: 0.82 },
    angelWings: { pos: [0, 0.148, -0.086], scale: 0.86 },
    weaponMount: [0.58, -0.04, 0.12],
  },
  croc: {
    headPivot: [0, 0.548, -0.038],
    headScale: 0.62,
    beanie: { pos: [0, 0.135, -0.068], rotX: -0.26, scale: 0.88 },
    santaHat: { pos: [0, 0.14, -0.068], rotX: -0.25, scale: 0.88 },
    reindeerAntlers: { pos: [0, 0.075, -0.06], rotX: -0.14, scale: 0.96 },
    crown: { pos: [0, 0.2, -0.05], rotX: -0.12, scale: 0.86 },
    crownLeaderY: 0.225,
    crownLeaderHatY: 0.39,
    sunglasses: { pos: [0, -0.022, -0.088], rotX: 0, scale: 0.96 },
    goggles: { pos: [0, -0.078, -0.052], rotX: 0.1, scale: 0.86 },
    scarf: { pos: [0, -0.04, -0.018], scale: 0.88 },
    cape: { pos: [0, -0.04, -0.012], rotX: 0, scale: 0.88 },
    angelWings: { pos: [0, 0.15, -0.248], scale: 0.88 },
    weaponMount: [0.62, 0.02, 0.02],
  },
  dino: {
    headPivot: [0, 0.482, 0.055],
    headScale: 0.64,
    beanie: { pos: [0, 0.155, -0.042], rotX: -0.23, scale: 0.9 },
    santaHat: { pos: [0, 0.16, -0.042], rotX: -0.22, scale: 0.9 },
    reindeerAntlers: { pos: [0, 0.078, -0.025], rotX: -0.08, scale: 0.96 },
    crown: { pos: [0, 0.192, -0.015], rotX: -0.08, scale: 0.86 },
    crownLeaderY: 0.22,
    crownLeaderHatY: 0.385,
    sunglasses: { pos: [0, -0.012, 0.12], rotX: -0.06, scale: 1.0 },
    goggles: { pos: [0, -0.05, 0.155], rotX: 0.02, scale: 0.9 },
    scarf: { pos: [0, -0.082, 0.018], scale: 0.85 },
    cape: { pos: [0, -0.075, -0.005], rotX: 0, scale: 0.85 },
    angelWings: { pos: [0, 0.135, -0.155], scale: 0.88 },
    weaponMount: [0.58, -0.04, 0.08],
  },
};

function computeFlushGlbContainerY(
  bodyPivotY: number,
  bodyScaleY: number,
  customScaleY: number,
  floorRootY: number,
  lift: number,
  totalRotX: number,
  totalRotZ: number
): number {
  const tiltLift =
    Math.abs(totalRotZ) * 0.245 +
    Math.max(0, totalRotX) * 0.22 +
    Math.max(0, -totalRotX) * 0.14;
  const safeBodySy = Math.max(0.58, bodyScaleY);
  return (
    (floorRootY + Math.max(0, lift) + tiltLift - bodyPivotY) / safeBodySy -
    GLB_TEMPLATE_MIN_Y * customScaleY
  );
}

export interface CustomSkeletalPoseState {
  lArmDrop: number;
  rArmDrop: number;
  lArmSwing: number;
  rArmSwing: number;
  lArmSpread: number;
  rArmSpread: number;
  lElbow: number;
  rElbow: number;
  lLegSwing: number;
  rLegSwing: number;
  lKnee: number;
  rKnee: number;
  spinePitch: number;
  spineYaw: number;
  spineRoll: number;
  headPitch: number;
  headYaw: number;
  headRoll: number;
  earFlop: number;
  jawOpen: number;
  collarSwingX: number;
  collarSwingZ: number;
}

function createDefaultCustomSkeletalState(): CustomSkeletalPoseState {
  return {
    lArmDrop: -0.94,
    rArmDrop: 0.94,
    lArmSwing: -0.14,
    rArmSwing: 0.14,
    lArmSpread: 0,
    rArmSpread: 0,
    lElbow: -0.34,
    rElbow: 0.34,
    lLegSwing: 0,
    rLegSwing: 0,
    lKnee: 0,
    rKnee: 0,
    spinePitch: 0,
    spineYaw: 0,
    spineRoll: 0,
    headPitch: 0,
    headYaw: 0,
    headRoll: 0,
    earFlop: 0,
    jawOpen: 0.02,
    collarSwingX: 0,
    collarSwingZ: 0,
  };
}

const SCRATCH_CHAR_EULER = new THREE.Euler(0, 0, 0, 'YXZ');
const SCRATCH_CHAR_QUAT = new THREE.Quaternion();
const SCRATCH_INV_WORLD = new THREE.Quaternion();
const SCRATCH_LOCAL_DELTA = new THREE.Quaternion();
const SCRATCH_HEAD_OFFSET = new THREE.Vector3();
const SCRATCH_BONE_WORLD = new THREE.Vector3();
const SCRATCH_GRIP_POS = new THREE.Vector3();
const SCRATCH_SHOULDER_POS = new THREE.Vector3();
const SCRATCH_SCALE_VEC = new THREE.Vector3();
const SCRATCH_QUAT_TMP = new THREE.Quaternion();
const SCRATCH_CHAIN_MAT = new THREE.Matrix4();

function setBoneCharEuler(
  binding: CustomBoneBinding | undefined,
  rx: number,
  ry: number,
  rz: number
): void {
  if (!binding) return;
  SCRATCH_CHAR_EULER.set(rx, ry, rz, 'YXZ');
  SCRATCH_CHAR_QUAT.setFromEuler(SCRATCH_CHAR_EULER);
  SCRATCH_INV_WORLD.copy(binding.restWorldQuat).invert();
  SCRATCH_LOCAL_DELTA.copy(SCRATCH_INV_WORLD)
    .multiply(SCRATCH_CHAR_QUAT)
    .multiply(binding.restWorldQuat);
  binding.bone.quaternion.copy(binding.restLocalQuat).multiply(SCRATCH_LOCAL_DELTA);
}

export interface BossRig {
  id: BossId;
  root: THREE.Group;
  bodyPivot: THREE.Group;
  headPivot: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  tailOrRings: THREE.Group;
  tentacles: THREE.Group[];
  auraMesh: THREE.Mesh;
  ringGroup: THREE.Group;
  curPhase: number;
  phaseTime: number;
}

export interface WeaponModelHandle {
  group: THREE.Group;
  fuseSpark: THREE.Mesh | null;
  bombBodyMat: THREE.MeshStandardMaterial | null;
  candyGlowMat: THREE.MeshStandardMaterial | null;
}

export interface SkinMaterialBackup {
  mat: THREE.MeshPhysicalMaterial;
  colorHex: number;
  sheenColorHex: number;
  emissiveHex: number;
  emissiveIntensity: number;
  roughness: number;
  metalness: number;
  sheen: number;
  sheenRoughness: number;
  clearcoat: number;
  clearcoatRoughness: number;
  normalScaleVal: number;
  origLum: number;
}

export interface AnimalRig {
  id: string;
  animal: AnimalId;
  skin: SkinId;
  skinBackups: SkinMaterialBackup[];
  accessory: AccessoryId;
  loadout: AccessoryLoadout;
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
  happyEyes: THREE.Group;
  shockMouth: THREE.Group;
  blushDecalMat: THREE.MeshBasicMaterial;
  baseBlushOpacity: number;
  leftEyelid: THREE.Mesh;
  rightEyelid: THREE.Mesh;
  leftBrow: THREE.Object3D;
  rightBrow: THREE.Object3D;
  dizzyRing: THREE.Group;
  powerAura: THREE.Group;
  ultAuraGroup: THREE.Group;
  reviveHaloGroup: THREE.Group;
  lastUltColorHex: string;
  streakFlameGroup: THREE.Group;
  crownMesh: THREE.Group;
  frozenCube: THREE.Group;
  shockRing: THREE.Group;
  guardBubbleMesh: THREE.Group;
  chargeGlow: THREE.Group;
  exhaustSweatGroup: THREE.Group;
  contactShadow: THREE.Mesh;
  localRing: THREE.Mesh;
  teamRing: THREE.Mesh;
  activeTeam: TeamId | null;
  nameSprite: THREE.Sprite;
  nameCanvas: HTMLCanvasElement;
  nameCtx: CanvasRenderingContext2D;
  nameTexture: THREE.CanvasTexture;
  lastHudKey: string;
  lastHudName: string;
  lastHudColor: string;
  lastHudTeam: TeamId | null;
  lastHudTitle: TitleId;
  lastHudFlags: number;
  lastHudQuant: number;
  speechSprite: THREE.Sprite;
  speechCanvas: HTMLCanvasElement;
  speechCtx: CanvasRenderingContext2D;
  speechTexture: THREE.CanvasTexture;
  lastSpeechText: string;
  speechPop: number;
  builtInCollar: THREE.Object3D | null;
  accessoryNodes: Record<Exclude<AccessoryId, 'none'>, THREE.Object3D>;
  scarfTailPivot: THREE.Group;
  capePivot: THREE.Group;
  wingLeftPivot: THREE.Group;
  wingRightPivot: THREE.Group;
  santaPomPivot: THREE.Group;
  antlerBellPivots: THREE.Group[];
  proceduralParts: THREE.Object3D[];
  customModelContainer: THREE.Group;
  customCollarMeshes: THREE.Object3D[];
  customMixer: THREE.AnimationMixer | null;
  hasCustomModel: boolean;
  customGlbFit: CustomGlbFitMeta | null;
  customExtras: CustomRigExtras | null;
  customSkelState: CustomSkeletalPoseState;
  customXrayDimmed: boolean;
  customBaseHeadPivotPos: THREE.Vector3;
  customBaseScarfPos: THREE.Vector3;
  customBaseCapePos: THREE.Vector3;
  customBaseWingsPos: THREE.Vector3;
  curCustomY: number;
  curCustomZ: number;
  curCustomRotX: number;
  curCustomRotY: number;
  curCustomRotZ: number;
  curCustomSquash: number;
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
  curWingFlap: number;
  curSizeScale: number;
  curChillProgress: number;
  appliedChillQuant: number;
  // 2nd-order spring active ragdoll velocity & angular momentum memory
  hasPrevWorldPos: boolean;
  prevWorldX: number;
  prevWorldY: number;
  prevWorldZ: number;
  ragHeadAngleX: number;
  ragHeadAngleZ: number;
  ragHeadVelX: number;
  ragHeadVelZ: number;
  ragTorsoAngleX: number;
  ragTorsoAngleZ: number;
  ragTorsoVelX: number;
  ragTorsoVelZ: number;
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
  dodgeDuration: number;
  bellyFlopTimer: number;
  candyChompTimer: number;
  hitFlashTimer: number;
  hitFlashApplied: boolean;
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
  microFurNormalMap: THREE.CanvasTexture;
}

let cachedPlushTextures: PlushTextureSet | null = null;
let cachedShadowTexture: THREE.CanvasTexture | null = null;
let cachedBlushTexture: THREE.CanvasTexture | null = null;
const frostBodyColor = new THREE.Color(0x8be9ff);
const frostSheenColor = new THREE.Color(0xdffbff);
const frostEmissiveColor = new THREE.Color(0x1b85b8);
const chargeBlazeColor = new THREE.Color(0xff5400);

const MAT_TEX_KEYS = [
  'map',
  'normalMap',
  'roughnessMap',
  'bumpMap',
  'metalnessMap',
  'emissiveMap',
  'aoMap',
  'alphaMap',
] as const;

function disposeRigHierarchy(root: THREE.Object3D): void {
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
        obj.geometry.userData?.sharedPbr !== true
      ) {
        obj.geometry.dispose();
      }
      const materials = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of materials) {
        if (!mat) continue;
        const matRec = mat as unknown as Record<string, unknown>;
        for (const k of MAT_TEX_KEYS) {
          const tex = matRec[k];
          if (tex instanceof THREE.Texture) {
            if (
              isSharedPbrTexture(tex) ||
              tex.userData?.sharedPlushCache === true ||
              tex.userData?.sharedCustomGlb === true
            ) {
              continue;
            }
            tex.dispose();
          }
        }
        mat.dispose();
      }
    }
  });
}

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
  cachedShadowTexture.userData.sharedPlushCache = true;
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
  tex.userData.sharedPlushCache = true;
  cachedBlushTexture = tex;
  return tex;
}

/**
 * Generates singleton tileable 512x512 directional velvet micro-fur pile albedo,
 * subtle felt grain bump, and micro-fiber roughness maps.
 */
function getPlushTextures(): PlushTextureSet {
  if (cachedPlushTextures) return cachedPlushTextures;

  const size = 512;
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

  aCtx.fillStyle = '#fbf8f3';
  aCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#e6e6e6';
  rCtx.fillRect(0, 0, size, size);

  let seed = 1337;
  const rand = (): number => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  // Soft painterly mottled velvet pile variation on albedo
  for (let i = 0; i < 160; i++) {
    const cx = rand() * size;
    const cy = rand() * size;
    const rad = 26 + rand() * 48;
    const warm = rand() > 0.44;
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        const px = cx + ox;
        const py = cy + oy;
        if (px < -rad || px > size + rad || py < -rad || py > size + rad) continue;
        const g = aCtx.createRadialGradient(px, py, 2, px, py, rad);
        g.addColorStop(0, warm ? 'rgba(255, 253, 249, 0.24)' : 'rgba(222, 212, 202, 0.19)');
        g.addColorStop(1, 'rgba(251, 248, 243, 0.0)');
        aCtx.fillStyle = g;
        aCtx.beginPath();
        aCtx.arc(px, py, rad, 0, Math.PI * 2);
        aCtx.fill();
      }
    }
  }

  // Subtle felt-grain micro-stipple pore base on bump & roughness
  for (let i = 0; i < 3600; i++) {
    const gx = rand() * size;
    const gy = rand() * size;
    const gr = 0.7 + rand() * 1.1;
    const gShade = Math.floor(110 + rand() * 38);
    bCtx.fillStyle = `rgb(${gShade},${gShade},${gShade})`;
    bCtx.beginPath();
    bCtx.arc(gx, gy, gr, 0, Math.PI * 2);
    bCtx.fill();
  }

  // Fine directional velvet micro-fur pile strokes (512x512 crispness)
  for (let i = 0; i < 11500; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const len = 3.2 + rand() * 6.2;
    const swirl = Math.sin((x / size) * Math.PI * 2) * 0.22;
    const angle = Math.PI * 0.5 + swirl + (rand() - 0.5) * 0.68;
    const dx = Math.cos(angle) * len;
    const dy = Math.sin(angle) * len;

    const isLight = rand() > 0.47;
    aCtx.strokeStyle = isLight ? 'rgba(255, 255, 255, 0.26)' : 'rgba(202, 191, 180, 0.19)';
    aCtx.lineWidth = 0.9 + rand() * 0.85;
    aCtx.lineCap = 'round';

    const shade = Math.floor(96 + rand() * 72);
    bCtx.strokeStyle = `rgb(${shade},${shade},${shade})`;
    bCtx.lineWidth = 0.85 + rand() * 0.85;
    bCtx.lineCap = 'round';

    const rShade = Math.floor(208 + rand() * 42);
    rCtx.strokeStyle = `rgb(${rShade},${rShade},${rShade})`;
    rCtx.lineWidth = 1.0 + rand() * 0.75;
    rCtx.lineCap = 'round';

    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        const px = x + ox;
        const py = y + oy;
        if (px < -12 || px > size + 12 || py < -12 || py > size + 12) continue;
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
  albedoMap.repeat.set(3.0, 3.0);

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(3.4, 3.4);

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(3.4, 3.4);

  // Procedural 512x512 tangent-space micro-fur normal map (fine woven plush tuft fibers, cached once!)
  const normalCanvas = document.createElement('canvas');
  normalCanvas.width = size;
  normalCanvas.height = size;
  const nCtx = normalCanvas.getContext('2d')!;
  const mask = size - 1;
  const heightField = new Float32Array(size * size);

  // 1. Soft woven fabric under-weave pores
  for (let i = 0; i < 2200; i++) {
    const cx = Math.floor(rand() * size);
    const cy = Math.floor(rand() * size);
    const amp = (rand() - 0.35) * 0.42;
    for (let dy = -1; dy <= 1; dy++) {
      const yy = ((cy + dy) & mask) * size;
      for (let dx = -1; dx <= 1; dx++) {
        const w = dx === 0 && dy === 0 ? 1.0 : 0.45;
        heightField[yy + ((cx + dx) & mask)] += amp * w;
      }
    }
  }

  // 2. Fine directional plush micro-fur tuft fibers
  for (let i = 0; i < 12000; i++) {
    const x0 = rand() * size;
    const y0 = rand() * size;
    const steps = 4 + Math.floor(rand() * 4);
    const swirl = Math.sin((x0 / size) * Math.PI * 2) * 0.24;
    const angle = Math.PI * 0.5 + swirl + (rand() - 0.5) * 0.65;
    const ux = Math.cos(angle);
    const uy = Math.sin(angle);
    const ridge = 0.28 + rand() * 0.36;
    for (let s = 0; s < steps; s++) {
      const taper = Math.sin(((s + 0.5) / steps) * Math.PI);
      const px = Math.floor(x0 + ux * s) & mask;
      const py = Math.floor(y0 + uy * s) & mask;
      heightField[py * size + px] += ridge * taper;
      // Soft side falloff so tangent normals stay velvety & smooth
      heightField[py * size + ((px + 1) & mask)] += ridge * taper * 0.35;
    }
  }

  const normalImg = nCtx.createImageData(size, size);
  const nData = normalImg.data;
  const strength = 1.65;
  for (let y = 0; y < size; y++) {
    const yRow = y * size;
    const yUp = ((y - 1) & mask) * size;
    const yDn = ((y + 1) & mask) * size;
    for (let x = 0; x < size; x++) {
      const hL = heightField[yRow + ((x - 1) & mask)];
      const hR = heightField[yRow + ((x + 1) & mask)];
      const hU = heightField[yUp + x];
      const hD = heightField[yDn + x];
      const nx = (hL - hR) * strength;
      const ny = (hD - hU) * strength;
      const invLen = 1 / Math.hypot(nx, ny, 1);
      const idx = (yRow + x) * 4;
      nData[idx] = Math.round((nx * invLen * 0.5 + 0.5) * 255);
      nData[idx + 1] = Math.round((ny * invLen * 0.5 + 0.5) * 255);
      nData[idx + 2] = Math.round((invLen * 0.5 + 0.5) * 255);
      nData[idx + 3] = 255;
    }
  }
  nCtx.putImageData(normalImg, 0, 0);

  const microFurNormalMap = new THREE.CanvasTexture(normalCanvas);
  microFurNormalMap.colorSpace = THREE.NoColorSpace;
  microFurNormalMap.wrapS = THREE.RepeatWrapping;
  microFurNormalMap.wrapT = THREE.RepeatWrapping;
  microFurNormalMap.repeat.set(3.6, 3.6);

  albedoMap.userData.sharedPlushCache = true;
  bumpMap.userData.sharedPlushCache = true;
  roughnessMap.userData.sharedPlushCache = true;
  microFurNormalMap.userData.sharedPlushCache = true;

  cachedPlushTextures = { albedoMap, bumpMap, roughnessMap, microFurNormalMap };
  return cachedPlushTextures;
}

function plushMat(
  color: string | number,
  roughness = 0.88,
  vertexColors = false
): THREE.MeshPhysicalMaterial {
  const { albedoMap, roughnessMap, microFurNormalMap } = getPlushTextures();
  const base = new THREE.Color(color);
  const sheenColor = base.clone().lerp(PLUSH_WARM_RIM, 0.76);

  return new THREE.MeshPhysicalMaterial({
    color: base,
    map: albedoMap,
    normalMap: microFurNormalMap,
    normalScale: new THREE.Vector2(0.21, 0.21),
    roughness,
    metalness: 0,
    sheen: 1.0,
    sheenRoughness: 0.31,
    sheenColor,
    envMapIntensity: 0.92,
    roughnessMap,
    vertexColors,
  });
}

function knitMat(color: string | number, repeatX = 3.5, repeatY = 2.5): THREE.MeshPhysicalMaterial {
  const base = new THREE.Color(color);
  const sheenColor = base.clone().lerp(KNIT_WARM_RIM, 0.58);
  return makePbrMaterial('knitWoolFabric', {
    color: base,
    repeatX,
    repeatY,
    normalStrength: 0.95,
    roughness: 0.9,
    sheen: 0.96,
    sheenRoughness: 0.48,
    sheenColor,
  });
}

function acrylicMat(color: string | number, roughness = 0.02): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    color,
    roughness,
    metalness: 0.03,
    ior: 1.54,
    reflectivity: 0.96,
    envMapIntensity: 1.52,
    clearcoat: 1.0,
    clearcoatRoughness: 0.018,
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

function makeSculptedHeadGeometry(isReptile: boolean): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1, 36, 28);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const tmp = new THREE.Vector3();

  const exU = isReptile ? 0.43 : 0.375;
  const eyU = isReptile ? 0.26 : 0.135;
  const ezU = Math.sqrt(Math.max(0.05, 1 - exU * exU - eyU * eyU));

  for (let i = 0; i < pos.count; i++) {
    const v = tmp.set(pos.getX(i), pos.getY(i), pos.getZ(i)).normalize();
    const ux = v.x;
    const uy = v.y;
    const uz = v.z;

    // Soft procedural vertex-color ambient occlusion:
    // - gentle under-chin & neck-crease shadow
    // - subtle eye-socket fur recess darkening
    // - clean warm crown & upper-cheek illumination
    const chinShade = THREE.MathUtils.smoothstep(-uy, 0.22, 0.95) * 0.17;
    const backShade = Math.max(0, -uz) * 0.04;
    const dL = (ux + exU) ** 2 + (uy - eyU) ** 2 + (uz - ezU) ** 2;
    const dR = (ux - exU) ** 2 + (uy - eyU) ** 2 + (uz - ezU) ** 2;
    const socketAo = 0.095 * (Math.exp(-dL / 0.028) + Math.exp(-dR / 0.028));
    const ao = THREE.MathUtils.clamp(1 - chinShade - backShade - socketAo, 0.78, 1.0);

    // Warm slightly rosy-plum bounce tint in shadowed creases so plush never looks muddy gray
    colors[i * 3] = THREE.MathUtils.lerp(ao * 1.02, 1.0, Math.max(0, uy) * 0.25);
    colors[i * 3 + 1] = ao * 0.99;
    colors[i * 3 + 2] = ao * 1.01;

    evalHeadPoint(ux, uy, uz, isReptile, tmp);
    pos.setXYZ(i, tmp.x, tmp.y, tmp.z);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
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

function evalTorsoAo(y: number, z: number): [number, number, number] {
  // y spans roughly [-0.37, +0.34]
  const u = THREE.MathUtils.clamp((y + 0.37) / 0.71, 0, 1);
  // Soft grounded AO under the chubby lower belly/hips + subtle chin-cast collar AO at top neck
  const bottomAo = (1 - THREE.MathUtils.smoothstep(u, 0.04, 0.38)) * 0.17;
  const neckCollarAo = THREE.MathUtils.smoothstep(u, 0.82, 1.0) * 0.13;
  const backAo = Math.max(0, -z) * 0.08;
  const ao = THREE.MathUtils.clamp(1 - bottomAo - neckCollarAo - backAo, 0.78, 1.0);
  return [Math.min(1, ao * 1.015), ao * 0.99, Math.min(1, ao * 1.01)];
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
  // Gently ovalize X vs Z to match evalTorsoProfile + bake plush vertex-color AO
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const ratioZ = 0.965 / 1.045;
  for (let i = 0; i < pos.count; i++) {
    const py = pos.getY(i);
    const pz = pos.getZ(i) * ratioZ;
    pos.setZ(i, pz);
    const [cr, cg, cb] = evalTorsoAo(py, pz);
    colors[i * 3] = cr;
    colors[i * 3 + 1] = cg;
    colors[i * 3 + 2] = cb;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Conforming oval belly patch sewn seamlessly onto the front (+Z) of the pear torso.
 */
function makeConformingBellyGeometry(azimuthSpan = 0.76): THREE.BufferGeometry {
  const segsU = 16;
  const segsV = 16;
  const geo = new THREE.PlaneGeometry(2, 2, segsU, segsV);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);

  for (let i = 0; i < pos.count; i++) {
    const rawX = pos.getX(i);
    const rawY = pos.getY(i);
    const rSq = Math.min(1, rawX * rawX + rawY * rawY);
    const discX = rawX * Math.sqrt(Math.max(0, 1 - 0.5 * rawY * rawY));
    const discY = rawY * Math.sqrt(Math.max(0, 1 - 0.5 * rawX * rawX));

    // Span t from 0.16 (lower tummy) to 0.77 (upper chest)
    const t = 0.465 + discY * 0.305;
    const { y, rx, rz } = evalTorsoProfile(t);
    const phi = discX * azimuthSpan;

    const edgeFeather = Math.max(0, 1 - Math.pow(rSq, 1.9));
    const lift = 0.0085 * (0.15 + 0.85 * edgeFeather);

    const sx = Math.sin(phi) * (rx + lift);
    const sz = Math.cos(phi) * (rz + lift);
    pos.setXYZ(i, sx, y, sz);

    // Subtle plush seam & lower-tummy shading
    const seamAo = (1 - edgeFeather) * 0.05;
    const [cr, cg, cb] = evalTorsoAo(y, sz);
    colors[i * 3] = cr * (1 - seamAo);
    colors[i * 3 + 1] = cg * (1 - seamAo);
    colors[i * 3 + 2] = cb * (1 - seamAo);
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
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
  const colors: number[] = [];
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
      const [cr, cg, cb] = evalTorsoAo(y, z);
      colors.push(cr, cg, cb);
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
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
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

/**
 * Builds a tall cupped Fox ear whose outer plush fur blends smoothly via vertex colors
 * from warm fox-orange at the base to dark espresso-charcoal at the upper ear tip (zero seam!).
 */
function makeFoxTwoToneEar(
  baseColorHex: string | number,
  tipColorHex: string | number,
  innerMat: THREE.Material
): THREE.Group {
  const group = new THREE.Group();
  const baseCol = new THREE.Color(baseColorHex);
  const tipCol = new THREE.Color(tipColorHex);
  const tmpCol = new THREE.Color();

  const buildLobe = (
    w: number,
    h: number,
    d: number,
    cup: number,
    zShift: number,
    withTipGradient: boolean
  ): THREE.BufferGeometry => {
    const geo = new THREE.SphereGeometry(1, 22, 18);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const colors = withTipGradient ? new Float32Array(pos.count * 3) : null;

    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const u = (vy + 1) * 0.5;
      const arch = Math.pow(Math.sin(Math.min(1, u * 0.88 + 0.08) * Math.PI), 0.58);
      const tipSoftTaper = 1 - 0.38 * Math.pow(u, 1.32);
      const sx = vx * w * arch * tipSoftTaper;
      const sy = u * h;

      let sz = vz * d * (1 - 0.26 * u);
      if (vz > 0) {
        const centerMask = Math.max(0, 1 - vx * vx) * Math.sin(u * Math.PI);
        sz -= cup * centerMask;
      } else {
        sz -= cup * 0.28 * Math.sin(u * Math.PI);
      }
      pos.setXYZ(i, sx, sy, sz + zShift);

      if (colors) {
        const tipMix = THREE.MathUtils.smoothstep(u, 0.46, 0.68);
        tmpCol.copy(baseCol).lerp(tipCol, tipMix);
        colors[i * 3] = tmpCol.r;
        colors[i * 3 + 1] = tmpCol.g;
        colors[i * 3 + 2] = tmpCol.b;
      }
    }
    if (colors) {
      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    }
    geo.computeVertexNormals();
    return geo;
  };

  const outerMat = plushMat(0xffffff, 0.89, true);
  outerMat.userData.isMultiToneVertexFur = true;
  const outerMesh = new THREE.Mesh(buildLobe(0.15, 0.34, 0.07, 0.046, 0, true), outerMat);
  outerMesh.castShadow = true;
  outerMesh.receiveShadow = true;
  group.add(outerMesh);

  const innerMesh = new THREE.Mesh(buildLobe(0.094, 0.25, 0.029, 0.025, 0.027, false), innerMat);
  innerMesh.position.y = 0.02;
  group.add(innerMesh);

  return group;
}

/**
 * Builds an oversized extra-fluffy teardrop Fox brush tail whose plush fur blends seamlessly
 * from vibrant autumn fox-orange into a snowy cream-white tail tip via vertex colors.
 */
function makeFoxBrushTailGeometry(
  orangeHex: string | number,
  creamHex: string | number
): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1, 24, 20);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const orangeCol = new THREE.Color(orangeHex);
  const creamCol = new THREE.Color(creamHex);
  const tmpCol = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    // u in [0, 1] from tail root (0) to fluffy white brush tip (1)
    const u = (vy + 1) * 0.5;
    // Swells wide into a big plush brush around u = 0.48, tapering softly at root and tip
    const brushProfile = 0.32 + 0.86 * Math.pow(Math.sin(u * Math.PI), 0.72);
    const radius = 0.156 * brushProfile;

    // Sweeps backward (-Z) and curls gracefully upward (+Y)
    const spineZ = 0.03 - u * 0.48;
    const spineY = 0.01 + Math.pow(u, 1.45) * 0.27;

    const sx = vx * radius * 1.06;
    const sy = spineY + vz * radius * 0.96;
    const sz = spineZ - (vy * 0.02);
    pos.setXYZ(i, sx, sy, sz);

    // Jagged-zig-zag fur boundary around u ~ 0.62 for authentic fox tail tip markings!
    const angle = Math.atan2(vx, vz);
    const zigZag = Math.sin(angle * 5) * 0.045;
    const whiteMix = THREE.MathUtils.smoothstep(u + zigZag, 0.57, 0.69);
    const underAo = 0.92 + 0.08 * Math.max(0, vz);
    tmpCol.copy(orangeCol).lerp(creamCol, whiteMix).multiplyScalar(underAo);
    colors[i * 3] = tmpCol.r;
    colors[i * 3 + 1] = tmpCol.g;
    colors[i * 3 + 2] = tmpCol.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Soft rounded foam-plush dorsal spike for baby T-Rex Dino (zero sharp pyramid edges!).
 */
function makePlushDinoSpike(radius: number, height: number, mat: THREE.Material): THREE.Mesh {
  const geo = new THREE.SphereGeometry(1, 14, 12);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const u = (vy + 1) * 0.5; // [0, 1] base -> rounded tip
    const profile = (1 - 0.52 * Math.pow(u, 1.25)) * Math.pow(Math.sin(Math.min(1, u * 0.88 + 0.1) * Math.PI), 0.55);
    pos.setXYZ(i, vx * radius * 0.72 * profile, u * height, vz * radius * profile);
  }
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * Species-tailored inner iris color for Pixar 3-catchlight acrylic plush eyes.
 */
function getSpeciesIrisColor(animal: AnimalId): number {
  switch (animal) {
    case 'corgi':
      return 0xb86b28; // warm honey-chestnut
    case 'cat':
      return 0x3ba868; // luminous emerald-jade
    case 'duck':
      return 0x2f7de1; // bright sky-cobalt
    case 'panda':
      return 0x7d4e2d; // warm espresso-hazel
    case 'bunny':
      return 0xc4497a; // sweet berry-rose
    case 'croc':
      return 0xd99b26; // vivid golden-amber
    case 'shiba':
      return 0xa85a24; // toasted amber-brown
    case 'fox':
      return 0xd97224; // fiery copper-gold
    case 'penguin':
      return 0x3895d3; // glacial sapphire
    case 'pig':
      return 0x8f4f6e; // warm plum-hazel
    case 'otter':
      return 0x2d8a8a; // deep river-teal
    case 'dino':
      return 0xc49a22; // sunny chartreuse-amber
    case 'golden':
      return 0xb8732a; // warm honey-amber retriever
    case 'husky':
      return 0x38bdf8; // piercing arctic sky-blue
  }
}

export class AnimalMeshFactory {
  public createRig(
    id: string,
    animal: AnimalId,
    displayName: string,
    playerColor: string,
    showHud = true,
    accessory: AccessoryId = 'none',
    customLoader?: CustomModelLoader,
    loadout?: Partial<AccessoryLoadout> | null,
    skin: SkinId = 'classic'
  ): AnimalRig {
    const meta = ANIMALS[animal];
    const primary = plushMat(meta.primaryColor);
    const primaryAo = plushMat(meta.primaryColor, 0.89, true);
    const secondary = plushMat(meta.secondaryColor);
    const accent = plushMat(meta.accentColor);
    accent.userData.isAccentFur = true;
    const pawPadColor =
      animal === 'croc' || animal === 'dino'
        ? '#ffe8a8'
        : animal === 'pig'
        ? '#ff5d8f'
        : '#ff8fab';
    const pawPadMat = plushMat(pawPadColor, 0.84);
    pawPadMat.userData.isSeamAccent = true;
    const isReptile = animal === 'croc' || animal === 'dino';

    const root = new THREE.Group();
    const bodyPivot = new THREE.Group();
    bodyPivot.position.set(0, -0.06, 0);
    root.add(bodyPivot);

    const proceduralParts: THREE.Object3D[] = [];

    // Seamless sculpted pear-teardrop plush torso with vertex-color AO
    const torso = new THREE.Mesh(makeSculptedTorsoGeometry(), primaryAo);
    torso.castShadow = true;
    torso.receiveShadow = true;
    bodyPivot.add(torso);
    proceduralParts.push(torso);

    // Conforming plush belly patch + soft downy chest ruff
    const bellyColor = animal === 'panda' ? meta.primaryColor : meta.secondaryColor;
    const bellyMat = plushMat(bellyColor);
    const bellyAoMat = plushMat(bellyColor, 0.89, true);
    if (animal !== 'panda') {
      const bellySpan = animal === 'penguin' ? 0.96 : 0.76;
      const belly = new THREE.Mesh(makeConformingBellyGeometry(bellySpan), bellyAoMat);
      belly.receiveShadow = true;
      bodyPivot.add(belly);
      proceduralParts.push(belly);
    }

    // Layered soft chest fur tuft (omitted on ribbed/smooth bellies & otter's seashell charm)
    if (animal !== 'croc' && animal !== 'dino' && animal !== 'pig' && animal !== 'otter') {
      const chestRuff = new THREE.Group();
      const extraFluffy =
        animal === 'corgi' || animal === 'fox' || animal === 'golden' || animal === 'husky';
      const mainTuft = new THREE.Mesh(
        new THREE.SphereGeometry(extraFluffy ? 0.128 : 0.115, 14, 12),
        bellyMat
      );
      mainTuft.scale.set(extraFluffy ? 1.3 : 1.22, extraFluffy ? 0.95 : 0.86, 0.6);
      mainTuft.position.set(0, 0.175, 0.312);
      chestRuff.add(mainTuft);
      for (const side of [-1, 1]) {
        const subTuft = new THREE.Mesh(
          new THREE.SphereGeometry(extraFluffy ? 0.092 : 0.082, 10, 10),
          bellyMat
        );
        subTuft.scale.set(1.08, 0.8, 0.54);
        subTuft.position.set(side * 0.092, 0.19, 0.296);
        subTuft.rotation.z = side * -0.28;
        chestRuff.add(subTuft);
      }
      if (extraFluffy) {
        const lowerBib = new THREE.Mesh(new THREE.SphereGeometry(0.096, 12, 10), bellyMat);
        lowerBib.scale.set(0.95, 1.15, 0.52);
        lowerBib.position.set(0, 0.115, 0.335);
        chestRuff.add(lowerBib);
      }
      bodyPivot.add(chestRuff);
      proceduralParts.push(chestRuff);
    }

    // Seamless Panda charcoal plush shoulder bolero with vertex-color AO
    if (animal === 'panda') {
      const bolero = new THREE.Mesh(
        makePandaBoleroGeometry(),
        plushMat(meta.secondaryColor, 0.89, true)
      );
      bolero.castShadow = true;
      bolero.receiveShadow = true;
      bodyPivot.add(bolero);
      proceduralParts.push(bolero);
    }

    // Sculpted chubby baby-cheek plush head with vertex-color AO
    // Separate headProceduralGroup inside headPivot so head accessories stay visible on custom .glb models!
    const headPivot = new THREE.Group();
    headPivot.position.set(0, 0.44, 0.04);
    bodyPivot.add(headPivot);

    const headProceduralGroup = new THREE.Group();
    headPivot.add(headProceduralGroup);
    proceduralParts.push(headProceduralGroup);

    const headMat = animal === 'panda' ? plushMat(meta.primaryColor) : primary;
    const headAoMat =
      animal === 'panda' ? plushMat(meta.primaryColor, 0.89, true) : primaryAo;
    const head = new THREE.Mesh(makeSculptedHeadGeometry(isReptile), headAoMat);
    head.castShadow = true;
    head.receiveShadow = true;
    headProceduralGroup.add(head);

    // Soft airbrushed radial-gradient rosy cheek blush decals hugging the sculpted cheeks
    const baseBlushOpacity = animal === 'bunny' || animal === 'penguin' ? 0.94 : 0.88;
    const blushDecalMat = new THREE.MeshBasicMaterial({
      map: getBlushTexture(),
      transparent: true,
      opacity: baseBlushOpacity,
      depthWrite: false,
    });
    for (const side of [-1, 1]) {
      const blushGeo = makeHeadConformPatchGeometry(
        side * (isReptile ? 0.58 : 0.56),
        isReptile ? -0.05 : -0.17,
        0.19,
        0.14,
        0,
        0.0055,
        isReptile
      );
      const blushMesh = new THREE.Mesh(blushGeo, blushDecalMat);
      blushMesh.renderOrder = 4;
      headProceduralGroup.add(blushMesh);

      // Extra cute double-blush accent dots on Bunny
      if (animal === 'bunny') {
        const subBlushGeo = makeHeadConformPatchGeometry(
          side * 0.62,
          -0.23,
          0.105,
          0.075,
          side * -0.18,
          0.0065,
          false
        );
        const subBlush = new THREE.Mesh(subBlushGeo, blushDecalMat);
        subBlush.renderOrder = 5;
        headProceduralGroup.add(subBlush);
      }
    }

    // Soulful Pixar / plush brawler acrylic eyes, colored irises, 3-point catchlights & brows
    const shadedPrimaryBrow = `#${new THREE.Color(meta.primaryColor)
      .multiplyScalar(0.76)
      .getHexString()}`;
    const browColor =
      animal === 'panda'
        ? ANIMALS.panda.secondaryColor
        : animal === 'corgi' || animal === 'shiba'
        ? '#fff5e4'
        : animal === 'golden'
        ? '#fff3d6'
        : animal === 'husky'
        ? '#f8fafc'
        : animal === 'fox'
        ? '#fff8f0'
        : animal === 'penguin'
        ? '#ffe8a3'
        : animal === 'otter'
        ? '#f3e1cc'
        : animal === 'cat'
        ? '#c86d3b'
        : shadedPrimaryBrow;
    const {
      awakeEyes,
      koEyes,
      happyEyes,
      leftEyelid,
      rightEyelid,
      leftBrow,
      rightBrow,
    } = this.addPlushEyes(headProceduralGroup, animal, headMat, plushMat(browColor));

    const shockMouth = this.buildShockMouth(animal);
    shockMouth.visible = false;
    headProceduralGroup.add(shockMouth);

    // Plush arms, chubby paws & weapon mount
    const armMat = animal === 'panda' ? secondary : primary;
    const pawTipMat =
      animal === 'fox' || animal === 'pig'
        ? accent
        : animal === 'corgi' ||
          animal === 'cat' ||
          animal === 'bunny' ||
          animal === 'shiba' ||
          animal === 'golden' ||
          animal === 'husky'
        ? secondary
        : armMat;
    const { leftArmPivot, rightArmPivot, leftArmLimb, rightArmLimb, weaponMount } = this.addPaws(
      bodyPivot,
      animal,
      armMat,
      pawTipMat,
      pawPadMat,
      secondary
    );
    proceduralParts.push(leftArmPivot, rightArmPivot);

    // Plush legs & feet with sculpted toe-beans / trotter tips / scalloped webbed feet
    const legMat =
      animal === 'panda'
        ? secondary
        : animal === 'duck'
        ? accent
        : primary;
    const footMat =
      animal === 'duck' || animal === 'penguin' || animal === 'fox' || animal === 'pig'
        ? accent
        : animal === 'corgi' ||
          animal === 'cat' ||
          animal === 'bunny' ||
          animal === 'shiba' ||
          animal === 'golden' ||
          animal === 'husky'
        ? secondary
        : legMat;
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
    } = this.addSpeciesDetails(
      animal,
      bodyPivot,
      headProceduralGroup,
      tailPivot,
      primary,
      secondary,
      accent
    );

    const {
      accessoryNodes,
      scarfTailPivot,
      capePivot,
      wingLeftPivot,
      wingRightPivot,
      santaPomPivot,
      antlerBellPivots,
    } = this.buildAccessories(animal, headPivot, bodyPivot);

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

    const ultAuraGroup = this.buildUltAura();
    ultAuraGroup.visible = false;
    root.add(ultAuraGroup);

    const reviveHaloGroup = this.buildReviveHalo();
    reviveHaloGroup.position.set(0, -0.495, 0);
    reviveHaloGroup.visible = false;
    root.add(reviveHaloGroup);

    const streakFlameGroup = this.buildStreakFlameAura();
    streakFlameGroup.position.set(0, 0.05, 0);
    streakFlameGroup.visible = false;
    root.add(streakFlameGroup);

    const frozenCube = this.buildFrozenCube();
    frozenCube.visible = false;
    bodyPivot.add(frozenCube);

    const shockRing = this.buildShockRing();
    shockRing.visible = false;
    bodyPivot.add(shockRing);

    const guardBubbleMesh = this.buildGuardBubble();
    guardBubbleMesh.visible = false;
    bodyPivot.add(guardBubbleMesh);

    const chargeGlow = this.buildChargeGlow();
    chargeGlow.position.set(0.028, -0.222, 0.028);
    chargeGlow.visible = false;
    rightArmLimb.add(chargeGlow);

    const exhaustSweatGroup = this.buildExhaustSweat();
    exhaustSweatGroup.visible = false;
    headPivot.add(exhaustSweatGroup);

    // Soft radial contact shadow, local player floor ring & outer team halo ring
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

    const teamRingGeo = new THREE.RingGeometry(0.72, 0.86, 32);
    teamRingGeo.rotateX(-Math.PI / 2);
    const teamRingMat = new THREE.MeshBasicMaterial({
      color: 0xff4757,
      transparent: true,
      opacity: 0.84,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const teamRing = new THREE.Mesh(teamRingGeo, teamRingMat);
    teamRing.position.set(0, -0.508, 0);
    teamRing.renderOrder = 3;
    teamRing.visible = false;
    root.add(teamRing);

    const customModelContainer = new THREE.Group();
    customModelContainer.visible = false;
    bodyPivot.add(customModelContainer);

    const nameCanvas = document.createElement('canvas');
    nameCanvas.width = 320;
    nameCanvas.height = 120;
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
    nameSprite.scale.set(1.74, 0.6525, 1);
    nameSprite.position.set(0, 1.36, 0);
    nameSprite.renderOrder = 20;
    nameSprite.visible = showHud;
    root.add(nameSprite);

    const speechCanvas = document.createElement('canvas');
    speechCanvas.width = 320;
    speechCanvas.height = 96;
    const speechCtx = speechCanvas.getContext('2d')!;
    const speechTexture = new THREE.CanvasTexture(speechCanvas);
    speechTexture.colorSpace = THREE.SRGBColorSpace;
    const speechMat = new THREE.SpriteMaterial({
      map: speechTexture,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    });
    const speechSprite = new THREE.Sprite(speechMat);
    speechSprite.scale.set(1.96, 0.588, 1);
    speechSprite.position.set(0, 1.72, 0);
    speechSprite.renderOrder = 22;
    speechSprite.visible = false;
    root.add(speechSprite);

    const rig: AnimalRig = {
      id,
      animal,
      skin: 'classic',
      skinBackups: [],
      accessory: 'none',
      loadout: { ...DEFAULT_LOADOUT },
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
      happyEyes,
      shockMouth,
      blushDecalMat,
      baseBlushOpacity,
      leftEyelid,
      rightEyelid,
      leftBrow,
      rightBrow,
      dizzyRing,
      powerAura,
      ultAuraGroup,
      reviveHaloGroup,
      lastUltColorHex: '',
      streakFlameGroup,
      crownMesh,
      frozenCube,
      shockRing,
      guardBubbleMesh,
      chargeGlow,
      exhaustSweatGroup,
      contactShadow,
      localRing,
      teamRing,
      activeTeam: null,
      nameSprite,
      nameCanvas,
      nameCtx,
      nameTexture,
      lastHudKey: '',
      lastHudName: '',
      lastHudColor: '',
      lastHudTeam: null,
      lastHudTitle: 'none',
      lastHudFlags: -1,
      lastHudQuant: -1,
      speechSprite,
      speechCanvas,
      speechCtx,
      speechTexture,
      lastSpeechText: '',
      speechPop: 0.35,
      builtInCollar,
      accessoryNodes,
      scarfTailPivot,
      capePivot,
      wingLeftPivot,
      wingRightPivot,
      santaPomPivot,
      antlerBellPivots,
      proceduralParts,
      customModelContainer,
      customCollarMeshes: [],
      customMixer: null,
      hasCustomModel: false,
      customGlbFit: null,
      customExtras: null,
      customSkelState: createDefaultCustomSkeletalState(),
      customXrayDimmed: false,
      customBaseHeadPivotPos: new THREE.Vector3(0, 0.44, 0.04),
      customBaseScarfPos: new THREE.Vector3(0, 0, 0),
      customBaseCapePos: new THREE.Vector3(0, 0, 0),
      customBaseWingsPos: new THREE.Vector3(0, 0.155, -0.268),
      curCustomY: 0.034,
      curCustomZ: 0,
      curCustomRotX: 0,
      curCustomRotY: 0,
      curCustomRotZ: 0,
      curCustomSquash: 0,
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
      curWingFlap: 0,
      curSizeScale: 1,
      curChillProgress: 0,
      appliedChillQuant: 0,
      hasPrevWorldPos: false,
      prevWorldX: 0,
      prevWorldY: 0,
      prevWorldZ: 0,
      ragHeadAngleX: 0,
      ragHeadAngleZ: 0,
      ragHeadVelX: 0,
      ragHeadVelZ: 0,
      ragTorsoAngleX: 0,
      ragTorsoAngleZ: 0,
      ragTorsoVelX: 0,
      ragTorsoVelZ: 0,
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
      dodgeDuration: 0.32,
      bellyFlopTimer: 0,
      candyChompTimer: 0,
      hitFlashTimer: 0,
      hitFlashApplied: false,
    };

    rig.skinBackups = this.collectSkinBackups(rig);

    this.setRigLoadout(rig, normalizeLoadout(loadout, accessory));
    if (skin && skin !== 'classic') {
      this.setRigSkin(rig, skin);
    }
    if (customLoader) {
      this.applyCustomModel(rig, customLoader);
    }

    if (showHud) {
      this.redrawHudSprite(rig, displayName, playerColor, 1, 0, false, null);
    }

    return rig;
  }

  public setRigSkin(rig: AnimalRig, skin: SkinId = 'classic'): void {
    const nextSkin: SkinId =
      skin === 'golden' || skin === 'sakura' || skin === 'obsidian' ? skin : 'classic';
    const hadFlash = rig.hitFlashApplied;
    rig.hitFlashTimer = 0;
    rig.hitFlashApplied = false;
    if (rig.skin === nextSkin && !hadFlash) return;
    rig.skin = nextSkin;
    this.applySkinAndChill(rig);
  }

  private applyHitFlashTint(rig: AnimalRig): void {
    if (rig.skinBackups.length === 0) return;
    for (const b of rig.skinBackups) {
      b.mat.emissive.setHex(0xfff7e6);
      b.mat.emissiveIntensity = 0.72;
    }
    rig.hitFlashApplied = true;
  }

  private applySkinAndChill(rig: AnimalRig): void {
    const nextSkin = rig.skin;
    const chillT = THREE.MathUtils.clamp(rig.appliedChillQuant / 24, 0, 1);

    for (const b of rig.skinBackups) {
      const mat = b.mat;
      if (nextSkin === 'classic') {
        mat.color.setHex(b.colorHex);
        mat.sheenColor.setHex(b.sheenColorHex);
        mat.emissive.setHex(b.emissiveHex);
        mat.emissiveIntensity = b.emissiveIntensity;
        mat.roughness = b.roughness;
        mat.metalness = b.metalness;
        mat.sheen = b.sheen;
        mat.sheenRoughness = b.sheenRoughness;
        mat.clearcoat = b.clearcoat;
        mat.clearcoatRoughness = b.clearcoatRoughness;
      } else if (nextSkin === 'golden') {
        if (mat.userData.isMultiToneVertexFur) {
          mat.color.setHex(0xffdf70);
          mat.roughness = 0.36;
          mat.metalness = 0.48;
          mat.sheen = 1.0;
          mat.sheenRoughness = 0.34;
          mat.sheenColor.setHex(0xfff6b8);
          mat.clearcoat = 0.26;
          mat.clearcoatRoughness = 0.26;
          mat.emissive.setHex(0x6b4500);
          mat.emissiveIntensity = 0.16;
        } else if (b.origLum >= 0.72) {
          // Champagne-ivory gold belly, muzzle & white face markings
          mat.color.setHex(0xfff0b5);
          mat.roughness = 0.36;
          mat.metalness = 0.38;
          mat.sheen = 1.0;
          mat.sheenRoughness = 0.32;
          mat.sheenColor.setHex(0xffffff);
          mat.clearcoat = 0.22;
          mat.clearcoatRoughness = 0.28;
          mat.emissive.setHex(0x664800);
          mat.emissiveIntensity = 0.14;
        } else if (b.origLum <= 0.16) {
          // Burnished antique bronze-gold dark markings (Panda patches/bolero, Penguin tuxedo)
          mat.color.setHex(0x8f6214);
          mat.roughness = 0.3;
          mat.metalness = 0.62;
          mat.sheen = 1.0;
          mat.sheenRoughness = 0.3;
          mat.sheenColor.setHex(0xffe484);
          mat.clearcoat = 0.3;
          mat.clearcoatRoughness = 0.24;
          mat.emissive.setHex(0x472d00);
          mat.emissiveIntensity = 0.16;
        } else {
          // Gleaming 24k metallic-sheen plush gold coat & golden accents
          const t = THREE.MathUtils.clamp((b.origLum - 0.16) / 0.56, 0, 1);
          mat.color.setHex(0xd99816).lerp(SKIN_GOLD_LIGHT, t * 0.85);
          mat.roughness = 0.32;
          mat.metalness = 0.56;
          mat.sheen = 1.0;
          mat.sheenRoughness = 0.32;
          mat.sheenColor.setHex(0xfff3a8);
          mat.clearcoat = Math.max(b.clearcoat, 0.28);
          mat.clearcoatRoughness = 0.25;
          mat.emissive.setHex(0x6b4400);
          mat.emissiveIntensity = 0.18;
        }
      } else if (nextSkin === 'sakura') {
        if (mat.userData.isMultiToneVertexFur) {
          mat.color.setHex(0xffbfd9);
          mat.roughness = 0.76;
          mat.metalness = 0.03;
          mat.sheen = 1.0;
          mat.sheenRoughness = 0.44;
          mat.sheenColor.setHex(0xffe8f2);
          mat.clearcoat = b.clearcoat;
          mat.clearcoatRoughness = b.clearcoatRoughness;
          mat.emissive.setHex(0x6e1e3f);
          mat.emissiveIntensity = 0.13;
        } else if (b.origLum >= 0.72) {
          // Soft pearl-blossom cream belly & muzzle
          mat.color.setHex(0xfff3f8);
          mat.roughness = 0.78;
          mat.metalness = 0.02;
          mat.sheen = 1.0;
          mat.sheenRoughness = 0.45;
          mat.sheenColor.setHex(0xffffff);
          mat.clearcoat = b.clearcoat;
          mat.clearcoatRoughness = b.clearcoatRoughness;
          mat.emissive.setHex(0x5c1a36);
          mat.emissiveIntensity = 0.09;
        } else if (b.origLum <= 0.16) {
          // Velvety sakura berry-plum dark markings
          mat.color.setHex(0x7d3559);
          mat.roughness = 0.78;
          mat.metalness = 0.03;
          mat.sheen = 1.0;
          mat.sheenRoughness = 0.44;
          mat.sheenColor.setHex(0xffb8d6);
          mat.clearcoat = b.clearcoat;
          mat.clearcoatRoughness = b.clearcoatRoughness;
          mat.emissive.setHex(0x45112b);
          mat.emissiveIntensity = 0.13;
        } else if (mat.userData.isSeamAccent) {
          mat.color.setHex(0xff639b);
          mat.roughness = 0.78;
          mat.metalness = 0.02;
          mat.sheen = 1.0;
          mat.sheenRoughness = 0.44;
          mat.sheenColor.setHex(0xffd6e8);
          mat.clearcoat = b.clearcoat;
          mat.clearcoatRoughness = b.clearcoatRoughness;
          mat.emissive.setHex(0x6e183c);
          mat.emissiveIntensity = 0.15;
        } else {
          // Cherry-blossom pastel pink fur tint + subtle rose emissive warmth
          const t = THREE.MathUtils.clamp((b.origLum - 0.16) / 0.56, 0, 1);
          mat.color.setHex(0xe86b9c).lerp(SKIN_SAKURA_LIGHT, t * 0.88);
          mat.roughness = 0.76;
          mat.metalness = 0.03;
          mat.sheen = 1.0;
          mat.sheenRoughness = 0.44;
          mat.sheenColor.setHex(0xffe3ef);
          mat.clearcoat = b.clearcoat;
          mat.clearcoatRoughness = b.clearcoatRoughness;
          mat.emissive.setHex(0x6b1d3d);
          mat.emissiveIntensity = 0.14;
        }
      } else {
        // 'obsidian': velvety dark charcoal-indigo plush + crisp glowing violet/cyan rim & seam accents
        if (mat.userData.isSeamAccent) {
          // Luminous cyan seam & toe-bean accents
          mat.color.setHex(0x32d9f7);
          mat.roughness = 0.48;
          mat.metalness = 0.12;
          mat.sheen = 1.0;
          mat.sheenRoughness = 0.25;
          mat.sheenColor.setHex(0x9bf6ff);
          mat.clearcoat = 0.25;
          mat.clearcoatRoughness = 0.22;
          mat.emissive.setHex(0x147a9e);
          mat.emissiveIntensity = 0.26;
        } else if (mat.userData.isMultiToneVertexFur) {
          mat.color.setHex(0x363b61);
          mat.roughness = 0.66;
          mat.metalness = 0.15;
          mat.sheen = 1.0;
          mat.sheenRoughness = 0.25;
          mat.sheenColor.setHex(0xb565ff);
          mat.clearcoat = 0.12;
          mat.clearcoatRoughness = 0.3;
          mat.emissive.setHex(0x1e133d);
          mat.emissiveIntensity = 0.22;
        } else if (b.origLum >= 0.72) {
          // Moonlit storm-slate belly & muzzle with glowing cyan rim sheen so facial expressions pop
          mat.color.setHex(0x484f78);
          mat.roughness = 0.65;
          mat.metalness = 0.12;
          mat.sheen = 1.0;
          mat.sheenRoughness = 0.24;
          mat.sheenColor.setHex(0x38e8ff);
          mat.clearcoat = 0.1;
          mat.clearcoatRoughness = 0.32;
          mat.emissive.setHex(0x102840);
          mat.emissiveIntensity = 0.22;
        } else if (mat.userData.isAccentFur) {
          // Amethyst-indigo accents (spikes, bills, beaks, hooves) with electric cyan-violet rim
          mat.color.setHex(0x2e2457);
          mat.roughness = 0.56;
          mat.metalness = 0.18;
          mat.sheen = 1.0;
          mat.sheenRoughness = 0.24;
          mat.sheenColor.setHex(0x38e8ff);
          mat.clearcoat = Math.max(b.clearcoat, 0.2);
          mat.clearcoatRoughness = 0.26;
          mat.emissive.setHex(0x281554);
          mat.emissiveIntensity = 0.24;
        } else if (b.origLum <= 0.16) {
          // Abyssal obsidian markings with glowing neon-violet rim
          mat.color.setHex(0x121422);
          mat.roughness = 0.62;
          mat.metalness = 0.18;
          mat.sheen = 1.0;
          mat.sheenRoughness = 0.23;
          mat.sheenColor.setHex(0xc77dff);
          mat.clearcoat = 0.14;
          mat.clearcoatRoughness = 0.28;
          mat.emissive.setHex(0x221142);
          mat.emissiveIntensity = 0.24;
        } else {
          // Velvety obsidian charcoal-indigo coat with vivid violet rim glow
          mat.color.setHex(0x1c1f36);
          mat.roughness = 0.64;
          mat.metalness = 0.16;
          mat.sheen = 1.0;
          mat.sheenRoughness = 0.24;
          mat.sheenColor.setHex(0xb565ff);
          mat.clearcoat = 0.12;
          mat.clearcoatRoughness = 0.3;
          mat.emissive.setHex(0x1d123b);
          mat.emissiveIntensity = 0.21;
        }
      }

      let furNormScale = nextSkin === 'golden' ? 0.15 : b.normalScaleVal;
      // Progressive cold-water hypothermia frosty cyan chill tint (0..1)
      if (chillT > 0) {
        mat.color.lerp(frostBodyColor, chillT * 0.68);
        mat.sheenColor.lerp(frostSheenColor, chillT * 0.82);
        mat.emissive.lerp(frostEmissiveColor, chillT * 0.75);
        mat.emissiveIntensity = Math.min(0.46, mat.emissiveIntensity + chillT * 0.22);
        mat.roughness = THREE.MathUtils.lerp(mat.roughness, 0.34, chillT * 0.55);
        furNormScale = THREE.MathUtils.lerp(furNormScale, 0.12, chillT * 0.4);
      }
      if (mat.normalMap) {
        mat.normalScale.set(furNormScale, furNormScale);
      }
    }
    if (rig.hitFlashTimer > 0) {
      this.applyHitFlashTint(rig);
    }
  }

  private collectSkinBackups(rig: AnimalRig): SkinMaterialBackup[] {
    const skipRoots = new Set<THREE.Object3D>([
      rig.koEyes,
      rig.happyEyes,
      rig.shockMouth,
      rig.weaponMount,
      rig.crownMesh,
      rig.ultAuraGroup,
      rig.reviveHaloGroup,
      rig.streakFlameGroup,
      rig.frozenCube,
      rig.shockRing,
      rig.guardBubbleMesh,
      rig.chargeGlow,
      rig.exhaustSweatGroup,
      ...Object.values(rig.accessoryNodes),
    ]);
    if (rig.builtInCollar) {
      skipRoots.add(rig.builtInCollar);
    }

    const seen = new Set<THREE.MeshPhysicalMaterial>();
    const backups: SkinMaterialBackup[] = [];

    const visit = (node: THREE.Object3D): void => {
      if (skipRoots.has(node)) return;
      if (node instanceof THREE.Mesh) {
        const mats = Array.isArray(node.material) ? node.material : [node.material];
        for (const m of mats) {
          if (!(m instanceof THREE.MeshPhysicalMaterial)) continue;
          if (seen.has(m)) continue;
          // Preserve glossy acrylic eyes, irises, noses, teeth & claws, plus dark facial linework
          if (m.clearcoat >= 0.85 || m.userData.noSkin) continue;
          seen.add(m);
          const origLum = 0.2126 * m.color.r + 0.7152 * m.color.g + 0.0722 * m.color.b;
          backups.push({
            mat: m,
            colorHex: m.color.getHex(),
            sheenColorHex: m.sheenColor.getHex(),
            emissiveHex: m.emissive.getHex(),
            emissiveIntensity: m.emissiveIntensity,
            roughness: m.roughness,
            metalness: m.metalness,
            sheen: m.sheen,
            sheenRoughness: m.sheenRoughness,
            clearcoat: m.clearcoat,
            clearcoatRoughness: m.clearcoatRoughness,
            normalScaleVal: m.normalScale ? m.normalScale.x : 0.18,
            origLum,
          });
        }
      }
      for (const child of node.children) {
        visit(child);
      }
    };

    for (const part of rig.proceduralParts) {
      visit(part);
    }
    if (rig.hasCustomModel) {
      visit(rig.customModelContainer);
    }
    return backups;
  }

  public setRigLoadout(rig: AnimalRig, loadout?: Partial<AccessoryLoadout> | null): void {
    const next = normalizeLoadout(loadout);
    rig.loadout = next;
    rig.accessory = loadoutPrimaryAccessory(next);

    const wearBeanie = next.head === 'beanie';
    const wearCrown = next.head === 'crown';
    const wearSantaHat = next.head === 'santa_hat';
    const wearAntlers = next.head === 'reindeer_antlers';
    const wearAnyHead = wearBeanie || wearCrown || wearSantaHat || wearAntlers;
    const wearCuffHat = wearBeanie || wearSantaHat;

    rig.accessoryNodes.beanie.visible = wearBeanie;
    rig.accessoryNodes.crown.visible = wearCrown;
    rig.accessoryNodes.santa_hat.visible = wearSantaHat;
    rig.accessoryNodes.reindeer_antlers.visible = wearAntlers;
    rig.accessoryNodes.goggles.visible = next.eyes === 'goggles';
    rig.accessoryNodes.sunglasses.visible = next.eyes === 'sunglasses';
    rig.accessoryNodes.scarf.visible = next.back === 'scarf';
    rig.accessoryNodes.cape.visible = next.back === 'cape';
    rig.accessoryNodes.angel_wings.visible = next.back === 'angel_wings';

    if (rig.hasCustomModel && rig.customGlbFit) {
      if (rig.builtInCollar) rig.builtInCollar.visible = false;
      if (rig.headTuftGroup) rig.headTuftGroup.visible = false;

      // Hide built-in .glb collar & hanging charm under wool scarf so pendants never poke through knit wool
      const showGlbCollar = next.back !== 'scarf';
      for (let i = 0; i < rig.customCollarMeshes.length; i++) {
        rig.customCollarMeshes[i].visible = showGlbCollar;
      }

      const preset = CUSTOM_GLB_SPECIES_ANCHORS[rig.animal];
      if (preset) {
        rig.headPivot.position.set(
          preset.headPivot[0],
          preset.headPivot[1],
          preset.headPivot[2]
        );

        rig.accessoryNodes.beanie.position.set(
          preset.beanie.pos[0],
          preset.beanie.pos[1],
          preset.beanie.pos[2]
        );
        rig.accessoryNodes.beanie.rotation.x = preset.beanie.rotX ?? -0.14;
        rig.accessoryNodes.beanie.scale.setScalar(preset.beanie.scale);

        rig.accessoryNodes.santa_hat.position.set(
          preset.santaHat.pos[0],
          preset.santaHat.pos[1],
          preset.santaHat.pos[2]
        );
        rig.accessoryNodes.santa_hat.rotation.x = preset.santaHat.rotX ?? -0.13;
        rig.accessoryNodes.santa_hat.scale.setScalar(preset.santaHat.scale);

        rig.accessoryNodes.reindeer_antlers.position.set(
          preset.reindeerAntlers.pos[0],
          preset.reindeerAntlers.pos[1],
          preset.reindeerAntlers.pos[2]
        );
        rig.accessoryNodes.reindeer_antlers.rotation.x = preset.reindeerAntlers.rotX ?? -0.06;
        rig.accessoryNodes.reindeer_antlers.scale.setScalar(preset.reindeerAntlers.scale);

        rig.accessoryNodes.crown.position.set(
          preset.crown.pos[0],
          preset.crown.pos[1],
          preset.crown.pos[2]
        );
        rig.accessoryNodes.crown.rotation.x = preset.crown.rotX ?? -0.06;
        rig.accessoryNodes.crown.scale.setScalar(preset.crown.scale);

        rig.crownMesh.position.set(
          0,
          wearCuffHat || wearAntlers ? preset.crownLeaderHatY : preset.crownLeaderY,
          0
        );

        rig.accessoryNodes.sunglasses.position.set(
          preset.sunglasses.pos[0],
          preset.sunglasses.pos[1],
          preset.sunglasses.pos[2]
        );
        rig.accessoryNodes.sunglasses.rotation.x = preset.sunglasses.rotX ?? 0;
        rig.accessoryNodes.sunglasses.scale.setScalar(preset.sunglasses.scale);

        const gBase = preset.goggles;
        rig.accessoryNodes.goggles.rotation.x = gBase.rotX ?? 0;
        if (wearCuffHat && next.eyes === 'goggles') {
          rig.accessoryNodes.goggles.position.set(
            gBase.pos[0],
            gBase.pos[1] - 0.014,
            gBase.pos[2] + 0.026
          );
          rig.accessoryNodes.goggles.scale.set(
            gBase.scale * 1.05,
            gBase.scale * 1.02,
            gBase.scale * 1.06
          );
        } else {
          rig.accessoryNodes.goggles.position.set(gBase.pos[0], gBase.pos[1], gBase.pos[2]);
          rig.accessoryNodes.goggles.scale.setScalar(gBase.scale);
        }
      } else {
        // Automatic fallback fit for any user-uploaded custom .glb file
        const fit = rig.customGlbFit;
        const hs = fit.headScale;
        const headPivotY = fit.eyeY - 0.055 * hs;
        rig.headPivot.position.set(0, headPivotY, fit.headCenterZ);

        const localCrownTop = (fit.crownY - headPivotY) / hs;
        rig.accessoryNodes.beanie.position.set(0, localCrownTop - 0.095, -0.025);
        rig.accessoryNodes.beanie.rotation.x = -0.16;
        rig.accessoryNodes.beanie.scale.setScalar(0.9);
        rig.accessoryNodes.santa_hat.position.set(0, localCrownTop - 0.09, -0.025);
        rig.accessoryNodes.santa_hat.rotation.x = -0.15;
        rig.accessoryNodes.santa_hat.scale.setScalar(0.9);
        rig.accessoryNodes.reindeer_antlers.position.set(0, localCrownTop - 0.1, -0.035);
        rig.accessoryNodes.reindeer_antlers.rotation.x = -0.06;
        rig.accessoryNodes.reindeer_antlers.scale.setScalar(0.98);
        rig.accessoryNodes.crown.position.set(0, localCrownTop - 0.015, 0.0);
        rig.accessoryNodes.crown.rotation.x = -0.06;
        rig.accessoryNodes.crown.scale.setScalar(0.88);
        rig.crownMesh.position.set(
          0,
          wearCuffHat || wearAntlers ? localCrownTop + 0.175 : localCrownTop + 0.04,
          0
        );

        const eyeLocalZOff = THREE.MathUtils.clamp(
          (fit.eyeFrontZ - fit.headCenterZ) / hs - 0.34,
          -0.16,
          0.18
        );
        rig.accessoryNodes.sunglasses.position.set(0, 0.008, eyeLocalZOff);
        rig.accessoryNodes.sunglasses.rotation.x = 0;
        rig.accessoryNodes.sunglasses.scale.setScalar(0.96);
        rig.accessoryNodes.goggles.rotation.x = 0.02;
        if (wearCuffHat && next.eyes === 'goggles') {
          rig.accessoryNodes.goggles.position.set(0, -0.032, eyeLocalZOff + 0.028);
          rig.accessoryNodes.goggles.scale.set(0.96, 0.93, 0.97);
        } else {
          rig.accessoryNodes.goggles.position.set(0, -0.022, eyeLocalZOff);
          rig.accessoryNodes.goggles.scale.setScalar(0.92);
        }
      }

      if (wearCrown) {
        rig.crownMesh.visible = false;
      }
      rig.customBaseHeadPivotPos.copy(rig.headPivot.position);
      if (rig.customExtras?.hasSkeleton) {
        this.syncCustomBoneAttachments(rig);
      }
      return;
    }

    // Standard procedural plush accessory alignment
    rig.headPivot.position.set(0, 0.44, 0.04);
    rig.accessoryNodes.beanie.position.set(0, 0.215, -0.02);
    rig.accessoryNodes.beanie.rotation.x = -0.14;
    rig.accessoryNodes.beanie.scale.setScalar(1);
    rig.accessoryNodes.santa_hat.position.set(0, 0.218, -0.02);
    rig.accessoryNodes.santa_hat.rotation.x = -0.13;
    rig.accessoryNodes.santa_hat.scale.setScalar(1);
    rig.accessoryNodes.reindeer_antlers.position.set(0, 0.242, 0.0);
    rig.accessoryNodes.reindeer_antlers.rotation.x = -0.06;
    rig.accessoryNodes.reindeer_antlers.scale.setScalar(1);
    rig.accessoryNodes.crown.position.set(0, 0.345, 0.01);
    rig.accessoryNodes.crown.rotation.x = -0.06;
    rig.accessoryNodes.crown.scale.setScalar(1);
    rig.accessoryNodes.sunglasses.position.set(0, 0, 0);
    rig.accessoryNodes.sunglasses.rotation.x = 0;
    rig.accessoryNodes.sunglasses.scale.setScalar(1);
    rig.accessoryNodes.goggles.rotation.x = 0;

    // When wearing Beanie or Santa Hat with Aviator Goggles, seat the goggle strap snugly outside the cuff
    if (wearCuffHat && next.eyes === 'goggles') {
      rig.accessoryNodes.goggles.position.set(0, -0.008, 0.028);
      rig.accessoryNodes.goggles.scale.set(1.06, 1.02, 1.07);
    } else {
      rig.accessoryNodes.goggles.position.set(0, 0, 0);
      rig.accessoryNodes.goggles.scale.set(1, 1, 1);
    }

    if (rig.builtInCollar) {
      rig.builtInCollar.visible = next.back !== 'scarf';
    }

    if (rig.headTuftGroup) {
      rig.headTuftGroup.visible = !wearAnyHead;
    }

    if (wearCrown) {
      rig.crownMesh.visible = false;
    }
    rig.crownMesh.position.set(0, wearCuffHat || wearAntlers ? 0.58 : 0.44, 0);
  }

  public setRigAccessory(rig: AnimalRig, accessory: AccessoryId): void {
    this.setRigLoadout(rig, normalizeLoadout(undefined, accessory));
  }

  public applyCustomModel(rig: AnimalRig, customLoader: CustomModelLoader): void {
    // Clear any active combat hit-flash and restore baseline skin backups before swapping hierarchy
    const hadFlash = rig.hitFlashApplied;
    rig.hitFlashTimer = 0;
    rig.hitFlashApplied = false;
    const savedSkin = rig.skin;
    const savedChillQuant = rig.appliedChillQuant;
    if (
      rig.skinBackups.length > 0 &&
      (rig.skin !== 'classic' || rig.appliedChillQuant !== 0 || hadFlash)
    ) {
      rig.skin = 'classic';
      rig.appliedChillQuant = 0;
      this.applySkinAndChill(rig);
    }

    const inst = customLoader.instantiate(rig.animal);
    if (rig.customMixer) {
      rig.customMixer.stopAllAction();
      rig.customMixer = null;
    }

    // Detach shared rig nodes before clearing customModelContainer so we never drop them
    if (rig.headPivot.parent === rig.customModelContainer) {
      rig.bodyPivot.add(rig.headPivot);
    }
    for (const backKey of ['scarf', 'cape', 'angel_wings'] as const) {
      const node = rig.accessoryNodes[backKey];
      if (node.parent === rig.customModelContainer) {
        rig.bodyPivot.add(node);
      }
    }
    if (rig.weaponMount.parent === rig.customModelContainer) {
      rig.bodyPivot.add(rig.weaponMount);
    }
    if (rig.chargeGlow.parent === rig.weaponMount) {
      rig.rightArmLimb.add(rig.chargeGlow);
      rig.chargeGlow.position.set(0.028, -0.222, 0.028);
    }

    // Dispose any previously instantiated cloned .glb materials (shared geometries & textures stay protected!)
    disposeRigHierarchy(rig.customModelContainer);
    rig.customModelContainer.clear();
    rig.customCollarMeshes.length = 0;

    if (!inst) {
      rig.hasCustomModel = false;
      rig.customGlbFit = null;
      rig.customExtras = null;
      rig.customXrayDimmed = false;
      rig.customModelContainer.visible = false;
      rig.customModelContainer.position.set(0, 0, 0);
      rig.customModelContainer.rotation.set(0, 0, 0);
      rig.customModelContainer.scale.set(1, 1, 1);

      rig.headPivot.position.set(0, 0.44, 0.04);
      rig.headPivot.scale.set(1, 1, 1);
      rig.accessoryNodes.scarf.position.set(0, 0, 0);
      rig.accessoryNodes.scarf.scale.set(1, 1, 1);
      rig.accessoryNodes.cape.position.set(0, 0, 0);
      rig.accessoryNodes.cape.rotation.x = 0;
      rig.accessoryNodes.cape.scale.set(1, 1, 1);
      rig.accessoryNodes.angel_wings.position.set(0, 0.155, -0.268);
      rig.accessoryNodes.angel_wings.scale.set(1, 1, 1);

      for (const part of rig.proceduralParts) part.visible = true;
      if (rig.weaponMount.parent !== rig.rightArmPivot) {
        rig.rightArmPivot.add(rig.weaponMount);
        rig.weaponMount.position.set(0.025, -0.22, 0.055);
        rig.weaponMount.rotation.set(0, 0, 0);
      }

      rig.skinBackups = this.collectSkinBackups(rig);
      rig.skin = savedSkin;
      rig.appliedChillQuant = savedChillQuant;
      this.applySkinAndChill(rig);
      this.setRigLoadout(rig, rig.loadout);
      return;
    }

    rig.customExtras = inst.extras ?? null;
    rig.customSkelState = createDefaultCustomSkeletalState();
    rig.customXrayDimmed = false;

    const preset = CUSTOM_GLB_SPECIES_ANCHORS[rig.animal];
    const resolvedFit: CustomGlbFitMeta = preset
      ? {
          ...inst.fit,
          headScale: preset.headScale,
          headCenterZ: preset.headPivot[2],
        }
      : inst.fit;

    rig.hasCustomModel = true;
    rig.customGlbFit = resolvedFit;
    rig.customModelContainer.add(inst.group);
    rig.customModelContainer.visible = true;
    // Initial flush container Y (0.034 -> -0.06 + 0.034 - 0.52 = -0.546, exact midpoint of Menu -0.544 & Arena -0.548)
    rig.curCustomY = 0.034;
    rig.curCustomZ = 0;
    rig.curCustomRotX = 0;
    rig.curCustomRotY = 0;
    rig.curCustomRotZ = 0;
    rig.curCustomSquash = 0;
    rig.customModelContainer.position.set(0, 0.034, 0);
    rig.customModelContainer.rotation.set(0, 0, 0);
    rig.customModelContainer.scale.set(1, 1, 1);
    rig.customMixer = inst.mixer;

    inst.group.traverse((obj) => {
      if (obj.userData?.isBuiltInGlbCollar) {
        rig.customCollarMeshes.push(obj);
      }
    });

    for (const part of rig.proceduralParts) part.visible = false;
    if (rig.builtInCollar) rig.builtInCollar.visible = false;
    if (rig.headTuftGroup) rig.headTuftGroup.visible = false;

    // Parent headPivot, back accessories, weaponMount & chargeGlow onto customModelContainer so they follow every .glb bounce/roll/lunge!
    const fit = resolvedFit;
    rig.customModelContainer.add(rig.headPivot);
    rig.headPivot.scale.setScalar(fit.headScale);

    rig.customModelContainer.add(rig.accessoryNodes.scarf);
    rig.customModelContainer.add(rig.accessoryNodes.cape);
    rig.customModelContainer.add(rig.accessoryNodes.angel_wings);
    rig.customModelContainer.add(rig.weaponMount);

    if (preset) {
      rig.accessoryNodes.scarf.position.set(
        preset.scarf.pos[0],
        preset.scarf.pos[1],
        preset.scarf.pos[2]
      );
      rig.accessoryNodes.scarf.scale.setScalar(preset.scarf.scale);

      rig.accessoryNodes.cape.position.set(
        preset.cape.pos[0],
        preset.cape.pos[1],
        preset.cape.pos[2]
      );
      rig.accessoryNodes.cape.rotation.x = preset.cape.rotX ?? 0;
      rig.accessoryNodes.cape.scale.setScalar(preset.cape.scale);

      rig.accessoryNodes.angel_wings.position.set(
        preset.angelWings.pos[0],
        preset.angelWings.pos[1],
        preset.angelWings.pos[2]
      );
      rig.accessoryNodes.angel_wings.scale.setScalar(preset.angelWings.scale);

      rig.weaponMount.position.set(
        preset.weaponMount[0],
        preset.weaponMount[1],
        preset.weaponMount[2]
      );
    } else {
      const backScale = 0.82;
      const neckYOff = fit.neckY - 0.23 * backScale;
      rig.accessoryNodes.scarf.position.set(0, neckYOff, 0.02);
      rig.accessoryNodes.scarf.scale.setScalar(backScale);

      rig.accessoryNodes.cape.position.set(0, neckYOff, fit.backZ + 0.16);
      rig.accessoryNodes.cape.rotation.x = 0;
      rig.accessoryNodes.cape.scale.setScalar(backScale);

      rig.accessoryNodes.angel_wings.position.set(0, fit.neckY - 0.01, fit.backZ - 0.01);
      rig.accessoryNodes.angel_wings.scale.setScalar(0.86);

      rig.weaponMount.position.set(0.54, fit.neckY - 0.2, 0.08);
    }
    rig.weaponMount.rotation.set(0, 0, 0);

    rig.weaponMount.add(rig.chargeGlow);
    rig.chargeGlow.position.set(0, 0, 0);

    rig.skinBackups = this.collectSkinBackups(rig);
    rig.skin = savedSkin;
    rig.appliedChillQuant = savedChillQuant;
    this.applySkinAndChill(rig);
    this.setRigLoadout(rig, rig.loadout);

    // Cache base container-space accessory anchor positions & apply initial A-pose for rigged models
    rig.customBaseHeadPivotPos.copy(rig.headPivot.position);
    rig.customBaseScarfPos.copy(rig.accessoryNodes.scarf.position);
    rig.customBaseCapePos.copy(rig.accessoryNodes.cape.position);
    rig.customBaseWingsPos.copy(rig.accessoryNodes.angel_wings.position);
    if (rig.customExtras?.hasSkeleton) {
      this.applyCustomSkeletonPose(rig);
      this.syncCustomBoneAttachments(rig);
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
      rig.teamRing.visible = false;
      return;
    }

    const sizeScale = Math.max(0.5, rig.curSizeScale || 1);
    const invScale = 1 / sizeScale;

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
      if (rig.activeTeam !== null) {
        rig.teamRing.visible = true;
        rig.teamRing.position.y = -0.495;
        rig.teamRing.scale.setScalar(0.96 + Math.sin(time * 4.5) * 0.04);
      } else {
        rig.teamRing.visible = false;
      }
      if (rig.reviveHaloGroup.visible) {
        rig.reviveHaloGroup.position.y = -0.492;
      }
      const ultFloorFallback = rig.ultAuraGroup.userData.floorGroup as THREE.Group | undefined;
      if (ultFloorFallback) {
        ultFloorFallback.position.y = -0.488;
      }
      return;
    }

    const heightAbove = Math.max(0, currentY - groundY - 0.55 * sizeScale);
    const localSurfaceY = groundY - currentY;

    rig.contactShadow.visible = heightAbove < 6.5;
    if (rig.contactShadow.visible) {
      rig.contactShadow.position.y = (localSurfaceY + 0.022) * invScale;
      const scale = THREE.MathUtils.clamp(1 - heightAbove * 0.11, 0.36, 1.0);
      rig.contactShadow.scale.setScalar(scale);
      const mat = rig.contactShadow.material as THREE.MeshBasicMaterial;
      mat.opacity = 0.46 * THREE.MathUtils.clamp(1 - heightAbove * 0.15, 0.12, 1.0);
    }

    if (isLocalPlayer) {
      rig.localRing.visible = true;
      rig.localRing.position.y = (localSurfaceY + 0.03) * invScale;
      const pulse = 0.95 + Math.sin(time * 5.5) * 0.06;
      rig.localRing.scale.setScalar(pulse);
    } else {
      rig.localRing.visible = false;
    }

    if (rig.activeTeam !== null) {
      rig.teamRing.visible = true;
      rig.teamRing.position.y = (localSurfaceY + 0.032) * invScale;
      const tPulse = 0.97 + Math.sin(time * 4.5) * 0.035;
      rig.teamRing.scale.setScalar(tPulse);
    } else {
      rig.teamRing.visible = false;
    }

    if (rig.reviveHaloGroup.visible) {
      rig.reviveHaloGroup.position.y = (localSurfaceY + 0.036) * invScale;
    }
    const ultFloor = rig.ultAuraGroup.userData.floorGroup as THREE.Group | undefined;
    if (ultFloor) {
      ultFloor.position.y =
        heightAbove < 3.2 ? (localSurfaceY + 0.038) * invScale : -0.488;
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
    if (!visible) {
      if (rig.hitFlashTimer > 0 || rig.hitFlashApplied) {
        rig.hitFlashTimer = 0;
        rig.hitFlashApplied = false;
        this.applySkinAndChill(rig);
      }
      return;
    }

    const facing = options?.renderFacing ?? snapshot.facing;
    rig.root.rotation.y = facing + snapshot.spinY;

    // Zero-allocation loadout dirty check for 10-player 60fps hot loop
    const fallbackAcc = snapshot.accessory ?? 'none';
    let desiredHead: AccessoryLoadout['head'] =
      fallbackAcc === 'beanie' ||
      fallbackAcc === 'crown' ||
      fallbackAcc === 'santa_hat' ||
      fallbackAcc === 'reindeer_antlers'
        ? fallbackAcc
        : 'none';
    let desiredEyes: AccessoryLoadout['eyes'] =
      fallbackAcc === 'goggles' || fallbackAcc === 'sunglasses' ? fallbackAcc : 'none';
    let desiredBack: AccessoryLoadout['back'] =
      fallbackAcc === 'scarf' || fallbackAcc === 'cape' || fallbackAcc === 'angel_wings'
        ? fallbackAcc
        : 'none';
    const sl = snapshot.loadout;
    if (sl) {
      if (
        sl.head === 'none' ||
        sl.head === 'beanie' ||
        sl.head === 'crown' ||
        sl.head === 'santa_hat' ||
        sl.head === 'reindeer_antlers'
      ) {
        desiredHead = sl.head;
      }
      if (sl.eyes === 'none' || sl.eyes === 'goggles' || sl.eyes === 'sunglasses') {
        desiredEyes = sl.eyes;
      }
      if (
        sl.back === 'none' ||
        sl.back === 'scarf' ||
        sl.back === 'cape' ||
        sl.back === 'angel_wings'
      ) {
        desiredBack = sl.back;
      }
    }
    if (
      rig.loadout.head !== desiredHead ||
      rig.loadout.eyes !== desiredEyes ||
      rig.loadout.back !== desiredBack
    ) {
      this.setRigLoadout(rig, { head: desiredHead, eyes: desiredEyes, back: desiredBack });
    }

    const desiredSkin: SkinId = snapshot.skin ?? 'classic';
    if (rig.skin !== desiredSkin) {
      this.setRigSkin(rig, desiredSkin);
    }

    const targetSizeScale = THREE.MathUtils.clamp(snapshot.sizeScale ?? 1, 0.5, 2.5);
    rig.curSizeScale = dampVal(rig.curSizeScale, targetSizeScale, 10, dt);
    rig.root.scale.setScalar(rig.curSizeScale);

    // Progressive cold-water hypothermia frosty cyan chill tint (0..1)
    const targetChill = snapshot.alive ? THREE.MathUtils.clamp(snapshot.chillProgress ?? 0, 0, 1) : 0;
    rig.curChillProgress = dampVal(rig.curChillProgress, targetChill, 12, dt);
    const nextChillQuant = Math.round(rig.curChillProgress * 24);
    if (nextChillQuant !== rig.appliedChillQuant) {
      rig.appliedChillQuant = nextChillQuant;
      this.applySkinAndChill(rig);
    }

    // 2nd-order spring-damper active ragdoll momentum across head, torso, ears, arms, legs & tail
    const worldX = rig.root.position.x;
    const worldY = rig.root.position.y;
    const worldZ = rig.root.position.z;
    const simDt = Math.min(Math.max(dt, 1 / 240), 0.05);
    if (
      !rig.hasPrevWorldPos ||
      Math.hypot(worldX - rig.prevWorldX, worldY - rig.prevWorldY, worldZ - rig.prevWorldZ) > 3.5
    ) {
      rig.hasPrevWorldPos = true;
      rig.prevWorldX = worldX;
      rig.prevWorldY = worldY;
      rig.prevWorldZ = worldZ;
    } else if (dt > 1e-4) {
      const renderVx = (worldX - rig.prevWorldX) / simDt;
      const renderVy = (worldY - rig.prevWorldY) / simDt;
      const renderVz = (worldZ - rig.prevWorldZ) / simDt;
      rig.prevWorldX = worldX;
      rig.prevWorldY = worldY;
      rig.prevWorldZ = worldZ;

      const dvx = (snapshot.vx - rig.prevVx) * 0.65 + (renderVx - rig.prevVx) * 0.35;
      const dvy = (snapshot.vy - rig.prevVy) * 0.65 + (renderVy - rig.prevVy) * 0.35;
      const dvz = (snapshot.vz - rig.prevVz) * 0.65 + (renderVz - rig.prevVz) * 0.35;
      const yaw = rig.root.rotation.y;
      const sinY = Math.sin(yaw);
      const cosY = Math.cos(yaw);
      const localForwardDv = dvx * sinY + dvz * cosY;
      const localRightDv = dvx * cosY - dvz * sinY;

      const impX = THREE.MathUtils.clamp(-localForwardDv * 0.38, -4.8, 4.8);
      const impZ = THREE.MathUtils.clamp(localRightDv * 0.38, -4.8, 4.8);
      const impY = THREE.MathUtils.clamp(-dvy * 0.22, -3.2, 3.2);
      rig.ragTorsoVelX += impX;
      rig.ragTorsoVelZ += impZ;
      rig.ragHeadVelX += impX * 1.42 + impY;
      rig.ragHeadVelZ += impZ * 1.42;
    }

    const torsoAccX = -rig.ragTorsoAngleX * 135 - rig.ragTorsoVelX * 10.8;
    const torsoAccZ = -rig.ragTorsoAngleZ * 135 - rig.ragTorsoVelZ * 10.8;
    rig.ragTorsoVelX += torsoAccX * simDt;
    rig.ragTorsoVelZ += torsoAccZ * simDt;
    rig.ragTorsoAngleX = THREE.MathUtils.clamp(
      rig.ragTorsoAngleX + rig.ragTorsoVelX * simDt,
      -0.38,
      0.38
    );
    rig.ragTorsoAngleZ = THREE.MathUtils.clamp(
      rig.ragTorsoAngleZ + rig.ragTorsoVelZ * simDt,
      -0.38,
      0.38
    );

    const headAccX = -rig.ragHeadAngleX * 165 - rig.ragHeadVelX * 9.2;
    const headAccZ = -rig.ragHeadAngleZ * 165 - rig.ragHeadVelZ * 9.2;
    rig.ragHeadVelX += headAccX * simDt;
    rig.ragHeadVelZ += headAccZ * simDt;
    rig.ragHeadAngleX = THREE.MathUtils.clamp(
      rig.ragHeadAngleX + rig.ragHeadVelX * simDt,
      -0.48,
      0.48
    );
    rig.ragHeadAngleZ = THREE.MathUtils.clamp(
      rig.ragHeadAngleZ + rig.ragHeadVelZ * simDt,
      -0.48,
      0.48
    );

    if (rig.customMixer) {
      rig.customMixer.update(dt);
    }

    if (rig.wasGrounded && !snapshot.grounded && snapshot.vy > 3.2) {
      rig.squash = Math.min(0.3, 0.22 + Math.max(0, snapshot.vy - 3.2) * 0.018);
      rig.squashVel = 1.1;
    } else if (!rig.wasGrounded && snapshot.grounded) {
      const impactFallSpeed = Math.max(0, -rig.prevVy);
      const landCrunch = THREE.MathUtils.clamp(0.24 + impactFallSpeed * 0.018, 0.24, 0.36);
      rig.squash = -landCrunch;
      rig.squashVel = -1.35;
    }
    rig.wasGrounded = snapshot.grounded;

    // 75ms White Combat Hit-Flash + tactile heavy-impact squash crunch
    if (rig.hitFlashTimer > 0) {
      rig.hitFlashTimer = Math.max(0, rig.hitFlashTimer - dt);
    }
    const suddenDv =
      rig.prevHp >= 0
        ? Math.hypot(
            snapshot.vx - rig.prevVx,
            snapshot.vy - rig.prevVy,
            snapshot.vz - rig.prevVz
          )
        : 0;
    const hpDrop = rig.prevHp >= 0 ? rig.prevHp - snapshot.hp : 0;

    if (
      rig.prevHp >= 0 &&
      snapshot.alive &&
      (hpDrop >= 4 ||
        suddenDv > 6.5 ||
        (rig.prevAction !== 'ko' && snapshot.action === 'ko') ||
        (rig.prevAction !== 'parry' && snapshot.action === 'parry'))
    ) {
      rig.hitFlashTimer = 0.075;
    }

    if (rig.hitFlashTimer > 0) {
      this.applyHitFlashTint(rig);
    } else if (rig.hitFlashApplied) {
      rig.hitFlashApplied = false;
      this.applySkinAndChill(rig);
    }

    // Impact squash-and-stretch on sudden knockback spikes, heavy hits, parry pop, or high-speed launch
    if (rig.prevHp >= 0 && snapshot.alive) {
      if (
        suddenDv > 5.5 ||
        hpDrop >= 4 ||
        (rig.prevAction !== 'ko' && snapshot.action === 'ko')
      ) {
        const hitCrunch = Math.min(
          0.4,
          0.21 + suddenDv * 0.016 + Math.max(0, hpDrop) * 0.005
        );
        rig.squash = Math.min(rig.squash, -hitCrunch);
        rig.squashVel = -1.6;
      } else if (rig.prevAction !== 'parry' && snapshot.action === 'parry') {
        rig.squash = Math.max(rig.squash, 0.22);
        rig.squashVel = 1.4;
      } else if (
        !snapshot.grounded &&
        Math.hypot(snapshot.vx, snapshot.vy, snapshot.vz) > 10.5 &&
        rig.squash < 0.14
      ) {
        rig.squash = 0.14;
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
      if (
        rig.prevAction === 'carrying' ||
        rig.prevWeaponType === 'bomb' ||
        rig.prevWeaponType === 'sticky_bomb' ||
        rig.prevWeaponType === 'banana'
      ) {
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

    // Normalize bodyRotY after 360° haymaker / ultimate spin & bodyRotX after 360° dodge / panda bowling roll so we never unwind backward
    const isUltActiveForWrap =
      snapshot.alive &&
      snapshot.action !== 'ko' &&
      (snapshot.action === 'ultimate' || (snapshot.ultActiveTimer ?? 0) > 0);
    const isUltSpinY =
      isUltActiveForWrap &&
      (snapshot.animal === 'penguin' ||
        snapshot.animal === 'croc' ||
        snapshot.animal === 'otter' ||
        snapshot.animal === 'duck');
    const isUltRollX = isUltActiveForWrap && snapshot.animal === 'panda';

    if ((snapshot.action !== 'punch' || rig.punchVariant !== 'haymaker') && !isUltSpinY) {
      rig.curBodyRotY = Math.atan2(Math.sin(rig.curBodyRotY), Math.cos(rig.curBodyRotY));
    }
    if (snapshot.action === 'dodge' && rig.prevAction !== 'dodge') {
      const initDodge = snapshot.dodgeTimer ?? snapshot.actionTimer;
      rig.dodgeDuration = Math.max(0.24, initDodge > 0.05 ? initDodge : 0.32);
    } else if (snapshot.action !== 'dodge' && !isUltRollX) {
      rig.curBodyRotX = Math.atan2(Math.sin(rig.curBodyRotX), Math.cos(rig.curBodyRotX));
    }

    const squashForce = -rig.squash * 132 - rig.squashVel * 14.5;
    rig.squashVel += squashForce * simDt;
    rig.squash = THREE.MathUtils.clamp(rig.squash + rig.squashVel * simDt, -0.42, 0.36);
    const sy = 1 + rig.squash;
    const sxz = 1 / Math.sqrt(Math.max(0.62, sy));

    const isCarried = snapshot.grabbedById !== null;
    let earTarget = THREE.MathUtils.clamp(
      -snapshot.vy * 0.045 + rig.ragHeadAngleX * 0.65,
      -0.52,
      0.52
    );
    if (isCarried) earTarget += snapshot.grabPart === 'foot' ? -0.48 : 0.45;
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
    const isFrozen = (snapshot.frozenTimer ?? 0) > 0;
    const isShocked = (snapshot.shockedTimer ?? 0) > 0;
    const isLedgeGrab = snapshot.action === 'ledge_grab' || Boolean(snapshot.ledgeGrabbing);
    const isSwimming = snapshot.action === 'swim' || Boolean(snapshot.swimming);
    const isClimbing = snapshot.action === 'climb' || Boolean(snapshot.climbing);
    const isAnchored = snapshot.action === 'anchored' || Boolean(snapshot.anchoredPropId);
    const isExhausted = snapshot.action === 'exhausted' || Boolean(snapshot.exhausted);
    const isDowned =
      snapshot.alive && (snapshot.action === 'downed' || (snapshot.downedTimer ?? 0) > 0);
    const isReviving = snapshot.alive && snapshot.action === 'reviving';
    const isUltActive =
      snapshot.alive &&
      !isKo &&
      !isDowned &&
      (snapshot.action === 'ultimate' || (snapshot.ultActiveTimer ?? 0) > 0);
    const stumbleVal = snapshot.stumbleTimer ?? 0;

    const shockEyeFlash = isShocked && Math.sin(time * 54) > 0.15;
    const isFallingFast =
      !snapshot.grounded &&
      !isClimbing &&
      (snapshot.vy < -7.5 || Math.hypot(snapshot.vx, snapshot.vy, snapshot.vz) > 12.5);
    const isColdShiver = isSwimming && (snapshot.chillProgress ?? 0) > 0.2;
    const isUltRoarMouth =
      isUltActive &&
      (snapshot.animal === 'dino' || snapshot.animal === 'duck' || snapshot.animal === 'husky');
    const isOShock =
      !isColdShiver &&
      (isUltRoarMouth ||
        stumbleVal > 0 ||
        isAnchored ||
        isFallingFast ||
        isLedgeGrab ||
        isShocked ||
        (snapshot.weaponType === 'bomb' && (options?.heldBombUrgency ?? 0) > 0.55));
    const hasActiveEmote = Boolean(snapshot.emote && snapshot.emoteTimer > 0);

    if (isKo || shockEyeFlash) {
      rig.koEyes.visible = true;
      rig.awakeEyes.visible = false;
      rig.happyEyes.visible = false;
      rig.shockMouth.visible = false;
      rig.blushDecalMat.opacity = rig.baseBlushOpacity;
    } else if (!isFrozen) {
      this.updateFacialExpressions(
        rig,
        time,
        isDowned ? 'downed' : isUltActive ? 'ultimate' : snapshot.action,
        hasActiveEmote ? snapshot.emote : null,
        isOShock,
        rig.candyChompTimer > 0,
        isExhausted || isDowned,
        isColdShiver
      );
    } else {
      rig.koEyes.visible = false;
      rig.awakeEyes.visible = true;
      rig.happyEyes.visible = false;
      rig.shockMouth.visible = false;
    }

    // Bobbing 3D cyan sweat droplets around head when exhausted
    const showSweat = !isKo && !isFrozen && snapshot.alive && isExhausted;
    rig.exhaustSweatGroup.visible = showSweat;
    if (showSweat) {
      const drops = rig.exhaustSweatGroup.children;
      for (let i = 0; i < drops.length; i++) {
        const drop = drops[i];
        const side = i % 2 === 0 ? -1 : 1;
        const phase = (time * 2.35 + i * 0.27) % 1;
        const arc = Math.sin(phase * Math.PI);
        drop.position.set(
          side * (0.29 + phase * 0.16),
          0.22 + arc * 0.11 - phase * phase * 0.24,
          0.08 + (i >= 2 ? -0.1 : 0.08)
        );
        drop.rotation.z = side * (-0.35 - phase * 0.65);
        drop.scale.setScalar(Math.max(0.01, Math.sin(phase * Math.PI) * 1.08));
      }
    }

    rig.frozenCube.visible = isFrozen;
    if (isFrozen) {
      const thawShake = (snapshot.frozenTimer ?? 0) < 0.75 ? Math.sin(time * 42) * 0.025 : 0;
      rig.frozenCube.rotation.y = thawShake;
      rig.frozenCube.scale.setScalar(1 + Math.sin(time * 16) * 0.008);
    }

    rig.shockRing.visible = isShocked;
    if (isShocked) {
      rig.shockRing.rotation.y = time * 24;
      rig.shockRing.rotation.z = Math.sin(time * 38) * 0.55;
      rig.shockRing.scale.setScalar(0.94 + Math.abs(Math.sin(time * 44)) * 0.14);
    }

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

    rig.crownMesh.visible =
      rig.loadout.head !== 'crown' &&
      Boolean(options?.isLeader && snapshot.score > 0);
    rig.localRing.visible = Boolean(options?.isLocalPlayer && snapshot.alive);

    // Species-Colored Radiant Ultimate Power Aura (action === 'ultimate' || ultActiveTimer > 0)
    rig.ultAuraGroup.visible = isUltActive;
    if (isUltActive) {
      const ultHex = ULTIMATES[snapshot.animal]?.color ?? '#facc15';
      if (rig.lastUltColorHex !== ultHex) {
        rig.lastUltColorHex = ultHex;
        const primaryCol = SCRATCH_PRIMARY_COLOR.set(ultHex);
        const brightCol = SCRATCH_BRIGHT_COLOR.copy(primaryCol).lerp(COLOR_WHITE, 0.52);
        const baseRingMat = rig.ultAuraGroup.userData.baseRingMat as THREE.MeshBasicMaterial | undefined;
        const crestMat = rig.ultAuraGroup.userData.crestMat as THREE.MeshBasicMaterial | undefined;
        const orbitMat = rig.ultAuraGroup.userData.orbitMat as THREE.MeshBasicMaterial | undefined;
        const pillarMat = rig.ultAuraGroup.userData.pillarMat as THREE.MeshBasicMaterial | undefined;
        const sparkMat = rig.ultAuraGroup.userData.sparkMat as THREE.MeshBasicMaterial | undefined;
        if (baseRingMat) baseRingMat.color.copy(primaryCol);
        if (crestMat) crestMat.color.copy(brightCol);
        if (orbitMat) orbitMat.color.copy(brightCol);
        if (pillarMat) pillarMat.color.copy(primaryCol);
        if (sparkMat) sparkMat.color.copy(brightCol);
      }

      const floorGroup = rig.ultAuraGroup.userData.floorGroup as THREE.Group | undefined;
      const crestRing = rig.ultAuraGroup.userData.crestRing as THREE.Mesh | undefined;
      const orbitA = rig.ultAuraGroup.userData.orbitA as THREE.Mesh | undefined;
      const orbitB = rig.ultAuraGroup.userData.orbitB as THREE.Mesh | undefined;
      const pillars = rig.ultAuraGroup.userData.pillars as THREE.Mesh[] | undefined;
      const sparks = rig.ultAuraGroup.userData.sparks as THREE.Mesh[] | undefined;
      const baseRingMat = rig.ultAuraGroup.userData.baseRingMat as THREE.MeshBasicMaterial | undefined;

      const uPulse = 1 + Math.sin(time * 16) * 0.085;
      if (floorGroup) {
        floorGroup.scale.set(uPulse, 1, uPulse);
        floorGroup.rotation.y = time * 3.8;
      }
      if (baseRingMat) {
        baseRingMat.opacity = 0.64 + Math.sin(time * 18) * 0.14;
      }
      if (crestRing) {
        crestRing.rotation.z = -time * 5.6;
        const cScale = 0.96 + Math.cos(time * 14) * 0.07;
        crestRing.scale.set(cScale, cScale, 1);
      }
      if (orbitA) {
        orbitA.rotation.y = time * 8.4;
        orbitA.rotation.x = 0.48 + Math.sin(time * 6) * 0.18;
      }
      if (orbitB) {
        orbitB.rotation.y = -time * 7.6;
        orbitB.rotation.z = -0.52 + Math.cos(time * 6.5) * 0.18;
      }
      if (pillars) {
        for (let i = 0; i < pillars.length; i++) {
          const pMesh = pillars[i];
          const rise = (time * 2.4 + i * (1 / pillars.length)) % 1;
          const ang = (i / pillars.length) * Math.PI * 2 + time * 3.2;
          const rad = 0.66 - rise * 0.14;
          pMesh.position.set(Math.cos(ang) * rad, -0.34 + rise * 1.18, Math.sin(ang) * rad);
          const s = Math.sin(rise * Math.PI);
          pMesh.scale.set(0.75 * s + 0.15, 1.35 * s + 0.2, 0.75 * s + 0.15);
          pMesh.rotation.y = -ang;
        }
      }
      if (sparks) {
        for (let i = 0; i < sparks.length; i++) {
          const sp = sparks[i];
          const rise = (time * 1.85 + i * 0.125) % 1;
          const ang = (i / sparks.length) * Math.PI * 2 + rise * Math.PI * 3.4 + time * 4.5;
          const rad = 0.72 - rise * 0.24;
          sp.position.set(Math.cos(ang) * rad, -0.28 + rise * 1.38, Math.sin(ang) * rad);
          sp.rotation.set(time * 10 + i, ang, time * 8);
          sp.scale.setScalar(0.24 + Math.sin(rise * Math.PI) * 0.92);
        }
      }
    }

    // Glowing Emerald Teammate Revive Progress Halo (action === 'downed' || downedTimer > 0)
    rig.reviveHaloGroup.visible = isDowned;
    if (isDowned) {
      const revProg = THREE.MathUtils.clamp(snapshot.reviveProgress ?? 0, 0, 1);
      const beaconPulse = 1 + Math.sin(time * (7 + revProg * 12)) * 0.045;
      rig.reviveHaloGroup.scale.set(beaconPulse, 1, beaconPulse);

      const outerRing = rig.reviveHaloGroup.userData.outerRing as THREE.Mesh | undefined;
      const fillDisc = rig.reviveHaloGroup.userData.fillDisc as THREE.Mesh | undefined;
      const arcSegs = rig.reviveHaloGroup.userData.arcSegs as THREE.Mesh[] | undefined;
      const crosses = rig.reviveHaloGroup.userData.crosses as THREE.Group[] | undefined;

      if (outerRing) {
        outerRing.rotation.z = time * (1.4 + revProg * 3.6);
        const oMat = outerRing.material as THREE.MeshBasicMaterial;
        oMat.opacity = 0.58 + revProg * 0.24 + Math.sin(time * 9) * 0.08;
      }
      if (fillDisc) {
        const discScale = THREE.MathUtils.lerp(0.16, 0.98, revProg);
        fillDisc.scale.set(discScale, discScale, 1);
        const fMat = fillDisc.material as THREE.MeshBasicMaterial;
        fMat.opacity = 0.12 + revProg * 0.34;
      }
      if (arcSegs) {
        const total = arcSegs.length;
        for (let i = 0; i < total; i++) {
          const seg = arcSegs[i];
          const segStart = i / total;
          const segEnd = (i + 1) / total;
          const localFill =
            revProg <= segStart
              ? 0
              : revProg >= segEnd
              ? 1
              : (revProg - segStart) / (segEnd - segStart);
          seg.visible = localFill > 0.02 || i === 0;
          const baseScale = revProg > 0.005 ? 0.35 + localFill * 0.65 : 0.45 + Math.sin(time * 8) * 0.15;
          seg.scale.set(baseScale, 1, baseScale);
          const sMat = seg.material as THREE.MeshBasicMaterial;
          sMat.opacity = revProg > 0.005 ? 0.25 + localFill * 0.65 : 0.38;
        }
      }
      if (crosses) {
        for (let i = 0; i < crosses.length; i++) {
          const cr = crosses[i];
          const rise = (time * (0.95 + revProg * 1.45) + i * 0.25) % 1;
          const ang = (i / crosses.length) * Math.PI * 2 + time * (1.4 + revProg * 2.4);
          const rad = 0.68 - rise * 0.16;
          cr.position.set(Math.cos(ang) * rad, 0.08 + rise * (0.62 + revProg * 0.42), Math.sin(ang) * rad);
          cr.rotation.y = -ang + time * 2.5;
          const cScale = Math.sin(rise * Math.PI) * (0.72 + revProg * 0.48);
          cr.scale.setScalar(Math.max(0.05, cScale));
        }
      }
    }

    // Prismatic Hex-Faceted Energy Dome Shield (Guard / Parry)
    const isParry = snapshot.action === 'parry';
    const isGuardActive =
      !isKo &&
      snapshot.alive &&
      (isParry || snapshot.action === 'guard' || Boolean(snapshot.guarding));
    rig.guardBubbleMesh.visible = isGuardActive;
    if (isGuardActive) {
      const rawGuardHp = snapshot.guardHp ?? 100;
      const guardRatio =
        rawGuardHp > 1.05
          ? THREE.MathUtils.clamp(rawGuardHp / 100, 0.18, 1)
          : THREE.MathUtils.clamp(rawGuardHp, 0.18, 1);
      const shell = rig.guardBubbleMesh.userData.shell as THREE.Mesh | undefined;
      const hexWire = rig.guardBubbleMesh.userData.hexWire as THREE.LineSegments | undefined;
      const hexRing = rig.guardBubbleMesh.userData.hexRing as THREE.Mesh | undefined;
      const ringA = rig.guardBubbleMesh.userData.ringA as THREE.Mesh | undefined;
      const ringB = rig.guardBubbleMesh.userData.ringB as THREE.Mesh | undefined;
      if (isParry) {
        const burstScale = 1.16 + Math.sin(time * 30) * 0.065;
        rig.guardBubbleMesh.scale.setScalar(burstScale);
        if (shell) {
          const sMat = shell.material as THREE.MeshPhysicalMaterial;
          sMat.color.setHex(0xffe066);
          sMat.emissive.setHex(0xff9f1c);
          sMat.emissiveIntensity = 0.48;
          sMat.opacity = 0.42 + Math.sin(time * 32) * 0.06;
        }
        if (hexWire) {
          const wMat = hexWire.material as THREE.LineBasicMaterial;
          wMat.color.setHex(0xfff8d6);
          wMat.opacity = 0.86;
          hexWire.rotation.y = time * 4.2;
          hexWire.rotation.x = Math.sin(time * 6) * 0.15;
        }
        if (ringA && ringB) {
          const rMat = ringA.material as THREE.MeshBasicMaterial;
          rMat.color.setHex(0xfff3b0);
          rMat.opacity = 0.9;
        }
      } else {
        const shimmer = 1 + Math.sin(time * 13) * 0.025;
        rig.guardBubbleMesh.scale.setScalar((0.86 + guardRatio * 0.18) * shimmer);
        const lowShield = guardRatio < 0.35;
        if (shell) {
          const sMat = shell.material as THREE.MeshPhysicalMaterial;
          sMat.color.setHex(lowShield ? 0x64dfdf : 0x38bdf8);
          sMat.emissive.setHex(lowShield ? 0xd97706 : 0x0284c7);
          sMat.emissiveIntensity = 0.28 + (1 - guardRatio) * 0.18;
          sMat.opacity = 0.16 + guardRatio * 0.18 + Math.sin(time * 14) * 0.025;
        }
        if (hexWire) {
          const wMat = hexWire.material as THREE.LineBasicMaterial;
          wMat.color.setHex(lowShield ? 0xffca3a : 0xbae6fd);
          wMat.opacity = 0.36 + guardRatio * 0.28 + Math.sin(time * 16) * 0.08;
          hexWire.rotation.y = time * 1.45;
          hexWire.rotation.z = Math.sin(time * 2.2) * 0.12;
        }
        if (ringA && ringB) {
          const rMat = ringA.material as THREE.MeshBasicMaterial;
          rMat.color.setHex(lowShield ? 0xff9f1c : 0x7dd3fc);
          rMat.opacity = 0.58 + guardRatio * 0.24;
        }
      }
      if (hexRing) {
        hexRing.rotation.z = -time * (isParry ? 7.5 : 2.6);
      }
      if (ringA) ringA.rotation.y = time * (isParry ? 9.5 : 3.6);
      if (ringB) ringB.rotation.x = Math.PI * 0.36 + time * (isParry ? 8.2 : 2.9);
    }

    // Hero Super-Charge Fist Vortex Aura (Pixar/Anime multi-ring power-up scaling with chargeRatio)
    const chargeVal = THREE.MathUtils.clamp(
      snapshot.chargeRatio ?? (snapshot.action === 'charge' ? 0.38 : 0),
      0,
      1
    );
    const showChargeGlow =
      !isKo &&
      !isFrozen &&
      snapshot.alive &&
      (snapshot.action === 'charge' || chargeVal > 0.04);
    rig.chargeGlow.visible = showChargeGlow;
    if (showChargeGlow) {
      const cNorm = THREE.MathUtils.clamp((chargeVal - 0.1) / 0.9, 0, 1);
      const pulse = 1 + Math.sin(time * (18 + cNorm * 28)) * (0.11 + cNorm * 0.14);
      rig.chargeGlow.scale.setScalar((0.58 + cNorm * 1.04) * pulse);
      rig.chargeGlow.rotation.y = time * (6 + cNorm * 14);
      const core = rig.chargeGlow.userData.core as THREE.Mesh | undefined;
      const corona = rig.chargeGlow.userData.corona as THREE.Mesh | undefined;
      const ring1 = rig.chargeGlow.userData.ring1 as THREE.Mesh | undefined;
      const ring2 = rig.chargeGlow.userData.ring2 as THREE.Mesh | undefined;
      const ring3 = rig.chargeGlow.userData.ring3 as THREE.Mesh | undefined;
      const sparks = rig.chargeGlow.userData.sparks as THREE.Mesh[] | undefined;

      if (core) {
        const cMat = core.material as THREE.MeshBasicMaterial;
        cMat.color.setHex(0xffca3a).lerp(chargeBlazeColor, cNorm * 0.72);
        cMat.opacity = 0.42 + cNorm * 0.36;
      }
      if (corona) {
        const crMat = corona.material as THREE.MeshBasicMaterial;
        crMat.color.setHex(cNorm > 0.72 ? 0xff9f1c : 0xffd166);
        crMat.opacity = 0.2 + cNorm * 0.24;
        corona.scale.setScalar(0.94 + Math.sin(time * 24) * 0.1);
      }
      if (ring1) {
        const hMat = ring1.material as THREE.MeshBasicMaterial;
        hMat.color.setHex(cNorm > 0.75 ? 0xfff3b0 : 0xffd166);
        hMat.opacity = 0.54 + cNorm * 0.34;
        ring1.rotation.z = time * (9 + cNorm * 14);
      }
      if (ring2) {
        ring2.rotation.x = Math.PI * 0.38 + time * (11 + cNorm * 16);
        ring2.rotation.y = -time * (7 + cNorm * 12);
      }
      if (ring3) {
        ring3.visible = chargeVal >= 0.15;
        ring3.rotation.x = -Math.PI * 0.34 - time * (10 + cNorm * 18);
        ring3.rotation.z = time * (8 + cNorm * 15);
      }
      if (sparks) {
        const spinSpeed = 7 + cNorm * 14;
        for (let i = 0; i < sparks.length; i++) {
          const sp = sparks[i];
          const a = (i / sparks.length) * Math.PI * 2 + time * spinSpeed;
          const pull = ((time * 2.6 + i * 0.19) % 1);
          const r = THREE.MathUtils.lerp(0.32, 0.13, pull);
          const lift = Math.sin(a * 2 + time * 8) * 0.09;
          sp.position.set(Math.cos(a) * r, lift, Math.sin(a) * r);
          sp.rotation.set(a, time * 12, a * 0.5);
          const s = Math.sin(pull * Math.PI) * (0.75 + cNorm * 0.55);
          sp.scale.set(0.7 * s + 0.1, 1.45 * s + 0.15, 0.7 * s + 0.1);
        }
      }
    }

    rig.activeTeam = snapshot.alive && snapshot.team ? snapshot.team : null;
    rig.teamRing.visible = rig.activeTeam !== null;
    if (rig.activeTeam) {
      const tMat = rig.teamRing.material as THREE.MeshBasicMaterial;
      tMat.color.setHex(rig.activeTeam === 'red' ? 0xff4757 : 0x2e86ff);
    }

    const horizSpeed = Math.hypot(snapshot.vx, snapshot.vz);
    const isMoving = horizSpeed > 0.65 && !isFrozen;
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
      const grabPart = snapshot.grabPart ?? 'body';
      if (grabPart === 'foot') {
        // Upside-down ankle/foot dangle with head & arms hanging toward the floor!
        bodyPosY = 0.08 + Math.sin(time * 11) * 0.04;
        bodyRotX = Math.PI * 0.88 + Math.sin(time * 10) * 0.22;
        bodyRotZ = Math.sin(time * 12) * 0.32;
        headRotX = -0.35 + Math.sin(time * 14) * 0.18;
        headRotZ = Math.cos(time * 13) * 0.26;
        lArmX = -2.35 + Math.sin(time * 16) * 0.32;
        rArmX = -2.35 + Math.cos(time * 16) * 0.32;
        lArmZ = -0.45 - Math.sin(time * 15) * 0.28;
        rArmZ = 0.45 + Math.cos(time * 15) * 0.28;
        rLegX = -0.14;
        lLegX = Math.sin(time * 26) * 1.02;
        tailY = Math.sin(time * 18) * 0.6;
      } else if (grabPart === 'head') {
        // Floppy stretchy head-tug tilt with paws trying to pry free & pedaling legs!
        bodyPosY = -0.08;
        bodyRotX = 0.36 + Math.sin(time * 11) * 0.18;
        bodyRotZ = Math.sin(time * 13) * 0.26;
        headRotX = -0.52;
        headRotZ = Math.sin(time * 15) * 0.32;
        headScaleX = 0.95;
        headScaleY = 1.09;
        headScaleZ = 0.96;
        lArmX = -1.95 + Math.sin(time * 18) * 0.28;
        rArmX = -1.95 - Math.sin(time * 18) * 0.28;
        lArmZ = 0.32;
        rArmZ = -0.32;
        lLegX = Math.sin(time * 24) * 0.85;
        rLegX = -Math.sin(time * 24) * 0.85;
        tailY = Math.sin(time * 16) * 0.52;
      } else if (isKo) {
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
        // Squished belly-hug dangle while awake & struggling frantically
        bodyPosY = -0.04;
        bodyRotX = -0.24;
        bodyRotZ = Math.sin(time * 15) * 0.24;
        headRotX = -0.28;
        headRotZ = Math.sin(time * 16) * 0.22;
        lArmZ = -1.12 - Math.sin(time * 18) * 0.38;
        rArmZ = 1.12 + Math.cos(time * 18) * 0.38;
        lArmX = -0.62 + Math.sin(time * 14) * 0.35;
        rArmX = -0.62 + Math.cos(time * 14) * 0.35;
        lLegX = Math.sin(time * 24) * 0.82;
        rLegX = -Math.sin(time * 24) * 0.82;
        tailY = Math.sin(time * 14) * 0.5;
      }
    } else {
      const weapon = snapshot.weaponType;
      const effectiveAction: FighterSnapshot['action'] = isDowned
        ? 'downed'
        : isReviving
        ? 'reviving'
        : isAnchored
        ? 'anchored'
        : isSwimming && snapshot.action !== 'ko'
        ? 'swim'
        : isClimbing && snapshot.action !== 'ko'
        ? 'climb'
        : isUltActive && snapshot.action !== 'punch'
        ? 'ultimate'
        : snapshot.action;

      switch (effectiveAction) {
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
          } else if (weapon === 'freeze' || weapon === 'plunger') {
            // 2-hand shoulder/hip forward aim with crisp upward recoil kick on fire!
            const dur = 0.28;
            const p = 1 - THREE.MathUtils.clamp(snapshot.actionTimer / dur, 0, 1);
            lArmPosX = -0.18;
            lArmPosZ = 0.18;
            rArmPosX = 0.22;
            rArmPosZ = 0.12;
            mountPosX = -0.04;
            mountRotY = 0.16;
            mountRotZ = 0.12;
            if (p < 0.24) {
              const u = p / 0.24;
              rArmX = THREE.MathUtils.lerp(-1.16, -1.56, u);
              lArmX = THREE.MathUtils.lerp(-1.24, -1.62, u);
              rArmZ = -0.22;
              lArmZ = 0.56;
              bodyRotY = -0.18;
              headRotY = 0.16;
              bodyRotX += THREE.MathUtils.lerp(0, -0.24, u);
              bodyPosY = THREE.MathUtils.lerp(-0.06, -0.09, u);
              mountRotX = THREE.MathUtils.lerp(1.16, 1.14, u);
            } else {
              const u = (p - 0.24) / 0.76;
              rArmX = THREE.MathUtils.lerp(-1.56, -1.16, u);
              lArmX = THREE.MathUtils.lerp(-1.62, -1.24, u);
              rArmZ = -0.22;
              lArmZ = 0.56;
              bodyRotY = -0.18;
              headRotY = 0.16;
              bodyRotX += THREE.MathUtils.lerp(-0.24, 0, u);
              bodyPosY = THREE.MathUtils.lerp(-0.09, -0.06, u);
              mountRotX = THREE.MathUtils.lerp(1.14, 1.16, u);
            }
          } else if (weapon === 'taser') {
            // 1-hand forward jab thrust with rapid electric wrist spark jolt!
            const dur = 0.28;
            const p = 1 - THREE.MathUtils.clamp(snapshot.actionTimer / dur, 0, 1);
            const jolt = Math.sin(time * 76) * 0.18;
            if (p < 0.24) {
              const u = p / 0.24;
              rArmX = THREE.MathUtils.lerp(-1.05, -0.72, u);
              rArmZ = -0.12;
              lArmX = -0.5;
              lArmZ = -0.32;
              bodyRotY = THREE.MathUtils.lerp(0, -0.28, u);
              mountRotX = THREE.MathUtils.lerp(1.05, 0.72, u);
            } else if (p < 0.72) {
              const u = (p - 0.24) / 0.48;
              rArmPosZ = THREE.MathUtils.lerp(0.02, 0.2, Math.sin(u * Math.PI));
              rArmX = THREE.MathUtils.lerp(-0.72, -1.56, Math.min(1, u * 1.6)) + jolt * 0.35;
              rArmZ = -0.1 + jolt * 0.45;
              lArmX = 0.35;
              lArmZ = -0.38;
              bodyRotY = THREE.MathUtils.lerp(-0.28, 0.36, u);
              bodyRotX += 0.28 * Math.sin(u * Math.PI);
              mountRotX = 1.54 + jolt * 0.3;
              mountRotZ = jolt;
            } else {
              const u = (p - 0.72) / 0.28;
              rArmX = THREE.MathUtils.lerp(-1.56, -1.05, u);
              rArmZ = -0.12;
              lArmX = THREE.MathUtils.lerp(0.35, -0.35, u);
              lArmZ = -0.28;
              bodyRotY = THREE.MathUtils.lerp(0.36, 0, u);
              mountRotX = THREE.MathUtils.lerp(1.54, 1.05, u);
            }
          } else if (weapon === 'banana') {
            // Playful 1-hand cheeky banana toss sweep forward!
            const dur = 0.28;
            const p = 1 - THREE.MathUtils.clamp(snapshot.actionTimer / dur, 0, 1);
            if (p < 0.3) {
              const u = p / 0.3;
              rArmX = THREE.MathUtils.lerp(-0.78, 0.32, u);
              rArmZ = THREE.MathUtils.lerp(0.34, 0.42, u);
              bodyRotY = THREE.MathUtils.lerp(0, -0.26, u);
              mountRotX = 0.45;
              mountRotZ = -0.25;
            } else {
              const u = (p - 0.3) / 0.7;
              rArmX = THREE.MathUtils.lerp(0.32, -1.38, Math.sin(u * Math.PI * 0.75));
              rArmZ = THREE.MathUtils.lerp(0.42, -0.14, u);
              bodyRotY = THREE.MathUtils.lerp(-0.26, 0.22, u);
              bodyRotX += 0.22 * Math.sin(u * Math.PI);
              mountRotX = THREE.MathUtils.lerp(0.45, 1.12, u);
              mountRotZ = THREE.MathUtils.lerp(-0.25, 0, u);
            }
          } else if (weapon === 'nunchucks') {
            // Rapid kung-fu figure-8 double-whip nunchuck flourish!
            const dur = 0.3;
            const p = 1 - THREE.MathUtils.clamp(snapshot.actionTimer / dur, 0, 1);
            const whip = Math.sin(p * Math.PI * 2);
            bodyRotY = whip * 0.78;
            headRotY = -whip * 0.45;
            bodyRotX += 0.16 * Math.sin(p * Math.PI);
            rArmX = -1.25 + Math.cos(p * Math.PI * 2) * 0.75;
            rArmZ = -0.15 - whip * 0.72;
            lArmX = -0.95;
            lArmZ = 0.38;
            mountRotX = 0.85 + whip * 1.1;
            mountRotZ = whip * 0.95;
          } else if (weapon === 'shovel') {
            // Deep low dig wind-up -> explosive upward scoop launch!
            const dur = 0.32;
            const p = 1 - THREE.MathUtils.clamp(snapshot.actionTimer / dur, 0, 1);
            lArmPosX = -0.18;
            lArmPosZ = 0.18;
            rArmPosX = 0.24;
            rArmPosZ = 0.14;
            if (p < 0.34) {
              const u = p / 0.34;
              bodyPosY = THREE.MathUtils.lerp(-0.06, -0.16, u);
              bodyRotX += THREE.MathUtils.lerp(0, 0.42, u);
              lArmX = THREE.MathUtils.lerp(-1.05, -0.32, u);
              rArmX = THREE.MathUtils.lerp(-0.98, -0.24, u);
              lArmZ = 0.56;
              rArmZ = -0.36;
              mountRotX = THREE.MathUtils.lerp(0.45, 1.15, u);
            } else {
              const u = (p - 0.34) / 0.66;
              const arc = Math.sin(Math.min(1, u * 1.35) * Math.PI * 0.5);
              bodyPosY = THREE.MathUtils.lerp(-0.16, 0.04, Math.sin(u * Math.PI));
              bodyRotX += THREE.MathUtils.lerp(0.42, -0.28, arc);
              lArmX = THREE.MathUtils.lerp(-0.32, -2.35, arc);
              rArmX = THREE.MathUtils.lerp(-0.24, -2.28, arc);
              lArmZ = 0.52;
              rArmZ = -0.34;
              mountRotX = THREE.MathUtils.lerp(1.15, -0.35, arc);
            }
          } else if (weapon === 'leaf_blower') {
            // 2-hand turbine gust hold with high-frequency blower recoil rumble!
            const rumble = Math.sin(time * 58) * 0.05;
            lArmPosX = -0.18;
            lArmPosZ = 0.18;
            rArmPosX = 0.22;
            rArmPosZ = 0.12;
            lArmX = -1.22 + rumble;
            lArmZ = 0.56;
            rArmX = -1.14 + rumble;
            rArmZ = -0.22;
            bodyRotX += -0.14 + rumble * 0.4;
            bodyRotY = -0.14;
            headRotY = 0.14;
            mountPosX = -0.04;
            mountRotX = 1.15;
            mountRotY = 0.14;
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

        case 'ledge_grab': {
          // Both paws stretched high overhead & forward gripping the arena ledge lip while legs kick frantically!
          lArmPosX = -0.26;
          lArmPosY = 0.26;
          lArmPosZ = 0.16;
          rArmPosX = 0.26;
          rArmPosY = 0.26;
          rArmPosZ = 0.16;
          lArmScaleY = 1.65;
          rArmScaleY = 1.65;
          lArmX = -2.35;
          rArmX = -2.35;
          lArmZ = 0.12;
          rArmZ = -0.12;
          bodyPosY = -0.12 + Math.sin(time * 11) * 0.035;
          bodyRotX = 0.22 + Math.sin(time * 9) * 0.06;
          bodyRotZ = Math.sin(time * 8.5) * 0.08;
          headRotX = -0.48;
          lLegX = 0.16 + Math.sin(time * 22) * 0.72;
          rLegX = 0.16 - Math.sin(time * 22) * 0.72;
          tailY = Math.sin(time * 16) * 0.5;
          break;
        }

        case 'dodge': {
          // Acrobatic tucked forward somersault tumble roll!
          const rawDodge = snapshot.dodgeTimer ?? snapshot.actionTimer;
          const p = 1 - THREE.MathUtils.clamp(rawDodge / Math.max(0.2, rig.dodgeDuration), 0, 1);
          bodyPosY = -0.14 + Math.sin(p * Math.PI) * 0.16;
          bodyRotX += p * Math.PI * 2;
          headRotX = 0.48;
          lArmX = -1.25;
          rArmX = -1.25;
          lArmZ = 0.42;
          rArmZ = -0.42;
          lLegX = -1.12;
          rLegX = -1.12;
          tailX = -0.45;
          break;
        }

        case 'charge': {
          // Deep coiled power wind-up scaled by chargeRatio + high-energy tremor
          const c = chargeVal;
          const tremor = Math.sin(time * (32 + c * 36)) * (0.015 + c * 0.035);
          bodyPosY = -0.09 - c * 0.09 + Math.abs(tremor) * 0.4;
          bodyRotY = -0.44 - c * 0.56 + tremor;
          bodyRotX += -0.08 - c * 0.14;
          headRotY = 0.38 + c * 0.46;
          headRotX = 0.12;
          rArmX = 0.42 + c * 0.52 + tremor * 1.5;
          rArmZ = 0.38 + c * 0.32;
          lArmX = -1.06 - c * 0.2;
          lArmZ = 0.28;
          lLegX = isMoving ? swing * 0.52 : -0.34 - c * 0.2;
          rLegX = isMoving ? -swing * 0.52 : 0.32 + c * 0.2;
          break;
        }

        case 'guard': {
          // Braced cross-arm defensive shield stance
          bodyPosY = -0.11;
          bodyRotX += 0.14;
          headRotX = 0.14;
          lArmPosX = -0.24;
          lArmPosZ = 0.14;
          rArmPosX = 0.24;
          rArmPosZ = 0.14;
          lArmX = -1.42;
          rArmX = -1.48;
          lArmZ = 0.68;
          rArmZ = -0.68;
          lLegX = isMoving ? swing * 0.45 : -0.24;
          rLegX = isMoving ? -swing * 0.45 : 0.22;
          break;
        }

        case 'parry': {
          // Heroic wide deflection burst flinging incoming blow aside!
          const p = 1 - THREE.MathUtils.clamp(snapshot.actionTimer / 0.32, 0, 1);
          const burst = Math.sin(Math.min(1, p * 1.6) * Math.PI * 0.5);
          bodyPosY = -0.04 + (1 - p) * 0.08;
          bodyRotX += -0.16 * (1 - p * 0.5);
          headRotX = -0.12;
          lArmX = THREE.MathUtils.lerp(-1.42, -0.85, burst);
          rArmX = THREE.MathUtils.lerp(-1.48, -0.85, burst);
          lArmZ = THREE.MathUtils.lerp(0.68, -1.06, burst);
          rArmZ = THREE.MathUtils.lerp(-0.68, 1.06, burst);
          lLegX = -0.22;
          rLegX = 0.24;
          break;
        }

        case 'swim': {
          // Bobbing near waterline with frantic dog-paddle alternating arm/leg cycles + cold-water shiver
          const chill = THREE.MathUtils.clamp(snapshot.chillProgress ?? 0, 0, 1);
          const bob = Math.sin(time * 6.5) * 0.055;
          const shiver = Math.sin(time * (38 + chill * 28)) * (0.028 + chill * 0.09);
          const paddle = time * (14 - chill * 4.5);
          bodyPosY = -0.14 + bob;
          bodyRotX = 0.42 + Math.cos(time * 6.5) * 0.08;
          bodyRotZ = Math.sin(time * 9) * 0.1 + shiver;
          headRotX = -0.46;
          headRotZ = shiver * 1.4;
          lArmX = -1.25 + Math.sin(paddle) * 0.72;
          rArmX = -1.25 - Math.sin(paddle) * 0.72;
          lArmZ = -0.32 + Math.cos(paddle) * 0.22;
          rArmZ = 0.32 - Math.cos(paddle) * 0.22;
          lLegX = 0.25 + Math.sin(paddle * 1.25) * 0.68;
          rLegX = 0.25 - Math.sin(paddle * 1.25) * 0.68;
          tailY = Math.sin(paddle) * 0.55;
          break;
        }

        case 'climb': {
          // Rapid alternating upward wall-scramble arm & leg reaching!
          const climbCycle = time * 15;
          const cSin = Math.sin(climbCycle);
          const cCos = Math.cos(climbCycle);
          bodyPosY = -0.06 + Math.abs(cSin) * 0.06;
          bodyRotX = -0.14;
          bodyRotZ = cSin * 0.14;
          bodyRotY = -cSin * 0.12;
          headRotX = -0.44;
          lArmPosY = 0.2 + Math.max(0, cSin) * 0.08;
          lArmPosZ = 0.12;
          rArmPosY = 0.2 + Math.max(0, -cSin) * 0.08;
          rArmPosZ = 0.12;
          lArmScaleY = 1.25 + Math.max(0, cSin) * 0.25;
          rArmScaleY = 1.25 + Math.max(0, -cSin) * 0.25;
          lArmX = -2.15 - cSin * 0.52;
          rArmX = -2.15 + cSin * 0.52;
          lArmZ = 0.18 + cCos * 0.1;
          rArmZ = -0.18 - cCos * 0.1;
          lLegX = -0.55 - cSin * 0.65;
          rLegX = -0.55 + cSin * 0.65;
          tailY = cSin * 0.45;
          break;
        }

        case 'anchored': {
          // Both paws hugging forward tightly onto pillar while body & legs stream horizontal in Black Hole gale!
          const gale = Math.sin(time * 24);
          const gale2 = Math.cos(time * 21);
          lArmPosX = -0.24;
          lArmPosY = 0.18;
          lArmPosZ = 0.16;
          rArmPosX = 0.24;
          rArmPosY = 0.18;
          rArmPosZ = 0.16;
          lArmScaleY = 1.55;
          rArmScaleY = 1.55;
          bodyPosY = 0.06 + gale * 0.035;
          bodyRotX = 1.16 + gale * 0.12;
          bodyRotZ = gale2 * 0.16;
          bodyRotY = Math.sin(time * 17) * 0.1;
          headRotX = -0.76 + gale2 * 0.08;
          lArmX = -2.62 - gale * 0.08;
          rArmX = -2.62 - gale * 0.08;
          lArmZ = 0.34;
          rArmZ = -0.34;
          lLegX = 0.18 + Math.sin(time * 28) * 0.38;
          rLegX = 0.18 - Math.sin(time * 28) * 0.38;
          tailX = -0.35 + gale * 0.3;
          tailY = gale2 * 0.6;
          break;
        }

        case 'dragging': {
          // Leaned-back heavy tugging stance when dragging a grabbed opponent or giant gummy candy!
          const strain = Math.sin(time * 16);
          const step = isMoving ? swing : Math.sin(time * 5) * 0.35;
          bodyPosY = -0.14 + Math.abs(step) * 0.055;
          bodyRotX = -0.34 + strain * 0.05;
          bodyRotZ = (isMoving ? step * 0.18 : 0) + Math.cos(time * 14) * 0.06;
          headRotX = 0.22 + strain * 0.05;
          headRotZ = Math.sin(time * 18) * 0.07;
          lArmPosZ = 0.12;
          rArmPosZ = 0.12;
          lArmScaleY = 1.22;
          rArmScaleY = 1.22;
          lArmX = -1.28 + strain * 0.08;
          rArmX = -1.28 - strain * 0.08;
          lArmZ = 0.28;
          rArmZ = -0.28;
          lLegX = -0.28 + step * 0.62;
          rLegX = -0.28 - step * 0.62;
          break;
        }

        case 'exhausted': {
          // Slumped hunched heavy-panting fatigue stance
          const pant = Math.sin(time * 11);
          bodyPosY = -0.13 + pant * 0.035;
          bodyRotX += 0.42 + pant * 0.08;
          bodyRotZ += isMoving ? swing * 0.18 : Math.sin(time * 3.5) * 0.06;
          headRotX = 0.34 + pant * 0.12;
          lArmX = -0.48 + pant * 0.12 + (isMoving ? -swing * 0.35 : 0);
          rArmX = -0.48 + pant * 0.12 + (isMoving ? swing * 0.35 : 0);
          lArmZ = 0.16;
          rArmZ = -0.16;
          lLegX = isMoving ? -0.18 + swing * 0.48 : -0.22;
          rLegX = isMoving ? -0.18 - swing * 0.48 : -0.18;
          tailX = -0.25;
          break;
        }

        case 'downed': {
          // Dramatic slumped kneeling SOS pose waiting for a teammate revive!
          const revProg = THREE.MathUtils.clamp(snapshot.reviveProgress ?? 0, 0, 1);
          const breathe = Math.sin(time * 4.6);
          const sosWave = Math.sin(time * (8.5 + revProg * 6));
          bodyPosY = -0.22 + revProg * 0.08 + breathe * 0.02;
          bodyRotX = 0.54 - revProg * 0.2 + breathe * 0.05;
          bodyRotZ = 0.18 * (1 - revProg * 0.5) + Math.sin(time * 3.4) * 0.05;
          headRotX = 0.28 - revProg * 0.18 + breathe * 0.07;
          headRotZ = -0.15 + sosWave * 0.08;
          // Both knees folded beneath torso
          lLegX = -1.16;
          rLegX = -1.04;
          // Left paw bracing near floor, right paw weakly raised waving SOS for allies
          lArmX = -0.66;
          lArmZ = 0.3;
          rArmX = -1.86 - revProg * 0.22 + Math.cos(time * 8.5) * 0.18;
          rArmZ = 0.46 + sosWave * 0.28;
          tailX = -0.32;
          tailY = Math.sin(time * 3.8) * 0.2;
          break;
        }

        case 'reviving': {
          // Supportive crouched two-hand healing / patting pose toward downed teammate!
          const pat = Math.sin(time * 15);
          bodyPosY = -0.16 + Math.abs(pat) * 0.028;
          bodyRotX = 0.46 + pat * 0.04;
          headRotX = 0.22;
          lLegX = -0.72;
          rLegX = 0.38;
          lArmPosZ = 0.12;
          rArmPosZ = 0.12;
          lArmX = -1.22 + pat * 0.18;
          rArmX = -1.22 - pat * 0.18;
          lArmZ = 0.28;
          rArmZ = -0.28;
          tailY = Math.sin(time * 11) * 0.45;
          break;
        }

        case 'ultimate': {
          // 12 Species-Tailored Signature Heroic Ultimate Poses!
          switch (snapshot.animal) {
            case 'panda': {
              // Giant Kung-Fu Bowling Ball forward cannonball roll!
              bodyPosY = -0.08 + Math.abs(Math.sin(time * 14)) * 0.08;
              bodyRotX += time * 16.5;
              headRotX = 0.52;
              lArmX = -1.32;
              rArmX = -1.32;
              lArmZ = 0.48;
              rArmZ = -0.48;
              lLegX = -1.18;
              rLegX = -1.18;
              break;
            }
            case 'penguin': {
              // Antarctic Blizzard belly torpedo helicopter spin-slide!
              bodyPosY = -0.19;
              bodyRotX = 1.24;
              bodyRotY = time * 18.0;
              headRotX = -0.62;
              lArmZ = -1.28;
              rArmZ = 1.28;
              lArmX = -0.25;
              rArmX = -0.25;
              lLegX = 0.35;
              rLegX = 0.35;
              break;
            }
            case 'croc': {
              // Death-Roll Tornado Cyclone spin!
              bodyPosY = -0.06 + Math.sin(time * 16) * 0.05;
              bodyRotX = 0.34;
              bodyRotY = time * 19.5;
              headRotX = -0.22;
              lArmZ = -1.12;
              rArmZ = 1.12;
              lArmX = -0.95;
              rArmX = -0.95;
              tailY = Math.sin(time * 24) * 0.85;
              break;
            }
            case 'otter': {
              // Great Tidal Whirlpool 360° Aqua Surf Spin!
              bodyPosY = -0.02 + Math.sin(time * 12) * 0.08;
              bodyRotY = time * 15.5;
              bodyRotZ = Math.sin(time * 10) * 0.16;
              lArmZ = -1.08;
              rArmZ = 1.08;
              lArmX = -1.15;
              rArmX = -1.15;
              lLegX = -0.32;
              rLegX = 0.34;
              tailY = Math.sin(time * 18) * 0.72;
              break;
            }
            case 'dino': {
              // Jurassic Earth-Shaking Primal Roar!
              const roarVib = Math.sin(time * 42) * 0.055;
              bodyPosY = -0.05 + Math.abs(Math.sin(time * 10)) * 0.06;
              bodyRotX = -0.28 + roarVib;
              headRotX = -0.58 + roarVib * 1.4;
              headRotZ = Math.cos(time * 36) * 0.06;
              lArmX = -0.62;
              rArmX = -0.62;
              lArmZ = -0.88;
              rArmZ = 0.88;
              lLegX = isMoving ? swing * 0.72 : -0.26;
              rLegX = isMoving ? -swing * 0.72 : 0.26;
              tailX = 0.42;
              tailY = Math.sin(time * 18) * 0.65;
              break;
            }
            case 'duck': {
              // Sonic Quack-Wave / Egg-Bomb Hop Spin!
              const hop = Math.abs(Math.sin(time * 15));
              bodyPosY = -0.03 + hop * 0.26;
              bodyRotY = time * 11.5;
              headRotX = -0.44;
              lArmZ = -1.15 - Math.sin(time * 32) * 0.42;
              rArmZ = 1.15 + Math.sin(time * 32) * 0.42;
              lArmX = -1.1;
              rArmX = -1.1;
              lLegX = Math.sin(time * 18) * 0.55;
              rLegX = -Math.sin(time * 18) * 0.55;
              break;
            }
            case 'shiba': {
              // Cheeky 3-Dash Lightning Blitz (anime swept-back dash lean)!
              const dash = Math.sin(time * 24);
              bodyPosY = -0.1 + Math.abs(dash) * 0.08;
              bodyRotX = 0.62;
              bodyRotZ = dash * 0.14;
              headRotX = -0.38;
              lArmX = 0.82;
              rArmX = 0.82;
              lArmZ = -0.44;
              rArmZ = 0.44;
              lLegX = dash * 0.96;
              rLegX = -dash * 0.96;
              tailY = dash * 0.65;
              break;
            }
            case 'cat': {
              // Multi-Claw Flurry Slash!
              const slash = Math.sin(time * 28);
              bodyPosY = -0.07 + Math.abs(slash) * 0.09;
              bodyRotX = 0.36;
              bodyRotY = slash * 0.58;
              headRotY = -slash * 0.35;
              lArmX = -1.48 + slash * 0.92;
              rArmX = -1.48 - slash * 0.92;
              lArmZ = -0.32 + slash * 0.48;
              rArmZ = 0.32 + slash * 0.48;
              lLegX = slash * 0.78;
              rLegX = -slash * 0.78;
              tailY = Math.cos(time * 22) * 0.78;
              break;
            }
            case 'fox': {
              // Blazing Fire-Tail Mirage Sprint!
              const sprint = Math.sin(time * 25);
              bodyPosY = -0.08 + Math.abs(sprint) * 0.1;
              bodyRotX = 0.58;
              headRotX = -0.34;
              lArmX = -1.15 - sprint * 0.72;
              rArmX = -1.15 + sprint * 0.72;
              lArmZ = 0.18;
              rArmZ = -0.18;
              lLegX = sprint * 0.95;
              rLegX = -sprint * 0.95;
              tailX = -0.15;
              tailY = Math.sin(time * 26) * 0.82;
              break;
            }
            case 'bunny': {
              // Sky-High Spring Leap & Meteor Dropkick!
              if (!snapshot.grounded) {
                bodyPosY = 0.04;
                bodyRotX = -0.92;
                bodyRotZ = 0.22;
                headRotX = 0.48;
                lArmX = -1.55;
                rArmX = -1.55;
                lArmZ = -0.78;
                rArmZ = 0.78;
                rLegX = -1.26;
                lLegX = 0.52;
              } else {
                const spring = Math.abs(Math.sin(time * 16));
                bodyPosY = -0.12 + spring * 0.28;
                bodyRotX = 0.28 - spring * 0.36;
                lArmX = -1.35;
                rArmX = -1.35;
                lArmZ = -0.55;
                rArmZ = 0.55;
                lLegX = -0.62 + spring * 0.85;
                rLegX = -0.62 + spring * 0.85;
              }
              break;
            }
            case 'pig': {
              // Colossal Bulldozer Juggernaut Charge!
              const stomp = Math.sin(time * 18);
              bodyPosY = -0.09 + Math.abs(stomp) * 0.11;
              bodyRotX = 0.52;
              bodyRotZ = stomp * 0.16;
              headRotX = 0.24;
              lArmX = -0.85 - stomp * 0.55;
              rArmX = -0.85 + stomp * 0.55;
              lArmZ = -0.62;
              rArmZ = 0.62;
              lLegX = stomp * 0.88;
              rLegX = -stomp * 0.88;
              break;
            }
            case 'golden': {
              // Cú Húc Hoàng Kim: Blazing Golden Retriever Heroic Shoulder-Ram Rush!
              const rush = Math.sin(time * 23);
              bodyPosY = -0.06 + Math.abs(rush) * 0.15;
              bodyRotX = 0.58;
              bodyRotZ = rush * 0.14;
              headRotX = -0.32;
              lArmX = -1.32 - rush * 0.48;
              rArmX = -1.32 + rush * 0.48;
              lArmZ = -0.32;
              rArmZ = 0.32;
              lLegX = rush * 0.94;
              rLegX = -rush * 0.94;
              tailY = Math.sin(time * 30) * 0.8;
              break;
            }
            case 'husky': {
              // Hú Bão Tuyết: Dramatic Skyward Siberian Blizzard Wolf Howl!
              const howlVib = Math.sin(time * 38) * 0.048;
              bodyPosY = -0.05 + Math.abs(Math.sin(time * 11)) * 0.06;
              bodyRotX = -0.26 + howlVib;
              headRotX = -0.64 + howlVib * 1.25;
              headRotZ = Math.cos(time * 32) * 0.055;
              lArmX = -0.78;
              rArmX = -0.78;
              lArmZ = -0.72;
              rArmZ = 0.72;
              lLegX = isMoving ? swing * 0.68 : -0.22;
              rLegX = isMoving ? -swing * 0.68 : 0.22;
              tailX = 0.46;
              tailY = Math.sin(time * 20) * 0.68;
              break;
            }
            case 'corgi':
            default: {
              // Royal Torpedo Charge / Sonic Hip Ram!
              const bound = Math.sin(time * 22);
              bodyPosY = -0.07 + Math.abs(bound) * 0.14;
              bodyRotX = 0.64;
              bodyRotZ = bound * 0.15;
              headRotX = -0.28;
              lArmX = -1.42;
              rArmX = -1.42;
              lArmZ = -0.36;
              rArmZ = 0.36;
              lLegX = bound * 0.92;
              rLegX = -bound * 0.92;
              tailY = Math.sin(time * 28) * 0.75;
              break;
            }
          }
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
            rig.koBounceTimer > 0 ? Math.abs(Math.sin((rig.koBounceTimer / 0.28) * Math.PI)) * 0.18 : 0;
          bodyPosY = (rig.hasCustomModel ? -0.27 : -0.2) + bounceLift;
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

      // Slumped exhausted posture even if snapshot.action stays 'idle'/'run' while snapshot.exhausted is true
      if (isExhausted && (effectiveAction === 'idle' || effectiveAction === 'run')) {
        const pant = Math.sin(time * 11);
        bodyPosY = Math.min(bodyPosY, -0.12) + pant * 0.025;
        bodyRotX += 0.34 + pant * 0.06;
        headRotX += 0.28 + pant * 0.1;
      }

      // Braced defensive arms when snapshot.guarding is held during idle/run
      if (snapshot.guarding && (snapshot.action === 'idle' || snapshot.action === 'run')) {
        bodyPosY = Math.min(bodyPosY, -0.1);
        lArmPosX = -0.24;
        lArmPosZ = 0.14;
        rArmPosX = 0.24;
        rArmPosZ = 0.14;
        lArmX = -1.42;
        rArmX = -1.48;
        lArmZ = 0.68;
        rArmZ = -0.68;
      }

      // Per-weapon distinct holding stances & mount offsets (non-KO, non-dropkick, non-headbutt)
      const canHoldPose =
        !isKo &&
        !isLedgeGrab &&
        !isSwimming &&
        !isClimbing &&
        !isAnchored &&
        !isFrozen &&
        !snapshot.guarding &&
        effectiveAction !== 'dropkick' &&
        effectiveAction !== 'headbutt' &&
        effectiveAction !== 'dodge' &&
        effectiveAction !== 'charge' &&
        effectiveAction !== 'guard' &&
        effectiveAction !== 'parry' &&
        effectiveAction !== 'ultimate' &&
        effectiveAction !== 'downed' &&
        effectiveAction !== 'reviving' &&
        effectiveAction !== 'dragging' &&
        effectiveAction !== 'carrying' &&
        effectiveAction !== 'grabbing';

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
        } else if (weapon === 'freeze' || weapon === 'plunger') {
          // 2-hand shoulder/hip forward aim (cryo blaster & suction-plunger crossbow!)
          const aimBob = isMoving ? swing * 0.08 : Math.sin(time * 3.2) * 0.025;
          lArmPosX = -0.18;
          lArmPosZ = 0.18;
          rArmPosX = 0.22;
          rArmPosZ = 0.12;
          lArmX = -1.24 + aimBob;
          lArmZ = 0.56;
          rArmX = -1.16 + aimBob;
          rArmZ = -0.22;
          bodyRotY = -0.18;
          headRotY = 0.16;
          mountPosX = -0.04;
          mountRotX = 1.16 - aimBob;
          mountRotY = 0.16;
          mountRotZ = 0.12;
        } else if (weapon === 'taser') {
          // 1-hand tactical forward stunner hold
          const aimBob = isMoving ? swing * 0.16 : 0;
          rArmX = -1.05 + aimBob;
          rArmZ = -0.12;
          lArmX = -0.35 - aimBob * 0.6;
          lArmZ = -0.28;
          mountRotX = 1.05 - aimBob * 0.5;
          mountRotY = 0.08;
        } else if (weapon === 'banana') {
          // 1-hand playful cheeky hold tilted slightly outward
          rArmX = -0.78 + (isMoving ? swing * 0.2 : 0);
          rArmZ = 0.34;
          mountRotX = 0.65;
          mountRotZ = -0.28;
        } else if (weapon === 'nunchucks') {
          // Agile kung-fu 1-hand nunchuck ready stance
          rArmX = -0.92 + (isMoving ? swing * 0.24 : 0);
          rArmZ = 0.22;
          lArmX = -0.72;
          lArmZ = 0.34;
          mountRotX = 0.55;
        } else if (weapon === 'shovel') {
          // Two-handed low spade ready grip
          lArmPosX = -0.18;
          lArmPosZ = 0.18;
          rArmPosX = 0.24;
          rArmPosZ = 0.14;
          lArmX = -1.08;
          lArmZ = 0.56;
          rArmX = -0.98;
          rArmZ = -0.36;
          mountRotX = 0.45;
          mountRotY = 0.22;
        } else if (weapon === 'sticky_bomb') {
          // Held in right paw with blinking mine angled forward ready to slap/lob
          rArmX = -0.88 + (isMoving ? swing * 0.22 : 0);
          rArmZ = 0.26;
          mountRotX = 0.62;
        } else if (weapon === 'leaf_blower') {
          // Two-handed hip/chest turbine blower aim
          const idleHum = Math.sin(time * 28) * 0.015;
          lArmPosX = -0.18;
          lArmPosZ = 0.18;
          rArmPosX = 0.22;
          rArmPosZ = 0.12;
          lArmX = -1.2 + idleHum;
          lArmZ = 0.56;
          rArmX = -1.12 + idleHum;
          rArmZ = -0.22;
          bodyRotY = -0.14;
          headRotY = 0.14;
          mountPosX = -0.04;
          mountRotX = 1.15;
          mountRotY = 0.14;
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
        !isLedgeGrab &&
        !isSwimming &&
        !isClimbing &&
        !isAnchored &&
        !isFrozen &&
        snapshot.vy < -2.5 &&
        snapshot.action !== 'dropkick' &&
        snapshot.action !== 'headbutt' &&
        snapshot.action !== 'dodge' &&
        snapshot.action !== 'ultimate' &&
        snapshot.action !== 'downed' &&
        snapshot.action !== 'reviving' &&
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

    if (snapshot.emote && snapshot.emoteTimer > 0 && !isKo && !isCarried && !isFrozen && !isLedgeGrab) {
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
      } else if (snapshot.emote === 'help') {
        // Frantic SOS jumping & waving both paws high overhead!
        const sos = Math.sin(time * 18);
        bodyPosY += Math.abs(Math.sin(time * 11)) * 0.14;
        bodyRotZ += sos * 0.16;
        headRotX = -0.22;
        headRotZ = -sos * 0.18;
        lArmX = -2.35 + Math.cos(time * 16) * 0.15;
        rArmX = -2.35 - Math.cos(time * 16) * 0.15;
        lArmZ = -0.55 + sos * 0.48;
        rArmZ = 0.55 + sos * 0.48;
      }
    }

    // Dramatic windmill flail & comical forward/side flop during stumbleTimer > 0
    if (stumbleVal > 0 && !isKo && !isFrozen && !isCarried) {
      const stW = THREE.MathUtils.clamp(stumbleVal / 0.35, 0.28, 1);
      bodyPosY = THREE.MathUtils.lerp(
        bodyPosY,
        -0.14 + Math.abs(Math.sin(time * 16)) * 0.1,
        stW
      );
      bodyRotX += stW * (0.68 + Math.sin(time * 19) * 0.32);
      bodyRotZ += stW * Math.cos(time * 17) * 0.48;
      headRotX += stW * (-0.34 + Math.sin(time * 23) * 0.28);
      headRotZ += stW * Math.sin(time * 21) * 0.34;
      lArmX = THREE.MathUtils.lerp(lArmX, -1.0 + Math.sin(time * 24) * 1.35, stW);
      rArmX = THREE.MathUtils.lerp(rArmX, -1.0 - Math.sin(time * 24) * 1.35, stW);
      lArmZ = THREE.MathUtils.lerp(lArmZ, -0.85 - Math.cos(time * 22) * 0.45, stW);
      rArmZ = THREE.MathUtils.lerp(rArmZ, 0.85 + Math.cos(time * 22) * 0.45, stW);
      lLegX = THREE.MathUtils.lerp(lLegX, Math.sin(time * 26) * 0.95, stW);
      rLegX = THREE.MathUtils.lerp(rLegX, -Math.sin(time * 26) * 0.95, stW);
    }

    // Layer 2nd-order spring-damper active ragdoll follow-through across torso, head & extremities
    if (!isFrozen && !isKo) {
      const ragScale = isAnchored ? 0.35 : 1.0;
      bodyRotX += rig.ragTorsoAngleX * ragScale;
      bodyRotZ += rig.ragTorsoAngleZ * ragScale;
      headRotX += rig.ragHeadAngleX * ragScale;
      headRotZ += rig.ragHeadAngleZ * ragScale;
      lArmX += rig.ragTorsoAngleX * 1.15 * ragScale;
      rArmX += rig.ragTorsoAngleX * 1.15 * ragScale;
      lArmZ += rig.ragTorsoAngleZ * 0.95 * ragScale;
      rArmZ += rig.ragTorsoAngleZ * 0.95 * ragScale;
      lLegX -= rig.ragTorsoAngleX * 0.8 * ragScale;
      rLegX -= rig.ragTorsoAngleX * 0.8 * ragScale;
      tailX -= rig.ragTorsoAngleX * 1.05 * ragScale;
      tailY += rig.ragTorsoAngleZ * 1.3 * ragScale;
    }

    // Electric shock high-frequency shiver override
    if (isShocked && !isFrozen) {
      bodyPosY += Math.sin(time * 64) * 0.045;
      bodyRotZ += Math.cos(time * 58) * 0.18;
      bodyRotX += Math.sin(time * 52) * 0.1;
      headRotZ += Math.sin(time * 70) * 0.24;
      headRotX += Math.cos(time * 60) * 0.12;
      lArmZ = -1.12 + Math.sin(time * 66) * 0.22;
      rArmZ = 1.12 - Math.sin(time * 66) * 0.22;
      lArmX = -0.75 + Math.cos(time * 62) * 0.2;
      rArmX = -0.75 - Math.cos(time * 62) * 0.2;
    }

    // Stiff statue-locked limbs while frozen inside the 3D ice cube!
    if (isFrozen) {
      bodyPosY = -0.06;
      bodyRotX = 0;
      bodyRotY = 0;
      bodyRotZ = 0;
      headRotX = -0.06;
      headRotY = 0;
      headRotZ = 0;
      lArmPosX = -0.355;
      lArmPosY = 0.12;
      lArmPosZ = 0.02;
      rArmPosX = 0.355;
      rArmPosY = 0.12;
      rArmPosZ = 0.02;
      lArmScaleY = 1;
      rArmScaleY = 1;
      lArmX = -0.38;
      rArmX = -0.38;
      lArmZ = -0.64;
      rArmZ = 0.64;
      lLegX = -0.14;
      rLegX = 0.14;
      tailY = 0;
    }

    rig.bodyPivot.visible = true;

    const flutterSpeed = isFrozen ? 0 : 4.5 + horizSpeed * 1.4;
    const flutterAmp = isFrozen
      ? 0.04
      : Math.min(0.65, 0.08 + horizSpeed * 0.065 + (snapshot.grounded ? 0 : 0.16));
    const targetScarfX = 0.18 + flutterAmp * 0.75 + Math.sin(time * flutterSpeed) * flutterAmp * 0.45;
    const targetScarfZ = Math.cos(time * flutterSpeed * 0.85) * flutterAmp * 0.4;
    const targetCapeX = 0.14 + flutterAmp * 0.95 + Math.sin(time * (flutterSpeed + 1.5)) * flutterAmp * 0.35;
    const targetCapeZ = Math.sin(time * flutterSpeed * 0.7) * flutterAmp * 0.22;

    const isStrike =
      snapshot.action === 'punch' ||
      snapshot.action === 'headbutt' ||
      snapshot.action === 'dropkick' ||
      snapshot.action === 'dodge' ||
      snapshot.action === 'parry' ||
      isUltActive ||
      isShocked ||
      isFrozen;
    const dampSpeed = snapshot.action === 'dodge' ? 30 : isStrike ? 26 : 14;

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

    // Keep paws planted cleanly on the floor during grounded landing & heavy-hit squash crunch
    if (snapshot.grounded && !isKo && !isDowned && !isSwimming && !isFrozen && rig.squash < 0) {
      rig.bodyPivot.position.y = rig.curBodyY + rig.squash * 0.47;
    }

    rig.prevVx = snapshot.vx;
    rig.prevVy = snapshot.vy;
    rig.prevVz = snapshot.vz;
    rig.prevHp = snapshot.hp;
    rig.prevPowerTimer = snapshot.powerTimer;
    rig.prevAction = snapshot.action;
    rig.prevActionTimer = snapshot.actionTimer;
    rig.prevWeaponType = snapshot.weaponType;

    if (rig.hasCustomModel) {
      this.updateCustomGlbPose(
        rig,
        snapshot,
        dt,
        time,
        horizSpeed,
        isMoving,
        isKo,
        isFrozen,
        isSwimming,
        isDowned,
        isReviving,
        isUltActive
      );
    }

    if (rig.earLeftPivot && rig.earRightPivot && !isFrozen) {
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

    // Angel Wings gentle sin flutter scaled by airborne velocity, jumps & emotes
    const hasEmote = Boolean(snapshot.emote && snapshot.emoteTimer > 0);
    const wingTarget = isFrozen
      ? 0
      : !snapshot.grounded || snapshot.action === 'jump' || snapshot.action === 'dodge'
      ? Math.sin(time * 16.5) * (0.38 + Math.min(0.18, Math.abs(snapshot.vy) * 0.015))
      : snapshot.action === 'celebrate' || hasEmote
      ? Math.sin(time * 13.5) * 0.34
      : isMoving
      ? Math.sin(time * (7.5 + horizSpeed * 0.55)) * 0.24
      : Math.sin(time * 3.4) * 0.13;
    this.applyWingFlutter(rig, wingTarget, dt);
    this.applyFestiveHeadMotion(
      rig,
      time,
      isFrozen ? 0 : isMoving ? 0.55 + Math.min(0.65, horizSpeed * 0.08) : snapshot.action === 'celebrate' || hasEmote ? 0.9 : 0.16,
      isFrozen ? 0 : rig.earAngle
    );

    // Champion Streak Fire: golden-amber flame wisps + swirling double-helix ember particles (onFireStreak === true)
    const showStreakAura = Boolean(snapshot.onFireStreak) && snapshot.alive && !isFrozen;
    rig.streakFlameGroup.visible = showStreakAura;
    if (showStreakAura) {
      rig.streakFlameGroup.rotation.y = time * 2.6;
      const baseHalo = rig.streakFlameGroup.userData.baseRing as THREE.Mesh | undefined;
      const outerHalo = rig.streakFlameGroup.userData.outerRing as THREE.Mesh | undefined;
      const wisps = rig.streakFlameGroup.userData.wisps as THREE.Mesh[] | undefined;
      const embers = rig.streakFlameGroup.userData.embers as THREE.Mesh[] | undefined;
      if (baseHalo) {
        const pulse = 0.96 + Math.sin(time * 9.5) * 0.065;
        baseHalo.scale.set(pulse, pulse, 1);
      }
      if (outerHalo) {
        const pulse2 = 1.0 + Math.cos(time * 7.5) * 0.055;
        outerHalo.scale.set(pulse2, pulse2, 1);
        outerHalo.rotation.z = -time * 3.8;
      }
      if (wisps) {
        for (let idx = 0; idx < wisps.length; idx++) {
          const wisp = wisps[idx];
          const baseA = (idx / wisps.length) * Math.PI * 2;
          const rise = (time * 1.95 + idx * (1 / wisps.length)) % 1;
          const rad = 0.52 - rise * 0.13 + Math.sin(time * 9.5 + idx) * 0.032;
          wisp.position.set(Math.cos(baseA) * rad, -0.26 + rise * 0.86, Math.sin(baseA) * rad);
          const s = Math.sin(rise * Math.PI);
          wisp.scale.set(0.88 * s + 0.15, 1.28 * s + 0.2, 0.88 * s + 0.15);
          wisp.rotation.z = Math.sin(time * 12 + idx * 1.3) * 0.24;
        }
      }
      if (embers) {
        for (let idx = 0; idx < embers.length; idx++) {
          const mote = embers[idx];
          const rise = (time * 1.45 + idx * 0.11) % 1;
          const helixAngle = (idx / embers.length) * Math.PI * 2 + rise * Math.PI * 3.2;
          const rad = 0.58 - rise * 0.22 + Math.sin(time * 8 + idx * 1.7) * 0.04;
          mote.position.set(
            Math.cos(helixAngle) * rad,
            -0.32 + rise * 1.24,
            Math.sin(helixAngle) * rad
          );
          mote.rotation.set(time * 9 + idx, helixAngle, time * 7);
          const s = Math.sin(rise * Math.PI);
          mote.scale.setScalar(0.18 + 0.92 * s);
        }
      }
    }

    const showHud = options?.showHud ?? true;
    const isLocalHud = Boolean(options?.isLocalPlayer);
    const invSqrtScale = 1 / Math.sqrt(Math.max(0.6, rig.curSizeScale));
    const titleId: TitleId = snapshot.title ?? 'none';
    const hasTitleBadge = Boolean(titleId !== 'none' && TITLES[titleId]?.badge);
    const baseNameY =
      rig.loadout.head === 'reindeer_antlers'
        ? 1.44
        : rig.loadout.head !== 'none' || rig.crownMesh.visible
        ? 1.39
        : 1.35;
    rig.nameSprite.visible = showHud && snapshot.alive;
    if (rig.nameSprite.visible) {
      const nameW = (isLocalHud ? 1.82 : 1.74) * invSqrtScale;
      const nameH = (isLocalHud ? 0.6825 : 0.6525) * invSqrtScale;
      rig.nameSprite.position.y = baseNameY;
      rig.nameSprite.scale.set(nameW, nameH, 1);
      const revProg = THREE.MathUtils.clamp(snapshot.reviveProgress ?? 0, 0, 1);
      const downedRemain = THREE.MathUtils.clamp((snapshot.downedTimer ?? 0) / 12, 0, 1);
      const barRatio = isDowned
        ? revProg > 0.01
          ? revProg
          : downedRemain
        : isKo
        ? 1 - Math.max(0, Math.min(1, snapshot.koTimer / Math.max(0.1, snapshot.maxKoTimer)))
        : Math.max(0, Math.min(1, snapshot.stamina / Math.max(1, snapshot.maxStamina)));
      const quantized = Math.round(barRatio * 24);
      const hudFlags =
        (snapshot.onFireStreak ? 1 : 0) |
        (isKo ? 2 : 0) |
        (isFrozen ? 4 : 0) |
        (isDowned ? (revProg > 0.01 ? 16 : 8) : 0);
      if (
        rig.lastHudKey === '' ||
        rig.lastHudQuant !== quantized ||
        rig.lastHudFlags !== hudFlags ||
        rig.lastHudName !== snapshot.name ||
        rig.lastHudColor !== snapshot.color ||
        rig.lastHudTeam !== rig.activeTeam ||
        rig.lastHudTitle !== titleId
      ) {
        rig.lastHudName = snapshot.name;
        rig.lastHudColor = snapshot.color;
        rig.lastHudTeam = rig.activeTeam;
        rig.lastHudTitle = titleId;
        rig.lastHudFlags = hudFlags;
        rig.lastHudQuant = quantized;
        rig.lastHudKey = `${snapshot.name}|${snapshot.color}|${rig.activeTeam ?? ''}|${titleId}|${hudFlags}|${quantized}`;
        this.redrawHudSprite(
          rig,
          snapshot.name,
          snapshot.color,
          barRatio,
          snapshot.hp,
          isKo,
          rig.activeTeam,
          isFrozen,
          titleId,
          Boolean(snapshot.onFireStreak),
          isDowned,
          revProg > 0.01
        );
      }
    }

    // Floating crisp 3D speech callout bubble above head
    const rawSpeech = snapshot.speechText;
    const explicitSpeech =
      rawSpeech && rawSpeech.length > 0
        ? rawSpeech.charCodeAt(0) <= 32 || rawSpeech.charCodeAt(rawSpeech.length - 1) <= 32
          ? rawSpeech.trim()
          : rawSpeech
        : '';
    const emoteSpeech =
      !explicitSpeech && snapshot.emote && snapshot.emoteTimer > 0
        ? CALLOUT_BUBBLES[snapshot.emote]?.text ?? ''
        : '';
    const activeSpeech = showHud && snapshot.alive ? explicitSpeech || emoteSpeech : '';
    if (activeSpeech) {
      if (activeSpeech !== rig.lastSpeechText) {
        rig.lastSpeechText = activeSpeech;
        rig.speechPop = 0.36;
        this.redrawSpeechSprite(rig, activeSpeech);
      }
      rig.speechPop = dampVal(rig.speechPop, 1, 18, dt);
      const bob = Math.sin(time * 5.5) * 0.03;
      rig.speechSprite.visible = true;
      const baseSpeechY = rig.nameSprite.visible
        ? baseNameY + (hasTitleBadge ? 0.44 : 0.34)
        : 1.36;
      rig.speechSprite.position.y = baseSpeechY + bob;
      rig.speechSprite.scale.set(
        1.96 * rig.speechPop * invSqrtScale,
        0.588 * rig.speechPop * invSqrtScale,
        1
      );
    } else {
      rig.speechSprite.visible = false;
      rig.lastSpeechText = '';
      rig.speechPop = 0.36;
    }
  }

  public updateMenuPose(rig: AnimalRig, dt: number, time: number, celebrate: boolean): void {
    rig.dizzyRing.visible = false;
    rig.powerAura.visible = false;
    rig.ultAuraGroup.visible = false;
    rig.reviveHaloGroup.visible = false;
    rig.streakFlameGroup.visible = false;
    rig.crownMesh.visible = false;
    rig.frozenCube.visible = false;
    rig.shockRing.visible = false;
    rig.guardBubbleMesh.visible = false;
    rig.chargeGlow.visible = false;
    rig.exhaustSweatGroup.visible = false;
    rig.contactShadow.visible = false;
    rig.localRing.visible = false;
    rig.teamRing.visible = false;
    rig.activeTeam = null;
    rig.nameSprite.visible = false;
    rig.speechSprite.visible = false;
    rig.koEyes.visible = false;
    rig.bodyPivot.visible = true;
    if (rig.appliedChillQuant !== 0 || rig.hitFlashTimer > 0 || rig.hitFlashApplied) {
      rig.curChillProgress = 0;
      rig.appliedChillQuant = 0;
      rig.hitFlashTimer = 0;
      rig.hitFlashApplied = false;
      this.applySkinAndChill(rig);
    }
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

    const menuWingTarget = celebrate
      ? Math.sin(time * 14.5) * 0.38
      : Math.sin(time * 3.2) * 0.14;
    this.applyWingFlutter(rig, menuWingTarget, dt);
    this.applyFestiveHeadMotion(
      rig,
      time,
      celebrate ? 0.92 : 0.2,
      celebrate ? -Math.abs(Math.sin(time * 7.2)) * 0.34 : Math.sin(time * 2.8) * 0.06
    );

    if (rig.hasCustomModel) {
      const hop = celebrate ? Math.abs(Math.sin(time * 7.2)) : 0;
      const breathe = Math.sin(time * 3.05);
      const targetRotX = celebrate
        ? Math.sin(time * 7.2) * -0.08
        : breathe * -0.024 + Math.sin(time * 1.45) * 0.018;
      const targetRotY = celebrate ? Math.sin(time * 4.2) * 0.28 : Math.sin(time * 1.15) * 0.095;
      const targetRotZ = celebrate ? Math.sin(time * 7.2) * 0.11 : Math.sin(time * 1.7) * 0.042;
      const targetSq = celebrate ? hop * 0.14 - 0.05 : breathe * 0.036;

      rig.curCustomZ = dampVal(rig.curCustomZ, 0, 15, dt);
      rig.curCustomRotX = dampVal(rig.curCustomRotX, targetRotX, 15, dt);
      rig.curCustomRotY = dampVal(rig.curCustomRotY, targetRotY, 15, dt);
      rig.curCustomRotZ = dampVal(rig.curCustomRotZ, targetRotZ, 15, dt);
      rig.curCustomSquash = dampVal(rig.curCustomSquash, targetSq, 16, dt);
      const csy = 1 + rig.curCustomSquash;
      const csxz = 1 / Math.sqrt(Math.max(0.7, csy));

      // Foot-pinned flush grounding onto Menu cobblestone patioDisk (top = +0.006 -> local -0.544)
      const menuLift = celebrate ? hop * 0.22 : 0;
      const totalRotX = rig.bodyPivot.rotation.x + rig.curCustomRotX;
      const totalRotZ = rig.bodyPivot.rotation.z + rig.curCustomRotZ;
      const flushMenuY = computeFlushGlbContainerY(
        rig.bodyPivot.position.y,
        rig.bodyPivot.scale.y,
        csy,
        MENU_PATIO_ROOT_FLOOR_Y,
        menuLift,
        totalRotX,
        totalRotZ
      );
      rig.curCustomY = flushMenuY;
      rig.customModelContainer.position.set(0, flushMenuY, rig.curCustomZ);
      rig.customModelContainer.rotation.set(
        rig.curCustomRotX,
        rig.curCustomRotY,
        rig.curCustomRotZ
      );
      rig.customModelContainer.scale.set(csxz, csy, csxz);

      if (rig.customExtras?.hasSkeleton) {
        this.updateCustomMenuSkeleton(rig, dt, time, celebrate);
      }
    }
  }

  public updatePodiumPose(rig: AnimalRig, dt: number, time: number, rank: number): void {
    rig.dizzyRing.visible = false;
    rig.powerAura.visible = false;
    rig.ultAuraGroup.visible = false;
    rig.reviveHaloGroup.visible = false;
    rig.streakFlameGroup.visible = false;
    rig.frozenCube.visible = false;
    rig.shockRing.visible = false;
    rig.guardBubbleMesh.visible = false;
    rig.chargeGlow.visible = false;
    rig.exhaustSweatGroup.visible = false;
    rig.contactShadow.visible = false;
    rig.localRing.visible = false;
    rig.teamRing.visible = false;
    rig.activeTeam = null;
    rig.nameSprite.visible = false;
    rig.speechSprite.visible = false;
    rig.koEyes.visible = false;
    rig.bodyPivot.visible = true;
    rig.curSizeScale = 1;
    rig.root.scale.setScalar(1);
    if (rig.appliedChillQuant !== 0 || rig.hitFlashTimer > 0 || rig.hitFlashApplied) {
      rig.curChillProgress = 0;
      rig.appliedChillQuant = 0;
      rig.hitFlashTimer = 0;
      rig.hitFlashApplied = false;
      this.applySkinAndChill(rig);
    }
    rig.crownMesh.visible = rig.loadout.head !== 'crown' && rank === 0;
    this.syncEquippedWeapon(rig, null);
    rig.leftArmPivot.position.set(-0.355, 0.12, 0.02);
    rig.rightArmPivot.position.set(0.355, 0.12, 0.02);
    rig.leftArmLimb.scale.set(1, 1, 1);
    rig.rightArmLimb.scale.set(1, 1, 1);
    rig.bodyPivot.scale.set(1, 1, 1);
    const podiumHeadScale = rig.hasCustomModel && rig.customGlbFit ? rig.customGlbFit.headScale : 1;
    rig.headPivot.scale.setScalar(podiumHeadScale);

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
    const podiumWingTarget = Math.sin(phase * (rank === 0 ? 13.5 : 9.5)) * (rank === 0 ? 0.36 : 0.22);
    this.applyWingFlutter(rig, podiumWingTarget, dt);
    this.applyFestiveHeadMotion(
      rig,
      phase,
      rank === 0 ? 0.95 : 0.55,
      -Math.abs(Math.sin(phase * (rank === 0 ? 6.5 : 4.5))) * 0.3
    );

    if (rig.hasCustomModel) {
      const hop = Math.abs(Math.sin(phase * (rank === 0 ? 6.5 : 4.5)));
      const sq = hop * (rank === 0 ? 0.14 : 0.08) - 0.04;
      const csy = 1 + sq;
      const csxz = 1 / Math.sqrt(Math.max(0.72, csy));
      const rotX = -hop * (rank === 0 ? 0.08 : 0.04);
      const rotY = Math.sin(phase * 3.2) * (rank === 0 ? 0.2 : 0.12);
      const rotZ = Math.sin(phase * 5.0) * 0.085;
      const podiumLift = hop * (rank === 0 ? 0.28 : 0.12);
      const flushPodiumY = computeFlushGlbContainerY(
        rig.bodyPivot.position.y,
        1,
        csy,
        ARENA_DECK_ROOT_FLOOR_Y,
        podiumLift,
        rotX,
        rotZ
      );
      rig.customModelContainer.position.set(0, flushPodiumY, 0);
      rig.customModelContainer.rotation.set(rotX, rotY, rotZ);
      rig.customModelContainer.scale.set(csxz, csy, csxz);

      if (rig.customExtras?.hasSkeleton) {
        this.updateCustomMenuSkeleton(rig, dt, phase, true);
      }
    }
  }

  private updateCustomGlbPose(
    rig: AnimalRig,
    snapshot: FighterSnapshot,
    dt: number,
    time: number,
    horizSpeed: number,
    isMoving: boolean,
    isKo: boolean,
    isFrozen: boolean,
    isSwimming: boolean,
    isDowned: boolean,
    isReviving: boolean,
    isUltActive: boolean
  ): void {
    const isCarried = snapshot.grabbedById !== null;
    let targetY = 0.034;
    let groundedLift = 0;
    let pinFeetToFloor =
      snapshot.grounded &&
      !isCarried &&
      !isKo &&
      !isDowned &&
      !isSwimming &&
      snapshot.action !== 'dodge' &&
      snapshot.action !== 'dropkick';

    let targetZ = 0;
    let targetRotX = 0;
    let targetRotY = 0;
    let targetRotZ = 0;
    let targetSquash = rig.squash * 0.78;

    const waddle = Math.sin(rig.walkPhase);
    const stride = Math.cos(rig.walkPhase);
    const idPhase = (rig.blinkOffset ?? 0) * 1.7;

    if (isFrozen) {
      groundedLift = 0;
      targetSquash = 0;
    } else if (isKo) {
      // Dramatic plush ragdoll KO flop: cartwheel stretch mid-air, flat plush pancake squash & dizzy twitch on deck!
      pinFeetToFloor = false;
      if (!snapshot.grounded) {
        targetY = 0.02;
        targetRotX = 0.24;
        targetRotZ = Math.sin(time * 11) * 0.22;
        targetSquash = 0.14;
      } else {
        const koImpact =
          rig.koBounceTimer > 0
            ? Math.sin((rig.koBounceTimer / 0.28) * Math.PI) * -0.16
            : 0;
        const dizzyTwitch = Math.sin(time * 3.4 + idPhase);
        targetY = -0.06;
        targetZ = -0.04;
        targetRotX = 0.12 + dizzyTwitch * 0.035;
        targetRotY = Math.cos(time * 2.1 + idPhase) * 0.08;
        targetRotZ = dizzyTwitch * 0.075;
        targetSquash = -0.14 + koImpact + dizzyTwitch * 0.022;
      }
    } else if (isDowned) {
      // Dramatic slumped SOS pose flush against the floor
      pinFeetToFloor = false;
      const revProg = THREE.MathUtils.clamp(snapshot.reviveProgress ?? 0, 0, 1);
      const breathe = Math.sin(time * 4.6) * 0.024;
      targetY = -0.11 + revProg * 0.07 + breathe;
      targetRotX = 0.34 - revProg * 0.16;
      targetRotZ = 0.16 * (1 - revProg * 0.5);
      targetSquash = -0.12 + breathe;
    } else if (isReviving) {
      const pat = Math.sin(time * 15);
      groundedLift = Math.abs(pat) * 0.022;
      targetZ = 0.09;
      targetRotX = 0.24 + pat * 0.05;
      targetSquash += pat * 0.03;
    } else if (isSwimming) {
      // Buoyant swim bob, paddle twist & cold-water hypothermia shiver
      pinFeetToFloor = false;
      const chill = THREE.MathUtils.clamp(snapshot.chillProgress ?? 0, 0, 1);
      const bob = Math.sin(time * 6.5) * 0.05;
      const shiver = Math.sin(time * (40 + chill * 26)) * (0.025 + chill * 0.085);
      const paddle = Math.sin(time * (13 - chill * 4));
      targetY = -0.05 + bob;
      targetRotX = 0.24;
      targetRotY = paddle * 0.26;
      targetRotZ = shiver;
    } else if (snapshot.action === 'dropkick') {
      // Horizontal airborne flying dropkick dive + heroic stretch
      pinFeetToFloor = false;
      targetY = 0.15;
      targetZ = 0.16;
      targetRotX = -0.38;
      targetRotZ = 0.2;
      targetSquash = 0.18;
    } else if (snapshot.action === 'headbutt') {
      // Forward torpedo headbutt ram
      groundedLift = 0.045;
      targetZ = 0.24;
      targetRotX = 0.4;
      targetSquash = 0.14;
    } else if (snapshot.action === 'dodge') {
      // Tight tucked 360° dodge somersault boost (layered smoothly with bodyPivot 2*PI X-roll)
      pinFeetToFloor = false;
      const rawDodge = snapshot.dodgeTimer ?? snapshot.actionTimer;
      const p = 1 - THREE.MathUtils.clamp(rawDodge / Math.max(0.2, rig.dodgeDuration), 0, 1);
      targetY = 0.04 + Math.sin(p * Math.PI) * 0.12;
      targetSquash = -0.15;
    } else if (snapshot.action === 'charge') {
      // Coiled elastic wind-up lean before super-punch release!
      const chargeVal = THREE.MathUtils.clamp(snapshot.chargeRatio ?? 0.38, 0, 1);
      const tremor = Math.sin(time * (28 + chargeVal * 18)) * 0.025 * chargeVal;
      targetZ = -0.09 * chargeVal;
      targetRotX = -0.19 * chargeVal + tremor;
      targetRotY = -0.32 * chargeVal;
      targetRotZ = tremor * 0.8;
      targetSquash += -0.1 * chargeVal;
    } else if (snapshot.action === 'punch') {
      // Snappy forward punch lean & dynamic shoulder-whip yaw twist
      const p = 1 - THREE.MathUtils.clamp(snapshot.actionTimer / Math.max(0.18, rig.punchDuration), 0, 1);
      const punchArc = Math.sin(p * Math.PI);
      const handSign = snapshot.punchHand === 'left' ? -1 : 1;
      const isHeavy = rig.punchVariant === 'haymaker' || rig.punchVariant === 'hook';
      targetZ = punchArc * (isHeavy ? 0.31 : 0.27);
      targetRotX = punchArc * (isHeavy ? 0.36 : 0.31);
      targetRotY =
        rig.punchVariant === 'haymaker'
          ? 0
          : handSign * punchArc * (rig.punchVariant === 'hook' ? 0.64 : 0.56);
      targetRotZ = -handSign * punchArc * 0.08;
      targetSquash += punchArc * 0.12;
    } else if (isUltActive) {
      // Energetic Ultimate surge per species
      if (snapshot.animal === 'husky' || snapshot.animal === 'dino') {
        const vib = Math.sin(time * 40) * 0.042;
        groundedLift = Math.abs(Math.sin(time * 11)) * 0.045;
        targetRotX = -0.25 + vib;
        targetSquash = 0.11;
      } else {
        const rush = Math.sin(time * 22);
        groundedLift = Math.abs(rush) * 0.11;
        targetZ = 0.14;
        targetRotX = 0.25;
        targetRotZ = rush * 0.16;
        targetSquash = Math.abs(rush) * 0.13;
      }
    } else if (
      snapshot.action === 'celebrate' ||
      (snapshot.emote && snapshot.emoteTimer > 0)
    ) {
      // Joyful elastic celebrate / emote hop & wiggle
      const hop = Math.abs(Math.sin(time * 8.2));
      groundedLift = hop * 0.18;
      targetRotX = -hop * 0.06;
      targetRotY = Math.sin(time * 5.5) * 0.28;
      targetRotZ = Math.cos(time * 8.2) * 0.14;
      targetSquash += hop * 0.15 - 0.045;
    } else if (!snapshot.grounded) {
      // Expressive mid-air jump stretch / descent tuck
      pinFeetToFloor = false;
      const airStretch = THREE.MathUtils.clamp(snapshot.vy * 0.024, -0.15, 0.2);
      targetY = 0.055;
      targetRotX = THREE.MathUtils.clamp(-snapshot.vy * 0.022, -0.2, 0.24);
      targetRotZ = Math.sin(time * 9 + idPhase) * 0.05;
      targetSquash += airStretch;
    } else if (isMoving || snapshot.action === 'run') {
      // Cheerful Party-Animals bouncy waddle tilt, forward lean & stride hip-twist!
      const sprintBoost = horizSpeed > 6.5 ? 1.26 : 1.0;
      const bounce = Math.abs(waddle);
      groundedLift = Math.pow(bounce, 1.15) * 0.088 * sprintBoost;
      targetZ = 0.03 * sprintBoost;
      targetRotX = (0.135 + bounce * 0.045) * sprintBoost;
      targetRotZ = waddle * 0.172 * sprintBoost;
      targetRotY = stride * 0.235 * sprintBoost;
      targetSquash += (bounce - 0.36) * 0.135;
    } else {
      // Cozy, lively Pixar plush idle squash-breathe & curious head-to-toe micro-tilt (paws 100% planted!)
      const breathe = Math.sin(time * 3.15 + idPhase);
      groundedLift = 0;
      targetRotX = breathe * -0.026 + Math.sin(time * 1.5 + idPhase) * 0.018;
      targetRotY = Math.sin(time * 1.25 + idPhase) * 0.085;
      targetRotZ = Math.cos(time * 1.8 + idPhase) * 0.042;
      targetSquash += breathe * 0.038;
    }

    // Layer responsive active-ragdoll spring jolt onto .glb torso when struck or changing momentum
    if (!isFrozen && !isKo) {
      targetRotX += rig.ragTorsoAngleX * 0.42;
      targetRotZ += rig.ragTorsoAngleZ * 0.42;
    }

    const blend =
      snapshot.action === 'punch' ||
      snapshot.action === 'dropkick' ||
      snapshot.action === 'headbutt'
        ? 25
        : 17;
    rig.curCustomZ = dampVal(rig.curCustomZ, targetZ, blend, dt);
    rig.curCustomRotX = dampVal(rig.curCustomRotX, targetRotX, blend, dt);
    rig.curCustomRotY = dampVal(rig.curCustomRotY, targetRotY, blend, dt);
    rig.curCustomRotZ = dampVal(rig.curCustomRotZ, targetRotZ, blend, dt);
    const squashBlend = rig.hitFlashTimer > 0 || Math.abs(rig.squash) > 0.18 ? 26 : 18;
    rig.curCustomSquash = dampVal(
      rig.curCustomSquash,
      THREE.MathUtils.clamp(targetSquash, -0.3, 0.32),
      squashBlend,
      dt
    );

    const csy = 1 + rig.curCustomSquash;
    const csxz = 1 / Math.sqrt(Math.max(0.66, csy));

    if (pinFeetToFloor) {
      const totalRotX = rig.bodyPivot.rotation.x + rig.curCustomRotX;
      const totalRotZ = rig.bodyPivot.rotation.z + rig.curCustomRotZ;
      const flushY = computeFlushGlbContainerY(
        rig.bodyPivot.position.y,
        rig.bodyPivot.scale.y,
        csy,
        ARENA_DECK_ROOT_FLOOR_Y,
        groundedLift,
        totalRotX,
        totalRotZ
      );
      rig.curCustomY = flushY;
    } else {
      rig.curCustomY = dampVal(rig.curCustomY, targetY, blend, dt);
    }

    rig.customModelContainer.position.set(0, rig.curCustomY, rig.curCustomZ);
    rig.customModelContainer.rotation.set(
      rig.curCustomRotX,
      rig.curCustomRotY,
      rig.curCustomRotZ
    );
    rig.customModelContainer.scale.set(csxz, csy, csxz);

    if (rig.customExtras?.hasSkeleton) {
      this.updateCustomCombatSkeleton(
        rig,
        snapshot,
        dt,
        time,
        horizSpeed,
        isMoving,
        isKo,
        isFrozen,
        isSwimming,
        isDowned,
        isReviving,
        isUltActive
      );
    }
  }

  private updateCustomMenuSkeleton(
    rig: AnimalRig,
    dt: number,
    time: number,
    celebrate: boolean
  ): void {
    const extras = rig.customExtras;
    if (!extras?.hasSkeleton) return;
    this.setCustomXrayState(rig, false, false);

    const target = createDefaultCustomSkeletalState();
    const idPhase = (rig.blinkOffset ?? 0) * 1.7;

    if (celebrate) {
      const hopWave = Math.sin(time * 7.2);
      const waveArm = Math.sin(time * 13.5) * 0.28;
      target.lArmDrop = 0.62 + waveArm;
      target.rArmDrop = -0.62 - waveArm;
      target.lArmSwing = -0.35;
      target.rArmSwing = 0.35;
      target.lElbow = -0.48;
      target.rElbow = 0.48;
      target.lLegSwing = hopWave * 0.24;
      target.rLegSwing = -hopWave * 0.24;
      target.lKnee = Math.max(0, -hopWave) * 0.35;
      target.rKnee = Math.max(0, hopWave) * 0.35;
      target.spinePitch = -0.06;
      target.spineYaw = Math.sin(time * 4.2) * 0.16;
      target.headPitch = -0.08;
      target.headRoll = Math.sin(time * 5.2) * 0.08;
      target.earFlop = -Math.abs(hopWave) * 0.24;
      target.jawOpen = 0.28 + Math.abs(Math.sin(time * 8.5)) * 0.1;
      target.collarSwingX = Math.abs(hopWave) * 0.28;
      this.setCustomEyeExpression(rig, 'squint');
    } else {
      const breathe = Math.sin(time * 2.9 + idPhase);
      const sway = Math.sin(time * 1.6 + idPhase);
      target.lArmDrop = -0.94 + breathe * 0.03;
      target.rArmDrop = 0.94 - breathe * 0.03;
      target.lArmSwing = -0.14 + Math.sin(time * 2.4 + idPhase) * 0.06;
      target.rArmSwing = 0.14 - Math.sin(time * 2.4 + idPhase) * 0.06;
      target.lElbow = -0.36;
      target.rElbow = 0.36;
      target.spinePitch = breathe * 0.025;
      target.spineYaw = sway * 0.07;
      target.headPitch = Math.sin(time * 1.9 + idPhase) * 0.05;
      target.headYaw = Math.sin(time * 1.25 + idPhase) * 0.11;
      target.headRoll = Math.sin(time * 1.55 + idPhase) * 0.065;
      target.earFlop = Math.sin(time * 2.9 + idPhase - 0.5) * 0.08;
      target.jawOpen = 0.04 + Math.max(0, breathe) * 0.06;
      target.collarSwingX = breathe * 0.06;

      const blinkCycle = (time + rig.blinkOffset) % 3.2;
      this.setCustomEyeExpression(rig, blinkCycle < 0.15 ? 'squint' : 'neutral');
    }

    this.blendCustomSkeletonState(rig.customSkelState, target, celebrate ? 18 : 13, dt);
    this.applyCustomSkeletonPose(rig);
    this.syncCustomBoneAttachments(rig);
  }

  private updateCustomCombatSkeleton(
    rig: AnimalRig,
    snapshot: FighterSnapshot,
    dt: number,
    time: number,
    horizSpeed: number,
    isMoving: boolean,
    isKo: boolean,
    isFrozen: boolean,
    isSwimming: boolean,
    isDowned: boolean,
    isReviving: boolean,
    isUltActive: boolean
  ): void {
    const extras = rig.customExtras;
    if (!extras?.hasSkeleton) return;

    const isShocked = (snapshot.shockedTimer ?? 0) > 0;
    const isCarried = snapshot.grabbedById !== null;
    const isCarrying = snapshot.action === 'carrying' || snapshot.grabTargetId !== null;
    const isGuarding = snapshot.action === 'guard' || Boolean(snapshot.guarding);
    const isParry = snapshot.action === 'parry';
    const isExhausted = snapshot.action === 'exhausted' || Boolean(snapshot.exhausted);
    const isColdShiver = isSwimming && (snapshot.chillProgress ?? 0) > 0.2;
    const hasEmote = Boolean(snapshot.emote && snapshot.emoteTimer > 0);
    const idPhase = (rig.blinkOffset ?? 0) * 1.7;

    // 1. X-ray shock pulse
    if (isShocked) {
      const xrayOn = Math.sin(time * 54) > 0.05;
      this.setCustomXrayState(rig, true, xrayOn);
    } else if (rig.customXrayDimmed) {
      this.setCustomXrayState(rig, false, false);
    }

    // 2. Eye expressions (neutral / squint / dazed)
    const blinkCycle = (time + rig.blinkOffset) % 3.1;
    const isDazedExpr =
      isKo ||
      isDowned ||
      isExhausted ||
      (snapshot.stumbleTimer ?? 0) > 0 ||
      (isShocked && Math.sin(time * 42) > 0) ||
      snapshot.emote === 'help';
    const isSquintExpr =
      !isDazedExpr &&
      !isFrozen &&
      (blinkCycle < 0.14 ||
        isColdShiver ||
        rig.candyChompTimer > 0 ||
        snapshot.action === 'celebrate' ||
        snapshot.action === 'charge' ||
        snapshot.action === 'punch' ||
        snapshot.action === 'headbutt' ||
        snapshot.action === 'dropkick' ||
        isGuarding ||
        isParry ||
        snapshot.emote === 'wave' ||
        snapshot.emote === 'dance' ||
        snapshot.emote === 'angry');
    this.setCustomEyeExpression(rig, isDazedExpr ? 'dazed' : isSquintExpr ? 'squint' : 'neutral');

    // 3. Target skeletal pose
    const target = createDefaultCustomSkeletalState();
    const hasWeapon = snapshot.weaponType !== null;
    const waddle = Math.sin(rig.walkPhase);

    if (isFrozen) {
      target.lArmDrop = -0.82;
      target.rArmDrop = 0.82;
      target.lElbow = -0.5;
      target.rElbow = 0.5;
    } else if (isKo) {
      const twitch = Math.sin(time * 4.5 + idPhase);
      target.lArmDrop = -0.52 + twitch * 0.12;
      target.rArmDrop = 0.52 - twitch * 0.12;
      target.lArmSwing = 0.28;
      target.rArmSwing = -0.28;
      target.lElbow = -0.22;
      target.rElbow = 0.22;
      target.lLegSwing = 0.22;
      target.rLegSwing = -0.18;
      target.headPitch = 0.18;
      target.headRoll = twitch * 0.18;
      target.earFlop = 0.34;
      target.jawOpen = 0.34;
    } else if (isDowned) {
      const pant = Math.sin(time * 5.2);
      target.lArmDrop = -0.88;
      target.rArmDrop = 0.88;
      target.lArmSwing = -0.45;
      target.rArmSwing = 0.45;
      target.lElbow = -0.6;
      target.rElbow = 0.6;
      target.spinePitch = 0.24;
      target.headPitch = 0.22 + pant * 0.05;
      target.earFlop = 0.3;
      target.jawOpen = 0.26 + Math.max(0, pant) * 0.1;
    } else if (isCarried) {
      const flail = Math.sin(time * 18);
      target.lArmDrop = 0.45 + flail * 0.25;
      target.rArmDrop = -0.45 - flail * 0.25;
      target.lLegSwing = flail * 0.38;
      target.rLegSwing = -flail * 0.38;
      target.earFlop = 0.28;
      target.jawOpen = 0.28;
    } else if (snapshot.action === 'dropkick') {
      target.lArmDrop = -0.35;
      target.rArmDrop = 0.35;
      target.lArmSwing = 0.65;
      target.rArmSwing = -0.65;
      target.lLegSwing = -0.78;
      target.rLegSwing = -0.62;
      target.lKnee = 0.12;
      target.rKnee = 0.28;
      target.spinePitch = -0.18;
      target.headPitch = 0.16;
      target.earFlop = 0.32;
      target.jawOpen = 0.28;
    } else if (snapshot.action === 'headbutt') {
      target.lArmDrop = -0.72;
      target.rArmDrop = 0.72;
      target.lArmSwing = 0.6;
      target.rArmSwing = -0.6;
      target.spinePitch = 0.26;
      target.headPitch = 0.32;
      target.earFlop = 0.25;
      target.jawOpen = 0.18;
    } else if (snapshot.action === 'charge') {
      const chargeVal = THREE.MathUtils.clamp(snapshot.chargeRatio ?? 0.4, 0, 1);
      const tremor = Math.sin(time * 30) * 0.05 * chargeVal;
      target.lArmDrop = -0.75;
      target.rArmDrop = -0.15 * chargeVal + 0.65 * (1 - chargeVal);
      target.lArmSwing = -0.48;
      target.rArmSwing = -0.65 * chargeVal + tremor;
      target.rElbow = 0.85 * chargeVal + 0.35;
      target.lElbow = -0.58;
      target.spinePitch = -0.14 * chargeVal;
      target.spineYaw = -0.36 * chargeVal;
      target.headYaw = 0.28 * chargeVal;
      target.jawOpen = 0.12;
    } else if (snapshot.action === 'punch') {
      const p =
        1 - THREE.MathUtils.clamp(snapshot.actionTimer / Math.max(0.18, rig.punchDuration), 0, 1);
      const arc = Math.sin(p * Math.PI);
      const isLeft = snapshot.punchHand === 'left' && !hasWeapon;
      if (isLeft) {
        target.lArmDrop = THREE.MathUtils.lerp(-0.9, -0.08, arc);
        target.lArmSwing = THREE.MathUtils.lerp(-0.2, -1.28, arc);
        target.lElbow = THREE.MathUtils.lerp(-0.45, -0.1, arc);
        target.rArmDrop = 0.85;
        target.rArmSwing = -0.35 * arc;
        target.spineYaw = -0.45 * arc;
      } else {
        target.rArmDrop = THREE.MathUtils.lerp(0.9, 0.08, arc);
        target.rArmSwing = THREE.MathUtils.lerp(0.2, 1.28, arc);
        target.rElbow = THREE.MathUtils.lerp(0.45, 0.1, arc);
        target.lArmDrop = -0.85;
        target.lArmSwing = 0.35 * arc;
        target.spineYaw = 0.45 * arc;
      }
      target.spinePitch = 0.18 * arc;
      target.headYaw = isLeft ? 0.24 * arc : -0.24 * arc;
      target.jawOpen = 0.24 * arc;
      target.earFlop = 0.18 * arc;
    } else if (isGuarding || isParry) {
      target.lArmDrop = -0.38;
      target.rArmDrop = 0.38;
      target.lArmSwing = -0.78;
      target.rArmSwing = 0.78;
      target.lElbow = -1.15;
      target.rElbow = 1.15;
      target.spinePitch = 0.1;
    } else if (isCarrying || isReviving) {
      target.lArmDrop = -0.42;
      target.rArmDrop = 0.42;
      target.lArmSwing = -0.88;
      target.rArmSwing = 0.88;
      target.lElbow = -0.45;
      target.rElbow = 0.45;
      target.spinePitch = isReviving ? 0.18 : -0.06;
    } else if (isSwimming) {
      const paddle = Math.sin(time * 12);
      target.lArmDrop = -0.45;
      target.rArmDrop = 0.45;
      target.lArmSwing = -0.65 + paddle * 0.45;
      target.rArmSwing = 0.65 + paddle * 0.45;
      target.lLegSwing = -paddle * 0.42;
      target.rLegSwing = paddle * 0.42;
      target.headPitch = -0.18;
      target.jawOpen = isColdShiver ? 0.14 + Math.abs(Math.sin(time * 40)) * 0.12 : 0.1;
    } else if (snapshot.action === 'celebrate' || hasEmote) {
      const wave = Math.sin(time * 13);
      if (snapshot.emote === 'wave') {
        target.rArmDrop = -0.75 + wave * 0.26;
        target.rArmSwing = 0.32;
        target.rElbow = 0.36;
        target.headRoll = 0.12;
      } else {
        target.lArmDrop = 0.55 + wave * 0.24;
        target.rArmDrop = -0.55 - wave * 0.24;
        target.lArmSwing = -0.3;
        target.rArmSwing = 0.3;
        target.lLegSwing = Math.sin(time * 8.2) * 0.22;
        target.rLegSwing = -Math.sin(time * 8.2) * 0.22;
      }
      target.jawOpen = 0.26;
      target.earFlop = -Math.abs(Math.sin(time * 8.2)) * 0.22;
    } else if (!snapshot.grounded) {
      target.lArmDrop = -0.38;
      target.rArmDrop = 0.38;
      target.lArmSwing = -0.28;
      target.rArmSwing = 0.28;
      target.lLegSwing = -0.26;
      target.rLegSwing = 0.22;
      target.lKnee = 0.38;
      target.rKnee = 0.25;
      target.earFlop = THREE.MathUtils.clamp(-snapshot.vy * 0.04, -0.3, 0.32);
    } else if (isMoving || snapshot.action === 'run') {
      const sprintBoost = horizSpeed > 6.5 ? 1.25 : 1.0;
      const legAmp = 0.48 * sprintBoost;
      const armAmp = 0.62 * sprintBoost;
      target.lLegSwing = waddle * legAmp;
      target.rLegSwing = -waddle * legAmp;
      target.lKnee = Math.max(0, -waddle) * 0.45;
      target.rKnee = Math.max(0, waddle) * 0.45;
      target.lArmDrop = -0.84;
      target.rArmDrop = hasWeapon ? 0.62 : 0.84;
      target.lArmSwing = -0.12 + waddle * armAmp;
      target.rArmSwing = hasWeapon ? 0.56 - waddle * 0.26 : 0.12 - waddle * armAmp;
      target.lElbow = -0.45;
      target.rElbow = hasWeapon ? 0.68 : 0.45;
      target.spinePitch = 0.14 * sprintBoost;
      target.spineYaw = -waddle * 0.16;
      target.headPitch = -0.08 * sprintBoost;
      target.earFlop = Math.sin(rig.walkPhase * 2) * 0.14;
      target.collarSwingX = 0.18 + Math.abs(waddle) * 0.2;
      target.collarSwingZ = waddle * 0.15;
    } else {
      const breathe = Math.sin(time * 3.1 + idPhase);
      target.lArmDrop = -0.94 + breathe * 0.025;
      target.rArmDrop = hasWeapon ? 0.68 : 0.94 - breathe * 0.025;
      target.lArmSwing = -0.14;
      target.rArmSwing = hasWeapon ? 0.48 : 0.14;
      target.lElbow = -0.34;
      target.rElbow = hasWeapon ? 0.64 : 0.34;
      target.spinePitch = breathe * 0.024;
      target.headRoll = Math.sin(time * 1.5 + idPhase) * 0.055;
      target.headYaw = Math.sin(time * 1.15 + idPhase) * 0.08;
      target.earFlop = Math.sin(time * 3.1 + idPhase - 0.6) * 0.06;
      target.jawOpen = isExhausted ? 0.26 + Math.abs(Math.sin(time * 10)) * 0.12 : 0.03;
      target.collarSwingX = breathe * 0.04;
    }

    if (isShocked) {
      const jitter = Math.sin(time * 62);
      target.lArmDrop = -0.2 + jitter * 0.28;
      target.rArmDrop = 0.2 - jitter * 0.28;
      target.headRoll += jitter * 0.22;
      target.jawOpen = 0.36;
    }

    const skelBlend =
      snapshot.action === 'punch' ||
      snapshot.action === 'dropkick' ||
      snapshot.action === 'headbutt' ||
      isShocked
        ? 26
        : 16;
    this.blendCustomSkeletonState(rig.customSkelState, target, skelBlend, dt);
    this.applyCustomSkeletonPose(rig);
    this.syncCustomBoneAttachments(rig);
  }

  private blendCustomSkeletonState(
    cur: CustomSkeletalPoseState,
    target: CustomSkeletalPoseState,
    speed: number,
    dt: number
  ): void {
    cur.lArmDrop = dampVal(cur.lArmDrop, target.lArmDrop, speed, dt);
    cur.rArmDrop = dampVal(cur.rArmDrop, target.rArmDrop, speed, dt);
    cur.lArmSwing = dampVal(cur.lArmSwing, target.lArmSwing, speed, dt);
    cur.rArmSwing = dampVal(cur.rArmSwing, target.rArmSwing, speed, dt);
    cur.lArmSpread = dampVal(cur.lArmSpread, target.lArmSpread, speed, dt);
    cur.rArmSpread = dampVal(cur.rArmSpread, target.rArmSpread, speed, dt);
    cur.lElbow = dampVal(cur.lElbow, target.lElbow, speed, dt);
    cur.rElbow = dampVal(cur.rElbow, target.rElbow, speed, dt);
    cur.lLegSwing = dampVal(cur.lLegSwing, target.lLegSwing, speed, dt);
    cur.rLegSwing = dampVal(cur.rLegSwing, target.rLegSwing, speed, dt);
    cur.lKnee = dampVal(cur.lKnee, target.lKnee, speed, dt);
    cur.rKnee = dampVal(cur.rKnee, target.rKnee, speed, dt);
    cur.spinePitch = dampVal(cur.spinePitch, target.spinePitch, speed, dt);
    cur.spineYaw = dampVal(cur.spineYaw, target.spineYaw, speed, dt);
    cur.spineRoll = dampVal(cur.spineRoll, target.spineRoll, speed, dt);
    cur.headPitch = dampVal(cur.headPitch, target.headPitch, speed, dt);
    cur.headYaw = dampVal(cur.headYaw, target.headYaw, speed, dt);
    cur.headRoll = dampVal(cur.headRoll, target.headRoll, speed, dt);
    cur.earFlop = dampVal(cur.earFlop, target.earFlop, speed, dt);
    cur.jawOpen = dampVal(cur.jawOpen, target.jawOpen, speed, dt);
    cur.collarSwingX = dampVal(cur.collarSwingX, target.collarSwingX, speed, dt);
    cur.collarSwingZ = dampVal(cur.collarSwingZ, target.collarSwingZ, speed, dt);
  }

  private applyCustomSkeletonPose(rig: AnimalRig): void {
    const bones = rig.customExtras?.bones;
    if (!bones) return;
    const s = rig.customSkelState;

    setBoneCharEuler(bones.get('rig_spine_a'), s.spinePitch * 0.42, s.spineYaw * 0.4, s.spineRoll * 0.42);
    setBoneCharEuler(bones.get('rig_thorax'), s.spinePitch * 0.58, s.spineYaw * 0.6, s.spineRoll * 0.58);
    setBoneCharEuler(bones.get('rig_cranium'), s.headPitch, s.headYaw, s.headRoll);
    setBoneCharEuler(bones.get('rig_pinna_l_01'), s.earFlop, 0, s.earFlop * 0.3);
    setBoneCharEuler(bones.get('rig_pinna_l_02'), s.earFlop * 0.55, 0, 0);
    setBoneCharEuler(bones.get('rig_pinna_r_01'), s.earFlop, 0, -s.earFlop * 0.3);
    setBoneCharEuler(bones.get('rig_pinna_r_02'), s.earFlop * 0.55, 0, 0);
    setBoneCharEuler(bones.get('rig_jaw_01'), s.jawOpen, 0, 0);
    setBoneCharEuler(bones.get('rig_humerus_l'), s.lArmSpread, s.lArmSwing, s.lArmDrop);
    setBoneCharEuler(bones.get('rig_radius_l'), 0, s.lElbow, 0);
    setBoneCharEuler(bones.get('rig_humerus_r'), s.rArmSpread, s.rArmSwing, s.rArmDrop);
    setBoneCharEuler(bones.get('rig_radius_r'), 0, s.rElbow, 0);
    setBoneCharEuler(bones.get('rig_femur_l'), s.lLegSwing, 0, 0);
    setBoneCharEuler(bones.get('rig_tibia_l_01'), s.lKnee, 0, 0);
    setBoneCharEuler(bones.get('rig_femur_r'), s.rLegSwing, 0, 0);
    setBoneCharEuler(bones.get('rig_tibia_r_01'), s.rKnee, 0, 0);
    setBoneCharEuler(bones.get('rig_neckband_02'), s.collarSwingX, 0, s.collarSwingZ);
  }

  private getBoneTransformInContainer(
    bone: THREE.Object3D,
    container: THREE.Object3D,
    outPos: THREE.Vector3,
    outQuat: THREE.Quaternion
  ): boolean {
    const chain: THREE.Object3D[] = [];
    let cur: THREE.Object3D | null = bone;
    while (cur && cur !== container) {
      cur.updateMatrix();
      chain.push(cur);
      cur = cur.parent;
    }
    if (cur !== container || chain.length === 0) return false;
    SCRATCH_CHAIN_MAT.identity();
    for (let i = chain.length - 1; i >= 0; i--) {
      SCRATCH_CHAIN_MAT.multiply(chain[i].matrix);
    }
    SCRATCH_CHAIN_MAT.decompose(outPos, outQuat, SCRATCH_SCALE_VEC);
    return true;
  }

  private syncCustomBoneAttachments(rig: AnimalRig): void {
    const bones = rig.customExtras?.bones;
    if (!bones) return;
    const s = rig.customSkelState;

    // Head accessories follow rig_cranium cleanly in container space
    const headPitch = s.spinePitch + s.headPitch;
    const headYaw = s.spineYaw + s.headYaw;
    const headRoll = s.spineRoll + s.headRoll;
    SCRATCH_CHAR_EULER.set(headPitch, headYaw, headRoll, 'YXZ');
    SCRATCH_CHAR_QUAT.setFromEuler(SCRATCH_CHAR_EULER);
    rig.headPivot.quaternion.copy(SCRATCH_CHAR_QUAT);

    const cranium = bones.get('rig_cranium');
    if (cranium && this.getBoneTransformInContainer(cranium.bone, rig.customModelContainer, SCRATCH_BONE_WORLD, SCRATCH_QUAT_TMP)) {
      // Shift headPivot slightly with torso pitch/yaw lean around thorax/pelvis
      SCRATCH_HEAD_OFFSET.set(
        rig.customBaseHeadPivotPos.x,
        rig.customBaseHeadPivotPos.y - 0.333,
        rig.customBaseHeadPivotPos.z + 0.061
      ).applyQuaternion(SCRATCH_CHAR_QUAT);
      rig.headPivot.position.set(
        SCRATCH_BONE_WORLD.x + SCRATCH_HEAD_OFFSET.x,
        SCRATCH_BONE_WORLD.y + SCRATCH_HEAD_OFFSET.y,
        SCRATCH_BONE_WORLD.z + SCRATCH_HEAD_OFFSET.z
      );
    }

    // Weapon mount follows ik_grip_r right paw when armed
    if (rig.activeWeapon !== null) {
      const grip = bones.get('ik_grip_r') ?? bones.get('rig_carpus_r');
      const rUpper = bones.get('rig_humerus_r');
      if (
        grip &&
        this.getBoneTransformInContainer(grip.bone, rig.customModelContainer, SCRATCH_GRIP_POS, SCRATCH_QUAT_TMP)
      ) {
        rig.weaponMount.position.copy(SCRATCH_GRIP_POS);
        if (rUpper) {
          this.getBoneTransformInContainer(rUpper.bone, rig.customModelContainer, SCRATCH_SHOULDER_POS, SCRATCH_QUAT_TMP);
        }
        SCRATCH_CHAR_EULER.set(
          s.spinePitch * 0.6 - (s.rArmSwing - 0.14) * 0.72,
          s.spineYaw + (s.rArmSwing - 0.14) * 0.45,
          s.spineRoll * 0.5 + (s.rArmDrop - 0.94) * 0.45,
          'YXZ'
        );
        rig.weaponMount.quaternion.setFromEuler(SCRATCH_CHAR_EULER);
      }
    }
  }

  private setCustomEyeExpression(rig: AnimalRig, mode: 'neutral' | 'squint' | 'dazed'): void {
    const extras = rig.customExtras;
    if (!extras) return;
    if (extras.eyesDazed.length === 0 && extras.eyesSquint.length === 0) return;

    const showDazed = mode === 'dazed' && extras.eyesDazed.length > 0;
    const showSquint = !showDazed && mode === 'squint' && extras.eyesSquint.length > 0;
    const showNeutral = !showDazed && !showSquint;

    for (let i = 0; i < extras.eyesNeutral.length; i++) {
      extras.eyesNeutral[i].visible = showNeutral;
    }
    for (let i = 0; i < extras.eyesDazed.length; i++) {
      extras.eyesDazed[i].visible = showDazed;
    }
    for (let i = 0; i < extras.eyesSquint.length; i++) {
      extras.eyesSquint[i].visible = showSquint;
    }
  }

  private setCustomXrayState(rig: AnimalRig, active: boolean, flashOn: boolean): void {
    const extras = rig.customExtras;
    if (!extras || extras.xrayMeshes.length === 0) return;
    if (!active && !rig.customXrayDimmed) return;

    const showXray = active && flashOn;
    for (let i = 0; i < extras.xrayMeshes.length; i++) {
      extras.xrayMeshes[i].visible = showXray;
    }
    for (let i = 0; i < extras.furShellMeshes.length; i++) {
      extras.furShellMeshes[i].visible = !showXray;
    }
    for (let i = 0; i < extras.coatMeshes.length; i++) {
      const rawMat = extras.coatMeshes[i].material;
      const mats = Array.isArray(rawMat) ? rawMat : [rawMat];
      for (const m of mats) {
        if (!m) continue;
        if (active) {
          if (!m.transparent) m.transparent = true;
          m.opacity = showXray ? 0.24 : 1.0;
        } else {
          m.transparent = false;
          m.opacity = 1.0;
        }
      }
    }
    rig.customXrayDimmed = active;
  }

  private applyWingFlutter(rig: AnimalRig, targetFlap: number, dt: number): void {
    rig.curWingFlap = dampVal(rig.curWingFlap, targetFlap, 18, dt);
    const flap = rig.curWingFlap;
    // Symmetric flapping around shoulder hinges (-1 left, +1 right)
    rig.wingLeftPivot.rotation.set(0.06, -(0.34 + flap), -(0.12 - flap * 0.28));
    rig.wingRightPivot.rotation.set(0.06, 0.34 + flap, 0.12 - flap * 0.28);
  }

  private applyFestiveHeadMotion(
    rig: AnimalRig,
    time: number,
    energy: number,
    verticalLag: number
  ): void {
    if (rig.accessoryNodes.santa_hat.visible) {
      const swayZ = Math.sin(time * (4.2 + energy * 5.2)) * (0.08 + energy * 0.24) + verticalLag * 0.65;
      const swayX = Math.cos(time * (3.6 + energy * 4.5)) * (0.05 + energy * 0.16) + verticalLag * 0.35;
      rig.santaPomPivot.rotation.set(swayX, 0, swayZ);
    }
    if (rig.accessoryNodes.reindeer_antlers.visible) {
      for (let i = 0; i < rig.antlerBellPivots.length; i++) {
        const bell = rig.antlerBellPivots[i];
        const side = i === 0 ? -1 : 1;
        const jingle = Math.sin(time * (8.5 + energy * 9.5) + i * 1.4) * (0.09 + energy * 0.32);
        const swingX = Math.cos(time * (7.0 + energy * 8.0) + i * 0.9) * (0.06 + energy * 0.2) + verticalLag * 0.4;
        bell.rotation.set(swingX, 0, side * 0.08 + jingle);
      }
    }
  }

  private updateEarTips(rig: AnimalRig, tipBounce: number, tipSway = 0): void {
    const leftTip = rig.earLeftPivot?.userData.earTip as THREE.Group | undefined;
    if (leftTip) {
      leftTip.rotation.x = (leftTip.userData.baseRotX as number) + tipBounce;
      leftTip.rotation.z = (leftTip.userData.baseRotZ as number) + tipSway;
    }
    const rightTip = rig.earRightPivot?.userData.earTip as THREE.Group | undefined;
    if (rightTip) {
      rightTip.rotation.x = (rightTip.userData.baseRotX as number) + tipBounce;
      rightTip.rotation.z = (rightTip.userData.baseRotZ as number) - tipSway;
    }
  }

  public disposeRig(rig: AnimalRig): void {
    if (rig.customMixer) {
      rig.customMixer.stopAllAction();
      rig.customMixer = null;
    }
    disposeRigHierarchy(rig.root);
    rig.nameTexture.dispose();
    rig.speechTexture.dispose();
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
    const baseHeadScale = rig.hasCustomModel && rig.customGlbFit ? rig.customGlbFit.headScale : 1;
    rig.headPivot.scale.set(
      rig.curHeadScaleX * baseHeadScale,
      rig.curHeadScaleY * baseHeadScale,
      rig.curHeadScaleZ * baseHeadScale
    );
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
    oShock = false,
    chompHappy = false,
    exhausted = false,
    coldShiver = false
  ): void {
    const cycle = (time + rig.blinkOffset) % 3.1;
    let blinkClose = 0;
    if (cycle < 0.16) {
      blinkClose = Math.sin((cycle / 0.16) * Math.PI);
    }

    const isHappySmile =
      !oShock &&
      !coldShiver &&
      (chompHappy || action === 'celebrate' || emote === 'wave' || emote === 'dance');
    const isSosShock = oShock || emote === 'help';
    const isWeary =
      !isSosShock && !coldShiver && (exhausted || action === 'exhausted' || action === 'downed');
    const isFierce =
      !isSosShock &&
      !coldShiver &&
      !isWeary &&
      !isHappySmile &&
      (action === 'punch' ||
        action === 'ultimate' ||
        action === 'reviving' ||
        action === 'charge' ||
        action === 'guard' ||
        action === 'parry' ||
        action === 'dragging' ||
        action === 'headbutt' ||
        action === 'dropkick' ||
        action === 'grabbing' ||
        emote === 'angry');

    // Toggle between Happy Crescent Smile arcs vs Awake Pixar Acrylic Eyes
    rig.koEyes.visible = false;
    rig.happyEyes.visible = isHappySmile;
    rig.awakeEyes.visible = !isHappySmile;

    // Eye socket scale: wide-eyed pop on O-Shock, tense chatter squint on Freeze Shiver
    for (const sock of rig.awakeEyes.children) {
      if (isSosShock) {
        sock.scale.set(1.15, 1.18, 1.06);
      } else if (coldShiver) {
        const sq = Math.sin(time * 48) * 0.04;
        sock.scale.set(1.04, 0.88 + sq, 1.0);
      } else {
        sock.scale.set(1, 1, 1);
      }
    }

    // Eyelid aperture across all 5 expressions
    const openRot = (rig.leftEyelid.userData.openRotX as number | undefined) ?? -1.18;
    let lidRot = THREE.MathUtils.lerp(openRot, 0.66, blinkClose);
    let effectiveClose = blinkClose;
    if (isSosShock) {
      effectiveClose = 0;
      lidRot = openRot - 0.16;
    } else if (coldShiver) {
      effectiveClose = Math.max(blinkClose, 0.34 + Math.sin(time * 48) * 0.08);
      lidRot = THREE.MathUtils.lerp(openRot, 0.66, effectiveClose);
    } else if (isWeary) {
      effectiveClose = Math.max(blinkClose, 0.46);
      lidRot = THREE.MathUtils.lerp(openRot, 0.66, effectiveClose);
    } else if (isFierce) {
      effectiveClose = Math.max(blinkClose, 0.22);
      lidRot = THREE.MathUtils.lerp(openRot, 0.66, effectiveClose);
    }
    rig.leftEyelid.rotation.x = lidRot;
    rig.rightEyelid.rotation.x = lidRot;

    const showGlints = effectiveClose < 0.62;
    const leftGlints = rig.leftEyelid.userData.glints as THREE.Object3D[] | undefined;
    if (leftGlints) {
      for (let i = 0; i < leftGlints.length; i++) leftGlints[i].visible = showGlints;
    }
    const rightGlints = rig.rightEyelid.userData.glints as THREE.Object3D[] | undefined;
    if (rightGlints) {
      for (let i = 0; i < rightGlints.length; i++) rightGlints[i].visible = showGlints;
    }

    // Sculpted 3D O-mouth / chattering grimace / panting mouth
    if (isSosShock) {
      rig.shockMouth.visible = true;
      const gasp = 0.96 + Math.sin(time * 22) * 0.1;
      rig.shockMouth.scale.set(gasp, gasp * 1.1, 1);
    } else if (coldShiver) {
      rig.shockMouth.visible = true;
      const chatter = Math.abs(Math.sin(time * 46));
      rig.shockMouth.scale.set(1.24, 0.4 + chatter * 0.28, 1);
    } else if (isWeary) {
      rig.shockMouth.visible = true;
      const pant = 0.62 + Math.max(0, Math.sin(time * 11)) * 0.24;
      rig.shockMouth.scale.set(0.84, pant, 1);
    } else {
      rig.shockMouth.visible = false;
      rig.shockMouth.scale.set(1, 1, 1);
    }

    // Rosy cheek blush boost during Happy Crescent Smile ('celebrate' / Podium!)
    rig.blushDecalMat.opacity = isHappySmile
      ? Math.min(1.0, rig.baseBlushOpacity + 0.12)
      : rig.baseBlushOpacity;

    // Brow CapsuleGeometry base rotation is Math.PI / 2 (horizontal)
    if (isSosShock) {
      rig.leftBrow.rotation.z = Math.PI / 2 + 0.36;
      rig.rightBrow.rotation.z = Math.PI / 2 - 0.36;
      rig.leftBrow.position.y = rig.leftBrow.userData.baseY + 0.026;
      rig.rightBrow.position.y = rig.rightBrow.userData.baseY + 0.026;
    } else if (coldShiver) {
      const jitter = Math.sin(time * 48) * 0.05;
      rig.leftBrow.rotation.z = Math.PI / 2 + 0.24 + jitter;
      rig.rightBrow.rotation.z = Math.PI / 2 - 0.24 - jitter;
      rig.leftBrow.position.y = rig.leftBrow.userData.baseY + 0.006;
      rig.rightBrow.position.y = rig.rightBrow.userData.baseY + 0.006;
    } else if (isWeary) {
      rig.leftBrow.rotation.z = Math.PI / 2 + 0.3;
      rig.rightBrow.rotation.z = Math.PI / 2 - 0.3;
      rig.leftBrow.position.y = rig.leftBrow.userData.baseY - 0.01;
      rig.rightBrow.position.y = rig.rightBrow.userData.baseY - 0.01;
    } else if (isFierce) {
      rig.leftBrow.rotation.z = Math.PI / 2 - 0.38;
      rig.rightBrow.rotation.z = Math.PI / 2 + 0.38;
      rig.leftBrow.position.y = rig.leftBrow.userData.baseY - 0.016;
      rig.rightBrow.position.y = rig.rightBrow.userData.baseY - 0.016;
    } else if (isHappySmile) {
      rig.leftBrow.rotation.z = Math.PI / 2 + 0.2;
      rig.rightBrow.rotation.z = Math.PI / 2 - 0.2;
      rig.leftBrow.position.y = rig.leftBrow.userData.baseY + 0.02;
      rig.rightBrow.position.y = rig.rightBrow.userData.baseY + 0.02;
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
      } else if (weaponType === 'freeze' || weaponType === 'taser') {
        group.position.set(0, 0.02, 0.02);
      } else if (weaponType === 'plunger') {
        group.position.set(0, 0.02, 0.03);
      } else if (weaponType === 'banana') {
        group.position.set(0, 0.02, 0.06);
      } else if (weaponType === 'nunchucks') {
        group.position.set(0, 0.01, 0.04);
      } else if (weaponType === 'shovel') {
        group.position.set(0, 0, 0.04);
      } else if (weaponType === 'sticky_bomb') {
        group.position.set(0, 0.02, 0.06);
      } else if (weaponType === 'leaf_blower') {
        group.position.set(0, 0.02, 0.03);
      }
      cached = group;
      rig.weaponCache.set(weaponType, cached);
      rig.weaponHandles.set(weaponType, handle);
      rig.weaponMount.add(cached);
    }
    cached.visible = true;
  }

  private addPlushEyes(
    headPivot: THREE.Group,
    animal: AnimalId,
    lidMat: THREE.Material,
    browMat: THREE.Material
  ): {
    awakeEyes: THREE.Group;
    koEyes: THREE.Group;
    happyEyes: THREE.Group;
    leftEyelid: THREE.Mesh;
    rightEyelid: THREE.Mesh;
    leftBrow: THREE.Object3D;
    rightBrow: THREE.Object3D;
  } {
    const awakeEyes = new THREE.Group();
    const koEyes = new THREE.Group();
    const happyEyes = new THREE.Group();
    koEyes.visible = false;
    happyEyes.visible = false;
    headPivot.add(awakeEyes);
    headPivot.add(koEyes);
    headPivot.add(happyEyes);

    const isReptile = animal === 'croc' || animal === 'dino';
    const irisHex = getSpeciesIrisColor(animal);
    const irisBase = new THREE.Color(irisHex);
    const irisBright = irisBase.clone().lerp(new THREE.Color(0xffffff), 0.36);

    const eyeAcrylic = acrylicMat(0x09080f, 0.016);
    const irisRingMat = new THREE.MeshPhysicalMaterial({
      color: irisBase,
      emissive: irisBase,
      emissiveIntensity: 0.36,
      roughness: 0.025,
      metalness: 0.02,
      ior: 1.54,
      reflectivity: 0.96,
      envMapIntensity: 1.5,
      clearcoat: 1.0,
      clearcoatRoughness: 0.018,
    });
    const irisCrescentMat = new THREE.MeshBasicMaterial({
      color: irisBright,
      transparent: true,
      opacity: 0.88,
    });
    const socketRimMat = plushMat(
      new THREE.Color(ANIMALS[animal].primaryColor).multiplyScalar(0.68).getHex(),
      0.92
    );
    const eyeSpec = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const eyeSecondarySpec = new THREE.MeshBasicMaterial({ color: 0xf0f9ff });
    const lashMat = plushMat(0x1b1722, 0.85);
    lashMat.userData.noSkin = true;
    const koMat = new THREE.MeshBasicMaterial({ color: 0x1f2430 });

    // Panda tilted charcoal eye patches hugging the sculpted head contour
    if (animal === 'panda') {
      const patchMat = plushMat(ANIMALS.panda.secondaryColor);
      for (const side of [-1, 1]) {
        const patchGeo = makeHeadConformPatchGeometry(
          side * 0.39,
          0.13,
          0.255,
          0.345,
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

    const exU = isReptile ? 0.43 : 0.375;
    const eyU = isReptile ? 0.255 : 0.135;
    const ezU = Math.sqrt(Math.max(0.05, 1 - exU * exU - eyU * eyU));

    const irisRingGeo = new THREE.SphereGeometry(0.0616, 22, 10, 0, Math.PI * 2, 0.33, 0.44);
    irisRingGeo.rotateX(Math.PI / 2);

    const irisCrescentGeo = new THREE.SphereGeometry(
      0.062,
      16,
      6,
      -Math.PI * 0.84,
      Math.PI * 0.68,
      0.38,
      0.29
    );
    irisCrescentGeo.rotateX(Math.PI / 2);

    const eyelids: THREE.Mesh[] = [];
    const brows: THREE.Object3D[] = [];
    const surfPos = new THREE.Vector3();
    const surfNorm = new THREE.Vector3();

    for (const side of [-1, 1]) {
      evalHeadPoint(side * exU, eyU, ezU, isReptile, surfPos);
      evalHeadNormal(side * exU, eyU, ezU, isReptile, surfNorm);

      // Eye socket nested slightly inward along normal so eyeball sits inside plush fur
      const eyeCenter = surfPos.clone().addScaledVector(surfNorm, -0.009);
      const eyeYaw = Math.atan2(surfNorm.x, surfNorm.z) * 0.65;

      const eyeSocket = new THREE.Group();
      eyeSocket.position.copy(eyeCenter);
      eyeSocket.rotation.y = eyeYaw;
      awakeEyes.add(eyeSocket);

      // Soft recessed plush socket cushion ring around eyeball perimeter
      if (animal !== 'panda' && animal !== 'penguin') {
        const socketCushion = new THREE.Mesh(
          new THREE.TorusGeometry(0.059, 0.0065, 6, 20),
          socketRimMat
        );
        socketCushion.scale.set(0.96, 1.06, 0.7);
        socketCushion.position.set(0, 0, 0.01);
        eyeSocket.add(socketCushion);
      }

      // Glossy deep-obsidian acrylic eyeball core (central pupil + dark outer limbal ring)
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.061, 22, 18), eyeAcrylic);
      eye.scale.set(0.96, 1.06, 0.88);
      eyeSocket.add(eye);

      // Species-tailored colored inner iris ring conforming seamlessly to curved eyeball dome
      const irisRing = new THREE.Mesh(irisRingGeo, irisRingMat);
      irisRing.scale.set(0.96, 1.06, 0.88);
      eyeSocket.add(irisRing);

      // Luminous lower-iris bounce crescent highlight
      const irisCrescent = new THREE.Mesh(irisCrescentGeo, irisCrescentMat);
      irisCrescent.scale.set(0.96, 1.06, 0.88);
      eyeSocket.add(irisCrescent);

      // 3-point Pixar catchlights (conformed tightly to eyeball curvature so eyelids cover 100%)
      const glintMain = new THREE.Mesh(new THREE.SphereGeometry(0.0205, 10, 10), eyeSpec);
      glintMain.scale.set(1.18, 0.92, 0.24);
      glintMain.rotation.z = 0.35;
      glintMain.position.set(0.0175, 0.0215, 0.0498);
      eyeSocket.add(glintMain);

      const glintMid = new THREE.Mesh(new THREE.SphereGeometry(0.009, 8, 8), eyeSpec);
      glintMid.scale.set(1, 1, 0.38);
      glintMid.position.set(-0.018, 0.022, 0.0498);
      eyeSocket.add(glintMid);

      const glintLower = new THREE.Mesh(new THREE.SphereGeometry(0.0076, 8, 8), eyeSecondarySpec);
      glintLower.scale.set(1.06, 0.96, 0.38);
      glintLower.position.set(-0.014, -0.021, 0.05);
      eyeSocket.add(glintLower);

      const glintRim = new THREE.Mesh(new THREE.SphereGeometry(0.0054, 8, 8), eyeSpec);
      glintRim.scale.set(1.18, 0.72, 0.32);
      glintRim.rotation.z = -0.4;
      glintRim.position.set(0.02, -0.016, 0.0492);
      eyeSocket.add(glintRim);

      // Soft dark plush upper lash-arc hugging top of eye
      const lash = new THREE.Mesh(
        new THREE.TorusGeometry(0.06, 0.0072, 6, 16, Math.PI * 0.84),
        lashMat
      );
      lash.rotation.z = Math.PI * 0.08;
      lash.position.set(0, 0.004, 0.016);
      eyeSocket.add(lash);

      // Blinking upper eyelid sized generously outside eyeball + catchlights (subtle smug hood on Shiba)
      const openRotX = animal === 'shiba' ? -0.96 : -1.18;
      const lid = new THREE.Mesh(
        new THREE.SphereGeometry(0.071, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.56),
        lidMat
      );
      lid.scale.set(1.02, 1.08, 1.04);
      lid.rotation.x = openRotX;
      lid.userData.openRotX = openRotX;
      lid.userData.glints = [glintMain, glintMid, glintLower, glintRim];
      eyeSocket.add(lid);
      eyelids.push(lid);

      // Surface-conforming horizontal eyebrow positioned right on the forehead fur
      const browUy = eyU + 0.24;
      const browUx = side * (exU * 0.96);
      const browUz = Math.sqrt(Math.max(0.05, 1 - browUx * browUx - browUy * browUy));
      const bPos = evalHeadPoint(browUx, browUy, browUz, isReptile, new THREE.Vector3());
      const bNorm = evalHeadNormal(browUx, browUy, browUz, isReptile, new THREE.Vector3());
      bPos.addScaledVector(bNorm, 0.0075);

      const isMaroBrow = animal === 'shiba';
      const brow = new THREE.Mesh(
        new THREE.CapsuleGeometry(isMaroBrow ? 0.023 : 0.0175, isMaroBrow ? 0.04 : 0.052, 6, 10),
        browMat
      );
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

      // Smiling upward crescent arc (^ ^) for Happy Crescent Smile ('celebrate' / Podium)
      const smileEyeGroup = new THREE.Group();
      smileEyeGroup.position.copy(eyeCenter).addScaledVector(surfNorm, 0.044);
      smileEyeGroup.rotation.y = eyeYaw;
      const arcSpan = Math.PI * 0.86;
      const smileArc = new THREE.Mesh(
        new THREE.TorusGeometry(0.052, 0.012, 8, 18, arcSpan),
        lashMat
      );
      smileArc.rotation.z = (Math.PI - arcSpan) * 0.5;
      smileEyeGroup.add(smileArc);
      for (const endA of [(Math.PI - arcSpan) * 0.5, (Math.PI + arcSpan) * 0.5]) {
        const cap = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 6), lashMat);
        cap.position.set(Math.cos(endA) * 0.052, Math.sin(endA) * 0.052, 0);
        smileEyeGroup.add(cap);
      }
      happyEyes.add(smileEyeGroup);
    }

    return {
      awakeEyes,
      koEyes,
      happyEyes,
      leftEyelid: eyelids[0],
      rightEyelid: eyelids[1],
      leftBrow: brows[0],
      rightBrow: brows[1],
    };
  }

  /**
   * Builds a cute species-positioned 3D O-mouth for Wide-Eyed O-Shock, Shivering Freeze & Exhausted Panting.
   */
  private buildShockMouth(animal: AnimalId): THREE.Group {
    const group = new THREE.Group();
    let my = -0.126;
    let mz = 0.422;
    if (animal === 'fox') {
      my = -0.122;
      mz = 0.432;
    } else if (animal === 'pig') {
      my = -0.152;
      mz = 0.388;
    } else if (animal === 'duck') {
      my = -0.092;
      mz = 0.472;
    } else if (animal === 'penguin') {
      my = -0.104;
      mz = 0.444;
    } else if (animal === 'croc' || animal === 'dino') {
      my = -0.106;
      mz = 0.532;
    }
    group.position.set(0, my, mz);

    const cavityMat = new THREE.MeshBasicMaterial({ color: 0x261520 });
    const cavity = new THREE.Mesh(new THREE.SphereGeometry(0.033, 12, 10), cavityMat);
    cavity.scale.set(0.88, 1.15, 0.36);
    group.add(cavity);

    const innerTongueMat = new THREE.MeshBasicMaterial({ color: 0xff6b95 });
    const innerTongue = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 8), innerTongueMat);
    innerTongue.scale.set(0.86, 0.62, 0.34);
    innerTongue.position.set(0, -0.013, 0.007);
    group.add(innerTongue);

    const lipMat = plushMat(0x322429, 0.86);
    lipMat.userData.noSkin = true;
    const lipRim = new THREE.Mesh(new THREE.TorusGeometry(0.033, 0.0068, 6, 16), lipMat);
    lipRim.scale.set(0.88, 1.15, 0.55);
    group.add(lipRim);

    return group;
  }

  /**
   * Builds a bloom-safe golden-amber flame wisp & swirling double-helix ember aura for Win Streak champions.
   */
  private buildStreakFlameAura(): THREE.Group {
    const group = new THREE.Group();

    const baseRingMat = new THREE.MeshBasicMaterial({
      color: 0xff9f1c,
      transparent: true,
      opacity: 0.54,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const baseRing = new THREE.Mesh(new THREE.RingGeometry(0.44, 0.56, 28), baseRingMat);
    baseRing.rotation.x = -Math.PI / 2;
    baseRing.position.y = -0.42;
    baseRing.renderOrder = 4;
    group.add(baseRing);

    const outerRingMat = new THREE.MeshBasicMaterial({
      color: 0xffd166,
      transparent: true,
      opacity: 0.38,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const outerRing = new THREE.Mesh(new THREE.RingGeometry(0.6, 0.67, 6), outerRingMat);
    outerRing.rotation.x = -Math.PI / 2;
    outerRing.position.y = -0.415;
    outerRing.renderOrder = 4;
    group.add(outerRing);

    const flameGeo = new THREE.SphereGeometry(0.062, 10, 8);
    const fPos = flameGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < fPos.count; i++) {
      const vx = fPos.getX(i);
      const vy = fPos.getY(i);
      const vz = fPos.getZ(i);
      const u = (vy / 0.062 + 1) * 0.5;
      const taper = 1 - 0.72 * Math.pow(u, 1.3);
      const curl = Math.pow(u, 2) * 0.018;
      fPos.setXYZ(i, vx * taper + curl, vy * (u > 0.5 ? 1.6 : 1.0), vz * taper);
    }
    flameGeo.computeVertexNormals();

    const orangeEmberMat = new THREE.MeshStandardMaterial({
      color: 0xff7b1c,
      emissive: 0xd9480f,
      emissiveIntensity: 0.5,
      roughness: 0.34,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    const goldEmberMat = new THREE.MeshStandardMaterial({
      color: 0xffd166,
      emissive: 0xf48c06,
      emissiveIntensity: 0.46,
      roughness: 0.3,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
    });

    const wisps: THREE.Mesh[] = [];
    for (let i = 0; i < 8; i++) {
      const wisp = new THREE.Mesh(flameGeo, i % 2 === 0 ? orangeEmberMat : goldEmberMat);
      wisp.renderOrder = 15;
      group.add(wisp);
      wisps.push(wisp);
    }

    const sparkGeo = new THREE.OctahedronGeometry(0.032, 0);
    const sparkMat = new THREE.MeshBasicMaterial({
      color: 0xffe066,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
    });
    const embers: THREE.Mesh[] = [];
    for (let i = 0; i < 10; i++) {
      const mote = new THREE.Mesh(sparkGeo, i % 3 === 0 ? goldEmberMat : sparkMat);
      mote.renderOrder = 16;
      group.add(mote);
      embers.push(mote);
    }

    group.userData.baseRing = baseRing;
    group.userData.outerRing = outerRing;
    group.userData.wisps = wisps;
    group.userData.embers = embers;
    return group;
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
    stitchMat.userData.noSkin = true;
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
      tongueMat.userData.noSkin = true;
      const tongue = new THREE.Mesh(new THREE.SphereGeometry(0.042 * s, 10, 10), tongueMat);
      tongue.scale.set(0.92, 1.15, 0.48);
      tongue.rotation.x = 0.25;
      tongue.position.set(0, my - 0.052 * s, mz + 0.082 * s);
      headPivot.add(tongue);
    }
  }

  private addPaws(
    bodyPivot: THREE.Group,
    animal: AnimalId,
    armMat: THREE.Material,
    pawTipMat: THREE.Material,
    pawPadMat: THREE.Material,
    secondaryMat: THREE.Material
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

    const stitchSeamMat = plushMat(0x2d242c, 0.9);
    stitchSeamMat.userData.noSkin = true;
    const clawMat = acrylicMat(0xfffdf5, 0.12);

    const buildSingleArm = (limbGroup: THREE.Group, side: -1 | 1): void => {
      if (animal === 'duck') {
        // Sculpted curved plush paddle wing with soft primary-feather scalloped tip
        const wingGroup = new THREE.Group();
        const mainWing = new THREE.Mesh(new THREE.SphereGeometry(0.148, 16, 14), armMat);
        mainWing.scale.set(0.52, 1.44, 0.94);
        mainWing.position.set(side * 0.035, -0.13, 0.01);
        mainWing.rotation.z = side * 0.14;
        mainWing.castShadow = true;
        mainWing.receiveShadow = true;
        wingGroup.add(mainWing);

        for (let f = 0; f < 2; f++) {
          const tip = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), armMat);
          tip.scale.set(0.48, 1.26, 0.76);
          tip.position.set(side * 0.045, -0.26 - f * 0.03, -0.02 + f * 0.045);
          wingGroup.add(tip);
        }
        limbGroup.add(wingGroup);
      } else if (animal === 'penguin') {
        // Chubby tuxedo-navy paddle flipper arm with snow-white inner lining
        const flipperGroup = new THREE.Group();
        const outerFlipper = new THREE.Mesh(new THREE.SphereGeometry(0.15, 16, 14), armMat);
        outerFlipper.scale.set(0.42, 1.56, 0.86);
        outerFlipper.position.set(side * 0.042, -0.145, 0.015);
        outerFlipper.rotation.z = side * 0.16;
        outerFlipper.castShadow = true;
        outerFlipper.receiveShadow = true;
        flipperGroup.add(outerFlipper);

        const innerLining = new THREE.Mesh(new THREE.SphereGeometry(0.125, 14, 12), secondaryMat);
        innerLining.scale.set(0.32, 1.38, 0.72);
        innerLining.position.set(side * 0.024, -0.145, 0.02);
        innerLining.rotation.z = side * 0.16;
        flipperGroup.add(innerLining);

        limbGroup.add(flipperGroup);
      } else if (animal === 'pig') {
        // Plump pastel-pink piggy arm with darker strawberry-pink cloven trotter tip
        const arm = makeCapsule(0.11, 0.148, armMat);
        arm.position.set(side * 0.028, -0.112, 0);
        limbGroup.add(arm);

        const trotter = new THREE.Mesh(new THREE.SphereGeometry(0.114, 14, 12), pawTipMat);
        trotter.scale.set(0.95, 1.0, 1.06);
        trotter.position.set(side * 0.028, -0.222, 0.02);
        trotter.castShadow = true;
        limbGroup.add(trotter);

        // Cloven trotter center stitch notch
        const cleft = makeCapsule(0.008, 0.048, stitchSeamMat);
        cleft.position.set(side * 0.028, -0.242, 0.115);
        limbGroup.add(cleft);
      } else {
        // Plumper chubby plush sleeve + mitten paw + pastel palm pad + 3 toe-beans + stitched toe creases
        const arm = makeCapsule(0.11, 0.152, armMat);
        arm.position.set(side * 0.028, -0.114, 0);
        limbGroup.add(arm);

        const paw = new THREE.Mesh(new THREE.SphereGeometry(0.118, 16, 14), pawTipMat);
        paw.scale.set(1.0, 1.04, 1.1);
        paw.position.set(side * 0.028, -0.222, 0.022);
        paw.castShadow = true;
        paw.receiveShadow = true;
        limbGroup.add(paw);

        // Heart-oval pastel palm pad
        const mainPad = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), pawPadMat);
        mainPad.scale.set(0.56, 0.92, 0.9);
        mainPad.position.set(side * -0.028, -0.225, 0.068);
        limbGroup.add(mainPad);

        // 3 plump pastel toe-beans
        for (const [ty, tz] of [
          [-0.192, 0.104],
          [-0.224, 0.112],
          [-0.256, 0.102],
        ]) {
          const bean = new THREE.Mesh(new THREE.SphereGeometry(0.019, 8, 6), pawPadMat);
          bean.scale.set(0.6, 0.85, 0.85);
          bean.position.set(side * -0.02, ty, tz);
          limbGroup.add(bean);
        }

        // 2 subtle stitched toe-tuft divider seams on front of mitten paw
        for (const sxOff of [-0.028, 0.028]) {
          const stitch = makeCapsule(0.0055, 0.032, stitchSeamMat);
          stitch.position.set(side * 0.028 + sxOff, -0.245, 0.122);
          stitch.rotation.x = 0.35;
          limbGroup.add(stitch);
        }

        // Tiny soft rounded ivory claw nibs on Croc & Dino
        if (animal === 'croc' || animal === 'dino') {
          for (const cxOff of [-0.038, 0, 0.038]) {
            const claw = makeCapsule(0.012, 0.018, clawMat);
            claw.rotation.x = Math.PI * 0.35;
            claw.position.set(side * 0.028 + cxOff, -0.255, 0.132);
            limbGroup.add(claw);
          }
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

    const stitchSeamMat = plushMat(0x2d242c, 0.9);
    stitchSeamMat.userData.noSkin = true;
    const clawMat = acrylicMat(0xfffdf5, 0.12);

    for (const pivot of [leftLegPivot, rightLegPivot]) {
      const leg = makeCapsule(0.12, 0.11, legMat);
      leg.position.set(0, -0.12, 0);
      pivot.add(leg);

      if (animal === 'duck' || animal === 'penguin') {
        // Scalloped 3-toed webbed bright orange duck / penguin foot
        const webBase = new THREE.Mesh(new THREE.SphereGeometry(0.128, 14, 12), footMat);
        webBase.scale.set(1.28, 0.54, 1.48);
        webBase.position.set(0, -0.225, 0.078);
        webBase.castShadow = true;
        webBase.receiveShadow = true;
        pivot.add(webBase);

        for (const [tx, rotY] of [
          [-0.082, -0.28],
          [0, 0],
          [0.082, 0.28],
        ]) {
          const toeRidge = makeCapsule(0.037, 0.115, footMat);
          toeRidge.rotation.x = Math.PI / 2;
          toeRidge.rotation.z = rotY;
          toeRidge.scale.set(1, 1, 0.65);
          toeRidge.position.set(tx, -0.23, 0.158);
          pivot.add(toeRidge);
        }
      } else if (animal === 'pig') {
        // Plump trotter foot with darker strawberry-pink cloven hoof tip
        const trotterFoot = new THREE.Mesh(new THREE.SphereGeometry(0.13, 14, 12), footMat);
        trotterFoot.scale.set(1.02, 0.64, 1.26);
        trotterFoot.position.set(0, -0.22, 0.05);
        trotterFoot.castShadow = true;
        trotterFoot.receiveShadow = true;
        pivot.add(trotterFoot);

        const cleft = makeCapsule(0.0085, 0.052, stitchSeamMat);
        cleft.rotation.x = Math.PI * 0.35;
        cleft.position.set(0, -0.23, 0.195);
        pivot.add(cleft);

        const solePad = new THREE.Mesh(new THREE.SphereGeometry(0.052, 8, 8), pawPadMat);
        solePad.scale.set(1.0, 0.35, 1.05);
        solePad.position.set(0, -0.286, 0.04);
        pivot.add(solePad);
      } else {
        // Plumper chubby plush foot with sole pad, 3 pastel toe-beans & stitched toe tufts
        const foot = new THREE.Mesh(new THREE.SphereGeometry(0.134, 16, 14), footMat);
        foot.scale.set(1.08, 0.65, 1.34);
        foot.position.set(0, -0.22, 0.055);
        foot.castShadow = true;
        foot.receiveShadow = true;
        pivot.add(foot);

        const solePad = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), pawPadMat);
        solePad.scale.set(1.04, 0.36, 1.08);
        solePad.position.set(0, -0.288, 0.042);
        pivot.add(solePad);

        for (const [toeX, toeZ] of [
          [-0.05, 0.132],
          [0, 0.142],
          [0.05, 0.132],
        ]) {
          const toe = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 6), pawPadMat);
          toe.scale.set(1, 0.45, 1);
          toe.position.set(toeX, -0.286, toeZ);
          pivot.add(toe);
        }

        // Stitched plush toe-tuft divider creases on top-front of foot
        for (const sxOff of [-0.036, 0.036]) {
          const stitch = makeCapsule(0.006, 0.042, stitchSeamMat);
          stitch.rotation.x = Math.PI * 0.38;
          stitch.position.set(sxOff, -0.212, 0.212);
          pivot.add(stitch);
        }

        if (animal === 'croc' || animal === 'dino') {
          for (const cxOff of [-0.055, 0, 0.055]) {
            const claw = makeCapsule(0.014, 0.022, clawMat);
            claw.rotation.x = Math.PI * 0.46;
            claw.position.set(cxOff, -0.242, 0.225);
            pivot.add(claw);
          }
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
        // Snowy white facial blaze rising smoothly between the eyes
        const blazeGeo = makeHeadConformPatchGeometry(0, 0.12, 0.148, 0.365, 0, 0.007, false, 0.55);
        const blaze = new THREE.Mesh(blazeGeo, secondary);
        blaze.receiveShadow = true;
        headPivot.add(blaze);

        this.addPlushMuzzle(headPivot, secondary, acrylicMat(0x231715, 0.06), {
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

        // Perky rounded-triangle cupped Corgi ears + soft cream ear-base fluff
        earLeftPivot = new THREE.Group();
        earRightPivot = new THREE.Group();
        earLeftPivot.position.set(-0.215, 0.235, -0.01);
        earRightPivot.position.set(0.215, 0.235, -0.01);
        headPivot.add(earLeftPivot, earRightPivot);
        baseEarRotX = 0.06;
        baseEarRotZ = 0.25;

        for (const pivot of [earLeftPivot, earRightPivot]) {
          const ear = makeRoundedCuppedEar(0.156, 0.335, 0.074, 0.048, primary, peachInner);
          const baseFluff = new THREE.Mesh(new THREE.SphereGeometry(0.046, 8, 8), secondary);
          baseFluff.scale.set(1.25, 0.72, 0.62);
          baseFluff.position.set(0, 0.055, 0.04);
          ear.add(baseFluff);
          pivot.add(ear);
        }

        // Sculpted bouncy heart-shaped cream Corgi butt puff + cream-tipped nub tail!
        for (const side of [-1, 1]) {
          const heartLobe = new THREE.Mesh(new THREE.SphereGeometry(0.135, 12, 10), secondary);
          heartLobe.scale.set(0.95, 1.16, 0.48);
          heartLobe.position.set(side * 0.068, -0.165, -0.342);
          heartLobe.rotation.z = side * 0.36;
          bodyPivot.add(heartLobe);
        }

        const nubBase = new THREE.Mesh(new THREE.SphereGeometry(0.095, 12, 10), primary);
        nubBase.position.set(0, 0.03, -0.02);
        tailPivot.add(nubBase);

        const nubTip = new THREE.Mesh(new THREE.SphereGeometry(0.118, 12, 10), secondary);
        nubTip.position.set(0, 0.058, -0.068);
        nubTip.castShadow = true;
        tailPivot.add(nubTip);
        break;
      }

      case 'cat': {
        // Tricolor calico/ginger conform patches & forehead tabby markings
        const caramelMat = plushMat(0xc4642f);

        const calicoDarkGeo = makeHeadConformPatchGeometry(
          0.46,
          0.44,
          0.32,
          0.3,
          -0.25,
          0.006,
          false
        );
        headPivot.add(new THREE.Mesh(calicoDarkGeo, accent));

        const calicoGingerGeo = makeHeadConformPatchGeometry(
          -0.48,
          0.34,
          0.25,
          0.23,
          0.26,
          0.0058,
          false
        );
        headPivot.add(new THREE.Mesh(calicoGingerGeo, caramelMat));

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

        this.addPlushMuzzle(headPivot, secondary, acrylicMat(0xff7aa2, 0.07), {
          y: -0.09,
          z: 0.312,
          scale: 0.96,
          triangleNose: true,
        });

        // Curved cheek-hugging whiskers
        const whiskerMat = plushMat(0x3a2e39, 0.7);
        whiskerMat.userData.noSkin = true;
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

        // Cozy crimson velvet collar + shiny gold bell + cute bow loops
        const collarGroup = new THREE.Group();
        const crimsonCollarMat = plushMat('#d62839', 0.82);
        const collar = new THREE.Mesh(
          new THREE.TorusGeometry(0.275, 0.042, 10, 20),
          crimsonCollarMat
        );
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
          new THREE.SphereGeometry(0.064, 14, 12),
          new THREE.MeshStandardMaterial({ color: 0xffd166, roughness: 0.18, metalness: 0.85 })
        );
        bell.position.set(0, 0.195, 0.305);
        collarGroup.add(bell);
        bodyPivot.add(collarGroup);
        builtInCollar = collarGroup;

        // Soft rounded cupped kitty ears (one apricot, one dark calico) + cream ear fluff tufts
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
          const fluff = new THREE.Mesh(new THREE.SphereGeometry(0.044, 8, 8), secondary);
          fluff.scale.set(1.22, 0.72, 0.62);
          fluff.position.set(0, 0.05, 0.038);
          ear.add(fluff);
          pivot.add(ear);
        }

        // Smooth curved S-shaped plush cat tail with calico accent band & cream tip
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

        const calicoRing = new THREE.Mesh(new THREE.SphereGeometry(0.064, 10, 10), accent);
        calicoRing.scale.set(1.02, 1.15, 1.02);
        calicoRing.position.set(0, 0.29, -0.225);
        tailPivot.add(calicoRing);

        const tailTip = new THREE.Mesh(new THREE.SphereGeometry(0.069, 12, 10), secondary);
        tailTip.position.set(0, 0.38, -0.195);
        tailTip.castShadow = true;
        tailPivot.add(tailTip);
        break;
      }

      case 'duck': {
        // Sculpted smiling satin-orange duck bill with culmen ridge & top nostrils
        const billMat = new THREE.MeshPhysicalMaterial({
          color: ANIMALS.duck.accentColor,
          roughness: 0.34,
          metalness: 0.02,
          sheen: 0.55,
          sheenColor: new THREE.Color(0xffb566),
          clearcoat: 0.38,
          clearcoatRoughness: 0.26,
        });

        const upperGeo = new THREE.SphereGeometry(0.165, 22, 16);
        const uPos = upperGeo.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < uPos.count; i++) {
          const x = uPos.getX(i);
          const y = uPos.getY(i);
          const z = uPos.getZ(i);
          const smileLift = x * x * 0.85;
          const culmenRidge = y > 0 ? Math.max(0, 1 - Math.abs(x) * 8) * 0.012 : 0;
          uPos.setXYZ(i, x * 1.36, y * 0.44 + smileLift + culmenRidge, z * 1.13);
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
        nostrilMat.userData.noSkin = true;
        for (const side of [-1, 1]) {
          const nostril = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 6), nostrilMat);
          nostril.scale.set(0.8, 0.6, 1.3);
          nostril.position.set(side * 0.055, -0.014, 0.468);
          headPivot.add(nostril);
        }

        // Fluffy 3-feather curled duckling head curl (hidden cleanly under beanie)
        headTuftGroup = new THREE.Group();
        for (const [tx, rz, h] of [
          [-0.052, 0.36, 0.11],
          [0, 0, 0.138],
          [0.052, -0.36, 0.11],
        ]) {
          const feather = makeCapsule(0.038, h, primary);
          feather.position.set(tx, 0.37, 0.02);
          feather.rotation.z = rz;
          feather.rotation.x = -0.22;
          headTuftGroup.add(feather);
        }
        const curlTip = new THREE.Mesh(new THREE.SphereGeometry(0.044, 10, 8), secondary);
        curlTip.position.set(0, 0.455, 0.005);
        headTuftGroup.add(curlTip);
        headPivot.add(headTuftGroup);

        // Rounded upturned downy duckling tail feathers
        for (const [tx, ty, rz, mat] of [
          [0, 0.068, 0, primary],
          [-0.058, 0.034, 0.34, primary],
          [0.058, 0.034, -0.34, primary],
          [0, 0.095, 0, secondary],
        ] as Array<[number, number, number, THREE.Material]>) {
          const plume = makeCapsule(0.05, 0.105, mat);
          plume.rotation.x = -0.98;
          plume.rotation.z = rz;
          plume.position.set(tx, ty, -0.052);
          tailPivot.add(plume);
        }
        break;
      }

      case 'panda': {
        // Plump snow-white muzzle, deep velvet charcoal ear muffs & 3-leaf bamboo sprout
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
          const puff = new THREE.Mesh(new THREE.SphereGeometry(0.136, 16, 14), secondary);
          puff.scale.set(1.06, 1.02, 0.7);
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

        const tail = new THREE.Mesh(new THREE.SphereGeometry(0.118, 14, 12), secondary);
        tail.position.set(0, 0.025, -0.025);
        tail.castShadow = true;
        tailPivot.add(tail);
        break;
      }

      case 'bunny': {
        // Seamless continuous concentric floppy spoon ears + fluffier cream cotton pom-pom tail!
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

        // Extra-fluffy multi-puff cloud cotton pom-pom tail
        const mainCotton = new THREE.Mesh(new THREE.SphereGeometry(0.15, 16, 14), secondary);
        mainCotton.position.set(0, 0.03, -0.05);
        mainCotton.castShadow = true;
        tailPivot.add(mainCotton);
        for (const [cx, cy, cz, r] of [
          [-0.072, 0.042, -0.058, 0.084],
          [0.072, 0.042, -0.058, 0.084],
          [0, 0.095, -0.06, 0.082],
          [-0.045, -0.025, -0.062, 0.072],
          [0.045, -0.025, -0.062, 0.072],
        ]) {
          const sub = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), secondary);
          sub.position.set(cx, cy, cz);
          tailPivot.add(sub);
        }
        break;
      }

      case 'croc': {
        // Rounded pillowy olive-emerald underbite snout + twin rounded ivory front teeth + dorsal scutes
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

        const lowerJaw = new THREE.Mesh(new THREE.SphereGeometry(0.195, 20, 14), secondary);
        lowerJaw.scale.set(1.12, 0.42, 1.18);
        lowerJaw.position.set(0, -0.125, 0.35);
        lowerJaw.castShadow = true;
        headPivot.add(lowerJaw);

        const chinCap = new THREE.Mesh(new THREE.SphereGeometry(0.18, 16, 12), primary);
        chinCap.scale.set(1.08, 0.32, 1.12);
        chinCap.position.set(0, -0.142, 0.34);
        headPivot.add(chinCap);

        const darkGreenMat = plushMat(0x235935, 0.8);
        darkGreenMat.userData.noSkin = true;
        for (const side of [-1, 1]) {
          const bump = new THREE.Mesh(new THREE.SphereGeometry(0.042, 10, 8), primary);
          bump.scale.set(1, 0.72, 1);
          bump.position.set(side * 0.088, 0.025, 0.485);
          headPivot.add(bump);

          const hole = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 8), darkGreenMat);
          hole.position.set(side * 0.088, 0.035, 0.512);
          headPivot.add(hole);
        }

        const toothMat = acrylicMat(0xfffdf7, 0.1);
        for (const side of [-1, 1]) {
          const tooth = makeCapsule(0.026, 0.035, toothMat);
          tooth.position.set(side * 0.125, -0.072, 0.525);
          tooth.rotation.x = -0.15;
          tooth.rotation.z = side * -0.08;
          headPivot.add(tooth);
        }

        const smileMat = plushMat(0x1f4d2e, 0.85);
        smileMat.userData.noSkin = true;
        const grinArc = new THREE.Mesh(
          new THREE.TorusGeometry(0.205, 0.008, 6, 18, Math.PI * 0.82),
          smileMat
        );
        grinArc.rotation.x = Math.PI / 2 + 0.12;
        grinArc.rotation.z = Math.PI * 0.09;
        grinArc.position.set(0, -0.095, 0.355);
        headPivot.add(grinArc);

        // Scalloped cream/golden belly ridges conforming flush to the front pear belly
        for (const [idx, tRib] of [0.6, 0.46, 0.32].entries()) {
          const { y: ry, rz } = evalTorsoProfile(tRib);
          const rib = makeCapsule(0.015, 0.21 - idx * 0.025, accent);
          rib.rotation.z = Math.PI / 2;
          rib.scale.set(1, 1, 0.55);
          rib.position.set(0, ry, rz + 0.012);
          bodyPivot.add(rib);
        }

        // Soft rounded dorsal back scutes along spine
        for (let i = 0; i < 3; i++) {
          const gumdrop = new THREE.Mesh(
            new THREE.SphereGeometry(0.07 - i * 0.006, 12, 10),
            accent
          );
          gumdrop.scale.set(0.68, 1.15, 0.92);
          gumdrop.rotation.x = -0.65 - i * 0.18;
          gumdrop.position.set(0, 0.17 - i * 0.135, -0.32 - i * 0.038);
          gumdrop.castShadow = true;
          bodyPivot.add(gumdrop);
        }

        // Plump curved swishing plush croc tail with dorsal scutes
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
          const tCrest = new THREE.Mesh(
            new THREE.SphereGeometry(0.048 - i * 0.008, 10, 8),
            accent
          );
          tCrest.scale.set(0.65, 1.1, 0.9);
          tCrest.position.set(0, 0.085 - i * 0.035, -0.16 - i * 0.18);
          tailPivot.add(tCrest);
        }
        break;
      }

      case 'shiba': {
        // Shiba Láo: crisp toasted sesame-orange & cream urajiro cheek/muzzle mask + bold maro brows!
        for (const side of [-1, 1]) {
          const urajiroCheekGeo = makeHeadConformPatchGeometry(
            side * 0.43,
            -0.22,
            0.275,
            0.195,
            side * 0.16,
            0.0065,
            false
          );
          headPivot.add(new THREE.Mesh(urajiroCheekGeo, secondary));

          // Iconic plump cream Shiba 'maro' eyebrow spots
          const maroSpotGeo = makeHeadConformPatchGeometry(
            side * 0.255,
            0.355,
            0.072,
            0.052,
            side * -0.18,
            0.007,
            false
          );
          headPivot.add(new THREE.Mesh(maroSpotGeo, secondary));
        }

        const chinUrajiroGeo = makeHeadConformPatchGeometry(0, -0.27, 0.26, 0.15, 0, 0.0062, false);
        headPivot.add(new THREE.Mesh(chinUrajiroGeo, secondary));

        this.addPlushMuzzle(headPivot, secondary, noseAcrylic, {
          y: -0.092,
          z: 0.315,
          scale: 1.02,
        });

        // Traditional crimson Japanese rope collar with golden bell knot (hidden under scarf)
        const shibaCollar = new THREE.Group();
        const ropeBand = new THREE.Mesh(new THREE.TorusGeometry(0.282, 0.044, 10, 22), accent);
        ropeBand.rotation.x = Math.PI / 2 + 0.13;
        ropeBand.position.set(0, 0.255, 0.022);
        ropeBand.castShadow = true;
        shibaCollar.add(ropeBand);

        const goldKnot = new THREE.Mesh(
          new THREE.SphereGeometry(0.052, 12, 10),
          new THREE.MeshStandardMaterial({ color: 0xffd166, roughness: 0.2, metalness: 0.85 })
        );
        goldKnot.position.set(0, 0.21, 0.308);
        shibaCollar.add(goldKnot);

        for (const side of [-1, 1]) {
          const tassel = makeCapsule(0.018, 0.055, accent);
          tassel.position.set(side * 0.042, 0.175, 0.305);
          tassel.rotation.z = side * -0.35;
          shibaCollar.add(tassel);
        }
        bodyPivot.add(shibaCollar);
        builtInCollar = shibaCollar;

        // Forward-perked triangular plush Shiba ears with fluffy cream insides
        earLeftPivot = new THREE.Group();
        earRightPivot = new THREE.Group();
        earLeftPivot.position.set(-0.215, 0.242, 0.005);
        earRightPivot.position.set(0.215, 0.242, 0.005);
        headPivot.add(earLeftPivot, earRightPivot);
        baseEarRotX = 0.13;
        baseEarRotZ = 0.23;
        earLeftPivot.rotation.set(baseEarRotX, 0, 0.1);
        earRightPivot.rotation.set(baseEarRotX, 0, -0.1);

        for (const pivot of [earLeftPivot, earRightPivot]) {
          const ear = makeRoundedCuppedEar(0.142, 0.268, 0.074, 0.044, primary, secondary);
          pivot.add(ear);
        }

        // Tight cinnamon-bun curled plush Shiba tail resting jauntily over the lower back!
        const shibaCurlCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(0, 0.01, 0.02),
          new THREE.Vector3(0.018, 0.11, -0.14),
          new THREE.Vector3(0.032, 0.255, -0.175),
          new THREE.Vector3(0.024, 0.305, -0.055),
          new THREE.Vector3(-0.012, 0.215, -0.035),
          new THREE.Vector3(-0.015, 0.195, -0.115),
        ]);
        const shibaTailGeo = new THREE.TubeGeometry(shibaCurlCurve, 26, 0.068, 12, false);
        const stPos = shibaTailGeo.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < stPos.count; i++) {
          // Slight plush taper toward curl tip
          const ringIdx = Math.floor(i / 13) / 26;
          const s = 1 - 0.24 * ringIdx;
          stPos.setX(i, stPos.getX(i) * s);
        }
        shibaTailGeo.computeVertexNormals();
        const shibaTailMesh = new THREE.Mesh(shibaTailGeo, primary);
        shibaTailMesh.castShadow = true;
        tailPivot.add(shibaTailMesh);

        // Cream inner-curl fluff highlight & rounded tip cap
        const curlCream = new THREE.Mesh(new THREE.SphereGeometry(0.062, 10, 10), secondary);
        curlCream.position.set(0.005, 0.225, -0.105);
        tailPivot.add(curlCream);

        const curlTipCap = new THREE.Mesh(new THREE.SphereGeometry(0.052, 10, 8), secondary);
        curlTipCap.position.set(-0.015, 0.195, -0.115);
        tailPivot.add(curlTipCap);
        break;
      }

      case 'fox': {
        // Cáo Cam: sleek cream V-cheek mask & V-muzzle, dark espresso-tipped tall ears & giant white-tipped brush tail!
        for (const side of [-1, 1]) {
          const foxCheekGeo = makeHeadConformPatchGeometry(
            side * 0.45,
            -0.21,
            0.285,
            0.2,
            side * 0.24,
            0.0065,
            false
          );
          headPivot.add(new THREE.Mesh(foxCheekGeo, secondary));
        }

        // Sleek tapered fox snout bridge extending slightly further forward
        const snoutCone = new THREE.Mesh(new THREE.SphereGeometry(0.125, 16, 12), primary);
        snoutCone.scale.set(0.96, 0.72, 1.18);
        snoutCone.position.set(0, -0.062, 0.295);
        snoutCone.castShadow = true;
        headPivot.add(snoutCone);

        this.addPlushMuzzle(headPivot, secondary, acrylicMat(0x1f1b24, 0.06), {
          y: -0.09,
          z: 0.326,
          scale: 0.98,
        });

        // Tall pointed dark-espresso-tipped fox ears with creamy inner fluff
        earLeftPivot = new THREE.Group();
        earRightPivot = new THREE.Group();
        earLeftPivot.position.set(-0.22, 0.242, -0.01);
        earRightPivot.position.set(0.22, 0.242, -0.01);
        headPivot.add(earLeftPivot, earRightPivot);
        baseEarRotX = 0.05;
        baseEarRotZ = 0.27;
        earLeftPivot.rotation.set(baseEarRotX, 0, 0.14);
        earRightPivot.rotation.set(baseEarRotX, 0, -0.14);

        for (const pivot of [earLeftPivot, earRightPivot]) {
          const foxEar = makeFoxTwoToneEar(
            ANIMALS.fox.primaryColor,
            ANIMALS.fox.accentColor,
            secondary
          );
          const innerFluff = new THREE.Mesh(new THREE.SphereGeometry(0.048, 8, 8), secondary);
          innerFluff.scale.set(1.24, 0.75, 0.65);
          innerFluff.position.set(0, 0.055, 0.04);
          foxEar.add(innerFluff);
          pivot.add(foxEar);
        }

        // Oversized extra-fluffy white-tipped Fox brush tail!
        const brushTailMat = plushMat(0xffffff, 0.89, true);
        brushTailMat.userData.isMultiToneVertexFur = true;
        const brushTail = new THREE.Mesh(
          makeFoxBrushTailGeometry(ANIMALS.fox.primaryColor, ANIMALS.fox.secondaryColor),
          brushTailMat
        );
        brushTail.castShadow = true;
        brushTail.receiveShadow = true;
        tailPivot.add(brushTail);
        break;
      }

      case 'penguin': {
        // Cánh Cụt: Emperor penguin heart-shaped snow-white face mask + golden-amber curved beak!
        for (const side of [-1, 1]) {
          const cheekMaskGeo = makeHeadConformPatchGeometry(
            side * 0.33,
            -0.05,
            0.255,
            0.275,
            side * -0.14,
            0.006,
            false
          );
          headPivot.add(new THREE.Mesh(cheekMaskGeo, secondary));
        }

        const lowerFaceGeo = makeHeadConformPatchGeometry(0, -0.24, 0.28, 0.16, 0, 0.0062, false);
        headPivot.add(new THREE.Mesh(lowerFaceGeo, secondary));

        // Warm Emperor penguin golden-apricot throat glow patch
        const throatGoldMat = plushMat('#ffc45c');
        const throatGeo = makeHeadConformPatchGeometry(0, -0.34, 0.22, 0.085, 0, 0.0068, false);
        headPivot.add(new THREE.Mesh(throatGeo, throatGoldMat));

        // Soft curved golden-amber satin penguin beak
        const beakMat = new THREE.MeshPhysicalMaterial({
          color: ANIMALS.penguin.accentColor,
          roughness: 0.3,
          metalness: 0.02,
          sheen: 0.5,
          sheenColor: new THREE.Color(0xffe0a3),
          clearcoat: 0.45,
          clearcoatRoughness: 0.22,
        });

        const upperBeakGeo = new THREE.SphereGeometry(0.122, 20, 14);
        const ubPos = upperBeakGeo.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < ubPos.count; i++) {
          const x = ubPos.getX(i);
          const y = ubPos.getY(i);
          const z = ubPos.getZ(i);
          const forwardTaper = z > 0 ? 1 - 0.32 * (z / 0.122) : 1;
          const smileCurve = x * x * 1.1;
          const tipDip = z > 0.04 ? -(z - 0.04) * 0.22 : 0;
          ubPos.setXYZ(
            i,
            x * 1.06 * forwardTaper,
            y * 0.46 + smileCurve + tipDip,
            z * 1.16
          );
        }
        upperBeakGeo.computeVertexNormals();
        const upperBeak = new THREE.Mesh(upperBeakGeo, beakMat);
        upperBeak.position.set(0, -0.078, 0.338);
        upperBeak.castShadow = true;
        headPivot.add(upperBeak);

        const lowerBeak = new THREE.Mesh(new THREE.SphereGeometry(0.095, 14, 10), beakMat);
        lowerBeak.scale.set(0.95, 0.32, 0.92);
        lowerBeak.position.set(0, -0.114, 0.32);
        headPivot.add(lowerBeak);

        // Cute tiny baby-penguin navy crown feathers (hidden under beanie)
        headTuftGroup = new THREE.Group();
        for (const [tx, rz, h] of [
          [-0.032, 0.28, 0.085],
          [0.024, -0.22, 0.105],
        ]) {
          const plume = makeCapsule(0.028, h, primary);
          plume.position.set(tx, 0.365, 0.01);
          plume.rotation.z = rz;
          plume.rotation.x = -0.2;
          headTuftGroup.add(plume);
        }
        headPivot.add(headTuftGroup);

        // Jaunty upturned tuxedo-navy tail wedge
        const tailWedge = new THREE.Mesh(new THREE.SphereGeometry(0.115, 14, 12), primary);
        tailWedge.scale.set(0.95, 0.62, 1.35);
        tailWedge.rotation.x = 0.32;
        tailWedge.position.set(0, 0.02, -0.06);
        tailWedge.castShadow = true;
        tailPivot.add(tailWedge);
        break;
      }

      case 'pig': {
        // Heo Hồng: prominent soft oval pig snout with twin darker pink nostrils, folded-forward ears & corkscrew tail!
        const snoutMat = plushMat('#ff85ad', 0.82);
        const nostrilMat = plushMat('#a82452', 0.78);
        nostrilMat.userData.noSkin = true;

        const snoutGroup = new THREE.Group();
        snoutGroup.position.set(0, -0.078, 0.338);
        snoutGroup.rotation.x = 0.08;

        const snoutDisc = new THREE.Mesh(
          new THREE.CylinderGeometry(0.118, 0.132, 0.086, 24),
          snoutMat
        );
        snoutDisc.rotation.x = Math.PI / 2;
        snoutDisc.scale.set(1.18, 1.0, 0.84);
        snoutDisc.castShadow = true;
        snoutGroup.add(snoutDisc);

        // Pillowy rounded bevel rim around the flat front of the piggy snout
        const snoutRim = new THREE.Mesh(
          new THREE.TorusGeometry(0.105, 0.022, 12, 24),
          snoutMat
        );
        snoutRim.scale.set(1.18, 0.84, 1.0);
        snoutRim.position.z = 0.034;
        snoutGroup.add(snoutRim);

        // Twin cute oval dark-berry piggy nostrils
        for (const side of [-1, 1]) {
          const nostril = new THREE.Mesh(new THREE.SphereGeometry(0.024, 10, 8), nostrilMat);
          nostril.scale.set(0.76, 1.15, 0.52);
          nostril.position.set(side * 0.048, 0.002, 0.048);
          snoutGroup.add(nostril);
        }
        headPivot.add(snoutGroup);

        // Sweet stitched piggy smile tucked beneath the snout
        const pigSmileMat = plushMat(0x6e2340, 0.85);
        pigSmileMat.userData.noSkin = true;
        const pigSmile = new THREE.Mesh(
          new THREE.TorusGeometry(0.056, 0.0075, 6, 16, Math.PI * 0.86),
          pigSmileMat
        );
        pigSmile.rotation.z = Math.PI * 1.07;
        pigSmile.rotation.x = 0.22;
        pigSmile.position.set(0, -0.145, 0.342);
        headPivot.add(pigSmile);

        // Floppy folded-forward triangle piggy ears!
        earLeftPivot = new THREE.Group();
        earRightPivot = new THREE.Group();
        earLeftPivot.position.set(-0.23, 0.228, 0.03);
        earRightPivot.position.set(0.23, 0.228, 0.03);
        headPivot.add(earLeftPivot, earRightPivot);
        baseEarRotX = 0.54;
        baseEarRotZ = 0.34;
        earLeftPivot.rotation.set(baseEarRotX, 0, baseEarRotZ);
        earRightPivot.rotation.set(baseEarRotX, 0, -baseEarRotZ);

        for (const pivot of [earLeftPivot, earRightPivot]) {
          const pigEar = makeRoundedCuppedEar(0.142, 0.225, 0.055, 0.036, primary, accent);
          pivot.add(pigEar);
        }

        // Coiled curly 3D corkscrew pig tail!
        const corkscrewPts: THREE.Vector3[] = [];
        const steps = 22;
        for (let i = 0; i <= steps; i++) {
          const u = i / steps;
          const angle = u * Math.PI * 2 * 1.65;
          const rad = 0.048 * Math.sin(Math.min(1, u * 1.35) * Math.PI * 0.82) + 0.012;
          corkscrewPts.push(
            new THREE.Vector3(
              Math.cos(angle) * rad,
              0.02 + u * 0.115 + Math.sin(angle) * rad,
              0.02 - u * 0.22
            )
          );
        }
        const corkscrewCurve = new THREE.CatmullRomCurve3(corkscrewPts);
        const pigTail = new THREE.Mesh(
          new THREE.TubeGeometry(corkscrewCurve, 30, 0.028, 10, false),
          primary
        );
        pigTail.castShadow = true;
        tailPivot.add(pigTail);

        const lastPt = corkscrewPts[corkscrewPts.length - 1];
        const pigTailTip = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 8), accent);
        pigTailTip.position.copy(lastPt);
        tailPivot.add(pigTailTip);
        break;
      }

      case 'otter': {
        // Rái Cá: cream heart-shaped muzzle + tiny dark nose + crisp whiskers + seashell charm collar + swimming tail!
        const otterBibGeo = makeHeadConformPatchGeometry(0, -0.18, 0.38, 0.22, 0, 0.006, false);
        headPivot.add(new THREE.Mesh(otterBibGeo, secondary));

        this.addPlushMuzzle(headPivot, secondary, acrylicMat(0x281a14, 0.06), {
          y: -0.09,
          z: 0.318,
          scale: 1.06,
          triangleNose: true,
        });

        // 6 crisp ivory-cream river-otter whiskers fanning backward along the cheeks
        const otterWhiskerMat = plushMat('#fffdf7', 0.68);
        otterWhiskerMat.userData.noSkin = true;
        for (const side of [-1, 1]) {
          for (const [wy, pitch, len] of [
            [-0.068, 0.11, 0.135],
            [-0.096, -0.02, 0.145],
            [-0.124, -0.14, 0.125],
          ]) {
            const w = makeCapsule(0.006, len, otterWhiskerMat);
            w.rotation.z = Math.PI / 2 + side * pitch;
            w.rotation.y = side * -0.5;
            w.position.set(side * 0.275, wy, 0.252);
            headPivot.add(w);
          }
        }

        // Pale sky-blue ribbon collar with sculpted scalloped seashell charm (hidden under scarf)
        const shellCollarGroup = new THREE.Group();
        const blueStrap = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.04, 10, 22), accent);
        blueStrap.rotation.x = Math.PI / 2 + 0.13;
        blueStrap.position.set(0, 0.255, 0.022);
        shellCollarGroup.add(blueStrap);

        const shellGroup = new THREE.Group();
        const { y: shellY, rz: shellRz } = evalTorsoProfile(0.73);
        shellGroup.position.set(0, shellY, shellRz + 0.024);
        shellGroup.rotation.x = -0.16;
        const shellMat = new THREE.MeshPhysicalMaterial({
          color: 0xa9e4ff,
          roughness: 0.32,
          metalness: 0.08,
          clearcoat: 0.55,
        });
        const pearlMat = acrylicMat(0xfff9f0, 0.08);
        for (let r = -2; r <= 2; r++) {
          const rib = makeCapsule(0.015, 0.052 - Math.abs(r) * 0.006, shellMat);
          rib.scale.set(1, 1, 0.55);
          rib.rotation.z = r * 0.26;
          rib.position.set(r * 0.019, -0.012, 0);
          shellGroup.add(rib);
        }
        const shellHinge = new THREE.Mesh(new THREE.SphereGeometry(0.024, 10, 8), pearlMat);
        shellHinge.position.set(0, 0.026, 0.006);
        shellGroup.add(shellHinge);
        shellCollarGroup.add(shellGroup);

        bodyPivot.add(shellCollarGroup);
        builtInCollar = shellCollarGroup;

        // Tiny rounded clam-cupped otter ears tucked neatly on the side-crown!
        earLeftPivot = new THREE.Group();
        earRightPivot = new THREE.Group();
        earLeftPivot.position.set(-0.335, 0.135, -0.015);
        earRightPivot.position.set(0.335, 0.135, -0.015);
        headPivot.add(earLeftPivot, earRightPivot);
        baseEarRotX = 0.04;
        baseEarRotZ = 0.42;
        earLeftPivot.rotation.set(baseEarRotX, 0, baseEarRotZ);
        earRightPivot.rotation.set(baseEarRotX, 0, -baseEarRotZ);

        for (const pivot of [earLeftPivot, earRightPivot]) {
          const outerClam = new THREE.Mesh(new THREE.SphereGeometry(0.074, 14, 12), primary);
          outerClam.scale.set(0.92, 1.0, 0.58);
          outerClam.position.set(0, 0.032, 0);
          outerClam.castShadow = true;
          pivot.add(outerClam);

          const innerClam = new THREE.Mesh(new THREE.SphereGeometry(0.046, 10, 8), secondary);
          innerClam.scale.set(0.88, 0.92, 0.45);
          innerClam.position.set(0, 0.032, 0.024);
          pivot.add(innerClam);
        }

        // Tapered sleek flattened-oval swimming otter rudder tail
        const otterTailCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(0, 0.02, 0.04),
          new THREE.Vector3(0, -0.03, -0.17),
          new THREE.Vector3(0, -0.04, -0.36),
          new THREE.Vector3(0, 0.01, -0.52),
        ]);
        const otterTailGeo = new THREE.TubeGeometry(otterTailCurve, 16, 0.132, 12, false);
        const otPos = otterTailGeo.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < otPos.count; i++) {
          const z = otPos.getZ(i);
          const u = THREE.MathUtils.clamp((0.04 - z) / 0.56, 0, 1);
          const taper = 1 - 0.74 * Math.pow(u, 1.12);
          otPos.setX(i, otPos.getX(i) * taper * 1.18);
          otPos.setY(i, otPos.getY(i) * taper * 0.82);
        }
        otterTailGeo.computeVertexNormals();
        const otterTail = new THREE.Mesh(otterTailGeo, primary);
        otterTail.castShadow = true;
        tailPivot.add(otterTail);

        const otterTailTip = new THREE.Mesh(new THREE.SphereGeometry(0.038, 10, 8), primary);
        otterTailTip.scale.set(1.15, 0.82, 1);
        otterTailTip.position.set(0, 0.01, -0.52);
        tailPivot.add(otterTailTip);
        break;
      }

      case 'dino': {
        // Khủng Long: mint-emerald baby T-Rex plush, rounded boxy dino snout, teeth nibs,
        // ribbed cream tummy plates & 5 coral-orange soft plush dorsal spikes (beanie-safe!)
        const dinoSnoutGeo = new THREE.SphereGeometry(0.205, 24, 18);
        const dsPos = dinoSnoutGeo.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < dsPos.count; i++) {
          const x = dsPos.getX(i);
          const y = dsPos.getY(i);
          const z = dsPos.getZ(i);
          // Soft superellipsoid chubby-boxy baby T-Rex snout with zero sharp corners
          const nx = x / 0.205;
          const ny = y / 0.205;
          const nz = z / 0.205;
          const sx = Math.sign(nx) * Math.pow(Math.abs(nx), 0.84) * 0.215;
          const sy = Math.sign(ny) * Math.pow(Math.abs(ny), 0.88) * 0.125;
          const sz = Math.sign(nz) * Math.pow(Math.abs(nz), 0.86) * 0.228;
          dsPos.setXYZ(i, sx, sy, sz);
        }
        dinoSnoutGeo.computeVertexNormals();
        const dinoSnout = new THREE.Mesh(dinoSnoutGeo, primary);
        dinoSnout.position.set(0, -0.048, 0.338);
        dinoSnout.castShadow = true;
        dinoSnout.receiveShadow = true;
        headPivot.add(dinoSnout);

        // Cozy lower jaw + friendly stitched dino grin
        const dinoJaw = new THREE.Mesh(new THREE.SphereGeometry(0.178, 18, 12), primary);
        dinoJaw.scale.set(1.04, 0.38, 1.08);
        dinoJaw.position.set(0, -0.126, 0.328);
        dinoJaw.castShadow = true;
        headPivot.add(dinoJaw);

        const jawCream = new THREE.Mesh(new THREE.SphereGeometry(0.162, 16, 10), secondary);
        jawCream.scale.set(0.98, 0.28, 1.02);
        jawCream.position.set(0, -0.145, 0.322);
        headPivot.add(jawCream);

        // Tiny rounded baby T-Rex nostrils on snout bridge
        const dinoDarkMat = plushMat(0x1e6b47, 0.82);
        dinoDarkMat.userData.noSkin = true;
        for (const side of [-1, 1]) {
          const nBump = new THREE.Mesh(new THREE.SphereGeometry(0.036, 10, 8), primary);
          nBump.scale.set(1, 0.75, 1);
          nBump.position.set(side * 0.082, 0.038, 0.478);
          headPivot.add(nBump);

          const nDot = new THREE.Mesh(new THREE.SphereGeometry(0.015, 8, 8), dinoDarkMat);
          nDot.position.set(side * 0.082, 0.046, 0.504);
          headPivot.add(nDot);
        }

        // Friendly under-smile stitched crease + 4 adorable rounded ivory baby-tooth nibs
        const dinoSmile = new THREE.Mesh(
          new THREE.TorusGeometry(0.192, 0.008, 6, 18, Math.PI * 0.8),
          dinoDarkMat
        );
        dinoSmile.rotation.x = Math.PI / 2 + 0.1;
        dinoSmile.rotation.z = Math.PI * 0.1;
        dinoSmile.position.set(0, -0.092, 0.345);
        headPivot.add(dinoSmile);

        const dinoToothMat = acrylicMat(0xfffdf7, 0.1);
        for (const [tx, tz, rotZ] of [
          [-0.118, 0.482, -0.1],
          [-0.052, 0.522, -0.04],
          [0.052, 0.522, 0.04],
          [0.118, 0.482, 0.1],
        ]) {
          const nib = makeCapsule(0.021, 0.022, dinoToothMat);
          nib.position.set(tx, -0.095, tz);
          nib.rotation.x = 0.12;
          nib.rotation.z = rotZ;
          headPivot.add(nib);
        }

        // Ribbed cream tummy plates conforming flush across the front pear belly
        const ribPlateMat = plushMat('#ffd972', 0.86);
        for (const [idx, tRib] of [0.63, 0.51, 0.39, 0.27].entries()) {
          const { y: ry, rz } = evalTorsoProfile(tRib);
          const rib = makeCapsule(0.014, 0.22 - Math.abs(idx - 1.2) * 0.028, ribPlateMat);
          rib.rotation.z = Math.PI / 2;
          rib.scale.set(1, 1, 0.54);
          rib.position.set(0, ry, rz + 0.012);
          bodyPivot.add(rib);
        }

        // 5 coral-orange soft plush dorsal spikes curving from lower back-of-head
        // (keeping crown-top 100% clear so Beanie & Crown sit cleanly!) down spine & chunky tail!
        const headSpike = makePlushDinoSpike(0.072, 0.13, accent);
        headSpike.position.set(0, 0.045, -0.34);
        headSpike.rotation.x = -1.25;
        headPivot.add(headSpike);

        const spineSpike1 = makePlushDinoSpike(0.078, 0.145, accent);
        spineSpike1.position.set(0, 0.16, -0.325);
        spineSpike1.rotation.x = -1.32;
        bodyPivot.add(spineSpike1);

        const spineSpike2 = makePlushDinoSpike(0.074, 0.135, accent);
        spineSpike2.position.set(0, -0.01, -0.355);
        spineSpike2.rotation.x = -1.42;
        bodyPivot.add(spineSpike2);

        // Chunky upward-swept baby T-Rex tail + Spikes #4 and #5
        const dinoTailCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(0, 0.02, 0.04),
          new THREE.Vector3(0, -0.01, -0.18),
          new THREE.Vector3(0, 0.03, -0.36),
          new THREE.Vector3(0, 0.105, -0.5),
        ]);
        const dinoTailGeo = new THREE.TubeGeometry(dinoTailCurve, 16, 0.156, 12, false);
        const dtPos = dinoTailGeo.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < dtPos.count; i++) {
          const z = dtPos.getZ(i);
          const u = THREE.MathUtils.clamp((0.04 - z) / 0.54, 0, 1);
          const taper = 1 - 0.7 * Math.pow(u, 1.15);
          dtPos.setX(i, dtPos.getX(i) * taper);
          dtPos.setY(i, dtPos.getY(i) * taper);
        }
        dinoTailGeo.computeVertexNormals();
        const dinoTailMesh = new THREE.Mesh(dinoTailGeo, primary);
        dinoTailMesh.castShadow = true;
        tailPivot.add(dinoTailMesh);

        const dinoTailTip = new THREE.Mesh(new THREE.SphereGeometry(0.048, 10, 8), primary);
        dinoTailTip.position.set(0, 0.105, -0.5);
        tailPivot.add(dinoTailTip);

        const tailSpike1 = makePlushDinoSpike(0.064, 0.118, accent);
        tailSpike1.position.set(0, 0.095, -0.155);
        tailSpike1.rotation.x = -0.35;
        tailPivot.add(tailSpike1);

        const tailSpike2 = makePlushDinoSpike(0.052, 0.096, accent);
        tailSpike2.position.set(0, 0.105, -0.335);
        tailSpike2.rotation.x = -0.18;
        tailPivot.add(tailSpike2);
        break;
      }

      case 'golden': {
        // Chó Vàng Golden: warm honey-gold retriever plush, cream muzzle & cheek fluff,
        // articulated floppy folded drop-ears, sky-blue collar with gold charm & feathered plume tail!
        for (const side of [-1, 1]) {
          const goldenCheekGeo = makeHeadConformPatchGeometry(
            side * 0.41,
            -0.23,
            0.25,
            0.18,
            side * 0.14,
            0.0062,
            false
          );
          headPivot.add(new THREE.Mesh(goldenCheekGeo, secondary));
        }

        const goldenChinGeo = makeHeadConformPatchGeometry(0, -0.27, 0.26, 0.15, 0, 0.006, false);
        headPivot.add(new THREE.Mesh(goldenChinGeo, secondary));

        this.addPlushMuzzle(headPivot, secondary, noseAcrylic, {
          y: -0.088,
          z: 0.324,
          scale: 1.08,
        });

        // Friendly rosy retriever tongue peek below smile
        const tongueMat = plushMat('#ff758f', 0.72);
        tongueMat.userData.noSkin = true;
        const tongue = new THREE.Mesh(new THREE.SphereGeometry(0.036, 10, 8), tongueMat);
        tongue.scale.set(1.05, 0.55, 0.95);
        tongue.position.set(0, -0.148, 0.382);
        tongue.rotation.x = 0.25;
        headPivot.add(tongue);

        // Sky-blue collar with brushed-gold medallion dog tag (hidden under scarf)
        const goldenCollar = new THREE.Group();
        const collarBand = new THREE.Mesh(new THREE.TorusGeometry(0.284, 0.042, 10, 24), accent);
        collarBand.rotation.x = Math.PI / 2 + 0.13;
        collarBand.position.set(0, 0.254, 0.022);
        collarBand.castShadow = true;
        goldenCollar.add(collarBand);

        const goldCharmMat = makePbrMaterial('brushedGoldMetal', {
          color: 0xffd54f,
          roughness: 0.2,
          metalness: 0.88,
        });
        const tagDisc = new THREE.Mesh(
          new THREE.CylinderGeometry(0.044, 0.044, 0.018, 16),
          goldCharmMat
        );
        tagDisc.rotation.x = Math.PI / 2 + 0.15;
        tagDisc.position.set(0, 0.195, 0.312);
        goldenCollar.add(tagDisc);

        bodyPivot.add(goldenCollar);
        builtInCollar = goldenCollar;

        // Articulated floppy folded Golden Retriever drop-ears with bouncy earTips!
        earLeftPivot = new THREE.Group();
        earRightPivot = new THREE.Group();
        earLeftPivot.position.set(-0.315, 0.175, 0.015);
        earRightPivot.position.set(0.315, 0.175, 0.015);
        headPivot.add(earLeftPivot, earRightPivot);
        baseEarRotX = 0.06;
        baseEarRotZ = 0.18;
        earLeftPivot.rotation.set(baseEarRotX, 0, baseEarRotZ);
        earRightPivot.rotation.set(baseEarRotX, 0, -baseEarRotZ);

        const darkGoldEarMat = plushMat('#cf963c', 0.86);
        for (const [idx, pivot] of [earLeftPivot, earRightPivot].entries()) {
          const side = idx === 0 ? -1 : 1;
          const foldTop = new THREE.Mesh(new THREE.SphereGeometry(0.088, 12, 10), darkGoldEarMat);
          foldTop.scale.set(0.75, 0.82, 1.12);
          foldTop.position.set(side * 0.025, 0.01, 0);
          foldTop.castShadow = true;
          pivot.add(foldTop);

          const earTip = new THREE.Group();
          const tipBaseRotX = 0.08;
          const tipBaseRotZ = side * -0.14;
          earTip.position.set(side * 0.042, -0.025, 0.012);
          earTip.rotation.set(tipBaseRotX, 0, tipBaseRotZ);
          earTip.userData = { baseRotX: tipBaseRotX, baseRotZ: tipBaseRotZ };

          const dropLobe = makeCapsule(0.078, 0.145, darkGoldEarMat);
          dropLobe.scale.set(0.54, 1.0, 1.16);
          dropLobe.position.set(side * 0.018, -0.115, 0.01);
          dropLobe.castShadow = true;
          earTip.add(dropLobe);

          pivot.add(earTip);
          pivot.userData.earTip = earTip;
        }

        // Feathered Golden Retriever plume tail with creamy fringe tufts
        const goldenTailCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(0, 0.01, 0.03),
          new THREE.Vector3(0, 0.04, -0.18),
          new THREE.Vector3(0, 0.13, -0.36),
          new THREE.Vector3(0, 0.23, -0.46),
        ]);
        const goldenTailGeo = new THREE.TubeGeometry(goldenTailCurve, 18, 0.082, 12, false);
        const gtPos = goldenTailGeo.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < gtPos.count; i++) {
          const ringU = Math.floor(i / 13) / 18;
          const taper = 1 - 0.45 * Math.pow(ringU, 1.3);
          gtPos.setX(i, gtPos.getX(i) * taper);
        }
        goldenTailGeo.computeVertexNormals();
        const goldenTailMesh = new THREE.Mesh(goldenTailGeo, primary);
        goldenTailMesh.castShadow = true;
        tailPivot.add(goldenTailMesh);

        for (const [fy, fz, fLen] of [
          [-0.01, -0.17, 0.09],
          [0.05, -0.29, 0.105],
          [0.14, -0.39, 0.085],
        ]) {
          const featherTuft = makeCapsule(0.036, fLen, secondary);
          featherTuft.scale.set(0.55, 1, 1.05);
          featherTuft.position.set(0, fy, fz);
          featherTuft.rotation.x = 0.55;
          tailPivot.add(featherTuft);
        }
        break;
      }

      case 'husky': {
        // Chó Husky Ngáo: slate-grey coat + iconic snow-white Siberian facial mask & forehead clover blaze,
        // erect snow-lined Husky ears, sky-blue arctic collar & brushy white-tipped sickle tail!
        for (const side of [-1, 1]) {
          const huskyMaskCheekGeo = makeHeadConformPatchGeometry(
            side * 0.42,
            -0.16,
            0.29,
            0.24,
            side * 0.12,
            0.0064,
            false
          );
          headPivot.add(new THREE.Mesh(huskyMaskCheekGeo, secondary));

          const huskyBrowMaskGeo = makeHeadConformPatchGeometry(
            side * 0.25,
            0.26,
            0.145,
            0.115,
            side * -0.16,
            0.0068,
            false
          );
          headPivot.add(new THREE.Mesh(huskyBrowMaskGeo, secondary));
        }

        // Central snow-white Siberian forehead blaze stripe
        const blazeGeo = makeHeadConformPatchGeometry(0, 0.14, 0.095, 0.24, 0, 0.007, false);
        headPivot.add(new THREE.Mesh(blazeGeo, secondary));

        const huskyChinGeo = makeHeadConformPatchGeometry(0, -0.27, 0.28, 0.16, 0, 0.0062, false);
        headPivot.add(new THREE.Mesh(huskyChinGeo, secondary));

        this.addPlushMuzzle(headPivot, secondary, acrylicMat(0x161922, 0.05), {
          y: -0.09,
          z: 0.322,
          scale: 1.04,
        });

        // Arctic sky-blue expedition collar with silver crystal tag (hidden under scarf)
        const huskyCollar = new THREE.Group();
        const arcticBand = new THREE.Mesh(new THREE.TorusGeometry(0.284, 0.042, 10, 24), accent);
        arcticBand.rotation.x = Math.PI / 2 + 0.13;
        arcticBand.position.set(0, 0.254, 0.022);
        arcticBand.castShadow = true;
        huskyCollar.add(arcticBand);

        const crystalTagMat = makePbrMaterial('brushedGoldMetal', {
          color: 0xe6f2ff,
          roughness: 0.16,
          metalness: 0.9,
        });
        const crystalTag = new THREE.Mesh(new THREE.OctahedronGeometry(0.042, 0), crystalTagMat);
        crystalTag.scale.set(1, 1.15, 0.52);
        crystalTag.position.set(0, 0.194, 0.314);
        huskyCollar.add(crystalTag);

        bodyPivot.add(huskyCollar);
        builtInCollar = huskyCollar;

        // Erect triangular Siberian Husky ears with snow-white inner fluff
        earLeftPivot = new THREE.Group();
        earRightPivot = new THREE.Group();
        earLeftPivot.position.set(-0.205, 0.248, -0.005);
        earRightPivot.position.set(0.205, 0.248, -0.005);
        headPivot.add(earLeftPivot, earRightPivot);
        baseEarRotX = 0.09;
        baseEarRotZ = 0.19;
        earLeftPivot.rotation.set(baseEarRotX, 0, 0.08);
        earRightPivot.rotation.set(baseEarRotX, 0, -0.08);

        for (const pivot of [earLeftPivot, earRightPivot]) {
          const huskyEar = makeRoundedCuppedEar(0.145, 0.285, 0.074, 0.044, primary, secondary);
          pivot.add(huskyEar);
        }

        // Thick brushy sickle-curled Siberian Husky tail with snow-white tip
        const huskyTailCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(0, 0.01, 0.03),
          new THREE.Vector3(0, 0.09, -0.17),
          new THREE.Vector3(0, 0.24, -0.26),
          new THREE.Vector3(0, 0.36, -0.18),
        ]);
        const huskyTailGeo = new THREE.TubeGeometry(huskyTailCurve, 20, 0.092, 12, false);
        const htPos = huskyTailGeo.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < htPos.count; i++) {
          const ringU = Math.floor(i / 13) / 20;
          const swell = 1 + Math.sin(ringU * Math.PI) * 0.22 - ringU * 0.28;
          htPos.setX(i, htPos.getX(i) * swell);
        }
        huskyTailGeo.computeVertexNormals();
        const huskyTailMesh = new THREE.Mesh(huskyTailGeo, primary);
        huskyTailMesh.castShadow = true;
        tailPivot.add(huskyTailMesh);

        const huskyTailTip = new THREE.Mesh(new THREE.SphereGeometry(0.076, 12, 10), secondary);
        huskyTailTip.scale.set(0.95, 1.18, 0.95);
        huskyTailTip.position.set(0, 0.37, -0.17);
        tailPivot.add(huskyTailTip);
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
    wingLeftPivot: THREE.Group;
    wingRightPivot: THREE.Group;
    santaPomPivot: THREE.Group;
    antlerBellPivots: THREE.Group[];
  } {
    const leatherMat = makePbrMaterial('stitchedLeather', {
      color: 0x6b3e23,
      repeatX: 4,
      repeatY: 1.5,
      roughness: 0.58,
      normalStrength: 0.9,
    });
    const brassMat = makePbrMaterial('ceramicGlazeBrass', {
      color: 0xf4b942,
      repeatX: 2,
      repeatY: 1,
      roughness: 0.24,
      metalness: 0.84,
      clearcoat: 0.45,
    });
    const royalGoldMat = makePbrMaterial('brushedGoldMetal', {
      color: 0xffd54f,
      repeatX: 3,
      repeatY: 1.5,
      roughness: 0.2,
      metalness: 0.88,
      clearcoat: 0.52,
      clearcoatRoughness: 0.16,
      emissive: new THREE.Color(0x6e4700),
      emissiveIntensity: 0.16,
    });
    const chromeMetalMat = makePbrMaterial('brushedGoldMetal', {
      color: 0xe6edf7,
      repeatX: 2,
      repeatY: 1,
      roughness: 0.16,
      metalness: 0.92,
      clearcoat: 0.65,
    });
    const tortoiseFrameMat = makePbrMaterial('ceramicGlazeBrass', {
      color: 0x472815,
      repeatX: 2,
      repeatY: 2,
      roughness: 0.18,
      metalness: 0.08,
      clearcoat: 0.94,
      clearcoatRoughness: 0.08,
    });
    const cyanGlassMat = new THREE.MeshPhysicalMaterial({
      color: 0x5ce1f5,
      roughness: 0.04,
      metalness: 0.1,
      ior: 1.52,
      reflectivity: 0.95,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
      transparent: true,
      opacity: 0.86,
    });
    const darkShadesMat = acrylicMat(0x10131c, 0.03);
    const glintBarMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.68,
    });
    const rubyGemMat = new THREE.MeshPhysicalMaterial({
      color: 0xff2452,
      roughness: 0.05,
      metalness: 0.08,
      ior: 1.62,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
      emissive: new THREE.Color(0x8a0e2a),
      emissiveIntensity: 0.3,
    });
    const sapphireGemMat = new THREE.MeshPhysicalMaterial({
      color: 0x2e86ff,
      roughness: 0.05,
      metalness: 0.08,
      ior: 1.62,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
      emissive: new THREE.Color(0x0d3b8c),
      emissiveIntensity: 0.28,
    });
    const emeraldGemMat = new THREE.MeshPhysicalMaterial({
      color: 0x10b981,
      roughness: 0.05,
      metalness: 0.08,
      ior: 1.62,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
      emissive: new THREE.Color(0x065f46),
      emissiveIntensity: 0.28,
    });

    // 1. Saddle-Stitched Leather & Brushed-Brass Aviator Goggles
    const goggles = new THREE.Group();
    const strap = new THREE.Mesh(new THREE.TorusGeometry(0.365, 0.034, 12, 36), leatherMat);
    strap.rotation.x = Math.PI / 2 - 0.35;
    strap.position.set(0, 0.15, 0.0);
    strap.castShadow = true;
    goggles.add(strap);

    // Side brass adjustment buckle & stitched strap keeper
    for (const side of [-1, 1]) {
      const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.068, 0.052), brassMat);
      buckle.position.set(side * 0.366, 0.15, 0.01);
      buckle.rotation.x = -0.35;
      goggles.add(buckle);
    }

    const goggleBridge = new THREE.Mesh(new THREE.BoxGeometry(0.088, 0.03, 0.034), brassMat);
    goggleBridge.position.set(0, 0.21, 0.342);
    goggleBridge.rotation.x = -0.35;
    goggles.add(goggleBridge);

    for (const side of [-1, 1]) {
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.095, 0.048, 20), leatherMat);
      cup.rotation.x = Math.PI / 2 - 0.35;
      cup.rotation.z = side * -0.2;
      cup.position.set(side * 0.125, 0.205, 0.322);
      cup.castShadow = true;
      goggles.add(cup);

      // Machined stepped brushed-brass outer bezel + inner retaining ring + 4 micro rivets
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.018, 12, 24), brassMat);
      rim.position.set(side * 0.125, 0.212, 0.34);
      rim.rotation.x = -0.35;
      rim.rotation.y = side * 0.2;
      rim.castShadow = true;
      goggles.add(rim);

      const innerRing = new THREE.Mesh(new THREE.TorusGeometry(0.074, 0.008, 8, 20), chromeMetalMat);
      innerRing.position.set(side * 0.125, 0.214, 0.348);
      innerRing.rotation.x = -0.35;
      innerRing.rotation.y = side * 0.2;
      goggles.add(innerRing);

      const lens = new THREE.Mesh(
        new THREE.SphereGeometry(0.078, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.42),
        cyanGlassMat
      );
      lens.rotation.x = Math.PI / 2 - 0.35;
      lens.rotation.z = side * -0.2;
      lens.position.set(side * 0.125, 0.206, 0.314);
      goggles.add(lens);

      const glint = new THREE.Mesh(new THREE.PlaneGeometry(0.056, 0.015), glintBarMat);
      glint.position.set(side * 0.125 + 0.015, 0.226, 0.365);
      glint.rotation.set(-0.35, side * 0.2, 0.55);
      goggles.add(glint);
    }
    goggles.visible = false;
    headPivot.add(goggles);

    // 2. Sleek Tortoiseshell & Polished Chrome Clubmaster Shades
    const sunglasses = new THREE.Group();
    const isReptile = animal === 'croc' || animal === 'dino';
    const sgY = isReptile ? 0.086 : animal === 'pig' ? 0.056 : animal === 'fox' ? 0.05 : 0.044;
    const sgZ = isReptile ? 0.378 : animal === 'pig' || animal === 'fox' ? 0.396 : 0.388;
    const sgHalfW = isReptile ? 0.16 : 0.142;

    const sgBridge = makeCapsule(0.013, 0.072, chromeMetalMat);
    sgBridge.rotation.z = Math.PI / 2;
    sgBridge.position.set(0, sgY + 0.022, sgZ + 0.004);
    sunglasses.add(sgBridge);

    const browBar = makeCapsule(0.013, sgHalfW * 2 + 0.13, chromeMetalMat);
    browBar.rotation.z = Math.PI / 2;
    browBar.position.set(0, sgY + 0.049, sgZ);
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
      depth: 0.023,
      bevelEnabled: false,
    });

    for (const side of [-1, 1]) {
      const rimMesh = new THREE.Mesh(rimGeo, tortoiseFrameMat);
      rimMesh.position.set(side * sgHalfW, sgY, sgZ - 0.008);
      rimMesh.rotation.y = side * 0.12;
      rimMesh.castShadow = true;
      sunglasses.add(rimMesh);

      const glassMesh = new THREE.Mesh(glassGeo, darkShadesMat);
      glassMesh.scale.set(0.9, 0.88, 1);
      glassMesh.position.set(side * sgHalfW, sgY, sgZ - 0.008);
      glassMesh.rotation.y = side * 0.12;
      sunglasses.add(glassMesh);

      // Chrome corner hinge rivet pins
      const pin = new THREE.Mesh(new THREE.SphereGeometry(0.011, 8, 8), chromeMetalMat);
      pin.position.set(side * (sgHalfW + 0.062), sgY + 0.032, sgZ + 0.01);
      sunglasses.add(pin);

      const streak = new THREE.Mesh(new THREE.PlaneGeometry(0.065, 0.013), glintBarMat);
      streak.position.set(side * sgHalfW + 0.012, sgY + 0.01, sgZ + 0.018);
      streak.rotation.set(0, side * 0.12, 0.6);
      sunglasses.add(streak);

      const arm = makeCapsule(0.012, 0.3, tortoiseFrameMat);
      arm.rotation.x = Math.PI / 2;
      arm.position.set(side * (sgHalfW + 0.074), sgY + 0.02, sgZ - 0.155);
      sunglasses.add(arm);
    }
    sunglasses.visible = false;
    headPivot.add(sunglasses);

    // 3. Woven PBR Wool Beanie with Ribbed Folded Cuff, Twisted Cable-Knit Trim & Multi-Tuft Pom-Pom
    const beanie = new THREE.Group();
    beanie.position.set(0, 0.215, -0.02);
    beanie.rotation.x = -0.14;
    const knitRed = knitMat('#e63946', 3.5, 2.5);
    const knitCream = knitMat('#fff3dc', 4.5, 1.8);

    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(0.308, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.56),
      knitRed
    );
    dome.scale.set(1.04, 0.96, 1.0);
    dome.castShadow = true;
    beanie.add(dome);

    // 6 sculpted cable-knit meridian ribs converging into the pom-pom crown
    for (let r = 0; r < 6; r++) {
      const a = (r / 6) * Math.PI * 2;
      const ribCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(Math.cos(a) * 0.305, 0.05, Math.sin(a) * 0.295),
        new THREE.Vector3(Math.cos(a) * 0.23, 0.19, Math.sin(a) * 0.22),
        new THREE.Vector3(Math.cos(a) * 0.05, 0.295, Math.sin(a) * 0.05),
      ]);
      const rib = new THREE.Mesh(new THREE.TubeGeometry(ribCurve, 10, 0.016, 7, false), knitRed);
      beanie.add(rib);
    }

    const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.296, 0.058, 14, 28), knitCream);
    cuff.rotation.x = Math.PI / 2;
    cuff.scale.set(1.04, 1.0, 1.0);
    cuff.position.y = 0.012;
    cuff.castShadow = true;
    beanie.add(cuff);

    // Twisted knit rope trim bordering the folded cuff top
    const twistedTrim = new THREE.Mesh(new THREE.TorusGeometry(0.304, 0.018, 10, 28), knitCream);
    twistedTrim.rotation.x = Math.PI / 2;
    twistedTrim.scale.set(1.04, 1.0, 1.0);
    twistedTrim.position.y = 0.056;
    beanie.add(twistedTrim);

    const pomGroup = new THREE.Group();
    pomGroup.position.set(0, 0.315, -0.01);
    pomGroup.add(new THREE.Mesh(new THREE.SphereGeometry(0.092, 14, 12), knitCream));
    for (let p = 0; p < 6; p++) {
      const a = (p / 6) * Math.PI * 2;
      const tuft = new THREE.Mesh(new THREE.SphereGeometry(0.054, 10, 8), knitCream);
      tuft.position.set(Math.cos(a) * 0.048, Math.sin(a * 2) * 0.022, Math.sin(a) * 0.048);
      pomGroup.add(tuft);
    }
    beanie.add(pomGroup);

    beanie.visible = false;
    headPivot.add(beanie);

    // 4. Woven PBR Wool Striped Scarf with Twisted Knit Trim & Tasseled Swaying Tail
    const scarf = new THREE.Group();
    const scarfPrimary = knitMat('#ff4d6d', 4.0, 2.0);
    const scarfStripe = knitMat('#ffd166', 3.0, 2.0);

    const neckWrap = new THREE.Mesh(new THREE.TorusGeometry(0.296, 0.072, 14, 28), scarfPrimary);
    neckWrap.rotation.x = Math.PI / 2 + 0.14;
    neckWrap.position.set(0, 0.252, 0.022);
    neckWrap.castShadow = true;
    scarf.add(neckWrap);

    const scarfTwistEdge = new THREE.Mesh(new THREE.TorusGeometry(0.308, 0.02, 10, 28), scarfStripe);
    scarfTwistEdge.rotation.x = Math.PI / 2 + 0.14;
    scarfTwistEdge.position.set(0, 0.288, 0.026);
    scarf.add(scarfTwistEdge);

    const frontKnot = new THREE.Mesh(new THREE.SphereGeometry(0.08, 14, 12), scarfStripe);
    frontKnot.scale.set(1.12, 0.92, 0.88);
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

    const tailBand = new THREE.Mesh(new THREE.BoxGeometry(0.144, 0.056, 0.06), scarfStripe);
    tailBand.position.set(0.015, -0.24, -0.11);
    tailBand.rotation.z = 0.16;
    scarfTailPivot.add(tailBand);

    for (const fx of [-0.048, -0.016, 0.016, 0.048]) {
      const fringe = makeCapsule(0.013, 0.052, scarfStripe);
      fringe.position.set(fx + 0.025, -0.33, -0.11);
      fringe.rotation.z = 0.16;
      scarfTailPivot.add(fringe);
    }

    scarf.visible = false;
    bodyPivot.add(scarf);

    // 5. Velvety Draped Royal Hero Cape with Brushed-Gold Clasp Brooch & Ruby Cabochon
    const cape = new THREE.Group();
    const capeMat = makePbrMaterial('weatheredCanvasSail', {
      color: 0xd92638,
      repeatX: 2.5,
      repeatY: 2.5,
      normalStrength: 0.55,
      roughness: 0.72,
      metalness: 0.02,
      sheen: 0.96,
      sheenRoughness: 0.34,
      sheenColor: new THREE.Color(0xffb8c6),
      side: THREE.DoubleSide,
    });
    const clasp = new THREE.Mesh(
      new THREE.TorusGeometry(0.285, 0.032, 10, 24, Math.PI * 1.4),
      royalGoldMat
    );
    clasp.rotation.x = Math.PI / 2 + 0.15;
    clasp.rotation.z = Math.PI * 0.8;
    clasp.position.set(0, 0.25, 0.02);
    cape.add(clasp);

    // Center royal gold brooch clasp with bezel-set ruby cabochon + twin shoulder medallions
    const centerBrooch = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.058, 0.024, 16), royalGoldMat);
    centerBrooch.rotation.x = Math.PI / 2;
    centerBrooch.position.set(0, 0.228, 0.278);
    cape.add(centerBrooch);

    const broochRuby = new THREE.Mesh(new THREE.SphereGeometry(0.032, 12, 10), rubyGemMat);
    broochRuby.scale.set(0.95, 1.15, 0.55);
    broochRuby.position.set(0, 0.228, 0.292);
    cape.add(broochRuby);

    for (const side of [-1, 1]) {
      const medallion = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.052, 0.024, 16), royalGoldMat);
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
      26,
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
      const pleat = Math.sin(angle * 11) * 0.024 * lowerWeight;
      cPos.setXYZ(i, x * (1 + pleat), y, z + pleat);
    }
    cloakGeo.computeVertexNormals();

    const cloak = new THREE.Mesh(cloakGeo, capeMat);
    cloak.position.set(0, -0.32, 0.2);
    cloak.castShadow = true;
    cloak.receiveShadow = true;
    capePivot.add(cloak);

    const capeHem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.49, 0.512, 0.052, 26, 1, true, Math.PI * 0.68, Math.PI * 0.64),
      royalGoldMat
    );
    capeHem.position.set(0, -0.62, 0.2);
    capePivot.add(capeHem);

    cape.visible = false;
    bodyPivot.add(cape);

    // 6. Hammered Brushed-Gold 5-Point Sovereign Crown with Velvet Cushion & Clearcoated Jewel Cabochons
    const crown = new THREE.Group();
    crown.position.set(0, 0.345, 0.01);
    crown.rotation.x = -0.06;

    const royalVelvetMat = plushMat('#c9184a', 0.76);
    const ermineTrimMat = plushMat('#fff9f0', 0.85);
    const pearlTipMat = acrylicMat(0xfffdf7, 0.06);

    const ermineCuff = new THREE.Mesh(
      new THREE.TorusGeometry(0.156, 0.026, 12, 26),
      ermineTrimMat
    );
    ermineCuff.rotation.x = Math.PI / 2;
    ermineCuff.position.y = -0.022;
    ermineCuff.castShadow = true;
    crown.add(ermineCuff);

    const crownBand = new THREE.Mesh(
      new THREE.CylinderGeometry(0.175, 0.152, 0.096, 28, 1, true),
      royalGoldMat
    );
    crownBand.position.y = 0.028;
    crownBand.castShadow = true;
    crown.add(crownBand);

    const lowerRim = new THREE.Mesh(new THREE.TorusGeometry(0.154, 0.011, 8, 26), royalGoldMat);
    lowerRim.rotation.x = Math.PI / 2;
    lowerRim.position.y = -0.014;
    crown.add(lowerRim);

    const upperRim = new THREE.Mesh(new THREE.TorusGeometry(0.173, 0.013, 8, 26), royalGoldMat);
    upperRim.rotation.x = Math.PI / 2;
    upperRim.position.y = 0.074;
    crown.add(upperRim);

    const velvetCushion = new THREE.Mesh(
      new THREE.SphereGeometry(0.148, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.56),
      royalVelvetMat
    );
    velvetCushion.scale.set(1, 0.88, 1);
    velvetCushion.position.y = 0.02;
    velvetCushion.castShadow = true;
    crown.add(velvetCushion);

    const topOrb = new THREE.Mesh(new THREE.SphereGeometry(0.024, 12, 10), royalGoldMat);
    topOrb.position.y = 0.164;
    crown.add(topOrb);

    const gemMats = [rubyGemMat, sapphireGemMat, emeraldGemMat, emeraldGemMat, sapphireGemMat];
    for (let i = 0; i < 5; i++) {
      const angle = (i / 5) * Math.PI * 2;
      const sinA = Math.sin(angle);
      const cosA = Math.cos(angle);

      const point = new THREE.Mesh(new THREE.ConeGeometry(0.048, 0.128, 12), royalGoldMat);
      point.position.set(sinA * 0.174, 0.129, cosA * 0.174);
      point.rotation.x = cosA * 0.16;
      point.rotation.z = -sinA * 0.16;
      point.castShadow = true;
      crown.add(point);

      const pearl = new THREE.Mesh(new THREE.SphereGeometry(0.022, 12, 10), pearlTipMat);
      pearl.position.set(sinA * 0.193, 0.194, cosA * 0.193);
      crown.add(pearl);

      // Golden collet bezel + smooth clearcoated oval cabochon jewel
      const isFrontGem = i === 0;
      const gemR = isFrontGem ? 0.033 : 0.025;
      const bezel = new THREE.Mesh(new THREE.TorusGeometry(gemR * 0.92, 0.007, 8, 16), royalGoldMat);
      bezel.scale.set(0.95, 1.2, 1);
      bezel.position.set(sinA * 0.17, 0.032, cosA * 0.17);
      bezel.rotation.y = angle;
      crown.add(bezel);

      const cabochon = new THREE.Mesh(new THREE.SphereGeometry(gemR, 14, 12), gemMats[i]);
      cabochon.scale.set(0.92, 1.18, 0.58);
      cabochon.position.set(sinA * 0.175, 0.032, cosA * 0.175);
      cabochon.rotation.y = angle;
      crown.add(cabochon);
    }

    crown.visible = false;
    headPivot.add(crown);

    // 7. Sculpted Layered Feather-Vane Angel Wings with Raised Quill Rachis & Golden Pinion Cuffs
    const angelWings = new THREE.Group();
    angelWings.position.set(0, 0.155, -0.268);

    const wingFeatherMat = new THREE.MeshPhysicalMaterial({
      color: 0xfffcf5,
      map: getPlushTextures().albedoMap,
      normalMap: getPlushTextures().microFurNormalMap,
      normalScale: new THREE.Vector2(0.14, 0.14),
      roughness: 0.52,
      metalness: 0.04,
      clearcoat: 0.22,
      clearcoatRoughness: 0.35,
      sheen: 1.0,
      sheenRoughness: 0.28,
      sheenColor: new THREE.Color(0xfff1c2),
      emissive: new THREE.Color(0x4a3b18),
      emissiveIntensity: 0.08,
    });
    const wingCovertMat = new THREE.MeshPhysicalMaterial({
      color: 0xfff3d1,
      map: getPlushTextures().albedoMap,
      roughness: 0.58,
      metalness: 0.05,
      sheen: 1.0,
      sheenRoughness: 0.3,
      sheenColor: new THREE.Color(0xffe699),
      emissive: new THREE.Color(0x523c12),
      emissiveIntensity: 0.1,
    });

    // Helper: creates a tapered aerodynamic feather vane blade + central raised quill shaft
    const createFeatherVane = (
      length: number,
      width: number,
      mat: THREE.Material
    ): THREE.Group => {
      const fGroup = new THREE.Group();
      const vaneGeo = new THREE.SphereGeometry(0.5, 12, 10);
      const vPos = vaneGeo.attributes.position as THREE.BufferAttribute;
      for (let k = 0; k < vPos.count; k++) {
        const vx = vPos.getX(k);
        const vy = vPos.getY(k);
        const vz = vPos.getZ(k);
        // u goes 0 at base (-0.5) to 1 at feather tip (+0.5)
        const u = vy + 0.5;
        const asym = vx > 0 ? 1.12 : 0.86;
        const taper = Math.sin(Math.pow(u, 0.72) * Math.PI) * 0.92 + 0.16 * (1 - u);
        const camber = Math.sin(u * Math.PI) * 0.012;
        vPos.setXYZ(k, vx * width * asym * taper, vy * length, vz * 0.022 + camber);
      }
      vaneGeo.computeVertexNormals();
      const vaneMesh = new THREE.Mesh(vaneGeo, mat);
      vaneMesh.castShadow = true;
      vaneMesh.receiveShadow = true;
      fGroup.add(vaneMesh);

      const quill = new THREE.Mesh(
        new THREE.CylinderGeometry(0.004, 0.009, length * 0.92, 6),
        wingCovertMat
      );
      quill.position.z = 0.007;
      fGroup.add(quill);
      return fGroup;
    };

    const wingLeftPivot = new THREE.Group();
    wingLeftPivot.position.set(-0.088, 0, 0);
    wingLeftPivot.rotation.set(0.06, -0.34, -0.12);
    angelWings.add(wingLeftPivot);

    const wingRightPivot = new THREE.Group();
    wingRightPivot.position.set(0.088, 0, 0);
    wingRightPivot.rotation.set(0.06, 0.34, 0.12);
    angelWings.add(wingRightPivot);

    const buildSingleAngelWing = (pivot: THREE.Group, side: -1 | 1): void => {
      const pinionCuff = new THREE.Mesh(new THREE.TorusGeometry(0.048, 0.012, 8, 16), royalGoldMat);
      pinionCuff.rotation.y = side * 0.6;
      pivot.add(pinionCuff);

      const shoulderDown = new THREE.Mesh(new THREE.SphereGeometry(0.072, 12, 10), wingCovertMat);
      shoulderDown.scale.set(1.1, 0.95, 0.78);
      shoulderDown.castShadow = true;
      pivot.add(shoulderDown);

      const archCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0.01, 0),
        new THREE.Vector3(side * 0.16, 0.145, -0.02),
        new THREE.Vector3(side * 0.34, 0.185, -0.045),
      ]);
      const archMesh = new THREE.Mesh(
        new THREE.TubeGeometry(archCurve, 14, 0.038, 10, false),
        wingCovertMat
      );
      archMesh.castShadow = true;
      pivot.add(archMesh);

      // Tier 1: 5 sculpted outer primary flight feather vanes
      const primarySpecs: Array<[number, number, number, number, number]> = [
        [0.37, 0.16, -0.05, 0.31, -1.18],
        [0.39, 0.085, -0.055, 0.32, -1.36],
        [0.37, 0.005, -0.055, 0.3, -1.56],
        [0.32, -0.075, -0.05, 0.26, -1.78],
        [0.25, -0.145, -0.045, 0.22, -2.02],
      ];
      for (const [px, py, pz, len, tilt] of primarySpecs) {
        const feather = createFeatherVane(len, 0.095, wingFeatherMat);
        feather.position.set(side * px, py, pz);
        feather.rotation.z = side * tilt;
        feather.rotation.y = side * -0.14;
        pivot.add(feather);
      }

      // Tier 2: 5 overlapping mid-wing secondary feather vanes
      const secondarySpecs: Array<[number, number, number, number, number]> = [
        [0.25, 0.12, -0.024, 0.22, -1.2],
        [0.26, 0.055, -0.026, 0.23, -1.4],
        [0.24, -0.01, -0.025, 0.21, -1.6],
        [0.2, -0.07, -0.022, 0.185, -1.8],
        [0.15, -0.12, -0.018, 0.16, -1.98],
      ];
      for (const [sx, sy, sz, len, tilt] of secondarySpecs) {
        const feather = createFeatherVane(len, 0.088, wingFeatherMat);
        feather.position.set(side * sx, sy, sz);
        feather.rotation.z = side * tilt;
        feather.rotation.y = side * -0.08;
        pivot.add(feather);
      }

      // Tier 3: 4 warm champagne-ivory inner covert vanes
      for (const [cx, cy, tilt] of [
        [0.12, 0.09, -1.12],
        [0.135, 0.035, -1.36],
        [0.125, -0.02, -1.6],
        [0.1, -0.07, -1.84],
      ]) {
        const covert = createFeatherVane(0.145, 0.078, wingCovertMat);
        covert.position.set(side * cx, cy, 0.008);
        covert.rotation.z = side * tilt;
        pivot.add(covert);
      }
    };

    buildSingleAngelWing(wingLeftPivot, -1);
    buildSingleAngelWing(wingRightPivot, 1);

    angelWings.visible = false;
    bodyPivot.add(angelWings);

    // 8. Cozy Red-Velvet Santa Hat with Bumpy Fluffy Snow-Fur Cuff & Bouncy Drooping Pom-Pom
    const santaHat = new THREE.Group();
    santaHat.position.set(0, 0.218, -0.02);
    santaHat.rotation.x = -0.13;

    const redVelvetMat = makePbrMaterial('redVelvetPlush', {
      color: 0xd91e36,
      repeatX: 3,
      repeatY: 3,
      roughness: 0.78,
      metalness: 0.02,
      sheen: 1.0,
      sheenRoughness: 0.28,
      sheenColor: new THREE.Color(0xffb8c6),
    });
    const snowFurTrimMat = makePbrMaterial('snowDriftFrost', {
      color: 0xfffcf5,
      repeatX: 4,
      repeatY: 2,
      roughness: 0.88,
      metalness: 0.0,
      sheen: 1.0,
      sheenRoughness: 0.36,
      sheenColor: new THREE.Color(0xffffff),
    });

    // Bumpy fluffy white snow-fur brow cuff
    const santaCuff = new THREE.Mesh(
      new THREE.TorusGeometry(0.298, 0.062, 14, 28),
      snowFurTrimMat
    );
    santaCuff.rotation.x = Math.PI / 2;
    santaCuff.scale.set(1.04, 1.0, 1.0);
    santaCuff.position.y = 0.012;
    santaCuff.castShadow = true;
    santaHat.add(santaCuff);

    for (let f = 0; f < 14; f++) {
      const a = (f / 14) * Math.PI * 2;
      const puff = new THREE.Mesh(
        new THREE.SphereGeometry(0.056 + (f % 2) * 0.008, 10, 8),
        snowFurTrimMat
      );
      puff.position.set(
        Math.cos(a) * 0.306,
        0.014 + (f % 3 - 1) * 0.008,
        Math.sin(a) * 0.296
      );
      puff.castShadow = true;
      santaHat.add(puff);
    }

    // Inner velvet crown base cap + brushed-gold piping seam + sculpted curved drooping velvet cone
    const santaGoldPiping = new THREE.Mesh(
      new THREE.TorusGeometry(0.296, 0.011, 8, 28),
      royalGoldMat
    );
    santaGoldPiping.rotation.x = Math.PI / 2;
    santaGoldPiping.scale.set(1.03, 1.0, 1.0);
    santaGoldPiping.position.y = 0.046;
    santaHat.add(santaGoldPiping);

    const santaBaseDome = new THREE.Mesh(
      new THREE.SphereGeometry(0.292, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.48),
      redVelvetMat
    );
    santaBaseDome.scale.set(1.03, 0.72, 0.99);
    santaBaseDome.position.y = 0.018;
    santaBaseDome.castShadow = true;
    santaHat.add(santaBaseDome);

    const coneCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.03, 0),
      new THREE.Vector3(0.03, 0.165, -0.01),
      new THREE.Vector3(0.135, 0.285, -0.03),
      new THREE.Vector3(0.275, 0.295, -0.055),
      new THREE.Vector3(0.378, 0.185, -0.075),
    ]);
    const coneSegs = 24;
    const coneRadSegs = 16;
    const santaConeGeo = new THREE.TubeGeometry(coneCurve, coneSegs, 0.29, coneRadSegs, false);
    const scPos = santaConeGeo.attributes.position as THREE.BufferAttribute;
    const centerPt = new THREE.Vector3();
    for (let i = 0; i < scPos.count; i++) {
      const ringIdx = Math.min(coneSegs, Math.floor(i / (coneRadSegs + 1)));
      const u = ringIdx / coneSegs;
      coneCurve.getPointAt(u, centerPt);
      const taper = THREE.MathUtils.lerp(1.0, 0.13, Math.pow(u, 0.86));
      const dx = (scPos.getX(i) - centerPt.x) * taper;
      const dy = (scPos.getY(i) - centerPt.y) * taper;
      const dz = (scPos.getZ(i) - centerPt.z) * taper;
      // Add subtle natural cloth crease fold near the bend
      const fold = Math.sin(u * Math.PI * 3) * 0.012 * (1 - u * 0.5);
      scPos.setXYZ(i, centerPt.x + dx, centerPt.y + dy + fold, centerPt.z + dz);
    }
    santaConeGeo.computeVertexNormals();
    const santaConeMesh = new THREE.Mesh(santaConeGeo, redVelvetMat);
    santaConeMesh.castShadow = true;
    santaConeMesh.receiveShadow = true;
    santaHat.add(santaConeMesh);

    const santaPomPivot = new THREE.Group();
    santaPomPivot.position.set(0.378, 0.185, -0.075);
    santaHat.add(santaPomPivot);

    const pomCore = new THREE.Mesh(new THREE.SphereGeometry(0.086, 14, 12), snowFurTrimMat);
    pomCore.position.set(0.026, -0.032, 0);
    pomCore.castShadow = true;
    santaPomPivot.add(pomCore);
    for (let p = 0; p < 9; p++) {
      const a = (p / 9) * Math.PI * 2;
      const tuft = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), snowFurTrimMat);
      tuft.position.set(
        0.026 + Math.cos(a) * 0.048,
        -0.032 + Math.sin(a * 2) * 0.028,
        Math.sin(a) * 0.048
      );
      santaPomPivot.add(tuft);
    }

    santaHat.visible = false;
    headPivot.add(santaHat);

    // 9. Cozy Reindeer Antlers Headband with Forked Espresso-Wood Antlers, Holly Berries & Jingle Bells
    const reindeerAntlers = new THREE.Group();
    reindeerAntlers.position.set(0, 0.242, 0.0);
    reindeerAntlers.rotation.x = -0.06;

    const antlerWoodMat = makePbrMaterial('agedOakPlanks', {
      color: 0x7a4d2e,
      repeatX: 1,
      repeatY: 3,
      roughness: 0.62,
      metalness: 0.05,
      clearcoat: 0.18,
      clearcoatRoughness: 0.38,
      sheen: 0.85,
      sheenRoughness: 0.36,
      sheenColor: new THREE.Color(0xe6c29a),
    });
    const antlerTipMat = plushMat('#efd8bc', 0.8);
    const hollyLeafMat = makePbrMaterial('pineNeedles', {
      color: 0x1b7a43,
      repeatX: 2,
      repeatY: 2,
      roughness: 0.52,
      clearcoat: 0.36,
    });
    const bellSlitMat = acrylicMat('#1b1410', 0.12);

    // Crimson velvet & brushed-gold headband arch over the head dome
    const headband = new THREE.Mesh(
      new THREE.TorusGeometry(0.276, 0.028, 10, 26, Math.PI * 1.12),
      redVelvetMat
    );
    headband.rotation.z = -Math.PI * 0.06;
    headband.position.set(0, -0.14, 0.01);
    headband.castShadow = true;
    reindeerAntlers.add(headband);

    const headbandGoldTrim = new THREE.Mesh(
      new THREE.TorusGeometry(0.292, 0.009, 8, 26, Math.PI * 1.06),
      royalGoldMat
    );
    headbandGoldTrim.rotation.z = -Math.PI * 0.03;
    headbandGoldTrim.position.set(0, -0.14, 0.014);
    reindeerAntlers.add(headbandGoldTrim);

    // Center festive holly leaves & glossy ruby berries
    const hollyCluster = new THREE.Group();
    hollyCluster.position.set(0, 0.132, 0.155);
    hollyCluster.rotation.x = 0.35;
    for (const [lx, rotZ, scaleL] of [
      [-0.048, 0.58, 1.0],
      [0.048, -0.58, 1.0],
      [0, 0, 0.88],
    ] as const) {
      const leaf = new THREE.Mesh(new THREE.OctahedronGeometry(0.046 * scaleL, 1), hollyLeafMat);
      leaf.scale.set(0.68, 1.38, 0.28);
      leaf.position.set(lx, lx === 0 ? 0.025 : 0.006, lx === 0 ? -0.006 : 0);
      leaf.rotation.z = rotZ;
      hollyCluster.add(leaf);
    }
    for (const [bx, by, bz] of [
      [0, 0.004, 0.018],
      [-0.02, -0.01, 0.014],
      [0.02, -0.01, 0.014],
    ] as const) {
      const berry = new THREE.Mesh(new THREE.SphereGeometry(0.018, 10, 8), rubyGemMat);
      berry.position.set(bx, by, bz);
      hollyCluster.add(berry);
    }
    for (const side of [-1, 1] as const) {
      const bowLoop = new THREE.Mesh(
        new THREE.TorusGeometry(0.028, 0.01, 8, 14),
        redVelvetMat
      );
      bowLoop.scale.set(1.25, 0.82, 0.65);
      bowLoop.position.set(side * 0.032, -0.018, -0.008);
      bowLoop.rotation.z = side * -0.28;
      hollyCluster.add(bowLoop);
    }
    const bowKnot = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 8), royalGoldMat);
    bowKnot.position.set(0, -0.016, -0.002);
    hollyCluster.add(bowKnot);
    reindeerAntlers.add(hollyCluster);

    const makeTaperedBranch = (
      pts: THREE.Vector3[],
      rBase: number,
      rTip: number
    ): THREE.Group => {
      const grp = new THREE.Group();
      const curve = new THREE.CatmullRomCurve3(pts);
      const segs = 14;
      const radSegs = 10;
      const geo = new THREE.TubeGeometry(curve, segs, rBase, radSegs, false);
      const gPos = geo.attributes.position as THREE.BufferAttribute;
      const cpt = new THREE.Vector3();
      for (let i = 0; i < gPos.count; i++) {
        const ringIdx = Math.min(segs, Math.floor(i / (radSegs + 1)));
        const u = ringIdx / segs;
        curve.getPointAt(u, cpt);
        const s = THREE.MathUtils.lerp(1, rTip / rBase, u);
        gPos.setXYZ(
          i,
          cpt.x + (gPos.getX(i) - cpt.x) * s,
          cpt.y + (gPos.getY(i) - cpt.y) * s,
          cpt.z + (gPos.getZ(i) - cpt.z) * s
        );
      }
      geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, antlerWoodMat);
      mesh.castShadow = true;
      grp.add(mesh);

      const endPt = pts[pts.length - 1];
      const tipCap = new THREE.Mesh(new THREE.SphereGeometry(rTip * 1.12, 10, 8), antlerTipMat);
      tipCap.position.copy(endPt);
      tipCap.castShadow = true;
      grp.add(tipCap);
      return grp;
    };

    const antlerBellPivots: THREE.Group[] = [];
    for (const side of [-1, 1] as const) {
      // Fluffy snow-white fleece base rosette where each antler meets the headband
      const basePuff = new THREE.Mesh(new THREE.SphereGeometry(0.052, 10, 8), snowFurTrimMat);
      basePuff.scale.set(1.1, 0.78, 1.1);
      basePuff.position.set(side * 0.175, 0.085, 0.01);
      reindeerAntlers.add(basePuff);

      // Sweeping curved main antler beam
      reindeerAntlers.add(
        makeTaperedBranch(
          [
            new THREE.Vector3(side * 0.175, 0.085, 0.01),
            new THREE.Vector3(side * 0.265, 0.195, 0.0),
            new THREE.Vector3(side * 0.345, 0.305, -0.02),
            new THREE.Vector3(side * 0.375, 0.415, 0.01),
          ],
          0.036,
          0.022
        )
      );

      // Forward brow tine
      reindeerAntlers.add(
        makeTaperedBranch(
          [
            new THREE.Vector3(side * 0.235, 0.165, 0.005),
            new THREE.Vector3(side * 0.255, 0.235, 0.065),
            new THREE.Vector3(side * 0.245, 0.295, 0.105),
          ],
          0.025,
          0.018
        )
      );

      // Inner royal crown tine
      reindeerAntlers.add(
        makeTaperedBranch(
          [
            new THREE.Vector3(side * 0.315, 0.265, -0.012),
            new THREE.Vector3(side * 0.285, 0.355, -0.01),
            new THREE.Vector3(side * 0.255, 0.425, 0.01),
          ],
          0.024,
          0.017
        )
      );

      // Outer side tine
      reindeerAntlers.add(
        makeTaperedBranch(
          [
            new THREE.Vector3(side * 0.34, 0.29, -0.018),
            new THREE.Vector3(side * 0.415, 0.33, -0.01),
            new THREE.Vector3(side * 0.455, 0.38, 0.015),
          ],
          0.022,
          0.016
        )
      );

      // Pivoted Golden Jingle Bell hanging under the main antler arch
      const bellPivot = new THREE.Group();
      bellPivot.position.set(side * 0.255, 0.18, 0.008);
      reindeerAntlers.add(bellPivot);

      const ribbonLoop = new THREE.Mesh(
        new THREE.TorusGeometry(0.022, 0.007, 8, 14),
        redVelvetMat
      );
      ribbonLoop.position.y = -0.012;
      bellPivot.add(ribbonLoop);

      const bellSphere = new THREE.Mesh(
        new THREE.SphereGeometry(0.044, 14, 12),
        royalGoldMat
      );
      bellSphere.position.y = -0.056;
      bellSphere.castShadow = true;
      bellPivot.add(bellSphere);

      const bellRim = new THREE.Mesh(
        new THREE.TorusGeometry(0.043, 0.006, 8, 16),
        royalGoldMat
      );
      bellRim.rotation.x = Math.PI / 2;
      bellRim.position.y = -0.054;
      bellPivot.add(bellRim);

      const slitSlot = new THREE.Mesh(
        new THREE.BoxGeometry(0.052, 0.012, 0.09),
        bellSlitMat
      );
      slitSlot.position.y = -0.088;
      bellPivot.add(slitSlot);

      const clapper = new THREE.Mesh(
        new THREE.SphereGeometry(0.014, 8, 8),
        brassMat
      );
      clapper.position.y = -0.096;
      bellPivot.add(clapper);

      antlerBellPivots.push(bellPivot);
    }

    reindeerAntlers.visible = false;
    headPivot.add(reindeerAntlers);

    return {
      accessoryNodes: {
        santa_hat: santaHat,
        reindeer_antlers: reindeerAntlers,
        goggles,
        sunglasses,
        beanie,
        crown,
        scarf,
        cape,
        angel_wings: angelWings,
      },
      scarfTailPivot,
      capePivot,
      wingLeftPivot,
      wingRightPivot,
      santaPomPivot,
      antlerBellPivots,
    };
  }

  private buildGuardBubble(): THREE.Group {
    const group = new THREE.Group();
    group.position.set(0, 0.18, 0.02);

    // Sleek iridescent geodesic Hex-Faceted Energy Dome
    const domeGeo = new THREE.IcosahedronGeometry(0.77, 2);
    const shellMat = new THREE.MeshPhysicalMaterial({
      color: 0x38bdf8,
      emissive: new THREE.Color(0x0284c7),
      emissiveIntensity: 0.3,
      roughness: 0.08,
      metalness: 0.06,
      iridescence: 0.68,
      iridescenceIOR: 1.32,
      envMapIntensity: 1.25,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      flatShading: true,
      transparent: true,
      opacity: 0.26,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const shell = new THREE.Mesh(domeGeo, shellMat);
    shell.renderOrder = 15;
    group.add(shell);

    // Crisp wireframe geodesic hex-lattice overlay
    const wireGeo = new THREE.EdgesGeometry(domeGeo, 1);
    const wireMat = new THREE.LineBasicMaterial({
      color: 0xbae6fd,
      transparent: true,
      opacity: 0.56,
      depthWrite: false,
    });
    const hexWire = new THREE.LineSegments(wireGeo, wireMat);
    hexWire.scale.setScalar(1.006);
    hexWire.renderOrder = 16;
    group.add(hexWire);

    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.74,
      depthWrite: false,
    });
    // Equatorial crisp 6-sided Hexagon Ring + crossed gyroscopic energy hoops
    const hexRing = new THREE.Mesh(new THREE.TorusGeometry(0.79, 0.013, 6, 6), ringMat);
    hexRing.rotation.x = Math.PI * 0.5;
    hexRing.renderOrder = 16;
    group.add(hexRing);

    const ringGeo = new THREE.TorusGeometry(0.776, 0.013, 8, 36);
    const ringA = new THREE.Mesh(ringGeo, ringMat);
    ringA.rotation.x = Math.PI * 0.5;
    ringA.renderOrder = 16;
    group.add(ringA);

    const ringB = new THREE.Mesh(ringGeo, ringMat);
    ringB.rotation.x = Math.PI * 0.36;
    ringB.rotation.y = Math.PI * 0.25;
    ringB.renderOrder = 16;
    group.add(ringB);

    group.userData.shell = shell;
    group.userData.hexWire = hexWire;
    group.userData.hexRing = hexRing;
    group.userData.ringA = ringA;
    group.userData.ringB = ringB;
    return group;
  }

  private buildChargeGlow(): THREE.Group {
    const group = new THREE.Group();

    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xffca3a,
      transparent: true,
      opacity: 0.58,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.148, 16, 14), coreMat);
    core.renderOrder = 17;
    group.add(core);

    const coronaMat = new THREE.MeshBasicMaterial({
      color: 0xffd166,
      transparent: true,
      opacity: 0.26,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const corona = new THREE.Mesh(new THREE.SphereGeometry(0.215, 14, 12), coronaMat);
    corona.renderOrder = 17;
    group.add(corona);

    const haloMat = new THREE.MeshBasicMaterial({
      color: 0xffd166,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const ring1 = new THREE.Mesh(new THREE.TorusGeometry(0.185, 0.017, 6, 24), haloMat);
    ring1.renderOrder = 18;
    group.add(ring1);

    const ring2 = new THREE.Mesh(new THREE.TorusGeometry(0.232, 0.014, 6, 24), haloMat);
    ring2.rotation.x = Math.PI * 0.38;
    ring2.renderOrder = 18;
    group.add(ring2);

    const ring3 = new THREE.Mesh(new THREE.TorusGeometry(0.278, 0.012, 6, 6), haloMat);
    ring3.rotation.x = -Math.PI * 0.34;
    ring3.renderOrder = 18;
    group.add(ring3);

    const sparkGeo = new THREE.OctahedronGeometry(0.032, 0);
    const sparks: THREE.Mesh[] = [];
    for (let i = 0; i < 6; i++) {
      const sp = new THREE.Mesh(sparkGeo, haloMat);
      sp.renderOrder = 18;
      group.add(sp);
      sparks.push(sp);
    }

    group.userData.core = core;
    group.userData.corona = corona;
    group.userData.ring1 = ring1;
    group.userData.ring2 = ring2;
    group.userData.ring3 = ring3;
    group.userData.sparks = sparks;
    return group;
  }

  private redrawSpeechSprite(rig: AnimalRig, text: string): void {
    const ctx = rig.speechCtx;
    const w = rig.speechCanvas.width;
    const h = rig.speechCanvas.height;
    ctx.clearRect(0, 0, w, h);

    ctx.font = "800 22px 'Be Vietnam Pro', 'Baloo 2', system-ui, sans-serif";
    const measured = ctx.measureText(text).width;
    const pillW = THREE.MathUtils.clamp(measured + 50, 144, w - 14);
    const pillH = 60;
    const pillX = (w - pillW) * 0.5;
    const pillY = 8;
    const r = 24;

    // Soft drop shadow
    ctx.fillStyle = 'rgba(18, 22, 34, 0.26)';
    this.roundRect(ctx, pillX + 2, pillY + 4, pillW, pillH, r);
    ctx.fill();

    // Crisp comic speech bubble body + bottom pointer tail
    ctx.fillStyle = 'rgba(255, 253, 247, 0.97)';
    ctx.strokeStyle = '#1f2436';
    ctx.lineWidth = 4;

    ctx.beginPath();
    ctx.moveTo(pillX + r, pillY);
    ctx.lineTo(pillX + pillW - r, pillY);
    ctx.quadraticCurveTo(pillX + pillW, pillY, pillX + pillW, pillY + r);
    ctx.lineTo(pillX + pillW, pillY + pillH - r);
    ctx.quadraticCurveTo(pillX + pillW, pillY + pillH, pillX + pillW - r, pillY + pillH);
    ctx.lineTo(w * 0.5 + 11, pillY + pillH);
    ctx.lineTo(w * 0.5, pillY + pillH + 15);
    ctx.lineTo(w * 0.5 - 11, pillY + pillH);
    ctx.lineTo(pillX + r, pillY + pillH);
    ctx.quadraticCurveTo(pillX, pillY + pillH, pillX, pillY + pillH - r);
    ctx.lineTo(pillX, pillY + r);
    ctx.quadraticCurveTo(pillX, pillY, pillX + r, pillY);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#1b1f30';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, w * 0.5, pillY + pillH * 0.5 + 1, pillW - 26);

    rig.speechTexture.needsUpdate = true;
  }

  private buildCrown(): THREE.Group {
    const group = new THREE.Group();
    const goldMat = makePbrMaterial('brushedGoldMetal', {
      color: 0xffd54f,
      repeatX: 3,
      repeatY: 1.5,
      roughness: 0.2,
      metalness: 0.88,
      clearcoat: 0.5,
      emissive: new THREE.Color(0x8c5800),
      emissiveIntensity: 0.18,
    });
    const velvetMat = plushMat('#c9184a', 0.76);
    const pearlMat = acrylicMat(0xfffdf7, 0.06);
    const gemMat = new THREE.MeshPhysicalMaterial({
      color: 0xff2452,
      roughness: 0.05,
      metalness: 0.1,
      ior: 1.62,
      clearcoat: 1.0,
      emissive: new THREE.Color(0x99112a),
      emissiveIntensity: 0.3,
    });

    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.142, 0.096, 24, 1, true), goldMat);
    base.castShadow = true;
    group.add(base);

    const cushion = new THREE.Mesh(
      new THREE.SphereGeometry(0.138, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.55),
      velvetMat
    );
    cushion.position.y = -0.01;
    group.add(cushion);

    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.163, 0.012, 8, 24), goldMat);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.046;
    group.add(rim);

    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const point = new THREE.Mesh(new THREE.ConeGeometry(0.046, 0.115, 10), goldMat);
      point.position.set(Math.sin(a) * 0.145, 0.095, Math.cos(a) * 0.145);
      point.castShadow = true;
      group.add(point);

      const pearl = new THREE.Mesh(new THREE.SphereGeometry(0.02, 10, 8), pearlMat);
      pearl.position.set(Math.sin(a) * 0.145, 0.155, Math.cos(a) * 0.145);
      group.add(pearl);
    }

    const cabochon = new THREE.Mesh(new THREE.SphereGeometry(0.036, 12, 10), gemMat);
    cabochon.scale.set(0.95, 1.18, 0.6);
    cabochon.position.set(0, 0.008, 0.158);
    group.add(cabochon);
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

  private buildFrozenCube(): THREE.Group {
    const group = new THREE.Group();
    group.position.set(0, 0.21, 0.02);

    const iceMat = new THREE.MeshPhysicalMaterial({
      color: 0x9cf0ff,
      opacity: 0.56,
      transparent: true,
      roughness: 0.1,
      metalness: 0.05,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      emissive: new THREE.Color(0x168aad),
      emissiveIntensity: 0.35,
      depthWrite: false,
    });

    // Beveled translucent cyan-ice block
    const hw = 0.44;
    const hd = 0.43;
    const cr = 0.09;
    const shape = new THREE.Shape();
    shape.moveTo(-hw + cr, -hd);
    shape.lineTo(hw - cr, -hd);
    shape.quadraticCurveTo(hw, -hd, hw, -hd + cr);
    shape.lineTo(hw, hd - cr);
    shape.quadraticCurveTo(hw, hd, hw - cr, hd);
    shape.lineTo(-hw + cr, hd);
    shape.quadraticCurveTo(-hw, hd, -hw, hd - cr);
    shape.lineTo(-hw, -hd + cr);
    shape.quadraticCurveTo(-hw, -hd, -hw + cr, -hd);

    const blockGeo = new THREE.ExtrudeGeometry(shape, {
      depth: 1.14,
      bevelEnabled: true,
      bevelThickness: 0.055,
      bevelSize: 0.055,
      bevelSegments: 3,
    });
    blockGeo.rotateX(-Math.PI / 2);
    blockGeo.translate(0, -0.57, 0);

    const iceMesh = new THREE.Mesh(blockGeo, iceMat);
    iceMesh.renderOrder = 14;
    group.add(iceMesh);

    // Subtle frosted inner ice-shard fracture & edge lines
    const edgeMat = new THREE.LineBasicMaterial({
      color: 0xe8fdff,
      transparent: true,
      opacity: 0.68,
    });
    const innerBoxGeo = new THREE.BoxGeometry(0.9, 1.16, 0.88);
    const edgeLines = new THREE.LineSegments(new THREE.EdgesGeometry(innerBoxGeo), edgeMat);
    innerBoxGeo.dispose();
    edgeLines.renderOrder = 15;
    group.add(edgeLines);

    // Diagonal internal frost fracture lines + top crystal shards
    const shardPts = new Float32Array([
      -0.42, -0.52, 0.43, 0.38, 0.54, 0.43,
      -0.36, 0.48, -0.43, 0.41, -0.48, -0.43,
      0.44, -0.35, -0.38, 0.44, 0.46, 0.36,
      -0.44, 0.38, -0.35, -0.44, -0.44, 0.38,
    ]);
    const shardLineGeo = new THREE.BufferGeometry();
    shardLineGeo.setAttribute('position', new THREE.BufferAttribute(shardPts, 3));
    const shardLines = new THREE.LineSegments(shardLineGeo, edgeMat);
    shardLines.renderOrder = 15;
    group.add(shardLines);

    for (const [sx, sz, rotZ] of [
      [-0.36, 0.32, 0.35],
      [0.38, -0.3, -0.38],
      [-0.3, -0.35, 0.28],
    ]) {
      const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), iceMat);
      crystal.scale.set(0.65, 1.45, 0.65);
      crystal.position.set(sx, 0.56, sz);
      crystal.rotation.z = rotZ;
      crystal.renderOrder = 14;
      group.add(crystal);
    }

    return group;
  }

  private buildShockRing(): THREE.Group {
    const group = new THREE.Group();
    group.position.set(0, 0.14, 0);

    const colors = [0xfff04d, 0x38e8ff];
    for (let r = 0; r < 2; r++) {
      const segs = 18;
      const pts: number[] = [];
      const radius = 0.56 + r * 0.06;
      for (let i = 0; i < segs; i++) {
        const a0 = (i / segs) * Math.PI * 2;
        const a1 = ((i + 1) / segs) * Math.PI * 2;
        const j0 = (i % 2 === 0 ? 1 : -1) * 0.08;
        const j1 = ((i + 1) % 2 === 0 ? 1 : -1) * 0.08;
        const r0 = radius + (i % 3 === 0 ? 0.06 : -0.04);
        const r1 = radius + ((i + 1) % 3 === 0 ? 0.06 : -0.04);
        pts.push(
          Math.cos(a0) * r0,
          j0,
          Math.sin(a0) * r0,
          Math.cos(a1) * r1,
          j1,
          Math.sin(a1) * r1
        );
      }
      const boltGeo = new THREE.BufferGeometry();
      boltGeo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
      const boltMat = new THREE.LineBasicMaterial({ color: colors[r] });
      const ring = new THREE.LineSegments(boltGeo, boltMat);
      ring.rotation.x = r === 0 ? 0.32 : -0.38;
      ring.renderOrder = 16;
      group.add(ring);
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
    isKo: boolean,
    team?: TeamId | null,
    isFrozen = false,
    titleId: TitleId = 'none',
    onFireStreak = false,
    isDowned = false,
    isBeingRevived = false
  ): void {
    const ctx = rig.nameCtx;
    const w = rig.nameCanvas.width;
    const h = rig.nameCanvas.height;
    ctx.clearRect(0, 0, w, h);

    // Optional Prestige Title Badge pill floating cleanly above the player's nameplate
    const titleMeta = titleId !== 'none' ? TITLES[titleId] : undefined;
    if (titleMeta && titleMeta.badge) {
      ctx.font = "800 14.5px 'Be Vietnam Pro', 'Baloo 2', system-ui, sans-serif";
      const badgeText = titleMeta.badge;
      const badgeW = THREE.MathUtils.clamp(ctx.measureText(badgeText).width + 30, 124, w - 14);
      const badgeX = (w - badgeW) * 0.5;
      const badgeY = 3;
      const badgeH = 28;

      ctx.fillStyle = 'rgba(14, 18, 30, 0.88)';
      this.roundRect(ctx, badgeX, badgeY, badgeW, badgeH, 13);
      ctx.fill();

      ctx.strokeStyle = titleMeta.color;
      ctx.lineWidth = 2.2;
      this.roundRect(ctx, badgeX, badgeY, badgeW, badgeH, 13);
      ctx.stroke();

      ctx.fillStyle = titleMeta.color;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(badgeText, w * 0.5, badgeY + badgeH * 0.5 + 1, badgeW - 14);
    }

    const pillX = 20;
    const pillY = 40;
    const pillW = w - 40;
    const pillH = 62;

    // Soft floating drop shadow so nameplates pop crisply over bright snow & colorful 10P scrums
    ctx.fillStyle = 'rgba(8, 12, 22, 0.38)';
    this.roundRect(ctx, pillX + 1, pillY + 4, pillW, pillH, 24);
    ctx.fill();

    ctx.fillStyle = 'rgba(15, 20, 32, 0.86)';
    this.roundRect(ctx, pillX, pillY, pillW, pillH, 24);
    ctx.fill();

    // Subtle frosted top glass rim inside pill
    ctx.fillStyle = 'rgba(255, 255, 255, 0.07)';
    this.roundRect(ctx, pillX + 3, pillY + 2, pillW - 6, pillH * 0.44, 20);
    ctx.fill();

    const teamHex = team === 'red' ? '#ff4757' : team === 'blue' ? '#2e86ff' : null;
    ctx.strokeStyle = isDowned
      ? isBeingRevived
        ? '#10b981'
        : '#fb7185'
      : isKo
      ? '#ffca3a'
      : isFrozen
      ? '#72efdd'
      : onFireStreak
      ? '#ff9f1c'
      : teamHex ?? 'rgba(255, 255, 255, 0.32)';
    ctx.lineWidth = teamHex || isKo || isFrozen || onFireStreak || isDowned ? 3.6 : 3;
    this.roundRect(ctx, pillX, pillY, pillW, pillH, 24);
    ctx.stroke();

    ctx.fillStyle = teamHex ?? color;
    ctx.beginPath();
    ctx.arc(pillX + 24, pillY + 23, 9.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.2;
    ctx.stroke();

    ctx.font = "800 21px 'Be Vietnam Pro', 'Baloo 2', system-ui, sans-serif";
    ctx.fillStyle = isDowned
      ? isBeingRevived
        ? '#6ee7b7'
        : '#fda4af'
      : isKo
      ? '#ffd166'
      : isFrozen
      ? '#aef7ff'
      : '#ffffff';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const prefix = isDowned
      ? isBeingRevived
        ? '💚 '
        : '🆘 '
      : isKo
      ? '💫 '
      : isFrozen
      ? '❄️ '
      : onFireStreak
      ? '🔥 '
      : '';
    const label = `${prefix}${name}`;
    ctx.fillText(label, pillX + 42, pillY + 24, pillW - 58);

    const barX = pillX + 17;
    const barY = pillY + 44;
    const barW = pillW - 34;
    const barH = 8.5;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.2)';
    this.roundRect(ctx, barX, barY, barW, barH, 4.25);
    ctx.fill();

    const fillW = Math.max(0, barW * barRatio);
    if (fillW > 2) {
      ctx.fillStyle = isDowned
        ? isBeingRevived
          ? '#10b981'
          : '#fb7185'
        : isKo
        ? '#ffbe0b'
        : '#38bdf8';
      this.roundRect(ctx, barX, barY, fillW, barH, 4.25);
      ctx.fill();
    }

    rig.nameTexture.needsUpdate = true;
  }

  private buildUltAura(): THREE.Group {
    const group = new THREE.Group();

    const floorGroup = new THREE.Group();
    floorGroup.position.set(0, -0.488, 0);
    group.add(floorGroup);

    const baseRingMat = new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const baseRingGeo = new THREE.RingGeometry(0.66, 0.94, 36);
    baseRingGeo.rotateX(-Math.PI / 2);
    const baseRing = new THREE.Mesh(baseRingGeo, baseRingMat);
    baseRing.renderOrder = 6;
    floorGroup.add(baseRing);

    const crestMat = new THREE.MeshBasicMaterial({
      color: 0xfff3b0,
      transparent: true,
      opacity: 0.68,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const crestRing = new THREE.Mesh(new THREE.RingGeometry(0.84, 0.98, 6), crestMat);
    crestRing.rotation.x = -Math.PI / 2;
    crestRing.position.y = 0.008;
    crestRing.renderOrder = 7;
    floorGroup.add(crestRing);

    const orbitMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.56,
      depthWrite: false,
    });
    const orbitGeo = new THREE.TorusGeometry(0.74, 0.022, 8, 32);
    const orbitA = new THREE.Mesh(orbitGeo, orbitMat);
    orbitA.position.set(0, 0.16, 0);
    orbitA.renderOrder = 14;
    group.add(orbitA);

    const orbitB = new THREE.Mesh(orbitGeo, orbitMat);
    orbitB.position.set(0, 0.16, 0);
    orbitB.renderOrder = 14;
    group.add(orbitB);

    const pillarMat = new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    });
    const pillarGeo = new THREE.ConeGeometry(0.068, 0.52, 5);
    const pillars: THREE.Mesh[] = [];
    for (let i = 0; i < 6; i++) {
      const p = new THREE.Mesh(pillarGeo, pillarMat);
      p.renderOrder = 13;
      group.add(p);
      pillars.push(p);
    }

    const sparkMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
    });
    const sparkGeo = new THREE.OctahedronGeometry(0.062, 0);
    const sparks: THREE.Mesh[] = [];
    for (let i = 0; i < 8; i++) {
      const sp = new THREE.Mesh(sparkGeo, sparkMat);
      sp.renderOrder = 15;
      group.add(sp);
      sparks.push(sp);
    }

    group.userData = {
      floorGroup,
      crestRing,
      orbitA,
      orbitB,
      pillars,
      sparks,
      baseRingMat,
      crestMat,
      orbitMat,
      pillarMat,
      sparkMat,
    };
    return group;
  }

  private buildReviveHalo(): THREE.Group {
    const group = new THREE.Group();

    // Outer pulsing emerald rescue zone beacon ring
    const outerMat = new THREE.MeshBasicMaterial({
      color: 0x10b981,
      transparent: true,
      opacity: 0.68,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const outerRing = new THREE.Mesh(new THREE.RingGeometry(0.92, 1.04, 40), outerMat);
    outerRing.rotation.x = -Math.PI / 2;
    outerRing.renderOrder = 5;
    group.add(outerRing);

    // Expanding inner emerald healing fill disc scaled by reviveProgress (0..1)
    const fillMat = new THREE.MeshBasicMaterial({
      color: 0x34d399,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const fillDisc = new THREE.Mesh(new THREE.CircleGeometry(0.9, 36), fillMat);
    fillDisc.rotation.x = -Math.PI / 2;
    fillDisc.position.y = -0.003;
    fillDisc.renderOrder = 4;
    group.add(fillDisc);

    // 16 zero-GC radial progress arc blocks lighting up clockwise from 0% to 100%
    const segGeo = new THREE.BoxGeometry(0.24, 0.026, 0.11);
    const arcSegs: THREE.Mesh[] = [];
    const segCount = 16;
    for (let i = 0; i < segCount; i++) {
      const a = (i / segCount) * Math.PI * 2;
      const segMat = new THREE.MeshBasicMaterial({
        color: 0x6ee7b7,
        transparent: true,
        opacity: 0.4,
        depthWrite: false,
      });
      const seg = new THREE.Mesh(segGeo, segMat);
      seg.position.set(Math.sin(a) * 0.78, 0.014, -Math.cos(a) * 0.78);
      seg.rotation.y = -a;
      seg.renderOrder = 6;
      group.add(seg);
      arcSegs.push(seg);
    }

    // 4 floating 3D emerald '+' healing crosses rising around the downed teammate
    const crossMat = new THREE.MeshBasicMaterial({
      color: 0xa7f3d0,
      transparent: true,
      opacity: 0.84,
      depthWrite: false,
    });
    const barHGeo = new THREE.BoxGeometry(0.15, 0.046, 0.042);
    const barVGeo = new THREE.BoxGeometry(0.046, 0.15, 0.042);
    const crosses: THREE.Group[] = [];
    for (let i = 0; i < 4; i++) {
      const cr = new THREE.Group();
      const bh = new THREE.Mesh(barHGeo, crossMat);
      const bv = new THREE.Mesh(barVGeo, crossMat);
      bh.renderOrder = 14;
      bv.renderOrder = 14;
      cr.add(bh, bv);
      group.add(cr);
      crosses.push(cr);
    }

    group.userData = { outerRing, fillDisc, arcSegs, crosses };
    return group;
  }

  private buildExhaustSweat(): THREE.Group {
    const group = new THREE.Group();
    const dropMat = new THREE.MeshPhysicalMaterial({
      color: 0x48cae4,
      emissive: new THREE.Color(0x0077b6),
      emissiveIntensity: 0.25,
      roughness: 0.06,
      metalness: 0.02,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      transparent: true,
      opacity: 0.88,
    });

    // Sculpted teardrop sweat droplet geometry (tapered tip at +Y, plump round base at -Y)
    const dropGeo = new THREE.SphereGeometry(0.038, 12, 10);
    const dPos = dropGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < dPos.count; i++) {
      const vx = dPos.getX(i);
      const vy = dPos.getY(i);
      const vz = dPos.getZ(i);
      const u = (vy / 0.038 + 1) * 0.5;
      const taper = 1 - 0.68 * Math.pow(u, 1.35);
      dPos.setXYZ(i, vx * taper, vy * (u > 0.5 ? 1.45 : 1.0), vz * taper);
    }
    dropGeo.computeVertexNormals();

    for (let i = 0; i < 4; i++) {
      const drop = new THREE.Mesh(dropGeo, dropMat);
      drop.renderOrder = 17;
      group.add(drop);
    }
    return group;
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

  // =========================================================================
  // SEASON 2.0: 3 SCULPTED ~3.5x GIANT BOSS RIGS (MAGMA REX, KRAKEN, MECHA-VOID)
  // =========================================================================

  public createBossRig(bossId: BossId): BossRig {
    const validId: BossId =
      bossId === 'kraken' || bossId === 'mecha_void' ? bossId : 'magma_rex';
    const metaInfo = BOSSES[validId];
    const accentBase = new THREE.Color(metaInfo.accentColor);

    const root = new THREE.Group();
    root.name = `boss_${validId}`;

    // Ground Boss Presence Aura Disc & Counter-Rotating Phase Rings
    const auraGeo = new THREE.RingGeometry(1.45, 2.38, 48);
    auraGeo.rotateX(-Math.PI / 2);
    const auraMat = new THREE.MeshBasicMaterial({
      color: accentBase,
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const auraMesh = new THREE.Mesh(auraGeo, auraMat);
    auraMesh.position.set(0, 0.04, 0);
    auraMesh.renderOrder = 3;
    root.add(auraMesh);

    const ringGroup = new THREE.Group();
    ringGroup.position.set(0, 0.045, 0);
    root.add(ringGroup);

    const innerHexMat = new THREE.MeshBasicMaterial({
      color: accentBase.clone().lerp(new THREE.Color(0xffffff), 0.35),
      transparent: true,
      opacity: 0.56,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const innerHexRing = new THREE.Mesh(new THREE.RingGeometry(1.75, 1.9, 6), innerHexMat);
    innerHexRing.rotation.x = -Math.PI / 2;
    innerHexRing.renderOrder = 4;
    ringGroup.add(innerHexRing);

    const outerRuneMat = new THREE.MeshBasicMaterial({
      color: accentBase,
      transparent: true,
      opacity: 0.48,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const outerRuneRing = new THREE.Mesh(new THREE.RingGeometry(2.38, 2.52, 12), outerRuneMat);
    outerRuneRing.rotation.x = -Math.PI / 2;
    outerRuneRing.position.y = 0.006;
    outerRuneRing.renderOrder = 4;
    ringGroup.add(outerRuneRing);

    const shardMat = new THREE.MeshBasicMaterial({
      color: accentBase.clone().lerp(new THREE.Color(0xfff5cc), 0.45),
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
    });
    const shardGeo = new THREE.OctahedronGeometry(0.14, 0);
    const orbShards: THREE.Mesh[] = [];
    for (let i = 0; i < 6; i++) {
      const sh = new THREE.Mesh(shardGeo, shardMat);
      const a = (i / 6) * Math.PI * 2;
      sh.position.set(Math.cos(a) * 2.18, 0.22, Math.sin(a) * 2.18);
      sh.renderOrder = 8;
      ringGroup.add(sh);
      orbShards.push(sh);
    }

    const bodyPivot = new THREE.Group();
    const headPivot = new THREE.Group();
    const leftArm = new THREE.Group();
    const rightArm = new THREE.Group();
    const tailOrRings = new THREE.Group();
    const tentacles: THREE.Group[] = [];
    root.add(bodyPivot);

    const emissiveTracks: Array<{
      mat: THREE.MeshStandardMaterial;
      p1Hex: number;
      p2Hex: number;
      p3Hex: number;
      baseIntensity: number;
    }> = [];

    let baseBodyY = 1.48;
    let dizzyTopY = 2.65;
    let lowerJaw: THREE.Group | null = null;
    let leftLeg: THREE.Group | null = null;
    let rightLeg: THREE.Group | null = null;
    let tailMid: THREE.Group | null = null;
    let tailTip: THREE.Group | null = null;
    let chestCore: THREE.Object3D | null = null;
    const gyroRings: THREE.Object3D[] = [];
    const pauldrons: THREE.Group[] = [];
    const muzzleCores: THREE.Mesh[] = [];
    let cyclopsEye: THREE.Mesh | null = null;

    if (validId === 'magma_rex') {
      baseBodyY = 1.48;
      dizzyTopY = 1.34;
      const built = this.buildMagmaRexBoss(
        bodyPivot,
        headPivot,
        leftArm,
        rightArm,
        tailOrRings,
        emissiveTracks
      );
      lowerJaw = built.lowerJaw;
      leftLeg = built.leftLeg;
      rightLeg = built.rightLeg;
      tailMid = built.tailMid;
      tailTip = built.tailTip;
      chestCore = built.chestCore;
    } else if (validId === 'kraken') {
      baseBodyY = 1.15;
      dizzyTopY = 2.08;
      const built = this.buildKrakenBoss(
        root,
        bodyPivot,
        headPivot,
        leftArm,
        rightArm,
        tailOrRings,
        tentacles,
        emissiveTracks
      );
      lowerJaw = built.lowerJaw;
      chestCore = built.chestCore;
    } else {
      baseBodyY = 1.62;
      dizzyTopY = 1.46;
      const built = this.buildMechaVoidBoss(
        bodyPivot,
        headPivot,
        leftArm,
        rightArm,
        tailOrRings,
        emissiveTracks,
        gyroRings,
        pauldrons,
        muzzleCores
      );
      leftLeg = built.leftLeg;
      rightLeg = built.rightLeg;
      chestCore = built.chestCore;
      cyclopsEye = built.cyclopsEye;
    }

    bodyPivot.position.y = baseBodyY;

    // Giant Golden Stun Stars above Boss head (visible when boss.action === 'stunned')
    const dizzyGroup = this.buildBossDizzyCrown();
    dizzyGroup.position.set(0, dizzyTopY, 0);
    dizzyGroup.visible = false;
    headPivot.add(dizzyGroup);

    // Enable crisp shadows on all sculpted opaque boss parts
    root.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj !== auraMesh && obj.parent !== ringGroup) {
        const m = obj.material;
        const isUnlit = m instanceof THREE.MeshBasicMaterial;
        if (!isUnlit) {
          obj.castShadow = true;
          obj.receiveShadow = true;
        }
      }
    });

    root.userData.bossMeta = {
      hasInitTransform: false,
      curPos: new THREE.Vector3(),
      curFacing: 0,
      phaseFlashTimer: 0,
      emissiveTracks,
      auraMat,
      innerHexRing,
      outerRuneRing,
      innerHexMat,
      outerRuneMat,
      shardMat,
      orbShards,
      dizzyGroup,
      dizzyTopY,
      lowerJaw,
      leftLeg,
      rightLeg,
      tailMid,
      tailTip,
      chestCore,
      gyroRings,
      pauldrons,
      muzzleCores,
      cyclopsEye,
      baseBodyY,
      curBodyY: baseBodyY,
      curBodyRotX: 0,
      curBodyRotY: 0,
      curBodyRotZ: 0,
      curHeadRotX: 0,
      curHeadRotY: 0,
      curHeadRotZ: 0,
      curJawOpen: 0.08,
      curLArmX: 0,
      curLArmZ: 0,
      curRArmX: 0,
      curRArmZ: 0,
      curLLegX: 0,
      curRLegX: 0,
    };

    return {
      id: validId,
      root,
      bodyPivot,
      headPivot,
      leftArm,
      rightArm,
      tailOrRings,
      tentacles,
      auraMesh,
      ringGroup,
      curPhase: 1,
      phaseTime: 0,
    };
  }

  public updateBossRig(rig: BossRig, boss: BossSnapshot, dt: number): void {
    const safeDt = Math.min(Math.max(dt, 1 / 240), 0.1);
    rig.phaseTime += safeDt;
    const t = rig.phaseTime;

    const meta = rig.root.userData.bossMeta as {
      hasInitTransform: boolean;
      curPos: THREE.Vector3;
      curFacing: number;
      phaseFlashTimer: number;
      emissiveTracks: Array<{
        mat: THREE.MeshStandardMaterial;
        p1Hex: number;
        p2Hex: number;
        p3Hex: number;
        baseIntensity: number;
      }>;
      auraMat: THREE.MeshBasicMaterial;
      innerHexRing: THREE.Mesh;
      outerRuneRing: THREE.Mesh;
      innerHexMat: THREE.MeshBasicMaterial;
      outerRuneMat: THREE.MeshBasicMaterial;
      shardMat: THREE.MeshBasicMaterial;
      orbShards: THREE.Mesh[];
      dizzyGroup: THREE.Group;
      dizzyTopY: number;
      lowerJaw: THREE.Group | null;
      leftLeg: THREE.Group | null;
      rightLeg: THREE.Group | null;
      tailMid: THREE.Group | null;
      tailTip: THREE.Group | null;
      chestCore: THREE.Object3D | null;
      gyroRings: THREE.Object3D[];
      pauldrons: THREE.Group[];
      muzzleCores: THREE.Mesh[];
      cyclopsEye: THREE.Mesh | null;
      baseBodyY: number;
      curBodyY: number;
      curBodyRotX: number;
      curBodyRotY: number;
      curBodyRotZ: number;
      curHeadRotX: number;
      curHeadRotY: number;
      curHeadRotZ: number;
      curJawOpen: number;
      curLArmX: number;
      curLArmZ: number;
      curRArmX: number;
      curRArmZ: number;
      curLLegX: number;
      curRLegX: number;
    };

    // Smooth transform & shortest-angle facing interpolation
    if (
      !meta.hasInitTransform ||
      Math.hypot(boss.x - meta.curPos.x, boss.y - meta.curPos.y, boss.z - meta.curPos.z) > 6.0
    ) {
      meta.hasInitTransform = true;
      meta.curPos.set(boss.x, boss.y, boss.z);
      meta.curFacing = boss.facing;
    } else {
      const alpha = 1 - Math.exp(-18 * safeDt);
      meta.curPos.x += (boss.x - meta.curPos.x) * alpha;
      meta.curPos.y += (boss.y - meta.curPos.y) * alpha;
      meta.curPos.z += (boss.z - meta.curPos.z) * alpha;
      let diff = (boss.facing - meta.curFacing) % (Math.PI * 2);
      if (diff > Math.PI) diff -= Math.PI * 2;
      if (diff < -Math.PI) diff += Math.PI * 2;
      meta.curFacing += diff * alpha;
    }

    rig.root.position.copy(meta.curPos);
    rig.root.rotation.y = meta.curFacing;

    // Keep ground aura disc & phase rings flush with arena surface
    const floorLocalY =
      rig.id === 'magma_rex'
        ? 0.04
        : meta.curPos.y > 0.12 && meta.curPos.y < 1.6
        ? -meta.curPos.y + 0.04
        : 0.04;
    rig.auraMesh.position.y = floorLocalY;
    rig.ringGroup.position.y = floorLocalY + 0.005;

    // Phase escalation detection (1 -> 2 -> 3)
    if (boss.phase !== rig.curPhase) {
      rig.curPhase = boss.phase;
      meta.phaseFlashTimer = 0.65;
    }
    if (meta.phaseFlashTimer > 0) {
      meta.phaseFlashTimer = Math.max(0, meta.phaseFlashTimer - safeDt);
    }

    const phase = rig.curPhase;
    const isStunned = boss.action === 'stunned' || boss.stunnedTimer > 0.05;
    const isDefeated = boss.action === 'defeated' || boss.hp <= 0;
    const isTelegraph = boss.action === 'telegraph';
    const isSlam = boss.action === 'slam';
    const isLaser = boss.action === 'laser';
    const isRoar = boss.action === 'roar';

    // Update phase-reactive emissives (bloom-safe intensities 0.15..0.92)
    const phaseBoost = phase === 3 ? 1.38 : phase === 2 ? 1.18 : 1.0;
    const flashBoost = meta.phaseFlashTimer > 0 ? (meta.phaseFlashTimer / 0.65) * 0.35 : 0;
    const actionGlow = isDefeated
      ? 0.16
      : isStunned
      ? 0.38 + Math.sin(t * 14) * 0.1
      : isTelegraph || isLaser
      ? 1.24 + Math.sin(t * 26) * 0.16
      : isRoar || isSlam
      ? 1.2
      : 0.92 + Math.sin(t * (3.5 + phase)) * 0.12;

    for (const tr of meta.emissiveTracks) {
      const targetHex = phase === 3 ? tr.p3Hex : phase === 2 ? tr.p2Hex : tr.p1Hex;
      tr.mat.emissive.setHex(targetHex);
      tr.mat.emissiveIntensity = Math.min(
        0.95,
        tr.baseIntensity * phaseBoost * actionGlow + flashBoost
      );
    }

    // Ground Aura & Ring animations
    const ringSpin = isDefeated ? 0.15 : isStunned ? 0.45 : (1.1 + phase * 0.75) * (isTelegraph ? 2.1 : 1);
    meta.innerHexRing.rotation.z = t * ringSpin;
    meta.outerRuneRing.rotation.z = -t * ringSpin * 0.72;
    const auraPulse = isDefeated ? 0.55 : 1 + Math.sin(t * (4 + phase * 2)) * 0.07;
    rig.auraMesh.scale.set(auraPulse, auraPulse, 1);
    const ringExpand = isRoar ? 1.22 + Math.sin(t * 18) * 0.08 : isSlam ? 1.16 : 1.0;
    rig.ringGroup.scale.set(ringExpand, 1, ringExpand);
    meta.auraMat.opacity = isDefeated ? 0.12 : 0.34 + phase * 0.07 + Math.sin(t * 6) * 0.06;
    meta.innerHexMat.opacity = isDefeated ? 0.1 : 0.48 + phase * 0.08;
    meta.outerRuneMat.opacity = isDefeated ? 0.08 : 0.42 + phase * 0.08;

    for (let i = 0; i < meta.orbShards.length; i++) {
      const sh = meta.orbShards[i];
      const a = (i / meta.orbShards.length) * Math.PI * 2 + t * ringSpin * 1.15;
      const r = 2.18 + Math.sin(t * 5 + i) * 0.12;
      const lift = isDefeated ? 0.05 : 0.22 + Math.sin(t * 4.5 + i * 1.1) * 0.14 + (phase - 1) * 0.08;
      sh.position.set(Math.cos(a) * r, lift, Math.sin(a) * r);
      sh.rotation.set(t * 4 + i, a, t * 3);
    }

    // Stunned dizzy crown
    meta.dizzyGroup.visible = isStunned && !isDefeated;
    if (meta.dizzyGroup.visible) {
      meta.dizzyGroup.rotation.y = t * 4.8;
      meta.dizzyGroup.position.y = meta.dizzyTopY + Math.sin(t * 7) * 0.08;
    }

    // Pose targets per Boss species & action
    let bodyY = meta.baseBodyY;
    let bodyRotX = 0;
    let bodyRotY = 0;
    let bodyRotZ = 0;
    let headRotX = 0;
    let headRotY = 0;
    let headRotZ = 0;
    let jawOpen = 0.08;
    let lArmX = -0.35;
    let lArmZ = 0.28;
    let rArmX = -0.35;
    let rArmZ = -0.28;
    let lLegX = 0;
    let rLegX = 0;

    if (isDefeated) {
      // Dramatic Titan Collapse!
      bodyY = meta.baseBodyY - 0.74;
      bodyRotX = 0.78;
      bodyRotZ = 0.22;
      headRotX = 0.42;
      headRotZ = -0.25;
      jawOpen = 0.45;
      lArmX = -0.95;
      rArmX = -0.95;
      lArmZ = 0.85;
      rArmZ = -0.85;
      lLegX = -0.95;
      rLegX = -0.78;
    } else if (isStunned) {
      // Slumped vulnerable figure-8 dizzy wobble!
      const sway = Math.sin(t * 4.2);
      const nod = Math.cos(t * 3.4);
      bodyY = meta.baseBodyY - 0.44 + Math.sin(t * 5) * 0.04;
      bodyRotX = 0.42 + nod * 0.08;
      bodyRotZ = sway * 0.14;
      headRotX = 0.36 + Math.sin(t * 6.5) * 0.12;
      headRotY = sway * 0.28;
      headRotZ = nod * 0.2;
      jawOpen = 0.38 + Math.sin(t * 7) * 0.1;
      lArmX = 0.18 + Math.sin(t * 5) * 0.12;
      rArmX = 0.18 - Math.sin(t * 5) * 0.12;
      lArmZ = 0.42;
      rArmZ = -0.42;
      lLegX = -0.56;
      rLegX = -0.52;
    } else if (isTelegraph) {
      // High-tension menacing wind-up!
      const tremor = Math.sin(t * 38) * 0.032;
      if (rig.id === 'magma_rex') {
        bodyY = meta.baseBodyY + 0.24;
        bodyRotX = -0.34 + tremor;
        headRotX = -0.36;
        headRotZ = tremor * 1.4;
        jawOpen = 0.78 + Math.sin(t * 28) * 0.12;
        lArmX = -2.05 + tremor;
        rArmX = -2.05 - tremor;
        lArmZ = 0.56;
        rArmZ = -0.56;
        lLegX = -0.22;
        rLegX = 0.22;
      } else if (rig.id === 'kraken') {
        bodyY = meta.baseBodyY + 0.32 + Math.sin(t * 16) * 0.05;
        bodyRotX = -0.18 + tremor;
        headRotX = -0.22;
        jawOpen = 0.72;
        lArmX = -2.2 + tremor;
        rArmX = -2.2 - tremor;
        lArmZ = 0.72;
        rArmZ = -0.72;
      } else {
        // Mecha-Void charging orbital black-hole / twin plasma cannons
        bodyY = meta.baseBodyY + 0.28 + Math.sin(t * 14) * 0.04;
        bodyRotX = -0.12 + tremor * 0.6;
        headRotX = 0.06;
        lArmX = -1.48 + tremor;
        rArmX = -1.48 - tremor;
        lArmZ = 0.14;
        rArmZ = -0.14;
      }
    } else if (isSlam) {
      // Colossal earth-shattering ground smash!
      const recoil = Math.sin(t * 22) * 0.04;
      bodyY = meta.baseBodyY - 0.3 + Math.abs(recoil);
      bodyRotX = 0.52;
      headRotX = -0.18;
      jawOpen = 0.85;
      lArmX = -0.45;
      rArmX = -0.45;
      lArmZ = 0.18;
      rArmZ = -0.18;
      lLegX = -0.42;
      rLegX = -0.42;
    } else if (isLaser) {
      // Twin-cannon locked plasma beam / molten breath barrage!
      const recoil = Math.sin(t * 46) * 0.025;
      if (rig.id === 'mecha_void') {
        bodyY = meta.baseBodyY + 0.08;
        bodyRotX = 0.1 + recoil;
        headRotX = -0.05;
        lArmX = -1.56 + recoil * 1.4;
        rArmX = -1.56 - recoil * 1.4;
        lArmZ = 0.08;
        rArmZ = -0.08;
        lLegX = -0.18;
        rLegX = 0.22;
      } else {
        bodyY = meta.baseBodyY - 0.06;
        bodyRotX = 0.34 + recoil;
        headRotX = -0.26;
        jawOpen = 0.96;
        lArmX = -0.65;
        rArmX = -0.65;
        lArmZ = 0.68;
        rArmZ = -0.68;
      }
    } else if (isRoar) {
      // Arena-shaking phase bellow!
      const vib = Math.sin(t * 44) * 0.045;
      bodyY = meta.baseBodyY + 0.14;
      bodyRotX = -0.28 + vib;
      headRotX = -0.54 + vib * 1.2;
      headRotZ = Math.cos(t * 36) * 0.06;
      jawOpen = 1.0;
      lArmX = -0.82;
      rArmX = -0.82;
      lArmZ = 0.96;
      rArmZ = -0.96;
      lLegX = -0.16;
      rLegX = 0.16;
    } else {
      // Menacing Titan Idle Breathing & Predator Stalk
      const speedMult = 1 + (phase - 1) * 0.25;
      const breathe = Math.sin(t * 2.4 * speedMult);
      const scan = Math.sin(t * 1.35 * speedMult);
      bodyY = meta.baseBodyY + breathe * (rig.id === 'mecha_void' ? 0.11 : 0.07);
      bodyRotX = breathe * 0.04;
      bodyRotY = scan * 0.08;
      headRotX = -breathe * 0.05;
      headRotY = scan * 0.18;
      headRotZ = Math.cos(t * 1.8) * 0.04;
      jawOpen = 0.12 + Math.max(0, breathe) * 0.12;
      lArmX = -0.44 + breathe * 0.12;
      rArmX = -0.44 - breathe * 0.12;
      lArmZ = 0.32 + Math.abs(breathe) * 0.06;
      rArmZ = -0.32 - Math.abs(breathe) * 0.06;
      lLegX = Math.sin(t * 2.4) * 0.06;
      rLegX = -Math.sin(t * 2.4) * 0.06;
    }

    const poseSpeed = isSlam || isLaser ? 22 : isTelegraph || isRoar ? 15 : 10;
    meta.curBodyY = dampVal(meta.curBodyY, bodyY, poseSpeed, safeDt);
    meta.curBodyRotX = dampVal(meta.curBodyRotX, bodyRotX, poseSpeed, safeDt);
    meta.curBodyRotY = dampVal(meta.curBodyRotY, bodyRotY, poseSpeed, safeDt);
    meta.curBodyRotZ = dampVal(meta.curBodyRotZ, bodyRotZ, poseSpeed, safeDt);
    meta.curHeadRotX = dampVal(meta.curHeadRotX, headRotX, poseSpeed, safeDt);
    meta.curHeadRotY = dampVal(meta.curHeadRotY, headRotY, poseSpeed, safeDt);
    meta.curHeadRotZ = dampVal(meta.curHeadRotZ, headRotZ, poseSpeed, safeDt);
    meta.curJawOpen = dampVal(meta.curJawOpen, jawOpen, 18, safeDt);
    meta.curLArmX = dampVal(meta.curLArmX, lArmX, poseSpeed, safeDt);
    meta.curLArmZ = dampVal(meta.curLArmZ, lArmZ, poseSpeed, safeDt);
    meta.curRArmX = dampVal(meta.curRArmX, rArmX, poseSpeed, safeDt);
    meta.curRArmZ = dampVal(meta.curRArmZ, rArmZ, poseSpeed, safeDt);
    meta.curLLegX = dampVal(meta.curLLegX, lLegX, poseSpeed, safeDt);
    meta.curRLegX = dampVal(meta.curRLegX, rLegX, poseSpeed, safeDt);

    rig.bodyPivot.position.y = meta.curBodyY;
    rig.bodyPivot.rotation.set(meta.curBodyRotX, meta.curBodyRotY, meta.curBodyRotZ);
    rig.headPivot.rotation.set(meta.curHeadRotX, meta.curHeadRotY, meta.curHeadRotZ);
    rig.leftArm.rotation.set(meta.curLArmX, 0, meta.curLArmZ);
    rig.rightArm.rotation.set(meta.curRArmX, 0, meta.curRArmZ);

    if (meta.leftLeg && meta.rightLeg) {
      meta.leftLeg.rotation.x = meta.curLLegX;
      meta.rightLeg.rotation.x = meta.curRLegX;
    }
    if (meta.lowerJaw) {
      meta.lowerJaw.rotation.x = meta.curJawOpen * 0.68;
    }
    if (meta.chestCore) {
      const corePulse =
        isDefeated
          ? 0.82
          : 1 + Math.sin(t * (5 + phase * 3 + (isTelegraph || isLaser ? 12 : 0))) * 0.09;
      meta.chestCore.scale.setScalar(corePulse);
    }

    // Species-specific secondary articulation:
    if (rig.id === 'magma_rex') {
      // S-curve wagging armored volcanic tail
      const wagRate = isDefeated ? 0.5 : isStunned ? 1.8 : 3.4 + phase * 0.9;
      const wagAmp = isDefeated ? 0.05 : isRoar || isTelegraph ? 0.48 : 0.32;
      const w0 = Math.sin(t * wagRate) * wagAmp;
      const w1 = Math.sin(t * wagRate - 0.65) * wagAmp * 1.15;
      const w2 = Math.sin(t * wagRate - 1.3) * wagAmp * 1.25;
      rig.tailOrRings.rotation.set(isSlam ? 0.28 : -0.14, w0, 0);
      if (meta.tailMid) meta.tailMid.rotation.set(0.08, w1, 0);
      if (meta.tailTip) meta.tailTip.rotation.set(0.06, w2, 0);
    } else if (rig.id === 'kraken') {
      // Mantle stabilizer fin undulation + 6 articulated 3-segment tentacles!
      rig.tailOrRings.rotation.y = Math.sin(t * 2.2) * 0.16;
      rig.tailOrRings.rotation.z = Math.cos(t * 2.8) * 0.08;

      for (let i = 0; i < rig.tentacles.length; i++) {
        const tent = rig.tentacles[i];
        const tData = tent.userData as {
          baseAngle: number;
          midPivot: THREE.Group;
          tipPivot: THREE.Group;
        };
        const ph = t * (2.8 + phase * 0.55) + i * 1.05;

        let targetBaseX = 0.25 + Math.sin(ph) * 0.22;
        let targetMidX = -0.35 + Math.sin(ph - 0.8) * 0.34;
        let targetTipX = -0.42 + Math.sin(ph - 1.6) * 0.44;
        let targetSwayY = Math.cos(ph * 0.75) * 0.24;

        if (isDefeated) {
          targetBaseX = 0.96;
          targetMidX = 0.12;
          targetTipX = 0.08;
          targetSwayY = 0;
        } else if (isStunned) {
          targetBaseX = 0.84 + Math.sin(t * 6 + i) * 0.06;
          targetMidX = 0.08 + Math.cos(t * 7 + i) * 0.08;
          targetTipX = 0.1 + Math.sin(t * 8 + i) * 0.1;
          targetSwayY = Math.sin(t * 3 + i) * 0.08;
        } else if (isTelegraph) {
          // All 6 tentacles rear HIGH UP into the sky curling menacingly!
          const vib = Math.sin(t * 30 + i) * 0.06;
          targetBaseX = -1.05 + vib;
          targetMidX = -0.58 + vib;
          targetTipX = 0.65;
          targetSwayY = Math.sin(t * 8 + i) * 0.12;
        } else if (isSlam) {
          // Whip downward onto the ship decks!
          targetBaseX = 0.92;
          targetMidX = 0.22;
          targetTipX = -0.18;
          targetSwayY = 0;
        } else if (isRoar) {
          targetBaseX = -0.52 + Math.sin(t * 18 + i) * 0.18;
          targetMidX = -0.36;
          targetTipX = -0.45;
          targetSwayY = Math.cos(t * 12 + i) * 0.26;
        }

        const tSpeed = isSlam ? 24 : isTelegraph ? 14 : 9;
        tent.rotation.y = tData.baseAngle + dampVal(tent.rotation.y - tData.baseAngle, targetSwayY, tSpeed, safeDt);
        tent.rotation.x = dampVal(tent.rotation.x, targetBaseX, tSpeed, safeDt);
        tData.midPivot.rotation.x = dampVal(tData.midPivot.rotation.x, targetMidX, tSpeed, safeDt);
        tData.tipPivot.rotation.x = dampVal(tData.tipPivot.rotation.x, targetTipX, tSpeed, safeDt);
      }
    } else {
      // Mecha-Void: rotating black-hole singularity gyro rings, floating pauldrons, cyclops optic & cannon muzzles!
      const coreRpm = isDefeated
        ? 0.2
        : isStunned
        ? 0.7
        : (2.4 + phase * 1.4) * (isLaser || isTelegraph ? 2.4 : 1);
      if (meta.gyroRings.length >= 3) {
        meta.gyroRings[0].rotation.z += safeDt * coreRpm * 2.2;
        meta.gyroRings[0].rotation.x = Math.sin(t * 2.5) * 0.45;
        meta.gyroRings[1].rotation.y += safeDt * coreRpm * 2.8;
        meta.gyroRings[1].rotation.z = Math.cos(t * 2.1) * 0.52;
        meta.gyroRings[2].rotation.z -= safeDt * coreRpm * 1.4;
      }
      for (let i = 0; i < meta.pauldrons.length; i++) {
        const p = meta.pauldrons[i];
        const side = i === 0 ? -1 : 1;
        const flare = isTelegraph || isLaser || isRoar ? 0.24 : 0;
        p.position.y = 0.92 + flare * 0.55 + Math.sin(t * 3.8 + i * Math.PI) * 0.08;
        p.rotation.z = side * (-0.28 - flare - Math.sin(t * 3.2) * 0.06);
      }
      if (meta.cyclopsEye) {
        const scanX =
          isLaser || isTelegraph
            ? 0
            : isStunned
            ? Math.sin(t * 14) * 0.22
            : Math.sin(t * 2.1) * 0.18;
        meta.cyclopsEye.position.x = scanX;
        const eyeMat = meta.cyclopsEye.material as THREE.MeshStandardMaterial;
        const hotAlert = isTelegraph || isLaser || isRoar || phase === 3;
        eyeMat.color.setHex(hotAlert ? 0xff2a5f : 0x00f0ff);
        eyeMat.emissive.setHex(hotAlert ? 0xff0044 : 0x00b4d8);
        eyeMat.emissiveIntensity = isDefeated ? 0.1 : hotAlert ? 0.88 : 0.65;
      }
      for (const muz of meta.muzzleCores) {
        const chargeScale =
          isLaser
            ? 1.42 + Math.sin(t * 42) * 0.2
            : isTelegraph
            ? 1.15 + Math.sin(t * 28) * 0.22
            : 0.78 + Math.sin(t * 5) * 0.08;
        muz.scale.setScalar(isDefeated ? 0.3 : chargeScale);
      }
    }
  }

  public disposeBossRig(rig: BossRig): void {
    disposeRigHierarchy(rig.root);
    rig.tentacles.length = 0;
  }

  private buildBossDizzyCrown(): THREE.Group {
    const group = new THREE.Group();
    const starMat = new THREE.MeshStandardMaterial({
      color: 0xffe066,
      emissive: 0xd97706,
      emissiveIntensity: 0.52,
      roughness: 0.24,
      metalness: 0.45,
    });
    const halo = new THREE.Mesh(
      new THREE.TorusGeometry(0.92, 0.036, 8, 32),
      new THREE.MeshBasicMaterial({
        color: 0xfff3b0,
        transparent: true,
        opacity: 0.62,
        depthWrite: false,
      })
    );
    halo.rotation.x = Math.PI / 2;
    group.add(halo);

    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.18, 0), starMat);
      star.position.set(Math.cos(a) * 0.92, (i % 2) * 0.08, Math.sin(a) * 0.92);
      group.add(star);
    }
    return group;
  }

  private buildMagmaRexBoss(
    bodyPivot: THREE.Group,
    headPivot: THREE.Group,
    leftArm: THREE.Group,
    rightArm: THREE.Group,
    tailOrRings: THREE.Group,
    emissiveTracks: Array<{
      mat: THREE.MeshStandardMaterial;
      p1Hex: number;
      p2Hex: number;
      p3Hex: number;
      baseIntensity: number;
    }>
  ): {
    lowerJaw: THREE.Group;
    leftLeg: THREE.Group;
    rightLeg: THREE.Group;
    tailMid: THREE.Group;
    tailTip: THREE.Group;
    chestCore: THREE.Object3D;
  } {
    // Cracked magma-veined volcanic basalt obsidian-charcoal armor scales
    const hideMat = makePbrMaterial('carvedVolcanicBasalt', {
      color: 0x28212e,
      repeatX: 3.5,
      repeatY: 3.5,
      normalStrength: 1.15,
      roughness: 0.78,
      metalness: 0.1,
    });
    const bellyMat = makePbrMaterial('carvedVolcanicBasalt', {
      color: 0x5c2026,
      repeatX: 2.5,
      repeatY: 2.5,
      normalStrength: 0.95,
      roughness: 0.72,
      metalness: 0.08,
    });
    const armorMat = makePbrMaterial('carvedVolcanicBasalt', {
      color: 0x18141d,
      repeatX: 2,
      repeatY: 2,
      normalStrength: 1.25,
      roughness: 0.48,
      metalness: 0.36,
      clearcoat: 0.22,
    });
    // Weathered longitudinally-ridged horn keratin
    const hornMat = makePbrMaterial('agedOakPlanks', {
      color: 0xe2d5c1,
      repeatX: 1,
      repeatY: 3,
      normalStrength: 0.78,
      roughness: 0.42,
      metalness: 0.06,
      clearcoat: 0.28,
      clearcoatRoughness: 0.32,
    });
    const charredTipMat = makePbrMaterial('carvedVolcanicBasalt', {
      color: 0x2b2226,
      repeatX: 1,
      repeatY: 2,
      roughness: 0.55,
      metalness: 0.18,
    });
    const magmaMat = new THREE.MeshStandardMaterial({
      color: 0xff6d24,
      emissive: 0xff3d00,
      emissiveIntensity: 0.62,
      roughness: 0.28,
      metalness: 0.08,
    });
    emissiveTracks.push({
      mat: magmaMat,
      p1Hex: 0xff3d00,
      p2Hex: 0xff6d00,
      p3Hex: 0xffab00,
      baseIntensity: 0.62,
    });

    const spineGlowMat = new THREE.MeshStandardMaterial({
      color: 0xff5722,
      emissive: 0xe63900,
      emissiveIntensity: 0.56,
      roughness: 0.3,
      metalness: 0.1,
    });
    emissiveTracks.push({
      mat: spineGlowMat,
      p1Hex: 0xe63900,
      p2Hex: 0xff5400,
      p3Hex: 0xff9e00,
      baseIntensity: 0.56,
    });

    // Helper: builds a curved serrated talon claw with obsidian root sheath, ridged keratin blade & inner serration barbs
    const createSerratedClaw = (scale = 1): THREE.Group => {
      const clawGrp = new THREE.Group();
      const sheath = new THREE.Mesh(
        new THREE.CylinderGeometry(0.062 * scale, 0.078 * scale, 0.11 * scale, 8),
        charredTipMat
      );
      clawGrp.add(sheath);

      const blade = new THREE.Mesh(
        new THREE.ConeGeometry(0.068 * scale, 0.28 * scale, 9),
        hornMat
      );
      blade.scale.set(0.76, 1, 1.15);
      blade.position.set(0, 0.16 * scale, 0.024 * scale);
      blade.rotation.x = 0.24;
      clawGrp.add(blade);

      // Inner serration barbs along underside of talon
      for (let b = 0; b < 2; b++) {
        const barb = new THREE.Mesh(
          new THREE.ConeGeometry(0.022 * scale, 0.075 * scale, 5),
          hornMat
        );
        barb.position.set(0, (0.09 + b * 0.075) * scale, -0.032 * scale);
        barb.rotation.x = -0.75;
        clawGrp.add(barb);
      }
      return clawGrp;
    };

    // Colossal volcanic basalt-hide torso + overlapping dorsal osteoderm armor scales
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.88, 0.85, 16, 26), hideMat);
    torso.rotation.x = 0.16;
    bodyPivot.add(torso);

    const chestPlate = new THREE.Mesh(new THREE.SphereGeometry(0.76, 22, 18), bellyMat);
    chestPlate.scale.set(0.86, 1.08, 0.56);
    chestPlate.position.set(0, 0.04, 0.56);
    chestPlate.rotation.x = 0.14;
    bodyPivot.add(chestPlate);

    // Pulsing Lava Chest Reactor & Magma Rib Fissures
    const chestCore = new THREE.Group();
    chestCore.position.set(0, 0.18, 0.84);
    const bezel = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.078, 10, 22), armorMat);
    const heart = new THREE.Mesh(new THREE.IcosahedronGeometry(0.28, 1), magmaMat);
    heart.scale.set(1.0, 1.15, 0.65);
    chestCore.add(bezel, heart);
    bodyPivot.add(chestCore);

    for (const side of [-1, 1]) {
      for (let r = 0; r < 2; r++) {
        const vein = new THREE.Mesh(new THREE.CapsuleGeometry(0.042, 0.34, 6, 10), magmaMat);
        vein.position.set(side * (0.44 + r * 0.06), 0.34 - r * 0.32, 0.72 - r * 0.06);
        vein.rotation.z = side * (0.65 + r * 0.2);
        vein.rotation.x = 0.25;
        bodyPivot.add(vein);
      }
    }

    // 5 Basalt-Framed Glowing Molten Dorsal Spine Plates along back
    for (let i = 0; i < 5; i++) {
      const u = i / 4;
      const py = 0.86 - u * 1.18;
      const pz = -0.58 - Math.sin(u * Math.PI) * 0.28;
      const osteo = new THREE.Mesh(new THREE.DodecahedronGeometry(0.24 - u * 0.04, 0), armorMat);
      osteo.scale.set(1.35, 0.55, 1.1);
      osteo.position.set(0, py, pz + 0.08);
      bodyPivot.add(osteo);

      const plate = new THREE.Mesh(
        new THREE.ConeGeometry(0.19 - u * 0.04, 0.54 - u * 0.1, 6),
        spineGlowMat
      );
      plate.scale.set(0.55, 1, 1.25);
      plate.position.set(0, py, pz);
      plate.rotation.x = -1.18 - u * 0.28;
      bodyPivot.add(plate);
    }

    // Heavy Stomping Volcanic Legs with Serrated Talons
    const buildLeg = (side: number): THREE.Group => {
      const leg = new THREE.Group();
      leg.position.set(side * 0.64, -0.44, 0.04);

      const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.36, 0.42, 10, 16), hideMat);
      thigh.position.set(0, -0.28, 0.04);
      thigh.rotation.x = -0.18;
      leg.add(thigh);

      const kneeBand = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.055, 8, 16), magmaMat);
      kneeBand.rotation.x = Math.PI / 2;
      kneeBand.position.set(0, -0.56, 0.08);
      leg.add(kneeBand);

      const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.35, 0.48, 14), armorMat);
      shin.position.set(0, -0.78, 0.04);
      leg.add(shin);

      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.22, 0.78), armorMat);
      foot.position.set(0, -0.95, 0.16);
      leg.add(foot);

      for (let c = -1; c <= 1; c++) {
        const claw = createSerratedClaw(1.12);
        claw.rotation.x = Math.PI * 0.46;
        claw.rotation.y = -c * 0.14;
        claw.position.set(c * 0.19, -0.95, 0.56);
        leg.add(claw);
      }

      bodyPivot.add(leg);
      return leg;
    };
    const leftLeg = buildLeg(-1);
    const rightLeg = buildLeg(1);

    // Muscular Clawed Brawler Arms with Basalt Scale Pauldrons & Serrated Claws
    const buildArm = (armGroup: THREE.Group, side: number): void => {
      armGroup.position.set(side * 0.92, 0.46, 0.32);

      const pauldron = new THREE.Mesh(new THREE.DodecahedronGeometry(0.4, 1), armorMat);
      pauldron.scale.set(1.12, 0.86, 1.05);
      armGroup.add(pauldron);

      const shoulderSpike = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.4, 6), spineGlowMat);
      shoulderSpike.position.set(side * 0.26, 0.25, 0);
      shoulderSpike.rotation.z = -side * 0.65;
      armGroup.add(shoulderSpike);

      const forearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 0.56, 10, 14), hideMat);
      forearm.position.set(side * 0.12, -0.44, 0.24);
      forearm.rotation.x = 0.55;
      armGroup.add(forearm);

      const wristGlow = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.045, 8, 14), magmaMat);
      wristGlow.position.set(side * 0.12, -0.62, 0.36);
      wristGlow.rotation.x = Math.PI * 0.35;
      armGroup.add(wristGlow);

      for (let c = -1; c <= 1; c++) {
        const claw = createSerratedClaw(0.95);
        claw.position.set(side * 0.12 + c * 0.115, -0.74, 0.48);
        claw.rotation.x = 0.92;
        claw.rotation.z = -c * 0.15;
        armGroup.add(claw);
      }

      bodyPivot.add(armGroup);
    };
    buildArm(leftArm, -1);
    buildArm(rightArm, 1);

    // 3-Segment Articulated Armored Volcanic Tail + Magma Mace
    tailOrRings.position.set(0, -0.36, -0.68);
    bodyPivot.add(tailOrRings);

    const seg1 = new THREE.Mesh(new THREE.CapsuleGeometry(0.46, 0.65, 10, 14), hideMat);
    seg1.rotation.x = -Math.PI * 0.44;
    seg1.position.set(0, -0.06, -0.48);
    tailOrRings.add(seg1);

    const tailSpike1 = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.36, 5), spineGlowMat);
    tailSpike1.position.set(0, 0.34, -0.48);
    tailSpike1.rotation.x = -0.35;
    tailOrRings.add(tailSpike1);

    const tailMid = new THREE.Group();
    tailMid.position.set(0, -0.12, -0.96);
    tailOrRings.add(tailMid);

    const seg2 = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 0.62, 10, 14), hideMat);
    seg2.rotation.x = -Math.PI * 0.47;
    seg2.position.set(0, -0.02, -0.42);
    tailMid.add(seg2);

    const tailSpike2 = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.3, 5), spineGlowMat);
    tailSpike2.position.set(0, 0.25, -0.42);
    tailSpike2.rotation.x = -0.35;
    tailMid.add(tailSpike2);

    const tailTip = new THREE.Group();
    tailTip.position.set(0, -0.04, -0.86);
    tailMid.add(tailTip);

    const seg3 = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.48, 8, 12), armorMat);
    seg3.rotation.x = -Math.PI * 0.5;
    seg3.position.set(0, 0, -0.32);
    tailTip.add(seg3);

    const maceClub = new THREE.Mesh(new THREE.DodecahedronGeometry(0.34, 0), magmaMat);
    maceClub.position.set(0, 0.02, -0.68);
    tailTip.add(maceClub);

    // Towering Horned Volcanic T-Rex Head + Weathered Keratin Bull Horns + Hinged Snapping Jaw
    headPivot.position.set(0, 1.18, 0.38);
    bodyPivot.add(headPivot);

    const cranium = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.88, 1.12), hideMat);
    cranium.position.set(0, 0.36, 0.08);
    headPivot.add(cranium);

    const upperSnout = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.58, 1.05), hideMat);
    upperSnout.position.set(0, 0.26, 0.92);
    headPivot.add(upperSnout);

    const snoutArmorCrest = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.14, 0.88), armorMat);
    snoutArmorCrest.position.set(0, 0.56, 0.86);
    headPivot.add(snoutArmorCrest);

    const nasalHorn = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.38, 8), hornMat);
    nasalHorn.position.set(0, 0.68, 1.18);
    nasalHorn.rotation.x = 0.22;
    headPivot.add(nasalHorn);

    const eyeLensMat = acrylicMat('#ffb703', 0.02);
    const pupilMat = acrylicMat('#140c14', 0.02);
    const glintMat = new THREE.MeshBasicMaterial({ color: 0xffffff });

    for (const side of [-1, 1]) {
      const brow = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.18, 0.62), armorMat);
      brow.position.set(side * 0.54, 0.64, 0.38);
      brow.rotation.z = -side * 0.28;
      brow.rotation.y = side * 0.15;
      headPivot.add(brow);

      // Multi-stage weathered keratin bull horn: basalt boss ring + curved keratin shaft + charred tip
      const hornGroup = new THREE.Group();
      hornGroup.position.set(side * 0.56, 0.72, -0.04);
      hornGroup.rotation.z = -side * 0.46;
      hornGroup.rotation.x = -0.32;

      const hornCollar = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.045, 8, 14), armorMat);
      hornCollar.rotation.x = Math.PI / 2;
      hornGroup.add(hornCollar);

      const hornShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.18, 0.42, 12), hornMat);
      hornShaft.position.y = 0.21;
      hornGroup.add(hornShaft);

      for (let r = 0; r < 3; r++) {
        const ridge = new THREE.Mesh(
          new THREE.TorusGeometry(0.16 - r * 0.022, 0.018, 6, 14),
          hornMat
        );
        ridge.rotation.x = Math.PI / 2;
        ridge.position.y = 0.08 + r * 0.11;
        hornGroup.add(ridge);
      }

      const hornTip = new THREE.Mesh(new THREE.ConeGeometry(0.095, 0.38, 10), charredTipMat);
      hornTip.position.set(side * 0.03, 0.58, 0.04);
      hornTip.rotation.z = -side * 0.16;
      hornTip.rotation.x = 0.18;
      hornGroup.add(hornTip);

      headPivot.add(hornGroup);

      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.15, 14, 12), eyeLensMat);
      eye.position.set(side * 0.56, 0.46, 0.42);
      headPivot.add(eye);

      const pupil = new THREE.Mesh(new THREE.CapsuleGeometry(0.032, 0.12, 4, 8), pupilMat);
      pupil.position.set(side * 0.68, 0.46, 0.45);
      headPivot.add(pupil);

      const glint = new THREE.Mesh(new THREE.SphereGeometry(0.034, 8, 8), glintMat);
      glint.position.set(side * 0.69, 0.51, 0.5);
      headPivot.add(glint);

      // Serrated upper fangs (4 per side)
      for (let t = 0; t < 4; t++) {
        const fang = new THREE.Mesh(new THREE.ConeGeometry(0.058, 0.23, 8), hornMat);
        fang.scale.set(0.8, 1, 1.15);
        fang.rotation.x = Math.PI;
        fang.position.set(side * 0.4, -0.08, 0.56 + t * 0.24);
        headPivot.add(fang);
      }
    }

    // Hinged Lower Jaw + Molten Throat Furnace + Lower Fangs
    const lowerJaw = new THREE.Group();
    lowerJaw.position.set(0, -0.04, 0.18);
    headPivot.add(lowerJaw);

    const mandible = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.34, 1.18), bellyMat);
    mandible.position.set(0, -0.16, 0.56);
    lowerJaw.add(mandible);

    const moltenMaw = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.14, 0.96), magmaMat);
    moltenMaw.position.set(0, 0.02, 0.54);
    lowerJaw.add(moltenMaw);

    for (const side of [-1, 1]) {
      for (let t = 0; t < 3; t++) {
        const fang = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.2, 8), hornMat);
        fang.scale.set(0.8, 1, 1.15);
        fang.position.set(side * 0.34, 0.08, 0.46 + t * 0.26);
        lowerJaw.add(fang);
      }
    }

    return { lowerJaw, leftLeg, rightLeg, tailMid, tailTip, chestCore };
  }

  private buildKrakenBoss(
    root: THREE.Group,
    bodyPivot: THREE.Group,
    headPivot: THREE.Group,
    leftArm: THREE.Group,
    rightArm: THREE.Group,
    tailOrRings: THREE.Group,
    tentacles: THREE.Group[],
    emissiveTracks: Array<{
      mat: THREE.MeshStandardMaterial;
      p1Hex: number;
      p2Hex: number;
      p3Hex: number;
      baseIntensity: number;
    }>
  ): { lowerJaw: THREE.Group; chestCore: THREE.Object3D } {
    // Rich wet clearcoated mottled indigo-purple dermis with PBR roughnessMap & organic relief
    const dermisTex = getPbrTextures('carvedVolcanicBasalt', 3, 3);
    const mantleMat = new THREE.MeshPhysicalMaterial({
      color: 0x451f78,
      roughness: 0.32,
      roughnessMap: dermisTex.roughnessMap,
      normalMap: dermisTex.normalMap,
      normalScale: new THREE.Vector2(0.42, 0.42),
      metalness: 0.04,
      clearcoat: 0.92,
      clearcoatRoughness: 0.1,
      sheen: 0.68,
      sheenRoughness: 0.32,
      sheenColor: new THREE.Color(0xb565ff),
    });
    const deepMat = new THREE.MeshPhysicalMaterial({
      color: 0x241045,
      roughness: 0.36,
      roughnessMap: dermisTex.roughnessMap,
      normalMap: dermisTex.normalMap,
      normalScale: new THREE.Vector2(0.36, 0.36),
      metalness: 0.05,
      clearcoat: 0.88,
      clearcoatRoughness: 0.12,
    });
    const suckerRimMat = new THREE.MeshPhysicalMaterial({
      color: 0x9d4edd,
      roughness: 0.28,
      roughnessMap: dermisTex.roughnessMap,
      metalness: 0.03,
      clearcoat: 0.9,
      clearcoatRoughness: 0.1,
    });
    const beakMat = acrylicMat('#140f1d', 0.1);

    // Hammered brushedGoldMetal Sea-Emperor Crown material
    const emperorGoldMat = makePbrMaterial('brushedGoldMetal', {
      color: 0xffcf40,
      repeatX: 3,
      repeatY: 2,
      roughness: 0.22,
      metalness: 0.88,
      clearcoat: 0.55,
      emissive: new THREE.Color(0x9a5b00),
      emissiveIntensity: 0.24,
    });
    emissiveTracks.push({
      mat: emperorGoldMat,
      p1Hex: 0x9a5b00,
      p2Hex: 0xd97706,
      p3Hex: 0xff006e,
      baseIntensity: 0.24,
    });

    const bioCyanMat = new THREE.MeshStandardMaterial({
      color: 0x00e5ff,
      emissive: 0x0096c7,
      emissiveIntensity: 0.58,
      roughness: 0.22,
      metalness: 0.08,
    });
    emissiveTracks.push({
      mat: bioCyanMat,
      p1Hex: 0x0096c7,
      p2Hex: 0x00e5ff,
      p3Hex: 0x72efdd,
      baseIntensity: 0.58,
    });

    // Helper: creates a sculpted anatomical rimmed suction cup (fleshy torus rim + recessed glowing cyan disk)
    const createSuctionCup = (radius: number): THREE.Group => {
      const cupGrp = new THREE.Group();
      const rim = new THREE.Mesh(
        new THREE.TorusGeometry(radius, radius * 0.36, 8, 14),
        suckerRimMat
      );
      rim.rotation.x = Math.PI / 2;
      cupGrp.add(rim);

      const cavity = new THREE.Mesh(
        new THREE.CylinderGeometry(radius * 0.72, radius * 0.58, radius * 0.42, 12),
        bioCyanMat
      );
      cavity.position.y = radius * 0.12;
      cupGrp.add(cavity);
      return cupGrp;
    };

    // Lower Sea-Skirt Column extending into ocean channel + Upper Mantle Body
    const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.48, 1.85, 22), deepMat);
    skirt.position.set(0, -0.92, 0);
    bodyPivot.add(skirt);

    const torso = new THREE.Mesh(new THREE.SphereGeometry(1.06, 26, 22), mantleMat);
    torso.scale.set(1.02, 1.15, 0.98);
    torso.position.set(0, 0.1, 0);
    bodyPivot.add(torso);

    // Bioluminescent Abyssal Mantle Heart Core
    const chestCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 1), bioCyanMat);
    chestCore.position.set(0, 0.12, 0.92);
    chestCore.scale.set(1.0, 1.25, 0.55);
    bodyPivot.add(chestCore);

    // tailOrRings: Lateral Cephalopod Mantle Fins + Glowing Abyssal Waist Halo
    tailOrRings.position.set(0, 0.16, 0);
    bodyPivot.add(tailOrRings);

    const waistRing = new THREE.Mesh(new THREE.TorusGeometry(1.12, 0.06, 10, 28), bioCyanMat);
    waistRing.rotation.x = Math.PI / 2;
    waistRing.position.y = -0.32;
    tailOrRings.add(waistRing);

    for (const side of [-1, 1]) {
      const fin = new THREE.Mesh(new THREE.ConeGeometry(0.48, 1.18, 8), suckerRimMat);
      fin.scale.set(0.32, 1, 0.95);
      fin.position.set(side * 1.18, 0.24, -0.25);
      fin.rotation.z = -side * 1.08;
      fin.rotation.y = -side * 0.25;
      tailOrRings.add(fin);
    }

    // Colossal Wet Clearcoated Kraken Head Dome + Hammered Brushed-Gold Sea-Emperor Crown
    headPivot.position.set(0, 0.86, 0);
    bodyPivot.add(headPivot);

    const dome = new THREE.Mesh(new THREE.SphereGeometry(1.14, 30, 26), mantleMat);
    dome.scale.set(1.05, 1.22, 1.1);
    dome.position.set(0, 0.56, -0.14);
    dome.rotation.x = -0.24;
    headPivot.add(dome);

    // Mottled Bioluminescent Dermis Patches
    for (let s = 0; s < 8; s++) {
      const a = (s / 8) * Math.PI * 2;
      const spot = new THREE.Mesh(new THREE.SphereGeometry(0.13 + (s % 2) * 0.04, 12, 10), bioCyanMat);
      spot.scale.set(1, 1, 0.42);
      spot.position.set(Math.cos(a) * 1.06, 0.72 + (s % 3) * 0.24, Math.sin(a) * 1.02 - 0.14);
      spot.lookAt(0, 0.72, -0.14);
      headPivot.add(spot);
    }

    // Hammered Brushed-Gold Sea-Emperor Crown Band + 5 Beveled Trident Spires + Cabochon Jewels
    const crownCirclet = new THREE.Mesh(
      new THREE.TorusGeometry(0.68, 0.058, 10, 28, Math.PI * 1.15),
      emperorGoldMat
    );
    crownCirclet.position.set(0, 1.38, 0.18);
    crownCirclet.rotation.x = Math.PI / 2 - 0.28;
    crownCirclet.rotation.z = -Math.PI * 0.075;
    headPivot.add(crownCirclet);

    for (let c = -2; c <= 2; c++) {
      const h = 0.72 - Math.abs(c) * 0.09;
      const sx = c * 0.3;
      const sy = 1.72 - Math.abs(c) * 0.1;
      const sz = 0.48 - Math.abs(c) * 0.08;

      const spire = new THREE.Mesh(new THREE.ConeGeometry(0.135, h, 8), emperorGoldMat);
      spire.scale.set(1.1, 1, 0.65);
      spire.position.set(sx, sy, sz);
      spire.rotation.z = -c * 0.24;
      spire.rotation.x = 0.26;
      headPivot.add(spire);

      const jewel = new THREE.Mesh(new THREE.SphereGeometry(0.058, 10, 8), bioCyanMat);
      jewel.scale.set(0.9, 1.2, 0.6);
      jewel.position.set(sx, sy - h * 0.34, sz + 0.075);
      headPivot.add(jewel);
    }

    // 4 Glowing Amber-Cyan Hunter Eyes + Specular Catchlights
    const eyeAmberLens = acrylicMat('#ffb703', 0.02);
    const pupilDark = acrylicMat('#070b19', 0.02);
    const glintMat = new THREE.MeshBasicMaterial({ color: 0xffffff });

    for (const side of [-1, 1]) {
      const brow = new THREE.Mesh(new THREE.CapsuleGeometry(0.14, 0.46, 8, 12), deepMat);
      brow.position.set(side * 0.66, 0.68, 0.88);
      brow.rotation.z = side * 1.24;
      brow.rotation.y = -side * 0.35;
      headPivot.add(brow);

      const mainEye = new THREE.Mesh(new THREE.SphereGeometry(0.24, 16, 14), eyeAmberLens);
      mainEye.position.set(side * 0.64, 0.46, 0.94);
      headPivot.add(mainEye);

      const eyeRing = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.032, 8, 18), bioCyanMat);
      eyeRing.position.set(side * 0.64, 0.46, 0.98);
      eyeRing.rotation.y = side * 0.42;
      headPivot.add(eyeRing);

      const slit = new THREE.Mesh(new THREE.CapsuleGeometry(0.045, 0.2, 4, 8), pupilDark);
      slit.position.set(side * 0.72, 0.46, 1.12);
      headPivot.add(slit);

      const glint = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 8), glintMat);
      glint.position.set(side * 0.66, 0.55, 1.16);
      headPivot.add(glint);

      const sideEye = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 10), bioCyanMat);
      sideEye.position.set(side * 1.04, 0.56, 0.54);
      headPivot.add(sideEye);
    }

    // Upper & Hinged Lower Chitin Kraken Beak + Oral Feelers
    const upperBeak = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.56, 8), beakMat);
    upperBeak.rotation.x = Math.PI * 0.68;
    upperBeak.position.set(0, 0.08, 1.08);
    headPivot.add(upperBeak);

    const lowerJaw = new THREE.Group();
    lowerJaw.position.set(0, -0.1, 0.88);
    headPivot.add(lowerJaw);

    const lowerBeak = new THREE.Mesh(new THREE.ConeGeometry(0.23, 0.46, 8), beakMat);
    lowerBeak.rotation.x = Math.PI * 0.42;
    lowerBeak.position.set(0, -0.06, 0.22);
    lowerJaw.add(lowerBeak);

    for (const side of [-1, 1]) {
      const feeler = new THREE.Mesh(new THREE.CapsuleGeometry(0.1, 0.44, 6, 10), suckerRimMat);
      feeler.position.set(side * 0.42, -0.08, 0.96);
      feeler.rotation.z = side * 0.38;
      feeler.rotation.x = 0.42;
      headPivot.add(feeler);
    }

    // Twin Front Smasher Club-Tentacles with Underside Suction Cups
    const buildClubArm = (armGroup: THREE.Group, side: number): void => {
      armGroup.position.set(side * 1.05, 0.28, 0.42);
      const stalk = new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 0.88, 10, 14), mantleMat);
      stalk.position.set(side * 0.16, -0.45, 0.38);
      stalk.rotation.x = 0.68;
      armGroup.add(stalk);

      const paddle = new THREE.Mesh(new THREE.OctahedronGeometry(0.36, 1), suckerRimMat);
      paddle.scale.set(0.85, 1.45, 0.52);
      paddle.position.set(side * 0.22, -0.88, 0.78);
      paddle.rotation.x = 0.75;
      armGroup.add(paddle);

      for (let sc = 0; sc < 3; sc++) {
        const cup = createSuctionCup(0.075 - sc * 0.01);
        cup.position.set(side * (0.18 + (sc % 2) * 0.05), -0.68 - sc * 0.14, 0.52 + sc * 0.14);
        cup.rotation.x = -0.75;
        armGroup.add(cup);
      }

      const clubGem = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), emperorGoldMat);
      clubGem.position.set(side * 0.22, -0.92, 0.92);
      armGroup.add(clubGem);

      bodyPivot.add(armGroup);
    };
    buildClubArm(leftArm, -1);
    buildClubArm(rightArm, 1);

    // 6 Articulated 3-Segment 3D Tentacles with Staggered Dual-Row Sculpted Suction Cups Beneath!
    const tentAngles = [
      -Math.PI * 0.24,
      Math.PI * 0.24,
      -Math.PI * 0.52,
      Math.PI * 0.52,
      -Math.PI * 0.8,
      Math.PI * 0.8,
    ];
    for (let i = 0; i < 6; i++) {
      const baseAngle = tentAngles[i];
      const baseGroup = new THREE.Group();
      baseGroup.position.set(Math.sin(baseAngle) * 1.15, 0.18, Math.cos(baseAngle) * 1.15);
      baseGroup.rotation.y = baseAngle;
      root.add(baseGroup);

      // Segment 1 (Base) + 4 staggered underside suction cups
      const s1 = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.35, 1.32, 14), mantleMat);
      s1.rotation.x = Math.PI * 0.5;
      s1.position.set(0, 0, 0.66);
      baseGroup.add(s1);

      for (let k = 0; k < 4; k++) {
        const sideOff = (k % 2 === 0 ? -1 : 1) * 0.095;
        const zPos = 0.26 + k * 0.27;
        const r = THREE.MathUtils.lerp(0.33, 0.24, zPos / 1.32);
        const cup = createSuctionCup(0.078);
        cup.position.set(sideOff, -r * 0.92, zPos);
        cup.rotation.z = (k % 2 === 0 ? -1 : 1) * 0.28;
        baseGroup.add(cup);
      }

      // Segment 2 (Mid Pivot) + 4 staggered underside suction cups
      const midPivot = new THREE.Group();
      midPivot.position.set(0, 0, 1.28);
      baseGroup.add(midPivot);

      const s2 = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.24, 1.22, 14), deepMat);
      s2.rotation.x = Math.PI * 0.5;
      s2.position.set(0, 0, 0.61);
      midPivot.add(s2);

      for (let k = 0; k < 4; k++) {
        const sideOff = (k % 2 === 0 ? -1 : 1) * 0.068;
        const zPos = 0.22 + k * 0.25;
        const r = THREE.MathUtils.lerp(0.23, 0.15, zPos / 1.22);
        const cup = createSuctionCup(0.062);
        cup.position.set(sideOff, -r * 0.92, zPos);
        cup.rotation.z = (k % 2 === 0 ? -1 : 1) * 0.28;
        midPivot.add(cup);
      }

      // Segment 3 (Tip Pivot) + 2 fine tip suction cups + gold-tipped abyssal spear bulb
      const tipPivot = new THREE.Group();
      tipPivot.position.set(0, 0, 1.18);
      midPivot.add(tipPivot);

      const s3 = new THREE.Mesh(new THREE.ConeGeometry(0.15, 1.05, 12), suckerRimMat);
      s3.rotation.x = Math.PI * 0.5;
      s3.position.set(0, 0, 0.52);
      tipPivot.add(s3);

      for (let k = 0; k < 2; k++) {
        const cup = createSuctionCup(0.045 - k * 0.008);
        cup.position.set((k === 0 ? -1 : 1) * 0.04, -0.1 + k * 0.03, 0.24 + k * 0.24);
        tipPivot.add(cup);
      }

      const spearBulb = new THREE.Mesh(new THREE.OctahedronGeometry(0.13, 0), emperorGoldMat);
      spearBulb.position.set(0, 0, 1.04);
      tipPivot.add(spearBulb);

      baseGroup.userData = { baseAngle, midPivot, tipPivot, index: i };
      tentacles.push(baseGroup);
    }

    return { lowerJaw, chestCore };
  }

  private buildMechaVoidBoss(
    bodyPivot: THREE.Group,
    headPivot: THREE.Group,
    leftArm: THREE.Group,
    rightArm: THREE.Group,
    tailOrRings: THREE.Group,
    emissiveTracks: Array<{
      mat: THREE.MeshStandardMaterial;
      p1Hex: number;
      p2Hex: number;
      p3Hex: number;
      baseIntensity: number;
    }>,
    gyroRings: THREE.Object3D[],
    pauldrons: THREE.Group[],
    muzzleCores: THREE.Mesh[]
  ): {
    leftLeg: THREE.Group;
    rightLeg: THREE.Group;
    chestCore: THREE.Object3D;
    cyclopsEye: THREE.Mesh;
  } {
    // Hex-woven brushedSciFiCarbon titanium-carbon armor plates + rivetedNavalSteel structural frame
    const obsidianArmorMat = makePbrMaterial('brushedSciFiCarbon', {
      color: 0x182038,
      repeatX: 3.5,
      repeatY: 3.5,
      normalStrength: 0.95,
      roughness: 0.28,
      metalness: 0.74,
      clearcoat: 0.56,
      clearcoatRoughness: 0.16,
    });
    const titaniumFrameMat = makePbrMaterial('rivetedNavalSteel', {
      color: 0x3b4668,
      repeatX: 2.5,
      repeatY: 2.5,
      normalStrength: 0.9,
      roughness: 0.32,
      metalness: 0.8,
    });
    const machinedBarrelMat = makePbrMaterial('brushedSciFiCarbon', {
      color: 0x242e4c,
      repeatX: 2,
      repeatY: 4,
      normalStrength: 0.85,
      roughness: 0.22,
      metalness: 0.86,
      clearcoat: 0.65,
    });
    const darkGlassMat = acrylicMat('#070913', 0.02);
    const singularityMat = acrylicMat('#030108', 0.02);

    const neonCyanMat = new THREE.MeshStandardMaterial({
      color: 0x00f0ff,
      emissive: 0x00b4d8,
      emissiveIntensity: 0.62,
      roughness: 0.2,
      metalness: 0.15,
    });
    emissiveTracks.push({
      mat: neonCyanMat,
      p1Hex: 0x00b4d8,
      p2Hex: 0x38e8ff,
      p3Hex: 0xff2a5f,
      baseIntensity: 0.62,
    });

    const voidPurpleMat = new THREE.MeshStandardMaterial({
      color: 0xc77dff,
      emissive: 0x9333ea,
      emissiveIntensity: 0.64,
      roughness: 0.22,
      metalness: 0.18,
    });
    emissiveTracks.push({
      mat: voidPurpleMat,
      p1Hex: 0x9333ea,
      p2Hex: 0xc026d3,
      p3Hex: 0xff006e,
      baseIntensity: 0.64,
    });

    const accretionAmberMat = new THREE.MeshStandardMaterial({
      color: 0xfbbf24,
      emissive: 0xd97706,
      emissiveIntensity: 0.58,
      roughness: 0.24,
      metalness: 0.25,
    });
    emissiveTracks.push({
      mat: accretionAmberMat,
      p1Hex: 0xd97706,
      p2Hex: 0xf59e0b,
      p3Hex: 0xff5400,
      baseIntensity: 0.58,
    });

    // Helper: builds a beveled slatted exhaust vent grille with glowing internal plasma core
    const createVentGrille = (w: number, h: number, slats = 4): THREE.Group => {
      const vent = new THREE.Group();
      const frame = new THREE.Mesh(new THREE.BoxGeometry(w + 0.05, h + 0.05, 0.06), titaniumFrameMat);
      vent.add(frame);

      const glowBack = new THREE.Mesh(new THREE.BoxGeometry(w * 0.9, h * 0.9, 0.04), neonCyanMat);
      glowBack.position.z = 0.015;
      vent.add(glowBack);

      for (let s = 0; s < slats; s++) {
        const u = slats > 1 ? s / (slats - 1) - 0.5 : 0;
        const louver = new THREE.Mesh(
          new THREE.BoxGeometry(w * 0.92, (h / slats) * 0.42, 0.055),
          titaniumFrameMat
        );
        louver.position.set(0, u * h * 0.74, 0.032);
        louver.rotation.x = 0.42;
        vent.add(louver);
      }
      return vent;
    };

    // Bolted Carbon-Titanium Upper Chassis, Beveled Chest Intake Vent Grilles & Corner Armor Bolts
    const upperHull = new THREE.Mesh(new THREE.BoxGeometry(1.88, 1.18, 1.16), obsidianArmorMat);
    upperHull.position.set(0, 0.42, 0);
    bodyPivot.add(upperHull);

    const chestArmorTrim = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.22, 1.22), titaniumFrameMat);
    chestArmorTrim.position.set(0, 0.94, 0);
    bodyPivot.add(chestArmorTrim);

    const waistCore = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.52, 0.64, 8), titaniumFrameMat);
    waistCore.position.set(0, -0.34, 0);
    bodyPivot.add(waistCore);

    const pelvisArmor = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.44, 0.88), obsidianArmorMat);
    pelvisArmor.position.set(0, -0.68, 0.04);
    bodyPivot.add(pelvisArmor);

    // Twin Beveled Slatted Chest Intake Vent Grilles + Machined Titanium Armor Bolts
    for (const side of [-1, 1]) {
      const intakeGrille = createVentGrille(0.44, 0.3, 4);
      intakeGrille.position.set(side * 0.66, 0.58, 0.58);
      intakeGrille.rotation.y = side * 0.12;
      bodyPivot.add(intakeGrille);

      for (const by of [0.88, 0.02]) {
        const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.05, 6), titaniumFrameMat);
        bolt.rotation.x = Math.PI / 2;
        bolt.position.set(side * 0.86, by, 0.59);
        bodyPivot.add(bolt);
      }
    }

    // tailOrRings: Rotating Central Black-Hole Singularity Chest Reactor + Dorsal Void Halo!
    tailOrRings.position.set(0, 0.34, 0.56);
    bodyPivot.add(tailOrRings);

    const chestBezel = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.075, 10, 24), titaniumFrameMat);
    tailOrRings.add(chestBezel);

    const chestCore = new THREE.Mesh(new THREE.SphereGeometry(0.28, 20, 16), singularityMat);
    tailOrRings.add(chestCore);

    const gyro1 = new THREE.Mesh(new THREE.TorusGeometry(0.37, 0.034, 8, 28), voidPurpleMat);
    tailOrRings.add(gyro1);
    gyroRings.push(gyro1);

    const gyro2 = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.028, 8, 28), accretionAmberMat);
    tailOrRings.add(gyro2);
    gyroRings.push(gyro2);

    // Colossal Floating Dorsal Void Halo Ring behind shoulders
    const backHalo = new THREE.Group();
    backHalo.position.set(0, 0.38, -1.24);
    const haloRing = new THREE.Mesh(new THREE.TorusGeometry(1.24, 0.055, 10, 32), voidPurpleMat);
    backHalo.add(haloRing);
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      const fin = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.42, 4), neonCyanMat);
      fin.position.set(Math.cos(a) * 1.42, Math.sin(a) * 1.42, 0);
      fin.rotation.z = a - Math.PI / 2;
      backHalo.add(fin);
    }
    tailOrRings.add(backHalo);
    gyroRings.push(backHalo);

    // Floating Geometric Bolted Carbon Shoulder Pauldrons with Beveled Exhaust Louvers
    for (const side of [-1, 1]) {
      const pauldron = new THREE.Group();
      pauldron.position.set(side * 1.32, 0.92, 0.04);
      pauldron.rotation.z = -side * 0.28;

      const shield = new THREE.Mesh(new THREE.OctahedronGeometry(0.5, 0), obsidianArmorMat);
      shield.scale.set(1.28, 0.64, 0.96);
      pauldron.add(shield);

      const trimPlate = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.09, 0.44), titaniumFrameMat);
      trimPlate.position.set(side * 0.12, 0.12, 0);
      pauldron.add(trimPlate);

      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.06, 0.36), neonCyanMat);
      blade.position.set(side * 0.16, 0.17, 0);
      pauldron.add(blade);

      const sideVent = createVentGrille(0.28, 0.16, 3);
      sideVent.position.set(side * 0.08, -0.02, 0.32);
      pauldron.add(sideVent);

      bodyPivot.add(pauldron);
      pauldrons.push(pauldron);
    }

    // Anti-Grav Hover Mecha Legs with Slatted Thruster Vents
    const buildMechaLeg = (side: number): THREE.Group => {
      const leg = new THREE.Group();
      leg.position.set(side * 0.56, -0.78, 0);

      const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.54, 0.5), titaniumFrameMat);
      thigh.position.set(0, -0.26, 0);
      leg.add(thigh);

      const greave = new THREE.Mesh(
        new THREE.CylinderGeometry(0.25, 0.35, 0.58, 6),
        obsidianArmorMat
      );
      greave.position.set(0, -0.72, 0.04);
      leg.add(greave);

      const kneePlate = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.24, 0.14), titaniumFrameMat);
      kneePlate.position.set(0, -0.52, 0.28);
      leg.add(kneePlate);

      const thrusterGlow = new THREE.Mesh(
        new THREE.CylinderGeometry(0.22, 0.28, 0.12, 12),
        neonCyanMat
      );
      thrusterGlow.position.set(0, -1.02, 0.04);
      leg.add(thrusterGlow);

      bodyPivot.add(leg);
      return leg;
    };
    const leftLeg = buildMechaLeg(-1);
    const rightLeg = buildMechaLeg(1);

    // Twin Precision-Machined Glowing Void-Plasma Rail-Cannons
    const buildCannonArm = (armGroup: THREE.Group, side: number): void => {
      armGroup.position.set(side * 1.16, 0.56, 0.08);

      const shoulderJoint = new THREE.Mesh(
        new THREE.SphereGeometry(0.32, 14, 12),
        titaniumFrameMat
      );
      armGroup.add(shoulderJoint);

      const upperArm = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.56, 0.4), obsidianArmorMat);
      upperArm.position.set(side * 0.06, -0.34, 0.04);
      armGroup.add(upperArm);

      // Bolted Recoil Breech Housing
      const breech = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.54, 0.62), obsidianArmorMat);
      breech.position.set(side * 0.08, -0.68, 0.1);
      armGroup.add(breech);

      const breechVent = createVentGrille(0.22, 0.26, 3);
      breechVent.position.set(side * 0.37, -0.68, 0.1);
      breechVent.rotation.y = side * (Math.PI / 2);
      armGroup.add(breechVent);

      // Twin Parallel Precision-Machined Accelerator Rails + Glowing Central Plasma Conduit
      for (const zRail of [-0.14, 0.14]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.86, 0.13), machinedBarrelMat);
        rail.position.set(side * 0.08, -1.24, 0.1 + zRail);
        armGroup.add(rail);

        const railEdge = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.82, 0.04), neonCyanMat);
        railEdge.position.set(side * 0.08, -1.24, 0.1 + zRail * 0.52);
        armGroup.add(railEdge);
      }

      const plasmaConduit = new THREE.Mesh(
        new THREE.CylinderGeometry(0.085, 0.085, 0.82, 12),
        voidPurpleMat
      );
      plasmaConduit.position.set(side * 0.08, -1.22, 0.1);
      armGroup.add(plasmaConduit);

      for (let c = 0; c < 3; c++) {
        const collar = new THREE.Mesh(
          new THREE.BoxGeometry(0.46, 0.065, 0.46),
          titaniumFrameMat
        );
        collar.position.set(side * 0.08, -0.98 - c * 0.22, 0.1);
        armGroup.add(collar);
      }

      const muzzleRing = new THREE.Mesh(
        new THREE.CylinderGeometry(0.23, 0.27, 0.16, 12),
        titaniumFrameMat
      );
      muzzleRing.position.set(side * 0.08, -1.62, 0.1);
      armGroup.add(muzzleRing);

      const muzzleCore = new THREE.Mesh(new THREE.SphereGeometry(0.18, 14, 12), neonCyanMat);
      muzzleCore.position.set(side * 0.08, -1.68, 0.1);
      armGroup.add(muzzleCore);
      muzzleCores.push(muzzleCore);

      bodyPivot.add(armGroup);
    };
    buildCannonArm(leftArm, -1);
    buildCannonArm(rightArm, 1);

    // Armored Carbon-Titanium Mecha Head + Commander V-Fin Crest + Cyclops Visor
    headPivot.position.set(0, 1.12, 0.06);
    bodyPivot.add(headPivot);

    const helmet = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.78, 0.92), obsidianArmorMat);
    helmet.position.set(0, 0.38, 0);
    headPivot.add(helmet);

    const browCap = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.14, 0.96), titaniumFrameMat);
    browCap.position.set(0, 0.62, 0.02);
    headPivot.add(browCap);

    const visorGlass = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.26, 0.24), darkGlassMat);
    visorGlass.position.set(0, 0.4, 0.39);
    headPivot.add(visorGlass);

    const cyclopsEyeMat = new THREE.MeshStandardMaterial({
      color: 0x00f0ff,
      emissive: 0x00b4d8,
      emissiveIntensity: 0.72,
      roughness: 0.15,
      metalness: 0.1,
    });
    const cyclopsEye = new THREE.Mesh(new THREE.SphereGeometry(0.11, 14, 12), cyclopsEyeMat);
    cyclopsEye.scale.set(1.35, 0.85, 0.6);
    cyclopsEye.position.set(0, 0.4, 0.51);
    headPivot.add(cyclopsEye);

    const crestCenter = new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 0), accretionAmberMat);
    crestCenter.position.set(0, 0.74, 0.46);
    headPivot.add(crestCenter);

    for (const side of [-1, 1]) {
      const vFin = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.86, 4), accretionAmberMat);
      vFin.position.set(side * 0.38, 1.02, 0.32);
      vFin.rotation.z = -side * 0.58;
      vFin.rotation.x = -0.18;
      headPivot.add(vFin);

      const earPod = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18, 0.18, 0.14, 8),
        titaniumFrameMat
      );
      earPod.rotation.z = Math.PI / 2;
      earPod.position.set(side * 0.52, 0.38, 0);
      headPivot.add(earPod);

      const earGlow = new THREE.Mesh(
        new THREE.CylinderGeometry(0.11, 0.11, 0.16, 8),
        neonCyanMat
      );
      earGlow.rotation.z = Math.PI / 2;
      earGlow.position.set(side * 0.52, 0.38, 0);
      headPivot.add(earGlow);
    }

    return { leftLeg, rightLeg, chestCore, cyclopsEye };
  }
}
