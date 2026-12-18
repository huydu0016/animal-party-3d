import * as THREE from 'three';
import { enableShadows, makePbrMaterial, tagSharedPbr } from './PbrAssetLibrary';

export interface XmasBulbTag {
  phase: number;
  baseIntensity: number;
}

export interface XmasFlameTag {
  phase: number;
  baseY: number;
  baseScaleY: number;
}

export interface XmasEmberTag {
  phase: number;
  baseX: number;
  baseY: number;
  baseZ: number;
  rise: number;
  sway: number;
  speed: number;
  baseScale: number;
}

interface CachedBulbRef {
  mat: THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial;
  phase: number;
  baseIntensity: number;
}

interface CachedFlameRef {
  mesh: THREE.Mesh;
  phase: number;
  baseY: number;
  baseScaleY: number;
}

interface CachedEmberRef {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial | THREE.MeshStandardMaterial;
  tag: XmasEmberTag;
}

interface XmasAnimCache {
  bulbs: CachedBulbRef[];
  flames: CachedFlameRef[];
  embers: CachedEmberRef[];
  childCount: number;
  firstChild: THREE.Object3D | null;
  lastChild: THREE.Object3D | null;
}

const sharedTextureCache = new Map<string, THREE.Texture>();

function getOrCreateSharedCanvasTexture(
  cacheKey: string,
  size: number,
  paint: (ctx: CanvasRenderingContext2D, s: number) => void,
  repeatX = 1,
  repeatY = 1
): THREE.Texture {
  const fullKey = `${cacheKey}:${repeatX.toFixed(2)}:${repeatY.toFixed(2)}`;
  const cached = sharedTextureCache.get(fullKey);
  if (cached) return cached;

  const baseKey = `${cacheKey}:base`;
  let baseTex = sharedTextureCache.get(baseKey);
  if (!baseTex) {
    if (typeof document !== 'undefined') {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          paint(ctx, size);
          const tex = new THREE.CanvasTexture(canvas);
          tex.colorSpace = THREE.SRGBColorSpace;
          tex.wrapS = THREE.RepeatWrapping;
          tex.wrapT = THREE.RepeatWrapping;
          tex.needsUpdate = true;
          baseTex = tagSharedPbr(tex);
        }
      } catch {
        // Fallback handled below
      }
    }
    if (!baseTex) {
      const data = new Uint8Array([255, 250, 246, 255, 210, 32, 48, 255, 210, 32, 48, 255, 255, 250, 246, 255]);
      const fallback = new THREE.DataTexture(data, 2, 2, THREE.RGBAFormat);
      fallback.colorSpace = THREE.SRGBColorSpace;
      fallback.wrapS = THREE.RepeatWrapping;
      fallback.wrapT = THREE.RepeatWrapping;
      fallback.needsUpdate = true;
      baseTex = tagSharedPbr(fallback);
    }
    sharedTextureCache.set(baseKey, baseTex);
  }

  if (Math.abs(repeatX - 1) < 1e-4 && Math.abs(repeatY - 1) < 1e-4) {
    return baseTex;
  }

  const clone = baseTex.clone();
  clone.repeat.set(repeatX, repeatY);
  clone.needsUpdate = true;
  tagSharedPbr(clone);
  sharedTextureCache.set(fullKey, clone);
  return clone;
}

function getCandyCaneTexture(repeatX = 1, repeatY = 5): THREE.Texture {
  return getOrCreateSharedCanvasTexture(
    'xmas-candy-cane',
    256,
    (ctx, s) => {
      ctx.fillStyle = '#fffaf6';
      ctx.fillRect(0, 0, s, s);
      // Periodic diagonal peppermint stripes
      for (let k = -4; k <= 6; k++) {
        const y0 = k * (s / 2);
        ctx.strokeStyle = '#d81b2f';
        ctx.lineWidth = s * 0.16;
        ctx.beginPath();
        ctx.moveTo(0, y0);
        ctx.lineTo(s, y0 + s);
        ctx.stroke();

        ctx.strokeStyle = '#ef5365';
        ctx.lineWidth = s * 0.032;
        ctx.beginPath();
        ctx.moveTo(0, y0 + s * 0.09);
        ctx.lineTo(s, y0 + s + s * 0.09);
        ctx.stroke();
      }
    },
    repeatX,
    repeatY
  );
}

function getGiftPatternTexture(style: 'striped' | 'polka'): THREE.Texture {
  return getOrCreateSharedCanvasTexture(
    `xmas-gift-${style}`,
    256,
    (ctx, s) => {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, s, s);
      if (style === 'striped') {
        for (let k = -2; k < 10; k++) {
          const x = k * (s / 4);
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
          ctx.lineWidth = 18;
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x + s, s);
          ctx.stroke();
          ctx.strokeStyle = 'rgba(180, 190, 205, 0.42)';
          ctx.lineWidth = 14;
          ctx.beginPath();
          ctx.moveTo(x + s / 8, 0);
          ctx.lineTo(x + s / 8 + s, s);
          ctx.stroke();
        }
      } else {
        // Subtle metallic polka dots over white base for clean color tinting
        ctx.fillStyle = 'rgba(220, 224, 232, 0.72)';
        const step = s / 4;
        for (let r = 0; r < 4; r++) {
          for (let c = 0; c < 4; c++) {
            const ox = (r % 2) * (step * 0.5);
            for (const wrap of [-s, 0, s]) {
              ctx.beginPath();
              ctx.arc(c * step + ox + step * 0.25 + wrap, r * step + step * 0.5, 13, 0, Math.PI * 2);
              ctx.fill();
            }
          }
        }
      }
    },
    1,
    1
  );
}

function getCocoaMenuTexture(): THREE.Texture {
  return getOrCreateSharedCanvasTexture('xmas-cocoa-menu', 256, (ctx, s) => {
    ctx.fillStyle = '#1f2b27';
    ctx.fillRect(0, 0, s, s);
    ctx.strokeStyle = '#d49a48';
    ctx.lineWidth = 12;
    ctx.strokeRect(10, 10, s - 20, s - 20);
    ctx.fillStyle = '#ffe9bd';
    ctx.font = 'bold 34px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('HOT COCOA', s / 2, 76);
    ctx.fillStyle = '#ff9868';
    ctx.font = 'bold 24px sans-serif';
    ctx.fillText('& MARSHMALLOW', s / 2, 122);
    ctx.fillStyle = '#bde8ff';
    ctx.font = 'bold 28px sans-serif';
    ctx.fillText('* COZY WARM *', s / 2, 178);
  });
}

