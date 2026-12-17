/**
 * Self-contained zero-dependency ISO/IEC 18004 Byte-mode ECC-L Reed-Solomon QR encoder
 * supporting Versions 1-8 (up to 192 UTF-8 bytes) with canvas rendering.
 */

interface VersionSpec {
  version: number;
  size: number;
  totalCodewords: number;
  dataCodewords: number;
  ecPerBlock: number;
  blocks: number;
  alignmentCoords: number[];
}

const VERSION_SPECS: VersionSpec[] = [
  { version: 1, size: 21, totalCodewords: 26, dataCodewords: 19, ecPerBlock: 7, blocks: 1, alignmentCoords: [] },
  { version: 2, size: 25, totalCodewords: 44, dataCodewords: 34, ecPerBlock: 10, blocks: 1, alignmentCoords: [6, 18] },
  { version: 3, size: 29, totalCodewords: 70, dataCodewords: 55, ecPerBlock: 15, blocks: 1, alignmentCoords: [6, 22] },
  { version: 4, size: 33, totalCodewords: 100, dataCodewords: 80, ecPerBlock: 20, blocks: 1, alignmentCoords: [6, 26] },
  { version: 5, size: 37, totalCodewords: 134, dataCodewords: 108, ecPerBlock: 26, blocks: 1, alignmentCoords: [6, 30] },
  { version: 6, size: 41, totalCodewords: 172, dataCodewords: 136, ecPerBlock: 18, blocks: 2, alignmentCoords: [6, 34] },
  { version: 7, size: 45, totalCodewords: 196, dataCodewords: 156, ecPerBlock: 20, blocks: 2, alignmentCoords: [6, 22, 38] },
  { version: 8, size: 49, totalCodewords: 242, dataCodewords: 194, ecPerBlock: 24, blocks: 2, alignmentCoords: [6, 24, 42] },
];

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);

(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_EXP[i + 255] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x >= 256) x ^= 0x11d;
  }
})();

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function buildRsGenerator(ecCount: number): Uint8Array {
  let poly = new Uint8Array([1]);
  for (let i = 0; i < ecCount; i++) {
    const next = new Uint8Array(poly.length + 1);
    const root = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], root);
    }
    poly = next;
  }
  return poly;
}

function computeRsEc(data: Uint8Array, ecCount: number): Uint8Array {
  const gen = buildRsGenerator(ecCount);
  const msg = new Uint8Array(data.length + ecCount);
  msg.set(data, 0);
  for (let i = 0; i < data.length; i++) {
    const coef = msg[i];
    if (coef !== 0) {
      for (let j = 0; j < gen.length; j++) {
        msg[i + j] ^= gfMul(gen[j], coef);
      }
    }
  }
  return msg.slice(data.length);
}

function pushBits(bits: number[], value: number, count: number): void {
  for (let i = count - 1; i >= 0; i--) {
    bits.push((value >>> i) & 1);
  }
}

function encodeDataCodewords(bytes: Uint8Array, spec: VersionSpec): Uint8Array {
  const bits: number[] = [];
  // Mode 0100 (Byte), 8-bit character count (valid for versions 1-9)
  pushBits(bits, 0b0100, 4);
  pushBits(bits, bytes.length, 8);
  for (let i = 0; i < bytes.length; i++) {
    pushBits(bits, bytes[i], 8);
  }

  const maxBits = spec.dataCodewords * 8;
  const termLen = Math.min(4, maxBits - bits.length);
  for (let i = 0; i < termLen; i++) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);

  const out = new Uint8Array(spec.dataCodewords);
  let idx = 0;
  for (let i = 0; i < bits.length; i += 8) {
    let byte = 0;
    for (let b = 0; b < 8; b++) {
      byte = (byte << 1) | bits[i + b];
    }
    out[idx++] = byte;
  }

  let padToggle = 0;
  while (idx < spec.dataCodewords) {
    out[idx++] = padToggle === 0 ? 0xec : 0x11;
    padToggle ^= 1;
  }
  return out;
}

