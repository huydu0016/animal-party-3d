import * as THREE from 'three';
import {
  BOSSES,
  CALLOUT_BUBBLES,
  DEFAULT_LOADOUT,
  loadoutPrimaryAccessory,
  normalizeAnimalId,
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
  CombatMoveVariant,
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

export type PunchVariant = 'jab' | 'hook' | 'uppercut' | 'haymaker' | 'throw';
export type MenuPreviewMove =
  | 'idle'
  | 'celebrate'
  | 'punch_combo'
  | 'dropkick'
  | 'roundhouse'
  | 'sprint';

export type PodiumEmote = 'wave' | 'laugh' | 'flex' | 'taunt' | 'jump';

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

// 3D point-cloud verified per-species accessory & paw anchors across all 6 shipped .glb animals
const CUSTOM_GLB_SPECIES_ANCHORS: Record<AnimalId, CustomGlbSpeciesAnchors> = {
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
    // Centered directly on Corgi's 62-bone neck/collar axis (Z ≈ -0.046) & flush against chest/back
    scarf: { pos: [0, -0.068, -0.052], scale: 0.82 },
    cape: { pos: [0, -0.064, -0.062], rotX: 0, scale: 0.82 },
    angelWings: { pos: [0, 0.135, -0.238], scale: 0.86 },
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
    angelWings: { pos: [0, 0.148, -0.122], scale: 0.86 },
    weaponMount: [-0.46, -0.1, 0.08],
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
    cape: { pos: [0, -0.03, 0.044], rotX: 0, scale: 0.84 },
    angelWings: { pos: [0, 0.15, -0.152], scale: 0.88 },
    weaponMount: [-0.48, -0.08, 0.08],
  },
  otter: {
    headPivot: [0, 0.468, 0.122],
    headScale: 0.78,
    beanie: { pos: [0, 0.136, -0.02], rotX: -0.16, scale: 0.86 },
    santaHat: { pos: [0, 0.142, -0.02], rotX: -0.15, scale: 0.86 },
    reindeerAntlers: { pos: [0, 0.126, -0.01], rotX: -0.06, scale: 0.98 },
    // Seated flush into Otter's curved dome (crown peak Y=0.660 -> band base Y=0.630, zero hover)
    crown: { pos: [0, 0.208, 0.008], rotX: -0.06, scale: 0.88 },
    crownLeaderY: 0.238,
    crownLeaderHatY: 0.415,
    sunglasses: { pos: [0, 0.024, -0.012], rotX: 0, scale: 0.98 },
    goggles: { pos: [0, -0.02, -0.048], rotX: 0.02, scale: 0.9 },
    scarf: { pos: [0, -0.034, 0.052], scale: 0.82 },
    cape: { pos: [0, -0.034, 0.044], rotX: 0, scale: 0.82 },
    angelWings: { pos: [0, 0.148, -0.086], scale: 0.86 },
    weaponMount: [-0.46, -0.06, 0.12],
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
    cape: { pos: [0, -0.04, -0.032], rotX: 0, scale: 0.88 },
    angelWings: { pos: [0, 0.15, -0.248], scale: 0.88 },
    weaponMount: [-0.48, -0.04, 0.06],
  },
  dino: {
    headPivot: [0, 0.482, 0.055],
    headScale: 0.64,
    // Shifted slightly forward so dome cleanly encapsulates/clears Dino2 dorsal head spike (Z <= +0.111)
    beanie: { pos: [0, 0.162, 0.055], rotX: -0.04, scale: 0.84 },
    santaHat: { pos: [0, 0.166, 0.055], rotX: -0.04, scale: 0.84 },
    reindeerAntlers: { pos: [0, 0.095, 0.145], rotX: 0.02, scale: 0.9 },
    // Seated regally on Dino's broad green brow (Z=+0.208), clearing Dino2 dorsal spike (maxZ=+0.111) with zero clipping
    crown: { pos: [0, 0.161, 0.239], rotX: 0.08, scale: 0.78 },
    crownLeaderY: 0.3,
    crownLeaderHatY: 0.44,
    // Pulled snug onto Dino0 eyes (Z=+0.199, X=±0.153) & temples — zero wide air-float over snout!
    sunglasses: { pos: [0, -0.028, -0.108], rotX: -0.02, scale: 0.96 },
    goggles: { pos: [0, -0.045, -0.045], rotX: 0.04, scale: 0.88 },
    scarf: { pos: [0, -0.082, 0.018], scale: 0.85 },
    cape: { pos: [0, -0.075, -0.005], rotX: 0, scale: 0.85 },
    angelWings: { pos: [0, 0.135, -0.155], scale: 0.88 },
    weaponMount: [-0.44, -0.06, 0.08],
  },
};

interface CustomGlbEyeSpec {
  /** Container-space left-eye (+X) front surface anchor for 3D blink/squint/KO expressions */
  leftPos: readonly [number, number, number];
  /** Outward yaw (rad) around Y for the left (+X) eye; right eye uses -yaw */
  yaw: number;
  /** Visual radius (container meters) of the eye expression crescent / X */
  radius: number;
  /** True for Croc whose built-in Croc8/Croc9/Croc10 lenses stay visible unless custom eyewear equipped */
  hasBuiltInShades?: boolean;
  /** True for Dino whose Dino0 mesh includes the bulging green upper-lid dome — keep visible & cover sclera */
  keepNeutralEyesVisible?: boolean;
  /** Optional container-space center & ellipsoid half-radii for a skin-matched curved eyelid dome (Dino) */
  eyelidCap?: {
    center: readonly [number, number, number];
    radii: readonly [number, number, number];
    colorHex: number;
  };
}

// Point-cloud verified eye anchors for the 5 auto-rigged GLB species (Corgi uses native modular eye SkinnedMeshes)
const CUSTOM_GLB_EYE_SPECS: Partial<Record<AnimalId, CustomGlbEyeSpec>> = {
  croc: {
    leftPos: [0.086, 0.584, 0.126],
    yaw: 0.16,
    radius: 0.036,
    hasBuiltInShades: true,
  },
  otter: {
    leftPos: [0.122, 0.504, 0.308],
    yaw: 0.24,
    radius: 0.038,
  },
  dino: {
    // Anchored directly onto Dino0's side-angled white sclera dome (yaw=0.72 rad) while keeping Dino0's green brow hood visible
    leftPos: [0.146, 0.498, 0.181],
    yaw: 0.72,
    radius: 0.034,
    keepNeutralEyesVisible: true,
    eyelidCap: {
      center: [0.108, 0.5, 0.138],
      radii: [0.058, 0.038, 0.058],
      colorHex: 0x42a28e,
    },
  },
  golden: {
    leftPos: [0.081, 0.502, 0.234],
    yaw: 0.22,
    radius: 0.031,
  },
  husky: {
    leftPos: [0.076, 0.414, 0.214],
    yaw: 0.2,
    radius: 0.029,
  },
};

interface SpeciesSkelProfile {
  idleArmDrop: number;
  raiseArmDrop: number;
  runArmDrop: number;
  guardArmDrop: number;
  idleElbow: number;
  /** Scales rig_radius_l/r elbow bend (softened for stubby-armed croc/dino to avoid inward forearm kink) */
  elbowScale: number;
  legSwingScale: number;
  /** Peak alternating femur swing angle (rad) during full sprint */
  maxSprintFemur: number;
  /** Peak forward femur angle (rad) during Front Snap Kick & Song Phi Cuoc */
  maxKickFemur: number;
  /** Peak knee flexion angle (rad) during high-knee sprint & bicycle jump */
  maxKneeBend: number;
  /** Pelvic yaw/roll sway multiplier during bipedal stride */
  pelvisSway: number;
  /** Rhythmic vertical stride bounce multiplier */
  strideBounce: number;
  /** Subtle per-species idle swagger accent */
  idleSwagger: number;
  tailWagScale: number;
  tailBasePitch: number;
  /** Tail whip kick counterweight boost (stronger for heavy-tailed croc, dino, otter) */
  tailWhipBoost: number;
  /** Floppy/perked ear bounce multiplier during sprint, punches & landings */
  earBounceScale: number;
  soleDropGain: number;
  hasPinnaEars: boolean;
  hasJaw: boolean;
  /** Per-species stride cadence multiplier (agile otter/corgi vs heavy stomping croc/dino) */
  gaitCadenceScale: number;
  /** Natural baseline forward/upright torso posture pitch (rad) */
  stancePosturePitch: number;
  /** Natural lateral stance hip spread (rad) */
  stanceLegSpread: number;
  /** Down-phase weight absorption dip & landing squash multiplier */
  stompWeight: number;
  /** Forward-back head bob amplitude during stride (prominent on theropod dino/croc) */
  headBobGain: number;
  /** Curious head-tilt & asymmetric ear perk expressiveness in living idle */
  curiousTiltGain: number;
  /** Per-species T-pose -> tucked-to-ribs Z-drop angle (rad) for XZY anatomical shoulder solver */
  ribArmDrop: number;
  /** Overall primary skeletal spring responsiveness multiplier */
  springOmegaScale: number;
  /** 2nd-order ear spring natural frequency (rad/s) & damping ratio */
  earOmega: number;
  earZeta: number;
  /** 2nd-order tail wave spring natural frequency (rad/s) & damping ratio */
  tailOmega: number;
  tailZeta: number;
}

// Calibrated per-species rest-arm droop, elbow softness, verified safe 2-leg stride & kick limits (#52),
// 2nd-order spring physics, 4-phase gait weight, and distinct Party-Animals / Pixar acting personality
const SPECIES_SKEL_PROFILE: Record<AnimalId, SpeciesSkelProfile> = {
  corgi: {
    idleArmDrop: 1.04,
    raiseArmDrop: 0.74,
    runArmDrop: 1.08,
    guardArmDrop: 1.06,
    idleElbow: 0.36,
    elbowScale: 1.0,
    legSwingScale: 1.04,
    maxSprintFemur: 1.06,
    maxKickFemur: 1.44,
    maxKneeBend: 1.16,
    pelvisSway: 1.12,
    strideBounce: 0.96,
    idleSwagger: 1.04,
    tailWagScale: 0.65,
    tailBasePitch: 0,
    tailWhipBoost: 0.75,
    earBounceScale: 1.42,
    soleDropGain: 0.052,
    hasPinnaEars: true,
    hasJaw: true,
    gaitCadenceScale: 1.08,
    stancePosturePitch: 0.015,
    stanceLegSpread: 0.035,
    stompWeight: 1.04,
    headBobGain: 0.042,
    curiousTiltGain: 1.38,
    ribArmDrop: 1.14,
    springOmegaScale: 1.06,
    earOmega: 25,
    earZeta: 0.44,
    tailOmega: 22,
    tailZeta: 0.54,
  },
  croc: {
    idleArmDrop: 0.82,
    raiseArmDrop: 0.84,
    runArmDrop: 0.86,
    guardArmDrop: 0.86,
    idleElbow: 0.34,
    elbowScale: 0.96,
    legSwingScale: 1.0,
    maxSprintFemur: 1.04,
    maxKickFemur: 1.38,
    maxKneeBend: 1.08,
    pelvisSway: 1.18,
    strideBounce: 0.88,
    idleSwagger: 1.24,
    tailWagScale: 1.44,
    tailBasePitch: 0.04,
    tailWhipBoost: 1.62,
    earBounceScale: 0,
    soleDropGain: 0.052,
    hasPinnaEars: false,
    hasJaw: false,
    gaitCadenceScale: 0.9,
    stancePosturePitch: 0.045,
    stanceLegSpread: 0.072,
    stompWeight: 1.32,
    headBobGain: 0.055,
    curiousTiltGain: 0.72,
    ribArmDrop: 0.9,
    springOmegaScale: 0.94,
    earOmega: 22,
    earZeta: 0.65,
    tailOmega: 15.5,
    tailZeta: 0.42,
  },
  golden: {
    idleArmDrop: 0.84,
    raiseArmDrop: 0.82,
    runArmDrop: 0.88,
    guardArmDrop: 0.88,
    idleElbow: 0.34,
    elbowScale: 0.98,
    legSwingScale: 1.0,
    maxSprintFemur: 1.02,
    maxKickFemur: 1.4,
    maxKneeBend: 1.1,
    pelvisSway: 1.06,
    strideBounce: 0.98,
    idleSwagger: 1.1,
    tailWagScale: 1.34,
    tailBasePitch: 0.08,
    tailWhipBoost: 1.2,
    earBounceScale: 1.62,
    soleDropGain: 0.054,
    hasPinnaEars: true,
    hasJaw: false,
    gaitCadenceScale: 0.98,
    stancePosturePitch: 0.025,
    stanceLegSpread: 0.036,
    stompWeight: 1.0,
    headBobGain: 0.048,
    curiousTiltGain: 1.24,
    ribArmDrop: 0.92,
    springOmegaScale: 1.0,
    earOmega: 16.5,
    earZeta: 0.38,
    tailOmega: 21,
    tailZeta: 0.43,
  },
  otter: {
    idleArmDrop: 0.8,
    raiseArmDrop: 0.82,
    runArmDrop: 0.84,
    guardArmDrop: 0.84,
    idleElbow: 0.36,
    elbowScale: 0.96,
    legSwingScale: 0.98,
    maxSprintFemur: 0.98,
    maxKickFemur: 1.38,
    maxKneeBend: 1.06,
    pelvisSway: 1.12,
    strideBounce: 0.94,
    idleSwagger: 1.16,
    tailWagScale: 1.42,
    tailBasePitch: 0.03,
    tailWhipBoost: 1.52,
    earBounceScale: 0.82,
    soleDropGain: 0.05,
    hasPinnaEars: true,
    hasJaw: false,
    gaitCadenceScale: 1.14,
    stancePosturePitch: 0.05,
    stanceLegSpread: 0.042,
    stompWeight: 0.86,
    headBobGain: 0.04,
    curiousTiltGain: 1.18,
    ribArmDrop: 0.88,
    springOmegaScale: 1.12,
    earOmega: 28,
    earZeta: 0.56,
    tailOmega: 19.5,
    tailZeta: 0.45,
  },
  dino: {
    idleArmDrop: 0.76,
    raiseArmDrop: 0.84,
    runArmDrop: 0.8,
    guardArmDrop: 0.82,
    idleElbow: 0.52,
    elbowScale: 0.84,
    legSwingScale: 0.98,
    maxSprintFemur: 1.0,
    maxKickFemur: 1.36,
    maxKneeBend: 1.06,
    pelvisSway: 1.2,
    strideBounce: 0.9,
    idleSwagger: 1.22,
    tailWagScale: 1.48,
    tailBasePitch: 0.06,
    tailWhipBoost: 1.66,
    earBounceScale: 0,
    soleDropGain: 0.052,
    hasPinnaEars: false,
    hasJaw: false,
    gaitCadenceScale: 0.9,
    stancePosturePitch: 0.095,
    stanceLegSpread: 0.068,
    stompWeight: 1.34,
    headBobGain: 0.095,
    curiousTiltGain: 0.86,
    ribArmDrop: 0.86,
    springOmegaScale: 0.95,
    earOmega: 22,
    earZeta: 0.65,
    tailOmega: 15,
    tailZeta: 0.43,
  },
  husky: {
    idleArmDrop: 0.72,
    raiseArmDrop: 0.86,
    runArmDrop: 0.76,
    guardArmDrop: 0.76,
    idleElbow: 0.34,
    elbowScale: 0.98,
    legSwingScale: 1.02,
    maxSprintFemur: 1.04,
    maxKickFemur: 1.42,
    maxKneeBend: 1.14,
    pelvisSway: 1.14,
    strideBounce: 1.02,
    idleSwagger: 1.22,
    tailWagScale: 1.32,
    tailBasePitch: 0.07,
    tailWhipBoost: 1.26,
    earBounceScale: 1.48,
    soleDropGain: 0.054,
    hasPinnaEars: true,
    hasJaw: false,
    gaitCadenceScale: 1.03,
    stancePosturePitch: -0.01,
    stanceLegSpread: 0.032,
    stompWeight: 0.92,
    headBobGain: 0.044,
    curiousTiltGain: 1.56,
    ribArmDrop: 0.78,
    springOmegaScale: 1.04,
    earOmega: 24,
    earZeta: 0.44,
    tailOmega: 22,
    tailZeta: 0.45,
  },
};

function computeFlushGlbContainerY(
  bodyPivotY: number,
  bodyScaleY: number,
  customScaleY: number,
  floorRootY: number,
  lift: number,
  totalRotX: number,
  totalRotZ: number,
  soleMinY = GLB_TEMPLATE_MIN_Y
): number {
  const tiltLift =
    Math.abs(totalRotZ) * 0.18 +
    Math.max(0, totalRotX) * 0.055 +
    Math.max(0, -totalRotX) * 0.08;
  const safeBodySy = Math.max(0.58, bodyScaleY);
  return (
    (floorRootY + Math.max(0, lift) + tiltLift - bodyPivotY) / safeBodySy -
    soleMinY * customScaleY
  );
}

/**
 * Estimates downward sole/toe protrusion below GLB_TEMPLATE_MIN_Y (-0.52) when a skinned
 * bipedal rig swings its legs, bends its knees, or sways its pelvis — keeping the planted
 * stance foot flush on the floor while letting the lifted stride/kick leg visibly clear it,
 * and adding 0.000m in straight-legged neutral idle stances.
 */
function computeCustomSkeletalSoleDrop(s: CustomSkeletalPoseState, gain = 0.062): number {
  const legDrop = (swing: number, knee: number, spread: number, ankle: number): number => {
    // High forward/side kick or deeply chambered swing-through knee lifts the foot well above the sole plane
    if (swing < -0.52 && knee < 0.36) return 0;
    if (swing < -0.18 && knee > 0.62) return 0;
    const sum = Math.min(1.06, Math.abs(swing + knee + Math.max(0, ankle) * 0.45));
    const liftFromSwing =
      1 -
      Math.cos(Math.min(1.25, Math.abs(swing))) * Math.cos(Math.min(0.85, Math.abs(spread)));
    // Slight knee flexion in standing weight-shift / absorption shortens leg height rather than protruding below sole
    const crouchShorten = Math.abs(swing) < 0.14 ? Math.max(0, knee) * 0.55 : 0;
    return Math.max(0, gain * Math.sin(Math.max(0, sum - crouchShorten)) - gain * liftFromSwing * 1.15);
  };
  const pelvisDrop = Math.abs(s.pelvisRoll) * 0.125;
  return (
    Math.max(
      legDrop(s.lLegSwing, s.lKnee, s.lLegSpread, s.lAnkle),
      legDrop(s.rLegSwing, s.rKnee, s.rLegSpread, s.rAnkle)
    ) + pelvisDrop
  );
}

export interface CustomSkeletalPoseState {
  pelvisPitch: number;
  pelvisYaw: number;
  pelvisRoll: number;
  lArmDrop: number;
  rArmDrop: number;
  lArmSwing: number;
  rArmSwing: number;
  lArmSpread: number;
  rArmSpread: number;
  lElbow: number;
  rElbow: number;
  lWristFlex: number;
  rWristFlex: number;
  lWristDrop: number;
  rWristDrop: number;
  lShoulderShrug: number;
  rShoulderShrug: number;
  lShoulderProtract: number;
  rShoulderProtract: number;
  lFistCurl: number;
  rFistCurl: number;
  lLegSwing: number;
  rLegSwing: number;
  lLegSpread: number;
  rLegSpread: number;
  lLegYaw: number;
  rLegYaw: number;
  lKnee: number;
  rKnee: number;
  lAnkle: number;
  rAnkle: number;
  spinePitch: number;
  spineYaw: number;
  spineRoll: number;
  spineMidPitch: number;
  spineMidYaw: number;
  spineMidRoll: number;
  headPitch: number;
  headYaw: number;
  headRoll: number;
  earFlop: number;
  lEarPitch: number;
  rEarPitch: number;
  lEarRoll: number;
  rEarRoll: number;
  lEarTipPitch: number;
  rEarTipPitch: number;
  jawOpen: number;
  tonguePitch: number;
  tongueWag: number;
  collarSwingX: number;
  collarSwingZ: number;
  tailWagY: number;
  tailWagX: number;
  tailTipWagY: number;
  tailTipWagX: number;
  weaponRotX: number;
  weaponRotY: number;
  weaponRotZ: number;
}

function createDefaultCustomSkeletalState(animal: AnimalId = 'corgi'): CustomSkeletalPoseState {
  const p = SPECIES_SKEL_PROFILE[animal] ?? SPECIES_SKEL_PROFILE.corgi;
  return {
    pelvisPitch: p.stancePosturePitch * 0.25,
    pelvisYaw: 0,
    pelvisRoll: 0,
    lArmDrop: -p.idleArmDrop,
    rArmDrop: p.idleArmDrop,
    lArmSwing: -0.14,
    rArmSwing: -0.14,
    lArmSpread: -0.06,
    rArmSpread: 0.06,
    lElbow: -p.idleElbow,
    rElbow: p.idleElbow,
    lWristFlex: -0.05,
    rWristFlex: 0.05,
    lWristDrop: 0,
    rWristDrop: 0,
    lShoulderShrug: 0,
    rShoulderShrug: 0,
    lShoulderProtract: 0,
    rShoulderProtract: 0,
    lFistCurl: 0.18,
    rFistCurl: 0.18,
    lLegSwing: 0,
    rLegSwing: 0,
    lLegSpread: p.stanceLegSpread,
    rLegSpread: -p.stanceLegSpread,
    lLegYaw: 0,
    rLegYaw: 0,
    lKnee: 0,
    rKnee: 0,
    lAnkle: 0,
    rAnkle: 0,
    spinePitch: p.stancePosturePitch * 0.75,
    spineYaw: 0,
    spineRoll: 0,
    spineMidPitch: p.stancePosturePitch * 0.75,
    spineMidYaw: 0,
    spineMidRoll: 0,
    headPitch: -p.stancePosturePitch * 0.45,
    headYaw: 0,
    headRoll: 0,
    earFlop: 0,
    lEarPitch: 0,
    rEarPitch: 0,
    lEarRoll: 0,
    rEarRoll: 0,
    lEarTipPitch: 0,
    rEarTipPitch: 0,
    jawOpen: 0.02,
    tonguePitch: 0,
    tongueWag: 0,
    collarSwingX: 0,
    collarSwingZ: 0,
    tailWagY: 0,
    tailWagX: p.tailBasePitch,
    tailTipWagY: 0,
    tailTipWagX: p.tailBasePitch,
    weaponRotX: 0,
    weaponRotY: 0,
    weaponRotZ: 0,
  };
}

function createZeroCustomSkeletalVelocity(): CustomSkeletalPoseState {
  return {
    pelvisPitch: 0,
    pelvisYaw: 0,
    pelvisRoll: 0,
    lArmDrop: 0,
    rArmDrop: 0,
    lArmSwing: 0,
    rArmSwing: 0,
    lArmSpread: 0,
    rArmSpread: 0,
    lElbow: 0,
    rElbow: 0,
    lWristFlex: 0,
    rWristFlex: 0,
    lWristDrop: 0,
    rWristDrop: 0,
    lShoulderShrug: 0,
    rShoulderShrug: 0,
    lShoulderProtract: 0,
    rShoulderProtract: 0,
    lFistCurl: 0,
    rFistCurl: 0,
    lLegSwing: 0,
    rLegSwing: 0,
    lLegSpread: 0,
    rLegSpread: 0,
    lLegYaw: 0,
    rLegYaw: 0,
    lKnee: 0,
    rKnee: 0,
    lAnkle: 0,
    rAnkle: 0,
    spinePitch: 0,
    spineYaw: 0,
    spineRoll: 0,
    spineMidPitch: 0,
    spineMidYaw: 0,
    spineMidRoll: 0,
    headPitch: 0,
    headYaw: 0,
    headRoll: 0,
    earFlop: 0,
    lEarPitch: 0,
    rEarPitch: 0,
    lEarRoll: 0,
    rEarRoll: 0,
    lEarTipPitch: 0,
    rEarTipPitch: 0,
    jawOpen: 0,
    tonguePitch: 0,
    tongueWag: 0,
    collarSwingX: 0,
    collarSwingZ: 0,
    tailWagY: 0,
    tailWagX: 0,
    tailTipWagY: 0,
    tailTipWagX: 0,
    weaponRotX: 0,
    weaponRotY: 0,
    weaponRotZ: 0,
  };
}

function resetCustomSkeletalState(
  out: CustomSkeletalPoseState,
  animal: AnimalId = 'corgi'
): CustomSkeletalPoseState {
  const p = SPECIES_SKEL_PROFILE[animal] ?? SPECIES_SKEL_PROFILE.corgi;
  out.pelvisPitch = p.stancePosturePitch * 0.25;
  out.pelvisYaw = 0;
  out.pelvisRoll = 0;
  out.lArmDrop = -p.idleArmDrop;
  out.rArmDrop = p.idleArmDrop;
  out.lArmSwing = -0.14;
  out.rArmSwing = -0.14;
  out.lArmSpread = -0.06;
  out.rArmSpread = 0.06;
  out.lElbow = -p.idleElbow;
  out.rElbow = p.idleElbow;
  out.lWristFlex = -0.05;
  out.rWristFlex = 0.05;
  out.lWristDrop = 0;
  out.rWristDrop = 0;
  out.lShoulderShrug = 0;
  out.rShoulderShrug = 0;
  out.lShoulderProtract = 0;
  out.rShoulderProtract = 0;
  out.lFistCurl = 0.18;
  out.rFistCurl = 0.18;
  out.lLegSwing = 0;
  out.rLegSwing = 0;
  out.lLegSpread = p.stanceLegSpread;
  out.rLegSpread = -p.stanceLegSpread;
  out.lLegYaw = 0;
  out.rLegYaw = 0;
  out.lKnee = 0;
  out.rKnee = 0;
  out.lAnkle = 0;
  out.rAnkle = 0;
  out.spinePitch = p.stancePosturePitch * 0.75;
  out.spineYaw = 0;
  out.spineRoll = 0;
  out.spineMidPitch = p.stancePosturePitch * 0.75;
  out.spineMidYaw = 0;
  out.spineMidRoll = 0;
  out.headPitch = -p.stancePosturePitch * 0.45;
  out.headYaw = 0;
  out.headRoll = 0;
  out.earFlop = 0;
  out.lEarPitch = 0;
  out.rEarPitch = 0;
  out.lEarRoll = 0;
  out.rEarRoll = 0;
  out.lEarTipPitch = 0;
  out.rEarTipPitch = 0;
  out.jawOpen = 0.02;
  out.tonguePitch = 0;
  out.tongueWag = 0;
  out.collarSwingX = 0;
  out.collarSwingZ = 0;
  out.tailWagY = 0;
  out.tailWagX = p.tailBasePitch;
  out.tailTipWagY = 0;
  out.tailTipWagX = p.tailBasePitch;
  out.weaponRotX = 0;
  out.weaponRotY = 0;
  out.weaponRotZ = 0;
  return out;
}

const SCRATCH_TARGET_SKEL: CustomSkeletalPoseState = createZeroCustomSkeletalVelocity();
const SCRATCH_GUARD_SKEL: CustomSkeletalPoseState = createZeroCustomSkeletalVelocity();

const MENU_POSE_KEYS: Record<MenuPreviewMove, string> = {
  idle: 'menu_idle',
  celebrate: 'menu_celebrate',
  punch_combo: 'menu_punch_combo',
  dropkick: 'menu_dropkick',
  roundhouse: 'menu_roundhouse',
  sprint: 'menu_sprint',
};

const SPECIES_ULT_POSE_KEYS: Record<AnimalId, string> = {
  corgi: 'ult_corgi',
  croc: 'ult_croc',
  otter: 'ult_otter',
  dino: 'ult_dino',
  golden: 'ult_golden',
  husky: 'ult_husky',
};

const POSE_KEY_INTERN_MAP = new Map<string, string>();
function getWeaponPoseKey(weapon: string, mv: number): string {
  const idxKey = mv === 0 ? '_0' : mv === 1 ? '_1' : '_2';
  let k = POSE_KEY_INTERN_MAP.get(weapon + idxKey);
  if (!k) {
    k = `wep_${weapon}_${mv}`;
    POSE_KEY_INTERN_MAP.set(weapon + idxKey, k);
  }
  return k;
}
function getPrefixedPoseKey(prefix: string, val: string): string {
  const raw = prefix + val;
  let k = POSE_KEY_INTERN_MAP.get(raw);
  if (!k) {
    k = raw;
    POSE_KEY_INTERN_MAP.set(raw, k);
  }
  return k;
}

let SCRATCH_SPRING_VAL = 0;
let SCRATCH_SPRING_VEL = 0;

/**
 * Unconditionally stable 2nd-order damped harmonic spring step (sub-stepped for larger dt so
 * underdamped zeta < 1 preserves crisp overshoot & plush settle across 30/60/144/240 Hz).
 * Writes result into SCRATCH_SPRING_VAL and SCRATCH_SPRING_VEL with zero heap allocations.
 */
function stepSpring1D(
  cur: number,
  vel: number,
  target: number,
  omega: number,
  zeta: number,
  dt: number
): void {
  const clampedDt = Math.min(Math.max(dt, 1 / 480), 0.08);
  const steps = clampedDt > 0.02 ? 2 : 1;
  const h = clampedDt / steps;
  let x = cur;
  let v = vel;
  const oo = omega * omega;
  const f = 1 + 2 * h * zeta * omega;
  const hoo = h * oo;
  const hhoo = h * hoo;
  const detInv = 1 / (f + hhoo);
  for (let i = 0; i < steps; i++) {
    const detX = f * x + h * v + hhoo * target;
    const detV = v + hoo * (target - x);
    x = detX * detInv;
    v = detV * detInv;
  }
  SCRATCH_SPRING_VAL = x;
  SCRATCH_SPRING_VEL = v;
}

function wrapAnglePi(a: number): number {
  let r = (a + Math.PI) % (Math.PI * 2);
  if (r < 0) r += Math.PI * 2;
  return r - Math.PI;
}

function easeInQuad(u: number): number {
  const t = THREE.MathUtils.clamp(u, 0, 1);
  return t * t;
}

function easeOutCubic(u: number): number {
  const t = 1 - THREE.MathUtils.clamp(u, 0, 1);
  return 1 - t * t * t;
}

function easeOutQuint(u: number): number {
  const t = 1 - THREE.MathUtils.clamp(u, 0, 1);
  const t2 = t * t;
  return 1 - t2 * t2 * t;
}

function easeInOutCubic(u: number): number {
  const t = THREE.MathUtils.clamp(u, 0, 1);
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) * 0.5;
}

function smoothStep01(u: number): number {
  const t = THREE.MathUtils.clamp(u, 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * C1-smooth martial-arts S-whip curve (`[0, 1] -> [0, 1]`):
 * - Zero slope at `u = 0` (eliminates `easeOutQuint`'s 5x frame-0 velocity spike leaving a chamber!)
 * - Crisp mid-stroke whip acceleration across 3-5 frames
 * - Cushioned zero-slope lock into `1.0` Kime impact plateau
 */
function whipOutS(u: number): number {
  const t = THREE.MathUtils.clamp(u, 0, 1);
  const inv = 1 - t * t;
  return 1 - inv * inv;
}

interface JoyfulHopSample {
  air: number;
  cushion: number;
  altSway: number;
  yawGroove: number;
}

const SCRATCH_HOP: JoyfulHopSample = {
  air: 0,
  cushion: 0,
  altSway: 0,
  yawGroove: 0,
};

/**
 * C1-continuous 2-phase Pixar/Party-Animals victory hop:
 * - Grounded stance cushion (sin <= 0): feet stay 100% planted (air = 0) while knees & plush body compress
 * - Airborne hang-time arc (sin > 0): Hermite-shaped float plateau at apex with zero takeoff/touchdown cusp
 */
function evaluateJoyfulHop(theta: number): JoyfulHopSample {
  const raw = Math.sin(theta);
  if (raw > 0) {
    SCRATCH_HOP.air = raw * raw * (3 - 2 * raw);
    SCRATCH_HOP.cushion = 0;
  } else {
    const c = -raw;
    SCRATCH_HOP.air = 0;
    SCRATCH_HOP.cushion = c * c * (3 - 2 * c);
  }
  SCRATCH_HOP.altSway = Math.sin(theta * 0.5);
  SCRATCH_HOP.yawGroove = Math.cos(theta * 0.5);
  return SCRATCH_HOP;
}

/**
 * 12-Principles 4-Stage Martial Arts Curve (C1-smooth):
 * 1. [0, windEnd]       Anticipation coil -> -antiAmp
 * 2. [windEnd, snapEnd] Explosive quintic whip -> 1 + overshoot
 * 3. [snapEnd, holdEnd] Crisp apex impact hold / hit-stop silhouette -> 1.0
 * 4. [holdEnd, 1.0]     Cushioned S-curve recovery -> 0.0
 */
function strikeCurve4Stage(
  p: number,
  windEnd: number,
  snapEnd: number,
  holdEnd: number,
  antiAmp = 0.16,
  overshoot = 0.08
): number {
  const t = THREE.MathUtils.clamp(p, 0, 1);
  if (windEnd > 1e-4 && t < windEnd) {
    const u = t / windEnd;
    return -antiAmp * Math.sin(u * Math.PI * 0.5);
  }
  if (t < snapEnd) {
    const u = (t - windEnd) / Math.max(1e-4, snapEnd - windEnd);
    // C1-smooth accelerating martial-arts whip (2u^2 - u^4): 0 slope leaving coil, peak whip velocity
    // past midpoint (u = 0.58, slope = 1.54), and 0-slope lock into apex overshoot!
    const inv = 1 - u * u;
    const whip = 1 - inv * inv;
    return THREE.MathUtils.lerp(-antiAmp, 1 + overshoot, whip);
  }
  if (t < holdEnd) {
    const u = (t - snapEnd) / Math.max(1e-4, holdEnd - snapEnd);
    return THREE.MathUtils.lerp(1 + overshoot, 1.0, easeOutCubic(u));
  }
  const u = (t - holdEnd) / Math.max(1e-4, 1 - holdEnd);
  return 1 - easeInOutCubic(u);
}

interface FourPhaseGaitSample {
  lLegSwing: number;
  rLegSwing: number;
  lKnee: number;
  rKnee: number;
  lAnkle: number;
  rAnkle: number;
  lLegSpread: number;
  rLegSpread: number;
  pelvisYaw: number;
  pelvisRoll: number;
  pelvisPitch: number;
  spineYaw: number;
  spineRoll: number;
  lArmSwing: number;
  rArmSwing: number;
  lElbow: number;
  rElbow: number;
  lWristFlex: number;
  rWristFlex: number;
  gaitLift: number;
  gaitSquash: number;
  bodySwayZ: number;
  headBobPitch: number;
}

const SCRATCH_GAIT: FourPhaseGaitSample = {
  lLegSwing: 0,
  rLegSwing: 0,
  lKnee: 0,
  rKnee: 0,
  lAnkle: 0,
  rAnkle: 0,
  lLegSpread: 0,
  rLegSpread: 0,
  pelvisYaw: 0,
  pelvisRoll: 0,
  pelvisPitch: 0,
  spineYaw: 0,
  spineRoll: 0,
  lArmSwing: 0,
  rArmSwing: 0,
  lElbow: 0,
  rElbow: 0,
  lWristFlex: 0,
  rWristFlex: 0,
  gaitLift: 0,
  gaitSquash: 0,
  bodySwayZ: 0,
  headBobPitch: 0,
};

/**
 * Evaluates a true Disney/Party-Animals 4-Phase Bipedal Gait Cycle (Contact -> Down -> Passing -> Up):
 * - phi = 0:      Left Passing (left high-knee swinging forward, right stance pushing through vertical)
 * - phi = PI/4:   Up / Push-off Peak (right ankle pushes off -> PEAK vertical lift & slight flight stretch)
 * - phi = PI/2:   Left Contact (left heel/paw strikes forward -amp, right leg extended back +amp)
 * - phi = 3*PI/4: Left Down / Absorption (lowest pelvis dip, cushioned stance knee flexion, plush stomp squash, lateral hip load)
 * - phi = PI:     Right Passing (symmetric half-cycle)
 */
function evaluateFourPhaseGait(
  phase: number,
  runIntensity: number,
  isSprinting: boolean | number,
  prof: SpeciesSkelProfile,
  isHuskyPrance: boolean
): FourPhaseGaitSample {
  const g = SCRATCH_GAIT;
  const runClamped = THREE.MathUtils.clamp(runIntensity, 0, 1.15);
  const sp =
    typeof isSprinting === 'number'
      ? THREE.MathUtils.clamp(isSprinting, 0, 1)
      : isSprinting
      ? 1
      : 0;
  const legAmp = THREE.MathUtils.lerp(0.58, prof.maxSprintFemur, THREE.MathUtils.clamp(runClamped, 0, 1));

  const s1 = Math.sin(phase);
  const c1 = Math.cos(phase);
  const s2 = Math.sin(phase * 2);
  const c2 = Math.cos(phase * 2);

  // Asymmetric femur swing: stance sweeps back with steady ground traction while swing whips forward briskly
  const lThighWave = -s1 - 0.11 * c2;
  const rThighWave = s1 - 0.11 * c2;
  g.lLegSwing = THREE.MathUtils.clamp(lThighWave * legAmp, -prof.maxSprintFemur * 1.03, prof.maxSprintFemur * 0.96);
  g.rLegSwing = THREE.MathUtils.clamp(rThighWave * legAmp, -prof.maxSprintFemur * 1.03, prof.maxSprintFemur * 0.96);

  // Two-humped biomechanical knee flexion per leg:
  // 1) High-knee swing-through chamber peaking slightly ahead of Passing (cos(phi + 0.28) > 0)
  // 2) Cushioned weight-absorption knee bend during Down/Recoil right after Contact (phi ~ 3*PI/4)
  const chamberBase = THREE.MathUtils.lerp(0.76, 1.02, sp);
  const computeLegKnee = (phi: number): number => {
    const swingChamber = Math.pow(Math.max(0, Math.cos(phi + 0.28)), 1.55);
    const downCushion = Math.pow(Math.max(0, Math.sin(phi - Math.PI * 0.25)), 2.2) * Math.max(0, -Math.cos(phi));
    const chamberAmp = chamberBase * (isHuskyPrance ? 1.08 : 1.0) * prof.legSwingScale;
    const absorbAmp = (0.24 + 0.08 * prof.stompWeight) * Math.min(1, runClamped);
    return Math.min(prof.maxKneeBend, swingChamber * chamberAmp + downCushion * absorbAmp + 0.03);
  };
  g.lKnee = computeLegKnee(phase);
  g.rKnee = computeLegKnee(phase + Math.PI);

  // Ankle / Corgi rig_tibia_02 foot articulation:
  // Dorsiflexion (-0.20 toe-up) reaching into Contact (phi ~ PI/2), flat (0) in Down, plantarflexion (+0.26 toe-off) at Push-off (phi ~ 5*PI/4)
  const computeAnkle = (phi: number): number => {
    const toeUp = -Math.pow(Math.max(0, Math.sin(phi - 0.15)), 1.6) * 0.2;
    const toeOff = Math.pow(Math.max(0, -Math.sin(phi - 0.35)), 1.5) * 0.27;
    return (toeUp + toeOff) * Math.min(1, runClamped);
  };
  g.lAnkle = computeAnkle(phase);
  g.rAnkle = computeAnkle(phase + Math.PI);

  // Subtle lateral swing-foot clearance flare + baseline species hip stance width
  g.lLegSpread = prof.stanceLegSpread + Math.max(0, c1) * 0.065;
  g.rLegSpread = -prof.stanceLegSpread - Math.max(0, -c1) * 0.065;

  // Vertical 4-phase bounce:
  // - Throughout Contact -> Down/Absorption -> Passing (s2 <= 0), planted stance foot stays 100% FLUSH on the floor (gaitLift = 0.000m)!
  // - During Passing -> Up/Push-off -> Flight (s2 > 0), stance ankle drives a crisp, low athletic push-off (zero floaty pogo-hop!)
  const flightWave = Math.max(0, s2);
  const sprintFlight = flightWave * flightWave * (3 - 2 * flightWave);
  const walkFlight = Math.pow(flightWave, 1.35);
  const shapedFlight = THREE.MathUtils.lerp(walkFlight, sprintFlight, sp);
  const liftAmp = THREE.MathUtils.lerp(0.013, 0.044, sp) * prof.strideBounce * Math.min(1.06, runClamped);
  g.gaitLift = shapedFlight * liftAmp;
  const bounceNorm = 0.5 + 0.5 * s2;

  // Plush squash synced to Down/Absorption (-squash on foot impact absorption, +stretch on Push-off flight)
  g.gaitSquash = (s2 * 0.058 - Math.max(0, -s2) * 0.042 * prof.stompWeight) * Math.min(1, runClamped);

  // Lateral weight shift onto planted foot (at phi = 3*PI/4 Left Down, sin(phi - PI/4) = +1 -> lean Left: rz < 0)
  const supportLeft = Math.sin(phase - Math.PI * 0.25);
  g.bodySwayZ = -supportLeft * THREE.MathUtils.lerp(0.06, 0.075, sp) * prof.pelvisSway;

  // Contrapposto hip tilt & counter-rotating pelvis vs thorax twist:
  // Bold pelvic stride yaw amplifies visible alternating paw separation (especially on Corgi!)
  g.pelvisYaw = -s1 * THREE.MathUtils.lerp(0.22, 0.31, sp) * prof.pelvisSway * Math.min(1.1, runClamped);
  g.pelvisRoll = supportLeft * 0.095 * prof.pelvisSway * Math.min(1.1, runClamped);
  g.pelvisPitch = (0.06 + (1 - bounceNorm) * 0.045) * Math.min(1.1, runClamped);

  g.spineYaw = s1 * THREE.MathUtils.lerp(0.25, 0.38, sp) * Math.min(1.1, runClamped);
  g.spineRoll = -supportLeft * 0.075 * prof.pelvisSway * Math.min(1.1, runClamped);

  // True 90°-bent-elbow sagittal sprinter arm pump (XZY shoulder solver: armSwing < 0 = FORWARD +Z/UP +Y on BOTH arms!):
  // When Left leg is forward (s1 = +1), Right arm drives HIGH FORWARD (rArmSwing < 0) while Left arm drives BACK (lArmSwing > 0)!
  const armWave = Math.sin(phase - 0.14);
  const sagAmp = THREE.MathUtils.lerp(0.46, 0.74, sp) * Math.min(1.08, runClamped);
  const baseFwdBias = THREE.MathUtils.lerp(-0.24, -0.38, sp);
  g.lArmSwing = baseFwdBias + armWave * sagAmp;
  g.rArmSwing = baseFwdBias - armWave * sagAmp;
  const lFwdPump = Math.max(0, -armWave);
  const rFwdPump = Math.max(0, armWave);
  const baseBend = THREE.MathUtils.lerp(0.84, 1.06, sp);
  const pumpBend = THREE.MathUtils.lerp(0.22, 0.34, sp);
  g.lElbow = -(baseBend + lFwdPump * pumpBend);
  g.rElbow = baseBend + rFwdPump * pumpBend;

  // Crisp sprinter wrist lock
  const wristWave = Math.cos(phase - 0.28);
  g.lWristFlex = -0.1 - wristWave * 0.16 * Math.min(1, runClamped);
  g.rWristFlex = 0.1 + wristWave * 0.16 * Math.min(1, runClamped);

  // Rhythmic forward-back stride head-bob (2x stride frequency, pronounced on Dino/Croc!)
  g.headBobPitch = -s2 * prof.headBobGain * Math.min(1.1, runClamped);

  return g;
}

/**
 * Blends `target` toward an authentic Orthodox Pro-Fighter / Boxer Ready Stance (`w` in [0..1]):
 * - 3/4 bladed staggered feet (Lead Left +X foot forward, Rear Right -X foot braced back), springy loaded knees
 * - Bladed pelvis/thorax (`yaw < 0` turns Lead Left +X shoulder forward & cocks Rear Right -X power hand back!)
 * - Chin tucked & eyes counter-rotated (`headYaw > 0`) to lock dead-ahead over lead left shoulder
 * - Elbows tucked tight to ribs & clenched fists raised in high cheek / lead-probe boxing guard
 */
function blendProFighterGuardPose(
  target: CustomSkeletalPoseState,
  time: number,
  idPhase: number,
  prof: SpeciesSkelProfile,
  hasWeapon: boolean,
  w: number,
  weaponType: WeaponType | null = null
): void {
  if (w <= 0.001) return;
  const bob = Math.sin(time * 8.6 + idPhase);
  const shift = Math.sin(time * 4.3 + idPhase);
  const crouchPulse = Math.max(0, -bob);
  const isRanged =
    weaponType === 'freeze' ||
    weaponType === 'taser' ||
    weaponType === 'plunger' ||
    weaponType === 'leaf_blower';
  const twoHandRanged = weaponType === 'plunger' || weaponType === 'leaf_blower';

  // Squared-up marksman stance for ranged weapons so muzzle aims dead-ahead along +Z; bladed boxer stance otherwise!
  const gPelvisYaw = isRanged ? -0.04 - shift * 0.015 : -0.28 - shift * 0.035;
  const gPelvisPitch = 0.09 + crouchPulse * 0.03;
  const gPelvisRoll = -shift * 0.04;
  const gSpineYaw = isRanged ? 0.04 + shift * 0.015 : -0.2 - shift * 0.03;
  const gSpinePitch = (isRanged ? 0.1 : 0.16) + prof.stancePosturePitch * 0.5 + crouchPulse * 0.035;
  const gSpineRoll = shift * 0.03;
  const gHeadYaw = isRanged ? 0.02 : 0.44 + shift * 0.05;
  const gHeadPitch = -0.07 - crouchPulse * 0.02;
  const gHeadRoll = isRanged ? 0.015 : 0.04;

  const gLLegSwing = ((isRanged ? -0.22 : -0.34) - shift * 0.05) * prof.legSwingScale;
  const gRLegSwing = ((isRanged ? 0.24 : 0.36) + shift * 0.05) * prof.legSwingScale;
  const gLLegSpread = Math.max(0.11, prof.stanceLegSpread + 0.07);
  const gRLegSpread = -Math.max(0.11, prof.stanceLegSpread + 0.07);
  const gRLegYaw = isRanged ? 0.08 : 0.18;
  const gLKnee = 0.28 + crouchPulse * 0.09 + Math.max(0, shift) * 0.05;
  const gRKnee = 0.32 + crouchPulse * 0.09 + Math.max(0, -shift) * 0.05;
  const gRAnkle = 0.14 + Math.max(0, bob) * 0.05;

  const gLArmDrop = -prof.ribArmDrop * (twoHandRanged ? 0.86 : 0.92);
  const gRArmDrop = prof.ribArmDrop * (isRanged ? 0.92 : hasWeapon ? 0.84 : 0.95);
  const gLArmSwing = twoHandRanged ? -1.14 + bob * 0.03 : -0.9 + bob * 0.05;
  const gRArmSwing = isRanged ? -0.94 + bob * 0.025 : hasWeapon ? -0.86 + bob * 0.04 : -0.78 - bob * 0.04;
  const gLArmSpread = twoHandRanged ? -0.36 : -0.22;
  const gRArmSpread = isRanged ? 0.1 : hasWeapon ? 0.12 : 0.34;
  const gLElbow = twoHandRanged ? -0.66 : -1.26;
  const gRElbow = isRanged ? 0.68 : hasWeapon ? 0.92 : 1.38;

  target.pelvisYaw = THREE.MathUtils.lerp(target.pelvisYaw, gPelvisYaw, w);
  target.pelvisPitch = THREE.MathUtils.lerp(target.pelvisPitch, gPelvisPitch, w);
  target.pelvisRoll = THREE.MathUtils.lerp(target.pelvisRoll, gPelvisRoll, w);
  target.spineYaw = THREE.MathUtils.lerp(target.spineYaw, gSpineYaw, w);
  target.spinePitch = THREE.MathUtils.lerp(target.spinePitch, gSpinePitch, w);
  target.spineRoll = THREE.MathUtils.lerp(target.spineRoll, gSpineRoll, w);
  target.headYaw = THREE.MathUtils.lerp(target.headYaw, gHeadYaw, w);
  target.headPitch = THREE.MathUtils.lerp(target.headPitch, gHeadPitch, w);
  target.headRoll = THREE.MathUtils.lerp(target.headRoll, gHeadRoll, w);

  target.lLegSwing = THREE.MathUtils.lerp(target.lLegSwing, gLLegSwing, w);
  target.rLegSwing = THREE.MathUtils.lerp(target.rLegSwing, gRLegSwing, w);
  target.lLegSpread = THREE.MathUtils.lerp(target.lLegSpread, gLLegSpread, w);
  target.rLegSpread = THREE.MathUtils.lerp(target.rLegSpread, gRLegSpread, w);
  target.rLegYaw = THREE.MathUtils.lerp(target.rLegYaw, gRLegYaw, w);
  target.lKnee = THREE.MathUtils.lerp(target.lKnee, gLKnee, w);
  target.rKnee = THREE.MathUtils.lerp(target.rKnee, gRKnee, w);
  target.rAnkle = THREE.MathUtils.lerp(target.rAnkle, gRAnkle, w);

  target.lShoulderShrug = THREE.MathUtils.lerp(target.lShoulderShrug, 0.12, w);
  target.rShoulderShrug = THREE.MathUtils.lerp(target.rShoulderShrug, 0.14, w);
  target.lShoulderProtract = THREE.MathUtils.lerp(target.lShoulderProtract, 0.16, w);
  target.rShoulderProtract = THREE.MathUtils.lerp(target.rShoulderProtract, -0.06, w);
  target.lArmDrop = THREE.MathUtils.lerp(target.lArmDrop, gLArmDrop, w);
  target.rArmDrop = THREE.MathUtils.lerp(target.rArmDrop, gRArmDrop, w);
  target.lArmSwing = THREE.MathUtils.lerp(target.lArmSwing, gLArmSwing, w);
  target.rArmSwing = THREE.MathUtils.lerp(target.rArmSwing, gRArmSwing, w);
  target.lArmSpread = THREE.MathUtils.lerp(target.lArmSpread, gLArmSpread, w);
  target.rArmSpread = THREE.MathUtils.lerp(target.rArmSpread, gRArmSpread, w);
  target.lElbow = THREE.MathUtils.lerp(target.lElbow, gLElbow, w);
  target.rElbow = THREE.MathUtils.lerp(target.rElbow, gRElbow, w);
  target.lWristFlex = THREE.MathUtils.lerp(target.lWristFlex, -0.1, w);
  target.rWristFlex = THREE.MathUtils.lerp(target.rWristFlex, 0.1, w);
  target.lFistCurl = THREE.MathUtils.lerp(target.lFistCurl, 0.96, w);
  target.rFistCurl = THREE.MathUtils.lerp(target.rFistCurl, 0.98, w);
}

interface OrganicIdleSample {
  breath: number;
  weightShift: number;
  bodyLift: number;
  bodySquash: number;
  pelvisRoll: number;
  pelvisYaw: number;
  lKnee: number;
  rKnee: number;
  spinePitch: number;
  spineYaw: number;
  spineRoll: number;
  headPitch: number;
  headYaw: number;
  headRoll: number;
  lEarPitch: number;
  rEarPitch: number;
  lEarRoll: number;
  rEarRoll: number;
  tailWagY: number;
  tailWagX: number;
}

const SCRATCH_IDLE: OrganicIdleSample = {
  breath: 0,
  weightShift: 0,
  bodyLift: 0,
  bodySquash: 0,
  pelvisRoll: 0,
  pelvisYaw: 0,
  lKnee: 0,
  rKnee: 0,
  spinePitch: 0,
  spineYaw: 0,
  spineRoll: 0,
  headPitch: 0,
  headYaw: 0,
  headRoll: 0,
  lEarPitch: 0,
  rEarPitch: 0,
  lEarRoll: 0,
  rEarRoll: 0,
  tailWagY: 0,
  tailWagX: 0,
};

/**
 * Multi-harmonic non-repeating organic living idle:
 * - Asymmetric diaphragmatic breathing (quicker fuller chest inhale, cushioned relaxed exhale)
 * - Slow contrapposto weight shifting from left foot to right foot with knee softening
 * - Occasional curious micro-glances, head tilts & spontaneous asymmetric ear twitches
 */
function evaluateOrganicIdle(
  time: number,
  idPhase: number,
  animal: AnimalId,
  prof: SpeciesSkelProfile
): OrganicIdleSample {
  const out = SCRATCH_IDLE;

  // 1. Multi-harmonic asymmetric diaphragmatic breathing (incommensurate frequencies avoid metronome loops)
  const bPhase = time * 2.25 + idPhase;
  const rawBreath =
    0.64 * Math.sin(bPhase) +
    0.22 * Math.sin(bPhase * 2 - 0.55) +
    0.2 * Math.sin(time * 1.41 + idPhase * 1.63);
  out.breath = rawBreath;
  out.bodyLift = rawBreath * 0.014;
  out.bodySquash = rawBreath * 0.028;

  // 2. Slow contrapposto hip weight-shift (tanh plateau settles naturally onto one foot, then shifts across)
  const shiftSignal =
    Math.sin(time * 0.79 + idPhase * 0.9) + 0.38 * Math.sin(time * 1.31 + idPhase * 1.7);
  const shift = Math.tanh(shiftSignal * 1.25); // -1 = resting on Right leg, +1 = resting on Left leg
  out.weightShift = shift;
  out.pelvisRoll = shift * 0.048 * prof.idleSwagger;
  out.pelvisYaw = Math.sin(time * 0.67 + idPhase) * 0.055 * prof.idleSwagger;
  // Relaxed (unloaded) leg softens its knee slightly while supporting leg stays straight
  out.lKnee = Math.max(0, -shift) * 0.105;
  out.rKnee = Math.max(0, shift) * 0.105;

  // 3. Chest expansion & contrapposto spine counter-curve
  out.spinePitch = prof.stancePosturePitch * 0.75 - rawBreath * 0.026;
  out.spineRoll = -shift * 0.042 * prof.idleSwagger;
  out.spineYaw = Math.sin(time * 0.93 + idPhase * 1.2) * 0.068 * prof.idleSwagger - out.pelvisYaw * 0.45;

  // 4. Curious attention glances & cheeky head tilts (held plateaus rather than constant pendulum sweep)
  const lookSignal =
    Math.sin(time * 0.61 + idPhase * 1.4) + 0.45 * Math.sin(time * 1.49 + idPhase * 2.3);
  const lookPlateau = Math.tanh(lookSignal * 1.4);
  const nodWave = Math.sin(time * 1.13 + idPhase * 0.8) * 0.5 + Math.sin(time * 1.97 + idPhase) * 0.5;
  const tiltWave = Math.tanh(Math.sin(time * 0.73 + idPhase * 2.1) * 1.6);

  out.headPitch = -prof.stancePosturePitch * 0.45 + rawBreath * 0.018 + nodWave * 0.036;
  out.headYaw = lookPlateau * 0.135 * prof.idleSwagger;
  out.headRoll =
    (tiltWave * 0.062 + (animal === 'husky' || animal === 'corgi' ? tiltWave * 0.048 : 0)) *
    prof.curiousTiltGain;

  // 5. Spontaneous asymmetric ear micro-twitches & curious ear perks
  const twitchL = Math.pow(Math.max(0, Math.sin(time * 1.87 + idPhase * 2.9)), 14) * 0.22;
  const twitchR = Math.pow(Math.max(0, Math.sin(time * 2.23 + idPhase * 1.7 + 1.9)), 16) * 0.22;
  const baseEarBreath = Math.sin(bPhase - 0.55) * 0.055;
  const earScale = Math.max(0.65, prof.earBounceScale);
  out.lEarPitch = (baseEarBreath - twitchL + tiltWave * 0.045) * earScale;
  out.rEarPitch = (baseEarBreath - twitchR - tiltWave * 0.045) * earScale;
  out.lEarRoll = (-0.03 - twitchL * 0.45 + Math.max(0, lookPlateau) * 0.08) * prof.curiousTiltGain;
  out.rEarRoll = (0.03 + twitchR * 0.45 + Math.min(0, lookPlateau) * 0.08) * prof.curiousTiltGain;

  // 6. Organic multi-harmonic tail sway (cheerful irregular wag for dogs/otter, slow weighty sweep for croc/dino)
  const isReptile = animal === 'croc' || animal === 'dino';
  const wagFreq = isReptile ? 2.15 : 4.15;
  const wagMod = 0.68 + 0.32 * Math.sin(time * 0.71 + idPhase * 1.5);
  out.tailWagY =
    (Math.sin(time * wagFreq + idPhase) * 0.24 +
      Math.sin(time * (wagFreq * 0.53) + idPhase * 1.9) * 0.08) *
    wagMod *
    prof.tailWagScale;
  out.tailWagX = prof.tailBasePitch + rawBreath * 0.035 + wagMod * 0.03;

  return out;
}

/**
 * Deterministic irregular blink cadence (2.4s..4.9s intervals + occasional natural double-blink)
 * so characters never blink like synchronized metronomes.
 */
function isOrganicBlinkActive(time: number, blinkOffset: number): boolean {
  const t = time + blinkOffset * 1.37;
  // Warp time slightly with a slow smooth modulation so inter-blink intervals vary organically (2.5s..4.6s)
  const warped = t + Math.sin(t * 0.43 + blinkOffset) * 0.72 + Math.sin(t * 0.19) * 0.45;
  const cycleIdx = Math.floor(warped / 3.45);
  const localT = warped - cycleIdx * 3.45;
  if (localT >= 0 && localT < 0.13) return true;
  // Every ~3rd cycle, add a natural quick second flutter-blink!
  if (((cycleIdx * 7 + Math.round(blinkOffset * 3)) % 3) === 0 && localT >= 0.24 && localT < 0.35) {
    return true;
  }
  return false;
}

const SCRATCH_CHAR_EULER = new THREE.Euler(0, 0, 0, 'YXZ');
const SCRATCH_CHAR_QUAT = new THREE.Quaternion();
const SCRATCH_INV_WORLD = new THREE.Quaternion();
const SCRATCH_LOCAL_DELTA = new THREE.Quaternion();
const SCRATCH_ATTACH_OFFSET = new THREE.Vector3();
const SCRATCH_BONE_WORLD = new THREE.Vector3();
const SCRATCH_GRIP_POS = new THREE.Vector3();
const SCRATCH_SCALE_VEC = new THREE.Vector3();
const SCRATCH_QUAT_TMP = new THREE.Quaternion();
const SCRATCH_BONE_DELTA_QUAT = new THREE.Quaternion();
const SCRATCH_BASE_CAPE_QUAT = new THREE.Quaternion();
const SCRATCH_X_AXIS = new THREE.Vector3(1, 0, 0);
const SCRATCH_CHAIN_MAT = new THREE.Matrix4();
const SCRATCH_THORAX_MAT = new THREE.Matrix4();
const SCRATCH_BONE_CHAIN: THREE.Object3D[] = [];
const SCRATCH_ELBOW_POS = new THREE.Vector3();
const SCRATCH_FOREARM_DIR = new THREE.Vector3();
const SCRATCH_FIST_UP_HINT = new THREE.Vector3();
const SCRATCH_WEP_RIGHT = new THREE.Vector3();
const SCRATCH_WEP_UP = new THREE.Vector3();
const SCRATCH_WEP_BASIS = new THREE.Matrix4();
const SCRATCH_WEP_OFFSET_QUAT = new THREE.Quaternion();
const HELD_WEAPON_DYNAMIC_NAMES = new Set([
  '__fuseSpark',
  '__bombAura',
  '__bombRing',
  '__candyOrbiters',
  '__candyStar',
  'turbineFanL',
  'turbineFanR',
]);

function isRangedWeaponType(w: WeaponType | null): boolean {
  return w === 'freeze' || w === 'taser' || w === 'plunger' || w === 'leaf_blower';
}

function getWeaponBaseGripPitch(w: WeaponType | null): number {
  if (!w) return 0;
  if (isRangedWeaponType(w)) return -0.22;
  if (w === 'shovel') return -0.64;
  if (w === 'bomb' || w === 'sticky_bomb' || w === 'banana' || w === 'candy') return -0.46;
  return -1.06;
}

interface CachedRigBones {
  pelvis?: CustomBoneBinding;
  spineA?: CustomBoneBinding;
  spineB?: CustomBoneBinding;
  thorax?: CustomBoneBinding;
  head?: CustomBoneBinding;
  cranium?: CustomBoneBinding;
  pinnaL1?: CustomBoneBinding;
  pinnaL2?: CustomBoneBinding;
  pinnaL3?: CustomBoneBinding;
  pinnaL4?: CustomBoneBinding;
  pinnaR1?: CustomBoneBinding;
  pinnaR2?: CustomBoneBinding;
  pinnaR3?: CustomBoneBinding;
  pinnaR4?: CustomBoneBinding;
  jaw?: CustomBoneBinding;
  lingual2?: CustomBoneBinding;
  lingual3?: CustomBoneBinding;
  hasClavicle: boolean;
  clavicleL?: CustomBoneBinding;
  clavicleR?: CustomBoneBinding;
  humerusL?: CustomBoneBinding;
  radiusL?: CustomBoneBinding;
  carpusL?: CustomBoneBinding;
  humerusR?: CustomBoneBinding;
  radiusR?: CustomBoneBinding;
  carpusR?: CustomBoneBinding;
  hasDigits: boolean;
  digitL1?: CustomBoneBinding;
  digitL2?: CustomBoneBinding;
  digitL3?: CustomBoneBinding;
  pollexL1?: CustomBoneBinding;
  pollexL2?: CustomBoneBinding;
  digitR1?: CustomBoneBinding;
  digitR2?: CustomBoneBinding;
  digitR3?: CustomBoneBinding;
  pollexR1?: CustomBoneBinding;
  pollexR2?: CustomBoneBinding;
  femurL?: CustomBoneBinding;
  tibiaL1?: CustomBoneBinding;
  tibiaL2?: CustomBoneBinding;
  femurR?: CustomBoneBinding;
  tibiaR1?: CustomBoneBinding;
  tibiaR2?: CustomBoneBinding;
  neckband2?: CustomBoneBinding;
  tail1?: CustomBoneBinding;
  tail2?: CustomBoneBinding;
  gripL?: CustomBoneBinding;
  gripR?: CustomBoneBinding;
  thoraxChain: THREE.Object3D[] | null;
  craniumSubChain: THREE.Object3D[] | null;
  craniumFullChain: THREE.Object3D[] | null;
  gripLSubChain: THREE.Object3D[] | null;
  gripLFullChain: THREE.Object3D[] | null;
  gripRSubChain: THREE.Object3D[] | null;
  gripRFullChain: THREE.Object3D[] | null;
  invCraniumRestQuat: THREE.Quaternion;
  invThoraxRestQuat: THREE.Quaternion;
}

function buildTopDownChain(
  leaf: THREE.Object3D | undefined,
  stopAt: THREE.Object3D | undefined
): THREE.Object3D[] | null {
  if (!leaf || !stopAt) return null;
  const rev: THREE.Object3D[] = [];
  let cur: THREE.Object3D | null = leaf;
  while (cur && cur !== stopAt) {
    rev.push(cur);
    cur = cur.parent;
  }
  if (cur !== stopAt || rev.length === 0) return null;
  rev.reverse();
  return rev;
}

function buildCachedRigBones(
  bones: Map<string, CustomBoneBinding>,
  container: THREE.Object3D,
  craniumRestQuat: THREE.Quaternion,
  thoraxRestQuat: THREE.Quaternion
): CachedRigBones {
  const thorax = bones.get('rig_thorax');
  const cranium = bones.get('rig_cranium');
  const gripL = bones.get('ik_grip_l') ?? bones.get('ik_anchor_l') ?? bones.get('rig_carpus_l');
  const gripR = bones.get('ik_grip_r') ?? bones.get('ik_anchor_r') ?? bones.get('rig_carpus_r');
  const thoraxBone = thorax?.bone;

  return {
    pelvis: bones.get('rig_pelvis'),
    spineA: bones.get('rig_spine_a'),
    spineB: bones.get('rig_spine_b'),
    thorax,
    head: bones.get('rig_cervical_a') ?? cranium,
    cranium,
    pinnaL1: bones.get('rig_pinna_l_01'),
    pinnaL2: bones.get('rig_pinna_l_02'),
    pinnaL3: bones.get('rig_pinna_l_03'),
    pinnaL4: bones.get('rig_pinna_l_04'),
    pinnaR1: bones.get('rig_pinna_r_01'),
    pinnaR2: bones.get('rig_pinna_r_02'),
    pinnaR3: bones.get('rig_pinna_r_03'),
    pinnaR4: bones.get('rig_pinna_r_04'),
    jaw: bones.get('rig_jaw_01'),
    lingual2: bones.get('rig_lingual_02'),
    lingual3: bones.get('rig_lingual_03'),
    hasClavicle: bones.has('rig_clavicle_l'),
    clavicleL: bones.get('rig_clavicle_l'),
    clavicleR: bones.get('rig_clavicle_r'),
    humerusL: bones.get('rig_humerus_l'),
    radiusL: bones.get('rig_radius_l'),
    carpusL: bones.get('rig_carpus_l'),
    humerusR: bones.get('rig_humerus_r'),
    radiusR: bones.get('rig_radius_r'),
    carpusR: bones.get('rig_carpus_r'),
    hasDigits: bones.has('rig_digit_l_01'),
    digitL1: bones.get('rig_digit_l_01'),
    digitL2: bones.get('rig_digit_l_02'),
    digitL3: bones.get('rig_digit_l_03'),
    pollexL1: bones.get('rig_pollex_l_01'),
    pollexL2: bones.get('rig_pollex_l_02'),
    digitR1: bones.get('rig_digit_r_01'),
    digitR2: bones.get('rig_digit_r_02'),
    digitR3: bones.get('rig_digit_r_03'),
    pollexR1: bones.get('rig_pollex_r_01'),
    pollexR2: bones.get('rig_pollex_r_02'),
    femurL: bones.get('rig_femur_l'),
    tibiaL1: bones.get('rig_tibia_l_01'),
    tibiaL2: bones.get('rig_tibia_l_02'),
    femurR: bones.get('rig_femur_r'),
    tibiaR1: bones.get('rig_tibia_r_01'),
    tibiaR2: bones.get('rig_tibia_r_02'),
    neckband2: bones.get('rig_neckband_02'),
    tail1: bones.get('rig_tail_01'),
    tail2: bones.get('rig_tail_02'),
    gripL,
    gripR,
    thoraxChain: buildTopDownChain(thoraxBone, container),
    craniumSubChain: buildTopDownChain(cranium?.bone, thoraxBone),
    craniumFullChain: buildTopDownChain(cranium?.bone, container),
    gripLSubChain: buildTopDownChain(gripL?.bone, thoraxBone),
    gripLFullChain: buildTopDownChain(gripL?.bone, container),
    gripRSubChain: buildTopDownChain(gripR?.bone, thoraxBone),
    gripRFullChain: buildTopDownChain(gripR?.bone, container),
    invCraniumRestQuat: craniumRestQuat.clone().invert(),
    invThoraxRestQuat: thoraxRestQuat.clone().invert(),
  };
}

function getBindingInvRestWorldQuat(binding: CustomBoneBinding): THREE.Quaternion {
  let inv = (binding as CustomBoneBinding & { __invRestWorldQuat?: THREE.Quaternion }).__invRestWorldQuat;
  if (!inv) {
    inv = binding.restWorldQuat.clone().invert();
    (binding as CustomBoneBinding & { __invRestWorldQuat?: THREE.Quaternion }).__invRestWorldQuat = inv;
  }
  return inv;
}

function setBoneCharEuler(
  binding: CustomBoneBinding | undefined,
  rx: number,
  ry: number,
  rz: number
): void {
  if (!binding) return;
  if (Math.abs(rx) < 1e-6 && Math.abs(ry) < 1e-6 && Math.abs(rz) < 1e-6) {
    binding.bone.quaternion.copy(binding.restLocalQuat);
    return;
  }
  SCRATCH_CHAR_EULER.set(rx, ry, rz, 'YXZ');
  SCRATCH_CHAR_QUAT.setFromEuler(SCRATCH_CHAR_EULER);
  SCRATCH_LOCAL_DELTA.copy(getBindingInvRestWorldQuat(binding))
    .multiply(SCRATCH_CHAR_QUAT)
    .multiply(binding.restWorldQuat);
  binding.bone.quaternion.copy(binding.restLocalQuat).multiply(SCRATCH_LOCAL_DELTA);
}

/**
 * Gimbal-lock-free anatomical shoulder solver ('XZY' Euler order: R = Rx(sagittalPitch) * Rz(ribDrop) * Ry(horizCross)):
 * 1) Ry(ryCross) angles the T-pose arm inward toward centerline or wide
 * 2) Rz(rzDrop) drops the arm cleanly down beside the ribcage (or raises overhead)
 * 3) Rx(rxPitch) drives true sagittal forward/upward shoulder flexion (rxPitch < 0 = forward +Z / skyward +Y!)
 */
function setBoneArmEuler(
  binding: CustomBoneBinding | undefined,
  rxPitch: number,
  ryCross: number,
  rzDrop: number
): void {
  if (!binding) return;
  if (Math.abs(rxPitch) < 1e-6 && Math.abs(ryCross) < 1e-6 && Math.abs(rzDrop) < 1e-6) {
    binding.bone.quaternion.copy(binding.restLocalQuat);
    return;
  }
  SCRATCH_CHAR_EULER.set(rxPitch, ryCross, rzDrop, 'XZY');
  SCRATCH_CHAR_QUAT.setFromEuler(SCRATCH_CHAR_EULER);
  SCRATCH_LOCAL_DELTA.copy(getBindingInvRestWorldQuat(binding))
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
  bombDangerAura?: THREE.Mesh | null;
  bombDangerRing?: THREE.Mesh | null;
  candyOrbiters?: THREE.Group | null;
  turbineFanL?: THREE.Object3D | null;
  turbineFanR?: THREE.Object3D | null;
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
  metalnessMap: THREE.Texture | null;
  isFurShell: boolean;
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
  weaponMount: THREE.Group;
  weaponCache: Map<WeaponType, THREE.Group>;
  weaponHandles: Map<WeaponType, WeaponModelHandle>;
  activeWeapon: WeaponType | null;
  dizzyRing: THREE.Group;
  powerAura: THREE.Group;
  ultAuraGroup: THREE.Group;
  reviveHaloGroup: THREE.Group;
  lastUltColorHex: string;
  streakFlameGroup: THREE.Group;
  crownMesh: THREE.Group;
  frozenCube: THREE.Group;
  shockRing: THREE.Group;
  universalXraySkull: THREE.Group;
  universalXrayTorso: THREE.Group;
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
  lastHudRedrawTime?: number;
  speechSprite: THREE.Sprite;
  speechCanvas: HTMLCanvasElement;
  speechCtx: CanvasRenderingContext2D;
  speechTexture: THREE.CanvasTexture;
  lastSpeechText: string;
  speechPop: number;
  accessoryNodes: Record<Exclude<AccessoryId, 'none'>, THREE.Object3D>;
  scarfTailPivot: THREE.Group;
  capePivot: THREE.Group;
  wingLeftPivot: THREE.Group;
  wingRightPivot: THREE.Group;
  santaPomPivot: THREE.Group;
  antlerBellPivots: THREE.Group[];
  customModelContainer: THREE.Group;
  customCollarMeshes: THREE.Object3D[];
  customEyewearMeshes: THREE.Object3D[];
  customExprBlinkGroup: THREE.Group | null;
  customExprSquintGroup: THREE.Group | null;
  customExprDazedGroup: THREE.Group | null;
  customMixer: THREE.AnimationMixer | null;
  hasCustomModel: boolean;
  customGlbFit: CustomGlbFitMeta | null;
  customExtras: CustomRigExtras | null;
  cachedBones?: CachedRigBones | null;
  customSkelState: CustomSkeletalPoseState;
  customSkelVel: CustomSkeletalPoseState;
  skelTransitionOffset: CustomSkeletalPoseState;
  skelTransitionTimer: number;
  skelTransitionDur: number;
  activePoseKey: string;
  combatReadyTimer: number;
  customXrayDimmed: boolean;
  customBaseHeadPivotPos: THREE.Vector3;
  customBaseScarfPos: THREE.Vector3;
  customBaseCapePos: THREE.Vector3;
  customBaseCapeRotX: number;
  customBaseWingsPos: THREE.Vector3;
  customCraniumRestPos: THREE.Vector3;
  customCraniumRestQuat: THREE.Quaternion;
  customThoraxRestPos: THREE.Vector3;
  customThoraxRestQuat: THREE.Quaternion;
  curCustomY: number;
  curCustomZ: number;
  curCustomRotX: number;
  curCustomRotY: number;
  curCustomRotZ: number;
  curCustomSquash: number;
  customVelY: number;
  customVelZ: number;
  customRotVelX: number;
  customRotVelY: number;
  customRotVelZ: number;
  customSquashVel: number;
  // Spring & smooth exponential damping joint state
  earAngle: number;
  earVel: number;
  squash: number;
  squashVel: number;
  wasGrounded: boolean;
  walkPhase: number;
  blinkOffset: number;
  curBodyY: number;
  curBodyRotX: number;
  curBodyRotY: number;
  curBodyRotZ: number;
  bodyVelY: number;
  bodyRotVelX: number;
  bodyRotVelY: number;
  bodyRotVelZ: number;
  curScarfX: number;
  curScarfZ: number;
  scarfVelX: number;
  scarfVelZ: number;
  curCapeX: number;
  curCapeZ: number;
  capeVelX: number;
  capeVelZ: number;
  curWingFlap: number;
  wingFlapVel: number;
  curSizeScale: number;
  curChillProgress: number;
  appliedChillQuant: number;
  // Locomotion angular banking & linear acceleration inertia state
  hasPrevFacing: boolean;
  prevFacing: number;
  curYawRate: number;
  prevLocalFwdSpeed: number;
  curFwdAccel: number;
  curLateralAccel: number;
  prevMenuMove: MenuPreviewMove;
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
  activeMoveVariant: CombatMoveVariant;
  dropkickVariant: CombatMoveVariant;
  dropkickDuration: number;
  kickLegSide: -1 | 1;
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

function markSubtreeSharedRigCache(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if (
      obj instanceof THREE.Mesh ||
      obj instanceof THREE.Line ||
      obj instanceof THREE.LineSegments ||
      obj instanceof THREE.Points
    ) {
      if (obj.geometry) {
        obj.geometry.userData.sharedRigCache = true;
      }
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (m) m.userData.sharedRigCache = true;
      }
    }
  });
}

function freezeStaticSubtreeMatrices(
  root: THREE.Object3D,
  dynamicNames?: ReadonlySet<string>
): void {
  root.traverse((obj) => {
    if (obj === root) return;
    if (dynamicNames && obj.name && dynamicNames.has(obj.name)) return;
    obj.updateMatrix();
    obj.matrixAutoUpdate = false;
  });
}

function bindLazyDetachedNode<T extends THREE.Object3D>(
  node: T,
  getParent: () => THREE.Object3D,
  populateFn?: (target: T) => void
): T {
  let vis = false;
  let populated = !populateFn;
  Object.defineProperty(node, 'visible', {
    configurable: true,
    enumerable: true,
    get() {
      return vis;
    },
    set(next: boolean) {
      const b = Boolean(next);
      if (b === vis) return;
      vis = b;
      if (b) {
        if (!populated && populateFn) {
          populated = true;
          populateFn(node);
        }
        const p = getParent();
        if (node.parent !== p) {
          p.add(node);
        }
      } else if (node.parent) {
        node.parent.remove(node);
      }
    },
  });
  return node;
}

let sharedContactShadowGeo: THREE.PlaneGeometry | null = null;
let sharedLocalRingGeo: THREE.RingGeometry | null = null;
let sharedLocalRingMat: THREE.MeshBasicMaterial | null = null;
let sharedTeamRingGeo: THREE.RingGeometry | null = null;

function getSharedFloorAssets(): {
  shadowGeo: THREE.PlaneGeometry;
  localRingGeo: THREE.RingGeometry;
  localRingMat: THREE.MeshBasicMaterial;
  teamRingGeo: THREE.RingGeometry;
} {
  if (!sharedContactShadowGeo) {
    sharedContactShadowGeo = new THREE.PlaneGeometry(1.22, 1.22);
    sharedContactShadowGeo.rotateX(-Math.PI / 2);
    sharedContactShadowGeo.userData.sharedRigCache = true;
  }
  if (!sharedLocalRingGeo) {
    sharedLocalRingGeo = new THREE.RingGeometry(0.56, 0.69, 28);
    sharedLocalRingGeo.rotateX(-Math.PI / 2);
    sharedLocalRingGeo.userData.sharedRigCache = true;
  }
  if (!sharedLocalRingMat) {
    sharedLocalRingMat = new THREE.MeshBasicMaterial({
      color: 0x38e8ff,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    sharedLocalRingMat.userData.sharedRigCache = true;
  }
  if (!sharedTeamRingGeo) {
    sharedTeamRingGeo = new THREE.RingGeometry(0.72, 0.86, 32);
    sharedTeamRingGeo.rotateX(-Math.PI / 2);
    sharedTeamRingGeo.userData.sharedRigCache = true;
  }
  return {
    shadowGeo: sharedContactShadowGeo,
    localRingGeo: sharedLocalRingGeo,
    localRingMat: sharedLocalRingMat,
    teamRingGeo: sharedTeamRingGeo,
  };
}

function disposeRigHierarchy(root: THREE.Object3D): void {
  const skeletons = new Set<THREE.Skeleton>();
  root.traverse((obj) => {
    if (obj instanceof THREE.SkinnedMesh && obj.skeleton) {
      skeletons.add(obj.skeleton);
    }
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
        obj.geometry.userData?.sharedRigCache !== true
      ) {
        obj.geometry.dispose();
      }
      const materials = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of materials) {
        if (!mat || mat.userData?.sharedRigCache === true) continue;
        const matRec = mat as unknown as Record<string, unknown>;
        for (const k of MAT_TEX_KEYS) {
          const tex = matRec[k];
          if (tex instanceof THREE.Texture) {
            if (
              isSharedPbrTexture(tex) ||
              tex.userData?.sharedPlushCache === true ||
              tex.userData?.sharedCustomGlb === true ||
              tex.userData?.sharedProceduralNormal === true ||
              tex.userData?.sharedRigCache === true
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
  for (const sk of skeletons) {
    sk.dispose();
  }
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

export class AnimalMeshFactory {
  public createRig(
    id: string,
    rawAnimal: AnimalId,
    displayName: string,
    playerColor: string,
    showHud = true,
    accessory: AccessoryId = 'none',
    customLoader?: CustomModelLoader,
    loadout?: Partial<AccessoryLoadout> | null,
    skin: SkinId = 'classic'
  ): AnimalRig {
    const animal = normalizeAnimalId(rawAnimal);
    const preset = CUSTOM_GLB_SPECIES_ANCHORS[animal];

    const root = new THREE.Group();
    // Stay hidden until native .glb hydration finishes so zero disembodied accessories or shadows ever flash
    root.visible = false;

    const bodyPivot = new THREE.Group();
    bodyPivot.position.set(0, -0.06, 0);
    root.add(bodyPivot);

    const customModelContainer = new THREE.Group();
    customModelContainer.visible = false;
    bodyPivot.add(customModelContainer);

    const headPivot = new THREE.Group();
    headPivot.position.set(preset.headPivot[0], preset.headPivot[1], preset.headPivot[2]);
    headPivot.scale.setScalar(preset.headScale);
    customModelContainer.add(headPivot);

    const weaponMount = new THREE.Group();
    weaponMount.position.set(preset.weaponMount[0], preset.weaponMount[1], preset.weaponMount[2]);
    customModelContainer.add(weaponMount);

    const scarfTailPivot = new THREE.Group();
    const capePivot = new THREE.Group();
    const wingLeftPivot = new THREE.Group();
    const wingRightPivot = new THREE.Group();
    const santaPomPivot = new THREE.Group();
    const antlerBellPivots: THREE.Group[] = [];

    const crownMesh = new THREE.Group();
    crownMesh.position.set(0, preset.crownLeaderY, 0);
    bindLazyDetachedNode(crownMesh, () => headPivot, (g) => this.populateCrownGroup(g));

    const dizzyRing = new THREE.Group();
    dizzyRing.position.set(0, preset.crownLeaderY + 0.08, 0);
    bindLazyDetachedNode(dizzyRing, () => headPivot, (g) => this.populateDizzyRingGroup(g));

    const powerAura = new THREE.Group();
    powerAura.position.set(0, -0.2, 0);
    bindLazyDetachedNode(powerAura, () => root, (g) => this.populatePowerAuraGroup(g));

    const ultAuraGroup = new THREE.Group();
    bindLazyDetachedNode(ultAuraGroup, () => root, (g) => this.populateUltAuraGroup(g));

    const reviveHaloGroup = new THREE.Group();
    reviveHaloGroup.position.set(0, -0.495, 0);
    bindLazyDetachedNode(reviveHaloGroup, () => root, (g) => this.populateReviveHaloGroup(g));

    const streakFlameGroup = new THREE.Group();
    streakFlameGroup.position.set(0, 0.05, 0);
    bindLazyDetachedNode(streakFlameGroup, () => root, (g) => this.populateStreakFlameGroup(g));

    const frozenCube = new THREE.Group();
    frozenCube.position.set(0, 0.21, 0.02);
    bindLazyDetachedNode(frozenCube, () => bodyPivot, (g) => this.populateFrozenCubeGroup(g));

    const shockRing = new THREE.Group();
    shockRing.position.set(0, 0.14, 0);
    bindLazyDetachedNode(shockRing, () => bodyPivot, (g) => this.populateShockRingGroup(g));

    const universalXraySkull = new THREE.Group();
    bindLazyDetachedNode(universalXraySkull, () => headPivot, (g) => this.populateUniversalXraySkull(g));

    const universalXrayTorso = new THREE.Group();
    bindLazyDetachedNode(universalXrayTorso, () => customModelContainer, (g) =>
      this.populateUniversalXrayTorso(g)
    );

    const guardBubbleMesh = new THREE.Group();
    guardBubbleMesh.position.set(0, 0.18, 0.02);
    bindLazyDetachedNode(guardBubbleMesh, () => bodyPivot, (g) => this.populateGuardBubbleGroup(g));

    const chargeGlow = new THREE.Group();
    chargeGlow.position.set(0, 0, 0);
    bindLazyDetachedNode(chargeGlow, () => weaponMount, (g) => this.populateChargeGlowGroup(g));

    const exhaustSweatGroup = new THREE.Group();
    bindLazyDetachedNode(exhaustSweatGroup, () => headPivot, (g) => this.populateExhaustSweatGroup(g));

    // Soft radial contact shadow, local player floor ring & outer team halo ring (shared geometries)
    const floorAssets = getSharedFloorAssets();
    const shadowMat = new THREE.MeshBasicMaterial({
      map: getShadowTexture(),
      transparent: true,
      opacity: 0.46,
      depthWrite: false,
    });
    const contactShadow = new THREE.Mesh(floorAssets.shadowGeo, shadowMat);
    contactShadow.position.set(0, -0.52, 0);
    contactShadow.renderOrder = 2;
    bindLazyDetachedNode(contactShadow, () => root);
    contactShadow.visible = showHud;

    const localRing = new THREE.Mesh(floorAssets.localRingGeo, floorAssets.localRingMat);
    localRing.position.set(0, -0.51, 0);
    localRing.renderOrder = 3;
    bindLazyDetachedNode(localRing, () => root);

    const teamRingMat = new THREE.MeshBasicMaterial({
      color: 0xff4757,
      transparent: true,
      opacity: 0.84,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const teamRing = new THREE.Mesh(floorAssets.teamRingGeo, teamRingMat);
    teamRing.position.set(0, -0.508, 0);
    teamRing.renderOrder = 3;
    bindLazyDetachedNode(teamRing, () => root);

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
    bindLazyDetachedNode(nameSprite, () => root);
    nameSprite.visible = showHud;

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
    bindLazyDetachedNode(speechSprite, () => root);

    const accessoryNodes: Record<Exclude<AccessoryId, 'none'>, THREE.Object3D> = {
      santa_hat: new THREE.Group(),
      reindeer_antlers: new THREE.Group(),
      goggles: new THREE.Group(),
      sunglasses: new THREE.Group(),
      beanie: new THREE.Group(),
      crown: new THREE.Group(),
      scarf: new THREE.Group(),
      cape: new THREE.Group(),
      angel_wings: new THREE.Group(),
    };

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
      weaponMount,
      weaponCache: new Map(),
      weaponHandles: new Map(),
      activeWeapon: null,
      dizzyRing,
      powerAura,
      ultAuraGroup,
      reviveHaloGroup,
      lastUltColorHex: '',
      streakFlameGroup,
      crownMesh,
      frozenCube,
      shockRing,
      universalXraySkull,
      universalXrayTorso,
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
      accessoryNodes,
      scarfTailPivot,
      capePivot,
      wingLeftPivot,
      wingRightPivot,
      santaPomPivot,
      antlerBellPivots,
      customModelContainer,
      customCollarMeshes: [],
      customEyewearMeshes: [],
      customExprBlinkGroup: null,
      customExprSquintGroup: null,
      customExprDazedGroup: null,
      customMixer: null,
      hasCustomModel: false,
      customGlbFit: null,
      customExtras: null,
      customSkelState: createDefaultCustomSkeletalState(animal),
      customSkelVel: createZeroCustomSkeletalVelocity(),
      skelTransitionOffset: createZeroCustomSkeletalVelocity(),
      skelTransitionTimer: 0,
      skelTransitionDur: 0.06,
      activePoseKey: 'idle',
      combatReadyTimer: 0,
      customXrayDimmed: false,
      customBaseHeadPivotPos: new THREE.Vector3(
        preset.headPivot[0],
        preset.headPivot[1],
        preset.headPivot[2]
      ),
      customBaseScarfPos: new THREE.Vector3(
        preset.scarf.pos[0],
        preset.scarf.pos[1],
        preset.scarf.pos[2]
      ),
      customBaseCapePos: new THREE.Vector3(
        preset.cape.pos[0],
        preset.cape.pos[1],
        preset.cape.pos[2]
      ),
      customBaseCapeRotX: preset.cape.rotX ?? 0,
      customBaseWingsPos: new THREE.Vector3(
        preset.angelWings.pos[0],
        preset.angelWings.pos[1],
        preset.angelWings.pos[2]
      ),
      customCraniumRestPos: new THREE.Vector3(0, 0.333, -0.061),
      customCraniumRestQuat: new THREE.Quaternion(),
      customThoraxRestPos: new THREE.Vector3(0, -0.011, -0.061),
      customThoraxRestQuat: new THREE.Quaternion(),
      curCustomY: 0.034,
      curCustomZ: 0,
      curCustomRotX: 0,
      curCustomRotY: 0,
      curCustomRotZ: 0,
      curCustomSquash: 0,
      customVelY: 0,
      customVelZ: 0,
      customRotVelX: 0,
      customRotVelY: 0,
      customRotVelZ: 0,
      customSquashVel: 0,
      earAngle: 0,
      earVel: 0,
      squash: 0,
      squashVel: 0,
      wasGrounded: true,
      walkPhase: 0,
      blinkOffset: Math.random() * 3.5,
      curBodyY: -0.06,
      curBodyRotX: 0,
      curBodyRotY: 0,
      curBodyRotZ: 0,
      bodyVelY: 0,
      bodyRotVelX: 0,
      bodyRotVelY: 0,
      bodyRotVelZ: 0,
      curScarfX: 0.16,
      curScarfZ: 0,
      scarfVelX: 0,
      scarfVelZ: 0,
      curCapeX: 0.12,
      curCapeZ: 0,
      capeVelX: 0,
      capeVelZ: 0,
      curWingFlap: 0,
      wingFlapVel: 0,
      curSizeScale: 1,
      curChillProgress: 0,
      appliedChillQuant: 0,
      hasPrevFacing: false,
      prevFacing: 0,
      curYawRate: 0,
      prevLocalFwdSpeed: 0,
      curFwdAccel: 0,
      curLateralAccel: 0,
      prevMenuMove: 'idle',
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
      activeMoveVariant: 0,
      dropkickVariant: 2,
      dropkickDuration: 0.62,
      kickLegSide: 1,
      dodgeDuration: 0.32,
      bellyFlopTimer: 0,
      candyChompTimer: 0,
      hitFlashTimer: 0,
      hitFlashApplied: false,
    };

    for (const slot of [
      'beanie',
      'crown',
      'santa_hat',
      'reindeer_antlers',
      'goggles',
      'sunglasses',
    ] as const) {
      bindLazyDetachedNode(
        rig.accessoryNodes[slot] as THREE.Group,
        () => rig.headPivot,
        (g) => this.populateAccessorySlot(rig, slot, g)
      );
    }
    for (const slot of ['scarf', 'cape', 'angel_wings'] as const) {
      bindLazyDetachedNode(
        rig.accessoryNodes[slot] as THREE.Group,
        () => (rig.hasCustomModel ? rig.customModelContainer : rig.bodyPivot),
        (g) => this.populateAccessorySlot(rig, slot, g)
      );
    }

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
      b.mat.emissiveIntensity = b.isFurShell ? 0.36 : 0.72;
    }
    rig.hitFlashApplied = true;
  }

  private applySkinAndChill(rig: AnimalRig): void {
    const nextSkin = rig.skin;
    const chillT = THREE.MathUtils.clamp(rig.appliedChillQuant / 24, 0, 1);

    for (const b of rig.skinBackups) {
      const mat = b.mat;
      if (nextSkin === 'classic') {
        if (mat.metalnessMap !== b.metalnessMap) {
          mat.metalnessMap = b.metalnessMap;
          mat.needsUpdate = true;
        }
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
        if (b.isFurShell) {
          // Soft golden-velvet outer fur shell without triple-stacked clearcoat/heavy metalness halo
          mat.color.setHex(0xffe27a);
          mat.roughness = 0.52;
          mat.metalness = 0.22;
          mat.sheen = 1.0;
          mat.sheenRoughness = 0.34;
          mat.sheenColor.setHex(0xfff6b8);
          mat.clearcoat = 0.0;
          mat.clearcoatRoughness = 0.35;
          mat.emissive.setHex(0x5c3c00);
          mat.emissiveIntensity = 0.08;
        } else if (mat.userData.isMultiToneVertexFur) {
          if (mat.metalnessMap !== null) {
            mat.metalnessMap = null;
            mat.needsUpdate = true;
          }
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
          // Burnished antique bronze-gold dark markings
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
        if (b.isFurShell) {
          mat.color.setHex(0xffc6df);
          mat.roughness = 0.84;
          mat.metalness = 0.0;
          mat.sheen = 1.0;
          mat.sheenRoughness = 0.44;
          mat.sheenColor.setHex(0xffe8f2);
          mat.clearcoat = 0.0;
          mat.clearcoatRoughness = 0.35;
          mat.emissive.setHex(0x6e1e3f);
          mat.emissiveIntensity = 0.06;
        } else if (mat.userData.isMultiToneVertexFur) {
          if (mat.metalnessMap !== null) {
            mat.metalnessMap = null;
            mat.needsUpdate = true;
          }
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
        if (b.isFurShell) {
          mat.color.setHex(0x34395e);
          mat.roughness = 0.78;
          mat.metalness = 0.06;
          mat.sheen = 1.0;
          mat.sheenRoughness = 0.28;
          mat.sheenColor.setHex(0xb565ff);
          mat.clearcoat = 0.0;
          mat.clearcoatRoughness = 0.35;
          mat.emissive.setHex(0x1e133d);
          mat.emissiveIntensity = 0.1;
        } else if (mat.userData.isSeamAccent) {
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
          if (mat.metalnessMap !== null) {
            mat.metalnessMap = null;
            mat.needsUpdate = true;
          }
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
          // Amethyst-indigo accents (spikes, trim) with electric cyan-violet rim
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

      let furNormScale =
        nextSkin === 'golden'
          ? b.normalScaleVal > 0.5
            ? b.normalScaleVal * 0.65
            : 0.15
          : b.normalScaleVal;
      // Progressive cold-water hypothermia frosty cyan chill tint (0..1)
      if (chillT > 0) {
        mat.color.lerp(frostBodyColor, chillT * 0.68);
        mat.sheenColor.lerp(frostSheenColor, chillT * 0.82);
        mat.emissive.lerp(frostEmissiveColor, chillT * 0.75);
        mat.emissiveIntensity = Math.min(
          b.isFurShell ? 0.28 : 0.46,
          mat.emissiveIntensity + chillT * (b.isFurShell ? 0.12 : 0.22)
        );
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
      rig.weaponMount,
      rig.crownMesh,
      rig.ultAuraGroup,
      rig.reviveHaloGroup,
      rig.streakFlameGroup,
      rig.frozenCube,
      rig.shockRing,
      rig.universalXraySkull,
      rig.universalXrayTorso,
      rig.guardBubbleMesh,
      rig.chargeGlow,
      rig.exhaustSweatGroup,
      ...Object.values(rig.accessoryNodes),
    ]);
    if (rig.customExprDazedGroup) skipRoots.add(rig.customExprDazedGroup);

    const seen = new Set<THREE.MeshPhysicalMaterial>();
    const backups: SkinMaterialBackup[] = [];

    const visit = (node: THREE.Object3D): void => {
      if (skipRoots.has(node)) return;
      if (node instanceof THREE.Mesh) {
        const mats = Array.isArray(node.material) ? node.material : [node.material];
        for (const m of mats) {
          if (!(m instanceof THREE.MeshPhysicalMaterial)) continue;
          if (seen.has(m)) continue;
          // Preserve glossy acrylic eyes, irises, noses, teeth & claws, plus built-in eyewear/collars marked noSkin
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
            metalnessMap: m.metalnessMap ?? null,
            isFurShell: Boolean(node.userData?.isCustomFurShell || m.userData?.furShellSpec),
          });
        }
      }
      for (const child of node.children) {
        visit(child);
      }
    };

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

    // Hide built-in .glb collar & hanging charm under wool scarf so pendants never poke through knit wool
    const showGlbCollar = next.back !== 'scarf';
    for (let i = 0; i < rig.customCollarMeshes.length; i++) {
      rig.customCollarMeshes[i].visible = showGlbCollar;
    }

    // Hide built-in .glb eyewear (e.g. Croc's built-in dark shades) whenever sunglasses or goggles are equipped
    const showGlbEyewear = next.eyes === 'none';
    for (let i = 0; i < rig.customEyewearMeshes.length; i++) {
      rig.customEyewearMeshes[i].visible = showGlbEyewear;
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
    } else if (rig.customGlbFit) {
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
    if (rig.hasCustomModel && rig.customExtras?.hasSkeleton) {
      this.syncCustomBoneAttachments(rig);
    }
  }

  public setRigAccessory(rig: AnimalRig, accessory: AccessoryId): void {
    this.setRigLoadout(rig, normalizeLoadout(undefined, accessory));
  }

  private clearCustomFaceExpressions(rig: AnimalRig): void {
    const groups = [
      rig.customExprBlinkGroup,
      rig.customExprSquintGroup,
      rig.customExprDazedGroup,
    ];
    for (const g of groups) {
      if (!g) continue;
      g.parent?.remove(g);
      disposeRigHierarchy(g);
    }
    rig.customExprBlinkGroup = null;
    rig.customExprSquintGroup = null;
    rig.customExprDazedGroup = null;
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

    // Dispose any previously instantiated cloned .glb materials, skeletons & expression overlays
    this.clearCustomFaceExpressions(rig);
    disposeRigHierarchy(rig.customModelContainer);
    rig.customModelContainer.clear();
    rig.customCollarMeshes.length = 0;
    rig.customEyewearMeshes.length = 0;

    if (!inst) {
      // Native .glb not hydrated yet: keep rig cleanly hidden so zero disembodied accessories/shadows appear
      rig.hasCustomModel = false;
      rig.customGlbFit = null;
      rig.customExtras = null;
      rig.cachedBones = null;
      rig.customXrayDimmed = false;
      rig.customModelContainer.visible = false;
      rig.root.visible = false;
      rig.skinBackups = [];
      rig.skin = savedSkin;
      rig.appliedChillQuant = savedChillQuant;
      return;
    }

    rig.customExtras = inst.extras ?? null;
    rig.customSkelState = createDefaultCustomSkeletalState(rig.animal);
    rig.customSkelVel = createZeroCustomSkeletalVelocity();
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
    rig.root.visible = true;
    // Initial flush container Y (0.034 -> -0.06 + 0.034 - 0.52 = -0.546, exact midpoint of Menu -0.544 & Arena -0.548)
    rig.curCustomY = 0.034;
    rig.curCustomZ = 0;
    rig.curCustomRotX = 0;
    rig.curCustomRotY = 0;
    rig.curCustomRotZ = 0;
    rig.curCustomSquash = 0;
    rig.customVelY = 0;
    rig.customVelZ = 0;
    rig.customRotVelX = 0;
    rig.customRotVelY = 0;
    rig.customRotVelZ = 0;
    rig.customSquashVel = 0;
    rig.customModelContainer.position.set(0, 0.034, 0);
    rig.customModelContainer.rotation.set(0, 0, 0);
    rig.customModelContainer.scale.set(1, 1, 1);
    rig.customMixer = inst.mixer;

    if (inst.builtInCollarMeshes && inst.builtInCollarMeshes.length > 0) {
      rig.customCollarMeshes.push(...inst.builtInCollarMeshes);
    } else {
      inst.group.traverse((obj) => {
        const n = obj.name ?? '';
        if (
          obj.userData?.isBuiltInGlbCollar ||
          /^(Corgi3|Corgi4|Corgi5|Croc6|Croc7|Golden3|Golden4|Golden5|Husky3|Husky4|Husky5|Husky6)$/i.test(n)
        ) {
          rig.customCollarMeshes.push(obj);
        }
      });
    }
    if (inst.builtInEyewearMeshes && inst.builtInEyewearMeshes.length > 0) {
      rig.customEyewearMeshes.push(...inst.builtInEyewearMeshes);
    } else {
      inst.group.traverse((obj) => {
        const n = obj.name ?? '';
        if (
          obj.userData?.isBuiltInGlbEyewear ||
          (rig.animal === 'croc' && /^(Croc8|Croc9|Croc10)$/i.test(n))
        ) {
          rig.customEyewearMeshes.push(obj);
        }
      });
    }

    // Re-parent equipped back accessories onto customModelContainer (unequipped ones stay detached!)
    const fit = resolvedFit;
    rig.customModelContainer.add(rig.headPivot);
    rig.headPivot.quaternion.identity();
    rig.headPivot.scale.setScalar(fit.headScale);

    if (rig.accessoryNodes.scarf.visible) rig.customModelContainer.add(rig.accessoryNodes.scarf);
    if (rig.accessoryNodes.cape.visible) rig.customModelContainer.add(rig.accessoryNodes.cape);
    if (rig.accessoryNodes.angel_wings.visible) rig.customModelContainer.add(rig.accessoryNodes.angel_wings);
    rig.customModelContainer.add(rig.weaponMount);

    rig.accessoryNodes.scarf.quaternion.identity();
    rig.accessoryNodes.cape.quaternion.identity();
    rig.accessoryNodes.angel_wings.quaternion.identity();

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
      rig.customBaseCapeRotX = preset.cape.rotX ?? 0;
      rig.accessoryNodes.cape.rotation.x = rig.customBaseCapeRotX;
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
      rig.customBaseCapeRotX = 0;
      rig.accessoryNodes.cape.rotation.x = 0;
      rig.accessoryNodes.cape.scale.setScalar(backScale);

      rig.accessoryNodes.angel_wings.position.set(0, fit.neckY - 0.01, fit.backZ - 0.01);
      rig.accessoryNodes.angel_wings.scale.setScalar(0.86);

      rig.weaponMount.position.set(-0.46, fit.neckY - 0.2, 0.08);
    }
    rig.weaponMount.rotation.set(0, 0, 0);

    if (rig.chargeGlow.visible && rig.chargeGlow.parent !== rig.weaponMount) {
      rig.weaponMount.add(rig.chargeGlow);
    }
    rig.chargeGlow.position.set(0, 0, 0);

    // Build crisp 3D blink / happy squint / KO eye overlays inside headPivot for species without native eye-swap GLBs
    if (!rig.customExtras || rig.customExtras.eyesDazed.length === 0) {
      this.buildCustomFaceExpressions(rig);
    }

    // Cache base container-space back accessory anchors & exact rest-pose bone transforms BEFORE posing/loadout sync
    rig.customBaseScarfPos.copy(rig.accessoryNodes.scarf.position);
    rig.customBaseCapePos.copy(rig.accessoryNodes.cape.position);
    rig.customBaseWingsPos.copy(rig.accessoryNodes.angel_wings.position);
    if (rig.customExtras?.hasSkeleton) {
      const cranium = rig.customExtras.bones.get('rig_cranium');
      if (
        !cranium ||
        !this.getBoneTransformInContainer(
          cranium.bone,
          rig.customModelContainer,
          rig.customCraniumRestPos,
          rig.customCraniumRestQuat
        )
      ) {
        rig.customCraniumRestPos.set(0, 0.333, -0.061);
        rig.customCraniumRestQuat.identity();
      }
      const thorax = rig.customExtras.bones.get('rig_thorax');
      if (
        !thorax ||
        !this.getBoneTransformInContainer(
          thorax.bone,
          rig.customModelContainer,
          rig.customThoraxRestPos,
          rig.customThoraxRestQuat
        )
      ) {
        rig.customThoraxRestPos.set(0, -0.011, -0.061);
        rig.customThoraxRestQuat.identity();
      }
      rig.cachedBones = buildCachedRigBones(
        rig.customExtras.bones,
        rig.customModelContainer,
        rig.customCraniumRestQuat,
        rig.customThoraxRestQuat
      );
    } else {
      rig.cachedBones = null;
    }

    rig.skinBackups = this.collectSkinBackups(rig);
    // Detach face expression overlays whenever inactive so neutral-eye frames skip 24 nodes/fighter!
    for (const exprGrp of [
      rig.customExprBlinkGroup,
      rig.customExprSquintGroup,
      rig.customExprDazedGroup,
    ]) {
      if (exprGrp) {
        exprGrp.parent?.remove(exprGrp);
        freezeStaticSubtreeMatrices(exprGrp);
        bindLazyDetachedNode(exprGrp, () => rig.headPivot);
      }
    }
    rig.skin = savedSkin;
    rig.appliedChillQuant = savedChillQuant;
    this.applySkinAndChill(rig);
    this.setRigLoadout(rig, rig.loadout);

    // Apply initial natural A-pose for rigged models and sync all bone-tracked attachments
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
    if (!rig.hasCustomModel || !rig.root.visible) {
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

    const visible = rig.hasCustomModel && (snapshot.alive || snapshot.action !== 'eliminated');
    rig.root.visible = visible;
    if (!visible) {
      if (rig.hitFlashTimer > 0 || rig.hitFlashApplied) {
        rig.hitFlashTimer = 0;
        rig.hitFlashApplied = false;
        this.applySkinAndChill(rig);
      }
      if (rig.customXrayDimmed) {
        this.setCustomXrayState(rig, false, false);
      }
      rig.chargeGlow.visible = false;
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

      // Smoothed locomotion kinematics: turn angular velocity (curYawRate) & forward/lateral acceleration
      const localFwdSpeed = snapshot.vx * sinY + snapshot.vz * cosY;
      if (!rig.hasPrevFacing) {
        rig.hasPrevFacing = true;
        rig.prevFacing = facing;
        rig.prevLocalFwdSpeed = localFwdSpeed;
      } else {
        const rawYawDiff = wrapAnglePi(facing - rig.prevFacing);
        const rawYawRate = THREE.MathUtils.clamp(rawYawDiff / simDt, -14, 14);
        rig.prevFacing = facing;
        rig.curYawRate = dampVal(rig.curYawRate, rawYawRate, 14, simDt);

        const rawFwdAcc = THREE.MathUtils.clamp(
          (localFwdSpeed - rig.prevLocalFwdSpeed) / simDt,
          -26,
          26
        );
        rig.prevLocalFwdSpeed = localFwdSpeed;
        rig.curFwdAccel = dampVal(rig.curFwdAccel, rawFwdAcc, 12, simDt);
        rig.curLateralAccel = dampVal(
          rig.curLateralAccel,
          THREE.MathUtils.clamp(localRightDv / simDt, -24, 24),
          12,
          simDt
        );
      }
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

    // Latch punch combo variant (0=Left Snap Jab, 1=Right Power Cross, 2=Rising Uppercut / Heavy Charged Smash) & weapon combo cycles
    if (
      snapshot.action === 'punch' &&
      (rig.prevAction !== 'punch' || snapshot.actionTimer > rig.prevActionTimer + 0.08)
    ) {
      const mv: CombatMoveVariant =
        snapshot.moveVariant !== undefined
          ? snapshot.moveVariant
          : snapshot.actionTimer > 0.265
          ? 2
          : snapshot.punchHand === 'right'
          ? 1
          : 0;
      rig.activeMoveVariant = mv;
      if (
        rig.prevAction === 'carrying' ||
        rig.prevWeaponType === 'bomb' ||
        rig.prevWeaponType === 'sticky_bomb' ||
        rig.prevWeaponType === 'banana'
      ) {
        rig.punchVariant = 'throw';
        rig.punchDuration = snapshot.actionTimer > 0.05 ? Math.max(0.22, snapshot.actionTimer) : 0.24;
      } else if (!snapshot.weaponType) {
        if (mv === 2) {
          const isChargedSmash = rig.prevAction === 'charge' || snapshot.actionTimer > 0.435;
          rig.punchVariant = isChargedSmash ? 'haymaker' : 'uppercut';
          rig.punchDuration =
            snapshot.actionTimer > 0.05
              ? Math.max(0.32, snapshot.actionTimer)
              : isChargedSmash
              ? 0.38
              : 0.42;
        } else if (mv === 1) {
          rig.punchVariant = 'hook';
          rig.punchDuration = snapshot.actionTimer > 0.05 ? Math.max(0.24, snapshot.actionTimer) : 0.32;
        } else {
          rig.punchVariant = 'jab';
          rig.punchDuration = snapshot.actionTimer > 0.05 ? Math.max(0.24, snapshot.actionTimer) : 0.3;
        }
      } else {
        rig.punchVariant = mv === 2 ? 'uppercut' : mv === 1 ? 'hook' : 'jab';
        rig.punchDuration = Math.max(0.24, snapshot.actionTimer > 0.05 ? snapshot.actionTimer : 0.3);
      }
    }

    // Latch kick / dropkick variant (0=Front Snap Kick 0.38s, 1=Spinning Roundhouse 0.46s, 2=SONG PHI CUOC 0.62s)
    if (
      snapshot.action === 'dropkick' &&
      (rig.prevAction !== 'dropkick' || snapshot.actionTimer > rig.prevActionTimer + 0.08)
    ) {
      const kv: CombatMoveVariant =
        snapshot.moveVariant !== undefined
          ? snapshot.moveVariant
          : snapshot.actionTimer > 0.5
          ? 2
          : snapshot.actionTimer > 0.41
          ? 1
          : 0;
      rig.dropkickVariant = kv;
      rig.dropkickDuration =
        kv === 0
          ? Math.max(0.28, snapshot.actionTimer > 0.05 ? snapshot.actionTimer : 0.38)
          : kv === 1
          ? Math.max(0.36, snapshot.actionTimer > 0.05 ? snapshot.actionTimer : 0.46)
          : Math.max(0.52, snapshot.actionTimer > 0.05 ? snapshot.actionTimer : 0.62);
      if (kv === 0) {
        rig.kickLegSide = rig.kickLegSide === 1 ? -1 : 1;
      }
    }

    // Maintain Pro-Fighter Ready Stance for 2.8s after any strike, guard, dodge, or combat impact!
    if (
      snapshot.action === 'punch' ||
      snapshot.action === 'dropkick' ||
      snapshot.action === 'headbutt' ||
      snapshot.action === 'charge' ||
      snapshot.action === 'guard' ||
      snapshot.action === 'parry' ||
      snapshot.action === 'dodge' ||
      rig.hitFlashTimer > 0 ||
      (snapshot.stumbleTimer ?? 0) > 0
    ) {
      rig.combatReadyTimer = 2.8;
    } else if (rig.combatReadyTimer > 0) {
      rig.combatReadyTimer = Math.max(0, rig.combatReadyTimer - dt);
    }

    // Athletic crouched combat kip-up recovery upon landing from flying SONG PHI CUOC (zero 147° belly-flop faceplant!)
    if (
      rig.prevAction === 'dropkick' &&
      rig.dropkickVariant === 2 &&
      snapshot.action !== 'dropkick' &&
      snapshot.grounded
    ) {
      rig.bellyFlopTimer = 0.24;
      rig.squash = -0.22;
    }
    if (rig.bellyFlopTimer > 0) {
      rig.bellyFlopTimer = Math.max(0, rig.bellyFlopTimer - dt);
    }

    // Normalize bodyRotY after 360° haymaker / ultimate spin & bodyRotX after 360° dodge so we never unwind backward
    const isUltActiveForWrap =
      snapshot.alive &&
      snapshot.action !== 'ko' &&
      (snapshot.action === 'ultimate' || (snapshot.ultActiveTimer ?? 0) > 0);
    const isUltSpinY =
      isUltActiveForWrap &&
      (snapshot.animal === 'croc' || snapshot.animal === 'otter');

    if ((snapshot.action !== 'punch' || rig.punchVariant !== 'haymaker') && !isUltSpinY) {
      if (
        (rig.prevAction === 'punch' && rig.punchVariant === 'haymaker') ||
        rig.prevAction === 'ultimate'
      ) {
        rig.bodyRotVelY *= 0.2;
      }
      rig.curBodyRotY = wrapAnglePi(rig.curBodyRotY);
    }
    if (snapshot.action === 'dodge' && rig.prevAction !== 'dodge') {
      const initDodge = snapshot.dodgeTimer ?? snapshot.actionTimer;
      rig.dodgeDuration = Math.max(0.24, initDodge > 0.05 ? initDodge : 0.32);
    } else if (snapshot.action !== 'dodge') {
      if (rig.prevAction === 'dodge') {
        rig.bodyRotVelX *= 0.2;
      }
      rig.curBodyRotX = wrapAnglePi(rig.curBodyRotX);
    }

    const squashForce = -rig.squash * 132 - rig.squashVel * 14.5;
    rig.squashVel += squashForce * simDt;
    rig.squash = THREE.MathUtils.clamp(rig.squash + rig.squashVel * simDt, -0.42, 0.36);
    const sy = 1 + rig.squash;
    const sxz = 1 / Math.sqrt(Math.max(0.62, sy));

    const isCarried = snapshot.grabbedById !== null;
    const hasFestiveHat =
      rig.accessoryNodes.santa_hat.visible || rig.accessoryNodes.reindeer_antlers.visible;
    if (hasFestiveHat) {
      let earTarget = THREE.MathUtils.clamp(
        -snapshot.vy * 0.045 + rig.ragHeadAngleX * 0.65,
        -0.52,
        0.52
      );
      if (isCarried) earTarget += snapshot.grabPart === 'foot' ? -0.48 : 0.45;
      const earAccel = (earTarget - rig.earAngle) * 85 - rig.earVel * 9.5;
      rig.earVel += earAccel * dt;
      rig.earAngle += rig.earVel * dt;
    }

    this.syncEquippedWeapon(rig, snapshot.weaponType);

    // Animate held weapon live sub-FX (bomb fuse/danger aura, sticky_bomb LED, leaf_blower intake fans, candy orbiting stars!)
    if (snapshot.weaponType) {
      const wHandle = rig.weaponHandles.get(snapshot.weaponType);
      if (wHandle) {
        if (snapshot.weaponType === 'bomb') {
          const urgency = options?.heldBombUrgency ?? 0.25;
          const flashFreq = 7 + urgency * 24;
          const flash = 0.5 + 0.5 * Math.sin(time * flashFreq);
          if (wHandle.bombBodyMat) {
            wHandle.bombBodyMat.emissive.setHex(0xff2a2a);
            wHandle.bombBodyMat.emissiveIntensity = flash * (0.45 + urgency * 1.1);
          }
          if (wHandle.fuseSpark) {
            wHandle.fuseSpark.visible = true;
            wHandle.fuseSpark.scale.setScalar(0.85 + flash * (0.55 + urgency * 0.65));
            wHandle.fuseSpark.rotation.y = time * (10 + urgency * 12);
            wHandle.fuseSpark.rotation.z = time * 9;
          }
          const showDanger = urgency > 0.28;
          if (wHandle.bombDangerAura) {
            wHandle.bombDangerAura.visible = showDanger;
            if (showDanger) {
              const auraMat = wHandle.bombDangerAura.material as THREE.MeshBasicMaterial;
              auraMat.opacity = (0.1 + urgency * 0.24) * (0.45 + 0.55 * flash);
              wHandle.bombDangerAura.scale.setScalar(0.9 + flash * (0.16 + urgency * 0.3));
            }
          }
          if (wHandle.bombDangerRing) {
            wHandle.bombDangerRing.visible = showDanger;
            if (showDanger) {
              const ringMat = wHandle.bombDangerRing.material as THREE.MeshBasicMaterial;
              ringMat.opacity = (0.24 + urgency * 0.48) * (0.4 + 0.6 * flash);
              wHandle.bombDangerRing.scale.setScalar(0.88 + flash * (0.22 + urgency * 0.38));
            }
          }
        } else if (snapshot.weaponType === 'sticky_bomb' && wHandle.fuseSpark) {
          const blink = 0.5 + 0.5 * Math.sin(time * 8.5);
          (wHandle.fuseSpark.material as THREE.MeshStandardMaterial).emissiveIntensity =
            0.35 + blink * 0.72;
          wHandle.fuseSpark.scale.setScalar(0.92 + blink * 0.16);
        } else if (snapshot.weaponType === 'leaf_blower') {
          const rpm = snapshot.action === 'punch' ? 38 : 15;
          if (wHandle.turbineFanL) wHandle.turbineFanL.rotation.x = time * rpm;
          if (wHandle.turbineFanR) wHandle.turbineFanR.rotation.x = -time * rpm;
        } else if (snapshot.weaponType === 'candy') {
          if (wHandle.candyGlowMat) {
            wHandle.candyGlowMat.emissiveIntensity = 0.42 + Math.sin(time * 5.2) * 0.24;
          }
          if (wHandle.candyOrbiters) {
            wHandle.candyOrbiters.rotation.y = -time * 3.2;
            wHandle.candyOrbiters.position.y = 0.2 + Math.sin(time * 4.2) * 0.04;
            const stars = wHandle.candyOrbiters.children;
            for (let i = 0; i < stars.length; i++) {
              const twinkle = 0.8 + 0.32 * Math.sin(time * 6.5 + i * 1.57);
              stars[i].scale.setScalar(twinkle);
              stars[i].rotation.z = time * 2.5 + i;
            }
          }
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
      const fRem = snapshot.frozenTimer ?? 0;
      const thawRatio = fRem < 1.1 ? 1 - THREE.MathUtils.clamp(fRem / 1.1, 0, 1) : 0;
      const crackleFreq = 36 + thawRatio * 28;
      const thawShakeY = thawRatio > 0 ? Math.sin(time * crackleFreq) * (0.014 + thawRatio * 0.036) : 0;
      const thawShakeZ = thawRatio > 0 ? Math.cos(time * (crackleFreq * 1.23)) * (0.008 + thawRatio * 0.022) : 0;
      rig.frozenCube.rotation.set(thawShakeZ * 0.6, thawShakeY, thawShakeZ);
      rig.frozenCube.scale.setScalar(1 + Math.sin(time * (14 + thawRatio * 24)) * (0.008 + thawRatio * 0.014));
    }

    rig.shockRing.visible = isShocked;
    if (isShocked) {
      rig.shockRing.rotation.y = time * 24;
      rig.shockRing.rotation.z = Math.sin(time * 38) * 0.55;
      rig.shockRing.scale.setScalar(0.94 + Math.abs(Math.sin(time * 44)) * 0.14);
    }

    rig.dizzyRing.visible = isKo;
    if (isKo) {
      const baseCrownLocalY = rig.customGlbFit
        ? Math.max(0.24, rig.customGlbFit.crownY - rig.customBaseHeadPivotPos.y + 0.12)
        : 0.34;
      rig.dizzyRing.rotation.y = time * 4.5;
      rig.dizzyRing.position.set(0, baseCrownLocalY + Math.sin(time * 6) * 0.035, 0.02);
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
      const ultHex = ULTIMATES[normalizeAnimalId(snapshot.animal)]?.color ?? '#facc15';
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

    const prof = SPECIES_SKEL_PROFILE[rig.animal] ?? SPECIES_SKEL_PROFILE.corgi;
    const horizSpeed = Math.hypot(snapshot.vx, snapshot.vz);
    const isMoving = horizSpeed > 0.65 && !isFrozen;
    if (isMoving && snapshot.grounded) {
      rig.walkPhase += dt * (5.9 + horizSpeed * 1.42) * prof.gaitCadenceScale;
    } else if (!isFrozen && snapshot.grounded) {
      rig.curYawRate = dampVal(rig.curYawRate, 0, 10, dt);
      rig.curFwdAccel = dampVal(rig.curFwdAccel, 0, 10, dt);
    }

    if (snapshot.action !== 'ko') {
      rig.koRollAngle = dampVal(rig.koRollAngle, 0, 12, dt);
      rig.koPitchAngle = dampVal(rig.koPitchAngle, 0, 12, dt);
      rig.koBounceTimer = 0;
      rig.wasKoGrounded = snapshot.grounded;
    }

    let bodyPosY = -0.06;
    const hasSkel = Boolean(rig.customExtras?.hasSkeleton);
    let bodyRotX = hasSkel ? 0 : snapshot.tiltX;
    let bodyRotZ = hasSkel ? 0 : snapshot.tiltZ;
    let bodyRotY = 0;

    const swing = Math.sin(rig.walkPhase);
    const idPhase = (rig.blinkOffset ?? 0) * 1.7;

    if (isCarried) {
      const grabPart = snapshot.grabPart ?? 'body';
      if (grabPart === 'foot') {
        bodyPosY = -0.48 + Math.sin(time * 11) * 0.035;
        bodyRotX = Math.PI * 0.88 + Math.sin(time * 10) * 0.2;
        bodyRotZ = Math.sin(time * 12) * 0.28;
      } else if (grabPart === 'head') {
        bodyPosY = -0.6;
        bodyRotX = 0.36 + Math.sin(time * 11) * 0.16;
        bodyRotZ = Math.sin(time * 13) * 0.24;
      } else if (isKo) {
        bodyPosY = -0.66;
        bodyRotX = Math.PI * 0.46 + Math.sin(time * 9) * 0.14;
        bodyRotZ = Math.sin(time * 12) * 0.24;
      } else {
        bodyPosY = -0.56;
        bodyRotX = -0.22;
        bodyRotZ = Math.sin(time * 15) * 0.22;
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
          const guardW = THREE.MathUtils.smoothstep(rig.combatReadyTimer, 0, 0.45);
          const idleSample = evaluateOrganicIdle(time, idPhase, rig.animal, prof);
          const brakeLean = THREE.MathUtils.clamp(rig.curFwdAccel * 0.01, -0.12, 0.08);
          const boxerBob = Math.sin(time * 8.6 + idPhase) * 0.012;
          bodyPosY = THREE.MathUtils.lerp(-0.06 + idleSample.bodyLift, -0.08 + boxerBob, guardW);
          bodyRotX += brakeLean;
          bodyRotZ += -idleSample.weightShift * 0.018 * (1 - guardW);
          break;
        }
        case 'run': {
          const speedRatio = THREE.MathUtils.clamp(horizSpeed / 8.0, 0.15, 1.15);
          // Turn banking into curves + dynamic forward acceleration / braking lean (no double gaitLift!)
          const turnBankZ = THREE.MathUtils.clamp(
            -rig.curYawRate * speedRatio * 0.032,
            -0.22,
            0.22
          );
          const accelLeanX = THREE.MathUtils.clamp(rig.curFwdAccel * 0.01, -0.12, 0.12);
          bodyPosY = -0.06;
          bodyRotZ += turnBankZ;
          bodyRotX += (weapon === 'mallet' ? -0.04 : horizSpeed > 6.3 ? 0.08 : 0.04) + accelLeanX;
          break;
        }
        case 'punch': {
          const progress =
            1 -
            THREE.MathUtils.clamp(
              snapshot.actionTimer / Math.max(0.18, rig.punchDuration),
              0,
              1
            );
          if (rig.punchVariant === 'haymaker') {
            // Heavy Charged Knockout Smash: deep tense coil -> explosive 360° tornado whip with Kime lock -> guard settle
            if (progress < 0.2) {
              const u = easeInQuad(progress / 0.2);
              bodyPosY = THREE.MathUtils.lerp(-0.08, -0.16, u);
              bodyRotX += 0.14 * u;
              bodyRotY = THREE.MathUtils.lerp(0, -0.78, u);
            } else if (progress < 0.66) {
              const u = (progress - 0.2) / 0.46;
              const inv = 1 - u * u;
              const whip = 1 - inv * inv * inv;
              bodyPosY = -0.08 + Math.sin(u * Math.PI) * 0.07;
              bodyRotX += THREE.MathUtils.lerp(0.14, 0.04, whip);
              bodyRotY = THREE.MathUtils.lerp(-0.78, Math.PI * 2 + 0.18, whip);
            } else {
              const u = easeInOutCubic((progress - 0.66) / 0.34);
              bodyPosY = -0.08;
              bodyRotY = THREE.MathUtils.lerp(Math.PI * 2 + 0.18, Math.PI * 2, u);
            }
          } else if (rig.punchVariant === 'uppercut' && !weapon) {
            // Rising Uppercut Finisher (moveVariant: 2): deep squat coil -> explosive vertical launch + Kime hold -> balanced guard!
            if (progress < 0.2) {
              const u = easeInQuad(progress / 0.2);
              bodyPosY = THREE.MathUtils.lerp(-0.08, -0.15, u);
              bodyRotX += 0.14 * u;
              bodyRotY = THREE.MathUtils.lerp(0, -0.22, u);
            } else if (progress < 0.64) {
              const u = (progress - 0.2) / 0.44;
              const uSnap = Math.min(1, u / 0.42);
              const inv = 1 - uSnap * uSnap;
              const whip = 1 - inv * inv * inv;
              const arch = Math.sin(u * Math.PI);
              bodyPosY = THREE.MathUtils.lerp(-0.14, 0.06, arch);
              bodyRotX += THREE.MathUtils.lerp(0.14, -0.08, whip);
              bodyRotY = THREE.MathUtils.lerp(-0.22, 0.22, whip);
            } else {
              const u = easeInOutCubic((progress - 0.64) / 0.36);
              bodyPosY = THREE.MathUtils.lerp(0.0, -0.08, u);
              bodyRotX += THREE.MathUtils.lerp(-0.06, 0, u);
              bodyRotY = THREE.MathUtils.lerp(0.22, 0, u);
            }
          } else if (rig.punchVariant === 'hook' && !weapon) {
            // Right Power Cross (moveVariant: 1): rooted feet, crisp hip-assist yaw (skeleton owns thorax twist, zero side-tip!)
            const crossCurve = strikeCurve4Stage(progress, 0.14, 0.32, 0.58, 0.32, 0.06);
            bodyPosY = -0.08 - Math.max(0, -crossCurve) * 0.05;
            bodyRotY = crossCurve * 0.18;
          } else if (rig.punchVariant === 'throw') {
            const tossCurve = strikeCurve4Stage(progress, 0.16, 0.4, 0.6, 0.3, 0.06);
            bodyRotX += tossCurve * 0.22;
          } else if (weapon === 'bat' || weapon === 'nunchucks') {
            const p = progress;
            const mv = rig.activeMoveVariant;
            const sweep = strikeCurve4Stage(p, 0.18, 0.42, 0.64, 0.48, 0.08);
            if (mv === 1) {
              bodyRotY = -sweep * 0.45;
            } else if (mv === 2) {
              bodyPosY = -0.07 + Math.sin(p * Math.PI) * 0.08;
              bodyRotX += sweep * 0.16;
              bodyRotY = sweep * 0.28;
            } else {
              bodyRotY = sweep * 0.48;
            }
          } else if (weapon === 'pan' || weapon === 'mallet' || weapon === 'shovel') {
            const p = progress;
            const mv = rig.activeMoveVariant;
            const bonk = strikeCurve4Stage(p, 0.2, 0.44, 0.66, 0.45, 0.08);
            if (mv === 1) {
              bodyRotY = bonk * 0.35;
            } else if (mv === 2) {
              bodyPosY = -0.07 + Math.sin(p * Math.PI) * 0.09;
              bodyRotX += bonk * 0.18;
            } else {
              bodyRotX += bonk * 0.14;
            }
          } else {
            // Left Snap Jab (moveVariant: 0) or firearm recoil: 100% rooted feet, razor Kime lock!
            const isLeft = snapshot.punchHand === 'left' && !weapon;
            const snap = strikeCurve4Stage(progress, 0.08, 0.26, 0.56, 0.14, 0.05);
            bodyPosY = -0.08;
            bodyRotY = !weapon ? (isLeft ? -0.14 : 0.14) * snap : 0;
          }
          break;
        }
        case 'dropkick': {
          const kv = rig.dropkickVariant;
          const progress =
            1 -
            THREE.MathUtils.clamp(
              snapshot.actionTimer / Math.max(0.24, rig.dropkickDuration),
              0,
              1
            );
          if (kv === 0) {
            // Variant 0: FRONT SNAP KICK (ĐÁ THẲNG!) — 4-beat planted balance pivot (zero floating!)
            const kickEnv =
              progress < 0.2
                ? easeOutCubic(progress / 0.2) * 0.5
                : progress < 0.36
                ? THREE.MathUtils.lerp(0.5, 1.0, easeOutCubic((progress - 0.2) / 0.16))
                : progress < 0.58
                ? 1.0
                : 1 - easeInOutCubic((progress - 0.58) / 0.42);
            bodyPosY = -0.07;
            bodyRotX = -0.08 * kickEnv;
            bodyRotZ = 0;
            bodyRotY = rig.kickLegSide * 0.14 * kickEnv;
          } else if (kv === 1) {
            // Variant 1: SPINNING ROUNDHOUSE KICK (ĐÁ XOAY!) — 100% grounded pivot foot!
            // If snapshot.spinY is still 0 (e.g. client prediction startup), drive S-curve yaw cleanly; otherwise root spinY handles 360°!
            const coil = progress < 0.16 ? Math.sin((progress / 0.16) * Math.PI * 0.5) : 0;
            bodyPosY = -0.07 - coil * 0.05;
            bodyRotX = 0;
            bodyRotZ = 0;
            if (Math.abs(snapshot.spinY) < 0.02) {
              if (progress < 0.16) {
                bodyRotY = -0.44 * easeInQuad(progress / 0.16);
              } else if (progress < 0.78) {
                const u = (progress - 0.16) / 0.62;
                const s = u * u * (3 - 2 * u);
                bodyRotY = THREE.MathUtils.lerp(-0.44, Math.PI * 2, s);
              } else {
                bodyRotY = Math.PI * 2;
              }
            } else {
              bodyRotY = 0;
            }
          } else {
            // Variant 2: 5-BEAT DYNAMIC SONG PHI CƯỚC! (Squat -> Airborne Tuck -> Twin-Piston Whip -> Parabolic Descent -> Kip-Up!)
            if (progress < 0.14) {
              const u = easeInQuad(progress / 0.14);
              bodyPosY = THREE.MathUtils.lerp(-0.07, -0.16, u);
              bodyRotX = THREE.MathUtils.lerp(0, 0.22, u);
            } else if (progress < 0.3) {
              const u = easeOutCubic((progress - 0.14) / 0.16);
              bodyPosY = THREE.MathUtils.lerp(-0.15, 0.17, u);
              bodyRotX = THREE.MathUtils.lerp(0.22, -0.86, u);
            } else if (progress < 0.52) {
              const u = (progress - 0.3) / 0.22;
              const thrust = Math.sin(u * Math.PI);
              bodyPosY = 0.17 + thrust * 0.07;
              bodyRotX = -0.86 - thrust * 0.08;
            } else if (progress < 0.78) {
              const u = easeInQuad((progress - 0.52) / 0.26);
              bodyPosY = THREE.MathUtils.lerp(0.18, -0.12, u);
              bodyRotX = THREE.MathUtils.lerp(-0.88, 0.14, u);
            } else {
              const u = easeOutCubic((progress - 0.78) / 0.22);
              bodyPosY = THREE.MathUtils.lerp(-0.12, -0.08, u);
              bodyRotX = THREE.MathUtils.lerp(0.14, 0, u);
            }
            bodyRotZ = 0;
          }
          break;
        }
        case 'headbutt': {
          // Coiled ram anticipation -> explosive horizontal torpedo headbutt -> balanced guard recovery
          const progress = 1 - THREE.MathUtils.clamp(snapshot.actionTimer / 0.34, 0, 1);
          const ram = strikeCurve4Stage(progress, 0.2, 0.4, 0.66, 0.38, 0.07);
          bodyPosY = -0.07 - Math.max(0, -ram) * 0.12 + Math.max(0, ram) * 0.06;
          bodyRotX = ram * 0.72;
          break;
        }
        case 'grabbing': {
          bodyPosY = -0.1;
          bodyRotX = 0.24 + Math.sin(time * 24) * 0.05;
          bodyRotZ = Math.sin(time * 17) * 0.09;
          break;
        }
        case 'carrying': {
          const struggle = THREE.MathUtils.clamp(snapshot.struggleProgress ?? 0, 0, 1);
          const strainSway = Math.sin(time * (7.5 + struggle * 8.5)) * (0.045 + struggle * 0.085);
          bodyRotX = -0.08 + Math.abs(strainSway) * 0.25;
          bodyRotZ = (isMoving ? swing * 0.16 : 0) + strainSway;
          bodyPosY = -0.14 - struggle * 0.025 + (isMoving ? Math.abs(swing) * 0.045 : 0);
          break;
        }
        case 'ledge_grab': {
          bodyPosY = -0.12 + Math.sin(time * 11) * 0.035;
          bodyRotX = 0.22 + Math.sin(time * 9) * 0.06;
          bodyRotZ = Math.sin(time * 8.5) * 0.08;
          break;
        }
        case 'dodge': {
          const rawDodge = snapshot.dodgeTimer ?? snapshot.actionTimer;
          const p = 1 - THREE.MathUtils.clamp(rawDodge / Math.max(0.2, rig.dodgeDuration), 0, 1);
          const rollS = p * p * (3 - 2 * p);
          bodyPosY = -0.12 + Math.sin(p * Math.PI) * 0.14;
          bodyRotX = rollS * Math.PI * 2;
          bodyRotY = 0;
          bodyRotZ = 0;
          break;
        }
        case 'charge': {
          const c = chargeVal;
          const tremor = Math.sin(time * (32 + c * 36)) * (0.015 + c * 0.032);
          bodyPosY = -0.08 - c * 0.07 + Math.abs(tremor) * 0.35;
          bodyRotY = -0.36 - c * 0.44 + tremor;
          bodyRotX += -0.06 - c * 0.12;
          break;
        }
        case 'guard': {
          bodyPosY = -0.1;
          bodyRotX += 0.12;
          break;
        }
        case 'parry': {
          const p = 1 - THREE.MathUtils.clamp(snapshot.actionTimer / 0.32, 0, 1);
          bodyPosY = -0.04 + (1 - p) * 0.08;
          bodyRotX += -0.16 * (1 - p * 0.5);
          break;
        }
        case 'swim': {
          const chill = THREE.MathUtils.clamp(snapshot.chillProgress ?? 0, 0, 1);
          const bob = Math.sin(time * 6.5) * 0.055;
          const shiver = Math.sin(time * (38 + chill * 28)) * (0.028 + chill * 0.09);
          bodyPosY = -0.14 + bob;
          bodyRotX = 0.36 + Math.cos(time * 6.5) * 0.08;
          bodyRotZ = Math.sin(time * 9) * 0.1 + shiver;
          break;
        }
        case 'climb': {
          const cSin = Math.sin(time * 15);
          bodyPosY = -0.06 + Math.abs(cSin) * 0.06;
          bodyRotX = -0.14;
          bodyRotZ = cSin * 0.14;
          bodyRotY = -cSin * 0.12;
          break;
        }
        case 'anchored': {
          const gale = Math.sin(time * 24);
          bodyPosY = 0.06 + gale * 0.035;
          bodyRotX = 1.12 + gale * 0.12;
          bodyRotZ = Math.cos(time * 21) * 0.16;
          bodyRotY = Math.sin(time * 17) * 0.1;
          break;
        }
        case 'dragging': {
          const strain = Math.sin(time * 16);
          const step = isMoving ? swing : Math.sin(time * 5) * 0.35;
          bodyPosY = -0.12 + Math.abs(step) * 0.05;
          bodyRotX = -0.28 + strain * 0.05;
          bodyRotZ = (isMoving ? step * 0.16 : 0) + Math.cos(time * 14) * 0.05;
          break;
        }
        case 'exhausted': {
          const pant = Math.sin(time * 11);
          bodyPosY = -0.12 + pant * 0.03;
          bodyRotX += 0.32 + pant * 0.06;
          bodyRotZ += isMoving ? swing * 0.16 : Math.sin(time * 3.5) * 0.05;
          break;
        }
        case 'downed': {
          const revProg = THREE.MathUtils.clamp(snapshot.reviveProgress ?? 0, 0, 1);
          const breathe = Math.sin(time * 4.6);
          bodyPosY = -0.22 + revProg * 0.08 + breathe * 0.02;
          bodyRotX = 0.54 - revProg * 0.2 + breathe * 0.05;
          bodyRotZ = 0.18 * (1 - revProg * 0.5) + Math.sin(time * 3.4) * 0.05;
          break;
        }
        case 'reviving': {
          const pat = Math.sin(time * 15);
          bodyPosY = -0.14 + Math.abs(pat) * 0.028;
          bodyRotX = 0.36 + pat * 0.04;
          break;
        }
        case 'ultimate': {
          switch (snapshot.animal) {
            case 'croc':
              bodyPosY = -0.06 + Math.sin(time * 16) * 0.05;
              bodyRotX = 0.28;
              bodyRotY = time * 19.5;
              break;
            case 'otter':
              bodyPosY = -0.02 + Math.sin(time * 12) * 0.08;
              bodyRotY = time * 15.5;
              bodyRotZ = Math.sin(time * 10) * 0.16;
              break;
            case 'dino':
            case 'husky':
              bodyPosY = -0.05 + Math.abs(Math.sin(time * 10.5)) * 0.06;
              bodyRotX = -0.22 + Math.sin(time * 40) * 0.045;
              break;
            case 'golden':
            case 'corgi':
            default: {
              const bound = Math.sin(time * 22);
              bodyPosY = -0.07 + Math.abs(bound) * 0.14;
              bodyRotX = 0.48;
              bodyRotZ = bound * 0.14;
              break;
            }
          }
          break;
        }
        case 'ko': {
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
          bodyPosY = -0.27 + bounceLift;
          bodyRotX = snapshot.grounded ? rig.koPitchAngle : Math.PI * 0.44 + rig.koPitchAngle;
          bodyRotZ = rig.koRollAngle + Math.sin(time * 3.5) * 0.22 + 0.55;
          break;
        }
        case 'celebrate': {
          const hop = Math.abs(Math.sin(time * 7.2));
          bodyPosY = -0.06 + hop * 0.24;
          bodyRotY = Math.sin(time * 3.6) * 0.3;
          break;
        }
      }

      if (rig.bellyFlopTimer > 0 && (snapshot.action === 'idle' || snapshot.action === 'run')) {
        // Cushioned athletic combat squat landing -> spring up into Pro-Fighter Guard!
        const u = Math.sin((rig.bellyFlopTimer / 0.24) * Math.PI);
        bodyPosY = THREE.MathUtils.lerp(bodyPosY, -0.14, u);
        bodyRotX = THREE.MathUtils.lerp(bodyRotX, 0.14, u);
      }
      if (isExhausted && (effectiveAction === 'idle' || effectiveAction === 'run')) {
        const pant = Math.sin(time * 11);
        bodyPosY = Math.min(bodyPosY, -0.12) + pant * 0.025;
        bodyRotX += 0.26 + pant * 0.05;
      }
      if (snapshot.guarding && (snapshot.action === 'idle' || snapshot.action === 'run')) {
        bodyPosY = Math.min(bodyPosY, -0.1);
      }
    }

    if (snapshot.emote && snapshot.emoteTimer > 0 && !isKo && !isCarried && !isFrozen && !isLedgeGrab) {
      if (snapshot.emote === 'dance') {
        const groove = Math.sin(time * 11);
        bodyPosY += Math.abs(groove) * 0.11;
        bodyRotZ += groove * 0.2;
      } else if (snapshot.emote === 'angry') {
        bodyPosY += Math.abs(Math.sin(time * 18)) * 0.08;
      } else if (snapshot.emote === 'help') {
        bodyPosY += Math.abs(Math.sin(time * 11)) * 0.14;
        bodyRotZ += Math.sin(time * 18) * 0.15;
      }
    }

    if (stumbleVal > 0 && !isKo && !isFrozen && !isCarried) {
      const stW = THREE.MathUtils.clamp(stumbleVal / 0.35, 0.28, 1);
      bodyPosY = THREE.MathUtils.lerp(
        bodyPosY,
        -0.14 + Math.abs(Math.sin(time * 16)) * 0.1,
        stW
      );
      bodyRotX += stW * (0.58 + Math.sin(time * 19) * 0.28);
      bodyRotZ += stW * Math.cos(time * 17) * 0.42;
    }

    if (!isFrozen && !isKo) {
      const ragScale = isAnchored ? 0.35 : 0.72;
      bodyRotX += rig.ragTorsoAngleX * ragScale;
      bodyRotZ += rig.ragTorsoAngleZ * ragScale;
    }

    if (isShocked && !isFrozen) {
      bodyPosY += Math.sin(time * 64) * 0.045;
      bodyRotZ += Math.cos(time * 58) * 0.18;
      bodyRotX += Math.sin(time * 52) * 0.1;
    }

    if (isFrozen) {
      bodyPosY = -0.06;
      bodyRotX = 0;
      bodyRotY = 0;
      bodyRotZ = 0;
    }

    rig.bodyPivot.visible = true;

    let targetScarfX = 0.18;
    let targetScarfZ = 0;
    let targetCapeX = 0.14;
    let targetCapeZ = 0;
    if (rig.accessoryNodes.scarf.visible || rig.accessoryNodes.cape.visible) {
      const flutterSpeed = isFrozen ? 0 : 4.2 + horizSpeed * 1.35;
      const flutterAmp = isFrozen
        ? 0.04
        : Math.min(0.72, 0.08 + horizSpeed * 0.068 + (snapshot.grounded ? 0 : 0.18));
      const fallBillow = snapshot.grounded ? 0 : THREE.MathUtils.clamp(-snapshot.vy * 0.045, -0.14, 0.36);
      const spinFlareZ = THREE.MathUtils.clamp(-rig.curYawRate * 0.048, -0.45, 0.45);
      targetScarfX =
        0.18 + flutterAmp * 0.75 + fallBillow + Math.sin(time * flutterSpeed) * flutterAmp * 0.42;
      targetScarfZ = spinFlareZ + Math.cos(time * flutterSpeed * 0.85) * flutterAmp * 0.36;
      targetCapeX =
        0.14 + flutterAmp * 0.95 + fallBillow * 1.15 + Math.sin(time * (flutterSpeed + 1.4)) * flutterAmp * 0.32;
      targetCapeZ = spinFlareZ * 1.1 + Math.sin(time * flutterSpeed * 0.7) * flutterAmp * 0.22;
    }

    const isStrike =
      snapshot.action === 'punch' ||
      snapshot.action === 'headbutt' ||
      snapshot.action === 'dropkick' ||
      snapshot.action === 'dodge' ||
      snapshot.action === 'parry' ||
      isUltActive ||
      isShocked ||
      isFrozen;
    const dampSpeed = snapshot.action === 'dodge' ? 36 : isStrike ? 32 : 20;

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
      targetScarfX,
      targetScarfZ,
      targetCapeX,
      targetCapeZ
    );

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

    // Angel Wings gentle sin flutter & festive pom/bell jingle (evaluated only when equipped!)
    const hasEmote = Boolean(snapshot.emote && snapshot.emoteTimer > 0);
    if (rig.accessoryNodes.angel_wings.visible) {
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
    }
    if (hasFestiveHat) {
      this.applyFestiveHeadMotion(
        rig,
        time,
        isFrozen ? 0 : isMoving ? 0.55 + Math.min(0.65, horizSpeed * 0.08) : snapshot.action === 'celebrate' || hasEmote ? 0.9 : 0.16,
        isFrozen ? 0 : rig.earAngle
      );
    }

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
      const isRemoteStaminaOnly = !isLocalHud && !isKo && !isDowned;
      const quantSteps = isRemoteStaminaOnly ? 10 : 20;
      const quantized = Math.round(barRatio * quantSteps);
      const hudFlags =
        (snapshot.onFireStreak ? 1 : 0) |
        (isKo ? 2 : 0) |
        (isFrozen ? 4 : 0) |
        (isDowned ? (revProg > 0.01 ? 16 : 8) : 0);
      const metaChanged =
        rig.lastHudKey === '' ||
        rig.lastHudFlags !== hudFlags ||
        rig.lastHudName !== snapshot.name ||
        rig.lastHudColor !== snapshot.color ||
        rig.lastHudTeam !== rig.activeTeam ||
        rig.lastHudTitle !== titleId;
      const quantChanged = rig.lastHudQuant !== quantized;
      const throttleOk =
        !isRemoteStaminaOnly ||
        quantized === 0 ||
        quantized === quantSteps ||
        time - (rig.lastHudRedrawTime ?? -1) >= 0.22;
      if (metaChanged || (quantChanged && throttleOk)) {
        rig.lastHudName = snapshot.name;
        rig.lastHudColor = snapshot.color;
        rig.lastHudTeam = rig.activeTeam;
        rig.lastHudTitle = titleId;
        rig.lastHudFlags = hudFlags;
        rig.lastHudQuant = quantized;
        rig.lastHudKey = '1';
        rig.lastHudRedrawTime = time;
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

  public updateMenuPose(
    rig: AnimalRig,
    dt: number,
    time: number,
    celebrate: boolean,
    previewMove?: MenuPreviewMove,
    previewElapsed = 0
  ): void {
    if (!rig.hasCustomModel) {
      rig.root.visible = false;
      return;
    }
    rig.root.visible = true;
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

    const activeMove: MenuPreviewMove = previewMove ?? (celebrate ? 'celebrate' : 'idle');
    const prof = SPECIES_SKEL_PROFILE[rig.animal] ?? SPECIES_SKEL_PROFILE.corgi;
    const t = Math.max(0, previewElapsed);
    const idPhase = (rig.blinkOffset ?? 0) * 1.7;

    // Prevent backward 360° unwind & clamp angular spring velocity when exiting Spinning Roundhouse preview
    if (activeMove !== 'roundhouse') {
      if (rig.prevMenuMove === 'roundhouse') {
        rig.bodyRotVelY *= 0.2;
        rig.customRotVelY *= 0.2;
      }
      rig.curBodyRotY = wrapAnglePi(rig.curBodyRotY);
      rig.curCustomRotY = wrapAnglePi(rig.curCustomRotY);
    }
    rig.prevMenuMove = activeMove;

    let bodyY = -0.06;
    let sxz = 1;
    let sy = 1;
    let bodyRotX = 0;
    let bodyRotY = 0;
    let bodyRotZ = 0;
    let scarfX = 0.16;
    let scarfZ = 0;
    let capeX = 0.12;
    let capeZ = 0;
    let menuLift = 0;
    let targetZ = 0;
    let targetRotX = 0;
    let targetRotY = 0;
    let targetRotZ = 0;
    let targetSq = 0;
    let dampSpd = 20;
    let wingTarget = Math.sin(time * 3.2) * 0.14;
    let festiveHeadAmp = 0.2;
    let festiveEarTarget = Math.sin(time * 2.8) * 0.06;

    if (activeMove === 'punch_combo') {
      // 3-Hit Pro-Fighter Boxing Showcase (1.35s, synced to SceneManager VFX @ 0.14s, 0.48s, 0.86s!)
      // Rooted feet (ZERO bowling-pin side tilt, ZERO 128° back-turn!), crisp forward step lunge + Kime holds!
      dampSpd = 64;
      if (t < 0.36) {
        // Hit 1: Razor Cobra Left Jab (Kime lock across 0.12..0.21s -> VFX @ 0.14s!)
        const p = t / 0.36;
        const snap = strikeCurve4Stage(p, 0.08, 0.28, 0.56, 0.12, 0.04);
        const pos = Math.max(0, snap);
        bodyY = -0.08;
        bodyRotY = -0.12 * snap;
        targetZ = 0.12 * pos;
        targetSq = 0.07 * pos - Math.max(0, -snap) * 0.04;
        scarfZ = 0.16 * snap;
        capeZ = 0.2 * snap;
      } else if (t < 0.76) {
        // Hit 2: Heavy Rotational Right Power Cross (Kime lock across 0.47..0.58s -> VFX @ 0.48s!)
        const p = (t - 0.36) / 0.4;
        const cross = strikeCurve4Stage(p, 0.14, 0.3, 0.58, 0.28, 0.05);
        const pos = Math.max(0, cross);
        const coil = Math.max(0, -cross);
        bodyY = -0.08 - coil * 0.05;
        bodyRotY = cross * 0.18;
        targetZ = pos * 0.17 - coil * 0.05;
        targetSq = pos * 0.09 - coil * 0.08;
        scarfZ = -0.24 * cross;
        capeZ = -0.3 * cross;
      } else {
        // Hit 3: Deep Squat Coil -> Explosive Vertical Rising Uppercut (VFX @ 0.86s) -> Locked Pro-Fighter Guard!
        const p = THREE.MathUtils.clamp((t - 0.76) / 0.59, 0, 1);
        if (p < 0.14) {
          const u = easeInQuad(p / 0.14);
          bodyY = THREE.MathUtils.lerp(-0.08, -0.15, u);
          bodyRotY = -0.2 * u;
          targetZ = -0.04 * u;
          targetSq = -0.14 * u;
        } else if (p < 0.54) {
          const u = (p - 0.14) / 0.4;
          const uSnap = Math.min(1, u / 0.36);
          const inv = 1 - uSnap * uSnap;
          const whip = 1 - inv * inv * inv;
          const airArc = Math.sin(u * Math.PI);
          bodyY = THREE.MathUtils.lerp(-0.14, 0.04, airArc);
          bodyRotY = THREE.MathUtils.lerp(-0.2, 0.22, whip);
          menuLift = 0.11 * airArc;
          targetZ = 0.16 * airArc;
          targetSq = 0.14 * airArc;
        } else {
          // Cushioned landing absorb -> rock-solid Orthodox Pro-Fighter Guard hold!
          const u = easeOutCubic(Math.min(1, (p - 0.54) / 0.24));
          const absorb = p < 0.78 ? Math.sin(((p - 0.54) / 0.24) * Math.PI) : 0;
          bodyY = -0.08 - absorb * 0.04;
          bodyRotY = THREE.MathUtils.lerp(0.22, 0, u);
          targetSq = -0.09 * absorb;
        }
      }
      scarfX = 0.46;
      capeX = 0.54;
      wingTarget = Math.sin(time * 16) * 0.32;
      festiveHeadAmp = 0.82;
      festiveEarTarget = 0.18;
    } else if (activeMove === 'dropkick') {
      // Dynamic 5-Beat SONG PHI CƯỚC! Showcase (1.15s: VFX @ 0.10s launch, 0.34s twin-piston whip, 0.84s squat land -> guard!)
      dampSpd = 62;
      const p = THREE.MathUtils.clamp(t / 1.15, 0, 1);
      if (p < 0.11) {
        // Beat 1: Deep coiled spring squat (0.00..0.13s)
        const u = easeInQuad(p / 0.11);
        bodyY = THREE.MathUtils.lerp(-0.07, -0.17, u);
        bodyRotX = 0.24 * u;
        menuLift = 0;
        targetZ = -0.05 * u;
        targetSq = -0.18 * u;
      } else if (p < 0.27) {
        // Beat 2: Explosive jump + airborne double-knee chamber rotating supine! (0.13..0.31s)
        const u = easeOutCubic((p - 0.11) / 0.16);
        bodyY = THREE.MathUtils.lerp(-0.15, 0.14, u);
        bodyRotX = THREE.MathUtils.lerp(0.24, -0.84, u);
        menuLift = 0.34 * u;
        targetZ = THREE.MathUtils.lerp(-0.05, 0.1, u);
        targetSq = THREE.MathUtils.lerp(-0.14, 0.08, u);
      } else if (p < 0.46) {
        // Beat 3: TWIN-PISTON WHIP THRUST & KIME APEX (@ 0.34s VFX -> crests dynamically at p=0.40!)
        const u = (p - 0.27) / 0.19;
        const thrust = Math.sin(u * Math.PI);
        bodyY = 0.14 + thrust * 0.07;
        bodyRotX = -0.84 - easeOutCubic(Math.min(1, u / 0.45)) * 0.1;
        menuLift = 0.34 + Math.sin(u * Math.PI * 0.85) * 0.12;
        targetZ = 0.1 + easeOutCubic(Math.min(1, u / 0.45)) * 0.12;
        targetSq = 0.16 * Math.sin(Math.min(1, u * 1.2) * Math.PI * 0.5);
      } else if (p < 0.73) {
        // Beat 4: Parabolic ballistic gravity descent + re-tuck curl (0.53..0.84s — zero static statue hover!)
        const u = easeInQuad((p - 0.46) / 0.27);
        bodyY = THREE.MathUtils.lerp(0.16, -0.14, u);
        bodyRotX = THREE.MathUtils.lerp(-0.92, 0.18, u);
        menuLift = THREE.MathUtils.lerp(0.36, 0, u);
        targetZ = THREE.MathUtils.lerp(0.22, 0.03, u);
        targetSq = THREE.MathUtils.lerp(0.12, -0.2, u);
      } else {
        // Beat 5: Cushioned combat squat touchdown (@ 0.84s) -> crisp kip-up into Orthodox Pro-Fighter Guard!
        const u = easeOutCubic((p - 0.73) / 0.27);
        const pop = Math.sin(Math.min(1, u * 1.4) * Math.PI);
        bodyY = THREE.MathUtils.lerp(-0.15, -0.08, u);
        bodyRotX = THREE.MathUtils.lerp(0.18, 0, u);
        menuLift = 0;
        targetZ = THREE.MathUtils.lerp(0.03, 0, u);
        targetSq = THREE.MathUtils.lerp(-0.2, 0, u) + pop * 0.05;
      }
      scarfX = 0.6;
      capeX = 0.7;
      wingTarget = Math.sin(time * 18) * 0.38;
      festiveHeadAmp = 0.9;
      festiveEarTarget = 0.3;
    } else if (activeMove === 'roundhouse') {
      // Grounded Pro Muay-Thai / Taekwondo 360° Spinning Roundhouse (0.95s, VFX @ 0.24s!)
      // Supporting pivot foot stays 100% PLANTED on disc (menuLift = 0, bodyRotZ = 0)!
      dampSpd = 66;
      const p = THREE.MathUtils.clamp(t / 0.95, 0, 1);
      if (p < 0.16) {
        // Beat 1: Coiled counter-twist wind-up
        const u = easeInQuad(p / 0.16);
        bodyY = THREE.MathUtils.lerp(-0.07, -0.12, u);
        bodyRotY = -0.46 * u;
        targetSq = -0.1 * u;
      } else if (p < 0.72) {
        // Beat 2 & 3: Explosive S-curve 360° hip-whip + grounded front Kime sweep!
        const u = (p - 0.16) / 0.56;
        const inv = 1 - u * u;
        const spinWhip = 1 - inv * inv * inv;
        const arc = Math.sin(u * Math.PI);
        bodyY = -0.07;
        bodyRotY = THREE.MathUtils.lerp(-0.46, Math.PI * 2 + 0.08, spinWhip);
        menuLift = 0;
        targetZ = 0.07 * arc;
        targetSq = 0.09 * arc;
        scarfZ = -0.36 * arc;
        capeZ = -0.44 * arc;
      } else {
        // Beat 4: Crisp braking lock straight into Orthodox Pro-Fighter Guard!
        const u = easeOutCubic((p - 0.72) / 0.28);
        bodyY = -0.08;
        bodyRotY = THREE.MathUtils.lerp(Math.PI * 2 + 0.08, Math.PI * 2, u);
        targetSq = -0.05 * Math.sin(u * Math.PI);
      }
      scarfX = 0.52;
      capeX = 0.62;
      wingTarget = Math.sin(time * 16) * 0.34;
      festiveHeadAmp = 0.85;
      festiveEarTarget = 0.24;
    } else if (activeMove === 'sprint') {
      // Grounded Athletic Brawler Sprint Showcase (1.8s, synced to SceneManager dust VFX @ 0.14 + k*0.26s!)
      dampSpd = 48;
      const rampIn = easeOutCubic(THREE.MathUtils.clamp(t / 0.14, 0, 1));
      const rampOut = t > 1.54 ? easeInOutCubic(THREE.MathUtils.clamp(1 - (t - 1.54) / 0.26, 0, 1)) : 1;
      const amp = rampIn * rampOut;
      const phase = ((t - 0.14) / 0.26) * Math.PI + Math.PI * 0.5;
      const gait = evaluateFourPhaseGait(phase, amp, true, prof, rig.animal === 'husky');
      bodyY = -0.06;
      bodyRotX = 0.1 * amp;
      menuLift = gait.gaitLift * amp;
      targetZ = 0.04 * amp;
      targetRotX = 0.04 * amp;
      targetRotZ = gait.bodySwayZ * 0.45 * amp;
      targetSq = gait.gaitSquash * amp;
      scarfX = 0.44 + gait.gaitLift * 2.4;
      capeX = 0.52 + gait.gaitLift * 2.8;
      wingTarget = Math.sin(phase) * 0.32 * amp;
      festiveHeadAmp = 0.8 * amp + 0.15;
      festiveEarTarget = -gait.gaitSquash * 1.4;
    } else if (activeMove === 'celebrate') {
      dampSpd = 26;
      const hop = evaluateJoyfulHop(time * 11.2);
      bodyY = -0.06 - hop.cushion * 0.045 + hop.air * 0.22;
      bodyRotY = hop.yawGroove * 0.24;
      bodyRotZ = hop.altSway * (0.04 + hop.air * 0.075);
      sxz = 1 - hop.air * 0.05 + hop.cushion * 0.04;
      sy = 1 + hop.air * 0.08 - hop.cushion * 0.06;
      scarfX = 0.36 + hop.air * 0.36;
      capeX = 0.4 + hop.air * 0.44;
      menuLift = hop.air * 0.22;
      targetRotX = -hop.air * 0.09 + hop.cushion * 0.05;
      targetRotY = hop.yawGroove * 0.26;
      targetRotZ = hop.altSway * (0.05 + hop.air * 0.09);
      targetSq = hop.air * 0.16 - hop.cushion * 0.13;
      wingTarget = Math.sin(time * 14.5) * 0.38;
      festiveHeadAmp = 0.92;
      festiveEarTarget = hop.cushion * 0.26 - hop.air * 0.32;
    } else {
      // Living, Breathing Organic Studio Idle (zero metronome bobbing!)
      const idle = evaluateOrganicIdle(time, idPhase, rig.animal, prof);
      bodyY = -0.06 + idle.bodyLift;
      bodyRotY = idle.spineYaw * 0.85;
      sy = 1 + idle.bodySquash * 0.45;
      scarfX = 0.16 + idle.breath * 0.05;
      capeX = 0.12 + idle.breath * 0.045;
      targetRotX = -idle.breath * 0.018;
      targetRotY = idle.spineYaw * 0.65;
      targetRotZ = -idle.weightShift * 0.032 * prof.idleSwagger;
      targetSq = idle.bodySquash;
    }

    this.applyDampedJoints(
      rig,
      dt,
      dampSpd,
      bodyY,
      sxz,
      sy,
      bodyRotX,
      bodyRotY,
      bodyRotZ,
      scarfX,
      scarfZ,
      capeX,
      capeZ
    );

    this.applyWingFlutter(rig, wingTarget, dt);
    this.applyFestiveHeadMotion(rig, time, festiveHeadAmp, festiveEarTarget);

    const contOmega = dampSpd >= 45 ? 82 : dampSpd * 1.25;
    const contZeta = dampSpd >= 45 ? 0.96 : activeMove === 'idle' ? 0.86 : 0.78;
    stepSpring1D(rig.curCustomZ, rig.customVelZ, targetZ, contOmega, contZeta, dt);
    rig.curCustomZ = SCRATCH_SPRING_VAL;
    rig.customVelZ = SCRATCH_SPRING_VEL;

    stepSpring1D(rig.curCustomRotX, rig.customRotVelX, targetRotX, contOmega, contZeta, dt);
    rig.curCustomRotX = SCRATCH_SPRING_VAL;
    rig.customRotVelX = SCRATCH_SPRING_VEL;

    stepSpring1D(rig.curCustomRotY, rig.customRotVelY, targetRotY, contOmega, contZeta, dt);
    rig.curCustomRotY = SCRATCH_SPRING_VAL;
    rig.customRotVelY = SCRATCH_SPRING_VEL;

    stepSpring1D(rig.curCustomRotZ, rig.customRotVelZ, targetRotZ, contOmega, contZeta, dt);
    rig.curCustomRotZ = SCRATCH_SPRING_VAL;
    rig.customRotVelZ = SCRATCH_SPRING_VEL;

    stepSpring1D(rig.curCustomSquash, rig.customSquashVel, targetSq, contOmega * 1.05, 0.68, dt);
    rig.curCustomSquash = THREE.MathUtils.clamp(SCRATCH_SPRING_VAL, -0.32, 0.32);
    rig.customSquashVel = SCRATCH_SPRING_VEL;

    const csy = 1 + rig.curCustomSquash;
    const csxz = 1 / Math.sqrt(Math.max(0.7, csy));

    if (rig.customExtras?.hasSkeleton) {
      this.updateCustomMenuSkeleton(rig, dt, time, activeMove === 'celebrate', activeMove, t);
    } else {
      const exprSquint = activeMove !== 'idle';
      this.setCustomEyeExpression(
        rig,
        exprSquint ? 'squint' : isOrganicBlinkActive(time, rig.blinkOffset) ? 'blink' : 'neutral'
      );
    }

    // Foot-pinned flush grounding onto Menu cobblestone patioDisk / Studio disc (top = +0.006 -> local -0.544)
    const totalRotX = rig.bodyPivot.rotation.x + rig.curCustomRotX;
    const totalRotZ = rig.bodyPivot.rotation.z + rig.curCustomRotZ;
    const soleGain = prof.soleDropGain;
    const soleMinY = rig.customExtras?.hasSkeleton
      ? GLB_TEMPLATE_MIN_Y - computeCustomSkeletalSoleDrop(rig.customSkelState, soleGain)
      : GLB_TEMPLATE_MIN_Y;
    const flushMenuY = computeFlushGlbContainerY(
      rig.bodyPivot.position.y,
      rig.bodyPivot.scale.y,
      csy,
      MENU_PATIO_ROOT_FLOOR_Y,
      menuLift,
      totalRotX,
      totalRotZ,
      soleMinY
    );
    rig.curCustomY = flushMenuY;
    rig.customModelContainer.position.set(0, flushMenuY, rig.curCustomZ);
    rig.customModelContainer.rotation.set(
      rig.curCustomRotX,
      rig.curCustomRotY,
      rig.curCustomRotZ
    );
    rig.customModelContainer.scale.set(csxz, csy, csxz);
  }

  public updatePodiumPose(
    rig: AnimalRig,
    dt: number,
    time: number,
    rank: number,
    emote?: PodiumEmote | null
  ): void {
    if (!rig.hasCustomModel) {
      rig.root.visible = false;
      return;
    }
    rig.root.visible = true;
    rig.dizzyRing.visible = false;
    rig.powerAura.visible = false;
    rig.ultAuraGroup.visible = false;
    rig.reviveHaloGroup.visible = false;
    rig.streakFlameGroup.visible = false;
    rig.frozenCube.visible = false;
    rig.shockRing.visible = false;
    rig.universalXraySkull.visible = false;
    rig.universalXrayTorso.visible = false;
    rig.guardBubbleMesh.visible = false;
    rig.chargeGlow.visible = false;
    rig.exhaustSweatGroup.visible = false;
    rig.contactShadow.visible = false;
    rig.localRing.visible = false;
    rig.teamRing.visible = false;
    rig.activeTeam = null;
    rig.nameSprite.visible = false;
    rig.speechSprite.visible = false;
    rig.bodyPivot.visible = true;
    rig.curSizeScale = 1;
    rig.root.scale.setScalar(1);
    if (
      rig.appliedChillQuant !== 0 ||
      rig.hitFlashTimer > 0 ||
      rig.hitFlashApplied ||
      rig.customXrayDimmed
    ) {
      rig.curChillProgress = 0;
      rig.appliedChillQuant = 0;
      rig.hitFlashTimer = 0;
      rig.hitFlashApplied = false;
      if (rig.customXrayDimmed) {
        this.setCustomXrayState(rig, false, false);
      }
      this.applySkinAndChill(rig);
    }
    rig.crownMesh.visible = rig.loadout.head !== 'crown' && rank === 0;
    this.syncEquippedWeapon(rig, null);
    rig.bodyPivot.scale.set(1, 1, 1);
    const podiumHeadScale = rig.customGlbFit ? rig.customGlbFit.headScale : 1;
    rig.headPivot.scale.setScalar(podiumHeadScale);

    if (rig.customMixer) {
      rig.customMixer.update(dt);
    }

    const phase = time + rank * 0.75;
    const isChamp = rank === 0;
    const isSilver = rank === 1;
    const isJumpEmote = emote === 'jump';
    const hopRate = isJumpEmote ? 13.8 : isChamp ? 11.2 : 6.4;
    const hop = evaluateJoyfulHop(phase * hopRate);
    const airGain = isJumpEmote ? 0.34 : isChamp ? 0.24 : 0;
    const cushionGain = isJumpEmote ? 0.065 : isChamp ? 0.045 : 0.018;

    let podiumBodyY = -0.06 - hop.cushion * cushionGain + hop.air * airGain;
    let podiumBodyRotX = 0;
    let podiumBodyRotY = isChamp ? hop.yawGroove * 0.26 : Math.sin(phase * 2.4) * 0.1;
    let podiumBodyRotZ = isChamp ? hop.altSway * 0.08 : Math.sin(phase * 3.1) * 0.035;
    if (emote === 'laugh') {
      podiumBodyY = -0.08 + Math.abs(Math.sin(time * 16)) * 0.03;
      podiumBodyRotX = -0.1 + Math.sin(time * 16) * 0.08;
    } else if (emote === 'flex') {
      podiumBodyY = -0.07;
      podiumBodyRotX = -0.08;
      podiumBodyRotY = Math.sin(time * 3.2) * 0.18;
    } else if (emote === 'taunt') {
      podiumBodyRotY = Math.sin(time * 7.5) * 0.22;
      podiumBodyRotZ = Math.cos(time * 7.5) * 0.09;
    }

    const podiumScarfX = (isChamp || isJumpEmote ? 0.34 : 0.18) + hop.air * (isJumpEmote ? 0.42 : isChamp ? 0.32 : 0.06);
    const podiumCapeX = (isChamp || isJumpEmote ? 0.36 : 0.18) + hop.air * (isJumpEmote ? 0.46 : isChamp ? 0.36 : 0.08);

    this.applyDampedJoints(
      rig,
      dt,
      26,
      podiumBodyY,
      1,
      1,
      podiumBodyRotX,
      podiumBodyRotY,
      podiumBodyRotZ,
      podiumScarfX,
      hop.altSway * -0.14,
      podiumCapeX,
      hop.altSway * -0.16
    );

    const podiumWingTarget =
      Math.sin(phase * (isChamp || isJumpEmote ? 13.5 : 8.2)) * (isJumpEmote ? 0.46 : isChamp ? 0.36 : 0.18);
    this.applyWingFlutter(rig, podiumWingTarget, dt);
    this.applyFestiveHeadMotion(
      rig,
      phase,
      isChamp || Boolean(emote) ? 0.95 : 0.52,
      hop.cushion * 0.24 - hop.air * (airGain > 0 ? 0.32 : 0.08)
    );

    if (rig.customExtras?.hasSkeleton) {
      this.updateCustomPodiumSkeleton(rig, dt, time, phase, rank, emote ?? null);
    } else {
      rig.headPivot.rotation.set(0, 0, 0);
      this.setCustomEyeExpression(rig, 'squint');
    }

    const targetSq =
      emote === 'laugh'
        ? Math.sin(time * 16) * 0.09
        : emote === 'flex'
        ? 0.06
        : hop.air * (isJumpEmote ? 0.2 : isChamp ? 0.15 : 0.02) -
          hop.cushion * (isJumpEmote ? 0.16 : isChamp ? 0.12 : isSilver ? 0.04 : 0.03);
    const targetRotX = -hop.air * (isJumpEmote ? 0.12 : isChamp ? 0.085 : 0) + hop.cushion * 0.035;
    const targetRotY = isChamp || isJumpEmote ? hop.yawGroove * 0.2 : Math.sin(phase * 2.4) * 0.09;
    const targetRotZ = isChamp || isJumpEmote ? hop.altSway * (0.04 + hop.air * 0.065) : Math.sin(phase * 3.1) * 0.03;

    stepSpring1D(rig.curCustomRotX, rig.customRotVelX, targetRotX, 28, 0.72, dt);
    rig.curCustomRotX = SCRATCH_SPRING_VAL;
    rig.customRotVelX = SCRATCH_SPRING_VEL;

    stepSpring1D(rig.curCustomRotY, rig.customRotVelY, targetRotY, 28, 0.72, dt);
    rig.curCustomRotY = SCRATCH_SPRING_VAL;
    rig.customRotVelY = SCRATCH_SPRING_VEL;

    stepSpring1D(rig.curCustomRotZ, rig.customRotVelZ, targetRotZ, 28, 0.72, dt);
    rig.curCustomRotZ = SCRATCH_SPRING_VAL;
    rig.customRotVelZ = SCRATCH_SPRING_VEL;

    stepSpring1D(rig.curCustomSquash, rig.customSquashVel, targetSq, 30, 0.68, dt);
    rig.curCustomSquash = THREE.MathUtils.clamp(SCRATCH_SPRING_VAL, -0.3, 0.3);
    rig.customSquashVel = SCRATCH_SPRING_VEL;

    const csy = 1 + rig.curCustomSquash;
    const csxz = 1 / Math.sqrt(Math.max(0.72, csy));
    const podiumLift = hop.air * (isJumpEmote ? 0.34 : isChamp ? 0.25 : 0);
    const totalRotX = rig.bodyPivot.rotation.x + rig.curCustomRotX;
    const totalRotZ = rig.bodyPivot.rotation.z + rig.curCustomRotZ;
    const soleGain = SPECIES_SKEL_PROFILE[rig.animal]?.soleDropGain ?? 0.06;
    const soleMinY = rig.customExtras?.hasSkeleton
      ? GLB_TEMPLATE_MIN_Y - computeCustomSkeletalSoleDrop(rig.customSkelState, soleGain)
      : GLB_TEMPLATE_MIN_Y;
    const flushPodiumY = computeFlushGlbContainerY(
      rig.bodyPivot.position.y,
      rig.bodyPivot.scale.y,
      csy,
      ARENA_DECK_ROOT_FLOOR_Y,
      podiumLift,
      totalRotX,
      totalRotZ,
      soleMinY
    );
    rig.curCustomY = flushPodiumY;
    rig.customModelContainer.position.set(0, flushPodiumY, 0);
    rig.customModelContainer.rotation.set(rig.curCustomRotX, rig.curCustomRotY, rig.curCustomRotZ);
    rig.customModelContainer.scale.set(csxz, csy, csxz);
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
    const isFlyingSongPhiCuoc = snapshot.action === 'dropkick' && rig.dropkickVariant === 2;
    let targetY = 0.034;
    let groundedLift = 0;
    let pinFeetToFloor =
      snapshot.grounded &&
      !isCarried &&
      !isKo &&
      !isDowned &&
      !isSwimming &&
      snapshot.action !== 'dodge' &&
      !isFlyingSongPhiCuoc;

    let targetZ = 0;
    let targetRotX = 0;
    let targetRotY = 0;
    let targetRotZ = 0;
    let targetSquash = rig.squash * 0.78;

    const waddle = Math.sin(rig.walkPhase);
    const idPhase = (rig.blinkOffset ?? 0) * 1.7;
    const prof = SPECIES_SKEL_PROFILE[rig.animal] ?? SPECIES_SKEL_PROFILE.corgi;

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
      const kv = rig.dropkickVariant;
      const p = 1 - THREE.MathUtils.clamp(snapshot.actionTimer / Math.max(0.24, rig.dropkickDuration), 0, 1);
      if (kv === 0) {
        // Front Snap Kick (100% grounded support foot, crisp forward thrust)
        const arc =
          p < 0.2
            ? easeOutCubic(p / 0.2) * 0.5
            : p < 0.36
            ? THREE.MathUtils.lerp(0.5, 1.0, easeOutCubic((p - 0.2) / 0.16))
            : p < 0.58
            ? 1.0
            : 1 - easeInOutCubic((p - 0.58) / 0.42);
        groundedLift = 0;
        targetZ = 0.1 * arc;
        targetSquash = 0.05 * arc;
      } else if (kv === 1) {
        // Spinning Roundhouse Kick (100% grounded pivot foot — zero floating top!)
        const env = strikeCurve4Stage(p, 0.16, 0.34, 0.62, 0.2, 0.05);
        const pos = Math.max(0, env);
        groundedLift = 0;
        targetZ = 0.07 * pos;
        targetSquash = 0.08 * pos - Math.max(0, -env) * 0.08;
      } else {
        // 5-Beat Dynamic SONG PHI CƯỚC! (Squat -> Airborne Tuck -> Twin-Piston Whip -> Parabolic Descent -> Kip-Up!)
        pinFeetToFloor = false;
        if (p < 0.14) {
          const u = easeInQuad(p / 0.14);
          targetY = THREE.MathUtils.lerp(0.034, -0.04, u);
          targetZ = -0.05 * u;
          targetSquash = -0.18 * u;
        } else if (p < 0.3) {
          const u = easeOutCubic((p - 0.14) / 0.16);
          targetY = THREE.MathUtils.lerp(-0.03, 0.13, u);
          targetZ = THREE.MathUtils.lerp(-0.05, 0.12, u);
          targetSquash = THREE.MathUtils.lerp(-0.14, 0.08, u);
        } else if (p < 0.52) {
          const u = (p - 0.3) / 0.22;
          const thrust = Math.sin(u * Math.PI);
          targetY = 0.13 + thrust * 0.05;
          targetZ = 0.12 + easeOutCubic(Math.min(1, u / 0.45)) * 0.1;
          targetSquash = 0.16;
        } else if (p < 0.78) {
          const u = easeInQuad((p - 0.52) / 0.26);
          targetY = THREE.MathUtils.lerp(0.15, 0.01, u);
          targetZ = THREE.MathUtils.lerp(0.2, 0.02, u);
          targetSquash = THREE.MathUtils.lerp(0.12, -0.18, u);
        } else {
          const u = easeOutCubic((p - 0.78) / 0.22);
          targetY = THREE.MathUtils.lerp(0.01, 0.034, u);
          targetZ = THREE.MathUtils.lerp(0.02, 0, u);
          targetSquash = THREE.MathUtils.lerp(-0.18, 0, u);
        }
      }
    } else if (snapshot.action === 'headbutt') {
      const p = 1 - THREE.MathUtils.clamp(snapshot.actionTimer / 0.34, 0, 1);
      const ram = strikeCurve4Stage(p, 0.2, 0.4, 0.66, 0.38, 0.07);
      const pos = Math.max(0, ram);
      groundedLift = pos * 0.06;
      targetZ = ram * 0.22;
      targetSquash = pos * 0.14 - Math.max(0, -ram) * 0.12;
    } else if (snapshot.action === 'dodge') {
      pinFeetToFloor = false;
      const rawDodge = snapshot.dodgeTimer ?? snapshot.actionTimer;
      const p = 1 - THREE.MathUtils.clamp(rawDodge / Math.max(0.2, rig.dodgeDuration), 0, 1);
      targetY = 0.034 + Math.sin(p * Math.PI) * 0.11;
      targetSquash = -0.15;
    } else if (snapshot.action === 'charge') {
      const chargeVal = THREE.MathUtils.clamp(snapshot.chargeRatio ?? 0.38, 0, 1);
      const tremor = Math.sin(time * (34 + chargeVal * 26)) * 0.022 * chargeVal;
      targetZ = -0.09 * chargeVal;
      targetRotZ = tremor * 0.75;
      targetSquash += -0.12 * chargeVal;
    } else if (snapshot.action === 'punch') {
      // Grounded step lunge & crisp impact squash ONLY (skeleton owns hip/thorax twist — zero triple-rotation!)
      const p = 1 - THREE.MathUtils.clamp(snapshot.actionTimer / Math.max(0.18, rig.punchDuration), 0, 1);
      if (rig.punchVariant === 'uppercut' && !snapshot.weaponType) {
        if (p < 0.2) {
          const u = easeInQuad(p / 0.2);
          targetZ = -0.05 * u;
          targetSquash += -0.15 * u;
        } else if (p < 0.64) {
          const u = (p - 0.2) / 0.44;
          const airArc = Math.sin(u * Math.PI);
          groundedLift = 0.1 * airArc;
          targetZ = 0.17 * airArc;
          targetSquash += 0.16 * airArc;
        } else {
          const u = easeInOutCubic((p - 0.64) / 0.36);
          targetSquash += -0.08 * Math.sin(u * Math.PI);
        }
      } else {
        const isHeavy = rig.punchVariant === 'haymaker' || rig.punchVariant === 'hook';
        const strikeEnv = isHeavy
          ? strikeCurve4Stage(p, 0.14, 0.32, 0.58, 0.28, 0.05)
          : strikeCurve4Stage(p, 0.08, 0.26, 0.56, 0.12, 0.04);
        const pos = Math.max(0, strikeEnv);
        const coil = Math.max(0, -strikeEnv);
        targetZ = pos * (isHeavy ? 0.2 : 0.14) - coil * 0.06;
        targetSquash += pos * 0.1 - coil * 0.08;
      }
    } else if (isUltActive) {
      // Energetic Ultimate surge per species
      if (snapshot.animal === 'husky' || snapshot.animal === 'dino') {
        const vib = Math.sin(time * 40) * 0.042;
        groundedLift = Math.abs(Math.sin(time * 11)) * 0.045;
        targetRotX = -0.26 + vib;
        targetSquash = 0.12;
      } else {
        const rush = Math.sin(time * 22);
        groundedLift = Math.max(0, rush) * 0.11;
        targetZ = 0.14;
        targetRotX = 0.25;
        targetRotZ = rush * 0.16;
        targetSquash = Math.max(0, rush) * 0.14 - Math.max(0, -rush) * 0.08;
      }
    } else if (
      snapshot.action === 'celebrate' ||
      (snapshot.emote && snapshot.emoteTimer > 0)
    ) {
      // Joyful C1-continuous Party-Animals hop (grounded knee/squash cushion -> parabolic hang!)
      const isGroundedEmote = snapshot.emote === 'wave' || snapshot.emote === 'angry';
      if (isGroundedEmote) {
        const groove = Math.sin(time * (snapshot.emote === 'angry' ? 18 : 6.4));
        groundedLift = snapshot.emote === 'angry' ? Math.max(0, groove) * 0.05 : 0;
        targetRotY = groove * 0.14;
        targetRotZ = Math.cos(time * 6.4) * 0.06;
        targetSquash += groove * 0.05;
      } else {
        const hop = evaluateJoyfulHop(time * 11.2);
        groundedLift = hop.air * 0.19;
        targetRotX = -hop.air * 0.075 + hop.cushion * 0.045;
        targetRotY = hop.yawGroove * 0.25;
        targetRotZ = hop.altSway * (0.05 + hop.air * 0.085);
        targetSquash += hop.air * 0.16 - hop.cushion * 0.12;
      }
    } else if (!snapshot.grounded) {
      // Expressive mid-air jump stretch / apex hang / descent brace
      pinFeetToFloor = false;
      const airStretch = THREE.MathUtils.clamp(snapshot.vy * 0.025, -0.15, 0.22);
      targetY = 0.055;
      targetRotX = THREE.MathUtils.clamp(-snapshot.vy * 0.024, -0.22, 0.26);
      targetRotZ =
        Math.sin(time * 10 + idPhase) * 0.06 +
        THREE.MathUtils.clamp(-rig.curYawRate * 0.028, -0.18, 0.18);
      targetSquash += airStretch;
    } else if (isMoving || snapshot.action === 'run') {
      // Grounded, weighty 4-phase brawler sprint: single-applied gaitLift + turn banking + accel lean!
      const sprintBlend = THREE.MathUtils.smoothstep(horizSpeed, 5.0, 6.8);
      const runT = THREE.MathUtils.clamp((horizSpeed - 0.5) / 7.2, 0.32, 1.12);
      const gait = evaluateFourPhaseGait(
        rig.walkPhase,
        runT,
        sprintBlend,
        prof,
        rig.animal === 'husky'
      );
      const speedRatio = THREE.MathUtils.clamp(horizSpeed / 8.0, 0.15, 1.15);
      const turnBankZ = THREE.MathUtils.clamp(-rig.curYawRate * speedRatio * 0.026, -0.18, 0.18);
      const accelLeanX = THREE.MathUtils.clamp(rig.curFwdAccel * 0.008, -0.1, 0.1);

      groundedLift = gait.gaitLift;
      targetZ = THREE.MathUtils.lerp(0.02, 0.04, sprintBlend) + Math.max(0, accelLeanX) * 0.2;
      targetRotX = THREE.MathUtils.lerp(0.025, 0.05, sprintBlend) + accelLeanX;
      targetRotZ = gait.bodySwayZ * 0.45 + turnBankZ * 0.5;
      targetSquash += gait.gaitSquash;
    } else {
      // Living, breathing Pixar plush organic idle (zero metronome bobbing, paws 100% planted!)
      const idle = evaluateOrganicIdle(time, idPhase, rig.animal, prof);
      const brakeLeanX = THREE.MathUtils.clamp(rig.curFwdAccel * 0.012, -0.15, 0.1);
      groundedLift = 0;
      targetZ = brakeLeanX * 0.2;
      targetRotX = -idle.breath * 0.018 + brakeLeanX;
      targetRotY = idle.spineYaw * 0.72;
      targetRotZ = -idle.weightShift * 0.032 * prof.idleSwagger;
      targetSquash += idle.bodySquash - Math.max(0, -brakeLeanX) * 0.45;
    }

    // Layer responsive active-ragdoll spring jolt onto .glb torso when struck or changing momentum
    if (!isFrozen && !isKo) {
      targetRotX += rig.ragTorsoAngleX * 0.42;
      targetRotZ += rig.ragTorsoAngleZ * 0.42;
    }

    const isSnappyAction =
      snapshot.action === 'punch' ||
      snapshot.action === 'dropkick' ||
      snapshot.action === 'headbutt' ||
      snapshot.action === 'dodge' ||
      snapshot.action === 'parry';
    const contOmega = (isSnappyAction ? 82 : 34) * prof.springOmegaScale;
    const contZeta = isSnappyAction ? 0.96 : 0.86;

    stepSpring1D(rig.curCustomZ, rig.customVelZ, targetZ, contOmega, contZeta, dt);
    rig.curCustomZ = SCRATCH_SPRING_VAL;
    rig.customVelZ = SCRATCH_SPRING_VEL;

    stepSpring1D(rig.curCustomRotX, rig.customRotVelX, targetRotX, contOmega, contZeta, dt);
    rig.curCustomRotX = SCRATCH_SPRING_VAL;
    rig.customRotVelX = SCRATCH_SPRING_VEL;

    stepSpring1D(rig.curCustomRotY, rig.customRotVelY, targetRotY, contOmega, contZeta, dt);
    rig.curCustomRotY = SCRATCH_SPRING_VAL;
    rig.customRotVelY = SCRATCH_SPRING_VEL;

    stepSpring1D(rig.curCustomRotZ, rig.customRotVelZ, targetRotZ, contOmega, contZeta, dt);
    rig.curCustomRotZ = SCRATCH_SPRING_VAL;
    rig.customRotVelZ = SCRATCH_SPRING_VEL;

    const sqOmega =
      rig.hitFlashTimer > 0 || Math.abs(rig.squash) > 0.18 ? 44 : isSnappyAction ? 38 : 26;
    stepSpring1D(
      rig.curCustomSquash,
      rig.customSquashVel,
      THREE.MathUtils.clamp(targetSquash, -0.32, 0.34),
      sqOmega,
      0.66,
      dt
    );
    rig.curCustomSquash = THREE.MathUtils.clamp(SCRATCH_SPRING_VAL, -0.34, 0.34);
    rig.customSquashVel = SCRATCH_SPRING_VEL;

    const csy = 1 + rig.curCustomSquash;
    const csxz = 1 / Math.sqrt(Math.max(0.66, csy));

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
    } else {
      // Static fallback (e.g. user-uploaded unrigged GLB) still receives X-ray strobe & eye expressions
      const isShockedStatic = (snapshot.shockedTimer ?? 0) > 0;
      if (isShockedStatic) {
        this.setCustomXrayState(rig, true, Math.sin(time * 54) > 0.05);
      } else if (rig.customXrayDimmed) {
        this.setCustomXrayState(rig, false, false);
      }
      const dazedStatic = isKo || isDowned || Boolean(snapshot.exhausted);
      const squintStatic = !dazedStatic && !isFrozen && (snapshot.action === 'celebrate' || snapshot.action === 'punch');
      this.setCustomEyeExpression(
        rig,
        dazedStatic
          ? 'dazed'
          : squintStatic
          ? 'squint'
          : !isFrozen && isOrganicBlinkActive(time, rig.blinkOffset)
          ? 'blink'
          : 'neutral'
      );
    }

    if (pinFeetToFloor) {
      const totalRotX = rig.bodyPivot.rotation.x + rig.curCustomRotX;
      const totalRotZ = rig.bodyPivot.rotation.z + rig.curCustomRotZ;
      const soleGain = SPECIES_SKEL_PROFILE[rig.animal]?.soleDropGain ?? 0.06;
      const soleMinY = rig.customExtras?.hasSkeleton
        ? GLB_TEMPLATE_MIN_Y - computeCustomSkeletalSoleDrop(rig.customSkelState, soleGain)
        : GLB_TEMPLATE_MIN_Y;
      const flushY = computeFlushGlbContainerY(
        rig.bodyPivot.position.y,
        rig.bodyPivot.scale.y,
        csy,
        ARENA_DECK_ROOT_FLOOR_Y,
        groundedLift,
        totalRotX,
        totalRotZ,
        soleMinY
      );
      rig.curCustomY = flushY;
      rig.customVelY = 0;
    } else {
      stepSpring1D(rig.curCustomY, rig.customVelY, targetY, contOmega, 0.78, dt);
      rig.curCustomY = SCRATCH_SPRING_VAL;
      rig.customVelY = SCRATCH_SPRING_VEL;
    }

    rig.customModelContainer.position.set(0, rig.curCustomY, rig.curCustomZ);
    rig.customModelContainer.rotation.set(
      rig.curCustomRotX,
      rig.curCustomRotY,
      rig.curCustomRotZ
    );
    rig.customModelContainer.scale.set(csxz, csy, csxz);
  }

  private updateCustomMenuSkeleton(
    rig: AnimalRig,
    dt: number,
    time: number,
    celebrate: boolean,
    previewMove?: MenuPreviewMove,
    previewElapsed = 0
  ): void {
    const extras = rig.customExtras;
    if (!extras?.hasSkeleton) return;
    this.setCustomXrayState(rig, false, false);

    const activeMove: MenuPreviewMove = previewMove ?? (celebrate ? 'celebrate' : 'idle');
    const prof = SPECIES_SKEL_PROFILE[rig.animal] ?? SPECIES_SKEL_PROFILE.corgi;
    const target = resetCustomSkeletalState(SCRATCH_TARGET_SKEL, rig.animal);
    const idPhase = (rig.blinkOffset ?? 0) * 1.7;
    const t = Math.max(0, previewElapsed);
    let poseKey: string = MENU_POSE_KEYS[activeMove];
    let transitionDur = 0.085;

    if (activeMove === 'punch_combo') {
      // 3-Hit Pro-Fighter Boxing Kinetic Chain Showcase (1.35s, synced to SceneManager VFX @ 0.14s, 0.48s, 0.86s!)
      // Starts from, chains seamlessly through, and finishes locked in Orthodox Pro-Fighter Guard!
      blendProFighterGuardPose(target, time, idPhase, prof, false, 1.0);
      target.lFistCurl = 1.0;
      target.rFistCurl = 1.0;

      if (t < 0.36) {
        // Hit 1: Razor Cobra Left Snap Jab (VFX @ 0.14s -> locked Kime plateau across 0.12..0.23s!)
        poseKey = 'menu_punch_0';
        transitionDur = 0.048;
        const p = t / 0.36;
        const hipSnap = strikeCurve4Stage(p, 0.07, 0.28, 0.62, 0.1, 0.04);
        const torsoSnap = strikeCurve4Stage(p, 0.09, 0.31, 0.64, 0.12, 0.05);
        const armSnap = strikeCurve4Stage(p, 0.1, 0.34, 0.66, 0.14, 0.05);
        const pos = Math.max(0, armSnap);
        const coil = Math.max(0, -armSnap);

        target.pelvisYaw = THREE.MathUtils.lerp(-0.28, -0.14, Math.max(0, hipSnap)) - 0.06 * Math.max(0, -hipSnap);
        target.pelvisPitch = 0.09 + 0.05 * pos;
        target.spineYaw = THREE.MathUtils.lerp(-0.2, -0.16, Math.max(0, torsoSnap)) - 0.08 * Math.max(0, -torsoSnap);
        target.spinePitch = 0.16 + 0.08 * Math.max(0, torsoSnap);
        target.lShoulderProtract = THREE.MathUtils.lerp(0.16, 0.22, pos) - 0.08 * coil;
        target.lShoulderShrug = THREE.MathUtils.lerp(0.12, 0.16, pos);
        target.lArmDrop = THREE.MathUtils.lerp(-prof.ribArmDrop * 0.92, -prof.ribArmDrop * 0.72, pos);
        target.lArmSwing = THREE.MathUtils.lerp(-0.9, -1.56, pos) + 0.18 * coil;
        target.lArmSpread = THREE.MathUtils.lerp(-0.22, 0.02, pos);
        target.lElbow = THREE.MathUtils.lerp(-1.26, -0.05, pos);
        target.lWristFlex = THREE.MathUtils.lerp(-0.1, -0.2, pos);
        // Right fist stays glued to right cheek in razor-tight boxing guard!
        target.rArmDrop = prof.ribArmDrop * 0.96;
        target.rArmSwing = -0.82;
        target.rArmSpread = 0.36;
        target.rElbow = 1.4;
        target.headYaw = THREE.MathUtils.lerp(0.44, 0.38, Math.max(0, torsoSnap));
        target.headPitch = -0.07 - 0.05 * pos;
        // Lead left foot lunge & rear right heel pivot
        target.lLegSwing = (-0.34 - 0.16 * pos) * prof.legSwingScale;
        target.lKnee = 0.28 + 0.08 * pos;
        target.rLegSwing = (0.36 + 0.1 * pos) * prof.legSwingScale;
        target.rKnee = 0.32 - 0.12 * pos;
        target.rAnkle = 0.14 + 0.14 * pos;
        target.tailWagY = 0.56 * hipSnap * prof.tailWagScale * prof.tailWhipBoost;
        target.jawOpen = 0.28 * pos;
        target.earFlop = 0.2 * pos * Math.max(0.7, prof.earBounceScale);
      } else if (t < 0.76) {
        // Hit 2: Heavy Rotational Right Power Cross (VFX @ 0.48s -> locked Kime plateau across 0.49..0.63s!)
        poseKey = 'menu_punch_1';
        transitionDur = 0.044;
        const p = (t - 0.36) / 0.4;
        const hipCross = strikeCurve4Stage(p, 0.11, 0.33, 0.62, 0.22, 0.05);
        const torsoCross = strikeCurve4Stage(p, 0.12, 0.36, 0.64, 0.24, 0.06);
        const armCross = strikeCurve4Stage(p, 0.13, 0.39, 0.66, 0.22, 0.06);
        const pos = Math.max(0, armCross);
        const coil = Math.max(0, -armCross);
        const posTorso = Math.max(0, torsoCross);
        const coilTorso = Math.max(0, -torsoCross);

        target.pelvisYaw = THREE.MathUtils.lerp(-0.28, 0.14, Math.max(0, hipCross)) - 0.1 * Math.max(0, -hipCross);
        target.pelvisPitch = 0.09 + 0.06 * pos;
        target.spineYaw = THREE.MathUtils.lerp(-0.2, 0.18, posTorso) - 0.14 * coilTorso;
        target.spinePitch = 0.16 + 0.1 * pos - 0.05 * coil;
        target.rShoulderProtract = THREE.MathUtils.lerp(-0.06, 0.24, pos) - 0.14 * coil;
        target.rShoulderShrug = THREE.MathUtils.lerp(0.14, 0.18, pos);
        target.rArmDrop = THREE.MathUtils.lerp(prof.ribArmDrop * 0.95, prof.ribArmDrop * 0.72, pos);
        target.rArmSwing = THREE.MathUtils.lerp(-0.78, -1.58, pos) + 0.24 * coil;
        target.rArmSpread = THREE.MathUtils.lerp(0.34, -0.02, pos) - 0.16 * coil;
        target.rElbow = THREE.MathUtils.lerp(1.38, 0.05, pos);
        target.rWristFlex = THREE.MathUtils.lerp(0.1, 0.22, pos);
        // Lead left fist retracts crisply to guard the left jawline!
        target.lArmDrop = -prof.ribArmDrop * 0.95;
        target.lArmSwing = THREE.MathUtils.lerp(-0.9, -0.84, pos);
        target.lArmSpread = THREE.MathUtils.lerp(-0.22, -0.36, pos);
        target.lElbow = THREE.MathUtils.lerp(-1.26, -1.38, pos);
        target.headYaw = THREE.MathUtils.lerp(0.44, -0.44, posTorso) + 0.16 * coilTorso;
        target.headPitch = -0.07 - 0.06 * pos;
        // Weight transfer from coiled back leg onto braced front leg + rear right ball-of-foot pivot!
        target.lLegSwing = (-0.34 - 0.18 * pos - 0.06 * coil) * prof.legSwingScale;
        target.lKnee = 0.28 + 0.1 * pos + 0.1 * coil;
        target.rLegSwing = (0.36 + 0.14 * pos + 0.1 * coil) * prof.legSwingScale;
        target.rKnee = 0.32 - 0.14 * pos + 0.16 * coil;
        target.rLegYaw = THREE.MathUtils.lerp(0.18, -0.22, pos);
        target.rAnkle = 0.14 + 0.16 * pos;
        target.tailWagY = -0.78 * hipCross * prof.tailWagScale * prof.tailWhipBoost;
        target.jawOpen = 0.34 * pos + 0.08 * coil;
        target.earFlop = (0.24 * pos - 0.12 * coil) * Math.max(0.7, prof.earBounceScale);
      } else {
        // Hit 3: Deep Squat Coil -> Explosive Skyward Rising Uppercut (VFX @ 0.86s) -> Locked Orthodox Pro-Fighter Guard!
        poseKey = 'menu_punch_2';
        transitionDur = 0.038;
        const p = THREE.MathUtils.clamp((t - 0.76) / 0.59, 0, 1);
        const gSnap = resetCustomSkeletalState(SCRATCH_GUARD_SKEL, rig.animal);
        blendProFighterGuardPose(gSnap, time, idPhase, prof, false, 1.0);

        if (p < 0.15) {
          const u = easeInQuad(p / 0.15);
          target.pelvisYaw = THREE.MathUtils.lerp(gSnap.pelvisYaw, -0.38, u);
          target.pelvisPitch = THREE.MathUtils.lerp(gSnap.pelvisPitch, 0.16, u);
          target.spineYaw = THREE.MathUtils.lerp(gSnap.spineYaw, -0.44, u);
          target.spinePitch = THREE.MathUtils.lerp(gSnap.spinePitch, 0.32, u);
          target.headYaw = THREE.MathUtils.lerp(gSnap.headYaw, 0.68, u);
          target.headPitch = THREE.MathUtils.lerp(gSnap.headPitch, 0.06, u);
          target.rArmDrop = THREE.MathUtils.lerp(gSnap.rArmDrop, prof.ribArmDrop * 0.96, u);
          target.rArmSwing = THREE.MathUtils.lerp(gSnap.rArmSwing, -0.28, u);
          target.rArmSpread = THREE.MathUtils.lerp(gSnap.rArmSpread, 0.16, u);
          target.rElbow = THREE.MathUtils.lerp(gSnap.rElbow, 1.26, u);
          target.lArmDrop = -prof.ribArmDrop * 0.94;
          target.lArmSwing = THREE.MathUtils.lerp(gSnap.lArmSwing, -0.92, u);
          target.lArmSpread = THREE.MathUtils.lerp(gSnap.lArmSpread, -0.34, u);
          target.lElbow = THREE.MathUtils.lerp(gSnap.lElbow, -1.36, u);
          target.lLegSwing = THREE.MathUtils.lerp(gSnap.lLegSwing, -0.44 * prof.legSwingScale, u);
          target.rLegSwing = THREE.MathUtils.lerp(gSnap.rLegSwing, 0.3 * prof.legSwingScale, u);
          target.lKnee = THREE.MathUtils.lerp(gSnap.lKnee, 0.74, u);
          target.rKnee = THREE.MathUtils.lerp(gSnap.rKnee, 0.72, u);
          target.earFlop = 0.18 * u * Math.max(0.7, prof.earBounceScale);
        } else if (p < 0.56) {
          const u = (p - 0.15) / 0.41;
          const launch = whipOutS(Math.min(1, u / 0.52));
          target.rShoulderShrug = THREE.MathUtils.lerp(0.14, 0.28, launch);
          target.rShoulderProtract = THREE.MathUtils.lerp(-0.06, 0.3, launch);
          target.rArmDrop = THREE.MathUtils.lerp(prof.ribArmDrop * 0.96, prof.ribArmDrop * 0.7, launch);
          target.rArmSwing = THREE.MathUtils.lerp(-0.28, -2.14, launch);
          target.rArmSpread = THREE.MathUtils.lerp(0.16, 0.28, launch);
          target.rElbow = THREE.MathUtils.lerp(1.26, 0.62, launch);
          target.rWristFlex = THREE.MathUtils.lerp(0.1, 0.24, launch);
          // Left fist stays locked in high temple boxing guard (ZERO backward flail!)
          target.lArmDrop = -prof.ribArmDrop * 0.95;
          target.lArmSwing = THREE.MathUtils.lerp(-0.92, -0.96, launch);
          target.lArmSpread = -0.36;
          target.lElbow = -1.38;
          target.pelvisYaw = THREE.MathUtils.lerp(-0.38, 0.28, launch);
          target.pelvisPitch = THREE.MathUtils.lerp(0.16, -0.06, launch);
          target.spinePitch = THREE.MathUtils.lerp(0.32, -0.24, launch);
          target.spineYaw = THREE.MathUtils.lerp(-0.44, 0.44, launch);
          target.headYaw = THREE.MathUtils.lerp(0.68, -0.62, launch);
          target.headPitch = THREE.MathUtils.lerp(0.06, -0.26, launch);
          target.lLegSwing = -0.45 * prof.legSwingScale;
          target.rLegSwing = THREE.MathUtils.lerp(0.3, 0.4, launch) * prof.legSwingScale;
          target.lKnee = THREE.MathUtils.lerp(0.74, 0.08, launch);
          target.rKnee = THREE.MathUtils.lerp(0.72, 0.12, launch);
          target.lAnkle = 0.22 * launch;
          target.rAnkle = 0.26 * launch;
          target.jawOpen = 0.4 * launch;
          target.tonguePitch = 0.2 * launch;
          target.earFlop = THREE.MathUtils.lerp(0.18, -0.28, launch) * Math.max(0.7, prof.earBounceScale);
          target.tailWagY = -0.82 * launch * prof.tailWagScale * prof.tailWhipBoost;
        } else {
          // Cushioned squat absorb -> snaps cleanly into rock-solid Orthodox Pro-Fighter Guard!
          const u = easeInOutCubic((p - 0.56) / 0.44);
          const absorb = Math.sin(Math.min(1, ((p - 0.56) / 0.3)) * Math.PI);
          target.rShoulderShrug = THREE.MathUtils.lerp(0.28, gSnap.rShoulderShrug, u);
          target.rShoulderProtract = THREE.MathUtils.lerp(0.3, gSnap.rShoulderProtract, u);
          target.rArmDrop = THREE.MathUtils.lerp(prof.ribArmDrop * 0.7, gSnap.rArmDrop, u);
          target.rArmSwing = THREE.MathUtils.lerp(-2.14, gSnap.rArmSwing, u);
          target.rArmSpread = THREE.MathUtils.lerp(0.28, gSnap.rArmSpread, u);
          target.rElbow = THREE.MathUtils.lerp(0.62, gSnap.rElbow, u);
          target.rWristFlex = THREE.MathUtils.lerp(0.24, gSnap.rWristFlex, u);
          target.lArmDrop = THREE.MathUtils.lerp(-prof.ribArmDrop * 0.95, gSnap.lArmDrop, u);
          target.lArmSwing = THREE.MathUtils.lerp(-0.96, gSnap.lArmSwing, u);
          target.lArmSpread = THREE.MathUtils.lerp(-0.36, gSnap.lArmSpread, u);
          target.lElbow = THREE.MathUtils.lerp(-1.38, gSnap.lElbow, u);
          target.pelvisYaw = THREE.MathUtils.lerp(0.28, gSnap.pelvisYaw, u);
          target.pelvisPitch = THREE.MathUtils.lerp(-0.06, gSnap.pelvisPitch, u) + 0.05 * absorb;
          target.spineYaw = THREE.MathUtils.lerp(0.44, gSnap.spineYaw, u);
          target.spinePitch = THREE.MathUtils.lerp(-0.24, gSnap.spinePitch, u) + 0.1 * absorb;
          target.headYaw = THREE.MathUtils.lerp(-0.62, gSnap.headYaw, u);
          target.headPitch = THREE.MathUtils.lerp(-0.26, gSnap.headPitch, u);
          target.lLegSwing = THREE.MathUtils.lerp(-0.45 * prof.legSwingScale, gSnap.lLegSwing, u);
          target.rLegSwing = THREE.MathUtils.lerp(0.4 * prof.legSwingScale, gSnap.rLegSwing, u);
          target.lKnee = THREE.MathUtils.lerp(0.08, gSnap.lKnee, u) + 0.24 * absorb;
          target.rKnee = THREE.MathUtils.lerp(0.12, gSnap.rKnee, u) + 0.24 * absorb;
          target.lAnkle = THREE.MathUtils.lerp(0.22, 0, u);
          target.rAnkle = THREE.MathUtils.lerp(0.26, gSnap.rAnkle, u);
          target.lFistCurl = 1.0;
          target.rFistCurl = 1.0;
        }
      }
      this.setCustomEyeExpression(rig, 'squint');
    } else if (activeMove === 'dropkick') {
      // Dynamic 5-Beat SONG PHI CƯỚC! Showcase (1.15s: VFX @ 0.10s launch, 0.34s twin-piston whip, 0.84s squat land -> Guard!)
      poseKey = 'menu_dropkick';
      transitionDur = 0.045;
      const p = THREE.MathUtils.clamp(t / 1.15, 0, 1);
      const isReptileSpc = rig.animal === 'croc' || rig.animal === 'dino';
      const spcHeadPitch = isReptileSpc ? 0.42 : 0.56;
      const spcCollarX = rig.animal === 'croc' ? -0.14 : -0.28;
      const gSnap = resetCustomSkeletalState(SCRATCH_GUARD_SKEL, rig.animal);
      blendProFighterGuardPose(gSnap, time, idPhase, prof, false, 1.0);
      target.lFistCurl = 0.94;
      target.rFistCurl = 0.94;

      if (p < 0.11) {
        // Beat 1: Deep coiled spring squat (fists chambered tight at ribs)
        const u = easeInOutCubic(p / 0.11);
        target.lArmDrop = THREE.MathUtils.lerp(-prof.idleArmDrop, -prof.ribArmDrop * 0.92, u);
        target.rArmDrop = THREE.MathUtils.lerp(prof.idleArmDrop, prof.ribArmDrop * 0.92, u);
        target.lArmSwing = THREE.MathUtils.lerp(-0.14, -0.82, u);
        target.rArmSwing = THREE.MathUtils.lerp(-0.14, -0.82, u);
        target.lArmSpread = THREE.MathUtils.lerp(-0.06, -0.24, u);
        target.rArmSpread = THREE.MathUtils.lerp(0.06, 0.24, u);
        target.lElbow = THREE.MathUtils.lerp(-prof.idleElbow, -1.26, u);
        target.rElbow = THREE.MathUtils.lerp(prof.idleElbow, 1.26, u);
        target.lLegSwing = -0.4 * u * prof.legSwingScale;
        target.rLegSwing = -0.4 * u * prof.legSwingScale;
        target.lKnee = 0.82 * u;
        target.rKnee = 0.82 * u;
        target.spinePitch = 0.28 * u;
        target.headPitch = -0.14 * u;
      } else if (p < 0.26) {
        // Beat 2: Explosive jump + DISTINCT AIRBORNE DOUBLE-KNEE TUCK CHAMBER rotating supine!
        const u = easeInOutCubic((p - 0.11) / 0.15);
        target.lArmDrop = THREE.MathUtils.lerp(-prof.ribArmDrop * 0.92, -prof.ribArmDrop * 0.68, u);
        target.rArmDrop = THREE.MathUtils.lerp(prof.ribArmDrop * 0.92, prof.ribArmDrop * 0.68, u);
        target.lArmSwing = THREE.MathUtils.lerp(-0.82, -1.16, u);
        target.rArmSwing = THREE.MathUtils.lerp(-0.82, -1.16, u);
        target.lArmSpread = THREE.MathUtils.lerp(-0.24, 0.04, u);
        target.rArmSpread = THREE.MathUtils.lerp(0.24, -0.04, u);
        target.lElbow = THREE.MathUtils.lerp(-1.26, -0.96, u);
        target.rElbow = THREE.MathUtils.lerp(1.26, 0.96, u);
        target.pelvisPitch = -0.06 * u;
        target.lLegSwing = THREE.MathUtils.lerp(-0.4 * prof.legSwingScale, -1.14, u);
        target.rLegSwing = THREE.MathUtils.lerp(-0.4 * prof.legSwingScale, -1.14, u);
        target.lLegSpread = THREE.MathUtils.lerp(prof.stanceLegSpread, 0.09, u);
        target.rLegSpread = THREE.MathUtils.lerp(-prof.stanceLegSpread, -0.09, u);
        target.lKnee = THREE.MathUtils.lerp(0.82, Math.min(prof.maxKneeBend, 1.06), u);
        target.rKnee = THREE.MathUtils.lerp(0.82, Math.min(prof.maxKneeBend, 1.06), u);
        target.lAnkle = 0.12 * u;
        target.rAnkle = 0.12 * u;
        target.spinePitch = THREE.MathUtils.lerp(0.28, -0.18, u);
        target.headPitch = THREE.MathUtils.lerp(-0.14, spcHeadPitch * 0.72, u);
        target.jawOpen = 0.22 * u;
        target.earFlop = 0.24 * u * Math.max(0.75, prof.earBounceScale);
      } else if (p < 0.48) {
        // Beat 3: TWIN-PISTON DOUBLE-LEG WHIP EXTENSION + KIME THRUST (@ 0.34s VFX = p~0.30!)
        // Arms flare wide & upward (+Z_thorax = +Y_world!) ABOVE supine chest — ZERO downward arm dangle!
        const rawU = (p - 0.26) / 0.22;
        const uSnap = Math.min(1, rawU / 0.42);
        const inv = 1 - uSnap * uSnap;
        const whip = 1 - inv * inv * inv;
        const thrustPulse = Math.sin(rawU * Math.PI);
        target.lArmDrop = THREE.MathUtils.lerp(-prof.ribArmDrop * 0.68, -prof.ribArmDrop * 0.42, whip);
        target.rArmDrop = THREE.MathUtils.lerp(prof.ribArmDrop * 0.68, prof.ribArmDrop * 0.42, whip);
        target.lArmSwing = THREE.MathUtils.lerp(-1.16, -1.5, whip) - 0.06 * thrustPulse;
        target.rArmSwing = THREE.MathUtils.lerp(-1.16, -1.5, whip) - 0.06 * thrustPulse;
        target.lArmSpread = THREE.MathUtils.lerp(0.04, 0.18, whip);
        target.rArmSpread = THREE.MathUtils.lerp(-0.04, -0.18, whip);
        target.lElbow = THREE.MathUtils.lerp(-0.96, -0.38, whip);
        target.rElbow = THREE.MathUtils.lerp(0.96, 0.38, whip);
        target.pelvisPitch = THREE.MathUtils.lerp(-0.06, -0.11, whip);
        target.lLegSwing = THREE.MathUtils.lerp(-1.14, -0.68, whip) - 0.04 * thrustPulse;
        target.rLegSwing = THREE.MathUtils.lerp(-1.14, -0.68, whip) - 0.04 * thrustPulse;
        target.lLegSpread = THREE.MathUtils.lerp(0.09, 0.11, whip);
        target.rLegSpread = THREE.MathUtils.lerp(-0.09, -0.11, whip);
        target.lKnee = THREE.MathUtils.lerp(Math.min(prof.maxKneeBend, 1.06), -0.1, whip);
        target.rKnee = THREE.MathUtils.lerp(Math.min(prof.maxKneeBend, 1.06), -0.1, whip);
        target.lAnkle = THREE.MathUtils.lerp(0.12, -0.26, whip);
        target.rAnkle = THREE.MathUtils.lerp(0.12, -0.26, whip);
        target.spinePitch = THREE.MathUtils.lerp(-0.18, -0.32, whip);
        target.headPitch = THREE.MathUtils.lerp(spcHeadPitch * 0.72, spcHeadPitch, whip);
        target.jawOpen = THREE.MathUtils.lerp(0.22, 0.38, whip);
        target.earFlop = THREE.MathUtils.lerp(0.24, 0.38, whip) * Math.max(0.75, prof.earBounceScale);
        target.collarSwingX = spcCollarX * whip;
        target.tailWagX = -0.26 * whip;
      } else if (p < 0.73) {
        // Beat 4: Parabolic ballistic gravity descent + airborne knee re-tuck curl (ZERO static statue hover!)
        const u = easeInOutCubic((p - 0.48) / 0.25);
        target.lArmDrop = THREE.MathUtils.lerp(-prof.ribArmDrop * 0.42, -prof.ribArmDrop * 0.88, u);
        target.rArmDrop = THREE.MathUtils.lerp(prof.ribArmDrop * 0.42, prof.ribArmDrop * 0.88, u);
        target.lArmSwing = THREE.MathUtils.lerp(-1.5, -0.94, u);
        target.rArmSwing = THREE.MathUtils.lerp(-1.5, -0.94, u);
        target.lArmSpread = THREE.MathUtils.lerp(0.18, -0.22, u);
        target.rArmSpread = THREE.MathUtils.lerp(-0.18, 0.22, u);
        target.lElbow = THREE.MathUtils.lerp(-0.38, -1.18, u);
        target.rElbow = THREE.MathUtils.lerp(0.38, 1.18, u);
        target.pelvisPitch = THREE.MathUtils.lerp(-0.11, 0.14, u);
        target.lLegSwing = THREE.MathUtils.lerp(-0.68, -0.46, u);
        target.rLegSwing = THREE.MathUtils.lerp(-0.68, -0.46, u);
        target.lLegSpread = THREE.MathUtils.lerp(0.11, 0.13, u);
        target.rLegSpread = THREE.MathUtils.lerp(-0.11, -0.13, u);
        target.lKnee = THREE.MathUtils.lerp(-0.1, 0.86, u);
        target.rKnee = THREE.MathUtils.lerp(-0.1, 0.86, u);
        target.lAnkle = THREE.MathUtils.lerp(-0.26, 0.14, u);
        target.rAnkle = THREE.MathUtils.lerp(-0.26, 0.14, u);
        target.spinePitch = THREE.MathUtils.lerp(-0.32, 0.26, u);
        target.headPitch = THREE.MathUtils.lerp(spcHeadPitch, -0.06, u);
        target.jawOpen = THREE.MathUtils.lerp(0.38, 0.14, u);
        target.earFlop = THREE.MathUtils.lerp(0.38, 0.22, u) * Math.max(0.75, prof.earBounceScale);
        target.collarSwingX = THREE.MathUtils.lerp(spcCollarX, 0.08, u);
        target.tailWagX = THREE.MathUtils.lerp(-0.26, 0.08, u);
      } else {
        // Beat 5: Cushioned combat squat touchdown (@ 0.84s) -> crisp kip-up straight into Orthodox Pro-Fighter Guard!
        const u = easeInOutCubic((p - 0.73) / 0.27);
        target.pelvisYaw = THREE.MathUtils.lerp(0, gSnap.pelvisYaw, u);
        target.pelvisPitch = THREE.MathUtils.lerp(0.14, gSnap.pelvisPitch, u);
        target.pelvisRoll = THREE.MathUtils.lerp(0, gSnap.pelvisRoll, u);
        target.spineYaw = THREE.MathUtils.lerp(0, gSnap.spineYaw, u);
        target.spinePitch = THREE.MathUtils.lerp(0.26, gSnap.spinePitch, u);
        target.spineRoll = THREE.MathUtils.lerp(0, gSnap.spineRoll, u);
        target.headYaw = THREE.MathUtils.lerp(0, gSnap.headYaw, u);
        target.headPitch = THREE.MathUtils.lerp(-0.06, gSnap.headPitch, u);
        target.headRoll = THREE.MathUtils.lerp(0, gSnap.headRoll, u);
        target.lShoulderShrug = THREE.MathUtils.lerp(0.08, gSnap.lShoulderShrug, u);
        target.rShoulderShrug = THREE.MathUtils.lerp(0.08, gSnap.rShoulderShrug, u);
        target.lShoulderProtract = THREE.MathUtils.lerp(0.08, gSnap.lShoulderProtract, u);
        target.rShoulderProtract = THREE.MathUtils.lerp(0.04, gSnap.rShoulderProtract, u);
        target.lArmDrop = THREE.MathUtils.lerp(-prof.ribArmDrop * 0.88, gSnap.lArmDrop, u);
        target.rArmDrop = THREE.MathUtils.lerp(prof.ribArmDrop * 0.88, gSnap.rArmDrop, u);
        target.lArmSwing = THREE.MathUtils.lerp(-0.94, gSnap.lArmSwing, u);
        target.rArmSwing = THREE.MathUtils.lerp(-0.94, gSnap.rArmSwing, u);
        target.lArmSpread = THREE.MathUtils.lerp(-0.22, gSnap.lArmSpread, u);
        target.rArmSpread = THREE.MathUtils.lerp(0.22, gSnap.rArmSpread, u);
        target.lElbow = THREE.MathUtils.lerp(-1.18, gSnap.lElbow, u);
        target.rElbow = THREE.MathUtils.lerp(1.18, gSnap.rElbow, u);
        target.lLegSwing = THREE.MathUtils.lerp(-0.46, gSnap.lLegSwing, u);
        target.rLegSwing = THREE.MathUtils.lerp(-0.46, gSnap.rLegSwing, u);
        target.lLegSpread = THREE.MathUtils.lerp(0.13, gSnap.lLegSpread, u);
        target.rLegSpread = THREE.MathUtils.lerp(-0.13, gSnap.rLegSpread, u);
        target.rLegYaw = THREE.MathUtils.lerp(0, gSnap.rLegYaw, u);
        target.lKnee = THREE.MathUtils.lerp(0.86, gSnap.lKnee, u);
        target.rKnee = THREE.MathUtils.lerp(0.86, gSnap.rKnee, u);
        target.lAnkle = THREE.MathUtils.lerp(0.14, 0, u);
        target.rAnkle = THREE.MathUtils.lerp(0.14, gSnap.rAnkle, u);
        target.lFistCurl = 0.96;
        target.rFistCurl = 0.98;
      }
      this.setCustomEyeExpression(rig, 'squint');
    } else if (activeMove === 'roundhouse') {
      // Grounded Pro Muay-Thai / Taekwondo 360° Spinning Roundhouse (0.95s, VFX @ 0.24s!)
      // Supporting Left pivot foot stays planted vertically, BOTH fists stay tucked in high guard -> Guard finish!
      poseKey = 'menu_roundhouse';
      transitionDur = 0.045;
      const p = THREE.MathUtils.clamp(t / 0.95, 0, 1);
      const gSnap = resetCustomSkeletalState(SCRATCH_GUARD_SKEL, rig.animal);
      blendProFighterGuardPose(gSnap, time, idPhase, prof, false, 1.0);
      target.lFistCurl = 1.0;
      target.rFistCurl = 1.0;

      if (p < 0.16) {
        // Beat 1: Coiled counter-twist wind-up, high knee chamber load & look-over-shoulder target spot!
        const u = easeInOutCubic(p / 0.16);
        target.pelvisYaw = -0.34 * u;
        target.spineYaw = -0.4 * u;
        target.spinePitch = 0.15 * u;
        target.headYaw = 0.48 * u;
        target.lLegSwing = -0.22 * u;
        target.rLegSwing = -0.32 * u;
        target.lKnee = 0.3 * u;
        target.rKnee = 0.78 * u;
        target.lArmDrop = THREE.MathUtils.lerp(-prof.idleArmDrop, -prof.ribArmDrop * 0.92, u);
        target.rArmDrop = THREE.MathUtils.lerp(prof.idleArmDrop, prof.ribArmDrop * 0.92, u);
        target.lArmSwing = THREE.MathUtils.lerp(-0.14, -0.9, u);
        target.rArmSwing = THREE.MathUtils.lerp(-0.14, -0.84, u);
        target.lArmSpread = THREE.MathUtils.lerp(-0.06, -0.26, u);
        target.rArmSpread = THREE.MathUtils.lerp(0.06, 0.3, u);
        target.lElbow = THREE.MathUtils.lerp(-prof.idleElbow, -1.3, u);
        target.rElbow = THREE.MathUtils.lerp(prof.idleElbow, 1.28, u);
        target.tailWagY = 0.44 * u * prof.tailWagScale;
      } else {
        const sub = (p - 0.16) / 0.84;
        const kickEnv =
          sub < 0.28
            ? whipOutS(sub / 0.28)
            : sub < 0.56
            ? 1.0
            : 1 - smoothStep01((sub - 0.56) / 0.44);
        const guardOut = sub > 0.56 ? smoothStep01((sub - 0.56) / 0.44) : 0;
        const chamberOut = sub > 0.56 ? Math.sin(((sub - 0.56) / 0.44) * Math.PI) * 0.66 : 0;

        target.pelvisRoll = THREE.MathUtils.lerp(gSnap.pelvisRoll * guardOut, -0.22, kickEnv);
        target.pelvisYaw = THREE.MathUtils.lerp(THREE.MathUtils.lerp(-0.34, gSnap.pelvisYaw, guardOut), 0.36, kickEnv);
        target.pelvisPitch = THREE.MathUtils.lerp(0.1 * (1 - guardOut) + gSnap.pelvisPitch * guardOut, -0.04, kickEnv);
        // Supporting Left leg stays planted cleanly beneath hip!
        target.lLegSwing = THREE.MathUtils.lerp(THREE.MathUtils.lerp(-0.22, gSnap.lLegSwing, guardOut), 0.1, kickEnv);
        target.lKnee = THREE.MathUtils.lerp(THREE.MathUtils.lerp(0.3, gSnap.lKnee, guardOut), 0.14, kickEnv);
        target.lLegSpread = THREE.MathUtils.lerp(gSnap.lLegSpread * guardOut + prof.stanceLegSpread * (1 - guardOut), 0.1, kickEnv);
        // High & wide horizontal Right Roundhouse sweep (#52 verified safe limits!)
        target.rLegSwing = THREE.MathUtils.lerp(
          THREE.MathUtils.lerp(-0.32, gSnap.rLegSwing, guardOut),
          -Math.min(1.24, prof.maxKickFemur * 0.88),
          kickEnv
        );
        target.rLegSpread = THREE.MathUtils.lerp(gSnap.rLegSpread * guardOut - prof.stanceLegSpread * (1 - guardOut), -0.58, kickEnv);
        target.rLegYaw = THREE.MathUtils.lerp(gSnap.rLegYaw * guardOut, -0.36, kickEnv);
        const baseRoundKnee = THREE.MathUtils.lerp(THREE.MathUtils.lerp(0.78, gSnap.rKnee, guardOut), -0.06, kickEnv);
        target.rKnee = Math.min(prof.maxKneeBend, Math.max(baseRoundKnee, chamberOut));
        target.rAnkle = THREE.MathUtils.lerp(gSnap.rAnkle * guardOut, -0.25 * (1 - chamberOut * 0.5), kickEnv);

        target.spineRoll = THREE.MathUtils.lerp(gSnap.spineRoll * guardOut, -0.24, kickEnv);
        target.spineYaw = THREE.MathUtils.lerp(THREE.MathUtils.lerp(-0.4, gSnap.spineYaw, guardOut), 0.42, kickEnv);
        target.spinePitch = THREE.MathUtils.lerp(0.15 * (1 - guardOut) + gSnap.spinePitch * guardOut, -0.06, kickEnv);
        target.headYaw = THREE.MathUtils.lerp(THREE.MathUtils.lerp(0.48, gSnap.headYaw, guardOut), -0.42, kickEnv);
        target.headPitch = THREE.MathUtils.lerp(gSnap.headPitch * guardOut, 0.04, kickEnv);

        // Tight disciplined Muay-Thai high guard throughout the spin (ZERO airplane wings!)
        target.lShoulderShrug = 0.14;
        target.rShoulderShrug = 0.14;
        target.lArmDrop = -prof.ribArmDrop * 0.92;
        target.rArmDrop = prof.ribArmDrop * 0.9;
        target.lArmSwing = THREE.MathUtils.lerp(gSnap.lArmSwing, -0.94, kickEnv);
        target.rArmSwing = THREE.MathUtils.lerp(gSnap.rArmSwing, -0.86, kickEnv);
        target.lArmSpread = THREE.MathUtils.lerp(gSnap.lArmSpread, -0.28, kickEnv);
        target.rArmSpread = THREE.MathUtils.lerp(gSnap.rArmSpread, 0.32, kickEnv);
        target.lElbow = THREE.MathUtils.lerp(gSnap.lElbow, -1.32, kickEnv);
        target.rElbow = THREE.MathUtils.lerp(gSnap.rElbow, 1.28, kickEnv);

        target.earFlop = 0.28 * kickEnv * Math.max(0.7, prof.earBounceScale);
        target.jawOpen = 0.32 * kickEnv;
        target.tailWagY = -0.88 * kickEnv * prof.tailWagScale * prof.tailWhipBoost;
        target.tailWagX = prof.tailBasePitch + 0.18 * kickEnv;
      }
      this.setCustomEyeExpression(rig, 'squint');
    } else if (activeMove === 'sprint') {
      // Grounded Athletic 4-Phase High-Knee Sprint Showcase (1.8s, synced to SceneManager dust VFX @ 0.14 + k*0.26s!)
      poseKey = 'menu_sprint';
      transitionDur = 0.08;
      const rampIn = easeOutCubic(THREE.MathUtils.clamp(t / 0.14, 0, 1));
      const rampOut = t > 1.54 ? easeInOutCubic(THREE.MathUtils.clamp(1 - (t - 1.54) / 0.26, 0, 1)) : 1;
      const amp = rampIn * rampOut;
      const phase = ((t - 0.14) / 0.26) * Math.PI + Math.PI * 0.5;
      const isHusky = rig.animal === 'husky';
      const gait = evaluateFourPhaseGait(phase, amp, true, prof, isHusky);

      target.lLegSwing = gait.lLegSwing * amp;
      target.rLegSwing = gait.rLegSwing * amp;
      target.lKnee = gait.lKnee * amp;
      target.rKnee = gait.rKnee * amp;
      target.lLegSpread = THREE.MathUtils.lerp(prof.stanceLegSpread, gait.lLegSpread, amp);
      target.rLegSpread = THREE.MathUtils.lerp(-prof.stanceLegSpread, gait.rLegSpread, amp);
      target.lAnkle = gait.lAnkle * amp;
      target.rAnkle = gait.rAnkle * amp;
      target.pelvisYaw = gait.pelvisYaw * amp;
      target.pelvisRoll = gait.pelvisRoll * amp;
      target.pelvisPitch = THREE.MathUtils.lerp(prof.stancePosturePitch * 0.25, gait.pelvisPitch, amp);
      target.lArmDrop = THREE.MathUtils.lerp(-prof.idleArmDrop, -prof.ribArmDrop * 0.9, amp);
      target.rArmDrop = THREE.MathUtils.lerp(prof.idleArmDrop, prof.ribArmDrop * 0.9, amp);
      target.lArmSpread = THREE.MathUtils.lerp(-0.06, -0.16, amp);
      target.rArmSpread = THREE.MathUtils.lerp(0.06, 0.16, amp);
      target.lArmSwing = THREE.MathUtils.lerp(-0.14, gait.lArmSwing, amp);
      target.rArmSwing = THREE.MathUtils.lerp(-0.14, gait.rArmSwing, amp);
      target.lElbow = THREE.MathUtils.lerp(-prof.idleElbow, gait.lElbow, amp);
      target.rElbow = THREE.MathUtils.lerp(prof.idleElbow, gait.rElbow, amp);
      target.lWristFlex = gait.lWristFlex * amp;
      target.rWristFlex = gait.rWristFlex * amp;
      target.lFistCurl = THREE.MathUtils.lerp(0.18, 0.9, amp);
      target.rFistCurl = THREE.MathUtils.lerp(0.18, 0.9, amp);
      target.spinePitch = THREE.MathUtils.lerp(prof.stancePosturePitch * 0.75, 0.22 + prof.stancePosturePitch * 0.6, amp);
      target.spineYaw = gait.spineYaw * amp;
      target.spineRoll = gait.spineRoll * amp;
      target.headPitch = THREE.MathUtils.lerp(-prof.stancePosturePitch * 0.45, -0.14 + gait.headBobPitch, amp);
      target.earFlop = Math.sin(phase * 2 - 0.6) * 0.2 * prof.earBounceScale * amp;
      target.collarSwingX = -(0.16 + gait.gaitLift * 1.6) * amp;
      target.collarSwingZ = -gait.pelvisYaw * 0.65 * amp;
      target.jawOpen = 0.18 * amp;
      target.tonguePitch = 0.24 * amp;
      target.tongueWag = Math.sin(phase) * 0.16 * amp;
      target.tailWagY = -gait.pelvisYaw * 1.45 * prof.tailWagScale * amp;
      target.tailWagX = prof.tailBasePitch + 0.15 * amp;
      this.setCustomEyeExpression(rig, 'squint');
    } else if (activeMove === 'celebrate') {
      poseKey = 'menu_celebrate';
      transitionDur = 0.145;
      const hop = evaluateJoyfulHop(time * 11.2);
      const waveArm = Math.sin(time * 13.5) * 0.24;
      target.lShoulderShrug = 0.18 * (0.6 + 0.4 * hop.air);
      target.rShoulderShrug = 0.18 * (0.6 + 0.4 * hop.air);
      target.lArmDrop = prof.raiseArmDrop * (0.86 + 0.18 * hop.air - 0.16 * hop.cushion) + waveArm;
      target.rArmDrop = -prof.raiseArmDrop * (0.86 + 0.18 * hop.air - 0.16 * hop.cushion) - waveArm;
      target.lArmSwing = 0.28 + hop.cushion * 0.12;
      target.rArmSwing = 0.28 + hop.cushion * 0.12;
      target.lElbow = -0.42 - hop.cushion * 0.24;
      target.rElbow = 0.42 + hop.cushion * 0.24;
      target.lWristFlex = Math.cos(time * 13.5) * 0.24;
      target.rWristFlex = -Math.cos(time * 13.5) * 0.24;
      target.lFistCurl = 0.05;
      target.rFistCurl = 0.05;
      // Grounded knee-bend absorption on floor -> joyful playful kick & pointed toes at apex!
      target.lLegSwing = (-0.22 * hop.air + hop.altSway * 0.26 * hop.air - 0.18 * hop.cushion) * prof.legSwingScale;
      target.rLegSwing = (-0.22 * hop.air - hop.altSway * 0.26 * hop.air - 0.18 * hop.cushion) * prof.legSwingScale;
      target.lKnee = (hop.cushion * 0.54 + hop.air * Math.max(0, -hop.altSway) * 0.34) * prof.legSwingScale;
      target.rKnee = (hop.cushion * 0.54 + hop.air * Math.max(0, hop.altSway) * 0.34) * prof.legSwingScale;
      target.lAnkle = -0.22 * hop.air + 0.12 * hop.cushion;
      target.rAnkle = -0.22 * hop.air + 0.12 * hop.cushion;
      target.pelvisRoll = -hop.altSway * 0.1;
      target.pelvisPitch = hop.cushion * 0.12 - hop.air * 0.05;
      target.spinePitch = -0.09 * hop.air + 0.1 * hop.cushion;
      target.spineYaw = hop.yawGroove * 0.2;
      target.headPitch = -0.12 * hop.air + 0.06 * hop.cushion;
      target.headRoll = hop.altSway * 0.11 * prof.curiousTiltGain;
      target.earFlop = (hop.cushion * 0.24 - hop.air * 0.26) * Math.max(0.7, prof.earBounceScale);
      target.jawOpen = 0.28 + hop.air * 0.12;
      target.tonguePitch = 0.26;
      target.tongueWag = Math.sin(time * 9.5) * 0.2;
      target.collarSwingX = -hop.air * 0.3 + hop.cushion * 0.14;
      target.tailWagY = Math.sin(time * 14.5 + idPhase) * 0.56 * prof.tailWagScale;
      target.tailWagX = prof.tailBasePitch + hop.air * 0.2 - hop.cushion * 0.08;
      this.setCustomEyeExpression(rig, 'squint');
    } else {
      // Living, breathing Pixar plush organic idle (asymmetric breath + contrapposto weight shift + curious glances/ear twitches!)
      poseKey = 'menu_idle';
      transitionDur = 0.165;
      const idle = evaluateOrganicIdle(time, idPhase, rig.animal, prof);
      target.pelvisRoll = idle.pelvisRoll;
      target.pelvisYaw = idle.pelvisYaw;
      target.lKnee = idle.lKnee;
      target.rKnee = idle.rKnee;
      target.lShoulderShrug = Math.max(0, idle.breath) * 0.04;
      target.rShoulderShrug = Math.max(0, idle.breath) * 0.04;
      target.lArmDrop = -prof.idleArmDrop + idle.breath * 0.028 - idle.weightShift * 0.03;
      target.rArmDrop = prof.idleArmDrop - idle.breath * 0.028 - idle.weightShift * 0.03;
      target.lArmSwing = -0.14 + idle.spineYaw * 0.35;
      target.rArmSwing = -0.14 - idle.spineYaw * 0.35;
      target.lElbow = -prof.idleElbow;
      target.rElbow = prof.idleElbow;
      target.spinePitch = idle.spinePitch;
      target.spineYaw = idle.spineYaw;
      target.spineRoll = idle.spineRoll;
      target.headPitch = idle.headPitch;
      target.headYaw = idle.headYaw;
      target.headRoll = idle.headRoll;
      target.lEarPitch = idle.lEarPitch;
      target.rEarPitch = idle.rEarPitch;
      target.lEarRoll = idle.lEarRoll;
      target.rEarRoll = idle.rEarRoll;
      target.jawOpen = 0.035 + Math.max(0, idle.breath) * 0.055;
      target.tonguePitch = rig.animal === 'corgi' ? 0.08 + Math.max(0, idle.breath) * 0.06 : 0;
      target.collarSwingX = -Math.max(0, idle.breath) * 0.05;
      target.collarSwingZ = -idle.spineRoll * 0.5;
      target.tailWagY = idle.tailWagY;
      target.tailWagX = idle.tailWagX;

      this.setCustomEyeExpression(
        rig,
        isOrganicBlinkActive(time, rig.blinkOffset) ? 'blink' : 'neutral'
      );
    }

    this.stepCustomSkeletonHybrid(rig, target, poseKey, transitionDur, dt);
    this.applyCustomSkeletonPose(rig);
    this.syncCustomBoneAttachments(rig);
  }

  private updateCustomPodiumSkeleton(
    rig: AnimalRig,
    dt: number,
    time: number,
    phase: number,
    rank: number,
    emote: PodiumEmote | null
  ): void {
    const extras = rig.customExtras;
    if (!extras?.hasSkeleton) return;
    if (rig.customXrayDimmed) {
      this.setCustomXrayState(rig, false, false);
    }

    const prof = SPECIES_SKEL_PROFILE[rig.animal] ?? SPECIES_SKEL_PROFILE.corgi;
    const idPhase = (rig.blinkOffset ?? 0) * 1.7;
    const target = resetCustomSkeletalState(SCRATCH_TARGET_SKEL, rig.animal);
    let poseKey = rank === 0 ? 'podium_1st' : rank === 1 ? 'podium_2nd' : 'podium_3rd';
    let transitionDur = 0.14;

    if (emote === 'wave') {
      poseKey = 'podium_emote_wave';
      transitionDur = 0.1;
      const wave = Math.sin(time * 13.5);
      const waveCos = Math.cos(time * 13.5);
      target.rShoulderShrug = 0.2;
      target.rArmDrop = prof.ribArmDrop * 0.68;
      target.rArmSwing = -2.32 + waveCos * 0.14;
      target.rArmSpread = 0.24 + wave * 0.26;
      target.rElbow = 0.42 + wave * 0.16;
      target.rWristFlex = waveCos * 0.36;
      target.rFistCurl = 0.0;
      target.lArmDrop = -prof.ribArmDrop * 0.62;
      target.lArmSwing = 0.18;
      target.lArmSpread = -0.3;
      target.lElbow = -1.16;
      target.lFistCurl = 0.85;
      target.pelvisRoll = -0.09;
      target.spineRoll = 0.07;
      target.headRoll = 0.15 * prof.curiousTiltGain;
      target.headPitch = -0.08;
      target.jawOpen = 0.28;
      target.tonguePitch = 0.22;
      target.tailWagY = Math.sin(time * 14) * 0.6 * prof.tailWagScale;
      this.setCustomEyeExpression(rig, 'squint');
    } else if (emote === 'laugh') {
      poseKey = 'podium_emote_laugh';
      transitionDur = 0.095;
      const chuckle = Math.sin(time * 16);
      target.lShoulderShrug = 0.14 + Math.max(0, chuckle) * 0.14;
      target.rShoulderShrug = 0.14 + Math.max(0, chuckle) * 0.14;
      target.lArmDrop = -prof.ribArmDrop * 0.92;
      target.rArmDrop = prof.ribArmDrop * 0.92;
      target.lArmSwing = -0.86 + chuckle * 0.16;
      target.rArmSwing = -0.86 + chuckle * 0.16;
      target.lArmSpread = -0.38;
      target.rArmSpread = 0.38;
      target.lElbow = -1.24;
      target.rElbow = 1.24;
      target.lFistCurl = 0.4;
      target.rFistCurl = 0.4;
      target.lKnee = 0.22 + Math.max(0, -chuckle) * 0.18;
      target.rKnee = 0.22 + Math.max(0, -chuckle) * 0.18;
      target.spinePitch = -0.14 + chuckle * 0.1;
      target.headPitch = -0.24 + chuckle * 0.12;
      target.jawOpen = 0.4 + Math.max(0, chuckle) * 0.1;
      target.tonguePitch = 0.28;
      target.earFlop = -chuckle * 0.24 * Math.max(0.7, prof.earBounceScale);
      target.tailWagY = Math.sin(time * 15) * 0.56 * prof.tailWagScale;
      this.setCustomEyeExpression(rig, 'squint');
    } else if (emote === 'flex') {
      poseKey = 'podium_emote_flex';
      transitionDur = 0.11;
      const pump = Math.sin(time * 8.5);
      target.lShoulderShrug = 0.24;
      target.rShoulderShrug = 0.24;
      target.lArmDrop = -0.12;
      target.rArmDrop = 0.12;
      target.lArmSwing = -1.52;
      target.rArmSwing = -1.52;
      target.lArmSpread = 0.08;
      target.rArmSpread = -0.08;
      target.lElbow = -1.36 - Math.max(0, pump) * 0.14;
      target.rElbow = 1.36 + Math.max(0, pump) * 0.14;
      target.lWristFlex = -0.24;
      target.rWristFlex = 0.24;
      target.lFistCurl = 1.0;
      target.rFistCurl = 1.0;
      target.lLegSpread = 0.15;
      target.rLegSpread = -0.15;
      target.lKnee = 0.22;
      target.rKnee = 0.22;
      target.spinePitch = -0.16;
      target.spineYaw = Math.sin(time * 3.2) * 0.18;
      target.headPitch = -0.1;
      target.jawOpen = 0.18;
      target.tailWagY = Math.sin(time * 11) * 0.44 * prof.tailWagScale;
      this.setCustomEyeExpression(rig, 'squint');
    } else if (emote === 'taunt') {
      poseKey = 'podium_emote_taunt';
      transitionDur = 0.1;
      const sway = Math.sin(time * 7.5);
      const beckon = Math.sin(time * 14);
      target.pelvisRoll = sway * 0.2;
      target.pelvisYaw = sway * 0.22;
      target.spineRoll = -sway * 0.16;
      target.spineYaw = -sway * 0.18;
      target.rArmDrop = prof.ribArmDrop * 0.86;
      target.rArmSwing = -1.26;
      target.rArmSpread = 0.08;
      target.rElbow = 0.78 + Math.max(0, beckon) * 0.42;
      target.rWristFlex = beckon * 0.34;
      target.rFistCurl = 0.25;
      target.lArmDrop = -prof.ribArmDrop * 0.6;
      target.lArmSwing = 0.2;
      target.lArmSpread = -0.3;
      target.lElbow = -1.16;
      target.lKnee = Math.max(0, -sway) * 0.34;
      target.rKnee = Math.max(0, sway) * 0.34;
      target.headRoll = -sway * 0.16 * prof.curiousTiltGain;
      target.jawOpen = 0.32;
      target.tonguePitch = 0.34;
      target.tongueWag = sway * 0.28;
      target.tailWagY = -sway * 0.64 * prof.tailWagScale;
      this.setCustomEyeExpression(rig, 'squint');
    } else if (emote === 'jump' || rank === 0) {
      // Rank 1st Champion (or Live Jump Emote): triumphant skyward V-cheer hop & proud chest puff!
      poseKey = emote === 'jump' ? 'podium_emote_jump' : 'podium_1st';
      transitionDur = 0.12;
      const hop = evaluateJoyfulHop(phase * (emote === 'jump' ? 13.8 : 11.2));
      const waveArm = Math.sin(phase * 13.5) * 0.16;
      target.lShoulderShrug = 0.22 * (0.6 + 0.4 * hop.air);
      target.rShoulderShrug = 0.22 * (0.6 + 0.4 * hop.air);
      target.lArmDrop = -prof.ribArmDrop * 0.7;
      target.rArmDrop = prof.ribArmDrop * 0.7;
      target.lArmSwing = -2.36 - 0.18 * hop.air + hop.cushion * 0.22;
      target.rArmSwing = -2.36 - 0.18 * hop.air + hop.cushion * 0.22;
      target.lArmSpread = -0.24 - waveArm;
      target.rArmSpread = 0.24 + waveArm;
      target.lElbow = -0.34 - hop.cushion * 0.24;
      target.rElbow = 0.34 + hop.cushion * 0.24;
      target.lWristFlex = Math.cos(phase * 13.5) * 0.22;
      target.rWristFlex = -Math.cos(phase * 13.5) * 0.22;
      target.lFistCurl = 0.85;
      target.rFistCurl = 0.85;
      target.lLegSwing = (-0.22 * hop.air + hop.altSway * 0.26 * hop.air - 0.18 * hop.cushion) * prof.legSwingScale;
      target.rLegSwing = (-0.22 * hop.air - hop.altSway * 0.26 * hop.air - 0.18 * hop.cushion) * prof.legSwingScale;
      target.lKnee = (hop.cushion * 0.54 + hop.air * Math.max(0, -hop.altSway) * 0.34) * prof.legSwingScale;
      target.rKnee = (hop.cushion * 0.54 + hop.air * Math.max(0, hop.altSway) * 0.34) * prof.legSwingScale;
      target.lAnkle = -0.22 * hop.air + 0.12 * hop.cushion;
      target.rAnkle = -0.22 * hop.air + 0.12 * hop.cushion;
      target.pelvisRoll = -hop.altSway * 0.1;
      target.pelvisPitch = hop.cushion * 0.12 - hop.air * 0.06;
      target.spinePitch = -0.14 * hop.air + 0.1 * hop.cushion;
      target.spineYaw = hop.yawGroove * 0.22;
      target.headPitch = -0.14 * hop.air + 0.06 * hop.cushion;
      target.headRoll = hop.altSway * 0.11 * prof.curiousTiltGain;
      target.earFlop = (hop.cushion * 0.24 - hop.air * 0.26) * Math.max(0.7, prof.earBounceScale);
      target.jawOpen = 0.3 + hop.air * 0.12;
      target.tonguePitch = 0.26;
      target.tongueWag = Math.sin(phase * 9.5) * 0.2;
      target.collarSwingX = -hop.air * 0.3 + hop.cushion * 0.14;
      target.tailWagY = Math.sin(phase * 14.5 + idPhase) * 0.62 * prof.tailWagScale;
      target.tailWagX = prof.tailBasePitch + hop.air * 0.22;
      this.setCustomEyeExpression(rig, 'squint');
    } else if (rank === 1) {
      // Rank 2nd Silver: sportsmanlike rhythmic applause + proud appreciative head-nod!
      const clapWave = Math.sin(phase * 9.4);
      const clapClose = Math.max(0, clapWave);
      const sway = Math.sin(phase * 2.4);
      target.pelvisRoll = sway * 0.08;
      target.pelvisYaw = sway * 0.1;
      target.spineYaw = -sway * 0.08;
      target.spinePitch = -0.04;
      target.lShoulderProtract = 0.18;
      target.rShoulderProtract = 0.18;
      target.lArmDrop = -prof.ribArmDrop * 0.94;
      target.rArmDrop = prof.ribArmDrop * 0.94;
      target.lArmSwing = -1.06 - clapClose * 0.06;
      target.rArmSwing = -1.06 - clapClose * 0.06;
      target.lArmSpread = THREE.MathUtils.lerp(-0.18, -0.44, clapClose);
      target.rArmSpread = THREE.MathUtils.lerp(0.18, 0.44, clapClose);
      target.lElbow = -0.88;
      target.rElbow = 0.88;
      target.lFistCurl = 0.05;
      target.rFistCurl = 0.05;
      target.lKnee = Math.max(0, -sway) * 0.16;
      target.rKnee = Math.max(0, sway) * 0.16;
      target.headPitch = -0.04 + Math.sin(phase * 4.7) * 0.09;
      target.headRoll = sway * 0.08 * prof.curiousTiltGain;
      target.jawOpen = 0.14 + clapClose * 0.08;
      target.tailWagY = Math.sin(phase * 8.5 + idPhase) * 0.42 * prof.tailWagScale;
      this.setCustomEyeExpression(
        rig,
        isOrganicBlinkActive(time, rig.blinkOffset) ? 'blink' : 'squint'
      );
    } else {
      // Rank 3rd Bronze: playful sheepish head-scratch with right paw + determined left fist-pump!
      const scratch = Math.sin(phase * 11.5);
      const pump = Math.max(0, Math.sin(phase * 4.2));
      const idle = evaluateOrganicIdle(time, idPhase, rig.animal, prof);
      target.pelvisRoll = idle.pelvisRoll * 1.2;
      target.pelvisYaw = idle.pelvisYaw;
      target.lKnee = idle.lKnee + 0.06;
      target.rKnee = idle.rKnee + 0.08;
      target.rShoulderShrug = 0.22;
      target.rArmDrop = prof.ribArmDrop * 0.64;
      target.rArmSwing = -2.14 + scratch * 0.08;
      target.rArmSpread = 0.3;
      target.rElbow = 1.38 + scratch * 0.14;
      target.rWristFlex = scratch * 0.24;
      target.rFistCurl = 0.25;
      target.lShoulderShrug = 0.08 + pump * 0.12;
      target.lArmDrop = -prof.ribArmDrop * 0.88;
      target.lArmSwing = -0.94 - pump * 0.28;
      target.lArmSpread = -0.22;
      target.lElbow = -1.18;
      target.lFistCurl = 1.0;
      target.spinePitch = idle.spinePitch;
      target.spineRoll = -0.06;
      target.headRoll = 0.16 * prof.curiousTiltGain;
      target.headPitch = 0.05 + scratch * 0.03;
      target.jawOpen = 0.16;
      target.tonguePitch = 0.18;
      target.tailWagY = Math.sin(phase * 7.2 + idPhase) * 0.36 * prof.tailWagScale;
      this.setCustomEyeExpression(
        rig,
        isOrganicBlinkActive(time, rig.blinkOffset) ? 'blink' : 'neutral'
      );
    }

    this.stepCustomSkeletonHybrid(rig, target, poseKey, transitionDur, dt);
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

    const prof = SPECIES_SKEL_PROFILE[rig.animal] ?? SPECIES_SKEL_PROFILE.corgi;
    const isShocked = (snapshot.shockedTimer ?? 0) > 0;
    const isCarried = snapshot.grabbedById !== null;
    const isCarrying = snapshot.action === 'carrying' || snapshot.grabTargetId !== null;
    const isLedgeGrab = snapshot.action === 'ledge_grab' || Boolean(snapshot.ledgeGrabbing);
    const isClimbing = snapshot.action === 'climb' || Boolean(snapshot.climbing);
    const isAnchored = snapshot.action === 'anchored' || Boolean(snapshot.anchoredPropId);
    const isGuarding = snapshot.action === 'guard' || Boolean(snapshot.guarding);
    const isParry = snapshot.action === 'parry';
    const isExhausted = snapshot.action === 'exhausted' || Boolean(snapshot.exhausted);
    const isColdShiver = isSwimming && (snapshot.chillProgress ?? 0) > 0.2;
    const hasEmote = Boolean(snapshot.emote && snapshot.emoteTimer > 0);
    const idPhase = (rig.blinkOffset ?? 0) * 1.7;

    // 1. Universal X-ray shock pulse across all 6 GLB species
    if (isShocked) {
      const xrayOn = Math.sin(time * 54) > 0.05;
      this.setCustomXrayState(rig, true, xrayOn);
    } else if (rig.customXrayDimmed) {
      this.setCustomXrayState(rig, false, false);
    }

    // 2. Universal eye expressions (neutral / organic irregular blink / fierce pro-fighter squint / dazed)
    const isDazedExpr =
      isKo ||
      isDowned ||
      isExhausted ||
      (snapshot.stumbleTimer ?? 0) > 0 ||
      (isShocked && Math.sin(time * 42) > 0) ||
      snapshot.emote === 'help';
    const isCombatReadyIdle = snapshot.action === 'idle' && !isMoving && rig.combatReadyTimer > 0.45;
    const isSquintExpr =
      !isDazedExpr &&
      !isFrozen &&
      (isColdShiver ||
        rig.candyChompTimer > 0 ||
        isCombatReadyIdle ||
        snapshot.action === 'celebrate' ||
        snapshot.action === 'charge' ||
        snapshot.action === 'punch' ||
        snapshot.action === 'headbutt' ||
        snapshot.action === 'dropkick' ||
        isUltActive ||
        isGuarding ||
        isParry ||
        snapshot.emote === 'wave' ||
        snapshot.emote === 'dance' ||
        snapshot.emote === 'angry');
    const isBlinkExpr =
      !isDazedExpr && !isSquintExpr && !isFrozen && isOrganicBlinkActive(time, rig.blinkOffset);
    this.setCustomEyeExpression(
      rig,
      isDazedExpr ? 'dazed' : isSquintExpr ? 'squint' : isBlinkExpr ? 'blink' : 'neutral'
    );

    // 3. AAA 6-species target skeletal pose with Pro-Fighter choreography & 'XZY' shoulder solver (zero-alloc scratch)
    const target = resetCustomSkeletalState(SCRATCH_TARGET_SKEL, rig.animal);
    const weapon = snapshot.weaponType;
    const hasWeapon = weapon !== null;
    if (hasWeapon) {
      target.rFistCurl = 0.94;
    }

    let poseKey = 'idle';
    let transitionDur = 0.085;

    if (isFrozen) {
      poseKey = 'frozen';
      transitionDur = 0.035;
      target.lArmDrop = -prof.ribArmDrop * 0.85;
      target.rArmDrop = prof.ribArmDrop * 0.85;
      target.lElbow = -0.5;
      target.rElbow = 0.5;
      target.tailWagY = 0;
    } else if (isKo) {
      // Animated floppy ragdoll KO limbs: midair cartwheel flail -> grounded splayed plush flop!
      poseKey = snapshot.grounded ? 'ko_ground' : 'ko_air';
      transitionDur = 0.08;
      const twitch = Math.sin(time * 4.5 + idPhase);
      target.lFistCurl = -0.15;
      target.rFistCurl = -0.15;
      if (!snapshot.grounded) {
        const flail = Math.sin(time * 14 + idPhase);
        target.lArmDrop = prof.raiseArmDrop * 0.55 + flail * 0.32;
        target.rArmDrop = -prof.raiseArmDrop * 0.55 - flail * 0.32;
        target.lArmSwing = 0.34 * flail;
        target.rArmSwing = -0.34 * flail;
        target.lWristDrop = -0.35;
        target.rWristDrop = 0.35;
        target.lLegSwing = flail * 0.58 * prof.legSwingScale;
        target.rLegSwing = -flail * 0.58 * prof.legSwingScale;
        target.lLegSpread = 0.28;
        target.rLegSpread = -0.28;
        target.lKnee = 0.42 + Math.max(0, -flail) * 0.4;
        target.rKnee = 0.42 + Math.max(0, flail) * 0.4;
      } else {
        target.lArmDrop = -prof.ribArmDrop * 0.46 + twitch * 0.12;
        target.rArmDrop = prof.ribArmDrop * 0.46 - twitch * 0.12;
        target.lArmSwing = -0.32;
        target.rArmSwing = 0.28;
        target.lElbow = -0.28;
        target.rElbow = 0.28;
        target.lWristDrop = -0.28;
        target.rWristDrop = 0.28;
        target.lLegSwing = 0.34 * prof.legSwingScale + twitch * 0.08;
        target.rLegSwing = -0.26 * prof.legSwingScale - twitch * 0.08;
        target.lLegSpread = 0.26;
        target.rLegSpread = -0.22;
        target.lKnee = 0.38;
        target.rKnee = 0.54;
      }
      target.headPitch = 0.24;
      target.headRoll = twitch * 0.24;
      target.earFlop = 0.38 * Math.max(0.7, prof.earBounceScale);
      target.jawOpen = 0.38;
      target.tonguePitch = 0.36;
      target.tongueWag = 0.34 + twitch * 0.12;
      target.tailWagY = twitch * 0.16 * prof.tailWagScale;
      target.tailWagX = -0.16;
    } else if (isDowned) {
      poseKey = 'downed';
      transitionDur = 0.095;
      const pant = Math.sin(time * 5.2);
      const sos = Math.sin(time * 9.5);
      target.lArmDrop = -prof.ribArmDrop * 0.9;
      target.rArmDrop = -prof.raiseArmDrop * 0.68 + sos * 0.24;
      target.lArmSwing = -0.52;
      target.rArmSwing = 0.32;
      target.lElbow = -0.6;
      target.rElbow = 0.48;
      target.rWristFlex = Math.cos(time * 9.5) * 0.3;
      target.rFistCurl = 0.0;
      target.lLegSwing = -0.36 * prof.legSwingScale;
      target.rLegSwing = -0.24 * prof.legSwingScale;
      target.lLegSpread = 0.2;
      target.rLegSpread = -0.2;
      target.lKnee = 0.62;
      target.rKnee = 0.52;
      target.spinePitch = 0.24;
      target.headPitch = 0.22 + pant * 0.05;
      target.earFlop = 0.32;
      target.jawOpen = 0.26 + Math.max(0, pant) * 0.1;
      target.tonguePitch = 0.26;
      target.tailWagY = pant * 0.12 * prof.tailWagScale;
      target.tailWagX = -0.16;
    } else if (isCarried) {
      poseKey = 'carried';
      transitionDur = 0.07;
      const flail = Math.sin(time * 18);
      const flailCos = Math.cos(time * 18);
      const byFoot = snapshot.grabPart === 'foot';
      target.lArmDrop = -prof.ribArmDrop * (byFoot ? 0.68 : 0.42) + flail * 0.24;
      target.rArmDrop = prof.ribArmDrop * (byFoot ? 0.68 : 0.42) - flail * 0.24;
      target.lArmSwing = (byFoot ? -2.18 : -1.28) + flailCos * 0.34;
      target.rArmSwing = (byFoot ? -2.18 : -1.28) - flailCos * 0.34;
      target.lElbow = -0.46 - Math.max(0, flail) * 0.34;
      target.rElbow = 0.46 + Math.max(0, -flail) * 0.34;
      target.lWristFlex = flailCos * 0.28;
      target.rWristFlex = -flailCos * 0.28;
      target.lFistCurl = 0.0;
      target.rFistCurl = 0.0;
      target.lLegSwing = flail * 0.6 * prof.legSwingScale;
      target.rLegSwing = -flail * 0.6 * prof.legSwingScale;
      target.lKnee = Math.max(0, -flailCos) * 0.68;
      target.rKnee = Math.max(0, flailCos) * 0.68;
      target.lLegSpread = 0.16;
      target.rLegSpread = -0.16;
      target.earFlop = 0.32 * Math.max(0.7, prof.earBounceScale);
      target.jawOpen = 0.3;
      target.tailWagY = flail * 0.5 * prof.tailWagScale;
    } else if (isLedgeGrab || isAnchored) {
      poseKey = 'ledge';
      transitionDur = 0.06;
      const kick = Math.sin(time * 22);
      const kickCos = Math.cos(time * 22);
      target.lShoulderShrug = 0.32;
      target.rShoulderShrug = 0.32;
      target.lArmDrop = -prof.ribArmDrop * 0.82;
      target.rArmDrop = prof.ribArmDrop * 0.82;
      target.lArmSwing = -2.56;
      target.rArmSwing = -2.56;
      target.lArmSpread = -0.12;
      target.rArmSpread = 0.12;
      target.lElbow = -0.16;
      target.rElbow = 0.16;
      target.lFistCurl = 1.0;
      target.rFistCurl = 1.0;
      target.lLegSwing = kick * 0.62 * prof.legSwingScale;
      target.rLegSwing = -kick * 0.62 * prof.legSwingScale;
      target.lKnee = Math.max(0, -kickCos) * 0.72;
      target.rKnee = Math.max(0, kickCos) * 0.72;
      target.headPitch = -0.34;
      target.tailWagY = kick * 0.45 * prof.tailWagScale;
    } else if (isClimbing) {
      poseKey = 'climb';
      transitionDur = 0.08;
      const cl = Math.sin(time * 15);
      target.lShoulderShrug = 0.22 + Math.max(0, cl) * 0.14;
      target.rShoulderShrug = 0.22 + Math.max(0, -cl) * 0.14;
      target.lArmDrop = -prof.ribArmDrop * 0.82;
      target.rArmDrop = prof.ribArmDrop * 0.82;
      target.lArmSwing = -2.12 - cl * 0.34;
      target.rArmSwing = -2.12 + cl * 0.34;
      target.lArmSpread = -0.12;
      target.rArmSpread = 0.12;
      target.lElbow = -0.26 + cl * 0.14;
      target.rElbow = 0.26 - cl * 0.14;
      target.lFistCurl = 0.92;
      target.rFistCurl = 0.92;
      target.lLegSwing = -cl * 0.58 * prof.legSwingScale;
      target.rLegSwing = cl * 0.58 * prof.legSwingScale;
      target.lKnee = Math.max(0, cl) * 0.68;
      target.rKnee = Math.max(0, -cl) * 0.68;
      target.headPitch = -0.32;
      target.tailWagY = cl * 0.38 * prof.tailWagScale;
    } else if (snapshot.action === 'dodge') {
      // Tight tucked athletic somersault ball -> untucks cleanly onto feet into Orthodox Pro-Fighter Guard!
      poseKey = 'dodge';
      transitionDur = 0.065;
      const rawDodge = snapshot.dodgeTimer ?? snapshot.actionTimer;
      const pDodge = 1 - THREE.MathUtils.clamp(rawDodge / Math.max(0.2, rig.dodgeDuration), 0, 1);
      const tuck =
        pDodge < 0.18
          ? smoothStep01(pDodge / 0.18)
          : pDodge < 0.78
          ? 1.0
          : 1 - smoothStep01((pDodge - 0.78) / 0.22);
      blendProFighterGuardPose(target, time, idPhase, prof, hasWeapon, 1.0, weapon);
      target.lArmDrop = THREE.MathUtils.lerp(target.lArmDrop, -prof.ribArmDrop * 0.94, tuck);
      target.rArmDrop = THREE.MathUtils.lerp(target.rArmDrop, prof.ribArmDrop * 0.94, tuck);
      target.lArmSwing = THREE.MathUtils.lerp(target.lArmSwing, -0.96, tuck);
      target.rArmSwing = THREE.MathUtils.lerp(target.rArmSwing, -0.96, tuck);
      target.lArmSpread = THREE.MathUtils.lerp(target.lArmSpread, -0.28, tuck);
      target.rArmSpread = THREE.MathUtils.lerp(target.rArmSpread, 0.28, tuck);
      target.lElbow = THREE.MathUtils.lerp(target.lElbow, -1.24, tuck);
      target.rElbow = THREE.MathUtils.lerp(target.rElbow, 1.24, tuck);
      target.lFistCurl = 0.96;
      target.rFistCurl = 0.98;
      target.pelvisPitch = THREE.MathUtils.lerp(target.pelvisPitch, 0.22, tuck);
      target.pelvisYaw = THREE.MathUtils.lerp(target.pelvisYaw, 0, tuck);
      target.spineYaw = THREE.MathUtils.lerp(target.spineYaw, 0, tuck);
      target.headYaw = THREE.MathUtils.lerp(target.headYaw, 0, tuck);
      target.lLegSwing = THREE.MathUtils.lerp(target.lLegSwing, -0.88 * prof.legSwingScale, tuck);
      target.rLegSwing = THREE.MathUtils.lerp(target.rLegSwing, -0.88 * prof.legSwingScale, tuck);
      target.lKnee = THREE.MathUtils.lerp(target.lKnee, Math.min(prof.maxKneeBend, 1.02), tuck);
      target.rKnee = THREE.MathUtils.lerp(target.rKnee, Math.min(prof.maxKneeBend, 1.02), tuck);
      target.spinePitch = THREE.MathUtils.lerp(target.spinePitch, 0.34, tuck);
      target.headPitch = THREE.MathUtils.lerp(target.headPitch, 0.38, tuck);
      target.tailWagX = -0.3 * tuck;
    } else if (snapshot.action === 'dropkick') {
      const kv = rig.dropkickVariant;
      const p =
        1 -
        THREE.MathUtils.clamp(
          snapshot.actionTimer / Math.max(0.24, rig.dropkickDuration),
          0,
          1
        );
      const gSnap = resetCustomSkeletalState(SCRATCH_GUARD_SKEL, rig.animal);
      blendProFighterGuardPose(gSnap, time, idPhase, prof, hasWeapon, 1.0, weapon);

      if (kv === 0) {
        // Variant 0: 4-BEAT MARTIAL ARTS FRONT SNAP KICK (ĐÁ THẲNG!) -> Orthodox Pro-Fighter Guard finish!
        const kickRight = rig.kickLegSide > 0;
        poseKey = kickRight ? 'kick_snap_r' : 'kick_snap_l';
        transitionDur = 0.04;
        let kickFemur = 0;
        let kickKnee = 0;
        let kickAnkle = 0;
        let active = 0;
        let guardOut = 0;
        const restFemur = kickRight ? gSnap.rLegSwing : gSnap.lLegSwing;
        const restKnee = kickRight ? gSnap.rKnee : gSnap.lKnee;
        const restAnkle = kickRight ? gSnap.rAnkle : 0;

        if (p < 0.2) {
          const u = easeInOutCubic(p / 0.2);
          active = u * 0.76;
          kickFemur = THREE.MathUtils.lerp(restFemur, -1.18, u);
          kickKnee = Math.min(prof.maxKneeBend, THREE.MathUtils.lerp(restKnee, 1.1, u));
          kickAnkle = THREE.MathUtils.lerp(restAnkle, 0.14, u);
        } else if (p < 0.4) {
          const u = whipOutS((p - 0.2) / 0.2);
          active = THREE.MathUtils.lerp(0.76, 1.05, u);
          kickFemur = THREE.MathUtils.lerp(-1.18, -prof.maxKickFemur, u);
          kickKnee = THREE.MathUtils.lerp(Math.min(prof.maxKneeBend, 1.1), -0.1, u);
          kickAnkle = THREE.MathUtils.lerp(0.14, -0.26, u);
        } else if (p < 0.58) {
          // Locked razor-straight Kime plateau!
          const u = (p - 0.4) / 0.18;
          active = THREE.MathUtils.lerp(1.05, 1.0, u);
          kickFemur = -prof.maxKickFemur * THREE.MathUtils.lerp(1.0, 0.97, u);
          kickKnee = THREE.MathUtils.lerp(-0.1, -0.06, u);
          kickAnkle = -0.26;
        } else if (p < 0.8) {
          // Crisp Taekwondo/Karate Re-Chamber (shin folds back BEFORE thigh drops!)
          const u = easeInOutCubic((p - 0.58) / 0.22);
          active = THREE.MathUtils.lerp(1.0, 0.5, u);
          kickFemur = THREE.MathUtils.lerp(-prof.maxKickFemur * 0.97, -0.84, u);
          kickKnee = THREE.MathUtils.lerp(-0.06, 0.88, u);
          kickAnkle = THREE.MathUtils.lerp(-0.26, 0.1, u);
        } else {
          // Balanced plant directly into Orthodox Pro-Fighter Guard!
          const u = easeInOutCubic((p - 0.8) / 0.2);
          guardOut = u;
          active = 0.5 * (1 - u);
          kickFemur = THREE.MathUtils.lerp(-0.84, restFemur, u);
          kickKnee = THREE.MathUtils.lerp(0.88, restKnee, u);
          kickAnkle = THREE.MathUtils.lerp(0.1, restAnkle, u);
        }

        target.lFistCurl = 1.0;
        target.rFistCurl = 1.0;
        const actClamped = Math.min(1, active);
        if (kickRight) {
          target.lLegSwing = THREE.MathUtils.lerp(gSnap.lLegSwing * guardOut, 0.14, actClamped);
          target.lKnee = THREE.MathUtils.lerp(gSnap.lKnee * guardOut, 0.14, actClamped);
          target.lLegSpread = THREE.MathUtils.lerp(gSnap.lLegSpread, 0.08, actClamped);
          target.lLegYaw = 0.12 * actClamped;
          target.rLegSwing = kickFemur;
          target.rKnee = kickKnee;
          target.rAnkle = kickAnkle;
          target.rLegSpread = THREE.MathUtils.lerp(gSnap.rLegSpread, -0.06, actClamped);
          target.pelvisYaw = THREE.MathUtils.lerp(gSnap.pelvisYaw * guardOut, 0.26, actClamped);
          target.pelvisRoll = -0.08 * actClamped;
          // Disciplined Muay-Thai high guard (lead left fist protects chin, right fist tucked tight at ribs!)
          target.lArmDrop = -prof.ribArmDrop * 0.92;
          target.lArmSwing = THREE.MathUtils.lerp(gSnap.lArmSwing, -0.94, actClamped);
          target.lArmSpread = -0.28;
          target.lElbow = THREE.MathUtils.lerp(gSnap.lElbow, -1.34, actClamped);
          target.rArmDrop = prof.ribArmDrop * 0.88;
          target.rArmSwing = THREE.MathUtils.lerp(gSnap.rArmSwing, -0.44, actClamped);
          target.rArmSpread = 0.2;
          target.rElbow = THREE.MathUtils.lerp(gSnap.rElbow, 1.04, actClamped);
        } else {
          target.rLegSwing = THREE.MathUtils.lerp(gSnap.rLegSwing * guardOut, 0.14, actClamped);
          target.rKnee = THREE.MathUtils.lerp(gSnap.rKnee * guardOut, 0.14, actClamped);
          target.rLegSpread = THREE.MathUtils.lerp(gSnap.rLegSpread, -0.08, actClamped);
          target.rLegYaw = -0.12 * actClamped;
          target.lLegSwing = kickFemur;
          target.lKnee = kickKnee;
          target.lAnkle = kickAnkle;
          target.lLegSpread = THREE.MathUtils.lerp(gSnap.lLegSpread, 0.06, actClamped);
          target.pelvisYaw = THREE.MathUtils.lerp(gSnap.pelvisYaw * guardOut, -0.26, actClamped);
          target.pelvisRoll = 0.08 * actClamped;
          target.rArmDrop = prof.ribArmDrop * 0.92;
          target.rArmSwing = THREE.MathUtils.lerp(gSnap.rArmSwing, -0.94, actClamped);
          target.rArmSpread = 0.28;
          target.rElbow = THREE.MathUtils.lerp(gSnap.rElbow, 1.34, actClamped);
          target.lArmDrop = -prof.ribArmDrop * 0.88;
          target.lArmSwing = THREE.MathUtils.lerp(gSnap.lArmSwing, -0.44, actClamped);
          target.lArmSpread = -0.2;
          target.lElbow = THREE.MathUtils.lerp(gSnap.lElbow, -1.04, actClamped);
        }
        target.pelvisPitch = THREE.MathUtils.lerp(gSnap.pelvisPitch * guardOut, -0.09, actClamped);
        target.spinePitch = THREE.MathUtils.lerp(gSnap.spinePitch * guardOut, -0.24, actClamped);
        target.spineYaw = THREE.MathUtils.lerp(gSnap.spineYaw * guardOut, kickRight ? 0.16 : -0.16, actClamped);
        target.headYaw = THREE.MathUtils.lerp(gSnap.headYaw * guardOut, kickRight ? -0.32 : 0.32, actClamped);
        target.headPitch = THREE.MathUtils.lerp(gSnap.headPitch * guardOut, 0.18, actClamped);
        target.earFlop = 0.24 * actClamped * Math.max(0.7, prof.earBounceScale);
        target.jawOpen = 0.3 * actClamped;
        target.tailWagX = -0.22 * actClamped;
        target.tailWagY =
          (kickRight ? -0.68 : 0.68) * actClamped * prof.tailWagScale * prof.tailWhipBoost;
      } else if (kv === 1) {
        // Variant 1: GROUNDED PRO 360° SPINNING ROUNDHOUSE KICK (ĐÁ XOAY!) — tight high guard + vertical pivot leg!
        poseKey = 'kick_roundhouse';
        transitionDur = 0.042;
        target.lFistCurl = 1.0;
        target.rFistCurl = 1.0;
        if (p < 0.16) {
          const u = easeInOutCubic(p / 0.16);
          target.pelvisYaw = THREE.MathUtils.lerp(gSnap.pelvisYaw, -0.36, u);
          target.spineYaw = THREE.MathUtils.lerp(gSnap.spineYaw, -0.42, u);
          target.spinePitch = THREE.MathUtils.lerp(gSnap.spinePitch, 0.15, u);
          target.headYaw = THREE.MathUtils.lerp(gSnap.headYaw, 0.52, u);
          target.lLegSwing = THREE.MathUtils.lerp(gSnap.lLegSwing, -0.22, u);
          target.rLegSwing = THREE.MathUtils.lerp(gSnap.rLegSwing, -0.32, u);
          target.lKnee = THREE.MathUtils.lerp(gSnap.lKnee, 0.3, u);
          target.rKnee = THREE.MathUtils.lerp(gSnap.rKnee, 0.78, u);
          target.lArmDrop = -prof.ribArmDrop * 0.92;
          target.rArmDrop = prof.ribArmDrop * 0.92;
          target.lArmSwing = -0.9;
          target.rArmSwing = -0.84;
          target.lArmSpread = -0.26;
          target.rArmSpread = 0.3;
          target.lElbow = -1.3;
          target.rElbow = 1.28;
          target.tailWagY = 0.42 * u * prof.tailWagScale;
        } else {
          const sub = (p - 0.16) / 0.84;
          const kickArc =
            sub < 0.28
              ? whipOutS(sub / 0.28)
              : sub < 0.54
              ? 1.0
              : 1 - smoothStep01((sub - 0.54) / 0.46);
          const guardOut = sub > 0.54 ? smoothStep01((sub - 0.54) / 0.46) : 0;
          const chamberOut = sub > 0.54 ? Math.sin(((sub - 0.54) / 0.46) * Math.PI) * 0.66 : 0;

          target.pelvisRoll = THREE.MathUtils.lerp(gSnap.pelvisRoll * guardOut, -0.22, kickArc);
          target.pelvisYaw = THREE.MathUtils.lerp(THREE.MathUtils.lerp(-0.36, gSnap.pelvisYaw, guardOut), 0.36, kickArc);
          target.lLegSwing = THREE.MathUtils.lerp(THREE.MathUtils.lerp(-0.22, gSnap.lLegSwing, guardOut), 0.1, kickArc);
          target.lKnee = THREE.MathUtils.lerp(THREE.MathUtils.lerp(0.3, gSnap.lKnee, guardOut), 0.14, kickArc);
          target.lLegSpread = THREE.MathUtils.lerp(gSnap.lLegSpread * guardOut + prof.stanceLegSpread * (1 - guardOut), 0.1, kickArc);
          target.rLegSwing = THREE.MathUtils.lerp(
            THREE.MathUtils.lerp(-0.32, gSnap.rLegSwing, guardOut),
            -Math.min(1.24, prof.maxKickFemur * 0.88),
            kickArc
          );
          target.rLegSpread = THREE.MathUtils.lerp(gSnap.rLegSpread * guardOut - prof.stanceLegSpread * (1 - guardOut), -0.58, kickArc);
          target.rLegYaw = THREE.MathUtils.lerp(gSnap.rLegYaw * guardOut, -0.36, kickArc);
          const baseRoundKnee = THREE.MathUtils.lerp(THREE.MathUtils.lerp(0.78, gSnap.rKnee, guardOut), -0.06, kickArc);
          target.rKnee = Math.min(prof.maxKneeBend, Math.max(baseRoundKnee, chamberOut));
          target.rAnkle = THREE.MathUtils.lerp(gSnap.rAnkle * guardOut, -0.25 * (1 - chamberOut * 0.5), kickArc);
          target.spineRoll = THREE.MathUtils.lerp(gSnap.spineRoll * guardOut, -0.24, kickArc);
          target.spineYaw = THREE.MathUtils.lerp(THREE.MathUtils.lerp(-0.42, gSnap.spineYaw, guardOut), 0.42, kickArc);
          target.spinePitch = THREE.MathUtils.lerp(0.15 * (1 - guardOut) + gSnap.spinePitch * guardOut, -0.06, kickArc);
          target.headYaw = THREE.MathUtils.lerp(THREE.MathUtils.lerp(0.52, gSnap.headYaw, guardOut), -0.42, kickArc);
          target.headPitch = THREE.MathUtils.lerp(gSnap.headPitch * guardOut, 0.04, kickArc);
          // Disciplined Muay-Thai high guard throughout the 360° spin!
          target.lShoulderShrug = 0.14;
          target.rShoulderShrug = 0.14;
          target.lArmDrop = -prof.ribArmDrop * 0.92;
          target.rArmDrop = prof.ribArmDrop * 0.9;
          target.lArmSwing = THREE.MathUtils.lerp(gSnap.lArmSwing, -0.94, kickArc);
          target.rArmSwing = THREE.MathUtils.lerp(gSnap.rArmSwing, -0.86, kickArc);
          target.lArmSpread = THREE.MathUtils.lerp(gSnap.lArmSpread, -0.28, kickArc);
          target.rArmSpread = THREE.MathUtils.lerp(gSnap.rArmSpread, 0.32, kickArc);
          target.lElbow = THREE.MathUtils.lerp(gSnap.lElbow, -1.32, kickArc);
          target.rElbow = THREE.MathUtils.lerp(gSnap.rElbow, 1.28, kickArc);
          target.earFlop = 0.3 * kickArc * Math.max(0.7, prof.earBounceScale);
          target.jawOpen = 0.34 * kickArc;
          target.tailWagY = -0.88 * kickArc * prof.tailWagScale * prof.tailWhipBoost;
          target.tailWagX = prof.tailBasePitch + 0.18 * kickArc;
        }
      } else {
        // Variant 2: 5-BEAT DYNAMIC SONG PHI CƯỚC! (Squat -> Airborne Tuck -> Twin-Piston Whip -> Parabolic Curl -> Kip-Up Guard!)
        poseKey = 'kick_spc';
        transitionDur = 0.042;
        const isReptileSpc = rig.animal === 'croc' || rig.animal === 'dino';
        const spcHeadPitch = isReptileSpc ? 0.42 : 0.56;
        const spcCollarX = rig.animal === 'croc' ? -0.14 : -0.28;
        target.lFistCurl = 0.95;
        target.rFistCurl = 0.95;

        if (p < 0.12) {
          // Beat 1: Snappy coiled spring squat
          const u = easeInOutCubic(p / 0.12);
          target.lArmDrop = -prof.ribArmDrop * 0.92;
          target.rArmDrop = prof.ribArmDrop * 0.92;
          target.lArmSwing = THREE.MathUtils.lerp(gSnap.lArmSwing, -0.82, u);
          target.rArmSwing = THREE.MathUtils.lerp(gSnap.rArmSwing, -0.82, u);
          target.lArmSpread = -0.24;
          target.rArmSpread = 0.24;
          target.lElbow = -1.26;
          target.rElbow = 1.26;
          target.lLegSwing = THREE.MathUtils.lerp(gSnap.lLegSwing, -0.4 * prof.legSwingScale, u);
          target.rLegSwing = THREE.MathUtils.lerp(gSnap.rLegSwing, -0.4 * prof.legSwingScale, u);
          target.lKnee = THREE.MathUtils.lerp(gSnap.lKnee, 0.82, u);
          target.rKnee = THREE.MathUtils.lerp(gSnap.rKnee, 0.82, u);
          target.spinePitch = THREE.MathUtils.lerp(gSnap.spinePitch, 0.28, u);
          target.pelvisYaw = gSnap.pelvisYaw * (1 - u);
          target.spineYaw = gSnap.spineYaw * (1 - u);
          target.headYaw = gSnap.headYaw * (1 - u);
        } else if (p < 0.27) {
          // Beat 2: Airborne Double-Knee Tuck Chamber rotating supine!
          const u = easeInOutCubic((p - 0.12) / 0.15);
          target.lArmDrop = THREE.MathUtils.lerp(-prof.ribArmDrop * 0.92, -prof.ribArmDrop * 0.68, u);
          target.rArmDrop = THREE.MathUtils.lerp(prof.ribArmDrop * 0.92, prof.ribArmDrop * 0.68, u);
          target.lArmSwing = THREE.MathUtils.lerp(-0.82, -1.16, u);
          target.rArmSwing = THREE.MathUtils.lerp(-0.82, -1.16, u);
          target.lArmSpread = THREE.MathUtils.lerp(-0.24, 0.04, u);
          target.rArmSpread = THREE.MathUtils.lerp(0.24, -0.04, u);
          target.lElbow = THREE.MathUtils.lerp(-1.26, -0.96, u);
          target.rElbow = THREE.MathUtils.lerp(1.26, 0.96, u);
          target.pelvisPitch = -0.06 * u;
          target.lLegSwing = THREE.MathUtils.lerp(-0.4 * prof.legSwingScale, -1.14, u);
          target.rLegSwing = THREE.MathUtils.lerp(-0.4 * prof.legSwingScale, -1.14, u);
          target.lLegSpread = THREE.MathUtils.lerp(prof.stanceLegSpread, 0.09, u);
          target.rLegSpread = THREE.MathUtils.lerp(-prof.stanceLegSpread, -0.09, u);
          target.lKnee = THREE.MathUtils.lerp(0.82, Math.min(prof.maxKneeBend, 1.06), u);
          target.rKnee = THREE.MathUtils.lerp(0.82, Math.min(prof.maxKneeBend, 1.06), u);
          target.lAnkle = 0.12 * u;
          target.rAnkle = 0.12 * u;
          target.spinePitch = THREE.MathUtils.lerp(0.28, -0.18, u);
          target.headPitch = THREE.MathUtils.lerp(-0.1, spcHeadPitch * 0.72, u);
          target.jawOpen = 0.22 * u;
          target.earFlop = 0.24 * u * Math.max(0.75, prof.earBounceScale);
        } else if (p < 0.52) {
          // Beat 3: Twin-Piston Double-Leg Whip Extension + Kime Thrust (arms flared wide ABOVE supine chest!)
          const rawU = (p - 0.27) / 0.25;
          const uSnap = Math.min(1, rawU / 0.42);
          const inv = 1 - uSnap * uSnap;
          const whip = 1 - inv * inv * inv;
          const thrustPulse = Math.sin(rawU * Math.PI);
          target.lArmDrop = THREE.MathUtils.lerp(-prof.ribArmDrop * 0.68, -prof.ribArmDrop * 0.42, whip);
          target.rArmDrop = THREE.MathUtils.lerp(prof.ribArmDrop * 0.68, prof.ribArmDrop * 0.42, whip);
          target.lArmSwing = THREE.MathUtils.lerp(-1.16, -1.5, whip) - 0.06 * thrustPulse;
          target.rArmSwing = THREE.MathUtils.lerp(-1.16, -1.5, whip) - 0.06 * thrustPulse;
          target.lArmSpread = THREE.MathUtils.lerp(0.04, 0.18, whip);
          target.rArmSpread = THREE.MathUtils.lerp(-0.04, -0.18, whip);
          target.lElbow = THREE.MathUtils.lerp(-0.96, -0.38, whip);
          target.rElbow = THREE.MathUtils.lerp(0.96, 0.38, whip);
          target.pelvisPitch = THREE.MathUtils.lerp(-0.06, -0.11, whip);
          target.lLegSwing = THREE.MathUtils.lerp(-1.14, -0.68, whip) - 0.04 * thrustPulse;
          target.rLegSwing = THREE.MathUtils.lerp(-1.14, -0.68, whip) - 0.04 * thrustPulse;
          target.lLegSpread = THREE.MathUtils.lerp(0.09, 0.11, whip);
          target.rLegSpread = THREE.MathUtils.lerp(-0.09, -0.11, whip);
          target.lKnee = THREE.MathUtils.lerp(Math.min(prof.maxKneeBend, 1.06), -0.1, whip);
          target.rKnee = THREE.MathUtils.lerp(Math.min(prof.maxKneeBend, 1.06), -0.1, whip);
          target.lAnkle = THREE.MathUtils.lerp(0.12, -0.26, whip);
          target.rAnkle = THREE.MathUtils.lerp(0.12, -0.26, whip);
          target.spinePitch = THREE.MathUtils.lerp(-0.18, -0.32, whip);
          target.headPitch = THREE.MathUtils.lerp(spcHeadPitch * 0.72, spcHeadPitch, whip);
          target.jawOpen = THREE.MathUtils.lerp(0.22, 0.38, whip);
          target.earFlop = THREE.MathUtils.lerp(0.24, 0.38, whip) * Math.max(0.75, prof.earBounceScale);
          target.collarSwingX = spcCollarX * whip;
          target.tailWagX = -0.26 * whip;
        } else if (p < 0.78) {
          // Beat 4: Parabolic descent & airborne knee re-tuck curl!
          const u = easeInOutCubic((p - 0.52) / 0.26);
          target.lArmDrop = THREE.MathUtils.lerp(-prof.ribArmDrop * 0.42, -prof.ribArmDrop * 0.88, u);
          target.rArmDrop = THREE.MathUtils.lerp(prof.ribArmDrop * 0.42, prof.ribArmDrop * 0.88, u);
          target.lArmSwing = THREE.MathUtils.lerp(-1.5, -0.94, u);
          target.rArmSwing = THREE.MathUtils.lerp(-1.5, -0.94, u);
          target.lArmSpread = THREE.MathUtils.lerp(0.18, -0.22, u);
          target.rArmSpread = THREE.MathUtils.lerp(-0.18, 0.22, u);
          target.lElbow = THREE.MathUtils.lerp(-0.38, -1.18, u);
          target.rElbow = THREE.MathUtils.lerp(0.38, 1.18, u);
          target.pelvisPitch = THREE.MathUtils.lerp(-0.11, 0.14, u);
          target.lLegSwing = THREE.MathUtils.lerp(-0.68, -0.46, u);
          target.rLegSwing = THREE.MathUtils.lerp(-0.68, -0.46, u);
          target.lLegSpread = THREE.MathUtils.lerp(0.11, 0.13, u);
          target.rLegSpread = THREE.MathUtils.lerp(-0.11, -0.13, u);
          target.lKnee = THREE.MathUtils.lerp(-0.1, 0.86, u);
          target.rKnee = THREE.MathUtils.lerp(-0.1, 0.86, u);
          target.lAnkle = THREE.MathUtils.lerp(-0.26, 0.14, u);
          target.rAnkle = THREE.MathUtils.lerp(-0.26, 0.14, u);
          target.spinePitch = THREE.MathUtils.lerp(-0.32, 0.26, u);
          target.headPitch = THREE.MathUtils.lerp(spcHeadPitch, -0.06, u);
          target.jawOpen = THREE.MathUtils.lerp(0.38, 0.14, u);
          target.earFlop = THREE.MathUtils.lerp(0.38, 0.22, u) * Math.max(0.75, prof.earBounceScale);
          target.collarSwingX = THREE.MathUtils.lerp(spcCollarX, 0.08, u);
          target.tailWagX = THREE.MathUtils.lerp(-0.26, 0.08, u);
        } else {
          // Beat 5: Cushioned combat squat -> kip-up directly into Orthodox Pro-Fighter Guard!
          const u = easeInOutCubic((p - 0.78) / 0.22);
          target.pelvisYaw = THREE.MathUtils.lerp(0, gSnap.pelvisYaw, u);
          target.pelvisPitch = THREE.MathUtils.lerp(0.14, gSnap.pelvisPitch, u);
          target.spineYaw = THREE.MathUtils.lerp(0, gSnap.spineYaw, u);
          target.spinePitch = THREE.MathUtils.lerp(0.26, gSnap.spinePitch, u);
          target.headYaw = THREE.MathUtils.lerp(0, gSnap.headYaw, u);
          target.headPitch = THREE.MathUtils.lerp(-0.06, gSnap.headPitch, u);
          target.lArmDrop = THREE.MathUtils.lerp(-prof.ribArmDrop * 0.88, gSnap.lArmDrop, u);
          target.rArmDrop = THREE.MathUtils.lerp(prof.ribArmDrop * 0.88, gSnap.rArmDrop, u);
          target.lArmSwing = THREE.MathUtils.lerp(-0.94, gSnap.lArmSwing, u);
          target.rArmSwing = THREE.MathUtils.lerp(-0.94, gSnap.rArmSwing, u);
          target.lArmSpread = THREE.MathUtils.lerp(-0.22, gSnap.lArmSpread, u);
          target.rArmSpread = THREE.MathUtils.lerp(0.22, gSnap.rArmSpread, u);
          target.lElbow = THREE.MathUtils.lerp(-1.18, gSnap.lElbow, u);
          target.rElbow = THREE.MathUtils.lerp(1.18, gSnap.rElbow, u);
          target.lLegSwing = THREE.MathUtils.lerp(-0.46, gSnap.lLegSwing, u);
          target.rLegSwing = THREE.MathUtils.lerp(-0.46, gSnap.rLegSwing, u);
          target.lLegSpread = THREE.MathUtils.lerp(0.13, gSnap.lLegSpread, u);
          target.rLegSpread = THREE.MathUtils.lerp(-0.13, gSnap.rLegSpread, u);
          target.rLegYaw = THREE.MathUtils.lerp(0, gSnap.rLegYaw, u);
          target.lKnee = THREE.MathUtils.lerp(0.86, gSnap.lKnee, u);
          target.rKnee = THREE.MathUtils.lerp(0.86, gSnap.rKnee, u);
          target.lAnkle = THREE.MathUtils.lerp(0.14, 0, u);
          target.rAnkle = THREE.MathUtils.lerp(0.14, gSnap.rAnkle, u);
        }
      }
    } else if (snapshot.action === 'headbutt') {
      // Coiled ram anticipation -> explosive horizontal torpedo headbutt with jet-swept arms!
      poseKey = 'headbutt';
      transitionDur = 0.055;
      const p = 1 - THREE.MathUtils.clamp(snapshot.actionTimer / 0.34, 0, 1);
      const ram = strikeCurve4Stage(p, 0.18, 0.5, 0.7, 0.24, 0.05);
      const pos = Math.max(0, ram);
      const coil = Math.max(0, -ram);

      target.lFistCurl = 0.95;
      target.rFistCurl = 0.95;
      target.lArmDrop = -prof.ribArmDrop * THREE.MathUtils.lerp(0.9, 0.74, pos);
      target.rArmDrop = prof.ribArmDrop * THREE.MathUtils.lerp(0.9, 0.74, pos);
      // Both > 0 sweeps arms straight BACKWARD (-Z) like a torpedo jet during ram (C1-smooth through ram = 0)!
      target.lArmSwing = THREE.MathUtils.lerp(-0.55, 0.48, pos) - 0.22 * coil;
      target.rArmSwing = THREE.MathUtils.lerp(-0.55, 0.48, pos) - 0.22 * coil;
      target.lElbow = THREE.MathUtils.lerp(-0.96, -0.22, pos) - 0.22 * coil;
      target.rElbow = THREE.MathUtils.lerp(0.96, 0.22, pos) + 0.22 * coil;
      target.lLegSwing = (0.64 * pos - 0.38 * coil) * prof.legSwingScale;
      target.rLegSwing = (0.56 * pos - 0.36 * coil) * prof.legSwingScale;
      target.lKnee = 0.22 * pos + 0.68 * coil;
      target.rKnee = 0.3 * pos + 0.68 * coil;
      target.pelvisPitch = 0.18 * pos - 0.08 * coil;
      target.spinePitch = 0.38 * pos - 0.24 * coil;
      target.headPitch = 0.44 * pos - 0.28 * coil;
      target.earFlop = (0.36 * pos - 0.18 * coil) * Math.max(0.75, prof.earBounceScale);
      target.jawOpen = 0.24 * pos;
      target.tailWagX = 0.34 * pos - 0.14 * coil;
    } else if (snapshot.action === 'charge') {
      // Tense vibrating coiled crouch wind-up: weight loaded deep onto back leg, rear fist cocked, lead fist shielding chin!
      poseKey = 'charge';
      transitionDur = 0.07;
      blendProFighterGuardPose(target, time, idPhase, prof, hasWeapon, 1.0, weapon);
      const chargeVal = THREE.MathUtils.clamp(snapshot.chargeRatio ?? 0.4, 0, 1);
      const tremor = Math.sin(time * (32 + chargeVal * 26)) * 0.055 * chargeVal;
      target.lFistCurl = 1.0;
      target.rFistCurl = 1.0;
      target.lShoulderShrug = 0.14 + 0.08 * chargeVal;
      target.rShoulderShrug = 0.16 + 0.14 * chargeVal;
      target.rShoulderProtract = -0.06 - 0.22 * chargeVal;
      target.lArmDrop = -prof.ribArmDrop * 0.92;
      target.lArmSwing = -0.92;
      target.lArmSpread = -0.28;
      target.lElbow = -1.28;
      target.rArmDrop = prof.ribArmDrop * THREE.MathUtils.lerp(0.92, 0.8, chargeVal);
      target.rArmSwing = THREE.MathUtils.lerp(-0.78, -0.22, chargeVal) + tremor;
      target.rArmSpread = THREE.MathUtils.lerp(0.32, -0.14, chargeVal);
      target.rElbow = THREE.MathUtils.lerp(1.36, 1.24, chargeVal);
      target.pelvisYaw = -0.28 - 0.16 * chargeVal;
      target.pelvisPitch = 0.09 + 0.08 * chargeVal;
      target.lLegSwing = (-0.34 - 0.14 * chargeVal) * prof.legSwingScale;
      target.rLegSwing = (0.36 + 0.12 * chargeVal) * prof.legSwingScale;
      target.lKnee = 0.28 + 0.16 * chargeVal;
      target.rKnee = 0.32 + 0.3 * chargeVal;
      target.spinePitch = THREE.MathUtils.lerp(0.16, -0.08, chargeVal);
      target.spineYaw = -0.2 - 0.32 * chargeVal + tremor * 0.6;
      target.headYaw = 0.44 + 0.36 * chargeVal;
      target.headPitch = -0.07 + 0.16 * chargeVal;
      target.jawOpen = 0.14 + Math.abs(tremor) * 1.2;
      target.earFlop = -0.22 * chargeVal * Math.max(0.7, prof.earBounceScale);
      target.tailWagY = Math.sin(time * 26) * 0.25 * chargeVal * prof.tailWagScale;
    } else if (snapshot.action === 'punch') {
      const p =
        1 -
        THREE.MathUtils.clamp(snapshot.actionTimer / Math.max(0.18, rig.punchDuration), 0, 1);
      const arc = Math.sin(p * Math.PI);
      const mv = rig.activeMoveVariant;
      blendProFighterGuardPose(target, time, idPhase, prof, hasWeapon, 1.0, weapon);
      target.lFistCurl = 1.0;
      target.rFistCurl = 1.0;

      if (rig.punchVariant === 'throw') {
        // Pure sagittal 2-arm overhead slam throw (ZERO sideways wing flap!)
        poseKey = 'punch_throw';
        transitionDur = 0.042;
        const tossEnv = strikeCurve4Stage(p, 0.18, 0.42, 0.62, 0.35, 0.08);
        const pos = Math.max(0, tossEnv);
        const coil = Math.max(0, -tossEnv);
        target.lArmDrop = -prof.ribArmDrop * 0.74;
        target.rArmDrop = prof.ribArmDrop * 0.74;
        target.lArmSpread = -0.14;
        target.rArmSpread = 0.14;
        target.lArmSwing = THREE.MathUtils.lerp(-1.95, -1.16, pos) - 0.38 * coil;
        target.rArmSwing = THREE.MathUtils.lerp(-1.95, -1.16, pos) - 0.38 * coil;
        target.lElbow = THREE.MathUtils.lerp(-0.45, -0.12, pos);
        target.rElbow = THREE.MathUtils.lerp(0.45, 0.12, pos);
        target.lWristFlex = -0.32 * pos;
        target.rWristFlex = 0.32 * pos;
        const releaseT = THREE.MathUtils.smoothstep(p, 0.32, 0.46);
        target.lFistCurl = THREE.MathUtils.lerp(0.95, 0.05, releaseT);
        target.rFistCurl = THREE.MathUtils.lerp(0.95, 0.05, releaseT);
        target.pelvisYaw = 0;
        target.spineYaw = 0;
        target.headYaw = 0;
        target.lLegSwing = -0.44 * pos * prof.legSwingScale;
        target.rLegSwing = 0.4 * pos * prof.legSwingScale;
        target.lKnee = 0.28 + 0.1 * pos;
        target.rAnkle = 0.24 * pos;
        target.spinePitch = 0.32 * pos - 0.22 * coil;
      } else if (weapon === 'pan' || weapon === 'mallet') {
        poseKey = getWeaponPoseKey(weapon, mv);
        transitionDur = 0.044;
        if (mv === 1) {
          // Variant 1: Kinetic-chain horizontal chest-level sweeping bonk through +Z
          const hipSweep = strikeCurve4Stage(p, 0.18, 0.42, 0.64, 0.55, 0.08);
          const armSweep = strikeCurve4Stage(p, 0.22, 0.46, 0.68, 0.62, 0.1);
          const pos = Math.max(0, armSweep);
          const coil = Math.max(0, -armSweep);
          target.rArmDrop = prof.ribArmDrop * 0.76;
          target.rArmSwing = -1.36;
          target.rArmSpread = THREE.MathUtils.lerp(0.04, 0.24, pos) - 0.46 * coil;
          target.rElbow = THREE.MathUtils.lerp(0.72, 0.18, pos);
          target.rWristFlex = armSweep * 0.24;
          target.lArmDrop = -prof.ribArmDrop * (weapon === 'mallet' ? 0.76 : 0.92);
          target.lArmSwing = weapon === 'mallet' ? -1.32 : -0.88;
          target.lArmSpread = weapon === 'mallet' ? THREE.MathUtils.lerp(-0.2, 0.14, pos) - 0.34 * coil : -0.28;
          target.lElbow = weapon === 'mallet' ? -0.45 : -1.28;
          target.pelvisYaw = pos * 0.18 - coil * 0.3;
          target.spineYaw = pos * 0.24 - coil * 0.42;
          target.headYaw = -(pos * 0.2 - coil * 0.34);
          target.lLegSwing = (-0.34 - 0.16 * Math.max(0, hipSweep)) * prof.legSwingScale;
          target.rLegSwing = (0.36 + 0.14 * Math.max(0, hipSweep)) * prof.legSwingScale;
          target.weaponRotX = 0.86 * pos - 0.26 * coil;
          target.weaponRotY = 0.16 * pos - 0.34 * coil;
        } else {
          // Variant 0 / Variant 2: C1-continuous high overhead coil -> ground-shattering bonk slam -> weapon guard!
          let armPitch = -0.88;
          let slamAmt = 0;
          let coilAmt = 0;
          if (p < 0.26) {
            coilAmt = smoothStep01(p / 0.26);
            armPitch = THREE.MathUtils.lerp(-0.88, -2.06, coilAmt);
          } else if (p < 0.54) {
            const whip = whipOutS((p - 0.26) / 0.28);
            coilAmt = 1 - whip;
            slamAmt = whip;
            armPitch = THREE.MathUtils.lerp(-2.06, -1.04, whip);
          } else if (p < 0.72) {
            slamAmt = 1;
            armPitch = -1.04;
          } else {
            const rec = smoothStep01((p - 0.72) / 0.28);
            slamAmt = 1 - rec;
            armPitch = THREE.MathUtils.lerp(-1.04, -0.86, rec);
          }
          const twoHand = weapon === 'mallet' || mv === 2;
          target.rArmDrop = prof.ribArmDrop * 0.78;
          target.rArmSwing = armPitch;
          target.rArmSpread = twoHand ? 0.16 : 0.08;
          target.rElbow = THREE.MathUtils.lerp(0.84, 0.2, slamAmt);
          target.rWristFlex = 0.28 * slamAmt - 0.2 * coilAmt;
          target.lArmDrop = -prof.ribArmDrop * (twoHand ? 0.78 : 0.92);
          target.lArmSwing = twoHand ? armPitch : -0.88;
          target.lArmSpread = twoHand ? -0.16 : -0.28;
          target.lElbow = twoHand ? -target.rElbow : -1.28;
          target.pelvisYaw = twoHand ? 0 : 0.12 * slamAmt - 0.2 * coilAmt;
          target.spineYaw = twoHand ? 0 : 0.14 * slamAmt - 0.24 * coilAmt;
          target.headYaw = twoHand ? 0 : -0.18 * slamAmt + 0.26 * coilAmt;
          target.lLegSwing = (-0.34 - 0.1 * slamAmt) * prof.legSwingScale;
          target.rLegSwing = (0.36 + 0.08 * slamAmt) * prof.legSwingScale;
          target.lKnee = 0.28 + 0.12 * slamAmt + 0.14 * coilAmt;
          target.spinePitch = 0.16 - 0.34 * coilAmt + 0.22 * slamAmt;
          target.weaponRotX = -0.32 * coilAmt + 0.92 * slamAmt;
        }
      } else if (weapon === 'bat' || weapon === 'nunchucks') {
        poseKey = getWeaponPoseKey(weapon, mv);
        transitionDur = 0.044;
        const armSweep = strikeCurve4Stage(p, 0.22, 0.46, 0.68, 0.74, 0.11);
        const pos = Math.max(0, armSweep);
        const coil = Math.max(0, -armSweep);
        if (mv === 1) {
          // Variant 1: Reverse backhand left-to-right whip sweeping cleanly through +Z!
          target.rArmDrop = prof.ribArmDrop * 0.76;
          target.rArmSwing = -1.34;
          target.rArmSpread = THREE.MathUtils.lerp(0.12, -0.24, pos) + 0.34 * coil;
          target.rElbow = THREE.MathUtils.lerp(0.72, 0.2, pos);
          target.rWristFlex = -armSweep * 0.24;
          target.lArmDrop = -prof.ribArmDrop * 0.92;
          target.lArmSwing = -0.86;
          target.lElbow = -1.28;
          target.pelvisYaw = -pos * 0.18 + coil * 0.28;
          target.spineYaw = -pos * 0.24 + coil * 0.4;
          target.headYaw = pos * 0.22 - coil * 0.34;
          target.weaponRotX = 0.88 * pos - 0.24 * coil;
          target.weaponRotY = -0.18 * pos + 0.32 * coil;
          target.weaponRotZ = weapon === 'nunchucks' ? -Math.sin(p * Math.PI * 4) * 0.9 : 0.32 * pos;
        } else if (mv === 2) {
          // Variant 2: C1-continuous 2-hand overhead grand-slam finisher!
          let armPitch = -0.88;
          let slamAmt = 0;
          let coilAmt = 0;
          if (p < 0.26) {
            coilAmt = smoothStep01(p / 0.26);
            armPitch = THREE.MathUtils.lerp(-0.88, -2.06, coilAmt);
          } else if (p < 0.54) {
            const whip = whipOutS((p - 0.26) / 0.28);
            coilAmt = 1 - whip;
            slamAmt = whip;
            armPitch = THREE.MathUtils.lerp(-2.06, -1.04, whip);
          } else if (p < 0.72) {
            slamAmt = 1;
            armPitch = -1.04;
          } else {
            const rec = smoothStep01((p - 0.72) / 0.28);
            slamAmt = 1 - rec;
            armPitch = THREE.MathUtils.lerp(-1.04, -0.86, rec);
          }
          target.rArmDrop = prof.ribArmDrop * 0.78;
          target.rArmSwing = armPitch;
          target.rArmSpread = 0.16;
          target.rElbow = THREE.MathUtils.lerp(0.82, 0.2, slamAmt);
          target.rWristFlex = 0.28 * slamAmt - 0.18 * coilAmt;
          target.lArmDrop = -prof.ribArmDrop * 0.78;
          target.lArmSwing = armPitch;
          target.lArmSpread = -0.16;
          target.lElbow = -target.rElbow;
          target.pelvisYaw = 0.1 * slamAmt - 0.18 * coilAmt;
          target.spineYaw = 0.14 * slamAmt - 0.2 * coilAmt;
          target.headYaw = -0.16 * slamAmt + 0.24 * coilAmt;
          target.spinePitch = 0.16 - 0.34 * coilAmt + 0.22 * slamAmt;
          target.weaponRotX = -0.32 * coilAmt + 0.94 * slamAmt;
          target.weaponRotZ = weapon === 'nunchucks' ? Math.sin(p * Math.PI * 5) * 0.95 : -0.14;
        } else {
          // Variant 0: Classic forehand homerun sweep driving barrel straight across +Z!
          target.rArmDrop = prof.ribArmDrop * 0.76;
          target.rArmSwing = -1.36;
          target.rArmSpread = THREE.MathUtils.lerp(0.06, 0.24, pos) - 0.48 * coil;
          target.rElbow = THREE.MathUtils.lerp(0.74, 0.2, pos);
          target.rWristFlex = armSweep * 0.24;
          target.lArmDrop = -prof.ribArmDrop * (weapon === 'bat' ? 0.78 : 0.92);
          target.lArmSwing = weapon === 'bat' ? -1.32 : -0.86;
          target.lArmSpread = weapon === 'bat' ? THREE.MathUtils.lerp(-0.18, 0.14, pos) - 0.36 * coil : -0.28;
          target.lElbow = weapon === 'bat' ? -0.46 : -1.28;
          target.pelvisYaw = pos * 0.18 - coil * 0.32;
          target.spineYaw = pos * 0.24 - coil * 0.44;
          target.headYaw = -(pos * 0.22 - coil * 0.36);
          target.weaponRotX = 0.88 * pos - 0.24 * coil;
          target.weaponRotY = 0.18 * pos - 0.34 * coil;
          target.weaponRotZ = weapon === 'nunchucks' ? Math.sin(p * Math.PI * 4) * 0.9 : -0.32 * pos;
        }
        target.lLegSwing = (-0.34 - 0.14 * arc) * prof.legSwingScale;
        target.rLegSwing = (0.36 + 0.1 * arc) * prof.legSwingScale;
        target.rAnkle = 0.14 + 0.16 * arc;
      } else if (weapon === 'shovel') {
        poseKey = getWeaponPoseKey('shovel', mv);
        transitionDur = 0.045;
        const scoop = strikeCurve4Stage(p, 0.24, 0.48, 0.72, 0.65, 0.1);
        const pos = Math.max(0, scoop);
        const coil = Math.max(0, -scoop);
        const lateLift = THREE.MathUtils.smoothstep(p, 0.48, 0.74) * (1 - THREE.MathUtils.smoothstep(p, 0.78, 1.0));
        target.rArmDrop = prof.ribArmDrop * 0.84;
        target.lArmDrop = -prof.ribArmDrop * 0.84;
        target.rArmSpread = 0.18;
        target.lArmSpread = -0.18;
        target.rArmSwing = THREE.MathUtils.lerp(-0.92, -1.36, pos) - 0.28 * lateLift + 0.3 * coil;
        target.lArmSwing = target.rArmSwing;
        target.rElbow = THREE.MathUtils.lerp(0.64, 0.22, pos);
        target.lElbow = -target.rElbow;
        target.pelvisYaw = 0;
        target.spineYaw = mv === 1 ? 0.22 * arc : 0;
        target.headYaw = mv === 1 ? -0.18 * arc : 0;
        target.lLegSwing = (-0.34 - 0.12 * arc) * prof.legSwingScale;
        target.rLegSwing = (0.36 + 0.08 * arc) * prof.legSwingScale;
        target.spinePitch = 0.28 * coil + 0.1 * pos - 0.18 * lateLift;
        target.weaponRotX = 0.78 * coil + 0.44 * pos - 0.22 * lateLift;
      } else if (weapon === 'taser') {
        // Dedicated high-voltage Stun-Gun Lunge Thrust aimed dead-ahead along +Z with 48 Hz electric discharge!
        poseKey = getWeaponPoseKey('taser', mv);
        transitionDur = 0.036;
        const thrust = strikeCurve4Stage(p, 0.12, 0.3, 0.64, 0.24, 0.06);
        const pos = Math.max(0, thrust);
        const coil = Math.max(0, -thrust);
        const buzz = Math.sin(p * 48) * pos;
        target.rShoulderProtract = 0.24 * pos - 0.1 * coil;
        target.rArmDrop = prof.ribArmDrop * 0.92;
        target.rArmSwing = THREE.MathUtils.lerp(-0.96, -1.24, pos) + 0.18 * coil;
        target.rArmSpread = 0.02;
        target.rElbow = THREE.MathUtils.lerp(0.66, 0.26, pos);
        target.lArmDrop = -prof.ribArmDrop * 0.94;
        target.lArmSwing = -0.88;
        target.lArmSpread = -0.32;
        target.lElbow = -1.32;
        target.pelvisYaw = 0.05 * pos - 0.08 * coil;
        target.spineYaw = -0.05 * pos - 0.08 * coil;
        target.headYaw = 0;
        target.lLegSwing = (-0.28 - 0.16 * pos) * prof.legSwingScale;
        target.rLegSwing = (0.3 + 0.14 * pos) * prof.legSwingScale;
        target.lKnee = 0.28 + 0.12 * pos;
        target.rAnkle = 0.16 + 0.16 * pos;
        target.spinePitch = 0.08 + 0.08 * pos - 0.06 * coil;
        target.weaponRotX = -0.22 * pos + buzz * 0.03;
        target.weaponRotZ = buzz * 0.09;
      } else if (weapon === 'freeze' || weapon === 'plunger' || weapon === 'leaf_blower') {
        // Squared-up forward ranged firing stance matching horizontal +Z projectile spawns 1:1 with crisp recoil kickback!
        poseKey = getWeaponPoseKey(weapon, mv);
        transitionDur = 0.038;
        const recoil = strikeCurve4Stage(p, 0.06, 0.22, 0.5, 0.05, 0.12) * (mv === 2 ? 1.22 : 1.0);
        const pos = Math.max(0, recoil);
        const twoHandRanged = weapon === 'plunger' || weapon === 'leaf_blower';
        target.rArmDrop = prof.ribArmDrop * 0.92;
        target.rArmSwing = -1.06 + 0.1 * pos;
        target.rArmSpread = 0.02;
        target.rElbow = 0.5 + 0.14 * pos;
        target.lArmDrop = -prof.ribArmDrop * (twoHandRanged ? 0.86 : 0.92);
        target.lArmSwing = twoHandRanged ? -1.18 + 0.08 * pos : -0.9;
        target.lArmSpread = twoHandRanged ? -0.36 : -0.26;
        target.lElbow = twoHandRanged ? -0.62 - 0.12 * pos : -1.26;
        target.pelvisYaw = -0.04;
        target.spineYaw = 0.04;
        target.headYaw = 0;
        target.lLegSwing = (-0.24 - 0.06 * pos) * prof.legSwingScale;
        target.rLegSwing = (0.26 + 0.08 * pos) * prof.legSwingScale;
        target.spinePitch = 0.1 - 0.12 * pos;
        target.weaponRotX = -0.14 * pos;
      } else if (rig.punchVariant === 'uppercut') {
        // Barehand Combo Hit 3 (moveVariant: 2): DEEP SQUAT COIL -> EXPLOSIVE SKYWARD UPPERCUT -> PRO-FIGHTER GUARD!
        poseKey = 'punch_uppercut';
        transitionDur = 0.042;
        const gSnap = resetCustomSkeletalState(SCRATCH_GUARD_SKEL, rig.animal);
        blendProFighterGuardPose(gSnap, time, idPhase, prof, false, 1.0);

        if (p < 0.2) {
          const u = easeInQuad(p / 0.2);
          target.pelvisYaw = THREE.MathUtils.lerp(gSnap.pelvisYaw, -0.38, u);
          target.pelvisPitch = THREE.MathUtils.lerp(gSnap.pelvisPitch, 0.16, u);
          target.spineYaw = THREE.MathUtils.lerp(gSnap.spineYaw, -0.44, u);
          target.spinePitch = THREE.MathUtils.lerp(gSnap.spinePitch, 0.32, u);
          target.headYaw = THREE.MathUtils.lerp(gSnap.headYaw, 0.68, u);
          target.headPitch = THREE.MathUtils.lerp(gSnap.headPitch, 0.06, u);
          target.rArmDrop = THREE.MathUtils.lerp(gSnap.rArmDrop, prof.ribArmDrop * 0.96, u);
          target.rArmSwing = THREE.MathUtils.lerp(gSnap.rArmSwing, -0.28, u);
          target.rArmSpread = THREE.MathUtils.lerp(gSnap.rArmSpread, 0.16, u);
          target.rElbow = THREE.MathUtils.lerp(gSnap.rElbow, 1.26, u);
          target.lArmDrop = -prof.ribArmDrop * 0.94;
          target.lArmSwing = THREE.MathUtils.lerp(gSnap.lArmSwing, -0.92, u);
          target.lArmSpread = THREE.MathUtils.lerp(gSnap.lArmSpread, -0.34, u);
          target.lElbow = THREE.MathUtils.lerp(gSnap.lElbow, -1.36, u);
          target.lLegSwing = THREE.MathUtils.lerp(gSnap.lLegSwing, -0.44 * prof.legSwingScale, u);
          target.rLegSwing = THREE.MathUtils.lerp(gSnap.rLegSwing, 0.3 * prof.legSwingScale, u);
          target.lKnee = THREE.MathUtils.lerp(gSnap.lKnee, 0.72, u);
          target.rKnee = THREE.MathUtils.lerp(gSnap.rKnee, 0.7, u);
        } else if (p < 0.66) {
          const u = (p - 0.2) / 0.46;
          const launch = whipOutS(Math.min(1, u / 0.52));
          target.rShoulderShrug = THREE.MathUtils.lerp(0.14, 0.28, launch);
          target.rShoulderProtract = THREE.MathUtils.lerp(-0.06, 0.3, launch);
          target.rArmDrop = THREE.MathUtils.lerp(prof.ribArmDrop * 0.96, prof.ribArmDrop * 0.7, launch);
          target.rArmSwing = THREE.MathUtils.lerp(-0.28, -2.14, launch);
          target.rArmSpread = THREE.MathUtils.lerp(0.16, 0.28, launch);
          target.rElbow = THREE.MathUtils.lerp(1.26, 0.62, launch);
          target.rWristFlex = THREE.MathUtils.lerp(0.1, 0.24, launch);
          // Lead left fist stays glued to left temple in tight boxing guard!
          target.lArmDrop = -prof.ribArmDrop * 0.95;
          target.lArmSwing = THREE.MathUtils.lerp(-0.92, -0.96, launch);
          target.lArmSpread = -0.36;
          target.lElbow = -1.38;
          target.pelvisYaw = THREE.MathUtils.lerp(-0.38, 0.28, launch);
          target.pelvisPitch = THREE.MathUtils.lerp(0.16, -0.06, launch);
          target.spinePitch = THREE.MathUtils.lerp(0.32, -0.24, launch);
          target.spineYaw = THREE.MathUtils.lerp(-0.44, 0.44, launch);
          target.headYaw = THREE.MathUtils.lerp(0.68, -0.62, launch);
          target.headPitch = THREE.MathUtils.lerp(0.06, -0.26, launch);
          target.lLegSwing = -0.46 * prof.legSwingScale;
          target.rLegSwing = THREE.MathUtils.lerp(0.3, 0.4, launch) * prof.legSwingScale;
          target.lKnee = THREE.MathUtils.lerp(0.72, 0.08, launch);
          target.rKnee = THREE.MathUtils.lerp(0.7, 0.12, launch);
          target.lAnkle = 0.22 * launch;
          target.rAnkle = 0.26 * launch;
        } else {
          // Cushioned squat absorb -> snaps directly into Orthodox Pro-Fighter Guard!
          const u = easeInOutCubic((p - 0.66) / 0.34);
          const absorb = Math.sin(u * Math.PI);
          target.rShoulderShrug = THREE.MathUtils.lerp(0.28, gSnap.rShoulderShrug, u);
          target.rShoulderProtract = THREE.MathUtils.lerp(0.3, gSnap.rShoulderProtract, u);
          target.rArmDrop = THREE.MathUtils.lerp(prof.ribArmDrop * 0.7, gSnap.rArmDrop, u);
          target.rArmSwing = THREE.MathUtils.lerp(-2.14, gSnap.rArmSwing, u);
          target.rArmSpread = THREE.MathUtils.lerp(0.28, gSnap.rArmSpread, u);
          target.rElbow = THREE.MathUtils.lerp(0.62, gSnap.rElbow, u);
          target.rWristFlex = THREE.MathUtils.lerp(0.24, gSnap.rWristFlex, u);
          target.lArmDrop = THREE.MathUtils.lerp(-prof.ribArmDrop * 0.95, gSnap.lArmDrop, u);
          target.lArmSwing = THREE.MathUtils.lerp(-0.96, gSnap.lArmSwing, u);
          target.lArmSpread = THREE.MathUtils.lerp(-0.36, gSnap.lArmSpread, u);
          target.lElbow = THREE.MathUtils.lerp(-1.38, gSnap.lElbow, u);
          target.pelvisYaw = THREE.MathUtils.lerp(0.28, gSnap.pelvisYaw, u);
          target.pelvisPitch = THREE.MathUtils.lerp(-0.06, gSnap.pelvisPitch, u) + 0.04 * absorb;
          target.spinePitch = THREE.MathUtils.lerp(-0.24, gSnap.spinePitch, u) + 0.1 * absorb;
          target.spineYaw = THREE.MathUtils.lerp(0.44, gSnap.spineYaw, u);
          target.headYaw = THREE.MathUtils.lerp(-0.62, gSnap.headYaw, u);
          target.headPitch = THREE.MathUtils.lerp(-0.26, gSnap.headPitch, u);
          target.lLegSwing = THREE.MathUtils.lerp(-0.46 * prof.legSwingScale, gSnap.lLegSwing, u);
          target.rLegSwing = THREE.MathUtils.lerp(0.4 * prof.legSwingScale, gSnap.rLegSwing, u);
          target.lKnee = THREE.MathUtils.lerp(0.08, gSnap.lKnee, u) + 0.22 * absorb;
          target.rKnee = THREE.MathUtils.lerp(0.12, gSnap.rKnee, u) + 0.22 * absorb;
          target.lAnkle = THREE.MathUtils.lerp(0.22, 0, u);
          target.rAnkle = THREE.MathUtils.lerp(0.26, gSnap.rAnkle, u);
        }
      } else if (rig.punchVariant === 'haymaker') {
        // Heavy Charged Knockout Smash: tense coiled wind-up -> thunderous lunging right overhand smash -> Guard!
        poseKey = 'punch_haymaker';
        transitionDur = 0.042;
        const hipSmash = strikeCurve4Stage(p, 0.15, 0.34, 0.64, 0.38, 0.08);
        const torsoSmash = strikeCurve4Stage(p, 0.18, 0.38, 0.66, 0.42, 0.09);
        const armSmash = strikeCurve4Stage(p, 0.2, 0.42, 0.68, 0.45, 0.1);
        const pos = Math.max(0, armSmash);
        const coil = Math.max(0, -armSmash);
        const posTorso = Math.max(0, torsoSmash);
        const coilTorso = Math.max(0, -torsoSmash);

        target.rShoulderProtract = THREE.MathUtils.lerp(-0.06, 0.36, pos) - 0.22 * coil;
        target.rShoulderShrug = THREE.MathUtils.lerp(0.14, 0.22, pos);
        target.rArmDrop = THREE.MathUtils.lerp(prof.ribArmDrop * 0.92, prof.ribArmDrop * 0.78, pos);
        target.rArmSwing = THREE.MathUtils.lerp(-0.78, -1.62, pos) + 0.48 * coil;
        target.rArmSpread = THREE.MathUtils.lerp(0.34, 0.14, pos) - 0.26 * coil;
        target.rElbow = THREE.MathUtils.lerp(1.38, 0.06, pos);
        target.rWristFlex = THREE.MathUtils.lerp(0.1, 0.28, pos);
        target.lArmDrop = -prof.ribArmDrop * 0.95;
        target.lArmSwing = THREE.MathUtils.lerp(-0.9, -0.82, pos);
        target.lArmSpread = -0.34;
        target.lElbow = -1.34;
        target.pelvisYaw = THREE.MathUtils.lerp(-0.28, 0.32, Math.max(0, hipSmash)) - 0.16 * Math.max(0, -hipSmash);
        target.spineYaw = THREE.MathUtils.lerp(-0.2, 0.48, posTorso) - 0.22 * coilTorso;
        target.spinePitch = 0.16 + 0.16 * pos - 0.12 * coil;
        target.headYaw = THREE.MathUtils.lerp(0.44, -0.68, posTorso) + 0.24 * coilTorso;
        target.lLegSwing = (-0.34 - 0.24 * pos - 0.1 * coil) * prof.legSwingScale;
        target.rLegSwing = (0.36 + 0.18 * pos + 0.14 * coil) * prof.legSwingScale;
        target.lKnee = 0.28 + 0.12 * pos + 0.16 * coil;
        target.rKnee = 0.32 - 0.14 * pos + 0.22 * coil;
        target.rAnkle = 0.14 + 0.18 * pos;
      } else if (rig.punchVariant === 'hook') {
        // Barehand Combo Hit 2 (moveVariant: 1): HEAVY ROTATIONAL RIGHT POWER CROSS -> PRO-FIGHTER GUARD!
        poseKey = 'punch_cross';
        transitionDur = 0.044;
        const hipCross = strikeCurve4Stage(p, 0.1, 0.33, 0.62, 0.22, 0.05);
        const torsoCross = strikeCurve4Stage(p, 0.12, 0.36, 0.64, 0.24, 0.06);
        const armCross = strikeCurve4Stage(p, 0.13, 0.39, 0.66, 0.22, 0.06);
        const pos = Math.max(0, armCross);
        const coil = Math.max(0, -armCross);
        const posTorso = Math.max(0, torsoCross);
        const coilTorso = Math.max(0, -torsoCross);

        target.rShoulderProtract = THREE.MathUtils.lerp(-0.06, 0.24, pos) - 0.14 * coil;
        target.rShoulderShrug = THREE.MathUtils.lerp(0.14, 0.18, pos);
        target.rArmDrop = THREE.MathUtils.lerp(prof.ribArmDrop * 0.95, prof.ribArmDrop * 0.72, pos);
        target.rArmSwing = THREE.MathUtils.lerp(-0.78, -1.58, pos) + 0.24 * coil;
        target.rArmSpread = THREE.MathUtils.lerp(0.34, -0.02, pos) - 0.16 * coil;
        target.rElbow = THREE.MathUtils.lerp(1.38, 0.05, pos);
        target.rWristFlex = THREE.MathUtils.lerp(0.1, 0.22, pos);
        // Lead left fist stays tucked tight at left jawline!
        target.lArmDrop = -prof.ribArmDrop * 0.95;
        target.lArmSwing = THREE.MathUtils.lerp(-0.9, -0.84, pos);
        target.lArmSpread = THREE.MathUtils.lerp(-0.22, -0.36, pos);
        target.lElbow = THREE.MathUtils.lerp(-1.26, -1.38, pos);
        target.pelvisYaw = THREE.MathUtils.lerp(-0.28, 0.14, Math.max(0, hipCross)) - 0.1 * Math.max(0, -hipCross);
        target.spineYaw = THREE.MathUtils.lerp(-0.2, 0.18, posTorso) - 0.14 * coilTorso;
        target.spinePitch = 0.16 + 0.1 * pos - 0.05 * coil;
        target.headYaw = THREE.MathUtils.lerp(0.44, -0.44, posTorso) + 0.16 * coilTorso;
        target.lLegSwing = (-0.34 - 0.18 * pos - 0.06 * coil) * prof.legSwingScale;
        target.rLegSwing = (0.36 + 0.14 * pos + 0.1 * coil) * prof.legSwingScale;
        target.lKnee = 0.28 + 0.1 * pos + 0.1 * coil;
        target.rKnee = 0.32 - 0.14 * pos + 0.16 * coil;
        target.rLegYaw = THREE.MathUtils.lerp(0.18, -0.22, pos);
        target.rAnkle = 0.14 + 0.16 * pos;
      } else {
        // Barehand Combo Hit 1 (moveVariant: 0): RAZOR COBRA BOXING JAB (kinetic chain + locked Kime + tight cheek guard)!
        const isLeft = snapshot.punchHand === 'left' && !hasWeapon;
        poseKey = isLeft ? 'punch_jab_l' : 'punch_jab_r';
        transitionDur = 0.042;
        const hipSnap = strikeCurve4Stage(p, 0.06, 0.27, 0.62, 0.1, 0.04);
        const torsoSnap = strikeCurve4Stage(p, 0.08, 0.3, 0.64, 0.12, 0.05);
        const armSnap = strikeCurve4Stage(p, 0.09, 0.33, 0.66, 0.14, 0.05);
        const pos = Math.max(0, armSnap);
        const coil = Math.max(0, -armSnap);
        const posTorso = Math.max(0, torsoSnap);

        if (isLeft) {
          target.lShoulderProtract = THREE.MathUtils.lerp(0.16, 0.22, pos) - 0.08 * coil;
          target.lShoulderShrug = THREE.MathUtils.lerp(0.12, 0.16, pos);
          target.lArmDrop = THREE.MathUtils.lerp(-prof.ribArmDrop * 0.92, -prof.ribArmDrop * 0.72, pos);
          target.lArmSwing = THREE.MathUtils.lerp(-0.9, -1.56, pos) + 0.18 * coil;
          target.lArmSpread = THREE.MathUtils.lerp(-0.22, 0.02, pos);
          target.lElbow = THREE.MathUtils.lerp(-1.26, -0.05, pos);
          target.lWristFlex = THREE.MathUtils.lerp(-0.1, -0.2, pos);
          target.rArmDrop = prof.ribArmDrop * 0.96;
          target.rArmSwing = -0.82;
          target.rArmSpread = 0.36;
          target.rElbow = 1.4;
          target.pelvisYaw = THREE.MathUtils.lerp(-0.28, -0.14, Math.max(0, hipSnap)) - 0.06 * Math.max(0, -hipSnap);
          target.spineYaw = THREE.MathUtils.lerp(-0.2, -0.16, posTorso) - 0.08 * Math.max(0, -torsoSnap);
          target.headYaw = THREE.MathUtils.lerp(0.44, 0.38, posTorso);
          target.lLegSwing = (-0.34 - 0.16 * pos) * prof.legSwingScale;
          target.rLegSwing = (0.36 + 0.1 * pos) * prof.legSwingScale;
          target.lKnee = 0.28 + 0.08 * pos;
          target.rKnee = 0.32 - 0.12 * pos;
          target.rAnkle = 0.14 + 0.14 * pos;
        } else {
          target.rShoulderProtract = THREE.MathUtils.lerp(-0.06, 0.22, pos);
          target.rShoulderShrug = THREE.MathUtils.lerp(0.14, 0.18, pos);
          target.rArmDrop = THREE.MathUtils.lerp(prof.ribArmDrop * 0.95, prof.ribArmDrop * 0.72, pos);
          target.rArmSwing = THREE.MathUtils.lerp(-0.78, -1.56, pos) + 0.18 * coil;
          target.rArmSpread = THREE.MathUtils.lerp(0.34, -0.02, pos);
          target.rElbow = THREE.MathUtils.lerp(1.38, 0.05, pos);
          target.rWristFlex = THREE.MathUtils.lerp(0.1, 0.2, pos);
          target.lArmDrop = -prof.ribArmDrop * 0.95;
          target.lArmSwing = -0.86;
          target.lArmSpread = -0.34;
          target.lElbow = -1.36;
          target.pelvisYaw = THREE.MathUtils.lerp(-0.28, 0.12, Math.max(0, hipSnap));
          target.spineYaw = THREE.MathUtils.lerp(-0.2, 0.16, posTorso);
          target.headYaw = THREE.MathUtils.lerp(0.44, -0.38, posTorso);
          target.lLegSwing = (-0.34 - 0.12 * pos) * prof.legSwingScale;
          target.rLegSwing = (0.36 + 0.1 * pos) * prof.legSwingScale;
          target.lKnee = 0.28 + 0.08 * pos;
          target.rKnee = 0.32 - 0.12 * pos;
          target.rAnkle = 0.14 + 0.14 * pos;
        }
        target.spinePitch = 0.16 + 0.08 * posTorso;
      }
      target.jawOpen = 0.3 * arc;
      target.earFlop = 0.22 * arc * Math.max(0.7, prof.earBounceScale);
      target.tailWagY =
        (snapshot.punchHand === 'left' ? 0.62 : -0.62) *
        arc *
        prof.tailWagScale *
        prof.tailWhipBoost;
    } else if (isUltActive) {
      // 6 Distinct Species-Tailored Signature Heroic Ultimate Performances!
      poseKey = SPECIES_ULT_POSE_KEYS[rig.animal];
      transitionDur = 0.065;
      switch (rig.animal) {
        case 'croc': {
          // Death-Roll Swamp Cyclone: low predatory crouch, claws spread wide, violent alligator tail lash!
          target.lArmDrop = -prof.ribArmDrop * 0.38;
          target.rArmDrop = prof.ribArmDrop * 0.38;
          target.lArmSwing = -0.46;
          target.rArmSwing = -0.46;
          target.lElbow = -0.38;
          target.rElbow = 0.38;
          target.lLegSpread = 0.24;
          target.rLegSpread = -0.24;
          target.lKnee = 0.32;
          target.rKnee = 0.32;
          target.spinePitch = 0.22;
          target.headPitch = -0.2;
          target.tailWagY = Math.sin(time * 25) * 0.85 * prof.tailWagScale * prof.tailWhipBoost;
          target.tailWagX = 0.24;
          break;
        }
        case 'otter': {
          // Kung-Fu River Whirlpool: agile spinning kung-fu palm strikes + undulating otter rudder tail!
          const palmWave = Math.sin(time * 20);
          target.lArmDrop = -prof.ribArmDrop * 0.52 + palmWave * 0.1;
          target.rArmDrop = prof.ribArmDrop * 0.52 + palmWave * 0.1;
          target.lArmSwing = -1.16 + palmWave * 0.32;
          target.rArmSwing = -1.16 - palmWave * 0.32;
          target.lElbow = -0.45;
          target.rElbow = 0.45;
          target.lWristFlex = 0.35;
          target.rWristFlex = -0.35;
          target.lLegSpread = 0.2;
          target.rLegSpread = -0.2;
          target.lKnee = 0.28;
          target.rKnee = 0.28;
          target.spinePitch = 0.08;
          target.headPitch = -0.16;
          target.tailWagY = Math.sin(time * 22) * 0.78 * prof.tailWagScale * prof.tailWhipBoost;
          target.tailWagX = 0.2;
          break;
        }
        case 'dino': {
          // Jurassic Primal Roar: heavy theropod power-stomp + chest puffed + skyward earth-shaking bellow!
          const vib = Math.sin(time * 40) * 0.065;
          target.lArmDrop = -prof.ribArmDrop * 0.72;
          target.rArmDrop = prof.ribArmDrop * 0.72;
          target.lArmSwing = -0.52;
          target.rArmSwing = -0.52;
          target.lElbow = -1.04;
          target.rElbow = 1.04;
          target.lLegSpread = 0.22;
          target.rLegSpread = -0.22;
          target.spinePitch = -0.22 + vib;
          target.headPitch = -0.5 + vib * 1.35;
          target.tailWagY = Math.sin(time * 18) * 0.68 * prof.tailWagScale * prof.tailWhipBoost;
          target.tailWagX = 0.36;
          if (isMoving) {
            const gait = evaluateFourPhaseGait(rig.walkPhase, 0.95, false, prof, false);
            target.lLegSwing = gait.lLegSwing * 0.85;
            target.rLegSwing = gait.rLegSwing * 0.85;
            target.lKnee = gait.lKnee;
            target.rKnee = gait.rKnee;
          }
          break;
        }
        case 'husky': {
          // Siberian Blizzard Wolf Howl: majestic chest-out howl to the aurora sky, ears swept back!
          const vib = Math.sin(time * 36) * 0.055;
          target.lShoulderShrug = 0.16;
          target.rShoulderShrug = 0.16;
          target.lArmDrop = -prof.ribArmDrop * 0.64;
          target.rArmDrop = prof.ribArmDrop * 0.64;
          target.lArmSwing = 0.24;
          target.rArmSwing = 0.24;
          target.lElbow = -0.68;
          target.rElbow = 0.68;
          target.lLegSpread = 0.18;
          target.rLegSpread = -0.18;
          target.spinePitch = -0.28 + vib;
          target.headPitch = -0.52 + vib * 1.25;
          target.earFlop = -0.32 * Math.max(0.7, prof.earBounceScale);
          target.jawOpen = 0.46;
          target.tailWagY = Math.sin(time * 19) * 0.62 * prof.tailWagScale * prof.tailWhipBoost;
          target.tailWagX = 0.34;
          if (isMoving) {
            const gait = evaluateFourPhaseGait(rig.walkPhase, 0.95, true, prof, true);
            target.lLegSwing = gait.lLegSwing * 0.8;
            target.rLegSwing = gait.rLegSwing * 0.8;
            target.lKnee = gait.lKnee;
            target.rKnee = gait.rKnee;
          }
          break;
        }
        case 'golden':
        case 'corgi':
        default: {
          // Royal Torpedo Dash / Golden Super-Bound: high-speed 90°-elbow bounding charge!
          const rushPhase = time * 21;
          const gait = evaluateFourPhaseGait(rushPhase, 1.08, true, prof, false);
          target.lFistCurl = 0.95;
          target.rFistCurl = 0.95;
          target.lArmDrop = -prof.ribArmDrop * 0.88;
          target.rArmDrop = prof.ribArmDrop * 0.88;
          target.lArmSpread = -0.16;
          target.rArmSpread = 0.16;
          target.lArmSwing = gait.lArmSwing;
          target.rArmSwing = gait.rArmSwing;
          target.lElbow = gait.lElbow;
          target.rElbow = gait.rElbow;
          target.lLegSwing = gait.lLegSwing;
          target.rLegSwing = gait.rLegSwing;
          target.lKnee = gait.lKnee;
          target.rKnee = gait.rKnee;
          target.lAnkle = gait.lAnkle;
          target.rAnkle = gait.rAnkle;
          target.pelvisYaw = gait.pelvisYaw;
          target.spinePitch = 0.3;
          target.spineYaw = gait.spineYaw;
          target.headPitch = -0.24;
          target.earFlop = -0.32 * Math.max(0.8, prof.earBounceScale);
          target.jawOpen = 0.32;
          target.tonguePitch = 0.3;
          target.tongueWag = Math.sin(rushPhase) * 0.24;
          target.tailWagY = Math.sin(time * 28) * 0.68 * prof.tailWagScale;
          target.tailWagX = 0.26;
          break;
        }
      }
    } else if (isGuarding || isParry) {
      if (isParry) {
        // Explosive parry deflection burst open with crisp chest expansion
        poseKey = 'parry';
        transitionDur = 0.052;
        target.lFistCurl = 0.25;
        target.rFistCurl = 0.25;
        target.lArmDrop = -prof.ribArmDrop * 0.46;
        target.rArmDrop = prof.ribArmDrop * 0.46;
        target.lArmSwing = -0.46;
        target.rArmSwing = -0.46;
        target.lArmSpread = 0.34;
        target.rArmSpread = -0.34;
        target.lElbow = -0.34;
        target.rElbow = 0.34;
        target.lWristFlex = 0.28;
        target.rWristFlex = -0.28;
        target.lLegSwing = -0.3 * prof.legSwingScale;
        target.rLegSwing = 0.3 * prof.legSwingScale;
        target.lLegSpread = 0.17;
        target.rLegSpread = -0.17;
        target.spinePitch = -0.18;
      } else {
        // Tight crouched peek-a-boo boxing high-guard shell with hunched shoulders & clenched fists!
        poseKey = 'guard';
        transitionDur = 0.06;
        const guardBob = Math.sin(time * 5.2 + idPhase) * 0.04;
        target.lFistCurl = 1.0;
        target.rFistCurl = 1.0;
        target.lShoulderShrug = 0.22;
        target.rShoulderShrug = 0.22;
        target.lShoulderProtract = 0.2;
        target.rShoulderProtract = 0.2;
        target.lArmDrop = -prof.ribArmDrop * 0.94;
        target.rArmDrop = prof.ribArmDrop * 0.94;
        target.lArmSwing = -0.98;
        target.rArmSwing = -0.98;
        target.lArmSpread = -0.34;
        target.rArmSpread = 0.36;
        target.lElbow = -1.36;
        target.rElbow = 1.36;
        target.pelvisPitch = 0.13;
        target.pelvisYaw = -0.18;
        target.spineYaw = -0.14;
        target.headYaw = 0.28;
        target.lLegSwing = -0.3 * prof.legSwingScale;
        target.rLegSwing = 0.28 * prof.legSwingScale;
        target.lLegSpread = 0.15;
        target.rLegSpread = -0.15;
        target.lKnee = 0.48 + guardBob;
        target.rKnee = 0.48 - guardBob;
        target.spinePitch = 0.18;
        target.headPitch = 0.16;
      }
    } else if (
      isCarrying ||
      isReviving ||
      snapshot.action === 'grabbing' ||
      snapshot.action === 'dragging'
    ) {
      poseKey = getPrefixedPoseKey('interact_', snapshot.action);
      transitionDur = 0.075;
      const overheadCarry = snapshot.action === 'carrying';
      const struggle = THREE.MathUtils.clamp(snapshot.struggleProgress ?? 0, 0, 1);
      const strainSway = overheadCarry
        ? Math.sin(time * (8 + struggle * 9)) * (0.04 + struggle * 0.1)
        : 0;
      target.lFistCurl = isReviving ? 0.1 : overheadCarry ? 0.35 : 1.0;
      target.rFistCurl = isReviving ? 0.1 : overheadCarry ? 0.35 : 1.0;
      target.lShoulderShrug = overheadCarry ? 0.36 : 0.1;
      target.rShoulderShrug = overheadCarry ? 0.36 : 0.1;
      target.lArmDrop = overheadCarry ? -prof.ribArmDrop * 0.8 : -prof.ribArmDrop * 0.84;
      target.rArmDrop = overheadCarry ? prof.ribArmDrop * 0.8 : prof.ribArmDrop * 0.84;
      target.lArmSwing = overheadCarry ? -2.8 + strainSway * 0.45 : -1.04;
      target.rArmSwing = overheadCarry ? -2.8 - strainSway * 0.45 : -1.04;
      target.lArmSpread = overheadCarry ? -0.1 : -0.22;
      target.rArmSpread = overheadCarry ? 0.1 : 0.22;
      target.lElbow = overheadCarry ? -0.14 : -0.48;
      target.rElbow = overheadCarry ? 0.14 : 0.48;
      target.lWristDrop = overheadCarry ? -0.28 : 0;
      target.rWristDrop = overheadCarry ? 0.28 : 0;
      target.spinePitch = isReviving
        ? 0.24
        : snapshot.action === 'dragging'
        ? -0.26
        : overheadCarry
        ? -0.12 + Math.abs(strainSway) * 0.3
        : 0.2;
      target.spineRoll = strainSway;
      target.pelvisRoll = -strainSway * 0.65;
      if (isMoving) {
        const gait = evaluateFourPhaseGait(rig.walkPhase, 0.72, false, prof, false);
        target.lLegSwing = gait.lLegSwing * 0.78;
        target.rLegSwing = gait.rLegSwing * 0.78;
        target.lKnee = Math.min(prof.maxKneeBend, gait.lKnee * 0.9 + (overheadCarry ? 0.2 : 0.12));
        target.rKnee = Math.min(prof.maxKneeBend, gait.rKnee * 0.9 + (overheadCarry ? 0.2 : 0.12));
        target.lLegSpread = overheadCarry ? 0.18 : 0.09;
        target.rLegSpread = overheadCarry ? -0.18 : -0.09;
        target.pelvisRoll += gait.pelvisRoll * 1.25;
      } else if (overheadCarry) {
        // Loaded knees & wide athletic base supporting overhead victim/crate weight!
        target.lLegSpread = 0.18;
        target.rLegSpread = -0.18;
        target.lKnee = 0.24 + struggle * 0.1;
        target.rKnee = 0.24 + struggle * 0.1;
        target.pelvisPitch = 0.08;
      }
      target.tailWagY = Math.sin(time * 11) * 0.36 * prof.tailWagScale;
    } else if (isSwimming) {
      poseKey = 'swim';
      transitionDur = 0.095;
      const paddle = Math.sin(time * 12);
      const paddleCos = Math.cos(time * 12);
      target.lFistCurl = 0.0;
      target.rFistCurl = 0.0;
      target.lArmDrop = -prof.ribArmDrop * 0.88;
      target.rArmDrop = prof.ribArmDrop * 0.88;
      target.lArmSwing = -0.78 + paddle * 0.44;
      target.rArmSwing = -0.78 - paddle * 0.44;
      target.lElbow = -0.82;
      target.rElbow = 0.82;
      target.lWristFlex = -paddleCos * 0.32;
      target.rWristFlex = -paddleCos * 0.32;
      target.lLegSwing = -paddle * 0.56 * prof.legSwingScale;
      target.rLegSwing = paddle * 0.56 * prof.legSwingScale;
      target.lKnee = Math.max(0, paddleCos) * 0.56;
      target.rKnee = Math.max(0, -paddleCos) * 0.56;
      target.headPitch = -0.2;
      target.jawOpen = isColdShiver ? 0.14 + Math.abs(Math.sin(time * 40)) * 0.12 : 0.1;
      target.tailWagY = paddle * 0.56 * prof.tailWagScale;
    } else if (snapshot.action === 'celebrate' || hasEmote) {
      poseKey = getPrefixedPoseKey('emote_', snapshot.emote ?? 'celebrate');
      transitionDur = 0.145;
      const wave = Math.sin(time * 13);
      const waveCos = Math.cos(time * 13);
      if (snapshot.emote === 'wave') {
        target.rShoulderShrug = 0.18;
        target.rArmDrop = -prof.raiseArmDrop + wave * 0.26;
        target.rArmSwing = 0.3;
        target.rElbow = 0.36;
        target.rWristFlex = waveCos * 0.34;
        target.rFistCurl = 0.0;
        target.headRoll = 0.14 * prof.curiousTiltGain;
        target.lEarPitch = -0.14 * Math.max(0.7, prof.earBounceScale);
        target.rEarPitch = 0.06 * Math.max(0.7, prof.earBounceScale);
      } else if (snapshot.emote === 'angry') {
        const stomp = Math.sin(time * 18);
        target.lFistCurl = 1.0;
        target.rFistCurl = 1.0;
        target.lShoulderShrug = 0.22;
        target.rShoulderShrug = 0.22;
        target.lArmDrop = -prof.ribArmDrop * 0.78 + stomp * 0.12;
        target.rArmDrop = prof.ribArmDrop * 0.78 + stomp * 0.12;
        target.lArmSwing = -0.68 + stomp * 0.18;
        target.rArmSwing = -0.68 - stomp * 0.18;
        target.lElbow = -1.04;
        target.rElbow = 1.04;
        target.lKnee = Math.max(0, stomp) * 0.56;
        target.rKnee = Math.max(0, -stomp) * 0.56;
        target.spinePitch = 0.16;
        target.headPitch = 0.12;
      } else if (snapshot.emote === 'dance') {
        const groove = Math.sin(time * 11);
        const grooveCos = Math.cos(time * 11);
        target.lArmDrop = prof.raiseArmDrop * 0.72 + groove * 0.34;
        target.rArmDrop = -prof.raiseArmDrop * 0.72 + groove * 0.34;
        target.lArmSwing = 0.26 + grooveCos * 0.24;
        target.rArmSwing = 0.26 - grooveCos * 0.24;
        target.lElbow = -0.58;
        target.rElbow = 0.58;
        target.lWristFlex = grooveCos * 0.3;
        target.rWristFlex = grooveCos * 0.3;
        target.pelvisRoll = groove * 0.18;
        target.pelvisYaw = grooveCos * 0.22;
        target.spineRoll = -groove * 0.16;
        target.spineYaw = -grooveCos * 0.26;
        target.lKnee = Math.max(0, -groove) * 0.52;
        target.rKnee = Math.max(0, groove) * 0.52;
        target.headRoll = groove * 0.14;
      } else {
        const hop = evaluateJoyfulHop(time * 11.2);
        target.lShoulderShrug = 0.16 * (0.6 + 0.4 * hop.air);
        target.rShoulderShrug = 0.16 * (0.6 + 0.4 * hop.air);
        target.lArmDrop = prof.raiseArmDrop * (0.86 + 0.16 * hop.air - 0.14 * hop.cushion) + wave * 0.24;
        target.rArmDrop = -prof.raiseArmDrop * (0.86 + 0.16 * hop.air - 0.14 * hop.cushion) - wave * 0.24;
        target.lArmSwing = 0.28 + hop.cushion * 0.12;
        target.rArmSwing = 0.28 + hop.cushion * 0.12;
        target.lElbow = -0.4 - hop.cushion * 0.22;
        target.rElbow = 0.4 + hop.cushion * 0.22;
        target.lWristFlex = waveCos * 0.26;
        target.rWristFlex = -waveCos * 0.26;
        target.lFistCurl = 0.0;
        target.rFistCurl = 0.0;
        target.lLegSwing = (-0.22 * hop.air + hop.altSway * 0.26 * hop.air - 0.18 * hop.cushion) * prof.legSwingScale;
        target.rLegSwing = (-0.22 * hop.air - hop.altSway * 0.26 * hop.air - 0.18 * hop.cushion) * prof.legSwingScale;
        target.lKnee = (hop.cushion * 0.52 + hop.air * Math.max(0, -hop.altSway) * 0.34) * prof.legSwingScale;
        target.rKnee = (hop.cushion * 0.52 + hop.air * Math.max(0, hop.altSway) * 0.34) * prof.legSwingScale;
        target.lAnkle = -0.22 * hop.air + 0.12 * hop.cushion;
        target.rAnkle = -0.22 * hop.air + 0.12 * hop.cushion;
        target.pelvisRoll = -hop.altSway * 0.1;
        target.pelvisPitch = hop.cushion * 0.11 - hop.air * 0.05;
        target.spinePitch = -0.08 * hop.air + 0.1 * hop.cushion;
      }
      const hopEar = evaluateJoyfulHop(time * 11.2);
      target.jawOpen = 0.28 + hopEar.air * 0.1;
      target.tonguePitch = 0.24;
      target.tongueWag = Math.sin(time * 9.5) * 0.2;
      target.earFlop = (hopEar.cushion * 0.22 - hopEar.air * 0.24) * Math.max(0.7, prof.earBounceScale);
      target.tailWagY = Math.sin(time * 14) * 0.56 * prof.tailWagScale;
      target.tailWagX = prof.tailBasePitch + 0.16;
    } else if (!snapshot.grounded) {
      // Midair Jump / Apex Hang / Fall: lively two-leg bicycle pedal + athletic balance arms!
      poseKey = 'airborne';
      transitionDur = 0.075;
      const pedal = Math.sin(time * 18.5 + idPhase);
      const pedalCos = Math.cos(time * 18.5 + idPhase);
      const riseT = THREE.MathUtils.clamp((snapshot.vy / 7 + 1) * 0.5, 0, 1);
      const airDrop = prof.ribArmDrop * THREE.MathUtils.lerp(0.68, 0.38, riseT);
      target.lFistCurl = 0.45;
      target.rFistCurl = 0.45;
      target.lArmDrop = -airDrop + pedal * 0.14;
      target.rArmDrop = airDrop + pedal * 0.14;
      target.lArmSwing = -0.68 - pedal * 0.32;
      target.rArmSwing = -0.68 + pedal * 0.32;
      target.lElbow = -0.68;
      target.rElbow = 0.68;
      target.lWristFlex = pedalCos * 0.26;
      target.rWristFlex = -pedalCos * 0.26;
      target.lLegSwing = (-0.34 + pedal * 0.58) * prof.legSwingScale;
      target.rLegSwing = (-0.34 - pedal * 0.58) * prof.legSwingScale;
      target.lKnee = THREE.MathUtils.clamp(
        0.45 + Math.max(0, -pedalCos) * 0.58,
        0.12,
        prof.maxKneeBend
      );
      target.rKnee = THREE.MathUtils.clamp(
        0.45 + Math.max(0, pedalCos) * 0.58,
        0.12,
        prof.maxKneeBend
      );
      target.lLegSpread = 0.14;
      target.rLegSpread = -0.14;
      target.pelvisYaw = pedal * 0.16;
      target.headYaw = THREE.MathUtils.clamp(rig.curYawRate * 0.032, -0.3, 0.3);
      target.earFlop =
        THREE.MathUtils.clamp(-snapshot.vy * 0.05, -0.36, 0.4) *
        Math.max(0.7, prof.earBounceScale);
      target.tailWagY = pedal * 0.48 * prof.tailWagScale;
      target.tailWagX = THREE.MathUtils.clamp(-snapshot.vy * 0.035, -0.24, 0.24);
    } else if (isMoving || snapshot.action === 'run') {
      // AUTHENTIC 4-PHASE BIPEDAL GAIT (Contact -> Down -> Passing -> Up) + 90°-BENT SPRINTER ARMS + TURN LEAD!
      poseKey = 'run';
      transitionDur = 0.08;
      const runT = THREE.MathUtils.clamp((horizSpeed - 0.5) / 7.2, 0.34, 1.12);
      const sprintBlend = THREE.MathUtils.smoothstep(horizSpeed, 5.0, 6.8);
      const isHuskyPrance = rig.animal === 'husky';
      const isDinoStalk = rig.animal === 'dino';
      const gait = evaluateFourPhaseGait(rig.walkPhase, runT, sprintBlend, prof, isHuskyPrance);

      target.lLegSwing = gait.lLegSwing;
      target.rLegSwing = gait.rLegSwing;
      target.lKnee = gait.lKnee;
      target.rKnee = gait.rKnee;
      target.lLegSpread = gait.lLegSpread;
      target.rLegSpread = gait.rLegSpread;
      target.lAnkle = gait.lAnkle;
      target.rAnkle = gait.rAnkle;

      target.pelvisYaw = gait.pelvisYaw;
      target.pelvisRoll = gait.pelvisRoll;
      target.pelvisPitch = gait.pelvisPitch + prof.stancePosturePitch * 0.25;

      // Sagittal 90°-bent sprinter arm pump tucked cleanly to ribs (Dino tucked T-Rex arms, armed carry on right!)
      const pranceBounce = isHuskyPrance ? gait.gaitLift * 0.9 : 0;
      target.lArmDrop = -prof.ribArmDrop * 0.9 + pranceBounce;
      target.rArmDrop = hasWeapon ? prof.ribArmDrop * 0.82 : prof.ribArmDrop * 0.9 - pranceBounce;
      target.lArmSpread = -0.16;
      target.rArmSpread = hasWeapon ? 0.12 : 0.16;
      target.lArmSwing = isDinoStalk ? gait.lArmSwing * 0.72 - 0.14 : gait.lArmSwing;
      target.rArmSwing = hasWeapon
        ? -0.82 + gait.rArmSwing * 0.22
        : isDinoStalk
        ? gait.rArmSwing * 0.72 - 0.14
        : gait.rArmSwing;
      target.lElbow = isDinoStalk ? Math.max(-1.45, gait.lElbow * 1.12) : gait.lElbow;
      target.rElbow = hasWeapon ? 0.92 : isDinoStalk ? Math.min(1.45, gait.rElbow * 1.12) : gait.rElbow;
      target.lWristFlex = gait.lWristFlex;
      target.rWristFlex = hasWeapon ? 0.08 : gait.rWristFlex;
      const runFist = THREE.MathUtils.lerp(0.58, 0.92, sprintBlend);
      target.lFistCurl = runFist;
      target.rFistCurl = hasWeapon ? 0.96 : runFist;

      const speedRatio = THREE.MathUtils.clamp(horizSpeed / 8.0, 0.15, 1.15);
      const accelPitch = THREE.MathUtils.clamp(rig.curFwdAccel * 0.01, -0.14, 0.14);
      const turnBankRoll = THREE.MathUtils.clamp(-rig.curYawRate * speedRatio * 0.024, -0.16, 0.16);
      const turnHeadLead = THREE.MathUtils.clamp(rig.curYawRate * speedRatio * 0.036, -0.32, 0.32);

      target.spinePitch =
        THREE.MathUtils.lerp(0.13, 0.22, sprintBlend) * Math.min(1.1, runT) +
        prof.stancePosturePitch * 0.65 +
        accelPitch;
      target.spineYaw = gait.spineYaw;
      target.spineRoll = gait.spineRoll + turnBankRoll;
      target.headPitch =
        -THREE.MathUtils.lerp(0.08, 0.14, sprintBlend) -
        prof.stancePosturePitch * 0.35 +
        gait.headBobPitch -
        accelPitch * 0.45;
      target.headYaw = turnHeadLead - gait.spineYaw * 0.28;
      target.headRoll = turnBankRoll * 0.6;

      // Braking knee absorption when decelerating hard
      if (rig.curFwdAccel < -3.5) {
        const brake = THREE.MathUtils.clamp((-rig.curFwdAccel - 3.5) / 14, 0, 1);
        target.lKnee = Math.min(prof.maxKneeBend, target.lKnee + brake * 0.28);
        target.rKnee = Math.min(prof.maxKneeBend, target.rKnee + brake * 0.28);
      }

      const earBounce = Math.sin(rig.walkPhase * 2 - 0.65) * 0.19 * Math.max(0.7, prof.earBounceScale);
      const earSweep = THREE.MathUtils.lerp(0.04, 0.12, sprintBlend);
      target.lEarPitch = earBounce - earSweep;
      target.rEarPitch = earBounce - earSweep;
      target.jawOpen = isExhausted
        ? 0.3 + Math.abs(Math.sin(time * 10)) * 0.12
        : THREE.MathUtils.lerp(0.06, 0.16, sprintBlend);
      target.tonguePitch = isExhausted ? 0.26 : THREE.MathUtils.lerp(0.06, 0.24, sprintBlend);
      target.tongueWag = Math.sin(rig.walkPhase) * THREE.MathUtils.lerp(0.06, 0.18, sprintBlend);
      target.collarSwingX = -(0.15 + gait.gaitLift * 1.5);
      target.collarSwingZ = -gait.pelvisYaw * 0.65;
      target.tailWagY = -gait.pelvisYaw * 1.45 * prof.tailWagScale;
      target.tailWagX = prof.tailBasePitch + 0.12 + gait.gaitLift * 0.55;
    } else {
      // LIVING ORGANIC IDLE + PERSISTENT ORTHODOX PRO-FIGHTER COMBAT READY GUARD (while combatReadyTimer > 0!)
      poseKey = 'idle';
      transitionDur = 0.09;
      const idle = evaluateOrganicIdle(time, idPhase, rig.animal, prof);
      target.pelvisRoll = idle.pelvisRoll;
      target.pelvisYaw = idle.pelvisYaw;
      target.lKnee = idle.lKnee;
      target.rKnee = idle.rKnee;
      const isRangedIdle = isRangedWeaponType(weapon);
      const twoHandRangedIdle = weapon === 'plunger' || weapon === 'leaf_blower';
      target.lShoulderShrug = Math.max(0, idle.breath) * 0.04;
      target.rShoulderShrug = Math.max(0, idle.breath) * 0.04;
      target.lArmDrop = twoHandRangedIdle
        ? -prof.ribArmDrop * 0.86
        : -prof.idleArmDrop + idle.breath * 0.025 - idle.weightShift * 0.028;
      target.rArmDrop = isRangedIdle
        ? prof.ribArmDrop * 0.92
        : hasWeapon
        ? prof.ribArmDrop * 0.84
        : prof.idleArmDrop - idle.breath * 0.025 - idle.weightShift * 0.028;
      target.lArmSwing = twoHandRangedIdle ? -1.12 : -0.14 + idle.spineYaw * 0.35;
      target.rArmSwing = isRangedIdle
        ? -0.92
        : hasWeapon
        ? -0.78
        : -0.14 - idle.spineYaw * 0.35;
      target.lArmSpread = twoHandRangedIdle ? -0.36 : -0.06;
      target.rArmSpread = isRangedIdle ? 0.1 : hasWeapon ? 0.1 : 0.06;
      target.lElbow = twoHandRangedIdle ? -0.66 : -prof.idleElbow;
      target.rElbow = isRangedIdle ? 0.68 : hasWeapon ? 0.9 : prof.idleElbow;
      target.spinePitch = idle.spinePitch;
      target.spineYaw = isRangedIdle ? idle.spineYaw * 0.25 : idle.spineYaw;
      target.pelvisYaw = isRangedIdle ? idle.pelvisYaw * 0.25 : idle.pelvisYaw;
      target.spineRoll = idle.spineRoll;
      target.headPitch = idle.headPitch;
      target.headYaw = idle.headYaw;
      target.headRoll = idle.headRoll;
      target.lEarPitch = idle.lEarPitch;
      target.rEarPitch = idle.rEarPitch;
      target.lEarRoll = idle.lEarRoll;
      target.rEarRoll = idle.rEarRoll;
      target.jawOpen = isExhausted
        ? 0.28 + Math.abs(Math.sin(time * 10)) * 0.12
        : 0.03 + Math.max(0, idle.breath) * 0.045;
      target.tonguePitch = isExhausted ? 0.32 : rig.animal === 'corgi' ? 0.06 : 0;
      target.collarSwingX = -Math.max(0, idle.breath) * 0.05;
      target.collarSwingZ = -idle.spineRoll * 0.5;
      target.tailWagY = idle.tailWagY;
      target.tailWagX = idle.tailWagX;

      // Blend smoothly into Orthodox Pro-Fighter / Squared Marksman Ready Guard whenever engaged in combat!
      if (!isExhausted && rig.combatReadyTimer > 0) {
        const guardW = THREE.MathUtils.smoothstep(rig.combatReadyTimer, 0, 0.45);
        blendProFighterGuardPose(target, time, idPhase, prof, hasWeapon, guardW, weapon);
      }

      // Braking settle crouch right after coming to a sudden stop
      if (rig.curFwdAccel < -2.5) {
        const brake = THREE.MathUtils.clamp((-rig.curFwdAccel - 2.5) / 14, 0, 1);
        target.lKnee = Math.min(prof.maxKneeBend, target.lKnee + brake * 0.3);
        target.rKnee = Math.min(prof.maxKneeBend, target.rKnee + brake * 0.3);
        target.spinePitch -= brake * 0.12;
      }
    }

    // Athletic crouched combat squat touchdown right after Song Phi Cước lands -> springs into Guard!
    if (
      rig.bellyFlopTimer > 0 &&
      (snapshot.action === 'idle' || snapshot.action === 'run') &&
      !isKo &&
      !isFrozen
    ) {
      const flopW = Math.sin((rig.bellyFlopTimer / 0.24) * Math.PI);
      target.lLegSwing -= flopW * 0.26;
      target.rLegSwing -= flopW * 0.26;
      target.lKnee = Math.min(prof.maxKneeBend, target.lKnee + flopW * 0.54);
      target.rKnee = Math.min(prof.maxKneeBend, target.rKnee + flopW * 0.54);
      target.spinePitch += flopW * 0.2;
    }

    // Crisp smooth landing knee-bend absorption crouch right after touching down (driven by spring-smoothed curCustomSquash)
    if (
      snapshot.grounded &&
      rig.curCustomSquash < -0.1 &&
      (snapshot.action === 'idle' || snapshot.action === 'run') &&
      !isKo &&
      !isFrozen
    ) {
      const crouch =
        THREE.MathUtils.clamp((-rig.curCustomSquash - 0.1) / 0.22, 0, 1) * prof.stompWeight;
      target.lLegSwing -= crouch * 0.28;
      target.rLegSwing -= crouch * 0.28;
      target.lKnee = Math.min(prof.maxKneeBend, target.lKnee + crouch * 0.56);
      target.rKnee = Math.min(prof.maxKneeBend, target.rKnee + crouch * 0.56);
      target.spinePitch += crouch * 0.16;
    }

    // Hit Recoil & Stumble wobbly knees / windmilling panic arms (smoothstep to 0 -> zero exit pop!)
    const stumbleVal = snapshot.stumbleTimer ?? 0;
    if (stumbleVal > 0 && !isKo && !isFrozen && !isCarried) {
      const stW = THREE.MathUtils.smoothstep(stumbleVal, 0, 0.28);
      const wobble = Math.sin(time * 19 + idPhase);
      target.lFistCurl = THREE.MathUtils.lerp(target.lFistCurl, 0.0, stW);
      target.rFistCurl = THREE.MathUtils.lerp(target.rFistCurl, 0.0, stW);
      target.lKnee = Math.min(prof.maxKneeBend, target.lKnee + stW * (0.38 + wobble * 0.22));
      target.rKnee = Math.min(prof.maxKneeBend, target.rKnee + stW * (0.38 - wobble * 0.22));
      target.lArmDrop += stW * (0.36 + wobble * 0.22);
      target.rArmDrop -= stW * (0.36 - wobble * 0.22);
      target.lWristFlex += stW * wobble * 0.35;
      target.rWristFlex -= stW * wobble * 0.35;
      target.headPitch -= stW * 0.24;
      target.headRoll += stW * wobble * 0.26;
      target.pelvisRoll += stW * wobble * 0.16;
    }

    // Held-bomb panic overhead carry on animated skeletons
    if (
      weapon === 'bomb' &&
      !isKo &&
      !isFrozen &&
      !isDowned &&
      !isCarried &&
      snapshot.action !== 'punch' &&
      snapshot.action !== 'dodge'
    ) {
      const panic = Math.sin(time * 22);
      target.lShoulderShrug = 0.3;
      target.rShoulderShrug = 0.3;
      target.lArmDrop = -prof.ribArmDrop * 0.82;
      target.rArmDrop = prof.ribArmDrop * 0.82;
      target.lArmSwing = -2.56 + panic * 0.08;
      target.rArmSwing = -2.56 - panic * 0.08;
      target.lArmSpread = -0.18;
      target.rArmSpread = 0.18;
      target.lElbow = -0.28;
      target.rElbow = 0.28;
      target.lFistCurl = 0.45;
      target.rFistCurl = 0.45;
      target.weaponRotX = 1.04;
    }

    // Subtle 2nd-order ragdoll follow-through on head & spine across all 6 rigs
    if (!isFrozen && !isKo) {
      target.spinePitch += rig.ragTorsoAngleX * 0.35;
      target.spineRoll += rig.ragTorsoAngleZ * 0.35;
      target.headPitch += rig.ragHeadAngleX * 0.55;
      target.headRoll += rig.ragHeadAngleZ * 0.55;
    }

    if (isShocked) {
      poseKey = 'shocked';
      transitionDur = 0.03;
      const jitter = Math.sin(time * 62);
      target.lFistCurl = -0.2;
      target.rFistCurl = -0.2;
      target.lArmDrop = -prof.ribArmDrop * 0.35 + jitter * 0.28;
      target.rArmDrop = prof.ribArmDrop * 0.35 - jitter * 0.28;
      target.lArmSwing = -0.45;
      target.rArmSwing = -0.45;
      target.headRoll += jitter * 0.24;
      target.jawOpen = 0.38;
      target.tailWagY = jitter * 0.58 * prof.tailWagScale;
    }

    this.stepCustomSkeletonHybrid(rig, target, poseKey, transitionDur, dt);
    this.applyCustomSkeletonPose(rig);
    const useLeftHand = snapshot.action === 'punch' && snapshot.punchHand === 'left' && !hasWeapon;
    this.syncCustomBoneAttachments(rig, useLeftHand);
  }

  /**
   * Split Hybrid Pro-Fighter Skeletal Solver:
   * - PRIMARY FIGHTER BONES (Pelvis, Legs/Knees/Ankles, Spine, Shoulders/Arms/Elbows/Wrists/Fists, Head, Jaw, Weapon):
   *   Driven DIRECTLY by authored martial-arts timing curves (0.0ms spring smear -> razor-sharp 2-frame punch/kick whips
   *   and rock-solid Kime apex holds!) with a zero-pop C1 Hermite Pose-Switch Inertializer on state transitions, plus
   *   a crisp high-frequency (omega = 62) upper-thorax S-curve whip on `spineMid`.
   * - SECONDARY PHYSICS APPENDAGES (Asymmetric Ears + 4-Bone Ear Tips, Panting Tongue, Metallic Collar Medallion,
   *   and 2-Segment Traveling S-Wave Tail):
   *   Driven by unconditionally stable 2nd-order underdamped harmonic springs coupled to primary joint velocities!
   */
  private stepCustomSkeletonHybrid(
    rig: AnimalRig,
    target: CustomSkeletalPoseState,
    poseKey: string,
    transitionDur: number,
    dt: number
  ): void {
    const cur = rig.customSkelState;
    const vel = rig.customSkelVel;
    const off = rig.skelTransitionOffset;
    const prof = SPECIES_SKEL_PROFILE[rig.animal] ?? SPECIES_SKEL_PROFILE.corgi;
    const safeDt = Math.min(Math.max(dt, 1 / 480), 0.08);

    // 1. Pose-Switch Inertializer: capture exact discontinuity gap on state/sub-move switches -> decay via C1 Hermite!
    if (rig.activePoseKey === '') {
      rig.activePoseKey = poseKey;
      rig.skelTransitionTimer = 0;
    } else if (rig.activePoseKey !== poseKey) {
      off.pelvisPitch = cur.pelvisPitch - target.pelvisPitch;
      off.pelvisYaw = cur.pelvisYaw - target.pelvisYaw;
      off.pelvisRoll = cur.pelvisRoll - target.pelvisRoll;
      off.lLegSwing = cur.lLegSwing - target.lLegSwing;
      off.rLegSwing = cur.rLegSwing - target.rLegSwing;
      off.lLegSpread = cur.lLegSpread - target.lLegSpread;
      off.rLegSpread = cur.rLegSpread - target.rLegSpread;
      off.lLegYaw = cur.lLegYaw - target.lLegYaw;
      off.rLegYaw = cur.rLegYaw - target.rLegYaw;
      off.lKnee = cur.lKnee - target.lKnee;
      off.rKnee = cur.rKnee - target.rKnee;
      off.lAnkle = cur.lAnkle - target.lAnkle;
      off.rAnkle = cur.rAnkle - target.rAnkle;
      off.spinePitch = cur.spinePitch - target.spinePitch;
      off.spineYaw = cur.spineYaw - target.spineYaw;
      off.spineRoll = cur.spineRoll - target.spineRoll;
      off.lShoulderShrug = cur.lShoulderShrug - target.lShoulderShrug;
      off.rShoulderShrug = cur.rShoulderShrug - target.rShoulderShrug;
      off.lShoulderProtract = cur.lShoulderProtract - target.lShoulderProtract;
      off.rShoulderProtract = cur.rShoulderProtract - target.rShoulderProtract;
      off.lArmDrop = cur.lArmDrop - target.lArmDrop;
      off.rArmDrop = cur.rArmDrop - target.rArmDrop;
      off.lArmSwing = cur.lArmSwing - target.lArmSwing;
      off.rArmSwing = cur.rArmSwing - target.rArmSwing;
      off.lArmSpread = cur.lArmSpread - target.lArmSpread;
      off.rArmSpread = cur.rArmSpread - target.rArmSpread;
      off.lElbow = cur.lElbow - target.lElbow;
      off.rElbow = cur.rElbow - target.rElbow;
      off.lWristFlex = cur.lWristFlex - target.lWristFlex;
      off.rWristFlex = cur.rWristFlex - target.rWristFlex;
      off.lWristDrop = cur.lWristDrop - target.lWristDrop;
      off.rWristDrop = cur.rWristDrop - target.rWristDrop;
      off.lFistCurl = cur.lFistCurl - target.lFistCurl;
      off.rFistCurl = cur.rFistCurl - target.rFistCurl;
      off.headPitch = cur.headPitch - target.headPitch;
      off.headYaw = cur.headYaw - target.headYaw;
      off.headRoll = cur.headRoll - target.headRoll;
      off.jawOpen = cur.jawOpen - target.jawOpen;
      off.weaponRotX = cur.weaponRotX - target.weaponRotX;
      off.weaponRotY = cur.weaponRotY - target.weaponRotY;
      off.weaponRotZ = cur.weaponRotZ - target.weaponRotZ;

      rig.skelTransitionDur = Math.max(0.028, transitionDur);
      rig.skelTransitionTimer = rig.skelTransitionDur;
      rig.activePoseKey = poseKey;
    }

    let w = 0;
    if (rig.skelTransitionTimer > 0) {
      rig.skelTransitionTimer = Math.max(0, rig.skelTransitionTimer - safeDt);
      const u = rig.skelTransitionTimer / Math.max(1e-4, rig.skelTransitionDur);
      w = u * u * (3 - 2 * u);
    }

    const invDt = 1 / safeDt;
    const stepDirect = (curVal: number, targetVal: number, offVal: number): number => {
      const next = targetVal + offVal * w;
      SCRATCH_SPRING_VEL = (next - curVal) * invDt;
      return next;
    };

    // 2. Direct-Drive Primary Martial-Arts Channels + Exact Finite-Difference Velocities
    cur.pelvisPitch = stepDirect(cur.pelvisPitch, target.pelvisPitch, off.pelvisPitch);
    vel.pelvisPitch = SCRATCH_SPRING_VEL;
    cur.pelvisYaw = stepDirect(cur.pelvisYaw, target.pelvisYaw, off.pelvisYaw);
    vel.pelvisYaw = SCRATCH_SPRING_VEL;
    cur.pelvisRoll = stepDirect(cur.pelvisRoll, target.pelvisRoll, off.pelvisRoll);
    vel.pelvisRoll = SCRATCH_SPRING_VEL;

    cur.lLegSwing = stepDirect(cur.lLegSwing, target.lLegSwing, off.lLegSwing);
    vel.lLegSwing = SCRATCH_SPRING_VEL;
    cur.rLegSwing = stepDirect(cur.rLegSwing, target.rLegSwing, off.rLegSwing);
    vel.rLegSwing = SCRATCH_SPRING_VEL;
    cur.lLegSpread = stepDirect(cur.lLegSpread, target.lLegSpread, off.lLegSpread);
    vel.lLegSpread = SCRATCH_SPRING_VEL;
    cur.rLegSpread = stepDirect(cur.rLegSpread, target.rLegSpread, off.rLegSpread);
    vel.rLegSpread = SCRATCH_SPRING_VEL;
    cur.lLegYaw = stepDirect(cur.lLegYaw, target.lLegYaw, off.lLegYaw);
    vel.lLegYaw = SCRATCH_SPRING_VEL;
    cur.rLegYaw = stepDirect(cur.rLegYaw, target.rLegYaw, off.rLegYaw);
    vel.rLegYaw = SCRATCH_SPRING_VEL;
    cur.lKnee = stepDirect(cur.lKnee, target.lKnee, off.lKnee);
    vel.lKnee = SCRATCH_SPRING_VEL;
    cur.rKnee = stepDirect(cur.rKnee, target.rKnee, off.rKnee);
    vel.rKnee = SCRATCH_SPRING_VEL;
    cur.lAnkle = stepDirect(cur.lAnkle, target.lAnkle, off.lAnkle);
    vel.lAnkle = SCRATCH_SPRING_VEL;
    cur.rAnkle = stepDirect(cur.rAnkle, target.rAnkle, off.rAnkle);
    vel.rAnkle = SCRATCH_SPRING_VEL;

    cur.spinePitch = stepDirect(cur.spinePitch, target.spinePitch, off.spinePitch);
    vel.spinePitch = SCRATCH_SPRING_VEL;
    cur.spineYaw = stepDirect(cur.spineYaw, target.spineYaw, off.spineYaw);
    vel.spineYaw = SCRATCH_SPRING_VEL;
    cur.spineRoll = stepDirect(cur.spineRoll, target.spineRoll, off.spineRoll);
    vel.spineRoll = SCRATCH_SPRING_VEL;

    // Crisp ~18ms thorax S-curve whip overlap relative to lumbar spine
    const spMidOmega = 62 * prof.springOmegaScale;
    stepSpring1D(cur.spineMidPitch, vel.spineMidPitch, cur.spinePitch, spMidOmega, 0.88, dt);
    cur.spineMidPitch = SCRATCH_SPRING_VAL;
    vel.spineMidPitch = SCRATCH_SPRING_VEL;
    stepSpring1D(cur.spineMidYaw, vel.spineMidYaw, cur.spineYaw, spMidOmega, 0.88, dt);
    cur.spineMidYaw = SCRATCH_SPRING_VAL;
    vel.spineMidYaw = SCRATCH_SPRING_VEL;
    stepSpring1D(cur.spineMidRoll, vel.spineMidRoll, cur.spineRoll, spMidOmega, 0.88, dt);
    cur.spineMidRoll = SCRATCH_SPRING_VAL;
    vel.spineMidRoll = SCRATCH_SPRING_VEL;

    cur.lShoulderShrug = stepDirect(cur.lShoulderShrug, target.lShoulderShrug, off.lShoulderShrug);
    vel.lShoulderShrug = SCRATCH_SPRING_VEL;
    cur.rShoulderShrug = stepDirect(cur.rShoulderShrug, target.rShoulderShrug, off.rShoulderShrug);
    vel.rShoulderShrug = SCRATCH_SPRING_VEL;
    cur.lShoulderProtract = stepDirect(cur.lShoulderProtract, target.lShoulderProtract, off.lShoulderProtract);
    vel.lShoulderProtract = SCRATCH_SPRING_VEL;
    cur.rShoulderProtract = stepDirect(cur.rShoulderProtract, target.rShoulderProtract, off.rShoulderProtract);
    vel.rShoulderProtract = SCRATCH_SPRING_VEL;

    cur.lArmDrop = stepDirect(cur.lArmDrop, target.lArmDrop, off.lArmDrop);
    vel.lArmDrop = SCRATCH_SPRING_VEL;
    cur.rArmDrop = stepDirect(cur.rArmDrop, target.rArmDrop, off.rArmDrop);
    vel.rArmDrop = SCRATCH_SPRING_VEL;
    cur.lArmSwing = stepDirect(cur.lArmSwing, target.lArmSwing, off.lArmSwing);
    vel.lArmSwing = SCRATCH_SPRING_VEL;
    cur.rArmSwing = stepDirect(cur.rArmSwing, target.rArmSwing, off.rArmSwing);
    vel.rArmSwing = SCRATCH_SPRING_VEL;
    cur.lArmSpread = stepDirect(cur.lArmSpread, target.lArmSpread, off.lArmSpread);
    vel.lArmSpread = SCRATCH_SPRING_VEL;
    cur.rArmSpread = stepDirect(cur.rArmSpread, target.rArmSpread, off.rArmSpread);
    vel.rArmSpread = SCRATCH_SPRING_VEL;
    cur.lElbow = stepDirect(cur.lElbow, target.lElbow, off.lElbow);
    vel.lElbow = SCRATCH_SPRING_VEL;
    cur.rElbow = stepDirect(cur.rElbow, target.rElbow, off.rElbow);
    vel.rElbow = SCRATCH_SPRING_VEL;

    cur.lWristFlex = stepDirect(cur.lWristFlex, target.lWristFlex, off.lWristFlex);
    vel.lWristFlex = SCRATCH_SPRING_VEL;
    cur.rWristFlex = stepDirect(cur.rWristFlex, target.rWristFlex, off.rWristFlex);
    vel.rWristFlex = SCRATCH_SPRING_VEL;
    cur.lWristDrop = stepDirect(cur.lWristDrop, target.lWristDrop, off.lWristDrop);
    vel.lWristDrop = SCRATCH_SPRING_VEL;
    cur.rWristDrop = stepDirect(cur.rWristDrop, target.rWristDrop, off.rWristDrop);
    vel.rWristDrop = SCRATCH_SPRING_VEL;

    cur.lFistCurl = stepDirect(cur.lFistCurl, target.lFistCurl, off.lFistCurl);
    vel.lFistCurl = SCRATCH_SPRING_VEL;
    cur.rFistCurl = stepDirect(cur.rFistCurl, target.rFistCurl, off.rFistCurl);
    vel.rFistCurl = SCRATCH_SPRING_VEL;

    cur.headPitch = stepDirect(cur.headPitch, target.headPitch, off.headPitch);
    vel.headPitch = SCRATCH_SPRING_VEL;
    cur.headYaw = stepDirect(cur.headYaw, target.headYaw, off.headYaw);
    vel.headYaw = SCRATCH_SPRING_VEL;
    cur.headRoll = stepDirect(cur.headRoll, target.headRoll, off.headRoll);
    vel.headRoll = SCRATCH_SPRING_VEL;

    cur.jawOpen = stepDirect(cur.jawOpen, target.jawOpen, off.jawOpen);
    vel.jawOpen = SCRATCH_SPRING_VEL;

    cur.weaponRotX = stepDirect(cur.weaponRotX, target.weaponRotX, off.weaponRotX);
    vel.weaponRotX = SCRATCH_SPRING_VEL;
    cur.weaponRotY = stepDirect(cur.weaponRotY, target.weaponRotY, off.weaponRotY);
    vel.weaponRotY = SCRATCH_SPRING_VEL;
    cur.weaponRotZ = stepDirect(cur.weaponRotZ, target.weaponRotZ, off.weaponRotZ);
    vel.weaponRotZ = SCRATCH_SPRING_VEL;

    // 3. 2nd-Order Underdamped Secondary Physics Appendages (coupled to primary motion inertia!)
    // A) Bouncy Panting Tongue
    const tongueInertia = THREE.MathUtils.clamp(-rig.bodyVelY * 0.14 - rig.squashVel * 0.06, -0.22, 0.24);
    stepSpring1D(cur.tonguePitch, vel.tonguePitch, target.tonguePitch + tongueInertia, 20, 0.38, dt);
    cur.tonguePitch = SCRATCH_SPRING_VAL;
    vel.tonguePitch = SCRATCH_SPRING_VEL;
    stepSpring1D(
      cur.tongueWag,
      vel.tongueWag,
      target.tongueWag - THREE.MathUtils.clamp(vel.headYaw * 0.035, -0.2, 0.2),
      19,
      0.4,
      dt
    );
    cur.tongueWag = SCRATCH_SPRING_VAL;
    vel.tongueWag = SCRATCH_SPRING_VEL;

    // B) Asymmetric Left/Right Ears + 4-Bone Ear-Tip Whip
    const earInertiaPitch =
      THREE.MathUtils.clamp(
        -rig.squashVel * 0.075 - rig.bodyVelY * 0.11 - vel.headPitch * 0.022,
        -0.34,
        0.34
      ) * Math.max(0.5, prof.earBounceScale * 0.75);
    const earTurnAsym = THREE.MathUtils.clamp(rig.curYawRate * 0.022, -0.16, 0.16);
    const lEarTarget = target.earFlop + target.lEarPitch + earInertiaPitch + earTurnAsym;
    const rEarTarget = target.earFlop + target.rEarPitch + earInertiaPitch - earTurnAsym;

    stepSpring1D(cur.earFlop, vel.earFlop, target.earFlop + earInertiaPitch, prof.earOmega, prof.earZeta, dt);
    cur.earFlop = SCRATCH_SPRING_VAL;
    vel.earFlop = SCRATCH_SPRING_VEL;

    stepSpring1D(cur.lEarPitch, vel.lEarPitch, lEarTarget, prof.earOmega, prof.earZeta, dt);
    cur.lEarPitch = SCRATCH_SPRING_VAL;
    vel.lEarPitch = SCRATCH_SPRING_VEL;
    stepSpring1D(cur.rEarPitch, vel.rEarPitch, rEarTarget, prof.earOmega, prof.earZeta, dt);
    cur.rEarPitch = SCRATCH_SPRING_VAL;
    vel.rEarPitch = SCRATCH_SPRING_VEL;

    const lEarRollTarget =
      target.lEarRoll + cur.lEarPitch * 0.28 + THREE.MathUtils.clamp(-vel.headRoll * 0.022, -0.2, 0.2);
    const rEarRollTarget =
      target.rEarRoll - cur.rEarPitch * 0.28 + THREE.MathUtils.clamp(-vel.headRoll * 0.022, -0.2, 0.2);
    stepSpring1D(cur.lEarRoll, vel.lEarRoll, lEarRollTarget, prof.earOmega * 0.92, prof.earZeta, dt);
    cur.lEarRoll = SCRATCH_SPRING_VAL;
    vel.lEarRoll = SCRATCH_SPRING_VEL;
    stepSpring1D(cur.rEarRoll, vel.rEarRoll, rEarRollTarget, prof.earOmega * 0.92, prof.earZeta, dt);
    cur.rEarRoll = SCRATCH_SPRING_VAL;
    vel.rEarRoll = SCRATCH_SPRING_VEL;

    const tipOmega = prof.earOmega * 0.72;
    const tipZeta = Math.max(0.32, prof.earZeta * 0.82);
    stepSpring1D(
      cur.lEarTipPitch,
      vel.lEarTipPitch,
      cur.lEarPitch * 1.12 - THREE.MathUtils.clamp(vel.lEarPitch * 0.022, -0.28, 0.28),
      tipOmega,
      tipZeta,
      dt
    );
    cur.lEarTipPitch = SCRATCH_SPRING_VAL;
    vel.lEarTipPitch = SCRATCH_SPRING_VEL;
    stepSpring1D(
      cur.rEarTipPitch,
      vel.rEarTipPitch,
      cur.rEarPitch * 1.12 - THREE.MathUtils.clamp(vel.rEarPitch * 0.022, -0.28, 0.28),
      tipOmega,
      tipZeta,
      dt
    );
    cur.rEarTipPitch = SCRATCH_SPRING_VAL;
    vel.rEarTipPitch = SCRATCH_SPRING_VEL;

    // C) Underdamped Metallic Collar Medallion Pendulum
    const collarTargetX =
      target.collarSwingX +
      THREE.MathUtils.clamp(-vel.spineMidPitch * 0.028 - rig.bodyVelY * 0.14, -0.36, 0.25);
    const collarTargetZ =
      target.collarSwingZ +
      THREE.MathUtils.clamp(vel.spineMidRoll * 0.032 + rig.curYawRate * 0.026, -0.35, 0.35);
    stepSpring1D(cur.collarSwingX, vel.collarSwingX, collarTargetX, 21, 0.36, dt);
    cur.collarSwingX = SCRATCH_SPRING_VAL;
    vel.collarSwingX = SCRATCH_SPRING_VEL;
    stepSpring1D(cur.collarSwingZ, vel.collarSwingZ, collarTargetZ, 21, 0.36, dt);
    cur.collarSwingZ = SCRATCH_SPRING_VAL;
    vel.collarSwingZ = SCRATCH_SPRING_VEL;

    // D) 2-Segment Traveling S-Wave Tail (rig_tail_01 base -> rig_tail_02 trailing whip + centrifugal turn drag!)
    const turnTailDrag = THREE.MathUtils.clamp(rig.curYawRate * 0.048 * prof.tailWagScale, -0.45, 0.45);
    const tailBaseTargetY = target.tailWagY + turnTailDrag;
    const tailBaseTargetX =
      target.tailWagX + THREE.MathUtils.clamp(-rig.bodyVelY * 0.12, -0.22, 0.22);
    stepSpring1D(cur.tailWagY, vel.tailWagY, tailBaseTargetY, prof.tailOmega, prof.tailZeta, dt);
    cur.tailWagY = SCRATCH_SPRING_VAL;
    vel.tailWagY = SCRATCH_SPRING_VEL;
    stepSpring1D(cur.tailWagX, vel.tailWagX, tailBaseTargetX, prof.tailOmega, prof.tailZeta + 0.08, dt);
    cur.tailWagX = SCRATCH_SPRING_VAL;
    vel.tailWagX = SCRATCH_SPRING_VEL;

    const tailTipOmega = prof.tailOmega * 0.68;
    const tailTipZeta = Math.max(0.34, prof.tailZeta * 0.84);
    const tailTipTargetY =
      cur.tailWagY * 1.16 - THREE.MathUtils.clamp(vel.tailWagY * 0.034, -0.48, 0.48);
    const tailTipTargetX =
      cur.tailWagX * 1.05 - THREE.MathUtils.clamp(vel.tailWagX * 0.026, -0.28, 0.28);
    stepSpring1D(cur.tailTipWagY, vel.tailTipWagY, tailTipTargetY, tailTipOmega, tailTipZeta, dt);
    cur.tailTipWagY = SCRATCH_SPRING_VAL;
    vel.tailTipWagY = SCRATCH_SPRING_VEL;
    stepSpring1D(cur.tailTipWagX, vel.tailTipWagX, tailTipTargetX, tailTipOmega, tailTipZeta + 0.06, dt);
    cur.tailTipWagX = SCRATCH_SPRING_VAL;
    vel.tailTipWagX = SCRATCH_SPRING_VEL;
  }

  private applyCustomSkeletonPose(rig: AnimalRig): void {
    const cb = rig.cachedBones;
    if (!cb) return;
    const s = rig.customSkelState;
    const prof = SPECIES_SKEL_PROFILE[rig.animal] ?? SPECIES_SKEL_PROFILE.corgi;

    setBoneCharEuler(
      cb.pelvis,
      THREE.MathUtils.clamp(s.pelvisPitch, -0.28, 0.28),
      THREE.MathUtils.clamp(s.pelvisYaw, -0.45, 0.45),
      THREE.MathUtils.clamp(s.pelvisRoll, -0.25, 0.25)
    );

    // Distribute S-curve lagged spine across rig_spine_a -> rig_spine_b (when present on Corgi!) -> rig_thorax
    if (cb.spineB) {
      setBoneCharEuler(
        cb.spineA,
        s.spinePitch * 0.32,
        s.spineYaw * 0.3,
        s.spineRoll * 0.32
      );
      setBoneCharEuler(
        cb.spineB,
        (s.spinePitch * 0.4 + s.spineMidPitch * 0.6) * 0.33,
        (s.spineYaw * 0.4 + s.spineMidYaw * 0.6) * 0.34,
        (s.spineRoll * 0.4 + s.spineMidRoll * 0.6) * 0.33
      );
      setBoneCharEuler(
        cb.thorax,
        s.spineMidPitch * 0.35,
        s.spineMidYaw * 0.36,
        s.spineMidRoll * 0.35
      );
    } else {
      setBoneCharEuler(
        cb.spineA,
        s.spinePitch * 0.44,
        s.spineYaw * 0.42,
        s.spineRoll * 0.44
      );
      setBoneCharEuler(
        cb.thorax,
        s.spineMidPitch * 0.56,
        s.spineMidYaw * 0.58,
        s.spineMidRoll * 0.56
      );
    }

    // Rotate rig_cervical_a (parent of cranium, snout, eyes, ears, jaw & tongue) so upper & lower jaws stay 100% locked
    setBoneCharEuler(
      cb.head,
      THREE.MathUtils.clamp(s.headPitch, -0.75, 0.78),
      THREE.MathUtils.clamp(s.headYaw, -0.68, 0.68),
      THREE.MathUtils.clamp(s.headRoll, -0.48, 0.48)
    );

    // Asymmetric left/right ear base + 4-bone distal tip whip (Corgi 01..04, Golden/Husky/Otter 01)
    const lEarP = THREE.MathUtils.clamp(s.lEarPitch, -0.58, 0.58);
    const rEarP = THREE.MathUtils.clamp(s.rEarPitch, -0.58, 0.58);
    const lEarR = THREE.MathUtils.clamp(s.lEarRoll, -0.42, 0.42);
    const rEarR = THREE.MathUtils.clamp(s.rEarRoll, -0.42, 0.42);
    const lTipP = THREE.MathUtils.clamp(s.lEarTipPitch, -0.65, 0.65);
    const rTipP = THREE.MathUtils.clamp(s.rEarTipPitch, -0.65, 0.65);
    setBoneCharEuler(cb.pinnaL1, lEarP, 0, lEarR);
    setBoneCharEuler(cb.pinnaL2, lTipP * 0.42, 0, lEarR * 0.25);
    setBoneCharEuler(cb.pinnaL3, lTipP * 0.34, 0, 0);
    setBoneCharEuler(cb.pinnaL4, lTipP * 0.26, 0, 0);
    setBoneCharEuler(cb.pinnaR1, rEarP, 0, rEarR);
    setBoneCharEuler(cb.pinnaR2, rTipP * 0.42, 0, rEarR * 0.25);
    setBoneCharEuler(cb.pinnaR3, rTipP * 0.34, 0, 0);
    setBoneCharEuler(cb.pinnaR4, rTipP * 0.26, 0, 0);

    // Jaw & lively panting/lolling tongue (Corgi)
    setBoneCharEuler(cb.jaw, THREE.MathUtils.clamp(s.jawOpen, 0, 0.58), 0, 0);
    const tPitch = THREE.MathUtils.clamp(s.tonguePitch, -0.15, 0.48) * Math.min(1, s.jawOpen * 3.5);
    const tWag = THREE.MathUtils.clamp(s.tongueWag, -0.4, 0.4) * Math.min(1, s.jawOpen * 3.5);
    setBoneCharEuler(cb.lingual2, tPitch * 0.55, tWag * 0.5, 0);
    setBoneCharEuler(cb.lingual3, tPitch * 0.45, tWag * 0.5, 0);

    // Clavicles (shoulder shrug & punch protraction on Corgi; scaled so Corgi matches non-clavicle species' forward punch alignment!)
    if (cb.hasClavicle) {
      setBoneCharEuler(
        cb.clavicleL,
        0,
        THREE.MathUtils.clamp(-s.lShoulderProtract * 0.42, -0.18, 0.16),
        THREE.MathUtils.clamp(s.lShoulderShrug * 0.75, -0.16, 0.24)
      );
      setBoneCharEuler(
        cb.clavicleR,
        0,
        THREE.MathUtils.clamp(s.rShoulderProtract * 0.42, -0.16, 0.18),
        THREE.MathUtils.clamp(-s.rShoulderShrug * 0.75, -0.24, 0.16)
      );
    }

    const clavCarryL = cb.hasClavicle ? 0 : s.lShoulderShrug * 0.35;
    const clavCarryR = cb.hasClavicle ? 0 : -s.rShoulderShrug * 0.35;
    setBoneArmEuler(cb.humerusL, s.lArmSwing, s.lArmSpread, s.lArmDrop + clavCarryL);
    setBoneCharEuler(cb.radiusL, 0, s.lElbow * prof.elbowScale, 0);
    setBoneCharEuler(
      cb.carpusL,
      0,
      THREE.MathUtils.clamp(s.lWristFlex, -0.52, 0.52),
      THREE.MathUtils.clamp(s.lWristDrop, -0.45, 0.45)
    );

    setBoneArmEuler(cb.humerusR, s.rArmSwing, s.rArmSpread, s.rArmDrop + clavCarryR);
    setBoneCharEuler(cb.radiusR, 0, s.rElbow * prof.elbowScale, 0);
    setBoneCharEuler(
      cb.carpusR,
      0,
      THREE.MathUtils.clamp(s.rWristFlex, -0.52, 0.52),
      THREE.MathUtils.clamp(s.rWristDrop, -0.45, 0.45)
    );

    // Expressive finger/thumb fist-clench vs open-paw splay (Corgi 62-bone rig)
    if (cb.hasDigits) {
      const lc = THREE.MathUtils.clamp(s.lFistCurl, -0.25, 1.05);
      const rc = THREE.MathUtils.clamp(s.rFistCurl, -0.25, 1.05);
      setBoneCharEuler(cb.digitL1, 0, -lc * 0.25, -lc * 0.46);
      setBoneCharEuler(cb.digitL2, 0, -lc * 0.2, -lc * 0.52);
      setBoneCharEuler(cb.digitL3, 0, -lc * 0.15, -lc * 0.42);
      setBoneCharEuler(cb.pollexL1, 0, -lc * 0.36, -lc * 0.32);
      setBoneCharEuler(cb.pollexL2, 0, -lc * 0.3, -lc * 0.28);

      setBoneCharEuler(cb.digitR1, 0, rc * 0.25, rc * 0.46);
      setBoneCharEuler(cb.digitR2, 0, rc * 0.2, rc * 0.52);
      setBoneCharEuler(cb.digitR3, 0, rc * 0.15, rc * 0.42);
      setBoneCharEuler(cb.pollexR1, 0, rc * 0.36, rc * 0.32);
      setBoneCharEuler(cb.pollexR2, 0, rc * 0.3, rc * 0.28);
    }

    const maxKickLim = prof.maxKickFemur + 0.04;
    const maxKneeLim = prof.maxKneeBend + 0.06;
    setBoneCharEuler(
      cb.femurL,
      THREE.MathUtils.clamp(s.lLegSwing, -maxKickLim, maxKickLim * 0.78),
      THREE.MathUtils.clamp(s.lLegYaw, -0.55, 0.55),
      THREE.MathUtils.clamp(s.lLegSpread, -0.24, 0.62)
    );
    setBoneCharEuler(
      cb.tibiaL1,
      THREE.MathUtils.clamp(s.lKnee, -0.16, maxKneeLim),
      0,
      0
    );
    setBoneCharEuler(
      cb.tibiaL2,
      THREE.MathUtils.clamp(s.lAnkle, -0.32, 0.32),
      0,
      0
    );
    setBoneCharEuler(
      cb.femurR,
      THREE.MathUtils.clamp(s.rLegSwing, -maxKickLim, maxKickLim * 0.78),
      THREE.MathUtils.clamp(s.rLegYaw, -0.55, 0.55),
      THREE.MathUtils.clamp(s.rLegSpread, -0.62, 0.24)
    );
    setBoneCharEuler(
      cb.tibiaR1,
      THREE.MathUtils.clamp(s.rKnee, -0.16, maxKneeLim),
      0,
      0
    );
    setBoneCharEuler(
      cb.tibiaR2,
      THREE.MathUtils.clamp(s.rAnkle, -0.32, 0.32),
      0,
      0
    );
    setBoneCharEuler(
      cb.neckband2,
      THREE.MathUtils.clamp(s.collarSwingX, -0.55, 0.45),
      0,
      THREE.MathUtils.clamp(s.collarSwingZ, -0.5, 0.5)
    );
    // True 2-segment traveling S-wave tail across croc, otter, dino, golden, husky (no-op if species lacks tail bones)
    setBoneCharEuler(
      cb.tail1,
      THREE.MathUtils.clamp(s.tailWagX * 0.56, -0.45, 0.52),
      THREE.MathUtils.clamp(s.tailWagY * 0.56, -0.78, 0.78),
      0
    );
    setBoneCharEuler(
      cb.tail2,
      THREE.MathUtils.clamp(s.tailTipWagX * 0.48, -0.48, 0.55),
      THREE.MathUtils.clamp(s.tailTipWagY * 0.78, -0.95, 0.95),
      0
    );
  }

  private getBoneTransformInContainer(
    bone: THREE.Object3D,
    container: THREE.Object3D,
    outPos: THREE.Vector3,
    outQuat: THREE.Quaternion
  ): boolean {
    let len = 0;
    let cur: THREE.Object3D | null = bone;
    while (cur && cur !== container) {
      cur.updateMatrix();
      SCRATCH_BONE_CHAIN[len++] = cur;
      cur = cur.parent;
    }
    if (cur !== container || len === 0) return false;
    SCRATCH_CHAIN_MAT.identity();
    for (let i = len - 1; i >= 0; i--) {
      SCRATCH_CHAIN_MAT.multiply(SCRATCH_BONE_CHAIN[i].matrix);
    }
    SCRATCH_CHAIN_MAT.decompose(outPos, outQuat, SCRATCH_SCALE_VEC);
    return true;
  }

  private multiplyTopDownChain(outMat: THREE.Matrix4, chain: THREE.Object3D[]): void {
    for (let i = 0, l = chain.length; i < l; i++) {
      const n = chain[i];
      n.updateMatrix();
      outMat.multiply(n.matrix);
    }
  }

  private syncCustomBoneAttachments(rig: AnimalRig, useLeftHand = false): void {
    const cb = rig.cachedBones;
    if (!cb) return;

    // Skip cranium/thorax/grip evaluation completely when no child or attachment is visible!
    const needCranium = rig.headPivot.children.length > 0 && Boolean(cb.cranium);
    const scarfNode = rig.accessoryNodes.scarf;
    const capeNode = rig.accessoryNodes.cape;
    const wingsNode = rig.accessoryNodes.angel_wings;
    const scarfVis = scarfNode.visible;
    const capeVis = capeNode.visible;
    const wingsVis = wingsNode.visible;
    const xrayTorsoVis = rig.universalXrayTorso.visible;
    const needThorax = (scarfVis || capeVis || wingsVis || xrayTorsoVis) && Boolean(cb.thorax);
    const needGrip = rig.activeWeapon !== null || rig.chargeGlow.visible;

    if (!needCranium && !needThorax && !needGrip) return;

    const trackLeft = useLeftHand && rig.activeWeapon === null;
    const gripSubChain = trackLeft ? cb.gripLSubChain : cb.gripRSubChain;
    const gripFullChain = trackLeft ? cb.gripLFullChain : cb.gripRFullChain;

    // Evaluate shared container -> ... -> rig_thorax prefix matrix at most ONCE per fighter per frame!
    let hasThoraxMat = false;
    if (
      cb.thoraxChain &&
      (needThorax || (needCranium && cb.craniumSubChain) || (needGrip && gripSubChain))
    ) {
      SCRATCH_THORAX_MAT.identity();
      this.multiplyTopDownChain(SCRATCH_THORAX_MAT, cb.thoraxChain);
      hasThoraxMat = true;
    }

    // 1. Head accessories & active face expressions track rig_cranium
    if (needCranium) {
      let ok = false;
      if (hasThoraxMat && cb.craniumSubChain) {
        SCRATCH_CHAIN_MAT.copy(SCRATCH_THORAX_MAT);
        this.multiplyTopDownChain(SCRATCH_CHAIN_MAT, cb.craniumSubChain);
        ok = true;
      } else if (cb.craniumFullChain) {
        SCRATCH_CHAIN_MAT.identity();
        this.multiplyTopDownChain(SCRATCH_CHAIN_MAT, cb.craniumFullChain);
        ok = true;
      }
      if (ok) {
        SCRATCH_CHAIN_MAT.decompose(SCRATCH_BONE_WORLD, SCRATCH_QUAT_TMP, SCRATCH_SCALE_VEC);
        SCRATCH_BONE_DELTA_QUAT.copy(SCRATCH_QUAT_TMP).multiply(cb.invCraniumRestQuat);
        rig.headPivot.quaternion.copy(SCRATCH_BONE_DELTA_QUAT);
        SCRATCH_ATTACH_OFFSET.subVectors(
          rig.customBaseHeadPivotPos,
          rig.customCraniumRestPos
        ).applyQuaternion(SCRATCH_BONE_DELTA_QUAT);
        rig.headPivot.position.copy(SCRATCH_BONE_WORLD).add(SCRATCH_ATTACH_OFFSET);
      }
    }

    // 2. Torso/back accessories (scarf, cape, angel_wings) track rig_thorax
    if (needThorax && hasThoraxMat) {
      SCRATCH_THORAX_MAT.decompose(SCRATCH_BONE_WORLD, SCRATCH_QUAT_TMP, SCRATCH_SCALE_VEC);
      SCRATCH_BONE_DELTA_QUAT.copy(SCRATCH_QUAT_TMP).multiply(cb.invThoraxRestQuat);

      if (scarfVis) {
        scarfNode.quaternion.copy(SCRATCH_BONE_DELTA_QUAT);
        SCRATCH_ATTACH_OFFSET.subVectors(
          rig.customBaseScarfPos,
          rig.customThoraxRestPos
        ).applyQuaternion(SCRATCH_BONE_DELTA_QUAT);
        scarfNode.position.copy(SCRATCH_BONE_WORLD).add(SCRATCH_ATTACH_OFFSET);
      }
      if (capeVis) {
        if (rig.customBaseCapeRotX !== 0) {
          SCRATCH_BASE_CAPE_QUAT.setFromAxisAngle(SCRATCH_X_AXIS, rig.customBaseCapeRotX);
          capeNode.quaternion.copy(SCRATCH_BONE_DELTA_QUAT).multiply(SCRATCH_BASE_CAPE_QUAT);
        } else {
          capeNode.quaternion.copy(SCRATCH_BONE_DELTA_QUAT);
        }
        SCRATCH_ATTACH_OFFSET.subVectors(
          rig.customBaseCapePos,
          rig.customThoraxRestPos
        ).applyQuaternion(SCRATCH_BONE_DELTA_QUAT);
        capeNode.position.copy(SCRATCH_BONE_WORLD).add(SCRATCH_ATTACH_OFFSET);
      }
      if (wingsVis) {
        wingsNode.quaternion.copy(SCRATCH_BONE_DELTA_QUAT);
        SCRATCH_ATTACH_OFFSET.subVectors(
          rig.customBaseWingsPos,
          rig.customThoraxRestPos
        ).applyQuaternion(SCRATCH_BONE_DELTA_QUAT);
        wingsNode.position.copy(SCRATCH_BONE_WORLD).add(SCRATCH_ATTACH_OFFSET);
      }
      if (xrayTorsoVis) {
        rig.universalXrayTorso.quaternion.copy(SCRATCH_BONE_DELTA_QUAT);
        rig.universalXrayTorso.position.copy(SCRATCH_BONE_WORLD);
      }
    }

    // 3. True Hand-Bone Weapon IK & bare-handed chargeGlow: exact physical forearm->grip orthonormal basis!
    if (needGrip) {
      let ok = false;
      const radiusBone = trackLeft ? cb.radiusL?.bone : cb.radiusR?.bone;
      const gripBinding = trackLeft ? cb.gripL : cb.gripR;
      let hasElbowPos = false;
      const chain = hasThoraxMat && gripSubChain ? gripSubChain : gripFullChain;
      if (chain) {
        if (hasThoraxMat && gripSubChain) {
          SCRATCH_CHAIN_MAT.copy(SCRATCH_THORAX_MAT);
        } else {
          SCRATCH_CHAIN_MAT.identity();
        }
        for (let i = 0, l = chain.length; i < l; i++) {
          const n = chain[i];
          n.updateMatrix();
          SCRATCH_CHAIN_MAT.multiply(n.matrix);
          if (n === radiusBone) {
            SCRATCH_ELBOW_POS.setFromMatrixPosition(SCRATCH_CHAIN_MAT);
            hasElbowPos = true;
          }
        }
        ok = true;
      }
      if (ok) {
        const s = rig.customSkelState;
        SCRATCH_GRIP_POS.setFromMatrixPosition(SCRATCH_CHAIN_MAT);
        rig.weaponMount.position.copy(SCRATCH_GRIP_POS);

        if (gripBinding) {
          SCRATCH_QUAT_TMP.setFromRotationMatrix(SCRATCH_CHAIN_MAT);
          SCRATCH_BONE_DELTA_QUAT.copy(SCRATCH_QUAT_TMP).multiply(
            getBindingInvRestWorldQuat(gripBinding)
          );
        } else {
          SCRATCH_BONE_DELTA_QUAT.identity();
        }

        if (hasElbowPos) {
          SCRATCH_FOREARM_DIR.subVectors(SCRATCH_GRIP_POS, SCRATCH_ELBOW_POS);
          if (SCRATCH_FOREARM_DIR.lengthSq() > 1e-6) {
            SCRATCH_FOREARM_DIR.normalize();
          } else {
            SCRATCH_FOREARM_DIR.set(0, 0, 1).applyQuaternion(SCRATCH_BONE_DELTA_QUAT).normalize();
          }
        } else {
          SCRATCH_FOREARM_DIR.set(0, 0, 1).applyQuaternion(SCRATCH_BONE_DELTA_QUAT).normalize();
        }

        // Anatomical thumb-up plane vector (always orthogonal to forearm across 360° sagittal 'XZY' shoulder motion)
        SCRATCH_FIST_UP_HINT.set(0, 0, 1).applyQuaternion(SCRATCH_BONE_DELTA_QUAT);
        SCRATCH_WEP_RIGHT.crossVectors(SCRATCH_FIST_UP_HINT, SCRATCH_FOREARM_DIR);
        if (SCRATCH_WEP_RIGHT.lengthSq() < 1e-6) {
          SCRATCH_FIST_UP_HINT.set(0, 1, 0).applyQuaternion(SCRATCH_BONE_DELTA_QUAT);
          SCRATCH_WEP_RIGHT.crossVectors(SCRATCH_FIST_UP_HINT, SCRATCH_FOREARM_DIR);
        }
        SCRATCH_WEP_RIGHT.normalize();
        SCRATCH_WEP_UP.crossVectors(SCRATCH_FOREARM_DIR, SCRATCH_WEP_RIGHT).normalize();
        SCRATCH_WEP_BASIS.makeBasis(SCRATCH_WEP_RIGHT, SCRATCH_WEP_UP, SCRATCH_FOREARM_DIR);
        rig.weaponMount.quaternion.setFromRotationMatrix(SCRATCH_WEP_BASIS);

        const baseGripPitch = getWeaponBaseGripPitch(rig.activeWeapon);
        const rx = baseGripPitch + s.weaponRotX;
        const ry = s.weaponRotY;
        const rz = s.weaponRotZ;
        if (Math.abs(rx) > 1e-5 || Math.abs(ry) > 1e-5 || Math.abs(rz) > 1e-5) {
          SCRATCH_CHAR_EULER.set(rx, ry, rz, 'YXZ');
          SCRATCH_WEP_OFFSET_QUAT.setFromEuler(SCRATCH_CHAR_EULER);
          rig.weaponMount.quaternion.multiply(SCRATCH_WEP_OFFSET_QUAT);
        }
      }
    }
  }

  private setCustomEyeExpression(
    rig: AnimalRig,
    mode: 'neutral' | 'blink' | 'squint' | 'dazed'
  ): void {
    const extras = rig.customExtras;
    const hasNativeSwap = Boolean(
      extras && (extras.eyesDazed.length > 0 || extras.eyesSquint.length > 0)
    );

    if (hasNativeSwap && extras) {
      const showDazed = mode === 'dazed' && extras.eyesDazed.length > 0;
      const showSquint =
        !showDazed && (mode === 'squint' || mode === 'blink') && extras.eyesSquint.length > 0;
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
      return;
    }

    // Universal 3D eye expressions for the 5 auto-rigged GLBs (croc, otter, dino, golden, husky)
    const eyeSpec = CUSTOM_GLB_EYE_SPECS[rig.animal];
    if (eyeSpec?.hasBuiltInShades) {
      // Croc wears built-in dark shades (Croc8/9/10); keep shades intact and display crisp KO × × on dazed!
      if (rig.customExprBlinkGroup) rig.customExprBlinkGroup.visible = false;
      if (rig.customExprSquintGroup) rig.customExprSquintGroup.visible = false;
      if (rig.customExprDazedGroup) rig.customExprDazedGroup.visible = mode === 'dazed';
      return;
    }

    const showDazed = mode === 'dazed' && Boolean(rig.customExprDazedGroup);
    const showSquint = !showDazed && mode === 'squint' && Boolean(rig.customExprSquintGroup);
    const showBlink = !showDazed && !showSquint && mode === 'blink' && Boolean(rig.customExprBlinkGroup);
    const showNeutral = eyeSpec?.keepNeutralEyesVisible ? true : !showDazed && !showSquint && !showBlink;

    const neutralEyes =
      extras && extras.eyeMeshes && extras.eyeMeshes.length > 0
        ? extras.eyeMeshes
        : extras?.eyesNeutral ?? [];
    for (let i = 0; i < neutralEyes.length; i++) {
      neutralEyes[i].visible = showNeutral;
    }
    if (rig.customExprBlinkGroup) rig.customExprBlinkGroup.visible = showBlink;
    if (rig.customExprSquintGroup) rig.customExprSquintGroup.visible = showSquint;
    if (rig.customExprDazedGroup) rig.customExprDazedGroup.visible = showDazed;
  }

  private setCustomXrayState(rig: AnimalRig, active: boolean, flashOn: boolean): void {
    const extras = rig.customExtras;
    if (!extras) return;
    if (!active && !rig.customXrayDimmed) return;

    const showXray = active && flashOn;
    const hasNativeXray = extras.xrayMeshes.length > 0;

    // 1. Native Corgi X-ray skeleton OR Universal 3D Cartoon X-Ray Skeleton Core (0 shader recompiles!)
    if (hasNativeXray) {
      for (let i = 0; i < extras.xrayMeshes.length; i++) {
        const xm = extras.xrayMeshes[i];
        xm.visible = showXray;
        if (showXray && xm.renderOrder !== 12) {
          xm.renderOrder = 12;
        }
      }
      rig.universalXraySkull.visible = false;
      rig.universalXrayTorso.visible = false;
    } else {
      rig.universalXraySkull.visible = showXray;
      rig.universalXrayTorso.visible = showXray;
    }

    // 2. Hide fur shells during X-ray flash; render opaque electric-navy silhouette with depthWrite=false
    // so internal 3D bones self-depth-test cleanly inside the body with ZERO m.transparent shader recompilation!
    for (let i = 0; i < extras.furShellMeshes.length; i++) {
      extras.furShellMeshes[i].visible = !showXray;
    }
    for (let i = 0; i < extras.coatMeshes.length; i++) {
      const rawMat = extras.coatMeshes[i].material;
      const mats = Array.isArray(rawMat) ? rawMat : [rawMat];
      for (const m of mats) {
        if (!m) continue;
        m.depthWrite = !showXray;
        if (showXray && m instanceof THREE.MeshPhysicalMaterial) {
          m.color.setHex(0x050c1a);
          m.emissive.setHex(0x0b3b66);
          m.emissiveIntensity = 0.56;
        }
      }
    }
    rig.customXrayDimmed = active;
    if (!showXray) {
      this.applySkinAndChill(rig);
    }
  }

  private applyWingFlutter(rig: AnimalRig, targetFlap: number, dt: number): void {
    if (!rig.accessoryNodes.angel_wings.visible) return;
    stepSpring1D(rig.curWingFlap, rig.wingFlapVel, targetFlap, 26, 0.56, dt);
    rig.curWingFlap = SCRATCH_SPRING_VAL;
    rig.wingFlapVel = SCRATCH_SPRING_VEL;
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

  public disposeRig(rig: AnimalRig): void {
    if (rig.customMixer) {
      rig.customMixer.stopAllAction();
      rig.customMixer = null;
    }
    this.clearCustomFaceExpressions(rig);
    disposeRigHierarchy(rig.root);
    const detachedCandidates: THREE.Object3D[] = [
      rig.crownMesh,
      rig.dizzyRing,
      rig.powerAura,
      rig.ultAuraGroup,
      rig.reviveHaloGroup,
      rig.streakFlameGroup,
      rig.frozenCube,
      rig.shockRing,
      rig.universalXraySkull,
      rig.universalXrayTorso,
      rig.guardBubbleMesh,
      rig.chargeGlow,
      rig.exhaustSweatGroup,
      rig.contactShadow,
      rig.localRing,
      rig.teamRing,
      rig.nameSprite,
      rig.speechSprite,
      ...Object.values(rig.accessoryNodes),
      ...rig.weaponCache.values(),
    ];
    for (let i = 0; i < detachedCandidates.length; i++) {
      const node = detachedCandidates[i];
      if (node && !node.parent) {
        disposeRigHierarchy(node);
      }
    }
    rig.weaponCache.clear();
    rig.weaponHandles.clear();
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
    scarfX: number,
    scarfZ: number,
    capeX: number,
    capeZ: number
  ): void {
    const bodyOmega = speed >= 32 ? 80 : speed * 1.25;
    const bodyZeta = speed >= 32 ? 0.96 : 0.85;
    stepSpring1D(rig.curBodyY, rig.bodyVelY, bodyY, bodyOmega, bodyZeta, dt);
    rig.curBodyY = SCRATCH_SPRING_VAL;
    rig.bodyVelY = SCRATCH_SPRING_VEL;

    stepSpring1D(rig.curBodyRotX, rig.bodyRotVelX, bodyRotX, bodyOmega, bodyZeta, dt);
    rig.curBodyRotX = SCRATCH_SPRING_VAL;
    rig.bodyRotVelX = SCRATCH_SPRING_VEL;

    stepSpring1D(rig.curBodyRotY, rig.bodyRotVelY, bodyRotY, bodyOmega, bodyZeta, dt);
    rig.curBodyRotY = SCRATCH_SPRING_VAL;
    rig.bodyRotVelY = SCRATCH_SPRING_VEL;

    stepSpring1D(rig.curBodyRotZ, rig.bodyRotVelZ, bodyRotZ, bodyOmega, bodyZeta, dt);
    rig.curBodyRotZ = SCRATCH_SPRING_VAL;
    rig.bodyRotVelZ = SCRATCH_SPRING_VEL;

    // 2nd-order billowing cloth dynamics for wool scarf & hero cape (evaluated only when equipped!)
    const scarfVis = rig.accessoryNodes.scarf.visible;
    const capeVis = rig.accessoryNodes.cape.visible;
    if (scarfVis || capeVis) {
      const clothLift = THREE.MathUtils.clamp(-rig.bodyVelY * 0.12, -0.18, 0.34);
      const clothSwayZ = THREE.MathUtils.clamp(-rig.bodyRotVelY * 0.025, -0.35, 0.35);
      if (scarfVis) {
        stepSpring1D(rig.curScarfX, rig.scarfVelX, scarfX + clothLift, 16, 0.48, dt);
        rig.curScarfX = SCRATCH_SPRING_VAL;
        rig.scarfVelX = SCRATCH_SPRING_VEL;
        stepSpring1D(rig.curScarfZ, rig.scarfVelZ, scarfZ + clothSwayZ, 16, 0.48, dt);
        rig.curScarfZ = SCRATCH_SPRING_VAL;
        rig.scarfVelZ = SCRATCH_SPRING_VEL;
        rig.scarfTailPivot.rotation.set(rig.curScarfX, 0, rig.curScarfZ);
      }
      if (capeVis) {
        stepSpring1D(rig.curCapeX, rig.capeVelX, capeX + clothLift * 1.15, 14.5, 0.44, dt);
        rig.curCapeX = SCRATCH_SPRING_VAL;
        rig.capeVelX = SCRATCH_SPRING_VEL;
        stepSpring1D(rig.curCapeZ, rig.capeVelZ, capeZ + clothSwayZ * 1.1, 14.5, 0.44, dt);
        rig.curCapeZ = SCRATCH_SPRING_VAL;
        rig.capeVelZ = SCRATCH_SPRING_VEL;
        rig.capePivot.rotation.set(rig.curCapeX, 0, rig.curCapeZ);
      }
    }

    rig.bodyPivot.position.y = rig.curBodyY;
    rig.bodyPivot.scale.set(sxz, sy, sxz);
    rig.bodyPivot.rotation.set(rig.curBodyRotX, rig.curBodyRotY, rig.curBodyRotZ);
    const baseHeadScale = rig.customGlbFit ? rig.customGlbFit.headScale : 1;
    if (!rig.customExtras?.hasSkeleton) {
      rig.headPivot.rotation.set(0, 0, 0);
    }
    rig.headPivot.scale.setScalar(baseHeadScale);
  }

  private syncEquippedWeapon(rig: AnimalRig, weaponType: WeaponType | null): void {
    if (rig.activeWeapon === weaponType) return;
    if (rig.activeWeapon) {
      const oldMesh = rig.weaponCache.get(rig.activeWeapon);
      if (oldMesh) {
        oldMesh.visible = false;
        oldMesh.parent?.remove(oldMesh);
      }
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
      if (handle.fuseSpark) {
        handle.fuseSpark.name = '__fuseSpark';
      }
      if (handle.bombDangerAura) {
        handle.bombDangerAura.name = '__bombAura';
      }
      if (handle.bombDangerRing) {
        handle.bombDangerRing.name = '__bombRing';
      }
      if (handle.candyOrbiters) {
        handle.candyOrbiters.name = '__candyOrbiters';
        for (let i = 0; i < handle.candyOrbiters.children.length; i++) {
          handle.candyOrbiters.children[i].name = '__candyStar';
        }
      }
      const enrichedHandle: WeaponModelHandle = {
        ...handle,
        turbineFanL: group.getObjectByName('turbineFanL') ?? null,
        turbineFanR: group.getObjectByName('turbineFanR') ?? null,
      };
      freezeStaticSubtreeMatrices(group, HELD_WEAPON_DYNAMIC_NAMES);
      cached = group;
      rig.weaponCache.set(weaponType, cached);
      rig.weaponHandles.set(weaponType, enrichedHandle);
    }
    if (cached.parent !== rig.weaponMount) {
      rig.weaponMount.add(cached);
    }
    cached.visible = true;
  }

  /**
   * Builds crisp 3D blink (- -), happy squint (^ ^), and KO/dazed (× ×) expression overlays
   * anchored inside rig.headPivot (tracking rig_cranium with zero drift) for the 5 auto-rigged GLB species.
   */
  private buildCustomFaceExpressions(rig: AnimalRig): void {
    this.clearCustomFaceExpressions(rig);

    const preset = CUSTOM_GLB_SPECIES_ANCHORS[rig.animal];
    const spec = CUSTOM_GLB_EYE_SPECS[rig.animal];
    const headScale = preset?.headScale ?? rig.customGlbFit?.headScale ?? 0.72;
    const hpX = preset ? preset.headPivot[0] : 0;
    const hpY = preset ? preset.headPivot[1] : (rig.customGlbFit?.eyeY ?? 0.48) - 0.055 * headScale;
    const hpZ = preset ? preset.headPivot[2] : rig.customGlbFit?.headCenterZ ?? 0.04;

    let lx: number;
    let ly: number;
    let lz: number;
    let yaw: number;
    let radius: number;

    if (spec) {
      lx = (spec.leftPos[0] - hpX) / headScale;
      ly = (spec.leftPos[1] - hpY) / headScale;
      lz = (spec.leftPos[2] - hpZ) / headScale;
      yaw = spec.yaw;
      radius = spec.radius / headScale;
    } else if (rig.customExtras?.eyeLocalBounds) {
      const b = rig.customExtras.eyeLocalBounds;
      lx = (b.width * 0.34 - hpX) / headScale;
      ly = (b.center.y - hpY) / headScale;
      lz = (b.frontZ + 0.008 - hpZ) / headScale;
      yaw = 0.22;
      radius = Math.max(0.025, Math.min(0.055, b.height * 0.45)) / headScale;
    } else {
      return;
    }

    const blinkGroup = new THREE.Group();
    const squintGroup = new THREE.Group();
    const dazedGroup = new THREE.Group();
    blinkGroup.visible = false;
    squintGroup.visible = false;
    dazedGroup.visible = false;

    const darkLashMat = new THREE.MeshStandardMaterial({
      color: 0x191522,
      roughness: 0.42,
      metalness: 0.04,
    });
    darkLashMat.userData.noSkin = true;

    // On Croc's dark built-in sunglasses, use crisp luminous off-white × × so KO reads unmistakably!
    const dazedMat = spec?.hasBuiltInShades
      ? new THREE.MeshBasicMaterial({ color: 0xfff8e7 })
      : darkLashMat;
    dazedMat.userData.noSkin = true;

    const barThick = radius * 0.27;
    const barDepth = radius * 0.22;
    const capSpec = spec?.eyelidCap;
    const lidCapMat = capSpec
      ? new THREE.MeshPhysicalMaterial({
          color: capSpec.colorHex,
          roughness: 0.86,
          metalness: 0.0,
          sheen: 0.78,
          sheenRoughness: 0.42,
          sheenColor: new THREE.Color(capSpec.colorHex).lerp(COLOR_WHITE, 0.35),
        })
      : null;
    const koBackingMat = capSpec
      ? new THREE.MeshStandardMaterial({ color: 0xf6f6f2, roughness: 0.32, metalness: 0.0 })
      : null;
    if (koBackingMat) {
      koBackingMat.userData.noSkin = true;
    }

    for (const side of [-1, 1] as const) {
      // side = +1 is anatomical Left (+X), side = -1 is anatomical Right (-X)
      const ex = side * lx;
      const eyYaw = side * yaw;

      // 1. Subtle curved blink line (- -) & 2. Cheerful upward happy crescent (^ ^)
      if (!spec?.hasBuiltInShades) {
        if (capSpec && lidCapMat) {
          // Skin-matched curved eyelid dome hugging Dino0's side-set white sclera while keeping Dino0's green brow hood intact
          const capX = (side * capSpec.center[0] - hpX) / headScale;
          const capY = (capSpec.center[1] - hpY) / headScale;
          const capZ = (capSpec.center[2] - hpZ) / headScale;
          const rx = capSpec.radii[0] / headScale;
          const ry = capSpec.radii[1] / headScale;
          const rz = capSpec.radii[2] / headScale;

          const makeCap = (): THREE.Mesh => {
            const capGeo = new THREE.SphereGeometry(1, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.56);
            capGeo.rotateX(Math.PI / 2);
            const cap = new THREE.Mesh(capGeo, lidCapMat);
            cap.scale.set(rx, ry, rz);
            return cap;
          };

          const bEye = new THREE.Group();
          bEye.position.set(capX, capY, capZ);
          bEye.rotation.y = eyYaw;
          bEye.add(makeCap());
          const bArc = new THREE.Mesh(
            new THREE.TorusGeometry(radius * 0.88, barThick * 0.56, 8, 16, Math.PI * 0.72),
            darkLashMat
          );
          bArc.rotation.z = Math.PI + Math.PI * 0.14;
          bArc.position.set(0, radius * 0.38, rz * 1.02);
          bEye.add(bArc);
          blinkGroup.add(bEye);

          const sEye = new THREE.Group();
          sEye.position.set(capX, capY, capZ);
          sEye.rotation.y = eyYaw;
          sEye.add(makeCap());
          const arcSpan = Math.PI * 0.82;
          const sArc = new THREE.Mesh(
            new THREE.TorusGeometry(radius * 0.8, barThick * 0.62, 8, 18, arcSpan),
            darkLashMat
          );
          sArc.rotation.z = (Math.PI - arcSpan) * 0.5;
          sArc.position.set(0, -radius * 0.26, rz * 1.03);
          sEye.add(sArc);
          for (const endA of [(Math.PI - arcSpan) * 0.5, (Math.PI + arcSpan) * 0.5]) {
            const capDot = new THREE.Mesh(new THREE.SphereGeometry(barThick * 0.62, 8, 6), darkLashMat);
            capDot.position.set(
              Math.cos(endA) * radius * 0.8,
              Math.sin(endA) * radius * 0.8 - radius * 0.26,
              rz * 1.03
            );
            sEye.add(capDot);
          }
          squintGroup.add(sEye);
        } else {
          const bEye = new THREE.Group();
          bEye.position.set(ex, ly, lz);
          bEye.rotation.y = eyYaw;
          const bArc = new THREE.Mesh(
            new THREE.TorusGeometry(radius * 0.92, barThick * 0.56, 8, 16, Math.PI * 0.7),
            darkLashMat
          );
          bArc.rotation.z = Math.PI + Math.PI * 0.15;
          bArc.position.y = radius * 0.45;
          bEye.add(bArc);
          blinkGroup.add(bEye);

          const sEye = new THREE.Group();
          sEye.position.set(ex, ly, lz);
          sEye.rotation.y = eyYaw;
          const arcSpan = Math.PI * 0.84;
          const sArc = new THREE.Mesh(
            new THREE.TorusGeometry(radius * 0.86, barThick * 0.62, 8, 18, arcSpan),
            darkLashMat
          );
          sArc.rotation.z = (Math.PI - arcSpan) * 0.5;
          sArc.position.y = -radius * 0.22;
          sEye.add(sArc);
          for (const endA of [(Math.PI - arcSpan) * 0.5, (Math.PI + arcSpan) * 0.5]) {
            const cap = new THREE.Mesh(new THREE.SphereGeometry(barThick * 0.62, 8, 6), darkLashMat);
            cap.position.set(Math.cos(endA) * radius * 0.86, Math.sin(endA) * radius * 0.86 - radius * 0.22, 0);
            sEye.add(cap);
          }
          squintGroup.add(sEye);
        }
      }

      // 3. Bold 3D KO / dazed × ×
      const xEye = new THREE.Group();
      if (capSpec && koBackingMat) {
        const capX = (side * capSpec.center[0] - hpX) / headScale;
        const capY = (capSpec.center[1] - hpY) / headScale;
        const capZ = (capSpec.center[2] - hpZ) / headScale;
        const rx = capSpec.radii[0] / headScale;
        const ry = capSpec.radii[1] / headScale;
        const rz = capSpec.radii[2] / headScale;
        xEye.position.set(capX, capY, capZ);
        xEye.rotation.y = eyYaw;
        const backGeo = new THREE.SphereGeometry(1, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.56);
        backGeo.rotateX(Math.PI / 2);
        const backCap = new THREE.Mesh(backGeo, koBackingMat);
        backCap.scale.set(rx, ry, rz);
        xEye.add(backCap);
        for (const rot of [Math.PI / 4, -Math.PI / 4]) {
          const bar = new THREE.Mesh(
            new THREE.BoxGeometry(radius * 1.75, barThick * 1.15, barDepth),
            dazedMat
          );
          bar.position.z = rz * 1.04;
          bar.rotation.z = rot;
          xEye.add(bar);
        }
      } else {
        xEye.position.set(ex, ly, lz + radius * 0.06);
        xEye.rotation.y = eyYaw;
        for (const rot of [Math.PI / 4, -Math.PI / 4]) {
          const bar = new THREE.Mesh(
            new THREE.BoxGeometry(radius * 1.85, barThick * 1.15, barDepth),
            dazedMat
          );
          bar.rotation.z = rot;
          xEye.add(bar);
        }
      }
      dazedGroup.add(xEye);
    }

    rig.headPivot.add(blinkGroup);
    rig.headPivot.add(squintGroup);
    rig.headPivot.add(dazedGroup);
    rig.customExprBlinkGroup = blinkGroup;
    rig.customExprSquintGroup = squintGroup;
    rig.customExprDazedGroup = dazedGroup;
  }

  private static sharedStreakAssets: {
    baseRingGeo: THREE.RingGeometry;
    baseRingMat: THREE.MeshBasicMaterial;
    outerRingGeo: THREE.RingGeometry;
    outerRingMat: THREE.MeshBasicMaterial;
    flameGeo: THREE.SphereGeometry;
    orangeEmberMat: THREE.MeshStandardMaterial;
    goldEmberMat: THREE.MeshStandardMaterial;
    sparkGeo: THREE.OctahedronGeometry;
    sparkMat: THREE.MeshBasicMaterial;
  } | null = null;

  private populateStreakFlameGroup(group: THREE.Group): void {
    let a = AnimalMeshFactory.sharedStreakAssets;
    if (!a) {
      const baseRingGeo = new THREE.RingGeometry(0.44, 0.56, 28);
      const outerRingGeo = new THREE.RingGeometry(0.6, 0.67, 6);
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
      const sparkGeo = new THREE.OctahedronGeometry(0.032, 0);

      const baseRingMat = new THREE.MeshBasicMaterial({
        color: 0xff9f1c,
        transparent: true,
        opacity: 0.54,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const outerRingMat = new THREE.MeshBasicMaterial({
        color: 0xffd166,
        transparent: true,
        opacity: 0.38,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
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
      const sparkMat = new THREE.MeshBasicMaterial({
        color: 0xffe066,
        transparent: true,
        opacity: 0.88,
        depthWrite: false,
      });
      for (const g of [baseRingGeo, outerRingGeo, flameGeo, sparkGeo]) {
        g.userData.sharedRigCache = true;
      }
      for (const m of [baseRingMat, outerRingMat, orangeEmberMat, goldEmberMat, sparkMat]) {
        m.userData.sharedRigCache = true;
      }
      a = {
        baseRingGeo,
        baseRingMat,
        outerRingGeo,
        outerRingMat,
        flameGeo,
        orangeEmberMat,
        goldEmberMat,
        sparkGeo,
        sparkMat,
      };
      AnimalMeshFactory.sharedStreakAssets = a;
    }

    const baseRing = new THREE.Mesh(a.baseRingGeo, a.baseRingMat);
    baseRing.rotation.x = -Math.PI / 2;
    baseRing.position.y = -0.42;
    baseRing.renderOrder = 4;
    group.add(baseRing);

    const outerRing = new THREE.Mesh(a.outerRingGeo, a.outerRingMat);
    outerRing.rotation.x = -Math.PI / 2;
    outerRing.position.y = -0.415;
    outerRing.renderOrder = 4;
    group.add(outerRing);

    const wisps: THREE.Mesh[] = [];
    for (let i = 0; i < 8; i++) {
      const wisp = new THREE.Mesh(a.flameGeo, i % 2 === 0 ? a.orangeEmberMat : a.goldEmberMat);
      wisp.renderOrder = 15;
      group.add(wisp);
      wisps.push(wisp);
    }

    const embers: THREE.Mesh[] = [];
    for (let i = 0; i < 10; i++) {
      const mote = new THREE.Mesh(a.sparkGeo, i % 3 === 0 ? a.goldEmberMat : a.sparkMat);
      mote.renderOrder = 16;
      group.add(mote);
      embers.push(mote);
    }

    group.userData.baseRing = baseRing;
    group.userData.outerRing = outerRing;
    group.userData.wisps = wisps;
    group.userData.embers = embers;
  }

  private static sharedAccPalette: Record<string, THREE.Material> | null = null;
  private static sharedAccProtos = new Map<string, THREE.Group>();
  private static readonly DYNAMIC_ACC_PIVOTS: ReadonlySet<string> = new Set([
    '__scarfTailPivot',
    '__capePivot',
    '__wingLeftPivot',
    '__wingRightPivot',
    '__santaPomPivot',
    '__antlerBell_0',
    '__antlerBell_1',
  ]);

  private static getAccPalette(): Record<string, THREE.Material> {
    if (AnimalMeshFactory.sharedAccPalette) return AnimalMeshFactory.sharedAccPalette;
    const pal: Record<string, THREE.Material> = {
      leatherMat: makePbrMaterial('stitchedLeather', {
        color: 0x6b3e23,
        repeatX: 4,
        repeatY: 1.5,
        roughness: 0.58,
        normalStrength: 0.9,
      }),
      brassMat: makePbrMaterial('ceramicGlazeBrass', {
        color: 0xf4b942,
        repeatX: 2,
        repeatY: 1,
        roughness: 0.24,
        metalness: 0.84,
        clearcoat: 0.45,
      }),
      royalGoldMat: makePbrMaterial('brushedGoldMetal', {
        color: 0xffd54f,
        repeatX: 3,
        repeatY: 1.5,
        roughness: 0.2,
        metalness: 0.88,
        clearcoat: 0.52,
        clearcoatRoughness: 0.16,
        emissive: new THREE.Color(0x6e4700),
        emissiveIntensity: 0.16,
      }),
      chromeMetalMat: makePbrMaterial('brushedGoldMetal', {
        color: 0xe6edf7,
        repeatX: 2,
        repeatY: 1,
        roughness: 0.16,
        metalness: 0.92,
        clearcoat: 0.65,
      }),
      tortoiseFrameMat: makePbrMaterial('ceramicGlazeBrass', {
        color: 0x472815,
        repeatX: 2,
        repeatY: 2,
        roughness: 0.18,
        metalness: 0.08,
        clearcoat: 0.94,
        clearcoatRoughness: 0.08,
      }),
      cyanGlassMat: new THREE.MeshPhysicalMaterial({
        color: 0x5ce1f5,
        roughness: 0.04,
        metalness: 0.1,
        ior: 1.52,
        reflectivity: 0.95,
        clearcoat: 1.0,
        clearcoatRoughness: 0.03,
        transparent: true,
        opacity: 0.86,
      }),
      darkShadesMat: acrylicMat(0x10131c, 0.03),
      glintBarMat: new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.68,
      }),
      rubyGemMat: new THREE.MeshPhysicalMaterial({
        color: 0xff2452,
        roughness: 0.05,
        metalness: 0.08,
        ior: 1.62,
        clearcoat: 1.0,
        clearcoatRoughness: 0.03,
        emissive: new THREE.Color(0x8a0e2a),
        emissiveIntensity: 0.3,
      }),
      sapphireGemMat: new THREE.MeshPhysicalMaterial({
        color: 0x2e86ff,
        roughness: 0.05,
        metalness: 0.08,
        ior: 1.62,
        clearcoat: 1.0,
        clearcoatRoughness: 0.03,
        emissive: new THREE.Color(0x0d3b8c),
        emissiveIntensity: 0.28,
      }),
      emeraldGemMat: new THREE.MeshPhysicalMaterial({
        color: 0x10b981,
        roughness: 0.05,
        metalness: 0.08,
        ior: 1.62,
        clearcoat: 1.0,
        clearcoatRoughness: 0.03,
        emissive: new THREE.Color(0x065f46),
        emissiveIntensity: 0.28,
      }),
      knitRed: knitMat('#e63946', 3.5, 2.5),
      knitCream: knitMat('#fff3dc', 4.5, 1.8),
      scarfPrimary: knitMat('#ff4d6d', 4.0, 2.0),
      scarfStripe: knitMat('#ffd166', 3.0, 2.0),
      capeMat: makePbrMaterial('weatheredCanvasSail', {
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
      }),
      royalVelvetMat: plushMat('#c9184a', 0.76),
      ermineTrimMat: plushMat('#fff9f0', 0.85),
      pearlTipMat: acrylicMat(0xfffdf7, 0.06),
      wingFeatherMat: new THREE.MeshPhysicalMaterial({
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
      }),
      wingCovertMat: new THREE.MeshPhysicalMaterial({
        color: 0xfff3d1,
        map: getPlushTextures().albedoMap,
        roughness: 0.58,
        metalness: 0.05,
        sheen: 1.0,
        sheenRoughness: 0.3,
        sheenColor: new THREE.Color(0xffe699),
        emissive: new THREE.Color(0x523c12),
        emissiveIntensity: 0.1,
      }),
      redVelvetMat: makePbrMaterial('redVelvetPlush', {
        color: 0xd91e36,
        repeatX: 3,
        repeatY: 3,
        roughness: 0.78,
        metalness: 0.02,
        sheen: 1.0,
        sheenRoughness: 0.28,
        sheenColor: new THREE.Color(0xffb8c6),
      }),
      snowFurTrimMat: makePbrMaterial('snowDriftFrost', {
        color: 0xfffcf5,
        repeatX: 4,
        repeatY: 2,
        roughness: 0.88,
        metalness: 0.0,
        sheen: 1.0,
        sheenRoughness: 0.36,
        sheenColor: new THREE.Color(0xffffff),
      }),
      antlerWoodMat: makePbrMaterial('agedOakPlanks', {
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
      }),
      antlerTipMat: plushMat('#efd8bc', 0.8),
      hollyLeafMat: makePbrMaterial('pineNeedles', {
        color: 0x1b7a43,
        repeatX: 2,
        repeatY: 2,
        roughness: 0.52,
        clearcoat: 0.36,
      }),
      bellSlitMat: acrylicMat('#1b1410', 0.12),
    };
    for (const m of Object.values(pal)) {
      m.userData.sharedRigCache = true;
    }
    AnimalMeshFactory.sharedAccPalette = pal;
    return pal;
  }

  private static getSharedAccessoryProto(
    slot: Exclude<AccessoryId, 'none'>,
    isReptile: boolean
  ): THREE.Group {
    const cacheKey = slot === 'sunglasses' ? (isReptile ? 'sunglasses_rep' : 'sunglasses_mam') : slot;
    const existing = AnimalMeshFactory.sharedAccProtos.get(cacheKey);
    if (existing) return existing;

    const p = AnimalMeshFactory.getAccPalette();
    const proto = new THREE.Group();

    if (slot === 'goggles') {
      const strap = new THREE.Mesh(new THREE.TorusGeometry(0.365, 0.034, 12, 36), p.leatherMat);
      strap.rotation.x = Math.PI / 2 - 0.35;
      strap.position.set(0, 0.15, 0.0);
      strap.castShadow = true;
      proto.add(strap);

      const buckleGeo = new THREE.BoxGeometry(0.022, 0.068, 0.052);
      for (const side of [-1, 1]) {
        const buckle = new THREE.Mesh(buckleGeo, p.brassMat);
        buckle.position.set(side * 0.366, 0.15, 0.01);
        buckle.rotation.x = -0.35;
        proto.add(buckle);
      }

      const goggleBridge = new THREE.Mesh(new THREE.BoxGeometry(0.088, 0.03, 0.034), p.brassMat);
      goggleBridge.position.set(0, 0.21, 0.342);
      goggleBridge.rotation.x = -0.35;
      proto.add(goggleBridge);

      const cupGeo = new THREE.CylinderGeometry(0.088, 0.095, 0.048, 20);
      const rimGeo = new THREE.TorusGeometry(0.085, 0.018, 12, 24);
      const innerGeo = new THREE.TorusGeometry(0.074, 0.008, 8, 20);
      const lensGeo = new THREE.SphereGeometry(0.078, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.42);
      const glintGeo = new THREE.PlaneGeometry(0.056, 0.015);
      for (const side of [-1, 1]) {
        const cup = new THREE.Mesh(cupGeo, p.leatherMat);
        cup.rotation.x = Math.PI / 2 - 0.35;
        cup.rotation.z = side * -0.2;
        cup.position.set(side * 0.125, 0.205, 0.322);
        cup.castShadow = true;
        proto.add(cup);

        const rim = new THREE.Mesh(rimGeo, p.brassMat);
        rim.position.set(side * 0.125, 0.212, 0.34);
        rim.rotation.x = -0.35;
        rim.rotation.y = side * 0.2;
        rim.castShadow = true;
        proto.add(rim);

        const innerRing = new THREE.Mesh(innerGeo, p.chromeMetalMat);
        innerRing.position.set(side * 0.125, 0.214, 0.348);
        innerRing.rotation.x = -0.35;
        innerRing.rotation.y = side * 0.2;
        proto.add(innerRing);

        const lens = new THREE.Mesh(lensGeo, p.cyanGlassMat);
        lens.rotation.x = Math.PI / 2 - 0.35;
        lens.rotation.z = side * -0.2;
        lens.position.set(side * 0.125, 0.206, 0.314);
        proto.add(lens);

        const glint = new THREE.Mesh(glintGeo, p.glintBarMat);
        glint.position.set(side * 0.125 + 0.015, 0.226, 0.365);
        glint.rotation.set(-0.35, side * 0.2, 0.55);
        proto.add(glint);
      }
    } else if (slot === 'sunglasses') {
      const sgY = isReptile ? 0.086 : 0.044;
      const sgZ = isReptile ? 0.378 : 0.388;
      const sgHalfW = isReptile ? 0.16 : 0.142;

      const sgBridge = makeCapsule(0.013, 0.072, p.chromeMetalMat);
      sgBridge.castShadow = false;
      sgBridge.rotation.z = Math.PI / 2;
      sgBridge.position.set(0, sgY + 0.022, sgZ + 0.004);
      proto.add(sgBridge);

      const browBar = makeCapsule(0.013, sgHalfW * 2 + 0.13, p.chromeMetalMat);
      browBar.castShadow = false;
      browBar.rotation.z = Math.PI / 2;
      browBar.position.set(0, sgY + 0.049, sgZ);
      proto.add(browBar);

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
      const pinGeo = new THREE.SphereGeometry(0.011, 8, 8);
      const streakGeo = new THREE.PlaneGeometry(0.065, 0.013);
      const armGeo = new THREE.CapsuleGeometry(0.012, 0.3, 10, 16);

      for (const side of [-1, 1]) {
        const rimMesh = new THREE.Mesh(rimGeo, p.tortoiseFrameMat);
        rimMesh.position.set(side * sgHalfW, sgY, sgZ - 0.008);
        rimMesh.rotation.y = side * 0.12;
        rimMesh.castShadow = true;
        proto.add(rimMesh);

        const glassMesh = new THREE.Mesh(glassGeo, p.darkShadesMat);
        glassMesh.scale.set(0.9, 0.88, 1);
        glassMesh.position.set(side * sgHalfW, sgY, sgZ - 0.008);
        glassMesh.rotation.y = side * 0.12;
        proto.add(glassMesh);

        const pin = new THREE.Mesh(pinGeo, p.chromeMetalMat);
        pin.position.set(side * (sgHalfW + 0.062), sgY + 0.032, sgZ + 0.01);
        proto.add(pin);

        const streak = new THREE.Mesh(streakGeo, p.glintBarMat);
        streak.position.set(side * sgHalfW + 0.012, sgY + 0.01, sgZ + 0.018);
        streak.rotation.set(0, side * 0.12, 0.6);
        proto.add(streak);

        const arm = new THREE.Mesh(armGeo, p.tortoiseFrameMat);
        arm.rotation.x = Math.PI / 2;
        arm.position.set(side * (sgHalfW + 0.074), sgY + 0.02, sgZ - 0.155);
        proto.add(arm);
      }
    } else if (slot === 'beanie') {
      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(0.308, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.56),
        p.knitRed
      );
      dome.scale.set(1.04, 0.96, 1.0);
      dome.castShadow = true;
      proto.add(dome);

      for (let r = 0; r < 6; r++) {
        const a = (r / 6) * Math.PI * 2;
        const ribCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(Math.cos(a) * 0.305, 0.05, Math.sin(a) * 0.295),
          new THREE.Vector3(Math.cos(a) * 0.23, 0.19, Math.sin(a) * 0.22),
          new THREE.Vector3(Math.cos(a) * 0.05, 0.295, Math.sin(a) * 0.05),
        ]);
        const rib = new THREE.Mesh(new THREE.TubeGeometry(ribCurve, 10, 0.016, 7, false), p.knitRed);
        proto.add(rib);
      }

      const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.296, 0.058, 14, 28), p.knitCream);
      cuff.rotation.x = Math.PI / 2;
      cuff.scale.set(1.04, 1.0, 1.0);
      cuff.position.y = 0.012;
      cuff.castShadow = true;
      proto.add(cuff);

      const twistedTrim = new THREE.Mesh(new THREE.TorusGeometry(0.304, 0.018, 10, 28), p.knitCream);
      twistedTrim.rotation.x = Math.PI / 2;
      twistedTrim.scale.set(1.04, 1.0, 1.0);
      twistedTrim.position.y = 0.056;
      proto.add(twistedTrim);

      const pomGroup = new THREE.Group();
      pomGroup.position.set(0, 0.315, -0.01);
      pomGroup.add(new THREE.Mesh(new THREE.SphereGeometry(0.092, 14, 12), p.knitCream));
      const tuftGeo = new THREE.SphereGeometry(0.054, 10, 8);
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2;
        const tuft = new THREE.Mesh(tuftGeo, p.knitCream);
        tuft.position.set(Math.cos(a) * 0.048, Math.sin(a * 2) * 0.022, Math.sin(a) * 0.048);
        pomGroup.add(tuft);
      }
      proto.add(pomGroup);
    } else if (slot === 'scarf') {
      const neckWrap = new THREE.Mesh(new THREE.TorusGeometry(0.296, 0.072, 14, 28), p.scarfPrimary);
      neckWrap.rotation.x = Math.PI / 2 + 0.14;
      neckWrap.position.set(0, 0.252, 0.022);
      neckWrap.castShadow = true;
      proto.add(neckWrap);

      const scarfTwistEdge = new THREE.Mesh(new THREE.TorusGeometry(0.308, 0.02, 10, 28), p.scarfStripe);
      scarfTwistEdge.rotation.x = Math.PI / 2 + 0.14;
      scarfTwistEdge.position.set(0, 0.288, 0.026);
      proto.add(scarfTwistEdge);

      const frontKnot = new THREE.Mesh(new THREE.SphereGeometry(0.08, 14, 12), p.scarfStripe);
      frontKnot.scale.set(1.12, 0.92, 0.88);
      frontKnot.position.set(0.16, 0.215, 0.265);
      proto.add(frontKnot);

      const scarfTailPivot = new THREE.Group();
      scarfTailPivot.name = '__scarfTailPivot';
      scarfTailPivot.position.set(0.15, 0.22, -0.28);
      proto.add(scarfTailPivot);

      const tailStrip = makeCapsule(0.068, 0.22, p.scarfPrimary);
      tailStrip.scale.set(1, 1, 0.42);
      tailStrip.position.set(0, -0.15, -0.11);
      tailStrip.rotation.z = 0.16;
      scarfTailPivot.add(tailStrip);

      const tailBand = new THREE.Mesh(new THREE.BoxGeometry(0.144, 0.056, 0.06), p.scarfStripe);
      tailBand.position.set(0.015, -0.24, -0.11);
      tailBand.rotation.z = 0.16;
      scarfTailPivot.add(tailBand);

      const fringeGeo = new THREE.CapsuleGeometry(0.013, 0.052, 10, 16);
      for (const fx of [-0.048, -0.016, 0.016, 0.048]) {
        const fringe = new THREE.Mesh(fringeGeo, p.scarfStripe);
        fringe.position.set(fx + 0.025, -0.33, -0.11);
        fringe.rotation.z = 0.16;
        scarfTailPivot.add(fringe);
      }
    } else if (slot === 'cape') {
      const clasp = new THREE.Mesh(
        new THREE.TorusGeometry(0.285, 0.032, 10, 24, Math.PI * 1.4),
        p.royalGoldMat
      );
      clasp.rotation.x = Math.PI / 2 + 0.15;
      clasp.rotation.z = Math.PI * 0.8;
      clasp.position.set(0, 0.25, 0.02);
      proto.add(clasp);

      const centerBrooch = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.058, 0.024, 16), p.royalGoldMat);
      centerBrooch.rotation.x = Math.PI / 2;
      centerBrooch.position.set(0, 0.228, 0.278);
      proto.add(centerBrooch);

      const broochRuby = new THREE.Mesh(new THREE.SphereGeometry(0.032, 12, 10), p.rubyGemMat);
      broochRuby.scale.set(0.95, 1.15, 0.55);
      broochRuby.position.set(0, 0.228, 0.292);
      proto.add(broochRuby);

      const medGeo = new THREE.CylinderGeometry(0.048, 0.052, 0.024, 16);
      for (const side of [-1, 1]) {
        const medallion = new THREE.Mesh(medGeo, p.royalGoldMat);
        medallion.rotation.x = Math.PI / 2;
        medallion.position.set(side * 0.18, 0.23, 0.23);
        proto.add(medallion);
      }

      const capePivot = new THREE.Group();
      capePivot.name = '__capePivot';
      capePivot.position.set(0, 0.24, -0.22);
      proto.add(capePivot);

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

      const cloak = new THREE.Mesh(cloakGeo, p.capeMat);
      cloak.position.set(0, -0.32, 0.2);
      cloak.castShadow = true;
      cloak.receiveShadow = true;
      capePivot.add(cloak);

      const capeHem = new THREE.Mesh(
        new THREE.CylinderGeometry(0.49, 0.512, 0.052, 26, 1, true, Math.PI * 0.68, Math.PI * 0.64),
        p.royalGoldMat
      );
      capeHem.position.set(0, -0.62, 0.2);
      capePivot.add(capeHem);
    } else if (slot === 'crown') {
      const ermineCuff = new THREE.Mesh(
        new THREE.TorusGeometry(0.156, 0.026, 12, 26),
        p.ermineTrimMat
      );
      ermineCuff.rotation.x = Math.PI / 2;
      ermineCuff.position.y = -0.022;
      ermineCuff.castShadow = true;
      proto.add(ermineCuff);

      const crownBand = new THREE.Mesh(
        new THREE.CylinderGeometry(0.175, 0.152, 0.096, 28, 1, true),
        p.royalGoldMat
      );
      crownBand.position.y = 0.028;
      crownBand.castShadow = true;
      proto.add(crownBand);

      const lowerRim = new THREE.Mesh(new THREE.TorusGeometry(0.154, 0.011, 8, 26), p.royalGoldMat);
      lowerRim.rotation.x = Math.PI / 2;
      lowerRim.position.y = -0.014;
      proto.add(lowerRim);

      const upperRim = new THREE.Mesh(new THREE.TorusGeometry(0.173, 0.013, 8, 26), p.royalGoldMat);
      upperRim.rotation.x = Math.PI / 2;
      upperRim.position.y = 0.074;
      proto.add(upperRim);

      const velvetCushion = new THREE.Mesh(
        new THREE.SphereGeometry(0.148, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.56),
        p.royalVelvetMat
      );
      velvetCushion.scale.set(1, 0.88, 1);
      velvetCushion.position.y = 0.02;
      velvetCushion.castShadow = true;
      proto.add(velvetCushion);

      const topOrb = new THREE.Mesh(new THREE.SphereGeometry(0.024, 12, 10), p.royalGoldMat);
      topOrb.position.y = 0.164;
      proto.add(topOrb);

      const pointGeo = new THREE.ConeGeometry(0.048, 0.128, 12);
      const pearlGeo = new THREE.SphereGeometry(0.022, 12, 10);
      const gemMats = [p.rubyGemMat, p.sapphireGemMat, p.emeraldGemMat, p.emeraldGemMat, p.sapphireGemMat];
      for (let i = 0; i < 5; i++) {
        const angle = (i / 5) * Math.PI * 2;
        const sinA = Math.sin(angle);
        const cosA = Math.cos(angle);

        const point = new THREE.Mesh(pointGeo, p.royalGoldMat);
        point.position.set(sinA * 0.174, 0.129, cosA * 0.174);
        point.rotation.x = cosA * 0.16;
        point.rotation.z = -sinA * 0.16;
        point.castShadow = true;
        proto.add(point);

        const pearl = new THREE.Mesh(pearlGeo, p.pearlTipMat);
        pearl.position.set(sinA * 0.193, 0.194, cosA * 0.193);
        proto.add(pearl);

        const gemR = i === 0 ? 0.033 : 0.025;
        const bezel = new THREE.Mesh(new THREE.TorusGeometry(gemR * 0.92, 0.007, 8, 16), p.royalGoldMat);
        bezel.scale.set(0.95, 1.2, 1);
        bezel.position.set(sinA * 0.17, 0.032, cosA * 0.17);
        bezel.rotation.y = angle;
        proto.add(bezel);

        const cabochon = new THREE.Mesh(new THREE.SphereGeometry(gemR, 14, 12), gemMats[i]);
        cabochon.scale.set(0.92, 1.18, 0.58);
        cabochon.position.set(sinA * 0.175, 0.032, cosA * 0.175);
        cabochon.rotation.y = angle;
        proto.add(cabochon);
      }
    } else if (slot === 'angel_wings') {
      const featherGeoCache = new Map<string, { vaneGeo: THREE.BufferGeometry; quillGeo: THREE.BufferGeometry }>();
      const createFeatherVane = (length: number, width: number, mat: THREE.Material): THREE.Group => {
        const fKey = `${length.toFixed(3)}_${width.toFixed(3)}`;
        let pair = featherGeoCache.get(fKey);
        if (!pair) {
          const vaneGeo = new THREE.SphereGeometry(0.5, 12, 10);
          const vPos = vaneGeo.attributes.position as THREE.BufferAttribute;
          for (let k = 0; k < vPos.count; k++) {
            const vx = vPos.getX(k);
            const vy = vPos.getY(k);
            const vz = vPos.getZ(k);
            const u = vy + 0.5;
            const asym = vx > 0 ? 1.12 : 0.86;
            const taper = Math.sin(Math.pow(u, 0.72) * Math.PI) * 0.92 + 0.16 * (1 - u);
            const camber = Math.sin(u * Math.PI) * 0.012;
            vPos.setXYZ(k, vx * width * asym * taper, vy * length, vz * 0.022 + camber);
          }
          vaneGeo.computeVertexNormals();
          const quillGeo = new THREE.CylinderGeometry(0.004, 0.009, length * 0.92, 6);
          pair = { vaneGeo, quillGeo };
          featherGeoCache.set(fKey, pair);
        }
        const fGroup = new THREE.Group();
        const vaneMesh = new THREE.Mesh(pair.vaneGeo, mat);
        vaneMesh.castShadow = true;
        vaneMesh.receiveShadow = true;
        fGroup.add(vaneMesh);
        const quill = new THREE.Mesh(pair.quillGeo, p.wingCovertMat);
        quill.position.z = 0.007;
        fGroup.add(quill);
        return fGroup;
      };

      const wingLeftPivot = new THREE.Group();
      wingLeftPivot.name = '__wingLeftPivot';
      wingLeftPivot.position.set(-0.088, 0, 0);
      wingLeftPivot.rotation.set(0.06, -0.34, -0.12);
      proto.add(wingLeftPivot);

      const wingRightPivot = new THREE.Group();
      wingRightPivot.name = '__wingRightPivot';
      wingRightPivot.position.set(0.088, 0, 0);
      wingRightPivot.rotation.set(0.06, 0.34, 0.12);
      proto.add(wingRightPivot);

      const cuffGeo = new THREE.TorusGeometry(0.048, 0.012, 8, 16);
      const downGeo = new THREE.SphereGeometry(0.072, 12, 10);
      const buildSingleAngelWing = (pivot: THREE.Group, side: -1 | 1): void => {
        const pinionCuff = new THREE.Mesh(cuffGeo, p.royalGoldMat);
        pinionCuff.rotation.y = side * 0.6;
        pivot.add(pinionCuff);

        const shoulderDown = new THREE.Mesh(downGeo, p.wingCovertMat);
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
          p.wingCovertMat
        );
        archMesh.castShadow = true;
        pivot.add(archMesh);

        for (const [px, py, pz, len, tilt] of [
          [0.37, 0.16, -0.05, 0.31, -1.18],
          [0.39, 0.085, -0.055, 0.32, -1.36],
          [0.37, 0.005, -0.055, 0.3, -1.56],
          [0.32, -0.075, -0.05, 0.26, -1.78],
          [0.25, -0.145, -0.045, 0.22, -2.02],
        ] as const) {
          const feather = createFeatherVane(len, 0.095, p.wingFeatherMat);
          feather.position.set(side * px, py, pz);
          feather.rotation.z = side * tilt;
          feather.rotation.y = side * -0.14;
          pivot.add(feather);
        }
        for (const [sx, sy, sz, len, tilt] of [
          [0.25, 0.12, -0.024, 0.22, -1.2],
          [0.26, 0.055, -0.026, 0.23, -1.4],
          [0.24, -0.01, -0.025, 0.21, -1.6],
          [0.2, -0.07, -0.022, 0.185, -1.8],
          [0.15, -0.12, -0.018, 0.16, -1.98],
        ] as const) {
          const feather = createFeatherVane(len, 0.088, p.wingFeatherMat);
          feather.position.set(side * sx, sy, sz);
          feather.rotation.z = side * tilt;
          feather.rotation.y = side * -0.08;
          pivot.add(feather);
        }
        for (const [cx, cy, tilt] of [
          [0.12, 0.09, -1.12],
          [0.135, 0.035, -1.36],
          [0.125, -0.02, -1.6],
          [0.1, -0.07, -1.84],
        ] as const) {
          const covert = createFeatherVane(0.145, 0.078, p.wingCovertMat);
          covert.position.set(side * cx, cy, 0.008);
          covert.rotation.z = side * tilt;
          pivot.add(covert);
        }
      };
      buildSingleAngelWing(wingLeftPivot, -1);
      buildSingleAngelWing(wingRightPivot, 1);
    } else if (slot === 'santa_hat') {
      const santaCuff = new THREE.Mesh(
        new THREE.TorusGeometry(0.298, 0.062, 14, 28),
        p.snowFurTrimMat
      );
      santaCuff.rotation.x = Math.PI / 2;
      santaCuff.scale.set(1.04, 1.0, 1.0);
      santaCuff.position.y = 0.012;
      santaCuff.castShadow = true;
      proto.add(santaCuff);

      const puffGeos = [
        new THREE.SphereGeometry(0.056, 10, 8),
        new THREE.SphereGeometry(0.064, 10, 8),
      ];
      for (let f = 0; f < 14; f++) {
        const a = (f / 14) * Math.PI * 2;
        const puff = new THREE.Mesh(puffGeos[f % 2], p.snowFurTrimMat);
        puff.position.set(
          Math.cos(a) * 0.306,
          0.014 + ((f % 3) - 1) * 0.008,
          Math.sin(a) * 0.296
        );
        proto.add(puff);
      }

      const santaGoldPiping = new THREE.Mesh(
        new THREE.TorusGeometry(0.296, 0.011, 8, 28),
        p.royalGoldMat
      );
      santaGoldPiping.rotation.x = Math.PI / 2;
      santaGoldPiping.scale.set(1.03, 1.0, 1.0);
      santaGoldPiping.position.y = 0.046;
      proto.add(santaGoldPiping);

      const santaBaseDome = new THREE.Mesh(
        new THREE.SphereGeometry(0.292, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.48),
        p.redVelvetMat
      );
      santaBaseDome.scale.set(1.03, 0.72, 0.99);
      santaBaseDome.position.y = 0.018;
      santaBaseDome.castShadow = true;
      proto.add(santaBaseDome);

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
        const fold = Math.sin(u * Math.PI * 3) * 0.012 * (1 - u * 0.5);
        scPos.setXYZ(i, centerPt.x + dx, centerPt.y + dy + fold, centerPt.z + dz);
      }
      santaConeGeo.computeVertexNormals();
      const santaConeMesh = new THREE.Mesh(santaConeGeo, p.redVelvetMat);
      santaConeMesh.castShadow = true;
      santaConeMesh.receiveShadow = true;
      proto.add(santaConeMesh);

      const santaPomPivot = new THREE.Group();
      santaPomPivot.name = '__santaPomPivot';
      santaPomPivot.position.set(0.378, 0.185, -0.075);
      proto.add(santaPomPivot);

      const pomCore = new THREE.Mesh(new THREE.SphereGeometry(0.086, 14, 12), p.snowFurTrimMat);
      pomCore.position.set(0.026, -0.032, 0);
      pomCore.castShadow = true;
      santaPomPivot.add(pomCore);
      const pomTuftGeo = new THREE.SphereGeometry(0.05, 10, 8);
      for (let k = 0; k < 9; k++) {
        const a = (k / 9) * Math.PI * 2;
        const tuft = new THREE.Mesh(pomTuftGeo, p.snowFurTrimMat);
        tuft.position.set(
          0.026 + Math.cos(a) * 0.048,
          -0.032 + Math.sin(a * 2) * 0.028,
          Math.sin(a) * 0.048
        );
        santaPomPivot.add(tuft);
      }
    } else if (slot === 'reindeer_antlers') {
      const headband = new THREE.Mesh(
        new THREE.TorusGeometry(0.276, 0.028, 10, 26, Math.PI * 1.12),
        p.redVelvetMat
      );
      headband.rotation.z = -Math.PI * 0.06;
      headband.position.set(0, -0.14, 0.01);
      headband.castShadow = true;
      proto.add(headband);

      const headbandGoldTrim = new THREE.Mesh(
        new THREE.TorusGeometry(0.292, 0.009, 8, 26, Math.PI * 1.06),
        p.royalGoldMat
      );
      headbandGoldTrim.rotation.z = -Math.PI * 0.03;
      headbandGoldTrim.position.set(0, -0.14, 0.014);
      proto.add(headbandGoldTrim);

      const hollyCluster = new THREE.Group();
      hollyCluster.position.set(0, 0.132, 0.155);
      hollyCluster.rotation.x = 0.35;
      for (const [lx, rotZ, scaleL] of [
        [-0.048, 0.58, 1.0],
        [0.048, -0.58, 1.0],
        [0, 0, 0.88],
      ] as const) {
        const leaf = new THREE.Mesh(new THREE.OctahedronGeometry(0.046 * scaleL, 1), p.hollyLeafMat);
        leaf.scale.set(0.68, 1.38, 0.28);
        leaf.position.set(lx, lx === 0 ? 0.025 : 0.006, lx === 0 ? -0.006 : 0);
        leaf.rotation.z = rotZ;
        hollyCluster.add(leaf);
      }
      const berryGeo = new THREE.SphereGeometry(0.018, 10, 8);
      for (const [bx, by, bz] of [
        [0, 0.004, 0.018],
        [-0.02, -0.01, 0.014],
        [0.02, -0.01, 0.014],
      ] as const) {
        const berry = new THREE.Mesh(berryGeo, p.rubyGemMat);
        berry.position.set(bx, by, bz);
        hollyCluster.add(berry);
      }
      const bowLoopGeo = new THREE.TorusGeometry(0.028, 0.01, 8, 14);
      for (const side of [-1, 1] as const) {
        const bowLoop = new THREE.Mesh(bowLoopGeo, p.redVelvetMat);
        bowLoop.scale.set(1.25, 0.82, 0.65);
        bowLoop.position.set(side * 0.032, -0.018, -0.008);
        bowLoop.rotation.z = side * -0.28;
        hollyCluster.add(bowLoop);
      }
      const bowKnot = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 8), p.royalGoldMat);
      bowKnot.position.set(0, -0.016, -0.002);
      hollyCluster.add(bowKnot);
      proto.add(hollyCluster);

      const makeTaperedBranch = (pts: THREE.Vector3[], rBase: number, rTip: number): THREE.Group => {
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
        const mesh = new THREE.Mesh(geo, p.antlerWoodMat);
        mesh.castShadow = true;
        grp.add(mesh);
        const endPt = pts[pts.length - 1];
        const tipCap = new THREE.Mesh(new THREE.SphereGeometry(rTip * 1.12, 10, 8), p.antlerTipMat);
        tipCap.position.copy(endPt);
        grp.add(tipCap);
        return grp;
      };

      const puffBaseGeo = new THREE.SphereGeometry(0.052, 10, 8);
      const ribbonGeo = new THREE.TorusGeometry(0.022, 0.007, 8, 14);
      const bellSphereGeo = new THREE.SphereGeometry(0.044, 14, 12);
      const bellRimGeo = new THREE.TorusGeometry(0.043, 0.006, 8, 16);
      const slitGeo = new THREE.BoxGeometry(0.052, 0.012, 0.09);
      const clapperGeo = new THREE.SphereGeometry(0.014, 8, 8);
      let bellIdx = 0;
      for (const side of [-1, 1] as const) {
        const basePuff = new THREE.Mesh(puffBaseGeo, p.snowFurTrimMat);
        basePuff.scale.set(1.1, 0.78, 1.1);
        basePuff.position.set(side * 0.175, 0.085, 0.01);
        proto.add(basePuff);

        proto.add(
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
        proto.add(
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
        proto.add(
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
        proto.add(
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

        const bellPivot = new THREE.Group();
        bellPivot.name = `__antlerBell_${bellIdx++}`;
        bellPivot.position.set(side * 0.255, 0.18, 0.008);
        proto.add(bellPivot);

        const ribbonLoop = new THREE.Mesh(ribbonGeo, p.redVelvetMat);
        ribbonLoop.position.y = -0.012;
        bellPivot.add(ribbonLoop);

        const bellSphere = new THREE.Mesh(bellSphereGeo, p.royalGoldMat);
        bellSphere.position.y = -0.056;
        bellSphere.castShadow = true;
        bellPivot.add(bellSphere);

        const bellRim = new THREE.Mesh(bellRimGeo, p.royalGoldMat);
        bellRim.rotation.x = Math.PI / 2;
        bellRim.position.y = -0.054;
        bellPivot.add(bellRim);

        const slitSlot = new THREE.Mesh(slitGeo, p.bellSlitMat);
        slitSlot.position.y = -0.088;
        bellPivot.add(slitSlot);

        const clapper = new THREE.Mesh(clapperGeo, p.brassMat);
        clapper.position.y = -0.096;
        bellPivot.add(clapper);
      }
    }

    markSubtreeSharedRigCache(proto);
    AnimalMeshFactory.sharedAccProtos.set(cacheKey, proto);
    return proto;
  }

  private populateAccessorySlot(
    rig: AnimalRig,
    slot: Exclude<AccessoryId, 'none'>,
    targetGroup: THREE.Group
  ): void {
    const isReptile = rig.animal === 'croc' || rig.animal === 'dino';
    const proto = AnimalMeshFactory.getSharedAccessoryProto(slot, isReptile);
    const cloned = proto.clone(true);
    while (cloned.children.length > 0) {
      targetGroup.add(cloned.children[0]);
    }
    if (slot === 'scarf') {
      const p = targetGroup.getObjectByName('__scarfTailPivot');
      if (p instanceof THREE.Group) {
        rig.scarfTailPivot = p;
        rig.scarfTailPivot.rotation.set(rig.curScarfX, 0, rig.curScarfZ);
      }
    } else if (slot === 'cape') {
      const p = targetGroup.getObjectByName('__capePivot');
      if (p instanceof THREE.Group) {
        rig.capePivot = p;
        rig.capePivot.rotation.set(rig.curCapeX, 0, rig.curCapeZ);
      }
    } else if (slot === 'angel_wings') {
      const l = targetGroup.getObjectByName('__wingLeftPivot');
      const r = targetGroup.getObjectByName('__wingRightPivot');
      if (l instanceof THREE.Group) rig.wingLeftPivot = l;
      if (r instanceof THREE.Group) rig.wingRightPivot = r;
    } else if (slot === 'santa_hat') {
      const p = targetGroup.getObjectByName('__santaPomPivot');
      if (p instanceof THREE.Group) rig.santaPomPivot = p;
    } else if (slot === 'reindeer_antlers') {
      const b0 = targetGroup.getObjectByName('__antlerBell_0');
      const b1 = targetGroup.getObjectByName('__antlerBell_1');
      rig.antlerBellPivots.length = 0;
      if (b0 instanceof THREE.Group) rig.antlerBellPivots.push(b0);
      if (b1 instanceof THREE.Group) rig.antlerBellPivots.push(b1);
    }
    freezeStaticSubtreeMatrices(targetGroup, AnimalMeshFactory.DYNAMIC_ACC_PIVOTS);
  }

  private static sharedGuardGeos: {
    domeGeo: THREE.IcosahedronGeometry;
    wireGeo: THREE.EdgesGeometry;
    hexRingGeo: THREE.TorusGeometry;
    ringGeo: THREE.TorusGeometry;
  } | null = null;

  private populateGuardBubbleGroup(group: THREE.Group): void {
    let g = AnimalMeshFactory.sharedGuardGeos;
    if (!g) {
      const domeGeo = new THREE.IcosahedronGeometry(0.77, 2);
      const wireGeo = new THREE.EdgesGeometry(domeGeo, 1);
      const hexRingGeo = new THREE.TorusGeometry(0.79, 0.013, 6, 6);
      const ringGeo = new THREE.TorusGeometry(0.776, 0.013, 8, 36);
      for (const geo of [domeGeo, wireGeo, hexRingGeo, ringGeo]) {
        geo.userData.sharedRigCache = true;
      }
      g = { domeGeo, wireGeo, hexRingGeo, ringGeo };
      AnimalMeshFactory.sharedGuardGeos = g;
    }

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
    const shell = new THREE.Mesh(g.domeGeo, shellMat);
    shell.renderOrder = 15;
    shell.updateMatrix();
    shell.matrixAutoUpdate = false;
    group.add(shell);

    const wireMat = new THREE.LineBasicMaterial({
      color: 0xbae6fd,
      transparent: true,
      opacity: 0.56,
      depthWrite: false,
    });
    const hexWire = new THREE.LineSegments(g.wireGeo, wireMat);
    hexWire.scale.setScalar(1.006);
    hexWire.renderOrder = 16;
    group.add(hexWire);

    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.74,
      depthWrite: false,
    });
    const hexRing = new THREE.Mesh(g.hexRingGeo, ringMat);
    hexRing.rotation.x = Math.PI * 0.5;
    hexRing.renderOrder = 16;
    group.add(hexRing);

    const ringA = new THREE.Mesh(g.ringGeo, ringMat);
    ringA.rotation.x = Math.PI * 0.5;
    ringA.renderOrder = 16;
    group.add(ringA);

    const ringB = new THREE.Mesh(g.ringGeo, ringMat);
    ringB.rotation.x = Math.PI * 0.36;
    ringB.rotation.y = Math.PI * 0.25;
    ringB.renderOrder = 16;
    group.add(ringB);

    group.userData.shell = shell;
    group.userData.hexWire = hexWire;
    group.userData.hexRing = hexRing;
    group.userData.ringA = ringA;
    group.userData.ringB = ringB;
  }

  private static sharedChargeGeos: {
    coreGeo: THREE.SphereGeometry;
    coronaGeo: THREE.SphereGeometry;
    ring1Geo: THREE.TorusGeometry;
    ring2Geo: THREE.TorusGeometry;
    ring3Geo: THREE.TorusGeometry;
    sparkGeo: THREE.OctahedronGeometry;
  } | null = null;

  private populateChargeGlowGroup(group: THREE.Group): void {
    let g = AnimalMeshFactory.sharedChargeGeos;
    if (!g) {
      g = {
        coreGeo: new THREE.SphereGeometry(0.148, 16, 14),
        coronaGeo: new THREE.SphereGeometry(0.215, 14, 12),
        ring1Geo: new THREE.TorusGeometry(0.185, 0.017, 6, 24),
        ring2Geo: new THREE.TorusGeometry(0.232, 0.014, 6, 24),
        ring3Geo: new THREE.TorusGeometry(0.278, 0.012, 6, 6),
        sparkGeo: new THREE.OctahedronGeometry(0.032, 0),
      };
      for (const geo of Object.values(g)) {
        geo.userData.sharedRigCache = true;
      }
      AnimalMeshFactory.sharedChargeGeos = g;
    }

    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xffca3a,
      transparent: true,
      opacity: 0.58,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const core = new THREE.Mesh(g.coreGeo, coreMat);
    core.renderOrder = 17;
    core.updateMatrix();
    core.matrixAutoUpdate = false;
    group.add(core);

    const coronaMat = new THREE.MeshBasicMaterial({
      color: 0xffd166,
      transparent: true,
      opacity: 0.26,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const corona = new THREE.Mesh(g.coronaGeo, coronaMat);
    corona.renderOrder = 17;
    group.add(corona);

    const haloMat = new THREE.MeshBasicMaterial({
      color: 0xffd166,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const ring1 = new THREE.Mesh(g.ring1Geo, haloMat);
    ring1.renderOrder = 18;
    group.add(ring1);

    const ring2 = new THREE.Mesh(g.ring2Geo, haloMat);
    ring2.rotation.x = Math.PI * 0.38;
    ring2.renderOrder = 18;
    group.add(ring2);

    const ring3 = new THREE.Mesh(g.ring3Geo, haloMat);
    ring3.rotation.x = -Math.PI * 0.34;
    ring3.renderOrder = 18;
    group.add(ring3);

    const sparks: THREE.Mesh[] = [];
    for (let i = 0; i < 6; i++) {
      const sp = new THREE.Mesh(g.sparkGeo, haloMat);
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

  private static sharedStaticAuraProtos = new Map<string, THREE.Group>();
  private static sharedPowerAssets: {
    ringGeo: THREE.RingGeometry;
    sparkGeo: THREE.OctahedronGeometry;
    sparkMat: THREE.MeshBasicMaterial;
  } | null = null;

  private populateCrownGroup(group: THREE.Group): void {
    let proto = AnimalMeshFactory.sharedStaticAuraProtos.get('crownMesh');
    if (!proto) {
      proto = new THREE.Group();
      const p = AnimalMeshFactory.getAccPalette();
      const base = new THREE.Mesh(
        new THREE.CylinderGeometry(0.165, 0.142, 0.096, 24, 1, true),
        p.royalGoldMat
      );
      base.castShadow = true;
      proto.add(base);

      const cushion = new THREE.Mesh(
        new THREE.SphereGeometry(0.138, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.55),
        p.royalVelvetMat
      );
      cushion.position.y = -0.01;
      proto.add(cushion);

      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.163, 0.012, 8, 24), p.royalGoldMat);
      rim.rotation.x = Math.PI / 2;
      rim.position.y = 0.046;
      proto.add(rim);

      const ptGeo = new THREE.ConeGeometry(0.046, 0.115, 10);
      const pearlGeo = new THREE.SphereGeometry(0.02, 10, 8);
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        const point = new THREE.Mesh(ptGeo, p.royalGoldMat);
        point.position.set(Math.sin(a) * 0.145, 0.095, Math.cos(a) * 0.145);
        point.castShadow = true;
        proto.add(point);

        const pearl = new THREE.Mesh(pearlGeo, p.pearlTipMat);
        pearl.position.set(Math.sin(a) * 0.145, 0.155, Math.cos(a) * 0.145);
        proto.add(pearl);
      }

      const cabochon = new THREE.Mesh(new THREE.SphereGeometry(0.036, 12, 10), p.rubyGemMat);
      cabochon.scale.set(0.95, 1.18, 0.6);
      cabochon.position.set(0, 0.008, 0.158);
      proto.add(cabochon);
      markSubtreeSharedRigCache(proto);
      AnimalMeshFactory.sharedStaticAuraProtos.set('crownMesh', proto);
    }
    const cloned = proto.clone(true);
    while (cloned.children.length > 0) group.add(cloned.children[0]);
    freezeStaticSubtreeMatrices(group);
  }

  private populateDizzyRingGroup(group: THREE.Group): void {
    let proto = AnimalMeshFactory.sharedStaticAuraProtos.get('dizzyRing');
    if (!proto) {
      proto = new THREE.Group();
      const starMat = new THREE.MeshBasicMaterial({ color: 0xffde3b });
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.36, 0.016, 6, 24),
        new THREE.MeshBasicMaterial({ color: 0xfff3b0, transparent: true, opacity: 0.55 })
      );
      ring.rotation.x = Math.PI / 2;
      proto.add(ring);

      const starGeo = new THREE.OctahedronGeometry(0.075, 0);
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2;
        const star = new THREE.Mesh(starGeo, starMat);
        star.position.set(Math.cos(a) * 0.36, 0, Math.sin(a) * 0.36);
        proto.add(star);
      }
      markSubtreeSharedRigCache(proto);
      AnimalMeshFactory.sharedStaticAuraProtos.set('dizzyRing', proto);
    }
    const cloned = proto.clone(true);
    while (cloned.children.length > 0) group.add(cloned.children[0]);
    freezeStaticSubtreeMatrices(group);
  }

  private populateFrozenCubeGroup(group: THREE.Group): void {
    let proto = AnimalMeshFactory.sharedStaticAuraProtos.get('frozenCube');
    if (!proto) {
      proto = new THREE.Group();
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
      proto.add(iceMesh);

      const edgeMat = new THREE.LineBasicMaterial({
        color: 0xe8fdff,
        transparent: true,
        opacity: 0.68,
      });
      const innerBoxGeo = new THREE.BoxGeometry(0.9, 1.16, 0.88);
      const edgeLines = new THREE.LineSegments(new THREE.EdgesGeometry(innerBoxGeo), edgeMat);
      innerBoxGeo.dispose();
      edgeLines.renderOrder = 15;
      proto.add(edgeLines);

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
      proto.add(shardLines);

      const crystalGeo = new THREE.OctahedronGeometry(0.11, 0);
      for (const [sx, sz, rotZ] of [
        [-0.36, 0.32, 0.35],
        [0.38, -0.3, -0.38],
        [-0.3, -0.35, 0.28],
      ]) {
        const crystal = new THREE.Mesh(crystalGeo, iceMat);
        crystal.scale.set(0.65, 1.45, 0.65);
        crystal.position.set(sx, 0.56, sz);
        crystal.rotation.z = rotZ;
        crystal.renderOrder = 14;
        proto.add(crystal);
      }
      markSubtreeSharedRigCache(proto);
      AnimalMeshFactory.sharedStaticAuraProtos.set('frozenCube', proto);
    }
    const cloned = proto.clone(true);
    while (cloned.children.length > 0) group.add(cloned.children[0]);
    freezeStaticSubtreeMatrices(group);
  }

  private populateShockRingGroup(group: THREE.Group): void {
    let proto = AnimalMeshFactory.sharedStaticAuraProtos.get('shockRing');
    if (!proto) {
      proto = new THREE.Group();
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
        proto.add(ring);
      }
      markSubtreeSharedRigCache(proto);
      AnimalMeshFactory.sharedStaticAuraProtos.set('shockRing', proto);
    }
    const cloned = proto.clone(true);
    while (cloned.children.length > 0) group.add(cloned.children[0]);
    freezeStaticSubtreeMatrices(group);
  }

  private populateUniversalXraySkull(group: THREE.Group): void {
    let proto = AnimalMeshFactory.sharedStaticAuraProtos.get('xraySkull');
    if (!proto) {
      proto = new THREE.Group();
      const boneMat = new THREE.MeshBasicMaterial({ color: 0xe8fdff });
      const socketMat = new THREE.MeshBasicMaterial({ color: 0x041224 });
      const glowMat = new THREE.MeshBasicMaterial({
        color: 0x22e6ff,
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
      });

      const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), boneMat);
      cranium.scale.set(1.04, 0.96, 1.08);
      cranium.position.set(0, 0.08, 0.02);
      cranium.renderOrder = 12;
      proto.add(cranium);

      const craniumHalo = new THREE.Mesh(new THREE.SphereGeometry(0.185, 10, 8), glowMat);
      craniumHalo.scale.set(1.05, 0.98, 1.08);
      craniumHalo.position.set(0, 0.08, 0.02);
      craniumHalo.renderOrder = 12;
      proto.add(craniumHalo);

      const jawBlock = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.075, 0.14), boneMat);
      jawBlock.position.set(0, -0.055, 0.07);
      jawBlock.renderOrder = 12;
      proto.add(jawBlock);

      const socketGeo = new THREE.SphereGeometry(0.046, 8, 6);
      for (const side of [-1, 1]) {
        const sock = new THREE.Mesh(socketGeo, socketMat);
        sock.scale.set(1, 1.05, 0.65);
        sock.position.set(side * 0.068, 0.075, 0.145);
        sock.renderOrder = 13;
        proto.add(sock);
      }
      const toothGeo = new THREE.BoxGeometry(0.026, 0.032, 0.026);
      for (let t = -1; t <= 1; t++) {
        const tooth = new THREE.Mesh(toothGeo, socketMat);
        tooth.position.set(t * 0.042, -0.05, 0.135);
        tooth.renderOrder = 13;
        proto.add(tooth);
      }

      markSubtreeSharedRigCache(proto);
      AnimalMeshFactory.sharedStaticAuraProtos.set('xraySkull', proto);
    }
    const cloned = proto.clone(true);
    while (cloned.children.length > 0) group.add(cloned.children[0]);
    freezeStaticSubtreeMatrices(group);
  }

  private populateUniversalXrayTorso(group: THREE.Group): void {
    let proto = AnimalMeshFactory.sharedStaticAuraProtos.get('xrayTorso');
    if (!proto) {
      proto = new THREE.Group();
      const boneMat = new THREE.MeshBasicMaterial({ color: 0xe8fdff });
      const arcMat = new THREE.MeshBasicMaterial({ color: 0x38f2ff });

      // Spine vertebrae stack
      const vertGeo = new THREE.CylinderGeometry(0.032, 0.034, 0.042, 8);
      for (let v = 0; v < 6; v++) {
        const vert = new THREE.Mesh(vertGeo, boneMat);
        vert.position.set(0, 0.16 - v * 0.062, -0.035);
        vert.renderOrder = 12;
        proto.add(vert);
      }

      // 3 curved cartoon rib pairs + clavicles + pelvis bone + humerus/femur bone rods
      const ribGeo = new THREE.TorusGeometry(0.115, 0.019, 6, 14, Math.PI * 1.42);
      for (let r = 0; r < 3; r++) {
        const rib = new THREE.Mesh(ribGeo, boneMat);
        const s = 1 - r * 0.11;
        rib.scale.set(s, s * 0.86, 1);
        rib.position.set(0, 0.11 - r * 0.068, 0.01);
        rib.rotation.set(Math.PI * 0.52, 0, Math.PI * 0.79);
        rib.renderOrder = 12;
        proto.add(rib);
      }

      const clavGeo = new THREE.CapsuleGeometry(0.018, 0.09, 4, 6);
      const limbGeo = new THREE.CapsuleGeometry(0.02, 0.12, 4, 6);
      for (const side of [-1, 1]) {
        const clav = new THREE.Mesh(clavGeo, boneMat);
        clav.position.set(side * 0.085, 0.165, 0.0);
        clav.rotation.z = side * (Math.PI * 0.44);
        clav.renderOrder = 12;
        proto.add(clav);

        const armBone = new THREE.Mesh(limbGeo, arcMat);
        armBone.position.set(side * 0.185, 0.075, 0.02);
        armBone.rotation.z = side * 0.34;
        armBone.renderOrder = 12;
        proto.add(armBone);

        const legBone = new THREE.Mesh(limbGeo, boneMat);
        legBone.position.set(side * 0.095, -0.25, 0.0);
        legBone.renderOrder = 12;
        proto.add(legBone);
      }

      const pelvis = new THREE.Mesh(new THREE.TorusGeometry(0.088, 0.022, 6, 12), boneMat);
      pelvis.scale.set(1.25, 0.72, 0.8);
      pelvis.position.set(0, -0.165, -0.005);
      pelvis.rotation.x = Math.PI * 0.38;
      pelvis.renderOrder = 12;
      proto.add(pelvis);

      markSubtreeSharedRigCache(proto);
      AnimalMeshFactory.sharedStaticAuraProtos.set('xrayTorso', proto);
    }
    const cloned = proto.clone(true);
    while (cloned.children.length > 0) group.add(cloned.children[0]);
    freezeStaticSubtreeMatrices(group);
  }

  private populatePowerAuraGroup(group: THREE.Group): void {
    let a = AnimalMeshFactory.sharedPowerAssets;
    if (!a) {
      const ringGeo = new THREE.RingGeometry(0.54, 0.7, 24);
      const sparkGeo = new THREE.OctahedronGeometry(0.08, 0);
      const sparkMat = new THREE.MeshBasicMaterial({ color: 0xfff07c });
      ringGeo.userData.sharedRigCache = true;
      sparkGeo.userData.sharedRigCache = true;
      sparkMat.userData.sharedRigCache = true;
      a = { ringGeo, sparkGeo, sparkMat };
      AnimalMeshFactory.sharedPowerAssets = a;
    }
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xffd13b,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
    });
    const innerRing = new THREE.Mesh(a.ringGeo, ringMat);
    innerRing.rotation.x = -Math.PI / 2;
    group.add(innerRing);

    for (let i = 0; i < 4; i++) {
      const ang = (i / 4) * Math.PI * 2;
      const spark = new THREE.Mesh(a.sparkGeo, a.sparkMat);
      spark.position.set(Math.cos(ang) * 0.68, 0.25 + (i % 2) * 0.3, Math.sin(ang) * 0.68);
      group.add(spark);
    }
    freezeStaticSubtreeMatrices(group);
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

  private static sharedUltGeos: {
    baseRingGeo: THREE.RingGeometry;
    crestRingGeo: THREE.RingGeometry;
    orbitGeo: THREE.TorusGeometry;
    pillarGeo: THREE.ConeGeometry;
    sparkGeo: THREE.OctahedronGeometry;
  } | null = null;

  private populateUltAuraGroup(group: THREE.Group): void {
    let g = AnimalMeshFactory.sharedUltGeos;
    if (!g) {
      const baseRingGeo = new THREE.RingGeometry(0.66, 0.94, 36);
      baseRingGeo.rotateX(-Math.PI / 2);
      const crestRingGeo = new THREE.RingGeometry(0.84, 0.98, 6);
      const orbitGeo = new THREE.TorusGeometry(0.74, 0.022, 8, 32);
      const pillarGeo = new THREE.ConeGeometry(0.068, 0.52, 5);
      const sparkGeo = new THREE.OctahedronGeometry(0.062, 0);
      g = { baseRingGeo, crestRingGeo, orbitGeo, pillarGeo, sparkGeo };
      for (const geo of Object.values(g)) geo.userData.sharedRigCache = true;
      AnimalMeshFactory.sharedUltGeos = g;
    }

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
    const baseRing = new THREE.Mesh(g.baseRingGeo, baseRingMat);
    baseRing.renderOrder = 6;
    baseRing.updateMatrix();
    baseRing.matrixAutoUpdate = false;
    floorGroup.add(baseRing);

    const crestMat = new THREE.MeshBasicMaterial({
      color: 0xfff3b0,
      transparent: true,
      opacity: 0.68,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const crestRing = new THREE.Mesh(g.crestRingGeo, crestMat);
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
    const orbitA = new THREE.Mesh(g.orbitGeo, orbitMat);
    orbitA.position.set(0, 0.16, 0);
    orbitA.renderOrder = 14;
    group.add(orbitA);

    const orbitB = new THREE.Mesh(g.orbitGeo, orbitMat);
    orbitB.position.set(0, 0.16, 0);
    orbitB.renderOrder = 14;
    group.add(orbitB);

    const pillarMat = new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    });
    const pillars: THREE.Mesh[] = [];
    for (let i = 0; i < 6; i++) {
      const p = new THREE.Mesh(g.pillarGeo, pillarMat);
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
    const sparks: THREE.Mesh[] = [];
    for (let i = 0; i < 8; i++) {
      const sp = new THREE.Mesh(g.sparkGeo, sparkMat);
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
  }

  private static sharedReviveAssets: {
    outerGeo: THREE.RingGeometry;
    fillGeo: THREE.CircleGeometry;
    segGeo: THREE.BoxGeometry;
    barHGeo: THREE.BoxGeometry;
    barVGeo: THREE.BoxGeometry;
    crossMat: THREE.MeshBasicMaterial;
  } | null = null;

  private populateReviveHaloGroup(group: THREE.Group): void {
    let a = AnimalMeshFactory.sharedReviveAssets;
    if (!a) {
      const outerGeo = new THREE.RingGeometry(0.92, 1.04, 40);
      const fillGeo = new THREE.CircleGeometry(0.9, 36);
      const segGeo = new THREE.BoxGeometry(0.24, 0.026, 0.11);
      const barHGeo = new THREE.BoxGeometry(0.15, 0.046, 0.042);
      const barVGeo = new THREE.BoxGeometry(0.046, 0.15, 0.042);
      const crossMat = new THREE.MeshBasicMaterial({
        color: 0xa7f3d0,
        transparent: true,
        opacity: 0.84,
        depthWrite: false,
      });
      for (const geo of [outerGeo, fillGeo, segGeo, barHGeo, barVGeo]) {
        geo.userData.sharedRigCache = true;
      }
      crossMat.userData.sharedRigCache = true;
      a = { outerGeo, fillGeo, segGeo, barHGeo, barVGeo, crossMat };
      AnimalMeshFactory.sharedReviveAssets = a;
    }

    const outerMat = new THREE.MeshBasicMaterial({
      color: 0x10b981,
      transparent: true,
      opacity: 0.68,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const outerRing = new THREE.Mesh(a.outerGeo, outerMat);
    outerRing.rotation.x = -Math.PI / 2;
    outerRing.renderOrder = 5;
    group.add(outerRing);

    const fillMat = new THREE.MeshBasicMaterial({
      color: 0x34d399,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const fillDisc = new THREE.Mesh(a.fillGeo, fillMat);
    fillDisc.rotation.x = -Math.PI / 2;
    fillDisc.position.y = -0.003;
    fillDisc.renderOrder = 4;
    group.add(fillDisc);

    const arcSegs: THREE.Mesh[] = [];
    const segCount = 16;
    for (let i = 0; i < segCount; i++) {
      const ang = (i / segCount) * Math.PI * 2;
      const segMat = new THREE.MeshBasicMaterial({
        color: 0x6ee7b7,
        transparent: true,
        opacity: 0.4,
        depthWrite: false,
      });
      const seg = new THREE.Mesh(a.segGeo, segMat);
      seg.position.set(Math.sin(ang) * 0.78, 0.014, -Math.cos(ang) * 0.78);
      seg.rotation.y = -ang;
      seg.renderOrder = 6;
      group.add(seg);
      arcSegs.push(seg);
    }

    const crosses: THREE.Group[] = [];
    for (let i = 0; i < 4; i++) {
      const cr = new THREE.Group();
      const bh = new THREE.Mesh(a.barHGeo, a.crossMat);
      const bv = new THREE.Mesh(a.barVGeo, a.crossMat);
      bh.renderOrder = 14;
      bv.renderOrder = 14;
      bh.updateMatrix();
      bh.matrixAutoUpdate = false;
      bv.updateMatrix();
      bv.matrixAutoUpdate = false;
      cr.add(bh, bv);
      group.add(cr);
      crosses.push(cr);
    }

    group.userData = { outerRing, fillDisc, arcSegs, crosses };
  }

  private static sharedSweatAssets: {
    dropGeo: THREE.SphereGeometry;
    dropMat: THREE.MeshPhysicalMaterial;
  } | null = null;

  private populateExhaustSweatGroup(group: THREE.Group): void {
    let a = AnimalMeshFactory.sharedSweatAssets;
    if (!a) {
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
      dropGeo.userData.sharedRigCache = true;
      dropMat.userData.sharedRigCache = true;
      a = { dropGeo, dropMat };
      AnimalMeshFactory.sharedSweatAssets = a;
    }

    for (let i = 0; i < 4; i++) {
      const drop = new THREE.Mesh(a.dropGeo, a.dropMat);
      drop.renderOrder = 17;
      group.add(drop);
    }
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
      lastHp: -1,
      hitSquash: 0,
      hitSquashVel: 0,
      hitFlashTimer: 0,
      hitRecoilSide: 1,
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
      lastHp: number;
      hitSquash: number;
      hitSquashVel: number;
      hitFlashTimer: number;
      hitRecoilSide: number;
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

    // Phase escalation detection (1 -> 2 -> 3) & punchy hit-flinch squash/flash on damage!
    if (boss.phase !== rig.curPhase) {
      rig.curPhase = boss.phase;
      meta.phaseFlashTimer = 0.65;
    }
    if (meta.phaseFlashTimer > 0) {
      meta.phaseFlashTimer = Math.max(0, meta.phaseFlashTimer - safeDt);
    }
    if (meta.lastHp < 0 || boss.hp > meta.lastHp) {
      meta.lastHp = boss.hp;
    } else if (boss.hp < meta.lastHp) {
      const dmg = meta.lastHp - boss.hp;
      meta.lastHp = boss.hp;
      meta.hitFlashTimer = 0.14;
      meta.hitRecoilSide = -meta.hitRecoilSide;
      meta.hitSquash = Math.max(-0.22, meta.hitSquash - Math.min(0.16, 0.055 + dmg * 0.0022));
      meta.hitSquashVel = -1.45;
    }
    if (meta.hitFlashTimer > 0) {
      meta.hitFlashTimer = Math.max(0, meta.hitFlashTimer - safeDt);
    }

    const phase = rig.curPhase;
    const isStunned = boss.action === 'stunned' || boss.stunnedTimer > 0.05;
    const isDefeated = boss.action === 'defeated' || boss.hp <= 0;
    const isTelegraph = boss.action === 'telegraph';
    const isSlam = boss.action === 'slam';
    const isLaser = boss.action === 'laser';
    const isRoar = boss.action === 'roar';

    // Update phase-reactive emissives (bloom-safe intensities 0.15..0.95 + crisp hit-flinch spike)
    const phaseBoost = phase === 3 ? 1.38 : phase === 2 ? 1.18 : 1.0;
    const flashBoost =
      (meta.phaseFlashTimer > 0 ? (meta.phaseFlashTimer / 0.65) * 0.35 : 0) +
      (meta.hitFlashTimer > 0 ? (meta.hitFlashTimer / 0.14) * 0.32 : 0);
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

    // Hit-flinch stagger & action squash/stretch (telegraph coil stretch -> slam pancake squash -> roar chest puff!)
    const hitFlinchW = meta.hitFlashTimer > 0 ? meta.hitFlashTimer / 0.14 : 0;
    if (hitFlinchW > 0 && !isDefeated) {
      bodyRotX -= hitFlinchW * 0.11;
      bodyRotZ += meta.hitRecoilSide * hitFlinchW * 0.09;
      headRotX -= hitFlinchW * 0.16;
      headRotY += meta.hitRecoilSide * hitFlinchW * 0.18;
    }
    const targetBossSquash = isDefeated
      ? -0.14
      : isSlam
      ? -0.18
      : isTelegraph
      ? 0.11
      : isRoar
      ? 0.13 + Math.sin(t * 24) * 0.03
      : 0;
    stepSpring1D(meta.hitSquash, meta.hitSquashVel, targetBossSquash, 32, 0.56, safeDt);
    meta.hitSquash = THREE.MathUtils.clamp(SCRATCH_SPRING_VAL, -0.26, 0.24);
    meta.hitSquashVel = SCRATCH_SPRING_VEL;
    const bsy = 1 + meta.hitSquash;
    const bsxz = 1 / Math.sqrt(Math.max(0.68, bsy));

    const poseSpeed = isSlam || isLaser ? 24 : isTelegraph || isRoar ? 16 : 10;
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
    rig.bodyPivot.scale.set(bsxz, bsy, bsxz);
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
