import type {
  AccessoryId,
  AccessoryLoadout,
  AnimalId,
  BallSnapshot,
  BossSnapshot,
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
  GameMode,
  GameSnapshot,
  HazardSnapshot,
  IceTileState,
  KothZoneSnapshot,
  MapId,
  MapPropSnapshot,
  MapVoteSnapshot,
  MatchAward,
  MatchPlayerStats,
  ProjectileSnapshot,
  SessionLeaderEntry,
  SkinId,
  TeamId,
  TitleId,
  TrailId,
  WeaponSnapshot,
  WeaponType,
} from './types';
import { PHYSICS } from './constants';

export interface WireFighterMeta {
  name: string;
  animal: AnimalId;
  color: string;
  isBot?: boolean;
  maxStamina?: number;
  maxHp?: number;
  maxKoTimer?: number;
  accessory?: AccessoryId;
  loadout?: AccessoryLoadout;
  skin?: SkinId;
  trail?: TrailId;
  title?: TitleId;
  onFireStreak?: boolean;
  isDummy?: boolean;
  team?: TeamId;
  personality?: BotPersonality;
}

export interface WireFighter {
  id: string;
  /** Static profile metadata attached only on full sync or when changed */
  m?: WireFighterMeta;
  x?: number;
  y?: number;
  z?: number;
  vx?: number;
  vy?: number;
  vz?: number;
  facing?: number;
  tiltX?: number;
  tiltZ?: number;
  spinY?: number;
  grounded?: boolean;
  stamina?: number;
  hp?: number;
  koTimer?: number;
  action?: FighterAction;
  actionTimer?: number;
  punchHand?: 'left' | 'right';
  moveVariant?: CombatMoveVariant;
  grabTargetId?: string | null;
  grabbedById?: string | null;
  weaponId?: string | null;
  weaponType?: WeaponType | null;
  powerTimer?: number;
  alive?: boolean;
  score?: number;
  emote?: EmoteType | null;
  emoteTimer?: number;
  invulnTimer?: number;
  lastInputSeq?: number;
  frozenTimer?: number;
  shockedTimer?: number;
  struggleProgress?: number;
  ledgeGrabbing?: boolean;
  chargeRatio?: number;
  guarding?: boolean;
  guardHp?: number;
  dodgeTimer?: number;
  comboCount?: number;
  sizeScale?: number;
  speechText?: string;
  stumbleTimer?: number;
  exhausted?: boolean;
  swimming?: boolean;
  chillProgress?: number;
  grabPart?: 'head' | 'body' | 'foot' | null;
  climbing?: boolean;
  anchoredPropId?: string | null;
  ultCharge?: number;
  ultActiveTimer?: number;
  downedTimer?: number;
  reviveProgress?: number;
  raceProgress?: number;
}

export interface WireWeapon {
  id: string;
  type: WeaponType;
  x?: number;
  y?: number;
  z?: number;
  vx?: number;
  vy?: number;
  vz?: number;
  rotY?: number;
  holderId?: string | null;
  fuseTimer?: number;
  maxFuse?: number;
  dropping?: boolean;
  dropTargetY?: number;
}

export interface WireSnapshot {
  /** Wire snapshot protocol version marker */
  _w: 1;
  /** Present and equal to 1 on full keyframes (join, round/map/phase transition, periodic P2P keyframe) */
  _f?: 1;
  phase?: 'playing' | 'round_end' | 'match_end';
  map?: MapId;
  round?: number;
  targetScore?: number;
  roundTimer?: number;
  phaseTimer?: number;
  winnerId?: string | null;
  winnerName?: string | null;
  fighters: WireFighter[];
  weapons?: WireWeapon[];
  hazard: HazardSnapshot | Record<string, unknown>;
  events?: GameEvent[];
  tick?: number;
  gameMode?: GameMode;
  cupRoundMode?: GameMode;
  teamScores?: { red: number; blue: number };
  projectiles?: ProjectileSnapshot[];
  ball?: BallSnapshot | null;
  koth?: KothZoneSnapshot | null;
  slowMoTimer?: number;
  awards?: MatchAward[];
  activeMutator?: { id: ChaosMutatorId; timeLeft: number; duration: number } | null;
  crates?: CrateSnapshot[];
  mapProps?: MapPropSnapshot[];
  podiumBrawlTimer?: number;
  photoSnapped?: boolean;
  fogRadius?: number | null;
  candies?: CandySnapshot[];
  mapVote?: MapVoteSnapshot | null;
  sessionLeaderboard?: SessionLeaderEntry[];
  matchStats?: Record<string, MatchPlayerStats>;
  customRules?: CustomMatchRules;
  isReplay?: boolean;
  replaySpeed?: number;
  replayFocusId?: string | null;
  boss?: BossSnapshot | null;
  destructibleTiles?: DestructibleTileSnapshot[] | null;
  customMap?: CustomMapDefinition | null;
  isPlaza?: boolean;
}

export interface WireSnapshotEncoderOptions {
  /** Emit a self-contained full keyframe every N frames (0 = only on transitions/markFullSync; recommended ~45 for unreliable P2P DataChannels). */
  keyframeInterval?: number;
}

const DEFAULT_LOADOUT: AccessoryLoadout = { head: 'none', eyes: 'none', back: 'none' };

function r2(n: number): number {
  return Math.round(n * 100) / 100 || 0;
}

function fighterMetaSignature(f: FighterSnapshot): string {
  const l = f.loadout;
  return `${f.name}|${f.animal}|${f.isBot ? 1 : 0}|${f.color}|${f.maxStamina}|${f.maxHp}|${f.maxKoTimer}|${f.accessory ?? 'none'}|${l ? `${l.head},${l.eyes},${l.back}` : ''}|${f.skin ?? 'classic'}|${f.trail ?? 'none'}|${f.title ?? 'none'}|${f.onFireStreak ? 1 : 0}|${f.isDummy ? 1 : 0}|${f.team ?? ''}|${f.personality ?? ''}`;
}

