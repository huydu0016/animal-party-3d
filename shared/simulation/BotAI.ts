import type {
  BotDifficulty,
  BotPersonality,
  EmoteType,
  FighterSnapshot,
  GameSnapshot,
  PlayerInput,
} from '../types';
import { DEFAULT_INPUT, normalizeBotDifficulty } from '../constants';
import type { ArenaHandle } from './ArenaBuilder';

interface BotMemory {
  decisionTimer: number;
  actionCooldown: number;
  dropkickCooldown: number;
  jumpCooldown: number;
  emoteCooldown: number;
  defenseCooldown: number;
  guardHoldTimer: number;
  grabHoldTimer: number;
  koMashTimer: number;
  comboFollowups: number;
  comboMode: 'punch' | 'kick';
  strafeSign: number;
  rngState: number;
  lastEnemyStates: Map<string, { alive: boolean; action: string }>;
}

interface DifficultyTuning {
  decisionMin: number;
  decisionRange: number;
  attackMin: number;
  attackRange: number;
  dropkickCd: number;
  dropkickChance: number;
  comboChainChance: number;
  headbuttChance: number;
  koMashInterval: number;
  koHuntRange: number;
  weaponRushBias: number;
  bombAimThreshold: number;
  emoteChance: number;
  sprintWhenChasing: boolean;
  moveThrottle: number;
  missChance: number;
  guardChance: number;
  dodgeChance: number;
  ultChance: number;
}

const DIFFICULTY_TUNING: Record<BotDifficulty, DifficultyTuning> = {
  easy: {
    decisionMin: 1.15,
    decisionRange: 0.75,
    attackMin: 1.75,
    attackRange: 0.85,
    dropkickCd: 8.5,
    dropkickChance: 0.04,
    comboChainChance: 0.0,
    headbuttChance: 0.07,
    koMashInterval: 0.55,
    koHuntRange: 2.2,
    weaponRushBias: 0.22,
    bombAimThreshold: 0.35,
    emoteChance: 0.18,
    sprintWhenChasing: false,
    moveThrottle: 0.68,
    missChance: 0.32,
    guardChance: 0.04,
    dodgeChance: 0.03,
    ultChance: 0.15,
  },
  medium: {
    decisionMin: 0.75,
    decisionRange: 0.55,
    attackMin: 1.15,
    attackRange: 0.6,
    dropkickCd: 4.4,
    dropkickChance: 0.16,
    comboChainChance: 0.45,
    headbuttChance: 0.14,
    koMashInterval: 0.34,
    koHuntRange: 3.4,
    weaponRushBias: 0.8,
    bombAimThreshold: 0.5,
    emoteChance: 0.12,
    sprintWhenChasing: false,
    moveThrottle: 0.84,
    missChance: 0.15,
    guardChance: 0.12,
    dodgeChance: 0.1,
    ultChance: 0.4,
  },
  hard: {
    decisionMin: 0.42,
    decisionRange: 0.34,
    attackMin: 0.66,
    attackRange: 0.36,
    dropkickCd: 2.8,
    dropkickChance: 0.25,
    comboChainChance: 0.68,
    headbuttChance: 0.24,
    koMashInterval: 0.19,
    koHuntRange: 4.8,
    weaponRushBias: 1.6,
    bombAimThreshold: 0.64,
    emoteChance: 0.08,
    sprintWhenChasing: true,
    moveThrottle: 0.94,
    missChance: 0.04,
    guardChance: 0.26,
    dodgeChance: 0.24,
    ultChance: 0.75,
  },
  insane: {
    decisionMin: 0.22,
    decisionRange: 0.16,
    attackMin: 0.34,
    attackRange: 0.18,
    dropkickCd: 1.8,
    dropkickChance: 0.34,
    comboChainChance: 0.85,
    headbuttChance: 0.34,
    koMashInterval: 0.1,
    koHuntRange: 6.2,
    weaponRushBias: 2.6,
    bombAimThreshold: 0.74,
    emoteChance: 0.06,
    sprintWhenChasing: true,
    moveThrottle: 1.0,
    missChance: 0.0,
    guardChance: 0.44,
    dodgeChance: 0.4,
    ultChance: 1.0,
  },
};

export class BotAI {
  private memories = new Map<string, BotMemory>();

  reset(): void {
    this.memories.clear();
  }

  private getMemory(botId: string): BotMemory {
    let mem = this.memories.get(botId);
    if (!mem) {
      let seed = 2166136261;
      for (let i = 0; i < botId.length; i++) {
        seed ^= botId.charCodeAt(i);
        seed = Math.imul(seed, 16777619);
      }
      mem = {
        decisionTimer: 0,
        actionCooldown: 0.45 + ((seed >>> 0) % 5) * 0.12,
        dropkickCooldown: 2.0 + ((seed >>> 0) % 4) * 0.6,
        jumpCooldown: 1.2 + ((seed >>> 0) % 3) * 0.5,
        emoteCooldown: 3.0 + ((seed >>> 0) % 5) * 1.1,
        defenseCooldown: 0,
        guardHoldTimer: 0,
        grabHoldTimer: 0,
        koMashTimer: 0,
        comboFollowups: 0,
        comboMode: 'punch',
        strafeSign: (seed & 1) === 0 ? 1 : -1,
        rngState: (seed >>> 0) || 123456789,
        lastEnemyStates: new Map(),
      };
      this.memories.set(botId, mem);
    }
    return mem;
  }

  private nextRand(mem: BotMemory): number {
    let x = mem.rngState;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    mem.rngState = x >>> 0;
    return mem.rngState / 4294967296;
  }

