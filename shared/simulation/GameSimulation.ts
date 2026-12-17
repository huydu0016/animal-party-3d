import * as CANNON from 'cannon-es';
import type {
  AccessoryId,
  AnimalId,
  BotDifficulty,
  BotPersonality,
  EmoteType,
  FighterAction,
  FighterSnapshot,
  GameEvent,
  GameEventType,
  GameSnapshot,
  MapId,
  MatchConfig,
  PlayerInput,
  RosterEntry,
  SoloMode,
  WeaponSnapshot,
  WeaponType,
} from '../types';
import {
  ACCESSORY_IDS,
  BOT_DIFFICULTY_IDS,
  BOT_PERSONALITY_IDS,
  DEFAULT_INPUT,
  MAP_IDS,
  MAPS,
  PHYSICS,
  WEAPON_TYPES,
  WEAPONS,
} from '../constants';
import { buildArena, COL_ARENA, COL_FIGHTER, COL_WEAPON, type ArenaHandle } from './ArenaBuilder';
import { BotAI } from './BotAI';

interface FighterState {
  id: string;
  name: string;
  animal: AnimalId;
  accessory: AccessoryId;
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
  grabTargetId: string | null;
  grabbedById: string | null;
  weaponId: string | null;
  weaponType: WeaponType | null;
  powerTimer: number;
  alive: boolean;
  emote: EmoteType | null;
  emoteTimer: number;
  invulnTimer: number;

  input: PlayerInput;
  prevInput: PlayerInput;
  attackCooldown: number;
  knockbackTimer: number;
  jumpBufferTimer: number;
  attackHitIds: Set<string>;
  swingConsumedDurability: boolean;
  comboStep: 0 | 1 | 2 | 3;
  comboWindowTimer: number;
  sprintPunchBoost: boolean;
  throwFollowThrough: boolean;
  malletAoeDone: boolean;
  lastInputSeq: number;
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
  fuseTimer: number;
  maxFuse: number;
  dropping: boolean;
  dropTargetY: number;
  usesLeft: number;
}

export class GameSimulation {
  private config: MatchConfig;
  private world: CANNON.World;
  private fighterMaterial: CANNON.Material;
  private weaponMaterial: CANNON.Material;
  private arena!: ArenaHandle;
  private botAI = new BotAI();

  private fighters: FighterState[] = [];
  private fighterMap = new Map<string, FighterState>();
  private fighterAccessories = new Map<string, AccessoryId>();
  private fighterPersonalities = new Map<string, BotPersonality>();
  private weapons: WeaponState[] = [];
  private pendingEvents: GameEvent[] = [];

  private botDifficulty: BotDifficulty = 'normal';
  private soloMode: SoloMode = 'classic';

  private phase: 'playing' | 'round_end' | 'match_end' = 'playing';
  private currentMap: MapId = 'submarine';
  private round = 1;
  private roundTimer = 90;
  private phaseTimer = 0;
  private winnerId: string | null = null;
  private winnerName: string | null = null;

  private accumulator = 0;
  private weaponSpawnTimer = 2.4;
  private eventSeq = 0;
  private weaponSeq = 0;
  private tickSeq = 0;
  private startMapOffset = 0;
  private disposed = false;

  private rayResult = new CANNON.RaycastResult();
  private rayFrom = new CANNON.Vec3();
  private rayTo = new CANNON.Vec3();

  constructor(config: MatchConfig) {
    this.config = this.cloneConfig(config);
    this.botDifficulty = this.sanitizeDifficulty(this.config.botDifficulty);
    this.soloMode = this.config.soloMode ?? 'classic';
    this.world = new CANNON.World();
    this.world.gravity.set(0, PHYSICS.GRAVITY, 0);
    this.world.broadphase = new CANNON.SAPBroadphase(this.world);
    this.world.allowSleep = false;
    (this.world.solver as CANNON.GSSolver).iterations = 8;

    this.fighterMaterial = new CANNON.Material('fighter');
    this.weaponMaterial = new CANNON.Material('weapon');

    this.world.addContactMaterial(
      new CANNON.ContactMaterial(this.fighterMaterial, this.fighterMaterial, {
        friction: 0.25,
        restitution: 0.45,
        contactEquationStiffness: 1e7,
        contactEquationRelaxation: 3,
      }),
    );

    this.startMapOffset = Math.floor(Math.random() * MAP_IDS.length);
    this.initRound(true);
  }

  private cloneConfig(cfg: MatchConfig): MatchConfig {
    return {
      map: cfg.map,
      targetScore: Math.max(1, cfg.targetScore || PHYSICS.DEFAULT_TARGET_SCORE),
      roster: cfg.roster.map((r) => ({ ...r })),
      botDifficulty: cfg.botDifficulty,
      soloMode: cfg.soloMode,
    };
  }

  private sanitizeDifficulty(diff: unknown): BotDifficulty {
    if (typeof diff === 'string' && BOT_DIFFICULTY_IDS.includes(diff as BotDifficulty)) {
      return diff as BotDifficulty;
    }
    return 'normal';
  }

  setBotDifficulty(difficulty: BotDifficulty): void {
    this.botDifficulty = this.sanitizeDifficulty(difficulty);
    this.config.botDifficulty = this.botDifficulty;
  }

  private resolveMapForRound(roundNum: number): MapId {
    if (this.config.map !== 'random') {
      return this.config.map;
    }
    return MAP_IDS[(this.startMapOffset + roundNum - 1) % MAP_IDS.length];
  }

