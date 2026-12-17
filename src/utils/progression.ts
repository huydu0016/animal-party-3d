import type { AchievementId, MatchPlayerStats, TitleId, TrailId } from '../../shared/types';
import {
  ACHIEVEMENTS,
  ACHIEVEMENT_IDS,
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
}

export const DEFAULT_KEYBINDS: KeybindConfig = {
  moveUp: 'KeyW',
  moveDown: 'KeyS',
  moveLeft: 'KeyA',
  moveRight: 'KeyD',
  jump: 'Space',
  punch: 'KeyJ',
  grab: 'KeyK',
  dropkick: 'KeyL',
  headbutt: 'KeyF',
  dodge: 'KeyC',
  guard: 'KeyR',
  sprint: 'ShiftLeft',
};

export const CAPSULE_COST = 50;
const DUPLICATE_REFUND_COINS = 20;

const PROGRESSION_STORAGE_KEY = 'ap_progression_v1';
const KEYBINDS_STORAGE_KEY = 'ap_keybinds_v1';
const memoryStorage = new Map<string, string>();

export interface ProgressionState {
  starCoins: number;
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

function createDefaultProgression(): ProgressionState {
  return {
    starCoins: 0,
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
  };
}

function toNonNegInt(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
}

function sanitizeProgression(raw: unknown, unlockAll = false): ProgressionState {
  const def = createDefaultProgression();
  if (!raw || typeof raw !== 'object') {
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
  return {
    starCoins: toNonNegInt(obj.starCoins),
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
  };
}

function applyUnlockAllView(state: ProgressionState): ProgressionState {
  return {
    ...state,
    unlockedTrails: [...TRAIL_IDS],
    unlockedTitles: [...TITLE_IDS],
    totals: { ...state.totals },
    unlockedAchievements: [...state.unlockedAchievements],
  };
}

export function loadProgression(unlockAll = false): ProgressionState {
  const rawStr = readStorageItem(PROGRESSION_STORAGE_KEY);
  if (!rawStr) {
    const def = createDefaultProgression();
    return unlockAll ? applyUnlockAllView(def) : def;
  }
  try {
    return sanitizeProgression(JSON.parse(rawStr), unlockAll);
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
}): { state: ProgressionState; newlyUnlocked: AchievementId[]; earnedCoins: number } {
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

  if (!isDojo) {
    state.totals.kos += kos;
    state.totals.parries += parries;
    state.totals.selfBonks += selfBonks;
    state.totals.shovelElims += shovelElims;
    state.totals.blackholeSurvived += blackholeSurvived;
    state.totals.candyScored += candyScored;
  }

  let earnedCoins = isDojo
    ? 0
    : 15 + (effectiveWon ? 25 : 0) + Math.min(30, kos * 5) + Math.min(10, candyScored * 2);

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

  saveEarnedPreservingEquipped(state);
  return { state, newlyUnlocked, earnedCoins };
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
  const defaults = { ...DEFAULT_KEYBINDS };
  saveKeybinds(defaults);
  return defaults;
}