function encodeFighterMeta(f: FighterSnapshot): WireFighterMeta {
  const m: WireFighterMeta = {
    name: f.name,
    animal: f.animal,
    color: f.color,
  };
  if (f.isBot) m.isBot = true;
  if (f.maxStamina !== PHYSICS.MAX_STAMINA) m.maxStamina = f.maxStamina;
  if (f.maxHp !== PHYSICS.MAX_HP) m.maxHp = f.maxHp;
  if (f.maxKoTimer !== PHYSICS.KO_DURATION) m.maxKoTimer = f.maxKoTimer;
  if (f.accessory && f.accessory !== 'none') m.accessory = f.accessory;
  if (
    f.loadout &&
    (f.loadout.head !== 'none' || f.loadout.eyes !== 'none' || f.loadout.back !== 'none')
  ) {
    m.loadout = { head: f.loadout.head, eyes: f.loadout.eyes, back: f.loadout.back };
  }
  if (f.skin && f.skin !== 'classic') m.skin = f.skin;
  if (f.trail && f.trail !== 'none') m.trail = f.trail;
  if (f.title && f.title !== 'none') m.title = f.title;
  if (f.onFireStreak) m.onFireStreak = true;
  if (f.isDummy) m.isDummy = true;
  if (f.team) m.team = f.team;
  if (f.personality) m.personality = f.personality;
  return m;
}

function encodeFighter(f: FighterSnapshot, meta: WireFighterMeta | undefined): WireFighter {
  const wf: WireFighter = { id: f.id };
  if (meta) wf.m = meta;

  const x = r2(f.x);
  const y = r2(f.y);
  const z = r2(f.z);
  if (x !== 0) wf.x = x;
  if (y !== 0) wf.y = y;
  if (z !== 0) wf.z = z;

  const vx = r2(f.vx);
  const vy = r2(f.vy);
  const vz = r2(f.vz);
  if (vx !== 0) wf.vx = vx;
  if (vy !== 0) wf.vy = vy;
  if (vz !== 0) wf.vz = vz;

  const facing = r2(f.facing);
  if (facing !== 0) wf.facing = facing;
  const tiltX = r2(f.tiltX);
  if (tiltX !== 0) wf.tiltX = tiltX;
  const tiltZ = r2(f.tiltZ);
  if (tiltZ !== 0) wf.tiltZ = tiltZ;
  const spinY = r2(f.spinY);
  if (spinY !== 0) wf.spinY = spinY;

  if (!f.grounded) wf.grounded = false;
  const stamina = r2(f.stamina);
  if (stamina !== f.maxStamina) wf.stamina = stamina;
  const hp = r2(f.hp);
  if (hp !== f.maxHp) wf.hp = hp;
  const koTimer = r2(f.koTimer);
  if (koTimer !== 0) wf.koTimer = koTimer;

  if (f.action !== 'idle') wf.action = f.action;
  const actionTimer = r2(f.actionTimer);
  if (actionTimer !== 0) wf.actionTimer = actionTimer;
  if (f.punchHand !== 'left') wf.punchHand = f.punchHand;
  if (f.moveVariant) wf.moveVariant = f.moveVariant;

  if (f.grabTargetId !== null) wf.grabTargetId = f.grabTargetId;
  if (f.grabbedById !== null) wf.grabbedById = f.grabbedById;
  if (f.weaponId !== null) wf.weaponId = f.weaponId;
  if (f.weaponType !== null) wf.weaponType = f.weaponType;

  const powerTimer = r2(f.powerTimer);
  if (powerTimer !== 0) wf.powerTimer = powerTimer;
  if (!f.alive) wf.alive = false;
  if (f.score !== 0) wf.score = f.score;
  if (f.emote !== null) wf.emote = f.emote;
  const emoteTimer = r2(f.emoteTimer);
  if (emoteTimer !== 0) wf.emoteTimer = emoteTimer;
  const invulnTimer = r2(f.invulnTimer);
  if (invulnTimer !== 0) wf.invulnTimer = invulnTimer;

  if (f.lastInputSeq) wf.lastInputSeq = f.lastInputSeq;
  if (f.frozenTimer) {
    const v = r2(f.frozenTimer);
    if (v !== 0) wf.frozenTimer = v;
  }
  if (f.shockedTimer) {
    const v = r2(f.shockedTimer);
    if (v !== 0) wf.shockedTimer = v;
  }
  if (f.struggleProgress) {
    const v = r2(f.struggleProgress);
    if (v !== 0) wf.struggleProgress = v;
  }
  if (f.ledgeGrabbing) wf.ledgeGrabbing = true;
  if (f.chargeRatio) {
    const v = r2(f.chargeRatio);
    if (v !== 0) wf.chargeRatio = v;
  }
  if (f.guarding) wf.guarding = true;
  if (f.guardHp !== undefined) {
    const v = r2(f.guardHp);
    if (v !== 100) wf.guardHp = v;
  }
  if (f.dodgeTimer) {
    const v = r2(f.dodgeTimer);
    if (v !== 0) wf.dodgeTimer = v;
  }
  if (f.comboCount) wf.comboCount = f.comboCount;
  if (f.sizeScale !== undefined) {
    const v = r2(f.sizeScale);
    if (v !== 1) wf.sizeScale = v;
  }
  if (f.speechText) wf.speechText = f.speechText;
  if (f.stumbleTimer) {
    const v = r2(f.stumbleTimer);
    if (v !== 0) wf.stumbleTimer = v;
  }
  if (f.exhausted) wf.exhausted = true;
  if (f.swimming) wf.swimming = true;
  if (f.chillProgress) {
    const v = r2(f.chillProgress);
    if (v !== 0) wf.chillProgress = v;
  }
  if (f.grabPart) wf.grabPart = f.grabPart;
  if (f.climbing) wf.climbing = true;
  if (f.anchoredPropId) wf.anchoredPropId = f.anchoredPropId;
  if (f.ultCharge) {
    const v = r2(f.ultCharge);
    if (v !== 0) wf.ultCharge = v;
  }
  if (f.ultActiveTimer) {
    const v = r2(f.ultActiveTimer);
    if (v !== 0) wf.ultActiveTimer = v;
  }
  if (f.downedTimer) {
    const v = r2(f.downedTimer);
    if (v !== 0) wf.downedTimer = v;
  }
  if (f.reviveProgress) {
    const v = r2(f.reviveProgress);
    if (v !== 0) wf.reviveProgress = v;
  }
  if (f.raceProgress !== undefined) {
    wf.raceProgress = r2(f.raceProgress);
  }

  return wf;
}

