import {
  ACCESSORY_IDS,
  ACHIEVEMENTS,
  ANIMAL_IDS,
  ANIMALS,
  BOSSES,
  BOT_DIFFICULTIES,
  BOT_NAMES,
  BOT_PERSONALITY_IDS,
  DEFAULT_ANIMAL_ID,
  DEFAULT_CUSTOM_RULES,
  DEFAULT_LOADOUT,
  loadoutPrimaryAccessory,
  MAPS,
  normalizeAnimalId,
  normalizeBotDifficulty,
  normalizeLoadout,
  PHYSICS,
  PLAYER_COLORS,
  SKIN_IDS,
  SKINS,
  TITLES,
  TRAILS,
  ULTIMATES,
  WEAPONS,
} from '../../shared/constants';
import type {
  AccessoryId,
  AccessoryLoadout,
  AnimalId,
  BossId,
  BotDifficulty,
  CameraZoomPreset,
  ControlPresetId,
  CustomMapDefinition,
  CustomMatchRules,
  EmoteType,
  FighterSnapshot,
  GameEvent,
  GameMode,
  GameSnapshot,
  GraphicsQuality,
  LanInfo,
  LobbyChatMessage,
  LobbySettings,
  LobbyState,
  MapChoice,
  MapId,
  MenuStageTheme,
  RosterEntry,
  SkinId,
  SoloMode,
  SpectatorItemType,
  TeamId,
  TitleId,
  TrailId,
  TransportMode,
  WeaponType,
} from '../../shared/types';
import type { MenuPreviewMove } from './AnimalMeshFactory';
import { GameSimulation } from '../../shared/simulation/GameSimulation';
import { SoundManager, type BgmTheme } from '../audio/SoundManager';
import { LocalGameClient, type IGameSession } from '../net/LocalGameClient';
import { NetworkClient } from '../net/NetworkClient';
import {
  isAccessoryUnlocked,
  isSkinUnlocked,
  sanitizeUnlockedLoadout,
  UIManager,
} from '../ui/UIManager';
import {
  savePolaroidToAlbum,
} from '../utils/photoAlbum';
import {
  deleteCustomMap,
  loadSavedCustomMaps,
  sanitizeCustomMap,
  saveCustomMap,
  STARTER_CUSTOM_MAPS,
} from '../utils/customMaps';
import {
  applyControlPreset,
  CAPSULE_COST,
  claimDailyQuest,
  equipTitle,
  equipTrail,
  getRankInfo,
  loadControlPreset,
  loadKeybinds,
  loadProgression,
  openGiftBoxReward,
  recordMatchProgression,
  resetKeybinds,
  rollPrizeCapsule,
  saveKeybinds,
  type CapsuleRollResult,
  type GiftBoxRewardResult,
  type KeybindConfig,
  type ProgressionState,
} from '../utils/progression';
import { InputManager, type ActionKey } from './InputManager';
import { SceneManager, type PodiumEmote } from './SceneManager';

const PROFILE_STORAGE_KEY = 'ap_profile_v1';

const NEUTRAL_INPUT = Object.freeze({
  moveX: 0,
  moveZ: 0,
  sprint: false,
  jump: false,
  punch: false,
  grab: false,
  dropkick: false,
  headbutt: false,
  dodge: false,
  guard: false,
  ult: false,
  emote: null,
});

interface StoredProfile {
  name: string;
  animal: AnimalId;
  loadout: AccessoryLoadout;
  skin: SkinId;
  wins: number;
  kos: number;
  winStreak: number;
}

const WEAPON_EMOJI: Record<WeaponType, string> = {
  pan: '🍳',
  bat: '🏏',
  bomb: '💣',
  mallet: '🔨',
  candy: '🍬',
  freeze: '❄️',
  taser: '⚡',
  plunger: '🪠',
  banana: '🍌',
  nunchucks: '🥋',
  shovel: '⛏️',
  sticky_bomb: '🧲',
  leaf_blower: '🌬️',
};

export class GameController {
  private readonly scene: SceneManager;
  private readonly sound: SoundManager;
  private readonly input: InputManager;
  private readonly ui: UIManager;

  private screen: 'menu' | 'lobby' | 'match' | 'editor' = 'menu';
  private selectedAnimal: AnimalId = 'corgi';
  private selectedLoadout: AccessoryLoadout = { ...DEFAULT_LOADOUT };
  private selectedAccessory: AccessoryId = 'none';
  private selectedSkin: SkinId = 'classic';
  private soloMode: SoloMode = 'classic';
  private soloBossId: BossId = 'magma_rex';
  private soloCustomMap: CustomMapDefinition | null = null;
  private botDifficulty: BotDifficulty = 'medium';
  private localCoop = false;
  private activeMatchLocalCoop = false;
  private selectedP2Animal: AnimalId = this.loadP2AnimalPref();
  private customRules: CustomMatchRules = { ...DEFAULT_CUSTOM_RULES };
  private cameraZoomPreset: CameraZoomPreset = 'close';
  private lobbyPlazaWalkActive = false;
  private latestPlazaSnapshot: GameSnapshot | null = null;
  private lastPlazaInteractMs = 0;
  private editorReturnTo: 'menu' | 'lobby' = 'menu';
  private editorMap: CustomMapDefinition = sanitizeCustomMap(
    loadSavedCustomMaps()[0] ?? STARTER_CUSTOM_MAPS[0]
  );
  private progression: ProgressionState;
  private keybinds: KeybindConfig;
  private controlPreset: ControlPresetId = loadControlPreset();
  private soloWinStreak = 0;
  private profileWins = 0;
  private profileKos = 0;
  private readonly unlockAllCosmetics: boolean = this.readUnlockAllParam();
  private matchOutcomeRecorded = false;
  private matchLocalKos = 0;
  private polaroidDataUrl: string | null = null;
  private graphicsQuality: GraphicsQuality = 'high';
  private snowfallEnabled = this.loadSnowfallPref();
  private menuStageTheme: MenuStageTheme = this.loadMenuStagePref();
  private photoModeActive = false;
  private pausedByPhotoMode = false;
  private suppressPhotoKeyExitThisTurn = false;
  private suppressPhotoKeyExitTimer: number | null = null;
  private activeBgmTheme: BgmTheme = 'christmas';
  private playerName = 'Người Chơi';
  private pointerDownPos: { x: number; y: number } | null = null;
  private pointerDragged = false;

  private session: IGameSession | null = null;
  private localClient: LocalGameClient | null = null;
  private netClient: NetworkClient | null = null;
  private localPlayerId: string | null = null;
  private currentLobby: LobbyState | null = null;
  private lobbyChatMessages: LobbyChatMessage[] = [];
  private lanInfo: LanInfo | null = null;
  private transportMode: TransportMode = 'solo';

  private p2pHostSim: GameSimulation | null = null;
  private p2pHostTimer: number | null = null;
  private lastHostStepMs = 0;
  private hostStepAccum = 0;
  private hostBroadcastAccum = 0;
  private hostPrevPhase: GameSnapshot['phase'] | null = null;
  private hostPrevRound = 1;
  private p2pBroadcastTick = 0;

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
  private readonly feedRateLimitMs = new Map<string, number>();
  private mapVoteWinnerHandled: MapId | null = null;
  private mapVoteTransitionTimer: number | null = null;
  private podiumFireworkTimer: number | null = null;

  private static readonly REPLAY_MAX_FRAMES = 36;
  private replayBuffer: GameSnapshot[] = [];
  private replayWriteIdx = 0;
  private replayCount = 0;
  private replayRecordCounter = 0;
  private replayFrames: GameSnapshot[] = [];
  private lastHudPublishMs = 0;
  private lastHudPhase: GameSnapshot['phase'] | null = null;
  private lastHudRound = -1;
  private replayActive = false;
  private replayIndex = 0;
  private replayAccumSec = 0;
  private replayFocusId: string | null = null;
  private lastHighlightFighterId: string | null = null;
  private replayPlayedForMatch = false;
  private replayPendingEndSnapshot: GameSnapshot | null = null;
  private lastCinemaRoundKey: string | null = null;
  private lastBlackholePhase: string | null = null;

  private rafId = 0;
  private lastFrameMs = 0;
  private wasModalOpen = false;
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

    if ((e.code === 'Escape' || e.code === 'KeyP') && this.photoModeActive) {
      // Ignore the same KeyP keydown event that InputManager just used to enter Photo Mode.
      if (e.code === 'KeyP' && this.suppressPhotoKeyExitThisTurn) {
        this.clearPhotoKeySuppression();
        return;
      }
      e.preventDefault();
      this.setPhotoMode(false);
      return;
    }

    if (
      this.screen === 'match' &&
      this.latestSnapshot?.phase === 'match_end' &&
      !this.replayActive &&
      !this.ui.isModalOpen()
    ) {
      const podiumKeyMap: Record<string, PodiumEmote | undefined> = {
        Digit1: 'wave',
        Digit2: 'laugh',
        Digit3: 'flex',
        Digit4: 'taunt',
        Space: 'jump',
      };
      const podiumEmote = podiumKeyMap[e.code];
      if (podiumEmote) {
        e.preventDefault();
        this.handlePodiumEmote(podiumEmote);
        return;
      }
    }

    if (
      e.code === 'Escape' &&
      this.screen === 'match' &&
      this.localClient &&
      (this.latestSnapshot?.phase === 'playing' || this.localClient.isPaused())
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

  private static readonly MENU_PREVIEW_CYCLE: ReadonlyArray<Exclude<MenuPreviewMove, 'idle'>> = [
    'dropkick',
    'punch_combo',
    'roundhouse',
    'sprint',
    'celebrate',
  ];
  private menuPreviewCycleIdx = 0;

  private readonly handleCanvasClick = (): void => {
    this.sound.unlock();
    const wasDragged = this.pointerDragged;
    this.pointerDragged = false;
    this.pointerDownPos = null;
    if (this.screen === 'menu' && !wasDragged) {
      const move =
        GameController.MENU_PREVIEW_CYCLE[
          this.menuPreviewCycleIdx % GameController.MENU_PREVIEW_CYCLE.length
        ];
      this.menuPreviewCycleIdx =
        (this.menuPreviewCycleIdx + 1) % GameController.MENU_PREVIEW_CYCLE.length;
      this.handlePreviewMenuMove(move);
    }
  };

  constructor(mount: HTMLElement) {
    mount.innerHTML = '';

    const stored = this.loadProfile();
    this.progression = loadProgression(this.unlockAllCosmetics);
    this.keybinds = loadKeybinds();
    this.playerName = stored.name;
    this.selectedAnimal = stored.animal;
    this.profileWins = Math.max(stored.wins, this.progression.totals.wins);
    this.profileKos = Math.max(stored.kos, this.progression.totals.kos);
    this.soloWinStreak = Math.max(stored.winStreak, this.progression.totals.winStreak);
    this.selectedLoadout = sanitizeUnlockedLoadout(
      stored.loadout,
      this.profileWins,
      this.profileKos,
      this.unlockAllCosmetics
    );
    this.selectedAccessory = loadoutPrimaryAccessory(this.selectedLoadout);
    this.selectedSkin = isSkinUnlocked(
      stored.skin,
      this.profileWins,
      this.profileKos,
      this.unlockAllCosmetics
    )
      ? stored.skin
      : 'classic';

    const canvasHost = document.createElement('div');
    canvasHost.className = 'ap-canvas-layer';
    const uiHost = document.createElement('div');
    uiHost.className = 'ap-ui-layer';
    mount.append(canvasHost, uiHost);

    this.scene = new SceneManager(canvasHost, this.selectedAnimal);
    this.graphicsQuality = this.loadGraphicsQuality(this.scene.getRendererGpuName());
    this.scene.setGraphicsQuality(this.graphicsQuality);
    this.scene.setSnowfallEnabled(this.snowfallEnabled);
    this.scene.setMenuStageTheme(this.menuStageTheme);
    this.sound = new SoundManager();
    this.syncBgmTheme(null);
    this.input = new InputManager(this.scene.getCanvas());
    this.input.setControlPreset(this.controlPreset);
    this.input.setKeybinds(this.keybinds);
    this.input.setOnSpectatorItemChange((item) => {
      this.ui.syncSpectatorItem(item);
    });
    this.input.setOnGamepadChange((connected, padName) => {
      const cleanName = padName.split('(')[0]?.trim() || 'Gamepad';
      this.ui.showInfoToast(
        connected ? `🎮 Đã kết nối tay cầm: ${cleanName}` : '🎮 Tay cầm đã ngắt kết nối'
      );
    });
    this.input.setOnPhotoToggle(() => {
      const wasActive = this.photoModeActive;
      this.togglePhotoMode();
      if (!wasActive && this.photoModeActive) {
        this.suppressPhotoKeyExitThisTurn = true;
        if (this.suppressPhotoKeyExitTimer !== null) {
          window.clearTimeout(this.suppressPhotoKeyExitTimer);
        }
        // Fallback macrotask reset in case handleWindowKeyDown does not see the entering KeyP event;
        // queueMicrotask would fire between native window listeners before handleWindowKeyDown runs.
        this.suppressPhotoKeyExitTimer = window.setTimeout(() => {
          this.suppressPhotoKeyExitTimer = null;
          this.suppressPhotoKeyExitThisTurn = false;
        }, 0);
      }
    });

    this.ui = new UIManager(uiHost, {
      onSelectAnimal: (animal) => this.handleSelectMenuAnimal(animal),
      onSelectP2Animal: (animal) => this.handleSelectP2Animal(animal),
      onSelectAccessory: (accessory) => this.handleSelectMenuAccessory(accessory),
      onSelectLoadout: (loadout) => this.handleSelectMenuLoadout(loadout),
      onSelectSkin: (skin) => this.handleSelectMenuSkin(skin),
      onPreviewSkin: (skin) => this.setMenuSkinIfAvailable(skin),
      onLoadCustomGlb: (animal, file) => this.handleLoadCustomGlb(animal, file),
      onClearCustomGlb: (animal) => this.handleClearCustomGlb(animal),
      onNameChange: (name) => {
        this.playerName = name;
        this.saveProfile();
      },
      onStartSolo: (opts) => this.startSoloMatch(opts),
      onCreateRoom: (opts) => this.createOnlineRoom(opts),
      onJoinRoom: (opts) => this.joinOnlineRoom(opts),
      onLobbySelectAnimal: (animal) => this.handleLobbySelectAnimal(animal),
      onLobbySelectAccessory: (accessory) => this.handleLobbySelectAccessory(accessory),
      onLobbySelectLoadout: (loadout) => this.handleLobbySelectLoadout(loadout),
      onLobbySelectSkin: (skin) => this.handleLobbySelectSkin(skin),
      onLobbySelectTeam: (team) => this.handleLobbySelectTeam(team),
      onLobbySendSticker: (stickerId) => this.handleLobbySendSticker(stickerId),
      onLobbyUpdateSettings: (settings) => this.handleLobbyUpdateSettings(settings),
      onLobbyToggleReady: () => {
        this.sound.unlock();
        this.sound.playUiClick();
        this.netClient?.toggleReady();
      },
      onLobbyStartGame: () => {
        this.sound.unlock();
        this.sound.playUiClick();
        const activeHumans = this.currentLobby
          ? this.currentLobby.players.filter((p) => !p.isSpectatorQueue).length
          : 0;
        this.netClient?.startGame(activeHumans >= 7 ? 'server' : undefined);
      },
      onLobbyLeave: () => this.leaveToMenu(),
      onToggleMute: () => this.toggleMute(),
      onToggleBgm: () => this.toggleBgm(),
      onToggleQuality: () => this.toggleQuality(),
      onToggleFullscreen: () => this.toggleFullscreen(),
      onCycleCameraZoom: () => this.handleCycleCameraZoom(),
      onEmote: (emote) => this.triggerEmote(emote),
      onPodiumEmote: (emote) => this.handlePodiumEmote(emote),
      onSelectSpectatorItem: (item) => this.handleSelectSpectatorItem(item),
      onVoteMap: (map) => this.handleVoteMap(map),
      onLaunchVotedMap: (map) => this.launchNextMapMatch(map),
      onDojoSpawnWeapon: (weapon) => this.handleDojoSpawnWeapon(weapon),
      onSkipReplay: () => this.finishReplayAndEnterPodium(),
      onRollCapsule: () => this.handleRollCapsule(),
      onClaimDailyQuest: (questId) => this.handleClaimDailyQuest(questId),
      onOpenGiftBox: (costCoins) => this.handleOpenGiftBox(costCoins),
      onEquipTrail: (trail) => this.handleEquipTrail(trail),
      onEquipTitle: (title) => this.handleEquipTitle(title),
      onTogglePhotoMode: () => this.togglePhotoMode(),
      onSnapPhoto: () => this.snapPhotoModePolaroid(),
      onAdjustPhotoZoom: (delta) => this.adjustPhotoModeZoom(delta),
      onToggleSnowfall: () => this.toggleSnowfall(),
      onToggleMenuStage: () => this.toggleMenuStageTheme(),
      onPreviewMenuMove: (move) => this.handlePreviewMenuMove(move),
      onSaveKeybinds: (cfg) => this.handleSaveKeybinds(cfg),
      onResetKeybinds: () => this.handleResetKeybinds(),
      onSelectControlPreset: (preset) => this.handleSelectControlPreset(preset),
      onChangeCustomRules: (rules) => this.handleChangeCustomRules(rules),
      onFetchPublicRooms: () => NetworkClient.fetchPublicRooms(),
      onTouchMove: (x, z, sprint) => this.input.setTouchMove(x, z, sprint),
      onTouchAction: (action: ActionKey, pressed: boolean) =>
        this.input.setTouchAction(action, pressed),
      onTogglePause: () => this.toggleSoloPause(),
      onResumeSolo: () => this.resumeSolo(),
      onChangeSoloDifficulty: (difficulty) => this.changeSoloDifficulty(difficulty),
      onRestartSolo: () => this.restartSolo(),
      onPlayAgain: () => this.handlePlayAgain(),
      onLeaveMatch: () => this.leaveToMenu(),
      onOpenEditor: (initialMap) => this.enterEditor(initialMap),
      onEditorUpdateMap: (def) => this.handleEditorUpdateMap(def),
      onEditorSaveMap: (def) => this.handleEditorSaveMap(def),
      onEditorDeleteMap: (id) => this.handleEditorDeleteMap(id),
      onEditorPlayMap: (def) => this.playCustomMap(def),
      onEditorSendToRoom: (def) => this.sendCustomMapToRoom(def),
      onEditorExit: () => this.exitEditor(),
      onLobbyTogglePlazaWalk: () => this.toggleLobbyPlazaWalk(),
    });

    const prefilledRoom = this.readRoomParam();
    this.scene.setOnMenuPreviewEnd(() => {
      this.ui.syncMenuPreviewMove('idle');
    });
    this.scene.setOnCameraZoomChange((preset) => {
      this.cameraZoomPreset = preset;
      this.ui.syncCameraZoomPreset(preset);
    });
    this.scene.setOnCinemaCue((cue) => {
      this.ui.triggerCinemaOverlayCue(cue.kind, cue.intensity, this.graphicsQuality);
    });
    this.scene.setModeMenu(this.selectedAnimal, this.selectedAccessory);
    this.scene.setMenuLoadout(this.selectedLoadout);
    this.setMenuSkinIfAvailable(this.selectedSkin);
    this.ui.showMenu({
      name: this.playerName,
      animal: this.selectedAnimal,
      p2Animal: this.selectedP2Animal,
      accessory: this.selectedAccessory,
      loadout: this.selectedLoadout,
      skin: this.selectedSkin,
      profile: {
        wins: this.profileWins,
        kos: this.profileKos,
        winStreak: this.soloWinStreak,
        unlockAll: this.unlockAllCosmetics,
      },
      soloMode: this.soloMode,
      botDifficulty: this.botDifficulty,
      localCoop: this.localCoop,
      customRules: this.customRules,
      progression: this.progression,
      keybinds: this.keybinds,
      controlPreset: this.controlPreset,
      hasCustomModel: this.scene.hasUserAnimalGlbOverride(this.selectedAnimal),
      isModelLoaded: this.scene.hasAnimalModel(this.selectedAnimal) || this.scene.isManifestSettled(),
      prefilledRoomCode: prefilledRoom,
      muted: this.sound.isMuted(),
      bgmEnabled: this.sound.isBgmEnabled(),
      quality: this.graphicsQuality,
      snowfallEnabled: this.snowfallEnabled,
      menuStageTheme: this.menuStageTheme,
    });

    this.scene.setOnAnimalModelReady(
      (loadedAnimal) => {
        if (this.disposed) return;
        this.ui.setCustomModelActive(loadedAnimal, this.scene.hasUserAnimalGlbOverride(loadedAnimal));
        if (loadedAnimal === this.selectedAnimal) {
          this.ui.setMenuModelLoading(false);
        }
      },
      () => {
        if (this.disposed) return;
        this.ui.setMenuModelLoading(false);
      }
    );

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
    this.clearPhotoKeySuppression();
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
        this.ui.updatePerfBadge(this.currentFps, this.currentPingMs, this.transportMode);
      }
    }