function interleaveCodewords(data: Uint8Array, spec: VersionSpec): number[] {
  const blockSize = Math.floor(spec.dataCodewords / spec.blocks);
  const dataBlocks: Uint8Array[] = [];
  const ecBlocks: Uint8Array[] = [];
  for (let b = 0; b < spec.blocks; b++) {
    const slice = data.slice(b * blockSize, (b + 1) * blockSize);
    dataBlocks.push(slice);
    ecBlocks.push(computeRsEc(slice, spec.ecPerBlock));
  }

  const stream: number[] = [];
  for (let i = 0; i < blockSize; i++) {
    for (let b = 0; b < spec.blocks; b++) {
      stream.push(dataBlocks[b][i]);
    }
  }
  for (let i = 0; i < spec.ecPerBlock; i++) {
    for (let b = 0; b < spec.blocks; b++) {
      stream.push(ecBlocks[b][i]);
    }
  }
  return stream;
}

function bchRemainder(val: number, poly: number, polyDegree: number): number {
  let rem = val;
  for (let bit = 17; bit >= polyDegree; bit--) {
    if ((rem >>> bit) & 1) {
      rem ^= poly << (bit - polyDegree);
    }
  }
  return rem;
}

function formatBitsEccL(mask: number): number {
  const data = (0b01 << 3) | mask;
  const rem = bchRemainder(data << 10, 0x537, 10);
  return ((data << 10) | rem) ^ 0x5412;
}

function versionBits(version: number): number {
  const rem = bchRemainder(version << 12, 0x1f25, 12);
  return (version << 12) | rem;
}

function createEmptyGrid(size: number): { modules: boolean[][]; isFunction: boolean[][] } {
  const modules: boolean[][] = [];
  const isFunction: boolean[][] = [];
  for (let r = 0; r < size; r++) {
    modules.push(new Array<boolean>(size).fill(false));
    isFunction.push(new Array<boolean>(size).fill(false));
  }
  return { modules, isFunction };
}

function setFunctionModule(
  modules: boolean[][],
  isFunction: boolean[][],
  r: number,
  c: number,
  dark: boolean,
): void {
  if (r < 0 || c < 0 || r >= modules.length || c >= modules.length) return;
  modules[r][c] = dark;
  isFunction[r][c] = true;
}

function drawFinderPattern(
  modules: boolean[][],
  isFunction: boolean[][],
  top: number,
  left: number,
): void {
  for (let dr = -1; dr <= 7; dr++) {
    for (let dc = -1; dc <= 7; dc++) {
      const r = top + dr;
      const c = left + dc;
      if (r < 0 || c < 0 || r >= modules.length || c >= modules.length) continue;
      const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
      const onRing = dr === 0 || dr === 6 || dc === 0 || dc === 6;
      const inCenter = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
      setFunctionModule(modules, isFunction, r, c, inOuter && (onRing || inCenter));
    }
  }
}

function drawAlignmentPattern(
  modules: boolean[][],
  isFunction: boolean[][],
  centerR: number,
  centerC: number,
): void {
  for (let dr = -2; dr <= 2; dr++) {
    for (let dc = -2; dc <= 2; dc++) {
      const dist = Math.max(Math.abs(dr), Math.abs(dc));
      setFunctionModule(modules, isFunction, centerR + dr, centerC + dc, dist !== 1);
    }
  }
}

