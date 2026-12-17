import {
  ACCESSORIES,
  ACCESSORY_IDS,
  ANIMAL_IDS,
  ANIMALS,
  BOT_DIFFICULTIES,
  BOT_DIFFICULTY_IDS,
  BOT_PERSONALITIES,
  MAP_IDS,
  MAPS,
  PHYSICS,
  SOLO_MODE_IDS,
  SOLO_MODES,
} from '../../shared/constants';
import type {
  AccessoryId,
  AnimalId,
  BotDifficulty,
  EmoteType,
  FighterSnapshot,
  GameSnapshot,
  GraphicsQuality,
  LanInfo,
  LobbySettings,
  LobbyState,
  MapChoice,
  SoloMode,
  TransportMode,
  WeaponType,
} from '../../shared/types';
import type { SoloStats } from '../net/LocalGameClient';

export interface SoloMatchSummary extends SoloStats {
  winStreak: number;
}

export interface UIManagerCallbacks {
  onSelectAnimal: (animal: AnimalId) => void;
  onSelectAccessory: (accessory: AccessoryId) => void;
  onLoadCustomGlb: (animal: AnimalId, file: File) => void;
  onClearCustomGlb: (animal: AnimalId) => void;
  onNameChange: (name: string) => void;
  onStartSolo: (options: {
    name: string;
    animal: AnimalId;
    accessory: AccessoryId;
    soloMode: SoloMode;
    botDifficulty: BotDifficulty;
    map: MapChoice;
    botCount: number;
    targetScore: number;
  }) => void;
  onCreateRoom: (options: {
    name: string;
    animal: AnimalId;
    accessory: AccessoryId;
  }) => void;
  onJoinRoom: (options: {
    roomCode: string;
    name: string;
    animal: AnimalId;
    accessory: AccessoryId;
  }) => void;
  onLobbySelectAnimal: (animal: AnimalId) => void;
  onLobbySelectAccessory: (accessory: AccessoryId) => void;
  onLobbyUpdateSettings: (settings: Partial<LobbySettings>) => void;
  onLobbyToggleReady: () => void;
  onLobbyStartGame: () => void;
  onLobbyLeave: () => void;
  onToggleMute: () => void;
  onToggleBgm: () => void;
  onToggleQuality: () => void;
  onToggleFullscreen: () => void;
  onEmote: (emote: EmoteType) => void;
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
};

const MAP_OPTIONS: Array<{ value: MapChoice; label: string }> = [
  { value: 'random', label: '🎲 Ngẫu nhiên' },
  ...MAP_IDS.map((id) => ({ value: id, label: MAPS[id].name })),
];

export class UIManager {
  private readonly root: HTMLElement;
  private readonly callbacks: UIManagerCallbacks;
  private readonly globalToastsEl: HTMLElement;

  // Menu state
  private selectedAnimal: AnimalId = 'corgi';
  private selectedAccessory: AccessoryId = 'none';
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

  // Active screen references
  private screenMode: 'menu' | 'lobby' | 'match' = 'menu';
  private screenEl: HTMLElement;

  // Menu DOM refs
  private menuRoomCodeInput: HTMLInputElement | null = null;
  private menuMuteBtn: HTMLButtonElement | null = null;
  private menuBgmBtn: HTMLButtonElement | null = null;
  private menuQualityBtn: HTMLButtonElement | null = null;
  private menuTaglineEl: HTMLElement | null = null;
  private menuGlbResetBtn: HTMLButtonElement | null = null;
  private menuGlbStatusEl: HTMLElement | null = null;
  private soloBotCountPillsEl: HTMLElement | null = null;
  private soloBossBadgeEl: HTMLElement | null = null;