function createStarShape(outerR = 0.22, innerR = 0.092, points = 5): THREE.Shape {
  const shape = new THREE.Shape();
  const total = points * 2;
  for (let i = 0; i < total; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const ang = (i / total) * Math.PI * 2 + Math.PI / 2;
    const x = Math.cos(ang) * r;
    const y = Math.sin(ang) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  return shape;
}

function buildBowGroup(ribbonColorHex: number, scale = 1, useVelvet = false): THREE.Group {
  const bow = new THREE.Group();
  const mat = useVelvet
    ? makePbrMaterial('redVelvetPlush', { color: ribbonColorHex, roughness: 0.72 })
    : new THREE.MeshPhysicalMaterial({
        color: ribbonColorHex,
        roughness: 0.34,
        metalness: 0.16,
        clearcoat: 0.45,
        clearcoatRoughness: 0.25,
      });

  const loopGeo = new THREE.TorusGeometry(0.11 * scale, 0.032 * scale, 8, 16);
  const loopConfigs: Array<[number, number, number]> = [
    [0.09 * scale, 0.35, 0.25],
    [-0.09 * scale, -0.35, -0.25],
    [0.075 * scale, 0.55, -0.35],
    [-0.075 * scale, -0.55, 0.35],
  ];
  for (const [lx, rz, ry] of loopConfigs) {
    const loop = new THREE.Mesh(loopGeo, mat);
    loop.position.set(lx, 0.025 * scale, 0);
    loop.rotation.set(0.32, ry, rz);
    loop.scale.set(1.15, 0.75, 0.65);
    bow.add(loop);
  }

  const knot = new THREE.Mesh(new THREE.SphereGeometry(0.044 * scale, 10, 8), mat);
  knot.scale.set(1.1, 0.9, 1.0);
  bow.add(knot);

  const tailGeo = new THREE.BoxGeometry(0.046 * scale, 0.19 * scale, 0.014 * scale);
  for (const side of [-1, 1]) {
    const tail = new THREE.Mesh(tailGeo, mat);
    tail.position.set(side * 0.055 * scale, -0.095 * scale, 0.015 * scale);
    tail.rotation.set(-0.18, side * 0.22, -side * 0.28);
    bow.add(tail);
  }
  return bow;
}

function makeBulbMesh(
  radius: number,
  colorHex: number,
  phase: number,
  baseIntensity = 1.32,
  teardrop = true
): THREE.Mesh {
  const mat = new THREE.MeshStandardMaterial({
    color: colorHex,
    emissive: colorHex,
    emissiveIntensity: baseIntensity,
    roughness: 0.22,
    metalness: 0.05,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 8, 6), mat);
  if (teardrop) mesh.scale.set(0.85, 1.32, 0.85);
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  const tag: XmasBulbTag = { phase, baseIntensity };
  mesh.userData.xmasBulb = tag;
  mesh.userData.noSkin = true;
  return mesh;
}

function addHollyCluster(parent: THREE.Object3D, x: number, y: number, z: number, scale = 1): void {
  const leafMat = makePbrMaterial('pineNeedles', { color: 0x266c35, roughness: 0.56 });
  const berryMat = new THREE.MeshPhysicalMaterial({
    color: 0xd91c34,
    roughness: 0.18,
    metalness: 0.04,
    clearcoat: 0.85,
  });
  const leafGeo = new THREE.SphereGeometry(0.055 * scale, 7, 5);
  for (const ang of [-0.55, 0.55]) {
    const leaf = new THREE.Mesh(leafGeo, leafMat);
    leaf.position.set(x + Math.sin(ang) * 0.045 * scale, y, z);
    leaf.rotation.z = ang;
    leaf.scale.set(1.5, 0.65, 0.28);
    parent.add(leaf);
  }
  const berryGeo = new THREE.SphereGeometry(0.025 * scale, 7, 6);
  const offsets: Array<[number, number, number]> = [
    [0, 0.014, 0.02],
    [-0.022, -0.012, 0.018],
    [0.022, -0.012, 0.018],
  ];
  for (const [bx, by, bz] of offsets) {
    const berry = new THREE.Mesh(berryGeo, berryMat);
    berry.position.set(x + bx * scale, y + by * scale, z + bz * scale);
    parent.add(berry);
  }
}

/**
 * 1. Sculpted multi-tiered Christmas Tree with snow-dusted boughs, helical gold tinsel,
 * glossy baubles, twinkling warm fairy lights, golden star topper & optional gift ring.
 */
export function createChristmasTree(
  scale = 1,
  options?: { lit?: boolean; gifts?: boolean; snowDusted?: boolean }
): THREE.Group {
  const lit = options?.lit ?? true;
  const gifts = options?.gifts ?? true;
  const snowDusted = options?.snowDusted ?? true;
  const root = new THREE.Group();
  root.name = 'ChristmasTree';

  // Wooden tub planter + brass hoops + bark trunk
  const oakMat = makePbrMaterial('agedOakPlanks', { repeatX: 2, repeatY: 1 });
  const goldMat = makePbrMaterial('brushedGoldMetal', { color: 0xf4c542 });
  const redVelvet = makePbrMaterial('redVelvetPlush', { color: 0xb61728 });

  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.36, 0.48, 14), oakMat);
  pot.position.y = 0.24;
  root.add(pot);

  const potTrim = new THREE.Mesh(new THREE.TorusGeometry(0.44, 0.032, 6, 16), goldMat);
  potTrim.rotation.x = Math.PI / 2;
  potTrim.position.y = 0.42;
  root.add(potTrim);

  const clothCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.56, 0.14, 14), redVelvet);
  clothCollar.position.y = 0.48;
  root.add(clothCollar);

  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 1.35, 10), oakMat);
  trunk.position.y = 0.92;
  root.add(trunk);

  // 5 staggered evergreen pine-bough tiers
  const pineMat = makePbrMaterial('pineNeedles', { repeatX: 2.5, repeatY: 1.5 });
  const snowMat = makePbrMaterial('snowDriftFrost', { repeatX: 2, repeatY: 1 });

  const tiers = [
    { y: 1.25, r: 1.28, h: 1.1 },
    { y: 1.92, r: 1.04, h: 0.98 },
    { y: 2.52, r: 0.82, h: 0.86 },
    { y: 3.05, r: 0.6, h: 0.74 },
    { y: 3.5, r: 0.38, h: 0.62 },
  ];

  tiers.forEach((t, idx) => {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(t.r, t.h, 12, 1), pineMat);
    cone.position.y = t.y;
    cone.rotation.y = idx * 0.42;
    root.add(cone);

    if (snowDusted) {
      const snowRim = new THREE.Mesh(new THREE.TorusGeometry(t.r * 0.94, 0.055, 6, 14), snowMat);
      snowRim.rotation.x = Math.PI / 2;
      snowRim.position.y = t.y - t.h * 0.45;
      snowRim.scale.set(1, 1, 0.65);
      root.add(snowRim);
    }
  });

  // Helical golden tinsel garland
  const garlandPts: THREE.Vector3[] = [];
  const garlandSteps = 44;
  for (let i = 0; i <= garlandSteps; i++) {
    const u = i / garlandSteps;
    const y = 0.86 + u * 2.75;
    const rad = THREE.MathUtils.lerp(1.22, 0.24, u);
    const ang = u * Math.PI * 6.5;
    garlandPts.push(new THREE.Vector3(Math.cos(ang) * rad, y, Math.sin(ang) * rad));
  }
  const garlandCurve = new THREE.CatmullRomCurve3(garlandPts);
  const garlandMesh = new THREE.Mesh(new THREE.TubeGeometry(garlandCurve, 44, 0.028, 6, false), goldMat);
  root.add(garlandMesh);

  // Glossy metallic baubles with brass caps
  const baubleColors = [0xd92338, 0xf2be38, 0x1e9b5c, 0x2d7ef7, 0xe879a8];
  const baubleMats = baubleColors.map(
    (c) =>
      new THREE.MeshPhysicalMaterial({
        color: c,
        roughness: 0.16,
        metalness: 0.65,
        clearcoat: 0.88,
        clearcoatRoughness: 0.1,
      })
  );
  const baubleGeo = new THREE.SphereGeometry(0.088, 10, 8);
  const capGeo = new THREE.CylinderGeometry(0.026, 0.026, 0.032, 6);

  let bIdx = 0;
  tiers.forEach((t, tIdx) => {
    const count = tIdx < 2 ? 6 : tIdx < 4 ? 4 : 2;
    for (let k = 0; k < count; k++) {
      const ang = (k / count) * Math.PI * 2 + tIdx * 0.72;
      const rad = t.r * 0.86;
      const bx = Math.cos(ang) * rad;
      const bz = Math.sin(ang) * rad;
      const by = t.y - t.h * 0.34;
      const orb = new THREE.Mesh(baubleGeo, baubleMats[bIdx % baubleMats.length]);
      orb.position.set(bx, by, bz);
      root.add(orb);
      const cap = new THREE.Mesh(capGeo, goldMat);
      cap.position.set(bx, by + 0.09, bz);
      root.add(cap);
      bIdx++;
    }
  });

  // Twinkling warm fairy bulbs spiraling around boughs
  if (lit) {
    const bulbPalette = [0xffcf70, 0xff9f45, 0xffe4a1, 0xff7062];
    const bulbCount = 16;
    for (let i = 0; i < bulbCount; i++) {
      const u = (i + 0.5) / bulbCount;
      const y = 0.92 + u * 2.66;
      const rad = THREE.MathUtils.lerp(1.24, 0.27, u);
      const ang = u * Math.PI * 6.5 + 0.45;
      const bulb = makeBulbMesh(0.042, bulbPalette[i % bulbPalette.length], i * 0.9, 1.32, true);
      bulb.position.set(Math.cos(ang) * rad, y, Math.sin(ang) * rad);
      root.add(bulb);
    }
  }

  // Sculpted 5-point Golden Star topper
  const starGeo = new THREE.ExtrudeGeometry(createStarShape(0.24, 0.1, 5), {
    depth: 0.06,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.02,
    bevelSegments: 2,
  });
  starGeo.center();
  const starMat = new THREE.MeshStandardMaterial({
    color: 0xffd24a,
    emissive: 0xffb830,
    emissiveIntensity: lit ? 1.38 : 0.3,
    roughness: 0.2,
    metalness: 0.72,
  });
  const star = new THREE.Mesh(starGeo, starMat);
  star.position.y = 3.92;
  star.userData.noSkin = true;
  if (lit) {
    star.userData.xmasBulb = { phase: 0.4, baseIntensity: 1.38 } satisfies XmasBulbTag;
  }
  root.add(star);

  enableShadows(root, true, true);
  // Keep glowing fairy bulbs & glowing star shadow-free for clean performance
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh && obj.userData.xmasBulb) {
      obj.castShadow = false;
      obj.receiveShadow = false;
    }
  });

  if (gifts) {
    const giftSpecs: Array<{
      ang: number;
      dist: number;
      box: number;
      rib: number;
      sz: number;
      style: 'classic' | 'striped' | 'polka';
    }> = [
      { ang: 0.35, dist: 0.85, box: 0xd92638, rib: 0xf4c542, sz: 0.46, style: 'classic' },
      { ang: 1.9, dist: 0.92, box: 0x1e8f52, rib: 0xffe8a3, sz: 0.4, style: 'striped' },
      { ang: 3.45, dist: 0.88, box: 0x2a6fe8, rib: 0xffffff, sz: 0.44, style: 'polka' },
      { ang: 5.05, dist: 0.84, box: 0xeab308, rib: 0xc81d32, sz: 0.38, style: 'classic' },
    ];
    for (const gs of giftSpecs) {
      const gift = createGiftBox(gs.box, gs.rib, gs.sz, gs.style);
      gift.position.set(Math.cos(gs.ang) * gs.dist, 0, Math.sin(gs.ang) * gs.dist);
      gift.rotation.y = gs.ang + 0.4;
      root.add(gift);
    }
  }

  root.scale.setScalar(scale);
  return root;
}

