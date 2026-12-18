import type {
  CustomMapDefinition,
  CustomMapPiece,
  CustomMapPieceKind,
  CustomMapTheme,
} from '../../shared/types';

const CUSTOM_MAPS_STORAGE_KEY = 'ap_custom_maps_v1';
const MAX_PIECES = 48;
const MAX_SAVED_CUSTOM_MAPS = 12;
const CODE_PREFIX = 'FB2-';
const LEGACY_CODE_PREFIX = 'AP2-';

const VALID_THEMES: readonly CustomMapTheme[] = ['ocean', 'lava', 'space', 'candy', 'ice'];
const VALID_KINDS: readonly CustomMapPieceKind[] = [
  'island',
  'ice',
  'bridge',
  'wall',
  'jump_pad',
  'cannon',
  'anchor_pillar',
  'hazard_button',
  'spawn',
];

export const STARTER_CUSTOM_MAPS: CustomMapDefinition[] = [
  {
    id: 'starter-pirate-isle',
    name: 'Đảo Hải Tặc Mini',
    theme: 'ocean',
    pieces: [
      { id: 'p1', kind: 'island', x: -8, y: 0, z: -2 },
      { id: 'p2', kind: 'island', x: -8, y: 0, z: 2 },
      { id: 'p3', kind: 'island', x: -4, y: 0, z: -2 },
      { id: 'p4', kind: 'island', x: -4, y: 0, z: 2 },
      { id: 'p5', kind: 'island', x: 4, y: 0, z: -2 },
      { id: 'p6', kind: 'island', x: 4, y: 0, z: 2 },
      { id: 'p7', kind: 'island', x: 8, y: 0, z: -2 },
      { id: 'p8', kind: 'island', x: 8, y: 0, z: 2 },
      { id: 'p9', kind: 'bridge', x: 0, y: 0, z: 0 },
      { id: 'p10', kind: 'cannon', x: -8.5, y: 0, z: -2.5, rotY: 1.57 },
      { id: 'p11', kind: 'cannon', x: 8.5, y: 0, z: 2.5, rotY: -1.57 },
      { id: 'p12', kind: 'jump_pad', x: -4.5, y: 0, z: 2.5 },
      { id: 'p13', kind: 'jump_pad', x: 4.5, y: 0, z: -2.5 },
      { id: 'p14', kind: 'spawn', x: -7, y: 0, z: 1.5 },
      { id: 'p15', kind: 'spawn', x: -4.5, y: 0, z: -2 },
      { id: 'p16', kind: 'spawn', x: 7, y: 0, z: -1.5 },
      { id: 'p17', kind: 'spawn', x: 4.5, y: 0, z: 2 },
    ],
  },
  {
    id: 'starter-twin-lava',
    name: 'Đấu Trường Dung Nham Đôi',
    theme: 'lava',
    pieces: [
      { id: 'l1', kind: 'island', x: -2, y: 0, z: -2 },
      { id: 'l2', kind: 'island', x: -2, y: 0, z: 2 },
      { id: 'l3', kind: 'island', x: 2, y: 0, z: -2 },
      { id: 'l4', kind: 'island', x: 2, y: 0, z: 2 },
      { id: 'l5', kind: 'island', x: -9.5, y: 0, z: 0 },
      { id: 'l6', kind: 'island', x: 9.5, y: 0, z: 0 },
      { id: 'l7', kind: 'bridge', x: -5.5, y: 0, z: 0 },
      { id: 'l8', kind: 'bridge', x: 5.5, y: 0, z: 0 },
      { id: 'l9', kind: 'hazard_button', x: 0, y: 0, z: 0 },
      { id: 'l10', kind: 'jump_pad', x: -9.5, y: 0, z: 0 },
      { id: 'l11', kind: 'jump_pad', x: 9.5, y: 0, z: 0 },
      { id: 'l12', kind: 'wall', x: 0, y: 0, z: -3.5 },
      { id: 'l13', kind: 'wall', x: 0, y: 0, z: 3.5 },
      { id: 'l14', kind: 'spawn', x: -2.5, y: 0, z: -2 },
      { id: 'l15', kind: 'spawn', x: 2.5, y: 0, z: -2 },
      { id: 'l16', kind: 'spawn', x: -2.5, y: 0, z: 2 },
      { id: 'l17', kind: 'spawn', x: 2.5, y: 0, z: 2 },
    ],
  },
  {
    id: 'starter-space-ice',
    name: 'Trạm Vũ Trụ Băng Giá',
    theme: 'ice',
    pieces: [
      { id: 's1', kind: 'ice', x: -4, y: 0, z: -4 },
      { id: 's2', kind: 'ice', x: 0, y: 0, z: -4 },
      { id: 's3', kind: 'ice', x: 4, y: 0, z: -4 },
      { id: 's4', kind: 'ice', x: -4, y: 0, z: 0 },
      { id: 's5', kind: 'ice', x: 0, y: 0, z: 0 },
      { id: 's6', kind: 'ice', x: 4, y: 0, z: 0 },
      { id: 's7', kind: 'ice', x: -4, y: 0, z: 4 },
      { id: 's8', kind: 'ice', x: 0, y: 0, z: 4 },
      { id: 's9', kind: 'ice', x: 4, y: 0, z: 4 },
      { id: 's10', kind: 'anchor_pillar', x: -4.5, y: 0, z: -4.5 },
      { id: 's11', kind: 'anchor_pillar', x: 4.5, y: 0, z: -4.5 },
      { id: 's12', kind: 'anchor_pillar', x: -4.5, y: 0, z: 4.5 },
      { id: 's13', kind: 'anchor_pillar', x: 4.5, y: 0, z: 4.5 },
      { id: 's14', kind: 'wall', x: -5.5, y: 0, z: 0, rotY: 1.57 },
      { id: 's15', kind: 'wall', x: 5.5, y: 0, z: 0, rotY: 1.57 },
      { id: 's16', kind: 'spawn', x: -2, y: 0, z: -2 },
      { id: 's17', kind: 'spawn', x: 2, y: 0, z: -2 },
      { id: 's18', kind: 'spawn', x: -2, y: 0, z: 2 },
      { id: 's19', kind: 'spawn', x: 2, y: 0, z: 2 },
    ],
  },
];

