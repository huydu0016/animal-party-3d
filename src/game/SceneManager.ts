import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { FXAAShader } from 'three/examples/jsm/shaders/FXAAShader.js';
import {
  ANIMAL_IDS,
  DEFAULT_LOADOUT,
  loadoutPrimaryAccessory,
  normalizeAnimalId,
  normalizeLoadout,
} from '../../shared/constants';
import type {
  AccessoryId,
  AccessoryLoadout,
  AnimalId,
  CameraZoomPreset,
  CombatMoveVariant,
  CustomMapDefinition,
  CustomMapTheme,
  FighterSnapshot,
  GameEvent,
  GameSnapshot,
  GraphicsQuality,
  HazardSnapshot,
  MapId,
  MenuStageTheme,
  PlayerInput,
  SkinId,
} from '../../shared/types';
import {
  AnimalMeshFactory,
  type AnimalRig,
  type BossRig,
  type MenuPreviewMove,
} from './AnimalMeshFactory';
import { ArenaRenderer } from './ArenaRenderer';
import {
  animateChristmasProps,
  createCandyCanePost,
  createChristmasTree,
  createChristmasWreath,
  createCozyFireplaceHearth,
  createCozySnowman,
  createFairyLightStrand,
  createGiftBox,
  createGingerbreadHouse,
  createNutcrackerGuard,
  createSnowDriftMound,
} from './ChristmasAssetLibrary';
import { CustomModelLoader } from './CustomModelLoader';
import {
  createSculptedArchway,
  makePbrMaterial,
  tagSharedPbr,
} from './PbrAssetLibrary';
import {
  createFluffyStudioMarqueeSign,
  createStudioCycloramaBackdrop,
  createStudioSpotPool,
  getStudioPrimitiveGeometry,
  getStudioTexture,
  preloadStudioAssets,
} from './StudioAssetLibrary';
import { VfxManager } from './VfxManager';
import {
  WeaponMeshFactory,
  createSoccerBallVisual,
  disposeBallVisual,
  disposeHierarchy,
  updateSoccerBallVisual,
  type BallVisual,
  type WeaponVisual,
} from './WeaponMeshFactory';

type SceneMode = 'menu' | 'match' | 'podium' | 'editor';

const MATCH_BASE_FOV = 41;
const CAMERA_ZOOM_FACTORS: Record<CameraZoomPreset, number> = {
  close: 1.0,
  medium: 1.18,
  wide: 1.36,
};
const CAMERA_ZOOM_ORDER: readonly CameraZoomPreset[] = ['close', 'medium', 'wide'];

interface FighterInterp {
  pos: THREE.Vector3;
  facing: number;
  prevAction: FighterSnapshot['action'];
  prevMoveVariant: CombatMoveVariant | undefined;
  prevSpinY: number;
  spinYVel: number;
  renderSpinY: number;
  lastDustAt: number;
  lastSkateAt: number;
  lastRippleAt: number;
  lastTrailAt: number;
  lastVortexAt: number;
}

export type PodiumEmote = 'wave' | 'laugh' | 'flex' | 'taunt' | 'jump';
export type CinemaCueKind = 'impact' | 'guardBreak' | 'reflect' | 'songPhi' | 'ko' | 'charge';

interface PodiumEntry {
  rig: AnimalRig;
  rank: number;
  fighterId: string;
}