/**
 * 2. Wrapped Gift Box with overhanging lid, foil wrap, cross ribbons & sculpted double bow.
 */
export function createGiftBox(
  boxColorHex: number,
  ribbonColorHex: number,
  size = 0.5,
  style: 'classic' | 'striped' | 'polka' = 'classic'
): THREE.Group {
  const root = new THREE.Group();
  root.name = 'ChristmasGiftBox';

  const bodyH = size * 0.82;
  const lidH = size * 0.22;

  const boxMat = makePbrMaterial('wrappingPaperFoil', {
    color: boxColorHex,
    ...(style !== 'classic' ? { map: getGiftPatternTexture(style) } : {}),
  });

  const body = new THREE.Mesh(new THREE.BoxGeometry(size, bodyH, size), boxMat);
  body.position.y = bodyH * 0.5;
  root.add(body);

  const lid = new THREE.Mesh(new THREE.BoxGeometry(size * 1.08, lidH, size * 1.08), boxMat);
  lid.position.y = bodyH - lidH * 0.25;
  root.add(lid);

  const ribbonMat = new THREE.MeshPhysicalMaterial({
    color: ribbonColorHex,
    roughness: 0.3,
    metalness: 0.22,
    clearcoat: 0.52,
    clearcoatRoughness: 0.22,
  });

  const ribW = size * 0.16;
  const ribA = new THREE.Mesh(new THREE.BoxGeometry(ribW, bodyH + lidH * 0.4, size * 1.095), ribbonMat);
  ribA.position.y = (bodyH + lidH * 0.4) * 0.5;
  root.add(ribA);

  const ribB = new THREE.Mesh(new THREE.BoxGeometry(size * 1.095, bodyH + lidH * 0.4, ribW), ribbonMat);
  ribB.position.y = (bodyH + lidH * 0.4) * 0.5;
  root.add(ribB);

  const bow = buildBowGroup(ribbonColorHex, size * 1.45, false);
  bow.position.y = bodyH + lidH * 0.28;
  root.add(bow);

  enableShadows(root, true, true);
  return root;
}

/**
 * 3. Cozy Snowman with 3 bumpy snow spheres, ribbed carrot nose, coal buttons,
 * striped knit scarf, forked oak twig arms + mittens & top hat / Santa hat.
 */
export function createCozySnowman(
  scale = 1,
  hatStyle: 'tophat' | 'santa' = 'tophat'
): THREE.Group {
  const root = new THREE.Group();
  root.name = 'CozySnowman';

  const snowMat = makePbrMaterial('snowDriftFrost', { repeatX: 2, repeatY: 2 });
  const coalMat = new THREE.MeshPhysicalMaterial({
    color: 0x1d2028,
    roughness: 0.25,
    metalness: 0.08,
    clearcoat: 0.5,
  });
  const carrotMat = new THREE.MeshStandardMaterial({ color: 0xf46d1b, roughness: 0.56 });
  const woolRed = makePbrMaterial('knitWoolFabric', { color: 0xc92032 });
  const woolCream = makePbrMaterial('knitWoolFabric', { color: 0xfff5e4 });
  const oakMat = makePbrMaterial('agedOakPlanks');

  const bottom = new THREE.Mesh(new THREE.SphereGeometry(0.58, 16, 12), snowMat);
  bottom.position.y = 0.52;
  bottom.scale.set(1.04, 0.9, 1.04);
  root.add(bottom);

  const torso = new THREE.Mesh(new THREE.SphereGeometry(0.42, 16, 12), snowMat);
  torso.position.y = 1.24;
  torso.scale.set(1.02, 0.92, 1.02);
  root.add(torso);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.3, 16, 12), snowMat);
  head.position.y = 1.82;
  root.add(head);

  // Coal buttons
  for (let i = 0; i < 3; i++) {
    const btn = new THREE.Mesh(new THREE.SphereGeometry(0.038, 8, 6), coalMat);
    btn.position.set(0, 1.06 + i * 0.16, 0.4 + (i === 1 ? 0.02 : 0));
    root.add(btn);
  }

  // Coal eyes + smiling pebble arc
  for (const sx of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.034, 8, 6), coalMat);
    eye.position.set(sx * 0.11, 1.88, 0.265);
    root.add(eye);
  }
  for (let i = -2; i <= 2; i++) {
    const pebble = new THREE.Mesh(new THREE.SphereGeometry(0.02, 6, 5), coalMat);
    pebble.position.set(i * 0.05, 1.72 + Math.abs(i) * 0.012, 0.275 - Math.abs(i) * 0.012);
    root.add(pebble);
  }

  // Tapered carrot nose
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.24, 9), carrotMat);
  nose.rotation.x = Math.PI / 2;
  nose.position.set(0, 1.8, 0.39);
  root.add(nose);

  // Knitted striped scarf + tails
  const scarfRing = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.068, 8, 16), woolRed);
  scarfRing.rotation.x = Math.PI / 2;
  scarfRing.position.y = 1.56;
  root.add(scarfRing);

  const scarfStripe = new THREE.Mesh(new THREE.TorusGeometry(0.295, 0.034, 6, 16), woolCream);
  scarfStripe.rotation.x = Math.PI / 2;
  scarfStripe.position.y = 1.56;
  root.add(scarfStripe);

  const tailMain = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.42, 0.045), woolRed);
  tailMain.position.set(0.16, 1.34, 0.31);
  tailMain.rotation.set(-0.22, 0, -0.18);
  root.add(tailMain);

  const tailTrim = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.08, 0.05), woolCream);
  tailTrim.position.set(0.19, 1.18, 0.34);
  tailTrim.rotation.set(-0.22, 0, -0.18);
  root.add(tailTrim);

  // Twig arms & cozy mittens
  for (const side of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.032, 0.56, 6), oakMat);
    arm.position.set(side * 0.52, 1.35, 0.04);
    arm.rotation.z = -side * 0.95;
    arm.rotation.x = -0.2;
    root.add(arm);

    const twig = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.018, 0.16, 5), oakMat);
    twig.position.set(side * 0.66, 1.48, 0.06);
    twig.rotation.z = -side * 0.35;
    root.add(twig);

    const mitten = new THREE.Mesh(new THREE.SphereGeometry(0.065, 8, 6), woolRed);
    mitten.position.set(side * 0.78, 1.48, 0.08);
    mitten.scale.set(1.2, 0.9, 0.9);
    root.add(mitten);
  }

  // Hat
  if (hatStyle === 'tophat') {
    const feltMat = new THREE.MeshStandardMaterial({ color: 0x22242c, roughness: 0.78 });
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.38, 0.035, 16), feltMat);
    brim.position.set(0, 2.08, 0);
    brim.rotation.z = 0.08;
    root.add(brim);

    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.22, 0.34, 16), feltMat);
    crown.position.set(-0.014, 2.25, 0);
    crown.rotation.z = 0.08;
    root.add(crown);

    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.232, 0.226, 0.075, 16), woolRed);
    band.position.set(-0.005, 2.13, 0);
    band.rotation.z = 0.08;
    root.add(band);

    addHollyCluster(root, 0.18, 2.14, 0.18, 1.15);
  } else {
    const velvet = makePbrMaterial('redVelvetPlush');
    const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.07, 8, 16), woolCream);
    cuff.rotation.x = Math.PI / 2;
    cuff.position.set(0, 2.04, 0);
    root.add(cuff);

    const hatBody = new THREE.Mesh(new THREE.ConeGeometry(0.25, 0.5, 14), velvet);
    hatBody.position.set(-0.05, 2.26, -0.02);
    hatBody.rotation.z = 0.24;
    root.add(hatBody);

    const pom = new THREE.Mesh(new THREE.SphereGeometry(0.085, 9, 8), woolCream);
    pom.position.set(-0.18, 2.48, -0.04);
    root.add(pom);
  }

  enableShadows(root, true, true);
  root.scale.setScalar(scale);
  return root;
}

/**
 * 4. Cozy Gingerbread House with scalloped icing eaves, peppermint candy columns,
 * colorful gumdrops, warm glowing windows, arched door w/ holly wreath & snow chimney.
 */