function snapHalfMeter(value: unknown, min: number, max: number, fallback = 0): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  const clamped = Math.max(min, Math.min(max, value));
  return Math.round(clamped * 2) / 2;
}

function sanitizePiece(raw: unknown, idx: number): CustomMapPiece | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Partial<CustomMapPiece>;
  const kind: CustomMapPieceKind =
    typeof obj.kind === 'string' && VALID_KINDS.includes(obj.kind as CustomMapPieceKind)
      ? (obj.kind as CustomMapPieceKind)
      : 'island';
  const id =
    typeof obj.id === 'string' && obj.id.trim().length > 0
      ? obj.id.trim().slice(0, 32)
      : `piece-${idx + 1}`;
  const x = snapHalfMeter(obj.x, -14, 14, 0);
  const y = snapHalfMeter(obj.y, 0, 8, 0);
  const z = snapHalfMeter(obj.z, -14, 14, 0);

  const piece: CustomMapPiece = { id, kind, x, y, z };
  if (typeof obj.rotY === 'number' && Number.isFinite(obj.rotY) && Math.abs(obj.rotY) > 1e-4) {
    piece.rotY = Math.round(obj.rotY * 100) / 100;
  }
  return piece;
}

export function sanitizeCustomMap(raw: unknown): CustomMapDefinition {
  const obj = raw && typeof raw === 'object' ? (raw as Partial<CustomMapDefinition>) : {};

  const id =
    typeof obj.id === 'string' && obj.id.trim().length > 0
      ? obj.id.trim().slice(0, 48)
      : `custom-${Date.now()}`;
  const name =
    typeof obj.name === 'string' && obj.name.trim().length > 0
      ? obj.name.trim().slice(0, 36)
      : 'Đấu Trường Tự Tạo';
  const theme: CustomMapTheme =
    typeof obj.theme === 'string' && VALID_THEMES.includes(obj.theme as CustomMapTheme)
      ? (obj.theme as CustomMapTheme)
      : 'ocean';

  const pieces: CustomMapPiece[] = [];
  if (Array.isArray(obj.pieces)) {
    for (let i = 0; i < obj.pieces.length && pieces.length < MAX_PIECES; i += 1) {
      const clean = sanitizePiece(obj.pieces[i], i);
      if (clean) pieces.push(clean);
    }
  }

  return { id, name, theme, pieces };
}