function encodeWeapon(w: WeaponSnapshot): WireWeapon {
  const ww: WireWeapon = { id: w.id, type: w.type };
  const x = r2(w.x);
  const y = r2(w.y);
  const z = r2(w.z);
  if (x !== 0) ww.x = x;
  if (y !== 0) ww.y = y;
  if (z !== 0) ww.z = z;
  const vx = r2(w.vx);
  const vy = r2(w.vy);
  const vz = r2(w.vz);
  if (vx !== 0) ww.vx = vx;
  if (vy !== 0) ww.vy = vy;
  if (vz !== 0) ww.vz = vz;
  const rotY = r2(w.rotY);
  if (rotY !== 0) ww.rotY = rotY;
  if (w.holderId !== null) ww.holderId = w.holderId;
  const fuseTimer = r2(w.fuseTimer);
  if (fuseTimer !== 0) ww.fuseTimer = fuseTimer;
  const maxFuse = r2(w.maxFuse);
  if (maxFuse !== 0) ww.maxFuse = maxFuse;
  if (w.dropping) ww.dropping = true;
  const dropTargetY = r2(w.dropTargetY);
  if (dropTargetY !== 0) ww.dropTargetY = dropTargetY;
  return ww;
}

function decodeWeapon(ww: WireWeapon): WeaponSnapshot {
  return {
    id: ww.id,
    type: ww.type,
    x: ww.x ?? 0,
    y: ww.y ?? 0,
    z: ww.z ?? 0,
    vx: ww.vx ?? 0,
    vy: ww.vy ?? 0,
    vz: ww.vz ?? 0,
    rotY: ww.rotY ?? 0,
    holderId: ww.holderId ?? null,
    fuseTimer: ww.fuseTimer ?? 0,
    maxFuse: ww.maxFuse ?? 0,
    dropping: Boolean(ww.dropping),
    dropTargetY: ww.dropTargetY ?? 0,
  };
}

function mapPropsSignature(props: MapPropSnapshot[] | undefined): string {
  if (!props || props.length === 0) return '';
  let sig = `${props.length}`;
  for (let i = 0; i < props.length; i++) {
    const p = props[i];
    sig += `|${p.id},${r2(p.cooldown)},${p.activeTimer ? r2(p.activeTimer) : 0}`;
  }
  return sig;
}

function destructibleTilesSignature(tiles: DestructibleTileSnapshot[] | undefined): string {
  if (!tiles || tiles.length === 0) return '';
  let sig = `${tiles.length}`;
  for (let i = 0; i < tiles.length; i++) {
    const t = tiles[i];
    sig += `|${t.broken ? 1 : 0},${r2(t.hp)}`;
  }
  return sig;
}

function matchStatsSignature(stats: Record<string, MatchPlayerStats> | undefined): string {
  if (!stats) return '';
  let sig = '';
  for (const id of Object.keys(stats)) {
    const s = stats[id];
    sig += `${id}:${s.kos},${s.falls},${s.parries},${s.selfBonks},${s.shovelElims},${s.blackholeSurvived},${s.candyScored},${s.usedWeapon ? 1 : 0},${s.cratesBroken ?? 0},${s.bossDefeated ? 1 : 0},${s.maxCombo ?? 0},${s.freezes ?? 0},${s.ultsUsed ?? 0}|`;
  }
  return sig;
}

function leaderboardSignature(lb: SessionLeaderEntry[] | undefined): string {
  if (!lb || lb.length === 0) return '';
  let sig = '';
  for (let i = 0; i < lb.length; i++) {
    const e = lb[i];
    sig += `${e.playerId}:${e.animal}:${e.wins},${e.kos},${e.selfBonks},${e.points},${e.winStreak}|`;
  }
  return sig;
}

function icebergTilesSignature(tiles: IceTileState[]): string {
  let sig = `${tiles.length}`;
  for (let i = 0; i < tiles.length; i++) {
    const t = tiles[i];
    sig += `|${t.state},${r2(t.sinkY)}`;
  }
  return sig;
}

function plazaPadsSignature(
  pads: Array<{ map: MapId; count: number; x: number; z: number }>,
): string {
  let sig = `${pads.length}`;
  for (let i = 0; i < pads.length; i++) {
    sig += `|${pads[i].map}:${pads[i].count}`;
  }
  return sig;
}

export function isWireSnapshot(raw: unknown): raw is WireSnapshot {
  return Boolean(raw && typeof raw === 'object' && (raw as WireSnapshot)._w === 1);
}

export class WireSnapshotEncoder {
  private readonly keyframeInterval: number;
  private framesSinceFull = 0;
  private pendingFullSync = true;
  private lastMap: MapId | null = null;
  private lastRound = -1;
  private lastPhase: GameSnapshot['phase'] | null = null;
  private lastTargetScore = -1;
  private lastGameMode: GameMode | undefined = undefined;
  private lastCupRoundMode: GameMode | undefined = undefined;
  private lastIsPlaza: boolean | undefined = undefined;
  private fighterMetaSig = new Map<string, string>();
  private lastMapPropsSig = '';
  private lastTilesSig = '';
  private lastMatchStatsSig = '';
  private lastLeaderboardSig = '';
  private lastTeamScoresSig = '';
  private lastIcebergTilesSig = '';
  private lastPlazaPadsSig = '';

  constructor(options?: WireSnapshotEncoderOptions) {
    this.keyframeInterval = Math.max(0, Math.floor(options?.keyframeInterval ?? 0));
  }

