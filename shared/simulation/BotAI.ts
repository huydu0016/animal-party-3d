import type {
  BotDifficulty,
  BotPersonality,
  EmoteType,
  FighterSnapshot,
  GameSnapshot,
  PlayerInput,
} from '../types';
import { DEFAULT_INPUT } from '../constants';
import type { ArenaHandle } from './ArenaBuilder';

interface BotMemory {
  decisionTimer: number;
  actionCooldown: number;
  dropkickCooldown: number;
  jumpCooldown: number;
  emoteCooldown: number;
  grabHoldTimer: number;
  koMashTimer: number;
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
  headbuttChance: number;
  koMashInterval: number;
  koHuntRange: number;
  weaponRushBias: number;
  bombAimThreshold: number;
  emoteChance: number;
  sprintWhenChasing: boolean;
}

const DIFFICULTY_TUNING: Record<BotDifficulty, DifficultyTuning> = {
  chill: {
    decisionMin: 0.7,
    decisionRange: 0.5,
    attackMin: 0.9,
    attackRange: 0.4,
    dropkickCd: 6.0,
    dropkickChance: 0.03,
    headbuttChance: 0.14,
    koMashInterval: 0.28,
    koHuntRange: 3.2,
    weaponRushBias: 0.5,
    bombAimThreshold: 0.42,
    emoteChance: 0.15,
    sprintWhenChasing: false,
  },
  normal: {
    decisionMin: 0.35,
    decisionRange: 0.45,
    attackMin: 0.45,
    attackRange: 0.28,
    dropkickCd: 3.6,
    dropkickChance: 0.08,
    headbuttChance: 0.26,
    koMashInterval: 0.16,
    koHuntRange: 4.5,
    weaponRushBias: 1.4,
    bombAimThreshold: 0.58,
    emoteChance: 0.09,
    sprintWhenChasing: true,
  },
  chaos: {
    decisionMin: 0.18,
    decisionRange: 0.14,
    attackMin: 0.24,
    attackRange: 0.14,
    dropkickCd: 1.9,
    dropkickChance: 0.18,
    headbuttChance: 0.36,
    koMashInterval: 0.08,
    koHuntRange: 6.0,
    weaponRushBias: 2.6,
    bombAimThreshold: 0.72,
    emoteChance: 0.07,
    sprintWhenChasing: true,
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
        grabHoldTimer: 0,
        koMashTimer: 0,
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
    difficulty: BotDifficulty = 'normal',
  ): PlayerInput {
    if (!bot.alive || snapshot.phase !== 'playing') {
      return { ...DEFAULT_INPUT };
    }

    const mem = this.getMemory(bot.id);
    const tuning = DIFFICULTY_TUNING[difficulty] ?? DIFFICULTY_TUNING.normal;
    const personality: BotPersonality = bot.personality ?? 'brawler';

    mem.decisionTimer -= dt;
    mem.actionCooldown = Math.max(0, mem.actionCooldown - dt);
    mem.dropkickCooldown = Math.max(0, mem.dropkickCooldown - dt);
    mem.jumpCooldown = Math.max(0, mem.jumpCooldown - dt);
    mem.emoteCooldown = Math.max(0, mem.emoteCooldown - dt);

    if (mem.decisionTimer <= 0) {
      mem.decisionTimer = tuning.decisionMin + this.nextRand(mem) * tuning.decisionRange;
      if (this.nextRand(mem) < 0.35) {
        mem.strafeSign *= -1;
      }
    }

    // Check recent nearby enemy KO / elimination events for reactive emotes
    let nearbyHeavyOutcome = false;
    for (const f of snapshot.fighters) {
      if (f.id === bot.id) continue;
      const prev = mem.lastEnemyStates.get(f.id);
      if (prev && this.distXZ(bot, f) <= 4.5) {
        if ((prev.alive && !f.alive) || (prev.action !== 'ko' && f.action === 'ko')) {
          nearbyHeavyOutcome = true;
        }
      }
      mem.lastEnemyStates.set(f.id, { alive: f.alive, action: f.action });
    }

    // 1. KO state: mash jump & movement to wake up faster (scaled by difficulty)
    if (bot.action === 'ko') {
      mem.koMashTimer -= dt;
      const mash = mem.koMashTimer <= 0;
      if (mash) {
        mem.koMashTimer = tuning.koMashInterval * (0.85 + this.nextRand(mem) * 0.3);
      }
      const angle = mem.rngState * 0.001;
      return {
        ...DEFAULT_INPUT,
        moveX: Math.cos(angle),
        moveZ: Math.sin(angle),
        jump: mash,
      };
    }

    let moveX = 0;
    let moveZ = 0;
    let sprint = false;
    let jump = false;
    let punch = false;
    let grab = false;
    let dropkick = false;
    let headbutt = false;
    let emote: EmoteType | null = null;

    if (nearbyHeavyOutcome && mem.emoteCooldown <= 0 && this.nextRand(mem) < 0.65) {
      const choices: EmoteType[] = ['dance', 'wave', 'angry'];
      emote = choices[Math.floor(this.nextRand(mem) * choices.length)];
      mem.emoteCooldown = 7.0 + this.nextRand(mem) * 4.0;
    }

    const enemies = snapshot.fighters.filter((f) => f.id !== bot.id && f.alive);
    const nearestEnemy = this.findClosestFighter(bot, enemies);

    const huntRadius =
      personality === 'grappler'
        ? Math.max(7.0, tuning.koHuntRange * 1.4)
        : tuning.koHuntRange;
    const koEnemy = this.findClosestFighter(
      bot,
      enemies.filter(
        (e) =>
          e.action === 'ko' &&
          !e.grabbedById &&
          arena.isOverSafeGround(e.x, e.z, 0.15) &&
          this.distXZ(bot, e) <= huntRadius,
      ),
    );
    const bruisedEnemy =
      personality === 'grappler'
        ? this.findClosestFighter(
            bot,
            enemies.filter(
              (e) =>
                e.action !== 'ko' &&
                e.hp <= 55 &&
                !e.grabbedById &&
                this.distXZ(bot, e) <= 7.0,
            ),
          )
        : null;

    const safeAnchor = this.getSafeAnchor(bot, snapshot);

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
        sprint: difficulty === 'chaos' && !tooCloseToEdge && bot.stamina > 25,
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
    }

    // 5b. Ticking Bomb Evasion (flee unheld bombs about to explode!)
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
      }
    }

    // 6. Normal Goals: KO toss / weapon pickup / combat
    if (!hazardUrgent && !bombDanger) {
      const weaponScanRadius =
        personality === 'trickster' ? 14.5 : difficulty === 'chaos' ? 11.5 : 10.0;
      const weaponTarget = !bot.weaponId
        ? this.findBestWeapon(bot, snapshot, arena, weaponScanRadius)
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

      if (koEnemy && !bot.weaponId) {
        const dx = koEnemy.x - bot.x;
        const dz = koEnemy.z - bot.z;
        const dist = Math.hypot(dx, dz) || 1;
        moveX = dx / dist;
        moveZ = dz / dist;
        sprint = (tuning.sprintWhenChasing || personality === 'grappler') && dist > 2.0 && bot.stamina > 22;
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
          (tuning.sprintWhenChasing || personality === 'trickster') &&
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
        const dx = chaseTarget.x - bot.x;
        const dz = chaseTarget.z - bot.z;
        const dist = Math.hypot(dx, dz) || 1;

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
          tuning.sprintWhenChasing &&
          dist > (difficulty === 'chaos' ? 2.5 : 3.5) &&
          bot.stamina > 32;

        // Playful chill pause/emote when far away
        if (
          !emote &&
          mem.emoteCooldown <= 0 &&
          dist > 3.2 &&
          this.nextRand(mem) < tuning.emoteChance * dt * 2.5
        ) {
          emote = difficulty === 'chill' ? 'wave' : 'dance';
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

        // Combat attacks scaled by difficulty & personality
        const attackRange = bot.weaponType ? 2.15 : 1.75;
        if (mem.actionCooldown <= 0) {
          const fx = Math.sin(bot.facing);
          const fz = Math.cos(bot.facing);
          const aligned = (fx * dx + fz * dz) / dist > 0.35;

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

          if (dist <= attackRange && aligned) {
            const roll = this.nextRand(mem);
            const wantsHeadbutt =
              !bot.weaponType &&
              (chaseTarget.hp <= 50 || personality === 'brawler') &&
              roll < headbuttWeight;

            if (wantsHeadbutt) {
              headbutt = true;
              mem.actionCooldown = tuning.attackMin + 0.32;
            } else if (roll < 1 - dropkickWeight || mem.dropkickCooldown > 0) {
              punch = true;
              mem.actionCooldown = tuning.attackMin + this.nextRand(mem) * tuning.attackRange;
            } else if (
              !bot.weaponType &&
              bot.stamina > 32 &&
              arena.isOverSafeGround(bot.x + fx * 4.4, bot.z + fz * 4.4, 0.55)
            ) {
              dropkick = true;
              mem.actionCooldown = tuning.attackMin + 0.45;
              mem.dropkickCooldown = dropkickReset;
            } else {
              punch = true;
              mem.actionCooldown = tuning.attackMin + 0.1;
            }
          } else if (
            !bot.weaponType &&
            mem.dropkickCooldown <= 0 &&
            dist > 2.3 &&
            dist < 3.6 &&
            aligned &&
            bot.stamina > 35 &&
            arena.isOverSafeGround(bot.x + fx * 4.5, bot.z + fz * 4.5, 0.55) &&
            this.nextRand(mem) < dropkickWeight
          ) {
            dropkick = true;
            mem.actionCooldown = tuning.attackMin + 0.45;
            mem.dropkickCooldown = dropkickReset;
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

    // 7. Edge avoidance & wind counter-steering (skip center override during submarine stair climb)
    const safe =
      hazardUrgent && snapshot.map === 'submarine'
        ? { moveX, moveZ, sprint, jump }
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

    return {
      ...DEFAULT_INPUT,
      moveX: safe.moveX,
      moveZ: safe.moveZ,
      sprint: safe.sprint,
      jump: safe.jump,
      punch,
      grab,
      dropkick,
      headbutt,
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
  ): { moveX: number; moveZ: number; sprint: boolean; jump: boolean } {
    let mx = moveX;
    let mz = moveZ;
    let sp = sprint;
    let jp = jump;

    if (snapshot.hazard.map === 'skywing' && snapshot.hazard.windStrength > 1.5) {
      const windFactor = Math.min(0.65, snapshot.hazard.windStrength / 16);
      mx -= snapshot.hazard.windX * windFactor;
      mz -= snapshot.hazard.windZ * windFactor;
    }

    const onSafe = arena.isOverSafeGround(bot.x, bot.z, 0.7);
    const aheadSafe = arena.isOverSafeGround(bot.x + mx * 1.6, bot.z + mz * 1.6, 0.35);

    if (!onSafe || !aheadSafe) {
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

    return { moveX: mx, moveZ: mz, sprint: sp, jump: jp };
  }

  private getSafeAnchor(bot: FighterSnapshot, snapshot: GameSnapshot): { x: number; z: number } {
    if (snapshot.hazard.map === 'submarine') {
      return { x: 0, z: 0 };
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
  ): FighterSnapshot | null {
    let best: FighterSnapshot | null = null;
    let bestDist = Infinity;
    for (const f of list) {
      const d = this.distXZ(bot, f);
      if (d < bestDist) {
        bestDist = d;
        best = f;
      }
    }
    return best;
  }

  private distXZ(a: { x: number; z: number }, b: { x: number; z: number }): number {
    return Math.hypot(a.x - b.x, a.z - b.z);
  }
}