function placeFunctionPatterns(
  modules: boolean[][],
  isFunction: boolean[][],
  spec: VersionSpec,
): void {
  const size = spec.size;
  drawFinderPattern(modules, isFunction, 0, 0);
  drawFinderPattern(modules, isFunction, 0, size - 7);
  drawFinderPattern(modules, isFunction, size - 7, 0);

  for (let i = 8; i < size - 8; i++) {
    const dark = i % 2 === 0;
    setFunctionModule(modules, isFunction, 6, i, dark);
    setFunctionModule(modules, isFunction, i, 6, dark);
  }

  // Dark module
  setFunctionModule(modules, isFunction, size - 8, 8, true);

  // Alignment patterns
  const coords = spec.alignmentCoords;
  for (let i = 0; i < coords.length; i++) {
    for (let j = 0; j < coords.length; j++) {
      if (
        (i === 0 && j === 0) ||
        (i === 0 && j === coords.length - 1) ||
        (i === coords.length - 1 && j === 0)
      ) {
        continue;
      }
      drawAlignmentPattern(modules, isFunction, coords[i], coords[j]);
    }
  }

  // Reserve format info modules (values set per mask later)
  for (let i = 0; i <= 8; i++) {
    if (i !== 6) {
      setFunctionModule(modules, isFunction, 8, i, false);
      setFunctionModule(modules, isFunction, i, 8, false);
    }
  }
  for (let i = 0; i < 8; i++) {
    setFunctionModule(modules, isFunction, 8, size - 1 - i, false);
    if (i < 7) {
      setFunctionModule(modules, isFunction, size - 1 - i, 8, false);
    }
  }

  // Version info for Versions 7+
  if (spec.version >= 7) {
    const verBits = versionBits(spec.version);
    for (let i = 0; i < 18; i++) {
      const dark = ((verBits >>> i) & 1) === 1;
      const a = Math.floor(i / 3);
      const b = size - 11 + (i % 3);
      setFunctionModule(modules, isFunction, a, b, dark);
      setFunctionModule(modules, isFunction, b, a, dark);
    }
  }
}

function writeFormatInfo(
  modules: boolean[][],
  isFunction: boolean[][],
  size: number,
  mask: number,
): void {
  const fmt = formatBitsEccL(mask);
  for (let i = 0; i < 15; i++) {
    const dark = ((fmt >>> i) & 1) === 1;
    // Copy 1 around top-left finder
    if (i < 6) {
      setFunctionModule(modules, isFunction, i, 8, dark);
    } else if (i < 8) {
      setFunctionModule(modules, isFunction, i + 1, 8, dark);
    } else {
      setFunctionModule(modules, isFunction, 8, 14 - i, dark);
    }

    // Copy 2 across top-right & bottom-left
    if (i < 8) {
      setFunctionModule(modules, isFunction, 8, size - 1 - i, dark);
    } else {
      setFunctionModule(modules, isFunction, size - 15 + i, 8, dark);
    }
  }
}

function shouldInvertMask(mask: number, r: number, c: number): boolean {
  switch (mask) {
    case 0:
      return (r + c) % 2 === 0;
    case 1:
      return r % 2 === 0;
    case 2:
      return c % 3 === 0;
    case 3:
      return (r + c) % 3 === 0;
    case 4:
      return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
    case 5:
      return ((r * c) % 2) + ((r * c) % 3) === 0;
    case 6:
      return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
    case 7:
      return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
    default:
      return false;
  }
}

function placeDataBits(
  modules: boolean[][],
  isFunction: boolean[][],
  codewords: number[],
  mask: number,
): void {
  const size = modules.length;
  const totalDataBits = codewords.length * 8;
  let bitIndex = 0;
  let upward = true;

  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let step = 0; step < size; step++) {
      const r = upward ? size - 1 - step : step;
      for (let offset = 0; offset < 2; offset++) {
        const c = right - offset;
        if (isFunction[r][c]) continue;
        let dark = false;
        if (bitIndex < totalDataBits) {
          const byte = codewords[bitIndex >>> 3];
          dark = ((byte >>> (7 - (bitIndex & 7))) & 1) === 1;
          bitIndex++;
        }
        modules[r][c] = dark !== shouldInvertMask(mask, r, c);
      }
    }
    upward = !upward;
  }
}

function countFinderLikePatterns(line: boolean[]): number {
  let count = 0;
  const n = line.length;
  for (let i = 0; i <= n - 7; i++) {
    // Pattern 1: 1 0 1 1 1 0 1
    if (
      line[i] &&
      !line[i + 1] &&
      line[i + 2] &&
      line[i + 3] &&
      line[i + 4] &&
      !line[i + 5] &&
      line[i + 6]
    ) {
      const clearBefore = i >= 4 && !line[i - 1] && !line[i - 2] && !line[i - 3] && !line[i - 4];
      const clearAfter = i + 10 < n && !line[i + 7] && !line[i + 8] && !line[i + 9] && !line[i + 10];
      if (clearBefore || clearAfter) {
        count++;
      }
    }
  }
  return count;
}

