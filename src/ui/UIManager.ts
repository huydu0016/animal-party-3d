import {
  ACCESSORIES,
  ACCESSORY_IDS,
  ACHIEVEMENT_IDS,
  ACHIEVEMENTS,
  ANIMAL_IDS,
  ANIMALS,
  BOSS_IDS,
  BOSSES,
  BOT_DIFFICULTIES,
  BOT_DIFFICULTY_IDS,
  BOT_PERSONALITIES,
  CALLOUT_BUBBLES,
  CHAOS_MUTATORS,
  DEFAULT_CUSTOM_RULES,
  DEFAULT_LOADOUT,
  GAME_MODE_IDS,
  GAME_MODES,
  loadoutPrimaryAccessory,
  LOBBY_STICKERS,
  MAP_IDS,
  MAPS,
  normalizeAnimalId,
  normalizeBotDifficulty,
  normalizeLoadout,
  PHYSICS,
  SKIN_IDS,
  SKINS,
  SOLO_MODE_IDS,
  SOLO_MODES,
  SPECTATOR_ITEMS,
  TITLE_IDS,
  TITLES,
  TRAIL_IDS,
  TRAILS,
  ULTIMATES,
  WEAPON_TYPES,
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
  CustomMapPiece,
  CustomMapPieceKind,
  CustomMapTheme,
  CustomMatchRules,
  EmoteType,
  FighterSnapshot,
  GameMode,
  GameSnapshot,
  GraphicsQuality,
  LanInfo,
  LobbyChatMessage,
  LobbySettings,
  LobbyState,
  MapChoice,
  MapId,
  MapVoteSnapshot,
  MenuStageTheme,
  PublicRoomInfo,
  SessionLeaderEntry,
  SkinId,
  SoloMode,
  SpectatorItemType,
  TeamId,
  TitleId,
  TrailId,
  TransportMode,
  WeaponType,
} from '../../shared/types';
import type { MenuPreviewMove } from '../game/AnimalMeshFactory';
import type { ActionKey } from '../game/InputManager';
import type { CinemaCueKind, PodiumEmote } from '../game/SceneManager';
import type { SoloStats } from '../net/LocalGameClient';
import {
  clearPolaroidAlbum,
  deletePolaroidPhoto,
  loadPolaroidAlbum,
} from '../utils/photoAlbum';
import {
  decodeCustomMapCode,
  encodeCustomMapCode,
  loadSavedCustomMaps,
  sanitizeCustomMap,
  STARTER_CUSTOM_MAPS,
} from '../utils/customMaps';
import {
  CAPSULE_COST,
  DEFAULT_KEYBINDS,
  getFavoriteAnimal,
  getRankInfo,
  loadControlPreset,
  loadProgression,
  type CapsuleRollResult,
  type GiftBoxRewardResult,
  type KeybindConfig,
  type ProgressionState,
} from '../utils/progression';
import { renderQrToCanvas } from '../utils/qrCode';
import { SoundManager } from '../audio/SoundManager';

export interface SoloMatchSummary extends SoloStats {
  winStreak: number;
}

export interface PlayerProfileSummary {
  wins: number;
  kos: number;
  winStreak: number;
  unlockAll?: boolean;
}

export function isSkinUnlocked(
  skin: SkinId,
  wins: number,
  kos: number,
  unlockAll = false
): boolean {
  if (unlockAll || skin === 'classic') return true;
  const meta = SKINS[skin];
  if (meta.minWins !== undefined && wins < meta.minWins) return false;
  if (meta.minKos !== undefined && kos < meta.minKos) return false;
  return true;
}

export function isAccessoryUnlocked(
  acc: AccessoryId,
  wins: number,
  kos: number,
  unlockAll = false
): boolean {
  if (unlockAll) return true;
  if (acc === 'crown') return wins >= 3;
  if (acc === 'angel_wings') return kos >= 10;
  return true;
}

export function sanitizeUnlockedLoadout(
  loadout: AccessoryLoadout,
  wins: number,
  kos: number,
  unlockAll = false
): AccessoryLoadout {
  const norm = normalizeLoadout(loadout);
  return {
    head: isAccessoryUnlocked(norm.head, wins, kos, unlockAll) ? norm.head : 'none',
    eyes: isAccessoryUnlocked(norm.eyes, wins, kos, unlockAll) ? norm.eyes : 'none',
    back: isAccessoryUnlocked(norm.back, wins, kos, unlockAll) ? norm.back : 'none',
  };
}

export interface UIManagerCallbacks {
  onSelectAnimal: (animal: AnimalId) => void;
  onSelectP2Animal?: (animal: AnimalId) => void;
  onSelectAccessory: (accessory: AccessoryId) => void;
  onSelectLoadout?: (loadout: AccessoryLoadout) => void;
  onSelectSkin?: (skin: SkinId) => void;
  onPreviewSkin?: (skin: SkinId) => void;
  onLoadCustomGlb: (animal: AnimalId, file: File) => void;
  onClearCustomGlb: (animal: AnimalId) => void;
  onNameChange: (name: string) => void;
  onStartSolo: (options: {
    name: string;
    animal: AnimalId;
    p2Animal?: AnimalId;
    accessory: AccessoryId;
    loadout: AccessoryLoadout;
    skin: SkinId;
    soloMode: SoloMode;
    botDifficulty: BotDifficulty;
    map: MapChoice;
    botCount: number;
    targetScore: number;
    localCoop: boolean;
    customRules: CustomMatchRules;
    bossId?: BossId;
    customMap?: CustomMapDefinition | null;
  }) => void;
  onCreateRoom: (options: {
    name: string;
    animal: AnimalId;
    accessory: AccessoryId;
    loadout: AccessoryLoadout;
    skin: SkinId;
  }) => void;
  onJoinRoom: (options: {
    roomCode: string;
    name: string;
    animal: AnimalId;
    accessory: AccessoryId;
    loadout: AccessoryLoadout;
    skin: SkinId;
  }) => void;
  onLobbySelectAnimal: (animal: AnimalId) => void;
  onLobbySelectAccessory: (accessory: AccessoryId) => void;
  onLobbySelectLoadout?: (loadout: AccessoryLoadout) => void;
  onLobbySelectSkin?: (skin: SkinId) => void;
  onLobbySelectTeam?: (team: TeamId) => void;
  onLobbySendSticker?: (stickerId: string) => void;
  onLobbyUpdateSettings: (settings: Partial<LobbySettings>) => void;
  onLobbyToggleReady: () => void;
  onLobbyStartGame: () => void;
  onLobbyLeave: () => void;
  onToggleMute: () => void;
  onToggleBgm: () => void;
  onToggleQuality: () => void;
  onToggleFullscreen: () => void;
  onCycleCameraZoom?: () => void;
  onEmote: (emote: EmoteType) => void;
  onPodiumEmote?: (emote: PodiumEmote) => void;
  onSelectSpectatorItem?: (item: SpectatorItemType) => void;
  onVoteMap?: (map: MapId) => void;
  onLaunchVotedMap?: (map: MapId) => void;
  onDojoSpawnWeapon?: (weapon: WeaponType) => void;
  onSkipReplay?: () => void;
  onRollCapsule?: () => CapsuleRollResult;
  onClaimDailyQuest?: (questId: string) => {
    ok: boolean;
    state: ProgressionState;
    rewardCoins: number;
    rewardXp: number;
  };
  onOpenGiftBox?: (costCoins: number) => GiftBoxRewardResult;
  onEquipTrail?: (trail: TrailId) => void;
  onEquipTitle?: (title: TitleId) => void;
  onTogglePhotoMode?: () => void;
  onSnapPhoto?: () => void;
  onAdjustPhotoZoom?: (delta: number) => void;
  onToggleSnowfall?: () => void;
  onToggleMenuStage?: () => void;
  onPreviewMenuMove?: (move: MenuPreviewMove) => void;
  onSaveKeybinds?: (cfg: KeybindConfig) => void;
  onResetKeybinds?: () => KeybindConfig;
  onSelectControlPreset?: (preset: ControlPresetId) => KeybindConfig;
  onChangeCustomRules?: (rules: CustomMatchRules) => void;
  onFetchPublicRooms?: () => Promise<PublicRoomInfo[]>;
  onTouchMove?: (x: number, z: number, sprint: boolean) => void;
  onTouchAction?: (action: ActionKey, pressed: boolean) => void;
  onTogglePause: () => void;
  onResumeSolo: () => void;
  onChangeSoloDifficulty: (difficulty: BotDifficulty) => void;
  onRestartSolo: () => void;
  onPlayAgain: () => void;
  onLeaveMatch: () => void;
  onOpenEditor?: (initialMap?: CustomMapDefinition | null) => void;
  onEditorUpdateMap?: (def: CustomMapDefinition) => void;
  onEditorSaveMap?: (def: CustomMapDefinition) => CustomMapDefinition[];
  onEditorDeleteMap?: (id: string) => CustomMapDefinition[];
  onEditorPlayMap?: (def: CustomMapDefinition) => void;
  onEditorSendToRoom?: (def: CustomMapDefinition) => void;
  onEditorExit?: () => void;
  onLobbyTogglePlazaWalk?: () => void;
}

