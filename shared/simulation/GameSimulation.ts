import * as CANNON from 'cannon-es';
import type {
  AccessoryId,
  AccessoryLoadout,
  AnimalId,
  BossId,
  BossSnapshot,
  BossTelegraphSnapshot,
  BotDifficulty,
  BotPersonality,
  CandySnapshot,
  ChaosMutatorId,
  CombatMoveVariant,
  CrateSnapshot,
  CustomMapDefinition,
  CustomMatchRules,
  DestructibleTileSnapshot,
  EmoteType,
  FighterAction,
  FighterSnapshot,
  GameEvent,
  GameEventType,
  GameMode,
  GameSnapshot,
  KothZoneSnapshot,
  MapId,
  MapPropSnapshot,
  MapVoteSnapshot,
  MatchAward,
  MatchConfig,
  MatchPlayerStats,
  PlayerInput,
  ProjectileSnapshot,
  RosterEntry,
  SkinId,
  SoloMode,
  SpectatorItemType,
  TeamId,
  TitleId,
  TrailId,
  WeaponSnapshot,
  WeaponType,
} from '../types';
import {
  ACCESSORY_IDS,
  BOSS_IDS,
  BOSSES,
  BOT_PERSONALITY_IDS,
  CALLOUT_BUBBLES,
  CHAOS_MUTATOR_IDS,
  CHAOS_MUTATORS,
  DEFAULT_CUSTOM_RULES,
  DEFAULT_INPUT,
  loadoutPrimaryAccessory,
  MAP_IDS,
  MAPS,
  normalizeAnimalId,
  normalizeBotDifficulty,
  normalizeLoadout,
  PHYSICS,
  PLAYER_COLORS,
  SKIN_IDS,
  TITLE_IDS,
  TRAIL_IDS,
  ULTIMATES,
  WEAPON_TYPES,
  WEAPONS,
} from '../constants';
import {
  buildArena,
  COL_ARENA,
  COL_BALL,
  COL_FIGHTER,
  COL_WEAPON,
  type ArenaHandle,
  type ArenaHazardFighterInput,
  type ClimbableWall,
} from './ArenaBuilder';
import { BotAI } from './BotAI';

interface FighterState {
  id: string;
  name: string;
  animal: AnimalId;
  accessory: AccessoryId;
  loadout: AccessoryLoadout;
  skin: SkinId;
  trail: TrailId;
  title: TitleId;
  onFireStreak: boolean;
  isDummy: boolean;
  team?: TeamId;
  personality?: BotPersonality;
  isBot: boolean;
  color: string;
  score: number;
  body: CANNON.Body;
  spawnPos: [number, number, number];
  lastSafePos: [number, number, number];

  facing: number;
  tiltX: number;
  tiltZ: number;
  spinY: number;
  grounded: boolean;
  coyoteTimer: number;
  stamina: number;
  hp: number;
  koTimer: number;
  action: FighterAction;
  actionTimer: number;
  punchHand: 'left' | 'right';
  moveVariant: CombatMoveVariant;
  grabTargetId: string | null;
  grabbedById: string | null;
  carriedCrateId: string | null;
  weaponId: string | null;
  weaponType: WeaponType | null;
  powerTimer: number;
  alive: boolean;
  emote: EmoteType | null;
  emoteTimer: number;
  speechText: string | null;
  invulnTimer: number;

  frozenTimer: number;
  shockedTimer: number;
  struggleProgress: number;
  ledgeGrabbing: boolean;
  ledgeInX: number;
  ledgeInZ: number;
  ledgeCooldown: number;
  spectatorThrowCd: number;
  lastHitById: string | null;
  lastHitWeapon: WeaponType | null;
  lastHitTimer: number;

  dodgeTimer: number;
  dodgeCooldown: number;
  chargeTime: number;
  chargeRatio: number;
  pendingChargeMult: number;
  guarding: boolean;
  guardHp: number;
  guardElapsed: number;
  guardBrokenCd: number;
  comboCount: number;
  comboCountTimer: number;
  preStepVx: number;
  preStepVy: number;
  preStepVz: number;
  wallBounceCd: number;

  input: PlayerInput;
  prevInput: PlayerInput;
  attackCooldown: number;
  attackHitDelay: number;
  grabCooldown: number;
  knockbackTimer: number;
  jumpBufferTimer: number;
  punchBufferTimer: number;
  kickBufferTimer: number;
  grabBufferTimer: number;
  dodgeBufferTimer: number;
  attackHitIds: Set<string>;
  swingConsumedDurability: boolean;
  comboStep: 0 | 1 | 2 | 3;
  comboWindowTimer: number;
  kickComboStep: 0 | 1 | 2;
  kickComboWindowTimer: number;
  weaponSwingStep: CombatMoveVariant;
  weaponSwingWindowTimer: number;
  sprintPunchBoost: boolean;
  throwFollowThrough: boolean;
  malletAoeDone: boolean;
  needsImmediatePunchHit: boolean;
  stumbleTimer: number;
  exhausted: boolean;
  exhaustedTimer: number;
  swimming: boolean;
  chillProgress: number;
  grabPart: 'head' | 'body' | 'foot' | null;
  grabHoldTime: number;
  throwSpinTimer: number;
  climbing: boolean;
  anchoredPropId: string | null;
  carriedCandyId: string | null;
  nunchuckCombo: number;
  nunchuckComboTimer: number;
  fallScreamCd: number;
  fogCoughCd: number;
  hearthWarmCd: number;
  respawnTimer: number;
  ultCharge: number;
  ultActiveTimer: number;
  ultTickCd: number;
  ultSlamArmed: boolean;
  ultHitIds: Set<string>;
  downedTimer: number;
  reviveProgress: number;
  raceCheckpoint: number;
  raceProgress: number;
  lastInputSeq: number;
}

interface BossInternalState extends BossSnapshot {
  cycleIdx: number;
  phaseClock: number;
  pendingMode: 'circle' | 'meteors' | 'roar' | 'lines' | 'orbs' | 'laser';
  hitCooldowns: Map<string, number>;
}

interface WeaponState {
  id: string;
  type: WeaponType;
  body: CANNON.Body;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rotY: number;
  holderId: string | null;
  throwerId?: string | null;
  fuseTimer: number;
  maxFuse: number;
  dropping: boolean;
  dropTargetY: number;
  usesLeft: number;
}

interface ProjectileState {
  id: string;
  kind:
    | 'freeze_bolt'
    | 'plunger_dart'
    | 'banana_trap'
    | 'tomato'
    | 'cannonball'
    | 'sticky_bomb'
    | 'slippery_fish'
    | 'mini_bomb'
    | 'boss_orb';
  ownerId: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rotY: number;
  armed: boolean;
  armTimer: number;
  life: number;
  attachedToId?: string;
  fuseTimer?: number;
  reflected?: boolean;
}

interface CandyState {
  id: string;
  kind: 'gummy' | 'golden_cake';
  body: CANNON.Body;
  yaw: number;
  points: number;
  carrierIds: string[];
  coopBoostAnnounced: boolean;
  lastCarrierId: string | null;
}

interface MapVoteState {
  options: MapId[];
  votesByPlayerId: Record<string, MapId>;
  countdown: number;
  winnerMap: MapId | null;
  botVoteTimers: Record<string, number>;
}

interface CrateState {
  id: string;
  kind: 'wooden' | 'mystery';
  body: CANNON.Body;
  hp: number;
  maxHp: number;
  yaw: number;
  grabbedBy: string | null;
  throwerId: string | null;
  thrownTimer: number;
}

interface ActiveMutatorState {
  id: ChaosMutatorId;
  timeLeft: number;
  duration: number;
}

interface FighterMatchStats {
  kos: number;
  ringOuts: number;
  slips: number;
  bombsEaten: number;
  goals: number;
  ledgeSaves: number;
  falls: number;
  parries: number;
  selfBonks: number;
  shovelElims: number;
  blackholeSurvived: number;
  candyScored: number;
  usedWeapon: boolean;
  cratesBroken: number;
  freezes: number;
  ultsUsed: number;
  maxCombo: number;
  bossDefeated: boolean;
}

interface SpectatorQueueMember {
  id: string;
  team?: TeamId;
  input: PlayerInput;
  prevInput: PlayerInput;
  spectatorThrowCd: number;
  lastInputSeq: number;
}

const BALL_RADIUS = 1.15;
const PUCK_RADIUS = 0.55;
const GROUND_RAY_OFFSETS: ReadonlyArray<readonly [number, number]> = [
  [0, 0],
  [0.26, 0],
  [-0.26, 0],
  [0, 0.26],
  [0, -0.26],
];

export class GameSimulation {
  private config: MatchConfig;
  private world: CANNON.World;
  private fighterMaterial: CANNON.Material;
  private weaponMaterial: CANNON.Material;
  private ballMaterial: CANNON.Material;
  private crateMaterial: CANNON.Material;
  private arena!: ArenaHandle;
  private botAI = new BotAI();

  private fighters: FighterState[] = [];
  private fighterMap = new Map<string, FighterState>();
  private fighterAccessories = new Map<string, AccessoryId>();
  private fighterLoadouts = new Map<string, AccessoryLoadout>();
  private fighterSkins = new Map<string, SkinId>();
  private fighterTrails = new Map<string, TrailId>();
  private fighterTitles = new Map<string, TitleId>();
  private fighterPersonalities = new Map<string, BotPersonality>();
  private onFireStreakIds = new Set<string>();
  private spectators: SpectatorQueueMember[] = [];
  private spectatorMap = new Map<string, SpectatorQueueMember>();
  private matchStats = new Map<string, FighterMatchStats>();
  private customRules: CustomMatchRules = { ...DEFAULT_CUSTOM_RULES };
  private bossState: BossInternalState | null = null;
  private customMapDef: CustomMapDefinition | null = null;
  private plazaVoteOptions: MapId[] = ['submarine', 'volcano', 'gauntlet'];
  private prevBlackholePhase: 'calm' | 'warning' | 'sucking' = 'calm';
  private weapons: WeaponState[] = [];
  private projectiles: ProjectileState[] = [];
  private crates: CrateState[] = [];
  private candies: CandyState[] = [];
  private candySeq = 0;
  private mapProps: MapPropSnapshot[] = [];
  private fogRadius: number | null = null;
  private mapVote: MapVoteState | null = null;
  private blackholePullEventCd = 0;
  private leafBlowerGustCd = 0;
  private pendingEvents: GameEvent[] = [];

  private botDifficulty: BotDifficulty = 'medium';
  private soloMode: SoloMode = 'classic';
  private effectiveGameMode: GameMode = 'brawl';
  private cupRoundMode: GameMode = 'brawl';
  private teamScores: { red: number; blue: number } = { red: 0, blue: 0 };

  private activeMutator: ActiveMutatorState | null = null;
  private mutatorCooldown = 18;
  private mutatorRainTimer = 0;
  private mutatorIdx = 0;
  private crateSpawnTimer = 3.0;
  private crateSeq = 0;

  private ballBody: CANNON.Body | null = null;
  private ballContactArena: CANNON.ContactMaterial | null = null;
  private ballContactFighter: CANNON.ContactMaterial | null = null;
  private crateContactArena: CANNON.ContactMaterial | null = null;
  private fighterContactMaterial: CANNON.ContactMaterial;
  private spawnGraceTimer = 0;
  private ballSpinX = 0;
  private ballSpinZ = 0;
  private ballLastTouchId: string | null = null;
  private ballLastTeamTouchId: { red: string | null; blue: string | null } = {
    red: null,
    blue: null,
  };

  private kothState: KothZoneSnapshot | null = null;
  private slowMoTimer = 0;
  private podiumBrawlTimer = 0;
  private photoSnapped = false;
  private matchAwards: MatchAward[] = [];

  private phase: 'playing' | 'round_end' | 'match_end' = 'playing';
  private currentMap: MapId = 'submarine';
  private round = 1;
  private roundTimer = 90;
  private phaseTimer = 0;
  private winnerId: string | null = null;
  private winnerName: string | null = null;

  private accumulator = 0;
  private weaponSpawnTimer = 3.0;
  private eventSeq = 0;
  private weaponSeq = 0;
  private projectileSeq = 0;
  private tickSeq = 0;
  private startMapOffset = 0;
  private disposed = false;

  private rayResult = new CANNON.RaycastResult();
  private rayFrom = new CANNON.Vec3();
  private rayTo = new CANNON.Vec3();
  private scratchForce = new CANNON.Vec3();
  private scratchImpulse = new CANNON.Vec3();
  private groundedContactBodies = new Set<CANNON.Body>();
  private readonly groundRayOptions = { collisionFilterMask: COL_ARENA, skipBackfaces: true };
  private hazardFighterInputs: ArenaHazardFighterInput[] = [];
  private botAiTickParity = 0;

  constructor(config: MatchConfig) {
    this.config = this.cloneConfig(config);
    this.customRules = this.resolveCustomRules();
    this.customMapDef = this.config.customMap ?? null;
    this.botDifficulty = this.sanitizeDifficulty(this.config.botDifficulty);
    this.soloMode = this.config.soloMode ?? 'classic';
    this.effectiveGameMode = this.resolveEffectiveGameMode();
    this.world = new CANNON.World();
    this.world.gravity.set(0, this.getBaseGravityY(), 0);
    this.world.broadphase = new CANNON.SAPBroadphase(this.world);
    this.world.allowSleep = false;
    (this.world.solver as CANNON.GSSolver).iterations = 5;

    this.fighterMaterial = new CANNON.Material('fighter');
    this.weaponMaterial = new CANNON.Material('weapon');
    this.ballMaterial = new CANNON.Material('ball');
    this.crateMaterial = new CANNON.Material('crate');

    this.fighterContactMaterial = new CANNON.ContactMaterial(
      this.fighterMaterial,
      this.fighterMaterial,
      {
        friction: 0.25,
        restitution: 0.45,
        contactEquationStiffness: 1e7,
        contactEquationRelaxation: 3,
      },
    );
    this.world.addContactMaterial(this.fighterContactMaterial);

    this.startMapOffset = Math.floor(Math.random() * MAP_IDS.length);
    this.initRound(true);
  }

  private cloneConfig(cfg: MatchConfig): MatchConfig {
    return {
      map: cfg.map,
      targetScore: Math.max(1, cfg.targetScore || PHYSICS.DEFAULT_TARGET_SCORE),
      roster: cfg.roster.map((r) => ({
        ...r,
        animal: normalizeAnimalId(r.animal),
        loadout: r.loadout ? { ...r.loadout } : undefined,
      })),
      botDifficulty: cfg.botDifficulty,
      soloMode: cfg.soloMode,
      gameMode: cfg.gameMode,
      customRules: cfg.customRules ? { ...DEFAULT_CUSTOM_RULES, ...cfg.customRules } : undefined,
      localCoop: cfg.localCoop,
      bossId: cfg.bossId,
      customMap: cfg.customMap
        ? {
            ...cfg.customMap,
            pieces: cfg.customMap.pieces.map((p) => ({ ...p })),
          }
        : null,
    };
  }

  private resolveCustomRules(): CustomMatchRules {
    const r = this.config.customRules;
    return {
      oneHitKo: Boolean(r?.oneHitKo),
      knockbackMult: r?.knockbackMult === 2 ? 2 : 1,
      gravityPreset:
        r?.gravityPreset === 'low' || r?.gravityPreset === 'heavy' ? r.gravityPreset : 'normal',
      weaponRate: r?.weaponRate === 'off' || r?.weaponRate === 'rain' ? r.weaponRate : 'normal',
      enablePoisonFog: r?.enablePoisonFog !== false,
      enableChaos: r?.enableChaos !== false,
      enableColdSwim: r?.enableColdSwim !== false,
      enableUltimates: r?.enableUltimates !== false,
    };
  }

  private resolveBossId(): BossId {
    const id = this.config.bossId;
    if (id && BOSS_IDS.includes(id)) return id;
    return 'magma_rex';
  }

  private getBaseGravityY(): number {
    if (this.customRules.gravityPreset === 'low') return -15;
    if (this.customRules.gravityPreset === 'heavy') return -38;
    return PHYSICS.GRAVITY;
  }

  private getEffectiveGravityY(): number {
    return this.getBaseGravityY() * (this.activeMutator?.id === 'low_gravity' ? 0.52 : 1);
  }

  private sanitizeTrail(trail: unknown): TrailId {
    if (typeof trail === 'string' && TRAIL_IDS.includes(trail as TrailId)) {
      return trail as TrailId;
    }
    return 'none';
  }

  private sanitizeTitle(title: unknown): TitleId {
    if (typeof title === 'string' && TITLE_IDS.includes(title as TitleId)) {
      return title as TitleId;
    }
    return 'none';
  }

  public setOnFireStreaks(fighterIds: Iterable<string>): void {
    this.onFireStreakIds = new Set(fighterIds);
    for (const f of this.fighters) {
      f.onFireStreak = this.onFireStreakIds.has(f.id);
    }
  }

  private resolveEffectiveGameMode(): GameMode {
    const gm = this.config.gameMode;
    if (
      gm === 'brawl' ||
      gm === 'teams' ||
      gm === 'soccer' ||
      gm === 'koth' ||
      gm === 'party_cup' ||
      gm === 'candy_heist' ||
      gm === 'hockey' ||
      gm === 'dojo' ||
      gm === 'boss_raid' ||
      gm === 'obstacle_race' ||
      gm === 'plaza'
    ) {
      return gm;
    }
    if (this.soloMode === 'soccer') return 'soccer';
    if (this.soloMode === 'teams') return 'teams';
    if (this.soloMode === 'koth') return 'koth';
    if (this.soloMode === 'party_cup') return 'party_cup';
    if (this.soloMode === 'candy_heist') return 'candy_heist';
    if (this.soloMode === 'hockey') return 'hockey';
    if (this.soloMode === 'dojo') return 'dojo';
    if (this.soloMode === 'boss_raid') return 'boss_raid';
    if (this.soloMode === 'obstacle_race') return 'obstacle_race';
    if (this.soloMode === 'plaza') return 'plaza';
    return 'brawl';
  }

  private get activeRoundRules(): GameMode {
    return this.effectiveGameMode === 'party_cup' ? this.cupRoundMode : this.effectiveGameMode;
  }

  private resolveCupRoundMode(roundNum: number, mapId: MapId): GameMode {
    if (mapId === 'stadium') return 'soccer';
    if (mapId === 'candy_factory') return 'candy_heist';
    if (mapId === 'ice_rink') return 'hockey';
    const rotation: GameMode[] = ['brawl', 'koth', 'teams'];
    return rotation[(roundNum - 1) % rotation.length];
  }

  private getOrCreateStats(id: string): FighterMatchStats {
    let stats = this.matchStats.get(id);
    if (!stats) {
      stats = {
        kos: 0,
        ringOuts: 0,
        slips: 0,
        bombsEaten: 0,
        goals: 0,
        ledgeSaves: 0,
        falls: 0,
        parries: 0,
        selfBonks: 0,
        shovelElims: 0,
        blackholeSurvived: 0,
        candyScored: 0,
        usedWeapon: false,
        cratesBroken: 0,
        freezes: 0,
        ultsUsed: 0,
        maxCombo: 0,
        bossDefeated: false,
      };
      this.matchStats.set(id, stats);
    }
    return stats;
  }

  private isFriendly(a: FighterState | null | undefined, b: FighterState | null | undefined): boolean {
    if (!a || !b || a.id === b.id) return false;
    return Boolean(a.team && b.team && a.team === b.team);
  }

  private sanitizeDifficulty(diff: unknown): BotDifficulty {
    return normalizeBotDifficulty(diff);
  }

  setBotDifficulty(difficulty: BotDifficulty): void {
    this.botDifficulty = this.sanitizeDifficulty(difficulty);
    this.config.botDifficulty = this.botDifficulty;
  }

  private resolveMapForRound(roundNum: number): MapId {
    if (this.effectiveGameMode === 'soccer') {
      return 'stadium';
    }
    if (this.effectiveGameMode === 'candy_heist') {
      return 'candy_factory';
    }
    if (this.effectiveGameMode === 'hockey') {
      return 'ice_rink';
    }
    if (this.effectiveGameMode === 'boss_raid') {
      return BOSSES[this.resolveBossId()].arenaMap;
    }
    if (this.effectiveGameMode === 'obstacle_race') {
      return 'gauntlet';
    }
    if (this.effectiveGameMode === 'plaza') {
      return 'plaza';
    }
    if (this.config.map === 'custom' || (this.customMapDef && this.config.map !== 'random')) {
      if (this.config.map === 'custom') return 'custom';
    }
    if (this.config.map !== 'random') {
      return this.config.map;
    }
    return MAP_IDS[(this.startMapOffset + roundNum - 1) % MAP_IDS.length];
  }

  private initRound(isNewMatch: boolean): void {
    this.effectiveGameMode = this.resolveEffectiveGameMode();

    // Clear existing physics bodies
    if (this.ballContactArena) {
      this.world.removeContactMaterial(this.ballContactArena);
      this.ballContactArena = null;
    }
    if (this.ballContactFighter) {
      this.world.removeContactMaterial(this.ballContactFighter);
      this.ballContactFighter = null;
    }
    if (this.crateContactArena) {
      this.world.removeContactMaterial(this.crateContactArena);
      this.crateContactArena = null;
    }
    if (this.ballBody && this.ballBody.world) {
      this.world.removeBody(this.ballBody);
    }
    this.ballBody = null;
    this.ballSpinX = 0;
    this.ballSpinZ = 0;
    this.ballLastTouchId = null;
    this.ballLastTeamTouchId = { red: null, blue: null };
    this.kothState = null;

    if (this.arena) {
      this.arena.dispose();
    }
    for (const f of this.fighters) {
      if (f.body.world) this.world.removeBody(f.body);
    }
    for (const w of this.weapons) {
      if (w.body.world) this.world.removeBody(w.body);
    }
    for (const c of this.crates) {
      if (c.body.world) this.world.removeBody(c.body);
    }
    for (const cd of this.candies) {
      if (cd.body.world) this.world.removeBody(cd.body);
    }
    this.weapons = [];
    this.projectiles = [];
    this.crates = [];
    this.candies = [];
    this.mapProps = [];
    this.fogRadius = null;
    this.mapVote = null;
    this.blackholePullEventCd = 0;
    this.leafBlowerGustCd = 0;
    this.prevBlackholePhase = 'calm';
    this.botAI.reset();
    this.world.gravity.set(0, this.getBaseGravityY(), 0);
    this.winnerId = null;
    this.winnerName = null;

    if (isNewMatch) {
      this.round = 1;
      this.pendingEvents = [];
      this.tickSeq = 0;
      this.slowMoTimer = 0;
      this.podiumBrawlTimer = 0;
      this.photoSnapped = false;
      this.teamScores = { red: 0, blue: 0 };
      this.matchAwards = [];
      this.fighterAccessories.clear();
      this.fighterLoadouts.clear();
      this.fighterSkins.clear();
      this.fighterTrails.clear();
      this.fighterTitles.clear();
      this.fighterPersonalities.clear();
      this.matchStats.clear();
      this.mutatorIdx = 0;
    }

    this.currentMap = this.resolveMapForRound(this.round);
    this.cupRoundMode =
      this.effectiveGameMode === 'party_cup'
        ? this.resolveCupRoundMode(this.round, this.currentMap)
        : this.effectiveGameMode;
    const roundRules = this.activeRoundRules;

    const mapMeta = MAPS[this.currentMap];
    const isSoccer = roundRules === 'soccer';
    const isHockey = roundRules === 'hockey';
    const isCandyHeist = roundRules === 'candy_heist';
    const isBossRaid = roundRules === 'boss_raid';
    const isRace = roundRules === 'obstacle_race';
    const isPlaza = roundRules === 'plaza' || this.currentMap === 'plaza';
    const isBallSport = isSoccer || isHockey || isPlaza;
    const isTeamMode =
      roundRules === 'teams' || isSoccer || isHockey || isCandyHeist || isBossRaid;

    this.bossState = null;
    if (isBossRaid) {
      const bId = this.resolveBossId();
      const bMeta = BOSSES[bId];
      const by = bId === 'magma_rex' ? 0.9 : bId === 'kraken' ? 0.4 : 0.6;
      const bz = bId === 'kraken' ? 0.5 : 0;
      const activeCount = this.config.roster.filter((r) => !r.isSpectatorQueue).length;
      const scaledBossHp =
        activeCount > 4
          ? Math.round(bMeta.maxHp * (1 + 0.16 * (activeCount - 4)))
          : bMeta.maxHp;
      this.bossState = {
        id: bId,
        name: bMeta.name,
        x: 0,
        y: by,
        z: bz,
        facing: 0,
        hp: scaledBossHp,
        maxHp: scaledBossHp,
        phase: 1,
        action: 'idle',
        actionTimer: 2.0,
        stunnedTimer: 0,
        telegraphs: [],
        cycleIdx: 0,
        phaseClock: 0,
        pendingMode: 'circle',
        hitCooldowns: new Map<string, number>(),
      };
    }

    this.arena = buildArena(
      this.world,
      this.currentMap,
      this.fighterMaterial,
      this.weaponMaterial,
      {
        isSoccerMode: isSoccer,
        customMap: this.currentMap === 'custom' ? this.customMapDef : null,
        plazaVoteOptions: this.plazaVoteOptions,
      },
    );

    this.mapProps = this.arena.getInitialMapProps().map((p) => ({ ...p }));

    this.crateContactArena = new CANNON.ContactMaterial(
      this.crateMaterial,
      this.arena.arenaMaterial,
      {
        friction: 0.48,
        restitution: 0.12,
        contactEquationStiffness: 1e7,
        contactEquationRelaxation: 3,
      },
    );
    this.world.addContactMaterial(this.crateContactArena);

    if (isBallSport) {
      const ballRadius = isHockey ? PUCK_RADIUS : isPlaza ? 0.72 : BALL_RADIUS;
      this.ballContactArena = new CANNON.ContactMaterial(
        this.ballMaterial,
        this.arena.arenaMaterial,
        {
          friction: isHockey ? 0.04 : 0.14,
          restitution: isHockey ? 0.88 : 0.78,
          contactEquationStiffness: 1e7,
          contactEquationRelaxation: 3,
        },
      );
      this.ballContactFighter = new CANNON.ContactMaterial(
        this.ballMaterial,
        this.fighterMaterial,
        {
          friction: isHockey ? 0.1 : 0.18,
          restitution: isHockey ? 0.84 : 0.72,
          contactEquationStiffness: 1e7,
          contactEquationRelaxation: 3,
        },
      );
      this.world.addContactMaterial(this.ballContactArena);
      this.world.addContactMaterial(this.ballContactFighter);

      this.ballBody = new CANNON.Body({
        mass: isHockey ? 0.85 : isPlaza ? 0.9 : 1.2,
        material: this.ballMaterial,
        position: new CANNON.Vec3(0, isHockey ? 0.7 : isPlaza ? 1.1 : 1.5, isPlaza ? 1.2 : 0),
        linearDamping: isHockey ? 0.08 : 0.25,
        angularDamping: isHockey ? 0.12 : 0.35,
        collisionFilterGroup: COL_BALL,
        collisionFilterMask: COL_ARENA | COL_FIGHTER,
      });
      this.ballBody.addShape(new CANNON.Sphere(ballRadius));
      this.world.addBody(this.ballBody);
    }

    if (isCandyHeist) {
      this.spawnInitialCandies();
    }

    if (roundRules === 'koth') {
      const center = this.arena.getKothCenter();
      this.kothState = {
        x: center.x,
        y: center.y,
        z: center.z,
        radius: 3.1,
        ownerId: null,
        ownerTeam: null,
        contested: false,
        progressByKey: {},
      };
    }

    this.phase = 'playing';
    this.roundTimer =
      roundRules === 'dojo' || isPlaza ? 999 : isBossRaid ? 150 : mapMeta.roundDuration;
    this.phaseTimer = 0;
    this.accumulator = 0;
    this.slowMoTimer = 0;
    this.podiumBrawlTimer = 0;
    this.photoSnapped = false;
    this.activeMutator = null;
    this.mutatorCooldown = this.effectiveGameMode === 'party_cup' ? 9.5 : 18.8;
    this.mutatorRainTimer = 0;
    this.crateSpawnTimer = 3.0;
    this.weaponSpawnTimer =
      this.customRules.weaponRate === 'rain' || this.soloMode === 'weapons' ? 1.25 : 2.8;

    const prevScores = new Map<string, number>();
    if (!isNewMatch) {
      for (const f of this.fighters) {
        prevScores.set(f.id, f.score);
      }
    }

    this.fighters = [];
    this.fighterMap.clear();
    this.spectators = [];
    this.spectatorMap.clear();

    const spectatorEntries = this.config.roster.filter((r) => Boolean(r.isSpectatorQueue) && !r.isBot);
    for (const se of spectatorEntries) {
      const mem: SpectatorQueueMember = {
        id: se.id,
        team: se.team,
        input: { ...DEFAULT_INPUT },
        prevInput: { ...DEFAULT_INPUT },
        spectatorThrowCd: 0,
        lastInputSeq: se.lastInputSeq ?? 0,
      };
      this.spectators.push(mem);
      this.spectatorMap.set(se.id, mem);
    }

    let workingRoster: Array<RosterEntry & { isDummy?: boolean }> = this.config.roster
      .filter((r) => !r.isSpectatorQueue)
      .map((r) => ({ ...r }));

    if (roundRules === 'dojo') {
      const humans = workingRoster.filter((r) => !r.isBot);
      const existingBots = workingRoster.filter((r) => r.isBot).slice(0, 2);
      const dummies: Array<RosterEntry & { isDummy: boolean }> = existingBots.map((b) => ({
        ...b,
        isDummy: true,
      }));
      const dummyNames = ['Bù Nhìn 1', 'Bù Nhìn 2'];
      const dummyAnimals: AnimalId[] = ['croc', 'corgi'];
      while (dummies.length < 2) {
        const dIdx = dummies.length;
        dummies.push({
          id: `dummy_${dIdx + 1}`,
          name: dummyNames[dIdx] ?? `Bù Nhìn ${dIdx + 1}`,
          animal: dummyAnimals[dIdx % dummyAnimals.length],
          isBot: true,
          isDummy: true,
          color: PLAYER_COLORS[(humans.length + dIdx) % PLAYER_COLORS.length],
        });
      }
      workingRoster = [...humans, ...dummies];
    }

    const botAccPool = ACCESSORY_IDS.filter((a) => a !== 'none');
    const customSpawns =
      this.currentMap === 'custom' ? this.arena.getCustomSpawnPoints?.() : undefined;
    const spawnPoints =
      customSpawns && customSpawns.length > 0 ? customSpawns : mapMeta.spawnPoints;
    const redSpawnSlots = [0, 2, 4, 6, 8, 1, 3, 5, 7, 9];
    const blueSpawnSlots = [1, 3, 5, 7, 9, 0, 2, 4, 6, 8];
    let redAssigned = 0;
    let blueAssigned = 0;
    let redTeamCount = workingRoster.filter((r) => r.team === 'red').length;
    let blueTeamCount = workingRoster.filter((r) => r.team === 'blue').length;
    let botIndex = 0;

    workingRoster.forEach((entry, idx: number) => {
      this.getOrCreateStats(entry.id);

      let team: TeamId | undefined;
      if (isBossRaid) {
        team = 'blue';
      } else if (isTeamMode) {
        if (entry.team) {
          team = entry.team;
        } else if (redTeamCount <= blueTeamCount) {
          team = 'red';
          redTeamCount += 1;
        } else {
          team = 'blue';
          blueTeamCount += 1;
        }
      }

      let spawnIdx = idx % spawnPoints.length;
      if (
        isTeamMode &&
        (this.currentMap === 'stadium' ||
          this.currentMap === 'candy_factory' ||
          this.currentMap === 'ice_rink' ||
          this.currentMap === 'pirate')
      ) {
        if (team === 'red') {
          spawnIdx = redSpawnSlots[redAssigned % redSpawnSlots.length];
          redAssigned += 1;
        } else {
          spawnIdx = blueSpawnSlots[blueAssigned % blueSpawnSlots.length];
          blueAssigned += 1;
        }
      }

      const sp = spawnPoints[spawnIdx % spawnPoints.length];
      const spawnPos: [number, number, number] = [sp[0], sp[1], sp[2]];
      const body = new CANNON.Body({
        mass: PHYSICS.FIGHTER_MASS,
        material: this.fighterMaterial,
        position: new CANNON.Vec3(spawnPos[0], spawnPos[1], spawnPos[2]),
        linearDamping: 0.35,
        angularDamping: 0.95,
        collisionFilterGroup: COL_FIGHTER,
        collisionFilterMask: COL_ARENA | COL_FIGHTER | COL_WEAPON | (isBallSport ? COL_BALL : 0),
      });
      body.addShape(new CANNON.Sphere(PHYSICS.FIGHTER_RADIUS));
      this.world.addBody(body);

      let loadout: AccessoryLoadout;
      if (entry.loadout) {
        loadout = normalizeLoadout(entry.loadout, entry.accessory);
      } else if (entry.accessory && ACCESSORY_IDS.includes(entry.accessory)) {
        loadout = normalizeLoadout(undefined, entry.accessory);
      } else if (!isNewMatch && this.fighterLoadouts.has(entry.id)) {
        loadout = { ...this.fighterLoadouts.get(entry.id)! };
      } else if (entry.isBot && botAccPool.length > 0 && Math.random() < 0.65) {
        const randAcc = botAccPool[Math.floor(Math.random() * botAccPool.length)];
        loadout = normalizeLoadout(undefined, randAcc);
      } else {
        loadout = normalizeLoadout();
      }
      const accessory = loadoutPrimaryAccessory(loadout);
      this.fighterLoadouts.set(entry.id, loadout);
      this.fighterAccessories.set(entry.id, accessory);

      let skin: SkinId = 'classic';
      if (entry.skin && SKIN_IDS.includes(entry.skin)) {
        skin = entry.skin;
      } else if (!isNewMatch && this.fighterSkins.has(entry.id)) {
        skin = this.fighterSkins.get(entry.id)!;
      } else if (entry.isBot) {
        skin = SKIN_IDS[idx % SKIN_IDS.length];
      }
      this.fighterSkins.set(entry.id, skin);

      let trail: TrailId = 'none';
      if (entry.trail && TRAIL_IDS.includes(entry.trail)) {
        trail = entry.trail;
      } else if (!isNewMatch && this.fighterTrails.has(entry.id)) {
        trail = this.fighterTrails.get(entry.id)!;
      }
      this.fighterTrails.set(entry.id, trail);

      let title: TitleId = 'none';
      if (entry.title && TITLE_IDS.includes(entry.title)) {
        title = entry.title;
      } else if (!isNewMatch && this.fighterTitles.has(entry.id)) {
        title = this.fighterTitles.get(entry.id)!;
      }
      this.fighterTitles.set(entry.id, title);

      let personality: BotPersonality | undefined;
      if (entry.isBot) {
        if (entry.personality && BOT_PERSONALITY_IDS.includes(entry.personality)) {
          personality = entry.personality;
        } else if (!isNewMatch && this.fighterPersonalities.has(entry.id)) {
          personality = this.fighterPersonalities.get(entry.id)!;
        } else {
          personality = BOT_PERSONALITY_IDS[botIndex % BOT_PERSONALITY_IDS.length];
        }
        this.fighterPersonalities.set(entry.id, personality);
        botIndex += 1;
      }

      const facing = Math.atan2(-spawnPos[0], -spawnPos[2]);
      const fighter: FighterState = {
        id: entry.id,
        name: entry.name,
        animal: normalizeAnimalId(entry.animal),
        accessory,
        loadout,
        skin,
        trail,
        title,
        onFireStreak: this.onFireStreakIds.has(entry.id),
        isDummy: Boolean(entry.isDummy),
        team,
        personality,
        isBot: entry.isBot,
        color: entry.color,
        score: prevScores.get(entry.id) ?? 0,
        body,
        spawnPos,
        lastSafePos: [...spawnPos],
        facing,
        tiltX: 0,
        tiltZ: 0,
        spinY: 0,
        grounded: false,
        coyoteTimer: 0,
        stamina: PHYSICS.MAX_STAMINA,
        hp: PHYSICS.MAX_HP,
        koTimer: 0,
        action: 'idle',
        actionTimer: 0,
        punchHand: 'left',
        moveVariant: 0,
        grabTargetId: null,
        grabbedById: null,
        carriedCrateId: null,
        weaponId: null,
        weaponType: null,
        powerTimer: 0,
        alive: true,
        emote: null,
        emoteTimer: 0,
        speechText: null,
        invulnTimer: 0.8,
        frozenTimer: 0,
        shockedTimer: 0,
        struggleProgress: 0,
        ledgeGrabbing: false,
        ledgeInX: 0,
        ledgeInZ: 0,
        ledgeCooldown: 0,
        spectatorThrowCd: 0,
        lastHitById: null,
        lastHitWeapon: null,
        lastHitTimer: 0,
        dodgeTimer: 0,
        dodgeCooldown: 0,
        chargeTime: 0,
        chargeRatio: 0,
        pendingChargeMult: 1.0,
        guarding: false,
        guardHp: 100,
        guardElapsed: 0,
        guardBrokenCd: 0,
        comboCount: 0,
        comboCountTimer: 0,
        preStepVx: 0,
        preStepVy: 0,
        preStepVz: 0,
        wallBounceCd: 0,
        input: { ...DEFAULT_INPUT },
        prevInput: { ...DEFAULT_INPUT },
        attackCooldown: 0,
        attackHitDelay: 0,
        grabCooldown: 0,
        knockbackTimer: 0,
        jumpBufferTimer: 0,
        punchBufferTimer: 0,
        kickBufferTimer: 0,
        grabBufferTimer: 0,
        dodgeBufferTimer: 0,
        attackHitIds: new Set<string>(),
        swingConsumedDurability: false,
        comboStep: 0,
        comboWindowTimer: 0,
        kickComboStep: 0,
        kickComboWindowTimer: 0,
        weaponSwingStep: 0,
        weaponSwingWindowTimer: 0,
        sprintPunchBoost: false,
        throwFollowThrough: false,
        malletAoeDone: false,
        needsImmediatePunchHit: false,
        stumbleTimer: 0,
        exhausted: false,
        exhaustedTimer: 0,
        swimming: false,
        chillProgress: 0,
        grabPart: null,
        grabHoldTime: 0,
        throwSpinTimer: 0,
        climbing: false,
        anchoredPropId: null,
        carriedCandyId: null,
        nunchuckCombo: 0,
        nunchuckComboTimer: 0,
        fallScreamCd: 0,
        fogCoughCd: 0,
        hearthWarmCd: 0,
        respawnTimer: 0,
        ultCharge: 0,
        ultActiveTimer: 0,
        ultTickCd: 0,
        ultSlamArmed: false,
        ultHitIds: new Set<string>(),
        downedTimer: 0,
        reviveProgress: 0,
        raceCheckpoint: 0,
        raceProgress: isRace ? 0 : 0,
        lastInputSeq: entry.lastInputSeq ?? 0,
      };
      this.fighters.push(fighter);
      this.fighterMap.set(fighter.id, fighter);
    });

    this.spawnGraceTimer = 0.85;
    this.fighterContactMaterial.restitution = 0.02;
    this.fighterContactMaterial.contactEquationStiffness = 1e6;

    const roundLabel =
      this.effectiveGameMode === 'party_cup'
        ? `Cúp Hiệp ${this.round}: ${
            isSoccer
              ? 'Bóng Đá'
              : isHockey
                ? 'Khúc Côn Cầu'
                : isCandyHeist
                  ? 'Khiêng Kẹo'
                  : roundRules === 'koth'
                    ? 'Giữ Vòng'
                    : roundRules === 'teams'
                      ? 'Đấu Đội'
                      : 'Loạn Đấu'
          }`
        : isSoccer
          ? `Hiệp ${this.round} — Giao Bóng!`
          : isHockey
            ? `Hiệp ${this.round} — Thả Puck!`
            : isCandyHeist
              ? `Hiệp ${this.round} — Khiêng Kẹo!`
              : roundRules === 'dojo'
                ? '🥋 Phòng Tập Chiêu!'
                : isBossRaid
                  ? `🦖 ${BOSSES[this.resolveBossId()].name}!`
                  : isRace
                    ? '🏃 Đường Đua Bão Tố!'
                    : isPlaza
                      ? '🎡 Quảng Trường 3D!'
                      : `Hiệp ${this.round}`;

    this.emitEvent('roundStart', 0, 1, 0, {
      text: roundLabel,
    });
  }

  setInput(playerId: string, input: PlayerInput): void {
    const mx = Number.isFinite(input.moveX) ? Math.max(-1, Math.min(1, input.moveX)) : 0;
    const mz = Number.isFinite(input.moveZ) ? Math.max(-1, Math.min(1, input.moveZ)) : 0;
    const cleanInput: PlayerInput = {
      moveX: mx,
      moveZ: mz,
      sprint: Boolean(input.sprint),
      jump: Boolean(input.jump),
      punch: Boolean(input.punch),
      grab: Boolean(input.grab),
      dropkick: Boolean(input.dropkick),
      headbutt: Boolean(input.headbutt),
      dodge: Boolean(input.dodge),
      guard: Boolean(input.guard),
      ult: Boolean(input.ult),
      emote: input.emote ?? null,
      spectatorItem: input.spectatorItem,
      seq: input.seq,
    };

    const spec = this.spectatorMap.get(playerId);
    if (spec) {
      spec.input = cleanInput;
      if (typeof input.seq === 'number' && Number.isFinite(input.seq) && input.seq > spec.lastInputSeq) {
        spec.lastInputSeq = input.seq;
      }
      return;
    }

    const f = this.fighterMap.get(playerId);
    if (!f || f.isBot) return;
    f.input = cleanInput;
    if (typeof input.seq === 'number' && Number.isFinite(input.seq) && input.seq > f.lastInputSeq) {
      f.lastInputSeq = input.seq;
    }
  }

  castMapVote(playerId: string, map: MapId): void {
    if (this.phase !== 'match_end' || !this.mapVote || this.mapVote.winnerMap) return;
    if (!this.mapVote.options.includes(map)) return;
    if (!this.fighterMap.has(playerId) && !this.spectatorMap.has(playerId)) return;
    this.mapVote.votesByPlayerId[playerId] = map;
  }

  step(dt: number, maxSteps = 6): void {
    if (this.disposed) return;
    const clampedDt = Number.isFinite(dt) ? Math.max(0, Math.min(dt, 0.1)) : 0;
    if (this.slowMoTimer > 0) {
      this.slowMoTimer = Math.max(0, this.slowMoTimer - clampedDt);
    }
    this.accumulator += clampedDt;

    const stepCap = Math.max(1, maxSteps);
    let steps = 0;
    while (this.accumulator >= PHYSICS.FIXED_DT && steps < stepCap) {
      this.accumulator -= PHYSICS.FIXED_DT;
      this.fixedStep(PHYSICS.FIXED_DT);
      steps += 1;
    }
    // Prevent stale backlog accumulation when stepCap throttles server catch-up
    if (steps >= stepCap && this.accumulator > PHYSICS.FIXED_DT * stepCap) {
      this.accumulator = PHYSICS.FIXED_DT * 0.5;
    }
  }

  private fixedStep(dt: number): void {
    this.tickSeq += 1;

    if (this.phase === 'round_end') {
      this.phaseTimer -= dt;
      const physDt = this.slowMoTimer > 0 ? dt * 0.38 : dt;
      this.arena.updateHazard(physDt, this.roundTimer, this.roundTimer <= 0);
      this.world.step(physDt);
      this.sanitizeBodies();
      this.updateBallState(physDt);
      if (this.phaseTimer <= 0) {
        this.startNextRound();
      }
      return;
    }

    if (this.phase === 'match_end') {
      if (this.podiumBrawlTimer > 0) {
        this.podiumBrawlTimer = Math.max(0, this.podiumBrawlTimer - dt);
        if (this.podiumBrawlTimer <= 0 && !this.photoSnapped) {
          this.photoSnapped = true;
          this.emitEvent('photoSnap', 0, 1.5, 0, {
            text: '📸 TÁCH!',
            intensity: 1.25,
          });
          this.initMapVote();
        }
      }
      this.updateMapVote(dt);
      const physDt = this.slowMoTimer > 0 ? dt * 0.38 : dt;
      this.world.step(physDt);
      this.sanitizeBodies();
      this.updateBallState(physDt);
      return;
    }

    // Playing phase
    this.roundTimer = Math.max(0, this.roundTimer - dt);
    const suddenDeath = this.roundTimer <= 0;
    if (this.spawnGraceTimer > 0) {
      this.spawnGraceTimer = Math.max(0, this.spawnGraceTimer - dt);
      if (this.spawnGraceTimer <= 0) {
        this.fighterContactMaterial.restitution = 0.45;
        this.fighterContactMaterial.contactEquationStiffness = 1e7;
      }
    }

    this.blackholePullEventCd = Math.max(0, this.blackholePullEventCd - dt);
    this.leafBlowerGustCd = Math.max(0, this.leafBlowerGustCd - dt);
    this.updateChaosMutator(dt);
    this.updateMapProps(dt);
    this.updatePoisonFog(dt, suddenDeath);

    // Update arena hazard & apply discrete hazard forces/events (disabled in Dojo so practice fighters/weapons aren't blasted off-ring)
    const isDojoRound = this.activeRoundRules === 'dojo';
    if (!isDojoRound) {
      this.arena.updateHazard(dt, this.roundTimer, suddenDeath);
    }
    const bhPhase = this.arena.getBlackholeState?.()?.phase ?? 'calm';
    if (this.prevBlackholePhase === 'sucking' && bhPhase !== 'sucking') {
      for (const f of this.fighters) {
        if (f.alive) {
          this.getOrCreateStats(f.id).blackholeSurvived += 1;
        }
      }
    }
    this.prevBlackholePhase = bhPhase;
    const needsHazardInputs =
      !isDojoRound && Boolean(this.arena.getFighterHazardForces || this.arena.stepDestructibleFloor);
    if (needsHazardInputs) {
      const n = this.fighters.length;
      while (this.hazardFighterInputs.length < n) {
        this.hazardFighterInputs.push({
          id: '',
          x: 0,
          y: 0,
          z: 0,
          alive: false,
          knockedOut: false,
        });
      }
      this.hazardFighterInputs.length = n;
      for (let i = 0; i < n; i++) {
        const f = this.fighters[i];
        const slot = this.hazardFighterInputs[i];
        slot.id = f.id;
        slot.x = f.body.position.x;
        slot.y = f.body.position.y;
        slot.z = f.body.position.z;
        slot.alive = f.alive && f.action !== 'downed';
        slot.knockedOut = f.action === 'ko';
      }
    }

    const hazardForces =
      !isDojoRound && this.arena.getFighterHazardForces
        ? this.arena.getFighterHazardForces(this.hazardFighterInputs)
        : undefined;
    if (hazardForces && hazardForces.length > 0) {
      for (const hf of hazardForces) {
        const target = this.fighterMap.get(hf.id);
        if (!target || !target.alive || target.action === 'downed') continue;
        this.releaseGrab(target);
        target.ledgeGrabbing = false;
        if (!target.body.world) {
          this.world.addBody(target.body);
        }
        target.hp = Math.max(0, target.hp - hf.damage);
        this.scratchImpulse.set(hf.impulseX, hf.impulseY, hf.impulseZ);
        target.body.applyImpulse(this.scratchImpulse);
        target.knockbackTimer = 0.35;
        target.body.wakeUp();
        if (target.hp <= 0 && target.action !== 'ko') {
          this.enterKO(target);
        }
      }
    }
    const hazardEvents = !isDojoRound ? this.arena.consumeHazardEvents?.() : undefined;
    if (hazardEvents && hazardEvents.length > 0) {
      for (const he of hazardEvents) {
        this.emitEvent(he.type, he.x, he.y, he.z, {
          targetId: he.targetId,
          text: he.text,
          intensity: he.intensity,
        });
      }
    }

    if (!isDojoRound) {
      this.updateNorthPoleMechanics(dt);
    }

    if (!isDojoRound && this.arena.stepDestructibleFloor && needsHazardInputs) {
      for (let i = 0; i < this.fighters.length; i++) {
        const f = this.fighters[i];
        const slot = this.hazardFighterInputs[i];
        slot.x = f.body.position.x;
        slot.y = f.body.position.y;
        slot.z = f.body.position.z;
        slot.alive = f.alive && f.action !== 'downed';
        slot.knockedOut = f.action === 'ko';
      }
    }
    const tileBreakEvents =
      !isDojoRound && this.arena.stepDestructibleFloor
        ? this.arena.stepDestructibleFloor(this.hazardFighterInputs, dt)
        : undefined;
    if (tileBreakEvents && tileBreakEvents.length > 0) {
      for (const te of tileBreakEvents) {
        this.emitEvent(te.type, te.x, te.y, te.z, { text: te.text, intensity: 1.05 });
      }
    }

    this.updateBoss(dt);
    this.updatePlazaState(dt);
    this.updateRaceProgress();

    // Update bot AI inputs at 30Hz (every 2nd tick with dt*2, clearing edge triggers on off-ticks for crisp 1-tick tap release)
    let hasAliveBot = false;
    for (let i = 0; i < this.fighters.length; i++) {
      if (this.fighters[i].isBot && this.fighters[i].alive) {
        hasAliveBot = true;
        break;
      }
    }
    if (hasAliveBot) {
      const runBotAiNow = (this.botAiTickParity & 1) === 0;
      this.botAiTickParity += 1;
      if (runBotAiNow) {
        const snapshotBefore = this.buildSnapshot([], true);
        const aiDt = dt * 2;
        for (let i = 0; i < this.fighters.length; i++) {
          const f = this.fighters[i];
          if (f.isBot && f.alive) {
            const snap = snapshotBefore.fighters[i];
            if (snap) {
              f.input = this.botAI.computeInput(snap, snapshotBefore, this.arena, aiDt, this.botDifficulty);
            }
          }
        }
      } else {
        for (let i = 0; i < this.fighters.length; i++) {
          const f = this.fighters[i];
          if (!f.isBot || !f.alive) continue;
          // Preserve movement/sprint/grab/guard holds while releasing tap buttons cleanly on off-tick
          if (f.weaponType !== 'leaf_blower') {
            f.input.punch = false;
          }
          f.input.dropkick = false;
          f.input.headbutt = false;
          f.input.jump = false;
          f.input.dodge = false;
          f.input.ult = false;
          f.input.emote = null;
        }
      }
    }

    // Process fighter controls & combat before physics step
    for (const f of this.fighters) {
      this.updateFighterPreStep(f, dt);
      if (f.alive) {
        f.preStepVx = f.body.velocity.x;
        f.preStepVy = f.body.velocity.y;
        f.preStepVz = f.body.velocity.z;
      }
    }
    for (const spec of this.spectators) {
      spec.spectatorThrowCd = Math.max(0, spec.spectatorThrowCd - dt);
      if (spec.input.punch && !spec.prevInput.punch && spec.spectatorThrowCd <= 0) {
        this.spawnSpectatorItemFromActor(
          spec.id,
          spec.team,
          spec.input.spectatorItem ?? 'tomato',
          (cd) => {
            spec.spectatorThrowCd = cd;
          },
        );
      }
      spec.prevInput = { ...spec.input };
    }
    // Resolve newly-launched melee swings after ALL fighters run pre-step so simultaneous swings clash symmetrically
    for (const f of this.fighters) {
      if (f.needsImmediatePunchHit) {
        f.needsImmediatePunchHit = false;
        if (f.alive && f.action === 'punch' && !f.throwFollowThrough) {
          this.resolvePunchHits(f);
        }
      }
    }

    // Apply skywing lateral wind / pirate swell forces
    const wind = this.arena.getWindForce();
    if (wind.fx !== 0 || wind.fz !== 0) {
      this.scratchForce.set(wind.fx, 0, wind.fz);
      for (const f of this.fighters) {
        if (!f.alive || f.grabbedById || f.ledgeGrabbing || !f.body.world) continue;
        f.body.applyForce(this.scratchForce, f.body.position);
      }
      this.scratchForce.set(wind.fx * 0.45, 0, wind.fz * 0.45);
      for (const w of this.weapons) {
        if (!w.holderId && !w.dropping && w.body.world) {
          w.body.applyForce(this.scratchForce, w.body.position);
        }
      }
    }

    this.applyBlackholeForces(dt);
    this.applyConveyorForces();

    // Step cannon-es physics world
    this.world.step(dt);
    this.sanitizeBodies();
    this.applyWallBounces();

    // Single-pass grounded arena contact lookup before per-fighter post-step (avoids ~85% of Cannon-ES raycasts)
    this.groundedContactBodies.clear();
    const worldContacts = this.world.contacts;
    for (let i = 0; i < worldContacts.length; i++) {
      const c = worldContacts[i];
      if (c.bj.collisionFilterGroup === COL_ARENA && -c.ni.y > 0.45) {
        this.groundedContactBodies.add(c.bi);
      } else if (c.bi.collisionFilterGroup === COL_ARENA && c.ni.y > 0.45) {
        this.groundedContactBodies.add(c.bj);
      }
    }

    // Post-step checks: grounding, active attack hitboxes, carried positions, weapons, crates, projectiles, ball, candies, koth, eliminations
    for (const f of this.fighters) {
      this.updateFighterPostStep(f, dt);
    }

    this.resolveFighterBallInteractions();
    this.updateBallState(dt);
    this.updateWeapons(dt);
    this.updateCrates(dt);
    this.updateCandies(dt);
    this.updateProjectiles(dt);
    this.updateKothZone(dt, suddenDeath);
    this.checkSoccerGoal();
    this.checkEliminations();
    this.updateRespawns(dt);
    this.checkRoundOutcome();

    // Store prevInput for edge detection
    for (const f of this.fighters) {
      f.prevInput = { ...f.input };
      // Clear transient one-shot emote on bot/player if already consumed
      if (f.input.emote) {
        f.input.emote = null;
      }
    }
  }

  private isMashTrigger(input: PlayerInput, prev: PlayerInput): boolean {
    if (input.jump && !prev.jump) return true;
    const curMag = Math.hypot(input.moveX, input.moveZ);
    if (curMag <= 0.5) return false;
    const prevMag = Math.hypot(prev.moveX, prev.moveZ);
    if (prevMag <= 0.22) return true;
    const dot = input.moveX * prev.moveX + input.moveZ * prev.moveZ;
    return dot < -0.15;
  }

  private breakGrabEscape(victim: FighterState): void {
    const carrierId = victim.grabbedById;
    const carrier = carrierId ? this.fighterMap.get(carrierId) : null;
    victim.struggleProgress = 0;

    let pushX = 0;
    let pushZ = 1;
    if (carrier) {
      const dx = victim.body.position.x - carrier.body.position.x;
      const dz = victim.body.position.z - carrier.body.position.z;
      const d = Math.hypot(dx, dz);
      if (d > 0.1) {
        pushX = dx / d;
        pushZ = dz / d;
      } else {
        pushX = Math.sin(carrier.facing);
        pushZ = Math.cos(carrier.facing);
      }
    }

    this.releaseGrab(victim);
    if (carrier) {
      const safePos = this.computeSafeReleasePos(
        carrier.body.position.x,
        carrier.body.position.y,
        carrier.body.position.z,
        pushX,
        pushZ,
        0.65,
        1.1,
      );
      victim.body.position.set(safePos.x, safePos.y, safePos.z);
    }
    victim.body.velocity.set(pushX * 5.8, 6.4, pushZ * 5.8);
    victim.knockbackTimer = 0.3;
    victim.body.wakeUp();

    if (carrier) {
      carrier.body.velocity.x -= pushX * 4.2;
      carrier.body.velocity.y = Math.max(carrier.body.velocity.y, 2.2);
      carrier.body.velocity.z -= pushZ * 4.2;
      carrier.attackCooldown = Math.max(carrier.attackCooldown, 0.45);
      carrier.knockbackTimer = 0.25;
      carrier.body.wakeUp();
    }

    this.emitEvent('throw', victim.body.position.x, victim.body.position.y + 0.6, victim.body.position.z, {
      actorId: victim.id,
      targetId: carrier?.id,
      text: 'VÙNG THOÁT!',
    });
  }

  private spawnSpectatorItem(spectator: FighterState): void {
    this.spawnSpectatorItemFromActor(
      spectator.id,
      spectator.team,
      spectator.input.spectatorItem ?? 'tomato',
      (cd) => {
        spectator.spectatorThrowCd = cd;
      },
    );
  }

  private spawnSpectatorItemFromActor(
    actorId: string,
    actorTeam: TeamId | undefined,
    item: SpectatorItemType,
    setCooldown: (cd: number) => void,
  ): void {
    const alivePool = this.fighters.filter((c) => c.alive);
    if (alivePool.length === 0) return;

    const nonFriendly = alivePool.filter((c) => !(actorTeam && c.team && actorTeam === c.team));
    const candidates = nonFriendly.length > 0 ? nonFriendly : alivePool;
    const target = candidates[Math.floor(Math.random() * candidates.length)];

    const tx = target.body.position.x;
    const ty = target.body.position.y;
    const tz = target.body.position.z;
    const radLen = Math.hypot(tx, tz);
    let dirX = 0;
    let dirZ = 1;
    if (radLen > 0.35) {
      dirX = tx / radLen;
      dirZ = tz / radLen;
    } else {
      const ang = Math.random() * Math.PI * 2;
      dirX = Math.cos(ang);
      dirZ = Math.sin(ang);
    }

    if (item === 'banana') {
      setCooldown(4.0);
      const surfY = this.arena.getSurfaceY(tx, tz) ?? ty - PHYSICS.FIGHTER_RADIUS;
      this.projectiles.push({
        id: `proj_${++this.projectileSeq}`,
        kind: 'banana_trap',
        ownerId: actorId,
        x: tx,
        y: surfY + 0.08,
        z: tz,
        vx: 0,
        vy: 0,
        vz: 0,
        rotY: Math.random() * Math.PI * 2,
        armed: false,
        armTimer: 0.25,
        life: 18,
      });
      this.emitEvent('spectatorThrow', tx, surfY + 0.5, tz, {
        actorId,
        targetId: target.id,
        weaponType: 'banana',
        text: '🍌 VỎ CHUỐI!',
        intensity: 0.9,
      });
      return;
    }

    const sx = tx + dirX * 9.5;
    const sy = 4.4;
    const sz = tz + dirZ * 9.5;
    const dx = tx - sx;
    const dy = ty + 0.45 - sy;
    const dz = tz - sz;
    const dist = Math.hypot(dx, dy, dz) || 1;

    if (item === 'fish') {
      setCooldown(4.5);
      const speed = 16.5;
      this.projectiles.push({
        id: `proj_${++this.projectileSeq}`,
        kind: 'slippery_fish',
        ownerId: actorId,
        x: sx,
        y: sy,
        z: sz,
        vx: (dx / dist) * speed,
        vy: (dy / dist) * speed,
        vz: (dz / dist) * speed,
        rotY: Math.atan2(dx, dz),
        armed: true,
        armTimer: 0,
        life: 1.5,
      });
      return;
    }

    if (item === 'mini_bomb') {
      setCooldown(7.5);
      const speed = 14.5;
      this.projectiles.push({
        id: `proj_${++this.projectileSeq}`,
        kind: 'mini_bomb',
        ownerId: actorId,
        x: sx,
        y: sy,
        z: sz,
        vx: (dx / dist) * speed,
        vy: (dy / dist) * speed + 1.2,
        vz: (dz / dist) * speed,
        rotY: Math.atan2(dx, dz),
        armed: true,
        armTimer: 0,
        life: 1.2,
        fuseTimer: 0.9,
      });
      return;
    }

    setCooldown(2.8);
    const speed = 16;
    this.projectiles.push({
      id: `proj_${++this.projectileSeq}`,
      kind: 'tomato',
      ownerId: actorId,
      x: sx,
      y: sy,
      z: sz,
      vx: (dx / dist) * speed,
      vy: (dy / dist) * speed,
      vz: (dz / dist) * speed,
      rotY: Math.atan2(dx, dz),
      armed: true,
      armTimer: 0,
      life: 1.4,
    });
  }

  private updateFighterPreStep(f: FighterState, dt: number): void {
    const input = f.input;
    const prev = f.prevInput;

    if (!f.alive) {
      f.spectatorThrowCd = Math.max(0, f.spectatorThrowCd - dt);
      if (f.respawnTimer > 0) {
        f.respawnTimer = Math.max(0, f.respawnTimer - dt);
      }
      if (!f.isBot && this.phase === 'playing' && input.punch && !prev.punch && f.spectatorThrowCd <= 0) {
        this.spawnSpectatorItem(f);
      }
      return;
    }

    // Timers
    f.attackCooldown = Math.max(0, f.attackCooldown - dt);
    f.attackHitDelay = Math.max(0, f.attackHitDelay - dt);
    f.grabCooldown = Math.max(0, f.grabCooldown - dt);
    f.knockbackTimer = Math.max(0, f.knockbackTimer - dt);
    f.invulnTimer = Math.max(0, f.invulnTimer - dt);
    f.powerTimer = Math.max(0, f.powerTimer - dt);
    f.jumpBufferTimer = Math.max(0, f.jumpBufferTimer - dt);
    f.punchBufferTimer = Math.max(0, f.punchBufferTimer - dt);
    f.kickBufferTimer = Math.max(0, f.kickBufferTimer - dt);
    f.grabBufferTimer = Math.max(0, f.grabBufferTimer - dt);
    f.dodgeBufferTimer = Math.max(0, f.dodgeBufferTimer - dt);
    f.comboWindowTimer = Math.max(0, f.comboWindowTimer - dt);
    f.kickComboWindowTimer = Math.max(0, f.kickComboWindowTimer - dt);
    if (f.kickComboWindowTimer <= 0) f.kickComboStep = 0;
    f.weaponSwingWindowTimer = Math.max(0, f.weaponSwingWindowTimer - dt);
    if (f.weaponSwingWindowTimer <= 0) f.weaponSwingStep = 0;
    f.ledgeCooldown = Math.max(0, f.ledgeCooldown - dt);
    f.dodgeTimer = Math.max(0, f.dodgeTimer - dt);
    f.dodgeCooldown = Math.max(0, f.dodgeCooldown - dt);
    f.guardBrokenCd = Math.max(0, f.guardBrokenCd - dt);
    f.wallBounceCd = Math.max(0, f.wallBounceCd - dt);
    f.stumbleTimer = Math.max(0, f.stumbleTimer - dt);
    f.fallScreamCd = Math.max(0, f.fallScreamCd - dt);
    f.fogCoughCd = Math.max(0, f.fogCoughCd - dt);
    f.hearthWarmCd = Math.max(0, f.hearthWarmCd - dt);
    f.climbing = false;
    if (f.nunchuckComboTimer > 0) {
      f.nunchuckComboTimer = Math.max(0, f.nunchuckComboTimer - dt);
      if (f.nunchuckComboTimer <= 0) f.nunchuckCombo = 0;
    }
    if (f.exhausted) {
      f.exhaustedTimer = Math.max(0, f.exhaustedTimer - dt);
    }

    if (f.comboCountTimer > 0) {
      f.comboCountTimer = Math.max(0, f.comboCountTimer - dt);
      if (f.comboCountTimer <= 0) f.comboCount = 0;
    }
    if (f.lastHitTimer > 0) {
      f.lastHitTimer = Math.max(0, f.lastHitTimer - dt);
      if (f.lastHitTimer <= 0) {
        f.lastHitById = null;
        f.lastHitWeapon = null;
      }
    }

    if (f.frozenTimer > 0) {
      f.frozenTimer = Math.max(0, f.frozenTimer - dt);
    }
    if (f.shockedTimer > 0) {
      f.shockedTimer = Math.max(0, f.shockedTimer - dt);
    }
    f.body.linearDamping = f.frozenTimer > 0 ? 0.05 : 0.35;

    if (!f.grabbedById && f.struggleProgress > 0) {
      f.struggleProgress = Math.max(0, f.struggleProgress - 0.5 * dt);
    }

    if (f.emoteTimer > 0) {
      f.emoteTimer = Math.max(0, f.emoteTimer - dt);
      if (f.emoteTimer <= 0) {
        f.emote = null;
        f.speechText = null;
      }
    }

    if (f.ultActiveTimer > 0) {
      f.ultActiveTimer = Math.max(0, f.ultActiveTimer - dt);
      this.updateUltimateActive(f, dt);
    } else if (this.activeRoundRules === 'boss_raid' && this.customRules.enableUltimates !== false && !f.isDummy && f.action !== 'downed') {
      this.addUltCharge(f, 1.5 * dt);
    }

    // Downed teammate state in Boss Raid
    if (f.action === 'downed') {
      f.jumpBufferTimer = 0;
      f.punchBufferTimer = 0;
      f.kickBufferTimer = 0;
      f.grabBufferTimer = 0;
      f.dodgeBufferTimer = 0;
      f.attackHitDelay = 0;
      f.guarding = false;
      f.chargeTime = 0;
      f.chargeRatio = 0;
      f.downedTimer = Math.max(0, f.downedTimer - dt);
      f.tiltX = 1.25;
      f.tiltZ = Math.sin(this.tickSeq * 0.25) * 0.15;
      f.spinY = 0;
      f.body.velocity.x *= Math.exp(-8 * dt);
      f.body.velocity.z *= Math.exp(-8 * dt);

      const beingRevived = this.fighters.some(
        (other) =>
          other.id !== f.id &&
          other.alive &&
          other.action !== 'downed' &&
          other.action !== 'ko' &&
          other.input.grab &&
          Math.hypot(
            other.body.position.x - f.body.position.x,
            other.body.position.y - f.body.position.y,
            other.body.position.z - f.body.position.z,
          ) <= 2.3,
      );
      if (beingRevived) {
        f.reviveProgress = Math.min(1, f.reviveProgress + dt / 1.8);
        if (f.reviveProgress >= 1) {
          f.hp = 60;
          f.stamina = PHYSICS.MAX_STAMINA;
          f.action = 'idle';
          f.downedTimer = 0;
          f.reviveProgress = 0;
          f.invulnTimer = 1.6;
          f.tiltX = 0;
          f.tiltZ = 0;
          f.body.angularDamping = 0.95;
          f.body.wakeUp();
          this.emitEvent('revive', f.body.position.x, f.body.position.y + 0.8, f.body.position.z, {
            actorId: f.id,
            animal: f.animal,
            text: '💚 CỨU ĐỒNG ĐỘI!',
            intensity: 1.35,
          });
        }
      } else {
        f.reviveProgress = Math.max(0, f.reviveProgress - 0.12 * dt);
      }

      if (f.downedTimer <= 0 && f.action === 'downed') {
        f.alive = false;
        f.action = 'eliminated';
        if (f.body.world) this.world.removeBody(f.body);
        f.body.position.set(0, -50, 0);
      }
      return;
    }

    // Check KO state
    if (f.action === 'ko') {
      f.jumpBufferTimer = 0;
      f.punchBufferTimer = 0;
      f.kickBufferTimer = 0;
      f.grabBufferTimer = 0;
      f.dodgeBufferTimer = 0;
      f.attackHitDelay = 0;
      f.guarding = false;
      f.chargeTime = 0;
      f.chargeRatio = 0;
      const mashes = this.isMashTrigger(input, prev);
      if (mashes && f.koTimer > 0.85) {
        f.koTimer = Math.max(0.85, f.koTimer - 0.24);
      }
      if (f.grabbedById && mashes) {
        f.struggleProgress += 0.24;
        if (f.struggleProgress >= 1.0) {
          this.breakGrabEscape(f);
        }
      }

      const activeInput =
        (input.jump && !prev.jump) || Math.hypot(input.moveX, input.moveZ) > 0.35;
      // Slow wake while held overhead so carrier can actually throw, but still breakable
      const rate = f.grabbedById ? (f.koTimer > 0.8 ? 0.5 : 0.25) : activeInput ? 1.55 : 1.0;
      f.koTimer -= dt * rate;
      f.stamina = Math.min(PHYSICS.MAX_STAMINA, f.stamina + 18 * dt);
      f.tiltX = 1.35;
      f.tiltZ = Math.sin(f.koTimer * 6) * 0.25;
      f.spinY = 0;

      if (f.koTimer <= 0) {
        this.wakeFighter(f);
      }
      return;
    }

    // Awake grapple escape mash
    if (f.grabbedById && this.isMashTrigger(input, prev)) {
      f.struggleProgress += 0.24;
      if (f.struggleProgress >= 1.0) {
        this.breakGrabEscape(f);
      }
    }

    // Frozen state: ice slide, locked attacks, mash jump to break out early
    if (f.frozenTimer > 0) {
      f.jumpBufferTimer = 0;
      f.punchBufferTimer = 0;
      f.kickBufferTimer = 0;
      f.grabBufferTimer = 0;
      f.dodgeBufferTimer = 0;
      f.attackHitDelay = 0;
      f.guarding = false;
      f.chargeTime = 0;
      f.chargeRatio = 0;
      if (input.jump && !prev.jump) {
        f.frozenTimer = Math.max(0, f.frozenTimer - 0.38);
      }
      f.body.linearDamping = f.frozenTimer > 0 ? 0.05 : 0.35;
      f.ledgeGrabbing = false;
      f.stamina = Math.min(PHYSICS.MAX_STAMINA, f.stamina + 15 * dt);
      f.tiltX *= Math.exp(-8 * dt);
      f.tiltZ *= Math.exp(-8 * dt);
      if (f.frozenTimer > 0) return;
    }

    // Electric shock / Parry stagger state: jitter stun
    if (f.shockedTimer > 0) {
      f.jumpBufferTimer = 0;
      f.punchBufferTimer = 0;
      f.kickBufferTimer = 0;
      f.grabBufferTimer = 0;
      f.dodgeBufferTimer = 0;
      f.attackHitDelay = 0;
      f.guarding = false;
      f.chargeTime = 0;
      f.chargeRatio = 0;
      f.ledgeGrabbing = false;
      f.tiltZ = Math.sin(this.tickSeq * 1.9) * 0.28;
      if (this.tickSeq % 4 === 0 && f.body.world) {
        f.body.velocity.x += (Math.random() - 0.5) * 0.9;
        f.body.velocity.z += (Math.random() - 0.5) * 0.9;
      }
      return;
    }

    // Record fresh action input buffers only when fighter is actionable (never during KO/downed/frozen/shocked mash)
    if (input.jump && !prev.jump) {
      f.jumpBufferTimer = 0.11;
    }
    if (input.punch && !prev.punch) {
      f.punchBufferTimer = 0.16;
    }
    if (input.dropkick && !prev.dropkick) {
      f.kickBufferTimer = 0.16;
    }
    if (input.grab && !prev.grab) {
      f.grabBufferTimer = 0.12;
    }
    if (input.dodge && !prev.dodge) {
      f.dodgeBufferTimer = 0.12;
    }

    // Ledge grab hold & climb
    if (f.ledgeGrabbing) {
      f.stamina = Math.max(0, f.stamina - 14 * dt);
      f.facing = Math.atan2(f.ledgeInX, f.ledgeInZ);
      f.action = 'ledge_grab';
      f.body.velocity.set(0, 0, 0);
      this.scratchForce.set(0, -this.world.gravity.y * PHYSICS.FIGHTER_MASS, 0);
      f.body.applyForce(this.scratchForce, f.body.position);

      const inwardDot = input.moveX * f.ledgeInX + input.moveZ * f.ledgeInZ;
      if (f.jumpBufferTimer > 0 || (input.jump && inwardDot > 0.45)) {
        f.ledgeGrabbing = false;
        f.ledgeCooldown = 0.35;
        f.jumpBufferTimer = 0;
        f.action = 'jump';
        f.actionTimer = 0.28;
        f.body.velocity.set(f.ledgeInX * 4.8, 8.4, f.ledgeInZ * 4.8);
        f.body.wakeUp();
        this.getOrCreateStats(f.id).ledgeSaves += 1;
        this.emitEvent('ledge', f.body.position.x, f.body.position.y + 0.5, f.body.position.z, {
          actorId: f.id,
          animal: f.animal,
          text: 'LEO LÊN!',
        });
        return;
      }

      if (f.stamina <= 0 || !input.grab) {
        f.ledgeGrabbing = false;
        f.ledgeCooldown = 0.35;
        f.action = 'jump';
      }
      return;
    }

    // Detect ledge grab latch when falling just past an edge
    const py = f.body.position.y;
    if (
      !f.grounded &&
      f.ledgeCooldown <= 0 &&
      f.body.velocity.y < 1.5 &&
      !f.grabbedById &&
      !f.grabTargetId &&
      !f.carriedCrateId &&
      !f.weaponId &&
      input.grab &&
      f.stamina > 5 &&
      py >= -1.25 &&
      py <= 0.35
    ) {
      const px = f.body.position.x;
      const pz = f.body.position.z;
      if (!this.arena.isOverSafeGround(px, pz, 0)) {
        let sumX = 0;
        let sumZ = 0;
        let firstUx = 0;
        let firstUz = 0;
        let hitCount = 0;
        for (let k = 0; k < 8; k++) {
          const theta = (k * Math.PI) / 4;
          const ux = Math.cos(theta);
          const uz = Math.sin(theta);
          if (this.arena.isOverSafeGround(px + ux * 1.2, pz + uz * 1.2, 0)) {
            if (hitCount === 0) {
              firstUx = ux;
              firstUz = uz;
            }
            sumX += ux;
            sumZ += uz;
            hitCount += 1;
          }
        }
        if (hitCount > 0) {
          const magSum = Math.hypot(sumX, sumZ);
          f.ledgeInX = magSum > 0.1 ? sumX / magSum : firstUx;
          f.ledgeInZ = magSum > 0.1 ? sumZ / magSum : firstUz;
          f.ledgeGrabbing = true;
          f.action = 'ledge_grab';
          f.facing = Math.atan2(f.ledgeInX, f.ledgeInZ);
          f.body.velocity.set(0, 0, 0);
          this.scratchForce.set(0, -this.world.gravity.y * PHYSICS.FIGHTER_MASS, 0);
          f.body.applyForce(this.scratchForce, f.body.position);
          return;
        }
      }
    }

    // Emote & callout speech bubble check
    if (input.emote && !f.grabTargetId && !f.carriedCrateId) {
      f.emote = input.emote;
      f.emoteTimer = 1.6;
      const bubble = CALLOUT_BUBBLES[input.emote];
      f.speechText = bubble ? bubble.text : null;
      this.emitEvent('emote', f.body.position.x, f.body.position.y + 0.8, f.body.position.z, {
        actorId: f.id,
        animal: f.animal,
        text: bubble ? bubble.text : input.emote,
      });
    }

    // Normalize movement vector
    let mx = input.moveX;
    let mz = input.moveZ;
    const mag = Math.hypot(mx, mz);
    if (mag < 0.08) {
      mx = 0;
      mz = 0;
    } else if (mag > 1) {
      mx /= mag;
      mz /= mag;
    }
    const hasMove = mag >= 0.08;

    const isTurbo = this.activeMutator?.id === 'turbo';
    const isCarrying =
      (f.action === 'carrying' || f.action === 'dragging') &&
      (f.grabTargetId !== null || f.carriedCrateId !== null || f.carriedCandyId !== null);
    const isGrabbing =
      (f.action === 'grabbing' || f.action === 'dragging') && f.grabTargetId !== null;
    const isSprinting =
      input.sprint &&
      hasMove &&
      !f.exhausted &&
      !f.swimming &&
      (isTurbo || f.stamina > 0) &&
      !isCarrying &&
      !isGrabbing;

    // Anchor pillar hold (blackhole)
    if (f.anchoredPropId) {
      const prop = this.mapProps.find((p) => p.id === f.anchoredPropId);
      const pDist = prop
        ? Math.hypot(prop.x - f.body.position.x, prop.z - f.body.position.z)
        : 99;
      if (!prop || !input.grab || pDist > 2.05 || (f.stamina <= 0 && !isTurbo)) {
        f.anchoredPropId = null;
        if (f.action === 'anchored') f.action = 'idle';
      } else {
        if (!isTurbo) f.stamina = Math.max(0, f.stamina - 4.5 * dt);
        this.checkTriggerExhaustion(f, isTurbo);
        f.action = 'anchored';
        f.facing = Math.atan2(prop.x - f.body.position.x, prop.z - f.body.position.z);
        prop.activeTimer = Math.max(prop.activeTimer ?? 0, 0.25);
        const rx = f.body.position.x - prop.x;
        const rz = f.body.position.z - prop.z;
        const rd = Math.hypot(rx, rz);
        if (rd > 0.95) {
          f.body.velocity.x += (-rx / rd) * 18 * dt;
          f.body.velocity.z += (-rz / rd) * 18 * dt;
        }
        f.body.velocity.x *= 0.65;
        f.body.velocity.z *= 0.65;
        return;
      }
    }

    // Cold-water swimming detection & hypothermia chill
    const waterY = this.customRules.enableColdSwim ? (this.arena.getWaterSurfaceY?.() ?? null) : null;
    if (waterY !== null && !f.grabbedById && !f.ledgeGrabbing) {
      const px = f.body.position.x;
      const pyPos = f.body.position.y;
      const pz = f.body.position.z;
      const radialDist = Math.hypot(px, pz);
      const killY = MAPS[this.currentMap].killY;
      const surfY = this.arena.getSurfaceY(px, pz);
      const floodedDeck = surfY !== null && waterY > surfY + 0.25;

      if (!f.swimming) {
        if (
          pyPos <= waterY + 0.15 &&
          radialDist <= 24 &&
          pyPos >= killY - 3.5 &&
          (floodedDeck || !this.arena.isOverSafeGround(px, pz, 0))
        ) {
          f.swimming = true;
          f.grounded = false;
          f.coyoteTimer = 0;
          f.action = 'swim';
          this.releaseGrab(f);
          this.emitEvent('swimSplash', px, waterY, pz, {
            actorId: f.id,
            animal: f.animal,
            text: '🌊 BÌ BÕM!',
            intensity: 1.0,
          });
        }
      }

      if (f.swimming) {
        if (surfY !== null && !floodedDeck && pyPos > surfY + 0.18) {
          f.swimming = false;
        } else {
          // Buoyant waterline spring + counter-gravity
          this.scratchForce.set(0, -this.world.gravity.y * PHYSICS.FIGHTER_MASS, 0);
          f.body.applyForce(this.scratchForce, f.body.position);
          const targetSwimY = waterY - 0.15;
          f.body.velocity.y += ((targetSwimY - pyPos) * 14 - f.body.velocity.y * 3.5) * dt;
          f.action = 'swim';
          f.chillProgress = Math.min(
            1,
            f.chillProgress + dt / (this.currentMap === 'iceberg' ? 3.0 : 4.5),
          );

          // Paddle at 0.52x speed
          const paddleSpeed = 5.6 * 0.52 * (f.exhausted ? 0.65 : 1.0);
          if (hasMove) {
            f.facing = Math.atan2(mx, mz);
            f.body.velocity.x += (mx * paddleSpeed - f.body.velocity.x) * Math.min(1, 10 * dt);
            f.body.velocity.z += (mz * paddleSpeed - f.body.velocity.z) * Math.min(1, 10 * dt);
          } else {
            f.body.velocity.x *= Math.exp(-5 * dt);
            f.body.velocity.z *= Math.exp(-5 * dt);
          }

          // Climb out onto safe ledge using jump + grab
          if ((input.jump || f.jumpBufferTimer > 0) && input.grab) {
            for (let k = 0; k < 8; k++) {
              const theta = (k * Math.PI) / 4;
              const ux = Math.cos(theta);
              const uz = Math.sin(theta);
              const tx = px + ux * 1.9;
              const tz = pz + uz * 1.9;
              const destSurf = this.arena.getSurfaceY(tx, tz);
              if (
                this.arena.isOverSafeGround(tx, tz, 0) &&
                destSurf !== null &&
                waterY <= destSurf + 0.2
              ) {
                f.swimming = false;
                f.climbing = true;
                f.action = 'climb';
                f.actionTimer = 0.28;
                f.jumpBufferTimer = 0;
                f.ledgeCooldown = 0.35;
                f.facing = Math.atan2(ux, uz);
                f.body.velocity.set(ux * 6.5, 9.2, uz * 6.5);
                f.body.wakeUp();
                this.emitEvent('ledge', px, pyPos + 0.5, pz, {
                  actorId: f.id,
                  animal: f.animal,
                  text: 'LEO LÊN!',
                });
                break;
              }
            }
          }
          return;
        }
      }
    } else if (f.swimming) {
      f.swimming = false;
    }

    if (!f.swimming && f.chillProgress > 0 && this.currentMap !== 'north_pole') {
      f.chillProgress = Math.max(0, f.chillProgress - dt * 0.45);
    }

    // Free wall/pillar climbing when holding grab + jump adjacent to vertical obstacles
    if (
      input.grab &&
      input.jump &&
      !isCarrying &&
      !isGrabbing &&
      !f.weaponId &&
      !f.grabbedById &&
      !f.exhausted &&
      f.stamina > 4
    ) {
      const climbWall = this.findAdjacentClimbWall(
        f.body.position.x,
        f.body.position.y,
        f.body.position.z,
      );
      if (climbWall) {
        f.climbing = true;
        f.action = 'climb';
        f.actionTimer = 0.16;
        f.grounded = false;
        if (!isTurbo) f.stamina = Math.max(0, f.stamina - 14 * dt);
        this.checkTriggerExhaustion(f, isTurbo);
        this.scratchForce.set(0, -this.world.gravity.y * PHYSICS.FIGHTER_MASS, 0);
        f.body.applyForce(this.scratchForce, f.body.position);
        f.body.velocity.y = 3.4;
        if (f.body.position.y >= climbWall.maxY - 0.12) {
          const dx = climbWall.x - f.body.position.x;
          const dz = climbWall.z - f.body.position.z;
          const d = Math.hypot(dx, dz) || 1;
          f.body.velocity.x = (dx / d) * 4.4;
          f.body.velocity.z = (dz / d) * 4.4;
          f.body.velocity.y = 4.6;
        }
        return;
      }
    }

    if (isTurbo) {
      f.stamina = PHYSICS.MAX_STAMINA;
      f.exhausted = false;
      f.exhaustedTimer = 0;
    } else if (isSprinting) {
      f.stamina = Math.max(0, f.stamina - 22 * dt);
    } else if (isGrabbing) {
      f.stamina = Math.max(0, f.stamina - 16 * dt);
    } else if (isCarrying) {
      f.stamina = Math.max(0, f.stamina - 8 * dt);
    } else {
      const regen = f.exhausted ? (hasMove ? 14 : 20) : hasMove ? 22 : 30;
      f.stamina = Math.min(PHYSICS.MAX_STAMINA, f.stamina + regen * dt);
    }
    this.checkTriggerExhaustion(f, isTurbo);
    if (f.exhausted && f.exhaustedTimer <= 0 && f.stamina >= 35) {
      f.exhausted = false;
    }

    // Dodge roll trigger (supports 120ms input buffer + Perfect Dodge skill reward)
    if (
      ((input.dodge && !prev.dodge) || f.dodgeBufferTimer > 0) &&
      !f.guarding &&
      f.action !== 'parry' &&
      f.dodgeCooldown <= 0 &&
      !f.exhausted &&
      !isCarrying &&
      !isGrabbing &&
      !f.grabbedById &&
      f.action !== 'dodge' &&
      f.action !== 'dropkick' &&
      f.action !== 'headbutt' &&
      (isTurbo || f.stamina >= 12)
    ) {
      f.dodgeBufferTimer = 0;
      if (!isTurbo) f.stamina = Math.max(0, f.stamina - 12);
      const ddx = hasMove ? mx : Math.sin(f.facing);
      const ddz = hasMove ? mz : Math.cos(f.facing);
      f.facing = Math.atan2(ddx, ddz);
      f.action = 'dodge';
      f.actionTimer = 0.28;
      f.dodgeTimer = 0.22;
      f.dodgeCooldown = 1.15;
      f.guarding = false;
      f.chargeTime = 0;
      f.chargeRatio = 0;
      f.body.velocity.x = ddx * 9.6;
      f.body.velocity.z = ddz * 9.6;
      if (f.grounded) f.body.velocity.y = Math.max(f.body.velocity.y, 1.5);
      f.body.wakeUp();

      const nearThreat =
        this.fighters.some(
          (other) =>
            other.id !== f.id &&
            other.alive &&
            !this.isFriendly(f, other) &&
            (other.action === 'punch' || other.action === 'headbutt' || other.action === 'dropkick' || other.action === 'charge') &&
            Math.hypot(other.body.position.x - f.body.position.x, other.body.position.z - f.body.position.z) < 3.4,
        ) ||
        this.weapons.some(
          (w) =>
            w.type === 'bomb' &&
            w.fuseTimer > 0 &&
            Math.hypot(w.x - f.body.position.x, w.z - f.body.position.z) < 3.6,
        );

      if (nearThreat) {
        f.stamina = Math.min(PHYSICS.MAX_STAMINA, f.stamina + 20);
        this.addUltCharge(f, 14);
        f.dodgeCooldown = Math.max(0.45, f.dodgeCooldown - 0.45);
      }

      this.emitEvent('dodge', f.body.position.x, f.body.position.y + 0.5, f.body.position.z, {
        actorId: f.id,
        animal: f.animal,
        text: nearThreat ? '⚡ NÉ ĐỈNH!' : undefined,
        intensity: nearThreat ? 1.2 : 1.0,
      });
      return;
    }

    // Bubble Guard & Perfect Parry state
    const wantsGuard =
      Boolean(input.guard) &&
      f.guardBrokenCd <= 0 &&
      f.guardHp > 4 &&
      !isCarrying &&
      !isGrabbing &&
      !f.grabbedById &&
      f.action !== 'dodge' &&
      f.action !== 'dropkick' &&
      f.action !== 'headbutt' &&
      f.action !== 'parry';

    if (wantsGuard) {
      if (!f.guarding) {
        f.guarding = true;
        f.guardElapsed = 0;
      } else {
        f.guardElapsed += dt;
      }
      f.guardHp = Math.max(0, f.guardHp - 4.5 * dt);
      f.action = 'guard';
      f.chargeTime = 0;
      f.chargeRatio = 0;
      if (f.guardHp <= 0) {
        f.guarding = false;
        f.guardBrokenCd = 3.0;
        f.action = 'idle';
      }
    } else {
      if (f.guarding) {
        f.guarding = false;
        if (f.action === 'guard') f.action = 'idle';
      }
      f.guardHp = Math.min(100, f.guardHp + 14 * dt);
    }

    // Smooth facing update
    if (hasMove && f.action !== 'dropkick' && f.action !== 'headbutt' && f.action !== 'dodge') {
      const targetFacing = Math.atan2(mx, mz);
      let diff = targetFacing - f.facing;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      f.facing += diff * Math.min(1, 14 * dt);
    }

    // Horizontal movement control
    const powerSpeedMult = f.powerTimer > 0 ? 1.18 : 1.0;
    const turboSpeedMult = isTurbo ? 1.35 : 1.0;
    const exhaustedSpeedMult = f.exhausted ? 0.58 : 1.0;
    let carrySpeedMult = isCarrying ? 0.82 : isGrabbing ? 0.72 : 1.0;
    if (f.carriedCandyId) {
      const carriedCandy = this.candies.find((c) => c.id === f.carriedCandyId);
      const sameTeamCarriers = carriedCandy
        ? carriedCandy.carrierIds.filter((cid) => {
            const cf = this.fighterMap.get(cid);
            return cf && cf.alive && (!f.team || cf.team === f.team);
          }).length
        : 1;
      carrySpeedMult = sameTeamCarriers >= 2 ? 1.3 : 0.6;
    }
    const stanceSpeedMult =
      f.guarding || f.action === 'charge' ? 0.48 : 1.0;
    const ultSpeedMult =
      f.ultActiveTimer > 0
        ? f.animal === 'golden'
          ? 1.45
          : f.animal === 'corgi'
            ? 1.35
            : 1.15
        : 1.0;
    const sprintMult = isSprinting ? PHYSICS.SPRINT_MULTIPLIER : 1.0;
    const maxMoveSpeed =
      5.6 *
      sprintMult *
      powerSpeedMult *
      turboSpeedMult *
      exhaustedSpeedMult *
      carrySpeedMult *
      stanceSpeedMult *
      ultSpeedMult;

    const isLowFrictionMap = this.currentMap === 'iceberg' || this.currentMap === 'ice_rink';
    if (f.action !== 'dropkick' && f.action !== 'headbutt' && f.action !== 'dodge') {
      if (hasMove) {
        const desiredVx = mx * maxMoveSpeed;
        const desiredVz = mz * maxMoveSpeed;
        const curVx = f.body.velocity.x;
        const curVz = f.body.velocity.z;
        const curHSpeed = Math.hypot(curVx, curVz);
        const oppDot = curHSpeed > 0.35 ? (mx * curVx + mz * curVz) / curHSpeed : 0;
        const turnaroundMult = !isLowFrictionMap && oppDot < -0.2 ? 1.42 : 1.0;
        const accel =
          PHYSICS.MOVE_ACCEL *
          turnaroundMult *
          (isTurbo ? 1.45 : 1.0) *
          (f.grounded ? (isLowFrictionMap ? 0.58 : 1.0) : 0.44);
        const dvx = desiredVx - curVx;
        const dvz = desiredVz - curVz;
        const dMag = Math.hypot(dvx, dvz);
        const maxStep = accel * dt;
        if (dMag > 1e-4) {
          const scale = Math.min(1, maxStep / dMag);
          f.body.velocity.x += dvx * scale;
          f.body.velocity.z += dvz * scale;
        }
      } else if (f.grounded && f.knockbackTimer <= 0 && !isLowFrictionMap) {
        const damp = Math.exp(-9 * dt);
        f.body.velocity.x *= damp;
        f.body.velocity.z *= damp;
      }
    }

    // Jump with coyote time & input buffer
    if (
      f.jumpBufferTimer > 0 &&
      f.coyoteTimer > 0 &&
      !f.guarding &&
      f.action !== 'dropkick' &&
      f.action !== 'headbutt' &&
      f.action !== 'dodge'
    ) {
      const lowGravJump = this.activeMutator?.id === 'low_gravity' ? 1.15 : 1.0;
      f.body.velocity.y = PHYSICS.JUMP_VELOCITY * (isCarrying ? 0.88 : 1.0) * lowGravJump;
      f.grounded = false;
      f.coyoteTimer = 0;
      f.jumpBufferTimer = 0;
      if (f.action === 'idle' || f.action === 'run') {
        f.action = 'jump';
        f.actionTimer = 0.22;
      }
    }

    // Carrying / Grabbing interaction
    if (isCarrying) {
      this.handleCarrying(f, input, prev);
      return;
    }
    if (isGrabbing) {
      this.handleGrappling(f, input, prev);
      return;
    }
    if (f.guarding || f.action === 'dodge' || f.action === 'parry') {
      return;
    }

    // Holding grab near downed ally in Boss Raid -> revive!
    if (input.grab && this.activeRoundRules === 'boss_raid') {
      const downedAlly = this.fighters.find(
        (other) =>
          other.id !== f.id &&
          other.alive &&
          other.action === 'downed' &&
          Math.hypot(
            other.body.position.x - f.body.position.x,
            other.body.position.y - f.body.position.y,
            other.body.position.z - f.body.position.z,
          ) <= 2.3,
      );
      if (downedAlly) {
        f.action = 'reviving';
        f.facing = Math.atan2(
          downedAlly.body.position.x - f.body.position.x,
          downedAlly.body.position.z - f.body.position.z,
        );
        f.body.velocity.x *= 0.65;
        f.body.velocity.z *= 0.65;
        return;
      }
    }
    if (f.action === 'reviving') {
      f.action = 'idle';
    }

    // Animal Ultimate activation (`input.ult` at 100%)
    if (
      input.ult &&
      !prev.ult &&
      this.customRules.enableUltimates !== false &&
      f.ultCharge >= 100 &&
      f.ultActiveTimer <= 0 &&
      !isCarrying &&
      !isGrabbing &&
      !f.grabbedById
    ) {
      this.activateUltimate(f);
      return;
    }

    // Plaza Gacha kiosk quick interact with grab or punch near kiosk
    if (
      (this.activeRoundRules === 'plaza' || this.currentMap === 'plaza') &&
      ((input.grab && !prev.grab) || (input.punch && !prev.punch))
    ) {
      const kiosk = this.arena.getPlazaGachaPos?.();
      if (
        kiosk &&
        Math.hypot(f.body.position.x - kiosk.x, f.body.position.z - kiosk.z) <= kiosk.radius
      ) {
        if (this.triggerPlazaInteract(f.id)) return;
      }
    }

    // Press/Hold grab when empty-handed or near weapon/crate/prop (supports 120ms buffer + gentle auto-aim)
    const grabBuffered = f.grabBufferTimer > 0;
    if (input.grab || grabBuffered) {
      if ((!prev.grab || grabBuffered) && !f.weaponId) {
        this.applyMeleeAutoAim(f, hasMove, mx, mz);
      }
      const grabbed = this.tryGrabOrPickup(f, !prev.grab || grabBuffered);
      if (grabbed) {
        f.grabBufferTimer = 0;
        return;
      }
    }

    // Combat actions (edge triggered)
    let fx = Math.sin(f.facing);
    let fz = Math.cos(f.facing);

    const jumpPunchAirDropkick = !f.grounded && input.jump && input.punch && !prev.punch;
    const dropkickTrigger =
      (input.dropkick && !prev.dropkick) || f.kickBufferTimer > 0 || jumpPunchAirDropkick;

    if (dropkickTrigger && f.attackCooldown <= 0 && f.action !== 'dropkick' && f.action !== 'headbutt') {
      this.applyMeleeAutoAim(f, hasMove, mx, mz);
      fx = Math.sin(f.facing);
      fz = Math.cos(f.facing);
      const horizSpeed = Math.hypot(f.body.velocity.x, f.body.velocity.z);
      const isSongPhi =
        jumpPunchAirDropkick ||
        !f.grounded ||
        input.sprint ||
        horizSpeed >= 4.0 ||
        (f.kickComboWindowTimer > 0 && f.kickComboStep >= 2);

      let kickVariant: CombatMoveVariant;
      if (isSongPhi) {
        kickVariant = 2;
        f.kickComboStep = 0;
        f.kickComboWindowTimer = 0;
      } else if (f.kickComboWindowTimer > 0 && f.kickComboStep === 1) {
        kickVariant = 1;
        f.kickComboStep = 2;
        f.kickComboWindowTimer = 1.15;
      } else {
        kickVariant = 0;
        f.kickComboStep = 1;
        f.kickComboWindowTimer = 1.05;
      }

      f.punchBufferTimer = 0;
      f.kickBufferTimer = 0;
      f.chargeTime = 0;
      f.chargeRatio = 0;
      f.throwFollowThrough = false;
      f.action = 'dropkick';
      f.moveVariant = kickVariant;
      f.attackHitIds.clear();

      if (kickVariant === 2) {
        // Iconic Party Animals Flying Double-Leg Dropkick ("SONG PHI CƯỚC!")
        f.actionTimer = 0.62;
        f.attackCooldown = 1.05;
        f.attackHitDelay = 0.05;
        f.body.velocity.x = fx * 13.8 + f.body.velocity.x * 0.22;
        f.body.velocity.z = fz * 13.8 + f.body.velocity.z * 0.22;
        f.body.velocity.y = Math.max(f.body.velocity.y, 0) + (f.grounded ? 6.8 : 3.6);
        f.grounded = false;
        f.coyoteTimer = 0;
        this.emitEvent('dropkick', f.body.position.x, f.body.position.y, f.body.position.z, {
          actorId: f.id,
          animal: f.animal,
          moveVariant: 2,
          text: 'SONG PHI CƯỚC!',
          intensity: 1.45,
        });
      } else if (kickVariant === 1) {
        // Spinning Roundhouse Kick ("ĐÁ XOAY!") — grounded pivot with clean 360° S-curve spin
        f.actionTimer = 0.46;
        f.attackCooldown = 0.54;
        f.attackHitDelay = 0.065;
        f.spinY = 0;
        f.body.velocity.x = f.body.velocity.x * 0.35 + fx * 4.2;
        f.body.velocity.z = f.body.velocity.z * 0.35 + fz * 4.2;
        this.emitEvent('dropkick', f.body.position.x, f.body.position.y, f.body.position.z, {
          actorId: f.id,
          animal: f.animal,
          moveVariant: 1,
          text: 'ĐÁ XOAY!',
          intensity: 1.2,
        });
      } else {
        // Grounded Front Snap Kick ("ĐÁ THẲNG!")
        f.actionTimer = 0.38;
        f.attackCooldown = 0.44;
        f.attackHitDelay = 0.055;
        f.body.velocity.x = f.body.velocity.x * 0.35 + fx * 3.8;
        f.body.velocity.z = f.body.velocity.z * 0.35 + fz * 3.8;
        this.emitEvent('dropkick', f.body.position.x, f.body.position.y, f.body.position.z, {
          actorId: f.id,
          animal: f.animal,
          moveVariant: 0,
          text: 'ĐÁ THẲNG!',
          intensity: 1.0,
        });
      }
      return;
    }

    if (input.headbutt && !prev.headbutt && f.attackCooldown <= 0 && f.action !== 'dropkick' && f.action !== 'headbutt') {
      this.applyMeleeAutoAim(f, hasMove, mx, mz);
      fx = Math.sin(f.facing);
      fz = Math.cos(f.facing);
      f.kickBufferTimer = 0;
      f.attackHitDelay = 0;
      f.chargeTime = 0;
      f.chargeRatio = 0;
      f.action = 'headbutt';
      f.actionTimer = 0.34;
      f.attackCooldown = 0.92;
      f.attackHitIds.clear();
      f.body.velocity.x += fx * 9.5;
      f.body.velocity.z += fz * 9.5;
      if (f.grounded) {
        f.body.velocity.y = Math.max(f.body.velocity.y, 2.2);
      }
      this.emitEvent('headbutt', f.body.position.x, f.body.position.y, f.body.position.z, {
        actorId: f.id,
        animal: f.animal,
      });
      return;
    }

    // Immediate non-chargeable specials/bombs on rising or buffered punch
    const freshOrBufferedSpecial = (input.punch && !prev.punch) || f.punchBufferTimer > 0;
    if (freshOrBufferedSpecial && f.attackCooldown <= 0) {
      if (this.tryActivateInteractiveProp(f)) {
        f.punchBufferTimer = 0;
        f.action = 'punch';
        f.moveVariant = 0;
        f.actionTimer = 0.24;
        f.attackCooldown = 0.41;
        f.throwFollowThrough = true;
        return;
      }

      if ((f.weaponType === 'bomb' || f.weaponType === 'sticky_bomb') && f.weaponId) {
        f.punchBufferTimer = 0;
        this.applyMeleeAutoAim(f, hasMove, mx, mz);
        fx = Math.sin(f.facing);
        fz = Math.cos(f.facing);
        if (f.weaponType === 'sticky_bomb') {
          this.fireSpecialWeapon(f, fx, fz);
        } else {
          this.throwHeldWeapon(f, 13.5, 6.2);
          f.action = 'punch';
          f.moveVariant = 0;
          f.actionTimer = 0.24;
          f.attackCooldown = 0.45;
          f.throwFollowThrough = true;
        }
        return;
      }

      if (
        (f.weaponType === 'freeze' ||
          f.weaponType === 'taser' ||
          f.weaponType === 'plunger' ||
          f.weaponType === 'banana') &&
        f.action !== 'dropkick' &&
        f.action !== 'headbutt'
      ) {
        f.punchBufferTimer = 0;
        this.applyMeleeAutoAim(f, hasMove, mx, mz);
        fx = Math.sin(f.facing);
        fz = Math.cos(f.facing);
        this.fireSpecialWeapon(f, fx, fz);
        return;
      }
    }

    // Continuous Leaf Blower wind cone while punch is held
    if (
      f.weaponType === 'leaf_blower' &&
      f.weaponId &&
      input.punch &&
      f.attackCooldown <= 0 &&
      f.action !== 'dropkick' &&
      f.action !== 'headbutt'
    ) {
      this.fireSpecialWeapon(f, fx, fz);
      return;
    }

    // Melee / Barehand: tap (<0.22s) fires normal crisp punch; hold (>=0.22s..1.05s) charges Heavy Smash; supports 160ms buffer!
    const isMeleeCapable =
      !f.weaponType ||
      f.weaponType === 'pan' ||
      f.weaponType === 'bat' ||
      f.weaponType === 'mallet' ||
      f.weaponType === 'nunchucks' ||
      f.weaponType === 'shovel';

    if (
      isMeleeCapable &&
      f.attackCooldown <= 0 &&
      f.action !== 'dropkick' &&
      f.action !== 'headbutt'
    ) {
      if (input.punch && f.chargeTime < 1.35) {
        f.punchBufferTimer = 0;
        f.chargeTime += dt;
        if (f.chargeTime >= 0.14) {
          f.action = 'charge';
          f.chargeRatio = Math.max(0, Math.min(1, (f.chargeTime - 0.22) / (1.05 - 0.22)));
        }
        if (f.chargeTime < 1.35) {
          return;
        }
      }

      const bufferedTap = !input.punch && f.punchBufferTimer > 0 && f.chargeTime === 0;
      if (bufferedTap || (f.chargeTime > 0 && (!input.punch || f.chargeTime >= 1.35))) {
        const ratio =
          f.chargeTime >= 0.22
            ? Math.max(0, Math.min(1, (f.chargeTime - 0.22) / (1.05 - 0.22)))
            : 0;
        f.punchBufferTimer = 0;
        f.chargeTime = 0;
        f.chargeRatio = 0;
        this.applyMeleeAutoAim(f, hasMove, mx, mz);
        fx = Math.sin(f.facing);
        fz = Math.cos(f.facing);
        this.launchMeleePunch(f, fx, fz, input.sprint, ratio);
      }
    } else if (f.chargeTime > 0) {
      f.chargeTime = 0;
      f.chargeRatio = 0;
      if (f.action === 'charge') f.action = 'idle';
    }
  }

  private applyMeleeAutoAim(
    f: FighterState,
    hasMove: boolean,
    mx: number,
    mz: number,
  ): void {
    const fx = Math.sin(f.facing);
    const fz = Math.cos(f.facing);
    if (hasMove && mx * fx + mz * fz < -0.25) {
      return;
    }
    const maxCos = Math.cos((22 * Math.PI) / 180);
    const px = f.body.position.x;
    const py = f.body.position.y;
    const pz = f.body.position.z;
    let bestDist = Infinity;
    let bestDx = 0;
    let bestDz = 0;

    for (const t of this.fighters) {
      if (t.id === f.id || !t.alive || t.action === 'downed' || this.isFriendly(f, t)) continue;
      const dx = t.body.position.x - px;
      const dy = Math.abs(t.body.position.y - py);
      const dz = t.body.position.z - pz;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.08 || dist > 2.45 || dy > 1.8) continue;
      const dot = (dx * fx + dz * fz) / dist;
      if (dot >= maxCos && dist < bestDist) {
        bestDist = dist;
        bestDx = dx;
        bestDz = dz;
      }
    }

    if (this.bossState && this.bossState.hp > 0) {
      const dx = this.bossState.x - px;
      const dz = this.bossState.z - pz;
      const dist = Math.hypot(dx, dz);
      if (dist >= 0.1 && dist <= 3.6) {
        const dot = (dx * fx + dz * fz) / dist;
        if (dot >= maxCos && dist < bestDist) {
          bestDist = dist;
          bestDx = dx;
          bestDz = dz;
        }
      }
    }

    if (bestDist < Infinity) {
      f.facing = Math.atan2(bestDx, bestDz);
    }
  }

  private launchMeleePunch(
    f: FighterState,
    fx: number,
    fz: number,
    sprintingInput: boolean,
    chargeRatio: number,
  ): void {
    f.attackHitIds.clear();
    f.kickBufferTimer = 0;
    f.swingConsumedDurability = false;
    f.malletAoeDone = false;
    f.throwFollowThrough = false;
    f.sprintPunchBoost = false;
    f.pendingChargeMult = chargeRatio > 0 ? 1.0 + 1.15 * chargeRatio : 1.0;

    if (!f.weaponType) {
      f.comboStep = (f.comboWindowTimer > 0 && f.comboStep < 3 ? f.comboStep + 1 : 1) as 1 | 2 | 3;
      f.comboWindowTimer = f.comboStep === 3 ? 0 : 0.95;
      if (f.comboStep === 1) {
        f.punchHand = 'left';
        f.moveVariant = 0;
        f.actionTimer = 0.3;
        f.attackCooldown = 0.36;
        f.attackHitDelay = 0.05;
      } else if (f.comboStep === 2) {
        f.punchHand = 'right';
        f.moveVariant = 1;
        f.actionTimer = 0.32;
        f.attackCooldown = 0.38;
        f.attackHitDelay = 0.055;
        if (f.grounded) {
          f.body.velocity.x += fx * 2.2;
          f.body.velocity.z += fz * 2.2;
        }
      } else {
        f.punchHand = 'right';
        f.moveVariant = 2;
        f.actionTimer = 0.42;
        f.attackCooldown = 0.54;
        f.attackHitDelay = 0.065;
        if (f.grounded) {
          f.body.velocity.x += fx * 3.0;
          f.body.velocity.z += fz * 3.0;
          f.body.velocity.y = Math.max(f.body.velocity.y, 2.0);
        }
      }
    } else {
      f.comboStep = 0;
      f.comboWindowTimer = 0;
      f.attackHitDelay = 0;
      f.weaponSwingStep = (
        f.weaponSwingWindowTimer > 0 ? (f.weaponSwingStep + 1) % 3 : 0
      ) as CombatMoveVariant;
      f.weaponSwingWindowTimer = 0.95;
      f.moveVariant = f.weaponSwingStep;
      f.punchHand = 'right';
      f.actionTimer =
        f.weaponType === 'mallet'
          ? 0.34
          : f.weaponType === 'bat' || f.weaponType === 'shovel'
            ? 0.3
            : f.weaponType === 'nunchucks'
              ? 0.24
              : 0.28;
      f.attackCooldown = WEAPONS[f.weaponType].cooldown;

      // Nunchucks self-bonk risk (18% chance, or guaranteed on 3rd rapid combo swing)
      if (f.weaponType === 'nunchucks') {
        f.nunchuckCombo = f.nunchuckComboTimer > 0 ? f.nunchuckCombo + 1 : 1;
        f.nunchuckComboTimer = 1.6;
        if (f.nunchuckCombo >= 3 || Math.random() < 0.18) {
          f.nunchuckCombo = 0;
          f.nunchuckComboTimer = 0;
          f.hp = Math.max(0, f.hp - 12);
          f.stumbleTimer = 1.3;
          this.getOrCreateStats(f.id).selfBonks += 1;
          this.enterKO(f);
          f.koTimer = f.isDummy || this.activeRoundRules === 'dojo' ? 1.1 : 1.4;
          this.emitEvent('selfBonk', f.body.position.x, f.body.position.y + 0.7, f.body.position.z, {
            actorId: f.id,
            weaponType: 'nunchucks',
            text: '🤪 TỰ ĐÁNH MÌNH!',
            intensity: 1.2,
          });
          return;
        }
      }
    }

    if (chargeRatio > 0.15) {
      const lunge = 4.5 + 5.0 * chargeRatio;
      f.body.velocity.x += fx * lunge;
      f.body.velocity.z += fz * lunge;
      f.moveVariant = 2;
      f.punchHand = 'right';
      f.actionTimer = Math.max(f.actionTimer, 0.42);
      if (!f.weaponType) {
        f.attackHitDelay = 0.06;
      }
    } else if (sprintingInput && f.stamina > 6) {
      f.sprintPunchBoost = true;
      f.body.velocity.x += fx * 5.8;
      f.body.velocity.z += fz * 5.8;
      if (f.grounded) {
        f.body.velocity.y = Math.max(f.body.velocity.y, 1.8);
      }
      f.stamina = Math.max(0, f.stamina - 6);
    }

    f.action = 'punch';
    f.needsImmediatePunchHit = Boolean(f.weaponType);
  }

  private updateFighterPostStep(f: FighterState, dt: number): void {
    if (!f.alive) return;

    // Grounded check via raycast + world contact normals
    const wasGrounded = f.grounded;
    f.grounded = this.checkGrounded(f);
    if (f.grounded) {
      f.coyoteTimer = PHYSICS.COYOTE_TIME;
      if (!wasGrounded && f.preStepVy < -14.0) {
        f.stumbleTimer = Math.max(f.stumbleTimer, 0.55);
      }
      const tiles = this.arena.getDestructibleTiles?.();
      let onFragileTile = false;
      if (tiles) {
        for (let ti = 0; ti < tiles.length; ti++) {
          const t = tiles[ti];
          if (
            !t.broken &&
            t.maxHp <= 1 &&
            Math.abs(f.body.position.x - t.x) <= t.wx * 0.5 + 0.1 &&
            Math.abs(f.body.position.z - t.z) <= t.wz * 0.5 + 0.1
          ) {
            onFragileTile = true;
            break;
          }
        }
      }
      if (!onFragileTile && this.arena.isOverSafeGround(f.body.position.x, f.body.position.z, 0.45)) {
        f.lastSafePos = [f.body.position.x, f.body.position.y, f.body.position.z];
      }
    } else {
      f.coyoteTimer = Math.max(0, f.coyoteTimer - dt);
    }

    // Physics falling scream when launched rapidly over abyss or into black hole vortex
    if (
      !f.grounded &&
      !f.swimming &&
      !f.climbing &&
      !f.ledgeGrabbing &&
      !f.grabbedById &&
      !f.anchoredPropId &&
      f.fallScreamCd <= 0
    ) {
      const speed = Math.hypot(f.body.velocity.x, f.body.velocity.y, f.body.velocity.z);
      const offGroundFast =
        !this.arena.isOverSafeGround(f.body.position.x, f.body.position.z, 0) &&
        (speed > 10 || f.body.velocity.y < -8.5);
      const blackholeSuck =
        this.currentMap === 'blackhole' &&
        this.arena.getBlackholeState?.()?.phase === 'sucking' &&
        speed > 8.5;
      if (offGroundFast || blackholeSuck) {
        f.fallScreamCd = 2.4;
        this.emitEvent('scream', f.body.position.x, f.body.position.y + 0.5, f.body.position.z, {
          actorId: f.id,
          animal: f.animal,
          intensity: Math.min(1.6, Math.max(0.8, speed / 12)),
        });
      }
    }

    if (f.ledgeGrabbing) {
      f.body.velocity.set(0, 0, 0);
      f.action = 'ledge_grab';
      f.tiltX = 0.22;
      f.tiltZ = 0;
      f.spinY = 0;
      return;
    }

    if (f.anchoredPropId) {
      f.action = 'anchored';
      f.tiltX = 0.28;
      f.tiltZ = 0;
      f.spinY = 0;
      return;
    }

    if (f.swimming) {
      f.action = 'swim';
      f.tiltX = 0.35;
      f.tiltZ = Math.sin(this.tickSeq * 0.45) * 0.14;
      f.spinY = 0;
      return;
    }

    if (f.climbing) {
      f.action = 'climb';
      f.tiltX = 0.15;
      f.tiltZ = Math.sin(this.tickSeq * 0.6) * 0.12;
      f.spinY = 0;
      return;
    }

    if (f.action === 'downed' || f.action === 'reviving') {
      return;
    }

    // Active combat hitbox windows (respect strike wind-up attackHitDelay so impact aligns with limb apex)
    if (f.action === 'punch' && f.actionTimer > 0.1 && f.attackHitDelay <= 1e-4 && !f.throwFollowThrough) {
      this.resolvePunchHits(f);
    } else if (f.action === 'headbutt' && f.actionTimer > 0.08) {
      this.resolveHeadbuttHits(f);
    } else if (f.action === 'dropkick') {
      if (f.actionTimer > 0.08 && f.attackHitDelay <= 1e-4) {
        this.resolveDropkickHits(f);
      }
      // Clean athletic landing recovery upon touchdown from Flying Song Phi Cuoc (variant 2)
      if (f.moveVariant === 2 && f.grounded && !wasGrounded && f.actionTimer < 0.48) {
        const dropTileBrks = this.arena.damageTileAt?.(
          f.body.position.x,
          f.body.position.y - 0.55,
          f.body.position.z,
          1.5,
          38,
        );
        if (dropTileBrks) {
          for (const te of dropTileBrks) {
            this.emitEvent(te.type, te.x, te.y, te.z, { actorId: f.id, text: te.text, intensity: 1.05 });
          }
        }
        const hasMoveOnLand = Math.hypot(f.input.moveX, f.input.moveZ) > 0.12;
        const landDamp = hasMoveOnLand ? 0.48 : 0.25;
        f.action = 'idle';
        f.actionTimer = 0;
        f.attackCooldown = Math.max(f.attackCooldown, 0.34);
        f.body.velocity.x *= landDamp;
        f.body.velocity.z *= landDamp;
        if (f.body.velocity.y > 0) {
          f.body.velocity.y = 0;
        }
      }
    }

    // Sync carried victim, crate, or candy position
    if ((f.action === 'carrying' || f.action === 'dragging') && f.grabTargetId) {
      const target = this.fighterMap.get(f.grabTargetId);
      if (target && target.alive && target.action === 'ko') {
        target.body.position.set(f.body.position.x, f.body.position.y + 1.35, f.body.position.z);
        target.body.velocity.set(f.body.velocity.x, f.body.velocity.y, f.body.velocity.z);
      } else {
        f.grabTargetId = null;
        f.grabPart = null;
        f.action = 'idle';
      }
    } else if ((f.action === 'carrying' || f.action === 'dragging') && f.carriedCrateId) {
      const crate = this.crates.find((c) => c.id === f.carriedCrateId);
      if (crate) {
        crate.body.position.set(f.body.position.x, f.body.position.y + 1.35, f.body.position.z);
        crate.body.velocity.set(f.body.velocity.x, f.body.velocity.y, f.body.velocity.z);
        crate.yaw = f.facing;
      } else {
        f.carriedCrateId = null;
        f.action = 'idle';
      }
    } else if (f.carriedCandyId) {
      const candy = this.candies.find((c) => c.id === f.carriedCandyId);
      if (candy) {
        f.action = 'dragging';
      } else {
        f.carriedCandyId = null;
        f.action = 'idle';
      }
    }

    if (f.ultSlamArmed) {
      if (f.grounded && !wasGrounded && f.ultActiveTimer > 0) {
        f.ultSlamArmed = false;
        this.radialUltHit(f, 5.2, 20, 12.5, 7.5, '💥 GIÁNG ĐỊA!', false, false, true);
        const slamTiles = this.arena.damageTileAt?.(
          f.body.position.x,
          f.body.position.y - 0.55,
          f.body.position.z,
          2.8,
          55,
        );
        if (slamTiles) {
          for (const te of slamTiles) {
            this.emitEvent(te.type, te.x, te.y, te.z, { actorId: f.id, text: te.text, intensity: 1.15 });
          }
        }
        this.emitEvent('explosion', f.body.position.x, f.body.position.y + 0.2, f.body.position.z, {
          actorId: f.id,
          animal: f.animal,
          intensity: 1.25,
        });
      } else if (f.ultActiveTimer <= 0) {
        f.ultSlamArmed = false;
      }
    }

    if (f.throwSpinTimer > 0) {
      f.throwSpinTimer = Math.max(0, f.throwSpinTimer - dt);
      if (f.grounded && !wasGrounded) {
        f.throwSpinTimer = 0;
      }
    }

    // Action timer decay & pose tilt/spin (allow in-play 'celebrate' like Candy Heist score to expire cleanly)
    const lockCelebrate = f.action === 'celebrate' && this.phase !== 'playing';
    if (
      f.action !== 'ko' &&
      f.action !== 'carrying' &&
      f.action !== 'grabbing' &&
      f.action !== 'dragging' &&
      f.action !== 'anchored' &&
      f.action !== 'swim' &&
      f.action !== 'climb' &&
      !lockCelebrate &&
      f.action !== 'charge' &&
      f.action !== 'guard'
    ) {
      const hasMoveInput = Math.hypot(f.input.moveX, f.input.moveZ) > 0.12;
      if (f.actionTimer > 0) {
        const endingAction = f.action;
        f.actionTimer = Math.max(0, f.actionTimer - dt);
        if (f.actionTimer <= 0) {
          if (
            !hasMoveInput &&
            f.grounded &&
            (endingAction === 'dropkick' ||
              endingAction === 'punch' ||
              endingAction === 'headbutt' ||
              endingAction === 'dodge')
          ) {
            f.body.velocity.x *= 0.25;
            f.body.velocity.z *= 0.25;
          }
          f.action = 'idle';
          f.throwFollowThrough = false;
        }
      }
      if (f.action !== 'punch') {
        f.throwFollowThrough = false;
      }

      if (f.actionTimer <= 0) {
        const horizSpeed = Math.hypot(f.body.velocity.x, f.body.velocity.z);
        const entersRun = hasMoveInput
          ? horizSpeed > 0.65
          : horizSpeed > 2.4 && f.attackCooldown <= 0;
        if (f.exhausted && horizSpeed < 0.7) {
          f.action = 'exhausted';
        } else if (!f.grounded) {
          f.action = 'jump';
        } else if (entersRun) {
          f.action = f.exhausted ? 'exhausted' : 'run';
        } else {
          f.action = 'idle';
        }
      }

      // Compute expressiveness tilts
      if (f.shockedTimer > 0) {
        f.tiltX = 0.08;
        f.tiltZ = Math.sin(this.tickSeq * 1.9) * 0.28;
        f.spinY = 0;
      } else if (f.throwSpinTimer > 0) {
        f.tiltX = 0.24;
        f.tiltZ = Math.sin(this.tickSeq * 0.8) * 0.3;
        f.spinY += dt * 15;
      } else if (f.stumbleTimer > 0) {
        f.tiltX = Math.sin(this.tickSeq * 0.7) * 0.45;
        f.tiltZ = Math.cos(this.tickSeq * 0.85) * 0.4;
        f.spinY = 0;
      } else if (f.action === 'exhausted') {
        f.tiltX = 0.28;
        f.tiltZ = Math.sin(this.tickSeq * 0.4) * 0.06;
        f.spinY = 0;
      } else if (f.action === 'dodge') {
        // Dodge barrel-roll/shoulder-dash is animated purely inside AnimalMeshFactory without root snap
        f.tiltX = 0;
        f.tiltZ = 0;
        f.spinY = 0;
      } else if (f.action === 'parry') {
        f.tiltX = -0.25;
        f.tiltZ = 0;
        f.spinY = 0;
      } else if (f.action === 'dropkick') {
        if (f.moveVariant === 2) {
          // Straight horizontal Song Phi Cuoc flying double-leg missile
          f.tiltX = -1.15;
          f.tiltZ = 0;
          f.spinY = 0;
        } else if (f.moveVariant === 1) {
          // Acrobatic 360° Spinning Roundhouse Kick — shaped S-curve 0 -> 2π over 0.46s (zero exit snap)
          const p = Math.max(0, Math.min(1, 1 - f.actionTimer / 0.46));
          const q = Math.pow(p, 0.85);
          const u = q * q * (3 - 2 * q);
          f.tiltX = 0.06;
          f.tiltZ = 0.1;
          f.spinY = u * Math.PI * 2;
        } else {
          // Upright Front Snap Kick
          f.tiltX = -0.18;
          f.tiltZ = 0;
          f.spinY = 0;
        }
      } else if (f.action === 'headbutt') {
        f.tiltX = 0.55;
        f.tiltZ = 0;
        f.spinY = 0;
      } else if (f.action === 'run') {
        const speed = Math.hypot(f.body.velocity.x, f.body.velocity.z);
        f.tiltX = Math.min(0.24, speed * 0.025);
        f.tiltZ = 0;
        f.spinY = 0;
      } else {
        f.tiltX *= Math.exp(-12 * dt);
        f.tiltZ *= Math.exp(-12 * dt);
        f.spinY = 0;
      }
    } else if (
      f.action === 'carrying' ||
      f.action === 'grabbing' ||
      f.action === 'dragging' ||
      f.action === 'charge' ||
      f.action === 'guard'
    ) {
      f.tiltX = f.action === 'carrying' ? -0.1 : f.action === 'dragging' ? 0.22 : f.action === 'charge' ? -0.22 : 0.15;
      f.tiltZ = 0;
      f.spinY = 0;
    }
  }

  private checkGrounded(f: FighterState): boolean {
    if (!f.body.world || f.body.velocity.y > 3.2) return false;
    if (this.groundedContactBodies.has(f.body)) {
      return true;
    }
    const p = f.body.position;
    const rayLen = PHYSICS.FIGHTER_RADIUS + 0.18;

    for (let i = 0; i < GROUND_RAY_OFFSETS.length; i++) {
      const [ox, oz] = GROUND_RAY_OFFSETS[i];
      this.rayFrom.set(p.x + ox, p.y, p.z + oz);
      this.rayTo.set(p.x + ox, p.y - rayLen, p.z + oz);
      this.rayResult.reset();
      const hit = this.world.raycastClosest(
        this.rayFrom,
        this.rayTo,
        this.groundRayOptions,
        this.rayResult,
      );
      if (hit && this.rayResult.hitNormalWorld.y > 0.45) {
        return true;
      }
    }

    return false;
  }

  private computeSafeReleasePos(
    originX: number,
    originY: number,
    originZ: number,
    dirX: number,
    dirZ: number,
    dist: number,
    liftY: number,
  ): { x: number; y: number; z: number } {
    const startY = originY + Math.min(0.6, liftY * 0.5);
    const probeDist = dist + PHYSICS.FIGHTER_RADIUS;
    this.rayFrom.set(originX, startY, originZ);
    this.rayTo.set(originX + dirX * probeDist, startY, originZ + dirZ * probeDist);
    this.rayResult.reset();
    const hit = this.world.raycastClosest(
      this.rayFrom,
      this.rayTo,
      this.groundRayOptions,
      this.rayResult,
    );
    let safeDist = dist;
    if (hit) {
      const hitDist = this.rayResult.distance;
      safeDist = Math.max(0, Math.min(dist, hitDist - PHYSICS.FIGHTER_RADIUS - 0.08));
    }
    return {
      x: originX + dirX * safeDist,
      y: originY + liftY,
      z: originZ + dirZ * safeDist,
    };
  }

  private tryGrabOrPickup(f: FighterState, isRisingEdge: boolean): boolean {
    const pos = f.body.position;

    if (isRisingEdge && this.tryActivateInteractiveProp(f)) {
      return true;
    }

    // 0. Anchor onto a Black Hole anchor_pillar while holding grab
    if (!f.exhausted && f.stamina > 2) {
      for (const p of this.mapProps) {
        if (p.kind !== 'anchor_pillar') continue;
        const distXZ = Math.hypot(p.x - pos.x, p.z - pos.z);
        if (distXZ <= 1.65 && Math.abs(pos.y - p.y) <= 2.1) {
          f.anchoredPropId = p.id;
          f.action = 'anchored';
          p.activeTimer = Math.max(p.activeTimer ?? 0, 0.35);
          this.emitEvent('grab', p.x, p.y + 0.8, p.z, {
            actorId: f.id,
            text: '⚓ BÁM CỘT!',
          });
          return true;
        }
      }
    }

    // 1. Pick up or 1-touch swap nearby unheld weapon on rising edge (or drop held weapon cleanly if none nearby)
    if (isRisingEdge && f.grabCooldown <= 0) {
      let bestWeapon: WeaponState | null = null;
      let bestDist = f.weaponId ? 2.0 : 1.85;
      for (const w of this.weapons) {
        if (w.holderId || w.id === f.weaponId) continue;
        if (w.dropping && w.y > w.dropTargetY + 0.85) continue;
        const dist = Math.hypot(w.x - pos.x, w.y - pos.y, w.z - pos.z);
        if (dist < bestDist) {
          bestDist = dist;
          bestWeapon = w;
        }
      }

      if (bestWeapon) {
        if (f.weaponId) {
          // 1-touch swap: toss previous weapon gently behind/aside before equipping the new one
          this.throwHeldWeapon(f, -2.0, 3.0);
        }
        this.equipWeapon(f, bestWeapon);
        return true;
      }

      if (f.weaponId) {
        // Clean 1-touch drop when pressing Grab with a weapon and no ground weapon/prop nearby
        this.dropHeldWeapon(f);
        f.grabCooldown = 0.28;
        return true;
      }
    }

    // 2. Lift KO'd opponent, grab Giant Candy, lift crate, chain-grab, or grapple awake opponent
    if (!f.weaponId && f.grabCooldown <= 0) {
      let koTarget: FighterState | null = null;
      let koDist = 1.85;
      let awakeTarget: FighterState | null = null;
      let awakeDist = 1.75;

      for (const other of this.fighters) {
        if (other.id === f.id || !other.alive || other.action === 'downed') continue;
        const isChainCandidate =
          other.anchoredPropId !== null ||
          other.action === 'anchored' ||
          other.action === 'grabbing' ||
          other.action === 'dragging';
        // Preserve zero friendly-fire grab unless chain-grabbing onto an already anchored/grabbing fighter
        if (this.isFriendly(f, other) && !isChainCandidate) continue;
        if (other.grabbedById && !isChainCandidate) continue;
        const d = Math.hypot(
          other.body.position.x - pos.x,
          other.body.position.y - pos.y,
          other.body.position.z - pos.z,
        );
        if (other.action === 'ko' && !other.grabbedById && d < koDist) {
          koDist = d;
          koTarget = other;
        } else if (
          other.action !== 'ko' &&
          !other.guarding &&
          other.invulnTimer <= 0 &&
          other.dodgeTimer <= 0 &&
          d < awakeDist
        ) {
          awakeDist = d;
          awakeTarget = other;
        }
      }

      if (koTarget) {
        this.releaseGrab(koTarget);
        const dyPart = pos.y - koTarget.body.position.y;
        const part: 'head' | 'body' | 'foot' =
          dyPart > 0.22 ? 'head' : dyPart < -0.22 ? 'foot' : 'body';
        f.grabTargetId = koTarget.id;
        f.grabPart = part;
        f.action = 'carrying';
        koTarget.grabbedById = f.id;
        koTarget.grabPart = part;
        if (koTarget.body.world) {
          this.world.removeBody(koTarget.body);
        }
        this.emitEvent('grab', pos.x, pos.y + 0.8, pos.z, {
          actorId: f.id,
          targetId: koTarget.id,
        });
        return true;
      }

      if (this.candies.length > 0 && !f.carriedCandyId) {
        let bestCandy: CandyState | null = null;
        let candyDist = 2.15;
        for (const cd of this.candies) {
          const dist = Math.hypot(
            cd.body.position.x - pos.x,
            cd.body.position.y - pos.y,
            cd.body.position.z - pos.z,
          );
          if (dist < candyDist) {
            candyDist = dist;
            bestCandy = cd;
          }
        }
        if (bestCandy) {
          f.carriedCandyId = bestCandy.id;
          f.action = 'dragging';
          bestCandy.lastCarrierId = f.id;
          if (!bestCandy.carrierIds.includes(f.id)) {
            bestCandy.carrierIds.push(f.id);
          }
          const sameTeamCount = bestCandy.carrierIds.filter((cid) => {
            const cf = this.fighterMap.get(cid);
            return cf && cf.alive && (!f.team || cf.team === f.team);
          }).length;
          if (sameTeamCount >= 2 && !bestCandy.coopBoostAnnounced) {
            bestCandy.coopBoostAnnounced = true;
            this.emitEvent('grab', bestCandy.body.position.x, bestCandy.body.position.y + 0.8, bestCandy.body.position.z, {
              actorId: f.id,
              text: '🤝 PHỐI HỢP!',
            });
          }
          return true;
        }
      }

      if (isRisingEdge && !koTarget) {
        let bestCrate: CrateState | null = null;
        let crateDist = 1.95;
        for (const c of this.crates) {
          if (c.grabbedBy) continue;
          const cd = Math.hypot(
            c.body.position.x - pos.x,
            c.body.position.y - pos.y,
            c.body.position.z - pos.z,
          );
          if (cd < crateDist) {
            crateDist = cd;
            bestCrate = c;
          }
        }
        if (bestCrate) {
          bestCrate.grabbedBy = f.id;
          bestCrate.thrownTimer = 0;
          if (bestCrate.body.world) {
            this.world.removeBody(bestCrate.body);
          }
          f.carriedCrateId = bestCrate.id;
          f.action = 'carrying';
          this.emitEvent('grab', pos.x, pos.y + 0.8, pos.z, {
            actorId: f.id,
          });
          return true;
        }
      }

      if (awakeTarget && f.stamina > 12) {
        const dyPart = pos.y - awakeTarget.body.position.y;
        const part: 'head' | 'body' | 'foot' =
          dyPart > 0.22 ? 'head' : dyPart < -0.22 ? 'foot' : 'body';
        const isChain =
          awakeTarget.anchoredPropId !== null ||
          awakeTarget.action === 'anchored' ||
          awakeTarget.action === 'grabbing' ||
          awakeTarget.action === 'dragging';
        f.grabTargetId = awakeTarget.id;
        f.grabPart = part;
        f.grabHoldTime = 0;
        f.action = 'grabbing';
        if (!isChain) {
          awakeTarget.grabbedById = f.id;
          awakeTarget.grabPart = part;
        }
        this.emitEvent('grab', pos.x, pos.y + 0.5, pos.z, {
          actorId: f.id,
          targetId: awakeTarget.id,
        });
        return true;
      }
    }

    return false;
  }

  private handleCarrying(f: FighterState, input: PlayerInput, prev: PlayerInput): void {
    if (f.carriedCandyId) {
      const candy = this.candies.find((c) => c.id === f.carriedCandyId);
      if (!candy || !input.grab) {
        if (candy) {
          candy.carrierIds = candy.carrierIds.filter((id) => id !== f.id);
        }
        f.carriedCandyId = null;
        f.action = 'idle';
        return;
      }
      if ((input.punch && !prev.punch) || (input.dropkick && !prev.dropkick)) {
        f.punchBufferTimer = 0;
        f.kickBufferTimer = 0;
        const fx = Math.sin(f.facing);
        const fz = Math.cos(f.facing);
        candy.carrierIds = candy.carrierIds.filter((id) => id !== f.id);
        candy.lastCarrierId = f.id;
        f.carriedCandyId = null;
        candy.body.velocity.set(fx * 8.5, 4.0, fz * 8.5);
        candy.body.wakeUp();
        f.action = 'punch';
        f.actionTimer = 0.22;
        f.attackCooldown = 0.38;
        f.grabCooldown = 0.38;
        f.throwFollowThrough = true;
        this.emitEvent('throw', candy.body.position.x, candy.body.position.y + 0.5, candy.body.position.z, {
          actorId: f.id,
          text: '🍬 NÉM KẸO!',
        });
        return;
      }
      f.action = 'dragging';
      return;
    }

    if (f.carriedCrateId) {
      const crate = this.crates.find((c) => c.id === f.carriedCrateId);
      if (!crate) {
        f.carriedCrateId = null;
        f.action = 'idle';
        return;
      }
      const shouldThrow =
        !input.grab ||
        (input.punch && !prev.punch) ||
        (input.dropkick && !prev.dropkick);
      if (shouldThrow) {
        f.punchBufferTimer = 0;
        f.kickBufferTimer = 0;
        f.grabBufferTimer = 0;
        const fx = Math.sin(f.facing);
        const fz = Math.cos(f.facing);
        f.carriedCrateId = null;
        crate.grabbedBy = null;
        crate.throwerId = f.id;
        crate.thrownTimer = 1.4;
        f.action = 'punch';
        f.actionTimer = 0.22;
        f.attackCooldown = 0.45;
        f.grabCooldown = 0.42;
        f.throwFollowThrough = true;
        if (!crate.body.world) {
          this.world.addBody(crate.body);
        }
        const safeCratePos = this.computeSafeReleasePos(
          f.body.position.x,
          f.body.position.y,
          f.body.position.z,
          fx,
          fz,
          0.95,
          1.25,
        );
        crate.body.position.set(safeCratePos.x, safeCratePos.y, safeCratePos.z);
        crate.body.velocity.set(fx * 12.5, 6.2, fz * 12.5);
        crate.body.wakeUp();
        this.emitEvent('throw', crate.body.position.x, crate.body.position.y, crate.body.position.z, {
          actorId: f.id,
          text: 'NÉM THÙNG!',
        });
      }
      return;
    }

    const target = f.grabTargetId ? this.fighterMap.get(f.grabTargetId) : null;
    if (!target || !target.alive || target.action !== 'ko') {
      this.releaseGrab(f);
      return;
    }

    const shouldThrow =
      !input.grab ||
      (input.punch && !prev.punch) ||
      (input.dropkick && !prev.dropkick);
    if (shouldThrow) {
      f.punchBufferTimer = 0;
      f.kickBufferTimer = 0;
      f.grabBufferTimer = 0;
      const fx = Math.sin(f.facing);
      const fz = Math.cos(f.facing);
      const mult = (f.powerTimer > 0 ? 1.45 : 1.0) * this.customRules.knockbackMult;

      f.grabTargetId = null;
      f.grabPart = null;
      f.grabHoldTime = 0;
      target.grabbedById = null;
      target.grabPart = null;
      target.struggleProgress = 0;
      f.action = 'punch';
      f.moveVariant = 0;
      f.actionTimer = 0.22;
      f.attackCooldown = 0.45;
      f.grabCooldown = 0.42;
      f.punchHand = 'right';
      f.tiltX = 0.35;
      f.throwFollowThrough = true;
      f.attackHitIds.clear();
      f.attackHitIds.add(target.id);

      if (!target.body.world) {
        this.world.addBody(target.body);
      }
      const safeThrowPos = this.computeSafeReleasePos(
        f.body.position.x,
        f.body.position.y,
        f.body.position.z,
        fx,
        fz,
        0.9,
        1.25,
      );
      target.body.position.set(safeThrowPos.x, safeThrowPos.y, safeThrowPos.z);
      target.body.velocity.set(fx * 12.2 * mult, 7.2 * mult, fz * 12.2 * mult);
      target.throwSpinTimer = 0.55;
      target.knockbackTimer = 0.6;
      target.lastHitById = f.id;
      target.lastHitWeapon = null;
      target.lastHitTimer = 5.5;
      target.body.wakeUp();

      this.emitEvent('throw', target.body.position.x, target.body.position.y, target.body.position.z, {
        actorId: f.id,
        targetId: target.id,
        text: 'NÉM BAY!',
      });
    }
  }

  private handleGrappling(f: FighterState, input: PlayerInput, prev: PlayerInput): void {
    const target = f.grabTargetId ? this.fighterMap.get(f.grabTargetId) : null;
    if (!target || !target.alive || f.stamina <= 0) {
      this.releaseGrab(f);
      return;
    }

    const dx = target.body.position.x - f.body.position.x;
    const dy = target.body.position.y - f.body.position.y;
    const dz = target.body.position.z - f.body.position.z;
    const dist = Math.hypot(dx, dy, dz);

    if (dist > 2.8 || target.action === 'ko') {
      this.releaseGrab(f);
      return;
    }

    const fx = Math.sin(f.facing);
    const fz = Math.cos(f.facing);
    const isChainAnchor = target.anchoredPropId !== null || target.action === 'anchored';
    f.grabHoldTime += PHYSICS.FIXED_DT;

    const kickLobTrigger =
      !isChainAnchor &&
      !this.isFriendly(f, target) &&
      input.dropkick &&
      !prev.dropkick;

    if (!input.grab || kickLobTrigger) {
      if (isChainAnchor || this.isFriendly(f, target)) {
        this.releaseGrab(f);
        return;
      }
      const heldLongEnough = f.grabHoldTime >= 0.25 || kickLobTrigger;
      const mult = (f.powerTimer > 0 ? 1.5 : 1.0) * this.customRules.knockbackMult;
      this.releaseGrab(f);
      f.grabCooldown = 0.42;
      f.kickBufferTimer = 0;
      if (heldLongEnough) {
        // High spinning Lob Throw (requires >= 0.25s grapple hold or kick-throw; kills 1-tick tap lob exploit)
        f.stamina = Math.max(0, f.stamina - 10);
        target.body.velocity.x = fx * 10.2 * mult;
        target.body.velocity.y = Math.max(target.body.velocity.y, 8.2 * mult);
        target.body.velocity.z = fz * 10.2 * mult;
        target.knockbackTimer = 0.42;
        target.stumbleTimer = Math.max(target.stumbleTimer, 0.9);
        target.throwSpinTimer = 0.65;
        target.lastHitById = f.id;
        target.lastHitWeapon = null;
        target.lastHitTimer = 5.5;
        this.emitEvent('throw', target.body.position.x, target.body.position.y, target.body.position.z, {
          actorId: f.id,
          targetId: target.id,
          text: '🌀 NÉM XOAY!',
        });
      } else {
        // Quick tap release -> clean short shove (no instant high lob)
        target.body.velocity.x += fx * 3.2;
        target.body.velocity.y = Math.max(target.body.velocity.y, 1.2);
        target.body.velocity.z += fz * 3.2;
        target.knockbackTimer = 0.16;
      }
      return;
    }

    // Grab-Punch or Grab-Headbutt while holding an opponent (routed through applyHitToTarget for ultCharge/combo/i-frames)
    if (
      !isChainAnchor &&
      !this.isFriendly(f, target) &&
      f.attackCooldown <= 0 &&
      target.invulnTimer <= 0 &&
      target.dodgeTimer <= 0 &&
      ((input.punch && !prev.punch) || (input.headbutt && !prev.headbutt))
    ) {
      const isHeadbutt = Boolean(input.headbutt && !prev.headbutt);
      const mult = f.powerTimer > 0 ? 1.45 : 1.0;
      const dmg = (isHeadbutt ? 18 : 14) * mult;
      f.attackCooldown = 0.46;
      this.applyHitToTarget(
        f,
        target,
        dmg,
        fx * 3.5,
        2.0,
        fz * 3.5,
        isHeadbutt ? '🤕 HÚC KÈO!' : '👊 ĐẤM KÈO!',
        undefined,
        1.05,
        false,
        undefined,
        true,
      );
      const postHitAction = target.action as FighterAction;
      if (postHitAction === 'ko' || postHitAction === 'downed') {
        this.releaseGrab(f);
        return;
      }
    }

    if (isChainAnchor) {
      // Pull follower gently toward the anchored fighter so chain holds against Black Hole
      const anchorX = target.body.position.x;
      const anchorZ = target.body.position.z;
      const adx = anchorX - f.body.position.x;
      const adz = anchorZ - f.body.position.z;
      const ad = Math.hypot(adx, adz) || 1;
      if (ad > 1.15) {
        f.body.velocity.x += (adx / ad) * 14 * (1 / 60);
        f.body.velocity.z += (adz / ad) * 14 * (1 / 60);
      }
      f.action = 'grabbing';
      return;
    }

    const moving = Math.hypot(input.moveX, input.moveZ) > 0.15;
    f.action = moving ? 'dragging' : 'grabbing';

    // Drag / tug-of-war tether spring (zero-alloc scratchForce)
    const desiredX = f.body.position.x + fx * 1.05;
    const desiredZ = f.body.position.z + fz * 1.05;
    this.scratchForce.set(
      (desiredX - target.body.position.x) * 52,
      0,
      (desiredZ - target.body.position.z) * 52,
    );
    target.body.applyForce(this.scratchForce, target.body.position);
  }

  private releaseGrab(f: FighterState): void {
    f.anchoredPropId = null;
    f.grabHoldTime = 0;
    if (f.carriedCandyId) {
      const candy = this.candies.find((c) => c.id === f.carriedCandyId);
      if (candy) {
        candy.carrierIds = candy.carrierIds.filter((id) => id !== f.id);
      }
      f.carriedCandyId = null;
      if (f.action === 'dragging') f.action = 'idle';
    }

    if (f.carriedCrateId) {
      const crate = this.crates.find((c) => c.id === f.carriedCrateId);
      if (crate) {
        crate.grabbedBy = null;
        if (!crate.body.world) {
          this.world.addBody(crate.body);
          crate.body.position.set(f.body.position.x, f.body.position.y + 1.0, f.body.position.z);
          crate.body.velocity.set(f.body.velocity.x, Math.max(2.0, f.body.velocity.y), f.body.velocity.z);
          crate.body.wakeUp();
        }
      }
      f.carriedCrateId = null;
      if (f.action === 'carrying' || f.action === 'dragging') {
        f.action = 'idle';
      }
    }

    if (f.grabTargetId) {
      const target = this.fighterMap.get(f.grabTargetId);
      if (target) {
        if (target.grabbedById === f.id) {
          target.grabbedById = null;
          target.grabPart = null;
          target.struggleProgress = 0;
        }
        if (!target.body.world && target.alive) {
          this.world.addBody(target.body);
          target.body.position.set(
            f.body.position.x,
            f.body.position.y + 1.1,
            f.body.position.z,
          );
          target.body.velocity.set(f.body.velocity.x, Math.max(2.0, f.body.velocity.y), f.body.velocity.z);
          target.body.wakeUp();
        }
      }
      f.grabTargetId = null;
      f.grabPart = null;
      if (f.action === 'carrying' || f.action === 'grabbing' || f.action === 'dragging') {
        f.action = 'idle';
      }
    }

    if (f.grabbedById) {
      const carrier = this.fighterMap.get(f.grabbedById);
      if (carrier) {
        carrier.grabTargetId = null;
        carrier.grabPart = null;
        if (carrier.action === 'carrying' || carrier.action === 'grabbing' || carrier.action === 'dragging') {
          carrier.action = 'idle';
        }
      }
      f.grabbedById = null;
      f.grabPart = null;
      f.struggleProgress = 0;
      if (!f.body.world && f.alive) {
        this.world.addBody(f.body);
        f.body.wakeUp();
      }
    }
  }

  private consumeHeldWeaponUse(f: FighterState): void {
    if (!f.weaponId) return;
    const weapon = this.weapons.find((w) => w.id === f.weaponId);
    if (!weapon) return;
    weapon.usesLeft -= 1;
    if (weapon.usesLeft <= 0) {
      this.removeWeapon(weapon);
      f.weaponId = null;
      f.weaponType = null;
    }
  }

  private tryKickSoccerBall(
    f: FighterState,
    range: number,
    kickSpeed: number,
    lift: number,
    dotThreshold = 0.05,
  ): void {
    if (!this.ballBody || f.attackHitIds.has('__ball__')) return;
    const bp = this.ballBody.position;
    const dx = bp.x - f.body.position.x;
    const dy = bp.y - f.body.position.y;
    const dz = bp.z - f.body.position.z;
    const distXZ = Math.hypot(dx, dz);
    const ballRadius = this.activeRoundRules === 'hockey' ? PUCK_RADIUS : BALL_RADIUS;
    if (distXZ > range + ballRadius + 0.35 || Math.abs(dy) > 2.2) return;

    const fx = Math.sin(f.facing);
    const fz = Math.cos(f.facing);
    const dot = distXZ > 0.05 ? (dx * fx + dz * fz) / distXZ : 1;
    if (distXZ > 1.35 && dot < dotThreshold) return;

    f.attackHitIds.add('__ball__');
    const mult = f.powerTimer > 0 ? 1.35 : 1.0;
    const dirX = distXZ > 0.05 ? dx / distXZ : fx;
    const dirZ = distXZ > 0.05 ? dz / distXZ : fz;
    this.ballBody.velocity.x = this.ballBody.velocity.x * 0.25 + dirX * kickSpeed * mult;
    this.ballBody.velocity.y = Math.max(this.ballBody.velocity.y * 0.25, 0) + lift;
    this.ballBody.velocity.z = this.ballBody.velocity.z * 0.25 + dirZ * kickSpeed * mult;
    this.ballBody.wakeUp();

    this.ballLastTouchId = f.id;
    if (f.team) {
      this.ballLastTeamTouchId[f.team] = f.id;
    }

    this.emitEvent('hit', bp.x, bp.y + 0.4, bp.z, {
      actorId: f.id,
      text: 'SÚT!',
      intensity: 1.0,
    });
  }

  private fireSpecialWeapon(f: FighterState, fx: number, fz: number): void {
    const wType = f.weaponType;
    if (!wType || !f.weaponId) return;

    const pos = f.body.position;
    f.comboStep = 0;
    f.comboWindowTimer = 0;
    f.punchHand = 'right';
    f.action = 'punch';
    f.moveVariant = 0;
    f.actionTimer = 0.28;
    f.attackCooldown = WEAPONS[wType].cooldown;
    f.throwFollowThrough = true;
    f.attackHitIds.clear();

    if (wType === 'sticky_bomb') {
      this.projectiles.push({
        id: `proj_${++this.projectileSeq}`,
        kind: 'sticky_bomb',
        ownerId: f.id,
        x: pos.x + fx * 0.85,
        y: pos.y + 0.58,
        z: pos.z + fz * 0.85,
        vx: fx * 16.5,
        vy: 1.8,
        vz: fz * 16.5,
        rotY: f.facing,
        armed: true,
        armTimer: 0,
        life: 3.6,
        fuseTimer: WEAPONS.sticky_bomb.fuseTime,
      });
      this.consumeHeldWeaponUse(f);
      return;
    }

    if (wType === 'leaf_blower') {
      const range = WEAPONS.leaf_blower.range;
      const mult = (f.powerTimer > 0 ? 1.35 : 1.0) * this.customRules.knockbackMult;
      for (const target of this.fighters) {
        if (
          target.id === f.id ||
          !target.alive ||
          target.action === 'downed' ||
          target.invulnTimer > 0 ||
          target.dodgeTimer > 0 ||
          this.isFriendly(f, target)
        ) {
          continue;
        }
        const dx = target.body.position.x - pos.x;
        const dy = target.body.position.y - pos.y;
        const dz = target.body.position.z - pos.z;
        const distXZ = Math.hypot(dx, dz);
        if (distXZ > range || Math.abs(dy) > 1.9) continue;
        const dot = distXZ > 0.05 ? (dx * fx + dz * fz) / distXZ : 1;
        if (distXZ > 0.8 && dot < 0.32) continue;
        const guardWindMult = target.guarding ? 0.35 : 1.0;
        const pushScale = (1 - 0.4 * (distXZ / range)) * 6.8 * mult * guardWindMult;
        target.body.velocity.x += fx * pushScale;
        target.body.velocity.y = Math.max(target.body.velocity.y, 1.4 * guardWindMult);
        target.body.velocity.z += fz * pushScale;
        target.knockbackTimer = Math.max(target.knockbackTimer, 0.16);
        target.lastHitById = f.id;
        target.lastHitWeapon = 'leaf_blower';
        target.lastHitTimer = 4.0;
        target.body.wakeUp();
      }
      for (const crate of this.crates) {
        if (crate.grabbedBy || !crate.body.world) continue;
        const dx = crate.body.position.x - pos.x;
        const dz = crate.body.position.z - pos.z;
        const distXZ = Math.hypot(dx, dz);
        if (distXZ <= range) {
          crate.body.velocity.x += fx * 5.2;
          crate.body.velocity.z += fz * 5.2;
          crate.body.wakeUp();
        }
      }
      for (const cd of this.candies) {
        const dx = cd.body.position.x - pos.x;
        const dz = cd.body.position.z - pos.z;
        if (Math.hypot(dx, dz) <= range) {
          cd.body.velocity.x += fx * 5.5;
          cd.body.velocity.z += fz * 5.5;
          cd.lastCarrierId = f.id;
          cd.body.wakeUp();
        }
      }
      if (this.ballBody) {
        const dx = this.ballBody.position.x - pos.x;
        const dz = this.ballBody.position.z - pos.z;
        if (Math.hypot(dx, dz) <= range + 0.8) {
          this.ballBody.velocity.x += fx * 7.5;
          this.ballBody.velocity.z += fz * 7.5;
          this.ballBody.wakeUp();
          this.ballLastTouchId = f.id;
          if (f.team) {
            this.ballLastTeamTouchId[f.team] = f.id;
          }
        }
      }
      if (this.leafBlowerGustCd <= 0) {
        this.leafBlowerGustCd = 0.25;
        this.emitEvent('gust', pos.x + fx * 1.4, pos.y + 0.6, pos.z + fz * 1.4, {
          actorId: f.id,
          weaponType: 'leaf_blower',
          text: '💨 THỔI BAY!',
          intensity: 0.9,
        });
      }
      this.consumeHeldWeaponUse(f);
      return;
    }

    if (wType === 'freeze') {
      this.projectiles.push({
        id: `proj_${++this.projectileSeq}`,
        kind: 'freeze_bolt',
        ownerId: f.id,
        x: pos.x + fx * 0.85,
        y: pos.y + 0.55,
        z: pos.z + fz * 0.85,
        vx: fx * 18,
        vy: 0,
        vz: fz * 18,
        rotY: f.facing,
        armed: true,
        armTimer: 0,
        life: 0.9,
      });
      this.consumeHeldWeaponUse(f);
      return;
    }

    if (wType === 'plunger') {
      this.projectiles.push({
        id: `proj_${++this.projectileSeq}`,
        kind: 'plunger_dart',
        ownerId: f.id,
        x: pos.x + fx * 0.85,
        y: pos.y + 0.55,
        z: pos.z + fz * 0.85,
        vx: fx * 20,
        vy: 0,
        vz: fz * 20,
        rotY: f.facing,
        armed: true,
        armTimer: 0,
        life: 0.8,
      });
      this.consumeHeldWeaponUse(f);
      return;
    }

    if (wType === 'banana') {
      const bx = pos.x + fx * 0.75;
      const bz = pos.z + fz * 0.75;
      const surfY = this.arena.getSurfaceY(bx, bz);
      const by = (surfY ?? pos.y - PHYSICS.FIGHTER_RADIUS) + 0.08;
      this.projectiles.push({
        id: `proj_${++this.projectileSeq}`,
        kind: 'banana_trap',
        ownerId: f.id,
        x: bx,
        y: by,
        z: bz,
        vx: 0,
        vy: 0,
        vz: 0,
        rotY: Math.random() * Math.PI * 2,
        armed: false,
        armTimer: 0.45,
        life: 22,
      });
      this.consumeHeldWeaponUse(f);
      return;
    }

    if (wType === 'taser') {
      const mult = f.powerTimer > 0 ? 1.65 : 1.0;
      const range = WEAPONS.taser.range;
      let nearest: FighterState | null = null;
      let nearestDist = Infinity;

      for (const target of this.fighters) {
        if (
          target.id === f.id ||
          !target.alive ||
          target.action === 'downed' ||
          target.invulnTimer > 0 ||
          target.dodgeTimer > 0 ||
          this.isFriendly(f, target)
        ) {
          continue;
        }
        const dx = target.body.position.x - pos.x;
        const dy = target.body.position.y - pos.y;
        const dz = target.body.position.z - pos.z;
        const distXZ = Math.hypot(dx, dz);
        if (distXZ > range + PHYSICS.FIGHTER_RADIUS * 0.5 || Math.abs(dy) > 1.6) continue;
        const dot = distXZ > 0.01 ? (dx * fx + dz * fz) / distXZ : 1;
        if (distXZ > 0.9 && dot < 0.15) continue;
        if (distXZ < nearestDist) {
          nearestDist = distXZ;
          nearest = target;
        }
      }

      if (nearest) {
        const dx = nearest.body.position.x - pos.x;
        const dz = nearest.body.position.z - pos.z;
        const distXZ = Math.hypot(dx, dz);
        const dirX = distXZ > 0.01 ? dx / distXZ : fx;
        const dirZ = distXZ > 0.01 ? dz / distXZ : fz;

        if (this.tryResolveGuardOrParry(f, nearest, WEAPONS.taser.damage * mult, dirX, dirZ)) {
          this.consumeHeldWeaponUse(f);
          return;
        }

        this.applyHitToTarget(
          f,
          nearest,
          WEAPONS.taser.damage * mult,
          dirX * 3.8 * mult,
          2.8,
          dirZ * 3.8 * mult,
          '',
          'taser',
          1.25,
        );
        if (nearest.alive && nearest.action !== 'ko' && nearest.action !== 'downed') {
          nearest.shockedTimer = 1.5;
          nearest.ledgeGrabbing = false;
          if (nearest.weaponId) {
            this.dropHeldWeapon(nearest);
          }
        }
        this.emitEvent(
          'shock',
          nearest.body.position.x,
          nearest.body.position.y + 0.6,
          nearest.body.position.z,
          {
            actorId: f.id,
            targetId: nearest.id,
            weaponType: 'taser',
            text: 'GIẬT ĐIỆN!',
            intensity: 1.25,
          },
        );
        this.consumeHeldWeaponUse(f);
      } else {
        if (
          this.bossState &&
          this.bossState.hp > 0 &&
          Math.hypot(this.bossState.x - pos.x, this.bossState.z - pos.z) <= range + 3.4
        ) {
          this.damageBoss(36 * mult, f.id, 'taser', false, 0.7);
          this.consumeHeldWeaponUse(f);
        } else {
          this.tryKickSoccerBall(f, range, 12, 3.8);
        }
      }
    }
  }

  private tryActivateInteractiveProp(f: FighterState): boolean {
    const pos = f.body.position;
    for (const p of this.mapProps) {
      if (p.kind !== 'hazard_button' && p.kind !== 'cannon') continue;
      if (p.cooldown > 0) continue;
      const distXZ = Math.hypot(pos.x - p.x, pos.z - p.z);
      const dy = Math.abs(pos.y - p.y);
      if (distXZ > 1.7 || dy > 1.65) continue;

      if (p.kind === 'hazard_button') {
        p.cooldown = 9.0;
        p.activeTimer = 1.2;
        this.arena.triggerHazardSurge?.();
        this.emitEvent('chaosEvent', p.x, p.y + 0.6, p.z, {
          actorId: f.id,
          text: '🚨 BẤM NÚT!',
          intensity: 1.25,
        });
        return true;
      }

      if (p.kind === 'cannon') {
        p.cooldown = 5.5;
        p.activeTimer = 0.6;
        const dirX = Math.sin(p.rotY);
        const dirZ = Math.cos(p.rotY);
        this.projectiles.push({
          id: `proj_${++this.projectileSeq}`,
          kind: 'cannonball',
          ownerId: f.id,
          x: p.x + dirX * 1.15,
          y: p.y + 0.85,
          z: p.z + dirZ * 1.15,
          vx: dirX * 21,
          vy: 2.8,
          vz: dirZ * 21,
          rotY: p.rotY,
          armed: true,
          armTimer: 0,
          life: 1.6,
        });
        this.emitEvent('cannon', p.x, p.y + 0.8, p.z, {
          actorId: f.id,
          text: '💥 ĐOÀNG!',
          intensity: 1.35,
        });
        return true;
      }
    }
    return false;
  }

  private tryResolveClash(
    f: FighterState,
    target: FighterState,
    dirX: number,
    dirZ: number,
  ): boolean {
    const targetAttacking =
      (target.action === 'punch' || target.action === 'headbutt' || target.action === 'dropkick') &&
      target.actionTimer > 0.08 &&
      !target.throwFollowThrough;
    if (!targetAttacking) return false;

    const tfx = Math.sin(target.facing);
    const tfz = Math.cos(target.facing);
    const targetFacesAttacker = tfx * -dirX + tfz * -dirZ > -0.2;
    if (!targetFacesAttacker) return false;

    f.attackHitIds.add(target.id);
    target.attackHitIds.add(f.id);

    f.body.velocity.x = -dirX * 5.8;
    f.body.velocity.y = Math.max(f.body.velocity.y, 2.6);
    f.body.velocity.z = -dirZ * 5.8;
    f.knockbackTimer = 0.25;
    f.body.wakeUp();

    target.body.velocity.x = dirX * 5.8;
    target.body.velocity.y = Math.max(target.body.velocity.y, 2.6);
    target.body.velocity.z = dirZ * 5.8;
    target.knockbackTimer = 0.25;
    target.body.wakeUp();

    const mx = (f.body.position.x + target.body.position.x) * 0.5;
    const my = (f.body.position.y + target.body.position.y) * 0.5 + 0.5;
    const mz = (f.body.position.z + target.body.position.z) * 0.5;
    this.emitEvent('clash', mx, my, mz, {
      actorId: f.id,
      targetId: target.id,
      text: '⚔️ ĐỤNG ĐỘ!',
      intensity: 1.25,
    });
    return true;
  }

  private tryResolveGuardOrParry(
    attacker: FighterState | null,
    target: FighterState,
    damage: number,
    dirX: number,
    dirZ: number,
    guardBreakMult = 1.0,
  ): boolean {
    if (!target.guarding) return false;

    if (target.guardElapsed <= 0.18) {
      target.guarding = false;
      target.action = 'parry';
      target.actionTimer = 0.28;
      target.invulnTimer = Math.max(target.invulnTimer, 0.35);
      this.getOrCreateStats(target.id).parries += 1;
      this.addUltCharge(target, 24);

      if (attacker && attacker.alive) {
        this.disarmFighter(attacker, -dirX, -dirZ);
        attacker.shockedTimer = Math.max(attacker.shockedTimer, 0.9);
        attacker.stumbleTimer = Math.max(attacker.stumbleTimer, 0.65);
        attacker.ledgeGrabbing = false;
        attacker.chargeTime = 0;
        attacker.chargeRatio = 0;
        attacker.body.velocity.x -= dirX * 7.5;
        attacker.body.velocity.y = Math.max(attacker.body.velocity.y, 3.2);
        attacker.body.velocity.z -= dirZ * 7.5;
        attacker.knockbackTimer = 0.35;
        attacker.body.wakeUp();
      }

      this.emitEvent(
        'parry',
        target.body.position.x,
        target.body.position.y + 0.6,
        target.body.position.z,
        {
          actorId: target.id,
          targetId: attacker?.id,
          text: '🛡️ PHẢN ĐÒN!',
          intensity: 1.35,
        },
      );
      return true;
    }

    const shieldDmg =
      guardBreakMult >= 2.5 ? Math.max(damage * 1.1 * guardBreakMult, 100) : damage * 1.1 * guardBreakMult;
    target.guardHp = Math.max(0, target.guardHp - shieldDmg);
    target.body.velocity.x += dirX * (guardBreakMult > 1.5 ? 5.2 : 2.4);
    target.body.velocity.z += dirZ * (guardBreakMult > 1.5 ? 5.2 : 2.4);
    target.body.wakeUp();

    if (target.guardHp <= 0) {
      target.guarding = false;
      target.guardBrokenCd = 3.0;
      this.enterKO(target, attacker?.id);
      target.koTimer = 1.8;
      this.emitEvent(
        'hit',
        target.body.position.x,
        target.body.position.y + 0.6,
        target.body.position.z,
        {
          actorId: attacker?.id,
          targetId: target.id,
          text: '💔 VỠ KHIÊN!',
          intensity: 1.45,
        },
      );
    } else {
      this.emitEvent(
        'hit',
        target.body.position.x,
        target.body.position.y + 0.5,
        target.body.position.z,
        {
          actorId: attacker?.id,
          targetId: target.id,
          text: '🛡️ ĐỠ!',
          intensity: 0.7,
        },
      );
    }
    return true;
  }

  private resolvePunchHits(f: FighterState): void {
    const wMeta = f.weaponType ? WEAPONS[f.weaponType] : null;
    const isCross = !f.weaponType && f.comboStep === 2;
    const isUppercut = !f.weaponType && f.comboStep === 3;
    const chargeMult = f.pendingChargeMult || 1.0;
    const giantMult = this.activeMutator?.id === 'giant' ? 1.35 : 1.0;
    const range = (wMeta ? wMeta.range : isUppercut ? 1.78 : 1.65) * (giantMult > 1 ? 1.18 : 1.0);
    const baseDmg = (wMeta ? wMeta.damage : isUppercut ? 19 : isCross ? 15 : 14) * chargeMult;
    const exhaustKnockMult = f.exhausted ? 0.55 : 1.0;
    const baseKb = (wMeta ? wMeta.knockback : isUppercut ? 12.8 : isCross ? 10.5 : 9.5) * chargeMult * giantMult * exhaustKnockMult;
    const mult = f.powerTimer > 0 ? 1.65 : 1.0;
    const stepKnockMult = isUppercut ? 1.12 : 1.0;
    const sprintKnockMult = f.sprintPunchBoost ? 1.15 : 1.0;
    const isCharged = chargeMult > 1.15;

    const comicText = isCharged
      ? '💥 TỤ LỰC!'
      : f.weaponType === 'pan'
        ? 'BONK!'
        : f.weaponType === 'bat'
          ? 'HOMERUN!'
          : f.weaponType === 'mallet'
            ? 'SQUEAK!'
            : f.weaponType === 'nunchucks'
              ? 'CHẠC!'
              : f.weaponType === 'shovel'
                ? 'HẤT TUNG!'
                : isUppercut
                  ? 'MÓC HÀM!'
                  : isCross
                    ? 'CHÁT!'
                    : 'BỐP!';

    let hitIntensity = mult > 1 || isCharged ? 1.4 : isCross ? 1.08 : 1.0;
    if (isUppercut) {
      hitIntensity = Math.min(1.45, 1.35 * (mult > 1 ? 1.1 : 1));
    }
    if (f.sprintPunchBoost) {
      hitIntensity = Math.min(1.45, Math.max(hitIntensity, 1.15));
    }

    const fx = Math.sin(f.facing);
    const fz = Math.cos(f.facing);
    const pos = f.body.position;

    let hitAny = false;
    for (const target of this.fighters) {
      if (
        target.id === f.id ||
        !target.alive ||
        target.action === 'downed' ||
        target.invulnTimer > 0 ||
        target.dodgeTimer > 0 ||
        f.attackHitIds.has(target.id) ||
        this.isFriendly(f, target)
      ) {
        continue;
      }

      const dx = target.body.position.x - pos.x;
      const dy = target.body.position.y - pos.y;
      const dz = target.body.position.z - pos.z;
      const distXZ = Math.hypot(dx, dz);
      if (distXZ > range + PHYSICS.FIGHTER_RADIUS * 0.5 || Math.abs(dy) > 1.55) continue;

      const dot = distXZ > 0.01 ? (dx * fx + dz * fz) / distXZ : 1;
      if (distXZ > 0.9 && dot < 0.15) continue;

      const dirX = distXZ > 0.01 ? dx / distXZ : fx;
      const dirZ = distXZ > 0.01 ? dz / distXZ : fz;

      if (!isCharged && this.tryResolveClash(f, target, dirX, dirZ)) {
        hitAny = true;
        continue;
      }

      f.attackHitIds.add(target.id);
      hitAny = true;

      if (this.tryResolveGuardOrParry(f, target, baseDmg * mult, dirX, dirZ, isCharged ? 2.6 : 1.0)) {
        continue;
      }

      const kbVel = baseKb * 0.45 * mult * stepKnockMult * sprintKnockMult;
      const shovelKoMult = f.weaponType === 'shovel' && target.action === 'ko' ? 1.4 : 1.0;
      const upLift =
        f.weaponType === 'shovel'
          ? 13.5 * shovelKoMult * (f.powerTimer > 0 ? 1.25 : 1.0)
          : (2.4 + baseKb * 0.14 * mult) * (isUppercut ? 1.38 : stepKnockMult);

      this.applyHitToTarget(
        f,
        target,
        baseDmg * mult,
        dirX * kbVel,
        upLift,
        dirZ * kbVel,
        isCharged ? '' : comicText,
        f.weaponType ?? undefined,
        hitIntensity,
        false,
        f.moveVariant,
      );

      if (isCharged) {
        this.disarmFighter(target, dirX, dirZ);
        this.emitEvent(
          'chargeHit',
          target.body.position.x,
          target.body.position.y + 0.6,
          target.body.position.z,
          {
            actorId: f.id,
            targetId: target.id,
            weaponType: f.weaponType ?? undefined,
            moveVariant: 2,
            text: '💥 TỤ LỰC!',
            intensity: 1.45,
          },
        );
      }
    }

    // Punch crates in arc
    for (const crate of [...this.crates]) {
      if (crate.grabbedBy || f.attackHitIds.has(crate.id)) continue;
      const dx = crate.body.position.x - pos.x;
      const dy = crate.body.position.y - pos.y;
      const dz = crate.body.position.z - pos.z;
      const distXZ = Math.hypot(dx, dz);
      if (distXZ > range + 0.65 || Math.abs(dy) > 1.6) continue;
      f.attackHitIds.add(crate.id);
      hitAny = true;
      const dirX = distXZ > 0.01 ? dx / distXZ : fx;
      const dirZ = distXZ > 0.01 ? dz / distXZ : fz;
      this.damageCrate(crate, baseDmg * mult, dirX * 9, dirZ * 9, f.id);
    }

    // Mallet AoE Ground-Pound bounce to nearby rivals
    if (f.weaponType === 'mallet' && hitAny && !f.malletAoeDone) {
      f.malletAoeDone = true;
      const aoeX = pos.x + fx * 0.65;
      const aoeZ = pos.z + fz * 0.65;
      for (const target of this.fighters) {
        if (
          target.id === f.id ||
          !target.alive ||
          target.action === 'downed' ||
          target.invulnTimer > 0 ||
          target.dodgeTimer > 0 ||
          f.attackHitIds.has(target.id) ||
          this.isFriendly(f, target)
        ) {
          continue;
        }
        const dx = target.body.position.x - aoeX;
        const dy = target.body.position.y - pos.y;
        const dz = target.body.position.z - aoeZ;
        const distXZ = Math.hypot(dx, dz);
        if (distXZ > 2.1 || Math.abs(dy) > 1.8) continue;

        f.attackHitIds.add(target.id);
        const dirX = distXZ > 0.01 ? dx / distXZ : fx;
        const dirZ = distXZ > 0.01 ? dz / distXZ : fz;
        if (this.tryResolveGuardOrParry(f, target, 8, dirX, dirZ)) continue;

        this.releaseGrab(target);
        target.ledgeGrabbing = false;
        if (!target.body.world) {
          this.world.addBody(target.body);
        }

        const malletOneHit = this.customRules.oneHitKo;
        const malletKb = this.customRules.knockbackMult * (malletOneHit ? 1.6 : 1);
        target.hp = Math.max(0, target.hp - (malletOneHit ? PHYSICS.MAX_HP : 8));
        target.lastHitById = f.id;
        target.lastHitWeapon = 'mallet';
        target.lastHitTimer = 5.5;
        f.comboCount += 1;
        f.comboCountTimer = 2.6;
        const mStats = this.getOrCreateStats(f.id);
        mStats.maxCombo = Math.max(mStats.maxCombo, f.comboCount);
        target.body.velocity.x += dirX * 5.2 * malletKb;
        target.body.velocity.y = Math.max(target.body.velocity.y, 4.8 * malletKb);
        target.body.velocity.z += dirZ * 5.2 * malletKb;
        target.knockbackTimer = 0.24;
        target.body.wakeUp();

        this.emitEvent(
          'hit',
          target.body.position.x,
          target.body.position.y + 0.5,
          target.body.position.z,
          {
            actorId: f.id,
            targetId: target.id,
            weaponType: 'mallet',
            text: 'BOING!',
            intensity: 0.9,
          },
        );

        if (target.hp <= 0 && target.action !== 'ko') {
          this.enterKO(target, f.id);
        }
      }
    }

    this.tryKickSoccerBall(
      f,
      range,
      13.5 + (wMeta ? wMeta.knockback * 0.35 : isUppercut ? 4 : 0),
      4.4,
    );

    if (
      this.bossState &&
      this.bossState.hp > 0 &&
      !f.attackHitIds.has('__boss__') &&
      Math.hypot(this.bossState.x - pos.x, this.bossState.z - pos.z) <= range + 3.4
    ) {
      f.attackHitIds.add('__boss__');
      hitAny = true;
      const bossDmg = (wMeta ? wMeta.damage * 1.65 : isUppercut ? 42 : 28) * chargeMult * mult;
      this.damageBoss(bossDmg, f.id, f.weaponType ?? undefined, false, isCharged ? 1.0 : 0);
    }

    if (isCharged) {
      const chTileBrks = this.arena.damageTileAt?.(pos.x + fx * 1.1, pos.y - 0.55, pos.z + fz * 1.1, 2.2, 48);
      if (chTileBrks) {
        for (const te of chTileBrks) {
          this.emitEvent(te.type, te.x, te.y, te.z, { actorId: f.id, text: te.text, intensity: 1.05 });
        }
      }
    }

    if (hitAny && f.weaponId && !f.swingConsumedDurability) {
      f.swingConsumedDurability = true;
      this.consumeHeldWeaponUse(f);
    }
  }

  private resolveHeadbuttHits(f: FighterState): void {
    const fx = Math.sin(f.facing);
    const fz = Math.cos(f.facing);
    const pos = f.body.position;
    const mult = (f.powerTimer > 0 ? 1.65 : 1.0) * (this.activeMutator?.id === 'giant' ? 1.3 : 1.0);

    for (const target of this.fighters) {
      if (
        target.id === f.id ||
        !target.alive ||
        target.action === 'downed' ||
        target.invulnTimer > 0 ||
        target.dodgeTimer > 0 ||
        f.attackHitIds.has(target.id) ||
        this.isFriendly(f, target)
      ) {
        continue;
      }

      const dx = target.body.position.x - pos.x;
      const dy = target.body.position.y - pos.y;
      const dz = target.body.position.z - pos.z;
      const distXZ = Math.hypot(dx, dz);
      if (distXZ > 1.7 || Math.abs(dy) > 1.45) continue;

      const dot = distXZ > 0.01 ? (dx * fx + dz * fz) / distXZ : 1;
      if (distXZ > 0.85 && dot < 0.2) continue;

      const dirX = distXZ > 0.01 ? dx / distXZ : fx;
      const dirZ = distXZ > 0.01 ? dz / distXZ : fz;
      if (this.tryResolveClash(f, target, dirX, dirZ)) continue;

      f.attackHitIds.add(target.id);
      const dmg = target.hp <= 50 ? target.hp : 38 * mult;
      if (this.tryResolveGuardOrParry(f, target, dmg, dirX, dirZ)) continue;

      this.applyHitToTarget(
        f,
        target,
        dmg,
        dirX * 8.2 * mult,
        3.6 * mult,
        dirZ * 8.2 * mult,
        'CỤNG ĐẦU!',
        undefined,
        1.25,
      );
    }

    for (const crate of [...this.crates]) {
      if (crate.grabbedBy || f.attackHitIds.has(crate.id)) continue;
      const dx = crate.body.position.x - pos.x;
      const dz = crate.body.position.z - pos.z;
      const distXZ = Math.hypot(dx, dz);
      if (distXZ > 2.1 || Math.abs(crate.body.position.y - pos.y) > 1.5) continue;
      f.attackHitIds.add(crate.id);
      const dirX = distXZ > 0.01 ? dx / distXZ : fx;
      const dirZ = distXZ > 0.01 ? dz / distXZ : fz;
      this.damageCrate(crate, 32 * mult, dirX * 11, dirZ * 11, f.id);
    }

    this.tryKickSoccerBall(f, 1.75, 16.5, 5.5, 0.1);
    if (
      this.bossState &&
      this.bossState.hp > 0 &&
      !f.attackHitIds.has('__boss__') &&
      Math.hypot(this.bossState.x - pos.x, this.bossState.z - pos.z) <= 3.8
    ) {
      f.attackHitIds.add('__boss__');
      this.damageBoss(45 * mult, f.id);
    }
  }

  private resolveDropkickHits(f: FighterState): void {
    const fx = Math.sin(f.facing);
    const fz = Math.cos(f.facing);
    const pos = f.body.position;
    const mult = (f.powerTimer > 0 ? 1.65 : 1.0) * (this.activeMutator?.id === 'giant' ? 1.3 : 1.0);
    const variant = f.moveVariant;
    const isSongPhi = variant === 2;
    const isRoundhouse = variant === 1;

    const hitDamage = (isSongPhi ? 30 : isRoundhouse ? 22 : 18) * mult;
    const hitKb = (isSongPhi ? 10.8 : isRoundhouse ? 9.5 : 8.0) * mult;
    const hitUp = (isSongPhi ? 6.2 : isRoundhouse ? 5.0 : 4.2) * mult;
    const hitText = isSongPhi ? 'SONG PHI CƯỚC!' : isRoundhouse ? 'ĐÁ XOAY!' : 'ĐÁ THẲNG!';
    const hitIntensity = isSongPhi ? 1.45 : isRoundhouse ? 1.25 : 1.1;

    for (const target of this.fighters) {
      if (
        target.id === f.id ||
        !target.alive ||
        target.action === 'downed' ||
        target.invulnTimer > 0 ||
        target.dodgeTimer > 0 ||
        f.attackHitIds.has(target.id) ||
        this.isFriendly(f, target)
      ) {
        continue;
      }

      const dx = target.body.position.x - pos.x;
      const dy = target.body.position.y - pos.y;
      const dz = target.body.position.z - pos.z;
      const distXZ = Math.hypot(dx, dz);

      if (isSongPhi) {
        if (Math.hypot(dx, dy, dz) > 1.85 && !(distXZ <= 1.95 && Math.abs(dy) <= 1.55)) continue;
      } else if (isRoundhouse) {
        // Wider horizontal sweep arc for 360° Spinning Roundhouse Kick
        if (distXZ > 2.15 || Math.abs(dy) > 1.55) continue;
        const dot = distXZ > 0.01 ? (dx * fx + dz * fz) / distXZ : 1;
        if (distXZ > 1.05 && dot < -0.35) continue;
      } else {
        // Crisp forward cone for Front Snap Kick
        if (distXZ > 1.95 || Math.abs(dy) > 1.5) continue;
        const dot = distXZ > 0.01 ? (dx * fx + dz * fz) / distXZ : 1;
        if (distXZ > 0.85 && dot < 0.22) continue;
      }

      const dirX = distXZ > 0.01 ? dx / distXZ : fx;
      const dirZ = distXZ > 0.01 ? dz / distXZ : fz;
      if (this.tryResolveClash(f, target, dirX, dirZ)) continue;

      f.attackHitIds.add(target.id);
      if (this.tryResolveGuardOrParry(f, target, hitDamage, dirX, dirZ)) continue;

      this.applyHitToTarget(
        f,
        target,
        hitDamage,
        dirX * hitKb,
        hitUp,
        dirZ * hitKb,
        hitText,
        undefined,
        hitIntensity,
        false,
        variant,
      );
    }

    for (const crate of [...this.crates]) {
      if (crate.grabbedBy || f.attackHitIds.has(crate.id)) continue;
      const dx = crate.body.position.x - pos.x;
      const dy = crate.body.position.y - pos.y;
      const dz = crate.body.position.z - pos.z;
      const crateRange = isRoundhouse ? 2.25 : 2.0;
      if (Math.hypot(dx, dy, dz) > crateRange) continue;
      f.attackHitIds.add(crate.id);
      const distXZ = Math.hypot(dx, dz);
      const dirX = distXZ > 0.01 ? dx / distXZ : fx;
      const dirZ = distXZ > 0.01 ? dz / distXZ : fz;
      this.damageCrate(crate, (isSongPhi ? 32 : isRoundhouse ? 25 : 22) * mult, dirX * 12, dirZ * 12, f.id);
    }

    this.tryKickSoccerBall(
      f,
      isRoundhouse ? 2.0 : 1.75,
      isSongPhi ? 21.0 : isRoundhouse ? 17.5 : 15.5,
      isSongPhi ? 6.6 : isRoundhouse ? 5.4 : 5.0,
      isSongPhi ? -0.2 : 0.05,
    );
    if (
      this.bossState &&
      this.bossState.hp > 0 &&
      !f.attackHitIds.has('__boss__') &&
      Math.hypot(this.bossState.x - pos.x, this.bossState.z - pos.z) <= 3.9
    ) {
      f.attackHitIds.add('__boss__');
      this.damageBoss((isSongPhi ? 52 : isRoundhouse ? 38 : 32) * mult, f.id);
    }
  }

  private applyHitToTarget(
    attacker: FighterState | null,
    target: FighterState,
    damage: number,
    impulseVx: number,
    impulseVy: number,
    impulseVz: number,
    text: string,
    weaponType?: WeaponType,
    intensity = 1.0,
    isUltDamage = false,
    moveVariant?: CombatMoveVariant,
    preserveGrab = false,
  ): void {
    if (!preserveGrab) {
      this.releaseGrab(target);
    }
    target.ledgeGrabbing = false;
    target.chargeTime = 0;
    target.chargeRatio = 0;
    target.guarding = false;

    if (!target.body.world) {
      this.world.addBody(target.body);
    }

    const missingRatio = 1 - Math.max(0, Math.min(100, target.hp)) / 100;
    const hpKbHoriz = 1.0 + 0.65 * missingRatio;
    const hpKbVert = 1.0 + 0.3 * missingRatio;

    if (attacker && attacker.id !== target.id) {
      target.lastHitById = attacker.id;
      target.lastHitWeapon = weaponType ?? null;
      target.lastHitTimer = 5.5;
      attacker.comboCount += 1;
      attacker.comboCountTimer = 2.6;
      const atkStats = this.getOrCreateStats(attacker.id);
      atkStats.maxCombo = Math.max(atkStats.maxCombo, attacker.comboCount);
      if (!isUltDamage) {
        this.addUltCharge(attacker, 14);
      }
    }
    if (!isUltDamage) {
      this.addUltCharge(target, 10);
    }

    const oneHit = this.customRules.oneHitKo;
    const ultResist =
      target.ultActiveTimer > 0 &&
      (target.animal === 'croc' || target.animal === 'golden')
        ? 0.25
        : 1.0;
    const kbMult = this.customRules.knockbackMult * (oneHit ? 1.6 : 1) * ultResist;
    const effectiveDamage = oneHit ? Math.max(damage, PHYSICS.MAX_HP) : damage;

    target.hp = Math.max(0, target.hp - effectiveDamage);
    // Blend knockback cleanly so simultaneous multi-hits don't catapult victims into orbit
    const dampPrev = target.knockbackTimer > 0.22 ? 0.35 : 0.65;
    target.body.velocity.x = target.body.velocity.x * dampPrev + impulseVx * kbMult * hpKbHoriz;
    target.body.velocity.y = Math.max(target.body.velocity.y * 0.25, 0) + impulseVy * kbMult * hpKbVert;
    target.body.velocity.z = target.body.velocity.z * dampPrev + impulseVz * kbMult * hpKbHoriz;
    target.knockbackTimer = 0.38;
    target.body.wakeUp();

    this.emitEvent(
      'hit',
      target.body.position.x,
      target.body.position.y + 0.5,
      target.body.position.z,
      {
        actorId: attacker?.id,
        targetId: target.id,
        weaponType,
        moveVariant,
        text: text || undefined,
        intensity,
      },
    );

    if (target.hp <= 0 && target.action !== 'ko' && target.action !== 'downed') {
      this.enterKO(target, attacker?.id);
    }
  }

  private enterKO(f: FighterState, attackerId?: string): void {
    this.releaseGrab(f);
    f.ledgeGrabbing = false;
    if (f.weaponId) {
      this.dropHeldWeapon(f);
    }
    if (attackerId && attackerId !== f.id) {
      this.getOrCreateStats(attackerId).kos += 1;
    }
    f.hp = 0;
    if (this.activeRoundRules === 'boss_raid' && !f.isDummy) {
      f.action = 'downed';
      f.downedTimer = 12.0;
      f.reviveProgress = 0;
      f.koTimer = 0;
      f.body.angularDamping = 0.2;
      this.emitEvent('ko', f.body.position.x, f.body.position.y + 0.8, f.body.position.z, {
        actorId: f.id,
        animal: f.animal,
        text: '🆘 GỤC RỒI!',
      });
      return;
    }
    f.action = 'ko';
    f.koTimer = f.isDummy || this.activeRoundRules === 'dojo' ? 1.1 : PHYSICS.KO_DURATION;
    f.comboStep = 0;
    f.comboWindowTimer = 0;
    f.sprintPunchBoost = false;
    f.throwFollowThrough = false;
    f.malletAoeDone = false;
    f.needsImmediatePunchHit = false;
    f.attackHitDelay = 0;
    f.jumpBufferTimer = 0;
    f.punchBufferTimer = 0;
    f.kickBufferTimer = 0;
    f.grabBufferTimer = 0;
    f.dodgeBufferTimer = 0;
    f.body.angularDamping = 0.2;
    this.emitEvent('ko', f.body.position.x, f.body.position.y + 0.8, f.body.position.z, {
      actorId: f.id,
      animal: f.animal,
      text: 'KO!',
    });
  }

  private wakeFighter(f: FighterState): void {
    if (f.grabbedById) {
      const carrier = this.fighterMap.get(f.grabbedById);
      if (carrier) {
        const fx = Math.sin(carrier.facing);
        const fz = Math.cos(carrier.facing);
        carrier.grabTargetId = null;
        carrier.grabPart = null;
        carrier.grabHoldTime = 0;
        if (carrier.action === 'carrying') carrier.action = 'idle';
        f.grabbedById = null;
        f.grabPart = null;
        if (!f.body.world) this.world.addBody(f.body);
        const safeWakePos = this.computeSafeReleasePos(
          carrier.body.position.x,
          carrier.body.position.y,
          carrier.body.position.z,
          fx,
          fz,
          0.75,
          0.95,
        );
        f.body.position.set(safeWakePos.x, safeWakePos.y, safeWakePos.z);
        f.body.velocity.set(fx * 4.5, 4.5, fz * 4.5);
      }
    }

    f.hp = PHYSICS.MAX_HP;
    f.stamina = PHYSICS.MAX_STAMINA;
    f.koTimer = 0;
    f.frozenTimer = 0;
    f.shockedTimer = 0;
    f.struggleProgress = 0;
    f.grabHoldTime = 0;
    f.throwSpinTimer = 0;
    f.ultSlamArmed = false;
    f.ledgeGrabbing = false;
    f.invulnTimer = 0.8;
    f.action = 'idle';
    f.comboStep = 0;
    f.comboWindowTimer = 0;
    f.sprintPunchBoost = false;
    f.throwFollowThrough = false;
    f.malletAoeDone = false;
    f.needsImmediatePunchHit = false;
    f.attackHitDelay = 0;
    f.jumpBufferTimer = 0;
    f.punchBufferTimer = 0;
    f.kickBufferTimer = 0;
    f.grabBufferTimer = 0;
    f.dodgeBufferTimer = 0;
    f.tiltX = 0;
    f.tiltZ = 0;
    f.spinY = 0;
    f.body.linearDamping = 0.35;
    f.body.angularDamping = 0.95;
    f.body.angularVelocity.scale(0.1, f.body.angularVelocity);
    f.body.velocity.y = Math.max(f.body.velocity.y, 2.8);
    f.body.wakeUp();

    this.emitEvent('wake', f.body.position.x, f.body.position.y + 0.6, f.body.position.z, {
      actorId: f.id,
      animal: f.animal,
    });
  }

  private equipWeapon(f: FighterState, weapon: WeaponState): void {
    this.getOrCreateStats(f.id).usedWeapon = true;
    if (weapon.type === 'candy') {
      f.powerTimer = 7.0;
      f.stamina = PHYSICS.MAX_STAMINA;
      f.hp = Math.min(PHYSICS.MAX_HP, f.hp + 20);
      this.removeWeapon(weapon);
      this.emitEvent('powerup', f.body.position.x, f.body.position.y + 0.8, f.body.position.z, {
        actorId: f.id,
        weaponType: 'candy',
        text: 'SIÊU LỰC!',
      });
      this.emitEvent('pickup', f.body.position.x, f.body.position.y + 0.5, f.body.position.z, {
        actorId: f.id,
        weaponType: 'candy',
      });
      return;
    }

    weapon.holderId = f.id;
    weapon.throwerId = f.id;
    weapon.dropping = false;
    if (weapon.body.world) {
      this.world.removeBody(weapon.body);
    }

    if (weapon.type === 'bomb' && weapon.fuseTimer <= 0) {
      weapon.fuseTimer = WEAPONS.bomb.fuseTime;
      weapon.maxFuse = WEAPONS.bomb.fuseTime;
    }

    f.weaponId = weapon.id;
    f.weaponType = weapon.type;
    f.grabCooldown = Math.max(f.grabCooldown, 0.24);

    this.emitEvent('pickup', f.body.position.x, f.body.position.y + 0.5, f.body.position.z, {
      actorId: f.id,
      weaponType: weapon.type,
    });
  }

  private throwHeldWeapon(f: FighterState, forwardSpeed: number, upwardSpeed: number): void {
    if (!f.weaponId) return;
    const weapon = this.weapons.find((w) => w.id === f.weaponId);
    f.weaponId = null;
    f.weaponType = null;
    if (!weapon) return;

    const fx = Math.sin(f.facing);
    const fz = Math.cos(f.facing);
    weapon.holderId = null;
    weapon.throwerId = f.id;
    weapon.x = f.body.position.x + fx * 0.85;
    weapon.y = f.body.position.y + 0.9;
    weapon.z = f.body.position.z + fz * 0.85;
    weapon.vx = fx * forwardSpeed + f.body.velocity.x * 0.35;
    weapon.vy = upwardSpeed;
    weapon.vz = fz * forwardSpeed + f.body.velocity.z * 0.35;

    weapon.body.position.set(weapon.x, weapon.y, weapon.z);
    weapon.body.velocity.set(weapon.vx, weapon.vy, weapon.vz);
    if (!weapon.body.world) {
      this.world.addBody(weapon.body);
    }
    weapon.body.wakeUp();

    this.emitEvent('throw', weapon.x, weapon.y, weapon.z, {
      actorId: f.id,
      weaponType: weapon.type,
    });
  }

  private dropHeldWeapon(f: FighterState): void {
    this.throwHeldWeapon(f, 2.2, 3.0);
  }

  private updateWeapons(dt: number): void {
    // Spawn periodic weapons (disabled when weaponRate === 'off', ~2x faster & +2 cap on 'rain')
    if (this.customRules.weaponRate !== 'off') {
      const isWeaponsMode = this.soloMode === 'weapons';
      const isRain = this.customRules.weaponRate === 'rain';
      const maxUnheld = (isWeaponsMode ? 7 : 4) + (isRain ? 2 : 0);
      const unheldCount = this.weapons.filter((w) => !w.holderId).length;
      this.weaponSpawnTimer -= dt;
      if (this.weaponSpawnTimer <= 0) {
        this.weaponSpawnTimer =
          isRain || isWeaponsMode ? 3.3 + Math.random() * 1.5 : 8.2 + Math.random() * 3.0;
        if (unheldCount < maxUnheld) {
          this.spawnRandomWeapon();
        }
      }
    }

    const toRemove: WeaponState[] = [];
    const killY = MAPS[this.currentMap].killY;

    for (const w of this.weapons) {
      if (w.holderId) {
        const holder = this.fighterMap.get(w.holderId);
        if (!holder || !holder.alive) {
          w.holderId = null;
          w.body.position.set(w.x, w.y, w.z);
          if (!w.body.world) this.world.addBody(w.body);
        } else {
          const rightX = Math.cos(holder.facing) * 0.42;
          const rightZ = -Math.sin(holder.facing) * 0.42;
          w.x = holder.body.position.x + rightX;
          w.y = holder.body.position.y + 0.3;
          w.z = holder.body.position.z + rightZ;
          w.vx = holder.body.velocity.x;
          w.vy = holder.body.velocity.y;
          w.vz = holder.body.velocity.z;
          w.rotY = holder.facing;
        }
      } else if (w.dropping) {
        w.y -= 3.2 * dt;
        w.vy = -3.2;
        w.rotY += 1.4 * dt;
        if (w.y <= w.dropTargetY) {
          w.y = w.dropTargetY;
          w.vy = 0;
          w.dropping = false;
          w.body.position.set(w.x, w.y, w.z);
          w.body.velocity.set(0, 0, 0);
          if (!w.body.world) {
            this.world.addBody(w.body);
          }
        }
      } else {
        w.x = w.body.position.x;
        w.y = w.body.position.y;
        w.z = w.body.position.z;
        w.vx = w.body.velocity.x;
        w.vy = w.body.velocity.y;
        w.vz = w.body.velocity.z;
        w.rotY += dt * 0.8;

        if (w.y < killY && (w.type !== 'bomb' || w.fuseTimer <= 0 || w.y < killY - 6)) {
          toRemove.push(w);
        }
      }

      // Tick ignited bombs
      if (w.type === 'bomb' && w.fuseTimer > 0) {
        w.fuseTimer -= dt;
        if (w.fuseTimer <= 0) {
          this.detonateBomb(w);
          toRemove.push(w);
        }
      }
    }

    for (const w of toRemove) {
      this.removeWeapon(w);
    }
  }

  private spawnRandomWeapon(): void {
    const type = WEAPON_TYPES[Math.floor(Math.random() * WEAPON_TYPES.length)];
    const pt = this.arena.getSafeDropPoint(Math.random);
    const id = `wpn_${++this.weaponSeq}`;
    const body = new CANNON.Body({
      mass: 0.7,
      material: this.weaponMaterial,
      position: new CANNON.Vec3(pt.x, pt.y + 8.5, pt.z),
      linearDamping: 0.45,
      angularDamping: 0.7,
      collisionFilterGroup: COL_WEAPON,
      collisionFilterMask: COL_ARENA | COL_WEAPON,
    });
    body.addShape(new CANNON.Sphere(0.32));

    const weapon: WeaponState = {
      id,
      type,
      body,
      x: pt.x,
      y: pt.y + 8.5,
      z: pt.z,
      vx: 0,
      vy: -3.2,
      vz: 0,
      rotY: Math.random() * Math.PI * 2,
      holderId: null,
      fuseTimer: 0,
      maxFuse: WEAPONS[type].fuseTime,
      dropping: true,
      dropTargetY: pt.y + 0.36,
      usesLeft: WEAPONS[type].uses,
    };

    this.weapons.push(weapon);
    this.emitEvent('weaponDrop', weapon.x, weapon.y, weapon.z, {
      weaponType: type,
    });
  }

  private detonateBomb(bomb: WeaponState): void {
    if (bomb.holderId) {
      const holder = this.fighterMap.get(bomb.holderId);
      if (holder) {
        holder.weaponId = null;
        holder.weaponType = null;
      }
    }

    const bx = bomb.x;
    const by = bomb.y;
    const bz = bomb.z;
    const blastRadius = 4.8;

    this.emitEvent('explosion', bx, by, bz, {
      weaponType: 'bomb',
      text: 'BOOM!',
      intensity: 1.6,
    });

    const bombThrower = bomb.throwerId ? (this.fighterMap.get(bomb.throwerId) ?? null) : null;
    for (const f of this.fighters) {
      if (!f.alive || f.action === 'downed' || f.invulnTimer > 0 || f.dodgeTimer > 0) continue;
      const dx = f.body.position.x - bx;
      const dy = f.body.position.y - by;
      const dz = f.body.position.z - bz;
      const dist = Math.hypot(dx, dy, dz);
      if (dist > blastRadius) continue;

      const falloff = 1 - 0.45 * (dist / blastRadius);
      const distXZ = Math.hypot(dx, dz);
      const dirX = distXZ > 0.05 ? dx / distXZ : Math.cos(f.facing);
      const dirZ = distXZ > 0.05 ? dz / distXZ : Math.sin(f.facing);

      if (this.tryResolveGuardOrParry(null, f, WEAPONS.bomb.damage * falloff, dirX, dirZ)) {
        continue;
      }

      this.getOrCreateStats(f.id).bombsEaten += 1;
      this.disarmFighter(f, dirX, dirZ);
      f.stumbleTimer = Math.max(f.stumbleTimer, 0.85);

      const creditAttacker =
        bombThrower && bombThrower.id !== f.id && !this.isFriendly(bombThrower, f)
          ? bombThrower
          : null;

      this.applyHitToTarget(
        creditAttacker,
        f,
        WEAPONS.bomb.damage * falloff,
        dirX * 19.0 * falloff,
        10.5 * falloff,
        dirZ * 19.0 * falloff,
        'BOOM!',
        'bomb',
        1.5,
      );
    }

    for (const other of this.weapons) {
      if (other.id === bomb.id || other.holderId || other.dropping || !other.body.world) continue;
      const dx = other.x - bx;
      const dy = other.y - by;
      const dz = other.z - bz;
      const dist = Math.hypot(dx, dy, dz);
      if (dist <= blastRadius && dist > 0.05) {
        const s = (1 - dist / blastRadius) * 14;
        other.body.velocity.x += (dx / dist) * s;
        other.body.velocity.y += 6.5;
        other.body.velocity.z += (dz / dist) * s;
      }
    }

    if (
      this.bossState &&
      this.bossState.hp > 0 &&
      Math.hypot(this.bossState.x - bx, this.bossState.z - bz) <= blastRadius + 2.8
    ) {
      this.damageBoss(95, bomb.holderId ?? undefined, 'bomb', false, 1.1);
    }
    const bombTiles = this.arena.damageTileAt?.(bx, by, bz, blastRadius, 65);
    if (bombTiles) {
      for (const te of bombTiles) {
        this.emitEvent(te.type, te.x, te.y, te.z, { text: te.text, intensity: 1.1 });
      }
    }
  }

  private applyWallBounces(): void {
    for (const f of this.fighters) {
      if (!f.alive || f.ledgeGrabbing || f.wallBounceCd > 0) continue;
      if (f.knockbackTimer <= 0 && !(f.action === 'dropkick' && f.moveVariant === 2)) continue;

      for (const c of this.world.contacts) {
        let nx = 0;
        let ny = 0;
        let nz = 0;
        if (c.bi === f.body && c.bj.collisionFilterGroup === COL_ARENA) {
          nx = -c.ni.x;
          ny = -c.ni.y;
          nz = -c.ni.z;
        } else if (c.bj === f.body && c.bi.collisionFilterGroup === COL_ARENA) {
          nx = c.ni.x;
          ny = c.ni.y;
          nz = c.ni.z;
        } else {
          continue;
        }

        const horizMag = Math.hypot(nx, nz);
        if (Math.abs(ny) > 0.45 || horizMag < 0.72) continue;
        const ux = nx / horizMag;
        const uz = nz / horizMag;
        const approach = -(f.preStepVx * ux + f.preStepVz * uz);
        if (approach > 7.2) {
          f.wallBounceCd = 0.22;
          f.stumbleTimer = Math.max(f.stumbleTimer, 0.65);
          f.body.velocity.x += ux * approach * 0.55;
          f.body.velocity.z += uz * approach * 0.55;
          f.body.velocity.y = Math.max(f.body.velocity.y, 1.8);
          f.body.wakeUp();
          break;
        }
      }
    }
  }

  private updateMapProps(dt: number): void {
    for (const p of this.mapProps) {
      if (p.cooldown > 0) p.cooldown = Math.max(0, p.cooldown - dt);
      if (p.activeTimer && p.activeTimer > 0) {
        p.activeTimer = Math.max(0, p.activeTimer - dt);
      }

      if (p.kind === 'jump_pad' && p.cooldown <= 0) {
        for (const f of this.fighters) {
          if (!f.alive || f.action === 'ko' || f.action === 'downed' || f.grabbedById || f.frozenTimer > 0) continue;
          const distXZ = Math.hypot(f.body.position.x - p.x, f.body.position.z - p.z);
          const dy = Math.abs(f.body.position.y - p.y);
          if (distXZ <= 1.2 && dy <= 1.15) {
            f.body.velocity.y = 14.5;
            f.grounded = false;
            f.coyoteTimer = 0;
            f.body.wakeUp();
            p.cooldown = 2.0;
            p.activeTimer = 0.45;
            this.emitEvent('jumpPad', p.x, p.y + 0.35, p.z, {
              actorId: f.id,
              text: 'BOING!',
              intensity: 1.05,
            });
            break;
          }
        }
      }
    }
  }

  private updateChaosMutator(dt: number): void {
    if (!this.customRules.enableChaos) {
      if (this.activeMutator) {
        this.activeMutator = null;
        this.world.gravity.set(0, this.getBaseGravityY(), 0);
      }
      return;
    }

    if (this.activeMutator) {
      this.activeMutator.timeLeft = Math.max(0, this.activeMutator.timeLeft - dt);
      if (this.activeMutator.id === 'low_gravity') {
        this.world.gravity.set(0, this.getEffectiveGravityY(), 0);
      } else if (this.activeMutator.id === 'banana_rain') {
        this.mutatorRainTimer -= dt;
        if (this.mutatorRainTimer <= 0) {
          this.mutatorRainTimer = 2.8;
          const pt = this.arena.getSafeDropPoint(Math.random);
          this.projectiles.push({
            id: `proj_${++this.projectileSeq}`,
            kind: 'banana_trap',
            ownerId: '__chaos__',
            x: pt.x,
            y: pt.y + 0.08,
            z: pt.z,
            vx: 0,
            vy: 0,
            vz: 0,
            rotY: Math.random() * Math.PI * 2,
            armed: true,
            armTimer: 0,
            life: 16,
          });
        }
      } else if (this.activeMutator.id === 'bomb_rain') {
        this.mutatorRainTimer -= dt;
        if (this.mutatorRainTimer <= 0) {
          this.mutatorRainTimer = 3.5;
          this.spawnSpecificWeapon('bomb', 3.2);
        }
      }

      if (this.activeMutator.timeLeft <= 0) {
        this.activeMutator = null;
        this.world.gravity.set(0, this.getBaseGravityY(), 0);
        this.mutatorCooldown = this.effectiveGameMode === 'party_cup' ? 12.5 : 25.0;
      }
      return;
    }

    this.mutatorCooldown -= dt;
    if (this.mutatorCooldown <= 0) {
      const id = CHAOS_MUTATOR_IDS[this.mutatorIdx % CHAOS_MUTATOR_IDS.length];
      this.mutatorIdx += 1;
      const meta = CHAOS_MUTATORS[id];
      this.activeMutator = { id, timeLeft: meta.duration, duration: meta.duration };
      this.mutatorRainTimer = 0.35;
      if (id === 'low_gravity') {
        this.world.gravity.set(0, this.getEffectiveGravityY(), 0);
      }
      this.emitEvent('chaosEvent', 0, 2.5, 0, {
        text: `${meta.icon} ${meta.name}!`,
        intensity: 1.25,
      });
    }
  }

  private spawnSpecificWeapon(
    type: WeaponType,
    initialFuse = 0,
    ptOverride?: { x: number; y: number; z: number },
  ): void {
    const pt = ptOverride ?? this.arena.getSafeDropPoint(Math.random);
    const id = `wpn_${++this.weaponSeq}`;
    const dropY = ptOverride ? 3.2 : pt.y + 8.5;
    const body = new CANNON.Body({
      mass: 0.7,
      material: this.weaponMaterial,
      position: new CANNON.Vec3(pt.x, dropY, pt.z),
      linearDamping: 0.45,
      angularDamping: 0.7,
      collisionFilterGroup: COL_WEAPON,
      collisionFilterMask: COL_ARENA | COL_WEAPON,
    });
    body.addShape(new CANNON.Sphere(0.32));

    const weapon: WeaponState = {
      id,
      type,
      body,
      x: pt.x,
      y: dropY,
      z: pt.z,
      vx: 0,
      vy: -3.2,
      vz: 0,
      rotY: Math.random() * Math.PI * 2,
      holderId: null,
      fuseTimer: initialFuse,
      maxFuse: initialFuse > 0 ? initialFuse : WEAPONS[type].fuseTime,
      dropping: true,
      dropTargetY: pt.y + 0.36,
      usesLeft: WEAPONS[type].uses,
    };
    this.weapons.push(weapon);
    this.emitEvent('weaponDrop', weapon.x, weapon.y, weapon.z, {
      weaponType: type,
    });
  }

  private spawnCrate(kind?: 'wooden' | 'mystery', ptOverride?: { x: number; y: number; z: number }): void {
    const pt = ptOverride ?? this.arena.getSafeDropPoint(Math.random);
    const crateKind = kind ?? (Math.random() < 0.38 ? 'mystery' : 'wooden');
    const body = new CANNON.Body({
      mass: 2.2,
      material: this.crateMaterial,
      position: new CANNON.Vec3(pt.x, pt.y + 3.2, pt.z),
      linearDamping: 0.35,
      angularDamping: 0.9,
      collisionFilterGroup: COL_WEAPON,
      collisionFilterMask: COL_ARENA | COL_FIGHTER | COL_WEAPON,
    });
    body.addShape(new CANNON.Box(new CANNON.Vec3(0.475, 0.475, 0.475)));
    this.world.addBody(body);

    this.crates.push({
      id: `crate_${++this.crateSeq}`,
      kind: crateKind,
      body,
      hp: 45,
      maxHp: 45,
      yaw: Math.random() * Math.PI * 2,
      grabbedBy: null,
      throwerId: null,
      thrownTimer: 0,
    });
  }

  private damageCrate(
    crate: CrateState,
    damage: number,
    impulseX: number,
    impulseZ: number,
    attackerId?: string,
  ): void {
    crate.hp -= damage;
    if (crate.body.world) {
      crate.body.velocity.x += impulseX;
      crate.body.velocity.y = Math.max(crate.body.velocity.y, 2.5);
      crate.body.velocity.z += impulseZ;
      crate.body.wakeUp();
    }
    if (crate.hp <= 0) {
      this.shatterCrate(crate, attackerId);
    }
  }

  private shatterCrate(crate: CrateState, attackerId?: string): void {
    const cx = crate.body.position.x;
    const cy = crate.body.position.y;
    const cz = crate.body.position.z;

    if (crate.grabbedBy) {
      const holder = this.fighterMap.get(crate.grabbedBy);
      if (holder && holder.carriedCrateId === crate.id) {
        holder.carriedCrateId = null;
        if (holder.action === 'carrying') holder.action = 'idle';
      }
    }
    if (crate.body.world) {
      this.world.removeBody(crate.body);
    }
    const idx = this.crates.indexOf(crate);
    if (idx !== -1) this.crates.splice(idx, 1);

    if (attackerId) {
      this.getOrCreateStats(attackerId).cratesBroken += 1;
    }

    this.emitEvent('crateBreak', cx, cy + 0.4, cz, {
      actorId: attackerId,
      text: crate.kind === 'mystery' ? '🎁 ĐẬP HỘP!' : '📦 VỠ THÙNG!',
      intensity: 1.15,
    });

    if (crate.kind === 'mystery' && Math.random() < 0.35) {
      // Spawn 2 bouncy short-fuse bomblets
      for (const sx of [-1, 1]) {
        const type: WeaponType = 'bomb';
        const body = new CANNON.Body({
          mass: 0.7,
          material: this.weaponMaterial,
          position: new CANNON.Vec3(cx + sx * 0.45, cy + 0.5, cz),
          linearDamping: 0.45,
          angularDamping: 0.7,
          collisionFilterGroup: COL_WEAPON,
          collisionFilterMask: COL_ARENA | COL_WEAPON,
        });
        body.addShape(new CANNON.Sphere(0.32));
        body.velocity.set(sx * 3.8, 4.8, (Math.random() - 0.5) * 4);
        this.world.addBody(body);
        this.weapons.push({
          id: `wpn_${++this.weaponSeq}`,
          type,
          body,
          x: cx + sx * 0.45,
          y: cy + 0.5,
          z: cz,
          vx: body.velocity.x,
          vy: body.velocity.y,
          vz: body.velocity.z,
          rotY: 0,
          holderId: null,
          fuseTimer: 1.8,
          maxFuse: 1.8,
          dropping: false,
          dropTargetY: cy,
          usesLeft: 1,
        });
      }
      return;
    }

    const rewardPool: WeaponType[] =
      crate.kind === 'mystery'
        ? ['candy', 'freeze', 'taser', 'plunger', 'mallet']
        : ['pan', 'bat', 'candy', 'banana', 'taser'];
    const rType = rewardPool[Math.floor(Math.random() * rewardPool.length)];
    const wBody = new CANNON.Body({
      mass: 0.7,
      material: this.weaponMaterial,
      position: new CANNON.Vec3(cx, cy + 0.45, cz),
      linearDamping: 0.45,
      angularDamping: 0.7,
      collisionFilterGroup: COL_WEAPON,
      collisionFilterMask: COL_ARENA | COL_WEAPON,
    });
    wBody.addShape(new CANNON.Sphere(0.32));
    wBody.velocity.set((Math.random() - 0.5) * 3, 4.2, (Math.random() - 0.5) * 3);
    this.world.addBody(wBody);
    this.weapons.push({
      id: `wpn_${++this.weaponSeq}`,
      type: rType,
      body: wBody,
      x: cx,
      y: cy + 0.45,
      z: cz,
      vx: wBody.velocity.x,
      vy: wBody.velocity.y,
      vz: wBody.velocity.z,
      rotY: 0,
      holderId: null,
      fuseTimer: 0,
      maxFuse: WEAPONS[rType].fuseTime,
      dropping: false,
      dropTargetY: cy,
      usesLeft: WEAPONS[rType].uses,
    });
  }

  private updateCrates(dt: number): void {
    this.crateSpawnTimer -= dt;
    if (this.crateSpawnTimer <= 0) {
      this.crateSpawnTimer = 9.5 + Math.random() * 4.5;
      if (this.crates.length < 3) {
        this.spawnCrate();
      }
    }

    const killY = MAPS[this.currentMap].killY;
    for (const c of [...this.crates]) {
      if (c.grabbedBy) continue;
      if (c.thrownTimer > 0) {
        c.thrownTimer = Math.max(0, c.thrownTimer - dt);
        const speed = c.body.velocity.length();
        for (const f of this.fighters) {
          if (!f.alive || f.action === 'downed' || f.id === c.throwerId || f.dodgeTimer > 0 || f.invulnTimer > 0) continue;
          const dist = Math.hypot(
            f.body.position.x - c.body.position.x,
            f.body.position.y - c.body.position.y,
            f.body.position.z - c.body.position.z,
          );
          if (dist < 1.15 && speed > 4.5) {
            const attacker = c.throwerId ? this.fighterMap.get(c.throwerId) ?? null : null;
            if (this.isFriendly(attacker, f)) continue;
            const dXZ = Math.hypot(c.body.velocity.x, c.body.velocity.z) || 1;
            if (!this.tryResolveGuardOrParry(attacker, f, 22, c.body.velocity.x / dXZ, c.body.velocity.z / dXZ)) {
              this.applyHitToTarget(
                attacker,
                f,
                22,
                (c.body.velocity.x / dXZ) * 9.5,
                5.2,
                (c.body.velocity.z / dXZ) * 9.5,
                '📦 ĐẬP THÙNG!',
                undefined,
                1.2,
              );
            }
            this.shatterCrate(c, c.throwerId ?? undefined);
            break;
          }
        }
        if (!this.crates.includes(c)) continue;
        if (
          this.bossState &&
          this.bossState.hp > 0 &&
          speed > 4.5 &&
          Math.hypot(this.bossState.x - c.body.position.x, this.bossState.z - c.body.position.z) <= 3.5
        ) {
          this.damageBoss(55, c.throwerId ?? undefined);
          this.shatterCrate(c, c.throwerId ?? undefined);
          continue;
        }
      }

      if (c.body.position.y < killY - 1.5) {
        if (c.body.world) this.world.removeBody(c.body);
        const idx = this.crates.indexOf(c);
        if (idx !== -1) this.crates.splice(idx, 1);
      }
    }
  }

  private removeWeapon(w: WeaponState): void {
    if (w.body.world) {
      this.world.removeBody(w.body);
    }
    const idx = this.weapons.indexOf(w);
    if (idx !== -1) {
      this.weapons.splice(idx, 1);
    }
  }

  private resolveFighterBallInteractions(): void {
    if (!this.ballBody || this.phase !== 'playing') return;
    const bp = this.ballBody.position;
    const bv = this.ballBody.velocity;
    const ballRadius = this.activeRoundRules === 'hockey' ? PUCK_RADIUS : BALL_RADIUS;
    const touchThresh = ballRadius + PHYSICS.FIGHTER_RADIUS + 0.18;

    for (const f of this.fighters) {
      if (!f.alive || !f.body.world) continue;
      const dx = bp.x - f.body.position.x;
      const dy = bp.y - f.body.position.y;
      const dz = bp.z - f.body.position.z;
      const dist = Math.hypot(dx, dy, dz);
      if (dist > touchThresh) continue;

      this.ballLastTouchId = f.id;
      if (f.team) {
        this.ballLastTeamTouchId[f.team] = f.id;
      }

      const fSpeedXZ = Math.hypot(f.body.velocity.x, f.body.velocity.z);
      if (fSpeedXZ > 1.2 && dist > 0.05) {
        const inv = 1 / dist;
        const nx = dx * inv;
        const nz = dz * inv;
        const align = (f.body.velocity.x * nx + f.body.velocity.z * nz) / fSpeedXZ;
        if (align > 0.15) {
          const isHockey = this.activeRoundRules === 'hockey';
          const boost = Math.min(isHockey ? 10.5 : 7.5, fSpeedXZ * (isHockey ? 0.85 : 0.65));
          bv.x += nx * boost * (isHockey ? 0.6 : 0.45);
          bv.y = Math.max(bv.y, isHockey ? 0.35 : 1.4);
          bv.z += nz * boost * (isHockey ? 0.6 : 0.45);
          this.ballBody.wakeUp();
        }
      }
    }
  }

  private updateBallState(dt: number): void {
    if (!this.ballBody) return;
    const bp = this.ballBody.position;
    const bv = this.ballBody.velocity;
    const isHockey = this.activeRoundRules === 'hockey';
    const ballRadius = isHockey ? PUCK_RADIUS : BALL_RADIUS;

    this.ballSpinX += (bv.z / ballRadius) * dt;
    this.ballSpinZ -= (bv.x / ballRadius) * dt;

    if (this.phase === 'playing' && bp.y < -4.0) {
      bp.set(0, isHockey ? 0.7 : 1.5, 0);
      bv.set(0, 0, 0);
      this.ballBody.angularVelocity.set(0, 0, 0);
    }
  }

  private updateProjectiles(dt: number): void {
    if (this.projectiles.length === 0) return;
    const toRemove = new Set<ProjectileState>();

    for (const p of this.projectiles) {
      p.life -= dt;
      if (p.life <= 0) {
        toRemove.add(p);
        continue;
      }

      const owner = this.fighterMap.get(p.ownerId) ?? null;

      if (p.kind === 'banana_trap') {
        if (!p.armed) {
          p.armTimer -= dt;
          if (p.armTimer <= 0) {
            p.armed = true;
          }
          continue;
        }
        if (this.arena.getSurfaceY(p.x, p.z) === null && p.y > -2.5) {
          toRemove.add(p);
          continue;
        }

        for (const f of this.fighters) {
          if (
            !f.alive ||
            f.action === 'downed' ||
            f.invulnTimer > 0 ||
            f.dodgeTimer > 0 ||
            f.grabbedById ||
            this.isFriendly(owner, f)
          ) {
            continue;
          }
          const distXZ = Math.hypot(f.body.position.x - p.x, f.body.position.z - p.z);
          const dy = Math.abs(f.body.position.y - (p.y + PHYSICS.FIGHTER_RADIUS * 0.5));
          if (distXZ <= 0.85 && dy <= 0.7) {
            const vMag = Math.hypot(f.body.velocity.x, f.body.velocity.z);
            const slipX = vMag > 0.5 ? f.body.velocity.x / vMag : Math.sin(f.facing);
            const slipZ = vMag > 0.5 ? f.body.velocity.z / vMag : Math.cos(f.facing);

            const oneHitBanana = this.customRules.oneHitKo;
            const kbBanana = this.customRules.knockbackMult * (oneHitBanana ? 1.6 : 1);
            const nextHpBanana = oneHitBanana ? 0 : Math.max(0, f.hp - WEAPONS.banana.damage);
            this.enterKO(f, owner?.id);
            f.hp = nextHpBanana;
            f.koTimer = f.isDummy || this.activeRoundRules === 'dojo' ? 1.1 : 1.6;
            f.body.velocity.set(slipX * 7.5 * kbBanana, 7.5 * kbBanana, slipZ * 7.5 * kbBanana);
            f.knockbackTimer = 0.45;
            f.stumbleTimer = Math.max(f.stumbleTimer, 1.5);
            f.body.wakeUp();

            if (owner) {
              f.lastHitById = owner.id;
              f.lastHitWeapon = 'banana';
              f.lastHitTimer = 5.5;
              this.getOrCreateStats(owner.id).slips += 1;
            }

            this.emitEvent('slip', f.body.position.x, f.body.position.y + 0.5, f.body.position.z, {
              actorId: owner?.id,
              targetId: f.id,
              weaponType: 'banana',
              text: 'TRƯỢT CHUỐI!',
              intensity: 1.15,
            });
            toRemove.add(p);
            break;
          }
        }
        continue;
      }

      // Sticky Bomb (follows attached fighter or sticks on surface, ticks fuseTimer -> AoE blast)
      if (p.kind === 'sticky_bomb') {
        if (p.fuseTimer !== undefined) {
          p.fuseTimer -= dt;
          if (p.fuseTimer <= 0) {
            this.detonateProjectileBlast(p, 4.2, WEAPONS.sticky_bomb.damage, 17.5, 'sticky_bomb');
            toRemove.add(p);
            continue;
          }
        }
        if (p.attachedToId) {
          if (p.attachedToId === '__boss__' && this.bossState && this.bossState.hp > 0) {
            p.x = this.bossState.x;
            p.y = this.bossState.y + 1.5;
            p.z = this.bossState.z;
            p.vx = 0;
            p.vy = 0;
            p.vz = 0;
            continue;
          }
          const victim = this.fighterMap.get(p.attachedToId);
          if (victim && victim.alive) {
            p.x = victim.body.position.x;
            p.y = victim.body.position.y + 0.92;
            p.z = victim.body.position.z;
            p.vx = 0;
            p.vy = 0;
            p.vz = 0;
          } else {
            p.attachedToId = undefined;
          }
          continue;
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        p.vy -= 9.5 * dt;
        const surfY = this.arena.getSurfaceY(p.x, p.z);
        if (surfY !== null && p.y <= surfY + 0.25 && p.vy < 0) {
          p.y = surfY + 0.25;
          p.vx = 0;
          p.vy = 0;
          p.vz = 0;
        } else if (p.y < -6.5) {
          toRemove.add(p);
          continue;
        }
        if (
          this.bossState &&
          this.bossState.hp > 0 &&
          Math.hypot(this.bossState.x - p.x, this.bossState.z - p.z) <= 3.3
        ) {
          p.attachedToId = '__boss__';
          p.vx = 0;
          p.vy = 0;
          p.vz = 0;
          this.emitEvent('pickup', this.bossState.x, this.bossState.y + 1.5, this.bossState.z, {
            actorId: owner?.id,
            weaponType: 'sticky_bomb',
            text: '💣 DÍNH TRÙM!',
          });
          continue;
        }
        for (const target of this.fighters) {
          if (!target.alive || target.id === p.ownerId || target.dodgeTimer > 0) continue;
          if (target.invulnTimer > 0 || this.isFriendly(owner, target)) continue;
          const dist = Math.hypot(
            target.body.position.x - p.x,
            target.body.position.y + 0.35 - p.y,
            target.body.position.z - p.z,
          );
          if (dist <= 1.05) {
            if (target.guarding) {
              if (target.guardElapsed <= 0.18) {
                this.reflectProjectileOnParry(p, target, owner);
                break;
              }
              const sp = Math.hypot(p.vx, p.vz) || 1;
              this.tryResolveGuardOrParry(null, target, 18, p.vx / sp, p.vz / sp);
              p.vx *= -0.35;
              p.vy = Math.max(p.vy, 2.5);
              p.vz *= -0.35;
              break;
            }
            p.attachedToId = target.id;
            p.vx = 0;
            p.vy = 0;
            p.vz = 0;
            this.emitEvent('pickup', target.body.position.x, target.body.position.y + 0.85, target.body.position.z, {
              actorId: owner?.id,
              targetId: target.id,
              weaponType: 'sticky_bomb',
              text: '💣 DÍNH RỒI!',
            });
            break;
          }
        }
        continue;
      }

      if (p.kind === 'mini_bomb' && p.fuseTimer !== undefined) {
        p.fuseTimer -= dt;
        if (p.fuseTimer <= 0) {
          this.detonateProjectileBlast(p, 3.2, 26, 12.5);
          toRemove.add(p);
          continue;
        }
      }

      // Moving projectiles: freeze_bolt, plunger_dart, tomato, cannonball, slippery_fish, mini_bomb, boss_orb
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (p.kind === 'tomato' || p.kind === 'slippery_fish') {
        p.vy -= 4.5 * dt;
        p.rotY += 10 * dt;
      } else if (p.kind === 'mini_bomb') {
        p.vy -= 5.5 * dt;
        p.rotY += 8 * dt;
      } else if (p.kind === 'cannonball') {
        p.vy -= 9.5 * dt;
      } else if (p.kind === 'boss_orb') {
        p.rotY += 8 * dt;
      }

      if (p.y < -6.5) {
        toRemove.add(p);
        continue;
      }

      // Reflected boss_orb or player projectiles hitting Boss
      if (this.bossState && this.bossState.hp > 0) {
        const bDist = Math.hypot(this.bossState.x - p.x, this.bossState.z - p.z);
        if (p.kind === 'boss_orb' && p.reflected && bDist <= 3.5) {
          this.damageBoss(140, p.ownerId, undefined, false, 3.5);
          this.emitEvent('explosion', this.bossState.x, this.bossState.y + 1.5, this.bossState.z, {
            actorId: p.ownerId,
            text: '⚡ PHẢN CẦU HƯ KHÔNG!',
            intensity: 1.55,
          });
          toRemove.add(p);
          continue;
        }
        if (p.ownerId !== '__boss__' && p.kind !== 'boss_orb' && bDist <= 3.4) {
          if (p.kind === 'cannonball') {
            this.damageBoss(160, p.ownerId, undefined, false, 2.8);
            this.emitEvent('explosion', p.x, p.y, p.z, { actorId: p.ownerId, text: '💥 TRÚNG TRÙM!', intensity: 1.5 });
            toRemove.add(p);
            continue;
          } else if (p.kind === 'freeze_bolt') {
            this.damageBoss(45, p.ownerId, 'freeze');
            toRemove.add(p);
            continue;
          } else if (p.kind === 'plunger_dart') {
            this.damageBoss(40, p.ownerId, 'plunger');
            toRemove.add(p);
            continue;
          }
        }
      }

      // Check ball/puck impact
      if (this.ballBody) {
        const bp = this.ballBody.position;
        const ballRadius = this.activeRoundRules === 'hockey' ? PUCK_RADIUS : BALL_RADIUS;
        if (Math.hypot(bp.x - p.x, bp.y - p.y, bp.z - p.z) <= ballRadius + 0.25) {
          const speedXZ = Math.hypot(p.vx, p.vz) || 1;
          this.ballBody.velocity.x += (p.vx / speedXZ) * 6.5;
          this.ballBody.velocity.y += 2.6;
          this.ballBody.velocity.z += (p.vz / speedXZ) * 6.5;
          this.ballBody.wakeUp();
          toRemove.add(p);
          continue;
        }
      }

      for (const target of this.fighters) {
        if (!target.alive || target.id === p.ownerId || target.action === 'downed') continue;
        if (p.kind === 'boss_orb' && p.reflected) continue;
        if (target.dodgeTimer > 0) continue;
        const isSpectator =
          p.kind === 'tomato' || p.kind === 'slippery_fish' || p.kind === 'mini_bomb';
        if (
          !isSpectator &&
          p.kind !== 'cannonball' &&
          p.kind !== 'boss_orb' &&
          (target.invulnTimer > 0 || this.isFriendly(owner, target))
        ) {
          continue;
        }
        if (isSpectator && this.isFriendly(owner, target)) continue;
        if ((p.kind === 'cannonball' || p.kind === 'boss_orb') && target.invulnTimer > 0) continue;

        const hitRadius = p.kind === 'cannonball' || p.kind === 'boss_orb' ? 1.15 : 0.95;
        const dist = Math.hypot(
          target.body.position.x - p.x,
          target.body.position.y + 0.35 - p.y,
          target.body.position.z - p.z,
        );
        if (dist > hitRadius) continue;

        const speedXZ = Math.hypot(p.vx, p.vz) || 1;
        const dirX = p.vx / speedXZ;
        const dirZ = p.vz / speedXZ;

        if (p.kind === 'boss_orb') {
          if (target.guarding && target.guardElapsed <= 0.18 && this.bossState) {
            target.guarding = false;
            target.action = 'parry';
            target.actionTimer = 0.28;
            target.invulnTimer = Math.max(target.invulnTimer, 0.45);
            this.getOrCreateStats(target.id).parries += 1;
            this.addUltCharge(target, 24);
            p.reflected = true;
            p.ownerId = target.id;
            p.life = 2.5;
            const rdx = this.bossState.x - p.x;
            const rdy = this.bossState.y + 1.2 - p.y;
            const rdz = this.bossState.z - p.z;
            const rd = Math.hypot(rdx, rdy, rdz) || 1;
            p.vx = (rdx / rd) * 22;
            p.vy = (rdy / rd) * 22;
            p.vz = (rdz / rd) * 22;
            this.emitEvent('parry', target.body.position.x, target.body.position.y + 0.7, target.body.position.z, {
              actorId: target.id,
              text: '🛡️ PHẢN CẦU!',
              intensity: 1.45,
            });
            break;
          }
          if (this.tryResolveGuardOrParry(null, target, 26, dirX, dirZ)) {
            toRemove.add(p);
            break;
          }
          this.applyHitToTarget(
            null,
            target,
            26,
            dirX * 11.5,
            5.5,
            dirZ * 11.5,
            '🔮 CẦU HƯ KHÔNG!',
            undefined,
            1.25,
          );
          toRemove.add(p);
          break;
        }

        if (p.kind !== 'tomato' && target.guarding) {
          if (
            target.guardElapsed <= 0.18 &&
            (p.kind === 'freeze_bolt' ||
              p.kind === 'plunger_dart' ||
              p.kind === 'cannonball' ||
              p.kind === 'mini_bomb')
          ) {
            this.reflectProjectileOnParry(p, target, owner);
            break;
          }
          if (
            this.tryResolveGuardOrParry(
              null,
              target,
              p.kind === 'cannonball' ? 35 : 12,
              dirX,
              dirZ,
            )
          ) {
            toRemove.add(p);
            break;
          }
        }

        if (p.kind === 'cannonball') {
          this.applyHitToTarget(
            owner,
            target,
            35,
            dirX * 15.5,
            8.5,
            dirZ * 15.5,
            '💥 ĐẠI BÁC!',
            undefined,
            1.45,
          );
          this.emitEvent('explosion', p.x, p.y, p.z, {
            actorId: owner?.id,
            targetId: target.id,
            intensity: 1.35,
          });
        } else if (p.kind === 'freeze_bolt') {
          this.applyHitToTarget(
            owner,
            target,
            WEAPONS.freeze.damage,
            dirX * 2.4,
            2.2,
            dirZ * 2.4,
            '',
            'freeze',
            1.15,
          );
          target.frozenTimer = 2.8;
          target.body.linearDamping = 0.05;
          if (owner && owner.id !== target.id) {
            this.getOrCreateStats(owner.id).freezes += 1;
          }
          this.emitEvent('freeze', target.body.position.x, target.body.position.y + 0.6, target.body.position.z, {
            actorId: owner?.id,
            targetId: target.id,
            weaponType: 'freeze',
            text: 'ĐÓNG BĂNG!',
            intensity: 1.15,
          });
        } else if (p.kind === 'plunger_dart') {
          let pullX = -dirX;
          let pullZ = -dirZ;
          if (owner && owner.alive) {
            const pdx = owner.body.position.x - target.body.position.x;
            const pdz = owner.body.position.z - target.body.position.z;
            const pDist = Math.hypot(pdx, pdz);
            if (pDist > 0.1) {
              pullX = pdx / pDist;
              pullZ = pdz / pDist;
            }
          }
          const pullVel = 12.5;
          this.applyHitToTarget(
            owner,
            target,
            WEAPONS.plunger.damage,
            pullX * pullVel,
            4.2,
            pullZ * pullVel,
            '',
            'plunger',
            1.1,
          );
          this.emitEvent('plunger', target.body.position.x, target.body.position.y + 0.6, target.body.position.z, {
            actorId: owner?.id,
            targetId: target.id,
            weaponType: 'plunger',
            text: 'KÉO LẠI!',
            intensity: 1.1,
          });
        } else if (p.kind === 'slippery_fish') {
          this.disarmFighter(target, dirX, dirZ);
          const oneHitFish = this.customRules.oneHitKo;
          const kbFish = this.customRules.knockbackMult * (oneHitFish ? 1.6 : 1);
          const nextHpFish = oneHitFish ? 0 : Math.max(0, target.hp - 12);
          this.enterKO(target, owner?.id);
          target.hp = nextHpFish;
          target.koTimer = target.isDummy || this.activeRoundRules === 'dojo' ? 1.1 : 1.4;
          target.body.velocity.set(dirX * 8.2 * kbFish, 6.2 * kbFish, dirZ * 8.2 * kbFish);
          target.knockbackTimer = 0.45;
          target.stumbleTimer = Math.max(target.stumbleTimer, 1.4);
          target.body.wakeUp();
          this.emitEvent(
            'spectatorThrow',
            target.body.position.x,
            target.body.position.y + 0.6,
            target.body.position.z,
            {
              actorId: p.ownerId,
              targetId: target.id,
              text: '🐟 CÁ TRƠN!',
              intensity: 1.15,
            },
          );
        } else if (p.kind === 'mini_bomb') {
          this.detonateProjectileBlast(p, 3.2, 26, 12.5);
        } else if (p.kind === 'tomato') {
          this.releaseGrab(target);
          target.ledgeGrabbing = false;
          if (!target.body.world) this.world.addBody(target.body);
          const kbTom = this.customRules.knockbackMult;
          target.body.velocity.x += dirX * 7.0 * kbTom;
          target.body.velocity.y = Math.max(target.body.velocity.y, 3.2 * kbTom);
          target.body.velocity.z += dirZ * 7.0 * kbTom;
          target.knockbackTimer = 0.28;
          target.stumbleTimer = Math.max(target.stumbleTimer, 0.35);
          target.body.wakeUp();
          this.emitEvent(
            'spectatorThrow',
            target.body.position.x,
            target.body.position.y + 0.6,
            target.body.position.z,
            {
              actorId: p.ownerId,
              targetId: target.id,
              text: '🍅 SPLAT!',
              intensity: 0.95,
            },
          );
        }

        toRemove.add(p);
        break;
      }
    }

    if (toRemove.size > 0) {
      this.projectiles = this.projectiles.filter((p) => !toRemove.has(p));
    }
  }

  private reflectProjectileOnParry(
    p: ProjectileState,
    defender: FighterState,
    originalOwner: FighterState | null,
  ): void {
    defender.guarding = false;
    defender.action = 'parry';
    defender.actionTimer = 0.28;
    defender.invulnTimer = Math.max(defender.invulnTimer, 0.4);
    this.getOrCreateStats(defender.id).parries += 1;
    this.addUltCharge(defender, 24);

    const prevSpeed = Math.max(12, Math.hypot(p.vx, p.vz));
    const reflectSpeed = prevSpeed * 1.35;
    let rdx = -p.vx;
    let rdz = -p.vz;
    if (originalOwner && originalOwner.alive && originalOwner.id !== defender.id) {
      rdx = originalOwner.body.position.x - p.x;
      rdz = originalOwner.body.position.z - p.z;
    }
    const rd = Math.hypot(rdx, rdz) || 1;
    p.vx = (rdx / rd) * reflectSpeed;
    p.vz = (rdz / rd) * reflectSpeed;
    p.vy = p.kind === 'cannonball' || p.kind === 'sticky_bomb' || p.kind === 'mini_bomb' ? 3.2 : 0;
    p.rotY = Math.atan2(p.vx, p.vz);
    p.ownerId = defender.id;
    p.reflected = true;
    p.attachedToId = undefined;
    p.life = Math.max(p.life, 1.8);
    if (p.fuseTimer !== undefined) {
      p.fuseTimer = Math.max(p.fuseTimer, 1.5);
    }

    this.emitEvent(
      'parry',
      defender.body.position.x,
      defender.body.position.y + 0.65,
      defender.body.position.z,
      {
        actorId: defender.id,
        targetId: originalOwner?.id,
        text: '🛡️ PHẢN ĐẠN!',
        intensity: 1.4,
      },
    );
  }

  private updateKothZone(dt: number, suddenDeath: boolean): void {
    if (!this.kothState || this.phase !== 'playing') return;

    const koth = this.kothState;
    const occupants: FighterState[] = [];
    const distinctKeys = new Set<string>();

    for (const f of this.fighters) {
      if (!f.alive || f.action === 'ko' || f.action === 'downed') continue;
      const distXZ = Math.hypot(f.body.position.x - koth.x, f.body.position.z - koth.z);
      const dy = Math.abs(f.body.position.y - koth.y);
      if (distXZ <= koth.radius && dy <= 1.6) {
        occupants.push(f);
        distinctKeys.add(f.team ?? f.id);
      }
    }

    if (distinctKeys.size === 0) {
      koth.contested = false;
      koth.ownerId = null;
      koth.ownerTeam = null;
      return;
    }

    if (distinctKeys.size > 1) {
      koth.contested = true;
      koth.ownerId = null;
      koth.ownerTeam = null;
      return;
    }

    const onlyKey = Array.from(distinctKeys)[0];
    const lead = occupants[0];
    koth.contested = false;
    koth.ownerTeam = lead.team ?? null;
    koth.ownerId = lead.id;

    const rate = suddenDeath ? 17 : 12;
    const nextProgress = Math.min(100, (koth.progressByKey[onlyKey] ?? 0) + rate * dt);
    koth.progressByKey[onlyKey] = nextProgress;

    if (nextProgress >= 100) {
      this.awardFighterRoundWin(lead);
    }
  }

  private checkSoccerGoal(): void {
    const rules = this.activeRoundRules;
    if (!this.ballBody || (rules !== 'soccer' && rules !== 'hockey') || this.phase !== 'playing') {
      return;
    }

    const bp = this.ballBody.position;
    const isHockey = rules === 'hockey';
    const maxZ = isHockey ? 2.65 : 3.25;
    const goalX = isHockey ? 12.65 : 12.15;
    if (bp.y > 3.5 || Math.abs(bp.z) >= maxZ) return;

    let scoringTeam: TeamId | null = null;
    if (bp.x < -goalX) {
      scoringTeam = 'blue';
    } else if (bp.x > goalX) {
      scoringTeam = 'red';
    }
    if (!scoringTeam) return;

    this.teamScores[scoringTeam] += 1;
    const scorerId = this.ballLastTeamTouchId[scoringTeam] ?? this.ballLastTouchId;
    const scorer = scorerId ? this.fighterMap.get(scorerId) : null;
    if (scorer && scorer.team === scoringTeam) {
      scorer.score += 1;
      this.getOrCreateStats(scorer.id).goals += 1;
    } else if (scorer) {
      const fallback = this.fighters.find((f) => f.team === scoringTeam);
      if (fallback) {
        fallback.score += 1;
        this.getOrCreateStats(fallback.id).goals += 1;
      }
    }

    this.arena.triggerGoalFlash?.(scoringTeam);
    this.slowMoTimer = 0.85;

    this.emitEvent('goal', bp.x, bp.y + 0.6, bp.z, {
      actorId: scorer?.id,
      text: isHockey
        ? scoringTeam === 'red'
          ? '🏒 ĐỎ GHI BÀN!'
          : '🏒 XANH GHI BÀN!'
        : scoringTeam === 'red'
          ? 'ĐỎ GHI BÀN!'
          : 'XANH GHI BÀN!',
      intensity: 1.55,
    });

    for (const f of this.fighters) {
      if (f.team === scoringTeam && f.alive) {
        this.releaseGrab(f);
        f.action = 'celebrate';
        f.tiltX = 0;
        f.tiltZ = 0;
      }
    }

    const isPartyCup = this.effectiveGameMode === 'party_cup';
    const someoneWonCup = isPartyCup && this.fighters.some((f) => f.score >= this.config.targetScore);
    const suddenDeathWin =
      this.roundTimer <= 0 && this.teamScores.red !== this.teamScores.blue;
    if (
      (isPartyCup && someoneWonCup) ||
      (!isPartyCup && (this.teamScores[scoringTeam] >= this.config.targetScore || suddenDeathWin))
    ) {
      this.finishTeamMatch(scoringTeam, bp.x, bp.y + 1, bp.z);
    } else {
      this.phase = 'round_end';
      this.phaseTimer = 2.6;
      this.winnerId = scoringTeam === 'red' ? 'team_red' : 'team_blue';
      this.winnerName = scoringTeam === 'red' ? 'Đội Đỏ' : 'Đội Xanh';
      this.emitEvent('roundEnd', bp.x, bp.y + 1, bp.z, {
        actorId: scorer?.id,
        text: scoringTeam === 'red' ? 'Đội Đỏ +1' : 'Đội Xanh +1',
        intensity: 1.55,
      });
    }
  }

  private generateMatchAwards(): MatchAward[] {
    const awards: MatchAward[] = [];
    const pickTop = (
      metric: Exclude<keyof FighterMatchStats, 'usedWeapon' | 'bossDefeated'>,
      emoji: string,
      title: string,
      detailFn: (count: number) => string,
    ) => {
      let bestFighter: FighterState | null = null;
      let bestVal = 0;
      for (const f of this.fighters) {
        const val = this.getOrCreateStats(f.id)[metric];
        if (val > bestVal) {
          bestVal = val;
          bestFighter = f;
        }
      }
      if (bestFighter && bestVal > 0) {
        awards.push({
          fighterId: bestFighter.id,
          name: bestFighter.name,
          emoji,
          title,
          detail: detailFn(bestVal),
        });
      }
    };

    pickTop('kos', '🥊', 'Vua Hất Cẳng', (c) => `${c} cú KO chớp nhoáng`);
    pickTop('parries', '🛡️', 'Thánh Phản Đòn', (c) => `${c} pha phản đòn xuất thần`);
    pickTop('cratesBroken', '💣', 'Chuyên Gia Phá Hoại', (c) => `Đập vỡ ${c} hộp quà`);
    pickTop('slips', '🍌', 'Vua Tấu Hài', (c) => `Khiến đối thủ té ${c} lần`);
    pickTop('freezes', '❄️', 'Pháp Sư Băng Giá', (c) => `Đóng băng đối thủ ${c} lần`);
    pickTop('ultsUsed', '⚡', 'Chiến Thần Chiêu Cuối', (c) => `Tung ${c} chiêu cuối rực rỡ`);
    pickTop('goals', '⚽', 'Vua Phá Lưới', (c) => `${c} bàn thắng siêu đẳng`);
    pickTop('ledgeSaves', '🧗', 'Bậc Thầy Bám Mép', (c) => `${c} pha bám mép thoát chết`);
    pickTop('ringOuts', '🚀', 'Chuyên Gia Tiễn Khách', (c) => `Hất ${c} đối thủ khỏi sàn`);
    pickTop('bombsEaten', '💥', 'Nam Châm Hút Bom', (c) => `Ăn trọn ${c} quả bom nổ`);

    if (awards.length === 0 && this.fighters.length > 0) {
      const star =
        (this.winnerId ? this.fighterMap.get(this.winnerId) : undefined) ??
        this.fighters.find((f) => f.alive) ??
        this.fighters[0];
      awards.push({
        fighterId: star.id,
        name: star.name,
        emoji: '🏆',
        title: 'Ngôi Sao Sàn Đấu',
        detail: 'Tỏa sáng rực rỡ nhất sàn đấu!',
      });
    }

    return awards.slice(0, 4);
  }

  private boostFinishingEventIntensity(): void {
    for (const ev of this.pendingEvents) {
      if (
        ev.type === 'hit' ||
        ev.type === 'ko' ||
        ev.type === 'explosion' ||
        ev.type === 'splash' ||
        ev.type === 'fallout' ||
        ev.type === 'freeze' ||
        ev.type === 'shock' ||
        ev.type === 'slip' ||
        ev.type === 'goal'
      ) {
        ev.intensity = Math.max(ev.intensity ?? 1, 1.55);
      }
    }
  }

  private awardFighterRoundWin(survivor: FighterState): void {
    this.boostFinishingEventIntensity();
    this.slowMoTimer = 0.85;
    this.releaseGrab(survivor);
    survivor.score += 1;
    survivor.action = 'celebrate';
    survivor.tiltX = 0;
    survivor.tiltZ = 0;

    if (survivor.score >= this.config.targetScore) {
      this.phase = 'match_end';
      this.winnerId = survivor.id;
      this.winnerName = survivor.name;
      this.phaseTimer = 0;
      this.podiumBrawlTimer = 4.8;
      this.photoSnapped = false;
      this.matchAwards = this.generateMatchAwards();
      this.emitEvent(
        'matchEnd',
        survivor.body.position.x,
        survivor.body.position.y + 1,
        survivor.body.position.z,
        {
          actorId: survivor.id,
          animal: survivor.animal,
          text: survivor.name,
          intensity: 1.55,
        },
      );
      return;
    }

    this.phase = 'round_end';
    this.phaseTimer = PHYSICS.ROUND_END_DURATION;
    this.winnerId = survivor.id;
    this.winnerName = survivor.name;
    this.emitEvent(
      'roundEnd',
      survivor.body.position.x,
      survivor.body.position.y + 1,
      survivor.body.position.z,
      {
        actorId: survivor.id,
        animal: survivor.animal,
        text: survivor.name,
        intensity: 1.55,
      },
    );
  }

  private finishTeamMatch(winningTeam: TeamId, ex: number, ey: number, ez: number): void {
    const teamRoster = this.fighters.filter((f) => f.team === winningTeam);
    teamRoster.sort((a, b) => {
      if (a.alive !== b.alive) return a.alive ? -1 : 1;
      return b.score - a.score;
    });
    const mvp = teamRoster[0] ?? this.fighters[0];

    this.phase = 'match_end';
    this.winnerId = mvp?.id ?? winningTeam;
    this.winnerName = winningTeam === 'red' ? 'Đội Đỏ' : 'Đội Xanh';
    this.phaseTimer = 0;
    this.podiumBrawlTimer = 4.8;
    this.photoSnapped = false;
    this.matchAwards = this.generateMatchAwards();

    this.emitEvent('matchEnd', ex, ey, ez, {
      actorId: mvp?.id,
      animal: mvp?.animal,
      text: this.winnerName,
      intensity: 1.55,
    });
  }

  private checkEliminations(): void {
    const killY = MAPS[this.currentMap].killY;
    for (const f of this.fighters) {
      if (!f.alive) continue;

      const ex = f.body.position.x;
      const ey = f.body.position.y;
      const ez = f.body.position.z;
      const radialDist = Math.hypot(ex, ez);
      let elimType = this.arena.getEliminationType(ey);

      if (this.customRules.enableColdSwim && f.swimming) {
        const deepFall = ey < killY - 3.5 || radialDist > 24;
        if (f.chillProgress >= 1.0) {
          elimType = 'splash';
        } else if (deepFall) {
          elimType = 'splash';
        } else {
          continue;
        }
      } else if (
        this.customRules.enableColdSwim &&
        this.arena.getWaterSurfaceY?.() != null &&
        radialDist <= 24 &&
        ey >= killY - 3.5 &&
        this.chillProgressSafe(f) < 1
      ) {
        // Wait for swimming check or deep drop
        if (ey >= killY - 3.5) {
          continue;
        }
      }

      if (!elimType) continue;

      this.releaseGrab(f);
      f.ledgeGrabbing = false;
      f.swimming = false;
      f.climbing = false;
      f.frozenTimer = 0;
      f.shockedTimer = 0;
      f.struggleProgress = 0;
      if (f.weaponId) {
        this.dropHeldWeapon(f);
      }

      this.getOrCreateStats(f.id).falls += 1;
      if (f.lastHitById && f.lastHitTimer > 0 && f.lastHitById !== f.id) {
        const attackerStats = this.getOrCreateStats(f.lastHitById);
        attackerStats.ringOuts += 1;
        if (f.lastHitWeapon === 'shovel') {
          attackerStats.shovelElims += 1;
        }
      }

      if (this.activeRoundRules === 'boss_raid' && !f.isDummy) {
        const sp = f.spawnPos;
        f.hp = 0;
        f.action = 'downed';
        f.downedTimer = 12.0;
        f.reviveProgress = 0;
        f.body.position.set(sp[0], sp[1] + 0.5, sp[2]);
        f.body.velocity.set(0, 0, 0);
        f.body.angularVelocity.set(0, 0, 0);
        f.body.wakeUp();
        this.emitEvent(elimType, ex, ey, ez, {
          actorId: f.id,
          animal: f.animal,
          text: '🆘 GỤC RỒI!',
          intensity: 1.1,
        });
        continue;
      }

      f.alive = false;
      f.action = 'eliminated';
      if (this.activeRoundRules === 'candy_heist') {
        f.respawnTimer = 2.6;
      } else if (this.activeRoundRules === 'soccer' || this.activeRoundRules === 'hockey') {
        f.respawnTimer = 2.5;
      } else if (this.activeRoundRules === 'dojo' || this.activeRoundRules === 'obstacle_race') {
        f.respawnTimer = 1.0;
      } else if (this.activeRoundRules === 'plaza' || this.currentMap === 'plaza') {
        f.respawnTimer = 0.8;
      }
      if (f.body.world) {
        this.world.removeBody(f.body);
      }
      f.body.position.set(0, -50, 0);
      f.body.velocity.set(0, 0, 0);

      this.emitEvent(elimType, ex, ey, ez, {
        actorId: f.id,
        animal: f.animal,
        text:
          f.chillProgress >= 1.0
            ? '🥶 CÓNG LẠNH!'
            : elimType === 'splash'
              ? 'SPLASH!'
              : 'Á Á Á!',
        intensity: 1.2,
      });
    }
  }

  private chillProgressSafe(f: FighterState): number {
    return f.chillProgress;
  }

  private checkRoundOutcome(): void {
    if (this.phase !== 'playing') return;

    const alive = this.fighters.filter((f) => f.alive);
    const rules = this.activeRoundRules;

    if (rules === 'dojo' || rules === 'plaza') {
      return;
    }

    if (rules === 'boss_raid') {
      const standing = alive.filter((f) => f.action !== 'downed');
      if (standing.length === 0 && this.bossState && this.bossState.hp > 0) {
        this.phase = 'match_end';
        this.winnerId = 'boss';
        this.winnerName = this.bossState.name;
        this.phaseTimer = 0;
        this.podiumBrawlTimer = 4.8;
        this.photoSnapped = false;
        this.matchAwards = this.generateMatchAwards();
        this.emitEvent('matchEnd', this.bossState.x, this.bossState.y + 1.5, this.bossState.z, {
          text: `${this.bossState.name} thắng!`,
          intensity: 1.55,
        });
      }
      return;
    }

    if (rules === 'obstacle_race') {
      if (this.roundTimer <= 0 && alive.length > 0) {
        const sorted = [...alive].sort((a, b) => b.raceProgress - a.raceProgress);
        this.awardFighterRoundWin(sorted[0]);
      }
      return;
    }

    if (rules === 'soccer' || rules === 'hockey') {
      if (this.roundTimer <= 0 && this.teamScores.red !== this.teamScores.blue) {
        const winTeam: TeamId = this.teamScores.red > this.teamScores.blue ? 'red' : 'blue';
        this.finishTeamMatch(winTeam, 0, 1.5, 0);
        return;
      }
      if (this.fighters.length > 0 && alive.length === 0) {
        this.winnerId = null;
        this.winnerName = null;
        this.phase = 'round_end';
        this.phaseTimer = 2.4;
        this.slowMoTimer = 0.85;
        this.emitEvent('roundEnd', 0, 1, 0, { text: 'Hòa hiệp!', intensity: 1.55 });
      }
      return;
    }

    if (rules === 'candy_heist') {
      if (this.roundTimer <= 0 && this.teamScores.red !== this.teamScores.blue) {
        const winTeam: TeamId = this.teamScores.red > this.teamScores.blue ? 'red' : 'blue';
        this.finishTeamMatch(winTeam, 0, 1.5, 0);
      }
      return;
    }

    if (rules === 'teams') {
      const redAlive = alive.filter((f) => f.team === 'red');
      const blueAlive = alive.filter((f) => f.team === 'blue');
      const noFogTimeout = this.roundTimer <= 0 && !this.customRules.enablePoisonFog;
      if (redAlive.length > 0 && blueAlive.length > 0 && !noFogTimeout) return;

      this.boostFinishingEventIntensity();
      this.slowMoTimer = 0.85;

      let winningTeam: TeamId | null = null;
      if (redAlive.length > 0 && blueAlive.length === 0) {
        winningTeam = 'red';
      } else if (blueAlive.length > 0 && redAlive.length === 0) {
        winningTeam = 'blue';
      } else if (noFogTimeout) {
        const redHp = redAlive.reduce((sum, f) => sum + f.hp, 0);
        const blueHp = blueAlive.reduce((sum, f) => sum + f.hp, 0);
        if (redAlive.length !== blueAlive.length) {
          winningTeam = redAlive.length > blueAlive.length ? 'red' : 'blue';
        } else if (redHp !== blueHp) {
          winningTeam = redHp > blueHp ? 'red' : 'blue';
        }
      }
      if (winningTeam) {
        this.teamScores[winningTeam] += 1;
        const winners = winningTeam === 'red' ? redAlive : blueAlive;
        for (const w of winners) {
          this.releaseGrab(w);
          w.score += 1;
          w.action = 'celebrate';
          w.tiltX = 0;
          w.tiltZ = 0;
        }
        const lead = winners[0];
        const isCupWin =
          this.effectiveGameMode === 'party_cup' &&
          this.fighters.some((f) => f.score >= this.config.targetScore);
        if (
          isCupWin ||
          (this.effectiveGameMode !== 'party_cup' &&
            this.teamScores[winningTeam] >= this.config.targetScore)
        ) {
          this.finishTeamMatch(
            winningTeam,
            lead.body.position.x,
            lead.body.position.y + 1,
            lead.body.position.z,
          );
          return;
        }
        this.phase = 'round_end';
        this.phaseTimer = PHYSICS.ROUND_END_DURATION;
        this.winnerId = winningTeam === 'red' ? 'team_red' : 'team_blue';
        this.winnerName = winningTeam === 'red' ? 'Đội Đỏ' : 'Đội Xanh';
        this.emitEvent('roundEnd', lead.body.position.x, lead.body.position.y + 1, lead.body.position.z, {
          actorId: lead.id,
          animal: lead.animal,
          text: winningTeam === 'red' ? 'Đội Đỏ thắng!' : 'Đội Xanh thắng!',
          intensity: 1.55,
        });
      } else {
        this.winnerId = null;
        this.winnerName = null;
        this.phase = 'round_end';
        this.phaseTimer = PHYSICS.ROUND_END_DURATION;
        this.emitEvent('roundEnd', 0, 1, 0, { text: 'Hòa!', intensity: 1.55 });
      }
      return;
    }

    const minAliveEnd = this.fighters.length > 1 ? 1 : 0;
    if (alive.length <= minAliveEnd) {
      if (alive.length === 1) {
        this.awardFighterRoundWin(alive[0]);
      } else {
        this.boostFinishingEventIntensity();
        this.slowMoTimer = 0.85;
        this.winnerId = null;
        this.winnerName = null;
        this.phase = 'round_end';
        this.phaseTimer = PHYSICS.ROUND_END_DURATION;
        this.emitEvent('roundEnd', 0, 1, 0, {
          text: 'Hòa!',
          intensity: 1.55,
        });
      }
    } else if (this.roundTimer <= 0 && !this.customRules.enablePoisonFog && alive.length > 1) {
      // Sudden-death tiebreaker when poison fog is disabled so rounds never stall forever at 0:00
      const sorted = [...alive].sort((a, b) => b.hp - a.hp || b.score - a.score);
      if (sorted[0].hp > sorted[1].hp) {
        this.awardFighterRoundWin(sorted[0]);
      } else {
        this.boostFinishingEventIntensity();
        this.slowMoTimer = 0.85;
        this.winnerId = null;
        this.winnerName = null;
        this.phase = 'round_end';
        this.phaseTimer = PHYSICS.ROUND_END_DURATION;
        this.emitEvent('roundEnd', 0, 1, 0, { text: 'Hòa!', intensity: 1.55 });
      }
    }
  }

  private sanitizeBodies(): void {
    for (const f of this.fighters) {
      if (!f.alive) continue;
      const p = f.body.position;
      const v = f.body.velocity;
      const av = f.body.angularVelocity;

      if (
        !Number.isFinite(p.x) ||
        !Number.isFinite(p.y) ||
        !Number.isFinite(p.z) ||
        !Number.isFinite(v.x) ||
        !Number.isFinite(v.y) ||
        !Number.isFinite(v.z)
      ) {
        p.set(f.lastSafePos[0], f.lastSafePos[1] + 0.5, f.lastSafePos[2]);
        v.set(0, 0, 0);
        av.set(0, 0, 0);
        continue;
      }

      const speed = v.length();
      if (speed > PHYSICS.MAX_SPEED) {
        v.scale(PHYSICS.MAX_SPEED / speed, v);
      }

      const angSpeed = av.length();
      if (!Number.isFinite(angSpeed)) {
        av.set(0, 0, 0);
      } else if (angSpeed > 20) {
        av.scale(20 / angSpeed, av);
      }
    }

    for (const w of this.weapons) {
      if (w.holderId || w.dropping) continue;
      const p = w.body.position;
      const v = w.body.velocity;
      if (
        !Number.isFinite(p.x) ||
        !Number.isFinite(p.y) ||
        !Number.isFinite(p.z) ||
        !Number.isFinite(v.x) ||
        !Number.isFinite(v.y) ||
        !Number.isFinite(v.z)
      ) {
        p.set(0, 1.5, 0);
        v.set(0, 0, 0);
      } else {
        const s = v.length();
        if (s > PHYSICS.MAX_SPEED) {
          v.scale(PHYSICS.MAX_SPEED / s, v);
        }
      }
    }

    if (this.ballBody) {
      const p = this.ballBody.position;
      const v = this.ballBody.velocity;
      if (
        !Number.isFinite(p.x) ||
        !Number.isFinite(p.y) ||
        !Number.isFinite(p.z) ||
        !Number.isFinite(v.x) ||
        !Number.isFinite(v.y) ||
        !Number.isFinite(v.z)
      ) {
        p.set(0, 1.5, 0);
        v.set(0, 0, 0);
        this.ballBody.angularVelocity.set(0, 0, 0);
      } else {
        const s = v.length();
        if (s > 28) {
          v.scale(28 / s, v);
        }
      }
    }

    for (const c of this.crates) {
      if (c.grabbedBy) continue;
      const p = c.body.position;
      const v = c.body.velocity;
      if (
        !Number.isFinite(p.x) ||
        !Number.isFinite(p.y) ||
        !Number.isFinite(p.z) ||
        !Number.isFinite(v.x) ||
        !Number.isFinite(v.y) ||
        !Number.isFinite(v.z)
      ) {
        p.set(0, 1.5, 0);
        v.set(0, 0, 0);
      } else {
        const s = v.length();
        if (s > PHYSICS.MAX_SPEED) {
          v.scale(PHYSICS.MAX_SPEED / s, v);
        }
      }
    }

    for (const cd of this.candies) {
      const p = cd.body.position;
      const v = cd.body.velocity;
      if (
        !Number.isFinite(p.x) ||
        !Number.isFinite(p.y) ||
        !Number.isFinite(p.z) ||
        !Number.isFinite(v.x) ||
        !Number.isFinite(v.y) ||
        !Number.isFinite(v.z)
      ) {
        p.set(0, 1.4, 0);
        v.set(0, 0, 0);
        cd.body.angularVelocity.set(0, 0, 0);
      } else {
        const s = v.length();
        if (s > PHYSICS.MAX_SPEED) {
          v.scale(PHYSICS.MAX_SPEED / s, v);
        }
      }
    }
  }

  private emitEvent(
    type: GameEventType,
    x: number,
    y: number,
    z: number,
    extra: Partial<Omit<GameEvent, 'id' | 'type' | 'x' | 'y' | 'z'>> = {},
  ): void {
    this.pendingEvents.push({
      id: `evt_${++this.eventSeq}`,
      type,
      x,
      y,
      z,
      ...extra,
    });
  }

  private buildSnapshot(events: GameEvent[], forBotAI = false): GameSnapshot {
    const rules = this.activeRoundRules;
    const isHockey = rules === 'hockey';
    const fighters: FighterSnapshot[] = this.fighters.map((f) => ({
      id: f.id,
      name: f.name,
      animal: f.animal,
      isBot: f.isBot,
      color: f.color,
      x: f.body.position.x,
      y: f.body.position.y,
      z: f.body.position.z,
      vx: f.body.velocity.x,
      vy: f.body.velocity.y,
      vz: f.body.velocity.z,
      facing: f.facing,
      tiltX: f.tiltX,
      tiltZ: f.tiltZ,
      spinY: f.spinY,
      grounded: f.grounded,
      stamina: f.stamina,
      maxStamina: PHYSICS.MAX_STAMINA,
      hp: f.hp,
      maxHp: PHYSICS.MAX_HP,
      koTimer: f.koTimer,
      maxKoTimer: PHYSICS.KO_DURATION,
      action: f.action,
      actionTimer: f.actionTimer,
      punchHand: f.punchHand,
      moveVariant: f.moveVariant,
      grabTargetId: f.grabTargetId,
      grabbedById: f.grabbedById,
      weaponId: f.weaponId,
      weaponType: f.weaponType,
      powerTimer: f.powerTimer,
      alive: f.alive,
      score: f.score,
      emote: f.emote,
      emoteTimer: f.emoteTimer,
      invulnTimer: f.invulnTimer,
      accessory: f.accessory,
      loadout: forBotAI ? f.loadout : { ...f.loadout },
      skin: f.skin,
      trail: f.trail,
      title: f.title,
      onFireStreak: f.onFireStreak,
      isDummy: f.isDummy,
      team: f.team,
      personality: f.personality,
      lastInputSeq: f.lastInputSeq,
      frozenTimer: f.frozenTimer,
      shockedTimer: f.shockedTimer,
      struggleProgress: f.struggleProgress,
      ledgeGrabbing: f.ledgeGrabbing,
      chargeRatio: f.chargeRatio,
      guarding: f.guarding,
      guardHp: f.guardHp,
      dodgeTimer: f.dodgeTimer,
      comboCount: f.comboCount,
      sizeScale: this.activeMutator?.id === 'giant' ? 1.45 : 1.0,
      speechText: f.speechText ?? undefined,
      stumbleTimer: f.stumbleTimer > 0 ? f.stumbleTimer : 0,
      exhausted: f.exhausted,
      swimming: f.swimming,
      chillProgress: f.chillProgress > 0 ? f.chillProgress : 0,
      grabPart: f.grabPart,
      climbing: f.climbing,
      anchoredPropId: f.anchoredPropId,
      ultCharge: f.ultCharge,
      ultActiveTimer: f.ultActiveTimer > 0 ? f.ultActiveTimer : 0,
      downedTimer: f.downedTimer > 0 ? f.downedTimer : 0,
      reviveProgress: f.reviveProgress > 0 ? f.reviveProgress : 0,
      raceProgress: rules === 'obstacle_race' || this.currentMap === 'gauntlet' ? f.raceProgress : undefined,
    }));

    const weapons: WeaponSnapshot[] = this.weapons.map((w) => ({
      id: w.id,
      type: w.type,
      x: w.x,
      y: w.y,
      z: w.z,
      vx: w.vx,
      vy: w.vy,
      vz: w.vz,
      rotY: w.rotY,
      holderId: w.holderId,
      fuseTimer: w.fuseTimer,
      maxFuse: w.maxFuse,
      dropping: w.dropping,
      dropTargetY: w.dropTargetY,
    }));

    const projectiles: ProjectileSnapshot[] = this.projectiles.map((p) => ({
      id: p.id,
      kind: p.kind,
      ownerId: p.ownerId,
      x: p.x,
      y: p.y,
      z: p.z,
      vx: p.vx,
      vy: p.vy,
      vz: p.vz,
      rotY: p.rotY,
      armed: p.kind === 'banana_trap' ? p.armed : undefined,
      attachedToId: p.attachedToId,
      fuseTimer: p.fuseTimer,
    }));

    const crates: CrateSnapshot[] = this.crates.map((c) => ({
      id: c.id,
      kind: c.kind,
      x: c.body.position.x,
      y: c.body.position.y,
      z: c.body.position.z,
      vx: c.body.velocity.x,
      vy: c.body.velocity.y,
      vz: c.body.velocity.z,
      hp: c.hp,
      maxHp: c.maxHp,
      yaw: c.yaw,
      grabbedBy: c.grabbedBy ?? undefined,
    }));

    const candies: CandySnapshot[] | undefined =
      this.candies.length > 0
        ? this.candies.map((cd) => ({
            id: cd.id,
            kind: cd.kind,
            x: cd.body.position.x,
            y: cd.body.position.y,
            z: cd.body.position.z,
            vx: cd.body.velocity.x,
            vy: cd.body.velocity.y,
            vz: cd.body.velocity.z,
            yaw: cd.yaw,
            points: cd.points,
            carrierIds: [...cd.carrierIds],
          }))
        : undefined;

    const isTeamMode =
      rules === 'teams' ||
      rules === 'soccer' ||
      rules === 'hockey' ||
      rules === 'candy_heist' ||
      rules === 'boss_raid';

    const matchStatsOut: Record<string, MatchPlayerStats> = {};
    if (!forBotAI) {
      for (const f of this.fighters) {
        const s = this.getOrCreateStats(f.id);
        matchStatsOut[f.id] = {
          kos: s.kos,
          falls: s.falls,
          parries: s.parries,
          selfBonks: s.selfBonks,
          shovelElims: s.shovelElims,
          blackholeSurvived: s.blackholeSurvived,
          candyScored: s.candyScored,
          usedWeapon: s.usedWeapon,
          cratesBroken: s.cratesBroken,
          bossDefeated: s.bossDefeated,
          maxCombo: s.maxCombo,
          freezes: s.freezes,
          ultsUsed: s.ultsUsed,
        };
      }
    }

    return {
      phase: this.phase,
      map: this.currentMap,
      round: this.round,
      targetScore: this.config.targetScore,
      roundTimer: this.roundTimer,
      phaseTimer: this.phaseTimer,
      winnerId: this.winnerId,
      winnerName: this.winnerName,
      fighters,
      weapons,
      hazard: this.arena.getHazardSnapshot(),
      events,
      tick: this.tickSeq,
      gameMode: this.effectiveGameMode,
      cupRoundMode: this.effectiveGameMode === 'party_cup' ? this.cupRoundMode : undefined,
      teamScores: isTeamMode ? { ...this.teamScores } : undefined,
      projectiles,
      crates,
      mapProps: this.mapProps.map((p) => ({ ...p })),
      activeMutator: this.activeMutator ? { ...this.activeMutator } : null,
      ball: this.ballBody
        ? {
            x: this.ballBody.position.x,
            y: this.ballBody.position.y,
            z: this.ballBody.position.z,
            vx: this.ballBody.velocity.x,
            vy: this.ballBody.velocity.y,
            vz: this.ballBody.velocity.z,
            radius: isHockey ? PUCK_RADIUS : this.currentMap === 'plaza' ? 0.72 : BALL_RADIUS,
            spinX: this.ballSpinX,
            spinZ: this.ballSpinZ,
            lastTouchId: this.ballLastTouchId,
            kind: isHockey ? 'puck' : 'soccer',
          }
        : null,
      koth: this.kothState
        ? {
            ...this.kothState,
            progressByKey: { ...this.kothState.progressByKey },
          }
        : null,
      slowMoTimer: this.slowMoTimer > 0 ? this.slowMoTimer : 0,
      awards: this.phase === 'match_end' ? this.matchAwards : undefined,
      podiumBrawlTimer: this.phase === 'match_end' ? this.podiumBrawlTimer : undefined,
      photoSnapped: this.phase === 'match_end' ? this.photoSnapped : undefined,
      fogRadius: this.fogRadius,
      candies,
      mapVote:
        this.phase === 'match_end' && this.mapVote
          ? {
              options: [...this.mapVote.options],
              votesByPlayerId: { ...this.mapVote.votesByPlayerId },
              countdown: this.mapVote.countdown,
              winnerMap: this.mapVote.winnerMap,
            }
          : null,
      matchStats: matchStatsOut,
      customRules: forBotAI ? this.customRules : { ...this.customRules },
      boss: this.bossState
        ? {
            id: this.bossState.id,
            name: this.bossState.name,
            x: this.bossState.x,
            y: this.bossState.y,
            z: this.bossState.z,
            facing: this.bossState.facing,
            hp: this.bossState.hp,
            maxHp: this.bossState.maxHp,
            phase: this.bossState.phase,
            action: this.bossState.action,
            actionTimer: this.bossState.actionTimer,
            stunnedTimer: this.bossState.stunnedTimer,
            telegraphs: this.bossState.telegraphs.map((t) => ({ ...t })),
          }
        : null,
      destructibleTiles: this.arena.getDestructibleTiles?.(),
      customMap: this.currentMap === 'custom' ? this.customMapDef : undefined,
      isPlaza: rules === 'plaza' || this.currentMap === 'plaza' ? true : undefined,
    };
  }

  private checkTriggerExhaustion(f: FighterState, isTurbo: boolean): void {
    if (isTurbo || f.stamina > 0 || f.exhausted) return;
    f.exhausted = true;
    f.exhaustedTimer = 2.1;
    f.action = 'exhausted';
    this.emitEvent('exhausted', f.body.position.x, f.body.position.y + 0.85, f.body.position.z, {
      actorId: f.id,
      animal: f.animal,
      text: '🥵 HỤT HƠI!',
    });
  }

  private findAdjacentClimbWall(px: number, py: number, pz: number): ClimbableWall | null {
    const walls = this.arena.getClimbableWalls?.();
    if (!walls || walls.length === 0) return null;
    for (const w of walls) {
      if (py < w.minY - 0.8 || py > w.maxY + 0.25) continue;
      if (w.kind === 'cylinder') {
        const d = Math.hypot(px - w.x, pz - w.z);
        if (d <= w.radius + PHYSICS.FIGHTER_RADIUS + 0.65) {
          return w;
        }
      } else {
        const dx = Math.max(0, Math.abs(px - w.x) - w.halfW);
        const dz = Math.max(0, Math.abs(pz - w.z) - w.halfD);
        if (Math.hypot(dx, dz) <= PHYSICS.FIGHTER_RADIUS + 0.6) {
          return w;
        }
      }
    }
    return null;
  }

  private disarmFighter(target: FighterState, dirX: number, dirZ: number): void {
    if (!target.weaponId || !target.weaponType) return;
    const weapon = this.weapons.find((w) => w.id === target.weaponId);
    const wType = target.weaponType;
    target.weaponId = null;
    target.weaponType = null;
    if (weapon) {
      weapon.holderId = null;
      weapon.x = target.body.position.x + dirX * 0.4;
      weapon.y = target.body.position.y + 0.95;
      weapon.z = target.body.position.z + dirZ * 0.4;
      weapon.vx = dirX * 5.2;
      weapon.vy = 6.8;
      weapon.vz = dirZ * 5.2;
      weapon.body.position.set(weapon.x, weapon.y, weapon.z);
      weapon.body.velocity.set(weapon.vx, weapon.vy, weapon.vz);
      weapon.body.angularVelocity.set(4, 9, 4);
      if (!weapon.body.world) this.world.addBody(weapon.body);
      weapon.body.wakeUp();
    }
    this.emitEvent(
      'disarm',
      target.body.position.x,
      target.body.position.y + 0.95,
      target.body.position.z,
      {
        targetId: target.id,
        weaponType: wType,
        text: '💥 RỚT VŨ KHÍ!',
        intensity: 1.15,
      },
    );
  }

  private detonateProjectileBlast(
    proj: ProjectileState,
    blastRadius: number,
    damage: number,
    knockback: number,
    weaponType?: WeaponType,
  ): void {
    const bx = proj.x;
    const by = proj.y;
    const bz = proj.z;
    const owner = this.fighterMap.get(proj.ownerId) ?? null;

    this.emitEvent('explosion', bx, by, bz, {
      actorId: owner?.id,
      weaponType,
      text: 'BOOM!',
      intensity: 1.45,
    });

    for (const f of this.fighters) {
      if (!f.alive || f.action === 'downed') continue;
      if (proj.kind === 'mini_bomb' && this.isFriendly(owner, f)) continue;
      const dx = f.body.position.x - bx;
      const dy = f.body.position.y - by;
      const dz = f.body.position.z - bz;
      const dist = Math.hypot(dx, dy, dz);
      if (dist > blastRadius) continue;

      const falloff = 1 - 0.45 * (dist / blastRadius);
      const distXZ = Math.hypot(dx, dz);
      const dirX = distXZ > 0.05 ? dx / distXZ : Math.cos(f.facing);
      const dirZ = distXZ > 0.05 ? dz / distXZ : Math.sin(f.facing);

      this.disarmFighter(f, dirX, dirZ);
      f.stumbleTimer = Math.max(f.stumbleTimer, 0.85);
      this.applyHitToTarget(
        owner,
        f,
        damage * falloff,
        dirX * knockback * falloff,
        8.5 * falloff,
        dirZ * knockback * falloff,
        'BOOM!',
        weaponType,
        1.45,
      );
    }

    if (
      this.bossState &&
      this.bossState.hp > 0 &&
      Math.hypot(this.bossState.x - bx, this.bossState.z - bz) <= blastRadius + 2.8
    ) {
      const bossBlastDmg = proj.kind === 'sticky_bomb' ? 95 : 50;
      this.damageBoss(bossBlastDmg, owner?.id, weaponType);
    }
    const blastTiles = this.arena.damageTileAt?.(bx, by, bz, blastRadius, 55);
    if (blastTiles) {
      for (const te of blastTiles) {
        this.emitEvent(te.type, te.x, te.y, te.z, { actorId: owner?.id, text: te.text, intensity: 1.05 });
      }
    }
  }

  private spawnInitialCandies(): void {
    const specs: Array<{ kind: 'gummy' | 'golden_cake'; x: number; z: number; points: number }> = [
      { kind: 'gummy', x: 0, z: -4.0, points: 1 },
      { kind: 'golden_cake', x: 0, z: 0, points: 3 },
      { kind: 'gummy', x: 0, z: 4.0, points: 1 },
    ];
    for (const sp of specs) {
      const body = new CANNON.Body({
        mass: 1.8,
        material: this.ballMaterial,
        position: new CANNON.Vec3(sp.x, 1.0, sp.z),
        linearDamping: 0.48,
        angularDamping: 0.85,
        collisionFilterGroup: COL_BALL,
        collisionFilterMask: COL_ARENA,
      });
      body.addShape(new CANNON.Box(new CANNON.Vec3(0.55, 0.4, 0.55)));
      this.world.addBody(body);
      this.candies.push({
        id: `candy_${++this.candySeq}`,
        kind: sp.kind,
        body,
        yaw: 0,
        points: sp.points,
        carrierIds: [],
        coopBoostAnnounced: false,
        lastCarrierId: null,
      });
    }
  }

  private updateCandies(dt: number): void {
    if (this.candies.length === 0 || this.phase !== 'playing') return;
    const conv = this.arena.getConveyorForce?.() ?? null;
    const killY = MAPS[this.currentMap].killY;

    for (const cd of this.candies) {
      // Keep carrier list strictly synchronized
      cd.carrierIds = cd.carrierIds.filter((cid) => {
        const f = this.fighterMap.get(cid);
        if (!f || !f.alive || !f.input.grab || f.carriedCandyId !== cd.id) {
          if (f && f.carriedCandyId === cd.id) f.carriedCandyId = null;
          return false;
        }
        const d = Math.hypot(
          f.body.position.x - cd.body.position.x,
          f.body.position.z - cd.body.position.z,
        );
        if (d > 2.9) {
          f.carriedCandyId = null;
          return false;
        }
        return true;
      });
      if (cd.carrierIds.length < 2) {
        cd.coopBoostAnnounced = false;
      }

      if (cd.carrierIds.length > 0) {
        let sumX = 0;
        let sumZ = 0;
        let sumVx = 0;
        let sumVz = 0;
        for (const cid of cd.carrierIds) {
          const cf = this.fighterMap.get(cid)!;
          const fx = Math.sin(cf.facing);
          const fz = Math.cos(cf.facing);
          sumX += cf.body.position.x + fx * 0.95;
          sumZ += cf.body.position.z + fz * 0.95;
          sumVx += cf.body.velocity.x;
          sumVz += cf.body.velocity.z;
        }
        const n = cd.carrierIds.length;
        const targetX = sumX / n;
        const targetZ = sumZ / n;
        cd.body.velocity.x = (targetX - cd.body.position.x) * 8 + (sumVx / n) * 0.4;
        cd.body.velocity.z = (targetZ - cd.body.position.z) * 8 + (sumVz / n) * 0.4;
        cd.body.wakeUp();
      } else if (conv && Math.abs(cd.body.position.z) <= conv.maxAbsZ) {
        cd.body.velocity.x += (conv.beltDir * conv.beltSpeed - cd.body.velocity.x) * Math.min(1, 3.5 * dt);
      }

      cd.yaw += cd.body.velocity.length() * 0.15 * dt;

      // Check delivery into Red (x <= -9.8, |z| <= 2.4) or Blue (x >= 9.8, |z| <= 2.4) Hopper
      const cx = cd.body.position.x;
      const cz = cd.body.position.z;
      let scoringTeam: TeamId | null = null;
      if (cx <= -9.8 && Math.abs(cz) <= 2.4) scoringTeam = 'red';
      else if (cx >= 9.8 && Math.abs(cz) <= 2.4) scoringTeam = 'blue';

      if (scoringTeam) {
        this.teamScores[scoringTeam] += cd.points;
        const leadCarrierId =
          cd.carrierIds.find((cid) => this.fighterMap.get(cid)?.team === scoringTeam) ??
          cd.carrierIds[0];
        if (leadCarrierId) {
          const cf = this.fighterMap.get(leadCarrierId);
          if (cf) cf.score += cd.points;
        }
        const teamCarriers = cd.carrierIds.filter((cid) => this.fighterMap.get(cid)?.team === scoringTeam);
        if (teamCarriers.length > 0) {
          for (const cid of teamCarriers) {
            this.getOrCreateStats(cid).candyScored += cd.points;
          }
        } else if (cd.lastCarrierId && this.fighterMap.get(cd.lastCarrierId)?.team === scoringTeam) {
          this.getOrCreateStats(cd.lastCarrierId).candyScored += cd.points;
        } else if (leadCarrierId) {
          this.getOrCreateStats(leadCarrierId).candyScored += cd.points;
        }
        for (const cid of cd.carrierIds) {
          const cf = this.fighterMap.get(cid);
          if (cf) {
            cf.carriedCandyId = null;
            if (cf.action === 'dragging') {
              cf.action = 'celebrate';
              cf.actionTimer = 0.85;
            }
          }
        }
        cd.carrierIds = [];
        cd.coopBoostAnnounced = false;
        cd.lastCarrierId = null;
        this.emitEvent('candyScore', cx, cd.body.position.y + 0.8, cz, {
          actorId: leadCarrierId,
          text: `${scoringTeam === 'red' ? '🍬 ĐỎ' : '🍬 XANH'} +${cd.points}!`,
          intensity: cd.kind === 'golden_cake' ? 1.5 : 1.2,
        });

        // Respawn candy at center conveyor
        const rz = cd.kind === 'golden_cake' ? 0 : Math.random() < 0.5 ? -4.0 : 4.0;
        cd.body.position.set(0, 1.4, rz);
        cd.body.velocity.set(0, 0, 0);
        cd.body.angularVelocity.set(0, 0, 0);

        const isPartyCup = this.effectiveGameMode === 'party_cup';
        const cupWin = isPartyCup && this.fighters.some((f) => f.score >= this.config.targetScore);
        if (
          cupWin ||
          (!isPartyCup && this.teamScores[scoringTeam] >= this.config.targetScore)
        ) {
          this.finishTeamMatch(scoringTeam, cx, 1.5, cz);
          return;
        }
      } else if (cd.body.position.y < killY - 1.5) {
        const rz = cd.kind === 'golden_cake' ? 0 : Math.random() < 0.5 ? -4.0 : 4.0;
        cd.body.position.set(0, 1.4, rz);
        cd.body.velocity.set(0, 0, 0);
      }
    }
  }

  private updateRespawns(_dt: number): void {
    const rules = this.activeRoundRules;
    const respawnAllowed =
      rules === 'candy_heist' ||
      rules === 'soccer' ||
      rules === 'hockey' ||
      rules === 'dojo' ||
      rules === 'obstacle_race' ||
      rules === 'plaza' ||
      this.currentMap === 'plaza';
    if (!respawnAllowed || this.phase !== 'playing') return;
    const spawnPoints = MAPS[this.currentMap].spawnPoints;
    for (let i = 0; i < this.fighters.length; i++) {
      const f = this.fighters[i];
      if (f.alive || f.respawnTimer > 0) continue;
      let sp = rules === 'obstacle_race' ? f.lastSafePos : f.spawnPos;
      if (rules === 'obstacle_race' && !this.arena.isOverSafeGround(sp[0], sp[2], 0.35)) {
        if (this.currentMap === 'gauntlet') {
          if (f.raceCheckpoint >= 3) sp = [0, 1.2, -4.0];
          else if (f.raceCheckpoint >= 2) sp = [0, 1.2, 4.5];
          else if (f.raceCheckpoint >= 1) sp = [0, 1.2, 19.5];
          else sp = f.spawnPos;
        } else {
          sp = f.spawnPos;
        }
      }
      if (rules === 'candy_heist' || rules === 'soccer' || rules === 'hockey') {
        const slot =
          f.team === 'red'
            ? spawnPoints[(i * 2) % spawnPoints.length]
            : spawnPoints[(i * 2 + 1) % spawnPoints.length];
        if (slot) sp = slot;
      }
      f.alive = true;
      f.hp = PHYSICS.MAX_HP;
      f.stamina = PHYSICS.MAX_STAMINA;
      f.exhausted = false;
      f.chillProgress = 0;
      f.swimming = false;
      f.lastHitById = null;
      f.lastHitWeapon = null;
      f.lastHitTimer = 0;
      f.invulnTimer = 1.0;
      f.jumpBufferTimer = 0;
      f.punchBufferTimer = 0;
      f.kickBufferTimer = 0;
      f.grabBufferTimer = 0;
      f.dodgeBufferTimer = 0;
      f.attackHitDelay = 0;
      f.action = 'idle';
      f.actionTimer = 0;
      f.koTimer = 0;
      f.stumbleTimer = 0;
      f.tiltX = 0;
      f.tiltZ = 0;
      f.spinY = 0;
      f.throwSpinTimer = 0;
      f.grabHoldTime = 0;
      f.guarding = false;
      f.chargeTime = 0;
      f.chargeRatio = 0;
      f.ultSlamArmed = false;
      f.body.linearDamping = 0.35;
      f.body.angularDamping = 0.95;
      f.body.position.set(sp[0], sp[1] + 0.4, sp[2]);
      f.body.velocity.set(0, 0, 0);
      f.body.angularVelocity.set(0, 0, 0);
      if (!f.body.world) this.world.addBody(f.body);
      f.body.wakeUp();
    }
  }

  private applyBlackholeForces(dt: number): void {
    const bh = this.arena.getBlackholeState?.();
    if (!bh || (bh.phase !== 'warning' && bh.phase !== 'sucking') || bh.pullStrength <= 0) {
      return;
    }

    const pullBase = (bh.phase === 'sucking' ? 30 : 8) * bh.pullStrength;
    let emitted = false;

    for (const f of this.fighters) {
      if (!f.alive || !f.body.world || f.grabbedById) continue;
      // Anchored or chained-to-anchored fighter resists pull cleanly
      const targetAnchor = f.grabTargetId ? this.fighterMap.get(f.grabTargetId) : null;
      const chainedToAnchor = Boolean(
        f.anchoredPropId ||
          (targetAnchor && (targetAnchor.anchoredPropId || targetAnchor.action === 'anchored')),
      );
      if (chainedToAnchor) continue;

      const dx = 0 - f.body.position.x;
      const dy = 1.4 - f.body.position.y;
      const dz = 0 - f.body.position.z;
      const d = Math.hypot(dx, dy, dz) || 1;
      this.scratchForce.set((dx / d) * pullBase, (dy / d) * (pullBase * 0.42), (dz / d) * pullBase);
      f.body.applyForce(this.scratchForce, f.body.position);
      if (!emitted && bh.phase === 'sucking' && this.blackholePullEventCd <= 0) {
        emitted = true;
        this.blackholePullEventCd = 1.35;
        this.emitEvent('blackholePull', 0, 1.5, 0, {
          text: '🌀 LỰC HÚT HỐ ĐEN!',
          intensity: 1.15,
        });
      }
    }

    if (bh.phase === 'sucking') {
      for (const w of this.weapons) {
        if (w.holderId || w.dropping || !w.body.world) continue;
        const dx = 0 - w.body.position.x;
        const dz = 0 - w.body.position.z;
        const d = Math.hypot(dx, dz) || 1;
        w.body.velocity.x += (dx / d) * 6.5 * bh.pullStrength * dt;
        w.body.velocity.z += (dz / d) * 6.5 * bh.pullStrength * dt;
      }
      for (const c of this.crates) {
        if (c.grabbedBy || !c.body.world) continue;
        const dx = 0 - c.body.position.x;
        const dz = 0 - c.body.position.z;
        const d = Math.hypot(dx, dz) || 1;
        c.body.velocity.x += (dx / d) * 5.2 * bh.pullStrength * dt;
        c.body.velocity.z += (dz / d) * 5.2 * bh.pullStrength * dt;
      }
    }
  }

  private applyConveyorForces(): void {
    const zones =
      this.arena.getConveyorZones?.() ??
      (() => {
        const single = this.arena.getConveyorForce?.();
        if (!single) return [];
        return [
          {
            beltDir: single.beltDir,
            beltSpeed: single.beltSpeed,
            minX: single.minX,
            maxX: single.maxX,
            minZ: single.minZ ?? -single.maxAbsZ,
            maxZ: single.maxZ ?? single.maxAbsZ,
            axis: single.axis ?? 'x',
          },
        ];
      })();
    if (zones.length === 0) return;

    for (const conv of zones) {
      const axis = conv.axis;
      const forceMag = (conv.beltSpeed / 2.8) * 14;
      for (const f of this.fighters) {
        if (!f.alive || !f.grounded || !f.body.world || f.anchoredPropId) continue;
        const px = f.body.position.x;
        const pz = f.body.position.z;
        if (px >= conv.minX && px <= conv.maxX && pz >= conv.minZ && pz <= conv.maxZ) {
          if (axis === 'z') {
            this.scratchForce.set(0, 0, conv.beltDir * forceMag);
          } else {
            this.scratchForce.set(conv.beltDir * forceMag, 0, 0);
          }
          f.body.applyForce(this.scratchForce, f.body.position);
        }
      }
      for (const c of this.crates) {
        if (c.grabbedBy || !c.body.world || c.body.position.y > 1.25) continue;
        const cx = c.body.position.x;
        const cz = c.body.position.z;
        if (cx >= conv.minX && cx <= conv.maxX && cz >= conv.minZ && cz <= conv.maxZ) {
          c.body.wakeUp();
          const crateForce = (conv.beltSpeed / 2.8) * 18;
          if (axis === 'z') {
            this.scratchForce.set(0, 0, conv.beltDir * crateForce);
          } else {
            this.scratchForce.set(conv.beltDir * crateForce, 0, 0);
          }
          c.body.applyForce(this.scratchForce, c.body.position);
        }
      }
      for (const w of this.weapons) {
        if (w.holderId || w.dropping || !w.body.world) continue;
        const wx = w.body.position.x;
        const wz = w.body.position.z;
        if (wx >= conv.minX && wx <= conv.maxX && wz >= conv.minZ && wz <= conv.maxZ) {
          if (axis === 'z') {
            this.scratchForce.set(0, 0, conv.beltDir * 6);
          } else {
            this.scratchForce.set(conv.beltDir * 6, 0, 0);
          }
          w.body.applyForce(this.scratchForce, w.body.position);
        }
      }
    }
  }

  private updateNorthPoleMechanics(dt: number): void {
    if (this.currentMap !== 'north_pole' || this.phase !== 'playing') return;
    const haz = this.arena.getHazardSnapshot();
    if (haz.map !== 'north_pole') return;

    if (this.arena.consumeSleighDrop?.()) {
      const safeDropNearCenter = (): { x: number; y: number; z: number } => {
        for (let attempt = 0; attempt < 12; attempt++) {
          const x = (Math.random() * 2 - 1) * 7.0;
          const z = (Math.random() * 2 - 1) * 3.5;
          if (Math.hypot(x, z) >= 1.55) {
            return { x, y: Math.hypot(x, z) <= 2.85 ? 0.25 : 0, z };
          }
        }
        return { x: 3.4, y: 0, z: 1.5 };
      };
      for (let k = 0; k < 2; k++) {
        if (this.crates.length < 6) {
          this.spawnCrate(k === 0 ? 'mystery' : 'wooden', safeDropNearCenter());
        }
      }
      const festivePool: WeaponType[] = ['candy', 'bomb', 'freeze'];
      const chosen = festivePool[Math.floor(Math.random() * festivePool.length)];
      if (this.customRules.weaponRate !== 'off') {
        this.spawnSpecificWeapon(chosen, 0, safeDropNearCenter());
      }
      this.emitEvent('sleighDrop', haz.sleighX, 4.5, haz.sleighZ, {
        weaponType: chosen,
        text: '🛷 QUÀ TỪ BẦU TRỜI!',
        intensity: 1.35,
      });
    }

    for (const f of this.fighters) {
      if (!f.alive || f.action === 'downed') continue;
      const dist = Math.hypot(f.body.position.x, f.body.position.z);
      if (dist <= haz.hearthRadius) {
        const wasCold = f.chillProgress > 0.22;
        if (f.chillProgress > 0) {
          f.chillProgress = Math.max(0, f.chillProgress - 0.55 * dt);
        }
        f.stamina = Math.min(PHYSICS.MAX_STAMINA, f.stamina + 6.0 * dt);
        if (f.exhausted && f.stamina >= 25) {
          f.exhausted = false;
          f.exhaustedTimer = 0;
        }
        if (wasCold && f.hearthWarmCd <= 0) {
          f.hearthWarmCd = 2.6;
          this.emitEvent('hearthWarm', f.body.position.x, f.body.position.y + 0.85, f.body.position.z, {
            actorId: f.id,
            animal: f.animal,
            text: '🔥 ẤM ÁP!',
            intensity: 1.0,
          });
        }
      } else if (haz.blizzardActive && f.frozenTimer <= 0) {
        f.chillProgress = Math.min(1, f.chillProgress + 0.18 * dt);
        if (f.chillProgress >= 1.0) {
          f.frozenTimer = 1.4;
          f.body.linearDamping = 0.05;
          f.chillProgress = 0.28;
          this.getOrCreateStats(f.id);
          this.emitEvent('freeze', f.body.position.x, f.body.position.y + 0.7, f.body.position.z, {
            targetId: f.id,
            text: '❄️ CÓNG BÃO TUYẾT!',
            intensity: 1.25,
          });
        }
      } else if (!haz.blizzardActive && f.chillProgress > 0) {
        f.chillProgress = Math.max(0, f.chillProgress - 0.22 * dt);
      }
    }
  }

  private updatePoisonFog(dt: number, suddenDeath: boolean): void {
    const rules = this.activeRoundRules;
    const sportRound =
      rules === 'soccer' ||
      rules === 'hockey' ||
      rules === 'candy_heist' ||
      rules === 'dojo' ||
      rules === 'boss_raid' ||
      rules === 'obstacle_race' ||
      rules === 'plaza';
    if (!this.customRules.enablePoisonFog || sportRound || (this.roundTimer > 28 && !suddenDeath)) {
      this.fogRadius = null;
      return;
    }

    const elapsedFog = Math.max(0, 28 - Math.max(0, this.roundTimer));
    const ratio = Math.min(1, elapsedFog / 28);
    this.fogRadius = Math.max(2.6, 18.5 - ratio * (18.5 - 2.6));

    const center = this.arena.getKothCenter();
    for (const f of this.fighters) {
      if (!f.alive || f.action === 'ko' || f.action === 'downed') continue;
      const dist = Math.hypot(f.body.position.x - center.x, f.body.position.z - center.z);
      if (dist > this.fogRadius) {
        f.hp = Math.max(0, f.hp - 12 * dt);
        if (f.fogCoughCd <= 0) {
          f.fogCoughCd = 1.65;
          f.stumbleTimer = Math.max(f.stumbleTimer, 0.25);
          this.emitEvent('fogCough', f.body.position.x, f.body.position.y + 0.8, f.body.position.z, {
            actorId: f.id,
            text: '☠️ KHÍ ĐỘC!',
            intensity: 0.9,
          });
        }
        if (f.hp <= 0) {
          this.enterKO(f);
        }
      }
    }
  }

  private initMapVote(): void {
    const pool = [...MAP_IDS].sort((a, b) => {
      if (a === this.currentMap) return 1;
      if (b === this.currentMap) return -1;
      return Math.random() - 0.5;
    });
    const options = pool.slice(0, 3);
    const botVoteTimers: Record<string, number> = {};
    for (const f of this.fighters) {
      if (f.isBot) {
        botVoteTimers[f.id] = 1.5 + Math.random() * 2.0;
      }
    }
    this.mapVote = {
      options,
      votesByPlayerId: {},
      countdown: 12.0,
      winnerMap: null,
      botVoteTimers,
    };
  }

  private updateMapVote(dt: number): void {
    if (!this.mapVote || this.mapVote.winnerMap) return;

    for (const f of this.fighters) {
      if (!f.isBot || this.mapVote.votesByPlayerId[f.id]) continue;
      const rem = (this.mapVote.botVoteTimers[f.id] ?? 1.5) - dt;
      this.mapVote.botVoteTimers[f.id] = rem;
      if (rem <= 0) {
        this.mapVote.votesByPlayerId[f.id] =
          this.mapVote.options[Math.floor(Math.random() * this.mapVote.options.length)];
      }
    }

    const humans = this.fighters.filter((f) => !f.isBot);
    const allHumansVoted =
      humans.length > 0 && humans.every((h) => Boolean(this.mapVote?.votesByPlayerId[h.id]));
    const allVoted = this.fighters.every((f) => Boolean(this.mapVote?.votesByPlayerId[f.id]));
    if (allVoted && this.mapVote.countdown > 1.2) {
      this.mapVote.countdown = 1.2;
    } else if (allHumansVoted && this.mapVote.countdown > 3.0) {
      this.mapVote.countdown = 3.0;
    }

    this.mapVote.countdown = Math.max(0, this.mapVote.countdown - dt);
    if (this.mapVote.countdown <= 0) {
      const counts = new Map<MapId, number>();
      for (const opt of this.mapVote.options) counts.set(opt, 0);
      for (const voted of Object.values(this.mapVote.votesByPlayerId)) {
        counts.set(voted, (counts.get(voted) ?? 0) + 1);
      }
      let winner = this.mapVote.options[0];
      let best = -1;
      for (const opt of this.mapVote.options) {
        const c = counts.get(opt) ?? 0;
        if (c > best) {
          best = c;
          winner = opt;
        }
      }
      this.mapVote.winnerMap = winner;
      this.emitEvent('mapVoteWin', 0, 2.0, 0, {
        text: `🗺️ ${MAPS[winner].name}!`,
        intensity: 1.25,
      });
    }
  }

  getPhase(): GameSnapshot['phase'] {
    return this.phase;
  }

  hasPendingEvents(): boolean {
    return this.pendingEvents.length > 0;
  }

  hasCriticalPendingEvents(): boolean {
    for (let i = 0; i < this.pendingEvents.length; i++) {
      const t = this.pendingEvents[i].type;
      if (
        t === 'ko' ||
        t === 'goal' ||
        t === 'roundStart' ||
        t === 'roundEnd' ||
        t === 'matchEnd' ||
        t === 'bossDefeat' ||
        t === 'raceFinish' ||
        t === 'plazaGacha' ||
        t === 'mapVoteWin'
      ) {
        return true;
      }
    }
    return false;
  }

  getFighterCount(): number {
    return this.fighters.length;
  }

  getSnapshot(): GameSnapshot {
    return this.buildSnapshot([]);
  }

  flushSnapshot(): GameSnapshot {
    const events = this.pendingEvents;
    this.pendingEvents = [];
    return this.buildSnapshot(events);
  }

  public spawnDojoWeapon(weapon: WeaponType, nearFighterId?: string): void {
    if (this.disposed) return;
    const type: WeaponType = WEAPON_TYPES.includes(weapon) ? weapon : 'pan';

    const anchor =
      (nearFighterId ? this.fighterMap.get(nearFighterId) : null) ??
      this.fighters.find((f) => !f.isBot && f.alive) ??
      this.fighters.find((f) => !f.isDummy && f.alive) ??
      this.fighters[0];

    let pt: { x: number; y: number; z: number } | null = null;
    if (anchor && anchor.alive) {
      const fx = Math.sin(anchor.facing);
      const fz = Math.cos(anchor.facing);
      const baseAng = Math.atan2(fz, fx);
      for (let k = 0; k < 8; k++) {
        const ang = baseAng + (k * Math.PI) / 4;
        const cx = anchor.body.position.x + Math.cos(ang) * 1.85;
        const cz = anchor.body.position.z + Math.sin(ang) * 1.85;
        const surfY = this.arena.getSurfaceY(cx, cz);
        if (surfY !== null && this.arena.isOverSafeGround(cx, cz, 0.35)) {
          pt = { x: cx, y: surfY, z: cz };
          break;
        }
      }
      if (!pt) {
        const ax = anchor.body.position.x;
        const az = anchor.body.position.z;
        const surfY = this.arena.getSurfaceY(ax, az);
        if (surfY !== null && this.arena.isOverSafeGround(ax, az, 0.1)) {
          pt = { x: ax, y: surfY, z: az };
        }
      }
    }
    if (!pt) {
      pt = this.arena.getSafeDropPoint(Math.random);
    }

    const unheld = this.weapons.filter((w) => !w.holderId);
    if (unheld.length >= 10) {
      this.removeWeapon(unheld[0]);
    }

    const id = `wpn_${++this.weaponSeq}`;
    const dropY = pt.y + 0.55;
    const body = new CANNON.Body({
      mass: 0.7,
      material: this.weaponMaterial,
      position: new CANNON.Vec3(pt.x, dropY, pt.z),
      linearDamping: 0.45,
      angularDamping: 0.7,
      collisionFilterGroup: COL_WEAPON,
      collisionFilterMask: COL_ARENA | COL_WEAPON,
    });
    body.addShape(new CANNON.Sphere(0.32));
    body.velocity.set(0, 2.2, 0);
    this.world.addBody(body);

    const wpn: WeaponState = {
      id,
      type,
      body,
      x: pt.x,
      y: dropY,
      z: pt.z,
      vx: 0,
      vy: 2.2,
      vz: 0,
      rotY: Math.random() * Math.PI * 2,
      holderId: null,
      fuseTimer: 0,
      maxFuse: WEAPONS[type].fuseTime,
      dropping: false,
      dropTargetY: pt.y + 0.36,
      usesLeft: WEAPONS[type].uses,
    };
    this.weapons.push(wpn);
    this.emitEvent('weaponDrop', wpn.x, wpn.y, wpn.z, {
      weaponType: type,
      text: `🥋 ${WEAPONS[type].name}`,
    });
  }

  public triggerPlazaInteract(playerId: string): boolean {
    if (this.disposed || this.currentMap !== 'plaza') return false;
    const f = this.fighterMap.get(playerId);
    if (!f || !f.alive) return false;
    const kiosk = this.arena.getPlazaGachaPos?.();
    if (kiosk) {
      const dist = Math.hypot(f.body.position.x - kiosk.x, f.body.position.z - kiosk.z);
      if (dist > kiosk.radius + 0.8) return false;
    }
    this.arena.setPlazaGachaUser?.(f.name);
    this.emitEvent('plazaGacha', 0, 1.1, 5.5, {
      actorId: f.id,
      animal: f.animal,
      text: '🎰 QUAY GACHA!',
      intensity: 1.25,
    });
    return true;
  }

  public syncPlazaRoster(roster: RosterEntry[]): void {
    if (this.disposed || this.currentMap !== 'plaza') return;
    this.config.roster = roster.map((r) => ({
      ...r,
      animal: normalizeAnimalId(r.animal),
      loadout: r.loadout ? { ...r.loadout } : undefined,
    }));
    const keepIds = new Set(roster.map((r) => r.id));

    for (let i = this.fighters.length - 1; i >= 0; i--) {
      const f = this.fighters[i];
      if (!keepIds.has(f.id)) {
        this.releaseGrab(f);
        if (f.body.world) this.world.removeBody(f.body);
        this.fighterMap.delete(f.id);
        this.fighters.splice(i, 1);
      }
    }

    const spawnPoints = MAPS.plaza.spawnPoints;
    roster.forEach((entry, idx) => {
      const existing = this.fighterMap.get(entry.id);
      const loadout = entry.loadout ? normalizeLoadout(entry.loadout, entry.accessory) : normalizeLoadout(undefined, entry.accessory);
      const acc = loadoutPrimaryAccessory(loadout);
      const skin: SkinId = entry.skin && SKIN_IDS.includes(entry.skin) ? entry.skin : 'classic';
      const trail: TrailId = entry.trail && TRAIL_IDS.includes(entry.trail) ? entry.trail : 'none';
      const title: TitleId = entry.title && TITLE_IDS.includes(entry.title) ? entry.title : 'none';

      if (existing) {
        existing.name = entry.name;
        existing.animal = normalizeAnimalId(entry.animal);
        existing.loadout = loadout;
        existing.accessory = acc;
        existing.skin = skin;
        existing.trail = trail;
        existing.title = title;
        return;
      }

      const sp = spawnPoints[idx % spawnPoints.length];
      const body = new CANNON.Body({
        mass: PHYSICS.FIGHTER_MASS,
        material: this.fighterMaterial,
        position: new CANNON.Vec3(sp[0], sp[1], sp[2]),
        linearDamping: 0.35,
        angularDamping: 0.95,
        collisionFilterGroup: COL_FIGHTER,
        collisionFilterMask: COL_ARENA | COL_FIGHTER | COL_WEAPON | COL_BALL,
      });
      body.addShape(new CANNON.Sphere(PHYSICS.FIGHTER_RADIUS));
      this.world.addBody(body);

      const fighter: FighterState = {
        id: entry.id,
        name: entry.name,
        animal: normalizeAnimalId(entry.animal),
        accessory: acc,
        loadout,
        skin,
        trail,
        title,
        onFireStreak: this.onFireStreakIds.has(entry.id),
        isDummy: false,
        team: entry.team,
        personality: entry.personality,
        isBot: entry.isBot,
        color: entry.color,
        score: 0,
        body,
        spawnPos: [...sp],
        lastSafePos: [...sp],
        facing: 0,
        tiltX: 0,
        tiltZ: 0,
        spinY: 0,
        grounded: false,
        coyoteTimer: 0,
        stamina: PHYSICS.MAX_STAMINA,
        hp: PHYSICS.MAX_HP,
        koTimer: 0,
        action: 'idle',
        actionTimer: 0,
        punchHand: 'left',
        moveVariant: 0,
        grabTargetId: null,
        grabbedById: null,
        carriedCrateId: null,
        weaponId: null,
        weaponType: null,
        powerTimer: 0,
        alive: true,
        emote: null,
        emoteTimer: 0,
        speechText: null,
        invulnTimer: 0.5,
        frozenTimer: 0,
        shockedTimer: 0,
        struggleProgress: 0,
        ledgeGrabbing: false,
        ledgeInX: 0,
        ledgeInZ: 0,
        ledgeCooldown: 0,
        spectatorThrowCd: 0,
        lastHitById: null,
        lastHitWeapon: null,
        lastHitTimer: 0,
        dodgeTimer: 0,
        dodgeCooldown: 0,
        chargeTime: 0,
        chargeRatio: 0,
        pendingChargeMult: 1.0,
        guarding: false,
        guardHp: 100,
        guardElapsed: 0,
        guardBrokenCd: 0,
        comboCount: 0,
        comboCountTimer: 0,
        preStepVx: 0,
        preStepVy: 0,
        preStepVz: 0,
        wallBounceCd: 0,
        input: { ...DEFAULT_INPUT },
        prevInput: { ...DEFAULT_INPUT },
        attackCooldown: 0,
        attackHitDelay: 0,
        grabCooldown: 0,
        knockbackTimer: 0,
        jumpBufferTimer: 0,
        punchBufferTimer: 0,
        kickBufferTimer: 0,
        grabBufferTimer: 0,
        dodgeBufferTimer: 0,
        attackHitIds: new Set<string>(),
        swingConsumedDurability: false,
        comboStep: 0,
        comboWindowTimer: 0,
        kickComboStep: 0,
        kickComboWindowTimer: 0,
        weaponSwingStep: 0,
        weaponSwingWindowTimer: 0,
        sprintPunchBoost: false,
        throwFollowThrough: false,
        malletAoeDone: false,
        needsImmediatePunchHit: false,
        stumbleTimer: 0,
        exhausted: false,
        exhaustedTimer: 0,
        swimming: false,
        chillProgress: 0,
        grabPart: null,
        grabHoldTime: 0,
        throwSpinTimer: 0,
        climbing: false,
        anchoredPropId: null,
        carriedCandyId: null,
        nunchuckCombo: 0,
        nunchuckComboTimer: 0,
        fallScreamCd: 0,
        fogCoughCd: 0,
        hearthWarmCd: 0,
        respawnTimer: 0,
        ultCharge: 0,
        ultActiveTimer: 0,
        ultTickCd: 0,
        ultSlamArmed: false,
        ultHitIds: new Set<string>(),
        downedTimer: 0,
        reviveProgress: 0,
        raceCheckpoint: 0,
        raceProgress: 0,
        lastInputSeq: entry.lastInputSeq ?? 0,
      };
      this.fighters.push(fighter);
      this.fighterMap.set(fighter.id, fighter);
    });
  }

  private addUltCharge(f: FighterState, amount: number): void {
    if (
      this.customRules.enableUltimates === false ||
      f.isDummy ||
      !f.alive ||
      f.ultActiveTimer > 0 ||
      f.action === 'downed'
    ) {
      return;
    }
    f.ultCharge = Math.min(100, f.ultCharge + amount);
  }

  private activateUltimate(f: FighterState): void {
    const meta = ULTIMATES[f.animal];
    this.getOrCreateStats(f.id).ultsUsed += 1;
    f.ultCharge = 0;
    f.ultActiveTimer = meta.duration;
    f.ultTickCd = 0;
    f.ultHitIds.clear();
    f.action = 'ultimate';
    f.actionTimer = 0.65;
    f.invulnTimer = Math.max(f.invulnTimer, 0.85);
    f.stamina = PHYSICS.MAX_STAMINA;
    f.exhausted = false;

    this.emitEvent('ultimate', f.body.position.x, f.body.position.y + 0.9, f.body.position.z, {
      actorId: f.id,
      animal: f.animal,
      text: `${meta.emoji} ${meta.name}!`,
      intensity: 1.55,
    });

    const fx = Math.sin(f.facing);
    const fz = Math.cos(f.facing);
    const pos = f.body.position;

    if (f.animal === 'dino') {
      this.radialUltHit(f, 7.5, 24, 11.5, 5.5, '🦖 GẦM KỶ JURA!', true);
      if (this.bossState && this.bossState.hp > 0 && Math.hypot(this.bossState.x - pos.x, this.bossState.z - pos.z) <= 9.0) {
        f.ultHitIds.add('__boss__');
        this.damageBoss(100, f.id, undefined, true, 1.4);
      }
    } else if (f.animal === 'otter') {
      this.radialUltHit(f, 6.5, 22, 13.0, 5.8, '🌊 ĐẠI THỦY TRIỀU!', false, true);
      if (this.bossState && this.bossState.hp > 0 && Math.hypot(this.bossState.x - pos.x, this.bossState.z - pos.z) <= 8.0) {
        f.ultHitIds.add('__boss__');
        this.damageBoss(95, f.id, undefined, true);
      }
    } else if (f.animal === 'corgi') {
      f.body.velocity.set(fx * 12, 6.5, fz * 12);
      f.grounded = false;
      f.ultSlamArmed = true;
      this.radialUltHit(f, 5.5, 30, 13.5, 9.5, '🍑 HÚC HOÀNG GIA!');
      if (this.bossState && this.bossState.hp > 0 && Math.hypot(this.bossState.x - pos.x, this.bossState.z - pos.z) <= 6.8) {
        f.ultHitIds.add('__boss__');
        this.damageBoss(95, f.id, undefined, true);
      }
    } else if (f.animal === 'croc') {
      f.body.velocity.set(fx * 15, 3.2, fz * 15);
      for (const t of this.fighters) {
        if (
          t.id === f.id ||
          !t.alive ||
          t.action === 'downed' ||
          t.invulnTimer > 0 ||
          t.dodgeTimer > 0 ||
          this.isFriendly(f, t)
        ) {
          continue;
        }
        if (Math.hypot(t.body.position.x - pos.x, t.body.position.z - pos.z) <= 2.6) {
          f.ultHitIds.add(t.id);
          this.applyHitToTarget(f, t, 28, fx * 14, 11.5, fz * 14, '🐊 CẮN QUĂNG!', undefined, 1.45, true);
        }
      }
      if (this.bossState && this.bossState.hp > 0 && Math.hypot(this.bossState.x - pos.x, this.bossState.z - pos.z) <= 5.2) {
        f.ultHitIds.add('__boss__');
        this.damageBoss(110, f.id, undefined, true);
      }
    } else if (f.animal === 'golden') {
      f.body.velocity.set(fx * 14.5, Math.max(f.body.velocity.y, 4.8), fz * 14.5);
      f.powerTimer = Math.max(f.powerTimer, 2.4);
      for (const ally of this.fighters) {
        if (!ally.alive || ally.action === 'downed') continue;
        if (ally.id === f.id || this.isFriendly(f, ally)) {
          if (Math.hypot(ally.body.position.x - pos.x, ally.body.position.z - pos.z) <= 7.5) {
            ally.stamina = PHYSICS.MAX_STAMINA;
            ally.exhausted = false;
            ally.powerTimer = Math.max(ally.powerTimer, 2.4);
            this.emitEvent('powerup', ally.body.position.x, ally.body.position.y + 0.8, ally.body.position.z, {
              actorId: ally.id,
              animal: ally.animal,
              text: ally.id === f.id ? undefined : '🌟 TĂNG TỐC!',
              intensity: 1.15,
            });
          }
        }
      }
      this.radialUltHit(f, 5.8, 30, 14.5, 8.2, '🌟 HÚC HOÀNG KIM!');
      if (this.bossState && this.bossState.hp > 0 && Math.hypot(this.bossState.x - pos.x, this.bossState.z - pos.z) <= 6.8) {
        f.ultHitIds.add('__boss__');
        this.damageBoss(100, f.id, undefined, true, 0.9);
      }
    } else if (f.animal === 'husky') {
      for (const t of this.fighters) {
        if (
          t.id === f.id ||
          !t.alive ||
          t.action === 'downed' ||
          t.invulnTimer > 0 ||
          t.dodgeTimer > 0 ||
          this.isFriendly(f, t)
        ) {
          continue;
        }
        const dx = t.body.position.x - pos.x;
        const dy = t.body.position.y - pos.y;
        const dz = t.body.position.z - pos.z;
        const distXZ = Math.hypot(dx, dz);
        if (distXZ > 6.8 || Math.abs(dy) > 3.2) continue;
        const dirX = distXZ > 0.05 ? dx / distXZ : fx;
        const dirZ = distXZ > 0.05 ? dz / distXZ : fz;
        f.ultHitIds.add(t.id);
        this.applyHitToTarget(f, t, 24, dirX * 13.0, 6.2, dirZ * 13.0, '❄️ HÚ BÃO TUYẾT!', undefined, 1.45, true);
        t.frozenTimer = Math.max(t.frozenTimer, 2.0);
        t.body.linearDamping = 0.05;
        this.getOrCreateStats(f.id).freezes += 1;
        this.emitEvent('freeze', t.body.position.x, t.body.position.y + 0.65, t.body.position.z, {
          actorId: f.id,
          targetId: t.id,
          intensity: 1.25,
        });
      }
      if (this.bossState && this.bossState.hp > 0 && Math.hypot(this.bossState.x - pos.x, this.bossState.z - pos.z) <= 8.0) {
        f.ultHitIds.add('__boss__');
        this.damageBoss(95, f.id, undefined, true, 1.2);
      }
    }
  }

  private radialUltHit(
    f: FighterState,
    radius: number,
    damage: number,
    kbHoriz: number,
    kbVert: number,
    text: string,
    stun = false,
    disarm = false,
    ignorePreviousHitIds = false,
  ): void {
    const pos = f.body.position;
    for (const t of this.fighters) {
      if (
        t.id === f.id ||
        !t.alive ||
        t.action === 'downed' ||
        t.invulnTimer > 0 ||
        t.dodgeTimer > 0 ||
        this.isFriendly(f, t) ||
        (!ignorePreviousHitIds && f.ultHitIds.has(t.id))
      ) {
        continue;
      }
      const dx = t.body.position.x - pos.x;
      const dy = t.body.position.y - pos.y;
      const dz = t.body.position.z - pos.z;
      const distXZ = Math.hypot(dx, dz);
      if (distXZ > radius || Math.abs(dy) > 3.2) continue;
      f.ultHitIds.add(t.id);
      const dirX = distXZ > 0.05 ? dx / distXZ : Math.sin(f.facing);
      const dirZ = distXZ > 0.05 ? dz / distXZ : Math.cos(f.facing);
      if (disarm) this.disarmFighter(t, dirX, dirZ);
      this.applyHitToTarget(f, t, damage, dirX * kbHoriz, kbVert, dirZ * kbHoriz, text, undefined, 1.4, true);
      if (stun) t.shockedTimer = Math.max(t.shockedTimer, 1.8);
    }
  }

  private updateUltimateActive(f: FighterState, dt: number): void {
    const pos = f.body.position;
    f.ultTickCd = Math.max(0, f.ultTickCd - dt);

    if (f.animal === 'croc') {
      // Active dash bite-and-suplex hitbox across the entire 0.55s lunge window
      const elapsed = ULTIMATES.croc.duration - f.ultActiveTimer;
      if (elapsed <= 0.55) {
        const fx = Math.sin(f.facing);
        const fz = Math.cos(f.facing);
        for (const t of this.fighters) {
          if (
            t.id === f.id ||
            !t.alive ||
            t.action === 'downed' ||
            t.invulnTimer > 0 ||
            t.dodgeTimer > 0 ||
            this.isFriendly(f, t) ||
            f.ultHitIds.has(t.id)
          ) {
            continue;
          }
          if (
            Math.hypot(t.body.position.x - pos.x, t.body.position.z - pos.z) <= 2.35 &&
            Math.abs(t.body.position.y - pos.y) <= 2.2
          ) {
            f.ultHitIds.add(t.id);
            this.applyHitToTarget(f, t, 28, fx * 14, 11.5, fz * 14, '🐊 CẮN QUĂNG!', undefined, 1.45, true);
          }
        }
        if (
          this.bossState &&
          this.bossState.hp > 0 &&
          !f.ultHitIds.has('__boss__') &&
          Math.hypot(this.bossState.x - pos.x, this.bossState.z - pos.z) <= 4.8
        ) {
          f.ultHitIds.add('__boss__');
          this.damageBoss(110, f.id, undefined, true);
        }
      }
      return;
    }

    if (f.animal === 'golden' && f.ultTickCd <= 0) {
      f.ultTickCd = 0.25;
      f.stamina = PHYSICS.MAX_STAMINA;
      f.exhausted = false;
      for (const t of this.fighters) {
        if (
          t.id === f.id ||
          !t.alive ||
          t.action === 'downed' ||
          t.invulnTimer > 0 ||
          t.dodgeTimer > 0 ||
          this.isFriendly(f, t) ||
          f.ultHitIds.has(t.id)
        ) {
          continue;
        }
        if (Math.hypot(t.body.position.x - pos.x, t.body.position.z - pos.z) <= 2.4) {
          f.ultHitIds.add(t.id);
          const dx = t.body.position.x - pos.x;
          const dz = t.body.position.z - pos.z;
          const d = Math.hypot(dx, dz) || 1;
          this.applyHitToTarget(f, t, 26, (dx / d) * 14.5, 7.6, (dz / d) * 14.5, '🌟 HÚC HOÀNG KIM!', undefined, 1.4, true);
        }
      }
      if (this.bossState && this.bossState.hp > 0 && !f.ultHitIds.has('__boss__') && Math.hypot(this.bossState.x - pos.x, this.bossState.z - pos.z) <= 4.5) {
        f.ultHitIds.add('__boss__');
        this.damageBoss(95, f.id, undefined, true);
      }
    } else if (f.animal === 'husky' && f.ultTickCd <= 0) {
      f.ultTickCd = 0.35;
      for (const t of this.fighters) {
        if (
          t.id === f.id ||
          !t.alive ||
          t.action === 'downed' ||
          t.invulnTimer > 0 ||
          t.dodgeTimer > 0 ||
          this.isFriendly(f, t) ||
          f.ultHitIds.has(t.id)
        ) {
          continue;
        }
        if (Math.hypot(t.body.position.x - pos.x, t.body.position.z - pos.z) <= 3.0) {
          f.ultHitIds.add(t.id);
          t.frozenTimer = Math.max(t.frozenTimer, 2.0);
          t.body.linearDamping = 0.05;
          this.getOrCreateStats(f.id).freezes += 1;
          const dx = t.body.position.x - pos.x;
          const dz = t.body.position.z - pos.z;
          const d = Math.hypot(dx, dz) || 1;
          this.applyHitToTarget(f, t, 18, (dx / d) * 11.0, 5.2, (dz / d) * 11.0, '❄️ BÃO TUYẾT!', undefined, 1.3, true);
          this.emitEvent('freeze', t.body.position.x, t.body.position.y + 0.65, t.body.position.z, {
            actorId: f.id,
            targetId: t.id,
            intensity: 1.2,
          });
        }
      }
      if (this.bossState && this.bossState.hp > 0 && !f.ultHitIds.has('__boss__') && Math.hypot(this.bossState.x - pos.x, this.bossState.z - pos.z) <= 4.5) {
        f.ultHitIds.add('__boss__');
        this.damageBoss(95, f.id, undefined, true);
      }
    }
  }

  private damageBoss(
    amount: number,
    attackerId?: string,
    weaponType?: WeaponType,
    isUltDamage = false,
    stunSeconds = 0,
  ): void {
    const b = this.bossState;
    if (!b || b.hp <= 0 || this.phase !== 'playing') return;

    b.hp = Math.max(0, b.hp - amount);
    if (attackerId && !isUltDamage) {
      const attacker = this.fighterMap.get(attackerId);
      if (attacker) this.addUltCharge(attacker, 8);
    }

    this.emitEvent('bossHit', b.x, b.y + 1.4, b.z, {
      actorId: attackerId,
      weaponType,
      text: `-${Math.round(amount)}`,
      intensity: amount >= 100 ? 1.45 : 1.0,
    });

    const hpPct = b.hp / b.maxHp;
    const nextPhase: 1 | 2 | 3 = hpPct <= 0.33 ? 3 : hpPct <= 0.66 ? 2 : 1;
    if (nextPhase > b.phase) {
      b.phase = nextPhase;
      this.emitEvent('bossPhase', b.x, b.y + 2.0, b.z, {
        text: `🔥 GIAI ĐOẠN ${nextPhase}!`,
        intensity: 1.5,
      });
    }

    if (stunSeconds > 0 && b.hp > 0) {
      b.stunnedTimer = Math.max(b.stunnedTimer, stunSeconds);
      b.action = 'stunned';
      b.telegraphs = [];
    }

    if (b.hp <= 0) {
      b.hp = 0;
      b.action = 'defeated';
      b.telegraphs = [];
      for (const fighter of this.fighters) {
        this.getOrCreateStats(fighter.id).bossDefeated = true;
      }
      this.emitEvent('bossDefeat', b.x, b.y + 1.8, b.z, {
        actorId: attackerId,
        text: '🏆 HẠ GỤC TRÙM!',
        intensity: 1.65,
      });
      this.finishTeamMatch('blue', b.x, b.y + 1.5, b.z);
    }
  }

  private updateBoss(dt: number): void {
    const b = this.bossState;
    if (!b || b.hp <= 0 || this.phase !== 'playing') return;

    for (const [k, rem] of b.hitCooldowns.entries()) {
      if (rem <= dt) b.hitCooldowns.delete(k);
      else b.hitCooldowns.set(k, rem - dt);
    }

    if (b.stunnedTimer > 0) {
      b.stunnedTimer = Math.max(0, b.stunnedTimer - dt);
      b.action = 'stunned';
      if (b.stunnedTimer <= 0) {
        b.action = 'idle';
        b.actionTimer = 0.9;
      }
      return;
    }

    const standing = this.fighters.filter((f) => f.alive && f.action !== 'downed');
    if (standing.length > 0) {
      let closest = standing[0];
      let minD = Infinity;
      for (const f of standing) {
        const d = Math.hypot(f.body.position.x - b.x, f.body.position.z - b.z);
        if (d < minD) {
          minD = d;
          closest = f;
        }
      }
      b.facing = Math.atan2(closest.body.position.x - b.x, closest.body.position.z - b.z);
    }

    const speedScale = b.phase === 1 ? 1.0 : b.phase === 2 ? 1.18 : 1.35;
    b.actionTimer = Math.max(0, b.actionTimer - dt);

    if (b.action === 'idle') {
      if (b.actionTimer <= 0 && standing.length > 0) {
        b.cycleIdx += 1;
        b.action = 'telegraph';
        b.actionTimer = 1.4 / speedScale;
        b.phaseClock = 1.4 / speedScale;
        b.telegraphs = [];

        if (b.id === 'magma_rex') {
          if (b.cycleIdx % 3 === 1) {
            b.pendingMode = 'circle';
            b.telegraphs.push({ id: 'tl_rex_slam', kind: 'circle', x: b.x, y: b.y, z: b.z, radius: 5.4, progress: 0, danger: false });
          } else if (b.cycleIdx % 3 === 2) {
            b.pendingMode = 'meteors';
            standing.slice(0, 3).forEach((t, idx) => {
              b.telegraphs.push({ id: `tl_met_${idx}`, kind: 'circle', x: t.body.position.x, y: 0.1, z: t.body.position.z, radius: 3.0, progress: 0, danger: false });
            });
          } else {
            b.pendingMode = 'roar';
            b.telegraphs.push({ id: 'tl_rex_roar', kind: 'circle', x: b.x, y: b.y, z: b.z, radius: 6.4, progress: 0, danger: false });
          }
        } else if (b.id === 'kraken') {
          if (b.cycleIdx % 2 === 1) {
            b.pendingMode = 'lines';
            b.telegraphs.push(
              { id: 'tl_kr_w', kind: 'line', x: -7.4, y: 0.05, z: 0, radius: 2.1, angle: 0, length: 13.0, progress: 0, danger: false },
              { id: 'tl_kr_e', kind: 'line', x: 7.4, y: 0.05, z: 0, radius: 2.1, angle: 0, length: 13.0, progress: 0, danger: false },
            );
          } else {
            b.pendingMode = 'circle';
            b.telegraphs.push({ id: 'tl_kr_pl', kind: 'circle', x: b.x, y: 0.05, z: b.z, radius: 4.8, progress: 0, danger: false });
          }
        } else {
          if (b.cycleIdx % 2 === 1) {
            b.pendingMode = 'laser';
            b.telegraphs.push({ id: 'tl_mv_laser', kind: 'laser', x: 0, y: 0.45, z: 0, radius: 1.25, angle: b.facing, length: 12.0, progress: 0, danger: false });
          } else {
            b.pendingMode = 'orbs';
            b.telegraphs.push({ id: 'tl_mv_orb', kind: 'circle', x: b.x, y: 0.1, z: b.z, radius: 3.4, progress: 0, danger: false });
          }
        }
      }
      return;
    }

    if (b.action === 'telegraph') {
      const p = b.phaseClock > 0 ? Math.min(1, 1 - b.actionTimer / b.phaseClock) : 1;
      for (const tl of b.telegraphs) tl.progress = p;
      if (b.actionTimer <= 0) {
        for (const tl of b.telegraphs) {
          tl.progress = 1;
          tl.danger = true;
        }
        if (b.pendingMode === 'laser') {
          b.action = 'laser';
          b.actionTimer = 2.2;
        } else if (b.pendingMode === 'roar') {
          b.action = 'roar';
          b.actionTimer = 0.7;
          this.resolveBossTelegraphHits(b);
        } else if (b.pendingMode === 'orbs') {
          b.action = 'slam';
          b.actionTimer = 0.7;
          for (const tgt of standing.slice(0, b.phase >= 2 ? 2 : 1)) {
            const dx = tgt.body.position.x - b.x;
            const dy = tgt.body.position.y + 0.4 - (b.y + 1.2);
            const dz = tgt.body.position.z - b.z;
            const d = Math.hypot(dx, dy, dz) || 1;
            this.projectiles.push({
              id: `proj_${++this.projectileSeq}`,
              kind: 'boss_orb',
              ownerId: '__boss__',
              x: b.x + (dx / d) * 1.4,
              y: b.y + 1.2,
              z: b.z + (dz / d) * 1.4,
              vx: (dx / d) * 11.5,
              vy: (dy / d) * 11.5,
              vz: (dz / d) * 11.5,
              rotY: 0,
              armed: true,
              armTimer: 0,
              life: 3.5,
            });
          }
        } else {
          b.action = 'slam';
          b.actionTimer = 0.7;
          this.resolveBossTelegraphHits(b);
        }
      }
      return;
    }

    if (b.action === 'laser') {
      const tl = b.telegraphs[0];
      if (tl && tl.kind === 'laser') {
        const ang = (tl.angle ?? 0) + dt * (b.phase === 3 ? 1.35 : 0.95);
        tl.angle = ang;
        const ux = Math.sin(ang);
        const uz = Math.cos(ang);
        for (const f of standing) {
          if (b.hitCooldowns.has(f.id) || f.body.position.y >= 1.35 || f.dodgeTimer > 0) continue;
          const dx = f.body.position.x - tl.x;
          const dz = f.body.position.z - tl.z;
          const along = dx * ux + dz * uz;
          const perp = Math.abs(-dx * uz + dz * ux);
          if (along >= 0.4 && along <= (tl.length ?? 12) && perp <= tl.radius) {
            b.hitCooldowns.set(f.id, 0.55);
            this.applyHitToTarget(null, f, 28, -uz * 10, 5.2, ux * 10, '⚡ LASER!', undefined, 1.35);
          }
        }
      }
      if (b.actionTimer <= 0) {
        b.telegraphs = [];
        b.action = 'idle';
        b.actionTimer = 1.6 / speedScale;
      }
      return;
    }

    if (b.actionTimer <= 0) {
      b.telegraphs = [];
      b.action = 'idle';
      b.actionTimer = 1.5 / speedScale;
    }
  }

  private resolveBossTelegraphHits(b: BossInternalState): void {
    const hitFighters = new Set<string>();
    for (let idx = 0; idx < b.telegraphs.length; idx++) {
      const tl = b.telegraphs[idx];
      this.emitEvent('explosion', tl.x, tl.y + 0.4, tl.z, {
        text: idx === 0 ? '💥 BOSS!' : undefined,
        intensity: 1.4,
      });
      for (const f of this.fighters) {
        if (!f.alive || f.action === 'downed' || f.dodgeTimer > 0 || f.invulnTimer > 0 || hitFighters.has(f.id)) continue;
        let hit = false;
        if (tl.kind === 'line') {
          hit = Math.abs(f.body.position.x - tl.x) <= tl.radius && Math.abs(f.body.position.z - tl.z) <= (tl.length ?? 12) * 0.5;
        } else {
          hit = Math.hypot(f.body.position.x - tl.x, f.body.position.z - tl.z) <= tl.radius;
        }
        if (hit) {
          hitFighters.add(f.id);
          const dx = f.body.position.x - tl.x;
          const dz = f.body.position.z - tl.z;
          const d = Math.hypot(dx, dz) || 1;
          this.applyHitToTarget(null, f, 34, (dx / d) * 12.5, 6.8, (dz / d) * 12.5, '💥 TRÙM ĐẬP!', undefined, 1.35);
        }
      }
    }
  }

  private updatePlazaState(_dt: number): void {
    if (this.currentMap !== 'plaza' || this.phase !== 'playing') return;
    const pads = this.arena.getPlazaPads?.();
    if (!pads || pads.length === 0) return;
    const counts: Record<string, number> = {};
    for (const pad of pads) {
      let c = 0;
      for (const f of this.fighters) {
        if (!f.alive) continue;
        if (Math.hypot(f.body.position.x - pad.x, f.body.position.z - pad.z) <= pad.radius) {
          c += 1;
        }
      }
      counts[pad.map] = c;
    }
    this.arena.setPlazaVoteCounts?.(counts);
  }

  private updateRaceProgress(): void {
    if ((this.activeRoundRules !== 'obstacle_race' && this.currentMap !== 'gauntlet') || this.phase !== 'playing') return;
    for (const f of this.fighters) {
      if (!f.alive) continue;
      const pz = f.body.position.z;
      const pct = Math.max(0, Math.min(99, Math.round(((32 - pz) / 64.5) * 100)));
      if (pct > f.raceProgress) f.raceProgress = pct;

      if (pz <= 19 && f.raceCheckpoint < 1) {
        f.raceCheckpoint = 1;
        f.lastSafePos = [0, 1.2, 19.5];
        this.emitEvent('raceCheckpoint', f.body.position.x, f.body.position.y + 0.8, pz, { actorId: f.id, text: '🚩 CHECKPOINT 1!' });
      } else if (pz <= 4 && f.raceCheckpoint < 2) {
        f.raceCheckpoint = 2;
        f.lastSafePos = [0, 1.2, 4.5];
        this.emitEvent('raceCheckpoint', f.body.position.x, f.body.position.y + 0.8, pz, { actorId: f.id, text: '🚩 CHECKPOINT 2!' });
      } else if (pz <= -7.2 && f.raceCheckpoint < 3) {
        f.raceCheckpoint = 3;
        f.lastSafePos = [0, 1.2, -4.0];
        this.emitEvent('raceCheckpoint', f.body.position.x, f.body.position.y + 0.8, pz, { actorId: f.id, text: '🚩 CẦU KÍNH!' });
      }

      if (pz <= -32.5 && f.body.position.y > -2.5) {
        const justFinished = f.raceProgress < 100;
        f.raceProgress = 100;
        if (justFinished) {
          this.emitEvent('raceFinish', f.body.position.x, f.body.position.y + 1.0, pz, {
            actorId: f.id,
            animal: f.animal,
            text: '🏁 VỀ ĐÍCH!',
            intensity: 1.55,
          });
        }
        if (this.activeRoundRules === 'obstacle_race') {
          this.awardFighterRoundWin(f);
          return;
        }
      }
    }
  }

  resetMatch(newConfig?: Partial<MatchConfig>): void {
    if (this.disposed) return;
    if (newConfig) {
      this.config = this.cloneConfig({
        ...this.config,
        ...newConfig,
        roster: newConfig.roster ?? this.config.roster,
      });
      this.customRules = this.resolveCustomRules();
      this.customMapDef = this.config.customMap ?? null;
      this.botDifficulty = this.sanitizeDifficulty(this.config.botDifficulty);
      this.soloMode = this.config.soloMode ?? 'classic';
      this.effectiveGameMode = this.resolveEffectiveGameMode();
    }
    this.startMapOffset = Math.floor(Math.random() * MAP_IDS.length);
    this.initRound(true);
  }

  startNextRound(): void {
    if (this.disposed) return;
    this.round += 1;
    this.initRound(false);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.ballContactArena) {
      this.world.removeContactMaterial(this.ballContactArena);
      this.ballContactArena = null;
    }
    if (this.ballContactFighter) {
      this.world.removeContactMaterial(this.ballContactFighter);
      this.ballContactFighter = null;
    }
    if (this.crateContactArena) {
      this.world.removeContactMaterial(this.crateContactArena);
      this.crateContactArena = null;
    }
    if (this.ballBody && this.ballBody.world) {
      this.world.removeBody(this.ballBody);
    }
    this.ballBody = null;
    if (this.arena) {
      this.arena.dispose();
    }
    for (const f of this.fighters) {
      if (f.body.world) this.world.removeBody(f.body);
    }
    for (const w of this.weapons) {
      if (w.body.world) this.world.removeBody(w.body);
    }
    for (const c of this.crates) {
      if (c.body.world) this.world.removeBody(c.body);
    }
    for (const cd of this.candies) {
      if (cd.body.world) this.world.removeBody(cd.body);
    }
    this.fighters = [];
    this.fighterMap.clear();
    this.spectators = [];
    this.spectatorMap.clear();
    this.bossState = null;
    this.weapons = [];
    this.crates = [];
    this.candies = [];
    this.mapProps = [];
    this.fogRadius = null;
    this.mapVote = null;
    this.projectiles = [];
    this.pendingEvents = [];
  }
}