  markFullSync(): void {
    this.pendingFullSync = true;
  }

  reset(): void {
    this.framesSinceFull = 0;
    this.pendingFullSync = true;
    this.lastMap = null;
    this.lastRound = -1;
    this.lastPhase = null;
    this.lastTargetScore = -1;
    this.lastGameMode = undefined;
    this.lastCupRoundMode = undefined;
    this.lastIsPlaza = undefined;
    this.fighterMetaSig.clear();
    this.lastMapPropsSig = '';
    this.lastTilesSig = '';
    this.lastMatchStatsSig = '';
    this.lastLeaderboardSig = '';
    this.lastTeamScoresSig = '';
    this.lastIcebergTilesSig = '';
    this.lastPlazaPadsSig = '';
  }

  encode(s: GameSnapshot, forceFull = false): WireSnapshot {
    const structuralChange =
      this.pendingFullSync ||
      forceFull ||
      s.map !== this.lastMap ||
      s.round !== this.lastRound ||
      s.phase !== this.lastPhase ||
      s.isPlaza !== this.lastIsPlaza ||
      (this.keyframeInterval > 0 && this.framesSinceFull >= this.keyframeInterval);

    const isFull = structuralChange;
    if (isFull) {
      this.pendingFullSync = false;
      this.framesSinceFull = 0;
      this.fighterMetaSig.clear();
      this.lastMapPropsSig = '';
      this.lastTilesSig = '';
      this.lastMatchStatsSig = '';
      this.lastLeaderboardSig = '';
      this.lastTeamScoresSig = '';
      this.lastIcebergTilesSig = '';
      this.lastPlazaPadsSig = '';
    } else {
      this.framesSinceFull += 1;
    }

    // Encode fighters (attach static meta only on full sync or change)
    const activeIds = new Set<string>();
    const wireFighters: WireFighter[] = new Array(s.fighters.length);
    for (let i = 0; i < s.fighters.length; i++) {
      const f = s.fighters[i];
      activeIds.add(f.id);
      const sig = fighterMetaSignature(f);
      let meta: WireFighterMeta | undefined;
      if (isFull || this.fighterMetaSig.get(f.id) !== sig) {
        meta = encodeFighterMeta(f);
        this.fighterMetaSig.set(f.id, sig);
      }
      wireFighters[i] = encodeFighter(f, meta);
    }
    if (this.fighterMetaSig.size > activeIds.size) {
      for (const id of this.fighterMetaSig.keys()) {
        if (!activeIds.has(id)) this.fighterMetaSig.delete(id);
      }
    }

    const out: WireSnapshot = {
      _w: 1,
      fighters: wireFighters,
      hazard: this.encodeHazard(s.hazard, isFull),
    };

    if (isFull) {
      out._f = 1;
    }
    if (s.phase !== 'playing') out.phase = s.phase;

    if (isFull || s.map !== this.lastMap) {
      out.map = s.map;
      this.lastMap = s.map;
    }
    if (isFull || s.round !== this.lastRound) {
      out.round = s.round;
      this.lastRound = s.round;
    }
    if (isFull || s.targetScore !== this.lastTargetScore) {
      out.targetScore = s.targetScore;
      this.lastTargetScore = s.targetScore;
    }
    this.lastPhase = s.phase;

    if (isFull || s.gameMode !== this.lastGameMode) {
      if (s.gameMode !== undefined) out.gameMode = s.gameMode;
      this.lastGameMode = s.gameMode;
    }
    if (isFull || s.cupRoundMode !== this.lastCupRoundMode) {
      if (s.cupRoundMode !== undefined) out.cupRoundMode = s.cupRoundMode;
      this.lastCupRoundMode = s.cupRoundMode;
    }
    if (isFull || s.isPlaza !== this.lastIsPlaza) {
      if (s.isPlaza) out.isPlaza = true;
      this.lastIsPlaza = s.isPlaza;
    }

    const roundTimer = r2(s.roundTimer);
    if (roundTimer !== 0) out.roundTimer = roundTimer;
    const phaseTimer = r2(s.phaseTimer);
    if (phaseTimer !== 0) out.phaseTimer = phaseTimer;
    if (s.winnerId !== null) out.winnerId = s.winnerId;
    if (s.winnerName !== null) out.winnerName = s.winnerName;
    if (s.tick !== undefined) out.tick = s.tick;

    if (s.slowMoTimer) {
      const sm = r2(s.slowMoTimer);
      if (sm !== 0) out.slowMoTimer = sm;
    }
    if (s.podiumBrawlTimer !== undefined) {
      const pb = r2(s.podiumBrawlTimer);
      if (pb !== 0) out.podiumBrawlTimer = pb;
    }
    if (s.photoSnapped) out.photoSnapped = true;
    if (s.fogRadius !== undefined && s.fogRadius !== null) {
      out.fogRadius = r2(s.fogRadius);
    }
    if (s.activeMutator) {
      out.activeMutator = {
        id: s.activeMutator.id,
        timeLeft: r2(s.activeMutator.timeLeft),
        duration: s.activeMutator.duration,
      };
    }

    if (s.weapons.length > 0) {
      out.weapons = s.weapons.map(encodeWeapon);
    }

    if (s.projectiles && s.projectiles.length > 0) {
      out.projectiles = s.projectiles.map((p) => {
        const wp: ProjectileSnapshot = {
          id: p.id,
          kind: p.kind,
          ownerId: p.ownerId,
          x: r2(p.x),
          y: r2(p.y),
          z: r2(p.z),
          vx: r2(p.vx),
          vy: r2(p.vy),
          vz: r2(p.vz),
          rotY: r2(p.rotY),
        };
        if (p.armed !== undefined) wp.armed = p.armed;
        if (p.attachedToId !== undefined) wp.attachedToId = p.attachedToId;
        if (p.fuseTimer !== undefined) wp.fuseTimer = r2(p.fuseTimer);
        return wp;
      });
    }

    if (s.crates && s.crates.length > 0) {
      out.crates = s.crates.map((c) => {
        const wc: CrateSnapshot = {
          id: c.id,
          kind: c.kind,
          x: r2(c.x),
          y: r2(c.y),
          z: r2(c.z),
          vx: r2(c.vx),
          vy: r2(c.vy),
          vz: r2(c.vz),
          hp: r2(c.hp),
          maxHp: c.maxHp,
          yaw: r2(c.yaw),
        };
        if (c.grabbedBy !== undefined) wc.grabbedBy = c.grabbedBy;
        return wc;
      });
    }

    if (s.candies && s.candies.length > 0) {
      out.candies = s.candies.map((cd) => ({
        id: cd.id,
        kind: cd.kind,
        x: r2(cd.x),
        y: r2(cd.y),
        z: r2(cd.z),
        vx: r2(cd.vx),
        vy: r2(cd.vy),
        vz: r2(cd.vz),
        yaw: r2(cd.yaw),
        points: cd.points,
        carrierIds: cd.carrierIds,
      }));
    }

    if (s.ball) {
      out.ball = {
        x: r2(s.ball.x),
        y: r2(s.ball.y),
        z: r2(s.ball.z),
        vx: r2(s.ball.vx),
        vy: r2(s.ball.vy),
        vz: r2(s.ball.vz),
        radius: r2(s.ball.radius),
        spinX: r2(s.ball.spinX),
        spinZ: r2(s.ball.spinZ),
        lastTouchId: s.ball.lastTouchId,
        kind: s.ball.kind,
      };
    }

    if (s.koth) {
      const progressByKey: Record<string, number> = {};
      for (const [k, v] of Object.entries(s.koth.progressByKey)) {
        progressByKey[k] = r2(v);
      }
      out.koth = {
        x: r2(s.koth.x),
        y: r2(s.koth.y),
        z: r2(s.koth.z),
        radius: r2(s.koth.radius),
        ownerId: s.koth.ownerId,
        ownerTeam: s.koth.ownerTeam,
        contested: s.koth.contested,
        progressByKey,
      };
    }

    if (s.boss) {
      out.boss = {
        id: s.boss.id,
        name: s.boss.name,
        x: r2(s.boss.x),
        y: r2(s.boss.y),
        z: r2(s.boss.z),
        facing: r2(s.boss.facing),
        hp: r2(s.boss.hp),
        maxHp: r2(s.boss.maxHp),
        phase: s.boss.phase,
        action: s.boss.action,
        actionTimer: r2(s.boss.actionTimer),
        stunnedTimer: r2(s.boss.stunnedTimer),
        telegraphs: s.boss.telegraphs.map((t) => ({
          id: t.id,
          kind: t.kind,
          x: r2(t.x),
          y: r2(t.y),
          z: r2(t.z),
          radius: r2(t.radius),
          angle: t.angle !== undefined ? r2(t.angle) : undefined,
          length: t.length !== undefined ? r2(t.length) : undefined,
          progress: r2(t.progress),
          danger: t.danger,
        })),
      };
    }

    if (s.events.length > 0) {
      out.events = s.events.map((e) => {
        const we: GameEvent = {
          id: e.id,
          type: e.type,
          x: r2(e.x),
          y: r2(e.y),
          z: r2(e.z),
        };
        if (e.actorId !== undefined) we.actorId = e.actorId;
        if (e.targetId !== undefined) we.targetId = e.targetId;
        if (e.weaponType !== undefined) we.weaponType = e.weaponType;
        if (e.animal !== undefined) we.animal = e.animal;
        if (e.moveVariant !== undefined) we.moveVariant = e.moveVariant;
        if (e.text !== undefined) we.text = e.text;
        if (e.intensity !== undefined) we.intensity = r2(e.intensity);
        return we;
      });
    }

    // Dirty-tracked rarely-changing tables
    if (s.teamScores) {
      const tsSig = `${s.teamScores.red},${s.teamScores.blue}`;
      if (isFull || tsSig !== this.lastTeamScoresSig) {
        out.teamScores = { red: s.teamScores.red, blue: s.teamScores.blue };
        this.lastTeamScoresSig = tsSig;
      }
    }

    const propsSig = mapPropsSignature(s.mapProps);
    if (isFull || propsSig !== this.lastMapPropsSig) {
      if (s.mapProps && s.mapProps.length > 0) {
        out.mapProps = s.mapProps.map((mp) => {
          const wmp: MapPropSnapshot = {
            id: mp.id,
            kind: mp.kind,
            x: r2(mp.x),
            y: r2(mp.y),
            z: r2(mp.z),
            rotY: r2(mp.rotY),
            cooldown: r2(mp.cooldown),
          };
          if (mp.activeTimer !== undefined && r2(mp.activeTimer) !== 0) {
            wmp.activeTimer = r2(mp.activeTimer);
          }
          return wmp;
        });
      }
      this.lastMapPropsSig = propsSig;
    }

    const tilesSig = destructibleTilesSignature(s.destructibleTiles);
    if (isFull || tilesSig !== this.lastTilesSig) {
      if (s.destructibleTiles && s.destructibleTiles.length > 0) {
        out.destructibleTiles = s.destructibleTiles.map((dt) => {
          const wdt: DestructibleTileSnapshot = {
            id: dt.id,
            floor: dt.floor,
            x: r2(dt.x),
            y: r2(dt.y),
            z: r2(dt.z),
            wx: r2(dt.wx),
            wz: r2(dt.wz),
            hp: r2(dt.hp),
            maxHp: r2(dt.maxHp),
            broken: dt.broken,
          };
          if (dt.glass) wdt.glass = true;
          return wdt;
        });
      }
      this.lastTilesSig = tilesSig;
    }

    if (s.matchStats) {
      const statsSig = matchStatsSignature(s.matchStats);
      if (isFull || s.phase !== 'playing' || statsSig !== this.lastMatchStatsSig) {
        out.matchStats = s.matchStats;
        this.lastMatchStatsSig = statsSig;
      }
    }

    if (s.sessionLeaderboard && s.sessionLeaderboard.length > 0) {
      const lbSig = leaderboardSignature(s.sessionLeaderboard);
      if (isFull || s.phase !== 'playing' || lbSig !== this.lastLeaderboardSig) {
        out.sessionLeaderboard = s.sessionLeaderboard;
        this.lastLeaderboardSig = lbSig;
      }
    }

    if (isFull && s.customRules) {
      out.customRules = s.customRules;
    }
    if (isFull && s.customMap) {
      out.customMap = s.customMap;
    }

    if (s.awards && s.awards.length > 0) {
      out.awards = s.awards;
    }
    if (s.mapVote) {
      out.mapVote = {
        options: s.mapVote.options,
        votesByPlayerId: s.mapVote.votesByPlayerId,
        countdown: r2(s.mapVote.countdown),
        winnerMap: s.mapVote.winnerMap,
      };
    }

    if (s.isReplay) out.isReplay = true;
    if (s.replaySpeed !== undefined) out.replaySpeed = r2(s.replaySpeed);
    if (s.replayFocusId !== undefined) out.replayFocusId = s.replayFocusId;

    return out;
  }