export function createGingerbreadHouse(scale = 1): THREE.Group {
  const root = new THREE.Group();
  root.name = 'GingerbreadHouse';

  const cookieMat = makePbrMaterial('gingerbreadCookie', { repeatX: 2, repeatY: 1.5 });
  const snowMat = makePbrMaterial('snowDriftFrost', { repeatX: 2, repeatY: 2 });
  const icingMat = new THREE.MeshPhysicalMaterial({
    color: 0xfffaf2,
    roughness: 0.42,
    clearcoat: 0.35,
  });
  const oakMat = makePbrMaterial('agedOakPlanks');
  const candyMat = new THREE.MeshPhysicalMaterial({
    map: getCandyCaneTexture(1, 3),
    roughness: 0.24,
    clearcoat: 0.85,
  });
  const glowWindowMat = new THREE.MeshStandardMaterial({
    color: 0xffd084,
    emissive: 0xffb347,
    emissiveIntensity: 1.25,
    roughness: 0.28,
  });

  // Foundation frosting plinth
  const baseIcing = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.14, 1.95), icingMat);
  baseIcing.position.y = 0.07;
  root.add(baseIcing);

  // Main cookie walls
  const walls = new THREE.Mesh(new THREE.BoxGeometry(2.05, 1.32, 1.65), cookieMat);
  walls.position.y = 0.78;
  root.add(walls);

  // Gable end triangles via 4-sided prism rotated
  const gableShape = new THREE.Shape();
  gableShape.moveTo(-1.025, 0);
  gableShape.lineTo(1.025, 0);
  gableShape.lineTo(0, 0.85);
  gableShape.closePath();
  const gableGeo = new THREE.ExtrudeGeometry(gableShape, { depth: 1.65, bevelEnabled: false });
  gableGeo.translate(0, 1.44, -0.825);
  const gable = new THREE.Mesh(gableGeo, cookieMat);
  root.add(gable);

  // Pitched snow-covered roof slabs
  const roofGeo = new THREE.BoxGeometry(1.48, 0.14, 1.98);
  const leftRoof = new THREE.Mesh(roofGeo, snowMat);
  leftRoof.position.set(-0.56, 1.88, 0);
  leftRoof.rotation.z = 0.68;
  root.add(leftRoof);

  const rightRoof = new THREE.Mesh(roofGeo, snowMat);
  rightRoof.position.set(0.56, 1.88, 0);
  rightRoof.rotation.z = -0.68;
  root.add(rightRoof);

  // Frosting ridge beam + scalloped icing drops along eaves
  const ridge = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 2.02, 8), icingMat);
  ridge.rotation.x = Math.PI / 2;
  ridge.position.y = 2.34;
  root.add(ridge);

  const dropGeo = new THREE.SphereGeometry(0.085, 8, 6);
  for (let z = -0.86; z <= 0.861; z += 0.24) {
    for (const sx of [-1, 1]) {
      const drop = new THREE.Mesh(dropGeo, icingMat);
      drop.position.set(sx * 1.14, 1.38, z);
      drop.scale.set(0.9, 1.25, 0.9);
      root.add(drop);
    }
  }

  // 4 Peppermint candy-cane corner columns
  const colGeo = new THREE.CylinderGeometry(0.085, 0.085, 1.36, 10);
  for (const cx of [-1.02, 1.02]) {
    for (const cz of [-0.82, 0.82]) {
      const col = new THREE.Mesh(colGeo, candyMat);
      col.position.set(cx, 0.78, cz);
      root.add(col);
    }
  }

  // Colorful gumdrop roof studs
  const gumdropColors = [0xe11d48, 0x16a34a, 0xf59e0b, 0x0ea5e9];
  const gumMats = gumdropColors.map(
    (c) => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.28, clearcoat: 0.68 })
  );
  const gumGeo = new THREE.ConeGeometry(0.075, 0.14, 8);
  let gIdx = 0;
  for (let z = -0.68; z <= 0.681; z += 0.44) {
    for (const sx of [-1, 1]) {
      const g = new THREE.Mesh(gumGeo, gumMats[gIdx++ % gumMats.length]);
      g.position.set(sx * 0.56, 2.02, z);
      g.rotation.z = -sx * 0.68;
      root.add(g);
    }
  }

  // Arched front door + miniature holly wreath
  const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.82, 0.12), icingMat);
  doorFrame.position.set(0, 0.54, 0.83);
  root.add(doorFrame);

  const doorPanel = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.74, 0.14), oakMat);
  doorPanel.position.set(0, 0.51, 0.835);
  root.add(doorPanel);

  const miniWreath = new THREE.Mesh(
    new THREE.TorusGeometry(0.11, 0.032, 6, 12),
    makePbrMaterial('pineNeedles', { color: 0x246b34 })
  );
  miniWreath.position.set(0, 0.64, 0.915);
  root.add(miniWreath);
  addHollyCluster(root, 0, 0.75, 0.93, 0.75);

  // Warm amber glowing mullioned windows (front flanking + sides) + frosted sills & holly flowerboxes
  const addWindow = (x: number, y: number, z: number, ry = 0) => {
    const wg = new THREE.Group();
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.38, 0.08), icingMat);
    const pane = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.28, 0.095), glowWindowMat);
    pane.userData.noSkin = true;
    const mullionV = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.3, 0.11), icingMat);
    const mullionH = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.032, 0.11), icingMat);
    const sill = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.055, 0.14), snowMat);
    sill.position.set(0, -0.21, 0.03);
    wg.add(frame, pane, mullionV, mullionH, sill);
    addHollyCluster(wg, 0, -0.17, 0.08, 0.55);
    wg.position.set(x, y, z);
    wg.rotation.y = ry;
    root.add(wg);
  };
  addWindow(-0.62, 0.88, 0.83, 0);
  addWindow(0.62, 0.88, 0.83, 0);
  addWindow(-1.04, 0.88, 0, -Math.PI / 2);
  addWindow(1.04, 0.88, 0, Math.PI / 2);
  addWindow(0, 1.72, 0.83, 0);

  // Piped royal-icing gable trims & ruby candy-heart keystone over front door
  for (const sz of [-0.835, 0.835]) {
    for (const sx of [-1, 1]) {
      const barge = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 1.38, 7), icingMat);
      barge.position.set(sx * 0.52, 1.88, sz);
      barge.rotation.z = sx * 0.88;
      root.add(barge);
    }
  }
  const heartGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.085, 0), gumMats[0]);
  heartGem.position.set(0, 1.04, 0.89);
  root.add(heartGem);

  // Brick/cookie chimney + puffy snow collar + warm glowing chimney flue & rising hearth sparks
  const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.75, 0.34), cookieMat);
  chimney.position.set(0.58, 2.22, -0.35);
  root.add(chimney);

  const chimneySnow = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.08, 8, 12), snowMat);
  chimneySnow.rotation.x = Math.PI / 2;
  chimneySnow.position.set(0.58, 2.58, -0.35);
  root.add(chimneySnow);

  const flueGlow = new THREE.Mesh(
    new THREE.CylinderGeometry(0.12, 0.12, 0.05, 8),
    new THREE.MeshStandardMaterial({ color: 0xffb347, emissive: 0xff6a1a, emissiveIntensity: 1.32 })
  );
  flueGlow.position.set(0.58, 2.59, -0.35);
  flueGlow.userData.noSkin = true;
  root.add(flueGlow);

  const sparkGeo = new THREE.SphereGeometry(0.032, 6, 5);
  for (let s = 0; s < 3; s++) {
    const sMat = new THREE.MeshBasicMaterial({
      color: s % 2 === 0 ? 0xffcf6e : 0xff7b29,
      transparent: true,
      opacity: 0.8,
      depthWrite: false,
    });
    const spark = new THREE.Mesh(sparkGeo, sMat);
    spark.castShadow = false;
    spark.receiveShadow = false;
    spark.userData.noSkin = true;
    spark.userData.xmasEmber = {
      phase: s / 3,
      baseX: 0.58,
      baseY: 2.64,
      baseZ: -0.35,
      rise: 0.85,
      sway: 0.12,
      speed: 0.52 + s * 0.08,
      baseScale: 1.0,
    } satisfies XmasEmberTag;
    root.add(spark);
  }

  // Candy stepping stones leading from front door
  for (let i = 0; i < 3; i++) {
    const stone = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.05, 10), gumMats[i % gumMats.length]);
    stone.position.set((i % 2 === 0 ? -1 : 1) * 0.1, 0.025, 1.14 + i * 0.32);
    root.add(stone);
  }

  enableShadows(root, true, true);
  root.scale.setScalar(scale);
  return root;
}

/**
 * 5. Stone & Oak Cozy Fireplace Hearth with 3 knit stockings, charred logs,
 * layered flickering flame tongues & brass fire-tools.
 */
