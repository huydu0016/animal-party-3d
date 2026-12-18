import type {
  AchievementId,
  AnimalId,
  ControlPresetId,
  MapId,
  MatchPlayerStats,
  TitleId,
  TrailId,
} from '../../shared/types';
import {
  ACHIEVEMENTS,
  ACHIEVEMENT_IDS,
  ANIMAL_IDS,
  DEFAULT_ANIMAL_ID,
  isValidAnimalId,
  normalizeAnimalId,
  TITLES,
  TITLE_IDS,
  TRAILS,
  TRAIL_IDS,
} from '../../shared/constants';

export interface KeybindConfig {
  moveUp: string;
  moveDown: string;
  moveLeft: string;
  moveRight: string;
  jump: string;
  punch: string;
  grab: string;
  dropkick: string;
  headbutt: string;
  dodge: string;
  guard: string;
  sprint: string;
  ult: string;
}

export const OFFICE_KEYBINDS: KeybindConfig = {
  moveUp: 'KeyW',
  moveDown: 'KeyS',
  moveLeft: 'KeyA',
  moveRight: 'KeyD',
  jump: 'Space',
  punch: 'KeyJ',
  grab: 'KeyE',
  dropkick: 'KeyQ',
  headbutt: 'KeyF',
  dodge: 'KeyC',
  guard: 'KeyR',
  sprint: 'ShiftLeft',
  ult: 'KeyX',
};

export const BRAWLER_KEYBINDS: KeybindConfig = {
  moveUp: 'KeyW',
  moveDown: 'KeyS',
  moveLeft: 'KeyA',
  moveRight: 'KeyD',
  jump: 'Space',
  punch: 'KeyJ',
  grab: 'KeyI',
  dropkick: 'KeyK',
  headbutt: 'KeyL',
  dodge: 'KeyC',
  guard: 'KeyR',
  sprint: 'ShiftLeft',
  ult: 'KeyX',
};

export const DEFAULT_KEYBINDS: KeybindConfig = { ...BRAWLER_KEYBINDS };

export const CAPSULE_COST = 50;
const DUPLICATE_REFUND_COINS = 20;

const PROGRESSION_STORAGE_KEY = 'ap_progression_v1';
const KEYBINDS_STORAGE_KEY = 'ap_keybinds_v1';
export const CONTROL_PRESET_STORAGE_KEY = 'ap_control_preset_v1';
const memoryStorage = new Map<string, string>();

export interface DailyQuestItem {
  id: string;
  title: string;
  emoji: string;
  target: number;
  progress: number;
  rewardCoins: number;
  rewardXp: number;
  claimed: boolean;
}

export interface CareerStats {
  animalPlayCounts: Partial<Record<AnimalId, number>>;
  cratesBroken: number;
  bossesDefeated: number;
  northPoleWins: number;
  highestCombo: number;
}

export interface RankInfo {
  level: number;
  tierName: string;
  tierEmoji: string;
  currentXp: number;
  nextLevelXp: number;
  progressRatio: number;
  totalXp: number;
}

export interface ProgressionState {
  starCoins: number;
  xp: number;
  unlockedAchievements: AchievementId[];
  unlockedTrails: TrailId[];
  unlockedTitles: TitleId[];
  equippedTrail: TrailId;
  equippedTitle: TitleId;
  totals: {
    wins: number;
    matches: number;
    kos: number;
    parries: number;
    selfBonks: number;
    shovelElims: number;
    blackholeSurvived: number;
    candyScored: number;
    winStreak: number;
  };
  career: CareerStats;
  dailyDate: string;
  dailyQuests: DailyQuestItem[];
}

export interface GiftBoxRewardResult {
  ok: boolean;
  reason?: 'insufficient_coins';
  kind?: 'trail' | 'title' | 'coins';
  itemId?: TrailId | TitleId;
  label: string;
  emoji: string;
  bonusCoins: number;
  state: ProgressionState;
}

