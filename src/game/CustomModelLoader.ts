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

function tagSharedGlbTexture(tex: THREE.Texture | null | undefined, isSrgb: boolean): void {
  if (!tex) return;
  if (isSrgb) {
    tex.colorSpace = THREE.SRGBColorSpace;
  } else {
    tex.colorSpace = THREE.NoColorSpace;
  }
  tex.userData = { ...(tex.userData ?? {}), sharedCustomGlb: true };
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
        obj.geometry.userData = { ...(obj.geometry.userData ?? {}), sharedCustomGlb: true };
      }

      const origList = Array.isArray(obj.material) ? obj.material : [obj.material];
      const upgradedList: THREE.Material[] = [];
      let meshHasEyeMat = false;

      for (const orig of origList) {
        if (!orig) continue;
        const std = orig as THREE.MeshStandardMaterial;
        const origRough = typeof std.roughness === 'number' ? std.roughness : 0.76;
        const origMetal = typeof std.metalness === 'number' ? std.metalness : 0.02;

        tagSharedGlbTexture(std.map, true);
        tagSharedGlbTexture(std.emissiveMap, true);
        tagSharedGlbTexture(std.normalMap, false);
        tagSharedGlbTexture(std.roughnessMap, false);
        tagSharedGlbTexture(std.metalnessMap, false);
        tagSharedGlbTexture(std.aoMap, false);

        const isGlossyEye =
          origRough <= 0.25 ||
          /eye|pupil|cornea|iris/i.test(obj.name) ||
          /eye|pupil|cornea|iris/i.test(std.name ?? '');

        if (isGlossyEye) {
          meshHasEyeMat = true;
        }

        const phys = new THREE.MeshPhysicalMaterial({
          name: std.name ?? '',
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
          side: std.side ?? THREE.FrontSide,
          roughness: isGlossyEye ? Math.min(origRough, 0.22) : Math.max(origRough, 0.62),
          metalness: isGlossyEye ? Math.min(origMetal, 0.08) : Math.min(origMetal, 0.08),
          envMapIntensity: isGlossyEye ? 1.08 : 0.72,
          clearcoat: isGlossyEye ? 0.92 : 0.0,
          clearcoatRoughness: isGlossyEye ? 0.06 : 0.35,
          sheen: isGlossyEye ? 0.0 : 0.42,
          sheenRoughness: 0.52,
          sheenColor: new THREE.Color(0xfff7ea),
        });

        if (isGlossyEye) {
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

    // Measure upper head slice & torso back slice from actual normalized vertices
    const headCutY = normBox.min.y + height * 0.65;
    const torsoLowY = normBox.min.y + height * 0.36;
    const torsoHighY = normBox.min.y + height * 0.62;
    let hMinX = Infinity;
    let hMaxX = -Infinity;
    let hMinZ = Infinity;
    let hMaxZ = -Infinity;
    let tMinZ = Infinity;
    const tmp = new THREE.Vector3();

    wrapper.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh) || !obj.geometry?.attributes?.position) return;
      const pos = obj.geometry.attributes.position;
      const step = Math.max(1, Math.floor(pos.count / 1200));
      for (let i = 0; i < pos.count; i += step) {
        tmp.fromBufferAttribute(pos, i).applyMatrix4(obj.matrixWorld);
        if (tmp.y >= headCutY) {
          if (tmp.x < hMinX) hMinX = tmp.x;
          if (tmp.x > hMaxX) hMaxX = tmp.x;
          if (tmp.z < hMinZ) hMinZ = tmp.z;
          if (tmp.z > hMaxZ) hMaxZ = tmp.z;
        }
        if (tmp.y >= torsoLowY && tmp.y <= torsoHighY && Math.abs(tmp.x) < 0.22) {
          if (tmp.z < tMinZ) tMinZ = tmp.z;
        }
      }
    });

    const headHalfW = Number.isFinite(hMaxX) ? Math.max(0.16, (hMaxX - hMinX) * 0.5) : 0.24;
    const headCenterZ = Number.isFinite(hMaxZ) ? (hMinZ + hMaxZ) * 0.35 : 0.04;
    const backZ = Number.isFinite(tMinZ) ? THREE.MathUtils.clamp(tMinZ + 0.03, -0.32, -0.12) : -0.2;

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

    const crownY =
      eyeMeshes.length > 0
        ? Math.min(topY - 0.02, eyeY + 0.125)
        : topY - 0.06;

    const headScale = THREE.MathUtils.clamp(headHalfW / 0.33, 0.66, 0.9);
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