export function createCozyFireplaceHearth(scale = 1): THREE.Group {
  const root = new THREE.Group();
  root.name = 'CozyFireplaceHearth';

  const stoneMat = makePbrMaterial('cobblestonePark', { repeatX: 2, repeatY: 1.5 });
  const oakMat = makePbrMaterial('agedOakPlanks');
  const goldMat = makePbrMaterial('brushedGoldMetal', { color: 0xdca83b });
  const ironMat = new THREE.MeshStandardMaterial({ color: 0x22262e, roughness: 0.45, metalness: 0.78 });

  // Stone hearth base + pillars + chimney breast
  const base = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.22, 1.1), stoneMat);
  base.position.y = 0.11;
  root.add(base);

  for (const sx of [-0.74, 0.74]) {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.56, 1.25, 0.85), stoneMat);
    pillar.position.set(sx, 0.82, -0.04);
    root.add(pillar);
  }
  const backWall = new THREE.Mesh(new THREE.BoxGeometry(1.0, 1.25, 0.24), stoneMat);
  backWall.position.set(0, 0.82, -0.34);
  root.add(backWall);

  const breast = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.95, 0.68), stoneMat);
  breast.position.set(0, 2.02, -0.1);
  root.add(breast);

  // Carved oak mantel shelf
  const mantel = new THREE.Mesh(new THREE.BoxGeometry(2.26, 0.16, 0.98), oakMat);
  mantel.position.set(0, 1.5, 0.02);
  root.add(mantel);

  // Garland on mantel + warm pillar candles
  const wreathTrim = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.08, 1.85, 8),
    makePbrMaterial('pineNeedles')
  );
  wreathTrim.rotation.z = Math.PI / 2;
  wreathTrim.position.set(0, 1.62, 0.42);
  root.add(wreathTrim);

  for (const cx of [-0.72, 0.72]) {
    const candle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.06, 0.22, 8),
      new THREE.MeshStandardMaterial({ color: 0xfff3d6, roughness: 0.45 })
    );
    candle.position.set(cx, 1.69, 0.26);
    root.add(candle);
    const tip = makeBulbMesh(0.032, 0xffb347, cx + 1.5, 1.32, true);
    tip.position.set(cx, 1.83, 0.26);
    root.add(tip);
  }

  // 3 Hanging knitted Christmas stockings
  const stockColors = [0xc91e32, 0x1b8048, 0xe5a928];
  const cuffMat = makePbrMaterial('knitWoolFabric', { color: 0xfff7ea });
  stockColors.forEach((col, i) => {
    const sg = new THREE.Group();
    const woolMat = makePbrMaterial('knitWoolFabric', { color: col });
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.068, 0.28, 8), woolMat);
    const foot = new THREE.Mesh(new THREE.SphereGeometry(0.072, 8, 6), woolMat);
    foot.scale.set(1.5, 0.9, 1.0);
    foot.position.set(0.055, -0.14, 0);
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.082, 0.09, 8), cuffMat);
    cuff.position.y = 0.14;
    const hook = new THREE.Mesh(new THREE.SphereGeometry(0.025, 6, 5), goldMat);
    hook.position.set(0, 0.2, -0.02);
    sg.add(leg, foot, cuff, hook);
    sg.position.set(-0.46 + i * 0.46, 1.24, 0.47);
    sg.rotation.z = (i - 1) * 0.08;
    root.add(sg);
  });

  // Glowing ember bed + charred logs
  const emberMat = new THREE.MeshStandardMaterial({
    color: 0x2c1108,
    emissive: 0xff5418,
    emissiveIntensity: 1.32,
    roughness: 0.72,
  });
  const embers = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.42, 0.08, 12), emberMat);
  embers.position.set(0, 0.24, -0.04);
  embers.userData.noSkin = true;
  root.add(embers);

  const charredMat = new THREE.MeshStandardMaterial({ color: 0x2c1e16, roughness: 0.88 });
  for (const ang of [-0.45, 0.42, 0]) {
    const log = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.082, 0.62, 8), charredMat);
    log.position.set(0, 0.31 + (ang === 0 ? 0.06 : 0), -0.04);
    log.rotation.z = Math.PI / 2;
    log.rotation.y = ang;
    root.add(log);
  }

  // Layered translucent flickering flames (shadow-free!)
  const flameConfigs: Array<{ x: number; z: number; r: number; h: number; col: number; phase: number }> = [
    { x: 0, z: -0.04, r: 0.14, h: 0.46, col: 0xff701a, phase: 0.2 },
    { x: -0.14, z: -0.01, r: 0.1, h: 0.34, col: 0xffa62b, phase: 1.7 },
    { x: 0.13, z: -0.02, r: 0.1, h: 0.36, col: 0xff8c24, phase: 3.1 },
    { x: 0, z: 0.01, r: 0.075, h: 0.28, col: 0xffe270, phase: 4.5 },
  ];
  for (const fc of flameConfigs) {
    const fMat = new THREE.MeshStandardMaterial({
      color: fc.col,
      emissive: fc.col,
      emissiveIntensity: 1.38,
      transparent: true,
      opacity: 0.88,
      roughness: 0.2,
    });
    const flame = new THREE.Mesh(new THREE.ConeGeometry(fc.r, fc.h, 8), fMat);
    const baseY = 0.34 + fc.h * 0.45;
    flame.position.set(fc.x, baseY, fc.z);
    flame.castShadow = false;
    flame.receiveShadow = false;
    flame.userData.noSkin = true;
    const tag: XmasFlameTag = { phase: fc.phase, baseY, baseScaleY: 1 };
    flame.userData.xmasFlame = tag;
    root.add(flame);
  }

  // Miniature brass fire-tools, brass andirons, pierced hearth fender & rising glowing hearth embers
  const standPole = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.045, 0.72, 8), goldMat);
  standPole.position.set(0.96, 0.56, 0.38);
  root.add(standPole);

  const poker = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.56, 6), ironMat);
  poker.position.set(0.9, 0.54, 0.4);
  root.add(poker);

  // Carved keystone over firebox & brass fender curb
  const keystone = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.22, 0.22), stoneMat);
  keystone.position.set(0, 1.36, 0.36);
  const fenderBar = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.92, 8), goldMat);
  fenderBar.rotation.z = Math.PI / 2;
  fenderBar.position.set(0, 0.29, 0.44);
  root.add(keystone, fenderBar);
  for (const ax of [-0.34, 0.34]) {
    const andironPost = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.032, 0.24, 8), goldMat);
    andironPost.position.set(ax, 0.34, 0.28);
    const finial = new THREE.Mesh(new THREE.SphereGeometry(0.042, 8, 6), goldMat);
    finial.position.set(ax, 0.47, 0.28);
    root.add(andironPost, finial);
  }

  const emberMoteGeo = new THREE.SphereGeometry(0.024, 6, 5);
  for (let e = 0; e < 6; e++) {
    const eMat = new THREE.MeshBasicMaterial({
      color: e % 2 === 0 ? 0xffd166 : 0xff6b2b,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    const mote = new THREE.Mesh(emberMoteGeo, eMat);
    mote.castShadow = false;
    mote.receiveShadow = false;
    mote.userData.noSkin = true;
    mote.userData.xmasEmber = {
      phase: e / 6,
      baseX: -0.2 + (e % 3) * 0.2,
      baseY: 0.42,
      baseZ: -0.04 + ((e % 2) - 0.5) * 0.08,
      rise: 0.78,
      sway: 0.08,
      speed: 0.65 + (e % 3) * 0.14,
      baseScale: 1.0,
    } satisfies XmasEmberTag;
    root.add(mote);
  }

  enableShadows(root, true, true);
  root.traverse((obj) => {
    if (
      obj instanceof THREE.Mesh &&
      (obj.userData.xmasFlame || obj.userData.xmasBulb || obj.userData.xmasEmber)
    ) {
      obj.castShadow = false;
      obj.receiveShadow = false;
    }
  });
  root.scale.setScalar(scale);
  return root;
}

/**
 * 6. Christmas Pine Wreath with holly leaves, ruby berries, tiny golden fairy pips & velvet bow.
 */
export function createChristmasWreath(radius = 0.55): THREE.Group {
  const root = new THREE.Group();
  root.name = 'ChristmasWreath';

  const pineMat = makePbrMaterial('pineNeedles', { repeatX: 4, repeatY: 1 });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(radius, radius * 0.28, 10, 22), pineMat);
  root.add(ring);

  // Sculpted evergreen puffs around torus
  const puffGeo = new THREE.SphereGeometry(radius * 0.24, 8, 6);
  for (let i = 0; i < 12; i++) {
    const ang = (i / 12) * Math.PI * 2;
    const puff = new THREE.Mesh(puffGeo, pineMat);
    puff.position.set(Math.cos(ang) * radius, Math.sin(ang) * radius, (i % 2 === 0 ? 1 : -1) * radius * 0.08);
    puff.scale.set(1.15, 0.9, 0.85);
    root.add(puff);
  }

  // Holly berries + golden fairy pips
  for (let i = 0; i < 6; i++) {
    const ang = (i / 6) * Math.PI * 2 + 0.3;
    const hx = Math.cos(ang) * radius;
    const hy = Math.sin(ang) * radius;
    addHollyCluster(root, hx, hy, radius * 0.24, radius * 1.4);

    const pip = makeBulbMesh(radius * 0.065, 0xffd268, i * 1.15, 1.3, false);
    const pAng = ang + 0.26;
    pip.position.set(Math.cos(pAng) * radius, Math.sin(pAng) * radius, radius * 0.25);
    root.add(pip);
  }

  // 3D Crimson velvet bow at bottom center
  const bow = buildBowGroup(0xb81424, radius * 1.65, true);
  bow.position.set(0, -radius * 0.85, radius * 0.28);
  root.add(bow);

  enableShadows(root, true, true);
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh && obj.userData.xmasBulb) {
      obj.castShadow = false;
      obj.receiveShadow = false;
    }
  });
  return root;
}

