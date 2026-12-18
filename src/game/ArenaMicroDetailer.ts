import * as THREE from 'three';
import type { MapId } from '../../shared/types';
import {
  createRealisticTree,
  createSculptedArchway,
  enableShadows,
  makePbrMaterial,
  tagSharedPbr,
} from './PbrAssetLibrary';
import {
  animateChristmasProps,
  createChristmasWreath,
  createFairyLightStrand,
  createGiftBox,
  createHotCocoaStand,
} from './ChristmasAssetLibrary';
import { getStudioPrimitiveGeometry } from './StudioAssetLibrary';

export interface MicroDetailHandle {
  update(dt: number, time: number): void;
}

type UpdaterFn = (dt: number, time: number) => void;

const detailTexCache = new Map<string, THREE.Texture>();

function getSharedDetailTexture(
  key: string,
  size: number,
  paint: (ctx: CanvasRenderingContext2D, s: number) => void,
  repeatX = 1,
  repeatY = 1,
  srgb = true
): THREE.Texture {
  const fullKey = `${key}:${repeatX.toFixed(2)}:${repeatY.toFixed(2)}`;
  const cached = detailTexCache.get(fullKey);
  if (cached) return cached;

  const baseKey = `${key}:base`;
  let baseTex = detailTexCache.get(baseKey);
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
          tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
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
      const data = new Uint8Array([230, 230, 235, 255, 200, 205, 210, 255, 200, 205, 210, 255, 230, 230, 235, 255]);
      const fallback = new THREE.DataTexture(data, 2, 2, THREE.RGBAFormat);
      fallback.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      fallback.wrapS = THREE.RepeatWrapping;
      fallback.wrapT = THREE.RepeatWrapping;
      fallback.needsUpdate = true;
      baseTex = tagSharedPbr(fallback);
    }
    detailTexCache.set(baseKey, baseTex);
  }

  if (Math.abs(repeatX - 1) < 1e-4 && Math.abs(repeatY - 1) < 1e-4) {
    return baseTex;
  }

  const clone = baseTex.clone();
  clone.repeat.set(repeatX, repeatY);
  clone.needsUpdate = true;
  tagSharedPbr(clone);
  detailTexCache.set(fullKey, clone);
  return clone;
}

function getDrainGrateTexture(): THREE.Texture {
  return getSharedDetailTexture('micro-drain-grate', 256, (ctx, s) => {
    ctx.clearRect(0, 0, s, s);
    ctx.fillStyle = '#3c3022';
    ctx.beginPath();
    ctx.arc(s / 2, s / 2, s * 0.46, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#d4a348';
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.arc(s / 2, s / 2, s * 0.42, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = '#b8862d';
    ctx.lineWidth = 7;
    for (let i = -3; i <= 3; i++) {
      const y = s / 2 + i * 24;
      const halfW = Math.sqrt(Math.max(0, (s * 0.36) ** 2 - (i * 24) ** 2));
      ctx.beginPath();
      ctx.moveTo(s / 2 - halfW, y);
      ctx.lineTo(s / 2 + halfW, y);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(s / 2, s * 0.14);
    ctx.lineTo(s / 2, s * 0.86);
    ctx.stroke();
  });
}

function getGaugeDialTexture(): THREE.Texture {
  return getSharedDetailTexture('micro-gauge-dial', 128, (ctx, s) => {
    ctx.fillStyle = '#f8f5ec';
    ctx.beginPath();
    ctx.arc(s / 2, s / 2, s * 0.48, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#252b34';
    ctx.lineWidth = 5;
    ctx.stroke();

    // Danger red sector
    ctx.strokeStyle = '#e03131';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(s / 2, s / 2, s * 0.34, -0.35, 0.75);
    ctx.stroke();

    // Tick marks
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 3;
    for (let i = 0; i <= 8; i++) {
      const a = Math.PI * 0.75 + (i / 8) * Math.PI * 1.5;
      ctx.beginPath();
      ctx.moveTo(s / 2 + Math.cos(a) * s * 0.28, s / 2 + Math.sin(a) * s * 0.28);
      ctx.lineTo(s / 2 + Math.cos(a) * s * 0.38, s / 2 + Math.sin(a) * s * 0.38);
      ctx.stroke();
    }

    // Dial needle & brass hub
    ctx.strokeStyle = '#d92638';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(s / 2, s / 2);
    ctx.lineTo(s * 0.72, s * 0.32);
    ctx.stroke();
    ctx.fillStyle = '#22262e';
    ctx.beginPath();
    ctx.arc(s / 2, s / 2, 6, 0, Math.PI * 2);
    ctx.fill();
  });
}

function getSignpostTexture(label: string, accent: string): THREE.Texture {
  return getSharedDetailTexture(`micro-sign-${label}-${accent}`, 256, (ctx, s) => {
    ctx.fillStyle = '#5c361c';
    ctx.fillRect(0, 0, s, s);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 10;
    ctx.strokeRect(8, 8, s - 16, s - 16);
    ctx.fillStyle = '#fff3d6';
    ctx.font = '800 38px "Baloo 2", "Be Vietnam Pro", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, s / 2, s / 2);
  });
}

function getSponsorLedTexture(text: string, bgHex: string, fgHex: string): THREE.Texture {
  return getSharedDetailTexture(`micro-led-${text}-${bgHex}`, 512, (ctx, s) => {
    ctx.fillStyle = bgHex;
    ctx.fillRect(0, 0, s, s);
    ctx.strokeStyle = fgHex;
    ctx.lineWidth = 10;
    ctx.strokeRect(10, 10, s - 20, s - 20);
    ctx.fillStyle = fgHex;
    ctx.font = '900 54px "Baloo 2", "Be Vietnam Pro", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, s / 2, s / 2);
  });
}

function getPeppermintCogTexture(): THREE.Texture {
  return getSharedDetailTexture('micro-peppermint-cog', 256, (ctx, s) => {
    const cx = s / 2;
    const cy = s / 2;
    ctx.fillStyle = '#fff9f5';
    ctx.fillRect(0, 0, s, s);
    const wedges = 8;
    for (let i = 0; i < wedges; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#e0243c' : '#fff9f5';
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, s * 0.72, (i / wedges) * Math.PI * 2, ((i + 1) / wedges) * Math.PI * 2);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = '#f6c851';
    ctx.beginPath();
    ctx.arc(cx, cy, s * 0.16, 0, Math.PI * 2);
    ctx.fill();
  });
}

function getIceCreaseDecalTexture(colorHex: string): THREE.Texture {
  return getSharedDetailTexture(`micro-ice-crease-${colorHex}`, 256, (ctx, s) => {
    ctx.clearRect(0, 0, s, s);
    // Crisp semi-circular hockey crease + faceoff arc ticks
    ctx.fillStyle = colorHex === '#dc2626' ? 'rgba(220, 38, 38, 0.22)' : 'rgba(37, 99, 235, 0.22)';
    ctx.beginPath();
    ctx.arc(s * 0.5, s * 0.5, s * 0.42, -Math.PI / 2, Math.PI / 2);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = colorHex;
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(s * 0.5, s * 0.5, s * 0.42, -Math.PI / 2, Math.PI / 2);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(s * 0.5, s * 0.05);
    ctx.lineTo(s * 0.5, s * 0.95);
    ctx.stroke();
  });
}

function getTelemetryRingTexture(): THREE.Texture {
  return getSharedDetailTexture('micro-telemetry-ring', 512, (ctx, s) => {
    ctx.clearRect(0, 0, s, s);
    const c = s / 2;
    ctx.strokeStyle = 'rgba(56, 232, 255, 0.72)';
    ctx.lineWidth = 4;
    ctx.setLineDash([18, 12]);
    ctx.beginPath();
    ctx.arc(c, c, s * 0.45, 0, Math.PI * 2);
    ctx.stroke();

    ctx.setLineDash([]);
    ctx.strokeStyle = 'rgba(168, 85, 247, 0.55)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(c, c, s * 0.39, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = '#7ef9ff';
    ctx.lineWidth = 3;
    for (let i = 0; i < 36; i++) {
      const a = (i / 36) * Math.PI * 2;
      const r0 = s * 0.4;
      const r1 = s * (i % 3 === 0 ? 0.48 : 0.44);
      ctx.beginPath();
      ctx.moveTo(c + Math.cos(a) * r0, c + Math.sin(a) * r0);
      ctx.lineTo(c + Math.cos(a) * r1, c + Math.sin(a) * r1);
      ctx.stroke();
    }
  });
}

function createPressureGauge(radius = 0.16): THREE.Group {
  const g = new THREE.Group();
  const brassMat = makePbrMaterial('brushedGoldMetal', { roughness: 0.24, metalness: 0.86 });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius * 1.06, radius * 0.45, 14), brassMat);
  body.rotation.x = Math.PI / 2;
  const face = new THREE.Mesh(
    new THREE.CircleGeometry(radius * 0.84, 16),
    new THREE.MeshStandardMaterial({ map: getGaugeDialTexture(), roughness: 0.3 })
  );
  face.position.z = radius * 0.24;
  g.add(body, face);
  return g;
}

function createValveWheel(radius = 0.18, colorHex = 0xd62828): THREE.Group {
  const g = new THREE.Group();
  const mat = makePbrMaterial('ceramicGlazeBrass', { color: colorHex, roughness: 0.34, metalness: 0.45 });
  const rim = new THREE.Mesh(new THREE.TorusGeometry(radius, radius * 0.18, 7, 16), mat);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.24, radius * 0.24, radius * 0.28, 10), mat);
  hub.rotation.x = Math.PI / 2;
  g.add(rim, hub);
  for (let i = 0; i < 3; i++) {
    const spoke = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.08, radius * 0.08, radius * 1.9, 6), mat);
    spoke.rotation.z = (i * Math.PI) / 3;
    g.add(spoke);
  }
  return g;
}

function createRopeCoil(radius = 0.36, turns = 4): THREE.Group {
  const g = new THREE.Group();
  const ropeMat = makePbrMaterial('stitchedLeather', { color: 0xd4b27c, roughness: 0.9, metalness: 0 });
  for (let i = 0; i < turns; i++) {
    const r = radius * (1 - i * 0.14);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.048, 7, 16), ropeMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.04 + i * 0.055;
    g.add(ring);
  }
  return g;
}

function createPennantBanner(
  width: number,
  height: number,
  colorHex: number,
  trimHex = 0xf4c542
): { group: THREE.Group; flagMesh: THREE.Mesh; basePositions: Float32Array } {
  const group = new THREE.Group();
  const geo = new THREE.PlaneGeometry(width, height, 8, 2);
  geo.translate(width * 0.5, 0, 0);
  const basePositions = new Float32Array((geo.attributes.position.array as Float32Array).length);
  basePositions.set(geo.attributes.position.array as Float32Array);

  const mat = new THREE.MeshStandardMaterial({
    color: colorHex,
    roughness: 0.65,
    side: THREE.DoubleSide,
  });
  const flagMesh = new THREE.Mesh(geo, mat);
  group.add(flagMesh);

  const trim = new THREE.Mesh(
    new THREE.BoxGeometry(0.05, height * 1.05, 0.04),
    makePbrMaterial('brushedGoldMetal', { color: trimHex })
  );
  group.add(trim);
  return { group, flagMesh, basePositions };
}

function updateFlagFlutter(flagMesh: THREE.Mesh, basePositions: Float32Array, time: number, phase: number, amp = 0.12): void {
  const pos = flagMesh.geometry.attributes.position as THREE.BufferAttribute;
  const arr = pos.array as Float32Array;
  for (let i = 0; i < arr.length; i += 3) {
    const bx = basePositions[i];
    const by = basePositions[i + 1];
    const u = Math.max(0, bx);
    arr[i + 2] = Math.sin(time * 7.2 + u * 4.2 + phase) * amp * u + Math.cos(time * 4.5 + by * 3) * amp * 0.25 * u;
  }
  pos.needsUpdate = true;
}

function attachSteamSystem(
  parent: THREE.Object3D,
  emitters: Array<{ x: number; y: number; z: number; rise: number; driftX: number; driftZ: number; scale: number; speed: number }>,
  colorHex: number,
  updaters: UpdaterFn[],
  maxOpacity = 0.42
): void {
  const geo = new THREE.SphereGeometry(0.18, 7, 6);
  const puffs: Array<{
    mesh: THREE.Mesh;
    mat: THREE.MeshBasicMaterial;
    em: (typeof emitters)[number];
    phase: number;
  }> = [];

  emitters.forEach((em, eIdx) => {
    for (let i = 0; i < 4; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      parent.add(mesh);
      puffs.push({ mesh, mat, em, phase: (i / 4 + eIdx * 0.27) % 1 });
    }
  });

  updaters.push((_dt, time) => {
    for (const p of puffs) {
      const u = (p.phase + time * p.em.speed) % 1;
      p.mesh.position.set(
        p.em.x + p.em.driftX * u + Math.sin(time * 2.5 + p.phase * 6) * 0.14 * u,
        p.em.y + p.em.rise * u,
        p.em.z + p.em.driftZ * u + Math.cos(time * 2.1 + p.phase * 6) * 0.12 * u
      );
      p.mesh.scale.setScalar(p.em.scale * (0.45 + u * 1.15));
      p.mat.opacity = Math.sin(u * Math.PI) * maxOpacity;
    }
  });
}

function attachAmbientMotesSystem(
  parent: THREE.Object3D,
  specs: Array<{
    x: number;
    y: number;
    z: number;
    rise: number;
    sway: number;
    scale: number;
    speed: number;
  }>,
  colorHex: number,
  updaters: UpdaterFn[],
  kind: 'crystal' | 'bubble' = 'crystal',
  maxOpacity = 0.74
): void {
  const geo =
    kind === 'bubble'
      ? new THREE.SphereGeometry(0.085, 8, 6)
      : new THREE.OctahedronGeometry(0.075, 0);
  const motes: Array<{
    mesh: THREE.Mesh;
    mat: THREE.MeshBasicMaterial;
    sp: (typeof specs)[number];
    phase: number;
  }> = [];

  specs.forEach((sp, idx) => {
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: kind === 'crystal' ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    parent.add(mesh);
    motes.push({ mesh, mat, sp, phase: (idx * 0.193) % 1 });
  });

  updaters.push((_dt, time) => {
    for (let i = 0; i < motes.length; i++) {
      const m = motes[i];
      const u = (m.phase + time * m.sp.speed) % 1;
      const wobbleAngle = time * 2.6 + i * 1.37;
      m.mesh.position.set(
        m.sp.x + Math.sin(wobbleAngle) * m.sp.sway,
        m.sp.y + m.sp.rise * u,
        m.sp.z + Math.cos(wobbleAngle * 0.85) * m.sp.sway
      );
      const pulse = kind === 'bubble' ? 0.65 + u * 0.65 : 0.6 + 0.45 * Math.sin(time * 6.4 + i);
      m.mesh.scale.setScalar(m.sp.scale * pulse);
      if (kind === 'crystal') {
        m.mesh.rotation.y = time * 1.8 + i;
        m.mesh.rotation.x = time * 1.2 + i * 0.5;
      }
      m.mat.opacity = Math.sin(u * Math.PI) * maxOpacity;
    }
  });
}

function attachSakuraPetalsSystem(
  parent: THREE.Object3D,
  center: { x: number; y: number; z: number },
  spread: { rx: number; fall: number; rz: number },
  count: number,
  updaters: UpdaterFn[]
): void {
  const petalGeo = new THREE.PlaneGeometry(0.15, 0.095);
  const colors = [0xffb7d5, 0xff9ec7, 0xffd6e8];
  const petals: Array<{
    mesh: THREE.Mesh;
    mat: THREE.MeshBasicMaterial;
    ox: number;
    oz: number;
    speed: number;
    phase: number;
  }> = [];

  for (let i = 0; i < count; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: colors[i % colors.length],
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(petalGeo, mat);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    parent.add(mesh);
    const a = (i / count) * Math.PI * 2 + (i % 3) * 0.41;
    const rad = 0.25 + ((i * 7) % 11) / 11 * 0.75;
    petals.push({
      mesh,
      mat,
      ox: Math.cos(a) * spread.rx * rad,
      oz: Math.sin(a) * spread.rz * rad,
      speed: 0.14 + (i % 4) * 0.035,
      phase: (i / count) % 1,
    });
  }

  updaters.push((_dt, time) => {
    for (let i = 0; i < petals.length; i++) {
      const p = petals[i];
      const u = (p.phase + time * p.speed) % 1;
      p.mesh.position.set(
        center.x + p.ox + Math.sin(time * 1.7 + i) * 0.55 + u * 0.65,
        center.y - spread.fall * u,
        center.z + p.oz + Math.cos(time * 1.4 + i * 0.8) * 0.42
      );
      p.mesh.rotation.set(
        time * 1.9 + i,
        time * 1.3 + i * 0.7,
        Math.sin(time * 2.4 + i) * 0.85
      );
      p.mat.opacity = Math.sin(u * Math.PI) * 0.86;
    }
  });
}

