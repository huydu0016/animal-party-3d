import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { makePbrMaterial, tagSharedPbr } from './PbrAssetLibrary';

export type StudioPrimitiveKey =
  | 'prim_box'
  | 'prim_cylinder'
  | 'prim_icosahedron'
  | 'shader_capsule_bevel'
  | 'shader_geosphere';

const PRIMITIVE_URLS: Record<StudioPrimitiveKey, string> = {
  prim_box: '/models/primitives/prim_box.glb',
  prim_cylinder: '/models/primitives/prim_cylinder.glb',
  prim_icosahedron: '/models/primitives/prim_icosahedron_smooth.glb',
  shader_capsule_bevel: '/models/primitives/shader_capsule_bevel.glb',
  shader_geosphere: '/models/primitives/shader_geosphere_a.glb',
};

const STUDIO_BACKDROP_URL = '/models/studio/stage_backdrop.glb';
const STUDIO_ALPHA_MASK_URL = '/models/studio/stage_alpha_mask.png';
const STUDIO_SPOT_FALLOFF_URL = '/models/studio/spot_falloff.png';
const STUDIO_DITHER_NOISE_URL = '/models/studio/dither_noise.png';
const STUDIO_ENV_PROBE_URL = '/models/studio/env_probe.png';

const gltfLoader = new GLTFLoader();
const textureLoader = new THREE.TextureLoader();
const cachedGeos = new Map<string, THREE.BufferGeometry>();
const fallbackPrimitiveGeos = new Map<StudioPrimitiveKey, THREE.BufferGeometry>();
const cachedTextures = new Map<string, THREE.Texture>();
const cachedMarqueeTextures = new Map<string, THREE.CanvasTexture>();
let fallbackCycloramaGeo: THREE.BufferGeometry | null = null;
let cachedMarqueeFaceGeo: THREE.BufferGeometry | null = null;
let cachedSpotPoolGeo: THREE.BufferGeometry | null = null;
let cachedEnvProbeImage: HTMLImageElement | null = null;
let preloadPromise: Promise<void> | null = null;
let preloadDone = false;
const readyCallbacks: Array<() => void> = [];

function tagSharedGeo(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  geo.userData = { ...(geo.userData ?? {}), sharedPbr: true };
  return geo;
}

async function fetchGlbFirstGeometry(url: string): Promise<THREE.BufferGeometry | null> {
  if (typeof fetch === 'undefined') return null;
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const buffer = await res.arrayBuffer();
    const gltf = await gltfLoader.parseAsync(buffer, '');
    let found: THREE.BufferGeometry | null = null;
    gltf.scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        if (!found && obj.geometry) {
          found = obj.geometry;
        } else if (obj.geometry && obj.geometry !== found) {
          obj.geometry.dispose();
        }
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) m?.dispose();
      }
    });
    return found ? tagSharedGeo(found) : null;
  } catch {
    return null;
  }
}

function loadTextureSafe(
  url: string,
  opts: {
    isSrgb?: boolean;
    repeatX?: number;
    repeatY?: number;
    extractAlphaToGray?: boolean;
  } = {}
): Promise<THREE.Texture | null> {
  if (typeof document === 'undefined') return Promise.resolve(null);
  const existing = cachedTextures.get(url);
  if (existing) return Promise.resolve(existing);

  if (opts.extractAlphaToGray) {
    return loadImageSafe(url).then((img) => {
      if (!img) return null;
      const canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      ctx.drawImage(img, 0, 0);
      const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const d = imgData.data;

      // stage_alpha_mask.png stores a radial mask in the RGBA alpha channel (R=G=B=0, A=0..255).
      // Detect alpha variation so RGBA alpha-only masks convert A -> grayscale for Three.js alphaMap
      // (which samples .g), while opaque RGB grayscale masks gracefully fall back to luminance.
      let minAlpha = 255;
      for (let i = 3; i < d.length; i += 4) {
        if (d[i] < minAlpha) {
          minAlpha = d[i];
          if (minAlpha === 0) break;
        }
      }
      const useAlphaChannel = minAlpha < 250;
      for (let i = 0; i < d.length; i += 4) {
        const g = useAlphaChannel
          ? d[i + 3]
          : Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
        d[i] = g;
        d[i + 1] = g;
        d[i + 2] = g;
        d[i + 3] = 255;
      }
      ctx.putImageData(imgData, 0, 0);
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.NoColorSpace;
      tex.wrapS = THREE.ClampToEdgeWrapping;
      tex.wrapT = THREE.ClampToEdgeWrapping;
      tex.flipY = false;
      tex.needsUpdate = true;
      tagSharedPbr(tex);
      cachedTextures.set(url, tex);
      return tex;
    });
  }

  return new Promise((resolve) => {
    textureLoader.load(
      url,
      (tex) => {
        tex.colorSpace = opts.isSrgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        if ((opts.repeatX ?? 1) > 1 || (opts.repeatY ?? 1) > 1) {
          tex.wrapS = THREE.RepeatWrapping;
          tex.wrapT = THREE.RepeatWrapping;
          tex.repeat.set(opts.repeatX ?? 1, opts.repeatY ?? 1);
        }
        tex.anisotropy = 4;
        tagSharedPbr(tex);
        cachedTextures.set(url, tex);
        resolve(tex);
      },
      undefined,
      () => resolve(null)
    );
  });
}