/**
 * 7. Catenary Fairy Light Strand with sagging insulated cable, brass sockets & twinkling bulbs.
 */
export function createFairyLightStrand(
  start: THREE.Vector3,
  end: THREE.Vector3,
  sag = 0.6,
  bulbCount = 9,
  palette: 'warm' | 'festive' = 'warm'
): THREE.Group {
  const root = new THREE.Group();
  root.name = 'FairyLightStrand';

  const mid = new THREE.Vector3().addVectors(start, end).multiplyScalar(0.5);
  mid.y -= sag;
  const q1 = new THREE.Vector3().lerpVectors(start, end, 0.25);
  q1.y -= sag * 0.72;
  const q3 = new THREE.Vector3().lerpVectors(start, end, 0.75);
  q3.y -= sag * 0.72;

  const curve = new THREE.CatmullRomCurve3([start.clone(), q1, mid, q3, end.clone()]);
  const wireMat = new THREE.MeshStandardMaterial({ color: 0x1a2620, roughness: 0.78, metalness: 0.2 });
  const wire = new THREE.Mesh(new THREE.TubeGeometry(curve, Math.max(14, bulbCount * 2), 0.02, 5, false), wireMat);
  wire.castShadow = false;
  wire.receiveShadow = false;
  root.add(wire);

  const socketMat = makePbrMaterial('brushedGoldMetal', { color: 0xd9a840 });
  const socketGeo = new THREE.CylinderGeometry(0.024, 0.028, 0.045, 6);
  const colors =
    palette === 'warm'
      ? [0xffd072, 0xffaa4a, 0xffe49c]
      : [0xff4b5c, 0xffcc48, 0x3ad678, 0x5cc8ff];

  const count = Math.max(2, bulbCount);
  for (let i = 0; i < count; i++) {
    const t = (i + 0.5) / count;
    const pt = curve.getPoint(t);
    const socket = new THREE.Mesh(socketGeo, socketMat);
    socket.position.set(pt.x, pt.y - 0.024, pt.z);
    socket.castShadow = false;
    root.add(socket);

    const bulb = makeBulbMesh(0.052, colors[i % colors.length], i * 0.85 + t * 2, 1.32, true);
    bulb.position.set(pt.x, pt.y - 0.095, pt.z);
    root.add(bulb);
  }

  return root;
}

/**
 * 8. Curved Peppermint Candy-Cane Post with crimson bow & hanging glowing brass lantern.
 */
export function createCandyCanePost(height = 2.6): THREE.Group {
  const root = new THREE.Group();
  root.name = 'CandyCanePost';

  const caneCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, height * 0.55, 0),
    new THREE.Vector3(0, height * 0.84, 0),
    new THREE.Vector3(height * 0.08, height * 0.98, 0),
    new THREE.Vector3(height * 0.22, height, 0),
    new THREE.Vector3(height * 0.34, height * 0.91, 0),
    new THREE.Vector3(height * 0.36, height * 0.82, 0),
  ]);

  const candyMat = new THREE.MeshPhysicalMaterial({
    map: getCandyCaneTexture(1, 5),
    roughness: 0.22,
    clearcoat: 0.86,
    clearcoatRoughness: 0.14,
  });
  const cane = new THREE.Mesh(
    new THREE.TubeGeometry(caneCurve, 28, Math.max(0.085, height * 0.042), 10, false),
    candyMat
  );
  root.add(cane);

  const bow = buildBowGroup(0xc21426, Math.max(0.7, height * 0.32), true);
  bow.position.set(0, height * 0.72, Math.max(0.09, height * 0.045));
  root.add(bow);

  // Hanging brass lantern suspended cleanly under hook end
  const hookX = height * 0.355;
  const hookY = height * 0.82;
  const goldMat = makePbrMaterial('brushedGoldMetal');
  const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.22, 6), goldMat);
  chain.position.set(hookX, hookY - 0.11, 0);
  root.add(chain);

  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.14, 6), goldMat);
  cap.position.set(hookX, hookY - 0.23, 0);
  root.add(cap);

  const lanternCore = makeBulbMesh(0.11, 0xffc864, height * 0.4, 1.32, false);
  lanternCore.position.set(hookX, hookY - 0.34, 0);
  root.add(lanternCore);

  const baseRing = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.08, 0.06, 6), goldMat);
  baseRing.position.set(hookX, hookY - 0.45, 0);
  root.add(baseRing);

  enableShadows(root, true, true);
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh && obj.userData.xmasBulb) {
      obj.castShadow = false;
      obj.receiveShadow = false;
    }
  });
  return root;
}

/**
 * 9. Sculpted Wooden Santa Sleigh with curved iron/brass runners, crimson velvet body,
 * golden trim & overflowing burlap gift sack + gift boxes.
 */
export function createWoodenSleigh(scale = 1): THREE.Group {
  const root = new THREE.Group();
  root.name = 'WoodenSleigh';

  const velvet = makePbrMaterial('redVelvetPlush');
  const goldMat = makePbrMaterial('brushedGoldMetal');
  const oakMat = makePbrMaterial('agedOakPlanks');
  const ironMat = new THREE.MeshStandardMaterial({ color: 0x262b34, roughness: 0.42, metalness: 0.8 });

  // Twin curved runners + vertical support struts
  for (const sx of [-0.62, 0.62]) {
    const rCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(sx, 0.04, -1.05),
      new THREE.Vector3(sx, 0.04, 0.0),
      new THREE.Vector3(sx, 0.06, 0.88),
      new THREE.Vector3(sx, 0.32, 1.24),
      new THREE.Vector3(sx, 0.56, 1.12),
    ]);
    const runner = new THREE.Mesh(new THREE.TubeGeometry(rCurve, 22, 0.036, 7, false), ironMat);
    root.add(runner);

    for (const sz of [-0.55, 0.45]) {
      const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.032, 0.32, 7), goldMat);
      strut.position.set(sx, 0.2, sz);
      root.add(strut);
    }
  }

  // Sleigh deck floor & sculpted crimson walls
  const floor = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.12, 1.72), oakMat);
  floor.position.set(0, 0.34, -0.05);
  root.add(floor);

  for (const sx of [-0.54, 0.54]) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.54, 1.56), velvet);
    wall.position.set(sx, 0.64, -0.08);
    root.add(wall);

    const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 1.62, 7), goldMat);
    rail.rotation.x = Math.PI / 2;
    rail.position.set(sx, 0.92, -0.08);
    root.add(rail);
  }

  // High curved backrest & front dashboard nose
  const backrest = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.78, 0.12), velvet);
  backrest.position.set(0, 0.78, -0.86);
  backrest.rotation.x = -0.18;
  root.add(backrest);

  const crestTrim = new THREE.Mesh(new THREE.TorusGeometry(0.54, 0.038, 7, 14, Math.PI), goldMat);
  crestTrim.position.set(0, 1.12, -0.92);
  crestTrim.rotation.x = -0.18;
  root.add(crestTrim);

  const nose = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.46, 0.14), velvet);
  nose.position.set(0, 0.56, 0.72);
  nose.rotation.x = 0.42;
  root.add(nose);

  const seat = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.16, 0.54), velvet);
  seat.position.set(0, 0.46, 0.18);
  root.add(seat);

  // Overflowing burlap gift sack + gift parcels in back
  const burlapMat = makePbrMaterial('weatheredCanvasSail', { color: 0xb68b58 });
  const sack = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 10), burlapMat);
  sack.position.set(-0.22, 0.74, -0.38);
  sack.scale.set(1.0, 1.25, 0.95);
  root.add(sack);

  const neckTie = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.03, 6, 12), velvet);
  neckTie.rotation.x = Math.PI / 2;
  neckTie.position.set(-0.22, 1.18, -0.38);
  root.add(neckTie);

  const giftA = createGiftBox(0x1f8e52, 0xf2c23a, 0.42, 'striped');
  giftA.position.set(0.24, 0.4, -0.36);
  giftA.rotation.y = 0.35;
  root.add(giftA);

  const giftB = createGiftBox(0xd92638, 0xffffff, 0.34, 'polka');
  giftB.position.set(0.18, 0.4, 0.45);
  giftB.rotation.y = -0.45;
  root.add(giftB);

  enableShadows(root, true, true);
  root.scale.setScalar(scale);
  return root;
}

/**
 * 10. Lacquered Toy-Soldier Nutcracker Guard with gold epaulettes, black shako hat & boots.
 */
