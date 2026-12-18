import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { MAPS } from '../../shared/constants';
import type {
  BossSnapshot,
  CustomMapDefinition,
  CustomMapTheme,
  DestructibleTileSnapshot,
  GraphicsQuality,
  HazardSnapshot,
  KothZoneSnapshot,
  MapId,
  MapPropSnapshot,
} from '../../shared/types';
import { disposeHierarchy } from './WeaponMeshFactory';
import {
  createDetailedAnchorPillar,
  createDetailedDeckCannon,
  createDetailedHazardButton,
  createDetailedJumpPad,
  createParkBench,
  createRealisticPendulumHammer,
  createRealisticSweeperBar,
  createRealisticTerrainBlock,
  createRealisticTree,
  createSculptedArchway,
  createWoodenBarrel,
  isSharedPbrTexture,
  makePbrMaterial,
  tagSharedPbr,
} from './PbrAssetLibrary';
import {
  animateChristmasProps,
  createCandyCanePost,
  createChristmasTree,
  createChristmasWreath,
  createCozyFireplaceHearth,
  createCozySnowman,
  createFairyLightStrand,
  createFestiveStreetLamp,
  createGiftBox,
  createGingerbreadHouse,
  createNutcrackerGuard,
  createSnowDriftMound,
  createWoodenSleigh,
} from './ChristmasAssetLibrary';
import { buildMapMicroDetails, type MicroDetailHandle } from './ArenaMicroDetailer';
import {
  createFluffyStudioMarqueeSign,
  createStudioCycloramaBackdrop,
  createStudioEnvFromProbe,
  createStudioSpotPool,
  getStudioPrimitiveGeometry,
  getStudioTexture,
} from './StudioAssetLibrary';

interface IceTileVisual {
  id: number;
  baseX: number;
  baseZ: number;
  group: THREE.Group;
  capMesh: THREE.Mesh;
  crackMesh: THREE.Mesh;
  active: boolean;
}

interface BobbingProp {
  group: THREE.Object3D;
  baseY: number;
  phase: number;
  bobAmp: number;
  bobSpeed: number;
  tiltAmp: number;
}

interface CloudPuff {
  group: THREE.Group;
  speed: number;
  span: number;
  zRange: number;
}

interface WindRibbon {
  mesh: THREE.Mesh;
  offset: THREE.Vector3;
  speedScale: number;
}

interface ScrollingTrackItem {
  obj: THREE.Object3D;
  span: number;
}

interface TrainSteamPuff {
  mesh: THREE.Mesh;
  phase: number;
  speed: number;
  driftZ: number;
}

interface GeyserVisual {
  id: number;
  group: THREE.Group;
  warningRing: THREE.Mesh;
  crackDecal: THREE.Mesh;
  columnOuter: THREE.Mesh;
  columnCore: THREE.Mesh;
  baseSplashRing: THREE.Mesh;
  droplets: Array<{ mesh: THREE.Mesh; angle: number; radius: number; speed: number }>;
}

interface FlameVisual {
  outer: THREE.Mesh;
  inner: THREE.Mesh;
  phase: number;
}

interface HotpotSteamPuff {
  mesh: THREE.Mesh;
  side: 'left' | 'right';
  x: number;
  z: number;
  phase: number;
  speed: number;
  heightSpan?: number;
}

interface SharkFinVisual {
  group: THREE.Group;
  radiusX: number;
  radiusZ: number;
  speed: number;
  phase: number;
  waterBaseY: number;
}

interface OrbitBird {
  group: THREE.Group;
  wingLeft: THREE.Mesh;
  wingRight: THREE.Mesh;
  radius: number;
  height: number;
  speed: number;
  phase: number;
}

interface DriftingAsteroid {
  mesh: THREE.Mesh;
  orbitRadius: number;
  orbitY: number;
  speed: number;
  phase: number;
  spinX: number;
  spinY: number;
}

interface SwayingLantern {
  group: THREE.Group;
  phase: number;
}

interface StrobeHalo {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  phase: number;
}

interface CelebrationPyro {
  group: THREE.Group;
  core: THREE.Mesh;
  outer: THREE.Mesh;
  coreMat: THREE.MeshBasicMaterial;
  outerMat: THREE.MeshBasicMaterial;
  phase: number;
}

interface RotatingProp {
  obj: THREE.Object3D;
  axis: 'x' | 'y' | 'z';
  speed: number;
}

interface HeliProp {
  group: THREE.Group;
  mainRotor: THREE.Object3D;
  tailRotor: THREE.Object3D;
  radiusX: number;
  radiusZ: number;
  height: number;
  speed: number;
  phase: number;
}

interface EscortJet {
  group: THREE.Group;
  side: -1 | 1;
  flameMat: THREE.MeshBasicMaterial;
  phase: number;
}

interface SkyBlimp {
  group: THREE.Group;
  radiusX: number;
  radiusZ: number;
  height: number;
  speed: number;
  phase: number;
}

interface PirateFrigate {
  group: THREE.Group;
  flashMesh: THREE.Mesh;
  smokeMesh: THREE.Mesh;
  smokeMat: THREE.MeshBasicMaterial;
  baseZ: number;
}

interface HotAirBalloon {
  group: THREE.Group;
  baseX: number;
  baseY: number;
  baseZ: number;
  driftAmpX: number;
  bobAmpY: number;
  speed: number;
  phase: number;
}

interface DestructibleTileVisual {
  id: string;
  mesh: THREE.Mesh;
  edgeLine: THREE.LineSegments;
  mat: THREE.MeshStandardMaterial;
  bevelMat: THREE.MeshStandardMaterial;
  glass: boolean;
  wx: number;
  wz: number;
  h: number;
}

interface BossTelegraphVisual {
  id: string;
  kind: 'circle' | 'laser' | 'line';
  group: THREE.Group;
  fillMesh: THREE.Mesh;
  rimMesh: THREE.Mesh;
  beamMesh?: THREE.Mesh;
  fillMat: THREE.MeshBasicMaterial;
  rimMat: THREE.MeshBasicMaterial;
  beamMat?: THREE.MeshBasicMaterial;
}

interface PlazaPadVisual {
  index: number;
  ringMat: THREE.MeshStandardMaterial;
  discMat: THREE.MeshBasicMaterial;
  labelSprite: THREE.Sprite;
  labelTex: THREE.CanvasTexture;
  lastKey: string;
}

interface CustomColliderBox {
  x: number;
  z: number;
  halfW: number;
  halfD: number;
  topY: number;
  rotY: number;
}

interface MapPropVisual {
  id: string;
  kind: MapPropSnapshot['kind'];
  group: THREE.Group;
  springMesh?: THREE.Mesh;
  capMesh?: THREE.Mesh;
  ringMesh?: THREE.Mesh;
  glowMat?: THREE.MeshStandardMaterial;
  barrelMesh?: THREE.Mesh;
  sparkMesh?: THREE.Mesh;
}

interface CrowdInstanceSlot {
  x: number;
  baseY: number;
  z: number;
  cosY: number;
  sinY: number;
  phase: number;
  shirtHex: number;
  hatHex: number;
}

interface InstancedCrowdBatch {
  meshes: THREE.InstancedMesh[];
  slots: CrowdInstanceSlot[];
  lastUpdateTime: number;
}

const OCT_SIN = Math.sin(Math.PI / 8); // ~0.3826834324
const OCT_COS = Math.cos(Math.PI / 8); // ~0.9238795325
const HEX_APOTHEM = 0.8660254037844386;

/** Exact point-in-octagon matching CANNON.Cylinder(R, R, h, 8). */
function isPointInOctagon(x: number, z: number, cx: number, cz: number, radius: number): boolean {
  const dx = Math.abs(x - cx);
  const dz = Math.abs(z - cz);
  const apothem = radius * OCT_COS;
  return OCT_SIN * dx + OCT_COS * dz <= apothem && OCT_COS * dx + OCT_SIN * dz <= apothem;
}

/** Exact point-in-hexagon matching CANNON.Cylinder(R, R, h, 6). */
function isPointInHex(x: number, z: number, cx: number, cz: number, radius: number): boolean {
  const dx = Math.abs(x - cx);
  const dz = Math.abs(z - cz);
  const apothem = radius * HEX_APOTHEM;
  return dx <= apothem && 0.5 * dx + HEX_APOTHEM * dz <= apothem;
}

export class ArenaRenderer {
  public readonly root = new THREE.Group();
  private currentMap: MapId | null = null;
  private arenaTextures: THREE.Texture[] = [];
  private floorMeshes: THREE.Object3D[] = [];
  private readonly scratchActivePropIds = new Set<string>();
  private readonly scratchActiveTileIds = new Set<string>();
  private readonly scratchActiveTelegraphIds = new Set<string>();

  // Submarine refs
  private subWaterPlane: THREE.Mesh | null = null;
  private subWaterShader: THREE.ShaderMaterial | null = null;
  private subFoamRing: THREE.Mesh | null = null;
  private subBowWakeRing: THREE.Mesh | null = null;
  private subConningWakeRing: THREE.Mesh | null = null;
  private subWakeRings: THREE.Mesh[] = [];
  private subPeriscope: THREE.Group | null = null;
  private subRadar: THREE.Group | null = null;
  private subPropeller: THREE.Group | null = null;
  private subBeacons: THREE.MeshStandardMaterial[] = [];
  private subSirenHalos: THREE.Mesh[] = [];
  private subBuoys: BobbingProp[] = [];
  private subClouds: CloudPuff[] = [];

  // Iceberg refs
  private iceWaterShader: THREE.ShaderMaterial | null = null;
  private iceAuroraShaders: THREE.ShaderMaterial[] = [];
  private iceBeaconGroup: THREE.Group | null = null;
  private iceBeaconMat: THREE.MeshStandardMaterial | null = null;
  private iceTiles = new Map<number, IceTileVisual>();
  private iceDriftProps: BobbingProp[] = [];
  private snowPoints: THREE.Points | null = null;

  // Skywing refs
  private planeGroup: THREE.Group | null = null;
  private propellers: THREE.Group[] = [];
  private propBlurDiscs: THREE.Mesh[] = [];
  private skyWingBeacons: THREE.MeshStandardMaterial[] = [];
  private skyCloudFloorShader: THREE.ShaderMaterial | null = null;
  private clouds: CloudPuff[] = [];
  private windRibbons: WindRibbon[] = [];
  private currentPlaneTiltZ = 0;

  // Train refs
  private trainGroup: THREE.Group | null = null;
  private trainWheels: THREE.Object3D[] = [];
  private trainSideRods: Array<{ mesh: THREE.Object3D; baseX: number; baseY: number; phase: number }> = [];
  private trainSteamPuffs: TrainSteamPuff[] = [];
  private trainScrollItems: ScrollingTrackItem[] = [];
  private trainRiverShader: THREE.ShaderMaterial | null = null;
  private trainGantry: THREE.Group | null = null;
  private trainGantryBeacons: THREE.MeshStandardMaterial[] = [];
  private trainGantryHalos: THREE.Mesh[] = [];

  // Volcano refs
  private volcanoLavaMesh: THREE.Mesh | null = null;
  private volcanoLavaShader: THREE.ShaderMaterial | null = null;
  private volcanoFlames: FlameVisual[] = [];
  private volcanoGeysers: GeyserVisual[] = [];

  // Stadium refs
  private stadiumGoalLeft: THREE.Group | null = null;
  private stadiumGoalRight: THREE.Group | null = null;
  private stadiumGoalGlowLeft: THREE.MeshStandardMaterial | null = null;
  private stadiumGoalGlowRight: THREE.MeshStandardMaterial | null = null;
  private stadiumCrowdBatch: InstancedCrowdBatch | null = null;
  private stadiumFlags: THREE.Mesh[] = [];
  private stadiumFloodMat: THREE.MeshStandardMaterial | null = null;
  private stadiumLedMat: THREE.MeshStandardMaterial | null = null;
  private stadiumSweepRays: Array<{ mesh: THREE.Mesh; baseRotX: number; baseRotZ: number; phase: number }> = [];

  // KOTH Capture Zone refs
  private kothGroup: THREE.Group | null = null;
  private kothOuterRing: THREE.Mesh | null = null;
  private kothInnerDisc: THREE.Mesh | null = null;
  private kothSpinnerRing: THREE.Mesh | null = null;
  private kothBeacon: THREE.Mesh | null = null;

  // Hotpot refs
  private hotpotSpicyShader: THREE.ShaderMaterial | null = null;
  private hotpotBoneShader: THREE.ShaderMaterial | null = null;
  private hotpotSteamPuffs: HotpotSteamPuff[] = [];
  private hotpotFloaters: BobbingProp[] = [];

  // Pirate refs
  private piratePortShip: THREE.Group | null = null;
  private pirateStarboardShip: THREE.Group | null = null;
  private pirateWaterShader: THREE.ShaderMaterial | null = null;
  private pirateSails: THREE.Mesh[] = [];
  private pirateBarrels: BobbingProp[] = [];
  private pirateHullFoams: THREE.Mesh[] = [];

  // Interactive Map Props
  private mapPropVisuals = new Map<string, MapPropVisual>();
  private propClock = 0;

  // Blackhole refs
  private blackholeShader: THREE.ShaderMaterial | null = null;
  private blackholePulseRings: THREE.Mesh[] = [];
  private blackholeRingMats: THREE.MeshBasicMaterial[] = [];
  private blackholeFloorGlowMat: THREE.MeshStandardMaterial | null = null;
  private blackholeOrbitalGroup: THREE.Group | null = null;
  private blackholeVortexGroup: THREE.Group | null = null;
  private blackholeJetMeshes: THREE.Mesh[] = [];
  private blackholeCenterRays: THREE.Mesh[] = [];
  private blackholeAlert = 0;
  private bossActive = false;

  // Candy Factory refs
  private candyBeltTex: THREE.CanvasTexture | null = null;
  private candyHopperRedMat: THREE.MeshStandardMaterial | null = null;
  private candyHopperBlueMat: THREE.MeshStandardMaterial | null = null;
  private candyMarshmallows: BobbingProp[] = [];

  // Ice Rink refs
  private iceRinkGoalGlowLeft: THREE.MeshStandardMaterial | null = null;
  private iceRinkGoalGlowRight: THREE.MeshStandardMaterial | null = null;
  private iceRinkCrowdBatch: InstancedCrowdBatch | null = null;

  // Deadly Green Poison Fog refs
  private poisonFogGroup: THREE.Group | null = null;
  private poisonFogFloorShader: THREE.ShaderMaterial | null = null;
  private poisonFogWallMesh: THREE.Mesh | null = null;
  private poisonFogWallShader: THREE.ShaderMaterial | null = null;
  private poisonFogClock = 0;

  // Studio PMREM IBL Environment, Quality & Volumetric God-Rays
  private envGenerator: THREE.PMREMGenerator | null = null;
  private envTargets = new Map<string, THREE.WebGLRenderTarget>();
  private envCache = new Map<string, THREE.Texture>();
  private contactAoTex: THREE.CanvasTexture | null = null;
  private contactAoGeo: THREE.BufferGeometry | null = null;
  private arenaContactAoMat: THREE.MeshBasicMaterial | null = null;
  private lightingQuality: GraphicsQuality = 'high';
  private godRayMeshes: THREE.Mesh[] = [];
  private godRayShaders: THREE.ShaderMaterial[] = [];

  // Living World Background Refs
  private bgSharks: SharkFinVisual[] = [];
  private bgBirds: OrbitBird[] = [];
  private bgAsteroids: DriftingAsteroid[] = [];
  private hotpotLanterns: SwayingLantern[] = [];
  private stadiumStrobes: StrobeHalo[] = [];
  private iceRinkStrobes: StrobeHalo[] = [];

  // Cinema Mega-World Setpiece Refs
  private celebrationTimer = 0;
  private celebrationColor = 0xffd700;
  private celebrationPyros: CelebrationPyro[] = [];
  private waterfallShaders: THREE.ShaderMaterial[] = [];
  private polarJetShaders: THREE.ShaderMaterial[] = [];
  private megaSpinners: RotatingProp[] = [];
  private subHelis: HeliProp[] = [];
  private subLighthouseSweep: THREE.Group | null = null;
  private skyEscortJets: EscortJet[] = [];
  private stadiumBlimp: SkyBlimp | null = null;
  private pirateEnemyShip: PirateFrigate | null = null;
  private candyBalloons: HotAirBalloon[] = [];
  private iceRinkSearchlights: THREE.Group[] = [];

  // Season 2.0 Arena, Destructibles, Boss Telegraphs, Plaza & Custom Map Refs
  private activeCustomMap: CustomMapDefinition | null = null;
  private customColliders: CustomColliderBox[] = [];
  private destructibleTiles = new Map<string, DestructibleTileVisual>();
  private lastTileSnapshots: DestructibleTileSnapshot[] = [];
  private telegraphVisuals = new Map<string, BossTelegraphVisual>();
  private gauntletSweeper1: THREE.Group | null = null;
  private gauntletSweeper2: THREE.Group | null = null;
  private gauntletHammer1: THREE.Group | null = null;
  private gauntletHammer2: THREE.Group | null = null;
  private gauntletBeltTex: THREE.CanvasTexture | null = null;
  private gauntletCheckpointMats: THREE.MeshStandardMaterial[] = [];
  private plazaPads: PlazaPadVisual[] = [];
  private plazaGachaGlobe: THREE.Group | null = null;
  private plazaGachaTimer = 0;
  private microDetailHandle: MicroDetailHandle | null = null;
  private microDetailGroups: THREE.Object3D[] = [];
  private northPoleBeltTexN: THREE.CanvasTexture | null = null;
  private northPoleBeltTexS: THREE.CanvasTexture | null = null;
  private northPoleBeltGifts: Array<{ group: THREE.Group; isNorth: boolean; baseX: number; baseZ: number; phase: number }> = [];
  private northPoleHearthRingMat: THREE.MeshBasicMaterial | null = null;
  private northPoleHearthGlowMat: THREE.MeshStandardMaterial | null = null;
  private northPoleSleighGroup: THREE.Group | null = null;
  private northPoleSleighTrailMat: THREE.MeshBasicMaterial | null = null;
  private northPoleWindmillFan: THREE.Group | null = null;

  // Studio Stage refs
  private studioSpotBeams: Array<{ group: THREE.Group; baseRotZ: number; phase: number }> = [];
  private studioFlashRingMat: THREE.MeshBasicMaterial | null = null;
  private studioCenterPoolMat: THREE.MeshBasicMaterial | null = null;
  private studioWarningDiscMat: THREE.MeshBasicMaterial | null = null;
  private studioDiffuserMats: THREE.MeshStandardMaterial[] = [];

  public loadMap(map: MapId): void {
    this.buildMap(map, null);
  }

  public buildMap(map: MapId, customMap?: CustomMapDefinition | null): void {
    this.clear();
    this.currentMap = map;
    this.activeCustomMap = customMap ?? null;

    if (map === 'submarine') {
      this.buildSubmarine();
    } else if (map === 'iceberg') {
      this.buildIceberg();
    } else if (map === 'skywing') {
      this.buildSkywing();
    } else if (map === 'train') {
      this.buildTrain();
    } else if (map === 'stadium') {
      this.buildStadium();
    } else if (map === 'hotpot') {
      this.buildHotpot();
    } else if (map === 'pirate') {
      this.buildPirate();
    } else if (map === 'blackhole') {
      this.buildBlackhole();
    } else if (map === 'candy_factory') {
      this.buildCandyFactory();
    } else if (map === 'ice_rink') {
      this.buildIceRink();
    } else if (map === 'gauntlet') {
      this.buildGauntlet();
    } else if (map === 'sky_tower') {
      this.buildSkyTower();
    } else if (map === 'plaza') {
      this.buildPlaza();
    } else if (map === 'custom') {
      this.buildCustomArena(customMap ?? null);
    } else if (map === 'north_pole') {
      this.buildNorthPole();
    } else if (map === 'studio') {
      this.buildStudio();
    } else {
      this.buildVolcano();
    }

    const preMicroChildCount = this.root.children.length;
    this.microDetailHandle = buildMapMicroDetails(map, this.root);
    this.microDetailGroups = this.root.children.slice(preMicroChildCount);

    this.pruneArenaShadowCasters(map);
    this.applyQualityToCurrentArena();
  }

  public getGroundYAt(x: number, z: number, hazard: HazardSnapshot | null): number | null {
    const map = hazard?.map ?? this.currentMap;
    if (!map) return null;

    if (map === 'submarine') {
      const ax = Math.abs(x);
      const az = Math.abs(z);
      if (ax <= 2.25 && az <= 1.75) return 2.9;
      if (ax >= 2.0 && ax <= 3.1 && az <= 1.45) return 1.9;
      if (ax >= 2.8 && ax <= 4.0 && az <= 1.45) return 0.9;
      if (ax <= 10.55 && az <= 4.35) return 0;
      if (ax <= 14.05 && az <= 2.65) return 0;
      return null;
    }

    if (map === 'iceberg') {
      if (hazard?.map === 'iceberg') {
        const tiles = hazard.tiles;
        for (let i = 0; i < tiles.length; i++) {
          const t = tiles[i];
          if (t.state !== 'solid' && t.state !== 'shaking') continue;
          const r = t.id === 0 ? 6.2 : 4.4;
          if (isPointInHex(x, z, t.x, t.z, r)) return 0;
        }
        return null;
      }
      if (isPointInHex(x, z, 0, 0, 6.2)) return 0;
      for (let k = 0; k < 6; k++) {
        const a = (k * Math.PI) / 3;
        if (isPointInHex(x, z, Math.cos(a) * 9.8, Math.sin(a) * 9.8, 4.4)) return 0;
      }
      return null;
    }

    if (map === 'skywing') {
      const ax = Math.abs(x);
      const az = Math.abs(z);
      if (x >= 5.95 && x <= 9.25 && az <= 1.65) return 1.1;
      if (x >= -11.05 && x <= -6.55 && az <= 4.85) return 0.2;
      if (ax <= 10.65 && az <= 2.75) return 0;
      if (ax <= 3.65 && az <= 11.65) return 0;
      return null;
    }

    if (map === 'train') {
      const ax = Math.abs(x);
      const az = Math.abs(z);
      if (x >= 5.25 && x <= 8.35 && az <= 2.65) return 1.0;
      if (x >= -11.65 && x <= -8.75 && az <= 2.35) return 1.0;
      if (x >= 5.05 && x <= 13.35 && az <= 3.25) return 0;
      if (ax <= 4.85 && az <= 3.25) return 0;
      if (x >= -13.35 && x <= -5.05 && az <= 3.25) return 0;
      if (ax >= 4.4 && ax <= 5.5 && az <= 1.45) return -0.02;
      return null;
    }

    if (map === 'stadium') {
      const ax = Math.abs(x);
      const az = Math.abs(z);
      if (ax <= 12.1 && az <= 7.6) return 0;
      if (ax <= 14.3 && az <= 3.3) return 0;
      return null;
    }

    if (map === 'hotpot') {
      const ax = Math.abs(x);
      const az = Math.abs(z);
      if (ax <= 1.35 && az <= 7.55) return 0;
      if (Math.abs(x + 5.6) <= 2.65 && Math.abs(z + 3.6) <= 2.35) return 0;
      if (Math.abs(x - 5.6) <= 2.65 && Math.abs(z - 3.6) <= 2.35) return 0;
      if (Math.hypot(x + 5.6, z - 3.6) <= 3.15) return 0;
      if (Math.hypot(x - 5.6, z + 3.6) <= 3.15) return 0;
      if (Math.hypot(ax - 10.6, z) <= 3.35) return 0;
      if (
        (Math.abs(ax - 2.2) <= 1.75 && Math.abs(az - 3.6) <= 1.15) ||
        (Math.abs(ax - 8.2) <= 1.75 && az <= 1.15)
      ) {
        return -0.02;
      }
      return null;
    }

    if (map === 'pirate') {
      const ax = Math.abs(x);
      if (Math.abs(ax - 7.4) <= 3.95 && z >= -8.35 && z <= -4.05) return 1.0;
      if (Math.abs(ax - 7.4) <= 1.95 && z >= -4.1 && z <= -2.75) return 0.5;
      if (Math.abs(ax - 7.4) <= 4.25 && Math.abs(z) <= 8.45) return 0;
      if (ax <= 3.55 && (Math.abs(z + 2.6) <= 1.35 || Math.abs(z - 3.6) <= 1.35)) return 0;
      return null;
    }

    if (map === 'blackhole') {
      return Math.hypot(x, z) <= 11.85 ? 0 : null;
    }

    if (map === 'candy_factory') {
      return Math.abs(x) <= 12.05 && Math.abs(z) <= 8.05 ? 0 : null;
    }

    if (map === 'ice_rink') {
      const ax = Math.abs(x);
      const az = Math.abs(z);
      if (ax <= 13.05 && az <= 8.05) return 0;
      if (ax <= 14.15 && az <= 2.75) return 0;
      return null;
    }

    if (map === 'gauntlet') {
      const ax = Math.abs(x);
      if (ax <= 6.05 && z >= 26.95 && z <= 37.05) return 0;
      if (ax <= 6.05 && z >= 10.95 && z <= 25.05) return 0;
      if (ax <= 4.55 && z >= -5.05 && z <= 9.05) return 0;
      if (ax <= 5.05 && z >= -30.05 && z <= -21.95) return 0;
      if (ax <= 7.05 && z >= -39.05 && z <= -30.95) return 0;
      let sawGlass = false;
      for (const t of this.lastTileSnapshots) {
        if (!t.glass) continue;
        sawGlass = true;
        if (!t.broken && Math.abs(x - t.x) <= t.wx * 0.5 + 0.05 && Math.abs(z - t.z) <= t.wz * 0.5 + 0.05) {
          return 0;
        }
      }
      if (sawGlass) return null;
      if (Math.abs(ax - 2.2) <= 1.85) {
        for (const gz of [-8.2, -10.9, -13.6, -16.3, -19.0, -21.7]) {
          if (Math.abs(z - gz) <= 1.15) return 0;
        }
      }
      return null;
    }

    if (map === 'sky_tower') {
      let sawTower = false;
      let bestY: number | null = null;
      for (const t of this.lastTileSnapshots) {
        if (t.glass) continue;
        sawTower = true;
        if (t.broken) continue;
        if (Math.abs(x - t.x) <= t.wx * 0.5 + 0.05 && Math.abs(z - t.z) <= t.wz * 0.5 + 0.05) {
          const topY = this.resolveDestructibleTopY(t);
          if (bestY === null || topY > bestY) bestY = topY;
        }
      }
      if (sawTower) return bestY;
      if (Math.abs(x) <= 6.25 && Math.abs(z) <= 6.25) {
        for (const cx of [-4.2, 0, 4.2]) {
          for (const cz of [-4.2, 0, 4.2]) {
            if (Math.abs(x - cx) <= 2.05 && Math.abs(z - cz) <= 2.05) return 8.4;
          }
        }
      }
      return null;
    }

    if (map === 'plaza') {
      return Math.abs(x) <= 11.05 && Math.abs(z) <= 9.05 ? 0 : null;
    }

    if (map === 'custom') {
      if (this.customColliders.length === 0) {
        return Math.abs(x) <= 7.05 && Math.abs(z) <= 7.05 ? 0 : null;
      }
      let bestY: number | null = null;
      for (const box of this.customColliders) {
        const dx = x - box.x;
        const dz = z - box.z;
        const c = Math.cos(box.rotY);
        const s = Math.sin(box.rotY);
        const lx = dx * c - dz * s;
        const lz = dx * s + dz * c;
        if (Math.abs(lx) <= box.halfW + 0.05 && Math.abs(lz) <= box.halfD + 0.05) {
          if (bestY === null || box.topY > bestY) bestY = box.topY;
        }
      }
      return bestY;
    }

    if (map === 'north_pole') {
      if (Math.hypot(x, z) <= 2.85) return 0.25;
      if (Math.abs(x) <= 11.55 && Math.abs(z) <= 8.85) return 0;
      return null;
    }

    if (map === 'studio') {
      if (Math.abs(x) <= 3.45 && z >= -6.95 && z <= -4.25) return 1.15;
      if (Math.abs(Math.abs(x) - 6.8) <= 1.85 && z >= -5.65 && z <= -1.95) return 0.75;
      if (Math.abs(Math.abs(x) - 5.4) <= 1.45 && z >= 2.95 && z <= 5.45) return 0.45;
      if (Math.abs(x) <= 11.05 && Math.abs(z) <= 8.05) return 0;
      return null;
    }

    // volcano
    if (isPointInOctagon(x, z, 0, 0, 3.2)) return 0.9;
    if (isPointInOctagon(x, z, 0, 0, 8.8)) return 0;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        if (isPointInHex(x, z, sx * 8.49, sz * 8.49, 3.2)) return 0;
        const dx = x - sx * 6.4;
        const dz = z - sz * 6.4;
        const u = (sx * dx + sz * dz) * Math.SQRT1_2;
        const v = (-sz * dx + sx * dz) * Math.SQRT1_2;
        if (Math.abs(u) <= 2.15 && Math.abs(v) <= 1.25) return -0.02;
      }
    }
    return null;
  }

  public getFloorMeshes(): THREE.Object3D[] {
    if (this.currentMap === 'iceberg') {
      const active: THREE.Object3D[] = [];
      for (const tile of this.iceTiles.values()) {
        if (tile.active) active.push(tile.capMesh);
      }
      return active;
    }
    if (this.currentMap === 'sky_tower' || this.currentMap === 'gauntlet') {
      const active: THREE.Object3D[] = [...this.floorMeshes];
      for (const tile of this.destructibleTiles.values()) {
        if (tile.mesh.visible) active.push(tile.mesh);
      }
      return active;
    }
    return this.floorMeshes;
  }

  public update(hazard: HazardSnapshot | null, dt: number, time: number): void {
    if (!this.currentMap) return;

    if (this.currentMap === 'submarine') {
      this.updateSubmarine(hazard, dt, time);
    } else if (this.currentMap === 'iceberg') {
      this.updateIceberg(hazard, dt, time);
    } else if (this.currentMap === 'skywing') {
      this.updateSkywing(hazard, dt, time);
    } else if (this.currentMap === 'train') {
      this.updateTrain(hazard, dt, time);
    } else if (this.currentMap === 'stadium') {
      this.updateStadium(hazard, dt, time);
    } else if (this.currentMap === 'hotpot') {
      this.updateHotpot(hazard, dt, time);
    } else if (this.currentMap === 'pirate') {
      this.updatePirate(hazard, dt, time);
    } else if (this.currentMap === 'blackhole') {
      this.updateBlackhole(hazard, dt, time);
    } else if (this.currentMap === 'candy_factory') {
      this.updateCandyFactory(hazard, dt, time);
    } else if (this.currentMap === 'ice_rink') {
      this.updateIceRink(hazard, dt, time);
    } else if (this.currentMap === 'gauntlet') {
      this.updateGauntlet(hazard, dt, time);
    } else if (this.currentMap === 'sky_tower') {
      this.updateSkyTower(hazard, dt, time);
    } else if (this.currentMap === 'plaza') {
      this.updatePlaza(hazard, dt, time);
    } else if (this.currentMap === 'custom') {
      this.updateCustomArena(hazard, dt, time);
    } else if (this.currentMap === 'north_pole') {
      this.updateNorthPole(hazard, dt, time);
    } else if (this.currentMap === 'studio') {
      this.updateStudio(hazard, dt, time);
    } else if (this.currentMap === 'volcano') {
      this.updateVolcano(hazard, dt, time);
    }

    if (this.celebrationTimer > 0) {
      this.celebrationTimer = Math.max(0, this.celebrationTimer - dt);
    }
    for (const rayMat of this.godRayShaders) {
      rayMat.uniforms.uTime.value = time;
    }
    for (const wfMat of this.waterfallShaders) {
      wfMat.uniforms.uTime.value = time;
    }
    this.updateBackgroundProps(hazard, dt, time);
    if (this.lightingQuality !== 'smooth') {
      this.microDetailHandle?.update(dt, time);
    }
    animateChristmasProps(this.root, time);
  }

  public triggerArenaCelebration(colorHex = 0xffd700): void {
    this.celebrationTimer = 2.8;
    this.celebrationColor = colorHex;
  }

  public setLightingQuality(quality: GraphicsQuality): void {
    this.lightingQuality = quality;
    this.applyQualityToCurrentArena();
  }

  /**
   * One-time post-build arena optimization pass:
   * - Tags ArenaMicroDetails & decorative holiday props for quality tiering
   * - Prunes shadow casters sitting outside the shadow camera footprint or tiny sub-0.36m baubles
   * - Records baseline material clearcoat/sheen & max mesh radius so quality switches stay zero-leak
   */
  private pruneArenaShadowCasters(map: MapId): void {
    this.root.updateMatrixWorld(true);

    const floorSet = new Set<THREE.Object3D>(this.floorMeshes);
    const microSet = new Set<THREE.Object3D>();
    for (const grp of this.microDetailGroups) {
      grp.traverse((o) => microSet.add(o));
    }

    const maxX = 18.5;
    const maxZ = map === 'gauntlet' ? 42.0 : 16.5;
    const minY = -2.5;
    const tmpCenter = new THREE.Vector3();
    const tmpScale = new THREE.Vector3();

    const isInsideNamedGroup = (obj: THREE.Object3D, pattern: RegExp): boolean => {
      let cur: THREE.Object3D | null = obj;
      while (cur && cur !== this.root) {
        if (cur.name && pattern.test(cur.name)) return true;
        cur = cur.parent;
      }
      return false;
    };

    this.root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;

      const isFloor = floorSet.has(obj);
      const isMicro = microSet.has(obj);
      const isWreathOrLights = isInsideNamedGroup(obj, /^(ChristmasWreath|FairyLightStrand)$/i);
      const isDecorProp =
        isWreathOrLights || isInsideNamedGroup(obj, /^(ChristmasTree|GingerbreadHouse)$/i);

      let worldRadius = 1.0;
      if (obj.geometry) {
        if (!obj.geometry.boundingSphere) {
          obj.geometry.computeBoundingSphere();
        }
        const bs = obj.geometry.boundingSphere;
        if (bs) {
          tmpCenter.copy(bs.center).applyMatrix4(obj.matrixWorld);
          tmpScale.setFromMatrixScale(obj.matrixWorld);
          const maxAxisScale = Math.max(
            Math.abs(tmpScale.x),
            Math.abs(tmpScale.y),
            Math.abs(tmpScale.z)
          );
          worldRadius = bs.radius * maxAxisScale;
        } else {
          obj.getWorldPosition(tmpCenter);
        }
      } else {
        obj.getWorldPosition(tmpCenter);
      }

      if (obj.castShadow && !isFloor) {
        const outOfShadowBox =
          Math.abs(tmpCenter.x) > maxX ||
          Math.abs(tmpCenter.z) > maxZ ||
          tmpCenter.y < minY;
        if (outOfShadowBox || isWreathOrLights || worldRadius < 0.36) {
          obj.castShadow = false;
        }
      }

      obj.userData = {
        ...(obj.userData ?? {}),
        isArenaMicroDetail: isMicro,
        isArenaDecorProp: isDecorProp,
        isArenaFloorMesh: isFloor,
        arenaWorldRadius: worldRadius,
        ultraCastShadow: obj.castShadow,
      };

      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of mats) {
        if (!mat || !(mat instanceof THREE.MeshPhysicalMaterial)) continue;
        if (mat.userData.arenaOrigSheen === undefined) {
          mat.userData.arenaOrigSheen = mat.sheen;
          mat.userData.arenaOrigClearcoat = mat.clearcoat;
          mat.userData.arenaMaxMeshRadius = worldRadius;
        } else {
          mat.userData.arenaMaxMeshRadius = Math.max(
            mat.userData.arenaMaxMeshRadius as number,
            worldRadius
          );
        }
      }
    });
  }

  private applyQualityToCurrentArena(): void {
    const quality = this.lightingQuality;
    const isSmooth = quality === 'smooth';
    const isHigh = quality === 'high';
    const showRays = !isSmooth;

    for (const mesh of this.godRayMeshes) {
      mesh.visible = showRays && !(this.bossActive && this.blackholeCenterRays.includes(mesh));
    }

    for (const grp of this.microDetailGroups) {
      grp.visible = !isSmooth;
    }

    const visitedMats = new Set<THREE.Material>();

    this.root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;

      if (typeof obj.userData?.ultraCastShadow === 'boolean') {
        const ultraCast = obj.userData.ultraCastShadow as boolean;
        if (quality === 'ultra') {
          obj.castShadow = ultraCast;
        } else if (isHigh) {
          const isFloor = Boolean(obj.userData.isArenaFloorMesh);
          const isMicro = Boolean(obj.userData.isArenaMicroDetail);
          const isDecor = Boolean(obj.userData.isArenaDecorProp);
          const radius =
            typeof obj.userData.arenaWorldRadius === 'number'
              ? (obj.userData.arenaWorldRadius as number)
              : 1.0;
          obj.castShadow = ultraCast && (isFloor || (!isMicro && !isDecor && radius >= 0.85));
        } else {
          obj.castShadow = false;
        }
      }

      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of mats) {
        if (!mat || visitedMats.has(mat)) continue;
        visitedMats.add(mat);

        // Studio cyclorama backdrop: opaque non-bump pass on 'smooth' to cut full-screen overdraw
        if (mat.userData?.isStudioCyclorama && mat instanceof THREE.MeshStandardMaterial) {
          const origAlpha = (mat.userData.origAlphaMap as THREE.Texture | null) ?? null;
          const origBump = (mat.userData.origBumpMap as THREE.Texture | null) ?? null;
          const origBumpScale =
            typeof mat.userData.origBumpScale === 'number' ? mat.userData.origBumpScale : 0;
          const origOpacity =
            typeof mat.userData.origOpacity === 'number' ? mat.userData.origOpacity : 0.96;

          const nextAlpha = isSmooth ? null : origAlpha;
          const nextBump = isSmooth ? null : origBump;
          const nextTransparent = isSmooth ? false : Boolean(origAlpha);
          const shaderChanged =
            mat.alphaMap !== nextAlpha ||
            mat.bumpMap !== nextBump ||
            mat.transparent !== nextTransparent;

          mat.alphaMap = nextAlpha;
          mat.bumpMap = nextBump;
          mat.bumpScale = isSmooth ? 0 : origBumpScale;
          mat.transparent = nextTransparent;
          mat.depthWrite = !nextTransparent;
          mat.opacity = isSmooth ? 1.0 : origOpacity;
          if (shaderChanged) {
            mat.needsUpdate = true;
          }
          continue;
        }

        if (!(mat instanceof THREE.MeshPhysicalMaterial)) continue;

        if (mat.userData.arenaOrigSheen === undefined) {
          mat.userData.arenaOrigSheen = mat.sheen;
          mat.userData.arenaOrigClearcoat = mat.clearcoat;
        }
        const origSheen = mat.userData.arenaOrigSheen as number;
        const origClearcoat = mat.userData.arenaOrigClearcoat as number;
        const maxRadius =
          typeof mat.userData.arenaMaxMeshRadius === 'number'
            ? (mat.userData.arenaMaxMeshRadius as number)
            : 2.0;

        let nextSheen = origSheen;
        let nextClearcoat = origClearcoat;
        if (isSmooth) {
          nextSheen = 0;
          nextClearcoat = 0;
        } else if (isHigh) {
          // Keep lush clearcoat/sheen on hero surfaces (water, glass, ice, main decks) and drop on small props
          const keepHero = mat.transparent || maxRadius >= 1.35;
          if (!keepHero) {
            nextSheen = 0;
            nextClearcoat = 0;
          }
        }

        const shaderChanged =
          (mat.sheen > 0) !== (nextSheen > 0) ||
          (mat.clearcoat > 0) !== (nextClearcoat > 0);
        mat.sheen = nextSheen;
        mat.clearcoat = nextClearcoat;
        if (shaderChanged) {
          mat.needsUpdate = true;
        }
      }
    });
  }

  /**
   * Builds a 5-draw-call InstancedMesh cheering crowd matching createCheeringSpectator's
   * stylized jersey/beanie/pom/raised-arm silhouette (~1,600 draws -> 5 draws in Stadium!).
   */
  private buildInstancedCrowd(slots: CrowdInstanceSlot[]): InstancedCrowdBatch {
    const count = slots.length;
    const mergeAndFree = (parts: THREE.BufferGeometry[]): THREE.BufferGeometry => {
      const merged = mergeGeometries(parts, false) ?? parts[0].clone();
      for (const p of parts) p.dispose();
      return merged;
    };

    // 1) Shirt layer: plump torso + 2 raised cheering arms (per-instance jersey color)
    const torso = new THREE.SphereGeometry(0.26, 10, 8);
    torso.scale(1, 1.15, 0.88);
    torso.translate(0, 0.5, 0);
    const leftArm = new THREE.CapsuleGeometry(0.065, 0.22, 3, 6);
    leftArm.rotateZ(0.45);
    leftArm.rotateX(-0.35);
    leftArm.translate(-0.29, 0.72, 0.06);
    const rightArm = new THREE.CapsuleGeometry(0.065, 0.22, 3, 6);
    rightArm.rotateZ(-0.45);
    rightArm.rotateX(-0.35);
    rightArm.translate(0.29, 0.72, 0.06);
    const shirtGeo = mergeAndFree([torso, leftArm, rightArm]);

    // 2) Beanie hat layer (per-instance team accent color)
    const hatGeo = new THREE.SphereGeometry(0.22, 10, 7, 0, Math.PI * 2, 0, Math.PI * 0.55);
    hatGeo.translate(0, 0.91, 0);

    // 3) Head skin layer
    const headGeo = new THREE.SphereGeometry(0.21, 10, 8);
    headGeo.translate(0, 0.88, 0);

    // 4) White jersey stripe + beanie pom-pom
    const stripe = new THREE.CylinderGeometry(0.255, 0.255, 0.11, 10);
    stripe.scale(1, 1, 0.89);
    stripe.translate(0, 0.52, 0);
    const pom = new THREE.SphereGeometry(0.065, 6, 5);
    pom.translate(0, 1.15, 0);
    const trimGeo = mergeAndFree([stripe, pom]);

    // 5) Dark legs + eyes
    const legL = new THREE.CylinderGeometry(0.08, 0.09, 0.3, 6);
    legL.translate(-0.11, 0.15, 0);
    const legR = new THREE.CylinderGeometry(0.08, 0.09, 0.3, 6);
    legR.translate(0.11, 0.15, 0);
    const eyeL = new THREE.SphereGeometry(0.032, 5, 5);
    eyeL.translate(-0.075, 0.9, 0.18);
    const eyeR = new THREE.SphereGeometry(0.032, 5, 5);
    eyeR.translate(0.075, 0.9, 0.18);
    const darkGeo = mergeAndFree([legL, legR, eyeL, eyeR]);

    const shirtMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.78, metalness: 0.02 });
    const hatMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.78, metalness: 0.02 });
    const skinMat = new THREE.MeshStandardMaterial({ color: 0xffe0c4, roughness: 0.72 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.78 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x242a34, roughness: 0.55 });

    const shirtMesh = new THREE.InstancedMesh(shirtGeo, shirtMat, count);
    const hatMesh = new THREE.InstancedMesh(hatGeo, hatMat, count);
    const headMesh = new THREE.InstancedMesh(headGeo, skinMat, count);
    const trimMesh = new THREE.InstancedMesh(trimGeo, trimMat, count);
    const darkMesh = new THREE.InstancedMesh(darkGeo, darkMat, count);

    const meshes = [shirtMesh, hatMesh, headMesh, trimMesh, darkMesh];
    const tmpColor = new THREE.Color();
    for (let i = 0; i < count; i++) {
      const s = slots[i];
      shirtMesh.setColorAt(i, tmpColor.setHex(s.shirtHex));
      hatMesh.setColorAt(i, tmpColor.setHex(s.hatHex));
    }
    if (shirtMesh.instanceColor) shirtMesh.instanceColor.needsUpdate = true;
    if (hatMesh.instanceColor) hatMesh.instanceColor.needsUpdate = true;

    for (const m of meshes) {
      m.castShadow = false;
      m.receiveShadow = false;
      m.frustumCulled = false;
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.root.add(m);
    }

    const batch: InstancedCrowdBatch = { meshes, slots, lastUpdateTime: -1 };
    this.updateInstancedCrowd(batch, 0, 4.2, 0.0, true);
    return batch;
  }

  private updateInstancedCrowd(
    batch: InstancedCrowdBatch | null,
    time: number,
    crowdSpeed: number,
    crowdAmp: number,
    force = false
  ): void {
    if (!batch || batch.slots.length === 0) return;
    // Throttle gentle idle crowd bounce to ~20Hz on 'smooth' preset
    if (
      !force &&
      this.lightingQuality === 'smooth' &&
      batch.lastUpdateTime >= 0 &&
      Math.abs(time - batch.lastUpdateTime) < 0.05
    ) {
      return;
    }
    batch.lastUpdateTime = time;

    const baseArr = batch.meshes[0].instanceMatrix.array as Float32Array;
    const slots = batch.slots;
    for (let i = 0; i < slots.length; i++) {
      const s = slots[i];
      const y = s.baseY + (crowdAmp > 0 ? Math.abs(Math.sin(time * crowdSpeed + s.phase)) * crowdAmp : 0);
      const o = i * 16;
      baseArr[o] = s.cosY;
      baseArr[o + 1] = 0;
      baseArr[o + 2] = -s.sinY;
      baseArr[o + 3] = 0;
      baseArr[o + 4] = 0;
      baseArr[o + 5] = 1;
      baseArr[o + 6] = 0;
      baseArr[o + 7] = 0;
      baseArr[o + 8] = s.sinY;
      baseArr[o + 9] = 0;
      baseArr[o + 10] = s.cosY;
      baseArr[o + 11] = 0;
      baseArr[o + 12] = s.x;
      baseArr[o + 13] = y;
      baseArr[o + 14] = s.z;
      baseArr[o + 15] = 1;
    }
    batch.meshes[0].instanceMatrix.needsUpdate = true;
    for (let m = 1; m < batch.meshes.length; m++) {
      const mesh = batch.meshes[m];
      (mesh.instanceMatrix.array as Float32Array).set(baseArr);
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  public invalidateStudioEnvCache(): void {
    for (const key of ['studio', 'menu_studio'] as const) {
      this.envCache.delete(key);
      const oldRt = this.envTargets.get(key);
      if (oldRt) {
        oldRt.dispose();
        this.envTargets.delete(key);
      }
    }
  }

  public createMapEnvironment(
    renderer: THREE.WebGLRenderer,
    key: MapId | 'menu' | 'menu_studio' | 'podium'
  ): THREE.Texture | null {
    const cached = this.envCache.get(key);
    if (cached) return cached;

    if (key === 'studio' || key === 'menu_studio') {
      const probeRt = createStudioEnvFromProbe(renderer);
      if (probeRt) {
        this.envTargets.get(key)?.dispose();
        this.envTargets.set(key, probeRt);
        this.envCache.set(key, probeRt.texture);
        return probeRt.texture;
      }
    }

    try {
      if (!this.envGenerator) {
        this.envGenerator = new THREE.PMREMGenerator(renderer);
        if (typeof this.envGenerator.compileEquirectangularShader === 'function') {
          this.envGenerator.compileEquirectangularShader();
        }
      }

      const palettes: Record<
        MapId | 'menu' | 'menu_studio' | 'podium',
        { sky: number; floor: number; key: number; fill: number; rim: number; keyMul: number }
      > = {
        menu: { sky: 0xdff2ff, floor: 0xffe4bc, key: 0xfff6dc, fill: 0x8ad6ff, rim: 0xffc6df, keyMul: 2.2 },
        menu_studio: { sky: 0x162442, floor: 0x141824, key: 0xfff4de, fill: 0x38bdf8, rim: 0xfbbf24, keyMul: 2.4 },
        podium: { sky: 0x24315c, floor: 0x3b2a58, key: 0xffe28a, fill: 0x56c7ff, rim: 0xff77a9, keyMul: 2.4 },
        submarine: { sky: 0x76d6ff, floor: 0x0b5f80, key: 0xfff6d6, fill: 0x4ce2f0, rim: 0xb8f3ff, keyMul: 2.3 },
        iceberg: { sky: 0xc2f0ff, floor: 0x5fc5eb, key: 0xf4fcff, fill: 0x70e5ff, rim: 0xa5f3d8, keyMul: 2.2 },
        skywing: { sky: 0x74caff, floor: 0xeaf5ff, key: 0xfff7dc, fill: 0x99dcff, rim: 0xffdfba, keyMul: 2.4 },
        train: { sky: 0xffb375, floor: 0x96482b, key: 0xffe4a8, fill: 0xff8c52, rim: 0xa8e0ff, keyMul: 2.3 },
        volcano: { sky: 0x4a1612, floor: 0xff521b, key: 0xffb347, fill: 0xff3b1f, rim: 0x82362a, keyMul: 2.1 },
        stadium: { sky: 0x74d4ff, floor: 0x2b8a3e, key: 0xfff7df, fill: 0x88dcff, rim: 0xffe066, keyMul: 2.3 },
        hotpot: { sky: 0x3d1511, floor: 0xbd6e24, key: 0xffd27a, fill: 0xff5436, rim: 0xfff0c2, keyMul: 2.2 },
        pirate: { sky: 0x6cd8ff, floor: 0x0b7b99, key: 0xfff5d4, fill: 0x42e8dc, rim: 0xffe08a, keyMul: 2.3 },
        blackhole: { sky: 0x101530, floor: 0x1d1647, key: 0x7ce8ff, fill: 0xa855f7, rim: 0xff9f43, keyMul: 2.4 },
        candy_factory: { sky: 0xffe2ee, floor: 0xffb8d4, key: 0xfff9e6, fill: 0x8af5df, rim: 0xff8cbe, keyMul: 2.1 },
        ice_rink: { sky: 0x203559, floor: 0xbfeaff, key: 0xf4fcff, fill: 0x68c6ff, rim: 0xff6b81, keyMul: 2.3 },
        gauntlet: { sky: 0x6f7bf7, floor: 0x2c366b, key: 0xffe4a8, fill: 0x45e8ff, rim: 0xff70a6, keyMul: 2.3 },
        sky_tower: { sky: 0xff9f73, floor: 0x3b486b, key: 0xffe29a, fill: 0xff82a9, rim: 0x70d6ff, keyMul: 2.3 },
        plaza: { sky: 0x8ae0ff, floor: 0x6bcb77, key: 0xfff7dc, fill: 0x70e5ff, rim: 0xffd166, keyMul: 2.2 },
        north_pole: { sky: 0x16386b, floor: 0xdff5ff, key: 0xffd79e, fill: 0x70d6ff, rim: 0x45e8c8, keyMul: 2.3 },
        studio: { sky: 0x162442, floor: 0x161c2c, key: 0xfff3db, fill: 0x38bdf8, rim: 0xfbbf24, keyMul: 2.4 },
        custom: { sky: 0x72d6ff, floor: 0x3b82f6, key: 0xfff6dc, fill: 0x60a5fa, rim: 0xffbe5c, keyMul: 2.2 },
      };

      const pal = palettes[key] ?? palettes.menu;
      const envScene = new THREE.Scene();

      // Studio-grade smooth hemisphere gradient dome (zenith -> glowing horizon band -> ground bounce)
      const horizonCol = new THREE.Color(pal.sky).lerp(new THREE.Color(pal.key), 0.34);
      const domeMat = new THREE.ShaderMaterial({
        uniforms: {
          uZenith: { value: new THREE.Color(pal.sky) },
          uHorizon: { value: horizonCol },
          uGround: { value: new THREE.Color(pal.floor) },
        },
        side: THREE.BackSide,
        depthWrite: false,
        vertexShader: `
          varying vec3 vDir;
          void main() {
            vDir = normalize(position);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform vec3 uZenith;
          uniform vec3 uHorizon;
          uniform vec3 uGround;
          varying vec3 vDir;
          void main() {
            float y = vDir.y;
            vec3 upper = mix(uHorizon, uZenith, pow(clamp(y, 0.0, 1.0), 0.65));
            vec3 lower = mix(uHorizon * 0.82, uGround, pow(clamp(-y, 0.0, 1.0), 0.55));
            vec3 col = y >= 0.0 ? upper : lower;
            float band = exp(-pow(y * 4.5, 2.0)) * 0.16;
            col += uHorizon * band;
            gl_FragColor = vec4(col, 1.0);
          }
        `,
      });
      const skySphere = new THREE.Mesh(new THREE.SphereGeometry(22, 24, 16), domeMat);
      envScene.add(skySphere);

      // Soft radially-feathered studio softbox cards (no harsh rectangular reflection edges)
      const makeSoftbox = (
        w: number,
        h: number,
        colorHex: number,
        intensity: number,
        px: number,
        py: number,
        pz: number
      ): THREE.Mesh => {
        const mat = new THREE.ShaderMaterial({
          uniforms: {
            uColor: { value: new THREE.Color(colorHex).multiplyScalar(intensity) },
          },
          transparent: true,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
          vertexShader: `
            varying vec2 vUv;
            void main() {
              vUv = uv;
              gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }
          `,
          fragmentShader: `
            uniform vec3 uColor;
            varying vec2 vUv;
            void main() {
              vec2 d = (vUv - 0.5) * 2.0;
              float r = length(d);
              float soft = smoothstep(1.0, 0.18, r);
              float core = smoothstep(0.75, 0.0, r) * 0.35;
              gl_FragColor = vec4(uColor * (soft + core), 1.0);
            }
          `,
        });
        const card = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
        card.position.set(px, py, pz);
        card.lookAt(0, 0, 0);
        return card;
      };

      const canopyHex = new THREE.Color(pal.sky).lerp(new THREE.Color(pal.key), 0.48).getHex();
      envScene.add(
        makeSoftbox(14, 9, pal.key, pal.keyMul * 1.05, 8.2, 10.5, 6.8),
        makeSoftbox(14, 9, pal.fill, 1.4, -10.0, 6.2, 4.5),
        makeSoftbox(16, 6.5, pal.rim, 1.65, 0, 5.2, -11.2),
        makeSoftbox(16, 16, canopyHex, 1.05, 0, 14.5, 0.5)
      );

      const rt = this.envGenerator.fromScene(envScene, 0.03);
      disposeHierarchy(envScene);
      envScene.clear();

      this.envTargets.get(key)?.dispose();
      this.envTargets.set(key, rt);
      this.envCache.set(key, rt.texture);
      return rt.texture;
    } catch {
      return null;
    }
  }

  public syncMapProps(props?: MapPropSnapshot[], dt = 1 / 60): void {
    this.propClock += dt;
    const list = props ?? [];
    const activeIds = this.scratchActivePropIds;
    activeIds.clear();

    for (const p of list) {
      activeIds.add(p.id);
      let visual = this.mapPropVisuals.get(p.id);
      if (!visual || visual.kind !== p.kind) {
        if (visual) {
          this.root.remove(visual.group);
          disposeHierarchy(visual.group);
        }
        visual = this.createMapPropVisual(p);
        this.mapPropVisuals.set(p.id, visual);
        this.root.add(visual.group);
      }

      visual.group.position.set(p.x, p.y, p.z);
      visual.group.rotation.y = p.rotY;
      const activeT = p.activeTimer ?? 0;

      if (p.kind === 'jump_pad' && visual.springMesh && visual.capMesh && visual.glowMat) {
        if (activeT > 0) {
          const bounce = Math.sin((1 - Math.min(1, activeT / 0.45)) * Math.PI);
          visual.springMesh.scale.y = 1 + bounce * 1.5;
          visual.capMesh.position.y = 0.22 + bounce * 0.42;
          visual.glowMat.emissiveIntensity = 2.1;
        } else if (p.cooldown > 0) {
          visual.springMesh.scale.y = 0.65;
          visual.capMesh.position.y = 0.14;
          visual.glowMat.emissiveIntensity = 0.35;
        } else {
          const pulse = 0.5 + 0.5 * Math.sin(this.propClock * 4.5);
          visual.springMesh.scale.y = 1 + pulse * 0.12;
          visual.capMesh.position.y = 0.2 + pulse * 0.03;
          visual.glowMat.emissiveIntensity = 1.0 + pulse * 0.65;
        }
      } else if (p.kind === 'hazard_button' && visual.capMesh && visual.glowMat) {
        if (p.cooldown > 0) {
          visual.capMesh.position.y = 0.22;
          visual.glowMat.emissiveIntensity = 0.25;
        } else {
          const pulse = 0.5 + 0.5 * Math.sin(this.propClock * 6.0);
          visual.capMesh.position.y = 0.31;
          visual.glowMat.emissiveIntensity = 0.95 + pulse * 0.95;
        }
      } else if (p.kind === 'cannon' && visual.barrelMesh && visual.sparkMesh) {
        if (activeT > 0) {
          const recoil = Math.min(1, activeT / 0.6);
          visual.barrelMesh.position.z = 0.16 - 0.32 * recoil;
          visual.sparkMesh.visible = true;
          visual.sparkMesh.scale.setScalar(1.4 + recoil * 0.8);
        } else {
          visual.barrelMesh.position.z = 0.16;
          visual.sparkMesh.visible = p.cooldown <= 0;
          if (visual.sparkMesh.visible) {
            visual.sparkMesh.scale.setScalar(0.85 + 0.35 * Math.sin(this.propClock * 22));
          }
        }
      } else if (p.kind === 'anchor_pillar' && visual.glowMat && visual.ringMesh) {
        const pulse = 0.5 + 0.5 * Math.sin(this.propClock * (this.blackholeAlert > 0.7 ? 12.0 : 5.0));
        if (activeT > 0) {
          visual.glowMat.color.setHex(0xffe066);
          visual.glowMat.emissive.setHex(0xffc300);
          visual.glowMat.emissiveIntensity = 2.2;
          visual.ringMesh.scale.setScalar(1.08 + pulse * 0.06);
          visual.ringMesh.rotation.z = this.propClock * 2.5;
        } else if (this.blackholeAlert >= 0.8) {
          visual.glowMat.color.setHex(0xffd23f);
          visual.glowMat.emissive.setHex(0xff9f1c);
          visual.glowMat.emissiveIntensity = 1.45 + pulse * 1.1;
          visual.ringMesh.scale.setScalar(1.03 + pulse * 0.08);
          visual.ringMesh.rotation.z = this.propClock * 4.2;
        } else if (this.blackholeAlert >= 0.4) {
          visual.glowMat.color.setHex(0xffd23f);
          visual.glowMat.emissive.setHex(0xffb703);
          visual.glowMat.emissiveIntensity = 1.1 + pulse * 0.9;
          visual.ringMesh.scale.setScalar(1 + pulse * 0.05);
          visual.ringMesh.rotation.z = this.propClock * 2.2;
        } else {
          visual.glowMat.color.setHex(0x52f2ff);
          visual.glowMat.emissive.setHex(0x14d8e8);
          visual.glowMat.emissiveIntensity = 0.75 + pulse * 0.45;
          visual.ringMesh.scale.setScalar(1);
          visual.ringMesh.rotation.z = this.propClock * 0.9;
        }
      }
    }

    for (const [id, visual] of this.mapPropVisuals.entries()) {
      if (!activeIds.has(id)) {
        this.root.remove(visual.group);
        disposeHierarchy(visual.group);
        this.mapPropVisuals.delete(id);
      }
    }
  }

  public syncPoisonFog(
    fogRadius?: number | null,
    center: { x: number; z: number } = { x: 0, z: 0 },
    dt = 1 / 60
  ): void {
    if (fogRadius == null || !Number.isFinite(fogRadius) || fogRadius <= 0) {
      if (this.poisonFogGroup) {
        this.poisonFogGroup.visible = false;
      }
      return;
    }

    this.poisonFogClock += Math.max(0, Math.min(dt, 0.1));

    if (!this.poisonFogGroup) {
      const group = new THREE.Group();

      const floorShader = this.createPoisonFogFloorShaderMaterial();
      const floorGeo = new THREE.PlaneGeometry(110, 110, 1, 1);
      floorGeo.rotateX(-Math.PI / 2);
      const floorMesh = new THREE.Mesh(floorGeo, floorShader);
      floorMesh.position.y = 0.048;
      floorMesh.renderOrder = 4;
      group.add(floorMesh);

      const wallShader = this.createPoisonFogWallShaderMaterial();
      const wallGeo = new THREE.CylinderGeometry(1.0, 1.0, 7.2, 64, 4, true);
      const wallMesh = new THREE.Mesh(wallGeo, wallShader);
      wallMesh.position.y = 3.2;
      wallMesh.renderOrder = 5;
      group.add(wallMesh);

      this.root.add(group);
      this.poisonFogGroup = group;
      this.poisonFogFloorShader = floorShader;
      this.poisonFogWallMesh = wallMesh;
      this.poisonFogWallShader = wallShader;
    }

    this.poisonFogGroup.visible = true;
    this.poisonFogGroup.position.set(center.x, 0, center.z);
    if (this.poisonFogWallMesh) {
      this.poisonFogWallMesh.scale.set(fogRadius, 1, fogRadius);
    }
    if (this.poisonFogFloorShader) {
      this.poisonFogFloorShader.uniforms.uTime.value = this.poisonFogClock;
      this.poisonFogFloorShader.uniforms.uRadius.value = fogRadius;
    }
    if (this.poisonFogWallShader) {
      this.poisonFogWallShader.uniforms.uTime.value = this.poisonFogClock;
      this.poisonFogWallShader.uniforms.uRadius.value = fogRadius;
    }
  }

  public updateKothZone(koth: KothZoneSnapshot | null, time: number): void {
    if (!koth) {
      if (this.kothGroup) {
        this.kothGroup.visible = false;
      }
      return;
    }

    if (!this.kothGroup) {
      const group = new THREE.Group();
      const beaconTex = this.createKothBeaconTexture();

      const outerRingGeo = new THREE.RingGeometry(0.88, 1.0, 48);
      outerRingGeo.rotateX(-Math.PI / 2);
      const outerRing = new THREE.Mesh(
        outerRingGeo,
        new THREE.MeshBasicMaterial({
          color: 0xffd23f,
          transparent: true,
          opacity: 0.9,
          side: THREE.DoubleSide,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -2,
        })
      );
      group.add(outerRing);

      const innerDiscGeo = new THREE.CircleGeometry(0.88, 48);
      innerDiscGeo.rotateX(-Math.PI / 2);
      const innerDisc = new THREE.Mesh(
        innerDiscGeo,
        new THREE.MeshBasicMaterial({
          color: 0xffd23f,
          transparent: true,
          opacity: 0.24,
          side: THREE.DoubleSide,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
        })
      );
      innerDisc.position.y = 0.01;
      group.add(innerDisc);

      const spinnerGeo = new THREE.RingGeometry(0.56, 0.64, 16);
      spinnerGeo.rotateX(-Math.PI / 2);
      const spinnerRing = new THREE.Mesh(
        spinnerGeo,
        new THREE.MeshBasicMaterial({
          color: 0xfff6c2,
          transparent: true,
          opacity: 0.68,
          side: THREE.DoubleSide,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
        })
      );
      spinnerRing.position.y = 0.016;
      group.add(spinnerRing);

      const beaconGeo = new THREE.CylinderGeometry(0.96, 0.96, 2.5, 40, 1, true);
      const beacon = new THREE.Mesh(
        beaconGeo,
        new THREE.MeshBasicMaterial({
          map: beaconTex,
          color: 0xffd23f,
          transparent: true,
          opacity: 0.34,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      beacon.position.y = 1.25;
      group.add(beacon);

      this.root.add(group);
      this.kothGroup = group;
      this.kothOuterRing = outerRing;
      this.kothInnerDisc = innerDisc;
      this.kothSpinnerRing = spinnerRing;
      this.kothBeacon = beacon;
    }

    this.kothGroup.visible = true;
    this.kothGroup.position.set(koth.x, koth.y + 0.025, koth.z);
    this.kothGroup.scale.set(koth.radius, 1, koth.radius);

    let zoneHex = 0xffd23f; // Neutral Golden
    if (koth.contested) {
      zoneHex = Math.sin(time * 16) > 0 ? 0xffffff : 0xffd23f;
    } else if (koth.ownerTeam === 'red') {
      zoneHex = 0xff4757;
    } else if (koth.ownerTeam === 'blue') {
      zoneHex = 0x2e86ff;
    } else if (koth.ownerId !== null) {
      zoneHex = 0x38e4ae;
    }

    const pulse = 0.5 + 0.5 * Math.sin(time * 4.5);
    if (this.kothOuterRing) {
      const mat = this.kothOuterRing.material as THREE.MeshBasicMaterial;
      mat.color.setHex(zoneHex);
      mat.opacity = koth.contested ? 0.72 + 0.28 * Math.abs(Math.sin(time * 16)) : 0.88;
    }
    if (this.kothInnerDisc) {
      const mat = this.kothInnerDisc.material as THREE.MeshBasicMaterial;
      mat.color.setHex(zoneHex);
      mat.opacity = koth.contested ? 0.28 + 0.16 * Math.abs(Math.sin(time * 14)) : 0.2 + pulse * 0.1;
    }
    if (this.kothSpinnerRing) {
      this.kothSpinnerRing.rotation.y = time * (koth.contested ? 3.2 : 1.35);
      (this.kothSpinnerRing.material as THREE.MeshBasicMaterial).color.setHex(
        koth.contested ? 0xffffff : zoneHex
      );
    }
    if (this.kothBeacon) {
      const mat = this.kothBeacon.material as THREE.MeshBasicMaterial;
      mat.color.setHex(zoneHex);
      mat.opacity = koth.contested ? 0.42 : 0.28 + pulse * 0.12;
      this.kothBeacon.scale.set(1, 0.94 + pulse * 0.12, 1);
    }
  }

  public getSkyColor(map: MapId): number {
    switch (map) {
      case 'submarine':
        return 0x72d6ff;
      case 'iceberg':
        return 0xb2ebff;
      case 'skywing':
        return 0x67c3ff;
      case 'train':
        return 0xffb076;
      case 'volcano':
        return 0x5c1d18;
      case 'stadium':
        return 0x5ec8ff;
      case 'hotpot':
        return 0x3a1410;
      case 'pirate':
        return 0x63d2ff;
      case 'blackhole':
        return 0x101326;
      case 'candy_factory':
        return 0xffdce8;
      case 'ice_rink':
        return 0x1c2d4a;
      case 'gauntlet':
        return 0x7c8cf8;
      case 'sky_tower':
        return 0xff9a76;
      case 'plaza':
        return 0x8be0ff;
      case 'north_pole':
        return 0x1b3b6f;
      case 'studio':
        return 0x141e38;
      case 'custom': {
        const t = this.activeCustomMap?.theme;
        if (t === 'lava') return 0x5c1d18;
        if (t === 'space') return 0x101326;
        if (t === 'candy') return 0xffdce8;
        if (t === 'ice') return 0xb2ebff;
        return 0x72d6ff;
      }
    }
  }

  private resolveDestructibleCenterY(t: DestructibleTileSnapshot): number {
    const h = t.glass ? 0.36 : 0.55;
    if (t.glass) {
      return Math.abs(t.y) < 0.05 ? t.y - 0.18 : t.y;
    }
    if (Math.abs(t.y - 8.4) < 0.1 || Math.abs(t.y - 4.2) < 0.1 || Math.abs(t.y) < 0.1) {
      return t.y - h * 0.5;
    }
    return t.y;
  }

  private resolveDestructibleTopY(t: DestructibleTileSnapshot): number {
    const h = t.glass ? 0.36 : 0.55;
    return this.resolveDestructibleCenterY(t) + h * 0.5;
  }

  public syncDestructibleTiles(tiles?: DestructibleTileSnapshot[], _dt = 1 / 60): void {
    const list = tiles ?? [];
    this.lastTileSnapshots = list;
    const activeIds = this.scratchActiveTileIds;
    activeIds.clear();

    for (const t of list) {
      activeIds.add(t.id);
      let vis = this.destructibleTiles.get(t.id);
      const h = t.glass ? 0.36 : 0.55;
      if (!vis) {
        const geo = new THREE.BoxGeometry(t.wx, h, t.wz);
        const mat = t.glass
          ? new THREE.MeshPhysicalMaterial({
              color: 0x8af6ff,
              emissive: 0x1aa8cc,
              emissiveIntensity: 0.42,
              roughness: 0.08,
              metalness: 0.12,
              clearcoat: 0.9,
              clearcoatRoughness: 0.08,
              transparent: true,
              opacity: 0.66,
            })
          : makePbrMaterial('reinforcedConcrete', {
              color: t.maxHp > 90 ? 0x627796 : 0x8294ad,
              emissive: 0x000000,
              emissiveIntensity: 0,
              roughness: 0.68,
              metalness: 0.18,
              normalStrength: 1.15,
            });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.castShadow = !t.glass;
        mesh.receiveShadow = true;

        // Beveled structural frame trim + glowing frosted energy bevels tucked flush within tile footprint
        const frameMat = makePbrMaterial('brushedSciFiCarbon', {
          color: t.glass ? 0x3b4d66 : 0x263245,
          roughness: 0.38,
          metalness: 0.72,
        });
        const bevelColor = t.glass ? 0x6cf6ff : t.maxHp > 90 ? 0x5be0c2 : 0x7dd3fc;
        const bevelMat = new THREE.MeshStandardMaterial({
          color: bevelColor,
          emissive: bevelColor,
          emissiveIntensity: t.glass ? 1.15 : 0.92,
          roughness: 0.2,
          metalness: 0.15,
        });
        const frameThick = 0.07;
        const innerInset = frameThick + 0.045;
        const bevelThick = 0.036;
        for (const sz of [-1, 1]) {
          const barX = new THREE.Mesh(new THREE.BoxGeometry(t.wx, frameThick, frameThick), frameMat);
          barX.position.set(0, h * 0.5 - frameThick * 0.5, sz * (t.wz * 0.5 - frameThick * 0.5));
          mesh.add(barX);

          const glowX = new THREE.Mesh(
            new THREE.BoxGeometry(Math.max(0.12, t.wx - innerInset * 2), bevelThick, bevelThick),
            bevelMat
          );
          glowX.position.set(0, h * 0.5 - bevelThick * 0.45, sz * (t.wz * 0.5 - innerInset));
          glowX.castShadow = false;
          mesh.add(glowX);
        }
        for (const sx of [-1, 1]) {
          const barZ = new THREE.Mesh(
            new THREE.BoxGeometry(frameThick, frameThick, Math.max(0.1, t.wz - frameThick * 2)),
            frameMat
          );
          barZ.position.set(sx * (t.wx * 0.5 - frameThick * 0.5), h * 0.5 - frameThick * 0.5, 0);
          mesh.add(barZ);

          const glowZ = new THREE.Mesh(
            new THREE.BoxGeometry(bevelThick, bevelThick, Math.max(0.12, t.wz - innerInset * 2)),
            bevelMat
          );
          glowZ.position.set(sx * (t.wx * 0.5 - innerInset), h * 0.5 - bevelThick * 0.45, 0);
          glowZ.castShadow = false;
          mesh.add(glowZ);
        }

        if (t.glass) {
          // Crisp internal crystalline frost refraction vein inside glass tile
          const frostVein = new THREE.Mesh(
            new THREE.BoxGeometry(t.wx * 0.68, 0.02, 0.045),
            bevelMat
          );
          frostVein.rotation.y = 0.46;
          frostVein.castShadow = false;
          mesh.add(frostVein);
        }

        const edgeGeo = new THREE.EdgesGeometry(geo);
        const edgeMat = new THREE.LineBasicMaterial({
          color: t.glass ? 0xdffbff : t.maxHp > 90 ? 0x5be0c2 : 0x93c5fd,
        });
        const edgeLine = new THREE.LineSegments(edgeGeo, edgeMat);
        mesh.add(edgeLine);
        this.root.add(mesh);

        vis = {
          id: t.id,
          mesh,
          edgeLine,
          mat,
          bevelMat,
          glass: Boolean(t.glass),
          wx: t.wx,
          wz: t.wz,
          h,
        };
        this.destructibleTiles.set(t.id, vis);
      }

      if (t.broken) {
        vis.mesh.visible = false;
        continue;
      }

      vis.mesh.visible = true;
      const cy = this.resolveDestructibleCenterY(t);
      vis.mesh.position.set(t.x, cy, t.z);

      if (!t.glass) {
        const ratio = Math.max(0, Math.min(1, t.hp / Math.max(1, t.maxHp)));
        const dmg = 1 - ratio;
        if (dmg > 0.55) {
          vis.mat.color.setHex(0xbf4141);
          vis.mat.emissive.setHex(0x8c1818);
          vis.mat.emissiveIntensity = 0.52;
          vis.bevelMat.color.setHex(0xff5964);
          vis.bevelMat.emissive.setHex(0xff2238);
          vis.bevelMat.emissiveIntensity = 1.45;
          (vis.edgeLine.material as THREE.LineBasicMaterial).color.setHex(0xffb4a2);
        } else if (dmg > 0.2) {
          vis.mat.color.setHex(0xc98b34);
          vis.mat.emissive.setHex(0x6e3e0c);
          vis.mat.emissiveIntensity = 0.34;
          vis.bevelMat.color.setHex(0xffd166);
          vis.bevelMat.emissive.setHex(0xff9f1c);
          vis.bevelMat.emissiveIntensity = 1.18;
          (vis.edgeLine.material as THREE.LineBasicMaterial).color.setHex(0xffe066);
        } else {
          const baseBevel = t.maxHp > 90 ? 0x5be0c2 : 0x7dd3fc;
          vis.mat.color.setHex(t.maxHp > 90 ? 0x627796 : 0x8294ad);
          vis.mat.emissive.setHex(0x000000);
          vis.mat.emissiveIntensity = 0;
          vis.bevelMat.color.setHex(baseBevel);
          vis.bevelMat.emissive.setHex(baseBevel);
          vis.bevelMat.emissiveIntensity = 0.92;
          (vis.edgeLine.material as THREE.LineBasicMaterial).color.setHex(
            t.maxHp > 90 ? 0x5be0c2 : 0x93c5fd
          );
        }
      }
    }

    for (const [id, vis] of this.destructibleTiles.entries()) {
      if (!activeIds.has(id)) {
        this.root.remove(vis.mesh);
        vis.edgeLine.geometry.dispose();
        (vis.edgeLine.material as THREE.Material).dispose();
        disposeHierarchy(vis.mesh);
        this.destructibleTiles.delete(id);
      }
    }
  }

  public syncBossTelegraphs(boss?: BossSnapshot | null, _dt = 1 / 60): void {
    this.bossActive = Boolean(boss);
    if (this.currentMap === 'blackhole') {
      if (this.blackholeVortexGroup) this.blackholeVortexGroup.visible = !this.bossActive;
      for (const jm of this.blackholeJetMeshes) jm.visible = !this.bossActive;
      const showRays = !this.bossActive && this.lightingQuality !== 'smooth';
      for (const rm of this.blackholeCenterRays) rm.visible = showRays;
    }

    const list = boss?.telegraphs ?? [];
    const activeIds = this.scratchActiveTelegraphIds;
    activeIds.clear();

    for (const t of list) {
      activeIds.add(t.id);
      let vis = this.telegraphVisuals.get(t.id);
      if (!vis || vis.kind !== t.kind) {
        if (vis) {
          this.root.remove(vis.group);
          disposeHierarchy(vis.group);
        }
        const group = new THREE.Group();
        const fillMat = new THREE.MeshBasicMaterial({
          color: 0xff2a4b,
          transparent: true,
          opacity: 0.26,
          side: THREE.DoubleSide,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
        });
        const rimMat = new THREE.MeshBasicMaterial({
          color: 0xff6b81,
          transparent: true,
          opacity: 0.85,
          side: THREE.DoubleSide,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
        });

        let fillMesh: THREE.Mesh;
        let rimMesh: THREE.Mesh;
        let beamMesh: THREE.Mesh | undefined;
        let beamMat: THREE.MeshBasicMaterial | undefined;

        if (t.kind === 'circle') {
          const fillGeo = new THREE.CircleGeometry(1, 32);
          fillGeo.rotateX(-Math.PI / 2);
          fillMesh = new THREE.Mesh(fillGeo, fillMat);
          const rimGeo = new THREE.RingGeometry(0.88, 1.0, 32);
          rimGeo.rotateX(-Math.PI / 2);
          rimMesh = new THREE.Mesh(rimGeo, rimMat);
          rimMesh.position.y = 0.012;
          group.add(fillMesh, rimMesh);
        } else {
          const planeGeo = new THREE.PlaneGeometry(1, 1);
          planeGeo.rotateX(-Math.PI / 2);
          fillMesh = new THREE.Mesh(planeGeo, fillMat);

          // Hollow 1x1 rectangular perimeter outline so the pulsing crimson inner fill stays visible
          const ox = 0.5;
          const oz = 0.5;
          const ix = 0.43;
          const iz = 0.48;
          const rimGeo = new THREE.BufferGeometry();
          rimGeo.setAttribute(
            'position',
            new THREE.Float32BufferAttribute(
              [
                -ox, 0, -oz,  ox, 0, -oz,  ix, 0, -iz, -ix, 0, -iz,
                -ox, 0,  oz,  ox, 0,  oz,  ix, 0,  iz, -ix, 0,  iz,
              ],
              3
            )
          );
          rimGeo.setIndex([
            0, 1, 2, 0, 2, 3,
            1, 5, 6, 1, 6, 2,
            5, 4, 7, 5, 7, 6,
            4, 0, 3, 4, 3, 7,
          ]);
          rimGeo.computeVertexNormals();
          rimMesh = new THREE.Mesh(rimGeo, rimMat);
          rimMesh.position.y = 0.012;
          group.add(fillMesh, rimMesh);

          if (t.kind === 'laser') {
            beamMat = new THREE.MeshBasicMaterial({
              color: 0xff3b5c,
              transparent: true,
              opacity: 0.88,
              blending: THREE.AdditiveBlending,
              depthWrite: false,
            });
            const beamGeo = new THREE.CylinderGeometry(0.28, 0.28, 1, 12);
            beamGeo.rotateX(Math.PI / 2);
            beamMesh = new THREE.Mesh(beamGeo, beamMat);
            beamMesh.position.y = 0.85;
            beamMesh.visible = false;
            group.add(beamMesh);
          }
        }

        this.root.add(group);
        vis = { id: t.id, kind: t.kind, group, fillMesh, rimMesh, beamMesh, fillMat, rimMat, beamMat };
        this.telegraphVisuals.set(t.id, vis);
      }

      const prog = Math.max(0.08, Math.min(1, t.progress));
      vis.group.position.set(t.x, t.y + 0.035, t.z);

      if (t.kind === 'circle') {
        vis.group.rotation.y = 0;
        vis.fillMesh.scale.set(t.radius * prog, 1, t.radius * prog);
        vis.rimMesh.scale.set(t.radius, 1, t.radius);
      } else {
        const len = Math.max(2, t.length ?? 12);
        const w = Math.max(0.9, t.radius * 2);
        vis.group.rotation.y = t.angle ?? 0;
        vis.fillMesh.position.set(0, 0, len * 0.5);
        vis.fillMesh.scale.set(w * prog, 1, len);
        vis.rimMesh.position.set(0, 0.004, len * 0.5);
        vis.rimMesh.scale.set(w, 1, len);
        if (vis.beamMesh && vis.beamMat) {
          vis.beamMesh.visible = t.danger;
          if (t.danger) {
            vis.beamMesh.position.set(0, 0.9, len * 0.5);
            vis.beamMesh.scale.set(1, 1, len);
          }
        }
      }

      vis.fillMat.opacity = t.danger ? 0.58 : 0.22 + prog * 0.22;
      vis.fillMat.color.setHex(t.danger ? 0xff4757 : 0xff1e42);
      vis.rimMat.opacity = t.danger ? 0.96 : 0.55 + prog * 0.35;
      vis.rimMat.color.setHex(t.danger ? 0xffe066 : 0xff6b81);
    }

    for (const [id, vis] of this.telegraphVisuals.entries()) {
      if (!activeIds.has(id)) {
        this.root.remove(vis.group);
        disposeHierarchy(vis.group);
        this.telegraphVisuals.delete(id);
      }
    }
  }

  public clear(): void {
    if (this.snowPoints) {
      this.snowPoints.geometry.dispose();
      (this.snowPoints.material as THREE.Material).dispose();
      this.snowPoints = null;
    }
    this.root.traverse((obj) => {
      if (obj instanceof THREE.Points || obj instanceof THREE.Line || obj instanceof THREE.LineSegments) {
        obj.geometry.dispose();
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const mat of mats) mat.dispose();
      }
    });
    if (this.stadiumCrowdBatch) {
      for (const m of this.stadiumCrowdBatch.meshes) m.dispose();
      this.stadiumCrowdBatch = null;
    }
    if (this.iceRinkCrowdBatch) {
      for (const m of this.iceRinkCrowdBatch.meshes) m.dispose();
      this.iceRinkCrowdBatch = null;
    }
    delete this.root.userData.__xmasAnimCache;
    disposeHierarchy(this.root);
    this.root.clear();
    this.microDetailHandle = null;
    this.microDetailGroups = [];
    this.arenaContactAoMat = null;
    for (const tex of this.arenaTextures) {
      if (!isSharedPbrTexture(tex)) tex.dispose();
    }
    this.arenaTextures = [];
    this.floorMeshes = [];

    this.currentMap = null;
    this.subWaterPlane = null;
    this.subWaterShader = null;
    this.subFoamRing = null;
    this.subBowWakeRing = null;
    this.subConningWakeRing = null;
    this.subWakeRings = [];
    this.subPeriscope = null;
    this.subRadar = null;
    this.subPropeller = null;
    this.subBeacons = [];
    this.subSirenHalos = [];
    this.subBuoys = [];
    this.subClouds = [];

    this.iceWaterShader = null;
    this.iceAuroraShaders = [];
    this.iceBeaconGroup = null;
    this.iceBeaconMat = null;
    this.iceTiles.clear();
    this.iceDriftProps = [];
    this.snowPoints = null;

    this.planeGroup = null;
    this.propellers = [];
    this.propBlurDiscs = [];
    this.skyWingBeacons = [];
    this.skyCloudFloorShader = null;
    this.clouds = [];
    this.windRibbons = [];
    this.currentPlaneTiltZ = 0;

    this.trainGroup = null;
    this.trainWheels = [];
    this.trainSideRods = [];
    this.trainSteamPuffs = [];
    this.trainScrollItems = [];
    this.trainRiverShader = null;
    this.trainGantry = null;
    this.trainGantryBeacons = [];
    this.trainGantryHalos = [];

    this.volcanoLavaMesh = null;
    this.volcanoLavaShader = null;
    this.volcanoFlames = [];
    this.volcanoGeysers = [];

    this.stadiumGoalLeft = null;
    this.stadiumGoalRight = null;
    this.stadiumGoalGlowLeft = null;
    this.stadiumGoalGlowRight = null;
    this.stadiumCrowdBatch = null;
    this.stadiumFlags = [];
    this.stadiumFloodMat = null;
    this.stadiumLedMat = null;
    this.stadiumSweepRays = [];

    this.kothGroup = null;
    this.kothOuterRing = null;
    this.kothInnerDisc = null;
    this.kothSpinnerRing = null;
    this.kothBeacon = null;

    this.hotpotSpicyShader = null;
    this.hotpotBoneShader = null;
    this.hotpotSteamPuffs = [];
    this.hotpotFloaters = [];

    this.piratePortShip = null;
    this.pirateStarboardShip = null;
    this.pirateWaterShader = null;
    this.pirateSails = [];
    this.pirateBarrels = [];
    this.pirateHullFoams = [];

    this.mapPropVisuals.clear();
    this.propClock = 0;

    this.blackholeShader = null;
    this.blackholePulseRings = [];
    this.blackholeRingMats = [];
    this.blackholeFloorGlowMat = null;
    this.blackholeOrbitalGroup = null;
    this.blackholeVortexGroup = null;
    this.blackholeJetMeshes = [];
    this.blackholeCenterRays = [];
    this.blackholeAlert = 0;
    this.bossActive = false;

    this.candyBeltTex = null;
    this.candyHopperRedMat = null;
    this.candyHopperBlueMat = null;
    this.candyMarshmallows = [];

    this.iceRinkGoalGlowLeft = null;
    this.iceRinkGoalGlowRight = null;
    this.iceRinkCrowdBatch = null;

    this.poisonFogGroup = null;
    this.poisonFogFloorShader = null;
    this.poisonFogWallMesh = null;
    this.poisonFogWallShader = null;
    this.poisonFogClock = 0;

    this.godRayMeshes = [];
    this.godRayShaders = [];
    this.bgSharks = [];
    this.bgBirds = [];
    this.bgAsteroids = [];
    this.hotpotLanterns = [];
    this.stadiumStrobes = [];
    this.iceRinkStrobes = [];

    this.celebrationTimer = 0;
    this.celebrationColor = 0xffd700;
    this.celebrationPyros = [];
    this.waterfallShaders = [];
    this.polarJetShaders = [];
    this.megaSpinners = [];
    this.subHelis = [];
    this.subLighthouseSweep = null;
    this.skyEscortJets = [];
    this.stadiumBlimp = null;
    this.pirateEnemyShip = null;
    this.candyBalloons = [];
    this.iceRinkSearchlights = [];

    this.activeCustomMap = null;
    this.customColliders = [];
    this.destructibleTiles.clear();
    this.lastTileSnapshots = [];
    this.telegraphVisuals.clear();
    this.gauntletSweeper1 = null;
    this.gauntletSweeper2 = null;
    this.gauntletHammer1 = null;
    this.gauntletHammer2 = null;
    this.gauntletBeltTex = null;
    this.gauntletCheckpointMats = [];
    for (const pp of this.plazaPads) {
      pp.labelTex.dispose();
    }
    this.plazaPads = [];
    this.plazaGachaGlobe = null;
    this.plazaGachaTimer = 0;
    this.northPoleBeltTexN = null;
    this.northPoleBeltTexS = null;
    this.northPoleBeltGifts = [];
    this.northPoleHearthRingMat = null;
    this.northPoleHearthGlowMat = null;
    this.northPoleSleighGroup = null;
    this.northPoleSleighTrailMat = null;
    this.northPoleWindmillFan = null;
    this.studioSpotBeams = [];
    this.studioFlashRingMat = null;
    this.studioCenterPoolMat = null;
    this.studioWarningDiscMat = null;
    this.studioDiffuserMats = [];
  }

  public dispose(): void {
    this.clear();
    for (const rt of this.envTargets.values()) {
      rt.dispose();
    }
    this.envTargets.clear();
    this.envCache.clear();
    if (this.envGenerator) {
      this.envGenerator.dispose();
      this.envGenerator = null;
    }
    if (this.contactAoTex) {
      this.contactAoTex.dispose();
      this.contactAoTex = null;
    }
    if (this.contactAoGeo) {
      this.contactAoGeo.dispose();
      this.contactAoGeo = null;
    }
  }

  private getContactAoResources(): {
    geo: THREE.BufferGeometry;
    mat: THREE.MeshBasicMaterial;
  } | null {
    if (typeof document === 'undefined') return null;
    if (!this.contactAoTex) {
      const canvas = document.createElement('canvas');
      canvas.width = 64;
      canvas.height = 64;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      const grad = ctx.createRadialGradient(32, 32, 4, 32, 32, 31);
      grad.addColorStop(0.0, 'rgba(8, 12, 24, 0.88)');
      grad.addColorStop(0.55, 'rgba(8, 12, 24, 0.44)');
      grad.addColorStop(0.85, 'rgba(8, 12, 24, 0.12)');
      grad.addColorStop(1.0, 'rgba(8, 12, 24, 0.0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 64, 64);
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.NoColorSpace;
      tex.needsUpdate = true;
      this.contactAoTex = tagSharedPbr(tex);
    }
    if (!this.contactAoGeo) {
      const geo = new THREE.PlaneGeometry(1, 1);
      geo.rotateX(-Math.PI / 2);
      geo.userData = { ...(geo.userData ?? {}), sharedPbr: true };
      this.contactAoGeo = geo;
    }
    if (!this.arenaContactAoMat) {
      this.arenaContactAoMat = new THREE.MeshBasicMaterial({
        map: this.contactAoTex,
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -2,
      });
    }
    return { geo: this.contactAoGeo, mat: this.arenaContactAoMat };
  }

  private addContactAoPad(
    x: number,
    y: number,
    z: number,
    width: number,
    depth: number,
    parent: THREE.Object3D = this.root,
    ownMaterial = false
  ): void {
    const res = this.getContactAoResources();
    if (!res) return;
    const pad = new THREE.Mesh(res.geo, ownMaterial ? res.mat.clone() : res.mat);
    pad.position.set(x, y + 0.014, z);
    pad.scale.set(width, 1, depth);
    pad.castShadow = false;
    pad.receiveShadow = false;
    pad.renderOrder = 1;
    pad.matrixAutoUpdate = false;
    pad.updateMatrix();
    parent.add(pad);
  }

  private trackTexture(tex: THREE.CanvasTexture): THREE.CanvasTexture {
    if ((tex.anisotropy ?? 1) < 4) {
      tex.anisotropy = 4;
    }
    if (!isSharedPbrTexture(tex)) {
      tex.userData = { ...(tex.userData ?? {}), disposeWithHierarchy: true };
      this.arenaTextures.push(tex);
    }
    return tex;
  }

  // =========================================================================
  // ANIMATED GLSL SHADERS (WebGL1 & WebGL2 ShaderMaterial safe)
  // =========================================================================
  private createWaterShaderMaterial(opts: {
    deepColor: number;
    shallowColor: number;
    foamColor: number;
    sunColor: number;
    waveScale: number;
    mode: number;
    waterLevel: number;
    opacity: number;
  }): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([
        THREE.UniformsLib.fog,
        {
          uTime: { value: 0 },
          uWaterLevel: { value: opts.waterLevel },
          uDeepColor: { value: new THREE.Color(opts.deepColor) },
          uShallowColor: { value: new THREE.Color(opts.shallowColor) },
          uFoamColor: { value: new THREE.Color(opts.foamColor) },
          uSunColor: { value: new THREE.Color(opts.sunColor) },
          uSunDir: { value: new THREE.Vector3(18, 28, 18).normalize() },
          uWaveScale: { value: opts.waveScale },
          uMode: { value: opts.mode },
          uOpacity: { value: opts.opacity },
        },
      ]),
      transparent: true,
      fog: true,
      vertexShader: `
        uniform float uTime;
        uniform float uWaveScale;
        uniform float uMode;
        varying vec3 vWorldPos;
        varying vec3 vWaveNormal;
        varying float vWaveHeight;
        #include <fog_pars_vertex>

        void main() {
          vec3 pos = position;
          float flow = (uMode > 1.5 && uMode < 2.5) ? uTime * 22.0 : 0.0;
          float wx = pos.x + flow;
          float wz = pos.z;

          float s1 = sin(wx * 0.24 + wz * 0.08 + uTime * 2.0);
          float c1 = cos(wx * 0.24 + wz * 0.08 + uTime * 2.0);
          float s2 = sin(wz * 0.31 - wx * 0.11 + uTime * 1.55);
          float c2 = cos(wz * 0.31 - wx * 0.11 + uTime * 1.55);
          float s3 = sin((wx + wz) * 0.48 - uTime * 2.6);
          float c3 = cos((wx + wz) * 0.48 - uTime * 2.6);

          float h = (s1 * 0.15 + s2 * 0.12 + s3 * 0.06) * uWaveScale;
          float dhdx = (c1 * 0.24 * 0.15 - c2 * 0.11 * 0.12 + c3 * 0.48 * 0.06) * uWaveScale;
          float dhdz = (c1 * 0.08 * 0.15 + c2 * 0.31 * 0.12 + c3 * 0.48 * 0.06) * uWaveScale;

          pos.y += h;
          vWaveHeight = h;
          vWaveNormal = normalize(vec3(-dhdx, 1.0, -dhdz));

          vec4 worldPos = modelMatrix * vec4(pos, 1.0);
          vWorldPos = worldPos.xyz;
          vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uWaterLevel;
        uniform vec3 uDeepColor;
        uniform vec3 uShallowColor;
        uniform vec3 uFoamColor;
        uniform vec3 uSunColor;
        uniform vec3 uSunDir;
        uniform float uMode;
        uniform float uOpacity;

        varying vec3 vWorldPos;
        varying vec3 vWaveNormal;
        varying float vWaveHeight;
        #include <fog_pars_fragment>

        void main() {
          float flow = (uMode > 1.5 && uMode < 2.5) ? uTime * 24.0 : 0.0;
          vec2 p = vec2(vWorldPos.x + flow, vWorldPos.z);

          // Non-axis-aligned multi-directional organic ripples (zero Cartesian grid artifacts)
          float w1 = sin(dot(p, vec2(0.87, 0.49)) * 1.35 + uTime * 2.8);
          float w2 = sin(dot(p, vec2(-0.52, 0.85)) * 1.75 - uTime * 2.3);
          float w3 = cos(dot(p, vec2(0.31, -0.95)) * 2.15 + uTime * 3.1);
          vec3 N = normalize(vWaveNormal + vec3(w1 * 0.055 + w3 * 0.035, 0.0, w2 * 0.055 - w3 * 0.035));
          vec3 V = normalize(cameraPosition - vWorldPos);
          vec3 L = normalize(uSunDir);

          float ndotv = max(dot(N, V), 0.0);
          float fresnel = pow(max(1.0 - ndotv, 0.0001), 3.0);

          // Depth & organic rotated caustic shimmer gradient
          float distFromCenter = length(vWorldPos.xz);
          float shallowMask = 1.0 - smoothstep(8.0, 52.0, distFromCenter);
          float caustic = clamp(
            0.5 +
            0.22 * sin(dot(p, vec2(0.68, 0.43)) + uTime * 1.9) +
            0.18 * sin(dot(p, vec2(-0.46, 0.74)) - uTime * 1.6) +
            0.12 * cos(dot(p, vec2(0.29, -0.88)) + uTime * 2.4),
            0.0,
            1.0
          );
          vec3 baseWater = mix(uDeepColor, uShallowColor, clamp(shallowMask * 0.75 + vWaveHeight * 1.4 + caustic * 0.16, 0.0, 1.0));
          baseWater = mix(baseWater, uShallowColor * 1.18 + uSunColor * 0.12, fresnel * 0.55);

          // Crisp solar specular glints
          vec3 R = reflect(-L, N);
          float rdotv = max(dot(R, V), 0.0001);
          float specTight = pow(rdotv, 96.0);
          float specBroad = pow(rdotv, 16.0);
          vec3 col = baseWater + uSunColor * (specTight * 1.35 + specBroad * 0.24);

          // Organic shoreline / hull foam modulation
          float foam = 0.0;
          float rippleNoise = clamp(
            0.5 +
            0.24 * sin(dot(p, vec2(1.72, 0.96)) + uTime * 3.2) +
            0.18 * sin(dot(p, vec2(-1.14, 1.84)) - uTime * 2.7) +
            0.14 * cos(dot(p, vec2(0.64, -2.05)) + uTime * 3.5),
            0.0,
            1.0
          );
          if (uMode < 0.5) {
            // Submarine hull elliptical shoreline foam
            float hullD = length(vec2(vWorldPos.x / 14.9, vWorldPos.z / 4.45));
            float hullDelta = (hullD - 1.0) * 9.5;
            float hullBand = exp(-(hullDelta * hullDelta));
            float lap = smoothstep(0.35, 0.92, rippleNoise + 0.25 * sin(hullD * 28.0 - uTime * 4.5));
            float submergeFade = smoothstep(0.35, -0.35, uWaterLevel);
            foam = hullBand * lap * submergeFade * 0.92;
            // Subtle open-ocean whitecaps
            foam += smoothstep(0.78, 0.98, rippleNoise + vWaveHeight * 1.5) * 0.22;
          } else if (uMode < 1.5) {
            // Iceberg center & outer ring glacial shoreline foam
            float centerD = abs(length(vWorldPos.xz) - 6.15);
            float ringD = abs(length(vWorldPos.xz) - 10.2);
            float iceBand = exp(-centerD * 1.9) + exp(-abs(ringD - 3.9) * 1.35) * 0.65;
            foam = clamp(iceBand * (0.45 + 0.55 * rippleNoise), 0.0, 0.85);
          } else if (uMode < 2.5) {
            // Fast rushing canyon river foam streaks centered on z = -24
            float streak = smoothstep(0.56, 0.94, rippleNoise);
            float bankFoam = smoothstep(6.8, 10.8, abs(vWorldPos.z + 24.0));
            foam = clamp(streak * 0.28 + bankFoam * 0.42 * rippleNoise, 0.0, 0.72);
          } else {
            // Pirate twin galleon shoreline foam around (±7.4, 0)
            float leftHull = length(vec2((vWorldPos.x + 7.4) / 4.8, vWorldPos.z / 9.2));
            float rightHull = length(vec2((vWorldPos.x - 7.4) / 4.8, vWorldPos.z / 9.2));
            float hullD = min(leftHull, rightHull);
            float hullDelta = (hullD - 1.0) * 7.5;
            float hullBand = exp(-(hullDelta * hullDelta));
            foam = clamp(hullBand * (0.45 + 0.55 * rippleNoise) + smoothstep(0.76, 0.97, rippleNoise + vWaveHeight * 1.3) * 0.22, 0.0, 0.92);
          }

          col = mix(col, uFoamColor, clamp(foam, 0.0, 1.0));
          float alpha = clamp(uOpacity + fresnel * 0.12 + foam * 0.2, 0.0, 0.98);
          gl_FragColor = vec4(col, alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }
      `,
    });
  }

  private createAuroraShaderMaterial(phaseOffset: number, violetMix = 0): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uPhase: { value: phaseOffset },
        uVioletMix: { value: violetMix },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      vertexShader: `
        uniform float uTime;
        uniform float uPhase;
        varying vec2 vUv;

        void main() {
          vUv = uv;
          vec3 pos = position;
          float wave = sin(uv.x * 14.0 + uTime * 0.52 + uPhase) * 3.8
                     + cos(uv.x * 6.5 - uTime * 0.34 + uPhase * 1.7) * 2.4;
          float sway = (0.3 + uv.y * 0.7);
          pos.x += wave * sway * 0.55;
          pos.z += cos(uv.x * 10.0 + uTime * 0.45 + uPhase) * 3.0 * sway;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uPhase;
        uniform float uVioletMix;
        varying vec2 vUv;

        void main() {
          float rays = 0.52 + 0.48 * sin(vUv.x * 46.0 + uTime * 1.05 + uPhase);
          float fineRays = 0.65 + 0.35 * sin(vUv.x * 112.0 - uTime * 1.75 + uPhase * 2.1);
          float curtain = smoothstep(0.18, 0.95, rays * fineRays);

          float edgeX = smoothstep(0.0, 0.16, vUv.x) * smoothstep(1.0, 0.84, vUv.x);
          float fadeY = pow(max(smoothstep(0.0, 0.28, vUv.y), 0.0001), 1.35) * smoothstep(1.0, 0.08, vUv.y);

          vec3 colEmeraldBot = vec3(0.03, 0.86, 0.34);
          vec3 colEmeraldMid = vec3(0.02, 0.62, 0.86);
          vec3 colEmeraldTop = vec3(0.24, 0.06, 0.84);
          vec3 baseCol = mix(colEmeraldBot, colEmeraldMid, smoothstep(0.1, 0.52, vUv.y));
          baseCol = mix(baseCol, colEmeraldTop, smoothstep(0.45, 0.92, vUv.y));

          vec3 violetCurtain = mix(vec3(0.08, 0.44, 0.94), vec3(0.60, 0.05, 0.90), smoothstep(0.15, 0.85, vUv.y));
          vec3 col = mix(baseCol, violetCurtain, clamp(uVioletMix, 0.0, 1.0));

          float pulse = 0.75 + 0.25 * sin(uTime * 0.75 + uPhase);
          float alpha = curtain * edgeX * fadeY * 0.66 * pulse;
          gl_FragColor = vec4(col, alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });
  }

  private createCloudFloorShaderMaterial(
    creamHex = 0xfff8eb,
    shadowHex = 0x9fbce8
  ): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([
        THREE.UniformsLib.fog,
        {
          uTime: { value: 0 },
          uCreamColor: { value: new THREE.Color(creamHex) },
          uShadowColor: { value: new THREE.Color(shadowHex) },
        },
      ]),
      fog: true,
      vertexShader: `
        uniform float uTime;
        varying vec2 vWorldXZ;
        varying float vBillow;
        #include <fog_pars_vertex>

        void main() {
          vec3 pos = position;
          float sx = pos.x + uTime * 7.5;
          float h = sin(sx * 0.085) * 1.4 + cos(pos.z * 0.095 + sx * 0.04) * 1.25;
          pos.y += h;
          vBillow = 0.5 + 0.5 * (h / 2.65);
          vec4 worldPos = modelMatrix * vec4(pos, 1.0);
          vWorldXZ = worldPos.xz;
          vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform vec3 uCreamColor;
        uniform vec3 uShadowColor;
        varying vec2 vWorldXZ;
        varying float vBillow;
        #include <fog_pars_fragment>

        void main() {
          vec2 p = vec2(vWorldXZ.x + uTime * 7.5, vWorldXZ.y);
          float puff = clamp(
            0.5 +
            0.28 * sin(dot(p, vec2(0.13, 0.08)) + cos(p.y * 0.11) * 1.4) +
            0.22 * cos(dot(p, vec2(-0.09, 0.14)) - uTime * 0.22),
            0.0,
            1.0
          );
          float t = clamp(vBillow * 0.65 + puff * 0.45, 0.0, 1.0);
          vec3 col = mix(uShadowColor, uCreamColor, smoothstep(0.18, 0.86, t));
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }
      `,
    });
  }

  private createLavaShaderMaterial(): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([
        THREE.UniformsLib.fog,
        {
          uTime: { value: 0 },
          uLavaLevel: { value: -3.4 },
        },
      ]),
      fog: true,
      vertexShader: `
        uniform float uTime;
        varying vec3 vWorldPos;
        varying float vBubble;
        #include <fog_pars_vertex>

        void main() {
          vec3 pos = position;
          float b1 = sin(pos.x * 0.22 + uTime * 1.05) * cos(pos.z * 0.24 - uTime * 0.85);
          float b2 = sin((pos.x - pos.z) * 0.38 + uTime * 1.55);
          float h = b1 * 0.18 + b2 * 0.09;
          pos.y += h;
          vBubble = h;

          vec4 worldPos = modelMatrix * vec4(pos, 1.0);
          vWorldPos = worldPos.xyz;
          vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uLavaLevel;
        varying vec3 vWorldPos;
        varying float vBubble;
        #include <fog_pars_fragment>

        float hash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }

        float valueNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          float a = hash21(i);
          float b = hash21(i + vec2(1.0, 0.0));
          float c = hash21(i + vec2(0.0, 1.0));
          float d = hash21(i + vec2(1.0, 1.0));
          return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
        }

        float fbm(vec2 p) {
          float v = 0.0;
          float amp = 0.52;
          for (int i = 0; i < 3; i++) {
            v += amp * valueNoise(p);
            p = p * 2.07 + vec2(13.1, 7.7);
            amp *= 0.5;
          }
          return v;
        }

        void main() {
          vec2 uv = vWorldPos.xz * 0.16;
          vec2 warp = vec2(
            fbm(uv + vec2(uTime * 0.06, -uTime * 0.04)),
            fbm(uv + vec2(-uTime * 0.05, uTime * 0.07) + vec2(4.2, 1.9))
          );
          float n = fbm(uv * 1.45 + warp * 1.65 + vec2(uTime * 0.03, 0.0));

          // Ridged incandescent veins between dark basalt crust plates
          float vein = 1.0 - abs(n * 2.0 - 1.0);
          float heat = clamp(pow(max(vein, 0.0001), 1.75) * 1.15 + vBubble * 0.7, 0.0, 1.0);

          // Sizzling heat glow ring around submerged temple & outer hex pedestals
          float dMain = abs(length(vWorldPos.xz) - 8.7);
          float dIsl = min(
            min(length(vWorldPos.xz - vec2(8.49, 8.49)), length(vWorldPos.xz - vec2(-8.49, 8.49))),
            min(length(vWorldPos.xz - vec2(8.49, -8.49)), length(vWorldPos.xz - vec2(-8.49, -8.49)))
          );
          float rimGlow = exp(-dMain * 0.95) * 0.55 + exp(-abs(dIsl - 3.25) * 1.3) * 0.45;
          float riseBoost = smoothstep(-3.4, -0.85, uLavaLevel) * 0.18;
          heat = clamp(heat + rimGlow + riseBoost, 0.0, 1.0);

          vec3 crustCol = vec3(0.022, 0.011, 0.015);
          vec3 crimsonCol = vec3(0.40, 0.016, 0.003);
          vec3 orangeCol = vec3(0.90, 0.14, 0.008);
          vec3 coreCol = vec3(1.22, 0.56, 0.08);

          vec3 col = mix(crustCol, crimsonCol, smoothstep(0.18, 0.46, heat));
          col = mix(col, orangeCol, smoothstep(0.42, 0.74, heat));
          col = mix(col, coreCol, smoothstep(0.74, 0.96, heat));

          float pulse = 0.92 + 0.08 * sin(uTime * 2.4 + n * 6.28);
          gl_FragColor = vec4(col * pulse, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }
      `,
    });
  }

  // =========================================================================
  // PROCEDURAL PBR TEXTURES (512x512 high-res + bumpMaps)
  // =========================================================================
  private createSteelDeckTextures(): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;

    const bumpCanvas = document.createElement('canvas');
    bumpCanvas.width = size;
    bumpCanvas.height = size;
    const bCtx = bumpCanvas.getContext('2d')!;

    ctx.fillStyle = '#2d4d6b';
    ctx.fillRect(0, 0, size, size);
    bCtx.fillStyle = '#787878';
    bCtx.fillRect(0, 0, size, size);

    let seed = 107;
    const rand = (): number => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    for (let y = 0; y < size; y += 2) {
      const bright = rand() > 0.5;
      ctx.fillStyle = bright ? 'rgba(210, 235, 255, 0.038)' : 'rgba(10, 22, 36, 0.05)';
      ctx.fillRect(0, y, size, 1.5);
      bCtx.fillStyle = bright ? 'rgba(165, 165, 165, 0.14)' : 'rgba(95, 95, 95, 0.14)';
      bCtx.fillRect(0, y, size, 1.5);
    }

    const plate = 128;
    for (let gx = 0; gx < 4; gx++) {
      for (let gy = 0; gy < 4; gy++) {
        const px = gx * plate;
        const py = gy * plate;
        const shade = (rand() - 0.5) * 14;
        ctx.fillStyle = shade > 0 ? `rgba(190,225,255,${shade / 260})` : `rgba(8,18,30,${-shade / 200})`;
        ctx.fillRect(px + 2, py + 2, plate - 4, plate - 4);

        ctx.strokeStyle = 'rgba(12, 24, 38, 0.72)';
        ctx.lineWidth = 3;
        ctx.strokeRect(px + 1.5, py + 1.5, plate - 3, plate - 3);

        ctx.strokeStyle = 'rgba(150, 200, 240, 0.2)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(px + 4, py + plate - 4);
        ctx.lineTo(px + 4, py + 4);
        ctx.lineTo(px + plate - 4, py + 4);
        ctx.stroke();

        bCtx.strokeStyle = '#242424';
        bCtx.lineWidth = 4;
        bCtx.strokeRect(px + 1.5, py + 1.5, plate - 3, plate - 3);
        bCtx.strokeStyle = '#b4b4b4';
        bCtx.lineWidth = 2;
        bCtx.strokeRect(px + 4.5, py + 4.5, plate - 9, plate - 9);
      }
    }

    for (let gx = 0; gx < 4; gx++) {
      const px = gx * plate;
      for (const py of [128, 256]) {
        ctx.fillStyle = 'rgba(18, 36, 54, 0.22)';
        ctx.fillRect(px + 6, py + 22, plate - 12, plate - 44);
        for (let dx = px + 14; dx < px + plate - 10; dx += 12) {
          for (let dy = py + 28; dy < py + plate - 24; dy += 12) {
            ctx.fillStyle = 'rgba(190, 224, 248, 0.24)';
            ctx.beginPath();
            ctx.ellipse(dx, dy, 3.2, 1.3, Math.PI / 4, 0, Math.PI * 2);
            ctx.fill();

            bCtx.fillStyle = '#dcdcdc';
            bCtx.beginPath();
            bCtx.ellipse(dx, dy, 3.2, 1.4, Math.PI / 4, 0, Math.PI * 2);
            bCtx.fill();
          }
        }
      }
    }

    for (let i = 0; i < 42; i++) {
      const sx = rand() * size;
      const sy = rand() * size;
      const sw = 18 + rand() * 52;
      const sh = 6 + rand() * 16;
      const grad = ctx.createRadialGradient(sx, sy, 1, sx, sy, sw * 0.6);
      grad.addColorStop(0, 'rgba(218, 242, 255, 0.12)');
      grad.addColorStop(1, 'rgba(218, 242, 255, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(sx - sw, sy - sh, sw * 2, sh * 2);
    }

    for (let gx = 0; gx < 4; gx++) {
      for (let gy = 0; gy < 4; gy++) {
        const px = gx * plate;
        const py = gy * plate;
        for (let offset = 12; offset <= plate - 12; offset += 26) {
          const coords: Array<[number, number]> = [
            [px + offset, py + 9],
            [px + offset, py + plate - 9],
            [px + 9, py + offset],
            [px + plate - 9, py + offset],
          ];
          for (const [rx, ry] of coords) {
            ctx.fillStyle = 'rgba(14, 28, 44, 0.55)';
            ctx.beginPath();
            ctx.arc(rx + 0.8, ry + 0.8, 2.3, 0, Math.PI * 2);
            ctx.fill();

            ctx.fillStyle = 'rgba(195, 224, 248, 0.48)';
            ctx.beginPath();
            ctx.arc(rx, ry, 2.1, 0, Math.PI * 2);
            ctx.fill();

            bCtx.fillStyle = '#ececec';
            bCtx.beginPath();
            bCtx.arc(rx, ry, 2.3, 0, Math.PI * 2);
            bCtx.fill();
          }
        }
      }
    }

    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.wrapS = THREE.RepeatWrapping;
    map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(7, 3);

    const bumpMap = new THREE.CanvasTexture(bumpCanvas);
    bumpMap.wrapS = THREE.RepeatWrapping;
    bumpMap.wrapT = THREE.RepeatWrapping;
    bumpMap.repeat.set(7, 3);

    return {
      map: this.trackTexture(map),
      bumpMap: this.trackTexture(bumpMap),
    };
  }

  private createHazardChevronTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = '#ffc83d';
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = '#1f252c';
    for (let i = -256; i < 512; i += 64) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + 32, 0);
      ctx.lineTo(i + 32 - 256, 256);
      ctx.lineTo(i - 256, 256);
      ctx.closePath();
      ctx.fill();
    }

    ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
    for (let y = 0; y < 256; y += 8) {
      ctx.fillRect(0, y, 256, 2);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(1.5, 2.2);
    return this.trackTexture(tex);
  }

  private createDeckMarkTexture(label: string): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;

    ctx.clearRect(0, 0, 512, 256);
    ctx.strokeStyle = 'rgba(255, 214, 79, 0.8)';
    ctx.lineWidth = 9;
    ctx.setLineDash([42, 14]);
    ctx.strokeRect(20, 24, 472, 208);
    ctx.setLineDash([]);

    ctx.fillStyle = 'rgba(255, 214, 79, 0.72)';
    for (const [cx, cy, sx, sy] of [
      [34, 38, 1, 1],
      [478, 38, -1, 1],
      [34, 218, 1, -1],
      [478, 218, -1, -1],
    ]) {
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + sx * 24, cy);
      ctx.lineTo(cx, cy + sy * 24);
      ctx.closePath();
      ctx.fill();
    }

    ctx.font = '900 104px "Baloo 2", "Be Vietnam Pro", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(255, 228, 118, 0.88)';
    ctx.fillText(label, 256, 132);

    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = 'rgba(0, 0, 0, 0.16)';
    for (let i = 0; i < 24; i++) {
      ctx.fillRect((i * 53) % 500, (i * 37) % 240, 18, 3);
    }
    ctx.globalCompositeOperation = 'source-over';

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return this.trackTexture(tex);
  }

  private createHatchStencilTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;

    ctx.clearRect(0, 0, 256, 256);
    ctx.strokeStyle = 'rgba(255, 212, 74, 0.78)';
    ctx.lineWidth = 10;
    ctx.setLineDash([22, 10]);
    ctx.beginPath();
    ctx.arc(128, 128, 110, 0, Math.PI * 2);
    ctx.stroke();

    ctx.setLineDash([]);
    ctx.strokeStyle = 'rgba(255, 212, 74, 0.45)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(128, 128, 94, 0, Math.PI * 2);
    ctx.stroke();

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return this.trackTexture(tex);
  }

  private createDrainGrateTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = '#25384c';
    ctx.fillRect(0, 0, 128, 128);
    ctx.strokeStyle = '#3f5b78';
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, 120, 120);

    ctx.fillStyle = '#09121b';
    for (let y = 16; y <= 106; y += 16) {
      ctx.fillRect(14, y, 44, 8);
      ctx.fillRect(70, y, 44, 8);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return this.trackTexture(tex);
  }

  private createSnowCrystalTextures(): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;

    const bumpCanvas = document.createElement('canvas');
    bumpCanvas.width = size;
    bumpCanvas.height = size;
    const bCtx = bumpCanvas.getContext('2d')!;

    ctx.fillStyle = '#eef9ff';
    ctx.fillRect(0, 0, size, size);
    bCtx.fillStyle = '#828282';
    bCtx.fillRect(0, 0, size, size);

    let seed = 42;
    const rand = (): number => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    for (let i = 0; i < 16; i++) {
      const yBase = (i / 16) * size;
      ctx.beginPath();
      bCtx.beginPath();
      ctx.moveTo(0, yBase);
      bCtx.moveTo(0, yBase);
      for (let x = 0; x <= size; x += 32) {
        const y = yBase + Math.sin((x / size) * Math.PI * 2 + i * 0.7) * 14;
        ctx.lineTo(x, y);
        bCtx.lineTo(x, y);
      }
      ctx.strokeStyle = i % 2 === 0 ? 'rgba(176, 226, 252, 0.36)' : 'rgba(255, 255, 255, 0.72)';
      ctx.lineWidth = 14;
      ctx.stroke();

      bCtx.strokeStyle = i % 2 === 0 ? 'rgba(102, 102, 102, 0.45)' : 'rgba(175, 175, 175, 0.45)';
      bCtx.lineWidth = 12;
      bCtx.stroke();
    }

    for (let i = 0; i < 1300; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const r = 1.2 + rand() * 5.2;
      ctx.fillStyle = rand() > 0.45 ? 'rgba(255, 255, 255, 0.85)' : 'rgba(168, 224, 255, 0.35)';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();

      bCtx.fillStyle = rand() > 0.5 ? 'rgba(210, 210, 210, 0.32)' : 'rgba(108, 108, 108, 0.25)';
      bCtx.beginPath();
      bCtx.arc(x, y, r * 0.75, 0, Math.PI * 2);
      bCtx.fill();
    }

    ctx.strokeStyle = 'rgba(140, 214, 252, 0.28)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 24; i++) {
      ctx.beginPath();
      ctx.moveTo(rand() * size, rand() * size);
      ctx.lineTo(rand() * size, rand() * size);
      ctx.stroke();
    }

    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.wrapS = THREE.RepeatWrapping;
    map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(2.2, 2.2);

    const bumpMap = new THREE.CanvasTexture(bumpCanvas);
    bumpMap.wrapS = THREE.RepeatWrapping;
    bumpMap.wrapT = THREE.RepeatWrapping;
    bumpMap.repeat.set(2.2, 2.2);

    return {
      map: this.trackTexture(map),
      bumpMap: this.trackTexture(bumpMap),
    };
  }

  private createIceCrackTexture(): THREE.CanvasTexture {
    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;

    ctx.clearRect(0, 0, size, size);
    const cx = 256;
    const cy = 256;

    ctx.strokeStyle = '#ffffff';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    for (let i = 0; i < 11; i++) {
      const baseA = (i / 11) * Math.PI * 2 + 0.14;
      ctx.lineWidth = 8.5;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      let r = 0;
      let a = baseA;
      while (r < 236) {
        r += 34 + ((i * 11) % 20);
        a += (i % 2 === 0 ? 1 : -1) * 0.18;
        const px = cx + Math.cos(a) * r;
        const py = cy + Math.sin(a) * r;
        ctx.lineTo(px, py);

        if (r > 55 && r < 195) {
          ctx.save();
          ctx.lineWidth = 4.2;
          ctx.beginPath();
          ctx.moveTo(px, py);
          const branchA = a + (i % 2 === 0 ? -0.68 : 0.68);
          const bLen = 42 + ((i * 7) % 18);
          const bx = px + Math.cos(branchA) * bLen;
          const by = py + Math.sin(branchA) * bLen;
          ctx.lineTo(bx, by);
          ctx.stroke();

          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.moveTo(bx, by);
          const subA = branchA + (i % 2 === 0 ? 0.55 : -0.55);
          ctx.lineTo(bx + Math.cos(subA) * 24, by + Math.sin(subA) * 24);
          ctx.stroke();
          ctx.restore();
        }
      }
      ctx.stroke();
    }

    ctx.lineWidth = 14;
    ctx.beginPath();
    for (let k = 0; k <= 6; k++) {
      const a = (k * Math.PI) / 3;
      const x = cx + Math.cos(a) * 234;
      const y = cy + Math.sin(a) * 234;
      if (k === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return this.trackTexture(tex);
  }

  private createAircraftPanelTextures(
    baseColor: string,
    seamColor: string,
    repeatX: number,
    repeatY: number,
    isWing = false
  ): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;

    const bumpCanvas = document.createElement('canvas');
    bumpCanvas.width = size;
    bumpCanvas.height = size;
    const bCtx = bumpCanvas.getContext('2d')!;

    ctx.fillStyle = baseColor;
    ctx.fillRect(0, 0, size, size);
    bCtx.fillStyle = '#808080';
    bCtx.fillRect(0, 0, size, size);

    for (let y = 0; y < size; y += 2) {
      const alt = y % 4 === 0;
      ctx.fillStyle = alt ? 'rgba(255, 255, 255, 0.055)' : 'rgba(22, 22, 34, 0.045)';
      ctx.fillRect(0, y, size, 1.4);
      bCtx.fillStyle = alt ? 'rgba(155, 155, 155, 0.16)' : 'rgba(105, 105, 105, 0.16)';
      bCtx.fillRect(0, y, size, 1.4);
    }

    const step = 128;
    for (let gx = 0; gx < 4; gx++) {
      for (let gy = 0; gy < 4; gy++) {
        const px = gx * step;
        const py = gy * step;
        ctx.fillStyle = (gx + gy) % 2 === 0 ? 'rgba(255, 255, 255, 0.05)' : 'rgba(0, 0, 0, 0.04)';
        ctx.fillRect(px + 2, py + 2, step - 4, step - 4);
      }
    }

    // Subtle weathered air-stream streaks
    for (let i = 0; i < 24; i++) {
      const wy = (i * 29) % size;
      const wx = (i * 71) % (size - 90);
      const grad = ctx.createLinearGradient(wx, wy, wx + 85, wy);
      grad.addColorStop(0, 'rgba(30, 22, 28, 0.09)');
      grad.addColorStop(1, 'rgba(30, 22, 28, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(wx, wy, 85, 6);
    }

    ctx.strokeStyle = seamColor;
    ctx.lineWidth = 3;
    bCtx.strokeStyle = '#2d2d2d';
    bCtx.lineWidth = 3.5;
    for (let i = 0; i <= size; i += step) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(size, i);
      ctx.stroke();

      bCtx.beginPath();
      bCtx.moveTo(i, 0);
      bCtx.lineTo(i, size);
      bCtx.stroke();
      bCtx.beginPath();
      bCtx.moveTo(0, i);
      bCtx.lineTo(size, i);
      bCtx.stroke();
    }

    if (isWing) {
      ctx.strokeStyle = 'rgba(40, 12, 24, 0.45)';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(96, 0);
      ctx.lineTo(96, size);
      ctx.stroke();
      bCtx.strokeStyle = '#202020';
      bCtx.lineWidth = 6;
      bCtx.beginPath();
      bCtx.moveTo(96, 0);
      bCtx.lineTo(96, size);
      bCtx.stroke();
    }

    for (let gx = 0; gx < 4; gx++) {
      for (let gy = 0; gy < 4; gy++) {
        const px = gx * step;
        const py = gy * step;
        for (let off = 14; off <= step - 14; off += 25) {
          const pts: Array<[number, number]> = [
            [px + off, py + 10],
            [px + off, py + step - 10],
            [px + 10, py + off],
            [px + step - 10, py + off],
          ];
          for (const [rx, ry] of pts) {
            ctx.fillStyle = 'rgba(20, 14, 22, 0.35)';
            ctx.beginPath();
            ctx.arc(rx + 0.7, ry + 0.7, 2.2, 0, Math.PI * 2);
            ctx.fill();

            ctx.fillStyle = 'rgba(255, 255, 255, 0.3)';
            ctx.beginPath();
            ctx.arc(rx, ry, 2.1, 0, Math.PI * 2);
            ctx.fill();

            bCtx.fillStyle = '#d4d4d4';
            bCtx.beginPath();
            bCtx.arc(rx, ry, 2.2, 0, Math.PI * 2);
            bCtx.fill();
          }
        }
      }
    }

    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.wrapS = THREE.RepeatWrapping;
    map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(repeatX, repeatY);

    const bumpMap = new THREE.CanvasTexture(bumpCanvas);
    bumpMap.wrapS = THREE.RepeatWrapping;
    bumpMap.wrapT = THREE.RepeatWrapping;
    bumpMap.repeat.set(repeatX, repeatY);

    return {
      map: this.trackTexture(map),
      bumpMap: this.trackTexture(bumpMap),
    };
  }

  private createWingRoundelTexture(): THREE.CanvasTexture {
    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = '#f6efe2';
    ctx.beginPath();
    ctx.arc(256, 256, 240, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(25, 34, 56, 0.35)';
    ctx.lineWidth = 8;
    ctx.stroke();

    ctx.fillStyle = '#1e429f';
    ctx.beginPath();
    ctx.arc(256, 256, 192, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#ffd166';
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? 156 : 68;
      const a = (i * Math.PI) / 5 - Math.PI / 2;
      const px = 256 + Math.cos(a) * r;
      const py = 256 + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.lineWidth = 4;
    ctx.stroke();

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return this.trackTexture(tex);
  }

  private createCargoHatchStencilTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;

    ctx.clearRect(0, 0, 512, 256);
    ctx.strokeStyle = 'rgba(72, 62, 54, 0.55)';
    ctx.lineWidth = 8;
    ctx.strokeRect(18, 18, 476, 220);

    ctx.strokeStyle = 'rgba(52, 46, 42, 0.5)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(256, 18);
    ctx.lineTo(256, 238);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(235, 168, 32, 0.85)';
    ctx.lineWidth = 6;
    ctx.setLineDash([24, 14]);
    ctx.strokeRect(32, 32, 448, 192);
    ctx.setLineDash([]);

    ctx.font = '800 38px "Baloo 2", "Be Vietnam Pro", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(205, 58, 72, 0.82)';
    ctx.fillText('SKYWING-07', 256, 128);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return this.trackTexture(tex);
  }

  private createPropBlurTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;

    ctx.clearRect(0, 0, 128, 128);
    const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 62);
    grad.addColorStop(0, 'rgba(255, 255, 255, 0.0)');
    grad.addColorStop(0.35, 'rgba(235, 244, 255, 0.34)');
    grad.addColorStop(0.82, 'rgba(255, 255, 255, 0.45)');
    grad.addColorStop(1, 'rgba(255, 255, 255, 0.0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(64, 64, 62, 0, Math.PI * 2);
    ctx.fill();

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return this.trackTexture(tex);
  }

  private createTrainRoofTextures(): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;

    const bumpCanvas = document.createElement('canvas');
    bumpCanvas.width = size;
    bumpCanvas.height = size;
    const bCtx = bumpCanvas.getContext('2d')!;

    ctx.fillStyle = '#363a42';
    ctx.fillRect(0, 0, size, size);
    bCtx.fillStyle = '#7a7a7a';
    bCtx.fillRect(0, 0, size, size);

    // Side Pullman crimson roof eaves
    ctx.fillStyle = '#8b2635';
    ctx.fillRect(0, 0, size, 48);
    ctx.fillRect(0, size - 48, size, 48);

    // Brass pinstripe borders
    ctx.fillStyle = '#eab348';
    ctx.fillRect(0, 48, size, 8);
    ctx.fillRect(0, size - 56, size, 8);

    // Ribbed steel roof seams & soot shading along center spine
    const grad = ctx.createLinearGradient(0, 60, 0, size - 60);
    grad.addColorStop(0, 'rgba(0,0,0,0.12)');
    grad.addColorStop(0.5, 'rgba(20,18,22,0.34)');
    grad.addColorStop(1, 'rgba(0,0,0,0.12)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 56, size, size - 112);

    for (let x = 0; x < size; x += 64) {
      ctx.strokeStyle = 'rgba(18, 20, 26, 0.72)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, size);
      ctx.stroke();

      bCtx.strokeStyle = '#252525';
      bCtx.lineWidth = 4;
      bCtx.beginPath();
      bCtx.moveTo(x, 0);
      bCtx.lineTo(x, size);
      bCtx.stroke();
    }

    // Center wooden anti-slip catwalk planks
    ctx.fillStyle = '#7b5236';
    ctx.fillRect(0, 196, size, 120);
    bCtx.fillStyle = '#b4b4b4';
    bCtx.fillRect(0, 196, size, 120);

    for (let py = 204; py < 316; py += 22) {
      ctx.fillStyle = '#5a3a24';
      ctx.fillRect(0, py + 15, size, 5);
      bCtx.fillStyle = '#404040';
      bCtx.fillRect(0, py + 15, size, 5);
    }

    // Brass rivets along seams
    for (let x = 10; x < size; x += 64) {
      for (let y = 24; y < size; y += 28) {
        ctx.fillStyle = 'rgba(232, 188, 92, 0.55)';
        ctx.beginPath();
        ctx.arc(x, y, 2.2, 0, Math.PI * 2);
        ctx.fill();
        bCtx.fillStyle = '#ededed';
        bCtx.beginPath();
        bCtx.arc(x, y, 2.2, 0, Math.PI * 2);
        bCtx.fill();
      }
    }

    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.wrapS = THREE.RepeatWrapping;
    map.wrapT = THREE.ClampToEdgeWrapping;
    map.repeat.set(3, 1);

    const bumpMap = new THREE.CanvasTexture(bumpCanvas);
    bumpMap.wrapS = THREE.RepeatWrapping;
    bumpMap.wrapT = THREE.ClampToEdgeWrapping;
    bumpMap.repeat.set(3, 1);

    return {
      map: this.trackTexture(map),
      bumpMap: this.trackTexture(bumpMap),
    };
  }

  private createTrainCarSideTexture(): THREE.CanvasTexture {
    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;

    // Pullman royal crimson body + cream upper panel
    ctx.fillStyle = '#9e2131';
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = '#f6ebd5';
    ctx.fillRect(0, 38, size, 178);

    // Gold trim moldings & lower dark frame
    ctx.fillStyle = '#eab348';
    ctx.fillRect(0, 30, size, 10);
    ctx.fillRect(0, 214, size, 12);
    ctx.fillRect(0, 442, size, 8);
    ctx.fillStyle = '#25262c';
    ctx.fillRect(0, 452, size, 60);

    // Brass rivets along crimson waist
    for (let x = 16; x < size; x += 32) {
      ctx.fillStyle = 'rgba(245, 200, 100, 0.52)';
      ctx.beginPath();
      ctx.arc(x, 240, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(x, 425, 3, 0, Math.PI * 2);
      ctx.fill();
    }

    // 4 warm glowing framed carriage windows
    const winW = 84;
    const winH = 122;
    for (let i = 0; i < 4; i++) {
      const wx = 26 + i * 120;
      const wy = 66;
      ctx.fillStyle = '#4a2f22';
      ctx.fillRect(wx - 6, wy - 6, winW + 12, winH + 12);

      const grad = ctx.createLinearGradient(wx, wy, wx, wy + winH);
      grad.addColorStop(0, '#ffefb0');
      grad.addColorStop(0.65, '#ffbe55');
      grad.addColorStop(1, '#f78c28');
      ctx.fillStyle = grad;
      ctx.fillRect(wx, wy, winW, winH);

      // Brass sash bar & draped curtain corners
      ctx.fillStyle = '#8b2635';
      ctx.beginPath();
      ctx.moveTo(wx, wy);
      ctx.lineTo(wx + 24, wy);
      ctx.lineTo(wx, wy + 70);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(wx + winW, wy);
      ctx.lineTo(wx + winW - 24, wy);
      ctx.lineTo(wx + winW, wy + 70);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = '#eab348';
      ctx.lineWidth = 4;
      ctx.strokeRect(wx - 2, wy - 2, winW + 4, winH + 4);
    }

    // Gold Pullman crest lettering
    ctx.font = '900 42px "Baloo 2", "Be Vietnam Pro", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffda79';
    ctx.fillText('ANIMAL EXPRESS', 256, 336);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    return this.trackTexture(tex);
  }

  private createCanyonRockTextures(): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;

    const bumpCanvas = document.createElement('canvas');
    bumpCanvas.width = size;
    bumpCanvas.height = size;
    const bCtx = bumpCanvas.getContext('2d')!;

    const bands = ['#c85c38', '#d97848', '#a64429', '#e39459', '#b85032', '#943a24'];
    const bandH = size / bands.length;
    for (let i = 0; i < bands.length; i++) {
      ctx.fillStyle = bands[i];
      ctx.fillRect(0, i * bandH, size, bandH + 2);
      bCtx.fillStyle = i % 2 === 0 ? '#989898' : '#646464';
      bCtx.fillRect(0, i * bandH, size, bandH + 2);
    }

    let seed = 88;
    const rand = (): number => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    for (let i = 0; i < 420; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const w = 16 + rand() * 64;
      const h = 4 + rand() * 14;
      ctx.fillStyle = rand() > 0.5 ? 'rgba(255, 200, 145, 0.14)' : 'rgba(62, 20, 12, 0.16)';
      ctx.fillRect(x, y, w, h);
      bCtx.fillStyle = rand() > 0.5 ? 'rgba(215, 215, 215, 0.25)' : 'rgba(42, 42, 42, 0.25)';
      bCtx.fillRect(x, y, w, h);
    }

    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.wrapS = THREE.RepeatWrapping;
    map.wrapT = THREE.RepeatWrapping;
    const bumpMap = new THREE.CanvasTexture(bumpCanvas);
    bumpMap.wrapS = THREE.RepeatWrapping;
    bumpMap.wrapT = THREE.RepeatWrapping;

    return {
      map: this.trackTexture(map),
      bumpMap: this.trackTexture(bumpMap),
    };
  }

  private createVolcanicStoneTextures(): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;

    const bumpCanvas = document.createElement('canvas');
    bumpCanvas.width = size;
    bumpCanvas.height = size;
    const bCtx = bumpCanvas.getContext('2d')!;

    ctx.fillStyle = '#2d2732';
    ctx.fillRect(0, 0, size, size);
    bCtx.fillStyle = '#848484';
    bCtx.fillRect(0, 0, size, size);

    let seed = 313;
    const rand = (): number => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    // Carved obsidian-basalt ashlar stone flagstone blocks
    const rows = 4;
    const cols = 4;
    const cw = size / cols;
    const ch = size / rows;
    for (let r = 0; r < rows; r++) {
      const offset = (r % 2) * (cw * 0.5);
      for (let c = -1; c <= cols; c++) {
        const bx = c * cw + offset;
        const by = r * ch;
        const tint = (rand() - 0.5) * 18;
        ctx.fillStyle = tint > 0 ? `rgba(92,84,104,${tint / 80})` : `rgba(18,14,22,${-tint / 60})`;
        ctx.fillRect(bx + 3, by + 3, cw - 6, ch - 6);

        ctx.strokeStyle = 'rgba(12, 10, 16, 0.85)';
        ctx.lineWidth = 5;
        ctx.strokeRect(bx + 2, by + 2, cw - 4, ch - 4);

        ctx.strokeStyle = 'rgba(116, 106, 134, 0.28)';
        ctx.lineWidth = 2;
        ctx.strokeRect(bx + 6, by + 6, cw - 12, ch - 12);

        bCtx.strokeStyle = '#181818';
        bCtx.lineWidth = 6;
        bCtx.strokeRect(bx + 2, by + 2, cw - 4, ch - 4);
        bCtx.strokeStyle = '#c8c8c8';
        bCtx.lineWidth = 3;
        bCtx.strokeRect(bx + 6, by + 6, cw - 12, ch - 12);
      }
    }

    // Ancient mossy crevice tufts & porous basalt pits
    for (let i = 0; i < 650; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const rad = 1.4 + rand() * 4.5;
      const roll = rand();
      if (roll < 0.22) {
        ctx.fillStyle = 'rgba(72, 118, 62, 0.42)';
      } else if (roll < 0.6) {
        ctx.fillStyle = 'rgba(14, 12, 18, 0.45)';
      } else {
        ctx.fillStyle = 'rgba(98, 86, 112, 0.22)';
      }
      ctx.beginPath();
      ctx.arc(x, y, rad, 0, Math.PI * 2);
      ctx.fill();

      bCtx.fillStyle = roll < 0.6 ? 'rgba(40, 40, 40, 0.45)' : 'rgba(180, 180, 180, 0.35)';
      bCtx.beginPath();
      bCtx.arc(x, y, rad * 0.85, 0, Math.PI * 2);
      bCtx.fill();
    }

    // Subtle warm ember hairline cracks
    ctx.strokeStyle = 'rgba(255, 108, 34, 0.24)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 12; i++) {
      let cx = rand() * size;
      let cy = rand() * size;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      for (let s = 0; s < 4; s++) {
        cx += (rand() - 0.5) * 44;
        cy += (rand() - 0.5) * 44;
        ctx.lineTo(cx, cy);
      }
      ctx.stroke();
    }

    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.wrapS = THREE.RepeatWrapping;
    map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(3.2, 3.2);

    const bumpMap = new THREE.CanvasTexture(bumpCanvas);
    bumpMap.wrapS = THREE.RepeatWrapping;
    bumpMap.wrapT = THREE.RepeatWrapping;
    bumpMap.repeat.set(3.2, 3.2);

    return {
      map: this.trackTexture(map),
      bumpMap: this.trackTexture(bumpMap),
    };
  }

  private createSunAltarRuneTexture(): THREE.CanvasTexture {
    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;

    ctx.clearRect(0, 0, size, size);
    const cx = 256;
    const cy = 256;

    // Outer octagon golden border & concentric rings
    ctx.strokeStyle = '#ffbe3d';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.arc(cx, cy, 224, 0, Math.PI * 2);
    ctx.stroke();

    ctx.lineWidth = 6;
    ctx.strokeStyle = 'rgba(255, 198, 72, 0.78)';
    ctx.beginPath();
    ctx.arc(cx, cy, 178, 0, Math.PI * 2);
    ctx.stroke();

    // 16 inlaid radial sun rays
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const rInner = i % 2 === 0 ? 105 : 132;
      ctx.fillStyle = i % 2 === 0 ? '#ffd15c' : '#ff8c2e';
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * 218, cy + Math.sin(a) * 218);
      ctx.lineTo(cx + Math.cos(a - 0.1) * rInner, cy + Math.sin(a - 0.1) * rInner);
      ctx.lineTo(cx + Math.cos(a + 0.1) * rInner, cy + Math.sin(a + 0.1) * rInner);
      ctx.closePath();
      ctx.fill();
    }

    // Center solar disc & ember glyph
    const grad = ctx.createRadialGradient(cx, cy, 8, cx, cy, 102);
    grad.addColorStop(0, '#fff29c');
    grad.addColorStop(0.55, '#ffb72e');
    grad.addColorStop(1, '#d95d16');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, 98, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#3b1e14';
    ctx.lineWidth = 7;
    ctx.stroke();

    // Carved inner solar star
    ctx.fillStyle = '#3b1e14';
    ctx.beginPath();
    for (let i = 0; i < 16; i++) {
      const r = i % 2 === 0 ? 74 : 36;
      const a = (i / 16) * Math.PI * 2;
      const px = cx + Math.cos(a) * r;
      const py = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return this.trackTexture(tex);
  }

  private createVolcanoCrackTexture(): THREE.CanvasTexture {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;

    ctx.clearRect(0, 0, size, size);
    const cx = 128;
    const cy = 128;

    const glow = ctx.createRadialGradient(cx, cy, 6, cx, cy, 118);
    glow.addColorStop(0, 'rgba(255, 225, 110, 0.95)');
    glow.addColorStop(0.35, 'rgba(255, 108, 22, 0.72)');
    glow.addColorStop(0.72, 'rgba(180, 32, 6, 0.25)');
    glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(cx, cy, 118, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#fff0a8';
    ctx.lineCap = 'round';
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.2;
      ctx.lineWidth = 6 - (i % 2) * 2;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      let rx = cx;
      let ry = cy;
      for (let s = 1; s <= 4; s++) {
        const rad = s * 24;
        const j = (s % 2 === 0 ? 1 : -1) * 0.22;
        rx = cx + Math.cos(a + j) * rad;
        ry = cy + Math.sin(a + j) * rad;
        ctx.lineTo(rx, ry);
      }
      ctx.stroke();
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return this.trackTexture(tex);
  }

  private createSoftSnowflakeTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext('2d')!;

    const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
    grad.addColorStop(0, 'rgba(255, 255, 255, 1.0)');
    grad.addColorStop(0.45, 'rgba(236, 249, 255, 0.85)');
    grad.addColorStop(1, 'rgba(255, 255, 255, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return this.trackTexture(tex);
  }

  private createKothBeaconTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;

    ctx.clearRect(0, 0, 128, 128);
    const grad = ctx.createLinearGradient(0, 0, 0, 128);
    grad.addColorStop(0, 'rgba(255, 255, 255, 0.0)');
    grad.addColorStop(0.55, 'rgba(255, 255, 255, 0.28)');
    grad.addColorStop(1, 'rgba(255, 255, 255, 0.85)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);

    ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
    for (let x = 4; x < 128; x += 16) {
      ctx.fillRect(x, 36, 4, 92);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    return this.trackTexture(tex);
  }

  private createStadiumTurfTextures(): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
    const w = 1024;
    const h = 512;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;

    const bumpCanvas = document.createElement('canvas');
    bumpCanvas.width = w;
    bumpCanvas.height = h;
    const bCtx = bumpCanvas.getContext('2d')!;

    // 12 crisp alternating mowed grass stripes
    const stripes = 12;
    const sw = w / stripes;
    for (let i = 0; i < stripes; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#2fa84f' : '#268e42';
      ctx.fillRect(i * sw, 0, sw + 1, h);
    }
    bCtx.fillStyle = '#808080';
    bCtx.fillRect(0, 0, w, h);

    let seed = 707;
    const rand = (): number => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let i = 0; i < 4200; i++) {
      const gx = rand() * w;
      const gy = rand() * h;
      ctx.fillStyle = rand() > 0.5 ? 'rgba(130, 238, 130, 0.14)' : 'rgba(16, 72, 28, 0.14)';
      ctx.fillRect(gx, gy, 2.2, 4.5);
      bCtx.fillStyle = rand() > 0.5 ? 'rgba(175, 175, 175, 0.3)' : 'rgba(85, 85, 85, 0.3)';
      bCtx.fillRect(gx, gy, 2, 4);
    }

    // Crisp white chalk pitch markings
    const padX = 22;
    const padY = 20;
    const pw = w - padX * 2;
    const ph = h - padY * 2;

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.94)';
    ctx.lineWidth = 8;
    ctx.strokeRect(padX, padY, pw, ph);

    // Halfway line & center circle
    ctx.beginPath();
    ctx.moveTo(w / 2, padY);
    ctx.lineTo(w / 2, h - padY);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(w / 2, h / 2, 86, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, 10, 0, Math.PI * 2);
    ctx.fill();

    // Left & Right penalty boxes, goal boxes, penalty spots & penalty arcs
    const penW = 152;
    const penH = 290;
    const goalW = 58;
    const goalH = 166;
    for (const side of [-1, 1]) {
      const bx = side < 0 ? padX : w - padX - penW;
      ctx.strokeRect(bx, h / 2 - penH / 2, penW, penH);

      const gx = side < 0 ? padX : w - padX - goalW;
      ctx.strokeRect(gx, h / 2 - goalH / 2, goalW, goalH);

      const spotX = side < 0 ? padX + 106 : w - padX - 106;
      ctx.beginPath();
      ctx.arc(spotX, h / 2, 7, 0, Math.PI * 2);
      ctx.fill();

      ctx.beginPath();
      if (side < 0) {
        ctx.arc(spotX, h / 2, 78, -0.68, 0.68);
      } else {
        ctx.arc(spotX, h / 2, 78, Math.PI - 0.68, Math.PI + 0.68);
      }
      ctx.stroke();
    }

    // 4 Corner chalk arcs
    const cR = 26;
    for (const [cx, cy, a0, a1] of [
      [padX, padY, 0, Math.PI / 2],
      [w - padX, padY, Math.PI / 2, Math.PI],
      [w - padX, h - padY, Math.PI, Math.PI * 1.5],
      [padX, h - padY, Math.PI * 1.5, Math.PI * 2],
    ]) {
      ctx.beginPath();
      ctx.arc(cx, cy, cR, a0, a1);
      ctx.stroke();
    }

    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    const bumpMap = new THREE.CanvasTexture(bumpCanvas);
    return {
      map: this.trackTexture(map),
      bumpMap: this.trackTexture(bumpMap),
    };
  }

  private createSponsorBannerTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = '#1b2b48';
    ctx.fillRect(0, 0, 512, 128);

    const panels: Array<{ bg: string; fg: string; label: string }> = [
      { bg: '#e63946', fg: '#ffffff', label: 'FLUFFY CUP' },
      { bg: '#ffd166', fg: '#1d2738', label: 'SIÊU CÚP 3D' },
      { bg: '#1e88e5', fg: '#ffffff', label: 'BRAWL SPORTS' },
    ];
    const pw = 512 / panels.length;
    panels.forEach((p, idx) => {
      const x = idx * pw;
      ctx.fillStyle = p.bg;
      ctx.fillRect(x + 4, 14, pw - 8, 100);
      ctx.font = '900 22px "Baloo 2", "Be Vietnam Pro", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = p.fg;
      ctx.fillText(p.label, x + pw / 2, 64);
    });

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.repeat.set(2, 1);
    return this.trackTexture(tex);
  }

  private createGoalNetTexture(): THREE.CanvasTexture {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;

    ctx.clearRect(0, 0, size, size);
    const step = 24;

    // Subtle dark cord shadow for close-up depth
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.35)';
    ctx.lineWidth = 4.5;
    for (let i = -size; i < size * 2; i += step) {
      ctx.beginPath();
      ctx.moveTo(i + 1.5, 1.5);
      ctx.lineTo(i + size + 1.5, size + 1.5);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(i + size + 1.5, 1.5);
      ctx.lineTo(i + 1.5, size + 1.5);
      ctx.stroke();
    }

    // Crisp braided white nylon net cords + knot pips
    ctx.strokeStyle = 'rgba(248, 252, 255, 0.92)';
    ctx.lineWidth = 3.2;
    for (let i = -size; i < size * 2; i += step) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + size, size);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(i + size, 0);
      ctx.lineTo(i, size);
      ctx.stroke();
    }
    ctx.fillStyle = '#ffffff';
    for (let y = 0; y <= size; y += step * 0.5) {
      const shift = (Math.round(y / (step * 0.5)) % 2) * (step * 0.5);
      for (let x = shift; x <= size; x += step) {
        ctx.beginPath();
        ctx.arc(x, y, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(3.5, 2.4);
    return this.trackTexture(tex);
  }

  private createHolidayRinkScoreboardTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 224;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = '#0b1526';
    ctx.fillRect(0, 0, 512, 224);

    // Festive emerald & gold double border
    ctx.strokeStyle = '#16a34a';
    ctx.lineWidth = 12;
    ctx.strokeRect(8, 8, 496, 208);
    ctx.strokeStyle = '#ffd166';
    ctx.lineWidth = 5;
    ctx.strokeRect(16, 16, 480, 192);

    // Top holiday banner ribbon
    ctx.fillStyle = '#9b1c2c';
    ctx.fillRect(22, 22, 468, 44);
    ctx.font = '900 24px "Baloo 2", "Be Vietnam Pro", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffe8a3';
    ctx.fillText('❄️ WINTER CHRISTMAS CUP ❄️', 256, 44);

    // Team score boxes
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(28, 78, 128, 96);
    ctx.fillStyle = '#2563eb';
    ctx.fillRect(356, 78, 128, 96);

    ctx.fillStyle = '#ffffff';
    ctx.font = '900 22px "Baloo 2", "Be Vietnam Pro", system-ui, sans-serif';
    ctx.fillText('ĐỘI ĐỎ', 92, 102);
    ctx.fillText('ĐỘI XANH', 420, 102);
    ctx.font = '900 44px "Baloo 2", "Be Vietnam Pro", system-ui, sans-serif';
    ctx.fillText('03', 92, 144);
    ctx.fillText('03', 420, 144);

    // Center digital clock & period display
    ctx.fillStyle = '#132238';
    ctx.fillRect(172, 78, 168, 96);
    ctx.strokeStyle = '#38e8ff';
    ctx.lineWidth = 3;
    ctx.strokeRect(172, 78, 168, 96);
    ctx.fillStyle = '#7ef9ff';
    ctx.font = '900 36px "Baloo 2", "Be Vietnam Pro", system-ui, sans-serif';
    ctx.fillText('01:30', 256, 114);
    ctx.fillStyle = '#ffd166';
    ctx.font = '800 20px "Be Vietnam Pro", system-ui, sans-serif';
    ctx.fillText('HIỆP 3 • BĂNG ĐẤU', 256, 152);

    ctx.fillStyle = '#8ef9f3';
    ctx.font = '800 18px "Be Vietnam Pro", system-ui, sans-serif';
    ctx.fillText('🎄 SÂN KHÚC CÔN CẦU GIÁNG SINH 🎄', 256, 192);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return this.trackTexture(tex);
  }

  private createScoreboardTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = '#0e1726';
    ctx.fillRect(0, 0, 512, 128);
    ctx.strokeStyle = '#ffd166';
    ctx.lineWidth = 8;
    ctx.strokeRect(6, 6, 500, 116);

    ctx.fillStyle = '#ff4757';
    ctx.fillRect(16, 18, 72, 92);
    ctx.fillStyle = '#2e86ff';
    ctx.fillRect(424, 18, 72, 92);

    ctx.font = '900 32px "Baloo 2", "Be Vietnam Pro", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffd166';
    ctx.fillText('FLUFFY CUP', 256, 48);
    ctx.font = '800 22px "Be Vietnam Pro", system-ui, sans-serif';
    ctx.fillStyle = '#8ef9f3';
    ctx.fillText('SÂN CỎ SIÊU CÚP', 256, 88);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return this.trackTexture(tex);
  }

  private createHotpotSoupShaderMaterial(isSpicy: boolean): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([
        THREE.UniformsLib.fog,
        {
          uTime: { value: 0 },
          uBoil: { value: 0 },
          uSteam: { value: 0.4 },
          uIsSpicy: { value: isSpicy ? 1.0 : 0.0 },
        },
      ]),
      fog: true,
      vertexShader: `
        uniform float uTime;
        uniform float uBoil;
        varying vec3 vWorldPos;
        varying float vBubble;
        #include <fog_pars_vertex>

        void main() {
          vec3 pos = position;
          float speed = 2.6 + uBoil * 3.8;
          float amp = 0.04 + uBoil * 0.12;
          float b1 = sin(dot(pos.xz, vec2(0.82, 0.57)) * 1.8 + uTime * speed);
          float b2 = cos(dot(pos.xz, vec2(-0.54, 0.84)) * 2.4 - uTime * (speed * 0.85));
          float h = (b1 * 0.55 + b2 * 0.45) * amp;
          pos.y += h;
          vBubble = h / max(amp, 0.001);

          vec4 worldPos = modelMatrix * vec4(pos, 1.0);
          vWorldPos = worldPos.xyz;
          vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uBoil;
        uniform float uSteam;
        uniform float uIsSpicy;
        varying vec3 vWorldPos;
        varying float vBubble;
        #include <fog_pars_fragment>

        float hpHash(vec2 p) {
          p = fract(p * vec2(127.1, 311.7));
          p += dot(p, p + 34.5);
          return fract(p.x * p.y);
        }

        float hpNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hpHash(i), hpHash(i + vec2(1.0, 0.0)), u.x),
            mix(hpHash(i + vec2(0.0, 1.0)), hpHash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }

        void main() {
          // Keep soup cleanly bounded inside the elliptical brass cauldron interior
          float ellipseD = length(vec2(vWorldPos.x / 15.65, vWorldPos.z / 9.65));
          if (ellipseD > 1.0) discard;

          vec2 uv = vWorldPos.xz * 0.34;
          float t = uTime * (0.45 + uBoil * 0.75);
          float n1 = hpNoise(uv * 2.2 + vec2(t * 0.4, -t * 0.3));
          float n2 = hpNoise(uv * 4.6 + vec2(-t * 0.6, t * 0.5) + n1 * 1.4);
          float boilRing = smoothstep(0.56 - uBoil * 0.16, 0.88, n2 + vBubble * 0.18);

          // Simmering animated circular broth bubbles across BOTH spicy & clear compartments
          vec2 bGridA = uv * 4.2 + vec2(sin(uTime * 0.6) * 0.25, cos(uTime * 0.5) * 0.25);
          vec2 bCellA = floor(bGridA);
          vec2 bLocalA = fract(bGridA) - 0.5;
          float bSeedA = hpHash(bCellA);
          float bLifeA = fract(uTime * (0.75 + uBoil * 0.85 + bSeedA * 0.55) + bSeedA);
          float bRadA = 0.06 + bLifeA * 0.34;
          float bDistA = length(bLocalA + (vec2(bSeedA, fract(bSeedA * 17.3)) - 0.5) * 0.26);
          float bubblePopA = exp(-pow((bDistA - bRadA) * 26.0, 2.0)) * (1.0 - bLifeA) * step(0.32, bSeedA);

          vec2 bGridB = uv * 6.8 - vec2(cos(uTime * 0.7) * 0.2, sin(uTime * 0.65) * 0.2);
          vec2 bCellB = floor(bGridB);
          vec2 bLocalB = fract(bGridB) - 0.5;
          float bSeedB = hpHash(bCellB + 19.7);
          float bLifeB = fract(uTime * (1.05 + uBoil * 1.1 + bSeedB * 0.6) + bSeedB);
          float bRadB = 0.05 + bLifeB * 0.28;
          float bDistB = length(bLocalB);
          float bubblePopB = exp(-pow((bDistB - bRadB) * 30.0, 2.0)) * (1.0 - bLifeB) * step(0.38, bSeedB);
          float simmerBubbles = clamp((bubblePopA + bubblePopB * 0.85) * (0.75 + uBoil * 0.65), 0.0, 1.0);

          vec3 col;
          if (uIsSpicy > 0.5) {
            // Linear Sichuan chili-oil crimson & golden simmer rings (balanced for ACES + Bloom)
            vec3 deepChili = vec3(0.28, 0.014, 0.008);
            vec3 brightOil = vec3(0.76, 0.068, 0.008);
            vec3 goldRing = vec3(0.95, 0.36, 0.03);
            float oilDrop = smoothstep(0.76, 0.86, hpNoise(uv * 5.8 - vec2(t * 0.25, t * 0.15)));
            col = mix(deepChili, brightOil, clamp(n1 * 0.8 + 0.15 + oilDrop * 0.25, 0.0, 1.0));
            col = mix(col, goldRing, clamp(boilRing * (0.65 + uBoil * 0.35) + simmerBubbles * 0.85, 0.0, 1.0));
          } else {
            // Linear savory golden bone broth & soft herb flecks (zero Bloom whiteout)
            vec3 creamBroth = vec3(0.54, 0.40, 0.21);
            vec3 milkyGold = vec3(0.74, 0.63, 0.42);
            vec3 foamCream = vec3(0.86, 0.80, 0.65);
            float herb = smoothstep(0.86, 0.96, hpNoise(uv * 7.5 + 3.1));
            col = mix(creamBroth, milkyGold, clamp(n1 * 0.85 + 0.1, 0.0, 1.0));
            col = mix(col, vec3(0.05, 0.32, 0.04), herb * 0.65);
            col = mix(col, foamCream, clamp(boilRing * (0.55 + uBoil * 0.4) + simmerBubbles * 0.85, 0.0, 1.0));
          }

          // Rim glow near brass pot wall & active boiling surge
          float rimWarm = smoothstep(0.86, 1.0, ellipseD) * 0.15;
          col += vec3(0.08, 0.03, 0.01) * (uBoil * 0.5 + uSteam * 0.2 + rimWarm) + vec3(0.10, 0.08, 0.05) * simmerBubbles;
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }
      `,
    });
  }

  private createTofuTextures(): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;

    const bumpCanvas = document.createElement('canvas');
    bumpCanvas.width = size;
    bumpCanvas.height = size;
    const bCtx = bumpCanvas.getContext('2d')!;

    ctx.fillStyle = '#fbf4df';
    ctx.fillRect(0, 0, size, size);
    bCtx.fillStyle = '#8e8e8e';
    bCtx.fillRect(0, 0, size, size);

    let seed = 19;
    const rand = (): number => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let i = 0; i < 1200; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const r = 1.2 + rand() * 3.5;
      ctx.fillStyle = rand() > 0.4 ? 'rgba(235, 214, 165, 0.24)' : 'rgba(255, 255, 250, 0.45)';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      bCtx.fillStyle = 'rgba(58, 58, 58, 0.32)';
      bCtx.beginPath();
      bCtx.arc(x, y, r * 0.75, 0, Math.PI * 2);
      bCtx.fill();
    }

    // Scored grid lines like culinary silken tofu blocks
    ctx.strokeStyle = 'rgba(205, 172, 118, 0.48)';
    ctx.lineWidth = 4;
    bCtx.strokeStyle = '#383838';
    bCtx.lineWidth = 5;
    for (let i = 128; i < size; i += 128) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, size);
      ctx.moveTo(0, i);
      ctx.lineTo(size, i);
      ctx.stroke();

      bCtx.beginPath();
      bCtx.moveTo(i, 0);
      bCtx.lineTo(i, size);
      bCtx.moveTo(0, i);
      bCtx.lineTo(size, i);
      bCtx.stroke();
    }

    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    const bumpMap = new THREE.CanvasTexture(bumpCanvas);
    return { map: this.trackTexture(map), bumpMap: this.trackTexture(bumpMap) };
  }

  private createLotusTextures(): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;

    const bumpCanvas = document.createElement('canvas');
    bumpCanvas.width = size;
    bumpCanvas.height = size;
    const bCtx = bumpCanvas.getContext('2d')!;

    const cx = 256;
    const cy = 256;
    const grad = ctx.createRadialGradient(cx, cy, 18, cx, cy, 246);
    grad.addColorStop(0, '#f5e8cc');
    grad.addColorStop(0.84, '#e6cea0');
    grad.addColorStop(0.95, '#be8e58');
    grad.addColorStop(1, '#9c6c3b');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    bCtx.fillStyle = '#a4a4a4';
    bCtx.fillRect(0, 0, size, size);

    // Center pinhole + 9 signature radial lotus root holes
    const drawHole = (hx: number, hy: number, rx: number, ry: number, ang: number) => {
      ctx.save();
      ctx.translate(hx, hy);
      ctx.rotate(ang);
      ctx.fillStyle = '#472515';
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#c59660';
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.restore();

      bCtx.save();
      bCtx.translate(hx, hy);
      bCtx.rotate(ang);
      bCtx.fillStyle = '#181818';
      bCtx.beginPath();
      bCtx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      bCtx.fill();
      bCtx.restore();
    };

    drawHole(cx, cy, 15, 15, 0);
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      drawHole(cx + Math.cos(a) * 116, cy + Math.sin(a) * 116, 40, 29, a);
    }

    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    const bumpMap = new THREE.CanvasTexture(bumpCanvas);
    return { map: this.trackTexture(map), bumpMap: this.trackTexture(bumpMap) };
  }

  private createMushroomTextures(): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;

    const bumpCanvas = document.createElement('canvas');
    bumpCanvas.width = size;
    bumpCanvas.height = size;
    const bCtx = bumpCanvas.getContext('2d')!;

    const cx = 256;
    const cy = 256;
    const grad = ctx.createRadialGradient(cx, cy, 24, cx, cy, 250);
    grad.addColorStop(0, '#784426');
    grad.addColorStop(0.65, '#59301a');
    grad.addColorStop(1, '#3b1c0e');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    bCtx.fillStyle = '#9a9a9a';
    bCtx.fillRect(0, 0, size, size);

    // Classic culinary X-shaped cross-cut carved into shiitake mushroom cap
    for (const ang of [Math.PI / 4, -Math.PI / 4]) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(ang);
      ctx.fillStyle = '#f5dfb2';
      ctx.beginPath();
      ctx.moveTo(-165, 0);
      ctx.quadraticCurveTo(0, -34, 165, 0);
      ctx.quadraticCurveTo(0, 34, -165, 0);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#9b6438';
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.restore();

      bCtx.save();
      bCtx.translate(cx, cy);
      bCtx.rotate(ang);
      bCtx.fillStyle = '#323232';
      bCtx.beginPath();
      bCtx.ellipse(0, 0, 162, 22, 0, 0, Math.PI * 2);
      bCtx.fill();
      bCtx.restore();
    }

    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    const bumpMap = new THREE.CanvasTexture(bumpCanvas);
    return { map: this.trackTexture(map), bumpMap: this.trackTexture(bumpMap) };
  }

  private createBlackholeAccretionShaderMaterial(): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([
        THREE.UniformsLib.fog,
        {
          uTime: { value: 0 },
          uAlert: { value: 0 },
          uPull: { value: 0 },
        },
      ]),
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: true,
      vertexShader: `
        uniform float uTime;
        uniform float uAlert;
        varying vec3 vLocalPos;
        #include <fog_pars_vertex>

        void main() {
          vec3 pos = position;
          float r = length(pos.xz);
          float ripple = sin(r * 2.4 - uTime * (4.0 + uAlert * 5.0)) * (0.04 + uAlert * 0.08);
          pos.y += ripple;
          vLocalPos = pos;

          vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uAlert;
        uniform float uPull;
        varying vec3 vLocalPos;
        #include <fog_pars_fragment>

        void main() {
          vec2 p = vLocalPos.xz;
          float r = length(p);
          if (r < 0.85 || r > 4.45) discard;

          float safeX = abs(p.x) > 0.0001 ? p.x : 0.0001;
          float ang = atan(p.y, safeX);
          float spinSpeed = 1.6 + uAlert * 2.6 + uPull * 0.08;
          float twist = ang + 5.6 / max(r, 0.4) - uTime * spinSpeed;

          // Multi-ring swirling plasma filaments & fine magnetic threads
          float arm1 = 0.5 + 0.5 * sin(twist * 3.0 + r * 2.4 - uTime * 2.2);
          float arm2 = 0.5 + 0.5 * cos(twist * 6.0 - r * 3.8 + uTime * 3.1);
          float fineFilament = pow(0.5 + 0.5 * sin(twist * 11.0 + r * 7.5 - uTime * 4.4), 3.0);
          float multiRings = 0.55 + 0.45 * sin(r * 13.5 - uTime * 3.2 + sin(ang * 3.0) * 0.6);
          float streak = clamp(pow(max(arm1 * 0.55 + arm2 * 0.3 + fineFilament * 0.35, 0.0001), 1.45) * (0.65 + multiRings * 0.55), 0.0, 1.0);

          float innerEdge = smoothstep(0.88, 1.24, r);
          float outerFade = 1.0 - smoothstep(2.35, 4.42, r);
          float photonRing = exp(-pow((r - 1.08) * 9.0, 2.0));
          float hotDelta = (r - 1.45) * 2.2;
          float hotRing = exp(-(hotDelta * hotDelta));
          float doppler = 0.84 + 0.26 * cos(ang - uTime * 0.7);

          vec3 colCalm = mix(vec3(0.055, 0.018, 0.54), vec3(0.03, 0.70, 0.96), streak);
          vec3 colDanger = mix(vec3(0.48, 0.015, 0.58), vec3(0.96, 0.24, 0.02), streak);
          vec3 col = mix(colCalm, colDanger, clamp(uAlert, 0.0, 1.0)) * doppler;
          col += mix(vec3(0.26, 0.72, 1.0), vec3(1.0, 0.78, 0.32), uAlert) * (hotRing * (0.55 + uAlert * 0.35) + photonRing * 0.9);

          float alpha = clamp(innerEdge * outerFade * (0.36 + streak * 0.64 + hotRing * 0.42 + photonRing * 0.5), 0.0, 0.96);
          gl_FragColor = vec4(col, alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }
      `,
    });
  }

  private createPoisonFogFloorShaderMaterial(): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([
        THREE.UniformsLib.fog,
        {
          uTime: { value: 0 },
          uRadius: { value: 18.5 },
        },
      ]),
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: true,
      vertexShader: `
        varying vec3 vLocalPos;
        #include <fog_pars_vertex>

        void main() {
          vLocalPos = position;
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uRadius;
        varying vec3 vLocalPos;
        #include <fog_pars_fragment>

        float pfHash(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }

        float pfNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(pfHash(i), pfHash(i + vec2(1.0, 0.0)), u.x),
            mix(pfHash(i + vec2(0.0, 1.0)), pfHash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }

        void main() {
          float dist = length(vLocalPos.xz);
          if (dist < uRadius - 0.35 || dist > 54.0) discard;

          vec2 uv = vLocalPos.xz * 0.22;
          float n1 = pfNoise(uv + vec2(uTime * 0.25, -uTime * 0.18));
          float n2 = pfNoise(uv * 2.3 + vec2(-uTime * 0.32, uTime * 0.28) + n1 * 0.9);
          float billow = clamp(n1 * 0.55 + n2 * 0.45, 0.0, 1.0);

          float rimDelta = (dist - uRadius) * 2.8;
          float rimLine = exp(-(rimDelta * rimDelta));
          float outerMask = smoothstep(uRadius - 0.15, uRadius + 1.4, dist);
          float farFade = 1.0 - smoothstep(38.0, 54.0, dist);

          vec3 darkToxic = vec3(0.008, 0.17, 0.025);
          vec3 brightAcid = vec3(0.07, 0.85, 0.10);
          vec3 col = mix(darkToxic, brightAcid, billow * 0.8 + rimLine * 0.65);

          float alpha = clamp((outerMask * (0.34 + billow * 0.32) + rimLine * 0.72) * farFade, 0.0, 0.88);
          gl_FragColor = vec4(col, alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }
      `,
    });
  }

  private createPoisonFogWallShaderMaterial(): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([
        THREE.UniformsLib.fog,
        {
          uTime: { value: 0 },
          uRadius: { value: 18.5 },
        },
      ]),
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: true,
      vertexShader: `
        varying vec2 vUv;
        #include <fog_pars_vertex>

        void main() {
          vUv = uv;
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uRadius;
        varying vec2 vUv;
        #include <fog_pars_fragment>

        float pwHash(vec2 p) {
          p = fract(p * vec2(234.12, 567.89));
          p += dot(p, p + 31.7);
          return fract(p.x * p.y);
        }

        float pwNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(pwHash(i), pwHash(i + vec2(1.0, 0.0)), u.x),
            mix(pwHash(i + vec2(0.0, 1.0)), pwHash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }

        void main() {
          float ang = vUv.x * 6.2831853;
          float circScale = max(2.0, floor(uRadius * 0.65));
          vec2 p = vec2(cos(ang), sin(ang)) * circScale;
          float n1 = pwNoise(vec2(vUv.x * 14.0 + uTime * 0.35, vUv.y * 3.8 - uTime * 0.45));
          float n2 = pwNoise(p + vec2(0.0, vUv.y * 6.5 - uTime * 0.72) + n1 * 0.7);
          float swirl = clamp(n1 * 0.5 + n2 * 0.5, 0.0, 1.0);

          float botFade = smoothstep(0.0, 0.14, vUv.y);
          float topFade = 1.0 - smoothstep(0.42, 0.98, vUv.y);
          float edgeDelta = (vUv.y - 0.05) * 16.0;
          float bottomEdge = exp(-(edgeDelta * edgeDelta));

          vec3 col = mix(vec3(0.012, 0.24, 0.035), vec3(0.16, 0.92, 0.12), swirl * 0.75 + bottomEdge * 0.55);
          float alpha = clamp((botFade * topFade * (0.28 + swirl * 0.46) + bottomEdge * 0.35), 0.0, 0.76);
          gl_FragColor = vec4(col, alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }
      `,
    });
  }

  private createLabDeckTextures(): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;

    const bumpCanvas = document.createElement('canvas');
    bumpCanvas.width = size;
    bumpCanvas.height = size;
    const bCtx = bumpCanvas.getContext('2d')!;

    ctx.fillStyle = '#1b2438';
    ctx.fillRect(0, 0, size, size);
    bCtx.fillStyle = '#868686';
    bCtx.fillRect(0, 0, size, size);

    // Metallic hexagon grid across the circular laboratory deck
    const r = 28;
    const dx = r * 1.5;
    const dy = r * Math.sqrt(3);
    ctx.strokeStyle = 'rgba(72, 196, 255, 0.22)';
    ctx.lineWidth = 2;
    bCtx.strokeStyle = '#383838';
    bCtx.lineWidth = 3;
    for (let col = -1; col < size / dx + 2; col++) {
      for (let row = -1; row < size / dy + 2; row++) {
        const cx = col * dx;
        const cy = row * dy + (col % 2 === 0 ? 0 : dy * 0.5);
        ctx.beginPath();
        bCtx.beginPath();
        for (let k = 0; k < 6; k++) {
          const a = (k * Math.PI) / 3;
          const px = cx + Math.cos(a) * (r - 2);
          const py = cy + Math.sin(a) * (r - 2);
          if (k === 0) {
            ctx.moveTo(px, py);
            bCtx.moveTo(px, py);
          } else {
            ctx.lineTo(px, py);
            bCtx.lineTo(px, py);
          }
        }
        ctx.closePath();
        bCtx.closePath();
        ctx.stroke();
        bCtx.stroke();
      }
    }

    // Concentric glowing cyan/amber containment telemetry rings + hazard rim
    const c = size * 0.5;
    ctx.strokeStyle = 'rgba(42, 232, 255, 0.65)';
    ctx.lineWidth = 5;
    for (const rad of [62, 132, 196]) {
      ctx.beginPath();
      ctx.arc(c, c, rad, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.strokeStyle = '#f5b727';
    ctx.lineWidth = 14;
    ctx.setLineDash([18, 12]);
    ctx.beginPath();
    ctx.arc(c, c, 240, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    const bumpMap = new THREE.CanvasTexture(bumpCanvas);
    return { map: this.trackTexture(map), bumpMap: this.trackTexture(bumpMap) };
  }

  private createCandyFloorTextures(): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;

    const bumpCanvas = document.createElement('canvas');
    bumpCanvas.width = size;
    bumpCanvas.height = size;
    const bCtx = bumpCanvas.getContext('2d')!;

    ctx.fillStyle = '#e6c2d5';
    ctx.fillRect(0, 0, size, size);
    bCtx.fillStyle = '#929292';
    bCtx.fillRect(0, 0, size, size);

    const tile = 64;
    // Rich confection pastel tiles (tamed luminance so Bloom never blows floor to flat white & contact shadows pop)
    const palette = ['#f0b2cd', '#b2e4d8', '#f2d494', '#cfbded'];
    for (let gx = 0; gx < 8; gx++) {
      for (let gy = 0; gy < 8; gy++) {
        ctx.fillStyle = palette[(gx + gy) % palette.length];
        ctx.fillRect(gx * tile + 2, gy * tile + 2, tile - 4, tile - 4);
        ctx.strokeStyle = 'rgba(204, 118, 158, 0.48)';
        ctx.lineWidth = 2;
        ctx.strokeRect(gx * tile + 2, gy * tile + 2, tile - 4, tile - 4);

        bCtx.strokeStyle = '#555555';
        bCtx.lineWidth = 4;
        bCtx.strokeRect(gx * tile, gy * tile, tile, tile);
      }
    }

    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.wrapS = THREE.RepeatWrapping;
    map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(3, 2);

    const bumpMap = new THREE.CanvasTexture(bumpCanvas);
    bumpMap.wrapS = THREE.RepeatWrapping;
    bumpMap.wrapT = THREE.RepeatWrapping;
    bumpMap.repeat.set(3, 2);

    return { map: this.trackTexture(map), bumpMap: this.trackTexture(bumpMap) };
  }

  private createCandyBeltTexture(): THREE.CanvasTexture {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = '#3b2442';
    ctx.fillRect(0, 0, size, size);

    // Ribbed dark-berry belt slats & bright mint/pink chevron arrows pointing +X
    for (let x = 0; x < size; x += 64) {
      ctx.fillStyle = '#26142c';
      ctx.fillRect(x, 0, 8, size);

      ctx.strokeStyle = '#ff85b3';
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.moveTo(x + 18, 42);
      ctx.lineTo(x + 48, 128);
      ctx.lineTo(x + 18, 214);
      ctx.stroke();

      ctx.strokeStyle = '#6cf0d8';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(x + 22, 56);
      ctx.lineTo(x + 44, 128);
      ctx.lineTo(x + 22, 200);
      ctx.stroke();
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(8, 1);
    return this.trackTexture(tex);
  }

  private createIceRinkTextures(): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
    const w = 1024;
    const h = 512;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;

    const bumpCanvas = document.createElement('canvas');
    bumpCanvas.width = w;
    bumpCanvas.height = h;
    const bCtx = bumpCanvas.getContext('2d')!;

    const grad = ctx.createRadialGradient(w * 0.5, h * 0.5, 40, w * 0.5, h * 0.5, w * 0.6);
    grad.addColorStop(0, '#f4fbff');
    grad.addColorStop(0.7, '#dff4ff');
    grad.addColorStop(1, '#cbeaff');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    bCtx.fillStyle = '#8e8e8e';
    bCtx.fillRect(0, 0, w, h);

    // Subtle skate blade arc scratches
    let seed = 701;
    const rand = (): number => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
    ctx.lineWidth = 1.5;
    bCtx.strokeStyle = 'rgba(70, 70, 70, 0.25)';
    bCtx.lineWidth = 1.5;
    for (let i = 0; i < 120; i++) {
      const sx = rand() * w;
      const sy = rand() * h;
      const r = 24 + rand() * 56;
      const a0 = rand() * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(sx, sy, r, a0, a0 + 0.9);
      ctx.stroke();
      bCtx.beginPath();
      bCtx.arc(sx, sy, r, a0, a0 + 0.9);
      bCtx.stroke();
    }

    // Center red line & NHL blue zone lines
    ctx.fillStyle = 'rgba(220, 38, 62, 0.86)';
    ctx.fillRect(w * 0.5 - 7, 0, 14, h);
    ctx.fillStyle = 'rgba(34, 114, 240, 0.82)';
    ctx.fillRect(w * 0.34 - 6, 0, 12, h);
    ctx.fillRect(w * 0.66 - 6, 0, 12, h);

    // Center ice emblem & face-off circles
    ctx.strokeStyle = 'rgba(34, 114, 240, 0.85)';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(w * 0.5, h * 0.5, 76, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(34, 114, 240, 0.14)';
    ctx.fill();

    ctx.fillStyle = 'rgba(220, 38, 62, 0.9)';
    ctx.beginPath();
    ctx.arc(w * 0.5, h * 0.5, 11, 0, Math.PI * 2);
    ctx.fill();

    for (const fx of [w * 0.21, w * 0.79]) {
      for (const fy of [h * 0.27, h * 0.73]) {
        ctx.strokeStyle = 'rgba(220, 38, 62, 0.75)';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(fx, fy, 52, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = 'rgba(220, 38, 62, 0.85)';
        ctx.beginPath();
        ctx.arc(fx, fy, 7, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Left (Red) & Right (Blue) goal crease semicircles & goal lines
    ctx.fillStyle = 'rgba(255, 71, 87, 0.28)';
    ctx.strokeStyle = 'rgba(220, 38, 62, 0.88)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(36, h * 0.5, 82, -Math.PI / 2, Math.PI / 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = 'rgba(46, 134, 255, 0.28)';
    ctx.strokeStyle = 'rgba(34, 114, 240, 0.88)';
    ctx.beginPath();
    ctx.arc(w - 36, h * 0.5, 82, Math.PI / 2, (Math.PI * 3) / 2);
    ctx.fill();
    ctx.stroke();

    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    const bumpMap = new THREE.CanvasTexture(bumpCanvas);
    return { map: this.trackTexture(map), bumpMap: this.trackTexture(bumpMap) };
  }

  private createGodRayShaderMaterial(colorHex: number, opacity: number): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([
        THREE.UniformsLib.fog,
        {
          uTime: { value: 0 },
          uColor: { value: new THREE.Color(colorHex) },
          uOpacity: { value: opacity },
        },
      ]),
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: true,
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vNormalView;
        varying vec3 vViewDir;
        #include <fog_pars_vertex>

        void main() {
          vUv = uv;
          vNormalView = normalize(normalMatrix * normal);
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          vViewDir = normalize(-mvPosition.xyz);
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform vec3 uColor;
        uniform float uOpacity;
        varying vec2 vUv;
        varying vec3 vNormalView;
        varying vec3 vViewDir;
        #include <fog_pars_fragment>

        void main() {
          float ndotv = abs(dot(normalize(vNormalView), normalize(vViewDir)));
          float edgeFade = pow(max(ndotv, 0.0001), 1.65);
          float vertFade = smoothstep(0.0, 0.28, vUv.y) * (1.0 - smoothstep(0.45, 1.0, vUv.y));
          float rays = 0.78 + 0.22 * sin(vUv.x * 25.1327 + uTime * 0.45 + vUv.y * 2.0);
          float alpha = clamp(edgeFade * vertFade * rays * uOpacity, 0.0, 0.45);
          gl_FragColor = vec4(uColor, alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }
      `,
    });
  }

  private addGodRayShaft(opts: {
    x: number;
    y: number;
    z: number;
    topR: number;
    botR: number;
    height: number;
    rotX?: number;
    rotY?: number;
    rotZ?: number;
    color: number;
    opacity: number;
  }): void {
    const geo = new THREE.CylinderGeometry(opts.topR, opts.botR, opts.height, 20, 1, true);
    const mat = this.createGodRayShaderMaterial(opts.color, opts.opacity);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(opts.x, opts.y, opts.z);
    mesh.rotation.set(opts.rotX ?? 0, opts.rotY ?? 0, opts.rotZ ?? 0);
    mesh.renderOrder = 3;
    mesh.visible = this.lightingQuality !== 'smooth';
    this.root.add(mesh);
    this.godRayMeshes.push(mesh);
    this.godRayShaders.push(mat);
  }

  private spawnOceanLife(waterY: number, radiusX: number, radiusZ: number): void {
    // 1) Circling Shark Fin slicing through the ocean waves
    const sharkGroup = new THREE.Group();
    const sharkMat = new THREE.MeshStandardMaterial({ color: 0x2f3e4e, roughness: 0.35, metalness: 0.18 });
    const dorsalFin = new THREE.Mesh(new THREE.ConeGeometry(0.42, 1.25, 4), sharkMat);
    dorsalFin.scale.set(0.32, 1.0, 1.15);
    dorsalFin.rotation.x = -0.28;
    dorsalFin.position.y = 0.25;
    const tailTip = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.72, 4), sharkMat);
    tailTip.scale.set(0.28, 1.0, 0.85);
    tailTip.rotation.x = -0.35;
    tailTip.position.set(0, 0.08, -1.35);
    sharkGroup.add(dorsalFin, tailTip);
    this.root.add(sharkGroup);
    this.bgSharks.push({
      group: sharkGroup,
      radiusX,
      radiusZ,
      speed: 0.32,
      phase: 0.6,
      waterBaseY: waterY,
    });

    // 2) Gliding 3D Seagulls wheeling overhead
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.7 });
    const wingMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.65 });
    const beakMat = new THREE.MeshStandardMaterial({ color: 0xffa938, roughness: 0.5 });
    const bodyGeo = new THREE.ConeGeometry(0.16, 0.68, 6);
    const wingGeo = new THREE.BoxGeometry(0.68, 0.04, 0.24);
    const beakGeo = new THREE.ConeGeometry(0.06, 0.22, 5);

    for (let i = 0; i < 4; i++) {
      const bg = new THREE.Group();
      const body = new THREE.Mesh(bodyGeo, bodyMat);
      body.rotation.x = Math.PI / 2;
      const beak = new THREE.Mesh(beakGeo, beakMat);
      beak.rotation.x = Math.PI / 2;
      beak.position.z = 0.42;

      const wingLeft = new THREE.Mesh(wingGeo, wingMat);
      wingLeft.position.set(0.34, 0.02, 0);
      const wingRight = new THREE.Mesh(wingGeo, wingMat);
      wingRight.position.set(-0.34, 0.02, 0);

      bg.add(body, beak, wingLeft, wingRight);
      this.root.add(bg);
      this.bgBirds.push({
        group: bg,
        wingLeft,
        wingRight,
        radius: 14.5 + i * 2.8,
        height: 8.8 + (i % 2) * 2.2,
        speed: 0.36 + i * 0.04,
        phase: i * 1.57,
      });
    }
  }

  private createWaterfallShaderMaterial(isChocolate: boolean): THREE.ShaderMaterial {
    const mat = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([
        THREE.UniformsLib.fog,
        {
          uTime: { value: 0 },
          uIsChocolate: { value: isChocolate ? 1.0 : 0.0 },
        },
      ]),
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: true,
      vertexShader: `
        varying vec2 vUv;
        #include <fog_pars_vertex>

        void main() {
          vUv = uv;
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uIsChocolate;
        varying vec2 vUv;
        #include <fog_pars_fragment>

        float wfHash(vec2 p) {
          p = fract(p * vec2(127.1, 311.7));
          p += dot(p, p + 19.19);
          return fract(p.x * p.y);
        }

        float wfNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(wfHash(i), wfHash(i + vec2(1.0, 0.0)), u.x),
            mix(wfHash(i + vec2(0.0, 1.0)), wfHash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }

        void main() {
          float speed = uIsChocolate > 0.5 ? 1.15 : 1.75;
          vec2 flowUv = vec2(vUv.x * 3.4, vUv.y * 5.2 + uTime * speed);
          float n1 = wfNoise(flowUv);
          float n2 = wfNoise(flowUv * 2.3 + vec2(n1 * 1.1, uTime * 0.8));
          float streak = clamp(n1 * 0.52 + n2 * 0.48, 0.0, 1.0);

          float bankFade = smoothstep(0.0, 0.16, vUv.x) * smoothstep(1.0, 0.84, vUv.x);
          float endsFade = smoothstep(0.0, 0.12, vUv.y) * smoothstep(1.0, 0.88, vUv.y);

          vec3 col;
          if (uIsChocolate > 0.5) {
            vec3 darkCocoa = vec3(0.05, 0.014, 0.006);
            vec3 silkyMilk = vec3(0.26, 0.075, 0.022);
            vec3 caramel = vec3(0.78, 0.44, 0.18);
            col = mix(darkCocoa, silkyMilk, smoothstep(0.2, 0.78, streak));
            col = mix(col, caramel, smoothstep(0.72, 0.96, streak) * 0.7);
          } else {
            vec3 basalt = vec3(0.045, 0.006, 0.003);
            vec3 magma = vec3(0.90, 0.10, 0.005);
            vec3 brightHot = vec3(1.15, 0.56, 0.06);
            col = mix(basalt, magma, smoothstep(0.24, 0.76, streak));
            col = mix(col, brightHot, smoothstep(0.74, 0.98, streak));
          }

          float alpha = clamp(bankFade * endsFade * 0.94, 0.0, 0.96);
          gl_FragColor = vec4(col, alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }
      `,
    });
    this.waterfallShaders.push(mat);
    return mat;
  }

  private createPolarJetShaderMaterial(): THREE.ShaderMaterial {
    const mat = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([
        THREE.UniformsLib.fog,
        {
          uTime: { value: 0 },
          uAlert: { value: 0 },
        },
      ]),
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: true,
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vNormalView;
        varying vec3 vViewDir;
        #include <fog_pars_vertex>

        void main() {
          vUv = uv;
          vNormalView = normalize(normalMatrix * normal);
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          vViewDir = normalize(-mvPosition.xyz);
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uAlert;
        varying vec2 vUv;
        varying vec3 vNormalView;
        varying vec3 vViewDir;
        #include <fog_pars_fragment>

        void main() {
          float ndotv = abs(dot(normalize(vNormalView), normalize(vViewDir)));
          float edgeFade = pow(max(ndotv, 0.0001), 1.85);
          float lenFade = smoothstep(0.0, 0.1, vUv.y) * (1.0 - smoothstep(0.25, 1.0, vUv.y));
          float speed = 5.5 + uAlert * 7.5;
          float wave = 0.55 + 0.45 * sin(vUv.y * 26.0 - uTime * speed + sin(vUv.x * 12.566) * 1.4);

          vec3 col = mix(vec3(0.045, 0.68, 1.0), vec3(0.65, 0.08, 1.0), clamp(vUv.y * 0.75 + uAlert * 0.25, 0.0, 1.0));
          float intensity = 0.22 + uAlert * 0.26;
          float alpha = clamp(edgeFade * lenFade * wave * intensity, 0.0, 0.48);
          gl_FragColor = vec4(col, alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }
      `,
    });
    this.polarJetShaders.push(mat);
    return mat;
  }

  private addCelebrationPyro(x: number, y: number, z: number, scale = 1): void {
    const group = new THREE.Group();
    group.position.set(x, y, z);

    const nozzle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28 * scale, 0.38 * scale, 0.45 * scale, 10),
      new THREE.MeshStandardMaterial({ color: 0x222938, roughness: 0.4, metalness: 0.75 })
    );
    nozzle.position.y = 0.22 * scale;
    group.add(nozzle);

    const outerMat = new THREE.MeshBasicMaterial({
      color: 0xff8c1a,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xfff0b3,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const outer = new THREE.Mesh(new THREE.ConeGeometry(0.65 * scale, 4.6 * scale, 10, 1, true), outerMat);
    outer.position.y = 2.4 * scale;
    outer.visible = false;
    const core = new THREE.Mesh(new THREE.ConeGeometry(0.32 * scale, 3.2 * scale, 8), coreMat);
    core.position.y = 1.75 * scale;
    core.visible = false;

    group.add(outer, core);
    this.root.add(group);
    this.celebrationPyros.push({
      group,
      core,
      outer,
      coreMat,
      outerMat,
      phase: (Math.abs(x) + Math.abs(z)) * 0.23,
    });
  }

  private updateBackgroundProps(hazard: HazardSnapshot | null, dt: number, time: number): void {
    const activeWaterY =
      this.currentMap === 'submarine' && this.subWaterPlane ? this.subWaterPlane.position.y : null;

    for (const s of this.bgSharks) {
      const theta = time * s.speed + s.phase;
      const x = Math.cos(theta) * s.radiusX;
      const z = Math.sin(theta) * s.radiusZ;
      const vx = -Math.sin(theta) * s.radiusX;
      const vz = Math.cos(theta) * s.radiusZ;
      const baseY = activeWaterY ?? s.waterBaseY;
      s.group.position.set(x, baseY + Math.sin(time * 2.8 + s.phase) * 0.08, z);
      s.group.rotation.y = Math.atan2(vx, vz);
      s.group.rotation.z = Math.sin(time * 2.1 + s.phase) * 0.08;
    }

    for (const b of this.bgBirds) {
      const theta = time * b.speed + b.phase;
      const x = Math.cos(theta) * b.radius;
      const z = Math.sin(theta) * (b.radius * 0.72);
      const vx = -Math.sin(theta) * b.radius;
      const vz = Math.cos(theta) * (b.radius * 0.72);
      b.group.position.set(x, b.height + Math.sin(time * 1.8 + b.phase) * 0.65, z);
      b.group.rotation.y = Math.atan2(vx, vz);
      b.group.rotation.z = 0.14;
      const flap = Math.sin(time * 6.5 + b.phase * 2.0) * 0.42;
      b.wingLeft.rotation.z = flap;
      b.wingRight.rotation.z = -flap;
    }

    for (const a of this.bgAsteroids) {
      const theta = time * a.speed + a.phase;
      a.mesh.position.set(
        Math.cos(theta) * a.orbitRadius,
        a.orbitY + Math.sin(time * 0.9 + a.phase) * 0.6,
        Math.sin(theta) * a.orbitRadius
      );
      a.mesh.rotation.x += a.spinX * dt;
      a.mesh.rotation.y += a.spinY * dt;
    }

    for (const lan of this.hotpotLanterns) {
      lan.group.rotation.z = Math.sin(time * 1.65 + lan.phase) * 0.09;
      lan.group.rotation.x = Math.cos(time * 1.25 + lan.phase) * 0.05;
    }

    for (const sp of this.megaSpinners) {
      sp.obj.rotation[sp.axis] += sp.speed * dt;
    }

    for (const heli of this.subHelis) {
      const theta = time * heli.speed + heli.phase;
      const hx = Math.cos(theta) * heli.radiusX;
      const hz = Math.sin(theta) * heli.radiusZ;
      const vx = -Math.sin(theta) * heli.radiusX;
      const vz = Math.cos(theta) * heli.radiusZ;
      heli.group.position.set(hx, heli.height + Math.sin(time * 1.8 + heli.phase) * 0.85, hz);
      heli.group.rotation.y = Math.atan2(vx, vz);
      heli.group.rotation.x = 0.12;
      heli.mainRotor.rotation.y += dt * 28;
      heli.tailRotor.rotation.x += dt * 36;
    }

    if (this.subLighthouseSweep) {
      this.subLighthouseSweep.rotation.y = time * 0.65;
    }

    for (const jet of this.skyEscortJets) {
      const t = time * 0.72 + jet.phase;
      jet.group.position.set(
        jet.side * (24 + Math.sin(t) * 3.8),
        3.2 + Math.cos(t * 1.4) * 1.6,
        -14.0 + Math.sin(t * 0.85) * 4.5
      );
      jet.group.rotation.z = -jet.side * 0.16 + Math.cos(t) * 0.14;
      jet.group.rotation.x = Math.sin(t * 1.4) * 0.08;
      jet.flameMat.opacity = 0.65 + 0.3 * Math.sin(time * 28 + jet.phase);
    }

    if (this.stadiumBlimp) {
      const b = this.stadiumBlimp;
      const theta = time * b.speed + b.phase;
      const bx = Math.cos(theta) * b.radiusX;
      const bz = Math.sin(theta) * b.radiusZ;
      const vx = -Math.sin(theta) * b.radiusX;
      const vz = Math.cos(theta) * b.radiusZ;
      b.group.position.set(bx, b.height + Math.sin(time * 0.9) * 0.75, bz);
      b.group.rotation.y = Math.atan2(vx, vz);
    }

    if (this.pirateEnemyShip) {
      const ship = this.pirateEnemyShip;
      const gx = Math.sin(time * 0.12) * 38;
      const dir = Math.cos(time * 0.12) >= 0 ? 1 : -1;
      ship.group.position.set(gx, -2.35 + Math.sin(time * 1.3) * 0.18, ship.baseZ);
      ship.group.rotation.y = dir > 0 ? Math.PI / 2 : -Math.PI / 2;
      ship.group.rotation.z = Math.sin(time * 1.6) * 0.045;

      // Periodic distant broadside cannon flash & billowing gunpowder smoke
      const cycle = time % 5.5;
      if (cycle < 0.28) {
        ship.flashMesh.visible = true;
        ship.flashMesh.scale.setScalar(1.0 + (cycle / 0.28) * 1.4);
      } else {
        ship.flashMesh.visible = false;
      }
      if (cycle < 2.2) {
        const p = cycle / 2.2;
        ship.smokeMesh.visible = true;
        ship.smokeMesh.position.set(0, 1.4 + p * 3.8, 3.2 + p * 6.5);
        ship.smokeMesh.scale.setScalar(0.8 + p * 2.8);
        ship.smokeMat.opacity = (1 - p) * 0.55;
      } else {
        ship.smokeMesh.visible = false;
      }
    }

    for (const bal of this.candyBalloons) {
      bal.group.position.set(
        bal.baseX + Math.sin(time * bal.speed + bal.phase) * bal.driftAmpX,
        bal.baseY + Math.cos(time * bal.speed * 1.3 + bal.phase) * bal.bobAmpY,
        bal.baseZ + Math.sin(time * bal.speed * 0.6 + bal.phase) * 2.2
      );
      bal.group.rotation.y = Math.sin(time * 0.35 + bal.phase) * 0.25;
    }

    for (let i = 0; i < this.iceRinkSearchlights.length; i++) {
      const sl = this.iceRinkSearchlights[i];
      sl.rotation.y = Math.sin(time * 0.75 + i * 2.1) * 0.65;
      sl.rotation.z = (i % 2 === 0 ? -0.35 : 0.35) + Math.cos(time * 1.1 + i) * 0.14;
    }

    const goalTimer =
      hazard?.map === 'stadium' || hazard?.map === 'ice_rink' ? hazard.goalFlashTimer : 0;
    const activeCelebrate = this.celebrationTimer > 0 || goalTimer > 0;

    for (const pyro of this.celebrationPyros) {
      if (activeCelebrate) {
        const strength =
          this.celebrationTimer > 0 ? Math.min(1, this.celebrationTimer / 0.6) : Math.min(1, goalTimer / 0.5);
        const flicker = 0.72 + 0.28 * Math.sin(time * 26.0 + pyro.phase);
        const hScale = (0.8 + flicker * 0.65) * strength;
        pyro.outer.visible = true;
        pyro.core.visible = true;
        pyro.outer.scale.set(1, hScale, 1);
        pyro.core.scale.set(1, hScale * 1.05, 1);
        pyro.outerMat.color.setHex(this.celebrationColor);
        pyro.outerMat.opacity = 0.65 * strength;
        pyro.coreMat.opacity = 0.85 * strength;
      } else {
        pyro.outer.visible = false;
        pyro.core.visible = false;
      }
    }

    for (const st of this.stadiumStrobes) {
      if (activeCelebrate) {
        const pop = Math.max(0, Math.sin(time * 24.0 + st.phase));
        st.mesh.visible = true;
        st.mesh.scale.setScalar(1.0 + pop * 1.35);
        st.mat.opacity = 0.22 + pop * 0.58;
      } else {
        st.mesh.visible = false;
      }
    }
    for (const st of this.iceRinkStrobes) {
      if (activeCelebrate) {
        const pop = Math.max(0, Math.sin(time * 24.0 + st.phase));
        st.mesh.visible = true;
        st.mesh.scale.setScalar(1.0 + pop * 1.35);
        st.mat.opacity = 0.22 + pop * 0.58;
      } else {
        st.mesh.visible = false;
      }
    }

    if (this.currentMap === 'candy_factory') {
      for (const cl of this.clouds) {
        cl.group.position.x += cl.speed * dt;
        if (cl.group.position.x > cl.span) {
          cl.group.position.x = -cl.span;
        }
      }
    }
  }

  // =========================================================================
  // MAP 1: SUBMARINE (Locked 21.0 x 8.6 hull + 4.0 x 5.2 bow & stern)
  // =========================================================================
  private buildSubmarine(): void {
    const { map: deckTex, bumpMap: deckBumpTex } = this.createSteelDeckTextures();
    const chevronTex = this.createHazardChevronTexture();
    const markTex = this.createDeckMarkTexture('FB-07');
    const hatchStencilTex = this.createHatchStencilTexture();
    const grateTex = this.createDrainGrateTexture();

    const navyMat = makePbrMaterial('rivetedNavalSteel', { color: 0x223e5b, repeatX: 4, repeatY: 2, roughness: 0.44, metalness: 0.42 });
    const darkHullMat = makePbrMaterial('rivetedNavalSteel', { color: 0x16293d, repeatX: 4, repeatY: 2, roughness: 0.42, metalness: 0.48 });
    const deckMat = makePbrMaterial('rivetedNavalSteel', {
      map: deckTex,
      bumpMap: deckBumpTex,
      bumpScale: 0.032,
      repeatX: 4,
      repeatY: 2,
      roughness: 0.48,
      metalness: 0.34,
    });
    const chevronMat = new THREE.MeshStandardMaterial({ map: chevronTex, roughness: 0.52, metalness: 0.14 });
    const yellowMat = new THREE.MeshStandardMaterial({ color: 0xf9c23c, roughness: 0.44, metalness: 0.2 });
    const darkIronMat = makePbrMaterial('rivetedNavalSteel', { color: 0x1b2632, roughness: 0.46, metalness: 0.52 });
    const pipeSteelMat = makePbrMaterial('brushedSciFiCarbon', { color: 0x456684, roughness: 0.32, metalness: 0.65 });
    const valveRedMat = new THREE.MeshStandardMaterial({ color: 0xe63946, roughness: 0.36, metalness: 0.28 });
    const ropeMat = makePbrMaterial('stitchedLeather', { color: 0xd6b57e, roughness: 0.88, metalness: 0 });
    const brassMat = makePbrMaterial('brushedGoldMetal', { roughness: 0.24, metalness: 0.84 });
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0x8deff2,
      emissive: 0x2ec4b6,
      emissiveIntensity: 0.52,
      roughness: 0.12,
      metalness: 0.18,
    });
    const cabinGlowMat = new THREE.MeshStandardMaterial({
      color: 0xffd584,
      emissive: 0xff9f1c,
      emissiveIntensity: 1.2,
      roughness: 0.25,
    });
    const consoleScreenMat = new THREE.MeshStandardMaterial({
      color: 0x64f5d6,
      emissive: 0x17d8b5,
      emissiveIntensity: 1.4,
      roughness: 0.2,
    });
    const grateMat = new THREE.MeshStandardMaterial({ map: grateTex, roughness: 0.5, metalness: 0.45 });

    // Main Hull Deck: Box (21.0 x 1.2 x 8.6) at (0, -0.6, 0) (top y = 0)
    const hull = new THREE.Mesh(new THREE.BoxGeometry(21.0, 1.2, 8.6), deckMat);
    hull.position.set(0, -0.6, 0);
    hull.receiveShadow = true;
    hull.castShadow = true;
    this.root.add(hull);
    this.floorMeshes.push(hull);

    // FB-07 & Circular Escape Hatch Deck Stencils (y = 0.004)
    const markMat = new THREE.MeshBasicMaterial({ map: markTex, transparent: true, depthWrite: false });
    const hatchStencilMat = new THREE.MeshBasicMaterial({
      map: hatchStencilTex,
      transparent: true,
      depthWrite: false,
    });
    const decalGeo = new THREE.PlaneGeometry(2.8, 1.4);
    const hatchStencilGeo = new THREE.PlaneGeometry(1.85, 1.85);
    for (const side of [-1, 1]) {
      const decal = new THREE.Mesh(decalGeo, markMat);
      decal.rotation.x = -Math.PI / 2;
      decal.position.set(side * 8.4, 0.004, 0);
      this.root.add(decal);

      const hStencil = new THREE.Mesh(hatchStencilGeo, hatchStencilMat);
      hStencil.rotation.x = -Math.PI / 2;
      hStencil.position.set(side * 5.8, 0.004, 0);
      this.root.add(hStencil);
    }

    // Flush low-profile (<= 0.035m) circular escape hatches & cargo hatches
    const hatchRimGeo = new THREE.CylinderGeometry(0.7, 0.74, 0.014, 20);
    const hatchLidGeo = new THREE.CylinderGeometry(0.58, 0.62, 0.01, 18);
    const hatchWheelGeo = new THREE.TorusGeometry(0.18, 0.012, 6, 12);
    for (const hx of [-5.8, 5.8]) {
      const rim = new THREE.Mesh(hatchRimGeo, darkIronMat);
      rim.position.set(hx, 0.007, 0);
      rim.receiveShadow = true;
      this.root.add(rim);

      const lid = new THREE.Mesh(hatchLidGeo, navyMat);
      lid.position.set(hx, 0.019, 0);
      lid.receiveShadow = true;
      this.root.add(lid);

      const wheel = new THREE.Mesh(hatchWheelGeo, brassMat);
      wheel.rotation.x = Math.PI / 2;
      wheel.position.set(hx, 0.025, 0);
      this.root.add(wheel);
    }

    // Flush rectangular cargo hatches & drainage grates (<= 0.025m)
    const cargoLidGeo = new THREE.BoxGeometry(1.65, 0.022, 1.15);
    const cargoTrimGeo = new THREE.BoxGeometry(1.75, 0.014, 1.25);
    const grateGeo = new THREE.BoxGeometry(1.4, 0.018, 0.75);
    for (const side of [-1, 1]) {
      const cTrim = new THREE.Mesh(cargoTrimGeo, darkIronMat);
      cTrim.position.set(side * 7.2, 0.007, -side * 2.1);
      this.root.add(cTrim);
      const cLid = new THREE.Mesh(cargoLidGeo, navyMat);
      cLid.position.set(side * 7.2, 0.014, -side * 2.1);
      cLid.receiveShadow = true;
      this.root.add(cLid);

      for (const gx of [-6.4, 6.4]) {
        const grate = new THREE.Mesh(grateGeo, grateMat);
        grate.position.set(gx, 0.009, side * 2.9);
        grate.receiveShadow = true;
        this.root.add(grate);
      }
    }

    // Beveled gunwale coamings along main deck port/starboard sides (y <= 0.04)
    const coamingGeo = new THREE.BoxGeometry(20.6, 0.036, 0.24);
    const coamingBevelGeo = new THREE.CylinderGeometry(0.024, 0.024, 20.6, 6);
    const curbGeo = new THREE.BoxGeometry(20.4, 0.016, 0.16);
    for (const side of [-1, 1]) {
      const coaming = new THREE.Mesh(coamingGeo, darkHullMat);
      coaming.position.set(0, 0.018, side * 4.18);
      coaming.receiveShadow = true;
      this.root.add(coaming);

      const bevelLip = new THREE.Mesh(coamingBevelGeo, navyMat);
      bevelLip.rotation.z = Math.PI / 2;
      bevelLip.position.set(0, 0.028, side * 4.08);
      this.root.add(bevelLip);

      const curb = new THREE.Mesh(curbGeo, chevronMat);
      curb.position.set(0, 0.032, side * 4.18);
      curb.receiveShadow = true;
      this.root.add(curb);
    }

    // Deck pipes & red/brass valves tucked safely along tower skirt & coaming perimeter
    const pipeGeo = new THREE.CylinderGeometry(0.065, 0.065, 3.8, 10);
    const flangeGeo = new THREE.CylinderGeometry(0.095, 0.095, 0.06, 10);
    const valveWheelGeo = new THREE.TorusGeometry(0.11, 0.022, 6, 12);
    for (const side of [-1, 1]) {
      const deckPipe = new THREE.Mesh(pipeGeo, pipeSteelMat);
      deckPipe.rotation.z = Math.PI / 2;
      deckPipe.position.set(0, 0.075, side * 1.76);
      this.root.add(deckPipe);

      for (const fx of [-1.4, 0, 1.4]) {
        const flange = new THREE.Mesh(flangeGeo, brassMat);
        flange.rotation.z = Math.PI / 2;
        flange.position.set(fx, 0.075, side * 1.76);
        this.root.add(flange);
      }

      const valve = new THREE.Mesh(valveWheelGeo, valveRedMat);
      valve.position.set(0.65, 0.2, side * 1.82);
      this.root.add(valve);
    }

    // Cast-iron bollards with mooring rope loops along outer perimeter (|z| >= 4.18)
    const bollardGeo = new THREE.CylinderGeometry(0.11, 0.14, 0.24, 10);
    const bollardCapGeo = new THREE.CylinderGeometry(0.15, 0.13, 0.05, 10);
    const ropeLoopGeo = new THREE.TorusGeometry(0.13, 0.032, 6, 12);
    const buoyGeo = new THREE.TorusGeometry(0.36, 0.1, 8, 16);
    const lifeRingMat = new THREE.MeshStandardMaterial({ color: 0xff595e, roughness: 0.58 });

    for (const side of [-1, 1]) {
      for (const bx of [-8.8, -5.0, 0, 5.0, 8.8]) {
        const bollard = new THREE.Mesh(bollardGeo, darkIronMat);
        bollard.position.set(bx, 0.12, side * 4.18);
        bollard.castShadow = true;
        this.root.add(bollard);

        const cap = new THREE.Mesh(bollardCapGeo, darkIronMat);
        cap.position.set(bx, 0.25, side * 4.18);
        this.root.add(cap);

        const rope = new THREE.Mesh(ropeLoopGeo, ropeMat);
        rope.rotation.x = Math.PI / 2;
        rope.position.set(bx, 0.09, side * 4.18);
        this.root.add(rope);
      }

      for (const lx of [-6.6, 6.6]) {
        const ring = new THREE.Mesh(buoyGeo, lifeRingMat);
        ring.position.set(lx, -0.52, side * 4.35);
        this.root.add(ring);
      }
    }

    // Curved lower hull strictly below y = -0.06
    const belly = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 3.6, 20.8, 20), darkHullMat);
    belly.rotation.z = Math.PI / 2;
    belly.scale.set(0.25, 1, 1);
    belly.position.set(0, -1.2, 0);
    this.root.add(belly);

    // Bow & Stern Boxes at y = -0.508 (top = -0.008)
    const bow = new THREE.Mesh(new THREE.BoxGeometry(4.0, 1.0, 5.2), navyMat);
    bow.position.set(12.0, -0.508, 0);
    bow.receiveShadow = true;
    bow.castShadow = true;
    this.root.add(bow);
    this.floorMeshes.push(bow);

    const stern = new THREE.Mesh(new THREE.BoxGeometry(4.0, 1.0, 5.2), navyMat);
    stern.position.set(-12.0, -0.508, 0);
    stern.receiveShadow = true;
    stern.castShadow = true;
    this.root.add(stern);
    this.floorMeshes.push(stern);

    const endTrimGeo = new THREE.BoxGeometry(3.8, 0.016, 0.18);
    for (const ex of [-12.0, 12.0]) {
      for (const side of [-1, 1]) {
        const trim = new THREE.Mesh(endTrimGeo, yellowMat);
        trim.position.set(ex, 0.0, side * 2.48);
        trim.receiveShadow = true;
        this.root.add(trim);
      }
    }

    // Bow lower hull, nose cone & streamlined bow diving hydroplanes (y <= -0.08)
    const bowLowerHull = new THREE.Mesh(new THREE.CylinderGeometry(2.55, 2.2, 4.0, 16), darkHullMat);
    bowLowerHull.rotation.z = Math.PI / 2;
    bowLowerHull.scale.set(0.35, 1, 1);
    bowLowerHull.position.set(12.0, -1.0, 0);
    this.root.add(bowLowerHull);

    const bowNose = new THREE.Mesh(new THREE.SphereGeometry(2.52, 18, 14), darkHullMat);
    bowNose.scale.set(1.15, 0.21, 1.0);
    bowNose.position.set(13.9, -0.64, 0);
    bowNose.castShadow = true;
    this.root.add(bowNose);

    const bowNoseCap = new THREE.Mesh(new THREE.SphereGeometry(1.15, 14, 10), yellowMat);
    bowNoseCap.scale.set(1.2, 0.32, 0.9);
    bowNoseCap.position.set(15.65, -0.78, 0);
    this.root.add(bowNoseCap);

    // Streamlined sculpted airfoil bow hydroplanes with actuator mounts
    const hydroplaneGeo = new THREE.CylinderGeometry(0.18, 0.08, 2.05, 10);
    for (const side of [-1, 1]) {
      const finRoot = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.22, 0.45), darkHullMat);
      finRoot.position.set(12.4, -0.76, side * 2.65);
      this.root.add(finRoot);

      const fin = new THREE.Mesh(hydroplaneGeo, navyMat);
      fin.rotation.x = side * Math.PI / 2;
      fin.scale.set(3.2, 1, 0.48);
      fin.position.set(12.28, -0.76, side * 3.48);
      fin.rotation.y = side * -0.22;
      this.root.add(fin);

      const finTip = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.14, 0.18), yellowMat);
      finTip.position.set(12.06, -0.76, side * 4.44);
      finTip.rotation.y = side * -0.22;
      this.root.add(finTip);
    }

    // Stern lower hull, tapered cone, rudder & propeller
    const sternLowerHull = new THREE.Mesh(new THREE.CylinderGeometry(2.55, 2.1, 4.0, 16), darkHullMat);
    sternLowerHull.rotation.z = Math.PI / 2;
    sternLowerHull.scale.set(0.35, 1, 1);
    sternLowerHull.position.set(-12.0, -1.0, 0);
    this.root.add(sternLowerHull);

    const sternCone = new THREE.Mesh(new THREE.ConeGeometry(2.35, 3.0, 16), darkHullMat);
    sternCone.rotation.z = Math.PI / 2;
    sternCone.scale.set(0.24, 1, 1.04);
    sternCone.position.set(-14.3, -0.68, 0);
    this.root.add(sternCone);

    const sternRudder = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.9, 0.14), navyMat);
    sternRudder.position.set(-14.8, -0.72, 0);
    this.root.add(sternRudder);
    for (const side of [-1, 1]) {
      const sternFin = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.14, 1.45), navyMat);
      sternFin.position.set(-14.6, -0.74, side * 1.45);
      this.root.add(sternFin);
    }

    const propGroup = new THREE.Group();
    propGroup.position.set(-15.6, -0.72, 0);
    const propHub = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.55, 12), brassMat);
    propHub.rotation.z = Math.PI / 2;
    propHub.position.x = -0.18;
    propGroup.add(propHub);
    const propBladeGeo = new THREE.BoxGeometry(0.1, 1.25, 0.36);
    for (let i = 0; i < 4; i++) {
      const blade = new THREE.Mesh(propBladeGeo, brassMat);
      blade.rotation.x = (i * Math.PI) / 4;
      blade.rotation.y = 0.25;
      propGroup.add(blade);
    }
    this.root.add(propGroup);
    this.subPropeller = propGroup;

    for (let w = 0; w < 2; w++) {
      const wakeMesh = new THREE.Mesh(
        new THREE.RingGeometry(0.65, 1.55, 22),
        new THREE.MeshBasicMaterial({
          color: 0xffffff,
          transparent: true,
          opacity: 0.45,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      wakeMesh.rotation.x = -Math.PI / 2;
      wakeMesh.position.set(-16.2 - w * 1.1, -1.12, 0);
      this.root.add(wakeMesh);
      this.subWakeRings.push(wakeMesh);
    }

    // Central Conning Tower: Box (4.4 x 2.9 x 3.4) at (0, 1.45, 0) (top y = 2.9)
    const tower = new THREE.Mesh(new THREE.BoxGeometry(4.4, 2.9, 3.4), navyMat);
    tower.position.set(0, 1.45, 0);
    tower.castShadow = true;
    tower.receiveShadow = true;
    this.root.add(tower);
    this.floorMeshes.push(tower);

    const towerBand = new THREE.Mesh(new THREE.BoxGeometry(4.46, 0.48, 3.46), yellowMat);
    towerBand.position.set(0, 1.72, 0);
    this.root.add(towerBand);

    // Glowing Conning Bridge Interior + Console Screens + Framed Visor Windows
    const bridgeRecess = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.6, 2.65), darkHullMat);
    bridgeRecess.position.set(2.12, 2.38, 0);
    this.root.add(bridgeRecess);

    const bridgeBacking = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.52, 2.45), cabinGlowMat);
    bridgeBacking.position.set(2.18, 2.38, 0);
    this.root.add(bridgeBacking);

    for (const sz of [-0.65, 0, 0.65]) {
      const screen = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.22, 0.36), consoleScreenMat);
      screen.position.set(2.22, 2.32, sz);
      this.root.add(screen);
    }

    const bridgeVisor = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.1, 2.8), darkHullMat);
    bridgeVisor.position.set(2.28, 2.67, 0);
    bridgeVisor.rotation.z = -0.18;
    this.root.add(bridgeVisor);

    const frontPaneGeo = new THREE.BoxGeometry(0.06, 0.46, 0.68);
    for (const pz of [-0.82, 0, 0.82]) {
      const pane = new THREE.Mesh(frontPaneGeo, glassMat);
      pane.position.set(2.25, 2.38, pz);
      pane.rotation.z = -0.16;
      this.root.add(pane);
    }

    // Side cabin portholes & glowing bridge strip + port/starboard nav lights
    const portholeFrameGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.1, 14);
    const portholeGlassGeo = new THREE.CylinderGeometry(0.23, 0.23, 0.12, 12);
    const sideCabinWinGeo = new THREE.BoxGeometry(1.15, 0.38, 0.08);
    for (const side of [-1, 1]) {
      const cabinGlow = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.3, 0.06), cabinGlowMat);
      cabinGlow.position.set(0.95, 2.38, side * 1.69);
      this.root.add(cabinGlow);

      const sideWin = new THREE.Mesh(sideCabinWinGeo, glassMat);
      sideWin.position.set(0.95, 2.38, side * 1.72);
      this.root.add(sideWin);

      for (const px of [-1.2, 0, 1.2]) {
        const frame = new THREE.Mesh(portholeFrameGeo, brassMat);
        frame.rotation.x = Math.PI / 2;
        frame.position.set(px, 1.72, side * 1.74);
        this.root.add(frame);

        const glass = new THREE.Mesh(portholeGlassGeo, glassMat);
        glass.rotation.x = Math.PI / 2;
        glass.position.set(px, 1.72, side * 1.75);
        this.root.add(glass);

        // Riveted brass bolt studs around porthole collar & rain visor brow
        for (let b = 0; b < 6; b++) {
          const ba = (b / 6) * Math.PI * 2;
          const stud = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.04, 6), brassMat);
          stud.rotation.x = Math.PI / 2;
          stud.position.set(px + Math.cos(ba) * 0.275, 1.72 + Math.sin(ba) * 0.275, side * 1.785);
          this.root.add(stud);
        }
        const brow = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.026, 6, 12, Math.PI), darkHullMat);
        brow.position.set(px, 1.74, side * 1.77);
        this.root.add(brow);
      }

      const navColor = side < 0 ? 0xff3b5c : 0x2ee67a;
      const navMat = new THREE.MeshStandardMaterial({
        color: navColor,
        emissive: navColor,
        emissiveIntensity: 1.4,
        roughness: 0.2,
      });
      const navBox = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.24, 0.18), darkHullMat);
      navBox.position.set(0.95, 2.66, side * 1.76);
      this.root.add(navBox);

      const navBulb = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), navMat);
      navBulb.position.set(1.06, 2.66, side * 1.82);
      this.root.add(navBulb);
    }

    // Brass ladder & grab rails along tower
    const rungGeo = new THREE.CylinderGeometry(0.03, 0.03, 0.72, 6);
    for (const side of [-1, 1]) {
      for (const rx of [-2.22, 2.22]) {
        const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.95, 6), brassMat);
        rail.position.set(rx, 2.38, side * 0.36);
        this.root.add(rail);
      }
      const grabBar = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 3.6, 8), brassMat);
      grabBar.rotation.z = Math.PI / 2;
      grabBar.position.set(0, 1.25, side * 1.74);
      this.root.add(grabBar);
    }
    this.addContactAoPad(0, 0, 0, 5.4, 4.4);
    for (const side of [-1, 1]) {
      this.addContactAoPad(side * 3.4, 0, 0, 1.6, 3.3);
    }
    for (const ry of [2.05, 2.32, 2.58, 2.82]) {
      for (const rx of [-2.22, 2.22]) {
        const rung = new THREE.Mesh(rungGeo, brassMat);
        rung.rotation.x = Math.PI / 2;
        rung.position.set(rx, ry, 0);
        this.root.add(rung);
      }
    }

    // West & East Upper Steps (1.0 x 1.9 x 2.8 at ±2.55) and Lower Steps (1.1 x 0.9 x 2.8 at ±3.4)
    const lowerStepGeo = new THREE.BoxGeometry(1.1, 0.9, 2.8);
    const lowerTreadGeo = new THREE.BoxGeometry(1.06, 0.05, 2.74);
    const upperStepGeo = new THREE.BoxGeometry(1.0, 1.9, 2.8);
    const upperTreadGeo = new THREE.BoxGeometry(0.96, 0.05, 2.74);

    for (const side of [-1, 1]) {
      const lowerStep = new THREE.Mesh(lowerStepGeo, navyMat);
      lowerStep.position.set(side * 3.4, 0.45, 0);
      lowerStep.castShadow = true;
      lowerStep.receiveShadow = true;
      this.root.add(lowerStep);
      this.floorMeshes.push(lowerStep);

      const lowerTread = new THREE.Mesh(lowerTreadGeo, chevronMat);
      lowerTread.position.set(side * 3.4, 0.878, 0);
      lowerTread.receiveShadow = true;
      this.root.add(lowerTread);

      const upperStep = new THREE.Mesh(upperStepGeo, navyMat);
      upperStep.position.set(side * 2.55, 0.95, 0);
      upperStep.castShadow = true;
      upperStep.receiveShadow = true;
      this.root.add(upperStep);
      this.floorMeshes.push(upperStep);

      const upperTread = new THREE.Mesh(upperTreadGeo, chevronMat);
      upperTread.position.set(side * 2.55, 1.878, 0);
      upperTread.receiveShadow = true;
      this.root.add(upperTread);
    }

    // Periscope, rotating radar dish + sweeping cyan radar cone, whip antennas, warning beacons
    const periscope = new THREE.Group();
    periscope.position.set(0.45, 2.9, 0);
    const periLower = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.19, 0.55, 12), darkHullMat);
    periLower.position.y = 0.275;
    const periCollar = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.028, 6, 12), brassMat);
    periCollar.rotation.x = Math.PI / 2;
    periCollar.position.y = 0.54;
    const periUpper = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.72, 12), brassMat);
    periUpper.position.y = 0.82;
    const periHandles = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.48, 6), darkIronMat);
    periHandles.rotation.x = Math.PI / 2;
    periHandles.position.set(-0.08, 0.62, 0);
    const periHead = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.24, 0.28), yellowMat);
    periHead.position.set(0.15, 1.15, 0);
    const periHood = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.04, 0.3), darkHullMat);
    periHood.position.set(0.36, 1.27, 0);
    const periLens = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.08, 12), glassMat);
    periLens.rotation.z = Math.PI / 2;
    periLens.position.set(0.39, 1.13, -0.05);
    const periRangeLens = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.08, 10), consoleScreenMat);
    periRangeLens.rotation.z = Math.PI / 2;
    periRangeLens.position.set(0.39, 1.17, 0.07);
    periscope.add(periLower, periCollar, periUpper, periHandles, periHead, periHood, periLens, periRangeLens);
    this.root.add(periscope);
    this.subPeriscope = periscope;

    const radarGroup = new THREE.Group();
    radarGroup.position.set(-0.9, 2.9, 0);
    const radarMast = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 0.85, 10), darkIronMat);
    radarMast.position.y = 0.425;
    const radarGearBox = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.16, 10), brassMat);
    radarGearBox.position.y = 0.78;
    const radarBar = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.18, 1.04), yellowMat);
    radarBar.position.y = 0.9;
    const radarDish = new THREE.Mesh(new THREE.SphereGeometry(0.42, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.42), brassMat);
    radarDish.rotation.z = -Math.PI / 2;
    radarDish.position.set(-0.08, 0.9, 0);
    const feedStrut = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.34, 6), darkIronMat);
    feedStrut.rotation.z = Math.PI / 2;
    feedStrut.position.set(0.22, 0.9, 0);
    const feedHorn = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 6), consoleScreenMat);
    feedHorn.position.set(0.38, 0.9, 0);

    // Translucent cyan radar sweep cone projecting forward from dish
    const radarSweepCone = new THREE.Mesh(
      new THREE.ConeGeometry(1.15, 3.6, 16, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0x3ef7d8,
        transparent: true,
        opacity: 0.14,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    radarSweepCone.rotation.z = Math.PI / 2;
    radarSweepCone.position.set(1.95, 0.9, 0);
    radarGroup.add(radarMast, radarGearBox, radarBar, radarDish, feedStrut, feedHorn, radarSweepCone);
    this.root.add(radarGroup);
    this.subRadar = radarGroup;

    const whipGeo = new THREE.CylinderGeometry(0.014, 0.028, 1.65, 6);
    for (const wz of [-1.25, 1.25]) {
      const whip = new THREE.Mesh(whipGeo, darkIronMat);
      whip.position.set(-1.75, 2.9 + 0.825, wz);
      whip.rotation.z = 0.12;
      this.root.add(whip);
    }

    for (const bx of [-1.65, 1.65]) {
      const beaconMat = new THREE.MeshStandardMaterial({
        color: 0xff4d6d,
        emissive: 0xff2a55,
        emissiveIntensity: 0.25,
        roughness: 0.2,
      });
      const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.24, 12), beaconMat);
      beacon.position.set(bx, 3.02, 1.25);
      this.root.add(beacon);
      this.subBeacons.push(beaconMat);

      const halo = new THREE.Mesh(
        new THREE.SphereGeometry(0.46, 12, 10),
        new THREE.MeshBasicMaterial({
          color: 0xff3b5c,
          transparent: true,
          opacity: 0,
          depthWrite: false,
        })
      );
      halo.position.set(bx, 3.05, 1.25);
      halo.visible = false;
      this.root.add(halo);
      this.subSirenHalos.push(halo);
    }

    // Animated GLSL Sunlit Ocean Shader (260x260, 64x64)
    const oceanGeo = new THREE.PlaneGeometry(260, 260, 64, 64);
    oceanGeo.rotateX(-Math.PI / 2);
    this.subWaterShader = this.createWaterShaderMaterial({
      deepColor: 0x053a63,
      shallowColor: 0x18cfd6,
      foamColor: 0xf4fcff,
      sunColor: 0xfff3d0,
      waveScale: 1.0,
      mode: 0.0,
      waterLevel: -1.2,
      opacity: 0.86,
    });
    const oceanMesh = new THREE.Mesh(oceanGeo, this.subWaterShader);
    oceanMesh.position.set(0, -1.2, 0);
    this.root.add(oceanMesh);
    this.subWaterPlane = oceanMesh;

    const deepFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(260, 260),
      new THREE.MeshBasicMaterial({ color: 0x06354d })
    );
    deepFloor.rotation.x = -Math.PI / 2;
    deepFloor.position.y = -7.2;
    this.root.add(deepFloor);

    // Elliptical hull waterline foam ring
    const foam = new THREE.Mesh(
      new THREE.RingGeometry(11.6, 12.8, 44),
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.5,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    foam.rotation.x = -Math.PI / 2;
    foam.scale.set(1.24, 0.43, 1);
    foam.position.set(0, -1.14, 0);
    this.root.add(foam);
    this.subFoamRing = foam;

    // Animated white sea-spray wake V-crescent at bow prow & conning-tower flood collar
    const bowWake = new THREE.Mesh(
      new THREE.RingGeometry(2.35, 3.35, 24, 1, -Math.PI * 0.45, Math.PI * 0.9),
      new THREE.MeshBasicMaterial({
        color: 0xf4fcff,
        transparent: true,
        opacity: 0.62,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    bowWake.rotation.x = -Math.PI / 2;
    bowWake.position.set(13.6, -1.13, 0);
    this.root.add(bowWake);
    this.subBowWakeRing = bowWake;

    const conningWake = new THREE.Mesh(
      new THREE.RingGeometry(2.45, 3.15, 28),
      new THREE.MeshBasicMaterial({
        color: 0xeefcff,
        transparent: true,
        opacity: 0.58,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    conningWake.rotation.x = -Math.PI / 2;
    conningWake.scale.set(1.12, 0.88, 1);
    conningWake.position.set(0, 0.05, 0);
    conningWake.visible = false;
    this.root.add(conningWake);
    this.subConningWakeRing = conningWake;

    // Gently bobbing channel buoys
    const buoyBaseGeo = new THREE.CylinderGeometry(0.58, 0.68, 0.52, 12);
    const buoyMidGeo = new THREE.CylinderGeometry(0.42, 0.54, 0.52, 12);
    const buoyTopGeo = new THREE.CylinderGeometry(0.12, 0.24, 0.65, 10);
    const buoyLightGeo = new THREE.SphereGeometry(0.18, 10, 8);
    const buoyWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf4f8fc, roughness: 0.5 });
    const buoyRedMat = new THREE.MeshStandardMaterial({ color: 0xef476f, roughness: 0.45 });
    const buoyLightMat = new THREE.MeshStandardMaterial({
      color: 0xffd166,
      emissive: 0xffb703,
      emissiveIntensity: 1.1,
    });

    for (const [idx, [bx, bz]] of [[-26, -18], [25, -20], [-30, 14], [29, 15], [4, -32]].entries()) {
      const bg = new THREE.Group();
      const b1 = new THREE.Mesh(buoyBaseGeo, buoyRedMat);
      b1.position.y = 0.05;
      const b2 = new THREE.Mesh(buoyMidGeo, buoyWhiteMat);
      b2.position.y = 0.55;
      const b3 = new THREE.Mesh(buoyTopGeo, buoyRedMat);
      b3.position.y = 1.08;
      const b4 = new THREE.Mesh(buoyLightGeo, buoyLightMat);
      b4.position.y = 1.48;
      bg.add(b1, b2, b3, b4);
      bg.position.set(bx, -1.2, bz);
      this.root.add(bg);
      this.subBuoys.push({
        group: bg,
        baseY: -1.2,
        phase: idx * 1.4,
        bobAmp: 0.14,
        bobSpeed: 1.9,
        tiltAmp: 0.1,
      });
    }

    // Distant rocky sea-stacks & lighthouses + surf rings
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x455a64, roughness: 0.88 });
    const turfMat = new THREE.MeshStandardMaterial({ color: 0x56a36b, roughness: 0.84 });
    const lighthouseRedMat = new THREE.MeshStandardMaterial({ color: 0xe63946, roughness: 0.55 });
    const lighthouseWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.6 });
    const lanternMat = new THREE.MeshStandardMaterial({
      color: 0xffe08a,
      emissive: 0xffb703,
      emissiveIntensity: 1.45,
    });
    const seaFoamRingMat = new THREE.MeshBasicMaterial({
      color: 0xeafaff,
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    const islandSpecs: Array<{ x: number; z: number; r: number; h: number; lighthouse?: boolean }> = [
      { x: -58, z: -62, r: 9.5, h: 12, lighthouse: true },
      { x: 64, z: -72, r: 12, h: 14, lighthouse: true },
      { x: -16, z: -84, r: 14, h: 18 },
      { x: 32, z: -92, r: 11, h: 21 },
      { x: -82, z: -18, r: 10, h: 13 },
      { x: 84, z: -22, r: 11, h: 15 },
    ];
    for (let i = 0; i < islandSpecs.length; i++) {
      const isl = islandSpecs[i];
      const ig = new THREE.Group();
      ig.position.set(isl.x, -3.5, isl.z);

      const baseRock = new THREE.Mesh(new THREE.ConeGeometry(isl.r, isl.h, 7), rockMat);
      baseRock.position.y = isl.h * 0.45;
      baseRock.rotation.y = i * 1.1;
      ig.add(baseRock);

      const sideSpire = new THREE.Mesh(new THREE.ConeGeometry(isl.r * 0.58, isl.h * 0.72, 6), rockMat);
      sideSpire.position.set(isl.r * 0.52, isl.h * 0.3, isl.r * 0.28);
      ig.add(sideSpire);

      const surfRing = new THREE.Mesh(new THREE.RingGeometry(isl.r * 0.85, isl.r * 1.1, 18), seaFoamRingMat);
      surfRing.rotation.x = -Math.PI / 2;
      surfRing.position.y = 2.35;
      ig.add(surfRing);

      if (isl.lighthouse) {
        const shelf = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 4.2, 2.2, 8), turfMat);
        shelf.position.set(-isl.r * 0.28, 3.2, 2.2);
        ig.add(shelf);

        const lhBase = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.35, 3.2, 10), lighthouseWhiteMat);
        lhBase.position.set(-isl.r * 0.28, 5.8, 2.2);
        const lhBand = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.96, 2.4, 10), lighthouseRedMat);
        lhBand.position.set(-isl.r * 0.28, 8.6, 2.2);
        const lhLantern = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 1.1, 10), lanternMat);
        lhLantern.position.set(-isl.r * 0.28, 10.35, 2.2);
        const lhRoof = new THREE.Mesh(new THREE.ConeGeometry(1.05, 1.1, 10), lighthouseRedMat);
        lhRoof.position.set(-isl.r * 0.28, 11.45, 2.2);
        ig.add(lhBase, lhBand, lhLantern, lhRoof);
      }

      this.root.add(ig);
    }

    // Horizon silhouette cloud banks + sunlit drifting cumulus clouds
    const cloudMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, metalness: 0 });
    const horizonCloudMat = new THREE.MeshBasicMaterial({
      color: 0xdbf4ff,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    });
    const puffGeo = new THREE.SphereGeometry(2.6, 10, 8);
    for (let i = 0; i < 14; i++) {
      const cg = new THREE.Group();
      const puffs = 3 + (i % 3);
      for (let p = 0; p < puffs; p++) {
        const puff = new THREE.Mesh(puffGeo, i >= 10 ? horizonCloudMat : cloudMat);
        const sc = 0.85 + ((i + p) % 3) * 0.42;
        puff.scale.set(1.5 * sc, 0.72 * sc, 1.08 * sc);
        puff.position.set((p - 1) * 2.7, (p % 2) * 0.8, ((i + p) % 2 - 0.5) * 1.4);
        cg.add(puff);
      }
      cg.position.set(-100 + (i / 14) * 200, i >= 10 ? 7 + (i % 2) * 2 : 21 + (i % 4) * 3.5, -52 - (i % 5) * 14);
      this.root.add(cg);
      this.subClouds.push({
        group: cg,
        speed: 1.5 + (i % 4) * 0.45,
        span: 112,
        zRange: 60,
      });
    }

    // Living ocean life (circling shark fin + gliding seagulls) & sunlit ocean volumetric rays
    this.spawnOceanLife(-1.2, 20.5, 11.0);
    for (const [rx, ry, rz] of [
      [-9.5, 7.5, -2.5],
      [0.0, 8.2, -3.5],
      [9.5, 7.5, -2.5],
    ]) {
      this.addGodRayShaft({
        x: rx,
        y: ry,
        z: rz,
        topR: 1.6,
        botR: 4.4,
        height: 18,
        rotZ: -0.24,
        rotX: 0.14,
        color: 0x9cf7ff,
        opacity: 0.11,
      });
    }

    // Distant Aircraft Carrier (~95m out) with flight deck, island tower & signal beacons
    const carrier = new THREE.Group();
    carrier.position.set(-46, -2.4, -84);
    carrier.rotation.y = 0.24;
    const carrierHullMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.6, metalness: 0.48 });
    const carrierDeckMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.72, metalness: 0.22 });
    const cHull = new THREE.Mesh(new THREE.BoxGeometry(36, 3.8, 7.6), carrierHullMat);
    cHull.position.y = 1.6;
    const cDeck = new THREE.Mesh(new THREE.BoxGeometry(40, 0.75, 10.4), carrierDeckMat);
    cDeck.position.y = 3.7;
    const runwayLine = new THREE.Mesh(new THREE.BoxGeometry(35, 0.06, 0.35), new THREE.MeshBasicMaterial({ color: 0xf8fafc }));
    runwayLine.position.y = 4.1;
    const island = new THREE.Mesh(new THREE.BoxGeometry(6.8, 4.6, 2.8), carrierHullMat);
    island.position.set(4.5, 6.2, -3.2);
    const carrierRadar = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.45, 0.25), brassMat);
    carrierRadar.position.set(4.5, 9.2, -3.2);
    this.megaSpinners.push({ obj: carrierRadar, axis: 'y', speed: 2.2 });
    const deckBeacon = new THREE.Mesh(new THREE.SphereGeometry(0.42, 8, 6), lanternMat);
    deckBeacon.position.set(4.5, 9.8, -3.2);
    carrier.add(cHull, cDeck, runwayLine, island, carrierRadar, deckBeacon);
    this.root.add(carrier);

    // Towering Coastal Lighthouse (~70m out) with rotating golden volumetric sweep beam
    const coastLh = new THREE.Group();
    coastLh.position.set(56, -3.2, -52);
    const coastRock = new THREE.Mesh(new THREE.ConeGeometry(8.5, 9.5, 7), rockMat);
    coastRock.position.y = 4.2;
    const towerLower = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 2.1, 10.0, 12), lighthouseWhiteMat);
    towerLower.position.y = 11.5;
    const towerStripe = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.45, 5.5, 12), lighthouseRedMat);
    towerStripe.position.y = 18.8;
    const lhCap = new THREE.Mesh(new THREE.ConeGeometry(1.9, 2.2, 12), lighthouseRedMat);
    lhCap.position.y = 23.4;
    const sweepHub = new THREE.Group();
    sweepHub.position.y = 21.8;
    const lampGlow = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 1.6, 10), lanternMat);
    const beamConeMat = new THREE.MeshBasicMaterial({
      color: 0xffe49e,
      transparent: true,
      opacity: 0.2,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const beamCone = new THREE.Mesh(new THREE.ConeGeometry(6.8, 38.0, 16, 1, true), beamConeMat);
    beamCone.rotation.z = Math.PI / 2;
    beamCone.position.set(19.0, 0, 0);
    sweepHub.add(lampGlow, beamCone);
    this.subLighthouseSweep = sweepHub;
    coastLh.add(coastRock, towerLower, towerStripe, lhCap, sweepHub);
    this.root.add(coastLh);

    // 2 Patrolling Distant Naval Helicopters
    const heliBodyGeo = new THREE.CapsuleGeometry(0.65, 1.9, 4, 8);
    const rotorGeo = new THREE.BoxGeometry(4.4, 0.08, 0.24);
    for (let i = 0; i < 2; i++) {
      const hg = new THREE.Group();
      const body = new THREE.Mesh(heliBodyGeo, navyMat);
      body.rotation.x = Math.PI / 2;
      const tailBoom = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.22, 2.4, 6), navyMat);
      tailBoom.rotation.x = Math.PI / 2;
      tailBoom.position.z = -1.9;
      const mainRotor = new THREE.Group();
      mainRotor.position.y = 0.85;
      const b1 = new THREE.Mesh(rotorGeo, darkIronMat);
      const b2 = new THREE.Mesh(rotorGeo, darkIronMat);
      b2.rotation.y = Math.PI / 2;
      mainRotor.add(b1, b2);
      const tailRotor = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.9, 0.14), yellowMat);
      tailRotor.position.set(0.2, 0.25, -3.0);
      hg.add(body, tailBoom, mainRotor, tailRotor);
      this.root.add(hg);
      this.subHelis.push({
        group: hg,
        mainRotor,
        tailRotor,
        radiusX: 48 + i * 14,
        radiusZ: 34 + i * 10,
        height: 15 + i * 4.5,
        speed: i === 0 ? 0.24 : -0.19,
        phase: i * 2.4,
      });
    }
  }

  private updateSubmarine(hazard: HazardSnapshot | null, dt: number, time: number): void {
    const waterLevel = hazard?.map === 'submarine' ? hazard.waterLevel : -1.2;
    const rising = hazard?.map === 'submarine' ? hazard.rising : false;

    if (this.subWaterPlane) {
      this.subWaterPlane.position.y += (waterLevel - this.subWaterPlane.position.y) * Math.min(1, dt * 12);
    }
    if (this.subWaterShader) {
      this.subWaterShader.uniforms.uTime.value = time;
      this.subWaterShader.uniforms.uWaterLevel.value = this.subWaterPlane ? this.subWaterPlane.position.y : waterLevel;
    }

    if (this.subFoamRing && this.subWaterPlane) {
      this.subFoamRing.position.y = this.subWaterPlane.position.y + 0.04;
      const pulse = 1 + Math.sin(time * 2.5) * 0.025;
      this.subFoamRing.scale.set(1.24 * pulse, 0.43 * pulse, 1);
      this.subFoamRing.visible = this.subWaterPlane.position.y < 0.08;
    }

    if (this.subBowWakeRing && this.subWaterPlane) {
      const wyBow = this.subWaterPlane.position.y;
      this.subBowWakeRing.visible = wyBow < 0.05;
      if (this.subBowWakeRing.visible) {
        const surge = 1 + Math.sin(time * 4.2) * 0.06;
        this.subBowWakeRing.position.y = wyBow + 0.055;
        this.subBowWakeRing.position.x = 13.45 + Math.sin(time * 3.1) * 0.16;
        this.subBowWakeRing.scale.set(surge, 0.88 * surge, 1);
        (this.subBowWakeRing.material as THREE.MeshBasicMaterial).opacity =
          0.46 + 0.2 * Math.sin(time * 4.8);
      }
    }

    if (this.subConningWakeRing && this.subWaterPlane) {
      const wyTower = this.subWaterPlane.position.y;
      this.subConningWakeRing.visible = wyTower > 0.03 && wyTower < 2.82;
      if (this.subConningWakeRing.visible) {
        const ripple = 1 + Math.sin(time * 3.8) * 0.05;
        this.subConningWakeRing.position.y = wyTower + 0.045;
        this.subConningWakeRing.scale.set(1.12 * ripple, 0.88 * ripple, 1);
        (this.subConningWakeRing.material as THREE.MeshBasicMaterial).opacity =
          0.44 + 0.18 * Math.cos(time * 5.2);
      }
    }

    if (this.subWaterPlane) {
      for (let i = 0; i < this.subWakeRings.length; i++) {
        const ring = this.subWakeRings[i];
        const phase = (time * 1.7 + i * 0.5) % 1;
        ring.position.y = this.subWaterPlane.position.y + 0.05;
        ring.position.x = -16.1 - phase * 2.4;
        ring.scale.setScalar(0.75 + phase * 1.15);
        (ring.material as THREE.MeshBasicMaterial).opacity = (1 - phase) * 0.52;
        ring.visible = this.subWaterPlane.position.y < -0.15;
      }
    }

    const wy = this.subWaterPlane ? this.subWaterPlane.position.y : -1.2;
    for (const buoy of this.subBuoys) {
      const bob = Math.sin(time * buoy.bobSpeed + buoy.phase) * buoy.bobAmp;
      buoy.group.position.y = wy + bob;
      buoy.group.rotation.z = Math.sin(time * 1.5 + buoy.phase) * buoy.tiltAmp;
      buoy.group.rotation.x = Math.cos(time * 1.3 + buoy.phase) * buoy.tiltAmp * 0.7;
    }

    for (const cloud of this.subClouds) {
      cloud.group.position.x += cloud.speed * dt;
      if (cloud.group.position.x > cloud.span) {
        cloud.group.position.x = -cloud.span;
      }
    }

    if (this.subPeriscope) {
      this.subPeriscope.rotation.y = Math.sin(time * 0.85) * 1.15;
    }
    if (this.subRadar) {
      this.subRadar.rotation.y = time * 2.2;
    }
    if (this.subPropeller) {
      this.subPropeller.rotation.x = time * 9.5;
    }

    for (let i = 0; i < this.subBeacons.length; i++) {
      const mat = this.subBeacons[i];
      const halo = this.subSirenHalos[i];
      if (rising) {
        const flash = 0.5 + 0.5 * Math.sin(time * 12 + i * Math.PI);
        mat.emissiveIntensity = 0.4 + flash * 1.8;
        if (halo) {
          halo.visible = true;
          halo.scale.setScalar(0.85 + flash * 0.65);
          (halo.material as THREE.MeshBasicMaterial).opacity = 0.18 + flash * 0.32;
        }
      } else {
        mat.emissiveIntensity = 0.22;
        if (halo) halo.visible = false;
      }
    }
  }

  // =========================================================================
  // MAP 2: ICEBERG (Locked Center R=6.2, 6 Outer R=4.4 @ Ring 9.8)
  // =========================================================================
  private buildIceberg(): void {
    const { map: snowTex, bumpMap: snowBumpTex } = this.createSnowCrystalTextures();
    const crackTex = this.createIceCrackTexture();

    // Animated GLSL Arctic Water Shader (260x260, 64x64)
    const oceanGeo = new THREE.PlaneGeometry(260, 260, 64, 64);
    oceanGeo.rotateX(-Math.PI / 2);
    this.iceWaterShader = this.createWaterShaderMaterial({
      deepColor: 0x053359,
      shallowColor: 0x1a8db8,
      foamColor: 0xdff7ff,
      sunColor: 0xdff5ff,
      waveScale: 0.72,
      mode: 1.0,
      waterLevel: -3.2,
      opacity: 0.94,
    });
    const ocean = new THREE.Mesh(oceanGeo, this.iceWaterShader);
    ocean.position.y = -3.2;
    this.root.add(ocean);

    // Double-Layer Animated 3D GLSL Aurora Borealis Curtains (Emerald + Violet) high in northern sky
    const auroraSpecs = [
      { r: 94, h: 30, y: 31, z: -10, rotZ: 0.08, start: Math.PI * 0.54, len: Math.PI * 0.92, phase: 0, violet: 0 },
      { r: 112, h: 28, y: 38, z: -18, rotZ: -0.06, start: Math.PI * 0.6, len: Math.PI * 0.8, phase: 2.3, violet: 0.88 },
    ];
    for (const sp of auroraSpecs) {
      const mat = this.createAuroraShaderMaterial(sp.phase, sp.violet);
      const geo = new THREE.CylinderGeometry(sp.r, sp.r + 5, sp.h, 48, 8, true, sp.start, sp.len);
      const ribbon = new THREE.Mesh(geo, mat);
      ribbon.position.set(0, sp.y, sp.z);
      ribbon.rotation.z = sp.rotZ;
      this.root.add(ribbon);
      this.iceAuroraShaders.push(mat);
    }

    // Colossal Snow-Capped Glacier Mountain Cathedral Peaks (r = 55..135m)
    const mtnIceMat = new THREE.MeshStandardMaterial({ color: 0x5c8ab0, roughness: 0.68, metalness: 0.06 });
    const mtnDarkMat = new THREE.MeshStandardMaterial({ color: 0x41688a, roughness: 0.74 });
    const snowCapMat = new THREE.MeshStandardMaterial({ color: 0xf4fbff, roughness: 0.42 });
    const glacierCrystalMat = new THREE.MeshPhysicalMaterial({
      color: 0x6ce5ff,
      roughness: 0.22,
      clearcoat: 0.8,
      transparent: true,
      opacity: 0.85,
    });

    for (let i = 0; i < 20; i++) {
      const angle = (i / 20) * Math.PI * 2 + 0.1;
      const dist = 66 + (i % 3) * 15;
      const h = 16 + (i % 4) * 7.0;
      const r = 9.5 + (i % 3) * 3.4;

      const peakGroup = new THREE.Group();
      peakGroup.position.set(Math.cos(angle) * dist, -3.5, Math.sin(angle) * dist);
      peakGroup.rotation.y = i * 0.85;

      const base = new THREE.Mesh(new THREE.ConeGeometry(r, h, 5), i % 2 === 0 ? mtnIceMat : mtnDarkMat);
      base.position.y = h * 0.46;
      peakGroup.add(base);

      const ridge = new THREE.Mesh(new THREE.ConeGeometry(r * 0.7, h * 0.82, 5), mtnIceMat);
      ridge.position.set(r * 0.42, h * 0.36, r * 0.2);
      peakGroup.add(ridge);

      const cap = new THREE.Mesh(new THREE.ConeGeometry(r * 0.56, h * 0.54, 5), snowCapMat);
      cap.position.y = h * 0.72;
      peakGroup.add(cap);

      this.root.add(peakGroup);
    }

    // Colossal Glacier Cathedral Monoliths flanking northern horizon (r = 92..135m)
    for (const [cx, cz, ch, cr] of [
      [-68, -96, 48, 18],
      [-22, -112, 58, 22],
      [26, -114, 54, 20],
      [74, -92, 46, 17],
    ]) {
      const cath = new THREE.Group();
      cath.position.set(cx, -4, cz);
      const crystal = new THREE.Mesh(new THREE.ConeGeometry(cr, ch, 6), glacierCrystalMat);
      crystal.position.y = ch * 0.48;
      const snowCrest = new THREE.Mesh(new THREE.ConeGeometry(cr * 0.52, ch * 0.42, 6), snowCapMat);
      snowCrest.position.y = ch * 0.78;
      cath.add(crystal, snowCrest);
      this.root.add(cath);
    }

    // Distant Illuminated Arctic Research Icebreaker Ship (-52, -3.2, -58)
    const icebreaker = new THREE.Group();
    icebreaker.position.set(-50, -3.1, -58);
    icebreaker.rotation.y = 0.48;
    const shipRedMat = new THREE.MeshStandardMaterial({ color: 0xc9313d, roughness: 0.52, metalness: 0.32 });
    const shipWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.55 });
    const shipGlowMat = new THREE.MeshStandardMaterial({
      color: 0xffdf80,
      emissive: 0xffa938,
      emissiveIntensity: 1.4,
    });
    const ibHull = new THREE.Mesh(new THREE.BoxGeometry(20, 3.6, 5.4), shipRedMat);
    ibHull.position.y = 1.6;
    const ibBow = new THREE.Mesh(new THREE.ConeGeometry(3.2, 6.2, 4), shipRedMat);
    ibBow.rotation.z = -Math.PI / 2;
    ibBow.rotation.x = Math.PI / 4;
    ibBow.position.set(12.2, 1.5, 0);
    const ibBridge = new THREE.Mesh(new THREE.BoxGeometry(6.4, 4.2, 4.4), shipWhiteMat);
    ibBridge.position.set(-3.0, 5.2, 0);
    const ibWin = new THREE.Mesh(new THREE.BoxGeometry(0.4, 1.1, 3.8), shipGlowMat);
    ibWin.position.set(0.3, 6.0, 0);
    const ibStack = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.95, 3.8, 10), shipRedMat);
    ibStack.position.set(-6.5, 5.8, 0);
    icebreaker.add(ibHull, ibBow, ibBridge, ibWin, ibStack);
    this.root.add(icebreaker);

    // Polar Vista props at radius >= 28m
    const shelfMat = makePbrMaterial('glacialIceCrystal', { map: snowTex, roughness: 0.38, metalness: 0.04, clearcoat: 0.45 });
    const shelfWallMat = makePbrMaterial('glacialIceCrystal', { color: 0x2f8eb8, roughness: 0.24, metalness: 0.08, clearcoat: 0.72 });
    const archIceMat = makePbrMaterial('glacialIceCrystal', {
      color: 0x72e2ff,
      roughness: 0.16,
      metalness: 0.08,
      clearcoat: 0.84,
      transparent: true,
      opacity: 0.88,
    });
    const snowWhiteMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82 });
    const carrotMat = new THREE.MeshStandardMaterial({ color: 0xff7b00, roughness: 0.6 });
    const coalMat = new THREE.MeshStandardMaterial({ color: 0x222630, roughness: 0.4 });
    const woodMat = makePbrMaterial('agedOakPlanks', { color: 0x8d5832, repeatX: 2, repeatY: 1, roughness: 0.74 });
    const roofRedMat = new THREE.MeshStandardMaterial({ color: 0xd64550, roughness: 0.55 });
    const scarfColors = [0xff595e, 0x38b6ff, 0x8ac926, 0xffca3a];

    // Bobbing drift-ice chunks at r = 28..52m
    const driftGeo = new THREE.CylinderGeometry(1.7, 1.3, 0.7, 6);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + 0.35;
      const d = 28 + (i % 4) * 6;
      const chunk = new THREE.Mesh(driftGeo, shelfMat);
      chunk.scale.set(0.75 + (i % 3) * 0.32, 0.85, 0.8 + ((i + 1) % 3) * 0.28);
      chunk.position.set(Math.cos(a) * d, -3.1, Math.sin(a) * d);
      chunk.rotation.y = i * 0.7;
      this.root.add(chunk);
      this.iceDriftProps.push({
        group: chunk,
        baseY: -3.1,
        phase: i * 1.1,
        bobAmp: 0.11,
        bobSpeed: 1.5,
        tiltAmp: 0.04,
      });
    }

    const buildPine = (x: number, y: number, z: number, scale: number): THREE.Group => {
      const tg = createRealisticTree('pine', scale);
      tg.position.set(x, y, z);
      return tg;
    };

    // Translucent ice arch bridge on distant NW floe (r ~ 36m)
    const archFloePos = new THREE.Vector3(-25, -2.35, -26);
    const archShelf = new THREE.Mesh(new THREE.CylinderGeometry(5.6, 6.4, 1.8, 7), shelfWallMat);
    archShelf.position.set(archFloePos.x, -3.25, archFloePos.z);
    const archSnow = new THREE.Mesh(new THREE.CylinderGeometry(5.65, 5.6, 0.34, 7), shelfMat);
    archSnow.position.set(archFloePos.x, -2.24, archFloePos.z);
    this.root.add(archShelf, archSnow);

    const archGroup = new THREE.Group();
    archGroup.position.set(archFloePos.x, -2.08, archFloePos.z);
    archGroup.rotation.y = 0.65;
    const iceArch = new THREE.Mesh(new THREE.TorusGeometry(3.2, 0.68, 8, 22, Math.PI), archIceMat);
    iceArch.position.y = 0.2;
    archGroup.add(iceArch);
    for (const side of [-1, 1]) {
      const spire = new THREE.Mesh(new THREE.ConeGeometry(1.15, 4.2, 6), archIceMat);
      spire.position.set(side * 3.3, 1.9, 0);
      archGroup.add(spire);
    }
    this.root.add(archGroup);

    // Distant warm-lit wooden Arctic research cabin & rotating lighthouse beacon (NE floe, r ~ 34m)
    const outpostPos = new THREE.Vector3(21, -2.35, -27);
    const outpostShelf = new THREE.Mesh(new THREE.CylinderGeometry(4.8, 5.5, 1.8, 7), shelfWallMat);
    outpostShelf.position.set(outpostPos.x, -3.25, outpostPos.z);
    const outpostSnow = new THREE.Mesh(new THREE.CylinderGeometry(4.85, 4.8, 0.36, 7), shelfMat);
    outpostSnow.position.set(outpostPos.x, -2.25, outpostPos.z);
    this.root.add(outpostShelf, outpostSnow);

    const outpost = new THREE.Group();
    outpost.position.set(outpostPos.x, -2.07, outpostPos.z);
    outpost.lookAt(0, -2.07, 0);

    const cabin = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.9, 2.2), woodMat);
    cabin.position.set(-0.6, 0.95, 0);
    const cabinRoof = new THREE.Mesh(new THREE.ConeGeometry(2.15, 1.15, 4), roofRedMat);
    cabinRoof.rotation.y = Math.PI / 4;
    cabinRoof.position.set(-0.6, 2.45, 0);
    const cabinSnowRoof = new THREE.Mesh(new THREE.ConeGeometry(1.75, 0.72, 4), snowWhiteMat);
    cabinSnowRoof.rotation.y = Math.PI / 4;
    cabinSnowRoof.position.set(-0.6, 2.75, 0);

    this.iceBeaconMat = new THREE.MeshStandardMaterial({
      color: 0xffd166,
      emissive: 0xffa600,
      emissiveIntensity: 1.5,
    });
    const cabinWin = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.68, 0.1), this.iceBeaconMat);
    cabinWin.position.set(-0.6, 1.05, 1.12);

    const towerBase = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.95, 3.8, 8), woodMat);
    towerBase.position.set(1.35, 1.9, -0.35);
    const towerLantern = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.58, 0.9, 8), this.iceBeaconMat);
    towerLantern.position.set(1.35, 4.2, -0.35);
    const towerRoof = new THREE.Mesh(new THREE.ConeGeometry(0.88, 0.9, 8), roofRedMat);
    towerRoof.position.set(1.35, 5.05, -0.35);

    // Rotating volumetric-look lighthouse beam cone
    const beaconSweep = new THREE.Group();
    beaconSweep.position.set(1.35, 4.2, -0.35);
    const beamCone = new THREE.Mesh(
      new THREE.ConeGeometry(2.1, 11.5, 16, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xffe28a,
        transparent: true,
        opacity: 0.14,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    beamCone.rotation.z = -Math.PI / 2;
    beamCone.position.x = 6.0;
    beaconSweep.add(beamCone);
    this.iceBeaconGroup = beaconSweep;

    const postPole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 1.75, 6), woodMat);
    postPole.position.set(-2.6, 0.85, 1.2);
    const signBoard = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.36, 0.1), woodMat);
    signBoard.position.set(-2.4, 1.45, 1.2);
    signBoard.rotation.z = 0.08;

    outpost.add(
      cabin,
      cabinRoof,
      cabinSnowRoof,
      cabinWin,
      towerBase,
      towerLantern,
      towerRoof,
      beaconSweep,
      postPole,
      signBoard
    );
    outpost.add(buildPine(-2.5, 0, -1.3, 1.1));
    outpost.add(buildPine(2.5, 0, 1.1, 0.9));
    const cabinXmasTree = createChristmasTree(1.15, { lit: true, gifts: true, snowDusted: true });
    cabinXmasTree.position.set(-2.3, 0, 1.35);
    const cabinSnowman = createCozySnowman(0.95, 'santa');
    cabinSnowman.position.set(2.4, 0, -1.2);
    outpost.add(cabinXmasTree, cabinSnowman);
    this.root.add(outpost);

    // Distant ice shelves with frosted pines, lit Christmas trees & cheering snowmen
    const shelfAngles = [2.25, 3.15, 4.0, 5.65];
    shelfAngles.forEach((angle, idx) => {
      const dist = 33 + (idx % 2) * 5;
      const sx = Math.cos(angle) * dist;
      const sz = Math.sin(angle) * dist;

      const sWall = new THREE.Mesh(new THREE.CylinderGeometry(3.1, 3.6, 1.7, 6), shelfWallMat);
      sWall.position.set(sx, -3.25, sz);
      const sCap = new THREE.Mesh(new THREE.CylinderGeometry(3.15, 3.1, 0.34, 6), shelfMat);
      sCap.position.set(sx, -2.28, sz);
      this.root.add(sWall, sCap);

      if (idx % 2 === 0) {
        const shelfTree = createChristmasTree(1.15, { lit: true, gifts: false, snowDusted: true });
        shelfTree.position.set(sx - 1.2, -2.1, sz - 0.8);
        this.root.add(shelfTree);
        this.root.add(buildPine(sx + 1.35, -2.1, sz - 0.5, 0.82));
      } else {
        this.root.add(buildPine(sx - 1.2, -2.1, sz - 0.8, 1.05));
      }

      const snowman = new THREE.Group();
      snowman.position.set(sx + 0.3, -2.1, sz + 0.6);
      snowman.lookAt(0, -2.1, 0);

      const bottom = new THREE.Mesh(new THREE.SphereGeometry(0.56, 12, 10), snowWhiteMat);
      bottom.position.y = 0.45;
      const mid = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 10), snowWhiteMat);
      mid.position.y = 1.16;
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 10), snowWhiteMat);
      head.position.y = 1.72;
      const nose = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.26, 6), carrotMat);
      nose.rotation.x = Math.PI / 2;
      nose.position.set(0, 1.72, 0.36);
      const scarf = new THREE.Mesh(
        new THREE.TorusGeometry(0.29, 0.065, 6, 14),
        new THREE.MeshStandardMaterial({ color: scarfColors[idx % scarfColors.length], roughness: 0.78 })
      );
      scarf.rotation.x = Math.PI / 2;
      scarf.position.y = 1.46;
      snowman.add(bottom, mid, head, nose, scarf);

      for (const side of [-1, 1]) {
        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.042, 6, 6), coalMat);
        eye.position.set(side * 0.11, 1.79, 0.27);
        snowman.add(eye);
        const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.58, 5), woodMat);
        arm.position.set(side * 0.52, 1.38, 0.08);
        arm.rotation.z = side * -0.85;
        snowman.add(arm);
      }

      this.root.add(snowman);
      this.iceDriftProps.push({
        group: snowman,
        baseY: -2.1,
        phase: idx * 1.7,
        bobAmp: 0.09,
        bobSpeed: 3.4,
        tiltAmp: 0.08,
      });
    });

    // Center Hex (id: 0, R=6.2) & 6 Outer Hexes (id: 1..6, R=4.4 @ ring 9.8)
    this.createIceTile(0, 0, 0, 6.2, snowTex, snowBumpTex, crackTex);
    for (let k = 0; k < 6; k++) {
      const a = (k * Math.PI) / 3;
      this.createIceTile(k + 1, Math.cos(a) * 9.8, Math.sin(a) * 9.8, 4.4, snowTex, snowBumpTex, crackTex);
    }

    // 220 falling snowflakes across 56x18x56
    const snowCount = 220;
    const positions = new Float32Array(snowCount * 3);
    for (let i = 0; i < snowCount; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 56;
      positions[i * 3 + 1] = -2.5 + Math.random() * 18;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 56;
    }
    const snowGeo = new THREE.BufferGeometry();
    snowGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const snowMat = new THREE.PointsMaterial({
      color: 0xffffff,
      map: this.createSoftSnowflakeTexture(),
      size: 0.28,
      transparent: true,
      opacity: 0.88,
      alphaTest: 0.02,
      depthWrite: false,
    });
    const snow = new THREE.Points(snowGeo, snowMat);
    this.root.add(snow);
    this.snowPoints = snow;
  }

  private createIceTile(
    id: number,
    x: number,
    z: number,
    radius: number,
    snowTex: THREE.CanvasTexture,
    snowBumpTex: THREE.CanvasTexture,
    crackTex: THREE.CanvasTexture
  ): void {
    const group = new THREE.Group();
    group.position.set(x, -0.7, z);

    const snowTopMat = makePbrMaterial('glacialIceCrystal', {
      map: snowTex,
      bumpMap: snowBumpTex,
      bumpScale: 0.018,
      repeatX: 2,
      repeatY: 2,
      roughness: 0.26,
      metalness: 0.04,
      clearcoat: 0.65,
      clearcoatRoughness: 0.2,
    });
    const upperGlacierMat = makePbrMaterial('glacialIceCrystal', {
      color: 0x52ccfa,
      roughness: 0.16,
      metalness: 0.08,
      clearcoat: 0.8,
      transparent: true,
      opacity: 0.92,
    });
    const midGlacierMat = makePbrMaterial('glacialIceCrystal', {
      color: 0x269fd1,
      roughness: 0.2,
      metalness: 0.08,
      clearcoat: 0.68,
      transparent: true,
      opacity: 0.95,
    });
    const deepGlacierMat = makePbrMaterial('glacialIceCrystal', {
      color: 0x136f99,
      roughness: 0.24,
      metalness: 0.1,
      clearcoat: 0.62,
    });

    // Sculpted beveled snow crust cap flush at world y = 0 (local y = +0.70)
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius * 0.985, 0.24, 6), snowTopMat);
    cap.position.y = 0.58;
    cap.receiveShadow = true;
    cap.castShadow = true;
    group.add(cap);

    const snowRim = new THREE.Mesh(new THREE.CylinderGeometry(radius * 1.02, radius * 0.97, 0.12, 6), snowTopMat);
    snowRim.position.y = 0.48;
    group.add(snowRim);

    // Subsurface cool cyan glacial crystal rim bevel & corner crystal facets strictly beneath snow overhang
    const subRimMat = new THREE.MeshPhysicalMaterial({
      color: 0x7ef3ff,
      emissive: 0x16b8e8,
      emissiveIntensity: 0.34,
      roughness: 0.14,
      clearcoat: 0.92,
      transparent: true,
      opacity: 0.88,
    });
    const crystalBevel = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 1.01, radius * 0.96, 0.09, 6),
      subRimMat
    );
    crystalBevel.position.y = 0.41;
    group.add(crystalBevel);

    const facetGeo = new THREE.OctahedronGeometry(radius * 0.075, 0);
    for (let v = 0; v < 6; v++) {
      const va = (v * Math.PI) / 3;
      const facet = new THREE.Mesh(facetGeo, subRimMat);
      facet.scale.set(0.85, 1.75, 0.85);
      facet.position.set(Math.sin(va) * radius * 0.95, 0.24, Math.cos(va) * radius * 0.95);
      facet.rotation.set(0.2 * Math.cos(va), va, -0.2 * Math.sin(va));
      group.add(facet);
    }

    // Multi-tiered translucent cyan glacier cliffs
    const cliffUpper = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.97, radius * 0.91, 0.48, 6), upperGlacierMat);
    cliffUpper.position.y = 0.2;
    cliffUpper.receiveShadow = true;
    cliffUpper.castShadow = true;
    group.add(cliffUpper);

    const cliffMid = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.91, radius * 0.84, 0.52, 6), midGlacierMat);
    cliffMid.position.y = -0.28;
    cliffMid.receiveShadow = true;
    group.add(cliffMid);

    // Hanging icicle teeth underneath the snow overhang around all 6 hex faces
    const icicleGeo = new THREE.ConeGeometry(radius * 0.085, 0.72, 5);
    for (let f = 0; f < 6; f++) {
      const a0 = (f * Math.PI) / 3;
      const a1 = ((f + 1) * Math.PI) / 3;
      for (const t of [0.28, 0.5, 0.72]) {
        const a = a0 + (a1 - a0) * t;
        const dist = radius * (t === 0.5 ? 0.82 : 0.86);
        const icicle = new THREE.Mesh(icicleGeo, upperGlacierMat);
        icicle.rotation.x = Math.PI;
        icicle.scale.set(1, t === 0.5 ? 1.25 : 0.88, 1);
        icicle.position.set(Math.sin(a) * dist, 0.06, Math.cos(a) * dist);
        group.add(icicle);
      }
    }

    // Submerged deep glacial keel
    const keel = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.84, radius * 0.62, 2.15, 6), deepGlacierMat);
    keel.position.y = -1.58;
    group.add(keel);

    const ledgeGeo = new THREE.ConeGeometry(radius * 0.22, 0.95, 5);
    for (let s = 0; s < 3; s++) {
      const la = (s * Math.PI * 2) / 3 + id * 0.5;
      const ledge = new THREE.Mesh(ledgeGeo, upperGlacierMat);
      ledge.rotation.x = Math.PI;
      ledge.position.set(Math.cos(la) * radius * 0.8, -0.62, Math.sin(la) * radius * 0.8);
      group.add(ledge);
    }

    const collarGeo = new THREE.RingGeometry(radius * 0.82, radius * 1.15, 6);
    collarGeo.rotateX(-Math.PI / 2);
    collarGeo.rotateY(Math.PI / 6);
    const collar = new THREE.Mesh(
      collarGeo,
      new THREE.MeshBasicMaterial({
        color: 0x3ef0ff,
        transparent: true,
        opacity: 0.3,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    collar.position.y = -2.44;
    group.add(collar);

    const crackGeo = new THREE.CircleGeometry(radius * 0.96, 6);
    crackGeo.rotateX(-Math.PI / 2);
    crackGeo.rotateY(Math.PI / 6);
    const crackMesh = new THREE.Mesh(
      crackGeo,
      new THREE.MeshBasicMaterial({
        map: crackTex,
        color: 0x00f5ff,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
      })
    );
    crackMesh.position.y = 0.715;
    crackMesh.visible = false;
    group.add(crackMesh);

    this.root.add(group);
    this.iceTiles.set(id, {
      id,
      baseX: x,
      baseZ: z,
      group,
      capMesh: cap,
      crackMesh,
      active: true,
    });
  }

  private updateIceberg(hazard: HazardSnapshot | null, dt: number, time: number): void {
    if (this.iceWaterShader) {
      this.iceWaterShader.uniforms.uTime.value = time;
    }
    for (const aurora of this.iceAuroraShaders) {
      aurora.uniforms.uTime.value = time;
    }
    if (this.iceBeaconGroup) {
      this.iceBeaconGroup.rotation.y = time * 1.15;
    }
    if (this.iceBeaconMat) {
      this.iceBeaconMat.emissiveIntensity = 1.15 + 0.55 * Math.sin(time * 2.1);
    }

    for (const prop of this.iceDriftProps) {
      prop.group.position.y = prop.baseY + Math.sin(time * prop.bobSpeed + prop.phase) * prop.bobAmp;
      prop.group.rotation.z = Math.sin(time * 1.3 + prop.phase) * prop.tiltAmp;
    }

    if (this.snowPoints) {
      const pos = this.snowPoints.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        let y = pos.getY(i) - dt * 1.45;
        let x = pos.getX(i) + Math.sin(time + i) * dt * 0.38;
        if (y < -2.5) {
          y = 15.5;
          x = (Math.random() - 0.5) * 56;
        }
        pos.setXY(i, x, y);
      }
      pos.needsUpdate = true;
    }

    if (hazard?.map !== 'iceberg') return;

    for (const tileState of hazard.tiles) {
      const visual = this.iceTiles.get(tileState.id);
      if (!visual) continue;

      if (tileState.state === 'gone') {
        visual.group.visible = false;
        visual.active = false;
        continue;
      }

      visual.group.visible = true;
      visual.active = tileState.state === 'solid' || tileState.state === 'shaking';

      if (tileState.state === 'shaking') {
        const jx = Math.sin(time * 42 + tileState.id) * 0.095;
        const jz = Math.cos(time * 37 + tileState.id) * 0.095;
        visual.group.position.set(visual.baseX + jx, -0.7, visual.baseZ + jz);
        visual.group.rotation.set(Math.sin(time * 30) * 0.045, 0, Math.cos(time * 28) * 0.045);
        visual.crackMesh.visible = true;
        const mat = visual.crackMesh.material as THREE.MeshBasicMaterial;
        mat.opacity = 0.55 + 0.45 * Math.abs(Math.sin(time * 12));
        mat.color.setHex(Math.sin(time * 14) > 0 ? 0x00f5ff : 0xff595e);
      } else if (tileState.state === 'sinking') {
        visual.group.position.set(visual.baseX, -0.7 + tileState.sinkY, visual.baseZ);
        visual.group.rotation.set(0.18, 0, Math.sin(tileState.id) * 0.22);
        visual.crackMesh.visible = true;
      } else {
        visual.group.position.set(visual.baseX, -0.7, visual.baseZ);
        visual.group.rotation.set(0, 0, 0);
        visual.crackMesh.visible = false;
      }
    }
  }

  // =========================================================================
  // MAP 3: SKYWING (Locked 21.2 x 5.4 fuselage, 7.2 x 23.2 wings, 4 engines)
  // =========================================================================
  private buildSkywing(): void {
    const planeGroup = new THREE.Group();
    this.root.add(planeGroup);
    this.planeGroup = planeGroup;

    const { map: creamPanelTex, bumpMap: creamBumpTex } = this.createAircraftPanelTextures(
      '#f6efe2',
      'rgba(155, 132, 110, 0.38)',
      6,
      2
    );
    const { map: redPanelTex, bumpMap: redBumpTex } = this.createAircraftPanelTextures(
      '#df395f',
      'rgba(82, 12, 30, 0.36)',
      3,
      6,
      true
    );
    const roundelTex = this.createWingRoundelTexture();
    const cargoStencilTex = this.createCargoHatchStencilTexture();
    const blurTex = this.createPropBlurTexture();

    const creamMat = makePbrMaterial('rivetedNavalSteel', {
      map: creamPanelTex,
      bumpMap: creamBumpTex,
      bumpScale: 0.022,
      repeatX: 2,
      repeatY: 2,
      roughness: 0.34,
      metalness: 0.36,
      clearcoat: 0.35,
    });
    const redMat = makePbrMaterial('rivetedNavalSteel', {
      map: redPanelTex,
      bumpMap: redBumpTex,
      bumpScale: 0.024,
      repeatX: 2,
      repeatY: 2,
      roughness: 0.36,
      metalness: 0.3,
      clearcoat: 0.35,
    });
    const plainRedMat = makePbrMaterial('ceramicGlazeBrass', { color: 0xdf395f, roughness: 0.38, metalness: 0.22 });
    const walkStripMat = makePbrMaterial('brushedSciFiCarbon', { color: 0x262b33, roughness: 0.85, metalness: 0.12 });
    const darkMetalMat = makePbrMaterial('rivetedNavalSteel', { color: 0x222730, roughness: 0.28, metalness: 0.82 });
    const chromeMat = makePbrMaterial('brushedGoldMetal', { color: 0xd0dae6, roughness: 0.18, metalness: 0.9 });
    const canopyGlassMat = new THREE.MeshPhysicalMaterial({
      color: 0x204d69,
      emissive: 0x164a66,
      emissiveIntensity: 0.25,
      roughness: 0.08,
      metalness: 0.42,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      transparent: true,
      opacity: 0.78,
    });
    const windowMat = new THREE.MeshStandardMaterial({
      color: 0x8be9fd,
      emissive: 0x2ec4b6,
      emissiveIntensity: 0.35,
      roughness: 0.12,
      metalness: 0.28,
    });
    const dashGlowMat = new THREE.MeshStandardMaterial({
      color: 0x6fffe9,
      emissive: 0x1ae5be,
      emissiveIntensity: 1.35,
      roughness: 0.25,
    });
    const dashAmberMat = new THREE.MeshStandardMaterial({
      color: 0xffd166,
      emissive: 0xff9f1c,
      emissiveIntensity: 1.25,
      roughness: 0.25,
    });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xffd166, roughness: 0.28, metalness: 0.58 });

    // Fuselage: Box (21.2 x 1.2 x 5.4) at (0, -0.6, 0) (top y = 0)
    const fuselage = new THREE.Mesh(new THREE.BoxGeometry(21.2, 1.2, 5.4), creamMat);
    fuselage.position.set(0, -0.6, 0);
    fuselage.receiveShadow = true;
    fuselage.castShadow = true;
    planeGroup.add(fuselage);
    this.floorMeshes.push(fuselage);

    const cargoHatchDecal = new THREE.Mesh(
      new THREE.PlaneGeometry(6.8, 3.4),
      new THREE.MeshBasicMaterial({ map: cargoStencilTex, transparent: true, depthWrite: false })
    );
    cargoHatchDecal.rotation.x = -Math.PI / 2;
    cargoHatchDecal.position.set(-0.4, 0.004, 0);
    planeGroup.add(cargoHatchDecal);

    const underBelly = new THREE.Mesh(new THREE.CylinderGeometry(2.62, 2.62, 20.8, 20), plainRedMat);
    underBelly.rotation.z = Math.PI / 2;
    underBelly.scale.set(0.44, 1, 1);
    underBelly.position.set(0, -1.28, 0);
    planeGroup.add(underBelly);

    const sideStripeGeo = new THREE.BoxGeometry(20.6, 0.24, 0.06);
    const sideWinGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.08, 12);
    for (const side of [-1, 1]) {
      const stripe = new THREE.Mesh(sideStripeGeo, plainRedMat);
      stripe.position.set(0, -0.52, side * 2.71);
      planeGroup.add(stripe);

      for (const wx of [-5.2, -3.2, -1.2, 1.2, 3.2, 5.2]) {
        const sw = new THREE.Mesh(sideWinGeo, windowMat);
        sw.rotation.x = Math.PI / 2;
        sw.position.set(wx, -0.26, side * 2.71);
        planeGroup.add(sw);
      }
    }

    // Nose cone & 3-blade nose prop + radial blur disc
    const nose = new THREE.Mesh(new THREE.SphereGeometry(2.55, 18, 14), plainRedMat);
    nose.scale.set(0.95, 0.2, 1.0);
    nose.position.set(10.6, -0.62, 0);
    planeGroup.add(nose);

    const noseSpinner = new THREE.Mesh(new THREE.ConeGeometry(0.38, 0.68, 12), goldMat);
    noseSpinner.rotation.z = -Math.PI / 2;
    noseSpinner.position.set(13.15, -0.58, 0);
    planeGroup.add(noseSpinner);

    const blurMat = new THREE.MeshBasicMaterial({
      map: blurTex,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    const frontProp = new THREE.Group();
    frontProp.position.set(12.92, -0.58, 0);
    const noseBladeGeo = new THREE.BoxGeometry(0.08, 2.35, 0.22);
    for (let b = 0; b < 3; b++) {
      const blade = new THREE.Mesh(noseBladeGeo, darkMetalMat);
      blade.rotation.x = (b * Math.PI * 2) / 3;
      frontProp.add(blade);
    }
    planeGroup.add(frontProp);
    this.propellers.push(frontProp);

    const frontBlurDisc = new THREE.Mesh(new THREE.CircleGeometry(1.32, 24), blurMat);
    frontBlurDisc.rotation.y = Math.PI / 2;
    frontBlurDisc.position.set(12.93, -0.58, 0);
    planeGroup.add(frontBlurDisc);
    this.propBlurDiscs.push(frontBlurDisc);

    // Wings: Box (7.2 x 0.9 x 23.2) at (0, -0.458, 0) (top y = -0.008)
    const wings = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.9, 23.2), redMat);
    wings.position.set(0, -0.458, 0);
    wings.receiveShadow = true;
    wings.castShadow = true;
    planeGroup.add(wings);
    this.floorMeshes.push(wings);

    const leadingEdge = new THREE.Mesh(new THREE.CylinderGeometry(0.39, 0.39, 23.1, 14), plainRedMat);
    leadingEdge.rotation.x = Math.PI / 2;
    leadingEdge.position.set(3.56, -0.46, 0);
    leadingEdge.castShadow = true;
    planeGroup.add(leadingEdge);

    // Wing-walks, under-wing flap actuators, roundels, upswept wingtips + glowing nav beacons, 4 engines
    const roundelGeo = new THREE.CylinderGeometry(1.25, 1.25, 0.016, 24);
    const roundelMat = new THREE.MeshStandardMaterial({ map: roundelTex, roughness: 0.36, metalness: 0.25 });
    const wingWalkGeo = new THREE.BoxGeometry(3.8, 0.014, 0.78);
    const wingTipStripeGeo = new THREE.BoxGeometry(1.4, 0.014, 1.8);
    const actuatorPodGeo = new THREE.ConeGeometry(0.18, 1.55, 8);
    const engineCowlingGeo = new THREE.CylinderGeometry(0.42, 0.44, 1.38, 16);
    const radialFaceGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.08, 14);
    const exhaustRingGeo = new THREE.TorusGeometry(0.4, 0.055, 8, 16);
    const spinnerGeo = new THREE.ConeGeometry(0.24, 0.44, 10);
    const wingBladeGeo = new THREE.BoxGeometry(0.06, 1.72, 0.16);
    const blurDiscGeo = new THREE.CircleGeometry(0.95, 22);

    for (const side of [-1, 1]) {
      const walkStrip = new THREE.Mesh(wingWalkGeo, walkStripMat);
      walkStrip.position.set(-0.2, -0.002, side * 3.85);
      walkStrip.receiveShadow = true;
      planeGroup.add(walkStrip);

      const wingStripe = new THREE.Mesh(wingTipStripeGeo, creamMat);
      wingStripe.position.set(0, -0.002, side * 9.8);
      wingStripe.receiveShadow = true;
      planeGroup.add(wingStripe);

      const roundel = new THREE.Mesh(roundelGeo, roundelMat);
      roundel.position.set(-0.2, -0.002, side * 6.8);
      roundel.receiveShadow = true;
      planeGroup.add(roundel);

      // Under-wing streamlined flap actuator fairings + riveted aluminum trailing-edge ailerons (strictly y <= -0.1)
      for (const az of [4.2, 6.8, 9.4]) {
        const actuator = new THREE.Mesh(actuatorPodGeo, darkMetalMat);
        actuator.rotation.z = Math.PI / 2;
        actuator.position.set(-3.45, -0.68, side * az);
        planeGroup.add(actuator);
      }
      const aileron = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.18, 3.85), creamMat);
      aileron.position.set(-3.72, -0.32, side * 9.1);
      aileron.rotation.z = 0.08;
      const flapPanel = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.2, 3.6), creamMat);
      flapPanel.position.set(-3.7, -0.34, side * 4.8);
      flapPanel.rotation.z = 0.05;
      planeGroup.add(aileron, flapPanel);

      // Upswept winglet at |z| = 11.75 (outside walkable ±11.6 wing span)
      const winglet = new THREE.Mesh(new THREE.BoxGeometry(3.6, 1.38, 0.24), plainRedMat);
      winglet.position.set(-0.4, 0.2, side * 11.75);
      winglet.rotation.x = side * -0.24;
      winglet.castShadow = true;
      planeGroup.add(winglet);

      // Port (red, -Z) / Starboard (green, +Z) blinking navigation beacon + additive glow halo
      const beaconColor = side < 0 ? 0xff2a4b : 0x20f070;
      const beaconMat = new THREE.MeshStandardMaterial({
        color: beaconColor,
        emissive: beaconColor,
        emissiveIntensity: 1.8,
        roughness: 0.18,
      });
      const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), beaconMat);
      beacon.position.set(-0.4, 0.9, side * 11.92);
      planeGroup.add(beacon);
      this.skyWingBeacons.push(beaconMat);

      const beaconHalo = new THREE.Mesh(
        new THREE.SphereGeometry(0.45, 10, 8),
        new THREE.MeshBasicMaterial({
          color: beaconColor,
          transparent: true,
          opacity: 0.22,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      beaconHalo.position.copy(beacon.position);
      planeGroup.add(beaconHalo);

      // 4 detailed wing-mounted radial engines (z = ±4.8 and z = ±8.6)
      for (const ezMag of [4.8, 8.6]) {
        const ez = side * ezMag;
        const cowling = new THREE.Mesh(engineCowlingGeo, darkMetalMat);
        cowling.rotation.z = Math.PI / 2;
        cowling.position.set(3.92, -0.48, ez);
        cowling.castShadow = true;
        planeGroup.add(cowling);

        const radialCore = new THREE.Mesh(radialFaceGeo, chromeMat);
        radialCore.rotation.z = Math.PI / 2;
        radialCore.position.set(4.54, -0.48, ez);
        planeGroup.add(radialCore);

        const exhaustRing = new THREE.Mesh(exhaustRingGeo, chromeMat);
        exhaustRing.rotation.y = Math.PI / 2;
        exhaustRing.position.set(4.56, -0.48, ez);
        planeGroup.add(exhaustRing);

        const spinner = new THREE.Mesh(spinnerGeo, goldMat);
        spinner.rotation.z = -Math.PI / 2;
        spinner.position.set(4.82, -0.48, ez);
        planeGroup.add(spinner);

        const prop = new THREE.Group();
        prop.position.set(4.68, -0.48, ez);
        for (let b = 0; b < 3; b++) {
          const blade = new THREE.Mesh(wingBladeGeo, darkMetalMat);
          blade.rotation.x = (b * Math.PI * 2) / 3;
          prop.add(blade);
        }
        planeGroup.add(prop);
        this.propellers.push(prop);

        const blurDisc = new THREE.Mesh(blurDiscGeo, blurMat);
        blurDisc.rotation.y = Math.PI / 2;
        blurDisc.position.set(4.69, -0.48, ez);
        planeGroup.add(blurDisc);
        this.propBlurDiscs.push(blurDisc);
      }
    }

    // Tail Stabilizer: Box (4.4 x 0.8 x 9.6) at (-8.8, -0.2, 0) (top y = 0.2)
    const tail = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.8, 9.6), creamMat);
    tail.position.set(-8.8, -0.2, 0);
    tail.receiveShadow = true;
    tail.castShadow = true;
    planeGroup.add(tail);
    this.floorMeshes.push(tail);

    const tailTrim = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.018, 9.4), plainRedMat);
    tailTrim.position.set(-9.9, 0.209, 0);
    tailTrim.receiveShadow = true;
    planeGroup.add(tailTrim);

    const finShape = new THREE.Shape();
    finShape.moveTo(-1.8, 0);
    finShape.lineTo(1.5, 0);
    finShape.lineTo(-0.35, 3.05);
    finShape.lineTo(-1.75, 3.05);
    finShape.closePath();

    const finGeo = new THREE.ExtrudeGeometry(finShape, { depth: 0.36, bevelEnabled: false });
    finGeo.translate(0, 0, -0.18);
    const tailFin = new THREE.Mesh(finGeo, plainRedMat);
    tailFin.position.set(-9.2, 0.2, 0);
    tailFin.castShadow = true;
    tailFin.receiveShadow = true;
    planeGroup.add(tailFin);

    const finStripe = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.28, 0.39), goldMat);
    finStripe.position.set(-9.8, 2.35, 0);
    planeGroup.add(finStripe);

    // Cockpit cabin: Box (3.2 x 1.1 x 3.2) at (7.6, 0.55, 0) (top y = 1.1)
    const cockpit = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.1, 3.2), plainRedMat);
    cockpit.position.set(7.6, 0.55, 0);
    cockpit.castShadow = true;
    cockpit.receiveShadow = true;
    planeGroup.add(cockpit);
    this.floorMeshes.push(cockpit);

    const cockpitRoofTrim = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.03, 3.0), creamMat);
    cockpitRoofTrim.position.set(7.6, 1.1, 0);
    cockpitRoofTrim.receiveShadow = true;
    planeGroup.add(cockpitRoofTrim);

    // Dark reflective multi-pane cockpit canopy + warm amber interior glass glow + avionics dash
    const cockpitDash = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.44, 2.48), dashAmberMat);
    cockpitDash.position.set(9.1, 0.58, 0);
    const cockpitWarmCore = new THREE.Mesh(
      new THREE.BoxGeometry(1.45, 0.48, 2.52),
      new THREE.MeshStandardMaterial({
        color: 0xffe29c,
        emissive: 0xffa834,
        emissiveIntensity: 1.18,
        roughness: 0.3,
      })
    );
    cockpitWarmCore.position.set(8.2, 0.64, 0);
    planeGroup.add(cockpitDash, cockpitWarmCore);

    for (const dz of [-0.68, 0, 0.68]) {
      const mfd = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.24, 0.42), dashGlowMat);
      mfd.position.set(9.16, 0.62, dz);
      planeGroup.add(mfd);
    }

    const mullionGeo = new THREE.BoxGeometry(0.1, 0.68, 0.09);
    for (const mz of [-1.22, -0.41, 0.41, 1.22]) {
      const mullion = new THREE.Mesh(mullionGeo, darkMetalMat);
      mullion.position.set(9.21, 0.64, mz);
      mullion.rotation.z = -0.14;
      planeGroup.add(mullion);
    }

    const frontGlassGeo = new THREE.BoxGeometry(0.08, 0.62, 0.68);
    for (const wz of [-0.82, 0, 0.82]) {
      const pane = new THREE.Mesh(frontGlassGeo, canopyGlassMat);
      pane.position.set(9.22, 0.64, wz);
      pane.rotation.z = -0.14;
      planeGroup.add(pane);
    }

    const sideGlassGeo = new THREE.BoxGeometry(1.18, 0.46, 0.08);
    for (const side of [-1, 1]) {
      const sidePane = new THREE.Mesh(sideGlassGeo, canopyGlassMat);
      sidePane.position.set(7.9, 0.66, side * 1.61);
      planeGroup.add(sidePane);
    }

    const roofAntenna = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.04, 0.75, 6), darkMetalMat);
    roofAntenna.position.set(6.55, 1.46, 0);
    roofAntenna.rotation.z = 0.25;
    planeGroup.add(roofAntenna);

    // Multi-Tone Volumetric Cloud Sea:
    // 1) Endless GLSL cream-to-periwinkle undulating cloud floor below (y = -32)
    const cloudFloorGeo = new THREE.PlaneGeometry(280, 280, 48, 48);
    cloudFloorGeo.rotateX(-Math.PI / 2);
    this.skyCloudFloorShader = this.createCloudFloorShaderMaterial();
    const cloudFloor = new THREE.Mesh(cloudFloorGeo, this.skyCloudFloorShader);
    cloudFloor.position.y = -32;
    this.root.add(cloudFloor);

    // 2) Two-tone volumetric cloud puffs (sunlit cream tops + periwinkle shaded undersides)
    const cloudCreamMat = new THREE.MeshStandardMaterial({ color: 0xfff9ee, roughness: 0.9, metalness: 0 });
    const cloudShadowMat = new THREE.MeshStandardMaterial({ color: 0xaec5ea, roughness: 0.94, metalness: 0 });
    const cirrusMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    });
    const puffGeo = new THREE.SphereGeometry(1.4, 10, 8);

    // Deep sculpted cloud carpet clusters
    for (let i = 0; i < 12; i++) {
      const cg = new THREE.Group();
      for (let p = 0; p < 4; p++) {
        const sc = 2.6 + ((i + p) % 3) * 0.9;
        const under = new THREE.Mesh(puffGeo, cloudShadowMat);
        under.scale.set(1.7 * sc, 0.58 * sc, 1.3 * sc);
        under.position.set((p - 1.5) * 3.8, (p % 2) * 0.6 - 0.7, ((i + p) % 2 - 0.5) * 2.4);
        cg.add(under);

        const top = new THREE.Mesh(puffGeo, cloudCreamMat);
        top.scale.set(1.52 * sc, 0.6 * sc, 1.15 * sc);
        top.position.set((p - 1.5) * 3.8, (p % 2) * 0.7 + 0.35, ((i + p) % 2 - 0.5) * 2.4);
        cg.add(top);
      }
      cg.position.set((Math.random() - 0.5) * 170, -18 - Math.random() * 9, (Math.random() - 0.5) * 130);
      this.root.add(cg);
      this.clouds.push({ group: cg, speed: 6.5 + Math.random() * 3.5, span: 90, zRange: 130 });
    }

    // Rushing mid-level two-tone clouds
    for (let i = 0; i < 14; i++) {
      const cg = new THREE.Group();
      const puffCount = 3 + (i % 3);
      for (let p = 0; p < puffCount; p++) {
        const sc = 1.15 + ((i + p) % 3) * 0.55;
        const under = new THREE.Mesh(puffGeo, cloudShadowMat);
        under.scale.set(1.48 * sc, 0.64 * sc, 1.14 * sc);
        under.position.set((p - 1) * 2.1, (p % 2) * 0.5 - 0.38, ((i + p) % 2 - 0.5) * 1.4);
        cg.add(under);

        const top = new THREE.Mesh(puffGeo, cloudCreamMat);
        top.scale.set(1.36 * sc, 0.68 * sc, 1.05 * sc);
        top.position.set((p - 1) * 2.1, (p % 2) * 0.6 + 0.2, ((i + p) % 2 - 0.5) * 1.4);
        cg.add(top);
      }
      cg.position.set((Math.random() - 0.5) * 140, -4.5 - Math.random() * 8.5, (Math.random() - 0.5) * 100);
      this.root.add(cg);
      this.clouds.push({ group: cg, speed: 17 + Math.random() * 9, span: 75, zRange: 100 });
    }

    // Tall majestic cumulus cloud towers in the distant horizon
    for (let i = 0; i < 8; i++) {
      const cg = new THREE.Group();
      for (let tier = 0; tier < 4; tier++) {
        const sc = (3.4 - tier * 0.55) * 1.15;
        const puff = new THREE.Mesh(puffGeo, tier === 0 ? cloudShadowMat : cloudCreamMat);
        puff.scale.set(1.3 * sc, 1.05 * sc, 1.15 * sc);
        puff.position.set((tier % 2 - 0.5) * 2.4, tier * 3.8, ((i + tier) % 2 - 0.5) * 1.8);
        cg.add(puff);
      }
      cg.position.set(-95 + (i / 8) * 190, -14, -55 - (i % 3) * 18);
      this.root.add(cg);
      this.clouds.push({ group: cg, speed: 4.5 + (i % 3) * 1.4, span: 105, zRange: 70 });
    }

    // High wispy cirrus streaks
    const cirrusGeo = new THREE.SphereGeometry(2.2, 8, 6);
    for (let i = 0; i < 8; i++) {
      const cg = new THREE.Group();
      for (let p = 0; p < 2; p++) {
        const wisp = new THREE.Mesh(cirrusGeo, cirrusMat);
        wisp.scale.set(3.8 + p * 0.8, 0.22, 0.85);
        wisp.position.set(p * 6.5, p * 0.4, p * 1.1);
        cg.add(wisp);
      }
      cg.position.set((Math.random() - 0.5) * 160, 15 + Math.random() * 10, -25 - Math.random() * 65);
      this.root.add(cg);
      this.clouds.push({ group: cg, speed: 22 + Math.random() * 8, span: 85, zRange: 70 });
    }

    // 26 wind-streak ribbons spanning ±15 across wings
    const ribbonGeo = new THREE.PlaneGeometry(4.2, 0.12);
    ribbonGeo.rotateX(-Math.PI / 2);
    const ribbonMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    for (let i = 0; i < 26; i++) {
      const mesh = new THREE.Mesh(ribbonGeo.clone(), ribbonMat.clone());
      const offset = new THREE.Vector3(
        (Math.random() - 0.5) * 30,
        0.35 + Math.random() * 2.5,
        (Math.random() - 0.5) * 30
      );
      mesh.position.copy(offset);
      this.root.add(mesh);
      this.windRibbons.push({ mesh, offset, speedScale: 0.8 + Math.random() * 0.65 });
    }
    ribbonGeo.dispose();
    ribbonMat.dispose();

    // High-altitude sunlit volumetric god-ray beams slanting across wings
    for (const [rx, ry, rz] of [
      [-7.5, 8.5, -3.5],
      [1.5, 9.2, -2.0],
      [10.0, 8.5, -4.0],
    ]) {
      this.addGodRayShaft({
        x: rx,
        y: ry,
        z: rz,
        topR: 1.4,
        botR: 4.2,
        height: 19,
        rotZ: -0.32,
        rotX: 0.18,
        color: 0xfff0c2,
        opacity: 0.12,
      });
    }

    // Monumental Golden-Sunlit Cumulonimbus Anvil Cloud Canyons (r = 65..125m)
    const anvilGoldMat = new THREE.MeshStandardMaterial({ color: 0xfff1d6, roughness: 0.88 });
    const anvilBaseMat = new THREE.MeshStandardMaterial({ color: 0xb6c7e8, roughness: 0.92 });
    const anvilGeo = new THREE.CylinderGeometry(16, 8, 18, 10);
    const anvilCapGeo = new THREE.SphereGeometry(15, 10, 8);
    for (const [ax, ay, az, sc] of [
      [-86, -12, -74, 1.35],
      [88, -10, -78, 1.4],
      [-115, -4, -18, 1.2],
      [115, -4, -18, 1.2],
      [0, -14, -105, 1.65],
    ]) {
      const ag = new THREE.Group();
      ag.position.set(ax, ay, az);
      ag.scale.setScalar(sc);
      const col = new THREE.Mesh(anvilGeo, anvilBaseMat);
      col.position.y = 8;
      const top1 = new THREE.Mesh(anvilCapGeo, anvilGoldMat);
      top1.scale.set(1.65, 0.55, 1.2);
      top1.position.y = 19;
      ag.add(col, top1);
      this.root.add(ag);
    }

    // 2 Sleek Escort Jet Fighters banking gracefully off the wingtips with glowing afterburners
    const jetBodyMat = new THREE.MeshStandardMaterial({ color: 0xdce4ed, roughness: 0.32, metalness: 0.65 });
    const jetTrimMat = new THREE.MeshStandardMaterial({ color: 0xd62828, roughness: 0.42, metalness: 0.3 });
    const jetGlassMat = new THREE.MeshStandardMaterial({
      color: 0x6ce8ff,
      emissive: 0x20a4f3,
      emissiveIntensity: 0.7,
      roughness: 0.12,
    });
    for (const side of [-1, 1] as const) {
      const jg = new THREE.Group();
      const fuselage = new THREE.Mesh(new THREE.ConeGeometry(0.45, 5.2, 8), jetBodyMat);
      fuselage.rotation.z = -Math.PI / 2;
      const deltaWing = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.08, 4.4), jetBodyMat);
      deltaWing.position.set(-0.5, 0, 0);
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.45, 0.1, 0.45), jetTrimMat);
      stripe.position.set(-0.5, 0.02, side * 1.4);
      const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.38, 10, 8), jetGlassMat);
      canopy.scale.set(2.2, 0.85, 0.9);
      canopy.position.set(0.6, 0.32, 0);
      const fin = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.95, 0.08), jetTrimMat);
      fin.position.set(-1.8, 0.55, 0);
      const flameMat = new THREE.MeshBasicMaterial({
        color: 0xff9f1c,
        transparent: true,
        opacity: 0.82,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const burner = new THREE.Mesh(new THREE.ConeGeometry(0.28, 2.2, 8), flameMat);
      burner.rotation.z = Math.PI / 2;
      burner.position.set(-3.4, 0, 0);
      jg.add(fuselage, deltaWing, stripe, canopy, fin, burner);
      this.root.add(jg);
      this.skyEscortJets.push({ group: jg, side, flameMat, phase: side > 0 ? 0 : Math.PI });
    }
  }

  private updateSkywing(hazard: HazardSnapshot | null, dt: number, time: number): void {
    if (this.skyCloudFloorShader) {
      this.skyCloudFloorShader.uniforms.uTime.value = time;
    }
    for (const prop of this.propellers) {
      prop.rotation.x += dt * 32;
    }
    for (const disc of this.propBlurDiscs) {
      disc.rotation.z += dt * 16;
    }
    for (let i = 0; i < this.skyWingBeacons.length; i++) {
      const pulse = Math.sin(time * 6.5 + i * Math.PI) > 0.35 ? 2.2 : 0.25;
      this.skyWingBeacons[i].emissiveIntensity = pulse;
    }

    for (const cloud of this.clouds) {
      cloud.group.position.x -= cloud.speed * dt;
      if (cloud.group.position.x < -cloud.span) {
        cloud.group.position.x = cloud.span;
        cloud.group.position.z =
          cloud.zRange === 70 ? -28 - Math.random() * 62 : (Math.random() - 0.5) * cloud.zRange;
      }
    }

    let targetTiltZ = 0;
    let windX = 0;
    let windZ = 0;
    let windStrength = 0;
    if (hazard?.map === 'skywing') {
      targetTiltZ = hazard.planeTiltZ;
      windX = hazard.windX;
      windZ = hazard.windZ;
      windStrength = hazard.windStrength;
    }

    if (this.planeGroup) {
      this.currentPlaneTiltZ += (targetTiltZ - this.currentPlaneTiltZ) * Math.min(1, dt * 6);
      this.planeGroup.rotation.x = this.currentPlaneTiltZ;
    }

    const activeGust = windStrength > 0.5;
    const wLen = Math.hypot(windX, windZ) || 1;
    const dirX = windX / wLen;
    const dirZ = windZ / wLen;
    const ribbonYaw = Math.atan2(dirZ, dirX);

    for (const r of this.windRibbons) {
      const mat = r.mesh.material as THREE.MeshBasicMaterial;
      if (!activeGust) {
        mat.opacity = Math.max(0, mat.opacity - dt * 2.5);
        continue;
      }
      mat.opacity = Math.min(0.68, windStrength / 13);
      const speed = (12 + windStrength * 1.45) * r.speedScale;
      r.offset.x += dirX * speed * dt;
      r.offset.z += dirZ * speed * dt;
      if (Math.abs(r.offset.x) > 15) r.offset.x = -Math.sign(r.offset.x) * 15;
      if (Math.abs(r.offset.z) > 15) r.offset.z = -Math.sign(r.offset.z) * 15;
      r.mesh.position.copy(r.offset);
      r.mesh.rotation.y = -ribbonYaw;
    }
  }

  // =========================================================================
  // MAP 4: TRAIN ("Tàu Hỏa Tốc Hành" — 3 Pullman Cars + Gantry Hazard)
  // =========================================================================
  private buildTrain(): void {
    const { map: roofTex, bumpMap: roofBumpTex } = this.createTrainRoofTextures();
    const sideTex = this.createTrainCarSideTexture();
    const { map: rockTex, bumpMap: rockBumpTex } = this.createCanyonRockTextures();
    const chevronTex = this.createHazardChevronTexture();

    const roofMat = makePbrMaterial('rivetedNavalSteel', {
      map: roofTex,
      bumpMap: roofBumpTex,
      bumpScale: 0.025,
      repeatX: 2,
      repeatY: 2,
      roughness: 0.48,
      metalness: 0.42,
    });
    const crimsonMat = makePbrMaterial('ceramicGlazeBrass', { color: 0x9e2131, roughness: 0.4, metalness: 0.24 });
    const carSideMat = new THREE.MeshStandardMaterial({ map: sideTex, roughness: 0.42, metalness: 0.2 });
    const darkIronMat = makePbrMaterial('rivetedNavalSteel', { color: 0x1e2228, roughness: 0.4, metalness: 0.68 });
    const steelMat = makePbrMaterial('rivetedNavalSteel', { color: 0x8994a2, roughness: 0.26, metalness: 0.82 });
    const brassMat = makePbrMaterial('brushedGoldMetal', { roughness: 0.24, metalness: 0.86 });
    const goldMat = makePbrMaterial('brushedGoldMetal', { color: 0xffd166, roughness: 0.28, metalness: 0.72 });
    const rubberMat = new THREE.MeshStandardMaterial({ color: 0x1a1c20, roughness: 0.9, metalness: 0.05 });
    const windowGlowMat = new THREE.MeshStandardMaterial({
      color: 0xffe49c,
      emissive: 0xffa834,
      emissiveIntensity: 1.15,
      roughness: 0.22,
    });
    const chevronMat = new THREE.MeshStandardMaterial({ map: chevronTex, roughness: 0.5, metalness: 0.16 });
    const woodTieMat = makePbrMaterial('agedOakPlanks', { color: 0x563926, roughness: 0.84, metalness: 0.04 });
    const rockMat = makePbrMaterial('carvedVolcanicBasalt', {
      map: rockTex,
      bumpMap: rockBumpTex,
      bumpScale: 0.04,
      repeatX: 4,
      repeatY: 2,
      roughness: 0.86,
      metalness: 0.04,
    });

    const trainGroup = new THREE.Group();
    this.root.add(trainGroup);
    this.trainGroup = trainGroup;

    // Helper for multi-material train car (top=roofMat, sides=carSideMat, ends=crimsonMat)
    const makeCarMaterials = (): THREE.Material[] => [
      crimsonMat, // +X
      crimsonMat, // -X
      roofMat, // +Y
      darkIronMat, // -Y
      carSideMat, // +Z
      carSideMat, // -Z
    ];

    // 1) Front Locomotive Deck: Box(8.2, 1.6, 6.4) at (9.2, -0.8, 0) (top y = 0)
    const makeLocoMaterials = (): THREE.Material[] => [
      darkIronMat,
      crimsonMat,
      roofMat,
      darkIronMat,
      darkIronMat,
      darkIronMat,
    ];
    const frontCar = new THREE.Mesh(new THREE.BoxGeometry(8.2, 1.6, 6.4), makeLocoMaterials());
    frontCar.position.set(9.2, -0.8, 0);
    frontCar.castShadow = true;
    frontCar.receiveShadow = true;
    trainGroup.add(frontCar);
    this.floorMeshes.push(frontCar);

    // Locomotive side crimson skirt band, brass boiler pipe & engine portholes
    const locoBandGeo = new THREE.BoxGeometry(8.0, 0.32, 0.08);
    const locoPipeGeo = new THREE.CylinderGeometry(0.075, 0.075, 7.6, 8);
    const locoPortFrameGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.1, 12);
    const locoPortGlassGeo = new THREE.CylinderGeometry(0.2, 0.2, 0.12, 10);
    for (const side of [-1, 1]) {
      const band = new THREE.Mesh(locoBandGeo, crimsonMat);
      band.position.set(9.2, -1.25, side * 3.21);
      trainGroup.add(band);

      const sidePipe = new THREE.Mesh(locoPipeGeo, brassMat);
      sidePipe.rotation.z = Math.PI / 2;
      sidePipe.position.set(9.2, -0.58, side * 3.24);
      trainGroup.add(sidePipe);

      for (const px of [9.6, 11.6]) {
        const pf = new THREE.Mesh(locoPortFrameGeo, brassMat);
        pf.rotation.x = Math.PI / 2;
        pf.position.set(px, -0.88, side * 3.21);
        trainGroup.add(pf);

        const pg = new THREE.Mesh(locoPortGlassGeo, windowGlowMat);
        pg.rotation.x = Math.PI / 2;
        pg.position.set(px, -0.88, side * 3.22);
        trainGroup.add(pg);
      }
    }

    // 2) Engine Cab Roof: Box(3.0, 1.0, 5.2) at (6.8, 0.5, 0) (top y = 1.0)
    const cabRoof = new THREE.Mesh(new THREE.BoxGeometry(3.0, 1.0, 5.2), roofMat);
    cabRoof.position.set(6.8, 0.5, 0);
    cabRoof.castShadow = true;
    cabRoof.receiveShadow = true;
    trainGroup.add(cabRoof);
    this.floorMeshes.push(cabRoof);

    // Cab side windows & brass grab rails
    for (const side of [-1, 1]) {
      const cabWin = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.48, 0.08), windowGlowMat);
      cabWin.position.set(6.8, 0.52, side * 2.61);
      trainGroup.add(cabWin);

      const trimBar = new THREE.Mesh(new THREE.BoxGeometry(2.96, 0.1, 0.08), brassMat);
      trimBar.position.set(6.8, 0.16, side * 2.61);
      trainGroup.add(trimBar);
    }

    // 3) Middle Passenger Car: Box(9.6, 1.6, 6.4) at (0, -0.8, 0) (top y = 0)
    const midCar = new THREE.Mesh(new THREE.BoxGeometry(9.6, 1.6, 6.4), makeCarMaterials());
    midCar.position.set(0, -0.8, 0);
    midCar.castShadow = true;
    midCar.receiveShadow = true;
    trainGroup.add(midCar);
    this.floorMeshes.push(midCar);

    // 4) Rear Caboose Deck: Box(8.2, 1.6, 6.4) at (-9.2, -0.8, 0) (top y = 0)
    const rearCar = new THREE.Mesh(new THREE.BoxGeometry(8.2, 1.6, 6.4), makeCarMaterials());
    rearCar.position.set(-9.2, -0.8, 0);
    rearCar.castShadow = true;
    rearCar.receiveShadow = true;
    trainGroup.add(rearCar);
    this.floorMeshes.push(rearCar);

    // 5) Caboose Cupola Roof: Box(2.8, 1.0, 4.6) at (-10.2, 0.5, 0) (top y = 1.0)
    const cupolaRoof = new THREE.Mesh(new THREE.BoxGeometry(2.8, 1.0, 4.6), roofMat);
    cupolaRoof.position.set(-10.2, 0.5, 0);
    cupolaRoof.castShadow = true;
    cupolaRoof.receiveShadow = true;
    trainGroup.add(cupolaRoof);
    this.floorMeshes.push(cupolaRoof);

    for (const side of [-1, 1]) {
      const cupWin = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.44, 0.08), windowGlowMat);
      cupWin.position.set(-10.2, 0.5, side * 2.31);
      trainGroup.add(cupWin);
    }

    // Rear caboose red tail lanterns (x = -13.36, outside walkable deck)
    const rearLanternMat = new THREE.MeshStandardMaterial({
      color: 0xff3b5c,
      emissive: 0xff2244,
      emissiveIntensity: 1.5,
    });
    for (const side of [-1, 1]) {
      const lantern = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.34, 8), rearLanternMat);
      lantern.position.set(-13.38, -0.35, side * 2.45);
      trainGroup.add(lantern);
    }

    // 6) 2 Coupling Gangways: Box(1.0, 0.4, 2.8) at (±4.95, -0.228, 0) + Forged-Iron Coupling Chains & Buffers
    const gangwayGeo = new THREE.BoxGeometry(1.0, 0.4, 2.8);
    const bellowFrameGeo = new THREE.BoxGeometry(0.95, 0.85, 3.05);
    const bufferCylGeo = new THREE.CylinderGeometry(0.13, 0.15, 0.42, 10);
    const bufferPadGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.06, 12);
    for (const gx of [-4.95, 4.95]) {
      const gangway = new THREE.Mesh(gangwayGeo, steelMat);
      gangway.position.set(gx, -0.228, 0);
      gangway.receiveShadow = true;
      gangway.castShadow = true;
      trainGroup.add(gangway);
      this.floorMeshes.push(gangway);

      const bellow = new THREE.Mesh(bellowFrameGeo, rubberMat);
      bellow.position.set(gx, -0.82, 0);
      trainGroup.add(bellow);

      // Side buffers & catenary forged-iron safety coupling chains strictly outside gangway width (|z| >= 1.65)
      for (const side of [-1, 1]) {
        const bz = side * 1.92;
        for (const dir of [-1, 1]) {
          const buf = new THREE.Mesh(bufferCylGeo, darkIronMat);
          buf.rotation.z = Math.PI / 2;
          buf.position.set(gx + dir * 0.34, -1.18, bz);
          const pad = new THREE.Mesh(bufferPadGeo, steelMat);
          pad.rotation.z = Math.PI / 2;
          pad.position.set(gx + dir * 0.12, -1.18, bz);
          trainGroup.add(buf, pad);
        }
        const chainCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(gx - 0.52, -0.58, side * 1.68),
          new THREE.Vector3(gx, -0.96, side * 1.74),
          new THREE.Vector3(gx + 0.52, -0.58, side * 1.68),
        ]);
        const chainMesh = new THREE.Mesh(new THREE.TubeGeometry(chainCurve, 10, 0.042, 6, false), darkIronMat);
        trainGroup.add(chainMesh);
      }
    }

    // Flush roof ventilator caps & locomotive boiler deck grating (<= 0.025m)
    const ventCapGeo = new THREE.CylinderGeometry(0.28, 0.34, 0.025, 10);
    for (const vx of [-7.0, -2.5, 0, 2.5, 10.6]) {
      const cap = new THREE.Mesh(ventCapGeo, brassMat);
      cap.position.set(vx, 0.012, 0);
      trainGroup.add(cap);
    }

    const locoDeckBand = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.02, 2.2), darkIronMat);
    locoDeckBand.position.set(10.8, 0.01, 0);
    locoDeckBand.receiveShadow = true;
    trainGroup.add(locoDeckBand);

    // Ornate Black Iron Steam Boiler Nose + Brass Domes + Smokestack + Cowcatcher + Headlamp
    // Compacted cleanly at x = 13.3..15.05 so full locomotive fits default 16:9 match camera while staying outside [5.1, 13.3] walkable deck!
    const boiler = new THREE.Mesh(new THREE.CylinderGeometry(1.34, 1.34, 1.32, 20), darkIronMat);
    boiler.rotation.z = Math.PI / 2;
    boiler.position.set(13.86, -0.68, 0);
    boiler.castShadow = true;
    trainGroup.add(boiler);

    const smokeboxRing = new THREE.Mesh(new THREE.TorusGeometry(1.34, 0.085, 8, 22), brassMat);
    smokeboxRing.rotation.y = Math.PI / 2;
    smokeboxRing.position.set(14.5, -0.68, 0);
    trainGroup.add(smokeboxRing);

    const boilerNoseCap = new THREE.Mesh(new THREE.SphereGeometry(1.3, 16, 12), darkIronMat);
    boilerNoseCap.scale.set(0.32, 1, 1);
    boilerNoseCap.position.set(14.52, -0.68, 0);
    trainGroup.add(boilerNoseCap);

    // Gleaming locomotive headlamp
    const headlampCase = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.34, 0.32, 14), brassMat);
    headlampCase.rotation.z = Math.PI / 2;
    headlampCase.position.set(14.62, -0.02, 0);
    const headlampLens = new THREE.Mesh(new THREE.CircleGeometry(0.24, 14), windowGlowMat);
    headlampLens.rotation.y = Math.PI / 2;
    headlampLens.position.set(14.79, -0.02, 0);
    trainGroup.add(headlampCase, headlampLens);

    // Brass steam dome (at x = 13.68 — past x=13.3 deck edge)
    const steamDome = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.44, 0.64, 14), brassMat);
    steamDome.position.set(13.68, 0.72, 0);
    const steamDomeCap = new THREE.Mesh(new THREE.SphereGeometry(0.38, 14, 10), brassMat);
    steamDomeCap.position.set(13.68, 1.04, 0);
    trainGroup.add(steamDome, steamDomeCap);

    // Flared iron smokestack at x = 14.16 emitting cozy steam puffs
    const stackNeck = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 0.88, 14), darkIronMat);
    stackNeck.position.set(14.16, 0.86, 0);
    const stackFlare = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.28, 0.4, 14), brassMat);
    stackFlare.position.set(14.16, 1.42, 0);
    trainGroup.add(stackNeck, stackFlare);

    // Pre-allocated animated locomotive steam puff pool (cozy cartoon puffs)
    const steamGeo = new THREE.SphereGeometry(0.24, 8, 6);
    const steamMat = new THREE.MeshStandardMaterial({
      color: 0xfff4e8,
      roughness: 0.96,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    });
    for (let i = 0; i < 10; i++) {
      const puff = new THREE.Mesh(steamGeo, steamMat.clone());
      puff.position.set(14.16, 1.78, 0);
      trainGroup.add(puff);
      this.trainSteamPuffs.push({
        mesh: puff,
        phase: i / 10,
        speed: 0.95 + (i % 3) * 0.14,
        driftZ: ((i % 2) * 2 - 1) * 0.32,
      });
    }
    steamMat.dispose();

    // Crimson buffer beam & angled cowcatcher grille
    const bufferBeam = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.46, 5.8), crimsonMat);
    bufferBeam.position.set(14.3, -1.75, 0);
    trainGroup.add(bufferBeam);

    const cowcatcher = new THREE.Mesh(new THREE.ConeGeometry(2.15, 1.15, 4), crimsonMat);
    cowcatcher.rotation.y = Math.PI / 4;
    cowcatcher.rotation.z = -Math.PI / 2;
    cowcatcher.scale.set(0.36, 1, 1.05);
    cowcatcher.position.set(14.8, -2.05, 0);
    trainGroup.add(cowcatcher);

    // Spinning steel bogie wheels & side-rods beneath all 3 cars
    const wheelRimGeo = new THREE.CylinderGeometry(0.46, 0.46, 0.24, 16);
    const wheelHubGeo = new THREE.CylinderGeometry(0.16, 0.16, 0.28, 10);
    const bogieFrameGeo = new THREE.BoxGeometry(3.2, 0.34, 4.9);
    const rodGeo = new THREE.BoxGeometry(1.9, 0.12, 0.08);

    for (const carX of [-9.2, 0, 9.2]) {
      for (const bogieOff of [-2.45, 2.45]) {
        const bx = carX + bogieOff;
        const bogie = new THREE.Mesh(bogieFrameGeo, darkIronMat);
        bogie.position.set(bx, -1.76, 0);
        trainGroup.add(bogie);

        for (const axleOff of [-0.95, 0.95]) {
          const wx = bx + axleOff;
          for (const side of [-1, 1]) {
            const wg = new THREE.Group();
            wg.position.set(wx, -2.04, side * 2.52);

            const tire = new THREE.Mesh(wheelRimGeo, steelMat);
            tire.rotation.x = Math.PI / 2;
            const hub = new THREE.Mesh(wheelHubGeo, brassMat);
            hub.rotation.x = Math.PI / 2;
            const spokeBar = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.1, 0.26), darkIronMat);
            wg.add(tire, hub, spokeBar);
            trainGroup.add(wg);
            this.trainWheels.push(wg);
          }
        }

        // Reciprocating brass side-rod linking bogie wheel pair
        for (const side of [-1, 1]) {
          const rod = new THREE.Mesh(rodGeo, goldMat);
          rod.position.set(bx, -2.04, side * 2.68);
          trainGroup.add(rod);
          this.trainSideRods.push({
            mesh: rod,
            baseX: bx,
            baseY: -2.04,
            phase: bogieOff + side,
          });
        }
      }
    }

    // Endless track rails & ballast bed
    const ballast = new THREE.Mesh(new THREE.BoxGeometry(240, 0.55, 7.6), darkIronMat);
    ballast.position.set(0, -2.88, 0);
    ballast.receiveShadow = true;
    this.root.add(ballast);

    const railGeo = new THREE.BoxGeometry(240, 0.16, 0.22);
    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(railGeo, steelMat);
      rail.position.set(0, -2.54, side * 2.38);
      this.root.add(rail);
    }

    // Scrolling wooden railroad ties + stone canyon viaduct pillars (span 180m)
    const tieGeo = new THREE.BoxGeometry(0.45, 0.14, 6.2);
    for (let i = 0; i < 45; i++) {
      const tie = new THREE.Mesh(tieGeo, woodTieMat);
      tie.position.set(-90 + i * 4, -2.62, 0);
      this.root.add(tie);
      this.trainScrollItems.push({ obj: tie, span: 180 });
    }

    const pillarGeo = new THREE.BoxGeometry(3.8, 12.5, 8.2);
    const archCapGeo = new THREE.BoxGeometry(5.6, 1.1, 8.6);
    for (let i = 0; i < 10; i++) {
      const pg = new THREE.Group();
      const col = new THREE.Mesh(pillarGeo, rockMat);
      col.position.y = -9.4;
      const cap = new THREE.Mesh(archCapGeo, rockMat);
      cap.position.y = -3.65;
      pg.add(col, cap);
      pg.position.set(-90 + i * 18, 0, 0);
      this.root.add(pg);
      this.trainScrollItems.push({ obj: pg, span: 180 });
    }

    // Scrolling canyon telegraph poles & desert rock boulders strictly behind tracks (z <= -10)
    const poleGeo = new THREE.CylinderGeometry(0.14, 0.18, 7.5, 6);
    const crossArmGeo = new THREE.BoxGeometry(0.14, 0.16, 1.8);
    const boulderGeo = new THREE.DodecahedronGeometry(2.0, 0);
    for (let i = 0; i < 9; i++) {
      const xPos = -90 + i * 20;
      const poleG = new THREE.Group();
      const pole = new THREE.Mesh(poleGeo, woodTieMat);
      pole.position.y = 0.8;
      const arm = new THREE.Mesh(crossArmGeo, woodTieMat);
      arm.position.y = 4.1;
      poleG.add(pole, arm);
      poleG.position.set(xPos, -2.5, -6.8);
      this.root.add(poleG);
      this.trainScrollItems.push({ obj: poleG, span: 180 });

      const boulder = new THREE.Mesh(boulderGeo, rockMat);
      boulder.scale.set(1.3, 0.85 + (i % 3) * 0.3, 1.1);
      boulder.position.set(xPos + 9, -13.2, -11.5 - (i % 2) * 24.5);
      this.root.add(boulder);
      this.trainScrollItems.push({ obj: boulder, span: 180 });

      // Rushing alpine pine silhouettes along canyon ridge
      const alpinePine = createRealisticTree('pine', 1.75 + (i % 3) * 0.45);
      alpinePine.position.set(xPos + 4.5, -14.1, -9.4 - (i % 3) * 3.2);
      this.root.add(alpinePine);
      this.trainScrollItems.push({ obj: alpinePine, span: 180 });
    }

    // Warm sunlit terracotta canyon floor terrain + sculpted riverbanks
    const canyonFloorMat = new THREE.MeshStandardMaterial({
      color: 0xc26e44,
      roughness: 0.94,
      metalness: 0.02,
    });
    const canyonFloor = new THREE.Mesh(new THREE.PlaneGeometry(280, 260), canyonFloorMat);
    canyonFloor.rotation.x = -Math.PI / 2;
    canyonFloor.position.y = -14.7;
    this.root.add(canyonFloor);

    const bankGeo = new THREE.BoxGeometry(260, 1.8, 4.5);
    for (const bz of [-12.2, -35.8]) {
      const bank = new THREE.Mesh(bankGeo, rockMat);
      bank.position.set(0, -14.2, bz);
      this.root.add(bank);
    }

    // Sparkling golden-sunset canyon river (GLSL water shader) nestled between banks at z = -24
    const riverGeo = new THREE.PlaneGeometry(260, 21.5, 48, 8);
    riverGeo.rotateX(-Math.PI / 2);
    this.trainRiverShader = this.createWaterShaderMaterial({
      deepColor: 0x266d8f,
      shallowColor: 0xec9a5a,
      foamColor: 0xfff0cc,
      sunColor: 0xffe4a8,
      waveScale: 0.42,
      mode: 2.0,
      waterLevel: -13.9,
      opacity: 0.96,
    });
    const river = new THREE.Mesh(riverGeo, this.trainRiverShader);
    river.position.set(0, -13.9, -24);
    this.root.add(river);

    // Towering Grand Canyon Red-Rock Mega-Buttes & Mesas zooming past on scrolling span (z <= -46)
    for (let i = 0; i < 12; i++) {
      const mx = -120 + i * 22;
      const mz = -56 - (i % 3) * 16;
      const mh = 34 + (i % 4) * 7.5;
      const mr = 11 + (i % 3) * 4.0;

      const mesa = new THREE.Group();
      mesa.position.set(mx, -15, mz);
      const lower = new THREE.Mesh(new THREE.CylinderGeometry(mr * 0.72, mr * 1.15, mh * 0.62, 7), rockMat);
      lower.position.y = mh * 0.3;
      const upper = new THREE.Mesh(new THREE.CylinderGeometry(mr * 0.52, mr * 0.72, mh * 0.48, 7), rockMat);
      upper.position.y = mh * 0.82;
      mesa.add(lower, upper);
      this.root.add(mesa);
      this.trainScrollItems.push({ obj: mesa, span: 264 });
    }

    // Colossal Distant Suspension Trestle Viaduct Arches spanning the river canyon (z = -42)
    const archSpanW = 32;
    const archPierGeo = new THREE.BoxGeometry(2.6, 28, 3.0);
    const archCurveGeo = new THREE.TorusGeometry(13.5, 1.35, 8, 16, Math.PI);
    const archDeckGeo = new THREE.BoxGeometry(32.5, 1.8, 3.6);
    for (let i = 0; i < 8; i++) {
      const vg = new THREE.Group();
      vg.position.set(-112 + i * archSpanW, -14.5, -42);
      const pier = new THREE.Mesh(archPierGeo, rockMat);
      pier.position.set(-archSpanW * 0.5, 14, 0);
      const arch = new THREE.Mesh(archCurveGeo, crimsonMat);
      arch.position.set(0, 12, 0);
      const topDeck = new THREE.Mesh(archDeckGeo, darkIronMat);
      topDeck.position.set(0, 26.5, 0);
      vg.add(pier, arch, topDeck);
      this.root.add(vg);
      this.trainScrollItems.push({ obj: vg, span: 256 });
    }

    // Animated Overhead Steel Signal Gantry Archway (sweeps at hazard.tunnelX!)
    const gantry = new THREE.Group();
    const legGeo = new THREE.BoxGeometry(0.65, 6.2, 0.65);
    const footGeo = new THREE.BoxGeometry(1.1, 0.5, 1.1);
    for (const side of [-1, 1]) {
      const leg = new THREE.Mesh(legGeo, darkIronMat);
      leg.position.set(0, -0.35, side * 4.5);
      leg.castShadow = true;
      gantry.add(leg);

      const foot = new THREE.Mesh(footGeo, steelMat);
      foot.position.set(0, -3.2, side * 4.5);
      gantry.add(foot);
    }

    // Overhead clearance bar at y = 1.24..2.45 (clears y=1.0 roofs, sweeps standing roof fighters!)
    const crossBeam = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.05, 9.8), darkIronMat);
    crossBeam.position.set(0, 2.08, 0);
    crossBeam.castShadow = true;
    gantry.add(crossBeam);

    const hazardBar = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.54, 9.2), chevronMat);
    hazardBar.position.set(0, 1.54, 0);
    gantry.add(hazardBar);

    for (const bz of [-3.2, 0, 3.2]) {
      const beaconMat = new THREE.MeshStandardMaterial({
        color: 0xff9f1c,
        emissive: 0xff6b00,
        emissiveIntensity: 0.4,
        roughness: 0.2,
      });
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.26, 10, 8), beaconMat);
      bulb.position.set(0.55, 2.28, bz);
      gantry.add(bulb);
      this.trainGantryBeacons.push(beaconMat);

      const halo = new THREE.Mesh(
        new THREE.SphereGeometry(0.68, 10, 8),
        new THREE.MeshBasicMaterial({
          color: 0xff9f1c,
          transparent: true,
          opacity: 0.25,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      halo.position.copy(bulb.position);
      gantry.add(halo);
      this.trainGantryHalos.push(halo);
    }

    gantry.position.set(28, 0, 0);
    gantry.visible = false;
    this.root.add(gantry);
    this.trainGantry = gantry;
  }

  private updateTrain(hazard: HazardSnapshot | null, dt: number, time: number): void {
    const speed = hazard?.map === 'train' ? hazard.speed : 28;
    const swayX = hazard?.map === 'train' ? hazard.swayX : Math.sin(time * 2.1) * 0.028;
    const tunnelX = hazard?.map === 'train' ? hazard.tunnelX : 28;
    const tunnelActive = hazard?.map === 'train' ? hazard.tunnelActive : false;
    const warningActive = hazard?.map === 'train' ? Boolean(hazard.warning) : false;

    if (this.trainGroup) {
      this.trainGroup.rotation.x = swayX;
      this.trainGroup.position.y = Math.abs(Math.sin(time * 16)) * 0.014;
    }

    // Spin bogie wheels & oscillate side-rods
    const wheelAngVel = speed / 0.46;
    for (const w of this.trainWheels) {
      w.rotation.z -= wheelAngVel * dt;
    }
    const rodAngle = time * wheelAngVel;
    for (const r of this.trainSideRods) {
      r.mesh.position.x = r.baseX + Math.cos(rodAngle) * 0.14;
      r.mesh.position.y = r.baseY + Math.sin(rodAngle) * 0.14;
    }

    // Animated locomotive steam puffs streaming backwards (-X)
    for (const sp of this.trainSteamPuffs) {
      const p = (sp.phase + time * sp.speed) % 1;
      sp.mesh.position.set(14.16 - p * 11.2, 1.78 + p * 1.85, sp.driftZ * p * 1.2);
      sp.mesh.scale.setScalar(0.5 + Math.sin(p * Math.PI) * 0.72);
      (sp.mesh.material as THREE.MeshStandardMaterial).opacity = Math.sin(p * Math.PI) * 0.52;
    }

    // Endless scrolling ties, viaduct pillars & canyon props at -speed
    for (const item of this.trainScrollItems) {
      item.obj.position.x -= speed * dt;
      const half = item.span * 0.5;
      while (item.obj.position.x < -half) {
        item.obj.position.x += item.span;
      }
    }

    if (this.trainRiverShader) {
      this.trainRiverShader.uniforms.uTime.value = time;
    }

    // Signal gantry archway sweeping across tracks
    if (this.trainGantry) {
      if (tunnelActive) {
        this.trainGantry.visible = true;
        this.trainGantry.position.x = tunnelX;
      } else if (warningActive) {
        // Stage warning gantry approaching ahead at x=31 so players see incoming danger!
        this.trainGantry.visible = true;
        this.trainGantry.position.x = 31 + Math.sin(time * 8) * 0.25;
      } else {
        this.trainGantry.visible = false;
      }

      const activeFlash = tunnelActive || warningActive;
      for (let i = 0; i < this.trainGantryBeacons.length; i++) {
        const flash = activeFlash ? 0.5 + 0.5 * Math.sin(time * 16 + i * 2.1) : 0;
        this.trainGantryBeacons[i].emissiveIntensity = activeFlash ? 0.6 + flash * 2.2 : 0.2;
        const halo = this.trainGantryHalos[i];
        if (halo) {
          halo.visible = activeFlash;
          halo.scale.setScalar(0.8 + flash * 0.6);
          (halo.material as THREE.MeshBasicMaterial).opacity = 0.15 + flash * 0.42;
        }
      }
    }
  }

  // =========================================================================
  // MAP 5: VOLCANO ("Đấu Trường Dung Nham" — Octagon Temple + Lava + Geysers)
  // =========================================================================
  private buildVolcano(): void {
    const { map: stoneTex, bumpMap: stoneBumpTex } = this.createVolcanicStoneTextures();
    const sunAltarTex = this.createSunAltarRuneTexture();
    const crackTex = this.createVolcanoCrackTexture();

    const basaltMat = makePbrMaterial('carvedVolcanicBasalt', {
      color: 0xc8b8c4,
      map: stoneTex,
      bumpMap: stoneBumpTex,
      bumpScale: 0.04,
      repeatX: 3,
      repeatY: 3,
      roughness: 0.72,
      metalness: 0.14,
    });
    const darkObsidianMat = makePbrMaterial('carvedVolcanicBasalt', { color: 0x3a2f42, repeatX: 2, repeatY: 2, roughness: 0.56, metalness: 0.26 });
    const carvedGoldMat = makePbrMaterial('brushedGoldMetal', { color: 0xf4b63f, roughness: 0.28, metalness: 0.78 });
    const emberMat = new THREE.MeshStandardMaterial({
      color: 0xff9f1c,
      emissive: 0xff4d00,
      emissiveIntensity: 1.5,
      roughness: 0.4,
    });

    // 1) Main Octagon Temple: Cylinder(8.8, 8.8, 1.4, 8) at (0, -0.7, 0) (top y = 0)
    const temple = new THREE.Mesh(new THREE.CylinderGeometry(8.8, 8.8, 1.4, 8), basaltMat);
    temple.position.set(0, -0.7, 0);
    temple.receiveShadow = true;
    temple.castShadow = true;
    this.root.add(temple);
    this.floorMeshes.push(temple);

    // Submerged stepped ancient basalt foundation descending into caldera (y = -1.4..-5.6)
    const subBase = new THREE.Mesh(new THREE.CylinderGeometry(8.6, 10.4, 4.4, 8), darkObsidianMat);
    subBase.position.set(0, -3.55, 0);
    this.root.add(subBase);

    const magmaCollar = new THREE.Mesh(new THREE.CylinderGeometry(8.7, 8.85, 0.24, 8), emberMat);
    magmaCollar.position.set(0, -1.25, 0);
    this.root.add(magmaCollar);

    // 2) Central Sun Altar: Cylinder(3.2, 3.2, 0.9, 8) at (0, 0.45, 0) (top y = 0.9)
    const altar = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.2, 0.9, 8), basaltMat);
    altar.position.set(0, 0.45, 0);
    altar.castShadow = true;
    altar.receiveShadow = true;
    this.root.add(altar);
    this.floorMeshes.push(altar);

    // Golden carved frieze band around altar wall, stepped basalt base collar & inlaid solar rune medallion flush at y = 0.905
    const altarBand = new THREE.Mesh(new THREE.CylinderGeometry(3.23, 3.23, 0.16, 8), carvedGoldMat);
    altarBand.position.set(0, 0.56, 0);
    const altarFootTrim = new THREE.Mesh(new THREE.CylinderGeometry(3.32, 3.42, 0.04, 8), darkObsidianMat);
    altarFootTrim.position.set(0, 0.02, 0);
    this.root.add(altarBand, altarFootTrim);
    this.addContactAoPad(0, 0, 0, 7.6, 7.6);

    // Flush glowing magma channels radiating from Central Sun Altar to the 3 geyser fissures (polygonOffset prevents z-fighting)
    const magmaChannelMat = emberMat.clone();
    magmaChannelMat.polygonOffset = true;
    magmaChannelMat.polygonOffsetFactor = -1;
    magmaChannelMat.polygonOffsetUnits = -2;
    for (const [gx, gz] of [
      [5.4, 0],
      [-2.7, 4.7],
      [-2.7, -4.7],
    ]) {
      const ang = Math.atan2(gz, gx);
      const channel = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.008, 0.14), magmaChannelMat);
      channel.position.set(Math.cos(ang) * 4.25, 0.008, Math.sin(ang) * 4.25);
      channel.rotation.y = -ang;
      channel.castShadow = false;
      this.root.add(channel);
    }

    // 4 Carved Ancient Fire-Altar Monoliths rising from caldera outside octagon/bridge lanes
    for (const ma of [0.36, -0.36, Math.PI - 0.36, -Math.PI + 0.36]) {
      const mx = Math.cos(ma) * 11.4;
      const mz = Math.sin(ma) * 11.4;
      const mono = new THREE.Group();
      mono.position.set(mx, -3.4, mz);
      mono.lookAt(0, -3.4, 0);
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.95, 5.2, 6), darkObsidianMat);
      shaft.position.y = 2.6;
      const capCrown = new THREE.Mesh(new THREE.ConeGeometry(0.72, 1.05, 6), basaltMat);
      capCrown.position.y = 5.72;
      const runeSlit = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.8, 0.18), emberMat);
      runeSlit.position.set(0, 3.1, 0.68);
      const goldCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.74, 0.78, 0.22, 6), carvedGoldMat);
      goldCollar.position.y = 4.65;
      mono.add(shaft, capCrown, runeSlit, goldCollar);
      this.root.add(mono);
    }

    const altarRune = new THREE.Mesh(
      new THREE.CircleGeometry(3.02, 24),
      new THREE.MeshBasicMaterial({ map: sunAltarTex, transparent: true, depthWrite: false })
    );
    altarRune.rotation.x = -Math.PI / 2;
    altarRune.position.set(0, 0.905, 0);
    this.root.add(altarRune);

    // 3) 4 Outer Basalt Hex Islands (r=3.2 at ±8.49, -0.6, ±8.49) & 4 Angled Bridges
    const hexGeo = new THREE.CylinderGeometry(3.2, 3.2, 1.2, 6);
    const hexRootGeo = new THREE.CylinderGeometry(3.0, 1.9, 4.4, 6);
    const bridgeGeo = new THREE.BoxGeometry(4.2, 0.6, 2.4);
    const bridgeArchGeo = new THREE.BoxGeometry(4.1, 0.55, 1.7);

    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const ix = sx * 8.49;
        const iz = sz * 8.49;

        const hex = new THREE.Mesh(hexGeo, basaltMat);
        hex.position.set(ix, -0.6, iz);
        hex.castShadow = true;
        hex.receiveShadow = true;
        this.root.add(hex);
        this.floorMeshes.push(hex);

        const hexRoot = new THREE.Mesh(hexRootGeo, darkObsidianMat);
        hexRoot.position.set(ix, -3.35, iz);
        this.root.add(hexRoot);

        // Angled Stone Bridge: Box(4.2, 0.6, 2.4) at (±6.4, -0.328, ±6.4), rotY = sx===sz ? -PI/4 : PI/4
        const rotY = sx === sz ? -Math.PI / 4 : Math.PI / 4;
        const bridge = new THREE.Mesh(bridgeGeo, basaltMat);
        bridge.position.set(sx * 6.4, -0.328, sz * 6.4);
        bridge.rotation.y = rotY;
        bridge.castShadow = true;
        bridge.receiveShadow = true;
        this.root.add(bridge);
        this.floorMeshes.push(bridge);

        const bridgeRib = new THREE.Mesh(bridgeArchGeo, darkObsidianMat);
        bridgeRib.position.set(sx * 6.4, -0.82, sz * 6.4);
        bridgeRib.rotation.y = rotY;
        this.root.add(bridgeRib);
      }
    }

    // 4) 4 Carved Stone Corner Dragon/Tiki Braziers outside cardinal octagon faces (±9.45, 0) & (0, ±9.45)
    const flameOuterMat = new THREE.MeshBasicMaterial({
      color: 0xff5a12,
      transparent: true,
      opacity: 0.86,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const flameInnerMat = new THREE.MeshBasicMaterial({
      color: 0xffe478,
      transparent: true,
      opacity: 0.94,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const brazierCoords: Array<[number, number]> = [
      [9.45, 0],
      [-9.45, 0],
      [0, 9.45],
      [0, -9.45],
    ];
    brazierCoords.forEach(([bx, bz], idx) => {
      const bg = new THREE.Group();
      bg.position.set(bx, 0, bz);
      bg.lookAt(0, 0, 0);

      const column = new THREE.Mesh(new THREE.BoxGeometry(1.45, 4.6, 1.45), darkObsidianMat);
      column.position.y = -1.95;
      const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.1, 0.55, 6), basaltMat);
      plinth.position.y = 0.55;
      const tikiMask = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.65, 1.15), basaltMat);
      tikiMask.position.y = 0.98;
      const eyeGeo = new THREE.SphereGeometry(0.11, 6, 6);
      for (const side of [-1, 1]) {
        const eye = new THREE.Mesh(eyeGeo, emberMat);
        eye.position.set(side * 0.28, 1.04, 0.56);
        bg.add(eye);
      }
      const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.52, 0.45, 8), darkObsidianMat);
      bowl.position.y = 1.48;
      const coalBed = new THREE.Mesh(new THREE.SphereGeometry(0.6, 8, 6), emberMat);
      coalBed.scale.set(1, 0.4, 1);
      coalBed.position.y = 1.65;

      const flameOuter = new THREE.Mesh(new THREE.ConeGeometry(0.56, 1.65, 8), flameOuterMat);
      flameOuter.position.y = 2.42;
      const flameInner = new THREE.Mesh(new THREE.ConeGeometry(0.32, 1.1, 8), flameInnerMat);
      flameInner.position.y = 2.18;

      bg.add(column, plinth, tikiMask, bowl, coalBed, flameOuter, flameInner);
      this.root.add(bg);
      this.volcanoFlames.push({ outer: flameOuter, inner: flameInner, phase: idx * 1.55 });
    });

    // 5) Custom GLSL Churning Incandescent Molten Lava Caldera Plane (260x260, 64x64)
    const lavaGeo = new THREE.PlaneGeometry(260, 260, 64, 64);
    lavaGeo.rotateX(-Math.PI / 2);
    this.volcanoLavaShader = this.createLavaShaderMaterial();
    const lavaMesh = new THREE.Mesh(lavaGeo, this.volcanoLavaShader);
    lavaMesh.position.y = -3.4;
    this.root.add(lavaMesh);
    this.volcanoLavaMesh = lavaMesh;

    // 6) Colossal Jagged Obsidian Volcanic Caldera Wall (r = 52..115m) + 3 GLSL Molten Lava Waterfalls
    const cliffDarkMat = new THREE.MeshStandardMaterial({ color: 0x22181c, roughness: 0.92, metalness: 0.08 });
    const cliffAshMat = new THREE.MeshStandardMaterial({ color: 0x352529, roughness: 0.88, metalness: 0.06 });

    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2 + 0.08;
      const dist = 56 + (i % 4) * 15;
      const h = 34 + (i % 5) * 6.5;
      const r = 12.0 + (i % 4) * 3.6;

      const cg = new THREE.Group();
      cg.position.set(Math.cos(a) * dist, -5.0, Math.sin(a) * dist);
      cg.lookAt(0, -5.0, 0);

      const spire = new THREE.Mesh(new THREE.ConeGeometry(r, h, 5), i % 2 === 0 ? cliffDarkMat : cliffAshMat);
      spire.position.y = h * 0.48;
      cg.add(spire);

      if (i % 3 === 0) {
        const vein = new THREE.Mesh(new THREE.BoxGeometry(1.1, h * 0.48, 0.55), emberMat);
        vein.position.set(0, h * 0.25, r * 0.58);
        vein.rotation.x = -0.22;
        cg.add(vein);
      }

      this.root.add(cg);
    }

    // 3 Animated GLSL Molten Lava Waterfalls cascading down distant crater cliffs into caldera pools
    const lavaWfMat = this.createWaterfallShaderMaterial(false);
    const lavaWfGeo = new THREE.PlaneGeometry(5.6, 26.0, 4, 16);
    for (const [wx, wz, yaw] of [
      [-46, -48, 0.72],
      [48, -46, -0.74],
      [0, -64, 0],
    ]) {
      const wf = new THREE.Mesh(lavaWfGeo, lavaWfMat);
      wf.position.set(wx, 9.0, wz);
      wf.rotation.y = yaw;
      wf.rotation.x = 0.24;
      this.root.add(wf);

      const splash = new THREE.Mesh(new THREE.RingGeometry(2.6, 5.2, 20), emberMat);
      splash.rotation.x = -Math.PI / 2;
      splash.position.set(wx * 0.92, -3.28, wz * 0.92);
      this.root.add(splash);
    }

    // 4 Corner Celebration Pyro Jets on outer basalt pods
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        this.addCelebrationPyro(sx * 12.6, 0.0, sz * 12.6, 1.1);
      }
    }

    // 7) 3 Animated Volcanic Geyser Fissures: (5.4, 0), (-2.7, 4.7), (-2.7, -4.7)
    const geyserCoords: Array<{ id: number; x: number; z: number }> = [
      { id: 0, x: 5.4, z: 0 },
      { id: 1, x: -2.7, z: 4.7 },
      { id: 2, x: -2.7, z: -4.7 },
    ];
    const crackGeo = new THREE.PlaneGeometry(2.8, 2.8);
    crackGeo.rotateX(-Math.PI / 2);
    const ringGeo = new THREE.RingGeometry(1.45, 1.95, 28);
    ringGeo.rotateX(-Math.PI / 2);
    const colOuterGeo = new THREE.CylinderGeometry(1.15, 0.85, 6.4, 14, 1, true);
    const colCoreGeo = new THREE.CylinderGeometry(0.62, 0.48, 6.8, 12);
    const splashRingGeo = new THREE.RingGeometry(1.2, 2.35, 24);
    splashRingGeo.rotateX(-Math.PI / 2);
    const dropletGeo = new THREE.SphereGeometry(0.24, 6, 6);

    for (const gc of geyserCoords) {
      const gg = new THREE.Group();
      gg.position.set(gc.x, 0.008, gc.z);

      const crackDecal = new THREE.Mesh(
        crackGeo,
        new THREE.MeshBasicMaterial({
          map: crackTex,
          color: 0xff9a3c,
          transparent: true,
          opacity: 0.42,
          depthWrite: false,
        })
      );
      gg.add(crackDecal);

      const warningRing = new THREE.Mesh(
        ringGeo,
        new THREE.MeshBasicMaterial({
          color: 0xff6a00,
          transparent: true,
          opacity: 0,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      warningRing.position.y = 0.015;
      warningRing.visible = false;
      gg.add(warningRing);

      const columnOuter = new THREE.Mesh(
        colOuterGeo,
        new THREE.MeshBasicMaterial({
          color: 0xff5400,
          transparent: true,
          opacity: 0.82,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      columnOuter.position.y = 3.2;
      columnOuter.visible = false;
      gg.add(columnOuter);

      const columnCore = new THREE.Mesh(
        colCoreGeo,
        new THREE.MeshBasicMaterial({
          color: 0xfff08a,
          transparent: true,
          opacity: 0.94,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      columnCore.position.y = 3.4;
      columnCore.visible = false;
      gg.add(columnCore);

      const baseSplashRing = new THREE.Mesh(
        splashRingGeo,
        new THREE.MeshBasicMaterial({
          color: 0xff9f1c,
          transparent: true,
          opacity: 0.78,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      baseSplashRing.position.y = 0.05;
      baseSplashRing.visible = false;
      gg.add(baseSplashRing);

      const droplets: GeyserVisual['droplets'] = [];
      for (let d = 0; d < 6; d++) {
        const drop = new THREE.Mesh(dropletGeo, emberMat);
        drop.visible = false;
        gg.add(drop);
        droplets.push({
          mesh: drop,
          angle: (d / 6) * Math.PI * 2 + gc.id * 0.7,
          radius: 0.85 + (d % 2) * 0.55,
          speed: 2.2 + (d % 3) * 0.65,
        });
      }

      this.root.add(gg);
      this.volcanoGeysers.push({
        id: gc.id,
        group: gg,
        warningRing,
        crackDecal,
        columnOuter,
        columnCore,
        baseSplashRing,
        droplets,
      });
    }
  }

  private updateVolcano(hazard: HazardSnapshot | null, dt: number, time: number): void {
    const lavaLevel = hazard?.map === 'volcano' ? hazard.lavaLevel : -3.4;
    if (this.volcanoLavaMesh) {
      this.volcanoLavaMesh.position.y += (lavaLevel - this.volcanoLavaMesh.position.y) * Math.min(1, dt * 8);
    }
    if (this.volcanoLavaShader) {
      this.volcanoLavaShader.uniforms.uTime.value = time;
      this.volcanoLavaShader.uniforms.uLavaLevel.value = this.volcanoLavaMesh
        ? this.volcanoLavaMesh.position.y
        : lavaLevel;
    }

    // Flickering corner dragon/tiki brazier flames
    for (const fl of this.volcanoFlames) {
      const f1 = 0.88 + 0.24 * Math.sin(time * 13 + fl.phase) * Math.cos(time * 7.5 + fl.phase);
      const f2 = 0.9 + 0.2 * Math.sin(time * 17 + fl.phase * 1.4);
      fl.outer.scale.set(0.95 + 0.1 * Math.sin(time * 11 + fl.phase), f1, 0.95 + 0.1 * Math.cos(time * 9));
      fl.inner.scale.set(1, f2, 1);
      fl.outer.rotation.y = time * 1.5 + fl.phase;
    }

    const geysers = hazard?.map === 'volcano' ? hazard.geysers : [];
    for (const gv of this.volcanoGeysers) {
      const state = geysers.find((g) => g.id === gv.id);
      const mode = state?.state ?? 'idle';
      const crackMat = gv.crackDecal.material as THREE.MeshBasicMaterial;
      const warnMat = gv.warningRing.material as THREE.MeshBasicMaterial;

      if (mode === 'idle') {
        crackMat.color.setHex(0xff7b29);
        crackMat.opacity = 0.32 + 0.12 * Math.sin(time * 2.5 + gv.id);
        gv.crackDecal.scale.setScalar(0.86);
        gv.warningRing.visible = false;
        gv.columnOuter.visible = false;
        gv.columnCore.visible = false;
        gv.baseSplashRing.visible = false;
        for (const d of gv.droplets) d.mesh.visible = false;
      } else if (mode === 'warning') {
        const pulse = 0.5 + 0.5 * Math.sin(time * 16);
        crackMat.color.setHex(0xffc947);
        crackMat.opacity = 0.65 + pulse * 0.35;
        gv.crackDecal.scale.setScalar(1.0 + pulse * 0.14);

        gv.warningRing.visible = true;
        gv.warningRing.scale.setScalar(0.88 + pulse * 0.24);
        warnMat.color.setHex(pulse > 0.5 ? 0xff4500 : 0xffaa00);
        warnMat.opacity = 0.55 + pulse * 0.4;

        gv.columnOuter.visible = false;
        gv.columnCore.visible = false;
        gv.baseSplashRing.visible = false;
        for (const d of gv.droplets) d.mesh.visible = false;
      } else {
        // 'erupting'
        const surge = Math.min(1, Math.max(0.35, 1 - (state?.timer ?? 0) * 0.45));
        const flicker = 0.92 + 0.16 * Math.sin(time * 28 + gv.id);
        crackMat.color.setHex(0xfff08a);
        crackMat.opacity = 0.98;
        gv.crackDecal.scale.setScalar(1.15);

        gv.warningRing.visible = true;
        gv.warningRing.scale.setScalar(1.12);
        warnMat.opacity = 0.9;

        gv.columnOuter.visible = true;
        gv.columnOuter.scale.set(1.08 * flicker, surge * flicker, 1.08 * flicker);
        gv.columnOuter.rotation.y = time * 5.2;

        gv.columnCore.visible = true;
        gv.columnCore.scale.set(0.95 * flicker, surge * 1.06, 0.95 * flicker);

        gv.baseSplashRing.visible = true;
        const ringPulse = (time * 3.4 + gv.id * 0.33) % 1;
        gv.baseSplashRing.scale.setScalar(0.75 + ringPulse * 0.85);
        (gv.baseSplashRing.material as THREE.MeshBasicMaterial).opacity = (1 - ringPulse) * 0.88;

        for (const d of gv.droplets) {
          d.mesh.visible = true;
          const p = (time * d.speed + d.angle) % 1;
          const y = Math.sin(p * Math.PI) * 5.8 + 0.4;
          const r = d.radius * (0.4 + p * 1.15);
          d.mesh.position.set(Math.cos(d.angle + time * 1.4) * r, y, Math.sin(d.angle + time * 1.4) * r);
          d.mesh.scale.setScalar(1.15 - p * 0.55);
        }
      }
    }
  }

  // =========================================================================
  // MAP 6: STADIUM ("Sân Cỏ Siêu Cúp" — Locked 24x15 Pitch + Twin Goals)
  // =========================================================================
  private buildStadium(): void {
    const { map: turfTex, bumpMap: turfBumpTex } = this.createStadiumTurfTextures();
    const sponsorTex = this.createSponsorBannerTexture();
    const netTex = this.createGoalNetTexture();
    const scoreboardTex = this.createScoreboardTexture();

    const turfMat = new THREE.MeshStandardMaterial({
      map: turfTex,
      bumpMap: turfBumpTex,
      bumpScale: 0.025,
      roughness: 0.84,
      metalness: 0.02,
    });
    const goalTurfMat = new THREE.MeshStandardMaterial({
      color: 0x268e42,
      roughness: 0.85,
      metalness: 0.02,
    });
    const outerTrackMat = new THREE.MeshStandardMaterial({
      color: 0xd1523e,
      roughness: 0.86,
      metalness: 0.04,
    });
    const darkBaseMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.72, metalness: 0.16 });
    const standTierMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.78, metalness: 0.12 });
    const boardMat = new THREE.MeshStandardMaterial({ map: sponsorTex, roughness: 0.48, metalness: 0.12 });
    const whiteFrameMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.34, metalness: 0.18 });
    const southGlassMat = new THREE.MeshPhysicalMaterial({
      color: 0xcbeeff,
      roughness: 0.08,
      metalness: 0.1,
      clearcoat: 1.0,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    });
    const netMat = new THREE.MeshBasicMaterial({
      map: netTex,
      color: 0xf8fafc,
      transparent: true,
      opacity: 0.82,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    // 1) Main Turf Pitch: Box(24.0, 1.2, 15.0) at (0, -0.6, 0) (top y = 0)
    const pitch = new THREE.Mesh(new THREE.BoxGeometry(24.0, 1.2, 15.0), turfMat);
    pitch.position.set(0, -0.6, 0);
    pitch.receiveShadow = true;
    this.root.add(pitch);
    this.floorMeshes.push(pitch);

    // 2) Goal Floor Extensions: Box(2.4, 1.2, 6.6) at (±13.2, -0.608, 0) (top y = -0.008)
    const goalFloorGeo = new THREE.BoxGeometry(2.4, 1.2, 6.6);
    for (const side of [-1, 1]) {
      const gf = new THREE.Mesh(goalFloorGeo, goalTurfMat);
      gf.position.set(side * 13.2, -0.608, 0);
      gf.receiveShadow = true;
      this.root.add(gf);
      this.floorMeshes.push(gf);
    }

    // Surrounding red athletics track apron & stadium base foundation strictly below y = -0.06
    const apron = new THREE.Mesh(new THREE.BoxGeometry(36.0, 0.8, 25.0), outerTrackMat);
    apron.position.set(0, -0.65, 0);
    apron.receiveShadow = true;
    this.root.add(apron);

    const foundation = new THREE.Mesh(new THREE.BoxGeometry(44.0, 4.0, 34.0), darkBaseMat);
    foundation.position.set(0, -3.0, 0);
    this.root.add(foundation);

    // 3) Perimeter Padded Boards matching Cannon bounds:
    // North board: Box(24.8, 2.2, 0.8) at (0, 0.9, -7.9)
    const northBoard = new THREE.Mesh(new THREE.BoxGeometry(24.8, 2.2, 0.8), boardMat);
    northBoard.position.set(0, 0.9, -7.9);
    northBoard.castShadow = true;
    northBoard.receiveShadow = true;
    this.root.add(northBoard);

    const northCap = new THREE.Mesh(new THREE.BoxGeometry(24.9, 0.14, 0.88), whiteFrameMat);
    northCap.position.set(0, 2.02, -7.9);
    this.root.add(northCap);

    // Glowing LED perimeter advertising ribbon strip flush along inner North & Corner boards
    const ledRibbonMat = new THREE.MeshStandardMaterial({
      map: sponsorTex,
      emissive: 0xffe066,
      emissiveMap: sponsorTex,
      emissiveIntensity: 0.65,
      roughness: 0.28,
    });
    this.stadiumLedMat = ledRibbonMat;
    const northLedStrip = new THREE.Mesh(new THREE.PlaneGeometry(24.4, 1.45), ledRibbonMat);
    northLedStrip.position.set(0, 1.02, -7.48);
    this.root.add(northLedStrip);

    // South board: padded lower sponsor board + clear upper arena glass (total height 2.2m at y=0.9, clear sightline!)
    const southLower = new THREE.Mesh(new THREE.BoxGeometry(24.8, 1.32, 0.8), boardMat);
    southLower.position.set(0, 0.46, 7.9);
    southLower.receiveShadow = true;
    this.root.add(southLower);

    const southGlass = new THREE.Mesh(new THREE.BoxGeometry(24.8, 0.88, 0.16), southGlassMat);
    southGlass.position.set(0, 1.56, 7.9);
    this.root.add(southGlass);

    const southRail = new THREE.Mesh(new THREE.BoxGeometry(24.9, 0.1, 0.28), whiteFrameMat);
    southRail.position.set(0, 2.02, 7.9);
    this.root.add(southRail);

    // West & East Corner Boards flanking goal mouths: 4x Box(0.8, 2.2, 4.8) at (±12.4, 0.9, ±5.5)
    const cornerBoardGeo = new THREE.BoxGeometry(0.8, 2.2, 4.8);
    const cornerCapGeo = new THREE.BoxGeometry(0.88, 0.14, 4.88);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const cb = new THREE.Mesh(cornerBoardGeo, boardMat);
        cb.position.set(sx * 12.4, 0.9, sz * 5.5);
        cb.castShadow = true;
        cb.receiveShadow = true;
        this.root.add(cb);

        const cap = new THREE.Mesh(cornerCapGeo, whiteFrameMat);
        cap.position.set(sx * 12.4, 2.02, sz * 5.5);
        this.root.add(cap);
      }
    }

    // 4) Left (Red Goal at -X) & Right (Blue Goal at +X) Goal Frames, Glowing Goal Lines & Diamond Nets
    const buildGoal = (side: -1 | 1, colorHex: number): {
      group: THREE.Group;
      glowMat: THREE.MeshStandardMaterial;
    } => {
      const gg = new THREE.Group();
      const postX = side * 12.2;
      const backX = side * 14.3;

      const glowMat = new THREE.MeshStandardMaterial({
        color: colorHex,
        emissive: colorHex,
        emissiveIntensity: 1.25,
        roughness: 0.22,
      });

      // Glowing goal-line threshold strip at x = ±12.05
      const goalStrip = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.016, 6.25), glowMat);
      goalStrip.position.set(side * 12.05, 0.008, 0);
      this.root.add(goalStrip);

      // Front posts & crossbar + colored accent cuffs
      const postGeo = new THREE.CylinderGeometry(0.13, 0.13, 3.38, 12);
      const backPostGeo = new THREE.CylinderGeometry(0.09, 0.09, 3.35, 10);
      for (const sz of [-1, 1]) {
        const post = new THREE.Mesh(postGeo, whiteFrameMat);
        post.position.set(postX, 1.69, sz * 3.2);
        post.castShadow = true;
        gg.add(post);

        const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.55, 12), glowMat);
        cuff.position.set(postX, 0.3, sz * 3.2);
        gg.add(cuff);

        const bPost = new THREE.Mesh(backPostGeo, whiteFrameMat);
        bPost.position.set(backX, 1.67, sz * 3.2);
        gg.add(bPost);

        const topSideBar = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 2.15, 10), whiteFrameMat);
        topSideBar.rotation.z = Math.PI / 2;
        topSideBar.position.set(side * 13.25, 3.35, sz * 3.2);
        gg.add(topSideBar);

        const sideNet = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 3.32), netMat);
        sideNet.position.set(side * 13.25, 1.66, sz * 3.2);
        gg.add(sideNet);
      }

      const crossbar = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 6.58, 12), whiteFrameMat);
      crossbar.rotation.x = Math.PI / 2;
      crossbar.position.set(postX, 3.36, 0);
      crossbar.castShadow = true;
      gg.add(crossbar);

      const crossbarGlow = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.1, 6.2), glowMat);
      crossbarGlow.position.set(postX, 3.48, 0);
      gg.add(crossbarGlow);

      const backTopBar = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 6.5, 10), whiteFrameMat);
      backTopBar.rotation.x = Math.PI / 2;
      backTopBar.position.set(backX, 3.35, 0);
      gg.add(backTopBar);

      const backNet = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 3.32), netMat);
      backNet.rotation.y = Math.PI / 2;
      backNet.position.set(backX, 1.66, 0);
      gg.add(backNet);

      const roofNet = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 6.4), netMat);
      roofNet.rotation.x = -Math.PI / 2;
      roofNet.position.set(side * 13.25, 3.34, 0);
      gg.add(roofNet);

      this.root.add(gg);
      return { group: gg, glowMat };
    };

    const leftGoal = buildGoal(-1, 0xff4757);
    this.stadiumGoalLeft = leftGoal.group;
    this.stadiumGoalGlowLeft = leftGoal.glowMat;

    const rightGoal = buildGoal(1, 0x2e86ff);
    this.stadiumGoalRight = rightGoal.group;
    this.stadiumGoalGlowRight = rightGoal.glowMat;

    // 5) Multi-Tier Concrete Grandstands + Handrails + Cheering Spectators (North/West/East)
    const standConcreteMat = makePbrMaterial('reinforcedConcrete', {
      color: 0x4b5568,
      repeatX: 6,
      repeatY: 1,
      roughness: 0.78,
    });
    const railMetalMat = makePbrMaterial('brushedSciFiCarbon', { color: 0x94a3b8, roughness: 0.35, metalness: 0.75 });
    const crowdColors = [0xff4757, 0x2e86ff, 0xffd166, 0xf8fafc, 0x4cc98a, 0xff9f1c];
    const crowdMats = crowdColors.map(
      (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.68, metalness: 0.04 })
    );
    const crowdSlots: CrowdInstanceSlot[] = [];

    // North Stand (z = -11.2 .. -17.5)
    for (let t = 0; t < 4; t++) {
      const fz = -11.2 - t * 2.1;
      const tier = new THREE.Mesh(new THREE.BoxGeometry(30.0, 1.25, 2.2), standConcreteMat);
      tier.position.set(0, 0.35 + t * 1.15, fz);
      tier.receiveShadow = true;
      this.root.add(tier);

      const rail = new THREE.Mesh(new THREE.BoxGeometry(30.0, 0.08, 0.08), railMetalMat);
      rail.position.set(0, 1.22 + t * 1.15, fz + 1.02);
      this.root.add(rail);

      const baseY = 0.98 + t * 1.15;
      for (let i = 0; i < 20; i++) {
        const fx = -13.5 + i * 1.42;
        const cIdx = (i + t) % crowdColors.length;
        crowdSlots.push({
          x: fx,
          baseY,
          z: fz,
          cosY: 1,
          sinY: 0,
          phase: i * 0.7 + t * 1.3,
          shirtHex: crowdColors[cIdx],
          hatHex: crowdColors[(cIdx + 2) % crowdColors.length],
        });
      }
    }

    // West & East Side Stands behind goals (x = ±16.8 .. ±20.8, z ∈ [-9.5, 8.5])
    for (const side of [-1, 1]) {
      const rotY = side < 0 ? Math.PI / 2 : -Math.PI / 2;
      const cosY = Math.cos(rotY);
      const sinY = Math.sin(rotY);
      for (let t = 0; t < 3; t++) {
        const fx = side * (16.8 + t * 2.0);
        const sideTier = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.2, 18.0), standConcreteMat);
        sideTier.position.set(fx, 0.3 + t * 1.15, -0.5);
        this.root.add(sideTier);

        const sideRail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 18.0), railMetalMat);
        sideRail.position.set(fx - side * 1.0, 1.15 + t * 1.15, -0.5);
        this.root.add(sideRail);

        const baseY = 0.9 + t * 1.15;
        for (let i = 0; i < 11; i++) {
          const fz = -8.2 + i * 1.55;
          const cIdx = (i + t + (side > 0 ? 1 : 0)) % crowdColors.length;
          crowdSlots.push({
            x: fx,
            baseY,
            z: fz,
            cosY,
            sinY,
            phase: i * 0.85 + t,
            shirtHex: crowdColors[cIdx],
            hatHex: crowdColors[(cIdx + 2) % crowdColors.length],
          });
        }
      }
    }
    this.stadiumCrowdBatch = this.buildInstancedCrowd(crowdSlots);

    // Giant Stadium Arch Scoreboard behind North Stand
    const archGroup = new THREE.Group();
    archGroup.position.set(0, 0, -19.2);
    for (const side of [-1, 1]) {
      const pylon = new THREE.Mesh(new THREE.BoxGeometry(1.1, 9.2, 1.1), darkBaseMat);
      pylon.position.set(side * 6.8, 4.6, 0);
      archGroup.add(pylon);
    }
    const boardBox = new THREE.Mesh(new THREE.BoxGeometry(14.8, 3.6, 0.9), darkBaseMat);
    boardBox.position.set(0, 8.4, 0);
    const boardFace = new THREE.Mesh(
      new THREE.PlaneGeometry(13.8, 3.1),
      new THREE.MeshBasicMaterial({ map: scoreboardTex })
    );
    boardFace.position.set(0, 8.4, 0.48);
    archGroup.add(boardBox, boardFace);
    this.root.add(archGroup);
    for (const side of [-1, 1]) {
      this.addContactAoPad(side * 12.1, 0, -2.6, 1.3, 1.3);
      this.addContactAoPad(side * 12.1, 0, 2.6, 1.3, 1.3);
    }

    // Waving colorful pennant bunting flags along North grandstand upper rail
    const flagGeo = new THREE.ConeGeometry(0.45, 0.95, 4);
    for (let i = 0; i < 16; i++) {
      const flag = new THREE.Mesh(flagGeo, crowdMats[i % crowdMats.length]);
      flag.rotation.x = Math.PI;
      flag.position.set(-13.5 + i * 1.8, 6.2, -17.6);
      this.root.add(flag);
      this.stadiumFlags.push(flag);
    }

    // 4 Corner Stadium Floodlight Towers ((±15.8, 0, ±10.6))
    const floodMat = new THREE.MeshStandardMaterial({
      color: 0xfff8dc,
      emissive: 0xffe8a3,
      emissiveIntensity: 1.5,
      roughness: 0.2,
    });
    this.stadiumFloodMat = floodMat;

    const mastGeo = new THREE.CylinderGeometry(0.28, 0.42, 12.0, 8);
    const headGeo = new THREE.BoxGeometry(2.6, 1.35, 0.55);
    const bulbPanelGeo = new THREE.PlaneGeometry(2.3, 1.1);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const tower = new THREE.Group();
        tower.position.set(sx * 15.6, -0.5, sz * 10.6);
        tower.lookAt(0, 0, 0);

        const mast = new THREE.Mesh(mastGeo, darkBaseMat);
        mast.position.y = 6.0;
        const head = new THREE.Mesh(headGeo, standTierMat);
        head.position.set(0, 11.8, 0);
        head.rotation.x = 0.42;
        const panel = new THREE.Mesh(bulbPanelGeo, floodMat);
        panel.position.set(0, 11.68, 0.29);
        panel.rotation.x = 0.42;
        tower.add(mast, head, panel);
        this.root.add(tower);

        // Volumetric floodlight god-ray cone + gentle stadium spotlight sweep + celebration strobe halo
        const baseRotZ = sx * 0.56;
        const baseRotX = -sz * 0.42;
        this.addGodRayShaft({
          x: sx * 10.2,
          y: 6.4,
          z: sz * 6.8,
          topR: 1.3,
          botR: 5.2,
          height: 14.5,
          rotZ: baseRotZ,
          rotX: baseRotX,
          color: 0xfff3d1,
          opacity: 0.13,
        });
        const rayMesh = this.godRayMeshes[this.godRayMeshes.length - 1];
        if (rayMesh) {
          this.stadiumSweepRays.push({
            mesh: rayMesh,
            baseRotX,
            baseRotZ,
            phase: (sx + 1) * 0.8 + (sz + 1) * 1.1,
          });
        }

        const strobeMat = new THREE.MeshBasicMaterial({
          color: sx < 0 ? 0xff4757 : 0x2e86ff,
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
        });
        const strobe = new THREE.Mesh(new THREE.RingGeometry(0.9, 2.2, 20), strobeMat);
        strobe.position.set(sx * 14.6, 10.8, sz * 9.8);
        strobe.lookAt(0, 0, 0);
        strobe.visible = false;
        this.root.add(strobe);
        this.stadiumStrobes.push({ mesh: strobe, mat: strobeMat, phase: (sx + sz + 2) * 1.1 });

        // Corner Pyrotechnic Flame Jets erupting on goals & triggerArenaCelebration
        this.addCelebrationPyro(sx * 15.1, 0.0, sz * 9.9, 1.15);
      }
    }

    // 360° World Cup Mega-Stadium Bowl: curved upper roof truss oval rings + low South terrace + Sky Blimp
    const southWall = new THREE.Mesh(new THREE.BoxGeometry(30.0, 2.2, 2.4), standTierMat);
    southWall.position.set(0, 0.2, 12.6);
    this.root.add(southWall);

    const roofTrussMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.35, metalness: 0.65 });
    const roofRimGlowMat = new THREE.MeshStandardMaterial({
      color: 0x38e8ff,
      emissive: 0x18bfff,
      emissiveIntensity: 1.25,
    });
    const upperRoof = new THREE.Mesh(new THREE.TorusGeometry(1.0, 0.045, 8, 48), roofTrussMat);
    upperRoof.rotation.x = Math.PI / 2;
    upperRoof.scale.set(28.5, 22.0, 16);
    upperRoof.position.set(0, 22.2, -2.5);
    this.root.add(upperRoof);

    const roofStrip = new THREE.Mesh(new THREE.TorusGeometry(1.0, 0.02, 6, 48), roofRimGlowMat);
    roofStrip.rotation.x = Math.PI / 2;
    roofStrip.scale.set(27.5, 21.2, 12);
    roofStrip.position.set(0, 21.6, -2.5);
    this.root.add(roofStrip);

    // Drifting Illuminated Sky Blimp
    const blimp = new THREE.Group();
    const bBody = new THREE.Mesh(new THREE.SphereGeometry(2.4, 16, 12), roofTrussMat);
    bBody.scale.set(1.0, 0.9, 2.6);
    const bBand = new THREE.Mesh(new THREE.BoxGeometry(3.8, 1.1, 4.6), floodMat);
    bBand.position.y = 0.05;
    const bGondola = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.75, 2.4), darkBaseMat);
    bGondola.position.y = -2.35;
    const bTail = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.4, 2.2), new THREE.MeshStandardMaterial({ color: 0xe63946 }));
    bTail.position.set(0, 0.5, -5.2);
    blimp.add(bBody, bBand, bGondola, bTail);
    this.root.add(blimp);
    this.stadiumBlimp = { group: blimp, radiusX: 38, radiusZ: 28, height: 19.5, speed: 0.16, phase: 0.8 };
  }

  private updateStadium(hazard: HazardSnapshot | null, _dt: number, time: number): void {
    const flashTimer = hazard?.map === 'stadium' ? hazard.goalFlashTimer : 0;
    const lastGoalTeam = hazard?.map === 'stadium' ? hazard.lastGoalTeam : null;
    const goalActive = flashTimer > 0 && lastGoalTeam !== null;

    // Cheering spectators bounce faster & higher during goal celebrations!
    const crowdSpeed = goalActive ? 14 : 4.2;
    const crowdAmp = goalActive ? 0.34 : 0.1;
    this.updateInstancedCrowd(this.stadiumCrowdBatch, time, crowdSpeed, crowdAmp, goalActive);

    for (let i = 0; i < this.stadiumFlags.length; i++) {
      this.stadiumFlags[i].rotation.z = Math.sin(time * 5.2 + i * 0.6) * 0.24;
    }

    const pulse = goalActive ? 0.5 + 0.5 * Math.sin(time * 24) : 0;
    if (this.stadiumFloodMat) {
      this.stadiumFloodMat.emissiveIntensity = goalActive ? 1.5 + pulse * 1.4 : 1.35;
    }
    if (this.stadiumLedMat) {
      this.stadiumLedMat.emissiveIntensity = goalActive
        ? 0.95 + pulse * 0.85
        : 0.55 + 0.18 * Math.sin(time * 3.2);
    }
    for (const sr of this.stadiumSweepRays) {
      const sweepSpeed = goalActive ? 4.8 : 0.75;
      const sweepAmp = goalActive ? 0.16 : 0.065;
      sr.mesh.rotation.z = sr.baseRotZ + Math.sin(time * sweepSpeed + sr.phase) * sweepAmp;
      sr.mesh.rotation.x = sr.baseRotX + Math.cos(time * sweepSpeed * 0.8 + sr.phase) * sweepAmp;
    }

    // Flash & ripple the scored goal net (+X when Red scores, -X when Blue scores!)
    if (this.stadiumGoalGlowLeft && this.stadiumGoalLeft) {
      const leftScored = goalActive && lastGoalTeam === 'blue';
      this.stadiumGoalGlowLeft.emissiveIntensity = leftScored ? 1.8 + pulse * 2.5 : 1.15;
      const sc = leftScored ? 1 + Math.sin(time * 28) * 0.045 : 1;
      this.stadiumGoalLeft.scale.set(sc, 1, sc);
    }
    if (this.stadiumGoalGlowRight && this.stadiumGoalRight) {
      const rightScored = goalActive && lastGoalTeam === 'red';
      this.stadiumGoalGlowRight.emissiveIntensity = rightScored ? 1.8 + pulse * 2.5 : 1.15;
      const sc = rightScored ? 1 + Math.sin(time * 28) * 0.045 : 1;
      this.stadiumGoalRight.scale.set(sc, 1, sc);
    }
  }

  // =========================================================================
  // MAP 7: HOTPOT ("Đại Tiệc Nồi Lẩu" — Yuan-Yang Cauldron + Food Islands)
  // =========================================================================
  private buildHotpot(): void {
    const { map: tofuTex, bumpMap: tofuBump } = this.createTofuTextures();
    const { map: lotusTex, bumpMap: lotusBump } = this.createLotusTextures();
    const { map: mushTex, bumpMap: mushBump } = this.createMushroomTextures();

    const brassMat = makePbrMaterial('ceramicGlazeBrass', {
      color: 0xd99b38,
      repeatX: 6,
      repeatY: 1,
      roughness: 0.26,
      metalness: 0.82,
    });
    const copperDarkMat = makePbrMaterial('ceramicGlazeBrass', {
      color: 0x8d4a22,
      repeatX: 8,
      repeatY: 2,
      roughness: 0.34,
      metalness: 0.74,
    });
    const dividerMat = makePbrMaterial('brushedGoldMetal', { color: 0xc5892f, roughness: 0.3, metalness: 0.78 });
    const tofuMat = new THREE.MeshPhysicalMaterial({
      map: tofuTex,
      bumpMap: tofuBump,
      bumpScale: 0.025,
      roughness: 0.42,
      metalness: 0.02,
      clearcoat: 0.24,
      clearcoatRoughness: 0.45,
    });
    const lotusTopMat = new THREE.MeshStandardMaterial({
      map: lotusTex,
      bumpMap: lotusBump,
      bumpScale: 0.025,
      roughness: 0.56,
      metalness: 0.02,
    });
    const lotusSideMat = new THREE.MeshStandardMaterial({ color: 0xc49562, roughness: 0.68 });
    const mushTopMat = new THREE.MeshStandardMaterial({
      map: mushTex,
      bumpMap: mushBump,
      bumpScale: 0.028,
      roughness: 0.62,
    });
    const mushGillMat = new THREE.MeshStandardMaterial({ color: 0xe6d4af, roughness: 0.78 });
    const bambooMat = makePbrMaterial('agedOakPlanks', {
      color: 0xdba95a,
      repeatX: 2,
      repeatY: 1,
      roughness: 0.44,
      metalness: 0.08,
    });
    const redCordMat = makePbrMaterial('ceramicGlazeBrass', {
      color: 0xc92a2a,
      roughness: 0.28,
      metalness: 0.12,
      clearcoat: 0.6,
    });

    // 1) Giant Hammered Brass Yuan-Yang Cauldron Rim enclosing the arena (rx=15.8, rz=9.8)
    const potWall = new THREE.Mesh(
      new THREE.CylinderGeometry(1.0, 0.9, 3.2, 48, 1, true),
      copperDarkMat
    );
    potWall.scale.set(15.8, 1, 9.8);
    potWall.position.set(0, -1.7, 0);
    this.root.add(potWall);

    const potRim = new THREE.Mesh(new THREE.TorusGeometry(1.0, 0.042, 10, 48), brassMat);
    potRim.rotation.x = -Math.PI / 2;
    potRim.scale.set(15.8, 9.8, 14);
    potRim.position.set(0, -0.08, 0);
    this.root.add(potRim);

    // Ornate embossed brass rim studs & scalloped collar around elliptical cauldron lip
    const rimStudGeo = new THREE.SphereGeometry(0.16, 8, 6);
    for (let i = 0; i < 24; i++) {
      const ra = (i / 24) * Math.PI * 2;
      const stud = new THREE.Mesh(rimStudGeo, dividerMat);
      stud.scale.set(1.1, 0.65, 1.1);
      stud.position.set(Math.cos(ra) * 15.82, 0.08, Math.sin(ra) * 9.82);
      this.root.add(stud);
    }

    const potBelly = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.65, 1.4, 36), copperDarkMat);
    potBelly.scale.set(15.8, 1, 9.8);
    potBelly.position.set(0, -3.5, 0);
    this.root.add(potBelly);

    // Twin ornate dragon-ring brass cauldron handles on West & East
    for (const side of [-1, 1]) {
      const mount = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.75, 1.5), brassMat);
      mount.position.set(side * 16.0, -0.55, 0);
      const boss = new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 8), dividerMat);
      boss.position.set(side * 16.35, -0.42, 0);
      const handle = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.13, 10, 20), brassMat);
      handle.rotation.y = Math.PI / 2;
      handle.rotation.x = side * 0.35;
      handle.position.set(side * 16.5, -0.82, 0);
      this.root.add(mount, boss, handle);
    }

    // 2) Dual Custom GLSL Bubbling Soup Broth Planes (y = -0.78)
    const soupHalfGeo = new THREE.PlaneGeometry(16.2, 20.2, 28, 28);
    soupHalfGeo.rotateX(-Math.PI / 2);

    this.hotpotSpicyShader = this.createHotpotSoupShaderMaterial(true);
    const spicyMesh = new THREE.Mesh(soupHalfGeo, this.hotpotSpicyShader);
    spicyMesh.position.set(-8.1, -0.78, 0);
    this.root.add(spicyMesh);

    this.hotpotBoneShader = this.createHotpotSoupShaderMaterial(false);
    const boneMesh = new THREE.Mesh(soupHalfGeo, this.hotpotBoneShader);
    boneMesh.position.set(8.1, -0.78, 0);
    this.root.add(boneMesh);

    // 3) Center Divider: Box(2.6, 1.0, 15.0) at (0, -0.5, 0) (top y = 0)
    const divider = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.0, 15.0), dividerMat);
    divider.position.set(0, -0.5, 0);
    divider.receiveShadow = true;
    divider.castShadow = true;
    this.root.add(divider);
    this.floorMeshes.push(divider);

    for (const side of [-1, 1]) {
      const divTrim = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.03, 14.9), brassMat);
      divTrim.position.set(side * 1.24, 0.008, 0);
      this.root.add(divTrim);
    }

    // 4) Carved Tofu Cubes: Box(5.2, 1.2, 4.6) at (-5.6, -0.6, -3.6) and (5.6, -0.6, 3.6) + Scallion Garnish
    const tofuGeo = new THREE.BoxGeometry(5.2, 1.2, 4.6);
    const scallionMat = new THREE.MeshStandardMaterial({ color: 0x52b788, roughness: 0.45 });
    const scallionRingGeo = new THREE.TorusGeometry(0.24, 0.055, 6, 12);
    for (const [tx, tz] of [
      [-5.6, -3.6],
      [5.6, 3.6],
    ]) {
      const tofu = new THREE.Mesh(tofuGeo, tofuMat);
      tofu.position.set(tx, -0.6, tz);
      tofu.castShadow = true;
      tofu.receiveShadow = true;
      this.root.add(tofu);
      this.floorMeshes.push(tofu);

      const bevelSkirt = new THREE.Mesh(new THREE.BoxGeometry(5.32, 0.18, 4.72), tofuMat);
      bevelSkirt.position.set(tx, -0.14, tz);
      this.root.add(bevelSkirt);

      for (const [sxOff, szOff, rot] of [
        [-1.1, -0.8, 0.4],
        [0.9, 0.7, -0.6],
        [0.15, -0.25, 1.1],
      ]) {
        const ring = new THREE.Mesh(scallionRingGeo, scallionMat);
        ring.rotation.x = Math.PI / 2;
        ring.rotation.z = rot;
        ring.position.set(tx + sxOff, 0.015, tz + szOff);
        this.root.add(ring);
      }
    }

    // 5) Sliced Lotus Root Cylinders: r=3.1, h=1.2 at (-5.6, -0.6, 3.6) and (5.6, -0.6, -3.6)
    const lotusGeo = new THREE.CylinderGeometry(3.1, 3.05, 1.2, 24);
    const lotusMats = [lotusSideMat, lotusTopMat, lotusSideMat];
    for (const [lx, lz] of [
      [-5.6, 3.6],
      [5.6, -3.6],
    ]) {
      const lotus = new THREE.Mesh(lotusGeo, lotusMats);
      lotus.position.set(lx, -0.6, lz);
      lotus.castShadow = true;
      lotus.receiveShadow = true;
      this.root.add(lotus);
      this.floorMeshes.push(lotus);

      const bevelRing = new THREE.Mesh(new THREE.TorusGeometry(3.04, 0.12, 8, 28), lotusSideMat);
      bevelRing.rotation.x = Math.PI / 2;
      bevelRing.position.set(lx, -0.06, lz);
      this.root.add(bevelRing);
    }

    // 6) Shiitake Mushroom Caps: r=3.3, h=1.2 at (±10.6, -0.6, 0) + Cross-Cut Crown & Gill Skirt
    const mushGeo = new THREE.CylinderGeometry(3.3, 3.0, 1.2, 24);
    const mushMats = [mushGillMat, mushTopMat, mushGillMat];
    const stemGeo = new THREE.CylinderGeometry(1.15, 1.4, 1.4, 14);
    for (const mx of [-10.6, 10.6]) {
      const mush = new THREE.Mesh(mushGeo, mushMats);
      mush.position.set(mx, -0.6, 0);
      mush.castShadow = true;
      mush.receiveShadow = true;
      this.root.add(mush);
      this.floorMeshes.push(mush);

      const gillSkirt = new THREE.Mesh(new THREE.TorusGeometry(3.12, 0.16, 8, 24), mushGillMat);
      gillSkirt.rotation.x = Math.PI / 2;
      gillSkirt.position.set(mx, -0.22, 0);
      this.root.add(gillSkirt);

      for (const ang of [0.45, -0.45]) {
        const starCut = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.018, 0.28), mushGillMat);
        starCut.rotation.y = ang;
        starCut.position.set(mx, 0.008, 0);
        this.root.add(starCut);
      }

      const stem = new THREE.Mesh(stemGeo, mushGillMat);
      stem.position.set(mx, -1.75, 0);
      this.root.add(stem);
    }

    // 7) 6 Bamboo Chopstick Bridges: Box(3.4, 0.4, 2.2) at (±2.2, -0.228, ±3.6) & (±8.2, -0.228, 0)
    const bridgeGeo = new THREE.BoxGeometry(3.4, 0.4, 2.2);
    const chopstickGeo = new THREE.CylinderGeometry(0.16, 0.13, 3.45, 8);
    const bindGeo = new THREE.BoxGeometry(0.24, 0.42, 2.24);
    const bridgeCoords: Array<[number, number]> = [
      [-2.2, -3.6],
      [2.2, -3.6],
      [-2.2, 3.6],
      [2.2, 3.6],
      [-8.2, 0],
      [8.2, 0],
    ];
    for (const [bx, bz] of bridgeCoords) {
      const bridge = new THREE.Mesh(bridgeGeo, bambooMat);
      bridge.position.set(bx, -0.228, bz);
      bridge.castShadow = true;
      bridge.receiveShadow = true;
      this.root.add(bridge);
      this.floorMeshes.push(bridge);

      for (const offZ of [-0.75, -0.25, 0.25, 0.75]) {
        const stick = new THREE.Mesh(chopstickGeo, bambooMat);
        stick.rotation.z = Math.PI / 2;
        stick.position.set(bx, -0.09, bz + offZ);
        this.root.add(stick);

        // Gilded crimson lacquer end-caps on chopstick tips (strictly below y = -0.03)
        for (const tipDir of [-1, 1]) {
          const lacquerCap = new THREE.Mesh(
            new THREE.CylinderGeometry(0.165, 0.165, 0.36, 8),
            tipDir < 0 ? redCordMat : dividerMat
          );
          lacquerCap.rotation.z = Math.PI / 2;
          lacquerCap.position.set(bx + tipDir * 1.54, -0.09, bz + offZ);
          this.root.add(lacquerCap);
        }
      }
      for (const offX of [-1.25, 1.25]) {
        const cord = new THREE.Mesh(bindGeo, redCordMat);
        cord.position.set(bx + offX, -0.225, bz);
        this.root.add(cord);
      }
    }

    // Floating broth ingredients (chili peppers, bok choy, corn wheels) outside walkable zones
    const chiliMat = new THREE.MeshStandardMaterial({ color: 0xe02418, roughness: 0.35 });
    const cornMat = new THREE.MeshStandardMaterial({ color: 0xffd23f, roughness: 0.48 });
    const choyMat = new THREE.MeshStandardMaterial({ color: 0x52b788, roughness: 0.65 });
    const floaterSpecs: Array<{ x: number; z: number; kind: 'chili' | 'corn' | 'choy' }> = [
      { x: -11.5, z: -5.4, kind: 'chili' },
      { x: -2.4, z: -6.8, kind: 'chili' },
      { x: -8.8, z: 5.8, kind: 'chili' },
      { x: 11.5, z: 5.4, kind: 'corn' },
      { x: 2.5, z: 6.6, kind: 'choy' },
      { x: 9.2, z: -5.6, kind: 'corn' },
    ];
    floaterSpecs.forEach((f, idx) => {
      const geo =
        f.kind === 'chili'
          ? new THREE.CapsuleGeometry(0.18, 0.65, 4, 8)
          : f.kind === 'corn'
            ? new THREE.CylinderGeometry(0.45, 0.45, 0.35, 12)
            : new THREE.SphereGeometry(0.42, 8, 6);
      const mesh = new THREE.Mesh(geo, f.kind === 'chili' ? chiliMat : f.kind === 'corn' ? cornMat : choyMat);
      if (f.kind === 'chili') mesh.rotation.z = Math.PI / 2;
      mesh.position.set(f.x, -0.76, f.z);
      this.root.add(mesh);
      this.hotpotFloaters.push({
        group: mesh,
        baseY: -0.76,
        phase: idx * 1.3,
        bobAmp: 0.08,
        bobSpeed: 2.8,
        tiltAmp: 0.14,
      });
    });

    // Banquet table, stove ring, Chinese paper lanterns & giant resting chopsticks/ladle
    const table = new THREE.Mesh(
      new THREE.PlaneGeometry(240, 240),
      new THREE.MeshStandardMaterial({ color: 0x26110e, roughness: 0.45, metalness: 0.12 })
    );
    table.rotation.x = -Math.PI / 2;
    table.position.y = -4.2;
    this.root.add(table);

    const stoveGlow = new THREE.Mesh(
      new THREE.TorusGeometry(11.5, 0.32, 8, 36),
      new THREE.MeshStandardMaterial({ color: 0xff6b2b, emissive: 0xff4500, emissiveIntensity: 1.6 })
    );
    stoveGlow.rotation.x = -Math.PI / 2;
    stoveGlow.scale.set(1, 0.65, 1);
    stoveGlow.position.y = -4.08;
    this.root.add(stoveGlow);

    // Paper lanterns along background banquet rail
    const lanternMat = new THREE.MeshStandardMaterial({
      color: 0xff4d4d,
      emissive: 0xff3b22,
      emissiveIntensity: 1.4,
      roughness: 0.4,
    });
    for (const [idx, [lx, ly, lz]] of [
      [-14, 5.8, -13],
      [-5, 6.8, -15],
      [5, 6.8, -15],
      [14, 5.8, -13],
    ].entries()) {
      const lg = new THREE.Group();
      lg.position.set(lx, ly + 1.4, lz);
      const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.4, 6), brassMat);
      cord.position.y = -0.7;
      const body = new THREE.Mesh(new THREE.SphereGeometry(1.05, 12, 10), lanternMat);
      body.scale.set(1, 1.2, 1);
      body.position.y = -1.4;
      const capTop = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.2, 10), brassMat);
      capTop.position.y = -0.18;
      const capBot = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.2, 10), brassMat);
      capBot.position.y = -2.62;
      lg.add(cord, body, capTop, capBot);
      this.root.add(lg);
      this.hotpotLanterns.push({ group: lg, phase: idx * 1.4 });
    }

    // Giant resting soup ladle & chopsticks leaning outside far-right rim
    const ladleStick = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.16, 12.0, 10), brassMat);
    ladleStick.position.set(14.8, 3.2, -7.8);
    ladleStick.rotation.set(0.32, 0, -0.45);
    this.root.add(ladleStick);

    // Rising broth steam wisp puffs + taller wispy aromatic ribbons
    const steamGeo = new THREE.SphereGeometry(0.65, 8, 6);
    const steamMat = new THREE.MeshStandardMaterial({
      color: 0xfff8f0,
      roughness: 0.95,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    });
    for (let i = 0; i < 18; i++) {
      const side = i % 2 === 0 ? 'left' : 'right';
      const sx = (side === 'left' ? -1 : 1) * (3.2 + (i % 3) * 3.4);
      const sz = ((i % 2) * 2 - 1) * (1.8 + (i % 3) * 1.4);
      const puff = new THREE.Mesh(steamGeo, steamMat.clone());
      if (i >= 12) puff.scale.set(0.9, 1.8, 0.9);
      puff.position.set(sx, 0.2, sz);
      this.root.add(puff);
      this.hotpotSteamPuffs.push({
        mesh: puff,
        side,
        x: sx,
        z: sz,
        phase: (i % 6) / 6,
        speed: i >= 12 ? 0.34 + (i % 3) * 0.08 : 0.48 + (i % 3) * 0.12,
        heightSpan: i >= 12 ? 6.2 : 3.6,
      });
    }
    steamMat.dispose();

    // Warm golden banquet chandelier god-ray cones above the cauldron
    for (const gx of [-4.8, 4.8]) {
      this.addGodRayShaft({
        x: gx,
        y: 6.4,
        z: -1.5,
        topR: 1.5,
        botR: 4.5,
        height: 13.5,
        rotX: 0.15,
        rotZ: gx < 0 ? -0.1 : 0.1,
        color: 0xffd796,
        opacity: 0.12,
      });
    }

    // Imperial Crimson Banquet Palace (r = 45..75m): lacquered red columns, gold temple roof eaves, chandeliers & porcelain bowls
    const palaceRedMat = new THREE.MeshStandardMaterial({ color: 0x9b1c1c, roughness: 0.34, metalness: 0.18 });
    const palaceRoofMat = new THREE.MeshStandardMaterial({ color: 0x2c1b22, roughness: 0.48, metalness: 0.28 });
    const celadonMat = new THREE.MeshStandardMaterial({ color: 0xd8f3dc, roughness: 0.22, metalness: 0.08 });
    const colGeo = new THREE.CylinderGeometry(1.5, 1.7, 26, 12);
    const colBaseGeo = new THREE.CylinderGeometry(2.3, 2.5, 1.4, 12);
    for (let i = 0; i < 8; i++) {
      const a = Math.PI * 0.92 + (i / 7) * Math.PI * 1.16;
      const dist = 54;
      const px = Math.cos(a) * dist;
      const pz = Math.sin(a) * dist;
      const pillar = new THREE.Group();
      pillar.position.set(px, -4.2, pz);
      const pBase = new THREE.Mesh(colBaseGeo, brassMat);
      pBase.position.y = 0.7;
      const pShaft = new THREE.Mesh(colGeo, palaceRedMat);
      pShaft.position.y = 13.5;
      const pRing = new THREE.Mesh(new THREE.TorusGeometry(1.65, 0.22, 8, 16), brassMat);
      pRing.rotation.x = Math.PI / 2;
      pRing.position.y = 24.5;
      pillar.add(pBase, pShaft, pRing);
      this.root.add(pillar);
    }

    // Curved Imperial Palace Roof Beam & Golden Lantern Chandeliers along rear horizon
    const mainBeam = new THREE.Mesh(new THREE.BoxGeometry(108, 3.2, 5.2), palaceRoofMat);
    mainBeam.position.set(0, 22.0, -52);
    const goldEave = new THREE.Mesh(new THREE.BoxGeometry(112, 1.1, 6.2), brassMat);
    goldEave.position.set(0, 23.8, -51);
    this.root.add(mainBeam, goldEave);

    for (const cx of [-26, 0, 26]) {
      const chan = new THREE.Group();
      chan.position.set(cx, 18.5, -34);
      const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 6.0, 6), brassMat);
      chain.position.y = 3.0;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(2.8, 0.24, 8, 20), brassMat);
      ring.rotation.x = Math.PI / 2;
      const coreGlow = new THREE.Mesh(new THREE.SphereGeometry(1.4, 12, 10), lanternMat);
      chan.add(chain, ring, coreGlow);
      this.root.add(chan);
    }

    // Oversized Glazed Porcelain Banquet Side Bowls on outer table (r ~ 34..42m)
    for (const [bx, bz] of [
      [-34, -18],
      [34, -18],
    ]) {
      const bowl = new THREE.Mesh(new THREE.CylinderGeometry(5.2, 3.1, 3.4, 20), celadonMat);
      bowl.position.set(bx, -2.5, bz);
      const bowlRim = new THREE.Mesh(new THREE.TorusGeometry(5.1, 0.28, 8, 24), brassMat);
      bowlRim.rotation.x = Math.PI / 2;
      bowlRim.position.set(bx, -0.8, bz);
      this.root.add(bowl, bowlRim);
    }

    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        this.addCelebrationPyro(sx * 15.6, -0.3, sz * 9.4, 0.95);
      }
    }
  }

  private updateHotpot(hazard: HazardSnapshot | null, _dt: number, time: number): void {
    const boilSide = hazard?.map === 'hotpot' ? hazard.boilSide : null;
    const steamInt = hazard?.map === 'hotpot' ? hazard.steamIntensity : 0.35;
    const leftBoil = boilSide === 'left' || boilSide === 'both' ? 1.0 : 0.0;
    const rightBoil = boilSide === 'right' || boilSide === 'both' ? 1.0 : 0.0;

    if (this.hotpotSpicyShader) {
      this.hotpotSpicyShader.uniforms.uTime.value = time;
      this.hotpotSpicyShader.uniforms.uBoil.value = leftBoil;
      this.hotpotSpicyShader.uniforms.uSteam.value = steamInt;
    }
    if (this.hotpotBoneShader) {
      this.hotpotBoneShader.uniforms.uTime.value = time;
      this.hotpotBoneShader.uniforms.uBoil.value = rightBoil;
      this.hotpotBoneShader.uniforms.uSteam.value = steamInt;
    }

    for (const fl of this.hotpotFloaters) {
      fl.group.position.y = fl.baseY + Math.sin(time * fl.bobSpeed + fl.phase) * fl.bobAmp;
      fl.group.rotation.z = Math.sin(time * 2.1 + fl.phase) * fl.tiltAmp;
    }

    for (const sp of this.hotpotSteamPuffs) {
      const sideBoost = (sp.side === 'left' ? leftBoil : rightBoil) * 0.8 + steamInt * 0.5;
      const p = (sp.phase + time * sp.speed * (1 + sideBoost * 0.6)) % 1;
      const span = sp.heightSpan ?? 3.6;
      sp.mesh.position.set(
        sp.x + Math.sin(time * 1.8 + sp.phase * 6) * 0.35,
        -0.3 + p * (span + sideBoost * 2.2),
        sp.z
      );
      sp.mesh.scale.set(
        0.65 + p * (1.1 + sideBoost * 0.5),
        span > 4 ? 1.15 + p * 1.4 : 0.65 + p * (1.1 + sideBoost * 0.5),
        0.65 + p * (1.1 + sideBoost * 0.5)
      );
      (sp.mesh.material as THREE.MeshStandardMaterial).opacity =
        Math.sin(p * Math.PI) * Math.min(0.45, 0.16 + sideBoost * 0.24);
    }
  }

  // =========================================================================
  // MAP 8: PIRATE ("Đại Chiến Hải Tặc" — Twin Galleons + Gangplanks + Ocean)
  // =========================================================================
  private createJollyRogerTexture(): THREE.CanvasTexture {
    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;

    ctx.clearRect(0, 0, size, size);
    ctx.strokeStyle = 'rgba(28, 22, 18, 0.85)';
    ctx.fillStyle = 'rgba(28, 22, 18, 0.85)';
    ctx.lineWidth = 22;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(148, 360);
    ctx.lineTo(364, 164);
    ctx.moveTo(364, 360);
    ctx.lineTo(148, 164);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(256, 220, 74, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(216, 265, 80, 48);

    ctx.fillStyle = '#f4ebd9';
    ctx.beginPath();
    ctx.arc(228, 222, 16, 0, Math.PI * 2);
    ctx.arc(284, 222, 16, 0, Math.PI * 2);
    ctx.fill();

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return this.trackTexture(tex);
  }

  private buildPirate(): void {
    const jollyTex = this.createJollyRogerTexture();

    const deckMat = makePbrMaterial('agedOakPlanks', {
      repeatX: 3,
      repeatY: 4,
      color: 0xb87b4a,
      roughness: 0.66,
      metalness: 0.06,
    });
    const hullWoodMat = makePbrMaterial('agedOakPlanks', {
      color: 0x5c361d,
      repeatX: 4,
      repeatY: 2,
      roughness: 0.72,
      metalness: 0.06,
    });
    const trimGoldMat = makePbrMaterial('brushedGoldMetal', { roughness: 0.28, metalness: 0.82 });
    const darkIronMat = makePbrMaterial('rivetedNavalSteel', { color: 0x262a32, roughness: 0.44, metalness: 0.68 });
    const sailMat = makePbrMaterial('weatheredCanvasSail', {
      repeatX: 2,
      repeatY: 2,
      color: 0xf7edd6,
      side: THREE.DoubleSide,
    });
    const jollyMat = new THREE.MeshBasicMaterial({
      map: jollyTex,
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ropeMat = makePbrMaterial('stitchedLeather', { color: 0xc9a36b, roughness: 0.88 });
    const lanternMat = new THREE.MeshStandardMaterial({
      color: 0xffd166,
      emissive: 0xff9f1c,
      emissiveIntensity: 1.5,
    });

    const shipsGroup = new THREE.Group();
    this.root.add(shipsGroup);

    // 1) Twin Galleon Main Decks (Box 8.4x1.6x16.8 at ±7.4, -0.8, 0), Poop Decks (7.8x1.0x4.2 at ±7.4, 0.5, -6.2) & Steps
    const buildGalleon = (side: -1 | 1): THREE.Group => {
      const sg = new THREE.Group();
      sg.position.set(side * 7.4, 0, 0);

      const mainDeck = new THREE.Mesh(new THREE.BoxGeometry(8.4, 1.6, 16.8), deckMat);
      mainDeck.position.set(0, -0.8, 0);
      mainDeck.castShadow = true;
      mainDeck.receiveShadow = true;
      sg.add(mainDeck);
      this.floorMeshes.push(mainDeck);

      const poopDeck = new THREE.Mesh(new THREE.BoxGeometry(7.8, 1.0, 4.2), deckMat);
      poopDeck.position.set(0, 0.5, -6.2);
      poopDeck.castShadow = true;
      poopDeck.receiveShadow = true;
      sg.add(poopDeck);
      this.floorMeshes.push(poopDeck);

      const poopStep = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.5, 1.3), deckMat);
      poopStep.position.set(0, 0.25, -3.45);
      poopStep.castShadow = true;
      poopStep.receiveShadow = true;
      sg.add(poopStep);
      this.floorMeshes.push(poopStep);

      const stepTrim = new THREE.Mesh(new THREE.BoxGeometry(3.84, 0.1, 1.34), trimGoldMat);
      stepTrim.position.set(0, 0.43, -3.45);
      sg.add(stepTrim);

      // Gold trim around poop deck
      const poopTrim = new THREE.Mesh(new THREE.BoxGeometry(7.9, 0.14, 4.3), trimGoldMat);
      poopTrim.position.set(0, 0.92, -6.2);
      sg.add(poopTrim);

      // Lower curved hull belly & prow/bowsprit strictly below y = -0.06
      const lowerHull = new THREE.Mesh(new THREE.CylinderGeometry(4.1, 3.1, 16.4, 16), hullWoodMat);
      lowerHull.rotation.x = Math.PI / 2;
      lowerHull.scale.set(1, 1, 0.34);
      lowerHull.position.set(0, -1.6, 0);
      sg.add(lowerHull);

      const prow = new THREE.Mesh(new THREE.ConeGeometry(4.0, 4.4, 6), hullWoodMat);
      prow.rotation.x = Math.PI / 2;
      prow.scale.set(1, 1, 0.34);
      prow.position.set(0, -1.1, 10.2);
      sg.add(prow);

      const bowsprit = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.28, 4.2, 10), hullWoodMat);
      bowsprit.rotation.x = Math.PI / 2 - 0.22;
      bowsprit.position.set(0, -0.35, 10.8);
      sg.add(bowsprit);

      // Golden sculpted figurehead bust mounted cleanly under bowsprit prow
      const figGroup = new THREE.Group();
      figGroup.position.set(0, -0.55, 11.4);
      const figTorso = new THREE.Mesh(new THREE.ConeGeometry(0.38, 1.15, 8), trimGoldMat);
      figTorso.rotation.x = Math.PI / 2 - 0.35;
      const figHead = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8), trimGoldMat);
      figHead.position.set(0, 0.34, 0.32);
      figGroup.add(figTorso, figHead);
      sg.add(figGroup);

      // Ornate stern cabin transom & glowing lanterns at z = -8.45
      const sternWall = new THREE.Mesh(new THREE.BoxGeometry(7.9, 2.2, 0.35), hullWoodMat);
      sternWall.position.set(0, 0.0, -8.48);
      sg.add(sternWall);

      const sternGild = new THREE.Mesh(new THREE.BoxGeometry(8.05, 0.24, 0.42), trimGoldMat);
      sternGild.position.set(0, 1.05, -8.48);
      sg.add(sternGild);

      for (const lzOff of [-2.4, 2.4]) {
        const lantern = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.2, 0.48, 8), lanternMat);
        lantern.position.set(lzOff, 1.35, -8.52);
        sg.add(lantern);
      }
      this.addContactAoPad(0, 0, -3.45, 4.4, 2.0, sg);
      this.addContactAoPad(side * 4.05, 0, -1.2, 1.6, 1.6, sg);

      // Captain's wooden helm wheel on stern rail (z = -8.05, clear of central fighting deck)
      const wheelGroup = new THREE.Group();
      wheelGroup.position.set(0, 1.55, -8.05);
      const wheelRim = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.07, 8, 16), hullWoodMat);
      wheelGroup.add(wheelRim);
      for (let sp = 0; sp < 4; sp++) {
        const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.15, 6), trimGoldMat);
        spoke.rotation.z = (sp * Math.PI) / 4;
        wheelGroup.add(spoke);
      }
      sg.add(wheelGroup);

      // Carved oak plank bulwarks, gunport shutters & stern balustrade spindles (strictly along outer flank |lx| >= 4.05)
      const outerX = side * 4.05;
      const bulwarkPlank = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.44, 11.5), hullWoodMat);
      bulwarkPlank.position.set(outerX + side * 0.08, 0.22, 2.1);
      const bulwarkCap = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.09, 11.65), trimGoldMat);
      bulwarkCap.position.set(outerX + side * 0.08, 0.48, 2.1);
      sg.add(bulwarkPlank, bulwarkCap);

      const postGeo = new THREE.CylinderGeometry(0.09, 0.11, 0.68, 8);
      for (let pz = -3.4; pz <= 7.6; pz += 2.75) {
        const post = new THREE.Mesh(postGeo, hullWoodMat);
        post.position.set(outerX, 0.34, pz);
        sg.add(post);
      }
      // Framed gunport shutters along outer hull skirt
      for (const gzPort of [-1.8, 1.2, 4.2, 6.8]) {
        const shutter = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.42, 0.56), hullWoodMat);
        shutter.position.set(outerX + side * 0.22, -0.42, gzPort);
        shutter.rotation.z = -side * 0.32;
        const hingeBar = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.06, 0.58), darkIronMat);
        hingeBar.position.set(outerX + side * 0.23, -0.26, gzPort);
        sg.add(shutter, hingeBar);
      }
      // Carved stern poop-deck taffrail balustrade spindles (z = -8.36)
      const taffRail = new THREE.Mesh(new THREE.BoxGeometry(7.7, 0.1, 0.16), hullWoodMat);
      taffRail.position.set(0, 1.48, -8.36);
      sg.add(taffRail);
      for (let bx = -3.5; bx <= 3.51; bx += 0.7) {
        const spindle = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.46, 8), trimGoldMat);
        spindle.position.set(bx, 1.23, -8.36);
        sg.add(spindle);
      }

      const ropeRail = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 11.4, 8), ropeMat);
      ropeRail.rotation.x = Math.PI / 2;
      ropeRail.position.set(outerX, 0.62, 2.1);
      sg.add(ropeRail);

      // Tall wooden mast on outer rail (localX = side*4.05, z = -1.2) + billowing canvas sail
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.34, 10.6, 10), hullWoodMat);
      mast.position.set(outerX, 5.2, -1.2);
      mast.castShadow = true;
      sg.add(mast);

      const yardArm = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 6.2, 8), hullWoodMat);
      yardArm.rotation.x = Math.PI / 2;
      yardArm.position.set(outerX - side * 0.25, 8.2, -1.2);
      sg.add(yardArm);

      // Crow's nest oak lookout barrel high near masthead
      const crowsNest = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.52, 0.68, 10), hullWoodMat);
      crowsNest.position.set(outerX, 9.0, -1.2);
      const nestRim = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.06, 6, 12), trimGoldMat);
      nestRim.rotation.x = Math.PI / 2;
      nestRim.position.set(outerX, 9.34, -1.2);
      sg.add(crowsNest, nestRim);

      // Braided rigging shroud ropes draping from masthead to rails
      for (const rzOff of [-3.2, 3.2]) {
        const shroud = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 9.2, 6), ropeMat);
        shroud.position.set(outerX, 4.6, -1.2 + rzOff * 0.5);
        shroud.rotation.x = rzOff > 0 ? -0.34 : 0.34;
        sg.add(shroud);
      }

      const sailGeo = new THREE.PlaneGeometry(5.6, 4.4, 8, 6);
      const sPos = sailGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < sPos.count; i++) {
        const u = sPos.getX(i) / 2.8;
        const v = sPos.getY(i) / 2.2;
        const belly = Math.cos(u * Math.PI * 0.5) * Math.cos(v * Math.PI * 0.5) * 0.95;
        sPos.setZ(i, -side * belly);
      }
      sailGeo.computeVertexNormals();
      const sail = new THREE.Mesh(sailGeo, sailMat);
      sail.rotation.y = Math.PI / 2;
      sail.position.set(outerX - side * 0.35, 5.9, -1.2);
      sail.castShadow = true;
      const jollyDecal = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 3.2), jollyMat);
      jollyDecal.position.set(0, 0, -side * 1.02);
      sail.add(jollyDecal);
      sg.add(sail);
      this.pirateSails.push(sail);

      // Pirate flag pennant at mast top
      const flag = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.65, 0.05), darkIronMat);
      flag.position.set(outerX + side * 0.65, 10.1, -1.2);
      sg.add(flag);

      shipsGroup.add(sg);
      return sg;
    };

    this.piratePortShip = buildGalleon(-1);
    this.pirateStarboardShip = buildGalleon(1);

    // 2) Two Rope-and-Plank Gangplanks: Box(7.0, 0.5, 2.6) at (0, -0.258, -2.6) and (0, -0.258, 3.6)
    const plankGeo = new THREE.BoxGeometry(7.0, 0.5, 2.6);
    const gangRopeGeo = new THREE.CylinderGeometry(0.05, 0.05, 7.0, 6);
    for (const gz of [-2.6, 3.6]) {
      const gangplank = new THREE.Mesh(plankGeo, deckMat);
      gangplank.position.set(0, -0.258, gz);
      gangplank.castShadow = true;
      gangplank.receiveShadow = true;
      shipsGroup.add(gangplank);
      this.floorMeshes.push(gangplank);

      for (const side of [-1, 1]) {
        const ropeEdge = new THREE.Mesh(gangRopeGeo, ropeMat);
        ropeEdge.rotation.z = Math.PI / 2;
        ropeEdge.position.set(0, 0.025, gz + side * 1.24);
        shipsGroup.add(ropeEdge);
      }
    }

    // 3) Animated GLSL Turquoise Tropical Ocean Shader (mode = 3.0)
    const oceanGeo = new THREE.PlaneGeometry(260, 260, 64, 64);
    oceanGeo.rotateX(-Math.PI / 2);
    this.pirateWaterShader = this.createWaterShaderMaterial({
      deepColor: 0x054f75,
      shallowColor: 0x20e2ce,
      foamColor: 0xf4feff,
      sunColor: 0xfff3c4,
      waveScale: 1.2,
      mode: 3.0,
      waterLevel: -2.4,
      opacity: 0.9,
    });
    const ocean = new THREE.Mesh(oceanGeo, this.pirateWaterShader);
    ocean.position.y = -2.4;
    this.root.add(ocean);

    // Animated undulating elliptical ocean foam rings hugging BOTH galleon hulls at waterline
    for (const side of [-1, 1]) {
      const hullFoam = new THREE.Mesh(
        new THREE.RingGeometry(4.35, 5.25, 40),
        new THREE.MeshBasicMaterial({
          color: 0xf2feff,
          transparent: true,
          opacity: 0.56,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      hullFoam.rotation.x = -Math.PI / 2;
      hullFoam.scale.set(1.02, 1.98, 1);
      hullFoam.position.set(side * 7.4, -2.33, 0.6);
      this.root.add(hullFoam);
      this.pirateHullFoams.push(hullFoam);
    }

    // Realistic staved oak barrels with foam rings + palm-crowned tropical islands
    for (const [idx, [bx, bz]] of [
      [-18, 12],
      [19, -11],
      [0, -18],
      [-21, -14],
    ].entries()) {
      const barrel = createWoodenBarrel(true);
      barrel.rotation.z = 0.25;
      barrel.position.set(bx, -2.52, bz);
      this.root.add(barrel);
      this.pirateBarrels.push({
        group: barrel,
        baseY: -2.52,
        phase: idx * 1.5,
        bobAmp: 0.16,
        bobSpeed: 2.1,
        tiltAmp: 0.18,
      });
    }

    const sandMat = makePbrMaterial('weatheredCanvasSail', { color: 0xf4d58d, roughness: 0.85, repeatX: 2, repeatY: 2 });
    for (const [ix, iz, r] of [
      [-56, -54, 10],
      [58, -62, 12],
      [0, -78, 14],
    ]) {
      const isl = new THREE.Group();
      isl.position.set(ix, -2.7, iz);
      const mound = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.55, r, 3.2, 12), sandMat);
      mound.position.y = 1.2;
      const palm = createRealisticTree('palm', 2.6);
      palm.position.set(0, 2.5, 0);
      isl.add(mound, palm);
      this.root.add(isl);
    }

    // Living tropical ocean shark fin + wheeling overhead seagulls
    this.spawnOceanLife(-2.36, 18.5, 13.5);

    // Towering Skull-Rock Sea Arch (-46, -2.5, -52) with eerie lantern eyes
    const cragMat = new THREE.MeshStandardMaterial({ color: 0x3b444f, roughness: 0.88 });
    const skullArch = new THREE.Group();
    skullArch.position.set(-46, -2.6, -52);
    skullArch.rotation.y = 0.35;
    const archCurve = new THREE.Mesh(new THREE.TorusGeometry(11.0, 3.4, 8, 16, Math.PI), cragMat);
    archCurve.position.y = 2.0;
    const skullDome = new THREE.Mesh(new THREE.SphereGeometry(7.2, 10, 8), cragMat);
    skullDome.scale.set(1.1, 1.25, 0.95);
    skullDome.position.set(0, 14.5, 0);
    const eyeGlowMat = new THREE.MeshStandardMaterial({
      color: 0x72efdd,
      emissive: 0x2ec4b6,
      emissiveIntensity: 1.45,
    });
    for (const ex of [-2.4, 2.4]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(1.15, 8, 6), eyeGlowMat);
      eye.position.set(ex, 15.2, 5.8);
      skullArch.add(eye);
    }
    skullArch.add(archCurve, skullDome);
    this.root.add(skullArch);

    // Smoking Volcano Fortress Island (56, -2.5, -60)
    const volcFort = new THREE.Group();
    volcFort.position.set(56, -2.6, -60);
    const vCone = new THREE.Mesh(new THREE.ConeGeometry(16.0, 24.0, 7), cragMat);
    vCone.position.y = 10.5;
    const vCrater = new THREE.Mesh(
      new THREE.CylinderGeometry(3.8, 4.4, 1.4, 10),
      new THREE.MeshStandardMaterial({ color: 0xff5400, emissive: 0xff4500, emissiveIntensity: 1.6 })
    );
    vCrater.position.y = 22.0;
    const vWall = new THREE.Mesh(new THREE.CylinderGeometry(11.5, 12.2, 4.2, 8), cragMat);
    vWall.position.y = 2.2;
    volcFort.add(vCone, vCrater, vWall);
    this.root.add(volcFort);

    // Distant Patrolling Pirate Frigate firing periodic broadside flash + smoke
    const frigate = new THREE.Group();
    const fHull = new THREE.Mesh(new THREE.BoxGeometry(4.2, 2.8, 14.0), darkIronMat);
    fHull.position.y = 1.2;
    for (const mz of [-4.0, 0, 4.0]) {
      const mPole = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 10.5, 6), hullWoodMat);
      mPole.position.set(0, 6.8, mz);
      const fSail = new THREE.Mesh(new THREE.BoxGeometry(5.2, 4.2, 0.16), darkIronMat);
      fSail.position.set(0, 7.6, mz);
      frigate.add(mPole, fSail);
    }
    const flashMesh = new THREE.Mesh(
      new THREE.SphereGeometry(1.1, 8, 6),
      new THREE.MeshBasicMaterial({ color: 0xffd166 })
    );
    flashMesh.position.set(2.8, 1.6, 0);
    flashMesh.visible = false;
    const smokeMat = new THREE.MeshBasicMaterial({
      color: 0xf1f5f9,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
    });
    const smokeMesh = new THREE.Mesh(new THREE.SphereGeometry(1.2, 8, 6), smokeMat);
    smokeMesh.visible = false;
    frigate.add(flashMesh, smokeMesh);
    this.root.add(frigate);
    this.pirateEnemyShip = { group: frigate, flashMesh, smokeMesh, smokeMat, baseZ: -48 };
  }

  private updatePirate(hazard: HazardSnapshot | null, _dt: number, time: number): void {
    const waveRoll = hazard?.map === 'pirate' ? hazard.waveRoll : Math.sin(time * 1.3) * 0.032;

    if (this.pirateWaterShader) {
      this.pirateWaterShader.uniforms.uTime.value = time;
    }
    if (this.piratePortShip) {
      this.piratePortShip.rotation.z = waveRoll * 0.35;
      this.piratePortShip.position.y = Math.sin(time * 1.6) * 0.025;
    }
    if (this.pirateStarboardShip) {
      this.pirateStarboardShip.rotation.z = -waveRoll * 0.3;
      this.pirateStarboardShip.position.y = Math.cos(time * 1.6) * 0.025;
    }
    for (let i = 0; i < this.pirateSails.length; i++) {
      this.pirateSails[i].rotation.y = Math.PI / 2 + Math.sin(time * 2.2 + i * 1.5) * 0.08;
    }
    for (const b of this.pirateBarrels) {
      b.group.position.y = b.baseY + Math.sin(time * b.bobSpeed + b.phase) * b.bobAmp;
      b.group.rotation.x = Math.sin(time * 1.7 + b.phase) * b.tiltAmp;
    }
    for (let i = 0; i < this.pirateHullFoams.length; i++) {
      const foam = this.pirateHullFoams[i];
      const swell = 1 + Math.sin(time * 2.7 + i * Math.PI) * 0.045;
      foam.scale.set(1.02 * swell, 1.98 * swell, 1);
      foam.position.y = -2.33 + Math.sin(time * 1.9 + i) * 0.03;
      (foam.material as THREE.MeshBasicMaterial).opacity = 0.46 + 0.18 * Math.sin(time * 3.1 + i * 1.7);
    }
  }

  // =========================================================================
  // MAP 9: BLACKHOLE ("Phòng Thí Nghiệm Hố Đen" — Orbital Lab + Accretion Vortex)
  // =========================================================================
  private buildBlackhole(): void {
    const { map: deckTex, bumpMap: deckBump } = this.createLabDeckTextures();

    const deckTopMat = makePbrMaterial('brushedSciFiCarbon', {
      map: deckTex,
      bumpMap: deckBump,
      bumpScale: 0.025,
      repeatX: 4,
      repeatY: 4,
      roughness: 0.36,
      metalness: 0.6,
    });
    const hullMat = makePbrMaterial('brushedSciFiCarbon', { color: 0x161d2f, repeatX: 4, repeatY: 2, roughness: 0.42, metalness: 0.74 });
    const trimMat = makePbrMaterial('rivetedNavalSteel', { color: 0x2c3b59, repeatX: 4, repeatY: 1, roughness: 0.32, metalness: 0.78 });
    const cyanGlowMat = new THREE.MeshStandardMaterial({
      color: 0x45e8ff,
      emissive: 0x18bfff,
      emissiveIntensity: 1.35,
      roughness: 0.2,
    });

    // 1) Main Circular High-Tech Lab Deck: Cylinder(r=11.8, h=1.2) at (0, -0.6, 0) (top y = 0)
    const deckGeo = new THREE.CylinderGeometry(11.8, 11.8, 1.2, 48);
    const deck = new THREE.Mesh(deckGeo, [hullMat, deckTopMat, hullMat]);
    deck.position.set(0, -0.6, 0);
    deck.receiveShadow = true;
    deck.castShadow = true;
    this.root.add(deck);
    this.floorMeshes.push(deck);

    // Underside stabilizer collar & glowing thruster core strictly below y = -0.05
    const rimCollar = new THREE.Mesh(new THREE.TorusGeometry(11.86, 0.09, 8, 56), trimMat);
    rimCollar.rotation.x = Math.PI / 2;
    rimCollar.position.y = -0.14;
    this.root.add(rimCollar);

    const underPod = new THREE.Mesh(new THREE.CylinderGeometry(8.5, 4.2, 1.6, 24), hullMat);
    underPod.position.set(0, -2.0, 0);
    this.root.add(underPod);

    const underGlow = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 1.8, 0.5, 16), cyanGlowMat);
    underGlow.position.set(0, -2.95, 0);
    this.root.add(underGlow);

    // Central floor containment glow ring beneath the black hole
    const floorGlowMat = new THREE.MeshStandardMaterial({
      color: 0x42e8ff,
      emissive: 0x1dc8ff,
      emissiveIntensity: 1.2,
      roughness: 0.25,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -2,
    });
    this.blackholeFloorGlowMat = floorGlowMat;
    const floorRingGeo = new THREE.RingGeometry(2.05, 2.38, 48);
    floorRingGeo.rotateX(-Math.PI / 2);
    const floorRing = new THREE.Mesh(floorRingGeo, floorGlowMat);
    floorRing.position.y = 0.015;
    this.root.add(floorRing);

    // 2) Central Hovering GLSL Black Hole Accretion Vortex at (0, 3.0, 0)
    const vortexGroup = new THREE.Group();
    vortexGroup.position.set(0, 3.0, 0);
    vortexGroup.rotation.set(0.2, 0, -0.12);

    const coreMat = new THREE.MeshBasicMaterial({ color: 0x030308 });
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.95, 24, 18), coreMat);
    vortexGroup.add(core);

    const photonRim = new THREE.Mesh(
      new THREE.TorusGeometry(1.02, 0.06, 10, 36),
      new THREE.MeshBasicMaterial({ color: 0xc77dff, transparent: true, opacity: 0.88 })
    );
    vortexGroup.add(photonRim);

    const discGeo = new THREE.RingGeometry(0.92, 4.4, 64, 8);
    discGeo.rotateX(-Math.PI / 2);
    this.blackholeShader = this.createBlackholeAccretionShaderMaterial();
    const disc = new THREE.Mesh(discGeo, this.blackholeShader);
    vortexGroup.add(disc);

    // Concentric contracting gravity distortion pulse rings
    const pulseGeo = new THREE.TorusGeometry(1.0, 0.035, 8, 40);
    for (let i = 0; i < 3; i++) {
      const rMat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? 0x9d4edd : 0x4cc9f0,
        transparent: true,
        opacity: 0.55,
      });
      const rMesh = new THREE.Mesh(pulseGeo, rMat);
      rMesh.rotation.x = Math.PI / 2;
      rMesh.scale.setScalar(1.8 + i * 1.1);
      vortexGroup.add(rMesh);
      this.blackholePulseRings.push(rMesh);
      this.blackholeRingMats.push(rMat);
    }
    this.root.add(vortexGroup);
    this.blackholeVortexGroup = vortexGroup;

    // 3) Sci-Fi Orbital Lab Backdrop: tilted orbital rings, floating containment pylons & star nodes
    const orbitalGroup = new THREE.Group();
    const ring1 = new THREE.Mesh(new THREE.TorusGeometry(23.5, 0.42, 8, 56), trimMat);
    ring1.rotation.set(Math.PI / 2 + 0.18, 0, 0.1);
    ring1.position.y = -1.2;
    const ring2 = new THREE.Mesh(new THREE.TorusGeometry(29.0, 0.28, 6, 56), cyanGlowMat);
    ring2.rotation.set(Math.PI / 2 - 0.24, 0, -0.15);
    ring2.position.y = 1.6;
    orbitalGroup.add(ring1, ring2);

    const pylonGeo = new THREE.CylinderGeometry(0.45, 0.65, 9.0, 8);
    const pylonBeaconGeo = new THREE.SphereGeometry(0.55, 10, 8);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.26;
      const px = Math.cos(a) * 21.0;
      const pz = Math.sin(a) * 21.0;
      const pylon = new THREE.Mesh(pylonGeo, hullMat);
      pylon.position.set(px, 0.5, pz);
      const beacon = new THREE.Mesh(pylonBeaconGeo, cyanGlowMat);
      beacon.position.set(px, 5.2, pz);
      orbitalGroup.add(pylon, beacon);
    }

    // Cosmic starfield backdrop particles
    const starGeo = new THREE.SphereGeometry(0.18, 5, 4);
    const starMat = new THREE.MeshBasicMaterial({ color: 0xcbe8ff });
    for (let i = 0; i < 42; i++) {
      const a = (i * 2.39996) % (Math.PI * 2);
      const dist = 34 + (i % 7) * 5.2;
      const sy = -10 + ((i * 7) % 24);
      const star = new THREE.Mesh(starGeo, starMat);
      star.position.set(Math.cos(a) * dist, sy, Math.sin(a) * dist);
      orbitalGroup.add(star);
    }

    this.root.add(orbitalGroup);
    this.blackholeOrbitalGroup = orbitalGroup;

    // Drifting cosmic asteroids orbiting in deep space
    const rockGeo = new THREE.DodecahedronGeometry(0.65, 0);
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x3b3556, roughness: 0.78, metalness: 0.22 });
    const crystalRockMat = new THREE.MeshStandardMaterial({
      color: 0x5c3e8c,
      emissive: 0x3b1f72,
      emissiveIntensity: 0.45,
      roughness: 0.55,
    });
    for (let i = 0; i < 14; i++) {
      const mesh = new THREE.Mesh(rockGeo, i % 3 === 0 ? crystalRockMat : rockMat);
      const sc = 0.6 + (i % 4) * 0.42;
      mesh.scale.set(sc * 1.2, sc * 0.85, sc);
      this.root.add(mesh);
      this.bgAsteroids.push({
        mesh,
        orbitRadius: 16.5 + (i % 6) * 3.1,
        orbitY: -5.5 + (i % 5) * 2.8,
        speed: 0.08 + (i % 4) * 0.035,
        phase: (i / 14) * Math.PI * 2,
        spinX: 0.35 + (i % 3) * 0.2,
        spinY: 0.45 + (i % 2) * 0.3,
      });
    }

    // Cosmic containment god-ray beams descending toward the accretion vortex
    this.addGodRayShaft({
      x: 0,
      y: 7.2,
      z: 0,
      topR: 1.8,
      botR: 5.4,
      height: 15.5,
      color: 0x9b6bff,
      opacity: 0.14,
    });
    const bhRayA = this.godRayMeshes[this.godRayMeshes.length - 1];
    if (bhRayA) this.blackholeCenterRays.push(bhRayA);
    this.addGodRayShaft({
      x: 0,
      y: 6.4,
      z: 0,
      topR: 0.9,
      botR: 3.1,
      height: 14.0,
      rotZ: 0.08,
      color: 0x45e8ff,
      opacity: 0.11,
    });
    const bhRayB = this.godRayMeshes[this.godRayMeshes.length - 1];
    if (bhRayB) this.blackholeCenterRays.push(bhRayB);

    // Colossal Interstellar Dyson Ring Megastructure (r = 74m) + Fractured Planetary Rings
    const dysonGroup = new THREE.Group();
    dysonGroup.rotation.set(0.24, 0, -0.18);
    const dysonRing = new THREE.Mesh(new THREE.TorusGeometry(74, 1.6, 8, 64), trimMat);
    dysonGroup.add(dysonRing);
    const dysonNodeGeo = new THREE.BoxGeometry(3.8, 3.8, 3.8);
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const node = new THREE.Mesh(dysonNodeGeo, cyanGlowMat);
      node.position.set(Math.cos(a) * 74, Math.sin(a) * 74, 0);
      dysonGroup.add(node);
    }
    this.root.add(dysonGroup);
    this.megaSpinners.push({ obj: dysonGroup, axis: 'z', speed: 0.06 });

    const planetRingMat = new THREE.MeshBasicMaterial({
      color: 0x9d4edd,
      transparent: true,
      opacity: 0.34,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const planetRing = new THREE.Mesh(new THREE.RingGeometry(86, 102, 64, 1, 0.3, Math.PI * 1.45), planetRingMat);
    planetRing.rotation.set(Math.PI / 2 - 0.32, 0.2, 0.12);
    planetRing.position.set(0, 6.0, -10.0);
    this.root.add(planetRing);

    // Deep Cosmic Nebula Horizon Rim (additive violet/cyan space curtain at r = 108m)
    const nebulaCurtainMat = this.createAuroraShaderMaterial(1.15, 0.92);
    const nebulaCurtain = new THREE.Mesh(
      new THREE.CylinderGeometry(108, 108, 42, 48, 6, true),
      nebulaCurtainMat
    );
    nebulaCurtain.position.set(0, 8, 0);
    this.root.add(nebulaCurtain);
    this.iceAuroraShaders.push(nebulaCurtainMat);

    // Blazing Vertical Relativistic GLSL Polar Plasma Jets shooting out from (0, 3.0, 0)
    const jetGeo = new THREE.CylinderGeometry(1.75, 0.55, 32, 24, 1, true);
    const jetUpMat = this.createPolarJetShaderMaterial();
    const jetUp = new THREE.Mesh(jetGeo, jetUpMat);
    jetUp.position.set(0, 3.0 + 16.0, 0);
    this.root.add(jetUp);

    const jetDownMat = this.createPolarJetShaderMaterial();
    const jetDown = new THREE.Mesh(jetGeo, jetDownMat);
    jetDown.rotation.z = Math.PI;
    jetDown.position.set(0, 3.0 - 16.0, 0);
    this.root.add(jetDown);
    this.blackholeJetMeshes.push(jetUp, jetDown);

    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        this.addCelebrationPyro(sx * 9.5, 0.0, sz * 9.5, 0.95);
      }
    }
  }

  private updateBlackhole(hazard: HazardSnapshot | null, dt: number, time: number): void {
    if (this.blackholeVortexGroup) this.blackholeVortexGroup.visible = !this.bossActive;
    for (const jm of this.blackholeJetMeshes) jm.visible = !this.bossActive;
    const showRays = !this.bossActive && this.lightingQuality !== 'smooth';
    for (const rm of this.blackholeCenterRays) rm.visible = showRays;

    const phase = hazard?.map === 'blackhole' ? hazard.phase : 'calm';
    const pull = hazard?.map === 'blackhole' ? hazard.pullStrength : 0;
    const targetAlert = phase === 'sucking' ? 1.0 : phase === 'warning' ? 0.52 : 0.0;
    this.blackholeAlert += (targetAlert - this.blackholeAlert) * Math.min(1, dt * 6.5);

    if (this.blackholeShader) {
      this.blackholeShader.uniforms.uTime.value = time;
      this.blackholeShader.uniforms.uAlert.value = this.blackholeAlert;
      this.blackholeShader.uniforms.uPull.value = pull;
    }
    for (const pj of this.polarJetShaders) {
      pj.uniforms.uTime.value = time;
      pj.uniforms.uAlert.value = this.blackholeAlert;
    }

    if (this.blackholeFloorGlowMat) {
      if (phase === 'sucking') {
        this.blackholeFloorGlowMat.color.setHex(0xff5e7e);
        this.blackholeFloorGlowMat.emissive.setHex(0xff2a6d);
        this.blackholeFloorGlowMat.emissiveIntensity = 1.9 + 0.7 * Math.sin(time * 18);
      } else if (phase === 'warning') {
        this.blackholeFloorGlowMat.color.setHex(0xffc300);
        this.blackholeFloorGlowMat.emissive.setHex(0xff9f1c);
        this.blackholeFloorGlowMat.emissiveIntensity = 1.4 + 0.6 * Math.sin(time * 11);
      } else {
        this.blackholeFloorGlowMat.color.setHex(0x42e8ff);
        this.blackholeFloorGlowMat.emissive.setHex(0x1dc8ff);
        this.blackholeFloorGlowMat.emissiveIntensity = 1.0 + 0.25 * Math.sin(time * 3);
      }
    }

    for (let i = 0; i < this.blackholePulseRings.length; i++) {
      const speed = 0.45 + this.blackholeAlert * 0.9;
      const p = (time * speed + i / this.blackholePulseRings.length) % 1;
      const radius = 4.4 - p * 3.3;
      this.blackholePulseRings[i].scale.setScalar(radius);
      const rMat = this.blackholeRingMats[i];
      if (rMat) {
        rMat.opacity = Math.sin(p * Math.PI) * (0.38 + this.blackholeAlert * 0.48);
        rMat.color.setHex(
          phase === 'sucking' ? 0xff9f1c : phase === 'warning' ? 0xffd23f : i % 2 === 0 ? 0x9d4edd : 0x4cc9f0
        );
      }
    }

    if (this.blackholeOrbitalGroup) {
      this.blackholeOrbitalGroup.rotation.y = time * 0.04;
    }
    for (const neb of this.iceAuroraShaders) {
      neb.uniforms.uTime.value = time;
    }
  }

  // =========================================================================
  // MAP 10: CANDY FACTORY ("Xưởng Kẹo Ngọt" — Conveyor + Team Hoppers)
  // =========================================================================
  private buildCandyFactory(): void {
    const { map: floorTex, bumpMap: floorBump } = this.createCandyFloorTextures();
    const beltTex = this.createCandyBeltTexture();
    this.candyBeltTex = beltTex;

    const floorMat = makePbrMaterial('frostedCandyTile', {
      map: floorTex,
      bumpMap: floorBump,
      bumpScale: 0.018,
      repeatX: 6,
      repeatY: 4,
      roughness: 0.56,
      metalness: 0.03,
      clearcoat: 0.22,
      clearcoatRoughness: 0.28,
    });
    const waferSideMat = makePbrMaterial('agedOakPlanks', { color: 0xf4a261, roughness: 0.72, repeatX: 4, repeatY: 1 });
    const chocolateMat = makePbrMaterial('frostedCandyTile', { color: 0x4a2518, roughness: 0.32, clearcoat: 0.45 });
    const frostingMat = makePbrMaterial('frostedCandyTile', { color: 0xfff5f9, roughness: 0.42, clearcoat: 0.35 });
    const mintMat = makePbrMaterial('frostedCandyTile', { color: 0x5be0c2, roughness: 0.34, clearcoat: 0.4 });
    const pinkMat = makePbrMaterial('frostedCandyTile', { color: 0xff6b9d, roughness: 0.34, clearcoat: 0.4 });
    const stainlessMat = makePbrMaterial('rivetedNavalSteel', { color: 0xb8c5d6, roughness: 0.24, metalness: 0.86 });
    const beltTopMat = new THREE.MeshStandardMaterial({
      map: beltTex,
      roughness: 0.52,
      metalness: 0.08,
    });
    const beltTrimMat = makePbrMaterial('brushedSciFiCarbon', { color: 0x623b70, roughness: 0.4, metalness: 0.35 });

    // 1) Bright Glazed Candy-Pastel Tiled Floor: Box(24.0, 1.4, 16.0) at (0, -0.7, 0) (top y = 0)
    const deck = new THREE.Mesh(
      new THREE.BoxGeometry(24.0, 1.4, 16.0),
      [waferSideMat, waferSideMat, floorMat, waferSideMat, waferSideMat, waferSideMat]
    );
    deck.position.set(0, -0.7, 0);
    deck.receiveShadow = true;
    deck.castShadow = true;
    this.root.add(deck);
    this.floorMeshes.push(deck);

    // Chocolate wafer lower skirt & piped buttercream frosting puffs strictly below top y = 0
    const chocSkirt = new THREE.Mesh(new THREE.BoxGeometry(24.28, 0.55, 16.28), chocolateMat);
    chocSkirt.position.set(0, -1.08, 0);
    this.root.add(chocSkirt);

    const puffGeo = new THREE.SphereGeometry(0.32, 8, 6);
    for (let px = -11.4; px <= 11.4; px += 1.2) {
      for (const sz of [-8.06, 8.06]) {
        const puff = new THREE.Mesh(puffGeo, frostingMat);
        puff.scale.set(1.2, 0.72, 0.85);
        puff.position.set(px, -0.14, sz);
        this.root.add(puff);
      }
    }

    // 2) Central Moving Conveyor Belt Strip (|z| <= 2.4, x ∈ [-9.3, 9.3])
    const beltBed = new THREE.Mesh(new THREE.BoxGeometry(18.7, 0.018, 5.0), beltTrimMat);
    beltBed.position.set(0, 0.008, 0);
    this.root.add(beltBed);

    const beltGeo = new THREE.PlaneGeometry(18.4, 4.72);
    beltGeo.rotateX(-Math.PI / 2);
    const beltSurface = new THREE.Mesh(beltGeo, beltTopMat);
    beltSurface.position.set(0, 0.022, 0);
    beltSurface.receiveShadow = true;
    this.root.add(beltSurface);

    for (const sz of [-2.42, 2.42]) {
      const sideGuide = new THREE.Mesh(new THREE.BoxGeometry(18.6, 0.04, 0.14), pinkMat);
      sideGuide.position.set(0, 0.018, sz);
      this.root.add(sideGuide);
    }

    // 3) West Red Hopper (x <= -9.8, |z| <= 2.4) & East Blue Hopper (x >= 9.8, |z| <= 2.4)
    const buildHopper = (side: -1 | 1, hex: number, glowHex: number): THREE.MeshStandardMaterial => {
      const mat = new THREE.MeshStandardMaterial({
        color: hex,
        emissive: glowHex,
        emissiveIntensity: 0.72,
        roughness: 0.3,
      });
      const pad = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.026, 4.72), mat);
      pad.position.set(side * 10.85, 0.014, 0);
      this.root.add(pad);

      // Stainless steel candy-factory chute archway rising OUTSIDE the playable floor edge (x = ±12.75)
      const archGroup = new THREE.Group();
      archGroup.position.set(side * 12.75, 0, 0);
      for (const sz of [-2.2, 2.2]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.38, 4.2, 14), frostingMat);
        post.position.set(0, 1.4, sz);
        archGroup.add(post);
        // Peppermint spiral stripe rings along factory hopper columns
        for (let sr = 0; sr < 6; sr++) {
          const stripe = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.065, 6, 14), sr % 2 === 0 ? pinkMat : mintMat);
          stripe.rotation.x = Math.PI / 2 + 0.24;
          stripe.position.set(0, 0.05 + sr * 0.56, sz);
          archGroup.add(stripe);
        }
      }
      const header = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.15, 5.2), mat);
      header.position.set(0, 3.65, 0);
      const funnel = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 2.1, 1.5, 16), stainlessMat);
      funnel.position.set(side * 0.45, -0.45, 0);
      const chuteWreath = createChristmasWreath(0.55);
      chuteWreath.rotation.y = side < 0 ? Math.PI / 2 : -Math.PI / 2;
      chuteWreath.position.set(-side * 0.52, 3.65, 0);
      archGroup.add(header, funnel, chuteWreath);
      this.root.add(archGroup);
      return mat;
    };

    this.candyHopperRedMat = buildHopper(-1, 0xff4757, 0xe02438);
    this.candyHopperBlueMat = buildHopper(1, 0x2e86ff, 0x1664d8);

    // 4) Giant Peppermint Lollipops, Candy Canes, Chocolate Pipes & Marshmallow Clouds outside arena
    const stickMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.45 });
    const lolliGeo = new THREE.CylinderGeometry(2.0, 2.0, 0.48, 20);
    for (const [lx, lz, colMat] of [
      [-15.5, -10.5, pinkMat],
      [15.5, -10.5, mintMat],
      [-16.2, 9.5, mintMat],
      [16.2, 9.5, pinkMat],
    ] as const) {
      const lg = new THREE.Group();
      lg.position.set(lx, -1.6, lz);
      const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 6.2, 8), stickMat);
      stick.position.y = 3.1;
      const head = new THREE.Mesh(lolliGeo, colMat);
      head.rotation.x = Math.PI / 2;
      head.position.y = 6.8;
      const swirl = new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.18, 8, 20), frostingMat);
      swirl.position.set(0, 6.8, 0.2);
      lg.add(stick, head, swirl);
      this.root.add(lg);
    }

    // Giant Candy Cane Arches + Flanking Gingerbread Houses, Candy-Cane Lampposts, Gift Stacks & Fairy Garlands
    for (const cx of [-8.5, 0, 8.5]) {
      const cane = new THREE.Group();
      cane.position.set(cx, -2.5, -14.5);
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 8.5, 12), pinkMat);
      shaft.position.y = 4.25;
      for (let sr = 0; sr < 5; sr++) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.48, 0.08, 6, 14), frostingMat);
        ring.rotation.x = Math.PI / 2;
        ring.position.y = 1.2 + sr * 1.5;
        cane.add(ring);
      }
      const hook = new THREE.Mesh(new THREE.TorusGeometry(1.3, 0.45, 8, 16, Math.PI), frostingMat);
      hook.position.set(1.3, 8.5, 0);
      cane.add(shaft, hook);
      this.root.add(cane);
    }
    this.root.add(
      createFairyLightStrand(new THREE.Vector3(-8.5, 6.2, -14.5), new THREE.Vector3(0, 6.2, -14.5), 0.85, 11, 'festive'),
      createFairyLightStrand(new THREE.Vector3(0, 6.2, -14.5), new THREE.Vector3(8.5, 6.2, -14.5), 0.85, 11, 'festive')
    );
    for (const sx of [-1, 1]) {
      const gHouse = createGingerbreadHouse(1.4);
      gHouse.position.set(sx * 15.2, -1.6, -4.6);
      gHouse.rotation.y = sx < 0 ? 0.65 : -0.65;
      const candyTree = createChristmasTree(1.5, { lit: true, gifts: true, snowDusted: true });
      candyTree.position.set(sx * 15.0, -1.6, 4.8);
      const stackGift = createGiftBox(sx < 0 ? 0xd62839 : 0x269258, 0xffd25a, 0.9, 'polka');
      stackGift.position.set(sx * 13.4, -1.6, 2.8);
      this.root.add(gHouse, candyTree, stackGift);
      for (const sz of [-7.2, 7.2]) {
        const caneLamp = createCandyCanePost(2.85);
        caneLamp.position.set(sx * 13.3, -1.6, sz);
        if (sx > 0) caneLamp.rotation.y = Math.PI;
        this.root.add(caneLamp);
      }
    }

    const donutCakeMat = makePbrMaterial('agedOakPlanks', { color: 0xe3a869, roughness: 0.65 });
    for (const [dx, dy, dz, rot] of [
      [-14.5, 1.5, -5.0, 0.35],
      [14.5, 1.8, -5.5, -0.35],
    ]) {
      const dg = new THREE.Group();
      dg.position.set(dx, dy, dz);
      dg.rotation.set(0.2, rot, 0.25);
      const base = new THREE.Mesh(new THREE.TorusGeometry(1.5, 0.62, 12, 24), donutCakeMat);
      const glaze = new THREE.Mesh(new THREE.TorusGeometry(1.52, 0.56, 10, 24), pinkMat);
      glaze.position.y = 0.14;
      dg.add(base, glaze);
      this.root.add(dg);
    }

    // Pastel sky floor, flowing glossy molten chocolate river channel (z = -12.2) & floating fluffy marshmallow clouds
    const chocRiverMat = this.createWaterfallShaderMaterial(true);
    const chocRiver = new THREE.Mesh(
      new THREE.PlaneGeometry(6.2, 58.0, 4, 24).rotateX(-Math.PI / 2).rotateY(Math.PI / 2),
      chocRiverMat
    );
    chocRiver.position.set(0, -1.52, -12.2);
    this.root.add(chocRiver);
    for (const bankZ of [-9.05, -15.35]) {
      const waferBank = new THREE.Mesh(new THREE.BoxGeometry(58.4, 0.52, 0.65), waferSideMat);
      waferBank.position.set(0, -1.5, bankZ);
      const icingCurb = new THREE.Mesh(new THREE.BoxGeometry(58.4, 0.14, 0.52), frostingMat);
      icingCurb.position.set(0, -1.2, bankZ);
      this.root.add(waferBank, icingCurb);
    }

    const syrupPool = new THREE.Mesh(
      new THREE.PlaneGeometry(240, 240),
      new THREE.MeshStandardMaterial({ color: 0xffbad2, roughness: 0.55 })
    );
    syrupPool.rotation.x = -Math.PI / 2;
    syrupPool.position.y = -6.2;
    this.root.add(syrupPool);

    const marshGeo = new THREE.CylinderGeometry(1.1, 1.1, 1.5, 14);
    for (const [idx, [mx, my, mz]] of [
      [-18, 3.2, -16],
      [-6, 4.8, -19],
      [7, 4.2, -18],
      [19, 2.8, -15],
      [-20, 1.8, 12],
      [20, 2.0, 12],
    ].entries()) {
      const m = new THREE.Mesh(marshGeo, idx % 2 === 0 ? frostingMat : mintMat);
      m.position.set(mx, my, mz);
      this.root.add(m);
      this.candyMarshmallows.push({
        group: m,
        baseY: my,
        phase: idx * 1.1,
        bobAmp: 0.35,
        bobSpeed: 1.4,
        tiltAmp: 0.08,
      });
    }

    // Fluffy pastel cotton-candy parallax clouds drifting gently across backdrop sky
    const sugarCloudMat = new THREE.MeshStandardMaterial({ color: 0xfff0f6, roughness: 0.88 });
    const mintCloudMat = new THREE.MeshStandardMaterial({ color: 0xe2fbf4, roughness: 0.88 });
    const cloudPuffGeo = new THREE.SphereGeometry(2.1, 10, 8);
    for (let i = 0; i < 8; i++) {
      const cg = new THREE.Group();
      const mat = i % 2 === 0 ? sugarCloudMat : mintCloudMat;
      for (let p = 0; p < 3; p++) {
        const puff = new THREE.Mesh(cloudPuffGeo, mat);
        puff.scale.set(1.35, 0.72, 1.0);
        puff.position.set((p - 1) * 2.1, (p % 2) * 0.55, 0);
        cg.add(puff);
      }
      cg.position.set(-70 + i * 20, 7.5 + (i % 3) * 2.4, -28 - (i % 3) * 10);
      this.root.add(cg);
      this.clouds.push({
        group: cg,
        speed: 1.6 + (i % 3) * 0.5,
        span: 84,
        zRange: 40,
      });
    }

    // Wonka Confectionery Cathedral (r = 48..78m): Giant Rotating Brass & Peppermint Gears + Molten Chocolate Waterfalls + Hot-Air Balloons
    const brassGearMat = new THREE.MeshStandardMaterial({ color: 0xe6aa42, roughness: 0.28, metalness: 0.8 });
    const buildGear = (r: number, mat: THREE.Material, x: number, y: number, z: number, speed: number): void => {
      const gg = new THREE.Group();
      gg.position.set(x, y, z);
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.9, 16), mat);
      wheel.rotation.x = Math.PI / 2;
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.28, r * 0.28, 1.3, 12), chocolateMat);
      hub.rotation.x = Math.PI / 2;
      gg.add(wheel, hub);
      const toothGeo = new THREE.BoxGeometry(r * 0.28, r * 0.36, 0.95);
      for (let t = 0; t < 10; t++) {
        const a = (t / 10) * Math.PI * 2;
        const tooth = new THREE.Mesh(toothGeo, mat);
        tooth.position.set(Math.cos(a) * r, Math.sin(a) * r, 0);
        tooth.rotation.z = a;
        gg.add(tooth);
      }
      this.root.add(gg);
      this.megaSpinners.push({ obj: gg, axis: 'z', speed });
    };

    buildGear(6.2, brassGearMat, -36, 12, -52, 0.55);
    buildGear(4.4, pinkMat, -26.5, 9.5, -52, -0.78);
    buildGear(6.5, mintMat, 36, 12.5, -52, -0.5);
    buildGear(4.5, brassGearMat, 26.2, 9.2, -52, 0.72);
    buildGear(5.0, brassGearMat, 0, 14.5, -58, 0.42);

    // Monumental Candy Cathedral Arches framing the rear horizon (r ~ 56m)
    const archGeo = new THREE.TorusGeometry(22, 1.6, 10, 24, Math.PI);
    const cathArch = new THREE.Mesh(archGeo, frostingMat);
    cathArch.position.set(0, -4, -56);
    this.root.add(cathArch);

    // 2 Animated GLSL Molten Chocolate Waterfalls cascading down distant caramel vats
    const chocWfMat = this.createWaterfallShaderMaterial(true);
    const chocWfGeo = new THREE.PlaneGeometry(7.2, 22.0, 4, 16);
    for (const [cx, yaw] of [
      [-18, 0.16],
      [18, -0.16],
    ]) {
      const cWf = new THREE.Mesh(chocWfGeo, chocWfMat);
      cWf.position.set(cx, 5.2, -46);
      cWf.rotation.y = yaw;
      this.root.add(cWf);

      const vat = new THREE.Mesh(new THREE.CylinderGeometry(5.6, 6.2, 4.2, 16), brassGearMat);
      vat.position.set(cx, 16.5, -47);
      this.root.add(vat);
    }

    // 4 Floating Giant Pastel Candy Hot-Air Balloons drifting overhead
    const balloonColors = [pinkMat, mintMat, brassGearMat, frostingMat];
    for (let i = 0; i < 4; i++) {
      const bg = new THREE.Group();
      const env = new THREE.Mesh(new THREE.SphereGeometry(2.8, 14, 12), balloonColors[i % balloonColors.length]);
      env.scale.set(1, 1.25, 1);
      const band = new THREE.Mesh(new THREE.TorusGeometry(2.65, 0.25, 8, 20), frostingMat);
      band.rotation.x = Math.PI / 2;
      const basket = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.1, 1.4), waferSideMat);
      basket.position.y = -4.6;
      bg.add(env, band, basket);
      const bx = -44 + i * 28;
      const by = 13.5 + (i % 2) * 3.8;
      const bz = -36 - (i % 2) * 14;
      bg.position.set(bx, by, bz);
      this.root.add(bg);
      this.candyBalloons.push({
        group: bg,
        baseX: bx,
        baseY: by,
        baseZ: bz,
        driftAmpX: 4.5,
        bobAmpY: 1.4,
        speed: 0.42 + i * 0.08,
        phase: i * 1.6,
      });
    }

    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        this.addCelebrationPyro(sx * 12.6, 0.0, sz * 8.6, 0.95);
      }
    }
  }

  private updateCandyFactory(hazard: HazardSnapshot | null, _dt: number, time: number): void {
    const beltOffset = hazard?.map === 'candy_factory' ? hazard.beltOffset : time * 1.4;

    if (this.candyBeltTex) {
      // Negative U offset shifts chevron treads visually in +X direction when beltOffset increases
      this.candyBeltTex.offset.x = -((beltOffset / 18.4) * 8.0);
    }

    const pulse = 0.5 + 0.5 * Math.sin(time * 4.0);
    if (this.candyHopperRedMat) {
      this.candyHopperRedMat.emissiveIntensity = 0.55 + pulse * 0.45;
    }
    if (this.candyHopperBlueMat) {
      this.candyHopperBlueMat.emissiveIntensity = 0.55 + (1 - pulse) * 0.45;
    }

    for (const m of this.candyMarshmallows) {
      m.group.position.y = m.baseY + Math.sin(time * m.bobSpeed + m.phase) * m.bobAmp;
      m.group.rotation.z = Math.sin(time * 1.1 + m.phase) * m.tiltAmp;
    }
  }

  // =========================================================================
  // MAP 11: ICE RINK ("Sân Khúc Côn Cầu" — Glossy Ice + Dashers + Goal Cages)
  // =========================================================================
  private buildIceRink(): void {
    const { map: rinkTex, bumpMap: rinkBump } = this.createIceRinkTextures();
    const netTex = this.createGoalNetTexture();
    const boardTex = this.createHolidayRinkScoreboardTexture();

    const iceMainMat = new THREE.MeshStandardMaterial({
      map: rinkTex,
      bumpMap: rinkBump,
      bumpScale: 0.01,
      roughness: 0.14,
      metalness: 0.08,
    });
    const iceCreaseMat = new THREE.MeshStandardMaterial({
      color: 0xdff4ff,
      roughness: 0.14,
      metalness: 0.08,
    });
    const deckSkirtMat = new THREE.MeshStandardMaterial({ color: 0x1e2c44, roughness: 0.65, metalness: 0.25 });
    const boardWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf4f8fc, roughness: 0.42, metalness: 0.05 });
    const kickYellowMat = new THREE.MeshStandardMaterial({ color: 0xffd23f, roughness: 0.45 });
    const topRedMat = new THREE.MeshStandardMaterial({ color: 0xe63946, roughness: 0.42 });
    const plexiMat = new THREE.MeshStandardMaterial({
      color: 0xbfeaff,
      transparent: true,
      opacity: 0.24,
      roughness: 0.12,
      metalness: 0.1,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const netMat = new THREE.MeshStandardMaterial({
      map: netTex,
      color: 0xf8fbff,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      alphaTest: 0.12,
      roughness: 0.65,
    });
    const standConcreteMat = makePbrMaterial('reinforcedConcrete', {
      color: 0x26354d,
      repeatX: 6,
      repeatY: 1,
      roughness: 0.78,
    });
    const steelMat = makePbrMaterial('rivetedNavalSteel', { color: 0x36445c, roughness: 0.38, metalness: 0.68 });

    // 1) Main Ice Rink: Box(26.0, 1.4, 16.0) at (0, -0.7, 0) + 2 Goal Creases Box(2.0, 1.4, 5.4) at (±13.1, -0.7, 0)
    const iceSlab = new THREE.Mesh(
      new THREE.BoxGeometry(26.0, 1.4, 16.0),
      [deckSkirtMat, deckSkirtMat, iceMainMat, deckSkirtMat, deckSkirtMat, deckSkirtMat]
    );
    iceSlab.position.set(0, -0.7, 0);
    iceSlab.receiveShadow = true;
    iceSlab.castShadow = true;
    this.root.add(iceSlab);
    this.floorMeshes.push(iceSlab);

    const creaseGeo = new THREE.BoxGeometry(2.0, 1.4, 5.4);
    for (const sx of [-1, 1]) {
      const crease = new THREE.Mesh(creaseGeo, [
        deckSkirtMat,
        deckSkirtMat,
        iceCreaseMat,
        deckSkirtMat,
        deckSkirtMat,
        deckSkirtMat,
      ]);
      crease.position.set(sx * 13.1, -0.7, 0);
      crease.receiveShadow = true;
      this.root.add(crease);
      this.floorMeshes.push(crease);
    }

    // 2) Perimeter Dasher Boards (h=1.3) + Transparent Plexiglass leaving Goal Openings |z| <= 2.5 at x = ±12.6
    const addBoardWall = (w: number, d: number, cx: number, cz: number, isEndWall = false): void => {
      const wg = new THREE.Group();
      wg.position.set(cx, 0, cz);

      const board = new THREE.Mesh(new THREE.BoxGeometry(w, 1.3, d), boardWhiteMat);
      board.position.y = 0.65;
      board.castShadow = true;
      board.receiveShadow = true;

      const kick = new THREE.Mesh(new THREE.BoxGeometry(w + 0.04, 0.2, d + 0.04), kickYellowMat);
      kick.position.y = 0.1;

      const cap = new THREE.Mesh(new THREE.BoxGeometry(w + 0.06, 0.1, d + 0.06), topRedMat);
      cap.position.y = 1.32;

      const glass = new THREE.Mesh(
        new THREE.BoxGeometry(isEndWall ? 0.06 : w, 1.15, isEndWall ? d : 0.06),
        plexiMat
      );
      glass.position.y = 1.94;
      wg.add(board, kick, cap, glass);

      // Brushed-steel plexiglass stanchions & top rail bar for close-up arena realism
      const span = isEndWall ? d : w;
      const stanchionCount = Math.max(2, Math.floor(span / 3.2) + 1);
      for (let s = 0; s < stanchionCount; s++) {
        const u = stanchionCount === 1 ? 0 : -span * 0.46 + (s / (stanchionCount - 1)) * (span * 0.92);
        const stanchion = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.18, 0.08), steelMat);
        stanchion.position.set(isEndWall ? 0 : u, 1.94, isEndWall ? u : 0);
        const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.1, 0.14), topRedMat);
        shoe.position.set(isEndWall ? 0 : u, 1.38, isEndWall ? u : 0);
        wg.add(stanchion, shoe);
      }
      const glassTopCap = new THREE.Mesh(
        new THREE.BoxGeometry(isEndWall ? 0.09 : w, 0.045, isEndWall ? d : 0.09),
        steelMat
      );
      glassTopCap.position.y = 2.53;
      wg.add(glassTopCap);
      this.root.add(wg);
    };

    // North & South dasher walls matching physics Box(26.0, 1.3, 0.7) at (0, 0.65, ±8.35)
    addBoardWall(26.6, 0.7, 0, -8.35, false);
    addBoardWall(26.6, 0.7, 0, 8.35, false);

    // West & East dasher wings matching physics Box(0.7, 1.3, 5.5) at (±12.95, 0.65, ±5.25)
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        addBoardWall(0.7, 5.5, sx * 12.95, sz * 5.25, true);
      }
    }

    // 3) Recessed Hockey Goal Cages (x = ±12.6 .. ±14.05, |z| <= 2.55) + Flashing Goal Siren Lights
    const buildHockeyGoal = (side: -1 | 1, colorHex: number): THREE.MeshStandardMaterial => {
      const gg = new THREE.Group();
      const postMat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.35, metalness: 0.45 });
      const glowMat = new THREE.MeshStandardMaterial({
        color: colorHex,
        emissive: colorHex,
        emissiveIntensity: 1.25,
        roughness: 0.2,
      });

      const frontX = side * 12.6;
      const backX = side * 14.05;
      for (const sz of [-1, 1]) {
        const frontPost = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 2.4, 10), postMat);
        frontPost.position.set(frontX, 1.2, sz * 2.55);
        const backPost = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 2.4, 8), postMat);
        backPost.position.set(backX, 1.2, sz * 2.55);
        const topSide = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 1.48, 8), postMat);
        topSide.rotation.z = Math.PI / 2;
        topSide.position.set(side * 13.32, 2.4, sz * 2.55);
        const sideNet = new THREE.Mesh(new THREE.PlaneGeometry(1.45, 2.38), netMat);
        sideNet.position.set(side * 13.32, 1.2, sz * 2.55);
        gg.add(frontPost, backPost, topSide, sideNet);
      }

      const crossbar = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 5.2, 10), postMat);
      crossbar.rotation.x = Math.PI / 2;
      crossbar.position.set(frontX, 2.4, 0);
      const backNet = new THREE.Mesh(new THREE.PlaneGeometry(5.1, 2.38), netMat);
      backNet.rotation.y = Math.PI / 2;
      backNet.position.set(backX, 1.2, 0);
      const roofNet = new THREE.Mesh(new THREE.PlaneGeometry(1.45, 5.1), netMat);
      roofNet.rotation.x = -Math.PI / 2;
      roofNet.position.set(side * 13.32, 2.4, 0);

      // Goal siren lamp dome mounted behind/above crossbar
      const sirenLamp = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8), glowMat);
      sirenLamp.position.set(backX, 2.75, 0);

      gg.add(crossbar, backNet, roofNet, sirenLamp);
      this.root.add(gg);
      return glowMat;
    };

    this.iceRinkGoalGlowLeft = buildHockeyGoal(-1, 0xff4757);
    this.iceRinkGoalGlowRight = buildHockeyGoal(1, 0x2e86ff);

    // 4) Arena Floor, Bleachers, Spectators & Overhead Hanging Jumbotron
    const arenaFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(240, 240),
      new THREE.MeshStandardMaterial({ color: 0x142038, roughness: 0.78 })
    );
    arenaFloor.rotation.x = -Math.PI / 2;
    arenaFloor.position.y = -1.45;
    this.root.add(arenaFloor);

    const crowdColors = [0xff4757, 0x2e86ff, 0xf8fafc, 0xffd166, 0x52b788];
    const iceCrowdSlots: CrowdInstanceSlot[] = [];

    for (let t = 0; t < 4; t++) {
      const fz = -11.4 - t * 2.1;
      const tier = new THREE.Mesh(new THREE.BoxGeometry(30.0, 1.2, 2.2), standConcreteMat);
      tier.position.set(0, 0.3 + t * 1.15, fz);
      this.root.add(tier);

      const rail = new THREE.Mesh(new THREE.BoxGeometry(30.0, 0.08, 0.08), steelMat);
      rail.position.set(0, 1.15 + t * 1.15, fz + 1.02);
      this.root.add(rail);

      const baseY = 0.92 + t * 1.15;
      for (let i = 0; i < 20; i++) {
        const cIdx = (i + t) % crowdColors.length;
        iceCrowdSlots.push({
          x: -13.5 + i * 1.42,
          baseY,
          z: fz,
          cosY: 1,
          sinY: 0,
          phase: i * 0.6 + t * 1.1,
          shirtHex: crowdColors[cIdx],
          hatHex: crowdColors[(cIdx + 2) % crowdColors.length],
        });
      }
    }
    this.iceRinkCrowdBatch = this.buildInstancedCrowd(iceCrowdSlots);

    // High Suspended Colossal 4-Sided Center-Ice LED Jumbotron (y = 11.6..14.6 at z = -5.5, clear of camera & fighters!)
    const jumbo = new THREE.Group();
    jumbo.position.set(0, 13.1, -5.5);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(6.2, 3.0, 6.2), steelMat);
    const screenMat = new THREE.MeshBasicMaterial({ map: boardTex });
    const sPlaneGeo = new THREE.PlaneGeometry(5.6, 2.4);
    for (const [fx, fz, ry] of [
      [0, 3.14, 0],
      [0, -3.14, Math.PI],
      [3.14, 0, Math.PI / 2],
      [-3.14, 0, -Math.PI / 2],
    ]) {
      const face = new THREE.Mesh(sPlaneGeo, screenMat);
      face.position.set(fx, 0, fz);
      face.rotation.y = ry;
      jumbo.add(face);
    }
    const trimTop = new THREE.Mesh(
      new THREE.BoxGeometry(6.4, 0.25, 6.4),
      new THREE.MeshStandardMaterial({ color: 0x38e8ff, emissive: 0x18bfff, emissiveIntensity: 1.25 })
    );
    trimTop.position.y = 1.6;
    const jumboWreathFront = createChristmasWreath(0.56);
    jumboWreathFront.position.set(0, 1.55, 3.24);
    const jumboWreathBack = createChristmasWreath(0.56);
    jumboWreathBack.rotation.y = Math.PI;
    jumboWreathBack.position.set(0, 1.55, -3.24);
    jumbo.add(frame, trimTop, jumboWreathFront, jumboWreathBack);
    this.root.add(jumbo);

    // 360° Olympic Winter Mega-Arena: cantilevered curved steel roof arches overhead (clear above camera!), championship banners & sweeping searchlights
    const roofRibGeo = new THREE.TorusGeometry(24, 0.45, 8, 28, Math.PI * 0.72);
    for (const rx of [-12, 0, 12]) {
      const rib = new THREE.Mesh(roofRibGeo, steelMat);
      rib.position.set(rx, 4.5, -2.0);
      rib.rotation.set(0, Math.PI / 2, 0);
      this.root.add(rib);
    }
    const redBannerMat = new THREE.MeshStandardMaterial({ color: 0xff4757, emissive: 0xaa1d2b, emissiveIntensity: 0.45 });
    const blueBannerMat = new THREE.MeshStandardMaterial({ color: 0x2e86ff, emissive: 0x1450b8, emissiveIntensity: 0.45 });
    for (let i = 0; i < 6; i++) {
      const banner = new THREE.Mesh(
        new THREE.BoxGeometry(3.2, 4.2, 0.14),
        i < 3 ? redBannerMat : blueBannerMat
      );
      banner.position.set(-14 + i * 5.6, 12.0, -21.5);
      this.root.add(banner);
    }

    // 2 Sweeping Arena Searchlight Cones
    const searchMat = new THREE.MeshBasicMaterial({
      color: 0xd8f3ff,
      transparent: true,
      opacity: 0.12,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    for (const sx of [-11.5, 11.5]) {
      const sl = new THREE.Group();
      sl.position.set(sx, 11.5, -16.5);
      const cone = new THREE.Mesh(new THREE.ConeGeometry(4.2, 22, 16, 1, true), searchMat);
      cone.position.y = -11;
      sl.add(cone);
      this.root.add(sl);
      this.iceRinkSearchlights.push(sl);
    }

    // Arena spotlight volumetric god-ray cones + goal strobe halos + celebration pyros
    for (const [gx, gz] of [
      [-8.2, -3.6],
      [8.2, -3.6],
      [-8.2, 3.6],
      [8.2, 3.6],
    ]) {
      this.addGodRayShaft({
        x: gx,
        y: 6.8,
        z: gz,
        topR: 1.3,
        botR: 4.2,
        height: 14.5,
        rotX: -gz * 0.04,
        rotZ: gx * 0.025,
        color: 0xcbeeff,
        opacity: 0.12,
      });
    }

    for (const [sx, sz, col] of [
      [-14.1, -2.5, 0xff4757],
      [-14.1, 2.5, 0xff4757],
      [14.1, -2.5, 0x2e86ff],
      [14.1, 2.5, 0x2e86ff],
    ]) {
      const sMat = new THREE.MeshBasicMaterial({
        color: col,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const halo = new THREE.Mesh(new THREE.RingGeometry(0.6, 1.5, 18), sMat);
      halo.position.set(sx, 3.1, sz);
      halo.lookAt(0, 0, 0);
      halo.visible = false;
      this.root.add(halo);
      this.iceRinkStrobes.push({ mesh: halo, mat: sMat, phase: sx * 0.4 + sz });
    }

    for (const sx of [-1, 1]) {
      const rinkTreeA = createChristmasTree(1.55, { lit: true, gifts: true, snowDusted: true });
      rinkTreeA.position.set(sx * 15.0, -1.45, -9.8);
      const rinkSnowman = createCozySnowman(1.05, 'tophat');
      rinkSnowman.position.set(sx * 15.0, -1.45, 7.6);
      rinkSnowman.rotation.y = sx < 0 ? 0.5 : -0.5;
      const rinkCane = createCandyCanePost(2.7);
      rinkCane.position.set(sx * 14.1, -1.45, -4.5);
      if (sx > 0) rinkCane.rotation.y = Math.PI;
      const rinkGift = createGiftBox(sx < 0 ? 0xc62438 : 0x2674c9, 0xf4c542, 0.72, 'striped');
      rinkGift.position.set(sx * 13.8, -1.45, 8.8);
      this.root.add(rinkTreeA, rinkSnowman, rinkCane, rinkGift);
      for (const sz of [-1, 1]) {
        this.addCelebrationPyro(sx * 14.2, 0.0, sz * 8.6, 1.0);
      }
    }
    for (const wx of [-8.0, -4.0, 4.0, 8.0]) {
      for (const sz of [-1, 1]) {
        const dasherWreath = createChristmasWreath(0.42);
        dasherWreath.position.set(wx, 0.9, sz * 7.98);
        if (sz > 0) dasherWreath.rotation.y = Math.PI;
        this.root.add(dasherWreath);
      }
    }
    this.root.add(
      createFairyLightStrand(new THREE.Vector3(-12.5, 2.55, -8.35), new THREE.Vector3(0, 2.55, -8.35), 0.36, 12, 'festive'),
      createFairyLightStrand(new THREE.Vector3(0, 2.55, -8.35), new THREE.Vector3(12.5, 2.55, -8.35), 0.36, 12, 'festive'),
      createFairyLightStrand(new THREE.Vector3(-5.8, 11.4, -5.5), new THREE.Vector3(5.8, 11.4, -5.5), 0.45, 11, 'warm')
    );
  }

  private updateIceRink(hazard: HazardSnapshot | null, _dt: number, time: number): void {
    const flashTimer = hazard?.map === 'ice_rink' ? hazard.goalFlashTimer : 0;
    const lastGoalTeam = hazard?.map === 'ice_rink' ? hazard.lastGoalTeam : null;
    const goalActive = flashTimer > 0 && lastGoalTeam !== null;

    const crowdSpeed = goalActive ? 14.0 : 4.2;
    const crowdAmp = goalActive ? 0.32 : 0.09;
    this.updateInstancedCrowd(this.iceRinkCrowdBatch, time, crowdSpeed, crowdAmp, goalActive);

    const pulse = goalActive ? 0.5 + 0.5 * Math.sin(time * 24) : 0;
    if (this.iceRinkGoalGlowLeft) {
      const leftScored = goalActive && lastGoalTeam === 'blue';
      this.iceRinkGoalGlowLeft.emissiveIntensity = leftScored ? 1.8 + pulse * 2.6 : 1.05;
    }
    if (this.iceRinkGoalGlowRight) {
      const rightScored = goalActive && lastGoalTeam === 'red';
      this.iceRinkGoalGlowRight.emissiveIntensity = rightScored ? 1.8 + pulse * 2.6 : 1.05;
    }
  }

  private createCheckeredFinishTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;
    const sq = 32;
    for (let x = 0; x < 512; x += sq) {
      for (let y = 0; y < 128; y += sq) {
        const dark = ((x / sq + y / sq) & 1) === 0;
        ctx.fillStyle = dark ? '#161b26' : '#f8fafc';
        ctx.fillRect(x, y, sq, sq);
      }
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.repeat.set(2, 1);
    return this.trackTexture(tex);
  }

  private createPlazaFloorTexture(): THREE.CanvasTexture {
    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = '#e7dcc8';
    ctx.fillRect(0, 0, size, size);

    // Grass trim outer band & sunny park tiles
    ctx.fillStyle = '#73c965';
    ctx.fillRect(0, 0, size, 42);
    ctx.fillRect(0, size - 42, size, 42);
    ctx.fillRect(0, 0, 42, size);
    ctx.fillRect(size - 42, 0, 42, size);

    ctx.strokeStyle = 'rgba(160, 138, 108, 0.36)';
    ctx.lineWidth = 3;
    for (let x = 42; x < size - 42; x += 48) {
      for (let y = 42; y < size - 42; y += 48) {
        ctx.fillStyle = ((x + y) / 48) % 2 === 0 ? '#efe6d5' : '#e4d6bf';
        ctx.fillRect(x + 2, y + 2, 44, 44);
        ctx.strokeRect(x, y, 48, 48);
      }
    }

    // Center festive circular stone compass-rose star courtyard emblem
    ctx.strokeStyle = '#d4a348';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(256, 256, 78, 0, Math.PI * 2);
    ctx.stroke();

    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      ctx.fillStyle = i % 2 === 0 ? '#d62839' : '#1f8e56';
      ctx.beginPath();
      ctx.moveTo(256 + Math.cos(a) * 74, 256 + Math.sin(a) * 74);
      ctx.lineTo(256 + Math.cos(a - 0.22) * 34, 256 + Math.sin(a - 0.22) * 34);
      ctx.lineTo(256 + Math.cos(a + 0.22) * 34, 256 + Math.sin(a + 0.22) * 34);
      ctx.closePath();
      ctx.fill();
    }

    ctx.fillStyle = '#ffd166';
    ctx.beginPath();
    ctx.arc(256, 256, 42, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ff9f1c';
    ctx.lineWidth = 6;
    ctx.stroke();

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return this.trackTexture(tex);
  }

  private drawPlazaPadLabel(tex: THREE.CanvasTexture, title: string, count: number): void {
    const canvas = tex.image as HTMLCanvasElement;
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    ctx.fillStyle = 'rgba(15, 23, 42, 0.86)';
    ctx.strokeStyle = count > 0 ? '#ffd23f' : '#38e8ff';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.roundRect?.(10, 10, canvas.width - 20, canvas.height - 20, 22);
    if (!ctx.roundRect) ctx.rect(10, 10, canvas.width - 20, canvas.height - 20);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.font = '800 28px "Baloo 2", "Be Vietnam Pro", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(title, canvas.width * 0.5, 52);

    ctx.fillStyle = count > 0 ? '#ffd23f' : '#94e2ff';
    ctx.font = '700 24px "Be Vietnam Pro", system-ui, sans-serif';
    ctx.fillText(`${count} phiếu bầu`, canvas.width * 0.5, 98);

    tex.needsUpdate = true;
  }

  // =========================================================================
  // MAP 12: GAUNTLET ("Đường Đua Bão Tố" — Obstacle Race Course)
  // =========================================================================
  private buildGauntlet(): void {
    const deckMat = makePbrMaterial('brushedSciFiCarbon', {
      color: 0x4b5c88,
      repeatX: 3,
      repeatY: 3,
      roughness: 0.44,
      metalness: 0.4,
    });
    const trimCyanMat = new THREE.MeshStandardMaterial({
      color: 0x38e8ff,
      emissive: 0x16b8d8,
      emissiveIntensity: 0.9,
    });
    const trimPinkMat = new THREE.MeshStandardMaterial({
      color: 0xff5e94,
      emissive: 0xe63570,
      emissiveIntensity: 0.9,
    });
    const goldMat = makePbrMaterial('brushedGoldMetal', { roughness: 0.26, metalness: 0.82 });
    const ironMat = makePbrMaterial('rivetedNavalSteel', { color: 0x354769, roughness: 0.38, metalness: 0.66 });
    const checkTex = this.createCheckeredFinishTexture();
    const beltTex = this.createCandyBeltTexture();
    this.gauntletBeltTex = beltTex;

    const addDeck = (w: number, h: number, d: number, x: number, y: number, z: number, accentMat: THREE.Material) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), deckMat);
      mesh.position.set(x, y, z);
      mesh.receiveShadow = true;
      mesh.castShadow = true;
      this.root.add(mesh);
      this.floorMeshes.push(mesh);

      const trim = new THREE.Mesh(new THREE.BoxGeometry(w + 0.14, 0.14, d + 0.14), accentMat);
      trim.position.set(x, y + h * 0.5 - 0.12, z);
      this.root.add(trim);
    };

    // 1) Start Deck (12x1.4x10 @ 0, -0.7, 32)
    addDeck(12, 1.4, 10, 0, -0.7, 32, trimCyanMat);
    const startLine = new THREE.Mesh(
      new THREE.PlaneGeometry(11.4, 1.5).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ map: checkTex })
    );
    startLine.position.set(0, 0.015, 28.4);
    this.root.add(startLine);

    // Flush hazard-chevron warning strips across deck edges + pulsing neon checkpoint arches (strictly outside deck bounds!)
    const gauntChevronTex = this.createHazardChevronTexture();
    const gauntChevronMat = new THREE.MeshStandardMaterial({ map: gauntChevronTex, roughness: 0.45 });
    for (const [cz, cw] of [
      [24.55, 11.6],
      [11.45, 11.6],
      [8.55, 8.6],
      [-4.55, 8.6],
      [-22.45, 9.6],
    ]) {
      const strip = new THREE.Mesh(new THREE.PlaneGeometry(cw, 0.65).rotateX(-Math.PI / 2), gauntChevronMat);
      strip.position.set(0, 0.012, cz);
      strip.receiveShadow = true;
      this.root.add(strip);
    }

    for (const [cpIdx, [cpZ, halfSpan]] of [
      [25.0, 6.45],
      [9.2, 6.35],
    ].entries()) {
      const cpMat = new THREE.MeshStandardMaterial({
        color: cpIdx === 0 ? 0x38e8ff : 0xff5e94,
        emissive: cpIdx === 0 ? 0x16c8ee : 0xe62e6b,
        emissiveIntensity: 1.25,
        roughness: 0.22,
      });
      this.gauntletCheckpointMats.push(cpMat);
      const cpArch = new THREE.Group();
      cpArch.position.set(0, 0, cpZ);
      for (const sx of [-1, 1]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 4.8, 10), ironMat);
        post.position.set(sx * halfSpan, 2.1, 0);
        const neonBar = new THREE.Mesh(new THREE.BoxGeometry(0.12, 4.2, 0.36), cpMat);
        neonBar.position.set(sx * (halfSpan - 0.18), 2.2, 0);
        cpArch.add(post, neonBar);
      }
      const archCrown = new THREE.Mesh(
        new THREE.TorusGeometry(halfSpan, 0.22, 8, 24, Math.PI),
        ironMat
      );
      archCrown.position.y = 4.45;
      const archGlow = new THREE.Mesh(
        new THREE.TorusGeometry(halfSpan - 0.16, 0.09, 6, 24, Math.PI),
        cpMat
      );
      archGlow.position.y = 4.45;
      cpArch.add(archCrown, archGlow);
      this.root.add(cpArch);
    }

    // 2) Sweeper Deck (12x1.4x14 @ 0, -0.7, 18) + 2 Realistic Rotating Sweeper Bars
    addDeck(12, 1.4, 14, 0, -0.7, 18, trimPinkMat);
    const makeSweeper = (pz: number, accentHex: number): THREE.Group => {
      const ring = new THREE.Mesh(new THREE.RingGeometry(4.65, 4.9, 32).rotateX(-Math.PI / 2), trimPinkMat);
      ring.position.set(0, 0.014, pz);
      this.root.add(ring);

      const sg = createRealisticSweeperBar(4.8, accentHex);
      sg.position.set(0, 0.55, pz);
      this.root.add(sg);
      return sg;
    };
    this.gauntletSweeper1 = makeSweeper(21.0, 0xff4757);
    this.gauntletSweeper2 = makeSweeper(15.0, 0x2ec4b6);

    // 3) Hammer + Reverse Conveyor Bridge (9x1.4x14 @ 0, -0.7, 2)
    addDeck(9, 1.4, 14, 0, -0.7, 2, trimCyanMat);
    beltTex.repeat.set(7, 1); // 14m / 7 = 2m/tile so beltOffset % 4 wraps cleanly without UV seam
    const convGeo = new THREE.PlaneGeometry(13.8, 8.2);
    convGeo.rotateX(-Math.PI / 2);
    convGeo.rotateY(-Math.PI / 2); // +U aligns strictly along +Z reverse push direction
    const convMesh = new THREE.Mesh(
      convGeo,
      new THREE.MeshStandardMaterial({ map: beltTex, roughness: 0.48 })
    );
    convMesh.position.set(0, 0.018, 2);
    convMesh.receiveShadow = true;
    this.root.add(convMesh);

    const makeHammer = (pz: number): THREE.Group => {
      for (const sx of [-5.2, 5.2]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.5, 6.2, 0.5), ironMat);
        post.position.set(sx, 2.7, pz);
        post.castShadow = true;
        const foot = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.3, 0.85), goldMat);
        foot.position.set(sx, -0.3, pz);
        this.root.add(post, foot);
      }
      const beam = new THREE.Mesh(new THREE.BoxGeometry(11.2, 0.52, 0.58), ironMat);
      beam.position.set(0, 5.55, pz);
      const truss = new THREE.Mesh(new THREE.BoxGeometry(10.6, 0.2, 0.28), goldMat);
      truss.position.set(0, 5.9, pz);
      this.root.add(beam, truss);

      const piv = createRealisticPendulumHammer(4.6, 0xff4757);
      piv.position.set(0, 5.2, pz);
      this.root.add(piv);
      return piv;
    };
    this.gauntletHammer1 = makeHammer(5.2);
    this.gauntletHammer2 = makeHammer(-1.2);

    // 4) Glass Bridge Steel Flanking Rails (z = -22 .. -6)
    for (const sx of [-4.55, 4.55]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.28, 17.0), ironMat);
      rail.position.set(sx, -0.2, -14.8);
      this.root.add(rail);
    }

    // 5) Launch Pad Deck (10x1.4x8 @ 0, -0.7, -26)
    addDeck(10, 1.4, 8, 0, -0.7, -26, trimCyanMat);

    // 6) Neon Checkered Finish Arch Deck (14x1.4x8 @ 0, -0.7, -35)
    addDeck(14, 1.4, 8, 0, -0.7, -35, goldMat);
    const finishStrip = new THREE.Mesh(
      new THREE.PlaneGeometry(13.6, 2.2).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ map: checkTex })
    );
    finishStrip.position.set(0, 0.016, -32.6);
    this.root.add(finishStrip);

    // Blazing Truss Checkered Finish Arch Gantry + Pyro Jets
    const archGroup = new THREE.Group();
    archGroup.position.set(0, 0, -32.6);
    for (const sx of [-6.2, 6.2]) {
      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.55, 6.2, 12), ironMat);
      pillar.position.set(sx, 3.1, 0);
      const brace = new THREE.Mesh(new THREE.BoxGeometry(0.18, 6.0, 0.8), trimPinkMat);
      brace.position.set(sx, 3.1, 0);
      archGroup.add(pillar, brace);
    }
    const header = new THREE.Mesh(new THREE.BoxGeometry(13.6, 1.25, 0.9), goldMat);
    header.position.set(0, 6.2, 0);
    const finishSign = new THREE.Mesh(
      new THREE.PlaneGeometry(12.8, 0.95),
      new THREE.MeshBasicMaterial({ map: checkTex })
    );
    finishSign.position.set(0, 6.2, 0.47);
    const finishSignBack = finishSign.clone();
    finishSignBack.rotation.y = Math.PI;
    finishSignBack.position.set(0, 6.2, -0.47);
    archGroup.add(header, finishSign, finishSignBack);
    this.root.add(archGroup);
    for (const sx of [-6.2, 6.2]) {
      this.addContactAoPad(sx, 0, -32.6, 1.8, 1.8);
    }

    for (const sx of [-6.2, 6.2]) {
      this.addCelebrationPyro(sx, 0, -37.2, 1.25);
    }

    // Twilight Obstacle Course Backdrop Pillars, Animated Glowing Cloud Sea & Sky Balloons
    const backCloudShader = this.createCloudFloorShaderMaterial(0x9aa9fa, 0x333b7e);
    this.skyCloudFloorShader = backCloudShader;
    const backCloud = new THREE.Mesh(
      new THREE.PlaneGeometry(280, 280, 36, 36).rotateX(-Math.PI / 2),
      backCloudShader
    );
    backCloud.position.y = -11;
    this.root.add(backCloud);

    const gauntCloudUpperMat = new THREE.MeshStandardMaterial({ color: 0xa5b4fc, roughness: 0.88 });
    const gauntCloudShadeMat = new THREE.MeshStandardMaterial({ color: 0x4338ca, roughness: 0.92 });
    const gauntPuffGeo = new THREE.SphereGeometry(3.2, 10, 8);
    for (let c = 0; c < 12; c++) {
      const ca = (c / 12) * Math.PI * 2;
      const cd = 42 + (c % 3) * 14;
      const cg = new THREE.Group();
      cg.position.set(Math.cos(ca) * cd, -6.5 + (c % 3) * 4.2, Math.sin(ca) * cd);
      for (let p = 0; p < 3; p++) {
        const sc = 1.0 + ((c + p) % 2) * 0.45;
        const under = new THREE.Mesh(gauntPuffGeo, gauntCloudShadeMat);
        under.scale.set(1.7 * sc, 0.55 * sc, 1.15 * sc);
        under.position.set((p - 1) * 4.2, -0.6, 0);
        const top = new THREE.Mesh(gauntPuffGeo, gauntCloudUpperMat);
        top.scale.set(1.5 * sc, 0.62 * sc, 1.05 * sc);
        top.position.set((p - 1) * 4.2, 0.35, 0);
        cg.add(under, top);
      }
      cg.lookAt(0, cg.position.y, 0);
      this.root.add(cg);
    }

    for (let i = 0; i < 10; i++) {
      const gz = 34 - i * 8.5;
      for (const sx of [-1, 1]) {
        const pylon = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 1.2, 22 + (i % 3) * 6, 8), ironMat);
        pylon.position.set(sx * (19 + (i % 3) * 5), -2, gz);
        const accentMat = (i + (sx > 0 ? 1 : 0)) % 2 === 0 ? trimCyanMat : trimPinkMat;
        const rimBand = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.14, 6, 16), accentMat);
        rimBand.rotation.x = Math.PI / 2;
        rimBand.position.set(sx * (19 + (i % 3) * 5), 5.2 + (i % 3) * 2.2, gz);
        const cap = new THREE.Mesh(new THREE.SphereGeometry(1.1, 10, 8), accentMat);
        cap.position.set(sx * (19 + (i % 3) * 5), 9.5 + (i % 3) * 3, gz);
        this.root.add(pylon, rimBand, cap);
      }
    }

    // Festive Hot-Air Sky Balloons flanking the obstacle course
    const balloonColors = [0xff5e94, 0x38e8ff, 0xffd166, 0x5be0c2];
    for (let i = 0; i < 4; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const bx = side * (16.5 + (i % 2) * 3.5);
      const by = 8.5 + (i % 3) * 2.2;
      const bz = 22 - i * 16;
      const bg = new THREE.Group();
      bg.position.set(bx, by, bz);
      const env = new THREE.Mesh(
        new THREE.SphereGeometry(2.1, 14, 12),
        new THREE.MeshStandardMaterial({ color: balloonColors[i], roughness: 0.45 })
      );
      env.scale.set(1, 1.22, 1);
      const basket = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.75, 1.0), goldMat);
      basket.position.y = -3.1;
      bg.add(env, basket);
      this.root.add(bg);
    }

    this.addGodRayShaft({
      x: 0,
      y: 9.5,
      z: -34,
      topR: 2.2,
      botR: 7.0,
      height: 20,
      color: 0xffd166,
      opacity: 0.14,
    });
  }

  private updateGauntlet(hazard: HazardSnapshot | null, _dt: number, time: number): void {
    const sw1 = hazard?.map === 'gauntlet' ? hazard.sweeperAngle1 : time * 1.9;
    const sw2 = hazard?.map === 'gauntlet' ? hazard.sweeperAngle2 : -time * 2.2;
    const hm1 = hazard?.map === 'gauntlet' ? hazard.hammerAngle1 : Math.sin(time * 2.1) * 1.05;
    const hm2 = hazard?.map === 'gauntlet' ? hazard.hammerAngle2 : Math.sin(time * 2.1 + Math.PI) * 1.05;
    const bOff = hazard?.map === 'gauntlet' ? hazard.beltOffset : time * 3.4;

    // Negate Y angle so local +X beam aligns 1:1 with ArenaBuilder's (cos(ang), sin(ang)) world vector
    if (this.gauntletSweeper1) this.gauntletSweeper1.rotation.y = -sw1;
    if (this.gauntletSweeper2) this.gauntletSweeper2.rotation.y = -sw2;
    if (this.gauntletHammer1) this.gauntletHammer1.rotation.z = hm1;
    if (this.gauntletHammer2) this.gauntletHammer2.rotation.z = hm2;
    if (this.gauntletBeltTex) {
      this.gauntletBeltTex.offset.x = -(bOff * 0.5);
    }
    if (this.skyCloudFloorShader) {
      this.skyCloudFloorShader.uniforms.uTime.value = time * 0.35;
    }
    for (let i = 0; i < this.gauntletCheckpointMats.length; i++) {
      this.gauntletCheckpointMats[i].emissiveIntensity = 1.05 + 0.42 * Math.sin(time * 4.2 + i * 1.6);
    }
  }

  // =========================================================================
  // MAP 13: SKY TOWER ("Tháp Sụp Đổ 3 Tầng" — 3-Story Crumbling Frame)
  // =========================================================================
  private buildSkyTower(): void {
    const frameMat = makePbrMaterial('rivetedNavalSteel', {
      color: 0x26324d,
      repeatX: 1,
      repeatY: 4,
      roughness: 0.38,
      metalness: 0.72,
    });
    const girderMat = makePbrMaterial('brushedSciFiCarbon', {
      color: 0x354666,
      roughness: 0.42,
      metalness: 0.65,
    });
    const glowTrimMat = new THREE.MeshStandardMaterial({
      color: 0x5be0c2,
      emissive: 0x1fc4a0,
      emissiveIntensity: 1.0,
    });
    const spireMat = makePbrMaterial('brushedSciFiCarbon', { color: 0x2d3250, roughness: 0.72 });
    const windowMat = new THREE.MeshStandardMaterial({
      color: 0xffd28a,
      emissive: 0xffa630,
      emissiveIntensity: 0.9,
    });

    // 4 Corner Steel Tower Columns + Bolted Gussets & Perimeter I-Beam Story Rings cleanly outside ±6.2 tiles
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const col = new THREE.Mesh(new THREE.BoxGeometry(0.64, 22.0, 0.64), frameMat);
        col.position.set(sx * 6.85, -0.5, sz * 6.85);
        col.castShadow = true;
        this.root.add(col);

        for (const gy of [-0.35, 3.85, 8.05]) {
          const gusset = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.46, 0.84), girderMat);
          gusset.position.set(sx * 6.85, gy, sz * 6.85);
          this.root.add(gusset);
        }

        const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.45, 10, 8), glowTrimMat);
        beacon.position.set(sx * 6.85, 10.8, sz * 6.85);
        this.root.add(beacon);
      }
    }

    for (const storyY of [-0.35, 3.85, 8.05]) {
      for (const sz of [-6.85, 6.85]) {
        const beamX = new THREE.Mesh(new THREE.BoxGeometry(13.8, 0.36, 0.34), frameMat);
        beamX.position.set(0, storyY, sz);
        this.root.add(beamX);
      }
      for (const sx of [-6.85, 6.85]) {
        const beamZ = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.36, 13.8), frameMat);
        beamZ.position.set(sx, storyY, 0);
        this.root.add(beamZ);
      }
    }

    // Backlit Dusk Skyscraper Horizon Silhouettes & Dramatic Multi-Layer Cloud Floor
    const cloudBed = new THREE.Mesh(
      new THREE.PlaneGeometry(280, 280).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0xf7b29c, roughness: 0.9 })
    );
    cloudBed.position.y = -9.5;
    this.root.add(cloudBed);

    const duskCreamMat = new THREE.MeshStandardMaterial({ color: 0xffe4c8, roughness: 0.88 });
    const duskRoseMat = new THREE.MeshStandardMaterial({ color: 0xd98292, roughness: 0.92 });
    const towerCloudGeo = new THREE.SphereGeometry(2.8, 10, 8);
    for (let c = 0; c < 14; c++) {
      const ca = (c / 14) * Math.PI * 2 + 0.25;
      const cd = 28 + (c % 3) * 11;
      const cg = new THREE.Group();
      cg.position.set(Math.cos(ca) * cd, -5.2 + (c % 4) * 3.8, Math.sin(ca) * cd);
      for (let p = 0; p < 3; p++) {
        const sc = 0.95 + ((c + p) % 3) * 0.35;
        const under = new THREE.Mesh(towerCloudGeo, duskRoseMat);
        under.scale.set(1.65 * sc, 0.52 * sc, 1.1 * sc);
        under.position.set((p - 1) * 3.5, -0.5, 0);
        const top = new THREE.Mesh(towerCloudGeo, duskCreamMat);
        top.scale.set(1.45 * sc, 0.58 * sc, 1.0 * sc);
        top.position.set((p - 1) * 3.5, 0.32, 0);
        cg.add(under, top);
      }
      cg.lookAt(0, cg.position.y, 0);
      this.root.add(cg);
    }

    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2 + 0.15;
      const d = 50 + (i % 3) * 14;
      const h = 28 + (i % 5) * 9;
      const w = 6.5 + (i % 3) * 2.5;
      const bldg = new THREE.Group();
      bldg.position.set(Math.cos(a) * d, -12, Math.sin(a) * d);
      bldg.lookAt(0, -12, 0);
      const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), spireMat);
      body.position.y = h * 0.5;
      const winBand = new THREE.Mesh(new THREE.BoxGeometry(w * 0.72, 1.2, w + 0.1), windowMat);
      winBand.position.y = h * 0.85;
      bldg.add(body, winBand);
      this.root.add(bldg);
    }

    this.addGodRayShaft({
      x: 0,
      y: 9.5,
      z: -4,
      topR: 2.2,
      botR: 7.5,
      height: 22,
      rotX: 0.18,
      color: 0xffd796,
      opacity: 0.13,
    });
  }

  private updateSkyTower(_hazard: HazardSnapshot | null, _dt: number, _time: number): void {
    // Crumbling tile colors & visibility driven cleanly via syncDestructibleTiles()
  }

  // =========================================================================
  // MAP 14: PLAZA ("Quảng Trường Tiệc 3D" — Interactive Social Park)
  // =========================================================================
  private buildPlaza(): void {
    const cobbleMat = makePbrMaterial('cobblestonePark', {
      repeatX: 5,
      repeatY: 4,
      color: 0xf7eee0,
      roughness: 0.68,
    });
    const floorTex = this.createPlazaFloorTexture();
    const starDecalMat = new THREE.MeshStandardMaterial({
      map: floorTex,
      roughness: 0.6,
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -2,
    });
    const winterSnowMat = makePbrMaterial('snowDriftFrost', {
      repeatX: 24,
      repeatY: 24,
      roughness: 0.84,
      normalStrength: 0.75,
    });
    const stoneTrimMat = makePbrMaterial('reinforcedConcrete', { color: 0x9aa4b2, roughness: 0.72 });
    const ironMat = makePbrMaterial('brushedSciFiCarbon', { color: 0x222933, roughness: 0.42, metalness: 0.76 });
    const goldMat = makePbrMaterial('brushedGoldMetal', { roughness: 0.24, metalness: 0.86 });
    const cherryMat = makePbrMaterial('ceramicGlazeBrass', {
      color: 0xe63946,
      roughness: 0.26,
      metalness: 0.22,
      clearcoat: 0.6,
    });

    // 1) Cozy Cobblestone Park Courtyard Deck: Box(22, 1.4, 18) at (0, -0.7, 0) (top y = 0)
    const deck = new THREE.Mesh(
      new THREE.BoxGeometry(22, 1.4, 18),
      [stoneTrimMat, stoneTrimMat, cobbleMat, stoneTrimMat, stoneTrimMat, stoneTrimMat]
    );
    deck.position.set(0, -0.7, 0);
    deck.receiveShadow = true;
    deck.castShadow = true;
    this.root.add(deck);
    this.floorMeshes.push(deck);

    const emblemOverlay = new THREE.Mesh(new THREE.PlaneGeometry(21.6, 17.6).rotateX(-Math.PI / 2), starDecalMat);
    emblemOverlay.position.y = 0.01;
    emblemOverlay.receiveShadow = true;
    this.root.add(emblemOverlay);

    // Outer velvety winter snow meadow & sculpted snowbanks strictly outside deck colliders
    const parkSnow = new THREE.Mesh(new THREE.PlaneGeometry(260, 260).rotateX(-Math.PI / 2), winterSnowMat);
    parkSnow.position.y = -2.2;
    parkSnow.receiveShadow = true;
    this.root.add(parkSnow);

    for (const [mx, mz, rx, rz, h] of [
      [-14.5, -11.5, 4.4, 3.2, 1.35],
      [14.5, -11.5, 4.4, 3.2, 1.35],
      [-15.2, 9.6, 4.8, 3.4, 1.2],
      [15.2, 9.6, 4.8, 3.4, 1.2],
      [-8.5, -13.4, 3.8, 2.6, 1.05],
      [8.5, -13.4, 3.8, 2.6, 1.05],
    ]) {
      const mound = createSnowDriftMound(rx, rz, h);
      mound.position.set(mx, -2.2, mz);
      this.root.add(mound);
    }

    // Raised stone & snow terrace north of archway (z <= -9.2, non-colliding) supporting Grand Towering Christmas Tree
    const treeTerrace = new THREE.Mesh(new THREE.CylinderGeometry(3.15, 3.55, 2.2, 12), stoneTrimMat);
    treeTerrace.position.set(0, -1.1, -12.3);
    treeTerrace.receiveShadow = true;
    const treeSnowCap = createSnowDriftMound(3.05, 3.05, 0.35);
    treeSnowCap.position.set(0, 0, -12.3);
    this.root.add(treeTerrace, treeSnowCap);

    const grandTree = createChristmasTree(2.15, { lit: true, gifts: true, snowDusted: true });
    grandTree.position.set(0, 0, -12.0);
    this.root.add(grandTree);

    // 2 Medium Lit Christmas Trees + Snowy Background Pines on outer winter meadow
    for (const sx of [-1, 1]) {
      const medTree = createChristmasTree(1.5, { lit: true, gifts: true, snowDusted: true });
      medTree.position.set(sx * 12.8, -2.2, -7.8);
      this.root.add(medTree);

      const bgPine = createRealisticTree('pine', 1.65);
      bgPine.position.set(sx * 15.8, -2.2, 9.8);
      this.root.add(bgPine);
    }

    // 2) Wrought-Iron & Oak Park Benches along west & east promenades
    for (const sx of [-9.7, 9.7]) {
      const bench = createParkBench();
      bench.position.set(sx, 0, 0);
      bench.rotation.y = sx < 0 ? Math.PI / 2 : -Math.PI / 2;
      this.root.add(bench);
    }

    // 3) Sculpted Decorative Park Archways adorned with Christmas Wreaths, Fairy Lights & 4 Nutcracker Guards
    for (const az of [-8.4, 8.4]) {
      const arch = createSculptedArchway('park');
      arch.position.set(0, 0, az);
      const facingSign = az < 0 ? 1 : -1;
      const wreath = createChristmasWreath(0.68);
      wreath.position.set(0, 5.55, facingSign * 0.36);
      if (facingSign < 0) wreath.rotation.y = Math.PI;
      const archGarland = createFairyLightStrand(
        new THREE.Vector3(-2.35, 3.85, 0),
        new THREE.Vector3(2.35, 3.85, 0),
        0.55,
        9,
        'festive'
      );
      arch.add(wreath, archGarland);
      this.root.add(arch);

      for (const sx of [-3.35, 3.35]) {
        const guard = createNutcrackerGuard(0.95);
        guard.position.set(sx, 0, az);
        guard.rotation.y = az < 0 ? 0 : Math.PI;
        this.root.add(guard);
      }
    }

    // 4) Scenic Two-Tier Carved Stone Water Fountains overlooking courtyard flanks (outside collision bounds)
    const waterMat = new THREE.MeshPhysicalMaterial({
      color: 0x52e0ff,
      emissive: 0x118ab2,
      emissiveIntensity: 0.35,
      roughness: 0.1,
      clearcoat: 0.9,
      transparent: true,
      opacity: 0.85,
    });
    for (const fx of [-13.6, 13.6]) {
      const fountain = new THREE.Group();
      fountain.position.set(fx, -2.2, -1.5);
      const outerBasin = new THREE.Mesh(new THREE.CylinderGeometry(2.15, 2.4, 0.72, 16), stoneTrimMat);
      outerBasin.position.y = 0.36;
      const pool = new THREE.Mesh(new THREE.CylinderGeometry(1.85, 1.85, 0.16, 16), waterMat);
      pool.position.y = 0.68;
      const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.58, 1.3, 12), stoneTrimMat);
      ped.position.y = 1.25;
      const upperBowl = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 0.55, 0.42, 14), stoneTrimMat);
      upperBowl.position.y = 1.85;
      const spout = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.75, 10), waterMat);
      spout.position.y = 2.35;
      fountain.add(outerBasin, pool, ped, upperBowl, spout);
      this.root.add(fountain);
    }

    // 5) Festive Street Lamps at Courtyard Corners + Overhead Warm/Festive Fairy-Light Canopy Perimeter
    const lampCorners: Array<[number, number, number]> = [
      [-10.2, -8.2, Math.PI * 0.25],
      [10.2, -8.2, -Math.PI * 0.25],
      [-10.2, 8.2, Math.PI * 0.75],
      [10.2, 8.2, -Math.PI * 0.75],
    ];
    for (const [lx, lz, rot] of lampCorners) {
      const lamp = createFestiveStreetLamp(3.3);
      lamp.position.set(lx, 0, lz);
      lamp.rotation.y = rot;
      this.root.add(lamp);
    }
    const strandY = 3.12;
    this.root.add(
      createFairyLightStrand(new THREE.Vector3(-10.2, strandY, -8.2), new THREE.Vector3(10.2, strandY, -8.2), 0.75, 15, 'warm'),
      createFairyLightStrand(new THREE.Vector3(-10.2, strandY, 8.2), new THREE.Vector3(10.2, strandY, 8.2), 0.75, 15, 'warm'),
      createFairyLightStrand(new THREE.Vector3(-10.2, strandY, -8.2), new THREE.Vector3(-10.2, strandY, 8.2), 0.65, 13, 'festive'),
      createFairyLightStrand(new THREE.Vector3(10.2, strandY, -8.2), new THREE.Vector3(10.2, strandY, 8.2), 0.65, 13, 'festive')
    );

    // 5b) Cozy Snowmen, Gingerbread Houses, Fireplace Hearth, Santa Sleigh & Candy-Cane Posts
    const snowmanL = createCozySnowman(1.05, 'santa');
    snowmanL.position.set(-9.65, 0, -7.0);
    snowmanL.rotation.y = 0.55;
    const snowmanR = createCozySnowman(1.05, 'tophat');
    snowmanR.position.set(9.65, 0, -7.0);
    snowmanR.rotation.y = -0.55;
    this.root.add(snowmanL, snowmanR);

    const hearth = createCozyFireplaceHearth(1.1);
    hearth.position.set(9.85, 0, -3.4);
    hearth.rotation.y = -Math.PI / 2;
    this.root.add(hearth);

    const houseL = createGingerbreadHouse(1.35);
    houseL.position.set(-14.2, -2.2, 4.2);
    houseL.rotation.y = 0.72;
    const houseR = createGingerbreadHouse(1.35);
    houseR.position.set(14.2, -2.2, 4.2);
    houseR.rotation.y = -0.72;
    this.root.add(houseL, houseR);

    const sleigh = createWoodenSleigh(1.25);
    sleigh.position.set(-13.8, -2.2, -2.2);
    sleigh.rotation.y = 0.68;
    this.root.add(sleigh);

    for (const [cx, cy, cz, rot] of [
      [-10.45, 0, 3.6, 0],
      [10.45, 0, 3.6, Math.PI],
      [-13.0, -2.2, 8.6, 0.3],
      [13.0, -2.2, 8.6, Math.PI - 0.3],
    ]) {
      const post = createCandyCanePost(2.45);
      post.position.set(cx, cy, cz);
      post.rotation.y = rot;
      this.root.add(post);
    }

    for (const [gx, gy, gz, col, rib, sz] of [
      [-8.7, 0, -7.5, 0xd62839, 0xf4c542, 0.44],
      [8.7, 0, -7.5, 0x269258, 0xf4c542, 0.42],
      [9.4, 0, -4.6, 0x2674c9, 0xffd25a, 0.38],
    ] as const) {
      const gift = createGiftBox(col, rib, sz, 'striped');
      gift.position.set(gx, gy, gz);
      gift.rotation.y = gx * 0.3;
      this.root.add(gift);
    }

    // 2) 3 Glowing Circular Map-Vote Floor Pads at (-6, 0, -5), (0, 0, -5), (6, 0, -5)
    for (let i = 0; i < 3; i++) {
      const px = (i - 1) * 6;
      const pz = -5;
      const ringMat = new THREE.MeshStandardMaterial({
        color: 0x38e8ff,
        emissive: 0x16b8d8,
        emissiveIntensity: 1.0,
      });
      const discMat = new THREE.MeshBasicMaterial({
        color: 0x38e8ff,
        transparent: true,
        opacity: 0.28,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1.65, 0.12, 8, 28), ringMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.set(px, 0.03, pz);
      const disc = new THREE.Mesh(new THREE.CircleGeometry(1.6, 24).rotateX(-Math.PI / 2), discMat);
      disc.position.set(px, 0.015, pz);
      this.root.add(ring, disc);

      const canvas = document.createElement('canvas');
      canvas.width = 384;
      canvas.height = 136;
      const labelTex = new THREE.CanvasTexture(canvas);
      labelTex.colorSpace = THREE.SRGBColorSpace;
      labelTex.userData = { disposeWithHierarchy: true };
      this.drawPlazaPadLabel(labelTex, 'Đang tải...', 0);

      const spriteMat = new THREE.SpriteMaterial({ map: labelTex, transparent: true });
      const sprite = new THREE.Sprite(spriteMat);
      sprite.position.set(px, 2.35, pz - 1.35);
      sprite.scale.set(4.1, 1.45, 1);
      this.root.add(sprite);

      this.plazaPads.push({ index: i, ringMat, discMat, labelSprite: sprite, labelTex, lastKey: '' });
    }

    // 6) Chunky 3D Prize Capsule Gacha Kiosk at (0, 0, 5.5) with brass trim & crank handle
    const gachaGroup = new THREE.Group();
    gachaGroup.position.set(0, 0, 5.5);
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.45, 1.3), cherryMat);
    body.position.y = 0.725;
    body.castShadow = true;
    const basePlinth = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.22, 1.58), goldMat);
    basePlinth.position.y = 0.11;
    const neckCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.84, 0.9, 0.18, 16), goldMat);
    neckCollar.position.y = 1.48;
    const chute = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.42, 0.28), ironMat);
    chute.position.set(0, 0.36, -0.68);
    const crankPlate = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.08, 14), goldMat);
    crankPlate.rotation.x = Math.PI / 2;
    crankPlate.position.set(0, 0.92, -0.66);
    const crankArm = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.09, 0.09), goldMat);
    crankArm.position.set(0, 0.92, -0.73);
    const domeCap = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.26, 14), goldMat);
    domeCap.position.y = 3.25;
    const gachaWreath = createChristmasWreath(0.36);
    gachaWreath.position.set(0, 0.88, 0.68);
    const gachaGiftA = createGiftBox(0xb61728, 0xf4c542, 0.4, 'polka');
    gachaGiftA.position.set(-1.22, 0, -0.35);
    gachaGiftA.rotation.y = 0.45;
    const gachaGiftB = createGiftBox(0x1f8e56, 0xffd25a, 0.34, 'classic');
    gachaGiftB.position.set(1.22, 0, -0.3);
    gachaGiftB.rotation.y = -0.35;
    gachaGroup.add(body, basePlinth, neckCollar, chute, crankPlate, crankArm, domeCap, gachaWreath, gachaGiftA, gachaGiftB);

    const globeGroup = new THREE.Group();
    globeGroup.position.set(0, 2.25, 0);
    const glassDome = new THREE.Mesh(
      new THREE.SphereGeometry(0.95, 18, 14),
      new THREE.MeshPhysicalMaterial({
        color: 0xeafaff,
        roughness: 0.06,
        metalness: 0.08,
        clearcoat: 1.0,
        transparent: true,
        opacity: 0.34,
      })
    );
    globeGroup.add(glassDome);

    const capColors = [0xff4757, 0xffd23f, 0x38e8ff, 0x5be0c2, 0xff70a6];
    const capGeo = new THREE.SphereGeometry(0.22, 10, 8);
    for (let i = 0; i < 12; i++) {
      const mat = new THREE.MeshStandardMaterial({ color: capColors[i % capColors.length], roughness: 0.25 });
      const cap = new THREE.Mesh(capGeo, mat);
      const a = i * 1.9;
      const r = 0.25 + (i % 3) * 0.2;
      cap.position.set(Math.cos(a) * r, -0.35 + (i % 4) * 0.22, Math.sin(a) * r);
      globeGroup.add(cap);
    }
    this.plazaGachaGlobe = globeGroup;
    gachaGroup.add(globeGroup);
    this.root.add(gachaGroup);

    // Shimmering Winter Aurora Borealis Curtain arching across the northern Plaza sky
    for (const sp of [
      { r: 88, h: 26, y: 28, z: -18, rotZ: 0.06, start: Math.PI * 0.56, len: Math.PI * 0.88, phase: 0.7, violet: 0.15 },
      { r: 104, h: 24, y: 34, z: -24, rotZ: -0.05, start: Math.PI * 0.62, len: Math.PI * 0.76, phase: 2.4, violet: 0.78 },
    ]) {
      const aMat = this.createAuroraShaderMaterial(sp.phase, sp.violet);
      const ribbon = new THREE.Mesh(
        new THREE.CylinderGeometry(sp.r, sp.r + 4, sp.h, 44, 6, true, sp.start, sp.len),
        aMat
      );
      ribbon.position.set(0, sp.y, sp.z);
      ribbon.rotation.z = sp.rotZ;
      this.root.add(ribbon);
      this.iceAuroraShaders.push(aMat);
    }
  }

  private updatePlaza(hazard: HazardSnapshot | null, dt: number, time: number): void {
    const padVotes = hazard?.map === 'plaza' ? hazard.padVotes : [];
    for (let i = 0; i < this.plazaPads.length; i++) {
      const pv = this.plazaPads[i];
      const info = padVotes[i];
      if (info) {
        const label = MAPS[info.map]?.name ?? info.map;
        const key = `${info.map}:${info.count}`;
        if (pv.lastKey !== key) {
          pv.lastKey = key;
          this.drawPlazaPadLabel(pv.labelTex, label, info.count);
        }
        const active = info.count > 0;
        pv.ringMat.color.setHex(active ? 0xffd23f : 0x38e8ff);
        pv.ringMat.emissive.setHex(active ? 0xff9f1c : 0x16b8d8);
        pv.ringMat.emissiveIntensity = active ? 1.5 + 0.5 * Math.sin(time * 8) : 0.9;
        pv.discMat.color.setHex(active ? 0xffd23f : 0x38e8ff);
        pv.discMat.opacity = active ? 0.42 : 0.24;
      }
    }

    if (hazard?.map === 'plaza' && hazard.gachaTriggeredBy) {
      this.plazaGachaTimer = Math.max(this.plazaGachaTimer, 1.8);
    }
    if (this.plazaGachaTimer > 0) {
      this.plazaGachaTimer = Math.max(0, this.plazaGachaTimer - dt);
    }
    if (this.plazaGachaGlobe) {
      this.plazaGachaGlobe.rotation.y += dt * (this.plazaGachaTimer > 0 ? 7.5 : 0.55);
      this.plazaGachaGlobe.position.y =
        2.25 + (this.plazaGachaTimer > 0 ? Math.abs(Math.sin(time * 18)) * 0.22 : 0);
    }
    for (const aurora of this.iceAuroraShaders) {
      aurora.uniforms.uTime.value = time;
    }
  }

  // =========================================================================
  // MAP 15: CUSTOM ARENA ("Đấu Trường Tự Tạo" — Live User-Built Worlds)
  // =========================================================================
  private buildCustomArena(customMap: CustomMapDefinition | null): void {
    const theme: CustomMapTheme = customMap?.theme ?? 'ocean';
    this.customColliders = [];

    // 1) Theme Backdrop Atmosphere
    if (theme === 'lava') {
      this.volcanoLavaShader = this.createLavaShaderMaterial();
      const lava = new THREE.Mesh(
        new THREE.PlaneGeometry(240, 240, 48, 48).rotateX(-Math.PI / 2),
        this.volcanoLavaShader
      );
      lava.position.y = -3.4;
      this.root.add(lava);
    } else if (theme === 'space') {
      const spaceRing = new THREE.Mesh(
        new THREE.TorusGeometry(42, 0.7, 8, 48),
        new THREE.MeshBasicMaterial({ color: 0x38e8ff })
      );
      spaceRing.rotation.x = Math.PI / 2 + 0.15;
      spaceRing.position.y = -2.0;
      this.root.add(spaceRing);
    } else if (theme === 'candy') {
      const syrup = new THREE.Mesh(
        new THREE.PlaneGeometry(240, 240).rotateX(-Math.PI / 2),
        new THREE.MeshStandardMaterial({ color: 0xffbad2, roughness: 0.6 })
      );
      syrup.position.y = -4.2;
      this.root.add(syrup);
    } else {
      const waterMat = this.createWaterShaderMaterial({
        deepColor: theme === 'ice' ? 0x053359 : 0x054f75,
        shallowColor: theme === 'ice' ? 0x1a8db8 : 0x20e2ce,
        foamColor: 0xeafaff,
        sunColor: 0xfff3c4,
        waveScale: 0.85,
        mode: 1.0,
        waterLevel: -3.2,
        opacity: 0.92,
      });
      this.pirateWaterShader = waterMat;
      const ocean = new THREE.Mesh(new THREE.PlaneGeometry(240, 240, 48, 48).rotateX(-Math.PI / 2), waterMat);
      ocean.position.y = -3.2;
      this.root.add(ocean);
    }

    const themeColors: Record<
      CustomMapTheme,
      { accent: number; islandStyle: 'sand' | 'stone' | 'metal' | 'candy' | 'snow' }
    > = {
      ocean: { accent: 0x38bdf8, islandStyle: 'sand' },
      lava: { accent: 0xff6b2b, islandStyle: 'stone' },
      space: { accent: 0x38e8ff, islandStyle: 'metal' },
      candy: { accent: 0x5be0c2, islandStyle: 'candy' },
      ice: { accent: 0x67e8f9, islandStyle: 'snow' },
    };
    const tc = themeColors[theme];

    const wallMat = makePbrMaterial(
      theme === 'space' ? 'brushedSciFiCarbon' : theme === 'candy' ? 'frostedCandyTile' : 'carvedVolcanicBasalt',
      {
        color: theme === 'candy' ? 0xf5a3c7 : theme === 'ice' ? 0x6b84a3 : 0x545d6b,
        repeatX: 2,
        repeatY: 1,
        roughness: 0.56,
      }
    );
    const wallCapMat = makePbrMaterial('reinforcedConcrete', { color: 0x8d97a6, roughness: 0.65 });
    const spawnMat = new THREE.MeshBasicMaterial({
      color: tc.accent,
      transparent: true,
      opacity: 0.75,
      side: THREE.DoubleSide,
    });

    const pieces = customMap?.pieces ?? [];
    let hasSolid = false;
    const propsList: MapPropSnapshot[] = [];

    for (const p of pieces.slice(0, 48)) {
      const px = Number.isFinite(p.x) ? Math.max(-16, Math.min(16, p.x)) : 0;
      const py = Number.isFinite(p.y) ? Math.max(0, Math.min(10, p.y)) : 0;
      const pz = Number.isFinite(p.z) ? Math.max(-16, Math.min(16, p.z)) : 0;
      const rotY = typeof p.rotY === 'number' && Number.isFinite(p.rotY) ? p.rotY : 0;
      if (p.kind === 'island' || p.kind === 'ice') {
        hasSolid = true;
        const block = createRealisticTerrainBlock(
          4.0,
          1.2,
          4.0,
          p.kind === 'ice' ? 'ice' : tc.islandStyle
        );
        block.position.set(px, py - 0.6, pz);
        block.rotation.y = rotY;
        this.root.add(block);
        this.floorMeshes.push(block);
        this.customColliders.push({ x: px, z: pz, halfW: 2.0, halfD: 2.0, topY: py, rotY });
      } else if (p.kind === 'bridge') {
        hasSolid = true;
        const block = createRealisticTerrainBlock(4.0, 0.45, 2.4, 'wood');
        block.position.set(px, py - 0.225, pz);
        block.rotation.y = rotY;
        this.root.add(block);
        this.floorMeshes.push(block);
        this.customColliders.push({ x: px, z: pz, halfW: 2.0, halfD: 1.2, topY: py, rotY });
      } else if (p.kind === 'wall') {
        // Wall is a vertical climbable barrier, excluded from walkable surface colliders in ArenaBuilder
        const wallGroup = new THREE.Group();
        wallGroup.position.set(px, py + 1.3, pz);
        wallGroup.rotation.y = rotY;
        const wallCore = new THREE.Mesh(new THREE.BoxGeometry(3.96, 2.44, 0.96), wallMat);
        wallCore.castShadow = true;
        wallCore.receiveShadow = true;
        const coping = new THREE.Mesh(new THREE.BoxGeometry(4.0, 0.16, 1.0), wallCapMat);
        coping.position.y = 1.22;
        coping.castShadow = true;
        coping.receiveShadow = true;
        wallGroup.add(wallCore, coping);
        this.root.add(wallGroup);
      } else if (p.kind === 'spawn') {
        const marker = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.62, 16).rotateX(-Math.PI / 2), spawnMat);
        marker.position.set(px, py + 0.02, pz);
        this.root.add(marker);
      } else {
        propsList.push({
          id: p.id,
          kind: p.kind,
          x: px,
          y: py,
          z: pz,
          rotY,
          cooldown: 0,
          activeTimer: 0,
        });
      }
    }

    if (!hasSolid) {
      const fallback = createRealisticTerrainBlock(14.0, 1.2, 14.0, tc.islandStyle);
      fallback.position.set(0, -0.6, 0);
      this.root.add(fallback);
      this.floorMeshes.push(fallback);
      this.customColliders.push({ x: 0, z: 0, halfW: 7.0, halfD: 7.0, topY: 0, rotY: 0 });
    }

    if (propsList.length > 0) {
      this.syncMapProps(propsList, 0);
    }

    // Perimeter distant Christmas winter islets cleanly outside [-16, 16] custom map bounds
    for (const sx of [-1, 1]) {
      const islet = createRealisticTerrainBlock(4.0, 1.0, 4.0, 'snow');
      islet.position.set(sx * 21.5, -2.5, -17.5);
      const tree = createChristmasTree(1.15, { lit: true, gifts: true, snowDusted: true });
      tree.position.set(sx * 21.5, -2.0, -17.5);
      this.root.add(islet, tree);
    }
  }

  private updateCustomArena(_hazard: HazardSnapshot | null, _dt: number, time: number): void {
    if (this.volcanoLavaShader) {
      this.volcanoLavaShader.uniforms.uTime.value = time;
    }
    if (this.pirateWaterShader) {
      this.pirateWaterShader.uniforms.uTime.value = time;
    }
  }

  private static peppermintBeltBaseTex: THREE.CanvasTexture | null = null;

  private createPeppermintBeltTexture(): THREE.CanvasTexture {
    if (!ArenaRenderer.peppermintBeltBaseTex) {
      const size = 256;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d')!;

      ctx.fillStyle = '#204238';
      ctx.fillRect(0, 0, size, size);

      for (let x = 0; x < size; x += 64) {
        ctx.fillStyle = '#132a23';
        ctx.fillRect(x, 0, 8, size);

        // Peppermint red & cream chevron arrows pointing +X
        ctx.strokeStyle = '#e63946';
        ctx.lineWidth = 11;
        ctx.beginPath();
        ctx.moveTo(x + 16, 36);
        ctx.lineTo(x + 50, 128);
        ctx.lineTo(x + 16, 220);
        ctx.stroke();

        ctx.strokeStyle = '#fff5e4';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(x + 22, 54);
        ctx.lineTo(x + 44, 128);
        ctx.lineTo(x + 22, 202);
        ctx.stroke();
      }

      const base = new THREE.CanvasTexture(canvas);
      base.colorSpace = THREE.SRGBColorSpace;
      base.wrapS = THREE.RepeatWrapping;
      base.wrapT = THREE.RepeatWrapping;
      base.repeat.set(9.5, 1); // 19.0m / 9.5 = exact 2.0m per chevron repeat
      ArenaRenderer.peppermintBeltBaseTex = tagSharedPbr(base);
    }

    return ArenaRenderer.peppermintBeltBaseTex;
  }

  // =========================================================================
  // MAP 16: NORTH POLE ("Làng Bắc Cực & Xưởng Quà" — Blizzard, Hearth & Sleigh)
  // =========================================================================
  private buildNorthPole(): void {
    const snowDeckMat = makePbrMaterial('snowDriftFrost', {
      repeatX: 6,
      repeatY: 4,
      roughness: 0.72,
      normalStrength: 0.85,
    });
    const snowSkirtMat = makePbrMaterial('glacialIceCrystal', {
      color: 0x62b6db,
      repeatX: 6,
      repeatY: 1,
      roughness: 0.34,
      clearcoat: 0.45,
    });
    const cobbleMat = makePbrMaterial('cobblestonePark', {
      repeatX: 4,
      repeatY: 4,
      color: 0xefe3d0,
      roughness: 0.68,
    });
    const oakMat = makePbrMaterial('agedOakPlanks', { repeatX: 2, repeatY: 2, roughness: 0.64 });
    const brassMat = makePbrMaterial('brushedGoldMetal', { roughness: 0.24, metalness: 0.86 });
    const velvetMat = makePbrMaterial('redVelvetPlush', { roughness: 0.58 });
    const mtnMat = makePbrMaterial('glacialIceCrystal', {
      color: 0x3b678f,
      repeatX: 4,
      repeatY: 3,
      roughness: 0.65,
    });
    const mtnSnowMat = makePbrMaterial('snowDriftFrost', { repeatX: 3, repeatY: 3, roughness: 0.78 });

    // 1) Snowy Courtyard Deck: Box(23.0, 1.4, 17.6) at (0, -0.7, 0) (top flush y = 0)
    const deck = new THREE.Mesh(
      new THREE.BoxGeometry(23.0, 1.4, 17.6),
      [snowSkirtMat, snowSkirtMat, snowDeckMat, snowSkirtMat, snowSkirtMat, snowSkirtMat]
    );
    deck.position.set(0, -0.7, 0);
    deck.receiveShadow = true;
    deck.castShadow = true;
    this.root.add(deck);
    this.floorMeshes.push(deck);

    // Sub-floor ice cliff skirt strictly below y = 0
    const iceApron = new THREE.Mesh(new THREE.BoxGeometry(23.4, 0.45, 18.0), snowSkirtMat);
    iceApron.position.set(0, -1.18, 0);
    this.root.add(iceApron);

    // Central cobblestone courtyard patio inlay + pulsing Hearth Warmth Radius Ring (r = 5.4m)
    const cobbleInlayMat = cobbleMat.clone();
    cobbleInlayMat.polygonOffset = true;
    cobbleInlayMat.polygonOffsetFactor = -1;
    cobbleInlayMat.polygonOffsetUnits = -1;
    const cobbleInlay = new THREE.Mesh(
      new THREE.RingGeometry(2.75, 5.25, 36).rotateX(-Math.PI / 2),
      cobbleInlayMat
    );
    cobbleInlay.position.y = 0.01;
    cobbleInlay.receiveShadow = true;
    this.root.add(cobbleInlay);

    const hearthRingMat = new THREE.MeshBasicMaterial({
      color: 0xffb74d,
      transparent: true,
      opacity: 0.56,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.northPoleHearthRingMat = hearthRingMat;
    const hearthAuraRing = new THREE.Mesh(
      new THREE.RingGeometry(5.18, 5.46, 48).rotateX(-Math.PI / 2),
      hearthRingMat
    );
    hearthAuraRing.position.y = 0.016;
    this.root.add(hearthAuraRing);

    const hearthFloorGlow = new THREE.Mesh(
      new THREE.CircleGeometry(5.2, 40).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({
        color: 0xff9f43,
        transparent: true,
        opacity: 0.12,
        side: THREE.DoubleSide,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -2,
      })
    );
    hearthFloorGlow.position.y = 0.013;
    this.root.add(hearthFloorGlow);

    // 2) Central Raised Hearth Plinth: r = 2.85, top strictly y = 0.25 + Roaring Fire Core + Towering Christmas Tree
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(2.85, 3.05, 0.25, 32), cobbleMat);
    plinth.position.set(0, 0.125, 0);
    plinth.receiveShadow = true;
    plinth.castShadow = true;
    this.root.add(plinth);
    this.floorMeshes.push(plinth);
    this.addContactAoPad(0, 0, 0, 6.9, 6.9);

    const plinthBrassRim = new THREE.Mesh(new THREE.TorusGeometry(2.86, 0.055, 8, 36), brassMat);
    plinthBrassRim.rotation.x = Math.PI / 2;
    plinthBrassRim.position.y = 0.23;
    this.root.add(plinthBrassRim);

    // Hearth fire pit stone collar + glowing coals/flames + North Pole Tree rising cleanly inside core r <= 0.72
    const fireCurb = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.84, 0.42, 16), cobbleMat);
    fireCurb.position.y = 0.46;
    const hearthGlowMat = new THREE.MeshStandardMaterial({
      color: 0xffa94d,
      emissive: 0xff7b1c,
      emissiveIntensity: 1.38,
      roughness: 0.3,
    });
    this.northPoleHearthGlowMat = hearthGlowMat;
    const coalCollar = new THREE.Mesh(new THREE.TorusGeometry(0.58, 0.12, 8, 16), hearthGlowMat);
    coalCollar.rotation.x = Math.PI / 2;
    coalCollar.position.y = 0.62;
    this.root.add(fireCurb, coalCollar);

    // Stacked split oak logs & wrought-iron fire-grate spikes inside r <= 0.70 Hearth ring
    const grateIronMat = makePbrMaterial('rivetedNavalSteel', { color: 0x1e2430, roughness: 0.42, metalness: 0.78 });
    const grateRing = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.032, 6, 20), grateIronMat);
    grateRing.rotation.x = Math.PI / 2;
    grateRing.position.y = 0.72;
    this.root.add(grateRing);
    for (let g = 0; g < 8; g++) {
      const ga = (g / 8) * Math.PI * 2;
      const spike = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.024, 0.34, 6), grateIronMat);
      spike.position.set(Math.cos(ga) * 0.68, 0.66, Math.sin(ga) * 0.68);
      this.root.add(spike);

      const log = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.075, 0.48, 7), oakMat);
      log.position.set(Math.cos(ga + 0.2) * 0.52, 0.68, Math.sin(ga + 0.2) * 0.52);
      log.rotation.set(Math.PI / 2, 0, ga);
      this.root.add(log);
    }

    for (let f = 0; f < 6; f++) {
      const a = (f / 6) * Math.PI * 2;
      const flameMat = new THREE.MeshStandardMaterial({
        color: f % 2 === 0 ? 0xffb347 : 0xff6b35,
        emissive: f % 2 === 0 ? 0xff922b : 0xff4d1a,
        emissiveIntensity: 1.45,
        roughness: 0.3,
      });
      const flame = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.48, 7), flameMat);
      flame.position.set(Math.cos(a) * 0.56, 0.84, Math.sin(a) * 0.56);
      flame.castShadow = false;
      flame.userData.xmasFlame = { phase: f * 1.1, baseY: 0.84, baseScaleY: 1.0 };
      this.root.add(flame);
    }

    const centerTree = createChristmasTree(1.22, { lit: true, gifts: false, snowDusted: true });
    centerTree.position.set(0, 0.25, 0);
    this.root.add(centerTree);

    // 3) Two Animated Gift-Wrapping Conveyor Belts (North z=-6.3, South z=+6.3, len=19.0, depth=2.6)
    const beltTexN = this.createPeppermintBeltTexture();
    const beltTexS = this.createPeppermintBeltTexture();
    this.northPoleBeltTexN = beltTexN;
    this.northPoleBeltTexS = beltTexS;

    const beltMatN = new THREE.MeshStandardMaterial({ map: beltTexN, roughness: 0.48 });
    const beltMatS = new THREE.MeshStandardMaterial({ map: beltTexS, roughness: 0.48 });

    for (const isNorth of [true, false]) {
      const bz = isNorth ? -6.3 : 6.3;
      const beltGeo = new THREE.PlaneGeometry(19.0, 2.52).rotateX(-Math.PI / 2);
      if (isNorth) {
        // Flip +U along -X on North belt so negative beltOffset scrolls chevron left (-X)
        beltGeo.rotateY(Math.PI);
      }
      const beltMesh = new THREE.Mesh(beltGeo, isNorth ? beltMatN : beltMatS);
      beltMesh.position.set(0, 0.008, bz);
      beltMesh.receiveShadow = true;
      this.root.add(beltMesh);

      for (const rz of [-1.3, 1.3]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(19.2, 0.04, 0.1), brassMat);
        rail.position.set(0, 0.014, bz + rz);
        this.root.add(rail);
      }
    }

    // Carved wooden Toy-Sorting Archways straddling OUTSIDE courtyard ends (x = ±12.1)
    for (const sx of [-1, 1]) {
      for (const bz of [-6.3, 6.3]) {
        const arch = new THREE.Group();
        arch.position.set(sx * 12.1, 0, bz);
        for (const sz of [-1.35, 1.35]) {
          const post = new THREE.Mesh(new THREE.BoxGeometry(0.42, 3.6, 0.42), oakMat);
          post.position.set(0, 1.1, sz);
          post.castShadow = true;
          arch.add(post);
        }
        const beam = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.56, 3.2), velvetMat);
        beam.position.set(0, 2.95, 0);
        const wreath = createChristmasWreath(0.38);
        wreath.rotation.y = sx < 0 ? Math.PI / 2 : -Math.PI / 2;
        wreath.position.set(-sx * 0.28, 2.95, 0);
        arch.add(beam, wreath);
        this.root.add(arch);
      }
    }

    // Animated Wrapped Gift Parcels gliding smoothly along outer side rails (|z| = 9.1, outside ±8.85)
    const giftColors = [0xd62839, 0x269258, 0x2674c9, 0xe69f28];
    const giftStyles: Array<'classic' | 'striped' | 'polka'> = ['striped', 'polka', 'classic'];
    for (let i = 0; i < 6; i++) {
      const isNorth = i < 3;
      const baseX = -6 + (i % 3) * 6;
      const baseZ = isNorth ? -9.12 : 9.12;
      const box = createGiftBox(
        giftColors[i % giftColors.length],
        0xf4c542,
        0.52,
        giftStyles[i % giftStyles.length]
      );
      box.position.set(baseX, -0.35, baseZ);
      this.root.add(box);
      this.northPoleBeltGifts.push({ group: box, isNorth, baseX, baseZ, phase: i * 1.3 });
    }

    // 4) Animated Flying Santa Sleigh + Twin Reindeer Silhouette sweeping sky at y = 6.8 when sleighActive
    const sleighFlyer = new THREE.Group();
    sleighFlyer.position.set(-18, 6.8, 0);
    sleighFlyer.rotation.y = Math.PI / 2; // +Z nose points toward +X flight direction!
    sleighFlyer.visible = false;

    const flyingSleigh = createWoodenSleigh(1.3);
    sleighFlyer.add(flyingSleigh);

    const deerBodyMat = makePbrMaterial('stitchedLeather', { color: 0x7c4a26, roughness: 0.72 });
    const noseGlowMat = new THREE.MeshStandardMaterial({
      color: 0xff2a3a,
      emissive: 0xff1e2d,
      emissiveIntensity: 1.48,
      roughness: 0.2,
    });
    for (let r = 0; r < 2; r++) {
      const deer = new THREE.Group();
      deer.position.set(r === 0 ? -0.42 : 0.42, 0.22, 2.25 + r * 0.65);
      const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.55, 4, 8), deerBodyMat);
      body.rotation.x = Math.PI / 2;
      const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.16, 0.48, 8), deerBodyMat);
      neck.position.set(0, 0.28, 0.34);
      neck.rotation.x = 0.35;
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8), deerBodyMat);
      head.position.set(0, 0.48, 0.48);
      for (const ax of [-0.08, 0.08]) {
        const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.03, 0.32, 6), oakMat);
        ant.position.set(ax, 0.66, 0.44);
        ant.rotation.z = ax * -2.2;
        deer.add(ant);
      }
      if (r === 1) {
        const rudolph = new THREE.Mesh(new THREE.SphereGeometry(0.065, 8, 6), noseGlowMat);
        rudolph.position.set(0, 0.48, 0.66);
        rudolph.castShadow = false;
        deer.add(rudolph);
      }
      const rein = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 2.1, 5), brassMat);
      rein.rotation.x = Math.PI / 2;
      rein.position.set(0, 0.12, -0.95);
      deer.add(body, neck, head, rein);
      sleighFlyer.add(deer);
    }

    const trailMat = new THREE.MeshBasicMaterial({
      color: 0xffe08a,
      transparent: true,
      opacity: 0.45,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.northPoleSleighTrailMat = trailMat;
    const trail = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 5.5).rotateX(-Math.PI / 2), trailMat);
    trail.position.set(0, 0.18, -3.2);
    sleighFlyer.add(trail);
    this.root.add(sleighFlyer);
    this.northPoleSleighGroup = sleighFlyer;

    // 5) Monumental North Pole Vista (Aurora Borealis, Toy Workshop + Rotating Windmill, Snow Villages & Spruce Forest)
    for (const sp of [
      { r: 96, h: 32, y: 31, z: -12, rotZ: 0.07, start: Math.PI * 0.54, len: Math.PI * 0.92, phase: 0.4, violet: 0 },
      { r: 115, h: 30, y: 38, z: -18, rotZ: -0.05, start: Math.PI * 0.6, len: Math.PI * 0.8, phase: 2.6, violet: 0.82 },
    ]) {
      const aMat = this.createAuroraShaderMaterial(sp.phase, sp.violet);
      const ribbon = new THREE.Mesh(
        new THREE.CylinderGeometry(sp.r, sp.r + 5, sp.h, 48, 8, true, sp.start, sp.len),
        aMat
      );
      ribbon.position.set(0, sp.y, sp.z);
      ribbon.rotation.z = sp.rotZ;
      this.root.add(ribbon);
      this.iceAuroraShaders.push(aMat);
    }

    // Outer snow plain & frozen lake shelf below arena (y = -5.8)
    const valleyFloor = new THREE.Mesh(new THREE.PlaneGeometry(320, 320).rotateX(-Math.PI / 2), mtnSnowMat);
    valleyFloor.position.y = -5.8;
    valleyFloor.receiveShadow = true;
    this.root.add(valleyFloor);

    // Santa's Multi-Story North Pole Toy Workshop with Rotating Peppermint Windmill Sails (0, -5.8, -32)
    const workshop = new THREE.Group();
    workshop.position.set(0, -5.8, -32);
    const hall = new THREE.Mesh(new THREE.BoxGeometry(16.0, 9.2, 9.5), oakMat);
    hall.position.y = 4.6;
    const roof = new THREE.Mesh(new THREE.ConeGeometry(12.2, 5.2, 4), velvetMat);
    roof.rotation.y = Math.PI / 4;
    roof.position.y = 11.4;
    const snowRoof = new THREE.Mesh(new THREE.ConeGeometry(10.8, 4.0, 4), mtnSnowMat);
    snowRoof.rotation.y = Math.PI / 4;
    snowRoof.position.y = 12.1;
    const winGlowMat = new THREE.MeshStandardMaterial({
      color: 0xffd282,
      emissive: 0xffa834,
      emissiveIntensity: 1.38,
      roughness: 0.24,
    });
    for (const wx of [-4.4, 0, 4.4]) {
      const winFrame = new THREE.Mesh(new THREE.BoxGeometry(2.38, 2.78, 0.24), mtnSnowMat);
      winFrame.position.set(wx, 4.6, 4.76);
      const win = new THREE.Mesh(new THREE.BoxGeometry(2.04, 2.42, 0.28), winGlowMat);
      win.position.set(wx, 4.6, 4.8);
      const mullV = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.46, 0.32), oakMat);
      mullV.position.set(wx, 4.6, 4.82);
      const mullH = new THREE.Mesh(new THREE.BoxGeometry(2.08, 0.14, 0.32), oakMat);
      mullH.position.set(wx, 4.6, 4.82);
      workshop.add(winFrame, win, mullV, mullH);
    }
    // Half-timbered gingerbread fascia trim & scalloped icing eave band across Santa's Workshop front
    const eaveIcing = new THREE.Mesh(new THREE.BoxGeometry(16.5, 0.36, 9.9), mtnSnowMat);
    eaveIcing.position.y = 9.05;
    const workshopWreath = createChristmasWreath(0.95);
    workshopWreath.position.set(0, 4.6, 4.98);
    workshop.add(eaveIcing, workshopWreath);
    const chimney = new THREE.Mesh(new THREE.BoxGeometry(2.1, 6.2, 2.1), cobbleMat);
    chimney.position.set(5.2, 11.8, -1.5);
    workshop.add(hall, roof, snowRoof, chimney);

    const windmill = new THREE.Group();
    windmill.position.set(0, 8.8, 5.05);
    for (let b = 0; b < 4; b++) {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.75, 4.8, 0.16), b % 2 === 0 ? velvetMat : mtnSnowMat);
      blade.position.set(Math.cos((b * Math.PI) / 2) * 2.2, Math.sin((b * Math.PI) / 2) * 2.2, 0);
      blade.rotation.z = (b * Math.PI) / 2 + Math.PI / 2;
      windmill.add(blade);
    }
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.36, 12), brassMat);
    hub.rotation.x = Math.PI / 2;
    windmill.add(hub);
    workshop.add(windmill);
    this.northPoleWindmillFan = windmill;
    this.root.add(workshop);

    // Jagged Alpine Glacier Mountain Ring (r = 56..135m)
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2 + 0.18;
      const dist = 62 + (i % 3) * 18;
      const h = 24 + (i % 4) * 9;
      const r = 13 + (i % 3) * 4;
      const peak = new THREE.Group();
      peak.position.set(Math.cos(a) * dist, -6.2, Math.sin(a) * dist);
      const rock = new THREE.Mesh(new THREE.ConeGeometry(r, h, 7), mtnMat);
      rock.position.y = h * 0.48;
      const snowCap = new THREE.Mesh(new THREE.ConeGeometry(r * 0.56, h * 0.44, 7), mtnSnowMat);
      snowCap.position.y = h * 0.78;
      peak.add(rock, snowCap);
      this.root.add(peak);
    }

    // Perimeter Village Cottages, Lit Christmas Trees, Snowmen, Nutcrackers, Candy Posts & Garlands
    for (const sx of [-1, 1]) {
      const cottage = createGingerbreadHouse(2.2);
      cottage.position.set(sx * 19.5, -5.8, -14.5);
      cottage.rotation.y = sx < 0 ? 0.55 : -0.55;
      const tree = createChristmasTree(2.4, { lit: true, gifts: true, snowDusted: true });
      tree.position.set(sx * 15.6, -5.8, -11.5);
      const snowman = createCozySnowman(1.4, sx < 0 ? 'santa' : 'tophat');
      snowman.position.set(sx * 14.4, -5.8, 7.2);
      snowman.rotation.y = sx < 0 ? 0.6 : -0.6;
      // Corner pedestals cleanly OUTSIDE walkable (±11.5 × ±8.8) courtyard bounds
      for (const cz of [-9.4, 9.4]) {
        const ped = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.35, 1.4, 8), cobbleMat);
        ped.position.set(sx * 12.2, -0.7, cz);
        this.root.add(ped);
      }
      const guard = createNutcrackerGuard(1.1);
      guard.position.set(sx * 12.2, 0, -9.4);
      guard.rotation.y = sx < 0 ? 0.5 : -0.5;
      const post = createCandyCanePost(2.7);
      post.position.set(sx * 12.2, 0, 9.4);
      if (sx > 0) post.rotation.y = Math.PI;
      const pine = createRealisticTree('pine', 2.2);
      pine.position.set(sx * 21.0, -5.8, 5.5);
      const lampA = createFestiveStreetLamp(3.2);
      lampA.position.set(sx * 11.75, 0, -9.35);
      const lampB = createFestiveStreetLamp(3.2);
      lampB.position.set(sx * 11.75, 0, 9.35);
      this.root.add(cottage, tree, snowman, guard, post, pine, lampA, lampB);
    }

    this.root.add(
      createFairyLightStrand(new THREE.Vector3(-11.75, 3.05, -9.35), new THREE.Vector3(11.75, 3.05, -9.35), 0.72, 17, 'warm'),
      createFairyLightStrand(new THREE.Vector3(-11.75, 3.05, 9.35), new THREE.Vector3(11.75, 3.05, 9.35), 0.72, 17, 'festive')
    );

    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        this.addCelebrationPyro(sx * 12.1, 0, sz * 9.3, 1.05);
      }
    }
  }

  private updateNorthPole(hazard: HazardSnapshot | null, dt: number, time: number): void {
    const isNorthPole = hazard?.map === 'north_pole';
    const beltOffset = isNorthPole ? hazard.beltOffset : time * 2.3;
    const blizzard = isNorthPole ? hazard.blizzardActive : false;
    const sleighActive = isNorthPole ? hazard.sleighActive : false;
    const sleighX = isNorthPole ? hazard.sleighX : -18;
    const sleighZ = isNorthPole ? hazard.sleighZ : 0;

    const beltUvOffset = -((beltOffset * 0.5) % 1);
    if (this.northPoleBeltTexN) {
      this.northPoleBeltTexN.offset.x = beltUvOffset;
    }
    if (this.northPoleBeltTexS && this.northPoleBeltTexS !== this.northPoleBeltTexN) {
      this.northPoleBeltTexS.offset.x = beltUvOffset;
    }

    for (const gp of this.northPoleBeltGifts) {
      const signedTravel = (gp.isNorth ? -beltOffset : beltOffset) * 0.55;
      const span = 18.0;
      const shifted = ((((gp.baseX + 9 + signedTravel) % span) + span) % span) - 9;
      gp.group.position.set(shifted, -0.35 + Math.abs(Math.sin(time * 4 + gp.phase)) * 0.05, gp.baseZ);
      gp.group.rotation.y = Math.sin(time * 1.5 + gp.phase) * 0.25;
    }

    if (this.northPoleHearthRingMat) {
      this.northPoleHearthRingMat.color.setHex(blizzard ? 0xff9f1c : 0xffcb6b);
      this.northPoleHearthRingMat.opacity = blizzard
        ? 0.72 + Math.sin(time * 9) * 0.16
        : 0.44 + Math.sin(time * 3.5) * 0.08;
    }
    if (this.northPoleHearthGlowMat) {
      this.northPoleHearthGlowMat.emissiveIntensity = blizzard
        ? 1.48 + Math.sin(time * 10) * 0.12
        : 1.24 + Math.sin(time * 5) * 0.12;
    }

    if (this.northPoleSleighGroup) {
      this.northPoleSleighGroup.visible = sleighActive;
      if (sleighActive) {
        this.northPoleSleighGroup.position.set(sleighX, 6.8 + Math.sin(time * 3.2) * 0.25, sleighZ);
        this.northPoleSleighGroup.rotation.z = Math.sin(time * 2.8) * 0.06;
      }
      if (this.northPoleSleighTrailMat) {
        this.northPoleSleighTrailMat.opacity = 0.35 + 0.2 * Math.sin(time * 12);
      }
    }

    if (this.northPoleWindmillFan) {
      this.northPoleWindmillFan.rotation.z += dt * (blizzard ? 1.8 : 0.7);
    }

    for (const aurora of this.iceAuroraShaders) {
      aurora.uniforms.uTime.value = time;
    }
  }

  private buildStudio(): void {
    const ditherTex = getStudioTexture('ditherNoise');
    const spotTex = getStudioTexture('spotFalloff');

    const studioFloorMat = makePbrMaterial('reinforcedConcrete', {
      color: 0x22293d,
      roughness: 0.42,
      metalness: 0.24,
      repeatX: 4,
      repeatY: 3,
    });
    if (ditherTex) {
      studioFloorMat.bumpMap = ditherTex;
      studioFloorMat.bumpScale = 0.012;
    }

    const trimSteelMat = makePbrMaterial('rivetedNavalSteel', {
      color: 0x334155,
      roughness: 0.34,
      metalness: 0.78,
    });
    const goldMat = makePbrMaterial('brushedGoldMetal', {
      color: 0xfbbf24,
      roughness: 0.26,
      metalness: 0.85,
    });
    const blockSlateMat = makePbrMaterial('brushedSciFiCarbon', {
      color: 0x2d374e,
      roughness: 0.46,
      metalness: 0.22,
    });

    // 1) Curved Studio Cyclorama Backdrop from pack_02_studio_stage/stage_backdrop_plane.glb
    const cyclorama = createStudioCycloramaBackdrop({
      widthScale: 0.32,
      depthScale: 0.34,
      heightScale: 0.32,
      colorHex: 0x1a243d,
      emissiveHex: 0x0b1224,
      opacity: 0.94,
    });
    cyclorama.position.set(0, -4.6, -4.5);
    this.root.add(cyclorama);

    // 2) Main Studio Stage Deck: 22 x 1.4 x 16, top y = 0
    const mainDeck = new THREE.Mesh(getStudioPrimitiveGeometry('prim_box'), studioFloorMat);
    mainDeck.scale.set(22.0, 1.4, 16.0);
    mainDeck.position.set(0, -0.7, 0);
    mainDeck.receiveShadow = true;
    mainDeck.castShadow = true;
    this.root.add(mainDeck);
    this.floorMeshes.push(mainDeck);

    // Polished metallic studio deck perimeter frame
    for (const [w, d, x, z] of [
      [22.36, 0.22, 0, -8.06],
      [22.36, 0.22, 0, 8.06],
      [0.22, 16.3, -11.06, 0],
      [0.22, 16.3, 11.06, 0],
    ] as const) {
      const rail = new THREE.Mesh(getStudioPrimitiveGeometry('prim_box'), goldMat);
      rail.scale.set(w, 0.26, d);
      rail.position.set(x, -0.06, z);
      rail.receiveShadow = true;
      this.root.add(rail);
    }

    // Center soft spotlight floor pool + Flash Hazard ring
    const centerPool = createStudioSpotPool(4.7, 0x38bdf8, 0.34);
    centerPool.position.set(0, 0.008, 0);
    this.studioCenterPoolMat = centerPool.material as THREE.MeshBasicMaterial;
    this.root.add(centerPool);

    const flashDiscMat = new THREE.MeshBasicMaterial({
      color: 0xfef08a,
      map: spotTex ?? null,
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    this.studioWarningDiscMat = flashDiscMat;
    const flashDisc = new THREE.Mesh(new THREE.CircleGeometry(4.6, 40).rotateX(-Math.PI / 2), flashDiscMat);
    flashDisc.position.set(0, 0.012, 0);
    this.root.add(flashDisc);

    const flashRingMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.studioFlashRingMat = flashRingMat;
    const flashRing = new THREE.Mesh(
      new THREE.RingGeometry(4.35, 4.65, 48).rotateX(-Math.PI / 2),
      flashRingMat
    );
    flashRing.position.set(0, 0.015, 0);
    this.root.add(flashRing);

    // 3) Playable Studio Pedestal Blocks (using pack_03 prim_box.glb + glowing studio edge trims)
    const blockSpecs = [
      { x: 0, y: 0.575, z: -5.6, sx: 6.8, sy: 1.15, sz: 2.6, topY: 1.15, rimCol: 0xfbbf24 },
      { x: -6.8, y: 0.375, z: -3.8, sx: 3.6, sy: 0.75, sz: 3.6, topY: 0.75, rimCol: 0x38bdf8 },
      { x: 6.8, y: 0.375, z: -3.8, sx: 3.6, sy: 0.75, sz: 3.6, topY: 0.75, rimCol: 0x38bdf8 },
      { x: -5.4, y: 0.225, z: 4.2, sx: 2.8, sy: 0.45, sz: 2.4, topY: 0.45, rimCol: 0x38bdf8 },
      { x: 5.4, y: 0.225, z: 4.2, sx: 2.8, sy: 0.45, sz: 2.4, topY: 0.45, rimCol: 0x38bdf8 },
    ];
    for (const b of blockSpecs) {
      const ped = new THREE.Mesh(getStudioPrimitiveGeometry('prim_box'), blockSlateMat);
      ped.scale.set(b.sx, b.sy, b.sz);
      ped.position.set(b.x, b.y, b.z);
      ped.castShadow = true;
      ped.receiveShadow = true;
      this.root.add(ped);
      this.floorMeshes.push(ped);
      this.addContactAoPad(b.x, 0, b.z, b.sx + 0.9, b.sz + 0.9);

      const trim = new THREE.Mesh(
        getStudioPrimitiveGeometry('prim_box'),
        new THREE.MeshStandardMaterial({
          color: b.rimCol,
          emissive: b.rimCol,
          emissiveIntensity: 0.55,
          roughness: 0.25,
        })
      );
      trim.scale.set(b.sx + 0.08, 0.07, b.sz + 0.08);
      trim.position.set(b.x, b.topY - 0.04, b.z);
      this.root.add(trim);
    }

    // 4) Flanking Decorative StudioShowcase Blocks (inspired by pack_02 prop_blocks, clean & no external logos!)
    for (const sx of [-1, 1]) {
      const decoPed = new THREE.Mesh(getStudioPrimitiveGeometry('prim_box'), blockSlateMat);
      decoPed.scale.set(2.4, 2.2, 2.4);
      decoPed.position.set(sx * 13.6, -0.4, -7.2);
      decoPed.rotation.y = sx * 0.25;
      decoPed.rotation.z = sx * 0.04;
      decoPed.castShadow = true;
      this.root.add(decoPed);

      const orbMat = new THREE.MeshStandardMaterial({
        color: 0xe0f2fe,
        emissive: sx < 0 ? 0x38bdf8 : 0xfbbf24,
        emissiveIntensity: 1.1,
        roughness: 0.2,
      });
      this.studioDiffuserMats.push(orbMat);
      const orb = new THREE.Mesh(getStudioPrimitiveGeometry('shader_geosphere'), orbMat);
      orb.scale.setScalar(0.75);
      orb.position.set(sx * 13.6, 1.55, -7.2);
      this.root.add(orb);
    }

    // 5) Overhead Studio Truss Rig + Softbox Bevel Capsules + Spotlights + FLUFFY BRAWL STUDIO Sign
    const trussHeight = 7.4;
    for (const sx of [-1, 1]) {
      const pillar = new THREE.Mesh(getStudioPrimitiveGeometry('shader_capsule_bevel'), trimSteelMat);
      pillar.scale.set(0.24, 2.1, 0.24);
      pillar.position.set(sx * 11.6, 3.6, -7.8);
      pillar.castShadow = true;
      this.root.add(pillar);

      const cornerHub = new THREE.Mesh(getStudioPrimitiveGeometry('prim_icosahedron'), goldMat);
      cornerHub.scale.setScalar(0.34);
      cornerHub.position.set(sx * 11.6, trussHeight, -7.8);
      this.root.add(cornerHub);
    }
    const topCross = new THREE.Mesh(getStudioPrimitiveGeometry('shader_capsule_bevel'), trimSteelMat);
    topCross.rotation.z = Math.PI / 2;
    topCross.scale.set(0.22, 6.2, 0.22);
    topCross.position.set(0, trussHeight, -7.8);
    this.root.add(topCross);

    const marquee = createFluffyStudioMarqueeSign('FLUFFY BRAWL', 'PHIM TRƯỜNG STUDIO');
    marquee.position.set(0, 5.4, -7.9);
    this.root.add(marquee);

    // 4 Overhead Studio Spotlight Cans + Volumetric Light Beams
    const spotConeGeo = new THREE.CylinderGeometry(0.18, 2.6, 9.6, 20, 1, true);
    spotConeGeo.translate(0, -4.8, 0);
    const spotConfigs = [
      { x: -7.5, z: -7.6, rz: -0.35, color: 0x38bdf8, phase: 0.0 },
      { x: -2.6, z: -7.6, rz: -0.14, color: 0xfef08a, phase: 1.5 },
      { x: 2.6, z: -7.6, rz: 0.14, color: 0xfef08a, phase: 3.1 },
      { x: 7.5, z: -7.6, rz: 0.35, color: 0x38bdf8, phase: 4.6 },
    ];
    for (const sc of spotConfigs) {
      const sg = new THREE.Group();
      sg.position.set(sc.x, trussHeight - 0.15, sc.z);
      sg.rotation.z = sc.rz;
      sg.rotation.x = 0.42;

      const can = new THREE.Mesh(getStudioPrimitiveGeometry('prim_cylinder'), trimSteelMat);
      can.scale.set(0.55, 0.45, 0.55);
      sg.add(can);

      const lensMat = new THREE.MeshStandardMaterial({
        color: sc.color,
        emissive: sc.color,
        emissiveIntensity: 1.35,
        roughness: 0.15,
      });
      this.studioDiffuserMats.push(lensMat);
      const lens = new THREE.Mesh(getStudioPrimitiveGeometry('shader_geosphere'), lensMat);
      lens.scale.set(0.24, 0.14, 0.24);
      lens.position.y = -0.36;
      sg.add(lens);

      const beamMat = new THREE.MeshBasicMaterial({
        color: sc.color,
        map: spotTex ?? null,
        transparent: true,
        opacity: 0.12,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const beam = new THREE.Mesh(spotConeGeo, beamMat);
      beam.position.y = -0.3;
      sg.add(beam);

      this.root.add(sg);
      this.studioSpotBeams.push({ group: sg, baseRotZ: sc.rz, phase: sc.phase });
    }

    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        this.addCelebrationPyro(sx * 11.4, 0, sz * 8.4, 1.05);
      }
    }
  }

  private updateStudio(hazard: HazardSnapshot | null, _dt: number, time: number): void {
    const isStudio = hazard?.map === 'studio';
    const phase = isStudio ? hazard.phase : 'calm';
    const flashPulse = isStudio ? hazard.flashPulse : 0;

    for (const sb of this.studioSpotBeams) {
      const sweepSpeed = phase === 'warning' ? 3.2 : 1.1;
      sb.group.rotation.z = sb.baseRotZ + Math.sin(time * sweepSpeed + sb.phase) * 0.22;
      sb.group.rotation.x = 0.42 + Math.cos(time * 0.8 + sb.phase) * 0.08;
    }

    if (this.studioFlashRingMat) {
      if (phase === 'flash') {
        this.studioFlashRingMat.color.setHex(0xffffff);
        this.studioFlashRingMat.opacity = 0.92;
      } else if (phase === 'warning') {
        this.studioFlashRingMat.color.setHex(0xfbbf24);
        this.studioFlashRingMat.opacity = 0.55 + Math.abs(Math.sin(time * 14)) * 0.4;
      } else {
        this.studioFlashRingMat.color.setHex(0x38bdf8);
        this.studioFlashRingMat.opacity = 0.42 + Math.sin(time * 2.8) * 0.1;
      }
    }

    if (this.studioWarningDiscMat) {
      if (phase === 'flash') {
        this.studioWarningDiscMat.color.setHex(0xe0f2fe);
        this.studioWarningDiscMat.opacity = 0.55 * flashPulse;
      } else if (phase === 'warning') {
        this.studioWarningDiscMat.color.setHex(0xfbbf24);
        this.studioWarningDiscMat.opacity = 0.14 + Math.abs(Math.sin(time * 14)) * 0.22;
      } else {
        this.studioWarningDiscMat.opacity = 0.0;
      }
    }

    if (this.studioCenterPoolMat) {
      this.studioCenterPoolMat.opacity = phase === 'flash' ? 0.58 : 0.32 + Math.sin(time * 2.4) * 0.05;
    }

    for (const dm of this.studioDiffuserMats) {
      dm.emissiveIntensity =
        phase === 'flash'
          ? 2.2
          : phase === 'warning'
          ? 1.3 + Math.sin(time * 16) * 0.5
          : 1.1;
    }
  }

  private createMapPropVisual(p: MapPropSnapshot): MapPropVisual {
    if (p.kind === 'jump_pad') {
      const built = createDetailedJumpPad();
      this.addContactAoPad(0, 0, 0, 2.2, 2.2, built.group, true);
      return {
        id: p.id,
        kind: p.kind,
        group: built.group,
        springMesh: built.springMesh,
        capMesh: built.capMesh,
        ringMesh: built.ringMesh,
        glowMat: built.glowMat,
      };
    }

    if (p.kind === 'hazard_button') {
      const built = createDetailedHazardButton();
      this.addContactAoPad(0, 0, 0, 1.7, 1.7, built.group, true);
      return {
        id: p.id,
        kind: p.kind,
        group: built.group,
        capMesh: built.capMesh,
        ringMesh: built.ringMesh,
        glowMat: built.glowMat,
      };
    }

    if (p.kind === 'anchor_pillar') {
      const built = createDetailedAnchorPillar();
      this.addContactAoPad(0, 0, 0, 2.1, 2.1, built.group, true);
      return {
        id: p.id,
        kind: p.kind,
        group: built.group,
        ringMesh: built.ringMesh,
        glowMat: built.glowMat,
      };
    }

    const built = createDetailedDeckCannon();
    this.addContactAoPad(0, 0, 0, 2.0, 2.0, built.group, true);
    return {
      id: p.id,
      kind: p.kind,
      group: built.group,
      barrelMesh: built.barrelMesh,
      sparkMesh: built.sparkMesh,
    };
  }
}
