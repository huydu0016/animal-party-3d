import {
  ACCESSORY_IDS,
  ANIMAL_IDS,
  ANIMALS,
  BOT_DIFFICULTIES,
  BOT_NAMES,
  BOT_PERSONALITY_IDS,
  PLAYER_COLORS,
  WEAPONS,
} from '../../shared/constants';
import type {
  AccessoryId,
  AnimalId,
  BotDifficulty,
  EmoteType,
  FighterSnapshot,
  GameEvent,
  GameSnapshot,
  GraphicsQuality,
  LanInfo,
  LobbySettings,
  LobbyState,
  MapChoice,
  MapId,
  RosterEntry,
  SoloMode,
  WeaponType,
} from '../../shared/types';
import { SoundManager } from '../audio/SoundManager';
import { LocalGameClient, type IGameSession } from '../net/LocalGameClient';
import { NetworkClient } from '../net/NetworkClient';
import { UIManager } from '../ui/UIManager';
import { InputManager } from './InputManager';
import { SceneManager } from './SceneManager';

const WEAPON_EMOJI: Record<WeaponType, string> = {
  pan: '🍳',
  bat: '🏏',
  bomb: '💣',
  mallet: '🔨',
  candy: '🍬',
};

export class GameController {
  private readonly scene: SceneManager;
  private readonly sound: SoundManager;
  private readonly input: InputManager;
  private readonly ui: UIManager;

  private screen: 'menu' | 'lobby' | 'match' = 'menu';
  private selectedAnimal: AnimalId = 'corgi';
  private selectedAccessory: AccessoryId = 'none';
  private soloMode: SoloMode = 'classic';
  private botDifficulty: BotDifficulty = 'normal';
  private soloWinStreak = 0;
  private soloOutcomeRecorded = false;
  private graphicsQuality: GraphicsQuality = this.loadGraphicsQuality();
  private playerName = 'Người Chơi';
  private pointerDownPos: { x: number; y: number } | null = null;
  private pointerDragged = false;

  private session: IGameSession | null = null;
  private localClient: LocalGameClient | null = null;
  private netClient: NetworkClient | null = null;
  private localPlayerId: string | null = null;
  private currentLobby: LobbyState | null = null;
  private lanInfo: LanInfo | null = null;

  private activeMap: MapId | null = null;
  private lastPhase: GameSnapshot['phase'] | null = null;
  private latestSnapshot: GameSnapshot | null = null;
  private currentFps = 60;
  private fpsAccumSec = 0;
  private fpsFrameCount = 0;
  private currentPingMs: number | null = null;
  private readonly lastAttackerByTarget = new Map<
    string,
    { actorId?: string; weaponType?: WeaponType; timeMs: number }
  >();

  private rafId = 0;
  private lastFrameMs = 0;
  private disposed = false;

  private readonly handleResize = (): void => {
    this.scene.resize();
  };

  private readonly handleFirstUnlock = (): void => {
    this.sound.unlock();
  };

