import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { ANIMAL_IDS } from '../../shared/constants';
import type { AnimalId, GraphicsQuality } from '../../shared/types';

export interface CustomGlbFitMeta {
  eyeY: number;
  eyeFrontZ: number;
  crownY: number;
  headCenterZ: number;
  headScale: number;
  neckY: number;
  backZ: number;
}

export interface CustomEyeLocalBounds {
  center: THREE.Vector3;
  width: number;
  height: number;
  frontZ: number;
}

export interface CustomModelExtrasConfig {
  eyesDazed?: string;
  eyesSquint?: string;
  xrayFrame?: string;
  furLayerMask?: string;
  furStrands?: string;
}

export interface CustomBoneBinding {
  bone: THREE.Bone;
  restLocalQuat: THREE.Quaternion;
  restWorldQuat: THREE.Quaternion;
  restPos: THREE.Vector3;
}

export interface CustomRigExtras {
  bones: Map<string, CustomBoneBinding>;
  eyesNeutral: THREE.Object3D[];
  eyesDazed: THREE.Object3D[];
  eyesSquint: THREE.Object3D[];
  xrayMeshes: THREE.Mesh[];
  furShellMeshes: THREE.Mesh[];
  coatMeshes: THREE.Mesh[];
  hasSkeleton: boolean;
  isAutoRigged: boolean;
  builtInEyewearMeshes: THREE.Object3D[];
  builtInCollarMeshes: THREE.Object3D[];
  eyeMeshes: THREE.Object3D[];
  eyeLocalBounds?: CustomEyeLocalBounds;
}

interface CachedCustomModel {
  template: THREE.Group;
  animations: THREE.AnimationClip[];
  fit: CustomGlbFitMeta;
  hasSkeleton: boolean;
  isAutoRigged: boolean;
  eyeLocalBounds?: CustomEyeLocalBounds;
}

export interface CustomModelInstance {
  group: THREE.Object3D;
  mixer: THREE.AnimationMixer | null;
  fit: CustomGlbFitMeta;
  extras: CustomRigExtras | null;
  bones: Map<string, THREE.Bone>;
  boneRestQuats: Map<string, THREE.Quaternion>;
  boneRestPositions: Map<string, THREE.Vector3>;
  isAutoRigged: boolean;
  builtInEyewearMeshes: THREE.Object3D[];
  builtInCollarMeshes: THREE.Object3D[];
  eyeMeshes: THREE.Object3D[];
  eyeLocalBounds?: CustomEyeLocalBounds;
}

interface FurShellMaterialSpec {
  furMaskTex: THREE.Texture | null;
  furStrandsTex: THREE.Texture;
  offset: number;
  layer: number;
  uvScale: number;
  rimColorHex: number;
}

const SHARED_FUR_STRANDS_URL = '/models/corgi/coat_fur_strands.png';

