import * as THREE from 'three';
import type { BossSnapshot, GameEvent, GraphicsQuality, MapId, TrailId } from '../../shared/types';
import { normalizeAnimalId, ULTIMATES } from '../../shared/constants';
import { isSharedPbrTexture, tagSharedPbr } from './PbrAssetLibrary';

const SWING_EDGE_WARM_TINT = new THREE.Color(0xfff4d2);
const MAX_TEXT_TEXTURE_CACHE = 96;

export type SwingArcStyle =
  | 'bat'
  | 'pan'
  | 'mallet'
  | 'haymaker'
  | 'punch'
  | 'uppercut'
  | 'kick'
  | 'roundhouse'
  | 'dropkick'
  | 'charge'
  | 'ultimate';

export type MenuMoveVfxCue =
  | 'celebrate'
  | 'punch_jab'
  | 'punch_cross'
  | 'punch_uppercut'
  | 'dropkick'
  | 'roundhouse'
  | 'sprint_step';

interface ActorPoseHint {
  x: number;
  y: number;
  z: number;
  facing?: number;
}

interface ParticleItem {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  sprite: THREE.Sprite;
  spriteMat: THREE.SpriteMaterial;
  useSprite: boolean;
  isStreak: boolean;
  spriteScaleMul: number;
  spin2d: number;
  fadeInRatio: number;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  rotSpeed: THREE.Vector3;
  life: number;
  maxLife: number;
  delay: number;
  gravity: number;
  drag: number;
  startScale: number;
  endScale: number;
  baseOpacity: number;
  alignToVel: boolean;
  bounceFloorY: number | null;
  bouncesLeft: number;
  useColorCool: boolean;
  colorHot: THREE.Color;
  colorCool: THREE.Color;
  twinkleSpeed: number;
  spiralSpeed: number;
  spiralAngle: number;
  spiralRadius: number;
  spiralGrow: number;
  spiralCx: number;
  spiralCz: number;
  active: boolean;
}

type ParticleShape =
  | 'spark'
  | 'puff'
  | 'drop'
  | 'feather'
  | 'streak'
  | 'chip'
  | 'crystal'
  | 'snowflake'
  | 'ribbon';

interface FireballItem {
  group: THREE.Group;
  coreSprite: THREE.Sprite;
  coreMat: THREE.SpriteMaterial;
  haloSprite: THREE.Sprite;
  haloMat: THREE.SpriteMaterial;
  spinSpeed: number;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  delay: number;
  startScale: number;
  endScale: number;
  baseOpacity: number;
  colorStart: THREE.Color;
  colorMid: THREE.Color;
  colorEnd: THREE.Color;
  active: boolean;
}

interface RingItem {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  life: number;
  maxLife: number;
  delay: number;
  startScale: number;
  endScale: number;
  baseOpacity: number;
  riseSpeed: number;
  active: boolean;
}

interface DecalItem {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  life: number;
  maxLife: number;
  startScaleX: number;
  startScaleZ: number;
  endScaleX: number;
  endScaleZ: number;
  baseOpacity: number;
  active: boolean;
}

interface KoBeamItem {
  group: THREE.Group;
  outerMesh: THREE.Mesh;
  outerMat: THREE.ShaderMaterial;
  coreMesh: THREE.Mesh;
  coreMat: THREE.ShaderMaterial;
  spineMesh: THREE.Mesh;
  spineMat: THREE.MeshBasicMaterial;
  life: number;
  maxLife: number;
  widthScale: number;
  heightScale: number;
  active: boolean;
}

interface LightningBoltItem {
  group: THREE.Group;
  outerSegments: THREE.Mesh[];
  coreSegments: THREE.Mesh[];
  outerMat: THREE.MeshBasicMaterial;
  coreMat: THREE.MeshBasicMaterial;
  life: number;
  maxLife: number;
  baseOpacity: number;
  active: boolean;
}

interface BossLaserItem {
  group: THREE.Group;
  outerMesh: THREE.Mesh;
  coreMesh: THREE.Mesh;
  spineMesh: THREE.Mesh;
  outerMat: THREE.ShaderMaterial;
  coreMat: THREE.ShaderMaterial;
  spineMat: THREE.MeshBasicMaterial;
}

interface SwingArcItem {
  group: THREE.Group;
  outerMesh: THREE.Mesh;
  outerMat: THREE.MeshBasicMaterial;
  coreMesh: THREE.Mesh;
  coreMat: THREE.MeshBasicMaterial;
  edgeGlowMesh: THREE.Mesh;
  edgeGlowMat: THREE.MeshBasicMaterial;
  style: SwingArcStyle;
  baseYaw: number;
  scaleMul: number;
  opacityMul: number;
  life: number;
  maxLife: number;
  active: boolean;
}

interface FinisherStarItem {
  sprite: THREE.Sprite;
  mat: THREE.SpriteMaterial;
  vel: THREE.Vector3;
  spinSpeed: number;
  life: number;
  maxLife: number;
  startScale: number;
  active: boolean;
}

interface PopupItem {
  sprite: THREE.Sprite;
  mat: THREE.SpriteMaterial;
  velY: number;
  life: number;
  maxLife: number;
  baseScale: number;
  tilt: number;
  isPriority: boolean;
  active: boolean;
}

interface ConfettiItem {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  rotVel: THREE.Vector3;
  phase: number;
  active: boolean;
}

const CONFETTI_COLORS = [
  0xffd700,
  0xe6294b,
  0x22c55e,
  0xffe66d,
  0xffb703,
  0x4cc9f0,
  0xffffff,
];

const EMOTE_TEXT_MAP: Record<string, string> = {
  wave: '👋 HI!',
  dance: '🎵 QUẨY!',
  angry: '💢 GỪ!',
  help: '🆘 CỨU!',
};