    const modalOpen = this.ui.isModalOpen();
    if (modalOpen && !this.wasModalOpen) {
      this.input.clearHeldState();
    }
    this.wasModalOpen = modalOpen;

    const photoFrozen =
      this.photoModeActive &&
      (this.screen === 'match' || (this.screen === 'lobby' && this.lobbyPlazaWalkActive));
    const isPaused = Boolean(this.localClient?.isPaused()) || photoFrozen;

    if (this.screen === 'match' && this.replayActive) {
      this.advanceReplay(dt);
    } else if (this.screen === 'lobby' && this.lobbyPlazaWalkActive && !photoFrozen) {
      const playerInput = modalOpen ? { ...NEUTRAL_INPUT } : this.input.getInput();
      if (!modalOpen) {
        this.netClient?.sendInput(playerInput);
        this.maybeTriggerPlazaInteract(this.latestPlazaSnapshot, playerInput);
      }
      if (this.latestPlazaSnapshot) {
        this.scene.updateMatch(
          this.latestPlazaSnapshot,
          dt,
          this.localPlayerId,
          modalOpen ? null : playerInput
        );
      }
    } else if (this.screen === 'match' && photoFrozen && this.transportMode === 'p2p-host' && this.p2pHostSim) {
      if (this.localPlayerId) {
        this.p2pHostSim.setInput(this.localPlayerId, { ...NEUTRAL_INPUT });
      }
      this.stepP2PHost(dt, now);
    } else if (this.screen === 'match' && !isPaused) {
      const useLocalCoop = Boolean(this.localClient && this.activeMatchLocalCoop);
      const playerInput = modalOpen ? { ...NEUTRAL_INPUT } : this.input.getInput();
      const p2Input = modalOpen ? { ...NEUTRAL_INPUT } : useLocalCoop ? this.input.getP2Input() : null;
      if (this.transportMode === 'p2p-host' && this.p2pHostSim) {
        if (this.localPlayerId) {
          this.p2pHostSim.setInput(this.localPlayerId, playerInput);
        }
        this.stepP2PHost(dt, now);
      } else {
        if (this.session) {
          this.session.sendInput(playerInput);
        }
        if (this.localClient) {
          if (useLocalCoop && p2Input) {
            this.localClient.sendP2Input(p2Input);
          }
          this.localClient.tick(dt);
        }
      }
      if (this.latestSnapshot && this.latestSnapshot.phase !== 'match_end') {
        if (!modalOpen && (this.latestSnapshot.map === 'plaza' || this.latestSnapshot.isPlaza)) {
          this.maybeTriggerPlazaInteract(this.latestSnapshot, playerInput);
        }
        const predInput =
          !modalOpen && (this.transportMode === 'p2p-guest' || this.transportMode === 'server')
            ? playerInput
            : null;
        this.scene.updateMatch(
          this.latestSnapshot,
          dt,
          this.localPlayerId,
          predInput,
          useLocalCoop ? 'local-2' : null
        );
      }
    }

