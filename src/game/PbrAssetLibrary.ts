import * as THREE from 'three';

export type PbrMaterialKey =
  | 'agedOakPlanks'
  | 'rivetedNavalSteel'
  | 'carvedVolcanicBasalt'
  | 'glacialIceCrystal'
  | 'cobblestonePark'
  | 'brushedSciFiCarbon'
  | 'reinforcedConcrete'
  | 'weatheredCanvasSail'
  | 'ceramicGlazeBrass'
  | 'frostedCandyTile'
  | 'knitWoolFabric'
  | 'brushedGoldMetal'
  | 'stitchedLeather'
  | 'redVelvetPlush'
  | 'pineNeedles'
  | 'gingerbreadCookie'
  | 'snowDriftFrost'
  | 'wrappingPaperFoil';

export interface PbrTextureSet {
  map: THREE.Texture;
  normalMap: THREE.Texture;
  roughnessMap: THREE.Texture;
}

export function isSharedPbrTexture(tex: THREE.Texture | null | undefined): boolean {
  return Boolean(tex && tex.userData && tex.userData.sharedPbr === true);
}

const TEX_SIZE = 512;
const baseTextureCache = new Map<PbrMaterialKey, PbrTextureSet>();
const repeatTextureCache = new Map<string, PbrTextureSet>();

export function tagSharedPbr<T extends THREE.Texture>(tex: T): T {
  tex.userData = { ...(tex.userData ?? {}), sharedPbr: true };
  return tex;
}

function makeSeededRng(seedInit: number): () => number {
  let s = seedInit >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v | 0;
}

function createCanvas2d(size = TEX_SIZE): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
} | null {
  if (typeof document === 'undefined') return null;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    return { canvas, ctx };
  } catch {
    return null;
  }
}

interface MaterialDefaults {
  roughness: number;
  metalness: number;
  clearcoat?: number;
  clearcoatRoughness?: number;
  sheen?: number;
  sheenRoughness?: number;
  normalStrength: number;
}

const MATERIAL_DEFAULTS: Record<PbrMaterialKey, MaterialDefaults> = {
  agedOakPlanks: { roughness: 0.72, metalness: 0.04, normalStrength: 0.85 },
  rivetedNavalSteel: { roughness: 0.5, metalness: 0.45, normalStrength: 0.9 },
  carvedVolcanicBasalt: { roughness: 0.82, metalness: 0.08, normalStrength: 1.0 },
  glacialIceCrystal: {
    roughness: 0.28,
    metalness: 0.04,
    clearcoat: 0.68,
    clearcoatRoughness: 0.14,
    normalStrength: 0.75,
  },
  cobblestonePark: { roughness: 0.78, metalness: 0.02, normalStrength: 0.95 },
  brushedSciFiCarbon: {
    roughness: 0.42,
    metalness: 0.56,
    clearcoat: 0.24,
    clearcoatRoughness: 0.22,
    normalStrength: 0.8,
  },
  reinforcedConcrete: { roughness: 0.88, metalness: 0.03, normalStrength: 0.85 },
  weatheredCanvasSail: {
    roughness: 0.88,
    metalness: 0.0,
    sheen: 0.35,
    sheenRoughness: 0.65,
    normalStrength: 0.7,
  },
  ceramicGlazeBrass: {
    roughness: 0.32,
    metalness: 0.64,
    clearcoat: 0.48,
    clearcoatRoughness: 0.18,
    normalStrength: 0.78,
  },
  frostedCandyTile: {
    roughness: 0.3,
    metalness: 0.04,
    clearcoat: 0.68,
    clearcoatRoughness: 0.14,
    normalStrength: 0.72,
  },
  knitWoolFabric: {
    roughness: 0.92,
    metalness: 0.0,
    sheen: 0.85,
    sheenRoughness: 0.5,
    normalStrength: 0.85,
  },
  brushedGoldMetal: {
    roughness: 0.24,
    metalness: 0.88,
    clearcoat: 0.32,
    clearcoatRoughness: 0.16,
    normalStrength: 0.65,
  },
  stitchedLeather: {
    roughness: 0.58,
    metalness: 0.04,
    clearcoat: 0.22,
    clearcoatRoughness: 0.35,
    normalStrength: 0.82,
  },
  redVelvetPlush: {
    roughness: 0.88,
    metalness: 0.0,
    sheen: 0.96,
    sheenRoughness: 0.42,
    normalStrength: 0.78,
  },
  pineNeedles: {
    roughness: 0.76,
    metalness: 0.02,
    sheen: 0.24,
    sheenRoughness: 0.62,
    normalStrength: 0.96,
  },
  gingerbreadCookie: {
    roughness: 0.84,
    metalness: 0.01,
    normalStrength: 0.88,
  },
  snowDriftFrost: {
    roughness: 0.54,
    metalness: 0.02,
    clearcoat: 0.24,
    clearcoatRoughness: 0.32,
    sheen: 0.42,
    sheenRoughness: 0.48,
    normalStrength: 0.72,
  },
  wrappingPaperFoil: {
    roughness: 0.28,
    metalness: 0.44,
    clearcoat: 0.62,
    clearcoatRoughness: 0.18,
    normalStrength: 0.7,
  },
};

const FALLBACK_COLORS: Record<PbrMaterialKey, [number, number, number]> = {
  agedOakPlanks: [148, 96, 54],
  rivetedNavalSteel: [62, 86, 112],
  carvedVolcanicBasalt: [44, 40, 44],
  glacialIceCrystal: [195, 236, 255],
  cobblestonePark: [132, 134, 126],
  brushedSciFiCarbon: [52, 62, 78],
  reinforcedConcrete: [164, 168, 172],
  weatheredCanvasSail: [232, 220, 196],
  ceramicGlazeBrass: [196, 152, 76],
  frostedCandyTile: [250, 218, 232],
  knitWoolFabric: [236, 232, 226],
  brushedGoldMetal: [236, 190, 74],
  stitchedLeather: [122, 72, 42],
  redVelvetPlush: [184, 24, 38],
  pineNeedles: [38, 92, 50],
  gingerbreadCookie: [176, 110, 58],
  snowDriftFrost: [242, 248, 255],
  wrappingPaperFoil: [240, 242, 248],
};

function createFallbackTextureSet(key: PbrMaterialKey, rx: number, ry: number): PbrTextureSet {
  const [r, g, b] = FALLBACK_COLORS[key];
  const mapData = new Uint8Array([
    r,
    g,
    b,
    255,
    clampByte(r * 0.92),
    clampByte(g * 0.92),
    clampByte(b * 0.92),
    255,
    clampByte(r * 0.94),
    clampByte(g * 0.94),
    clampByte(b * 0.94),
    255,
    r,
    g,
    b,
    255,
  ]);
  const normData = new Uint8Array([
    128, 128, 255, 255, 128, 128, 255, 255, 128, 128, 255, 255, 128, 128, 255, 255,
  ]);
  const roughByte = clampByte(MATERIAL_DEFAULTS[key].roughness * 255);
  const roughData = new Uint8Array([
    roughByte,
    roughByte,
    roughByte,
    255,
    roughByte,
    roughByte,
    roughByte,
    255,
    roughByte,
    roughByte,
    roughByte,
    255,
    roughByte,
    roughByte,
    roughByte,
    255,
  ]);

  const map = new THREE.DataTexture(mapData, 2, 2, THREE.RGBAFormat);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(rx, ry);
  map.needsUpdate = true;

  const normalMap = new THREE.DataTexture(normData, 2, 2, THREE.RGBAFormat);
  normalMap.colorSpace = THREE.NoColorSpace;
  normalMap.wrapS = THREE.RepeatWrapping;
  normalMap.wrapT = THREE.RepeatWrapping;
  normalMap.repeat.set(rx, ry);
  normalMap.needsUpdate = true;

  const roughnessMap = new THREE.DataTexture(roughData, 2, 2, THREE.RGBAFormat);
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(rx, ry);
  roughnessMap.needsUpdate = true;

  return {
    map: tagSharedPbr(map),
    normalMap: tagSharedPbr(normalMap),
    roughnessMap: tagSharedPbr(roughnessMap),
  };
}

/**
 * Generates a toroidal seamless tangent-space normal canvas from a grayscale height canvas
 * using a 3x3 Sobel filter.
 */
function buildSobelNormalCanvas(heightCanvas: HTMLCanvasElement, strength = 2.6): HTMLCanvasElement {
  const S = heightCanvas.width;
  const hCtx = heightCanvas.getContext('2d')!;
  const hData = hCtx.getImageData(0, 0, S, S).data;

  const nCanvas = document.createElement('canvas');
  nCanvas.width = S;
  nCanvas.height = S;
  const nCtx = nCanvas.getContext('2d')!;
  const nImg = nCtx.createImageData(S, S);
  const out = nImg.data;

  const heights = new Float32Array(S * S);
  for (let i = 0; i < S * S; i++) {
    heights[i] = hData[i * 4] / 255;
  }

  const mask = S - 1;
  for (let y = 0; y < S; y++) {
    const ym = (y - 1) & mask;
    const yp = (y + 1) & mask;
    const rowYm = ym * S;
    const rowY = y * S;
    const rowYp = yp * S;

    for (let x = 0; x < S; x++) {
      const xm = (x - 1) & mask;
      const xp = (x + 1) & mask;

      const tl = heights[rowYm + xm];
      const tc = heights[rowYm + x];
      const tr = heights[rowYm + xp];
      const ml = heights[rowY + xm];
      const mr = heights[rowY + xp];
      const bl = heights[rowYp + xm];
      const bc = heights[rowYp + x];
      const br = heights[rowYp + xp];

      const gx = tr + 2 * mr + br - (tl + 2 * ml + bl);
      const gy = bl + 2 * bc + br - (tl + 2 * tc + tr);

      let nx = -gx * strength;
      let ny = gy * strength;
      let nz = 1.0;
      const invLen = 1 / Math.hypot(nx, ny, nz);
      nx *= invLen;
      ny *= invLen;
      nz *= invLen;

      const idx = (rowY + x) * 4;
      out[idx] = clampByte((nx * 0.5 + 0.5) * 255);
      out[idx + 1] = clampByte((ny * 0.5 + 0.5) * 255);
      out[idx + 2] = clampByte((nz * 0.5 + 0.5) * 255);
      out[idx + 3] = 255;
    }
  }

  nCtx.putImageData(nImg, 0, 0);
  return nCanvas;
}

function drawToroidal(drawFn: (ox: number, oy: number) => void): void {
  for (const ox of [-TEX_SIZE, 0, TEX_SIZE]) {
    for (const oy of [-TEX_SIZE, 0, TEX_SIZE]) {
      drawFn(ox, oy);
    }
  }
}

