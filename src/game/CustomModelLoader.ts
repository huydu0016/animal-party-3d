import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { ANIMAL_IDS } from '../../shared/constants';
import type { AnimalId } from '../../shared/types';

interface CachedCustomModel {
  template: THREE.Group;
  animations: THREE.AnimationClip[];
}

export interface CustomModelInstance {
  group: THREE.Object3D;
  mixer: THREE.AnimationMixer | null;
}

/**
 * Loads optional .glb / .gltf animal models from /models/manifest.json or local user Files,
 * normalizes scale/alignment for AnimalRig bodyPivot, and clones cleanly via SkeletonUtils.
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
    return { group, mixer };
  }

  public dispose(): void {
    for (const cached of this.cache.values()) {
      this.disposeTemplate(cached.template);
    }
    this.cache.clear();
  }

  private registerParsedGltf(
    animal: AnimalId,
    rawScene: THREE.Object3D,
    animations: THREE.AnimationClip[]
  ): void {
    this.clearCustomModel(animal);

    rawScene.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
      }
    });

    const wrapper = new THREE.Group();
    wrapper.add(rawScene);

    rawScene.updateMatrixWorld(true);
    const rawBox = new THREE.Box3().setFromObject(rawScene);
    const rawSize = rawBox.getSize(new THREE.Vector3());
    if (rawSize.y > 0.001) {
      let scale = 1.12 / rawSize.y;
      const maxHorizontal = Math.max(rawSize.x, rawSize.z);
      if (maxHorizontal * scale > 1.7) {
        scale = 1.7 / maxHorizontal;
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

    this.cache.set(animal, {
      template: wrapper,
      animations,
    });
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
          mat.dispose();
        }
      }
    });
  }
}