function attachRailSparksSystem(
  parent: THREE.Object3D,
  contacts: Array<{ x: number; y: number; z: number }>,
  updaters: UpdaterFn[]
): void {
  const sparkGeo = new THREE.BoxGeometry(0.26, 0.032, 0.032);
  const sparks: Array<{
    mesh: THREE.Mesh;
    mat: THREE.MeshBasicMaterial;
    c: { x: number; y: number; z: number };
    lift: number;
    flareZ: number;
    phase: number;
  }> = [];

  contacts.forEach((c, cIdx) => {
    for (let k = 0; k < 3; k++) {
      const mat = new THREE.MeshBasicMaterial({
        color: k === 0 ? 0xfff3b0 : 0xff8c24,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(sparkGeo, mat);
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      parent.add(mesh);
      sparks.push({
        mesh,
        mat,
        c,
        lift: 0.22 + k * 0.11,
        flareZ: (c.z >= 0 ? 1 : -1) * (0.14 + k * 0.09),
        phase: (cIdx * 0.21 + k * 0.31) % 1,
      });
    }
  });

  updaters.push((_dt, time) => {
    for (let i = 0; i < sparks.length; i++) {
      const s = sparks[i];
      const burstGate = Math.sin(time * 4.8 + i * 0.9);
      const u = (s.phase + time * 3.4) % 1;
      s.mesh.position.set(
        s.c.x - u * 1.45,
        s.c.y + Math.sin(u * Math.PI) * s.lift,
        s.c.z + s.flareZ * u
      );
      s.mesh.scale.set(0.6 + (1 - u) * 0.9, 1, 1);
      s.mat.opacity = burstGate > -0.15 ? (1 - u) * 0.88 : 0;
    }
  });
}

function addHangingLantern(
  parent: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  colorHex: number,
  updaters: UpdaterFn[],
  phase = 0
): THREE.Group {
  const pivot = new THREE.Group();
  pivot.position.set(x, y, z);

  const brassMat = makePbrMaterial('brushedGoldMetal');
  const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.22, 6), brassMat);
  cord.position.y = -0.11;
  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.11, 6), brassMat);
  cap.position.y = -0.23;
  const glassMat = new THREE.MeshStandardMaterial({
    color: colorHex,
    emissive: colorHex,
    emissiveIntensity: 1.24,
    roughness: 0.22,
  });
  const bulb = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.08, 0.2, 6), glassMat);
  bulb.position.y = -0.35;
  bulb.castShadow = false;
  bulb.receiveShadow = false;
  const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.06, 0.05, 6), brassMat);
  foot.position.y = -0.47;

  pivot.add(cord, cap, bulb, foot);
  parent.add(pivot);

  updaters.push((_dt, time) => {
    pivot.rotation.z = Math.sin(time * 2.1 + phase) * 0.09;
    pivot.rotation.x = Math.cos(time * 1.7 + phase) * 0.05;
    glassMat.emissiveIntensity = 1.12 + 0.2 * Math.sin(time * 4.2 + phase);
  });

  return pivot;
}

function buildPlazaDetails(parent: THREE.Group, updaters: UpdaterFn[]): void {
  const stoneMat = makePbrMaterial('cobblestonePark', { color: 0xb6b0a6, repeatX: 2, repeatY: 2 });
  const brassMat = makePbrMaterial('brushedGoldMetal', { color: 0xd9a742 });
  const pineMat = makePbrMaterial('pineNeedles');
  const snowMat = makePbrMaterial('snowDriftFrost');
  const oakMat = makePbrMaterial('agedOakPlanks');

  // 1. Flush brass cobblestone drainage grates at y = 0.004 (strictly zero obstruction)
  const grateMat = new THREE.MeshStandardMaterial({
    map: getDrainGrateTexture(),
    transparent: true,
    roughness: 0.42,
    metalness: 0.62,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const grateGeo = new THREE.CircleGeometry(0.54, 20).rotateX(-Math.PI / 2);
  for (const [gx, gz] of [
    [-8.4, -6.5],
    [8.4, -6.5],
    [-8.4, 6.5],
    [8.4, 6.5],
  ]) {
    const grate = new THREE.Mesh(grateGeo, grateMat);
    grate.position.set(gx, 0.004, gz);
    grate.receiveShadow = true;
    parent.add(grate);
  }

  // 2. Snow-dusted spiral topiaries in carved stone planters strictly outside courtyard (y = -2.2 ground)
  for (const [px, pz] of [
    [-12.15, -4.6],
    [12.15, -4.6],
    [-12.15, 4.6],
    [12.15, 4.6],
  ]) {
    const pg = new THREE.Group();
    pg.position.set(px, -2.2, pz);

    const plinth = new THREE.Mesh(new THREE.BoxGeometry(1.3, 2.15, 1.3), stoneMat);
    plinth.position.y = 1.075;
    const basin = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.42, 1.48), stoneMat);
    basin.position.y = 2.34;
    const brassRing = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.08, 1.52), brassMat);
    brassRing.position.y = 2.52;
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 0.75, 8), oakMat);
    trunk.position.y = 2.85;
    const lowerBall = new THREE.Mesh(new THREE.SphereGeometry(0.46, 12, 10), pineMat);
    lowerBall.position.y = 3.18;
    const lowerSnow = new THREE.Mesh(new THREE.SphereGeometry(0.47, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.42), snowMat);
    lowerSnow.position.y = 3.21;
    const upperCone = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.78, 10), pineMat);
    upperCone.position.y = 3.84;
    const tipSnow = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.36, 10), snowMat);
    tipSnow.position.y = 4.08;
    const bow = createChristmasWreath(0.24);
    bow.position.set(0, 2.34, px < 0 ? 0.76 : -0.76);
    if (px > 0) bow.rotation.y = Math.PI;

    pg.add(plinth, basin, brassRing, trunk, lowerBall, lowerSnow, upperCone, tipSnow, bow);
    enableShadows(pg, true, true);
    parent.add(pg);
  }

  // 3. Wooden Holiday Village Signposts with hanging brass lanterns (strictly outside walkable bounds)
  const signConfigs: Array<{ x: number; z: number; rotY: number; text: string; accent: string }> = [
    { x: -12.9, z: 7.6, rotY: 0.45, text: 'CHỢ NOEL', accent: '#f4c542' },
    { x: 12.9, z: 7.6, rotY: 2.68, text: 'CA CAO ẤM', accent: '#ff7b6b' },
  ];
  signConfigs.forEach((sc, idx) => {
    const sg = new THREE.Group();
    sg.position.set(sc.x, -2.2, sc.z);
    sg.rotation.y = sc.rotY;

    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 4.1, 8), oakMat);
    post.position.y = 2.05;
    const arm = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.1, 0.1), oakMat);
    arm.position.set(0.52, 3.85, 0);
    const board = new THREE.Mesh(
      new THREE.BoxGeometry(1.38, 0.44, 0.08),
      new THREE.MeshStandardMaterial({ map: getSignpostTexture(sc.text, sc.accent), roughness: 0.58 })
    );
    board.position.set(0.22, 3.35, 0.12);
    board.rotation.z = 0.06;
    sg.add(post, arm, board);
    enableShadows(sg, true, true);
    addHangingLantern(sg, 0.96, 3.82, 0, 0xffc864, updaters, idx * 1.4);
    parent.add(sg);
  });

  // 4. Cozy steaming Hot Cocoa Stand on dedicated snowy veranda deck outside courtyard (6.4, -2.2, -11.5)
  const veranda = new THREE.Group();
  veranda.position.set(6.4, -2.2, -11.5);
  veranda.rotation.y = -0.32;
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.85, 2.5), stoneMat);
  plinth.position.y = 0.925;
  const deck = new THREE.Mesh(new THREE.BoxGeometry(3.55, 0.16, 2.65), oakMat);
  deck.position.y = 1.92;
  veranda.add(plinth, deck);

  const cocoaStand = createHotCocoaStand(1.18);
  cocoaStand.position.set(0, 2.0, 0);
  veranda.add(cocoaStand);

  const giftExtra = createGiftBox(0xc91e32, 0xf4c542, 0.44, 'striped');
  giftExtra.position.set(1.38, 2.0, 0.58);
  giftExtra.rotation.y = 0.4;
  veranda.add(giftExtra);
  enableShadows(veranda, true, true);
  parent.add(veranda);

  // Drifting cocoa kettle & mug steam wisps
  attachSteamSystem(
    veranda,
    [
      { x: -0.45, y: 3.55, z: 0.1, rise: 1.85, driftX: 0.35, driftZ: 0.25, scale: 0.72, speed: 0.48 },
      { x: 0.25, y: 3.35, z: 0.22, rise: 1.35, driftX: 0.25, driftZ: 0.2, scale: 0.55, speed: 0.58 },
    ],
    0xfff6eb,
    updaters,
    0.45
  );

  // 5. Warm rising cabin chimney smoke puffs & twinkling holiday embers around outer village backdrop
  attachSteamSystem(
    parent,
    [
      { x: -9.4, y: 2.35, z: -12.6, rise: 2.6, driftX: -0.45, driftZ: -0.35, scale: 0.95, speed: 0.42 },
      { x: 0.0, y: 2.85, z: -14.0, rise: 2.9, driftX: 0.35, driftZ: -0.4, scale: 1.08, speed: 0.38 },
      { x: 10.4, y: 2.35, z: -12.4, rise: 2.5, driftX: 0.48, driftZ: -0.35, scale: 0.92, speed: 0.44 },
    ],
    0xfff1e0,
    updaters,
    0.38
  );

  const plazaEmbers: Array<{ x: number; y: number; z: number; rise: number; sway: number; scale: number; speed: number }> = [];
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const rx = 12.6 + (i % 3) * 0.9;
    const rz = 9.8 + (i % 2) * 0.8;
    plazaEmbers.push({
      x: Math.cos(a) * rx,
      y: -0.4 + (i % 3) * 0.5,
      z: Math.sin(a) * rz,
      rise: 2.4 + (i % 3) * 0.5,
      sway: 0.26,
      scale: 0.85 + (i % 2) * 0.25,
      speed: 0.22 + (i % 4) * 0.05,
    });
  }
  attachAmbientMotesSystem(parent, plazaEmbers, 0xffd580, updaters, 'crystal', 0.72);
}

function buildSubmarineDetails(parent: THREE.Group, updaters: UpdaterFn[]): void {
  const hullSteelMat = makePbrMaterial('rivetedNavalSteel', { color: 0x1e354d, roughness: 0.46, metalness: 0.62 });
  const brassMat = makePbrMaterial('brushedGoldMetal', { color: 0xdca83b });
  const patinaMat = makePbrMaterial('carvedVolcanicBasalt', { color: 0x264b47, roughness: 0.85, metalness: 0.12 });

  // 1. Welded hull padeyes along outer hull gunwale flanks (|z| >= 4.38, outside walkable deck)
  const padeyeGeo = new THREE.TorusGeometry(0.11, 0.032, 6, 12);
  const plateGeo = new THREE.BoxGeometry(0.26, 0.14, 0.05);
  for (const side of [-1, 1]) {
    for (const px of [-9.4, -4.5, 4.5, 9.4]) {
      const plate = new THREE.Mesh(plateGeo, hullSteelMat);
      plate.position.set(px, -0.1, side * 4.34);
      const loop = new THREE.Mesh(padeyeGeo, brassMat);
      loop.position.set(px, -0.1, side * 4.39);
      parent.add(plate, loop);
    }
    for (const px of [-12.6, 12.6]) {
      const plate = new THREE.Mesh(plateGeo, hullSteelMat);
      plate.position.set(px, -0.12, side * 2.64);
      const loop = new THREE.Mesh(padeyeGeo, brassMat);
      loop.position.set(px, -0.12, side * 2.69);
      parent.add(plate, loop);
    }
  }

  // 2. Coiled braided mooring hawsers tucked strictly on outer bow/stern sponsons
  for (const [cx, cy, cz] of [
    [-13.85, -0.45, 2.75],
    [-13.85, -0.45, -2.75],
    [13.75, -0.45, 2.75],
    [13.75, -0.45, -2.75],
  ]) {
    const sponson = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.35, 0.25, 10), hullSteelMat);
    sponson.position.set(cx, cy - 0.12, cz);
    const coil = createRopeCoil(0.32, 4);
    coil.position.set(cx, cy, cz);
    parent.add(sponson, coil);
  }

  // 3. Brass pressure gauges & animated handwheel valves flush-mounted on Conning Tower walls
  const wheels: THREE.Group[] = [];
  for (const side of [-1, 1]) {
    const gauge = createPressureGauge(0.14);
    gauge.position.set(-0.85, 1.15, side * 1.695);
    if (side < 0) gauge.rotation.y = Math.PI;
    parent.add(gauge);

    const valve = createValveWheel(0.16, 0xd62828);
    valve.position.set(-1.55, 1.05, side * 1.7);
    parent.add(valve);
    wheels.push(valve);

    // Watertight hatch bolt collar on side bulkhead
    const hatchCollar = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.036, 8, 14), hullSteelMat);
    hatchCollar.position.set(-0.05, 0.72, side * 1.695);
    parent.add(hatchCollar);
    for (let b = 0; b < 8; b++) {
      const a = (b / 8) * Math.PI * 2;
      const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.045, 6), brassMat);
      bolt.rotation.x = Math.PI / 2;
      bolt.position.set(-0.05 + Math.cos(a) * 0.3, 0.72 + Math.sin(a) * 0.3, side * 1.705);
      parent.add(bolt);
    }
  }

  // 4. Waterline sea-salt patina strip around outer submerged hull
  for (const side of [-1, 1]) {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(20.9, 0.24, 0.1), patinaMat);
    strip.position.set(0, -0.96, side * 4.32);
    parent.add(strip);
    const endStrip = new THREE.Mesh(new THREE.BoxGeometry(4.0, 0.22, 0.1), patinaMat);
    endStrip.position.set(-12.0, -0.88, side * 2.62);
    const endStripBow = endStrip.clone();
    endStripBow.position.x = 12.0;
    parent.add(endStrip, endStripBow);
  }

  // 5. Fluttering mast pennant & blinking maritime nav strobes
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.06, 1.55, 8), hullSteelMat);
  mast.position.set(-1.95, 3.65, -1.45);
  parent.add(mast);

  const pennant = createPennantBanner(1.15, 0.42, 0xd62828, 0xf4c542);
  pennant.group.position.set(-1.95, 4.22, -1.45);
  pennant.group.rotation.y = Math.PI;
  parent.add(pennant.group);

  const strobeMats: THREE.MeshStandardMaterial[] = [];
  for (const side of [-1, 1]) {
    const col = side < 0 ? 0xff2a4b : 0x22e878;
    const mat = new THREE.MeshStandardMaterial({
      color: col,
      emissive: col,
      emissiveIntensity: 1.35,
      roughness: 0.18,
    });
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), mat);
    bulb.position.set(-1.95, 3.02, side * 1.68);
    bulb.castShadow = false;
    parent.add(bulb);
    strobeMats.push(mat);
  }

  // 6. Periodic bilge steam vents on outer hull flanks
  attachSteamSystem(
    parent,
    [
      { x: -4.2, y: -0.24, z: 4.38, rise: 1.35, driftX: -0.3, driftZ: 0.85, scale: 0.85, speed: 0.62 },
      { x: 4.2, y: -0.24, z: -4.38, rise: 1.35, driftX: -0.3, driftZ: -0.85, scale: 0.85, speed: 0.56 },
    ],
    0xe6f8ff,
    updaters,
    0.42
  );

  // 7. Rising animated sea bubbles along submerged ballast vents & bow hydroplanes
  const seaBubbles: Array<{ x: number; y: number; z: number; rise: number; sway: number; scale: number; speed: number }> = [];
  for (let i = 0; i < 22; i++) {
    const side = i % 2 === 0 ? 1 : -1;
    const isBow = i >= 16;
    const bx = isBow ? 13.6 + (i - 16) * 0.38 : -10.5 + (i % 16) * 1.42;
    const bz = side * (isBow ? 2.75 + (i % 3) * 0.25 : 4.52 + (i % 3) * 0.22);
    seaBubbles.push({
      x: bx,
      y: -1.68,
      z: bz,
      rise: 1.72,
      sway: 0.16,
      scale: 0.8 + (i % 3) * 0.32,
      speed: 0.42 + (i % 4) * 0.09,
    });
  }
  attachAmbientMotesSystem(parent, seaBubbles, 0xd9f7ff, updaters, 'bubble', 0.68);

  updaters.push((dt, time) => {
    updateFlagFlutter(pennant.flagMesh, pennant.basePositions, time, 0.2, 0.14);
    for (let i = 0; i < wheels.length; i++) {
      wheels[i].rotation.z += dt * (i === 0 ? 0.8 : -0.6);
    }
    const blinkA = Math.sin(time * 5.2) > 0.2 ? 1.42 : 0.22;
    const blinkB = Math.sin(time * 5.2 + Math.PI) > 0.2 ? 1.42 : 0.22;
    if (strobeMats[0]) strobeMats[0].emissiveIntensity = blinkA;
    if (strobeMats[1]) strobeMats[1].emissiveIntensity = blinkB;
  });
}