  private readonly handleWindowKeyDown = (e: KeyboardEvent): void => {
    this.sound.unlock();
    if (e.repeat) return;
    const target = e.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        target.isContentEditable)
    ) {
      return;
    }

    if (
      (e.code === 'Escape' || e.code === 'KeyP') &&
      this.screen === 'match' &&
      this.localClient &&
      this.latestSnapshot?.phase === 'playing'
    ) {
      e.preventDefault();
      this.toggleSoloPause();
    }
  };

  private readonly handleCanvasPointerDown = (e: PointerEvent): void => {
    this.pointerDownPos = { x: e.clientX, y: e.clientY };
    this.pointerDragged = false;
  };

  private readonly handleWindowPointerMove = (e: PointerEvent): void => {
    if (!this.pointerDownPos) return;
    if (Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y) >= 6) {
      this.pointerDragged = true;
    }
  };

  private readonly handleWindowPointerUp = (): void => {
    this.pointerDownPos = null;
  };

  private readonly handleCanvasClick = (): void => {
    this.sound.unlock();
    const wasDragged = this.pointerDragged;
    this.pointerDragged = false;
    this.pointerDownPos = null;
    if (this.screen === 'menu' && !wasDragged) {
      this.scene.setMenuAnimal(this.selectedAnimal, true, this.selectedAccessory);
      this.sound.playAnimalVoice(this.selectedAnimal);
    }
  };

  constructor(mount: HTMLElement) {
    mount.innerHTML = '';

    const canvasHost = document.createElement('div');
    canvasHost.className = 'ap-canvas-layer';
    const uiHost = document.createElement('div');
    uiHost.className = 'ap-ui-layer';
    mount.append(canvasHost, uiHost);

    this.scene = new SceneManager(canvasHost);
    this.scene.setGraphicsQuality(this.graphicsQuality);
    this.sound = new SoundManager();
    this.input = new InputManager(this.scene.getCanvas());

    this.ui = new UIManager(uiHost, {
      onSelectAnimal: (animal) => this.handleSelectMenuAnimal(animal),
      onSelectAccessory: (accessory) => this.handleSelectMenuAccessory(accessory),
      onLoadCustomGlb: (animal, file) => this.handleLoadCustomGlb(animal, file),
      onClearCustomGlb: (animal) => this.handleClearCustomGlb(animal),
      onNameChange: (name) => {
        this.playerName = name;
      },
      onStartSolo: (opts) => this.startSoloMatch(opts),
      onCreateRoom: (opts) => this.createOnlineRoom(opts),
      onJoinRoom: (opts) => this.joinOnlineRoom(opts),
      onLobbySelectAnimal: (animal) => this.handleLobbySelectAnimal(animal),
      onLobbySelectAccessory: (accessory) => this.handleLobbySelectAccessory(accessory),
      onLobbyUpdateSettings: (settings) => this.handleLobbyUpdateSettings(settings),
      onLobbyToggleReady: () => {
        this.sound.unlock();
        this.sound.playUiClick();
        this.netClient?.toggleReady();
      },
      onLobbyStartGame: () => {
        this.sound.unlock();
        this.sound.playUiClick();
        this.netClient?.startGame();
      },
      onLobbyLeave: () => this.leaveToMenu(),
      onToggleMute: () => this.toggleMute(),
      onToggleBgm: () => this.toggleBgm(),
      onToggleQuality: () => this.toggleQuality(),
      onToggleFullscreen: () => this.toggleFullscreen(),
      onEmote: (emote) => this.triggerEmote(emote),
      onTogglePause: () => this.toggleSoloPause(),
      onResumeSolo: () => this.resumeSolo(),
      onChangeSoloDifficulty: (difficulty) => this.changeSoloDifficulty(difficulty),
      onRestartSolo: () => this.restartSolo(),
      onPlayAgain: () => this.handlePlayAgain(),
      onLeaveMatch: () => this.leaveToMenu(),
    });

    const prefilledRoom = this.readRoomParam();
    this.scene.setModeMenu(this.selectedAnimal, this.selectedAccessory);
    this.ui.showMenu({
      name: this.playerName,
      animal: this.selectedAnimal,
      accessory: this.selectedAccessory,
      soloMode: this.soloMode,
      botDifficulty: this.botDifficulty,
      hasCustomModel: this.scene.hasCustomAnimalGlb(this.selectedAnimal),
      prefilledRoomCode: prefilledRoom,
      muted: this.sound.isMuted(),
      bgmEnabled: this.sound.isBgmEnabled(),
      quality: this.graphicsQuality,
    });

    void this.prefetchLanInfo();

    window.addEventListener('resize', this.handleResize);
    window.addEventListener('pointerdown', this.handleFirstUnlock, { passive: true });
    window.addEventListener('keydown', this.handleWindowKeyDown);
    window.addEventListener('pointermove', this.handleWindowPointerMove, { passive: true });
    window.addEventListener('pointerup', this.handleWindowPointerUp, { passive: true });
    window.addEventListener('pointercancel', this.handleWindowPointerUp, { passive: true });
    this.scene.getCanvas().addEventListener('pointerdown', this.handleCanvasPointerDown);
    this.scene.getCanvas().addEventListener('click', this.handleCanvasClick);

    this.lastFrameMs = performance.now();
    this.rafId = window.requestAnimationFrame(this.frameLoop);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    window.cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('pointerdown', this.handleFirstUnlock);
    window.removeEventListener('keydown', this.handleWindowKeyDown);
    window.removeEventListener('pointermove', this.handleWindowPointerMove);
    window.removeEventListener('pointerup', this.handleWindowPointerUp);
    window.removeEventListener('pointercancel', this.handleWindowPointerUp);
    this.scene.getCanvas().removeEventListener('pointerdown', this.handleCanvasPointerDown);
    this.scene.getCanvas().removeEventListener('click', this.handleCanvasClick);
    this.cleanupSession();
    this.input.dispose();
    this.ui.dispose();
    this.sound.dispose();
    this.scene.dispose();
  }

  private readonly frameLoop = (now: number): void => {
    if (this.disposed) return;

    const rawDt = (now - this.lastFrameMs) / 1000;
    this.lastFrameMs = now;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

    this.fpsAccumSec += Math.max(0, Math.min(rawDt, 0.5));
    this.fpsFrameCount += 1;
    if (this.fpsAccumSec >= 0.5) {
      this.currentFps = Math.max(1, Math.round(this.fpsFrameCount / this.fpsAccumSec));
      this.fpsAccumSec = 0;
      this.fpsFrameCount = 0;
      if (this.screen === 'match') {
        this.ui.updatePerfBadge(this.currentFps, this.currentPingMs);
      }
    }

    const isPaused = Boolean(this.localClient?.isPaused());

    if (this.screen === 'match' && !isPaused) {
      const playerInput = this.input.getInput();
      if (this.session) {
        this.session.sendInput(playerInput);
      }
      if (this.localClient) {
        this.localClient.tick(dt);
      }
      if (this.latestSnapshot && this.latestSnapshot.phase !== 'match_end') {
        this.scene.updateMatch(
          this.latestSnapshot,
          dt,
          this.localPlayerId,
          this.netClient ? playerInput : null
        );
      }
    }

    this.scene.render(isPaused ? 0 : dt);
    this.rafId = window.requestAnimationFrame(this.frameLoop);
  };

  private readRoomParam(): string {
    const params = new URLSearchParams(window.location.search);
    const room = params.get('room') ?? '';
    return room.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
  }

  private async prefetchLanInfo(): Promise<void> {
    this.lanInfo = await NetworkClient.fetchLanInfo();
    if (this.screen === 'lobby' && this.currentLobby && this.localPlayerId) {
      this.ui.updateLobby(this.currentLobby, this.localPlayerId, this.lanInfo);
    }
  }

  private handleSelectMenuAnimal(animal: AnimalId): void {
    this.sound.unlock();
    this.sound.playUiClick();
    this.sound.playAnimalVoice(animal);
    this.selectedAnimal = animal;
    this.scene.setMenuAnimal(animal, true, this.selectedAccessory);
    this.ui.setCustomModelActive(animal, this.scene.hasCustomAnimalGlb(animal));
  }

  private handleSelectMenuAccessory(accessory: AccessoryId): void {
    this.sound.unlock();
    this.sound.playUiClick();
    this.selectedAccessory = accessory;
    this.scene.setMenuAccessory(accessory);
  }

  private async handleLoadCustomGlb(animal: AnimalId, file: File): Promise<void> {
    this.sound.unlock();
    this.sound.playUiClick();
    try {
      const ok = await this.scene.loadCustomAnimalGlb(animal, file);
      if (ok) {
        this.sound.playAnimalVoice(animal);
        this.scene.setMenuAnimal(animal, true, this.selectedAccessory);
        this.ui.setCustomModelActive(animal, true);
        this.ui.showInfoToast(`Đã nạp mô hình 3D cho ${ANIMALS[animal].name}!`);
      } else {
        this.ui.showErrorToast('Không thể đọc file .glb/.gltf này!');
      }
    } catch {
      this.ui.showErrorToast('Lỗi khi nạp file mô hình 3D!');
    }
  }

  private handleClearCustomGlb(animal: AnimalId): void {
    this.sound.unlock();
    this.sound.playUiClick();
    this.scene.clearCustomAnimalGlb(animal);
    this.scene.setMenuAnimal(animal, false, this.selectedAccessory);
    this.ui.setCustomModelActive(animal, false);
    this.ui.showInfoToast(`Đã khôi phục thú bông mặc định cho ${ANIMALS[animal].name}!`);
  }

  private handleLobbySelectAnimal(animal: AnimalId): void {
    this.sound.unlock();
    this.sound.playUiClick();
    this.sound.playAnimalVoice(animal);
    this.selectedAnimal = animal;
    this.scene.setMenuAnimal(animal, true, this.selectedAccessory);
    this.netClient?.selectAnimal(animal);
  }

  private handleLobbySelectAccessory(accessory: AccessoryId): void {
    this.sound.unlock();
    this.sound.playUiClick();
    this.selectedAccessory = accessory;
    this.scene.setMenuAccessory(accessory);
    this.netClient?.selectAccessory(accessory);
  }

  private handleLobbyUpdateSettings(settings: Partial<LobbySettings>): void {
    this.sound.unlock();
    this.sound.playUiClick();
    this.netClient?.updateSettings(settings);
  }

  private startSoloMatch(opts: {
    name: string;
    animal: AnimalId;
    accessory: AccessoryId;
    soloMode: SoloMode;
    botDifficulty: BotDifficulty;
    map: MapChoice;
    botCount: number;
    targetScore: number;
  }): void {
    this.sound.unlock();
    this.sound.playUiClick();
    this.cleanupSession();

    this.playerName = opts.name;
    this.selectedAnimal = opts.animal;
    this.selectedAccessory = opts.accessory;
    this.soloMode = opts.soloMode;
    this.botDifficulty = opts.botDifficulty;
    this.soloOutcomeRecorded = false;

    const roster = this.buildSoloRoster(
      opts.name,
      opts.animal,
      opts.accessory,
      opts.soloMode,
      opts.botCount
    );
    const localId = 'local-player';
    const client = new LocalGameClient(
      {
        map: opts.map,
        targetScore: opts.targetScore,
        roster,
        botDifficulty: opts.botDifficulty,
        soloMode: opts.soloMode,
      },
      localId,
      (snapshot) => this.handleSnapshot(snapshot)
    );

    this.localClient = client;
    this.session = client;
    this.localPlayerId = localId;
    this.activeMap = null;
    this.lastPhase = null;
    this.latestSnapshot = null;
    this.lastAttackerByTarget.clear();

    this.screen = 'match';
    this.currentPingMs = null;
    this.input.setInMatch(true);
    this.ui.showMatch({
      localPlayerId: localId,
      muted: this.sound.isMuted(),
      bgmEnabled: this.sound.isBgmEnabled(),
      quality: this.graphicsQuality,
      isMultiplayer: false,
      botDifficulty: this.botDifficulty,
    });
    this.ui.updatePerfBadge(this.currentFps, this.currentPingMs);

    client.emitInitialSnapshot();
  }

  private buildSoloRoster(
    playerName: string,
    playerAnimal: AnimalId,
    playerAccessory: AccessoryId,
    soloMode: SoloMode,
    botCount: number
  ): RosterEntry[] {
    const roster: RosterEntry[] = [
      {
        id: 'local-player',
        name: playerName,
        animal: playerAnimal,
        isBot: false,
        color: PLAYER_COLORS[0],
        accessory: playerAccessory,
      },
    ];

    const otherAnimals = this.shuffled(ANIMAL_IDS.filter((id) => id !== playerAnimal));
    const botNames = this.shuffled([...BOT_NAMES]);
    const personalities = this.shuffled([...BOT_PERSONALITY_IDS]);

    if (soloMode === 'duel') {
      const bossAnimal = otherAnimals[0] ?? 'croc';
      const funAccessories = ACCESSORY_IDS.filter((a) => a !== 'none');
      const bossAccessory =
        funAccessories[Math.floor(Math.random() * funAccessories.length)] ?? 'cape';
      roster.push({
        id: 'bot-boss',
        name: `Boss ${ANIMALS[bossAnimal].name}`,
        animal: bossAnimal,
        isBot: true,
        color: PLAYER_COLORS[1],
        accessory: bossAccessory,
        personality: Math.random() < 0.5 ? 'brawler' : 'grappler',
      });
      return roster;
    }

    for (let i = 0; i < botCount; i += 1) {
      const animal =
        i < otherAnimals.length
          ? otherAnimals[i]
          : ANIMAL_IDS[(i + 1) % ANIMAL_IDS.length];
      const name = botNames[i % botNames.length] ?? `Bot ${i + 1}`;
      roster.push({
        id: `bot-${i + 1}`,
        name,
        animal,
        isBot: true,
        color: PLAYER_COLORS[(i + 1) % PLAYER_COLORS.length],
        personality: personalities[i % personalities.length],
      });
    }

    return roster;
  }

  private createOnlineRoom(opts: {
    name: string;
    animal: AnimalId;
    accessory: AccessoryId;
  }): void {
    this.sound.unlock();
    this.sound.playUiClick();
    this.playerName = opts.name;
    this.selectedAnimal = opts.animal;
    this.selectedAccessory = opts.accessory;

    const net = this.prepareNetworkClient();
    net.createRoom(opts.name, opts.animal, opts.accessory);
  }

  private joinOnlineRoom(opts: {
    roomCode: string;
    name: string;
    animal: AnimalId;
    accessory: AccessoryId;
  }): void {
    this.sound.unlock();
    this.sound.playUiClick();
    this.playerName = opts.name;
    this.selectedAnimal = opts.animal;
    this.selectedAccessory = opts.accessory;

    const net = this.prepareNetworkClient();
    net.joinRoom(opts.roomCode, opts.name, opts.animal, opts.accessory);
  }

  private prepareNetworkClient(): NetworkClient {
    this.cleanupSession();

    const net = new NetworkClient({
      onRoomJoined: ({ playerId, lobby }) => {
        this.localPlayerId = playerId;
        this.currentLobby = lobby;
        this.screen = 'lobby';
        this.input.setInMatch(false);
        this.ui.showLobby(lobby, playerId, this.lanInfo);
        void this.prefetchLanInfo();
      },
      onLobbyState: (lobby) => {
        this.currentLobby = lobby;
        const self = lobby.players.find((p) => p.id === this.localPlayerId);
        if (self) {
          this.selectedAnimal = self.animal;
          if (self.accessory) {
            this.selectedAccessory = self.accessory;
          }
        }
        if (this.screen === 'match' && lobby.phase === 'lobby') {
          this.screen = 'lobby';
          this.input.setInMatch(false);
          this.activeMap = null;
          this.lastPhase = null;
          this.latestSnapshot = null;
          this.scene.setModeMenu(this.selectedAnimal, this.selectedAccessory);
          if (this.localPlayerId) {
            this.ui.showLobby(lobby, this.localPlayerId, this.lanInfo);
          }
          return;
        }
        if (this.screen === 'lobby' && this.localPlayerId) {
          this.ui.updateLobby(lobby, this.localPlayerId, this.lanInfo);
        }
      },
      onSnapshot: (snapshot) => {
        if (this.screen !== 'match') {
          this.screen = 'match';
          this.activeMap = null;
          this.lastPhase = null;
          this.latestSnapshot = null;
          this.input.setInMatch(true);
          this.ui.showMatch({
            localPlayerId: this.localPlayerId,
            muted: this.sound.isMuted(),
            bgmEnabled: this.sound.isBgmEnabled(),
            quality: this.graphicsQuality,
            isMultiplayer: true,
          });
          this.ui.updatePerfBadge(this.currentFps, this.currentPingMs);
        }
        this.handleSnapshot(snapshot);
      },
      onPing: (pingMs) => {
        this.currentPingMs = pingMs;
        if (this.screen === 'match') {
          this.ui.updatePerfBadge(this.currentFps, this.currentPingMs);
        }
      },
      onError: (message) => {
        this.ui.showErrorToast(message);
      },
      onDisconnect: (reason) => {
        const wasActive = this.screen !== 'menu';
        this.cleanupSession();
        if (wasActive) {
          this.returnToMenuScreen();
        }
        this.ui.showErrorToast(reason || 'Mất kết nối tới máy chủ!');
      },
    });

    this.netClient = net;
    this.session = net;
    return net;
  }

  private handleSnapshot(snapshot: GameSnapshot): void {
    const mapChanged = this.activeMap !== snapshot.map;
    const exitedPodium = this.lastPhase === 'match_end' && snapshot.phase !== 'match_end';

    if (mapChanged || exitedPodium) {
      this.scene.setModeMatch(snapshot.map);
      this.activeMap = snapshot.map;
    }

    if (snapshot.phase === 'match_end' && this.lastPhase !== 'match_end') {
      this.scene.setModePodium(snapshot);
      if (this.localClient && !this.soloOutcomeRecorded) {
        this.soloOutcomeRecorded = true;
        if (snapshot.winnerId === this.localPlayerId) {
          this.soloWinStreak += 1;
        } else {
          this.soloWinStreak = 0;
        }
        this.ui.showSoloPause(false, this.botDifficulty);
        this.input.setInMatch(false);
      }
    } else if (snapshot.phase !== 'match_end') {
      this.soloOutcomeRecorded = false;
    }

    this.lastPhase = snapshot.phase;
    this.latestSnapshot = snapshot;

    if (snapshot.events.length > 0) {
      this.scene.handleEvents(snapshot.events);
      this.sound.handleEvents(snapshot.events, snapshot.fighters);
      this.emitKillFeedEvents(snapshot);
    }

    const soloSummary =
      snapshot.phase === 'match_end' && this.localClient
        ? { ...this.localClient.getSoloStats(), winStreak: this.soloWinStreak }
        : null;
    this.ui.updateMatchHUD(snapshot, soloSummary);
  }

  private emitKillFeedEvents(snapshot: GameSnapshot): void {
    const byId = new Map<string, FighterSnapshot>();
    for (const f of snapshot.fighters) {
      byId.set(f.id, f);
    }

    const nowMs = performance.now();
    for (const ev of snapshot.events) {
      if (ev.type === 'hit' && ev.targetId) {
        this.lastAttackerByTarget.set(ev.targetId, {
          actorId: ev.actorId,
          weaponType: ev.weaponType,
          timeMs: nowMs,
        });
      }
      const formatted = this.formatFeedEvent(ev, byId, snapshot.round, nowMs);
      if (formatted) {
        this.ui.pushFeedToast(formatted.text, formatted.tone);
      }
    }
  }

  private formatFeedEvent(
    ev: GameEvent,
    byId: Map<string, FighterSnapshot>,
    round: number,
    nowMs: number
  ): { text: string; tone: 'ko' | 'danger' | 'power' | 'info' } | null {
    const actor = ev.actorId ? byId.get(ev.actorId) : undefined;
    const target = ev.targetId ? byId.get(ev.targetId) : undefined;

    switch (ev.type) {
      case 'ko': {
        // GameSimulation emits ko with actorId = KO'd fighter (or targetId if provided)
        const victim = target ?? actor;
        if (!victim) return null;

        const recentHit = this.lastAttackerByTarget.get(victim.id);
        const attacker =
          target && actor && actor.id !== victim.id
            ? actor
            : recentHit && nowMs - recentHit.timeMs < 2500 && recentHit.actorId
              ? byId.get(recentHit.actorId)
              : undefined;
        const weapon = ev.weaponType ?? (recentHit && nowMs - recentHit.timeMs < 2500 ? recentHit.weaponType : undefined);

        if (attacker && attacker.id !== victim.id) {
          if (weapon) {
            const icon = WEAPON_EMOJI[weapon];
            const weaponName = WEAPONS[weapon].name;
            return {
              text: `${icon} ${attacker.name} dùng ${weaponName} cho ${victim.name} đo ván!`,
              tone: 'ko',
            };
          }
          return {
            text: `${ANIMALS[attacker.animal].emoji} ${attacker.name} hạ đo ván ${victim.name}!`,
            tone: 'ko',
          };
        }
        return {
          text: `💫 ${victim.name} đã bị choáng ngất xỉu!`,
          tone: 'ko',
        };
      }
      case 'splash': {
        const victim = target ?? actor;
        if (!victim) return null;
        return {
          text: `💦 ${victim.name} đã rơi xuống nước!`,
          tone: 'danger',
        };
      }
      case 'fallout': {
        const victim = target ?? actor;
        if (!victim) return null;
        return {
          text: `☁️ ${victim.name} đã bay khỏi sàn đấu!`,
          tone: 'danger',
        };
      }
      case 'explosion':
        return {
          text: '💣 BÙM! Bom hẹn giờ nổ tung sàn đấu!',
          tone: 'danger',
        };
      case 'powerup': {
        if (!actor) return null;
        return {
          text: `🍬 ${actor.name} ăn Kẹo Siêu Lực — hóa siêu thú!`,
          tone: 'power',
        };
      }
      case 'throw': {
        if (actor && target && actor.id !== target.id) {
          return {
            text: `🤼 ${actor.name} quăng bay ${target.name}!`,
            tone: 'info',
          };
        }
        return null;
      }
      case 'roundStart':
        return {
          text: `🔔 Hiệp ${round} bắt đầu — Chiến thôi!`,
          tone: 'info',
        };
      default:
        return null;
    }
  }

  private toggleSoloPause(): void {
    if (!this.localClient || this.screen !== 'match') return;
    if (this.localClient.isPaused()) {
      this.resumeSolo();
      return;
    }
    if (this.latestSnapshot?.phase !== 'playing') return;
    this.sound.unlock();
    this.sound.playUiClick();
    this.localClient.pause();
    this.input.setInMatch(false);
    this.ui.showSoloPause(true, this.botDifficulty);
  }

  private resumeSolo(): void {
    if (!this.localClient) return;
    this.sound.unlock();
    this.sound.playUiClick();
    this.localClient.resume();
    this.input.setInMatch(true);
    this.ui.showSoloPause(false, this.botDifficulty);
  }

  private changeSoloDifficulty(difficulty: BotDifficulty): void {
    this.sound.unlock();
    this.sound.playUiClick();
    this.botDifficulty = difficulty;
    this.localClient?.setBotDifficulty(difficulty);
    const meta = BOT_DIFFICULTIES[difficulty];
    this.ui.showInfoToast(`Độ khó Bot: ${meta.emoji} ${meta.name}`);
  }

  private restartSolo(): void {
    if (!this.localClient) return;
    this.sound.unlock();
    this.sound.playUiClick();
    this.soloOutcomeRecorded = false;
    this.ui.showSoloPause(false, this.botDifficulty);
    this.input.setInMatch(true);
    this.localClient.requestPlayAgain();
  }

  private handlePlayAgain(): void {
    this.sound.unlock();
    this.sound.playUiClick();
    this.soloOutcomeRecorded = false;
    this.ui.showSoloPause(false, this.botDifficulty);
    if (this.localClient) {
      this.input.setInMatch(true);
    }
    this.session?.requestPlayAgain();
  }

  private leaveToMenu(): void {
    this.sound.unlock();
    this.sound.playUiClick();
    this.cleanupSession();
    this.returnToMenuScreen();
  }

  private returnToMenuScreen(): void {
    this.screen = 'menu';
    this.input.setInMatch(false);
    this.activeMap = null;
    this.lastPhase = null;
    this.latestSnapshot = null;
    this.soloOutcomeRecorded = false;
    this.lastAttackerByTarget.clear();
    this.scene.setModeMenu(this.selectedAnimal, this.selectedAccessory);
    this.ui.showMenu({
      name: this.playerName,
      animal: this.selectedAnimal,
      accessory: this.selectedAccessory,
      soloMode: this.soloMode,
      botDifficulty: this.botDifficulty,
      hasCustomModel: this.scene.hasCustomAnimalGlb(this.selectedAnimal),
      muted: this.sound.isMuted(),
      bgmEnabled: this.sound.isBgmEnabled(),
      quality: this.graphicsQuality,
    });
  }

  private cleanupSession(): void {
    if (this.session) {
      this.session.leave();
      this.session.dispose();
    }
    this.session = null;
    this.localClient = null;
    this.netClient = null;
    this.localPlayerId = null;
    this.currentLobby = null;
    this.currentPingMs = null;
  }

  private loadGraphicsQuality(): GraphicsQuality {
    try {
      const saved = window.localStorage?.getItem('ap_quality');
      return saved === 'smooth' ? 'smooth' : 'high';
    } catch {
      return 'high';
    }
  }

  private toggleQuality(): void {
    this.sound.unlock();
    this.sound.playUiClick();
    this.graphicsQuality = this.graphicsQuality === 'high' ? 'smooth' : 'high';
    try {
      window.localStorage?.setItem('ap_quality', this.graphicsQuality);
    } catch {
      // ignore storage failure
    }
    this.scene.setGraphicsQuality(this.graphicsQuality);
    this.ui.syncQualityButton(this.graphicsQuality);
    this.ui.showInfoToast(
      this.graphicsQuality === 'smooth'
        ? '⚡ Chế độ Mượt: tối ưu FPS tối đa'
        : '✨ Chế độ Cao: bật bóng đổ & ánh sáng'
    );
  }

  private toggleMute(): void {
    this.sound.unlock();
    this.sound.setMuted(!this.sound.isMuted());
    this.sound.playUiClick();
    this.ui.syncAudioButtons(this.sound.isMuted(), this.sound.isBgmEnabled());
  }

  private toggleBgm(): void {
    this.sound.unlock();
    this.sound.setBgmEnabled(!this.sound.isBgmEnabled());
    this.sound.playUiClick();
    this.ui.syncAudioButtons(this.sound.isMuted(), this.sound.isBgmEnabled());
  }

  private toggleFullscreen(): void {
    this.sound.unlock();
    this.sound.playUiClick();
    if (!document.fullscreenElement) {
      void document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      void document.exitFullscreen?.().catch(() => {});
    }
  }

  private triggerEmote(emote: EmoteType): void {
    this.sound.unlock();
    this.sound.playUiClick();
    this.input.triggerEmote(emote);
  }

  private shuffled<T>(items: T[]): T[] {
    const arr = [...items];
    for (let i = arr.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  }
}
