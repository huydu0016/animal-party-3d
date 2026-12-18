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

interface CachedCustomModel {
  template: THREE.Group;
  animations: THREE.AnimationClip[];
  fit: CustomGlbFitMeta;
}

export interface CustomModelInstance {
  group: THREE.Object3D;
  mixer: THREE.AnimationMixer | null;
  fit: CustomGlbFitMeta;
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
 * Loads optional .glb / .gltf animal models from /models/manifest.json or local user Files,
 * normalizes scale/alignment for AnimalRig bodyPivot, tags shared template geometries & textures
 * with `sharedCustomGlb = true`, and clones materials per instance so fighter skins never leak.
 */
export class CustomModelLoader {
  private readonly loader = new GLTFLoader();
  private readonly cache = new Map<AnimalId, CachedCustomModel>();

  public async initFromManifest(): Promise<void> {
    if (typeof fetch === 'undefined') return;
    try {
      const res = await fetch('/models/manifest.json', { cache: 'no-cache' });
      if (!res.ok) return;
      const data = (await res.json()) as { models?: Partial<Record<AnimalId, string>> };
      if (!data || typeof data.models !== 'object' || !data.models) return;

      const jobs: Promise<void>[] = [];
      for (const animal of ANIMAL_IDS) {
        const url = data.models[animal];
        if (typeof url === 'string' && url.trim().length > 0) {
          jobs.push(this.loadFromUrl(animal, url.trim()));
        }
      }
      await Promise.all(jobs);
    } catch {
      // Manifest absent or invalid: silently keep procedural plushies
    }
  }

  public async loadFromUrl(animal: AnimalId, url: string): Promise<void> {
    try {
      const res = await fetch(url);
      if (!res.ok) return;
      const buffer = await res.arrayBuffer();
      const gltf = await this.loader.parseAsync(buffer, this.baseDir(url));
      this.registerParsedGltf(animal, gltf.scene, gltf.animations ?? []);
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

    // Clone materials per fighter instance so Skins & chillProgress frost tints never cross-contaminate,
    // while preserving shared geometry & embedded texture references (`userData.sharedCustomGlb = true`).
    group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
        if (Array.isArray(obj.material)) {
          obj.material = obj.material.map((mat) => {
            const cloned = mat.clone();
            cloned.userData = { ...(mat.userData ?? {}) };
            return cloned;
          });
        } else if (obj.material) {
          const cloned = obj.material.clone();
          cloned.userData = { ...(obj.material.userData ?? {}) };
          obj.material = cloned;
        }
      }
    });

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
    return { group, mixer, fit: { ...cached.fit } };
  }

  public dispose(): void {
    for (const cached of this.cache.values()) {
      this.disposeTemplate(cached.template);
    }
    this.cache.clear();
  }

  public registerParsedGltf(
    animal: AnimalId,
    rawScene: THREE.Object3D,
    animations: THREE.AnimationClip[] = []
  ): void {
    this.clearCustomModel(animal);

    const eyeMeshes: THREE.Mesh[] = [];

    rawScene.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      obj.castShadow = true;
      obj.receiveShadow = true;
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
          origRough <= 0.25 ||
          /^(Corgi7|Croc8|Croc10|Dino0|Otter4|Golden7|Husky8)$/i.test(meshName) ||
          /^(Corgi7|Croc8|Croc10|Dino0|Otter4|Golden7|Husky8)$/i.test(matName) ||
          /eye|pupil|cornea|iris/i.test(meshName) ||
          /eye|pupil|cornea|iris/i.test(matName);

        const isPlushNose =
          !isGlossyEye &&
          (/^(Corgi6|Otter3|Golden6|Husky7)$/i.test(meshName) ||
            /^(Corgi6|Otter3|Golden6|Husky7)$/i.test(matName) ||
            /nose|nostril/i.test(meshName) ||
            /nose|nostril/i.test(matName));

        const isClawOrTooth =
          !isGlossyEye &&
          !isPlushNose &&
          (/^(Croc2|Croc3|Croc5|Dino3|Dino4|Dino5)$/i.test(meshName) ||
            /^(Croc2|Croc3|Croc5|Dino3|Dino4|Dino5)$/i.test(matName) ||
            /tooth|teeth|claw|fang/i.test(meshName) ||
            /tooth|teeth|claw|fang/i.test(matName));

        const isCollarHardware =
          !isGlossyEye &&
          !isPlushNose &&
          !isClawOrTooth &&
          (isBuiltInCollarMesh || /collar|tag|medal|pendant/i.test(matName));

        const isMetalCollarCharm =
          isCollarHardware && /^(Corgi3|Corgi4|Golden4|Golden5)$/i.test(meshName || matName);

        if (isGlossyEye) {
          meshHasEyeMat = true;
        }

        let roughness = Math.max(origRough, 0.84);
        let metalness = 0.0;
        let envMapIntensity = 0.62;
        let clearcoat = 0.0;
        let clearcoatRoughness = 0.35;
        let sheen = 0.76;
        let sheenRoughness = 0.38;
        let ior = 1.5;
        let reflectivity = 0.5;
        let side: THREE.Side = std.side ?? THREE.FrontSide;

        if (isGlossyEye) {
          // Rich wet-glass Pixar acrylic eye finish (roughness <= 0.08, crisp clearcoat catchlight)
          roughness = Math.min(origRough, 0.045);
          metalness = Math.min(origMetal, 0.03);
          ior = 1.54;
          reflectivity = 0.96;
          envMapIntensity = 1.42;
          clearcoat = 1.0;
          clearcoatRoughness = 0.02;
          sheen = 0.0;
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
          // Clean satin collar strap & brushed charm tag (DoubleSide prevents minor inward-wound tag facets)
          roughness = isMetalCollarCharm ? 0.38 : 0.56;
          metalness = isMetalCollarCharm ? 0.36 : Math.min(origMetal, 0.06);
          envMapIntensity = isMetalCollarCharm ? 0.88 : 0.7;
          clearcoat = isMetalCollarCharm ? 0.36 : 0.08;
          clearcoatRoughness = 0.24;
          sheen = isMetalCollarCharm ? 0.12 : 0.32;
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
          emissive: std.emissive ? std.emissive.clone() : new THREE.Color(0x000000),
          emissiveMap: std.emissiveMap ?? null,
          emissiveIntensity: typeof std.emissiveIntensity === 'number' ? std.emissiveIntensity : 1,
          vertexColors: Boolean(std.vertexColors),
          transparent: Boolean(std.transparent),
          opacity: typeof std.opacity === 'number' ? std.opacity : 1,
          alphaTest: typeof std.alphaTest === 'number' ? std.alphaTest : 0,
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

        if (isGlossyEye || isPlushNose || isClawOrTooth || isCollarHardware) {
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
        eyeMeshes.push(obj);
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

    this.cache.set(animal, {
      template: wrapper,
      animations,
      fit,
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
    root.traverse((obj) => {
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
  }
}