function paintAgedOakPlanks(
  aCtx: CanvasRenderingContext2D,
  hCtx: CanvasRenderingContext2D,
  rCtx: CanvasRenderingContext2D
): void {
  const rand = makeSeededRng(101);
  const rows = 6;
  const rowH = TEX_SIZE / rows;
  const shades = ['#9b643b', '#8d5832', '#a87045', '#83512d', '#9f693e', '#925d36'];

  aCtx.fillStyle = '#8d5832';
  aCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);
  hCtx.fillStyle = '#9e9e9e';
  hCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);
  rCtx.fillStyle = '#aeaeae';
  rCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);

  for (let row = 0; row < rows; row++) {
    const y0 = row * rowH;
    const jointX = Math.floor(((row * 173 + 80) % TEX_SIZE));

    // Two planks per row wrapping horizontally
    const segments: Array<[number, number, string]> = [
      [0, jointX, shades[row % shades.length]],
      [jointX, TEX_SIZE - jointX, shades[(row + 2) % shades.length]],
    ];
    for (const [sx, sw, col] of segments) {
      if (sw <= 0) continue;
      aCtx.fillStyle = col;
      aCtx.fillRect(sx, y0, sw, rowH);
      rCtx.fillStyle = row % 2 === 0 ? '#a8a8a8' : '#b8b8b8';
      rCtx.fillRect(sx, y0, sw, rowH);
    }

    // Organic wood grain streaks wrapping horizontally
    for (let g = 0; g < 18; g++) {
      const gy = y0 + 5 + rand() * (rowH - 10);
      const dark = rand() > 0.45;
      aCtx.strokeStyle = dark ? 'rgba(58, 30, 12, 0.24)' : 'rgba(222, 168, 108, 0.16)';
      aCtx.lineWidth = 1.2 + rand() * 1.8;
      hCtx.strokeStyle = dark ? 'rgba(118, 118, 118, 0.55)' : 'rgba(182, 182, 182, 0.45)';
      hCtx.lineWidth = aCtx.lineWidth;

      const amp = 2.5 + rand() * 4;
      const phase = rand() * Math.PI * 2;
      aCtx.beginPath();
      hCtx.beginPath();
      for (let x = 0; x <= TEX_SIZE; x += 16) {
        const yy = gy + Math.sin((x / TEX_SIZE) * Math.PI * 4 + phase) * amp;
        if (x === 0) {
          aCtx.moveTo(x, yy);
          hCtx.moveTo(x, yy);
        } else {
          aCtx.lineTo(x, yy);
          hCtx.lineTo(x, yy);
        }
      }
      aCtx.stroke();
      hCtx.stroke();
    }

    // Plank micro-pores & weathered patina streaks for tactile wood grain
    for (let p = 0; p < 55; p++) {
      const px = rand() * TEX_SIZE;
      const py = y0 + 6 + rand() * (rowH - 12);
      const pw = 8 + rand() * 18;
      drawToroidal((ox) => {
        aCtx.fillStyle = p % 3 === 0 ? 'rgba(42, 20, 8, 0.2)' : 'rgba(232, 182, 124, 0.14)';
        aCtx.fillRect(px + ox, py, pw, 1.4);
        hCtx.fillStyle = p % 3 === 0 ? 'rgba(82, 82, 82, 0.45)' : 'rgba(188, 188, 188, 0.35)';
        hCtx.fillRect(px + ox, py, pw, 1.4);
        rCtx.fillStyle = p % 3 === 0 ? 'rgba(142, 142, 142, 0.4)' : 'rgba(92, 92, 92, 0.35)';
        rCtx.fillRect(px + ox, py, pw, 1.4);
      });
    }

    // Wood knot
    if (row % 2 === 1) {
      const kx = (jointX + 180) % TEX_SIZE;
      const ky = y0 + rowH * 0.52;
      drawToroidal((ox) => {
        aCtx.fillStyle = 'rgba(56, 28, 10, 0.42)';
        aCtx.beginPath();
        aCtx.ellipse(kx + ox, ky, 15, 7, 0.08, 0, Math.PI * 2);
        aCtx.fill();
      });
      drawToroidal((ox) => {
        hCtx.strokeStyle = '#686868';
        hCtx.lineWidth = 2;
        hCtx.beginPath();
        hCtx.ellipse(kx + ox, ky, 15, 7, 0.08, 0, Math.PI * 2);
        hCtx.stroke();
      });
    }

    // Plank bevel groove
    aCtx.fillStyle = '#2d180a';
    aCtx.fillRect(0, y0, TEX_SIZE, 3);
    aCtx.fillStyle = 'rgba(235, 185, 130, 0.22)';
    aCtx.fillRect(0, y0 + 3, TEX_SIZE, 2);

    hCtx.fillStyle = '#222222';
    hCtx.fillRect(0, y0, TEX_SIZE, 3);
    hCtx.fillStyle = '#d4d4d4';
    hCtx.fillRect(0, y0 + 3, TEX_SIZE, 2);

    rCtx.fillStyle = '#efefef';
    rCtx.fillRect(0, y0, TEX_SIZE, 3);

    // Vertical joint seam & iron nail heads
    drawToroidal((ox) => {
      aCtx.fillStyle = '#2d180a';
      aCtx.fillRect(jointX + ox - 1.5, y0, 3, rowH);
      for (const nx of [jointX + ox - 12, jointX + ox + 12]) {
        for (const ny of [y0 + 16, y0 + rowH - 16]) {
          aCtx.fillStyle = '#2c3038';
          aCtx.beginPath();
          aCtx.arc(nx, ny, 3.2, 0, Math.PI * 2);
          aCtx.fill();
        }
      }
    });
    drawToroidal((ox) => {
      hCtx.fillStyle = '#222222';
      hCtx.fillRect(jointX + ox - 1.5, y0, 3, rowH);
      for (const nx of [jointX + ox - 12, jointX + ox + 12]) {
        for (const ny of [y0 + 16, y0 + rowH - 16]) {
          hCtx.fillStyle = '#ededed';
          hCtx.beginPath();
          hCtx.arc(nx, ny, 3.2, 0, Math.PI * 2);
          hCtx.fill();
        }
      }
    });
    drawToroidal((ox) => {
      for (const nx of [jointX + ox - 12, jointX + ox + 12]) {
        for (const ny of [y0 + 16, y0 + rowH - 16]) {
          rCtx.fillStyle = '#525252';
          rCtx.beginPath();
          rCtx.arc(nx, ny, 3.5, 0, Math.PI * 2);
          rCtx.fill();
        }
      }
    });
  }
}

function paintRivetedNavalSteel(
  aCtx: CanvasRenderingContext2D,
  hCtx: CanvasRenderingContext2D,
  rCtx: CanvasRenderingContext2D
): void {
  const rand = makeSeededRng(202);
  aCtx.fillStyle = '#385470';
  aCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);
  hCtx.fillStyle = '#909090';
  hCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);
  rCtx.fillStyle = '#848484';
  rCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);

  // Brushed horizontal grain
  for (let y = 0; y < TEX_SIZE; y += 2) {
    const hi = rand() > 0.5;
    aCtx.fillStyle = hi ? 'rgba(210, 236, 255, 0.045)' : 'rgba(12, 22, 34, 0.055)';
    aCtx.fillRect(0, y, TEX_SIZE, 1.5);
    rCtx.fillStyle = hi ? 'rgba(110, 110, 110, 0.35)' : 'rgba(150, 150, 150, 0.35)';
    rCtx.fillRect(0, y, TEX_SIZE, 1.5);
  }

  const plate = 128;
  for (let gx = 0; gx < 4; gx++) {
    for (let gy = 0; gy < 4; gy++) {
      const px = gx * plate;
      const py = gy * plate;
      const delta = (rand() - 0.5) * 16;
      aCtx.fillStyle = delta > 0 ? `rgba(190,222,250,${delta / 255})` : `rgba(10,18,28,${-delta / 220})`;
      aCtx.fillRect(px + 2, py + 2, plate - 4, plate - 4);

      aCtx.strokeStyle = 'rgba(14, 24, 38, 0.8)';
      aCtx.lineWidth = 4;
      aCtx.strokeRect(px, py, plate, plate);
      aCtx.strokeStyle = 'rgba(180, 220, 250, 0.24)';
      aCtx.lineWidth = 1.5;
      aCtx.strokeRect(px + 3, py + 3, plate - 6, plate - 6);

      hCtx.strokeStyle = '#202020';
      hCtx.lineWidth = 4;
      hCtx.strokeRect(px, py, plate, plate);
      hCtx.strokeStyle = '#c8c8c8';
      hCtx.lineWidth = 2;
      hCtx.strokeRect(px + 3, py + 3, plate - 6, plate - 6);

      rCtx.strokeStyle = '#cbcbcb';
      rCtx.lineWidth = 4;
      rCtx.strokeRect(px, py, plate, plate);

      // Subtle sea-salt patina around plate corners & micro weld sheen
      aCtx.strokeStyle = 'rgba(220, 240, 255, 0.08)';
      aCtx.lineWidth = 2;
      aCtx.strokeRect(px + 6, py + 6, plate - 12, plate - 12);
      rCtx.strokeStyle = '#686868';
      rCtx.lineWidth = 2;
      rCtx.strokeRect(px + 6, py + 6, plate - 12, plate - 12);

      // Corner & border rivets
      for (let off = 14; off <= plate - 14; off += 25) {
        const pts: Array<[number, number]> = [
          [px + off, py + 10],
          [px + off, py + plate - 10],
          [px + 10, py + off],
          [px + plate - 10, py + off],
        ];
        for (const [rx, ry] of pts) {
          aCtx.fillStyle = 'rgba(14, 26, 40, 0.6)';
          aCtx.beginPath();
          aCtx.arc(rx + 1, ry + 1, 2.8, 0, Math.PI * 2);
          aCtx.fill();
          aCtx.fillStyle = '#89accb';
          aCtx.beginPath();
          aCtx.arc(rx, ry, 2.4, 0, Math.PI * 2);
          aCtx.fill();

          hCtx.fillStyle = '#f2f2f2';
          hCtx.beginPath();
          hCtx.arc(rx, ry, 2.6, 0, Math.PI * 2);
          hCtx.fill();

          rCtx.fillStyle = '#484848';
          rCtx.beginPath();
          rCtx.arc(rx, ry, 2.6, 0, Math.PI * 2);
          rCtx.fill();
        }
      }
    }
  }
}

function paintCarvedVolcanicBasalt(
  aCtx: CanvasRenderingContext2D,
  hCtx: CanvasRenderingContext2D,
  rCtx: CanvasRenderingContext2D
): void {
  const rand = makeSeededRng(303);
  aCtx.fillStyle = '#282529';
  aCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);
  hCtx.fillStyle = '#9c9c9c';
  hCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);
  rCtx.fillStyle = '#dedede';
  rCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);

  // Porous volcanic pits
  for (let i = 0; i < 900; i++) {
    const x = rand() * TEX_SIZE;
    const y = rand() * TEX_SIZE;
    const rad = 1.5 + rand() * 5;
    const dark = rand() > 0.35;
    drawToroidal((ox, oy) => {
      aCtx.fillStyle = dark ? 'rgba(14, 12, 15, 0.38)' : 'rgba(72, 66, 74, 0.25)';
      aCtx.beginPath();
      aCtx.arc(x + ox, y + oy, rad, 0, Math.PI * 2);
      aCtx.fill();
    });
    drawToroidal((ox, oy) => {
      hCtx.fillStyle = dark ? 'rgba(55, 55, 55, 0.45)' : 'rgba(195, 195, 195, 0.32)';
      hCtx.beginPath();
      hCtx.arc(x + ox, y + oy, rad, 0, Math.PI * 2);
      hCtx.fill();
    });
  }

  // Carved stone block joints + glowing magma veins
  const step = 128;
  for (let gx = 0; gx < 4; gx++) {
    for (let gy = 0; gy < 4; gy++) {
      const px = gx * step;
      const py = gy * step;
      aCtx.strokeStyle = '#ff5412';
      aCtx.lineWidth = 4;
      aCtx.strokeRect(px, py, step, step);
      aCtx.strokeStyle = '#ffbd3a';
      aCtx.lineWidth = 1.5;
      aCtx.strokeRect(px, py, step, step);

      hCtx.strokeStyle = '#181818';
      hCtx.lineWidth = 6;
      hCtx.strokeRect(px, py, step, step);
      hCtx.strokeStyle = '#c8c8c8';
      hCtx.lineWidth = 2;
      hCtx.strokeRect(px + 4, py + 4, step - 8, step - 8);

      rCtx.strokeStyle = '#404040';
      rCtx.lineWidth = 4;
      rCtx.strokeRect(px, py, step, step);
    }
  }
}

function paintGlacialIceCrystal(
  aCtx: CanvasRenderingContext2D,
  hCtx: CanvasRenderingContext2D,
  rCtx: CanvasRenderingContext2D
): void {
  const rand = makeSeededRng(404);
  aCtx.fillStyle = '#d8f4ff';
  aCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);
  hCtx.fillStyle = '#909090';
  hCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);
  rCtx.fillStyle = '#454545';
  rCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);

  // Stratified frosted wind drifts
  for (let i = 0; i < 16; i++) {
    const yBase = (i / 16) * TEX_SIZE;
    const isFrost = i % 2 === 0;
    for (const ctx of [aCtx, hCtx, rCtx]) {
      ctx.beginPath();
      ctx.moveTo(0, yBase);
      for (let x = 0; x <= TEX_SIZE; x += 32) {
        const yy = yBase + Math.sin((x / TEX_SIZE) * Math.PI * 2 + i * 0.8) * 14;
        ctx.lineTo(x, yy);
      }
      if (ctx === aCtx) {
        ctx.strokeStyle = isFrost ? 'rgba(255, 255, 255, 0.68)' : 'rgba(128, 212, 248, 0.42)';
        ctx.lineWidth = 14;
      } else if (ctx === hCtx) {
        ctx.strokeStyle = isFrost ? 'rgba(192, 192, 192, 0.48)' : 'rgba(112, 112, 112, 0.42)';
        ctx.lineWidth = 12;
      } else {
        ctx.strokeStyle = isFrost ? 'rgba(155, 155, 155, 0.5)' : 'rgba(42, 42, 42, 0.5)';
        ctx.lineWidth = 12;
      }
      ctx.stroke();
    }
  }

  // Sharp crystal facet fractures
  for (let i = 0; i < 36; i++) {
    const x1 = rand() * TEX_SIZE;
    const y1 = rand() * TEX_SIZE;
    const ang = rand() * Math.PI * 2;
    const len = 30 + rand() * 80;
    const x2 = x1 + Math.cos(ang) * len;
    const y2 = y1 + Math.sin(ang) * len;
    drawToroidal((ox, oy) => {
      aCtx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
      aCtx.lineWidth = 1.6;
      aCtx.beginPath();
      aCtx.moveTo(x1 + ox, y1 + oy);
      aCtx.lineTo(x2 + ox, y2 + oy);
      aCtx.stroke();
    });
    drawToroidal((ox, oy) => {
      hCtx.strokeStyle = '#383838';
      hCtx.lineWidth = 2;
      hCtx.beginPath();
      hCtx.moveTo(x1 + ox, y1 + oy);
      hCtx.lineTo(x2 + ox, y2 + oy);
      hCtx.stroke();
    });
    drawToroidal((ox, oy) => {
      rCtx.strokeStyle = '#1f1f1f';
      rCtx.lineWidth = 2.2;
      rCtx.beginPath();
      rCtx.moveTo(x1 + ox, y1 + oy);
      rCtx.lineTo(x2 + ox, y2 + oy);
      rCtx.stroke();
    });
  }

  // Deep glacial crystal glint flecks & micro-facets
  for (let i = 0; i < 160; i++) {
    const gx = rand() * TEX_SIZE;
    const gy = rand() * TEX_SIZE;
    const gr = 1.5 + rand() * 3.5;
    drawToroidal((ox, oy) => {
      aCtx.fillStyle = i % 3 === 0 ? 'rgba(255, 255, 255, 0.65)' : 'rgba(92, 198, 242, 0.28)';
      aCtx.beginPath();
      aCtx.arc(gx + ox, gy + oy, gr, 0, Math.PI * 2);
      aCtx.fill();
      rCtx.fillStyle = '#1c1c1c';
      rCtx.fillRect(gx + ox - 1, gy + oy - 1, 2.5, 2.5);
    });
  }
}