  // Match HUD refs (updated incrementally without breaking event handlers)
  private localPlayerId: string | null = null;
  private isMultiplayerMatch = false;
  private scoreStripEl: HTMLElement | null = null;
  private fighterPillMap = new Map<string, HTMLElement>();
  private roundBadgeEl: HTMLElement | null = null;
  private timerValueEl: HTMLElement | null = null;
  private hazardBannerEl: HTMLElement | null = null;
  private lastHazardWarning: string | null = null;
  private lastRoundText = '';
  private lastTimerText = '';
  private lastTimerUrgent = false;
  private lastRoundEndKey = '';
  private lastPerfBadgeKey = '';
  private hudMuteBtn: HTMLButtonElement | null = null;
  private hudBgmBtn: HTMLButtonElement | null = null;
  private hudQualityBtn: HTMLButtonElement | null = null;
  private perfBadgeEl: HTMLElement | null = null;
  private controlsTextEl: HTMLElement | null = null;
  private controlsToggleBtn: HTMLButtonElement | null = null;
  private feedStackEl: HTMLElement | null = null;
  private roundEndEl: HTMLElement | null = null;
  private matchEndEl: HTMLElement | null = null;
  private pauseOverlayEl: HTMLElement | null = null;
  private pauseDiffGroupEl: HTMLElement | null = null;
  private renderedMatchEndPhase = false;

  constructor(container: HTMLElement, callbacks: UIManagerCallbacks) {
    this.root = container;
    this.callbacks = callbacks;

    this.screenEl = document.createElement('div');
    this.screenEl.style.width = '100%';
    this.screenEl.style.height = '100%';
    this.root.appendChild(this.screenEl);

    this.globalToastsEl = document.createElement('div');
    this.globalToastsEl.className = 'ap-global-toasts';
    this.root.appendChild(this.globalToastsEl);
  }