export function createNutcrackerGuard(scale = 1): THREE.Group {
  const root = new THREE.Group();
  root.name = 'NutcrackerGuard';

  const oakBase = makePbrMaterial('agedOakPlanks');
  const redCoat = new THREE.MeshPhysicalMaterial({ color: 0xc81a2c, roughness: 0.28, clearcoat: 0.65 });
  const bootMat = new THREE.MeshPhysicalMaterial({ color: 0x161920, roughness: 0.22, clearcoat: 0.72 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: 0xf4efe6, roughness: 0.65 });
  const goldMat = makePbrMaterial('brushedGoldMetal');
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xf6c9a6, roughness: 0.52 });
  const hairMat = makePbrMaterial('knitWoolFabric', { color: 0xfaf6ef });

  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.46, 0.14, 12), oakBase);
  plinth.position.y = 0.07;
  root.add(plinth);

  for (const sx of [-0.14, 0.14]) {
    const boot = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.095, 0.42, 10), bootMat);
    boot.position.set(sx, 0.35, 0);
    root.add(boot);
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.24, 10), pantsMat);
    leg.position.set(sx, 0.64, 0);
    root.add(leg);
  }

  // Uniform coat + belt + golden buttons & epaulettes
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.21, 0.58, 12), redCoat);
  torso.position.y = 1.02;
  root.add(torso);

  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.225, 0.225, 0.09, 12), bootMat);
  belt.position.y = 0.86;
  root.add(belt);

  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.09, 0.04), goldMat);
  buckle.position.set(0, 0.86, 0.22);
  root.add(buckle);

  for (let i = 0; i < 3; i++) {
    const btn = new THREE.Mesh(new THREE.SphereGeometry(0.025, 6, 5), goldMat);
    btn.position.set(0, 0.98 + i * 0.11, 0.23);
    root.add(btn);
  }

  for (const sx of [-1, 1]) {
    const ep = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 6), goldMat);
    ep.position.set(sx * 0.28, 1.28, 0);
    ep.scale.set(1.25, 0.6, 0.9);
    root.add(ep);

    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.06, 0.44, 8), redCoat);
    arm.position.set(sx * 0.3, 1.04, 0);
    arm.rotation.z = sx * 0.1;
    root.add(arm);

    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.058, 7, 6), skinMat);
    hand.position.set(sx * 0.32, 0.8, 0.02);
    root.add(hand);
  }

  // Head + rosy cheeks + eyes + curled white mustache + beard
  const head = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.36, 12), skinMat);
  head.position.y = 1.48;
  root.add(head);

  const beard = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.28, 8), hairMat);
  beard.rotation.x = Math.PI;
  beard.position.set(0, 1.28, 0.16);
  root.add(beard);

  for (const sx of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.024, 6, 5), bootMat);
    eye.position.set(sx * 0.075, 1.54, 0.185);
    root.add(eye);
    const cheek = new THREE.Mesh(
      new THREE.SphereGeometry(0.032, 6, 5),
      new THREE.MeshStandardMaterial({ color: 0xf07a7a, roughness: 0.6 })
    );
    cheek.position.set(sx * 0.11, 1.47, 0.16);
    root.add(cheek);
    const stache = new THREE.Mesh(new THREE.ConeGeometry(0.028, 0.13, 6), hairMat);
    stache.position.set(sx * 0.06, 1.42, 0.2);
    stache.rotation.z = -sx * 1.25;
    root.add(stache);
  }

  // Tall black shako hat w/ gold emblem
  const shako = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.2, 0.44, 12), bootMat);
  shako.position.y = 1.84;
  root.add(shako);

  const hatBand = new THREE.Mesh(new THREE.CylinderGeometry(0.215, 0.21, 0.06, 12), goldMat);
  hatBand.position.y = 1.66;
  root.add(hatBand);

  const crest = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 6), goldMat);
  crest.position.set(0, 1.86, 0.22);
  root.add(crest);

  enableShadows(root, true, true);
  root.scale.setScalar(scale);
  return root;
}

/**
 * 11. Victorian Wrought-Iron Street Lamp draped with mini pine wreath, crimson bow,
 * snow-capped lantern roof & warm amber glass core.
 */
export function createFestiveStreetLamp(height = 3.3): THREE.Group {
  const root = new THREE.Group();
  root.name = 'FestiveStreetLamp';

  const ironMat = new THREE.MeshStandardMaterial({ color: 0x20252e, roughness: 0.46, metalness: 0.78 });
  const snowMat = makePbrMaterial('snowDriftFrost');
  const pineMat = makePbrMaterial('pineNeedles');
  const goldMat = makePbrMaterial('brushedGoldMetal');

  const pedBase = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.34, 0.28, 8), ironMat);
  pedBase.position.y = 0.14;
  root.add(pedBase);

  const pedLower = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.22, height * 0.24, 8), ironMat);
  pedLower.position.y = 0.28 + height * 0.12;
  root.add(pedLower);

  const poleH = height * 0.56;
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.1, poleH, 10), ironMat);
  pole.position.y = 0.28 + height * 0.24 + poleH * 0.5;
  root.add(pole);

  const neckY = 0.28 + height * 0.24 + poleH;
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.1, 0.12, 6), ironMat);
  collar.position.y = neckY;
  root.add(collar);

  // Hexagonal glass lantern head
  const glassCore = new THREE.Mesh(
    new THREE.CylinderGeometry(0.22, 0.15, 0.42, 6),
    new THREE.MeshStandardMaterial({
      color: 0xffd282,
      emissive: 0xffbe5c,
      emissiveIntensity: 1.32,
      roughness: 0.24,
    })
  );
  glassCore.position.y = neckY + 0.26;
  glassCore.castShadow = false;
  glassCore.receiveShadow = false;
  glassCore.userData.noSkin = true;
  glassCore.userData.xmasBulb = { phase: height * 0.7, baseIntensity: 1.32 } satisfies XmasBulbTag;
  root.add(glassCore);

  // Lantern iron frame ribs
  for (let i = 0; i < 6; i++) {
    const ang = (i / 6) * Math.PI * 2;
    const rib = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.44, 5), ironMat);
    rib.position.set(Math.cos(ang) * 0.19, neckY + 0.26, Math.sin(ang) * 0.19);
    root.add(rib);
  }

  const hood = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.24, 6), ironMat);
  hood.position.y = neckY + 0.58;
  root.add(hood);

  const snowCap = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.16, 6), snowMat);
  snowCap.position.y = neckY + 0.63;
  root.add(snowCap);

  // Mini festive wreath & crimson velvet bow around upper column
  const wreathY = neckY - 0.35;
  const wreath = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.048, 7, 12), pineMat);
  wreath.position.set(0, wreathY, 0.11);
  root.add(wreath);

  const bow = buildBowGroup(0xb81424, 0.62, true);
  bow.position.set(0, wreathY - 0.1, 0.16);
  root.add(bow);

  const bell = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.075, 8), goldMat);
  bell.position.set(0, wreathY, 0.16);
  root.add(bell);

  enableShadows(root, true, true);
  glassCore.castShadow = false;
  glassCore.receiveShadow = false;
  return root;
}

/**
 * 12. Organic wind-sculpted Snow Drift Mound grounded cleanly at y = 0.
 */