function buildIcebergDetails(parent: THREE.Group, updaters: UpdaterFn[]): void {
  const iceMat = makePbrMaterial('glacialIceCrystal', {
    color: 0x5be0ff,
    roughness: 0.16,
    clearcoat: 0.85,
    transparent: true,
    opacity: 0.78,
  });
  const deepIceMat = makePbrMaterial('glacialIceCrystal', {
    color: 0x1ea3cc,
    roughness: 0.2,
    clearcoat: 0.78,
    transparent: true,
    opacity: 0.84,
  });
  const frostMat = makePbrMaterial('snowDriftFrost');
  const crateMat = makePbrMaterial('agedOakPlanks', { color: 0xc28a52 });
  const brassMat = makePbrMaterial('brushedGoldMetal');
  const steelMat = makePbrMaterial('rivetedNavalSteel', { color: 0x4b5c70 });

  // 1. Translucent turquoise sub-surface ice shelves & crystalline icicle clusters strictly beneath center hex (r=6.2)
  const shelfGeo = new THREE.CylinderGeometry(2.1, 1.4, 0.45, 6);
  const icicleGeo = new THREE.ConeGeometry(0.14, 0.88, 5);
  const crystalGeo = new THREE.OctahedronGeometry(0.26, 0);

  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
    const sx = Math.cos(a) * 5.6;
    const sz = Math.sin(a) * 5.6;

    const shelf = new THREE.Mesh(shelfGeo, deepIceMat);
    shelf.position.set(sx, -1.12, sz);
    shelf.scale.set(1.15, 1, 0.75);
    shelf.rotation.y = -a;
    parent.add(shelf);

    // Hanging crystalline icicles strictly beneath center floe overhang (y = -0.35..-1.25)
    for (let k = -1; k <= 1; k++) {
      const ia = a + k * 0.14;
      const icicle = new THREE.Mesh(icicleGeo, iceMat);
      icicle.rotation.x = Math.PI;
      icicle.scale.set(0.85, 0.75 + Math.abs(k) * 0.25, 0.85);
      icicle.position.set(Math.cos(ia) * 5.45, -0.82, Math.sin(ia) * 5.45);
      parent.add(icicle);
    }

    // Sparkling frost crystal clusters clinging to submerged rim skirt
    for (let c = 0; c < 2; c++) {
      const crystal = new THREE.Mesh(crystalGeo, iceMat);
      crystal.scale.set(0.7, 1.85, 0.7);
      crystal.position.set(Math.cos(a + c * 0.18) * 5.85, -0.68, Math.sin(a + c * 0.18) * 5.85);
      crystal.rotation.set(0.45 * Math.sin(a), a, 0.35 * Math.cos(a));
      parent.add(crystal);
    }
  }

  // 2. Non-walkable Polar Research Supply & Anemometer Weather Station Platforms (r >= 16m, clear of 9.8+4.4=14.2m hexes!)
  const weatherRotors: THREE.Group[] = [];
  const arcticBeacons: THREE.MeshStandardMaterial[] = [];

  for (const [idx, [fx, fz]] of [
    [15.4, -10.8],
    [-15.6, -10.4],
  ].entries()) {
    const floe = new THREE.Group();
    floe.position.set(fx, -2.05, fz);

    const baseIce = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 3.0, 2.2, 6), deepIceMat);
    baseIce.position.y = -0.35;
    const snowCap = new THREE.Mesh(new THREE.CylinderGeometry(2.65, 2.6, 0.36, 6), frostMat);
    snowCap.position.y = 0.82;
    floe.add(baseIce, snowCap);

    // Sub-surface icicles under research floe
    for (let m = 0; m < 6; m++) {
      const ma = (m / 6) * Math.PI * 2;
      const ic = new THREE.Mesh(icicleGeo, iceMat);
      ic.rotation.x = Math.PI;
      ic.position.set(Math.cos(ma) * 2.25, 0.25, Math.sin(ma) * 2.25);
      floe.add(ic);
    }

    // Frozen polar research supply crates
    for (const [cx, cz, sc, ry] of [
      [-0.75, 0.4, 0.88, 0.24],
      [-0.1, 0.85, 0.68, -0.4],
    ]) {
      const crate = new THREE.Mesh(new THREE.BoxGeometry(sc, sc * 0.85, sc), crateMat);
      crate.position.set(cx, 1.0 + sc * 0.42, cz);
      crate.rotation.y = ry;
      const snowTop = new THREE.Mesh(new THREE.BoxGeometry(sc * 1.02, 0.1, sc * 1.02), frostMat);
      snowTop.position.set(cx, 1.0 + sc * 0.85, cz);
      snowTop.rotation.y = ry;
      floe.add(crate, snowTop);
    }

    // Spinning brass cup anemometer weather station mast
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.08, 2.35, 8), steelMat);
    mast.position.set(0.75, 2.15, -0.35);
    const crossBar = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.06, 0.06), steelMat);
    crossBar.position.set(0.75, 2.75, -0.35);
    floe.add(mast, crossBar);

    const rotor = new THREE.Group();
    rotor.position.set(0.75, 3.38, -0.35);
    const cupGeo = new THREE.SphereGeometry(0.11, 8, 6, 0, Math.PI);
    for (let c = 0; c < 3; c++) {
      const ca = (c / 3) * Math.PI * 2;
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.42, 6), brassMat);
      arm.rotation.z = Math.PI / 2;
      arm.rotation.y = ca;
      arm.position.set(Math.cos(ca) * 0.21, 0, -Math.sin(ca) * 0.21);
      const cup = new THREE.Mesh(cupGeo, brassMat);
      cup.position.set(Math.cos(ca) * 0.42, 0, -Math.sin(ca) * 0.42);
      cup.rotation.y = ca + Math.PI / 2;
      rotor.add(arm, cup);
    }
    floe.add(rotor);
    weatherRotors.push(rotor);

    const bMat = new THREE.MeshStandardMaterial({
      color: 0x38e8ff,
      emissive: 0x16c8ee,
      emissiveIntensity: 1.25,
      roughness: 0.2,
    });
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), bMat);
    beacon.position.set(1.12, 2.86, -0.35);
    beacon.castShadow = false;
    floe.add(beacon);
    arcticBeacons.push(bMat);

    // Sparkling frost crystal cluster beside crates
    for (let k = 0; k < 4; k++) {
      const cry = new THREE.Mesh(crystalGeo, iceMat);
      cry.scale.set(0.55, 1.55 + k * 0.2, 0.55);
      cry.position.set(-1.35 + k * 0.24, 1.18, -0.75 + (k % 2) * 0.35);
      cry.rotation.z = (k - 1.5) * 0.24;
      floe.add(cry);
    }

    enableShadows(floe, true, true);
    parent.add(floe);
    const floeIdx = idx;
    updaters.push((_dt, time) => {
      floe.position.y = -2.05 + Math.sin(time * 1.4 + floeIdx * 1.9) * 0.08;
    });
  }

  // 3. Drifting polar frost mist & sparkling glacial ice-crystal motes around outer floes
  attachSteamSystem(
    parent,
    [
      { x: -12.8, y: -1.45, z: -8.6, rise: 1.25, driftX: 1.3, driftZ: 0.5, scale: 1.35, speed: 0.34 },
      { x: 12.8, y: -1.45, z: -8.6, rise: 1.25, driftX: -1.3, driftZ: 0.5, scale: 1.35, speed: 0.32 },
      { x: 0.0, y: -1.45, z: -15.2, rise: 1.35, driftX: 0.85, driftZ: 0.35, scale: 1.45, speed: 0.3 },
    ],
    0xdff7ff,
    updaters,
    0.28
  );

  const glacialSparkles: Array<{ x: number; y: number; z: number; rise: number; sway: number; scale: number; speed: number }> = [];
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2;
    const r = 14.6 + (i % 3) * 1.15;
    glacialSparkles.push({
      x: Math.cos(a) * r,
      y: -0.9 + (i % 3) * 0.45,
      z: Math.sin(a) * r,
      rise: 2.1,
      sway: 0.3,
      scale: 0.85 + (i % 3) * 0.25,
      speed: 0.24 + (i % 4) * 0.05,
    });
  }
  attachAmbientMotesSystem(parent, glacialSparkles, 0x9ef3ff, updaters, 'crystal', 0.75);

  updaters.push((dt, time) => {
    for (let i = 0; i < weatherRotors.length; i++) {
      weatherRotors[i].rotation.y += dt * (4.6 + i * 0.9);
    }
    for (let i = 0; i < arcticBeacons.length; i++) {
      arcticBeacons[i].emissiveIntensity = Math.sin(time * 4.0 + i * 1.8) > 0.1 ? 1.38 : 0.25;
    }
  });
}

function buildSkywingDetails(parent: THREE.Group, updaters: UpdaterFn[]): void {
  // Attach directly onto planeGroup (first child Group) so wing/fuselage details tilt in sync!
  const planeHost =
    parent.children.find(
      (c) =>
        c instanceof THREE.Group &&
        c.name === '' &&
        c.children.some((ch) => Math.abs(ch.position.x - 7.6) < 0.2 && Math.abs(ch.position.y - 0.55) < 0.2)
    ) ?? parent;

  const alloyMat = makePbrMaterial('rivetedNavalSteel', { color: 0xc2ccd8, roughness: 0.28, metalness: 0.85 });
  const hatchMat = makePbrMaterial('rivetedNavalSteel', { color: 0x3b4554, roughness: 0.42, metalness: 0.68 });
  const exhaustGlowMat = new THREE.MeshStandardMaterial({
    color: 0xff8c38,
    emissive: 0xff5a14,
    emissiveIntensity: 1.28,
    roughness: 0.26,
  });

  // 1. Flush riveted inspection hatches on wing roots & fuselage (y = 0.004)
  const hatchGeo = new THREE.BoxGeometry(0.95, 0.006, 0.65);
  for (const [hx, hz] of [
    [-2.4, -5.0],
    [-2.4, 5.0],
    [1.8, -4.8],
    [1.8, 4.8],
    [-3.6, 1.4],
    [-3.6, -1.4],
  ]) {
    const hatch = new THREE.Mesh(hatchGeo, hatchMat);
    hatch.position.set(hx, 0.004, hz);
    hatch.receiveShadow = true;
    planeHost.add(hatch);
  }

  // 2. Pitot airspeed probes on nose & forward cockpit cheeks (strictly outside walkable bounds)
  const probeGeo = new THREE.CylinderGeometry(0.022, 0.032, 0.85, 8);
  for (const side of [-1, 1]) {
    const strut = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.08, 0.22), alloyMat);
    strut.position.set(9.45, -0.25, side * 2.75);
    const probe = new THREE.Mesh(probeGeo, alloyMat);
    probe.rotation.z = Math.PI / 2;
    probe.position.set(9.88, -0.25, side * 2.86);
    planeHost.add(strut, probe);
  }

  // 3. Radial engine exhaust collector glow rings behind all 4 wing engines
  const exRingGeo = new THREE.TorusGeometry(0.39, 0.045, 8, 16);
  for (const side of [-1, 1]) {
    for (const ezMag of [4.8, 8.6]) {
      const exRing = new THREE.Mesh(exRingGeo, exhaustGlowMat);
      exRing.rotation.y = Math.PI / 2;
      exRing.position.set(3.22, -0.48, side * ezMag);
      planeHost.add(exRing);
    }
  }

  // 4. Wingtip red/green aft aviation strobes & fluttering silk wind-ribbons
  const strobeMats: THREE.MeshStandardMaterial[] = [];
  const ribbons: Array<{ flagMesh: THREE.Mesh; basePositions: Float32Array; phase: number }> = [];

  for (const side of [-1, 1]) {
    const col = side < 0 ? 0xff2244 : 0x20f074;
    const sMat = new THREE.MeshStandardMaterial({
      color: col,
      emissive: col,
      emissiveIntensity: 1.4,
      roughness: 0.16,
    });
    const strobe = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 6), sMat);
    strobe.position.set(-2.25, 0.72, side * 12.04);
    strobe.castShadow = false;
    planeHost.add(strobe);
    strobeMats.push(sMat);

    const ribbon = createPennantBanner(2.35, 0.24, side < 0 ? 0xff4757 : 0x38bdf8, 0xffffff);
    ribbon.group.position.set(-2.35, 0.72, side * 12.06);
    ribbon.group.rotation.y = Math.PI;
    planeHost.add(ribbon.group);
    ribbons.push({ flagMesh: ribbon.flagMesh, basePositions: ribbon.basePositions, phase: side > 0 ? 0 : 1.7 });
  }

  const tailStrobeMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xffe4a8,
    emissiveIntensity: 1.38,
  });
  const tailStrobe = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), tailStrobeMat);
  tailStrobe.position.set(-9.9, 3.3, 0);
  tailStrobe.castShadow = false;
  planeHost.add(tailStrobe);
  strobeMats.push(tailStrobeMat);

  // 5. High-speed rushing horizon cloud wisps streaking past outer wingtips (|z| >= 13.8)
  const wispGeo = new THREE.SphereGeometry(0.42, 8, 6);
  const cloudWisps: Array<{
    mesh: THREE.Mesh;
    mat: THREE.MeshBasicMaterial;
    y: number;
    z: number;
    speed: number;
    phase: number;
    stretch: number;
  }> = [];
  for (let i = 0; i < 10; i++) {
    const side = i % 2 === 0 ? 1 : -1;
    const wMat = new THREE.MeshBasicMaterial({
      color: 0xf4faff,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const wMesh = new THREE.Mesh(wispGeo, wMat);
    wMesh.castShadow = false;
    wMesh.receiveShadow = false;
    parent.add(wMesh);
    cloudWisps.push({
      mesh: wMesh,
      mat: wMat,
      y: -1.2 + (i % 4) * 0.75,
      z: side * (13.8 + (i % 5) * 1.25),
      speed: 0.46 + (i % 3) * 0.14,
      phase: (i / 10) % 1,
      stretch: 4.2 + (i % 3) * 1.6,
    });
  }

  updaters.push((_dt, time) => {
    for (let i = 0; i < strobeMats.length; i++) {
      const cycle = (time * 2.2 + i * 0.35) % 1;
      const doublePulse = cycle < 0.08 || (cycle > 0.16 && cycle < 0.24);
      strobeMats[i].emissiveIntensity = doublePulse ? 1.48 : 0.22;
    }
    exhaustGlowMat.emissiveIntensity = 1.12 + 0.22 * Math.sin(time * 9.5);
    for (const r of ribbons) {
      updateFlagFlutter(r.flagMesh, r.basePositions, time * 1.45, r.phase, 0.06);
    }
    for (let i = 0; i < cloudWisps.length; i++) {
      const cw = cloudWisps[i];
      const u = (cw.phase + time * cw.speed) % 1;
      cw.mesh.position.set(22.0 - u * 46.0, cw.y, cw.z);
      cw.mesh.scale.set(cw.stretch, 0.42, 0.68);
      cw.mat.opacity = Math.sin(u * Math.PI) * 0.34;
    }
  });
}

function buildTrainDetails(parent: THREE.Group, updaters: UpdaterFn[]): void {
  const trainHost =
    parent.children.find(
      (c) =>
        c instanceof THREE.Group &&
        c.name === '' &&
        c.children.some((ch) => Math.abs(ch.position.x - 9.2) < 0.2)
    ) ?? parent;

  const brassMat = makePbrMaterial('brushedGoldMetal', { color: 0xdfb148 });
  const ironMat = makePbrMaterial('rivetedNavalSteel', { color: 0x262c36 });
  const lanternMat = new THREE.MeshStandardMaterial({
    color: 0xffe296,
    emissive: 0xffad38,
    emissiveIntensity: 1.24,
    roughness: 0.22,
  });

  // 1. Brass roof grab rails tucked under outer car eaves & flush roof ventilators (strictly clear of walkable decks)
  const railGeo = new THREE.CylinderGeometry(0.03, 0.03, 8.2, 8);
  const stanchionGeo = new THREE.CylinderGeometry(0.024, 0.024, 0.14, 6);
  for (const carX of [-9.2, 0]) {
    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(railGeo, brassMat);
      rail.rotation.z = Math.PI / 2;
      rail.position.set(carX, -0.14, side * 3.3);
      trainHost.add(rail);
      for (const sxOff of [-3.4, 0, 3.4]) {
        const st = new THREE.Mesh(stanchionGeo, brassMat);
        st.rotation.x = Math.PI / 2;
        st.position.set(carX + sxOff, -0.14, side * 3.24);
        trainHost.add(st);
      }
      // Side-eave brass torpedo exhaust cowls strictly below deck edge
      for (const vxOff of [-2.2, 2.2]) {
        const cowl = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.14, 10), brassMat);
        cowl.position.set(carX + vxOff, -0.18, side * 3.32);
        const cap = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.5), ironMat);
        cap.position.set(carX + vxOff, -0.11, side * 3.32);
        trainHost.add(cowl, cap);
      }
    }
  }

  // Flush riveted brass hatch vents on cab & cupola roofs (height <= 0.024m, zero trip obstruction)
  for (const [vx, vy, vz] of [
    [6.8, 1.011, 1.75],
    [6.8, 1.011, -1.75],
    [-10.2, 1.011, 1.45],
    [-10.2, 1.011, -1.45],
  ]) {
    const vent = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.26, 0.022, 12), brassMat);
    vent.position.set(vx, vy, vz);
    trainHost.add(vent);
  }

  // 2. Warm glowing clerestory coach windows & mini wreaths along carriage sides
  const trainWreathsGroup = new THREE.Group();
  trainHost.add(trainWreathsGroup);
  for (const carX of [-9.2, 0]) {
    for (const side of [-1, 1]) {
      for (const wx of [-2.8, -0.95, 0.95, 2.8]) {
        const frame = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.44, 0.08), brassMat);
        frame.position.set(carX + wx, -0.58, side * 3.22);
        const pane = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.32, 0.1), lanternMat);
        pane.position.set(carX + wx, -0.58, side * 3.23);
        pane.castShadow = false;
        trainHost.add(frame, pane);
      }
      const wreath = createChristmasWreath(0.26);
      wreath.position.set(carX, -0.56, side * 3.26);
      if (side < 0) wreath.rotation.y = Math.PI;
      trainWreathsGroup.add(wreath);
    }
  }
  updaters.push((_dt, time) => {
    animateChristmasProps(trainWreathsGroup, time);
  });

  // 3. Vintage railway signal lanterns on locomotive cheeks & swaying brass cabin bulkhead lanterns
  for (const side of [-1, 1]) {
    const locoLantern = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.32, 8), lanternMat);
    locoLantern.position.set(14.32, -0.35, side * 2.55);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.14, 8), brassMat);
    cap.position.set(14.32, -0.14, side * 2.55);
    trainHost.add(locoLantern, cap);

    // Swaying brass vestibule cabin lanterns outside gangway clearances (|z| = 2.62 > 1.35)
    for (const [bIdx, bx] of [-4.92, 4.28].entries()) {
      const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.06, 0.08), brassMat);
      bracket.position.set(bx, -0.22, side * 2.62);
      trainHost.add(bracket);
      addHangingLantern(trainHost, bx, -0.24, side * 2.66, 0xffca68, updaters, bIdx * 1.3 + side);
    }
  }

  // 4. Animated incandescent bogie wheel/rail friction sparks along steel rails (y = -1.82)
  attachRailSparksSystem(
    trainHost,
    [
      { x: -11.4, y: -1.82, z: 2.15 },
      { x: -11.4, y: -1.82, z: -2.15 },
      { x: -2.2, y: -1.82, z: 2.15 },
      { x: -2.2, y: -1.82, z: -2.15 },
      { x: 9.6, y: -1.82, z: 2.15 },
      { x: 9.6, y: -1.82, z: -2.15 },
    ],
    updaters
  );

  // 5. Extra billowing locomotive steam dome (above jump height) & cylinder relief steam wisps (outside deck)
  attachSteamSystem(
    trainHost,
    [
      { x: 13.68, y: 2.08, z: 0, rise: 1.65, driftX: -4.2, driftZ: 0.25, scale: 1.15, speed: 0.92 },
      { x: 13.9, y: -0.82, z: 3.45, rise: 0.55, driftX: -4.6, driftZ: 0.8, scale: 0.85, speed: 0.85 },
      { x: 13.9, y: -0.82, z: -3.45, rise: 0.55, driftX: -4.6, driftZ: -0.8, scale: 0.85, speed: 0.85 },
    ],
    0xfff6ec,
    updaters,
    0.45
  );
}

