import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { ANIMAL_IDS } from '../../shared/constants';
import type { AnimalId } from '../../shared/types';

export interface CustomGlbFitMeta {
  eyeY: number;
  eyeFrontZ: number;
  crownY: number;
  headCenterZ: number;
  headScale: number;
  neckY: number;
  backZ: number;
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
}

interface CachedCustomModel {
  template: THREE.Group;
  animations: THREE.AnimationClip[];
  fit: CustomGlbFitMeta;
  hasSkeleton: boolean;
}

export interface CustomModelInstance {
  group: THREE.Object3D;
  mixer: THREE.AnimationMixer | null;
  fit: CustomGlbFitMeta;
  extras: CustomRigExtras | null;
}

interface FurShellMaterialSpec {
  furMaskTex: THREE.Texture;
  furStrandsTex: THREE.Texture;
  offset: number;
  layer: number;
}

function attachFurShellShader(mat: THREE.MeshPhysicalMaterial, spec: FurShellMaterialSpec): void {
  mat.userData = { ...(mat.userData ?? {}), furShellSpec: spec };
  mat.customProgramCacheKey = () => 'hound-fur-shell-v2';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uFurOffset = { value: spec.offset };
    shader.uniforms.uFurLayer = { value: spec.layer };
    shader.uniforms.uFurMaskMap = { value: spec.furMaskTex };
    shader.uniforms.uFurStrandsMap = { value: spec.furStrandsTex };

    // Apply shell extrusion AFTER #include <skinning_vertex> so objectNormal (already transformed
    // once in #include <skinnormal_vertex>) is never double-skinned, while static non-skinned
    // meshes still receive the exact same normal-extrusion cleanly.
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uFurOffset;
        varying vec2 vFurUv;`
      )
      .replace(
        '#include <uv_vertex>',
        `#include <uv_vertex>
        vFurUv = uv;`
      )
      .replace(
        '#include <skinning_vertex>',
        `#include <skinning_vertex>
        vec3 furNormalDir = length(objectNormal) > 0.0001 ? normalize(objectNormal) : vec3(0.0, 1.0, 0.0);
        transformed += furNormalDir * uFurOffset;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D uFurMaskMap;
        uniform sampler2D uFurStrandsMap;
        uniform float uFurLayer;
        varying vec2 vFurUv;`
      )
      .replace(
        '#include <alphamap_fragment>',
        `#include <alphamap_fragment>
        vec3 furMaskSample = texture2D(uFurMaskMap, vFurUv).rgb;
        float furLengthGate = smoothstep(uFurLayer * 0.58, uFurLayer * 0.58 + 0.24, furMaskSample.g);
        float furMask = furMaskSample.r * furLengthGate;
        vec4 strandSample = texture2D(uFurStrandsMap, vFurUv * 20.0);
        float strand = max(strandSample.r, strandSample.g);
        float furAlpha = smoothstep(uFurLayer - 0.14, uFurLayer + 0.16, strand) * furMask;
        if (furAlpha < 0.08) discard;
        diffuseColor.a *= furAlpha * (1.0 - uFurLayer * 0.56);`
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
      // Fall back to nearest named ancestor bone present in primarySkeleton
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
      clonedGeo.setAttribute('skinWeight', new THREE.BufferAttribute(outWtArray, srcWtAttr.itemSize, false));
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
 * Loads optional .glb / .gltf animal models from /models/manifest.json or local user Files,
 * normalizes scale/alignment for AnimalRig bodyPivot, tags shared template geometries & textures
 * with `sharedCustomGlb = true`, and clones materials per instance so fighter skins never leak.
 */
export class CustomModelLoader {
  private readonly loader = new GLTFLoader();
  private readonly textureLoader = new THREE.TextureLoader();
  private readonly cache = new Map<AnimalId, CachedCustomModel>();
  private readonly sharedExtraTextures = new Map<string, THREE.Texture>();

  public async initFromManifest(): Promise<void> {
    if (typeof fetch === 'undefined') return;
    try {
      const res = await fetch('/models/manifest.json', { cache: 'no-cache' });
      if (!res.ok) return;
      const data = (await res.json()) as {
        models?: Partial<Record<AnimalId, string>>;
        extras?: Partial<Record<AnimalId, CustomModelExtrasConfig>>;
      };
      if (!data || typeof data.models !== 'object' || !data.models) return;

      const jobs: Promise<void>[] = [];
      for (const animal of ANIMAL_IDS) {
        const url = data.models[animal];
        if (typeof url === 'string' && url.trim().length > 0) {
          jobs.push(this.loadFromUrl(animal, url.trim(), data.extras?.[animal]));
        }
      }
      await Promise.all(jobs);
    } catch {
      // Manifest absent or invalid: silently keep procedural plushies
    }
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
    extrasCfg?: CustomModelExtrasConfig
  ): Promise<void> {
    try {
      const res = await fetch(url);
      if (!res.ok) return;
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
      }

      this.registerParsedGltf(animal, gltf.scene, gltf.animations ?? [], extraScenes);
    } catch {
      // Ignore invalid/unreadable manifest model URL
    }
  }

  public async loadFromFile(animal: AnimalId, file: File): Promise<boolean> {
    try {
      const buffer = await file.arrayBuffer();
      const gltf = await this.loader.parseAsync(buffer, '');
      this.registerParsedGltf(animal, gltf.scene, gltf.animations ?? []);
      return true;
    } catch {
      return false;
    }
  }

  public clearCustomModel(animal: AnimalId): void {
    const existing = this.cache.get(animal);
    if (!existing) return;
    this.disposeTemplate(existing.template);
    this.cache.delete(animal);
  }

  public hasCustomModel(animal: AnimalId): boolean {
    return this.cache.has(animal);
  }

  public instantiate(animal: AnimalId): CustomModelInstance | null {
    const cached = this.cache.get(animal);
    if (!cached) return null;

    const group = SkeletonUtils.clone(cached.template);
    group.userData = { ...(group.userData ?? {}), glbFit: { ...cached.fit } };

    const eyesNeutral: THREE.Object3D[] = [];
    const eyesDazed: THREE.Object3D[] = [];
    const eyesSquint: THREE.Object3D[] = [];
    const xrayMeshes: THREE.Mesh[] = [];
    const furShellMeshes: THREE.Mesh[] = [];
    const coatMeshes: THREE.Mesh[] = [];
    let primarySkeleton: THREE.Skeleton | null = null;

    // Clone materials per fighter instance so Skins & chillProgress frost tints never cross-contaminate,
    // while preserving shared geometry & embedded texture references (`userData.sharedCustomGlb = true`).
    // Also share a single cloned Skeleton across SkinnedMeshes with identical bone arrays (SkeletonUtils.clone
    // creates one Skeleton & GPU boneTexture per SkinnedMesh).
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
      if (obj instanceof THREE.Mesh) {
        const isFurShell = Boolean(obj.userData?.isCustomFurShell);
        const isXray = Boolean(obj.userData?.isCustomXrayFrame);
        obj.castShadow = !isFurShell && !isXray;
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
            cloned instanceof THREE.MeshPhysicalMaterial &&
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

    let extras: CustomRigExtras | null = null;
    if (cached.hasSkeleton && primarySkeleton) {
      group.updateMatrixWorld(true);
      const bones = new Map<string, CustomBoneBinding>();
      const skel: THREE.Skeleton = primarySkeleton;
      for (const bone of skel.bones) {
        if (!bone?.name) continue;
        const restWorldQuat = new THREE.Quaternion();
        bone.getWorldQuaternion(restWorldQuat);
        bones.set(bone.name, {
          bone,
          restLocalQuat: bone.quaternion.clone(),
          restWorldQuat,
          restPos: bone.position.clone(),
        });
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
    return { group, mixer, fit: { ...cached.fit }, extras };
  }

  public dispose(): void {
    for (const cached of this.cache.values()) {
      this.disposeTemplate(cached.template);
    }
    this.cache.clear();
    for (const tex of this.sharedExtraTextures.values()) {
      tex.dispose();
    }
    this.sharedExtraTextures.clear();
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
    }
  ): void {
    this.clearCustomModel(animal);

    // Clean FK reparenting for skinned rigs whose forearm/tibia/thorax sit as siblings
    rawScene.updateMatrixWorld(true);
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

    const primarySkeleton = primarySkinned
      ? (primarySkinned as THREE.SkinnedMesh).skeleton
      : null;
    const hasSkeleton = Boolean(primarySkeleton && primarySkeleton.bones.length > 0);

    if (hasSkeleton) {
      for (const [parentName, childName] of RIG_FK_REPARENTS) {
        const p = namedNodes.get(parentName);
        const c = namedNodes.get(childName);
        if (p && c && c.parent !== p) {
          p.attach(c);
        }
      }
      rawScene.updateMatrixWorld(true);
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
        // Dispose any remaining non-attached helper meshes inside temporary partScene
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
    const coatSkinnedMeshes: THREE.SkinnedMesh[] = [];
    const hasAltEyes = Boolean(extraScenes?.eyesDazed || extraScenes?.eyesSquint);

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
        /^(Corgi3|Corgi4|Corgi5|Croc7|Golden3|Golden4|Golden5|Husky3|Husky4|Husky5|Husky6)$/i.test(
          meshName
        ) || /collar|tag|medal|pendant/i.test(meshName);
      if (isBuiltInCollarMesh) {
        obj.userData = { ...(obj.userData ?? {}), isBuiltInGlbCollar: true };
      }

      const origList = Array.isArray(obj.material) ? obj.material : [obj.material];
      const upgradedList: THREE.Material[] = [];
      let meshHasEyeMat = false;
      let meshIsCoat = false;

      for (const orig of origList) {
        if (!orig) continue;
        const std = orig as THREE.MeshStandardMaterial;
        const matName = std.name ?? '';
        const origRough = typeof std.roughness === 'number' ? std.roughness : 0.76;
        const origMetal = typeof std.metalness === 'number' ? std.metalness : 0.02;

        tagSharedGlbTexture(std.map, true, 4);
        tagSharedGlbTexture(std.emissiveMap, true, 2);
        tagSharedGlbTexture(std.normalMap, false, 4);
        tagSharedGlbTexture(std.roughnessMap, false, 2);
        tagSharedGlbTexture(std.metalnessMap, false, 2);
        tagSharedGlbTexture(std.aoMap, false, 2);

        const isGlossyEye =
          !isXrayFrame &&
          (origRough <= 0.25 ||
            /^(Corgi7|Croc8|Croc10|Dino0|Otter4|Golden7|Husky8)$/i.test(meshName) ||
            /^(Corgi7|Croc8|Croc10|Dino0|Otter4|Golden7|Husky8)$/i.test(matName) ||
            /eye|pupil|cornea|iris|optics/i.test(meshName) ||
            /eye|pupil|cornea|iris|optics/i.test(matName));

        const isPlushNose =
          !isXrayFrame &&
          !isGlossyEye &&
          (/^(Corgi6|Otter3|Golden6|Husky7)$/i.test(meshName) ||
            /^(Corgi6|Otter3|Golden6|Husky7)$/i.test(matName) ||
            /nose|nostril/i.test(meshName) ||
            /nose|nostril/i.test(matName));

        const isClawOrTooth =
          !isXrayFrame &&
          !isGlossyEye &&
          !isPlushNose &&
          (/^(Croc2|Croc3|Croc5|Dino3|Dino4|Dino5)$/i.test(meshName) ||
            /^(Croc2|Croc3|Croc5|Dino3|Dino4|Dino5)$/i.test(matName) ||
            /tooth|teeth|claw|fang/i.test(meshName) ||
            /tooth|teeth|claw|fang/i.test(matName));

        const isCollarHardware =
          !isXrayFrame &&
          !isGlossyEye &&
          !isPlushNose &&
          !isClawOrTooth &&
          (isBuiltInCollarMesh || /collar|tag|medal|pendant/i.test(matName));

        const isMetalCollarCharm =
          isCollarHardware && /^(Corgi3|Corgi4|Golden4|Golden5)$/i.test(meshName || matName);

        if (isGlossyEye) {
          meshHasEyeMat = true;
        } else if (!isXrayFrame && !isPlushNose && !isClawOrTooth && !isCollarHardware) {
          meshIsCoat = true;
        }

        let roughness = std.roughnessMap ? Math.max(origRough, 0.88) : Math.max(origRough, 0.84);
        let metalness = 0.0;
        let envMapIntensity = 0.62;
        let clearcoat = 0.0;
        let clearcoatRoughness = 0.35;
        let sheen = 0.78;
        let sheenRoughness = 0.4;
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
        } else if (isGlossyEye) {
          // Rich wet-glass Pixar acrylic eye finish (roughness <= 0.08, crisp clearcoat catchlight)
          roughness = Math.min(origRough, 0.045);
          metalness = Math.min(origMetal, 0.03);
          ior = 1.54;
          reflectivity = 0.96;
          envMapIntensity = 1.42;
          clearcoat = 1.0;
          clearcoatRoughness = 0.02;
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
          // Smooth ivory keratin claws & teeth
          roughness = 0.42;
          metalness = 0.02;
          envMapIntensity = 0.68;
          clearcoat = 0.24;
          clearcoatRoughness = 0.28;
          sheen = 0.18;
          sheenRoughness = 0.45;
        } else if (isCollarHardware) {
          // Clean satin collar strap & brushed charm tag (preserve metalnessMap when shipped in GLB!)
          const hasMrMap = Boolean(std.metalnessMap);
          roughness = hasMrMap ? Math.max(origRough, 0.82) : isMetalCollarCharm ? 0.38 : 0.56;
          metalness = hasMrMap ? origMetal : isMetalCollarCharm ? 0.36 : Math.min(origMetal, 0.06);
          envMapIntensity = isMetalCollarCharm || hasMrMap ? 0.95 : 0.7;
          clearcoat = isMetalCollarCharm ? 0.36 : 0.1;
          clearcoatRoughness = 0.24;
          sheen = isMetalCollarCharm ? 0.12 : 0.28;
          sheenRoughness = 0.44;
          side = THREE.DoubleSide;
        }

        const phys = new THREE.MeshPhysicalMaterial({
          name: matName,
          color: std.color ? std.color.clone() : new THREE.Color(0xffffff),
          map: std.map ?? null,
          normalMap: std.normalMap ?? null,
          normalScale: std.normalScale ? std.normalScale.clone() : new THREE.Vector2(1, 1),
          roughnessMap: std.roughnessMap ?? null,
          metalnessMap: std.metalnessMap ?? null,
          aoMap: std.aoMap ?? null,
          emissive,
          emissiveMap: std.emissiveMap ?? null,
          emissiveIntensity,
          vertexColors: Boolean(std.vertexColors),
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
          sheenColor: new THREE.Color(0xfff5e6),
        });

        if (isXrayFrame || isGlossyEye || isPlushNose || isClawOrTooth || isCollarHardware) {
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
          if (hasAltEyes) {
            obj.userData = { ...(obj.userData ?? {}), isCustomEyeNeutral: true };
          }
        }
      }
      if (meshIsCoat) {
        obj.userData = { ...(obj.userData ?? {}), isCustomCoatMesh: true };
        if (obj instanceof THREE.SkinnedMesh) {
          coatSkinnedMeshes.push(obj);
        }
      }
      obj.material = Array.isArray(obj.material) ? upgradedList : upgradedList[0];
    });

    const wrapper = new THREE.Group();
    wrapper.add(rawScene);

    // Normalize scale: targetHeight ~ 1.18m, centered x = 0, z = 0, soles at minY = -0.52
    rawScene.updateMatrixWorld(true);
    const rawBox = new THREE.Box3().setFromObject(rawScene);
    const rawSize = rawBox.getSize(new THREE.Vector3());
    if (rawSize.y > 0.001) {
      const targetHeight = 1.18;
      let scale = targetHeight / rawSize.y;
      const maxHorizontal = Math.max(rawSize.x, rawSize.z);
      if (maxHorizontal * scale > 1.85) {
        scale = 1.85 / maxHorizontal;
      }
      rawScene.scale.multiplyScalar(scale);
    }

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

    // Optional soft plush fur shells using pack_01 coat_fur_layer_a & coat_fur_strands
    if (
      primarySkeleton &&
      coatSkinnedMeshes.length > 0 &&
      extraScenes?.furMaskTex &&
      extraScenes?.furStrandsTex
    ) {
      const baseCoat = coatSkinnedMeshes[0];
      const baseMat = (
        Array.isArray(baseCoat.material) ? baseCoat.material[0] : baseCoat.material
      ) as THREE.MeshPhysicalMaterial | undefined;
      if (baseMat && baseCoat.geometry?.attributes?.uv) {
        const attachTarget = rigRoot ?? baseCoat.parent ?? rawScene;
        const furLayers = [
          { layer: 0.28, offset: 0.009 },
          { layer: 0.56, offset: 0.018 },
          { layer: 0.84, offset: 0.027 },
        ];
        for (let i = 0; i < furLayers.length; i++) {
          const spec = furLayers[i];
          const shellMat = new THREE.MeshPhysicalMaterial({
            name: `fur_shell_${i}`,
            color: baseMat.color.clone(),
            map: baseMat.map ?? null,
            roughness: 0.92,
            metalness: 0.0,
            sheen: 0.92,
            sheenRoughness: 0.44,
            sheenColor: new THREE.Color(0xfff5e6),
            transparent: true,
            opacity: 0.72,
            depthWrite: false,
            envMapIntensity: 0.55,
          });
          shellMat.userData = { isMultiToneVertexFur: true };
          attachFurShellShader(shellMat, {
            furMaskTex: extraScenes.furMaskTex,
            furStrandsTex: extraScenes.furStrandsTex,
            offset: spec.offset,
            layer: spec.layer,
          });

          const shellMesh = new THREE.SkinnedMesh(baseCoat.geometry, shellMat);
          shellMesh.name = `fur_shell_${i}`;
          shellMesh.position.copy(baseCoat.position);
          shellMesh.quaternion.copy(baseCoat.quaternion);
          shellMesh.scale.copy(baseCoat.scale);
          shellMesh.castShadow = false;
          shellMesh.receiveShadow = false;
          shellMesh.frustumCulled = false;
          shellMesh.renderOrder = i + 1;
          shellMesh.userData = { isCustomFurShell: true };
          attachTarget.add(shellMesh);
          shellMesh.bind(primarySkeleton, baseCoat.bindMatrix.clone());
        }
      }
    }

    this.cache.set(animal, {
      template: wrapper,
      animations,
      fit,
      hasSkeleton,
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
          std.map?.dispose();
          std.normalMap?.dispose();
          std.roughnessMap?.dispose();
          std.metalnessMap?.dispose();
          std.emissiveMap?.dispose();
          std.aoMap?.dispose();
          mat.dispose();
        }
      }
    });
    for (const sk of skeletons) {
      sk.dispose();
    }
  }
}