  private encodeHazard(h: HazardSnapshot, isFull: boolean): HazardSnapshot | Record<string, unknown> {
    if (h.map === 'submarine') {
      return {
        map: 'submarine',
        waterLevel: r2(h.waterLevel),
        rising: h.rising,
        warning: h.warning,
      };
    }
    if (h.map === 'iceberg') {
      const sig = icebergTilesSignature(h.tiles);
      if (isFull || sig !== this.lastIcebergTilesSig) {
        this.lastIcebergTilesSig = sig;
        return {
          map: 'iceberg',
          tiles: h.tiles.map((t) => ({
            id: t.id,
            x: r2(t.x),
            z: r2(t.z),
            state: t.state,
            sinkY: r2(t.sinkY),
          })),
          warning: h.warning,
        };
      }
      return {
        map: 'iceberg',
        warning: h.warning,
      };
    }
    if (h.map === 'train') {
      return {
        map: 'train',
        speed: r2(h.speed),
        swayX: r2(h.swayX),
        tunnelX: r2(h.tunnelX),
        tunnelActive: h.tunnelActive,
        warning: h.warning,
      };
    }
    if (h.map === 'volcano') {
      return {
        map: 'volcano',
        lavaLevel: r2(h.lavaLevel),
        geysers: h.geysers.map((g) => ({
          id: g.id,
          x: r2(g.x),
          z: r2(g.z),
          state: g.state,
          timer: r2(g.timer),
        })),
        warning: h.warning,
      };
    }
    if (h.map === 'stadium') {
      return {
        map: 'stadium',
        lastGoalTeam: h.lastGoalTeam,
        goalFlashTimer: r2(h.goalFlashTimer),
        warning: h.warning,
      };
    }
    if (h.map === 'hotpot') {
      return {
        map: 'hotpot',
        time: r2(h.time),
        boilSide: h.boilSide,
        steamIntensity: r2(h.steamIntensity),
        warning: h.warning,
      };
    }
    if (h.map === 'pirate') {
      return {
        map: 'pirate',
        time: r2(h.time),
        waveRoll: r2(h.waveRoll),
        cannonCooldown: r2(h.cannonCooldown),
        warning: h.warning,
      };
    }
    if (h.map === 'blackhole') {
      return {
        map: 'blackhole',
        time: r2(h.time),
        phase: h.phase,
        pullStrength: r2(h.pullStrength),
        timeToNext: r2(h.timeToNext),
        warning: h.warning,
      };
    }
    if (h.map === 'candy_factory') {
      return {
        map: 'candy_factory',
        time: r2(h.time),
        beltOffset: r2(h.beltOffset),
        beltDir: h.beltDir,
        warning: h.warning,
      };
    }
    if (h.map === 'ice_rink') {
      return {
        map: 'ice_rink',
        time: r2(h.time),
        lastGoalTeam: h.lastGoalTeam,
        goalFlashTimer: r2(h.goalFlashTimer),
        warning: h.warning,
      };
    }
    if (h.map === 'gauntlet') {
      return {
        map: 'gauntlet',
        time: r2(h.time),
        sweeperAngle1: r2(h.sweeperAngle1),
        sweeperAngle2: r2(h.sweeperAngle2),
        hammerAngle1: r2(h.hammerAngle1),
        hammerAngle2: r2(h.hammerAngle2),
        beltOffset: r2(h.beltOffset),
        warning: h.warning,
      };
    }
    if (h.map === 'sky_tower') {
      return {
        map: 'sky_tower',
        time: r2(h.time),
        remainingFloor3: h.remainingFloor3,
        remainingFloor2: h.remainingFloor2,
        remainingFloor1: h.remainingFloor1,
        warning: h.warning,
      };
    }
    if (h.map === 'plaza') {
      const sig = plazaPadsSignature(h.padVotes);
      if (isFull || sig !== this.lastPlazaPadsSig) {
        this.lastPlazaPadsSig = sig;
        return {
          map: 'plaza',
          time: r2(h.time),
          padVotes: h.padVotes.map((pv) => ({
            map: pv.map,
            count: pv.count,
            x: r2(pv.x),
            z: r2(pv.z),
          })),
          gachaTriggeredBy: h.gachaTriggeredBy,
          warning: h.warning,
        };
      }
      return {
        map: 'plaza',
        time: r2(h.time),
        gachaTriggeredBy: h.gachaTriggeredBy,
        warning: h.warning,
      };
    }
    if (h.map === 'custom') {
      return {
        map: 'custom',
        time: r2(h.time),
        theme: h.theme,
        name: h.name,
        warning: h.warning,
      };
    }
    if (h.map === 'north_pole') {
      return {
        map: 'north_pole',
        time: r2(h.time),
        beltOffset: r2(h.beltOffset),
        beltDir: h.beltDir,
        sleighActive: h.sleighActive,
        sleighX: r2(h.sleighX),
        sleighZ: r2(h.sleighZ),
        hearthRadius: r2(h.hearthRadius),
        blizzardActive: h.blizzardActive,
        warning: h.warning,
      };
    }
    if (h.map === 'studio') {
      return {
        map: 'studio',
        time: r2(h.time),
        spotlightAngle: r2(h.spotlightAngle),
        phase: h.phase,
        flashPulse: r2(h.flashPulse),
        warning: h.warning,
      };
    }
    return {
      map: 'skywing',
      windX: r2(h.windX),
      windZ: r2(h.windZ),
      windStrength: r2(h.windStrength),
      planeTiltZ: r2(h.planeTiltZ),
      warning: h.warning,
    };
  }
}