function utf8ToUrlBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function urlBase64ToUtf8(token: string): string | null {
  if (!/^[A-Za-z0-9\-_]+$/.test(token)) return null;
  const padded = token.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(token.length / 4) * 4, '=');
  try {
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}

export function encodeCustomMapCode(def: CustomMapDefinition): string {
  const clean = sanitizeCustomMap(def);
  const compact = {
    v: 2,
    i: clean.id,
    n: clean.name,
    t: VALID_THEMES.indexOf(clean.theme),
    p: clean.pieces.map((pc) => {
      const kIdx = VALID_KINDS.indexOf(pc.kind);
      return pc.rotY ? [kIdx, pc.x, pc.y, pc.z, pc.rotY] : [kIdx, pc.x, pc.y, pc.z];
    }),
  };
  return `${CODE_PREFIX}${utf8ToUrlBase64(JSON.stringify(compact))}`;
}

export function decodeCustomMapCode(code: string): CustomMapDefinition | null {
  if (typeof code !== 'string') return null;
  const trimmed = code.trim();
  const matchedPrefix = trimmed.startsWith(CODE_PREFIX)
    ? CODE_PREFIX
    : trimmed.startsWith(LEGACY_CODE_PREFIX)
      ? LEGACY_CODE_PREFIX
      : null;
  if (!matchedPrefix) return null;
  const payload = trimmed.slice(matchedPrefix.length);
  if (!payload) return null;

  const jsonStr = urlBase64ToUtf8(payload);
  if (!jsonStr) return null;

  try {
    const parsed = JSON.parse(jsonStr) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return null;

    // Compact tuple format { v: 2, i, n, t, p }
    if (parsed.v === 2 && Array.isArray(parsed.p)) {
      const themeIdx = typeof parsed.t === 'number' ? parsed.t : -1;
      const theme = VALID_THEMES[themeIdx] ?? 'ocean';
      const pieces: CustomMapPiece[] = [];
      for (let idx = 0; idx < parsed.p.length && pieces.length < MAX_PIECES; idx += 1) {
        const row = parsed.p[idx];
        if (!Array.isArray(row) || row.length < 4) return null;
        const kind = VALID_KINDS[Number(row[0])];
        if (!kind) return null;
        const piece = sanitizePiece(
          {
            id: `p-${idx + 1}`,
            kind,
            x: row[1],
            y: row[2],
            z: row[3],
            rotY: row.length >= 5 ? row[4] : undefined,
          },
          idx
        );
        if (piece) pieces.push(piece);
      }
      return sanitizeCustomMap({
        id: parsed.i,
        name: parsed.n,
        theme,
        pieces,
      });
    }

    // Plain CustomMapDefinition JSON fallback
    if (Array.isArray(parsed.pieces)) {
      return sanitizeCustomMap(parsed);
    }

    return null;
  } catch {
    return null;
  }
}

function getStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

export function loadSavedCustomMaps(): CustomMapDefinition[] {
  const storage = getStorage();
  if (!storage) return [];
  try {
    const rawStr = storage.getItem(CUSTOM_MAPS_STORAGE_KEY);
    if (!rawStr) return [];
    const parsed = JSON.parse(rawStr);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .slice(0, MAX_SAVED_CUSTOM_MAPS)
      .map((item) => sanitizeCustomMap(item));
  } catch {
    return [];
  }
}

export function saveCustomMap(def: CustomMapDefinition): CustomMapDefinition[] {
  const clean = sanitizeCustomMap(def);
  const existing = loadSavedCustomMaps().filter((m) => m.id !== clean.id);
  const next = [clean, ...existing].slice(0, MAX_SAVED_CUSTOM_MAPS);
  const storage = getStorage();
  if (storage) {
    try {
      storage.setItem(CUSTOM_MAPS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore quota/sandbox errors
    }
  }
  return next;
}

export function deleteCustomMap(id: string): CustomMapDefinition[] {
  const existing = loadSavedCustomMaps();
  const next = existing.filter((m) => m.id !== id);
  const storage = getStorage();
  if (storage) {
    try {
      storage.setItem(CUSTOM_MAPS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage errors
    }
  }
  return next;
}
