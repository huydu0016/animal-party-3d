import { DEFAULT_INPUT, PHYSICS } from '../../shared/constants';
import { GameSimulation } from '../../shared/simulation/GameSimulation';
import type { EmoteType, GameSnapshot, MatchConfig, PlayerInput } from '../../shared/types';

export interface IGameSession {
  sendInput(input: PlayerInput): void;
  requestPlayAgain(): void;
  leave(): void;
  dispose(): void;
}

export class LocalGameClient implements IGameSession {
  private readonly sim: GameSimulation;
  private readonly localPlayerId: string;
  private readonly onSnapshot: (snapshot: GameSnapshot) => void;
  private disposed = false;
  private latestInput: PlayerInput = { ...DEFAULT_INPUT };
  private queuedEmote: EmoteType | null = null;
  private stepAccum = 0;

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
    this.onSnapshot(this.sim.flushSnapshot());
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

  tick(dt: number): void {
    if (this.disposed) return;
    const clampedDt = Math.min(Math.max(dt, 0), 0.1);
    this.stepAccum += clampedDt;
    let stepped = false;
    while (this.stepAccum >= PHYSICS.FIXED_DT) {
      this.stepAccum -= PHYSICS.FIXED_DT;
      stepped = true;
    }

    this.sim.step(clampedDt);
    if (stepped && this.queuedEmote !== null) {
      this.queuedEmote = null;
      this.latestInput = { ...this.latestInput, emote: null };
      this.sim.setInput(this.localPlayerId, this.latestInput);
    }

    this.onSnapshot(this.sim.flushSnapshot());
  }

  requestPlayAgain(): void {
    if (this.disposed) return;
    this.queuedEmote = null;
    this.stepAccum = 0;
    this.sim.resetMatch();
    this.onSnapshot(this.sim.flushSnapshot());
  }

  leave(): void {
    this.dispose();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.sim.dispose();
  }
}