export function createSnowDriftMound(rx: number, rz: number, height: number): THREE.Mesh {
  const geo = new THREE.SphereGeometry(1, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.52);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    const ripple = 1 + 0.08 * Math.sin(x * 3.4 + z * 2.1) + 0.05 * Math.cos(z * 4.2);
    x *= rx * ripple;
    z *= rz * ripple;
    y = Math.max(0, y * height * (0.94 + 0.1 * Math.cos(x * 1.4)));
    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();

  const snowMat = makePbrMaterial('snowDriftFrost', {
    repeatX: Math.max(1, Math.round(rx)),
    repeatY: Math.max(1, Math.round(rz)),
  });
  const mesh = new THREE.Mesh(geo, snowMat);
  mesh.name = 'SnowDriftMound';
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * 13. Cozy Hot Cocoa Winter Stand with oak counter, candy-cane columns, striped awning,
 * brass cocoa kettle, marshmallow mugs, holly bunting & warm lantern.
 */
export function createHotCocoaStand(scale = 1): THREE.Group {
  const root = new THREE.Group();
  root.name = 'HotCocoaStand';

  const oakMat = makePbrMaterial('agedOakPlanks', { repeatX: 2, repeatY: 1.5 });
  const snowMat = makePbrMaterial('snowDriftFrost');
  const redVelvet = makePbrMaterial('redVelvetPlush');
  const creamWool = makePbrMaterial('knitWoolFabric', { color: 0xfff5e4 });
  const brassMat = makePbrMaterial('brushedGoldMetal', { color: 0xd98a42 });
  const candyMat = new THREE.MeshPhysicalMaterial({
    map: getCandyCaneTexture(1, 3),
    roughness: 0.24,
    clearcoat: 0.85,
  });

  // Timber counter base & snow-dusted overhang bar
  const counter = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.92, 1.05), oakMat);
  counter.position.y = 0.46;
  root.add(counter);

  const counterTop = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.1, 1.24), oakMat);
  counterTop.position.y = 0.96;
  root.add(counterTop);

  // Candy-cane awning posts
  for (const sx of [-0.98, 0.98]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 1.45, 9), candyMat);
    post.position.set(sx, 1.66, 0.44);
    root.add(post);

    const backPost = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 1.62, 8), oakMat);
    backPost.position.set(sx, 1.74, -0.44);
    root.add(backPost);
  }

  // Sloped striped red/cream canopy + snow crest
  const stripeCount = 7;
  const stripeW = 2.42 / stripeCount;
  for (let i = 0; i < stripeCount; i++) {
    const sx = -1.21 + (i + 0.5) * stripeW;
    const panel = new THREE.Mesh(
      new THREE.BoxGeometry(stripeW - 0.005, 0.08, 1.38),
      i % 2 === 0 ? redVelvet : creamWool
    );
    panel.position.set(sx, 2.42, 0.02);
    panel.rotation.x = 0.22;
    root.add(panel);
  }
  const awningSnow = new THREE.Mesh(new THREE.BoxGeometry(2.44, 0.08, 1.22), snowMat);
  awningSnow.position.set(0, 2.48, -0.02);
  awningSnow.rotation.x = 0.22;
  root.add(awningSnow);

  // Chalkboard menu sign hanging from front awning
  const menuBoard = new THREE.Mesh(
    new THREE.BoxGeometry(1.18, 0.36, 0.06),
    new THREE.MeshStandardMaterial({ map: getCocoaMenuTexture(), roughness: 0.65 })
  );
  menuBoard.position.set(0, 2.12, 0.48);
  root.add(menuBoard);

  // Holly pine bunting along counter front + glowing pips
  const pineMat = makePbrMaterial('pineNeedles');
  const bunting = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 1.95, 8), pineMat);
  bunting.rotation.z = Math.PI / 2;
  bunting.position.set(0, 0.85, 0.56);
  root.add(bunting);
  for (let i = -2; i <= 2; i++) {
    const pip = makeBulbMesh(0.036, 0xffd066, i * 0.9, 1.28, false);
    pip.position.set(i * 0.4, 0.83, 0.64);
    root.add(pip);
  }
  addHollyCluster(root, 0, 0.86, 0.64, 1.15);

  // Warm brass cocoa kettle + spout on left side of counter
  const kettleBody = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 10), brassMat);
  kettleBody.position.set(-0.56, 1.18, 0.08);
  kettleBody.scale.set(1.0, 0.88, 1.0);
  root.add(kettleBody);

  const kettleLid = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 0.07, 10), brassMat);
  kettleLid.position.set(-0.56, 1.38, 0.08);
  root.add(kettleLid);

  const spout = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.04, 0.18, 6), brassMat);
  spout.position.set(-0.36, 1.22, 0.08);
  spout.rotation.z = -0.85;
  root.add(spout);

  // 2 Cozy porcelain mugs with hot cocoa & fluffy marshmallow cubes
  const mugMat = new THREE.MeshPhysicalMaterial({ color: 0xfff8f0, roughness: 0.25, clearcoat: 0.65 });
  const cocoaLiquidMat = new THREE.MeshPhysicalMaterial({ color: 0x5c2e14, roughness: 0.16, clearcoat: 0.85 });
  const mallowMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.72 });

  for (const [mx, mz] of [
    [0.06, 0.2],
    [0.36, 0.14],
  ]) {
    const mug = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.078, 0.15, 10), mugMat);
    mug.position.set(mx, 1.08, mz);
    root.add(mug);
    const cocoa = new THREE.Mesh(new THREE.CylinderGeometry(0.076, 0.076, 0.02, 10), cocoaLiquidMat);
    cocoa.position.set(mx, 1.15, mz);
    root.add(cocoa);
    for (const [ox, oz] of [
      [-0.025, 0.015],
      [0.028, -0.02],
      [0.0, 0.028],
    ]) {
      const mallow = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.032, 0.036), mallowMat);
      mallow.position.set(mx + ox, 1.17, mz + oz);
      mallow.rotation.y = ox * 12;
      root.add(mallow);
    }
  }

  // Glowing desk lantern + glass marshmallow jar & peppermint stir-sticks on right side of counter
  const jarGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0xe6f7ff,
    roughness: 0.08,
    clearcoat: 0.9,
    transparent: true,
    opacity: 0.45,
  });
  const mallowJar = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.22, 10), jarGlassMat);
  mallowJar.position.set(0.56, 1.12, -0.14);
  const jarLid = new THREE.Mesh(new THREE.CylinderGeometry(0.102, 0.102, 0.035, 10), brassMat);
  jarLid.position.set(0.56, 1.24, -0.14);
  const jarCore = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.15, 8), mallowMat);
  jarCore.position.set(0.56, 1.1, -0.14);
  root.add(mallowJar, jarLid, jarCore);

  // Scalloped front awning valance & warm under-eave fairy bulbs
  for (let i = 0; i < stripeCount; i++) {
    const sx = -1.21 + (i + 0.5) * stripeW;
    const valance = new THREE.Mesh(
      new THREE.CylinderGeometry(stripeW * 0.48, stripeW * 0.48, 0.06, 10),
      i % 2 === 0 ? redVelvet : creamWool
    );
    valance.rotation.x = Math.PI / 2;
    valance.position.set(sx, 2.25, 0.68);
    root.add(valance);
    if (i % 2 === 1) {
      const eaveBulb = makeBulbMesh(0.038, 0xffd275, i * 0.8, 1.3, true);
      eaveBulb.position.set(sx, 2.16, 0.64);
      root.add(eaveBulb);
    }
  }

  const deskLanternCap = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.1, 6), brassMat);
  deskLanternCap.position.set(0.76, 1.32, 0.16);
  root.add(deskLanternCap);
  const deskLanternGlow = makeBulbMesh(0.095, 0xffbf58, 2.4, 1.25, false);
  deskLanternGlow.position.set(0.76, 1.19, 0.16);
  root.add(deskLanternGlow);

  enableShadows(root, true, true);
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh && (obj.userData.xmasBulb || obj.userData.xmasEmber)) {
      obj.castShadow = false;
      obj.receiveShadow = false;
    }
  });
  root.scale.setScalar(scale);
  return root;
}

/**
 * 14. Lightweight O(activeProps) animation updater for twinkling fairy bulbs & flickering flames.
 * Caches traversed refs inside `root.userData.__xmasAnimCache` so frame cost avoids scene traversal.
 */
export function animateChristmasProps(root: THREE.Object3D, time: number): void {
  const firstChild = root.children.length > 0 ? root.children[0] : null;
  const lastChild = root.children.length > 0 ? root.children[root.children.length - 1] : null;
  let cache = root.userData.__xmasAnimCache as XmasAnimCache | undefined;
  if (
    !cache ||
    cache.childCount !== root.children.length ||
    cache.firstChild !== firstChild ||
    cache.lastChild !== lastChild
  ) {
    const bulbs: CachedBulbRef[] = [];
    const flames: CachedFlameRef[] = [];
    const embers: CachedEmberRef[] = [];
    root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      const bulb = obj.userData.xmasBulb as XmasBulbTag | undefined;
      if (
        bulb &&
        (obj.material instanceof THREE.MeshStandardMaterial ||
          obj.material instanceof THREE.MeshPhysicalMaterial)
      ) {
        bulbs.push({
          mat: obj.material,
          phase: bulb.phase,
          baseIntensity: bulb.baseIntensity,
        });
      }
      const flame = obj.userData.xmasFlame as XmasFlameTag | undefined;
      if (flame) {
        flames.push({
          mesh: obj,
          phase: flame.phase,
          baseY: flame.baseY,
          baseScaleY: flame.baseScaleY,
        });
      }
      const ember = obj.userData.xmasEmber as XmasEmberTag | undefined;
      if (
        ember &&
        (obj.material instanceof THREE.MeshBasicMaterial ||
          obj.material instanceof THREE.MeshStandardMaterial)
      ) {
        embers.push({
          mesh: obj,
          mat: obj.material,
          tag: ember,
        });
      }
    });
    cache = { bulbs, flames, embers, childCount: root.children.length, firstChild, lastChild };
    root.userData.__xmasAnimCache = cache;
  }

  for (const b of cache.bulbs) {
    const twinkle = 0.78 + 0.22 * Math.sin(time * 3.1 + b.phase);
    b.mat.emissiveIntensity = Math.min(1.52, b.baseIntensity * twinkle);
  }

  for (const f of cache.flames) {
    const waveA = Math.sin(time * 8.4 + f.phase);
    const waveB = Math.cos(time * 13.7 + f.phase * 1.4);
    const scaleY = f.baseScaleY * (0.86 + 0.24 * waveA + 0.1 * waveB);
    f.mesh.scale.set(1 + 0.08 * waveB, scaleY, 1 - 0.08 * waveB);
    f.mesh.position.y = f.baseY + (scaleY - f.baseScaleY) * 0.12;
  }

  for (const em of cache.embers) {
    const t = em.tag;
    const u = (t.phase + time * t.speed) % 1;
    em.mesh.position.set(
      t.baseX + Math.sin(time * 3.2 + t.phase * 6.28) * t.sway * u,
      t.baseY + t.rise * u,
      t.baseZ + Math.cos(time * 2.7 + t.phase * 6.28) * t.sway * u
    );
    em.mesh.scale.setScalar(t.baseScale * (1.1 - u * 0.65));
    em.mat.opacity = Math.sin(u * Math.PI) * 0.9;
  }
}