  private initRound(isNewMatch: boolean): void {
    // Clear existing physics bodies
    if (this.arena) {
      this.arena.dispose();
    }
    for (const f of this.fighters) {
      if (f.body.world) this.world.removeBody(f.body);
    }
    for (const w of this.weapons) {
      if (w.body.world) this.world.removeBody(w.body);
    }
    this.weapons = [];
    this.botAI.reset();

    if (isNewMatch) {
      this.round = 1;
      this.winnerId = null;
      this.winnerName = null;
      this.pendingEvents = [];
      this.tickSeq = 0;
      this.fighterAccessories.clear();
      this.fighterPersonalities.clear();
    }

    this.currentMap = this.resolveMapForRound(this.round);
    const mapMeta = MAPS[this.currentMap];
    this.arena = buildArena(
      this.world,
      this.currentMap,
      this.fighterMaterial,
      this.weaponMaterial,
    );

    this.phase = 'playing';
    this.roundTimer = mapMeta.roundDuration;
    this.phaseTimer = 0;
    this.accumulator = 0;
    this.weaponSpawnTimer = this.soloMode === 'weapons' ? 1.0 : 2.2;

    const prevScores = new Map<string, number>();
    if (!isNewMatch) {
      for (const f of this.fighters) {
        prevScores.set(f.id, f.score);
      }
    }

    this.fighters = [];
    this.fighterMap.clear();

    const botAccPool = ACCESSORY_IDS.filter((a) => a !== 'none');
    const spawnPoints = mapMeta.spawnPoints;
    let botIndex = 0;
    this.config.roster.forEach((entry: RosterEntry, idx: number) => {
      const sp = spawnPoints[idx % spawnPoints.length];
      const spawnPos: [number, number, number] = [sp[0], sp[1], sp[2]];
      const body = new CANNON.Body({
        mass: PHYSICS.FIGHTER_MASS,
        material: this.fighterMaterial,
        position: new CANNON.Vec3(spawnPos[0], spawnPos[1], spawnPos[2]),
        linearDamping: 0.35,
        angularDamping: 0.95,
        collisionFilterGroup: COL_FIGHTER,
        collisionFilterMask: COL_ARENA | COL_FIGHTER,
      });
      body.addShape(new CANNON.Sphere(PHYSICS.FIGHTER_RADIUS));
      this.world.addBody(body);

      let accessory: AccessoryId = 'none';
      if (entry.accessory && ACCESSORY_IDS.includes(entry.accessory)) {
        accessory = entry.accessory;
      } else if (!isNewMatch && this.fighterAccessories.has(entry.id)) {
        accessory = this.fighterAccessories.get(entry.id)!;
      } else if (entry.isBot && botAccPool.length > 0 && Math.random() < 0.65) {
        accessory = botAccPool[Math.floor(Math.random() * botAccPool.length)];
      }
      this.fighterAccessories.set(entry.id, accessory);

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
        animal: entry.animal,
        accessory,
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
        grabTargetId: null,
        grabbedById: null,
        weaponId: null,
        weaponType: null,
        powerTimer: 0,
        alive: true,
        emote: null,
        emoteTimer: 0,
        invulnTimer: 0.8,
        input: { ...DEFAULT_INPUT },
        prevInput: { ...DEFAULT_INPUT },
        attackCooldown: 0,
        knockbackTimer: 0,
        jumpBufferTimer: 0,
        attackHitIds: new Set<string>(),
        swingConsumedDurability: false,
        comboStep: 0,
        comboWindowTimer: 0,
        sprintPunchBoost: false,
        throwFollowThrough: false,
        malletAoeDone: false,
        lastInputSeq: 0,
      };
      this.fighters.push(fighter);
      this.fighterMap.set(fighter.id, fighter);
    });