function buildVolcanoDetails(parent: THREE.Group, updaters: UpdaterFn[]): void {
  const basaltMat = makePbrMaterial('carvedVolcanicBasalt', { color: 0x261e24 });
  const ironMat = makePbrMaterial('rivetedNavalSteel', { color: 0x1d2028, roughness: 0.45, metalness: 0.78 });
  const fissureMat = new THREE.MeshStandardMaterial({
    color: 0xff8a24,
    emissive: 0xff4500,
    emissiveIntensity: 1.18,
    roughness: 0.35,
  });

  // 1. Flush glowing basalt cooling fissures & branching magma veins on main octagon floor (y = 0.004)
  const altarMagmaRing = new THREE.Mesh(
    new THREE.RingGeometry(1.52, 1.66, 24).rotateX(-Math.PI / 2),
    fissureMat
  );
  altarMagmaRing.position.y = 0.004;
  altarMagmaRing.castShadow = false;
  parent.add(altarMagmaRing);

  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.2;
    const fissure = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.004, 3.1), fissureMat);
    fissure.position.set(Math.cos(a) * 5.6, 0.004, Math.sin(a) * 5.6);
    fissure.rotation.y = -a + Math.PI / 2;
    fissure.castShadow = false;
    parent.add(fissure);

    // Forked secondary obsidian magma vein branching off main fissure
    const fork = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.004, 1.45), fissureMat);
    fork.position.set(Math.cos(a + 0.14) * 6.35, 0.004, Math.sin(a + 0.14) * 6.35);
    fork.rotation.y = -a + 1.05;
    fork.castShadow = false;
    parent.add(fork);
  }

  // 2. Sculpted magma stalagmites & volcanic vent chimneys strictly outside walkable octagons/hexes
  const ventEmitters: Array<{ x: number; y: number; z: number; rise: number; driftX: number; driftZ: number; scale: number; speed: number }> = [];
  for (const [vx, vz] of [
    [-11.2, -3.6],
    [11.2, -3.6],
    [-11.2, 3.6],
    [11.2, 3.6],
  ]) {
    const vg = new THREE.Group();
    vg.position.set(vx, -2.5, vz);

    const spire = new THREE.Mesh(new THREE.ConeGeometry(1.15, 2.8, 7), basaltMat);
    spire.position.y = 1.4;
    const ventMouth = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.62, 1.85, 7), basaltMat);
    ventMouth.position.set(0.5, 0.92, 0.35);
    const craterGlow = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.12, 8), fissureMat);
    craterGlow.position.set(0.5, 1.82, 0.35);
    craterGlow.castShadow = false;
    vg.add(spire, ventMouth, craterGlow);
    enableShadows(vg, true, true);
    parent.add(vg);

    ventEmitters.push({
      x: vx + 0.5,
      y: -0.6,
      z: vz + 0.35,
      rise: 2.8,
      driftX: (Math.random() - 0.5) * 0.4,
      driftZ: (Math.random() - 0.5) * 0.4,
      scale: 0.95,
      speed: 0.52,
    });
  }

  attachSteamSystem(parent, ventEmitters, 0xff8c42, updaters, 0.42);

  // 3. Suspended forged-iron rim chains strictly beneath octagon deck lip (y = -0.3..-0.95)
  const rEdge = 8.45;
  for (let i = 0; i < 8; i++) {
    const a0 = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const a1 = ((i + 1) / 8) * Math.PI * 2 + Math.PI / 8;
    const p0 = new THREE.Vector3(Math.cos(a0) * rEdge, -0.32, Math.sin(a0) * rEdge);
    const p1 = new THREE.Vector3(Math.cos(a1) * rEdge, -0.32, Math.sin(a1) * rEdge);
    const mid = new THREE.Vector3().addVectors(p0, p1).multiplyScalar(0.5);
    mid.y = -0.92;
    const curve = new THREE.CatmullRomCurve3([p0, mid, p1]);
    const chain = new THREE.Mesh(new THREE.TubeGeometry(curve, 12, 0.055, 6, false), ironMat);
    parent.add(chain);
  }

  // 4. Rising glowing volcanic ember motes & warm caldera haze around outer lava moat
  const lavaEmbers: Array<{ x: number; y: number; z: number; rise: number; sway: number; scale: number; speed: number }> = [];
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2;
    const r = 9.4 + (i % 4) * 1.15;
    lavaEmbers.push({
      x: Math.cos(a) * r,
      y: -1.8 + (i % 3) * 0.35,
      z: Math.sin(a) * r,
      rise: 3.4 + (i % 3) * 0.65,
      sway: 0.32,
      scale: 0.9 + (i % 3) * 0.3,
      speed: 0.32 + (i % 4) * 0.07,
    });
  }
  attachAmbientMotesSystem(parent, lavaEmbers, 0xff6e1a, updaters, 'crystal', 0.86);

  updaters.push((_dt, time) => {
    fissureMat.emissiveIntensity = 1.05 + 0.35 * Math.sin(time * 3.4);
  });
}

function buildStadiumDetails(parent: THREE.Group, updaters: UpdaterFn[]): void {
  const steelMat = makePbrMaterial('rivetedNavalSteel', { color: 0x334155 });
  const oakMat = makePbrMaterial('agedOakPlanks', { color: 0xa46a3c });

  // 1. Animated fluttering corner flags at pitch exterior corners (±12.25, 0, ±7.75)
  const poleGeo = new THREE.CylinderGeometry(0.032, 0.04, 1.45, 8);
  const poleMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.32 });
  const flags: Array<{ flagMesh: THREE.Mesh; basePositions: Float32Array; phase: number }> = [];

  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const fx = sx * 12.25;
      const fz = sz * 7.75;
      const pole = new THREE.Mesh(poleGeo, poleMat);
      pole.position.set(fx, 0.72, fz);
      parent.add(pole);

      const flag = createPennantBanner(0.68, 0.38, sx < 0 ? 0xff4757 : 0x2e86ff, 0xffd166);
      flag.group.position.set(fx, 1.24, fz);
      flag.group.rotation.y = sx < 0 ? 0 : Math.PI;
      parent.add(flag.group);
      flags.push({ flagMesh: flag.flagMesh, basePositions: flag.basePositions, phase: sx + sz });
    }
  }

  // 2. Sideline dugout benches w/ bottles & folded towels strictly behind north board (z = -9.15)
  for (const side of [-1, 1]) {
    const teamHex = side < 0 ? 0xe63946 : 0x2563eb;
    const dg = new THREE.Group();
    dg.position.set(side * 5.4, -0.25, -9.15);

    const frame = new THREE.Mesh(new THREE.BoxGeometry(3.8, 1.65, 1.05), steelMat);
    frame.position.y = 0.825;
    const canopy = new THREE.Mesh(
      new THREE.BoxGeometry(4.0, 0.12, 1.35),
      new THREE.MeshStandardMaterial({ color: teamHex, roughness: 0.38 })
    );
    canopy.position.set(0, 1.68, 0.12);
    const seat = new THREE.Mesh(new THREE.BoxGeometry(3.5, 0.12, 0.45), oakMat);
    seat.position.set(0, 0.48, 0.16);
    dg.add(frame, canopy, seat);

    // Water bottles & team towels on bench
    const bottleMat = new THREE.MeshPhysicalMaterial({ color: 0x38bdf8, roughness: 0.15, clearcoat: 0.85 });
    const towelMat = makePbrMaterial('knitWoolFabric', { color: teamHex });
    for (let b = 0; b < 3; b++) {
      const bottle = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.24, 8), bottleMat);
      bottle.position.set(-1.1 + b * 0.26, 0.66, 0.16);
      dg.add(bottle);
    }
    const towel = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.08, 0.32), towelMat);
    towel.position.set(0.85, 0.58, 0.16);
    dg.add(towel);

    enableShadows(dg, true, true);
    parent.add(dg);
  }

  // 3. Sideline broadcast camera cranes panning outside goal corners
  const cranes: THREE.Group[] = [];
  const recMats: THREE.MeshStandardMaterial[] = [];
  for (const sx of [-1, 1]) {
    const cg = new THREE.Group();
    cg.position.set(sx * 14.4, -0.25, -7.2);
    const tripod = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.48, 2.2, 6), steelMat);
    tripod.position.y = 1.1;
    const headPivot = new THREE.Group();
    headPivot.position.y = 2.3;
    const boom = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.24, 1.5), steelMat);
    boom.position.z = 0.45;
    const camBody = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.38, 0.72), steelMat);
    camBody.position.set(0, 0.16, 1.1);
    const recMat = new THREE.MeshStandardMaterial({
      color: 0xff2244,
      emissive: 0xff1e38,
      emissiveIntensity: 1.32,
    });
    const recLed = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 6), recMat);
    recLed.position.set(0, 0.4, 1.05);
    recLed.castShadow = false;
    headPivot.add(boom, camBody, recLed);
    cg.add(tripod, headPivot);
    parent.add(cg);
    cranes.push(headPivot);
    recMats.push(recMat);
  }

  // 4. Perimeter sponsor LED boards & floodlight lens-flare halos
  const ledLeft = new THREE.Mesh(
    new THREE.PlaneGeometry(10.5, 0.92),
    new THREE.MeshStandardMaterial({
      map: getSponsorLedTexture('FLUFFY BRAWL WINTER CUP', '#0f172a', '#ffd23f'),
      emissive: 0xffc83d,
      emissiveIntensity: 0.35,
    })
  );
  ledLeft.position.set(-6.0, 0.65, -10.05);
  const ledRight = new THREE.Mesh(
    new THREE.PlaneGeometry(10.5, 0.92),
    new THREE.MeshStandardMaterial({
      map: getSponsorLedTexture('FESTIVE ARENA 3D', '#1e1b4b', '#38e8ff'),
      emissive: 0x38bdf8,
      emissiveIntensity: 0.35,
    })
  );
  ledRight.position.set(6.0, 0.65, -10.05);
  parent.add(ledLeft, ledRight);

  const flareMats: THREE.MeshBasicMaterial[] = [];
  const flareGeo = new THREE.CircleGeometry(1.75, 20);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const fMat = new THREE.MeshBasicMaterial({
        color: 0xfff3c4,
        transparent: true,
        opacity: 0.2,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const flare = new THREE.Mesh(flareGeo, fMat);
      flare.position.set(sx * 15.1, 11.2, sz * 10.1);
      flare.lookAt(0, 0, 0);
      parent.add(flare);
      flareMats.push(fMat);
    }
  }

  updaters.push((_dt, time) => {
    for (const fl of flags) {
      updateFlagFlutter(fl.flagMesh, fl.basePositions, time, fl.phase, 0.12);
    }
    for (let i = 0; i < cranes.length; i++) {
      cranes[i].rotation.y = (i === 0 ? -0.45 : 0.45) + Math.sin(time * 0.8 + i) * 0.35;
      recMats[i].emissiveIntensity = Math.sin(time * 4.5 + i) > 0 ? 1.35 : 0.2;
    }
    for (let i = 0; i < flareMats.length; i++) {
      flareMats[i].opacity = 0.16 + 0.08 * Math.sin(time * 3.1 + i * 0.8);
    }
  });
}

