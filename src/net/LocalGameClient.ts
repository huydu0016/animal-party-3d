import { DEFAULT_INPUT, PHYSICS } from '../../shared/constants';
import { GameSimulation } from '../../shared/simulation/GameSimulation';
import type {
  BotDifficulty,
  CustomMapDefinition,
  EmoteType,
  GameSnapshot,
  MapChoice,
  MapId,
  MatchConfig,
  PlayerInput,
  WeaponType,
} from '../../shared/types';

export interface IGameSession {
  sendInput(input: PlayerInput): void;
  requestPlayAgain(nextMap?: MapChoice): void;
  voteMap(map: MapId): void;
  leave(): void;
  dispose(): void;
}

export interface SoloStats {
  kos: number;
  eliminations: number;
  roundsWon: number;
  elapsedSec: number;
}

export class LocalGameClient implements IGameSession {
  private readonly sim: GameSimulation;
  private readonly localPlayerId: string;
  private readonly onSnapshot: (snapshot: GameSnapshot) => void;
  private disposed = false;
  private paused = false;
  private latestInput: PlayerInput = { ...DEFAULT_INPUT };
  private queuedEmote: EmoteType | null = null;
  private stepAccum = 0;
  private lastEmittedTick = -1;
  private pendingStatsDt = 0;
  private forceSnapshotEmit = false;

  private stats: SoloStats = {
    kos: 0,
    eliminations: 0,
    roundsWon: 0,
    elapsedSec: 0,
  };
  private readonly lastAttackerByTarget = new Map<string, { actorId: string; timeMs: number }>();

  constructor(
    config: MatchConfig,
    localPlayerId: string,
    onSnapshot: (snapshot: GameSnapshot) => void
  ) {
    this.sim = new GameSimulation(config);
    this.localPlayerId = localPlayerId;
    this.onSnapshot = onSnapshot;
  }

  emitInitialSnapshot(): void {
    if (this.disposed) return;
    this.stepAccum = 0;
    this.pendingStatsDt = 0;
    this.forceSnapshotEmit = false;
    const snap = this.sim.flushSnapshot();
    this.lastEmittedTick = snap.tick ?? -1;
    this.recordStatsFromSnapshot(snap, 0);
    this.onSnapshot(snap);
  }

  pause(): void {
    this.paused = true;
  }

  resume(): void {
    this.paused = false;
  }

  isPaused(): boolean {
    return this.paused;
  }

  setBotDifficulty(difficulty: BotDifficulty): void {
    if (this.disposed) return;
    this.sim.setBotDifficulty(difficulty);
    this.forceSnapshotEmit = true;
  }

  getSoloStats(): SoloStats {
    return { ...this.stats };
  }

  sendInput(input: PlayerInput): void {
    if (this.disposed) return;
    if (input.emote) {
      this.queuedEmote = input.emote;
    }
    this.latestInput = {
      ...input,
      emote: this.queuedEmote ?? input.emote ?? null,
    };
    this.sim.setInput(this.localPlayerId, this.latestInput);
  }

  sendP2Input(input: PlayerInput): void {
    if (this.disposed) return;
    this.sim.setInput('local-2', input);
  }

  spawnDojoWeapon(weapon: WeaponType): void {
    if (this.disposed) return;
    const simWithDojo = this.sim as GameSimulation & {
      spawnDojoWeapon?: (w: WeaponType, nearId?: string) => void;
    };
    simWithDojo.spawnDojoWeapon?.(weapon, this.localPlayerId);
    this.forceSnapshotEmit = true;
  }

  triggerPlazaInteract(): boolean {
    if (this.disposed) return false;
    const simWithPlaza = this.sim as GameSimulation & {
      triggerPlazaInteract?: (playerId: string) => boolean | void;
      plazaInteract?: (playerId: string) => boolean | void;
    };
    if (simWithPlaza.triggerPlazaInteract) {
      this.forceSnapshotEmit = true;
      return simWithPlaza.triggerPlazaInteract(this.localPlayerId) !== false;
    }
    if (simWithPlaza.plazaInteract) {
      this.forceSnapshotEmit = true;
      return simWithPlaza.plazaInteract(this.localPlayerId) !== false;
    }
    return false;
  }

