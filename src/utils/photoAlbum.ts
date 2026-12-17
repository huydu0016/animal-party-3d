export interface PolaroidAlbumEntry {
  id: string;
  dataUrl: string;
  winnerName: string;
  mapName: string;
  subtitle: string;
  createdAt: number;
}

export const MAX_ALBUM_PHOTOS = 12;

const ALBUM_STORAGE_KEY = 'ap_polaroid_album_v1';
const MAX_WIDTH = 640;
const MAX_HEIGHT = 480;
const JPEG_QUALITY = 0.78;

const memoryAlbumFallback = new Map<string, string>();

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

function readAlbumRaw(): string | null {
  const storage = getStorage();
  if (storage) {
    try {
      return storage.getItem(ALBUM_STORAGE_KEY);
    } catch {
      return memoryAlbumFallback.get(ALBUM_STORAGE_KEY) ?? null;
    }
  }
  return memoryAlbumFallback.get(ALBUM_STORAGE_KEY) ?? null;
}

function writeAlbumEntries(entries: PolaroidAlbumEntry[]): PolaroidAlbumEntry[] {
  let trimmed = entries.slice(0, MAX_ALBUM_PHOTOS);
  const storage = getStorage();

  if (!storage) {
    memoryAlbumFallback.set(ALBUM_STORAGE_KEY, JSON.stringify(trimmed));
    return trimmed;
  }

  while (trimmed.length >= 0) {
    try {
      const json = JSON.stringify(trimmed);
      storage.setItem(ALBUM_STORAGE_KEY, json);
      memoryAlbumFallback.set(ALBUM_STORAGE_KEY, json);
      return trimmed;
    } catch {
      if (trimmed.length <= 1) {
        // Cannot fit even 1 photo in localStorage; keep in memory fallback without throwing
        memoryAlbumFallback.set(ALBUM_STORAGE_KEY, JSON.stringify(trimmed));
        return trimmed;
      }
      trimmed = trimmed.slice(0, trimmed.length - 1);
    }
  }

  return trimmed;
}

function sanitizeEntries(raw: unknown): PolaroidAlbumEntry[] {
  if (!Array.isArray(raw)) return [];
  const valid: PolaroidAlbumEntry[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Partial<PolaroidAlbumEntry>;
    if (typeof obj.id !== 'string' || typeof obj.dataUrl !== 'string' || obj.dataUrl.length === 0) {
      continue;
    }
    valid.push({
      id: obj.id,
      dataUrl: obj.dataUrl,
      winnerName: typeof obj.winnerName === 'string' ? obj.winnerName : 'Nhà Vô Địch',
      mapName: typeof obj.mapName === 'string' ? obj.mapName : 'Đấu Trường',
      subtitle: typeof obj.subtitle === 'string' ? obj.subtitle : '',
      createdAt:
        typeof obj.createdAt === 'number' && Number.isFinite(obj.createdAt) ? obj.createdAt : 0,
    });
  }
  valid.sort((a, b) => b.createdAt - a.createdAt);
  return valid.slice(0, MAX_ALBUM_PHOTOS);
}

export function loadPolaroidAlbum(): PolaroidAlbumEntry[] {
  const rawStr = readAlbumRaw();
  if (!rawStr) return [];
  try {
    return sanitizeEntries(JSON.parse(rawStr));
  } catch {
    return [];
  }
}

function downscaleDataUrl(dataUrl: string): Promise<string> {
  if (
    typeof document === 'undefined' ||
    typeof Image === 'undefined' ||
    !dataUrl.startsWith('data:image/')
  ) {
    return Promise.resolve(dataUrl);
  }

  return new Promise((resolve) => {
    let settled = false;
    const finish = (result: string): void => {
      if (settled) return;
      settled = true;
      resolve(result);
    };

    const timer =
      typeof setTimeout === 'function' ? setTimeout(() => finish(dataUrl), 1500) : null;

    const img = new Image();
    img.onload = () => {
      if (timer !== null && typeof clearTimeout === 'function') clearTimeout(timer);
      try {
        const srcW = Math.max(1, img.naturalWidth || img.width || MAX_WIDTH);
        const srcH = Math.max(1, img.naturalHeight || img.height || MAX_HEIGHT);
        const scale = Math.min(1, MAX_WIDTH / srcW, MAX_HEIGHT / srcH);
        const targetW = Math.max(1, Math.round(srcW * scale));
        const targetH = Math.max(1, Math.round(srcH * scale));

        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          finish(dataUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, targetW, targetH);
        const compressed = canvas.toDataURL('image/jpeg', JPEG_QUALITY);
        finish(compressed && compressed.startsWith('data:image/') ? compressed : dataUrl);
      } catch {
        finish(dataUrl);
      }
    };
    img.onerror = () => {
      if (timer !== null && typeof clearTimeout === 'function') clearTimeout(timer);
      finish(dataUrl);
    };
    img.src = dataUrl;
  });
}

export async function savePolaroidToAlbum(
  entry: Omit<PolaroidAlbumEntry, 'id' | 'createdAt'>
): Promise<PolaroidAlbumEntry[]> {
  const downscaled = await downscaleDataUrl(entry.dataUrl);
  const existing = loadPolaroidAlbum();

  const created: PolaroidAlbumEntry = {
    id: `photo-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    dataUrl: downscaled,
    winnerName: entry.winnerName || 'Nhà Vô Địch',
    mapName: entry.mapName || 'Đấu Trường',
    subtitle: entry.subtitle || '',
    createdAt: Date.now(),
  };

  return writeAlbumEntries([created, ...existing]);
}

export function deletePolaroidPhoto(id: string): PolaroidAlbumEntry[] {
  const existing = loadPolaroidAlbum();
  const next = existing.filter((p) => p.id !== id);
  return writeAlbumEntries(next);
}

export function clearPolaroidAlbum(): PolaroidAlbumEntry[] {
  memoryAlbumFallback.delete(ALBUM_STORAGE_KEY);
  const storage = getStorage();
  if (storage) {
    try {
      storage.removeItem(ALBUM_STORAGE_KEY);
    } catch {
      // Ignore storage error
    }
  }
  return [];
}