function buildHotpotDetails(parent: THREE.Group, updaters: UpdaterFn[]): void {
  const bronzeMat = makePbrMaterial('brushedGoldMetal', { color: 0xd99e3c, roughness: 0.24, metalness: 0.84 });
  const bambooMat = makePbrMaterial('agedOakPlanks', { color: 0xd9a75a });
  const jugMat = makePbrMaterial('ceramicGlazeBrass', { color: 0x7c1d24, roughness: 0.24, clearcoat: 0.72 });

  // 1. Sculpted bronze dragon rim medallions around cauldron rim (rx=15.95, rz=9.95)
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
    const mx = Math.cos(a) * 15.95;
    const mz = Math.sin(a) * 9.95;
    const med = new THREE.Group();
    med.position.set(mx, -0.32, mz);
    med.lookAt(0, -0.32, 0);

    const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.14, 14), bronzeMat);
    disc.rotation.x = Math.PI / 2;
    const boss = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), bronzeMat);
    boss.position.z = -0.08;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.06, 7, 16), bronzeMat);
    ring.position.z = -0.14;
    med.add(disc, boss, ring);
    parent.add(med);
  }

  // 2. Bobbing lotus root / shiitake / chili / scallion slices simmering gently in open broth
  const lotusMat = new THREE.MeshStandardMaterial({ color: 0xf4dec0, roughness: 0.55 });
  const mushMat = new THREE.MeshStandardMaterial({ color: 0x5c3620, roughness: 0.62 });
  const chiliMat = new THREE.MeshStandardMaterial({ color: 0xe02418, roughness: 0.34 });
  const scallionMat = new THREE.MeshStandardMaterial({ color: 0x4fb87a, roughness: 0.45 });

  const bobbers: Array<{ mesh: THREE.Object3D; baseY: number; phase: number }> = [];
  const ingredientSpecs: Array<{ x: number; z: number; kind: 'lotus' | 'mush' | 'chili' | 'scallion' }> = [
    { x: -12.4, z: -4.8, kind: 'lotus' },
    { x: 12.4, z: 4.8, kind: 'mush' },
    { x: -3.1, z: 6.9, kind: 'chili' },
    { x: 3.1, z: -6.9, kind: 'scallion' },
    { x: -3.2, z: -6.9, kind: 'mush' },
    { x: 3.2, z: 6.9, kind: 'lotus' },
    { x: -12.2, z: 4.8, kind: 'scallion' },
    { x: 12.2, z: -4.8, kind: 'chili' },
  ];

  ingredientSpecs.forEach((sp, idx) => {
    const g = new THREE.Group();
    if (sp.kind === 'lotus') {
      const slice = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.14, 14), lotusMat);
      g.add(slice);
      for (let h = 0; h < 5; h++) {
        const ha = (h / 5) * Math.PI * 2;
        const hole = new THREE.Mesh(
          new THREE.CylinderGeometry(0.065, 0.065, 0.16, 8),
          new THREE.MeshBasicMaterial({ color: sp.x < 0 ? 0x9b1c1c : 0xd9a76a })
        );
        hole.position.set(Math.cos(ha) * 0.2, 0, Math.sin(ha) * 0.2);
        g.add(hole);
      }
    } else if (sp.kind === 'mush') {
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.38, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), mushMat);
      cap.scale.set(1, 0.72, 1);
      g.add(cap);
    } else if (sp.kind === 'chili') {
      const pod = new THREE.Mesh(new THREE.CapsuleGeometry(0.12, 0.48, 5, 8), chiliMat);
      pod.rotation.z = Math.PI / 2;
      g.add(pod);
    } else {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.08, 6, 12), scallionMat);
      ring.rotation.x = Math.PI / 2;
      g.add(ring);
    }
    g.position.set(sp.x, -0.74, sp.z);
    parent.add(g);
    bobbers.push({ mesh: g, baseY: -0.74, phase: idx * 0.9 });
  });

  // 3. Bamboo steamer baskets & ceramic soy-sauce jugs on outer banquet table (y = -4.2)
  const steamerEmitters: Array<{ x: number; y: number; z: number; rise: number; driftX: number; driftZ: number; scale: number; speed: number }> = [];
  for (const [bx, bz] of [
    [-19.2, -5.8],
    [19.2, -5.8],
  ]) {
    const sg = new THREE.Group();
    sg.position.set(bx, -4.2, bz);
    for (let t = 0; t < 2; t++) {
      const tier = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 1.45, 0.85, 16), bambooMat);
      tier.position.y = 0.425 + t * 0.86;
      const band = new THREE.Mesh(new THREE.TorusGeometry(1.46, 0.07, 6, 18), bronzeMat);
      band.rotation.x = Math.PI / 2;
      band.position.y = 0.78 + t * 0.86;
      sg.add(tier, band);
    }
    const lid = new THREE.Mesh(new THREE.ConeGeometry(1.5, 0.52, 16), bambooMat);
    lid.position.y = 1.98;
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 6), bronzeMat);
    knob.position.y = 2.24;
    sg.add(lid, knob);
    enableShadows(sg, true, true);
    parent.add(sg);

    steamerEmitters.push({
      x: bx,
      y: -1.85,
      z: bz,
      rise: 2.8,
      driftX: 0,
      driftZ: -0.35,
      scale: 1.25,
      speed: 0.42,
    });
  }

  for (const [jx, jz] of [
    [-18.6, 5.4],
    [18.6, 5.4],
  ]) {
    const jg = new THREE.Group();
    jg.position.set(jx, -4.2, jz);
    const body = new THREE.Mesh(new THREE.SphereGeometry(1.05, 12, 10), jugMat);
    body.scale.set(1, 1.35, 1);
    body.position.y = 1.3;
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.45, 0.65, 10), jugMat);
    neck.position.y = 2.75;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.08, 6, 12), bronzeMat);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 3.08;
    jg.add(body, neck, rim);
    enableShadows(jg, true, true);
    parent.add(jg);
  }

  attachSteamSystem(parent, steamerEmitters, 0xfff8ef, updaters, 0.34);

  // 4. Simmering 3D broth bubbles & rising savory steam wisps across BOTH spicy & clear bone compartments
  const spicyBubbles: Array<{ x: number; y: number; z: number; rise: number; sway: number; scale: number; speed: number }> = [];
  const clearBubbles: Array<{ x: number; y: number; z: number; rise: number; sway: number; scale: number; speed: number }> = [];
  for (const [bx, bz] of [
    [-11.8, -5.2],
    [-12.5, 0.0],
    [-11.6, 5.2],
    [-5.8, -7.2],
    [-5.8, 7.2],
    [-2.4, -6.4],
    [-2.4, 6.4],
    [-9.2, -6.6],
    [-9.2, 6.6],
    [-13.4, -2.6],
    [-13.4, 2.6],
    [-3.6, -7.8],
  ]) {
    spicyBubbles.push({ x: bx, y: -0.82, z: bz, rise: 0.22, sway: 0.08, scale: 1.05, speed: 0.85 });
    clearBubbles.push({ x: -bx, y: -0.82, z: bz, rise: 0.22, sway: 0.08, scale: 1.05, speed: 0.78 });
  }
  attachAmbientMotesSystem(parent, spicyBubbles, 0xff7838, updaters, 'bubble', 0.72);
  attachAmbientMotesSystem(parent, clearBubbles, 0xfff4d2, updaters, 'bubble', 0.68);

  attachSteamSystem(
    parent,
    [
      { x: -11.8, y: -0.68, z: -4.6, rise: 1.85, driftX: -0.25, driftZ: -0.2, scale: 0.92, speed: 0.36 },
      { x: 11.8, y: -0.68, z: -4.6, rise: 1.85, driftX: 0.25, driftZ: -0.2, scale: 0.92, speed: 0.34 },
      { x: -3.2, y: -0.68, z: -6.8, rise: 1.65, driftX: -0.15, driftZ: -0.25, scale: 0.82, speed: 0.4 },
      { x: 3.2, y: -0.68, z: -6.8, rise: 1.65, driftX: 0.15, driftZ: -0.25, scale: 0.82, speed: 0.38 },
    ],
    0xfff7ec,
    updaters,
    0.22
  );

  // 5. Imperial Dojo & Tatami Pavilion Veranda on North backdrop (z = -16.8, outside cauldron rz = 10.2)
  const dojoVeranda = new THREE.Group();
  dojoVeranda.position.set(0, -4.2, -16.8);
  const cedarMat = makePbrMaterial('agedOakPlanks', { color: 0x6f3d22, roughness: 0.62 });
  const tatamiMat = makePbrMaterial('knitWoolFabric', { color: 0x8ea865, roughness: 0.82 });
  const brocadeMat = makePbrMaterial('knitWoolFabric', { color: 0x1d2b24, roughness: 0.75 });

  const verandaDeck = new THREE.Mesh(new THREE.BoxGeometry(11.6, 0.38, 4.2), cedarMat);
  verandaDeck.position.y = 0.19;
  dojoVeranda.add(verandaDeck);

  // Layered tatami mats with dark woven brocade borders
  for (const tx of [-3.4, 0, 3.4]) {
    const border = new THREE.Mesh(new THREE.BoxGeometry(3.1, 0.06, 2.8), brocadeMat);
    border.position.set(tx, 0.41, 0.2);
    const matCore = new THREE.Mesh(new THREE.BoxGeometry(2.86, 0.07, 2.56), tatamiMat);
    matCore.position.set(tx, 0.415, 0.2);
    dojoVeranda.add(border, matCore);
  }

  const torii = createSculptedArchway('palace');
  torii.position.set(0, 0.38, -0.45);
  torii.scale.setScalar(1.08);
  dojoVeranda.add(torii);

  for (const sx of [-1, 1]) {
    const sakura = createRealisticTree('sakura', 1.18);
    sakura.position.set(sx * 5.2, 0.38, -0.35);
    sakura.rotation.y = sx * 0.5;
    dojoVeranda.add(sakura);

    // Bronze tripod incense censer emitting aromatic incense smoke wisps
    const censer = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.24, 0.42, 12), bronzeMat);
    censer.position.set(sx * 1.65, 0.62, 0.95);
    const censerRim = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.045, 6, 14), bronzeMat);
    censerRim.rotation.x = Math.PI / 2;
    censerRim.position.set(sx * 1.65, 0.83, 0.95);
    dojoVeranda.add(censer, censerRim);

    addHangingLantern(dojoVeranda, sx * 3.85, 3.45, 0.45, 0xff6b4a, updaters, sx * 1.1);
  }

  enableShadows(dojoVeranda, true, true);
  parent.add(dojoVeranda);

  // Aromatic incense smoke wisps + gently drifting pink sakura petals
  attachSteamSystem(
    dojoVeranda,
    [
      { x: -1.65, y: 0.92, z: 0.95, rise: 2.35, driftX: 0.22, driftZ: 0.14, scale: 0.38, speed: 0.34 },
      { x: 1.65, y: 0.92, z: 0.95, rise: 2.35, driftX: -0.22, driftZ: 0.14, scale: 0.38, speed: 0.32 },
    ],
    0xefe6ff,
    updaters,
    0.34
  );
  attachSakuraPetalsSystem(parent, { x: 0, y: 1.6, z: -16.4 }, { rx: 7.5, fall: 4.8, rz: 2.8 }, 26, updaters);

  updaters.push((_dt, time) => {
    for (const b of bobbers) {
      b.mesh.position.y = b.baseY + Math.sin(time * 3.1 + b.phase) * 0.075;
      b.mesh.rotation.y = time * 0.45 + b.phase;
      b.mesh.rotation.z = Math.sin(time * 2.4 + b.phase) * 0.14;
    }
  });
}

function buildPirateDetails(parent: THREE.Group, updaters: UpdaterFn[]): void {
  const shipsGroup = parent.children.find(
    (c) =>
      c instanceof THREE.Group &&
      c.name === '' &&
      c.children.some((ch) => Math.abs(ch.position.x - 7.4) < 0.2) &&
      c.children.some((ch) => Math.abs(ch.position.x + 7.4) < 0.2)
  );
  const shipHosts: Array<{ side: -1 | 1; host: THREE.Object3D }> = [];

  if (shipsGroup) {
    const port = shipsGroup.children.find((c) => c.position.x < -3);
    const stbd = shipsGroup.children.find((c) => c.position.x > 3);
    if (port) shipHosts.push({ side: -1, host: port });
    if (stbd) shipHosts.push({ side: 1, host: stbd });
  }
  if (shipHosts.length === 0) {
    shipHosts.push({ side: -1, host: parent }, { side: 1, host: parent });
  }

  const oakMat = makePbrMaterial('agedOakPlanks', { color: 0x6a3c1f });
  const brassMat = makePbrMaterial('brushedGoldMetal', { color: 0xe6b84c });
  const ironMat = makePbrMaterial('rivetedNavalSteel', { color: 0x262c34 });

  const bells: THREE.Group[] = [];
  const pennants: Array<{ flagMesh: THREE.Mesh; basePositions: Float32Array; phase: number }> = [];

  for (const { side, host } of shipHosts) {
    const outerX = side * 4.38;
    const baseOffsetX = host === parent ? side * 7.4 : 0;

    // 1. Belaying pin rails & oak pins along outer bulwark (strictly outside |lx| <= 4.25)
    const pinRail = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.1, 4.6), oakMat);
    pinRail.position.set(baseOffsetX + outerX, 0.56, 2.2);
    host.add(pinRail);
    for (let p = 0; p < 7; p++) {
      const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.022, 0.28, 6), brassMat);
      pin.position.set(baseOffsetX + outerX, 0.64, 0.2 + p * 0.66);
      host.add(pin);
    }

    // 2. Coiled deck hawsers tucked cleanly on outer rail ledges (strictly outside |lx| <= 4.25)
    for (const hz of [-2.4, 5.2]) {
      const ledge = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.16, 0.68), oakMat);
      ledge.position.set(baseOffsetX + side * 4.62, -0.05, hz);
      const coil = createRopeCoil(0.28, 4);
      coil.position.set(baseOffsetX + side * 4.62, 0.03, hz);
      host.add(ledge, coil);
    }

    // 3. Brass binnacle compass outside stern rail (strictly aft of |z| <= 8.45)
    const binnacle = new THREE.Group();
    binnacle.position.set(baseOffsetX + side * 0.85, 1.0, -8.68);
    const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 0.55, 10), oakMat);
    ped.position.y = 0.275;
    const hood = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8), brassMat);
    hood.position.y = 0.62;
    const dial = new THREE.Mesh(
      new THREE.CircleGeometry(0.11, 12),
      new THREE.MeshStandardMaterial({ color: 0xffe4a8, emissive: 0xffb347, emissiveIntensity: 1.1 })
    );
    dial.position.set(0, 0.62, 0.14);
    binnacle.add(ped, hood, dial);
    host.add(binnacle);

    // 4. Iron-hooped cargo kegs on outer deck sponson (strictly outside |lx| <= 4.25)
    const kegRack = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.18, 1.45), oakMat);
    kegRack.position.set(baseOffsetX + side * 4.68, -0.35, 3.8);
    host.add(kegRack);
    for (const kz of [3.4, 4.2]) {
      const keg = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.28, 0.58, 12), oakMat);
      keg.position.set(baseOffsetX + side * 4.68, -0.02, kz);
      const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.025, 6, 14), ironMat);
      hoop.rotation.x = Math.PI / 2;
      hoop.position.set(baseOffsetX + side * 4.68, 0.12, kz);
      host.add(keg, hoop);
    }

    // 5. Hanging swaying brass ship's bell outside stern rail (strictly aft of |z| <= 8.45)
    const bellPivot = new THREE.Group();
    bellPivot.position.set(baseOffsetX - side * 1.45, 1.62, -8.68);
    const yoke = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.08, 0.12), oakMat);
    const bell = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.28, 12), brassMat);
    bell.position.y = -0.18;
    const clapper = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), ironMat);
    clapper.position.y = -0.32;
    bellPivot.add(yoke, bell, clapper);
    host.add(bellPivot);
    bells.push(bellPivot);

    // 6. Fluttering tattered captain's pennants on yardarm tips & swaying brass storm lanterns
    const yardTip = createPennantBanner(1.65, 0.45, 0xb91c1c, 0xf4c542);
    yardTip.group.position.set(baseOffsetX + side * 3.8, 8.2, 1.9);
    yardTip.group.rotation.y = side > 0 ? Math.PI : 0;
    host.add(yardTip.group);
    pennants.push({ flagMesh: yardTip.flagMesh, basePositions: yardTip.basePositions, phase: side * 1.2 });

    for (const lz of [-2.4, 3.6, 6.8]) {
      const davit = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.06, 0.06), ironMat);
      davit.position.set(baseOffsetX + side * 4.48, 0.72, lz);
      host.add(davit);
      addHangingLantern(host, baseOffsetX + side * 4.64, 0.7, lz, 0xffbe55, updaters, lz + side);
    }

    // 7. Festive holiday wreaths mounted along outer carved bulwarks & stern taffrail
    const pirateWreaths = new THREE.Group();
    for (const wz of [-5.2, 1.1]) {
      const sideWreath = createChristmasWreath(0.32);
      sideWreath.position.set(baseOffsetX + side * 4.48, 0.34, wz);
      sideWreath.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
      pirateWreaths.add(sideWreath);
    }
    const sternWreath = createChristmasWreath(0.38);
    sternWreath.position.set(baseOffsetX, 1.24, -8.62);
    sternWreath.rotation.y = Math.PI;
    pirateWreaths.add(sternWreath);
    host.add(pirateWreaths);
    updaters.push((_dt, time) => {
      animateChristmasProps(pirateWreaths, time);
    });
  }

  updaters.push((_dt, time) => {
    for (let i = 0; i < bells.length; i++) {
      bells[i].rotation.z = Math.sin(time * 2.4 + i * 1.5) * 0.12;
    }
    for (const pn of pennants) {
      updateFlagFlutter(pn.flagMesh, pn.basePositions, time * 1.15, pn.phase, 0.16);
    }
  });
}

