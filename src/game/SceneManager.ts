import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type {
  AccessoryId,
  AnimalId,
  FighterSnapshot,
  GameEvent,
  GameSnapshot,
  GraphicsQuality,
  HazardSnapshot,
  MapId,
  PlayerInput,
} from '../../shared/types';
import { AnimalMeshFactory, type AnimalRig } from './AnimalMeshFactory';
import { ArenaRenderer } from './ArenaRenderer';
import { CustomModelLoader } from './CustomModelLoader';
import { VfxManager } from './VfxManager';
import {
  WeaponMeshFactory,
  disposeHierarchy,
  type WeaponVisual,
} from './WeaponMeshFactory';

type SceneMode = 'menu' | 'match' | 'podium';

interface FighterInterp {
  pos: THREE.Vector3;
  facing: number;
  lastDustAt: number;
}

interface PodiumEntry {
  rig: AnimalRig;
  rank: number;
}

function shortestAngleDiff(from: number, to: number): number {
  let diff = (to - from) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

export class SceneManager {
  private readonly container: HTMLElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly envRenderTarget: THREE.WebGLRenderTarget;
  private readonly envMapTex: THREE.Texture;
  private graphicsQuality: GraphicsQuality = 'high';

  private readonly sunLight: THREE.DirectionalLight;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly rimLight: THREE.DirectionalLight;
  private readonly fillLight: THREE.DirectionalLight;
  private readonly skyUniforms: {
    topColor: { value: THREE.Color };
    bottomColor: { value: THREE.Color };
  };
  private readonly skyDome: THREE.Mesh;

  private readonly animalFactory = new AnimalMeshFactory();
  private readonly weaponFactory = new WeaponMeshFactory();
  private readonly arenaRenderer = new ArenaRenderer();
  private readonly vfx = new VfxManager();
  private readonly customModels = new CustomModelLoader();

  private mode: SceneMode = 'menu';
  private elapsedTime = 0;

  // Menu diorama & turntable drag state
  private readonly menuGroup = new THREE.Group();
  private menuTurntable: THREE.Group | null = null;
  private menuClouds: THREE.Group[] = [];
  private menuMotes: THREE.Points | null = null;
  private menuRig: AnimalRig | null = null;
  private menuAnimalId: AnimalId = 'corgi';
  private menuAccessoryId: AccessoryId = 'none';
  private menuCelebrateTimer = 0;
  private menuTurntableAngle = -0.2;
  private menuTargetAngle: number | null = null;
  private menuPopScale = 1;
  private menuDragging = false;
  private menuDragPointerId = -1;
  private menuLastPointerX = 0;
  private menuDragVel = 0;
  private menuAutoSpinPause = 0;

  // Match state
  private readonly matchGroup = new THREE.Group();
  private readonly fighterRigs = new Map<string, AnimalRig>();
  private readonly fighterInterp = new Map<string, FighterInterp>();
  private readonly weaponVisuals = new Map<string, WeaponVisual>();
  private latestHazard: HazardSnapshot | null = null;
  private lastSnapshotRef: GameSnapshot | null = null;
  private snapshotAge = 0;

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
  private localPredComboStep: 0 | 1 | 2 | 3 = 0;
  private localPredComboWindow = 0;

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

  private disposed = false;

  private readonly onPointerDown = (e: PointerEvent): void => {
    if (this.mode !== 'menu' || e.button !== 0) return;
    this.menuDragging = true;
    this.menuDragPointerId = e.pointerId;
    this.menuLastPointerX = e.clientX;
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
    if (!this.menuDragging || e.pointerId !== this.menuDragPointerId || this.mode !== 'menu') {
      return;
    }
    const dx = e.clientX - this.menuLastPointerX;
    this.menuLastPointerX = e.clientX;
    const deltaAngle = dx * 0.011;
    this.menuTurntableAngle += deltaAngle;
    this.menuDragVel = THREE.MathUtils.clamp(deltaAngle * 42, -10, 10);
    this.menuAutoSpinPause = 1.1;
  };

  private readonly onPointerUp = (e: PointerEvent): void => {
    if (!this.menuDragging || e.pointerId !== this.menuDragPointerId) return;
    this.menuDragging = false;
    this.menuDragPointerId = -1;
    this.renderer.domElement.style.cursor = this.mode === 'menu' ? 'grab' : '';
    try {
      if (this.renderer.domElement.hasPointerCapture(e.pointerId)) {
        this.renderer.domElement.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore release errors
    }
  };

  constructor(container: HTMLElement) {
    this.container = container;

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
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

    // Bright gradient sky dome
    this.skyUniforms = {
      topColor: { value: new THREE.Color(0x4eb8ff) },
      bottomColor: { value: new THREE.Color(0xe3f7ff) },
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
        varying vec3 vWorldPosition;
        void main() {
          float h = normalize(vWorldPosition + vec3(0.0, 20.0, 0.0)).y;
          float t = clamp(h * 1.15, 0.0, 1.0);
          gl_FragColor = vec4(mix(bottomColor, topColor, pow(t, 0.72)), 1.0);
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
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 1;
    this.sunLight.shadow.camera.far = 65;
    this.sunLight.shadow.camera.left = -16;
    this.sunLight.shadow.camera.right = 16;
    this.sunLight.shadow.camera.top = 16;
    this.sunLight.shadow.camera.bottom = -16;
    this.sunLight.shadow.bias = -0.0004;
    this.sunLight.shadow.normalBias = 0.025;
    this.scene.add(this.sunLight);

    this.rimLight = new THREE.DirectionalLight(0xffe2c6, 1.16);
    this.rimLight.position.set(-10, 8.5, -11);
    this.scene.add(this.rimLight);

    this.fillLight = new THREE.DirectionalLight(0xdbeeff, 0.44);
    this.fillLight.position.set(-12, 4.5, 10);
    this.scene.add(this.fillLight);

    // Root mode containers
    this.matchGroup.add(this.arenaRenderer.root);
    this.scene.add(this.menuGroup, this.matchGroup, this.podiumGroup, this.vfx.root);

    const canvas = this.renderer.domElement;
    canvas.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerUp);

    void this.customModels.initFromManifest().then(() => {
      if (!this.disposed && this.menuRig && this.customModels.hasCustomModel(this.menuRig.animal)) {
        this.animalFactory.applyCustomModel(this.menuRig, this.customModels);
      }
    });

    this.resize();
  }

  public setGraphicsQuality(quality: GraphicsQuality): void {
    this.graphicsQuality = quality;
    if (quality === 'high') {
      const cap = this.mode === 'match' ? 1.25 : 1.5;
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, cap));
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.needsUpdate = true;
      this.sunLight.castShadow = true;
      this.scene.environment = this.envMapTex;
    } else {
      this.renderer.setPixelRatio(1);
      this.renderer.shadowMap.enabled = false;
      this.sunLight.castShadow = false;
      this.scene.environment = null;
    }
    this.resize();
  }

  public getGraphicsQuality(): GraphicsQuality {
    return this.graphicsQuality;
  }

  public setModeMenu(animal: AnimalId, accessory?: AccessoryId): void {
    this.clearMatchState();
    this.clearPodiumState();
    this.vfx.clear();

    this.mode = 'menu';
    this.menuGroup.visible = true;
    this.matchGroup.visible = false;
    this.podiumGroup.visible = false;
    this.renderer.domElement.style.cursor = 'grab';
    if (this.graphicsQuality === 'high') {
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
      this.resize();
    }

    if (accessory !== undefined) {
      this.menuAccessoryId = accessory;
    }

    this.applyLightingForMode('menu');
    this.applySkyPalette(0x52c2ff, 0xe8f9ff, 0x9ce3ff, 38, 98);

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

    this.setMenuAnimal(animal, false, this.menuAccessoryId);
    this.menuCelebrateTimer = 0;
    this.menuTargetAngle = null;
    this.menuPopScale = 1;
    if (this.menuRig) {
      this.menuRig.root.scale.setScalar(1);
    }
    this.snapMenuCamera();
  }

  public setMenuAnimal(animal: AnimalId, celebrate = false, accessory?: AccessoryId): void {
    if (accessory !== undefined) {
      this.menuAccessoryId = accessory;
    }

    const changed = !this.menuRig || this.menuAnimalId !== animal;
    this.menuAnimalId = animal;

    if (changed) {
      if (this.menuRig && this.menuTurntable) {
        this.menuTurntable.remove(this.menuRig.root);
        this.animalFactory.disposeRig(this.menuRig);
        this.menuRig = null;
      }
      const rig = this.animalFactory.createRig(
        'menu-preview',
        animal,
        '',
        '#ffd13b',
        false,
        this.menuAccessoryId,
        this.customModels
      );
      rig.root.position.set(0, 0.55, 0);
      this.menuTurntable?.add(rig.root);
      this.menuRig = rig;
      this.menuPopScale = 0.72;
      if (!this.menuDragging) {
        this.menuTargetAngle = -0.2;
        this.menuDragVel = 0;
        this.menuAutoSpinPause = 2.6;
      }
    } else if (this.menuRig) {
      this.animalFactory.setRigAccessory(this.menuRig, this.menuAccessoryId);
    }

    if (celebrate) {
      this.menuCelebrateTimer = 1.15;
      if (!this.menuDragging) {
        this.menuTargetAngle = -0.2;
        this.menuDragVel = 0;
        this.menuAutoSpinPause = Math.max(this.menuAutoSpinPause, 2.6);
      }
    } else if (changed) {
      this.menuCelebrateTimer = 0;
    }
  }

  public setMenuAccessory(accessory: AccessoryId): void {
    const changed = this.menuAccessoryId !== accessory;
    this.menuAccessoryId = accessory;
    if (this.menuRig) {
      this.animalFactory.setRigAccessory(this.menuRig, accessory);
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

  public async loadCustomAnimalGlb(animal: AnimalId, file: File): Promise<boolean> {
    const ok = await this.customModels.loadFromFile(animal, file);
    if (!ok || this.disposed) return false;
    this.refreshAnimalRigs(animal);
    if (this.mode === 'menu' && this.menuAnimalId === animal) {
      this.menuPopScale = 0.76;
      this.menuCelebrateTimer = 0.65;
    }
    return true;
  }

  public clearCustomAnimalGlb(animal: AnimalId): void {
    this.customModels.clearCustomModel(animal);
    this.refreshAnimalRigs(animal);
    if (this.mode === 'menu' && this.menuAnimalId === animal) {
      this.menuPopScale = 0.84;
    }
  }

  public hasCustomAnimalGlb(animal: AnimalId): boolean {
    return this.customModels.hasCustomModel(animal);
  }

  public setModeMatch(map: MapId): void {
    this.clearMenuState();
    this.clearPodiumState();
    this.clearMatchState();
    this.vfx.clear();

    this.mode = 'match';
    this.menuGroup.visible = false;
    this.matchGroup.visible = true;
    this.podiumGroup.visible = false;
    this.menuDragging = false;
    this.renderer.domElement.style.cursor = '';

    if (this.graphicsQuality === 'high') {
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.25));
      this.resize();
    }

    if (this.camera.fov !== 45) {
      this.camera.fov = 45;
      this.camera.updateProjectionMatrix();
    }

    this.applyLightingForMode('match');
    this.arenaRenderer.loadMap(map);
    if (map === 'iceberg') {
      this.applySkyPalette(0x3b86d1, 0xdff6ff, 0xc9eeff, 50, 170);
    } else if (map === 'skywing') {
      this.applySkyPalette(0x267be0, 0xffe9cc, 0xd4ecff, 58, 195);
    } else {
      this.applySkyPalette(0x2b8be6, 0xdcf4ff, 0xb9e6fa, 52, 165);
    }

    this.camBasePos.set(0, 14.5, 22.0);
    this.camTargetPos.copy(this.camBasePos);
    this.camCurrentLook.set(0, 0.4, 0);
    this.camTargetLook.copy(this.camCurrentLook);
    this.camera.position.copy(this.camBasePos);
    this.camera.lookAt(this.camCurrentLook);
  }

  public setModePodium(snapshot: GameSnapshot): void {
    this.clearMenuState();
    this.clearMatchState();
    this.clearPodiumState();
    this.vfx.clear();

    this.mode = 'podium';
    this.menuGroup.visible = false;
    this.matchGroup.visible = false;
    this.podiumGroup.visible = true;
    this.menuDragging = false;
    this.renderer.domElement.style.cursor = '';

    if (this.graphicsQuality === 'high') {
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
      this.resize();
    }

    if (this.camera.fov !== 45) {
      this.camera.fov = 45;
      this.camera.updateProjectionMatrix();
    }

    this.applyLightingForMode('podium');
    this.applySkyPalette(0x62b6ff, 0xfff1d6, 0xbce6ff, 38, 98);
    this.buildPodiumStage(snapshot);
    this.vfx.setConfettiActive(true, new THREE.Vector3(0, 6.4, 0));
    this.snapPodiumCamera();
  }

  public updateMatch(
    snapshot: GameSnapshot,
    dt: number,
    localPlayerId?: string | null,
    localInput?: PlayerInput | null
  ): void {
    if (this.mode !== 'match') return;

    this.latestHazard = snapshot.hazard;
    const isNewSnapshot = snapshot !== this.lastSnapshotRef;
    if (isNewSnapshot) {
      this.lastSnapshotRef = snapshot;
      this.snapshotAge = 0;
    } else {
      this.snapshotAge = Math.min(0.12, this.snapshotAge + dt);
    }
    const lead = Math.min(this.snapshotAge, 0.055);

    const frozenByHitstop = this.hitstopTimer > 0;
    if (!frozenByHitstop) {
      this.arenaRenderer.update(snapshot.hazard, dt, this.elapsedTime);
    }

    if (this.localPredTimer > 0 && !frozenByHitstop) {
      this.localPredTimer = Math.max(0, this.localPredTimer - dt);
      if (this.localPredTimer === 0) {
        this.localPredAction = null;
      }
    }
    if (this.localPredComboWindow > 0 && !frozenByHitstop) {
      this.localPredComboWindow = Math.max(0, this.localPredComboWindow - dt);
    }

    let maxScore = 0;
    for (const f of snapshot.fighters) {
      if (f.score > maxScore) maxScore = f.score;
    }

    const heldBombUrgencyByFighter = new Map<string, number>();
    for (const w of snapshot.weapons) {
      if (w.holderId && w.type === 'bomb' && w.maxFuse > 0) {
        const urgency = 1 - Math.max(0, Math.min(1, w.fuseTimer / w.maxFuse));
        heldBombUrgencyByFighter.set(w.holderId, urgency);
      }
    }

    const activeFighterIds = new Set<string>();
    const alivePoints: THREE.Vector3[] = [];
    let localPos: THREE.Vector3 | null = null;

    for (const f of snapshot.fighters) {
      activeFighterIds.add(f.id);

      let rig = this.fighterRigs.get(f.id);
      if (!rig || rig.animal !== f.animal) {
        if (rig) {
          this.matchGroup.remove(rig.root);
          this.animalFactory.disposeRig(rig);
        }
        rig = this.animalFactory.createRig(
          f.id,
          f.animal,
          f.name,
          f.color,
          true,
          f.accessory ?? 'none',
          this.customModels
        );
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
        f.alive &&
        f.action !== 'ko' &&
        !f.grabbedById &&
        snapshot.phase === 'playing';

      let rigSnapshot = f;

      let interp = this.fighterInterp.get(f.id);
      const isNewInterp = !interp;
      if (!interp) {
        interp = {
          pos: new THREE.Vector3(predX, predY, predZ),
          facing: f.facing,
          lastDustAt: 0,
        };
        this.fighterInterp.set(f.id, interp);
      } else if (!frozenByHitstop) {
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

          // Instant facing steering
          if (hasMove && f.action !== 'dropkick' && f.action !== 'headbutt') {
            const targetFacing = Math.atan2(mx, mz);
            interp.facing += shortestAngleDiff(interp.facing, targetFacing) * (1 - Math.exp(-26 * dt));
          } else {
            interp.facing += shortestAngleDiff(interp.facing, f.facing) * (1 - Math.exp(-18 * dt));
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
          const isIceberg = snapshot.map === 'iceberg';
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
              const maxMoveSpeed = 7.4 * sprintMult * powerMult * carryMult;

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
            localInput.sprint && f.stamina > 2 && f.action !== 'carrying' ? 1.38 : 1.0;
          const animSpeed = 7.4 * animSprint * powerMult * carryMult;

          // Instant action pose prediction on rising edges
          const punchRising = Boolean(localInput.punch && !this.prevPredInput?.punch);
          const headbuttRising = Boolean(localInput.headbutt && !this.prevPredInput?.headbutt);
          const dropkickRising = Boolean(localInput.dropkick && !this.prevPredInput?.dropkick);
          const jumpRising = Boolean(localInput.jump && !this.prevPredInput?.jump);

          if (this.localPredTimer <= 0) {
            if (dropkickRising) {
              this.localPredAction = 'dropkick';
              this.localPredTimer = 0.32;
              this.localPredComboStep = 0;
              this.localPredComboWindow = 0;
            } else if (headbuttRising) {
              this.localPredAction = 'headbutt';
              this.localPredTimer = 0.32;
              this.localPredComboStep = 0;
              this.localPredComboWindow = 0;
            } else if (punchRising) {
              if (f.action === 'carrying' || f.weaponType === 'bomb') {
                this.localPredHand = 'right';
                this.localPredAction = 'punch';
                this.localPredTimer = 0.22;
                this.localPredComboStep = 0;
                this.localPredComboWindow = 0;
              } else if (!f.weaponType) {
                this.localPredComboStep = (
                  this.localPredComboWindow > 0 && this.localPredComboStep < 3
                    ? this.localPredComboStep + 1
                    : 1
                ) as 1 | 2 | 3;
                this.localPredComboWindow = this.localPredComboStep === 3 ? 0 : 0.9;
                this.localPredHand = this.localPredComboStep === 1 ? 'left' : 'right';
                this.localPredAction = 'punch';
                this.localPredTimer = this.localPredComboStep === 3 ? 0.34 : 0.26;
              } else {
                this.localPredComboStep = 0;
                this.localPredComboWindow = 0;
                this.localPredHand = 'right';
                this.localPredAction = 'punch';
                this.localPredTimer =
                  f.weaponType === 'mallet' ? 0.34 : f.weaponType === 'bat' ? 0.3 : 0.28;
              }
            } else if (jumpRising && f.grounded) {
              this.localPredAction = 'jump';
              this.localPredTimer = 0.24;
            }
          }

          if (
            this.localPredTimer > 0 &&
            this.localPredAction &&
            (f.action === 'idle' ||
              f.action === 'run' ||
              (f.action === 'carrying' && this.localPredAction === 'punch'))
          ) {
            rigSnapshot = {
              ...f,
              action: this.localPredAction,
              actionTimer: this.localPredTimer,
              punchHand: this.localPredHand,
            };
          } else if (hasMove && f.grounded && f.action === 'idle') {
            rigSnapshot = {
              ...f,
              action: 'run',
              vx: mx * animSpeed,
              vz: mz * animSpeed,
            };
          }

          this.prevPredInput = { ...localInput };
        } else {
          if (isLocal && !localInput) {
            this.prevPredInput = null;
            this.pendingPredInputs.length = 0;
          }
          const dx = predX - interp.pos.x;
          const dy = predY - interp.pos.y;
          const dz = predZ - interp.pos.z;
          const distSq = dx * dx + dy * dy + dz * dz;
          if (distSq > 25) {
            interp.pos.set(predX, predY, predZ);
            interp.facing = f.facing;
          } else {
            const blendRate = isLocal ? 22 : 18;
            const alpha = 1 - Math.exp(-blendRate * dt);
            interp.pos.x += dx * alpha;
            interp.pos.y += dy * alpha;
            interp.pos.z += dz * alpha;
            interp.facing += shortestAngleDiff(interp.facing, f.facing) * alpha;
          }
        }
      }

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

    const activeWeaponIds = new Set<string>();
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

    this.updateMatchCamera(alivePoints, localPos, dt);
  }

  public handleEvents(events: GameEvent[]): void {
    if (!events || events.length === 0 || this.mode !== 'match') return;
    this.vfx.handleEvents(events);

    for (const ev of events) {
      const intensity = ev.intensity ?? 1;
      const isFinisher = intensity >= 1.5;

      if (ev.type === 'explosion') {
        this.shakeIntensity = Math.min(0.85, Math.max(this.shakeIntensity, 0.52 * intensity));
        this.hitstopTimer = Math.max(this.hitstopTimer, isFinisher ? 0.065 : 0.038);
      } else if (ev.type === 'ko') {
        this.shakeIntensity = Math.min(0.7, Math.max(this.shakeIntensity, isFinisher ? 0.52 : 0.3));
        this.hitstopTimer = Math.max(this.hitstopTimer, isFinisher ? 0.065 : 0.036);
      } else if (ev.type === 'splash' || ev.type === 'fallout') {
        if (isFinisher) {
          this.shakeIntensity = Math.min(0.72, Math.max(this.shakeIntensity, 0.48));
          this.hitstopTimer = Math.max(this.hitstopTimer, 0.065);
        }
      } else if (ev.type === 'hit') {
        const isHeavyWeapon =
          ev.weaponType === 'pan' || ev.weaponType === 'mallet' || ev.weaponType === 'bat';
        const isHaymaker = ev.text === 'MEGA POW!';
        const boost = isFinisher ? 0.48 : isHeavyWeapon || isHaymaker ? 0.24 : 0.12;
        this.shakeIntensity = Math.min(0.75, Math.max(this.shakeIntensity, boost * intensity));

        if (isFinisher) {
          this.hitstopTimer = Math.max(this.hitstopTimer, 0.065);
        } else if (isHaymaker) {
          this.hitstopTimer = Math.max(this.hitstopTimer, 0.044);
        } else if (isHeavyWeapon && ev.text !== 'BOING!') {
          this.hitstopTimer = Math.max(this.hitstopTimer, 0.036);
        }

        if (isHeavyWeapon || isHaymaker) {
          const actor = ev.actorId ? this.fighterInterp.get(ev.actorId) : undefined;
          const arcX = actor ? actor.pos.x : ev.x;
          const arcY = actor ? actor.pos.y : ev.y;
          const arcZ = actor ? actor.pos.z : ev.z;
          const arcYaw = actor ? actor.facing : 0;

          if (ev.weaponType === 'pan') {
            this.vfx.spawnSwingArc(arcX, arcY, arcZ, arcYaw, 0x90e0ef, 'pan');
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
          } else if (isHaymaker) {
            this.vfx.spawnSwingArc(arcX, arcY, arcZ, arcYaw, 0xff9f1c, 'haymaker');
          }
        }
      } else if (ev.type === 'headbutt') {
        this.shakeIntensity = Math.min(0.42, Math.max(this.shakeIntensity, 0.18));
      } else if (ev.type === 'roundEnd' && isFinisher) {
        this.hitstopTimer = Math.max(this.hitstopTimer, 0.065);
      }
    }
  }

  public render(dt: number): void {
    if (this.disposed) return;

    const clampedDt = Math.min(Math.max(dt, 0.001), 0.05);
    this.elapsedTime += clampedDt;
    this.skyDome.position.copy(this.camera.position);

    if (this.mode === 'menu') {
      this.renderMenu(clampedDt);
    } else if (this.mode === 'match') {
      this.renderMatch(clampedDt);
    } else if (this.mode === 'podium') {
      this.renderPodium(clampedDt);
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

    if (this.mode === 'menu') {
      this.snapMenuCamera();
    } else if (this.mode === 'podium') {
      this.snapPodiumCamera();
    }
  }

  public getCanvas(): HTMLCanvasElement {
    return this.renderer.domElement;
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    const canvas = this.renderer.domElement;
    canvas.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointercancel', this.onPointerUp);

    this.clearMenuState();
    this.clearMatchState();
    this.clearPodiumState();
    this.arenaRenderer.dispose();
    this.vfx.dispose();
    this.customModels.dispose();
    this.scene.environment = null;
    this.envRenderTarget.dispose();
    disposeHierarchy(this.skyDome);
    this.renderer.dispose();
    if (canvas.parentElement === this.container) {
      this.container.removeChild(canvas);
    }
  }

  private refreshAnimalRigs(animal: AnimalId): void {
    if (this.menuRig && this.menuRig.animal === animal) {
      this.animalFactory.applyCustomModel(this.menuRig, this.customModels);
    }
    for (const rig of this.fighterRigs.values()) {
      if (rig.animal === animal) {
        this.animalFactory.applyCustomModel(rig, this.customModels);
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
        } else if (this.menuCelebrateTimer <= 0 && this.menuAutoSpinPause <= 0) {
          this.menuTurntableAngle += dt * 0.22;
        }
      }
      const celebrateSway =
        !this.menuDragging && this.menuCelebrateTimer > 0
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
        this.menuCelebrateTimer > 0
      );
    }

    for (let i = 0; i < this.menuClouds.length; i++) {
      const c = this.menuClouds[i];
      c.position.y += Math.sin(this.elapsedTime * 1.1 + i * 1.4) * dt * 0.14;
    }

    if (this.menuMotes) {
      const pos = this.menuMotes.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        let y = pos.getY(i) + dt * 0.28;
        let x = pos.getX(i) + Math.sin(this.elapsedTime * 1.6 + i) * dt * 0.12;
        if (y > 2.35) {
          y = -0.35;
          x = (Math.random() - 0.5) * 3.6;
        }
        pos.setXY(i, x, y);
      }
      pos.needsUpdate = true;
    }
  }

  private renderMatch(dt: number): void {
    const frozen = this.hitstopTimer > 0;
    if (frozen) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
    }
    if (this.latestHazard && !frozen) {
      this.arenaRenderer.update(this.latestHazard, dt, this.elapsedTime);
    }
    this.vfx.update(frozen ? dt * 0.35 : dt);

    const camSmooth = 1 - Math.exp(-5.5 * dt);
    this.camBasePos.lerp(this.camTargetPos, camSmooth);
    this.camCurrentLook.lerp(this.camTargetLook, camSmooth);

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
  }

  private renderPodium(dt: number): void {
    this.vfx.update(dt);
    for (const entry of this.podiumEntries) {
      this.animalFactory.updatePodiumPose(entry.rig, dt, this.elapsedTime, entry.rank);
    }
    const wide = this.camera.aspect >= 1.05;
    const baseX = wide ? -0.95 : 0;
    const baseY = wide ? 2.4 : 2.1;
    this.camera.position.set(
      baseX + Math.sin(this.elapsedTime * 0.45) * 0.45,
      baseY,
      8.8
    );
    this.camera.lookAt(baseX, 1.35, 0);
  }

  private updateMatchCamera(
    alivePoints: THREE.Vector3[],
    localPos: THREE.Vector3 | null,
    _dt: number
  ): void {
    if (alivePoints.length === 0) {
      this.camTargetLook.set(0, 0.5, 0);
      this.camTargetPos.set(0, 15.0, 23.0);
      return;
    }

    const centroid = new THREE.Vector3();
    for (const p of alivePoints) {
      centroid.add(p);
    }
    centroid.divideScalar(alivePoints.length);

    if (localPos) {
      centroid.lerp(localPos, 0.25);
    }
    centroid.lerp(new THREE.Vector3(0, 0.5, 0), 0.22);

    let maxSpan = 3.5;
    for (const p of alivePoints) {
      const dx = Math.abs(p.x - centroid.x);
      const dz = Math.abs(p.z - centroid.z);
      const dy = Math.abs(p.y - centroid.y);
      maxSpan = Math.max(maxSpan, dx * 1.15, dz * 1.35, dy * 1.2);
    }

    const dist = THREE.MathUtils.clamp(13.5 + maxSpan * 1.18, 16.0, 32.0);
    this.camTargetLook.set(centroid.x, Math.max(-0.5, centroid.y + 0.35), centroid.z);
    this.camTargetPos.set(
      this.camTargetLook.x,
      this.camTargetLook.y + dist * 0.62,
      this.camTargetLook.z + dist * 0.88
    );
  }

  private buildMenuDiorama(): void {
    const turntable = new THREE.Group();
    this.menuGroup.add(turntable);
    this.menuTurntable = turntable;

    const woodMat = new THREE.MeshStandardMaterial({
      color: 0xb6703d,
      roughness: 0.72,
      metalness: 0.04,
    });
    const stoneRootMat = new THREE.MeshStandardMaterial({
      color: 0x915730,
      roughness: 0.82,
      metalness: 0.03,
    });
    const grassMat = new THREE.MeshStandardMaterial({
      color: 0x59d46c,
      roughness: 0.82,
      metalness: 0.02,
    });
    const mossRimMat = new THREE.MeshStandardMaterial({
      color: 0x6ae07b,
      roughness: 0.8,
      metalness: 0.02,
    });
    const rimMat = new THREE.MeshStandardMaterial({
      color: 0xffd24c,
      roughness: 0.42,
      metalness: 0.16,
    });
    const pebbleMat = new THREE.MeshStandardMaterial({
      color: 0xf1e7da,
      roughness: 0.76,
      metalness: 0.02,
    });

    // Sculpted layered floating storybook island base
    const woodBase = new THREE.Mesh(new THREE.CylinderGeometry(1.46, 1.16, 0.42, 32), woodMat);
    woodBase.position.y = -0.34;
    woodBase.receiveShadow = true;
    woodBase.castShadow = true;
    turntable.add(woodBase);

    const lowerRoot = new THREE.Mesh(
      new THREE.CylinderGeometry(1.13, 0.52, 0.36, 28),
      stoneRootMat
    );
    lowerRoot.position.y = -0.71;
    lowerRoot.castShadow = true;
    turntable.add(lowerRoot);

    const rootTip = new THREE.Mesh(new THREE.SphereGeometry(0.52, 20, 14), stoneRootMat);
    rootTip.scale.set(1, 0.62, 1);
    rootTip.position.y = -0.88;
    turntable.add(rootTip);

    // Top meadow lawn (top surface flush at y = 0.0)
    const grassTop = new THREE.Mesh(new THREE.CylinderGeometry(1.54, 1.5, 0.22, 36), grassMat);
    grassTop.position.y = -0.11;
    grassTop.receiveShadow = true;
    grassTop.castShadow = true;
    turntable.add(grassTop);

    // Soft pillowed moss bevel around the outer edge
    const mossBevel = new THREE.Mesh(new THREE.TorusGeometry(1.49, 0.082, 12, 36), mossRimMat);
    mossBevel.rotation.x = Math.PI / 2;
    mossBevel.position.y = -0.066;
    mossBevel.receiveShadow = true;
    turntable.add(mossBevel);

    const goldRing = new THREE.Mesh(new THREE.TorusGeometry(1.48, 0.045, 10, 36), rimMat);
    goldRing.rotation.x = Math.PI / 2;
    goldRing.position.y = -0.22;
    turntable.add(goldRing);

    // Smooth pastel stepping pebbles near the outer meadow edge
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

    // 3D multi-petal clustered daisies around the rim
    const petalMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55 });
    const centerMat = new THREE.MeshStandardMaterial({ color: 0xffca3a, roughness: 0.48 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x3eb853, roughness: 0.72 });
    const petalGeo = new THREE.SphereGeometry(0.045, 8, 6);
    const centerGeo = new THREE.SphereGeometry(0.043, 10, 8);
    const leafGeo = new THREE.SphereGeometry(0.048, 8, 6);

    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.28;
      const r = 1.2 + (i % 2) * 0.12;
      const fx = Math.cos(a) * r;
      const fz = Math.sin(a) * r;

      const daisy = new THREE.Group();
      daisy.position.set(fx, 0.022, fz);
      daisy.rotation.set(
        Math.sin(i * 1.9) * 0.06,
        i * 0.85,
        Math.cos(i * 1.4) * 0.06
      );

      for (let l = 0; l < 2; l++) {
        const leaf = new THREE.Mesh(leafGeo, leafMat);
        const la = l * 2.1 + 0.4;
        leaf.scale.set(1.55, 0.24, 0.72);
        leaf.position.set(Math.cos(la) * 0.068, -0.008, Math.sin(la) * 0.068);
        leaf.rotation.y = -la;
        daisy.add(leaf);
      }

      const petalCount = 7;
      for (let p = 0; p < petalCount; p++) {
        const pa = (p / petalCount) * Math.PI * 2;
        const petal = new THREE.Mesh(petalGeo, petalMat);
        petal.scale.set(1.52, 0.36, 0.72);
        petal.position.set(Math.cos(pa) * 0.056, 0.006, Math.sin(pa) * 0.056);
        petal.rotation.y = -pa;
        petal.rotation.z = 0.14;
        daisy.add(petal);
      }

      const pollen = new THREE.Mesh(centerGeo, centerMat);
      pollen.scale.set(1, 0.68, 1);
      pollen.position.y = 0.018;
      daisy.add(pollen);

      turntable.add(daisy);
    }

    // Cute tiny spotted storybook toadstool mushrooms tucked along the grass rim
    const stemMat = new THREE.MeshStandardMaterial({ color: 0xfff5e4, roughness: 0.74 });
    const spotMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 });
    const capColors = [0xff5d6c, 0xff7b54, 0xff6b8b];
    const shroomAngles = [0.82, 2.92, 5.02];
    const stemGeo = new THREE.CylinderGeometry(0.025, 0.035, 0.082, 10);
    const capGeo = new THREE.SphereGeometry(0.074, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.56);
    const spotGeo = new THREE.SphereGeometry(0.014, 6, 6);

    for (let m = 0; m < shroomAngles.length; m++) {
      const ma = shroomAngles[m];
      const mr = 1.29;
      const shroom = new THREE.Group();
      shroom.position.set(Math.cos(ma) * mr, 0.005, Math.sin(ma) * mr);
      shroom.rotation.set(0.05, ma + 0.6, -0.06);
      const sc = m === 1 ? 0.86 : 1.0;
      shroom.scale.setScalar(sc);

      const stem = new THREE.Mesh(stemGeo, stemMat);
      stem.position.y = 0.04;
      stem.castShadow = true;
      shroom.add(stem);

      const capMat = new THREE.MeshStandardMaterial({
        color: capColors[m],
        roughness: 0.56,
        metalness: 0.02,
      });
      const cap = new THREE.Mesh(capGeo, capMat);
      cap.scale.set(1, 0.86, 1);
      cap.position.y = 0.068;
      cap.castShadow = true;
      shroom.add(cap);

      for (let sp = 0; sp < 4; sp++) {
        const sa = (sp / 4) * Math.PI * 2 + 0.4;
        const spot = new THREE.Mesh(spotGeo, spotMat);
        spot.scale.set(1, 0.55, 1);
        spot.position.set(Math.cos(sa) * 0.044, 0.104, Math.sin(sa) * 0.044);
        shroom.add(spot);
      }

      turntable.add(shroom);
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
      this.menuGroup.add(cg);
      this.menuClouds.push(cg);
    }

    // Subtle floating sunlit sparkle motes around the menu pedestal
    const moteCount = 30;
    const motePos = new Float32Array(moteCount * 3);
    for (let i = 0; i < moteCount; i++) {
      const angle = Math.random() * Math.PI * 2;
      const rad = 0.55 + Math.random() * 1.55;
      motePos[i * 3] = Math.cos(angle) * rad;
      motePos[i * 3 + 1] = -0.3 + Math.random() * 2.5;
      motePos[i * 3 + 2] = Math.sin(angle) * rad;
    }
    const moteGeo = new THREE.BufferGeometry();
    moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
    const moteMat = new THREE.PointsMaterial({
      color: 0xfff7c2,
      size: 0.06,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    const motes = new THREE.Points(moteGeo, moteMat);
    this.menuGroup.add(motes);
    this.menuMotes = motes;
  }

  private buildPodiumStage(snapshot: GameSnapshot): void {
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x5bd46e,
      roughness: 0.8,
      metalness: 0.04,
    });
    const stage = new THREE.Mesh(new THREE.CylinderGeometry(5.5, 5.8, 0.6, 36), floorMat);
    stage.position.y = -0.3;
    stage.receiveShadow = true;
    this.podiumGroup.add(stage);

    const ranked: FighterSnapshot[] = [...snapshot.fighters].sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (a.id === snapshot.winnerId) return -1;
      if (b.id === snapshot.winnerId) return 1;
      return Number(b.alive) - Number(a.alive);
    });

    const stepConfigs = [
      { x: 0, h: 1.55, color: 0xffd23f, trim: 0xfff3b0 },
      { x: -1.9, h: 1.05, color: 0xc8d3e3, trim: 0xffffff },
      { x: 1.9, h: 0.72, color: 0xe2955d, trim: 0xffd6b8 },
    ];

    const top3 = ranked.slice(0, 3);
    for (let i = 0; i < top3.length; i++) {
      const fighter = top3[i];
      const step = stepConfigs[i];

      const pedMat = new THREE.MeshStandardMaterial({
        color: step.color,
        roughness: 0.42,
        metalness: 0.16,
      });
      const trimMat = new THREE.MeshStandardMaterial({
        color: step.trim,
        roughness: 0.35,
        metalness: 0.25,
      });

      const ped = new THREE.Mesh(new THREE.BoxGeometry(1.55, step.h, 1.55), pedMat);
      ped.position.set(step.x, step.h * 0.5, 0);
      ped.castShadow = true;
      ped.receiveShadow = true;
      this.podiumGroup.add(ped);

      const cap = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.14, 1.68), trimMat);
      cap.position.set(step.x, step.h, 0);
      cap.castShadow = true;
      cap.receiveShadow = true;
      this.podiumGroup.add(cap);

      const rig = this.animalFactory.createRig(
        `podium-${fighter.id}`,
        fighter.animal,
        fighter.name,
        fighter.color,
        false,
        fighter.accessory ?? 'none',
        this.customModels
      );
      rig.root.position.set(step.x, step.h + 0.62, 0);
      rig.crownMesh.visible = !rig.hasCustomModel && i === 0;
      this.podiumGroup.add(rig.root);
      this.podiumEntries.push({ rig, rank: i });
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
    if (this.camera.fov !== 45) {
      this.camera.fov = 45;
      this.camera.updateProjectionMatrix();
    }
    const wide = this.camera.aspect >= 1.05;
    const x = wide ? -0.95 : 0;
    const y = wide ? 2.4 : 2.1;
    this.camera.position.set(x, y, 8.8);
    this.camera.lookAt(x, 1.35, 0);
  }

  private applyLightingForMode(mode: SceneMode): void {
    if (mode === 'menu' || mode === 'podium') {
      this.sunLight.intensity = 2.12;
      this.hemiLight.intensity = 1.02;
      this.rimLight.intensity = 1.18;
      this.fillLight.intensity = 0.46;
      this.sunLight.position.set(12, 22, 14);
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
      this.sunLight.intensity = 2.05;
      this.hemiLight.intensity = 0.96;
      this.rimLight.intensity = 0.68;
      this.fillLight.intensity = 0.34;
      this.sunLight.position.set(18, 28, 18);
      this.sunLight.shadow.camera.left = -22;
      this.sunLight.shadow.camera.right = 22;
      this.sunLight.shadow.camera.top = 22;
      this.sunLight.shadow.camera.bottom = -22;
      this.sunLight.shadow.camera.far = 78;
      this.sunLight.shadow.camera.updateProjectionMatrix();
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
      this.menuMotes.geometry.dispose();
      (this.menuMotes.material as THREE.Material).dispose();
      this.menuMotes = null;
    }
    disposeHierarchy(this.menuGroup);
    this.menuGroup.clear();
    this.menuTurntable = null;
    this.menuClouds = [];
  }

  private clearMatchState(): void {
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
    this.latestHazard = null;
    this.lastSnapshotRef = null;
    this.snapshotAge = 0;
    this.prevPredInput = null;
    this.pendingPredInputs = [];
    this.localPredAction = null;
    this.localPredTimer = 0;
    this.localPredHand = 'left';
    this.localPredComboStep = 0;
    this.localPredComboWindow = 0;
    this.shakeIntensity = 0;
    this.hitstopTimer = 0;
  }

  private clearPodiumState(): void {
    for (const entry of this.podiumEntries) {
      this.podiumGroup.remove(entry.rig.root);
      this.animalFactory.disposeRig(entry.rig);
    }
    this.podiumEntries = [];
    disposeHierarchy(this.podiumGroup);
    this.podiumGroup.clear();
  }
}