export interface CapsuleRollResult {
  ok: boolean;
  reason?: 'insufficient_coins';
  kind?: 'trail' | 'title' | 'coins';
  itemId?: TrailId | TitleId;
  label: string;
  emoji: string;
  isDuplicate: boolean;
  refundCoins: number;
  state: ProgressionState;
}

function readStorageItem(key: string): string | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage.getItem(key);
    }
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis && globalThis.localStorage) {
      return globalThis.localStorage.getItem(key);
    }
  } catch {
    // Fall back to in-memory storage when localStorage is blocked
  }
  return memoryStorage.get(key) ?? null;
}

function writeStorageItem(key: string, value: string): void {
  memoryStorage.set(key, value);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(key, value);
      return;
    }
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis && globalThis.localStorage) {
      globalThis.localStorage.setItem(key, value);
    }
  } catch {
    // Ignore quota/sandbox errors
  }
}

function getTodayDateKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function createDailyQuestTemplates(): DailyQuestItem[] {
  return [
    {
      id: 'q_crates',
      title: 'Đập 3 Hộp Quà Giáng Sinh',
      emoji: '🎁',
      target: 3,
      progress: 0,
      rewardCoins: 35,
      rewardXp: 90,
      claimed: false,
    },
    {
      id: 'q_festive_ko',
      title: 'Hạ gục 3 đối thủ khi đội Mũ Noel hoặc Sừng Tuần Lộc',
      emoji: '🎅',
      target: 3,
      progress: 0,
      rewardCoins: 45,
      rewardXp: 110,
      claimed: false,
    },
    {
      id: 'q_arctic',
      title: 'Chơi 2 trận (hoặc thắng Làng Bắc Cực / Boss Raid)',
      emoji: '❄️',
      target: 2,
      progress: 0,
      rewardCoins: 40,
      rewardXp: 120,
      claimed: false,
    },
  ];
}

function createDefaultProgression(): ProgressionState {
  return {
    starCoins: 0,
    xp: 0,
    unlockedAchievements: [],
    unlockedTrails: ['none'],
    unlockedTitles: ['none'],
    equippedTrail: 'none',
    equippedTitle: 'none',
    totals: {
      wins: 0,
      matches: 0,
      kos: 0,
      parries: 0,
      selfBonks: 0,
      shovelElims: 0,
      blackholeSurvived: 0,
      candyScored: 0,
      winStreak: 0,
    },
    career: {
      animalPlayCounts: {},
      cratesBroken: 0,
      bossesDefeated: 0,
      northPoleWins: 0,
      highestCombo: 0,
    },
    dailyDate: getTodayDateKey(),
    dailyQuests: createDailyQuestTemplates(),
  };
}

const MAX_SAFE_STAT = 1_000_000_000;

function toNonNegInt(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.min(MAX_SAFE_STAT, Math.max(0, Math.floor(value)))
    : 0;
}

export function getRankInfo(xp: number): RankInfo {
  const totalXp = toNonNegInt(xp);
  // Cumulative XP to reach level (1 + k) is sum_{j=0..k-1}(120 + 45j) = (45k^2 + 195k) / 2.
  const xpForLevelUps = (k: number): number => (45 * k * k + 195 * k) / 2;
  let k = Math.max(0, Math.floor((-195 + Math.sqrt(38025 + 360 * totalXp)) / 90));
  while (xpForLevelUps(k + 1) <= totalXp) k += 1;
  while (k > 0 && xpForLevelUps(k) > totalXp) k -= 1;

  const level = k + 1;
  const remaining = totalXp - xpForLevelUps(k);
  const nextLevelXp = 120 + k * 45;

  let tierName = 'Đồng';
  let tierEmoji = '🥉';
  if (level >= 26) {
    tierName = 'Huyền Thoại Thú Bông';
    tierEmoji = '👑';
  } else if (level >= 19) {
    tierName = 'Kim Cương';
    tierEmoji = '💠';
  } else if (level >= 13) {
    tierName = 'Bạch Kim';
    tierEmoji = '💎';
  } else if (level >= 8) {
    tierName = 'Vàng';
    tierEmoji = '🥇';
  } else if (level >= 4) {
    tierName = 'Bạc';
    tierEmoji = '🥈';
  }

  return {
    level,
    tierName,
    tierEmoji,
    currentXp: remaining,
    nextLevelXp,
    progressRatio: nextLevelXp > 0 ? Math.min(1, remaining / nextLevelXp) : 0,
    totalXp,
  };
}