function buildBlackholeDetails(parent: THREE.Group, updaters: UpdaterFn[]): void {
  const hullMat = makePbrMaterial('brushedSciFiCarbon', { color: 0x26314a, roughness: 0.42, metalness: 0.78 });
  const trimMat = makePbrMaterial('rivetedNavalSteel', { color: 0x455a7e, roughness: 0.34, metalness: 0.8 });

  // 1. Glowing conduit relays & curved pulsing Dyson energy conduits around outer under-lip collar (r = 12.15..12.6m, outside 11.85m deck!)
  const relayMat = new THREE.MeshStandardMaterial({
    color: 0x45e8ff,
    emissive: 0x16b8e8,
    emissiveIntensity: 1.22,
    roughness: 0.22,
  });
  const dysonConduitMat = new THREE.MeshStandardMaterial({
    color: 0xa855f7,
    emissive: 0x7e22ce,
    emissiveIntensity: 1.35,
    roughness: 0.18,
  });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const nextA = ((i + 1) / 6) * Math.PI * 2;
    const midA = (a + nextA) * 0.5;
    const rx = Math.cos(a) * 12.15;
    const rz = Math.sin(a) * 12.15;
    const relay = new THREE.Group();
    relay.position.set(rx, -0.26, rz);
    relay.lookAt(0, -0.26, 0);
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.46, 0.56), hullMat);
    const core = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.62, 10), relayMat);
    core.rotation.z = Math.PI / 2;
    core.castShadow = false;
    relay.add(box, core);
    parent.add(relay);

    // Curved Dyson plasma conduit linking adjacent outer relays beneath deck level
    const conduitCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(rx, -0.32, rz),
      new THREE.Vector3(Math.cos(midA) * 12.58, -0.78, Math.sin(midA) * 12.58),
      new THREE.Vector3(Math.cos(nextA) * 12.15, -0.32, Math.sin(nextA) * 12.15),
    ]);
    const conduitTube = new THREE.Mesh(
      new THREE.TubeGeometry(conduitCurve, 16, 0.085, 8, false),
      i % 2 === 0 ? relayMat : dysonConduitMat
    );
    conduitTube.castShadow = false;
    parent.add(conduitTube);
  }

  // 2. Outer telemetry rings strictly outside center arena (r = 13.6..16.2m so mecha_void Boss Raid NEVER clips!)
  const telemMat = new THREE.MeshBasicMaterial({
    map: getTelemetryRingTexture(),
    transparent: true,
    opacity: 0.78,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const ringInner = new THREE.Mesh(new THREE.RingGeometry(12.8, 14.6, 56).rotateX(-Math.PI / 2), telemMat);
  ringInner.position.y = -0.35;
  const ringOuter = new THREE.Mesh(new THREE.RingGeometry(15.2, 16.8, 56).rotateX(-Math.PI / 2), telemMat);
  ringOuter.position.y = 0.25;
  parent.add(ringInner, ringOuter);

  // 3. Orbiting fractured metallic space-station debris shards with blinking red hazard LEDs (r = 15..24m)
  const shards: Array<{ group: THREE.Group; radius: number; baseY: number; speed: number; phase: number; ledMat: THREE.MeshStandardMaterial }> = [];
  for (let i = 0; i < 12; i++) {
    const sg = new THREE.Group();
    const plate = new THREE.Mesh(
      new THREE.BoxGeometry(0.9 + (i % 3) * 0.45, 0.16, 0.65 + (i % 2) * 0.4),
      i % 2 === 0 ? hullMat : trimMat
    );
    const girder = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.85, 0.14), trimMat);
    girder.rotation.z = 0.52;
    const ledMat = new THREE.MeshStandardMaterial({
      color: 0xff2a4b,
      emissive: 0xff1e38,
      emissiveIntensity: 1.32,
    });
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.1, 6, 6), ledMat);
    led.position.set(0.32, 0.14, 0.22);
    led.castShadow = false;
    sg.add(plate, girder, led);
    parent.add(sg);

    shards.push({
      group: sg,
      radius: 15.2 + (i % 5) * 1.9,
      baseY: -1.8 + (i % 4) * 1.65,
      speed: 0.14 + (i % 3) * 0.05,
      phase: (i / 12) * Math.PI * 2,
      ledMat,
    });
  }

  // 4. Luminous accretion plasma motes drifting upward outside event-horizon collar
  const voidMotes: Array<{ x: number; y: number; z: number; rise: number; sway: number; scale: number; speed: number }> = [];
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2;
    const r = 13.5 + (i % 4) * 1.35;
    voidMotes.push({
      x: Math.cos(a) * r,
      y: -1.6 + (i % 3) * 0.45,
      z: Math.sin(a) * r,
      rise: 3.1,
      sway: 0.36,
      scale: 0.95 + (i % 2) * 0.3,
      speed: 0.26 + (i % 4) * 0.06,
    });
  }
  attachAmbientMotesSystem(parent, voidMotes, 0x7ef9ff, updaters, 'crystal', 0.8);

  updaters.push((dt, time) => {
    ringInner.rotation.y += dt * 0.22;
    ringOuter.rotation.y -= dt * 0.15;
    relayMat.emissiveIntensity = 1.05 + 0.32 * Math.sin(time * 3.8);
    dysonConduitMat.emissiveIntensity = 1.08 + 0.36 * Math.cos(time * 3.8);
    for (let i = 0; i < shards.length; i++) {
      const s = shards[i];
      const ang = s.phase + time * s.speed;
      s.group.position.set(Math.cos(ang) * s.radius, s.baseY + Math.sin(time * 1.5 + i) * 0.25, Math.sin(ang) * s.radius);
      s.group.rotation.x += dt * 0.45;
      s.group.rotation.y += dt * 0.62;
      s.ledMat.emissiveIntensity = Math.sin(time * 5.8 + i * 1.3) > 0.2 ? 1.36 : 0.18;
    }
  });
}

function buildCandyFactoryDetails(parent: THREE.Group, updaters: UpdaterFn[]): void {
  const copperMat = makePbrMaterial('ceramicGlazeBrass', { color: 0xd97b38, roughness: 0.24, metalness: 0.84 });
  const brassMat = makePbrMaterial('brushedGoldMetal');
  const pinkMat = makePbrMaterial('frostedCandyTile', { color: 0xff6b9d });
  const icingMat = makePbrMaterial('frostedCandyTile', { color: 0xfff8fc });
  const peppermintMat = new THREE.MeshPhysicalMaterial({
    map: getPeppermintCogTexture(),
    roughness: 0.22,
    clearcoat: 0.85,
  });

  // 1. Copper steam pipes w/ brass pressure dials & spinning valves strictly along north outer skirt (z = -8.45)
  const mainPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 22.8, 12), copperMat);
  mainPipe.rotation.z = Math.PI / 2;
  mainPipe.position.set(0, 0.35, -8.45);
  parent.add(mainPipe);

  const valves: THREE.Group[] = [];
  for (const px of [-7.5, 0, 7.5]) {
    const elbow = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.14, 12), brassMat);
    elbow.rotation.z = Math.PI / 2;
    elbow.position.set(px, 0.35, -8.45);
    const gauge = createPressureGauge(0.22);
    gauge.position.set(px - 0.55, 0.72, -8.38);
    const valve = createValveWheel(0.24, 0xff4757);
    valve.position.set(px + 0.55, 0.65, -8.25);
    parent.add(elbow, gauge, valve);
    valves.push(valve);
  }

  // 2. Rotating peppermint cogwheels outside walls
  const cogs: THREE.Group[] = [];
  for (const [cx, cy, cz, ry, speed] of [
    [-7.2, -0.2, -8.38, 0, 0.9],
    [7.2, -0.2, -8.38, 0, -0.9],
    [-12.38, 0.1, -5.2, Math.PI / 2, 0.75],
    [12.38, 0.1, -5.2, Math.PI / 2, -0.75],
  ]) {
    const cg = new THREE.Group();
    cg.position.set(cx, cy, cz);
    cg.rotation.y = ry;
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.82, 0.82, 0.22, 18), peppermintMat);
    disc.rotation.x = Math.PI / 2;
    cg.add(disc);
    for (let t = 0; t < 8; t++) {
      const a = (t / 8) * Math.PI * 2;
      const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.26, 0.24), brassMat);
      tooth.position.set(Math.cos(a) * 0.86, Math.sin(a) * 0.86, 0);
      tooth.rotation.z = a;
      cg.add(tooth);
    }
    parent.add(cg);
    cogs.push(cg);
    updaters.push((dt) => {
      cg.rotation.z += dt * speed;
    });
  }

  // 3. Frosted cupcake pedestals at clear outer flanks (±14.0, -1.8, 5.2) & (±4.6, -1.8, -10.8)
  for (const [cx, cz] of [
    [-14.0, 5.2],
    [14.0, 5.2],
    [-4.6, -10.8],
    [4.6, -10.8],
  ]) {
    const cupG = new THREE.Group();
    cupG.position.set(cx, -1.8, cz);
    const wrapper = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 0.85, 1.35, 14), brassMat);
    wrapper.position.y = 0.675;
    const swirlLower = new THREE.Mesh(new THREE.SphereGeometry(1.12, 14, 10), pinkMat);
    swirlLower.scale.set(1, 0.58, 1);
    swirlLower.position.y = 1.55;
    const swirlTop = new THREE.Mesh(new THREE.SphereGeometry(0.75, 12, 8), icingMat);
    swirlTop.scale.set(1, 0.72, 1);
    swirlTop.position.y = 2.02;
    const cherry = new THREE.Mesh(
      new THREE.SphereGeometry(0.24, 10, 8),
      new THREE.MeshPhysicalMaterial({ color: 0xe11d48, roughness: 0.16, clearcoat: 0.9 })
    );
    cherry.position.y = 2.58;
    cupG.add(wrapper, swirlLower, swirlTop, cherry);
    enableShadows(cupG, true, true);
    parent.add(cupG);
  }

  // 4. Simmering caramel vats + rising sweet steam wisps outside north-east / north-west walls
  const caramelMat = new THREE.MeshPhysicalMaterial({
    color: 0xd97706,
    emissive: 0x92400e,
    emissiveIntensity: 0.45,
    roughness: 0.14,
    clearcoat: 0.9,
  });
  const vatEmitters: Array<{ x: number; y: number; z: number; rise: number; driftX: number; driftZ: number; scale: number; speed: number }> = [];
  for (const vx of [-10.8, 10.8]) {
    const vg = new THREE.Group();
    vg.position.set(vx, -1.6, -10.4);
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(1.35, 1.15, 1.7, 16), copperMat);
    pot.position.y = 0.85;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(1.35, 0.1, 8, 18), brassMat);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 1.7;
    const caramel = new THREE.Mesh(new THREE.CircleGeometry(1.24, 16).rotateX(-Math.PI / 2), caramelMat);
    caramel.position.y = 1.62;
    vg.add(pot, rim, caramel);
    enableShadows(vg, true, true);
    parent.add(vg);
    vatEmitters.push({ x: vx, y: 0.25, z: -10.4, rise: 2.3, driftX: 0, driftZ: -0.25, scale: 1.0, speed: 0.45 });
  }
  attachSteamSystem(parent, vatEmitters, 0xfff3e0, updaters, 0.36);

  // 5. Festive gumdrop bunting along overhead hopper span
  const strand = createFairyLightStrand(
    new THREE.Vector3(-12.75, 4.1, -2.2),
    new THREE.Vector3(12.75, 4.1, -2.2),
    1.15,
    13,
    'festive'
  );
  parent.add(strand);

  // 6. Sparkling sugar crystal ambient particles drifting above molten chocolate river & outer candy vats
  const sugarCrystals: Array<{ x: number; y: number; z: number; rise: number; sway: number; scale: number; speed: number }> = [];
  for (let i = 0; i < 24; i++) {
    const isNorthRiver = i < 16;
    const sx = isNorthRiver ? -14.0 + (i / 15) * 28.0 : (i % 2 === 0 ? 1 : -1) * 13.4;
    const sz = isNorthRiver ? -10.2 - (i % 3) * 1.4 : -6.0 + (i - 16) * 1.6;
    sugarCrystals.push({
      x: sx,
      y: -0.9 + (i % 3) * 0.45,
      z: sz,
      rise: 2.6,
      sway: 0.28,
      scale: 0.9 + (i % 3) * 0.28,
      speed: 0.25 + (i % 4) * 0.06,
    });
  }
  attachAmbientMotesSystem(parent, sugarCrystals, 0xffc7ea, updaters, 'crystal', 0.78);

  updaters.push((dt) => {
    for (let i = 0; i < valves.length; i++) {
      valves[i].rotation.z += dt * (i % 2 === 0 ? 1.1 : -0.9);
    }
  });
}

function buildIceRinkDetails(parent: THREE.Group, updaters: UpdaterFn[]): void {
  const steelMat = makePbrMaterial('rivetedNavalSteel', { color: 0x3b4860 });
  const rubberMat = new THREE.MeshStandardMaterial({ color: 0x1a1e26, roughness: 0.88 });
  const chromeMat = makePbrMaterial('brushedGoldMetal', { color: 0xdce4ee });

  // 1. Crisp red/blue rink goal-crease decals flush at ground level (+0.004)
  for (const side of [-1, 1]) {
    const mat = new THREE.MeshBasicMaterial({
      map: getIceCreaseDecalTexture(side < 0 ? '#dc2626' : '#2563eb'),
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    const creaseDecal = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 3.8).rotateX(-Math.PI / 2), mat);
    creaseDecal.position.set(side * 12.6, 0.004, 0);
    if (side > 0) creaseDecal.rotation.y = Math.PI;
    parent.add(creaseDecal);
  }

  // 2. Detailed Zamboni ice-resurfacer parked cleanly outside glass dashers on east apron (16.4, -1.45, -5.6)
  const zamboni = new THREE.Group();
  zamboni.position.set(16.4, -1.45, -5.6);
  zamboni.rotation.y = -0.55;

  const bodyRed = makePbrMaterial('ceramicGlazeBrass', { color: 0xd92638, roughness: 0.28, clearcoat: 0.65 });
  const bodyWhite = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35 });
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.55, 3.3), steelMat);
  chassis.position.y = 0.56;
  const hopper = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.92, 2.15), bodyRed);
  hopper.position.set(0, 1.25, 0.42);
  const cab = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.62, 1.15), bodyWhite);
  cab.position.set(0, 1.15, -1.0);
  const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.85, 10), chromeMat);
  tank.rotation.z = Math.PI / 2;
  tank.position.set(0, 1.65, -0.82);
  const scraper = new THREE.Mesh(new THREE.BoxGeometry(2.18, 0.32, 0.48), steelMat);
  scraper.position.set(0, 0.22, -1.78);
  zamboni.add(chassis, hopper, cab, tank, scraper);

  const wheelGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.28, 14);
  for (const sx of [-1.02, 1.02]) {
    for (const sz of [-1.05, 1.05]) {
      const wheel = new THREE.Mesh(wheelGeo, rubberMat);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(sx, 0.42, sz);
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.3, 10), chromeMat);
      hub.rotation.z = Math.PI / 2;
      hub.position.set(sx, 0.42, sz);
      zamboni.add(wheel, hub);
    }
  }

  const beaconMat = new THREE.MeshStandardMaterial({
    color: 0xffb703,
    emissive: 0xff9f1c,
    emissiveIntensity: 1.32,
  });
  const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.24, 10), beaconMat);
  beacon.position.set(0, 1.84, 0.2);
  beacon.castShadow = false;
  zamboni.add(beacon);
  enableShadows(zamboni, true, true);
  parent.add(zamboni);

  // 3. Overhead scoreboard truss spotlights & festive winter banners
  const trussBar = new THREE.Mesh(new THREE.BoxGeometry(22.0, 0.34, 0.45), steelMat);
  trussBar.position.set(0, 10.6, -5.5);
  parent.add(trussBar);
  for (const sx of [-8.5, -3.5, 3.5, 8.5]) {
    const can = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 0.48, 10), steelMat);
    can.position.set(sx, 10.25, -5.5);
    can.rotation.x = 0.28;
    const lens = new THREE.Mesh(
      new THREE.CircleGeometry(0.24, 12),
      new THREE.MeshStandardMaterial({ color: 0xe6f8ff, emissive: 0xbae6fd, emissiveIntensity: 1.25 })
    );
    lens.position.set(sx, 10.02, -5.36);
    lens.rotation.x = Math.PI / 2 + 0.28;
    lens.castShadow = false;
    parent.add(can, lens);
  }

  for (const [bx, label, bg] of [
    [-16.2, 'WINTER CUP', '#9b1c2c'],
    [16.2, 'ICE CHAMPS', '#1d4ed8'],
  ] as const) {
    const banner = new THREE.Mesh(
      new THREE.BoxGeometry(3.4, 2.2, 0.12),
      new THREE.MeshStandardMaterial({
        map: getSponsorLedTexture(label, bg, '#fff8e1'),
        roughness: 0.45,
      })
    );
    banner.position.set(bx, 8.8, -14.8);
    parent.add(banner);
  }

  // 4. Drifting cold rink frost mist & sparkling ice-crystal motes outside plexiglass dashers
  attachSteamSystem(
    parent,
    [
      { x: -15.6, y: -0.65, z: -7.6, rise: 1.15, driftX: 0.9, driftZ: 0.35, scale: 1.25, speed: 0.34 },
      { x: 15.6, y: -0.65, z: -7.6, rise: 1.15, driftX: -0.9, driftZ: 0.35, scale: 1.25, speed: 0.32 },
      { x: 0.0, y: -0.65, z: -10.4, rise: 1.2, driftX: 0.65, driftZ: -0.25, scale: 1.35, speed: 0.3 },
    ],
    0xe6f8ff,
    updaters,
    0.26
  );

  const rinkSparkles: Array<{ x: number; y: number; z: number; rise: number; sway: number; scale: number; speed: number }> = [];
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2;
    rinkSparkles.push({
      x: Math.cos(a) * 15.8,
      y: -0.2 + (i % 3) * 0.45,
      z: Math.sin(a) * 10.2,
      rise: 2.0,
      sway: 0.24,
      scale: 0.85 + (i % 3) * 0.24,
      speed: 0.25 + (i % 4) * 0.05,
    });
  }
  attachAmbientMotesSystem(parent, rinkSparkles, 0xbef5ff, updaters, 'crystal', 0.74);

  updaters.push((_dt, time) => {
    beaconMat.emissiveIntensity = Math.sin(time * 6.5) > 0 ? 1.38 : 0.22;
  });
}