  computeInput(
    bot: FighterSnapshot,
    snapshot: GameSnapshot,
    arena: ArenaHandle,
    dt: number,
    difficulty: BotDifficulty = 'medium',
  ): PlayerInput {
    if (!bot.alive || snapshot.phase !== 'playing' || bot.isDummy || bot.action === 'downed') {
      return { ...DEFAULT_INPUT };
    }

    const mem = this.getMemory(bot.id);
    const safeDifficulty = normalizeBotDifficulty(difficulty);
    const tuning = DIFFICULTY_TUNING[safeDifficulty];
    const personality: BotPersonality = bot.personality ?? 'brawler';

    mem.decisionTimer -= dt;
    const isDecisionTick = mem.decisionTimer <= 0;
    mem.actionCooldown = Math.max(0, mem.actionCooldown - dt);
    mem.dropkickCooldown = Math.max(0, mem.dropkickCooldown - dt);
    mem.jumpCooldown = Math.max(0, mem.jumpCooldown - dt);
    mem.emoteCooldown = Math.max(0, mem.emoteCooldown - dt);
    mem.defenseCooldown = Math.max(0, mem.defenseCooldown - dt);
    mem.guardHoldTimer = Math.max(0, mem.guardHoldTimer - dt);

    if (isDecisionTick) {
      mem.decisionTimer = tuning.decisionMin + this.nextRand(mem) * tuning.decisionRange;
      if (this.nextRand(mem) < 0.35) {
        mem.strafeSign *= -1;
      }
    }

    // Check recent nearby enemy KO / elimination events for reactive emotes (mutate cached state in-place)
    let nearbyHeavyOutcome = false;
    for (let i = 0; i < snapshot.fighters.length; i++) {
      const f = snapshot.fighters[i];
      if (f.id === bot.id) continue;
      const prev = mem.lastEnemyStates.get(f.id);
      if (prev) {
        if (
          ((prev.alive && !f.alive) || (prev.action !== 'ko' && f.action === 'ko')) &&
          this.distXZ(bot, f) <= 4.5
        ) {
          nearbyHeavyOutcome = true;
        }
        prev.alive = f.alive;
        prev.action = f.action;
      } else {
        mem.lastEnemyStates.set(f.id, { alive: f.alive, action: f.action });
      }
    }

    // 0. Ledge grab -> climb right back up!
    if (bot.action === 'ledge_grab' || bot.ledgeGrabbing) {
      return {
        ...DEFAULT_INPUT,
        grab: true,
        jump: true,
      };
    }

    // 1. KO / Frozen / Grabbed state: mash jump & movement to wake or escape faster
    let struggleJump = false;
    if (bot.action === 'ko' || (bot.frozenTimer ?? 0) > 0 || bot.grabbedById) {
      mem.koMashTimer -= dt;
      const mash = mem.koMashTimer <= 0;
      if (mash) {
        mem.koMashTimer = tuning.koMashInterval * (0.85 + this.nextRand(mem) * 0.3);
      }
      const angle = mem.rngState * 0.001;
      if (bot.action === 'ko' || (bot.frozenTimer ?? 0) > 0) {
        return {
          ...DEFAULT_INPUT,
          moveX: Math.cos(angle),
          moveZ: Math.sin(angle),
          jump: mash,
        };
      }
      struggleJump = mash;
    }

    let moveX = 0;
    let moveZ = 0;
    let sprint = false;
    let jump = struggleJump;
    let punch = false;
    let grab = false;
    let dropkick = false;
    let headbutt = false;
    let dodge = false;
    let guard = false;
    let ult = false;
    let emote: EmoteType | null = null;

    if (bot.hp < 35 && mem.emoteCooldown <= 0 && this.nextRand(mem) < 0.35) {
      emote = 'help';
      mem.emoteCooldown = 7.0 + this.nextRand(mem) * 4.0;
    } else if (nearbyHeavyOutcome && mem.emoteCooldown <= 0 && this.nextRand(mem) < 0.65) {
      const choices: EmoteType[] = ['dance', 'wave', 'angry'];
      emote = choices[Math.floor(this.nextRand(mem) * choices.length)];
      mem.emoteCooldown = 7.0 + this.nextRand(mem) * 4.0;
    }

    const enemies: FighterSnapshot[] = [];
    for (let i = 0; i < snapshot.fighters.length; i++) {
      const f = snapshot.fighters[i];
      if (f.id !== bot.id && f.alive && !(bot.team && f.team && bot.team === f.team)) {
        enemies.push(f);
      }
    }
    const nearestEnemy = this.findClosestFighter(bot, enemies, snapshot.fighters.length >= 7);

    const huntRadius =
      personality === 'grappler'
        ? Math.max(7.0, tuning.koHuntRange * 1.4)
        : tuning.koHuntRange;
    let koEnemy: FighterSnapshot | null = null;
    let koBestDist = Infinity;
    let bruisedEnemy: FighterSnapshot | null = null;
    let bruisedBestDist = Infinity;
    const checkBruised = personality === 'grappler';
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (e.grabbedById) continue;
      const d = this.distXZ(bot, e);
      if (e.action === 'ko') {
        if (d <= huntRadius && d < koBestDist && arena.isOverSafeGround(e.x, e.z, 0.15)) {
          koBestDist = d;
          koEnemy = e;
        }
      } else if (checkBruised && e.hp <= 55 && d <= 7.0 && d < bruisedBestDist) {
        bruisedBestDist = d;
        bruisedEnemy = e;
      }
    }

    const safeAnchor = this.getSafeAnchor(bot, snapshot, arena);

    // 2. Carrying a KO'd opponent -> walk toward nearest edge (without walking off!) and toss them off!
    if (bot.action === 'carrying' && bot.grabTargetId) {
      const edgeDir = this.findNearestEdgeDirection(bot, arena);
      const nearLip = !arena.isOverSafeGround(
        bot.x + edgeDir.dx * 2.1,
        bot.z + edgeDir.dz * 2.1,
        0,
      );
      const tooCloseToEdge = !arena.isOverSafeGround(bot.x, bot.z, 0.65);

      if (tooCloseToEdge) {
        moveX = -edgeDir.dx;
        moveZ = -edgeDir.dz;
      } else {
        moveX = edgeDir.dx;
        moveZ = edgeDir.dz;
      }

      const fx = Math.sin(bot.facing);
      const fz = Math.cos(bot.facing);
      const facingEdge = fx * edgeDir.dx + fz * edgeDir.dz > 0.45;

      if ((nearLip || tooCloseToEdge) && facingEdge) {
        grab = false;
        punch = true;
      } else {
        grab = true;
      }

      return {
        ...DEFAULT_INPUT,
        moveX,
        moveZ,
        sprint: safeDifficulty === 'insane' && !tooCloseToEdge && bot.stamina > 25,
        jump,
        punch,
        grab,
      };
    }

    // 3. Holding a ticking bomb -> aim at nearest enemy and throw before it explodes!
    if (bot.weaponType === 'bomb' && bot.weaponId) {
      const bomb = snapshot.weapons.find((w) => w.id === bot.weaponId);
      const fuse = bomb ? bomb.fuseTimer : 2.0;

      if (nearestEnemy) {
        const dx = nearestEnemy.x - bot.x;
        const dz = nearestEnemy.z - bot.z;
        const dist = Math.hypot(dx, dz) || 1;
        moveX = dx / dist;
        moveZ = dz / dist;
        sprint = dist > 3.6;

        const fx = Math.sin(bot.facing);
        const fz = Math.cos(bot.facing);
        const aimed = (fx * dx + fz * dz) / dist > tuning.bombAimThreshold;
        const urgentFuse = personality === 'trickster' ? 2.6 : 2.2;
        if ((fuse < urgentFuse || dist < 4.5) && aimed) {
          punch = true;
        }
      } else if (fuse < 2.0) {
        moveX = bot.x >= 0 ? 1 : -1;
        moveZ = 0;
        punch = true;
      }

      const safe = this.applyEdgeAndHazardSafety(
        bot,
        moveX,
        moveZ,
        sprint,
        jump,
        snapshot,
        arena,
        safeAnchor,
      );
      return {
        ...DEFAULT_INPUT,
        moveX: safe.moveX,
        moveZ: safe.moveZ,
        sprint: safe.sprint,
        jump: safe.jump,
        punch,
      };
    }

    // 4. Active grapple with awake opponent
    if (bot.action === 'grabbing' && bot.grabTargetId) {
      mem.grabHoldTimer += dt;
      if (mem.grabHoldTimer > 0.45) {
        mem.grabHoldTimer = 0;
        grab = false;
        punch = true;
      } else {
        grab = true;
      }
      const edgeDir = this.findNearestEdgeDirection(bot, arena);
      const safe = this.applyEdgeAndHazardSafety(
        bot,
        edgeDir.dx,
        edgeDir.dz,
        false,
        false,
        snapshot,
        arena,
        safeAnchor,
      );
      return {
        ...DEFAULT_INPUT,
        moveX: safe.moveX,
        moveZ: safe.moveZ,
        grab,
        punch,
      };
    } else {
      mem.grabHoldTimer = 0;
    }

    // 5. Map Hazard Priority Overrides
    let hazardUrgent = false;