function sanitizeCareerStats(rawCareer: unknown): CareerStats {
  const src = rawCareer && typeof rawCareer === 'object' ? (rawCareer as Partial<CareerStats>) : {};
  const counts: Partial<Record<AnimalId, number>> = {};
  if (src.animalPlayCounts && typeof src.animalPlayCounts === 'object') {
    for (const id of ANIMAL_IDS) {
      const val = toNonNegInt((src.animalPlayCounts as Record<string, unknown>)[id]);
      if (val > 0) counts[id] = val;
    }
  }
  return {
    animalPlayCounts: counts,
    cratesBroken: toNonNegInt(src.cratesBroken),
    bossesDefeated: toNonNegInt(src.bossesDefeated),
    northPoleWins: toNonNegInt(src.northPoleWins),
    highestCombo: toNonNegInt(src.highestCombo),
  };
}

function sanitizeDailyQuests(rawDate: unknown, rawQuests: unknown): { dailyDate: string; dailyQuests: DailyQuestItem[] } {
  const today = getTodayDateKey();
  const templates = createDailyQuestTemplates();
  if (typeof rawDate !== 'string' || rawDate !== today || !Array.isArray(rawQuests)) {
    return { dailyDate: today, dailyQuests: templates };
  }

  const byId = new Map<string, Partial<DailyQuestItem>>();
  for (const item of rawQuests) {
    if (item && typeof item === 'object' && typeof (item as DailyQuestItem).id === 'string') {
      byId.set((item as DailyQuestItem).id, item as Partial<DailyQuestItem>);
    }
  }

  const merged = templates.map((tpl) => {
    const saved = byId.get(tpl.id);
    if (!saved) return tpl;
    return {
      ...tpl,
      progress: Math.min(tpl.target, toNonNegInt(saved.progress)),
      claimed: Boolean(saved.claimed),
    };
  });
  return { dailyDate: today, dailyQuests: merged };
}

function sanitizeProgression(raw: unknown, unlockAll = false): ProgressionState {
  const def = createDefaultProgression();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return unlockAll ? applyUnlockAllView(def) : def;
  }

  const obj = raw as Partial<ProgressionState> & { totals?: Partial<ProgressionState['totals']> };

  const achievements = new Set<AchievementId>();
  if (Array.isArray(obj.unlockedAchievements)) {
    for (const id of obj.unlockedAchievements) {
      if (typeof id === 'string' && ACHIEVEMENT_IDS.includes(id as AchievementId)) {
        achievements.add(id as AchievementId);
      }
    }
  }

  const trails = new Set<TrailId>(unlockAll ? TRAIL_IDS : ['none']);
  if (!unlockAll && Array.isArray(obj.unlockedTrails)) {
    for (const id of obj.unlockedTrails) {
      if (typeof id === 'string' && TRAIL_IDS.includes(id as TrailId)) {
        trails.add(id as TrailId);
      }
    }
  }

  const titles = new Set<TitleId>(unlockAll ? TITLE_IDS : ['none']);
  if (!unlockAll && Array.isArray(obj.unlockedTitles)) {
    for (const id of obj.unlockedTitles) {
      if (typeof id === 'string' && TITLE_IDS.includes(id as TitleId)) {
        titles.add(id as TitleId);
      }
    }
  }

  const equippedTrail: TrailId =
    typeof obj.equippedTrail === 'string' && trails.has(obj.equippedTrail as TrailId)
      ? (obj.equippedTrail as TrailId)
      : 'none';
  const equippedTitle: TitleId =
    typeof obj.equippedTitle === 'string' && titles.has(obj.equippedTitle as TitleId)
      ? (obj.equippedTitle as TitleId)
      : 'none';

  const t: Partial<ProgressionState['totals']> =
    obj.totals && typeof obj.totals === 'object' ? obj.totals : {};
  const { dailyDate, dailyQuests } = sanitizeDailyQuests(obj.dailyDate, obj.dailyQuests);

  return {
    starCoins: toNonNegInt(obj.starCoins),
    xp: toNonNegInt(obj.xp),
    unlockedAchievements: ACHIEVEMENT_IDS.filter((id) => achievements.has(id)),
    unlockedTrails: TRAIL_IDS.filter((id) => trails.has(id)),
    unlockedTitles: TITLE_IDS.filter((id) => titles.has(id)),
    equippedTrail,
    equippedTitle,
    totals: {
      wins: toNonNegInt(t.wins),
      matches: toNonNegInt(t.matches),
      kos: toNonNegInt(t.kos),
      parries: toNonNegInt(t.parries),
      selfBonks: toNonNegInt(t.selfBonks),
      shovelElims: toNonNegInt(t.shovelElims),
      blackholeSurvived: toNonNegInt(t.blackholeSurvived),
      candyScored: toNonNegInt(t.candyScored),
      winStreak: toNonNegInt(t.winStreak),
    },
    career: sanitizeCareerStats(obj.career),
    dailyDate,
    dailyQuests,
  };
}