function computePenalty(modules: boolean[][]): number {
  const n = modules.length;
  let penalty = 0;

  // Rule 1 & Rule 3 (rows and columns)
  const colLine = new Array<boolean>(n);
  for (let r = 0; r < n; r++) {
    const row = modules[r];
    let runColor = row[0];
    let runLen = 1;
    for (let c = 1; c < n; c++) {
      if (row[c] === runColor) {
        runLen++;
      } else {
        if (runLen >= 5) penalty += 3 + (runLen - 5);
        runColor = row[c];
        runLen = 1;
      }
    }
    if (runLen >= 5) penalty += 3 + (runLen - 5);
    penalty += countFinderLikePatterns(row) * 40;
  }

  for (let c = 0; c < n; c++) {
    for (let r = 0; r < n; r++) colLine[r] = modules[r][c];
    let runColor = colLine[0];
    let runLen = 1;
    for (let r = 1; r < n; r++) {
      if (colLine[r] === runColor) {
        runLen++;
      } else {
        if (runLen >= 5) penalty += 3 + (runLen - 5);
        runColor = colLine[r];
        runLen = 1;
      }
    }
    if (runLen >= 5) penalty += 3 + (runLen - 5);
    penalty += countFinderLikePatterns(colLine) * 40;
  }

  // Rule 2: 2x2 blocks
  for (let r = 0; r < n - 1; r++) {
    for (let c = 0; c < n - 1; c++) {
      const color = modules[r][c];
      if (
        color === modules[r][c + 1] &&
        color === modules[r + 1][c] &&
        color === modules[r + 1][c + 1]
      ) {
        penalty += 3;
      }
    }
  }

  // Rule 4: dark ratio balance
  let darkCount = 0;
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (modules[r][c]) darkCount++;
    }
  }
  const percent = (darkCount * 100) / (n * n);
  const k = Math.floor(Math.abs(percent - 50) / 5);
  penalty += k * 10;

  return penalty;
}

export function encodeQrMatrix(text: string): boolean[][] {
  const bytes = new TextEncoder().encode(text);
  // Byte mode needs 4 mode bits + 8 count bits + 4 terminator bits <= 16 overhead bits -> max 2 bytes
  const spec = VERSION_SPECS.find((s) => bytes.length <= s.dataCodewords - 2);
  if (!spec) {
    throw new Error(
      `QR text too long (${bytes.length} bytes); max supported for Version 8 ECC-L is 192 bytes.`,
    );
  }

  const dataCw = encodeDataCodewords(bytes, spec);
  const stream = interleaveCodewords(dataCw, spec);

  let bestMask = 0;
  let bestPenalty = Infinity;
  let bestModules: boolean[][] | null = null;

  for (let mask = 0; mask < 8; mask++) {
    const { modules, isFunction } = createEmptyGrid(spec.size);
    placeFunctionPatterns(modules, isFunction, spec);
    writeFormatInfo(modules, isFunction, spec.size, mask);
    placeDataBits(modules, isFunction, stream, mask);
    const penalty = computePenalty(modules);
    if (penalty < bestPenalty) {
      bestPenalty = penalty;
      bestMask = mask;
      bestModules = modules;
    }
  }

  if (!bestModules) {
    throw new Error(`Failed to generate QR matrix for mask ${bestMask}`);
  }
  return bestModules;
}

export function renderQrToCanvas(
  canvas: HTMLCanvasElement,
  text: string,
  size = 180,
): void {
  const matrix = encodeQrMatrix(text);
  const moduleCount = matrix.length;
  const quiet = 4;
  const total = moduleCount + quiet * 2;
  const targetSize = Math.max(total, Math.round(size));

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  canvas.width = targetSize;
  canvas.height = targetSize;

  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, targetSize, targetSize);

  const scale = Math.max(1, Math.floor(targetSize / total));
  const drawnSize = total * scale;
  const offset = Math.floor((targetSize - drawnSize) / 2);

  ctx.fillStyle = '#000000';
  for (let r = 0; r < moduleCount; r++) {
    for (let c = 0; c < moduleCount; c++) {
      if (matrix[r][c]) {
        ctx.fillRect(offset + (c + quiet) * scale, offset + (r + quiet) * scale, scale, scale);
      }
    }
  }
}