function buildObstacleTowerDetails(map: 'gauntlet' | 'sky_tower', parent: THREE.Group, updaters: UpdaterFn[]): void {
  const steelMat = makePbrMaterial('rivetedNavalSteel', { color: 0x2a3548 });
  const brassMat = makePbrMaterial('brushedGoldMetal');
  const holoChevrons: Array<{ group: THREE.Group; baseY: number }> = [];
  const windsocks: Array<{ flagMesh: THREE.Mesh; basePositions: Float32Array; phase: number }> = [];
  const strobes: THREE.MeshStandardMaterial[] = [];

  if (map === 'gauntlet') {
    // Under-deck bolted steel girder trusses & safety catwalk brackets outside decks
    for (const [cx, cz, w] of [
      [0, 32, 12.6],
      [0, 18, 12.6],
      [0, 2, 9.6],
      [0, -26, 10.6],
    ]) {
      const girder = new THREE.Mesh(new THREE.BoxGeometry(w, 0.42, 0.46), steelMat);
      girder.position.set(cx, -1.55, cz);
      parent.add(girder);
      for (const sx of [-1, 1]) {
        const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.22, 0.85), brassMat);
        bracket.position.set(sx * (w * 0.5 + 0.15), -0.45, cz);
        parent.add(bracket);
      }
    }

    // Rotating holographic checkpoint chevrons outside deck edges
    const holoMat = new THREE.MeshStandardMaterial({
      color: 0x38e8ff,
      emissive: 0x18bfff,
      emissiveIntensity: 1.25,
      transparent: true,
      opacity: 0.82,
    });
    for (const [hx, hz] of [
      [-6.8, 27.2],
      [6.8, 27.2],
      [-5.5, 10.2],
      [5.5, 10.2],
      [-5.8, -22.5],
      [5.8, -22.5],
    ]) {
      const hg = new THREE.Group();
      hg.position.set(hx, 1.9, hz);
      const chevron = new THREE.Mesh(new THREE.OctahedronGeometry(0.45, 0), holoMat);
      chevron.scale.set(0.85, 1.35, 0.45);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.055, 6, 16), holoMat);
      chevron.castShadow = false;
      ring.castShadow = false;
      hg.add(chevron, ring);
      parent.add(hg);
      holoChevrons.push({ group: hg, baseY: 1.9 });
    }

    // Animated windsocks & strobe beacons outside track flanks
    for (const [wx, wz, side] of [
      [-6.6, 24.8, -1],
      [6.6, 24.8, 1],
      [-5.5, -29.5, -1],
      [5.5, -29.5, 1],
    ]) {
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 2.8, 8), steelMat);
      mast.position.set(wx, 1.2, wz);
      parent.add(mast);

      const sock = createPennantBanner(1.25, 0.38, 0xff6a1a, 0xffffff);
      sock.group.position.set(wx, 2.48, wz);
      sock.group.rotation.y = side < 0 ? 0.35 : Math.PI - 0.35;
      parent.add(sock.group);
      windsocks.push({ flagMesh: sock.flagMesh, basePositions: sock.basePositions, phase: wx });

      const sMat = new THREE.MeshStandardMaterial({
        color: 0xffd166,
        emissive: 0xff9f1c,
        emissiveIntensity: 1.3,
      });
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), sMat);
      bulb.position.set(wx, 2.75, wz);
      bulb.castShadow = false;
      parent.add(bulb);
      strobes.push(sMat);
    }
  } else {
    // sky_tower: Bolted steel girder diagonal trusses, safety catwalk brackets & tier holographic chevrons outside ±6.85
    for (const storyY of [-0.35, 3.85, 8.05]) {
      for (const sx of [-1, 1]) {
        const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.28, 0.95), brassMat);
        bracket.position.set(sx * 7.25, storyY, 0);
        parent.add(bracket);
      }
      for (const sz of [-1, 1]) {
        const bracketZ = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.28, 0.62), brassMat);
        bracketZ.position.set(0, storyY, sz * 7.25);
        parent.add(bracketZ);
      }
    }

    // Diagonal cross-bracing outside corner frame columns
    for (const sx of [-1, 1]) {
      const brace = new THREE.Mesh(new THREE.BoxGeometry(0.16, 13.8, 0.16), steelMat);
      brace.position.set(sx * 6.9, 3.85, 0);
      brace.rotation.x = 0.72;
      parent.add(brace);
    }

    const holoMat = new THREE.MeshStandardMaterial({
      color: 0x5be0c2,
      emissive: 0x1fc4a0,
      emissiveIntensity: 1.24,
      transparent: true,
      opacity: 0.82,
    });
    for (const [hx, hy, hz] of [
      [-7.65, 1.8, -6.85],
      [7.65, 1.8, -6.85],
      [-7.65, 6.0, -6.85],
      [7.65, 6.0, -6.85],
      [-7.65, 10.0, -6.85],
      [7.65, 10.0, -6.85],
    ]) {
      const hg = new THREE.Group();
      hg.position.set(hx, hy, hz);
      const chevron = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), holoMat);
      chevron.scale.set(0.8, 1.35, 0.45);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.05, 6, 16), holoMat);
      chevron.castShadow = false;
      ring.castShadow = false;
      hg.add(chevron, ring);
      parent.add(hg);
      holoChevrons.push({ group: hg, baseY: hy });
    }

    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const sMat = new THREE.MeshStandardMaterial({
          color: sz < 0 ? 0xff3b5c : 0x38e8ff,
          emissive: sz < 0 ? 0xff1e42 : 0x16c8ee,
          emissiveIntensity: 1.35,
        });
        const strobe = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), sMat);
        strobe.position.set(sx * 6.85, 11.45, sz * 6.85);
        strobe.castShadow = false;
        parent.add(strobe);
        strobes.push(sMat);
      }
      const sock = createPennantBanner(1.35, 0.4, 0xff9f1c, 0xffffff);
      sock.group.position.set(sx * 7.1, 10.2, 6.85);
      sock.group.rotation.y = sx > 0 ? Math.PI : 0;
      parent.add(sock.group);
      windsocks.push({ flagMesh: sock.flagMesh, basePositions: sock.basePositions, phase: sx * 1.4 });
    }
  }

  // Rising frosted energy motes along outer course / multi-tier tower flanks
  const towerMotes: Array<{ x: number; y: number; z: number; rise: number; sway: number; scale: number; speed: number }> = [];
  for (let i = 0; i < 18; i++) {
    const side = i % 2 === 0 ? 1 : -1;
    if (map === 'gauntlet') {
      towerMotes.push({
        x: side * (6.9 + (i % 3) * 0.6),
        y: -0.8 + (i % 3) * 0.4,
        z: -28.0 + (i / 17) * 60.0,
        rise: 2.8,
        sway: 0.25,
        scale: 0.9,
        speed: 0.3 + (i % 3) * 0.06,
      });
    } else {
      const a = (i / 18) * Math.PI * 2;
      towerMotes.push({
        x: Math.cos(a) * 8.1,
        y: -0.6 + (i % 3) * 3.8,
        z: Math.sin(a) * 8.1,
        rise: 3.2,
        sway: 0.28,
        scale: 0.92,
        speed: 0.28 + (i % 4) * 0.05,
      });
    }
  }
  attachAmbientMotesSystem(
    parent,
    towerMotes,
    map === 'gauntlet' ? 0x67e8f9 : 0x5eead4,
    updaters,
    'crystal',
    0.74
  );

  updaters.push((dt, time) => {
    for (let i = 0; i < holoChevrons.length; i++) {
      const hc = holoChevrons[i];
      hc.group.rotation.y += dt * (i % 2 === 0 ? 1.8 : -1.8);
      hc.group.position.y = hc.baseY + Math.sin(time * 2.6 + i) * 0.14;
    }
    for (const ws of windsocks) {
      updateFlagFlutter(ws.flagMesh, ws.basePositions, time * 1.35, ws.phase, 0.16);
    }
    for (let i = 0; i < strobes.length; i++) {
      strobes[i].emissiveIntensity = Math.sin(time * 5.0 + i * 1.1) > 0.15 ? 1.36 : 0.2;
    }
  });
}