function applyUnlockAllView(state: ProgressionState): ProgressionState {
  return {
    ...state,
    unlockedTrails: [...TRAIL_IDS],
    unlockedTitles: [...TITLE_IDS],
    totals: { ...state.totals },
    career: {
      ...state.career,
      animalPlayCounts: { ...state.career.animalPlayCounts },
    },
    dailyQuests: state.dailyQuests.map((q) => ({ ...q })),
    unlockedAchievements: [...state.unlockedAchievements],
  };
}

export function getFavoriteAnimal(
  career?: CareerStats | null,
  fallback: AnimalId = DEFAULT_ANIMAL_ID
): AnimalId {
  const safeFallback = normalizeAnimalId(fallback);
  const counts = career?.animalPlayCounts;
  if (!counts || typeof counts !== 'object') return safeFallback;
  let bestId: AnimalId | null = null;
  let bestCount = 0;
  for (const id of ANIMAL_IDS) {
    const count = toNonNegInt((counts as Record<string, unknown>)[id]);
    if (count > bestCount) {
      bestCount = count;
      bestId = id;
    }
  }
  return bestId ?? safeFallback;
}

export function loadProgression(unlockAll = false): ProgressionState {
  const rawStr = readStorageItem(PROGRESSION_STORAGE_KEY);
  if (!rawStr) {
    const def = createDefaultProgression();
    return unlockAll ? applyUnlockAllView(def) : def;
  }
  try {
    const parsed = JSON.parse(rawStr) as unknown;
    const cleanEarned = sanitizeProgression(parsed, false);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      const obj = parsed as {
        career?: { animalPlayCounts?: unknown };
        equippedTrail?: unknown;
        equippedTitle?: unknown;
      };
      const rawCounts = obj.career && typeof obj.career === 'object' ? obj.career.animalPlayCounts : null;
      if (rawCounts && typeof rawCounts === 'object' && !Array.isArray(rawCounts)) {
        const hasStaleAnimalKey = Object.keys(rawCounts as Record<string, unknown>).some(
          (key) => !isValidAnimalId(key)
        );
        if (hasStaleAnimalKey) {
          const migrated: ProgressionState = {
            ...cleanEarned,
            equippedTrail:
              typeof obj.equippedTrail === 'string' && TRAIL_IDS.includes(obj.equippedTrail as TrailId)
                ? (obj.equippedTrail as TrailId)
                : cleanEarned.equippedTrail,
            equippedTitle:
              typeof obj.equippedTitle === 'string' && TITLE_IDS.includes(obj.equippedTitle as TitleId)
                ? (obj.equippedTitle as TitleId)
                : cleanEarned.equippedTitle,
          };
          writeStorageItem(PROGRESSION_STORAGE_KEY, JSON.stringify(migrated));
        }
      }
    }
    return sanitizeProgression(parsed, unlockAll);
  } catch {
    const def = createDefaultProgression();
    return unlockAll ? applyUnlockAllView(def) : def;
  }
}