    this.scene.render(photoFrozen ? dt : isPaused ? 0 : dt);
    this.rafId = window.requestAnimationFrame(this.frameLoop);
  };

  private readRoomParam(): string {
    const params = new URLSearchParams(window.location.search);
    const room = params.get('room') ?? '';
    return room.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
  }

  private readUnlockAllParam(): boolean {
    try {
      const params = new URLSearchParams(window.location.search);
      return params.get('unlockAll') === '1';
    } catch {
      return false;
    }
  }

  private setMenuSkinIfAvailable(skin: SkinId): void {
    const sceneWithSkin = this.scene as SceneManager & { setMenuSkin?: (skin: SkinId) => void };
    sceneWithSkin.setMenuSkin?.(skin);
  }

  private async prefetchLanInfo(): Promise<void> {
    this.lanInfo = await NetworkClient.fetchLanInfo();
    if (this.screen === 'lobby' && this.currentLobby && this.localPlayerId) {
      this.ui.updateLobby(
        this.currentLobby,
        this.localPlayerId,
        this.lanInfo,
        this.lobbyChatMessages
      );
    }
  }

  private handleSelectMenuAnimal(animal: AnimalId): void {
    const safeAnimal = normalizeAnimalId(animal);
    this.sound.unlock();
    this.sound.stopMenuPreviewAudio();
    this.sound.playUiClick();
    this.sound.playAnimalVoice(safeAnimal);
    this.selectedAnimal = safeAnimal;
    this.saveProfile();
    this.scene.setMenuAnimal(safeAnimal, true, this.selectedAccessory);
    this.scene.setMenuLoadout(this.selectedLoadout);
    this.setMenuSkinIfAvailable(this.selectedSkin);
    this.ui.syncMenuPreviewMove('idle');
    this.ui.setMenuModelLoading(
      !this.scene.hasAnimalModel(safeAnimal) && !this.scene.isManifestSettled()
    );
    this.ui.setCustomModelActive(safeAnimal, this.scene.hasUserAnimalGlbOverride(safeAnimal));
  }

  private handleSelectP2Animal(animal: AnimalId): void {
    const safeAnimal = normalizeAnimalId(animal, 'otter');
    this.sound.unlock();
    this.sound.playUiClick();
    this.sound.playAnimalVoice(safeAnimal);
    this.selectedP2Animal = safeAnimal;
    try {
      window.localStorage?.setItem('fb_p2_animal', safeAnimal);
    } catch {
      // ignore storage failure
    }
  }

  private handlePodiumEmote(emote: PodiumEmote): void {
    if (this.screen !== 'match' || this.latestSnapshot?.phase !== 'match_end') return;
    this.sound.unlock();
    this.sound.playUiClick();
    const localFighter = this.localPlayerId
      ? this.latestSnapshot.fighters.find((f) => f.id === this.localPlayerId)
      : undefined;
    if (emote === 'jump') {
      this.sound.playFirework();
    } else if (localFighter) {
      this.sound.playAnimalVoice(normalizeAnimalId(localFighter.animal));
    }
    this.scene.triggerPodiumEmote(emote, this.localPlayerId);
  }

  private handlePreviewMenuMove(move: MenuPreviewMove): void {
    this.sound.unlock();
    if (this.screen !== 'menu') return;
    this.scene.triggerMenuPreviewMove(move);
    this.sound.playMenuPreviewMove(move, this.selectedAnimal);
    this.ui.syncMenuPreviewMove(move);
  }

  private handleSelectMenuAccessory(accessory: AccessoryId): void {
    this.handleSelectMenuLoadout(normalizeLoadout(undefined, accessory));
  }

  private handleSelectMenuLoadout(loadout: AccessoryLoadout): void {
    this.sound.unlock();
    this.sound.playUiClick();
    this.selectedLoadout = sanitizeUnlockedLoadout(
      loadout,
      this.profileWins,
      this.profileKos,
      this.unlockAllCosmetics
    );
    this.selectedAccessory = loadoutPrimaryAccessory(this.selectedLoadout);
    this.saveProfile();
    this.scene.setMenuLoadout(this.selectedLoadout);
  }

  private handleSelectMenuSkin(skin: SkinId): void {
    this.sound.unlock();
    this.sound.playUiClick();
    if (!isSkinUnlocked(skin, this.profileWins, this.profileKos, this.unlockAllCosmetics)) {
      this.ui.showErrorToast(`🔒 Mở khóa ${SKINS[skin].name}: ${SKINS[skin].unlockRule}`);
      return;
    }
    this.selectedSkin = skin;
    this.saveProfile();
    this.setMenuSkinIfAvailable(skin);
  }

  private async handleLoadCustomGlb(animal: AnimalId, file: File): Promise<void> {
    const safeAnimal = normalizeAnimalId(animal);
    this.sound.unlock();
    this.sound.playUiClick();
    try {
      const ok = await this.scene.loadCustomAnimalGlb(safeAnimal, file);
      if (ok) {
        this.sound.playAnimalVoice(safeAnimal);
        this.scene.setMenuAnimal(safeAnimal, true, this.selectedAccessory);
        this.scene.setMenuLoadout(this.selectedLoadout);
        this.setMenuSkinIfAvailable(this.selectedSkin);
        this.ui.setMenuModelLoading(false);
        this.ui.setCustomModelActive(safeAnimal, this.scene.hasUserAnimalGlbOverride(safeAnimal));
        this.ui.showInfoToast(`Đã nạp mô hình 3D tùy chỉnh cho ${ANIMALS[safeAnimal].name}!`);
      } else {
        this.ui.showErrorToast('Không thể đọc file .glb/.gltf này!');
      }
    } catch {
      this.ui.showErrorToast('Lỗi khi nạp file mô hình 3D!');
    }
  }

  private handleClearCustomGlb(animal: AnimalId): void {
    const safeAnimal = normalizeAnimalId(animal);
    this.sound.unlock();
    this.sound.playUiClick();
    this.scene.clearCustomAnimalGlb(safeAnimal);
    this.scene.setMenuAnimal(safeAnimal, false, this.selectedAccessory);
    this.scene.setMenuLoadout(this.selectedLoadout);
    this.setMenuSkinIfAvailable(this.selectedSkin);
    this.ui.setMenuModelLoading(
      !this.scene.hasAnimalModel(safeAnimal) && !this.scene.isManifestSettled()
    );
    this.ui.setCustomModelActive(safeAnimal, this.scene.hasUserAnimalGlbOverride(safeAnimal));
    this.ui.showInfoToast(`Đã khôi phục mô hình 3D gốc cho ${ANIMALS[safeAnimal].name}!`);
  }

  private handleLobbySelectAnimal(animal: AnimalId): void {
    const safeAnimal = normalizeAnimalId(animal);
    this.sound.unlock();
    this.sound.playUiClick();
    this.sound.playAnimalVoice(safeAnimal);
    this.selectedAnimal = safeAnimal;
    this.saveProfile();
    this.scene.setMenuAnimal(safeAnimal, true, this.selectedAccessory);
    this.scene.setMenuLoadout(this.selectedLoadout);
    this.setMenuSkinIfAvailable(this.selectedSkin);
    this.netClient?.selectAnimal(safeAnimal);
  }

  private handleLobbySelectAccessory(accessory: AccessoryId): void {
    this.handleLobbySelectLoadout(normalizeLoadout(undefined, accessory));
  }

  private handleLobbySelectLoadout(loadout: AccessoryLoadout): void {
    this.sound.unlock();
    this.sound.playUiClick();
    this.selectedLoadout = sanitizeUnlockedLoadout(
      loadout,
      this.profileWins,
      this.profileKos,
      this.unlockAllCosmetics
    );
    this.selectedAccessory = loadoutPrimaryAccessory(this.selectedLoadout);
    this.saveProfile();
    this.scene.setMenuLoadout(this.selectedLoadout);
    this.netClient?.selectLoadout(this.selectedLoadout);
  }

  private handleLobbySelectSkin(skin: SkinId): void {
    this.sound.unlock();
    this.sound.playUiClick();
    if (!isSkinUnlocked(skin, this.profileWins, this.profileKos, this.unlockAllCosmetics)) {
      this.ui.showErrorToast(`🔒 Mở khóa ${SKINS[skin].name}: ${SKINS[skin].unlockRule}`);
      return;
    }
    this.selectedSkin = skin;
    this.saveProfile();
    this.setMenuSkinIfAvailable(skin);
    this.netClient?.selectSkin(skin);
  }

  private handleLobbySelectTeam(team: TeamId): void {
    this.sound.unlock();
    this.sound.playUiClick();
    this.netClient?.selectTeam(team);
  }

  private handleLobbySendSticker(stickerId: string): void {
    this.sound.unlock();
    this.sound.playUiClick();
    this.netClient?.sendLobbyChat(stickerId);
  }

  private handleLobbyUpdateSettings(settings: Partial<LobbySettings>): void {
    this.sound.unlock();
    this.sound.playUiClick();
    this.netClient?.updateSettings(settings);
  }

  private soloModeToGameMode(mode: SoloMode): GameMode {
    if (mode === 'teams') return 'teams';
    if (mode === 'soccer') return 'soccer';
    if (mode === 'koth') return 'koth';
    if (mode === 'party_cup') return 'party_cup';
    if (mode === 'candy_heist') return 'candy_heist';
    if (mode === 'hockey') return 'hockey';
    if (mode === 'dojo') return 'dojo';
    if (mode === 'boss_raid') return 'boss_raid';
    if (mode === 'obstacle_race') return 'obstacle_race';
    if (mode === 'plaza') return 'plaza';
    return 'brawl';
  }

  private resolveSignatureMap(
    gameMode: GameMode,
    chosen: MapChoice,
    bossId?: BossId
  ): MapChoice {
    if (gameMode === 'soccer') return 'stadium';
    if (gameMode === 'candy_heist') return 'candy_factory';
    if (gameMode === 'hockey') return 'ice_rink';
    if (gameMode === 'obstacle_race') return 'gauntlet';
    if (gameMode === 'plaza') return 'plaza';
    if (gameMode === 'boss_raid') return BOSSES[bossId ?? this.soloBossId].arenaMap;
    return chosen;
  }

  private startSoloMatch(opts: {
    name: string;
    animal: AnimalId;
    p2Animal?: AnimalId;
    accessory: AccessoryId;
    loadout?: AccessoryLoadout;
    skin?: SkinId;
    soloMode: SoloMode;
    botDifficulty: BotDifficulty;
    map: MapChoice;
    botCount: number;
    targetScore: number;
    localCoop?: boolean;
    customRules?: CustomMatchRules;
    bossId?: BossId;
    customMap?: CustomMapDefinition | null;
  }): void {
    this.sound.unlock();
    this.sound.stopMenuPreviewAudio();
    this.sound.playUiClick();
    this.cleanupSession();

    this.playerName = opts.name;
    this.selectedAnimal = normalizeAnimalId(opts.animal);
    if (opts.p2Animal) {
      this.selectedP2Animal = normalizeAnimalId(opts.p2Animal, 'otter');
      try {
        window.localStorage?.setItem('fb_p2_animal', this.selectedP2Animal);
      } catch {
        // ignore storage failure
      }
    }
    this.selectedLoadout = sanitizeUnlockedLoadout(
      normalizeLoadout(opts.loadout, opts.accessory),
      this.profileWins,
      this.profileKos,
      this.unlockAllCosmetics
    );
    this.selectedAccessory = loadoutPrimaryAccessory(this.selectedLoadout);
    if (
      opts.skin &&
      isSkinUnlocked(opts.skin, this.profileWins, this.profileKos, this.unlockAllCosmetics)
    ) {
      this.selectedSkin = opts.skin;
    }
    this.soloMode = opts.soloMode;
    if (opts.bossId) {
      this.soloBossId = opts.bossId;
    }
    if (opts.customMap !== undefined) {
      this.soloCustomMap = opts.customMap;
    }
    const normalizedDiff = normalizeBotDifficulty(opts.botDifficulty);
    this.botDifficulty = normalizedDiff;
    const effectiveLocalCoop = opts.soloMode === 'dojo' ? false : Boolean(opts.localCoop);
    this.localCoop = effectiveLocalCoop;
    this.activeMatchLocalCoop = effectiveLocalCoop;
    if (opts.customRules) {
      this.customRules = { ...opts.customRules };
    }
    this.matchOutcomeRecorded = false;
    this.matchLocalKos = 0;
    this.polaroidDataUrl = null;
    this.resetReplayState();
    this.saveProfile();

    const gameMode = this.soloModeToGameMode(opts.soloMode);
    const resolvedMap: MapChoice = this.resolveSignatureMap(gameMode, opts.map, this.soloBossId);
    const activeCustomMap =
      resolvedMap === 'custom'
        ? (opts.customMap ?? this.soloCustomMap ?? STARTER_CUSTOM_MAPS[0])
        : null;
    const localId = effectiveLocalCoop ? 'local-1' : 'local-player';
    const clampedBots = Math.min(PHYSICS.MAX_FIGHTERS - 1, Math.max(0, opts.botCount));
    const roster = this.buildSoloRoster(
      opts.name,
      this.selectedAnimal,
      this.selectedLoadout,
      this.selectedSkin,
      opts.soloMode,
      clampedBots,
      effectiveLocalCoop,
      this.selectedP2Animal
    );
    const targetScore =
      gameMode === 'dojo' || gameMode === 'plaza'
        ? 99
        : gameMode === 'boss_raid' || gameMode === 'obstacle_race'
          ? 1
          : opts.targetScore;
    const client = new LocalGameClient(
      {
        map: resolvedMap,
        targetScore,
        roster,
        botDifficulty: normalizedDiff,
        soloMode: opts.soloMode,
        gameMode,
        customRules: { ...this.customRules },
        localCoop: effectiveLocalCoop,
        bossId: gameMode === 'boss_raid' ? this.soloBossId : undefined,
        customMap: activeCustomMap,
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
    this.feedRateLimitMs.clear();
    this.clearMapVoteTimer();
    this.mapVoteWinnerHandled = null;

    this.screen = 'match';
    this.transportMode = 'solo';
    this.currentPingMs = null;
    this.input.setLocalCoop(effectiveLocalCoop);
    this.input.setInMatch(true);
    this.input.setSpectatorMode(false);
    this.ui.showMatch({
      localPlayerId: localId,
      muted: this.sound.isMuted(),
      bgmEnabled: this.sound.isBgmEnabled(),
      quality: this.graphicsQuality,
      snowfallEnabled: this.snowfallEnabled,
      isMultiplayer: false,
      localCoop: effectiveLocalCoop,
      botDifficulty: this.botDifficulty,
      cameraZoomPreset: this.cameraZoomPreset,
    });
    this.ui.syncSpectatorItem(this.input.getSpectatorItem());
    this.ui.updatePerfBadge(this.currentFps, this.currentPingMs, this.transportMode);

    client.emitInitialSnapshot();
  }

  private buildSoloRoster(
    playerName: string,
    playerAnimal: AnimalId,
    playerLoadout: AccessoryLoadout,
    playerSkin: SkinId,
    soloMode: SoloMode,
    botCount: number,
    localCoop: boolean,
    p2AnimalPref?: AnimalId
  ): RosterEntry[] {
    const isTeamMode =
      soloMode === 'teams' ||
      soloMode === 'soccer' ||
      soloMode === 'candy_heist' ||
      soloMode === 'hockey';
    const isCoopRaid = soloMode === 'boss_raid';
    const safePlayerAnimal = normalizeAnimalId(playerAnimal);
    const safeP2Animal = normalizeAnimalId(
      p2AnimalPref ?? this.selectedP2Animal,
      ANIMAL_IDS.find((id) => id !== safePlayerAnimal) ?? DEFAULT_ANIMAL_ID
    );
    const otherAnimals = this.shuffled(
      ANIMAL_IDS.filter((id) => id !== safePlayerAnimal && (!localCoop || id !== safeP2Animal))
    );
    const localId = localCoop ? 'local-1' : 'local-player';
    const roster: RosterEntry[] = [
      {
        id: localId,
        name: localCoop ? `${playerName} (P1)` : playerName,
        animal: safePlayerAnimal,
        isBot: false,
        color: PLAYER_COLORS[0],
        accessory: loadoutPrimaryAccessory(playerLoadout),
        loadout: playerLoadout,
        skin: playerSkin,
        trail: this.progression.equippedTrail,
        title: this.progression.equippedTitle,
        team: isCoopRaid ? 'blue' : isTeamMode ? 'red' : undefined,
      },
    ];

    if (localCoop) {
      roster.push({
        id: 'local-2',
        name: 'Người Chơi 2',
        animal: safeP2Animal,
        isBot: false,
        color: PLAYER_COLORS[1],
        skin: 'classic',
        team: isCoopRaid ? 'blue' : isTeamMode ? 'red' : undefined,
      });
    }

    const botNames = this.shuffled([...BOT_NAMES]);
    const personalities = this.shuffled([...BOT_PERSONALITY_IDS]);

    if (soloMode === 'duel') {
      if (!localCoop) {
        const bossAnimal =
          otherAnimals[0] ??
          ANIMAL_IDS.find((id) => id !== safePlayerAnimal) ??
          DEFAULT_ANIMAL_ID;
        const funAccessories = ACCESSORY_IDS.filter((a) => a !== 'none');
        const bossAccessory =
          funAccessories[Math.floor(Math.random() * funAccessories.length)] ?? 'cape';
        const bossSkin = SKIN_IDS[1 + Math.floor(Math.random() * (SKIN_IDS.length - 1))] ?? 'golden';
        roster.push({
          id: 'bot-boss',
          name: `Boss ${ANIMALS[bossAnimal].name}`,
          animal: bossAnimal,
          isBot: true,
          color: PLAYER_COLORS[1],
          accessory: bossAccessory,
          loadout: normalizeLoadout(undefined, bossAccessory),
          skin: bossSkin,
          personality: Math.random() < 0.5 ? 'brawler' : 'grappler',
        });
      }
      return roster;
    }

    const maxHumanlessBots = Math.max(0, PHYSICS.MAX_FIGHTERS - (localCoop ? 2 : 1));
    const effectiveBots =
      soloMode === 'dojo'
        ? 2
        : localCoop
          ? Math.max(2, Math.min(maxHumanlessBots, botCount - 1))
          : Math.min(maxHumanlessBots, Math.max(0, botCount));
    let redTeamCount = isTeamMode ? (localCoop ? 2 : 1) : 0;
    let blueTeamCount = 0;
    for (let i = 0; i < effectiveBots; i += 1) {
      const animal =
        i < otherAnimals.length
          ? otherAnimals[i]
          : ANIMAL_IDS[(i + 1) % ANIMAL_IDS.length];
      const name = soloMode === 'dojo' ? `Bù Nhìn #${i + 1}` : botNames[i % botNames.length] ?? `Bot ${i + 1}`;
      const botSkin =
        i % 3 === 1 ? SKIN_IDS[1 + (i % (SKIN_IDS.length - 1))] ?? 'classic' : 'classic';
      let team: TeamId | undefined;
      if (isCoopRaid) {
        team = 'blue';
      } else if (isTeamMode) {
        if (blueTeamCount < redTeamCount) {
          team = 'blue';
          blueTeamCount += 1;
        } else {
          team = 'red';
          redTeamCount += 1;
        }
      }
      roster.push({
        id: `bot-${i + 1}`,
        name,
        animal,
        isBot: true,
        color: PLAYER_COLORS[(i + (localCoop ? 2 : 1)) % PLAYER_COLORS.length],
        skin: botSkin,
        personality: personalities[i % personalities.length],
        team,
      });
    }

    return roster;
  }

  private createOnlineRoom(opts: {
    name: string;
    animal: AnimalId;
    accessory: AccessoryId;
    loadout?: AccessoryLoadout;
    skin?: SkinId;
  }): void {
    this.sound.unlock();
    this.sound.stopMenuPreviewAudio();
    this.sound.playUiClick();
    this.playerName = opts.name;
    this.selectedAnimal = normalizeAnimalId(opts.animal);
    this.selectedLoadout = sanitizeUnlockedLoadout(
      normalizeLoadout(opts.loadout, opts.accessory),
      this.profileWins,
      this.profileKos,
      this.unlockAllCosmetics
    );
    this.selectedAccessory = loadoutPrimaryAccessory(this.selectedLoadout);
    if (
      opts.skin &&
      isSkinUnlocked(opts.skin, this.profileWins, this.profileKos, this.unlockAllCosmetics)
    ) {
      this.selectedSkin = opts.skin;
    }
    this.saveProfile();

    const net = this.prepareNetworkClient();
    net.createRoom(
      opts.name,
      this.selectedAnimal,
      this.selectedAccessory,
      this.selectedLoadout,
      this.selectedSkin,
      this.progression.equippedTrail,
      this.progression.equippedTitle
    );
  }

  private joinOnlineRoom(opts: {
    roomCode: string;
    name: string;
    animal: AnimalId;
    accessory: AccessoryId;
    loadout?: AccessoryLoadout;
    skin?: SkinId;
  }): void {
    this.sound.unlock();
    this.sound.stopMenuPreviewAudio();
    this.sound.playUiClick();
    this.playerName = opts.name;
    this.selectedAnimal = normalizeAnimalId(opts.animal);
    this.selectedLoadout = sanitizeUnlockedLoadout(
      normalizeLoadout(opts.loadout, opts.accessory),
      this.profileWins,
      this.profileKos,
      this.unlockAllCosmetics
    );
    this.selectedAccessory = loadoutPrimaryAccessory(this.selectedLoadout);
    if (
      opts.skin &&
      isSkinUnlocked(opts.skin, this.profileWins, this.profileKos, this.unlockAllCosmetics)
    ) {
      this.selectedSkin = opts.skin;
    }
    this.saveProfile();

    const net = this.prepareNetworkClient();
    net.joinRoom(
      opts.roomCode,
      opts.name,
      this.selectedAnimal,
      this.selectedAccessory,
      this.selectedLoadout,
      this.selectedSkin,
      this.progression.equippedTrail,
      this.progression.equippedTitle
    );
  }

  private prepareNetworkClient(): NetworkClient {
    this.cleanupSession();

    const net = new NetworkClient({
      onRoomJoined: ({ playerId, lobby }) => {
        this.localPlayerId = playerId;
        this.currentLobby = lobby;
        this.lobbyChatMessages = [];
        this.lobbyPlazaWalkActive = false;
        this.latestPlazaSnapshot = null;
        this.screen = 'lobby';
        this.input.setInMatch(false);
        this.sound.setAmbientMap(null);
        this.sound.setUrgentBgm(false);
        this.syncBgmTheme(null);
        this.ui.showLobby(lobby, playerId, this.lanInfo, this.lobbyChatMessages, false);
        void this.prefetchLanInfo();
      },
      onLobbyState: (lobby) => {
        this.currentLobby = lobby;
        const self = lobby.players.find((p) => p.id === this.localPlayerId);
        if (self) {
          this.selectedAnimal = normalizeAnimalId(self.animal);
          if (self.skin) {
            this.selectedSkin = self.skin;
          }
          if (self.loadout) {
            this.selectedLoadout = normalizeLoadout(self.loadout, self.accessory);
            this.selectedAccessory = loadoutPrimaryAccessory(this.selectedLoadout);
          } else if (self.accessory) {
            this.selectedAccessory = self.accessory;
            this.selectedLoadout = normalizeLoadout(undefined, self.accessory);
          }
        }
        if (this.screen === 'match' && lobby.phase === 'lobby') {
          this.setPhotoMode(false);
          this.disposeP2PHostSim();
          this.transportMode = 'server';
          this.screen = 'lobby';
          this.lobbyPlazaWalkActive = false;
          this.latestPlazaSnapshot = null;
          this.input.setInMatch(false);
          this.sound.setAmbientMap(null);
          this.sound.setUrgentBgm(false);
          this.syncBgmTheme(null);
          this.activeMap = null;
          this.lastPhase = null;
          this.latestSnapshot = null;
          this.polaroidDataUrl = null;
          this.scene.setModeMenu(this.selectedAnimal, this.selectedAccessory);
          this.scene.setMenuLoadout(this.selectedLoadout);
          this.setMenuSkinIfAvailable(this.selectedSkin);
          if (this.localPlayerId) {
            this.ui.showLobby(lobby, this.localPlayerId, this.lanInfo, this.lobbyChatMessages, false);
          }
          return;
        }
        if (this.screen === 'lobby' && this.localPlayerId) {
          this.ui.updateLobby(
            lobby,
            this.localPlayerId,
            this.lanInfo,
            this.lobbyChatMessages,
            this.lobbyPlazaWalkActive
          );
        }
      },
      onLobbyChat: (message) => {
        this.lobbyChatMessages.push(message);
        if (this.lobbyChatMessages.length > 15) {
          this.lobbyChatMessages.shift();
        }
        if (this.screen === 'lobby') {
          this.ui.appendLobbyChat(message);
        }
      },
      onP2PStart: ({ roster, settings }) => {
        this.startP2PMatch(roster, settings);
      },
      onPeerInput: (peerId, input) => {
        this.p2pHostSim?.setInput(peerId, input);
      },
      onPeerPlayAgain: () => {
        if (this.transportMode === 'p2p-host') {
          this.resetP2PHostMatch();
        }
      },
      onPeerVoteMap: (peerId, map) => {
        if (this.transportMode === 'p2p-host' && this.p2pHostSim) {
          const simWithVote = this.p2pHostSim as GameSimulation & {
            castMapVote?: (playerId: string, chosen: MapId) => void;
          };
          simWithVote.castMapVote?.(peerId, map);
        }
      },
      onPeerDojoSpawn: (peerId, weapon) => {
        if (this.transportMode === 'p2p-host' && this.p2pHostSim) {
          const simWithDojo = this.p2pHostSim as GameSimulation & {
            spawnDojoWeapon?: (w: WeaponType, nearId?: string) => void;
          };
          simWithDojo.spawnDojoWeapon?.(weapon, peerId);
        }
      },
      onPeerPlazaInteract: (peerId) => {
        if (this.transportMode === 'p2p-host' && this.p2pHostSim) {
          const simWithPlaza = this.p2pHostSim as GameSimulation & {
            triggerPlazaInteract?: (playerId: string) => boolean | void;
          };
          simWithPlaza.triggerPlazaInteract?.(peerId);
        }
      },
      onHostBye: () => {
        if (this.transportMode === 'p2p-guest') {
          this.cleanupSession();
          this.returnToMenuScreen();
          this.ui.showErrorToast('Chủ phòng P2P đã kết thúc trận đấu!');
        }
      },
      onSnapshot: (snapshot) => {
        if ((this.screen === 'lobby' || this.screen === 'editor') && snapshot.isPlaza) {
          this.handleLobbyPlazaSnapshot(snapshot);
          return;
        }
        if (this.screen !== 'match') {
          if (this.transportMode !== 'p2p-guest') {
            this.transportMode = 'server';
          }
          this.lobbyPlazaWalkActive = false;
          this.latestPlazaSnapshot = null;
          this.screen = 'match';
          this.activeMap = null;
          this.lastPhase = null;
          this.latestSnapshot = null;
          this.matchOutcomeRecorded = false;
          this.matchLocalKos = 0;
          this.polaroidDataUrl = null;
          this.feedRateLimitMs.clear();
          this.clearMapVoteTimer();
          this.mapVoteWinnerHandled = null;
          this.input.setInMatch(true);
          this.input.setSpectatorMode(false);
          this.ui.showMatch({
            localPlayerId: this.localPlayerId,
            muted: this.sound.isMuted(),
            bgmEnabled: this.sound.isBgmEnabled(),
            quality: this.graphicsQuality,
            snowfallEnabled: this.snowfallEnabled,
            isMultiplayer: true,
            cameraZoomPreset: this.cameraZoomPreset,
          });
          this.ui.syncSpectatorItem(this.input.getSpectatorItem());
          this.ui.updatePerfBadge(this.currentFps, this.currentPingMs, this.transportMode);
        }
        this.handleSnapshot(snapshot);
      },
      onPing: (pingMs) => {
        this.currentPingMs = pingMs;
        if (this.screen === 'match') {
          this.ui.updatePerfBadge(this.currentFps, this.currentPingMs, this.transportMode);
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

    if (exitedPodium) {
      this.matchOutcomeRecorded = false;
      this.matchLocalKos = 0;
      this.polaroidDataUrl = null;
      this.lastCinemaRoundKey = null;
      this.lastBlackholePhase = null;
      this.clearMapVoteTimer();
      this.mapVoteWinnerHandled = null;
      this.resetReplayState();
      this.input.setInMatch(true);
    }

    if (this.replayActive && snapshot.phase === 'match_end') {
      this.replayPendingEndSnapshot = snapshot;
      this.latestSnapshot = snapshot;
      this.lastPhase = snapshot.phase;
      this.sound.setSlowMoAudio(true);
      return;
    }

    if (mapChanged || exitedPodium) {
      if (this.photoModeActive) {
        this.setPhotoMode(false);
      }
      const sceneMatch = this.scene as SceneManager & {
        setModeMatch: (map: MapId, customMap?: CustomMapDefinition | null) => void;
      };
      sceneMatch.setModeMatch(snapshot.map, snapshot.customMap ?? null);
      this.sound.setAmbientMap(snapshot.map);
      this.syncBgmTheme(snapshot.map, snapshot.gameMode, false);
      this.activeMap = snapshot.map;
    }

    const localFighterSnap = this.localPlayerId
      ? snapshot.fighters.find((f) => f.id === this.localPlayerId)
      : undefined;
    const isQueueSpectator = Boolean(
      !localFighterSnap && this.screen === 'match' && this.currentLobby
    );
    const isSpectator = Boolean(
      ((localFighterSnap && !localFighterSnap.alive) || isQueueSpectator) &&
        snapshot.phase === 'playing'
    );
    this.input.setSpectatorMode(isSpectator);

    const isUrgent = snapshot.phase === 'playing' && snapshot.roundTimer <= 15;
    this.sound.setUrgentBgm(isUrgent);
    this.syncBgmTheme(snapshot.map, snapshot.gameMode, isUrgent);
    if (
      snapshot.phase === 'playing' &&
      !snapshot.isReplay &&
      !this.photoModeActive &&
      localFighterSnap?.alive &&
      localFighterSnap.grounded &&
      localFighterSnap.action === 'run' &&
      Math.hypot(localFighterSnap.vx, localFighterSnap.vz) > 1.8
    ) {
      this.sound.playFootstep(snapshot.map);
    }
    this.handleCinemaEffects(snapshot);

    if (snapshot.events.length > 0) {
      this.scene.handleEvents(snapshot.events);
      this.sound.handleEvents(snapshot.events, snapshot.fighters);
      this.emitKillFeedEvents(snapshot);
      this.handlePlazaGachaEvents(snapshot);
      if (snapshot.phase === 'playing') {
        for (const ev of snapshot.events) {
          if (
            ev.type === 'ko' ||
            ev.type === 'chargeHit' ||
            ev.type === 'parry' ||
            ev.type === 'goal' ||
            ev.type === 'candyScore' ||
            ev.type === 'explosion' ||
            ev.type === 'ultimate' ||
            ev.type === 'bossDefeat'
          ) {
            this.lastHighlightFighterId = ev.actorId ?? ev.targetId ?? this.lastHighlightFighterId;
          }
        }
      }
    }

    if (snapshot.phase === 'playing' && !snapshot.isReplay && snapshot.gameMode !== 'dojo') {
      this.recordReplayFrame(snapshot);
    }

    if (snapshot.phase === 'match_end' && this.lastPhase !== 'match_end') {
      this.sound.playTrailerBoom();
      this.recordProgressionOnMatchEnd(snapshot);
      if (
        !this.replayPlayedForMatch &&
        snapshot.gameMode !== 'dojo' &&
        this.replayCount > 8
      ) {
        this.startInstantReplay(snapshot);
        return;
      }
      this.enterPodiumPhase(snapshot);
    } else if (snapshot.phase !== 'match_end') {
      this.matchOutcomeRecorded = false;
    }

    this.lastPhase = snapshot.phase;
    this.latestSnapshot = snapshot;

    this.publishMatchSnapshotToUI(snapshot);
  }

  private recordProgressionOnMatchEnd(snapshot: GameSnapshot): void {
    if (this.matchOutcomeRecorded) return;
    this.matchOutcomeRecorded = true;
    const prevWins = this.profileWins;
    const prevKos = this.profileKos;
    const localFighter = this.localPlayerId
      ? snapshot.fighters.find((f) => f.id === this.localPlayerId)
      : undefined;
    const isTeamMode =
      snapshot.gameMode === 'teams' ||
      snapshot.gameMode === 'soccer' ||
      snapshot.gameMode === 'candy_heist' ||
      snapshot.gameMode === 'hockey';
    const wonMatch = Boolean(
      localFighter &&
        (snapshot.winnerId === localFighter.id ||
          (snapshot.gameMode === 'boss_raid' &&
            Boolean(snapshot.boss) &&
            snapshot.boss!.hp <= 0) ||
          (isTeamMode &&
            localFighter.team &&
            snapshot.teamScores &&
            snapshot.teamScores[localFighter.team] >
              snapshot.teamScores[localFighter.team === 'red' ? 'blue' : 'red']))
    );
    const isDojo =
      snapshot.gameMode === 'dojo' || snapshot.gameMode === 'plaza' || Boolean(snapshot.isPlaza);
    if (!isDojo) {
      if (wonMatch) {
        this.profileWins += 1;
        this.soloWinStreak += 1;
      } else if (localFighter) {
        this.soloWinStreak = 0;
      }
      const earnedKos = this.localClient
        ? this.localClient.getSoloStats().kos
        : this.matchLocalKos;
      this.profileKos += Math.max(0, earnedKos);
    }

    if (localFighter && !localFighter.isDummy) {
      const prevRankLevel = getRankInfo(this.progression.xp).level;
      const playerStats = this.localPlayerId ? snapshot.matchStats?.[this.localPlayerId] : undefined;
      const wearsFestiveHat =
        this.selectedLoadout.head === 'santa_hat' ||
        this.selectedLoadout.head === 'reindeer_antlers';
      const bossDefeated =
        snapshot.gameMode === 'boss_raid' &&
        Boolean(snapshot.boss) &&
        (snapshot.boss!.hp <= 0 || snapshot.boss!.action === 'defeated');
      const result = recordMatchProgression({
        won: wonMatch,
        stats: playerStats,
        winStreak: this.soloWinStreak,
        isDojo,
        animal: normalizeAnimalId(localFighter.animal),
        map: snapshot.map,
        wearsFestiveHat,
        cratesBroken: playerStats?.cratesBroken,
        bossesDefeated: bossDefeated ? 1 : 0,
        maxCombo: playerStats?.maxCombo,
      });
      this.progression = this.unlockAllCosmetics ? loadProgression(true) : result.state;
      this.ui.syncProgression(this.progression);
      const nextRank = getRankInfo(this.progression.xp);
      if (nextRank.level > prevRankLevel) {
        this.sound.playAchievement();
        this.ui.showInfoToast(
          `🎖️ Lên Cấp ${nextRank.level}! ${nextRank.tierEmoji} ${nextRank.tierName}`
        );
      }
      if (result.newlyUnlocked.length > 0) {
        this.sound.playAchievement();
        for (const achId of result.newlyUnlocked) {
          const meta = ACHIEVEMENTS[achId];
          this.ui.showInfoToast(
            `🏆 Thành tựu mới: ${meta.emoji} ${meta.name} (+${meta.rewardCoins} ⭐)!`
          );
        }
      }
    }

    this.saveProfile();
    this.notifyNewlyUnlockedCosmetics(prevWins, prevKos);
  }

  private enterPodiumPhase(snapshot: GameSnapshot): void {
    this.setPhotoMode(false);
    this.sound.setSlowMoAudio(false);
    this.scene.setModePodium(snapshot);
    this.sound.setAmbientMap(null);
    this.sound.setUrgentBgm(false);
    this.sound.playFirework();
    if (this.podiumFireworkTimer !== null) {
      window.clearTimeout(this.podiumFireworkTimer);
    }
    this.podiumFireworkTimer = window.setTimeout(() => {
      this.podiumFireworkTimer = null;
      if (!this.disposed && this.screen === 'match' && this.latestSnapshot?.phase === 'match_end') {
        this.sound.playFirework();
      }
    }, 480);
    const winner = snapshot.winnerId
      ? snapshot.fighters.find((f) => f.id === snapshot.winnerId)
      : undefined;
    this.triggerSceneCelebration(this.parseHexColor(winner?.color, 0xffd426));
    this.input.setInMatch(false);
    if (this.localClient) {
      this.ui.showSoloPause(false, this.botDifficulty);
    }
  }

  private handleCinemaEffects(snapshot: GameSnapshot): void {
    const slowMoActive =
      this.replayActive ||
      (snapshot.phase !== 'match_end' && (snapshot.slowMoTimer ?? 0) > 0.05);
    this.sound.setSlowMoAudio(slowMoActive);

    if (snapshot.phase === 'playing' && !snapshot.isReplay) {
      const roundKey = `${snapshot.map}|${snapshot.round}`;
      if (this.lastCinemaRoundKey !== roundKey) {
        this.lastCinemaRoundKey = roundKey;
        this.sound.playRoundIntro();
      }
    }

    if (snapshot.hazard?.map === 'blackhole') {
      if (snapshot.hazard.phase === 'sucking' && this.lastBlackholePhase !== 'sucking') {
        this.sound.playTrailerBoom();
      }
      this.lastBlackholePhase = snapshot.hazard.phase;
    } else {
      this.lastBlackholePhase = null;
    }

    if (snapshot.events.length === 0) return;

    const aliveCount = snapshot.fighters.filter((f) => f.alive).length;
    for (const ev of snapshot.events) {
      const isP1Event =
        !this.localPlayerId || ev.actorId === this.localPlayerId || ev.targetId === this.localPlayerId;
      const isP2Event = Boolean(
        this.activeMatchLocalCoop && (ev.actorId === 'local-2' || ev.targetId === 'local-2')
      );
      const isLocalEvent = isP1Event || isP2Event;
      const rumbleLocal = (low: number, high: number, ms: number): void => {
        if (isP1Event) this.input.rumbleGamepad(low, high, ms, 0);
        if (isP2Event) this.input.rumbleGamepad(low, high, ms, 1);
      };
      const rumbleAllLocal = (low: number, high: number, ms: number): void => {
        this.input.rumbleGamepad(low, high, ms, 0);
        if (this.activeMatchLocalCoop) {
          this.input.rumbleGamepad(low, high, ms, 1);
        }
      };
      switch (ev.type) {
        case 'matchEnd':
          this.sound.playTrailerBoom();
          this.sound.playCrowdCheer(1.2);
          this.triggerSceneCelebration(this.resolveEventColor(snapshot, ev.actorId, 0xffd426));
          break;
        case 'roundEnd':
          this.sound.playCrowdCheer(1.0);
          this.triggerSceneCelebration(this.resolveEventColor(snapshot, ev.actorId, 0x38bdf8));
          break;
        case 'bossDefeat':
          this.sound.playFirework();
          this.sound.playCrowdCheer(1.3);
          rumbleAllLocal(0.85, 0.75, 220);
          this.triggerSceneCelebration(0xffd426);
          break;
        case 'raceFinish':
          this.sound.playFirework();
          this.sound.playCrowdCheer(1.15);
          if (isLocalEvent) {
            rumbleLocal(0.65, 0.85, 170);
          }
          this.triggerSceneCelebration(this.resolveEventColor(snapshot, ev.actorId, 0x38bdf8));
          break;
        case 'goal':
          this.sound.playFirework();
          this.sound.playCrowdCheer(1.25);
          rumbleAllLocal(0.65, 0.8, 170);
          this.triggerSceneCelebration(this.resolveEventColor(snapshot, ev.actorId, 0x38bdf8));
          break;
        case 'candyScore':
          this.sound.playFirework();
          this.sound.playCrowdCheer(1.1);
          if (isLocalEvent) {
            rumbleLocal(0.5, 0.75, 140);
          }
          this.triggerSceneCelebration(this.resolveEventColor(snapshot, ev.actorId, 0xf472b6));
          break;
        case 'explosion':
          this.sound.playTrailerBoom();
          rumbleAllLocal(0.8, 0.55, 180);
          break;
        case 'hit':
          if (ev.text === '💔 VỠ KHIÊN!') {
            if (isLocalEvent) {
              rumbleLocal(0.82, 0.9, 175);
              this.sound.playCrowdCheer(0.95);
            }
          } else if (isLocalEvent) {
            if (!ev.weaponType && ev.text === 'SONG PHI CƯỚC!') {
              rumbleLocal(0.76, 0.88, 150);
              this.sound.playCrowdCheer(0.88);
            } else if (
              !ev.weaponType &&
              (ev.text === 'ĐÁ XOAY!' || ev.text === 'MÓC HÀM!' || ev.moveVariant === 2)
            ) {
              rumbleLocal(0.56, 0.74, 115);
            } else {
              rumbleLocal(0.32, 0.52, 85);
            }
          }
          break;
        case 'dropkick':
          if (isLocalEvent) {
            const kickVariant =
              ev.moveVariant ??
              (ev.text === 'SONG PHI CƯỚC!' || (ev.intensity ?? 1) >= 1.3
                ? 2
                : ev.text === 'ĐÁ XOAY!'
                ? 1
                : 0);
            if (kickVariant === 2) {
              rumbleLocal(0.52, 0.72, 120);
            } else if (kickVariant === 1) {
              rumbleLocal(0.34, 0.48, 85);
            } else {
              rumbleLocal(0.22, 0.34, 60);
            }
          }
          break;
        case 'chargeHit':
          if (isLocalEvent) {
            rumbleLocal(0.85, 0.65, 160);
            this.sound.playCrowdCheer(0.9);
          }
          break;
        case 'ko':
          if ((snapshot.slowMoTimer ?? 0) > 0.05 || aliveCount <= 1) {
            this.sound.playTrailerBoom();
          }
          if (isLocalEvent) {
            rumbleLocal(0.95, 0.75, 220);
            this.sound.playCrowdCheer(1.05);
          }
          break;
        case 'shock':
          this.sound.playLightningCrack();
          if (isLocalEvent) {
            rumbleLocal(0.55, 0.75, 130);
          }
          break;
        case 'parry':
          this.sound.playLightningCrack();
          if (isLocalEvent) {
            const isReflect = ev.text === '🛡️ PHẢN ĐẠN!';
            rumbleLocal(isReflect ? 0.76 : 0.7, isReflect ? 0.95 : 0.9, isReflect ? 160 : 140);
            this.sound.playCrowdCheer(isReflect ? 1.1 : 1.0);
          }
          break;
        case 'clash':
          this.sound.playLightningCrack();
          rumbleAllLocal(0.6, 0.8, 120);
          break;
        case 'sleighDrop':
          this.sound.playCrowdCheer(0.9);
          rumbleAllLocal(0.35, 0.55, 110);
          break;
        case 'ultimate':
          if (ev.actorId === this.localPlayerId) {
            this.input.rumbleGamepad(0.9, 0.8, 220, 0);
            this.sound.playCrowdCheer(1.0);
          } else if (this.activeMatchLocalCoop && ev.actorId === 'local-2') {
            this.input.rumbleGamepad(0.9, 0.8, 220, 1);
            this.sound.playCrowdCheer(1.0);
          }
          break;
        default:
          break;
      }
    }
  }

  private resolveEventColor(snapshot: GameSnapshot, actorId?: string, fallback = 0xffd426): number {
    if (!actorId) return fallback;
    const fighter = snapshot.fighters.find((f) => f.id === actorId);
    if (!fighter) return fallback;
    if (fighter.team === 'red') return 0xff5252;
    if (fighter.team === 'blue') return 0x38bdf8;
    return this.parseHexColor(fighter.color, fallback);
  }

  private parseHexColor(color?: string, fallback = 0xffd426): number {
    if (!color) return fallback;
    const clean = color.trim().replace(/^#/, '');
    if (!/^[0-9a-fA-F]{6}$/.test(clean)) return fallback;
    const parsed = Number.parseInt(clean, 16);
    return Number.isFinite(parsed) ? parsed : fallback;
  }

  private triggerSceneCelebration(colorHex?: number): void {
    const sceneWithCelebration = this.scene as SceneManager & {
      triggerArenaCelebration?: (colorHex?: number) => void;
    };
    sceneWithCelebration.triggerArenaCelebration?.(colorHex);
  }

  private publishMatchSnapshotToUI(snapshot: GameSnapshot): void {
    const now = performance.now();
    const forceHud =
      snapshot.phase !== this.lastHudPhase ||
      snapshot.round !== this.lastHudRound ||
      snapshot.events.length > 0 ||
      snapshot.phase !== 'playing';
    if (!forceHud && now - this.lastHudPublishMs < 55) {
      return;
    }
    this.lastHudPublishMs = now;
    this.lastHudPhase = snapshot.phase;
    this.lastHudRound = snapshot.round;

    const soloSummary =
      snapshot.phase === 'match_end' && this.localClient
        ? { ...this.localClient.getSoloStats(), winStreak: this.soloWinStreak }
        : null;
    this.ui.updateMatchHUD(snapshot, soloSummary);

    const hasPhotoSnapEvent = snapshot.events.some((e) => e.type === 'photoSnap');
    if (
      snapshot.phase === 'match_end' &&
      (hasPhotoSnapEvent || snapshot.photoSnapped) &&
      !this.polaroidDataUrl
    ) {
      this.captureAndPublishPolaroid(snapshot);
    }

    const winnerMap =
      snapshot.phase === 'match_end' ? snapshot.mapVote?.winnerMap ?? null : null;
    if (winnerMap && this.mapVoteWinnerHandled !== winnerMap) {
      this.mapVoteWinnerHandled = winnerMap;
      if (this.localClient || (this.transportMode === 'p2p-host' && this.p2pHostSim)) {
        this.clearMapVoteTimer();
        this.mapVoteTransitionTimer = window.setTimeout(() => {
          this.launchNextMapMatch(winnerMap);
        }, 1100);
      }
    }
  }

  private recordReplayFrame(snapshot: GameSnapshot): void {
    // Record at ~20Hz (every 3rd 60Hz tick) into O(1) circular buffer — zero Array.shift(), -67% clones
    this.replayRecordCounter = (this.replayRecordCounter + 1) % 3;
    if (this.replayRecordCounter !== 0) return;

    const frame: GameSnapshot = {
      ...snapshot,
      events: [],
      fighters: snapshot.fighters.map((f) => ({ ...f })),
    };
    if (this.replayBuffer.length < GameController.REPLAY_MAX_FRAMES) {
      this.replayBuffer.push(frame);
      this.replayCount = this.replayBuffer.length;
      this.replayWriteIdx = this.replayCount % GameController.REPLAY_MAX_FRAMES;
    } else {
      this.replayBuffer[this.replayWriteIdx] = frame;
      this.replayWriteIdx = (this.replayWriteIdx + 1) % GameController.REPLAY_MAX_FRAMES;
      this.replayCount = GameController.REPLAY_MAX_FRAMES;
    }
  }

  private startInstantReplay(endSnapshot: GameSnapshot): void {
    this.setPhotoMode(false);
    this.replayPlayedForMatch = true;
    if (this.replayBuffer.length < GameController.REPLAY_MAX_FRAMES) {
      this.replayFrames = [...this.replayBuffer];
    } else {
      const ordered: GameSnapshot[] = new Array(GameController.REPLAY_MAX_FRAMES);
      for (let i = 0; i < GameController.REPLAY_MAX_FRAMES; i++) {
        ordered[i] =
          this.replayBuffer[(this.replayWriteIdx + i) % GameController.REPLAY_MAX_FRAMES];
      }
      this.replayFrames = ordered;
    }
    this.replayActive = true;
    this.replayIndex = 0;
    this.replayAccumSec = 0;
    this.replayFocusId =
      this.lastHighlightFighterId ?? endSnapshot.winnerId ?? endSnapshot.fighters[0]?.id ?? null;
    this.replayPendingEndSnapshot = endSnapshot;
    this.lastPhase = endSnapshot.phase;
    this.latestSnapshot = endSnapshot;
    this.input.setInMatch(false);
    if (this.localClient) {
      this.ui.showSoloPause(false, this.botDifficulty);
    }
    this.sound.playReplayWhoosh();
    this.sound.setSlowMoAudio(true);
    this.ui.showReplayBanner(true, 0.45);
  }

  private advanceReplay(dt: number): void {
    if (!this.replayActive) return;
    if (this.replayFrames.length === 0) {
      this.finishReplayAndEnterPodium();
      return;
    }
    const frameStep = Math.min(0.11, 3.5 / Math.max(1, this.replayFrames.length));
    this.replayAccumSec += dt;
    while (this.replayAccumSec >= frameStep) {
      this.replayAccumSec -= frameStep;
      this.replayIndex += 1;
    }
    if (this.replayIndex >= this.replayFrames.length) {
      this.finishReplayAndEnterPodium();
      return;
    }
    const baseFrame = this.replayFrames[this.replayIndex];
    const replaySnap: GameSnapshot = {
      ...baseFrame,
      events: [],
      isReplay: true,
      replaySpeed: 0.45,
      replayFocusId: this.replayFocusId,
    };
    this.scene.updateMatch(replaySnap, dt * 0.45, this.localPlayerId, null);
  }

  private finishReplayAndEnterPodium(): void {
    if (!this.replayActive) return;
    this.replayActive = false;
    this.sound.setSlowMoAudio(false);
    this.replayFrames = [];
    this.ui.showReplayBanner(false);
    const endSnap = this.replayPendingEndSnapshot;
    this.replayPendingEndSnapshot = null;
    if (!endSnap || this.screen !== 'match') return;
    this.enterPodiumPhase(endSnap);
    this.lastPhase = endSnap.phase;
    this.latestSnapshot = endSnap;
    this.publishMatchSnapshotToUI(endSnap);
  }

  private resetReplayState(): void {
    this.replayBuffer = [];
    this.replayWriteIdx = 0;
    this.replayCount = 0;
    this.replayRecordCounter = 0;
    this.replayFrames = [];
    this.replayActive = false;
    this.replayIndex = 0;
    this.replayAccumSec = 0;
    this.replayFocusId = null;
    this.lastHudPublishMs = 0;
    this.lastHudPhase = null;
    this.lastHudRound = -1;
    this.lastHighlightFighterId = null;
    this.replayPlayedForMatch = false;
    this.replayPendingEndSnapshot = null;
    this.ui.showReplayBanner(false);
  }

  private captureAndPublishPolaroid(snapshot: GameSnapshot): void {
    const sceneWithPolaroid = this.scene as SceneManager & {
      capturePolaroidDataUrl?: (winnerName: string, subtitle: string) => string | null;
    };
    if (!sceneWithPolaroid.capturePolaroidDataUrl) return;
    const winnerLabel =
      snapshot.winnerName ||
      (snapshot.gameMode === 'boss_raid' && snapshot.boss && snapshot.boss.hp > 0
        ? snapshot.boss.name
        : 'Nhà Vô Địch');
    const subtitle = `Hiệp ${snapshot.round} · ${MAPS[snapshot.map].name}`;
    const dataUrl = sceneWithPolaroid.capturePolaroidDataUrl(winnerLabel, subtitle);
    if (dataUrl) {
      this.polaroidDataUrl = dataUrl;
      this.ui.setMatchPolaroid(dataUrl);
      void savePolaroidToAlbum({
        dataUrl,
        winnerName: winnerLabel,
        mapName: MAPS[snapshot.map].name,
        subtitle,
      });
    }
  }

  private notifyNewlyUnlockedCosmetics(prevWins: number, prevKos: number): void {
    if (this.unlockAllCosmetics) return;
    for (const skin of SKIN_IDS) {
      if (
        !isSkinUnlocked(skin, prevWins, prevKos, false) &&
        isSkinUnlocked(skin, this.profileWins, this.profileKos, false)
      ) {
        this.ui.showInfoToast(`🎉 Mở khóa trang phục mới: ${SKINS[skin].emoji} ${SKINS[skin].name}!`);
      }
    }
    for (const acc of ['crown', 'angel_wings'] as const) {
      if (
        !isAccessoryUnlocked(acc, prevWins, prevKos, false) &&
        isAccessoryUnlocked(acc, this.profileWins, this.profileKos, false)
      ) {
        const label = acc === 'crown' ? '👑 Vương Miện' : '🪽 Cánh Thiên Thần';
        this.ui.showInfoToast(`🎉 Mở khóa phụ kiện mới: ${label}!`);
      }
    }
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
      if (ev.type === 'ko' && this.localPlayerId) {
        const victim = (ev.targetId ? byId.get(ev.targetId) : undefined) ??
          (ev.actorId ? byId.get(ev.actorId) : undefined);
        if (victim) {
          const recent = this.lastAttackerByTarget.get(victim.id);
          const attackerId =
            ev.targetId && ev.actorId && ev.actorId !== victim.id
              ? ev.actorId
              : recent && nowMs - recent.timeMs < 2500
                ? recent.actorId
                : undefined;
          if (attackerId === this.localPlayerId && victim.id !== this.localPlayerId) {
            this.matchLocalKos += 1;
          }
        }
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
            text: `${ANIMALS[normalizeAnimalId(attacker.animal)].emoji} ${attacker.name} hạ đo ván ${victim.name}!`,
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
        if (this.activeMap === 'volcano') {
          return {
            text: `🔥 ${victim.name} đã rơi xuống dung nham!`,
            tone: 'danger',
          };
        }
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
      case 'freeze': {
        const victim = target ?? actor;
        if (!victim) return null;
        return {
          text: `❄️ ${victim.name} bị đóng băng cứng đờ!`,
          tone: 'info',
        };
      }
      case 'shock': {
        const victim = target ?? actor;
        if (!victim) return null;
        return {
          text: `⚡ ${victim.name} bị chích điện tê tái!`,
          tone: 'ko',
        };
      }
      case 'plunger': {
        if (actor && target && actor.id !== target.id) {
          return {
            text: `🪠 ${actor.name} giật ngược ${target.name}!`,
            tone: 'info',
          };
        }
        return null;
      }
      case 'slip': {
        const victim = target ?? actor;
        if (!victim) return null;
        return {
          text: `🍌 ${victim.name} trượt vỏ chuối lộn nhào!`,
          tone: 'ko',
        };
      }
      case 'goal': {
        return {
          text: `⚽ VÀOOO! ${ev.text || 'Bàn thắng siêu phẩm!'}`,
          tone: 'power',
        };
      }
      case 'ledge': {
        if (!actor) return null;
        return {
          text: `🧗 ${actor.name} bám mép leo lên ngoạn mục!`,
          tone: 'info',
        };
      }
      case 'spectatorThrow': {
        const victim = target ?? actor;
        if (!victim) return null;
        return {
          text: `🍅 Cà chua khán giả bay thẳng vào ${victim.name}!`,
          tone: 'info',
        };
      }
      case 'dodge': {
        if (!actor) return null;
        return {
          text: `⚡ ${actor.name} ${ev.text || 'né đòn thần sầu!'}`,
          tone: 'info',
        };
      }
      case 'hit': {
        if (ev.text === '💔 VỠ KHIÊN!' && actor) {
          return {
            text: `💔 ${actor.name} phá vỡ khiên${target ? ` của ${target.name}` : ''}!`,
            tone: 'ko',
          };
        }
        return null;
      }
      case 'parry': {
        if (!actor) return null;
        if (ev.text === '🛡️ PHẢN ĐẠN!') {
          return {
            text: `🛡️ ${actor.name} phản đòn bật ngược đạn cực đỉnh!`,
            tone: 'power',
          };
        }
        return {
          text: `🛡️ ${actor.name} phản đòn cực gắt!`,
          tone: 'power',
        };
      }
      case 'clash': {
        return {
          text: '⚔️ ĐỤNG ĐỘ nảy lửa giữa hai cao thủ!',
          tone: 'info',
        };
      }
      case 'chargeHit': {
        if (!actor) return null;
        return {
          text: `💥 ${actor.name} tung cú TỤ LỰC hủy diệt${target ? ` ${target.name}` : ''}!`,
          tone: 'ko',
        };
      }
      case 'crateBreak': {
        return {
          text: '📦 Rương gỗ vỡ tung!',
          tone: 'info',
        };
      }
      case 'cannon': {
        return {
          text: `💣 ${actor?.name ?? 'Chiến thuyền'} khai hỏa ĐẠI BÁC!`,
          tone: 'danger',
        };
      }
      case 'jumpPad': {
        if (!actor) return null;
        return {
          text: `🚀 ${actor.name} bật lò xo bay vút lên trời!`,
          tone: 'info',
        };
      }
      case 'chaosEvent': {
        return {
          text: `🌪️ BIẾN CỐ HỖN LOẠN: ${ev.text || 'Sàn đấu đảo lộn!'}`,
          tone: 'power',
        };
      }
      case 'photoSnap': {
        return {
          text: '📸 TÁCH! Đã chụp xong ảnh kỷ niệm Polaroid!',
          tone: 'power',
        };
      }
      case 'selfBonk': {
        if (!actor) return null;
        return {
          text: `🤪 ${actor.name} tự vả Côn Nhị Khúc vào mặt mình!`,
          tone: 'ko',
        };
      }
      case 'disarm': {
        const victim = target ?? actor;
        if (!victim) return null;
        return {
          text: `💥 ${victim.name} bị đánh rớt vũ khí khỏi tay!`,
          tone: 'ko',
        };
      }
      case 'fogCough': {
        if (!actor || !this.allowRateLimitedFeed(`fogCough:${actor.id}`, nowMs, 2600)) {
          return null;
        }
        return {
          text: `☠️ ${actor.name} hít phải Khí Độc! Mau chạy vào tâm!`,
          tone: 'danger',
        };
      }
      case 'candyScore': {
        return {
          text: `🍬 ${ev.text || `${actor?.name ?? 'Đội'} ghi điểm Kẹo Ngọt!`}`,
          tone: 'power',
        };
      }
      case 'exhausted': {
        if (!actor || !this.allowRateLimitedFeed(`exhausted:${actor.id}`, nowMs, 2800)) {
          return null;
        }
        return {
          text: `🥵 ${actor.name} kiệt sức hụt hơi!`,
          tone: 'info',
        };
      }
      case 'swimSplash': {
        if (!actor || !this.allowRateLimitedFeed(`swimSplash:${actor.id}`, nowMs, 2400)) {
          return null;
        }
        return {
          text: `🏊 ${actor.name} rơi xuống nước lạnh — Bám mép leo lên ngay!`,
          tone: 'danger',
        };
      }
      case 'mapVoteWin': {
        return {
          text: `🗺️ ${ev.text || 'Bản đồ tiếp theo đã được chốt!'}`,
          tone: 'power',
        };
      }
      case 'ultimate': {
        const uMeta = actor
          ? ULTIMATES[normalizeAnimalId(actor.animal)]
          : ev.animal
            ? ULTIMATES[normalizeAnimalId(ev.animal)]
            : null;
        return {
          text: `${uMeta?.emoji ?? '⚡'} ${actor?.name ?? 'Thú bông'} tung TUYỆT CHIÊU ${uMeta?.name ?? ''}!`,
          tone: 'power',
        };
      }
      case 'bossPhase': {
        return {
          text: `🔥 ${ev.text || 'Siêu Trùm nổi điên chuyển sang giai đoạn mới!'}`,
          tone: 'danger',
        };
      }
      case 'bossDefeat': {
        return {
          text: `🏆 ${ev.text || 'HẠ GỤC SIÊU TRÙM! Cả đội đại thắng!'}`,
          tone: 'power',
        };
      }
      case 'revive': {
        return {
          text: `💚 ${actor?.name ?? 'Đồng đội'} hồi sinh ${target?.name ?? 'bạn'} đứng dậy chiến tiếp!`,
          tone: 'power',
        };
      }
      case 'tileBreak': {
        if (!this.allowRateLimitedFeed('tileBreak', nowMs, 1400)) return null;
        return {
          text: '🧱 Sàn Tháp Sụp Đổ vừa vỡ tung một mảng!',
          tone: 'danger',
        };
      }
      case 'glassBreak': {
        return {
          text: `💎 RẦM! ${actor?.name ?? 'Thú bông'} giẫm vỡ kính mong manh!`,
          tone: 'danger',
        };
      }
      case 'raceCheckpoint': {
        if (!actor || !this.allowRateLimitedFeed(`cp:${actor.id}`, nowMs, 1200)) return null;
        return {
          text: `🚩 ${actor.name} vừa qua mốc đường đua!`,
          tone: 'info',
        };
      }
      case 'raceFinish': {
        return {
          text: `🏁 ${actor?.name ?? 'Quán quân'} VỀ ĐÍCH đầu tiên!`,
          tone: 'power',
        };
      }
      case 'plazaGacha': {
        return {
          text: `🎰 ${actor?.name ?? 'Bạn'} kích hoạt Máy Quà Gacha Quảng Trường!`,
          tone: 'power',
        };
      }
      case 'sleighDrop': {
        return {
          text: '🛷 Ông Già Noel vừa thả Quà Giáng Sinh xuống Làng Bắc Cực!',
          tone: 'power',
        };
      }
      case 'hearthWarm':
      case 'bossHit':
      case 'gust':
      case 'scream':
      case 'blackholePull':
        return null;
      default:
        return null;
    }
  }

  private allowRateLimitedFeed(key: string, nowMs: number, cooldownMs: number): boolean {
    const prev = this.feedRateLimitMs.get(key) ?? 0;
    if (nowMs - prev < cooldownMs) return false;
    this.feedRateLimitMs.set(key, nowMs);
    return true;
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
    const normalized = normalizeBotDifficulty(difficulty);
    this.botDifficulty = normalized;
    this.localClient?.setBotDifficulty(normalized);
    const meta = BOT_DIFFICULTIES[normalized];
    this.ui.showInfoToast(`Độ khó Bot: ${meta.emoji} ${meta.name} — ${meta.tagline}`);
  }

  private restartSolo(): void {
    if (!this.localClient) return;
    this.setPhotoMode(false);
    this.sound.unlock();
    this.sound.playUiClick();
    this.matchOutcomeRecorded = false;
    this.matchLocalKos = 0;
    this.polaroidDataUrl = null;
    this.lastCinemaRoundKey = null;
    this.resetReplayState();
    this.clearMapVoteTimer();
    this.mapVoteWinnerHandled = null;
    this.ui.showSoloPause(false, this.botDifficulty);
    this.input.setInMatch(true);
    this.input.setSpectatorMode(false);
    this.localClient.requestPlayAgain();
  }

  private handlePlayAgain(): void {
    this.setPhotoMode(false);
    this.sound.unlock();
    this.sound.playUiClick();
    this.matchOutcomeRecorded = false;
    this.matchLocalKos = 0;
    this.polaroidDataUrl = null;
    this.lastCinemaRoundKey = null;
    this.resetReplayState();
    this.clearMapVoteTimer();
    this.mapVoteWinnerHandled = null;
    this.ui.showSoloPause(false, this.botDifficulty);
    if (this.transportMode === 'p2p-host' && this.p2pHostSim) {
      this.resetP2PHostMatch();
      return;
    }
    if (this.localClient) {
      this.input.setInMatch(true);
      this.input.setSpectatorMode(false);
    }
    this.session?.requestPlayAgain();
  }

  private handleDojoSpawnWeapon(weapon: WeaponType): void {
    this.sound.unlock();
    this.sound.playDojoSpawn();
    if (this.localClient) {
      this.localClient.spawnDojoWeapon(weapon);
      return;
    }
    if (this.transportMode === 'p2p-host' && this.p2pHostSim) {
      const simWithDojo = this.p2pHostSim as GameSimulation & {
        spawnDojoWeapon?: (w: WeaponType, nearId?: string) => void;
      };
      simWithDojo.spawnDojoWeapon?.(weapon, this.localPlayerId ?? undefined);
      return;
    }
    this.netClient?.spawnDojoWeapon(weapon);
  }

  private handleRollCapsule(): CapsuleRollResult {
    this.sound.unlock();
    const res = rollPrizeCapsule();
    this.progression = this.unlockAllCosmetics ? loadProgression(true) : res.state;
    this.ui.syncProgression(this.progression);
    if (res.ok) {
      this.sound.playCapsuleOpen();
    } else {
      this.sound.playUiClick();
      this.ui.showErrorToast(`Cần ${CAPSULE_COST} ⭐ Xu Sao để quay quà!`);
    }
    return { ...res, state: this.progression };
  }

  private handleEquipTrail(trail: TrailId): void {
    this.sound.unlock();
    this.sound.playUiClick();
    this.progression = equipTrail(trail, this.unlockAllCosmetics);
    this.ui.syncProgression(this.progression);
    this.netClient?.selectCosmetics(this.progression.equippedTrail, this.progression.equippedTitle);
    this.ui.showInfoToast(
      `✨ Vệt chạy: ${TRAILS[this.progression.equippedTrail].emoji} ${TRAILS[this.progression.equippedTrail].name}`
    );
  }

  private handleEquipTitle(title: TitleId): void {
    this.sound.unlock();
    this.sound.playUiClick();
    this.progression = equipTitle(title, this.unlockAllCosmetics);
    this.ui.syncProgression(this.progression);
    this.netClient?.selectCosmetics(this.progression.equippedTrail, this.progression.equippedTitle);
    this.ui.showInfoToast(
      `🏷️ Danh hiệu: ${TITLES[this.progression.equippedTitle].emoji} ${TITLES[this.progression.equippedTitle].name}`
    );
  }

  private handleSaveKeybinds(cfg: KeybindConfig): void {
    this.sound.unlock();
    this.sound.playUiClick();
    this.keybinds = { ...cfg };
    saveKeybinds(this.keybinds);
    this.input.setKeybinds(this.keybinds);
    this.ui.showInfoToast('⌨️ Đã lưu cài đặt phím mới!');
  }

  private handleResetKeybinds(): KeybindConfig {
    this.sound.unlock();
    this.sound.playUiClick();
    this.controlPreset = 'brawler';
    this.keybinds = resetKeybinds();
    this.input.setControlPreset('brawler');
    this.input.setKeybinds(this.keybinds);
    this.ui.showInfoToast('🐾 Đã khôi phục bộ phím Chuẩn Đối Kháng!');
    return { ...this.keybinds };
  }

  private handleSelectControlPreset(preset: ControlPresetId): KeybindConfig {
    this.sound.unlock();
    this.sound.playUiClick();
    this.controlPreset = preset;
    this.keybinds = applyControlPreset(preset);
    this.input.setControlPreset(preset);
    this.input.setKeybinds(this.keybinds);
    this.ui.showInfoToast(
      preset === 'brawler'
        ? '🐾 Đã bật bộ phím Chuẩn Đối Kháng!'
        : '🖱️ Đã bật bộ phím Dân Văn Phòng (Chuột Phải Ôm)!'
    );
    return { ...this.keybinds };
  }

  private handleCycleCameraZoom(): void {
    this.sound.unlock();
    this.sound.playUiClick();
    const next = this.scene.cycleCameraZoomPreset();
    this.cameraZoomPreset = next;
    this.ui.syncCameraZoomPreset(next);
    const label = next === 'close' ? 'Gần' : next === 'medium' ? 'Vừa' : 'Rộng';
    this.ui.showInfoToast(`🔍 Góc nhìn: ${label}`);
  }

  private handleChangeCustomRules(rules: CustomMatchRules): void {
    this.sound.unlock();
    this.sound.playUiClick();
    this.customRules = { ...rules };
    if (this.screen === 'lobby' && this.currentLobby && this.currentLobby.hostId === this.localPlayerId) {
      this.netClient?.updateSettings({ customRules: { ...rules } });
    }
  }

  private handleSelectSpectatorItem(item: SpectatorItemType): void {
    this.sound.unlock();
    this.sound.playUiClick();
    this.input.setSpectatorItem(item);
    this.ui.syncSpectatorItem(item);
  }

  private handleVoteMap(map: MapId): void {
    this.sound.unlock();
    this.sound.playUiClick();
    if (this.transportMode === 'p2p-host' && this.p2pHostSim && this.localPlayerId) {
      const simWithVote = this.p2pHostSim as GameSimulation & {
        castMapVote?: (playerId: string, chosen: MapId) => void;
      };
      simWithVote.castMapVote?.(this.localPlayerId, map);
      return;
    }
    if (this.localClient) {
      this.localClient.voteMap(map);
      return;
    }
    this.netClient?.voteMap(map);
  }

  private launchNextMapMatch(map: MapId): void {
    this.clearMapVoteTimer();
    this.mapVoteWinnerHandled = null;
    if (this.screen !== 'match') return;
    if (!this.localClient && !(this.transportMode === 'p2p-host' && this.p2pHostSim)) {
      return;
    }
    this.sound.unlock();
    this.sound.playUiClick();
    this.matchOutcomeRecorded = false;
    this.matchLocalKos = 0;
    this.polaroidDataUrl = null;
    this.feedRateLimitMs.clear();
    this.input.setInMatch(true);
    this.input.setSpectatorMode(false);
    if (this.transportMode === 'p2p-host' && this.p2pHostSim) {
      this.resetP2PHostMatch(map);
      return;
    }
    this.localClient?.requestPlayAgain(map);
  }

  private clearMapVoteTimer(): void {
    if (this.mapVoteTransitionTimer !== null) {
      window.clearTimeout(this.mapVoteTransitionTimer);
      this.mapVoteTransitionTimer = null;
    }
  }

  private leaveToMenu(): void {
    this.sound.unlock();
    this.sound.playUiClick();
    this.cleanupSession();
    this.returnToMenuScreen();
  }

  private returnToMenuScreen(): void {
    this.screen = 'menu';
    this.transportMode = 'solo';
    this.input.setInMatch(false);
    this.sound.setAmbientMap(null);
    this.sound.setUrgentBgm(false);
    this.sound.setSlowMoAudio(false);
    this.syncBgmTheme(null);
    this.activeMap = null;
    this.lastPhase = null;
    this.lastCinemaRoundKey = null;
    this.lastBlackholePhase = null;
    this.latestSnapshot = null;
    this.matchOutcomeRecorded = false;
    this.matchLocalKos = 0;
    this.polaroidDataUrl = null;
    this.lobbyChatMessages = [];
    this.lastAttackerByTarget.clear();
    this.feedRateLimitMs.clear();
    this.clearMapVoteTimer();
    this.mapVoteWinnerHandled = null;
    this.scene.setModeMenu(this.selectedAnimal, this.selectedAccessory);
    this.scene.setMenuLoadout(this.selectedLoadout);
    this.setMenuSkinIfAvailable(this.selectedSkin);
    this.progression = loadProgression(this.unlockAllCosmetics);
    this.ui.showMenu({
      name: this.playerName,
      animal: this.selectedAnimal,
      p2Animal: this.selectedP2Animal,
      accessory: this.selectedAccessory,
      loadout: this.selectedLoadout,
      skin: this.selectedSkin,
      profile: {
        wins: this.profileWins,
        kos: this.profileKos,
        winStreak: this.soloWinStreak,
        unlockAll: this.unlockAllCosmetics,
      },
      soloMode: this.soloMode,
      bossId: this.soloBossId,
      botDifficulty: this.botDifficulty,
      localCoop: this.localCoop,
      customRules: this.customRules,
      progression: this.progression,
      keybinds: this.keybinds,
      controlPreset: this.controlPreset,
      hasCustomModel: this.scene.hasUserAnimalGlbOverride(this.selectedAnimal),
      isModelLoaded: this.scene.hasAnimalModel(this.selectedAnimal) || this.scene.isManifestSettled(),
      muted: this.sound.isMuted(),
      bgmEnabled: this.sound.isBgmEnabled(),
      quality: this.graphicsQuality,
      snowfallEnabled: this.snowfallEnabled,
      menuStageTheme: this.menuStageTheme,
    });
  }

  private handleLobbyPlazaSnapshot(snapshot: GameSnapshot): void {
    this.latestPlazaSnapshot = snapshot;
    if (!this.lobbyPlazaWalkActive || this.screen !== 'lobby') {
      return;
    }
    if (this.activeMap !== snapshot.map) {
      const sceneMatch = this.scene as SceneManager & {
        setModeMatch: (map: MapId, customMap?: CustomMapDefinition | null) => void;
      };
      sceneMatch.setModeMatch(snapshot.map, snapshot.customMap ?? null);
      this.sound.setAmbientMap(snapshot.map);
      this.syncBgmTheme(snapshot.map, snapshot.gameMode, false);
      this.activeMap = snapshot.map;
    }
    if (snapshot.events.length > 0) {
      this.scene.handleEvents(snapshot.events);
      this.sound.handleEvents(snapshot.events, snapshot.fighters);
      this.handlePlazaGachaEvents(snapshot);
    }
    this.ui.updatePlazaHUD(snapshot);
  }

  private handlePlazaGachaEvents(snapshot: GameSnapshot): void {
    const triggered = snapshot.events.some(
      (ev) => ev.type === 'plazaGacha' && (!ev.actorId || ev.actorId === this.localPlayerId)
    );
    if (!triggered || this.ui.isModalOpen()) return;
    this.input.setInMatch(false);
    this.ui.openRewardsModalFromPlaza(() => {
      if (
        (this.screen === 'lobby' && this.lobbyPlazaWalkActive) ||
        (this.screen === 'match' && this.latestSnapshot?.phase === 'playing')
      ) {
        this.input.setInMatch(true);
      }
    });
  }

  private maybeTriggerPlazaInteract(
    snapshot: GameSnapshot | null,
    input: { grab?: boolean; headbutt: boolean; punch: boolean }
  ): void {
    if (!snapshot || (!snapshot.isPlaza && snapshot.map !== 'plaza')) return;
    if (!input.grab && !input.headbutt && !input.punch) return;
    const me = this.localPlayerId
      ? snapshot.fighters.find((f) => f.id === this.localPlayerId)
      : undefined;
    if (!me || !me.alive) return;
    const nearGacha = Math.hypot(me.x, me.z - 5.5) <= 2.9;
    if (!nearGacha) return;
    const now = performance.now();
    if (now - this.lastPlazaInteractMs < 650) return;
    if (this.transportMode === 'p2p-host' && this.p2pHostSim && this.localPlayerId) {
      this.lastPlazaInteractMs = now;
      const simWithPlaza = this.p2pHostSim as GameSimulation & {
        triggerPlazaInteract?: (playerId: string) => boolean | void;
      };
      simWithPlaza.triggerPlazaInteract?.(this.localPlayerId);
    } else if (this.netClient && (this.screen === 'lobby' || this.screen === 'match')) {
      this.lastPlazaInteractMs = now;
      this.netClient.sendPlazaInteract();
    } else if (this.localClient) {
      this.lastPlazaInteractMs = now;
      this.localClient.triggerPlazaInteract();
    }
  }

  private toggleLobbyPlazaWalk(): void {
    if (this.screen !== 'lobby' || !this.currentLobby || !this.localPlayerId) return;
    this.sound.unlock();
    this.sound.playUiClick();
    this.lobbyPlazaWalkActive = !this.lobbyPlazaWalkActive;
    if (this.lobbyPlazaWalkActive) {
      this.activeMap = null;
      this.input.setInMatch(true);
      if (this.latestPlazaSnapshot) {
        this.handleLobbyPlazaSnapshot(this.latestPlazaSnapshot);
      } else {
        const sceneMatch = this.scene as SceneManager & {
          setModeMatch: (map: MapId, customMap?: CustomMapDefinition | null) => void;
        };
        sceneMatch.setModeMatch('plaza');
        this.sound.setAmbientMap('plaza');
        this.activeMap = 'plaza';
      }
    } else {
      this.setPhotoMode(false);
      this.input.setInMatch(false);
      this.sound.setAmbientMap(null);
      this.activeMap = null;
      this.scene.setModeMenu(this.selectedAnimal, this.selectedAccessory);
      this.scene.setMenuLoadout(this.selectedLoadout);
      this.setMenuSkinIfAvailable(this.selectedSkin);
    }
    this.ui.updateLobby(
      this.currentLobby,
      this.localPlayerId,
      this.lanInfo,
      this.lobbyChatMessages,
      this.lobbyPlazaWalkActive
    );
  }

  private enterEditor(initialMap?: CustomMapDefinition | null): void {
    this.setPhotoMode(false);
    this.sound.unlock();
    this.sound.stopMenuPreviewAudio();
    this.sound.playUiClick();
    this.editorReturnTo = this.screen === 'lobby' ? 'lobby' : 'menu';
    this.lobbyPlazaWalkActive = false;
    this.input.setInMatch(false);
    this.sound.setAmbientMap(null);
    this.sound.setUrgentBgm(false);
    this.sound.setSlowMoAudio(false);
    this.syncBgmTheme(null);
    this.activeMap = null;
    this.screen = 'editor';

    const saved = loadSavedCustomMaps();
    if (initialMap) {
      this.editorMap = sanitizeCustomMap(initialMap);
    } else if (this.editorMap.pieces.length === 0) {
      this.editorMap = sanitizeCustomMap(saved[0] ?? STARTER_CUSTOM_MAPS[0]);
    }
    this.applyEditorScene(this.editorMap);
    const hasLobby = Boolean(
      this.currentLobby && this.localPlayerId && this.currentLobby.hostId === this.localPlayerId
    );
    this.ui.showEditor({
      map: this.editorMap,
      savedMaps: saved,
      hasLobby,
      muted: this.sound.isMuted(),
      bgmEnabled: this.sound.isBgmEnabled(),
      quality: this.graphicsQuality,
    });
  }

  private applyEditorScene(def: CustomMapDefinition): void {
    const sceneWithEditor = this.scene as SceneManager & {
      setModeEditor?: (customMap: CustomMapDefinition) => void;
    };
    sceneWithEditor.setModeEditor?.(def);
  }

  private handleEditorUpdateMap(def: CustomMapDefinition): void {
    this.editorMap = sanitizeCustomMap(def);
    if (this.screen === 'editor') {
      this.applyEditorScene(this.editorMap);
    }
  }

  private handleEditorSaveMap(def: CustomMapDefinition): CustomMapDefinition[] {
    this.sound.unlock();
    this.sound.playUiClick();
    this.editorMap = sanitizeCustomMap(def);
    const list = saveCustomMap(this.editorMap);
    this.soloCustomMap = this.editorMap;
    this.ui.showInfoToast(`💾 Đã lưu "${this.editorMap.name}" (${this.editorMap.pieces.length} khối)!`);
    return list;
  }

  private handleEditorDeleteMap(id: string): CustomMapDefinition[] {
    this.sound.unlock();
    this.sound.playUiClick();
    if (STARTER_CUSTOM_MAPS.some((m) => m.id === id)) {
      this.ui.showInfoToast('ℹ️ Bản đồ mẫu có sẵn không thể xóa!');
      return loadSavedCustomMaps();
    }
    const list = deleteCustomMap(id);
    this.ui.showInfoToast('🗑️ Đã xóa đấu trường khỏi danh sách lưu!');
    return list;
  }

  private playCustomMap(def: CustomMapDefinition): void {
    const clean = sanitizeCustomMap(def);
    this.editorMap = clean;
    this.soloCustomMap = clean;
    saveCustomMap(clean);
    const playableMode: SoloMode =
      this.soloMode === 'classic' ||
      this.soloMode === 'teams' ||
      this.soloMode === 'koth' ||
      this.soloMode === 'duel'
        ? this.soloMode
        : 'classic';
    this.startSoloMatch({
      name: this.playerName,
      animal: this.selectedAnimal,
      accessory: this.selectedAccessory,
      loadout: { ...this.selectedLoadout },
      skin: this.selectedSkin,
      soloMode: playableMode,
      botDifficulty: this.botDifficulty,
      map: 'custom',
      botCount: 3,
      targetScore: this.ui.getSoloTargetScore(),
      localCoop: this.localCoop,
      customRules: { ...this.customRules },
      customMap: clean,
    });
  }

  private sendCustomMapToRoom(def: CustomMapDefinition): void {
    const clean = sanitizeCustomMap(def);
    this.editorMap = clean;
    this.soloCustomMap = clean;
    saveCustomMap(clean);
    if (!this.netClient || !this.currentLobby || !this.localPlayerId) {
      this.ui.showErrorToast('Chưa vào phòng chơi mạng!');
      return;
    }
    this.netClient.setCustomMap(clean);
    this.netClient.updateSettings({ map: 'custom', customMap: clean });
    this.screen = 'lobby';
    this.scene.setModeMenu(this.selectedAnimal, this.selectedAccessory);
    this.scene.setMenuLoadout(this.selectedLoadout);
    this.setMenuSkinIfAvailable(this.selectedSkin);
    this.ui.showLobby(this.currentLobby, this.localPlayerId, this.lanInfo, this.lobbyChatMessages, false);
    this.ui.showInfoToast(`🌐 Đã nạp "${clean.name}" vào phòng!`);
  }

  private exitEditor(): void {
    this.sound.unlock();
    this.sound.playUiClick();
    if (this.editorReturnTo === 'lobby' && this.currentLobby && this.localPlayerId) {
      this.screen = 'lobby';
      this.scene.setModeMenu(this.selectedAnimal, this.selectedAccessory);
      this.scene.setMenuLoadout(this.selectedLoadout);
      this.setMenuSkinIfAvailable(this.selectedSkin);
      this.ui.showLobby(this.currentLobby, this.localPlayerId, this.lanInfo, this.lobbyChatMessages, false);
      return;
    }
    this.returnToMenuScreen();
  }

  private cleanupSession(): void {
    this.setPhotoMode(false);
    if (this.podiumFireworkTimer !== null) {
      window.clearTimeout(this.podiumFireworkTimer);
      this.podiumFireworkTimer = null;
    }
    this.sound.setAmbientMap(null);
    this.sound.setUrgentBgm(false);
    this.sound.setSlowMoAudio(false);
    this.syncBgmTheme(null);
    this.lobbyPlazaWalkActive = false;
    this.latestPlazaSnapshot = null;
    this.lastCinemaRoundKey = null;
    this.lastBlackholePhase = null;
    this.clearMapVoteTimer();
    this.mapVoteWinnerHandled = null;
    this.feedRateLimitMs.clear();
    this.replayBuffer = [];
    this.replayFrames = [];
    this.replayActive = false;
    this.replayPendingEndSnapshot = null;
    this.activeMatchLocalCoop = false;
    this.input.setLocalCoop(false);
    if (this.transportMode === 'p2p-host' && this.netClient) {
      this.netClient.broadcastP2PHostBye();
      this.netClient.notifyP2PMatchEnded();
    }
    this.disposeP2PHostSim();
    if (this.session) {
      this.session.leave();
      this.session.dispose();
    }
    this.session = null;
    this.localClient = null;
    this.netClient = null;
    this.localPlayerId = null;
    this.currentLobby = null;
    this.lobbyChatMessages = [];
    this.currentPingMs = null;
    this.transportMode = 'solo';
  }

  private startP2PMatch(roster: RosterEntry[], settings: LobbySettings): void {
    this.disposeP2PHostSim();
    const isHost = Boolean(this.localPlayerId && this.localPlayerId === this.currentLobby?.hostId);

    this.screen = 'match';
    this.activeMap = null;
    this.lastPhase = null;
    this.latestSnapshot = null;
    this.matchOutcomeRecorded = false;
    this.matchLocalKos = 0;
    this.polaroidDataUrl = null;
    this.lastAttackerByTarget.clear();
    this.feedRateLimitMs.clear();
    this.clearMapVoteTimer();
    this.mapVoteWinnerHandled = null;
    this.resetReplayState();
    this.input.setInMatch(true);
    this.input.setSpectatorMode(false);

    if (isHost) {
      this.transportMode = 'p2p-host';
      this.currentPingMs = 0;
      this.p2pBroadcastTick = 0;
      this.hostBroadcastAccum = 0;
      const gameMode = settings.gameMode ?? 'brawl';
      const safeRoster = roster.map((entry) => ({
        ...entry,
        animal: normalizeAnimalId(entry.animal),
      }));
      this.p2pHostSim = new GameSimulation({
        map: this.resolveSignatureMap(gameMode, settings.map, settings.bossId),
        targetScore:
          gameMode === 'dojo' || gameMode === 'plaza'
            ? 99
            : gameMode === 'boss_raid' || gameMode === 'obstacle_race'
              ? 1
              : settings.targetScore,
        roster: safeRoster,
        botDifficulty: normalizeBotDifficulty(settings.botDifficulty),
        gameMode,
        customRules: settings.customRules ? { ...settings.customRules } : { ...this.customRules },
        bossId: settings.bossId,
        customMap: settings.customMap ?? null,
      });

      this.ui.showMatch({
        localPlayerId: this.localPlayerId,
        muted: this.sound.isMuted(),
        bgmEnabled: this.sound.isBgmEnabled(),
        quality: this.graphicsQuality,
        snowfallEnabled: this.snowfallEnabled,
        isMultiplayer: true,
        cameraZoomPreset: this.cameraZoomPreset,
      });
      this.ui.syncSpectatorItem(this.input.getSpectatorItem());
      this.ui.updatePerfBadge(this.currentFps, 0, 'p2p-host');

      const initialSnap = this.p2pHostSim.flushSnapshot();
      this.hostStepAccum = 0;
      this.hostPrevPhase = initialSnap.phase;
      this.hostPrevRound = initialSnap.round;
      this.handleSnapshot(initialSnap);
      if (initialSnap.events.length > 0) {
        this.netClient?.broadcastP2PEvents(initialSnap.events);
      }
      this.netClient?.broadcastP2PSnapshot(
        { ...initialSnap, tick: ++this.p2pBroadcastTick, events: [] },
        true
      );

      this.lastHostStepMs = performance.now();
      this.p2pHostTimer = window.setInterval(() => {
        this.stepP2PHostFromBackup();
      }, 33);
      return;
    }

    this.transportMode = 'p2p-guest';
    this.currentPingMs = this.netClient?.getCachedP2PPingMs() ?? null;
    this.ui.showMatch({
      localPlayerId: this.localPlayerId,
      muted: this.sound.isMuted(),
      bgmEnabled: this.sound.isBgmEnabled(),
      quality: this.graphicsQuality,
      snowfallEnabled: this.snowfallEnabled,
      isMultiplayer: true,
      cameraZoomPreset: this.cameraZoomPreset,
    });
    this.ui.syncSpectatorItem(this.input.getSpectatorItem());
    this.ui.updatePerfBadge(this.currentFps, this.currentPingMs, 'p2p-guest');
  }

  private stepP2PHostFromBackup(): void {
    if (!this.p2pHostSim || this.transportMode !== 'p2p-host' || this.replayActive) return;
    const now = performance.now();
    if (now - this.lastHostStepMs < 24) return;
    const dt = Math.min(Math.max((now - this.lastHostStepMs) / 1000, 0.001), 0.1);
    this.stepP2PHost(dt, now);
  }

  private stepP2PHost(dt: number, nowMs: number): void {
    if (!this.p2pHostSim) return;
    this.lastHostStepMs = nowMs;
    const clampedDt = Math.min(Math.max(dt, 0), 0.1);
    this.hostStepAccum += clampedDt;
    let steps = 0;
    while (this.hostStepAccum >= PHYSICS.FIXED_DT && steps < 6) {
      this.hostStepAccum -= PHYSICS.FIXED_DT;
      steps += 1;
    }
    this.p2pHostSim.step(clampedDt);
    // Skip redundant 0-tick flush on >60Hz monitors so host SceneManager interpolates cleanly
    if (steps === 0) return;

    const snap = this.p2pHostSim.flushSnapshot();
    this.handleSnapshot(snap);

    if (snap.events.length > 0) {
      this.netClient?.broadcastP2PEvents(snap.events);
    }

    this.hostBroadcastAccum += steps * PHYSICS.FIXED_DT;
    const phaseOrRoundChanged =
      snap.phase !== this.hostPrevPhase || snap.round !== this.hostPrevRound;
    if (phaseOrRoundChanged || this.hostBroadcastAccum >= 0.033) {
      this.hostPrevPhase = snap.phase;
      this.hostPrevRound = snap.round;
      this.hostBroadcastAccum = 0;
      this.netClient?.broadcastP2PSnapshot(
        { ...snap, tick: ++this.p2pBroadcastTick, events: [] },
        phaseOrRoundChanged
      );
    }
  }

  private resetP2PHostMatch(nextMap?: MapChoice): void {
    if (!this.p2pHostSim) return;
    this.p2pHostSim.resetMatch(nextMap ? { map: nextMap } : undefined);
    this.hostStepAccum = 0;
    this.hostBroadcastAccum = 0;
    const snap = this.p2pHostSim.flushSnapshot();
    this.hostPrevPhase = snap.phase;
    this.hostPrevRound = snap.round;
    this.handleSnapshot(snap);
    if (snap.events.length > 0) {
      this.netClient?.broadcastP2PEvents(snap.events);
    }
    this.netClient?.broadcastP2PSnapshot(
      { ...snap, tick: ++this.p2pBroadcastTick, events: [] },
      true
    );
  }

  private disposeP2PHostSim(): void {
    if (this.p2pHostTimer !== null) {
      window.clearInterval(this.p2pHostTimer);
      this.p2pHostTimer = null;
    }
    if (this.p2pHostSim) {
      this.p2pHostSim.dispose();
      this.p2pHostSim = null;
    }
    this.hostStepAccum = 0;
    this.hostPrevPhase = null;
    this.hostPrevRound = 1;
    this.hostBroadcastAccum = 0;
  }

  private loadP2AnimalPref(): AnimalId {
    try {
      const raw = window.localStorage?.getItem('fb_p2_animal');
      return normalizeAnimalId(raw, 'otter');
    } catch {
      return 'otter';
    }
  }

  private loadProfile(): StoredProfile {
    const fallback: StoredProfile = {
      name: 'Người Chơi',
      animal: DEFAULT_ANIMAL_ID,
      loadout: { ...DEFAULT_LOADOUT },
      skin: 'classic',
      wins: 0,
      kos: 0,
      winStreak: 0,
    };
    try {
      const raw = window.localStorage?.getItem(PROFILE_STORAGE_KEY);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw) as Partial<StoredProfile> & { animal?: unknown };
      const animal = normalizeAnimalId(parsed.animal, fallback.animal);
      const skin =
        typeof parsed.skin === 'string' && SKIN_IDS.includes(parsed.skin as SkinId)
          ? (parsed.skin as SkinId)
          : fallback.skin;
      const name =
        typeof parsed.name === 'string' && parsed.name.trim().length > 0
          ? parsed.name.trim().slice(0, 16)
          : fallback.name;
      const cleanInt = (v: unknown): number =>
        typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0;
      const profile: StoredProfile = {
        name,
        animal,
        loadout: normalizeLoadout(parsed.loadout),
        skin,
        wins: cleanInt(parsed.wins),
        kos: cleanInt(parsed.kos),
        winStreak: cleanInt(parsed.winStreak),
      };
      if (parsed.animal !== animal) {
        try {
          window.localStorage?.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
        } catch {
          // Ignore storage write failures during profile migration
        }
      }
      return profile;
    } catch {
      return fallback;
    }
  }

  private saveProfile(): void {
    try {
      const payload: StoredProfile = {
        name: this.playerName.trim().slice(0, 16) || 'Người Chơi',
        animal: normalizeAnimalId(this.selectedAnimal),
        loadout: this.selectedLoadout,
        skin: this.selectedSkin,
        wins: this.profileWins,
        kos: this.profileKos,
        winStreak: this.soloWinStreak,
      };
      window.localStorage?.setItem(PROFILE_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage failures
    }
  }

  private loadGraphicsQuality(gpuName = ''): GraphicsQuality {
    try {
      const saved = window.localStorage?.getItem('ap_quality');
      if (saved === 'smooth') return 'smooth';
      if (saved === 'high') return 'high';
      if (saved === 'ultra') return 'ultra';

      const gpu = gpuName.toLowerCase();
      // Software rasterizers -> smooth immediately for playable FPS
      if (
        gpu.includes('swiftshader') ||
        gpu.includes('llvmpipe') ||
        gpu.includes('softpipe') ||
        gpu.includes('microsoft basic render') ||
        gpu.includes('mesa offscreen')
      ) {
        return 'smooth';
      }

      if (typeof window !== 'undefined') {
        const isCoarsePointer =
          window.matchMedia?.('(hover: none) and (pointer: coarse)')?.matches ||
          window.matchMedia?.('(pointer: coarse)')?.matches;
        const isTouchNarrow =
          window.innerWidth <= 1024 && (isCoarsePointer || (navigator?.maxTouchPoints ?? 0) > 0);
        const lowCores =
          typeof navigator !== 'undefined' &&
          typeof navigator.hardwareConcurrency === 'number' &&
          navigator.hardwareConcurrency > 0 &&
          navigator.hardwareConcurrency <= 4;
        const isIntegratedOrMobileGpu =
          /intel.*(uhd|hd|iris|xe|graphics)|radeon\(tm\) graphics|vega\s*[3-8]\b|mali|adreno|powervr/i.test(
            gpu
          );
        if ((isCoarsePointer && isTouchNarrow) || lowCores || isIntegratedOrMobileGpu) {
          return 'high';
        }
      }
      return 'ultra';
    } catch {
      return 'high';
    }
  }

  private toggleQuality(): void {
    this.sound.unlock();
    this.sound.playUiClick();
    this.graphicsQuality =
      this.graphicsQuality === 'smooth'
        ? 'high'
        : this.graphicsQuality === 'high'
          ? 'ultra'
          : 'smooth';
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
        : this.graphicsQuality === 'ultra'
          ? '🔥 Chế độ Siêu Nét (Ultra): Hào quang Studio & Điện ảnh'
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

  private syncBgmTheme(map: MapId | null, gameMode?: GameMode, isUrgent = false): void {
    let next: BgmTheme;
    if (isUrgent || gameMode === 'boss_raid') {
      next = 'boss';
    } else if (
      !map ||
      map === 'plaza' ||
      map === 'north_pole' ||
      map === 'iceberg' ||
      map === 'ice_rink'
    ) {
      next = 'christmas';
    } else if (map === 'pirate' || map === 'submarine') {
      next = 'pirate';
    } else if (map === 'blackhole' || map === 'sky_tower' || map === 'gauntlet') {
      next = 'space';
    } else {
      next = 'party';
    }
    if (next !== this.activeBgmTheme) {
      this.activeBgmTheme = next;
      this.sound.setBgmTheme(next);
    }
  }

  private loadSnowfallPref(): boolean {
    try {
      return window.localStorage?.getItem('ap_snow_enabled') !== '0';
    } catch {
      return true;
    }
  }

  private toggleSnowfall(): void {
    this.sound.unlock();
    this.sound.playUiClick();
    this.snowfallEnabled = !this.snowfallEnabled;
    try {
      window.localStorage?.setItem('ap_snow_enabled', this.snowfallEnabled ? '1' : '0');
    } catch {
      // ignore storage failure
    }
    this.scene.setSnowfallEnabled(this.snowfallEnabled);
    this.ui.syncSnowfallButton(this.snowfallEnabled);
    this.ui.showInfoToast(
      this.snowfallEnabled ? '❄️ Hiệu ứng tuyết rơi: BẬT' : '❄️ Hiệu ứng tuyết rơi: TẮT'
    );
  }

  private loadMenuStagePref(): MenuStageTheme {
    try {
      return window.localStorage?.getItem('fb_menu_stage') === 'studio' ? 'studio' : 'christmas';
    } catch {
      return 'christmas';
    }
  }

  private toggleMenuStageTheme(): void {
    this.sound.unlock();
    this.sound.playUiClick();
    this.menuStageTheme = this.menuStageTheme === 'studio' ? 'christmas' : 'studio';
    try {
      window.localStorage?.setItem('fb_menu_stage', this.menuStageTheme);
    } catch {
      // ignore storage failure
    }
    this.scene.setMenuStageTheme(this.menuStageTheme);
    this.ui.syncMenuStageButton(this.menuStageTheme);
    this.ui.showInfoToast(
      this.menuStageTheme === 'studio'
        ? '🎬 Đã đổi nền Menu: Phim Trường Studio!'
        : '🎄 Đã đổi nền Menu: Vườn Tuyết Giáng Sinh!'
    );
  }

  private clearPhotoKeySuppression(): void {
    this.suppressPhotoKeyExitThisTurn = false;
    if (this.suppressPhotoKeyExitTimer !== null) {
      window.clearTimeout(this.suppressPhotoKeyExitTimer);
      this.suppressPhotoKeyExitTimer = null;
    }
  }

  private togglePhotoMode(): void {
    this.setPhotoMode(!this.photoModeActive);
  }

  private setPhotoMode(enabled: boolean): void {
    const canEnter =
      !this.ui.isModalOpen() &&
      !this.localClient?.isPaused() &&
      ((this.screen === 'match' &&
        !this.replayActive &&
        this.latestSnapshot?.phase !== 'match_end') ||
        (this.screen === 'lobby' && this.lobbyPlazaWalkActive));

    const next = Boolean(enabled && (this.photoModeActive || canEnter));
    if (next === this.photoModeActive) {
      if (!next) {
        this.scene.setPhotoMode(false);
        this.ui.showPhotoModeBar(false);
      }
      return;
    }

    this.photoModeActive = next;
    this.sound.unlock();
    this.sound.playUiClick();

    if (next) {
      if (this.localClient && !this.localClient.isPaused()) {
        this.localClient.pause();
        this.pausedByPhotoMode = true;
      } else {
        this.pausedByPhotoMode = false;
      }
      this.input.setInMatch(false);
      this.scene.setPhotoMode(true);
      this.ui.showPhotoModeBar(true);
      return;
    }

    this.clearPhotoKeySuppression();
    this.scene.setPhotoMode(false);
    this.ui.showPhotoModeBar(false);
    if (this.pausedByPhotoMode && this.localClient && this.screen === 'match') {
      this.localClient.resume();
    }
    this.pausedByPhotoMode = false;
    const canControl =
      ((this.screen === 'match' && this.latestSnapshot?.phase !== 'match_end') ||
        (this.screen === 'lobby' && this.lobbyPlazaWalkActive)) &&
      !this.ui.isModalOpen() &&
      !this.localClient?.isPaused();
    this.input.setInMatch(canControl);
  }

  private adjustPhotoModeZoom(delta: number): void {
    if (!this.photoModeActive) return;
    this.sound.unlock();
    this.sound.playUiClick();
    this.scene.adjustPhotoZoom(delta);
  }

  private snapPhotoModePolaroid(): void {
    this.sound.unlock();
    const mapId = this.latestSnapshot?.map ?? this.activeMap ?? 'north_pole';
    const winnerLabel = this.playerName || 'Khoảnh Khắc Giáng Sinh';
    const subtitle = `${MAPS[mapId]?.name ?? 'Đấu Trường'} · Chế Độ Chụp Ảnh`;
    const dataUrl = this.scene.capturePolaroidDataUrl(winnerLabel, subtitle);
    if (!dataUrl) {
      this.sound.playUiClick();
      this.ui.showErrorToast('Không thể chụp ảnh lúc này!');
      return;
    }
    this.sound.playFirework();
    this.polaroidDataUrl = dataUrl;
    void savePolaroidToAlbum({
      dataUrl,
      winnerName: winnerLabel,
      mapName: MAPS[mapId]?.name ?? mapId,
      subtitle,
    });
    this.ui.showInfoToast('📸 Đã lưu ảnh vào Album Polaroid!');
  }

  private handleClaimDailyQuest(questId: string): {
    ok: boolean;
    state: ProgressionState;
    rewardCoins: number;
    rewardXp: number;
  } {
    this.sound.unlock();
    const res = claimDailyQuest(questId, this.unlockAllCosmetics);
    this.progression = res.state;
    this.ui.syncProgression(this.progression);
    if (res.ok) {
      this.sound.playAchievement();
      this.sound.playFestiveChime();
      this.ui.showInfoToast(
        `✅ Nhận thưởng nhiệm vụ: +${res.rewardCoins} ⭐ · +${res.rewardXp} XP!`
      );
    } else {
      this.sound.playUiClick();
    }
    return res;
  }

  private handleOpenGiftBox(costCoins: number): GiftBoxRewardResult {
    this.sound.unlock();
    const res = openGiftBoxReward(costCoins, this.unlockAllCosmetics);
    this.progression = res.state;
    this.ui.syncProgression(this.progression);
    if (res.ok) {
      this.sound.playCapsuleOpen();
      this.sound.playFestiveChime();
      const burstColor =
        res.kind === 'trail' ? 0xf472b6 : res.kind === 'title' ? 0xa78bfa : 0xffd23f;
      if (this.screen === 'menu') {
        this.scene.triggerMenuGiftBurst(burstColor);
      }
    } else {
      this.sound.playUiClick();
      this.ui.showErrorToast(`Cần ${costCoins} ⭐ Xu Sao để mở Hộp Quà Noel!`);
    }
    return res;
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