    this.emitEvent('roundStart', 0, 1, 0, {
      text: `Hiệp ${this.round}`,
    });
  }

  setInput(playerId: string, input: PlayerInput): void {
    const f = this.fighterMap.get(playerId);
    if (!f || f.isBot) return;
    const mx = Number.isFinite(input.moveX) ? Math.max(-1, Math.min(1, input.moveX)) : 0;
    const mz = Number.isFinite(input.moveZ) ? Math.max(-1, Math.min(1, input.moveZ)) : 0;
    f.input = {
      moveX: mx,
      moveZ: mz,
      sprint: Boolean(input.sprint),
      jump: Boolean(input.jump),
      punch: Boolean(input.punch),
      grab: Boolean(input.grab),
      dropkick: Boolean(input.dropkick),
      headbutt: Boolean(input.headbutt),
      emote: input.emote ?? null,
      seq: input.seq,
    };
    if (typeof input.seq === 'number' && Number.isFinite(input.seq) && input.seq > f.lastInputSeq) {
      f.lastInputSeq = input.seq;
    }
  }

  step(dt: number): void {
    if (this.disposed) return;
    const clampedDt = Number.isFinite(dt) ? Math.max(0, Math.min(dt, 0.1)) : 0;
    this.accumulator += clampedDt;

    let steps = 0;
    while (this.accumulator >= PHYSICS.FIXED_DT && steps < 6) {
      this.fixedStep(PHYSICS.FIXED_DT);
      this.accumulator -= PHYSICS.FIXED_DT;
      steps += 1;
    }
  }

  private fixedStep(dt: number): void {
    this.tickSeq += 1;

    if (this.phase === 'round_end') {
      this.phaseTimer -= dt;
      this.world.step(dt);
      this.sanitizeBodies();
      if (this.phaseTimer <= 0) {
        this.startNextRound();
      }
      return;
    }

    if (this.phase === 'match_end') {
      this.world.step(dt);
      this.sanitizeBodies();
      return;
    }

    // Playing phase
    this.roundTimer = Math.max(0, this.roundTimer - dt);
    const suddenDeath = this.roundTimer <= 0;

    // Update arena hazard & apply discrete hazard forces/events (train tunnel, volcano geysers)
    this.arena.updateHazard(dt, this.roundTimer, suddenDeath);
    const hazardForces = this.arena.getFighterHazardForces?.(
      this.fighters.map((f) => ({
        id: f.id,
        x: f.body.position.x,
        y: f.body.position.y,
        z: f.body.position.z,
        alive: f.alive,
        knockedOut: f.action === 'ko',
      })),
    );
    if (hazardForces && hazardForces.length > 0) {
      for (const hf of hazardForces) {
        const target = this.fighterMap.get(hf.id);
        if (!target || !target.alive) continue;
        this.releaseGrab(target);
        if (!target.body.world) {
          this.world.addBody(target.body);
        }
        target.hp = Math.max(0, target.hp - hf.damage);
        target.body.applyImpulse(new CANNON.Vec3(hf.impulseX, hf.impulseY, hf.impulseZ));
        target.knockbackTimer = 0.35;
        target.body.wakeUp();
        if (target.hp <= 0 && target.action !== 'ko') {
          this.enterKO(target);
        }
      }
    }
    const hazardEvents = this.arena.consumeHazardEvents?.();
    if (hazardEvents && hazardEvents.length > 0) {
      for (const he of hazardEvents) {
        this.emitEvent(he.type, he.x, he.y, he.z, {
          text: he.text,
          intensity: he.intensity,
        });
      }
    }

    // Update bot AI inputs (skip full snapshot build when zero bots are alive)
    if (this.fighters.some((f) => f.isBot && f.alive)) {
      const snapshotBefore = this.buildSnapshot([]);
      for (const f of this.fighters) {
        if (f.isBot && f.alive) {
          const snap = snapshotBefore.fighters.find((s) => s.id === f.id);
          if (snap) {
            f.input = this.botAI.computeInput(snap, snapshotBefore, this.arena, dt, this.botDifficulty);
          }
        }
      }
    }

    // Process fighter controls & combat before physics step
    for (const f of this.fighters) {
      this.updateFighterPreStep(f, dt);
    }

    // Apply skywing lateral wind forces
    const wind = this.arena.getWindForce();
    if (wind.fx !== 0 || wind.fz !== 0) {
      for (const f of this.fighters) {
        if (!f.alive || f.grabbedById || !f.body.world) continue;
        f.body.applyForce(new CANNON.Vec3(wind.fx, 0, wind.fz), f.body.position);
      }
      for (const w of this.weapons) {
        if (!w.holderId && !w.dropping && w.body.world) {
          w.body.applyForce(new CANNON.Vec3(wind.fx * 0.45, 0, wind.fz * 0.45), w.body.position);
        }
      }
    }

    // Step cannon-es physics world
    this.world.step(dt);
    this.sanitizeBodies();

    // Post-step checks: grounding, active attack hitboxes, carried positions, weapons, eliminations
    for (const f of this.fighters) {
      this.updateFighterPostStep(f, dt);
    }

    this.updateWeapons(dt);
    this.checkEliminations();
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

  private updateFighterPreStep(f: FighterState, dt: number): void {
    if (!f.alive) return;

    const input = f.input;
    const prev = f.prevInput;

    // Timers
    f.attackCooldown = Math.max(0, f.attackCooldown - dt);
    f.knockbackTimer = Math.max(0, f.knockbackTimer - dt);
    f.invulnTimer = Math.max(0, f.invulnTimer - dt);
    f.powerTimer = Math.max(0, f.powerTimer - dt);
    f.jumpBufferTimer = Math.max(0, f.jumpBufferTimer - dt);
    f.comboWindowTimer = Math.max(0, f.comboWindowTimer - dt);

    if (f.emoteTimer > 0) {
      f.emoteTimer = Math.max(0, f.emoteTimer - dt);
      if (f.emoteTimer <= 0) f.emote = null;
    }

    if (input.jump && !prev.jump) {
      f.jumpBufferTimer = 0.12;
    }

    // Check KO state
    if (f.action === 'ko') {
      const mashing =
        (input.jump && !prev.jump) ||
        Math.hypot(input.moveX, input.moveZ) > 0.35;
      // Slow wake while held overhead so carrier can actually throw, but still breakable
      const rate = f.grabbedById ? (f.koTimer > 0.8 ? 0.5 : 0.25) : mashing ? 1.55 : 1.0;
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

    // Emote check
    if (input.emote && !f.grabTargetId) {
      f.emote = input.emote;
      f.emoteTimer = 1.6;
      this.emitEvent('emote', f.body.position.x, f.body.position.y + 0.8, f.body.position.z, {
        actorId: f.id,
        animal: f.animal,
        text: input.emote,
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

    const isCarrying = f.action === 'carrying' && f.grabTargetId !== null;
    const isGrabbing = f.action === 'grabbing' && f.grabTargetId !== null;
    const isSprinting = input.sprint && hasMove && f.stamina > 1 && !isCarrying && !isGrabbing;

    if (isSprinting) {
      f.stamina = Math.max(0, f.stamina - 22 * dt);
    } else if (isGrabbing) {
      f.stamina = Math.max(0, f.stamina - 16 * dt);
    } else {
      f.stamina = Math.min(PHYSICS.MAX_STAMINA, f.stamina + (hasMove ? 22 : 30) * dt);
    }

    // Smooth facing update
    if (hasMove && f.action !== 'dropkick' && f.action !== 'headbutt') {
      const targetFacing = Math.atan2(mx, mz);
      let diff = targetFacing - f.facing;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      f.facing += diff * Math.min(1, 14 * dt);
    }

    // Horizontal movement control
    const powerSpeedMult = f.powerTimer > 0 ? 1.18 : 1.0;
    const carrySpeedMult = isCarrying ? 0.82 : isGrabbing ? 0.72 : 1.0;
    const sprintMult = isSprinting ? PHYSICS.SPRINT_MULTIPLIER : 1.0;
    const maxMoveSpeed = 7.4 * sprintMult * powerSpeedMult * carrySpeedMult;

    if (f.action !== 'dropkick' && f.action !== 'headbutt') {
      if (hasMove) {
        const desiredVx = mx * maxMoveSpeed;
        const desiredVz = mz * maxMoveSpeed;
        const accel =
          PHYSICS.MOVE_ACCEL *
          (f.grounded ? (this.currentMap === 'iceberg' ? 0.55 : 1.0) : 0.44);
        const dvx = desiredVx - f.body.velocity.x;
        const dvz = desiredVz - f.body.velocity.z;
        const dMag = Math.hypot(dvx, dvz);
        const maxStep = accel * dt;
        if (dMag > 1e-4) {
          const scale = Math.min(1, maxStep / dMag);
          f.body.velocity.x += dvx * scale;
          f.body.velocity.z += dvz * scale;
        }
      } else if (f.grounded && f.knockbackTimer <= 0 && this.currentMap !== 'iceberg') {
        const damp = Math.exp(-9 * dt);
        f.body.velocity.x *= damp;
        f.body.velocity.z *= damp;
      }
    }

    // Jump with coyote time & input buffer
    if (f.jumpBufferTimer > 0 && f.coyoteTimer > 0 && f.action !== 'dropkick' && f.action !== 'headbutt') {
      f.body.velocity.y = PHYSICS.JUMP_VELOCITY * (isCarrying ? 0.88 : 1.0);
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

    // Press/Hold grab when empty-handed or near weapon
    if (input.grab) {
      const grabbed = this.tryGrabOrPickup(f, !prev.grab);
      if (grabbed) return;
    }

    // Combat actions (edge triggered)
    const fx = Math.sin(f.facing);
    const fz = Math.cos(f.facing);

    const dropkickTrigger =
      (input.dropkick && !prev.dropkick) ||
      (!f.grounded && input.jump && input.punch && !prev.punch);

    if (dropkickTrigger && f.attackCooldown <= 0 && f.action !== 'dropkick' && f.action !== 'headbutt') {
      f.action = 'dropkick';
      f.actionTimer = 0.55;
      f.attackCooldown = 0.85;
      f.attackHitIds.clear();
      f.body.velocity.x = fx * 13.0 + f.body.velocity.x * 0.2;
      f.body.velocity.z = fz * 13.0 + f.body.velocity.z * 0.2;
      f.body.velocity.y = Math.max(f.body.velocity.y, 0) + (f.grounded ? 6.6 : 3.2);
      f.grounded = false;
      f.coyoteTimer = 0;
      this.emitEvent('dropkick', f.body.position.x, f.body.position.y, f.body.position.z, {
        actorId: f.id,
        animal: f.animal,
      });
      return;
    }

    if (input.headbutt && !prev.headbutt && f.attackCooldown <= 0 && f.action !== 'dropkick' && f.action !== 'headbutt') {
      f.action = 'headbutt';
      f.actionTimer = 0.34;
      f.attackCooldown = 0.72;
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

    if (input.punch && !prev.punch) {
      if (f.weaponType === 'bomb' && f.weaponId) {
        this.throwHeldWeapon(f, 13.5, 6.2);
        f.action = 'punch';
        f.actionTimer = 0.24;
        f.attackCooldown = 0.35;
        f.throwFollowThrough = true;
        return;
      }

      if (f.attackCooldown <= 0 && f.action !== 'dropkick' && f.action !== 'headbutt') {
        f.attackHitIds.clear();
        f.swingConsumedDurability = false;
        f.malletAoeDone = false;
        f.throwFollowThrough = false;
        f.sprintPunchBoost = false;

        if (!f.weaponType) {
          f.comboStep = (f.comboWindowTimer > 0 && f.comboStep < 3 ? f.comboStep + 1 : 1) as 1 | 2 | 3;
          f.comboWindowTimer = f.comboStep === 3 ? 0 : 0.9;
          if (f.comboStep === 1) {
            f.punchHand = 'left';
            f.actionTimer = 0.26;
            f.attackCooldown = 0.36;
          } else if (f.comboStep === 2) {
            f.punchHand = 'right';
            f.actionTimer = 0.26;
            f.attackCooldown = 0.36;
          } else {
            f.punchHand = 'right';
            f.actionTimer = 0.34;
            f.attackCooldown = 0.48;
          }
        } else {
          f.comboStep = 0;
          f.comboWindowTimer = 0;
          f.punchHand = 'right';
          f.actionTimer =
            f.weaponType === 'mallet' ? 0.34 : f.weaponType === 'bat' ? 0.3 : 0.28;
          f.attackCooldown = WEAPONS[f.weaponType].cooldown;
        }

        if (input.sprint && f.stamina > 6) {
          f.sprintPunchBoost = true;
          f.body.velocity.x += fx * 5.8;
          f.body.velocity.z += fz * 5.8;
          if (f.grounded) {
            f.body.velocity.y = Math.max(f.body.velocity.y, 1.8);
          }
          f.stamina = Math.max(0, f.stamina - 6);
        }

        f.action = 'punch';
        // Immediate punch hit check + continued short arc window in post-step
        this.resolvePunchHits(f);
      }
    }
  }

  private updateFighterPostStep(f: FighterState, dt: number): void {
    if (!f.alive) return;

    // Grounded check via raycast + world contact normals
    const wasGrounded = f.grounded;
    f.grounded = this.checkGrounded(f);
    if (f.grounded) {
      f.coyoteTimer = PHYSICS.COYOTE_TIME;
      if (this.arena.isOverSafeGround(f.body.position.x, f.body.position.z, 0.2)) {
        f.lastSafePos = [f.body.position.x, f.body.position.y, f.body.position.z];
      }
    } else {
      f.coyoteTimer = Math.max(0, f.coyoteTimer - dt);
    }

    // Active combat hitbox windows
    if (f.action === 'punch' && f.actionTimer > 0.1 && !f.throwFollowThrough) {
      this.resolvePunchHits(f);
    } else if (f.action === 'headbutt' && f.actionTimer > 0.08) {
      this.resolveHeadbuttHits(f);
    } else if (f.action === 'dropkick' && f.actionTimer > 0.08) {
      this.resolveDropkickHits(f);
      // Tumble/recovery upon landing during dropkick
      if (f.grounded && !wasGrounded && f.actionTimer < 0.44) {
        f.action = 'idle';
        f.actionTimer = 0;
        f.attackCooldown = Math.max(f.attackCooldown, 0.25);
        f.body.velocity.x *= 0.5;
        f.body.velocity.z *= 0.5;
      }
    }

    // Sync carried victim position overhead
    if (f.action === 'carrying' && f.grabTargetId) {
      const target = this.fighterMap.get(f.grabTargetId);
      if (target && target.alive && target.action === 'ko') {
        target.body.position.set(f.body.position.x, f.body.position.y + 1.35, f.body.position.z);
        target.body.velocity.set(f.body.velocity.x, f.body.velocity.y, f.body.velocity.z);
      } else {
        f.grabTargetId = null;
        f.action = 'idle';
      }
    }

    // Action timer decay & pose tilt/spin
    if (f.action !== 'ko' && f.action !== 'carrying' && f.action !== 'grabbing' && f.action !== 'celebrate') {
      if (f.actionTimer > 0) {
        f.actionTimer = Math.max(0, f.actionTimer - dt);
        if (f.actionTimer <= 0) {
          f.action = 'idle';
          f.throwFollowThrough = false;
        }
      }
      if (f.action !== 'punch') {
        f.throwFollowThrough = false;
      }

      if (f.actionTimer <= 0) {
        const horizSpeed = Math.hypot(f.body.velocity.x, f.body.velocity.z);
        if (!f.grounded) {
          f.action = 'jump';
        } else if (horizSpeed > 0.7) {
          f.action = 'run';
        } else {
          f.action = 'idle';
        }
      }

      // Compute expressiveness tilts
      if (f.action === 'dropkick') {
        f.tiltX = 1.3;
        f.tiltZ = 0;
        f.spinY += dt * 4.5;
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
    } else if (f.action === 'carrying' || f.action === 'grabbing') {
      f.tiltX = f.action === 'carrying' ? -0.1 : 0.15;
      f.tiltZ = 0;
      f.spinY = 0;
    }
  }

  private checkGrounded(f: FighterState): boolean {
    if (!f.body.world || f.body.velocity.y > 3.2) return false;
    const p = f.body.position;
    const rayLen = PHYSICS.FIGHTER_RADIUS + 0.18;

    const offsets: Array<[number, number]> = [
      [0, 0],
      [0.26, 0],
      [-0.26, 0],
      [0, 0.26],
      [0, -0.26],
    ];
    for (const [ox, oz] of offsets) {
      this.rayFrom.set(p.x + ox, p.y, p.z + oz);
      this.rayTo.set(p.x + ox, p.y - rayLen, p.z + oz);
      this.rayResult.reset();
      const hit = this.world.raycastClosest(
        this.rayFrom,
        this.rayTo,
        { collisionFilterMask: COL_ARENA, skipBackfaces: true },
        this.rayResult,
      );
      if (hit && this.rayResult.hitNormalWorld.y > 0.45) {
        return true;
      }
    }

    // Contact normal fallback
    for (const c of this.world.contacts) {
      if (c.bi === f.body && c.bj.collisionFilterGroup === COL_ARENA && -c.ni.y > 0.45) {
        return true;
      }
      if (c.bj === f.body && c.bi.collisionFilterGroup === COL_ARENA && c.ni.y > 0.45) {
        return true;
      }
    }

    return false;
  }

  private tryGrabOrPickup(f: FighterState, isRisingEdge: boolean): boolean {
    const pos = f.body.position;

    // 1. Pick up nearby unheld weapon on rising edge (or if empty-handed)
    if (isRisingEdge && !f.weaponId) {
      let bestWeapon: WeaponState | null = null;
      let bestDist = 1.85;
      for (const w of this.weapons) {
        if (w.holderId) continue;
        if (w.dropping && w.y > w.dropTargetY + 0.85) continue;
        const dist = Math.hypot(w.x - pos.x, w.y - pos.y, w.z - pos.z);
        if (dist < bestDist) {
          bestDist = dist;
          bestWeapon = w;
        }
      }

      if (bestWeapon) {
        this.equipWeapon(f, bestWeapon);
        return true;
      }
    }

    // 2. Lift KO'd opponent or grapple awake opponent (when empty-handed)
    if (!f.weaponId) {
      let koTarget: FighterState | null = null;
      let koDist = 1.85;
      let awakeTarget: FighterState | null = null;
      let awakeDist = 1.7;

      for (const other of this.fighters) {
        if (other.id === f.id || !other.alive || other.grabbedById) continue;
        const d = Math.hypot(
          other.body.position.x - pos.x,
          other.body.position.y - pos.y,
          other.body.position.z - pos.z,
        );
        if (other.action === 'ko' && d < koDist) {
          koDist = d;
          koTarget = other;
        } else if (other.action !== 'ko' && other.invulnTimer <= 0 && d < awakeDist) {
          awakeDist = d;
          awakeTarget = other;
        }
      }

      if (koTarget) {
        this.releaseGrab(koTarget); // Ensure target isn't holding anyone
        f.grabTargetId = koTarget.id;
        f.action = 'carrying';
        koTarget.grabbedById = f.id;
        if (koTarget.body.world) {
          this.world.removeBody(koTarget.body);
        }
        this.emitEvent('grab', pos.x, pos.y + 0.8, pos.z, {
          actorId: f.id,
          targetId: koTarget.id,
        });
        return true;
      }

      if (awakeTarget && f.stamina > 12) {
        f.grabTargetId = awakeTarget.id;
        f.action = 'grabbing';
        awakeTarget.grabbedById = f.id;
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
    const target = f.grabTargetId ? this.fighterMap.get(f.grabTargetId) : null;
    if (!target || !target.alive || target.action !== 'ko') {
      this.releaseGrab(f);
      return;
    }

    const shouldThrow = !input.grab || (input.punch && !prev.punch);
    if (shouldThrow) {
      const fx = Math.sin(f.facing);
      const fz = Math.cos(f.facing);
      const mult = f.powerTimer > 0 ? 1.45 : 1.0;

      f.grabTargetId = null;
      target.grabbedById = null;
      f.action = 'punch';
      f.actionTimer = 0.22;
      f.attackCooldown = 0.35;
      f.punchHand = 'right';
      f.tiltX = 0.35;
      f.throwFollowThrough = true;
      f.attackHitIds.clear();
      f.attackHitIds.add(target.id);

      if (!target.body.world) {
        this.world.addBody(target.body);
      }
      target.body.position.set(
        f.body.position.x + fx * 0.9,
        f.body.position.y + 1.25,
        f.body.position.z + fz * 0.9,
      );
      target.body.velocity.set(fx * 12.2 * mult, 7.2 * mult, fz * 12.2 * mult);
      target.knockbackTimer = 0.6;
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

    if (dist > 2.6 || target.action === 'ko') {
      this.releaseGrab(f);
      return;
    }

    const fx = Math.sin(f.facing);
    const fz = Math.cos(f.facing);

    if (!input.grab || (input.punch && !prev.punch)) {
      const mult = f.powerTimer > 0 ? 1.5 : 1.0;
      this.releaseGrab(f);
      target.body.velocity.x += fx * 9.5 * mult;
      target.body.velocity.y = Math.max(target.body.velocity.y, 3.4);
      target.body.velocity.z += fz * 9.5 * mult;
      target.knockbackTimer = 0.35;
      target.hp = Math.max(0, target.hp - 8);
      if (input.punch && !prev.punch) {
        this.emitEvent('throw', target.body.position.x, target.body.position.y, target.body.position.z, {
          actorId: f.id,
          targetId: target.id,
          text: 'ĐẨY!',
        });
      }
      if (target.hp <= 0) {
        this.enterKO(target);
      }
      return;
    }

    // Tug-of-war tether spring
    const desiredX = f.body.position.x + fx * 1.1;
    const desiredZ = f.body.position.z + fz * 1.1;
    target.body.applyForce(
      new CANNON.Vec3(
        (desiredX - target.body.position.x) * 48,
        0,
        (desiredZ - target.body.position.z) * 48,
      ),
      target.body.position,
    );
  }

  private releaseGrab(f: FighterState): void {
    if (f.grabTargetId) {
      const target = this.fighterMap.get(f.grabTargetId);
      if (target) {
        target.grabbedById = null;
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
      if (f.action === 'carrying' || f.action === 'grabbing') {
        f.action = 'idle';
      }
    }

    if (f.grabbedById) {
      const carrier = this.fighterMap.get(f.grabbedById);
      if (carrier) {
        carrier.grabTargetId = null;
        if (carrier.action === 'carrying' || carrier.action === 'grabbing') {
          carrier.action = 'idle';
        }
      }
      f.grabbedById = null;
      if (!f.body.world && f.alive) {
        this.world.addBody(f.body);
        f.body.wakeUp();
      }
    }
  }

  private resolvePunchHits(f: FighterState): void {
    const wMeta = f.weaponType ? WEAPONS[f.weaponType] : null;
    const isHaymaker = !f.weaponType && f.comboStep === 3;
    const range = wMeta ? wMeta.range : 1.65;
    const baseDmg = wMeta ? wMeta.damage : isHaymaker ? 18 : 14;
    const baseKb = wMeta ? wMeta.knockback : 9.5;
    const mult = f.powerTimer > 0 ? 1.65 : 1.0;
    const stepKnockMult = isHaymaker ? 1.35 : 1.0;
    const sprintKnockMult = f.sprintPunchBoost ? 1.15 : 1.0;

    const comicText =
      f.weaponType === 'pan'
        ? 'BONK!'
        : f.weaponType === 'bat'
          ? 'HOMERUN!'
          : f.weaponType === 'mallet'
            ? 'SQUEAK!'
            : isHaymaker
              ? 'MEGA POW!'
              : 'BỐP!';

    let hitIntensity = mult > 1 ? 1.35 : 1.0;
    if (isHaymaker) {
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
        target.invulnTimer > 0 ||
        f.attackHitIds.has(target.id)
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

      f.attackHitIds.add(target.id);
      hitAny = true;

      const dirX = distXZ > 0.01 ? dx / distXZ : fx;
      const dirZ = distXZ > 0.01 ? dz / distXZ : fz;
      const kbVel = baseKb * 0.45 * mult * stepKnockMult * sprintKnockMult;
      const upLift = (2.4 + baseKb * 0.14 * mult) * stepKnockMult;

      this.applyHitToTarget(
        f,
        target,
        baseDmg * mult,
        dirX * kbVel,
        upLift,
        dirZ * kbVel,
        comicText,
        f.weaponType ?? undefined,
        hitIntensity,
      );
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
          target.invulnTimer > 0 ||
          f.attackHitIds.has(target.id)
        ) {
          continue;
        }
        const dx = target.body.position.x - aoeX;
        const dy = target.body.position.y - pos.y;
        const dz = target.body.position.z - aoeZ;
        const distXZ = Math.hypot(dx, dz);
        if (distXZ > 2.1 || Math.abs(dy) > 1.8) continue;

        f.attackHitIds.add(target.id);
        this.releaseGrab(target);
        if (!target.body.world) {
          this.world.addBody(target.body);
        }

        const dirX = distXZ > 0.01 ? dx / distXZ : fx;
        const dirZ = distXZ > 0.01 ? dz / distXZ : fz;
        target.hp = Math.max(0, target.hp - 8);
        target.body.velocity.x += dirX * 5.2;
        target.body.velocity.y = Math.max(target.body.velocity.y, 4.8);
        target.body.velocity.z += dirZ * 5.2;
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
          this.enterKO(target);
        }
      }
    }

    if (hitAny && f.weaponId && !f.swingConsumedDurability) {
      f.swingConsumedDurability = true;
      const weapon = this.weapons.find((w) => w.id === f.weaponId);
      if (weapon) {
        weapon.usesLeft -= 1;
        if (weapon.usesLeft <= 0) {
          this.removeWeapon(weapon);
          f.weaponId = null;
          f.weaponType = null;
        }
      }
    }
  }

  private resolveHeadbuttHits(f: FighterState): void {
    const fx = Math.sin(f.facing);
    const fz = Math.cos(f.facing);
    const pos = f.body.position;
    const mult = f.powerTimer > 0 ? 1.65 : 1.0;

    for (const target of this.fighters) {
      if (
        target.id === f.id ||
        !target.alive ||
        target.invulnTimer > 0 ||
        f.attackHitIds.has(target.id)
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

      f.attackHitIds.add(target.id);
      const dirX = distXZ > 0.01 ? dx / distXZ : fx;
      const dirZ = distXZ > 0.01 ? dz / distXZ : fz;

      // Instant KO if target HP <= 50!
      const dmg = target.hp <= 50 ? target.hp : 38 * mult;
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
  }

  private resolveDropkickHits(f: FighterState): void {
    const fx = Math.sin(f.facing);
    const fz = Math.cos(f.facing);
    const pos = f.body.position;
    const mult = f.powerTimer > 0 ? 1.65 : 1.0;

    for (const target of this.fighters) {
      if (
        target.id === f.id ||
        !target.alive ||
        target.invulnTimer > 0 ||
        f.attackHitIds.has(target.id)
      ) {
        continue;
      }

      const dx = target.body.position.x - pos.x;
      const dy = target.body.position.y - pos.y;
      const dz = target.body.position.z - pos.z;
      const dist = Math.hypot(dx, dy, dz);
      if (dist > 1.65) continue;

      f.attackHitIds.add(target.id);
      const distXZ = Math.hypot(dx, dz);
      const dirX = distXZ > 0.01 ? dx / distXZ : fx;
      const dirZ = distXZ > 0.01 ? dz / distXZ : fz;

      this.applyHitToTarget(
        f,
        target,
        28 * mult,
        dirX * 9.6 * mult,
        6.2 * mult,
        dirZ * 9.6 * mult,
        'SONG PHI!',
        undefined,
        1.35,
      );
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
  ): void {
    this.releaseGrab(target);

    if (!target.body.world) {
      this.world.addBody(target.body);
    }

    target.hp = Math.max(0, target.hp - damage);
    // Blend knockback cleanly so simultaneous multi-hits don't catapult victims into orbit
    const dampPrev = target.knockbackTimer > 0.22 ? 0.35 : 0.65;
    target.body.velocity.x = target.body.velocity.x * dampPrev + impulseVx;
    target.body.velocity.y = Math.max(target.body.velocity.y * 0.25, 0) + impulseVy;
    target.body.velocity.z = target.body.velocity.z * dampPrev + impulseVz;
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
        text,
        intensity,
      },
    );

    if (target.hp <= 0 && target.action !== 'ko') {
      this.enterKO(target);
    }
  }

  private enterKO(f: FighterState): void {
    this.releaseGrab(f);
    if (f.weaponId) {
      this.dropHeldWeapon(f);
    }
    f.hp = 0;
    f.action = 'ko';
    f.koTimer = PHYSICS.KO_DURATION;
    f.comboStep = 0;
    f.comboWindowTimer = 0;
    f.sprintPunchBoost = false;
    f.throwFollowThrough = false;
    f.malletAoeDone = false;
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
        if (carrier.action === 'carrying') carrier.action = 'idle';
        f.grabbedById = null;
        if (!f.body.world) this.world.addBody(f.body);
        f.body.position.set(
          carrier.body.position.x + fx * 0.75,
          carrier.body.position.y + 0.95,
          carrier.body.position.z + fz * 0.75,
        );
        f.body.velocity.set(fx * 4.5, 4.5, fz * 4.5);
      }
    }

    f.hp = PHYSICS.MAX_HP;
    f.stamina = PHYSICS.MAX_STAMINA;
    f.koTimer = 0;
    f.invulnTimer = 0.8;
    f.action = 'idle';
    f.comboStep = 0;
    f.comboWindowTimer = 0;
    f.sprintPunchBoost = false;
    f.throwFollowThrough = false;
    f.malletAoeDone = false;
    f.tiltX = 0;
    f.tiltZ = 0;
    f.spinY = 0;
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
    // Spawn periodic weapons (faster & higher cap in 'weapons' mode)
    const isWeaponsMode = this.soloMode === 'weapons';
    const maxUnheld = isWeaponsMode ? 7 : 4;
    const unheldCount = this.weapons.filter((w) => !w.holderId).length;
    this.weaponSpawnTimer -= dt;
    if (this.weaponSpawnTimer <= 0) {
      this.weaponSpawnTimer = isWeaponsMode
        ? 2.6 + Math.random() * 1.2
        : 6.5 + Math.random() * 2.5;
      if (unheldCount < maxUnheld) {
        this.spawnRandomWeapon();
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

    for (const f of this.fighters) {
      if (!f.alive) continue;
      const dx = f.body.position.x - bx;
      const dy = f.body.position.y - by;
      const dz = f.body.position.z - bz;
      const dist = Math.hypot(dx, dy, dz);
      if (dist > blastRadius) continue;

      const falloff = 1 - 0.45 * (dist / blastRadius);
      const distXZ = Math.hypot(dx, dz);
      const dirX = distXZ > 0.05 ? dx / distXZ : Math.cos(f.facing);
      const dirZ = distXZ > 0.05 ? dz / distXZ : Math.sin(f.facing);

      this.applyHitToTarget(
        null,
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

  private checkEliminations(): void {
    for (const f of this.fighters) {
      if (!f.alive) continue;
      const elimType = this.arena.getEliminationType(f.body.position.y);
      if (!elimType) continue;

      const ex = f.body.position.x;
      const ey = f.body.position.y;
      const ez = f.body.position.z;

      this.releaseGrab(f);
      if (f.weaponId) {
        this.dropHeldWeapon(f);
      }

      f.alive = false;
      f.action = 'eliminated';
      if (f.body.world) {
        this.world.removeBody(f.body);
      }
      f.body.position.set(0, -50, 0);
      f.body.velocity.set(0, 0, 0);

      this.emitEvent(elimType, ex, ey, ez, {
        actorId: f.id,
        animal: f.animal,
        text: elimType === 'splash' ? 'SPLASH!' : 'Á Á Á!',
        intensity: 1.2,
      });
    }
  }

  private checkRoundOutcome(): void {
    if (this.phase !== 'playing') return;

    const alive = this.fighters.filter((f) => f.alive);
    const minAliveEnd = this.fighters.length > 1 ? 1 : 0;

    if (alive.length <= minAliveEnd) {
      for (const ev of this.pendingEvents) {
        if (
          ev.type === 'hit' ||
          ev.type === 'ko' ||
          ev.type === 'explosion' ||
          ev.type === 'splash' ||
          ev.type === 'fallout'
        ) {
          ev.intensity = Math.max(ev.intensity ?? 1, 1.55);
        }
      }

      const survivor = alive.length === 1 ? alive[0] : null;
      if (survivor) {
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
          this.emitEvent('matchEnd', survivor.body.position.x, survivor.body.position.y + 1, survivor.body.position.z, {
            actorId: survivor.id,
            animal: survivor.animal,
            text: survivor.name,
            intensity: 1.55,
          });
          return;
        }
      }

      this.phase = 'round_end';
      this.phaseTimer = PHYSICS.ROUND_END_DURATION;
      this.emitEvent(
        'roundEnd',
        survivor ? survivor.body.position.x : 0,
        survivor ? survivor.body.position.y + 1 : 1,
        survivor ? survivor.body.position.z : 0,
        {
          actorId: survivor?.id,
          animal: survivor?.animal,
          text: survivor ? survivor.name : 'Hòa!',
          intensity: 1.55,
        },
      );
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

  private buildSnapshot(events: GameEvent[]): GameSnapshot {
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
      personality: f.personality,
      lastInputSeq: f.lastInputSeq,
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
    };
  }

  getPhase(): GameSnapshot['phase'] {
    return this.phase;
  }

  hasPendingEvents(): boolean {
    return this.pendingEvents.length > 0;
  }

  getSnapshot(): GameSnapshot {
    return this.buildSnapshot([]);
  }

  flushSnapshot(): GameSnapshot {
    const events = this.pendingEvents;
    this.pendingEvents = [];
    return this.buildSnapshot(events);
  }

  resetMatch(newConfig?: Partial<MatchConfig>): void {
    if (this.disposed) return;
    if (newConfig) {
      this.config = this.cloneConfig({
        ...this.config,
        ...newConfig,
        roster: newConfig.roster ?? this.config.roster,
      });
      this.botDifficulty = this.sanitizeDifficulty(this.config.botDifficulty);
      this.soloMode = this.config.soloMode ?? 'classic';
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
    if (this.arena) {
      this.arena.dispose();
    }
    for (const f of this.fighters) {
      if (f.body.world) this.world.removeBody(f.body);
    }
    for (const w of this.weapons) {
      if (w.body.world) this.world.removeBody(w.body);
    }
    this.fighters = [];
    this.fighterMap.clear();
    this.weapons = [];
    this.pendingEvents = [];
  }
}