export function saveProgression(state: ProgressionState): void {
  const clean = sanitizeProgression(state, false);
  writeStorageItem(PROGRESSION_STORAGE_KEY, JSON.stringify(clean));
}

function saveEarnedPreservingEquipped(state: ProgressionState): void {
  const clean = sanitizeProgression(state, false);
  const rawPreview = loadProgression(true);
  const toWrite: ProgressionState = {
    ...clean,
    equippedTrail: clean.equippedTrail !== 'none' ? clean.equippedTrail : rawPreview.equippedTrail,
    equippedTitle: clean.equippedTitle !== 'none' ? clean.equippedTitle : rawPreview.equippedTitle,
  };
  writeStorageItem(PROGRESSION_STORAGE_KEY, JSON.stringify(toWrite));
}

export function recordMatchProgression(opts: {
  won: boolean;
  stats?: MatchPlayerStats;
  winStreak: number;
  isDojo?: boolean;
  animal?: AnimalId;
  map?: MapId;
  wearsFestiveHat?: boolean;
  cratesBroken?: number;
  bossesDefeated?: number;
  maxCombo?: number;
}): { state: ProgressionState; newlyUnlocked: AchievementId[]; earnedCoins: number; earnedXp: number } {
  const state = loadProgression(false);
  const stats = opts.stats;
  const isDojo = Boolean(opts.isDojo);
  const effectiveWon = !isDojo && Boolean(opts.won);

  if (!isDojo) {
    state.totals.matches += 1;
    if (effectiveWon) {
      state.totals.wins += 1;
      state.totals.winStreak = Math.max(state.totals.winStreak, Math.max(1, toNonNegInt(opts.winStreak)));
    }
  }

  const kos = toNonNegInt(stats?.kos);
  const parries = toNonNegInt(stats?.parries);
  const selfBonks = toNonNegInt(stats?.selfBonks);
  const shovelElims = toNonNegInt(stats?.shovelElims);
  const blackholeSurvived = toNonNegInt(stats?.blackholeSurvived);
  const candyScored = toNonNegInt(stats?.candyScored);
  const crates = toNonNegInt(opts.cratesBroken ?? stats?.cratesBroken);
  const bosses = toNonNegInt(opts.bossesDefeated ?? (stats?.bossDefeated ? 1 : 0));
  const maxCombo = toNonNegInt(opts.maxCombo ?? stats?.maxCombo);

  if (!isDojo) {
    state.totals.kos += kos;
    state.totals.parries += parries;
    state.totals.selfBonks += selfBonks;
    state.totals.shovelElims += shovelElims;
    state.totals.blackholeSurvived += blackholeSurvived;
    state.totals.candyScored += candyScored;

    if (opts.animal) {
      const safeAnimal = normalizeAnimalId(opts.animal);
      state.career.animalPlayCounts[safeAnimal] =
        (state.career.animalPlayCounts[safeAnimal] ?? 0) + 1;
    }
    state.career.cratesBroken += crates;
    state.career.bossesDefeated += bosses;
    if (effectiveWon && opts.map === 'north_pole') {
      state.career.northPoleWins += 1;
    }
    state.career.highestCombo = Math.max(state.career.highestCombo, maxCombo);

    for (const q of state.dailyQuests) {
      if (q.id === 'q_crates') {
        q.progress = Math.min(q.target, q.progress + crates);
      } else if (q.id === 'q_festive_ko') {
        if (opts.wearsFestiveHat) {
          q.progress = Math.min(q.target, q.progress + kos);
        }
      } else if (q.id === 'q_arctic') {
        const arcticInc = effectiveWon && (opts.map === 'north_pole' || bosses > 0) ? 2 : 1;
        q.progress = Math.min(q.target, q.progress + arcticInc);
      }
    }
  }

  let earnedCoins = isDojo
    ? 0
    : 15 + (effectiveWon ? 25 : 0) + Math.min(30, kos * 5) + Math.min(10, candyScored * 2);
  const earnedXp = isDojo
    ? 0
    : 25 + (effectiveWon ? 40 : 0) + kos * 8 + crates * 4 + (bosses > 0 ? 45 : 0);

  const unlockedSet = new Set<AchievementId>(state.unlockedAchievements);
  const newlyUnlocked: AchievementId[] = [];

  const checkUnlock = (id: AchievementId, condition: boolean): void => {
    if (!condition || unlockedSet.has(id)) return;
    unlockedSet.add(id);
    newlyUnlocked.push(id);
    earnedCoins += ACHIEVEMENTS[id].rewardCoins;
  };

  if (!isDojo) {
    checkUnlock('first_win', effectiveWon || state.totals.wins >= 1);
    checkUnlock('ko_10', state.totals.kos >= 10);
    checkUnlock('no_weapon_win', effectiveWon && Boolean(stats && !stats.usedWeapon));
    checkUnlock('shovel_3', state.totals.shovelElims >= 3);
    checkUnlock('blackhole_3', state.totals.blackholeSurvived >= 3);
    checkUnlock('nunchuck_3', state.totals.selfBonks >= 3);
    checkUnlock('parry_5', state.totals.parries >= 5);
    checkUnlock('candy_5', state.totals.candyScored >= 5);
    checkUnlock('streak_3', state.totals.winStreak >= 3);
    checkUnlock('play_10', state.totals.matches >= 10);
  }

  state.unlockedAchievements = ACHIEVEMENT_IDS.filter((id) => unlockedSet.has(id));
  state.starCoins += earnedCoins;
  state.xp += earnedXp;

  saveEarnedPreservingEquipped(state);
  return { state, newlyUnlocked, earnedCoins, earnedXp };
}