function paintCobblestonePark(
  aCtx: CanvasRenderingContext2D,
  hCtx: CanvasRenderingContext2D,
  rCtx: CanvasRenderingContext2D
): void {
  const rand = makeSeededRng(505);
  // Mossy earth grout base
  aCtx.fillStyle = '#536e42';
  aCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);
  hCtx.fillStyle = '#2c2c2c';
  hCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);
  rCtx.fillStyle = '#e8e8e8';
  rCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);

  const stoneColors = ['#9c978d', '#8c8980', '#aba497', '#7f8387', '#a29b8e'];
  const rows = 6;
  const cols = 6;
  const cellW = TEX_SIZE / cols;
  const cellH = TEX_SIZE / rows;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const stagger = (r % 2) * (cellW * 0.5);
      const cx = (c * cellW + stagger + cellW * 0.5 + (rand() - 0.5) * 10) % TEX_SIZE;
      const cy = (r * cellH + cellH * 0.5 + (rand() - 0.5) * 8) % TEX_SIZE;
      const rx = cellW * (0.41 + rand() * 0.05);
      const ry = cellH * (0.39 + rand() * 0.05);
      const col = stoneColors[(r * cols + c) % stoneColors.length];

      drawToroidal((ox, oy) => {
        aCtx.fillStyle = col;
        aCtx.beginPath();
        aCtx.ellipse(cx + ox, cy + oy, rx, ry, (rand() - 0.5) * 0.2, 0, Math.PI * 2);
        aCtx.fill();
        aCtx.strokeStyle = 'rgba(255, 250, 238, 0.16)';
        aCtx.lineWidth = 2;
        aCtx.stroke();
      });
      drawToroidal((ox, oy) => {
        const grad = hCtx.createRadialGradient(cx + ox, cy + oy, rx * 0.2, cx + ox, cy + oy, rx);
        grad.addColorStop(0, '#ededed');
        grad.addColorStop(0.72, '#c8c8c8');
        grad.addColorStop(1, '#585858');
        hCtx.fillStyle = grad;
        hCtx.beginPath();
        hCtx.ellipse(cx + ox, cy + oy, rx, ry, 0, 0, Math.PI * 2);
        hCtx.fill();
      });
      drawToroidal((ox, oy) => {
        rCtx.fillStyle = '#969696';
        rCtx.beginPath();
        rCtx.ellipse(cx + ox, cy + oy, rx * 0.9, ry * 0.9, 0, 0, Math.PI * 2);
        rCtx.fill();
      });

      // Mineral stone speckles & weathered micro-pitting
      for (let s = 0; s < 14; s++) {
        const ang = rand() * Math.PI * 2;
        const dist = rand() * 0.65;
        const sx = cx + Math.cos(ang) * rx * dist;
        const sy = cy + Math.sin(ang) * ry * dist;
        const sr = 1.2 + rand() * 2.4;
        drawToroidal((ox, oy) => {
          aCtx.fillStyle = s % 2 === 0 ? 'rgba(42, 42, 40, 0.22)' : 'rgba(235, 230, 220, 0.2)';
          aCtx.beginPath();
          aCtx.arc(sx + ox, sy + oy, sr, 0, Math.PI * 2);
          aCtx.fill();
          hCtx.fillStyle = s % 2 === 0 ? '#787878' : '#f4f4f4';
          hCtx.beginPath();
          hCtx.arc(sx + ox, sy + oy, sr, 0, Math.PI * 2);
          hCtx.fill();
        });
      }
    }
  }
}

function paintBrushedSciFiCarbon(
  aCtx: CanvasRenderingContext2D,
  hCtx: CanvasRenderingContext2D,
  rCtx: CanvasRenderingContext2D
): void {
  aCtx.fillStyle = '#252c38';
  aCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);
  hCtx.fillStyle = '#7e7e7e';
  hCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);
  rCtx.fillStyle = '#727272';
  rCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);

  // Hexagonal carbon weave cells
  const hexR = 24;
  const dx = hexR * 1.5;
  const dy = hexR * Math.sqrt(3);
  for (let row = -1; row <= Math.ceil(TEX_SIZE / dy) + 1; row++) {
    for (let col = -1; col <= Math.ceil(TEX_SIZE / dx) + 1; col++) {
      const cx = col * dx;
      const cy = row * dy + (col % 2 === 0 ? 0 : dy * 0.5);
      const drawHex = (ctx: CanvasRenderingContext2D) => {
        ctx.beginPath();
        for (let k = 0; k < 6; k++) {
          const a = (k * Math.PI) / 3;
          const px = cx + Math.cos(a) * (hexR - 2);
          const py = cy + Math.sin(a) * (hexR - 2);
          if (k === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
      };
      aCtx.fillStyle = (row + col) % 2 === 0 ? '#2b3342' : '#232a36';
      drawHex(aCtx);
      aCtx.fill();
      aCtx.strokeStyle = 'rgba(110, 210, 255, 0.22)';
      aCtx.lineWidth = 2;
      aCtx.stroke();

      hCtx.fillStyle = (row + col) % 2 === 0 ? '#b2b2b2' : '#969696';
      drawHex(hCtx);
      hCtx.fill();
      hCtx.strokeStyle = '#383838';
      hCtx.lineWidth = 3;
      hCtx.stroke();

      rCtx.fillStyle = (row + col) % 2 === 0 ? '#686868' : '#8a8a8a';
      drawHex(rCtx);
      rCtx.fill();
    }
  }
}

function paintReinforcedConcrete(
  aCtx: CanvasRenderingContext2D,
  hCtx: CanvasRenderingContext2D,
  rCtx: CanvasRenderingContext2D
): void {
  const rand = makeSeededRng(707);
  aCtx.fillStyle = '#9ea4aa';
  aCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);
  hCtx.fillStyle = '#969696';
  hCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);
  rCtx.fillStyle = '#dcdcdc';
  rCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);

  for (let i = 0; i < 1600; i++) {
    const x = rand() * TEX_SIZE;
    const y = rand() * TEX_SIZE;
    const rad = 1 + rand() * 3.5;
    const dark = rand() > 0.5;
    aCtx.fillStyle = dark ? 'rgba(84, 88, 94, 0.22)' : 'rgba(225, 230, 235, 0.2)';
    aCtx.fillRect(x, y, rad, rad);
    hCtx.fillStyle = dark ? 'rgba(120, 120, 120, 0.4)' : 'rgba(175, 175, 175, 0.4)';
    hCtx.fillRect(x, y, rad, rad);
  }

  for (const pos of [0, 256]) {
    aCtx.strokeStyle = 'rgba(56, 60, 66, 0.72)';
    aCtx.lineWidth = 5;
    aCtx.strokeRect(pos, 0, 256, 256);
    aCtx.strokeRect(pos, 256, 256, 256);
    hCtx.strokeStyle = '#262626';
    hCtx.lineWidth = 6;
    hCtx.strokeRect(pos, 0, 256, 256);
    hCtx.strokeRect(pos, 256, 256, 256);
  }
}

function paintWeatheredCanvasSail(
  aCtx: CanvasRenderingContext2D,
  hCtx: CanvasRenderingContext2D,
  rCtx: CanvasRenderingContext2D
): void {
  aCtx.fillStyle = '#e7dbc5';
  aCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);
  hCtx.fillStyle = '#888888';
  hCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);
  rCtx.fillStyle = '#dadada';
  rCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);

  // Fine woven linen threads
  for (let i = 0; i < TEX_SIZE; i += 6) {
    aCtx.fillStyle = i % 12 === 0 ? 'rgba(165, 145, 118, 0.14)' : 'rgba(255, 250, 240, 0.18)';
    aCtx.fillRect(i, 0, 2, TEX_SIZE);
    aCtx.fillRect(0, i, TEX_SIZE, 2);

    hCtx.fillStyle = i % 12 === 0 ? '#6e6e6e' : '#a8a8a8';
    hCtx.fillRect(i, 0, 2, TEX_SIZE);
    hCtx.fillRect(0, i, TEX_SIZE, 2);
  }

  // Double-stitched sail seams
  for (const sy of [128, 384]) {
    aCtx.fillStyle = 'rgba(155, 128, 92, 0.35)';
    aCtx.fillRect(0, sy - 4, TEX_SIZE, 8);
    hCtx.fillStyle = '#b4b4b4';
    hCtx.fillRect(0, sy - 4, TEX_SIZE, 8);

    aCtx.strokeStyle = 'rgba(98, 76, 48, 0.65)';
    aCtx.lineWidth = 2;
    aCtx.setLineDash([8, 6]);
    aCtx.beginPath();
    aCtx.moveTo(0, sy);
    aCtx.lineTo(TEX_SIZE, sy);
    aCtx.stroke();
    aCtx.setLineDash([]);
  }
}

function paintCeramicGlazeBrass(
  aCtx: CanvasRenderingContext2D,
  hCtx: CanvasRenderingContext2D,
  rCtx: CanvasRenderingContext2D
): void {
  const rand = makeSeededRng(909);
  aCtx.fillStyle = '#c9973b';
  aCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);
  hCtx.fillStyle = '#909090';
  hCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);
  rCtx.fillStyle = '#585858';
  rCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);

  // Hammered bronze dimples
  for (let i = 0; i < 420; i++) {
    const cx = rand() * TEX_SIZE;
    const cy = rand() * TEX_SIZE;
    const rad = 8 + rand() * 12;
    drawToroidal((ox, oy) => {
      const grad = aCtx.createRadialGradient(cx + ox, cy + oy, 1, cx + ox, cy + oy, rad);
      grad.addColorStop(0, 'rgba(255, 224, 150, 0.22)');
      grad.addColorStop(1, 'rgba(110, 68, 18, 0.14)');
      aCtx.fillStyle = grad;
      aCtx.beginPath();
      aCtx.arc(cx + ox, cy + oy, rad, 0, Math.PI * 2);
      aCtx.fill();
    });
    drawToroidal((ox, oy) => {
      const grad = hCtx.createRadialGradient(cx + ox, cy + oy, 1, cx + ox, cy + oy, rad);
      grad.addColorStop(0, '#6c6c6c');
      grad.addColorStop(1, '#aeaeae');
      hCtx.fillStyle = grad;
      hCtx.beginPath();
      hCtx.arc(cx + ox, cy + oy, rad, 0, Math.PI * 2);
      hCtx.fill();
    });
  }

  // Porcelain glaze band across middle
  aCtx.fillStyle = '#f2ede2';
  aCtx.fillRect(0, 192, TEX_SIZE, 128);
  rCtx.fillStyle = '#2c2c2c';
  rCtx.fillRect(0, 192, TEX_SIZE, 128);
  aCtx.strokeStyle = '#9c681c';
  aCtx.lineWidth = 6;
  aCtx.strokeRect(-4, 192, TEX_SIZE + 8, 128);
  hCtx.fillStyle = '#c8c8c8';
  hCtx.fillRect(0, 196, TEX_SIZE, 120);
}

function paintFrostedCandyTile(
  aCtx: CanvasRenderingContext2D,
  hCtx: CanvasRenderingContext2D,
  rCtx: CanvasRenderingContext2D
): void {
  aCtx.fillStyle = '#fff3f8';
  aCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);
  hCtx.fillStyle = '#404040';
  hCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);
  rCtx.fillStyle = '#b4b4b4';
  rCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);

  const step = 128;
  const colors = ['#ffc2dc', '#c6f6e6', '#fff2ba', '#d8e4ff'];
  for (let gx = 0; gx < 4; gx++) {
    for (let gy = 0; gy < 4; gy++) {
      const px = gx * step + 5;
      const py = gy * step + 5;
      const sz = step - 10;
      aCtx.fillStyle = colors[(gx + gy) % colors.length];
      aCtx.fillRect(px, py, sz, sz);
      aCtx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
      aCtx.lineWidth = 4;
      aCtx.strokeRect(px + 2, py + 2, sz - 4, sz - 4);

      hCtx.fillStyle = '#d2d2d2';
      hCtx.fillRect(px + 2, py + 2, sz - 4, sz - 4);
      rCtx.fillStyle = '#383838';
      rCtx.fillRect(px + 2, py + 2, sz - 4, sz - 4);
    }
  }
}

function paintKnitWoolFabric(
  aCtx: CanvasRenderingContext2D,
  hCtx: CanvasRenderingContext2D,
  rCtx: CanvasRenderingContext2D
): void {
  aCtx.fillStyle = '#ece6de';
  aCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);
  hCtx.fillStyle = '#5c5c5c';
  hCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);
  rCtx.fillStyle = '#eaeaea';
  rCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);

  const cols = 16;
  const rows = 16;
  const cw = TEX_SIZE / cols;
  const ch = TEX_SIZE / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const cx = (c + 0.5) * cw;
      const cy = (r + 0.5) * ch;
      for (const side of [-1, 1]) {
        aCtx.strokeStyle = side < 0 ? 'rgba(255,255,255,0.68)' : 'rgba(182,174,164,0.45)';
        aCtx.lineWidth = 6.5;
        aCtx.lineCap = 'round';
        aCtx.beginPath();
        aCtx.moveTo(cx + side * 8, cy - 11);
        aCtx.lineTo(cx + side * 2, cy + 11);
        aCtx.stroke();

        hCtx.strokeStyle = side < 0 ? '#dfdfdf' : '#bfbfbf';
        hCtx.lineWidth = 7;
        hCtx.lineCap = 'round';
        hCtx.beginPath();
        hCtx.moveTo(cx + side * 8, cy - 11);
        hCtx.lineTo(cx + side * 2, cy + 11);
        hCtx.stroke();
      }
    }
  }
}