function buildNorthPoleDetails(parent: THREE.Group, updaters: UpdaterFn[]): void {
  const stoneMat = makePbrMaterial('cobblestonePark', { color: 0xb7c2ce, repeatX: 2, repeatY: 2 });
  const oakMat = makePbrMaterial('agedOakPlanks', { color: 0x744729, roughness: 0.72 });
  const brassMat = makePbrMaterial('brushedGoldMetal', { color: 0xe3b146, roughness: 0.24, metalness: 0.88 });
  const crimsonMat = makePbrMaterial('ceramicGlazeBrass', { color: 0xc91e32, roughness: 0.34, metalness: 0.32 });
  const ironMat = makePbrMaterial('rivetedNavalSteel', { color: 0x2f3847, roughness: 0.44, metalness: 0.74 });

  // 1. Flush brass workshop drain/compass medallions cleanly between hearth (r=2.85) and conveyors (|z|>=5.0)
  const grateMat = new THREE.MeshStandardMaterial({
    map: getDrainGrateTexture(),
    transparent: true,
    roughness: 0.38,
    metalness: 0.68,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const grateGeo = new THREE.CircleGeometry(0.52, 20).rotateX(-Math.PI / 2);
  for (const [gx, gz] of [
    [-6.4, -3.1],
    [6.4, -3.1],
    [-6.4, 3.1],
    [6.4, 3.1],
  ]) {
    const medallion = new THREE.Mesh(grateGeo, grateMat);
    medallion.position.set(gx, 0.005, gz);
    medallion.receiveShadow = true;
    parent.add(medallion);
  }

  // 2. Spinning brass toy-workshop clockwork gear galleries strictly outside courtyard (|x| >= 11.9 > 11.55)
  const gears: Array<{ mesh: THREE.Object3D; speed: number }> = [];
  const makeBrassGear = (radius: number, teeth: number, thickness: number, hubHex: number): THREE.Group => {
    const gear = new THREE.Group();
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, thickness, 20), brassMat);
    disc.rotation.z = Math.PI / 2;
    gear.add(disc);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.78, thickness * 0.34, 6, 18), brassMat);
    rim.rotation.y = Math.PI / 2;
    gear.add(rim);
    const hub = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.24, radius * 0.24, thickness * 1.45, 10),
      makePbrMaterial('ceramicGlazeBrass', { color: hubHex, roughness: 0.3, metalness: 0.35 })
    );
    hub.rotation.z = Math.PI / 2;
    gear.add(hub);
    const toothGeo = new THREE.BoxGeometry(thickness * 0.9, radius * 0.2, radius * 0.18);
    for (let i = 0; i < teeth; i++) {
      const a = (i / teeth) * Math.PI * 2;
      const tooth = new THREE.Mesh(toothGeo, brassMat);
      tooth.position.set(0, Math.cos(a) * (radius + radius * 0.08), Math.sin(a) * (radius + radius * 0.08));
      tooth.rotation.x = a;
      gear.add(tooth);
    }
    return gear;
  };

  for (const side of [-1, 1]) {
    const gallery = new THREE.Group();
    gallery.position.set(side * 12.55, -1.8, 0);

    const plinth = new THREE.Mesh(new THREE.BoxGeometry(1.05, 2.25, 2.8), stoneMat);
    plinth.position.y = 1.125;
    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.92, 1.55, 2.45), oakMat);
    housing.position.y = 2.65;
    const wreath = createChristmasWreath(0.32);
    wreath.position.set(-side * 0.48, 2.62, 0);
    wreath.rotation.y = side < 0 ? Math.PI / 2 : -Math.PI / 2;
    gallery.add(plinth, housing, wreath);

    const mainGear = makeBrassGear(0.64, 12, 0.14, 0xc91e32);
    mainGear.position.set(-side * 0.46, 2.85, -0.42);
    const pinionGear = makeBrassGear(0.38, 8, 0.14, 0x16a34a);
    pinionGear.position.set(-side * 0.46, 2.52, 0.54);
    gallery.add(mainGear, pinionGear);
    gears.push({ mesh: mainGear, speed: side * 0.95 }, { mesh: pinionGear, speed: -side * 1.42 });

    enableShadows(gallery, true, true);
    parent.add(gallery);
  }

  // 3. Animated elf toy-sorting chutes & gliding gift parcels strictly outside East/West aprons (|x| >= 11.9)
  const chuteParcels: Array<{ mesh: THREE.Object3D; phase: number; speed: number; dirX: number }> = [];
  for (const side of [-1, 1]) {
    for (const [cIdx, cz] of [-3.85, 3.85].entries()) {
      const chuteGroup = new THREE.Group();
      chuteGroup.position.set(side * 12.65, -1.8, cz);

      const frame = new THREE.Mesh(new THREE.BoxGeometry(0.98, 1.85, 1.28), stoneMat);
      frame.position.y = 0.925;
      const bin = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.48, 1.18), oakMat);
      bin.position.set(side * 0.18, 2.02, 0);
      const slide = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.1, 0.88), crimsonMat);
      slide.position.set(-side * 0.08, 2.75, 0);
      slide.rotation.z = -side * 0.44;
      const railL = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.16, 0.06), brassMat);
      railL.position.set(-side * 0.08, 2.84, -0.42);
      railL.rotation.z = -side * 0.44;
      const railR = railL.clone();
      railR.position.z = 0.42;
      chuteGroup.add(frame, bin, slide, railL, railR);

      const parcelA = createGiftBox(cIdx === 0 ? 0xd92638 : 0x16a34a, 0xf7c948, 0.3, 'striped');
      const parcelB = createGiftBox(cIdx === 0 ? 0x2563eb : 0xeab308, 0xffffff, 0.28, 'polka');
      chuteGroup.add(parcelA, parcelB);
      chuteParcels.push(
        { mesh: parcelA, phase: cIdx * 0.35, speed: 0.44, dirX: side },
        { mesh: parcelB, phase: 0.5 + cIdx * 0.35, speed: 0.44, dirX: side }
      );

      enableShadows(chuteGroup, true, true);
      parent.add(chuteGroup);
    }
  }

  // 4. Gently swaying hanging brass lanterns strictly outside perimeter (|x| >= 11.95 or |z| >= 9.35)
  const lanternPosts: Array<[number, number]> = [
    [-12.4, -9.55],
    [12.4, -9.55],
    [-12.4, 9.55],
    [12.4, 9.55],
    [-4.5, 9.75],
    [4.5, 9.75],
  ];
  lanternPosts.forEach(([lx, lz], idx) => {
    const pg = new THREE.Group();
    pg.position.set(lx, -1.8, lz);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.32, 0.55, 8), stoneMat);
    base.position.y = 0.275;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 4.45, 8), ironMat);
    pole.position.y = 2.5;
    const outX = lx < 0 ? -0.35 : lx > 0 ? 0.35 : 0;
    const outZ = lz > 9.1 ? 0.32 : lz < -9.1 ? -0.32 : 0;
    const arm = new THREE.Mesh(new THREE.BoxGeometry(Math.abs(outX) > 0.05 ? 0.52 : 0.1, 0.1, Math.abs(outZ) > 0.05 ? 0.52 : 0.1), brassMat);
    arm.position.set(outX * 0.5, 4.65, outZ * 0.5);
    pg.add(base, pole, arm);
    enableShadows(pg, true, true);
    addHangingLantern(pg, outX, 4.62, outZ, 0xffc65c, updaters, idx * 1.15);
    parent.add(pg);
  });

  // Warm perimeter fairy-light garlands outside North & South courtyard edges
  const northStrand = createFairyLightStrand(
    new THREE.Vector3(-12.4, 2.7, -9.55),
    new THREE.Vector3(12.4, 2.7, -9.55),
    0.85,
    18,
    'warm'
  );
  const southStrand = createFairyLightStrand(
    new THREE.Vector3(-12.4, 2.7, 9.55),
    new THREE.Vector3(12.4, 2.7, 9.55),
    0.85,
    18,
    'festive'
  );
  parent.add(northStrand, southStrand);

  // Wooden holiday sign outside East perimeter
  const signGroup = new THREE.Group();
  signGroup.position.set(12.95, -1.8, 7.6);
  signGroup.rotation.y = 2.68;
  const sPost = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.17, 3.85, 8), oakMat);
  sPost.position.y = 1.925;
  const sBoard = new THREE.Mesh(
    new THREE.BoxGeometry(1.42, 0.44, 0.08),
    new THREE.MeshStandardMaterial({ map: getSignpostTexture('XƯỞNG QUÀ', '#f4c542'), roughness: 0.55 })
  );
  sBoard.position.set(0.12, 3.25, 0.11);
  sBoard.rotation.z = 0.05;
  signGroup.add(sPost, sBoard);
  enableShadows(signGroup, true, true);
  parent.add(signGroup);

  // 5. Steaming cozy Hot-Cocoa Booth on outer North-West veranda (z = -11.55, strictly clear of |z| <= 8.85)
  const cocoaVeranda = new THREE.Group();
  cocoaVeranda.position.set(-9.4, -1.8, -11.55);
  cocoaVeranda.rotation.y = 0.32;
  const cPlinth = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.85, 2.3), stoneMat);
  cPlinth.position.y = 0.925;
  const cDeck = new THREE.Mesh(new THREE.BoxGeometry(3.38, 0.16, 2.45), oakMat);
  cDeck.position.y = 1.92;
  const cocoaStand = createHotCocoaStand(1.12);
  cocoaStand.position.set(0, 2.0, 0);
  const cocoaGift = createGiftBox(0xc91e32, 0xf4c542, 0.42, 'striped');
  cocoaGift.position.set(1.24, 2.0, 0.55);
  cocoaVeranda.add(cPlinth, cDeck, cocoaStand, cocoaGift);
  enableShadows(cocoaVeranda, true, true);
  parent.add(cocoaVeranda);

  attachSteamSystem(
    cocoaVeranda,
    [
      { x: -0.42, y: 3.45, z: 0.1, rise: 1.75, driftX: 0.3, driftZ: 0.2, scale: 0.7, speed: 0.5 },
      { x: 0.24, y: 3.25, z: 0.2, rise: 1.35, driftX: 0.22, driftZ: 0.18, scale: 0.54, speed: 0.6 },
    ],
    0xfff6eb,
    updaters,
    0.45
  );

  // 6. Toy-Workshop Brick Chimney Stack + rising warm smoke puffs on outer North-East wing (z = -11.5)
  const chimney = new THREE.Group();
  chimney.position.set(9.2, -1.8, -11.5);
  const chBase = new THREE.Mesh(new THREE.BoxGeometry(1.35, 3.6, 1.35), stoneMat);
  chBase.position.y = 1.8;
  const chShaft = new THREE.Mesh(new THREE.BoxGeometry(1.05, 1.65, 1.05), crimsonMat);
  chShaft.position.y = 4.35;
  const chCollar = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.2, 1.22), brassMat);
  chCollar.position.y = 5.2;
  const flueGlow = new THREE.Mesh(
    new THREE.BoxGeometry(0.76, 0.1, 0.76),
    new THREE.MeshStandardMaterial({ color: 0xffb347, emissive: 0xff6a00, emissiveIntensity: 1.24 })
  );
  flueGlow.position.y = 5.26;
  flueGlow.castShadow = false;
  chimney.add(chBase, chShaft, chCollar, flueGlow);
  enableShadows(chimney, true, true);
  parent.add(chimney);

  attachSteamSystem(
    chimney,
    [{ x: 0, y: 5.38, z: 0, rise: 2.8, driftX: -0.65, driftZ: -0.45, scale: 1.15, speed: 0.42 }],
    0xfff2e2,
    updaters,
    0.42
  );

  // 7. Rising warm glowing Hearth embers from central firepit (r <= 0.56) + Santa Workshop chimney smoke + arctic frost sparkles
  const hearthEmbers: Array<{ x: number; y: number; z: number; rise: number; sway: number; scale: number; speed: number }> = [];
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const rad = 0.18 + (i % 3) * 0.14;
    hearthEmbers.push({
      x: Math.cos(a) * rad,
      y: 0.42,
      z: Math.sin(a) * rad,
      rise: 1.95 + (i % 3) * 0.35,
      sway: 0.12,
      scale: 0.72 + (i % 2) * 0.22,
      speed: 0.48 + (i % 4) * 0.09,
    });
  }
  attachAmbientMotesSystem(parent, hearthEmbers, 0xff8524, updaters, 'crystal', 0.88);

  attachSteamSystem(
    parent,
    [
      { x: -5.4, y: 6.8, z: -30.6, rise: 3.4, driftX: -0.65, driftZ: -0.4, scale: 1.35, speed: 0.36 },
      { x: 5.4, y: 6.8, z: -30.6, rise: 3.4, driftX: 0.65, driftZ: -0.4, scale: 1.35, speed: 0.34 },
    ],
    0xfff3e6,
    updaters,
    0.38
  );

  const arcticStars: Array<{ x: number; y: number; z: number; rise: number; sway: number; scale: number; speed: number }> = [];
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    arcticStars.push({
      x: Math.cos(a) * 13.4,
      y: -0.2 + (i % 3) * 0.5,
      z: Math.sin(a) * 10.4,
      rise: 2.3,
      sway: 0.25,
      scale: 0.85,
      speed: 0.24 + (i % 3) * 0.05,
    });
  }
  attachAmbientMotesSystem(parent, arcticStars, 0xffe6a3, updaters, 'crystal', 0.72);

  updaters.push((dt, time) => {
    for (const g of gears) {
      g.mesh.rotation.x += dt * g.speed;
    }
    for (const cp of chuteParcels) {
      const u = (cp.phase + time * cp.speed) % 1;
      cp.mesh.position.set(
        cp.dirX * (-0.45 + u * 0.74),
        2.96 - u * 0.42,
        0
      );
      cp.mesh.rotation.y = time * 0.9 + cp.phase * 6;
    }
  });
}

function buildCustomDetails(parent: THREE.Group, updaters: UpdaterFn[]): void {
  const hullMat = makePbrMaterial('brushedSciFiCarbon', { color: 0x26314a });
  const beaconMat = new THREE.MeshStandardMaterial({
    color: 0x38e8ff,
    emissive: 0x16b8e8,
    emissiveIntensity: 1.24,
  });
  const buoys: Array<{ group: THREE.Group; baseY: number; phase: number }> = [];

  for (const [idx, [bx, bz]] of [
    [-21.5, -18.5],
    [21.5, -18.5],
    [-21.5, 18.5],
    [21.5, 18.5],
  ].entries()) {
    const bg = new THREE.Group();
    bg.position.set(bx, 0.6, bz);
    const body = new THREE.Mesh(new THREE.OctahedronGeometry(0.55, 0), hullMat);
    const halo = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.06, 6, 16), beaconMat);
    halo.rotation.x = Math.PI / 2;
    halo.castShadow = false;
    bg.add(body, halo);
    parent.add(bg);
    buoys.push({ group: bg, baseY: 0.6, phase: idx * 1.4 });
  }

  // Scenic Dojo / Sakura Zen Shrine Islet on far North horizon (z = -23.5, clear of custom blocks)
  const shrineIslet = new THREE.Group();
  shrineIslet.position.set(0, -1.8, -23.5);
  const stoneMat = makePbrMaterial('carvedVolcanicBasalt', { color: 0x3b3f4a });
  const cedarMat = makePbrMaterial('agedOakPlanks', { color: 0x6f3d22 });
  const tatamiMat = makePbrMaterial('knitWoolFabric', { color: 0x8ea865, roughness: 0.82 });
  const brocadeMat = makePbrMaterial('knitWoolFabric', { color: 0x1d2b24, roughness: 0.75 });
  const bronzeMat = makePbrMaterial('brushedGoldMetal', { color: 0xd99e3c });

  const rockBase = new THREE.Mesh(new THREE.CylinderGeometry(5.6, 4.2, 1.8, 10), stoneMat);
  rockBase.position.y = -0.9;
  const cedarPlatform = new THREE.Mesh(new THREE.BoxGeometry(8.8, 0.32, 3.6), cedarMat);
  cedarPlatform.position.y = 0.16;
  const tatamiBorder = new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.06, 2.5), brocadeMat);
  tatamiBorder.position.set(0, 0.34, 0.15);
  const tatamiCore = new THREE.Mesh(new THREE.BoxGeometry(5.52, 0.07, 2.24), tatamiMat);
  tatamiCore.position.set(0, 0.345, 0.15);
  shrineIslet.add(rockBase, cedarPlatform, tatamiBorder, tatamiCore);

  const shrineTorii = createSculptedArchway('palace');
  shrineTorii.position.set(0, 0.32, -0.35);
  shrineIslet.add(shrineTorii);

  for (const sx of [-1, 1]) {
    const sakura = createRealisticTree('sakura', 1.15);
    sakura.position.set(sx * 3.85, 0.32, -0.2);
    shrineIslet.add(sakura);
    addHangingLantern(shrineIslet, sx * 2.8, 3.2, 0.4, 0xff7854, updaters, sx * 0.9);
  }
  const censer = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.22, 0.38, 10), bronzeMat);
  censer.position.set(0, 0.54, 0.95);
  shrineIslet.add(censer);
  enableShadows(shrineIslet, true, true);
  parent.add(shrineIslet);

  attachSteamSystem(
    shrineIslet,
    [{ x: 0, y: 0.8, z: 0.95, rise: 2.2, driftX: 0.18, driftZ: 0.12, scale: 0.36, speed: 0.32 }],
    0xefe6ff,
    updaters,
    0.34
  );
  attachSakuraPetalsSystem(parent, { x: 0, y: 2.0, z: -23.2 }, { rx: 5.5, fall: 4.2, rz: 2.4 }, 18, updaters);

  updaters.push((dt, time) => {
    beaconMat.emissiveIntensity = 1.0 + 0.3 * Math.sin(time * 3.4);
    for (const b of buoys) {
      b.group.position.y = b.baseY + Math.sin(time * 1.8 + b.phase) * 0.24;
      b.group.rotation.y += dt * 0.7;
    }
  });
}

function buildStudioDetails(parent: THREE.Group, updaters: UpdaterFn[]): void {
  const metalMat = makePbrMaterial('rivetedNavalSteel', {
    color: 0x1e293b,
    roughness: 0.36,
    metalness: 0.78,
  });
  const tallyRedMat = new THREE.MeshStandardMaterial({
    color: 0xff3b4e,
    emissive: 0xff1e36,
    emissiveIntensity: 1.4,
    roughness: 0.2,
  });
  const cyanLedMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0ea5e9,
    emissiveIntensity: 1.15,
    roughness: 0.22,
  });

  // Two Studio Broadcast Cameras on tripods just outside the arena corners
  const cams: THREE.Group[] = [];
  for (const sx of [-1, 1]) {
    const camRig = new THREE.Group();
    camRig.position.set(sx * 12.2, 0.2, 5.8);
    camRig.rotation.y = sx < 0 ? 0.68 : -0.68;

    const stand = new THREE.Mesh(getStudioPrimitiveGeometry('prim_cylinder'), metalMat);
    stand.scale.set(0.24, 1.4, 0.24);
    stand.position.y = 0.7;
    const camBody = new THREE.Mesh(getStudioPrimitiveGeometry('prim_box'), metalMat);
    camBody.scale.set(0.65, 0.48, 0.95);
    camBody.position.set(0, 1.55, 0);
    const lens = new THREE.Mesh(getStudioPrimitiveGeometry('prim_cylinder'), metalMat);
    lens.rotation.x = Math.PI / 2;
    lens.scale.set(0.32, 0.34, 0.32);
    lens.position.set(0, 1.55, -0.58);
    const tally = new THREE.Mesh(getStudioPrimitiveGeometry('shader_geosphere'), tallyRedMat);
    tally.scale.setScalar(0.09);
    tally.position.set(0, 1.88, -0.25);

    camRig.add(stand, camBody, lens, tally);
    enableShadows(camRig, true, false);
    parent.add(camRig);
    cams.push(camRig);
  }

  // Geometric icosahedron studio sound-diffuser beacons along rear edge
  const beacons: THREE.Mesh[] = [];
  for (const bx of [-9.4, 9.4]) {
    const b = new THREE.Mesh(getStudioPrimitiveGeometry('prim_icosahedron'), cyanLedMat);
    b.scale.setScalar(0.38);
    b.position.set(bx, 1.55, -7.2);
    parent.add(b);
    beacons.push(b);
  }

  updaters.push((dt, time) => {
    tallyRedMat.emissiveIntensity = 0.6 + Math.abs(Math.sin(time * 4.2)) * 1.1;
    cyanLedMat.emissiveIntensity = 0.85 + Math.sin(time * 3.0) * 0.35;
    for (let i = 0; i < cams.length; i++) {
      const baseYaw = i === 0 ? 0.68 : -0.68;
      cams[i].rotation.y = baseYaw + Math.sin(time * 0.85 + i * 1.5) * 0.14;
    }
    for (const b of beacons) {
      b.rotation.y += dt * 1.2;
      b.rotation.x += dt * 0.65;
    }
  });
}

export function buildMapMicroDetails(map: MapId, parent: THREE.Group): MicroDetailHandle {
  const detailGroup = new THREE.Group();
  detailGroup.name = `ArenaMicroDetails_${map}`;
  const updaters: UpdaterFn[] = [];

  switch (map) {
    case 'plaza':
      buildPlazaDetails(detailGroup, updaters);
      parent.add(detailGroup);
      break;
    case 'submarine':
      buildSubmarineDetails(parent, updaters);
      break;
    case 'iceberg':
      buildIcebergDetails(detailGroup, updaters);
      parent.add(detailGroup);
      break;
    case 'skywing':
      buildSkywingDetails(parent, updaters);
      break;
    case 'train':
      buildTrainDetails(parent, updaters);
      break;
    case 'volcano':
      buildVolcanoDetails(detailGroup, updaters);
      parent.add(detailGroup);
      break;
    case 'stadium':
      buildStadiumDetails(detailGroup, updaters);
      parent.add(detailGroup);
      break;
    case 'hotpot':
      buildHotpotDetails(detailGroup, updaters);
      parent.add(detailGroup);
      break;
    case 'pirate':
      buildPirateDetails(parent, updaters);
      break;
    case 'blackhole':
      buildBlackholeDetails(detailGroup, updaters);
      parent.add(detailGroup);
      break;
    case 'candy_factory':
      buildCandyFactoryDetails(detailGroup, updaters);
      parent.add(detailGroup);
      break;
    case 'ice_rink':
      buildIceRinkDetails(detailGroup, updaters);
      parent.add(detailGroup);
      break;
    case 'gauntlet':
    case 'sky_tower':
      buildObstacleTowerDetails(map, detailGroup, updaters);
      parent.add(detailGroup);
      break;
    case 'north_pole':
      buildNorthPoleDetails(detailGroup, updaters);
      parent.add(detailGroup);
      break;
    case 'studio':
      buildStudioDetails(detailGroup, updaters);
      parent.add(detailGroup);
      break;
    case 'custom':
      buildCustomDetails(detailGroup, updaters);
      parent.add(detailGroup);
      break;
    default: {
      const _exhaustive: never = map;
      void _exhaustive;
      break;
    }
  }

  return {
    update(dt: number, time: number) {
      for (const fn of updaters) {
        fn(dt, time);
      }
      if (detailGroup.parent) {
        animateChristmasProps(detailGroup, time);
      }
    },
  };
}