export function claimDailyQuest(
  questId: string,
  unlockAll = false
): { ok: boolean; state: ProgressionState; rewardCoins: number; rewardXp: number } {
  const state = loadProgression(false);
  const quest = state.dailyQuests.find((q) => q.id === questId);
  if (!quest || quest.claimed || quest.progress < quest.target) {
    return {
      ok: false,
      state: unlockAll ? applyUnlockAllView(state) : state,
      rewardCoins: 0,
      rewardXp: 0,
    };
  }

  quest.claimed = true;
  state.starCoins += quest.rewardCoins;
  state.xp += quest.rewardXp;
  saveEarnedPreservingEquipped(state);
  return {
    ok: true,
    state: loadProgression(unlockAll),
    rewardCoins: quest.rewardCoins,
    rewardXp: quest.rewardXp,
  };
}

export function openGiftBoxReward(costCoins: number, unlockAll = false): GiftBoxRewardResult {
  const state = loadProgression(false);
  const cost = toNonNegInt(costCoins);
  if (state.starCoins < cost) {
    return {
      ok: false,
      reason: 'insufficient_coins',
      label: `Chưa đủ ${cost} Sao Vàng`,
      emoji: '⭐',
      bonusCoins: 0,
      state: unlockAll ? applyUnlockAllView(state) : state,
    };
  }

  state.starCoins -= cost;

  const ownedTrails = new Set<TrailId>(state.unlockedTrails);
  const ownedTitles = new Set<TitleId>(state.unlockedTitles);
  const unownedTrails = TRAIL_IDS.filter((id) => id !== 'none' && !ownedTrails.has(id));
  const unownedTitles = TITLE_IDS.filter((id) => id !== 'none' && !ownedTitles.has(id));

  const tryCollectible = (unownedTrails.length > 0 || unownedTitles.length > 0) && Math.random() < 0.72;
  if (tryCollectible) {
    const pickTrail =
      unownedTrails.length > 0 && unownedTitles.length > 0
        ? Math.random() < unownedTrails.length / (unownedTrails.length + unownedTitles.length)
        : unownedTrails.length > 0;

    if (pickTrail) {
      const itemId = unownedTrails[Math.floor(Math.random() * unownedTrails.length)];
      ownedTrails.add(itemId);
      state.unlockedTrails = TRAIL_IDS.filter((id) => ownedTrails.has(id));
      saveEarnedPreservingEquipped(state);
      const meta = TRAILS[itemId];
      return {
        ok: true,
        kind: 'trail',
        itemId,
        label: meta.name,
        emoji: meta.emoji,
        bonusCoins: 0,
        state: loadProgression(unlockAll),
      };
    }

    const itemId = unownedTitles[Math.floor(Math.random() * unownedTitles.length)];
    ownedTitles.add(itemId);
    state.unlockedTitles = TITLE_IDS.filter((id) => ownedTitles.has(id));
    saveEarnedPreservingEquipped(state);
    const meta = TITLES[itemId];
    return {
      ok: true,
      kind: 'title',
      itemId,
      label: meta.name,
      emoji: meta.emoji,
      bonusCoins: 0,
      state: loadProgression(unlockAll),
    };
  }

  const jackpots = cost > 0 ? [65, 80, 100, 125] : [30, 45, 60];
  const bonusCoins = jackpots[Math.floor(Math.random() * jackpots.length)];
  state.starCoins += bonusCoins;
  saveEarnedPreservingEquipped(state);

  return {
    ok: true,
    kind: 'coins',
    label: `+${bonusCoins} Sao Vàng Giáng Sinh!`,
    emoji: '🎁',
    bonusCoins,
    state: loadProgression(unlockAll),
  };
}