function paintBrushedGoldMetal(
  aCtx: CanvasRenderingContext2D,
  hCtx: CanvasRenderingContext2D,
  rCtx: CanvasRenderingContext2D
): void {
  const rand = makeSeededRng(1212);
  aCtx.fillStyle = '#f2c144';
  aCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);
  hCtx.fillStyle = '#888888';
  hCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);
  rCtx.fillStyle = '#383838';
  rCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);

  for (let y = 0; y < TEX_SIZE; y += 2) {
    const bright = rand() > 0.5;
    aCtx.fillStyle = bright ? 'rgba(255, 246, 188, 0.14)' : 'rgba(165, 112, 18, 0.12)';
    aCtx.fillRect(0, y, TEX_SIZE, 1.5);
    hCtx.fillStyle = bright ? '#989898' : '#787878';
    hCtx.fillRect(0, y, TEX_SIZE, 1.5);
    rCtx.fillStyle = bright ? '#2e2e2e' : '#525252';
    rCtx.fillRect(0, y, TEX_SIZE, 1.5);
  }

  // Embossed filigree bands
  aCtx.strokeStyle = 'rgba(255, 244, 184, 0.42)';
  aCtx.lineWidth = 6;
  aCtx.strokeRect(18, 18, TEX_SIZE - 36, TEX_SIZE - 36);
  hCtx.strokeStyle = '#d4d4d4';
  hCtx.lineWidth = 6;
  hCtx.strokeRect(18, 18, TEX_SIZE - 36, TEX_SIZE - 36);
}

function paintStitchedLeather(
  aCtx: CanvasRenderingContext2D,
  hCtx: CanvasRenderingContext2D,
  rCtx: CanvasRenderingContext2D
): void {
  const rand = makeSeededRng(1313);
  aCtx.fillStyle = '#7b4628';
  aCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);
  hCtx.fillStyle = '#888888';
  hCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);
  rCtx.fillStyle = '#929292';
  rCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);

  // Supple pebble leather pores
  for (let i = 0; i < 1800; i++) {
    const x = rand() * TEX_SIZE;
    const y = rand() * TEX_SIZE;
    const rad = 2 + rand() * 3.5;
    const hi = rand() > 0.45;
    drawToroidal((ox, oy) => {
      aCtx.fillStyle = hi ? 'rgba(164, 102, 64, 0.22)' : 'rgba(64, 30, 12, 0.24)';
      aCtx.beginPath();
      aCtx.arc(x + ox, y + oy, rad, 0, Math.PI * 2);
      aCtx.fill();
    });
    drawToroidal((ox, oy) => {
      hCtx.fillStyle = hi ? 'rgba(182, 182, 182, 0.4)' : 'rgba(84, 84, 84, 0.4)';
      hCtx.beginPath();
      hCtx.arc(x + ox, y + oy, rad, 0, Math.PI * 2);
      hCtx.fill();
    });
  }

  // Twin cream saddle-stitch lines
  for (const offset of [20, TEX_SIZE - 20]) {
    aCtx.strokeStyle = '#f2dec0';
    aCtx.lineWidth = 3;
    aCtx.setLineDash([12, 8]);
    aCtx.beginPath();
    aCtx.moveTo(0, offset);
    aCtx.lineTo(TEX_SIZE, offset);
    aCtx.stroke();

    hCtx.strokeStyle = '#ececec';
    hCtx.lineWidth = 3.5;
    hCtx.setLineDash([12, 8]);
    hCtx.beginPath();
    hCtx.moveTo(0, offset);
    hCtx.lineTo(TEX_SIZE, offset);
    hCtx.stroke();
    aCtx.setLineDash([]);
    hCtx.setLineDash([]);
  }
}

function paintRedVelvetPlush(
  aCtx: CanvasRenderingContext2D,
  hCtx: CanvasRenderingContext2D,
  rCtx: CanvasRenderingContext2D
): void {
  const rand = makeSeededRng(1414);
  aCtx.fillStyle = '#ad1524';
  aCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);
  hCtx.fillStyle = '#808080';
  hCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);
  rCtx.fillStyle = '#dfdfdf';
  rCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);

  // Subtle woven backing ribs
  for (let i = 0; i < TEX_SIZE; i += 8) {
    aCtx.fillStyle = i % 16 === 0 ? 'rgba(255, 110, 128, 0.08)' : 'rgba(62, 4, 12, 0.1)';
    aCtx.fillRect(0, i, TEX_SIZE, 2);
    hCtx.fillStyle = i % 16 === 0 ? 'rgba(164, 164, 164, 0.32)' : 'rgba(96, 96, 96, 0.32)';
    hCtx.fillRect(0, i, TEX_SIZE, 2);
  }

  // Soft velvet microfiber nap tufts wrapping toroidally
  for (let i = 0; i < 2400; i++) {
    const x = rand() * TEX_SIZE;
    const y = rand() * TEX_SIZE;
    const ang = rand() * Math.PI * 2;
    const len = 4 + rand() * 7;
    const x2 = x + Math.cos(ang) * len;
    const y2 = y + Math.sin(ang) * len;
    const bright = rand() > 0.45;
    drawToroidal((ox, oy) => {
      aCtx.strokeStyle = bright ? 'rgba(232, 62, 82, 0.24)' : 'rgba(92, 8, 18, 0.26)';
      aCtx.lineWidth = 2.2;
      aCtx.lineCap = 'round';
      aCtx.beginPath();
      aCtx.moveTo(x + ox, y + oy);
      aCtx.lineTo(x2 + ox, y2 + oy);
      aCtx.stroke();

      hCtx.strokeStyle = bright ? 'rgba(196, 196, 196, 0.38)' : 'rgba(78, 78, 78, 0.38)';
      hCtx.lineWidth = 2.4;
      hCtx.lineCap = 'round';
      hCtx.beginPath();
      hCtx.moveTo(x + ox, y + oy);
      hCtx.lineTo(x2 + ox, y2 + oy);
      hCtx.stroke();

      rCtx.fillStyle = bright ? 'rgba(202, 202, 202, 0.3)' : 'rgba(242, 242, 242, 0.3)';
      rCtx.fillRect(x + ox, y + oy, 3, 3);
    });
  }
}

function paintPineNeedles(
  aCtx: CanvasRenderingContext2D,
  hCtx: CanvasRenderingContext2D,
  rCtx: CanvasRenderingContext2D
): void {
  const rand = makeSeededRng(1515);
  aCtx.fillStyle = '#1b4a28';
  aCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);
  hCtx.fillStyle = '#484848';
  hCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);
  rCtx.fillStyle = '#c8c8c8';
  rCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);

  const needlePalette = ['#235d33', '#2e743f', '#1c4f2b', '#3e8a4c', '#4ca15a'];
  // Layered evergreen spruce needle clusters
  for (let c = 0; c < 180; c++) {
    const cx = rand() * TEX_SIZE;
    const cy = rand() * TEX_SIZE;
    const baseAngle = rand() * Math.PI * 2;
    const twigShade = needlePalette[c % needlePalette.length];

    for (let n = 0; n < 9; n++) {
      const ang = baseAngle + (n - 4) * 0.22 + (rand() - 0.5) * 0.1;
      const len = 14 + rand() * 16;
      const ex = cx + Math.cos(ang) * len;
      const ey = cy + Math.sin(ang) * len;
      const frosted = n % 4 === 0 && c % 5 === 0;

      drawToroidal((ox, oy) => {
        aCtx.strokeStyle = frosted ? '#b6dfc4' : twigShade;
        aCtx.lineWidth = 2.6;
        aCtx.lineCap = 'round';
        aCtx.beginPath();
        aCtx.moveTo(cx + ox, cy + oy);
        aCtx.lineTo(ex + ox, ey + oy);
        aCtx.stroke();

        hCtx.strokeStyle = n % 2 === 0 ? '#dfdfdf' : '#a8a8a8';
        hCtx.lineWidth = 2.6;
        hCtx.lineCap = 'round';
        hCtx.beginPath();
        hCtx.moveTo(cx + ox, cy + oy);
        hCtx.lineTo(ex + ox, ey + oy);
        hCtx.stroke();

        rCtx.strokeStyle = frosted ? '#8a8a8a' : '#b8b8b8';
        rCtx.lineWidth = 2.6;
        rCtx.beginPath();
        rCtx.moveTo(cx + ox, cy + oy);
        rCtx.lineTo(ex + ox, ey + oy);
        rCtx.stroke();
      });
    }
  }
}

function paintGingerbreadCookie(
  aCtx: CanvasRenderingContext2D,
  hCtx: CanvasRenderingContext2D,
  rCtx: CanvasRenderingContext2D
): void {
  const rand = makeSeededRng(1616);
  aCtx.fillStyle = '#b46c38';
  aCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);
  hCtx.fillStyle = '#929292';
  hCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);
  rCtx.fillStyle = '#d6d6d6';
  rCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);

  // Subtle baked dough shading clouds
  for (let i = 0; i < 60; i++) {
    const x = rand() * TEX_SIZE;
    const y = rand() * TEX_SIZE;
    const rad = 18 + rand() * 34;
    const warm = rand() > 0.45;
    drawToroidal((ox, oy) => {
      aCtx.fillStyle = warm ? 'rgba(202, 128, 70, 0.16)' : 'rgba(126, 66, 26, 0.16)';
      aCtx.beginPath();
      aCtx.arc(x + ox, y + oy, rad, 0, Math.PI * 2);
      aCtx.fill();
      hCtx.fillStyle = warm ? 'rgba(168, 168, 168, 0.25)' : 'rgba(110, 110, 110, 0.25)';
      hCtx.beginPath();
      hCtx.arc(x + ox, y + oy, rad, 0, Math.PI * 2);
      hCtx.fill();
    });
  }

  // Baked crumb pores & dark nutmeg/cinnamon spice specks
  for (let i = 0; i < 1600; i++) {
    const x = rand() * TEX_SIZE;
    const y = rand() * TEX_SIZE;
    const rad = 0.9 + rand() * 2.4;
    const isSugar = i % 11 === 0;
    const isSpice = !isSugar && i % 5 === 0;
    drawToroidal((ox, oy) => {
      if (isSugar) {
        aCtx.fillStyle = 'rgba(255, 246, 232, 0.72)';
        hCtx.fillStyle = '#f0f0f0';
        rCtx.fillStyle = '#363636';
      } else if (isSpice) {
        aCtx.fillStyle = 'rgba(72, 34, 12, 0.55)';
        hCtx.fillStyle = '#5c5c5c';
        rCtx.fillStyle = '#e0e0e0';
      } else {
        aCtx.fillStyle = 'rgba(94, 48, 18, 0.24)';
        hCtx.fillStyle = '#686868';
        rCtx.fillStyle = '#e6e6e6';
      }
      aCtx.fillRect(x + ox, y + oy, rad, rad);
      hCtx.fillRect(x + ox, y + oy, rad, rad);
      rCtx.fillRect(x + ox, y + oy, rad + 0.5, rad + 0.5);
    });
  }
}

function paintSnowDriftFrost(
  aCtx: CanvasRenderingContext2D,
  hCtx: CanvasRenderingContext2D,
  rCtx: CanvasRenderingContext2D
): void {
  const rand = makeSeededRng(1717);
  aCtx.fillStyle = '#f0f7ff';
  aCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);
  hCtx.fillStyle = '#8e8e8e';
  hCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);
  rCtx.fillStyle = '#9a9a9a';
  rCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);

  // Soft wind-rippled snow dunes wrapping toroidally
  for (let i = 0; i < 12; i++) {
    const yBase = (i / 12) * TEX_SIZE;
    const isCrest = i % 2 === 0;
    for (const ctx of [aCtx, hCtx, rCtx]) {
      ctx.beginPath();
      ctx.moveTo(0, yBase);
      for (let x = 0; x <= TEX_SIZE; x += 16) {
        const yy = yBase + Math.sin((x / TEX_SIZE) * Math.PI * 2 + i * 0.65) * 16;
        ctx.lineTo(x, yy);
      }
      if (ctx === aCtx) {
        ctx.strokeStyle = isCrest ? 'rgba(255, 255, 255, 0.72)' : 'rgba(206, 230, 252, 0.42)';
        ctx.lineWidth = 18;
      } else if (ctx === hCtx) {
        ctx.strokeStyle = isCrest ? 'rgba(182, 182, 182, 0.48)' : 'rgba(110, 110, 110, 0.42)';
        ctx.lineWidth = 16;
      } else {
        ctx.strokeStyle = isCrest ? 'rgba(128, 128, 128, 0.45)' : 'rgba(170, 170, 170, 0.45)';
        ctx.lineWidth = 16;
      }
      ctx.stroke();
    }
  }

  // Sparkling powder crystal glints in roughness map + fluffy snow grains
  for (let i = 0; i < 550; i++) {
    const x = rand() * TEX_SIZE;
    const y = rand() * TEX_SIZE;
    const glint = i % 4 === 0;
    const rad = glint ? 1.6 : 2 + rand() * 3;
    drawToroidal((ox, oy) => {
      aCtx.fillStyle = glint ? 'rgba(255, 255, 255, 0.9)' : 'rgba(220, 238, 255, 0.32)';
      aCtx.fillRect(x + ox, y + oy, rad, rad);
      hCtx.fillStyle = glint ? '#efefef' : '#bdbdbd';
      hCtx.fillRect(x + ox, y + oy, rad, rad);
      if (glint) {
        rCtx.fillStyle = '#242424';
        rCtx.fillRect(x + ox, y + oy, 2.2, 2.2);
      }
    });
  }
}