export class WireSnapshotDecoder {
  private cachedMap: MapId = 'stadium';
  private cachedRound = 1;
  private cachedTargetScore: number = PHYSICS.DEFAULT_TARGET_SCORE;
  private cachedGameMode: GameMode | undefined = undefined;
  private cachedCupRoundMode: GameMode | undefined = undefined;
  private cachedIsPlaza: boolean | undefined = undefined;
  private fighterMetaCache = new Map<string, WireFighterMeta>();
  private cachedMapProps: MapPropSnapshot[] = [];
  private cachedDestructibleTiles: DestructibleTileSnapshot[] | undefined = undefined;
  private cachedMatchStats: Record<string, MatchPlayerStats> | undefined = undefined;
  private cachedLeaderboard: SessionLeaderEntry[] | undefined = undefined;
  private cachedCustomRules: CustomMatchRules | undefined = undefined;
  private cachedCustomMap: CustomMapDefinition | null | undefined = undefined;
  private cachedTeamScores: { red: number; blue: number } | undefined = undefined;
  private cachedIcebergTiles: IceTileState[] = [];
  private cachedPlazaPads: Array<{ map: MapId; count: number; x: number; z: number }> = [];

  reset(): void {
    this.cachedMap = 'stadium';
    this.cachedRound = 1;
    this.cachedTargetScore = PHYSICS.DEFAULT_TARGET_SCORE;
    this.cachedGameMode = undefined;
    this.cachedCupRoundMode = undefined;
    this.cachedIsPlaza = undefined;
    this.fighterMetaCache.clear();
    this.cachedMapProps = [];
    this.cachedDestructibleTiles = undefined;
    this.cachedMatchStats = undefined;
    this.cachedLeaderboard = undefined;
    this.cachedCustomRules = undefined;
    this.cachedCustomMap = undefined;
    this.cachedTeamScores = undefined;
    this.cachedIcebergTiles = [];
    this.cachedPlazaPads = [];
  }