export function rollPrizeCapsule(): CapsuleRollResult {
  const state = loadProgression(false);
  if (state.starCoins < CAPSULE_COST) {
    return {
      ok: false,
      reason: 'insufficient_coins',
      label: 'Chưa đủ 50 Sao Vàng',
      emoji: '⭐',
      isDuplicate: false,
      refundCoins: 0,
      state,
    };
  }

  state.starCoins -= CAPSULE_COST;

  const ownedTrails = new Set<TrailId>(state.unlockedTrails);
  const ownedTitles = new Set<TitleId>(state.unlockedTitles);

  const unownedTrails = TRAIL_IDS.filter((id) => id !== 'none' && !ownedTrails.has(id));
  const unownedTitles = TITLE_IDS.filter((id) => id !== 'none' && !ownedTitles.has(id));

  if (unownedTrails.length > 0 || unownedTitles.length > 0) {
    let pickTrail = false;
    if (unownedTrails.length > 0 && unownedTitles.length > 0) {
      // Weight slightly toward whichever pool has more remaining items
      const trailChance = unownedTrails.length / (unownedTrails.length + unownedTitles.length);
      pickTrail = Math.random() < trailChance;
    } else {
      pickTrail = unownedTrails.length > 0;
    }

    if (pickTrail) {
      const itemId = unownedTrails[Math.floor(Math.random() * unownedTrails.length)];
      ownedTrails.add(itemId);
      state.unlockedTrails = TRAIL_IDS.filter((id) => ownedTrails.has(id));
      saveEarnedPreservingEquipped(state);
      const meta = TRAILS[itemId];
      return {
        ok: true,
        kind: 'trail',
        itemId,
        label: meta.name,
        emoji: meta.emoji,
        isDuplicate: false,
        refundCoins: 0,
        state,
      };
    }

    const itemId = unownedTitles[Math.floor(Math.random() * unownedTitles.length)];
    ownedTitles.add(itemId);
    state.unlockedTitles = TITLE_IDS.filter((id) => ownedTitles.has(id));
    saveEarnedPreservingEquipped(state);
    const meta = TITLES[itemId];
    return {
      ok: true,
      kind: 'title',
      itemId,
      label: meta.name,
      emoji: meta.emoji,
      isDuplicate: false,
      refundCoins: 0,
      state,
    };
  }

  // All trails and titles unlocked: duplicate spin refunds 20 coins
  const allCollectibles: Array<{ kind: 'trail' | 'title'; id: TrailId | TitleId; label: string; emoji: string }> =
    [
      ...TRAIL_IDS.filter((id) => id !== 'none').map((id) => ({
        kind: 'trail' as const,
        id,
        label: TRAILS[id].name,
        emoji: TRAILS[id].emoji,
      })),
      ...TITLE_IDS.filter((id) => id !== 'none').map((id) => ({
        kind: 'title' as const,
        id,
        label: TITLES[id].name,
        emoji: TITLES[id].emoji,
      })),
    ];

  const dup = allCollectibles[Math.floor(Math.random() * allCollectibles.length)];
  state.starCoins += DUPLICATE_REFUND_COINS;
  saveEarnedPreservingEquipped(state);

  return {
    ok: true,
    kind: dup.kind,
    itemId: dup.id,
    label: dup.label,
    emoji: dup.emoji,
    isDuplicate: true,
    refundCoins: DUPLICATE_REFUND_COINS,
    state,
  };
}