function paintWrappingPaperFoil(
  aCtx: CanvasRenderingContext2D,
  hCtx: CanvasRenderingContext2D,
  rCtx: CanvasRenderingContext2D
): void {
  const rand = makeSeededRng(1818);
  // Neutral champagne-white base so any gift box material.color tints cleanly
  aCtx.fillStyle = '#f2f2f6';
  aCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);
  hCtx.fillStyle = '#848484';
  hCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);
  rCtx.fillStyle = '#565656';
  rCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);

  // Diagonal toroidal metallic foil bands (periodic over TEX_SIZE)
  const bands = 8;
  const bandStep = TEX_SIZE / bands;
  for (let b = -bands; b < bands * 2; b++) {
    const xStart = b * bandStep;
    const foil = b % 2 === 0;
    aCtx.strokeStyle = foil ? 'rgba(255, 255, 255, 0.55)' : 'rgba(218, 222, 232, 0.45)';
    aCtx.lineWidth = foil ? 14 : 8;
    aCtx.beginPath();
    aCtx.moveTo(xStart, 0);
    aCtx.lineTo(xStart + TEX_SIZE, TEX_SIZE);
    aCtx.stroke();

    hCtx.strokeStyle = foil ? '#c8c8c8' : '#707070';
    hCtx.lineWidth = foil ? 14 : 8;
    hCtx.beginPath();
    hCtx.moveTo(xStart, 0);
    hCtx.lineTo(xStart + TEX_SIZE, TEX_SIZE);
    hCtx.stroke();

    rCtx.strokeStyle = foil ? '#2e2e2e' : '#7a7a7a';
    rCtx.lineWidth = foil ? 14 : 8;
    rCtx.beginPath();
    rCtx.moveTo(xStart, 0);
    rCtx.lineTo(xStart + TEX_SIZE, TEX_SIZE);
    rCtx.stroke();
  }

  // Subtle foil crinkle micro-facets
  for (let i = 0; i < 420; i++) {
    const x = rand() * TEX_SIZE;
    const y = rand() * TEX_SIZE;
    const sz = 2 + rand() * 5;
    drawToroidal((ox, oy) => {
      hCtx.fillStyle = i % 2 === 0 ? 'rgba(210,210,210,0.22)' : 'rgba(85,85,85,0.22)';
      hCtx.fillRect(x + ox, y + oy, sz, 1.5);
    });
  }
}

function buildBaseTextureSet(key: PbrMaterialKey): PbrTextureSet {
  const albedo = createCanvas2d(TEX_SIZE);
  const height = createCanvas2d(TEX_SIZE);
  const rough = createCanvas2d(TEX_SIZE);

  if (
    !albedo ||
    !height ||
    !rough ||
    typeof height.ctx.getImageData !== 'function' ||
    typeof height.ctx.putImageData !== 'function'
  ) {
    return createFallbackTextureSet(key, 1, 1);
  }

  try {
    switch (key) {
      case 'agedOakPlanks':
        paintAgedOakPlanks(albedo.ctx, height.ctx, rough.ctx);
        break;
      case 'rivetedNavalSteel':
        paintRivetedNavalSteel(albedo.ctx, height.ctx, rough.ctx);
        break;
      case 'carvedVolcanicBasalt':
        paintCarvedVolcanicBasalt(albedo.ctx, height.ctx, rough.ctx);
        break;
      case 'glacialIceCrystal':
        paintGlacialIceCrystal(albedo.ctx, height.ctx, rough.ctx);
        break;
      case 'cobblestonePark':
        paintCobblestonePark(albedo.ctx, height.ctx, rough.ctx);
        break;
      case 'brushedSciFiCarbon':
        paintBrushedSciFiCarbon(albedo.ctx, height.ctx, rough.ctx);
        break;
      case 'reinforcedConcrete':
        paintReinforcedConcrete(albedo.ctx, height.ctx, rough.ctx);
        break;
      case 'weatheredCanvasSail':
        paintWeatheredCanvasSail(albedo.ctx, height.ctx, rough.ctx);
        break;
      case 'ceramicGlazeBrass':
        paintCeramicGlazeBrass(albedo.ctx, height.ctx, rough.ctx);
        break;
      case 'frostedCandyTile':
        paintFrostedCandyTile(albedo.ctx, height.ctx, rough.ctx);
        break;
      case 'knitWoolFabric':
        paintKnitWoolFabric(albedo.ctx, height.ctx, rough.ctx);
        break;
      case 'brushedGoldMetal':
        paintBrushedGoldMetal(albedo.ctx, height.ctx, rough.ctx);
        break;
      case 'stitchedLeather':
        paintStitchedLeather(albedo.ctx, height.ctx, rough.ctx);
        break;
      case 'redVelvetPlush':
        paintRedVelvetPlush(albedo.ctx, height.ctx, rough.ctx);
        break;
      case 'pineNeedles':
        paintPineNeedles(albedo.ctx, height.ctx, rough.ctx);
        break;
      case 'gingerbreadCookie':
        paintGingerbreadCookie(albedo.ctx, height.ctx, rough.ctx);
        break;
      case 'snowDriftFrost':
        paintSnowDriftFrost(albedo.ctx, height.ctx, rough.ctx);
        break;
      case 'wrappingPaperFoil':
        paintWrappingPaperFoil(albedo.ctx, height.ctx, rough.ctx);
        break;
    }

    const normalCanvas = buildSobelNormalCanvas(height.canvas, 2.7);

    const map = new THREE.CanvasTexture(albedo.canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.wrapS = THREE.RepeatWrapping;
    map.wrapT = THREE.RepeatWrapping;
    map.anisotropy = 4;
    map.needsUpdate = true;

    const normalMap = new THREE.CanvasTexture(normalCanvas);
    normalMap.colorSpace = THREE.NoColorSpace;
    normalMap.wrapS = THREE.RepeatWrapping;
    normalMap.wrapT = THREE.RepeatWrapping;
    normalMap.anisotropy = 4;
    normalMap.needsUpdate = true;

    const roughnessMap = new THREE.CanvasTexture(rough.canvas);
    roughnessMap.colorSpace = THREE.NoColorSpace;
    roughnessMap.wrapS = THREE.RepeatWrapping;
    roughnessMap.wrapT = THREE.RepeatWrapping;
    roughnessMap.anisotropy = 4;
    roughnessMap.needsUpdate = true;

    return {
      map: tagSharedPbr(map),
      normalMap: tagSharedPbr(normalMap),
      roughnessMap: tagSharedPbr(roughnessMap),
    };
  } catch {
    return createFallbackTextureSet(key, 1, 1);
  }
}

function cloneTextureView(baseTex: THREE.Texture, rx: number, ry: number): THREE.Texture {
  const clone = baseTex.clone();
  clone.repeat.set(rx, ry);
  clone.anisotropy = Math.max(baseTex.anisotropy ?? 1, 4);
  clone.needsUpdate = true;
  return tagSharedPbr(clone);
}

export function getPbrTextures(key: PbrMaterialKey, repeatX = 1, repeatY = 1): PbrTextureSet {
  let base = baseTextureCache.get(key);
  if (!base) {
    base = buildBaseTextureSet(key);
    baseTextureCache.set(key, base);
  }

  const rx = Number.isFinite(repeatX) && repeatX > 0 ? repeatX : 1;
  const ry = Number.isFinite(repeatY) && repeatY > 0 ? repeatY : 1;
  if (Math.abs(rx - 1) < 1e-4 && Math.abs(ry - 1) < 1e-4) {
    return base;
  }

  const cacheKey = `${key}:${rx.toFixed(3)}:${ry.toFixed(3)}`;
  const cachedRepeat = repeatTextureCache.get(cacheKey);
  if (cachedRepeat) return cachedRepeat;

  const view: PbrTextureSet = {
    map: cloneTextureView(base.map, rx, ry),
    normalMap: cloneTextureView(base.normalMap, rx, ry),
    roughnessMap: cloneTextureView(base.roughnessMap, rx, ry),
  };
  repeatTextureCache.set(cacheKey, view);
  return view;
}

export function makePbrMaterial(
  key: PbrMaterialKey,
  overrides?: THREE.MeshPhysicalMaterialParameters & {
    repeatX?: number;
    repeatY?: number;
    normalStrength?: number;
  }
): THREE.MeshPhysicalMaterial {
  const { repeatX = 1, repeatY = 1, normalStrength, ...rest } = overrides ?? {};
  const texSet = getPbrTextures(key, repeatX, repeatY);
  const defs = MATERIAL_DEFAULTS[key];
  const ns = normalStrength ?? defs.normalStrength;
  // When a caller provides a custom procedural bumpMap (e.g. hero arena floor decks) without
  // an explicit normalMap, suppress the generic library normalMap so mismatched tile seams
  // don't double-perturb the surface or waste extra fragment texture fetches.
  const useLibraryNormal = !(rest.bumpMap && rest.normalMap === undefined);

  return new THREE.MeshPhysicalMaterial({
    map: texSet.map,
    normalMap: useLibraryNormal ? texSet.normalMap : null,
    normalScale: new THREE.Vector2(ns, ns),
    roughnessMap: texSet.roughnessMap,
    roughness: defs.roughness,
    metalness: defs.metalness,
    ...(defs.clearcoat !== undefined ? { clearcoat: defs.clearcoat } : {}),
    ...(defs.clearcoatRoughness !== undefined
      ? { clearcoatRoughness: defs.clearcoatRoughness }
      : {}),
    ...(defs.sheen !== undefined ? { sheen: defs.sheen } : {}),
    ...(defs.sheenRoughness !== undefined ? { sheenRoughness: defs.sheenRoughness } : {}),
    ...rest,
  });
}

// ============================================================================
// 12 HANDCRAFTED MULTI-PART REALISTIC 3D PROP BUILDERS
// ============================================================================

export function enableShadows(root: THREE.Object3D, cast = true, receive = true): void {
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.castShadow = cast;
      obj.receiveShadow = receive;
    }
  });
}

/**
 * 1. Multi-part tapered tree with splayed roots, forked limbs & layered foliage.
 */
export function createRealisticTree(
  variant: 'park' | 'pine' | 'palm' | 'sakura',
  scale = 1
): THREE.Group {
  const group = new THREE.Group();
  const barkMat = makePbrMaterial('agedOakPlanks', {
    color: variant === 'sakura' ? 0x5c3e35 : variant === 'palm' ? 0xb58963 : 0x744d2e,
    repeatX: 1,
    repeatY: 2,
    roughness: 0.88,
  });

  if (variant === 'pine') {
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.34, 1.85, 8), barkMat);
    trunk.position.y = 0.92;
    group.add(trunk);

    for (let r = 0; r < 4; r++) {
      const a = (r * Math.PI) / 2 + 0.3;
      const root = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.14, 0.52, 6), barkMat);
      root.position.set(Math.cos(a) * 0.24, 0.14, Math.sin(a) * 0.24);
      root.rotation.z = -Math.cos(a) * 0.72;
      root.rotation.x = Math.sin(a) * 0.72;
      group.add(root);
    }

    const needleMat = new THREE.MeshStandardMaterial({ color: 0x1e6b46, roughness: 0.8 });
    const tipFrostMat = new THREE.MeshStandardMaterial({ color: 0x2a8858, roughness: 0.76 });
    const tiers = [
      { y: 1.55, r: 1.28, h: 1.35 },
      { y: 2.28, r: 1.04, h: 1.22 },
      { y: 2.95, r: 0.78, h: 1.08 },
      { y: 3.55, r: 0.52, h: 0.92 },
    ];
    tiers.forEach((t, idx) => {
      const cone = new THREE.Mesh(
        new THREE.ConeGeometry(t.r, t.h, 8),
        idx >= 2 ? tipFrostMat : needleMat
      );
      cone.position.y = t.y;
      cone.rotation.y = idx * 0.42;
      group.add(cone);
    });
  } else if (variant === 'palm') {
    // Segmented curving palm trunk
    const segGeo = new THREE.CylinderGeometry(0.19, 0.23, 0.52, 8);
    let curX = 0;
    let curY = 0.24;
    for (let s = 0; s < 8; s++) {
      const seg = new THREE.Mesh(segGeo, barkMat);
      const t = s / 7;
      const tilt = t * 0.36;
      seg.position.set(curX, curY, 0);
      seg.rotation.z = -tilt;
      seg.scale.setScalar(1 - t * 0.28);
      group.add(seg);
      curX += Math.sin(tilt) * 0.42;
      curY += Math.cos(tilt) * 0.42;
    }

    // Coconuts at crown
    const nutMat = new THREE.MeshStandardMaterial({ color: 0x5c361a, roughness: 0.75 });
    const nutGeo = new THREE.SphereGeometry(0.13, 8, 6);
    for (let c = 0; c < 3; c++) {
      const a = (c * Math.PI * 2) / 3;
      const nut = new THREE.Mesh(nutGeo, nutMat);
      nut.position.set(curX + Math.cos(a) * 0.16, curY - 0.1, Math.sin(a) * 0.16);
      group.add(nut);
    }

    // 7 arched palm fronds
    const frondMat = new THREE.MeshStandardMaterial({ color: 0x3ea84b, roughness: 0.68 });
    for (let f = 0; f < 7; f++) {
      const a = (f / 7) * Math.PI * 2;
      const frondGroup = new THREE.Group();
      frondGroup.position.set(curX, curY, 0);
      frondGroup.rotation.y = a;

      const inner = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.06, 0.34), frondMat);
      inner.position.set(0.45, 0.14, 0);
      inner.rotation.z = 0.26;
      const outer = new THREE.Mesh(new THREE.ConeGeometry(0.24, 1.05, 5), frondMat);
      outer.rotation.z = -Math.PI / 2 - 0.42;
      outer.scale.set(1, 1, 0.35);
      outer.position.set(1.22, -0.02, 0);
      frondGroup.add(inner, outer);
      group.add(frondGroup);
    }
  } else {
    // 'park' or 'sakura' gnarled trunk + splayed roots + branching forks + layered canopy puffs
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.36, 1.7, 9), barkMat);
    trunk.position.y = 0.85;
    group.add(trunk);

    for (let r = 0; r < 4; r++) {
      const a = (r * Math.PI) / 2 + 0.4;
      const root = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.16, 0.62, 6), barkMat);
      root.position.set(Math.cos(a) * 0.28, 0.18, Math.sin(a) * 0.28);
      root.rotation.z = -Math.cos(a) * 0.72;
      root.rotation.x = Math.sin(a) * 0.72;
      group.add(root);
    }

    const branchSpecs: Array<[number, number, number, number]> = [
      [0.32, 1.85, 0.18, -0.52],
      [-0.3, 1.92, -0.2, 0.48],
      [0.05, 1.95, 0.3, 0.18],
    ];
    for (const [bx, by, bz, rz] of branchSpecs) {
      const branch = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.14, 0.95, 7), barkMat);
      branch.position.set(bx, by, bz);
      branch.rotation.z = rz;
      branch.rotation.x = bz * 0.9;
      group.add(branch);
    }

    const foliageColors =
      variant === 'sakura' ? [0xffb3d1, 0xff8ab8, 0xffd6e7] : [0x3ca354, 0x4ec464, 0x2f8c45];
    const puffMats = foliageColors.map(
      (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.78 })
    );
    const puffs: Array<[number, number, number, number]> = [
      [0, 2.72, 0, 0.92],
      [-0.66, 2.38, 0.22, 0.74],
      [0.68, 2.42, -0.18, 0.76],
      [0.14, 2.46, 0.64, 0.7],
      [-0.18, 2.44, -0.62, 0.68],
      [0.12, 3.12, 0.1, 0.64],
    ];
    puffs.forEach(([px, py, pz, pr], idx) => {
      const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(pr, 1), puffMats[idx % puffMats.length]);
      puff.position.set(px, py, pz);
      puff.scale.set(1.12, 0.88, 1.08);
      puff.rotation.set(idx * 0.5, idx * 0.9, 0);
      group.add(puff);
    });
  }

  enableShadows(group, true, true);
  group.scale.setScalar(scale);
  return group;
}