  decode(raw: WireSnapshot | GameSnapshot): GameSnapshot {
    if (!isWireSnapshot(raw)) {
      return raw as GameSnapshot;
    }

    const isFull = raw._f === 1;
    if (isFull) {
      this.cachedMapProps = [];
      this.cachedDestructibleTiles = undefined;
      this.cachedTeamScores = undefined;
      this.cachedCustomMap = undefined;
      this.cachedIcebergTiles = [];
      this.cachedPlazaPads = [];
      this.cachedGameMode = undefined;
      this.cachedCupRoundMode = undefined;
      this.cachedIsPlaza = undefined;
    }

    if (raw.map !== undefined) this.cachedMap = raw.map;
    if (raw.round !== undefined) this.cachedRound = raw.round;
    if (raw.targetScore !== undefined) this.cachedTargetScore = raw.targetScore;
    if (raw.gameMode !== undefined) this.cachedGameMode = raw.gameMode;
    if (raw.cupRoundMode !== undefined) this.cachedCupRoundMode = raw.cupRoundMode;
    if (raw.isPlaza !== undefined) this.cachedIsPlaza = raw.isPlaza;
    if (raw.customRules !== undefined) this.cachedCustomRules = raw.customRules;
    if (raw.customMap !== undefined) this.cachedCustomMap = raw.customMap;
    if (raw.teamScores !== undefined) this.cachedTeamScores = raw.teamScores;
    if (raw.mapProps !== undefined) this.cachedMapProps = raw.mapProps;
    if (raw.destructibleTiles !== undefined) {
      this.cachedDestructibleTiles = raw.destructibleTiles ?? undefined;
    }
    if (raw.matchStats !== undefined) this.cachedMatchStats = raw.matchStats;
    if (raw.sessionLeaderboard !== undefined) this.cachedLeaderboard = raw.sessionLeaderboard;

    const phase = raw.phase ?? 'playing';
    const fighters: FighterSnapshot[] = new Array(raw.fighters.length);
    for (let i = 0; i < raw.fighters.length; i++) {
      const wf = raw.fighters[i];
      if (wf.m) {
        this.fighterMetaCache.set(wf.id, wf.m);
      }
      const meta = this.fighterMetaCache.get(wf.id);
      const maxHp = meta?.maxHp ?? PHYSICS.MAX_HP;
      const maxStamina = meta?.maxStamina ?? PHYSICS.MAX_STAMINA;
      const maxKoTimer = meta?.maxKoTimer ?? PHYSICS.KO_DURATION;
      const loadout = meta?.loadout
        ? { head: meta.loadout.head, eyes: meta.loadout.eyes, back: meta.loadout.back }
        : { ...DEFAULT_LOADOUT };

      const f: FighterSnapshot = {
        id: wf.id,
        name: meta?.name ?? wf.id,
        animal: meta?.animal ?? 'corgi',
        isBot: Boolean(meta?.isBot),
        color: meta?.color ?? '#ff595e',
        x: wf.x ?? 0,
        y: wf.y ?? 0,
        z: wf.z ?? 0,
        vx: wf.vx ?? 0,
        vy: wf.vy ?? 0,
        vz: wf.vz ?? 0,
        facing: wf.facing ?? 0,
        tiltX: wf.tiltX ?? 0,
        tiltZ: wf.tiltZ ?? 0,
        spinY: wf.spinY ?? 0,
        grounded: wf.grounded ?? true,
        stamina: wf.stamina ?? maxStamina,
        maxStamina,
        hp: wf.hp ?? maxHp,
        maxHp,
        koTimer: wf.koTimer ?? 0,
        maxKoTimer,
        action: wf.action ?? 'idle',
        actionTimer: wf.actionTimer ?? 0,
        punchHand: wf.punchHand ?? 'left',
        moveVariant: wf.moveVariant ?? 0,
        grabTargetId: wf.grabTargetId ?? null,
        grabbedById: wf.grabbedById ?? null,
        weaponId: wf.weaponId ?? null,
        weaponType: wf.weaponType ?? null,
        powerTimer: wf.powerTimer ?? 0,
        alive: wf.alive ?? true,
        score: wf.score ?? 0,
        emote: wf.emote ?? null,
        emoteTimer: wf.emoteTimer ?? 0,
        invulnTimer: wf.invulnTimer ?? 0,
        accessory: meta?.accessory ?? 'none',
        loadout,
        skin: meta?.skin ?? 'classic',
        trail: meta?.trail ?? 'none',
        title: meta?.title ?? 'none',
        onFireStreak: Boolean(meta?.onFireStreak),
        isDummy: Boolean(meta?.isDummy),
        team: meta?.team,
        personality: meta?.personality,
        lastInputSeq: wf.lastInputSeq ?? 0,
        frozenTimer: wf.frozenTimer ?? 0,
        shockedTimer: wf.shockedTimer ?? 0,
        struggleProgress: wf.struggleProgress ?? 0,
        ledgeGrabbing: Boolean(wf.ledgeGrabbing),
        chargeRatio: wf.chargeRatio ?? 0,
        guarding: Boolean(wf.guarding),
        guardHp: wf.guardHp ?? 100,
        dodgeTimer: wf.dodgeTimer ?? 0,
        comboCount: wf.comboCount ?? 0,
        sizeScale: wf.sizeScale ?? 1,
        speechText: wf.speechText,
        stumbleTimer: wf.stumbleTimer ?? 0,
        exhausted: Boolean(wf.exhausted),
        swimming: Boolean(wf.swimming),
        chillProgress: wf.chillProgress ?? 0,
        grabPart: wf.grabPart ?? null,
        climbing: Boolean(wf.climbing),
        anchoredPropId: wf.anchoredPropId ?? null,
        ultCharge: wf.ultCharge ?? 0,
        ultActiveTimer: wf.ultActiveTimer ?? 0,
        downedTimer: wf.downedTimer ?? 0,
        reviveProgress: wf.reviveProgress ?? 0,
        raceProgress: wf.raceProgress,
      };
      fighters[i] = f;
    }

    const hazard = this.decodeHazard(raw.hazard as Record<string, unknown>);
    const weapons: WeaponSnapshot[] = raw.weapons ? raw.weapons.map(decodeWeapon) : [];

    const out: GameSnapshot = {
      phase,
      map: this.cachedMap,
      round: this.cachedRound,
      targetScore: this.cachedTargetScore,
      roundTimer: raw.roundTimer ?? 0,
      phaseTimer: raw.phaseTimer ?? 0,
      winnerId: raw.winnerId ?? null,
      winnerName: raw.winnerName ?? null,
      fighters,
      weapons,
      hazard,
      events: raw.events ?? [],
      tick: raw.tick,
      gameMode: this.cachedGameMode,
      cupRoundMode: this.cachedCupRoundMode,
      teamScores: this.cachedTeamScores,
      projectiles: raw.projectiles ?? [],
      crates: raw.crates ?? [],
      mapProps: this.cachedMapProps,
      activeMutator: raw.activeMutator ?? null,
      ball: raw.ball ?? null,
      koth: raw.koth ?? null,
      slowMoTimer: raw.slowMoTimer ?? 0,
      awards: raw.awards,
      podiumBrawlTimer: phase === 'match_end' ? (raw.podiumBrawlTimer ?? 0) : raw.podiumBrawlTimer,
      photoSnapped: phase === 'match_end' ? Boolean(raw.photoSnapped) : raw.photoSnapped,
      fogRadius: raw.fogRadius ?? null,
      candies: raw.candies,
      mapVote: raw.mapVote ?? null,
      sessionLeaderboard: this.cachedLeaderboard,
      matchStats: this.cachedMatchStats,
      customRules: this.cachedCustomRules,
      boss: raw.boss ?? null,
      destructibleTiles: this.cachedDestructibleTiles,
      customMap: this.cachedCustomMap,
      isPlaza: this.cachedIsPlaza,
      isReplay: raw.isReplay,
      replaySpeed: raw.replaySpeed,
      replayFocusId: raw.replayFocusId,
    };
    return out;
  }