function makeVfxSeededRng(seedInit: number): () => number {
  let s = seedInit >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function easeOutBack(u: number): number {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(u - 1, 3) + c1 * Math.pow(u - 1, 2);
}

/**
 * Builds a silky curved crescent slash ribbon with smooth UVs + chromatic vertex-color gradient.
 */
function createCrescentArcGeometry(
  innerR: number,
  outerR: number,
  startAngle: number,
  sweepAngle: number,
  segments: number,
  coreBias = false
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segments; i++) {
    const u = i / segments;
    const angle = startAngle + u * sweepAngle;
    // Taper width smoothly toward feathered tail (u=0) and sharp leading crest (u=1)
    const widthProfile = Math.sin(Math.pow(u, 0.7) * Math.PI);
    const localInner = THREE.MathUtils.lerp(outerR - 0.03, innerR, widthProfile);
    const localOuter = outerR;

    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);

    positions.push(cosA * localInner, 0, -sinA * localInner);
    positions.push(cosA * localOuter, 0, -sinA * localOuter);

    uvs.push(u, 0);
    uvs.push(u, 1);

    const leadBright = Math.pow(u, coreBias ? 1.35 : 0.74);
    const tailFade = Math.sin(u * Math.PI);
    const innerLum = (coreBias ? 0.65 : 0.42) * leadBright * (0.35 + 0.65 * tailFade);
    const outerLum = (coreBias ? 1.0 : 0.98) * (0.38 + 0.62 * leadBright);

    const rTint = THREE.MathUtils.lerp(0.72, 1.0, leadBright);
    const gTint = THREE.MathUtils.lerp(0.78, 0.99, Math.pow(u, 1.12));
    const bTint = THREE.MathUtils.lerp(1.0, 0.95, Math.pow(u, 1.75));
    colors.push(innerLum * rTint, innerLum * gTint, innerLum * bTint);
    colors.push(outerLum * rTint, outerLum * gTint, outerLum * bTint);

    if (i < segments) {
      const base = i * 2;
      indices.push(base, base + 1, base + 2);
      indices.push(base + 1, base + 3, base + 2);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds intersecting axial planes along Z (or Y when vertical=true) for volumetric streaks,
 * lightning plasma filaments, and inner beam cores with zero hard box/cylinder edges.
 */
function createCrossBeamGeometry(
  width: number,
  axisStart: number,
  axisEnd: number,
  planes = 2,
  uvLongitudinalX = false,
  verticalY = false
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const halfW = width * 0.5;

  for (let p = 0; p < planes; p++) {
    const theta = (p / planes) * Math.PI + (planes === 2 ? Math.PI * 0.25 : 0);
    const dx = Math.cos(theta) * halfW;
    const dy = Math.sin(theta) * halfW;
    const base = p * 4;

    if (verticalY) {
      positions.push(
        -dx, axisStart, -dy,
        dx, axisStart, dy,
        -dx, axisEnd, -dy,
        dx, axisEnd, dy
      );
    } else {
      positions.push(
        -dx, -dy, axisStart,
        dx, dy, axisStart,
        -dx, -dy, axisEnd,
        dx, dy, axisEnd
      );
    }

    if (uvLongitudinalX) {
      // U (0..1) runs from tail (axisStart) to leading head (axisEnd) for 256x64 sparkStreakTex
      uvs.push(0, 0, 0, 1, 1, 0, 1, 1);
    } else {
      // U (0..1) runs across width, V (0..1) runs along beam axis for 128x256 beamGlowTex
      uvs.push(0, 0, 1, 0, 0, 1, 1, 1);
    }

    indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a gently curved, tapered ribbon/feather strip with smooth UVs (replacing flat boxes).
 */
function createCurvedFlutterGeometry(length: number, width: number, archHeight: number): THREE.BufferGeometry {
  const segs = 5;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segs; i++) {
    const u = i / segs;
    const x = (u - 0.5) * length;
    const taper = Math.sin(Math.pow(u, 0.8) * Math.PI * 0.92 + 0.12);
    const halfW = width * 0.5 * Math.max(0.18, taper);
    const zArch = Math.sin(u * Math.PI) * archHeight;

    positions.push(x, -halfW, zArch);
    positions.push(x, halfW, zArch);
    uvs.push(u, 0);
    uvs.push(u, 1);

    if (i < segs) {
      const base = i * 2;
      indices.push(base, base + 1, base + 2);
      indices.push(base + 1, base + 3, base + 2);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

const VOLUMETRIC_BEAM_VERT = /* glsl */ `
varying vec2 vUv;
varying vec3 vViewNormal;
varying vec3 vViewDir;
void main() {
  vUv = uv;
  vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
  vViewNormal = normalize(normalMatrix * normal);
  vViewDir = normalize(-mvPos.xyz);
  gl_Position = projectionMatrix * mvPos;
}
`;

const VOLUMETRIC_BEAM_FRAG = /* glsl */ `
uniform vec3 uColor;
uniform float uOpacity;
uniform float uTime;
uniform float uRimPower;
uniform float uTipFadeStart;
varying vec2 vUv;
varying vec3 vViewNormal;
varying vec3 vViewDir;
void main() {
  float facing = abs(dot(normalize(vViewNormal), normalize(vViewDir)));
  float radialGlow = pow(clamp(facing, 0.0, 1.0), uRimPower);
  float baseFade = smoothstep(0.0, 0.11, vUv.y);
  float tipFade = 1.0 - smoothstep(uTipFadeStart, 1.0, vUv.y);
  float plasmaWave = 0.85 + 0.15 * sin(vUv.y * 26.0 - uTime * 18.0 + sin(vUv.x * 12.56637) * 1.2);
  float alpha = radialGlow * baseFade * tipFade * plasmaWave * uOpacity;
  vec3 hotColor = mix(uColor, vec3(1.0), radialGlow * 0.34);
  gl_FragColor = vec4(hotColor, alpha);
}
`;

function createVolumetricBeamMaterial(
  colorHex: number,
  opacity: number,
  rimPower: number,
  tipFadeStart: number
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uOpacity: { value: opacity },
      uTime: { value: 0 },
      uRimPower: { value: rimPower },
      uTipFadeStart: { value: tipFadeStart },
    },
    vertexShader: VOLUMETRIC_BEAM_VERT,
    fragmentShader: VOLUMETRIC_BEAM_FRAG,
    transparent: true,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
}

export class VfxManager {
  public readonly root = new THREE.Group();

  private currentMap: MapId | 'menu' | 'editor' | 'podium' = 'menu';
  private vfxTime = 0;
  private readonly particles: ParticleItem[] = [];
  private readonly activeParticles: ParticleItem[] = [];
  private particleScanCursor = 0;
  private maxParticles = 460;
  private readonly confettiGroup = new THREE.Group();
  private popupsPrewarmed = false;
  private readonly fireballs: FireballItem[] = [];
  private readonly rings: RingItem[] = [];
  private readonly swingArcs: SwingArcItem[] = [];
  private readonly finisherStars: FinisherStarItem[] = [];
  private readonly popups: PopupItem[] = [];
  private readonly confetti: ConfettiItem[] = [];
  private readonly decals: DecalItem[] = [];
  private readonly koBeams: KoBeamItem[] = [];
  private readonly lightningBolts: LightningBoltItem[] = [];
  private readonly bossLasers: BossLaserItem[] = [];
  private readonly textTextureCache = new Map<string, THREE.CanvasTexture>();
  private readonly ownedVfxTextures = new Set<THREE.Texture>();
  private readonly popupThrottle = new Map<string, number>();
  private readonly popupTextDedupe = new Map<string, number>();

  // High-res soft procedural VFX textures (all registered via tagSharedPbr + ownedVfxTextures)
  private readonly softGlowTex: THREE.Texture;
  private readonly smokeWispTex: THREE.Texture;
  private readonly firePlasmaTex: THREE.Texture;
  private readonly shockwaveTex: THREE.Texture;
  private readonly sparkStreakTex: THREE.Texture;
  private readonly flareStarTex: THREE.Texture;
  private readonly splashSprayTex: THREE.Texture;
  private readonly arcTrailTex: THREE.Texture;
  private readonly beamGlowTex: THREE.Texture;
  private readonly skateStreakTex: THREE.Texture;
  private readonly scorchTex: THREE.Texture;

  // Soft volumetric & ribbon geometries (zero Octahedron, Sphere, Box, or hard Ring primitives)
  private readonly streakCrossGeo = createCrossBeamGeometry(0.18, -0.46, 0.24, 2, true, false);
  private readonly featherGeo = createCurvedFlutterGeometry(0.28, 0.13, 0.028);
  private readonly ribbonGeo = createCurvedFlutterGeometry(0.3, 0.1, 0.036);
  private readonly chipGeo = createCurvedFlutterGeometry(0.22, 0.085, 0.018);
  private readonly shockwavePlaneGeo = new THREE.PlaneGeometry(1.32, 1.32);
  private readonly decalStreakGeo = new THREE.PlaneGeometry(0.22, 0.96);
  private readonly decalScorchGeo = new THREE.PlaneGeometry(1.85, 1.85);
  private readonly koBeamOuterGeo = new THREE.CylinderGeometry(0.55, 2.35, 26, 24, 1, true);
  private readonly koBeamCoreGeo = new THREE.CylinderGeometry(0.22, 0.92, 26, 20, 1, true);
  private readonly koBeamSpineGeo = createCrossBeamGeometry(1.35, 0, 26, 3, false, true);
  private readonly lightningOuterSegGeo = createCrossBeamGeometry(0.26, -0.5, 0.5, 2, false, false);
  private readonly lightningCoreSegGeo = createCrossBeamGeometry(0.095, -0.5, 0.5, 2, false, false);
  private readonly laserOuterGeo = new THREE.CylinderGeometry(0.52, 0.52, 1, 20, 1, true);
  private readonly laserCoreGeo = new THREE.CylinderGeometry(0.21, 0.21, 1, 16, 1, true);
  private readonly laserSpineGeo = createCrossBeamGeometry(0.46, 0, 1, 2, false, false);
  private readonly swingArcGeo = createCrescentArcGeometry(0.58, 1.32, -Math.PI * 0.46, Math.PI * 0.92, 34, false);
  private readonly swingCoreGeo = createCrescentArcGeometry(0.92, 1.33, -Math.PI * 0.38, Math.PI * 0.82, 32, true);
  private readonly batArcGeo = createCrescentArcGeometry(0.66, 1.58, -Math.PI * 0.64, Math.PI * 1.26, 40, false);
  private readonly batCoreGeo = createCrescentArcGeometry(1.1, 1.59, -Math.PI * 0.54, Math.PI * 1.16, 38, true);
  private readonly trailRibGeo = createCrescentArcGeometry(0.44, 1.66, -Math.PI * 0.7, Math.PI * 1.28, 40, false);
  private readonly confettiGeo = createCurvedFlutterGeometry(0.21, 0.11, 0.022);
  private readonly starConfettiGeo = new THREE.PlaneGeometry(0.28, 0.28);

  private readonly seenEventIds = new Set<string>();
  private readonly seenEventOrder: string[] = [];

  private confettiActive = false;
  private confettiCenter = new THREE.Vector3(0, 5.5, 0);
  private stormLightningTimer = 2.8;
  private readonly boltPointsTemp: THREE.Vector3[] = Array.from({ length: 9 }, () => new THREE.Vector3());
  private readonly boltAxisA = new THREE.Vector3();
  private readonly boltAxisB = new THREE.Vector3();
  private readonly boltDir = new THREE.Vector3();
  private readonly boltMid = new THREE.Vector3();
  private readonly ringTintTemp = new THREE.Color();

  constructor() {
    this.shockwavePlaneGeo.rotateX(-Math.PI / 2);
    this.decalStreakGeo.rotateX(-Math.PI / 2);
    this.decalScorchGeo.rotateX(-Math.PI / 2);
    this.koBeamOuterGeo.translate(0, 13, 0);
    this.koBeamCoreGeo.translate(0, 13, 0);
    this.laserOuterGeo.rotateX(Math.PI / 2);
    this.laserOuterGeo.translate(0, 0, 0.5);
    this.laserCoreGeo.rotateX(Math.PI / 2);
    this.laserCoreGeo.translate(0, 0, 0.5);

    this.softGlowTex = this.registerOwnedVfxTexture(this.createSoftGlowTexture());
    this.smokeWispTex = this.registerOwnedVfxTexture(this.createSmokeWispTexture());
    this.firePlasmaTex = this.registerOwnedVfxTexture(this.createFirePlasmaTexture());
    this.shockwaveTex = this.registerOwnedVfxTexture(this.createShockwaveTexture());
    this.sparkStreakTex = this.registerOwnedVfxTexture(this.createSparkStreakTexture());
    this.flareStarTex = this.registerOwnedVfxTexture(this.createFlareStarTexture());
    this.splashSprayTex = this.registerOwnedVfxTexture(this.createSplashSprayTexture());
    this.arcTrailTex = this.registerOwnedVfxTexture(this.createArcTrailTexture());
    this.beamGlowTex = this.registerOwnedVfxTexture(this.createBeamGlowTexture());
    this.skateStreakTex = this.registerOwnedVfxTexture(this.createSkateStreakTexture());
    this.scorchTex = this.registerOwnedVfxTexture(this.createScorchTexture());

    this.swingArcGeo.rotateY(-Math.PI / 2);
    this.swingCoreGeo.rotateY(-Math.PI / 2);
    this.batArcGeo.rotateY(-Math.PI / 2);
    this.batCoreGeo.rotateY(-Math.PI / 2);
    this.trailRibGeo.rotateY(-Math.PI / 2);

    // Pre-allocate hybrid particle pool (460: camera-facing volumetric sprites + 3D velocity streaks/ribbons)
    for (let i = 0; i < 460; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        map: this.sparkStreakTex,
        transparent: true,
        opacity: 1,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.streakCrossGeo, mat);
      mesh.visible = false;

      const spriteMat = new THREE.SpriteMaterial({
        color: 0xffffff,
        map: this.smokeWispTex,
        transparent: true,
        opacity: 1,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(spriteMat);
      sprite.visible = false;

      this.particles.push({
        mesh,
        mat,
        sprite,
        spriteMat,
        useSprite: true,
        isStreak: false,
        spriteScaleMul: 0.52,
        spin2d: 0,
        fadeInRatio: 0.14,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        rotSpeed: new THREE.Vector3(),
        life: 0,
        maxLife: 0.5,
        delay: 0,
        gravity: -16,
        drag: 0,
        startScale: 1,
        endScale: 0.1,
        baseOpacity: 1,
        alignToVel: false,
        bounceFloorY: null,
        bouncesLeft: 0,
        useColorCool: false,
        colorHot: new THREE.Color(0xffffff),
        colorCool: new THREE.Color(0xff5400),
        twinkleSpeed: 0,
        spiralSpeed: 0,
        spiralAngle: 0,
        spiralRadius: 0,
        spiralGrow: 0,
        spiralCx: 0,
        spiralCz: 0,
        active: false,
      });
    }

    // Pre-allocate layered volumetric plasma fireball & atmospheric bloom corona pool (24)
    for (let i = 0; i < 24; i++) {
      const group = new THREE.Group();
      group.visible = false;

      const haloMat = new THREE.SpriteMaterial({
        color: 0xff8c24,
        map: this.softGlowTex,
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const haloSprite = new THREE.Sprite(haloMat);

      const coreMat = new THREE.SpriteMaterial({
        color: 0xffffff,
        map: this.firePlasmaTex,
        transparent: true,
        opacity: 1,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const coreSprite = new THREE.Sprite(coreMat);

      group.add(haloSprite, coreSprite);
      this.fireballs.push({
        group,
        coreSprite,
        coreMat,
        haloSprite,
        haloMat,
        spinSpeed: (i % 2 === 0 ? 1 : -1) * (1.2 + (i % 5) * 0.35),
        vel: new THREE.Vector3(),
        life: 0,
        maxLife: 0.48,
        delay: 0,
        startScale: 0.5,
        endScale: 2.0,
        baseOpacity: 0.95,
        colorStart: new THREE.Color(0xfff6c2),
        colorMid: new THREE.Color(0xff6a00),
        colorEnd: new THREE.Color(0xb81d13),
        active: false,
      });
    }

    // Pre-allocate pixel-smooth shockwave & water ripple wavefront pool (42 — zero polygonal RingGeometry edges)
    for (let i = 0; i < 42; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        map: this.shockwaveTex,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.shockwavePlaneGeo, mat);
      mesh.rotation.order = 'YXZ';
      mesh.visible = false;
      this.rings.push({
        mesh,
        mat,
        life: 0,
        maxLife: 0.35,
        delay: 0,
        startScale: 0.4,
        endScale: 2.5,
        baseOpacity: 0.88,
        riseSpeed: 0,
        active: false,
      });
    }

    // Pre-allocate silky alpha-feathered motion-blur weapon slash crescent pool (24)
    for (let i = 0; i < 24; i++) {
      const group = new THREE.Group();
      group.rotation.order = 'YXZ';
      group.visible = false;

      const edgeGlowMat = new THREE.MeshBasicMaterial({
        color: 0xffb703,
        map: this.arcTrailTex,
        vertexColors: true,
        transparent: true,
        opacity: 0.76,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const edgeGlowMesh = new THREE.Mesh(this.trailRibGeo, edgeGlowMat);
      edgeGlowMesh.position.y = -0.012;

      const outerMat = new THREE.MeshBasicMaterial({
        color: 0xffe066,
        map: this.arcTrailTex,
        vertexColors: true,
        transparent: true,
        opacity: 0.94,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const outerMesh = new THREE.Mesh(this.swingArcGeo, outerMat);

      const coreMat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        map: this.arcTrailTex,
        vertexColors: true,
        transparent: true,
        opacity: 0.98,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const coreMesh = new THREE.Mesh(this.swingCoreGeo, coreMat);
      coreMesh.position.y = 0.014;

      group.add(edgeGlowMesh, outerMesh, coreMesh);
      this.swingArcs.push({
        group,
        outerMesh,
        outerMat,
        coreMesh,
        coreMat,
        edgeGlowMesh,
        edgeGlowMat,
        style: 'bat',
        baseYaw: 0,
        scaleMul: 1,
        opacityMul: 1,
        life: 0,
        maxLife: 0.22,
        active: false,
      });
    }

    // Pre-allocate sleek optical 4-point lens-flare finisher burst pool (40)
    for (let i = 0; i < 40; i++) {
      const mat = new THREE.SpriteMaterial({
        color: 0xffd13b,
        map: this.flareStarTex,
        transparent: true,
        opacity: 1,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.visible = false;
      this.finisherStars.push({
        sprite,
        mat,
        vel: new THREE.Vector3(),
        spinSpeed: 4,
        life: 0,
        maxLife: 0.6,
        startScale: 1.5,
        active: false,
      });
    }

    // Pre-allocate floating comic billboard popups (16)
    for (let i = 0; i < 16; i++) {
      const mat = new THREE.SpriteMaterial({
        transparent: true,
        opacity: 1,
        depthTest: false,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.visible = false;
      sprite.renderOrder = 30;
      this.popups.push({
        sprite,
        mat,
        velY: 1.5,
        life: 0,
        maxLife: 0.9,
        baseScale: 2.1,
        tilt: 0,
        isPriority: false,
        active: false,
      });
    }

    // Pre-allocate celebratory golden podium confetti & optical sparkle pool (110)
    for (let i = 0; i < 110; i++) {
      const isStar = i % 5 === 0;
      const colorHex = isStar ? 0xffea75 : CONFETTI_COLORS[i % CONFETTI_COLORS.length];
      const mat = new THREE.MeshBasicMaterial({
        color: colorHex,
        map: isStar ? this.flareStarTex : this.arcTrailTex,
        transparent: true,
        opacity: isStar ? 0.96 : 0.94,
        blending: isStar ? THREE.AdditiveBlending : THREE.NormalBlending,
        depthWrite: !isStar,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(isStar ? this.starConfettiGeo : this.confettiGeo, mat);
      mesh.visible = false;
      this.confettiGroup.add(mesh);
      this.confetti.push({
        mesh,
        vel: new THREE.Vector3(),
        rotVel: new THREE.Vector3(),
        phase: i * 0.7,
        active: false,
      });
    }

    // Pre-allocate pooled floor decals (64 — feathered ice-skate scratches & soft blast scorches)
    for (let i = 0; i < 64; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        map: this.skateStreakTex,
        transparent: true,
        opacity: 0.5,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      });
      const mesh = new THREE.Mesh(this.decalStreakGeo, mat);
      mesh.rotation.order = 'YXZ';
      mesh.renderOrder = 3;
      mesh.visible = false;
      this.decals.push({
        mesh,
        mat,
        life: 0,
        maxLife: 1.5,
        startScaleX: 1,
        startScaleZ: 1,
        endScaleX: 1,
        endScaleZ: 1,
        baseOpacity: 0.5,
        active: false,
      });
    }

    // Pre-allocate volumetric Fresnel KO sky-beam pillars (12 — zero hard cylinder edges)
    for (let i = 0; i < 12; i++) {
      const group = new THREE.Group();
      group.visible = false;
      const outerMat = createVolumetricBeamMaterial(0xffd13b, 0.52, 1.95, 0.55);
      const outerMesh = new THREE.Mesh(this.koBeamOuterGeo, outerMat);

      const coreMat = createVolumetricBeamMaterial(0xffffff, 0.72, 3.1, 0.62);
      const coreMesh = new THREE.Mesh(this.koBeamCoreGeo, coreMat);

      const spineMat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        map: this.beamGlowTex,
        transparent: true,
        opacity: 0.68,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const spineMesh = new THREE.Mesh(this.koBeamSpineGeo, spineMat);

      group.add(outerMesh, coreMesh, spineMesh);
      this.koBeams.push({
        group,
        outerMesh,
        outerMat,
        coreMesh,
        coreMat,
        spineMesh,
        spineMat,
        life: 0,
        maxLife: 0.75,
        widthScale: 1,
        heightScale: 1,
        active: false,
      });
    }

    // Pre-allocate dual-shell glowing plasma lightning arcs (16 bolts × 8 segments — zero BoxGeometry bricks)
    for (let i = 0; i < 16; i++) {
      const group = new THREE.Group();
      group.visible = false;
      const outerMat = new THREE.MeshBasicMaterial({
        color: 0x38e8ff,
        map: this.beamGlowTex,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const coreMat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        map: this.beamGlowTex,
        transparent: true,
        opacity: 0.96,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const outerSegments: THREE.Mesh[] = [];
      const coreSegments: THREE.Mesh[] = [];
      for (let s = 0; s < 8; s++) {
        const outerSeg = new THREE.Mesh(this.lightningOuterSegGeo, outerMat);
        const coreSeg = new THREE.Mesh(this.lightningCoreSegGeo, coreMat);
        group.add(outerSeg, coreSeg);
        outerSegments.push(outerSeg);
        coreSegments.push(coreSeg);
      }
      this.lightningBolts.push({
        group,
        outerSegments,
        coreSegments,
        outerMat,
        coreMat,
        life: 0,
        maxLife: 0.22,
        baseOpacity: 0.88,
        active: false,
      });
    }

    // Pre-allocate volumetric Mecha-Void Laser Beam pool (4 — Fresnel shader hull + soft plasma spine)
    for (let i = 0; i < 4; i++) {
      const group = new THREE.Group();
      group.visible = false;
      const outerMat = createVolumetricBeamMaterial(0xc026d3, 0.58, 2.0, 0.86);
      const outerMesh = new THREE.Mesh(this.laserOuterGeo, outerMat);
      const coreMat = createVolumetricBeamMaterial(0xf0f9ff, 0.92, 3.25, 0.9);
      const coreMesh = new THREE.Mesh(this.laserCoreGeo, coreMat);
      const spineMat = new THREE.MeshBasicMaterial({
        color: 0xf5d0fe,
        map: this.beamGlowTex,
        transparent: true,
        opacity: 0.8,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const spineMesh = new THREE.Mesh(this.laserSpineGeo, spineMat);
      group.add(outerMesh, coreMesh, spineMesh);
      this.bossLasers.push({ group, outerMesh, coreMesh, spineMesh, outerMat, coreMat, spineMat });
    }
  }

  private attachNode(node: THREE.Object3D): void {
    if (node.parent !== this.root) {
      this.root.add(node);
    }
  }

  private detachNode(node: THREE.Object3D): void {
    if (node.parent === this.root) {
      this.root.remove(node);
    }
  }

  public setQuality(quality: GraphicsQuality): void {
    this.maxParticles = quality === 'smooth' ? 120 : quality === 'high' ? 240 : 460;
    while (this.activeParticles.length > this.maxParticles) {
      const p = this.activeParticles.pop()!;
      p.active = false;
      p.mesh.visible = false;
      p.sprite.visible = false;
      this.detachNode(p.mesh);
      this.detachNode(p.sprite);
    }
  }

  public prewarmCommonPopups(): void {
    if (this.popupsPrewarmed || typeof document === 'undefined') return;
    this.popupsPrewarmed = true;
    const warmList: ReadonlyArray<[string, string]> = [
      ['BỐP!', '#ffffff'],
      ['CHÁT!', '#ffd23f'],
      ['MÓC HÀM!', '#ff9f1c'],
      ['ĐÁ THẲNG!', '#90e0ef'],
      ['ĐÁ XOAY!', '#72efdd'],
      ['SONG PHI CƯỚC!', '#38e8ff'],
      ['💥 HẠ ĐO VÁN!', '#ff595e'],
      ['⚡ NÉ ĐỈNH!', '#72efdd'],
      ['🛡️ PHẢN ĐÒN!', '#ffd700'],
      ['🛡️ PHẢN ĐẠN!', '#38e8ff'],
      ['💔 VỠ KHIÊN!', '#ff595e'],
    ];
    for (const [text, color] of warmList) {
      this.getOrCreateTextTexture(text, color);
    }
  }

  public setMap(map: MapId | 'menu' | 'editor' | 'podium'): void {
    this.currentMap = map;
  }

  public handleEvents(
    events: GameEvent[],
    mapId?: MapId,
    actorPositions?: Map<string, ActorPoseHint>
  ): void {
    const activeMap = mapId ?? this.currentMap;

    for (const ev of events) {
      if (this.seenEventIds.has(ev.id)) continue;
      this.rememberEvent(ev.id);

      const intensity = Math.max(0.5, Math.min(1.65, ev.intensity ?? 1));
      const isFinisher = (ev.intensity ?? 1) >= 1.5;

      switch (ev.type) {
        case 'hit': {
          const isGuardBreak = ev.text === '💔 VỠ KHIÊN!';
          const isHaymaker = ev.text === 'MEGA POW!';
          const isSongPhiHit = !ev.weaponType && ev.text === 'SONG PHI CƯỚC!';
          const isRoundhouseHit = !ev.weaponType && ev.text === 'ĐÁ XOAY!';
          const isSnapKickHit = !ev.weaponType && ev.text === 'ĐÁ THẲNG!';
          const isKickHit = isSongPhiHit || isRoundhouseHit || isSnapKickHit;
          const isUppercut =
            !ev.weaponType && !isKickHit && !isGuardBreak && (ev.moveVariant === 2 || ev.text === 'MÓC HÀM!');
          const isPowerCross =
            !ev.weaponType && !isKickHit && !isGuardBreak && (ev.moveVariant === 1 || ev.text === 'CHÁT!');
          const isWeaponFinisher = Boolean(ev.weaponType) && ev.moveVariant === 2;
          const isHeavy =
            ev.weaponType === 'pan' ||
            ev.weaponType === 'mallet' ||
            ev.weaponType === 'bat' ||
            ev.weaponType === 'shovel' ||
            ev.weaponType === 'nunchucks' ||
            isGuardBreak ||
            isHaymaker ||
            isUppercut ||
            isSongPhiHit ||
            isRoundhouseHit ||
            isWeaponFinisher;

          // Derive impact direction from attacker -> hit position when available
          let dirX = 0;
          let dirZ = 0;
          const actor = ev.actorId && actorPositions ? actorPositions.get(ev.actorId) : undefined;
          if (actor) {
            const dx = ev.x - actor.x;
            const dz = ev.z - actor.z;
            const len = Math.hypot(dx, dz);
            if (len > 0.08) {
              dirX = dx / len;
              dirZ = dz / len;
            } else if (actor.facing !== undefined) {
              dirX = Math.sin(actor.facing);
              dirZ = Math.cos(actor.facing);
            }
          }

          // Directional shock-sparks cone + heated metallic bouncing spark showers on heavy metallic strikes
          const isMetallicHit =
            ev.weaponType === 'pan' ||
            ev.weaponType === 'shovel' ||
            ev.weaponType === 'taser' ||
            ev.weaponType === 'mallet' ||
            isHaymaker;
          const sparkColors = isSongPhiHit
            ? [0xffffff, 0x38e8ff, 0xffd13b, 0xff9f1c]
            : isRoundhouseHit || isSnapKickHit
            ? [0xffffff, 0x72efdd, 0x38e8ff, 0xffe066]
            : isHaymaker || isUppercut
            ? [0xffffff, 0xffd13b, 0xff7b00, 0xff595e]
            : ev.weaponType === 'pan' || ev.weaponType === 'shovel'
            ? [0xffffff, 0xffe49c, 0xff9f1c]
            : ev.weaponType === 'taser'
            ? [0xe0f8ff, 0x38e8ff, 0xffd13b]
            : ev.weaponType === 'mallet'
            ? [0xffffff, 0xff5ca8, 0xffd13b]
            : isPowerCross
            ? [0xffffff, 0xffe066, 0xff9f1c]
            : [0xffffff, 0xffd13b, 0xff7b00];
          this.spawnDirectionalSparks(
            ev.x,
            ev.y + 0.32,
            ev.z,
            dirX,
            dirZ,
            isSongPhiHit ? 18 : isHeavy ? 14 : 9,
            sparkColors,
            (isSongPhiHit ? 9.4 : 7.8) * intensity,
            0.34
          );
          if (isUppercut) {
            // Rising golden spark fountain for combo uppercut finisher
            for (let u = 0; u < 7; u++) {
              const ang = (u / 7) * Math.PI * 2 + Math.random() * 0.4;
              const hSpd = 1.4 + Math.random() * 2.2;
              this.spawnSingleParticle({
                x: ev.x + Math.cos(ang) * 0.16,
                y: ev.y + 0.24,
                z: ev.z + Math.sin(ang) * 0.16,
                vx: Math.cos(ang) * hSpd + dirX * 1.4,
                vy: 5.4 + Math.random() * 4.2,
                vz: Math.sin(ang) * hSpd + dirZ * 1.4,
                color: u % 2 === 0 ? 0xffd13b : 0xff7b00,
                maxLife: 0.36 + Math.random() * 0.1,
                delay: 0,
                gravity: -12.5,
                drag: 1.6,
                startScale: 0.92,
                endScale: 0.12,
                baseOpacity: 0.96,
                shape: u % 3 === 0 ? 'streak' : 'spark',
                alignToVel: u % 3 === 0,
              });
            }
          }
          if (isMetallicHit) {
            this.spawnMetallicSparkShower(
              ev.x,
              ev.y + 0.34,
              ev.z,
              dirX,
              dirZ,
              Math.max(-0.2, ev.y - 0.18),
              isFinisher ? 18 : 13,
              ev.weaponType === 'taser' ? 0xe0fbff : 0xfff8d6,
              ev.weaponType === 'taser' ? 0x0ea5e9 : 0xff5400,
              9.6 * intensity
            );
          }

          // Cartoon puff cloud
          this.spawnBurst(
            ev.x,
            ev.y + 0.28,
            ev.z,
            isHeavy ? 7 : 5,
            isKickHit ? [0xffffff, 0xe0fbfc] : [0xffffff, 0xfff3d6],
            3.8 * intensity,
            0.38,
            -3,
            1.15,
            'puff'
          );

          // Crisp horizontal + angled impact shockwave rings
          const ringColor = isSongPhiHit
            ? 0x38e8ff
            : isRoundhouseHit || isSnapKickHit
            ? 0x72efdd
            : isHaymaker || isUppercut
            ? 0xff9f1c
            : ev.weaponType === 'mallet'
            ? 0xff5ca8
            : ev.weaponType === 'pan'
            ? 0x90e0ef
            : isHeavy || isPowerCross
            ? 0xffd13b
            : 0xffffff;
          this.spawnRing(
            ev.x,
            ev.y + 0.14,
            ev.z,
            ringColor,
            0.36,
            (isSongPhiHit ? 3.1 : 2.35) * intensity,
            0.3
          );
          const impactYaw = dirX !== 0 || dirZ !== 0 ? Math.atan2(dirX, dirZ) : Math.random() * Math.PI;
          this.spawnRing(
            ev.x,
            ev.y + 0.36,
            ev.z,
            isSongPhiHit ? 0xffd13b : isUppercut ? 0xffd13b : 0xffffff,
            0.25,
            (isSongPhiHit ? 2.8 : isUppercut ? 2.25 : 1.85) * intensity,
            0.24,
            0.9,
            0,
            isUppercut ? Math.PI * 0.28 : Math.PI * 0.44,
            impactYaw,
            isUppercut ? 1.8 : 0
          );

          // Comic star burst on heavy/finisher strikes
          if (isFinisher || isSongPhiHit) {
            this.spawnFinisherStars(ev.x, ev.y + 0.48, ev.z);
          } else if (isHeavy) {
            this.spawnStarBurst(
              ev.x,
              ev.y + 0.42,
              ev.z,
              isUppercut || isRoundhouseHit ? 7 : 5,
              isRoundhouseHit
                ? [0x72efdd, 0x38e8ff, 0xffffff]
                : isUppercut
                ? [0xff9f1c, 0xffd13b, 0xffffff]
                : [0xffd13b, 0xffffff],
              isUppercut || isRoundhouseHit ? 6.4 : 5.6,
              0.4,
              isUppercut || isRoundhouseHit ? 1.15 : 1.0
            );
          }

          if (!ev.weaponType && !isHaymaker && actor?.facing !== undefined) {
            if (isSongPhiHit) {
              this.spawnSwingArc(ev.x, ev.y + 0.32, ev.z, actor.facing, 0xffd13b, 'dropkick');
            } else if (isRoundhouseHit) {
              this.spawnSwingArc(ev.x, ev.y + 0.32, ev.z, actor.facing, 0x72efdd, 'roundhouse');
            } else if (isSnapKickHit) {
              this.spawnSwingArc(ev.x, ev.y + 0.3, ev.z, actor.facing, 0x72efdd, 'kick');
            } else if (isUppercut) {
              this.spawnSwingArc(
                actor.x + Math.sin(actor.facing) * 0.24,
                ev.y + 0.22,
                actor.z + Math.cos(actor.facing) * 0.24,
                actor.facing,
                0xff9f1c,
                'uppercut'
              );
            } else {
              this.spawnSwingArc(
                actor.x + Math.sin(actor.facing) * 0.22,
                ev.y + 0.3,
                actor.z + Math.cos(actor.facing) * 0.22,
                actor.facing,
                isFinisher ? 0xff9f1c : isPowerCross ? 0xffd13b : 0xfff3b0,
                'punch'
              );
            }
          }

          if (isGuardBreak) {
            // Shattering shield shards + crimson/cyan radial shockwave for Charged Guard Break!
            this.spawnBurst(
              ev.x,
              ev.y + 0.55,
              ev.z,
              14,
              [0x38e8ff, 0x7dd3fc, 0xff595e, 0xffffff],
              8.6,
              0.54,
              -14,
              1.18,
              'crystal',
              Math.max(-0.2, ev.y - 0.1)
            );
            this.spawnRing(ev.x, ev.y + 0.45, ev.z, 0xff595e, 0.35, 3.8, 0.36, 0.96);
            this.spawnRing(ev.x, ev.y + 0.52, ev.z, 0x38e8ff, 0.28, 3.0, 0.28, 0.9, 0.04);
          }

          const defaultText =
            isGuardBreak
              ? '💔 VỠ KHIÊN!'
              : isFinisher || isHaymaker
              ? '💥 CHÍ MẠNG!'
              : isUppercut
              ? 'MÓC HÀM!'
              : isPowerCross
              ? 'CHÁT!'
              : ev.weaponType === 'pan'
              ? 'BONK!'
              : ev.weaponType === 'bat'
              ? 'HOMERUN!'
              : ev.weaponType === 'mallet'
              ? 'SQUEAK!'
              : 'POW!';
          const popupColor = isGuardBreak
            ? '#ff595e'
            : isSongPhiHit
            ? '#38e8ff'
            : isRoundhouseHit
            ? '#72efdd'
            : isSnapKickHit
            ? '#90e0ef'
            : isHaymaker || isUppercut
            ? '#ff9f1c'
            : isHeavy || isFinisher || isPowerCross
            ? '#ffd23f'
            : '#ffffff';
          this.spawnPopup(
            ev.x,
            ev.y + (isSongPhiHit || isGuardBreak ? 1.24 : 1.02),
            ev.z,
            ev.text ?? defaultText,
            popupColor,
            isGuardBreak || isFinisher || isHaymaker || isUppercut || isSongPhiHit || isRoundhouseHit,
            { dedupeActorId: ev.targetId ?? ev.actorId }
          );
          break;
        }

        case 'headbutt': {
          this.spawnDirectionalSparks(ev.x, ev.y + 0.35, ev.z, 0, 0, 9, [0xffffff, 0xffe066], 6.4, 0.3);
          this.spawnBurst(ev.x, ev.y + 0.3, ev.z, 6, [0xffffff, 0xffe066], 4.2, 0.36, -6, 1.0, 'puff');
          this.spawnRing(ev.x, ev.y + 0.16, ev.z, 0xffe066, 0.35, 2.0, 0.28);
          break;
        }

        case 'dropkick': {
          const dkActor = ev.actorId && actorPositions ? actorPositions.get(ev.actorId) : undefined;
          const dkYaw = dkActor?.facing ?? Math.atan2(ev.x, ev.z);
          const fwdX = Math.sin(dkYaw);
          const fwdZ = Math.cos(dkYaw);
          const kickVariant =
            ev.moveVariant ??
            (ev.text === 'SONG PHI CƯỚC!' || intensity >= 1.3
              ? 2
              : ev.text === 'ĐÁ XOAY!'
              ? 1
              : 0);

          if (kickVariant === 2) {
            // SONG PHI CƯỚC! — Blazing twin cyan+gold flying double-leg dropkick
            this.spawnSwingArc(ev.x, ev.y + 0.34, ev.z, dkYaw, 0x38e8ff, 'dropkick');
            this.spawnSwingArc(
              ev.x + fwdX * 0.24,
              ev.y + 0.42,
              ev.z + fwdZ * 0.24,
              dkYaw,
              0xffd13b,
              'dropkick'
            );
            this.spawnDirectionalSparks(
              ev.x,
              ev.y + 0.34,
              ev.z,
              fwdX,
              fwdZ,
              16,
              [0xffffff, 0x38e8ff, 0xffd13b, 0xff9f1c],
              9.8 * intensity,
              0.38
            );
            this.spawnStarBurst(
              ev.x + fwdX * 0.22,
              ev.y + 0.44,
              ev.z + fwdZ * 0.22,
              7,
              [0x38e8ff, 0xffd13b, 0xffffff],
              6.8,
              0.42,
              1.18
            );
            this.spawnBurst(
              ev.x - fwdX * 0.18,
              ev.y + 0.24,
              ev.z - fwdZ * 0.18,
              8,
              [0xe0fbfc, 0x72efdd, 0xffffff],
              4.8 * intensity,
              0.38,
              -3.5,
              1.08,
              'puff'
            );
            this.spawnDust(ev.x, ev.y + 0.04, ev.z, dkYaw);
            // Tilted forward sonic boom ring + golden kinetic shockwave
            this.spawnRing(
              ev.x + fwdX * 0.3,
              ev.y + 0.42,
              ev.z + fwdZ * 0.3,
              0x38e8ff,
              0.36,
              3.35 * intensity,
              0.34,
              0.94,
              0,
              Math.PI * 0.48,
              dkYaw
            );
            this.spawnRing(
              ev.x,
              ev.y + 0.18,
              ev.z,
              0xffd13b,
              0.38,
              3.0 * intensity,
              0.32,
              0.86,
              0.03
            );
            this.spawnPopup(
              ev.x,
              ev.y + 1.24,
              ev.z,
              ev.text ?? 'SONG PHI CƯỚC!',
              '#38e8ff',
              true
            );
          } else if (kickVariant === 1) {
            // ĐÁ XOAY! — Wide 360° spinning roundhouse whirlwind
            this.spawnSwingArc(ev.x, ev.y + 0.34, ev.z, dkYaw, 0x4cc9f0, 'roundhouse');
            this.spawnDirectionalSparks(
              ev.x,
              ev.y + 0.34,
              ev.z,
              fwdX,
              fwdZ,
              13,
              [0x72efdd, 0xffffff, 0xffe066],
              8.0 * intensity,
              0.34
            );
            this.spawnBurst(
              ev.x,
              ev.y + 0.26,
              ev.z,
              7,
              [0xe0fbfc, 0x72efdd, 0xffffff],
              4.4 * intensity,
              0.36,
              -3,
              1.0,
              'puff'
            );
            this.spawnRing(ev.x, ev.y + 0.36, ev.z, 0x72efdd, 0.42, 3.05 * intensity, 0.32, 0.92);
            this.spawnRing(ev.x, ev.y + 0.14, ev.z, 0xe0fbfc, 0.32, 2.35 * intensity, 0.26, 0.72, 0.02);
          } else {
            // ĐÁ THẲNG! — Crisp front snap kick
            this.spawnSwingArc(ev.x, ev.y + 0.3, ev.z, dkYaw, 0x72efdd, 'kick');
            this.spawnDirectionalSparks(
              ev.x,
              ev.y + 0.3,
              ev.z,
              fwdX,
              fwdZ,
              10,
              [0xffffff, 0x72efdd, 0x38e8ff],
              7.2 * intensity,
              0.3
            );
            this.spawnBurst(ev.x, ev.y + 0.24, ev.z, 5, [0xe0fbfc, 0x72efdd], 3.8, 0.32, -4, 0.9, 'puff');
            this.spawnRing(
              ev.x + fwdX * 0.22,
              ev.y + 0.34,
              ev.z + fwdZ * 0.22,
              0x4cc9f0,
              0.26,
              2.05 * intensity,
              0.26,
              0.86,
              0,
              Math.PI * 0.42,
              dkYaw
            );
          }
          break;
        }

        case 'ko': {
          this.spawnDirectionalSparks(
            ev.x,
            ev.y + 0.5,
            ev.z,
            0,
            0,
            isFinisher ? 16 : 11,
            [0xffd13b, 0xff595e, 0xffffff],
            8.2 * (isFinisher ? 1.2 : 1),
            0.44
          );
          this.spawnBurst(
            ev.x,
            ev.y + 0.45,
            ev.z,
            isFinisher ? 12 : 8,
            [0xffffff, 0xffe066, 0xff8fa3],
            5.4 * (isFinisher ? 1.2 : 1),
            0.54,
            -8,
            1.25,
            'puff'
          );
          this.spawnRing(ev.x, ev.y + 0.2, ev.z, 0xff595e, 0.4, isFinisher ? 4.1 : 3.0, 0.4);
          this.spawnRing(ev.x, ev.y + 0.24, ev.z, 0xffd13b, 0.25, isFinisher ? 3.2 : 2.3, 0.32, 0.85, 0.04);
          if (isFinisher) {
            this.spawnFinisherStars(ev.x, ev.y + 0.65, ev.z);
          } else {
            this.spawnStarBurst(ev.x, ev.y + 0.55, ev.z, 6, [0xffd13b, 0xff595e, 0xffffff], 6.4, 0.45, 1.15);
          }
          this.spawnKoBeam(
            ev.x,
            ev.y,
            ev.z,
            isFinisher ? 0xffd13b : 0xff595e,
            isFinisher ? 1.0 : 0.72,
            isFinisher ? 1.0 : 0.68
          );
          this.spawnPopup(ev.x, ev.y + 1.28, ev.z, ev.text ?? '💥 HẠ ĐO VÁN!', '#ff595e', true);
          break;
        }

        case 'wake': {
          this.spawnBurst(ev.x, ev.y + 0.4, ev.z, 10, [0x4cc9f0, 0x8ac926, 0xffffff], 4.2, 0.42, -6, 0.95, 'spark');
          this.spawnRing(ev.x, ev.y + 0.14, ev.z, 0x72efdd, 0.3, 1.7, 0.3);
          break;
        }

        case 'pickup': {
          this.spawnBurst(ev.x, ev.y + 0.3, ev.z, 8, [0xffd13b, 0xffffff], 3.6, 0.34, -5, 0.85, 'spark');
          this.spawnRing(ev.x, ev.y + 0.12, ev.z, 0xffd13b, 0.25, 1.35, 0.25);
          break;
        }

        case 'powerup': {
          // Rising helical spiral aura burst + stacked expanding golden rings
          const spiralColors = [0xffd13b, 0xff5ca8, 0x72efdd, 0xffffff];
          this.spawnSpiralAura(ev.x, ev.y + 0.1, ev.z, 18, spiralColors);
          this.spawnRing(ev.x, ev.y + 0.1, ev.z, 0xffd13b, 0.35, 3.2, 0.46, 0.92, 0, 0, 0, 1.8);
          this.spawnRing(ev.x, ev.y + 0.28, ev.z, 0xff5ca8, 0.3, 2.7, 0.42, 0.85, 0.08, 0, 0, 2.4);
          this.spawnRing(ev.x, ev.y + 0.48, ev.z, 0x72efdd, 0.25, 2.3, 0.38, 0.8, 0.16, 0, 0, 2.8);
          this.spawnStarBurst(ev.x, ev.y + 0.65, ev.z, 8, [0xffd13b, 0xffe66d, 0xff5ca8], 5.8, 0.55, 1.15);
          this.spawnPopup(ev.x, ev.y + 1.35, ev.z, ev.text ?? 'SIÊU LỰC!', '#ffd13b', true);
          break;
        }

        case 'splash': {
          const isLava = activeMap === 'volcano';
          if (isLava) {
            // Molten lava droplet crown cooling orange->crimson + incandescent sparks & dark ash smoke ring
            const lavaCount = isFinisher ? 16 : 12;
            for (let i = 0; i < lavaCount; i++) {
              const a = (i / lavaCount) * Math.PI * 2 + Math.random() * 0.15;
              const spd = (4.6 + Math.random() * 2.2) * (isFinisher ? 1.15 : 1);
              this.spawnSingleParticle({
                x: ev.x + Math.cos(a) * 0.48,
                y: ev.y + 0.16,
                z: ev.z + Math.sin(a) * 0.48,
                vx: Math.cos(a) * spd,
                vy: 5.8 + Math.random() * 2.8,
                vz: Math.sin(a) * spd,
                color: 0xffea00,
                coolColor: 0xd92614,
                maxLife: 0.72,
                delay: 0,
                gravity: -19,
                drag: 0.8,
                startScale: 1.25,
                endScale: 0.3,
                baseOpacity: 0.96,
                shape: 'drop',
                alignToVel: true,
              });
            }
            this.spawnMetallicSparkShower(ev.x, ev.y + 0.25, ev.z, 0, 0, ev.y + 0.05, 14, 0xfff3b0, 0xff3d00, 9.5);
            this.spawnBurst(
              ev.x,
              ev.y + 0.32,
              ev.z,
              8,
              [0x2b1d1d, 0x4a2a24],
              3.6,
              0.86,
              2.6,
              1.5,
              'puff'
            );
            this.spawnRing(ev.x, ev.y + 0.08, ev.z, 0xff6a00, 0.45, isFinisher ? 5.2 : 4.2, 0.54);
            this.spawnRing(ev.x, ev.y + 0.1, ev.z, 0xffea00, 0.32, isFinisher ? 4.0 : 3.1, 0.42, 0.9, 0.05);
            if (isFinisher) {
              this.spawnFinisherStars(ev.x, ev.y + 0.85, ev.z);
            }
            this.spawnKoBeam(ev.x, ev.y, ev.z, 0xff6a00, 1.0, 0.95);
            this.spawnPopup(ev.x, ev.y + 1.25, ev.z, '🔥 LAVA!', '#ff8c00', true);
          } else {
            // Multi-droplet water crown + central geyser + arc foam spray + double ripples
            const crownCount = isFinisher ? 16 : 12;
            const waterCols = [0x38bdf8, 0x7dd3fc, 0xe0f2fe, 0xffffff];
            for (let i = 0; i < crownCount; i++) {
              const a = (i / crownCount) * Math.PI * 2;
              const spd = (4.2 + (i % 3) * 0.95) * (isFinisher ? 1.16 : 1);
              this.spawnSingleParticle({
                x: ev.x + Math.cos(a) * 0.52,
                y: ev.y + 0.14,
                z: ev.z + Math.sin(a) * 0.52,
                vx: Math.cos(a) * spd,
                vy: 5.6 + (i % 2) * 1.4,
                vz: Math.sin(a) * spd,
                color: waterCols[i % waterCols.length],
                maxLife: 0.7,
                delay: 0,
                gravity: -18,
                drag: 0.75,
                startScale: 1.22,
                endScale: 0.25,
                baseOpacity: 0.94,
                shape: 'drop',
                alignToVel: true,
              });
            }
            // Central splash spire droplets
            this.spawnBurst(ev.x, ev.y + 0.25, ev.z, 10, waterCols, 6.2, 0.65, -17, 1.15, 'drop');
            // Arc foam mist around crown ring
            this.spawnBurst(
              ev.x,
              ev.y + 0.3,
              ev.z,
              10,
              [0xffffff, 0xcaf0f8],
              4.6,
              0.56,
              -5,
              1.4,
              'puff'
            );
            this.spawnRing(ev.x, ev.y + 0.08, ev.z, 0xffffff, 0.5, isFinisher ? 5.1 : 4.2, 0.54);
            this.spawnRing(ev.x, ev.y + 0.1, ev.z, 0x48cae4, 0.32, isFinisher ? 3.9 : 3.1, 0.42, 0.88, 0.05);
            if (isFinisher) {
              this.spawnFinisherStars(ev.x, ev.y + 0.85, ev.z);
            }
            this.spawnKoBeam(ev.x, ev.y, ev.z, 0x38bdf8, 1.0, 0.95);
            this.spawnPopup(ev.x, ev.y + 1.2, ev.z, 'SPLASH!', '#4cc9f0', true);
          }
          break;
        }

        case 'fallout': {
          // Tumbling feathers + airy cloud wind puffs + swirl ring
          this.spawnBurst(
            ev.x,
            ev.y + 0.48,
            ev.z,
            isFinisher ? 14 : 10,
            [0xffffff, 0xf8f9fa, 0xffe5ec, 0xe0f7ff],
            5.2 * (isFinisher ? 1.2 : 1),
            0.82,
            -2.4,
            1.15,
            'feather'
          );
          this.spawnBurst(
            ev.x,
            ev.y + 0.45,
            ev.z,
            isFinisher ? 10 : 7,
            [0xffffff, 0xd8f3ff],
            4.5 * (isFinisher ? 1.15 : 1),
            0.55,
            -3.2,
            1.45,
            'puff'
          );
          this.spawnRing(ev.x, ev.y + 0.2, ev.z, 0xe0f7ff, 0.45, isFinisher ? 4.0 : 3.1, 0.44);
          if (isFinisher) {
            this.spawnFinisherStars(ev.x, ev.y + 0.75, ev.z);
          }
          this.spawnKoBeam(ev.x, ev.y, ev.z, 0x9be7ff, 1.0, 0.95);
          this.spawnPopup(ev.x, ev.y + 1.4, ev.z, ev.text ?? 'QUẠC!', '#ffffff', true);
          break;
        }

        case 'explosion': {
          this.triggerExplosion(ev.x, ev.y, ev.z, intensity);
          if (isFinisher) {
            this.spawnFinisherStars(ev.x, ev.y + 0.75, ev.z);
          }
          const boomText = ev.text ?? 'BOOM!';
          const boomColor = boomText === 'PHUN TRÀO!' ? '#ff9f1c' : '#ff595e';
          this.spawnPopup(ev.x, ev.y + 1.5, ev.z, boomText, boomColor, true);
          break;
        }

        case 'throw': {
          this.spawnBurst(ev.x, ev.y + 0.35, ev.z, 8, [0xffffff, 0xffd166], 4.2, 0.34, -7, 0.9, 'puff');
          break;
        }

        case 'emote': {
          if (ev.text) {
            const mapped = EMOTE_TEXT_MAP[ev.text] ?? ev.text;
            this.spawnPopup(ev.x, ev.y + 1.35, ev.z, mapped, '#fff3b0', false);
          }
          break;
        }

        case 'freeze': {
          // Iridescent crystal ice shards + twinkling snowflake halo + dual cryo rings
          const crystalCols = [0x72efdd, 0x90e0ef, 0xe0f2fe, 0xc77dff];
          for (let i = 0; i < 14; i++) {
            const a = (i / 14) * Math.PI * 2 + Math.random() * 0.22;
            const spd = 4.5 + Math.random() * 3.6;
            this.spawnSingleParticle({
              x: ev.x + Math.cos(a) * 0.24,
              y: ev.y + 0.45,
              z: ev.z + Math.sin(a) * 0.24,
              vx: Math.cos(a) * spd,
              vy: 3.4 + Math.random() * 3.2,
              vz: Math.sin(a) * spd,
              color: crystalCols[i % crystalCols.length],
              maxLife: 0.68,
              delay: 0,
              gravity: -13,
              drag: 0.9,
              startScale: 1.15,
              endScale: 0.22,
              baseOpacity: 0.94,
              shape: 'crystal',
              bounceFloorY: Math.max(-0.2, ev.y - 0.1),
              bouncesLeft: 1,
              twinkleSpeed: 18,
            });
          }
          this.spawnBurst(ev.x, ev.y + 0.52, ev.z, 10, [0xffffff, 0xbae6fd, 0x72efdd], 5.4, 0.62, -4, 1.1, 'snowflake');
          this.spawnStarBurst(ev.x, ev.y + 0.55, ev.z, 8, [0x72efdd, 0xffffff, 0x00b4d8], 5.6, 0.48, 1.15);
          this.spawnRing(ev.x, ev.y + 0.14, ev.z, 0x72efdd, 0.35, 3.0, 0.42);
          this.spawnRing(ev.x, ev.y + 0.28, ev.z, 0xffffff, 0.25, 2.2, 0.32, 0.9, 0.05);
          this.spawnPopup(ev.x, ev.y + 1.25, ev.z, ev.text ?? '❄️ ĐÓNG BĂNG!', '#72efdd', true);
          break;
        }

        case 'shock': {
          this.spawnDirectionalSparks(
            ev.x,
            ev.y + 0.45,
            ev.z,
            0,
            0,
            18,
            [0xffe66d, 0x38e8ff, 0xffffff],
            9.2,
            0.36
          );
          this.spawnMetallicSparkShower(
            ev.x,
            ev.y + 0.45,
            ev.z,
            0,
            0,
            Math.max(-0.2, ev.y - 0.12),
            14,
            0xe0fbff,
            0x0ea5e9,
            10.2
          );
          for (let b = 0; b < 3; b++) {
            const ang = (b / 3) * Math.PI * 2 + Math.random() * 0.9;
            this.spawnLightningArc(
              ev.x,
              ev.y + 0.55,
              ev.z,
              ev.x + Math.cos(ang) * (1.8 + Math.random() * 0.9),
              ev.y + 0.25 + Math.random() * 1.4,
              ev.z + Math.sin(ang) * (1.8 + Math.random() * 0.9),
              b % 2 === 0 ? 0x38e8ff : 0xffe66d
            );
          }
          this.spawnRing(ev.x, ev.y + 0.22, ev.z, 0xffe66d, 0.3, 2.9, 0.28);
          this.spawnRing(ev.x, ev.y + 0.38, ev.z, 0x38e8ff, 0.24, 2.2, 0.22, 0.94, 0.04, 0.55, 0.8);
          this.spawnPopup(ev.x, ev.y + 1.25, ev.z, ev.text ?? 'GIẬT ĐIỆN!', '#ffe66d', true);
          break;
        }

        case 'plunger': {
          this.spawnRing(ev.x, ev.y + 0.25, ev.z, 0xff5ca8, 0.32, 2.6, 0.34);
          this.spawnRing(ev.x, ev.y + 0.32, ev.z, 0xffffff, 0.2, 1.9, 0.26, 0.9, 0.05);
          this.spawnBurst(ev.x, ev.y + 0.4, ev.z, 10, [0xff5ca8, 0xffffff, 0xffd13b], 4.8, 0.36, -6, 0.95, 'spark');
          this.spawnPopup(ev.x, ev.y + 1.22, ev.z, ev.text ?? 'KÉO LẠI!', '#ff70a6', true);
          break;
        }

        case 'slip': {
          this.spawnStarBurst(ev.x, ev.y + 0.5, ev.z, 9, [0xffd13b, 0xffe66d, 0xffffff], 5.8, 0.5, 1.2);
          this.spawnBurst(ev.x, ev.y + 0.28, ev.z, 8, [0xffe135, 0xffffff], 4.4, 0.4, -6, 1.1, 'puff');
          this.spawnRing(ev.x, ev.y + 0.12, ev.z, 0xffe135, 0.35, 2.4, 0.34);
          this.spawnPopup(ev.x, ev.y + 1.28, ev.z, ev.text ?? 'TRƯỢT CHUỐI!', '#ffd13b', true);
          break;
        }

        case 'goal': {
          const fireworkColors = [0xffd700, 0xe6294b, 0x22c55e, 0x4cc9f0, 0xffffff];
          this.spawnHolidayFireworks(ev.x, ev.y + 5.8, ev.z, 0xffd700);
          this.spawnStarBurst(ev.x, ev.y + 1.1, ev.z, 18, fireworkColors, 9.6, 0.88, 1.55);
          this.spawnDirectionalSparks(ev.x, ev.y + 0.85, ev.z, 0, 0, 26, fireworkColors, 11.4, 0.72);
          this.spawnBurst(ev.x, ev.y + 1.0, ev.z, 20, fireworkColors, 8.2, 1.12, -4.0, 1.2, 'ribbon');
          this.spawnRing(ev.x, ev.y + 0.2, ev.z, 0xffd700, 0.6, 7.2, 0.62, 0.96);
          this.spawnRing(ev.x, ev.y + 0.32, ev.z, 0xffffff, 0.45, 5.6, 0.48, 0.92, 0.06);
          this.spawnRing(ev.x, ev.y + 0.45, ev.z, 0x22c55e, 0.35, 4.4, 0.4, 0.88, 0.12);
          this.spawnPopup(ev.x, ev.y + 1.75, ev.z, ev.text ?? '⚽ VÀOOO!', '#ffd700', true);
          break;
        }

        case 'roundEnd':
        case 'matchEnd': {
          this.spawnCelebrate(ev.x, ev.y + 0.4, ev.z);
          break;
        }

        case 'ledge': {
          this.spawnBurst(ev.x, ev.y + 0.22, ev.z, 8, [0xffffff, 0xfff3d6], 3.8, 0.38, -3, 1.05, 'puff');
          this.spawnRing(ev.x, ev.y + 0.12, ev.z, 0xfff3d6, 0.3, 1.8, 0.3);
          this.spawnPopup(ev.x, ev.y + 1.15, ev.z, ev.text ?? 'LEO LÊN!', '#fff3b0', false);
          break;
        }

        case 'spectatorThrow': {
          this.spawnBurst(
            ev.x,
            ev.y + 0.35,
            ev.z,
            18,
            [0xef233c, 0xd90429, 0xff758f, 0x70e000],
            6.5,
            0.55,
            -16,
            1.15,
            'drop'
          );
          this.spawnBurst(ev.x, ev.y + 0.32, ev.z, 6, [0xef233c, 0xff8fa3], 3.8, 0.38, -5, 1.1, 'puff');
          this.spawnRing(ev.x, ev.y + 0.16, ev.z, 0xef233c, 0.3, 2.2, 0.32);
          this.spawnPopup(ev.x, ev.y + 1.1, ev.z, ev.text ?? 'SPLAT!', '#ff758f', false);
          break;
        }

        case 'dodge': {
          this.spawnDirectionalSparks(
            ev.x,
            ev.y + 0.35,
            ev.z,
            0,
            0,
            12,
            [0x72efdd, 0x90e0ef, 0xffffff],
            7.6,
            0.3
          );
          this.spawnBurst(ev.x, ev.y + 0.25, ev.z, 5, [0xe0fbfc, 0xffffff], 3.6, 0.3, -2, 0.9, 'puff');
          this.spawnRing(ev.x, ev.y + 0.22, ev.z, 0x72efdd, 0.32, 2.4, 0.28, 0.85, 0, 0.35, 0.4);
          this.spawnPopup(ev.x, ev.y + 1.15, ev.z, ev.text ?? '⚡ NÉ ĐỈNH!', '#72efdd', Boolean(ev.text));
          break;
        }

        case 'parry': {
          const isReflectParry = ev.text === '🛡️ PHẢN ĐẠN!' || ev.text === '🛡️ PHẢN CẦU!';
          const primaryParryHex = isReflectParry ? 0x38e8ff : 0xffd700;
          this.spawnStarBurst(ev.x, ev.y + 0.55, ev.z, 12, [primaryParryHex, 0xffe66d, 0xffffff], 7.4, 0.52, 1.35);
          this.spawnDirectionalSparks(
            ev.x,
            ev.y + 0.45,
            ev.z,
            0,
            0,
            18,
            [primaryParryHex, 0xffffff, 0xffd700],
            9.5,
            0.38
          );
          this.spawnMetallicSparkShower(
            ev.x,
            ev.y + 0.45,
            ev.z,
            0,
            0,
            Math.max(-0.2, ev.y - 0.12),
            18,
            0xfff8d6,
            isReflectParry ? 0x0ea5e9 : 0xff9f1c,
            10.4
          );
          this.spawnRing(ev.x, ev.y + 0.2, ev.z, primaryParryHex, 0.4, 3.6, 0.38, 0.95);
          this.spawnRing(ev.x, ev.y + 0.45, ev.z, 0xffffff, 0.3, 2.8, 0.3, 0.92, 0.03, Math.PI * 0.42, 0.6);
          this.spawnRing(ev.x, ev.y + 0.45, ev.z, 0xffd700, 0.3, 2.8, 0.3, 0.9, 0.03, Math.PI * 0.42, -0.6);
          for (let b = 0; b < 2; b++) {
            const ang = b * Math.PI + (Math.random() - 0.5) * 0.8;
            this.spawnLightningArc(
              ev.x,
              ev.y + 0.5,
              ev.z,
              ev.x + Math.cos(ang) * 1.9,
              ev.y + 0.6 + Math.random() * 0.9,
              ev.z + Math.sin(ang) * 1.9,
              primaryParryHex
            );
          }
          this.spawnPopup(
            ev.x,
            ev.y + 1.32,
            ev.z,
            ev.text ?? (intensity >= 1.15 ? '🛡️ PHẢN ĐÒN!' : '⚡ PARRY!'),
            isReflectParry ? '#38e8ff' : '#ffd700',
            true,
            { dedupeActorId: ev.actorId ?? ev.targetId }
          );
          break;
        }

        case 'clash': {
          this.spawnDirectionalSparks(
            ev.x,
            ev.y + 0.45,
            ev.z,
            0,
            0,
            18,
            [0xffffff, 0xffd13b, 0xff9f1c],
            8.8,
            0.36
          );
          this.spawnMetallicSparkShower(ev.x, ev.y + 0.45, ev.z, 0, 0, Math.max(-0.2, ev.y - 0.12), 18, 0xffffff, 0xff6a00, 10.2);
          this.spawnStarBurst(ev.x, ev.y + 0.5, ev.z, 8, [0xffffff, 0xffd13b], 6.4, 0.4, 1.15);
          this.spawnRing(ev.x, ev.y + 0.42, ev.z, 0xffffff, 0.28, 2.6, 0.28, 0.92, 0, 0.72, 0.65);
          this.spawnRing(ev.x, ev.y + 0.42, ev.z, 0xffd13b, 0.28, 2.6, 0.28, 0.9, 0.02, -0.72, -0.65);
          for (let b = 0; b < 2; b++) {
            const ang = Math.random() * Math.PI * 2;
            this.spawnLightningArc(
              ev.x,
              ev.y + 0.52,
              ev.z,
              ev.x + Math.cos(ang) * 1.7,
              ev.y + 0.45 + Math.random() * 0.85,
              ev.z + Math.sin(ang) * 1.7,
              0xffe066
            );
          }
          this.spawnPopup(ev.x, ev.y + 1.25, ev.z, ev.text ?? '⚔️ VA CHẠM!', '#ffe66d', true);
          break;
        }

        case 'chargeHit': {
          this.spawnFireball(
            ev.x,
            ev.y + 0.4,
            ev.z,
            0xfff9d6,
            0xff9f1c,
            0xff3d00,
            0.32,
            1.65 * intensity,
            0.22,
            0,
            new THREE.Vector3(0, 0.8, 0),
            true,
            0.85
          );
          this.spawnDirectionalSparks(
            ev.x,
            ev.y + 0.42,
            ev.z,
            0,
            0,
            24,
            [0xffffff, 0xffe66d, 0xff7b00, 0xff3d00],
            11.4 * intensity,
            0.46
          );
          this.spawnStarBurst(ev.x, ev.y + 0.52, ev.z, 10, [0xffd13b, 0xff595e, 0xffffff], 7.4, 0.48, 1.35);
          this.spawnRing(ev.x, ev.y + 0.16, ev.z, 0xff7b00, 0.45, 4.2 * intensity, 0.4, 0.94);
          this.spawnRing(ev.x, ev.y + 0.24, ev.z, 0xffe66d, 0.3, 3.2 * intensity, 0.3, 0.9, 0.04);
          const actor = ev.actorId && actorPositions ? actorPositions.get(ev.actorId) : undefined;
          const shockYaw = actor?.facing ?? 0;
          this.spawnSwingArc(ev.x, ev.y + 0.35, ev.z, shockYaw, 0xff9f1c, 'charge');
          this.spawnRing(ev.x + Math.sin(shockYaw) * 0.6, ev.y + 0.52, ev.z + Math.cos(shockYaw) * 0.6, 0xffd13b, 0.35, 3.0 * intensity, 0.28, 0.72, 0, Math.PI / 2, shockYaw);
          this.spawnPopup(ev.x, ev.y + 1.35, ev.z, ev.text ?? '💥 CHÍ MẠNG!', '#ff9f1c', true);
          break;
        }

        case 'crateBreak': {
          // Splintering oak chips + festive crimson/gold/emerald wrapping ribbons + sparkling snowflake burst
          this.spawnBurst(
            ev.x,
            ev.y + 0.38,
            ev.z,
            14,
            [0xc48347, 0x9b5d2b, 0x6b3b18, 0xdeb072],
            7.0,
            0.66,
            -16,
            1.1,
            'chip',
            Math.max(-0.2, ev.y + 0.04)
          );
          this.spawnBurst(
            ev.x,
            ev.y + 0.44,
            ev.z,
            14,
            [0xd91c34, 0xf4c542, 0x1e8f52, 0xffffff],
            6.2,
            0.84,
            -5.2,
            1.15,
            'ribbon'
          );
          this.spawnBurst(
            ev.x,
            ev.y + 0.46,
            ev.z,
            10,
            [0xffffff, 0xbde8ff, 0xffe8a3],
            5.0,
            0.68,
            -3.2,
            1.05,
            'snowflake'
          );
          this.spawnBurst(ev.x, ev.y + 0.32, ev.z, 7, [0xf8f9fa, 0xffe6c2], 3.8, 0.42, -3, 1.15, 'puff');
          this.spawnRing(ev.x, ev.y + 0.1, ev.z, 0xffd23f, 0.35, 2.6, 0.36);
          if (ev.text) {
            this.spawnPopup(ev.x, ev.y + 1.1, ev.z, ev.text, '#ffd23f', false);
          }
          break;
        }

        case 'cannon': {
          this.spawnFireball(
            ev.x,
            ev.y + 0.45,
            ev.z,
            0xfff6c2,
            0xff7b00,
            0x3b2c2c,
            0.35,
            1.45,
            0.24,
            0,
            new THREE.Vector3(0, 1.1, 0),
            true,
            0.88
          );
          this.spawnBurst(
            ev.x,
            ev.y + 0.45,
            ev.z,
            12,
            [0xe2e8f0, 0x64748b, 0x334155],
            5.2,
            0.78,
            1.8,
            1.5,
            'puff'
          );
          this.spawnDirectionalSparks(ev.x, ev.y + 0.45, ev.z, 0, 0, 12, [0xffe66d, 0xff7b00], 9.0, 0.4);
          this.spawnRing(ev.x, ev.y + 0.2, ev.z, 0xff9f1c, 0.4, 3.4, 0.36);
          if (ev.text) {
            this.spawnPopup(ev.x, ev.y + 1.25, ev.z, ev.text, '#ff9f1c', true);
          }
          break;
        }

        case 'jumpPad': {
          this.spawnRing(ev.x, ev.y + 0.08, ev.z, 0x38e8ff, 0.38, 2.6, 0.36, 0.9, 0, 0, 0, 3.4);
          this.spawnRing(ev.x, ev.y + 0.16, ev.z, 0xffd13b, 0.3, 2.2, 0.32, 0.88, 0.05, 0, 0, 4.4);
          this.spawnRing(ev.x, ev.y + 0.24, ev.z, 0xffffff, 0.24, 1.8, 0.28, 0.85, 0.1, 0, 0, 5.2);
          this.spawnBurst(ev.x, ev.y + 0.2, ev.z, 8, [0x72efdd, 0xffd13b, 0xffffff], 5.6, 0.4, -2, 0.9, 'spark');
          if (ev.text) {
            this.spawnPopup(ev.x, ev.y + 1.1, ev.z, ev.text, '#72efdd', false);
          }
          break;
        }

        case 'chaosEvent': {
          this.spawnRing(ev.x, ev.y + 0.2, ev.z, 0xff5ca8, 0.8, 14.0, 0.72, 0.86);
          this.spawnRing(ev.x, ev.y + 0.26, ev.z, 0x72efdd, 0.6, 12.0, 0.62, 0.84, 0.08);
          this.spawnRing(ev.x, ev.y + 0.32, ev.z, 0xffd13b, 0.4, 9.5, 0.52, 0.82, 0.16);
          this.spawnStarBurst(ev.x, ev.y + 1.2, ev.z, 14, [0xff5ca8, 0x72efdd, 0xffd13b, 0xffffff], 8.5, 0.7, 1.4);
          this.spawnPopup(ev.x, ev.y + 2.0, ev.z, ev.text ?? '⚡ HỖN LOẠN!', '#ff5ca8', true);
          break;
        }

        case 'photoSnap': {
          this.spawnStarBurst(ev.x, ev.y + 1.0, ev.z, 12, [0xffffff, 0xffd700], 7.0, 0.55, 1.3);
          this.spawnRing(ev.x, ev.y + 0.6, ev.z, 0xffffff, 0.5, 5.2, 0.32, 0.92);
          this.spawnPopup(ev.x, ev.y + 1.8, ev.z, ev.text ?? '📸 TÁCH!', '#ffffff', true);
          break;
        }

        case 'selfBonk': {
          this.spawnStarBurst(ev.x, ev.y + 0.95, ev.z, 8, [0xffd13b, 0xff9f1c, 0xffffff], 5.4, 0.62, 1.2);
          this.spawnBurst(ev.x, ev.y + 0.72, ev.z, 7, [0xffffff, 0xffe66d], 4.0, 0.42, -5, 1.05, 'puff');
          this.spawnRing(ev.x, ev.y + 0.65, ev.z, 0xff9f1c, 0.25, 2.2, 0.34, 0.78);
          this.spawnPopup(ev.x, ev.y + 1.55, ev.z, ev.text ?? '🤪 TỰ ĐÁNH MÌNH!', '#ff9f1c', true);
          break;
        }

        case 'disarm': {
          this.spawnDirectionalSparks(
            ev.x,
            ev.y + 0.55,
            ev.z,
            0,
            0,
            16,
            [0xffffff, 0xffd13b, 0xe2e8f0],
            8.8,
            0.38
          );
          this.spawnBurst(ev.x, ev.y + 0.52, ev.z, 8, [0xffffff, 0xfef08a], 4.8, 0.36, -6, 1.0, 'puff');
          this.spawnRing(ev.x, ev.y + 0.4, ev.z, 0xffd13b, 0.3, 2.8, 0.32, 0.85);
          this.spawnRing(ev.x, ev.y + 0.45, ev.z, 0xffffff, 0.22, 2.1, 0.26, 0.8, 0.04);
          this.spawnPopup(ev.x, ev.y + 1.45, ev.z, ev.text ?? '💥 RỚT VŨ KHÍ!', '#ffd13b', true);
          break;
        }

        case 'gust': {
          let dirX = 0;
          let dirZ = 1;
          const actor = ev.actorId && actorPositions ? actorPositions.get(ev.actorId) : undefined;
          if (actor) {
            if (actor.facing !== undefined) {
              dirX = Math.sin(actor.facing);
              dirZ = Math.cos(actor.facing);
            } else {
              const dx = ev.x - actor.x;
              const dz = ev.z - actor.z;
              const len = Math.hypot(dx, dz);
              if (len > 0.08) {
                dirX = dx / len;
                dirZ = dz / len;
              }
            }
          }
          this.spawnDirectionalSparks(
            ev.x,
            ev.y + 0.5,
            ev.z,
            dirX,
            dirZ,
            18,
            [0xffffff, 0xe0f2fe, 0xbae6fd],
            9.5 * intensity,
            0.42
          );
          this.spawnBurst(
            ev.x + dirX * 0.8,
            ev.y + 0.45,
            ev.z + dirZ * 0.8,
            10,
            [0xffffff, 0xe0f2fe],
            5.0,
            0.44,
            0.8,
            1.2,
            'puff'
          );
          const windYaw = Math.atan2(dirX, dirZ);
          this.spawnRing(ev.x + dirX * 0.6, ev.y + 0.48, ev.z + dirZ * 0.6, 0xe0f2fe, 0.32, 2.5, 0.3, 0.52, 0, Math.PI / 2, windYaw);
          this.spawnRing(ev.x + dirX * 1.4, ev.y + 0.48, ev.z + dirZ * 1.4, 0xffffff, 0.42, 3.2, 0.34, 0.44, 0.05, Math.PI / 2, windYaw);
          if (ev.text) {
            this.spawnPopup(ev.x, ev.y + 1.35, ev.z, ev.text, '#bae6fd', false);
          }
          break;
        }

        case 'fogCough': {
          this.spawnBurst(
            ev.x,
            ev.y + 0.72,
            ev.z,
            12,
            [0x84cc16, 0x65a30d, 0xa3e635],
            3.6,
            0.72,
            1.2,
            1.28,
            'puff'
          );
          this.spawnRing(ev.x, ev.y + 0.42, ev.z, 0x84cc16, 0.3, 2.3, 0.44, 0.65);
          this.spawnPopup(ev.x, ev.y + 1.45, ev.z, ev.text ?? '☠️ KHÍ ĐỘC!', '#a3e635', true);
          break;
        }

        case 'candyScore': {
          const candyColors = [0xff5ca8, 0xffd13b, 0x22c55e, 0xe6294b, 0xffffff];
          this.spawnHolidayFireworks(ev.x, ev.y + 5.2, ev.z, 0xff5ca8);
          this.spawnStarBurst(ev.x, ev.y + 1.0, ev.z, 16, candyColors, 8.8, 0.82, 1.45);
          this.spawnBurst(ev.x, ev.y + 0.9, ev.z, 22, candyColors, 8.0, 1.05, -4.5, 1.2, 'ribbon');
          this.spawnDirectionalSparks(ev.x, ev.y + 0.8, ev.z, 0, 0, 20, candyColors, 10.0, 0.62);
          this.spawnRing(ev.x, ev.y + 0.2, ev.z, 0xffd700, 0.55, 6.2, 0.56, 0.88);
          this.spawnRing(ev.x, ev.y + 0.32, ev.z, 0xff5ca8, 0.42, 4.8, 0.44, 0.82, 0.06);
          this.spawnPopup(ev.x, ev.y + 1.7, ev.z, ev.text ?? '🍬 GHI ĐIỂM!', '#ffd700', true);
          break;
        }

        case 'blackholePull': {
          this.spawnSpiralAura(ev.x, ev.y + 0.48, ev.z, 12, [0xa855f7, 0x6366f1, 0xc084fc, 0x38bdf8]);
          this.spawnBurst(ev.x, ev.y + 0.45, ev.z, 8, [0x7c3aed, 0xc084fc, 0xe0e7ff], 4.2, 0.45, 0.4, 0.9, 'streak');
          this.spawnRing(ev.x, ev.y + 0.25, ev.z, 0x8b5cf6, 1.8, 0.35, 0.42, 0.62);
          this.spawnRing(ev.x, ev.y + 0.4, ev.z, 0xc084fc, 1.3, 0.28, 0.35, 0.54, 0.06);
          if (ev.text) {
            this.spawnPopup(ev.x, ev.y + 1.35, ev.z, ev.text, '#c084fc', false);
          }
          break;
        }

        case 'exhausted': {
          this.spawnBurst(ev.x, ev.y + 0.9, ev.z, 7, [0x93c5fd, 0xe0f2fe, 0xffffff], 3.4, 0.46, -14, 0.82, 'drop');
          this.spawnBurst(ev.x, ev.y + 0.85, ev.z, 5, [0xf1f5f9, 0xe2e8f0], 2.4, 0.44, 1.4, 0.85, 'puff');
          this.spawnPopup(ev.x, ev.y + 1.45, ev.z, ev.text ?? '🥵 HỤT HƠI!', '#fbbf24', false);
          break;
        }

        case 'swimSplash': {
          this.spawnBurst(
            ev.x,
            ev.y + 0.16,
            ev.z,
            10,
            [0x38bdf8, 0x7dd3fc, 0xe0f2fe, 0xffffff],
            4.4,
            0.44,
            -14,
            0.95,
            'drop'
          );
          this.spawnRing(ev.x, ev.y + 0.06, ev.z, 0xbae6fd, 0.28, 2.1, 0.38, 0.56);
          if (ev.text) {
            this.spawnPopup(ev.x, ev.y + 1.15, ev.z, ev.text, '#7dd3fc', false);
          }
          break;
        }

        case 'mapVoteWin': {
          const voteColors = [0xffd700, 0x38bdf8, 0xff5ca8, 0xa3e635, 0xffffff];
          this.spawnStarBurst(ev.x, ev.y + 1.1, ev.z, 14, voteColors, 8.2, 0.78, 1.4);
          this.spawnBurst(ev.x, ev.y + 1.0, ev.z, 20, voteColors, 7.2, 0.96, -4.0, 1.15, 'feather');
          this.spawnRing(ev.x, ev.y + 0.25, ev.z, 0xffd700, 0.5, 5.5, 0.52, 0.84);
          this.spawnRing(ev.x, ev.y + 0.38, ev.z, 0x38bdf8, 0.38, 4.2, 0.44, 0.78, 0.06);
          this.spawnPopup(ev.x, ev.y + 1.7, ev.z, ev.text ?? '🗺️ CHỐT BẢN ĐỒ!', '#ffd700', true);
          break;
        }

        case 'scream': {
          this.spawnRing(ev.x, ev.y + 0.5, ev.z, 0xffe66d, 0.26, 2.0, 0.28, 0.54);
          this.spawnBurst(ev.x, ev.y + 0.65, ev.z, 8, [0xffffff, 0xe0f2fe], 5.6, 0.34, 4.0, 0.85, 'streak');
          this.spawnPopup(ev.x, ev.y + 1.4, ev.z, ev.text ?? '😱 ÁÁÁ!', '#fef08a', false);
          break;
        }

        case 'ultimate': {
          const ultColorStr = ev.animal ? ULTIMATES[normalizeAnimalId(ev.animal)]?.color : undefined;
          const ultHex = ultColorStr ? parseInt(ultColorStr.replace('#', ''), 16) : 0xffd700;
          const ultActor = ev.actorId && actorPositions ? actorPositions.get(ev.actorId) : undefined;
          const ultYaw = ultActor?.facing ?? 0;
          const cols = [ultHex, 0xffffff, 0xffd700];
          this.spawnSwingArc(ev.x, ev.y + 0.42, ev.z, ultYaw, ultHex, 'ultimate');
          this.spawnSwingArc(ev.x, ev.y + 0.56, ev.z, ultYaw + Math.PI * 0.65, 0xffd700, 'ultimate');
          this.spawnSpiralAura(ev.x, ev.y + 0.2, ev.z, 22, cols);
          this.spawnStarBurst(ev.x, ev.y + 0.85, ev.z, 14, cols, 8.6, 0.72, 1.45);
          this.spawnDirectionalSparks(ev.x, ev.y + 0.55, ev.z, 0, 0, 24, cols, 10.6, 0.56);
          this.spawnRing(ev.x, ev.y + 0.14, ev.z, ultHex, 0.55, 6.4, 0.54, 0.92);
          this.spawnRing(ev.x, ev.y + 0.24, ev.z, 0xffffff, 0.38, 4.8, 0.42, 0.88, 0.05);
          this.spawnPopup(ev.x, ev.y + 1.65, ev.z, ev.text ?? '⚡ TUYỆT CHIÊU!', ultColorStr ?? '#ffd700', true);
          break;
        }

        case 'bossHit': {
          this.spawnDirectionalSparks(
            ev.x,
            ev.y + 0.9,
            ev.z,
            0,
            0,
            14,
            [0xfff2a6, 0xff6a00, 0xffd700, 0xffffff],
            9.5 * intensity,
            0.38
          );
          this.spawnBurst(ev.x, ev.y + 0.85, ev.z, 6, [0xffd13b, 0xff595e], 4.6, 0.34, -4, 1.0, 'puff');
          this.spawnRing(ev.x, ev.y + 0.75, ev.z, 0xff9f1c, 0.35, 2.8 * intensity, 0.3, 0.75);
          if (ev.text) {
            this.spawnPopup(ev.x, ev.y + 1.75, ev.z, ev.text, '#ffb703', false);
          }
          break;
        }

        case 'bossPhase': {
          this.spawnRing(ev.x, ev.y + 0.25, ev.z, 0xff1e42, 0.7, 11.5, 0.68, 0.88);
          this.spawnRing(ev.x, ev.y + 0.45, ev.z, 0xff9f1c, 0.5, 8.8, 0.56, 0.84, 0.06);
          this.spawnRing(ev.x, ev.y + 0.7, ev.z, 0xffffff, 0.35, 6.2, 0.46, 0.8, 0.12);
          this.spawnDirectionalSparks(ev.x, ev.y + 1.1, ev.z, 0, 0, 26, [0xff1e42, 0xff9f1c, 0xffea00], 11.2, 0.65);
          this.spawnPopup(ev.x, ev.y + 2.4, ev.z, ev.text ?? '🔥 BOSS NỔI ĐIÊN!', '#ff4d6d', true);
          break;
        }

        case 'bossDefeat': {
          this.triggerExplosion(ev.x, ev.y + 0.8, ev.z, 1.6);
          this.spawnKoBeam(ev.x, ev.y, ev.z, 0xffd700, 1.28, 1.35);
          this.spawnFireworkBurst(ev.x - 3.5, ev.y + 5.8, ev.z, 0xffd700);
          this.spawnFireworkBurst(ev.x + 3.5, ev.y + 6.4, ev.z - 2, 0xff5ca8);
          this.spawnFireworkBurst(ev.x, ev.y + 7.2, ev.z + 2, 0x38bdf8);
          this.spawnPopup(ev.x, ev.y + 2.6, ev.z, ev.text ?? '🏆 HẠ GỤC TRÙM!', '#ffd700', true);
          break;
        }

        case 'revive': {
          this.spawnSpiralAura(ev.x, ev.y + 0.1, ev.z, 18, [0x10b981, 0x34d399, 0xa7f3d0, 0xffffff]);
          this.spawnRing(ev.x, ev.y + 0.12, ev.z, 0x34d399, 0.35, 3.0, 0.45, 0.88, 0, 0, 0, 1.6);
          this.spawnRing(ev.x, ev.y + 0.28, ev.z, 0xffffff, 0.25, 2.2, 0.36, 0.82, 0.08, 0, 0, 2.2);
          this.spawnStarBurst(ev.x, ev.y + 0.75, ev.z, 8, [0x34d399, 0xffffff, 0xfef08a], 5.2, 0.55, 1.15);
          this.spawnPopup(ev.x, ev.y + 1.45, ev.z, ev.text ?? '💚 CỨU ĐỒNG ĐỘI!', '#34d399', true);
          break;
        }

        case 'tileBreak': {
          this.spawnBurst(
            ev.x,
            ev.y + 0.15,
            ev.z,
            16,
            [0x94a3b8, 0x64748b, 0x475569, 0xfef08a],
            6.5,
            0.72,
            -16,
            1.35,
            'feather'
          );
          this.spawnBurst(ev.x, ev.y + 0.18, ev.z, 8, [0xe2e8f0, 0x94a3b8], 4.0, 0.48, -4, 1.25, 'puff');
          this.spawnRing(ev.x, ev.y + 0.08, ev.z, 0xfef08a, 0.35, 2.8, 0.32, 0.75);
          break;
        }

        case 'glassBreak': {
          this.spawnBurst(
            ev.x,
            ev.y + 0.15,
            ev.z,
            18,
            [0xe0f2fe, 0x7dd3fc, 0x38bdf8, 0xffffff],
            8.2,
            0.65,
            -15,
            1.15,
            'spark'
          );
          this.spawnRing(ev.x, ev.y + 0.08, ev.z, 0x7dd3fc, 0.35, 2.6, 0.28, 0.85);
          this.spawnPopup(ev.x, ev.y + 1.2, ev.z, ev.text ?? '💎 VỠ KÍNH!', '#7dd3fc', false);
          break;
        }

        case 'raceCheckpoint': {
          const cpCols = [0x38bdf8, 0xffd700, 0x22c55e, 0xffffff];
          this.spawnStarBurst(ev.x, ev.y + 0.8, ev.z, 10, cpCols, 6.4, 0.56, 1.2);
          this.spawnRing(ev.x, ev.y + 0.12, ev.z, 0x38bdf8, 0.4, 3.6, 0.42, 0.86, 0, 0, 0, 2.2);
          this.spawnPopup(ev.x, ev.y + 1.45, ev.z, ev.text ?? '🚩 CHECKPOINT!', '#38bdf8', true);
          break;
        }

        case 'raceFinish': {
          const winCols = [0xffd700, 0xe6294b, 0x22c55e, 0x38bdf8, 0xffffff];
          this.spawnHolidayFireworks(ev.x, ev.y + 5.2, ev.z, 0xffd700);
          this.spawnStarBurst(ev.x, ev.y + 1.1, ev.z, 16, winCols, 9.0, 0.82, 1.45);
          this.spawnBurst(ev.x, ev.y + 1.0, ev.z, 22, winCols, 8.0, 1.05, -4, 1.2, 'ribbon');
          this.spawnRing(ev.x, ev.y + 0.15, ev.z, 0xffd700, 0.5, 5.8, 0.54, 0.92);
          this.spawnPopup(ev.x, ev.y + 1.8, ev.z, ev.text ?? '🏁 VỀ ĐÍCH!', '#ffd700', true);
          break;
        }

        case 'plazaGacha': {
          const gachaCols = [0xffd700, 0xe6294b, 0x22c55e, 0xa855f7, 0xffffff];
          this.spawnSpiralAura(ev.x, ev.y + 0.2, ev.z, 18, gachaCols);
          this.spawnStarBurst(ev.x, ev.y + 1.2, ev.z, 14, gachaCols, 7.2, 0.68, 1.3);
          this.spawnHolidayFireworks(ev.x, ev.y + 4.4, ev.z, 0xffd700);
          this.spawnPopup(ev.x, ev.y + 1.8, ev.z, ev.text ?? '🎰 QUAY THƯỞNG!', '#ffd700', true);
          break;
        }

        case 'sleighDrop': {
          const dropCols = [0xffd700, 0xfff3b0, 0xe6294b, 0x22c55e];
          this.spawnStarBurst(ev.x, ev.y + 1.2, ev.z, 14, dropCols, 7.6, 0.78, 1.35);
          for (let i = 0; i < 18; i++) {
            const a = (i / 18) * Math.PI * 2 + Math.random() * 0.3;
            const rSpd = 2.4 + Math.random() * 4.4;
            this.spawnSingleParticle({
              x: ev.x + Math.cos(a) * 0.5,
              y: ev.y + 1.35 + Math.random() * 0.8,
              z: ev.z + Math.sin(a) * 0.5,
              vx: Math.cos(a) * rSpd,
              vy: 2.2 + Math.random() * 3.4,
              vz: Math.sin(a) * rSpd,
              color: dropCols[i % dropCols.length],
              maxLife: 0.92,
              delay: (i % 4) * 0.03,
              gravity: -5.2,
              drag: 1.4,
              startScale: 1.15,
              endScale: 0.2,
              baseOpacity: 0.95,
              shape: i % 3 === 0 ? 'ribbon' : i % 2 === 0 ? 'snowflake' : 'spark',
              twinkleSpeed: 16,
            });
          }
          this.spawnRing(ev.x, Math.max(0.08, ev.y + 0.08), ev.z, 0xffd700, 0.45, 4.6, 0.48, 0.9);
          this.spawnRing(ev.x, Math.max(0.14, ev.y + 0.14), ev.z, 0xe6294b, 0.32, 3.4, 0.38, 0.82, 0.04);
          this.spawnPopup(ev.x, ev.y + 1.65, ev.z, ev.text ?? '🎁 QUÀ RƠI!', '#ffd700', true);
          break;
        }

        case 'hearthWarm': {
          const emberCols = [0xff9f1c, 0xffd13b, 0xff5400, 0xfff3b0];
          for (let i = 0; i < 12; i++) {
            const a = Math.random() * Math.PI * 2;
            const rad = 0.2 + Math.random() * 0.85;
            this.spawnSingleParticle({
              x: ev.x + Math.cos(a) * rad,
              y: ev.y + 0.2 + Math.random() * 0.45,
              z: ev.z + Math.sin(a) * rad,
              vx: Math.cos(a) * 0.75,
              vy: 1.5 + Math.random() * 1.9,
              vz: Math.sin(a) * 0.75,
              color: emberCols[i % emberCols.length],
              maxLife: 0.76,
              delay: (i % 3) * 0.04,
              gravity: 3.4,
              drag: 0.9,
              startScale: 0.95,
              endScale: 0.18,
              baseOpacity: 0.9,
              shape: i % 4 === 0 ? 'puff' : 'spark',
              twinkleSpeed: 14,
            });
          }
          this.spawnRing(ev.x, ev.y + 0.12, ev.z, 0xff9f1c, 0.32, 2.1, 0.36, 0.76);
          if (ev.text) {
            this.spawnPopup(ev.x, ev.y + 1.25, ev.z, ev.text, '#ffb703', false);
          }
          break;
        }
      }
    }
  }

  public spawnSwingArc(
    x: number,
    y: number,
    z: number,
    facing: number,
    colorHex: number,
    style: SwingArcStyle = 'bat',
    options?: { scaleMul?: number; opacityMul?: number; streakMul?: number }
  ): void {
    const scaleMul = options?.scaleMul ?? 1;
    const opacityMul = options?.opacityMul ?? 1;
    const streakMul = options?.streakMul ?? 1;

    for (const arc of this.swingArcs) {
      if (arc.active) continue;
      arc.active = true;
      arc.life = 0;
      arc.style = style;
      arc.baseYaw = facing;
      arc.scaleMul = scaleMul;
      arc.opacityMul = opacityMul;

      arc.outerMat.color.setHex(colorHex);
      arc.outerMat.opacity = 0.95 * opacityMul;
      arc.coreMat.color
        .setHex(opacityMul < 0.85 ? colorHex : 0xffffff)
        .lerp(arc.outerMat.color, opacityMul < 0.85 ? 0.65 : 0.22);
      arc.coreMat.opacity = (opacityMul < 0.85 ? 0.68 : 0.96) * opacityMul;
      arc.edgeGlowMat.color.setHex(colorHex).lerp(SWING_EDGE_WARM_TINT, opacityMul < 0.85 ? 0.15 : 0.35);
      arc.edgeGlowMat.opacity = 0.7 * opacityMul;
      arc.edgeGlowMesh.rotation.set(0, -0.18, 0);

      if (style === 'bat') {
        arc.outerMesh.geometry = this.batArcGeo;
        arc.coreMesh.geometry = this.batCoreGeo;
        arc.edgeGlowMesh.geometry = this.trailRibGeo;
        arc.maxLife = 0.25;
        arc.group.position.set(x, y + 0.08, z);
        arc.group.rotation.set(0.06, facing - 1.15, 0);
        arc.group.scale.setScalar(0.96 * scaleMul);
      } else if (style === 'pan') {
        arc.outerMesh.geometry = this.swingArcGeo;
        arc.coreMesh.geometry = this.swingCoreGeo;
        arc.edgeGlowMesh.geometry = this.trailRibGeo;
        arc.maxLife = 0.22;
        arc.group.position.set(x + Math.sin(facing) * 0.18, y + 0.24, z + Math.cos(facing) * 0.18);
        arc.group.rotation.set(-0.95, facing, Math.PI / 2);
        arc.group.scale.setScalar(0.92 * scaleMul);
      } else if (style === 'mallet') {
        arc.outerMesh.geometry = this.batArcGeo;
        arc.coreMesh.geometry = this.batCoreGeo;
        arc.edgeGlowMesh.geometry = this.trailRibGeo;
        arc.maxLife = 0.26;
        arc.group.position.set(x + Math.sin(facing) * 0.24, y + 0.26, z + Math.cos(facing) * 0.24);
        arc.group.rotation.set(-1.05, facing, Math.PI / 2);
        arc.group.scale.setScalar(1.06 * scaleMul);
      } else if (style === 'punch') {
        arc.outerMesh.geometry = this.swingArcGeo;
        arc.coreMesh.geometry = this.swingCoreGeo;
        arc.edgeGlowMesh.geometry = this.trailRibGeo;
        arc.maxLife = 0.18;
        arc.group.position.set(x + Math.sin(facing) * 0.14, y + 0.06, z + Math.cos(facing) * 0.14);
        arc.group.rotation.set(0.24, facing - 0.65, 0.22);
        arc.group.scale.setScalar(0.76 * scaleMul);
      } else if (style === 'uppercut') {
        arc.outerMesh.geometry = this.batArcGeo;
        arc.coreMesh.geometry = this.batCoreGeo;
        arc.edgeGlowMesh.geometry = this.trailRibGeo;
        arc.maxLife = 0.24;
        arc.group.position.set(x + Math.sin(facing) * 0.2, y + 0.14, z + Math.cos(facing) * 0.2);
        arc.group.rotation.set(0.85, facing, Math.PI * 0.44);
        arc.group.scale.setScalar(0.94 * scaleMul);
      } else if (style === 'kick') {
        arc.outerMesh.geometry = this.swingArcGeo;
        arc.coreMesh.geometry = this.swingCoreGeo;
        arc.edgeGlowMesh.geometry = this.trailRibGeo;
        arc.maxLife = 0.2;
        arc.group.position.set(x + Math.sin(facing) * 0.2, y + 0.08, z + Math.cos(facing) * 0.2);
        arc.group.rotation.set(-0.28, facing - 0.35, 0.52);
        arc.group.scale.setScalar(0.88 * scaleMul);
      } else if (style === 'roundhouse') {
        arc.outerMesh.geometry = this.batArcGeo;
        arc.coreMesh.geometry = this.batCoreGeo;
        arc.edgeGlowMesh.geometry = this.trailRibGeo;
        arc.maxLife = 0.28;
        arc.group.position.set(x, y + 0.12, z);
        arc.group.rotation.set(0.08, facing - 1.55, 0.06);
        arc.group.scale.setScalar(1.14 * scaleMul);
      } else if (style === 'dropkick') {
        arc.outerMesh.geometry = this.batArcGeo;
        arc.coreMesh.geometry = this.batCoreGeo;
        arc.edgeGlowMesh.geometry = this.trailRibGeo;
        arc.maxLife = 0.28;
        arc.group.position.set(x + Math.sin(facing) * 0.22, y + 0.14, z + Math.cos(facing) * 0.22);
        arc.group.rotation.set(-0.56, facing - 0.35, 0.24);
        arc.group.scale.setScalar(1.12 * scaleMul);
      } else if (style === 'charge' || style === 'ultimate') {
        arc.outerMesh.geometry = this.batArcGeo;
        arc.coreMesh.geometry = this.batCoreGeo;
        arc.edgeGlowMesh.geometry = this.trailRibGeo;
        arc.maxLife = style === 'ultimate' ? 0.32 : 0.28;
        arc.group.position.set(x + Math.sin(facing) * 0.2, y + 0.12, z + Math.cos(facing) * 0.2);
        arc.group.rotation.set(style === 'ultimate' ? 0.38 : 0.18, facing - 1.25, style === 'ultimate' ? 0.42 : 0.12);
        arc.group.scale.setScalar((style === 'ultimate' ? 1.25 : 1.12) * scaleMul);
      } else {
        arc.outerMesh.geometry = this.batArcGeo;
        arc.coreMesh.geometry = this.batCoreGeo;
        arc.edgeGlowMesh.geometry = this.trailRibGeo;
        arc.maxLife = 0.24;
        arc.group.position.set(x + Math.sin(facing) * 0.15, y + 0.06, z + Math.cos(facing) * 0.15);
        arc.group.rotation.set(0.55, facing - 0.75, 0.58);
        arc.group.scale.setScalar(0.94 * scaleMul);
      }

      // Swept anime motion-trail speed streaks along the arc fan
      const rawStreakCount =
        style === 'punch' || style === 'kick'
          ? 4
          : style === 'ultimate' || style === 'charge' || style === 'dropkick' || style === 'roundhouse'
          ? 8
          : 6;
      const streakCount = Math.max(2, Math.round(rawStreakCount * streakMul));
      const fanSpread = style === 'roundhouse' ? 2.45 : style === 'dropkick' ? 1.15 : 1.4;
      for (let s = 0; s < streakCount; s++) {
        const fan = facing + ((s / Math.max(1, streakCount - 1)) - 0.5) * fanSpread;
        const baseSpd =
          style === 'punch'
            ? 5.2
            : style === 'dropkick'
            ? 9.2
            : style === 'roundhouse'
            ? 8.4
            : 7.8;
        const spd = (baseSpd + Math.random() * 2.8) * (opacityMul < 0.85 ? 0.62 : 1);
        const streakVy =
          style === 'uppercut'
            ? (3.4 + Math.random() * 2.6) * (opacityMul < 0.85 ? 0.68 : 1)
            : style === 'kick'
            ? 1.4 + Math.random() * 1.4
            : 0.45 + Math.random() * 1.1;
        this.spawnSingleParticle({
          x: x + Math.sin(fan) * 0.65 * scaleMul,
          y: y + 0.16 + Math.random() * 0.22,
          z: z + Math.cos(fan) * 0.65 * scaleMul,
          vx: Math.sin(fan) * spd,
          vy: streakVy,
          vz: Math.cos(fan) * spd,
          color: opacityMul < 0.85 ? colorHex : s % 2 === 0 ? 0xffffff : colorHex,
          maxLife: 0.22,
          delay: 0,
          gravity: style === 'uppercut' ? -3.5 : -2.0,
          drag: 3.5,
          startScale: (style === 'dropkick' || style === 'roundhouse' ? 0.95 : 0.85) * scaleMul,
          endScale: 0.12 * scaleMul,
          baseOpacity: 0.88 * opacityMul,
          shape: 'streak',
          alignToVel: true,
        });
      }

      arc.group.visible = true;
      this.attachNode(arc.group);
      break;
    }
  }

  private spawnMenuShowcaseSparks(
    x: number,
    y: number,
    z: number,
    dirX: number,
    dirZ: number,
    count: number,
    colors: number[],
    speed: number,
    maxLife: number,
    upBias = 0.9
  ): void {
    const hasDir = dirX !== 0 || dirZ !== 0;
    const baseYaw = hasDir ? Math.atan2(dirZ, dirX) : 0;
    for (let i = 0; i < count; i++) {
      const spread =
        hasDir && i < Math.ceil(count * 0.72)
          ? (Math.random() - 0.5) * 1.25
          : (Math.random() - 0.5) * Math.PI * 2;
      const theta = baseYaw + spread;
      const elev = (Math.random() * 0.65 + 0.08) * Math.PI * 0.42;
      const spd = speed * (0.58 + Math.random() * 0.5);
      this.spawnSingleParticle({
        x: x + Math.cos(theta) * 0.14,
        y,
        z: z + Math.sin(theta) * 0.14,
        vx: Math.cos(theta) * Math.cos(elev) * spd,
        vy: Math.sin(elev) * spd + upBias,
        vz: Math.sin(theta) * Math.cos(elev) * spd,
        color: colors[i % colors.length],
        maxLife: maxLife * (0.78 + Math.random() * 0.35),
        delay: 0,
        gravity: -11.5,
        drag: 2.2,
        startScale: 0.42 + Math.random() * 0.16,
        endScale: 0.08,
        baseOpacity: 0.58,
        shape: i % 2 === 0 ? 'streak' : 'spark',
        alignToVel: i % 2 === 0,
      });
    }
  }

  private spawnMenuShowcasePopup(
    x: number,
    y: number,
    z: number,
    text: string,
    color: string,
    priority: boolean
  ): void {
    this.spawnPopup(x, y, z, text, color, priority, {
      baseScale: text.length > 7 ? 1.22 : 1.0,
      velY: 0.25,
      maxLife: priority ? 0.86 : 0.72,
      jitter: 0.04,
      yOffset: 0,
      skipDedupe: true,
    });
  }

  public spawnCombatMoveShowcase(
    x: number,
    y: number,
    z: number,
    facing: number,
    cue: MenuMoveVfxCue
  ): void {
    const fwdX = Math.sin(facing);
    const fwdZ = Math.cos(facing);

    switch (cue) {
      case 'celebrate': {
        this.spawnMenuShowcaseSparks(
          x,
          y + 0.42,
          z,
          0,
          0,
          10,
          [0xffd13b, 0xff9f1c, 0x38bdf8, 0xff5ca8],
          3.4,
          0.55,
          1.4
        );
        this.spawnRing(x, y + 0.08, z, 0xffd13b, 0.32, 1.55, 0.36, 0.46);
        break;
      }
      case 'punch_jab': {
        this.spawnSwingArc(x + fwdX * 0.24, y + 0.34, z + fwdZ * 0.24, facing, 0xffe066, 'punch', {
          scaleMul: 0.64,
          opacityMul: 0.5,
          streakMul: 0.5,
        });
        this.spawnMenuShowcaseSparks(
          x + fwdX * 0.4,
          y + 0.38,
          z + fwdZ * 0.4,
          fwdX,
          fwdZ,
          5,
          [0xffe066, 0xffb703],
          3.4,
          0.26
        );
        this.spawnMenuShowcasePopup(x - 0.14, y + 0.78, z, 'BỐP!', '#ffffff', false);
        break;
      }
      case 'punch_cross': {
        this.spawnSwingArc(x + fwdX * 0.26, y + 0.36, z + fwdZ * 0.26, facing, 0xffc300, 'punch', {
          scaleMul: 0.68,
          opacityMul: 0.52,
          streakMul: 0.5,
        });
        this.spawnMenuShowcaseSparks(
          x + fwdX * 0.44,
          y + 0.4,
          z + fwdZ * 0.44,
          fwdX,
          fwdZ,
          6,
          [0xffd13b, 0xff9f1c],
          4.0,
          0.28
        );
        this.spawnRing(
          x + fwdX * 0.42,
          y + 0.38,
          z + fwdZ * 0.42,
          0xffd13b,
          0.22,
          1.22,
          0.22,
          0.44,
          0,
          Math.PI * 0.44,
          facing
        );
        this.spawnMenuShowcasePopup(x + 0.14, y + 0.8, z, 'CHÁT!', '#ffe066', false);
        break;
      }
      case 'punch_uppercut': {
        this.spawnSwingArc(x + fwdX * 0.26, y + 0.26, z + fwdZ * 0.26, facing, 0xe88a18, 'uppercut', {
          scaleMul: 0.62,
          opacityMul: 0.5,
          streakMul: 0.5,
        });
        this.spawnMenuShowcaseSparks(
          x + fwdX * 0.38,
          y + 0.48,
          z + fwdZ * 0.38,
          fwdX,
          fwdZ,
          7,
          [0xffb703, 0xff7b00, 0xff595e],
          4.2,
          0.34,
          2.1
        );
        this.spawnRing(x, y + 0.3, z, 0xff9f1c, 0.28, 1.45, 0.28, 0.44, 0, Math.PI * 0.22, facing, 1.1);
        this.spawnMenuShowcasePopup(x, y + 0.84, z, 'MÓC HÀM!', '#ff9f1c', true);
        break;
      }
      case 'dropkick': {
        // Single sleek cyan kinetic arc offset cleanly ahead of kicking feet — zero Studio Ultra bloom washout
        this.spawnSwingArc(x + fwdX * 0.34, y + 0.4, z + fwdZ * 0.34, facing, 0x22c8e8, 'dropkick', {
          scaleMul: 0.62,
          opacityMul: 0.48,
          streakMul: 0.5,
        });
        this.spawnMenuShowcaseSparks(
          x + fwdX * 0.48,
          y + 0.42,
          z + fwdZ * 0.48,
          fwdX,
          fwdZ,
          7,
          [0x38e8ff, 0xffb703, 0x0ea5e9],
          4.6,
          0.34,
          0.6
        );
        this.spawnRing(
          x + fwdX * 0.44,
          y + 0.42,
          z + fwdZ * 0.44,
          0x22c8e8,
          0.26,
          1.54,
          0.3,
          0.44,
          0,
          Math.PI * 0.48,
          facing
        );
        this.spawnRing(x, y + 0.08, z, 0xe8a820, 0.3, 1.48, 0.28, 0.34, 0.03);
        this.spawnMenuShowcasePopup(x, y + 0.84, z, 'SONG PHI CƯỚC!', '#38e8ff', true);
        break;
      }
      case 'roundhouse': {
        this.spawnSwingArc(x, y + 0.38, z, facing, 0x2ec4b6, 'roundhouse', {
          scaleMul: 0.64,
          opacityMul: 0.48,
          streakMul: 0.5,
        });
        this.spawnMenuShowcaseSparks(
          x + fwdX * 0.34,
          y + 0.4,
          z + fwdZ * 0.34,
          fwdX,
          fwdZ,
          6,
          [0x72efdd, 0x38bdf8, 0xffd13b],
          4.0,
          0.32
        );
        this.spawnRing(x, y + 0.38, z, 0x4cc9f0, 0.32, 1.58, 0.3, 0.42);
        this.spawnBurst(x, y + 0.12, z, 4, [0xe0fbfc, 0x72efdd], 2.6, 0.28, -2.5, 0.68, 'puff');
        this.spawnMenuShowcasePopup(x, y + 0.82, z, 'ĐÁ XOAY!', '#72efdd', true);
        break;
      }
      case 'sprint_step': {
        this.spawnDust(x - fwdX * 0.24, y + 0.06, z - fwdZ * 0.24, facing);
        break;
      }
    }
  }

  public spawnMalletShockwave(x: number, groundY: number, z: number): void {
    this.spawnRing(x, groundY + 0.05, z, 0xff5ca8, 0.45, 4.4, 0.36);
    this.spawnRing(x, groundY + 0.07, z, 0xffd13b, 0.28, 3.2, 0.28, 0.9, 0.03);
    this.spawnRing(x, groundY + 0.09, z, 0xffffff, 0.2, 2.2, 0.22, 0.85, 0.06);
    this.spawnDirectionalSparks(x, groundY + 0.15, z, 0, 0, 10, [0xffd13b, 0xff5ca8, 0xffffff], 6.4, 0.36);
  }

  public spawnFinisherStars(x: number, y: number, z: number): void {
    this.spawnRing(x, y, z, 0xffd13b, 0.5, 4.6, 0.42);
    this.spawnRing(x, y + 0.08, z, 0xffffff, 0.35, 3.5, 0.34);
    this.spawnStarBurst(x, y, z, 12, [0xffd13b, 0xffffff, 0x38e8ff, 0xff595e], 6.5, 0.55, 1.45);
  }

  public spawnDust(x: number, y: number, z: number, facing?: number): void {
    const isWinter =
      this.currentMap === 'iceberg' ||
      this.currentMap === 'ice_rink' ||
      this.currentMap === 'plaza' ||
      this.currentMap === 'north_pole';
    const colors = isWinter
      ? [0xffffff, 0xe0f2fe, 0xbae6fd]
      : this.currentMap === 'volcano'
      ? [0x574c52, 0x3c3438, 0xff7b29]
      : this.currentMap === 'stadium'
      ? [0xf4f1e6, 0xd8e8c8]
      : [0xf8f9fa, 0xdee2e6];

    const backX = facing !== undefined ? -Math.sin(facing) : 0;
    const backZ = facing !== undefined ? -Math.cos(facing) : 0;

    for (let i = 0; i < (isWinter ? 4 : 3); i++) {
      const spread = (Math.random() - 0.5) * 1.4;
      const spd = 1.4 + Math.random() * 1.2;
      this.spawnSingleParticle({
        x: x + (Math.random() - 0.5) * 0.24,
        y: y + 0.04,
        z: z + (Math.random() - 0.5) * 0.24,
        vx: backX * spd + Math.cos(i * 2.1 + spread) * 0.85,
        vy: 0.75 + Math.random() * 0.8,
        vz: backZ * spd + Math.sin(i * 2.1 + spread) * 0.85,
        color: colors[i % colors.length],
        maxLife: 0.34,
        delay: 0,
        gravity: -2.8,
        drag: 1.6,
        startScale: 0.75,
        endScale: 1.32,
        baseOpacity: 0.78,
        shape: 'puff',
      });
    }

    if (isWinter) {
      for (let g = 0; g < 2; g++) {
        this.spawnSingleParticle({
          x: x + (Math.random() - 0.5) * 0.3,
          y: y + 0.1,
          z: z + (Math.random() - 0.5) * 0.3,
          vx: backX * 2.2 + (Math.random() - 0.5) * 1.4,
          vy: 1.3 + Math.random() * 0.9,
          vz: backZ * 2.2 + (Math.random() - 0.5) * 1.4,
          color: g === 0 ? 0xffffff : 0xbae6fd,
          maxLife: 0.38,
          delay: 0,
          gravity: -7.5,
          drag: 1.1,
          startScale: 0.55,
          endScale: 0.12,
          baseOpacity: 0.92,
          shape: 'snowflake',
          twinkleSpeed: 24,
        });
      }
    }
  }

  public spawnSkateScratch(x: number, groundY: number, z: number, facing: number): void {
    const slot = this.claimDecalSlot();
    if (slot) {
      slot.active = true;
      slot.life = 0;
      slot.maxLife = 1.45;
      slot.startScaleX = 0.85;
      slot.startScaleZ = 0.85;
      slot.endScaleX = 1.05;
      slot.endScaleZ = 1.15;
      slot.baseOpacity = 0.42;
      slot.mesh.geometry = this.decalStreakGeo;
      if (slot.mat.map !== this.skateStreakTex) {
        slot.mat.map = this.skateStreakTex;
        slot.mat.needsUpdate = true;
      }
      slot.mat.color.setHex(0xf1f9ff);
      slot.mat.opacity = slot.baseOpacity;
      slot.mesh.position.set(x, groundY + 0.036, z);
      slot.mesh.rotation.set(0, facing + (Math.random() - 0.5) * 0.14, 0);
      slot.mesh.scale.set(slot.startScaleX, 1, slot.startScaleZ);
      slot.mesh.visible = true;
      this.attachNode(slot.mesh);
    }

    // Crisp directional ice shaving spray + sparkling ice crystal glints opposite movement
    const backX = -Math.sin(facing);
    const backZ = -Math.cos(facing);
    const sideX = Math.cos(facing);
    const sideZ = -Math.sin(facing);
    for (let i = 0; i < 3; i++) {
      const fan = (i - 1) * 0.75 + (Math.random() - 0.5) * 0.35;
      const isGlint = i === 1;
      this.spawnSingleParticle({
        x: x + sideX * (i - 1) * 0.12,
        y: groundY + 0.08,
        z: z + sideZ * (i - 1) * 0.12,
        vx: backX * (2.4 + Math.random() * 1.4) + sideX * fan,
        vy: 1.45 + Math.random() * 1.1,
        vz: backZ * (2.4 + Math.random() * 1.4) + sideZ * fan,
        color: isGlint ? 0x72efdd : 0xf0faff,
        maxLife: 0.34,
        delay: 0,
        gravity: -12,
        drag: 1.2,
        startScale: isGlint ? 0.58 : 0.45,
        endScale: 0.1,
        baseOpacity: 0.88,
        shape: isGlint ? 'crystal' : 'drop',
        alignToVel: !isGlint,
        twinkleSpeed: isGlint ? 28 : 0,
      });
    }
  }

  public spawnWaterRipple(x: number, waterY: number, z: number): void {
    this.spawnRing(x, waterY, z, 0xffffff, 0.45, 2.25, 0.84, 0.42);
    this.spawnRing(x, waterY + 0.012, z, 0x7dd3fc, 0.35, 1.85, 0.74, 0.34, 0.12);
  }

  public spawnBlastScorch(x: number, groundY: number, z: number, radius = 1.6): void {
    const slot = this.claimDecalSlot();
    if (!slot) return;
    slot.active = true;
    slot.life = 0;
    slot.maxLife = 5.4;
    slot.startScaleX = radius * 0.82;
    slot.startScaleZ = radius * 0.82;
    slot.endScaleX = radius * 1.12;
    slot.endScaleZ = radius * 1.12;
    slot.baseOpacity = 0.68;
    slot.mesh.geometry = this.decalScorchGeo;
    if (slot.mat.map !== this.scorchTex) {
      slot.mat.map = this.scorchTex;
      slot.mat.needsUpdate = true;
    }
    slot.mat.color.setHex(0xffffff);
    slot.mat.opacity = slot.baseOpacity;
    slot.mesh.position.set(x, groundY + 0.034, z);
    slot.mesh.rotation.set(0, Math.random() * Math.PI * 2, 0);
    slot.mesh.scale.set(slot.startScaleX, 1, slot.startScaleZ);
    slot.mesh.visible = true;
    this.attachNode(slot.mesh);
  }

  public emitTrailParticle(
    trail: TrailId,
    x: number,
    y: number,
    z: number,
    time: number
  ): void {
    if (!trail || trail === 'none') return;
    const jitterX = (Math.random() - 0.5) * 0.28;
    const jitterZ = (Math.random() - 0.5) * 0.28;

    if (trail === 'rainbow') {
      const palette = [0xff595e, 0xffca3a, 0x8ac926, 0x38bdf8, 0xa855f7];
      const idx = Math.floor(time * 12) % palette.length;
      this.spawnSingleParticle({
        x: x + jitterX,
        y: y + 0.08,
        z: z + jitterZ,
        vx: (Math.random() - 0.5) * 0.65,
        vy: 0.7 + Math.random() * 0.5,
        vz: (Math.random() - 0.5) * 0.65,
        color: palette[idx],
        maxLife: 0.48,
        delay: 0,
        gravity: -1.2,
        drag: 1.5,
        startScale: 0.62,
        endScale: 0.12,
        baseOpacity: 0.84,
        shape: Math.random() > 0.45 ? 'puff' : 'spark',
      });
    } else if (trail === 'flame') {
      const flamePalette = [0xfff3b0, 0xff9f1c, 0xff5400];
      const col = flamePalette[Math.floor(Math.random() * flamePalette.length)];
      this.spawnSingleParticle({
        x: x + jitterX,
        y: y + 0.05,
        z: z + jitterZ,
        vx: (Math.random() - 0.5) * 0.8,
        vy: 1.6 + Math.random() * 1.1,
        vz: (Math.random() - 0.5) * 0.8,
        color: col,
        maxLife: 0.42,
        delay: 0,
        gravity: 1.2,
        drag: 1.2,
        startScale: 0.68,
        endScale: 0.08,
        baseOpacity: 0.88,
        shape: Math.random() > 0.4 ? 'spark' : 'puff',
      });
    } else if (trail === 'starlight') {
      const starPalette = [0xffe066, 0xe0f2fe, 0xc084fc];
      const col = starPalette[Math.floor(Math.random() * starPalette.length)];
      this.spawnStarBurst(x + jitterX, y + 0.12, z + jitterZ, 1, [col], 1.2, 0.44, 0.62);
      this.spawnSingleParticle({
        x: x + jitterX,
        y: y + 0.1,
        z: z + jitterZ,
        vx: (Math.random() - 0.5) * 0.7,
        vy: 0.8 + Math.random() * 0.5,
        vz: (Math.random() - 0.5) * 0.7,
        color: col,
        maxLife: 0.44,
        delay: 0,
        gravity: -0.8,
        drag: 1.4,
        startScale: 0.48,
        endScale: 0.08,
        baseOpacity: 0.86,
        shape: 'spark',
      });
    } else if (trail === 'snow') {
      const snowPalette = [0xffffff, 0xe0f2fe, 0xbae6fd];
      const col = snowPalette[Math.floor(Math.random() * snowPalette.length)];
      this.spawnSingleParticle({
        x: x + jitterX * 1.2,
        y: y + 0.14,
        z: z + jitterZ * 1.2,
        vx: (Math.random() - 0.5) * 0.9,
        vy: 0.45 + Math.random() * 0.45,
        vz: (Math.random() - 0.5) * 0.9,
        color: col,
        maxLife: 0.56,
        delay: 0,
        gravity: -2.4,
        drag: 1.8,
        startScale: 0.55,
        endScale: 0.1,
        baseOpacity: 0.82,
        shape: Math.random() > 0.35 ? 'snowflake' : 'puff',
        twinkleSpeed: 14,
      });
    }
  }

  public triggerExplosion(
    x: number,
    y: number,
    z: number,
    intensity = 1,
    groundY?: number | null
  ): void {
    this.spawnMultiStageExplosion(x, y, z, intensity);
    this.spawnStarBurst(x, y + 0.5, z, 8, [0xfff2a6, 0xff9f1c, 0xff4500], 9.2 * intensity, 0.52, 1.35);
    if (groundY !== undefined && groundY !== null && Math.abs(y - groundY) < 2.4) {
      this.spawnBlastScorch(x, groundY, z, 1.65 * intensity);
    }
  }

  public spawnKoBeam(
    x: number,
    y: number,
    z: number,
    colorHex: number,
    heightScale = 1,
    widthScale = 1
  ): void {
    let slot = this.koBeams[0] ?? null;
    for (const kb of this.koBeams) {
      if (!kb.active) {
        slot = kb;
        break;
      }
      if (slot && kb.life / kb.maxLife > slot.life / slot.maxLife) {
        slot = kb;
      }
    }
    if (slot) {
      slot.active = true;
      slot.life = 0;
      slot.maxLife = 0.75;
      slot.widthScale = widthScale;
      slot.heightScale = heightScale;
      slot.group.position.set(x, y - 0.5, z);
      slot.group.scale.set(widthScale, heightScale, widthScale);
      const outerCol = slot.outerMat.uniforms.uColor.value as THREE.Color;
      outerCol.setHex(colorHex);
      slot.outerMat.uniforms.uOpacity.value = 0.52;
      slot.outerMat.uniforms.uTime.value = this.vfxTime;
      const coreCol = slot.coreMat.uniforms.uColor.value as THREE.Color;
      coreCol.setHex(0xffffff).lerp(outerCol, 0.22);
      slot.coreMat.uniforms.uOpacity.value = 0.72;
      slot.coreMat.uniforms.uTime.value = this.vfxTime;
      slot.spineMat.color.setHex(0xffffff).lerp(outerCol, 0.18);
      slot.spineMat.opacity = 0.68;
      slot.spineMesh.rotation.y = Math.random() * Math.PI;
      slot.group.visible = true;
      this.attachNode(slot.group);
    }

    // Rocket upward firework sparks along beam path
    for (let i = 0; i < 10; i++) {
      this.spawnSingleParticle({
        x: x + (Math.random() - 0.5) * 0.8 * widthScale,
        y: y + 0.3 + Math.random() * 1.4,
        z: z + (Math.random() - 0.5) * 0.8 * widthScale,
        vx: (Math.random() - 0.5) * 2.2,
        vy: 14 + Math.random() * 10,
        vz: (Math.random() - 0.5) * 2.2,
        color: i % 2 === 0 ? 0xffffff : colorHex,
        maxLife: 0.55 + Math.random() * 0.2,
        delay: 0,
        gravity: -4,
        drag: 0.6,
        startScale: 1.05,
        endScale: 0.12,
        baseOpacity: 0.9,
        shape: 'streak',
        alignToVel: true,
      });
    }
    this.spawnStarBurst(x, y + 1.4, z, 6, [colorHex, 0xffffff], 7.4, 0.56, 1.35 * widthScale);
  }

  public spawnLightningArc(
    x1: number,
    y1: number,
    z1: number,
    x2: number,
    y2: number,
    z2: number,
    colorHex: number,
    opacity = 0.88
  ): void {
    let slot = this.lightningBolts[0] ?? null;
    for (const lb of this.lightningBolts) {
      if (!lb.active) {
        slot = lb;
        break;
      }
      if (slot && lb.life / lb.maxLife > slot.life / slot.maxLife) {
        slot = lb;
      }
    }
    if (!slot) return;

    slot.active = true;
    slot.life = 0;
    slot.maxLife = 0.22;
    slot.baseOpacity = opacity;
    slot.outerMat.color.setHex(colorHex);
    slot.outerMat.opacity = opacity * 0.9;
    slot.coreMat.color.setHex(0xffffff).lerp(slot.outerMat.color, 0.18);
    slot.coreMat.opacity = Math.min(1, opacity * 1.08);

    this.boltDir.set(x2 - x1, y2 - y1, z2 - z1);
    const totalLen = Math.max(0.1, this.boltDir.length());
    this.boltDir.divideScalar(totalLen);

    if (Math.abs(this.boltDir.y) < 0.92) {
      this.boltAxisA.set(0, 1, 0).cross(this.boltDir).normalize();
    } else {
      this.boltAxisA.set(1, 0, 0).cross(this.boltDir).normalize();
    }
    this.boltAxisB.crossVectors(this.boltDir, this.boltAxisA).normalize();

    const jitterScale = Math.min(2.4, totalLen * 0.16);
    for (let i = 0; i <= 8; i++) {
      const u = i / 8;
      const pt = this.boltPointsTemp[i];
      pt.set(
        THREE.MathUtils.lerp(x1, x2, u),
        THREE.MathUtils.lerp(y1, y2, u),
        THREE.MathUtils.lerp(z1, z2, u)
      );
      if (i > 0 && i < 8) {
        const envelope = Math.sin(u * Math.PI);
        const jA = (Math.random() - 0.5) * 2 * jitterScale * (0.45 + 0.55 * envelope);
        const jB = (Math.random() - 0.5) * 2 * jitterScale * (0.45 + 0.55 * envelope);
        pt.addScaledVector(this.boltAxisA, jA);
        pt.addScaledVector(this.boltAxisB, jB);
      }
    }

    const thickness = Math.max(0.7, Math.min(2.8, totalLen * 0.085));
    for (let s = 0; s < 8; s++) {
      const a = this.boltPointsTemp[s];
      const b = this.boltPointsTemp[s + 1];
      this.boltMid.addVectors(a, b).multiplyScalar(0.5);
      const segLen = Math.max(0.05, a.distanceTo(b));
      const endTaper = 0.72 + 0.28 * Math.sin(((s + 0.5) / 8) * Math.PI);
      const segThickness = thickness * endTaper;

      const outerMesh = slot.outerSegments[s];
      outerMesh.position.copy(this.boltMid);
      outerMesh.lookAt(b);
      outerMesh.scale.set(segThickness, segThickness, segLen * 1.12);

      const coreMesh = slot.coreSegments[s];
      coreMesh.position.copy(this.boltMid);
      coreMesh.lookAt(b);
      coreMesh.scale.set(segThickness, segThickness, segLen * 1.1);
    }
    slot.group.visible = true;
    this.attachNode(slot.group);
  }

  public spawnFireworkBurst(x: number, y: number, z: number, colorHex = 0xffd700): void {
    const fwColors = [colorHex, 0xffd700, 0xe6294b, 0x22c55e, 0x38bdf8, 0xffffff];
    this.spawnFireball(
      x,
      y,
      z,
      0xffffff,
      colorHex,
      0xffd700,
      0.3,
      1.7,
      0.24,
      0,
      new THREE.Vector3(0, 0.2, 0),
      true,
      0.78
    );
    this.spawnStarBurst(x, y, z, 12, fwColors, 7.6, 0.85, 1.35);
    this.spawnDirectionalSparks(x, y, z, 0, 0, 26, fwColors, 9.8, 0.82);
    this.spawnRing(x, y, z, colorHex, 0.4, 4.6, 0.52, 0.72, 0, Math.PI * 0.35, Math.random() * 1.2);
    this.spawnRing(x, y, z, 0xffffff, 0.28, 3.4, 0.42, 0.65, 0.05, -Math.PI * 0.25, Math.random() * 1.2);
  }

  public spawnHolidayFireworks(x: number, y: number, z: number, accentHex = 0xffd700): void {
    const holidayCols = [0xffd700, 0xe6294b, 0x22c55e, 0xffffff, accentHex];
    this.spawnFireworkBurst(x, y, z, accentHex);

    // Warm festive bokeh orbs floating & twinkling softly around burst center
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + Math.random() * 0.3;
      const r = 1.2 + Math.random() * 2.4;
      this.spawnSingleParticle({
        x: x + Math.cos(a) * r,
        y: y + (Math.random() - 0.3) * 1.8,
        z: z + Math.sin(a) * r,
        vx: Math.cos(a) * 1.1,
        vy: 0.75 + Math.random() * 0.85,
        vz: Math.sin(a) * 1.1,
        color: holidayCols[i % holidayCols.length],
        maxLife: 1.05 + Math.random() * 0.35,
        delay: (i % 3) * 0.06,
        gravity: -0.4,
        drag: 1.6,
        startScale: 1.55,
        endScale: 0.45,
        baseOpacity: 0.48,
        shape: 'puff',
        twinkleSpeed: 10,
      });
    }
  }

  public spawnCelebrate(x: number, y: number, z: number, colorHex = 0xffd700): void {
    const cols = [0xffd700, 0xe6294b, 0x22c55e, 0xffffff, colorHex];
    this.spawnHolidayFireworks(x, y + 5.2, z, colorHex);
    this.spawnStarBurst(x, y + 1.0, z, 14, cols, 8.2, 0.84, 1.38);
    this.spawnBurst(x, y + 0.9, z, 18, cols, 7.6, 1.05, -4.2, 1.15, 'ribbon');
    this.spawnRing(x, y + 0.2, z, 0xffd700, 0.5, 5.8, 0.54, 0.88);
  }

  public emitChargeVortex(x: number, y: number, z: number, chargeRatio: number, time: number): void {
    const c = Math.max(0, Math.min(1, chargeRatio));
    const count = c > 0.65 ? 3 : 2;
    const cols = c > 0.7 ? [0xffe066, 0xff9f1c, 0xffffff] : [0x38e8ff, 0xffe066, 0xffffff];
    for (let i = 0; i < count; i++) {
      const ang = time * 11 + i * ((Math.PI * 2) / count);
      const r = 1.05 - c * 0.25;
      this.spawnSingleParticle({
        x: x + Math.cos(ang) * r,
        y: y - 0.15 + Math.random() * 0.45,
        z: z + Math.sin(ang) * r,
        vx: 0,
        vy: 2.2 + c * 1.8,
        vz: 0,
        color: cols[i % cols.length],
        maxLife: 0.34,
        delay: 0,
        gravity: 0,
        drag: 0,
        startScale: 0.6 + c * 0.35,
        endScale: 0.12,
        baseOpacity: 0.86,
        shape: 'streak',
        alignToVel: true,
        spiralSpeed: 10 + c * 6,
        spiralAngle: ang,
        spiralRadius: r,
        spiralGrow: -1.65,
        spiralCx: x,
        spiralCz: z,
      });
    }
    if (c > 0.5 && Math.random() > 0.55) {
      this.spawnRing(x, y - 0.45, z, c > 0.8 ? 0xffd13b : 0x38e8ff, 1.35, 0.35, 0.28, 0.55);
    }
  }

  public syncBossLasers(boss?: BossSnapshot | null, time = 0): void {
    const list = boss?.telegraphs ?? [];
    let used = 0;
    for (const t of list) {
      if (t.kind !== 'laser' || !t.danger || used >= this.bossLasers.length) continue;
      const beam = this.bossLasers[used++];
      const len = Math.max(2, t.length ?? 16);
      const pulse = 0.92 + Math.sin(time * 38) * 0.14;
      beam.group.visible = true;
      this.attachNode(beam.group);
      beam.group.position.set(t.x, t.y + 0.94, t.z);
      beam.group.rotation.set(0, t.angle ?? 0, 0);
      beam.group.scale.set(pulse, pulse, len);
      beam.outerMat.uniforms.uOpacity.value = 0.54 + Math.sin(time * 28) * 0.1;
      beam.outerMat.uniforms.uTime.value = time;
      beam.coreMat.uniforms.uOpacity.value = 0.9 + Math.sin(time * 42) * 0.08;
      beam.coreMat.uniforms.uTime.value = time;
      beam.spineMat.opacity = 0.78 + Math.sin(time * 34) * 0.12;
      beam.spineMesh.rotation.z = time * 4.5;
    }
    for (let i = used; i < this.bossLasers.length; i++) {
      this.bossLasers[i].group.visible = false;
      this.detachNode(this.bossLasers[i].group);
    }
  }

  private claimDecalSlot(): DecalItem | null {
    let oldest = this.decals[0] ?? null;
    for (const d of this.decals) {
      if (!d.active) return d;
      if (oldest && d.life / d.maxLife > oldest.life / oldest.maxLife) {
        oldest = d;
      }
    }
    return oldest;
  }

  private registerOwnedVfxTexture(tex: THREE.Texture): THREE.Texture {
    tagSharedPbr(tex);
    this.ownedVfxTextures.add(tex);
    return tex;
  }

  private createProceduralVfxTexture(
    width: number,
    height: number,
    draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void
  ): THREE.Texture {
    if (typeof document !== 'undefined') {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.clearRect(0, 0, width, height);
        draw(ctx, width, height);
        const tex = new THREE.CanvasTexture(canvas);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.wrapS = THREE.ClampToEdgeWrapping;
        tex.wrapT = THREE.ClampToEdgeWrapping;
        return tex;
      }
    }
    const data = new Uint8Array(4 * 4 * 4);
    for (let y = 0; y < 4; y++) {
      for (let x = 0; x < 4; x++) {
        const dx = (x - 1.5) / 1.5;
        const dy = (y - 1.5) / 1.5;
        const falloff = Math.max(0, 1 - Math.sqrt(dx * dx + dy * dy) * 0.72);
        const idx = (y * 4 + x) * 4;
        data[idx] = 255;
        data[idx + 1] = 255;
        data[idx + 2] = 255;
        data[idx + 3] = Math.round(falloff * 255);
      }
    }
    const fallback = new THREE.DataTexture(data, 4, 4, THREE.RGBAFormat);
    fallback.colorSpace = THREE.SRGBColorSpace;
    fallback.needsUpdate = true;
    return fallback;
  }

  private createSoftGlowTexture(): THREE.Texture {
    return this.createProceduralVfxTexture(128, 128, (ctx, w) => {
      const c = w * 0.5;
      const g = ctx.createRadialGradient(c, c, 0, c, c, c - 2);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(0.24, 'rgba(255,255,255,0.72)');
      g.addColorStop(0.55, 'rgba(255,255,255,0.24)');
      g.addColorStop(0.84, 'rgba(255,255,255,0.05)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, w);
    });
  }

  private createSmokeWispTexture(): THREE.Texture {
    return this.createProceduralVfxTexture(128, 128, (ctx, w) => {
      const c = w * 0.5;
      const rng = makeVfxSeededRng(0x510ce1);
      for (let i = 0; i < 14; i++) {
        const ang = (i / 14) * Math.PI * 2 + rng() * 0.45;
        const dist = (i < 3 ? 0.08 : 0.22 + rng() * 0.2) * c;
        const px = c + Math.cos(ang) * dist;
        const py = c + Math.sin(ang) * dist;
        const rad = (0.34 + rng() * 0.24) * c;
        const g = ctx.createRadialGradient(px, py, 0, px, py, rad);
        g.addColorStop(0, `rgba(255,255,255,${(0.24 + rng() * 0.14).toFixed(3)})`);
        g.addColorStop(0.58, 'rgba(255,255,255,0.09)');
        g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(px, py, rad, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalCompositeOperation = 'destination-in';
      const mask = ctx.createRadialGradient(c, c, c * 0.18, c, c, c - 3);
      mask.addColorStop(0, 'rgba(255,255,255,1)');
      mask.addColorStop(0.68, 'rgba(255,255,255,0.76)');
      mask.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = mask;
      ctx.fillRect(0, 0, w, w);
      ctx.globalCompositeOperation = 'source-over';
    });
  }

  private createFirePlasmaTexture(): THREE.Texture {
    return this.createProceduralVfxTexture(128, 128, (ctx, w) => {
      const c = w * 0.5;
      const base = ctx.createRadialGradient(c, c, 2, c, c, c - 3);
      base.addColorStop(0, 'rgba(255,255,255,1)');
      base.addColorStop(0.36, 'rgba(255,250,235,0.88)');
      base.addColorStop(0.7, 'rgba(255,220,180,0.34)');
      base.addColorStop(1, 'rgba(255,180,120,0)');
      ctx.fillStyle = base;
      ctx.fillRect(0, 0, w, w);
      const rng = makeVfxSeededRng(0xf17e99);
      for (let i = 0; i < 10; i++) {
        const ang = (i / 10) * Math.PI * 2 + rng() * 0.3;
        const px = c + Math.cos(ang) * c * (0.2 + rng() * 0.22);
        const py = c + Math.sin(ang) * c * (0.2 + rng() * 0.22);
        const rad = c * (0.26 + rng() * 0.18);
        const lobe = ctx.createRadialGradient(px, py, 0, px, py, rad);
        lobe.addColorStop(0, 'rgba(255,255,255,0.42)');
        lobe.addColorStop(0.65, 'rgba(255,236,200,0.14)');
        lobe.addColorStop(1, 'rgba(255,200,150,0)');
        ctx.fillStyle = lobe;
        ctx.beginPath();
        ctx.arc(px, py, rad, 0, Math.PI * 2);
        ctx.fill();
      }
    });
  }

  private createShockwaveTexture(): THREE.Texture {
    return this.createProceduralVfxTexture(256, 256, (ctx, w) => {
      const c = w * 0.5;
      const g = ctx.createRadialGradient(c, c, 0, c, c, c - 2);
      g.addColorStop(0, 'rgba(255,255,255,0)');
      g.addColorStop(0.42, 'rgba(255,255,255,0.02)');
      g.addColorStop(0.56, 'rgba(255,255,255,0.16)');
      g.addColorStop(0.66, 'rgba(255,255,255,0.08)');
      g.addColorStop(0.77, 'rgba(255,255,255,0.68)');
      g.addColorStop(0.83, 'rgba(255,255,255,1)');
      g.addColorStop(0.9, 'rgba(255,255,255,0.34)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, w);
    });
  }

  private createSparkStreakTexture(): THREE.Texture {
    return this.createProceduralVfxTexture(256, 64, (ctx, w, h) => {
      const lon = ctx.createLinearGradient(0, 0, w, 0);
      lon.addColorStop(0, 'rgba(255,255,255,0)');
      lon.addColorStop(0.28, 'rgba(255,255,255,0.22)');
      lon.addColorStop(0.68, 'rgba(255,255,255,0.78)');
      lon.addColorStop(0.86, 'rgba(255,255,255,1)');
      lon.addColorStop(0.96, 'rgba(255,255,255,0.55)');
      lon.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = lon;
      ctx.fillRect(0, 0, w, h);
      ctx.globalCompositeOperation = 'destination-in';
      const lat = ctx.createLinearGradient(0, 0, 0, h);
      lat.addColorStop(0, 'rgba(255,255,255,0)');
      lat.addColorStop(0.28, 'rgba(255,255,255,0.38)');
      lat.addColorStop(0.5, 'rgba(255,255,255,1)');
      lat.addColorStop(0.72, 'rgba(255,255,255,0.38)');
      lat.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = lat;
      ctx.fillRect(0, 0, w, h);
      ctx.globalCompositeOperation = 'source-over';
    });
  }

  private createFlareStarTexture(): THREE.Texture {
    return this.createProceduralVfxTexture(128, 128, (ctx, w) => {
      const c = w * 0.5;
      const core = ctx.createRadialGradient(c, c, 0, c, c, c * 0.62);
      core.addColorStop(0, 'rgba(255,255,255,1)');
      core.addColorStop(0.28, 'rgba(255,255,255,0.62)');
      core.addColorStop(0.7, 'rgba(255,255,255,0.12)');
      core.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = core;
      ctx.fillRect(0, 0, w, w);
      const drawRay = (angle: number, rx: number, ry: number, alpha: number) => {
        ctx.save();
        ctx.translate(c, c);
        ctx.rotate(angle);
        ctx.scale(rx, ry);
        const rg = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
        rg.addColorStop(0, `rgba(255,255,255,${alpha})`);
        rg.addColorStop(0.45, `rgba(255,255,255,${(alpha * 0.48).toFixed(3)})`);
        rg.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = rg;
        ctx.beginPath();
        ctx.arc(0, 0, 1, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      };
      drawRay(0, c * 0.94, c * 0.13, 0.96);
      drawRay(Math.PI * 0.5, c * 0.94, c * 0.13, 0.96);
      drawRay(Math.PI * 0.25, c * 0.54, c * 0.09, 0.58);
      drawRay(-Math.PI * 0.25, c * 0.54, c * 0.09, 0.58);
    });
  }

  private createSplashSprayTexture(): THREE.Texture {
    return this.createProceduralVfxTexture(128, 128, (ctx, w) => {
      const c = w * 0.5;
      const mist = ctx.createRadialGradient(c, c, 2, c, c, c - 4);
      mist.addColorStop(0, 'rgba(255,255,255,0.72)');
      mist.addColorStop(0.55, 'rgba(255,255,255,0.28)');
      mist.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = mist;
      ctx.fillRect(0, 0, w, w);
      const rng = makeVfxSeededRng(0x77a1cb);
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2 + rng() * 0.4;
        const r = (i === 0 ? 0 : 0.18 + rng() * 0.34) * c;
        const px = c + Math.cos(a) * r;
        const py = c + Math.sin(a) * r;
        const dr = (i === 0 ? 0.28 : 0.12 + rng() * 0.11) * c;
        const dg = ctx.createRadialGradient(px - dr * 0.22, py - dr * 0.22, 0, px, py, dr);
        dg.addColorStop(0, 'rgba(255,255,255,0.96)');
        dg.addColorStop(0.65, 'rgba(255,255,255,0.45)');
        dg.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = dg;
        ctx.beginPath();
        ctx.arc(px, py, dr, 0, Math.PI * 2);
        ctx.fill();
      }
    });
  }

  private createArcTrailTexture(): THREE.Texture {
    return this.createProceduralVfxTexture(256, 64, (ctx, w, h) => {
      const sweep = ctx.createLinearGradient(0, 0, w, 0);
      sweep.addColorStop(0, 'rgba(255,255,255,0)');
      sweep.addColorStop(0.18, 'rgba(255,255,255,0.34)');
      sweep.addColorStop(0.68, 'rgba(255,255,255,0.92)');
      sweep.addColorStop(0.88, 'rgba(255,255,255,1)');
      sweep.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = sweep;
      ctx.fillRect(0, 0, w, h);
      ctx.globalCompositeOperation = 'destination-in';
      const radial = ctx.createLinearGradient(0, h, 0, 0);
      radial.addColorStop(0, 'rgba(255,255,255,0)');
      radial.addColorStop(0.22, 'rgba(255,255,255,0.42)');
      radial.addColorStop(0.72, 'rgba(255,255,255,0.98)');
      radial.addColorStop(0.9, 'rgba(255,255,255,0.88)');
      radial.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = radial;
      ctx.fillRect(0, 0, w, h);
      ctx.globalCompositeOperation = 'source-over';
    });
  }

  private createBeamGlowTexture(): THREE.Texture {
    return this.createProceduralVfxTexture(128, 256, (ctx, w, h) => {
      const lat = ctx.createLinearGradient(0, 0, w, 0);
      lat.addColorStop(0, 'rgba(255,255,255,0)');
      lat.addColorStop(0.28, 'rgba(255,255,255,0.35)');
      lat.addColorStop(0.5, 'rgba(255,255,255,1)');
      lat.addColorStop(0.72, 'rgba(255,255,255,0.35)');
      lat.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = lat;
      ctx.fillRect(0, 0, w, h);
      ctx.globalCompositeOperation = 'destination-in';
      const lon = ctx.createLinearGradient(0, 0, 0, h);
      lon.addColorStop(0, 'rgba(255,255,255,0)');
      lon.addColorStop(0.08, 'rgba(255,255,255,0.92)');
      lon.addColorStop(0.92, 'rgba(255,255,255,0.92)');
      lon.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = lon;
      ctx.fillRect(0, 0, w, h);
      ctx.globalCompositeOperation = 'source-over';
    });
  }

  private createSkateStreakTexture(): THREE.Texture {
    return this.createProceduralVfxTexture(64, 256, (ctx, w, h) => {
      for (const cx of [w * 0.34, w * 0.66]) {
        const blade = ctx.createLinearGradient(cx - 10, 0, cx + 10, 0);
        blade.addColorStop(0, 'rgba(255,255,255,0)');
        blade.addColorStop(0.5, 'rgba(255,255,255,0.92)');
        blade.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = blade;
        ctx.fillRect(cx - 10, 0, 20, h);
      }
      ctx.globalCompositeOperation = 'destination-in';
      const taper = ctx.createLinearGradient(0, 0, 0, h);
      taper.addColorStop(0, 'rgba(255,255,255,0)');
      taper.addColorStop(0.18, 'rgba(255,255,255,0.88)');
      taper.addColorStop(0.82, 'rgba(255,255,255,0.95)');
      taper.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = taper;
      ctx.fillRect(0, 0, w, h);
      ctx.globalCompositeOperation = 'source-over';
    });
  }

  private createScorchTexture(): THREE.Texture {
    return this.createProceduralVfxTexture(128, 128, (ctx, w) => {
      const c = w * 0.5;
      const grad = ctx.createRadialGradient(c, c, 6, c, c, c - 2);
      grad.addColorStop(0, 'rgba(18, 14, 22, 0.88)');
      grad.addColorStop(0.42, 'rgba(34, 24, 26, 0.62)');
      grad.addColorStop(0.75, 'rgba(48, 32, 24, 0.22)');
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, w);
      ctx.strokeStyle = 'rgba(24, 18, 22, 0.34)';
      ctx.lineWidth = 3.5;
      ctx.lineCap = 'round';
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2 + (i % 2) * 0.12;
        const rIn = 20 + (i % 3) * 6;
        const rOut = 46 + (i % 2) * 10;
        ctx.beginPath();
        ctx.moveTo(c + Math.cos(a) * rIn, c + Math.sin(a) * rIn);
        ctx.lineTo(c + Math.cos(a) * rOut, c + Math.sin(a) * rOut);
        ctx.stroke();
      }
    });
  }

  public setConfettiActive(active: boolean, center?: THREE.Vector3): void {
    this.confettiActive = active;
    if (center) {
      this.confettiCenter.copy(center);
    }
    if (!active) {
      this.detachNode(this.confettiGroup);
      for (const c of this.confetti) {
        c.active = false;
        c.mesh.visible = false;
      }
      return;
    }

    this.attachNode(this.confettiGroup);
    for (const c of this.confetti) {
      this.resetConfettiPiece(c, true);
    }
  }

  public update(dt: number): void {
    this.vfxTime += dt;

    for (let i = this.activeParticles.length - 1; i >= 0; i--) {
      const p = this.activeParticles[i];
      if (!p.active) {
        const last = this.activeParticles.pop()!;
        if (i < this.activeParticles.length) this.activeParticles[i] = last;
        continue;
      }
      if (p.delay > 0) {
        p.delay -= dt;
        continue;
      }

      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        p.mesh.visible = false;
        p.sprite.visible = false;
        this.detachNode(p.mesh);
        this.detachNode(p.sprite);
        const last = this.activeParticles.pop()!;
        if (i < this.activeParticles.length) this.activeParticles[i] = last;
        continue;
      }

      if (p.useSprite) {
        if (!p.sprite.visible) p.sprite.visible = true;
        if (p.mesh.visible) p.mesh.visible = false;
      } else {
        if (!p.mesh.visible) p.mesh.visible = true;
        if (p.sprite.visible) p.sprite.visible = false;
      }

      const t = p.life / p.maxLife;

      if (p.spiralSpeed !== 0) {
        p.spiralAngle += p.spiralSpeed * dt;
        p.spiralRadius += p.spiralGrow * dt;
        const nextY = p.pos.y + p.vel.y * dt;
        const nextX = p.spiralCx + Math.cos(p.spiralAngle) * p.spiralRadius;
        const nextZ = p.spiralCz + Math.sin(p.spiralAngle) * p.spiralRadius;
        p.vel.x = (nextX - p.pos.x) / Math.max(dt, 1e-4);
        p.vel.z = (nextZ - p.pos.z) / Math.max(dt, 1e-4);
        p.pos.set(nextX, nextY, nextZ);
      } else {
        p.vel.y += p.gravity * dt;
        if (p.drag > 0) {
          const damp = Math.exp(-p.drag * dt);
          p.vel.x *= damp;
          p.vel.z *= damp;
        }
        p.pos.addScaledVector(p.vel, dt);
        if (p.bounceFloorY !== null && p.pos.y <= p.bounceFloorY && p.vel.y < 0 && p.bouncesLeft > 0) {
          p.pos.y = p.bounceFloorY;
          p.vel.y = Math.abs(p.vel.y) * 0.46;
          p.vel.x = p.vel.x * 0.72 + (Math.random() - 0.5) * 1.1;
          p.vel.z = p.vel.z * 0.72 + (Math.random() - 0.5) * 1.1;
          p.bouncesLeft -= 1;
        }
      }

      const fadeIn = p.fadeInRatio > 0 ? Math.min(1, t / p.fadeInRatio) : 1;
      const glintMul = p.twinkleSpeed > 0 ? 0.76 + 0.34 * Math.sin(p.life * p.twinkleSpeed) : 1;
      const scale = THREE.MathUtils.lerp(p.startScale, p.endScale, t) * glintMul;
      const opacity =
        p.baseOpacity * fadeIn * (1 - t * t) * (p.twinkleSpeed > 0 ? Math.min(1, glintMul) : 1);

      if (p.useSprite) {
        p.sprite.position.copy(p.pos);
        p.spriteMat.rotation += p.spin2d * dt;
        if (p.useColorCool) {
          p.spriteMat.color.copy(p.colorHot).lerp(p.colorCool, Math.min(1, t * 1.15));
        }
        const s = scale * p.spriteScaleMul;
        p.sprite.scale.set(s, s, 1);
        p.spriteMat.opacity = opacity;
      } else {
        p.mesh.position.copy(p.pos);
        if (p.alignToVel && p.vel.lengthSq() > 0.02) {
          p.mesh.lookAt(p.pos.x + p.vel.x, p.pos.y + p.vel.y, p.pos.z + p.vel.z);
        } else {
          p.mesh.rotation.x += p.rotSpeed.x * dt;
          p.mesh.rotation.y += p.rotSpeed.y * dt;
          p.mesh.rotation.z += p.rotSpeed.z * dt;
        }
        if (p.useColorCool) {
          p.mat.color.copy(p.colorHot).lerp(p.colorCool, Math.min(1, t * 1.15));
        }
        if (p.isStreak) {
          const stretch = THREE.MathUtils.clamp(0.75 + p.vel.length() * 0.095, 0.75, 2.35);
          p.mesh.scale.set(scale, scale, scale * stretch);
        } else {
          p.mesh.scale.setScalar(scale);
        }
        p.mat.opacity = opacity;
      }
    }

    for (const fb of this.fireballs) {
      if (!fb.active) continue;
      if (fb.delay > 0) {
        fb.delay -= dt;
        continue;
      }
      if (!fb.group.visible) {
        fb.group.visible = true;
      }
      fb.life += dt;
      if (fb.life >= fb.maxLife) {
        fb.active = false;
        fb.group.visible = false;
        this.detachNode(fb.group);
        continue;
      }
      const t = fb.life / fb.maxLife;
      const eased = 1 - Math.pow(1 - t, 2.4);
      fb.group.position.addScaledVector(fb.vel, dt);
      fb.vel.multiplyScalar(Math.exp(-2.8 * dt));
      const curScale = THREE.MathUtils.lerp(fb.startScale, fb.endScale, eased);
      fb.coreSprite.scale.set(curScale * 2.15, curScale * 2.15, 1);
      fb.haloSprite.scale.set(curScale * 3.4, curScale * 3.4, 1);
      fb.coreMat.rotation += fb.spinSpeed * dt;
      fb.haloMat.rotation -= fb.spinSpeed * 0.45 * dt;

      if (t < 0.45) {
        fb.coreMat.color.copy(fb.colorStart).lerp(fb.colorMid, t / 0.45);
      } else {
        fb.coreMat.color.copy(fb.colorMid).lerp(fb.colorEnd, (t - 0.45) / 0.55);
      }
      fb.haloMat.color.copy(fb.colorMid).lerp(fb.colorEnd, t * 0.75);
      const fadeIn = Math.min(1, t / 0.12);
      const alpha = fb.baseOpacity * fadeIn * Math.pow(1 - t, 1.35);
      fb.coreMat.opacity = alpha;
      fb.haloMat.opacity = alpha * 0.66;
    }

    for (const r of this.rings) {
      if (!r.active) continue;
      if (r.delay > 0) {
        r.delay -= dt;
        continue;
      }
      if (!r.mesh.visible) {
        r.mesh.visible = true;
      }
      r.life += dt;
      if (r.life >= r.maxLife) {
        r.active = false;
        r.mesh.visible = false;
        this.detachNode(r.mesh);
        continue;
      }
      const t = r.life / r.maxLife;
      const eased = 1 - Math.pow(1 - t, 2.2);
      const s = THREE.MathUtils.lerp(r.startScale, r.endScale, eased);
      r.mesh.scale.setScalar(s);
      if (r.riseSpeed !== 0) {
        r.mesh.position.y += r.riseSpeed * dt;
      }
      const fadeIn = Math.min(1, t / 0.08);
      r.mat.opacity = fadeIn * Math.pow(1 - t, 1.35) * r.baseOpacity;
    }

    for (const arc of this.swingArcs) {
      if (!arc.active) continue;
      arc.life += dt;
      if (arc.life >= arc.maxLife) {
        arc.active = false;
        arc.group.visible = false;
        this.detachNode(arc.group);
        continue;
      }
      const t = arc.life / arc.maxLife;
      const sm = arc.scaleMul;
      const om = arc.opacityMul;
      if (arc.style === 'bat') {
        arc.group.rotation.y = arc.baseYaw - 1.15 + t * 2.15;
        arc.group.scale.setScalar(THREE.MathUtils.lerp(0.96, 1.44, t) * sm);
      } else if (arc.style === 'pan') {
        arc.group.rotation.x = THREE.MathUtils.lerp(-0.95, 0.42, t);
        arc.group.scale.setScalar(THREE.MathUtils.lerp(0.92, 1.28, t) * sm);
      } else if (arc.style === 'mallet') {
        arc.group.rotation.x = THREE.MathUtils.lerp(-1.05, 0.48, t);
        arc.group.scale.setScalar(THREE.MathUtils.lerp(1.06, 1.46, t) * sm);
      } else if (arc.style === 'punch') {
        arc.group.rotation.y = arc.baseYaw - 0.65 + t * 1.45;
        arc.group.scale.setScalar(THREE.MathUtils.lerp(0.76, 1.18, t) * sm);
      } else if (arc.style === 'uppercut') {
        arc.group.rotation.x = THREE.MathUtils.lerp(0.85, -0.78, t);
        arc.group.scale.setScalar(THREE.MathUtils.lerp(0.94, 1.48, t) * sm);
      } else if (arc.style === 'kick') {
        arc.group.rotation.x = THREE.MathUtils.lerp(-0.28, -0.82, t);
        arc.group.rotation.y = arc.baseYaw - 0.35 + t * 0.95;
        arc.group.scale.setScalar(THREE.MathUtils.lerp(0.88, 1.26, t) * sm);
      } else if (arc.style === 'roundhouse') {
        arc.group.rotation.y = arc.baseYaw - 1.55 + t * 3.45;
        arc.group.scale.setScalar(THREE.MathUtils.lerp(1.14, 1.68, t) * sm);
      } else if (arc.style === 'dropkick') {
        arc.group.rotation.x = THREE.MathUtils.lerp(-0.56, 0.32, t);
        arc.group.rotation.y = arc.baseYaw - 0.35 + t * 1.15;
        arc.group.scale.setScalar(THREE.MathUtils.lerp(1.12, 1.62, t) * sm);
      } else if (arc.style === 'charge' || arc.style === 'ultimate') {
        arc.group.rotation.y = arc.baseYaw - 1.25 + t * 2.45;
        arc.group.scale.setScalar(
          THREE.MathUtils.lerp(
            arc.style === 'ultimate' ? 1.25 : 1.12,
            arc.style === 'ultimate' ? 1.85 : 1.62,
            t
          ) * sm
        );
      } else {
        arc.group.rotation.y = arc.baseYaw - 0.75 + t * 1.65;
        arc.group.rotation.x = THREE.MathUtils.lerp(0.55, -0.45, t);
        arc.group.scale.setScalar(THREE.MathUtils.lerp(0.94, 1.42, t) * sm);
      }
      arc.edgeGlowMesh.rotation.y = -0.18 - t * 0.28;
      const fade = Math.pow(1 - t, 1.25);
      arc.outerMat.opacity = fade * 0.94 * om;
      arc.coreMat.opacity = fade * (om < 0.85 ? 0.68 : 0.98) * om;
      arc.edgeGlowMat.opacity = Math.pow(1 - t, 1.55) * 0.7 * om;
    }

    for (const st of this.finisherStars) {
      if (!st.active) continue;
      st.life += dt;
      if (st.life >= st.maxLife) {
        st.active = false;
        st.sprite.visible = false;
        this.detachNode(st.sprite);
        continue;
      }
      const t = st.life / st.maxLife;
      st.vel.y -= 9.5 * dt;
      st.vel.multiplyScalar(Math.exp(-1.4 * dt));
      st.sprite.position.addScaledVector(st.vel, dt);
      st.mat.rotation += st.spinSpeed * dt;
      const s = THREE.MathUtils.lerp(st.startScale, 0.14, t) * 0.72;
      st.sprite.scale.set(s, s, 1);
      st.mat.opacity = 1 - t * t;
    }

    for (const pop of this.popups) {
      if (!pop.active) continue;
      pop.life += dt;
      if (pop.life >= pop.maxLife) {
        pop.active = false;
        pop.sprite.visible = false;
        this.detachNode(pop.sprite);
        continue;
      }
      const t = pop.life / pop.maxLife;
      pop.sprite.position.y += pop.velY * dt * (1 - t * 0.52);
      // Snappy elastic squash-pop & spring settle
      let scaleX = 1.0;
      let scaleY = 1.0;
      if (t < 0.16) {
        const popCurve = easeOutBack(t / 0.16) * (pop.isPriority ? 1.18 : 1.08);
        scaleX = popCurve;
        scaleY = popCurve * 0.96;
      } else if (t < 0.34) {
        const u = (t - 0.16) / 0.18;
        const peak = pop.isPriority ? 1.18 : 1.08;
        scaleX = THREE.MathUtils.lerp(peak, 0.97, u);
        scaleY = THREE.MathUtils.lerp(peak * 0.96, 1.04, u);
      } else {
        const settle = THREE.MathUtils.lerp(1.0, 0.93, (t - 0.34) / 0.66);
        scaleX = settle;
        scaleY = settle;
      }
      const aspect = 224 / 512;
      pop.sprite.scale.set(pop.baseScale * scaleX, pop.baseScale * aspect * scaleY, 1);
      pop.mat.rotation = pop.tilt * (1 - t * 0.7);
      pop.mat.opacity = t > 0.68 ? Math.max(0, 1 - (t - 0.68) / 0.32) : 1;
    }

    if (this.confettiActive) {
      for (const c of this.confetti) {
        if (!c.active) continue;
        c.phase += dt * 3.2;
        c.mesh.position.addScaledVector(c.vel, dt);
        c.mesh.position.x += Math.sin(c.phase) * dt * 0.95;
        c.mesh.position.z += Math.cos(c.phase * 0.85) * dt * 0.65;
        c.mesh.rotation.x += c.rotVel.x * dt;
        c.mesh.rotation.y += c.rotVel.y * dt;
        c.mesh.rotation.z += c.rotVel.z * dt;
        if (c.mesh.position.y < -1.5) {
          this.resetConfettiPiece(c, false);
        }
      }
    }

    for (const d of this.decals) {
      if (!d.active) continue;
      d.life += dt;
      if (d.life >= d.maxLife) {
        d.active = false;
        d.mesh.visible = false;
        this.detachNode(d.mesh);
        continue;
      }
      const t = d.life / d.maxLife;
      const fadeStart = d.maxLife > 2 ? 0.55 : 0.35;
      const fadeRatio = t > fadeStart ? 1 - (t - fadeStart) / (1 - fadeStart) : 1;
      d.mat.opacity = d.baseOpacity * Math.max(0, fadeRatio);
      d.mesh.scale.set(
        THREE.MathUtils.lerp(d.startScaleX, d.endScaleX, t),
        1,
        THREE.MathUtils.lerp(d.startScaleZ, d.endScaleZ, t)
      );
    }

    for (const kb of this.koBeams) {
      if (!kb.active) continue;
      kb.life += dt;
      if (kb.life >= kb.maxLife) {
        kb.active = false;
        kb.group.visible = false;
        this.detachNode(kb.group);
        continue;
      }
      const t = kb.life / kb.maxLife;
      const taper = Math.max(0.1, 1 - t * 0.82);
      kb.group.scale.set(
        kb.widthScale * taper,
        kb.heightScale * (1 + t * 0.22),
        kb.widthScale * taper
      );
      const fade = Math.pow(1 - t, 1.45);
      kb.outerMat.uniforms.uOpacity.value = 0.52 * fade;
      kb.outerMat.uniforms.uTime.value = this.vfxTime;
      kb.coreMat.uniforms.uOpacity.value = 0.72 * fade;
      kb.coreMat.uniforms.uTime.value = this.vfxTime;
      kb.spineMat.opacity = 0.68 * fade;
      kb.spineMesh.rotation.y += dt * 3.2;
    }

    for (const lb of this.lightningBolts) {
      if (!lb.active) continue;
      lb.life += dt;
      if (lb.life >= lb.maxLife) {
        lb.active = false;
        lb.group.visible = false;
        this.detachNode(lb.group);
        continue;
      }
      const t = lb.life / lb.maxLife;
      const flicker = Math.sin(t * 46) > -0.32 ? 1 : 0.36;
      const alpha = lb.baseOpacity * (1 - t) * flicker;
      lb.outerMat.opacity = alpha * 0.9;
      lb.coreMat.opacity = Math.min(1, alpha * 1.12);
    }

    if (
      !this.confettiActive &&
      (this.currentMap === 'volcano' || this.currentMap === 'pirate' || this.currentMap === 'blackhole')
    ) {
      this.stormLightningTimer -= dt;
      if (this.stormLightningTimer <= 0) {
        this.stormLightningTimer = 3.4 + Math.random() * 3.2;
        const ang = (Math.random() - 0.5) * Math.PI * 1.4 - Math.PI * 0.5;
        const r = 48 + Math.random() * 20;
        const sx = Math.cos(ang) * r;
        const sz = Math.sin(ang) * r;
        const boltColor =
          this.currentMap === 'volcano'
            ? 0xff8a33
            : this.currentMap === 'blackhole'
            ? 0xc084fc
            : 0xbae6fd;
        this.spawnLightningArc(
          sx,
          28 + Math.random() * 10,
          sz,
          sx + (Math.random() - 0.5) * 14,
          6 + Math.random() * 5,
          sz + (Math.random() - 0.5) * 10,
          boltColor,
          0.52
        );
      }
    }
  }

  public clear(): void {
    this.setConfettiActive(false);
    this.stormLightningTimer = 2.8;
    for (const p of this.activeParticles) {
      p.active = false;
      p.mesh.visible = false;
      p.sprite.visible = false;
      this.detachNode(p.mesh);
      this.detachNode(p.sprite);
    }
    this.activeParticles.length = 0;
    this.particleScanCursor = 0;
    for (const fb of this.fireballs) {
      fb.active = false;
      fb.group.visible = false;
      this.detachNode(fb.group);
    }
    for (const r of this.rings) {
      r.active = false;
      r.mesh.visible = false;
      this.detachNode(r.mesh);
    }
    for (const d of this.decals) {
      d.active = false;
      d.mesh.visible = false;
      this.detachNode(d.mesh);
    }
    for (const kb of this.koBeams) {
      kb.active = false;
      kb.group.visible = false;
      this.detachNode(kb.group);
    }
    for (const lb of this.lightningBolts) {
      lb.active = false;
      lb.group.visible = false;
      this.detachNode(lb.group);
    }
    for (const bl of this.bossLasers) {
      bl.group.visible = false;
      this.detachNode(bl.group);
    }
    for (const arc of this.swingArcs) {
      arc.active = false;
      arc.group.visible = false;
      this.detachNode(arc.group);
    }
    for (const st of this.finisherStars) {
      st.active = false;
      st.sprite.visible = false;
      this.detachNode(st.sprite);
    }
    for (const pop of this.popups) {
      pop.active = false;
      pop.sprite.visible = false;
      this.detachNode(pop.sprite);
    }
    this.seenEventIds.clear();
    this.seenEventOrder.length = 0;
    this.popupThrottle.clear();
    this.popupTextDedupe.clear();
  }

  public dispose(): void {
    this.clear();
    this.streakCrossGeo.dispose();
    this.featherGeo.dispose();
    this.ribbonGeo.dispose();
    this.chipGeo.dispose();
    this.shockwavePlaneGeo.dispose();
    this.decalStreakGeo.dispose();
    this.decalScorchGeo.dispose();
    this.koBeamOuterGeo.dispose();
    this.koBeamCoreGeo.dispose();
    this.koBeamSpineGeo.dispose();
    this.lightningOuterSegGeo.dispose();
    this.lightningCoreSegGeo.dispose();
    this.laserOuterGeo.dispose();
    this.laserCoreGeo.dispose();
    this.laserSpineGeo.dispose();
    this.swingArcGeo.dispose();
    this.swingCoreGeo.dispose();
    this.batArcGeo.dispose();
    this.batCoreGeo.dispose();
    this.trailRibGeo.dispose();
    this.confettiGeo.dispose();
    this.starConfettiGeo.dispose();

    for (const p of this.particles) {
      p.mat.dispose();
      p.spriteMat.dispose();
    }
    for (const fb of this.fireballs) {
      fb.coreMat.dispose();
      fb.haloMat.dispose();
    }
    for (const r of this.rings) r.mat.dispose();
    for (const d of this.decals) d.mat.dispose();
    for (const kb of this.koBeams) {
      kb.outerMat.dispose();
      kb.coreMat.dispose();
      kb.spineMat.dispose();
    }
    for (const lb of this.lightningBolts) {
      lb.outerMat.dispose();
      lb.coreMat.dispose();
    }
    for (const bl of this.bossLasers) {
      bl.outerMat.dispose();
      bl.coreMat.dispose();
      bl.spineMat.dispose();
    }
    for (const arc of this.swingArcs) {
      arc.outerMat.dispose();
      arc.coreMat.dispose();
      arc.edgeGlowMat.dispose();
    }
    for (const st of this.finisherStars) st.mat.dispose();
    for (const pop of this.popups) pop.mat.dispose();
    for (const c of this.confetti) (c.mesh.material as THREE.Material).dispose();

    for (const tex of this.ownedVfxTextures) {
      tex.dispose();
    }
    this.ownedVfxTextures.clear();

    for (const tex of this.textTextureCache.values()) {
      if (!isSharedPbrTexture(tex)) {
        tex.dispose();
      }
    }
    this.textTextureCache.clear();
  }

  private spawnMultiStageExplosion(x: number, y: number, z: number, intensity: number): void {
    // Stage 1: Blinding white-gold flash core
    this.spawnFireball(
      x,
      y + 0.35,
      z,
      0xfffdf0,
      0xffe680,
      0xff9f1c,
      0.35,
      2.35 * intensity,
      0.16,
      0,
      new THREE.Vector3(0, 0.5, 0),
      true,
      0.95
    );

    // Stage 2: 3 staggered expanding fireball lobes
    const lobeOffsets: Array<[number, number, number, number, number]> = [
      [0, 0.38, 0, 0, 0.44],
      [-0.45 * intensity, 0.52, 0.32 * intensity, 0.05, 0.5],
      [0.42 * intensity, 0.48, -0.35 * intensity, 0.1, 0.54],
    ];
    for (const [ox, oy, oz, delay, maxLife] of lobeOffsets) {
      this.spawnFireball(
        x + ox,
        y + oy,
        z + oz,
        0xfff2a6,
        0xff6a00,
        0xb81d13,
        0.48 * intensity,
        (2.05 + Math.random() * 0.45) * intensity,
        maxLife,
        delay,
        new THREE.Vector3(ox * 2.2, 2.4 + Math.random() * 1.4, oz * 2.2),
        false,
        0.92
      );
    }

    // Stage 3: Rising dark smoke ring + central smoke column
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + (i % 2) * 0.14;
      const r = 0.72 * intensity;
      this.spawnSingleParticle({
        x: x + Math.cos(a) * r,
        y: y + 0.42,
        z: z + Math.sin(a) * r,
        vx: Math.cos(a) * (2.6 + Math.random() * 1.1) * intensity,
        vy: 2.6 + Math.random() * 1.2,
        vz: Math.sin(a) * (2.6 + Math.random() * 1.1) * intensity,
        color: i % 2 === 0 ? 0x241e26 : 0x3f3642,
        maxLife: 0.88 + Math.random() * 0.28,
        delay: 0.06 + (i % 3) * 0.02,
        gravity: 2.6,
        drag: 2.1,
        startScale: 1.25 * intensity,
        endScale: 3.2 * intensity,
        baseOpacity: 0.78,
        shape: 'puff',
      });
    }

    // Stage 4: Glowing cooling magma embers & bouncing sparks
    this.spawnMetallicSparkShower(
      x,
      y + 0.42,
      z,
      0,
      0,
      Math.max(-0.2, y - 0.06),
      20,
      0xfff3b0,
      0xff3d00,
      12.4 * intensity
    );

    // Stage 5: Dark/amber ground scorch shockwave rings
    this.spawnRing(x, y + 0.06, z, 0x211414, 0.55, 5.5 * intensity, 0.62, 0.72);
    this.spawnRing(x, y + 0.1, z, 0xff7b00, 0.45, 6.2 * intensity, 0.46, 0.94);
    this.spawnRing(x, y + 0.16, z, 0xffe66d, 0.32, 4.4 * intensity, 0.32, 0.96, 0.02);
  }

  private spawnFireball(
    x: number,
    y: number,
    z: number,
    colorStart: number,
    colorMid: number,
    colorEnd: number,
    startScale: number,
    endScale: number,
    maxLife: number,
    delay: number,
    vel: THREE.Vector3,
    additive: boolean,
    baseOpacity: number
  ): void {
    for (const fb of this.fireballs) {
      if (fb.active) continue;
      fb.active = true;
      fb.life = 0;
      fb.maxLife = maxLife;
      fb.delay = delay;
      fb.startScale = startScale;
      fb.endScale = endScale;
      fb.baseOpacity = baseOpacity;
      fb.colorStart.setHex(colorStart);
      fb.colorMid.setHex(colorMid);
      fb.colorEnd.setHex(colorEnd);
      fb.vel.copy(vel);
      fb.group.position.set(x, y, z);
      fb.coreSprite.scale.set(startScale * 2.15, startScale * 2.15, 1);
      fb.haloSprite.scale.set(startScale * 3.4, startScale * 3.4, 1);
      fb.coreMat.color.copy(fb.colorStart);
      fb.coreMat.opacity = baseOpacity;
      fb.coreMat.rotation = Math.random() * Math.PI * 2;
      const targetBlending = additive ? THREE.AdditiveBlending : THREE.NormalBlending;
      if (fb.coreMat.blending !== targetBlending) {
        fb.coreMat.blending = targetBlending;
        fb.coreMat.needsUpdate = true;
      }
      fb.haloMat.color.copy(fb.colorMid);
      fb.haloMat.opacity = baseOpacity * 0.66;
      fb.haloMat.rotation = Math.random() * Math.PI * 2;
      fb.group.visible = delay <= 0;
      this.attachNode(fb.group);
      break;
    }
  }

  private spawnMetallicSparkShower(
    x: number,
    y: number,
    z: number,
    dirX: number,
    dirZ: number,
    floorY: number,
    count: number,
    hotHex: number,
    coolHex: number,
    speed: number
  ): void {
    const hasDir = dirX !== 0 || dirZ !== 0;
    const baseYaw = hasDir ? Math.atan2(dirZ, dirX) : 0;

    for (let i = 0; i < count; i++) {
      const spread =
        hasDir && i < Math.ceil(count * 0.6)
          ? (Math.random() - 0.5) * 1.4
          : (Math.random() - 0.5) * Math.PI * 2;
      const theta = baseYaw + spread;
      const elev = 0.25 + Math.random() * 0.85;
      const spd = speed * (0.55 + Math.random() * 0.65);
      const isGlint = i % 3 === 0;

      this.spawnSingleParticle({
        x,
        y,
        z,
        vx: Math.cos(theta) * Math.cos(elev) * spd,
        vy: Math.sin(elev) * spd + 1.8,
        vz: Math.sin(theta) * Math.cos(elev) * spd,
        color: hotHex,
        coolColor: coolHex,
        maxLife: 0.46 + Math.random() * 0.26,
        delay: 0,
        gravity: -22,
        drag: 0.85,
        startScale: isGlint ? 0.65 : 0.92 + Math.random() * 0.4,
        endScale: 0.14,
        baseOpacity: 0.96,
        shape: isGlint ? 'spark' : 'streak',
        alignToVel: !isGlint,
        bounceFloorY: floorY,
        bouncesLeft: 2,
        twinkleSpeed: isGlint ? 32 : 0,
      });
    }
  }

  private spawnDirectionalSparks(
    x: number,
    y: number,
    z: number,
    dirX: number,
    dirZ: number,
    count: number,
    colors: number[],
    speed: number,
    maxLife: number
  ): void {
    const hasDir = dirX !== 0 || dirZ !== 0;
    const baseYaw = hasDir ? Math.atan2(dirZ, dirX) : 0;

    for (let i = 0; i < count; i++) {
      const spread = hasDir && i < Math.ceil(count * 0.72) ? (Math.random() - 0.5) * 1.15 : (Math.random() - 0.5) * Math.PI * 2;
      const theta = baseYaw + spread;
      const elev = (Math.random() * 0.75 + 0.05) * Math.PI * 0.45;
      const spd = speed * (0.6 + Math.random() * 0.6);

      this.spawnSingleParticle({
        x,
        y,
        z,
        vx: Math.cos(theta) * Math.cos(elev) * spd,
        vy: Math.sin(elev) * spd + 1.4,
        vz: Math.sin(theta) * Math.cos(elev) * spd,
        color: colors[i % colors.length],
        maxLife: maxLife * (0.75 + Math.random() * 0.45),
        delay: 0,
        gravity: -16,
        drag: 1.4,
        startScale: 0.95 + Math.random() * 0.45,
        endScale: 0.14,
        baseOpacity: 1,
        shape: 'streak',
        alignToVel: true,
      });
    }
  }

  private spawnSpiralAura(x: number, y: number, z: number, count: number, colors: number[]): void {
    for (let i = 0; i < count; i++) {
      const strandOffset = (i % 2) * Math.PI;
      const initialAngle = strandOffset + (i / count) * Math.PI * 2;
      const radius = 0.48 + (i % 3) * 0.14;
      this.spawnSingleParticle({
        x: x + Math.cos(initialAngle) * radius,
        y: y + (i / count) * 0.4,
        z: z + Math.sin(initialAngle) * radius,
        vx: 0,
        vy: 3.1 + Math.random() * 1.1,
        vz: 0,
        color: colors[i % colors.length],
        maxLife: 0.62 + (i % 3) * 0.08,
        delay: (i % 4) * 0.03,
        gravity: 0,
        drag: 0,
        startScale: 0.95,
        endScale: 0.15,
        baseOpacity: 0.96,
        shape: i % 2 === 0 ? 'streak' : 'spark',
        alignToVel: true,
        spiralSpeed: 8.5,
        spiralAngle: initialAngle,
        spiralRadius: radius,
        spiralGrow: 0.65,
        spiralCx: x,
        spiralCz: z,
      });
    }
  }

  private spawnStarBurst(
    x: number,
    y: number,
    z: number,
    count: number,
    colors: number[],
    speed: number,
    maxLife: number,
    scale: number
  ): void {
    let spawned = 0;
    for (const st of this.finisherStars) {
      if (st.active) continue;
      const angle = (spawned / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.3;
      const elev = 0.25 + Math.random() * 0.85;
      const spd = speed * (0.85 + Math.random() * 0.5);

      st.active = true;
      st.life = 0;
      st.maxLife = maxLife + Math.random() * 0.16;
      st.startScale = scale * (0.85 + Math.random() * 0.45);
      st.sprite.position.set(x, y, z);
      const initS = st.startScale * 0.72;
      st.sprite.scale.set(initS, initS, 1);
      st.vel.set(
        Math.cos(angle) * Math.cos(elev) * spd,
        Math.sin(elev) * spd + 1.6,
        Math.sin(angle) * Math.cos(elev) * spd
      );
      st.spinSpeed = (spawned % 2 === 0 ? 1 : -1) * (4.5 + Math.random() * 5.5);
      st.mat.rotation = Math.random() * Math.PI * 2;
      st.mat.color.setHex(colors[spawned % colors.length]);
      st.mat.opacity = 1;
      st.sprite.visible = true;
      this.attachNode(st.sprite);

      spawned += 1;
      if (spawned >= count) break;
    }
  }

  private spawnBurst(
    x: number,
    y: number,
    z: number,
    count: number,
    colors: number[],
    speed: number,
    maxLife: number,
    gravity: number,
    scale = 1,
    shape: ParticleShape = 'spark',
    bounceFloorY: number | null = null
  ): void {
    for (let i = 0; i < count; i++) {
      const theta = Math.random() * Math.PI * 2;
      const elev = (Math.random() * 0.75 + 0.15) * Math.PI * 0.5;
      const spd = speed * (0.45 + Math.random() * 0.65);

      this.spawnSingleParticle({
        x,
        y,
        z,
        vx: Math.cos(theta) * Math.cos(elev) * spd,
        vy: Math.sin(elev) * spd + 1.2,
        vz: Math.sin(theta) * Math.cos(elev) * spd,
        color: colors[i % colors.length],
        maxLife: maxLife * (0.75 + Math.random() * 0.45),
        delay: 0,
        gravity,
        drag: shape === 'feather' || shape === 'ribbon' ? 2.4 : 0,
        startScale: scale * (0.8 + Math.random() * 0.5),
        endScale: shape === 'puff' ? scale * 1.45 : 0.08,
        baseOpacity: shape === 'puff' ? 0.85 : 1,
        shape,
        alignToVel: shape === 'spark' || shape === 'streak',
        bounceFloorY,
        bouncesLeft: bounceFloorY !== null ? 1 : 0,
        twinkleSpeed: shape === 'snowflake' || shape === 'crystal' ? 18 : 0,
      });
    }
  }

  private spawnSingleParticle(opts: {
    x: number;
    y: number;
    z: number;
    vx: number;
    vy: number;
    vz: number;
    color: number;
    coolColor?: number;
    maxLife: number;
    delay: number;
    gravity: number;
    drag: number;
    startScale: number;
    endScale: number;
    baseOpacity: number;
    shape: ParticleShape;
    alignToVel?: boolean;
    bounceFloorY?: number | null;
    bouncesLeft?: number;
    twinkleSpeed?: number;
    spiralSpeed?: number;
    spiralAngle?: number;
    spiralRadius?: number;
    spiralGrow?: number;
    spiralCx?: number;
    spiralCz?: number;
  }): void {
    if (this.activeParticles.length >= this.maxParticles) return;
    const poolLen = this.particles.length;
    let p: ParticleItem | null = null;
    for (let step = 0; step < poolLen; step++) {
      const idx = (this.particleScanCursor + step) % poolLen;
      if (!this.particles[idx].active) {
        p = this.particles[idx];
        this.particleScanCursor = (idx + 1) % poolLen;
        break;
      }
    }
    if (!p) return;
    {
      p.active = true;
      this.activeParticles.push(p);
      p.life = 0;
      p.maxLife = opts.maxLife;
      p.delay = opts.delay;
      p.gravity = opts.gravity;
      p.drag = opts.drag;
      p.startScale = opts.startScale;
      p.endScale = opts.endScale;
      p.baseOpacity = opts.baseOpacity;
      p.bounceFloorY = opts.bounceFloorY ?? null;
      p.bouncesLeft = opts.bouncesLeft ?? 0;
      p.useColorCool = opts.coolColor !== undefined;
      p.colorHot.setHex(opts.color);
      if (opts.coolColor !== undefined) {
        p.colorCool.setHex(opts.coolColor);
      }
      p.twinkleSpeed = opts.twinkleSpeed ?? 0;
      p.spiralSpeed = opts.spiralSpeed ?? 0;
      p.spiralAngle = opts.spiralAngle ?? 0;
      p.spiralRadius = opts.spiralRadius ?? 0;
      p.spiralGrow = opts.spiralGrow ?? 0;
      p.spiralCx = opts.spiralCx ?? opts.x;
      p.spiralCz = opts.spiralCz ?? opts.z;

      p.pos.set(opts.x, opts.y, opts.z);
      p.vel.set(opts.vx, opts.vy, opts.vz);

      const isSpriteShape =
        opts.shape === 'puff' ||
        opts.shape === 'drop' ||
        opts.shape === 'snowflake' ||
        opts.shape === 'crystal' ||
        opts.shape === 'feather';

      if (isSpriteShape) {
        p.useSprite = true;
        p.isStreak = false;
        p.alignToVel = false;
        const lum =
          p.colorHot.r * 0.299 + p.colorHot.g * 0.587 + p.colorHot.b * 0.114;

        let targetTex = this.smokeWispTex;
        let targetBlend: THREE.Blending = THREE.NormalBlending;

        if (opts.shape === 'puff') {
          if (opts.gravity > 0.8 && lum > 0.45) {
            targetTex = this.firePlasmaTex;
            targetBlend = THREE.AdditiveBlending;
            p.spriteScaleMul = 0.62;
            p.fadeInRatio = 0.14;
            p.spin2d = (Math.random() - 0.5) * 2.4;
          } else if (p.twinkleSpeed > 0 || opts.baseOpacity < 0.55) {
            targetTex = this.softGlowTex;
            targetBlend = lum > 0.35 ? THREE.AdditiveBlending : THREE.NormalBlending;
            p.spriteScaleMul = 0.68;
            p.fadeInRatio = 0.18;
            p.spin2d = (Math.random() - 0.5) * 1.2;
          } else {
            targetTex = this.smokeWispTex;
            targetBlend = THREE.NormalBlending;
            p.spriteScaleMul = 0.64;
            p.fadeInRatio = 0.16;
            p.spin2d = (Math.random() - 0.5) * 1.8;
          }
        } else if (opts.shape === 'drop') {
          targetTex = this.splashSprayTex;
          targetBlend = THREE.NormalBlending;
          p.spriteScaleMul = 0.52;
          p.fadeInRatio = 0.08;
          p.spin2d = (Math.random() - 0.5) * 3.0;
        } else if (opts.shape === 'snowflake' || opts.shape === 'crystal') {
          targetTex = this.flareStarTex;
          targetBlend = THREE.AdditiveBlending;
          p.spriteScaleMul = opts.shape === 'crystal' ? 0.58 : 0.54;
          p.fadeInRatio = 0.08;
          p.spin2d = (Math.random() - 0.5) * 4.2;
        } else {
          // 'feather': soft airy wisp plume
          targetTex = this.smokeWispTex;
          targetBlend = THREE.NormalBlending;
          p.spriteScaleMul = 0.58;
          p.fadeInRatio = 0.12;
          p.spin2d = (Math.random() - 0.5) * 3.2;
        }

        if (p.spriteMat.map !== targetTex || p.spriteMat.blending !== targetBlend) {
          p.spriteMat.map = targetTex;
          p.spriteMat.blending = targetBlend;
          p.spriteMat.needsUpdate = true;
        }
        p.spriteMat.color.setHex(opts.color);
        p.spriteMat.opacity = opts.baseOpacity;
        p.spriteMat.rotation = Math.random() * Math.PI * 2;
        p.sprite.position.copy(p.pos);
        const initS = opts.startScale * p.spriteScaleMul;
        p.sprite.scale.set(initS, initS, 1);
        p.mesh.visible = false;
        this.detachNode(p.mesh);
        p.sprite.visible = opts.delay <= 0;
        this.attachNode(p.sprite);
      } else {
        p.useSprite = false;
        const isStreak = opts.shape === 'spark' || opts.shape === 'streak';
        p.isStreak = isStreak;
        p.alignToVel = isStreak ? true : Boolean(opts.alignToVel);
        p.fadeInRatio = 0.06;

        p.mesh.geometry = isStreak
          ? this.streakCrossGeo
          : opts.shape === 'chip'
          ? this.chipGeo
          : this.ribbonGeo;

        const targetTex = isStreak ? this.sparkStreakTex : this.arcTrailTex;
        const targetBlend: THREE.Blending = isStreak
          ? THREE.AdditiveBlending
          : THREE.NormalBlending;
        if (p.mat.map !== targetTex || p.mat.blending !== targetBlend) {
          p.mat.map = targetTex;
          p.mat.blending = targetBlend;
          p.mat.needsUpdate = true;
        }

        p.mesh.position.copy(p.pos);
        if (isStreak) {
          const stretch = THREE.MathUtils.clamp(0.75 + p.vel.length() * 0.095, 0.75, 2.35);
          p.mesh.scale.set(opts.startScale, opts.startScale, opts.startScale * stretch);
        } else {
          p.mesh.scale.setScalar(opts.startScale);
        }
        p.rotSpeed.set(
          (Math.random() - 0.5) * 14,
          (Math.random() - 0.5) * 14,
          (Math.random() - 0.5) * 14
        );
        if (p.alignToVel && p.vel.lengthSq() > 0.02) {
          p.mesh.lookAt(opts.x + opts.vx, opts.y + opts.vy, opts.z + opts.vz);
        } else {
          p.mesh.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, 0);
        }
        p.mat.color.setHex(opts.color);
        p.mat.opacity = opts.baseOpacity;
        p.sprite.visible = false;
        this.detachNode(p.sprite);
        p.mesh.visible = opts.delay <= 0;
        this.attachNode(p.mesh);
      }
    }
  }

  private spawnRing(
    x: number,
    y: number,
    z: number,
    color: number,
    startScale: number,
    endScale: number,
    maxLife: number,
    baseOpacity = 0.88,
    delay = 0,
    tiltX = 0,
    yaw = 0,
    riseSpeed = 0
  ): void {
    for (const r of this.rings) {
      if (r.active) continue;
      r.active = true;
      r.life = 0;
      r.maxLife = maxLife;
      r.delay = delay;
      r.startScale = startScale;
      r.endScale = endScale;
      r.baseOpacity = baseOpacity;
      r.riseSpeed = riseSpeed;
      r.mesh.geometry = this.shockwavePlaneGeo;
      r.mesh.position.set(x, y, z);
      r.mesh.rotation.set(tiltX, yaw, 0);
      r.mesh.scale.setScalar(startScale);
      this.ringTintTemp.setHex(color);
      const lum =
        this.ringTintTemp.r * 0.299 +
        this.ringTintTemp.g * 0.587 +
        this.ringTintTemp.b * 0.114;
      const targetBlending = lum < 0.22 ? THREE.NormalBlending : THREE.AdditiveBlending;
      if (r.mat.map !== this.shockwaveTex || r.mat.blending !== targetBlending) {
        r.mat.map = this.shockwaveTex;
        r.mat.blending = targetBlending;
        r.mat.needsUpdate = true;
      }
      r.mat.color.copy(this.ringTintTemp);
      r.mat.opacity = baseOpacity;
      r.mesh.visible = delay <= 0;
      this.attachNode(r.mesh);
      break;
    }
  }

  private spawnPopup(
    x: number,
    y: number,
    z: number,
    text: string,
    color: string,
    priority: boolean,
    options?: {
      baseScale?: number;
      velY?: number;
      maxLife?: number;
      jitter?: number;
      yOffset?: number;
      dedupeActorId?: string;
      skipDedupe?: boolean;
    }
  ): void {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    // 120ms per-fighter/location+text dedupe prevents stacked identical popups (e.g. TRÙM ĐẬP!, CHÓI MẮT!, GIẬT ĐIỆN!)
    if (!options?.skipDedupe) {
      const dedupeScope =
        options?.dedupeActorId && options.dedupeActorId.length > 0
          ? options.dedupeActorId
          : `${Math.round(x * 0.35)}:${Math.round(z * 0.35)}`;
      const textKey = `${dedupeScope}|${text}`;
      const lastSameAt = this.popupTextDedupe.get(textKey) ?? -Infinity;
      if (now - lastSameAt < 120) {
        return;
      }
      this.popupTextDedupe.set(textKey, now);
      if (this.popupTextDedupe.size > 96) {
        for (const [k, ts] of this.popupTextDedupe.entries()) {
          if (now - ts > 500) this.popupTextDedupe.delete(k);
        }
      }
    }

    const cellKey = `${Math.round(x * 0.8)}:${Math.round(z * 0.8)}`;
    const lastAt = this.popupThrottle.get(cellKey) ?? -Infinity;
    const hasVisualOpts =
      options !== undefined &&
      (options.baseScale !== undefined ||
        options.velY !== undefined ||
        options.maxLife !== undefined ||
        options.jitter !== undefined ||
        options.yOffset !== undefined);
    if (!priority && !hasVisualOpts && now - lastAt < 110) {
      return;
    }
    this.popupThrottle.set(cellKey, now);

    const jitter = options?.jitter ?? 0.75;
    const yOffset = options?.yOffset ?? (priority ? 0.28 : 0.04);

    for (const pop of this.popups) {
      if (pop.active) continue;
      const tex = this.getOrCreateTextTexture(text, color);
      pop.mat.map = tex;
      pop.mat.opacity = 1;
      pop.mat.rotation = 0;
      pop.mat.needsUpdate = true;
      pop.active = true;
      pop.life = 0;
      pop.maxLife = options?.maxLife ?? (priority ? 0.95 : 0.82);
      pop.velY = options?.velY ?? (priority ? 1.72 : 1.45);
      pop.baseScale = options?.baseScale ?? (text.length > 7 ? 3.05 : 2.52);
      pop.tilt = (Math.random() - 0.5) * (hasVisualOpts ? 0.05 : priority ? 0.16 : 0.08);
      pop.isPriority = priority;
      pop.sprite.position.set(
        x + (Math.random() - 0.5) * jitter,
        y + yOffset,
        z + (Math.random() - 0.5) * jitter
      );
      pop.sprite.scale.set(0.01, 0.01, 1);
      pop.sprite.visible = true;
      this.attachNode(pop.sprite);
      break;
    }
  }

  private getOrCreateTextTexture(text: string, color: string): THREE.CanvasTexture {
    const key = `${text}|${color}`;
    const existing = this.textTextureCache.get(key);
    if (existing) return existing;

    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 224;
    const ctx = canvas.getContext('2d')!;
    const cx = canvas.width * 0.5;
    const cy = canvas.height * 0.5;

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // 1. Expressive comic starburst backing aura
    ctx.save();
    ctx.translate(cx, cy);
    const burstGrad = ctx.createRadialGradient(0, 0, 18, 0, 0, 210);
    burstGrad.addColorStop(0, 'rgba(30, 19, 52, 0.82)');
    burstGrad.addColorStop(0.7, 'rgba(20, 14, 38, 0.54)');
    burstGrad.addColorStop(1, 'rgba(20, 14, 38, 0)');
    ctx.fillStyle = burstGrad;
    ctx.strokeStyle = color;
    ctx.lineWidth = 4;
    ctx.beginPath();
    const spikes = 14;
    for (let i = 0; i < spikes * 2; i++) {
      const r = i % 2 === 0 ? 96 : 62;
      const a = (i / (spikes * 2)) * Math.PI * 2;
      const px = Math.cos(a) * r * 2.25;
      const py = Math.sin(a) * r * 0.98;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 0.45;
    ctx.stroke();

    // 2. Tilted high-contrast action badge pill with bevel gloss highlight
    ctx.globalAlpha = 1;
    ctx.rotate(-0.04);
    const pillW = 404;
    const pillH = 92;
    const rad = 26;
    const drawPill = (w: number, h: number, r: number) => {
      const x0 = -w / 2;
      const y0 = -h / 2;
      ctx.beginPath();
      ctx.moveTo(x0 + r, y0);
      ctx.lineTo(x0 + w - r, y0);
      ctx.quadraticCurveTo(x0 + w, y0, x0 + w, y0 + r);
      ctx.lineTo(x0 + w, y0 + h - r);
      ctx.quadraticCurveTo(x0 + w, y0 + h, x0 + w - r, y0 + h);
      ctx.lineTo(x0 + r, y0 + h);
      ctx.quadraticCurveTo(x0, y0 + h, x0, y0 + h - r);
      ctx.lineTo(x0, y0 + r);
      ctx.quadraticCurveTo(x0, y0, x0 + r, y0);
      ctx.closePath();
    };
    const pillBg = ctx.createLinearGradient(0, -pillH / 2, 0, pillH / 2);
    pillBg.addColorStop(0, 'rgba(34, 24, 62, 0.92)');
    pillBg.addColorStop(1, 'rgba(14, 10, 30, 0.92)');
    drawPill(pillW, pillH, rad);
    ctx.fillStyle = pillBg;
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = color;
    ctx.stroke();

    // Top specular glass gleam on pill
    ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
    drawPill(pillW - 14, pillH * 0.42, rad - 8);
    ctx.fill();
    ctx.restore();

    // 3. Crisp stylized comic badge typography ('Baloo 2', 'Be Vietnam Pro', system-ui, sans-serif)
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-0.04);
    const fontSize = text.length >= 13 ? 44 : text.length >= 10 ? 48 : 54;
    ctx.font = `900 ${fontSize}px "Baloo 2", "Be Vietnam Pro", system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 15;
    ctx.strokeStyle = '#120c22';
    ctx.strokeText(text, 0, 2, 376);

    const textGrad = ctx.createLinearGradient(0, -26, 0, 28);
    textGrad.addColorStop(0, '#ffffff');
    textGrad.addColorStop(0.45, color);
    textGrad.addColorStop(1, color);
    ctx.fillStyle = textGrad;
    ctx.fillText(text, 0, 2, 376);
    ctx.restore();

    const tex = new THREE.CanvasTexture(canvas);
    tex.anisotropy = 4;
    tex.colorSpace = THREE.SRGBColorSpace;
    if (this.textTextureCache.size >= MAX_TEXT_TEXTURE_CACHE) {
      for (const [oldKey, oldTex] of this.textTextureCache.entries()) {
        if (!this.popups.some((p) => p.mat.map === oldTex)) {
          this.textTextureCache.delete(oldKey);
          oldTex.dispose();
          break;
        }
      }
    }
    this.textTextureCache.set(key, tex);
    return tex;
  }

  private resetConfettiPiece(c: ConfettiItem, randomY: boolean): void {
    c.active = true;
    c.mesh.visible = true;
    c.mesh.position.set(
      this.confettiCenter.x + (Math.random() - 0.5) * 12,
      randomY ? Math.random() * 8.5 : this.confettiCenter.y + Math.random() * 3.2,
      this.confettiCenter.z + (Math.random() - 0.5) * 7.5
    );
    c.vel.set(
      (Math.random() - 0.5) * 1.4,
      -(1.55 + Math.random() * 1.65),
      (Math.random() - 0.5) * 1.4
    );
    c.rotVel.set(3 + Math.random() * 5, 3 + Math.random() * 5, 3 + Math.random() * 5);
  }

  private rememberEvent(id: string): void {
    this.seenEventIds.add(id);
    this.seenEventOrder.push(id);
    if (this.seenEventOrder.length > 300) {
      const oldest = this.seenEventOrder.shift();
      if (oldest) this.seenEventIds.delete(oldest);
    }
  }
}