const WEAPON_ICONS: Record<WeaponType, string> = {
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

const MAP_EMOJI: Record<MapId, string> = {
  submarine: '🚢',
  iceberg: '🧊',
  skywing: '✈️',
  train: '🚂',
  volcano: '🌋',
  stadium: '⚽',
  hotpot: '🍲',
  pirate: '🏴‍☠️',
  blackhole: '🕳️',
  candy_factory: '🍬',
  ice_rink: '🏒',
  north_pole: '🎅',
  studio: '🎬',
  gauntlet: '🏃',
  sky_tower: '🗼',
  plaza: '🎡',
  custom: '🛠️',
};

const SPECTATOR_LABELS: Record<SpectatorItemType, string> = {
  tomato: '1 🍅 Cà Chua',
  fish: '2 🐟 Cá Trơn',
  banana: '3 🍌 Vỏ Chuối',
  mini_bomb: '4 💣 Bom Mini',
};

const MAP_OPTIONS: Array<{ value: MapChoice; label: string }> = [
  { value: 'random', label: '🎲 Ngẫu nhiên' },
  ...MAP_IDS.map((id) => ({ value: id, label: `${MAP_EMOJI[id]} ${MAPS[id].name}` })),
];

export class UIManager {
  private readonly root: HTMLElement;
  private readonly callbacks: UIManagerCallbacks;
  private readonly globalToastsEl: HTMLElement;
  private readonly modalHostEl: HTMLElement;
  private modalKeyListener: ((e: KeyboardEvent) => void) | null = null;
  private modalCloseCleanup: (() => void) | null = null;
  private progression: ProgressionState = loadProgression(false);
  private keybinds: KeybindConfig = { ...DEFAULT_KEYBINDS };
  private controlPreset: ControlPresetId = loadControlPreset();
  private customRules: CustomMatchRules = { ...DEFAULT_CUSTOM_RULES };
  private localCoop = false;
  private matchLocalCoop = false;

  // Menu state
  private selectedAnimal: AnimalId = 'corgi';
  private selectedP2Animal: AnimalId = 'otter';
  private selectedLoadout: AccessoryLoadout = { ...DEFAULT_LOADOUT };
  private selectedAccessory: AccessoryId = 'none';
  private selectedSkin: SkinId = 'classic';
  private profileSummary: PlayerProfileSummary = { wins: 0, kos: 0, winStreak: 0, unlockAll: false };
  private customModelActive = new Set<AnimalId>();
  private playerName = 'Người Chơi';
  private soloMode: SoloMode = 'classic';
  private soloBossId: BossId = 'magma_rex';
  private soloCustomMap: CustomMapDefinition | null = null;
  private botDifficulty: BotDifficulty = 'medium';
  private cameraZoomPreset: CameraZoomPreset = 'close';
  private soloMap: MapChoice = 'random';
  private soloBotCount = 3;
  private soloTargetScore: number = PHYSICS.DEFAULT_TARGET_SCORE;
  private prefilledRoomCode = '';
  private muted = false;
  private bgmEnabled = true;
  private snowfallEnabled = true;
  private menuStageTheme: MenuStageTheme = 'christmas';
  private photoModeActive = false;
  private quality: GraphicsQuality = 'high';
  private controlsCollapsed = false;
  private touchManualOverride: boolean | null = null;
  private touchEnabled = this.detectTouchDefault();
  private soloPaused = false;
  private lobbyPlazaWalkActive = false;
  private activeMenuTab: 'play' | 'wardrobe' = 'play';

  // Active screen references
  private screenMode: 'menu' | 'lobby' | 'match' | 'editor' = 'menu';
  private screenEl: HTMLElement;

  // Menu & Lobby DOM refs
  private menuRoomCodeInput: HTMLInputElement | null = null;
  private menuRewardsBtn: HTMLButtonElement | null = null;
  private menuMuteBtn: HTMLButtonElement | null = null;
  private menuBgmBtn: HTMLButtonElement | null = null;
  private menuSnowBtn: HTMLButtonElement | null = null;
  private menuStageBtn: HTMLButtonElement | null = null;
  private menuSeasonPillEl: HTMLElement | null = null;
  private menuQualityBtn: HTMLButtonElement | null = null;
  private menuTaglineEl: HTMLElement | null = null;
  private menuGlbResetBtn: HTMLButtonElement | null = null;
  private menuGlbStatusEl: HTMLElement | null = null;
  private menuModelLoadingEl: HTMLElement | null = null;
  private menuModelLoading = false;
  private menuMoveButtons = new Map<MenuPreviewMove, HTMLButtonElement>();
  private activeMenuPreviewMove: MenuPreviewMove = 'idle';
  private soloBotCountPillsEl: HTMLElement | null = null;
  private soloBossBadgeEl: HTMLElement | null = null;
  private soloBossRowEl: HTMLElement | null = null;
  private soloCrownWrapEl: HTMLElement | null = null;
  private soloMapSelectEl: HTMLSelectElement | null = null;
  private soloCoopBtn: HTMLButtonElement | null = null;
  private soloP2RowEl: HTMLElement | null = null;
  private soloRulesBtn: HTMLButtonElement | null = null;
  private lobbyChatMessages: LobbyChatMessage[] = [];
  private lobbyChatFeedEl: HTMLElement | null = null;
  private pendingLobbyRender: {
    lobby: LobbyState;
    localPlayerId: string;
    lanInfo: LanInfo | null;
  } | null = null;
  private plazaHudEl: HTMLElement | null = null;
  private plazaVotesEl: HTMLElement | null = null;
  private plazaPromptEl: HTMLElement | null = null;
  private lastPlazaKey = '';

  // Match HUD refs (updated incrementally without breaking event handlers)
  private localPlayerId: string | null = null;
  private isMultiplayerMatch = false;
  private matchScreenEl: HTMLElement | null = null;
  private scoreStripEl: HTMLElement | null = null;
  private fighterPillMap = new Map<string, HTMLElement>();
  private readonly hudSeenFighterIds = new Set<string>();
  private lastManyPlayers: boolean | null = null;
  private roundBadgeEl: HTMLElement | null = null;
  private timerValueEl: HTMLElement | null = null;
  private teamScoreEl: HTMLElement | null = null;
  private photoFinishEl: HTMLElement | null = null;
  private matchPointBadgeEl: HTMLElement | null = null;
  private broadcastCardEl: HTMLElement | null = null;
  private broadcastTimerId: number | null = null;
  private bossBarEl: HTMLElement | null = null;
  private raceBarEl: HTMLElement | null = null;
  private reviveBannerEl: HTMLElement | null = null;
  private chaosBannerEl: HTMLElement | null = null;
  private kothBarEl: HTMLElement | null = null;
  private spectatorBannerEl: HTMLElement | null = null;
  private spectatorItemButtons = new Map<SpectatorItemType, HTMLButtonElement>();
  private selectedSpectatorItem: SpectatorItemType = 'tomato';
  private hazardBannerEl: HTMLElement | null = null;
  private fogVignetteEl: HTMLElement | null = null;
  private lastFogVignetteState = '';
  private cinemaFlashEl: HTMLElement | null = null;
  private cinemaSpeedLinesEl: HTMLElement | null = null;
  private cinemaOverlayTimerId: number | null = null;
  private podiumEmoteBarEl: HTMLElement | null = null;
  private podiumCountdownBadgeEl: HTMLElement | null = null;
  private lastPodiumCountdown = '';
  private combatHudEl: HTMLElement | null = null;
  private comboPillEl: HTMLElement | null = null;
  private chargeMeterEl: HTMLElement | null = null;
  private chargeFillEl: HTMLElement | null = null;
  private guardMeterEl: HTMLElement | null = null;
  private guardFillEl: HTMLElement | null = null;
  private exhaustMeterEl: HTMLElement | null = null;
  private exhaustLblEl: HTMLElement | null = null;
  private exhaustFillEl: HTMLElement | null = null;
  private chillMeterEl: HTMLElement | null = null;
  private chillFillEl: HTMLElement | null = null;
  private ultMeterEl: HTMLElement | null = null;
  private ultLblEl: HTMLElement | null = null;
  private ultFillEl: HTMLElement | null = null;
  private lastHazardWarning: string | null = null;
  private lastRoundText = '';
  private lastTimerText = '';
  private lastTimerUrgent = false;
  private lastTeamScoreKey = '';
  private lastPhotoFinishActive = false;
  private lastMatchPointActive = false;
  private lastBroadcastRoundKey = '';
  private lastBossKey = '';
  private lastRaceKey = '';
  private lastReviveKey = '';
  private lastChaosKey = '';
  private lastCombatKey = '';
  private lastKothKey = '';
  private lastSpectatorActive = false;
  private lastRoundEndKey = '';
  private lastPerfBadgeKey = '';
  private polaroidDataUrl: string | null = null;
  private polaroidBoxEl: HTMLElement | null = null;
  private polaroidStatusEl: HTMLElement | null = null;
  private polaroidImgEl: HTMLImageElement | null = null;
  private polaroidDownloadEl: HTMLAnchorElement | null = null;
  private lastPolaroidStatus = '';
  private mapVoteBoxEl: HTMLElement | null = null;
  private mapVoteHeadEl: HTMLElement | null = null;
  private mapVoteCards = new Map<
    MapId,
    { btn: HTMLButtonElement; votesEl: HTMLElement }
  >();
  private mapVoteQuickBtn: HTMLButtonElement | null = null;
  private mapVoteCurrentWinner: MapId | null = null;
  private lastMapVoteOptionsKey = '';
  private lastMapVoteKey = '';
  private hudMuteBtn: HTMLButtonElement | null = null;
  private hudBgmBtn: HTMLButtonElement | null = null;
  private hudQualityBtn: HTMLButtonElement | null = null;
  private hudZoomBtn: HTMLButtonElement | null = null;
  private hudTouchBtn: HTMLButtonElement | null = null;
  private hudPhotoBtn: HTMLButtonElement | null = null;
  private hudTopEl: HTMLElement | null = null;
  private bottomLeftEl: HTMLElement | null = null;
  private photoBarEl: HTMLElement | null = null;
  private lobbyPlazaBarEl: HTMLElement | null = null;
  private readonly ephemeralTimers = new Set<number>();
  private matchIntroEl: HTMLElement | null = null;
  private matchIntroTimerId: number | null = null;
  private lastIntroRoundKey = '';
  private controlHintEl: HTMLElement | null = null;
  private controlHintTimerId: number | null = null;
  private perfBadgeEl: HTMLElement | null = null;
  private controlsTextEl: HTMLElement | null = null;
  private controlsToggleBtn: HTMLButtonElement | null = null;
  private touchOverlayEl: HTMLElement | null = null;
  private touchPunchBtn: HTMLButtonElement | null = null;
  private touchPunchIconEl: HTMLElement | null = null;
  private touchPunchLabelEl: HTMLElement | null = null;
  private touchUltBtn: HTMLButtonElement | null = null;
  private resetTouchVisualState: (() => void) | null = null;
  private lastUltTouchReady = false;
  private feedStackEl: HTMLElement | null = null;
  private roundEndEl: HTMLElement | null = null;
  private matchEndEl: HTMLElement | null = null;
  private pauseOverlayEl: HTMLElement | null = null;
  private pauseDiffGroupEl: HTMLElement | null = null;
  private replayBannerEl: HTMLElement | null = null;
  private replayTextEl: HTMLElement | null = null;
  private dojoPaletteEl: HTMLElement | null = null;
  private dojoVisibleForMode = false;
  private renderedMatchEndPhase = false;

  constructor(container: HTMLElement, callbacks: UIManagerCallbacks) {
    this.root = container;
    this.callbacks = callbacks;

    this.screenEl = document.createElement('div');
    this.screenEl.style.width = '100%';
    this.screenEl.style.height = '100%';
    this.root.appendChild(this.screenEl);

    this.modalHostEl = document.createElement('div');
    this.modalHostEl.className = 'ap-modal-host ap-hidden';
    this.root.appendChild(this.modalHostEl);

    this.globalToastsEl = document.createElement('div');
    this.globalToastsEl.className = 'ap-global-toasts';
    this.root.appendChild(this.globalToastsEl);
  }

  getSoloTargetScore(): number {
    return this.soloTargetScore;
  }

  isModalOpen(): boolean {
    return !this.modalHostEl.classList.contains('ap-hidden');
  }

  openRewardsModalFromPlaza(onClose?: () => void): void {
    this.openRewardsModal(onClose);
  }

  showMenu(opts: {
    name: string;
    animal: AnimalId;
    p2Animal?: AnimalId;
    accessory?: AccessoryId;
    loadout?: AccessoryLoadout;
    skin?: SkinId;
    profile?: PlayerProfileSummary;
    soloMode?: SoloMode;
    bossId?: BossId;
    botDifficulty?: BotDifficulty;
    localCoop?: boolean;
    customRules?: CustomMatchRules;
    progression?: ProgressionState;
    keybinds?: KeybindConfig;
    controlPreset?: ControlPresetId;
    hasCustomModel?: boolean;
    isModelLoaded?: boolean;
    prefilledRoomCode?: string;
    muted: boolean;
    bgmEnabled: boolean;
    quality?: GraphicsQuality;
    snowfallEnabled?: boolean;
    menuStageTheme?: MenuStageTheme;
  }): void {
    this.screenMode = 'menu';
    this.activeMenuPreviewMove = 'idle';
    this.lobbyPlazaWalkActive = false;
    this.pendingLobbyRender = null;
    this.closeModal();
    this.playerName = opts.name || 'Người Chơi';
    this.selectedAnimal = normalizeAnimalId(opts.animal);
    if (opts.p2Animal !== undefined) {
      this.selectedP2Animal = normalizeAnimalId(opts.p2Animal, 'otter');
    }
    if (opts.loadout !== undefined) {
      this.selectedLoadout = normalizeLoadout(opts.loadout, opts.accessory);
      this.selectedAccessory = loadoutPrimaryAccessory(this.selectedLoadout);
    } else if (opts.accessory !== undefined) {
      this.selectedAccessory = opts.accessory;
      this.selectedLoadout = normalizeLoadout(undefined, opts.accessory);
    }
    if (opts.skin !== undefined) {
      this.selectedSkin = opts.skin;
    }
    if (opts.profile !== undefined) {
      this.profileSummary = opts.profile;
    }
    if (opts.soloMode !== undefined) {
      this.soloMode = opts.soloMode;
    }
    if (opts.bossId !== undefined) {
      this.soloBossId = opts.bossId;
    }
    if (opts.botDifficulty !== undefined) {
      this.botDifficulty = normalizeBotDifficulty(opts.botDifficulty);
    }
    if (opts.localCoop !== undefined) {
      this.localCoop = opts.localCoop;
    }
    if (opts.customRules !== undefined) {
      this.customRules = { ...opts.customRules };
    }
    if (opts.progression !== undefined) {
      this.progression = opts.progression;
    }
    if (opts.keybinds !== undefined) {
      this.keybinds = { ...opts.keybinds };
    }
    if (opts.controlPreset !== undefined) {
      this.controlPreset = opts.controlPreset;
    }
    if (opts.hasCustomModel !== undefined) {
      if (opts.hasCustomModel) {
        this.customModelActive.add(this.selectedAnimal);
      } else {
        this.customModelActive.delete(this.selectedAnimal);
      }
    }
    this.menuModelLoading = opts.isModelLoaded === false;
    if (opts.prefilledRoomCode !== undefined) {
      this.prefilledRoomCode = opts.prefilledRoomCode;
    }
    this.muted = opts.muted;
    this.bgmEnabled = opts.bgmEnabled;
    if (opts.snowfallEnabled !== undefined) {
      this.snowfallEnabled = opts.snowfallEnabled;
    }
    if (opts.menuStageTheme !== undefined) {
      this.menuStageTheme = opts.menuStageTheme;
    }
    if (opts.quality !== undefined) {
      this.quality = opts.quality;
    }
    this.clearMatchRefs();

    this.screenEl.innerHTML = '';
    const wrapper = document.createElement('div');
    wrapper.className = 'ap-menu-screen';

    const dock = document.createElement('div');
    dock.className = 'ap-menu-dock';

    // 1. Header Card
    const header = document.createElement('div');
    header.className = 'ap-card ap-menu-header';

    const brandWrap = document.createElement('div');
    brandWrap.className = 'ap-brand-wrap';
    const logoRow = document.createElement('div');
    logoRow.className = 'ap-logo-row';
    const logo = document.createElement('div');
    logo.className = 'ap-logo-badge';
    logo.textContent = '🐾 FLUFFY BRAWL';
    const seasonPill = document.createElement('span');
    seasonPill.className = 'ap-season-pill';
    seasonPill.textContent =
      this.menuStageTheme === 'studio' ? '🎬 Phim Trường Studio' : '🎄 Giáng Sinh Ấm Cúng';
    this.menuSeasonPillEl = seasonPill;
    logoRow.append(logo, seasonPill);
    const subRow = document.createElement('div');
    subRow.className = 'ap-sub-row';
    const sub = document.createElement('div');
    sub.className = 'ap-subtitle';
    sub.textContent = 'Đại Chiến Thú Bông 3D';
    const profileBadge = document.createElement('span');
    profileBadge.className = 'ap-profile-badge';
    profileBadge.textContent = `🏆 ${this.profileSummary.wins} Thắng · ${this.profileSummary.kos} KO`;
    subRow.append(sub, profileBadge);
    brandWrap.append(logoRow, subRow);

    const headerActions = document.createElement('div');
    headerActions.className = 'ap-header-actions';
    const rewardsBtn = document.createElement('button');
    rewardsBtn.type = 'button';
    rewardsBtn.className = 'ap-btn ap-btn-yellow ap-btn-xs ap-rewards-btn';
    rewardsBtn.textContent = `🎁 ${this.progression.starCoins}⭐`;
    rewardsBtn.title = 'Nhiệm Vụ, Hồ Sơ, Hộp Quà Noel & Thành Tựu';
    rewardsBtn.addEventListener('click', () => {
      rewardsBtn.blur();
      this.openRewardsModal();
    });
    this.menuRewardsBtn = rewardsBtn;

    const editorBtn = this.makeIconBtn('🛠️', 'Trình Tạo Đấu Trường 3D', () =>
      this.callbacks.onOpenEditor?.(this.soloCustomMap)
    );
    editorBtn.className = 'ap-btn ap-btn-xs ap-btn-purple';

    const albumBtn = this.makeIconBtn('🖼️', 'Album ảnh Polaroid', () => this.openAlbumModal());
    albumBtn.className = 'ap-btn ap-btn-xs';

    const keysBtn = this.makeIconBtn('⌨️', 'Cài đặt phím', () => this.openKeybindsModal());
    keysBtn.className = 'ap-btn ap-btn-xs';

    const snowBtn = this.makeIconBtn(
      this.snowfallEnabled ? '❄️' : '🌨️',
      'Bật/Tắt hiệu ứng tuyết rơi',
      () => this.callbacks.onToggleSnowfall?.()
    );
    snowBtn.className = `ap-btn ap-btn-xs ap-snow-btn${this.snowfallEnabled ? ' is-active' : ''}`;
    this.menuSnowBtn = snowBtn;

    const stageBtn = this.makeIconBtn(
      this.menuStageTheme === 'studio' ? '🎬' : '🎄',
      this.menuStageTheme === 'studio'
        ? 'Nền Menu: Phim Trường Studio (nhấn để đổi Vườn Tuyết)'
        : 'Nền Menu: Vườn Tuyết Noel (nhấn để đổi Phim Trường Studio)',
      () => this.callbacks.onToggleMenuStage?.()
    );
    stageBtn.className = `ap-btn ap-btn-xs${this.menuStageTheme === 'studio' ? ' is-active' : ''}`;
    this.menuStageBtn = stageBtn;

    this.menuQualityBtn = this.makeQualityBtn((btn) => {
      btn.blur();
      this.callbacks.onToggleQuality();
    });
    this.menuQualityBtn.className = `ap-btn ap-btn-xs ap-btn-quality${this.quality === 'smooth' ? ' is-smooth' : this.quality === 'ultra' ? ' is-ultra' : ''}`;
    this.menuMuteBtn = this.makeIconBtn(this.muted ? '🔇' : '🔊', 'Âm thanh hiệu ứng', () =>
      this.callbacks.onToggleMute()
    );
    this.menuMuteBtn.className = 'ap-btn ap-btn-xs';
    this.menuBgmBtn = this.makeIconBtn(this.bgmEnabled ? '🎵' : '🚫', 'Nhạc nền', () =>
      this.callbacks.onToggleBgm()
    );
    this.menuBgmBtn.className = 'ap-btn ap-btn-xs';
    headerActions.append(
      editorBtn,
      rewardsBtn,
      albumBtn,
      keysBtn,
      stageBtn,
      snowBtn,
      this.menuQualityBtn,
      this.menuMuteBtn,
      this.menuBgmBtn
    );
    header.append(brandWrap, headerActions);
    dock.appendChild(header);

    // 2-Tab Segmented Bar: Chơi Ngay | Tủ Đồ & Thú Bông
    const tabBar = document.createElement('div');
    tabBar.className = 'ap-menu-tabs';
    const playTabBtn = document.createElement('button');
    playTabBtn.type = 'button';
    playTabBtn.dataset.tab = 'play';
    playTabBtn.className = 'ap-menu-tab is-active';
    playTabBtn.textContent = '🎮 Chơi Ngay';

    const wardrobeTabBtn = document.createElement('button');
    wardrobeTabBtn.type = 'button';
    wardrobeTabBtn.dataset.tab = 'wardrobe';
    wardrobeTabBtn.className = 'ap-menu-tab';
    wardrobeTabBtn.textContent = '🧸 Tủ Đồ & Thú Bông';
    tabBar.append(playTabBtn, wardrobeTabBtn);
    dock.appendChild(tabBar);

    this.activeMenuTab = 'play';
    const playPane = document.createElement('div');
    playPane.className = 'ap-menu-tab-pane';
    playPane.dataset.pane = 'play';

    const wardrobePane = document.createElement('div');
    wardrobePane.className = 'ap-menu-tab-pane ap-hidden';
    wardrobePane.dataset.pane = 'wardrobe';

    const switchMenuTab = (nextTab: 'play' | 'wardrobe'): void => {
      this.activeMenuTab = nextTab;
      playTabBtn.classList.toggle('is-active', nextTab === 'play');
      wardrobeTabBtn.classList.toggle('is-active', nextTab === 'wardrobe');
      playPane.classList.toggle('ap-hidden', nextTab !== 'play');
      wardrobePane.classList.toggle('ap-hidden', nextTab !== 'wardrobe');
    };
    playTabBtn.addEventListener('click', () => switchMenuTab('play'));
    wardrobeTabBtn.addEventListener('click', () => switchMenuTab('wardrobe'));

    // Hero Summary Card inside Tab 1 ("Chơi Ngay")
    const heroCard = document.createElement('div');
    heroCard.className = 'ap-card ap-hero-summary-card';

    const heroAvatar = document.createElement('div');
    heroAvatar.className = 'ap-hero-avatar';

    const heroMeta = document.createElement('div');
    heroMeta.className = 'ap-hero-meta';

    const nameInput = document.createElement('input');
    nameInput.className = 'ap-input';
    nameInput.type = 'text';
    nameInput.maxLength = 16;
    nameInput.placeholder = 'Người Chơi';
    nameInput.value = this.playerName;
    nameInput.addEventListener('input', () => {
      this.playerName = nameInput.value;
      this.callbacks.onNameChange(this.getCleanName());
    });

    const heroSub = document.createElement('div');
    heroSub.className = 'ap-hero-sub';
    heroMeta.append(nameInput, heroSub);

    const switchWardrobeBtn = document.createElement('button');
    switchWardrobeBtn.type = 'button';
    switchWardrobeBtn.className = 'ap-btn ap-btn-yellow ap-btn-sm';
    switchWardrobeBtn.textContent = '🧸 Đổi thú ›';
    switchWardrobeBtn.addEventListener('click', () => switchMenuTab('wardrobe'));

    heroCard.append(heroAvatar, heroMeta, switchWardrobeBtn);
    playPane.appendChild(heroCard);

    const syncHeroSummary = (): void => {
      const animalMeta = ANIMALS[normalizeAnimalId(this.selectedAnimal)];
      const skinMeta = SKINS[this.selectedSkin];
      const accIcons = this.formatLoadoutEmojis(this.selectedLoadout, this.selectedAccessory);
      const titleMeta =
        this.progression.equippedTitle !== 'none'
          ? TITLES[this.progression.equippedTitle]
          : null;
      heroAvatar.style.background = animalMeta.primaryColor;
      heroAvatar.textContent = animalMeta.emoji;
      const parts = [
        animalMeta.name,
        `${skinMeta.emoji} ${skinMeta.name}`,
        accIcons ? accIcons : null,
        titleMeta ? `${titleMeta.emoji} ${titleMeta.name}` : null,
      ].filter(Boolean);
      heroSub.textContent = parts.join(' · ');
    };
    syncHeroSummary();

    // 2. Character & Wardrobe Card inside Tab 2 ("Tủ Đồ & Thú Bông")
    const charCard = document.createElement('div');
    charCard.className = 'ap-card ap-menu-section';

    const charHeader = document.createElement('div');
    charHeader.className = 'ap-section-title';
    const charHeading = document.createElement('span');
    charHeading.textContent = '🧸 Chọn Thú Bông & Trang Phục';
    const menuSkins = this.makeSkinSelector(
      this.selectedSkin,
      (skin) => {
        this.selectedSkin = skin;
        syncHeroSummary();
        this.callbacks.onSelectSkin?.(skin);
      },
      (skin) => this.callbacks.onPreviewSkin?.(skin)
    );
    charHeader.append(charHeading, menuSkins);

    const animalGrid = document.createElement('div');
    animalGrid.className = 'ap-animal-grid';

    const taglineEl = document.createElement('div');
    taglineEl.className = 'ap-animal-tagline';
    const selectedAnimalMeta = ANIMALS[normalizeAnimalId(this.selectedAnimal)];
    taglineEl.textContent = `${selectedAnimalMeta.emoji} ${selectedAnimalMeta.subtitle} — ${selectedAnimalMeta.tagline}`;
    this.menuTaglineEl = taglineEl;

    const animalCards: HTMLElement[] = [];
    for (const id of ANIMAL_IDS) {
      const meta = ANIMALS[id];
      const btn = this.makeAnimalCardElement(id, id === this.selectedAnimal);
      btn.addEventListener('click', () => {
        this.selectedAnimal = id;
        for (const c of animalCards) {
          c.classList.toggle('is-selected', c.dataset.animal === id);
        }
        if (this.menuTaglineEl) {
          this.menuTaglineEl.textContent = `${meta.emoji} ${meta.subtitle} — ${meta.tagline}`;
        }
        syncHeroSummary();
        this.callbacks.onSelectAnimal(id);
      });
      animalCards.push(btn);
      animalGrid.appendChild(btn);
    }

    charCard.append(charHeader, animalGrid, taglineEl);

    // Wardrobe: Combined Header (.glb controls) + Multi-slot Accessory grid
    const wardrobeWrap = document.createElement('div');
    wardrobeWrap.className = 'ap-wardrobe-block';

    const glbRow = document.createElement('div');
    glbRow.className = 'ap-glb-row';
    const glbStatus = document.createElement('span');
    glbStatus.className = 'ap-glb-status';
    this.menuGlbStatusEl = glbStatus;

    const glbActions = document.createElement('div');
    glbActions.className = 'ap-glb-actions';

    const fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.accept = '.glb,.gltf';
    fileInput.className = 'ap-hidden';
    fileInput.addEventListener('change', () => {
      const file = fileInput.files?.[0];
      if (file) {
        this.callbacks.onLoadCustomGlb(this.selectedAnimal, file);
      }
      fileInput.value = '';
    });

    const uploadBtn = document.createElement('button');
    uploadBtn.type = 'button';
    uploadBtn.className = 'ap-btn ap-btn-purple ap-btn-xs';
    uploadBtn.textContent = '📦 .glb';
    uploadBtn.title = 'Thay tạm mô hình 3D (.glb/.gltf) tùy chỉnh';
    uploadBtn.addEventListener('click', () => fileInput.click());

    const resetGlbBtn = document.createElement('button');
    resetGlbBtn.type = 'button';
    resetGlbBtn.className = 'ap-btn ap-btn-xs';
    resetGlbBtn.textContent = '↺ Mặc định';
    resetGlbBtn.title = 'Khôi phục mô hình 3D gốc của game';
    resetGlbBtn.addEventListener('click', () => {
      this.callbacks.onClearCustomGlb(this.selectedAnimal);
    });
    this.menuGlbResetBtn = resetGlbBtn;

    glbActions.append(fileInput, uploadBtn, resetGlbBtn);
    glbRow.append(glbStatus, glbActions);

    const accPills = this.makeLoadoutSelector(
      this.selectedLoadout,
      (next) => {
        this.selectedLoadout = next;
        this.selectedAccessory = loadoutPrimaryAccessory(next);
        syncHeroSummary();
        if (this.callbacks.onSelectLoadout) {
          this.callbacks.onSelectLoadout(next);
        } else {
          this.callbacks.onSelectAccessory(this.selectedAccessory);
        }
      },
      'ap-acc-grid'
    );
    const doneWardrobeBtn = document.createElement('button');
    doneWardrobeBtn.type = 'button';
    doneWardrobeBtn.className = 'ap-btn ap-btn-green ap-btn-sm';
    doneWardrobeBtn.textContent = '🎮 Xong — Về Chơi Ngay ›';
    doneWardrobeBtn.addEventListener('click', () => switchMenuTab('play'));

    wardrobeWrap.append(glbRow, accPills);
    charCard.append(wardrobeWrap, doneWardrobeBtn);
    this.syncCustomGlbUI();

    wardrobePane.appendChild(charCard);

    // 3. Solo + AI Bots Card
    const soloCard = document.createElement('div');
    soloCard.className = 'ap-card ap-menu-section';

    const soloTitle = document.createElement('div');
    soloTitle.className = 'ap-section-title';
    const soloHeading = document.createElement('span');
    soloHeading.textContent = '⚡ Chơi Ngay (Solo + AI Bots)';
    const soloTools = document.createElement('div');
    soloTools.className = 'ap-title-tools';

    const coopBtn = document.createElement('button');
    coopBtn.type = 'button';
    coopBtn.className = `ap-pill-choice ap-tool-btn${this.localCoop ? ' is-active' : ''}`;
    coopBtn.textContent = '👥 2P';
    coopBtn.title = 'Chơi 2 người cùng máy (P1: WASD · P2: Phím Mũi Tên)';
    coopBtn.addEventListener('click', () => {
      if (this.soloMode === 'dojo') {
        this.showInfoToast('🥋 Dojo luyện tập chỉ hỗ trợ 1 người chơi!');
        return;
      }
      this.localCoop = !this.localCoop;
      coopBtn.classList.toggle('is-active', this.localCoop);
      this.syncSoloBotCountUI();
      this.showInfoToast(
        this.localCoop
          ? '👥 Đã bật Chế độ 2 Người cùng máy (P1: WASD · P2: Mũi tên + Enter/Numpad)!'
          : '🧑 Đã chuyển về Chế độ 1 Người chơi!'
      );
    });
    this.soloCoopBtn = coopBtn;

    const rulesBtn = document.createElement('button');
    rulesBtn.type = 'button';
    rulesBtn.className = 'ap-pill-choice ap-tool-btn';
    rulesBtn.addEventListener('click', () => {
      this.openCustomRulesModal(this.customRules, (next) => {
        this.customRules = { ...next };
        this.syncCustomRulesBtn(this.soloRulesBtn, this.customRules);
        this.callbacks.onChangeCustomRules?.(this.customRules);
      });
    });
    this.soloRulesBtn = rulesBtn;
    this.syncCustomRulesBtn(rulesBtn, this.customRules);

    soloTools.append(coopBtn, rulesBtn);
    soloTitle.append(soloHeading, soloTools);
    soloCard.appendChild(soloTitle);

    const selectGrid = document.createElement('div');
    selectGrid.className = 'ap-select-grid';

    const modeCol = document.createElement('div');
    const modeLabel = document.createElement('label');
    modeLabel.className = 'ap-label';
    modeLabel.textContent = 'Chế độ';
    const modeSelect = this.makeSelectControl<SoloMode>(
      SOLO_MODE_IDS.map((id) => ({
        value: id,
        label: `${SOLO_MODES[id].emoji} ${SOLO_MODES[id].name}`,
      })),
      this.soloMode,
      (val) => {
        this.soloMode = val;
        const sigMap =
          val === 'boss_raid'
            ? BOSSES[this.soloBossId].arenaMap
            : this.getSignatureMapForMode(val);
        if (sigMap) {
          this.soloMap = sigMap;
          if (this.soloMapSelectEl) {
            this.soloMapSelectEl.value = sigMap;
          }
        }
        this.syncSoloBotCountUI();
      }
    );
    modeCol.append(modeLabel, modeSelect);

    const savedCustomMaps = loadSavedCustomMaps();
    const mapCol = document.createElement('div');
    const mapLabel = document.createElement('label');
    mapLabel.className = 'ap-label';
    mapLabel.textContent = 'Đấu trường';
    const initialSoloMap =
      this.soloMode === 'boss_raid'
        ? BOSSES[this.soloBossId].arenaMap
        : this.getSignatureMapForMode(this.soloMode) ?? this.soloMap;
    this.soloMap = initialSoloMap;
    const menuMapOptions: Array<{ value: string; label: string }> = [
      ...MAP_OPTIONS,
      ...savedCustomMaps.map((cm) => ({
        value: `custom:${cm.id}`,
        label: `🛠️ ${cm.name}`,
      })),
    ];
    const currentMapSelectVal =
      this.soloMap === 'custom' && this.soloCustomMap
        ? `custom:${this.soloCustomMap.id}`
        : this.soloMap === 'custom' && savedCustomMaps[0]
          ? `custom:${savedCustomMaps[0].id}`
          : this.soloMap;
    const mapSelect = this.makeSelectControl<string>(
      menuMapOptions,
      currentMapSelectVal,
      (val) => {
        if (val.startsWith('custom:')) {
          const cid = val.slice(7);
          const found = savedCustomMaps.find((m) => m.id === cid) ?? null;
          this.soloMap = 'custom';
          this.soloCustomMap = found;
        } else {
          this.soloMap = val as MapChoice;
          this.soloCustomMap = null;
        }
      }
    );
    this.soloMapSelectEl = mapSelect;
    mapCol.append(mapLabel, mapSelect);

    selectGrid.append(modeCol, mapCol);
    soloCard.appendChild(selectGrid);

    const bossPickerRow = document.createElement('div');
    bossPickerRow.className = `ap-boss-picker-row${this.soloMode === 'boss_raid' ? '' : ' ap-hidden'}`;
    const bossPickLbl = document.createElement('span');
    bossPickLbl.className = 'ap-label';
    bossPickLbl.textContent = 'Siêu Trùm';
    const bossPills = this.makePillSelector<BossId>(
      BOSS_IDS.map((id) => ({
        value: id,
        label: `${BOSSES[id].emoji} ${BOSSES[id].name.split(' ')[0]}`,
      })),
      this.soloBossId,
      (val) => {
        this.soloBossId = val;
        if (this.soloMode === 'boss_raid') {
          this.soloMap = BOSSES[val].arenaMap;
          if (this.soloMapSelectEl) {
            this.soloMapSelectEl.value = this.soloMap;
          }
        }
      }
    );
    bossPickerRow.append(bossPickLbl, bossPills);
    this.soloBossRowEl = bossPickerRow;
    soloCard.appendChild(bossPickerRow);

    const p2Row = document.createElement('div');
    p2Row.className = `ap-p2-animal-row${this.localCoop && this.soloMode !== 'dojo' ? '' : ' ap-hidden'}`;
    const p2Lbl = document.createElement('span');
    p2Lbl.className = 'ap-label';
    p2Lbl.textContent = '🐾 Thú P2 (Người Chơi 2)';
    const p2Pills = this.makePillSelector<AnimalId>(
      ANIMAL_IDS.map((id) => ({
        value: id,
        label: `${ANIMALS[id].emoji} ${ANIMALS[id].name}`,
      })),
      normalizeAnimalId(this.selectedP2Animal, 'otter'),
      (val) => {
        this.selectedP2Animal = val;
        this.callbacks.onSelectP2Animal?.(val);
      }
    );
    p2Pills.classList.add('ap-p2-animal-pills');
    p2Row.append(p2Lbl, p2Pills);
    this.soloP2RowEl = p2Row;
    soloCard.appendChild(p2Row);

    const diffRow = document.createElement('div');
    diffRow.className = 'ap-inline-row';
    const diffLabel = document.createElement('span');
    diffLabel.className = 'ap-label';
    diffLabel.textContent = 'Độ khó';
    const diffPills = this.makePillSelector<BotDifficulty>(
      BOT_DIFFICULTY_IDS.map((id) => ({
        value: id,
        label: `${BOT_DIFFICULTIES[id].emoji} ${BOT_DIFFICULTIES[id].name}`,
      })),
      normalizeBotDifficulty(this.botDifficulty),
      (val) => {
        this.botDifficulty = val;
      }
    );
    diffPills.classList.add('ap-diff-pill-group');
    diffRow.append(diffLabel, diffPills);
    soloCard.appendChild(diffRow);

    const soloGrid = document.createElement('div');
    soloGrid.className = 'ap-solo-grid';

    const botWrap = document.createElement('div');
    const botLabel = document.createElement('span');
    botLabel.className = 'ap-label';
    botLabel.textContent = 'Số Bot AI';
    const botPills = this.makePillSelector<number>(
      [
        { value: 1, label: '1 Bot' },
        { value: 3, label: '3 Bot' },
        { value: 5, label: '5 Bot' },
        { value: 7, label: '7 Bot' },
        { value: 9, label: '9 Bot (10P)' },
      ],
      this.soloBotCount,
      (val) => {
        this.soloBotCount = val;
      }
    );
    this.soloBotCountPillsEl = botPills;

    const bossBadge = document.createElement('div');
    bossBadge.className = 'ap-pill-group';
    const bossPill = document.createElement('span');
    bossPill.className = 'ap-pill-choice is-active';
    bossPill.textContent = '⚔️ 1 Boss';
    bossBadge.appendChild(bossPill);
    this.soloBossBadgeEl = bossBadge;

    botWrap.append(botLabel, botPills, bossBadge);

    const crownWrap = document.createElement('div');
    const crownLabel = document.createElement('span');
    crownLabel.className = 'ap-label';
    crownLabel.textContent = 'Mục tiêu vương miện';
    const crownPills = this.makePillSelector<number>(
      [
        { value: 2, label: '2 👑' },
        { value: 3, label: '3 👑' },
        { value: 5, label: '5 👑' },
      ],
      this.soloTargetScore,
      (val) => {
        this.soloTargetScore = val;
      }
    );
    crownWrap.append(crownLabel, crownPills);
    this.soloCrownWrapEl = crownWrap;
    this.syncSoloBotCountUI();
    soloGrid.append(botWrap, crownWrap);
    soloCard.appendChild(soloGrid);

    const playBtn = document.createElement('button');
    playBtn.type = 'button';
    playBtn.className = 'ap-btn ap-btn-green ap-btn-lg';
    playBtn.textContent = 'VÀO TRẬN NGAY!';
    playBtn.addEventListener('click', () => {
      const chosenMap =
        this.soloMode === 'boss_raid'
          ? BOSSES[this.soloBossId].arenaMap
          : this.getSignatureMapForMode(this.soloMode) ?? this.soloMap;
      this.callbacks.onStartSolo({
        name: this.getCleanName(),
        animal: this.selectedAnimal,
        p2Animal: this.selectedP2Animal,
        accessory: this.selectedAccessory,
        loadout: { ...this.selectedLoadout },
        skin: this.selectedSkin,
        soloMode: this.soloMode,
        botDifficulty: this.botDifficulty,
        map: chosenMap,
        botCount: this.soloMode === 'duel' ? 1 : this.soloMode === 'dojo' ? 2 : this.soloBotCount,
        targetScore: this.soloTargetScore,
        localCoop: this.soloMode === 'dojo' ? false : this.localCoop,
        customRules: { ...this.customRules },
        bossId: this.soloMode === 'boss_raid' ? this.soloBossId : undefined,
        customMap: chosenMap === 'custom' ? this.soloCustomMap : null,
      });
    });
    soloCard.appendChild(playBtn);
    playPane.appendChild(soloCard);

    // 4. Multiplayer LAN / Online Card
    const multiCard = document.createElement('div');
    multiCard.className = 'ap-card ap-menu-section';

    const multiTitle = document.createElement('div');
    multiTitle.className = 'ap-section-title';
    const multiHeading = document.createElement('span');
    multiHeading.textContent = '🌐 Chơi Mạng (LAN / Online)';
    const roomsBtn = document.createElement('button');
    roomsBtn.type = 'button';
    roomsBtn.className = 'ap-btn ap-btn-blue ap-btn-xs';
    roomsBtn.textContent = '📡 Phòng Mở';
    roomsBtn.title = 'Xem danh sách phòng đang mở & tham gia nhanh';
    roomsBtn.addEventListener('click', () => {
      void this.openPublicRoomsModal();
    });
    multiTitle.append(multiHeading, roomsBtn);
    multiCard.appendChild(multiTitle);

    const lanRow = document.createElement('div');
    lanRow.className = 'ap-lan-row';

    const createBtn = document.createElement('button');
    createBtn.type = 'button';
    createBtn.className = 'ap-btn ap-btn-orange';
    createBtn.textContent = 'Tạo Phòng Mới';
    createBtn.addEventListener('click', () => {
      this.callbacks.onCreateRoom({
        name: this.getCleanName(),
        animal: this.selectedAnimal,
        accessory: this.selectedAccessory,
        loadout: { ...this.selectedLoadout },
        skin: this.selectedSkin,
      });
    });

    const codeInput = document.createElement('input');
    codeInput.className = 'ap-input ap-code-input';
    codeInput.type = 'text';
    codeInput.maxLength = 4;
    codeInput.placeholder = 'ABCD';
    codeInput.value = this.prefilledRoomCode;
    codeInput.addEventListener('input', () => {
      codeInput.value = codeInput.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
      this.prefilledRoomCode = codeInput.value;
    });
    codeInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && codeInput.value.trim().length >= 4) {
        this.callbacks.onJoinRoom({
          roomCode: codeInput.value.trim().toUpperCase(),
          name: this.getCleanName(),
          animal: this.selectedAnimal,
          accessory: this.selectedAccessory,
          loadout: { ...this.selectedLoadout },
          skin: this.selectedSkin,
        });
      }
    });
    this.menuRoomCodeInput = codeInput;

    const joinBtn = document.createElement('button');
    joinBtn.type = 'button';
    joinBtn.className = 'ap-btn ap-btn-blue';
    joinBtn.textContent = 'Vào Phòng';
    joinBtn.addEventListener('click', () => {
      const code = codeInput.value.trim().toUpperCase();
      if (code.length < 4) {
        this.showErrorToast('Vui lòng nhập đủ 4 ký tự mã phòng!');
        codeInput.focus();
        return;
      }
      this.callbacks.onJoinRoom({
        roomCode: code,
        name: this.getCleanName(),
        animal: this.selectedAnimal,
        accessory: this.selectedAccessory,
        loadout: { ...this.selectedLoadout },
        skin: this.selectedSkin,
      });
    });

    lanRow.append(createBtn, codeInput, joinBtn);
    multiCard.appendChild(lanRow);
    playPane.appendChild(multiCard);
    dock.append(playPane, wardrobePane);

    // Subtle non-blocking 3D loading pill over preview turntable (hidden once native .glb attaches)
    const loadingPill = document.createElement('div');
    loadingPill.className = `ap-model-loading-pill${this.menuModelLoading ? '' : ' ap-hidden'}`;
    loadingPill.textContent = '⏳ Đang tải thú bông 3D...';
    this.menuModelLoadingEl = loadingPill;

    // Compact 360° combat move preview bar over bottom-right turntable canvas
    this.menuMoveButtons.clear();
    const moveBar = document.createElement('div');
    moveBar.className = 'ap-menu-move-bar';
    moveBar.setAttribute('role', 'group');
    moveBar.setAttribute('aria-label', 'Xem thử chiêu thức thú bông');
    const previewMoves: Array<{
      id: Exclude<MenuPreviewMove, 'idle'>;
      label: string;
      title: string;
      signature?: boolean;
    }> = [
      { id: 'celebrate', label: '🎉 Ăn mừng', title: 'Xem động tác ăn mừng' },
      { id: 'punch_combo', label: '🥊 Combo', title: 'Xem chuỗi 3 đấm Bốp · Chát · Móc Hàm' },
      {
        id: 'dropkick',
        label: '🦶 Song Phi Cước',
        title: 'Xem tuyệt kỹ bay Song Phi Cước!',
        signature: true,
      },
      { id: 'roundhouse', label: '🌪️ Đá Xoay', title: 'Xem cú Đá Xoay 360°' },
      { id: 'sprint', label: '🏃 Chạy', title: 'Xem dáng chạy hai chân tăng tốc' },
    ];
    for (const item of previewMoves) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `ap-menu-move-btn${item.signature ? ' is-signature' : ''}`;
      btn.textContent = item.label;
      btn.title = item.title;
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.callbacks.onPreviewMenuMove?.(item.id);
      });
      this.menuMoveButtons.set(item.id, btn);
      moveBar.appendChild(btn);
    }

    // Hint on preview side
    const previewHint = document.createElement('div');
    previewHint.className = 'ap-menu-preview-hint';
    previewHint.textContent = '👆 Kéo xoay 360° · Nhấn thú bông xem Song Phi Cước & combo!';

    wrapper.append(dock, loadingPill, moveBar, previewHint);
    this.screenEl.appendChild(wrapper);
  }

  syncMenuPreviewMove(move: MenuPreviewMove): void {
    this.activeMenuPreviewMove = move;
    for (const [id, btn] of this.menuMoveButtons.entries()) {
      btn.classList.toggle('is-active', id === move);
    }
  }

  setMenuModelLoading(loading: boolean): void {
    this.menuModelLoading = Boolean(loading);
    if (this.menuModelLoadingEl) {
      this.menuModelLoadingEl.classList.toggle('ap-hidden', !this.menuModelLoading);
    }
  }

  setCustomModelActive(animal: AnimalId, active: boolean): void {
    const safeAnimal = normalizeAnimalId(animal);
    if (active) {
      this.customModelActive.add(safeAnimal);
    } else {
      this.customModelActive.delete(safeAnimal);
    }
    this.syncCustomGlbUI();
  }

  setPrefilledRoomCode(roomCode: string): void {
    const clean = roomCode.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
    this.prefilledRoomCode = clean;
    if (this.menuRoomCodeInput) {
      this.menuRoomCodeInput.value = clean;
    }
  }

  showLobby(
    lobby: LobbyState,
    localPlayerId: string,
    lanInfo: LanInfo | null,
    chatMessages?: LobbyChatMessage[],
    plazaWalkActive?: boolean
  ): void {
    this.screenMode = 'lobby';
    this.menuMoveButtons.clear();
    this.activeMenuPreviewMove = 'idle';
    if (chatMessages) {
      this.lobbyChatMessages = [...chatMessages];
    }
    if (plazaWalkActive !== undefined) {
      this.lobbyPlazaWalkActive = plazaWalkActive;
    }
    this.pendingLobbyRender = null;
    this.clearMatchRefs();
    this.renderLobby(lobby, localPlayerId, lanInfo);
  }

  updateLobby(
    lobby: LobbyState,
    localPlayerId: string,
    lanInfo: LanInfo | null,
    chatMessages?: LobbyChatMessage[],
    plazaWalkActive?: boolean
  ): void {
    const plazaToggled =
      plazaWalkActive !== undefined && plazaWalkActive !== this.lobbyPlazaWalkActive;
    if (chatMessages) {
      this.lobbyChatMessages = [...chatMessages];
    }
    if (plazaWalkActive !== undefined) {
      this.lobbyPlazaWalkActive = plazaWalkActive;
    }
    if (this.screenMode !== 'lobby') {
      this.showLobby(lobby, localPlayerId, lanInfo, chatMessages, plazaWalkActive);
      return;
    }
    const activeEl = document.activeElement as HTMLElement | null;
    if (
      !plazaToggled &&
      activeEl &&
      this.screenEl.contains(activeEl) &&
      (activeEl.tagName === 'SELECT' || activeEl.tagName === 'INPUT')
    ) {
      this.pendingLobbyRender = { lobby, localPlayerId, lanInfo };
      if (!activeEl.dataset.lobbyFlushBound) {
        activeEl.dataset.lobbyFlushBound = '1';
        const flush = (): void => {
          activeEl.removeEventListener('blur', flush);
          activeEl.removeEventListener('change', flush);
          delete activeEl.dataset.lobbyFlushBound;
          const pending = this.pendingLobbyRender;
          this.pendingLobbyRender = null;
          if (pending && this.screenMode === 'lobby') {
            this.renderLobby(pending.lobby, pending.localPlayerId, pending.lanInfo);
          }
        };
        activeEl.addEventListener('blur', flush);
        activeEl.addEventListener('change', flush);
      }
      return;
    }
    this.pendingLobbyRender = null;
    this.renderLobby(lobby, localPlayerId, lanInfo);
  }

  showEditor(opts: {
    map: CustomMapDefinition;
    savedMaps: CustomMapDefinition[];
    hasLobby: boolean;
    muted: boolean;
    bgmEnabled: boolean;
    quality: GraphicsQuality;
  }): void {
    this.screenMode = 'editor';
    this.menuMoveButtons.clear();
    this.activeMenuPreviewMove = 'idle';
    this.lobbyPlazaWalkActive = false;
    this.closeModal();
    this.clearMatchRefs();
    this.muted = opts.muted;
    this.bgmEnabled = opts.bgmEnabled;
    this.quality = opts.quality;

    let draft: CustomMapDefinition = sanitizeCustomMap({
      ...opts.map,
      pieces: opts.map.pieces.map((p) => ({ ...p })),
    });
    let savedList = [...opts.savedMaps];
    let selectedTool: CustomMapPieceKind | 'delete' = 'island';
    let currentY = 0;
    let currentRotY = 0;
    let hoverCoord: { x: number; z: number } | null = null;

    this.screenEl.innerHTML = '';
    const wrapper = document.createElement('div');
    wrapper.className = 'ap-editor-screen';

    const dock = document.createElement('div');
    dock.className = 'ap-card ap-editor-dock';

    // Head
    const head = document.createElement('div');
    head.className = 'ap-editor-head';
    const titleEl = document.createElement('div');
    titleEl.className = 'ap-editor-title';
    titleEl.textContent = '🛠️ Tạo Đấu Trường 3D';
    const headBtns = document.createElement('div');
    headBtns.className = 'ap-editor-head-btns';
    const backBtn = document.createElement('button');
    backBtn.type = 'button';
    backBtn.className = 'ap-btn ap-btn-red ap-btn-xs';
    backBtn.textContent = '⬅️ Thoát';
    backBtn.addEventListener('click', () => this.callbacks.onEditorExit?.());
    headBtns.appendChild(backBtn);
    head.append(titleEl, headBtns);
    dock.appendChild(head);

    // Name input + Theme selector
    const nameInput = document.createElement('input');
    nameInput.type = 'text';
    nameInput.maxLength = 36;
    nameInput.className = 'ap-input';
    nameInput.placeholder = 'Tên đấu trường của bạn...';
    nameInput.value = draft.name;
    nameInput.addEventListener('input', () => {
      draft = sanitizeCustomMap({ ...draft, name: nameInput.value || 'Đấu Trường Tự Tạo' });
      syncCodeField();
      this.callbacks.onEditorUpdateMap?.(draft);
    });
    dock.appendChild(nameInput);

    const themeList: Array<{ id: CustomMapTheme; label: string }> = [
      { id: 'ocean', label: '🌊 Biển' },
      { id: 'lava', label: '🌋 Nham' },
      { id: 'space', label: '🚀 Vũ trụ' },
      { id: 'candy', label: '🍬 Kẹo' },
      { id: 'ice', label: '❄️ Băng' },
    ];
    const themeGroup = document.createElement('div');
    themeGroup.className = 'ap-pill-group';
    const themeButtons: HTMLButtonElement[] = [];
    for (const th of themeList) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `ap-pill-choice${draft.theme === th.id ? ' is-active' : ''}`;
      btn.textContent = th.label;
      btn.addEventListener('click', () => {
        draft = { ...draft, theme: th.id };
        themeButtons.forEach((b, i) => b.classList.toggle('is-active', themeList[i].id === th.id));
        syncCodeField();
        redrawGrid();
        this.callbacks.onEditorUpdateMap?.(draft);
      });
      themeButtons.push(btn);
      themeGroup.appendChild(btn);
    }
    dock.appendChild(themeGroup);

    // Piece Palette
    const toolDefs: Array<{ kind: CustomMapPieceKind | 'delete'; label: string; color: string }> = [
      { kind: 'island', label: '🏝️ Đảo', color: '#22c55e' },
      { kind: 'ice', label: '🧊 Băng', color: '#38bdf8' },
      { kind: 'bridge', label: '🌉 Cầu', color: '#f59e0b' },
      { kind: 'wall', label: '🧱 Tường', color: '#64748b' },
      { kind: 'jump_pad', label: '🚀 Lò Xo', color: '#a855f7' },
      { kind: 'cannon', label: '💣 Pháo', color: '#ef4444' },
      { kind: 'anchor_pillar', label: '⚓ Cột', color: '#6366f1' },
      { kind: 'hazard_button', label: '🔘 Bẫy', color: '#ec4899' },
      { kind: 'spawn', label: '📍 Spawn', color: '#10b981' },
      { kind: 'delete', label: '🗑️ Xóa', color: '#e11d48' },
    ];
    const palette = document.createElement('div');
    palette.className = 'ap-editor-palette';
    const toolButtons: HTMLButtonElement[] = [];
    for (const td of toolDefs) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `ap-pill-choice ap-editor-tool${selectedTool === td.kind ? ' is-active' : ''}`;
      btn.textContent = td.label;
      btn.addEventListener('click', () => {
        selectedTool = td.kind;
        toolButtons.forEach((b, i) =>
          b.classList.toggle('is-active', toolDefs[i].kind === selectedTool)
        );
      });
      toolButtons.push(btn);
      palette.appendChild(btn);
    }
    dock.appendChild(palette);

    // Layer & Rotation controls
    const layerRow = document.createElement('div');
    layerRow.className = 'ap-editor-row';
    const yGroup = this.makePillSelector<number>(
      [
        { value: 0, label: 'Tầng Y=0' },
        { value: 1.5, label: 'Y=1.5' },
        { value: 3, label: 'Y=3' },
      ],
      currentY,
      (yVal) => {
        currentY = yVal;
      }
    );
    const rotBtn = document.createElement('button');
    rotBtn.type = 'button';
    rotBtn.className = 'ap-pill-choice';
    rotBtn.textContent = '↻ Xoay 0°';
    rotBtn.addEventListener('click', () => {
      currentRotY = (currentRotY + Math.PI / 2) % (Math.PI * 2);
      const deg = Math.round((currentRotY * 180) / Math.PI) % 360;
      rotBtn.textContent = `↻ Xoay ${deg}°`;
    });
    let lastClearedPieces: CustomMapPiece[] | null = null;
    const undoBtn = document.createElement('button');
    undoBtn.type = 'button';
    undoBtn.className = 'ap-pill-choice';
    undoBtn.textContent = '↩️ Hoàn tác';
    undoBtn.addEventListener('click', () => {
      if (draft.pieces.length === 0 && lastClearedPieces && lastClearedPieces.length > 0) {
        draft = sanitizeCustomMap({ ...draft, pieces: lastClearedPieces.map((p) => ({ ...p })) });
        lastClearedPieces = null;
        syncAll();
        return;
      }
      if (draft.pieces.length === 0) return;
      lastClearedPieces = null;
      draft = { ...draft, pieces: draft.pieces.slice(0, -1) };
      syncAll();
    });
    const clearAllBtn = document.createElement('button');
    clearAllBtn.type = 'button';
    clearAllBtn.className = 'ap-pill-choice ap-editor-clear-btn';
    clearAllBtn.textContent = '🧹 Xóa hết';
    clearAllBtn.title = 'Xóa sạch tất cả khối trên lưới (bấm Hoàn tác để khôi phục)';
    clearAllBtn.addEventListener('click', () => {
      if (draft.pieces.length === 0) return;
      lastClearedPieces = draft.pieces.map((p) => ({ ...p }));
      draft = sanitizeCustomMap({ ...draft, pieces: [] });
      syncAll();
      this.showInfoToast('🧹 Đã dọn sạch lưới (bấm Hoàn tác để khôi phục)!');
    });
    layerRow.append(yGroup, rotBtn, undoBtn, clearAllBtn);
    dock.appendChild(layerRow);

    // Interactive 2D Grid Canvas (-14..14)
    const gridWrap = document.createElement('div');
    gridWrap.className = 'ap-editor-grid-wrap';
    const gridCanvas = document.createElement('canvas');
    gridCanvas.className = 'ap-editor-grid-canvas';
    gridCanvas.width = 248;
    gridCanvas.height = 248;
    const metaLine = document.createElement('div');
    metaLine.className = 'ap-editor-meta-line';
    const countSpan = document.createElement('span');
    const coordSpan = document.createElement('span');
    coordSpan.textContent = 'Chuột trái: Đặt · Phải: Xóa';
    metaLine.append(countSpan, coordSpan);
    gridWrap.append(gridCanvas, metaLine);
    dock.appendChild(gridWrap);

    const gridColorMap: Record<CustomMapPieceKind, string> = {
      island: '#22c55e',
      ice: '#38bdf8',
      bridge: '#f59e0b',
      wall: '#64748b',
      jump_pad: '#a855f7',
      cannon: '#ef4444',
      anchor_pillar: '#6366f1',
      hazard_button: '#ec4899',
      spawn: '#10b981',
    };
    const gridGlyphMap: Record<CustomMapPieceKind, string> = {
      island: '■',
      ice: '❄',
      bridge: '═',
      wall: '▬',
      jump_pad: '▲',
      cannon: '●',
      anchor_pillar: '┼',
      hazard_button: '◎',
      spawn: '★',
    };

    const redrawGrid = (): void => {
      const ctx = gridCanvas.getContext('2d');
      if (!ctx) return;
      const w = gridCanvas.width;
      const h = gridCanvas.height;
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = '#1e1b2e';
      ctx.fillRect(0, 0, w, h);

      // 2m grid lines across -14..+14
      const toPx = (coord: number): number => ((coord + 14) / 28) * w;
      ctx.strokeStyle = 'rgba(255,255,255,0.12)';
      ctx.lineWidth = 1;
      for (let g = -14; g <= 14; g += 2) {
        const p = Math.round(toPx(g)) + 0.5;
        ctx.beginPath();
        ctx.moveTo(p, 0);
        ctx.lineTo(p, h);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, p);
        ctx.lineTo(w, p);
        ctx.stroke();
      }
      // Center cross
      ctx.strokeStyle = 'rgba(255,212,38,0.28)';
      ctx.beginPath();
      ctx.moveTo(w / 2, 0);
      ctx.lineTo(w / 2, h);
      ctx.moveTo(0, h / 2);
      ctx.lineTo(w, h / 2);
      ctx.stroke();

      for (const pc of draft.pieces) {
        const px = toPx(pc.x);
        const pz = toPx(pc.z);
        const size = pc.kind === 'island' || pc.kind === 'ice' ? 28 : 18;
        ctx.fillStyle = gridColorMap[pc.kind];
        ctx.globalAlpha = pc.kind === 'island' || pc.kind === 'ice' ? 0.65 : 0.92;
        ctx.fillRect(px - size / 2, pz - size / 2, size, size);
        ctx.globalAlpha = 1;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.2;
        ctx.strokeRect(px - size / 2, pz - size / 2, size, size);
        ctx.fillStyle = '#fff';
        ctx.font = 'bold 11px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(gridGlyphMap[pc.kind], px, pz);
      }

      if (hoverCoord) {
        const hx = toPx(hoverCoord.x);
        const hz = toPx(hoverCoord.z);
        ctx.strokeStyle = selectedTool === 'delete' ? '#ff4757' : '#ffd426';
        ctx.lineWidth = 2;
        ctx.strokeRect(hx - 12, hz - 12, 24, 24);
      }

      const spawns = draft.pieces.filter((p) => p.kind === 'spawn').length;
      countSpan.textContent = `Khối: ${draft.pieces.length}/48 · Spawn: ${spawns}`;
    };

    const clientToWorld = (clientX: number, clientY: number): { x: number; z: number } => {
      const rect = gridCanvas.getBoundingClientRect();
      const nx = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
      const nz = Math.max(0, Math.min(1, (clientY - rect.top) / Math.max(1, rect.height)));
      const rawX = nx * 28 - 14;
      const rawZ = nz * 28 - 14;
      const snap = (v: number): number => Math.max(-14, Math.min(14, Math.round(v * 2) / 2));
      return { x: snap(rawX), z: snap(rawZ) };
    };

    const removePieceNear = (x: number, z: number): void => {
      let bestIdx = -1;
      let bestDist = 2.1;
      for (let i = draft.pieces.length - 1; i >= 0; i -= 1) {
        const p = draft.pieces[i];
        const d = Math.hypot(p.x - x, p.z - z);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      }
      if (bestIdx >= 0) {
        const nextPieces = draft.pieces.filter((_, idx) => idx !== bestIdx);
        draft = { ...draft, pieces: nextPieces };
        syncAll();
      }
    };

    gridCanvas.addEventListener('contextmenu', (e) => e.preventDefault());
    gridCanvas.addEventListener('pointermove', (e) => {
      hoverCoord = clientToWorld(e.clientX, e.clientY);
      coordSpan.textContent = `(${hoverCoord.x}, Y=${currentY}, ${hoverCoord.z})`;
      redrawGrid();
    });
    gridCanvas.addEventListener('pointerleave', () => {
      hoverCoord = null;
      coordSpan.textContent = 'Chuột trái: Đặt · Phải: Xóa';
      redrawGrid();
    });
    gridCanvas.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      const { x, z } = clientToWorld(e.clientX, e.clientY);
      if (e.button === 2 || selectedTool === 'delete') {
        removePieceNear(x, z);
        return;
      }
      if (draft.pieces.length >= 48) {
        this.showErrorToast('Đã đạt tối đa 48 khối cho 1 đấu trường!');
        return;
      }
      const nextPiece: CustomMapPiece = {
        id: `pc-${Date.now().toString(36)}-${Math.floor(Math.random() * 999)}`,
        kind: selectedTool,
        x,
        y: currentY,
        z,
        ...(currentRotY ? { rotY: Math.round(currentRotY * 100) / 100 } : {}),
      };
      draft = sanitizeCustomMap({ ...draft, pieces: [...draft.pieces, nextPiece] });
      syncAll();
    });

    // Templates & Saved list
    const presetRow = document.createElement('div');
    presetRow.className = 'ap-editor-row';
    const presetSelect = document.createElement('select');
    presetSelect.className = 'ap-select';
    const populatePresets = (): void => {
      presetSelect.innerHTML = '';
      const grpStarter = document.createElement('optgroup');
      grpStarter.label = '✨ Mẫu Có Sẵn';
      for (const st of STARTER_CUSTOM_MAPS) {
        const opt = document.createElement('option');
        opt.value = `starter:${st.id}`;
        opt.textContent = `⭐ ${st.name}`;
        grpStarter.appendChild(opt);
      }
      presetSelect.appendChild(grpStarter);
      if (savedList.length > 0) {
        const grpSaved = document.createElement('optgroup');
        grpSaved.label = '💾 Bản Đồ Đã Lưu';
        for (const sv of savedList) {
          const opt = document.createElement('option');
          opt.value = `saved:${sv.id}`;
          opt.textContent = `🛠️ ${sv.name}`;
          grpSaved.appendChild(opt);
        }
        presetSelect.appendChild(grpSaved);
      }
      if (savedList.some((m) => m.id === draft.id)) {
        presetSelect.value = `saved:${draft.id}`;
      } else if (STARTER_CUSTOM_MAPS.some((m) => m.id === draft.id)) {
        presetSelect.value = `starter:${draft.id}`;
      }
    };
    const delSavedBtn = document.createElement('button');
    delSavedBtn.type = 'button';
    delSavedBtn.className = 'ap-btn ap-btn-red ap-btn-xs';
    delSavedBtn.textContent = '🗑️';
    const syncDeleteBtn = (): void => {
      const canDelete = savedList.some((m) => m.id === draft.id);
      delSavedBtn.disabled = !canDelete;
      delSavedBtn.title = canDelete
        ? 'Xóa bản đồ đang lưu'
        : 'Chỉ có thể xóa bản đồ bạn đã lưu';
    };
    populatePresets();
    syncDeleteBtn();
    presetSelect.addEventListener('change', () => {
      const val = presetSelect.value;
      const src = val.startsWith('starter:')
        ? STARTER_CUSTOM_MAPS.find((m) => m.id === val.slice(8))
        : savedList.find((m) => m.id === val.slice(6));
      if (src) {
        lastClearedPieces = null;
        draft = sanitizeCustomMap({
          ...src,
          id: val.startsWith('starter:') ? `custom-${Date.now().toString(36)}` : src.id,
          pieces: src.pieces.map((p) => ({ ...p })),
        });
        nameInput.value = draft.name;
        themeButtons.forEach((b, i) => b.classList.toggle('is-active', themeList[i].id === draft.theme));
        syncDeleteBtn();
        syncAll();
      }
    });

    const saveBtn = document.createElement('button');
    saveBtn.type = 'button';
    saveBtn.className = 'ap-btn ap-btn-yellow ap-btn-xs';
    saveBtn.textContent = '💾 Lưu';
    saveBtn.addEventListener('click', () => {
      if (this.callbacks.onEditorSaveMap) {
        savedList = this.callbacks.onEditorSaveMap(draft);
        populatePresets();
        syncDeleteBtn();
      }
    });

    delSavedBtn.addEventListener('click', () => {
      if (!savedList.some((m) => m.id === draft.id)) return;
      if (this.callbacks.onEditorDeleteMap) {
        savedList = this.callbacks.onEditorDeleteMap(draft.id);
        populatePresets();
        syncDeleteBtn();
      }
    });
    presetRow.append(presetSelect, saveBtn, delSavedBtn);
    dock.appendChild(presetRow);

    // FB2 Share Code row
    const codeRow = document.createElement('div');
    codeRow.className = 'ap-editor-code-row';
    const codeInput = document.createElement('input');
    codeInput.type = 'text';
    codeInput.className = 'ap-input ap-editor-code-input';
    codeInput.placeholder = 'Mã chia sẻ FB2-...';
    const copyCodeBtn = document.createElement('button');
    copyCodeBtn.type = 'button';
    copyCodeBtn.className = 'ap-btn ap-btn-blue ap-btn-xs';
    copyCodeBtn.textContent = '📋 Chép';
    copyCodeBtn.addEventListener('click', () => {
      void this.copyToClipboard(encodeCustomMapCode(draft), copyCodeBtn, '✅ Đã chép!');
    });
    const importBtn = document.createElement('button');
    importBtn.type = 'button';
    importBtn.className = 'ap-btn ap-btn-purple ap-btn-xs';
    importBtn.textContent = '📥 Nhập';
    importBtn.addEventListener('click', () => {
      const parsed = decodeCustomMapCode(codeInput.value);
      if (!parsed) {
        this.showErrorToast('Mã chia sẻ đấu trường không hợp lệ!');
        return;
      }
      draft = parsed;
      lastClearedPieces = null;
      nameInput.value = draft.name;
      themeButtons.forEach((b, i) => b.classList.toggle('is-active', themeList[i].id === draft.theme));
      syncDeleteBtn();
      syncAll();
      this.showInfoToast(`📥 Đã nhập đấu trường "${draft.name}"!`);
    });
    codeRow.append(codeInput, copyCodeBtn, importBtn);
    dock.appendChild(codeRow);

    // Play / Room actions
    const actRow = document.createElement('div');
    actRow.className = 'ap-editor-actions';
    const playCustomBtn = document.createElement('button');
    playCustomBtn.type = 'button';
    playCustomBtn.className = 'ap-btn ap-btn-green ap-btn-sm';
    playCustomBtn.textContent = '▶️ Chơi Thử Ngay';
    playCustomBtn.addEventListener('click', () => this.callbacks.onEditorPlayMap?.(draft));

    const sendRoomBtn = document.createElement('button');
    sendRoomBtn.type = 'button';
    sendRoomBtn.className = 'ap-btn ap-btn-blue ap-btn-sm';
    sendRoomBtn.textContent = '🌐 Nạp Vào Phòng';
    sendRoomBtn.disabled = !opts.hasLobby;
    sendRoomBtn.title = opts.hasLobby
      ? 'Nạp đấu trường này vào phòng chơi mạng'
      : 'Tạo hoặc làm Chủ Phòng trước để nạp vào phòng!';
    sendRoomBtn.addEventListener('click', () => this.callbacks.onEditorSendToRoom?.(draft));
    actRow.append(playCustomBtn, sendRoomBtn);
    dock.appendChild(actRow);

    const syncCodeField = (): void => {
      codeInput.value = encodeCustomMapCode(draft);
    };
    const syncAll = (): void => {
      syncCodeField();
      redrawGrid();
      this.callbacks.onEditorUpdateMap?.(draft);
    };
    syncCodeField();
    redrawGrid();

    const hint = document.createElement('div');
    hint.className = 'ap-editor-hint';
    hint.textContent =
      '🛠️ Kéo xoay 3D (ngang & dọc) · Cuộn zoom · Nhấp lưới trái để xây & chia sẻ mã FB2-!';

    wrapper.append(dock, hint);
    this.screenEl.appendChild(wrapper);
  }

  updatePlazaHUD(snapshot: GameSnapshot): void {
    if (!this.plazaHudEl || !this.plazaVotesEl || !this.plazaPromptEl) return;
    if (snapshot.hazard.map !== 'plaza') return;
    const pads = snapshot.hazard.padVotes;
    let maxCount = 0;
    for (const p of pads) {
      if (p.count > maxCount) maxCount = p.count;
    }
    const me = this.localPlayerId
      ? snapshot.fighters.find((f) => f.id === this.localPlayerId)
      : undefined;
    const nearGacha = Boolean(me && me.alive && Math.hypot(me.x, me.z - 5.5) <= 2.9);
    const plazaKey = `${pads.map((p) => `${p.map}:${p.count}`).join('|')}|${nearGacha ? 1 : 0}`;
    if (plazaKey === this.lastPlazaKey) return;
    this.lastPlazaKey = plazaKey;

    this.plazaVotesEl.innerHTML = '';
    for (const pad of pads) {
      const chip = document.createElement('span');
      chip.className = `ap-plaza-pad-chip${maxCount > 0 && pad.count === maxCount ? ' is-leading' : ''}`;
      chip.textContent = `${MAP_EMOJI[pad.map]} ${MAPS[pad.map].name}: ${pad.count}`;
      this.plazaVotesEl.appendChild(chip);
    }

    this.plazaPromptEl.classList.toggle('is-gacha-near', nearGacha);
    this.plazaPromptEl.textContent = nearGacha
      ? '🎰 Bấm E / F / J ngay để mở Máy Quà Gacha!'
      : '🏃 Đi dạo Quảng Trường 3D · Đứng lên ô sáng để chọn Map · Gần Máy Gacha (Z=5.5) bấm E/F/J!';
  }

  appendLobbyChat(message: LobbyChatMessage): void {
    this.lobbyChatMessages.push(message);
    if (this.lobbyChatMessages.length > 15) {
      this.lobbyChatMessages.shift();
    }
    if (this.screenMode === 'lobby' && this.lobbyChatFeedEl) {
      this.renderLobbyChatMessages();
    }
  }

  setTouchControlsEnabled(enabled: boolean): void {
    this.touchManualOverride = enabled;
    this.touchEnabled = enabled;
    if (this.hudTouchBtn) {
      this.hudTouchBtn.classList.toggle('is-active', enabled);
    }
    this.syncTouchOverlayVisibility();
  }

  showMatch(opts: {
    localPlayerId: string | null;
    muted: boolean;
    bgmEnabled: boolean;
    quality?: GraphicsQuality;
    snowfallEnabled?: boolean;
    isMultiplayer: boolean;
    localCoop?: boolean;
    botDifficulty?: BotDifficulty;
    cameraZoomPreset?: CameraZoomPreset;
  }): void {
    this.closeModal();
    this.clearMatchRefs();
    this.pendingLobbyRender = null;
    this.lobbyPlazaWalkActive = false;
    this.screenMode = 'match';
    this.menuMoveButtons.clear();
    this.activeMenuPreviewMove = 'idle';
    this.localPlayerId = opts.localPlayerId;
    this.isMultiplayerMatch = opts.isMultiplayer;
    this.matchLocalCoop = Boolean(opts.localCoop && !opts.isMultiplayer);
    if (this.touchManualOverride === null) {
      this.touchEnabled = this.detectTouchDefault();
    }
    this.muted = opts.muted;
    this.bgmEnabled = opts.bgmEnabled;
    if (opts.snowfallEnabled !== undefined) {
      this.snowfallEnabled = opts.snowfallEnabled;
    }
    if (opts.quality !== undefined) {
      this.quality = opts.quality;
    }
    this.photoModeActive = false;
    this.lastIntroRoundKey = '';
    if (opts.botDifficulty) {
      this.botDifficulty = normalizeBotDifficulty(opts.botDifficulty);
    }
    if (opts.cameraZoomPreset) {
      this.cameraZoomPreset = opts.cameraZoomPreset;
    }
    this.lastHazardWarning = null;
    this.lastRoundText = 'Hiệp 1';
    this.lastTimerText = '1:30';
    this.lastTimerUrgent = false;
    this.lastTeamScoreKey = '';
    this.lastPhotoFinishActive = false;
    this.lastMatchPointActive = false;
    this.lastBroadcastRoundKey = '';
    this.lastBossKey = '';
    this.lastRaceKey = '';
    this.lastReviveKey = '';
    this.lastChaosKey = '';
    this.lastCombatKey = '';
    this.lastKothKey = '';
    this.lastSpectatorActive = false;
    this.lastFogVignetteState = '';
    this.lastRoundEndKey = '';
    this.lastPerfBadgeKey = '';
    this.polaroidDataUrl = null;
    this.lastPolaroidStatus = '';
    this.lastMapVoteOptionsKey = '';
    this.lastMapVoteKey = '';
    this.mapVoteCurrentWinner = null;
    this.mapVoteCards.clear();
    this.renderedMatchEndPhase = false;
    this.soloPaused = false;
    this.fighterPillMap.clear();
    this.spectatorItemButtons.clear();

    this.screenEl.innerHTML = '';
    const wrapper = document.createElement('div');
    wrapper.className = 'ap-match-screen';
    this.matchScreenEl = wrapper;

    const fogVignette = document.createElement('div');
    fogVignette.className = 'ap-fog-vignette ap-hidden';
    this.fogVignetteEl = fogVignette;

    const cinemaFlash = document.createElement('div');
    cinemaFlash.className = 'ap-cinema-flash';
    this.cinemaFlashEl = cinemaFlash;

    const cinemaSpeedLines = document.createElement('div');
    cinemaSpeedLines.className = 'ap-cinema-speedlines';
    this.cinemaSpeedLinesEl = cinemaSpeedLines;

    wrapper.append(fogVignette, cinemaFlash, cinemaSpeedLines);

    // Top bar
    const hudTop = document.createElement('div');
    hudTop.className = 'ap-hud-top';

    const scoreStrip = document.createElement('div');
    scoreStrip.className = 'ap-score-strip';
    this.scoreStripEl = scoreStrip;

    const centerTop = document.createElement('div');
    centerTop.className = 'ap-center-top';

    const timerRow = document.createElement('div');
    timerRow.className = 'ap-center-top-row';

    const timerBar = document.createElement('div');
    timerBar.className = 'ap-match-timer-bar';
    const roundBadge = document.createElement('span');
    roundBadge.className = 'ap-round-badge';
    roundBadge.textContent = 'Hiệp 1';
    const timerValue = document.createElement('span');
    timerValue.className = 'ap-timer-value';
    timerValue.textContent = '1:30';
    timerBar.append(roundBadge, timerValue);
    this.roundBadgeEl = roundBadge;
    this.timerValueEl = timerValue;

    const teamScore = document.createElement('div');
    teamScore.className = 'ap-team-scoreboard ap-hidden';
    this.teamScoreEl = teamScore;

    const photoFinish = document.createElement('div');
    photoFinish.className = 'ap-photo-finish-badge ap-hidden';
    photoFinish.textContent = '📸 PHOTO FINISH!';
    this.photoFinishEl = photoFinish;

    timerRow.append(timerBar, teamScore, photoFinish);

    const chaosBanner = document.createElement('div');
    chaosBanner.className = 'ap-chaos-banner ap-hidden';
    this.chaosBannerEl = chaosBanner;

    const kothBar = document.createElement('div');
    kothBar.className = 'ap-koth-bar ap-hidden';
    this.kothBarEl = kothBar;

    const spectatorBanner = document.createElement('div');
    spectatorBanner.className = 'ap-spectator-banner ap-hidden';
    const specHint = document.createElement('div');
    specHint.className = 'ap-spectator-hint';
    specHint.textContent = `👀 ĐÃ BỊ LOẠI — Chọn đồ phá & nhấn ${this.formatKeyCode(this.keybinds.punch)} / Chuột trái ném:`;
    const specItemsRow = document.createElement('div');
    specItemsRow.className = 'ap-spectator-items';
    for (const item of SPECTATOR_ITEMS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `ap-pill-choice ap-spec-item-btn${item.id === this.selectedSpectatorItem ? ' is-active' : ''}`;
      btn.textContent = SPECTATOR_LABELS[item.id];
      btn.addEventListener('click', () => {
        btn.blur();
        this.syncSpectatorItem(item.id);
        this.callbacks.onSelectSpectatorItem?.(item.id);
      });
      this.spectatorItemButtons.set(item.id, btn);
      specItemsRow.appendChild(btn);
    }
    spectatorBanner.append(specHint, specItemsRow);
    this.spectatorBannerEl = spectatorBanner;

    const matchPointBadge = document.createElement('div');
    matchPointBadge.className = 'ap-matchpoint-badge ap-hidden';
    matchPointBadge.textContent = '🔥 HIỆP QUYẾT ĐỊNH!';
    this.matchPointBadgeEl = matchPointBadge;

    const bossBar = document.createElement('div');
    bossBar.className = 'ap-boss-bar ap-hidden';
    this.bossBarEl = bossBar;

    const raceBar = document.createElement('div');
    raceBar.className = 'ap-race-bar ap-hidden';
    this.raceBarEl = raceBar;

    const reviveBanner = document.createElement('div');
    reviveBanner.className = 'ap-revive-banner ap-hidden';
    this.reviveBannerEl = reviveBanner;

    const hazardBanner = document.createElement('div');
    hazardBanner.className = 'ap-hazard-banner ap-hidden';
    this.hazardBannerEl = hazardBanner;
    centerTop.append(
      timerRow,
      matchPointBadge,
      bossBar,
      raceBar,
      reviveBanner,
      chaosBanner,
      kothBar,
      spectatorBanner,
      hazardBanner
    );

    const topRight = document.createElement('div');
    topRight.className = 'ap-top-right';
    const perfBadge = document.createElement('span');
    perfBadge.className = 'ap-perf-badge';
    perfBadge.textContent = '⚡ 60 FPS';
    this.perfBadgeEl = perfBadge;
    topRight.appendChild(perfBadge);

    if (!opts.isMultiplayer) {
      const pauseBtn = document.createElement('button');
      pauseBtn.type = 'button';
      pauseBtn.className = 'ap-btn ap-btn-yellow ap-btn-sm';
      pauseBtn.textContent = '⏸️';
      pauseBtn.title = 'Tạm dừng (Esc)';
      pauseBtn.setAttribute('aria-label', 'Tạm dừng');
      pauseBtn.addEventListener('click', () => {
        pauseBtn.blur();
        this.callbacks.onTogglePause();
      });
      topRight.appendChild(pauseBtn);
    }
    this.hudQualityBtn = this.makeQualityBtn((btn) => {
      btn.blur();
      this.callbacks.onToggleQuality();
    });
    const zoomBtn = document.createElement('button');
    zoomBtn.type = 'button';
    zoomBtn.className = 'ap-btn ap-btn-sm ap-hud-zoom-btn';
    zoomBtn.title = 'Đổi tầm nhìn Gần / Vừa / Rộng (hoặc lăn chuột giữa)';
    zoomBtn.addEventListener('click', () => {
      zoomBtn.blur();
      this.callbacks.onCycleCameraZoom?.();
    });
    this.hudZoomBtn = zoomBtn;
    this.syncCameraZoomPreset(this.cameraZoomPreset);
    this.hudMuteBtn = this.makeIconBtn(this.muted ? '🔇' : '🔊', 'Tắt/Bật hiệu ứng', (btn) => {
      btn.blur();
      this.callbacks.onToggleMute();
    });
    this.hudBgmBtn = this.makeIconBtn(this.bgmEnabled ? '🎵' : '🚫', 'Tắt/Bật nhạc nền', (btn) => {
      btn.blur();
      this.callbacks.onToggleBgm();
    });
    const touchBtn = this.makeIconBtn('📱', 'Điều khiển cảm ứng ảo', (btn) => {
      btn.blur();
      this.setTouchControlsEnabled(!this.touchEnabled);
    });
    touchBtn.classList.toggle('is-active', this.touchEnabled);
    this.hudTouchBtn = touchBtn;
    const photoBtn = this.makeIconBtn('📸', 'Chế độ Chụp Ảnh (P)', (btn) => {
      btn.blur();
      this.callbacks.onTogglePhotoMode?.();
    });
    photoBtn.className = 'ap-btn ap-btn-sm ap-hud-photo-btn';
    this.hudPhotoBtn = photoBtn;
    const fsBtn = this.makeIconBtn('⛶', 'Toàn màn hình', (btn) => {
      btn.blur();
      this.callbacks.onToggleFullscreen();
    });
    const leaveBtn = document.createElement('button');
    leaveBtn.type = 'button';
    leaveBtn.className = 'ap-btn ap-btn-red ap-btn-sm';
    leaveBtn.textContent = '🚪 Thoát';
    leaveBtn.addEventListener('click', () => {
      leaveBtn.blur();
      this.callbacks.onLeaveMatch();
    });
    topRight.append(
      this.hudQualityBtn,
      zoomBtn,
      this.hudMuteBtn,
      this.hudBgmBtn,
      photoBtn,
      touchBtn,
      fsBtn,
      leaveBtn
    );

    hudTop.append(scoreStrip, centerTop, topRight);
    this.hudTopEl = hudTop;

    // Bottom Left: Combat Telemetry (Combo/Charge/Guard) + Emotes + Collapsible controls
    const bottomLeft = document.createElement('div');
    bottomLeft.className = 'ap-bottom-left';
    this.bottomLeftEl = bottomLeft;

    const combatHud = document.createElement('div');
    combatHud.className = 'ap-combat-hud ap-hidden';
    const comboPill = document.createElement('div');
    comboPill.className = 'ap-combo-pill ap-hidden';
    const chargeMeter = document.createElement('div');
    chargeMeter.className = 'ap-combat-meter is-charge ap-hidden';
    const chargeLbl = document.createElement('span');
    chargeLbl.textContent = '⚡ Tụ lực';
    const chargeTrack = document.createElement('div');
    chargeTrack.className = 'ap-combat-track';
    const chargeFill = document.createElement('div');
    chargeFill.className = 'ap-combat-fill';
    chargeTrack.appendChild(chargeFill);
    chargeMeter.append(chargeLbl, chargeTrack);

    const guardMeter = document.createElement('div');
    guardMeter.className = 'ap-combat-meter is-guard ap-hidden';
    const guardLbl = document.createElement('span');
    guardLbl.textContent = '🛡️ Khiên';
    const guardTrack = document.createElement('div');
    guardTrack.className = 'ap-combat-track';
    const guardFill = document.createElement('div');
    guardFill.className = 'ap-combat-fill';
    guardTrack.appendChild(guardFill);
    guardMeter.append(guardLbl, guardTrack);

    const exhaustMeter = document.createElement('div');
    exhaustMeter.className = 'ap-combat-meter is-stamina ap-hidden';
    const exhaustLbl = document.createElement('span');
    exhaustLbl.textContent = '🥵 Hụt hơi!';
    const exhaustTrack = document.createElement('div');
    exhaustTrack.className = 'ap-combat-track';
    const exhaustFill = document.createElement('div');
    exhaustFill.className = 'ap-combat-fill';
    exhaustTrack.appendChild(exhaustFill);
    exhaustMeter.append(exhaustLbl, exhaustTrack);

    const chillMeter = document.createElement('div');
    chillMeter.className = 'ap-combat-meter is-chill ap-hidden';
    const chillLbl = document.createElement('span');
    chillLbl.textContent = '❄️ Thân nhiệt';
    const chillTrack = document.createElement('div');
    chillTrack.className = 'ap-combat-track';
    const chillFill = document.createElement('div');
    chillFill.className = 'ap-combat-fill';
    chillTrack.appendChild(chillFill);
    chillMeter.append(chillLbl, chillTrack);

    const ultMeter = document.createElement('div');
    ultMeter.className = 'ap-combat-meter is-ult ap-hidden';
    const ultLbl = document.createElement('span');
    ultLbl.textContent = `⚡ ULT [${this.formatKeyCode(this.keybinds.ult)}]`;
    const ultTrack = document.createElement('div');
    ultTrack.className = 'ap-combat-track';
    const ultFill = document.createElement('div');
    ultFill.className = 'ap-combat-fill';
    ultTrack.appendChild(ultFill);
    ultMeter.append(ultLbl, ultTrack);

    combatHud.append(comboPill, ultMeter, chargeMeter, guardMeter, exhaustMeter, chillMeter);
    this.combatHudEl = combatHud;
    this.comboPillEl = comboPill;
    this.ultMeterEl = ultMeter;
    this.ultLblEl = ultLbl;
    this.ultFillEl = ultFill;
    this.chargeMeterEl = chargeMeter;
    this.chargeFillEl = chargeFill;
    this.guardMeterEl = guardMeter;
    this.guardFillEl = guardFill;
    this.exhaustMeterEl = exhaustMeter;
    this.exhaustLblEl = exhaustLbl;
    this.exhaustFillEl = exhaustFill;
    this.chillMeterEl = chillMeter;
    this.chillFillEl = chillFill;

    const emoteBar = document.createElement('div');
    emoteBar.className = 'ap-emote-bar';
    const emotes: Array<{ type: EmoteType; label: string }> = [
      { type: 'wave', label: '1 👋' },
      { type: 'dance', label: '2 😂' },
      { type: 'angry', label: '3 💢' },
      { type: 'help', label: '4 🆘' },
    ];
    for (const em of emotes) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'ap-btn ap-btn-yellow ap-btn-sm';
      b.textContent = em.label;
      b.title = CALLOUT_BUBBLES[em.type].text;
      b.addEventListener('click', () => {
        b.blur();
        this.callbacks.onEmote(em.type);
      });
      emoteBar.appendChild(b);
    }

    const controlsPill = document.createElement('div');
    controlsPill.className = 'ap-controls-pill';

    const toggleBtn = document.createElement('button');
    toggleBtn.type = 'button';
    toggleBtn.className = 'ap-controls-toggle';
    toggleBtn.textContent = this.controlsCollapsed ? '🎮 Phím ?' : '🎮 Ẩn phím';
    this.controlsToggleBtn = toggleBtn;

    const controlsText = document.createElement('span');
    controlsText.innerHTML = this.buildMatchControlsHtml();
    if (this.controlsCollapsed) {
      controlsText.classList.add('ap-hidden');
    }
    this.controlsTextEl = controlsText;

    toggleBtn.addEventListener('click', () => {
      toggleBtn.blur();
      this.controlsCollapsed = !this.controlsCollapsed;
      if (this.controlsTextEl) {
        this.controlsTextEl.classList.toggle('ap-hidden', this.controlsCollapsed);
      }
      if (this.controlsToggleBtn) {
        this.controlsToggleBtn.textContent = this.controlsCollapsed ? '🎮 Phím ?' : '🎮 Ẩn phím';
      }
    });

    controlsPill.append(toggleBtn, controlsText);
    bottomLeft.append(combatHud, emoteBar, controlsPill);

    // Kill-feed stack
    const feedStack = document.createElement('div');
    feedStack.className = 'ap-feed-stack';
    this.feedStackEl = feedStack;

    // Round end overlay
    const roundEnd = document.createElement('div');
    roundEnd.className = 'ap-card ap-round-end-banner ap-hidden';
    this.roundEndEl = roundEnd;

    // Match end overlay
    const matchEnd = document.createElement('div');
    matchEnd.className = 'ap-card ap-match-end-card ap-hidden';
    this.matchEndEl = matchEnd;

    // Alive Podium Emote Bar + Live Polaroid Countdown Badge
    const podiumCountdown = document.createElement('div');
    podiumCountdown.className = 'ap-podium-countdown-badge ap-hidden';
    this.podiumCountdownBadgeEl = podiumCountdown;

    const podiumEmoteBar = document.createElement('div');
    podiumEmoteBar.className = 'ap-podium-emote-bar ap-hidden';
    const podiumEmoteDefs: Array<{ emote: PodiumEmote; key: string; label: string }> = [
      { emote: 'wave', key: '1', label: '👋 Vẫy' },
      { emote: 'laugh', key: '2', label: '😂 Cười' },
      { emote: 'flex', key: '3', label: '💪 Gồng' },
      { emote: 'taunt', key: '4', label: '😜 Trêu' },
      { emote: 'jump', key: 'Space', label: '🦘 Nhảy' },
    ];
    for (const def of podiumEmoteDefs) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ap-btn ap-btn-yellow ap-btn-sm ap-podium-emote-btn';
      btn.innerHTML = `<span class="ap-kbd">${def.key}</span> ${def.label}`;
      btn.addEventListener('click', () => {
        btn.blur();
        this.callbacks.onPodiumEmote?.(def.emote);
      });
      podiumEmoteBar.appendChild(btn);
    }
    this.podiumEmoteBarEl = podiumEmoteBar;

    // Touch Controls Overlay (Left Joystick + Right Arcade Buttons)
    const touchOverlay = this.buildTouchControlsOverlay();
    this.touchOverlayEl = touchOverlay;

    const replayBanner = document.createElement('div');
    replayBanner.className = 'ap-replay-banner ap-hidden';
    const replayText = document.createElement('span');
    replayText.className = 'ap-replay-text';
    replayText.textContent = '🎬 PHA HAY NHẤT TRẬN · 0.45x';
    const skipReplayBtn = document.createElement('button');
    skipReplayBtn.type = 'button';
    skipReplayBtn.className = 'ap-btn ap-btn-yellow ap-btn-xs';
    skipReplayBtn.textContent = 'Bỏ qua ▶';
    skipReplayBtn.addEventListener('click', () => {
      skipReplayBtn.blur();
      this.callbacks.onSkipReplay?.();
    });
    replayBanner.append(replayText, skipReplayBtn);
    this.replayBannerEl = replayBanner;
    this.replayTextEl = replayText;

    const broadcastCard = document.createElement('div');
    broadcastCard.className = 'ap-broadcast-card ap-hidden';
    this.broadcastCardEl = broadcastCard;

    const matchIntroBanner = document.createElement('div');
    matchIntroBanner.className = 'ap-match-intro-banner ap-hidden';
    this.matchIntroEl = matchIntroBanner;

    const photoBar = this.buildPhotoModeBar();
    this.photoBarEl = photoBar;

    let controlHintEl: HTMLElement | null = null;
    const hintSeen = this.readStorageFlag('ap_hint_seen');
    if (!hintSeen) {
      controlHintEl = document.createElement('div');
      controlHintEl.className = 'ap-control-hint';
      const hintBody = document.createElement('span');
      hintBody.innerHTML = this.buildFirstHintHtml();
      const hintClose = document.createElement('button');
      hintClose.type = 'button';
      hintClose.className = 'ap-control-hint-close';
      hintClose.textContent = '✕';
      hintClose.title = 'Ẩn gợi ý';
      const dismissHint = (): void => {
        this.writeStorageFlag('ap_hint_seen', '1');
        if (this.controlHintTimerId !== null) {
          window.clearTimeout(this.controlHintTimerId);
          this.controlHintTimerId = null;
        }
        controlHintEl?.remove();
        if (this.controlHintEl === controlHintEl) {
          this.controlHintEl = null;
        }
      };
      hintClose.addEventListener('click', dismissHint);
      controlHintEl.append(hintBody, hintClose);
      this.controlHintEl = controlHintEl;
      this.controlHintTimerId = window.setTimeout(dismissHint, 15000);
    } else {
      this.controlHintEl = null;
    }

    const dojoPalette = this.buildDojoPalette();
    this.dojoPaletteEl = dojoPalette;
    this.dojoVisibleForMode = false;

    const plazaHud = this.buildPlazaHud();
    plazaHud.classList.add('ap-hidden');

    wrapper.append(
      hudTop,
      bottomLeft,
      feedStack,
      touchOverlay,
      dojoPalette,
      plazaHud,
      replayBanner,
      broadcastCard,
      matchIntroBanner,
      photoBar,
      roundEnd,
      podiumCountdown,
      podiumEmoteBar,
      matchEnd
    );
    if (controlHintEl) {
      wrapper.appendChild(controlHintEl);
    }

    if (!opts.isMultiplayer) {
      const pauseOverlay = this.buildSoloPauseOverlay();
      this.pauseOverlayEl = pauseOverlay;
      wrapper.appendChild(pauseOverlay);
    } else {
      this.pauseOverlayEl = null;
      this.pauseDiffGroupEl = null;
    }

    this.screenEl.appendChild(wrapper);
    this.syncTouchOverlayVisibility();
  }

  syncCameraZoomPreset(preset: CameraZoomPreset): void {
    this.cameraZoomPreset = preset;
    if (!this.hudZoomBtn) return;
    const label = preset === 'close' ? 'Gần' : preset === 'medium' ? 'Vừa' : 'Rộng';
    this.hudZoomBtn.textContent = `🔍 ${label}`;
  }

  triggerCinemaOverlayCue(
    kind: CinemaCueKind,
    intensity: number,
    quality: GraphicsQuality
  ): void {
    if (this.screenMode !== 'match' || quality === 'smooth') return;
    const flash = this.cinemaFlashEl;
    const lines = this.cinemaSpeedLinesEl;
    if (!flash || !lines) return;

    const palette: Record<CinemaCueKind, { tint: string; showLines: boolean; durationMs: number }> = {
      impact: { tint: 'rgba(255, 224, 130, 0.20)', showLines: false, durationMs: 170 },
      charge: { tint: 'rgba(255, 190, 56, 0.28)', showLines: true, durationMs: 240 },
      songPhi: { tint: 'rgba(56, 232, 255, 0.26)', showLines: true, durationMs: 250 },
      guardBreak: { tint: 'rgba(255, 76, 98, 0.34)', showLines: true, durationMs: 300 },
      reflect: { tint: 'rgba(56, 232, 255, 0.32)', showLines: true, durationMs: 260 },
      ko: { tint: 'rgba(255, 212, 38, 0.30)', showLines: true, durationMs: 320 },
    };
    const cfg = palette[kind] ?? palette.impact;
    const qualityScale = quality === 'high' ? 1.0 : 0.48;
    const clampedIntensity = Math.min(1.4, Math.max(0.55, intensity)) * qualityScale;

    flash.style.setProperty('--cinema-tint', cfg.tint);
    flash.style.setProperty('--cinema-opacity', `${Math.min(0.85, clampedIntensity * 0.72).toFixed(2)}`);
    flash.classList.remove('is-pulsing');
    void flash.offsetWidth;
    flash.classList.add('is-pulsing');

    if (cfg.showLines) {
      lines.style.setProperty('--cinema-lines-opacity', `${Math.min(0.75, clampedIntensity * 0.65).toFixed(2)}`);
      lines.classList.remove('is-pulsing');
      void lines.offsetWidth;
      lines.classList.add('is-pulsing');
    }

    if (this.cinemaOverlayTimerId !== null) {
      window.clearTimeout(this.cinemaOverlayTimerId);
    }
    this.cinemaOverlayTimerId = window.setTimeout(() => {
      this.cinemaOverlayTimerId = null;
      flash.classList.remove('is-pulsing');
      lines.classList.remove('is-pulsing');
    }, cfg.durationMs);
  }

  showSoloPause(visible: boolean, difficulty?: BotDifficulty): void {
    this.soloPaused = visible;
    if (difficulty) {
      this.botDifficulty = normalizeBotDifficulty(difficulty);
    }
    if (this.pauseDiffGroupEl) {
      const buttons = this.pauseDiffGroupEl.querySelectorAll('button');
      buttons.forEach((btn, idx) => {
        const diffId = BOT_DIFFICULTY_IDS[idx];
        btn.classList.toggle('is-active', diffId === this.botDifficulty);
      });
    }
    if (this.pauseOverlayEl) {
      this.pauseOverlayEl.classList.toggle('ap-hidden', !visible);
    }
    this.syncTouchOverlayVisibility();
  }

  updateMatchHUD(snapshot: GameSnapshot, soloSummary?: SoloMatchSummary | null): void {
    if (this.screenMode !== 'match') return;

    // Single pass over snapshot.fighters: sync score strip pills + collect localFighter, match-point, & downed refs
    let localFighter: FighterSnapshot | undefined;
    let anyMatchPointFighter = false;
    let selfDowned: FighterSnapshot | undefined;
    let allyDowned: FighterSnapshot | undefined;
    const matchPointThreshold = snapshot.targetScore - 1;

    if (this.scoreStripEl) {
      const manyPlayers = snapshot.fighters.length > 6;
      if (manyPlayers !== this.lastManyPlayers) {
        this.lastManyPlayers = manyPlayers;
        this.scoreStripEl.classList.toggle('is-many-players', manyPlayers);
      }
      this.hudSeenFighterIds.clear();
      for (const fighter of snapshot.fighters) {
        this.hudSeenFighterIds.add(fighter.id);
        if (this.localPlayerId && fighter.id === this.localPlayerId) {
          localFighter = fighter;
        }
        if (fighter.score >= matchPointThreshold) {
          anyMatchPointFighter = true;
        }
        if (fighter.alive && (fighter.action === 'downed' || (fighter.downedTimer ?? 0) > 0)) {
          if (fighter.id === this.localPlayerId) {
            selfDowned = fighter;
          } else if (!allyDowned) {
            allyDowned = fighter;
          }
        }
        let pill = this.fighterPillMap.get(fighter.id);
        if (!pill) {
          pill = this.createFighterPill(fighter);
          this.fighterPillMap.set(fighter.id, pill);
          this.scoreStripEl.appendChild(pill);
        }
        this.syncFighterPill(pill, fighter, snapshot.targetScore);
      }
      for (const [id, pill] of this.fighterPillMap.entries()) {
        if (!this.hudSeenFighterIds.has(id)) {
          pill.remove();
          this.fighterPillMap.delete(id);
        }
      }
    } else {
      for (const fighter of snapshot.fighters) {
        if (this.localPlayerId && fighter.id === this.localPlayerId) {
          localFighter = fighter;
        }
        if (fighter.score >= matchPointThreshold) {
          anyMatchPointFighter = true;
        }
        if (fighter.alive && (fighter.action === 'downed' || (fighter.downedTimer ?? 0) > 0)) {
          if (fighter.id === this.localPlayerId) {
            selfDowned = fighter;
          } else if (!allyDowned) {
            allyDowned = fighter;
          }
        }
      }
    }

    // 2. Round & Timer (dirty-checked for zero DOM churn)
    if (this.roundBadgeEl) {
      const roundText =
        snapshot.gameMode === 'party_cup' && snapshot.cupRoundMode
          ? `🏆 Hiệp ${snapshot.round} · ${GAME_MODES[snapshot.cupRoundMode].name}`
          : `Hiệp ${snapshot.round}`;
      if (roundText !== this.lastRoundText) {
        this.lastRoundText = roundText;
        this.roundBadgeEl.textContent = roundText;
      }
    }
    if (this.timerValueEl) {
      const secs = Math.max(0, Math.ceil(snapshot.roundTimer));
      const m = Math.floor(secs / 60);
      const s = secs % 60;
      const timerText = `${m}:${String(s).padStart(2, '0')}`;
      if (timerText !== this.lastTimerText) {
        this.lastTimerText = timerText;
        this.timerValueEl.textContent = timerText;
      }
      const urgent = secs <= 15 && snapshot.phase === 'playing';
      if (urgent !== this.lastTimerUrgent) {
        this.lastTimerUrgent = urgent;
        this.timerValueEl.classList.toggle('is-urgent', urgent);
      }
    }

    // 2b. Team Scoreboard, Photo Finish, KOTH Progress & Spectator Sabotage Bar
    const activeMode =
      snapshot.gameMode === 'party_cup' && snapshot.cupRoundMode
        ? snapshot.cupRoundMode
        : snapshot.gameMode;
    const isTeamMode =
      activeMode === 'teams' ||
      activeMode === 'soccer' ||
      activeMode === 'candy_heist' ||
      activeMode === 'hockey';
    if (this.teamScoreEl) {
      if (isTeamMode && snapshot.teamScores) {
        const red = snapshot.teamScores.red;
        const blue = snapshot.teamScores.blue;
        const modeIcon =
          activeMode === 'candy_heist'
            ? '🍬 '
            : activeMode === 'hockey'
              ? '🏒 '
              : activeMode === 'soccer'
                ? '⚽ '
                : '';
        const key = `${modeIcon}|${red}|${blue}`;
        if (key !== this.lastTeamScoreKey) {
          this.lastTeamScoreKey = key;
          this.teamScoreEl.innerHTML = `${modeIcon ? `<span class="ap-team-mode-icon">${modeIcon}</span>` : ''}<span class="is-red">🔴 ĐỎ ${red}</span><span class="ap-team-vs">-</span><span class="is-blue">${blue} XANH 🔵</span>`;
          this.teamScoreEl.classList.remove('ap-hidden');
        }
      } else if (this.lastTeamScoreKey !== '') {
        this.lastTeamScoreKey = '';
        this.teamScoreEl.classList.add('ap-hidden');
      }
    }

    const photoActive = (snapshot.slowMoTimer ?? 0) > 0.05;
    if (this.photoFinishEl && photoActive !== this.lastPhotoFinishActive) {
      this.lastPhotoFinishActive = photoActive;
      this.photoFinishEl.classList.toggle('ap-hidden', !photoActive);
    }

    const hasMatchPoint =
      snapshot.phase === 'playing' &&
      !snapshot.isReplay &&
      snapshot.gameMode !== 'dojo' &&
      snapshot.targetScore > 1 &&
      (isTeamMode && snapshot.teamScores
        ? snapshot.teamScores.red >= snapshot.targetScore - 1 ||
          snapshot.teamScores.blue >= snapshot.targetScore - 1
        : anyMatchPointFighter);
    if (this.matchPointBadgeEl && hasMatchPoint !== this.lastMatchPointActive) {
      this.lastMatchPointActive = hasMatchPoint;
      this.matchPointBadgeEl.classList.toggle('ap-hidden', !hasMatchPoint);
    }

    if (this.broadcastCardEl) {
      if (snapshot.phase === 'playing' && !snapshot.isReplay) {
        const bKey = `${snapshot.map}|${snapshot.round}`;
        if (bKey !== this.lastBroadcastRoundKey) {
          this.lastBroadcastRoundKey = bKey;
          this.triggerBroadcastCard(snapshot.round, snapshot.map);
        }
        if (
          this.matchIntroEl &&
          !snapshot.isPlaza &&
          snapshot.map !== 'plaza' &&
          bKey !== this.lastIntroRoundKey
        ) {
          this.lastIntroRoundKey = bKey;
          this.triggerMatchIntroBanner(snapshot);
        }
      } else if (snapshot.phase === 'round_end' || snapshot.phase === 'match_end') {
        if (this.broadcastTimerId !== null) {
          window.clearTimeout(this.broadcastTimerId);
          this.broadcastTimerId = null;
        }
        this.broadcastCardEl.classList.add('ap-hidden');
        this.broadcastCardEl.classList.remove('is-active');
        if (this.matchIntroTimerId !== null) {
          window.clearTimeout(this.matchIntroTimerId);
          this.matchIntroTimerId = null;
        }
        this.matchIntroEl?.classList.add('ap-hidden');
        this.matchIntroEl?.classList.remove('is-active');
      }
    }

    if (this.bossBarEl) {
      const boss = snapshot.boss ?? null;
      if (boss && snapshot.phase === 'playing') {
        const hp = Math.max(0, Math.round(boss.hp));
        const maxHp = Math.max(1, Math.round(boss.maxHp));
        const pct = Math.min(100, Math.max(0, Math.round((hp / maxHp) * 100)));
        const meta = BOSSES[boss.id];
        const stunned = boss.action === 'stunned' || boss.stunnedTimer > 0;
        const bossKey = `${boss.id}|${hp}|${maxHp}|${boss.phase}|${stunned ? 1 : 0}`;
        if (bossKey !== this.lastBossKey) {
          this.lastBossKey = bossKey;
          this.bossBarEl.classList.toggle('is-stunned', stunned);
          this.bossBarEl.innerHTML = `
            <div class="ap-boss-head">
              <span>${meta?.emoji ?? '🦖'} ${this.escapeHtml(boss.name)}</span>
              <span class="ap-boss-meta">
                <span class="ap-boss-phase-pip${boss.phase >= 1 ? ' is-active' : ''}">P1</span>
                <span class="ap-boss-phase-pip${boss.phase >= 2 ? ' is-active' : ''}">P2</span>
                <span class="ap-boss-phase-pip${boss.phase >= 3 ? ' is-active' : ''}">P3</span>
                <span>${stunned ? '⚡ CHOÁNG!' : `${hp}/${maxHp}`}</span>
              </span>
            </div>
            <div class="ap-boss-track"><div class="ap-boss-fill" style="width:${pct}%"></div></div>
          `;
          this.bossBarEl.classList.remove('ap-hidden');
        }
      } else if (this.lastBossKey !== '') {
        this.lastBossKey = '';
        this.bossBarEl.classList.add('ap-hidden');
      }
    }

    if (this.raceBarEl) {
      if (activeMode === 'obstacle_race' && snapshot.phase === 'playing') {
        const localRacer = localFighter ?? snapshot.fighters[0];
        const pct = Math.min(100, Math.max(0, Math.round(localRacer?.raceProgress ?? 0)));
        let lead = snapshot.fighters[0];
        for (const f of snapshot.fighters) {
          if ((f.raceProgress ?? 0) > (lead?.raceProgress ?? 0)) lead = f;
        }
        const leadPct = Math.min(100, Math.max(0, Math.round(lead?.raceProgress ?? 0)));
        const raceKey = `${pct}|${lead?.id ?? ''}|${leadPct}`;
        if (raceKey !== this.lastRaceKey) {
          this.lastRaceKey = raceKey;
          this.raceBarEl.innerHTML = `
            <div class="ap-race-head">
              <span>🏃 Về đích: ${pct}%</span>
              <span>${lead ? `👑 ${this.escapeHtml(lead.name)} ${leadPct}%` : ''}</span>
            </div>
            <div class="ap-race-track"><div class="ap-race-fill" style="width:${pct}%"></div></div>
          `;
          this.raceBarEl.classList.remove('ap-hidden');
        }
      } else if (this.lastRaceKey !== '') {
        this.lastRaceKey = '';
        this.raceBarEl.classList.add('ap-hidden');
      }
    }

    if (this.reviveBannerEl) {
      if (snapshot.phase === 'playing') {
        const grabKeyLabel = this.formatKeyCode(this.keybinds.grab);
        const reviveHintKey =
          this.controlPreset === 'office'
            ? `${grabKeyLabel} / Chuột phải`
            : grabKeyLabel === 'E'
              ? 'E'
              : `${grabKeyLabel} / E`;
        if (selfDowned) {
          const secs = Math.max(1, Math.ceil(selfDowned.downedTimer ?? 0));
          const revPct = Math.round((selfDowned.reviveProgress ?? 0) * 100);
          const rk = `self|${secs}|${revPct}|${reviveHintKey}`;
          if (rk !== this.lastReviveKey) {
            this.lastReviveKey = rk;
            this.reviveBannerEl.textContent =
              revPct > 0
                ? `💚 Đang được đồng đội cứu (${revPct}%)!`
                : `🆘 BẠN ĐANG GỤC NGÃ — Chờ đồng đội giữ ${reviveHintKey} cứu (${secs}s)!`;
            this.reviveBannerEl.classList.remove('ap-hidden');
          }
        } else if (allyDowned && localFighter?.alive) {
          const secs = Math.max(1, Math.ceil(allyDowned.downedTimer ?? 0));
          const revPct = Math.round((allyDowned.reviveProgress ?? 0) * 100);
          const rk = `ally|${allyDowned.id}|${secs}|${revPct}|${reviveHintKey}`;
          if (rk !== this.lastReviveKey) {
            this.lastReviveKey = rk;
            this.reviveBannerEl.textContent =
              revPct > 0
                ? `💚 Đang hồi sinh ${allyDowned.name} (${revPct}%)!`
                : `💚 Giữ ${reviveHintKey} cứu ${allyDowned.name}! (${secs}s)`;
            this.reviveBannerEl.classList.remove('ap-hidden');
          }
        } else if (this.lastReviveKey !== '') {
          this.lastReviveKey = '';
          this.reviveBannerEl.classList.add('ap-hidden');
        }
      } else if (this.lastReviveKey !== '') {
        this.lastReviveKey = '';
        this.reviveBannerEl.classList.add('ap-hidden');
      }
    }

    if (this.plazaHudEl) {
      const showPlaza = snapshot.map === 'plaza' || Boolean(snapshot.isPlaza);
      this.plazaHudEl.classList.toggle('ap-hidden', !showPlaza);
      if (showPlaza) {
        this.updatePlazaHUD(snapshot);
      }
    }

    if (this.chaosBannerEl) {
      const mut = snapshot.activeMutator ?? null;
      if (mut && mut.timeLeft > 0 && snapshot.phase === 'playing') {
        const meta = CHAOS_MUTATORS[mut.id];
        const secsLeft = Math.max(1, Math.ceil(mut.timeLeft));
        const pct = Math.min(100, Math.max(0, Math.round((mut.timeLeft / Math.max(1, mut.duration)) * 100)));
        const chaosKey = `${mut.id}|${secsLeft}|${pct}`;
        if (chaosKey !== this.lastChaosKey) {
          this.lastChaosKey = chaosKey;
          this.chaosBannerEl.innerHTML = `
            <div class="ap-chaos-head">
              <span>${meta.icon} ${this.escapeHtml(meta.name)}</span>
              <span>${secsLeft}s</span>
            </div>
            <div class="ap-chaos-track"><div class="ap-chaos-fill" style="width:${pct}%"></div></div>
          `;
          this.chaosBannerEl.classList.remove('ap-hidden');
        }
      } else if (this.lastChaosKey !== '') {
        this.lastChaosKey = '';
        this.chaosBannerEl.classList.add('ap-hidden');
      }
    }

    if (this.kothBarEl) {
      if (activeMode === 'koth' && snapshot.koth && snapshot.phase === 'playing') {
        const koth = snapshot.koth;
        let topKey = '';
        let topPct = 0;
        for (const [k, v] of Object.entries(koth.progressByKey)) {
          if (v > topPct) {
            topPct = v;
            topKey = k;
          }
        }
        const pct = Math.min(100, Math.max(0, Math.round(topPct)));
        const holderLabel = koth.contested
          ? '⚔️ Tranh chấp!'
          : koth.ownerTeam === 'red'
            ? '🔴 Phe Đỏ giữ đỉnh'
            : koth.ownerTeam === 'blue'
              ? '🔵 Phe Xanh giữ đỉnh'
              : koth.ownerId
                ? `👑 ${snapshot.fighters.find((f) => f.id === koth.ownerId)?.name ?? 'Thú bông'}`
                : '🏰 Chiếm vùng Vương Miện';
        const leaderName =
          topKey === 'red'
            ? 'Đỏ'
            : topKey === 'blue'
              ? 'Xanh'
              : snapshot.fighters.find((f) => f.id === topKey)?.name ?? '';
        const kothKey = `${holderLabel}|${leaderName}|${pct}|${koth.ownerTeam ?? ''}|${koth.contested ? 1 : 0}`;
        if (kothKey !== this.lastKothKey) {
          this.lastKothKey = kothKey;
          const barClass =
            koth.ownerTeam === 'red' || topKey === 'red'
              ? 'is-red'
              : koth.ownerTeam === 'blue' || topKey === 'blue'
                ? 'is-blue'
                : '';
          this.kothBarEl.innerHTML = `
            <div class="ap-koth-head">
              <span>${this.escapeHtml(holderLabel)}</span>
              <span>${leaderName ? `${this.escapeHtml(leaderName)} ` : ''}${pct}%</span>
            </div>
            <div class="ap-koth-track"><div class="ap-koth-fill ${barClass}" style="width:${pct}%"></div></div>
          `;
          this.kothBarEl.classList.remove('ap-hidden');
        }
      } else if (this.lastKothKey !== '') {
        this.lastKothKey = '';
        this.kothBarEl.classList.add('ap-hidden');
      }
    }

    const isQueueSpectator = Boolean(
      !localFighter && this.isMultiplayerMatch && snapshot.phase === 'playing'
    );
    const isSpectator = Boolean(
      ((localFighter && !localFighter.alive) || isQueueSpectator) &&
        snapshot.phase === 'playing'
    );
    if (isSpectator !== this.lastSpectatorActive) {
      this.lastSpectatorActive = isSpectator;
      if (this.spectatorBannerEl) {
        this.spectatorBannerEl.classList.toggle('ap-hidden', !isSpectator);
      }
      this.syncSpectatorPunchIcon();
    }

    const showDojoPalette = snapshot.gameMode === 'dojo' && snapshot.phase === 'playing';
    if (showDojoPalette !== this.dojoVisibleForMode) {
      this.dojoVisibleForMode = showDojoPalette;
      if (this.dojoPaletteEl) {
        this.dojoPaletteEl.classList.toggle('ap-hidden', !showDojoPalette);
      }
    }

    // 2c. Deadly Green Poison Fog vignette + proximity alert
    let fogWarn: string | null = null;
    const fogRadius = snapshot.phase === 'playing' ? snapshot.fogRadius ?? null : null;
    if (fogRadius !== null) {
      const centerX = snapshot.koth?.x ?? 0;
      const centerZ = snapshot.koth?.z ?? 0;
      const dist = localFighter
        ? Math.hypot(localFighter.x - centerX, localFighter.z - centerZ)
        : 0;
      const inFog = Boolean(localFighter?.alive && dist > fogRadius);
      const nearFog = Boolean(localFighter?.alive && !inFog && dist >= fogRadius - 1.7);
      const fogState = inFog ? 'danger' : nearFog ? 'near' : 'active';
      if (fogState !== this.lastFogVignetteState) {
        this.lastFogVignetteState = fogState;
        if (this.fogVignetteEl) {
          this.fogVignetteEl.classList.remove('ap-hidden', 'is-near', 'is-danger');
          if (fogState === 'danger') {
            this.fogVignetteEl.classList.add('is-danger');
          } else if (fogState === 'near') {
            this.fogVignetteEl.classList.add('is-near');
          }
        }
      }
      if (inFog) {
        fogWarn = '☠️ BẠN ĐANG TRONG KHÍ ĐỘC — Mau chạy vào giữa!';
      } else if (nearFog) {
        fogWarn = '☠️ Khí Độc đang khép lại — Di chuyển vào tâm!';
      }
    } else if (this.lastFogVignetteState !== '') {
      this.lastFogVignetteState = '';
      if (this.fogVignetteEl) {
        this.fogVignetteEl.classList.add('ap-hidden');
        this.fogVignetteEl.classList.remove('is-near', 'is-danger');
      }
    }

    if (this.combatHudEl) {
      const combo = localFighter && localFighter.alive ? localFighter.comboCount ?? 0 : 0;
      const chargeRatio =
        localFighter && localFighter.alive
          ? Math.min(1, Math.max(0, localFighter.chargeRatio ?? 0))
          : 0;
      const showCharge =
        Boolean(localFighter?.alive) &&
        (localFighter?.action === 'charge' || chargeRatio > 0.05);
      const guardHp = localFighter ? Math.min(100, Math.max(0, localFighter.guardHp ?? 100)) : 100;
      const showGuard =
        Boolean(localFighter?.alive) &&
        snapshot.phase === 'playing' &&
        (Boolean(localFighter?.guarding) || guardHp < 99.5);
      const isExhausted = Boolean(
        localFighter?.alive && (localFighter.exhausted || localFighter.action === 'exhausted')
      );
      const staminaPct = localFighter
        ? Math.min(100, Math.max(0, Math.round((localFighter.stamina / Math.max(1, localFighter.maxStamina)) * 100)))
        : 100;
      const showExhaust =
        Boolean(localFighter?.alive) &&
        snapshot.phase === 'playing' &&
        (isExhausted || staminaPct < 45);
      const chillPct = localFighter
        ? Math.min(100, Math.max(0, Math.round((localFighter.chillProgress ?? 0) * 100)))
        : 0;
      const showChill =
        Boolean(localFighter?.alive) &&
        snapshot.phase === 'playing' &&
        (Boolean(localFighter?.swimming) || chillPct >= 2);
      const ultsEnabled = snapshot.customRules?.enableUltimates !== false;
      const ultCharge = Math.min(100, Math.max(0, Math.round(localFighter?.ultCharge ?? 0)));
      const ultActive =
        Boolean(localFighter?.alive) &&
        (localFighter?.action === 'ultimate' || (localFighter?.ultActiveTimer ?? 0) > 0);
      const showUlt =
        Boolean(localFighter?.alive) &&
        snapshot.phase === 'playing' &&
        !snapshot.isPlaza &&
        snapshot.map !== 'plaza' &&
        ultsEnabled;
      const ultReady = showUlt && (ultCharge >= 100 || ultActive);
      if (this.touchUltBtn && ultReady !== this.lastUltTouchReady) {
        this.lastUltTouchReady = ultReady;
        this.touchUltBtn.classList.toggle('is-ready', ultReady);
      }
      const ultKeyLabel = this.formatKeyCode(this.keybinds.ult);
      const showAny =
        snapshot.phase === 'playing' &&
        (combo >= 2 || showUlt || showCharge || showGuard || showExhaust || showChill);
      const combatKey = `${showAny ? 1 : 0}|${combo}|${showUlt ? `${ultCharge}:${ultActive ? 1 : 0}:${ultKeyLabel}` : -1}|${showCharge ? Math.round(chargeRatio * 100) : -1}|${showGuard ? Math.round(guardHp) : -1}|${showExhaust ? (isExhausted ? 1 : 0) : -1}:${staminaPct}|${showChill ? chillPct : -1}`;
      if (combatKey !== this.lastCombatKey) {
        this.lastCombatKey = combatKey;
        this.combatHudEl.classList.toggle('ap-hidden', !showAny);
        if (this.comboPillEl) {
          this.comboPillEl.classList.toggle('ap-hidden', combo < 2);
          if (combo >= 2) {
            this.comboPillEl.textContent = `🔥 COMBO x${combo}`;
          }
        }
        if (this.ultMeterEl && this.ultLblEl && this.ultFillEl) {
          this.ultMeterEl.classList.toggle('ap-hidden', !showUlt);
          this.ultMeterEl.classList.toggle('is-ready', ultReady);
          if (showUlt) {
            const uEmoji = localFighter ? ULTIMATES[normalizeAnimalId(localFighter.animal)].emoji : '⚡';
            this.ultLblEl.textContent = ultActive
              ? `${uEmoji} ĐANG BÙNG NỔ!`
              : ultCharge >= 100
                ? `⚡ ULT SẴN SÀNG [${ultKeyLabel}]!`
                : `⚡ ULT ${ultCharge}% [${ultKeyLabel}]`;
            this.ultFillEl.style.width = `${ultActive ? 100 : ultCharge}%`;
          }
        }
        if (this.chargeMeterEl && this.chargeFillEl) {
          this.chargeMeterEl.classList.toggle('ap-hidden', !showCharge);
          if (showCharge) {
            this.chargeFillEl.style.width = `${Math.round(chargeRatio * 100)}%`;
          }
        }
        if (this.guardMeterEl && this.guardFillEl) {
          this.guardMeterEl.classList.toggle('ap-hidden', !showGuard);
          if (showGuard) {
            this.guardFillEl.style.width = `${Math.round(guardHp)}%`;
          }
        }
        if (this.exhaustMeterEl && this.exhaustLblEl && this.exhaustFillEl) {
          this.exhaustMeterEl.classList.toggle('ap-hidden', !showExhaust);
          this.exhaustMeterEl.classList.toggle('is-exhausted', isExhausted);
          if (showExhaust) {
            this.exhaustLblEl.textContent = isExhausted ? '🥵 Hụt hơi!' : '⚡ Thể lực';
            this.exhaustFillEl.style.width = `${staminaPct}%`;
          }
        }
        if (this.chillMeterEl && this.chillFillEl) {
          this.chillMeterEl.classList.toggle('ap-hidden', !showChill);
          this.chillMeterEl.classList.toggle('is-freezing', chillPct >= 65);
          if (showChill) {
            this.chillFillEl.style.width = `${chillPct}%`;
          }
        }
      }
    }

    // 3. Hazard Warning
    if (this.hazardBannerEl) {
      const warn = snapshot.hazard.warning ?? fogWarn ?? null;
      if (warn !== this.lastHazardWarning) {
        this.lastHazardWarning = warn;
        if (warn) {
          this.hazardBannerEl.textContent = warn;
          this.hazardBannerEl.classList.remove('ap-hidden');
        } else {
          this.hazardBannerEl.classList.add('ap-hidden');
        }
      }
    }

    // 4. Round End Banner (dirty-checked per second)
    if (this.roundEndEl) {
      if (snapshot.phase === 'round_end') {
        const countdown = Math.max(1, Math.ceil(snapshot.phaseTimer));
        const aliveFighters = snapshot.fighters.filter((f) => f.alive);
        const roundWinner =
          snapshot.winnerName ||
          (aliveFighters.length === 1 ? aliveFighters[0].name : null);
        const roundEndKey = `${snapshot.round}|${activeMode}|${roundWinner ?? ''}|${snapshot.roundTimer <= 0 ? 1 : 0}|${countdown}`;
        if (roundEndKey !== this.lastRoundEndKey) {
          this.lastRoundEndKey = roundEndKey;
          const headline = roundWinner
            ? activeMode === 'soccer'
              ? `⚽ ${this.escapeHtml(roundWinner)} ghi bàn! (+1 điểm)`
              : activeMode === 'hockey'
                ? `🏒 ${this.escapeHtml(roundWinner)} ghi bàn! (+1 điểm)`
                : `🏆 ${this.escapeHtml(roundWinner)} thắng Hiệp ${snapshot.round}! +1 👑`
            : snapshot.roundTimer <= 0
              ? `⏰ Hết giờ! Hiệp ${snapshot.round} hòa!`
              : `🤝 Hiệp ${snapshot.round} hòa!`;
          this.roundEndEl.innerHTML = `
            <div class="ap-round-end-title">${headline}</div>
            <div class="ap-round-end-sub">Hiệp tiếp theo sau ${countdown}s...</div>
          `;
          this.roundEndEl.classList.remove('ap-hidden');
        }
      } else if (this.lastRoundEndKey !== '') {
        this.lastRoundEndKey = '';
        this.roundEndEl.classList.add('ap-hidden');
      }
    }

    // 5. Match End Victory Card (render once per match_end entry so clicks stay responsive)
    if (this.matchEndEl) {
      if (snapshot.phase === 'match_end') {
        if (!this.renderedMatchEndPhase) {
          this.renderedMatchEndPhase = true;
          this.renderMatchEndCard(snapshot, soloSummary);
          this.matchEndEl.classList.remove('ap-hidden');
          this.podiumEmoteBarEl?.classList.remove('ap-hidden');
          this.syncTouchOverlayVisibility();
        }
        const rawPodiumTimer = Math.max(0, snapshot.podiumBrawlTimer ?? 0);
        const secs = Math.ceil(rawPodiumTimer);
        if (this.podiumCountdownBadgeEl) {
          const nextCountdown = this.polaroidDataUrl
            ? ''
            : snapshot.photoSnapped || rawPodiumTimer <= 0.15
              ? '📸 TÁCH!'
              : secs <= 3
                ? `📸 ${secs}...`
                : `📸 Tạo dáng! (${secs}s)`;
          if (nextCountdown !== this.lastPodiumCountdown) {
            this.lastPodiumCountdown = nextCountdown;
            if (nextCountdown) {
              this.podiumCountdownBadgeEl.textContent = nextCountdown;
              this.podiumCountdownBadgeEl.classList.toggle('is-urgent', secs <= 3 && !snapshot.photoSnapped);
              this.podiumCountdownBadgeEl.classList.remove('ap-hidden');
            } else {
              this.podiumCountdownBadgeEl.classList.add('ap-hidden');
            }
          }
        }
        if (this.polaroidStatusEl && !this.polaroidDataUrl) {
          const status = snapshot.photoSnapped
            ? '📸 Đang lưu ảnh Polaroid...'
            : `📸 Bấm 1–4 / Space tạo dáng trên bục! Chụp ảnh sau ${Math.max(1, secs)}s...`;
          if (status !== this.lastPolaroidStatus) {
            this.lastPolaroidStatus = status;
            this.polaroidStatusEl.textContent = status;
          }
        }
        this.syncMapVoteUI(snapshot.mapVote);
      } else if (this.renderedMatchEndPhase) {
        this.renderedMatchEndPhase = false;
        this.polaroidDataUrl = null;
        this.lastPolaroidStatus = '';
        this.lastPodiumCountdown = '';
        this.lastMapVoteOptionsKey = '';
        this.lastMapVoteKey = '';
        this.mapVoteCurrentWinner = null;
        this.mapVoteCards.clear();
        this.matchEndEl.classList.add('ap-hidden');
        this.podiumEmoteBarEl?.classList.add('ap-hidden');
        this.podiumCountdownBadgeEl?.classList.add('ap-hidden');
        this.syncTouchOverlayVisibility();
      }
    }
  }

  setMatchPolaroid(dataUrl: string | null): void {
    this.polaroidDataUrl = dataUrl;
    if (dataUrl && this.podiumCountdownBadgeEl) {
      this.lastPodiumCountdown = '';
      this.podiumCountdownBadgeEl.classList.add('ap-hidden');
    }
    if (!this.polaroidBoxEl || !this.polaroidImgEl || !this.polaroidDownloadEl) return;
    if (dataUrl) {
      const ext = dataUrl.startsWith('data:image/jpeg') ? 'jpg' : 'png';
      this.polaroidImgEl.src = dataUrl;
      this.polaroidDownloadEl.href = dataUrl;
      this.polaroidDownloadEl.download = `fluffy-brawl-podium-${Date.now()}.${ext}`;
      this.polaroidImgEl.classList.remove('ap-hidden');
      this.polaroidDownloadEl.classList.remove('ap-hidden');
      if (this.polaroidStatusEl) {
        this.polaroidStatusEl.textContent = '📸 Đã chụp xong ảnh kỷ niệm Polaroid!';
        this.lastPolaroidStatus = '📸 Đã chụp xong ảnh kỷ niệm Polaroid!';
      }
    } else {
      this.polaroidImgEl.classList.add('ap-hidden');
      this.polaroidDownloadEl.classList.add('ap-hidden');
    }
  }

  pushFeedToast(message: string, tone: 'ko' | 'danger' | 'power' | 'info' = 'info'): void {
    if (this.screenMode !== 'match' || !this.feedStackEl) return;

    const item = document.createElement('div');
    item.className = `ap-feed-toast tone-${tone}`;
    item.textContent = message;
    this.feedStackEl.prepend(item);

    while (this.feedStackEl.children.length > 3) {
      this.feedStackEl.lastElementChild?.remove();
    }

    const tid = window.setTimeout(() => {
      this.ephemeralTimers.delete(tid);
      item.remove();
    }, 3400);
    this.ephemeralTimers.add(tid);
  }

  showErrorToast(message: string): void {
    this.pushGlobalToast(message, true);
  }

  showInfoToast(message: string): void {
    this.pushGlobalToast(message, false);
  }

  syncAudioButtons(muted: boolean, bgmEnabled: boolean): void {
    this.muted = muted;
    this.bgmEnabled = bgmEnabled;
    if (this.menuMuteBtn) {
      this.menuMuteBtn.textContent = muted ? '🔇' : '🔊';
    }
    if (this.menuBgmBtn) {
      this.menuBgmBtn.textContent = bgmEnabled ? '🎵' : '🚫';
    }
    if (this.hudMuteBtn) {
      this.hudMuteBtn.textContent = muted ? '🔇' : '🔊';
    }
    if (this.hudBgmBtn) {
      this.hudBgmBtn.textContent = bgmEnabled ? '🎵' : '🚫';
    }
  }

  syncQualityButton(quality: GraphicsQuality): void {
    this.quality = quality;
    const label = this.formatQualityLabel(quality);
    const title = this.formatQualityTitle(quality);
    const isSmooth = quality === 'smooth';
    const isUltra = quality === 'ultra';
    for (const btn of [this.menuQualityBtn, this.hudQualityBtn]) {
      if (!btn) continue;
      btn.textContent = label;
      btn.title = title;
      btn.setAttribute('aria-label', title);
      btn.classList.toggle('is-smooth', isSmooth);
      btn.classList.toggle('is-ultra', isUltra);
    }
  }

  syncProgression(state: ProgressionState): void {
    this.progression = state;
    if (this.menuRewardsBtn) {
      this.menuRewardsBtn.textContent = `🎁 ${state.starCoins}⭐`;
    }
  }

  syncSnowfallButton(enabled: boolean): void {
    this.snowfallEnabled = enabled;
    if (this.menuSnowBtn) {
      this.menuSnowBtn.textContent = enabled ? '❄️' : '🌨️';
      this.menuSnowBtn.classList.toggle('is-active', enabled);
      this.menuSnowBtn.title = enabled ? 'Tuyết rơi: BẬT' : 'Tuyết rơi: TẮT';
    }
  }

  syncMenuStageButton(theme: MenuStageTheme): void {
    this.menuStageTheme = theme;
    if (this.menuStageBtn) {
      this.menuStageBtn.textContent = theme === 'studio' ? '🎬' : '🎄';
      this.menuStageBtn.classList.toggle('is-active', theme === 'studio');
      this.menuStageBtn.title =
        theme === 'studio'
          ? 'Nền Menu: Phim Trường Studio (nhấn để đổi Vườn Tuyết)'
          : 'Nền Menu: Vườn Tuyết Noel (nhấn để đổi Phim Trường Studio)';
    }
    if (this.menuSeasonPillEl) {
      this.menuSeasonPillEl.textContent =
        theme === 'studio' ? '🎬 Phim Trường Studio' : '🎄 Giáng Sinh Ấm Cúng';
    }
  }

  private buildPhotoModeBar(): HTMLElement {
    const photoBar = document.createElement('div');
    photoBar.className = 'ap-photo-bar ap-hidden';
    const photoGuide = document.createElement('span');
    photoGuide.className = 'ap-photo-guide';
    photoGuide.textContent = '📸 Chế Độ Chụp Ảnh · Kéo xoay · Cuộn zoom';
    const snapBtn = document.createElement('button');
    snapBtn.type = 'button';
    snapBtn.className = 'ap-btn ap-btn-green ap-btn-xs';
    snapBtn.textContent = '📸 Chụp Polaroid';
    snapBtn.addEventListener('click', () => {
      snapBtn.blur();
      this.callbacks.onSnapPhoto?.();
    });
    const zoomOutBtn = document.createElement('button');
    zoomOutBtn.type = 'button';
    zoomOutBtn.className = 'ap-btn ap-btn-xs';
    zoomOutBtn.textContent = '🔍-';
    zoomOutBtn.title = 'Thu nhỏ (Zoom out)';
    zoomOutBtn.addEventListener('click', () => {
      zoomOutBtn.blur();
      this.callbacks.onAdjustPhotoZoom?.(2.0);
    });
    const zoomInBtn = document.createElement('button');
    zoomInBtn.type = 'button';
    zoomInBtn.className = 'ap-btn ap-btn-xs';
    zoomInBtn.textContent = '🔍+';
    zoomInBtn.title = 'Phóng to (Zoom in)';
    zoomInBtn.addEventListener('click', () => {
      zoomInBtn.blur();
      this.callbacks.onAdjustPhotoZoom?.(-2.0);
    });
    const exitPhotoBtn = document.createElement('button');
    exitPhotoBtn.type = 'button';
    exitPhotoBtn.className = 'ap-btn ap-btn-red ap-btn-xs';
    exitPhotoBtn.textContent = '↩️ Thoát (P)';
    exitPhotoBtn.addEventListener('click', () => {
      exitPhotoBtn.blur();
      this.callbacks.onTogglePhotoMode?.();
    });
    photoBar.append(photoGuide, snapBtn, zoomOutBtn, zoomInBtn, exitPhotoBtn);
    return photoBar;
  }

  showPhotoModeBar(active: boolean): void {
    this.photoModeActive = active;
    if (active && (!this.photoBarEl || !this.photoBarEl.isConnected)) {
      this.photoBarEl = this.buildPhotoModeBar();
      this.root.appendChild(this.photoBarEl);
    }
    if (this.photoBarEl) {
      this.photoBarEl.classList.toggle('ap-hidden', !active);
    }
    if (this.hudPhotoBtn) {
      this.hudPhotoBtn.classList.toggle('is-active', active);
    }
    if (this.hudTopEl) {
      this.hudTopEl.classList.toggle('ap-hidden', active);
    }
    if (this.bottomLeftEl) {
      this.bottomLeftEl.classList.toggle('ap-hidden', active);
    }
    if (this.controlHintEl) {
      this.controlHintEl.classList.toggle('ap-hidden', active);
    }
    if (this.lobbyPlazaBarEl) {
      this.lobbyPlazaBarEl.classList.toggle('ap-hidden', active);
    }
    this.syncTouchOverlayVisibility();
  }

  showReplayBanner(visible: boolean, speed = 0.45): void {
    if (this.replayTextEl) {
      this.replayTextEl.textContent = `🎬 PHA HAY NHẤT TRẬN · ${speed.toFixed(2)}x`;
    }
    if (this.replayBannerEl) {
      this.replayBannerEl.classList.toggle('ap-hidden', !visible);
    }
  }

  updatePerfBadge(
    fps: number,
    pingMs: number | null,
    transportMode: TransportMode = 'solo'
  ): void {
    if (this.screenMode !== 'match' || !this.perfBadgeEl) return;
    const safeFps = Math.max(1, Math.round(fps));
    const safePing = pingMs !== null ? Math.max(0, Math.round(pingMs)) : null;
    const key = `${transportMode}|${safeFps}|${safePing ?? ''}`;
    if (key === this.lastPerfBadgeKey) return;
    this.lastPerfBadgeKey = key;

    this.perfBadgeEl.classList.remove('is-p2p', 'is-good', 'is-warn', 'is-bad');

    if (transportMode === 'p2p-host') {
      this.perfBadgeEl.textContent = `⚡ 0 ms · ${safeFps} FPS`;
      this.perfBadgeEl.classList.add('is-p2p');
    } else if (transportMode === 'p2p-guest') {
      const p = safePing ?? 0;
      this.perfBadgeEl.textContent = `⚡ ${p} ms · ${safeFps} FPS`;
      if (p < 70) {
        this.perfBadgeEl.classList.add('is-p2p');
      } else if (p < 150) {
        this.perfBadgeEl.classList.add('is-warn');
      } else {
        this.perfBadgeEl.classList.add('is-bad');
      }
    } else if (transportMode === 'server') {
      const pingText = safePing !== null ? `${safePing} ms` : '-- ms';
      this.perfBadgeEl.textContent = `📶 ${pingText} · ${safeFps} FPS`;
      if (safePing !== null) {
        if (safePing < 70) {
          this.perfBadgeEl.classList.add('is-good');
        } else if (safePing < 150) {
          this.perfBadgeEl.classList.add('is-warn');
        } else {
          this.perfBadgeEl.classList.add('is-bad');
        }
      }
    } else {
      this.perfBadgeEl.textContent = `⚡ ${safeFps} FPS`;
    }
  }

  dispose(): void {
    for (const tid of this.ephemeralTimers) {
      window.clearTimeout(tid);
    }
    this.ephemeralTimers.clear();
    this.closeModal();
    this.clearMatchRefs();
    this.root.innerHTML = '';
  }

  private renderLobby(lobby: LobbyState, localPlayerId: string, lanInfo: LanInfo | null): void {
    this.screenMode = 'lobby';
    this.menuMoveButtons.clear();
    this.activeMenuPreviewMove = 'idle';
    const isHost = lobby.hostId === localPlayerId;
    const localPlayer = lobby.players.find((p) => p.id === localPlayerId);
    const localAnimal = normalizeAnimalId(localPlayer?.animal ?? this.selectedAnimal);
    const localLoadout = normalizeLoadout(
      localPlayer?.loadout,
      localPlayer?.accessory ?? this.selectedAccessory
    );
    const localSkin: SkinId = localPlayer?.skin ?? this.selectedSkin;
    const localTeam: TeamId = localPlayer?.team ?? 'red';
    const activeGameMode: GameMode = lobby.settings.gameMode ?? 'brawl';
    const isTeamMode =
      activeGameMode === 'teams' ||
      activeGameMode === 'soccer' ||
      activeGameMode === 'candy_heist' ||
      activeGameMode === 'hockey';

    this.selectedAnimal = localAnimal;
    this.selectedLoadout = localLoadout;
    this.selectedAccessory = loadoutPrimaryAccessory(localLoadout);
    this.selectedSkin = localSkin;
    if (lobby.settings.customRules) {
      this.customRules = { ...lobby.settings.customRules };
    }

    const inviteUrl = this.buildInviteUrl(lobby.roomCode, lanInfo);
    const isPublicHttps = inviteUrl.startsWith('https://');
    const lanIpsText =
      lanInfo && lanInfo.ips.length > 0
        ? lanInfo.ips
            .map((ip) => `http://${ip}:${this.resolveSharePort(lanInfo)}/?room=${lobby.roomCode}`)
            .join(' · ')
        : inviteUrl;

    this.screenEl.innerHTML = '';
    const overlay = document.createElement('div');

    if (this.lobbyPlazaWalkActive) {
      overlay.className = 'ap-lobby-screen is-plaza-walk';
      const bar = document.createElement('div');
      bar.className = 'ap-card ap-lobby-plaza-bar';

      const info = document.createElement('div');
      info.className = 'ap-lobby-plaza-info';
      const readyCount = lobby.players.filter((p) => p.ready || p.isHost).length;
      info.innerHTML = `<span class="ap-chip ap-chip-p2p">🎡 SẢNH 3D · MÃ ${this.escapeHtml(lobby.roomCode)}</span><span>${GAME_MODES[activeGameMode].emoji} ${this.escapeHtml(GAME_MODES[activeGameMode].name)}</span><span>👥 ${lobby.players.length} người (${readyCount} sẵn sàng)</span>`;

      const barActs = document.createElement('div');
      barActs.className = 'ap-lobby-top-actions';

      const expandBtn = document.createElement('button');
      expandBtn.type = 'button';
      expandBtn.className = 'ap-btn ap-btn-yellow ap-btn-sm';
      expandBtn.textContent = '📋 Mở Bảng Phòng';
      expandBtn.addEventListener('click', () => {
        expandBtn.blur();
        this.callbacks.onLobbyTogglePlazaWalk?.();
      });
      barActs.appendChild(expandBtn);

      if (isHost) {
        const activeCount = lobby.players.filter((p) => !p.isSpectatorQueue).length + lobby.settings.botCount;
        const startBtn = document.createElement('button');
        startBtn.type = 'button';
        startBtn.className = 'ap-btn ap-btn-green ap-btn-sm';
        startBtn.textContent = '🚀 Bắt Đầu Trận!';
        startBtn.disabled = activeCount < 2;
        startBtn.addEventListener('click', () => this.callbacks.onLobbyStartGame());
        barActs.appendChild(startBtn);
      } else {
        const isReady = Boolean(localPlayer?.ready);
        const readyBtn = document.createElement('button');
        readyBtn.type = 'button';
        readyBtn.className = `ap-btn ap-btn-sm ${isReady ? 'ap-btn-yellow' : 'ap-btn-green'}`;
        readyBtn.textContent = isReady ? '⏳ Hủy Sẵn Sàng' : '✅ Sẵn Sàng';
        readyBtn.addEventListener('click', () => this.callbacks.onLobbyToggleReady());
        barActs.appendChild(readyBtn);
      }

      const touchPlazaBtn = this.makeIconBtn('📱', 'Điều khiển cảm ứng ảo', (btn) => {
        btn.blur();
        this.setTouchControlsEnabled(!this.touchEnabled);
      });
      touchPlazaBtn.classList.toggle('is-active', this.touchEnabled);
      this.hudTouchBtn = touchPlazaBtn;
      barActs.appendChild(touchPlazaBtn);

      const leaveBtn = document.createElement('button');
      leaveBtn.type = 'button';
      leaveBtn.className = 'ap-btn ap-btn-red ap-btn-sm';
      leaveBtn.textContent = '🚪 Rời Phòng';
      leaveBtn.addEventListener('click', () => this.callbacks.onLobbyLeave());
      barActs.appendChild(leaveBtn);

      bar.append(info, barActs);
      this.lobbyPlazaBarEl = bar;
      bar.classList.toggle('ap-hidden', this.photoModeActive);
      const plazaHud = this.buildPlazaHud();
      const photoBar = this.buildPhotoModeBar();
      photoBar.classList.toggle('ap-hidden', !this.photoModeActive);
      this.photoBarEl = photoBar;
      const touchOverlay = this.buildTouchControlsOverlay();
      this.touchOverlayEl = touchOverlay;
      overlay.append(bar, plazaHud, touchOverlay, photoBar);
      this.screenEl.appendChild(overlay);
      this.syncTouchOverlayVisibility();
      return;
    }

    this.lobbyPlazaBarEl = null;
    this.hudTouchBtn = null;
    this.touchOverlayEl = null;
    this.resetTouchVisualState = null;
    this.syncTouchOverlayVisibility();
    overlay.className = 'ap-lobby-screen';

    const panel = document.createElement('div');
    panel.className = 'ap-card ap-lobby-panel';

    // Top bar
    const top = document.createElement('div');
    top.className = 'ap-lobby-top';

    const codeBox = document.createElement('div');
    codeBox.className = 'ap-room-code-box';

    const badge = document.createElement('div');
    badge.className = 'ap-room-badge';
    const badgeLabel = document.createElement('span');
    badgeLabel.className = 'ap-room-badge-label';
    badgeLabel.textContent = 'MÃ PHÒNG';
    const badgeCode = document.createElement('span');
    badgeCode.className = 'ap-room-badge-code';
    badgeCode.textContent = lobby.roomCode;
    badge.append(badgeLabel, badgeCode);

    const copyCodeBtn = document.createElement('button');
    copyCodeBtn.type = 'button';
    copyCodeBtn.className = 'ap-btn ap-btn-yellow ap-btn-sm';
    copyCodeBtn.textContent = '📋 Sao chép mã';
    copyCodeBtn.addEventListener('click', () => {
      void this.copyToClipboard(lobby.roomCode, copyCodeBtn, '✅ Đã chép mã!');
    });

    const copyLanBtn = document.createElement('button');
    copyLanBtn.type = 'button';
    copyLanBtn.className = 'ap-btn ap-btn-blue ap-btn-sm';
    copyLanBtn.textContent = '🔗 Sao chép link mời';
    copyLanBtn.addEventListener('click', () => {
      void this.copyToClipboard(inviteUrl, copyLanBtn, '✅ Đã chép link!');
    });

    codeBox.append(badge, copyCodeBtn, copyLanBtn);

    const topActions = document.createElement('div');
    topActions.className = 'ap-lobby-top-actions';

    const plazaWalkBtn = document.createElement('button');
    plazaWalkBtn.type = 'button';
    plazaWalkBtn.className = 'ap-btn ap-btn-purple ap-btn-sm';
    plazaWalkBtn.textContent = '🎡 Quẩy Sảnh 3D';
    plazaWalkBtn.title = 'Thu gọn bảng & chạy nhảy tự do trong Quảng Trường 3D cùng đồng đội!';
    plazaWalkBtn.addEventListener('click', () => this.callbacks.onLobbyTogglePlazaWalk?.());
    topActions.appendChild(plazaWalkBtn);

    const lobbyCosmeticsBtn = document.createElement('button');
    lobbyCosmeticsBtn.type = 'button';
    lobbyCosmeticsBtn.className = 'ap-btn ap-btn-yellow ap-btn-sm';
    lobbyCosmeticsBtn.textContent = '🏷️ Hiệu ứng';
    lobbyCosmeticsBtn.title = 'Chọn Vệt chạy, Danh hiệu & Quà Gacha';
    lobbyCosmeticsBtn.addEventListener('click', () => this.openRewardsModal());
    topActions.appendChild(lobbyCosmeticsBtn);

    const lbBtn = document.createElement('button');
    lbBtn.type = 'button';
    lbBtn.className = 'ap-btn ap-btn-blue ap-btn-sm';
    lbBtn.textContent = '🏆 BXH';
    lbBtn.title = 'Bảng Xếp Hạng Buổi Chơi';
    lbBtn.addEventListener('click', () =>
      this.openLeaderboardModal(lobby.sessionLeaderboard ?? [])
    );
    topActions.appendChild(lbBtn);

    if (isHost) {
      const lobbyRulesBtn = document.createElement('button');
      lobbyRulesBtn.type = 'button';
      lobbyRulesBtn.className = 'ap-btn ap-btn-sm';
      this.syncCustomRulesBtn(lobbyRulesBtn, lobby.settings.customRules ?? this.customRules);
      lobbyRulesBtn.addEventListener('click', () => {
        const currentRules = lobby.settings.customRules ?? this.customRules;
        this.openCustomRulesModal(currentRules, (next) => {
          this.customRules = { ...next };
          this.callbacks.onLobbyUpdateSettings({ customRules: { ...next } });
        });
      });
      topActions.appendChild(lobbyRulesBtn);
    }

    const leaveBtn = document.createElement('button');
    leaveBtn.type = 'button';
    leaveBtn.className = 'ap-btn ap-btn-red ap-btn-sm';
    leaveBtn.textContent = 'Rời Phòng';
    leaveBtn.addEventListener('click', () => this.callbacks.onLobbyLeave());
    topActions.appendChild(leaveBtn);

    top.append(codeBox, topActions);
    panel.appendChild(top);

    // Invite / LAN IP strip + P2P connection summary + QR Code
    const lanBanner = document.createElement('div');
    lanBanner.className = 'ap-lan-banner';

    const lanInfoCol = document.createElement('div');
    lanInfoCol.className = 'ap-lan-info';

    const lanTitle = document.createElement('span');
    lanTitle.textContent = isPublicHttps
      ? '🌐 Link mời đồng nghiệp / bạn bè:'
      : '📡 Mời bạn cùng mạng LAN:';
    const lanCodeEl = document.createElement('span');
    lanCodeEl.className = 'ap-lan-url';
    lanCodeEl.textContent = isPublicHttps ? inviteUrl : lanIpsText;

    const nonHostPlayers = lobby.players.filter((p) => p.id !== lobby.hostId);
    const allP2PReady =
      nonHostPlayers.length > 0 && nonHostPlayers.every((p) => Boolean(p.p2pReady));
    const p2pSummary = document.createElement('span');
    p2pSummary.className = `ap-p2p-summary${allP2PReady ? ' is-ready' : ''}`;
    p2pSummary.textContent = allP2PReady
      ? '⚡ Kết nối P2P Trực tiếp (Siêu mượt 2–15ms)'
      : '🌐 Đang kết nối P2P / Dự phòng Singapore';

    lanInfoCol.append(lanTitle, lanCodeEl, p2pSummary);

    const qrWrap = document.createElement('div');
    qrWrap.className = 'ap-qr-wrap';
    qrWrap.title = 'Quét QR trên điện thoại để vào phòng nhanh!';
    const qrCanvas = document.createElement('canvas');
    qrCanvas.className = 'ap-qr-canvas';
    qrCanvas.width = 76;
    qrCanvas.height = 76;
    try {
      renderQrToCanvas(qrCanvas, inviteUrl, 76);
    } catch {
      // Ignore QR error if URL exceeds capacity
    }
    const qrLabel = document.createElement('span');
    qrLabel.className = 'ap-qr-label';
    qrLabel.textContent = '📱 Quét QR';
    qrWrap.append(qrCanvas, qrLabel);

    lanBanner.append(lanInfoCol, qrWrap);
    panel.appendChild(lanBanner);

    // Body: Roster + Chat vs Controls
    const body = document.createElement('div');
    body.className = 'ap-lobby-body';

    const activePlayers = lobby.players.filter((p) => !p.isSpectatorQueue);
    const queuePlayers = lobby.players.filter((p) => p.isSpectatorQueue);

    // Roster 6 slots + Quick Sticker Chat
    const rosterCol = document.createElement('div');
    rosterCol.className = 'ap-lobby-roster-col';
    const botSlots = Math.min(
      lobby.settings.botCount,
      Math.max(0, lobby.maxFighters - activePlayers.length)
    );
    const rosterTitle = document.createElement('div');
    rosterTitle.className = 'ap-section-title';
    const rosterHeading = document.createElement('span');
    rosterHeading.textContent = `👥 Đấu thủ (${activePlayers.length + botSlots}/${lobby.maxFighters})`;
    rosterTitle.appendChild(rosterHeading);
    if (queuePlayers.length > 0) {
      const specChip = document.createElement('span');
      specChip.className = 'ap-chip ap-chip-wait';
      specChip.textContent = `👀 ${queuePlayers.length} hàng chờ xem`;
      rosterTitle.appendChild(specChip);
    }

    const isDenseLobby =
      lobby.players.length > 5 || activePlayers.length + botSlots > 6;
    const rosterGrid = document.createElement('div');
    rosterGrid.className = `ap-roster-grid ap-lobby-players${isDenseLobby ? ' is-dense-10' : ''}`;

    for (const p of activePlayers.slice(0, lobby.maxFighters)) {
      const meta = ANIMALS[normalizeAnimalId(p.animal)];
      const teamClass = isTeamMode && p.team ? ` is-team-${p.team}` : '';
      const card = document.createElement('div');
      card.className = `ap-slot-card${p.id === localPlayerId ? ' is-self' : ''}${teamClass}`;

      const avatar = document.createElement('div');
      avatar.className = 'ap-slot-avatar';
      avatar.style.background = p.color;
      avatar.textContent = meta.emoji;

      const info = document.createElement('div');
      info.className = 'ap-slot-info';

      const nameEl = document.createElement('div');
      nameEl.className = 'ap-slot-name';
      nameEl.textContent = p.id === localPlayerId ? `${p.name} (Bạn)` : p.name;

      const metaEl = document.createElement('div');
      metaEl.className = 'ap-slot-meta';
      if (isTeamMode && p.team) {
        const teamChip = document.createElement('span');
        teamChip.className = `ap-chip ${p.team === 'red' ? 'ap-chip-red' : 'ap-chip-blue'}`;
        teamChip.textContent = p.team === 'red' ? '🔴 Đỏ' : '🔵 Xanh';
        metaEl.appendChild(teamChip);
      }
      if (p.isHost) {
        const hostChip = document.createElement('span');
        hostChip.className = 'ap-chip ap-chip-p2p';
        hostChip.textContent = '⚡ Chủ phòng';
        metaEl.appendChild(hostChip);
      } else {
        const readyChip = document.createElement('span');
        readyChip.className = `ap-chip ${p.ready ? 'ap-chip-ready' : 'ap-chip-wait'}`;
        readyChip.textContent = p.ready ? '✅ Sẵn sàng' : '⏳ Chờ...';
        metaEl.appendChild(readyChip);
        if (p.p2pReady) {
          const p2pChip = document.createElement('span');
          p2pChip.className = 'ap-chip ap-chip-p2p';
          p2pChip.textContent = '⚡ P2P';
          metaEl.appendChild(p2pChip);
        }
      }
      const animalTag = document.createElement('span');
      const accEmojis = this.formatLoadoutEmojis(p.loadout, p.accessory);
      const skinIcon = p.skin && p.skin !== 'classic' ? ` ${SKINS[p.skin].emoji}` : '';
      animalTag.textContent = `${meta.name}${skinIcon}${accEmojis ? ` ${accEmojis}` : ''}`;
      metaEl.appendChild(animalTag);

      info.append(nameEl, metaEl);
      card.append(avatar, info);
      rosterGrid.appendChild(card);
    }

    for (let i = 0; i < botSlots; i += 1) {
      const card = document.createElement('div');
      card.className = 'ap-slot-card is-bot';

      const avatar = document.createElement('div');
      avatar.className = 'ap-slot-avatar';
      avatar.style.background = '#d8e7ff';
      avatar.textContent = '🤖';

      const info = document.createElement('div');
      info.className = 'ap-slot-info';
      const nameEl = document.createElement('div');
      nameEl.className = 'ap-slot-name';
      nameEl.textContent = `Bot AI #${i + 1}`;
      const subEl = document.createElement('div');
      subEl.className = 'ap-slot-meta';
      subEl.textContent = isTeamMode ? 'Tự động chia phe' : 'Tự động ghép thú';
      info.append(nameEl, subEl);
      card.append(avatar, info);
      rosterGrid.appendChild(card);
    }

    const emptySlots = Math.max(0, lobby.maxFighters - activePlayers.length - botSlots);
    for (let i = 0; i < emptySlots; i += 1) {
      const empty = document.createElement('div');
      empty.className = 'ap-slot-card is-empty';
      empty.textContent = 'Đang chờ người chơi...';
      rosterGrid.appendChild(empty);
    }

    const queueStrip = document.createElement('div');
    if (queuePlayers.length > 0) {
      queueStrip.className = 'ap-lobby-queue-strip';
      queueStrip.textContent = `👀 Hàng chờ khán giả (${queuePlayers.length}/${(lobby.maxRoomPlayers ?? 10) - lobby.maxFighters}): ${queuePlayers.map((p) => p.name).join(', ')}`;
    }

    // Quick Sticker Chat Box inside roster column
    const chatBox = document.createElement('div');
    chatBox.className = 'ap-lobby-chat-box';

    const chatFeed = document.createElement('div');
    chatFeed.className = 'ap-lobby-chat-feed';
    this.lobbyChatFeedEl = chatFeed;
    this.renderLobbyChatMessages();

    const stickerRow = document.createElement('div');
    stickerRow.className = 'ap-sticker-row';
    for (const st of LOBBY_STICKERS) {
      const stBtn = document.createElement('button');
      stBtn.type = 'button';
      stBtn.className = 'ap-sticker-btn';
      stBtn.title = st.text;
      stBtn.textContent = `${st.emoji} ${st.text}`;
      stBtn.addEventListener('click', () => {
        this.callbacks.onLobbySendSticker?.(st.id);
      });
      stickerRow.appendChild(stBtn);
    }
    chatBox.append(chatFeed, stickerRow);

    if (queuePlayers.length > 0) {
      rosterCol.append(rosterTitle, rosterGrid, queueStrip, chatBox);
    } else {
      rosterCol.append(rosterTitle, rosterGrid, chatBox);
    }

    // Side Column: Animal picker + Host/Guest controls
    const sideCol = document.createElement('div');
    sideCol.className = 'ap-lobby-side';

    const animalBox = document.createElement('div');
    animalBox.className = 'ap-lobby-box';
    const animalTitle = document.createElement('div');
    animalTitle.className = 'ap-section-title';
    const animalHeading = document.createElement('span');
    animalHeading.textContent = '🧸 Chọn Thú Của Bạn';
    animalTitle.appendChild(animalHeading);

    if (isTeamMode) {
      const teamSwitch = document.createElement('div');
      teamSwitch.className = 'ap-team-switch';
      for (const t of [
        { id: 'red' as TeamId, label: '🔴 Phe Đỏ' },
        { id: 'blue' as TeamId, label: '🔵 Phe Xanh' },
      ]) {
        const tb = document.createElement('button');
        tb.type = 'button';
        tb.className = `ap-pill-choice ap-team-pill is-${t.id}${localTeam === t.id ? ' is-active' : ''}`;
        tb.textContent = t.label;
        tb.addEventListener('click', () => this.callbacks.onLobbySelectTeam?.(t.id));
        teamSwitch.appendChild(tb);
      }
      animalTitle.appendChild(teamSwitch);
    }

    const miniGrid = document.createElement('div');
    miniGrid.className = 'ap-animal-grid';
    for (const id of ANIMAL_IDS) {
      const btn = this.makeAnimalCardElement(id, id === localAnimal);
      btn.addEventListener('click', () => {
        this.selectedAnimal = id;
        this.callbacks.onLobbySelectAnimal(id);
      });
      miniGrid.appendChild(btn);
    }
    animalBox.append(animalTitle, miniGrid);

    const lobbyWardrobeHead = document.createElement('div');
    lobbyWardrobeHead.className = 'ap-lobby-wardrobe-head';
    const lobbyAccLabel = document.createElement('span');
    lobbyAccLabel.className = 'ap-label';
    lobbyAccLabel.textContent = 'Phụ kiện & Trang phục';
    const lobbySkins = this.makeSkinSelector(localSkin, (skin) => {
      this.selectedSkin = skin;
      this.callbacks.onLobbySelectSkin?.(skin);
    });
    lobbyWardrobeHead.append(lobbyAccLabel, lobbySkins);

    const lobbyAccPills = this.makeLoadoutSelector(
      localLoadout,
      (next) => {
        this.selectedLoadout = next;
        this.selectedAccessory = loadoutPrimaryAccessory(next);
        if (this.callbacks.onLobbySelectLoadout) {
          this.callbacks.onLobbySelectLoadout(next);
        } else {
          this.callbacks.onLobbySelectAccessory(this.selectedAccessory);
        }
      },
      'ap-acc-grid'
    );
    animalBox.append(lobbyWardrobeHead, lobbyAccPills);

    sideCol.appendChild(animalBox);

    // Settings Box
    const settingsBox = document.createElement('div');
    settingsBox.className = 'ap-lobby-box';
    const settingsTitle = document.createElement('div');
    settingsTitle.className = 'ap-section-title';
    const settingsHeadLbl = document.createElement('span');
    settingsHeadLbl.textContent = isHost ? '⚙️ Cài Đặt (Chủ Phòng)' : '⚙️ Thông Tin Trận Đấu';
    settingsTitle.appendChild(settingsHeadLbl);
    if (isHost) {
      const lobbyEditorBtn = document.createElement('button');
      lobbyEditorBtn.type = 'button';
      lobbyEditorBtn.className = 'ap-pill-choice ap-tool-btn';
      lobbyEditorBtn.textContent = '🛠️ Tạo Map';
      lobbyEditorBtn.addEventListener('click', () =>
        this.callbacks.onOpenEditor?.(lobby.settings.customMap ?? this.soloCustomMap)
      );
      settingsTitle.appendChild(lobbyEditorBtn);
    }
    settingsBox.appendChild(settingsTitle);

    if (isHost) {
      const lobbySelectGrid = document.createElement('div');
      lobbySelectGrid.className = 'ap-select-grid';

      const modeCol = document.createElement('div');
      const modeLabel = document.createElement('label');
      modeLabel.className = 'ap-label';
      modeLabel.textContent = 'Chế độ chơi';
      const modeSelect = this.makeSelectControl<GameMode>(
        GAME_MODE_IDS.map((id) => ({
          value: id,
          label: `${GAME_MODES[id].emoji} ${GAME_MODES[id].name}`,
        })),
        activeGameMode,
        (gameMode) => {
          const bossId = lobby.settings.bossId ?? 'magma_rex';
          const sigMap =
            gameMode === 'boss_raid'
              ? BOSSES[bossId].arenaMap
              : this.getSignatureMapForMode(gameMode);
          this.callbacks.onLobbyUpdateSettings(
            sigMap
              ? { gameMode, map: sigMap, ...(gameMode === 'boss_raid' ? { bossId } : {}) }
              : { gameMode }
          );
        }
      );
      modeCol.append(modeLabel, modeSelect);

      const savedMaps = loadSavedCustomMaps();
      const mapCol = document.createElement('div');
      const mapLabel = document.createElement('label');
      mapLabel.className = 'ap-label';
      mapLabel.textContent = 'Đấu trường';
      const activeBossId = lobby.settings.bossId ?? 'magma_rex';
      const selectedLobbyMap =
        activeGameMode === 'boss_raid'
          ? BOSSES[activeBossId].arenaMap
          : this.getSignatureMapForMode(activeGameMode) ?? lobby.settings.map;
      const customLabel = lobby.settings.customMap
        ? `🗺️ Map Tự Tạo (${lobby.settings.customMap.name})`
        : '🗺️ Map Tự Tạo';
      const lobbyMapOpts: Array<{ value: string; label: string }> = [
        ...MAP_OPTIONS,
        { value: 'custom', label: customLabel },
        ...savedMaps.map((cm) => ({
          value: `custom:${cm.id}`,
          label: `🛠️ ${cm.name}`,
        })),
      ];
      const lobbyMapVal =
        selectedLobbyMap === 'custom' &&
        lobby.settings.customMap &&
        savedMaps.some((m) => m.id === lobby.settings.customMap?.id)
          ? `custom:${lobby.settings.customMap.id}`
          : selectedLobbyMap;
      const mapSelect = this.makeSelectControl<string>(
        lobbyMapOpts,
        lobbyMapVal,
        (val) => {
          if (val.startsWith('custom:')) {
            const cm = savedMaps.find((m) => m.id === val.slice(7)) ?? STARTER_CUSTOM_MAPS[0];
            this.callbacks.onLobbyUpdateSettings({ map: 'custom', customMap: cm });
          } else if (val === 'custom') {
            const cm = lobby.settings.customMap ?? savedMaps[0] ?? STARTER_CUSTOM_MAPS[0];
            this.callbacks.onLobbyUpdateSettings({ map: 'custom', customMap: cm });
          } else {
            this.callbacks.onLobbyUpdateSettings({ map: val as MapChoice });
          }
        }
      );
      const lobbyMapLocked =
        activeGameMode === 'boss_raid' || this.getSignatureMapForMode(activeGameMode) !== null;
      mapSelect.disabled = lobbyMapLocked;
      mapSelect.title = lobbyMapLocked
        ? 'Chế độ này tự động dùng đấu trường đặc trưng riêng'
        : 'Chọn đấu trường cho trận đấu';
      mapCol.append(mapLabel, mapSelect);

      lobbySelectGrid.append(modeCol, mapCol);

      const lobbyBossRow = document.createElement('div');
      lobbyBossRow.className = `ap-boss-picker-row${activeGameMode === 'boss_raid' ? '' : ' ap-hidden'}`;
      const lbLbl = document.createElement('span');
      lbLbl.className = 'ap-label';
      lbLbl.textContent = 'Siêu Trùm';
      const lbPills = this.makePillSelector<BossId>(
        BOSS_IDS.map((id) => ({
          value: id,
          label: `${BOSSES[id].emoji} ${BOSSES[id].name.split(' ')[0]}`,
        })),
        activeBossId,
        (bossId) => {
          this.callbacks.onLobbyUpdateSettings({ bossId, map: BOSSES[bossId].arenaMap });
        }
      );
      lobbyBossRow.append(lbLbl, lbPills);

      const botLabel = document.createElement('span');
      botLabel.className = 'ap-label';
      botLabel.textContent = 'Bot AI lấp chỗ';
      const maxBotsAllowed = Math.max(0, lobby.maxFighters - activePlayers.length);
      const botPills = this.makePillSelector<number>(
        [0, 1, 2, 3, 5, 7, 9].map((n) => ({
          value: n,
          label: `${n}`,
          disabled: n > maxBotsAllowed,
        })),
        lobby.settings.botCount,
        (botCount) => this.callbacks.onLobbyUpdateSettings({ botCount })
      );

      const crownLabel = document.createElement('span');
      crownLabel.className = 'ap-label';
      crownLabel.textContent = 'Mục tiêu vương miện';
      const crownPills = this.makePillSelector<number>(
        [
          { value: 2, label: '2 👑' },
          { value: 3, label: '3 👑' },
          { value: 5, label: '5 👑' },
        ],
        lobby.settings.targetScore,
        (targetScore) => this.callbacks.onLobbyUpdateSettings({ targetScore })
      );

      const lobbyDiffLabel = document.createElement('span');
      lobbyDiffLabel.className = 'ap-label';
      lobbyDiffLabel.textContent = 'Độ khó Bot';
      const lobbyDiffPills = this.makePillSelector<BotDifficulty>(
        BOT_DIFFICULTY_IDS.map((id) => ({
          value: id,
          label: `${BOT_DIFFICULTIES[id].emoji} ${BOT_DIFFICULTIES[id].name}`,
        })),
        normalizeBotDifficulty(lobby.settings.botDifficulty),
        (botDifficulty) => this.callbacks.onLobbyUpdateSettings({ botDifficulty })
      );
      lobbyDiffPills.classList.add('ap-diff-pill-group');

      const botWrap = document.createElement('div');
      botWrap.append(botLabel, botPills);
      const crownWrap = document.createElement('div');
      crownWrap.append(crownLabel, crownPills);
      if (
        activeGameMode === 'boss_raid' ||
        activeGameMode === 'dojo' ||
        activeGameMode === 'plaza'
      ) {
        crownWrap.classList.add('ap-hidden');
      }
      const botCrownRow = document.createElement('div');
      botCrownRow.className = 'ap-solo-grid';
      botCrownRow.append(botWrap, crownWrap);

      settingsBox.append(
        lobbySelectGrid,
        lobbyBossRow,
        botCrownRow,
        lobbyDiffLabel,
        lobbyDiffPills
      );
    } else {
      const modeMeta = GAME_MODES[activeGameMode];
      const sigMap =
        activeGameMode === 'boss_raid'
          ? BOSSES[lobby.settings.bossId ?? 'magma_rex'].arenaMap
          : this.getSignatureMapForMode(activeGameMode);
      const mapName = sigMap
        ? MAPS[sigMap].name
        : lobby.settings.map === 'custom' && lobby.settings.customMap
          ? lobby.settings.customMap.name
          : lobby.settings.map === 'random'
            ? 'Ngẫu nhiên'
            : MAPS[lobby.settings.map].name;
      const diffMeta = BOT_DIFFICULTIES[normalizeBotDifficulty(lobby.settings.botDifficulty)];
      const summary = document.createElement('div');
      summary.style.fontSize = '13.5px';
      summary.style.fontWeight = '700';
      summary.innerHTML = `
        <div>🎮 Chế độ: <strong>${modeMeta.emoji} ${this.escapeHtml(modeMeta.name)}</strong></div>
        <div>🗺️ Đấu trường: <strong>${this.escapeHtml(mapName)}</strong></div>
        <div>🤖 Bot AI: <strong>${lobby.settings.botCount} (${diffMeta.emoji} ${this.escapeHtml(diffMeta.name)})</strong></div>
        <div>👑 Mục tiêu: <strong>${lobby.settings.targetScore} vương miện</strong></div>
      `;
      settingsBox.appendChild(summary);
    }
    sideCol.appendChild(settingsBox);

    // Action button
    const actionBar = document.createElement('div');
    actionBar.className = 'ap-lobby-actions';

    if (isHost) {
      const totalFighters = activePlayers.length + botSlots;
      const startBtn = document.createElement('button');
      startBtn.type = 'button';
      startBtn.className = 'ap-btn ap-btn-green ap-btn-lg';
      startBtn.style.width = '100%';
      startBtn.textContent = 'Bắt Đầu Trận!';
      startBtn.disabled = totalFighters < 2;
      startBtn.addEventListener('click', () => this.callbacks.onLobbyStartGame());
      actionBar.appendChild(startBtn);
    } else {
      const isReady = Boolean(localPlayer?.ready);
      const readyBtn = document.createElement('button');
      readyBtn.type = 'button';
      readyBtn.className = `ap-btn ap-btn-lg ${isReady ? 'ap-btn-yellow' : 'ap-btn-green'}`;
      readyBtn.style.width = '100%';
      readyBtn.textContent = isReady ? '⏳ Hủy Sẵn Sàng' : '✅ Sẵn Sàng';
      readyBtn.addEventListener('click', () => this.callbacks.onLobbyToggleReady());
      actionBar.appendChild(readyBtn);
    }

    sideCol.appendChild(actionBar);
    body.append(rosterCol, sideCol);
    panel.appendChild(body);
    overlay.appendChild(panel);
    this.screenEl.appendChild(overlay);
  }

  private createFighterPill(_fighter: FighterSnapshot): HTMLElement {
    const pill = document.createElement('div');
    pill.className = 'ap-fighter-pill';

    const dot = document.createElement('span');
    dot.className = 'ap-pill-dot';

    const emoji = document.createElement('span');
    emoji.className = 'ap-pill-emoji';

    const role = document.createElement('span');
    role.className = 'ap-pill-role ap-hidden';

    const name = document.createElement('span');
    name.className = 'ap-pill-name';

    const crowns = document.createElement('span');
    crowns.className = 'ap-pill-crowns';

    const weapon = document.createElement('span');
    weapon.className = 'ap-pill-weapon';

    const state = document.createElement('span');
    state.className = 'ap-pill-state ap-hidden';

    pill.append(dot, emoji, role, name, crowns, weapon, state);
    return pill;
  }

  private syncFighterPill(
    pill: HTMLElement,
    fighter: FighterSnapshot,
    targetScore: number
  ): void {
    const dot = pill.children[0] as HTMLElement;
    const emoji = pill.children[1] as HTMLElement;
    const role = pill.children[2] as HTMLElement;
    const name = pill.children[3] as HTMLElement;
    const crowns = pill.children[4] as HTMLElement;
    const weapon = pill.children[5] as HTMLElement;
    const state = pill.children[6] as HTMLElement;

    const isSelf = this.localPlayerId !== null && fighter.id === this.localPlayerId;
    const isP2 = this.matchLocalCoop && fighter.id === 'local-2';
    const isKo = fighter.alive && fighter.action === 'ko';
    const isEliminated = !fighter.alive;
    const isFrozen = fighter.alive && (fighter.frozenTimer ?? 0) > 0;
    const isShocked = fighter.alive && (fighter.shockedTimer ?? 0) > 0;
    const roleKey =
      !this.isMultiplayerMatch && fighter.isBot && fighter.personality ? fighter.personality : '';
    const hudKey = `${isSelf ? 1 : 0}|${isP2 ? 1 : 0}|${isKo ? 1 : 0}|${isEliminated ? 1 : 0}|${isFrozen ? 1 : 0}|${isShocked ? 1 : 0}|${fighter.team ?? ''}|${fighter.color}|${fighter.animal}|${roleKey}|${fighter.name}|${fighter.score}|${targetScore}|${fighter.weaponType ?? ''}`;
    if (pill.dataset.hudKey === hudKey) return;
    pill.dataset.hudKey = hudKey;

    pill.classList.toggle('is-self', isSelf);
    pill.classList.toggle('is-p2', isP2);
    pill.classList.toggle('is-ko', isKo);
    pill.classList.toggle('is-eliminated', isEliminated);
    pill.classList.toggle('is-team-red', fighter.team === 'red');
    pill.classList.toggle('is-team-blue', fighter.team === 'blue');

    dot.style.background =
      fighter.team === 'red' ? '#ff4757' : fighter.team === 'blue' ? '#2e86ff' : fighter.color;
    emoji.textContent = ANIMALS[normalizeAnimalId(fighter.animal)].emoji;

    if (!this.isMultiplayerMatch && fighter.isBot && fighter.personality) {
      const pMeta = BOT_PERSONALITIES[fighter.personality];
      role.textContent = pMeta.emoji;
      role.title = `Bot ${pMeta.name}`;
      role.classList.remove('ap-hidden');
    } else {
      role.textContent = '';
      role.classList.add('ap-hidden');
    }

    name.textContent = fighter.name;

    if (targetScore <= 5 && fighter.score <= 5) {
      crowns.textContent = '👑'.repeat(Math.max(0, fighter.score));
    } else {
      crowns.textContent = fighter.score > 0 ? `👑×${fighter.score}` : '';
    }

    weapon.textContent = fighter.weaponType ? WEAPON_ICONS[fighter.weaponType] : '';

    if (isEliminated) {
      state.textContent = 'LOẠI';
      state.classList.remove('ap-hidden');
    } else if (isKo) {
      state.textContent = 'XỈU';
      state.classList.remove('ap-hidden');
    } else if (isFrozen) {
      state.textContent = '❄️';
      state.classList.remove('ap-hidden');
    } else if (isShocked) {
      state.textContent = '⚡';
      state.classList.remove('ap-hidden');
    } else {
      state.classList.add('ap-hidden');
    }
  }

  private renderMatchEndCard(
    snapshot: GameSnapshot,
    soloSummary?: SoloMatchSummary | null
  ): void {
    if (!this.matchEndEl) return;

    const isTeamMode =
      snapshot.gameMode === 'teams' ||
      snapshot.gameMode === 'soccer' ||
      snapshot.gameMode === 'candy_heist' ||
      snapshot.gameMode === 'hockey';
    const winningTeam: TeamId | null =
      isTeamMode && snapshot.teamScores
        ? snapshot.winnerId === 'team_red'
          ? 'red'
          : snapshot.winnerId === 'team_blue'
            ? 'blue'
            : snapshot.teamScores.red > snapshot.teamScores.blue
              ? 'red'
              : snapshot.teamScores.blue > snapshot.teamScores.red
                ? 'blue'
                : null
        : null;

    const ranked = [...snapshot.fighters].sort((a, b) => {
      if (winningTeam) {
        const aWin = a.team === winningTeam ? 1 : 0;
        const bWin = b.team === winningTeam ? 1 : 0;
        if (bWin !== aWin) return bWin - aWin;
      }
      if (b.score !== a.score) return b.score - a.score;
      if (a.id === snapshot.winnerId) return -1;
      if (b.id === snapshot.winnerId) return 1;
      if (a.alive !== b.alive) return a.alive ? -1 : 1;
      return b.hp - a.hp;
    });

    const champion =
      ranked.find((f) => f.id === snapshot.winnerId) ??
      (isTeamMode ? null : ranked[0]);
    const championMeta = champion ? ANIMALS[normalizeAnimalId(champion.animal)] : null;
    const championLabel =
      snapshot.gameMode === 'boss_raid' && snapshot.boss
        ? snapshot.boss.hp <= 0 || snapshot.boss.action === 'defeated'
          ? `🏆 Cả Đội Hạ Gục ${snapshot.boss.name}!`
          : `💀 ${snapshot.boss.name} Đã Chiến Thắng!`
        : isTeamMode && winningTeam && snapshot.teamScores
          ? winningTeam === 'red'
            ? `🔴 ĐỘI ĐỎ CHIẾN THẮNG! (${snapshot.teamScores.red} - ${snapshot.teamScores.blue})`
            : `🔵 ĐỘI XANH CHIẾN THẮNG! (${snapshot.teamScores.blue} - ${snapshot.teamScores.red})`
          : champion
            ? `${championMeta?.emoji ?? '🏆'} ${champion.name}`
            : snapshot.winnerName || 'Nhà Vô Địch';

    this.matchEndEl.innerHTML = '';

    const header = document.createElement('div');
    header.className = 'ap-champion-header';
    header.innerHTML = `
      <div class="ap-champion-kicker">🎉 KẾT THÚC TRẬN ĐẤU</div>
      <div class="ap-champion-name">👑 ${this.escapeHtml(championLabel)}</div>
    `;

    const list = document.createElement('div');
    list.className = 'ap-podium-list';
    const medals = ['🥇', '🥈', '🥉'];
    ranked.slice(0, 3).forEach((f, idx) => {
      const row = document.createElement('div');
      row.className = `ap-podium-row rank-${idx + 1}`;
      const teamMark = isTeamMode && f.team ? (f.team === 'red' ? '🔴 ' : '🔵 ') : '';
      const left = document.createElement('span');
      left.textContent = `${medals[idx]} ${teamMark}${ANIMALS[normalizeAnimalId(f.animal)].emoji} ${f.name}`;
      const right = document.createElement('span');
      right.textContent = `${f.score} 👑`;
      row.append(left, right);
      list.appendChild(row);
    });

    this.matchEndEl.append(header, list);

    if (snapshot.awards && snapshot.awards.length > 0) {
      const awardsGrid = document.createElement('div');
      awardsGrid.className = 'ap-awards-grid';
      for (const aw of snapshot.awards.slice(0, 4)) {
        const card = document.createElement('div');
        card.className = 'ap-award-card';
        const titleEl = document.createElement('div');
        titleEl.className = 'ap-award-title';
        titleEl.textContent = aw.title;
        const winnerEl = document.createElement('div');
        winnerEl.className = 'ap-award-winner';
        winnerEl.textContent = `${aw.emoji} ${aw.name}`;
        const detailEl = document.createElement('div');
        detailEl.className = 'ap-award-detail';
        detailEl.textContent = aw.detail;
        card.append(titleEl, winnerEl, detailEl);
        awardsGrid.appendChild(card);
      }
      this.matchEndEl.appendChild(awardsGrid);
    }

    if (!this.isMultiplayerMatch && soloSummary) {
      const statsStrip = document.createElement('div');
      statsStrip.className = 'ap-solo-stats-strip';
      const statsItems = [
        { val: `${soloSummary.kos}`, lbl: '💥 Hạ gục (KO)' },
        { val: `${soloSummary.eliminations}`, lbl: '🌊 Loại đối thủ' },
        { val: `${soloSummary.winStreak}`, lbl: '🔥 Chuỗi thắng' },
      ];
      for (const s of statsItems) {
        const box = document.createElement('div');
        box.className = 'ap-solo-stat-box';
        const val = document.createElement('div');
        val.className = 'ap-solo-stat-val';
        val.textContent = s.val;
        const lbl = document.createElement('div');
        lbl.className = 'ap-solo-stat-lbl';
        lbl.textContent = s.lbl;
        box.append(val, lbl);
        statsStrip.appendChild(box);
      }
      this.matchEndEl.appendChild(statsStrip);
    }

    const rank = getRankInfo(this.progression.xp);
    const rankCard = document.createElement('div');
    rankCard.className = 'ap-podium-rank-card';
    const pct = Math.min(100, Math.max(0, Math.round(rank.progressRatio * 100)));
    rankCard.innerHTML = `
      <div class="ap-rank-head">
        <span>${rank.tierEmoji} Cấp ${rank.level} · ${this.escapeHtml(rank.tierName)}</span>
        <span>${rank.currentXp}/${rank.nextLevelXp} XP · ⭐ ${this.progression.starCoins}</span>
      </div>
      <div class="ap-rank-track"><div class="ap-rank-fill" style="width:${pct}%"></div></div>
    `;
    this.matchEndEl.appendChild(rankCard);

    const polaroidBox = document.createElement('div');
    polaroidBox.className = 'ap-polaroid-box';
    const polaroidStatus = document.createElement('div');
    polaroidStatus.className = 'ap-polaroid-status';
    const secs = Math.max(0, Math.ceil(snapshot.podiumBrawlTimer ?? 0));
    polaroidStatus.textContent = this.polaroidDataUrl
      ? '📸 Đã chụp xong ảnh kỷ niệm Polaroid!'
      : snapshot.photoSnapped
        ? '📸 Đang lưu ảnh Polaroid...'
        : `📸 Bấm 1–4 / Space tạo dáng trên bục! Chụp ảnh sau ${Math.max(1, secs)}s...`;
    this.lastPolaroidStatus = polaroidStatus.textContent;

    const polaroidImg = document.createElement('img');
    polaroidImg.className = `ap-polaroid-img${this.polaroidDataUrl ? '' : ' ap-hidden'}`;
    polaroidImg.alt = 'Ảnh kỷ niệm Polaroid Fluffy Brawl';
    if (this.polaroidDataUrl) {
      polaroidImg.src = this.polaroidDataUrl;
    }

    const polaroidDownload = document.createElement('a');
    polaroidDownload.className = `ap-btn ap-btn-blue ap-btn-sm ap-polaroid-dl${this.polaroidDataUrl ? '' : ' ap-hidden'}`;
    polaroidDownload.textContent = '📸 Tải Ảnh Polaroid';
    const initExt = this.polaroidDataUrl?.startsWith('data:image/jpeg') ? 'jpg' : 'png';
    polaroidDownload.download = `fluffy-brawl-podium-${Date.now()}.${initExt}`;
    if (this.polaroidDataUrl) {
      polaroidDownload.href = this.polaroidDataUrl;
    }

    this.polaroidBoxEl = polaroidBox;
    this.polaroidStatusEl = polaroidStatus;
    this.polaroidImgEl = polaroidImg;
    this.polaroidDownloadEl = polaroidDownload;
    polaroidBox.append(polaroidStatus, polaroidImg, polaroidDownload);
    this.matchEndEl.appendChild(polaroidBox);

    const mapVoteBox = document.createElement('div');
    mapVoteBox.className = 'ap-mapvote-box ap-hidden';
    this.mapVoteBoxEl = mapVoteBox;
    this.mapVoteHeadEl = null;
    this.mapVoteQuickBtn = null;
    this.mapVoteCards.clear();
    this.lastMapVoteOptionsKey = '';
    this.lastMapVoteKey = '';
    this.matchEndEl.appendChild(mapVoteBox);
    this.syncMapVoteUI(snapshot.mapVote);

    const actions = document.createElement('div');
    actions.className = 'ap-match-end-actions';

    const playAgainBtn = document.createElement('button');
    playAgainBtn.type = 'button';
    playAgainBtn.className = 'ap-btn ap-btn-green';
    playAgainBtn.textContent = '🔄 Chơi Lại';
    playAgainBtn.addEventListener('click', () => this.callbacks.onPlayAgain());

    const homeBtn = document.createElement('button');
    homeBtn.type = 'button';
    homeBtn.className = 'ap-btn ap-btn-yellow';
    homeBtn.textContent = this.isMultiplayerMatch ? '🏠 Rời Phòng' : '🏠 Về Trang Chủ';
    homeBtn.addEventListener('click', () => this.callbacks.onLeaveMatch());

    actions.append(playAgainBtn, homeBtn);
    this.matchEndEl.appendChild(actions);

    if (snapshot.sessionLeaderboard && snapshot.sessionLeaderboard.length > 0) {
      const lbOpenBtn = document.createElement('button');
      lbOpenBtn.type = 'button';
      lbOpenBtn.className = 'ap-btn ap-btn-blue ap-btn-sm';
      lbOpenBtn.style.width = '100%';
      lbOpenBtn.textContent = '🏆 Bảng Xếp Hạng Buổi Chơi';
      lbOpenBtn.addEventListener('click', () =>
        this.openLeaderboardModal(snapshot.sessionLeaderboard ?? [])
      );
      this.matchEndEl.appendChild(lbOpenBtn);
    }
  }

  private buildSoloPauseOverlay(): HTMLElement {
    const overlay = document.createElement('div');
    overlay.className = 'ap-pause-overlay ap-hidden';

    const card = document.createElement('div');
    card.className = 'ap-card ap-pause-card';

    const title = document.createElement('div');
    title.className = 'ap-pause-title';
    title.textContent = '⏸️ Tạm Dừng';

    const diffBox = document.createElement('div');
    diffBox.className = 'ap-pause-diff-box';
    const diffLbl = document.createElement('span');
    diffLbl.className = 'ap-label';
    diffLbl.textContent = 'Độ khó Bot AI';
    const diffPills = this.makePillSelector<BotDifficulty>(
      BOT_DIFFICULTY_IDS.map((id) => ({
        value: id,
        label: `${BOT_DIFFICULTIES[id].emoji} ${BOT_DIFFICULTIES[id].name}`,
      })),
      normalizeBotDifficulty(this.botDifficulty),
      (val) => {
        this.botDifficulty = val;
        this.callbacks.onChangeSoloDifficulty(val);
      }
    );
    diffPills.classList.add('ap-diff-pill-group');
    this.pauseDiffGroupEl = diffPills;
    diffBox.append(diffLbl, diffPills);

    const actions = document.createElement('div');
    actions.className = 'ap-pause-actions';

    const resumeBtn = document.createElement('button');
    resumeBtn.type = 'button';
    resumeBtn.className = 'ap-btn ap-btn-green ap-btn-lg';
    resumeBtn.textContent = '▶ Tiếp Tục';
    resumeBtn.addEventListener('click', () => this.callbacks.onResumeSolo());

    const restartBtn = document.createElement('button');
    restartBtn.type = 'button';
    restartBtn.className = 'ap-btn ap-btn-yellow';
    restartBtn.textContent = '🔄 Đấu Lại Ván Mới';
    restartBtn.addEventListener('click', () => this.callbacks.onRestartSolo());

    const homeBtn = document.createElement('button');
    homeBtn.type = 'button';
    homeBtn.className = 'ap-btn ap-btn-red';
    homeBtn.textContent = '🏠 Về Trang Chủ';
    homeBtn.addEventListener('click', () => this.callbacks.onLeaveMatch());

    actions.append(resumeBtn, restartBtn, homeBtn);
    card.append(title, diffBox, actions);
    overlay.appendChild(card);
    return overlay;
  }

  syncSpectatorItem(item: SpectatorItemType): void {
    this.selectedSpectatorItem = item;
    for (const [id, btn] of this.spectatorItemButtons.entries()) {
      btn.classList.toggle('is-active', id === item);
    }
    this.syncSpectatorPunchIcon();
  }

  private syncSpectatorPunchIcon(): void {
    if (!this.touchPunchBtn) return;
    if (!this.lastSpectatorActive) {
      if (this.touchPunchIconEl) {
        this.touchPunchIconEl.textContent = '🥊';
      } else {
        this.touchPunchBtn.textContent = '🥊';
      }
      if (this.touchPunchLabelEl) {
        this.touchPunchLabelEl.textContent = 'Đấm';
      }
      return;
    }
    const meta = SPECTATOR_ITEMS.find((s) => s.id === this.selectedSpectatorItem);
    if (this.touchPunchIconEl) {
      this.touchPunchIconEl.textContent = meta?.emoji ?? '🍅';
    } else {
      this.touchPunchBtn.textContent = meta?.emoji ?? '🍅';
    }
    if (this.touchPunchLabelEl) {
      this.touchPunchLabelEl.textContent = 'Ném';
    }
  }

  private syncMapVoteUI(mapVote: MapVoteSnapshot | null | undefined): void {
    const box = this.mapVoteBoxEl;
    if (!box) return;
    if (!mapVote || !mapVote.options || mapVote.options.length === 0) {
      if (this.lastMapVoteKey !== '') {
        this.lastMapVoteOptionsKey = '';
        this.lastMapVoteKey = '';
        this.mapVoteCurrentWinner = null;
        box.classList.add('ap-hidden');
      }
      return;
    }

    const optionsKey = mapVote.options.join('|');
    if (optionsKey !== this.lastMapVoteOptionsKey) {
      this.lastMapVoteOptionsKey = optionsKey;
      this.lastMapVoteKey = '';
      this.mapVoteCards.clear();
      box.innerHTML = '';

      const head = document.createElement('div');
      head.className = 'ap-mapvote-head';
      this.mapVoteHeadEl = head;

      const grid = document.createElement('div');
      grid.className = 'ap-mapvote-grid';

      for (const mapId of mapVote.options) {
        const meta = MAPS[mapId];
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'ap-mapvote-card';

        const emojiEl = document.createElement('span');
        emojiEl.className = 'ap-mapvote-emoji';
        emojiEl.textContent = MAP_EMOJI[mapId];

        const nameEl = document.createElement('span');
        nameEl.className = 'ap-mapvote-name';
        nameEl.textContent = meta.name;

        const votesEl = document.createElement('span');
        votesEl.className = 'ap-mapvote-votes';
        votesEl.textContent = 'Chọn';

        btn.append(emojiEl, nameEl, votesEl);
        btn.addEventListener('click', () => {
          btn.blur();
          this.callbacks.onVoteMap?.(mapId);
        });
        this.mapVoteCards.set(mapId, { btn, votesEl });
        grid.appendChild(btn);
      }

      const quickBtn = document.createElement('button');
      quickBtn.type = 'button';
      quickBtn.className = 'ap-btn ap-btn-blue ap-btn-sm ap-mapvote-quick ap-hidden';
      quickBtn.addEventListener('click', () => {
        quickBtn.blur();
        if (this.mapVoteCurrentWinner) {
          this.callbacks.onLaunchVotedMap?.(this.mapVoteCurrentWinner);
        }
      });
      this.mapVoteQuickBtn = quickBtn;

      box.append(head, grid, quickBtn);
      box.classList.remove('ap-hidden');
    }

    const secs = Math.max(0, Math.ceil(mapVote.countdown));
    const voteEntries = Object.entries(mapVote.votesByPlayerId)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${k}:${v}`)
      .join(',');
    const mvKey = `${optionsKey}|${voteEntries}|${secs}|${mapVote.winnerMap ?? ''}`;
    if (mvKey === this.lastMapVoteKey) return;
    this.lastMapVoteKey = mvKey;
    this.mapVoteCurrentWinner = mapVote.winnerMap;

    const counts = new Map<MapId, number>();
    for (const mapId of mapVote.options) counts.set(mapId, 0);
    for (const votedMap of Object.values(mapVote.votesByPlayerId)) {
      counts.set(votedMap, (counts.get(votedMap) ?? 0) + 1);
    }
    let maxVotes = 0;
    for (const count of counts.values()) {
      if (count > maxVotes) maxVotes = count;
    }
    const localVote = this.localPlayerId ? mapVote.votesByPlayerId[this.localPlayerId] : undefined;

    if (this.mapVoteHeadEl) {
      this.mapVoteHeadEl.textContent = mapVote.winnerMap
        ? `🏆 Đã chọn: ${MAP_EMOJI[mapVote.winnerMap]} ${MAPS[mapVote.winnerMap].name}!`
        : `🗺️ Chọn đấu trường tiếp theo (${secs}s)`;
    }

    for (const [mapId, card] of this.mapVoteCards.entries()) {
      const votes = counts.get(mapId) ?? 0;
      const isWinner = mapVote.winnerMap === mapId;
      const isLeading = !mapVote.winnerMap && maxVotes > 0 && votes === maxVotes;
      card.btn.classList.toggle('is-voted', localVote === mapId);
      card.btn.classList.toggle('is-leading', isLeading);
      card.btn.classList.toggle('is-winner', isWinner);
      card.btn.disabled = Boolean(mapVote.winnerMap);
      card.votesEl.textContent = isWinner
        ? `🏆 Thắng (${votes})`
        : votes > 0
          ? `${votes} phiếu`
          : 'Chọn';
    }

    if (this.mapVoteQuickBtn) {
      const showQuick = Boolean(mapVote.winnerMap && !this.isMultiplayerMatch);
      this.mapVoteQuickBtn.classList.toggle('ap-hidden', !showQuick);
      if (showQuick && mapVote.winnerMap) {
        this.mapVoteQuickBtn.textContent = `🚀 Đấu ngay: ${MAPS[mapVote.winnerMap].name}!`;
      }
    }
  }

  private getSignatureMapForMode(mode: GameMode | SoloMode): MapId | null {
    if (mode === 'soccer') return 'stadium';
    if (mode === 'candy_heist') return 'candy_factory';
    if (mode === 'hockey') return 'ice_rink';
    if (mode === 'obstacle_race') return 'gauntlet';
    if (mode === 'plaza') return 'plaza';
    return null;
  }

  private makeSelectControl<T extends string>(
    options: Array<{ value: T; label: string }>,
    current: T,
    onChange: (value: T) => void
  ): HTMLSelectElement {
    const select = document.createElement('select');
    select.className = 'ap-select';
    for (const opt of options) {
      const optionEl = document.createElement('option');
      optionEl.value = opt.value;
      optionEl.textContent = opt.label;
      if (opt.value === current) {
        optionEl.selected = true;
      }
      select.appendChild(optionEl);
    }
    select.value = current;
    select.addEventListener('change', () => {
      onChange(select.value as T);
    });
    return select;
  }

  private syncSoloBotCountUI(): void {
    const hidePills = this.soloMode === 'duel' || this.soloMode === 'dojo';
    if (this.soloBotCountPillsEl) {
      this.soloBotCountPillsEl.classList.toggle('ap-hidden', hidePills);
    }
    if (this.soloBossBadgeEl) {
      const pill = this.soloBossBadgeEl.firstElementChild;
      if (pill) {
        pill.textContent = this.soloMode === 'dojo' ? '🥋 2 Bù nhìn' : '⚔️ 1 Boss';
      }
      this.soloBossBadgeEl.classList.toggle('ap-hidden', !hidePills);
    }
    if (this.soloBossRowEl) {
      this.soloBossRowEl.classList.toggle('ap-hidden', this.soloMode !== 'boss_raid');
    }
    if (this.soloCrownWrapEl) {
      const hideCrowns =
        this.soloMode === 'boss_raid' ||
        this.soloMode === 'dojo' ||
        this.soloMode === 'plaza' ||
        this.soloMode === 'obstacle_race';
      this.soloCrownWrapEl.classList.toggle('ap-hidden', hideCrowns);
    }
    if (this.soloMapSelectEl) {
      const locked =
        this.soloMode === 'boss_raid' || this.getSignatureMapForMode(this.soloMode) !== null;
      this.soloMapSelectEl.disabled = locked;
      this.soloMapSelectEl.title = locked
        ? 'Chế độ này tự động dùng đấu trường đặc trưng riêng'
        : 'Chọn đấu trường cho trận đấu';
    }
    if (this.soloCoopBtn) {
      const isDojo = this.soloMode === 'dojo';
      this.soloCoopBtn.disabled = isDojo;
      this.soloCoopBtn.classList.toggle('is-active', !isDojo && this.localCoop);
      this.soloCoopBtn.title = isDojo
        ? 'Dojo luyện tập chỉ hỗ trợ 1 người chơi'
        : 'Chơi 2 người cùng máy (P1: WASD · P2: Phím Mũi Tên)';
    }
    if (this.soloP2RowEl) {
      this.soloP2RowEl.classList.toggle('ap-hidden', !this.localCoop || this.soloMode === 'dojo');
    }
  }

  private syncCustomRulesBtn(btn: HTMLButtonElement | null, rules: CustomMatchRules): void {
    if (!btn) return;
    let diffCount = 0;
    if (rules.oneHitKo !== DEFAULT_CUSTOM_RULES.oneHitKo) diffCount += 1;
    if (rules.knockbackMult !== DEFAULT_CUSTOM_RULES.knockbackMult) diffCount += 1;
    if (rules.gravityPreset !== DEFAULT_CUSTOM_RULES.gravityPreset) diffCount += 1;
    if (rules.weaponRate !== DEFAULT_CUSTOM_RULES.weaponRate) diffCount += 1;
    if (rules.enablePoisonFog !== DEFAULT_CUSTOM_RULES.enablePoisonFog) diffCount += 1;
    if (rules.enableChaos !== DEFAULT_CUSTOM_RULES.enableChaos) diffCount += 1;
    if (rules.enableColdSwim !== DEFAULT_CUSTOM_RULES.enableColdSwim) diffCount += 1;
    if ((rules.enableUltimates ?? true) !== DEFAULT_CUSTOM_RULES.enableUltimates) diffCount += 1;
    btn.classList.toggle('is-active', diffCount > 0);
    btn.textContent = diffCount > 0 ? `⚙️ Luật (${diffCount})` : '⚙️ Luật';
    btn.title = 'Tùy chỉnh Luật Chơi (1-Hit KO, 2x Lực đẩy, Trọng lực, Vũ khí, Tuyệt chiêu...)';
  }

  private buildPlazaHud(): HTMLElement {
    const hud = document.createElement('div');
    hud.className = 'ap-plaza-hud';
    const votes = document.createElement('div');
    votes.className = 'ap-plaza-votes';
    const prompt = document.createElement('div');
    prompt.className = 'ap-plaza-prompt';
    prompt.textContent =
      '🏃 Đi dạo Quảng Trường 3D · Đứng lên ô sáng để chọn Map · Gần Máy Gacha bấm E/F/J!';
    hud.append(votes, prompt);
    this.plazaHudEl = hud;
    this.plazaVotesEl = votes;
    this.plazaPromptEl = prompt;
    this.lastPlazaKey = '';
    return hud;
  }

  private buildDojoPalette(): HTMLElement {
    const card = document.createElement('div');
    card.className = 'ap-card ap-dojo-palette ap-hidden';
    const title = document.createElement('div');
    title.className = 'ap-dojo-title';
    title.textContent = '🥋 Triệu hồi Vũ khí (Dojo)';
    const grid = document.createElement('div');
    grid.className = 'ap-dojo-grid';
    for (const w of WEAPON_TYPES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ap-pill-choice ap-dojo-btn';
      btn.textContent = `${WEAPON_ICONS[w]} ${WEAPONS[w].name}`;
      btn.addEventListener('click', () => {
        btn.blur();
        this.callbacks.onDojoSpawnWeapon?.(w);
      });
      grid.appendChild(btn);
    }
    card.append(title, grid);
    return card;
  }

  private openModal(
    title: string,
    renderBody: (body: HTMLElement) => void,
    onClose?: () => void
  ): void {
    this.closeModal();
    this.modalHostEl.innerHTML = '';
    this.modalCloseCleanup = onClose ?? null;

    const backdrop = document.createElement('div');
    backdrop.className = 'ap-modal-backdrop';
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) {
        this.closeModal();
      }
    });

    const panel = document.createElement('div');
    panel.className = 'ap-card ap-modal-panel';

    const head = document.createElement('div');
    head.className = 'ap-modal-head';
    const titleEl = document.createElement('div');
    titleEl.className = 'ap-modal-title';
    titleEl.textContent = title;
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'ap-btn ap-btn-red ap-btn-xs';
    closeBtn.textContent = '✕ Đóng';
    closeBtn.addEventListener('click', () => this.closeModal());
    head.append(titleEl, closeBtn);

    const body = document.createElement('div');
    body.className = 'ap-modal-body';

    panel.append(head, body);
    backdrop.appendChild(panel);
    this.modalHostEl.appendChild(backdrop);
    this.modalHostEl.classList.remove('ap-hidden');
    renderBody(body);

    const escHandler = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        this.closeModal();
      }
    };
    this.modalKeyListener = escHandler;
    window.addEventListener('keydown', escHandler);
  }

  private closeModal(): void {
    if (this.modalKeyListener) {
      window.removeEventListener('keydown', this.modalKeyListener);
      this.modalKeyListener = null;
    }
    if (this.modalCloseCleanup) {
      this.modalCloseCleanup();
      this.modalCloseCleanup = null;
    }
    this.modalHostEl.innerHTML = '';
    this.modalHostEl.classList.add('ap-hidden');
  }

  private openRewardsModal(onClose?: () => void): void {
    let lastRoll: CapsuleRollResult | null = null;
    let lastGift: GiftBoxRewardResult | null = null;
    this.openModal('🎁 Nhiệm Vụ, Hồ Sơ & Quà Giáng Sinh', (body) => {
      const renderContent = (): void => {
        body.innerHTML = '';
        const state = this.progression;
        const { unlockAll } = this.profileSummary;
        const rank = getRankInfo(state.xp);
        const rankPct = Math.min(100, Math.max(0, Math.round(rank.progressRatio * 100)));

        // 0. Rank Level, Tier & Career Profile Card
        const rankCard = document.createElement('div');
        rankCard.className = 'ap-modal-subcard ap-rank-hero-card';
        const favAnimal = ANIMALS[getFavoriteAnimal(state.career, this.selectedAnimal)];
        const matches = state.totals.matches;
        const winRate = matches > 0 ? Math.round((state.totals.wins / matches) * 100) : 0;

        rankCard.innerHTML = `
          <div class="ap-rank-top-row">
            <div class="ap-rank-tier-pill">${rank.tierEmoji} Cấp ${rank.level} · ${this.escapeHtml(rank.tierName)}</div>
            <div class="ap-coin-pill">⭐ ${state.starCoins} Xu Sao</div>
          </div>
          <div class="ap-rank-xp-meta">
            <span>Tổng XP: ${rank.totalXp}</span>
            <span>${rank.currentXp}/${rank.nextLevelXp} XP tới cấp ${rank.level + 1}</span>
          </div>
          <div class="ap-rank-track"><div class="ap-rank-fill" style="width:${rankPct}%"></div></div>
          <div class="ap-career-grid">
            <div class="ap-career-stat"><strong>${matches}</strong><span>Trận</span></div>
            <div class="ap-career-stat"><strong>${winRate}%</strong><span>Tỉ lệ thắng</span></div>
            <div class="ap-career-stat"><strong>${state.totals.kos}</strong><span>Hạ gục KO</span></div>
            <div class="ap-career-stat"><strong>${favAnimal.emoji} ${this.escapeHtml(favAnimal.name)}</strong><span>Thú cưng</span></div>
            <div class="ap-career-stat"><strong>${state.career?.cratesBroken ?? 0}</strong><span>Hộp quà đập</span></div>
            <div class="ap-career-stat"><strong>${state.career?.bossesDefeated ?? 0}</strong><span>Boss đã hạ</span></div>
            <div class="ap-career-stat"><strong>x${state.career?.highestCombo ?? 0}</strong><span>Combo max</span></div>
          </div>
        `;
        body.appendChild(rankCard);

        // 1. Daily Christmas Quests (3)
        if (state.dailyQuests && state.dailyQuests.length > 0) {
          const questTitle = document.createElement('div');
          questTitle.className = 'ap-modal-sec-title';
          questTitle.textContent = '🎄 Nhiệm Vụ Giáng Sinh Hôm Nay';
          const questList = document.createElement('div');
          questList.className = 'ap-quest-list';
          for (const q of state.dailyQuests) {
            const pct = Math.min(100, Math.max(0, Math.round((q.progress / Math.max(1, q.target)) * 100)));
            const ready = !q.claimed && q.progress >= q.target;
            const row = document.createElement('div');
            row.className = `ap-quest-row${q.claimed ? ' is-claimed' : ready ? ' is-ready' : ''}`;

            const info = document.createElement('div');
            info.className = 'ap-quest-info';
            info.innerHTML = `
              <div class="ap-quest-head">
                <span>${q.emoji} ${this.escapeHtml(q.title)}</span>
                <span class="ap-quest-prog">${Math.min(q.progress, q.target)}/${q.target}</span>
              </div>
              <div class="ap-quest-track"><div class="ap-quest-fill" style="width:${pct}%"></div></div>
              <div class="ap-quest-reward">Thưởng: +${q.rewardCoins} ⭐ · +${q.rewardXp} XP</div>
            `;

            const claimBtn = document.createElement('button');
            claimBtn.type = 'button';
            claimBtn.className = `ap-btn ap-btn-xs ${q.claimed ? '' : ready ? 'ap-btn-green' : 'ap-btn-yellow'}`;
            claimBtn.textContent = q.claimed ? '✅ Đã nhận' : ready ? '🎁 Nhận quà' : 'Chưa xong';
            claimBtn.disabled = !ready;
            claimBtn.addEventListener('click', () => {
              if (claimBtn.disabled || !this.callbacks.onClaimDailyQuest) return;
              claimBtn.disabled = true;
              const claimRes = this.callbacks.onClaimDailyQuest(q.id);
              this.progression = claimRes.state;
              this.syncProgression(claimRes.state);
              renderContent();
            });

            row.append(info, claimBtn);
            questList.appendChild(row);
          }
          body.append(questTitle, questList);
        }

        // 2. Christmas Gift Box + Prize Capsule
        const gachaCard = document.createElement('div');
        gachaCard.className = 'ap-modal-subcard ap-gacha-box';

        const giftBtn = document.createElement('button');
        giftBtn.type = 'button';
        giftBtn.className = 'ap-btn ap-btn-red ap-btn-sm';
        giftBtn.textContent = `🎁 Mở Hộp Quà Noel · ${CAPSULE_COST} ⭐`;
        giftBtn.disabled = state.starCoins < CAPSULE_COST;
        giftBtn.addEventListener('click', () => {
          if (!this.callbacks.onOpenGiftBox) return;
          lastRoll = null;
          lastGift = this.callbacks.onOpenGiftBox(CAPSULE_COST);
          this.progression = lastGift.state;
          this.syncProgression(lastGift.state);
          renderContent();
        });

        const rollBtn = document.createElement('button');
        rollBtn.type = 'button';
        rollBtn.className = 'ap-btn ap-btn-green ap-btn-sm';
        rollBtn.textContent = `🎰 Quay Quà · ${CAPSULE_COST} ⭐`;
        rollBtn.disabled = state.starCoins < CAPSULE_COST;
        rollBtn.addEventListener('click', () => {
          if (!this.callbacks.onRollCapsule) return;
          lastGift = null;
          lastRoll = this.callbacks.onRollCapsule();
          this.progression = lastRoll.state;
          this.syncProgression(lastRoll.state);
          renderContent();
        });
        gachaCard.append(giftBtn, rollBtn);

        if (lastGift && lastGift.ok) {
          const reveal = document.createElement('div');
          reveal.className = 'ap-gacha-reveal';
          reveal.textContent =
            lastGift.kind === 'coins'
              ? `🎄 BÙM! Nhận ${lastGift.emoji} ${lastGift.label}`
              : `🎉 Mở Hộp Quà Noel nhận mới: ${lastGift.emoji} ${lastGift.label}!`;
          gachaCard.appendChild(reveal);
        } else if (lastRoll && lastRoll.ok) {
          const reveal = document.createElement('div');
          reveal.className = 'ap-gacha-reveal';
          reveal.textContent = lastRoll.isDuplicate
            ? `✨ Trùng ${lastRoll.emoji} ${lastRoll.label} — Hoàn lại +${lastRoll.refundCoins} ⭐!`
            : `🎉 Mở khóa mới: ${lastRoll.emoji} ${lastRoll.label}!`;
          gachaCard.appendChild(reveal);
        }
        body.appendChild(gachaCard);

        // 2. Trails
        const trailTitle = document.createElement('div');
        trailTitle.className = 'ap-modal-sec-title';
        trailTitle.textContent = '✨ Vệt Chạy (Trails)';
        const trailGrid = document.createElement('div');
        trailGrid.className = 'ap-cosmetic-grid';
        for (const id of TRAIL_IDS) {
          const meta = TRAILS[id];
          const owned = Boolean(unlockAll || id === 'none' || state.unlockedTrails.includes(id));
          const equipped = state.equippedTrail === id;
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = `ap-cosmetic-btn${equipped ? ' is-active' : ''}${owned ? '' : ' is-locked'}`;
          const grad =
            meta.colors.length > 1
              ? `linear-gradient(90deg, ${meta.colors.join(', ')})`
              : meta.colors[0];
          btn.innerHTML = `<span class="ap-trail-dot" style="background:${grad}"></span><span>${owned ? meta.emoji : '🔒'} ${this.escapeHtml(meta.name)}</span>`;
          btn.title = meta.description;
          btn.addEventListener('click', () => {
            if (!owned) {
              this.showErrorToast('🔒 Quay Quà Gacha (50 ⭐) để mở khóa Vệt chạy này!');
              return;
            }
            this.callbacks.onEquipTrail?.(id);
            renderContent();
          });
          trailGrid.appendChild(btn);
        }
        body.append(trailTitle, trailGrid);

        // 3. Titles
        const titleSec = document.createElement('div');
        titleSec.className = 'ap-modal-sec-title';
        titleSec.textContent = '🏷️ Danh Hiệu (Titles)';
        const titleGrid = document.createElement('div');
        titleGrid.className = 'ap-cosmetic-grid';
        for (const id of TITLE_IDS) {
          const meta = TITLES[id];
          const owned = Boolean(unlockAll || id === 'none' || state.unlockedTitles.includes(id));
          const equipped = state.equippedTitle === id;
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = `ap-cosmetic-btn${equipped ? ' is-active' : ''}${owned ? '' : ' is-locked'}`;
          btn.style.borderColor = equipped ? meta.color : '';
          btn.textContent = `${owned ? meta.emoji : '🔒'} ${meta.name}`;
          btn.addEventListener('click', () => {
            if (!owned) {
              this.showErrorToast('🔒 Quay Quà Gacha (50 ⭐) để mở khóa Danh hiệu này!');
              return;
            }
            this.callbacks.onEquipTitle?.(id);
            renderContent();
          });
          titleGrid.appendChild(btn);
        }
        body.append(titleSec, titleGrid);

        // 4. Achievements (10)
        const achTitle = document.createElement('div');
        achTitle.className = 'ap-modal-sec-title';
        achTitle.textContent = `🏅 Thành Tựu (${state.unlockedAchievements.length}/${ACHIEVEMENT_IDS.length})`;
        const achGrid = document.createElement('div');
        achGrid.className = 'ap-ach-grid';
        for (const id of ACHIEVEMENT_IDS) {
          const meta = ACHIEVEMENTS[id];
          const done = state.unlockedAchievements.includes(id);
          const row = document.createElement('div');
          row.className = `ap-ach-row${done ? ' is-done' : ''}`;
          row.innerHTML = `
            <span class="ap-ach-icon">${done ? meta.emoji : '🔒'}</span>
            <div class="ap-ach-info">
              <div class="ap-ach-name">${this.escapeHtml(meta.name)}</div>
              <div class="ap-ach-desc">${this.escapeHtml(meta.description)}</div>
            </div>
            <span class="ap-ach-reward">${done ? '✅' : `+${meta.rewardCoins}⭐`}</span>
          `;
          achGrid.appendChild(row);
        }
        body.append(achTitle, achGrid);
      };
      renderContent();
    }, onClose);
  }

  private openAlbumModal(): void {
    this.openModal('🖼️ Album Ảnh Polaroid', (body) => {
      const renderPhotos = (): void => {
        body.innerHTML = '';
        const photos = loadPolaroidAlbum();
        const topRow = document.createElement('div');
        topRow.className = 'ap-album-top';
        const countEl = document.createElement('span');
        countEl.textContent = `📸 Đã lưu ${photos.length}/12 ảnh kỷ niệm`;
        topRow.appendChild(countEl);

        if (photos.length > 0) {
          const clearBtn = document.createElement('button');
          clearBtn.type = 'button';
          clearBtn.className = 'ap-btn ap-btn-red ap-btn-xs';
          clearBtn.textContent = '🧹 Xóa tất cả';
          clearBtn.addEventListener('click', () => {
            clearPolaroidAlbum();
            renderPhotos();
          });
          topRow.appendChild(clearBtn);
        }
        body.appendChild(topRow);

        if (photos.length === 0) {
          const empty = document.createElement('div');
          empty.className = 'ap-modal-empty';
          empty.textContent = 'Chưa có ảnh Polaroid nào — hãy thắng trận & đứng trên bục Podium sau 4.8s để chụp tự động!';
          body.appendChild(empty);
          return;
        }

        const grid = document.createElement('div');
        grid.className = 'ap-album-grid';
        for (const p of photos) {
          const card = document.createElement('div');
          card.className = 'ap-album-card';

          const img = document.createElement('img');
          img.className = 'ap-album-img';
          img.src = p.dataUrl;
          img.alt = `${p.winnerName} - ${p.mapName}`;

          const meta = document.createElement('div');
          meta.className = 'ap-album-meta';
          meta.textContent = `👑 ${p.winnerName} · ${p.mapName}`;

          const acts = document.createElement('div');
          acts.className = 'ap-album-acts';
          const dl = document.createElement('a');
          dl.className = 'ap-btn ap-btn-blue ap-btn-xs';
          dl.href = p.dataUrl;
          const albumExt = p.dataUrl.startsWith('data:image/jpeg') ? 'jpg' : 'png';
          dl.download = `fluffy-brawl-${p.createdAt}.${albumExt}`;
          dl.textContent = '⬇️ Tải';
          dl.style.textDecoration = 'none';

          const del = document.createElement('button');
          del.type = 'button';
          del.className = 'ap-btn ap-btn-red ap-btn-xs';
          del.textContent = '🗑️ Xóa';
          del.addEventListener('click', () => {
            deletePolaroidPhoto(p.id);
            renderPhotos();
          });

          acts.append(dl, del);
          card.append(img, meta, acts);
          grid.appendChild(card);
        }
        body.appendChild(grid);
      };
      renderPhotos();
    });
  }

  private openKeybindsModal(): void {
    let draft: KeybindConfig = { ...this.keybinds };
    let listeningField: keyof KeybindConfig | null = null;
    let captureHandler: ((e: KeyboardEvent) => void) | null = null;

    const cleanupCapture = (): void => {
      if (captureHandler) {
        window.removeEventListener('keydown', captureHandler, true);
        captureHandler = null;
      }
      listeningField = null;
    };

    this.openModal('⌨️ Cài Đặt Phím Điều Khiển', (body) => {
      const fields: Array<{ key: keyof KeybindConfig; label: string }> = [
        { key: 'moveUp', label: 'Đi lên' },
        { key: 'moveDown', label: 'Đi xuống' },
        { key: 'moveLeft', label: 'Sang trái' },
        { key: 'moveRight', label: 'Sang phải' },
        { key: 'sprint', label: 'Chạy nhanh' },
        { key: 'jump', label: 'Nhảy / Bám mép' },
        { key: 'punch', label: 'Đấm / Giữ Tụ lực' },
        { key: 'grab', label: 'Túm / Nhặt / Bám cột' },
        { key: 'dropkick', label: 'Đá / Song Phi Cước' },
        { key: 'headbutt', label: 'Húc đầu' },
        { key: 'dodge', label: 'Né nhanh' },
        { key: 'guard', label: 'Khiên / Phản đòn' },
        { key: 'ult', label: 'Tuyệt chiêu (ULT)' },
      ];

      const renderKeys = (): void => {
        if (!this.modalHostEl.contains(body)) {
          cleanupCapture();
          return;
        }
        body.innerHTML = '';

        // Preset Switcher (Brawler Default vs Office) + Mouse Cheat-Sheet
        const presetWrap = document.createElement('div');
        presetWrap.className = 'ap-preset-bar';
        const partyBtn = document.createElement('button');
        partyBtn.type = 'button';
        partyBtn.className = `ap-btn ap-btn-sm ap-preset-btn${this.controlPreset === 'brawler' ? ' is-active' : ''}`;
        partyBtn.textContent = '🐾 Chuẩn Đối Kháng (Mặc định)';
        partyBtn.addEventListener('click', () => {
          cleanupCapture();
          this.controlPreset = 'brawler';
          const next = this.callbacks.onSelectControlPreset?.('brawler');
          if (next) {
            draft = { ...next };
            this.keybinds = { ...next };
          }
          this.syncMatchControlsText();
          renderKeys();
        });

        const officeBtn = document.createElement('button');
        officeBtn.type = 'button';
        officeBtn.className = `ap-btn ap-btn-sm ap-preset-btn${this.controlPreset === 'office' ? ' is-active' : ''}`;
        officeBtn.textContent = '🖱️ Dân Văn Phòng (Chuột Phải Ôm)';
        officeBtn.addEventListener('click', () => {
          cleanupCapture();
          this.controlPreset = 'office';
          const next = this.callbacks.onSelectControlPreset?.('office');
          if (next) {
            draft = { ...next };
            this.keybinds = { ...next };
          }
          this.syncMatchControlsText();
          renderKeys();
        });
        presetWrap.append(partyBtn, officeBtn);

        const mouseBadge = document.createElement('div');
        mouseBadge.className = 'ap-mouse-summary-card';
        mouseBadge.innerHTML =
          this.controlPreset === 'brawler'
            ? `<span style="white-space:nowrap"><span class="ap-kbd">WASD</span> Chạy</span> · <span style="white-space:nowrap"><span class="ap-kbd">Shift</span> Tăng tốc</span> · <span style="white-space:nowrap"><span class="ap-kbd">${this.escapeHtml(this.formatKeyCode(draft.jump))}</span> Nhảy</span> · <span style="white-space:nowrap">🖱️ <strong>Trái</strong>/<span class="ap-kbd">${this.escapeHtml(this.formatKeyCode(draft.punch))}</span>: Đấm</span> · <span style="white-space:nowrap">🖱️ <strong>Phải</strong>/<span class="ap-kbd">${this.escapeHtml(this.formatKeyCode(draft.dropkick))}</span>: Đá/Ném</span> · <span style="white-space:nowrap"><span class="ap-kbd">${this.escapeHtml(this.formatKeyCode(draft.grab))}</span>/<span class="ap-kbd">E</span>: Ôm</span> · <span style="white-space:nowrap">🖱️ <strong>Giữa</strong>/<span class="ap-kbd">${this.escapeHtml(this.formatKeyCode(draft.headbutt))}</span>: Húc</span> · <span style="white-space:nowrap"><span class="ap-kbd">Shift+L</span>/<span class="ap-kbd">${this.escapeHtml(this.formatKeyCode(draft.dodge))}</span>: Lăn né</span> · <span style="white-space:nowrap"><span class="ap-kbd">${this.escapeHtml(this.formatKeyCode(draft.guard))}</span>: Đỡ</span> · <span style="white-space:nowrap"><span class="ap-kbd">${this.escapeHtml(this.formatKeyCode(draft.ult))}</span>: ULT</span>`
            : `<span style="white-space:nowrap">🖱️ <strong>Trái</strong>/<span class="ap-kbd">${this.escapeHtml(this.formatKeyCode(draft.punch))}</span>: Đấm/Gồng</span> · <span style="white-space:nowrap">🖱️ <strong>Phải</strong>/<span class="ap-kbd">${this.escapeHtml(this.formatKeyCode(draft.grab))}</span>: Ôm &amp; Nhặt</span> · <span style="white-space:nowrap">🖱️ <strong>Giữa</strong>/<span class="ap-kbd">${this.escapeHtml(this.formatKeyCode(draft.dropkick))}</span>: Đá Bay</span> · <span style="white-space:nowrap"><span class="ap-kbd">${this.escapeHtml(this.formatKeyCode(draft.jump))}</span>: Nhảy</span> · <span style="white-space:nowrap"><span class="ap-kbd">${this.escapeHtml(this.formatKeyCode(draft.headbutt))}</span>: Húc</span> · <span style="white-space:nowrap"><span class="ap-kbd">${this.escapeHtml(this.formatKeyCode(draft.dodge))}</span>: Né</span> · <span style="white-space:nowrap"><span class="ap-kbd">${this.escapeHtml(this.formatKeyCode(draft.guard))}</span>: Đỡ</span> · <span style="white-space:nowrap"><span class="ap-kbd">${this.escapeHtml(this.formatKeyCode(draft.ult))}</span>: ULT</span>`;

        const grid = document.createElement('div');
        grid.className = 'ap-keybind-grid';
        for (const f of fields) {
          const row = document.createElement('div');
          row.className = 'ap-keybind-row';

          const lbl = document.createElement('span');
          lbl.className = 'ap-keybind-lbl';
          lbl.textContent = f.label;

          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = `ap-btn ap-btn-xs${listeningField === f.key ? ' is-active' : ''}`;
          btn.textContent =
            listeningField === f.key ? '⌨️ Nhấn phím...' : this.formatKeyCode(draft[f.key]);
          btn.addEventListener('click', () => {
            cleanupCapture();
            listeningField = f.key;
            renderKeys();
            captureHandler = (e: KeyboardEvent) => {
              e.preventDefault();
              e.stopPropagation();
              if (e.code !== 'Escape') {
                const prevCode = draft[f.key];
                const conflict = fields.find(
                  (other) => other.key !== f.key && draft[other.key] === e.code
                );
                const nextDraft: KeybindConfig = { ...draft, [f.key]: e.code };
                if (conflict) {
                  nextDraft[conflict.key] = prevCode;
                }
                draft = nextDraft;
                this.keybinds = { ...draft };
                this.callbacks.onSaveKeybinds?.(draft);
                this.syncMatchControlsText();
                if (conflict) {
                  this.showInfoToast(
                    `🔁 Đã hoán đổi phím trùng với "${conflict.label}" (${this.formatKeyCode(prevCode)})!`
                  );
                }
              }
              cleanupCapture();
              renderKeys();
            };
            window.addEventListener('keydown', captureHandler, true);
          });

          row.append(lbl, btn);
          grid.appendChild(row);
        }

        const note = document.createElement('div');
        note.className = 'ap-keybind-note';
        note.textContent =
          '👥 Chế độ 2 Người (P2): Mũi Tên di chuyển · Shift Phải chạy · Enter/Numpad0 nhảy · / đấm · . túm · , đá · ; húc · \' né · ] khiên · \\ ULT.';

        const resetBtn = document.createElement('button');
        resetBtn.type = 'button';
        resetBtn.className = 'ap-btn ap-btn-yellow ap-btn-sm';
        resetBtn.textContent = '↺ Khôi phục mặc định (Chuẩn Đối Kháng)';
        resetBtn.addEventListener('click', () => {
          cleanupCapture();
          this.controlPreset = 'brawler';
          const def = this.callbacks.onResetKeybinds?.() ?? { ...DEFAULT_KEYBINDS };
          draft = { ...def };
          this.keybinds = { ...def };
          this.syncMatchControlsText();
          renderKeys();
        });

        body.append(presetWrap, mouseBadge, grid, note, resetBtn);
      };
      renderKeys();
    }, cleanupCapture);
  }

  private async openPublicRoomsModal(): Promise<void> {
    this.openModal('📡 Danh Sách Phòng Đang Mở', (body) => {
      const loadRooms = async (): Promise<void> => {
        body.innerHTML = '<div class="ap-modal-empty">🔄 Đang tải danh sách phòng...</div>';
        const rooms = (await this.callbacks.onFetchPublicRooms?.()) ?? [];
        if (!this.modalHostEl.contains(body)) return;
        body.innerHTML = '';

        const toolbar = document.createElement('div');
        toolbar.className = 'ap-album-top';
        const info = document.createElement('span');
        info.textContent = `Tìm thấy ${rooms.length} phòng đang hoạt động`;
        const refreshBtn = document.createElement('button');
        refreshBtn.type = 'button';
        refreshBtn.className = 'ap-btn ap-btn-blue ap-btn-xs';
        refreshBtn.textContent = '🔄 Làm mới';
        refreshBtn.addEventListener('click', () => {
          void loadRooms();
        });
        toolbar.append(info, refreshBtn);
        body.appendChild(toolbar);

        if (rooms.length === 0) {
          const empty = document.createElement('div');
          empty.className = 'ap-modal-empty';
          empty.textContent = 'Chưa có phòng công khai nào — Hãy bấm "Tạo Phòng Mới" để mời bạn bè!';
          body.appendChild(empty);
          return;
        }

        const list = document.createElement('div');
        list.className = 'ap-room-list';
        for (const r of rooms) {
          const row = document.createElement('div');
          row.className = 'ap-room-row';

          const modeMeta = GAME_MODES[r.gameMode];
          const mapLabel = r.map === 'random' ? '🎲 Ngẫu nhiên' : `${MAP_EMOJI[r.map]} ${MAPS[r.map].name}`;
          const infoCol = document.createElement('div');
          infoCol.className = 'ap-room-info';
          infoCol.innerHTML = `
            <div class="ap-room-title"><strong>${this.escapeHtml(r.roomCode)}</strong> · Chủ phòng: ${this.escapeHtml(r.hostName)}</div>
            <div class="ap-room-sub">${modeMeta.emoji} ${this.escapeHtml(modeMeta.name)} · ${this.escapeHtml(mapLabel)} · 👥 ${r.playerCount}/${r.maxFighters}${r.spectatorCount > 0 ? ` (+${r.spectatorCount} 👀)` : ''} · ${r.phase === 'playing' ? '⚔️ Đang đấu' : '⏳ Đang chờ'}</div>
          `;

          const joinBtn = document.createElement('button');
          joinBtn.type = 'button';
          joinBtn.className = 'ap-btn ap-btn-green ap-btn-xs';
          joinBtn.textContent = '🚀 Vào Ngay';
          joinBtn.addEventListener('click', () => {
            this.closeModal();
            this.callbacks.onJoinRoom({
              roomCode: r.roomCode,
              name: this.getCleanName(),
              animal: this.selectedAnimal,
              accessory: this.selectedAccessory,
              loadout: { ...this.selectedLoadout },
              skin: this.selectedSkin,
            });
          });

          row.append(infoCol, joinBtn);
          list.appendChild(row);
        }
        body.appendChild(list);
      };
      void loadRooms();
    });
  }

  private openCustomRulesModal(
    initialRules: CustomMatchRules,
    onApply: (next: CustomMatchRules) => void
  ): void {
    let draft: CustomMatchRules = { ...initialRules };
    this.openModal('⚙️ Luật Chơi Tùy Chỉnh', (body) => {
      const renderRules = (): void => {
        body.innerHTML = '';
        const list = document.createElement('div');
        list.className = 'ap-rules-list';

        const addRow = <T,>(
          label: string,
          opts: Array<{ value: T; label: string }>,
          current: T,
          onSelect: (val: T) => void
        ): void => {
          const row = document.createElement('div');
          row.className = 'ap-rule-row';
          const lbl = document.createElement('span');
          lbl.className = 'ap-rule-lbl';
          lbl.textContent = label;
          const pills = this.makePillSelector<T>(opts, current, onSelect);
          row.append(lbl, pills);
          list.appendChild(row);
        };

        addRow(
          '💥 1 Đấm Đo Ván (1-Hit KO)',
          [
            { value: false, label: 'Tắt' },
            { value: true, label: '⚡ Bật' },
          ],
          draft.oneHitKo,
          (v) => {
            draft.oneHitKo = v;
          }
        );
        addRow(
          '🚀 Lực Đẩy (Knockback)',
          [
            { value: 1 as 1 | 2, label: '1x Chuẩn' },
            { value: 2 as 1 | 2, label: '2x Siêu Bay' },
          ],
          draft.knockbackMult,
          (v) => {
            draft.knockbackMult = v;
          }
        );
        addRow(
          '🌙 Trọng Lực',
          [
            { value: 'low' as const, label: '🌙 Mặt Trăng' },
            { value: 'normal' as const, label: '🌍 Chuẩn' },
            { value: 'heavy' as const, label: '🪨 Siêu Nặng' },
          ],
          draft.gravityPreset,
          (v) => {
            draft.gravityPreset = v;
          }
        );
        addRow(
          '🍳 Tần Suất Vũ Khí',
          [
            { value: 'off' as const, label: '🚫 Tắt' },
            { value: 'normal' as const, label: '⚖️ Chuẩn' },
            { value: 'rain' as const, label: '🌧️ Mưa Vũ Khí' },
          ],
          draft.weaponRate,
          (v) => {
            draft.weaponRate = v;
          }
        );
        addRow(
          '☠️ Vòng Bo Khí Độc (28s cuối)',
          [
            { value: true, label: 'Bật' },
            { value: false, label: 'Tắt' },
          ],
          draft.enablePoisonFog,
          (v) => {
            draft.enablePoisonFog = v;
          }
        );
        addRow(
          '🌪️ Biến Cố Hỗn Loạn',
          [
            { value: true, label: 'Bật' },
            { value: false, label: 'Tắt' },
          ],
          draft.enableChaos,
          (v) => {
            draft.enableChaos = v;
          }
        );
        addRow(
          '🥶 Bơi Nước Lạnh & Hạ Thân Nhiệt',
          [
            { value: true, label: 'Bật' },
            { value: false, label: 'Tắt' },
          ],
          draft.enableColdSwim,
          (v) => {
            draft.enableColdSwim = v;
          }
        );
        addRow(
          '⚡ Bật Tuyệt Chiêu Riêng (ULT)',
          [
            { value: true, label: '⚡ Bật' },
            { value: false, label: 'Tắt' },
          ],
          draft.enableUltimates ?? true,
          (v) => {
            draft.enableUltimates = v;
          }
        );

        const acts = document.createElement('div');
        acts.className = 'ap-match-end-actions';
        const resetBtn = document.createElement('button');
        resetBtn.type = 'button';
        resetBtn.className = 'ap-btn ap-btn-yellow ap-btn-sm';
        resetBtn.textContent = '↺ Mặc định';
        resetBtn.addEventListener('click', () => {
          draft = { ...DEFAULT_CUSTOM_RULES };
          renderRules();
        });

        const applyBtn = document.createElement('button');
        applyBtn.type = 'button';
        applyBtn.className = 'ap-btn ap-btn-green ap-btn-sm';
        applyBtn.textContent = '✅ Áp dụng';
        applyBtn.addEventListener('click', () => {
          onApply(draft);
          this.closeModal();
        });

        acts.append(resetBtn, applyBtn);
        body.append(list, acts);
      };
      renderRules();
    });
  }

  private openLeaderboardModal(entries: SessionLeaderEntry[]): void {
    this.openModal('🏆 Bảng Xếp Hạng Buổi Chơi', (body) => {
      if (!entries || entries.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'ap-modal-empty';
        empty.textContent = 'Chưa có thống kê trận đấu trong phòng này — Chơi xong 1 trận sẽ cập nhật ngay!';
        body.appendChild(empty);
        return;
      }
      const sorted = [...entries].sort((a, b) => {
        if (b.points !== a.points) return b.points - a.points;
        if (b.wins !== a.wins) return b.wins - a.wins;
        return b.kos - a.kos;
      });
      const list = document.createElement('div');
      list.className = 'ap-lb-list';
      sorted.forEach((e, idx) => {
        const row = document.createElement('div');
        row.className = `ap-lb-row${idx === 0 ? ' rank-1' : ''}`;
        const meta = ANIMALS[normalizeAnimalId(e.animal)];
        row.innerHTML = `
          <span class="ap-lb-rank">#${idx + 1}</span>
          <span class="ap-lb-name">${meta.emoji} ${this.escapeHtml(e.name)}${e.winStreak >= 2 ? ` 🔥${e.winStreak}` : ''}</span>
          <span class="ap-lb-stat">👑 ${e.wins}</span>
          <span class="ap-lb-stat">💥 ${e.kos}</span>
          <span class="ap-lb-stat">🤪 ${e.selfBonks}</span>
          <span class="ap-lb-pts">${e.points}đ</span>
        `;
        list.appendChild(row);
      });
      body.appendChild(list);
    });
  }

  private buildMatchControlsHtml(): string {
    const k = this.keybinds;
    const mv = `${this.escapeHtml(this.formatKeyCode(k.moveUp))}${this.escapeHtml(this.formatKeyCode(k.moveLeft))}${this.escapeHtml(this.formatKeyCode(k.moveDown))}${this.escapeHtml(this.formatKeyCode(k.moveRight))}`;
    const ultKey = this.escapeHtml(this.formatKeyCode(k.ult));
    const p2Suffix = this.matchLocalCoop
      ? ` <span class="ap-p2-controls-sep">|</span> <strong>👥 P2:</strong> <span class="ap-kbd">↑↓←→</span> Chạy · <span class="ap-kbd">Enter</span> Nhảy · <span class="ap-kbd">/</span> Đấm · <span class="ap-kbd">.</span> Ôm · <span class="ap-kbd">,</span> Đá · <span class="ap-kbd">;</span> Húc · <span class="ap-kbd">'</span> Né · <span class="ap-kbd">]</span> Đỡ · <span class="ap-kbd">\\</span> ULT`
      : '';
    if (this.controlPreset === 'brawler') {
      return `<span class="ap-kbd">${mv}</span> Chạy · <span class="ap-kbd">Shift</span> Tăng tốc · <span class="ap-kbd">${this.escapeHtml(this.formatKeyCode(k.jump))}</span> Nhảy · <span class="ap-kbd">Trái/${this.escapeHtml(this.formatKeyCode(k.punch))}</span> Đấm · <span class="ap-kbd">Phải/${this.escapeHtml(this.formatKeyCode(k.dropkick))}</span> Đá/Ném · <span class="ap-kbd">${this.escapeHtml(this.formatKeyCode(k.grab))}/E</span> Ôm · <span class="ap-kbd">Giữa/${this.escapeHtml(this.formatKeyCode(k.headbutt))}</span> Húc · <span class="ap-kbd">Shift+L/${this.escapeHtml(this.formatKeyCode(k.dodge))}</span> Lăn né · <span class="ap-kbd">${this.escapeHtml(this.formatKeyCode(k.guard))}</span> Đỡ · <span class="ap-kbd">${ultKey}</span> ULT${p2Suffix}`;
    }
    return `<span class="ap-kbd">Trái/${this.escapeHtml(this.formatKeyCode(k.punch))}</span> Đấm · <span class="ap-kbd">Phải/${this.escapeHtml(this.formatKeyCode(k.grab))}</span> Ôm · <span class="ap-kbd">Giữa/${this.escapeHtml(this.formatKeyCode(k.dropkick))}</span> Đá bay · <span class="ap-kbd">${this.escapeHtml(this.formatKeyCode(k.jump))}</span> Nhảy · <span class="ap-kbd">${this.escapeHtml(this.formatKeyCode(k.headbutt))}</span> Húc · <span class="ap-kbd">${this.escapeHtml(this.formatKeyCode(k.dodge))}</span> Né · <span class="ap-kbd">${this.escapeHtml(this.formatKeyCode(k.guard))}</span> Đỡ · <span class="ap-kbd">${ultKey}</span> ULT${p2Suffix}`;
  }

  private buildFirstHintHtml(): string {
    const k = this.keybinds;
    const mv = `${this.escapeHtml(this.formatKeyCode(k.moveUp))}${this.escapeHtml(this.formatKeyCode(k.moveLeft))}${this.escapeHtml(this.formatKeyCode(k.moveDown))}${this.escapeHtml(this.formatKeyCode(k.moveRight))}`;
    const ultKey = this.escapeHtml(this.formatKeyCode(k.ult));
    if (this.controlPreset === 'brawler') {
      return `💡 <span class="ap-kbd">${mv}</span> Chạy · <span class="ap-kbd">Shift</span> Tăng tốc · <span class="ap-kbd">${this.escapeHtml(this.formatKeyCode(k.jump))}</span> Nhảy · <span class="ap-kbd">Trái/${this.escapeHtml(this.formatKeyCode(k.punch))}</span> Đấm · <span class="ap-kbd">Phải/${this.escapeHtml(this.formatKeyCode(k.dropkick))}</span> Đá/Ném · <span class="ap-kbd">${this.escapeHtml(this.formatKeyCode(k.grab))}/E</span> Ôm · <span class="ap-kbd">${ultKey}</span> ULT · <span class="ap-kbd">P</span> Chụp ảnh!`;
    }
    return `💡 <span class="ap-kbd">${mv}</span> Chạy · <span class="ap-kbd">Trái/${this.escapeHtml(this.formatKeyCode(k.punch))}</span> Đấm · <span class="ap-kbd">Phải/${this.escapeHtml(this.formatKeyCode(k.grab))}</span> Ôm · <span class="ap-kbd">Giữa/${this.escapeHtml(this.formatKeyCode(k.dropkick))}</span> Đá bay · <span class="ap-kbd">${ultKey}</span> ULT · <span class="ap-kbd">P</span> Chụp ảnh!`;
  }

  private syncMatchControlsText(): void {
    if (this.controlsTextEl) {
      this.controlsTextEl.innerHTML = this.buildMatchControlsHtml();
    }
    if (this.controlHintEl) {
      const span = this.controlHintEl.querySelector('span');
      if (span) {
        span.innerHTML = this.buildFirstHintHtml();
      }
    }
  }

  private formatKeyCode(code: string): string {
    if (code.startsWith('Key')) return code.slice(3);
    if (code.startsWith('Digit')) return code.slice(5);
    if (code === 'ShiftLeft') return 'Shift Trái';
    if (code === 'ShiftRight') return 'Shift Phải';
    if (code === 'Space') return 'Space';
    if (code === 'ArrowUp') return '↑';
    if (code === 'ArrowDown') return '↓';
    if (code === 'ArrowLeft') return '←';
    if (code === 'ArrowRight') return '→';
    return code;
  }

  private makeSkinSelector(
    current: SkinId,
    onSelect: (skin: SkinId) => void,
    onPreview?: (skin: SkinId) => void
  ): HTMLElement {
    let active: SkinId = current;
    const strip = document.createElement('div');
    strip.className = 'ap-skin-strip';
    const buttons: Array<{ id: SkinId; btn: HTMLButtonElement }> = [];
    const { wins, kos, unlockAll } = this.profileSummary;

    for (const id of SKIN_IDS) {
      const meta = SKINS[id];
      const unlocked = isSkinUnlocked(id, wins, kos, Boolean(unlockAll));
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `ap-skin-swatch${id === active ? ' is-selected' : ''}${unlocked ? '' : ' is-locked'}`;
      btn.style.background = `linear-gradient(135deg, ${meta.swatch} 0%, ${meta.secondarySwatch} 100%)`;
      btn.textContent = unlocked ? meta.emoji : '🔒';
      btn.title = `${meta.name} (${meta.unlockRule})`;
      btn.setAttribute('aria-label', `${meta.name} - ${meta.unlockRule}`);

      if (onPreview) {
        btn.addEventListener('mouseenter', () => onPreview(id));
        btn.addEventListener('mouseleave', () => onPreview(active));
      }

      btn.addEventListener('click', () => {
        if (!unlocked) {
          this.showErrorToast(`🔒 Mở khóa ${meta.name}: ${meta.unlockRule}`);
          return;
        }
        active = id;
        for (const item of buttons) {
          item.btn.classList.toggle('is-selected', item.id === id);
        }
        onSelect(id);
      });
      buttons.push({ id, btn });
      strip.appendChild(btn);
    }

    return strip;
  }

  private makeAnimalCardElement(id: AnimalId, selected: boolean): HTMLButtonElement {
    const safeId = normalizeAnimalId(id);
    const meta = ANIMALS[safeId];
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `ap-animal-card${selected ? ' is-selected' : ''}`;
    btn.dataset.animal = safeId;
    btn.title = `${meta.name} — ${meta.tagline}`;

    const swatch = document.createElement('span');
    swatch.className = 'ap-animal-swatch';
    swatch.style.background = meta.primaryColor;

    const emoji = document.createElement('span');
    emoji.className = 'ap-animal-emoji';
    emoji.textContent = meta.emoji;

    const name = document.createElement('span');
    name.className = 'ap-animal-name';
    name.textContent = meta.name;

    btn.append(swatch, emoji, name);
    return btn;
  }

  private makeLoadoutSelector(
    current: AccessoryLoadout,
    onChange: (next: AccessoryLoadout) => void,
    extraClass = ''
  ): HTMLElement {
    let active = normalizeLoadout(current);
    const group = document.createElement('div');
    group.className = `ap-pill-group${extraClass ? ` ${extraClass}` : ''}`;
    const buttons: Array<{ id: AccessoryId; btn: HTMLButtonElement }> = [];
    const { wins, kos, unlockAll } = this.profileSummary;

    const isHeadAcc = (id: AccessoryId): boolean =>
      id === 'beanie' || id === 'crown' || id === 'santa_hat' || id === 'reindeer_antlers';

    const isBtnActive = (id: AccessoryId, loadout: AccessoryLoadout): boolean => {
      if (id === 'none') {
        return loadout.head === 'none' && loadout.eyes === 'none' && loadout.back === 'none';
      }
      if (isHeadAcc(id)) return loadout.head === id;
      if (id === 'goggles' || id === 'sunglasses') return loadout.eyes === id;
      return loadout.back === id;
    };

    const syncBtns = (): void => {
      for (const item of buttons) {
        item.btn.classList.toggle('is-active', isBtnActive(item.id, active));
      }
    };

    for (const id of ACCESSORY_IDS) {
      const meta = ACCESSORIES[id];
      const unlocked = isAccessoryUnlocked(id, wins, kos, Boolean(unlockAll));
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `ap-pill-choice${isBtnActive(id, active) ? ' is-active' : ''}${unlocked ? '' : ' is-locked'}`;
      btn.textContent = unlocked ? `${meta.emoji} ${meta.name}` : `🔒 ${meta.name}`;
      btn.title = meta.unlockRule ? `${meta.description} (${meta.unlockRule})` : meta.description;
      btn.addEventListener('click', () => {
        if (!unlocked) {
          this.showErrorToast(`🔒 Mở khóa ${meta.name}: ${meta.unlockRule ?? 'Chơi thêm!'}`);
          return;
        }
        if (id === 'none') {
          active = { ...DEFAULT_LOADOUT };
        } else if (id === 'beanie' || id === 'crown' || id === 'santa_hat' || id === 'reindeer_antlers') {
          active = { ...active, head: active.head === id ? 'none' : id };
        } else if (id === 'goggles' || id === 'sunglasses') {
          active = { ...active, eyes: active.eyes === id ? 'none' : id };
        } else {
          active = { ...active, back: active.back === id ? 'none' : id };
        }
        syncBtns();
        onChange({ ...active });
        if ((id === 'santa_hat' || id === 'reindeer_antlers') && active.head === id) {
          SoundManager.playFestiveChimeActive();
        }
      });
      buttons.push({ id, btn });
      group.appendChild(btn);
    }

    return group;
  }

  private formatLoadoutEmojis(loadout?: AccessoryLoadout, fallback?: AccessoryId): string {
    const resolved = normalizeLoadout(loadout, fallback);
    const icons: string[] = [];
    if (resolved.head !== 'none') icons.push(ACCESSORIES[resolved.head].emoji);
    if (resolved.eyes !== 'none') icons.push(ACCESSORIES[resolved.eyes].emoji);
    if (resolved.back !== 'none') icons.push(ACCESSORIES[resolved.back].emoji);
    return icons.join('');
  }

  private renderLobbyChatMessages(): void {
    const feed = this.lobbyChatFeedEl;
    if (!feed) return;
    feed.innerHTML = '';
    const recent = this.lobbyChatMessages.slice(-3);
    if (recent.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'ap-lobby-chat-empty';
      empty.textContent = '💬 Bấm sticker bên dưới để trò chuyện nhanh!';
      feed.appendChild(empty);
      return;
    }
    for (const msg of recent) {
      const bubble = document.createElement('div');
      bubble.className = 'ap-lobby-chat-msg';
      const sender = document.createElement('strong');
      sender.textContent = `${msg.senderName}:`;
      const body = document.createElement('span');
      body.textContent = ` ${msg.emoji} ${msg.text}`;
      bubble.append(sender, body);
      feed.appendChild(bubble);
    }
  }

  private buildTouchControlsOverlay(): HTMLElement {
    const overlay = document.createElement('div');
    overlay.className = 'ap-touch-overlay';

    // Left Virtual Thumb-Joystick
    const joyBase = document.createElement('div');
    joyBase.className = 'ap-touch-joystick';
    const joyKnob = document.createElement('div');
    joyKnob.className = 'ap-touch-knob';
    const joyHint = document.createElement('span');
    joyHint.className = 'ap-touch-joy-hint';
    joyHint.textContent = 'CHẠY';
    joyBase.append(joyHint, joyKnob);

    let activeJoyPointer: number | null = null;
    const maxRadius = 44;

    const updateJoystick = (clientX: number, clientY: number): void => {
      const rect = joyBase.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      let dx = clientX - cx;
      let dy = clientY - cy;
      const dist = Math.hypot(dx, dy);
      if (dist > maxRadius && dist > 0.001) {
        dx = (dx / dist) * maxRadius;
        dy = (dy / dist) * maxRadius;
      }
      joyKnob.style.transform = `translate(${dx}px, ${dy}px)`;
      const normX = Math.abs(dx) < 5 ? 0 : dx / maxRadius;
      const normZ = Math.abs(dy) < 5 ? 0 : dy / maxRadius;
      const sprint = dist >= maxRadius * 0.85;
      joyBase.classList.toggle('is-sprint', sprint);
      this.callbacks.onTouchMove?.(normX, normZ, sprint);
    };

    const resetJoystick = (): void => {
      activeJoyPointer = null;
      joyKnob.style.transform = 'translate(0px, 0px)';
      joyBase.classList.remove('is-sprint');
      this.callbacks.onTouchMove?.(0, 0, false);
    };

    joyBase.addEventListener('pointerdown', (e) => {
      if (activeJoyPointer !== null) return;
      e.preventDefault();
      activeJoyPointer = e.pointerId;
      try {
        joyBase.setPointerCapture(e.pointerId);
      } catch {
        // Ignore capture failure
      }
      updateJoystick(e.clientX, e.clientY);
    });
    joyBase.addEventListener('pointermove', (e) => {
      if (e.pointerId !== activeJoyPointer) return;
      e.preventDefault();
      updateJoystick(e.clientX, e.clientY);
    });
    const endJoystick = (e: PointerEvent): void => {
      if (e.pointerId !== activeJoyPointer) return;
      resetJoystick();
    };
    joyBase.addEventListener('pointerup', endJoystick);
    joyBase.addEventListener('pointercancel', endJoystick);

    // Right Arcade Action Buttons
    const actionsCluster = document.createElement('div');
    actionsCluster.className = 'ap-touch-actions';
    const resetBtnVisuals: Array<() => void> = [];

    const makeActionBtn = (
      action: ActionKey,
      icon: string,
      shortLabel: string,
      title: string,
      variantClass: string
    ): { btn: HTMLButtonElement; iconEl: HTMLSpanElement; labelEl: HTMLSpanElement } => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `ap-touch-btn ${variantClass}`;
      btn.title = title;
      btn.setAttribute('aria-label', title);

      const iconEl = document.createElement('span');
      iconEl.className = 'ap-touch-btn-icon';
      iconEl.textContent = icon;
      const labelEl = document.createElement('span');
      labelEl.className = 'ap-touch-btn-lbl';
      labelEl.textContent = shortLabel;
      btn.append(iconEl, labelEl);

      let heldPointerId: number | null = null;
      const clearVisual = (): void => {
        heldPointerId = null;
        btn.classList.remove('is-pressed');
      };
      resetBtnVisuals.push(clearVisual);

      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        heldPointerId = e.pointerId;
        btn.classList.add('is-pressed');
        try {
          btn.setPointerCapture(e.pointerId);
        } catch {
          // Ignore capture failure
        }
        this.callbacks.onTouchAction?.(action, true);
      });
      const release = (e: PointerEvent): void => {
        if (heldPointerId !== e.pointerId) return;
        clearVisual();
        this.callbacks.onTouchAction?.(action, false);
      };
      btn.addEventListener('pointerup', release);
      btn.addEventListener('pointercancel', release);
      return { btn, iconEl, labelEl };
    };

    const punch = makeActionBtn('punch', '🥊', 'Đấm', 'Đấm / Tụ lực / Ném cà chua', 'btn-punch');
    this.touchPunchBtn = punch.btn;
    this.touchPunchIconEl = punch.iconEl;
    this.touchPunchLabelEl = punch.labelEl;
    const grab = makeActionBtn('grab', '✋', 'Ôm', 'Túm / Nhặt / Bám mép', 'btn-grab');
    const jump = makeActionBtn('jump', '⬆️', 'Nhảy', 'Nhảy', 'btn-jump');
    const kick = makeActionBtn('dropkick', '🦶', 'Đá', 'Đá / Song Phi Cước', 'btn-kick');
    const head = makeActionBtn('headbutt', '🐮', 'Húc', 'Húc đầu', 'btn-head');
    const dodge = makeActionBtn('dodge', '💨', 'Né', 'Né nhanh', 'btn-dodge');
    const guard = makeActionBtn('guard', '🛡️', 'Đỡ', 'Khiên / Phản đòn', 'btn-guard');
    const ult = makeActionBtn('ult', '⚡', 'ULT', 'Tuyệt chiêu (ULT)', 'btn-ult');
    this.touchUltBtn = ult.btn;

    this.resetTouchVisualState = () => {
      activeJoyPointer = null;
      joyKnob.style.transform = 'translate(0px, 0px)';
      joyBase.classList.remove('is-sprint');
      for (const fn of resetBtnVisuals) fn();
    };

    actionsCluster.append(
      dodge.btn,
      guard.btn,
      kick.btn,
      head.btn,
      ult.btn,
      grab.btn,
      jump.btn,
      punch.btn
    );
    overlay.append(joyBase, actionsCluster);
    return overlay;
  }

  private detectTouchDefault(): boolean {
    if (typeof window === 'undefined') return false;
    const hoverNoneCoarse = Boolean(
      window.matchMedia?.('(hover: none) and (pointer: coarse)').matches
    );
    const smallViewportTouch =
      window.innerWidth <= 1024 &&
      Boolean(window.matchMedia?.('(pointer: coarse)').matches || navigator.maxTouchPoints > 0);
    return hoverNoneCoarse || smallViewportTouch;
  }

  private syncTouchOverlayVisibility(): void {
    const canShowScreen =
      this.screenMode === 'match' ||
      (this.screenMode === 'lobby' && this.lobbyPlazaWalkActive);
    const show =
      canShowScreen &&
      this.touchEnabled &&
      !this.renderedMatchEndPhase &&
      !this.soloPaused &&
      !this.photoModeActive;
    if (this.matchScreenEl) {
      this.matchScreenEl.classList.toggle('is-touch-active', show);
    }
    if (this.touchOverlayEl) {
      this.touchOverlayEl.classList.toggle('ap-hidden', !show);
    }
    if (!show) {
      this.resetTouchVisualState?.();
      this.callbacks.onTouchMove?.(0, 0, false);
      (['jump', 'punch', 'grab', 'dropkick', 'headbutt', 'dodge', 'guard', 'ult'] as ActionKey[]).forEach(
        (act) => {
          this.callbacks.onTouchAction?.(act, false);
        }
      );
    }
  }

  private makePillSelector<T>(
    options: Array<{ value: T; label: string; disabled?: boolean }>,
    current: T,
    onChange: (value: T) => void,
    outButtons?: HTMLButtonElement[]
  ): HTMLElement {
    const group = document.createElement('div');
    group.className = 'ap-pill-group';
    const buttons: HTMLButtonElement[] = [];

    for (const opt of options) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `ap-pill-choice${opt.value === current ? ' is-active' : ''}`;
      btn.textContent = opt.label;
      btn.disabled = Boolean(opt.disabled);
      btn.addEventListener('click', () => {
        for (const b of buttons) b.classList.remove('is-active');
        btn.classList.add('is-active');
        onChange(opt.value);
      });
      buttons.push(btn);
      outButtons?.push(btn);
      group.appendChild(btn);
    }

    return group;
  }

  private formatQualityLabel(quality: GraphicsQuality): string {
    if (quality === 'smooth') return '⚡ Mượt';
    if (quality === 'ultra') return '🔥 Siêu Nét';
    return '✨ Cao';
  }

  private formatQualityTitle(quality: GraphicsQuality): string {
    if (quality === 'smooth') {
      return 'Đồ họa Mượt (tối ưu FPS cao) — nhấn để chuyển Cao';
    }
    if (quality === 'ultra') {
      return 'Đồ họa Siêu Nét (Studio Bloom & Điện ảnh) — nhấn để chuyển Mượt';
    }
    return 'Đồ họa Cao (bóng đổ & ánh sáng) — nhấn để chuyển Siêu Nét';
  }

  private makeQualityBtn(onClick: (btn: HTMLButtonElement) => void): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `ap-btn ap-btn-sm ap-btn-quality${this.quality === 'smooth' ? ' is-smooth' : this.quality === 'ultra' ? ' is-ultra' : ''}`;
    btn.textContent = this.formatQualityLabel(this.quality);
    const title = this.formatQualityTitle(this.quality);
    btn.title = title;
    btn.setAttribute('aria-label', title);
    btn.addEventListener('click', () => onClick(btn));
    return btn;
  }

  private makeIconBtn(
    label: string,
    title: string,
    onClick: (btn: HTMLButtonElement) => void
  ): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ap-btn ap-btn-sm';
    btn.textContent = label;
    btn.title = title;
    btn.setAttribute('aria-label', title);
    btn.addEventListener('click', () => onClick(btn));
    return btn;
  }

  private resolveSharePort(lanInfo: LanInfo): number {
    if (location.port === '5173') {
      return 5173;
    }
    return lanInfo.port || Number(location.port) || 3000;
  }

  private isLocalHost(hostname: string): boolean {
    const host = hostname.toLowerCase();
    return (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '[::1]' ||
      host === '0.0.0.0'
    );
  }

  private buildInviteUrl(roomCode: string, lanInfo: LanInfo | null): string {
    if (!this.isLocalHost(location.hostname)) {
      return `${location.origin}/?room=${roomCode}`;
    }
    if (lanInfo?.publicUrl) {
      return `${lanInfo.publicUrl.replace(/\/$/, '')}/?room=${roomCode}`;
    }
    if (lanInfo && lanInfo.ips.length > 0) {
      const port = this.resolveSharePort(lanInfo);
      return `http://${lanInfo.ips[0]}:${port}/?room=${roomCode}`;
    }
    return `${location.origin}/?room=${roomCode}`;
  }

  private async copyToClipboard(
    text: string,
    button: HTMLButtonElement,
    successText: string
  ): Promise<void> {
    const original = button.textContent || '';
    try {
      await navigator.clipboard.writeText(text);
      button.textContent = successText;
      this.showInfoToast(`Đã sao chép: ${text}`);
    } catch {
      this.showInfoToast(text);
    }
    const tid = window.setTimeout(() => {
      this.ephemeralTimers.delete(tid);
      if (button.isConnected) {
        button.textContent = original;
      }
    }, 1500);
    this.ephemeralTimers.add(tid);
  }

  private pushGlobalToast(message: string, isError: boolean): void {
    const el = document.createElement('div');
    el.className = `ap-global-toast ${isError ? 'is-error' : 'is-info'}`;
    el.textContent = message;
    this.globalToastsEl.appendChild(el);
    const tid = window.setTimeout(() => {
      this.ephemeralTimers.delete(tid);
      el.remove();
    }, 3200);
    this.ephemeralTimers.add(tid);
  }

  private getCleanName(): string {
    const trimmed = this.playerName.trim();
    return trimmed.length > 0 ? trimmed.slice(0, 16) : 'Người Chơi';
  }

  private syncCustomGlbUI(): void {
    const safeAnimal = normalizeAnimalId(this.selectedAnimal);
    const hasCustom = this.customModelActive.has(safeAnimal);
    if (this.menuGlbStatusEl) {
      this.menuGlbStatusEl.textContent = hasCustom
        ? `✨ Đang dùng .glb tùy chỉnh (${ANIMALS[safeAnimal].name})`
        : '🎀 Phụ Kiện (Đầu · Mắt · Lưng)';
    }
    if (this.menuGlbResetBtn) {
      this.menuGlbResetBtn.classList.toggle('ap-hidden', !hasCustom);
    }
  }

  private triggerBroadcastCard(round: number, map: MapId): void {
    if (!this.broadcastCardEl) return;
    if (this.broadcastTimerId !== null) {
      window.clearTimeout(this.broadcastTimerId);
      this.broadcastTimerId = null;
    }
    const mapName = MAPS[map]?.name ?? map;
    this.broadcastCardEl.textContent = `🎬 HIỆP ${round} · ${mapName}`;
    this.broadcastCardEl.classList.remove('ap-hidden', 'is-active');
    void this.broadcastCardEl.offsetWidth;
    this.broadcastCardEl.classList.add('is-active');
    this.broadcastTimerId = window.setTimeout(() => {
      this.broadcastTimerId = null;
      if (this.broadcastCardEl) {
        this.broadcastCardEl.classList.remove('is-active');
        this.broadcastCardEl.classList.add('ap-hidden');
      }
    }, 1600);
  }

  private triggerMatchIntroBanner(snapshot: GameSnapshot): void {
    if (!this.matchIntroEl) return;
    if (this.matchIntroTimerId !== null) {
      window.clearTimeout(this.matchIntroTimerId);
      this.matchIntroTimerId = null;
    }
    const mapMeta = MAPS[snapshot.map];
    const mapEmoji = MAP_EMOJI[snapshot.map] ?? '🗺️';
    const mapName = mapMeta?.name ?? snapshot.map;
    const hazardDesc = mapMeta?.hazardLabel ?? 'Đấu trường 3D hỗn chiến!';
    const chips =
      snapshot.fighters
        .slice(0, 6)
        .map(
          (f) =>
            `<span class="ap-intro-chip">${ANIMALS[normalizeAnimalId(f.animal)].emoji} ${this.escapeHtml(f.name)}</span>`
        )
        .join('') +
      (snapshot.fighters.length > 6
        ? `<span class="ap-intro-chip">+${snapshot.fighters.length - 6} thú nữa!</span>`
        : '');
    this.matchIntroEl.innerHTML = `
      <div class="ap-intro-title">${mapEmoji} ${this.escapeHtml(mapName)}</div>
      <div class="ap-intro-sub">${this.escapeHtml(hazardDesc)}</div>
      <div class="ap-intro-fighters">${chips}</div>
    `;
    this.matchIntroEl.classList.remove('ap-hidden', 'is-active');
    void this.matchIntroEl.offsetWidth;
    this.matchIntroEl.classList.add('is-active');
    this.matchIntroTimerId = window.setTimeout(() => {
      this.matchIntroTimerId = null;
      if (this.matchIntroEl) {
        this.matchIntroEl.classList.remove('is-active');
        this.matchIntroEl.classList.add('ap-hidden');
      }
    }, 2100);
  }

  private readStorageFlag(key: string): string | null {
    try {
      return window.localStorage?.getItem(key) ?? null;
    } catch {
      return null;
    }
  }

  private writeStorageFlag(key: string, value: string): void {
    try {
      window.localStorage?.setItem(key, value);
    } catch {
      // ignore storage errors
    }
  }

  private clearMatchRefs(): void {
    if (this.broadcastTimerId !== null) {
      window.clearTimeout(this.broadcastTimerId);
      this.broadcastTimerId = null;
    }
    if (this.matchIntroTimerId !== null) {
      window.clearTimeout(this.matchIntroTimerId);
      this.matchIntroTimerId = null;
    }
    if (this.controlHintTimerId !== null) {
      window.clearTimeout(this.controlHintTimerId);
      this.controlHintTimerId = null;
    }
    if (this.cinemaOverlayTimerId !== null) {
      window.clearTimeout(this.cinemaOverlayTimerId);
      this.cinemaOverlayTimerId = null;
    }
    this.matchLocalCoop = false;
    this.menuRoomCodeInput = null;
    this.menuRewardsBtn = null;
    this.menuMuteBtn = null;
    this.menuBgmBtn = null;
    this.menuSnowBtn = null;
    this.menuStageBtn = null;
    this.menuSeasonPillEl = null;
    this.menuQualityBtn = null;
    this.menuTaglineEl = null;
    this.menuGlbResetBtn = null;
    this.menuGlbStatusEl = null;
    this.menuModelLoadingEl = null;
    this.soloBotCountPillsEl = null;
    this.soloBossBadgeEl = null;
    this.soloBossRowEl = null;
    this.soloCrownWrapEl = null;
    this.soloMapSelectEl = null;
    this.soloCoopBtn = null;
    this.soloP2RowEl = null;
    this.soloRulesBtn = null;
    this.lobbyChatFeedEl = null;
    this.plazaHudEl = null;
    this.plazaVotesEl = null;
    this.plazaPromptEl = null;
    this.lastPlazaKey = '';
    this.matchScreenEl = null;
    this.scoreStripEl = null;
    this.fighterPillMap.clear();
    this.hudSeenFighterIds.clear();
    this.lastManyPlayers = null;
    this.roundBadgeEl = null;
    this.timerValueEl = null;
    this.teamScoreEl = null;
    this.photoFinishEl = null;
    this.matchPointBadgeEl = null;
    this.broadcastCardEl = null;
    this.bossBarEl = null;
    this.raceBarEl = null;
    this.reviveBannerEl = null;
    this.chaosBannerEl = null;
    this.kothBarEl = null;
    this.spectatorBannerEl = null;
    this.spectatorItemButtons.clear();
    this.hazardBannerEl = null;
    this.fogVignetteEl = null;
    this.lastFogVignetteState = '';
    this.cinemaFlashEl = null;
    this.cinemaSpeedLinesEl = null;
    this.podiumEmoteBarEl = null;
    this.podiumCountdownBadgeEl = null;
    this.lastPodiumCountdown = '';
    this.combatHudEl = null;
    this.comboPillEl = null;
    this.chargeMeterEl = null;
    this.chargeFillEl = null;
    this.guardMeterEl = null;
    this.guardFillEl = null;
    this.exhaustMeterEl = null;
    this.exhaustLblEl = null;
    this.exhaustFillEl = null;
    this.chillMeterEl = null;
    this.chillFillEl = null;
    this.ultMeterEl = null;
    this.ultLblEl = null;
    this.ultFillEl = null;
    this.lastHazardWarning = null;
    this.lastRoundText = '';
    this.lastTimerText = '';
    this.lastTimerUrgent = false;
    this.lastTeamScoreKey = '';
    this.lastPhotoFinishActive = false;
    this.lastMatchPointActive = false;
    this.lastBroadcastRoundKey = '';
    this.lastBossKey = '';
    this.lastRaceKey = '';
    this.lastReviveKey = '';
    this.lastChaosKey = '';
    this.lastCombatKey = '';
    this.lastKothKey = '';
    this.lastSpectatorActive = false;
    this.lastRoundEndKey = '';
    this.lastPerfBadgeKey = '';
    this.polaroidDataUrl = null;
    this.polaroidBoxEl = null;
    this.polaroidStatusEl = null;
    this.polaroidImgEl = null;
    this.polaroidDownloadEl = null;
    this.lastPolaroidStatus = '';
    this.mapVoteBoxEl = null;
    this.mapVoteHeadEl = null;
    this.mapVoteQuickBtn = null;
    this.mapVoteCards.clear();
    this.mapVoteCurrentWinner = null;
    this.lastMapVoteOptionsKey = '';
    this.lastMapVoteKey = '';
    this.hudMuteBtn = null;
    this.hudBgmBtn = null;
    this.hudQualityBtn = null;
    this.hudZoomBtn = null;
    this.hudTouchBtn = null;
    this.hudPhotoBtn = null;
    this.hudTopEl = null;
    this.bottomLeftEl = null;
    if (this.photoBarEl && this.photoBarEl.parentElement === this.root) {
      this.photoBarEl.remove();
    }
    this.photoBarEl = null;
    this.lobbyPlazaBarEl = null;
    this.matchIntroEl = null;
    this.lastIntroRoundKey = '';
    this.controlHintEl = null;
    this.photoModeActive = false;
    this.perfBadgeEl = null;
    this.controlsTextEl = null;
    this.controlsToggleBtn = null;
    this.touchOverlayEl = null;
    this.touchPunchBtn = null;
    this.touchPunchIconEl = null;
    this.touchPunchLabelEl = null;
    this.touchUltBtn = null;
    this.resetTouchVisualState = null;
    this.lastUltTouchReady = false;
    this.feedStackEl = null;
    this.roundEndEl = null;
    this.matchEndEl = null;
    this.pauseOverlayEl = null;
    this.pauseDiffGroupEl = null;
    this.replayBannerEl = null;
    this.replayTextEl = null;
    this.dojoPaletteEl = null;
    this.dojoVisibleForMode = false;
    this.renderedMatchEndPhase = false;
    this.soloPaused = false;
  }

  private escapeHtml(text: string): string {
    return text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }
}