  private decodeHazard(raw: Record<string, unknown>): HazardSnapshot {
    if (raw.map === 'iceberg') {
      if (Array.isArray(raw.tiles)) {
        this.cachedIcebergTiles = raw.tiles as IceTileState[];
      }
      return {
        map: 'iceberg',
        tiles: this.cachedIcebergTiles,
        warning: (raw.warning as string | null) ?? null,
      };
    }
    if (raw.map === 'plaza') {
      if (Array.isArray(raw.padVotes)) {
        this.cachedPlazaPads = raw.padVotes as Array<{
          map: MapId;
          count: number;
          x: number;
          z: number;
        }>;
      }
      return {
        map: 'plaza',
        time: (raw.time as number) ?? 0,
        padVotes: this.cachedPlazaPads,
        gachaTriggeredBy: (raw.gachaTriggeredBy as string | null | undefined) ?? undefined,
        warning: (raw.warning as string | null) ?? null,
      };
    }
    return raw as unknown as HazardSnapshot;
  }
}

export function createWireSnapshotEncoder(
  options?: WireSnapshotEncoderOptions,
): WireSnapshotEncoder {
  return new WireSnapshotEncoder(options);
}

export function createWireSnapshotDecoder(): WireSnapshotDecoder {
  return new WireSnapshotDecoder();
}