/**
 * 2. Park Bench with wrought-iron scrolled frame, 6 oak slats & brass bolts.
 */
export function createParkBench(): THREE.Group {
  const group = new THREE.Group();
  const ironMat = makePbrMaterial('brushedSciFiCarbon', {
    color: 0x222831,
    roughness: 0.45,
    metalness: 0.72,
  });
  const oakMat = makePbrMaterial('agedOakPlanks', {
    color: 0xb8733d,
    repeatX: 2,
    repeatY: 1,
    roughness: 0.52,
  });
  const brassMat = makePbrMaterial('brushedGoldMetal', { roughness: 0.25, metalness: 0.88 });

  // Wrought-iron legs, armrests, and backrest uprights
  for (const sx of [-0.88, 0.88]) {
    const frontLeg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.44, 0.08), ironMat);
    frontLeg.position.set(sx, 0.22, 0.26);
    const backLeg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.92, 0.08), ironMat);
    backLeg.position.set(sx, 0.46, -0.26);
    backLeg.rotation.x = -0.14;
    const seatRail = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.06, 0.6), ironMat);
    seatRail.position.set(sx, 0.42, 0);
    const armRest = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.055, 0.52), ironMat);
    armRest.position.set(sx, 0.64, 0.04);
    const armPost = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.22, 8), ironMat);
    armPost.position.set(sx, 0.53, 0.24);
    group.add(frontLeg, backLeg, seatRail, armRest, armPost);
  }
  const centerBrace = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.04, 0.05), ironMat);
  centerBrace.position.set(0, 0.28, -0.05);
  group.add(centerBrace);

  // 3 seat oak slats + 3 backrest oak slats + 12 brass bolt heads
  const slatGeo = new THREE.BoxGeometry(2.04, 0.048, 0.15);
  const boltGeo = new THREE.CylinderGeometry(0.018, 0.018, 0.02, 6);

  for (let i = 0; i < 3; i++) {
    const sz = -0.16 + i * 0.175;
    const slat = new THREE.Mesh(slatGeo, oakMat);
    slat.position.set(0, 0.46, sz);
    group.add(slat);
    for (const bx of [-0.88, 0.88]) {
      const bolt = new THREE.Mesh(boltGeo, brassMat);
      bolt.position.set(bx, 0.49, sz);
      group.add(bolt);
    }
  }

  for (let i = 0; i < 3; i++) {
    const by = 0.62 + i * 0.165;
    const bz = -0.25 - i * 0.024;
    const slat = new THREE.Mesh(slatGeo, oakMat);
    slat.position.set(0, by, bz);
    slat.rotation.x = 1.42;
    group.add(slat);
    for (const bx of [-0.88, 0.88]) {
      const bolt = new THREE.Mesh(boltGeo, brassMat);
      bolt.rotation.x = 1.42;
      bolt.position.set(bx, by, bz + 0.028);
      group.add(bolt);
    }
  }

  enableShadows(group, true, true);
  return group;
}

/**
 * 3. Bulging staved oak barrel with 3 riveted iron hoops, recessed lids & optional foam ring.
 */
export function createWoodenBarrel(withWaterFoam = false): THREE.Group {
  const group = new THREE.Group();
  const woodMat = makePbrMaterial('agedOakPlanks', { repeatX: 2, repeatY: 1 });
  const ironMat = makePbrMaterial('rivetedNavalSteel', {
    color: 0x262c34,
    roughness: 0.42,
    metalness: 0.72,
  });

  const profile = [
    new THREE.Vector2(0.001, 0),
    new THREE.Vector2(0.32, 0),
    new THREE.Vector2(0.35, 0.08),
    new THREE.Vector2(0.43, 0.52),
    new THREE.Vector2(0.35, 0.96),
    new THREE.Vector2(0.32, 1.04),
    new THREE.Vector2(0.001, 1.04),
  ];
  const body = new THREE.Mesh(new THREE.LatheGeometry(profile, 18), woodMat);
  group.add(body);

  // Recessed top lid rim
  const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.04, 16), woodMat);
  lid.position.y = 1.03;
  group.add(lid);

  // 3 forged-iron hoops
  const hoopSpecs: Array<[number, number]> = [
    [0.37, 0.16],
    [0.435, 0.52],
    [0.37, 0.88],
  ];
  for (const [hr, hy] of hoopSpecs) {
    const hoop = new THREE.Mesh(new THREE.TorusGeometry(hr, 0.025, 6, 18), ironMat);
    hoop.rotation.x = Math.PI / 2;
    hoop.position.y = hy;
    group.add(hoop);
  }

  // Iron bung plug
  const bung = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.05, 8), ironMat);
  bung.rotation.z = Math.PI / 2;
  bung.position.set(0.43, 0.52, 0);
  group.add(bung);

  enableShadows(group, true, true);

  if (withWaterFoam) {
    const foam = new THREE.Mesh(
      new THREE.RingGeometry(0.41, 0.62, 22),
      new THREE.MeshBasicMaterial({
        color: 0xe6fbff,
        transparent: true,
        opacity: 0.62,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    foam.rotation.x = -Math.PI / 2;
    foam.position.y = 0.28;
    group.add(foam);
  }

  return group;
}

/**
 * 4. Sculpted monumental archway with columns, curved/ornate lintel & hanging lanterns.
 */
export function createSculptedArchway(theme: 'park' | 'candy' | 'palace'): THREE.Group {
  const group = new THREE.Group();

  const pedMat =
    theme === 'candy'
      ? makePbrMaterial('frostedCandyTile', { repeatX: 1, repeatY: 1 })
      : theme === 'palace'
        ? makePbrMaterial('carvedVolcanicBasalt', { color: 0x3f3a40 })
        : makePbrMaterial('cobblestonePark', { repeatX: 1, repeatY: 1 });

  const colMat =
    theme === 'candy'
      ? makePbrMaterial('frostedCandyTile', { color: 0xff8fbd, repeatX: 2, repeatY: 3 })
      : theme === 'palace'
        ? makePbrMaterial('ceramicGlazeBrass', { color: 0xc92a36, metalness: 0.2, roughness: 0.3 })
        : makePbrMaterial('reinforcedConcrete', { color: 0xe6dfd3, repeatX: 1, repeatY: 2 });

  const trimMat =
    theme === 'candy'
      ? makePbrMaterial('brushedGoldMetal', { color: 0xfff0f7, metalness: 0.15, roughness: 0.28 })
      : theme === 'palace'
        ? makePbrMaterial('brushedGoldMetal')
        : makePbrMaterial('brushedSciFiCarbon', { color: 0x262f3b });

  const lanternColor = theme === 'candy' ? 0xff9de2 : theme === 'palace' ? 0xff4b3e : 0xffd166;
  const lanternGlowMat = new THREE.MeshStandardMaterial({
    color: lanternColor,
    emissive: lanternColor,
    emissiveIntensity: 1.15,
    roughness: 0.22,
  });

  // Left & right stepped pedestals + columns + hanging lantern sconces
  for (const side of [-1, 1]) {
    const px = side * 2.55;
    const ped = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.56, 1.05), pedMat);
    ped.position.set(px, 0.28, 0);
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.36, 3.1, 12), colMat);
    col.position.set(px, 2.1, 0);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.24, 0.92), trimMat);
    cap.position.set(px, 3.74, 0);
    group.add(ped, col, cap);

    // Hanging lantern sconce inside the arch
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.08, 0.08), trimMat);
    arm.position.set(px - side * 0.44, 3.25, 0);
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.28, 6), trimMat);
    cord.position.set(px - side * 0.62, 3.08, 0);
    const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), lanternGlowMat);
    lantern.scale.set(1, 1.25, 1);
    lantern.position.set(px - side * 0.62, 2.84, 0);
    group.add(arm, cord, lantern);
  }

  // Crossbeam / curved arch header
  if (theme === 'palace') {
    const shoeMat = makePbrMaterial('rivetedNavalSteel', { color: 0x1b1f28, roughness: 0.42, metalness: 0.72 });
    for (const side of [-1, 1]) {
      const daiwa = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.46, 0.24, 12), shoeMat);
      daiwa.position.set(side * 2.55, 0.68, 0);
      const neckRing = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.34, 0.18, 12), shoeMat);
      neckRing.position.set(side * 2.55, 3.56, 0);
      group.add(daiwa, neckRing);
    }

    // Nuki lower tie-beam with wedged tenon ends + central gakuzuka strut & gilded plaque
    const nukiBeam = new THREE.Mesh(new THREE.BoxGeometry(6.55, 0.32, 0.44), colMat);
    nukiBeam.position.set(0, 3.38, 0);
    const strut = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.85, 0.36), colMat);
    strut.position.set(0, 3.82, 0);
    const plaqueFrame = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.96, 0.44), trimMat);
    plaqueFrame.position.set(0, 3.88, 0);
    const plaqueCore = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.74, 0.48), shoeMat);
    plaqueCore.position.set(0, 3.88, 0);
    const plaqueGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.18, 0), trimMat);
    plaqueGem.position.set(0, 3.88, 0.24);
    group.add(nukiBeam, strut, plaqueFrame, plaqueCore, plaqueGem);

    // Shimaki & curved upturned Kasagi Torii top lintel
    const shimaki = new THREE.Mesh(new THREE.BoxGeometry(6.85, 0.3, 0.68), colMat);
    shimaki.position.set(0, 4.18, 0);
    const kasagiMid = new THREE.Mesh(new THREE.BoxGeometry(6.4, 0.28, 0.98), shoeMat);
    kasagiMid.position.set(0, 4.46, 0);
    const goldRidge = new THREE.Mesh(new THREE.BoxGeometry(6.35, 0.1, 1.04), trimMat);
    goldRidge.position.set(0, 4.62, 0);
    group.add(shimaki, kasagiMid, goldRidge);

    // Upturned curved Torii wing eaves
    for (const side of [-1, 1]) {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.26, 1.02), shoeMat);
      wing.position.set(side * 3.68, 4.6, 0);
      wing.rotation.z = side * 0.22;
      const wingGold = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.09, 1.06), trimMat);
      wingGold.position.set(side * 3.7, 4.75, 0);
      wingGold.rotation.z = side * 0.22;
      group.add(wing, wingGold);
    }

    const crest = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), trimMat);
    crest.position.set(0, 4.92, 0);
    group.add(crest);
  } else if (theme === 'candy') {
    const arch = new THREE.Mesh(
      new THREE.TorusGeometry(2.55, 0.32, 10, 22, Math.PI),
      colMat
    );
    arch.position.set(0, 3.74, 0);
    const medallion = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.24, 16), lanternGlowMat);
    medallion.rotation.x = Math.PI / 2;
    medallion.position.set(0, 6.28, 0);
    group.add(arch, medallion);
  } else {
    const arch = new THREE.Mesh(
      new THREE.TorusGeometry(2.55, 0.34, 10, 20, Math.PI),
      colMat
    );
    arch.position.set(0, 3.74, 0);
    const keystone = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.76, 0.8), trimMat);
    keystone.position.set(0, 6.25, 0);
    group.add(arch, keystone);
  }

  enableShadows(group, true, true);
  return group;
}