function loadImageSafe(url: string): Promise<HTMLImageElement | null> {
  if (typeof Image === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

export function areStudioAssetsReady(): boolean {
  return preloadDone;
}

export function preloadStudioAssets(onReady?: () => void): Promise<void> {
  if (onReady && !preloadDone) {
    readyCallbacks.push(onReady);
  }
  if (preloadPromise) return preloadPromise;

  preloadPromise = (async () => {
    const jobs: Array<Promise<void>> = [];

    jobs.push(
      fetchGlbFirstGeometry(STUDIO_BACKDROP_URL).then((geo) => {
        if (geo) {
          geo.computeBoundingBox();
          cachedGeos.set(STUDIO_BACKDROP_URL, geo);
        }
      })
    );

    for (const [key, url] of Object.entries(PRIMITIVE_URLS)) {
      jobs.push(
        fetchGlbFirstGeometry(url).then((geo) => {
          if (geo) cachedGeos.set(key, geo);
        })
      );
    }

    jobs.push(
      loadTextureSafe(STUDIO_ALPHA_MASK_URL, { extractAlphaToGray: true }).then(() => undefined),
      loadTextureSafe(STUDIO_SPOT_FALLOFF_URL, { isSrgb: false }).then(() => undefined),
      loadTextureSafe(STUDIO_DITHER_NOISE_URL, {
        isSrgb: false,
        repeatX: 10,
        repeatY: 10,
      }).then(() => undefined),
      loadImageSafe(STUDIO_ENV_PROBE_URL).then((img) => {
        cachedEnvProbeImage = img;
      })
    );

    await Promise.all(jobs);
    preloadDone = true;

    const cbs = readyCallbacks.splice(0, readyCallbacks.length);
    for (const cb of cbs) {
      try {
        cb();
      } catch {
        // ignore listener failure
      }
    }
  })();

  return preloadPromise;
}

export function getStudioTexture(
  kind: 'alphaMask' | 'spotFalloff' | 'ditherNoise'
): THREE.Texture | null {
  const url =
    kind === 'alphaMask'
      ? STUDIO_ALPHA_MASK_URL
      : kind === 'spotFalloff'
      ? STUDIO_SPOT_FALLOFF_URL
      : STUDIO_DITHER_NOISE_URL;
  return cachedTextures.get(url) ?? null;
}

export function getStudioPrimitiveGeometry(key: StudioPrimitiveKey): THREE.BufferGeometry {
  const cached = cachedGeos.get(key);
  if (cached) return cached;

  const existingFallback = fallbackPrimitiveGeos.get(key);
  if (existingFallback) return existingFallback;

  let fallback: THREE.BufferGeometry;
  switch (key) {
    case 'prim_box':
      fallback = new THREE.BoxGeometry(1, 1, 1);
      break;
    case 'prim_cylinder':
      fallback = new THREE.CylinderGeometry(0.5, 0.5, 2, 16);
      break;
    case 'prim_icosahedron':
      fallback = new THREE.IcosahedronGeometry(1, 1);
      break;
    case 'shader_capsule_bevel':
      fallback = new THREE.CapsuleGeometry(1, 2, 6, 16);
      break;
    case 'shader_geosphere':
      fallback = new THREE.IcosahedronGeometry(1, 2);
      break;
  }
  tagSharedGeo(fallback);
  fallbackPrimitiveGeos.set(key, fallback);
  return fallback;
}

/**
 * Converts pack_02_studio_stage/textures/env_probe_b.png (6 vertical cubemap faces)
 * into a PMREM environment texture for glossy studio reflections.
 */
export function createStudioEnvFromProbe(
  renderer: THREE.WebGLRenderer
): THREE.WebGLRenderTarget | null {
  if (!cachedEnvProbeImage || typeof document === 'undefined') return null;
  try {
    const faceSize = cachedEnvProbeImage.width;
    if (faceSize <= 0 || cachedEnvProbeImage.height < faceSize * 6) return null;

    const faces: HTMLCanvasElement[] = [];
    for (let i = 0; i < 6; i++) {
      const c = document.createElement('canvas');
      c.width = faceSize;
      c.height = faceSize;
      const ctx = c.getContext('2d');
      if (!ctx) return null;
      ctx.drawImage(
        cachedEnvProbeImage,
        0,
        i * faceSize,
        faceSize,
        faceSize,
        0,
        0,
        faceSize,
        faceSize
      );
      faces.push(c);
    }

    const cubeTex = new THREE.CubeTexture(faces);
    cubeTex.colorSpace = THREE.SRGBColorSpace;
    cubeTex.needsUpdate = true;

    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileCubemapShader();
    const rt = pmrem.fromCubemap(cubeTex);
    cubeTex.dispose();
    pmrem.dispose();
    return rt;
  } catch {
    return null;
  }
}

/**
 * Builds the curved studio cyclorama floor+backdrop from pack_02_studio_stage/stage_backdrop_plane.glb
 * (with procedural curved cyclorama fallback while loading).
 */
export function createStudioCycloramaBackdrop(opts: {
  widthScale?: number;
  depthScale?: number;
  heightScale?: number;
  colorHex?: number;
  emissiveHex?: number;
  opacity?: number;
} = {}): THREE.Group {
  const group = new THREE.Group();
  const wScale = opts.widthScale ?? 0.24;
  const dScale = opts.depthScale ?? 0.26;
  const hScale = opts.heightScale ?? 0.26;

  const ditherTex = getStudioTexture('ditherNoise');
  const alphaMask = getStudioTexture('alphaMask');
  const backdropGeo = cachedGeos.get(STUDIO_BACKDROP_URL);
  const opacity = opts.opacity ?? 0.96;

  const mat = new THREE.MeshStandardMaterial({
    color: opts.colorHex ?? 0x1c253b,
    emissive: opts.emissiveHex ?? 0x0b1222,
    emissiveIntensity: 0.45,
    roughness: 0.78,
    metalness: 0.14,
    bumpMap: ditherTex ?? null,
    bumpScale: ditherTex ? 0.01 : 0,
    transparent: Boolean(alphaMask),
    depthWrite: !alphaMask,
    opacity,
    // stage_backdrop.glb is 100% front-facing (3584/3584 tris); keep DoubleSide only for curved cylinder fallback
    side: backdropGeo ? THREE.FrontSide : THREE.DoubleSide,
  });

  if (alphaMask) {
    mat.alphaMap = alphaMask;
  }
  mat.userData = {
    ...(mat.userData ?? {}),
    isStudioCyclorama: true,
    origAlphaMap: alphaMask ?? null,
    origBumpMap: ditherTex ?? null,
    origBumpScale: ditherTex ? 0.01 : 0,
    origOpacity: opacity,
  };

  if (backdropGeo) {
    const mesh = new THREE.Mesh(backdropGeo, mat);
    // stage_backdrop_plane.glb curves up at +Y_orig, which maps to -Z_world after -90 deg X rotation
    mesh.rotation.x = -Math.PI / 2;
    mesh.scale.set(wScale, dScale, hScale);
    mesh.receiveShadow = true;
    mesh.renderOrder = -1;
    group.add(mesh);
  } else {
    // Instant procedural cyclorama curve fallback (single cached shared geometry to prevent GPU leaks)
    if (!fallbackCycloramaGeo) {
      fallbackCycloramaGeo = tagSharedGeo(
        new THREE.CylinderGeometry(28, 28, 48, 24, 1, true, Math.PI * 0.7, Math.PI * 0.6)
      );
    }
    const cyc = new THREE.Mesh(fallbackCycloramaGeo, mat);
    cyc.rotation.z = Math.PI / 2;
    cyc.position.set(0, 12, -16);
    cyc.scale.set(hScale * 3.2, wScale * 3.8, dScale * 3.2);
    cyc.receiveShadow = true;
    cyc.renderOrder = -1;
    group.add(cyc);
  }

  return group;
}

export function createStudioSpotPool(
  radius: number,
  colorHex: number,
  opacity = 0.45
): THREE.Mesh {
  const spotTex = getStudioTexture('spotFalloff');
  if (!cachedSpotPoolGeo) {
    const geo = new THREE.CircleGeometry(1, 36);
    geo.rotateX(-Math.PI / 2);
    cachedSpotPoolGeo = tagSharedGeo(geo);
  }
  const mat = new THREE.MeshBasicMaterial({
    color: colorHex,
    map: spotTex ?? null,
    transparent: true,
    opacity,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(cachedSpotPoolGeo, mat);
  mesh.scale.set(radius, 1, radius);
  mesh.renderOrder = 2;
  return mesh;
}

export function createFluffyStudioMarqueeSign(
  title = 'FLUFFY BRAWL',
  subtitle = 'PHIM TRƯỜNG STUDIO'
): THREE.Group {
  const signGroup = new THREE.Group();

  const frameMat = makePbrMaterial('rivetedNavalSteel', {
    color: 0x1e293b,
    roughness: 0.34,
    metalness: 0.72,
  });
  const goldTrimMat = makePbrMaterial('brushedGoldMetal', {
    color: 0xfbbf24,
    roughness: 0.24,
    metalness: 0.85,
  });

  const frame = new THREE.Mesh(getStudioPrimitiveGeometry('prim_box'), frameMat);
  frame.scale.set(7.6, 1.85, 0.32);
  frame.castShadow = true;
  signGroup.add(frame);

  const trim = new THREE.Mesh(getStudioPrimitiveGeometry('prim_box'), goldTrimMat);
  trim.scale.set(7.8, 1.98, 0.22);
  signGroup.add(trim);

  if (typeof document !== 'undefined') {
    const cacheKey = `${title}\0${subtitle}`;
    let tex = cachedMarqueeTextures.get(cacheKey) ?? null;
    if (!tex) {
      const canvas = document.createElement('canvas');
      canvas.width = 1024;
      canvas.height = 256;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        const grad = ctx.createLinearGradient(0, 0, 1024, 256);
        grad.addColorStop(0, '#0f172a');
        grad.addColorStop(0.5, '#1e1b4b');
        grad.addColorStop(1, '#0f172a');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, 1024, 256);

        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 8;
        ctx.strokeRect(14, 14, 996, 228);

        ctx.font = '900 84px "Baloo 2", "Be Vietnam Pro", system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.shadowColor = 'rgba(56, 189, 248, 0.85)';
        ctx.shadowBlur = 22;
        ctx.fillStyle = '#fef08a';
        ctx.fillText(`🐾 ${title}`, 512, 104);

        ctx.shadowColor = 'rgba(251, 191, 36, 0.55)';
        ctx.shadowBlur = 12;
        ctx.font = '700 34px "Be Vietnam Pro", "Baloo 2", system-ui, sans-serif';
        ctx.fillStyle = '#7dd3fc';
        ctx.fillText(subtitle, 512, 186);

        tex = new THREE.CanvasTexture(canvas);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = 4;
        tagSharedPbr(tex);
        cachedMarqueeTextures.set(cacheKey, tex);
      }
    }
    if (tex) {
      if (!cachedMarqueeFaceGeo) {
        cachedMarqueeFaceGeo = tagSharedGeo(new THREE.PlaneGeometry(7.35, 1.65));
      }
      const faceMat = new THREE.MeshBasicMaterial({
        map: tex,
      });
      const face = new THREE.Mesh(cachedMarqueeFaceGeo, faceMat);
      face.position.z = 0.17;
      signGroup.add(face);
    }
  }

  return signGroup;
}