  showMenu(opts: {
    name: string;
    animal: AnimalId;
    accessory?: AccessoryId;
    soloMode?: SoloMode;
    botDifficulty?: BotDifficulty;
    hasCustomModel?: boolean;
    prefilledRoomCode?: string;
    muted: boolean;
    bgmEnabled: boolean;
    quality?: GraphicsQuality;
  }): void {
    this.screenMode = 'menu';
    this.playerName = opts.name || 'Người Chơi';
    this.selectedAnimal = opts.animal;
    if (opts.accessory !== undefined) {
      this.selectedAccessory = opts.accessory;
    }
    if (opts.soloMode !== undefined) {
      this.soloMode = opts.soloMode;
    }
    if (opts.botDifficulty !== undefined) {
      this.botDifficulty = opts.botDifficulty;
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
    const sub = document.createElement('div');
    sub.className = 'ap-subtitle';
    sub.textContent = 'Đấu Trường Thú Bông 3D';
    brandWrap.append(logo, sub);

    const headerActions = document.createElement('div');
    headerActions.className = 'ap-header-actions';
    this.menuQualityBtn = this.makeQualityBtn((btn) => {
      btn.blur();
      this.callbacks.onToggleQuality();
    });
    this.menuMuteBtn = this.makeIconBtn(this.muted ? '🔇' : '🔊', 'Âm thanh hiệu ứng', () =>
      this.callbacks.onToggleMute()
    );
    this.menuBgmBtn = this.makeIconBtn(this.bgmEnabled ? '🎵' : '🚫', 'Nhạc nền', () =>
      this.callbacks.onToggleBgm()
    );
    headerActions.append(this.menuQualityBtn, this.menuMuteBtn, this.menuBgmBtn);
    header.append(brandWrap, headerActions);
    dock.appendChild(header);

    // 2. Character Card
    const charCard = document.createElement('div');
    charCard.className = 'ap-card ap-menu-section';

    const nameRow = document.createElement('div');
    nameRow.className = 'ap-name-row';
    const nameLabel = document.createElement('label');
    nameLabel.className = 'ap-label';
    nameLabel.textContent = 'Tên thú bông';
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
    nameRow.append(nameLabel, nameInput);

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

    // Wardrobe: Accessory pills + Custom .glb loader
    const wardrobeWrap = document.createElement('div');
    wardrobeWrap.className = 'ap-wardrobe-block';
    const accLabel = document.createElement('span');
    accLabel.className = 'ap-label';
    accLabel.textContent = 'Phụ kiện';
    const accPills = this.makePillSelector<AccessoryId>(
      ACCESSORY_IDS.map((id) => ({
        value: id,
        label: `${ACCESSORIES[id].emoji} ${ACCESSORIES[id].name}`,
      })),
      this.selectedAccessory,
      (acc) => {
        this.selectedAccessory = acc;
        this.callbacks.onSelectAccessory(acc);
      }
    );
    wardrobeWrap.append(accLabel, accPills);
    charCard.appendChild(wardrobeWrap);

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
    uploadBtn.textContent = '📦 Nạp file .glb';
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
    charCard.appendChild(glbRow);
    this.syncCustomGlbUI();

    dock.appendChild(charCard);

    // 3. Solo + AI Bots Card
    const soloCard = document.createElement('div');
    soloCard.className = 'ap-card ap-menu-section';

    const soloTitle = document.createElement('div');
    soloTitle.className = 'ap-section-title';
    soloTitle.innerHTML = '<span>⚡ Chơi Ngay (Solo + AI Bots)</span>';
    soloCard.appendChild(soloTitle);

    const modeRow = document.createElement('div');
    modeRow.className = 'ap-inline-row';
    const modeLabel = document.createElement('span');
    modeLabel.className = 'ap-label';
    modeLabel.textContent = 'Chế độ';
    const modePills = this.makePillSelector<SoloMode>(
      SOLO_MODE_IDS.map((id) => ({
        value: id,
        label: `${SOLO_MODES[id].emoji} ${SOLO_MODES[id].name}`,
      })),
      this.soloMode,
      (val) => {
        this.soloMode = val;
        this.syncSoloBotCountUI();
      }
    );
    modeRow.append(modeLabel, modePills);
    soloCard.appendChild(modeRow);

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

    const mapGroupWrap = document.createElement('div');
    const mapLabel = document.createElement('span');
    mapLabel.className = 'ap-label';
    mapLabel.textContent = 'Đấu trường';
    const mapPills = this.makePillSelector<MapChoice>(
      MAP_OPTIONS,
      this.soloMap,
      (val) => {
        this.soloMap = val;
      }
    );
    mapGroupWrap.append(mapLabel, mapPills);
    soloCard.appendChild(mapGroupWrap);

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
        soloMode: this.soloMode,
        botDifficulty: this.botDifficulty,
        map: this.soloMap,
        botCount: this.soloMode === 'duel' ? 1 : this.soloBotCount,
        targetScore: this.soloTargetScore,
      });
    });
    soloCard.appendChild(playBtn);
    dock.appendChild(soloCard);

    // 4. Multiplayer LAN / Online Card
    const multiCard = document.createElement('div');
    multiCard.className = 'ap-card ap-menu-section';

    const multiTitle = document.createElement('div');
    multiTitle.className = 'ap-section-title';
    multiTitle.innerHTML = '<span>🌐 Chơi Mạng (LAN / Online)</span>';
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

  showLobby(lobby: LobbyState, localPlayerId: string, lanInfo: LanInfo | null): void {
    this.screenMode = 'lobby';
    this.clearMatchRefs();
    this.renderLobby(lobby, localPlayerId, lanInfo);
  }

  updateLobby(lobby: LobbyState, localPlayerId: string, lanInfo: LanInfo | null): void {
    if (this.screenMode !== 'lobby') {
      this.showLobby(lobby, localPlayerId, lanInfo);
      return;
    }
    this.renderLobby(lobby, localPlayerId, lanInfo);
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
    this.lastRoundEndKey = '';
    this.lastPerfBadgeKey = '';
    this.renderedMatchEndPhase = false;
    this.fighterPillMap.clear();

    this.screenEl.innerHTML = '';
    const wrapper = document.createElement('div');
    wrapper.className = 'ap-match-screen';

    // Top bar
    const hudTop = document.createElement('div');
    hudTop.className = 'ap-hud-top';

    const scoreStrip = document.createElement('div');
    scoreStrip.className = 'ap-score-strip';
    this.scoreStripEl = scoreStrip;

    const centerTop = document.createElement('div');
    centerTop.className = 'ap-center-top';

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

    const hazardBanner = document.createElement('div');
    hazardBanner.className = 'ap-hazard-banner ap-hidden';
    this.hazardBannerEl = hazardBanner;
    centerTop.append(timerBar, hazardBanner);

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
    topRight.append(this.hudQualityBtn, this.hudMuteBtn, this.hudBgmBtn, fsBtn, leaveBtn);

    hudTop.append(scoreStrip, centerTop, topRight);

    // Bottom Left: Emotes + Collapsible controls
    const bottomLeft = document.createElement('div');
    bottomLeft.className = 'ap-bottom-left';

    const emoteBar = document.createElement('div');
    emoteBar.className = 'ap-emote-bar';
    const emotes: Array<{ type: EmoteType; label: string }> = [
      { type: 'wave', label: '1 👋' },
      { type: 'dance', label: '2 💃' },
      { type: 'angry', label: '3 😤' },
    ];
    for (const em of emotes) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'ap-btn ap-btn-yellow ap-btn-sm';
      b.textContent = em.label;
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
      'WASD Di chuyển · Space Nhảy · J/Chuột trái Đấm · K/Chuột phải Túm/Ném · L/Q Đá bay · F/E Húc · Shift Chạy';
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
    bottomLeft.append(emoteBar, controlsPill);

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

    wrapper.append(hudTop, bottomLeft, feedStack, roundEnd, matchEnd);

    if (!opts.isMultiplayer) {
      const pauseOverlay = this.buildSoloPauseOverlay();
      this.pauseOverlayEl = pauseOverlay;
      wrapper.appendChild(pauseOverlay);
    } else {
      this.pauseOverlayEl = null;
      this.pauseDiffGroupEl = null;
    }

    this.screenEl.appendChild(wrapper);
  }

  showSoloPause(visible: boolean, difficulty?: BotDifficulty): void {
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
      const roundText = `Hiệp ${snapshot.round}`;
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

    // 3. Hazard Warning
    if (this.hazardBannerEl) {
      const warn = snapshot.hazard.warning ?? null;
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
        }
      } else if (this.renderedMatchEndPhase) {
        this.renderedMatchEndPhase = false;
        this.matchEndEl.classList.add('ap-hidden');
      }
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
    for (const btn of [this.menuQualityBtn, this.hudQualityBtn]) {
      if (!btn) continue;
      btn.textContent = label;
      btn.title = title;
      btn.setAttribute('aria-label', title);
      btn.classList.toggle('is-smooth', isSmooth);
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
    this.clearMatchRefs();
    this.root.innerHTML = '';
  }

  private renderLobby(lobby: LobbyState, localPlayerId: string, lanInfo: LanInfo | null): void {
    const isHost = lobby.hostId === localPlayerId;
    const localPlayer = lobby.players.find((p) => p.id === localPlayerId);
    const localAnimal = localPlayer?.animal ?? this.selectedAnimal;
    const localAccessory: AccessoryId = localPlayer?.accessory ?? this.selectedAccessory;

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

    const leaveBtn = document.createElement('button');
    leaveBtn.type = 'button';
    leaveBtn.className = 'ap-btn ap-btn-red ap-btn-sm';
    leaveBtn.textContent = 'Rời Phòng';
    leaveBtn.addEventListener('click', () => this.callbacks.onLobbyLeave());

    top.append(codeBox, leaveBtn);
    panel.appendChild(top);

    // Invite / LAN IP strip + P2P connection summary
    const lanBanner = document.createElement('div');
    lanBanner.className = 'ap-lan-banner';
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

    lanBanner.append(lanTitle, lanCodeEl, p2pSummary);
    panel.appendChild(lanBanner);

    // Body: Roster + Controls
    const body = document.createElement('div');
    body.className = 'ap-lobby-body';

    // Roster 6 slots
    const rosterCol = document.createElement('div');
    const rosterTitle = document.createElement('div');
    rosterTitle.className = 'ap-section-title';
    rosterTitle.style.marginBottom = '8px';
    rosterTitle.textContent = `👥 Đấu thủ (${lobby.players.length + lobby.settings.botCount}/${lobby.maxFighters})`;

    const rosterGrid = document.createElement('div');
    rosterGrid.className = 'ap-roster-grid';

    for (const p of lobby.players) {
      const meta = ANIMALS[p.animal];
      const card = document.createElement('div');
      card.className = `ap-slot-card${p.id === localPlayerId ? ' is-self' : ''}`;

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
      if (p.isHost) {
        const hostChip = document.createElement('span');
        hostChip.className = 'ap-chip ap-chip-p2p';
        hostChip.textContent = '⚡ Chủ phòng P2P';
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
      const accBadge =
        p.accessory && p.accessory !== 'none' ? ` ${ACCESSORIES[p.accessory].emoji}` : '';
      animalTag.textContent = `${meta.name}${accBadge}`;
      metaEl.appendChild(animalTag);

      info.append(nameEl, metaEl);
      card.append(avatar, info);
      rosterGrid.appendChild(card);
    }

    const botSlots = Math.min(
      lobby.settings.botCount,
      Math.max(0, lobby.maxFighters - lobby.players.length)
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
      subEl.textContent = 'Tự động ghép thú';
      info.append(nameEl, subEl);
      card.append(avatar, info);
      rosterGrid.appendChild(card);
    }

    const emptySlots = Math.max(0, lobby.maxFighters - lobby.players.length - botSlots);
    for (let i = 0; i < emptySlots; i += 1) {
      const empty = document.createElement('div');
      empty.className = 'ap-slot-card is-empty';
      empty.textContent = 'Đang chờ người chơi...';
      rosterGrid.appendChild(empty);
    }

    rosterCol.append(rosterTitle, rosterGrid);

    // Side Column: Animal picker + Host/Guest controls
    const sideCol = document.createElement('div');
    sideCol.className = 'ap-lobby-side';

    const animalBox = document.createElement('div');
    animalBox.className = 'ap-lobby-box';
    const animalTitle = document.createElement('div');
    animalTitle.className = 'ap-section-title';
    animalTitle.textContent = '🧸 Chọn Thú Của Bạn';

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

    const lobbyAccLabel = document.createElement('span');
    lobbyAccLabel.className = 'ap-label';
    lobbyAccLabel.style.marginTop = '4px';
    lobbyAccLabel.textContent = 'Phụ kiện';
    const lobbyAccPills = this.makePillSelector<AccessoryId>(
      ACCESSORY_IDS.map((id) => ({
        value: id,
        label: `${ACCESSORIES[id].emoji} ${ACCESSORIES[id].name}`,
      })),
      localAccessory,
      (acc) => {
        this.selectedAccessory = acc;
        this.callbacks.onLobbySelectAccessory(acc);
      }
    );
    animalBox.append(lobbyAccLabel, lobbyAccPills);

    sideCol.appendChild(animalBox);

    // Settings Box
    const settingsBox = document.createElement('div');
    settingsBox.className = 'ap-lobby-box';
    const settingsTitle = document.createElement('div');
    settingsTitle.className = 'ap-section-title';
    settingsTitle.textContent = isHost ? '⚙️ Cài Đặt (Chủ Phòng)' : '⚙️ Thông Tin Trận Đấu';
    settingsBox.appendChild(settingsTitle);

    if (isHost) {
      const mapLabel = document.createElement('span');
      mapLabel.className = 'ap-label';
      mapLabel.textContent = 'Đấu trường';
      const mapPills = this.makePillSelector<MapChoice>(
        MAP_OPTIONS,
        lobby.settings.map,
        (map) => this.callbacks.onLobbyUpdateSettings({ map })
      );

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
        mapLabel,
        mapPills,
        botCrownRow,
        lobbyDiffLabel,
        lobbyDiffPills
      );
    } else {
      const mapName =
        lobby.settings.map === 'random' ? 'Ngẫu nhiên' : MAPS[lobby.settings.map].name;
      const diffMeta = BOT_DIFFICULTIES[lobby.settings.botDifficulty ?? 'normal'];
      const summary = document.createElement('div');
      summary.style.fontSize = '14px';
      summary.style.fontWeight = '700';
      summary.innerHTML = `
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
      const totalFighters = lobby.players.length + botSlots;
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
    const roleKey =
      !this.isMultiplayerMatch && fighter.isBot && fighter.personality ? fighter.personality : '';
    const hudKey = `${isSelf ? 1 : 0}|${isKo ? 1 : 0}|${isEliminated ? 1 : 0}|${fighter.color}|${fighter.animal}|${roleKey}|${fighter.name}|${fighter.score}|${targetScore}|${fighter.weaponType ?? ''}`;
    if (pill.dataset.hudKey === hudKey) return;
    pill.dataset.hudKey = hudKey;

    pill.classList.toggle('is-self', isSelf);
    pill.classList.toggle('is-ko', isKo);
    pill.classList.toggle('is-eliminated', isEliminated);

    dot.style.background = fighter.color;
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

    const champion =
      ranked.find((f) => f.id === snapshot.winnerId) ?? ranked[0];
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
      const left = document.createElement('span');
      left.textContent = `${medals[idx]} ${ANIMALS[f.animal].emoji} ${f.name}`;
      const right = document.createElement('span');
      right.textContent = `${f.score} 👑`;
      row.append(left, right);
      list.appendChild(row);
    });

    this.matchEndEl.append(header, list);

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

  private syncSoloBotCountUI(): void {
    const isDuel = this.soloMode === 'duel';
    if (this.soloBotCountPillsEl) {
      this.soloBotCountPillsEl.classList.toggle('ap-hidden', isDuel);
    }
    if (this.soloBossBadgeEl) {
      this.soloBossBadgeEl.classList.toggle('ap-hidden', !isDuel);
    }
  }

  private makePillSelector<T>(
    options: Array<{ value: T; label: string; disabled?: boolean }>,
    current: T,
    onChange: (value: T) => void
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
      group.appendChild(btn);
    }

    return group;
  }

  private formatQualityLabel(quality: GraphicsQuality): string {
    return quality === 'smooth' ? '⚡ Mượt' : '✨ Cao';
  }

  private formatQualityTitle(quality: GraphicsQuality): string {
    return quality === 'smooth'
      ? 'Đồ họa Mượt (tối ưu FPS cao) — nhấn để chuyển Cao'
      : 'Đồ họa Cao (bóng đổ & ánh sáng) — nhấn để chuyển Mượt';
  }

  private makeQualityBtn(onClick: (btn: HTMLButtonElement) => void): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `ap-btn ap-btn-sm ap-btn-quality${this.quality === 'smooth' ? ' is-smooth' : ''}`;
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

  private clearMatchRefs(): void {
    this.menuRoomCodeInput = null;
    this.menuMuteBtn = null;
    this.menuBgmBtn = null;
    this.menuQualityBtn = null;
    this.menuTaglineEl = null;
    this.menuGlbResetBtn = null;
    this.menuGlbStatusEl = null;
    this.soloBotCountPillsEl = null;
    this.soloBossBadgeEl = null;
    this.scoreStripEl = null;
    this.fighterPillMap.clear();
    this.roundBadgeEl = null;
    this.timerValueEl = null;
    this.hazardBannerEl = null;
    this.lastHazardWarning = null;
    this.lastRoundText = '';
    this.lastTimerText = '';
    this.lastTimerUrgent = false;
    this.lastRoundEndKey = '';
    this.lastPerfBadgeKey = '';
    this.hudMuteBtn = null;
    this.hudBgmBtn = null;
    this.hudQualityBtn = null;
    this.perfBadgeEl = null;
    this.controlsTextEl = null;
    this.controlsToggleBtn = null;
    this.feedStackEl = null;
    this.roundEndEl = null;
    this.matchEndEl = null;
    this.pauseOverlayEl = null;
    this.pauseDiffGroupEl = null;
    this.renderedMatchEndPhase = false;
  }

  private escapeHtml(text: string): string {
    return text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }
}