/**
 * 5. Stylized cheering stadium spectator with knit jersey, face, beanie & raised arms.
 */
export function createCheeringSpectator(shirtHex: number, hatHex?: number): THREE.Group {
  const group = new THREE.Group();
  const shirtMat = makePbrMaterial('knitWoolFabric', { color: shirtHex });
  const stripeMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.78 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xffe0c4, roughness: 0.72 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: 0x2a3240, roughness: 0.8 });
  const hatMat = makePbrMaterial('knitWoolFabric', { color: hatHex ?? shirtHex });
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x181c22, roughness: 0.12 });

  // Legs
  const legGeo = new THREE.CylinderGeometry(0.08, 0.09, 0.3, 8);
  for (const sx of [-0.11, 0.11]) {
    const leg = new THREE.Mesh(legGeo, pantsMat);
    leg.position.set(sx, 0.15, 0);
    group.add(leg);
  }

  // Plump torso + jersey stripe
  const torso = new THREE.Mesh(new THREE.SphereGeometry(0.26, 12, 10), shirtMat);
  torso.scale.set(1, 1.15, 0.88);
  torso.position.y = 0.5;
  const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.255, 0.255, 0.11, 12), stripeMat);
  stripe.scale.set(1, 1, 0.89);
  stripe.position.y = 0.52;
  group.add(torso, stripe);

  // Head + eyes + beanie cap
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.21, 12, 10), skinMat);
  head.position.y = 0.88;
  group.add(head);

  for (const sx of [-0.075, 0.075]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.032, 6, 6), eyeMat);
    eye.position.set(sx, 0.9, 0.18);
    group.add(eye);
  }

  const beanie = new THREE.Mesh(
    new THREE.SphereGeometry(0.22, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55),
    hatMat
  );
  beanie.position.y = 0.91;
  const pom = new THREE.Mesh(new THREE.SphereGeometry(0.065, 8, 6), stripeMat);
  pom.position.y = 1.15;
  group.add(beanie, pom);

  // Raised waving arms
  const armGeo = new THREE.CapsuleGeometry(0.065, 0.22, 4, 8);
  for (const side of [-1, 1]) {
    const arm = new THREE.Mesh(armGeo, shirtMat);
    arm.position.set(side * 0.29, 0.72, 0.06);
    arm.rotation.z = side * -0.45;
    arm.rotation.x = -0.35;
    group.add(arm);
  }

  enableShadows(group, true, true);
  return group;
}

/**
 * 6. Detailed Jump Pad with bolted octagonal housing, helical spring, cushioned pad & emitter ring.
 */
export function createDetailedJumpPad(): {
  group: THREE.Group;
  springMesh: THREE.Mesh;
  capMesh: THREE.Mesh;
  ringMesh: THREE.Mesh;
  glowMat: THREE.MeshStandardMaterial;
} {
  const group = new THREE.Group();
  const steelMat = makePbrMaterial('rivetedNavalSteel', {
    color: 0x26313f,
    roughness: 0.44,
    metalness: 0.65,
  });
  const brassMat = makePbrMaterial('brushedGoldMetal');
  const glowMat = new THREE.MeshStandardMaterial({
    color: 0x3ef5d8,
    emissive: 0x16d6b5,
    emissiveIntensity: 1.2,
    roughness: 0.22,
  });
  const padMat = makePbrMaterial('stitchedLeather', {
    color: 0x1fb8a6,
    roughness: 0.4,
    clearcoat: 0.35,
  });

  // Bolted octagonal steel base
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.76, 0.86, 0.1, 8), steelMat);
  base.position.y = 0.05;
  group.add(base);

  const boltGeo = new THREE.CylinderGeometry(0.032, 0.032, 0.03, 6);
  for (let b = 0; b < 8; b++) {
    const a = (b * Math.PI) / 4 + Math.PI / 8;
    const bolt = new THREE.Mesh(boltGeo, brassMat);
    bolt.position.set(Math.cos(a) * 0.68, 0.105, Math.sin(a) * 0.68);
    group.add(bolt);
  }

  // Glowing cyan emitter ring collar around housing
  const ringMesh = new THREE.Mesh(new THREE.TorusGeometry(0.58, 0.042, 8, 24), glowMat);
  ringMesh.rotation.x = Math.PI / 2;
  ringMesh.position.y = 0.1;
  group.add(ringMesh);

  // Coiled helical spring + 4 telescoping guide damper rods
  const coilPts: THREE.Vector3[] = [];
  const turns = 3.5;
  const steps = 42;
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const theta = u * turns * Math.PI * 2;
    coilPts.push(new THREE.Vector3(Math.cos(theta) * 0.4, -0.07 + u * 0.14, Math.sin(theta) * 0.4));
  }
  const springCurve = new THREE.CatmullRomCurve3(coilPts);
  const springMesh = new THREE.Mesh(new THREE.TubeGeometry(springCurve, 36, 0.038, 6, false), brassMat);
  springMesh.position.y = 0.13;
  group.add(springMesh);

  const pistonSleeveGeo = new THREE.CylinderGeometry(0.042, 0.05, 0.12, 8);
  const lugGeo = new THREE.BoxGeometry(0.14, 0.07, 0.08);
  for (let k = 0; k < 4; k++) {
    const a = (k * Math.PI) / 2 + Math.PI / 4;
    const sleeve = new THREE.Mesh(pistonSleeveGeo, steelMat);
    sleeve.position.set(Math.cos(a) * 0.52, 0.12, Math.sin(a) * 0.52);
    const lug = new THREE.Mesh(lugGeo, brassMat);
    lug.position.set(Math.cos(a) * 0.8, 0.055, Math.sin(a) * 0.8);
    lug.rotation.y = -a;
    group.add(sleeve, lug);
  }

  // Cushioned launch pad cap + concentric inner boost target emblem
  const capMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.72, 0.09, 16), padMat);
  capMesh.position.y = 0.21;
  const capRim = new THREE.Mesh(new THREE.TorusGeometry(0.66, 0.04, 8, 20), glowMat);
  capRim.rotation.x = Math.PI / 2;
  capRim.position.y = 0.025;
  const innerBullseye = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.024, 6, 18), glowMat);
  innerBullseye.rotation.x = Math.PI / 2;
  innerBullseye.position.y = 0.042;
  const centerPip = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.02, 10), brassMat);
  centerPip.position.y = 0.044;
  capMesh.add(capRim, innerBullseye, centerPip);
  group.add(capMesh);

  enableShadows(group, true, true);
  return { group, springMesh, capMesh, ringMesh, glowMat };
}

/**
 * 7. Detailed Hazard Button with riveted pedestal, safety guard ring & glossy ruby dome.
 */
export function createDetailedHazardButton(): {
  group: THREE.Group;
  capMesh: THREE.Mesh;
  ringMesh: THREE.Mesh;
  glowMat: THREE.MeshStandardMaterial;
} {
  const group = new THREE.Group();
  const steelMat = makePbrMaterial('rivetedNavalSteel', { color: 0x242c38, metalness: 0.68 });
  const cautionMat = makePbrMaterial('brushedGoldMetal', { color: 0xffca3a, metalness: 0.25 });
  const glowMat = new THREE.MeshStandardMaterial({
    color: 0xff3b5c,
    emissive: 0xff1e42,
    emissiveIntensity: 1.25,
    roughness: 0.18,
  });

  const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.62, 0.26, 8), steelMat);
  ped.position.y = 0.13;
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.5, 0.06, 8), cautionMat);
  collar.position.y = 0.26;

  // Riveted base flange bolts & side protective shroud ears
  const boltGeo = new THREE.CylinderGeometry(0.026, 0.026, 0.03, 6);
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4 + Math.PI / 8;
    const bolt = new THREE.Mesh(boltGeo, cautionMat);
    bolt.position.set(Math.cos(a) * 0.53, 0.14, Math.sin(a) * 0.53);
    group.add(bolt);
  }
  for (const sx of [-1, 1]) {
    const guardEar = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.16, 0.34), cautionMat);
    guardEar.position.set(sx * 0.44, 0.31, 0);
    group.add(guardEar);
  }

  // Hinged safety guard ring
  const ringMesh = new THREE.Mesh(new THREE.TorusGeometry(0.39, 0.045, 8, 20), cautionMat);
  ringMesh.rotation.x = Math.PI / 2;
  ringMesh.position.y = 0.29;

  const hinge = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.09, 0.12), steelMat);
  hinge.position.set(0, 0.29, -0.4);

  const capMesh = new THREE.Mesh(new THREE.SphereGeometry(0.32, 16, 12), glowMat);
  capMesh.scale.set(1, 0.56, 1);
  capMesh.position.y = 0.31;

  group.add(ped, collar, ringMesh, hinge, capMesh);
  enableShadows(group, true, true);
  return { group, capMesh, ringMesh, glowMat };
}

/**
 * 8. Lathe-turned Naval Deck Cannon on oak wheeled carriage + stacked cannonballs (+Z aim).
 */
export function createDetailedDeckCannon(): {
  group: THREE.Group;
  barrelMesh: THREE.Mesh;
  sparkMesh: THREE.Mesh;
} {
  const group = new THREE.Group();
  const oakMat = makePbrMaterial('agedOakPlanks', { color: 0x7b4824 });
  const ironMat = makePbrMaterial('rivetedNavalSteel', {
    color: 0x202630,
    roughness: 0.36,
    metalness: 0.78,
  });
  const brassMat = makePbrMaterial('brushedGoldMetal');

  const ropeMat = makePbrMaterial('stitchedLeather', { color: 0xd4b27c, roughness: 0.88, metalness: 0 });

  // Handcrafted stepped naval oak cheek-plank carriage + wooden axletrees
  const bedPlank = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.1, 1.02), oakMat);
  bedPlank.position.set(0, 0.2, -0.02);
  group.add(bedPlank);

  for (const sx of [-0.31, 0.31]) {
    const cheekLower = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.2, 1.04), oakMat);
    cheekLower.position.set(sx, 0.28, -0.02);
    const cheekMid = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.16, 0.76), oakMat);
    cheekMid.position.set(sx, 0.42, 0.06);
    const cheekFront = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, 0.44), oakMat);
    cheekFront.position.set(sx, 0.52, 0.18);
    // Brass trunnion cap-square clamping the barrel
    const capSquare = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.024, 6, 12, Math.PI), brassMat);
    capSquare.rotation.y = Math.PI / 2;
    capSquare.position.set(sx, 0.55, 0.16);
    group.add(cheekLower, cheekMid, cheekFront, capSquare);
  }

  // Iron tie-bolts & axletrees with brass linchpins
  for (const sz of [-0.34, 0.34]) {
    const axle = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.11, 0.12), oakMat);
    axle.position.set(0, 0.22, sz);
    const tieBolt = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.82, 6), ironMat);
    tieBolt.rotation.z = Math.PI / 2;
    tieBolt.position.set(0, 0.34, sz * 0.85);
    group.add(axle, tieBolt);
  }

  // 4 spoked iron-rimmed truck wheels + linchpins
  const wheelRimGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.1, 14);
  const wheelWoodGeo = new THREE.CylinderGeometry(0.18, 0.18, 0.105, 12);
  const wheelHubGeo = new THREE.CylinderGeometry(0.095, 0.095, 0.13, 10);
  for (const sx of [-0.43, 0.43]) {
    for (const sz of [-0.34, 0.34]) {
      const rim = new THREE.Mesh(wheelRimGeo, ironMat);
      rim.rotation.z = Math.PI / 2;
      rim.position.set(sx, 0.22, sz);
      const disc = new THREE.Mesh(wheelWoodGeo, oakMat);
      disc.rotation.z = Math.PI / 2;
      disc.position.set(sx, 0.22, sz);
      const hub = new THREE.Mesh(wheelHubGeo, brassMat);
      hub.rotation.z = Math.PI / 2;
      hub.position.set(sx, 0.22, sz);
      group.add(rim, disc, hub);
    }
  }

  // Elevation quoin wedge under breech + coiled breech hawser rope + mounted rammer staff
  const quoin = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.12, 0.32), oakMat);
  quoin.position.set(0, 0.3, -0.32);
  quoin.rotation.x = 0.18;
  const breechRope = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.036, 6, 14), ropeMat);
  breechRope.rotation.x = Math.PI / 2;
  breechRope.position.set(0, 0.14, -0.52);
  const rammerShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 1.12, 6), oakMat);
  rammerShaft.rotation.x = Math.PI / 2;
  rammerShaft.position.set(0.41, 0.38, 0.04);
  const spongeHead = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.18, 8), ropeMat);
  spongeHead.rotation.x = Math.PI / 2;
  spongeHead.position.set(0.41, 0.38, 0.56);
  group.add(quoin, breechRope, rammerShaft, spongeHead);

  // Lathe-turned tapered barrel oriented along +Z
  const barrelProfile = [
    new THREE.Vector2(0.001, -0.74),
    new THREE.Vector2(0.13, -0.74),
    new THREE.Vector2(0.09, -0.66),
    new THREE.Vector2(0.32, -0.58),
    new THREE.Vector2(0.27, 0.05),
    new THREE.Vector2(0.21, 0.62),
    new THREE.Vector2(0.245, 0.68),
    new THREE.Vector2(0.2, 0.7),
    new THREE.Vector2(0.13, 0.64),
    new THREE.Vector2(0.001, 0.56),
  ];
  const barrelGeo = new THREE.LatheGeometry(barrelProfile, 18);
  barrelGeo.rotateX(Math.PI / 2); // muzzle now faces +Z!
  const barrelMesh = new THREE.Mesh(barrelGeo, ironMat);
  barrelMesh.position.set(0, 0.54, 0.16);

  // Brass reinforcing rings & trunnions attached to barrelMesh so recoil moves everything cleanly
  for (const bz of [-0.35, 0.12, 0.67]) {
    const rad = bz < 0 ? 0.3 : bz < 0.4 ? 0.265 : 0.24;
    const band = new THREE.Mesh(new THREE.TorusGeometry(rad, 0.028, 6, 16), brassMat);
    band.position.z = bz;
    barrelMesh.add(band);
  }
  const trunnion = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.76, 10), brassMat);
  trunnion.rotation.z = Math.PI / 2;
  barrelMesh.add(trunnion);
  group.add(barrelMesh);

  // Brass touchhole boss & spark
  const touchhole = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.06, 0.06, 8), brassMat);
  touchhole.position.set(0, 0.81, -0.32);
  group.add(touchhole);

  const sparkMesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.11, 8, 6),
    new THREE.MeshBasicMaterial({ color: 0xffd166 })
  );
  sparkMesh.position.set(0, 0.88, -0.32);
  group.add(sparkMesh);

  // Stacked pyramid of 4 iron cannonballs beside carriage
  const ballGeo = new THREE.SphereGeometry(0.115, 10, 8);
  const ballOffsets: Array<[number, number, number]> = [
    [-0.68, 0.115, -0.18],
    [-0.9, 0.115, -0.18],
    [-0.79, 0.115, -0.36],
    [-0.79, 0.28, -0.24],
  ];
  for (const [bx, by, bz] of ballOffsets) {
    const b = new THREE.Mesh(ballGeo, ironMat);
    b.position.set(bx, by, bz);
    group.add(b);
  }

  enableShadows(group, true, true);
  sparkMesh.castShadow = false;
  return { group, barrelMesh, sparkMesh };
}