export function equipTrail(trail: TrailId, unlockAll = false): ProgressionState {
  const earned = loadProgression(false);
  const current = loadProgression(unlockAll);
  const valid = TRAIL_IDS.includes(trail) ? trail : 'none';
  if (unlockAll || earned.unlockedTrails.includes(valid)) {
    const toWrite: ProgressionState = {
      ...earned,
      equippedTrail: valid,
      equippedTitle: current.equippedTitle,
    };
    writeStorageItem(PROGRESSION_STORAGE_KEY, JSON.stringify(toWrite));
    return unlockAll ? applyUnlockAllView(toWrite) : toWrite;
  }
  return current;
}

export function equipTitle(title: TitleId, unlockAll = false): ProgressionState {
  const earned = loadProgression(false);
  const current = loadProgression(unlockAll);
  const valid = TITLE_IDS.includes(title) ? title : 'none';
  if (unlockAll || earned.unlockedTitles.includes(valid)) {
    const toWrite: ProgressionState = {
      ...earned,
      equippedTrail: current.equippedTrail,
      equippedTitle: valid,
    };
    writeStorageItem(PROGRESSION_STORAGE_KEY, JSON.stringify(toWrite));
    return unlockAll ? applyUnlockAllView(toWrite) : toWrite;
  }
  return current;
}

function sanitizeKeybinds(raw: unknown): KeybindConfig {
  const next: KeybindConfig = { ...DEFAULT_KEYBINDS };
  if (!raw || typeof raw !== 'object') return next;
  const obj = raw as Record<string, unknown>;
  for (const key of Object.keys(DEFAULT_KEYBINDS) as Array<keyof KeybindConfig>) {
    const val = obj[key];
    if (typeof val === 'string' && val.trim().length > 0) {
      next[key] = val.trim();
    }
  }
  return next;
}

export function loadKeybinds(): KeybindConfig {
  const rawStr = readStorageItem(KEYBINDS_STORAGE_KEY);
  if (!rawStr) return { ...DEFAULT_KEYBINDS };
  try {
    return sanitizeKeybinds(JSON.parse(rawStr));
  } catch {
    return { ...DEFAULT_KEYBINDS };
  }
}

export function saveKeybinds(cfg: KeybindConfig): void {
  const clean = sanitizeKeybinds(cfg);
  writeStorageItem(KEYBINDS_STORAGE_KEY, JSON.stringify(clean));
}

export function resetKeybinds(): KeybindConfig {
  return applyControlPreset('brawler');
}

function normalizeControlPreset(raw: unknown): ControlPresetId {
  return raw === 'office' ? 'office' : 'brawler';
}

export function loadControlPreset(): ControlPresetId {
  return normalizeControlPreset(readStorageItem(CONTROL_PRESET_STORAGE_KEY));
}

export function saveControlPreset(preset: ControlPresetId): void {
  const normalized = normalizeControlPreset(preset);
  writeStorageItem(CONTROL_PRESET_STORAGE_KEY, normalized);
}

export function applyControlPreset(preset: ControlPresetId): KeybindConfig {
  const normalized = normalizeControlPreset(preset);
  saveControlPreset(normalized);
  const cfg: KeybindConfig =
    normalized === 'office' ? { ...OFFICE_KEYBINDS } : { ...BRAWLER_KEYBINDS };
  saveKeybinds(cfg);
  return cfg;
}