function smoothstep01(edge0: number, edge1: number, x: number): number {
  if (edge0 === edge1) return x < edge0 ? 0 : 1;
  const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function attachFurShellShader(mat: THREE.MeshStandardMaterial, spec: FurShellMaterialSpec): void {
  mat.userData = { ...(mat.userData ?? {}), furShellSpec: spec };
  const useTexMask = Boolean(spec.furMaskTex);
  mat.customProgramCacheKey = () => (useTexMask ? 'hound-fur-shell-v3' : 'plush-fur-shell-v3');
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uFurOffset = { value: spec.offset };
    shader.uniforms.uFurLayer = { value: spec.layer };
    shader.uniforms.uFurUvScale = { value: spec.uvScale };
    shader.uniforms.uFurStrandsMap = { value: spec.furStrandsTex };
    shader.uniforms.uFurRimColor = { value: new THREE.Color(spec.rimColorHex) };
    if (useTexMask && spec.furMaskTex) {
      shader.uniforms.uFurMaskMap = { value: spec.furMaskTex };
    }

    // Apply shell extrusion AFTER #include <skinning_vertex> so objectNormal (already transformed
    // once in #include <skinnormal_vertex>) is never double-skinned, while static non-skinned
    // meshes still receive the exact same normal-extrusion cleanly.
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uFurOffset;
        varying vec2 vFurUv;
        ${useTexMask ? '' : 'attribute vec2 aFurMask;\n        varying vec2 vFurMask;'}`
      )
      .replace(
        '#include <uv_vertex>',
        `#include <uv_vertex>
        vFurUv = uv;
        ${useTexMask ? '' : 'vFurMask = aFurMask;'}`
      )
      .replace(
        '#include <skinning_vertex>',
        `#include <skinning_vertex>
        vec3 furNormalDir = length(objectNormal) > 0.0001 ? normalize(objectNormal) : vec3(0.0, 1.0, 0.0);
        transformed += furNormalDir * uFurOffset;`
      );

    // Replace expensive physical Charlie sheen BRDF with a lightweight Fresnel plush rim
    // (sheen=0 drops USE_SHEEN / extra PMREM sheen probe across stacked alpha-discard layers).
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        ${useTexMask ? 'uniform sampler2D uFurMaskMap;' : 'varying vec2 vFurMask;'}
        uniform sampler2D uFurStrandsMap;
        uniform float uFurLayer;
        uniform float uFurUvScale;
        uniform vec3 uFurRimColor;
        varying vec2 vFurUv;`
      )
      .replace(
        '#include <alphamap_fragment>',
        `#include <alphamap_fragment>
        vec2 furMaskPair = ${useTexMask ? 'texture2D(uFurMaskMap, vFurUv).rg' : 'vFurMask'};
        float furLengthGate = smoothstep(uFurLayer * 0.58, uFurLayer * 0.58 + 0.24, furMaskPair.y);
        float furMask = furMaskPair.x * furLengthGate;
        vec4 strandSample = texture2D(uFurStrandsMap, vFurUv * uFurUvScale);
        float strand = max(strandSample.r, strandSample.g);
        float furAlpha = smoothstep(uFurLayer - 0.14, uFurLayer + 0.16, strand) * furMask;
        if (furAlpha < 0.08) discard;
        diffuseColor.a *= furAlpha * (1.0 - uFurLayer * 0.56);`
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        float furNdotV = clamp(abs(dot(geometryNormal, geometryViewDir)), 0.0, 1.0);
        float furRim = pow(1.0 - furNdotV, 2.3) * (0.16 + uFurLayer * 0.15);
        totalEmissiveRadiance += uFurRimColor * furRim * (0.45 + diffuseColor.rgb * 0.55);`
      );
  };
  mat.needsUpdate = true;
}

/**
 * Safely remaps an extra SkinnedMesh's `skinIndex` attribute (by cloning geometry/attributes so
 * shared templates are never mutated) to match `primarySkeleton.bones` by bone name, and computes
 * a compatible bindMatrix so modular parts (eyes_dazed, eyes_squint, xray_frame) track the main
 * rig with zero jitter or offset even when source bone indices/order or rig transforms differ.
 */
function rebindSkinnedPartToPrimarySkeleton(
  sm: THREE.SkinnedMesh,
  primarySkeleton: THREE.Skeleton,
  primaryBoneIndexByName: Map<string, number>
): THREE.Matrix4 {
  const srcSkeleton = sm.skeleton;
  const srcBones = srcSkeleton?.bones ?? [];
  const srcInverses = srcSkeleton?.boneInverses ?? [];
  const primaryInverses = primarySkeleton.boneInverses;

  const indexRemap = new Int32Array(srcBones.length);
  let needsRemap = srcBones.length !== primarySkeleton.bones.length;
  let firstMatchedSrc = -1;
  let firstMatchedDst = -1;
  let maxTargetIndex = 0;

  for (let i = 0; i < srcBones.length; i++) {
    const srcBone = srcBones[i];
    let dstIdx = srcBone?.name ? primaryBoneIndexByName.get(srcBone.name) : undefined;
    if (dstIdx === undefined && srcBone) {
      let parent = srcBone.parent;
      while (parent) {
        if (parent.name) {
          const ancestorIdx = primaryBoneIndexByName.get(parent.name);
          if (ancestorIdx !== undefined) {
            dstIdx = ancestorIdx;
            break;
          }
        }
        parent = parent.parent;
      }
    }
    if (dstIdx === undefined) {
      indexRemap[i] = -1;
      needsRemap = true;
    } else {
      indexRemap[i] = dstIdx;
      if (dstIdx !== i) needsRemap = true;
      if (dstIdx > maxTargetIndex) maxTargetIndex = dstIdx;
      if (firstMatchedSrc < 0 && srcInverses[i] && primaryInverses[dstIdx]) {
        firstMatchedSrc = i;
        firstMatchedDst = dstIdx;
      }
    }
  }

  if (needsRemap && sm.geometry?.attributes?.skinIndex) {
    const origGeo = sm.geometry;
    const clonedGeo = origGeo.clone();
    const srcIdxAttr = clonedGeo.attributes.skinIndex;
    const srcWtAttr = clonedGeo.attributes.skinWeight;
    const itemSize = srcIdxAttr.itemSize;
    const vertCount = srcIdxAttr.count;
    const needsUint16 = maxTargetIndex > 255 || !(srcIdxAttr.array instanceof Uint8Array);
    const outIdxArray = needsUint16
      ? new Uint16Array(vertCount * itemSize)
      : new Uint8Array(vertCount * itemSize);

    let outWtArray: Float32Array | null = null;
    if (srcWtAttr) {
      outWtArray = new Float32Array(vertCount * srcWtAttr.itemSize);
    }

    for (let v = 0; v < vertCount; v++) {
      let weightSum = 0;
      let hadUnmappedWeight = false;
      for (let c = 0; c < itemSize; c++) {
        const oldIdx = Math.round(srcIdxAttr.getComponent(v, c));
        const mapped = oldIdx >= 0 && oldIdx < indexRemap.length ? indexRemap[oldIdx] : -1;
        const w = srcWtAttr && c < srcWtAttr.itemSize ? srcWtAttr.getComponent(v, c) : 0;
        if (mapped >= 0) {
          outIdxArray[v * itemSize + c] = mapped;
          if (outWtArray && c < srcWtAttr.itemSize) {
            outWtArray[v * srcWtAttr.itemSize + c] = w;
            weightSum += w;
          }
        } else {
          outIdxArray[v * itemSize + c] = 0;
          if (outWtArray && c < srcWtAttr.itemSize) {
            outWtArray[v * srcWtAttr.itemSize + c] = 0;
            if (w > 0) hadUnmappedWeight = true;
          }
        }
      }
      if (outWtArray && srcWtAttr && hadUnmappedWeight) {
        const wtItemSize = srcWtAttr.itemSize;
        if (weightSum > 1e-6) {
          const invSum = 1 / weightSum;
          for (let c = 0; c < wtItemSize; c++) {
            outWtArray[v * wtItemSize + c] *= invSum;
          }
        } else {
          outIdxArray[v * itemSize] = 0;
          outWtArray[v * wtItemSize] = 1;
        }
      }
    }

    clonedGeo.setAttribute('skinIndex', new THREE.BufferAttribute(outIdxArray, itemSize, false));
    if (outWtArray && srcWtAttr) {
      clonedGeo.setAttribute(
        'skinWeight',
        new THREE.BufferAttribute(outWtArray, srcWtAttr.itemSize, false)
      );
    }
    sm.geometry = clonedGeo;
    if (origGeo.userData?.sharedCustomGlb !== true) {
      origGeo.dispose();
    }
  }

  // Ensure bindMatrix aligns vertex bind space with primarySkeleton's boneInverses:
  // primaryIBM[dst] * compatibleBindMatrix == srcIBM[src] * sm.bindMatrix
  const compatibleBindMatrix = sm.bindMatrix.clone();
  if (firstMatchedSrc >= 0 && firstMatchedDst >= 0) {
    const primaryInv = primaryInverses[firstMatchedDst];
    const srcInv = srcInverses[firstMatchedSrc];
    let maxDiff = 0;
    for (let k = 0; k < 16; k++) {
      const d = Math.abs(primaryInv.elements[k] - srcInv.elements[k]);
      if (d > maxDiff) maxDiff = d;
    }
    if (maxDiff > 1e-4) {
      const primaryBindFromBone = primaryInv.clone().invert();
      compatibleBindMatrix.copy(primaryBindFromBone).multiply(srcInv).multiply(sm.bindMatrix);
    }
  }

  return compatibleBindMatrix;
}

const RIG_FK_REPARENTS: ReadonlyArray<readonly [string, string]> = [
  ['rig_spine_b', 'rig_thorax'],
  ['rig_humerus_l', 'rig_radius_l'],
  ['rig_humerus_r', 'rig_radius_r'],
  ['rig_femur_l', 'rig_tibia_l_01'],
  ['rig_femur_r', 'rig_tibia_r_01'],
];

// =============================================================================
// ANATOMICAL AUTO-RIGGING SPEC FOR THE 5 STATIC .GLB SPECIES
// All coordinates are in CustomModelLoader normalized space (minY = -0.52, maxY = 0.66, +X = Left, +Z = Front)
// =============================================================================
interface AutoRigAnatomySpec {
  torsoZ: number;
  pelvisY: number;
  spineAY: number;
  thoraxY: number;
  neckY: number;
  headBlendStart: number;
  headBlendEnd: number;
  craniumY: number;
  headZ: number;
  // Arm centerline (left +X; right mirrors -X)
  torsoHalfW: number;
  armpitY: number;
  armTopY: number;
  shX: number;
  shY: number;
  armZ: number;
  elbX: number;
  elbY: number;
  wristX: number;
  wristY: number;
  handX: number;
  handY: number;
  armTipX: number;
  armRadius: number;
  // Legs (left +X; right mirrors -X)
  legX: number;
  hipY: number;
  kneeY: number;
  crotchY: number;
  legZ: number;
  // Tail
  tailStartZ: number;
  tailMidZ: number;
  tailTipZ: number;
  tailBaseY: number;
  tailMidY: number;
  tailMaxY: number;
  // Optional ears
  ears?: {
    x: number;
    y: number;
    z: number;
    mode: 'floppy' | 'upright' | 'tiny';
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
  };
  // Optional collar/medallion charm bone
  neckband?: {
    y: number;
    z: number;
  };
}

const AUTO_RIG_SPECS: Partial<Record<AnimalId, AutoRigAnatomySpec>> = {
  croc: {
    torsoZ: -0.06,
    pelvisY: -0.35,
    spineAY: -0.17,
    thoraxY: 0.05,
    neckY: 0.22,
    headBlendStart: 0.17,
    headBlendEnd: 0.33,
    craniumY: 0.42,
    headZ: 0.04,
    torsoHalfW: 0.27,
    armpitY: 0.155,
    armTopY: 0.30,
    shX: 0.24,
    shY: 0.21,
    armZ: -0.09,
    elbX: 0.45,
    elbY: 0.15,
    wristX: 0.62,
    wristY: 0.04,
    handX: 0.69,
    handY: 0.01,
    armTipX: 0.765,
    armRadius: 0.145,
    legX: 0.15,
    hipY: -0.38,
    kneeY: -0.46,
    crotchY: -0.465,
    legZ: -0.01,
    tailStartZ: -0.17,
    tailMidZ: -0.31,
    tailTipZ: -0.45,
    tailBaseY: -0.37,
    tailMidY: -0.40,
    tailMaxY: -0.16,
    neckband: { y: 0.14, z: 0.19 },
  },
  otter: {
    torsoZ: 0.06,
    pelvisY: -0.34,
    spineAY: -0.18,
    thoraxY: 0.02,
    neckY: 0.25,
    headBlendStart: 0.19,
    headBlendEnd: 0.34,
    craniumY: 0.45,
    headZ: 0.13,
    torsoHalfW: 0.255,
    armpitY: 0.05,
    armTopY: 0.22,
    shX: 0.22,
    shY: 0.11,
    armZ: 0.04,
    elbX: 0.43,
    elbY: 0.06,
    wristX: 0.60,
    wristY: -0.03,
    handX: 0.66,
    handY: -0.05,
    armTipX: 0.725,
    armRadius: 0.135,
    legX: 0.135,
    hipY: -0.385,
    kneeY: -0.46,
    crotchY: -0.485,
    legZ: 0.10,
    tailStartZ: -0.13,
    tailMidZ: -0.28,
    tailTipZ: -0.43,
    tailBaseY: -0.37,
    tailMidY: -0.39,
    tailMaxY: -0.21,
    ears: {
      x: 0.18,
      y: 0.58,
      z: 0.11,
      mode: 'tiny',
      minX: 0.16,
      maxX: 0.25,
      minY: 0.55,
      maxY: 0.66,
    },
  },
  dino: {
    torsoZ: -0.01,
    pelvisY: -0.34,
    spineAY: -0.18,
    thoraxY: 0.02,
    neckY: 0.23,
    headBlendStart: 0.18,
    headBlendEnd: 0.29,
    craniumY: 0.41,
    headZ: 0.11,
    torsoHalfW: 0.252,
    armpitY: 0.048,
    armTopY: 0.21,
    shX: 0.22,
    shY: 0.12,
    armZ: -0.01,
    elbX: 0.43,
    elbY: 0.05,
    wristX: 0.59,
    wristY: -0.05,
    handX: 0.65,
    handY: -0.07,
    armTipX: 0.715,
    armRadius: 0.135,
    legX: 0.145,
    hipY: -0.385,
    kneeY: -0.46,
    crotchY: -0.485,
    legZ: 0.04,
    tailStartZ: -0.17,
    tailMidZ: -0.35,
    tailTipZ: -0.53,
    tailBaseY: -0.37,
    tailMidY: -0.40,
    tailMaxY: -0.16,
  },
  golden: {
    torsoZ: 0.01,
    pelvisY: -0.34,
    spineAY: -0.18,
    thoraxY: 0.02,
    neckY: 0.24,
    headBlendStart: 0.18,
    headBlendEnd: 0.32,
    craniumY: 0.44,
    headZ: 0.08,
    torsoHalfW: 0.255,
    armpitY: 0.05,
    armTopY: 0.22,
    shX: 0.22,
    shY: 0.11,
    armZ: -0.01,
    elbX: 0.43,
    elbY: 0.05,
    wristX: 0.60,
    wristY: -0.04,
    handX: 0.66,
    handY: -0.055,
    armTipX: 0.725,
    armRadius: 0.135,
    legX: 0.135,
    hipY: -0.385,
    kneeY: -0.46,
    crotchY: -0.485,
    legZ: 0.06,
    tailStartZ: -0.16,
    tailMidZ: -0.29,
    tailTipZ: -0.41,
    tailBaseY: -0.28,
    tailMidY: -0.20,
    tailMaxY: -0.03,
    ears: {
      x: 0.20,
      y: 0.52,
      z: 0.08,
      mode: 'floppy',
      minX: 0.215,
      maxX: 0.30,
      minY: 0.28,
      maxY: 0.58,
    },
    neckband: { y: 0.16, z: 0.22 },
  },
  husky: {
    torsoZ: 0.03,
    pelvisY: -0.34,
    spineAY: -0.18,
    thoraxY: 0.0,
    neckY: 0.19,
    headBlendStart: 0.14,
    headBlendEnd: 0.27,
    craniumY: 0.39,
    headZ: 0.08,
    torsoHalfW: 0.232,
    armpitY: -0.02,
    armTopY: 0.15,
    shX: 0.20,
    shY: 0.08,
    armZ: -0.01,
    elbX: 0.40,
    elbY: -0.03,
    wristX: 0.55,
    wristY: -0.10,
    handX: 0.61,
    handY: -0.11,
    armTipX: 0.665,
    armRadius: 0.13,
    legX: 0.125,
    hipY: -0.385,
    kneeY: -0.46,
    crotchY: -0.485,
    legZ: 0.06,
    tailStartZ: -0.15,
    tailMidZ: -0.26,
    tailTipZ: -0.37,
    tailBaseY: -0.27,
    tailMidY: -0.18,
    tailMaxY: -0.02,
    ears: {
      x: 0.13,
      y: 0.51,
      z: 0.07,
      mode: 'upright',
      minX: 0.045,
      maxX: 0.22,
      minY: 0.50,
      maxY: 0.67,
    },
    neckband: { y: 0.08, z: 0.19 },
  },
};

type AutoRigSubmeshRole =
  | 'body'
  | 'dorsal'
  | 'headRigid'
  | 'handClaw'
  | 'footClaw'
  | 'collarStrap'
  | 'collarCharm';

function classifyAutoRigSubmeshRole(animal: AnimalId, meshName: string, matName: string): AutoRigSubmeshRole {
  const n = meshName || matName;
  if (animal === 'croc') {
    if (/^Croc2$/i.test(n)) return 'handClaw';
    if (/^Croc3$/i.test(n)) return 'footClaw';
    if (/^Croc4$/i.test(n)) return 'dorsal';
    if (/^(Croc5|Croc8|Croc9|Croc10)$/i.test(n)) return 'headRigid';
    if (/^Croc6$/i.test(n)) return 'collarStrap';
    if (/^Croc7$/i.test(n)) return 'collarCharm';
    return 'body';
  }
  if (animal === 'dino') {
    if (/^Dino5$/i.test(n)) return 'handClaw';
    if (/^Dino3$/i.test(n)) return 'footClaw';
    if (/^Dino2$/i.test(n)) return 'dorsal';
    if (/^(Dino0|Dino4)$/i.test(n)) return 'headRigid';
    return 'body';
  }
  if (animal === 'otter') {
    if (/^(Otter3|Otter4)$/i.test(n)) return 'headRigid';
    return 'body';
  }
  if (animal === 'golden') {
    if (/^(Golden6|Golden7)$/i.test(n)) return 'headRigid';
    if (/^Golden3$/i.test(n)) return 'collarStrap';
    if (/^(Golden4|Golden5)$/i.test(n)) return 'collarCharm';
    return 'body';
  }
  if (animal === 'husky') {
    if (/^(Husky7|Husky8)$/i.test(n)) return 'headRigid';
    if (/^Husky3$/i.test(n)) return 'collarCharm';
    if (/^(Husky4|Husky5|Husky6)$/i.test(n)) return 'collarStrap';
    return 'body';
  }
  if (/eye|pupil|iris|nose|tooth|teeth/i.test(n)) return 'headRigid';
  if (/collar|tag|medal|pendant/i.test(n)) return 'collarStrap';
  return 'body';
}

// Canonical bone indices in our procedural 18-bone skeleton
const BONE_PELVIS = 0;
const BONE_SPINE_A = 1;
const BONE_THORAX = 2;
const BONE_CERVICAL_A = 3;
const BONE_CRANIUM = 4;
const BONE_HUMERUS_L = 5;
const BONE_RADIUS_L = 6;
const BONE_CARPUS_L = 7;
const BONE_IK_ANCHOR_L = 8;
const BONE_HUMERUS_R = 9;
const BONE_RADIUS_R = 10;
const BONE_CARPUS_R = 11;
const BONE_IK_GRIP_R = 12;
const BONE_FEMUR_L = 13;
const BONE_TIBIA_L = 14;
const BONE_FEMUR_R = 15;
const BONE_TIBIA_R = 16;
const BONE_TAIL_01 = 17;
const BONE_TAIL_02 = 18;
// Optional dynamic indices appended per species: rig_pinna_l_01, rig_pinna_r_01, rig_neckband_02

interface BuiltProceduralSkeleton {
  rigRoot: THREE.Group;
  skeleton: THREE.Skeleton;
  boneIndexByName: Map<string, number>;
}

function buildProceduralSkeletonInRawSpace(
  spec: AutoRigAnatomySpec,
  normScale: number,
  normOffset: THREE.Vector3
): BuiltProceduralSkeleton {
  const rigRoot = new THREE.Group();
  rigRoot.name = 'rig_root';

  const invScale = normScale > 1e-6 ? 1 / normScale : 1;
  const toRaw = (nx: number, ny: number, nz: number): THREE.Vector3 =>
    new THREE.Vector3(
      (nx - normOffset.x) * invScale,
      (ny - normOffset.y) * invScale,
      (nz - normOffset.z) * invScale
    );

  const bones: THREE.Bone[] = [];
  const rawPositions: THREE.Vector3[] = [];
  const boneIndexByName = new Map<string, number>();

  const addBone = (
    name: string,
    parentIdx: number | null,
    nx: number,
    ny: number,
    nz: number
  ): number => {
    const b = new THREE.Bone();
    b.name = name;
    const rawPos = toRaw(nx, ny, nz);
    if (parentIdx === null) {
      b.position.copy(rawPos);
      rigRoot.add(b);
    } else {
      b.position.copy(rawPos).sub(rawPositions[parentIdx]);
      bones[parentIdx].add(b);
    }
    const idx = bones.length;
    bones.push(b);
    rawPositions.push(rawPos);
    boneIndexByName.set(name, idx);
    return idx;
  };

  // Exact canonical bone order matching constants above (0..18)
  addBone('rig_pelvis', null, 0, spec.pelvisY, spec.torsoZ);
  addBone('rig_spine_a', BONE_PELVIS, 0, spec.spineAY, spec.torsoZ);
  addBone('rig_thorax', BONE_SPINE_A, 0, spec.thoraxY, spec.torsoZ);
  addBone('rig_cervical_a', BONE_THORAX, 0, spec.neckY, spec.headZ);
  addBone('rig_cranium', BONE_CERVICAL_A, 0, spec.craniumY, spec.headZ);

  // Left arm (+X)
  addBone('rig_humerus_l', BONE_THORAX, spec.shX, spec.shY, spec.armZ);
  addBone('rig_radius_l', BONE_HUMERUS_L, spec.elbX, spec.elbY, spec.armZ);
  addBone('rig_carpus_l', BONE_RADIUS_L, spec.wristX, spec.wristY, spec.armZ);
  addBone('ik_anchor_l', BONE_CARPUS_L, spec.handX, spec.handY, spec.armZ);

  // Right arm (-X)
  addBone('rig_humerus_r', BONE_THORAX, -spec.shX, spec.shY, spec.armZ);
  addBone('rig_radius_r', BONE_HUMERUS_R, -spec.elbX, spec.elbY, spec.armZ);
  addBone('rig_carpus_r', BONE_RADIUS_R, -spec.wristX, spec.wristY, spec.armZ);
  addBone('ik_grip_r', BONE_CARPUS_R, -spec.handX, spec.handY, spec.armZ);

  // Legs
  addBone('rig_femur_l', BONE_PELVIS, spec.legX, spec.hipY, spec.legZ);
  addBone('rig_tibia_l_01', BONE_FEMUR_L, spec.legX, spec.kneeY, spec.legZ);
  addBone('rig_femur_r', BONE_PELVIS, -spec.legX, spec.hipY, spec.legZ);
  addBone('rig_tibia_r_01', BONE_FEMUR_R, -spec.legX, spec.kneeY, spec.legZ);

  // Tail
  addBone('rig_tail_01', BONE_PELVIS, 0, spec.tailBaseY, spec.tailStartZ);
  addBone('rig_tail_02', BONE_TAIL_01, 0, spec.tailMidY, spec.tailMidZ);

  // Optional ears & neckband medallion
  if (spec.ears) {
    addBone('rig_pinna_l_01', BONE_CRANIUM, spec.ears.x, spec.ears.y, spec.ears.z);
    addBone('rig_pinna_r_01', BONE_CRANIUM, -spec.ears.x, spec.ears.y, spec.ears.z);
  }
  if (spec.neckband) {
    addBone('rig_neckband_02', BONE_THORAX, 0, spec.neckband.y, spec.neckband.z);
  }

  rigRoot.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones);
  skeleton.calculateInverses();

  return { rigRoot, skeleton, boneIndexByName };
}

function writeTop4Weights(
  accum: Float32Array,
  boneCount: number,
  v: number,
  outIdx: Uint8Array,
  outWt: Float32Array
): void {
  let i0 = 0, i1 = 0, i2 = 0, i3 = 0;
  let w0 = 0, w1 = 0, w2 = 0, w3 = 0;
  for (let b = 0; b < boneCount; b++) {
    const w = accum[b];
    if (w <= 1e-5) continue;
    if (w > w0) {
      w3 = w2; i3 = i2;
      w2 = w1; i2 = i1;
      w1 = w0; i1 = i0;
      w0 = w; i0 = b;
    } else if (w > w1) {
      w3 = w2; i3 = i2;
      w2 = w1; i2 = i1;
      w1 = w; i1 = b;
    } else if (w > w2) {
      w3 = w2; i3 = i2;
      w2 = w; i2 = b;
    } else if (w > w3) {
      w3 = w; i3 = b;
    }
  }
  const sum = w0 + w1 + w2 + w3;
  const off = v * 4;
  if (sum > 1e-6) {
    const inv = 1 / sum;
    outIdx[off] = i0;
    outIdx[off + 1] = i1;
    outIdx[off + 2] = i2;
    outIdx[off + 3] = i3;
    outWt[off] = w0 * inv;
    outWt[off + 1] = w1 * inv;
    outWt[off + 2] = w2 * inv;
    outWt[off + 3] = w3 * inv;
  } else {
    outIdx[off] = BONE_PELVIS;
    outIdx[off + 1] = 0;
    outIdx[off + 2] = 0;
    outIdx[off + 3] = 0;
    outWt[off] = 1;
    outWt[off + 1] = 0;
    outWt[off + 2] = 0;
    outWt[off + 3] = 0;
  }
}

function computeAnatomicalSkinAttributes(
  geometry: THREE.BufferGeometry,
  role: AutoRigSubmeshRole,
  spec: AutoRigAnatomySpec,
  boneIndexByName: Map<string, number>,
  boneCount: number,
  normScale: number,
  normOffset: THREE.Vector3
): void {
  const posAttr = geometry.attributes.position;
  if (!posAttr) return;
  const count = posAttr.count;
  const skinIndices = new Uint8Array(count * 4);
  const skinWeights = new Float32Array(count * 4);
  const accum = new Float32Array(boneCount);

  const pinnaLIdx = boneIndexByName.get('rig_pinna_l_01') ?? -1;
  const pinnaRIdx = boneIndexByName.get('rig_pinna_r_01') ?? -1;
  const neckbandIdx = boneIndexByName.get('rig_neckband_02') ?? BONE_THORAX;

  // Precompute left-arm ray vector (+X side; right mirrors X) out to true fingertip extent
  const armDx = spec.armTipX - spec.shX;
  const armDy = spec.handY - spec.shY;
  const armLenSq = Math.max(1e-6, armDx * armDx + armDy * armDy);

  for (let v = 0; v < count; v++) {
    const x = posAttr.getX(v) * normScale + normOffset.x;
    const y = posAttr.getY(v) * normScale + normOffset.y;
    const z = posAttr.getZ(v) * normScale + normOffset.z;
    const off = v * 4;

    if (role === 'headRigid') {
      skinIndices[off] = BONE_CRANIUM;
      skinWeights[off] = 1;
      continue;
    }
    if (role === 'handClaw') {
      skinIndices[off] = x >= 0 ? BONE_CARPUS_L : BONE_CARPUS_R;
      skinWeights[off] = 1;
      continue;
    }
    if (role === 'footClaw') {
      // Match foot-skin pelvis-bridge & knee blend exactly so inner/outer toe claws never drift
      const clawAbsX = Math.abs(x);
      const centerBridge = smoothstep01(0.032, 0.15, clawAbsX);
      const footBridge = smoothstep01(0.032, 0.118, clawAbsX);
      const crotchBlend = smoothstep01(spec.crotchY + 0.035, spec.crotchY - 0.03, y);
      const legShare = centerBridge + (footBridge - centerBridge) * crotchBlend;
      const kneeBlend = smoothstep01(spec.kneeY + 0.035, spec.kneeY - 0.035, y);
      const bFem = x >= 0 ? BONE_FEMUR_L : BONE_FEMUR_R;
      const bTib = x >= 0 ? BONE_TIBIA_L : BONE_TIBIA_R;
      skinIndices[off] = bTib;
      skinIndices[off + 1] = bFem;
      skinIndices[off + 2] = BONE_PELVIS;
      skinWeights[off] = legShare * kneeBlend;
      skinWeights[off + 1] = legShare * (1 - kneeBlend);
      skinWeights[off + 2] = Math.max(0, 1 - legShare);
      continue;
    }
    if (role === 'collarCharm') {
      skinIndices[off] = neckbandIdx;
      skinWeights[off] = 1;
      continue;
    }
    if (role === 'collarStrap') {
      const headT = smoothstep01(spec.neckY - 0.04, spec.neckY + 0.08, y) * 0.38;
      skinIndices[off] = BONE_THORAX;
      skinIndices[off + 1] = BONE_CERVICAL_A;
      skinWeights[off] = 1 - headT;
      skinWeights[off + 1] = headT;
      continue;
    }

    accum.fill(0);
    const absX = Math.abs(x);

    // 1. Tail weight (rear Z mask below tailMaxY — isolates tail cleanly from legs & arms)
    let tailW = 0;
    const tailSpanZ = Math.max(0.08, spec.tailStartZ - spec.tailTipZ);
    const tailZMask = smoothstep01(spec.tailStartZ + 0.03, spec.tailStartZ - 0.07, z);
    const tailYMask = smoothstep01(spec.tailMaxY + 0.05, spec.tailMaxY - 0.05, y);
    const tailXMask = 1 - smoothstep01(0.14, 0.23, absX);
    tailW = tailZMask * tailYMask * tailXMask;

    // 2. Arm weight (ONLY on 'body' — dorsal spikes/scales skip arms & legs completely)
    // Strict torso-keepout below armpitY prevents ribcage/belly flaps in celebrate, while
    // unclamped distal projection (tProj >= 0) guarantees 100% arm weight all the way to fingertips!
    let armW = 0;
    if (role === 'body' && absX > spec.shX - 0.035 && y > spec.hipY + 0.06 && y < spec.armTopY + 0.05) {
      const relX = absX - spec.shX;
      const relY = y - spec.shY;
      const relZ = z - spec.armZ;
      const t = (relX * armDx + relY * armDy) / armLenSq;
      // Unclamped distal projection prevents dPerp from growing past handX and pinning fingertips to thorax
      const tProj = Math.max(0, t);
      const qx = relX - tProj * armDx;
      const qy = relY - tProj * armDy;
      const dPerp = Math.hypot(qx, qy, relZ);

      // Vertical ceiling keeps head/cheeks out of arm weights
      const headCeiling = 1 - smoothstep01(spec.armTopY - 0.01, spec.armTopY + 0.045, y);

      if (absX > spec.torsoHalfW + 0.045) {
        // Clearly outside torso wall & air gap: 100% arm weight all the way to the outermost fingertips
        const distalRadial = 1 - smoothstep01(spec.armRadius * 1.45, spec.armRadius * 2.15, dPerp);
        armW = Math.max(distalRadial, smoothstep01(spec.torsoHalfW + 0.045, spec.torsoHalfW + 0.085, absX)) * headCeiling * (1 - tailW);
      } else if (y >= spec.armpitY - 0.02) {
        // Shoulder/deltoid transition zone at or above the armpit crease
        const shoulderGate = smoothstep01(spec.shX - 0.03, spec.shX + 0.09, absX);
        const pitGate = smoothstep01(spec.armpitY - 0.025, spec.armpitY + 0.03, y);
        const radialGate = 1 - smoothstep01(spec.armRadius * 0.85, spec.armRadius * 1.32, dPerp);
        armW = shoulderGate * pitGate * radialGate * headCeiling * (1 - tailW);
      } else {
        // Below armpit crease and inside torsoHalfW + 0.045: strictly torso ribcage (0.000 arm bleed)
        armW = smoothstep01(spec.torsoHalfW + 0.015, spec.torsoHalfW + 0.048, absX) * headCeiling * (1 - tailW);
      }

      if (armW > 1e-4) {
        const isLeft = x >= 0;
        const bHum = isLeft ? BONE_HUMERUS_L : BONE_HUMERUS_R;
        const bRad = isLeft ? BONE_RADIUS_L : BONE_RADIUS_R;
        const bCarp = isLeft ? BONE_CARPUS_L : BONE_CARPUS_R;

        // Smooth wide elbow & wrist blend along true shoulder -> fingertip span
        const tNorm = THREE.MathUtils.clamp(t, 0, 1);
        const wElbow = smoothstep01(0.32, 0.68, tNorm);
        const wWrist = smoothstep01(0.68, 0.86, tNorm);
        const humShare = 1 - wElbow;
        const radShare = wElbow * (1 - wWrist);
        const carpShare = wElbow * wWrist;

        accum[bHum] += armW * humShare;
        accum[bRad] += armW * radShare;
        accum[bCarp] += armW * carpShare;
      }
    }

    // 3. Leg weight (ONLY on 'body', forward of tail and below hipY)
    // Uses Corgi's pelvis-bridge principle: the solid front belly/crotch centerline (|x| ~ 0 above
    // crotchY) stays anchored to rig_pelvis while protruding legs/feet get full crisp femur+tibia
    // motion, eliminating scissor-tearing during ±1.05 rad sprint strides and -1.45 rad Song Phi Cuoc!
    let legW = 0;
    if (role === 'body' && y < spec.hipY + 0.05) {
      const legYMask = smoothstep01(spec.hipY + 0.045, spec.hipY - 0.075, y);
      const centerBridge = smoothstep01(0.032, 0.15, absX);
      const footBridge = smoothstep01(0.032, 0.118, absX);
      const crotchBlend = smoothstep01(spec.crotchY + 0.035, spec.crotchY - 0.03, y);
      const xLegGate = centerBridge + (footBridge - centerBridge) * crotchBlend;
      // Keep upper round belly bulge smooth on rig_pelvis while full lower leg/foot swings freely
      const bellyProtect =
        1 -
        smoothstep01(spec.hipY - 0.06, spec.hipY + 0.01, y) *
          smoothstep01(spec.legZ + 0.09, spec.legZ + 0.21, z) *
          0.65;
      legW = legYMask * xLegGate * bellyProtect * (1 - tailW) * (1 - armW);
      if (legW > 1e-4) {
        const kneeBlend = smoothstep01(spec.kneeY + 0.035, spec.kneeY - 0.035, y);
        if (x >= 0) {
          accum[BONE_FEMUR_L] += legW * (1 - kneeBlend);
          accum[BONE_TIBIA_L] += legW * kneeBlend;
        } else {
          accum[BONE_FEMUR_R] += legW * (1 - kneeBlend);
          accum[BONE_TIBIA_R] += legW * kneeBlend;
        }
      }
    }

    // 4. Tail bone distribution
    if (tailW > 1e-4) {
      const tailEff = tailW * (1 - armW);
      const uTail = THREE.MathUtils.clamp((spec.tailStartZ - z) / tailSpanZ, 0, 1);
      const t1 = smoothstep01(0.0, 0.38, uTail);
      const t2 = smoothstep01(0.38, 0.85, uTail);
      accum[BONE_PELVIS] += tailEff * (1 - t1);
      accum[BONE_TAIL_01] += tailEff * t1 * (1 - t2);
      accum[BONE_TAIL_02] += tailEff * t1 * t2;
    }

    // 5. Trunk / Spine / Neck / Head / Ears on remaining weight
    const coreW = Math.max(0, 1 - armW - legW - tailW * (1 - armW));
    if (coreW > 1e-4) {
      // Smooth vertical spline: pelvis -> spine_a -> thorax -> cervical_a -> cranium
      const toSpine = smoothstep01(spec.pelvisY - 0.02, spec.spineAY + 0.03, y);
      const toThorax = smoothstep01(spec.spineAY - 0.01, spec.thoraxY + 0.03, y);
      const toNeck = smoothstep01(spec.headBlendStart, spec.neckY + 0.03, y);
      const toCranium = smoothstep01(spec.neckY - 0.01, spec.headBlendEnd, y);

      const wPelvis = 1 - toSpine;
      const wSpine = toSpine * (1 - toThorax);
      const wThorax = toThorax * (1 - toNeck);
      const wNeck = toNeck * (1 - toCranium);
      const wCranium = toNeck * toCranium;

      accum[BONE_PELVIS] += coreW * wPelvis;
      accum[BONE_SPINE_A] += coreW * wSpine;
      accum[BONE_THORAX] += coreW * wThorax;
      accum[BONE_CERVICAL_A] += coreW * wNeck;

      // Optional ear weighting carved smoothly out of wCranium
      let earFrac = 0;
      if (role === 'body' && spec.ears && pinnaLIdx >= 0 && pinnaRIdx >= 0 && wCranium > 0.2) {
        const e = spec.ears;
        if (e.mode === 'floppy') {
          earFrac =
            smoothstep01(e.minX, e.minX + 0.04, absX) *
            smoothstep01(e.minY, e.minY + 0.05, y) *
            smoothstep01(e.maxY + 0.02, e.maxY - 0.04, y);
        } else if (e.mode === 'upright') {
          earFrac =
            smoothstep01(e.minY, e.minY + 0.05, y) *
            smoothstep01(e.minX, e.minX + 0.035, absX);
        } else {
          earFrac =
            smoothstep01(e.minY, e.minY + 0.04, y) *
            smoothstep01(e.minX, e.minX + 0.035, absX);
        }
      }
      if (earFrac > 1e-4 && pinnaLIdx >= 0 && pinnaRIdx >= 0) {
        const bEar = x >= 0 ? pinnaLIdx : pinnaRIdx;
        accum[BONE_CRANIUM] += coreW * wCranium * (1 - earFrac);
        accum[bEar] += coreW * wCranium * earFrac;
      } else {
        accum[BONE_CRANIUM] += coreW * wCranium;
      }
    }

    writeTop4Weights(accum, boneCount, v, skinIndices, skinWeights);
  }

  geometry.setAttribute('skinIndex', new THREE.Uint8BufferAttribute(skinIndices, 4));
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
}

// =============================================================================
// SHARED PROCEDURAL MICRO-NORMAL MAPS & IN-MEMORY SPECIES COLOR GRADING
// =============================================================================
function createProceduralMicroNormalTexture(kind: 'plushFur' | 'reptileFelt'): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const size = 256;
  const heightField = new Float32Array(size * size);

  // Deterministic PRNG (Mulberry32) so normals are 100% consistent across runs
  let seed = kind === 'plushFur' ? 0x51a9c3d7 : 0x7b3e19a1;
  const rand = (): number => {
    seed = (seed + 0x6d2b79f5) >>> 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  if (kind === 'plushFur') {
    // Silky fine velvety wool microfiber matching Corgi's gentle normal relief
    for (let i = 0; i < heightField.length; i++) {
      heightField[i] = (rand() - 0.5) * 0.1;
    }
    const strandCount = 1600;
    for (let s = 0; s < strandCount; s++) {
      const cx = rand() * size;
      const cy = rand() * size;
      const len = 3 + rand() * 5;
      const rad = 0.9 + rand() * 0.9;
      const angle = Math.PI * 0.5 + (rand() - 0.5) * 0.65;
      const dx = Math.cos(angle);
      const dy = Math.sin(angle);
      const amp = 0.1 + rand() * 0.14;
      const steps = Math.ceil(len);
      for (let k = 0; k <= steps; k++) {
        const frac = k / steps;
        const taper = Math.sin(frac * Math.PI);
        const px = cx + dx * k;
        const py = cy + dy * k;
        const rCeil = Math.ceil(rad);
        for (let oy = -rCeil; oy <= rCeil; oy++) {
          for (let ox = -rCeil; ox <= rCeil; ox++) {
            const dist = Math.hypot(ox, oy);
            if (dist >= rad) continue;
            const w = (1 - dist / rad) * taper * amp;
            const ix = (((Math.round(px) + ox) % size) + size) % size;
            const iy = (((Math.round(py) + oy) % size) + size) % size;
            heightField[iy * size + ix] += w;
          }
        }
      }
    }
  } else {
    // Ultra-soft fine plush-reptile felt fabric (delicate plush nap, never bumpy/pebbly)
    for (let i = 0; i < heightField.length; i++) {
      heightField[i] = (rand() - 0.5) * 0.08;
    }
    const cellCount = 24;
    const ptsX = new Float32Array(cellCount * cellCount);
    const ptsY = new Float32Array(cellCount * cellCount);
    for (let gy = 0; gy < cellCount; gy++) {
      for (let gx = 0; gx < cellCount; gx++) {
        ptsX[gy * cellCount + gx] = gx + 0.2 + rand() * 0.6;
        ptsY[gy * cellCount + gx] = gy + 0.2 + rand() * 0.6;
      }
    }
    for (let y = 0; y < size; y++) {
      const fy = (y / size) * cellCount;
      const gy0 = Math.floor(fy);
      for (let x = 0; x < size; x++) {
        const fx = (x / size) * cellCount;
        const gx0 = Math.floor(fx);
        let d1 = 99;
        for (let oy = -1; oy <= 1; oy++) {
          for (let ox = -1; ox <= 1; ox++) {
            const cgx = ((gx0 + ox) % cellCount + cellCount) % cellCount;
            const cgy = ((gy0 + oy) % cellCount + cellCount) % cellCount;
            const px = gx0 + ox + (ptsX[cgy * cellCount + cgx] - cgx);
            const py = gy0 + oy + (ptsY[cgy * cellCount + cgx] - cgy);
            const d = Math.hypot(fx - px, fy - py);
            if (d < d1) d1 = d;
          }
        }
        const dome = Math.max(0, 1 - d1 * 1.4);
        heightField[y * size + x] += dome * dome * 0.26;
      }
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const imgData = ctx.createImageData(size, size);
  const d = imgData.data;
  const strength = kind === 'plushFur' ? 0.55 : 0.40;

  const sampleH = (x: number, y: number): number =>
    heightField[(((y % size) + size) % size) * size + (((x % size) + size) % size)];

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const tl = sampleH(x - 1, y - 1);
      const t = sampleH(x, y - 1);
      const tr = sampleH(x + 1, y - 1);
      const l = sampleH(x - 1, y);
      const r = sampleH(x + 1, y);
      const bl = sampleH(x - 1, y + 1);
      const b = sampleH(x, y + 1);
      const br = sampleH(x + 1, y + 1);

      const dX = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dY = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const invLen = 1 / Math.hypot(dX, dY, 1);
      const nx = -dX * invLen;
      const ny = -dY * invLen;
      const nz = invLen;

      const idx = (y * size + x) * 4;
      d[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      d[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      d[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(imgData, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.flipY = false;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  const rep = kind === 'plushFur' ? 14 : 11;
  tex.repeat.set(rep, rep);
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  tex.userData = { sharedCustomGlb: true, sharedProceduralNormal: true };
  return tex;
}

/**
 * In-memory load-time sRGB albedo color grading so all 5 non-Corgi species match Corgi's warm
 * mid-tone Pixar plush exposure & rich hue separation (without editing any binary .glb on disk).
 */
function gradeEmbeddedAlbedoTexture(
  animal: AnimalId,
  meshName: string,
  origTex: THREE.Texture | null | undefined
): THREE.Texture | null {
  if (!origTex || typeof document === 'undefined') return origTex ?? null;
  if (animal === 'corgi') return origTex;

  const isTarget =
    (animal === 'croc' && /^(Croc1|Croc4)$/i.test(meshName)) ||
    (animal === 'dino' && /^(Dino0|Dino1|Dino2)$/i.test(meshName)) ||
    (animal === 'otter' && /^Otter1$/i.test(meshName)) ||
    (animal === 'golden' && /^Golden1$/i.test(meshName)) ||
    (animal === 'husky' && /^Husky1$/i.test(meshName));
  if (!isTarget) return origTex;

  const img = origTex.image as { width?: number; height?: number } | null | undefined;
  const w = img?.width ?? 0;
  const h = img?.height ?? 0;
  if (!img || w <= 0 || h <= 0) return origTex;

  try {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return origTex;
    ctx.drawImage(img as CanvasImageSource, 0, 0, w, h);
    const imgData = ctx.getImageData(0, 0, w, h);
    const d = imgData.data;

    for (let i = 0; i < d.length; i += 4) {
      const a = d[i + 3];
      if (a === 0) continue;
      let r = d[i] / 255;
      let g = d[i + 1] / 255;
      let b = d[i + 2] / 255;
      if (r < 0.02 && g < 0.02 && b < 0.02) continue; // UV black padding

      const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;

      if (animal === 'croc') {
        if (/^Croc4$/i.test(meshName)) {
          // Deep rich forest-emerald dorsal scales contrasting against croc body
          r = r * 0.44;
          g = g * 0.62;
          b = b * 0.34;
        } else {
          // Pure (g - r) cleanly separates Croc green skin (g-r ~ 0.28) from pale cream-gold belly (g-r ~ 0.07)
          const greenness = smoothstep01(0.11, 0.22, g - r);
          const skinR = r * 0.46;
          const skinG = g * 0.65;
          const skinB = b * 0.40;
          const bellyR = Math.min(1, r * 0.96);
          const bellyG = g * 0.89;
          const bellyB = b * 0.64;
          r = bellyR + (skinR - bellyR) * greenness;
          g = bellyG + (skinG - bellyG) * greenness;
          b = bellyB + (skinB - bellyB) * greenness;
        }
      } else if (animal === 'dino') {
        if (/^Dino2$/i.test(meshName)) {
          // Warm popping amber-terracotta plush dino spikes
          r = Math.min(1, r * 0.98 + 0.04);
          g = g * 0.60;
          b = b * 0.30;
        } else if (/^Dino0$/i.test(meshName)) {
          // Match green eyelid pixels to Dino's teal-jade head; keep white sclera crisp & non-blooming
          const isGreenLid = smoothstep01(0.11, 0.22, g - r);
          const lidR = r * 0.34;
          const lidG = g * 0.66;
          const lidB = Math.min(1, b * 0.90 + 0.04);
          const scleraR = r * 0.93;
          const scleraG = g * 0.94;
          const scleraB = b * 0.92;
          r = scleraR + (lidR - scleraR) * isGreenLid;
          g = scleraG + (lidG - scleraG) * isGreenLid;
          b = scleraB + (lidB - scleraB) * isGreenLid;
        } else {
          // Vibrant plush teal-jade T-Rex with crisp warm butter-cream belly (g-r < 0.11)
          const greenness = smoothstep01(0.11, 0.22, g - r);
          const skinR = r * 0.34;
          const skinG = g * 0.66;
          const skinB = Math.min(1, b * 0.90 + 0.04);
          const bellyR = Math.min(1, r * 0.98);
          const bellyG = g * 0.90;
          const bellyB = b * 0.62;
          r = bellyR + (skinR - bellyR) * greenness;
          g = bellyG + (skinG - bellyG) * greenness;
          b = bellyB + (skinB - bellyB) * greenness;
        }
      } else if (animal === 'otter') {
        // Transform cold icy blue-white & muddy gray-taupe into warm chestnut-cocoa & creamy tan
        const lightness = smoothstep01(0.42, 0.78, lum);
        const darkR = Math.min(1, r * 1.54 + 0.05);
        const darkG = Math.min(1, g * 1.12 + 0.02);
        const darkB = b * 0.72;
        const creamR = Math.min(1, r * 1.02);
        const creamG = g * 0.89;
        const creamB = b * 0.69;
        r = darkR + (creamR - darkR) * lightness;
        g = darkG + (creamG - darkG) * lightness;
        b = darkB + (creamB - darkB) * lightness;
      } else if (animal === 'golden') {
        // Compress bleached butter highlights into warm Pixar honey-golden retriever plush
        r = Math.pow(r, 1.24) * 0.95;
        g = Math.pow(g, 1.38) * 0.85;
        b = Math.pow(b, 1.58) * 0.70;
      } else if (animal === 'husky') {
        // Crisp Arctic charcoal-slate back vs warm plush snow-white cheeks/belly; preserve pink accents
        const isPink = r > g * 1.06 && r > b * 1.06;
        if (!isPink) {
          const isWhite = smoothstep01(0.50, 0.74, lum);
          const darkR = r * 0.68;
          const darkG = g * 0.72;
          const darkB = b * 0.79;
          const snowR = r * 0.93;
          const snowG = g * 0.93;
          const snowB = b * 0.92;
          r = darkR + (snowR - darkR) * isWhite;
          g = darkG + (snowG - darkG) * isWhite;
          b = darkB + (snowB - darkB) * isWhite;
        }
      }

      d[i] = Math.min(255, Math.max(0, Math.round(r * 255)));
      d[i + 1] = Math.min(255, Math.max(0, Math.round(g * 255)));
      d[i + 2] = Math.min(255, Math.max(0, Math.round(b * 255)));
    }

    ctx.putImageData(imgData, 0, 0);
    const graded = new THREE.CanvasTexture(canvas);
    graded.flipY = origTex.flipY;
    graded.wrapS = origTex.wrapS;
    graded.wrapT = origTex.wrapT;
    graded.colorSpace = THREE.SRGBColorSpace;
    graded.anisotropy = 4;
    graded.needsUpdate = true;
    graded.userData = { sharedCustomGlb: true };
    origTex.dispose();
    return graded;
  } catch {
    return origTex;
  }
}

/**
 * Draws a crisp golden paw-print emblem centered on Corgi's chest brass medallion UV oval
 * (`u ≈ 0.675, v ≈ 0.095`, 1.92:1 UV aspect, rotated +90° so toes point world +Y),
 * cleanly replacing the legacy engraved commercial mark on both albedo and normal maps.
 */
function drawCollarMedallionPawPath(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  drawShape: (fillStyle: string, offsetX: number, offsetY: number) => void,
  styles: Array<{ color: string; dx: number; dy: number }>
): void {
  const cx = w * 0.675;
  const cy = h * 0.095;
  const unit = h * 0.056;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(1.92, 1.0);
  ctx.rotate(Math.PI * 0.5);

  const renderPaw = (dx: number, dy: number): void => {
    // Central palm bean pad
    ctx.beginPath();
    ctx.ellipse(dx, dy + unit * 0.28, unit * 0.36, unit * 0.28, 0, 0, Math.PI * 2);
    ctx.fill();
    // Four symmetrical upper toe beans
    const toes: ReadonlyArray<readonly [number, number, number, number, number]> = [
      [-0.44, -0.1, 0.15, 0.21, -0.32],
      [-0.16, -0.34, 0.16, 0.22, -0.1],
      [0.16, -0.34, 0.16, 0.22, 0.1],
      [0.44, -0.1, 0.15, 0.21, 0.32],
    ];
    for (const [tx, ty, rx, ry, rot] of toes) {
      ctx.beginPath();
      ctx.ellipse(dx + tx * unit, dy + ty * unit, rx * unit, ry * unit, rot, 0, Math.PI * 2);
      ctx.fill();
    }
  };

  for (const st of styles) {
    drawShape(st.color, st.dx, st.dy);
    renderPaw(st.dx, st.dy);
  }
  ctx.restore();
}

function rebrandCorgiCollarAlbedo(origTex: THREE.Texture): THREE.Texture {
  if (typeof document === 'undefined') return origTex;
  const img = origTex.image as HTMLImageElement | HTMLCanvasElement | ImageBitmap | undefined;
  if (!img) return origTex;
  const w = (img as { width?: number }).width ?? 0;
  const h = (img as { height?: number }).height ?? 0;
  if (w < 32 || h < 32) return origTex;

  try {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return origTex;
    ctx.drawImage(img as CanvasImageSource, 0, 0, w, h);

    // Sample clean brass surface color inside the medallion face (outside the legacy mark)
    const sample = ctx.getImageData(Math.round(w * 0.51), Math.round(h * 0.08), 1, 1).data;
    const br = sample[0] || 189;
    const bg = sample[1] || 136;
    const bb = sample[2] || 76;

    // Smoothly paint over the legacy mark on the medallion face while keeping the outer collar intact
    const cx = w * 0.675;
    const cy = h * 0.095;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1.92, 1.0);
    const faceGrad = ctx.createRadialGradient(-h * 0.012, -h * 0.01, h * 0.006, 0, 0, h * 0.072);
    faceGrad.addColorStop(0, `rgb(${Math.min(255, br + 16)},${Math.min(255, bg + 14)},${Math.min(255, bb + 10)})`);
    faceGrad.addColorStop(0.85, `rgb(${br},${bg},${bb})`);
    faceGrad.addColorStop(1, `rgb(${Math.max(0, br - 12)},${Math.max(0, bg - 10)},${Math.max(0, bb - 8)})`);
    ctx.fillStyle = faceGrad;
    ctx.beginPath();
    ctx.arc(0, 0, h * 0.072, 0, Math.PI * 2);
    ctx.fill();
    // Subtle inner engraved gold ring accent
    ctx.strokeStyle = `rgba(${Math.min(255, br + 44)},${Math.min(255, bg + 38)},${Math.min(255, bb + 18)},0.65)`;
    ctx.lineWidth = Math.max(1, h * 0.006);
    ctx.beginPath();
    ctx.arc(0, 0, h * 0.062, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Embossed shadow + bright brushed-gold paw-print relief
    drawCollarMedallionPawPath(
      ctx,
      w,
      h,
      (color) => {
        ctx.fillStyle = color;
      },
      [
        { color: `rgba(${Math.max(0, br - 54)},${Math.max(0, bg - 44)},${Math.max(0, bb - 28)},0.85)`, dx: 0.7, dy: 0.9 },
        { color: `rgb(${Math.min(255, br + 56)},${Math.min(255, bg + 52)},${Math.min(255, bb + 26)})`, dx: 0, dy: 0 },
      ]
    );

    const tex = new THREE.CanvasTexture(canvas);
    tex.flipY = origTex.flipY;
    tex.wrapS = origTex.wrapS;
    tex.wrapT = origTex.wrapT;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    tex.userData = { sharedCustomGlb: true };
    origTex.dispose();
    return tex;
  } catch {
    return origTex;
  }
}

function rebrandCorgiCollarNormal(origTex: THREE.Texture): THREE.Texture {
  if (typeof document === 'undefined') return origTex;
  const img = origTex.image as HTMLImageElement | HTMLCanvasElement | ImageBitmap | undefined;
  if (!img) return origTex;
  const w = (img as { width?: number }).width ?? 0;
  const h = (img as { height?: number }).height ?? 0;
  if (w < 32 || h < 32) return origTex;

  try {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return origTex;
    ctx.drawImage(img as CanvasImageSource, 0, 0, w, h);

    // Flatten inner medallion face to neutral tangent normal (128,128,255), preserving outer gold rim bevel
    const cx = w * 0.675;
    const cy = h * 0.095;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1.92, 1.0);
    ctx.fillStyle = 'rgb(128,128,255)';
    ctx.beginPath();
    ctx.arc(0, 0, h * 0.068, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Subtle embossed paw-print bevel normals
    drawCollarMedallionPawPath(
      ctx,
      w,
      h,
      (color) => {
        ctx.fillStyle = color;
      },
      [
        { color: 'rgb(166,162,248)', dx: -0.6, dy: -0.6 },
        { color: 'rgb(92,96,248)', dx: 0.6, dy: 0.6 },
        { color: 'rgb(128,128,255)', dx: 0, dy: 0 },
      ]
    );

    const tex = new THREE.CanvasTexture(canvas);
    tex.flipY = origTex.flipY;
    tex.wrapS = origTex.wrapS;
    tex.wrapT = origTex.wrapT;
    tex.colorSpace = THREE.NoColorSpace;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    tex.userData = { sharedCustomGlb: true };
    origTex.dispose();
    return tex;
  } catch {
    return origTex;
  }
}

/**
 * Generates per-vertex `aFurMask` (`vec2`: x=presence 0..1, y=length 0..1) on auto-rigged furry
 * species (`golden`, `husky`, `otter`) so Fur Shells stay crisp around eyes/nose/soles and lush
 * everywhere else.
 */
function buildProceduralFurMaskAttribute(
  geometry: THREE.BufferGeometry,
  normScale: number,
  normOffset: THREE.Vector3,
  eyeBox: THREE.Box3 | null,
  noseBox: THREE.Box3 | null
): void {
  const posAttr = geometry.attributes.position;
  if (!posAttr) return;
  const count = posAttr.count;
  const mask = new Float32Array(count * 2);

  const eyePad = eyeBox && !eyeBox.isEmpty() ? eyeBox.clone().expandByScalar(0.028) : null;
  const eyeOuter = eyeBox && !eyeBox.isEmpty() ? eyeBox.clone().expandByScalar(0.065) : null;
  const nosePad = noseBox && !noseBox.isEmpty() ? noseBox.clone().expandByScalar(0.022) : null;
  const pt = new THREE.Vector3();

  for (let v = 0; v < count; v++) {
    const nx = posAttr.getX(v) * normScale + normOffset.x;
    const ny = posAttr.getY(v) * normScale + normOffset.y;
    const nz = posAttr.getZ(v) * normScale + normOffset.z;
    pt.set(nx, ny, nz);

    // Keep soles clean against floor
    let presence = smoothstep01(-0.505, -0.465, ny);
    // Slightly shorter plush nap on front snout/face for clean expression readability
    let length = 0.94 - smoothstep01(0.22, 0.36, nz) * smoothstep01(0.24, 0.42, ny) * 0.38;

    if (eyePad && eyePad.containsPoint(pt)) {
      presence = 0;
      length = 0.1;
    } else if (eyeOuter && eyeOuter.containsPoint(pt)) {
      presence *= 0.35;
      length = Math.min(length, 0.25);
    }

    if (nosePad && nosePad.containsPoint(pt)) {
      presence = 0;
      length = 0.1;
    }

    mask[v * 2] = presence;
    mask[v * 2 + 1] = length;
  }

  geometry.setAttribute('aFurMask', new THREE.Float32BufferAttribute(mask, 2));
}

function tagSharedGlbTexture(
  tex: THREE.Texture | null | undefined,
  isSrgb: boolean,
  anisotropy = 1
): void {
  if (!tex) return;
  if (isSrgb) {
    tex.colorSpace = THREE.SRGBColorSpace;
  } else {
    tex.colorSpace = THREE.NoColorSpace;
  }
  if (anisotropy > 1 && (tex.anisotropy ?? 1) < anisotropy) {
    tex.anisotropy = anisotropy;
  }
  tex.userData = { ...(tex.userData ?? {}), sharedCustomGlb: true };
}

/**
 * Strips zero-area degenerate triangles from an indexed BufferGeometry once at template load
 * (e.g. collapsed seam slivers on collar tags / eyeballs) while keeping valid vertices & UVs 100% intact.
 */
function sanitizeGlbGeometry(geometry: THREE.BufferGeometry): void {
  const pos = geometry.attributes.position;
  const index = geometry.index;
  if (!pos || !index) return;

  const triCount = Math.floor(index.count / 3);
  if (triCount <= 0) return;

  const vA = new THREE.Vector3();
  const vB = new THREE.Vector3();
  const vC = new THREE.Vector3();
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();
  const cross = new THREE.Vector3();

  let degenCount = 0;
  for (let t = 0; t < triCount; t++) {
    const i0 = index.getX(t * 3);
    const i1 = index.getX(t * 3 + 1);
    const i2 = index.getX(t * 3 + 2);
    if (i0 === i1 || i1 === i2 || i2 === i0) {
      degenCount++;
      continue;
    }
    vA.fromBufferAttribute(pos, i0);
    vB.fromBufferAttribute(pos, i1);
    vC.fromBufferAttribute(pos, i2);
    e1.subVectors(vB, vA);
    e2.subVectors(vC, vA);
    cross.crossVectors(e1, e2);
    if (cross.lengthSq() < 1e-14) {
      degenCount++;
    }
  }

  if (degenCount === 0 || degenCount >= triCount) return;

  const validTris = triCount - degenCount;
  const outIndices =
    pos.count > 65535 ? new Uint32Array(validTris * 3) : new Uint16Array(validTris * 3);
  let write = 0;
  for (let t = 0; t < triCount; t++) {
    const i0 = index.getX(t * 3);
    const i1 = index.getX(t * 3 + 1);
    const i2 = index.getX(t * 3 + 2);
    if (i0 === i1 || i1 === i2 || i2 === i0) continue;
    vA.fromBufferAttribute(pos, i0);
    vB.fromBufferAttribute(pos, i1);
    vC.fromBufferAttribute(pos, i2);
    e1.subVectors(vB, vA);
    e2.subVectors(vC, vA);
    cross.crossVectors(e1, e2);
    if (cross.lengthSq() < 1e-14) continue;
    outIndices[write++] = i0;
    outIndices[write++] = i1;
    outIndices[write++] = i2;
  }
  geometry.setIndex(new THREE.BufferAttribute(outIndices, 1));
}

/**
 * Loads native .glb animal models from /models/manifest.json and optional user .glb overrides,
 * auto-rigs static species into Corgi's canonical articulated skeleton with plush PBR & Fur Shells,
 * tags shared template geometries & textures with `sharedCustomGlb = true`, and clones materials
 * per instance so fighter skins never leak.
 */
export class CustomModelLoader {
  private readonly loader = new GLTFLoader();
  private readonly textureLoader = new THREE.TextureLoader();
  private readonly nativeCache = new Map<AnimalId, CachedCustomModel>();
  private readonly overrideCache = new Map<AnimalId, CachedCustomModel>();
  private readonly sharedExtraTextures = new Map<string, THREE.Texture>();
  private readonly liveInstances = new Set<WeakRef<THREE.Object3D>>();
  private sharedPlushNormalTex: THREE.CanvasTexture | null = null;
  private sharedReptileNormalTex: THREE.CanvasTexture | null = null;
  private qualityTier: GraphicsQuality = 'high';
  private activeFighterCount = 4;
  private isMenuProfile = true;

  /**
   * Scales Fur Shell layer count and physical sheen/clearcoat shader passes across quality presets
   * and match roster density (applied live to all active instances and all subsequent instantiations).
   */
  public setQualityProfile(
    quality: GraphicsQuality,
    fighterCount: number,
    isMenu: boolean
  ): void {
    const normalizedCount = Math.max(1, Math.round(Number.isFinite(fighterCount) ? fighterCount : 1));
    if (
      this.qualityTier === quality &&
      this.activeFighterCount === normalizedCount &&
      this.isMenuProfile === isMenu
    ) {
      return;
    }
    this.qualityTier = quality;
    this.activeFighterCount = normalizedCount;
    this.isMenuProfile = isMenu;

    for (const ref of this.liveInstances) {
      const group = ref.deref();
      if (!group) {
        this.liveInstances.delete(ref);
        continue;
      }
      this.applyQualityProfileToGroup(group);
    }
  }

  private resolveFurShellConfig(): { mask: readonly [boolean, boolean, boolean]; opacityMul: number } {
    if (this.qualityTier === 'smooth') {
      return { mask: [false, false, false], opacityMul: 1.0 };
    }
    if (this.qualityTier === 'high') {
      return this.isMenuProfile
        ? { mask: [true, false, true], opacityMul: 1.1 }
        : { mask: [false, true, false], opacityMul: 1.24 };
    }
    // 'ultra' (🔥 Siêu Nét): full 3 shells in Menu & <=6P; crisp 2-shell inner+outer in 7–10P brawls
    return this.isMenuProfile || this.activeFighterCount <= 6
      ? { mask: [true, true, true], opacityMul: 1.0 }
      : { mask: [true, false, true], opacityMul: 1.12 };
  }

  private applyQualityProfileToGroup(group: THREE.Object3D): void {
    const { mask, opacityMul } = this.resolveFurShellConfig();
    const quality = this.qualityTier;

    group.traverse((obj) => {
      if (obj.userData?.isCustomFurShellGate) {
        const idx = typeof obj.userData.furShellIndex === 'number' ? obj.userData.furShellIndex : 0;
        obj.visible = idx >= 0 && idx < mask.length ? mask[idx] : false;
        return;
      }
      if (!(obj instanceof THREE.Mesh)) return;

      const isFurShell = Boolean(obj.userData?.isCustomFurShell);
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];

      if (isFurShell) {
        // Fallback if a legacy shell sits outside a gate group
        if (!obj.parent?.userData?.isCustomFurShellGate) {
          const idx = typeof obj.userData?.furShellIndex === 'number' ? obj.userData.furShellIndex : 0;
          obj.visible = idx >= 0 && idx < mask.length ? mask[idx] : false;
        }
        const baseOpacity =
          typeof obj.userData?.baseFurOpacity === 'number' ? obj.userData.baseFurOpacity : null;
        if (baseOpacity !== null) {
          const targetOpacity = Math.min(0.88, baseOpacity * opacityMul);
          for (const m of mats) {
            if (m && 'opacity' in m) {
              (m as THREE.Material).opacity = targetOpacity;
            }
          }
        }
        return;
      }

      for (const m of mats) {
        if (!(m instanceof THREE.MeshPhysicalMaterial)) continue;
        const origSheen =
          typeof m.userData?.origSheen === 'number' ? m.userData.origSheen : m.sheen;
        const origClearcoat =
          typeof m.userData?.origClearcoat === 'number' ? m.userData.origClearcoat : m.clearcoat;
        const isHeroGloss = Boolean(m.userData?.isHeroGloss);

        let nextSheen = origSheen;
        let nextClearcoat = origClearcoat;
        if (quality === 'smooth') {
          nextSheen = 0;
          nextClearcoat = 0;
        } else if (quality === 'high') {
          nextSheen = origSheen >= 0.5 ? origSheen : 0;
          nextClearcoat = isHeroGloss || origClearcoat >= 0.45 ? origClearcoat : 0;
        }

        const shaderChanged =
          (m.sheen > 0) !== (nextSheen > 0) || (m.clearcoat > 0) !== (nextClearcoat > 0);
        m.sheen = nextSheen;
        m.clearcoat = nextClearcoat;
        if (shaderChanged) {
          m.needsUpdate = true;
        }
      }
    });
  }

  private getSharedNormalTexture(kind: 'plushFur' | 'reptileFelt'): THREE.CanvasTexture | null {
    if (kind === 'plushFur') {
      if (!this.sharedPlushNormalTex) {
        this.sharedPlushNormalTex = createProceduralMicroNormalTexture('plushFur');
      }
      return this.sharedPlushNormalTex;
    }
    if (!this.sharedReptileNormalTex) {
      this.sharedReptileNormalTex = createProceduralMicroNormalTexture('reptileFelt');
    }
    return this.sharedReptileNormalTex;
  }

  public async initFromManifest(
    onAnimalLoaded?: (animal: AnimalId) => void,
    priorityAnimal?: AnimalId
  ): Promise<AnimalId[]> {
    if (typeof fetch === 'undefined') return [];
    const loaded: AnimalId[] = [];
    try {
      const res = await fetch('/models/manifest.json', { cache: 'no-cache' });
      if (!res.ok) return loaded;
      const data = (await res.json()) as {
        models?: Partial<Record<AnimalId, string>>;
        extras?: Partial<Record<AnimalId, CustomModelExtrasConfig>>;
      };
      if (!data || typeof data.models !== 'object' || !data.models) return loaded;

      // Warm shared fur strands texture so furry auto-rigged species (golden/husky/otter)
      // get Corgi-grade Fur Shells regardless of load order.
      const strandsUrl = data.extras?.corgi?.furStrands ?? SHARED_FUR_STRANDS_URL;
      const strandsPromise = this.loadSharedExtraTexture(strandsUrl, true);

      const orderedAnimals: AnimalId[] = [];
      if (priorityAnimal && ANIMAL_IDS.includes(priorityAnimal)) {
        orderedAnimals.push(priorityAnimal);
      }
      for (const animal of ANIMAL_IDS) {
        if (!orderedAnimals.includes(animal)) orderedAnimals.push(animal);
      }

      const loadOne = async (animal: AnimalId): Promise<void> => {
        const url = data.models?.[animal];
        if (typeof url !== 'string' || url.trim().length === 0) return;
        const ok = await this.loadFromUrl(animal, url.trim(), data.extras?.[animal], 'native', strandsPromise);
        if (ok) {
          loaded.push(animal);
          try {
            onAnimalLoaded?.(animal);
          } catch {
            // ignore listener failure
          }
        }
      };

      // Prioritize hero animal first so it reveals on turntable immediately without waiting for all 6
      if (orderedAnimals.length > 0 && priorityAnimal && orderedAnimals[0] === priorityAnimal) {
        await loadOne(orderedAnimals[0]);
        await Promise.all(orderedAnimals.slice(1).map((a) => loadOne(a)));
      } else {
        await Promise.all(orderedAnimals.map((a) => loadOne(a)));
      }
    } catch {
      // Manifest absent or invalid
    }
    return loaded;
  }

  private async loadExtraGlbScene(url?: string): Promise<THREE.Object3D | null> {
    if (!url || typeof fetch === 'undefined') return null;
    try {
      const res = await fetch(url);
      if (!res.ok) return null;
      const buffer = await res.arrayBuffer();
      const gltf = await this.loader.parseAsync(buffer, this.baseDir(url));
      return gltf.scene;
    } catch {
      return null;
    }
  }

  private loadSharedExtraTexture(url?: string, repeat = true): Promise<THREE.Texture | null> {
    if (!url || typeof document === 'undefined') return Promise.resolve(null);
    const existing = this.sharedExtraTextures.get(url);
    if (existing) return Promise.resolve(existing);
    return new Promise((resolve) => {
      this.textureLoader.load(
        url,
        (tex) => {
          tex.flipY = false;
          const wrap = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
          tex.wrapS = wrap;
          tex.wrapT = wrap;
          tagSharedGlbTexture(tex, false, 2);
          this.sharedExtraTextures.set(url, tex);
          resolve(tex);
        },
        undefined,
        () => resolve(null)
      );
    });
  }

  public async loadFromUrl(
    animal: AnimalId,
    url: string,
    extrasCfg?: CustomModelExtrasConfig,
    target: 'native' | 'override' = 'native',
    sharedStrandsPromise?: Promise<THREE.Texture | null>
  ): Promise<boolean> {
    try {
      const res = await fetch(url);
      if (!res.ok) return false;
      const buffer = await res.arrayBuffer();
      const gltf = await this.loader.parseAsync(buffer, this.baseDir(url));

      let extraScenes:
        | {
            eyesDazed?: THREE.Object3D | null;
            eyesSquint?: THREE.Object3D | null;
            xrayFrame?: THREE.Object3D | null;
            furMaskTex?: THREE.Texture | null;
            furStrandsTex?: THREE.Texture | null;
          }
        | undefined;

      if (extrasCfg) {
        const [eyesDazed, eyesSquint, xrayFrame, furMaskTex, furStrandsTex] = await Promise.all([
          this.loadExtraGlbScene(extrasCfg.eyesDazed),
          this.loadExtraGlbScene(extrasCfg.eyesSquint),
          this.loadExtraGlbScene(extrasCfg.xrayFrame),
          this.loadSharedExtraTexture(extrasCfg.furLayerMask, false),
          this.loadSharedExtraTexture(extrasCfg.furStrands, true),
        ]);
        extraScenes = { eyesDazed, eyesSquint, xrayFrame, furMaskTex, furStrandsTex };
      } else if (animal === 'golden' || animal === 'husky' || animal === 'otter') {
        const furStrandsTex = sharedStrandsPromise
          ? await sharedStrandsPromise
          : await this.loadSharedExtraTexture(SHARED_FUR_STRANDS_URL, true);
        if (furStrandsTex) {
          extraScenes = { furStrandsTex };
        }
      }

      this.registerParsedGltf(animal, gltf.scene, gltf.animations ?? [], extraScenes, target);
      return true;
    } catch {
      return false;
    }
  }

  public async loadFromFile(animal: AnimalId, file: File): Promise<boolean> {
    try {
      const buffer = await file.arrayBuffer();
      const gltf = await this.loader.parseAsync(buffer, '');
      this.registerParsedGltf(animal, gltf.scene, gltf.animations ?? [], undefined, 'override');
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Removes ONLY the user-uploaded override for `animal`, preserving the built-in native `.glb`.
   */
  public clearCustomModel(animal: AnimalId): void {
    const existing = this.overrideCache.get(animal);
    if (!existing) return;
    this.disposeTemplate(existing.template);
    this.overrideCache.delete(animal);
  }

  public hasModel(animal: AnimalId): boolean {
    return this.overrideCache.has(animal) || this.nativeCache.has(animal);
  }

  public hasCustomModel(animal: AnimalId): boolean {
    return this.hasModel(animal);
  }

  public hasUserOverride(animal: AnimalId): boolean {
    return this.overrideCache.has(animal);
  }

  public instantiate(animal: AnimalId): CustomModelInstance | null {
    const cached = this.overrideCache.get(animal) ?? this.nativeCache.get(animal);
    if (!cached) return null;

    const group = SkeletonUtils.clone(cached.template);
    group.userData = { ...(group.userData ?? {}), glbFit: { ...cached.fit } };

    const eyesNeutral: THREE.Object3D[] = [];
    const eyesDazed: THREE.Object3D[] = [];
    const eyesSquint: THREE.Object3D[] = [];
    const xrayMeshes: THREE.Mesh[] = [];
    const furShellMeshes: THREE.Mesh[] = [];
    const coatMeshes: THREE.Mesh[] = [];
    const builtInEyewearMeshes: THREE.Object3D[] = [];
    const builtInCollarMeshes: THREE.Object3D[] = [];
    const eyeMeshes: THREE.Object3D[] = [];
    let primarySkeleton: THREE.Skeleton | null = null;

    // Clone materials per fighter instance so Skins & chillProgress frost tints never cross-contaminate,
    // while preserving shared geometry & embedded texture references (`userData.sharedCustomGlb = true`).
    // Also share a single cloned Skeleton across SkinnedMeshes with identical bone arrays.
    group.traverse((obj) => {
      if (obj instanceof THREE.SkinnedMesh && obj.skeleton) {
        if (!primarySkeleton) {
          primarySkeleton = obj.skeleton;
        } else if (
          obj.skeleton !== primarySkeleton &&
          obj.skeleton.bones.length === primarySkeleton.bones.length &&
          obj.skeleton.bones.every((b, idx) => b === primarySkeleton!.bones[idx])
        ) {
          const redundantSkeleton = obj.skeleton;
          obj.bind(primarySkeleton, obj.bindMatrix.clone());
          redundantSkeleton.dispose();
        }
      }
      if (obj.userData?.isCustomFurShellGate) {
        obj.matrixAutoUpdate = false;
        obj.updateMatrix();
      }
      if (obj instanceof THREE.Mesh) {
        const isFurShell = Boolean(obj.userData?.isCustomFurShell);
        const isXray = Boolean(obj.userData?.isCustomXrayFrame);
        const castsAnimalShadow = obj.userData?.castsAnimalShadow;
        obj.castShadow =
          typeof castsAnimalShadow === 'boolean'
            ? castsAnimalShadow
            : !isFurShell && !isXray;
        obj.receiveShadow = !isFurShell && !isXray;

        if (obj.userData?.isCustomEyeNeutral) eyesNeutral.push(obj);
        if (obj.userData?.isCustomEyeDazed) {
          obj.visible = false;
          eyesDazed.push(obj);
        }
        if (obj.userData?.isCustomEyeSquint) {
          obj.visible = false;
          eyesSquint.push(obj);
        }
        if (obj.userData?.isCustomEyeMesh) {
          eyeMeshes.push(obj);
        }
        if (obj.userData?.isBuiltInGlbEyewear) {
          builtInEyewearMeshes.push(obj);
        }
        if (obj.userData?.isBuiltInGlbCollar) {
          builtInCollarMeshes.push(obj);
        }
        if (isXray) {
          obj.visible = false;
          xrayMeshes.push(obj);
        }
        if (isFurShell) {
          furShellMeshes.push(obj);
        }
        if (obj.userData?.isCustomCoatMesh) {
          coatMeshes.push(obj);
        }

        const cloneMat = (mat: THREE.Material): THREE.Material => {
          const cloned = mat.clone();
          cloned.userData = { ...(mat.userData ?? {}) };
          if (
            cloned instanceof THREE.MeshStandardMaterial &&
            cloned.userData.furShellSpec
          ) {
            attachFurShellShader(cloned, cloned.userData.furShellSpec as FurShellMaterialSpec);
          }
          return cloned;
        };

        if (Array.isArray(obj.material)) {
          obj.material = obj.material.map(cloneMat);
        } else if (obj.material) {
          obj.material = cloneMat(obj.material);
        }
      }
    });

    const eyeLocalBounds = cached.eyeLocalBounds
      ? {
          center: cached.eyeLocalBounds.center.clone(),
          width: cached.eyeLocalBounds.width,
          height: cached.eyeLocalBounds.height,
          frontZ: cached.eyeLocalBounds.frontZ,
        }
      : undefined;

    const flatBones = new Map<string, THREE.Bone>();
    const boneRestQuats = new Map<string, THREE.Quaternion>();
    const boneRestPositions = new Map<string, THREE.Vector3>();
    let extras: CustomRigExtras | null = null;

    if (cached.hasSkeleton && primarySkeleton) {
      group.updateMatrixWorld(true);
      const bones = new Map<string, CustomBoneBinding>();
      const skel: THREE.Skeleton = primarySkeleton;
      for (const bone of skel.bones) {
        if (!bone?.name) continue;
        const restWorldQuat = new THREE.Quaternion();
        bone.getWorldQuaternion(restWorldQuat);
        const restLocalQuat = bone.quaternion.clone();
        const restPos = bone.position.clone();
        bones.set(bone.name, {
          bone,
          restLocalQuat,
          restWorldQuat,
          restPos,
        });
        flatBones.set(bone.name, bone);
        boneRestQuats.set(bone.name, restLocalQuat.clone());
        boneRestPositions.set(bone.name, restPos.clone());
      }
      extras = {
        bones,
        eyesNeutral,
        eyesDazed,
        eyesSquint,
        xrayMeshes,
        furShellMeshes,
        coatMeshes,
        hasSkeleton: true,
        isAutoRigged: cached.isAutoRigged,
        builtInEyewearMeshes,
        builtInCollarMeshes,
        eyeMeshes,
        eyeLocalBounds,
      };
    }

    let mixer: THREE.AnimationMixer | null = null;
    if (cached.animations.length > 0) {
      mixer = new THREE.AnimationMixer(group);
      const preferred =
        cached.animations.find((clip) => /idle|stand|breath/i.test(clip.name)) ??
        cached.animations[0];
      if (preferred) {
        mixer.clipAction(preferred).play();
      }
    }

    // Apply active quality profile (shell layer count & physical sheen/clearcoat tier)
    // and track via WeakRef so runtime quality/roster switches update live fighters cleanly.
    this.applyQualityProfileToGroup(group);
    if (typeof WeakRef !== 'undefined') {
      this.liveInstances.add(new WeakRef(group));
    }

    return {
      group,
      mixer,
      fit: { ...cached.fit },
      extras,
      bones: flatBones,
      boneRestQuats,
      boneRestPositions,
      isAutoRigged: cached.isAutoRigged,
      builtInEyewearMeshes,
      builtInCollarMeshes,
      eyeMeshes,
      eyeLocalBounds,
    };
  }

  public dispose(): void {
    this.liveInstances.clear();
    for (const cached of this.nativeCache.values()) {
      this.disposeTemplate(cached.template);
    }
    this.nativeCache.clear();
    for (const cached of this.overrideCache.values()) {
      this.disposeTemplate(cached.template);
    }
    this.overrideCache.clear();
    for (const tex of this.sharedExtraTextures.values()) {
      tex.dispose();
    }
    this.sharedExtraTextures.clear();
    if (this.sharedPlushNormalTex) {
      this.sharedPlushNormalTex.dispose();
      this.sharedPlushNormalTex = null;
    }
    if (this.sharedReptileNormalTex) {
      this.sharedReptileNormalTex.dispose();
      this.sharedReptileNormalTex = null;
    }
  }

  public registerParsedGltf(
    animal: AnimalId,
    rawScene: THREE.Object3D,
    animations: THREE.AnimationClip[] = [],
    extraScenes?: {
      eyesDazed?: THREE.Object3D | null;
      eyesSquint?: THREE.Object3D | null;
      xrayFrame?: THREE.Object3D | null;
      furMaskTex?: THREE.Texture | null;
      furStrandsTex?: THREE.Texture | null;
    },
    target: 'native' | 'override' = 'native'
  ): void {
    const targetMap = target === 'override' ? this.overrideCache : this.nativeCache;
    const prev = targetMap.get(animal);
    if (prev) {
      this.disposeTemplate(prev.template);
      targetMap.delete(animal);
    }

    // Measure raw bounds up front so both normalization and procedural auto-rigging share exact metrics
    rawScene.updateMatrixWorld(true);
    const initialRawBox = new THREE.Box3().setFromObject(rawScene);
    const initialRawSize = initialRawBox.getSize(new THREE.Vector3());
    let normScale = 1;
    if (initialRawSize.y > 0.001) {
      normScale = 1.18 / initialRawSize.y;
      const maxHorizontal = Math.max(initialRawSize.x, initialRawSize.z);
      if (maxHorizontal * normScale > 1.85) {
        normScale = 1.85 / maxHorizontal;
      }
    }
    const scaledMin = initialRawBox.min.clone().multiplyScalar(normScale);
    const scaledMax = initialRawBox.max.clone().multiplyScalar(normScale);
    const scaledCenter = scaledMin.clone().add(scaledMax).multiplyScalar(0.5);
    const normOffset = new THREE.Vector3(-scaledCenter.x, -scaledMin.y - 0.52, -scaledCenter.z);

    // Detect pre-existing skeleton (e.g. corgi.glb's 62-bone rig)
    const namedNodes = new Map<string, THREE.Object3D>();
    let primarySkinned: THREE.SkinnedMesh | null = null;
    let rigRoot: THREE.Object3D | null = null;
    rawScene.traverse((obj) => {
      if (obj.name) namedNodes.set(obj.name, obj);
      if (obj.name === 'rig_root') rigRoot = obj;
      if (obj instanceof THREE.SkinnedMesh && !primarySkinned && obj.skeleton) {
        primarySkinned = obj;
      }
    });

    let primarySkeleton: THREE.Skeleton | null = primarySkinned
      ? (primarySkinned as THREE.SkinnedMesh).skeleton
      : null;
    let hasSkeleton = Boolean(primarySkeleton && primarySkeleton.bones.length > 0);
    let isAutoRigged = false;

    if (hasSkeleton) {
      // Clean FK reparenting for skinned rigs whose forearm/tibia/thorax sit as siblings
      for (const [parentName, childName] of RIG_FK_REPARENTS) {
        const p = namedNodes.get(parentName);
        const c = namedNodes.get(childName);
        if (p && c && c.parent !== p) {
          p.attach(c);
        }
      }
      rawScene.updateMatrixWorld(true);
    } else if (AUTO_RIG_SPECS[animal]) {
      // Smooth anatomical procedural auto-rigging for the 5 static native .glb models
      const spec = AUTO_RIG_SPECS[animal]!;
      const built = buildProceduralSkeletonInRawSpace(spec, normScale, normOffset);

      const staticMeshes: THREE.Mesh[] = [];
      rawScene.traverse((obj) => {
        if (obj instanceof THREE.Mesh && !(obj instanceof THREE.SkinnedMesh) && obj.geometry) {
          staticMeshes.push(obj);
        }
      });

      const invRawSceneWorld = rawScene.matrixWorld.clone().invert();
      const bakedMeshes: THREE.SkinnedMesh[] = [];

      for (const mesh of staticMeshes) {
        const clonedGeo = mesh.geometry.clone();
        const meshToRaw = invRawSceneWorld.clone().multiply(mesh.matrixWorld);
        // Bake any node transform directly into rawScene local space so all SkinnedMeshes sit cleanly at identity under rig_root
        let isIdentity = true;
        for (let k = 0; k < 16; k++) {
          const expected = k % 5 === 0 ? 1 : 0;
          if (Math.abs(meshToRaw.elements[k] - expected) > 1e-5) {
            isIdentity = false;
            break;
          }
        }
        if (!isIdentity) {
          clonedGeo.applyMatrix4(meshToRaw);
        }

        const origMat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
        const role = classifyAutoRigSubmeshRole(animal, mesh.name ?? '', origMat?.name ?? '');
        computeAnatomicalSkinAttributes(
          clonedGeo,
          role,
          spec,
          built.boneIndexByName,
          built.skeleton.bones.length,
          normScale,
          normOffset
        );

        const skinned = new THREE.SkinnedMesh(clonedGeo, mesh.material);
        skinned.name = mesh.name;
        skinned.userData = { ...(mesh.userData ?? {}), autoRigRole: role };
        skinned.frustumCulled = false;
        built.rigRoot.add(skinned);
        skinned.bind(built.skeleton, new THREE.Matrix4());
        bakedMeshes.push(skinned);

        if (mesh.geometry.userData?.sharedCustomGlb !== true) {
          mesh.geometry.dispose();
        }
      }

      if (bakedMeshes.length > 0) {
        rawScene.clear();
        rawScene.add(built.rigRoot);
        rawScene.updateMatrixWorld(true);
        rigRoot = built.rigRoot;
        primarySkinned = bakedMeshes[0];
        primarySkeleton = built.skeleton;
        hasSkeleton = true;
        isAutoRigged = true;
      } else {
        built.skeleton.dispose();
      }
    }

    // Rebind optional modular rigged parts (dazed eyes, squint eyes, X-ray endoskeleton) onto primarySkeleton
    if (primarySkeleton && extraScenes) {
      const attachTarget = rigRoot ?? (primarySkinned as THREE.Object3D | null)?.parent ?? rawScene;
      const primaryBoneIndexByName = new Map<string, number>();
      for (let i = 0; i < primarySkeleton.bones.length; i++) {
        const bName = primarySkeleton.bones[i]?.name;
        if (bName) primaryBoneIndexByName.set(bName, i);
      }

      const attachExtraPart = (
        partScene: THREE.Object3D | null | undefined,
        flagKey: 'isCustomEyeDazed' | 'isCustomEyeSquint' | 'isCustomXrayFrame'
      ): void => {
        if (!partScene) return;
        partScene.updateMatrixWorld(true);
        const skinnedParts: THREE.SkinnedMesh[] = [];
        partScene.traverse((o) => {
          if (o instanceof THREE.SkinnedMesh) skinnedParts.push(o);
        });
        const oldSkeletons = new Set<THREE.Skeleton>();
        for (const sm of skinnedParts) {
          if (sm.skeleton && sm.skeleton !== primarySkeleton) {
            oldSkeletons.add(sm.skeleton);
          }
          const compatibleBindMatrix = rebindSkinnedPartToPrimarySkeleton(
            sm,
            primarySkeleton,
            primaryBoneIndexByName
          );
          sm.userData = { ...(sm.userData ?? {}), [flagKey]: true };
          sm.visible = false;
          sm.frustumCulled = false;
          attachTarget.add(sm);
          sm.bind(primarySkeleton, compatibleBindMatrix);
        }
        for (const sk of oldSkeletons) {
          sk.dispose();
        }
        partScene.traverse((o) => {
          if (o instanceof THREE.Mesh) {
            o.geometry?.dispose();
            const mats = Array.isArray(o.material) ? o.material : [o.material];
            for (const m of mats) m?.dispose();
          }
        });
      };
      attachExtraPart(extraScenes.eyesDazed, 'isCustomEyeDazed');
      attachExtraPart(extraScenes.eyesSquint, 'isCustomEyeSquint');
      attachExtraPart(extraScenes.xrayFrame, 'isCustomXrayFrame');
    }

    const eyeMeshes: THREE.Mesh[] = [];
    const noseMeshes: THREE.Mesh[] = [];
    const coatSkinnedMeshes: THREE.SkinnedMesh[] = [];
    const hasAltEyes = Boolean(extraScenes?.eyesDazed || extraScenes?.eyesSquint);
    const isReptileSpecies = animal === 'croc' || animal === 'dino';
    const isFurryAutoRigSpecies = animal === 'golden' || animal === 'husky' || animal === 'otter';
    const microNormalKind: 'plushFur' | 'reptileFelt' = isReptileSpecies ? 'reptileFelt' : 'plushFur';
    const speciesMicroNormal =
      animal !== 'corgi' && target === 'native'
        ? this.getSharedNormalTexture(microNormalKind)
        : null;

    rawScene.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      const isXrayFrame = Boolean(obj.userData?.isCustomXrayFrame);
      obj.castShadow = !isXrayFrame;
      obj.receiveShadow = !isXrayFrame;
      if (obj.geometry) {
        sanitizeGlbGeometry(obj.geometry);
        obj.geometry.userData = { ...(obj.geometry.userData ?? {}), sharedCustomGlb: true };
      }

      const meshName = obj.name ?? '';
      const isBuiltInCollarMesh =
        /^(Corgi3|Corgi4|Corgi5|Croc6|Croc7|Golden3|Golden4|Golden5|Husky3|Husky4|Husky5|Husky6)$/i.test(
          meshName
        ) || /collar|tag|medal|pendant/i.test(meshName);
      if (isBuiltInCollarMesh) {
        obj.userData = { ...(obj.userData ?? {}), isBuiltInGlbCollar: true };
      }

      // Croc's built-in sunglasses (Croc8 rim/lenses, Croc9 oval shades, Croc10 bridge)
      const isBuiltInEyewearMesh =
        animal === 'croc' && /^(Croc8|Croc9|Croc10)$/i.test(meshName);
      if (isBuiltInEyewearMesh) {
        obj.userData = { ...(obj.userData ?? {}), isBuiltInGlbEyewear: true };
      }

      const origList = Array.isArray(obj.material) ? obj.material : [obj.material];
      const upgradedList: THREE.Material[] = [];
      let meshHasEyeMat = false;
      let meshHasNoseMat = false;
      let meshIsCoat = false;

      for (const orig of origList) {
        if (!orig) continue;
        const std = orig as THREE.MeshStandardMaterial;
        const matName = std.name ?? '';
        const origRough = typeof std.roughness === 'number' ? std.roughness : 0.76;
        const origMetal = typeof std.metalness === 'number' ? std.metalness : 0.02;

        // Apply load-time in-memory color grading on native non-Corgi species textures,
        // and rebrand Corgi's chest brass medallion into an embossed golden paw-print badge.
        let resolvedMap: THREE.Texture | null = std.map ?? null;
        let resolvedNormalMap: THREE.Texture | null = std.normalMap ?? null;
        if (target === 'native' && resolvedMap) {
          if (animal === 'corgi' && isBuiltInCollarMesh) {
            resolvedMap = rebrandCorgiCollarAlbedo(resolvedMap);
            if (resolvedNormalMap) {
              resolvedNormalMap = rebrandCorgiCollarNormal(resolvedNormalMap);
            }
          } else {
            resolvedMap = gradeEmbeddedAlbedoTexture(animal, meshName || matName, resolvedMap);
          }
        }

        tagSharedGlbTexture(resolvedMap, true, 4);
        tagSharedGlbTexture(std.emissiveMap, true, 2);
        tagSharedGlbTexture(resolvedNormalMap, false, 4);
        tagSharedGlbTexture(std.roughnessMap, false, 2);
        tagSharedGlbTexture(std.metalnessMap, false, 2);
        tagSharedGlbTexture(std.aoMap, false, 2);

        const isGlossyEye =
          !isXrayFrame &&
          !isBuiltInEyewearMesh &&
          (origRough <= 0.25 ||
            /^(Corgi7|Dino0|Otter4|Golden7|Husky8)$/i.test(meshName) ||
            /^(Corgi7|Dino0|Otter4|Golden7|Husky8)$/i.test(matName) ||
            /eye|pupil|cornea|iris|optics/i.test(meshName) ||
            /eye|pupil|cornea|iris|optics/i.test(matName));

        const isPlushNose =
          !isXrayFrame &&
          !isGlossyEye &&
          !isBuiltInEyewearMesh &&
          (/^(Corgi6|Otter3|Golden6|Husky7)$/i.test(meshName) ||
            /^(Corgi6|Otter3|Golden6|Husky7)$/i.test(matName) ||
            /nose|nostril/i.test(meshName) ||
            /nose|nostril/i.test(matName));

        const isClawOrTooth =
          !isXrayFrame &&
          !isGlossyEye &&
          !isPlushNose &&
          !isBuiltInEyewearMesh &&
          (/^(Croc2|Croc3|Croc5|Dino3|Dino4|Dino5)$/i.test(meshName) ||
            /^(Croc2|Croc3|Croc5|Dino3|Dino4|Dino5)$/i.test(matName) ||
            /tooth|teeth|claw|fang/i.test(meshName) ||
            /tooth|teeth|claw|fang/i.test(matName));

        const isCollarHardware =
          !isXrayFrame &&
          !isGlossyEye &&
          !isPlushNose &&
          !isClawOrTooth &&
          !isBuiltInEyewearMesh &&
          (isBuiltInCollarMesh || /collar|tag|medal|pendant/i.test(matName));

        const isMetalCollarCharm =
          isCollarHardware &&
          /^(Corgi3|Corgi4|Croc6|Croc7|Golden4|Golden5|Husky3)$/i.test(meshName || matName);

        if (isGlossyEye) {
          meshHasEyeMat = true;
        } else if (isPlushNose) {
          meshHasNoseMat = true;
        } else if (!isXrayFrame && !isClawOrTooth && !isCollarHardware && !isBuiltInEyewearMesh) {
          meshIsCoat = true;
        }

        let color = std.color ? std.color.clone() : new THREE.Color(0xffffff);
        let normalMap = resolvedNormalMap;
        let normalScale = std.normalScale ? std.normalScale.clone() : new THREE.Vector2(1, 1);
        let roughness = std.roughnessMap ? Math.max(origRough, 0.88) : Math.max(origRough, 0.84);
        let metalness = 0.0;
        let envMapIntensity = 0.62;
        let clearcoat = 0.0;
        let clearcoatRoughness = 0.35;
        let sheen = isReptileSpecies ? 0.64 : 0.82;
        let sheenRoughness = isReptileSpecies ? 0.46 : 0.38;
        let sheenColor =
          animal === 'husky'
            ? new THREE.Color(0xe6f0ff)
            : animal === 'otter'
            ? new THREE.Color(0xffe6cc)
            : animal === 'dino'
            ? new THREE.Color(0xd8f8ec)
            : new THREE.Color(0xfff5e6);
        let ior = 1.5;
        let reflectivity = 0.5;
        let side: THREE.Side = std.side ?? THREE.FrontSide;
        let alphaTest = typeof std.alphaTest === 'number' ? std.alphaTest : 0;
        let emissive = std.emissive ? std.emissive.clone() : new THREE.Color(0x000000);
        let emissiveIntensity = typeof std.emissiveIntensity === 'number' ? std.emissiveIntensity : 1;

        if (isXrayFrame) {
          roughness = 0.36;
          metalness = 0.08;
          envMapIntensity = 1.1;
          clearcoat = 0.25;
          clearcoatRoughness = 0.24;
          sheen = 0.0;
          emissive = new THREE.Color(0x38bdf8);
          emissiveIntensity = 0.72;
        } else if (isBuiltInEyewearMesh) {
          // Croc's sleek glossy black aviator shades with brushed gold bridge
          if (/^Croc10$/i.test(meshName)) {
            color = new THREE.Color(0xf5c84c);
            roughness = 0.22;
            metalness = 0.82;
            envMapIntensity = 1.3;
            clearcoat = 0.45;
            clearcoatRoughness = 0.16;
            sheen = 0.0;
          } else if (/^Croc9$/i.test(meshName)) {
            color = new THREE.Color(0x141923);
            resolvedMap = null;
            roughness = 0.06;
            metalness = 0.18;
            ior = 1.56;
            reflectivity = 0.96;
            envMapIntensity = 1.65;
            clearcoat = 1.0;
            clearcoatRoughness = 0.03;
            sheen = 0.0;
          } else {
            color = new THREE.Color(0x1c2230);
            roughness = 0.16;
            metalness = 0.32;
            envMapIntensity = 1.25;
            clearcoat = 0.85;
            clearcoatRoughness = 0.08;
            sheen = 0.0;
          }
        } else if (isGlossyEye) {
          // Rich wet-glass Pixar acrylic eye finish with crisp studio specular catchlights
          roughness = Math.min(origRough, 0.035);
          metalness = Math.min(origMetal, 0.03);
          ior = 1.54;
          reflectivity = 0.98;
          envMapIntensity = 1.55;
          clearcoat = 1.0;
          clearcoatRoughness = 0.015;
          sheen = 0.0;
          if (alphaTest > 0.38) {
            alphaTest = 0.36;
          }
        } else if (isPlushNose) {
          // Soft satin-leathery Pixar plush button nose
          roughness = 0.26;
          metalness = 0.02;
          envMapIntensity = 0.92;
          clearcoat = 0.58;
          clearcoatRoughness = 0.16;
          sheen = 0.16;
          sheenRoughness = 0.42;
        } else if (isClawOrTooth) {
          // Warm plush ivory claws & teeth (tames 0.99 pure-white blowout under bloom)
          color = new THREE.Color(0xf4ebd6);
          roughness = 0.44;
          metalness = 0.02;
          envMapIntensity = 0.66;
          clearcoat = 0.22;
          clearcoatRoughness = 0.28;
          sheen = 0.18;
          sheenRoughness = 0.45;
        } else if (isCollarHardware) {
          const hasMrMap = Boolean(std.metalnessMap);
          if (animal === 'croc' && /^(Croc6|Croc7)$/i.test(meshName)) {
            // Upgrade Croc's chalky white chain & medallion into brushed hip-hop gold
            color = new THREE.Color(0xf7c948);
            roughness = 0.24;
            metalness = 0.78;
            envMapIntensity = 1.28;
            clearcoat = 0.42;
            clearcoatRoughness = 0.18;
            sheen = 0.08;
          } else if (animal === 'husky' && /^Husky3$/i.test(meshName)) {
            // Upgrade Husky's white bone tag into brushed gold so it pops cleanly on white chest fur
            color = new THREE.Color(0xf4c552);
            roughness = 0.26;
            metalness = 0.74;
            envMapIntensity = 1.22;
            clearcoat = 0.42;
            clearcoatRoughness = 0.18;
            sheen = 0.08;
          } else if (animal === 'husky' && /^(Husky4|Husky5|Husky6)$/i.test(meshName)) {
            // Refine Husky collar strap/bow from hyper-neon plastic into plush satin cobalt
            color = new THREE.Color(0xdbe6f6);
            roughness = 0.52;
            metalness = 0.08;
            envMapIntensity = 0.74;
            clearcoat = 0.14;
            sheen = 0.32;
          } else if (animal === 'golden' && /^(Golden4|Golden5)$/i.test(meshName)) {
            // Golden's collar ring & bell charm
            color = /^Golden4$/i.test(meshName)
              ? new THREE.Color(0xf4c856)
              : new THREE.Color(0xffffff);
            roughness = 0.24;
            metalness = 0.62;
            envMapIntensity = 1.18;
            clearcoat = 0.52;
            clearcoatRoughness = 0.16;
            sheen = 0.08;
          } else {
            roughness = hasMrMap ? Math.max(origRough, 0.82) : isMetalCollarCharm ? 0.34 : 0.54;
            metalness = hasMrMap ? origMetal : isMetalCollarCharm ? 0.45 : Math.min(origMetal, 0.06);
            envMapIntensity = isMetalCollarCharm || hasMrMap ? 0.98 : 0.72;
            clearcoat = isMetalCollarCharm ? 0.38 : 0.12;
            clearcoatRoughness = 0.24;
            sheen = isMetalCollarCharm ? 0.12 : 0.28;
            sheenRoughness = 0.44;
          }
          side = THREE.DoubleSide;
        } else if (meshIsCoat && !normalMap && speciesMicroNormal) {
          // Apply gentle silky plush/reptile-felt micro-normal matching Corgi's soft plush relief
          normalMap = speciesMicroNormal;
          normalScale = isReptileSpecies
            ? new THREE.Vector2(0.13, 0.13)
            : new THREE.Vector2(0.17, 0.17);
          roughness = isReptileSpecies ? 0.84 : 0.88;
        }

        const phys = new THREE.MeshPhysicalMaterial({
          name: matName,
          color,
          map: resolvedMap,
          normalMap,
          normalScale,
          roughnessMap: std.roughnessMap ?? null,
          metalnessMap: std.metalnessMap ?? null,
          aoMap: std.aoMap ?? null,
          emissive,
          emissiveMap: std.emissiveMap ?? null,
          emissiveIntensity,
          vertexColors: isBuiltInEyewearMesh ? false : Boolean(std.vertexColors),
          transparent: Boolean(std.transparent),
          opacity: typeof std.opacity === 'number' ? std.opacity : 1,
          alphaTest,
          side,
          ior,
          reflectivity,
          roughness,
          metalness,
          envMapIntensity,
          clearcoat,
          clearcoatRoughness,
          sheen,
          sheenRoughness,
          sheenColor,
        });

        phys.userData.origSheen = sheen;
        phys.userData.origClearcoat = clearcoat;
        phys.userData.isHeroGloss = isGlossyEye || isBuiltInEyewearMesh;

        if (
          isXrayFrame ||
          isGlossyEye ||
          isPlushNose ||
          isClawOrTooth ||
          isCollarHardware ||
          isBuiltInEyewearMesh
        ) {
          phys.userData.noSkin = true;
        } else if (phys.map || phys.vertexColors) {
          phys.userData.isMultiToneVertexFur = true;
        }

        upgradedList.push(phys);
        if (orig !== phys) {
          orig.dispose();
        }
      }

      if (meshHasEyeMat) {
        if (!obj.userData?.isCustomEyeDazed && !obj.userData?.isCustomEyeSquint) {
          eyeMeshes.push(obj);
          obj.userData = { ...(obj.userData ?? {}), isCustomEyeMesh: true };
          if (hasAltEyes) {
            obj.userData = { ...(obj.userData ?? {}), isCustomEyeNeutral: true };
          }
        }
      } else if (isBuiltInEyewearMesh) {
        // Use Croc's shades as eye-bounds reference for fit meta & eyeLocalBounds without marking them as blinking eyeballs
        eyeMeshes.push(obj);
      }
      if (meshHasNoseMat) {
        noseMeshes.push(obj);
      }
      if (meshIsCoat) {
        obj.userData = { ...(obj.userData ?? {}), isCustomCoatMesh: true };
        if (obj instanceof THREE.SkinnedMesh) {
          coatSkinnedMeshes.push(obj);
        }
      }
      // Prune sub-texel shadow casters (eyes, noses, teeth, claws, shades, small collar charms):
      // keep shadows only on primary body coats, dorsal spines, & Corgi's neck collar band (-68% animal shadow calls).
      const castsAnimalShadow =
        target === 'override'
          ? !isXrayFrame
          : !isXrayFrame && (meshIsCoat || (animal === 'corgi' && isBuiltInCollarMesh));
      obj.userData = { ...(obj.userData ?? {}), castsAnimalShadow };
      obj.castShadow = castsAnimalShadow;
      obj.material = Array.isArray(obj.material) ? upgradedList : upgradedList[0];
    });

    const wrapper = new THREE.Group();
    wrapper.add(rawScene);

    // Normalize scale: targetHeight ~ 1.18m, centered x = 0, z = 0, soles at minY = -0.52
    rawScene.scale.multiplyScalar(normScale);
    rawScene.updateMatrixWorld(true);
    const scaledBox = new THREE.Box3().setFromObject(rawScene);
    const center = scaledBox.getCenter(new THREE.Vector3());
    rawScene.position.set(
      rawScene.position.x - center.x,
      rawScene.position.y - scaledBox.min.y - 0.52,
      rawScene.position.z - center.z
    );

    wrapper.updateMatrixWorld(true);
    const normBox = new THREE.Box3().setFromObject(wrapper);
    const fit = this.computeGlbFitMeta(wrapper, normBox, eyeMeshes);
    wrapper.userData.glbFit = fit;

    // Compute eyeLocalBounds & noseBox in normalized wrapper space
    let eyeLocalBounds: CustomEyeLocalBounds | undefined;
    const eyeBox = new THREE.Box3();
    for (const em of eyeMeshes) {
      eyeBox.expandByObject(em);
    }
    if (!eyeBox.isEmpty()) {
      const eyeSize = eyeBox.getSize(new THREE.Vector3());
      const eyeCenter = eyeBox.getCenter(new THREE.Vector3());
      eyeLocalBounds = {
        center: eyeCenter,
        width: eyeSize.x,
        height: eyeSize.y,
        frontZ: eyeBox.max.z,
      };
    }

    const noseBox = new THREE.Box3();
    for (const nm of noseMeshes) {
      noseBox.expandByObject(nm);
    }

    // Soft plush Fur Shells:
    // - Corgi uses authored pack_01 coat_fur_layer_a.png + coat_fur_strands.png
    // - Auto-rigged furry species (golden, husky, otter) reuse shared coat_fur_strands.png + procedural aFurMask
    if (primarySkeleton && coatSkinnedMeshes.length > 0 && extraScenes?.furStrandsTex) {
      const useTextureMask = Boolean(extraScenes.furMaskTex);
      const enableProceduralShells = !useTextureMask && isFurryAutoRigSpecies && target === 'native';
      if (useTextureMask || enableProceduralShells) {
        // Pick primary coat mesh (largest vertex count so Croc4/Dino2 never gets selected)
        let baseCoat = coatSkinnedMeshes[0];
        for (const cm of coatSkinnedMeshes) {
          if (
            (cm.geometry?.attributes?.position?.count ?? 0) >
            (baseCoat.geometry?.attributes?.position?.count ?? 0)
          ) {
            baseCoat = cm;
          }
        }
        const baseMat = (
          Array.isArray(baseCoat.material) ? baseCoat.material[0] : baseCoat.material
        ) as THREE.MeshPhysicalMaterial | undefined;

        if (baseMat && baseCoat.geometry?.attributes?.uv) {
          if (enableProceduralShells) {
            buildProceduralFurMaskAttribute(
              baseCoat.geometry,
              normScale,
              normOffset,
              eyeBox.isEmpty() ? null : eyeBox,
              noseBox.isEmpty() ? null : noseBox
            );
          }

          const attachTarget = rigRoot ?? baseCoat.parent ?? rawScene;
          const worldScale =
            animal === 'otter' ? 0.0036 / normScale : useTextureMask ? 0.009 : 0.0048 / normScale;
          const furLayers = [
            { layer: 0.28, offset: worldScale },
            { layer: 0.56, offset: worldScale * 2 },
            { layer: 0.84, offset: worldScale * 3 },
          ];
          const uvScale = useTextureMask ? 20.0 : 24.0;
          const shellOpacity = useTextureMask ? 0.72 : animal === 'otter' ? 0.44 : 0.56;

          const rimColorHex = baseMat.sheenColor ? baseMat.sheenColor.getHex() : 0xfff5e6;

          for (let i = 0; i < furLayers.length; i++) {
            const spec = furLayers[i];
            // Keep MeshPhysicalMaterial class for AnimalMeshFactory skin-backup compatibility,
            // with sheen=0 & clearcoat=0 so WebGL compiles the lightweight standard PBR shader
            // (no Charlie sheen DFG / extra IBL probe) paired with our cheap Fresnel rim.
            const shellMat = new THREE.MeshPhysicalMaterial({
              name: `fur_shell_${i}`,
              color: baseMat.color.clone(),
              map: baseMat.map ?? null,
              roughness: 0.92,
              metalness: 0.0,
              sheen: 0.0,
              sheenRoughness: 0.44,
              sheenColor: new THREE.Color(rimColorHex),
              clearcoat: 0.0,
              transparent: true,
              opacity: shellOpacity,
              depthWrite: false,
              envMapIntensity: 0.48,
            });
            shellMat.userData = { isMultiToneVertexFur: true, origSheen: 0, origClearcoat: 0 };
            attachFurShellShader(shellMat, {
              furMaskTex: useTextureMask ? extraScenes.furMaskTex ?? null : null,
              furStrandsTex: extraScenes.furStrandsTex,
              offset: spec.offset,
              layer: spec.layer,
              uvScale,
              rimColorHex,
            });

            // Gate group keeps quality-tier visibility authoritative even when AnimalMeshFactory
            // toggles shellMesh.visible during X-ray shock flashes.
            const shellGate = new THREE.Group();
            shellGate.name = `fur_shell_gate_${i}`;
            shellGate.matrixAutoUpdate = false;
            shellGate.updateMatrix();
            shellGate.userData = { isCustomFurShellGate: true, furShellIndex: i };

            const shellMesh = new THREE.SkinnedMesh(baseCoat.geometry, shellMat);
            shellMesh.name = `fur_shell_${i}`;
            shellMesh.position.copy(baseCoat.position);
            shellMesh.quaternion.copy(baseCoat.quaternion);
            shellMesh.scale.copy(baseCoat.scale);
            shellMesh.castShadow = false;
            shellMesh.receiveShadow = false;
            shellMesh.frustumCulled = false;
            // Keep renderOrder = 0 so Guard Bubbles, Frozen Ice Cubes, and front-facing VFX
            // depth-sort properly in front of furry fighters; Three.js reversePainterSortStable
            // preserves exact 0 -> 1 -> 2 shell layering via creation id tiebreaker.
            shellMesh.renderOrder = 0;
            shellMesh.userData = {
              isCustomFurShell: true,
              furShellIndex: i,
              baseFurOpacity: shellOpacity,
              castsAnimalShadow: false,
            };
            shellGate.add(shellMesh);
            attachTarget.add(shellGate);
            shellMesh.bind(primarySkeleton, baseCoat.bindMatrix.clone());
          }
        }
      }
    }

    targetMap.set(animal, {
      template: wrapper,
      animations,
      fit,
      hasSkeleton,
      isAutoRigged,
      eyeLocalBounds,
    });
  }

  private computeGlbFitMeta(
    wrapper: THREE.Object3D,
    normBox: THREE.Box3,
    eyeMeshes: THREE.Mesh[]
  ): CustomGlbFitMeta {
    const topY = normBox.max.y;
    const height = Math.max(0.4, topY - normBox.min.y);

    // Measure upper cranium slice (excluding outstretched A-pose arms |x| > 0.30) & upper-shoulder back slice (excluding lower tails)
    const headCutY = normBox.min.y + height * 0.68;
    const torsoLowY = normBox.min.y + height * 0.52;
    const torsoHighY = normBox.min.y + height * 0.66;
    let hMinX = Infinity;
    let hMaxX = -Infinity;
    let hMinZ = Infinity;
    let hMaxZ = -Infinity;
    let domeTopY = -Infinity;
    let tMinZ = Infinity;
    const tmp = new THREE.Vector3();

    wrapper.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh) || !obj.geometry?.attributes?.position) return;
      if (
        obj.userData?.isCustomXrayFrame ||
        obj.userData?.isCustomEyeDazed ||
        obj.userData?.isCustomEyeSquint ||
        obj.userData?.isCustomFurShell
      ) {
        return;
      }
      const pos = obj.geometry.attributes.position;
      const step = Math.max(1, Math.floor(pos.count / 1600));
      for (let i = 0; i < pos.count; i += step) {
        tmp.fromBufferAttribute(pos, i).applyMatrix4(obj.matrixWorld);
        if (tmp.y >= headCutY && Math.abs(tmp.x) <= 0.3) {
          if (tmp.x < hMinX) hMinX = tmp.x;
          if (tmp.x > hMaxX) hMaxX = tmp.x;
          if (tmp.z < hMinZ) hMinZ = tmp.z;
          if (tmp.z > hMaxZ) hMaxZ = tmp.z;
          if (Math.abs(tmp.x) <= 0.065 && tmp.y > domeTopY) {
            domeTopY = tmp.y;
          }
        }
        if (tmp.y >= torsoLowY && tmp.y <= torsoHighY && Math.abs(tmp.x) < 0.2) {
          if (tmp.z < tMinZ) tMinZ = tmp.z;
        }
      }
    });

    const headHalfW = Number.isFinite(hMaxX) ? Math.max(0.15, (hMaxX - hMinX) * 0.5) : 0.22;
    const headCenterZ = Number.isFinite(hMaxZ) ? (hMinZ + Math.min(hMaxZ, 0.26)) * 0.35 : 0.04;
    const backZ = Number.isFinite(tMinZ) ? THREE.MathUtils.clamp(tMinZ - 0.008, -0.27, -0.08) : -0.16;

    let eyeY = normBox.min.y + height * 0.8;
    let eyeFrontZ = Number.isFinite(hMaxZ) ? Math.min(hMaxZ, 0.28) : 0.22;

    if (eyeMeshes.length > 0) {
      const eyeBox = new THREE.Box3();
      for (const em of eyeMeshes) {
        eyeBox.expandByObject(em);
      }
      if (!eyeBox.isEmpty()) {
        eyeY = (eyeBox.min.y + eyeBox.max.y) * 0.5;
        eyeFrontZ = eyeBox.max.z;
      }
    }

    const resolvedDomeTop = Number.isFinite(domeTopY) ? domeTopY : topY;
    const crownY =
      eyeMeshes.length > 0
        ? Math.min(resolvedDomeTop - 0.008, Math.max(eyeY + 0.115, resolvedDomeTop - 0.02))
        : resolvedDomeTop - 0.04;

    const headScale = THREE.MathUtils.clamp(headHalfW / 0.31, 0.62, 0.86);
    const neckY = normBox.min.y + height * 0.57;

    return {
      eyeY,
      eyeFrontZ,
      crownY,
      headCenterZ,
      headScale,
      neckY,
      backZ,
    };
  }

  private baseDir(url: string): string {
    const idx = url.lastIndexOf('/');
    return idx >= 0 ? url.slice(0, idx + 1) : '';
  }

  private disposeTemplate(root: THREE.Object3D): void {
    const skeletons = new Set<THREE.Skeleton>();
    const disposeTex = (tex: THREE.Texture | null | undefined): void => {
      if (!tex || tex.userData?.sharedProceduralNormal === true) return;
      tex.dispose();
    };
    root.traverse((obj) => {
      if (obj instanceof THREE.SkinnedMesh && obj.skeleton) {
        skeletons.add(obj.skeleton);
      }
      if (obj instanceof THREE.Mesh) {
        obj.geometry?.dispose();
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const mat of mats) {
          if (!mat) continue;
          const std = mat as THREE.MeshStandardMaterial;
          disposeTex(std.map);
          disposeTex(std.normalMap);
          disposeTex(std.roughnessMap);
          disposeTex(std.metalnessMap);
          disposeTex(std.emissiveMap);
          disposeTex(std.aoMap);
          mat.dispose();
        }
      }
    });
    for (const sk of skeletons) {
      sk.dispose();
    }
  }
}