function createCinemaShader() {
  return {
    uniforms: {
      tDiffuse: { value: null },
      uGradeTint: { value: new THREE.Vector3(1.0, 1.0, 1.0) },
      uContrast: { value: 1.04 },
      uSaturation: { value: 1.06 },
      uVignette: { value: 0.2 },
      uDofBlur: { value: 0.36 },
      uSpeedLines: { value: 0.0 },
      uChromatic: { value: 0.0 },
      uFlare: { value: 0.0 },
      uLetterbox: { value: 0.0 },
      uTime: { value: 0.0 },
      uResolution: { value: new THREE.Vector2(1280, 720) },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D tDiffuse;
      uniform vec3 uGradeTint;
      uniform float uContrast;
      uniform float uSaturation;
      uniform float uVignette;
      uniform float uDofBlur;
      uniform float uSpeedLines;
      uniform float uChromatic;
      uniform float uFlare;
      uniform float uLetterbox;
      uniform float uTime;
      uniform vec2 uResolution;
      varying vec2 vUv;

      void main() {
        vec2 d = vUv - vec2(0.5);
        float rad = length(d);

        vec4 baseTex = texture2D(tDiffuse, vUv);
        vec3 color = baseTex.rgb;

        if (uChromatic > 0.004) {
          vec2 chromaOff = d * (uChromatic * 0.012);
          float rCh = texture2D(tDiffuse, clamp(vUv + chromaOff, 0.0, 1.0)).r;
          float bCh = texture2D(tDiffuse, clamp(vUv - chromaOff, 0.0, 1.0)).b;
          color = vec3(rCh, color.g, bCh);
        }

        if (uDofBlur > 0.001) {
          float edgeY = abs(vUv.y - 0.52);
          float blurAmt = smoothstep(0.24, 0.5, edgeY) * uDofBlur;
          if (blurAmt > 0.001) {
            vec2 px = (vec2(1.6, 1.6) / max(uResolution, vec2(1.0))) * (1.0 + blurAmt * 1.8);
            vec3 b = (
              texture2D(tDiffuse, clamp(vUv + vec2(px.x, px.y), 0.0, 1.0)).rgb +
              texture2D(tDiffuse, clamp(vUv + vec2(-px.x, px.y), 0.0, 1.0)).rgb +
              texture2D(tDiffuse, clamp(vUv + vec2(px.x, -px.y), 0.0, 1.0)).rgb +
              texture2D(tDiffuse, clamp(vUv + vec2(-px.x, -px.y), 0.0, 1.0)).rgb
            ) * 0.25;
            color = mix(color, b, blurAmt * 0.52);
          }
        }

        if (uFlare > 0.004) {
          vec2 pxH = vec2(1.0 / max(uResolution.x, 1.0), 0.0);
          vec3 s1 = texture2D(tDiffuse, clamp(vUv + pxH * 6.0, 0.0, 1.0)).rgb;
          vec3 s2 = texture2D(tDiffuse, clamp(vUv - pxH * 6.0, 0.0, 1.0)).rgb;
          vec3 s3 = texture2D(tDiffuse, clamp(vUv + pxH * 14.0, 0.0, 1.0)).rgb;
          vec3 s4 = texture2D(tDiffuse, clamp(vUv - pxH * 14.0, 0.0, 1.0)).rgb;
          float b1 = max(0.0, dot(s1, vec3(0.3, 0.59, 0.11)) - 0.84);
          float b2 = max(0.0, dot(s2, vec3(0.3, 0.59, 0.11)) - 0.84);
          float b3 = max(0.0, dot(s3, vec3(0.3, 0.59, 0.11)) - 0.86);
          float b4 = max(0.0, dot(s4, vec3(0.3, 0.59, 0.11)) - 0.86);
          float flareGlow = (b1 + b2 + (b3 + b4) * 0.7) * uFlare * 0.42;
          color += vec3(0.55, 0.85, 1.0) * flareGlow;
        }

        color *= uGradeTint;
        color = (color - 0.5) * uContrast + 0.5;
        float luma = dot(color, vec3(0.2126, 0.7152, 0.0722));
        color = mix(vec3(luma), color, uSaturation);

        if (uSpeedLines > 0.01) {
          float ang = atan(d.y, d.x);
          float tStep = floor(uTime * 18.0) * 1.73;
          float rayA = abs(sin(ang * 28.0 + tStep));
          float rayB = abs(sin(ang * 17.0 - uTime * 8.5));
          float rayProd = max(0.0, rayA * rayB);
          float raySq = rayProd * rayProd;
          float rays = raySq * raySq * rayProd;
          float edgeMask = smoothstep(0.32, 0.66, rad);
          color = mix(color, vec3(0.96, 0.99, 1.0), clamp(rays * edgeMask * uSpeedLines * 0.42, 0.0, 0.42));
        }

        float vig = 1.0 - smoothstep(0.38, 0.86, rad) * uVignette;
        color = clamp(color * vig, 0.0, 1.0);

        if (uLetterbox > 0.001) {
          float barMask = smoothstep(uLetterbox - 0.004, uLetterbox + 0.004, vUv.y)
            * smoothstep(uLetterbox - 0.004, uLetterbox + 0.004, 1.0 - vUv.y);
          color *= barMask;
        }

        gl_FragColor = vec4(color, baseTex.a);
      }
    `,
  };
}

function shortestAngleDiff(from: number, to: number): number {
  let diff = (to - from) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

const MENU_PREVIEW_DURATIONS: Record<MenuPreviewMove, number> = {
  idle: 0,
  celebrate: 1.5,
  punch_combo: 1.35,
  dropkick: 1.15,
  roundhouse: 0.95,
  sprint: 1.8,
};

export class SceneManager {
  private readonly container: HTMLElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly envRenderTarget: THREE.WebGLRenderTarget;
  private readonly envMapTex: THREE.Texture;
  private composer: EffectComposer | null = null;
  private renderPass: RenderPass | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private outputPass: OutputPass | null = null;
  private cinemaPass: ShaderPass | null = null;
  private fxaaPass: ShaderPass | null = null;
  private composerEnabled = true;
  private graphicsQuality: GraphicsQuality = 'high';
  private readonly shadowCentroid = new THREE.Vector3();
  private readonly sunBaseOffset = new THREE.Vector3(18, 28, 18);
  private speedLinesTarget = 0;
  private speedLinesCurrent = 0;
  private chromaticPulse = 0;
  private flareTarget = 0;
  private flareCurrent = 0;
  private letterboxCurrent = 0;
  private roundIntroTimer = 0;
  private lastIntroRound = -1;
  private fovKick = 0;
  private dutchRoll = 0;
  private podiumFireworkTimer = 0;
  private podiumSpotlights: Array<{ group: THREE.Group; baseRotZ: number; phase: number }> = [];
  private podiumBokeh: THREE.Points | null = null;
  private podiumSnowflakes: THREE.Points | null = null;
  private isReplayMode = false;
  private replayFocusPos: THREE.Vector3 | null = null;

  private readonly sunLight: THREE.DirectionalLight;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly rimLight: THREE.DirectionalLight;
  private readonly fillLight: THREE.DirectionalLight;
  private readonly skyUniforms: {
    topColor: { value: THREE.Color };
    bottomColor: { value: THREE.Color };
    uSunDir: { value: THREE.Vector3 };
    uSunColor: { value: THREE.Color };
    uSunSize: { value: number };
    uCloudAmount: { value: number };
    uCloudColor: { value: THREE.Color };
    uStarAmount: { value: number };
    uNebulaColor: { value: THREE.Color };
    uTime: { value: number };
  };
  private readonly skyDome: THREE.Mesh;

  private readonly animalFactory = new AnimalMeshFactory();
  private readonly weaponFactory = new WeaponMeshFactory();
  private readonly arenaRenderer = new ArenaRenderer();
  private readonly vfx = new VfxManager();
  private readonly customModels = new CustomModelLoader();
  private manifestFinished = false;
  private onAnimalModelReady: ((animal: AnimalId) => void) | null = null;
  private onManifestSettled: (() => void) | null = null;

  private mode: SceneMode = 'menu';
  private elapsedTime = 0;

  // Menu diorama & turntable drag state
  private readonly menuGroup = new THREE.Group();
  private menuTurntable: THREE.Group | null = null;
  private menuClouds: THREE.Group[] = [];
  private menuMotes: THREE.Points | null = null;
  private menuSnowflakes: THREE.Points | null = null;
  private menuGrassTufts: Array<{ group: THREE.Group; phase: number; baseRotZ: number }> = [];
  private menuLanternLight: THREE.PointLight | null = null;
  private menuLanternCoreMat: THREE.MeshStandardMaterial | null = null;
  private menuRig: AnimalRig | null = null;
  private menuAnimalId: AnimalId = 'corgi';
  private menuAccessoryId: AccessoryId = 'none';
  private menuLoadout: AccessoryLoadout = { ...DEFAULT_LOADOUT };
  private menuSkinId: SkinId = 'classic';
  private menuCelebrateTimer = 0;
  private menuPreviewMove: MenuPreviewMove = 'idle';
  private menuPreviewElapsed = 0;
  private menuPreviewDuration = 0;
  private menuPreviewStage = 0;
  private onMenuPreviewEnd: (() => void) | null = null;
  private menuTurntableAngle = -0.2;
  private menuTargetAngle: number | null = null;
  private menuPopScale = 1;
  private menuDragging = false;
  private menuDragPointerId = -1;
  private menuLastPointerX = 0;
  private menuLastPointerY = 0;
  private menuDragVel = 0;
  private menuAutoSpinPause = 0;
  private snowfallEnabled = true;
  private menuStageTheme: MenuStageTheme = 'christmas';
  private menuStudioSpotBeams: Array<{ group: THREE.Group; baseRotZ: number; phase: number }> = [];

  // Free-orbit Photo Mode state
  private photoMode = false;
  private photoYaw = 0;
  private photoPitch = 0.42;
  private photoRadius = 11.5;
  private readonly photoFocus = new THREE.Vector3();
  private cameraZoomPreset: CameraZoomPreset = 'close';
  private matchZoomFactor = 1.0;
  private onCameraZoomChange: ((preset: CameraZoomPreset) => void) | null = null;
  private onCinemaCue: ((cue: { kind: CinemaCueKind; intensity: number }) => void) | null = null;
  private baseModeExposure = 1.06;
  private baseModeRimIntensity = 1.0;

  // Match state
  private readonly matchGroup = new THREE.Group();
  private readonly weatherGroup = new THREE.Group();
  private currentMap: MapId = 'submarine';
  private softParticleTexture: THREE.CanvasTexture | null = null;
  private weatherPrimaryPoints: THREE.Points | null = null;
  private weatherSecondaryPoints: THREE.Points | null = null;
  private weatherLines: THREE.LineSegments | null = null;
  private weatherPrimarySeeds: Float32Array | null = null;
  private weatherSecondarySeeds: Float32Array | null = null;
  private weatherLineSeeds: Float32Array | null = null;
  private weatherRainStrength = 0;
  private readonly actorHintMap = new Map<string, { x: number; y: number; z: number; facing: number }>();
  private readonly attachedTargetTemp = new Map<string, { x: number; y: number; z: number }>();
  private readonly scratchBombUrgency = new Map<string, number>();
  private readonly scratchActiveFighterIds = new Set<string>();
  private readonly scratchActiveWeaponIds = new Set<string>();
  private readonly scratchAlivePoints: THREE.Vector3[] = [];
  private readonly scratchCamCentroid = new THREE.Vector3();
  private readonly scratchCoopAnchor = new THREE.Vector3();
  private currentShadowSpan = 18;
  private lastCustomMapRef: CustomMapDefinition | null | undefined = undefined;
  private readonly fighterRigs = new Map<string, AnimalRig>();
  private readonly fighterInterp = new Map<string, FighterInterp>();
  private readonly weaponVisuals = new Map<string, WeaponVisual>();
  private ballVisual: BallVisual | null = null;
  private bossRig: BossRig | null = null;
  private activeCustomMapKey = '';
  private activeCustomTheme: CustomMapTheme | null = null;

  // Live 3D Map Editor state
  private readonly editorGroup = new THREE.Group();
  private editorGrid: THREE.GridHelper | null = null;
  private editorYaw = -0.55;
  private editorPitch = 0.62;
  private editorRadius = 29.5;
  private editorAutoSpinPause = 0;
  private slowMoTimer = 0;
  private readonly slowMoFocus = new THREE.Vector3(0, 0.5, 0);
  private readonly bossFocusVec = new THREE.Vector3(0, 2.2, 0);
  private shutterFlashTimer = 0;
  private podiumZoomPulse = 0;
  private readonly shutterPlane: THREE.Mesh;
  private latestHazard: HazardSnapshot | null = null;
  private lastSnapshotRef: GameSnapshot | null = null;
  private lastSnapshotTick = -1;
  private lastSnapshotSimDt = 1 / 60;
  private snapshotAge = 0;
  private netIntervalAvg = 1 / 60;
  private netIntervalJitter = 0;
  private shadowFrameCounter = 0;
  private lastMatchFighterCount = 1;
  private vfxPrewarmTimer: number | null = null;

  // Client-side local player prediction for zero-latency online feel
  private prevPredInput: PlayerInput | null = null;
  private pendingPredInputs: Array<{
    seq: number;
    mx: number;
    mz: number;
    sprint: boolean;
    dt: number;
  }> = [];
  private localPredAction: FighterSnapshot['action'] | null = null;
  private localPredTimer = 0;
  private localPredHand: 'left' | 'right' = 'left';
  private localPredMoveVariant: CombatMoveVariant = 0;
  private localPredComboStep: 0 | 1 | 2 | 3 = 0;
  private localPredComboWindow = 0;
  private localPredKickStep: 0 | 1 | 2 = 0;
  private localPredKickWindow = 0;
  private localPredWeaponStep: 0 | 1 | 2 = 0;
  private localPredPunchHold = 0;

  // Dynamic camera, shake & hitstop state
  private readonly camTargetPos = new THREE.Vector3(0, 10.5, 16.5);
  private readonly camTargetLook = new THREE.Vector3(0, 0.5, 0);
  private readonly camCurrentLook = new THREE.Vector3(0, 0.5, 0);
  private readonly camBasePos = new THREE.Vector3(0, 10.5, 16.5);
  private shakeIntensity = 0;
  private hitstopTimer = 0;

  // Podium state
  private readonly podiumGroup = new THREE.Group();
  private podiumEntries: PodiumEntry[] = [];
  private podiumBossRig: BossRig | null = null;
  private podiumBossSnap: GameSnapshot['boss'] = null;
  private podiumEmote: PodiumEmote | null = null;
  private podiumEmoteTimer = 0;
  private podiumEmoteTargetId: string | null = null;

  private disposed = false;

  private readonly onPointerDown = (e: PointerEvent): void => {
    const canOrbit =
      this.mode === 'menu' || this.mode === 'editor' || (this.mode === 'match' && this.photoMode);
    if (!canOrbit || e.button !== 0) return;
    this.menuDragging = true;
    this.menuDragPointerId = e.pointerId;
    this.menuLastPointerX = e.clientX;
    this.menuLastPointerY = e.clientY;
    this.menuDragVel = 0;
    this.menuTargetAngle = null;
    this.renderer.domElement.style.cursor = 'grabbing';
    try {
      this.renderer.domElement.setPointerCapture(e.pointerId);
    } catch {
      // Ignore capture errors on synthetic events
    }
  };

  private readonly onPointerMove = (e: PointerEvent): void => {
    if (!this.menuDragging || e.pointerId !== this.menuDragPointerId) {
      return;
    }
    if (this.mode === 'menu') {
      const dx = e.clientX - this.menuLastPointerX;
      this.menuLastPointerX = e.clientX;
      this.menuLastPointerY = e.clientY;
      const deltaAngle = dx * 0.011;
      this.menuTurntableAngle += deltaAngle;
      this.menuDragVel = THREE.MathUtils.clamp(deltaAngle * 42, -10, 10);
      this.menuAutoSpinPause = 1.1;
    } else if (this.mode === 'editor') {
      const dx = e.clientX - this.menuLastPointerX;
      const dy = e.clientY - this.menuLastPointerY;
      this.menuLastPointerX = e.clientX;
      this.menuLastPointerY = e.clientY;
      this.editorYaw += dx * 0.009;
      this.editorPitch = THREE.MathUtils.clamp(this.editorPitch + dy * 0.007, 0.28, 1.18);
      this.editorAutoSpinPause = 2.4;
    } else if (this.mode === 'match' && this.photoMode) {
      const dx = e.clientX - this.menuLastPointerX;
      const dy = e.clientY - this.menuLastPointerY;
      this.menuLastPointerX = e.clientX;
      this.menuLastPointerY = e.clientY;
      this.photoYaw -= dx * 0.0085;
      this.photoPitch = THREE.MathUtils.clamp(this.photoPitch + dy * 0.007, 0.12, 1.35);
    }
  };

  private readonly onPointerUp = (e: PointerEvent): void => {
    if (!this.menuDragging || e.pointerId !== this.menuDragPointerId) return;
    this.menuDragging = false;
    this.menuDragPointerId = -1;
    this.renderer.domElement.style.cursor =
      this.mode === 'menu' || this.mode === 'editor' || (this.mode === 'match' && this.photoMode)
        ? 'grab'
        : '';
    try {
      if (this.renderer.domElement.hasPointerCapture(e.pointerId)) {
        this.renderer.domElement.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore release errors
    }
  };

  private readonly onWheel = (e: WheelEvent): void => {
    if (this.mode === 'editor' && e.target === this.renderer.domElement) {
      e.preventDefault();
      this.editorRadius = THREE.MathUtils.clamp(
        this.editorRadius + Math.sign(e.deltaY) * 2.2,
        14.0,
        46.0
      );
      this.editorAutoSpinPause = Math.max(this.editorAutoSpinPause, 1.8);
      return;
    }
    if (this.mode === 'match' && this.photoMode) {
      e.preventDefault();
      this.adjustPhotoZoom(Math.sign(e.deltaY) * 1.15);
      return;
    }
    if (this.mode === 'match' && !this.photoMode && e.target === this.renderer.domElement) {
      e.preventDefault();
      const step = Math.sign(e.deltaY) * 0.06;
      if (step !== 0) {
        this.matchZoomFactor = THREE.MathUtils.clamp(this.matchZoomFactor + step, 0.8, 1.4);
        const nextPreset: CameraZoomPreset =
          this.matchZoomFactor <= 1.09
            ? 'close'
            : this.matchZoomFactor <= 1.27
            ? 'medium'
            : 'wide';
        if (nextPreset !== this.cameraZoomPreset) {
          this.cameraZoomPreset = nextPreset;
          this.onCameraZoomChange?.(nextPreset);
        }
      }
    }
  };

  constructor(container: HTMLElement, priorityAnimal?: AnimalId) {
    this.container = container;

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.domElement.style.touchAction = 'none';

    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x88dcff);
    this.scene.fog = new THREE.Fog(0x9ee5ff, 38, 98);

    // Soft studio Image-Based Lighting (RoomEnvironment) for plush sheen & clearcoat highlights
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envRenderTarget = pmrem.fromScene(roomEnv, 0.04);
    this.envMapTex = this.envRenderTarget.texture;
    this.scene.environment = this.envMapTex;
    this.scene.environmentIntensity = 0.42;
    roomEnv.dispose();
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(45, 1, 0.1, 340);

    // Procedural atmospheric sky dome (Rayleigh/Mie horizon + Sun/Moon disc + FBM clouds + stars & nebula)
    this.skyUniforms = {
      topColor: { value: new THREE.Color(0x4eb8ff) },
      bottomColor: { value: new THREE.Color(0xe3f7ff) },
      uSunDir: { value: new THREE.Vector3(0.45, 0.35, -0.82).normalize() },
      uSunColor: { value: new THREE.Color(0xffe6a3) },
      uSunSize: { value: 0.045 },
      uCloudAmount: { value: 0.52 },
      uCloudColor: { value: new THREE.Color(0xffffff) },
      uStarAmount: { value: 0.0 },
      uNebulaColor: { value: new THREE.Color(0x6366f1) },
      uTime: { value: 0.0 },
    };
    const skyMat = new THREE.ShaderMaterial({
      uniforms: this.skyUniforms,
      side: THREE.BackSide,
      depthWrite: false,
      vertexShader: `
        varying vec3 vWorldPosition;
        void main() {
          vec4 worldPosition = modelMatrix * vec4(position, 1.0);
          vWorldPosition = worldPosition.xyz;
          gl_Position = projectionMatrix * viewMatrix * worldPosition;
        }
      `,
      fragmentShader: `
        uniform vec3 topColor;
        uniform vec3 bottomColor;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform float uSunSize;
        uniform float uCloudAmount;
        uniform vec3 uCloudColor;
        uniform float uStarAmount;
        uniform vec3 uNebulaColor;
        uniform float uTime;
        varying vec3 vWorldPosition;

        float skyHash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }

        float skyNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          float a = skyHash(i);
          float b = skyHash(i + vec2(1.0, 0.0));
          float c = skyHash(i + vec2(0.0, 1.0));
          float d = skyHash(i + vec2(1.0, 1.0));
          return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
        }

        float skyFbm(vec2 p) {
          float v = 0.0;
          float a = 0.5;
          for (int i = 0; i < 3; i++) {
            v += a * skyNoise(p);
            p *= 2.07;
            a *= 0.5;
          }
          return v;
        }

        void main() {
          vec3 dir = normalize(vWorldPosition - cameraPosition);
          float t = clamp(dir.y * 0.95 + 0.14, 0.001, 1.0);
          vec3 skyCol = mix(bottomColor, topColor, pow(t, 0.72));

          // Mie warm/cool horizon glow toward sun azimuth
          vec3 sunD = normalize(uSunDir);
          float horizMask = pow(max(0.001, 1.0 - abs(dir.y)), 3.2);
          vec2 hDir = dir.xz + vec2(0.0001);
          vec2 sHoriz = sunD.xz + vec2(0.0001);
          float azAlign = max(0.0, dot(normalize(hDir), normalize(sHoriz)));
          skyCol += uSunColor * horizMask * (0.14 + 0.34 * azAlign);

          // Stars & glowing cosmic nebula curtains
          if (uStarAmount > 0.01 && dir.y > -0.15) {
            float skyUpper = smoothstep(-0.1, 0.32, dir.y) * uStarAmount;
            vec2 nebUv = dir.xz / max(0.25, dir.y + 0.4) * 1.4 + vec2(uTime * 0.012, -uTime * 0.008);
            float nebA = skyFbm(nebUv * 1.3);
            float nebB = skyFbm(nebUv * 2.4 + vec2(4.2, 1.9));
            float nebRibbon = smoothstep(0.45, 0.85, nebA * 0.65 + nebB * 0.45);
            skyCol += uNebulaColor * nebRibbon * 0.42 * skyUpper;

            vec2 starUv = (dir.xz / max(0.25, abs(dir.y) + 0.35)) * 42.0;
            vec2 sCell = floor(starUv);
            vec2 sFrac = fract(starUv) - vec2(0.5);
            float sRnd = skyHash(sCell);
            if (sRnd > 0.962) {
              float dist = length(sFrac);
              float twinkle = 0.55 + 0.45 * sin(uTime * (2.2 + sRnd * 3.0) + sRnd * 40.0);
              float starPt = smoothstep(0.22, 0.02, dist) * twinkle * skyUpper;
              skyCol += mix(vec3(0.85, 0.94, 1.0), uSunColor, 0.28) * starPt * 0.95;
            }
          }

          // Sun / Moon / Corona disc + soft radial Mie halo
          float sunDot = max(0.0, dot(dir, sunD));
          float halo = pow(max(0.0001, sunDot), 12.0) * 0.38;
          float coreEdge = 1.0 - uSunSize * 0.018;
          float disc = smoothstep(coreEdge - 0.004, coreEdge + 0.001, sunDot);
          skyCol += uSunColor * (halo + disc * 0.92);

          // Procedural drifting FBM cumulus clouds above horizon
          if (uCloudAmount > 0.01 && dir.y > 0.01) {
            vec2 cUv = (dir.xz / max(0.18, dir.y + 0.14)) * 0.85 + vec2(uTime * 0.016, uTime * 0.007);
            float cNoise = skyFbm(cUv);
            float cMask = smoothstep(0.46 - uCloudAmount * 0.16, 0.78, cNoise) * smoothstep(0.01, 0.24, dir.y);
            vec3 litCloud = mix(uCloudColor, uSunColor, 0.16 * pow(max(0.0001, sunDot), 3.0));
            skyCol = mix(skyCol, litCloud, cMask * 0.55 * uCloudAmount);
          }

          gl_FragColor = vec4(skyCol, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });
    this.skyDome = new THREE.Mesh(new THREE.SphereGeometry(180, 24, 16), skyMat);
    this.scene.add(this.skyDome);

    // Pixar-style 3-point plush lighting (warm key sun + sky/ground bounce + velvety peach rim + soft sky fill)
    this.hemiLight = new THREE.HemisphereLight(0xb6ecff, 0xffdca8, 1.0);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff6e6, 2.1);
    this.sunLight.position.set(12, 22, 14);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 1;
    this.sunLight.shadow.camera.far = 78;
    this.sunLight.shadow.camera.left = -18;
    this.sunLight.shadow.camera.right = 18;
    this.sunLight.shadow.camera.top = 18;
    this.sunLight.shadow.camera.bottom = -18;
    this.sunLight.shadow.bias = -0.0004;
    this.sunLight.shadow.normalBias = 0.025;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.rimLight = new THREE.DirectionalLight(0xffe2c6, 1.16);
    this.rimLight.position.set(-10, 8.5, -11);
    this.scene.add(this.rimLight);

    this.fillLight = new THREE.DirectionalLight(0xdbeeff, 0.44);
    this.fillLight.position.set(-12, 4.5, 10);
    this.scene.add(this.fillLight);

    // Root mode containers
    this.shutterPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(4, 4),
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        depthTest: false,
        depthWrite: false,
      })
    );
    this.shutterPlane.position.set(0, 0, -0.5);
    this.shutterPlane.renderOrder = 999;
    this.shutterPlane.visible = false;
    this.camera.add(this.shutterPlane);
    this.scene.add(this.camera);

    this.editorGroup.visible = false;
    this.matchGroup.add(this.arenaRenderer.root, this.weatherGroup, this.editorGroup);
    this.scene.add(this.menuGroup, this.matchGroup, this.podiumGroup, this.vfx.root);

    const canvas = this.renderer.domElement;
    canvas.addEventListener('pointerdown', this.onPointerDown);
    canvas.addEventListener('wheel', this.onWheel, { passive: false });
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerUp);

    const initialPriority = priorityAnimal ? normalizeAnimalId(priorityAnimal) : undefined;
    void this.customModels
      .initFromManifest(
        (loadedAnimal: AnimalId) => this.handleManifestAnimalLoaded(loadedAnimal),
        initialPriority
      )
      .finally(() => {
        if (this.disposed) return;
        this.manifestFinished = true;
        this.onManifestSettled?.();
      });

    void preloadStudioAssets(() => {
      if (this.disposed) return;
      const onStudioStage =
        (this.mode === 'menu' && this.menuStageTheme === 'studio') ||
        (this.mode === 'match' && this.currentMap === 'studio');
      if (onStudioStage) {
        this.scene.environment = this.graphicsQuality === 'smooth' ? null : this.envMapTex;
      }
      this.arenaRenderer.invalidateStudioEnvCache();
      if (this.mode === 'menu' && this.menuStageTheme === 'studio') {
        const savedAngle = this.menuTurntableAngle;
        this.clearMenuState();
        this.buildMenuDiorama();
        this.menuTurntableAngle = savedAngle;
        if (this.menuTurntable) {
          this.menuTurntable.rotation.y = savedAngle;
        }
        this.setMenuAnimal(
          this.menuAnimalId,
          false,
          this.menuAccessoryId,
          this.menuLoadout,
          this.menuSkinId
        );
        this.menuTargetAngle = null;
        this.menuPopScale = 1;
        if (this.menuRig) {
          this.menuRig.root.scale.setScalar(1);
        }
        this.applyEnvironmentForKey('menu_studio');
      } else if (this.mode === 'match' && this.currentMap === 'studio') {
        this.arenaRenderer.buildMap('studio', null);
        this.applyEnvironmentForKey('studio');
        this.arenaRenderer.setLightingQuality(this.graphicsQuality);
      }
    });

    try {
      const composerTarget = new THREE.WebGLRenderTarget(1, 1, {
        type: THREE.HalfFloatType,
        depthBuffer: true,
      });
      this.composer = new EffectComposer(this.renderer, composerTarget);
      this.renderPass = new RenderPass(this.scene, this.camera);
      this.bloomPass = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.16, 0.28, 1.48);
      this.outputPass = new OutputPass();
      this.cinemaPass = new ShaderPass(createCinemaShader());
      this.cinemaPass.enabled = false;
      this.fxaaPass = new ShaderPass(FXAAShader);
      this.composer.addPass(this.renderPass);
      this.composer.addPass(this.bloomPass);
      this.composer.addPass(this.outputPass);
      this.composer.addPass(this.cinemaPass);
      this.composer.addPass(this.fxaaPass);
    } catch {
      this.composer = null;
      this.composerEnabled = false;
    }

    this.applyEnvironmentForKey('menu');
    this.applyCinemaGrading('menu');
    this.applySkyTheme('menu');
    this.arenaRenderer.setLightingQuality(this.graphicsQuality);
    this.vfx.setQuality(this.graphicsQuality);
    this.customModels.setQualityProfile(this.graphicsQuality, 1, true);
    this.resize();
    this.vfxPrewarmTimer = window.setTimeout(() => {
      this.vfxPrewarmTimer = null;
      if (!this.disposed) {
        this.vfx.prewarmCommonPopups();
      }
    }, 450);
  }

  public getRendererGpuName(): string {
    try {
      const gl = this.renderer.getContext();
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      if (dbg) {
        const name = gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL);
        if (typeof name === 'string') return name;
      }
      const fallback = gl.getParameter(gl.RENDERER);
      return typeof fallback === 'string' ? fallback : '';
    } catch {
      return '';
    }
  }

  private resolvePixelRatio(quality: GraphicsQuality, mode: SceneMode): number {
    if (quality === 'smooth') return 1;
    const rawDpr = window.devicePixelRatio || 1;
    if (quality === 'ultra') {
      const cap = mode === 'match' ? 1.25 : 1.5;
      return Math.min(rawDpr, cap);
    }
    const isHighResViewport =
      typeof window !== 'undefined' && window.innerWidth * window.innerHeight > 1920 * 1080;
    const cap = mode === 'match' && isHighResViewport ? 1.0 : 1.25;
    return Math.min(rawDpr, cap);
  }

  public setGraphicsQuality(quality: GraphicsQuality): void {
    this.graphicsQuality = quality;
    const isHighOrUltra = quality !== 'smooth';
    const isUltra = quality === 'ultra';
    this.vfx.setQuality(quality);
    this.customModels.setQualityProfile(
      quality,
      this.mode === 'menu' ? 1 : this.lastMatchFighterCount,
      this.mode === 'menu'
    );

    if (isHighOrUltra) {
      this.renderer.setPixelRatio(this.resolvePixelRatio(quality, this.mode));
      this.renderer.shadowMap.enabled = true;
      this.sunLight.castShadow = true;
      const targetShadowSize = isUltra ? 2048 : 1024;
      if (this.sunLight.shadow.mapSize.x !== targetShadowSize) {
        this.sunLight.shadow.mapSize.set(targetShadowSize, targetShadowSize);
        this.sunLight.shadow.map?.dispose();
        this.sunLight.shadow.map = null;
      }
      const throttleShadows = !isUltra && this.mode === 'match' && this.lastMatchFighterCount > 6;
      this.renderer.shadowMap.autoUpdate = !throttleShadows;
      this.renderer.shadowMap.needsUpdate = true;
      const envKey =
        this.mode === 'match'
          ? this.currentMap === 'custom'
            ? this.resolveCustomThemeMap(this.activeCustomTheme)
            : this.currentMap
          : this.mode === 'editor'
          ? this.resolveCustomThemeMap(this.activeCustomTheme)
          : this.mode === 'menu'
          ? this.resolveMenuEnvKey()
          : this.mode;
      this.applyEnvironmentForKey(envKey);
    } else {
      this.renderer.setPixelRatio(1);
      this.renderer.shadowMap.enabled = false;
      this.renderer.shadowMap.autoUpdate = false;
      this.sunLight.castShadow = false;
      this.scene.environment = null;
    }
    if (this.cinemaPass) {
      this.cinemaPass.enabled = isUltra;
    }
    if (this.fxaaPass) {
      this.fxaaPass.enabled = isUltra;
    }
    this.weatherGroup.visible = isHighOrUltra;
    this.applySnowVisibility();
    this.applyQualityLightingBoost();
    this.arenaRenderer.setLightingQuality(quality);
    if (this.menuLanternLight) {
      this.menuLanternLight.visible = isHighOrUltra;
      this.menuLanternLight.intensity = isHighOrUltra ? 1.15 : 0;
    }
    this.resize();
  }

  public getGraphicsQuality(): GraphicsQuality {
    return this.graphicsQuality;
  }

  public setModeMenu(
    animal: AnimalId,
    accessory?: AccessoryId,
    loadout?: AccessoryLoadout,
    skin?: SkinId
  ): void {
    this.clearMatchState();
    this.clearPodiumState();
    this.clearEditorState();
    this.vfx.clear();
    this.vfx.setMap('menu');

    this.mode = 'menu';
    this.menuDragging = false;
    this.menuDragPointerId = -1;
    this.menuGroup.visible = true;
    this.matchGroup.visible = false;
    this.podiumGroup.visible = false;
    this.renderer.domElement.style.cursor = 'grab';
    this.lastMatchFighterCount = 1;
    this.customModels.setQualityProfile(this.graphicsQuality, 1, true);
    if (this.graphicsQuality !== 'smooth') {
      this.renderer.shadowMap.autoUpdate = true;
      this.renderer.setPixelRatio(this.resolvePixelRatio(this.graphicsQuality, 'menu'));
      this.resize();
    }

    if (loadout !== undefined) {
      this.menuLoadout = normalizeLoadout(loadout);
      this.menuAccessoryId = loadoutPrimaryAccessory(this.menuLoadout);
    } else if (accessory !== undefined) {
      this.menuAccessoryId = accessory;
      this.menuLoadout = normalizeLoadout(undefined, accessory);
    }
    if (skin !== undefined) {
      this.menuSkinId = skin;
    }

    const menuEnvKey = this.resolveMenuEnvKey();
    this.applyLightingForMode('menu');
    this.applyEnvironmentForKey(menuEnvKey);
    this.applyCinemaGrading(menuEnvKey);
    this.arenaRenderer.setLightingQuality(this.graphicsQuality);
    if (this.menuStageTheme === 'studio') {
      this.applySkyPalette(0x0b1226, 0x1e2c4f, 0x121b33, 38, 98);
    } else {
      this.applySkyPalette(0x1e3a6e, 0xffc994, 0x8f9ec4, 38, 98);
    }
    this.applySkyTheme(menuEnvKey);
    this.fovKick = 0;
    this.dutchRoll = 0;
    this.chromaticPulse = 0;
    this.flareTarget = 0.28;
    this.flareCurrent = 0.28;
    this.letterboxCurrent = 0;

    if (!this.menuTurntable) {
      this.buildMenuDiorama();
    }

    this.menuTurntableAngle = -0.2;
    this.menuTargetAngle = null;
    this.menuDragVel = 0;
    this.menuAutoSpinPause = 2.4;
    if (this.menuTurntable) {
      this.menuTurntable.rotation.y = this.menuTurntableAngle;
    }

    this.setMenuAnimal(
      normalizeAnimalId(animal),
      false,
      this.menuAccessoryId,
      this.menuLoadout,
      this.menuSkinId
    );
    this.menuCelebrateTimer = 0;
    this.menuPreviewMove = 'idle';
    this.menuPreviewElapsed = 0;
    this.menuPreviewDuration = 0;
    this.menuPreviewStage = 0;
    this.menuTargetAngle = null;
    this.menuPopScale = 1;
    if (this.menuRig) {
      this.menuRig.root.scale.setScalar(1);
    }
    this.snapMenuCamera();
  }

  public setOnMenuPreviewEnd(cb: (() => void) | null): void {
    this.onMenuPreviewEnd = cb;
  }

  public triggerMenuPreviewMove(move: MenuPreviewMove): number {
    if (this.mode !== 'menu' || !this.menuRig) return 0;
    if (move === 'idle') {
      this.menuPreviewMove = 'idle';
      this.menuPreviewElapsed = 0;
      this.menuPreviewDuration = 0;
      this.menuPreviewStage = 0;
      this.menuCelebrateTimer = 0;
      return 0;
    }

    const duration = MENU_PREVIEW_DURATIONS[move];
    this.menuPreviewMove = move;
    this.menuPreviewElapsed = 0;
    this.menuPreviewDuration = duration;
    this.menuPreviewStage = 0;
    this.menuCelebrateTimer = move === 'celebrate' ? duration : 0;
    this.menuTargetAngle = null;
    this.menuDragVel = 0;
    this.menuAutoSpinPause = Math.max(this.menuAutoSpinPause, duration + 1.4);

    if (move === 'celebrate') {
      const yaw = this.menuTurntable ? this.menuTurntable.rotation.y : this.menuTurntableAngle;
      this.vfx.spawnCombatMoveShowcase(0, 0.52, 0, yaw, 'celebrate');
    }
    return duration;
  }

  public setMenuAnimal(
    animal: AnimalId,
    celebrate = false,
    accessory?: AccessoryId,
    loadout?: AccessoryLoadout,
    skin?: SkinId
  ): void {
    const safeAnimal = normalizeAnimalId(animal);
    if (loadout !== undefined) {
      this.menuLoadout = normalizeLoadout(loadout);
      this.menuAccessoryId = loadoutPrimaryAccessory(this.menuLoadout);
    } else if (accessory !== undefined) {
      this.menuAccessoryId = accessory;
      this.menuLoadout = normalizeLoadout(undefined, accessory);
    }
    if (skin !== undefined) {
      this.menuSkinId = skin;
    }

    const changed = !this.menuRig || this.menuAnimalId !== safeAnimal;
    this.menuAnimalId = safeAnimal;

    if (changed) {
      if (this.menuRig && this.menuTurntable) {
        this.menuTurntable.remove(this.menuRig.root);
        this.animalFactory.disposeRig(this.menuRig);
        this.menuRig = null;
      }
      const rig = this.animalFactory.createRig(
        'menu-preview',
        safeAnimal,
        '',
        '#ffd13b',
        false,
        this.menuAccessoryId,
        this.customModels,
        this.menuLoadout
      );
      this.animalFactory.setRigSkin(rig, this.menuSkinId);
      rig.root.position.set(0, 0.55, 0);
      this.menuTurntable?.add(rig.root);
      this.menuRig = rig;
      this.menuPopScale = rig.hasCustomModel ? 0.72 : 1;
      if (!this.menuDragging) {
        this.menuTargetAngle = -0.2;
        this.menuDragVel = 0;
        this.menuAutoSpinPause = 2.6;
      }
    } else if (this.menuRig) {
      this.animalFactory.setRigLoadout(this.menuRig, this.menuLoadout);
      this.animalFactory.setRigSkin(this.menuRig, this.menuSkinId);
    }

    if (celebrate) {
      this.menuCelebrateTimer = 1.15;
      this.menuPreviewMove = 'idle';
      this.menuPreviewElapsed = 0;
      this.menuPreviewDuration = 0;
      this.menuPreviewStage = 0;
      if (!this.menuDragging) {
        this.menuTargetAngle = -0.2;
        this.menuDragVel = 0;
        this.menuAutoSpinPause = Math.max(this.menuAutoSpinPause, 2.6);
      }
    } else if (changed) {
      this.menuCelebrateTimer = 0;
      this.menuPreviewMove = 'idle';
      this.menuPreviewElapsed = 0;
      this.menuPreviewDuration = 0;
      this.menuPreviewStage = 0;
    }
  }

  public setMenuSkin(skin: SkinId): void {
    const changed = this.menuSkinId !== skin;
    this.menuSkinId = skin;
    if (this.menuRig) {
      this.animalFactory.setRigSkin(this.menuRig, skin);
      if (changed) {
        this.menuPopScale = 0.9;
        this.menuCelebrateTimer = Math.max(this.menuCelebrateTimer, 0.55);
      }
    }
  }

  public setMenuLoadout(loadout: AccessoryLoadout): void {
    const next = normalizeLoadout(loadout);
    const changed =
      this.menuLoadout.head !== next.head ||
      this.menuLoadout.eyes !== next.eyes ||
      this.menuLoadout.back !== next.back;
    this.menuLoadout = next;
    this.menuAccessoryId = loadoutPrimaryAccessory(next);
    if (this.menuRig) {
      this.animalFactory.setRigLoadout(this.menuRig, next);
      if (changed) {
        this.menuPopScale = 0.88;
        this.menuCelebrateTimer = Math.max(this.menuCelebrateTimer, 0.65);
        if (!this.menuDragging) {
          this.menuTargetAngle = -0.2;
          this.menuDragVel = 0;
          this.menuAutoSpinPause = Math.max(this.menuAutoSpinPause, 2.6);
        }
      }
    }
  }

  public setMenuAccessory(accessory: AccessoryId): void {
    this.setMenuLoadout(normalizeLoadout(undefined, accessory));
  }

  public async loadCustomAnimalGlb(animal: AnimalId, file: File): Promise<boolean> {
    const safeAnimal = normalizeAnimalId(animal);
    const ok = await this.customModels.loadFromFile(safeAnimal, file);
    if (!ok || this.disposed) return false;
    this.refreshAnimalRigs(safeAnimal);
    if (this.mode === 'menu' && this.menuAnimalId === safeAnimal) {
      this.menuPopScale = 0.76;
      this.menuCelebrateTimer = 0.65;
    }
    return true;
  }

  public clearCustomAnimalGlb(animal: AnimalId): void {
    const safeAnimal = normalizeAnimalId(animal);
    this.customModels.clearCustomModel(safeAnimal);
    this.refreshAnimalRigs(safeAnimal);
    if (this.mode === 'menu' && this.menuAnimalId === safeAnimal) {
      this.menuPopScale = 0.84;
    }
  }

  public hasAnimalModel(animal: AnimalId): boolean {
    return this.customModels.hasModel(normalizeAnimalId(animal));
  }

  public hasUserAnimalGlbOverride(animal: AnimalId): boolean {
    return this.customModels.hasUserOverride(normalizeAnimalId(animal));
  }

  public hasCustomAnimalGlb(animal: AnimalId): boolean {
    return this.hasUserAnimalGlbOverride(animal);
  }

  public isManifestSettled(): boolean {
    return this.manifestFinished;
  }

  public setOnAnimalModelReady(
    cb: ((animal: AnimalId) => void) | null,
    onSettled?: (() => void) | null
  ): void {
    this.onAnimalModelReady = cb;
    this.onManifestSettled = onSettled ?? null;
    if (this.disposed) return;
    if (cb) {
      for (const id of ANIMAL_IDS) {
        if (this.customModels.hasModel(id)) {
          cb(id);
        }
      }
    }
    if (this.manifestFinished && onSettled) {
      onSettled();
    }
  }

  public setModeMatch(map: MapId, customMap?: CustomMapDefinition | null): void {
    this.clearMenuState();
    this.clearPodiumState();
    this.clearEditorState();
    this.clearMatchState();
    this.vfx.clear();

    this.mode = 'match';
    this.currentMap = map;
    this.vfx.setMap(map);
    this.menuGroup.visible = false;
    this.matchGroup.visible = true;
    this.podiumGroup.visible = false;
    this.menuDragging = false;
    this.renderer.domElement.style.cursor = '';

    if (this.graphicsQuality !== 'smooth') {
      this.renderer.shadowMap.autoUpdate = true;
      this.renderer.setPixelRatio(this.resolvePixelRatio(this.graphicsQuality, 'match'));
      this.resize();
    }

    if (this.camera.fov !== MATCH_BASE_FOV) {
      this.camera.fov = MATCH_BASE_FOV;
      this.camera.updateProjectionMatrix();
    }

    const customTheme = map === 'custom' ? customMap?.theme ?? 'ocean' : null;
    this.activeCustomTheme = customTheme;
    this.activeCustomMapKey = map === 'custom' ? JSON.stringify(customMap ?? null) : '';

    this.arenaRenderer.buildMap(map, customMap ?? null);
    this.applyMatchAtmosphere(map, customTheme);
    this.arenaRenderer.setLightingQuality(this.graphicsQuality);
    this.buildWeatherForMap(map === 'custom' ? this.resolveCustomThemeMap(customTheme) : map);

    this.lastIntroRound = 1;
    this.roundIntroTimer = map === 'plaza' ? 0.5 : 1.65;
    this.chromaticPulse = 0;
    this.fovKick = 0;
    this.dutchRoll = 0;
    this.flareTarget = 0;
    this.flareCurrent = 0;
    this.letterboxCurrent = map === 'plaza' ? 0 : 0.088;

    if (map === 'gauntlet') {
      this.camBasePos.set(0, 12.0, 40.0);
      this.camTargetPos.set(0, 7.8, 39.5);
      this.camCurrentLook.set(0, 1.4, 24.0);
    } else if (map === 'sky_tower') {
      this.camBasePos.set(-7.5, 18.0, 25.0);
      this.camTargetPos.set(0, 14.0, 17.5);
      this.camCurrentLook.set(0, 6.5, 0);
    } else {
      this.camBasePos.set(-7.5, 16.5, 24.0);
      this.camTargetPos.set(0, 10.5, 16.0);
      this.camCurrentLook.set(0, 1.6, 0);
    }
    this.camTargetLook.copy(this.camCurrentLook);
    this.camera.position.copy(this.camBasePos);
    this.camera.lookAt(this.camCurrentLook);
  }

  private buildCustomMapGeoKey(customMap: CustomMapDefinition | null | undefined): string {
    if (!customMap) return '';
    return JSON.stringify({ theme: customMap.theme, pieces: customMap.pieces });
  }

  public setModeEditor(customMap: CustomMapDefinition): void {
    const enteringEditor = this.mode !== 'editor';
    const nextTheme = customMap.theme ?? 'ocean';
    const themeChanged = nextTheme !== this.activeCustomTheme;
    const nextKey = this.buildCustomMapGeoKey(customMap);

    if (enteringEditor) {
      this.clearMenuState();
      this.clearPodiumState();
      this.clearMatchState();
      this.vfx.clear();
      this.vfx.setMap('editor');

      this.mode = 'editor';
      this.currentMap = 'custom';
      this.menuGroup.visible = false;
      this.matchGroup.visible = true;
      this.podiumGroup.visible = false;
      this.menuDragging = false;
      this.renderer.domElement.style.cursor = 'grab';
      this.editorYaw = -0.55;
      this.editorPitch = 0.62;
      this.editorRadius = 29.5;
      this.editorAutoSpinPause = 0;

      if (this.graphicsQuality !== 'smooth') {
        this.renderer.shadowMap.autoUpdate = true;
        this.renderer.setPixelRatio(this.resolvePixelRatio(this.graphicsQuality, 'editor'));
        this.resize();
      }
      if (this.camera.fov !== 45) {
        this.camera.fov = 45;
        this.camera.updateProjectionMatrix();
      }
      this.fovKick = 0;
      this.dutchRoll = 0;
      this.chromaticPulse = 0;
      this.flareTarget = 0.15;
      this.flareCurrent = 0.15;
      this.letterboxCurrent = 0;
      this.ensureEditorGrid();
    }

    if (enteringEditor || themeChanged) {
      this.activeCustomTheme = nextTheme;
      this.applyMatchAtmosphere('custom', nextTheme);
      this.arenaRenderer.setLightingQuality(this.graphicsQuality);
      this.buildWeatherForMap(this.resolveCustomThemeMap(nextTheme));
    }

    if (enteringEditor || nextKey !== this.activeCustomMapKey) {
      this.activeCustomMapKey = nextKey;
      this.arenaRenderer.buildMap('custom', customMap);
    }

    if (enteringEditor) {
      this.snapEditorCamera();
    }
  }

  public setModePodium(snapshot: GameSnapshot): void {
    this.clearMenuState();
    this.clearMatchState();
    this.clearEditorState();
    this.clearPodiumState();
    this.vfx.clear();
    this.vfx.setMap('podium');

    this.mode = 'podium';
    this.menuGroup.visible = false;
    this.matchGroup.visible = false;
    this.podiumGroup.visible = true;
    this.menuDragging = false;
    this.renderer.domElement.style.cursor = '';

    const podiumCount = Math.max(1, Math.min(3, snapshot.fighters.length));
    this.lastMatchFighterCount = podiumCount;
    this.customModels.setQualityProfile(this.graphicsQuality, podiumCount, false);
    if (this.graphicsQuality !== 'smooth') {
      this.renderer.shadowMap.autoUpdate = true;
      this.renderer.setPixelRatio(this.resolvePixelRatio(this.graphicsQuality, 'podium'));
      this.resize();
    }

    if (this.camera.fov !== MATCH_BASE_FOV) {
      this.camera.fov = MATCH_BASE_FOV;
      this.camera.updateProjectionMatrix();
    }

    this.fovKick = 0;
    this.dutchRoll = 0;
    this.chromaticPulse = 0;
    this.flareTarget = 0.55;
    this.flareCurrent = 0.55;
    this.letterboxCurrent = 0;

    this.applyLightingForMode('podium');
    this.applyEnvironmentForKey('podium');
    this.applyCinemaGrading('podium');
    this.arenaRenderer.setLightingQuality(this.graphicsQuality);
    this.applySkyPalette(0x20295c, 0xffd6a6, 0x3b3568, 42, 120);
    this.applySkyTheme('podium');
    this.buildPodiumStage(snapshot);
    this.podiumFireworkTimer = 0.25;
    this.vfx.setConfettiActive(true, new THREE.Vector3(0, 6.4, 0));
    this.snapPodiumCamera();
  }

  public triggerPodiumEmote(emote: PodiumEmote, fighterId?: string | null): void {
    if (this.mode !== 'podium') return;
    this.podiumEmote = emote;
    this.podiumEmoteTimer = emote === 'jump' ? 0.95 : 1.45;
    this.podiumEmoteTargetId = fighterId ?? null;
    const targetEntry =
      (fighterId ? this.podiumEntries.find((e) => e.fighterId === fighterId) : undefined) ??
      this.podiumEntries[0];
    if (targetEntry) {
      const p = targetEntry.rig.root.position;
      this.vfx.spawnFireworkBurst(p.x, p.y + 1.35, p.z + 0.25, emote === 'jump' ? 0x38bdf8 : 0xffd700);
    }
  }

  public setOnCameraZoomChange(cb: ((preset: CameraZoomPreset) => void) | null): void {
    this.onCameraZoomChange = cb;
  }

  public setOnCinemaCue(
    cb: ((cue: { kind: CinemaCueKind; intensity: number }) => void) | null
  ): void {
    this.onCinemaCue = cb;
  }

  public triggerArenaCelebration(colorHex = 0xffd700): void {
    this.arenaRenderer.triggerArenaCelebration(colorHex);
    this.vfx.spawnFireworkBurst(-7.5, 8.2, -5.5, colorHex);
    this.vfx.spawnFireworkBurst(7.5, 8.8, -5.5, 0xff5ca8);
  }

  public triggerMenuGiftBurst(colorHex = 0xffd23f): void {
    if (this.mode !== 'menu') return;
    this.menuPopScale = 0.84;
    this.menuCelebrateTimer = Math.max(this.menuCelebrateTimer, 1.2);
    this.vfx.spawnFireworkBurst(0, 1.5, 0.2, colorHex);
  }

  private resolveMenuEnvKey(): 'menu' | 'menu_studio' {
    return this.menuStageTheme === 'studio' ? 'menu_studio' : 'menu';
  }

  public setMenuStageTheme(theme: MenuStageTheme): void {
    if (this.menuStageTheme === theme) return;
    this.menuStageTheme = theme;
    if (this.mode !== 'menu' || !this.menuTurntable) return;
    const savedAngle = this.menuTurntableAngle;
    this.clearMenuState();
    this.buildMenuDiorama();
    this.menuTurntableAngle = savedAngle;
    if (this.menuTurntable) {
      this.menuTurntable.rotation.y = savedAngle;
    }
    this.setMenuAnimal(
      this.menuAnimalId,
      false,
      this.menuAccessoryId,
      this.menuLoadout,
      this.menuSkinId
    );
    this.menuTargetAngle = null;
    this.menuPopScale = 1;
    if (this.menuRig) {
      this.menuRig.root.scale.setScalar(1);
    }
    const menuEnvKey = this.resolveMenuEnvKey();
    this.applyLightingForMode('menu');
    this.applyEnvironmentForKey(menuEnvKey);
    this.applyCinemaGrading(menuEnvKey);
    if (theme === 'studio') {
      this.applySkyPalette(0x0b1226, 0x1e2c4f, 0x121b33, 38, 98);
    } else {
      this.applySkyPalette(0x1e3a6e, 0xffc994, 0x8f9ec4, 38, 98);
    }
    this.applySkyTheme(menuEnvKey);
  }

  public setSnowfallEnabled(enabled: boolean): void {
    this.snowfallEnabled = Boolean(enabled);
    this.applySnowVisibility();
  }

  private applySnowVisibility(): void {
    if (this.menuSnowflakes) {
      this.menuSnowflakes.visible = this.snowfallEnabled;
    }
    if (this.podiumSnowflakes) {
      this.podiumSnowflakes.visible = this.snowfallEnabled;
    }
    if (this.weatherPrimaryPoints) {
      const resolvedMap =
        this.currentMap === 'custom'
          ? this.resolveCustomThemeMap(this.activeCustomTheme)
          : this.currentMap;
      if (
        resolvedMap === 'plaza' ||
        resolvedMap === 'north_pole' ||
        resolvedMap === 'iceberg' ||
        resolvedMap === 'ice_rink'
      ) {
        this.weatherPrimaryPoints.visible = this.snowfallEnabled;
      }
    }
  }

  public setPhotoMode(enabled: boolean): void {
    const active = Boolean(enabled) && this.mode === 'match';
    if (active === this.photoMode) {
      if (!active) {
        this.renderer.domElement.style.cursor =
          this.mode === 'menu' || this.mode === 'editor' ? 'grab' : '';
      }
      return;
    }
    this.photoMode = active;
    this.menuDragging = false;
    this.menuDragPointerId = -1;
    if (active) {
      this.photoFocus.copy(this.camCurrentLook);
      const offset = this.scratchCamCentroid.copy(this.camera.position).sub(this.photoFocus);
      const radius = THREE.MathUtils.clamp(offset.length(), 4.2, 38.0);
      this.photoRadius = radius;
      this.photoYaw = Math.atan2(offset.x, offset.z);
      this.photoPitch = THREE.MathUtils.clamp(
        Math.asin(THREE.MathUtils.clamp(offset.y / Math.max(0.001, radius), -0.95, 0.95)),
        0.12,
        1.35
      );
      this.renderer.domElement.style.cursor = 'grab';
    } else {
      this.renderer.domElement.style.cursor =
        this.mode === 'menu' || this.mode === 'editor' ? 'grab' : '';
    }
  }

  public isPhotoMode(): boolean {
    return this.mode === 'match' && this.photoMode;
  }

  public adjustPhotoZoom(delta: number): void {
    if (!this.isPhotoMode()) return;
    this.photoRadius = THREE.MathUtils.clamp(this.photoRadius + delta, 4.2, 38.0);
  }

  public setCameraZoomPreset(preset: CameraZoomPreset): void {
    const next: CameraZoomPreset =
      preset === 'medium' || preset === 'wide' ? preset : 'close';
    this.cameraZoomPreset = next;
    this.matchZoomFactor = CAMERA_ZOOM_FACTORS[next];
  }

  public getCameraZoomPreset(): CameraZoomPreset {
    return this.cameraZoomPreset;
  }

  public cycleCameraZoomPreset(): CameraZoomPreset {
    const idx = CAMERA_ZOOM_ORDER.indexOf(this.cameraZoomPreset);
    const next = CAMERA_ZOOM_ORDER[(idx + 1) % CAMERA_ZOOM_ORDER.length];
    this.setCameraZoomPreset(next);
    return next;
  }

  public updateMatch(
    snapshot: GameSnapshot,
    dt: number,
    localPlayerId?: string | null,
    localInput?: PlayerInput | null,
    secondaryPlayerId?: string | null
  ): void {
    if (this.mode !== 'match' || this.photoMode) return;

    if (snapshot.map === 'custom' && snapshot.customMap !== this.lastCustomMapRef) {
      this.lastCustomMapRef = snapshot.customMap;
      const nextKey = this.buildCustomMapGeoKey(snapshot.customMap);
      if (nextKey !== this.activeCustomMapKey) {
        this.activeCustomMapKey = nextKey;
        const theme = snapshot.customMap?.theme ?? 'ocean';
        this.activeCustomTheme = theme;
        this.arenaRenderer.buildMap('custom', snapshot.customMap ?? null);
        this.applyMatchAtmosphere('custom', theme);
        this.arenaRenderer.setLightingQuality(this.graphicsQuality);
        this.buildWeatherForMap(this.resolveCustomThemeMap(theme));
      }
    }

    this.latestHazard = snapshot.hazard;
    const fighterCount = snapshot.fighters.length;
    this.lastMatchFighterCount = fighterCount;
    this.customModels.setQualityProfile(this.graphicsQuality, fighterCount, false);
    if (this.graphicsQuality === 'high' && this.renderer.shadowMap.enabled) {
      if (fighterCount > 6) {
        this.renderer.shadowMap.autoUpdate = false;
        this.shadowFrameCounter = (this.shadowFrameCounter + 1) & 1;
        if (this.shadowFrameCounter === 0) {
          this.renderer.shadowMap.needsUpdate = true;
        }
      } else if (!this.renderer.shadowMap.autoUpdate) {
        this.renderer.shadowMap.autoUpdate = true;
        this.renderer.shadowMap.needsUpdate = true;
      }
    }

    const isNewSnapshot = snapshot !== this.lastSnapshotRef;
    if (isNewSnapshot) {
      const arrivalDt = Math.max(1 / 240, Math.min(0.25, this.snapshotAge + dt));
      this.netIntervalAvg = this.netIntervalAvg * 0.85 + arrivalDt * 0.15;
      this.netIntervalJitter =
        this.netIntervalJitter * 0.8 + Math.abs(arrivalDt - this.netIntervalAvg) * 0.2;
      if (
        snapshot.tick !== undefined &&
        this.lastSnapshotTick >= 0 &&
        snapshot.tick > this.lastSnapshotTick
      ) {
        this.lastSnapshotSimDt = Math.max(
          1 / 120,
          Math.min(0.1, (snapshot.tick - this.lastSnapshotTick) * (1 / 60))
        );
      } else {
        this.lastSnapshotSimDt = Math.max(1 / 120, Math.min(0.08, arrivalDt));
      }
      this.lastSnapshotRef = snapshot;
      this.lastSnapshotTick = snapshot.tick ?? -1;
      this.snapshotAge = 0;
    } else {
      this.snapshotAge = Math.min(0.12, this.snapshotAge + dt);
    }
    const jitterFactor = THREE.MathUtils.clamp((this.netIntervalJitter - 0.008) / 0.045, 0, 1);
    const maxLead = THREE.MathUtils.lerp(0.055, 0.026, jitterFactor);
    const lead = Math.min(this.snapshotAge, maxLead);

    if (isNewSnapshot || snapshot.slowMoTimer !== undefined) {
      this.slowMoTimer = snapshot.slowMoTimer ?? 0;
    }
    if (
      snapshot.phase === 'playing' &&
      !snapshot.isReplay &&
      snapshot.round !== this.lastIntroRound
    ) {
      this.lastIntroRound = snapshot.round;
      this.roundIntroTimer = 1.65;
    }
    if (snapshot.ball && this.slowMoTimer > 0.05) {
      this.slowMoFocus.set(snapshot.ball.x, Math.max(0.2, snapshot.ball.y), snapshot.ball.z);
    }

    const frozenByHitstop = this.hitstopTimer > 0;
    // ArenaRenderer.update runs once per frame inside renderMatch() to avoid double-advancing hazards/animations.

    if (this.localPredTimer > 0 && !frozenByHitstop) {
      this.localPredTimer = Math.max(0, this.localPredTimer - dt);
      if (this.localPredTimer === 0) {
        this.localPredAction = null;
      }
    }
    if (this.localPredComboWindow > 0 && !frozenByHitstop) {
      this.localPredComboWindow = Math.max(0, this.localPredComboWindow - dt);
    }
    if (this.localPredKickWindow > 0 && !frozenByHitstop) {
      this.localPredKickWindow = Math.max(0, this.localPredKickWindow - dt);
    }

    let maxScore = 0;
    for (const f of snapshot.fighters) {
      if (f.score > maxScore) maxScore = f.score;
    }

    const heldBombUrgencyByFighter = this.scratchBombUrgency;
    heldBombUrgencyByFighter.clear();
    for (const w of snapshot.weapons) {
      if (w.holderId && w.type === 'bomb' && w.maxFuse > 0) {
        const urgency = 1 - Math.max(0, Math.min(1, w.fuseTimer / w.maxFuse));
        heldBombUrgencyByFighter.set(w.holderId, urgency);
      }
    }

    const activeFighterIds = this.scratchActiveFighterIds;
    activeFighterIds.clear();
    const alivePoints = this.scratchAlivePoints;
    alivePoints.length = 0;
    let localPos: THREE.Vector3 | null = null;
    let secondaryPos: THREE.Vector3 | null = null;
    let maxChargeRatio = 0;

    this.isReplayMode = Boolean(snapshot.isReplay);
    let replayFocusTarget: THREE.Vector3 | null = null;

    for (const f of snapshot.fighters) {
      activeFighterIds.add(f.id);

      const safeAnimal = normalizeAnimalId(f.animal);
      let rig = this.fighterRigs.get(f.id);
      if (!rig || rig.animal !== safeAnimal) {
        if (rig) {
          this.matchGroup.remove(rig.root);
          this.animalFactory.disposeRig(rig);
        }
        rig = this.animalFactory.createRig(
          f.id,
          safeAnimal,
          f.name,
          f.color,
          true,
          f.accessory ?? 'none',
          this.customModels,
          f.loadout ?? normalizeLoadout(undefined, f.accessory)
        );
        this.animalFactory.setRigSkin(rig, f.skin ?? 'classic');
        this.fighterRigs.set(f.id, rig);
        this.matchGroup.add(rig.root);
      }

      const isLocal = Boolean(localPlayerId && f.id === localPlayerId);

      // Velocity-extrapolated continuous target for smooth 60-144 FPS networked rendering
      let predX = f.x;
      let predY = f.y;
      let predZ = f.z;
      if (f.grabbedById === null && f.alive) {
        predX += f.vx * lead;
        predZ += f.vz * lead;
        predY += f.vy * lead;
        if (!f.grounded) {
          predY = Math.max(f.y - 0.8, predY - 13 * lead * lead);
        }
      }

      const canPredictLocal =
        isLocal &&
        Boolean(localInput) &&
        !snapshot.isReplay &&
        f.alive &&
        f.action !== 'ko' &&
        f.action !== 'anchored' &&
        f.action !== 'climb' &&
        f.action !== 'exhausted' &&
        f.action !== 'downed' &&
        f.action !== 'reviving' &&
        f.action !== 'ultimate' &&
        f.action !== 'eliminated' &&
        !f.downedTimer &&
        !f.anchoredPropId &&
        !f.climbing &&
        !f.grabbedById &&
        snapshot.phase === 'playing';

      let rigSnapshot = f;

      let interp = this.fighterInterp.get(f.id);
      const isNewInterp = !interp;
      if (!interp) {
        interp = {
          pos: new THREE.Vector3(predX, predY, predZ),
          facing: f.facing,
          prevAction: f.action,
          prevMoveVariant: f.moveVariant,
          prevSpinY: f.spinY,
          spinYVel: 0,
          renderSpinY: f.spinY,
          lastDustAt: 0,
          lastSkateAt: 0,
          lastRippleAt: 0,
          lastTrailAt: 0,
          lastVortexAt: 0,
        };
        this.fighterInterp.set(f.id, interp);
      } else {
        if (isNewSnapshot) {
          const sameSpinState =
            f.action === interp.prevAction &&
            f.moveVariant === interp.prevMoveVariant &&
            Math.abs(f.spinY - interp.prevSpinY) < 2.2;
          if (sameSpinState) {
            interp.spinYVel = THREE.MathUtils.clamp(
              (f.spinY - interp.prevSpinY) / this.lastSnapshotSimDt,
              -28,
              28
            );
          } else {
            interp.spinYVel = 0;
          }
          interp.prevAction = f.action;
          interp.prevMoveVariant = f.moveVariant;
          interp.prevSpinY = f.spinY;
        }
        if (!frozenByHitstop) {
          if (canPredictLocal && localInput) {
            let mx = localInput.moveX;
            let mz = localInput.moveZ;
            const moveMag = Math.hypot(mx, mz);
            if (moveMag < 0.08) {
              mx = 0;
              mz = 0;
            } else if (moveMag > 1) {
              mx /= moveMag;
              mz /= moveMag;
            }
            const hasMove = moveMag >= 0.08;

            // Never let raw WASD overwrite GameSimulation melee auto-aim facing during active strikes
            const attackLocksFacing =
              f.action === 'punch' ||
              f.action === 'dropkick' ||
              f.action === 'headbutt' ||
              f.action === 'dodge' ||
              (this.localPredTimer > 0 &&
                (this.localPredAction === 'punch' ||
                  this.localPredAction === 'dropkick' ||
                  this.localPredAction === 'headbutt'));
            if (hasMove && !attackLocksFacing) {
              const targetFacing = Math.atan2(mx, mz);
              interp.facing += shortestAngleDiff(interp.facing, targetFacing) * (1 - Math.exp(-26 * dt));
            } else {
              const snapRate = attackLocksFacing ? 30 : 18;
              interp.facing += shortestAngleDiff(interp.facing, f.facing) * (1 - Math.exp(-snapRate * dt));
            }

            // Sequence-based local client prediction & zero-rubberband reconciliation
            if (typeof localInput.seq === 'number' && Number.isFinite(localInput.seq)) {
              if (
                this.pendingPredInputs.length > 0 &&
                localInput.seq < this.pendingPredInputs[this.pendingPredInputs.length - 1].seq
              ) {
                this.pendingPredInputs.length = 0;
              }
              this.pendingPredInputs.push({
                seq: localInput.seq,
                mx,
                mz,
                sprint: Boolean(localInput.sprint),
                dt,
              });
              if (this.pendingPredInputs.length > 36) {
                this.pendingPredInputs.splice(0, this.pendingPredInputs.length - 36);
              }
            }

            const ackSeq = f.lastInputSeq ?? 0;
            let pruneCount = 0;
            while (
              pruneCount < this.pendingPredInputs.length &&
              this.pendingPredInputs[pruneCount].seq <= ackSeq
            ) {
              pruneCount += 1;
            }
            if (pruneCount > 0) {
              this.pendingPredInputs.splice(0, pruneCount);
            }

            const isCarrying = f.action === 'carrying' && f.grabTargetId !== null;
            const isGrabbing = f.action === 'grabbing' && f.grabTargetId !== null;
            const carryMult = isCarrying ? 0.82 : isGrabbing ? 0.72 : 1.0;
            const powerMult = f.powerTimer > 0 ? 1.18 : 1.0;
            const isIceberg = snapshot.map === 'iceberg' || snapshot.map === 'ice_rink';
            const swimMult = f.swimming ? 0.72 : 1.0;
            const accel = 38 * (f.grounded ? (isIceberg ? 0.55 : 1.0) : 0.44);

            let recX = predX;
            let recY = predY;
            let recZ = predZ;
            let recVx = f.vx;
            let recVz = f.vz;

            if (this.pendingPredInputs.length > 0) {
              recX = f.x;
              recY = f.y + f.vy * lead;
              recZ = f.z;
              if (!f.grounded) {
                recY = Math.max(f.y - 0.8, recY - 13 * lead * lead);
              }

              let replayStart = this.pendingPredInputs.length;
              let replayDtSum = 0;
              while (replayStart > 0 && replayDtSum < 0.18) {
                replayDtSum += this.pendingPredInputs[replayStart - 1].dt;
                replayStart -= 1;
              }
              const firstTrim = replayDtSum > 0.18 ? replayDtSum - 0.18 : 0;

              for (let i = replayStart; i < this.pendingPredInputs.length; i++) {
                const entry = this.pendingPredInputs[i];
                const stepDt = i === replayStart ? Math.max(0, entry.dt - firstTrim) : entry.dt;
                if (stepDt <= 0) continue;
                const entryHasMove = Math.hypot(entry.mx, entry.mz) >= 0.08;
                const isSprinting =
                  entry.sprint && entryHasMove && f.stamina > 1 && !isCarrying && !isGrabbing;
                const sprintMult = isSprinting ? 1.38 : 1.0;
                const maxMoveSpeed = 7.4 * sprintMult * powerMult * carryMult * swimMult;

                if (f.action !== 'dropkick' && f.action !== 'headbutt') {
                  if (entryHasMove) {
                    const desiredVx = entry.mx * maxMoveSpeed;
                    const desiredVz = entry.mz * maxMoveSpeed;
                    const dvx = desiredVx - recVx;
                    const dvz = desiredVz - recVz;
                    const dMag = Math.hypot(dvx, dvz);
                    const maxStep = accel * stepDt;
                    if (dMag > 1e-4) {
                      const scale = Math.min(1, maxStep / dMag);
                      recVx += dvx * scale;
                      recVz += dvz * scale;
                    }
                  } else if (f.grounded && !isIceberg) {
                    const damp = Math.exp(-9 * stepDt);
                    recVx *= damp;
                    recVz *= damp;
                  }
                }

                recX += recVx * stepDt;
                recZ += recVz * stepDt;
              }
            } else if (!isNewSnapshot && this.snapshotAge <= 0.055) {
              interp.pos.x += recVx * dt;
              interp.pos.z += recVz * dt;
            }

            const errX = recX - interp.pos.x;
            const errY = recY - interp.pos.y;
            const errZ = recZ - interp.pos.z;
            const errDist = Math.hypot(errX, errY, errZ);
            if (errDist > 4.5) {
              interp.pos.set(recX, recY, recZ);
            } else {
              const recAlpha = 1 - Math.exp(-22 * dt);
              interp.pos.x += errX * recAlpha;
              interp.pos.y += errY * recAlpha;
              interp.pos.z += errZ * recAlpha;
            }

            const animSprint =
              localInput.sprint && f.stamina > 2 && f.action !== 'carrying' && !f.exhausted
                ? 1.38
                : 1.0;
            const animSpeed = 7.4 * animSprint * powerMult * carryMult * swimMult;

            // Match GameSimulation 1:1: chargeable melee/barehand fires on tap/charge release (prevents double-punch stutter)
            const canPredictPose =
              (f.action === 'idle' ||
                f.action === 'run' ||
                f.action === 'charge' ||
                f.action === 'carrying' ||
                (!f.grounded && f.action === 'jump')) &&
              !f.exhausted &&
              !f.anchoredPropId &&
              !f.climbing;
            const isChargeableMelee =
              f.action !== 'carrying' &&
              (!f.weaponType ||
                f.weaponType === 'pan' ||
                f.weaponType === 'bat' ||
                f.weaponType === 'mallet' ||
                f.weaponType === 'nunchucks' ||
                f.weaponType === 'shovel');
            const punchRising = Boolean(localInput.punch && !this.prevPredInput?.punch);
            const punchReleased = Boolean(!localInput.punch && this.prevPredInput?.punch);
            const headbuttRising = Boolean(localInput.headbutt && !this.prevPredInput?.headbutt);
            const jumpPunchAirDropkick = Boolean(!f.grounded && localInput.jump && punchRising);
            const dropkickRising =
              Boolean(localInput.dropkick && !this.prevPredInput?.dropkick) || jumpPunchAirDropkick;
            const jumpRising = Boolean(localInput.jump && !this.prevPredInput?.jump);

            if (canPredictPose && isChargeableMelee && localInput.punch && !jumpPunchAirDropkick) {
              this.localPredPunchHold = Math.min(1.5, this.localPredPunchHold + dt);
            }
            const punchTapRelease =
              isChargeableMelee &&
              punchReleased &&
              this.localPredPunchHold > 0 &&
              this.localPredPunchHold < 0.22;
            const punchChargedRelease =
              isChargeableMelee && punchReleased && this.localPredPunchHold >= 0.22;
            const instantPunchTrigger = !isChargeableMelee && punchRising;
            if (!localInput.punch || !canPredictPose || !isChargeableMelee || jumpPunchAirDropkick) {
              this.localPredPunchHold = 0;
            }

            // Authoritative snapshot caught up to our predicted action -> hand off smoothly without rewinding
            if (this.localPredAction && f.action === this.localPredAction) {
              this.localPredTimer = 0;
              this.localPredAction = null;
            }

            if (!canPredictPose) {
              this.localPredTimer = 0;
              this.localPredAction = null;
            } else if (this.localPredTimer <= 0) {
              if (dropkickRising) {
                const horizSpeed = Math.hypot(recVx, recVz);
                const isSongPhi =
                  jumpPunchAirDropkick ||
                  !f.grounded ||
                  Boolean(localInput.sprint) ||
                  horizSpeed >= 4.0 ||
                  (this.localPredKickWindow > 0 && this.localPredKickStep >= 2);
                this.localPredAction = 'dropkick';
                this.localPredComboStep = 0;
                this.localPredComboWindow = 0;
                if (isSongPhi) {
                  this.localPredMoveVariant = 2;
                  this.localPredTimer = 0.62;
                  this.localPredKickStep = 0;
                  this.localPredKickWindow = 0;
                } else if (this.localPredKickWindow > 0 && this.localPredKickStep === 1) {
                  this.localPredMoveVariant = 1;
                  this.localPredTimer = 0.46;
                  this.localPredKickStep = 2;
                  this.localPredKickWindow = 1.15;
                } else {
                  this.localPredMoveVariant = 0;
                  this.localPredTimer = 0.38;
                  this.localPredKickStep = 1;
                  this.localPredKickWindow = 1.05;
                }
              } else if (headbuttRising) {
                this.localPredAction = 'headbutt';
                this.localPredTimer = 0.34;
                this.localPredMoveVariant = 0;
                this.localPredComboStep = 0;
                this.localPredComboWindow = 0;
                this.localPredKickStep = 0;
                this.localPredKickWindow = 0;
              } else if (punchTapRelease || punchChargedRelease || instantPunchTrigger) {
                this.localPredKickStep = 0;
                this.localPredKickWindow = 0;
                if (f.action === 'carrying' || f.weaponType === 'bomb') {
                  this.localPredHand = 'right';
                  this.localPredAction = 'punch';
                  this.localPredMoveVariant = 0;
                  this.localPredTimer = 0.22;
                  this.localPredComboStep = 0;
                  this.localPredComboWindow = 0;
                } else if (punchChargedRelease) {
                  this.localPredComboStep = 0;
                  this.localPredComboWindow = 0;
                  this.localPredHand = 'right';
                  this.localPredMoveVariant = 2;
                  this.localPredAction = 'punch';
                  this.localPredTimer = !f.weaponType ? 0.42 : 0.36;
                } else if (!f.weaponType) {
                  this.localPredComboStep = (
                    this.localPredComboWindow > 0 && this.localPredComboStep < 3
                      ? this.localPredComboStep + 1
                      : 1
                  ) as 1 | 2 | 3;
                  this.localPredComboWindow = this.localPredComboStep === 3 ? 0 : 0.95;
                  this.localPredHand = this.localPredComboStep === 1 ? 'left' : 'right';
                  this.localPredMoveVariant = (this.localPredComboStep - 1) as CombatMoveVariant;
                  this.localPredAction = 'punch';
                  this.localPredTimer =
                    this.localPredComboStep === 3
                      ? 0.42
                      : this.localPredComboStep === 2
                      ? 0.32
                      : 0.3;
                } else if (isChargeableMelee) {
                  this.localPredComboStep = 0;
                  this.localPredComboWindow = 0;
                  this.localPredHand = 'right';
                  this.localPredMoveVariant = this.localPredWeaponStep;
                  this.localPredWeaponStep = ((this.localPredWeaponStep + 1) % 3) as 0 | 1 | 2;
                  this.localPredAction = 'punch';
                  this.localPredTimer =
                    f.weaponType === 'mallet' ? 0.34 : f.weaponType === 'bat' ? 0.3 : 0.28;
                } else {
                  this.localPredComboStep = 0;
                  this.localPredComboWindow = 0;
                  this.localPredHand = 'right';
                  this.localPredMoveVariant = 0;
                  this.localPredAction = 'punch';
                  this.localPredTimer = 0.24;
                }
              } else if (jumpRising && f.grounded) {
                this.localPredAction = 'jump';
                this.localPredMoveVariant = 0;
                this.localPredTimer = 0.24;
              }
            }

            if (
              this.localPredTimer > 0 &&
              this.localPredAction &&
              (f.action === 'idle' ||
                f.action === 'run' ||
                f.action === 'charge' ||
                (f.action === 'jump' && this.localPredAction === 'dropkick') ||
                (f.action === 'carrying' && this.localPredAction === 'punch'))
            ) {
              rigSnapshot = {
                ...f,
                action: this.localPredAction,
                actionTimer: this.localPredTimer,
                punchHand: this.localPredHand,
                moveVariant: this.localPredMoveVariant,
              };
            } else if (hasMove && f.grounded && f.action === 'idle') {
              // Use physically accelerated startup velocity (never snap immediately to full 7.4 m/s)
              let runVx = recVx;
              let runVz = recVz;
              if (this.pendingPredInputs.length === 0) {
                const dvx = mx * animSpeed - runVx;
                const dvz = mz * animSpeed - runVz;
                const dMag = Math.hypot(dvx, dvz);
                const maxStep = accel * Math.max(dt, 1 / 60);
                if (dMag > 1e-4) {
                  const s = Math.min(1, maxStep / dMag);
                  runVx += dvx * s;
                  runVz += dvz * s;
                }
              }
              rigSnapshot = {
                ...f,
                action: 'run',
                vx: runVx,
                vz: runVz,
              };
            }

            this.prevPredInput = { ...localInput };
          } else {
            if (isLocal && !localInput) {
              this.prevPredInput = null;
              this.pendingPredInputs.length = 0;
              this.localPredPunchHold = 0;
            }
            const dx = predX - interp.pos.x;
            const dy = predY - interp.pos.y;
            const dz = predZ - interp.pos.z;
            const distSq = dx * dx + dy * dy + dz * dz;
            if (distSq > 25) {
              interp.pos.set(predX, predY, predZ);
              interp.facing = f.facing;
            } else {
              const blendRate = isLocal
                ? THREE.MathUtils.lerp(22, 16, jitterFactor)
                : THREE.MathUtils.lerp(18, 12.5, jitterFactor);
              const alpha = 1 - Math.exp(-blendRate * dt);
              interp.pos.x += dx * alpha;
              interp.pos.y += dy * alpha;
              interp.pos.z += dz * alpha;
              interp.facing += shortestAngleDiff(interp.facing, f.facing) * alpha;
            }
          }
        }
      }

      // Sub-frame actionTimer & spinY extrapolation between 60Hz/30Hz snapshots for silky 60-240Hz motion
      if (!frozenByHitstop && rigSnapshot === f) {
        const timerLead = this.slowMoTimer > 0.05 ? lead * 0.38 : lead;
        const extrapActionTimer =
          f.actionTimer > 0 ? Math.max(0, f.actionTimer - timerLead) : f.actionTimer;
        let extrapSpinY = f.spinY;
        if (Math.abs(f.spinY) <= 1e-4) {
          interp.renderSpinY = 0;
          extrapSpinY = 0;
        } else {
          let targetSpinY = f.spinY;
          if (Math.abs(interp.spinYVel) > 1e-3) {
            targetSpinY = f.spinY + interp.spinYVel * timerLead;
            if (f.action === 'dropkick' && f.moveVariant === 1) {
              targetSpinY = Math.max(0, Math.min(Math.PI * 2, targetSpinY));
            }
          }
          if (Math.abs(targetSpinY - interp.renderSpinY) > 2.2) {
            interp.renderSpinY = targetSpinY;
          } else {
            interp.renderSpinY += (targetSpinY - interp.renderSpinY) * (1 - Math.exp(-32 * dt));
          }
          extrapSpinY = interp.renderSpinY;
        }
        if (extrapActionTimer !== f.actionTimer || extrapSpinY !== f.spinY) {
          rigSnapshot = {
            ...f,
            actionTimer: extrapActionTimer,
            spinY: extrapSpinY,
          };
        }
      }

      const horizSpeed = Math.hypot(rigSnapshot.vx, rigSnapshot.vz);

      if (
        !frozenByHitstop &&
        rigSnapshot.alive &&
        rigSnapshot.grounded &&
        rigSnapshot.action === 'run' &&
        this.elapsedTime - interp.lastDustAt > 0.22
      ) {
        interp.lastDustAt = this.elapsedTime;
        this.vfx.spawnDust(interp.pos.x, interp.pos.y - 0.52, interp.pos.z);
      }

      if (
        !frozenByHitstop &&
        rigSnapshot.alive &&
        rigSnapshot.grounded &&
        (this.currentMap === 'iceberg' || this.currentMap === 'ice_rink') &&
        horizSpeed > 1.8 &&
        this.elapsedTime - interp.lastSkateAt > 0.095
      ) {
        const skateGroundY = this.arenaRenderer.getGroundYAt(
          interp.pos.x,
          interp.pos.z,
          snapshot.hazard
        );
        if (skateGroundY !== null) {
          interp.lastSkateAt = this.elapsedTime;
          this.vfx.spawnSkateScratch(interp.pos.x, skateGroundY, interp.pos.z, interp.facing);
        }
      }

      if (
        !frozenByHitstop &&
        rigSnapshot.alive &&
        (rigSnapshot.swimming || rigSnapshot.action === 'swim') &&
        this.elapsedTime - interp.lastRippleAt > 0.28
      ) {
        interp.lastRippleAt = this.elapsedTime;
        const baseWaterY =
          snapshot.hazard.map === 'submarine'
            ? snapshot.hazard.waterLevel
            : this.currentMap === 'iceberg'
            ? -0.95
            : -1.05;
        const rippleY = Math.max(baseWaterY + 0.06, interp.pos.y - 0.16);
        this.vfx.spawnWaterRipple(interp.pos.x, rippleY, interp.pos.z);
      }

      if (
        !frozenByHitstop &&
        rigSnapshot.alive &&
        rigSnapshot.trail &&
        rigSnapshot.trail !== 'none' &&
        (horizSpeed > 1.4 ||
          !rigSnapshot.grounded ||
          rigSnapshot.action === 'run' ||
          rigSnapshot.action === 'jump' ||
          rigSnapshot.action === 'dodge') &&
        this.elapsedTime - interp.lastTrailAt > 0.055
      ) {
        interp.lastTrailAt = this.elapsedTime;
        this.vfx.emitTrailParticle(
          rigSnapshot.trail,
          interp.pos.x,
          interp.pos.y - 0.28,
          interp.pos.z,
          this.elapsedTime
        );
      }

      if (rigSnapshot.alive && (rigSnapshot.chargeRatio ?? 0) > 0.15) {
        const cr = rigSnapshot.chargeRatio ?? 0;
        if (cr > maxChargeRatio) {
          maxChargeRatio = cr;
        }
        if (!frozenByHitstop && this.elapsedTime - interp.lastVortexAt > 0.085) {
          interp.lastVortexAt = this.elapsedTime;
          this.vfx.emitChargeVortex(
            interp.pos.x,
            interp.pos.y,
            interp.pos.z,
            cr,
            this.elapsedTime
          );
        }
      }

      if (this.isReplayMode) {
        if (snapshot.replayFocusId && f.id === snapshot.replayFocusId) {
          replayFocusTarget = interp.pos;
        } else if (!replayFocusTarget && f.alive) {
          replayFocusTarget = interp.pos;
        }
      }

      if (!frozenByHitstop || isNewInterp) {
        this.animalFactory.updateRig(rig, rigSnapshot, dt, this.elapsedTime, {
          isLeader: maxScore > 0 && f.score === maxScore,
          isLocalPlayer: isLocal,
          showHud: true,
          renderPos: interp.pos,
          renderFacing: interp.facing,
          heldBombUrgency: heldBombUrgencyByFighter.get(f.id),
        });
      }

      // O(1) analytical ground height lookup for soft contact shadow & local ring
      const groundY = rig.root.visible
        ? this.arenaRenderer.getGroundYAt(interp.pos.x, interp.pos.z, snapshot.hazard)
        : null;
      this.animalFactory.updateRigShadow(
        rig,
        groundY,
        interp.pos.y,
        isLocal && f.alive,
        this.elapsedTime
      );

      if (f.alive) {
        alivePoints.push(interp.pos);
        if (isLocal) {
          localPos = interp.pos;
        } else if (secondaryPlayerId && f.id === secondaryPlayerId) {
          secondaryPos = interp.pos;
        }
      }
    }

    for (const [id, rig] of this.fighterRigs.entries()) {
      if (!activeFighterIds.has(id)) {
        this.matchGroup.remove(rig.root);
        this.animalFactory.disposeRig(rig);
        this.fighterRigs.delete(id);
        this.fighterInterp.delete(id);
      }
    }

    const activeWeaponIds = this.scratchActiveWeaponIds;
    activeWeaponIds.clear();
    for (const w of snapshot.weapons) {
      activeWeaponIds.add(w.id);
      let visual = this.weaponVisuals.get(w.id);
      if (!visual || visual.type !== w.type) {
        if (visual) {
          this.matchGroup.remove(visual.root);
          this.weaponFactory.disposeWeaponVisual(visual);
        }
        visual = this.weaponFactory.createWeaponVisual(w);
        this.weaponVisuals.set(w.id, visual);
        this.matchGroup.add(visual.root);
      }
      this.weaponFactory.updateWeaponVisual(visual, w, this.elapsedTime, dt, lead);
    }

    for (const [id, visual] of this.weaponVisuals.entries()) {
      if (!activeWeaponIds.has(id)) {
        this.matchGroup.remove(visual.root);
        this.weaponFactory.disposeWeaponVisual(visual);
        this.weaponVisuals.delete(id);
      }
    }

    // Sync active projectiles (freeze bolt, plunger dart, banana trap, spectator tomato, cannonball, sticky bomb, fish, mini bomb)
    this.attachedTargetTemp.clear();
    for (const [id, fi] of this.fighterInterp.entries()) {
      this.attachedTargetTemp.set(id, fi.pos);
    }
    this.weaponFactory.syncProjectiles(
      this.matchGroup,
      snapshot.projectiles,
      this.elapsedTime,
      dt,
      lead,
      this.attachedTargetTemp
    );

    // Sync Candy Rush treats (gummy bears & golden cakes)
    this.weaponFactory.syncCandies(this.matchGroup, snapshot.candies, this.elapsedTime, dt, lead);

    // Sync breakable wooden/mystery crates
    this.weaponFactory.syncCrates(this.matchGroup, snapshot.crates, this.elapsedTime, dt, lead);

    // Sync interactive map props (jump pads, hazard buttons, deck cannons, anchor pillars)
    this.arenaRenderer.syncMapProps(snapshot.mapProps, dt);

    // Sync shrinking battle-royale poison fog ring (match GameSimulation koth center!)
    this.arenaRenderer.syncPoisonFog(
      snapshot.fogRadius ?? null,
      { x: snapshot.koth?.x ?? 0, z: snapshot.koth?.z ?? 0 },
      dt
    );

    // Sync soccer ball / ice-hockey puck visual (re-creates seamlessly on kind/radius change)
    if (snapshot.ball) {
      const targetKind = snapshot.ball.kind ?? 'soccer';
      const targetRadius = snapshot.ball.radius || 1.15;
      if (
        !this.ballVisual ||
        this.ballVisual.kind !== targetKind ||
        Math.abs(this.ballVisual.radius - targetRadius) > 0.05
      ) {
        if (this.ballVisual) {
          this.matchGroup.remove(this.ballVisual.root);
          disposeBallVisual(this.ballVisual);
        }
        this.ballVisual = createSoccerBallVisual(targetRadius, targetKind);
        this.matchGroup.add(this.ballVisual.root);
      }
      updateSoccerBallVisual(this.ballVisual, snapshot.ball, dt, lead);
    } else if (this.ballVisual) {
      this.matchGroup.remove(this.ballVisual.root);
      disposeBallVisual(this.ballVisual);
      this.ballVisual = null;
    }

    // Sync King of the Hill capture zone
    this.arenaRenderer.updateKothZone(snapshot.koth ?? null, this.elapsedTime);

    // Sync Season 2.0 Giant Boss Raid Rig, Boss AoE Telegraphs, Lasers & Destructible Tiles
    if (snapshot.boss) {
      if (!this.bossRig || this.bossRig.id !== snapshot.boss.id) {
        if (this.bossRig) {
          this.matchGroup.remove(this.bossRig.root);
          this.animalFactory.disposeBossRig(this.bossRig);
        }
        this.bossRig = this.animalFactory.createBossRig(snapshot.boss.id);
        this.matchGroup.add(this.bossRig.root);
      }
      this.animalFactory.updateBossRig(this.bossRig, snapshot.boss, dt);
      if (snapshot.boss.hp > 0) {
        this.bossFocusVec.set(snapshot.boss.x, snapshot.boss.y + 1.9, snapshot.boss.z);
        alivePoints.push(this.bossFocusVec);
      }
    } else if (this.bossRig) {
      this.matchGroup.remove(this.bossRig.root);
      this.animalFactory.disposeBossRig(this.bossRig);
      this.bossRig = null;
    }

    this.arenaRenderer.syncBossTelegraphs(snapshot.boss ?? null, dt);
    this.vfx.syncBossLasers(snapshot.boss ?? null, this.elapsedTime);
    this.arenaRenderer.syncDestructibleTiles(snapshot.destructibleTiles, dt);

    // Track replay focus, speed-lines intensity, and dynamic 2048 shadow centroid
    if (this.isReplayMode && replayFocusTarget) {
      if (!this.replayFocusPos) {
        this.replayFocusPos = replayFocusTarget.clone();
      } else {
        this.replayFocusPos.lerp(replayFocusTarget, 1 - Math.exp(-12 * dt));
      }
    } else if (!this.isReplayMode) {
      this.replayFocusPos = null;
    }

    const blackholePull =
      snapshot.hazard.map === 'blackhole' && snapshot.hazard.phase === 'sucking'
        ? Math.min(1, snapshot.hazard.pullStrength * 0.9)
        : 0;
    const replayBoost = this.isReplayMode ? 0.55 : 0;
    const slowMoBoost = this.slowMoTimer > 0.05 ? 0.65 : 0;
    const chargeBoost = maxChargeRatio > 0.2 ? Math.min(0.75, (maxChargeRatio - 0.2) * 0.95) : 0;
    this.speedLinesTarget = Math.min(
      1,
      Math.max(chargeBoost, blackholePull * 0.6, slowMoBoost, replayBoost)
    );
    this.flareTarget = Math.min(
      1,
      Math.max(
        this.slowMoTimer > 0.05 ? 0.72 : 0,
        this.isReplayMode ? 0.52 : 0,
        maxChargeRatio * 0.6,
        blackholePull * (snapshot.boss ? 0.14 : 0.55)
      )
    );

    if (alivePoints.length > 0 && this.graphicsQuality !== 'smooth') {
      const targetSpan =
        this.currentMap === 'gauntlet'
          ? alivePoints.length >= 7
            ? 22
            : 20
          : alivePoints.length >= 7
          ? 18.5
          : 15.5;
      if (targetSpan !== this.currentShadowSpan) {
        this.currentShadowSpan = targetSpan;
        this.sunLight.shadow.camera.left = -targetSpan;
        this.sunLight.shadow.camera.right = targetSpan;
        this.sunLight.shadow.camera.top = targetSpan;
        this.sunLight.shadow.camera.bottom = -targetSpan;
        this.sunLight.shadow.camera.updateProjectionMatrix();
      }
      let sx = 0;
      let sy = 0;
      let sz = 0;
      for (const pt of alivePoints) {
        sx += pt.x;
        sy += pt.y;
        sz += pt.z;
      }
      const n = alivePoints.length;
      const zLimit = this.currentMap === 'gauntlet' ? 26 : 14;
      const yMax = this.currentMap === 'sky_tower' ? 16 : 12;
      const cx = THREE.MathUtils.clamp(sx / n, -14, 14);
      const cy = THREE.MathUtils.clamp(sy / n, -4, yMax);
      const cz = THREE.MathUtils.clamp(sz / n, -zLimit, zLimit);
      const alpha = 1 - Math.exp(-6 * dt);
      this.shadowCentroid.x += (cx - this.shadowCentroid.x) * alpha;
      this.shadowCentroid.y += (cy - this.shadowCentroid.y) * alpha;
      this.shadowCentroid.z += (cz - this.shadowCentroid.z) * alpha;
      this.sunLight.target.position.copy(this.shadowCentroid);
      this.sunLight.position.copy(this.shadowCentroid).add(this.sunBaseOffset);
      this.sunLight.target.updateMatrixWorld();
    }

    this.updateMatchCamera(alivePoints, localPos, secondaryPos, dt);
  }

  public handleEvents(events: GameEvent[]): void {
    if (!events || events.length === 0 || (this.mode !== 'match' && this.mode !== 'podium')) {
      return;
    }
    this.actorHintMap.clear();
    for (const [id, interp] of this.fighterInterp.entries()) {
      this.actorHintMap.set(id, {
        x: interp.pos.x,
        y: interp.pos.y,
        z: interp.pos.z,
        facing: interp.facing,
      });
    }
    this.vfx.handleEvents(events, this.currentMap, this.actorHintMap);

    for (const ev of events) {
      const intensity = ev.intensity ?? 1;
      const isFinisher = intensity >= 1.5;

      if (ev.type === 'explosion') {
        this.shakeIntensity = Math.min(0.85, Math.max(this.shakeIntensity, 0.52 * intensity));
        this.hitstopTimer = Math.max(this.hitstopTimer, isFinisher ? 0.065 : 0.038);
        this.chromaticPulse = Math.max(this.chromaticPulse, 0.85);
        this.fovKick = Math.max(this.fovKick, 4.4);
        this.dutchRoll = (Math.random() > 0.5 ? 1 : -1) * 0.038;
        this.flareCurrent = Math.max(this.flareCurrent, 0.92);
        if (isFinisher) this.slowMoFocus.set(ev.x, Math.max(0.2, ev.y), ev.z);
        const scorchY = this.arenaRenderer.getGroundYAt(ev.x, ev.z, this.latestHazard);
        if (scorchY !== null && Math.abs(ev.y - scorchY) < 2.4) {
          this.vfx.spawnBlastScorch(ev.x, scorchY, ev.z, 1.55 * intensity);
        }
      } else if (ev.type === 'ko') {
        this.shakeIntensity = Math.min(0.7, Math.max(this.shakeIntensity, isFinisher ? 0.52 : 0.3));
        this.hitstopTimer = Math.max(this.hitstopTimer, isFinisher ? 0.065 : 0.036);
        this.chromaticPulse = Math.max(this.chromaticPulse, isFinisher ? 0.85 : 0.52);
        this.fovKick = Math.max(this.fovKick, isFinisher ? 4.2 : 2.6);
        this.dutchRoll = (Math.random() > 0.5 ? 1 : -1) * (isFinisher ? 0.036 : 0.02);
        if (isFinisher) {
          this.slowMoFocus.set(ev.x, Math.max(0.2, ev.y), ev.z);
          this.onCinemaCue?.({ kind: 'ko', intensity });
        }
      } else if (ev.type === 'splash' || ev.type === 'fallout') {
        if (isFinisher) {
          this.shakeIntensity = Math.min(0.72, Math.max(this.shakeIntensity, 0.48));
          this.hitstopTimer = Math.max(this.hitstopTimer, 0.065);
          this.chromaticPulse = Math.max(this.chromaticPulse, 0.72);
          this.fovKick = Math.max(this.fovKick, 3.6);
          this.slowMoFocus.set(ev.x, Math.max(0.2, ev.y), ev.z);
        }
      } else if (ev.type === 'goal') {
        this.shakeIntensity = Math.min(0.75, Math.max(this.shakeIntensity, 0.55));
        this.hitstopTimer = Math.max(this.hitstopTimer, 0.055);
        this.chromaticPulse = Math.max(this.chromaticPulse, 0.78);
        this.fovKick = Math.max(this.fovKick, 4.0);
        this.slowMoFocus.set(ev.x, Math.max(0.3, ev.y), ev.z);
        this.triggerArenaCelebration(0xffd700);
      } else if (ev.type === 'parry') {
        const isReflect = ev.text === '🛡️ PHẢN ĐẠN!' || ev.text === '🛡️ PHẢN CẦU!';
        this.shakeIntensity = Math.min(0.55, Math.max(this.shakeIntensity, isReflect ? 0.42 : 0.36));
        this.hitstopTimer = Math.max(this.hitstopTimer, 0.055);
        this.chromaticPulse = Math.max(this.chromaticPulse, 0.85);
        this.fovKick = Math.max(this.fovKick, 3.8);
        this.flareCurrent = Math.max(this.flareCurrent, 0.95);
        this.dutchRoll = (Math.random() > 0.5 ? 1 : -1) * 0.032;
        this.onCinemaCue?.({ kind: isReflect ? 'reflect' : 'impact', intensity });
      } else if (ev.type === 'clash') {
        this.shakeIntensity = Math.min(0.5, Math.max(this.shakeIntensity, 0.3));
        this.hitstopTimer = Math.max(this.hitstopTimer, 0.045);
        this.chromaticPulse = Math.max(this.chromaticPulse, 0.68);
        this.fovKick = Math.max(this.fovKick, 2.9);
      } else if (ev.type === 'chargeHit') {
        this.shakeIntensity = Math.min(0.75, Math.max(this.shakeIntensity, 0.48 * intensity));
        this.hitstopTimer = Math.max(this.hitstopTimer, 0.06);
        this.chromaticPulse = Math.max(this.chromaticPulse, 0.85);
        this.fovKick = Math.max(this.fovKick, 4.5);
        this.flareCurrent = Math.max(this.flareCurrent, 0.95);
        this.dutchRoll = (Math.random() > 0.5 ? 1 : -1) * 0.042;
        this.onCinemaCue?.({ kind: 'charge', intensity });
        if (intensity >= 1.1) {
          const scorchY = this.arenaRenderer.getGroundYAt(ev.x, ev.z, this.latestHazard);
          if (scorchY !== null && Math.abs(ev.y - scorchY) < 2.0) {
            this.vfx.spawnBlastScorch(ev.x, scorchY, ev.z, 1.1 * intensity);
          }
        }
      } else if (ev.type === 'cannon') {
        this.shakeIntensity = Math.min(0.65, Math.max(this.shakeIntensity, 0.4));
        this.chromaticPulse = Math.max(this.chromaticPulse, 0.72);
        this.fovKick = Math.max(this.fovKick, 3.2);
      } else if (ev.type === 'chaosEvent') {
        this.shakeIntensity = Math.min(0.52, Math.max(this.shakeIntensity, 0.32));
      } else if (ev.type === 'dodge') {
        this.shakeIntensity = Math.min(0.2, Math.max(this.shakeIntensity, 0.08));
      } else if (ev.type === 'photoSnap') {
        this.shutterFlashTimer = 0.22;
        this.podiumZoomPulse = 1.0;
        this.shakeIntensity = Math.min(0.35, Math.max(this.shakeIntensity, 0.16));
      } else if (ev.type === 'shock' || ev.type === 'freeze' || ev.type === 'slip') {
        this.shakeIntensity = Math.min(0.45, Math.max(this.shakeIntensity, 0.2));
      } else if (ev.type === 'selfBonk') {
        this.shakeIntensity = Math.min(0.36, Math.max(this.shakeIntensity, 0.22));
        this.hitstopTimer = Math.max(this.hitstopTimer, 0.032);
      } else if (ev.type === 'disarm') {
        this.shakeIntensity = Math.min(0.38, Math.max(this.shakeIntensity, 0.24));
      } else if (ev.type === 'candyScore') {
        this.shakeIntensity = Math.min(0.55, Math.max(this.shakeIntensity, 0.36));
        this.hitstopTimer = Math.max(this.hitstopTimer, 0.042);
        this.triggerArenaCelebration(0xff5ca8);
      } else if (ev.type === 'blackholePull') {
        this.shakeIntensity = Math.min(0.24, Math.max(this.shakeIntensity, 0.12));
      } else if (ev.type === 'hit') {
        const isHeavyWeapon =
          ev.weaponType === 'pan' ||
          ev.weaponType === 'mallet' ||
          ev.weaponType === 'bat' ||
          ev.weaponType === 'shovel' ||
          ev.weaponType === 'nunchucks';
        const isGuardBreak = ev.text === '💔 VỠ KHIÊN!';
        const isHaymaker = ev.text === 'MEGA POW!';
        const isSongPhiHit = !ev.weaponType && ev.text === 'SONG PHI CƯỚC!';
        const isRoundhouseHit = !ev.weaponType && ev.text === 'ĐÁ XOAY!';
        const isSnapKickHit = !ev.weaponType && ev.text === 'ĐÁ THẲNG!';
        const isHeadbuttHit = !ev.weaponType && ev.text === 'CỤNG ĐẦU!';
        const isKickOrHeadbutt = isSongPhiHit || isRoundhouseHit || isSnapKickHit || isHeadbuttHit;
        const isUppercut =
          !ev.weaponType &&
          !isKickOrHeadbutt &&
          !isGuardBreak &&
          (ev.moveVariant === 2 || ev.text === 'MÓC HÀM!');
        const isCrossHit =
          !ev.weaponType &&
          !isKickOrHeadbutt &&
          !isGuardBreak &&
          !isUppercut &&
          (ev.moveVariant === 1 || ev.text === 'CHÁT!');
        const isJabHit =
          !ev.weaponType &&
          !isKickOrHeadbutt &&
          !isGuardBreak &&
          !isUppercut &&
          !isCrossHit &&
          ev.text !== 'BOING!';
        const boost = isFinisher
          ? 0.48
          : isGuardBreak
          ? 0.42
          : isSongPhiHit
          ? 0.38
          : isHeavyWeapon || isHaymaker || isRoundhouseHit || isUppercut
          ? 0.24
          : isSnapKickHit || isHeadbuttHit || isCrossHit
          ? 0.16
          : 0.12;
        this.shakeIntensity = Math.min(0.75, Math.max(this.shakeIntensity, boost * intensity));

        if (isGuardBreak) {
          this.hitstopTimer = Math.max(this.hitstopTimer, 0.056);
          this.chromaticPulse = Math.max(this.chromaticPulse, 0.72);
          this.fovKick = Math.max(this.fovKick, 3.4);
          this.dutchRoll = (Math.random() > 0.5 ? 1 : -1) * 0.032;
          this.onCinemaCue?.({ kind: 'guardBreak', intensity });
        } else if (isFinisher) {
          this.hitstopTimer = Math.max(this.hitstopTimer, 0.065);
          this.chromaticPulse = Math.max(this.chromaticPulse, 0.65);
          this.fovKick = Math.max(this.fovKick, 3.2);
          this.onCinemaCue?.({ kind: 'impact', intensity });
        } else if (isSongPhiHit) {
          this.hitstopTimer = Math.max(this.hitstopTimer, 0.06);
          this.chromaticPulse = Math.max(this.chromaticPulse, 0.62);
          this.fovKick = Math.max(this.fovKick, 3.4);
          this.dutchRoll = (Math.random() > 0.5 ? 1 : -1) * 0.03;
          this.onCinemaCue?.({ kind: 'songPhi', intensity });
        } else if (isHaymaker || isUppercut) {
          this.hitstopTimer = Math.max(this.hitstopTimer, 0.042);
          this.chromaticPulse = Math.max(this.chromaticPulse, 0.52);
          this.fovKick = Math.max(this.fovKick, 2.5);
        } else if (isRoundhouseHit) {
          this.hitstopTimer = Math.max(this.hitstopTimer, 0.042);
          this.chromaticPulse = Math.max(this.chromaticPulse, 0.38);
          this.fovKick = Math.max(this.fovKick, 2.2);
        } else if (isSnapKickHit || isHeadbuttHit || isCrossHit) {
          this.hitstopTimer = Math.max(this.hitstopTimer, 0.028);
          this.fovKick = Math.max(this.fovKick, 1.4);
        } else if (isJabHit) {
          this.hitstopTimer = Math.max(this.hitstopTimer, 0.018);
        } else if (
          (ev.weaponType === 'pan' ||
            ev.weaponType === 'mallet' ||
            ev.weaponType === 'bat' ||
            ev.weaponType === 'shovel' ||
            ev.weaponType === 'nunchucks') &&
          ev.text !== 'BOING!'
        ) {
          this.hitstopTimer = Math.max(this.hitstopTimer, ev.moveVariant === 2 ? 0.042 : 0.036);
        }

        if (isHeavyWeapon || isHaymaker) {
          const actor = ev.actorId ? this.fighterInterp.get(ev.actorId) : undefined;
          const arcX = actor ? actor.pos.x : ev.x;
          const arcY = actor ? actor.pos.y : ev.y;
          const arcZ = actor ? actor.pos.z : ev.z;
          const arcYaw = actor ? actor.facing : 0;

          if (ev.weaponType === 'pan') {
            this.vfx.spawnSwingArc(arcX, arcY, arcZ, arcYaw, 0x90e0ef, 'pan');
          } else if (ev.weaponType === 'shovel') {
            this.vfx.spawnSwingArc(arcX, arcY, arcZ, arcYaw, 0xd0dae6, 'pan');
          } else if (ev.weaponType === 'mallet') {
            if (ev.text !== 'BOING!') {
              this.vfx.spawnSwingArc(arcX, arcY, arcZ, arcYaw, 0xff5ca8, 'mallet');
              const slamX = arcX + Math.sin(arcYaw) * 0.72;
              const slamZ = arcZ + Math.cos(arcYaw) * 0.72;
              const slamGroundY =
                this.arenaRenderer.getGroundYAt(slamX, slamZ, this.latestHazard) ?? arcY - 0.52;
              this.vfx.spawnMalletShockwave(slamX, slamGroundY, slamZ);
            }
          } else if (ev.weaponType === 'bat') {
            this.vfx.spawnSwingArc(arcX, arcY, arcZ, arcYaw, 0xffe066, 'bat');
          } else if (ev.weaponType === 'nunchucks') {
            this.vfx.spawnSwingArc(arcX, arcY, arcZ, arcYaw, 0xffc300, 'bat');
          } else if (isHaymaker) {
            this.vfx.spawnSwingArc(arcX, arcY, arcZ, arcYaw, 0xff9f1c, 'haymaker');
          }
        }
      } else if (ev.type === 'dropkick') {
        const kickVariant =
          ev.moveVariant ??
          (ev.text === 'SONG PHI CƯỚC!' || intensity >= 1.3
            ? 2
            : ev.text === 'ĐÁ XOAY!'
            ? 1
            : 0);
        if (kickVariant === 2) {
          this.shakeIntensity = Math.min(0.62, Math.max(this.shakeIntensity, 0.24 * intensity));
          this.chromaticPulse = Math.max(this.chromaticPulse, 0.36);
          this.fovKick = Math.max(this.fovKick, 2.4);
          this.dutchRoll = (Math.random() > 0.5 ? 1 : -1) * 0.02;
          this.onCinemaCue?.({ kind: 'songPhi', intensity: intensity * 0.8 });
        } else if (kickVariant === 1) {
          this.shakeIntensity = Math.min(0.42, Math.max(this.shakeIntensity, 0.14 * intensity));
          this.fovKick = Math.max(this.fovKick, 1.35);
        } else {
          this.shakeIntensity = Math.min(0.28, Math.max(this.shakeIntensity, 0.09 * intensity));
        }
      } else if (ev.type === 'headbutt') {
        this.shakeIntensity = Math.min(0.42, Math.max(this.shakeIntensity, 0.18));
        if (ev.targetId) {
          this.hitstopTimer = Math.max(this.hitstopTimer, 0.028);
          this.fovKick = Math.max(this.fovKick, 1.4);
        }
      } else if (ev.type === 'ultimate') {
        this.shakeIntensity = Math.min(0.55, Math.max(this.shakeIntensity, 0.38));
        this.chromaticPulse = Math.max(this.chromaticPulse, 0.72);
        this.fovKick = Math.max(this.fovKick, 3.8);
        this.flareCurrent = Math.max(this.flareCurrent, 0.85);
        this.dutchRoll = (Math.random() > 0.5 ? 1 : -1) * 0.028;
      } else if (ev.type === 'bossPhase') {
        this.shakeIntensity = Math.min(0.75, Math.max(this.shakeIntensity, 0.65));
        this.chromaticPulse = Math.max(this.chromaticPulse, 0.85);
        this.fovKick = Math.max(this.fovKick, 4.2);
        this.triggerArenaCelebration(0xff3b5c);
      } else if (ev.type === 'bossDefeat') {
        this.shakeIntensity = Math.min(0.9, Math.max(this.shakeIntensity, 0.8));
        this.hitstopTimer = Math.max(this.hitstopTimer, 0.065);
        this.chromaticPulse = Math.max(this.chromaticPulse, 0.85);
        this.fovKick = Math.max(this.fovKick, 4.5);
        this.slowMoFocus.set(ev.x, Math.max(0.5, ev.y + 1.0), ev.z);
        this.triggerArenaCelebration(0xffd700);
      } else if (ev.type === 'raceFinish') {
        this.fovKick = Math.max(this.fovKick, 3.5);
        this.triggerArenaCelebration(0xffd700);
      } else if (ev.type === 'tileBreak') {
        this.shakeIntensity = Math.min(0.32, Math.max(this.shakeIntensity, 0.2));
      } else if (ev.type === 'glassBreak') {
        this.shakeIntensity = Math.min(0.28, Math.max(this.shakeIntensity, 0.15));
      } else if (ev.type === 'roundEnd') {
        if (isFinisher) {
          this.hitstopTimer = Math.max(this.hitstopTimer, 0.065);
        }
        this.triggerArenaCelebration(0xffd700);
      }
    }
  }

  public render(dt: number): void {
    if (this.disposed) return;

    const clampedDt = Math.min(Math.max(dt, 0.001), 0.05);
    this.elapsedTime += clampedDt;
    this.skyUniforms.uTime.value = this.elapsedTime;
    this.skyDome.position.copy(this.camera.position);

    if (this.mode === 'menu') {
      this.renderMenu(clampedDt);
    } else if (this.mode === 'match') {
      this.renderMatch(clampedDt);
    } else if (this.mode === 'podium') {
      this.renderPodium(clampedDt);
    } else if (this.mode === 'editor') {
      this.renderEditor(clampedDt);
    }

    if (this.shutterFlashTimer > 0) {
      this.shutterFlashTimer = Math.max(0, this.shutterFlashTimer - clampedDt);
      const flashRatio = this.shutterFlashTimer / 0.22;
      this.shutterPlane.visible = flashRatio > 0.01;
      (this.shutterPlane.material as THREE.MeshBasicMaterial).opacity = flashRatio * 0.65;
    } else if (this.shutterPlane.visible) {
      this.shutterPlane.visible = false;
    }

    this.renderFrameNow();
  }

  public capturePolaroidDataUrl(winnerName: string, subtitle: string): string | null {
    if (this.disposed) return null;
    try {
      const prevShutterVisible = this.shutterPlane.visible;
      this.shutterPlane.visible = false;
      this.renderFrameNow();
      this.shutterPlane.visible = prevShutterVisible;

      const src = this.renderer.domElement;
      if (src.width === 0 || src.height === 0) return null;

      const outCanvas = document.createElement('canvas');
      outCanvas.width = 1024;
      outCanvas.height = 768;
      const ctx = outCanvas.getContext('2d');
      if (!ctx) return null;

      ctx.fillStyle = '#fcfaf4';
      ctx.fillRect(0, 0, 1024, 768);

      const padX = 44;
      const padY = 38;
      const frameW = 1024 - padX * 2;
      const frameH = 562;

      ctx.fillStyle = '#1d1b29';
      ctx.fillRect(padX, padY, frameW, frameH);

      const srcAspect = src.width / src.height;
      const dstAspect = frameW / frameH;
      let sx = 0;
      let sy = 0;
      let sw = src.width;
      let sh = src.height;
      if (srcAspect > dstAspect) {
        sw = src.height * dstAspect;
        sx = (src.width - sw) * 0.5;
      } else {
        sh = src.width / dstAspect;
        sy = (src.height - sh) * 0.5;
      }
      ctx.drawImage(src, sx, sy, sw, sh, padX, padY, frameW, frameH);

      const vig = ctx.createRadialGradient(
        padX + frameW * 0.5,
        padY + frameH * 0.45,
        frameW * 0.28,
        padX + frameW * 0.5,
        padY + frameH * 0.5,
        frameW * 0.66
      );
      vig.addColorStop(0, 'rgba(255, 240, 210, 0.03)');
      vig.addColorStop(1, 'rgba(35, 22, 18, 0.34)');
      ctx.fillStyle = vig;
      ctx.fillRect(padX, padY, frameW, frameH);

      ctx.strokeStyle = '#e5dccb';
      ctx.lineWidth = 3;
      ctx.strokeRect(padX, padY, frameW, frameH);

      ctx.fillStyle = '#d97706';
      ctx.font = '800 20px "Baloo 2", "Be Vietnam Pro", system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText('FLUFFY BRAWL 3D — KỶ NIỆM ĐẤU TRƯỜNG', padX + 6, padY + frameH + 22);

      ctx.fillStyle = '#1f2937';
      ctx.font = '900 38px "Baloo 2", "Be Vietnam Pro", system-ui, sans-serif';
      ctx.fillText(`🏆 ${winnerName}`, padX + 4, padY + frameH + 54, frameW - 220);

      if (subtitle) {
        ctx.fillStyle = '#6b7280';
        ctx.font = '700 22px "Be Vietnam Pro", system-ui, sans-serif';
        ctx.fillText(subtitle, padX + 6, padY + frameH + 102, frameW - 240);
      }

      const now = new Date();
      const stamp = `${now.toLocaleDateString('vi-VN')} · ${now.toLocaleTimeString('vi-VN', {
        hour: '2-digit',
        minute: '2-digit',
      })}`;
      ctx.fillStyle = '#9ca3af';
      ctx.font = '700 18px "Be Vietnam Pro", system-ui, sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(`📸 ${stamp}`, padX + frameW - 6, padY + frameH + 104);

      return outCanvas.toDataURL('image/png');
    } catch {
      return null;
    }
  }

  private renderFrameNow(): void {
    if (this.cinemaPass) {
      this.cinemaPass.uniforms['uTime'].value = this.elapsedTime;
      this.cinemaPass.uniforms['uSpeedLines'].value =
        this.mode === 'match' ? this.speedLinesCurrent : 0;
      this.cinemaPass.uniforms['uChromatic'].value =
        this.mode === 'match' ? this.chromaticPulse : 0;
      this.cinemaPass.uniforms['uFlare'].value = this.flareCurrent;
      this.cinemaPass.uniforms['uLetterbox'].value =
        this.mode === 'match' ? this.letterboxCurrent : 0;
    }
    if (this.graphicsQuality === 'ultra' && this.composer && this.composerEnabled) {
      try {
        this.composer.render();
        return;
      } catch {
        this.composerEnabled = false;
      }
    }
    this.renderer.render(this.scene, this.camera);
  }

  public resize(): void {
    if (this.disposed) return;
    const width = Math.max(1, this.container.clientWidth || window.innerWidth);
    const height = Math.max(1, this.container.clientHeight || window.innerHeight);

    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
    const dpr = this.renderer.getPixelRatio();
    if (this.composer && this.composerEnabled && this.graphicsQuality === 'ultra') {
      this.composer.setPixelRatio(dpr);
      this.composer.setSize(width, height);
      if (this.bloomPass) {
        // Half-resolution bloom: visually identical studio glow at ~60% lower GPU fillrate
        this.bloomPass.setSize(
          Math.max(1, Math.floor(width * dpr * 0.5)),
          Math.max(1, Math.floor(height * dpr * 0.5))
        );
      }
    }
    if (this.fxaaPass) {
      this.fxaaPass.uniforms['resolution'].value.set(1 / (width * dpr), 1 / (height * dpr));
    }
    if (this.cinemaPass) {
      this.cinemaPass.uniforms['uResolution'].value.set(width * dpr, height * dpr);
    }

    if (this.mode === 'menu') {
      this.snapMenuCamera();
    } else if (this.mode === 'podium') {
      this.snapPodiumCamera();
    } else if (this.mode === 'editor') {
      this.snapEditorCamera();
    }
  }

  public getCanvas(): HTMLCanvasElement {
    return this.renderer.domElement;
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.vfxPrewarmTimer !== null) {
      window.clearTimeout(this.vfxPrewarmTimer);
      this.vfxPrewarmTimer = null;
    }
    this.onAnimalModelReady = null;
    this.onManifestSettled = null;
    this.onCameraZoomChange = null;
    this.onCinemaCue = null;

    const canvas = this.renderer.domElement;
    canvas.removeEventListener('pointerdown', this.onPointerDown);
    canvas.removeEventListener('wheel', this.onWheel);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointercancel', this.onPointerUp);

    this.clearMenuState();
    this.clearMatchState();
    this.clearEditorState();
    this.clearPodiumState();
    this.arenaRenderer.dispose();
    this.vfx.dispose();
    this.customModels.dispose();
    if (this.softParticleTexture) {
      this.softParticleTexture.dispose();
      this.softParticleTexture = null;
    }
    this.bloomPass?.dispose();
    this.outputPass?.dispose();
    this.cinemaPass?.dispose();
    this.fxaaPass?.dispose();
    this.renderPass?.dispose();
    this.composer?.dispose();
    this.composer = null;
    this.renderPass = null;
    this.bloomPass = null;
    this.outputPass = null;
    this.cinemaPass = null;
    this.fxaaPass = null;
    this.scene.environment = null;
    this.envRenderTarget.dispose();
    disposeHierarchy(this.shutterPlane);
    disposeHierarchy(this.skyDome);
    this.renderer.dispose();
    if (canvas.parentElement === this.container) {
      this.container.removeChild(canvas);
    }
  }

  private handleManifestAnimalLoaded(animal: AnimalId): void {
    if (this.disposed) return;
    const safeAnimal = normalizeAnimalId(animal);
    if (this.menuRig && this.menuRig.animal === safeAnimal) {
      const wasUnhydrated = !this.menuRig.hasCustomModel;
      this.animalFactory.applyCustomModel(this.menuRig, this.customModels);
      if (wasUnhydrated && this.menuRig.hasCustomModel) {
        this.menuPopScale = 0.84;
        this.menuRig.root.scale.setScalar(this.menuPopScale);
      }
    }
    for (const rig of this.fighterRigs.values()) {
      if (rig.animal === safeAnimal) {
        this.animalFactory.applyCustomModel(rig, this.customModels);
      }
    }
    for (const entry of this.podiumEntries) {
      if (entry.rig.animal === safeAnimal) {
        this.animalFactory.applyCustomModel(entry.rig, this.customModels);
      }
    }
    this.onAnimalModelReady?.(safeAnimal);
  }

  private refreshAnimalRigs(animal: AnimalId): void {
    const safeAnimal = normalizeAnimalId(animal);
    if (this.menuRig && this.menuRig.animal === safeAnimal) {
      this.animalFactory.applyCustomModel(this.menuRig, this.customModels);
    }
    for (const rig of this.fighterRigs.values()) {
      if (rig.animal === safeAnimal) {
        this.animalFactory.applyCustomModel(rig, this.customModels);
      }
    }
    for (const entry of this.podiumEntries) {
      if (entry.rig.animal === safeAnimal) {
        this.animalFactory.applyCustomModel(entry.rig, this.customModels);
      }
    }
  }

  private renderMenu(dt: number): void {
    if (this.menuCelebrateTimer > 0) {
      this.menuCelebrateTimer = Math.max(0, this.menuCelebrateTimer - dt);
    }
    if (this.menuAutoSpinPause > 0) {
      this.menuAutoSpinPause = Math.max(0, this.menuAutoSpinPause - dt);
    }
    if (this.menuPreviewMove !== 'idle') {
      this.menuPreviewElapsed += dt;
      const previewYaw = this.menuTurntable ? this.menuTurntable.rotation.y : this.menuTurntableAngle;

      if (this.menuPreviewMove === 'punch_combo') {
        if (this.menuPreviewStage === 0 && this.menuPreviewElapsed >= 0.14) {
          this.menuPreviewStage = 1;
          this.vfx.spawnCombatMoveShowcase(0, 0.45, 0, previewYaw, 'punch_jab');
        } else if (this.menuPreviewStage === 1 && this.menuPreviewElapsed >= 0.48) {
          this.menuPreviewStage = 2;
          this.vfx.spawnCombatMoveShowcase(0, 0.45, 0, previewYaw, 'punch_cross');
        } else if (this.menuPreviewStage === 2 && this.menuPreviewElapsed >= 0.86) {
          this.menuPreviewStage = 3;
          this.vfx.spawnCombatMoveShowcase(0, 0.45, 0, previewYaw, 'punch_uppercut');
        }
      } else if (this.menuPreviewMove === 'dropkick') {
        if (this.menuPreviewStage === 0 && this.menuPreviewElapsed >= 0.1) {
          this.menuPreviewStage = 1;
          this.vfx.spawnCombatMoveShowcase(0, 0.1, 0, previewYaw, 'sprint_step');
        } else if (this.menuPreviewStage === 1 && this.menuPreviewElapsed >= 0.34) {
          this.menuPreviewStage = 2;
          this.vfx.spawnCombatMoveShowcase(0, 0.42, 0, previewYaw, 'dropkick');
        } else if (this.menuPreviewStage === 2 && this.menuPreviewElapsed >= 0.84) {
          this.menuPreviewStage = 3;
          this.vfx.spawnCombatMoveShowcase(0, 0.1, 0, previewYaw, 'sprint_step');
        }
      } else if (this.menuPreviewMove === 'roundhouse') {
        if (this.menuPreviewStage === 0 && this.menuPreviewElapsed >= 0.24) {
          this.menuPreviewStage = 1;
          this.vfx.spawnCombatMoveShowcase(0, 0.44, 0, previewYaw, 'roundhouse');
        }
      } else if (this.menuPreviewMove === 'sprint') {
        const nextStepAt = 0.14 + this.menuPreviewStage * 0.26;
        if (this.menuPreviewStage < 6 && this.menuPreviewElapsed >= nextStepAt) {
          this.menuPreviewStage += 1;
          this.vfx.spawnCombatMoveShowcase(0, 0.1, 0, previewYaw, 'sprint_step');
        }
      }

      if (this.menuPreviewElapsed >= this.menuPreviewDuration) {
        this.menuPreviewMove = 'idle';
        this.menuPreviewElapsed = 0;
        this.menuPreviewDuration = 0;
        this.menuPreviewStage = 0;
        this.onMenuPreviewEnd?.();
      }
    }
    this.menuPopScale += (1 - this.menuPopScale) * Math.min(1, dt * 14);

    if (this.menuTurntable) {
      if (!this.menuDragging) {
        if (this.menuTargetAngle !== null) {
          const diff = shortestAngleDiff(this.menuTurntableAngle, this.menuTargetAngle);
          this.menuTurntableAngle += diff * (1 - Math.exp(-11 * dt));
          if (Math.abs(diff) < 0.012) {
            this.menuTurntableAngle = this.menuTargetAngle;
            this.menuTargetAngle = null;
          }
        } else if (Math.abs(this.menuDragVel) > 0.02) {
          this.menuTurntableAngle += this.menuDragVel * dt;
          this.menuDragVel *= Math.exp(-5.5 * dt);
        } else if (
          this.menuCelebrateTimer <= 0 &&
          this.menuPreviewMove === 'idle' &&
          this.menuAutoSpinPause <= 0
        ) {
          this.menuTurntableAngle += dt * 0.22;
        }
      }
      const celebrateSway =
        !this.menuDragging &&
        this.menuCelebrateTimer > 0 &&
        (this.menuPreviewMove === 'idle' || this.menuPreviewMove === 'celebrate')
          ? Math.sin(this.elapsedTime * 9.5) * 0.1 * Math.min(1, this.menuCelebrateTimer * 2.2)
          : 0;
      this.menuTurntable.rotation.y = this.menuTurntableAngle + celebrateSway;
    }

    if (this.menuRig) {
      this.menuRig.root.scale.setScalar(this.menuPopScale);
      this.animalFactory.updateMenuPose(
        this.menuRig,
        dt,
        this.elapsedTime,
        this.menuCelebrateTimer > 0 || this.menuPreviewMove === 'celebrate',
        this.menuPreviewMove,
        this.menuPreviewElapsed
      );
    }

    for (let i = 0; i < this.menuClouds.length; i++) {
      const c = this.menuClouds[i];
      const baseY = (c.userData.baseY as number | undefined) ?? c.position.y;
      c.position.y = baseY + Math.sin(this.elapsedTime * 1.1 + i * 1.4) * 0.12;
    }

    for (let i = 0; i < this.menuGrassTufts.length; i++) {
      const tuft = this.menuGrassTufts[i];
      tuft.group.rotation.z =
        tuft.baseRotZ + Math.sin(this.elapsedTime * 2.15 + tuft.phase) * 0.085;
    }

    if (this.menuLanternCoreMat) {
      const glow = 1.25 + Math.sin(this.elapsedTime * 3.8) * 0.22 + Math.sin(this.elapsedTime * 7.3) * 0.08;
      this.menuLanternCoreMat.emissiveIntensity = glow;
    }
    if (this.menuLanternLight && this.graphicsQuality !== 'smooth') {
      const pulse =
        this.menuStageTheme === 'studio'
          ? 1.25 + Math.sin(this.elapsedTime * 2.0) * 0.08
          : 1.3 + Math.sin(this.elapsedTime * 7.6) * 0.2 + Math.cos(this.elapsedTime * 13.4) * 0.08;
      this.menuLanternLight.intensity = pulse;
    }
    for (const sb of this.menuStudioSpotBeams) {
      sb.group.rotation.z = sb.baseRotZ + Math.sin(this.elapsedTime * 1.3 + sb.phase) * 0.14;
    }

    animateChristmasProps(this.menuGroup, this.elapsedTime);
    this.vfx.update(dt);

    if (this.menuSnowflakes) {
      const pos = this.menuSnowflakes.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        let x = pos.getX(i) + Math.sin(this.elapsedTime * 1.15 + i * 0.7) * dt * 0.22;
        let y = pos.getY(i) - dt * (0.38 + (i % 4) * 0.08);
        const z = pos.getZ(i) + Math.cos(this.elapsedTime * 0.95 + i * 0.5) * dt * 0.14;
        if (y < -0.35) {
          y = 2.45;
          x = (Math.random() - 0.5) * 4.2;
        }
        pos.setXYZ(i, x, y, z);
      }
      pos.needsUpdate = true;
    }

    if (this.menuMotes) {
      const pos = this.menuMotes.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        let y = pos.getY(i) + dt * 0.26;
        let x = pos.getX(i) + Math.sin(this.elapsedTime * 1.5 + i * 0.9) * dt * 0.14;
        const z = pos.getZ(i) + Math.cos(this.elapsedTime * 1.2 + i * 0.7) * dt * 0.09;
        if (y > 2.35) {
          y = -0.35;
          x = (Math.random() - 0.5) * 3.6;
        }
        pos.setXYZ(i, x, y, z);
      }
      pos.needsUpdate = true;
    }
  }

  private renderMatch(dt: number): void {
    if (this.photoMode) {
      const horiz = Math.cos(this.photoPitch) * this.photoRadius;
      this.camera.position.set(
        this.photoFocus.x + Math.sin(this.photoYaw) * horiz,
        this.photoFocus.y + Math.sin(this.photoPitch) * this.photoRadius,
        this.photoFocus.z + Math.cos(this.photoYaw) * horiz
      );
      this.camera.lookAt(this.photoFocus);
      return;
    }

    const frozen = this.hitstopTimer > 0;
    if (frozen) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
    }
    const slowScale = this.slowMoTimer > 0.05 ? 0.38 : 1.0;
    if (this.slowMoTimer > 0) {
      this.slowMoTimer = Math.max(0, this.slowMoTimer - dt);
    }
    if (this.latestHazard && !frozen) {
      this.arenaRenderer.update(this.latestHazard, dt * slowScale, this.elapsedTime);
    }
    this.updateWeather(frozen ? dt * 0.25 : dt * slowScale);
    this.vfx.update(frozen ? dt * 0.35 : dt * slowScale);
    this.speedLinesCurrent +=
      (this.speedLinesTarget - this.speedLinesCurrent) * (1 - Math.exp(-10 * dt));
    this.flareCurrent += (this.flareTarget - this.flareCurrent) * (1 - Math.exp(-9 * dt));
    this.chromaticPulse *= Math.exp(-14 * dt);
    if (this.chromaticPulse < 0.004) this.chromaticPulse = 0;
    this.fovKick *= Math.exp(-9 * dt);
    if (this.fovKick < 0.02) this.fovKick = 0;
    this.dutchRoll *= Math.exp(-11 * dt);
    if (Math.abs(this.dutchRoll) < 0.0005) this.dutchRoll = 0;

    if (this.roundIntroTimer > 0) {
      this.roundIntroTimer = Math.max(0, this.roundIntroTimer - dt);
    }
    const wantLetterbox =
      this.roundIntroTimer > 0.12 || this.slowMoTimer > 0.05 || this.isReplayMode;
    const targetLetterbox = wantLetterbox ? 0.088 : 0.0;
    this.letterboxCurrent +=
      (targetLetterbox - this.letterboxCurrent) * (1 - Math.exp(-8 * dt));
    if (this.letterboxCurrent < 0.001) this.letterboxCurrent = 0;

    const targetFov = MATCH_BASE_FOV + this.fovKick;
    if (Math.abs(this.camera.fov - targetFov) > 0.03) {
      this.camera.fov = targetFov;
      this.camera.updateProjectionMatrix();
    }

    const camSmooth = 1 - Math.exp(-5.5 * dt);
    this.camBasePos.lerp(this.camTargetPos, camSmooth);
    this.camCurrentLook.lerp(this.camTargetLook, camSmooth);

    if (this.roundIntroTimer > 0) {
      const progress = 1 - Math.max(0, Math.min(1, this.roundIntroTimer / 1.65));
      const e = 1 - Math.pow(1 - progress, 3);
      const startX = this.currentMap === 'gauntlet' ? 0 : -8.5;
      const startY =
        this.currentMap === 'gauntlet' ? 14.5 : this.currentMap === 'sky_tower' ? 19.5 : 17.5;
      const startZ = this.currentMap === 'gauntlet' ? 40.0 : 25.0;
      const lookY = this.currentMap === 'sky_tower' ? 7.2 : this.currentMap === 'gauntlet' ? 1.4 : 2.1;
      const lookZ = this.currentMap === 'gauntlet' ? 20.0 : 0;
      this.camBasePos.set(
        THREE.MathUtils.lerp(startX, this.camTargetPos.x, e),
        THREE.MathUtils.lerp(startY, this.camTargetPos.y, e),
        THREE.MathUtils.lerp(startZ, this.camTargetPos.z, e)
      );
      this.camCurrentLook.set(
        THREE.MathUtils.lerp(0, this.camTargetLook.x, e),
        THREE.MathUtils.lerp(lookY, this.camTargetLook.y, e),
        THREE.MathUtils.lerp(lookZ, this.camTargetLook.z, e)
      );
    }

    this.camera.position.copy(this.camBasePos);
    if (this.shakeIntensity > 0.005) {
      this.camera.position.x += (Math.random() - 0.5) * this.shakeIntensity;
      this.camera.position.y += (Math.random() - 0.5) * this.shakeIntensity * 0.7;
      this.camera.position.z += (Math.random() - 0.5) * this.shakeIntensity * 0.5;
      this.shakeIntensity *= Math.exp(-12 * dt);
    } else {
      this.shakeIntensity = 0;
    }
    this.camera.lookAt(this.camCurrentLook);
    if (this.dutchRoll !== 0) {
      this.camera.rotation.z += this.dutchRoll;
    }
  }

  private renderPodium(dt: number): void {
    this.vfx.update(dt);
    this.flareCurrent += (0.52 - this.flareCurrent) * (1 - Math.exp(-5 * dt));

    animateChristmasProps(this.podiumGroup, this.elapsedTime);

    for (const sp of this.podiumSpotlights) {
      sp.group.rotation.z = sp.baseRotZ + Math.sin(this.elapsedTime * 1.1 + sp.phase) * 0.22;
      sp.group.rotation.x = Math.cos(this.elapsedTime * 0.8 + sp.phase) * 0.14;
    }
    if (this.podiumBokeh) {
      const pos = this.podiumBokeh.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        let y = pos.getY(i) + dt * 0.45;
        const x = pos.getX(i) + Math.sin(this.elapsedTime * 1.2 + i) * dt * 0.22;
        const z = pos.getZ(i);
        if (y > 9.0) y = 0.4;
        pos.setXYZ(i, x, y, z);
      }
      pos.needsUpdate = true;
    }
    if (this.podiumSnowflakes) {
      const pos = this.podiumSnowflakes.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        let x = pos.getX(i) + Math.sin(this.elapsedTime * 1.3 + i * 0.65) * dt * 0.32;
        let y = pos.getY(i) - dt * (0.68 + (i % 5) * 0.12);
        const z = pos.getZ(i) + Math.cos(this.elapsedTime * 1.1 + i * 0.5) * dt * 0.22;
        if (y < 0.05) {
          y = 9.0;
          x = (Math.random() - 0.5) * 14.0;
        }
        pos.setXYZ(i, x, y, z);
      }
      pos.needsUpdate = true;
    }

    this.podiumFireworkTimer -= dt;
    if (this.podiumFireworkTimer <= 0) {
      this.podiumFireworkTimer = 0.95 + Math.random() * 0.75;
      const fwCols = [0xffd700, 0xff5ca8, 0x38bdf8, 0xa3e635, 0xff9f1c];
      this.vfx.spawnFireworkBurst(
        (Math.random() - 0.5) * 11,
        5.8 + Math.random() * 3.0,
        -3.5 - Math.random() * 4.5,
        fwCols[Math.floor(Math.random() * fwCols.length)]
      );
    }

    if (this.podiumEmoteTimer > 0) {
      this.podiumEmoteTimer = Math.max(0, this.podiumEmoteTimer - dt);
      if (this.podiumEmoteTimer <= 0) {
        this.podiumEmote = null;
        this.podiumEmoteTargetId = null;
      }
    }
    const updatePodiumWithEmote = this.animalFactory.updatePodiumPose.bind(this.animalFactory) as (
      rig: AnimalRig,
      stepDt: number,
      time: number,
      rank: number,
      emote?: PodiumEmote | null
    ) => void;
    for (const entry of this.podiumEntries) {
      const activeEmote =
        this.podiumEmote &&
        (!this.podiumEmoteTargetId ||
          entry.fighterId === this.podiumEmoteTargetId ||
          this.podiumEntries.every((e) => e.fighterId !== this.podiumEmoteTargetId))
          ? this.podiumEmote
          : null;
      updatePodiumWithEmote(entry.rig, dt, this.elapsedTime, entry.rank, activeEmote);
    }
    if (this.podiumBossRig && this.podiumBossSnap) {
      this.animalFactory.updateBossRig(
        this.podiumBossRig,
        {
          ...this.podiumBossSnap,
          x: 0,
          y: 1.62,
          z: -0.25,
          facing: Math.sin(this.elapsedTime * 0.7) * 0.22,
          action: Math.sin(this.elapsedTime * 1.4) > 0.4 ? 'roar' : 'idle',
        },
        dt
      );
    }
    if (this.podiumZoomPulse > 0) {
      this.podiumZoomPulse = Math.max(0, this.podiumZoomPulse - dt * 1.4);
    }
    const wide = this.camera.aspect >= 1.05;
    const baseX = wide ? -0.95 : 0;
    const baseY = wide ? 2.4 : 2.1;
    const zoomZ = 8.8 - Math.sin(this.podiumZoomPulse * Math.PI * 0.5) * 1.25;
    this.camera.position.set(
      baseX + Math.sin(this.elapsedTime * 0.45) * 0.45,
      baseY - this.podiumZoomPulse * 0.18,
      zoomZ
    );
    if (this.shakeIntensity > 0.005) {
      this.camera.position.x += (Math.random() - 0.5) * this.shakeIntensity;
      this.camera.position.y += (Math.random() - 0.5) * this.shakeIntensity * 0.6;
      this.shakeIntensity *= Math.exp(-12 * dt);
    } else {
      this.shakeIntensity = 0;
    }
    this.camera.lookAt(baseX, 1.35, 0);
  }

  private updateMatchCamera(
    alivePoints: THREE.Vector3[],
    localPos: THREE.Vector3 | null,
    secondaryPos: THREE.Vector3 | null,
    _dt: number
  ): void {
    if (this.isReplayMode && this.replayFocusPos) {
      const orbitAngle = this.elapsedTime * 0.42;
      const orbitRadius = 10.4;
      this.camTargetLook.set(
        this.replayFocusPos.x,
        Math.max(-0.3, this.replayFocusPos.y + 0.45),
        this.replayFocusPos.z
      );
      this.camTargetPos.set(
        this.camTargetLook.x + Math.sin(orbitAngle) * orbitRadius * 0.48,
        this.camTargetLook.y + 6.2,
        this.camTargetLook.z + Math.cos(orbitAngle) * orbitRadius
      );
      return;
    }

    if (alivePoints.length === 0) {
      if (this.currentMap === 'gauntlet') {
        this.camTargetLook.set(0, 0.8, 12);
        this.camTargetPos.set(0, 8.8, 24.5);
      } else if (this.currentMap === 'sky_tower') {
        this.camTargetLook.set(0, 4.5, 0);
        this.camTargetPos.set(0, 14.0, 17.5);
      } else {
        this.camTargetLook.set(0, 0.5, 0);
        this.camTargetPos.set(0, 10.5, 16.0);
      }
      return;
    }

    const isSlowMo = this.slowMoTimer > 0.05;
    const isDualLocal = Boolean(localPos && secondaryPos);

    if (this.currentMap === 'gauntlet') {
      let leadPoint = alivePoints[0];
      for (const p of alivePoints) {
        if (p.z < leadPoint.z) leadPoint = p;
      }
      const focusX = isDualLocal
        ? (localPos!.x + secondaryPos!.x) * 0.5
        : (localPos ?? secondaryPos ?? leadPoint).x;
      const focusY = isDualLocal
        ? (localPos!.y + secondaryPos!.y) * 0.5
        : (localPos ?? secondaryPos ?? leadPoint).y;
      const focusZ = isDualLocal
        ? (localPos!.z + secondaryPos!.z) * 0.5
        : (localPos ?? secondaryPos ?? leadPoint).z;
      const coopExtra = isDualLocal
        ? Math.min(
            9.5,
            Math.max(
              Math.abs(localPos!.x - secondaryPos!.x) * 0.55,
              Math.abs(localPos!.z - secondaryPos!.z) * 0.62
            )
          )
        : 0;
      const lookX = focusX * 0.45;
      const lookY = Math.max(-0.5, focusY + 0.45);
      const lookZ = focusZ - 4.0;
      this.camTargetLook.set(lookX, lookY, lookZ);
      if (isSlowMo) {
        this.camTargetLook.lerp(this.slowMoFocus, 0.35);
      }
      const camLift = ((isSlowMo ? 5.6 : 6.8) + coopExtra * 0.58) * this.matchZoomFactor;
      const camBack = ((isSlowMo ? 8.8 : 10.6) + coopExtra * 0.85) * this.matchZoomFactor;
      this.camTargetPos.set(this.camTargetLook.x, this.camTargetLook.y + camLift, focusZ + camBack);
      return;
    }

    const centroid = this.scratchCamCentroid.set(0, 0, 0);
    for (const p of alivePoints) {
      centroid.add(p);
    }
    centroid.divideScalar(alivePoints.length);

    const anchorPos = isDualLocal
      ? this.scratchCoopAnchor.set(
          (localPos!.x + secondaryPos!.x) * 0.5,
          (localPos!.y + secondaryPos!.y) * 0.5,
          (localPos!.z + secondaryPos!.z) * 0.5
        )
      : localPos ?? secondaryPos;

    if (this.currentMap === 'sky_tower') {
      if (anchorPos) {
        centroid.lerp(anchorPos, 0.62);
      }
      centroid.x *= 0.8;
      centroid.z *= 0.8;
    } else if (this.currentMap === 'plaza') {
      if (anchorPos) {
        centroid.lerp(anchorPos, 0.68);
      }
      centroid.x *= 0.82;
      centroid.z *= 0.82;
    } else {
      if (anchorPos) {
        centroid.lerp(anchorPos, isDualLocal ? 0.64 : 0.56);
      }
      centroid.x *= 0.78;
      centroid.y = centroid.y * 0.78 + 0.11;
      centroid.z *= 0.78;
    }

    let maxSpan = 2.8;
    for (const p of alivePoints) {
      const isHumanPair = isDualLocal && (p === localPos || p === secondaryPos);
      const capXZ = isHumanPair ? 14.0 : 8.5;
      const dx = Math.min(capXZ, Math.abs(p.x - centroid.x));
      const dz = Math.min(capXZ, Math.abs(p.z - centroid.z));
      const dy = Math.min(6.5, Math.abs(p.y - centroid.y));
      maxSpan = Math.max(maxSpan, dx * 1.15, dz * 1.35, dy * 1.2);
    }

    if (isSlowMo) {
      centroid.lerp(this.slowMoFocus, 0.35);
    }

    const manyPlayers = alivePoints.length >= 7;
    const maxDistCap = isDualLocal ? 24.5 : manyPlayers ? 21.5 : 19.2;
    const baseDist =
      this.currentMap === 'plaza'
        ? THREE.MathUtils.clamp(9.0 + maxSpan * 0.65, 10.5, isDualLocal ? 21.5 : manyPlayers ? 17.5 : 15.8)
        : this.currentMap === 'sky_tower'
        ? THREE.MathUtils.clamp(11.0 + maxSpan * 0.78, 12.6, isDualLocal ? 25.0 : manyPlayers ? 22.0 : 19.8)
        : THREE.MathUtils.clamp(9.4 + maxSpan * 0.78, 10.8, maxDistCap);
    const zoomedDist = baseDist * this.matchZoomFactor;
    const dist = isSlowMo ? Math.max(8.8, zoomedDist * 0.78) : zoomedDist;
    this.camTargetLook.set(
      centroid.x,
      Math.max(this.currentMap === 'sky_tower' ? -1.0 : -0.5, centroid.y + 0.35),
      centroid.z
    );
    this.camTargetPos.set(
      this.camTargetLook.x,
      this.camTargetLook.y + dist * 0.56,
      this.camTargetLook.z + dist * 0.84
    );
  }

  private createPodiumPlaqueTexture(
    label: string,
    accentHex: string,
    bgHex: string,
    fgHex: string
  ): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 192;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = bgHex;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.strokeStyle = accentHex;
    ctx.lineWidth = 14;
    ctx.strokeRect(12, 12, canvas.width - 24, canvas.height - 24);

    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = 3;
    ctx.strokeRect(24, 24, canvas.width - 48, canvas.height - 48);

    ctx.font = '900 108px "Baloo 2", "Be Vietnam Pro", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 12;
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.72)';
    ctx.strokeText(label, 128, 102);

    ctx.fillStyle = fgHex;
    ctx.fillText(label, 128, 102);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.userData = { ...(tex.userData ?? {}), disposeWithHierarchy: true };
    return tex;
  }

  private buildMenuDiorama(): void {
    const turntable = new THREE.Group();
    this.menuGroup.add(turntable);
    this.menuTurntable = turntable;

    if (this.menuStageTheme === 'studio') {
      this.buildStudioMenuDiorama(turntable);
      return;
    }

    const soilMat = makePbrMaterial('agedOakPlanks', {
      color: 0x8f5532,
      roughness: 0.84,
      metalness: 0.04,
      repeatX: 2,
      repeatY: 1,
    });
    const cliffUpperMat = makePbrMaterial('carvedVolcanicBasalt', {
      color: 0x7a7186,
      roughness: 0.88,
      metalness: 0.04,
      flatShading: true,
      repeatX: 2,
      repeatY: 1,
    });
    const cliffLowerMat = makePbrMaterial('carvedVolcanicBasalt', {
      color: 0x5d546a,
      roughness: 0.9,
      metalness: 0.04,
      flatShading: true,
      repeatX: 2,
      repeatY: 1,
    });
    const sandstoneMat = makePbrMaterial('reinforcedConcrete', {
      color: 0xa48a78,
      roughness: 0.86,
      metalness: 0.03,
      flatShading: true,
    });
    const snowFloorMat = makePbrMaterial('snowDriftFrost', {
      repeatX: 3,
      repeatY: 3,
      roughness: 0.8,
      metalness: 0.02,
    });
    const patioStoneMat = makePbrMaterial('cobblestonePark', {
      repeatX: 2,
      repeatY: 2,
      roughness: 0.78,
    });
    const curbStoneMat = makePbrMaterial('reinforcedConcrete', {
      color: 0xcbd5e1,
      roughness: 0.72,
      repeatX: 4,
      repeatY: 1,
    });
    const rimMat = makePbrMaterial('brushedGoldMetal', {
      color: 0xffd24c,
      roughness: 0.34,
      metalness: 0.45,
    });
    const pebbleMat = makePbrMaterial('cobblestonePark', {
      color: 0xf1e7da,
      roughness: 0.76,
    });

    // Layered terraced storybook floating cliff island underneath
    const soilBand = new THREE.Mesh(new THREE.CylinderGeometry(1.46, 1.24, 0.3, 30), soilMat);
    soilBand.position.y = -0.28;
    soilBand.receiveShadow = true;
    soilBand.castShadow = true;
    turntable.add(soilBand);

    const cliffTier1 = new THREE.Mesh(
      new THREE.CylinderGeometry(1.26, 0.94, 0.34, 10),
      cliffUpperMat
    );
    cliffTier1.position.y = -0.58;
    cliffTier1.rotation.y = 0.25;
    cliffTier1.castShadow = true;
    cliffTier1.receiveShadow = true;
    turntable.add(cliffTier1);

    const cliffTier2 = new THREE.Mesh(
      new THREE.CylinderGeometry(0.92, 0.48, 0.36, 8),
      cliffLowerMat
    );
    cliffTier2.position.y = -0.88;
    cliffTier2.rotation.y = 0.65;
    cliffTier2.castShadow = true;
    turntable.add(cliffTier2);

    const cliffSpire = new THREE.Mesh(new THREE.ConeGeometry(0.46, 0.44, 7), cliffLowerMat);
    cliffSpire.rotation.x = Math.PI;
    cliffSpire.position.y = -1.24;
    turntable.add(cliffSpire);

    // Sculpted jutting cliff rock ledges around the strata
    const ledgeSpecs = [
      { a: 0.2, y: -0.54, r: 1.12, sx: 0.44, sy: 0.24, sz: 0.38, mat: sandstoneMat },
      { a: 1.35, y: -0.62, r: 1.05, sx: 0.38, sy: 0.28, sz: 0.34, mat: cliffUpperMat },
      { a: 2.45, y: -0.52, r: 1.14, sx: 0.42, sy: 0.22, sz: 0.36, mat: sandstoneMat },
      { a: 3.6, y: -0.68, r: 1.0, sx: 0.36, sy: 0.3, sz: 0.32, mat: cliffLowerMat },
      { a: 4.55, y: -0.56, r: 1.1, sx: 0.45, sy: 0.24, sz: 0.36, mat: cliffUpperMat },
      { a: 5.5, y: -0.78, r: 0.84, sx: 0.34, sy: 0.26, sz: 0.3, mat: sandstoneMat },
      { a: 1.9, y: -0.92, r: 0.66, sx: 0.28, sy: 0.28, sz: 0.28, mat: cliffLowerMat },
    ];
    const rockGeo = new THREE.DodecahedronGeometry(0.55, 0);
    for (let i = 0; i < ledgeSpecs.length; i++) {
      const ls = ledgeSpecs[i];
      const rock = new THREE.Mesh(rockGeo, ls.mat);
      rock.scale.set(ls.sx, ls.sy, ls.sz);
      rock.position.set(Math.cos(ls.a) * ls.r, ls.y, Math.sin(ls.a) * ls.r);
      rock.rotation.set(i * 0.4, ls.a, i * 0.3);
      rock.castShadow = true;
      turntable.add(rock);
    }

    // Crisp winter-frosted snow meadow top (flush at y = 0.0) + soft snow bevel rim
    const snowTop = new THREE.Mesh(new THREE.CylinderGeometry(1.54, 1.5, 0.22, 36), snowFloorMat);
    snowTop.position.y = -0.11;
    snowTop.receiveShadow = true;
    snowTop.castShadow = true;
    turntable.add(snowTop);

    // Terraced cobblestone garden patio centered under preview hero (clear of snow for crisp paws/shadows)
    const patioDisk = new THREE.Mesh(new THREE.CylinderGeometry(0.84, 0.89, 0.028, 28), patioStoneMat);
    patioDisk.position.y = -0.008;
    patioDisk.receiveShadow = true;
    turntable.add(patioDisk);

    const patioCurb = new THREE.Mesh(new THREE.TorusGeometry(0.86, 0.036, 8, 28), curbStoneMat);
    patioCurb.rotation.x = Math.PI / 2;
    patioCurb.position.y = 0.004;
    patioCurb.receiveShadow = true;
    patioCurb.castShadow = true;
    turntable.add(patioCurb);

    // Soft pillowed snowdrift bevel around outer island rim
    const snowBevel = new THREE.Mesh(new THREE.TorusGeometry(1.49, 0.082, 12, 36), snowFloorMat);
    snowBevel.rotation.x = Math.PI / 2;
    snowBevel.position.y = -0.066;
    snowBevel.receiveShadow = true;
    turntable.add(snowBevel);

    const goldRing = new THREE.Mesh(new THREE.TorusGeometry(1.48, 0.042, 10, 36), rimMat);
    goldRing.rotation.x = Math.PI / 2;
    goldRing.position.y = -0.22;
    turntable.add(goldRing);

    // Sculpted perimeter snowdrift banks tucked around outer winter rim
    const driftSpecs = [
      { x: -1.16, z: -0.24, rx: 0.34, rz: 0.28, h: 0.09 },
      { x: 0.08, z: -1.24, rx: 0.42, rz: 0.24, h: 0.08 },
      { x: 1.18, z: -0.22, rx: 0.32, rz: 0.28, h: 0.09 },
    ];
    for (const d of driftSpecs) {
      const drift = createSnowDriftMound(d.rx, d.rz, d.h);
      drift.position.set(d.x, -0.005, d.z);
      turntable.add(drift);
    }

    // Lush Lit Christmas Tree framing behind-left of hero
    const xmasTree = createChristmasTree(0.48, { lit: true, gifts: true, snowDusted: true });
    xmasTree.position.set(-0.88, 0, -0.74);
    xmasTree.rotation.y = 0.45;
    turntable.add(xmasTree);

    // Cheerful Cozy Snowman in Santa hat framing behind-right of hero
    const snowman = createCozySnowman(0.34, 'santa');
    snowman.position.set(0.96, 0, -0.58);
    snowman.rotation.y = -0.52;
    turntable.add(snowman);

    // Glowing Storybook Gingerbread House angled softly inward on right edge
    const gingerHouse = createGingerbreadHouse(0.31);
    gingerHouse.position.set(1.02, 0, 0.22);
    gingerHouse.rotation.y = -0.92;
    turntable.add(gingerHouse);

    // Cozy Glowing Fireplace Hearth + warm amber PointLight casting fireplace warmth onto hero
    const hearth = createCozyFireplaceHearth(0.31);
    hearth.position.set(-1.05, 0, 0.28);
    hearth.rotation.y = 1.04;
    turntable.add(hearth);

    const hearthLight = new THREE.PointLight(
      0xffa94d,
      this.graphicsQuality !== 'smooth' ? 1.35 : 0,
      4.4,
      1.5
    );
    hearthLight.position.set(-0.92, 0.18, 0.34);
    hearthLight.visible = this.graphicsQuality !== 'smooth';
    turntable.add(hearthLight);
    this.menuLanternLight = hearthLight;

    // Wrapped Gift Box clusters nestled near cobblestone patio curb
    const menuGifts: Array<{
      x: number;
      z: number;
      rot: number;
      col: number;
      rib: number;
      size: number;
      style: 'classic' | 'striped' | 'polka';
    }> = [
      { x: -0.76, z: 0.54, rot: 0.42, col: 0xdc2626, rib: 0xffd23f, size: 0.22, style: 'striped' },
      { x: -0.6, z: 0.68, rot: -0.35, col: 0x16a34a, rib: 0xfbbf24, size: 0.16, style: 'polka' },
      { x: 0.76, z: 0.52, rot: -0.45, col: 0x2563eb, rib: 0xf8fafc, size: 0.21, style: 'classic' },
      { x: 0.61, z: 0.66, rot: 0.32, col: 0xe11d48, rib: 0xffd700, size: 0.16, style: 'striped' },
    ];
    for (const g of menuGifts) {
      const box = createGiftBox(g.col, g.rib, g.size, g.style);
      box.position.set(g.x, 0, g.z);
      box.rotation.y = g.rot;
      turntable.add(box);
    }

    // Peppermint Candy-Cane lamppost beside rear snow rim
    const canePost = createCandyCanePost(2.5);
    canePost.scale.setScalar(0.28);
    canePost.position.set(0.42, 0, -1.12);
    canePost.rotation.y = -0.38;
    turntable.add(canePost);

    // Smooth stepping pebbles leading toward garden patio edge
    const pebbleSpecs = [
      { a: -0.62, r: 1.14, s: 1.0, rot: 0.3 },
      { a: -0.44, r: 1.25, s: 0.76, rot: -0.5 },
      { a: 2.35, r: 1.2, s: 0.88, rot: 0.8 },
    ];
    const pebbleGeo = new THREE.SphereGeometry(0.082, 12, 8);
    for (const ps of pebbleSpecs) {
      const pebble = new THREE.Mesh(pebbleGeo, pebbleMat);
      pebble.scale.set(1.28 * ps.s, 0.34 * ps.s, 0.95 * ps.s);
      pebble.position.set(Math.cos(ps.a) * ps.r, 0.012, Math.sin(ps.a) * ps.r);
      pebble.rotation.y = ps.rot;
      pebble.receiveShadow = true;
      turntable.add(pebble);
    }

    // Sculpted oak timber picket fence adorned with Christmas Wreath & Warm Fairy-Light Strand
    const fenceWoodMat = makePbrMaterial('agedOakPlanks', {
      color: 0xa46233,
      roughness: 0.76,
      metalness: 0.04,
      repeatX: 1,
      repeatY: 2,
    });
    const fenceAngles = [4.28, 4.58, 4.88, 5.18];
    const fenceRadius = 1.34;
    const fencePosts: THREE.Vector3[] = [];
    const postGeo = new THREE.CylinderGeometry(0.028, 0.032, 0.24, 8);
    const postCapGeo = new THREE.ConeGeometry(0.032, 0.04, 8);

    for (let i = 0; i < fenceAngles.length; i++) {
      const fa = fenceAngles[i];
      const fx = Math.cos(fa) * fenceRadius;
      const fz = Math.sin(fa) * fenceRadius;
      const postGroup = new THREE.Group();
      postGroup.position.set(fx, 0, fz);
      postGroup.rotation.z = (i % 2 === 0 ? 1 : -1) * 0.05;
      postGroup.rotation.x = Math.sin(i * 1.4) * 0.04;

      const post = new THREE.Mesh(postGeo, fenceWoodMat);
      post.position.y = 0.115;
      post.castShadow = true;
      postGroup.add(post);

      const cap = new THREE.Mesh(postCapGeo, fenceWoodMat);
      cap.position.y = 0.25;
      postGroup.add(cap);

      turntable.add(postGroup);
      fencePosts.push(new THREE.Vector3(fx, 0, fz));
    }

    const picketGeo = new THREE.BoxGeometry(0.024, 0.19, 0.012);
    for (let i = 0; i < fencePosts.length - 1; i++) {
      const a = fencePosts[i];
      const b = fencePosts[i + 1];
      const dist = a.distanceTo(b);
      const midX = (a.x + b.x) * 0.5;
      const midZ = (a.z + b.z) * 0.5;
      const yaw = Math.atan2(b.x - a.x, b.z - a.z);

      for (const railY of [0.085, 0.17]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.026, dist + 0.03), fenceWoodMat);
        rail.position.set(midX, railY, midZ);
        rail.rotation.y = yaw;
        rail.castShadow = true;
        turntable.add(rail);
      }

      for (const frac of [0.33, 0.67]) {
        const px = THREE.MathUtils.lerp(a.x, b.x, frac);
        const pz = THREE.MathUtils.lerp(a.z, b.z, frac);
        const picket = new THREE.Mesh(picketGeo, fenceWoodMat);
        picket.position.set(px, 0.1, pz);
        picket.rotation.y = yaw + Math.PI / 2;
        picket.castShadow = true;
        turntable.add(picket);
      }
    }

    const fenceWreath = createChristmasWreath(0.45);
    fenceWreath.scale.setScalar(0.28);
    fenceWreath.position.set(0.02, 0.15, -1.3);
    turntable.add(fenceWreath);

    const fenceLights = createFairyLightStrand(
      new THREE.Vector3(-1.58, 0.66, 0),
      new THREE.Vector3(1.58, 0.66, 0),
      0.16,
      9,
      'warm'
    );
    fenceLights.scale.setScalar(0.36);
    fenceLights.position.set(0.02, 0, -1.21);
    turntable.add(fenceLights);

    // Winter frosted evergreen tufts along outer front rim
    const bladeMatA = new THREE.MeshStandardMaterial({ color: 0x2d6a4f, roughness: 0.72 });
    const bladeMatB = new THREE.MeshStandardMaterial({ color: 0xd8f3dc, roughness: 0.68 });
    const bladeGeo = new THREE.ConeGeometry(0.022, 0.125, 5);
    bladeGeo.translate(0, 0.062, 0);

    const tuftCount = 12;
    for (let i = 0; i < tuftCount; i++) {
      const ta = (i / tuftCount) * Math.PI * 2 + 0.15;
      if (Math.abs(shortestAngleDiff(ta, 2.88)) < 0.35) continue;
      if (Math.abs(shortestAngleDiff(ta, 0.22)) < 0.35) continue;
      if (ta > 3.6 && ta < 5.75) continue;
      const tr = 1.25 + (i % 3) * 0.06;

      const tuftGroup = new THREE.Group();
      tuftGroup.position.set(Math.cos(ta) * tr, -0.004, Math.sin(ta) * tr);
      tuftGroup.rotation.y = ta + 0.4;
      const baseRotZ = (Math.sin(i * 2.1) - 0.5) * 0.06;
      tuftGroup.rotation.z = baseRotZ;

      const bladeCount = 4;
      for (let b = 0; b < bladeCount; b++) {
        const blade = new THREE.Mesh(bladeGeo, b % 2 === 0 ? bladeMatA : bladeMatB);
        const ba = (b / bladeCount) * Math.PI * 2;
        blade.position.set(Math.cos(ba) * 0.022, 0, Math.sin(ba) * 0.022);
        blade.rotation.z = (b - 1.5) * 0.16;
        blade.rotation.x = Math.cos(ba) * 0.14;
        blade.scale.setScalar(0.82 + (b % 2) * 0.26);
        tuftGroup.add(blade);
      }

      turntable.add(tuftGroup);
      this.menuGrassTufts.push({
        group: tuftGroup,
        phase: i * 0.85,
        baseRotZ,
      });
    }

    // Holly berry clusters & tiny snow blossoms tucked cleanly along front rim
    const hollyLeafMat = new THREE.MeshStandardMaterial({ color: 0x1b5e36, roughness: 0.62 });
    const hollyBerryMat = new THREE.MeshPhysicalMaterial({ color: 0xd91c34, roughness: 0.24, clearcoat: 0.7 });
    const leafGeo = new THREE.SphereGeometry(0.044, 8, 6);
    const berryGeo = new THREE.SphereGeometry(0.022, 8, 6);

    const hollyAngles = [0.68, 1.25, 2.02, 2.48];
    for (let i = 0; i < hollyAngles.length; i++) {
      const a = hollyAngles[i];
      const r = 1.22 + (i % 2) * 0.1;
      const holly = new THREE.Group();
      holly.position.set(Math.cos(a) * r, 0.015, Math.sin(a) * r);
      holly.rotation.y = a;

      for (let l = 0; l < 3; l++) {
        const leaf = new THREE.Mesh(leafGeo, hollyLeafMat);
        const la = (l / 3) * Math.PI * 2;
        leaf.scale.set(1.5, 0.24, 0.65);
        leaf.position.set(Math.cos(la) * 0.052, 0, Math.sin(la) * 0.052);
        leaf.rotation.y = -la;
        holly.add(leaf);
      }
      for (let b = 0; b < 3; b++) {
        const ba = (b / 3) * Math.PI * 2 + 0.4;
        const berry = new THREE.Mesh(berryGeo, hollyBerryMat);
        berry.position.set(Math.cos(ba) * 0.02, 0.02, Math.sin(ba) * 0.02);
        holly.add(berry);
      }
      turntable.add(holly);
    }

    // Distant floating background snow islets crowned with miniature lit Christmas trees
    const bgIsletSpecs: Array<{
      x: number;
      y: number;
      z: number;
      r: number;
      arch?: boolean;
    }> = [
      { x: -3.9, y: -0.75, z: -5.8, r: 1.45, arch: true },
      { x: 2.9, y: -0.55, z: -6.4, r: 1.35 },
    ];
    for (const bg of bgIsletSpecs) {
      const islet = new THREE.Group();
      islet.position.set(bg.x, bg.y, bg.z);
      const top = new THREE.Mesh(new THREE.CylinderGeometry(bg.r, bg.r * 0.85, 0.3, 18), snowFloorMat);
      top.position.y = -0.15;
      islet.add(top);
      const cone = new THREE.Mesh(new THREE.ConeGeometry(bg.r * 0.85, bg.r * 1.1, 8), cliffLowerMat);
      cone.rotation.x = Math.PI;
      cone.position.y = -bg.r * 0.55 - 0.25;
      islet.add(cone);

      const bgTree = createChristmasTree(0.56, { lit: true, gifts: true, snowDusted: true });
      bgTree.position.set(-0.28, 0, -0.15);
      islet.add(bgTree);

      const bgDrift = createSnowDriftMound(0.45, 0.38, 0.14);
      bgDrift.position.set(0.32, -0.01, 0.2);
      islet.add(bgDrift);

      if (bg.arch) {
        const bgArch = createSculptedArchway('park');
        bgArch.scale.setScalar(0.32);
        bgArch.position.set(0.38, 0, 0.28);
        bgArch.rotation.y = 0.38;
        islet.add(bgArch);
      }
      this.menuGroup.add(islet);
    }

    const cloudMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.88,
      metalness: 0,
    });
    const cloudPositions = [
      new THREE.Vector3(-4.2, 2.2, -5.5),
      new THREE.Vector3(3.4, 2.5, -6.2),
      new THREE.Vector3(0.5, -1.6, -5.0),
    ];
    for (const cp of cloudPositions) {
      const cg = new THREE.Group();
      const puffSpecs = [
        { x: -0.76, y: -0.04, z: 0, r: 0.62 },
        { x: -0.24, y: 0.2, z: 0.08, r: 0.84 },
        { x: 0.34, y: 0.14, z: -0.05, r: 0.76 },
        { x: 0.82, y: -0.05, z: 0.04, r: 0.56 },
      ];
      for (const ps of puffSpecs) {
        const puff = new THREE.Mesh(new THREE.SphereGeometry(ps.r, 14, 12), cloudMat);
        puff.scale.set(1.22, 0.82, 0.92);
        puff.position.set(ps.x, ps.y, ps.z);
        cg.add(puff);
      }
      cg.position.copy(cp);
      cg.userData.baseY = cp.y;
      this.menuGroup.add(cg);
      this.menuClouds.push(cg);
    }

    // Gentle falling Winter Snowflakes drifting across the Christmas diorama
    const snowCount = 92;
    const snowPos = new Float32Array(snowCount * 3);
    for (let i = 0; i < snowCount; i++) {
      snowPos[i * 3] = (Math.random() - 0.5) * 4.2;
      snowPos[i * 3 + 1] = -0.35 + Math.random() * 2.8;
      snowPos[i * 3 + 2] = -0.8 + Math.random() * 2.8;
    }
    const snowGeo = new THREE.BufferGeometry();
    snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
    const snowMat = new THREE.PointsMaterial({
      color: 0xeaf6ff,
      map: this.getSoftParticleTexture(),
      size: 0.092,
      transparent: true,
      opacity: 0.86,
      depthWrite: false,
    });
    const menuSnow = new THREE.Points(snowGeo, snowMat);
    menuSnow.visible = this.snowfallEnabled;
    this.menuGroup.add(menuSnow);
    this.menuSnowflakes = menuSnow;

    // Warm rising hearth embers around the fireplace & hero
    const moteCount = 32;
    const motePos = new Float32Array(moteCount * 3);
    for (let i = 0; i < moteCount; i++) {
      const angle = Math.random() * Math.PI * 2;
      const rad = 0.55 + Math.random() * 1.55;
      motePos[i * 3] = Math.cos(angle) * rad;
      motePos[i * 3 + 1] = -0.2 + Math.random() * 2.2;
      motePos[i * 3 + 2] = Math.sin(angle) * rad;
    }
    const moteGeo = new THREE.BufferGeometry();
    moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
    const moteMat = new THREE.PointsMaterial({
      color: 0xffb74d,
      map: this.getSoftParticleTexture(),
      size: 0.088,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const motes = new THREE.Points(moteGeo, moteMat);
    this.menuGroup.add(motes);
    this.menuMotes = motes;

    // Scenic twilight mountain/meadow horizon vista behind the floating island
    const horizonGroup = new THREE.Group();
    const backHillMat = new THREE.MeshBasicMaterial({ color: 0x6274b5, fog: false });
    const midHillMat = new THREE.MeshBasicMaterial({ color: 0x7b88c7, fog: false });
    for (let i = 0; i < 14; i++) {
      const ang = -Math.PI * 0.85 + (i / 13) * Math.PI * 0.7 - Math.PI * 0.08;
      const dist = 34 + (i % 3) * 6;
      const hScale = 5.5 + (i % 4) * 2.8;
      const wScale = 7.2 + (i % 2) * 3.4;
      const hill = new THREE.Mesh(
        new THREE.ConeGeometry(wScale, hScale, 6),
        i % 2 === 0 ? backHillMat : midHillMat
      );
      hill.position.set(Math.sin(ang) * dist, -3.5 + hScale * 0.35, -Math.cos(ang) * dist);
      horizonGroup.add(hill);
    }
    this.menuGroup.add(horizonGroup);
  }

  private buildPodiumStage(snapshot: GameSnapshot): void {
    const floorMat = makePbrMaterial('reinforcedConcrete', {
      color: 0x3b4256,
      roughness: 0.74,
      metalness: 0.08,
      repeatX: 4,
      repeatY: 4,
    });
    const stage = new THREE.Mesh(new THREE.CylinderGeometry(5.5, 5.8, 0.6, 36), floorMat);
    stage.position.y = -0.3;
    stage.receiveShadow = true;
    this.podiumGroup.add(stage);

    const goldRingRimMat = makePbrMaterial('brushedGoldMetal', {
      color: 0xffd23f,
      roughness: 0.22,
      metalness: 0.86,
    });
    const goldRingRim = new THREE.Mesh(new THREE.TorusGeometry(5.6, 0.14, 10, 48), goldRingRimMat);
    goldRingRim.rotation.x = Math.PI / 2;
    goldRingRim.position.y = 0.02;
    this.podiumGroup.add(goldRingRim);

    // Hollywood crimson velvet carpet runner + brushed-gold border trims
    const velvetMat = makePbrMaterial('knitWoolFabric', {
      color: 0xb91c1c,
      roughness: 0.84,
      metalness: 0.02,
      sheen: 0.65,
      repeatX: 2,
      repeatY: 4,
    });
    const carpetRunner = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.024, 6.2), velvetMat);
    carpetRunner.position.set(0, 0.012, 2.35);
    carpetRunner.receiveShadow = true;
    this.podiumGroup.add(carpetRunner);

    const crossCarpet = new THREE.Mesh(new THREE.BoxGeometry(5.4, 0.022, 2.1), velvetMat);
    crossCarpet.position.set(0, 0.011, 0);
    crossCarpet.receiveShadow = true;
    this.podiumGroup.add(crossCarpet);

    for (const bx of [-1.18, 1.18]) {
      const braid = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.028, 6.22), goldRingRimMat);
      braid.position.set(bx, 0.015, 2.35);
      this.podiumGroup.add(braid);
    }

    // Ornate Gala Victory Arch adorned with Christmas Wreath, Fairy-Light Strands & flanking Holiday Trees
    const victoryArch = createSculptedArchway('palace');
    victoryArch.position.set(0, 0, -2.55);
    this.podiumGroup.add(victoryArch);

    const archWreath = createChristmasWreath(0.66);
    archWreath.position.set(0, 4.02, -2.14);
    this.podiumGroup.add(archWreath);

    const archStrand = createFairyLightStrand(
      new THREE.Vector3(-2.55, 3.74, -2.26),
      new THREE.Vector3(2.55, 3.74, -2.26),
      0.42,
      11,
      'warm'
    );
    this.podiumGroup.add(archStrand);

    for (const sx of [-1, 1]) {
      const galaTree = createChristmasTree(1.22, { lit: true, gifts: true, snowDusted: true });
      galaTree.position.set(sx * 4.05, 0, -2.05);
      galaTree.rotation.y = sx * -0.35;
      this.podiumGroup.add(galaTree);

      const guard = createNutcrackerGuard(0.88);
      guard.position.set(sx * 2.98, 0, -1.55);
      this.podiumGroup.add(guard);

      const sideStrand = createFairyLightStrand(
        new THREE.Vector3(sx * 2.55, 3.74, -2.35),
        new THREE.Vector3(sx * 4.05, 2.7, -2.05),
        0.38,
        7,
        'festive'
      );
      this.podiumGroup.add(sideStrand);
    }

    const galaSnowman = createCozySnowman(0.92, 'tophat');
    galaSnowman.position.set(-3.45, 0, 1.1);
    galaSnowman.rotation.y = 0.48;
    this.podiumGroup.add(galaSnowman);

    const podiumGifts: Array<{
      x: number;
      z: number;
      rot: number;
      col: number;
      rib: number;
      size: number;
      style: 'classic' | 'striped' | 'polka';
    }> = [
      { x: 3.35, z: 0.72, rot: -0.45, col: 0xdc2626, rib: 0xffd23f, size: 0.62, style: 'striped' },
      { x: 2.92, z: 1.28, rot: 0.35, col: 0x16a34a, rib: 0xfbbf24, size: 0.48, style: 'polka' },
      { x: -2.95, z: 1.85, rot: 0.25, col: 0x2563eb, rib: 0xf8fafc, size: 0.52, style: 'classic' },
    ];
    for (const g of podiumGifts) {
      const box = createGiftBox(g.col, g.rib, g.size, g.style);
      box.position.set(g.x, 0, g.z);
      box.rotation.y = g.rot;
      this.podiumGroup.add(box);
    }

    // Celebratory Winter Snowfall on Podium Gala Stage
    const podSnowCount = 110;
    const podSnowPos = new Float32Array(podSnowCount * 3);
    for (let i = 0; i < podSnowCount; i++) {
      podSnowPos[i * 3] = (Math.random() - 0.5) * 14.0;
      podSnowPos[i * 3 + 1] = 0.2 + Math.random() * 8.8;
      podSnowPos[i * 3 + 2] = -3.5 + Math.random() * 8.5;
    }
    const podSnowGeo = new THREE.BufferGeometry();
    podSnowGeo.setAttribute('position', new THREE.BufferAttribute(podSnowPos, 3));
    const podSnowPts = new THREE.Points(
      podSnowGeo,
      new THREE.PointsMaterial({
        color: 0xeef7ff,
        map: this.getSoftParticleTexture(),
        size: 0.21,
        transparent: true,
        opacity: 0.78,
        depthWrite: false,
      })
    );
    podSnowPts.visible = this.snowfallEnabled;
    this.podiumGroup.add(podSnowPts);
    this.podiumSnowflakes = podSnowPts;

    // Sweeping golden stage volumetric spotlight cones
    const spotConeGeo = new THREE.CylinderGeometry(0.16, 2.2, 13, 20, 1, true);
    spotConeGeo.translate(0, -6.5, 0);
    const spotConfigs = [
      { x: -5.4, z: -3.2, rz: 0.42, phase: 0 },
      { x: 5.4, z: -3.2, rz: -0.42, phase: 1.6 },
      { x: -2.8, z: -5.0, rz: 0.22, phase: 3.1 },
      { x: 2.8, z: -5.0, rz: -0.22, phase: 4.5 },
    ];
    for (const sc of spotConfigs) {
      const sg = new THREE.Group();
      sg.position.set(sc.x, 11.2, sc.z);
      sg.rotation.z = sc.rz;
      const cone = new THREE.Mesh(
        spotConeGeo,
        new THREE.MeshBasicMaterial({
          color: 0xffe28a,
          transparent: true,
          opacity: 0.11,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      sg.add(cone);
      this.podiumGroup.add(sg);
      this.podiumSpotlights.push({ group: sg, baseRotZ: sc.rz, phase: sc.phase });
    }

    // Drifting golden bokeh sparkles behind podium
    const bokehCount = 54;
    const bokehPos = new Float32Array(bokehCount * 3);
    for (let i = 0; i < bokehCount; i++) {
      bokehPos[i * 3] = (Math.random() - 0.5) * 16;
      bokehPos[i * 3 + 1] = 0.5 + Math.random() * 8.2;
      bokehPos[i * 3 + 2] = -2.5 - Math.random() * 7.5;
    }
    const bokehGeo = new THREE.BufferGeometry();
    bokehGeo.setAttribute('position', new THREE.BufferAttribute(bokehPos, 3));
    const bokehPts = new THREE.Points(
      bokehGeo,
      new THREE.PointsMaterial({
        color: 0xffe699,
        map: this.getSoftParticleTexture(),
        size: 0.24,
        transparent: true,
        opacity: 0.65,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.podiumGroup.add(bokehPts);
    this.podiumBokeh = bokehPts;

    // Distant twilight gala horizon silhouettes
    const silhouetteMat = new THREE.MeshBasicMaterial({ color: 0x2a2554, fog: false });
    const rimWindowMat = new THREE.MeshBasicMaterial({ color: 0xffd166, fog: false });
    for (let i = 0; i < 16; i++) {
      const a = -Math.PI * 0.72 + (i / 15) * Math.PI * 1.44;
      const dist = 34 + (i % 3) * 4;
      const bh = 4.2 + (i % 5) * 2.1;
      const bw = 2.6 + (i % 3) * 0.9;
      const tower = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bw), silhouetteMat);
      tower.position.set(Math.sin(a) * dist, -1.5 + bh * 0.5, -Math.cos(a) * dist);
      this.podiumGroup.add(tower);
      if (i % 2 === 0) {
        const lightTop = new THREE.Mesh(new THREE.BoxGeometry(bw * 0.5, 0.24, bw * 0.5), rimWindowMat);
        lightTop.position.set(tower.position.x, tower.position.y + bh * 0.45, tower.position.z);
        this.podiumGroup.add(lightTop);
      }
    }

    const isTeamMode =
      snapshot.gameMode === 'teams' ||
      snapshot.gameMode === 'soccer' ||
      snapshot.gameMode === 'candy_heist' ||
      snapshot.gameMode === 'hockey';
    const winningTeam =
      isTeamMode && snapshot.teamScores
        ? snapshot.teamScores.red > snapshot.teamScores.blue
          ? 'red'
          : snapshot.teamScores.blue > snapshot.teamScores.red
            ? 'blue'
            : snapshot.winnerId === 'team_red'
              ? 'red'
              : snapshot.winnerId === 'team_blue'
                ? 'blue'
                : snapshot.fighters.find((f) => f.id === snapshot.winnerId)?.team ?? null
        : null;
    const bossWon =
      snapshot.gameMode === 'boss_raid' &&
      Boolean(snapshot.boss) &&
      (snapshot.winnerId === 'boss' ||
        (snapshot.boss!.hp > 0 && snapshot.boss!.action !== 'defeated'));

    const ranked: FighterSnapshot[] = [...snapshot.fighters].sort((a, b) => {
      if (winningTeam) {
        const aWin = a.team === winningTeam ? 1 : 0;
        const bWin = b.team === winningTeam ? 1 : 0;
        if (bWin !== aWin) return bWin - aWin;
      }
      if (b.score !== a.score) return b.score - a.score;
      if (a.id === snapshot.winnerId) return -1;
      if (b.id === snapshot.winnerId) return 1;
      if (a.alive !== b.alive) return a.alive ? -1 : 1;
      return b.hp - a.hp;
    });

    const concreteBaseMat = makePbrMaterial('reinforcedConcrete', {
      color: 0x525d73,
      roughness: 0.78,
      metalness: 0.06,
      repeatX: 2,
      repeatY: 1,
    });
    const stepConfigs = [
      {
        x: 0,
        h: 1.55,
        label: '1',
        plaqueAccent: '#fff3b0',
        plaqueBg: '#b45309',
        plaqueFg: '#fef08a',
        metalKey: 'brushedGoldMetal' as const,
        metalHex: 0xffd23f,
        trimHex: 0xfff3b0,
      },
      {
        x: -1.9,
        h: 1.05,
        label: '2',
        plaqueAccent: '#ffffff',
        plaqueBg: '#334155',
        plaqueFg: '#f8fafc',
        metalKey: 'rivetedNavalSteel' as const,
        metalHex: 0xd0dae6,
        trimHex: 0xf8fafc,
      },
      {
        x: 1.9,
        h: 0.72,
        label: '3',
        plaqueAccent: '#ffdfb8',
        plaqueBg: '#78350f',
        plaqueFg: '#fed7aa',
        metalKey: 'ceramicGlazeBrass' as const,
        metalHex: 0xd98a4e,
        trimHex: 0xffd6b8,
      },
    ];

    const top3 = ranked.slice(0, 3);
    for (let i = 0; i < top3.length; i++) {
      const fighter = top3[i];
      const step = stepConfigs[i];

      const pedMat = makePbrMaterial(step.metalKey, {
        color: step.metalHex,
        roughness: 0.28,
        metalness: 0.76,
      });
      const trimMat = makePbrMaterial('brushedGoldMetal', {
        color: step.trimHex,
        roughness: 0.24,
        metalness: 0.8,
      });

      // Lower concrete stepped plinth
      const plinthH = 0.2;
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(1.74, plinthH, 1.74), concreteBaseMat);
      plinth.position.set(step.x, plinthH * 0.5, 0);
      plinth.castShadow = true;
      plinth.receiveShadow = true;
      this.podiumGroup.add(plinth);

      // Brushed metal main column
      const colH = Math.max(0.4, step.h - plinthH);
      const ped = new THREE.Mesh(new THREE.BoxGeometry(1.52, colH, 1.52), pedMat);
      ped.position.set(step.x, plinthH + colH * 0.5, 0);
      ped.castShadow = true;
      ped.receiveShadow = true;
      this.podiumGroup.add(ped);

      // Beveled double crown cap (exact top alignment with step.h)
      const cap = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.14, 1.68), trimMat);
      cap.position.set(step.x, step.h, 0);
      cap.castShadow = true;
      cap.receiveShadow = true;
      this.podiumGroup.add(cap);

      // Engraved bronze/silver/gold rank number plaque on front face
      const plaqueTex = this.createPodiumPlaqueTexture(
        step.label,
        step.plaqueAccent,
        step.plaqueBg,
        step.plaqueFg
      );
      const plaqueH = i === 2 ? 0.34 : 0.48;
      const plaqueW = i === 2 ? 0.52 : 0.7;
      const plaqueFrame = new THREE.Mesh(new THREE.BoxGeometry(plaqueW + 0.08, plaqueH + 0.06, 0.05), trimMat);
      const plaqueY = plinthH + (step.h - 0.07 - plinthH) * 0.5;
      plaqueFrame.position.set(step.x, plaqueY, 0.77);
      this.podiumGroup.add(plaqueFrame);

      const plaqueFace = new THREE.Mesh(
        new THREE.PlaneGeometry(plaqueW, plaqueH),
        new THREE.MeshStandardMaterial({
          map: plaqueTex,
          roughness: 0.34,
          metalness: 0.25,
        })
      );
      plaqueFace.position.set(step.x, plaqueY, 0.8);
      this.podiumGroup.add(plaqueFace);

      if (bossWon && i === 0 && snapshot.boss) {
        const bRig = this.animalFactory.createBossRig(snapshot.boss.id);
        bRig.root.scale.setScalar(0.85);
        bRig.root.position.set(0, step.h + 0.07, -0.25);
        this.podiumGroup.add(bRig.root);
        this.podiumBossRig = bRig;
        this.podiumBossSnap = snapshot.boss;
        continue;
      }

      const rig = this.animalFactory.createRig(
        `podium-${fighter.id}`,
        normalizeAnimalId(fighter.animal),
        fighter.name,
        fighter.color,
        false,
        fighter.accessory ?? 'none',
        this.customModels,
        fighter.loadout ?? normalizeLoadout(undefined, fighter.accessory)
      );
      this.animalFactory.setRigSkin(rig, fighter.skin ?? 'classic');
      rig.root.position.set(step.x, step.h + 0.62, 0);
      rig.crownMesh.visible = !bossWon && i === 0 && rig.loadout.head !== 'crown';
      this.podiumGroup.add(rig.root);
      this.podiumEntries.push({ rig, rank: bossWon ? 2 : i, fighterId: fighter.id });
    }
  }

  private snapMenuCamera(): void {
    if (this.camera.fov !== 39) {
      this.camera.fov = 39;
      this.camera.updateProjectionMatrix();
    }
    const wide = this.camera.aspect >= 1.05;
    if (wide) {
      this.camera.position.set(-0.98, 1.38, 3.85);
      this.camera.lookAt(-0.94, 0.56, 0);
    } else {
      this.camera.position.set(0, 1.36, 4.35);
      this.camera.lookAt(0, 0.18, 0);
    }
  }

  private snapPodiumCamera(): void {
    if (this.camera.fov !== MATCH_BASE_FOV) {
      this.camera.fov = MATCH_BASE_FOV;
      this.camera.updateProjectionMatrix();
    }
    const wide = this.camera.aspect >= 1.05;
    const x = wide ? -0.95 : 0;
    const y = wide ? 2.4 : 2.1;
    this.camera.position.set(x, y, 8.8);
    this.camera.lookAt(x, 1.35, 0);
  }

  private ensureEditorGrid(): void {
    this.editorGroup.visible = true;
    if (this.editorGrid) return;
    const grid = new THREE.GridHelper(32, 32, 0x38bdf8, 0x334155);
    grid.position.set(0, -0.02, 0);
    const mats = Array.isArray(grid.material) ? grid.material : [grid.material];
    for (const mat of mats) {
      mat.transparent = true;
      mat.opacity = 0.3;
    }
    this.editorGrid = grid;
    this.editorGroup.add(grid);
  }

  private clearEditorState(): void {
    if (this.editorGrid) {
      this.editorGroup.remove(this.editorGrid);
      this.editorGrid.geometry.dispose();
      const mats = Array.isArray(this.editorGrid.material)
        ? this.editorGrid.material
        : [this.editorGrid.material];
      for (const mat of mats) mat.dispose();
      this.editorGrid = null;
    }
    this.editorGroup.visible = false;
  }

  private updateEditorCameraTransform(): void {
    const yaw = this.editorYaw;
    const pitch = THREE.MathUtils.clamp(this.editorPitch, 0.28, 1.18);
    const radius = THREE.MathUtils.clamp(this.editorRadius, 14.0, 46.0);
    const horiz = Math.cos(pitch) * radius;
    const camY = 0.8 + Math.sin(pitch) * radius;
    const sinY = Math.sin(yaw);
    const cosY = Math.cos(yaw);
    // Offset both lookAt & camera opposite screen-right so arena sits cleanly right of the left 380px dock
    const wide = this.camera.aspect >= 1.05;
    const rightBias = wide ? 3.8 : 0;
    const rightX = cosY * rightBias;
    const rightZ = -sinY * rightBias;

    this.camTargetLook.set(-rightX, 0.6, -rightZ);
    this.camTargetPos.set(sinY * horiz - rightX, camY, cosY * horiz - rightZ);
    this.camCurrentLook.copy(this.camTargetLook);
    this.camBasePos.copy(this.camTargetPos);
    this.camera.position.copy(this.camBasePos);
    this.camera.lookAt(this.camCurrentLook);
  }

  private snapEditorCamera(): void {
    if (this.camera.fov !== MATCH_BASE_FOV) {
      this.camera.fov = MATCH_BASE_FOV;
      this.camera.updateProjectionMatrix();
    }
    this.updateEditorCameraTransform();
  }

  private renderEditor(dt: number): void {
    if (!this.menuDragging) {
      if (this.editorAutoSpinPause > 0) {
        this.editorAutoSpinPause = Math.max(0, this.editorAutoSpinPause - dt);
      } else {
        this.editorYaw += dt * 0.14;
      }
    }
    this.arenaRenderer.update(null, dt, this.elapsedTime);
    this.updateWeather(dt);
    this.vfx.update(dt);
    this.flareCurrent += (0.15 - this.flareCurrent) * (1 - Math.exp(-6 * dt));
    this.updateEditorCameraTransform();
  }

  private resolveCustomThemeMap(theme: CustomMapTheme | null): MapId {
    if (theme === 'lava') return 'volcano';
    if (theme === 'space') return 'blackhole';
    if (theme === 'candy') return 'candy_factory';
    if (theme === 'ice') return 'iceberg';
    return 'pirate';
  }

  private applyMatchAtmosphere(map: MapId, customTheme: CustomMapTheme | null): void {
    const resolved = map === 'custom' ? this.resolveCustomThemeMap(customTheme) : map;
    this.applyLightingForMode(this.mode === 'editor' ? 'editor' : 'match', resolved);
    this.applyEnvironmentForKey(resolved);
    this.applyCinemaGrading(resolved);
    this.applySkyTheme(resolved);

    switch (resolved) {
      case 'submarine':
        this.applySkyPalette(0x227fe0, 0xdbf4ff, 0xb3e2fa, 54, 170);
        break;
      case 'iceberg':
        this.applySkyPalette(0x2a69bd, 0xd9f4ff, 0xc4ebff, 52, 175);
        break;
      case 'skywing':
        this.applySkyPalette(0x2a76de, 0xffe3bd, 0xd4eaff, 58, 195);
        break;
      case 'train':
        this.applySkyPalette(0xc44b3b, 0xffdca8, 0xf2b587, 55, 180);
        break;
      case 'volcano':
        this.applySkyPalette(0x29111c, 0xff6a2b, 0x6b281d, 48, 165);
        break;
      case 'stadium':
        this.applySkyPalette(0x1f6fd4, 0xd8f1ff, 0xbde4fa, 56, 185);
        break;
      case 'hotpot':
        this.applySkyPalette(0x38131d, 0xff7b42, 0x7a2b24, 48, 160);
        break;
      case 'pirate':
        this.applySkyPalette(0x1678c2, 0xccf4ff, 0x9de6f5, 56, 185);
        break;
      case 'blackhole':
        this.applySkyPalette(0x0e0726, 0x4c1d95, 0x221048, 52, 190);
        break;
      case 'candy_factory':
        this.applySkyPalette(0xf472b6, 0xfff0f7, 0xfad7e8, 52, 175);
        break;
      case 'ice_rink':
        this.applySkyPalette(0x1d4ed8, 0xe0f2fe, 0xc2e2fc, 52, 175);
        break;
      case 'gauntlet':
        this.applySkyPalette(0x1b2b6b, 0x8ea4ff, 0x6b7de0, 56, 210);
        break;
      case 'sky_tower':
        this.applySkyPalette(0x262f6e, 0xff9e7d, 0x785c8e, 56, 200);
        break;
      case 'plaza':
        this.applySkyPalette(0x2674d6, 0xffe3cd, 0xc6e8ff, 48, 165);
        break;
      case 'north_pole':
        this.applySkyPalette(0x102854, 0x7ec8e3, 0x4573a8, 52, 185);
        break;
      case 'studio':
        this.applySkyPalette(0x0b1224, 0x1c2b4d, 0x111a30, 50, 180);
        break;
      default:
        this.applySkyPalette(0x227fe0, 0xdbf4ff, 0xb3e2fa, 54, 170);
        break;
    }
  }

  private applyEnvironmentForKey(key: MapId | 'menu' | 'menu_studio' | 'podium'): void {
    if (this.graphicsQuality === 'smooth') {
      this.scene.environment = null;
      return;
    }
    const env = this.arenaRenderer.createMapEnvironment(this.renderer, key);
    this.scene.environment = env ?? this.envMapTex;
  }

  private applyCinemaGrading(key: MapId | 'menu' | 'menu_studio' | 'podium'): void {
    if (!this.cinemaPass) return;
    const tint = this.cinemaPass.uniforms['uGradeTint'].value as THREE.Vector3;
    if (key === 'hotpot' || key === 'volcano') {
      tint.set(1.05, 0.99, 0.93);
      this.cinemaPass.uniforms['uContrast'].value = 1.07;
      this.cinemaPass.uniforms['uSaturation'].value = 1.1;
      this.cinemaPass.uniforms['uVignette'].value = 0.24;
      this.cinemaPass.uniforms['uDofBlur'].value = 0.4;
    } else if (key === 'studio' || key === 'menu_studio') {
      tint.set(0.99, 1.0, 1.04);
      this.cinemaPass.uniforms['uContrast'].value = 1.08;
      this.cinemaPass.uniforms['uSaturation'].value = 1.1;
      this.cinemaPass.uniforms['uVignette'].value = 0.22;
      this.cinemaPass.uniforms['uDofBlur'].value = 0.34;
    } else if (key === 'iceberg' || key === 'ice_rink' || key === 'submarine' || key === 'north_pole') {
      tint.set(key === 'north_pole' ? 0.98 : 0.95, 1.0, 1.05);
      this.cinemaPass.uniforms['uContrast'].value = 1.06;
      this.cinemaPass.uniforms['uSaturation'].value = key === 'north_pole' ? 1.09 : 1.07;
      this.cinemaPass.uniforms['uVignette'].value = 0.2;
      this.cinemaPass.uniforms['uDofBlur'].value = 0.36;
    } else if (key === 'blackhole') {
      tint.set(0.99, 0.96, 1.07);
      this.cinemaPass.uniforms['uContrast'].value = 1.09;
      this.cinemaPass.uniforms['uSaturation'].value = 1.12;
      this.cinemaPass.uniforms['uVignette'].value = 0.26;
      this.cinemaPass.uniforms['uDofBlur'].value = 0.4;
    } else if (key === 'gauntlet') {
      tint.set(1.01, 1.0, 1.04);
      this.cinemaPass.uniforms['uContrast'].value = 1.06;
      this.cinemaPass.uniforms['uSaturation'].value = 1.12;
      this.cinemaPass.uniforms['uVignette'].value = 0.18;
      this.cinemaPass.uniforms['uDofBlur'].value = 0.34;
    } else if (key === 'sky_tower') {
      tint.set(1.02, 1.0, 1.02);
      this.cinemaPass.uniforms['uContrast'].value = 1.06;
      this.cinemaPass.uniforms['uSaturation'].value = 1.1;
      this.cinemaPass.uniforms['uVignette'].value = 0.21;
      this.cinemaPass.uniforms['uDofBlur'].value = 0.36;
    } else if (key === 'candy_factory' || key === 'stadium' || key === 'plaza') {
      tint.set(1.02, 1.0, 1.01);
      this.cinemaPass.uniforms['uContrast'].value = 1.05;
      this.cinemaPass.uniforms['uSaturation'].value = 1.09;
      this.cinemaPass.uniforms['uVignette'].value = key === 'plaza' ? 0.15 : 0.18;
      this.cinemaPass.uniforms['uDofBlur'].value = 0.35;
    } else if (key === 'train' || key === 'skywing' || key === 'pirate') {
      tint.set(1.03, 1.01, 0.96);
      this.cinemaPass.uniforms['uContrast'].value = 1.05;
      this.cinemaPass.uniforms['uSaturation'].value = 1.08;
      this.cinemaPass.uniforms['uVignette'].value = 0.2;
      this.cinemaPass.uniforms['uDofBlur'].value = 0.38;
    } else {
      tint.set(1.01, 1.01, 1.0);
      this.cinemaPass.uniforms['uContrast'].value = 1.04;
      this.cinemaPass.uniforms['uSaturation'].value = 1.05;
      this.cinemaPass.uniforms['uVignette'].value = 0.14;
      this.cinemaPass.uniforms['uDofBlur'].value = 0.44;
    }
  }

  private applyLightingForMode(mode: SceneMode, map?: MapId): void {
    const modeFov = mode === 'menu' ? 39 : mode === 'match' ? MATCH_BASE_FOV : 45;
    if (Math.abs(this.camera.fov - modeFov) > 0.01) {
      this.camera.fov = modeFov;
      this.camera.updateProjectionMatrix();
    }

    this.shadowCentroid.set(0, 0, 0);
    this.sunLight.target.position.set(0, 0, 0);
    this.sunLight.target.updateMatrixWorld();

    if (mode === 'menu') {
      if (this.menuStageTheme === 'studio') {
        this.renderer.toneMappingExposure = 1.08;
        this.hemiLight.color.setHex(0x8ec5fc);
        this.hemiLight.groundColor.setHex(0x24314f);
        this.sunLight.color.setHex(0xfff0d6);
        this.rimLight.color.setHex(0x38bdf8);
        this.fillLight.color.setHex(0xfef08a);

        this.sunLight.intensity = 2.15;
        this.hemiLight.intensity = 0.92;
        this.rimLight.intensity = 1.32;
        this.fillLight.intensity = 0.48;
      } else {
        // Cozy Winter Twilight: warm golden sun + hearth bounce with crisp cool winter-blue rim light
        this.renderer.toneMappingExposure = 1.06;
        this.hemiLight.color.setHex(0x8bb6f0);
        this.hemiLight.groundColor.setHex(0xffcf9e);
        this.sunLight.color.setHex(0xffe0b8);
        this.rimLight.color.setHex(0x7dd3fc);
        this.fillLight.color.setHex(0xdbeeff);

        this.sunLight.intensity = 1.95;
        this.hemiLight.intensity = 0.94;
        this.rimLight.intensity = 1.06;
        this.fillLight.intensity = 0.44;
      }
      this.sunBaseOffset.set(12, 22, 14);
      this.sunLight.position.copy(this.sunBaseOffset);
      this.currentShadowSpan = 16;
      this.sunLight.shadow.camera.left = -16;
      this.sunLight.shadow.camera.right = 16;
      this.sunLight.shadow.camera.top = 16;
      this.sunLight.shadow.camera.bottom = -16;
      this.sunLight.shadow.camera.far = 65;
      this.sunLight.shadow.camera.updateProjectionMatrix();
      if (this.scene.fog instanceof THREE.Fog) {
        this.scene.fog.near = 38;
        this.scene.fog.far = 98;
      }
    } else if (mode === 'podium') {
      this.renderer.toneMappingExposure = 1.07;
      this.hemiLight.color.setHex(0xb6ecff);
      this.hemiLight.groundColor.setHex(0xffdca8);
      this.sunLight.color.setHex(0xfff6e6);
      this.rimLight.color.setHex(0xffe2c6);
      this.fillLight.color.setHex(0xdbeeff);

      this.sunLight.intensity = 2.1;
      this.hemiLight.intensity = 1.0;
      this.rimLight.intensity = 1.16;
      this.fillLight.intensity = 0.46;
      this.sunBaseOffset.set(12, 22, 14);
      this.sunLight.position.copy(this.sunBaseOffset);
      this.currentShadowSpan = 16;
      this.sunLight.shadow.camera.left = -16;
      this.sunLight.shadow.camera.right = 16;
      this.sunLight.shadow.camera.top = 16;
      this.sunLight.shadow.camera.bottom = -16;
      this.sunLight.shadow.camera.far = 65;
      this.sunLight.shadow.camera.updateProjectionMatrix();
      if (this.scene.fog instanceof THREE.Fog) {
        this.scene.fog.near = 38;
        this.scene.fog.far = 98;
      }
    } else {
      const isSnowyMap =
        map === 'north_pole' || map === 'plaza' || map === 'iceberg' || map === 'ice_rink';
      this.renderer.toneMappingExposure = isSnowyMap ? 1.04 : 1.06;
      this.sunBaseOffset.set(map === 'train' ? 20 : 18, map === 'train' ? 22 : 28, map === 'train' ? 16 : 18);
      this.sunLight.position.copy(this.sunBaseOffset);
      if (map === 'volcano') {
        this.hemiLight.color.setHex(0xff9a62);
        this.hemiLight.groundColor.setHex(0xff4500);
        this.hemiLight.intensity = 1.08;
        this.sunLight.color.setHex(0xffb478);
        this.sunLight.intensity = 1.92;
        this.rimLight.color.setHex(0xff6b24);
        this.rimLight.intensity = 1.02;
        this.fillLight.color.setHex(0xc45638);
        this.fillLight.intensity = 0.42;
      } else if (map === 'train') {
        this.hemiLight.color.setHex(0xffcda3);
        this.hemiLight.groundColor.setHex(0x8c4732);
        this.hemiLight.intensity = 0.98;
        this.sunLight.color.setHex(0xffd7a3);
        this.sunLight.intensity = 2.24;
        this.sunLight.position.set(20, 22, 16);
        this.rimLight.color.setHex(0xff9a62);
        this.rimLight.intensity = 0.9;
        this.fillLight.color.setHex(0xffdfc2);
        this.fillLight.intensity = 0.38;
      } else if (map === 'skywing') {
        this.hemiLight.color.setHex(0xc4e2ff);
        this.hemiLight.groundColor.setHex(0xffcba4);
        this.hemiLight.intensity = 1.0;
        this.sunLight.color.setHex(0xffe6c2);
        this.sunLight.intensity = 2.15;
        this.rimLight.color.setHex(0xffcaa0);
        this.rimLight.intensity = 0.84;
        this.fillLight.color.setHex(0xdfefff);
        this.fillLight.intensity = 0.38;
      } else if (map === 'iceberg') {
        this.hemiLight.color.setHex(0xbfe7ff);
        this.hemiLight.groundColor.setHex(0x7aa7cf);
        this.hemiLight.intensity = 1.02;
        this.sunLight.color.setHex(0xf4faff);
        this.sunLight.intensity = 2.02;
        this.rimLight.color.setHex(0x9be7ff);
        this.rimLight.intensity = 0.78;
        this.fillLight.color.setHex(0xd8f3ff);
        this.fillLight.intensity = 0.42;
      } else if (map === 'stadium') {
        this.hemiLight.color.setHex(0xbef0ff);
        this.hemiLight.groundColor.setHex(0x68c46e);
        this.hemiLight.intensity = 1.04;
        this.sunLight.color.setHex(0xfff8ea);
        this.sunLight.intensity = 2.16;
        this.rimLight.color.setHex(0xffe6b8);
        this.rimLight.intensity = 0.78;
        this.fillLight.color.setHex(0xdbeeff);
        this.fillLight.intensity = 0.4;
      } else if (map === 'hotpot') {
        this.hemiLight.color.setHex(0xffcf9e);
        this.hemiLight.groundColor.setHex(0xff5a2a);
        this.hemiLight.intensity = 1.04;
        this.sunLight.color.setHex(0xffdfb8);
        this.sunLight.intensity = 1.98;
        this.rimLight.color.setHex(0xff7b42);
        this.rimLight.intensity = 0.94;
        this.fillLight.color.setHex(0xffdfc4);
        this.fillLight.intensity = 0.42;
      } else if (map === 'pirate') {
        this.hemiLight.color.setHex(0xc4f2ff);
        this.hemiLight.groundColor.setHex(0x2094a8);
        this.hemiLight.intensity = 1.04;
        this.sunLight.color.setHex(0xfff6dc);
        this.sunLight.intensity = 2.14;
        this.rimLight.color.setHex(0xffe1b5);
        this.rimLight.intensity = 0.86;
        this.fillLight.color.setHex(0xd4f6ff);
        this.fillLight.intensity = 0.4;
      } else if (map === 'blackhole') {
        this.hemiLight.color.setHex(0x8ea8ff);
        this.hemiLight.groundColor.setHex(0x3e1e68);
        this.hemiLight.intensity = 1.08;
        this.sunLight.color.setHex(0xe8edff);
        this.sunLight.intensity = 2.05;
        this.rimLight.color.setHex(0xa855f7);
        this.rimLight.intensity = 1.12;
        this.fillLight.color.setHex(0x7dd3fc);
        this.fillLight.intensity = 0.46;
      } else if (map === 'candy_factory') {
        this.hemiLight.color.setHex(0xffe6f2);
        this.hemiLight.groundColor.setHex(0xffc2d4);
        this.hemiLight.intensity = 1.06;
        this.sunLight.color.setHex(0xfff9f0);
        this.sunLight.intensity = 2.16;
        this.rimLight.color.setHex(0xffd6e0);
        this.rimLight.intensity = 0.82;
        this.fillLight.color.setHex(0xe0f2fe);
        this.fillLight.intensity = 0.44;
      } else if (map === 'ice_rink') {
        this.hemiLight.color.setHex(0xe2f2ff);
        this.hemiLight.groundColor.setHex(0x93c5fd);
        this.hemiLight.intensity = 1.08;
        this.sunLight.color.setHex(0xf8fbff);
        this.sunLight.intensity = 2.18;
        this.rimLight.color.setHex(0x7dd3fc);
        this.rimLight.intensity = 0.88;
        this.fillLight.color.setHex(0xdbeafe);
        this.fillLight.intensity = 0.45;
      } else if (map === 'gauntlet') {
        this.hemiLight.color.setHex(0xaed8ff);
        this.hemiLight.groundColor.setHex(0x6366f1);
        this.hemiLight.intensity = 1.08;
        this.sunLight.color.setHex(0xfff5e0);
        this.sunLight.intensity = 2.22;
        this.rimLight.color.setHex(0x38e8ff);
        this.rimLight.intensity = 0.96;
        this.fillLight.color.setHex(0xf472b6);
        this.fillLight.intensity = 0.38;
      } else if (map === 'sky_tower') {
        this.hemiLight.color.setHex(0xd4e8ff);
        this.hemiLight.groundColor.setHex(0xffb48a);
        this.hemiLight.intensity = 1.06;
        this.sunLight.color.setHex(0xffeacc);
        this.sunLight.intensity = 2.16;
        this.rimLight.color.setHex(0x5be0c2);
        this.rimLight.intensity = 0.98;
        this.fillLight.color.setHex(0xffd29d);
        this.fillLight.intensity = 0.44;
      } else if (map === 'plaza') {
        // Christmas Snow Village Square: crisp snow ground bounce & warm golden holiday sun
        this.hemiLight.color.setHex(0xcbeeff);
        this.hemiLight.groundColor.setHex(0xdbeafe);
        this.hemiLight.intensity = 1.02;
        this.sunLight.color.setHex(0xffeacc);
        this.sunLight.intensity = 2.08;
        this.rimLight.color.setHex(0x93c5fd);
        this.rimLight.intensity = 0.92;
        this.fillLight.color.setHex(0xffe8d6);
        this.fillLight.intensity = 0.44;
      } else if (map === 'north_pole') {
        this.hemiLight.color.setHex(0x9ecbff);
        this.hemiLight.groundColor.setHex(0xdbeafe);
        this.hemiLight.intensity = 1.02;
        this.sunLight.color.setHex(0xffe4b8);
        this.sunLight.intensity = 2.08;
        this.rimLight.color.setHex(0x7dd3fc);
        this.rimLight.intensity = 1.06;
        this.fillLight.color.setHex(0xffe8cc);
        this.fillLight.intensity = 0.45;
      } else if (map === 'studio') {
        this.hemiLight.color.setHex(0x90c8ff);
        this.hemiLight.groundColor.setHex(0x1c253d);
        this.hemiLight.intensity = 0.98;
        this.sunLight.color.setHex(0xfff1d6);
        this.sunLight.intensity = 2.22;
        this.rimLight.color.setHex(0x38bdf8);
        this.rimLight.intensity = 1.24;
        this.fillLight.color.setHex(0xfde68a);
        this.fillLight.intensity = 0.46;
      } else {
        this.hemiLight.color.setHex(0xb6ecff);
        this.hemiLight.groundColor.setHex(0x4b87a8);
        this.hemiLight.intensity = 0.98;
        this.sunLight.color.setHex(0xfff6e6);
        this.sunLight.intensity = 2.08;
        this.rimLight.color.setHex(0xc8f0ff);
        this.rimLight.intensity = 0.72;
        this.fillLight.color.setHex(0xdbeeff);
        this.fillLight.intensity = 0.38;
      }

      const shadowSpan = map === 'gauntlet' ? 20 : 15.5;
      this.currentShadowSpan = shadowSpan;
      this.sunLight.shadow.camera.left = -shadowSpan;
      this.sunLight.shadow.camera.right = shadowSpan;
      this.sunLight.shadow.camera.top = shadowSpan;
      this.sunLight.shadow.camera.bottom = -shadowSpan;
      this.sunLight.shadow.camera.far = map === 'gauntlet' ? 96 : map === 'sky_tower' ? 90 : 78;
      this.sunLight.shadow.camera.updateProjectionMatrix();
    }
    this.baseModeExposure = this.renderer.toneMappingExposure;
    this.baseModeRimIntensity = this.rimLight.intensity;
    this.applyQualityLightingBoost();
  }

  private applyQualityLightingBoost(): void {
    // On 'high' (where EffectComposer + cinemaPass are bypassed for locked 60 FPS),
    // add subtle exposure warmth & crisp rim separation so plush coats & arenas pop like Ultra.
    if (this.graphicsQuality === 'high') {
      this.renderer.toneMappingExposure = this.baseModeExposure + 0.045;
      this.rimLight.intensity = this.baseModeRimIntensity * 1.12;
    } else {
      this.renderer.toneMappingExposure = this.baseModeExposure;
      this.rimLight.intensity = this.baseModeRimIntensity;
    }
  }

  private applySkyTheme(key: MapId | 'menu' | 'menu_studio' | 'podium'): void {
    const u = this.skyUniforms;
    if (key === 'studio' || key === 'menu_studio') {
      u.uSunDir.value.set(0.15, 0.35, -0.92).normalize();
      u.uSunColor.value.setHex(0x7dd3fc);
      u.uSunSize.value = 0.046;
      u.uCloudAmount.value = 0.14;
      u.uCloudColor.value.setHex(0x1e293b);
      u.uStarAmount.value = 0.55;
      u.uNebulaColor.value.setHex(0x2563eb);
    } else if (key === 'blackhole') {
      u.uSunDir.value.set(0.0, 0.42, -0.9).normalize();
      u.uSunColor.value.setHex(0xc084fc);
      u.uSunSize.value = 0.072;
      u.uCloudAmount.value = 0.08;
      u.uCloudColor.value.setHex(0x4c1d95);
      u.uStarAmount.value = 1.0;
      u.uNebulaColor.value.setHex(0x7c3aed);
    } else if (key === 'volcano') {
      u.uSunDir.value.set(-0.45, 0.22, -0.86).normalize();
      u.uSunColor.value.setHex(0xff7b29);
      u.uSunSize.value = 0.056;
      u.uCloudAmount.value = 0.58;
      u.uCloudColor.value.setHex(0x4a2420);
      u.uStarAmount.value = 0.25;
      u.uNebulaColor.value.setHex(0xd9381e);
    } else if (key === 'iceberg') {
      u.uSunDir.value.set(0.35, 0.34, -0.87).normalize();
      u.uSunColor.value.setHex(0xd9f4ff);
      u.uSunSize.value = 0.048;
      u.uCloudAmount.value = 0.34;
      u.uCloudColor.value.setHex(0xe8f9ff);
      u.uStarAmount.value = 0.62;
      u.uNebulaColor.value.setHex(0x2dd4bf);
    } else if (key === 'ice_rink') {
      u.uSunDir.value.set(-0.2, 0.48, -0.85).normalize();
      u.uSunColor.value.setHex(0x93c5fd);
      u.uSunSize.value = 0.042;
      u.uCloudAmount.value = 0.22;
      u.uCloudColor.value.setHex(0xcbe5ff);
      u.uStarAmount.value = 0.68;
      u.uNebulaColor.value.setHex(0x38bdf8);
    } else if (key === 'skywing') {
      u.uSunDir.value.set(0.55, 0.19, -0.81).normalize();
      u.uSunColor.value.setHex(0xffcf78);
      u.uSunSize.value = 0.068;
      u.uCloudAmount.value = 0.66;
      u.uCloudColor.value.setHex(0xfff1dc);
      u.uStarAmount.value = 0.08;
      u.uNebulaColor.value.setHex(0xf97316);
    } else if (key === 'train') {
      u.uSunDir.value.set(0.62, 0.2, -0.76).normalize();
      u.uSunColor.value.setHex(0xffb35c);
      u.uSunSize.value = 0.064;
      u.uCloudAmount.value = 0.42;
      u.uCloudColor.value.setHex(0xffdfc2);
      u.uStarAmount.value = 0.08;
      u.uNebulaColor.value.setHex(0xea580c);
    } else if (key === 'hotpot') {
      u.uSunDir.value.set(-0.35, 0.28, -0.89).normalize();
      u.uSunColor.value.setHex(0xffa654);
      u.uSunSize.value = 0.05;
      u.uCloudAmount.value = 0.3;
      u.uCloudColor.value.setHex(0x702d28);
      u.uStarAmount.value = 0.45;
      u.uNebulaColor.value.setHex(0xf97316);
    } else if (key === 'candy_factory') {
      u.uSunDir.value.set(0.4, 0.38, -0.84).normalize();
      u.uSunColor.value.setHex(0xffe6f2);
      u.uSunSize.value = 0.054;
      u.uCloudAmount.value = 0.56;
      u.uCloudColor.value.setHex(0xfff5fa);
      u.uStarAmount.value = 0.22;
      u.uNebulaColor.value.setHex(0xf472b6);
    } else if (key === 'pirate' || key === 'submarine' || key === 'stadium') {
      u.uSunDir.value.set(0.45, 0.42, -0.78).normalize();
      u.uSunColor.value.setHex(0xfff2c2);
      u.uSunSize.value = 0.048;
      u.uCloudAmount.value = 0.52;
      u.uCloudColor.value.setHex(0xffffff);
      u.uStarAmount.value = 0.0;
      u.uNebulaColor.value.setHex(0x60a5fa);
    } else if (key === 'gauntlet') {
      u.uSunDir.value.set(0.32, 0.36, -0.88).normalize();
      u.uSunColor.value.setHex(0xffd4f0);
      u.uSunSize.value = 0.056;
      u.uCloudAmount.value = 0.38;
      u.uCloudColor.value.setHex(0xe0e7ff);
      u.uStarAmount.value = 0.35;
      u.uNebulaColor.value.setHex(0x38bdf8);
    } else if (key === 'sky_tower') {
      u.uSunDir.value.set(-0.42, 0.24, -0.87).normalize();
      u.uSunColor.value.setHex(0xffbe82);
      u.uSunSize.value = 0.064;
      u.uCloudAmount.value = 0.64;
      u.uCloudColor.value.setHex(0xffe6d6);
      u.uStarAmount.value = 0.26;
      u.uNebulaColor.value.setHex(0xa855f7);
    } else if (key === 'plaza') {
      u.uSunDir.value.set(-0.36, 0.28, -0.89).normalize();
      u.uSunColor.value.setHex(0xffd5aa);
      u.uSunSize.value = 0.056;
      u.uCloudAmount.value = 0.44;
      u.uCloudColor.value.setHex(0xfff2ec);
      u.uStarAmount.value = 0.14;
      u.uNebulaColor.value.setHex(0xf472b6);
    } else if (key === 'north_pole') {
      u.uSunDir.value.set(-0.38, 0.25, -0.89).normalize();
      u.uSunColor.value.setHex(0xffd08a);
      u.uSunSize.value = 0.052;
      u.uCloudAmount.value = 0.34;
      u.uCloudColor.value.setHex(0xdbeafe);
      u.uStarAmount.value = 0.72;
      u.uNebulaColor.value.setHex(0x34d399);
    } else if (key === 'podium') {
      u.uSunDir.value.set(0.0, 0.24, -0.97).normalize();
      u.uSunColor.value.setHex(0xffd27a);
      u.uSunSize.value = 0.062;
      u.uCloudAmount.value = 0.36;
      u.uCloudColor.value.setHex(0xffe2c2);
      u.uStarAmount.value = 0.78;
      u.uNebulaColor.value.setHex(0x8b5cf6);
    } else {
      // Cozy Winter Twilight sky vista for Christmas Home Menu
      u.uSunDir.value.set(-0.42, 0.16, -0.89).normalize();
      u.uSunColor.value.setHex(0xffb870);
      u.uSunSize.value = 0.06;
      u.uCloudAmount.value = 0.36;
      u.uCloudColor.value.setHex(0xffe6d4);
      u.uStarAmount.value = 0.45;
      u.uNebulaColor.value.setHex(0x6366f1);
    }
  }

  private applySkyPalette(
    topHex: number,
    bottomHex: number,
    fogHex: number,
    fogNear?: number,
    fogFar?: number
  ): void {
    this.skyUniforms.topColor.value.setHex(topHex);
    this.skyUniforms.bottomColor.value.setHex(bottomHex);
    this.scene.background = new THREE.Color(fogHex);
    if (this.scene.fog instanceof THREE.Fog) {
      this.scene.fog.color.setHex(fogHex);
      if (fogNear !== undefined) this.scene.fog.near = fogNear;
      if (fogFar !== undefined) this.scene.fog.far = fogFar;
    }
  }

  private clearMenuState(): void {
    if (this.menuRig && this.menuTurntable) {
      this.menuTurntable.remove(this.menuRig.root);
      this.animalFactory.disposeRig(this.menuRig);
      this.menuRig = null;
    }
    if (this.menuMotes) {
      this.menuGroup.remove(this.menuMotes);
      this.menuMotes.geometry.dispose();
      (this.menuMotes.material as THREE.Material).dispose();
      this.menuMotes = null;
    }
    if (this.menuSnowflakes) {
      this.menuGroup.remove(this.menuSnowflakes);
      this.menuSnowflakes.geometry.dispose();
      (this.menuSnowflakes.material as THREE.Material).dispose();
      this.menuSnowflakes = null;
    }
    disposeHierarchy(this.menuGroup);
    this.menuGroup.clear();
    delete this.menuGroup.userData.__xmasAnimCache;
    this.menuTurntable = null;
    this.menuClouds = [];
    this.menuGrassTufts = [];
    this.menuStudioSpotBeams = [];
    this.menuLanternLight = null;
    this.menuLanternCoreMat = null;
    this.menuPreviewMove = 'idle';
    this.menuPreviewElapsed = 0;
    this.menuPreviewDuration = 0;
    this.menuPreviewStage = 0;
    this.vfx.clear();
  }

  private buildStudioMenuDiorama(turntable: THREE.Group): void {
    const ditherTex = getStudioTexture('ditherNoise');
    const spotTex = getStudioTexture('spotFalloff');

    const plinthMat = makePbrMaterial('reinforcedConcrete', {
      color: 0x1e2538,
      roughness: 0.4,
      metalness: 0.25,
      repeatX: 2,
      repeatY: 2,
    });
    if (ditherTex) {
      plinthMat.bumpMap = ditherTex;
      plinthMat.bumpScale = 0.01;
    }

    const blockMat = makePbrMaterial('brushedSciFiCarbon', {
      color: 0x2b364d,
      roughness: 0.42,
      metalness: 0.32,
    });
    const steelMat = makePbrMaterial('rivetedNavalSteel', {
      color: 0x334155,
      roughness: 0.32,
      metalness: 0.78,
    });
    const goldMat = makePbrMaterial('brushedGoldMetal', {
      color: 0xfbbf24,
      roughness: 0.24,
      metalness: 0.86,
    });
    const cyanGlowMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 1.05,
      roughness: 0.25,
    });

    // Curved cyclorama backdrop from pack_02_studio_stage/stage_backdrop_plane.glb
    const cyclorama = createStudioCycloramaBackdrop({
      widthScale: 0.075,
      depthScale: 0.085,
      heightScale: 0.075,
      colorHex: 0x162038,
      emissiveHex: 0x080f1f,
      opacity: 0.94,
    });
    cyclorama.position.set(0, -0.58, -1.6);
    this.menuGroup.add(cyclorama);

    // Circular studio stage base (static) + rotating centerpiece disc (top strictly +0.006 for MENU_PATIO_ROOT_FLOOR_Y)
    const stageBase = new THREE.Mesh(
      new THREE.CylinderGeometry(1.52, 1.56, 0.28, 36),
      blockMat
    );
    stageBase.position.y = -0.14;
    stageBase.receiveShadow = true;
    stageBase.castShadow = true;
    this.menuGroup.add(stageBase);

    const centerDisc = new THREE.Mesh(
      new THREE.CylinderGeometry(0.86, 0.9, 0.028, 32),
      plinthMat
    );
    centerDisc.position.y = -0.008;
    centerDisc.receiveShadow = true;
    turntable.add(centerDisc);

    const goldRing = new THREE.Mesh(new THREE.TorusGeometry(0.88, 0.032, 10, 36), goldMat);
    goldRing.rotation.x = Math.PI / 2;
    goldRing.position.y = 0.004;
    turntable.add(goldRing);

    const outerGlowRing = new THREE.Mesh(new THREE.TorusGeometry(1.5, 0.036, 10, 42), cyanGlowMat);
    outerGlowRing.rotation.x = Math.PI / 2;
    outerGlowRing.position.y = -0.01;
    this.menuGroup.add(outerGlowRing);

    const spotPool = createStudioSpotPool(0.84, 0x38bdf8, 0.36);
    spotPool.position.y = 0.008;
    turntable.add(spotPool);

    // Surrounding Studio Pedestal Blocks (static on menuGroup so 360° hero rotation stays unobstructed)
    const decoBlocks = [
      { x: -1.04, z: -0.55, sx: 0.44, sy: 0.42, sz: 0.42, ry: 0.28, rz: 0.04, col: 0x38bdf8 },
      { x: 1.04, z: -0.55, sx: 0.44, sy: 0.56, sz: 0.42, ry: -0.28, rz: -0.04, col: 0xfbbf24 },
      { x: -0.92, z: 0.46, sx: 0.34, sy: 0.24, sz: 0.34, ry: -0.18, rz: 0, col: 0x38bdf8 },
      { x: 0.92, z: 0.46, sx: 0.34, sy: 0.28, sz: 0.34, ry: 0.18, rz: 0, col: 0xfbbf24 },
    ];
    for (const db of decoBlocks) {
      const box = new THREE.Mesh(getStudioPrimitiveGeometry('prim_box'), blockMat);
      box.scale.set(db.sx, db.sy, db.sz);
      box.position.set(db.x, db.sy * 0.5 - 0.01, db.z);
      box.rotation.set(0, db.ry, db.rz);
      box.castShadow = true;
      box.receiveShadow = true;
      this.menuGroup.add(box);

      const orb = new THREE.Mesh(
        getStudioPrimitiveGeometry('shader_geosphere'),
        new THREE.MeshStandardMaterial({
          color: 0xe0f2fe,
          emissive: db.col,
          emissiveIntensity: 1.05,
          roughness: 0.2,
        })
      );
      orb.scale.setScalar(0.11);
      orb.position.set(db.x, db.sy + 0.12, db.z);
      this.menuGroup.add(orb);
    }

    // Studio truss pillars + Fluffy Brawl Studio miniature marquee (static behind hero on menuGroup)
    for (const sx of [-1, 1]) {
      const pillar = new THREE.Mesh(getStudioPrimitiveGeometry('shader_capsule_bevel'), steelMat);
      pillar.scale.set(0.045, 0.36, 0.045);
      pillar.position.set(sx * 0.95, 0.72, -1.08);
      this.menuGroup.add(pillar);
    }
    const cross = new THREE.Mesh(getStudioPrimitiveGeometry('shader_capsule_bevel'), steelMat);
    cross.rotation.z = Math.PI / 2;
    cross.scale.set(0.04, 0.52, 0.04);
    cross.position.set(0, 1.38, -1.08);
    this.menuGroup.add(cross);

    const sign = createFluffyStudioMarqueeSign('FLUFFY BRAWL', 'STUDIO');
    sign.scale.setScalar(0.22);
    sign.position.set(0, 1.15, -1.12);
    this.menuGroup.add(sign);

    // Overhead volumetric spotlight cones (static overhead studio rig)
    const coneGeo = new THREE.CylinderGeometry(0.05, 0.65, 2.2, 16, 1, true);
    coneGeo.translate(0, -1.1, 0);
    for (const sc of [
      { x: -0.62, rz: -0.26, col: 0x38bdf8, phase: 0 },
      { x: 0.62, rz: 0.26, col: 0xfef08a, phase: 1.8 },
    ]) {
      const sg = new THREE.Group();
      sg.position.set(sc.x, 1.48, -0.96);
      sg.rotation.z = sc.rz;
      sg.rotation.x = 0.42;
      const cone = new THREE.Mesh(
        coneGeo,
        new THREE.MeshBasicMaterial({
          color: sc.col,
          map: spotTex ?? null,
          transparent: true,
          opacity: 0.14,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      sg.add(cone);
      this.menuGroup.add(sg);
      this.menuStudioSpotBeams.push({ group: sg, baseRotZ: sc.rz, phase: sc.phase });
    }

    const studioKeyLight = new THREE.PointLight(
      0x7dd3fc,
      this.graphicsQuality !== 'smooth' ? 1.25 : 0,
      4.8,
      1.5
    );
    studioKeyLight.position.set(0.65, 0.95, 0.65);
    studioKeyLight.visible = this.graphicsQuality !== 'smooth';
    this.menuGroup.add(studioKeyLight);
    this.menuLanternLight = studioKeyLight;

    // Gentle floating cyan/gold studio bokeh motes
    const moteCount = 30;
    const motePos = new Float32Array(moteCount * 3);
    for (let i = 0; i < moteCount; i++) {
      const angle = Math.random() * Math.PI * 2;
      const rad = 0.5 + Math.random() * 1.65;
      motePos[i * 3] = Math.cos(angle) * rad;
      motePos[i * 3 + 1] = -0.15 + Math.random() * 2.1;
      motePos[i * 3 + 2] = Math.sin(angle) * rad;
    }
    const moteGeo = new THREE.BufferGeometry();
    moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
    const moteMat = new THREE.PointsMaterial({
      color: 0x7dd3fc,
      map: this.getSoftParticleTexture(),
      size: 0.08,
      transparent: true,
      opacity: 0.68,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const motes = new THREE.Points(moteGeo, moteMat);
    this.menuGroup.add(motes);
    this.menuMotes = motes;
  }

  private clearMatchState(): void {
    this.photoMode = false;
    this.clearWeatherState();
    this.arenaRenderer.clear();
    for (const rig of this.fighterRigs.values()) {
      this.matchGroup.remove(rig.root);
      this.animalFactory.disposeRig(rig);
    }
    this.fighterRigs.clear();
    this.fighterInterp.clear();

    for (const visual of this.weaponVisuals.values()) {
      this.matchGroup.remove(visual.root);
      this.weaponFactory.disposeWeaponVisual(visual);
    }
    this.weaponVisuals.clear();

    this.weaponFactory.clearProjectiles(this.matchGroup);
    this.weaponFactory.clearCandies(this.matchGroup);
    this.weaponFactory.clearCrates(this.matchGroup);
    this.arenaRenderer.syncPoisonFog(null);
    this.arenaRenderer.syncBossTelegraphs(null);
    this.arenaRenderer.syncDestructibleTiles([]);
    this.vfx.syncBossLasers(null);

    if (this.bossRig) {
      this.matchGroup.remove(this.bossRig.root);
      this.animalFactory.disposeBossRig(this.bossRig);
      this.bossRig = null;
    }
    this.activeCustomMapKey = '';
    this.lastCustomMapRef = undefined;
    this.activeCustomTheme = null;

    if (this.ballVisual) {
      this.matchGroup.remove(this.ballVisual.root);
      disposeBallVisual(this.ballVisual);
      this.ballVisual = null;
    }

    this.arenaRenderer.updateKothZone(null, 0);
    this.slowMoTimer = 0;
    this.slowMoFocus.set(0, 0.5, 0);
    this.shutterFlashTimer = 0;
    this.podiumZoomPulse = 0;
    this.shutterPlane.visible = false;
    this.latestHazard = null;
    this.lastSnapshotRef = null;
    this.lastSnapshotTick = -1;
    this.lastSnapshotSimDt = 1 / 60;
    this.snapshotAge = 0;
    this.netIntervalAvg = 1 / 60;
    this.netIntervalJitter = 0;
    this.shadowFrameCounter = 0;
    this.prevPredInput = null;
    this.pendingPredInputs = [];
    this.localPredAction = null;
    this.localPredTimer = 0;
    this.localPredHand = 'left';
    this.localPredMoveVariant = 0;
    this.localPredComboStep = 0;
    this.localPredComboWindow = 0;
    this.localPredKickStep = 0;
    this.localPredKickWindow = 0;
    this.localPredWeaponStep = 0;
    this.localPredPunchHold = 0;
    this.shakeIntensity = 0;
    this.hitstopTimer = 0;
    this.isReplayMode = false;
    this.replayFocusPos = null;
    this.speedLinesTarget = 0;
    this.speedLinesCurrent = 0;
    this.chromaticPulse = 0;
    this.flareTarget = 0;
    this.flareCurrent = 0;
    this.letterboxCurrent = 0;
    this.roundIntroTimer = 0;
    this.lastIntroRound = -1;
    this.fovKick = 0;
    this.dutchRoll = 0;
    this.shadowCentroid.set(0, 0, 0);
    this.sunLight.target.position.set(0, 0, 0);
    this.sunLight.target.updateMatrixWorld();
  }

  private clearPodiumState(): void {
    for (const entry of this.podiumEntries) {
      this.podiumGroup.remove(entry.rig.root);
      this.animalFactory.disposeRig(entry.rig);
    }
    this.podiumEntries = [];
    if (this.podiumBossRig) {
      this.podiumGroup.remove(this.podiumBossRig.root);
      this.animalFactory.disposeBossRig(this.podiumBossRig);
      this.podiumBossRig = null;
    }
    this.podiumBossSnap = null;
    this.podiumEmote = null;
    this.podiumEmoteTimer = 0;
    this.podiumEmoteTargetId = null;
    this.podiumSpotlights = [];
    if (this.podiumBokeh) {
      this.podiumGroup.remove(this.podiumBokeh);
      this.podiumBokeh.geometry.dispose();
      (this.podiumBokeh.material as THREE.Material).dispose();
      this.podiumBokeh = null;
    }
    if (this.podiumSnowflakes) {
      this.podiumGroup.remove(this.podiumSnowflakes);
      this.podiumSnowflakes.geometry.dispose();
      (this.podiumSnowflakes.material as THREE.Material).dispose();
      this.podiumSnowflakes = null;
    }
    disposeHierarchy(this.podiumGroup);
    this.podiumGroup.clear();
    delete this.podiumGroup.userData.__xmasAnimCache;
  }

  private getSoftParticleTexture(): THREE.CanvasTexture {
    if (this.softParticleTexture) return this.softParticleTexture;
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext('2d')!;
    const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.45, 'rgba(255,255,255,0.7)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.softParticleTexture = tagSharedPbr(tex);
    return this.softParticleTexture;
  }

  private clearWeatherState(): void {
    this.weatherGroup.traverse((obj) => {
      if (obj instanceof THREE.Points || obj instanceof THREE.LineSegments || obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const mat of mats) mat.dispose();
      }
    });
    this.weatherGroup.clear();
    this.weatherPrimaryPoints = null;
    this.weatherSecondaryPoints = null;
    this.weatherLines = null;
    this.weatherPrimarySeeds = null;
    this.weatherSecondarySeeds = null;
    this.weatherLineSeeds = null;
    this.weatherRainStrength = 0;
  }

  private buildWeatherForMap(map: MapId): void {
    this.clearWeatherState();
    this.weatherGroup.visible = this.graphicsQuality !== 'smooth';
    const softTex = this.getSoftParticleTexture();

    if (map === 'submarine') {
      // Drifting ocean spray mist
      const mistCount = 80;
      const mistPos = new Float32Array(mistCount * 3);
      const mistSeeds = new Float32Array(mistCount);
      for (let i = 0; i < mistCount; i++) {
        mistPos[i * 3] = (Math.random() - 0.5) * 34;
        mistPos[i * 3 + 1] = -0.3 + Math.random() * 5.2;
        mistPos[i * 3 + 2] = (Math.random() - 0.5) * 20;
        mistSeeds[i] = Math.random() * Math.PI * 2;
      }
      const mistGeo = new THREE.BufferGeometry();
      mistGeo.setAttribute('position', new THREE.BufferAttribute(mistPos, 3));
      const mistMat = new THREE.PointsMaterial({
        color: 0xe6fbff,
        map: softTex,
        size: 0.42,
        transparent: true,
        opacity: 0.36,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      this.weatherPrimaryPoints = new THREE.Points(mistGeo, mistMat);
      this.weatherPrimarySeeds = mistSeeds;
      this.weatherGroup.add(this.weatherPrimaryPoints);

      // Wind-slanted storm rain streaks (activates smoothly as tide rises)
      const rainCount = 140;
      const rainPos = new Float32Array(rainCount * 6);
      const rainSeeds = new Float32Array(rainCount);
      for (let i = 0; i < rainCount; i++) {
        const x = (Math.random() - 0.5) * 36;
        const y = -1 + Math.random() * 15;
        const z = (Math.random() - 0.5) * 24;
        rainPos[i * 6] = x;
        rainPos[i * 6 + 1] = y;
        rainPos[i * 6 + 2] = z;
        rainPos[i * 6 + 3] = x + 0.24;
        rainPos[i * 6 + 4] = y + 0.85;
        rainPos[i * 6 + 5] = z + 0.08;
        rainSeeds[i] = 0.8 + Math.random() * 0.45;
      }
      const rainGeo = new THREE.BufferGeometry();
      rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
      const rainMat = new THREE.LineBasicMaterial({
        color: 0xc2ecff,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      this.weatherLines = new THREE.LineSegments(rainGeo, rainMat);
      this.weatherLines.visible = false;
      this.weatherLineSeeds = rainSeeds;
      this.weatherGroup.add(this.weatherLines);
    } else if (map === 'iceberg') {
      // 2-speed sparkling arctic snow + icy shimmer motes
      const slowCount = 130;
      const slowPos = new Float32Array(slowCount * 3);
      const slowSeeds = new Float32Array(slowCount);
      for (let i = 0; i < slowCount; i++) {
        slowPos[i * 3] = (Math.random() - 0.5) * 36;
        slowPos[i * 3 + 1] = -1.5 + Math.random() * 14;
        slowPos[i * 3 + 2] = (Math.random() - 0.5) * 28;
        slowSeeds[i] = Math.random() * Math.PI * 2;
      }
      const slowGeo = new THREE.BufferGeometry();
      slowGeo.setAttribute('position', new THREE.BufferAttribute(slowPos, 3));
      const slowMat = new THREE.PointsMaterial({
        color: 0xffffff,
        map: softTex,
        size: 0.25,
        transparent: true,
        opacity: 0.86,
        depthWrite: false,
      });
      this.weatherPrimaryPoints = new THREE.Points(slowGeo, slowMat);
      this.weatherPrimarySeeds = slowSeeds;
      this.weatherGroup.add(this.weatherPrimaryPoints);

      const shimmerCount = 135;
      const shimmerPos = new Float32Array(shimmerCount * 3);
      const shimmerSeeds = new Float32Array(shimmerCount);
      for (let i = 0; i < shimmerCount; i++) {
        shimmerPos[i * 3] = (Math.random() - 0.5) * 34;
        shimmerPos[i * 3 + 1] = -1.0 + Math.random() * 13;
        shimmerPos[i * 3 + 2] = (Math.random() - 0.5) * 26;
        shimmerSeeds[i] = Math.random() * Math.PI * 2;
      }
      const shimmerGeo = new THREE.BufferGeometry();
      shimmerGeo.setAttribute('position', new THREE.BufferAttribute(shimmerPos, 3));
      const shimmerMat = new THREE.PointsMaterial({
        color: 0xbef5ff,
        map: softTex,
        size: 0.16,
        transparent: true,
        opacity: 0.78,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      this.weatherSecondaryPoints = new THREE.Points(shimmerGeo, shimmerMat);
      this.weatherSecondarySeeds = shimmerSeeds;
      this.weatherGroup.add(this.weatherSecondaryPoints);
    } else if (map === 'skywing') {
      // High-altitude cloud wisps + rapid wind-gust streaks
      const wispCount = 64;
      const wispPos = new Float32Array(wispCount * 3);
      const wispSeeds = new Float32Array(wispCount);
      for (let i = 0; i < wispCount; i++) {
        wispPos[i * 3] = (Math.random() - 0.5) * 44;
        wispPos[i * 3 + 1] = -2.0 + Math.random() * 11;
        wispPos[i * 3 + 2] = (Math.random() - 0.5) * 30;
        wispSeeds[i] = 0.7 + Math.random() * 0.6;
      }
      const wispGeo = new THREE.BufferGeometry();
      wispGeo.setAttribute('position', new THREE.BufferAttribute(wispPos, 3));
      const wispMat = new THREE.PointsMaterial({
        color: 0xfff8f0,
        map: softTex,
        size: 1.45,
        transparent: true,
        opacity: 0.24,
        depthWrite: false,
      });
      this.weatherPrimaryPoints = new THREE.Points(wispGeo, wispMat);
      this.weatherPrimarySeeds = wispSeeds;
      this.weatherGroup.add(this.weatherPrimaryPoints);

      const gustCount = 95;
      const gustPos = new Float32Array(gustCount * 6);
      const gustSeeds = new Float32Array(gustCount);
      for (let i = 0; i < gustCount; i++) {
        const x = (Math.random() - 0.5) * 44;
        const y = -1.2 + Math.random() * 10;
        const z = (Math.random() - 0.5) * 28;
        gustPos[i * 6] = x;
        gustPos[i * 6 + 1] = y;
        gustPos[i * 6 + 2] = z;
        gustPos[i * 6 + 3] = x + 1.45;
        gustPos[i * 6 + 4] = y;
        gustPos[i * 6 + 5] = z;
        gustSeeds[i] = 0.75 + Math.random() * 0.65;
      }
      const gustGeo = new THREE.BufferGeometry();
      gustGeo.setAttribute('position', new THREE.BufferAttribute(gustPos, 3));
      const gustMat = new THREE.LineBasicMaterial({
        color: 0xebf8ff,
        transparent: true,
        opacity: 0.36,
        depthWrite: false,
      });
      this.weatherLines = new THREE.LineSegments(gustGeo, gustMat);
      this.weatherLineSeeds = gustSeeds;
      this.weatherGroup.add(this.weatherLines);
    } else if (map === 'train') {
      // Speeding golden canyon dust motes + glowing orange train cinders streaming -X
      const dustCount = 110;
      const dustPos = new Float32Array(dustCount * 3);
      const dustSeeds = new Float32Array(dustCount);
      for (let i = 0; i < dustCount; i++) {
        dustPos[i * 3] = (Math.random() - 0.5) * 40;
        dustPos[i * 3 + 1] = -0.8 + Math.random() * 8.5;
        dustPos[i * 3 + 2] = (Math.random() - 0.5) * 22;
        dustSeeds[i] = 0.8 + Math.random() * 0.5;
      }
      const dustGeo = new THREE.BufferGeometry();
      dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
      const dustMat = new THREE.PointsMaterial({
        color: 0xffd59e,
        map: softTex,
        size: 0.24,
        transparent: true,
        opacity: 0.52,
        depthWrite: false,
      });
      this.weatherPrimaryPoints = new THREE.Points(dustGeo, dustMat);
      this.weatherPrimarySeeds = dustSeeds;
      this.weatherGroup.add(this.weatherPrimaryPoints);

      const cinderCount = 85;
      const cinderPos = new Float32Array(cinderCount * 3);
      const cinderCol = new Float32Array(cinderCount * 3);
      const cinderSeeds = new Float32Array(cinderCount);
      const cA = new THREE.Color(0xff7b00);
      const cB = new THREE.Color(0xffd166);
      for (let i = 0; i < cinderCount; i++) {
        cinderPos[i * 3] = -18 + Math.random() * 34;
        cinderPos[i * 3 + 1] = 0.4 + Math.random() * 5.2;
        cinderPos[i * 3 + 2] = (Math.random() - 0.5) * 10;
        cinderSeeds[i] = Math.random() * Math.PI * 2;
        const c = i % 2 === 0 ? cA : cB;
        cinderCol[i * 3] = c.r;
        cinderCol[i * 3 + 1] = c.g;
        cinderCol[i * 3 + 2] = c.b;
      }
      const cinderGeo = new THREE.BufferGeometry();
      cinderGeo.setAttribute('position', new THREE.BufferAttribute(cinderPos, 3));
      cinderGeo.setAttribute('color', new THREE.BufferAttribute(cinderCol, 3));
      const cinderMat = new THREE.PointsMaterial({
        vertexColors: true,
        map: softTex,
        size: 0.2,
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      this.weatherSecondaryPoints = new THREE.Points(cinderGeo, cinderMat);
      this.weatherSecondarySeeds = cinderSeeds;
      this.weatherGroup.add(this.weatherSecondaryPoints);
    } else if (map === 'volcano') {
      // Rising glowing incandescent lava embers (#ff7b00 / #ffea00) + drifting dark volcanic ash
      const emberCount = 125;
      const emberPos = new Float32Array(emberCount * 3);
      const emberCol = new Float32Array(emberCount * 3);
      const emberSeeds = new Float32Array(emberCount);
      const cOrange = new THREE.Color(0xff7b00);
      const cGold = new THREE.Color(0xffea00);
      for (let i = 0; i < emberCount; i++) {
        emberPos[i * 3] = (Math.random() - 0.5) * 34;
        emberPos[i * 3 + 1] = -2.2 + Math.random() * 14;
        emberPos[i * 3 + 2] = (Math.random() - 0.5) * 30;
        emberSeeds[i] = Math.random() * Math.PI * 2;
        const col = i % 3 === 0 ? cGold : cOrange;
        emberCol[i * 3] = col.r;
        emberCol[i * 3 + 1] = col.g;
        emberCol[i * 3 + 2] = col.b;
      }
      const emberGeo = new THREE.BufferGeometry();
      emberGeo.setAttribute('position', new THREE.BufferAttribute(emberPos, 3));
      emberGeo.setAttribute('color', new THREE.BufferAttribute(emberCol, 3));
      const emberMat = new THREE.PointsMaterial({
        vertexColors: true,
        map: softTex,
        size: 0.22,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      this.weatherPrimaryPoints = new THREE.Points(emberGeo, emberMat);
      this.weatherPrimarySeeds = emberSeeds;
      this.weatherGroup.add(this.weatherPrimaryPoints);

      const ashCount = 90;
      const ashPos = new Float32Array(ashCount * 3);
      const ashSeeds = new Float32Array(ashCount);
      for (let i = 0; i < ashCount; i++) {
        ashPos[i * 3] = (Math.random() - 0.5) * 36;
        ashPos[i * 3 + 1] = -1.0 + Math.random() * 13;
        ashPos[i * 3 + 2] = (Math.random() - 0.5) * 32;
        ashSeeds[i] = Math.random() * Math.PI * 2;
      }
      const ashGeo = new THREE.BufferGeometry();
      ashGeo.setAttribute('position', new THREE.BufferAttribute(ashPos, 3));
      const ashMat = new THREE.PointsMaterial({
        color: 0x2c2226,
        map: softTex,
        size: 0.22,
        transparent: true,
        opacity: 0.68,
        depthWrite: false,
      });
      this.weatherSecondaryPoints = new THREE.Points(ashGeo, ashMat);
      this.weatherSecondarySeeds = ashSeeds;
      this.weatherGroup.add(this.weatherSecondaryPoints);
    } else if (map === 'stadium') {
      // Festive floating stadium confetti motes drifting high around the arena grandstands
      const confCount = 95;
      const confPos = new Float32Array(confCount * 3);
      const confCol = new Float32Array(confCount * 3);
      const confSeeds = new Float32Array(confCount);
      const palette = [
        new THREE.Color(0xffd700),
        new THREE.Color(0xff595e),
        new THREE.Color(0x4cc9f0),
        new THREE.Color(0x8ac926),
        new THREE.Color(0xffffff),
      ];
      for (let i = 0; i < confCount; i++) {
        confPos[i * 3] = (Math.random() - 0.5) * 34;
        confPos[i * 3 + 1] = 2.6 + Math.random() * 8.5;
        confPos[i * 3 + 2] = (Math.random() - 0.5) * 24;
        confSeeds[i] = Math.random() * Math.PI * 2;
        const c = palette[i % palette.length];
        confCol[i * 3] = c.r;
        confCol[i * 3 + 1] = c.g;
        confCol[i * 3 + 2] = c.b;
      }
      const confGeo = new THREE.BufferGeometry();
      confGeo.setAttribute('position', new THREE.BufferAttribute(confPos, 3));
      confGeo.setAttribute('color', new THREE.BufferAttribute(confCol, 3));
      const confMat = new THREE.PointsMaterial({
        vertexColors: true,
        map: softTex,
        size: 0.24,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
      });
      this.weatherPrimaryPoints = new THREE.Points(confGeo, confMat);
      this.weatherPrimarySeeds = confSeeds;
      this.weatherGroup.add(this.weatherPrimaryPoints);
    } else if (map === 'hotpot') {
      // Rising aromatic hotpot steam wisps + warm rising chili/spice embers
      const steamCount = 95;
      const steamPos = new Float32Array(steamCount * 3);
      const steamSeeds = new Float32Array(steamCount);
      for (let i = 0; i < steamCount; i++) {
        steamPos[i * 3] = (Math.random() - 0.5) * 26;
        steamPos[i * 3 + 1] = -0.3 + Math.random() * 8.5;
        steamPos[i * 3 + 2] = (Math.random() - 0.5) * 18;
        steamSeeds[i] = Math.random() * Math.PI * 2;
      }
      const steamGeo = new THREE.BufferGeometry();
      steamGeo.setAttribute('position', new THREE.BufferAttribute(steamPos, 3));
      const steamMat = new THREE.PointsMaterial({
        color: 0xfff7eb,
        map: softTex,
        size: 0.72,
        transparent: true,
        opacity: 0.34,
        depthWrite: false,
      });
      this.weatherPrimaryPoints = new THREE.Points(steamGeo, steamMat);
      this.weatherPrimarySeeds = steamSeeds;
      this.weatherGroup.add(this.weatherPrimaryPoints);

      const spiceCount = 70;
      const spicePos = new Float32Array(spiceCount * 3);
      const spiceCol = new Float32Array(spiceCount * 3);
      const spiceSeeds = new Float32Array(spiceCount);
      const cChili = new THREE.Color(0xff5a1f);
      const cGold = new THREE.Color(0xffd166);
      for (let i = 0; i < spiceCount; i++) {
        spicePos[i * 3] = (Math.random() - 0.5) * 24;
        spicePos[i * 3 + 1] = -0.5 + Math.random() * 9.5;
        spicePos[i * 3 + 2] = (Math.random() - 0.5) * 16;
        spiceSeeds[i] = Math.random() * Math.PI * 2;
        const c = i % 2 === 0 ? cChili : cGold;
        spiceCol[i * 3] = c.r;
        spiceCol[i * 3 + 1] = c.g;
        spiceCol[i * 3 + 2] = c.b;
      }
      const spiceGeo = new THREE.BufferGeometry();
      spiceGeo.setAttribute('position', new THREE.BufferAttribute(spicePos, 3));
      spiceGeo.setAttribute('color', new THREE.BufferAttribute(spiceCol, 3));
      const spiceMat = new THREE.PointsMaterial({
        vertexColors: true,
        map: softTex,
        size: 0.16,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      this.weatherSecondaryPoints = new THREE.Points(spiceGeo, spiceMat);
      this.weatherSecondarySeeds = spiceSeeds;
      this.weatherGroup.add(this.weatherSecondaryPoints);
    } else if (map === 'pirate') {
      // Drifting ocean sea-spray mist + tropical sunlit breeze motes
      const sprayCount = 85;
      const sprayPos = new Float32Array(sprayCount * 3);
      const spraySeeds = new Float32Array(sprayCount);
      for (let i = 0; i < sprayCount; i++) {
        sprayPos[i * 3] = (Math.random() - 0.5) * 34;
        sprayPos[i * 3 + 1] = -0.5 + Math.random() * 5.8;
        sprayPos[i * 3 + 2] = (Math.random() - 0.5) * 22;
        spraySeeds[i] = Math.random() * Math.PI * 2;
      }
      const sprayGeo = new THREE.BufferGeometry();
      sprayGeo.setAttribute('position', new THREE.BufferAttribute(sprayPos, 3));
      const sprayMat = new THREE.PointsMaterial({
        color: 0xe6fbff,
        map: softTex,
        size: 0.44,
        transparent: true,
        opacity: 0.34,
        depthWrite: false,
      });
      this.weatherPrimaryPoints = new THREE.Points(sprayGeo, sprayMat);
      this.weatherPrimarySeeds = spraySeeds;
      this.weatherGroup.add(this.weatherPrimaryPoints);

      const glintCount = 80;
      const glintPos = new Float32Array(glintCount * 3);
      const glintSeeds = new Float32Array(glintCount);
      for (let i = 0; i < glintCount; i++) {
        glintPos[i * 3] = (Math.random() - 0.5) * 32;
        glintPos[i * 3 + 1] = 0.2 + Math.random() * 8.5;
        glintPos[i * 3 + 2] = (Math.random() - 0.5) * 20;
        glintSeeds[i] = Math.random() * Math.PI * 2;
      }
      const glintGeo = new THREE.BufferGeometry();
      glintGeo.setAttribute('position', new THREE.BufferAttribute(glintPos, 3));
      const glintMat = new THREE.PointsMaterial({
        color: 0xfff5c0,
        map: softTex,
        size: 0.16,
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      this.weatherSecondaryPoints = new THREE.Points(glintGeo, glintMat);
      this.weatherSecondarySeeds = glintSeeds;
      this.weatherGroup.add(this.weatherSecondaryPoints);
    } else if (map === 'blackhole') {
      // Cosmic void dust & purple-cyan orbital gravity motes
      const voidCount = 120;
      const voidPos = new Float32Array(voidCount * 3);
      const voidCol = new Float32Array(voidCount * 3);
      const voidSeeds = new Float32Array(voidCount);
      const cA = new THREE.Color(0xa855f7);
      const cB = new THREE.Color(0x38bdf8);
      for (let i = 0; i < voidCount; i++) {
        const rad = 3.2 + Math.random() * 14.5;
        const ang = Math.random() * Math.PI * 2;
        voidPos[i * 3] = Math.cos(ang) * rad;
        voidPos[i * 3 + 1] = -0.2 + Math.random() * 8.5;
        voidPos[i * 3 + 2] = Math.sin(ang) * rad;
        const mix = cA.clone().lerp(cB, Math.random());
        voidCol[i * 3] = mix.r;
        voidCol[i * 3 + 1] = mix.g;
        voidCol[i * 3 + 2] = mix.b;
        voidSeeds[i] = Math.random() * Math.PI * 2;
      }
      const voidGeo = new THREE.BufferGeometry();
      voidGeo.setAttribute('position', new THREE.BufferAttribute(voidPos, 3));
      voidGeo.setAttribute('color', new THREE.BufferAttribute(voidCol, 3));
      const voidMat = new THREE.PointsMaterial({
        vertexColors: true,
        map: softTex,
        size: 0.22,
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      this.weatherPrimaryPoints = new THREE.Points(voidGeo, voidMat);
      this.weatherPrimarySeeds = voidSeeds;
      this.weatherGroup.add(this.weatherPrimaryPoints);
    } else if (map === 'candy_factory') {
      // Soft pastel sugar-powder wisps + cheerful sugar sparkles
      const dustCount = 95;
      const dustPos = new Float32Array(dustCount * 3);
      const dustCol = new Float32Array(dustCount * 3);
      const dustSeeds = new Float32Array(dustCount);
      const sugarPalette = [
        new THREE.Color(0xff9ecd),
        new THREE.Color(0x9be7ff),
        new THREE.Color(0xffe066),
        new THREE.Color(0xc4f5b0),
      ];
      for (let i = 0; i < dustCount; i++) {
        dustPos[i * 3] = (Math.random() - 0.5) * 32;
        dustPos[i * 3 + 1] = 0.6 + Math.random() * 8.5;
        dustPos[i * 3 + 2] = (Math.random() - 0.5) * 20;
        const c = sugarPalette[i % sugarPalette.length];
        dustCol[i * 3] = c.r;
        dustCol[i * 3 + 1] = c.g;
        dustCol[i * 3 + 2] = c.b;
        dustSeeds[i] = Math.random() * Math.PI * 2;
      }
      const dustGeo = new THREE.BufferGeometry();
      dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
      dustGeo.setAttribute('color', new THREE.BufferAttribute(dustCol, 3));
      const dustMat = new THREE.PointsMaterial({
        vertexColors: true,
        map: softTex,
        size: 0.22,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
      });
      this.weatherPrimaryPoints = new THREE.Points(dustGeo, dustMat);
      this.weatherPrimarySeeds = dustSeeds;
      this.weatherGroup.add(this.weatherPrimaryPoints);
    } else if (map === 'ice_rink') {
      // Light indoor ice mist + floodlight air glints
      const mistCount = 85;
      const mistPos = new Float32Array(mistCount * 3);
      const mistSeeds = new Float32Array(mistCount);
      for (let i = 0; i < mistCount; i++) {
        mistPos[i * 3] = (Math.random() - 0.5) * 32;
        mistPos[i * 3 + 1] = 0.2 + Math.random() * 3.4;
        mistPos[i * 3 + 2] = (Math.random() - 0.5) * 20;
        mistSeeds[i] = Math.random() * Math.PI * 2;
      }
      const mistGeo = new THREE.BufferGeometry();
      mistGeo.setAttribute('position', new THREE.BufferAttribute(mistPos, 3));
      const mistMat = new THREE.PointsMaterial({
        color: 0xdbeafe,
        map: softTex,
        size: 0.36,
        transparent: true,
        opacity: 0.26,
        depthWrite: false,
      });
      this.weatherPrimaryPoints = new THREE.Points(mistGeo, mistMat);
      this.weatherPrimarySeeds = mistSeeds;
      this.weatherGroup.add(this.weatherPrimaryPoints);

      const glintCount = 60;
      const glintPos = new Float32Array(glintCount * 3);
      const glintSeeds = new Float32Array(glintCount);
      for (let i = 0; i < glintCount; i++) {
        glintPos[i * 3] = (Math.random() - 0.5) * 28;
        glintPos[i * 3 + 1] = 3.0 + Math.random() * 6.5;
        glintPos[i * 3 + 2] = (Math.random() - 0.5) * 18;
        glintSeeds[i] = Math.random() * Math.PI * 2;
      }
      const glintGeo = new THREE.BufferGeometry();
      glintGeo.setAttribute('position', new THREE.BufferAttribute(glintPos, 3));
      const glintMat = new THREE.PointsMaterial({
        color: 0xf8fbff,
        map: softTex,
        size: 0.14,
        transparent: true,
        opacity: 0.55,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      this.weatherSecondaryPoints = new THREE.Points(glintGeo, glintMat);
      this.weatherSecondarySeeds = glintSeeds;
      this.weatherGroup.add(this.weatherSecondaryPoints);
    } else if (map === 'gauntlet') {
      // Luminous race course sparkles + crisp kinetic wind streaks rushing down +Z
      const sparkCount = 95;
      const sparkPos = new Float32Array(sparkCount * 3);
      const sparkCol = new Float32Array(sparkCount * 3);
      const sparkSeeds = new Float32Array(sparkCount);
      const palette = [new THREE.Color(0x38e8ff), new THREE.Color(0xff5e94), new THREE.Color(0xffd166)];
      for (let i = 0; i < sparkCount; i++) {
        sparkPos[i * 3] = (Math.random() - 0.5) * 18;
        sparkPos[i * 3 + 1] = 0.4 + Math.random() * 6.5;
        sparkPos[i * 3 + 2] = -38 + Math.random() * 76;
        const c = palette[i % palette.length];
        sparkCol[i * 3] = c.r;
        sparkCol[i * 3 + 1] = c.g;
        sparkCol[i * 3 + 2] = c.b;
        sparkSeeds[i] = Math.random() * Math.PI * 2;
      }
      const sparkGeo = new THREE.BufferGeometry();
      sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPos, 3));
      sparkGeo.setAttribute('color', new THREE.BufferAttribute(sparkCol, 3));
      const sparkMat = new THREE.PointsMaterial({
        vertexColors: true,
        map: softTex,
        size: 0.24,
        transparent: true,
        opacity: 0.78,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      this.weatherPrimaryPoints = new THREE.Points(sparkGeo, sparkMat);
      this.weatherPrimarySeeds = sparkSeeds;
      this.weatherGroup.add(this.weatherPrimaryPoints);

      const lineCount = 48;
      const linePos = new Float32Array(lineCount * 6);
      const lineSeeds = new Float32Array(lineCount);
      for (let i = 0; i < lineCount; i++) {
        const lx = (Math.random() - 0.5) * 20;
        const ly = 0.8 + Math.random() * 5.8;
        const lz = -38 + Math.random() * 76;
        linePos[i * 6] = lx;
        linePos[i * 6 + 1] = ly;
        linePos[i * 6 + 2] = lz;
        linePos[i * 6 + 3] = lx;
        linePos[i * 6 + 4] = ly;
        linePos[i * 6 + 5] = lz - 1.6;
        lineSeeds[i] = 0.8 + Math.random() * 0.7;
      }
      const lineGeo = new THREE.BufferGeometry();
      lineGeo.setAttribute('position', new THREE.BufferAttribute(linePos, 3));
      const lineMat = new THREE.LineBasicMaterial({
        color: 0xa5f3fc,
        transparent: true,
        opacity: 0.35,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      this.weatherLines = new THREE.LineSegments(lineGeo, lineMat);
      this.weatherLineSeeds = lineSeeds;
      this.weatherGroup.add(this.weatherLines);
    } else if (map === 'sky_tower') {
      // High-altitude dusk cloud puffs around multi-tier floors + golden amber motes
      const puffCount = 56;
      const puffPos = new Float32Array(puffCount * 3);
      const puffSeeds = new Float32Array(puffCount);
      for (let i = 0; i < puffCount; i++) {
        puffPos[i * 3] = (Math.random() - 0.5) * 32;
        puffPos[i * 3 + 1] = -1.5 + Math.random() * 13.0;
        puffPos[i * 3 + 2] = (Math.random() - 0.5) * 24;
        puffSeeds[i] = 0.65 + Math.random() * 0.85;
      }
      const puffGeo = new THREE.BufferGeometry();
      puffGeo.setAttribute('position', new THREE.BufferAttribute(puffPos, 3));
      const puffMat = new THREE.PointsMaterial({
        color: 0xffe4d6,
        map: softTex,
        size: 1.45,
        transparent: true,
        opacity: 0.24,
        depthWrite: false,
      });
      this.weatherPrimaryPoints = new THREE.Points(puffGeo, puffMat);
      this.weatherPrimarySeeds = puffSeeds;
      this.weatherGroup.add(this.weatherPrimaryPoints);

      const moteCount = 72;
      const motePos = new Float32Array(moteCount * 3);
      const moteSeeds = new Float32Array(moteCount);
      for (let i = 0; i < moteCount; i++) {
        motePos[i * 3] = (Math.random() - 0.5) * 24;
        motePos[i * 3 + 1] = 0.5 + Math.random() * 11.5;
        motePos[i * 3 + 2] = (Math.random() - 0.5) * 22;
        moteSeeds[i] = Math.random() * Math.PI * 2;
      }
      const moteGeo = new THREE.BufferGeometry();
      moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
      const moteMat = new THREE.PointsMaterial({
        color: 0xffd166,
        map: softTex,
        size: 0.2,
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      this.weatherSecondaryPoints = new THREE.Points(moteGeo, moteMat);
      this.weatherSecondarySeeds = moteSeeds;
      this.weatherGroup.add(this.weatherSecondaryPoints);
    } else if (map === 'plaza') {
      // Magical falling Christmas snowflakes + warm golden lantern fireflies
      const flakeCount = 135;
      const flakePos = new Float32Array(flakeCount * 3);
      const flakeCol = new Float32Array(flakeCount * 3);
      const flakeSeeds = new Float32Array(flakeCount);
      const snowPalette = [new THREE.Color(0xffffff), new THREE.Color(0xe0f2fe), new THREE.Color(0xdbeafe)];
      for (let i = 0; i < flakeCount; i++) {
        flakePos[i * 3] = (Math.random() - 0.5) * 32;
        flakePos[i * 3 + 1] = 0.2 + Math.random() * 9.2;
        flakePos[i * 3 + 2] = (Math.random() - 0.5) * 28;
        const c = snowPalette[i % snowPalette.length];
        flakeCol[i * 3] = c.r;
        flakeCol[i * 3 + 1] = c.g;
        flakeCol[i * 3 + 2] = c.b;
        flakeSeeds[i] = Math.random() * Math.PI * 2;
      }
      const flakeGeo = new THREE.BufferGeometry();
      flakeGeo.setAttribute('position', new THREE.BufferAttribute(flakePos, 3));
      flakeGeo.setAttribute('color', new THREE.BufferAttribute(flakeCol, 3));
      const flakeMat = new THREE.PointsMaterial({
        vertexColors: true,
        map: softTex,
        size: 0.26,
        transparent: true,
        opacity: 0.88,
        depthWrite: false,
      });
      this.weatherPrimaryPoints = new THREE.Points(flakeGeo, flakeMat);
      this.weatherPrimarySeeds = flakeSeeds;
      this.weatherGroup.add(this.weatherPrimaryPoints);

      const flyCount = 52;
      const flyPos = new Float32Array(flyCount * 3);
      const flySeeds = new Float32Array(flyCount);
      for (let i = 0; i < flyCount; i++) {
        flyPos[i * 3] = (Math.random() - 0.5) * 28;
        flyPos[i * 3 + 1] = 0.5 + Math.random() * 4.2;
        flyPos[i * 3 + 2] = (Math.random() - 0.5) * 24;
        flySeeds[i] = Math.random() * Math.PI * 2;
      }
      const flyGeo = new THREE.BufferGeometry();
      flyGeo.setAttribute('position', new THREE.BufferAttribute(flyPos, 3));
      const flyMat = new THREE.PointsMaterial({
        color: 0xfde047,
        map: softTex,
        size: 0.22,
        transparent: true,
        opacity: 0.78,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      this.weatherSecondaryPoints = new THREE.Points(flyGeo, flyMat);
      this.weatherSecondarySeeds = flySeeds;
      this.weatherGroup.add(this.weatherSecondaryPoints);
    } else if (map === 'north_pole') {
      // Gentle arctic snow + intensifying wind-blown blizzard flurries & wind streaks
      const flakeCount = 155;
      const flakePos = new Float32Array(flakeCount * 3);
      const flakeCol = new Float32Array(flakeCount * 3);
      const flakeSeeds = new Float32Array(flakeCount);
      const snowPalette = [new THREE.Color(0xffffff), new THREE.Color(0xe0f2fe), new THREE.Color(0xdbeafe)];
      for (let i = 0; i < flakeCount; i++) {
        flakePos[i * 3] = (Math.random() - 0.5) * 34;
        flakePos[i * 3 + 1] = 0.2 + Math.random() * 10.5;
        flakePos[i * 3 + 2] = (Math.random() - 0.5) * 28;
        const c = snowPalette[i % snowPalette.length];
        flakeCol[i * 3] = c.r;
        flakeCol[i * 3 + 1] = c.g;
        flakeCol[i * 3 + 2] = c.b;
        flakeSeeds[i] = Math.random() * Math.PI * 2;
      }
      const flakeGeo = new THREE.BufferGeometry();
      flakeGeo.setAttribute('position', new THREE.BufferAttribute(flakePos, 3));
      flakeGeo.setAttribute('color', new THREE.BufferAttribute(flakeCol, 3));
      const flakeMat = new THREE.PointsMaterial({
        vertexColors: true,
        map: softTex,
        size: 0.28,
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
      });
      this.weatherPrimaryPoints = new THREE.Points(flakeGeo, flakeMat);
      this.weatherPrimarySeeds = flakeSeeds;
      this.weatherGroup.add(this.weatherPrimaryPoints);

      const lineCount = 56;
      const linePos = new Float32Array(lineCount * 6);
      const lineSeeds = new Float32Array(lineCount);
      for (let i = 0; i < lineCount; i++) {
        const lx = (Math.random() - 0.5) * 34;
        const ly = 0.4 + Math.random() * 8.5;
        const lz = (Math.random() - 0.5) * 24;
        linePos[i * 6] = lx;
        linePos[i * 6 + 1] = ly;
        linePos[i * 6 + 2] = lz;
        linePos[i * 6 + 3] = lx - 1.5;
        linePos[i * 6 + 4] = ly + 0.2;
        linePos[i * 6 + 5] = lz;
        lineSeeds[i] = 0.8 + Math.random() * 0.7;
      }
      const lineGeo = new THREE.BufferGeometry();
      lineGeo.setAttribute('position', new THREE.BufferAttribute(linePos, 3));
      const lineMat = new THREE.LineBasicMaterial({
        color: 0xdbeafe,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      this.weatherLines = new THREE.LineSegments(lineGeo, lineMat);
      this.weatherLineSeeds = lineSeeds;
      this.weatherLines.visible = false;
      this.weatherGroup.add(this.weatherLines);
    }
    this.applySnowVisibility();
  }

  private updateWeather(dt: number): void {
    if (this.graphicsQuality === 'smooth') return;
    const map =
      this.currentMap === 'custom'
        ? this.resolveCustomThemeMap(this.activeCustomTheme)
        : this.currentMap;
    const t = this.elapsedTime;

    if (map === 'submarine') {
      if (this.weatherPrimaryPoints && this.weatherPrimarySeeds) {
        const pos = this.weatherPrimaryPoints.geometry.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < pos.count; i++) {
          const seed = this.weatherPrimarySeeds[i];
          let x = pos.getX(i) + dt * (1.8 + Math.sin(seed) * 0.6);
          let y = pos.getY(i) + Math.sin(t * 1.4 + seed) * dt * 0.35;
          const z = pos.getZ(i) + Math.cos(t * 1.1 + seed) * dt * 0.4;
          if (x > 17) x = -17;
          if (y < -0.4 || y > 5.0) y = 0.3 + (seed / (Math.PI * 2)) * 3.5;
          pos.setXYZ(i, x, y, z);
        }
        pos.needsUpdate = true;
      }

      const hazard = this.latestHazard?.map === 'submarine' ? this.latestHazard : null;
      const targetRain = hazard
        ? THREE.MathUtils.clamp((hazard.waterLevel + 0.9) / 1.6 + (hazard.rising ? 0.35 : 0), 0, 1)
        : 0;
      this.weatherRainStrength += (targetRain - this.weatherRainStrength) * Math.min(1, dt * 2.5);

      if (this.weatherLines && this.weatherLineSeeds) {
        const active = this.weatherRainStrength > 0.03;
        this.weatherLines.visible = active;
        if (active) {
          const rainMat = this.weatherLines.material as THREE.LineBasicMaterial;
          rainMat.opacity = this.weatherRainStrength * 0.48;
          const pos = this.weatherLines.geometry.attributes.position as THREE.BufferAttribute;
          const spd = 22 + this.weatherRainStrength * 10;
          for (let i = 0; i < this.weatherLineSeeds.length; i++) {
            const mult = this.weatherLineSeeds[i];
            let x = pos.getX(i * 2) - dt * 6.5 * mult;
            let y = pos.getY(i * 2) - dt * spd * mult;
            let z = pos.getZ(i * 2) - dt * 2.0 * mult;
            if (y < -1.5) {
              x = (Math.random() - 0.5) * 36;
              y = 12 + Math.random() * 4;
              z = (Math.random() - 0.5) * 24;
            }
            pos.setXYZ(i * 2, x, y, z);
            pos.setXYZ(i * 2 + 1, x + 0.24, y + 0.85, z + 0.08);
          }
          pos.needsUpdate = true;
        }
      }
    } else if (map === 'iceberg') {
      if (this.weatherPrimaryPoints && this.weatherPrimarySeeds) {
        const pos = this.weatherPrimaryPoints.geometry.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < pos.count; i++) {
          const seed = this.weatherPrimarySeeds[i];
          let x = pos.getX(i) + (Math.sin(t * 0.9 + seed) * 0.8 - 0.45) * dt;
          let y = pos.getY(i) - (1.9 + (seed % 1.1)) * dt;
          let z = pos.getZ(i) + Math.cos(t * 0.8 + seed) * 0.55 * dt;
          if (y < -1.5) {
            y = 12.5;
            x = (Math.random() - 0.5) * 36;
            z = (Math.random() - 0.5) * 28;
          }
          pos.setXYZ(i, x, y, z);
        }
        pos.needsUpdate = true;
      }

      if (this.weatherSecondaryPoints && this.weatherSecondarySeeds) {
        const pos = this.weatherSecondaryPoints.geometry.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < pos.count; i++) {
          const seed = this.weatherSecondarySeeds[i];
          let x = pos.getX(i) - (1.6 + Math.sin(t * 1.4 + seed) * 0.5) * dt;
          let y = pos.getY(i) - (3.6 + (seed % 1.4)) * dt;
          const z = pos.getZ(i) + Math.sin(t * 1.7 + seed) * 0.4 * dt;
          if (y < -1.5) {
            y = 12.0;
            x = (Math.random() - 0.5) * 34;
          }
          pos.setXYZ(i, x, y, z);
        }
        pos.needsUpdate = true;
        const mat = this.weatherSecondaryPoints.material as THREE.PointsMaterial;
        mat.opacity = 0.62 + Math.sin(t * 4.5) * 0.16;
      }
    } else if (map === 'skywing') {
      const hazard = this.latestHazard?.map === 'skywing' ? this.latestHazard : null;
      const windBoost = hazard ? Math.abs(hazard.windStrength) : 0.4;
      const windDirZ = hazard ? hazard.windZ : 0;

      if (this.weatherPrimaryPoints && this.weatherPrimarySeeds) {
        const pos = this.weatherPrimaryPoints.geometry.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < pos.count; i++) {
          const mult = this.weatherPrimarySeeds[i];
          let x = pos.getX(i) - (16 + windBoost * 8) * mult * dt;
          const y = pos.getY(i) + Math.sin(t * 1.2 + i) * 0.25 * dt;
          let z = pos.getZ(i) + windDirZ * 2.5 * dt;
          if (x < -22) {
            x = 22;
          }
          if (z > 16) z = -16;
          else if (z < -16) z = 16;
          pos.setXYZ(i, x, y, z);
        }
        pos.needsUpdate = true;
      }

      if (this.weatherLines && this.weatherLineSeeds) {
        const pos = this.weatherLines.geometry.attributes.position as THREE.BufferAttribute;
        const gustSpeed = 28 + windBoost * 16;
        const streakLen = 1.35 + windBoost * 1.1;
        for (let i = 0; i < this.weatherLineSeeds.length; i++) {
          const mult = this.weatherLineSeeds[i];
          let x = pos.getX(i * 2) - gustSpeed * mult * dt;
          let y = pos.getY(i * 2);
          let z = pos.getZ(i * 2) + windDirZ * 4.0 * dt;
          if (z > 15) z = -15;
          else if (z < -15) z = 15;
          if (x < -22) {
            x = 22;
            y = -1.2 + Math.random() * 10;
            z = (Math.random() - 0.5) * 28;
          }
          pos.setXYZ(i * 2, x, y, z);
          pos.setXYZ(i * 2 + 1, x + streakLen, y, z - windDirZ * 0.22);
        }
        pos.needsUpdate = true;
      }
    } else if (map === 'train') {
      const hazard = this.latestHazard?.map === 'train' ? this.latestHazard : null;
      const speed = hazard ? Math.max(18, hazard.speed) : 28;

      if (this.weatherPrimaryPoints && this.weatherPrimarySeeds) {
        const pos = this.weatherPrimaryPoints.geometry.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < pos.count; i++) {
          const mult = this.weatherPrimarySeeds[i];
          let x = pos.getX(i) - speed * 0.88 * mult * dt;
          let y = pos.getY(i) + Math.sin(t * 3.5 + i) * 0.65 * dt;
          const z = pos.getZ(i) + Math.cos(t * 2.2 + i) * 0.45 * dt;
          if (x < -20) {
            x = 20;
            y = -0.8 + Math.random() * 8.5;
          }
          pos.setXYZ(i, x, y, z);
        }
        pos.needsUpdate = true;
      }

      if (this.weatherSecondaryPoints && this.weatherSecondarySeeds) {
        const pos = this.weatherSecondaryPoints.geometry.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < pos.count; i++) {
          const seed = this.weatherSecondarySeeds[i];
          let x = pos.getX(i) - (speed * 1.04 + (seed % 4)) * dt;
          let y = pos.getY(i) + (0.85 + Math.sin(t * 6.0 + seed) * 1.1) * dt;
          let z = pos.getZ(i) + Math.cos(t * 5.0 + seed) * 0.85 * dt;
          if (x < -19 || y > 7.5) {
            x = 12 + Math.random() * 6;
            y = 0.5 + Math.random() * 2.4;
            z = (Math.random() - 0.5) * 7.5;
          }
          pos.setXYZ(i, x, y, z);
        }
        pos.needsUpdate = true;
      }
    } else if (map === 'volcano') {
      if (this.weatherPrimaryPoints && this.weatherPrimarySeeds) {
        const pos = this.weatherPrimaryPoints.geometry.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < pos.count; i++) {
          const seed = this.weatherPrimarySeeds[i];
          let x = pos.getX(i) + Math.sin(t * 2.2 + seed) * 1.1 * dt;
          let y = pos.getY(i) + (2.5 + (seed % 2.4)) * dt;
          let z = pos.getZ(i) + Math.cos(t * 1.9 + seed) * 1.1 * dt;
          if (y > 12.2) {
            y = -2.4;
            x = (Math.random() - 0.5) * 32;
            z = (Math.random() - 0.5) * 28;
          }
          pos.setXYZ(i, x, y, z);
        }
        pos.needsUpdate = true;
      }

      if (this.weatherSecondaryPoints && this.weatherSecondarySeeds) {
        const pos = this.weatherSecondaryPoints.geometry.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < pos.count; i++) {
          const seed = this.weatherSecondarySeeds[i];
          let x = pos.getX(i) + Math.sin(t * 0.9 + seed) * 1.4 * dt;
          let y = pos.getY(i) - (0.35 + (seed % 0.4)) * dt;
          let z = pos.getZ(i) + Math.cos(t * 0.8 + seed) * 1.2 * dt;
          if (y < -1.8) {
            y = 11.5;
            x = (Math.random() - 0.5) * 36;
            z = (Math.random() - 0.5) * 32;
          }
          pos.setXYZ(i, x, y, z);
        }
        pos.needsUpdate = true;
      }
    } else if (map === 'stadium') {
      if (this.weatherPrimaryPoints && this.weatherPrimarySeeds) {
        const pos = this.weatherPrimaryPoints.geometry.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < pos.count; i++) {
          const seed = this.weatherPrimarySeeds[i];
          const x = pos.getX(i) + Math.sin(t * 1.4 + seed) * 0.75 * dt;
          let y = pos.getY(i) - (0.42 + (seed % 0.35)) * dt;
          const z = pos.getZ(i) + Math.cos(t * 1.2 + seed) * 0.65 * dt;
          if (y < 2.2) {
            y = 11.0;
          }
          pos.setXYZ(i, x, y, z);
        }
        pos.needsUpdate = true;
      }
    } else if (map === 'hotpot') {
      const hazard = this.latestHazard?.map === 'hotpot' ? this.latestHazard : null;
      const steamBoost = hazard ? 0.8 + hazard.steamIntensity * 0.7 : 1.0;

      if (this.weatherPrimaryPoints && this.weatherPrimarySeeds) {
        const pos = this.weatherPrimaryPoints.geometry.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < pos.count; i++) {
          const seed = this.weatherPrimarySeeds[i];
          const x = pos.getX(i) + Math.sin(t * 1.1 + seed) * 0.65 * dt;
          let y = pos.getY(i) + (1.1 + (seed % 0.8)) * steamBoost * dt;
          const z = pos.getZ(i) + Math.cos(t * 0.9 + seed) * 0.55 * dt;
          if (y > 8.6) {
            y = -0.4;
          }
          pos.setXYZ(i, x, y, z);
        }
        pos.needsUpdate = true;
        const steamMat = this.weatherPrimaryPoints.material as THREE.PointsMaterial;
        steamMat.opacity = Math.min(0.46, 0.24 + (hazard?.steamIntensity ?? 0.5) * 0.18);
      }

      if (this.weatherSecondaryPoints && this.weatherSecondarySeeds) {
        const pos = this.weatherSecondaryPoints.geometry.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < pos.count; i++) {
          const seed = this.weatherSecondarySeeds[i];
          const x = pos.getX(i) + Math.sin(t * 2.1 + seed) * 0.8 * dt;
          let y = pos.getY(i) + (1.9 + (seed % 1.4)) * dt;
          const z = pos.getZ(i) + Math.cos(t * 1.8 + seed) * 0.7 * dt;
          if (y > 9.2) {
            y = -0.5;
          }
          pos.setXYZ(i, x, y, z);
        }
        pos.needsUpdate = true;
      }
    } else if (map === 'pirate') {
      if (this.weatherPrimaryPoints && this.weatherPrimarySeeds) {
        const pos = this.weatherPrimaryPoints.geometry.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < pos.count; i++) {
          const seed = this.weatherPrimarySeeds[i];
          let x = pos.getX(i) + (2.4 + Math.sin(seed) * 0.8) * dt;
          const y = pos.getY(i) + Math.sin(t * 1.3 + seed) * 0.35 * dt;
          const z = pos.getZ(i) + Math.cos(t * 1.0 + seed) * 0.45 * dt;
          if (x > 17) x = -17;
          pos.setXYZ(i, x, y, z);
        }
        pos.needsUpdate = true;
      }

      if (this.weatherSecondaryPoints && this.weatherSecondarySeeds) {
        const pos = this.weatherSecondaryPoints.geometry.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < pos.count; i++) {
          const seed = this.weatherSecondarySeeds[i];
          let x = pos.getX(i) + (1.8 + Math.sin(t * 1.2 + seed) * 0.4) * dt;
          const y = pos.getY(i) + Math.sin(t * 1.5 + seed) * 0.35 * dt;
          const z = pos.getZ(i) + Math.cos(t * 1.1 + seed) * 0.4 * dt;
          if (x > 16) x = -16;
          pos.setXYZ(i, x, y, z);
        }
        pos.needsUpdate = true;
      }
    } else if (map === 'blackhole') {
      const hazard = this.latestHazard?.map === 'blackhole' ? this.latestHazard : null;
      const pullBoost = hazard ? 1 + hazard.pullStrength * 1.4 : 1.0;
      if (this.weatherPrimaryPoints && this.weatherPrimarySeeds) {
        const pos = this.weatherPrimaryPoints.geometry.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < pos.count; i++) {
          const seed = this.weatherPrimarySeeds[i];
          const px = pos.getX(i);
          let py = pos.getY(i);
          const pz = pos.getZ(i);
          let r = Math.hypot(px, pz);
          let ang = Math.atan2(pz, px);
          ang += (0.45 + 1.8 / Math.max(2.2, r)) * pullBoost * dt;
          r -= (0.45 + (seed % 0.6)) * pullBoost * dt;
          py += Math.sin(t * 1.4 + seed) * 0.45 * dt;
          const minR = this.bossRig ? 5.0 : 2.4;
          if (r < minR) {
            r = 14.0 + (seed % 4.0);
            py = 0.2 + ((seed * 3.1) % 7.5);
          }
          pos.setXYZ(i, Math.cos(ang) * r, py, Math.sin(ang) * r);
        }
        pos.needsUpdate = true;
      }
    } else if (map === 'candy_factory') {
      if (this.weatherPrimaryPoints && this.weatherPrimarySeeds) {
        const pos = this.weatherPrimaryPoints.geometry.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < pos.count; i++) {
          const seed = this.weatherPrimarySeeds[i];
          let x = pos.getX(i) + (1.35 + Math.sin(seed) * 0.4) * dt;
          let y = pos.getY(i) - (0.35 + (seed % 0.25)) * dt + Math.sin(t * 2.2 + seed) * 0.28 * dt;
          const z = pos.getZ(i) + Math.cos(t * 1.4 + seed) * 0.35 * dt;
          if (x > 16) x = -16;
          if (y < 0.4) y = 9.0;
          pos.setXYZ(i, x, y, z);
        }
        pos.needsUpdate = true;
      }
    } else if (map === 'ice_rink') {
      if (this.weatherPrimaryPoints && this.weatherPrimarySeeds) {
        const pos = this.weatherPrimaryPoints.geometry.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < pos.count; i++) {
          const seed = this.weatherPrimarySeeds[i];
          let x = pos.getX(i) + (1.1 + Math.sin(seed) * 0.4) * dt;
          const y = pos.getY(i) + Math.sin(t * 1.2 + seed) * 0.2 * dt;
          const z = pos.getZ(i) + Math.cos(t * 0.9 + seed) * 0.28 * dt;
          if (x > 16) x = -16;
          pos.setXYZ(i, x, y, z);
        }
        pos.needsUpdate = true;
      }
      if (this.weatherSecondaryPoints && this.weatherSecondarySeeds) {
        const pos = this.weatherSecondaryPoints.geometry.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < pos.count; i++) {
          const seed = this.weatherSecondarySeeds[i];
          const x = pos.getX(i) + Math.sin(t * 0.8 + seed) * 0.3 * dt;
          let y = pos.getY(i) - 0.18 * dt;
          const z = pos.getZ(i) + Math.cos(t * 0.7 + seed) * 0.25 * dt;
          if (y < 2.8) y = 9.4;
          pos.setXYZ(i, x, y, z);
        }
        pos.needsUpdate = true;
      }
    } else if (map === 'gauntlet') {
      if (this.weatherPrimaryPoints && this.weatherPrimarySeeds) {
        const pos = this.weatherPrimaryPoints.geometry.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < pos.count; i++) {
          const seed = this.weatherPrimarySeeds[i];
          const x = pos.getX(i) + Math.sin(t * 1.8 + seed) * 0.45 * dt;
          const y = pos.getY(i) + Math.cos(t * 2.1 + seed) * 0.3 * dt;
          let z = pos.getZ(i) + (2.8 + (seed % 1.8)) * dt;
          if (z > 38) z = -38;
          pos.setXYZ(i, x, y, z);
        }
        pos.needsUpdate = true;
      }
      if (this.weatherLines && this.weatherLineSeeds) {
        const pos = this.weatherLines.geometry.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < this.weatherLineSeeds.length; i++) {
          const mult = this.weatherLineSeeds[i];
          let x = pos.getX(i * 2);
          let y = pos.getY(i * 2);
          let z = pos.getZ(i * 2) + 18 * mult * dt;
          if (z > 38) {
            x = (Math.random() - 0.5) * 20;
            y = 0.8 + Math.random() * 5.8;
            z = -38;
          }
          pos.setXYZ(i * 2, x, y, z);
          pos.setXYZ(i * 2 + 1, x, y, z - 1.6);
        }
        pos.needsUpdate = true;
      }
    } else if (map === 'sky_tower') {
      if (this.weatherPrimaryPoints && this.weatherPrimarySeeds) {
        const pos = this.weatherPrimaryPoints.geometry.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < pos.count; i++) {
          const mult = this.weatherPrimarySeeds[i];
          let x = pos.getX(i) - 2.6 * mult * dt;
          const y = pos.getY(i) + Math.sin(t * 0.8 + i) * 0.25 * dt;
          const z = pos.getZ(i) + Math.cos(t * 0.6 + i) * 0.2 * dt;
          if (x < -18) x = 18;
          pos.setXYZ(i, x, y, z);
        }
        pos.needsUpdate = true;
      }
      if (this.weatherSecondaryPoints && this.weatherSecondarySeeds) {
        const pos = this.weatherSecondaryPoints.geometry.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < pos.count; i++) {
          const seed = this.weatherSecondarySeeds[i];
          const x = pos.getX(i) + Math.sin(t * 1.4 + seed) * 0.45 * dt;
          let y = pos.getY(i) + (0.75 + (seed % 0.6)) * dt;
          const z = pos.getZ(i) + Math.cos(t * 1.2 + seed) * 0.4 * dt;
          if (y > 12.2) y = 0.4;
          pos.setXYZ(i, x, y, z);
        }
        pos.needsUpdate = true;
      }
    } else if (map === 'plaza') {
      if (this.weatherPrimaryPoints && this.weatherPrimarySeeds) {
        const pos = this.weatherPrimaryPoints.geometry.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < pos.count; i++) {
          const seed = this.weatherPrimarySeeds[i];
          let x = pos.getX(i) + Math.sin(t * 1.45 + seed) * 0.72 * dt;
          let y = pos.getY(i) - (0.85 + (seed % 0.55)) * dt;
          const z = pos.getZ(i) + Math.cos(t * 1.2 + seed) * 0.48 * dt;
          if (x > 16) x = -16;
          else if (x < -16) x = 16;
          if (y < 0.15) {
            y = 9.2;
            x = (Math.random() - 0.5) * 32;
          }
          pos.setXYZ(i, x, y, z);
        }
        pos.needsUpdate = true;
      }
      if (this.weatherSecondaryPoints && this.weatherSecondarySeeds) {
        const pos = this.weatherSecondaryPoints.geometry.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < pos.count; i++) {
          const seed = this.weatherSecondarySeeds[i];
          const x = pos.getX(i) + Math.sin(t * 1.8 + seed) * 0.55 * dt;
          const y = pos.getY(i) + Math.cos(t * 2.2 + seed) * 0.35 * dt;
          const z = pos.getZ(i) + Math.cos(t * 1.5 + seed) * 0.5 * dt;
          pos.setXYZ(i, x, y, z);
        }
        pos.needsUpdate = true;
        const flyMat = this.weatherSecondaryPoints.material as THREE.PointsMaterial;
        flyMat.opacity = 0.55 + Math.sin(t * 3.8) * 0.22;
      }
    } else if (map === 'north_pole') {
      const hazard = this.latestHazard?.map === 'north_pole' ? this.latestHazard : null;
      const targetBlizzard = hazard?.blizzardActive ? 1 : 0;
      this.weatherRainStrength += (targetBlizzard - this.weatherRainStrength) * Math.min(1, dt * 3.2);

      if (this.weatherPrimaryPoints && this.weatherPrimarySeeds) {
        const pos = this.weatherPrimaryPoints.geometry.attributes.position as THREE.BufferAttribute;
        const blizzardBoost = this.weatherRainStrength;
        for (let i = 0; i < pos.count; i++) {
          const seed = this.weatherPrimarySeeds[i];
          const windX = Math.sin(t * 1.45 + seed) * 0.75 + blizzardBoost * (9.5 + (seed % 3.5));
          let x = pos.getX(i) + windX * dt;
          let y = pos.getY(i) - (0.9 + (seed % 0.6) + blizzardBoost * 1.8) * dt;
          let z = pos.getZ(i) + (Math.cos(t * 1.15 + seed) * 0.55 + blizzardBoost * 2.2) * dt;
          if (x > 17) x = -17;
          else if (x < -17) x = 17;
          if (z > 14) z = -14;
          else if (z < -14) z = 14;
          if (y < 0.1) {
            y = 10.5;
            x = (Math.random() - 0.5) * 34;
          }
          pos.setXYZ(i, x, y, z);
        }
        pos.needsUpdate = true;
      }

      if (this.weatherLines && this.weatherLineSeeds) {
        const active = this.snowfallEnabled && this.weatherRainStrength > 0.05;
        this.weatherLines.visible = active;
        if (active) {
          const lineMat = this.weatherLines.material as THREE.LineBasicMaterial;
          lineMat.opacity = this.weatherRainStrength * 0.44;
          const pos = this.weatherLines.geometry.attributes.position as THREE.BufferAttribute;
          const spdX = 24 + this.weatherRainStrength * 14;
          for (let i = 0; i < this.weatherLineSeeds.length; i++) {
            const mult = this.weatherLineSeeds[i];
            let x = pos.getX(i * 2) + spdX * mult * dt;
            let y = pos.getY(i * 2) - dt * (4.5 * mult);
            let z = pos.getZ(i * 2) + dt * (2.6 * mult);
            if (x > 18 || y < 0) {
              x = -18;
              y = 0.8 + Math.random() * 8.5;
              z = (Math.random() - 0.5) * 24;
            }
            pos.setXYZ(i * 2, x, y, z);
            pos.setXYZ(i * 2 + 1, x - 1.55, y + 0.22, z - 0.15);
          }
          pos.needsUpdate = true;
        }
      }
    }
  }
}
