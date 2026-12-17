import {
  ACCESSORIES,
  ACCESSORY_IDS,
  ACHIEVEMENT_IDS,
  ACHIEVEMENTS,
  ANIMAL_IDS,
  ANIMALS,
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
  WEAPON_TYPES,
  WEAPONS,
} from '../../shared/constants';
import type {
  AccessoryId,
  AccessoryLoadout,
  AnimalId,
  BotDifficulty,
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
import type { ActionKey } from '../game/InputManager';
import type { SoloStats } from '../net/LocalGameClient';
import {
  clearPolaroidAlbum,
  deletePolaroidPhoto,
  loadPolaroidAlbum,
} from '../utils/photoAlbum';
import {
  CAPSULE_COST,
  DEFAULT_KEYBINDS,
  loadProgression,
  type CapsuleRollResult,
  type KeybindConfig,
  type ProgressionState,
} from '../utils/progression';
import { renderQrToCanvas } from '../utils/qrCode';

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
  onEmote: (emote: EmoteType) => void;
  onSelectSpectatorItem?: (item: SpectatorItemType) => void;
  onVoteMap?: (map: MapId) => void;
  onLaunchVotedMap?: (map: MapId) => void;
  onDojoSpawnWeapon?: (weapon: WeaponType) => void;
  onSkipReplay?: () => void;
  onRollCapsule?: () => CapsuleRollResult;
  onEquipTrail?: (trail: TrailId) => void;
  onEquipTitle?: (title: TitleId) => void;
  onSaveKeybinds?: (cfg: KeybindConfig) => void;
  onResetKeybinds?: () => KeybindConfig;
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
  private customRules: CustomMatchRules = { ...DEFAULT_CUSTOM_RULES };
  private localCoop = false;

  // Menu state
  private selectedAnimal: AnimalId = 'corgi';
  private selectedLoadout: AccessoryLoadout = { ...DEFAULT_LOADOUT };
  private selectedAccessory: AccessoryId = 'none';
  private selectedSkin: SkinId = 'classic';
  private profileSummary: PlayerProfileSummary = { wins: 0, kos: 0, winStreak: 0, unlockAll: false };
  private customModelActive = new Set<AnimalId>();
  private playerName = 'Người Chơi';
  private soloMode: SoloMode = 'classic';
  private botDifficulty: BotDifficulty = 'normal';
  private soloMap: MapChoice = 'random';
  private soloBotCount = 3;
  private soloTargetScore: number = PHYSICS.DEFAULT_TARGET_SCORE;
  private prefilledRoomCode = '';
  private muted = false;
  private bgmEnabled = true;
  private quality: GraphicsQuality = 'high';
  private controlsCollapsed = false;
  private touchManualOverride: boolean | null = null;
  private touchEnabled = this.detectTouchDefault();
  private soloPaused = false;

  // Active screen references
  private screenMode: 'menu' | 'lobby' | 'match' = 'menu';
  private screenEl: HTMLElement;

  // Menu & Lobby DOM refs
  private menuRoomCodeInput: HTMLInputElement | null = null;
  private menuRewardsBtn: HTMLButtonElement | null = null;
  private menuMuteBtn: HTMLButtonElement | null = null;
  private menuBgmBtn: HTMLButtonElement | null = null;
  private menuQualityBtn: HTMLButtonElement | null = null;
  private menuTaglineEl: HTMLElement | null = null;
  private menuGlbResetBtn: HTMLButtonElement | null = null;
  private menuGlbStatusEl: HTMLElement | null = null;
  private soloBotCountPillsEl: HTMLElement | null = null;
  private soloBossBadgeEl: HTMLElement | null = null;
  private soloMapSelectEl: HTMLSelectElement | null = null;
  private soloCoopBtn: HTMLButtonElement | null = null;
  private soloRulesBtn: HTMLButtonElement | null = null;
  private lobbyChatMessages: LobbyChatMessage[] = [];
  private lobbyChatFeedEl: HTMLElement | null = null;

  // Match HUD refs (updated incrementally without breaking event handlers)
  private localPlayerId: string | null = null;
  private isMultiplayerMatch = false;
  private matchScreenEl: HTMLElement | null = null;
  private scoreStripEl: HTMLElement | null = null;
  private fighterPillMap = new Map<string, HTMLElement>();
  private roundBadgeEl: HTMLElement | null = null;
  private timerValueEl: HTMLElement | null = null;
  private teamScoreEl: HTMLElement | null = null;
  private photoFinishEl: HTMLElement | null = null;
  private matchPointBadgeEl: HTMLElement | null = null;
  private broadcastCardEl: HTMLElement | null = null;
  private broadcastTimerId: number | null = null;
  private chaosBannerEl: HTMLElement | null = null;
  private kothBarEl: HTMLElement | null = null;
  private spectatorBannerEl: HTMLElement | null = null;
  private spectatorItemButtons = new Map<SpectatorItemType, HTMLButtonElement>();
  private selectedSpectatorItem: SpectatorItemType = 'tomato';
  private hazardBannerEl: HTMLElement | null = null;
  private fogVignetteEl: HTMLElement | null = null;
  private lastFogVignetteState = '';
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
  private lastHazardWarning: string | null = null;
  private lastRoundText = '';
  private lastTimerText = '';
  private lastTimerUrgent = false;
  private lastTeamScoreKey = '';
  private lastPhotoFinishActive = false;
  private lastMatchPointActive = false;
  private lastBroadcastRoundKey = '';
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
  private hudTouchBtn: HTMLButtonElement | null = null;
  private perfBadgeEl: HTMLElement | null = null;
  private controlsTextEl: HTMLElement | null = null;
  private controlsToggleBtn: HTMLButtonElement | null = null;
  private touchOverlayEl: HTMLElement | null = null;
  private touchPunchBtn: HTMLButtonElement | null = null;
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

  showMenu(opts: {
    name: string;
    animal: AnimalId;
    accessory?: AccessoryId;
    loadout?: AccessoryLoadout;
    skin?: SkinId;
    profile?: PlayerProfileSummary;
    soloMode?: SoloMode;
    botDifficulty?: BotDifficulty;
    localCoop?: boolean;
    customRules?: CustomMatchRules;
    progression?: ProgressionState;
    keybinds?: KeybindConfig;
    hasCustomModel?: boolean;
    prefilledRoomCode?: string;
    muted: boolean;
    bgmEnabled: boolean;
    quality?: GraphicsQuality;
  }): void {
    this.screenMode = 'menu';
    this.closeModal();
    this.playerName = opts.name || 'Người Chơi';
    this.selectedAnimal = opts.animal;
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
    if (opts.botDifficulty !== undefined) {
      this.botDifficulty = opts.botDifficulty;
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
    if (opts.hasCustomModel !== undefined) {
      if (opts.hasCustomModel) {
        this.customModelActive.add(opts.animal);
      } else {
        this.customModelActive.delete(opts.animal);
      }
    }
    if (opts.prefilledRoomCode !== undefined) {
      this.prefilledRoomCode = opts.prefilledRoomCode;
    }
    this.muted = opts.muted;
    this.bgmEnabled = opts.bgmEnabled;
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
    const logo = document.createElement('div');
    logo.className = 'ap-logo-badge';
    logo.textContent = '🐾 ANIMAL PARTY';
    const subRow = document.createElement('div');
    subRow.className = 'ap-sub-row';
    const sub = document.createElement('div');
    sub.className = 'ap-subtitle';
    sub.textContent = 'Đấu Trường Thú Bông 3D';
    const profileBadge = document.createElement('span');
    profileBadge.className = 'ap-profile-badge';
    profileBadge.textContent = `🏆 ${this.profileSummary.wins} Thắng · ${this.profileSummary.kos} KO`;
    subRow.append(sub, profileBadge);
    brandWrap.append(logo, subRow);

    const headerActions = document.createElement('div');
    headerActions.className = 'ap-header-actions';
    const rewardsBtn = document.createElement('button');
    rewardsBtn.type = 'button';
    rewardsBtn.className = 'ap-btn ap-btn-yellow ap-btn-xs ap-rewards-btn';
    rewardsBtn.textContent = `🎰 ${this.progression.starCoins}⭐`;
    rewardsBtn.title = 'Quà Gacha, Vệt chạy, Danh hiệu & Thành tựu';
    rewardsBtn.addEventListener('click', () => {
      rewardsBtn.blur();
      this.openRewardsModal();
    });
    this.menuRewardsBtn = rewardsBtn;

    const albumBtn = this.makeIconBtn('🖼️', 'Album ảnh Polaroid', () => this.openAlbumModal());
    albumBtn.className = 'ap-btn ap-btn-xs';

    const keysBtn = this.makeIconBtn('⌨️', 'Cài đặt phím', () => this.openKeybindsModal());
    keysBtn.className = 'ap-btn ap-btn-xs';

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
      rewardsBtn,
      albumBtn,
      keysBtn,
      this.menuQualityBtn,
      this.menuMuteBtn,
      this.menuBgmBtn
    );
    header.append(brandWrap, headerActions);
    dock.appendChild(header);

    // 2. Character Card
    const charCard = document.createElement('div');
    charCard.className = 'ap-card ap-menu-section';

    const nameRow = document.createElement('div');
    nameRow.className = 'ap-name-skin-row';
    const nameLabel = document.createElement('label');
    nameLabel.className = 'ap-label';
    nameLabel.textContent = 'Tên thú';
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
    const menuSkins = this.makeSkinSelector(
      this.selectedSkin,
      (skin) => {
        this.selectedSkin = skin;
        this.callbacks.onSelectSkin?.(skin);
      },
      (skin) => this.callbacks.onPreviewSkin?.(skin)
    );
    nameRow.append(nameLabel, nameInput, menuSkins);

    const animalGrid = document.createElement('div');
    animalGrid.className = 'ap-animal-grid';

    const taglineEl = document.createElement('div');
    taglineEl.className = 'ap-animal-tagline';
    taglineEl.textContent = `${ANIMALS[this.selectedAnimal].emoji} ${ANIMALS[this.selectedAnimal].subtitle} — ${ANIMALS[this.selectedAnimal].tagline}`;
    this.menuTaglineEl = taglineEl;

    const animalCards: HTMLElement[] = [];
    for (const id of ANIMAL_IDS) {
      const meta = ANIMALS[id];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `ap-animal-card${id === this.selectedAnimal ? ' is-selected' : ''}`;
      btn.dataset.animal = id;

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
      btn.addEventListener('click', () => {
        this.selectedAnimal = id;
        for (const c of animalCards) {
          c.classList.toggle('is-selected', c.dataset.animal === id);
        }
        if (this.menuTaglineEl) {
          this.menuTaglineEl.textContent = `${meta.emoji} ${meta.subtitle} — ${meta.tagline}`;
        }
        this.callbacks.onSelectAnimal(id);
      });
      animalCards.push(btn);
      animalGrid.appendChild(btn);
    }

    charCard.append(nameRow, animalGrid, taglineEl);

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
    uploadBtn.title = 'Nạp mô hình 3D (.glb/.gltf) tùy chỉnh';
    uploadBtn.addEventListener('click', () => fileInput.click());

    const resetGlbBtn = document.createElement('button');
    resetGlbBtn.type = 'button';
    resetGlbBtn.className = 'ap-btn ap-btn-xs';
    resetGlbBtn.textContent = '↺ Mặc định';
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
        if (this.callbacks.onSelectLoadout) {
          this.callbacks.onSelectLoadout(next);
        } else {
          this.callbacks.onSelectAccessory(this.selectedAccessory);
        }
      },
      'ap-acc-grid'
    );
    wardrobeWrap.append(glbRow, accPills);
    charCard.appendChild(wardrobeWrap);
    this.syncCustomGlbUI();

    dock.appendChild(charCard);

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
      this.localCoop = !this.localCoop;
      coopBtn.classList.toggle('is-active', this.localCoop);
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
        const sigMap = this.getSignatureMapForMode(val);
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

    const mapCol = document.createElement('div');
    const mapLabel = document.createElement('label');
    mapLabel.className = 'ap-label';
    mapLabel.textContent = 'Đấu trường';
    const initialSoloMap = this.getSignatureMapForMode(this.soloMode) ?? this.soloMap;
    this.soloMap = initialSoloMap;
    const mapSelect = this.makeSelectControl<MapChoice>(
      MAP_OPTIONS,
      initialSoloMap,
      (val) => {
        this.soloMap = val;
      }
    );
    this.soloMapSelectEl = mapSelect;
    mapCol.append(mapLabel, mapSelect);

    selectGrid.append(modeCol, mapCol);
    soloCard.appendChild(selectGrid);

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
      this.botDifficulty,
      (val) => {
        this.botDifficulty = val;
      }
    );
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
        { value: 3, label: '3 Bot' },
        { value: 4, label: '4 Bot' },
        { value: 5, label: '5 Bot' },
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
    this.syncSoloBotCountUI();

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
    soloGrid.append(botWrap, crownWrap);
    soloCard.appendChild(soloGrid);

    const playBtn = document.createElement('button');
    playBtn.type = 'button';
    playBtn.className = 'ap-btn ap-btn-green ap-btn-lg';
    playBtn.textContent = 'VÀO TRẬN!';
    playBtn.addEventListener('click', () => {
      this.callbacks.onStartSolo({
        name: this.getCleanName(),
        animal: this.selectedAnimal,
        accessory: this.selectedAccessory,
        loadout: { ...this.selectedLoadout },
        skin: this.selectedSkin,
        soloMode: this.soloMode,
        botDifficulty: this.botDifficulty,
        map: this.getSignatureMapForMode(this.soloMode) ?? this.soloMap,
        botCount: this.soloMode === 'duel' ? 1 : this.soloMode === 'dojo' ? 2 : this.soloBotCount,
        targetScore: this.soloTargetScore,
        localCoop: this.localCoop,
        customRules: { ...this.customRules },
      });
    });
    soloCard.appendChild(playBtn);
    dock.appendChild(soloCard);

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
    dock.appendChild(multiCard);

    // Hint on preview side
    const previewHint = document.createElement('div');
    previewHint.className = 'ap-menu-preview-hint';
    previewHint.textContent = '👆 Kéo ngang xoay 360° · Nhấn để thú bông nhảy!';

    wrapper.append(dock, previewHint);
    this.screenEl.appendChild(wrapper);
  }

  setCustomModelActive(animal: AnimalId, active: boolean): void {
    if (active) {
      this.customModelActive.add(animal);
    } else {
      this.customModelActive.delete(animal);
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
    chatMessages?: LobbyChatMessage[]
  ): void {
    this.screenMode = 'lobby';
    if (chatMessages) {
      this.lobbyChatMessages = [...chatMessages];
    }
    this.clearMatchRefs();
    this.renderLobby(lobby, localPlayerId, lanInfo);
  }

  updateLobby(
    lobby: LobbyState,
    localPlayerId: string,
    lanInfo: LanInfo | null,
    chatMessages?: LobbyChatMessage[]
  ): void {
    if (chatMessages) {
      this.lobbyChatMessages = [...chatMessages];
    }
    if (this.screenMode !== 'lobby') {
      this.showLobby(lobby, localPlayerId, lanInfo, chatMessages);
      return;
    }
    this.renderLobby(lobby, localPlayerId, lanInfo);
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
    isMultiplayer: boolean;
    botDifficulty?: BotDifficulty;
  }): void {
    this.screenMode = 'match';
    this.localPlayerId = opts.localPlayerId;
    this.isMultiplayerMatch = opts.isMultiplayer;
    if (this.touchManualOverride === null) {
      this.touchEnabled = this.detectTouchDefault();
    }
    this.muted = opts.muted;
    this.bgmEnabled = opts.bgmEnabled;
    if (opts.quality !== undefined) {
      this.quality = opts.quality;
    }
    if (opts.botDifficulty) {
      this.botDifficulty = opts.botDifficulty;
    }
    this.lastHazardWarning = null;
    this.lastRoundText = 'Hiệp 1';
    this.lastTimerText = '1:30';
    this.lastTimerUrgent = false;
    this.lastTeamScoreKey = '';
    this.lastPhotoFinishActive = false;
    this.lastMatchPointActive = false;
    this.lastBroadcastRoundKey = '';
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
    wrapper.appendChild(fogVignette);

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
    specHint.textContent = '👀 ĐÃ BỊ LOẠI — Chọn đồ phá & nhấn J / Chuột trái ném:';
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

    const hazardBanner = document.createElement('div');
    hazardBanner.className = 'ap-hazard-banner ap-hidden';
    this.hazardBannerEl = hazardBanner;
    centerTop.append(
      timerRow,
      matchPointBadge,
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
      pauseBtn.title = 'Tạm dừng (Esc / P)';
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
    topRight.append(this.hudQualityBtn, this.hudMuteBtn, this.hudBgmBtn, touchBtn, fsBtn, leaveBtn);

    hudTop.append(scoreStrip, centerTop, topRight);

    // Bottom Left: Combat Telemetry (Combo/Charge/Guard) + Emotes + Collapsible controls
    const bottomLeft = document.createElement('div');
    bottomLeft.className = 'ap-bottom-left';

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

    combatHud.append(comboPill, chargeMeter, guardMeter, exhaustMeter, chillMeter);
    this.combatHudEl = combatHud;
    this.comboPillEl = comboPill;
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
    controlsText.textContent =
      'WASD Chạy · Space Nhảy · J/Chuột trái Đấm(Giữ tụ) · K/Chuột phải Túm/Bám · R/G Khiên · C Né · L/Q Đá · F/E Húc';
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

    const dojoPalette = this.buildDojoPalette();
    this.dojoPaletteEl = dojoPalette;
    this.dojoVisibleForMode = false;

    wrapper.append(
      hudTop,
      bottomLeft,
      feedStack,
      touchOverlay,
      dojoPalette,
      replayBanner,
      broadcastCard,
      roundEnd,
      matchEnd
    );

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

  showSoloPause(visible: boolean, difficulty?: BotDifficulty): void {
    this.soloPaused = visible;
    if (difficulty) {
      this.botDifficulty = difficulty;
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

    // 1. Score strip
    if (this.scoreStripEl) {
      const seenIds = new Set<string>();
      for (const fighter of snapshot.fighters) {
        seenIds.add(fighter.id);
        let pill = this.fighterPillMap.get(fighter.id);
        if (!pill) {
          pill = this.createFighterPill(fighter);
          this.fighterPillMap.set(fighter.id, pill);
          this.scoreStripEl.appendChild(pill);
        }
        this.syncFighterPill(pill, fighter, snapshot.targetScore);
      }
      for (const [id, pill] of this.fighterPillMap.entries()) {
        if (!seenIds.has(id)) {
          pill.remove();
          this.fighterPillMap.delete(id);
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
        : snapshot.fighters.some((f) => f.score >= snapshot.targetScore - 1));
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
      } else if (snapshot.phase === 'round_end' || snapshot.phase === 'match_end') {
        if (this.broadcastTimerId !== null) {
          window.clearTimeout(this.broadcastTimerId);
          this.broadcastTimerId = null;
        }
        this.broadcastCardEl.classList.add('ap-hidden');
        this.broadcastCardEl.classList.remove('is-active');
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

    const localFighter = this.localPlayerId
      ? snapshot.fighters.find((f) => f.id === this.localPlayerId)
      : undefined;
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
      const showAny =
        snapshot.phase === 'playing' &&
        (combo >= 2 || showCharge || showGuard || showExhaust || showChill);
      const combatKey = `${showAny ? 1 : 0}|${combo}|${showCharge ? Math.round(chargeRatio * 100) : -1}|${showGuard ? Math.round(guardHp) : -1}|${showExhaust ? (isExhausted ? 1 : 0) : -1}:${staminaPct}|${showChill ? chillPct : -1}`;
      if (combatKey !== this.lastCombatKey) {
        this.lastCombatKey = combatKey;
        this.combatHudEl.classList.toggle('ap-hidden', !showAny);
        if (this.comboPillEl) {
          this.comboPillEl.classList.toggle('ap-hidden', combo < 2);
          if (combo >= 2) {
            this.comboPillEl.textContent = `🔥 COMBO x${combo}`;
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
        const roundEndKey = `${snapshot.round}|${roundWinner ?? ''}|${snapshot.roundTimer <= 0 ? 1 : 0}|${countdown}`;
        if (roundEndKey !== this.lastRoundEndKey) {
          this.lastRoundEndKey = roundEndKey;
          const headline = roundWinner
            ? `🏆 ${this.escapeHtml(roundWinner)} thắng Hiệp ${snapshot.round}! +1 👑`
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
          this.syncTouchOverlayVisibility();
        }
        if (this.polaroidStatusEl && !this.polaroidDataUrl) {
          const secs = Math.max(0, Math.ceil(snapshot.podiumBrawlTimer ?? 0));
          const status = snapshot.photoSnapped
            ? '📸 Đang lưu ảnh Polaroid...'
            : `📸 Tự do quẩy trên bục! Chụp ảnh sau ${Math.max(1, secs)}s...`;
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
        this.lastMapVoteOptionsKey = '';
        this.lastMapVoteKey = '';
        this.mapVoteCurrentWinner = null;
        this.mapVoteCards.clear();
        this.matchEndEl.classList.add('ap-hidden');
        this.syncTouchOverlayVisibility();
      }
    }
  }

  setMatchPolaroid(dataUrl: string | null): void {
    this.polaroidDataUrl = dataUrl;
    if (!this.polaroidBoxEl || !this.polaroidImgEl || !this.polaroidDownloadEl) return;
    if (dataUrl) {
      this.polaroidImgEl.src = dataUrl;
      this.polaroidDownloadEl.href = dataUrl;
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

    window.setTimeout(() => {
      item.remove();
    }, 3400);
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
      this.menuRewardsBtn.textContent = `🎰 ${state.starCoins}⭐`;
    }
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
    this.closeModal();
    this.clearMatchRefs();
    this.root.innerHTML = '';
  }

  private renderLobby(lobby: LobbyState, localPlayerId: string, lanInfo: LanInfo | null): void {
    this.screenMode = 'lobby';
    const isHost = lobby.hostId === localPlayerId;
    const localPlayer = lobby.players.find((p) => p.id === localPlayerId);
    const localAnimal = localPlayer?.animal ?? this.selectedAnimal;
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
    const rosterTitle = document.createElement('div');
    rosterTitle.className = 'ap-section-title';
    const rosterHeading = document.createElement('span');
    rosterHeading.textContent = `👥 Đấu thủ (${activePlayers.length + lobby.settings.botCount}/${lobby.maxFighters})`;
    rosterTitle.appendChild(rosterHeading);
    if (queuePlayers.length > 0) {
      const specChip = document.createElement('span');
      specChip.className = 'ap-chip ap-chip-wait';
      specChip.textContent = `👀 ${queuePlayers.length} hàng chờ xem`;
      rosterTitle.appendChild(specChip);
    }

    const rosterGrid = document.createElement('div');
    rosterGrid.className = 'ap-roster-grid';

    for (const p of activePlayers.slice(0, lobby.maxFighters)) {
      const meta = ANIMALS[p.animal];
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

    const botSlots = Math.min(
      lobby.settings.botCount,
      Math.max(0, lobby.maxFighters - activePlayers.length)
    );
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
      const meta = ANIMALS[id];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `ap-animal-card${id === localAnimal ? ' is-selected' : ''}`;
      const swatch = document.createElement('span');
      swatch.className = 'ap-animal-swatch';
      swatch.style.background = meta.primaryColor;
      const emoji = document.createElement('span');
      emoji.className = 'ap-animal-emoji';
      emoji.textContent = meta.emoji;
      const label = document.createElement('span');
      label.className = 'ap-animal-name';
      label.textContent = meta.name;
      btn.append(swatch, emoji, label);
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
    settingsTitle.textContent = isHost ? '⚙️ Cài Đặt (Chủ Phòng)' : '⚙️ Thông Tin Trận Đấu';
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
          const sigMap = this.getSignatureMapForMode(gameMode);
          this.callbacks.onLobbyUpdateSettings(
            sigMap ? { gameMode, map: sigMap } : { gameMode }
          );
        }
      );
      modeCol.append(modeLabel, modeSelect);

      const mapCol = document.createElement('div');
      const mapLabel = document.createElement('label');
      mapLabel.className = 'ap-label';
      mapLabel.textContent = 'Đấu trường';
      const selectedLobbyMap = this.getSignatureMapForMode(activeGameMode) ?? lobby.settings.map;
      const mapSelect = this.makeSelectControl<MapChoice>(
        MAP_OPTIONS,
        selectedLobbyMap,
        (map) => this.callbacks.onLobbyUpdateSettings({ map })
      );
      mapCol.append(mapLabel, mapSelect);

      lobbySelectGrid.append(modeCol, mapCol);

      const botLabel = document.createElement('span');
      botLabel.className = 'ap-label';
      botLabel.textContent = 'Bot AI lấp chỗ';
      const maxBotsAllowed = Math.max(0, lobby.maxFighters - lobby.players.length);
      const botPills = this.makePillSelector<number>(
        [0, 1, 2, 3, 4, 5].map((n) => ({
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
        lobby.settings.botDifficulty ?? 'normal',
        (botDifficulty) => this.callbacks.onLobbyUpdateSettings({ botDifficulty })
      );

      const botWrap = document.createElement('div');
      botWrap.append(botLabel, botPills);
      const crownWrap = document.createElement('div');
      crownWrap.append(crownLabel, crownPills);
      const botCrownRow = document.createElement('div');
      botCrownRow.className = 'ap-solo-grid';
      botCrownRow.append(botWrap, crownWrap);

      settingsBox.append(
        lobbySelectGrid,
        botCrownRow,
        lobbyDiffLabel,
        lobbyDiffPills
      );
    } else {
      const modeMeta = GAME_MODES[activeGameMode];
      const sigMap = this.getSignatureMapForMode(activeGameMode);
      const mapName = sigMap
        ? MAPS[sigMap].name
        : lobby.settings.map === 'random'
          ? 'Ngẫu nhiên'
          : MAPS[lobby.settings.map].name;
      const diffMeta = BOT_DIFFICULTIES[lobby.settings.botDifficulty ?? 'normal'];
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
    const isKo = fighter.alive && fighter.action === 'ko';
    const isEliminated = !fighter.alive;
    const isFrozen = fighter.alive && (fighter.frozenTimer ?? 0) > 0;
    const isShocked = fighter.alive && (fighter.shockedTimer ?? 0) > 0;
    const roleKey =
      !this.isMultiplayerMatch && fighter.isBot && fighter.personality ? fighter.personality : '';
    const hudKey = `${isSelf ? 1 : 0}|${isKo ? 1 : 0}|${isEliminated ? 1 : 0}|${isFrozen ? 1 : 0}|${isShocked ? 1 : 0}|${fighter.team ?? ''}|${fighter.color}|${fighter.animal}|${roleKey}|${fighter.name}|${fighter.score}|${targetScore}|${fighter.weaponType ?? ''}`;
    if (pill.dataset.hudKey === hudKey) return;
    pill.dataset.hudKey = hudKey;

    pill.classList.toggle('is-self', isSelf);
    pill.classList.toggle('is-ko', isKo);
    pill.classList.toggle('is-eliminated', isEliminated);
    pill.classList.toggle('is-team-red', fighter.team === 'red');
    pill.classList.toggle('is-team-blue', fighter.team === 'blue');

    dot.style.background =
      fighter.team === 'red' ? '#ff4757' : fighter.team === 'blue' ? '#2e86ff' : fighter.color;
    emoji.textContent = ANIMALS[fighter.animal].emoji;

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

    const ranked = [...snapshot.fighters].sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (a.id === snapshot.winnerId) return -1;
      if (b.id === snapshot.winnerId) return 1;
      if (a.alive !== b.alive) return a.alive ? -1 : 1;
      return b.hp - a.hp;
    });

    const isTeamMode =
      snapshot.gameMode === 'teams' ||
      snapshot.gameMode === 'soccer' ||
      snapshot.gameMode === 'candy_heist' ||
      snapshot.gameMode === 'hockey';
    const champion =
      ranked.find((f) => f.id === snapshot.winnerId) ??
      (isTeamMode ? null : ranked[0]);
    const championMeta = champion ? ANIMALS[champion.animal] : null;
    const championLabel = champion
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
      left.textContent = `${medals[idx]} ${teamMark}${ANIMALS[f.animal].emoji} ${f.name}`;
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

    const polaroidBox = document.createElement('div');
    polaroidBox.className = 'ap-polaroid-box';
    const polaroidStatus = document.createElement('div');
    polaroidStatus.className = 'ap-polaroid-status';
    const secs = Math.max(0, Math.ceil(snapshot.podiumBrawlTimer ?? 0));
    polaroidStatus.textContent = this.polaroidDataUrl
      ? '📸 Đã chụp xong ảnh kỷ niệm Polaroid!'
      : snapshot.photoSnapped
        ? '📸 Đang lưu ảnh Polaroid...'
        : `📸 Tự do quẩy trên bục! Chụp ảnh sau ${Math.max(1, secs)}s...`;
    this.lastPolaroidStatus = polaroidStatus.textContent;

    const polaroidImg = document.createElement('img');
    polaroidImg.className = `ap-polaroid-img${this.polaroidDataUrl ? '' : ' ap-hidden'}`;
    polaroidImg.alt = 'Ảnh kỷ niệm Polaroid Animal Party';
    if (this.polaroidDataUrl) {
      polaroidImg.src = this.polaroidDataUrl;
    }

    const polaroidDownload = document.createElement('a');
    polaroidDownload.className = `ap-btn ap-btn-blue ap-btn-sm ap-polaroid-dl${this.polaroidDataUrl ? '' : ' ap-hidden'}`;
    polaroidDownload.textContent = '📸 Tải Ảnh Polaroid';
    polaroidDownload.download = `animal-party-podium-${Date.now()}.png`;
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
      this.botDifficulty,
      (val) => {
        this.botDifficulty = val;
        this.callbacks.onChangeSoloDifficulty(val);
      }
    );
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
      this.touchPunchBtn.textContent = '🥊';
      return;
    }
    const meta = SPECTATOR_ITEMS.find((s) => s.id === this.selectedSpectatorItem);
    this.touchPunchBtn.textContent = meta?.emoji ?? '🍅';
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
    btn.classList.toggle('is-active', diffCount > 0);
    btn.textContent = diffCount > 0 ? `⚙️ Luật (${diffCount})` : '⚙️ Luật';
    btn.title = 'Tùy chỉnh Luật Chơi (1-Hit KO, 2x Lực đẩy, Trọng lực, Vũ khí...)';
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

  private openRewardsModal(): void {
    let lastRoll: CapsuleRollResult | null = null;
    this.openModal('🎰 Quà, Vệt Chạy, Danh Hiệu & Thành Tựu', (body) => {
      const renderContent = (): void => {
        body.innerHTML = '';
        const state = this.progression;
        const { unlockAll } = this.profileSummary;

        // 1. Star Coins + Prize Capsule
        const gachaCard = document.createElement('div');
        gachaCard.className = 'ap-modal-subcard ap-gacha-box';
        const coinPill = document.createElement('div');
        coinPill.className = 'ap-coin-pill';
        coinPill.textContent = `⭐ ${state.starCoins} Xu Sao`;

        const rollBtn = document.createElement('button');
        rollBtn.type = 'button';
        rollBtn.className = 'ap-btn ap-btn-green ap-btn-sm';
        rollBtn.textContent = `🎁 Quay Quà · ${CAPSULE_COST} ⭐`;
        rollBtn.disabled = state.starCoins < CAPSULE_COST;
        rollBtn.addEventListener('click', () => {
          if (!this.callbacks.onRollCapsule) return;
          lastRoll = this.callbacks.onRollCapsule();
          this.progression = lastRoll.state;
          this.syncProgression(lastRoll.state);
          renderContent();
        });
        gachaCard.append(coinPill, rollBtn);

        if (lastRoll && lastRoll.ok) {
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
    });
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
          dl.download = `animal-party-${p.createdAt}.png`;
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
        { key: 'dropkick', label: 'Đá bay' },
        { key: 'headbutt', label: 'Húc đầu' },
        { key: 'dodge', label: 'Né nhanh' },
        { key: 'guard', label: 'Khiên / Phản đòn' },
      ];

      const renderKeys = (): void => {
        if (!this.modalHostEl.contains(body)) {
          cleanupCapture();
          return;
        }
        body.innerHTML = '';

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
                draft = { ...draft, [f.key]: e.code };
                this.keybinds = { ...draft };
                this.callbacks.onSaveKeybinds?.(draft);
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
          '👥 Chế độ 2 Người (P2): Mũi Tên di chuyển · Shift Phải chạy · Enter/Numpad0 nhảy · / đấm · . túm · , đá · ; húc · \' né · ] khiên.';

        const resetBtn = document.createElement('button');
        resetBtn.type = 'button';
        resetBtn.className = 'ap-btn ap-btn-yellow ap-btn-sm';
        resetBtn.textContent = '↺ Khôi phục mặc định';
        resetBtn.addEventListener('click', () => {
          cleanupCapture();
          const def = this.callbacks.onResetKeybinds?.() ?? { ...DEFAULT_KEYBINDS };
          draft = { ...def };
          this.keybinds = { ...def };
          renderKeys();
        });

        body.append(grid, note, resetBtn);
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
        const meta = ANIMALS[e.animal];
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

    const isBtnActive = (id: AccessoryId, loadout: AccessoryLoadout): boolean => {
      if (id === 'none') {
        return loadout.head === 'none' && loadout.eyes === 'none' && loadout.back === 'none';
      }
      if (id === 'beanie' || id === 'crown') return loadout.head === id;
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
        } else if (id === 'beanie' || id === 'crown') {
          active = { ...active, head: active.head === id ? 'none' : id };
        } else if (id === 'goggles' || id === 'sunglasses') {
          active = { ...active, eyes: active.eyes === id ? 'none' : id };
        } else {
          active = { ...active, back: active.back === id ? 'none' : id };
        }
        syncBtns();
        onChange({ ...active });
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

    const makeActionBtn = (
      action: ActionKey,
      icon: string,
      title: string,
      variantClass: string
    ): HTMLButtonElement => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `ap-touch-btn ${variantClass}`;
      btn.textContent = icon;
      btn.title = title;
      btn.setAttribute('aria-label', title);

      let heldPointerId: number | null = null;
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
        heldPointerId = null;
        btn.classList.remove('is-pressed');
        this.callbacks.onTouchAction?.(action, false);
      };
      btn.addEventListener('pointerup', release);
      btn.addEventListener('pointercancel', release);
      return btn;
    };

    const punchBtn = makeActionBtn('punch', '🥊', 'Đấm / Tụ lực / Ném cà chua', 'btn-punch');
    this.touchPunchBtn = punchBtn;
    const grabBtn = makeActionBtn('grab', '✋', 'Túm / Nhặt / Bám mép', 'btn-grab');
    const jumpBtn = makeActionBtn('jump', '⬆️', 'Nhảy', 'btn-jump');
    const kickBtn = makeActionBtn('dropkick', '🦶', 'Đá bay', 'btn-kick');
    const headBtn = makeActionBtn('headbutt', '💥', 'Húc đầu', 'btn-head');
    const dodgeBtn = makeActionBtn('dodge', '⚡', 'Né nhanh', 'btn-dodge');
    const guardBtn = makeActionBtn('guard', '🛡️', 'Khiên / Phản đòn', 'btn-guard');

    actionsCluster.append(dodgeBtn, guardBtn, kickBtn, headBtn, grabBtn, jumpBtn, punchBtn);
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
    const show =
      this.screenMode === 'match' &&
      this.touchEnabled &&
      !this.renderedMatchEndPhase &&
      !this.soloPaused;
    if (this.matchScreenEl) {
      this.matchScreenEl.classList.toggle('is-touch-active', show);
    }
    if (this.touchOverlayEl) {
      this.touchOverlayEl.classList.toggle('ap-hidden', !show);
    }
    if (!show) {
      this.callbacks.onTouchMove?.(0, 0, false);
      (['jump', 'punch', 'grab', 'dropkick', 'headbutt', 'dodge', 'guard'] as ActionKey[]).forEach(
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
    window.setTimeout(() => {
      if (button.isConnected) {
        button.textContent = original;
      }
    }, 1500);
  }

  private pushGlobalToast(message: string, isError: boolean): void {
    const el = document.createElement('div');
    el.className = `ap-global-toast ${isError ? 'is-error' : 'is-info'}`;
    el.textContent = message;
    this.globalToastsEl.appendChild(el);
    window.setTimeout(() => {
      el.remove();
    }, 3200);
  }

  private getCleanName(): string {
    const trimmed = this.playerName.trim();
    return trimmed.length > 0 ? trimmed.slice(0, 16) : 'Người Chơi';
  }

  private syncCustomGlbUI(): void {
    const hasCustom = this.customModelActive.has(this.selectedAnimal);
    if (this.menuGlbStatusEl) {
      this.menuGlbStatusEl.textContent = hasCustom
        ? `✨ Đang dùng .glb riêng (${ANIMALS[this.selectedAnimal].name})`
        : '🧸 Mô hình 3D tùy chỉnh:';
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

  private clearMatchRefs(): void {
    if (this.broadcastTimerId !== null) {
      window.clearTimeout(this.broadcastTimerId);
      this.broadcastTimerId = null;
    }
    this.menuRoomCodeInput = null;
    this.menuRewardsBtn = null;
    this.menuMuteBtn = null;
    this.menuBgmBtn = null;
    this.menuQualityBtn = null;
    this.menuTaglineEl = null;
    this.menuGlbResetBtn = null;
    this.menuGlbStatusEl = null;
    this.soloBotCountPillsEl = null;
    this.soloBossBadgeEl = null;
    this.soloMapSelectEl = null;
    this.soloCoopBtn = null;
    this.soloRulesBtn = null;
    this.lobbyChatFeedEl = null;
    this.matchScreenEl = null;
    this.scoreStripEl = null;
    this.fighterPillMap.clear();
    this.roundBadgeEl = null;
    this.timerValueEl = null;
    this.teamScoreEl = null;
    this.photoFinishEl = null;
    this.matchPointBadgeEl = null;
    this.broadcastCardEl = null;
    this.chaosBannerEl = null;
    this.kothBarEl = null;
    this.spectatorBannerEl = null;
    this.spectatorItemButtons.clear();
    this.hazardBannerEl = null;
    this.fogVignetteEl = null;
    this.lastFogVignetteState = '';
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
    this.lastHazardWarning = null;
    this.lastRoundText = '';
    this.lastTimerText = '';
    this.lastTimerUrgent = false;
    this.lastTeamScoreKey = '';
    this.lastPhotoFinishActive = false;
    this.lastMatchPointActive = false;
    this.lastBroadcastRoundKey = '';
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
    this.hudTouchBtn = null;
    this.perfBadgeEl = null;
    this.controlsTextEl = null;
    this.controlsToggleBtn = null;
    this.touchOverlayEl = null;
    this.touchPunchBtn = null;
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
      .replace(/"/g, '&quot;');
  }
}