    if (snapshot.hazard.map === 'submarine') {
      const h = snapshot.hazard;
      if ((h.waterLevel > -0.3 || h.rising) && bot.y < 2.75) {
        hazardUrgent = true;
        const side = bot.x >= 0 ? 1 : -1;
        let tx = 0;
        let tz = 0;

        if (bot.y < 0.72) {
          if (Math.abs(bot.z) > 1.25 && Math.abs(bot.x) < 3.1) {
            tx = side * 4.7;
            tz = 0;
          } else {
            tx = side * 3.35;
            tz = 0;
            if (Math.abs(bot.x - side * 3.4) < 1.25 && Math.abs(bot.z) < 1.45) {
              jump = true;
            }
          }
        } else if (bot.y < 1.72) {
          tx = side * 2.5;
          tz = 0;
          if (Math.abs(bot.x - side * 2.55) < 1.2 && Math.abs(bot.z) < 1.4) {
            jump = true;
          }
        } else {
          tx = 0;
          tz = 0;
          if (Math.abs(bot.x) < 2.8 && Math.abs(bot.z) < 1.55) {
            jump = true;
          }
        }

        const dx = tx - bot.x;
        const dz = tz - bot.z;
        const len = Math.hypot(dx, dz) || 1;
        moveX = dx / len;
        moveZ = dz / len;
        sprint = bot.stamina > 18;
      }
    } else if (snapshot.hazard.map === 'iceberg') {
      const onSolid = arena.isOverSafeGround(bot.x, bot.z, 0.2);
      if (!onSolid) {
        hazardUrgent = true;
        const dx = safeAnchor.x - bot.x;
        const dz = safeAnchor.z - bot.z;
        const len = Math.hypot(dx, dz) || 1;
        moveX = dx / len;
        moveZ = dz / len;
        sprint = bot.stamina > 20;
        const r = Math.hypot(bot.x, bot.z);
        if (r > 4.8 && r < 6.9) {
          jump = true;
        }
      }
    } else if (snapshot.hazard.map === 'train') {
      const h = snapshot.hazard;
      if ((h.tunnelActive || h.warning !== null) && bot.y > 0.7) {
        hazardUrgent = true;
        const dx = 0 - bot.x;
        const dz = (bot.z >= 0 ? 1.5 : -1.5) - bot.z;
        const len = Math.hypot(dx, dz) || 1;
        moveX = dx / len;
        moveZ = dz / len;
        sprint = bot.stamina > 15;
        if (bot.grounded) {
          jump = true;
        }
      }
    } else if (snapshot.hazard.map === 'volcano') {
      for (const g of snapshot.hazard.geysers) {
        if (g.state === 'idle') continue;
        const dx = bot.x - g.x;
        const dz = bot.z - g.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 3.2) {
          hazardUrgent = true;
          const d = dist || 1;
          moveX = dx / d;
          moveZ = dz / d;
          sprint = bot.stamina > 15;
          if (dist < 2.2 && bot.grounded) {
            jump = true;
          }
          break;
        }
      }
    } else if (snapshot.hazard.map === 'hotpot') {
      const h = snapshot.hazard;
      if (h.boilSide && h.steamIntensity > 0.45 && !arena.isOverSafeGround(bot.x, bot.z, 0.55)) {
        const onSide =
          h.boilSide === 'both' ||
          (h.boilSide === 'left' && bot.x < -0.5) ||
          (h.boilSide === 'right' && bot.x > 0.5);
        if (onSide) {
          hazardUrgent = true;
          const dx = safeAnchor.x - bot.x;
          const dz = safeAnchor.z - bot.z;
          const len = Math.hypot(dx, dz) || 1;
          moveX = dx / len;
          moveZ = dz / len;
          sprint = bot.stamina > 18;
        }
      }
    } else if (snapshot.hazard.map === 'blackhole') {
      const bh = snapshot.hazard;
      if ((bh.phase === 'warning' || bh.phase === 'sucking') && snapshot.mapProps) {
        let bestPillar = null;
        let bestDist = Infinity;
        for (const p of snapshot.mapProps) {
          if (p.kind !== 'anchor_pillar') continue;
          const d = Math.hypot(p.x - bot.x, p.z - bot.z);
          if (d < bestDist) {
            bestDist = d;
            bestPillar = p;
          }
        }
        if (bestPillar) {
          hazardUrgent = true;
          if (bestDist <= 1.55 && !bot.exhausted && bot.stamina > 3) {
            grab = true;
            moveX = (bestPillar.x - bot.x) * 0.25;
            moveZ = (bestPillar.z - bot.z) * 0.25;
          } else {
            const dx = bestPillar.x - bot.x;
            const dz = bestPillar.z - bot.z;
            const len = Math.hypot(dx, dz) || 1;
            moveX = dx / len;
            moveZ = dz / len;
            sprint = bot.stamina > 14 && !bot.exhausted;
          }
        }
      }
    } else if (snapshot.hazard.map === 'studio') {
      if (snapshot.hazard.phase !== 'calm' && Math.hypot(bot.x, bot.z) < 4.8 && bot.y < 0.85) {
        hazardUrgent = true;
        const targetX = bot.x >= 0 ? 6.8 : -6.8;
        const targetZ = -3.8;
        const dx = targetX - bot.x;
        const dz = targetZ - bot.z;
        const d = Math.hypot(dx, dz) || 1;
        moveX = dx / d;
        moveZ = dz / d;
        sprint = bot.stamina > 12 && !bot.exhausted;
      }
    } else if (snapshot.hazard.map === 'north_pole') {
      const np = snapshot.hazard;
      if (np.blizzardActive && (bot.chillProgress ?? 0) > 0.35) {
        const distCenter = Math.hypot(bot.x, bot.z);
        if (distCenter > np.hearthRadius - 0.6) {
          hazardUrgent = true;
          // Target warm ring r ~ 2.2 around central hearth plinth avoiding central 0.72m firebox pillar
          const len = distCenter || 1;
          const tx = (bot.x / len) * 2.2;
          const tz = (bot.z / len) * 2.2;
          const dx = tx - bot.x;
          const dz = tz - bot.z;
          const d = Math.hypot(dx, dz) || 1;
          moveX = dx / d;
          moveZ = dz / d;
          sprint = bot.stamina > 16 && !bot.exhausted;
        }
      }
    }

    // 5a-2. Cold-water swim climb-out & Deadly Green Poison Fog retreat
    if (bot.swimming) {
      hazardUrgent = true;
      const dx = safeAnchor.x - bot.x;
      const dz = safeAnchor.z - bot.z;
      const len = Math.hypot(dx, dz) || 1;
      moveX = dx / len;
      moveZ = dz / len;
      const nearDeck = arena.isOverSafeGround(
        bot.x + (dx / len) * 1.85,
        bot.z + (dz / len) * 1.85,
        0,
      );
      if (nearDeck) {
        grab = true;
        jump = true;
      }
    } else if (snapshot.fogRadius != null) {
      const kCenter = arena.getKothCenter();
      const distC = Math.hypot(bot.x - kCenter.x, bot.z - kCenter.z);
      if (distC > snapshot.fogRadius - 1.35) {
        hazardUrgent = true;
        const dx = kCenter.x - bot.x;
        const dz = kCenter.z - bot.z;
        const len = Math.hypot(dx, dz) || 1;
        moveX = dx / len;
        moveZ = dz / len;
        sprint = bot.stamina > 16 && !bot.exhausted;
      }
    }

    // 5b. Ticking Bomb & Armed Banana Trap Evasion
    let bombDanger = false;
    if (!hazardUrgent) {
      let closestBombDist = 4.2;
      let dangerBomb = null;
      for (const w of snapshot.weapons) {
        if (w.holderId || w.type !== 'bomb' || w.fuseTimer <= 0 || w.fuseTimer >= 2.2) {
          continue;
        }
        const d = this.distXZ(bot, w);
        if (d < closestBombDist) {
          closestBombDist = d;
          dangerBomb = w;
        }
      }
      if (dangerBomb) {
        bombDanger = true;
        const dx = bot.x - dangerBomb.x;
        const dz = bot.z - dangerBomb.z;
        const dist = Math.hypot(dx, dz) || 1;
        moveX = dx / dist;
        moveZ = dz / dist;
        sprint = bot.stamina > 15;
        if (dist < 2.2) {
          jump = true;
        }
      } else if (snapshot.projectiles && snapshot.projectiles.length > 0) {
        for (const p of snapshot.projectiles) {
          if (p.kind !== 'banana_trap' || !p.armed) continue;
          const dx = bot.x - p.x;
          const dz = bot.z - p.z;
          const dist = Math.hypot(dx, dz);
          if (dist < 1.85 && Math.abs(bot.y - p.y) < 1.2) {
            bombDanger = true;
            const d = dist || 1;
            moveX = dx / d;
            moveZ = dz / d;
            if (dist < 1.35 && bot.grounded) {
              jump = true;
            }
            break;
          }
        }
      }
    }

    // 6. Mode-specific Goals: Soccer / Hockey / Candy Heist / KOTH / KO toss / weapon pickup / combat
    const activeMode = snapshot.cupRoundMode ?? snapshot.gameMode;
    if (!hazardUrgent && !bombDanger) {
      const ball =
        activeMode === 'soccer' || activeMode === 'hockey' ? snapshot.ball : null;
      const candies = activeMode === 'candy_heist' ? snapshot.candies : null;
      const koth = activeMode === 'koth' ? snapshot.koth : null;

      if (ball) {
        const isHockey = activeMode === 'hockey';
        const oppGoalX =
          bot.team === 'blue' ? (isHockey ? -13.2 : -12.8) : isHockey ? 13.2 : 12.8;
        const bGx = oppGoalX - ball.x;
        const bGz = 0 - ball.z;
        const bGLen = Math.hypot(bGx, bGz) || 1;
        const dirGoalX = bGx / bGLen;
        const dirGoalZ = bGz / bGLen;

        const dBotBallX = ball.x - bot.x;
        const dBotBallZ = ball.z - bot.z;
        const distBall = Math.hypot(dBotBallX, dBotBallZ) || 0.001;
        const behindDot = (dBotBallX * dirGoalX + dBotBallZ * dirGoalZ) / distBall;

        let targetX = ball.x - dirGoalX * 1.45;
        let targetZ = ball.z - dirGoalZ * 1.45;
        if (behindDot < 0.25 && distBall < 3.0) {
          // Loop around ball rather than knocking it toward own goal
          const sideSign = bot.z >= ball.z ? 1 : -1;
          targetX = ball.x - dirGoalX * 2.1;
          targetZ = Math.max(-6.2, Math.min(6.2, ball.z + sideSign * 2.1));
        } else if (distBall <= 1.85 && behindDot >= 0.25) {
          targetX = ball.x + dirGoalX * 0.45;
          targetZ = ball.z + dirGoalZ * 0.45;
        }

        const dx = targetX - bot.x;
        const dz = targetZ - bot.z;
        const dLen = Math.hypot(dx, dz) || 1;
        moveX = dx / dLen;
        moveZ = dz / dLen;
        sprint = distBall > 2.3 && bot.stamina > 24;

        const fx = Math.sin(bot.facing);
        const fz = Math.cos(bot.facing);
        const facingBall = (fx * dBotBallX + fz * dBotBallZ) / distBall > 0.35;
        if (distBall <= 2.4 && facingBall && mem.actionCooldown <= 0) {
          const r = this.nextRand(mem);
          if (behindDot > 0.45 && r < 0.28) {
            headbutt = true;
            mem.actionCooldown = tuning.attackMin + 0.3;
          } else if (behindDot > 0.55 && mem.dropkickCooldown <= 0 && r < 0.45) {
            dropkick = true;
            mem.actionCooldown = tuning.attackMin + 0.4;
            mem.dropkickCooldown = tuning.dropkickCd;
          } else {
            punch = true;
            mem.actionCooldown = tuning.attackMin + 0.15;
          }
        } else if (
          nearestEnemy &&
          this.distXZ(bot, nearestEnemy) < 1.85 &&
          distBall > 4.0 &&
          mem.actionCooldown <= 0
        ) {
          punch = true;
          mem.actionCooldown = tuning.attackMin + 0.25;
        }
      } else if (candies && candies.length > 0 && !bot.weaponId) {
        const myCandy = candies.find((cd) => cd.carrierIds.includes(bot.id));
        if (myCandy) {
          const hopperX = bot.team === 'blue' ? 10.8 : -10.8;
          const dx = hopperX - bot.x;
          const dz = 0 - bot.z;
          const dist = Math.hypot(dx, dz) || 1;
          moveX = dx / dist;
          moveZ = dz / dist;
          grab = true;
          sprint = false;
        } else {
          // Prioritize golden_cake or candy already carried by a teammate for 1.30x co-op speed
          let bestCandy = candies[0];
          let bestScore = -Infinity;
          for (const cd of candies) {
            const d = Math.hypot(cd.x - bot.x, cd.z - bot.z);
            const hasTeammate = cd.carrierIds.some((cid) => {
              const cf = snapshot.fighters.find((f) => f.id === cid);
              return cf && cf.team && cf.team === bot.team;
            });
            const score = cd.points * 3.5 + (hasTeammate ? 4.5 : 0) - d;
            if (score > bestScore) {
              bestScore = score;
              bestCandy = cd;
            }
          }
          const dx = bestCandy.x - bot.x;
          const dz = bestCandy.z - bot.z;
          const dist = Math.hypot(dx, dz) || 1;
          moveX = dx / dist;
          moveZ = dz / dist;
          sprint = dist > 2.2 && bot.stamina > 22 && !bot.exhausted;
          if (dist <= 1.95) {
            grab = true;
          }
        }
      } else if (snapshot.boss && snapshot.boss.hp > 0) {
        const b = snapshot.boss;
        const downedAlly = snapshot.fighters.find(
          (f) => f.id !== bot.id && f.alive && f.action === 'downed',
        );

        let dodgeBossDanger = false;
        for (const tl of b.telegraphs) {
          if (tl.kind === 'laser' && tl.danger) {
            const ang = tl.angle ?? 0;
            const ux = Math.sin(ang);
            const uz = Math.cos(ang);
            const dx = bot.x - tl.x;
            const dz = bot.z - tl.z;
            const along = dx * ux + dz * uz;
            const perp = Math.abs(-dx * uz + dz * ux);
            if (along >= 0 && along <= (tl.length ?? 12) && perp <= tl.radius + 1.1) {
              if (bot.grounded) jump = true;
              if (this.nextRand(mem) < Math.max(0.25, tuning.dodgeChance)) {
                dodge = true;
              }
              dodgeBossDanger = true;
              break;
            }
          } else if (Math.hypot(bot.x - tl.x, bot.z - tl.z) <= tl.radius + 0.8 && tl.progress > 0.35) {
            const dx = bot.x - tl.x;
            const dz = bot.z - tl.z;
            const d = Math.hypot(dx, dz) || 1;
            moveX = dx / d;
            moveZ = dz / d;
            sprint = bot.stamina > 12;
            dodgeBossDanger = true;
            break;
          }
        }

        if (!dodgeBossDanger && downedAlly) {
          const dx = downedAlly.x - bot.x;
          const dz = downedAlly.z - bot.z;
          const d = Math.hypot(dx, dz) || 1;
          moveX = dx / d;
          moveZ = dz / d;
          sprint = d > 2.2 && bot.stamina > 20;
          if ((downedAlly.y - bot.y > 0.35 || (snapshot.hazard.map === 'volcano' && d > 2.1)) && bot.grounded) {
            jump = true;
          }
          if (d <= 2.1 && Math.abs(downedAlly.y - bot.y) <= 0.65) {
            moveX = 0;
            moveZ = 0;
            grab = true;
          }
        } else if (!dodgeBossDanger) {
          const incomingOrb = snapshot.projectiles?.find(
            (p) =>
              p.kind === 'boss_orb' &&
              p.ownerId === '__boss__' &&
              Math.hypot(p.x - bot.x, p.z - bot.z) < 2.2,
          );
          if (incomingOrb && this.nextRand(mem) < Math.max(0.15, tuning.guardChance)) {
            guard = true;
          } else if (!incomingOrb) {
            const dx = b.x - bot.x;
            const dz = b.z - bot.z;
            const d = Math.hypot(dx, dz) || 1;
            if (d > 2.75) {
              moveX = dx / d;
              moveZ = dz / d;
              sprint = d > 5.0 && bot.stamina > 25 && !bot.exhausted;
              if (snapshot.hazard.map === 'volcano' && d < 4.8 && bot.y < 1.25 && bot.grounded) {
                jump = true;
              }
            }
            if (d <= 4.2 && mem.actionCooldown <= 0) {
              if (this.nextRand(mem) >= tuning.missChance) {
                punch = true;
              }
              if ((bot.ultCharge ?? 0) >= 100 && isDecisionTick && this.nextRand(mem) < tuning.ultChance) {
                ult = true;
              }
              mem.actionCooldown = tuning.attackMin + this.nextRand(mem) * tuning.attackRange;
            }
          }
        }
      } else if (activeMode === 'obstacle_race' || snapshot.hazard.map === 'gauntlet') {
        let targetX = 0;
        const targetZ = -35;
        if (bot.z <= -4.5 && bot.z >= -23 && snapshot.destructibleTiles) {
          const aheadPanes = snapshot.destructibleTiles.filter(
            (t) => t.glass && !t.broken && t.z < bot.z + 0.5,
          );
          if (aheadPanes.length > 0) {
            aheadPanes.sort((a, b) => b.z - a.z);
            const rowPane = aheadPanes.find((p) => p.hp > 500) ?? aheadPanes[0];
            targetX = rowPane.x;
          }
        } else if (bot.z < -22 && bot.z > -27) {
          targetX = bot.x >= 0 ? 2.6 : -2.6;
        }
        const dx = targetX - bot.x;
        const dz = targetZ - bot.z;
        const d = Math.hypot(dx, dz) || 1;
        moveX = dx / d;
        moveZ = dz / d;
        sprint = bot.stamina > 10 && !bot.exhausted;

        // Jump sweepers & platform gaps
        const nearSweeper = Math.abs(bot.z - 21.0) < 2.1 || Math.abs(bot.z - 15.0) < 2.1;
        const nearGap = bot.grounded && !arena.isOverSafeGround(bot.x, bot.z - 1.5, 0.05);
        if ((nearSweeper || nearGap) && bot.grounded) {
          jump = true;
        }
      } else {
        const distToKoth = koth ? Math.hypot(koth.x - bot.x, koth.z - bot.z) : 0;
        const mustRushKoth =
          koth !== null &&
          koth !== undefined &&
          (distToKoth > koth.radius * 0.72 || Math.abs(bot.y - koth.y) > 1.35);

        const weaponScanRadius =
          personality === 'trickster' ? 14.5 : safeDifficulty === 'insane' ? 11.5 : 10.0;
        const weaponTarget = !bot.weaponId
          ? this.findBestWeapon(bot, snapshot, arena, mustRushKoth ? 3.5 : weaponScanRadius)
          : null;

        const wantWeaponNow =
          weaponTarget !== null &&
          (personality === 'trickster'
            ? !nearestEnemy ||
              this.distXZ(bot, weaponTarget) < this.distXZ(bot, nearestEnemy) + 3.2
            : personality === 'brawler'
              ? this.distXZ(bot, weaponTarget) <= 3.6 &&
                (!nearestEnemy || this.distXZ(bot, nearestEnemy) > 2.2)
              : !nearestEnemy ||
                this.distXZ(bot, weaponTarget) <
                  Math.min(6.5, this.distXZ(bot, nearestEnemy) + tuning.weaponRushBias));

        if (mustRushKoth && koth && (!wantWeaponNow || !weaponTarget || this.distXZ(bot, weaponTarget) > 3.2)) {
          const dx = koth.x - bot.x;
          const dz = koth.z - bot.z;
          const dist = Math.hypot(dx, dz) || 1;
          moveX = dx / dist;
          moveZ = dz / dist;
          sprint = dist > 2.4 && bot.stamina > 22;

          if (snapshot.map === 'submarine' && koth.y - bot.y > 0.65) {
            const side = bot.x >= 0 ? 1 : -1;
            const stepX = bot.y < 0.72 ? side * 3.35 : bot.y < 1.72 ? side * 2.5 : 0;
            const sdx = stepX - bot.x;
            const sdz = 0 - bot.z;
            const sLen = Math.hypot(sdx, sdz) || 1;
            moveX = sdx / sLen;
            moveZ = sdz / sLen;
            if (Math.hypot(sdx, sdz) < 1.35) {
              jump = true;
            }
          } else if (koth.y - bot.y > 0.45 && dist < 3.6 && bot.grounded) {
            jump = true;
          }

          if (
            nearestEnemy &&
            this.distXZ(bot, nearestEnemy) <= 1.85 &&
            mem.actionCooldown <= 0
          ) {
            punch = true;
            mem.actionCooldown = tuning.attackMin + 0.15;
          }
        } else if (koEnemy && !bot.weaponId) {
          const dx = koEnemy.x - bot.x;
          const dz = koEnemy.z - bot.z;
          const dist = Math.hypot(dx, dz) || 1;
          moveX = dx / dist;
          moveZ = dz / dist;
          sprint =
            (tuning.sprintWhenChasing ||
              (safeDifficulty !== 'easy' && personality === 'grappler') ||
              (safeDifficulty === 'medium' && dist > 6.5)) &&
            dist > 2.0 &&
            bot.stamina > 22;
          if (dist <= 1.68) {
            grab = true;
          }
        } else if (wantWeaponNow && weaponTarget) {
          const dx = weaponTarget.x - bot.x;
          const dz = weaponTarget.z - bot.z;
          const dist = Math.hypot(dx, dz) || 1;
          moveX = dx / dist;
          moveZ = dz / dist;
          sprint =
            (tuning.sprintWhenChasing ||
              (safeDifficulty !== 'easy' && personality === 'trickster') ||
              (safeDifficulty === 'medium' && dist > 6.5)) &&
            dist > 2.4 &&
            bot.stamina > 25;
          if (dist <= 1.72) {
            grab = true;
          }
        } else if (bruisedEnemy && !bot.weaponId && this.distXZ(bot, bruisedEnemy) <= 1.72) {
          const dx = bruisedEnemy.x - bot.x;
          const dz = bruisedEnemy.z - bot.z;
          const dist = Math.hypot(dx, dz) || 1;
          moveX = dx / dist;
          moveZ = dz / dist;
          grab = true;
        } else if (nearestEnemy) {
          const chaseTarget = bruisedEnemy ?? nearestEnemy;
          let targetX = chaseTarget.x;
          let targetZ = chaseTarget.z;

          // Bridge-aware pathing across Twin Pirate Ships or Hotpot Islands
          if (snapshot.map === 'pirate' && bot.x * chaseTarget.x < -4.0) {
            const useSouth = Math.abs(bot.z - 3.6) < Math.abs(bot.z + 2.6);
            targetX = 0;
            targetZ = useSouth ? 3.6 : -2.6;
          } else if (
            snapshot.map === 'hotpot' &&
            !arena.isOverSafeGround((bot.x + chaseTarget.x) * 0.5, (bot.z + chaseTarget.z) * 0.5, 0)
          ) {
            const bridgeZ = bot.z >= 0 ? 3.6 : -3.6;
            const bridgeX = bot.x < 0 ? -2.2 : 2.2;
            targetX = Math.abs(bot.x) > 7.5 ? (bot.x < 0 ? -8.2 : 8.2) : bridgeX;
            targetZ = Math.abs(bot.x) > 7.5 ? 0 : bridgeZ;
          }

          const dx = targetX - bot.x;
          const dz = targetZ - bot.z;
          const dist = Math.hypot(dx, dz) || 1;
          const enemyDist = Math.hypot(chaseTarget.x - bot.x, chaseTarget.z - bot.z) || 1;

          // Interactive cannon / hazard button near bot
          if (snapshot.mapProps && mem.actionCooldown <= 0) {
            for (const prop of snapshot.mapProps) {
              if (prop.cooldown > 0 || prop.kind === 'jump_pad') continue;
              if (Math.hypot(prop.x - bot.x, prop.z - bot.z) < 1.65) {
                const allowHazardBtn =
                  safeDifficulty === 'hard' ||
                  safeDifficulty === 'insane' ||
                  (safeDifficulty === 'medium' && this.nextRand(mem) < 0.5);
                if (prop.kind === 'cannon' || (prop.kind === 'hazard_button' && allowHazardBtn)) {
                  punch = true;
                  mem.actionCooldown = tuning.attackMin + 0.3;
                  break;
                }
              }
            }
          }

          // Smart defensive dodge/guard against enemy heavy charges or dropkicks
          if (mem.guardHoldTimer > 0 && (bot.guardHp ?? 100) > 15 && !bot.weaponId) {
            guard = true;
          } else if (
            !bot.weaponId &&
            enemyDist < 2.8 &&
            mem.defenseCooldown <= 0 &&
            (chaseTarget.action === 'charge' ||
              chaseTarget.action === 'dropkick' ||
              chaseTarget.action === 'headbutt')
          ) {
            mem.defenseCooldown = 0.35 + this.nextRand(mem) * 0.25;
            const dodgeProb =
              personality === 'acrobat'
                ? Math.min(0.65, tuning.dodgeChance * 1.45)
                : tuning.dodgeChance;
            const defRoll = this.nextRand(mem);
            if (bot.stamina > 18 && mem.actionCooldown <= 0 && defRoll < dodgeProb) {
              dodge = true;
              mem.actionCooldown = Math.max(0.65, tuning.attackMin);
            } else if ((bot.guardHp ?? 100) > 20 && defRoll < dodgeProb + tuning.guardChance) {
              guard = true;
              mem.guardHoldTimer = 0.35;
            }
          }

          const strafeWeight =
            personality === 'acrobat'
              ? 0.48
              : personality === 'brawler'
                ? 0.14
                : 0.28;
          const perpX = (-dz / dist) * mem.strafeSign * strafeWeight;
          const perpZ = (dx / dist) * mem.strafeSign * strafeWeight;
          const vx = dx / dist + (dist < 2.6 ? perpX : 0);
          const vz = dz / dist + (dist < 2.6 ? perpZ : 0);
          const vLen = Math.hypot(vx, vz) || 1;
          moveX = vx / vLen;
          moveZ = vz / vLen;

          sprint =
            bot.stamina > 32 &&
            ((tuning.sprintWhenChasing && dist > (safeDifficulty === 'insane' ? 2.5 : 3.5)) ||
              (safeDifficulty === 'medium' && dist > 6.5));

          // Playful chill pause/emote when far away
          if (
            !emote &&
            mem.emoteCooldown <= 0 &&
            dist > 3.2 &&
            this.nextRand(mem) < tuning.emoteChance * dt * 2.5
          ) {
            emote = safeDifficulty === 'easy' ? 'wave' : 'dance';
            mem.emoteCooldown = 8.0 + this.nextRand(mem) * 5.0;
          }

          // Acrobat bouncy hops
          if (
            personality === 'acrobat' &&
            bot.grounded &&
            mem.jumpCooldown <= 0 &&
            dist > 2.2 &&
            arena.isOverSafeGround(bot.x + moveX * 1.8, bot.z + moveZ * 1.8, 0.35)
          ) {
            jump = true;
            mem.jumpCooldown = 1.6 + this.nextRand(mem) * 1.2;
          }

          // Submarine tower elevation gap jump when chasing
          if (
            snapshot.map === 'submarine' &&
            chaseTarget.y - bot.y > 0.65 &&
            dist < 3.0 &&
            mem.actionCooldown <= 0
          ) {
            jump = true;
          }

          // Combat attacks scaled by weapon type, difficulty & personality
          const isRangedWeapon =
            bot.weaponType === 'freeze' ||
            bot.weaponType === 'plunger' ||
            bot.weaponType === 'sticky_bomb';
          const isBlower = bot.weaponType === 'leaf_blower';
          const attackRange = isRangedWeapon
            ? 8.5
            : isBlower
              ? 5.0
              : bot.weaponType === 'taser'
                ? 3.1
                : bot.weaponType === 'shovel' || bot.weaponType === 'nunchucks'
                  ? 2.35
                  : bot.weaponType
                    ? 2.15
                    : 1.75;

          if (isBlower && enemyDist <= attackRange && Math.abs(chaseTarget.y - bot.y) < 1.7) {
            const edx = chaseTarget.x - bot.x;
            const edz = chaseTarget.z - bot.z;
            const fx = Math.sin(bot.facing);
            const fz = Math.cos(bot.facing);
            if ((fx * edx + fz * edz) / enemyDist > 0.3) {
              punch = true;
            }
          } else if (mem.actionCooldown <= 0) {
            const edx = chaseTarget.x - bot.x;
            const edz = chaseTarget.z - bot.z;
            const fx = Math.sin(bot.facing);
            const fz = Math.cos(bot.facing);
            const alignDot = (fx * edx + fz * edz) / enemyDist;
            const aligned = alignDot > (isRangedWeapon ? 0.72 : 0.35);

            const headbuttWeight =
              personality === 'brawler'
                ? tuning.headbuttChance * 1.45
                : tuning.headbuttChance;
            const dropkickWeight =
              personality === 'acrobat'
                ? tuning.dropkickChance * 2.1
                : tuning.dropkickChance;
            const dropkickReset =
              personality === 'acrobat'
                ? tuning.dropkickCd * 0.65
                : tuning.dropkickCd;

            if (bot.weaponType === 'banana' && enemyDist <= 3.6) {
              mem.comboFollowups = 0;
              if (this.nextRand(mem) >= tuning.missChance) {
                punch = true;
              }
              mem.actionCooldown = Math.max(0.75, tuning.attackMin) + this.nextRand(mem) * 0.45;
            } else if (enemyDist <= attackRange && aligned) {
              if (!bot.weaponType && mem.comboFollowups > 0) {
                const wantsKickChain = mem.comboMode === 'kick';
                const safeForFinisher =
                  !wantsKickChain ||
                  mem.comboFollowups > 1 ||
                  arena.isOverSafeGround(bot.x + fx * 4.4, bot.z + fz * 4.4, 0.55);
                mem.comboFollowups -= 1;
                if (wantsKickChain && safeForFinisher) {
                  dropkick = true;
                  if (mem.comboFollowups > 0) {
                    sprint = false;
                    mem.actionCooldown = 0.56;
                  } else {
                    mem.actionCooldown = tuning.attackMin + 0.38;
                    mem.dropkickCooldown = dropkickReset;
                  }
                } else {
                  punch = true;
                  mem.actionCooldown =
                    mem.comboFollowups > 0
                      ? 0.48
                      : tuning.attackMin + this.nextRand(mem) * tuning.attackRange;
                }
              } else if (tuning.missChance > 0 && this.nextRand(mem) < tuning.missChance) {
                mem.comboFollowups = 0;
                mem.actionCooldown = tuning.attackMin + this.nextRand(mem) * tuning.attackRange;
              } else {
                const roll = this.nextRand(mem);
                const wantsHeadbutt =
                  !bot.weaponType &&
                  (chaseTarget.hp <= 50 || personality === 'brawler') &&
                  roll < headbuttWeight;

                if (wantsHeadbutt) {
                  headbutt = true;
                  mem.comboFollowups = 0;
                  mem.actionCooldown = tuning.attackMin + 0.32;
                } else if (
                  !bot.weaponType &&
                  mem.dropkickCooldown <= 0 &&
                  roll >= 1 - dropkickWeight &&
                  arena.isOverSafeGround(bot.x + fx * 2.2, bot.z + fz * 2.2, 0.4)
                ) {
                  // Close-range grounded kick (Front Snap Kick -> Roundhouse -> Song Phi Cuoc chain!)
                  dropkick = true;
                  sprint = false;
                  if (this.nextRand(mem) < tuning.comboChainChance) {
                    mem.comboMode = 'kick';
                    mem.comboFollowups = this.nextRand(mem) < 0.6 ? 2 : 1;
                    mem.actionCooldown = 0.52;
                  } else {
                    mem.comboFollowups = 0;
                    mem.actionCooldown = tuning.attackMin + 0.32;
                    mem.dropkickCooldown = dropkickReset * 0.7;
                  }
                } else {
                  punch = true;
                  if (!bot.weaponType && this.nextRand(mem) < tuning.comboChainChance) {
                    mem.comboMode = 'punch';
                    mem.comboFollowups = this.nextRand(mem) < 0.65 ? 2 : 1;
                    mem.actionCooldown = 0.48;
                  } else {
                    mem.comboFollowups = 0;
                    mem.actionCooldown = tuning.attackMin + this.nextRand(mem) * tuning.attackRange;
                  }
                }
              }
            } else if (
              !bot.weaponType &&
              mem.dropkickCooldown <= 0 &&
              enemyDist > 2.2 &&
              enemyDist < 4.5 &&
              aligned &&
              bot.stamina > 28 &&
              arena.isOverSafeGround(bot.x + fx * 4.6, bot.z + fz * 4.6, 0.55) &&
              this.nextRand(mem) < dropkickWeight
            ) {
              mem.comboFollowups = 0;
              if (tuning.missChance > 0 && this.nextRand(mem) < tuning.missChance) {
                mem.actionCooldown = tuning.attackMin + 0.3;
              } else {
                // Mid-range explosive Flying Song Phi Cuoc dropkick!
                sprint = true;
                dropkick = true;
                mem.actionCooldown = tuning.attackMin + 0.45;
                mem.dropkickCooldown = dropkickReset;
              }
            } else {
              mem.comboFollowups = 0;
            }
          }
        } else {
          // Patrol near center
          const dx = safeAnchor.x - bot.x;
          const dz = safeAnchor.z - bot.z;
          const dist = Math.hypot(dx, dz);
          if (dist > 1.5) {
            moveX = dx / dist;
            moveZ = dz / dist;
          } else if (!emote && mem.emoteCooldown <= 0 && this.nextRand(mem) < 0.08) {
            emote = 'wave';
            mem.emoteCooldown = 7.0;
          }
        }
      }
    }

    // Ledge grab trigger if falling right past an edge
    const onGroundBounds = arena.isOverSafeGround(bot.x, bot.z, 0);
    if (!bot.grounded && !onGroundBounds && bot.y < 0.25 && bot.y > -1.2 && !bot.weaponId) {
      grab = true;
      if (mem.actionCooldown <= 0) {
        jump = true;
      }
    }

    if (
      (bot.ultCharge ?? 0) >= 100 &&
      !(bot.ultActiveTimer && bot.ultActiveTimer > 0) &&
      isDecisionTick &&
      this.nextRand(mem) < tuning.ultChance
    ) {
      if (
        (snapshot.boss && snapshot.boss.hp > 0 && Math.hypot(snapshot.boss.x - bot.x, snapshot.boss.z - bot.z) < 8.5) ||
        (nearestEnemy && this.distXZ(bot, nearestEnemy) < 6.8)
      ) {
        ult = true;
      }
    }

    // 7. Edge avoidance & wind counter-steering (skip center override during submarine stair climb or gauntlet race)
    const safe =
      (hazardUrgent && snapshot.map === 'submarine') || snapshot.hazard.map === 'gauntlet'
        ? { moveX, moveZ, sprint, jump, recovering: hazardUrgent }
        : this.applyEdgeAndHazardSafety(
            bot,
            moveX,
            moveZ,
            sprint,
            jump,
            snapshot,
            arena,
            safeAnchor,
          );

    const isRecovering = hazardUrgent || bombDanger || safe.recovering;
    const throttle = isRecovering ? 1.0 : tuning.moveThrottle;

    return {
      ...DEFAULT_INPUT,
      moveX: safe.moveX * throttle,
      moveZ: safe.moveZ * throttle,
      sprint: safe.sprint,
      jump: safe.jump,
      punch,
      grab,
      dropkick,
      headbutt,
      dodge,
      guard,
      ult,
      emote,
    };
  }

  private applyEdgeAndHazardSafety(
    bot: FighterSnapshot,
    moveX: number,
    moveZ: number,
    sprint: boolean,
    jump: boolean,
    snapshot: GameSnapshot,
    arena: ArenaHandle,
    safeAnchor: { x: number; z: number },
  ): { moveX: number; moveZ: number; sprint: boolean; jump: boolean; recovering: boolean } {
    let mx = moveX;
    let mz = moveZ;
    let sp = sprint;
    let jp = jump;
    let recovering = false;

    if (snapshot.hazard.map === 'skywing' && snapshot.hazard.windStrength > 1.5) {
      const windFactor = Math.min(0.65, snapshot.hazard.windStrength / 16);
      mx -= snapshot.hazard.windX * windFactor;
      mz -= snapshot.hazard.windZ * windFactor;
    }

    const onSafe = arena.isOverSafeGround(bot.x, bot.z, 0.7);
    const aheadSafe = arena.isOverSafeGround(bot.x + mx * 1.6, bot.z + mz * 1.6, 0.35);

    if (!onSafe || !aheadSafe) {
      recovering = true;
      const toCenterX = safeAnchor.x - bot.x;
      const toCenterZ = safeAnchor.z - bot.z;
      const len = Math.hypot(toCenterX, toCenterZ) || 1;
      const cx = toCenterX / len;
      const cz = toCenterZ / len;

      if (!arena.isOverSafeGround(bot.x, bot.z, 0.05)) {
        mx = cx;
        mz = cz;
        sp = bot.stamina > 10;
        if (!bot.grounded && bot.vy < 0) {
          jp = true;
        }
      } else if (!aheadSafe) {
        mx = mx * 0.2 + cx * 0.8;
        mz = mz * 0.2 + cz * 0.8;
      }
    }

    const norm = Math.hypot(mx, mz);
    if (norm > 1e-4) {
      mx /= norm;
      mz /= norm;
    } else {
      mx = 0;
      mz = 0;
    }

    return { moveX: mx, moveZ: mz, sprint: sp, jump: jp, recovering };
  }

  private getSafeAnchor(
    bot: FighterSnapshot,
    snapshot: GameSnapshot,
    arena: ArenaHandle,
  ): { x: number; z: number } {
    const activeMode = snapshot.cupRoundMode ?? snapshot.gameMode;
    if (activeMode === 'koth' && snapshot.koth) {
      return { x: snapshot.koth.x, z: snapshot.koth.z };
    }
    if (snapshot.hazard.map === 'submarine' || snapshot.hazard.map === 'stadium') {
      return { x: 0, z: 0 };
    }
    if (snapshot.hazard.map === 'pirate') {
      if (Math.abs(bot.x) < 3.0) {
        return Math.abs(bot.z - 3.6) < Math.abs(bot.z + 2.6) ? { x: 0, z: 3.6 } : { x: 0, z: -2.6 };
      }
      return { x: bot.x < 0 ? -7.4 : 7.4, z: 0 };
    }
    if (snapshot.hazard.map === 'hotpot') {
      const islands = [
        { x: 0, z: 0 },
        { x: -5.6, z: -3.6 },
        { x: 5.6, z: 3.6 },
        { x: -5.6, z: 3.6 },
        { x: 5.6, z: -3.6 },
        { x: -10.6, z: 0 },
        { x: 10.6, z: 0 },
      ];
      let best = islands[0];
      let bestD = Infinity;
      for (const isl of islands) {
        const d = Math.hypot(isl.x - bot.x, isl.z - bot.z);
        if (d < bestD) {
          bestD = d;
          best = isl;
        }
      }
      return best;
    }
    if (snapshot.hazard.map === 'iceberg') {
      let best = { x: 0, z: 0 };
      let bestScore = Infinity;
      for (const tile of snapshot.hazard.tiles) {
        if (tile.state !== 'solid') continue;
        const d = Math.hypot(tile.x - bot.x, tile.z - bot.z) - (tile.id === 0 ? 2.2 : 0);
        if (d < bestScore) {
          bestScore = d;
          best = { x: tile.x, z: tile.z };
        }
      }
      return best;
    }
    if (snapshot.hazard.map === 'train') {
      return { x: 0, z: 0 };
    }
    if (snapshot.hazard.map === 'volcano') {
      const anyGeyserNearCenter = snapshot.hazard.geysers.some(
        (g) => g.state !== 'idle' && Math.hypot(g.x, g.z) < 3.4,
      );
      if (!anyGeyserNearCenter) {
        return { x: 0, z: 0 };
      }
      return { x: 0, z: 0 };
    }
    if (snapshot.hazard.map === 'blackhole') {
      if (snapshot.hazard.phase !== 'calm' && snapshot.mapProps) {
        let best = { x: 6.2, z: 5.2 };
        let bestD = Infinity;
        for (const p of snapshot.mapProps) {
          if (p.kind !== 'anchor_pillar') continue;
          const d = Math.hypot(p.x - bot.x, p.z - bot.z);
          if (d < bestD) {
            bestD = d;
            best = { x: p.x, z: p.z };
          }
        }
        return best;
      }
      return { x: 0, z: 0 };
    }
    if (snapshot.hazard.map === 'candy_factory' || snapshot.hazard.map === 'ice_rink' || snapshot.hazard.map === 'plaza') {
      return { x: 0, z: 0 };
    }
    if (snapshot.hazard.map === 'studio') {
      if (snapshot.hazard.phase !== 'calm') {
        return bot.x >= 0 ? { x: 6.8, z: -3.8 } : { x: -6.8, z: -3.8 };
      }
      return { x: 0, z: 0 };
    }
    if (snapshot.hazard.map === 'north_pole') {
      const d = Math.hypot(bot.x, bot.z);
      if (d > 1.2) {
        return { x: (bot.x / d) * 2.2, z: (bot.z / d) * 2.2 };
      }
      return { x: 2.2, z: 0 };
    }
    if (snapshot.hazard.map === 'sky_tower' && snapshot.destructibleTiles) {
      let best = { x: 0, z: 0 };
      let bestScore = Infinity;
      for (const t of snapshot.destructibleTiles) {
        if (t.broken) continue;
        const d = Math.hypot(t.x - bot.x, t.z - bot.z) + Math.abs(t.y - bot.y) * 0.4;
        if (d < bestScore) {
          bestScore = d;
          best = { x: t.x, z: t.z };
        }
      }
      return best;
    }
    if (snapshot.hazard.map === 'gauntlet') {
      return { x: 0, z: -35 };
    }
    if (snapshot.hazard.map === 'custom') {
      const c = arena.getKothCenter();
      return { x: c.x, z: c.z };
    }
    return { x: -0.5, z: 0 };
  }

  private findNearestEdgeDirection(
    bot: FighterSnapshot,
    arena: ArenaHandle,
  ): { dx: number; dz: number } {
    let bestDx = 0;
    let bestDz = 1;
    let minDropDist = Infinity;

    const dirs = 8;
    for (let i = 0; i < dirs; i++) {
      const a = (i * Math.PI * 2) / dirs;
      const dx = Math.cos(a);
      const dz = Math.sin(a);
      for (let d = 1.0; d <= 15.0; d += 0.85) {
        if (!arena.isOverSafeGround(bot.x + dx * d, bot.z + dz * d, 0)) {
          if (d < minDropDist) {
            minDropDist = d;
            bestDx = dx;
            bestDz = dz;
          }
          break;
        }
      }
    }
    return { dx: bestDx, dz: bestDz };
  }

  private findBestWeapon(
    bot: FighterSnapshot,
    snapshot: GameSnapshot,
    arena: ArenaHandle,
    maxDist = 8.0,
  ) {
    let best = null;
    let bestDist = Infinity;
    for (const w of snapshot.weapons) {
      if (w.holderId || w.dropping) continue;
      if (w.type === 'bomb' && w.fuseTimer > 0 && w.fuseTimer < 1.8) continue;
      if (!arena.isOverSafeGround(w.x, w.z, 0.2)) continue;
      if (snapshot.hazard.map === 'submarine' && w.y < snapshot.hazard.waterLevel + 0.1) continue;
      if (snapshot.hazard.map === 'volcano' && w.y < snapshot.hazard.lavaLevel + 0.25) continue;
      const d = this.distXZ(bot, w);
      if (d < bestDist && d <= maxDist) {
        bestDist = d;
        best = w;
      }
    }
    return best;
  }

  private findClosestFighter(
    bot: FighterSnapshot,
    list: FighterSnapshot[],
    distributeCrowd = false,
  ): FighterSnapshot | null {
    let best: FighterSnapshot | null = null;
    let bestScore = Infinity;
    for (const f of list) {
      const d = this.distXZ(bot, f);
      let score = d;
      if (distributeCrowd && d > 2.2) {
        let h = 2166136261;
        for (let i = 0; i < bot.id.length; i++) {
          h = Math.imul(h ^ bot.id.charCodeAt(i), 16777619);
        }
        for (let i = 0; i < f.id.length; i++) {
          h = Math.imul(h ^ f.id.charCodeAt(i), 16777619);
        }
        score += (((h >>> 0) % 1000) / 1000) * 3.8;
      }
      if (score < bestScore) {
        bestScore = score;
        best = f;
      }
    }
    return best;
  }

  private distXZ(a: { x: number; z: number }, b: { x: number; z: number }): number {
    return Math.hypot(a.x - b.x, a.z - b.z);
  }
}