  tick(dt: number): void {
    if (this.disposed || this.paused) return;
    const clampedDt = Math.min(Math.max(dt, 0), 0.1);
    this.stepAccum += clampedDt;
    this.pendingStatsDt += clampedDt;
    let steps = 0;
    while (this.stepAccum >= PHYSICS.FIXED_DT && steps < 6) {
      this.stepAccum -= PHYSICS.FIXED_DT;
      steps += 1;
    }
    const stepped = steps > 0;

    this.sim.step(clampedDt);
    if (stepped && this.queuedEmote !== null) {
      this.queuedEmote = null;
      this.latestInput = { ...this.latestInput, emote: null };
      this.sim.setInput(this.localPlayerId, this.latestInput);
    }

    // Skip 0-tick render frames on >60Hz monitors (120/144/240Hz) so SceneManager
    // advances snapshotAge smoothly between 60Hz sim ticks without duplicate-frame stutter.
    if (!stepped && !this.forceSnapshotEmit) {
      return;
    }

    const forced = this.forceSnapshotEmit;
    this.forceSnapshotEmit = false;
    const snap = this.sim.flushSnapshot();
    const hasNewTick = snap.tick === undefined || snap.tick !== this.lastEmittedTick;
    if (!hasNewTick && !forced && snap.events.length === 0) {
      return;
    }

    const statsDt = this.pendingStatsDt;
    this.pendingStatsDt = 0;
    if (snap.tick !== undefined) {
      this.lastEmittedTick = snap.tick;
    }
    this.recordStatsFromSnapshot(snap, statsDt);
    this.onSnapshot(snap);
  }

  voteMap(map: MapId): void {
    if (this.disposed) return;
    const simWithVote = this.sim as GameSimulation & {
      castMapVote?: (playerId: string, map: MapId) => void;
    };
    simWithVote.castMapVote?.(this.localPlayerId, map);
    this.forceSnapshotEmit = true;
  }

  requestPlayAgain(nextMap?: MapChoice, customMap?: CustomMapDefinition | null): void {
    if (this.disposed) return;
    this.paused = false;
    this.queuedEmote = null;
    this.stepAccum = 0;
    this.pendingStatsDt = 0;
    this.forceSnapshotEmit = false;
    this.stats = {
      kos: 0,
      eliminations: 0,
      roundsWon: 0,
      elapsedSec: 0,
    };
    this.lastAttackerByTarget.clear();
    const overrideConfig: Partial<MatchConfig> | undefined =
      nextMap || customMap !== undefined
        ? {
            ...(nextMap ? { map: nextMap } : {}),
            ...(customMap !== undefined ? { customMap } : {}),
          }
        : undefined;
    this.sim.resetMatch(overrideConfig);
    const snap = this.sim.flushSnapshot();
    this.lastEmittedTick = snap.tick ?? -1;
    this.recordStatsFromSnapshot(snap, 0);
    this.onSnapshot(snap);
  }

  leave(): void {
    this.dispose();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.sim.dispose();
  }

  private recordStatsFromSnapshot(snapshot: GameSnapshot, dt: number): void {
    if (snapshot.phase === 'playing') {
      this.stats.elapsedSec += dt;
    }

    const nowMs = performance.now();
    for (const ev of snapshot.events) {
      if ((ev.type === 'hit' || ev.type === 'throw') && ev.actorId && ev.targetId) {
        this.lastAttackerByTarget.set(ev.targetId, {
          actorId: ev.actorId,
          timeMs: nowMs,
        });
      } else if (ev.type === 'ko') {
        const victimId = ev.targetId ?? ev.actorId;
        const recent = victimId ? this.lastAttackerByTarget.get(victimId) : undefined;
        const attackerId =
          ev.targetId && ev.actorId && ev.actorId !== ev.targetId
            ? ev.actorId
            : recent && nowMs - recent.timeMs < 2500
              ? recent.actorId
              : ev.actorId === this.localPlayerId && !ev.targetId
                ? undefined
                : ev.actorId;
        if (attackerId === this.localPlayerId && victimId !== this.localPlayerId) {
          this.stats.kos += 1;
        }
      } else if (ev.type === 'splash' || ev.type === 'fallout') {
        const victimId = ev.targetId ?? ev.actorId;
        if (victimId && victimId !== this.localPlayerId) {
          this.stats.eliminations += 1;
        }
      } else if (ev.type === 'roundEnd' || ev.type === 'matchEnd') {
        const winnerId = snapshot.winnerId ?? ev.actorId;
        if (winnerId === this.localPlayerId) {
          this.stats.roundsWon += 1;
        }
      }
    }
  }
}