/**
 * 9. Detailed Sci-Fi Electromagnetic Anchor Pillar with copper coils & spinning lock ring.
 */
export function createDetailedAnchorPillar(): {
  group: THREE.Group;
  ringMesh: THREE.Mesh;
  glowMat: THREE.MeshStandardMaterial;
} {
  const group = new THREE.Group();
  const steelMat = makePbrMaterial('brushedSciFiCarbon', { metalness: 0.65, roughness: 0.36 });
  const copperMat = makePbrMaterial('ceramicGlazeBrass', { color: 0xd9863c, metalness: 0.82 });
  const glowMat = new THREE.MeshStandardMaterial({
    color: 0x52f2ff,
    emissive: 0x14d8e8,
    emissiveIntensity: 1.0,
    roughness: 0.2,
  });

  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.82, 0.18, 8), steelMat);
  plinth.position.y = 0.09;
  const column = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.4, 1.84, 12), steelMat);
  column.position.y = 1.0;
  group.add(plinth, column);

  // 4 bolted base anchor claws & vertical recessed plasma conduits (strictly within r <= 0.40 above base)
  const clawGeo = new THREE.BoxGeometry(0.16, 0.14, 0.24);
  const conduitGeo = new THREE.CylinderGeometry(0.026, 0.026, 1.56, 6);
  for (let k = 0; k < 4; k++) {
    const a = (k * Math.PI) / 2 + Math.PI / 4;
    const claw = new THREE.Mesh(clawGeo, copperMat);
    claw.position.set(Math.cos(a) * 0.66, 0.12, Math.sin(a) * 0.66);
    claw.rotation.y = -a;
    const conduit = new THREE.Mesh(conduitGeo, glowMat);
    conduit.position.set(Math.cos(a) * 0.35, 1.02, Math.sin(a) * 0.35);
    group.add(claw, conduit);
  }

  // 3 copper electromagnetic coil wraps
  for (const cy of [0.46, 1.24, 1.54]) {
    const coil = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.055, 8, 16), copperMat);
    coil.rotation.x = Math.PI / 2;
    coil.position.y = cy;
    group.add(coil);
  }

  // Spinning magnetic lock grip ring + 4 grip lugs
  const ringMesh = new THREE.Mesh(new THREE.TorusGeometry(0.48, 0.072, 10, 22), glowMat);
  ringMesh.rotation.x = Math.PI / 2;
  ringMesh.position.y = 0.82;
  for (let k = 0; k < 4; k++) {
    const a = (k * Math.PI) / 2;
    const lug = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.12), steelMat);
    lug.position.set(Math.cos(a) * 0.48, Math.sin(a) * 0.48, 0);
    ringMesh.add(lug);
  }
  group.add(ringMesh);

  const topCap = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.34, 0.16, 8), steelMat);
  topCap.position.y = 1.98;
  const beacon = new THREE.Mesh(new THREE.OctahedronGeometry(0.24, 1), glowMat);
  beacon.position.y = 2.26;
  group.add(topCap, beacon);

  enableShadows(group, true, true);
  return { group, ringMesh, glowMat };
}

/**
 * 10. Realistic padded rotating Sweeper Bar centered at origin spanning [-halfLen, +halfLen] on X.
 */
export function createRealisticSweeperBar(halfLen: number, accentHex: number): THREE.Group {
  const group = new THREE.Group();
  const steelMat = makePbrMaterial('rivetedNavalSteel', { color: 0x26313e, metalness: 0.7 });
  const padMat = makePbrMaterial('stitchedLeather', {
    color: accentHex,
    roughness: 0.45,
    clearcoat: 0.3,
  });
  const goldMat = makePbrMaterial('brushedGoldMetal');

  // Central bolted hydraulic hub
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.58, 0.62, 14), steelMat);
  const hubCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.56, 0.12, 14), goldMat);
  hubCollar.position.y = 0.24;
  group.add(hub, hubCollar);

  // Padded roller bar along X
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, halfLen * 2, 14), padMat);
  bar.rotation.z = Math.PI / 2;
  group.add(bar);

  // Ribbed cushion rings & reinforced end caps
  const ribGeo = new THREE.TorusGeometry(0.31, 0.045, 6, 16);
  const ribCount = Math.max(2, Math.floor(halfLen / 1.2));
  for (let i = 1; i <= ribCount; i++) {
    const rx = (i / (ribCount + 1)) * (halfLen - 0.35);
    for (const side of [-1, 1]) {
      const rib = new THREE.Mesh(ribGeo, goldMat);
      rib.rotation.y = Math.PI / 2;
      rib.position.x = side * rx;
      group.add(rib);
    }
  }

  for (const side of [-1, 1]) {
    const endCap = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 10), steelMat);
    endCap.scale.set(0.85, 1, 1);
    endCap.position.x = side * halfLen;
    group.add(endCap);
  }

  enableShadows(group, true, true);
  return group;
}

/**
 * 11. Overhead Pendulum Hammer pivoted at (0,0,0), arm downward along -Y to (0, -armLen, 0).
 */
export function createRealisticPendulumHammer(armLen: number, headHex: number): THREE.Group {
  const group = new THREE.Group();
  const steelMat = makePbrMaterial('rivetedNavalSteel', { color: 0x2b333e, metalness: 0.72 });
  const headMat = makePbrMaterial('rivetedNavalSteel', { color: headHex, metalness: 0.42 });
  const goldMat = makePbrMaterial('brushedGoldMetal');

  // Overhead truss swivel bracket
  const swivel = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.48, 12), steelMat);
  swivel.rotation.x = Math.PI / 2;
  const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.64, 10), goldMat);
  pin.rotation.x = Math.PI / 2;
  group.add(swivel, pin);

  // Linked steel arm rod extending downward
  const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.15, armLen, 10), steelMat);
  arm.position.y = -armLen * 0.5;
  group.add(arm);

  const flange = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.14, 10), goldMat);
  flange.position.y = -armLen * 0.55;
  group.add(flange);

  // Beveled octagonal sledgehammer head oriented along Z
  const head = new THREE.Mesh(new THREE.CylinderGeometry(0.76, 0.76, 1.88, 8), headMat);
  head.rotation.x = Math.PI / 2;
  head.position.y = -armLen;
  group.add(head);

  // Metallic end strike plates & central caution ring
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.79, 0.79, 0.36, 8), goldMat);
  band.rotation.x = Math.PI / 2;
  band.position.y = -armLen;
  group.add(band);

  for (const sz of [-0.94, 0.94]) {
    const face = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.74, 0.1, 8), steelMat);
    face.rotation.x = Math.PI / 2;
    face.position.set(0, -armLen, sz);
    group.add(face);
  }

  enableShadows(group, true, true);
  return group;
}

/**
 * 12. Multi-layered Diorama Terrain Block with top strictly at +wy/2 matching bounding wx*wy*wz.
 */
export function createRealisticTerrainBlock(
  wx: number,
  wy: number,
  wz: number,
  style: 'grass' | 'sand' | 'snow' | 'stone' | 'ice' | 'metal' | 'wood' | 'candy'
): THREE.Group {
  const group = new THREE.Group();
  const rx = Math.max(1, Math.round(wx / 4));
  const rz = Math.max(1, Math.round(wz / 4));

  const styleMap: Record<
    typeof style,
    {
      topKey: PbrMaterialKey;
      topColor: number;
      skirtKey: PbrMaterialKey;
      skirtColor: number;
      accentColor: number;
    }
  > = {
    grass: {
      topKey: 'cobblestonePark',
      topColor: 0x62cf5e,
      skirtKey: 'carvedVolcanicBasalt',
      skirtColor: 0x6b4b32,
      accentColor: 0x4ca84a,
    },
    sand: {
      topKey: 'weatheredCanvasSail',
      topColor: 0xf4d694,
      skirtKey: 'cobblestonePark',
      skirtColor: 0xb98d52,
      accentColor: 0xe2bc6c,
    },
    snow: {
      topKey: 'glacialIceCrystal',
      topColor: 0xf2fbff,
      skirtKey: 'glacialIceCrystal',
      skirtColor: 0x4bbef0,
      accentColor: 0xbbeaff,
    },
    stone: {
      topKey: 'cobblestonePark',
      topColor: 0xa29d94,
      skirtKey: 'reinforcedConcrete',
      skirtColor: 0x6a6e74,
      accentColor: 0x5c8c4a,
    },
    ice: {
      topKey: 'glacialIceCrystal',
      topColor: 0xc2f0ff,
      skirtKey: 'glacialIceCrystal',
      skirtColor: 0x268ebf,
      accentColor: 0x66dcff,
    },
    metal: {
      topKey: 'rivetedNavalSteel',
      topColor: 0x58728c,
      skirtKey: 'brushedSciFiCarbon',
      skirtColor: 0x26313d,
      accentColor: 0xf5b82e,
    },
    wood: {
      topKey: 'agedOakPlanks',
      topColor: 0xb87642,
      skirtKey: 'agedOakPlanks',
      skirtColor: 0x6e4122,
      accentColor: 0x353c46,
    },
    candy: {
      topKey: 'frostedCandyTile',
      topColor: 0xffeef6,
      skirtKey: 'frostedCandyTile',
      skirtColor: 0xff8fbe,
      accentColor: 0x9ef0d8,
    },
  };

  const spec = styleMap[style];
  const topMat = makePbrMaterial(spec.topKey, {
    color: spec.topColor,
    repeatX: rx,
    repeatY: rz,
  });
  const skirtMat = makePbrMaterial(spec.skirtKey, {
    color: spec.skirtColor,
    repeatX: rx,
    repeatY: 1,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: spec.accentColor,
    roughness: style === 'metal' ? 0.35 : 0.72,
    metalness: style === 'metal' ? 0.65 : 0.05,
  });

  // Top cap flush at y = +wy / 2
  const capH = Math.max(0.08, wy * 0.22);
  const capMesh = new THREE.Mesh(new THREE.BoxGeometry(wx, capH, wz), topMat);
  capMesh.position.y = wy * 0.5 - capH * 0.5;
  group.add(capMesh);

  // Overhanging bevel lip strictly below +wy / 2 (no walkable footprint expansion)
  const lipH = Math.max(0.05, wy * 0.09);
  const lipMesh = new THREE.Mesh(
    new THREE.BoxGeometry(wx + 0.08, lipH, wz + 0.08),
    accentMat
  );
  lipMesh.position.y = wy * 0.5 - capH - lipH * 0.35;
  group.add(lipMesh);

  // Lower bedrock / hull skirt reaching -wy / 2
  const skirtH = Math.max(0.1, wy - capH);
  const skirtMesh = new THREE.Mesh(
    new THREE.BoxGeometry(Math.max(0.1, wx - 0.12), skirtH, Math.max(0.1, wz - 0.12)),
    skirtMat
  );
  skirtMesh.position.y = -wy * 0.5 + skirtH * 0.5;
  group.add(skirtMesh);

  // Corner trim details tucked along side skirt (strictly below top surface)
  const cornerW = Math.min(0.28, wx * 0.12);
  const cornerD = Math.min(0.28, wz * 0.12);
  const cornerGeo = new THREE.BoxGeometry(cornerW, skirtH * 0.85, cornerD);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const corner = new THREE.Mesh(cornerGeo, accentMat);
      corner.position.set(
        sx * (wx * 0.5 - cornerW * 0.55),
        -wy * 0.5 + skirtH * 0.44,
        sz * (wz * 0.5 - cornerD * 0.55)
      );
      group.add(corner);
    }
  }

  enableShadows(group, true, true);
  return group;
}
