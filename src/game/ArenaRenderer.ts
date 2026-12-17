import * as THREE from 'three';
import type { HazardSnapshot, MapId } from '../../shared/types';
import { disposeHierarchy } from './WeaponMeshFactory';

interface IceTileVisual {
  id: number;
  baseX: number;
  baseZ: number;
  group: THREE.Group;
  capMesh: THREE.Mesh;
  crackMesh: THREE.Mesh;
  active: boolean;
}

interface BobbingProp {
  group: THREE.Object3D;
  baseY: number;
  phase: number;
  bobAmp: number;
  bobSpeed: number;
  tiltAmp: number;
}

interface CloudPuff {
  group: THREE.Group;
  speed: number;
  span: number;
  zRange: number;
}

interface WindRibbon {
  mesh: THREE.Mesh;
  offset: THREE.Vector3;
  speedScale: number;
}

export class ArenaRenderer {
  public readonly root = new THREE.Group();
  private currentMap: MapId | null = null;
  private arenaTextures: THREE.Texture[] = [];
  private floorMeshes: THREE.Object3D[] = [];

  // Submarine refs
  private subOceanMesh: THREE.Mesh | null = null;
  private subOceanBaseY: Float32Array | null = null;
  private subWaterPlane: THREE.Mesh | null = null;
  private subFoamRing: THREE.Mesh | null = null;
  private subWakeRings: THREE.Mesh[] = [];
  private subPeriscope: THREE.Group | null = null;
  private subRadar: THREE.Group | null = null;
  private subPropeller: THREE.Group | null = null;
  private subBeacons: THREE.MeshStandardMaterial[] = [];
  private subSirenHalos: THREE.Mesh[] = [];
  private subBuoys: BobbingProp[] = [];
  private subClouds: CloudPuff[] = [];
  private waveAccum = 0;

  // Iceberg refs
  private iceOceanMesh: THREE.Mesh | null = null;
  private iceOceanBaseY: Float32Array | null = null;
  private iceWaveAccum = 0;
  private iceTiles = new Map<number, IceTileVisual>();
  private iceDriftProps: BobbingProp[] = [];
  private iceAuroraMat: THREE.MeshBasicMaterial | null = null;
  private iceBeaconMat: THREE.MeshStandardMaterial | null = null;
  private snowPoints: THREE.Points | null = null;

  // Skywing refs
  private planeGroup: THREE.Group | null = null;
  private propellers: THREE.Group[] = [];
  private propBlurDiscs: THREE.Mesh[] = [];
  private skyWingBeacons: THREE.MeshStandardMaterial[] = [];
  private clouds: CloudPuff[] = [];
  private windRibbons: WindRibbon[] = [];
  private currentPlaneTiltZ = 0;

  public loadMap(map: MapId): void {
    this.clear();
    this.currentMap = map;

    if (map === 'submarine') {
      this.buildSubmarine();
    } else if (map === 'iceberg') {
      this.buildIceberg();
    } else {
      this.buildSkywing();
    }
  }

  public getGroundYAt(x: number, z: number, hazard: HazardSnapshot | null): number | null {
    const map = hazard?.map ?? this.currentMap;
    if (!map) return null;

    if (map === 'submarine') {
      const ax = Math.abs(x);
      const az = Math.abs(z);
      if (ax <= 2.25 && az <= 1.75) return 2.9;
      if (ax >= 2.0 && ax <= 3.1 && az <= 1.45) return 1.9;
      if (ax >= 2.8 && ax <= 4.0 && az <= 1.45) return 0.9;
      if (ax <= 10.55 && az <= 4.35) return 0;
      if (ax <= 14.05 && az <= 2.65) return 0;
      return null;
    }

    if (map === 'iceberg') {
      if (hazard?.map === 'iceberg') {
        const tiles = hazard.tiles;
        for (let i = 0; i < tiles.length; i++) {
          const t = tiles[i];
          if (t.state !== 'solid' && t.state !== 'shaking') continue;
          const r = t.id === 0 ? 6.2 : 4.4;
          const dx = x - t.x;
          const dz = z - t.z;
          if (dx * dx + dz * dz <= r * r) return 0;
        }
        return null;
      }
      if (x * x + z * z <= 6.2 * 6.2) return 0;
      for (let k = 0; k < 6; k++) {
        const a = (k * Math.PI) / 3;
        const dx = x - Math.cos(a) * 9.8;
        const dz = z - Math.sin(a) * 9.8;
        if (dx * dx + dz * dz <= 4.4 * 4.4) return 0;
      }
      return null;
    }

    // skywing
    const ax = Math.abs(x);
    const az = Math.abs(z);
    if (x >= 5.95 && x <= 9.25 && az <= 1.65) return 1.1;
    if (x >= -11.05 && x <= -6.55 && az <= 4.85) return 0.2;
    if (ax <= 10.65 && az <= 2.75) return 0;
    if (ax <= 3.65 && az <= 11.65) return 0;
    return null;
  }

  public getFloorMeshes(): THREE.Object3D[] {
    if (this.currentMap === 'iceberg') {
      const active: THREE.Object3D[] = [];
      for (const tile of this.iceTiles.values()) {
        if (tile.active) active.push(tile.capMesh);
      }
      return active;
    }
    return this.floorMeshes;
  }

  public update(hazard: HazardSnapshot | null, dt: number, time: number): void {
    if (!this.currentMap) return;

    if (this.currentMap === 'submarine') {
      this.updateSubmarine(hazard, dt, time);
    } else if (this.currentMap === 'iceberg') {
      this.updateIceberg(hazard, dt, time);
    } else if (this.currentMap === 'skywing') {
      this.updateSkywing(hazard, dt, time);
    }
  }

  public getSkyColor(map: MapId): number {
    switch (map) {
      case 'submarine':
        return 0x72d6ff;
      case 'iceberg':
        return 0xb2ebff;
      case 'skywing':
        return 0x67c3ff;
    }
  }

  public clear(): void {
    if (this.snowPoints) {
      this.snowPoints.geometry.dispose();
      (this.snowPoints.material as THREE.Material).dispose();
      this.snowPoints = null;
    }
    this.root.traverse((obj) => {
      if (obj instanceof THREE.Points || obj instanceof THREE.Line || obj instanceof THREE.LineSegments) {
        obj.geometry.dispose();
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const mat of mats) mat.dispose();
      }
    });
    disposeHierarchy(this.root);
    this.root.clear();
    for (const tex of this.arenaTextures) {
      tex.dispose();
    }
    this.arenaTextures = [];
    this.floorMeshes = [];

    this.currentMap = null;
    this.subOceanMesh = null;
    this.subOceanBaseY = null;
    this.subWaterPlane = null;
    this.subFoamRing = null;
    this.subWakeRings = [];
    this.subPeriscope = null;
    this.subRadar = null;
    this.subPropeller = null;
    this.subBeacons = [];
    this.subSirenHalos = [];
    this.subBuoys = [];
    this.subClouds = [];
    this.waveAccum = 0;

    this.iceOceanMesh = null;
    this.iceOceanBaseY = null;
    this.iceWaveAccum = 0;
    this.iceTiles.clear();
    this.iceDriftProps = [];
    this.iceAuroraMat = null;
    this.iceBeaconMat = null;
    this.snowPoints = null;

    this.planeGroup = null;
    this.propellers = [];
    this.propBlurDiscs = [];
    this.skyWingBeacons = [];
    this.clouds = [];
    this.windRibbons = [];
    this.currentPlaneTiltZ = 0;
  }

  public dispose(): void {
    this.clear();
  }

  private trackTexture(tex: THREE.CanvasTexture): THREE.CanvasTexture {
    this.arenaTextures.push(tex);
    return tex;
  }

  // =========================================================================
  // PROCEDURAL TEXTURES (512x512 high-res + bumpMaps)
  // =========================================================================
  private createSteelDeckTextures(): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;

    const bumpCanvas = document.createElement('canvas');
    bumpCanvas.width = size;
    bumpCanvas.height = size;
    const bCtx = bumpCanvas.getContext('2d')!;

    // Base naval slate-blue steel
    ctx.fillStyle = '#2d4d6b';
    ctx.fillRect(0, 0, size, size);

    bCtx.fillStyle = '#787878';
    bCtx.fillRect(0, 0, size, size);

    let seed = 107;
    const rand = (): number => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    // Subtle brushed steel striations across plates
    for (let y = 0; y < size; y += 2) {
      const bright = rand() > 0.5;
      ctx.fillStyle = bright ? 'rgba(210, 235, 255, 0.038)' : 'rgba(10, 22, 36, 0.05)';
      ctx.fillRect(0, y, size, 1.5);
      bCtx.fillStyle = bright ? 'rgba(165, 165, 165, 0.14)' : 'rgba(95, 95, 95, 0.14)';
      bCtx.fillRect(0, y, size, 1.5);
    }

    // 4x4 beveled steel hull plates
    const plate = 128;
    for (let gx = 0; gx < 4; gx++) {
      for (let gy = 0; gy < 4; gy++) {
        const px = gx * plate;
        const py = gy * plate;
        const shade = (rand() - 0.5) * 14;
        ctx.fillStyle = shade > 0 ? `rgba(190,225,255,${shade / 260})` : `rgba(8,18,30,${-shade / 200})`;
        ctx.fillRect(px + 2, py + 2, plate - 4, plate - 4);

        // Plate bevel highlight (top/left) & seam groove (bottom/right)
        ctx.strokeStyle = 'rgba(12, 24, 38, 0.72)';
        ctx.lineWidth = 3;
        ctx.strokeRect(px + 1.5, py + 1.5, plate - 3, plate - 3);

        ctx.strokeStyle = 'rgba(150, 200, 240, 0.2)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(px + 4, py + plate - 4);
        ctx.lineTo(px + 4, py + 4);
        ctx.lineTo(px + plate - 4, py + 4);
        ctx.stroke();

        bCtx.strokeStyle = '#242424';
        bCtx.lineWidth = 4;
        bCtx.strokeRect(px + 1.5, py + 1.5, plate - 3, plate - 3);
        bCtx.strokeStyle = '#b4b4b4';
        bCtx.lineWidth = 2;
        bCtx.strokeRect(px + 4.5, py + 4.5, plate - 9, plate - 9);
      }
    }

    // Diamond anti-slip walkway strip through middle bands
    for (let gx = 0; gx < 4; gx++) {
      const px = gx * plate;
      for (const py of [128, 256]) {
        ctx.fillStyle = 'rgba(18, 36, 54, 0.22)';
        ctx.fillRect(px + 6, py + 22, plate - 12, plate - 44);
        for (let dx = px + 14; dx < px + plate - 10; dx += 12) {
          for (let dy = py + 28; dy < py + plate - 24; dy += 12) {
            ctx.fillStyle = 'rgba(190, 224, 248, 0.24)';
            ctx.beginPath();
            ctx.ellipse(dx, dy, 3.2, 1.3, Math.PI / 4, 0, Math.PI * 2);
            ctx.fill();

            bCtx.fillStyle = '#dcdcdc';
            bCtx.beginPath();
            bCtx.ellipse(dx, dy, 3.2, 1.4, Math.PI / 4, 0, Math.PI * 2);
            bCtx.fill();
          }
        }
      }
    }

    // Sea-salt weathering streaks & soft salt residue near seams
    for (let i = 0; i < 42; i++) {
      const sx = rand() * size;
      const sy = rand() * size;
      const sw = 18 + rand() * 52;
      const sh = 6 + rand() * 16;
      const grad = ctx.createRadialGradient(sx, sy, 1, sx, sy, sw * 0.6);
      grad.addColorStop(0, 'rgba(218, 242, 255, 0.12)');
      grad.addColorStop(1, 'rgba(218, 242, 255, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(sx - sw, sy - sh, sw * 2, sh * 2);
    }

    // Rivets along plate edges
    for (let gx = 0; gx < 4; gx++) {
      for (let gy = 0; gy < 4; gy++) {
        const px = gx * plate;
        const py = gy * plate;
        for (let offset = 12; offset <= plate - 12; offset += 26) {
          const coords: Array<[number, number]> = [
            [px + offset, py + 9],
            [px + offset, py + plate - 9],
            [px + 9, py + offset],
            [px + plate - 9, py + offset],
          ];
          for (const [rx, ry] of coords) {
            ctx.fillStyle = 'rgba(14, 28, 44, 0.55)';
            ctx.beginPath();
            ctx.arc(rx + 0.8, ry + 0.8, 2.3, 0, Math.PI * 2);
            ctx.fill();

            ctx.fillStyle = 'rgba(195, 224, 248, 0.48)';
            ctx.beginPath();
            ctx.arc(rx, ry, 2.1, 0, Math.PI * 2);
            ctx.fill();

            bCtx.fillStyle = '#ececec';
            bCtx.beginPath();
            bCtx.arc(rx, ry, 2.3, 0, Math.PI * 2);
            bCtx.fill();
          }
        }
      }
    }

    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.wrapS = THREE.RepeatWrapping;
    map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(7, 3);

    const bumpMap = new THREE.CanvasTexture(bumpCanvas);
    bumpMap.wrapS = THREE.RepeatWrapping;
    bumpMap.wrapT = THREE.RepeatWrapping;
    bumpMap.repeat.set(7, 3);

    return {
      map: this.trackTexture(map),
      bumpMap: this.trackTexture(bumpMap),
    };
  }

  private createHazardChevronTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = '#ffc83d';
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = '#1f252c';
    for (let i = -256; i < 512; i += 64) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + 32, 0);
      ctx.lineTo(i + 32 - 256, 256);
      ctx.lineTo(i - 256, 256);
      ctx.closePath();
      ctx.fill();
    }

    ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
    for (let y = 0; y < 256; y += 8) {
      ctx.fillRect(0, y, 256, 2);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(1.5, 2.2);
    return this.trackTexture(tex);
  }

  private createDeckMarkTexture(label: string): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;

    ctx.clearRect(0, 0, 512, 256);
    ctx.strokeStyle = 'rgba(255, 214, 79, 0.8)';
    ctx.lineWidth = 9;
    ctx.setLineDash([42, 14]);
    ctx.strokeRect(20, 24, 472, 208);
    ctx.setLineDash([]);

    // Corner triangles
    ctx.fillStyle = 'rgba(255, 214, 79, 0.72)';
    for (const [cx, cy, sx, sy] of [
      [34, 38, 1, 1],
      [478, 38, -1, 1],
      [34, 218, 1, -1],
      [478, 218, -1, -1],
    ]) {
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + sx * 24, cy);
      ctx.lineTo(cx, cy + sy * 24);
      ctx.closePath();
      ctx.fill();
    }

    ctx.font = '900 104px Fredoka, Nunito, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(255, 228, 118, 0.88)';
    ctx.fillText(label, 256, 132);

    // Subtle weathered stencil streaks
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = 'rgba(0, 0, 0, 0.16)';
    for (let i = 0; i < 24; i++) {
      ctx.fillRect((i * 53) % 500, (i * 37) % 240, 18, 3);
    }
    ctx.globalCompositeOperation = 'source-over';

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return this.trackTexture(tex);
  }

  private createHatchStencilTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;

    ctx.clearRect(0, 0, 256, 256);
    ctx.strokeStyle = 'rgba(255, 212, 74, 0.78)';
    ctx.lineWidth = 10;
    ctx.setLineDash([22, 10]);
    ctx.beginPath();
    ctx.arc(128, 128, 110, 0, Math.PI * 2);
    ctx.stroke();

    ctx.setLineDash([]);
    ctx.strokeStyle = 'rgba(255, 212, 74, 0.45)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(128, 128, 94, 0, Math.PI * 2);
    ctx.stroke();

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return this.trackTexture(tex);
  }

  private createDrainGrateTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = '#25384c';
    ctx.fillRect(0, 0, 128, 128);
    ctx.strokeStyle = '#3f5b78';
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, 120, 120);

    ctx.fillStyle = '#09121b';
    for (let y = 16; y <= 106; y += 16) {
      ctx.fillRect(14, y, 44, 8);
      ctx.fillRect(70, y, 44, 8);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return this.trackTexture(tex);
  }

  private createSnowCrystalTextures(): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;

    const bumpCanvas = document.createElement('canvas');
    bumpCanvas.width = size;
    bumpCanvas.height = size;
    const bCtx = bumpCanvas.getContext('2d')!;

    ctx.fillStyle = '#eef9ff';
    ctx.fillRect(0, 0, size, size);

    bCtx.fillStyle = '#828282';
    bCtx.fillRect(0, 0, size, size);

    let seed = 42;
    const rand = (): number => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    // Wind-rippled snowdrift bands
    for (let i = 0; i < 16; i++) {
      const yBase = (i / 16) * size;
      ctx.beginPath();
      bCtx.beginPath();
      ctx.moveTo(0, yBase);
      bCtx.moveTo(0, yBase);
      for (let x = 0; x <= size; x += 32) {
        const y = yBase + Math.sin((x / size) * Math.PI * 2 + i * 0.7) * 14;
        ctx.lineTo(x, y);
        bCtx.lineTo(x, y);
      }
      ctx.strokeStyle = i % 2 === 0 ? 'rgba(176, 226, 252, 0.36)' : 'rgba(255, 255, 255, 0.72)';
      ctx.lineWidth = 14;
      ctx.stroke();

      bCtx.strokeStyle = i % 2 === 0 ? 'rgba(102, 102, 102, 0.45)' : 'rgba(175, 175, 175, 0.45)';
      bCtx.lineWidth = 12;
      bCtx.stroke();
    }

    // Frosty crystal glints & soft snow speckles
    for (let i = 0; i < 1300; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const r = 1.2 + rand() * 5.2;
      ctx.fillStyle = rand() > 0.45 ? 'rgba(255, 255, 255, 0.85)' : 'rgba(168, 224, 255, 0.35)';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();

      bCtx.fillStyle = rand() > 0.5 ? 'rgba(210, 210, 210, 0.32)' : 'rgba(108, 108, 108, 0.25)';
      bCtx.beginPath();
      bCtx.arc(x, y, r * 0.75, 0, Math.PI * 2);
      bCtx.fill();
    }

    // Subtle icy facet lines
    ctx.strokeStyle = 'rgba(140, 214, 252, 0.28)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 24; i++) {
      ctx.beginPath();
      ctx.moveTo(rand() * size, rand() * size);
      ctx.lineTo(rand() * size, rand() * size);
      ctx.stroke();
    }

    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.wrapS = THREE.RepeatWrapping;
    map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(2.2, 2.2);

    const bumpMap = new THREE.CanvasTexture(bumpCanvas);
    bumpMap.wrapS = THREE.RepeatWrapping;
    bumpMap.wrapT = THREE.RepeatWrapping;
    bumpMap.repeat.set(2.2, 2.2);

    return {
      map: this.trackTexture(map),
      bumpMap: this.trackTexture(bumpMap),
    };
  }

  private createIceCrackTexture(): THREE.CanvasTexture {
    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;

    ctx.clearRect(0, 0, size, size);
    const cx = 256;
    const cy = 256;

    ctx.strokeStyle = '#ffffff';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    for (let i = 0; i < 11; i++) {
      const baseA = (i / 11) * Math.PI * 2 + 0.14;
      ctx.lineWidth = 8.5;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      let r = 0;
      let a = baseA;
      while (r < 236) {
        r += 34 + ((i * 11) % 20);
        a += (i % 2 === 0 ? 1 : -1) * 0.18;
        const px = cx + Math.cos(a) * r;
        const py = cy + Math.sin(a) * r;
        ctx.lineTo(px, py);

        if (r > 55 && r < 195) {
          ctx.save();
          ctx.lineWidth = 4.2;
          ctx.beginPath();
          ctx.moveTo(px, py);
          const branchA = a + (i % 2 === 0 ? -0.68 : 0.68);
          const bLen = 42 + ((i * 7) % 18);
          const bx = px + Math.cos(branchA) * bLen;
          const by = py + Math.sin(branchA) * bLen;
          ctx.lineTo(bx, by);
          ctx.stroke();

          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.moveTo(bx, by);
          const subA = branchA + (i % 2 === 0 ? 0.55 : -0.55);
          ctx.lineTo(bx + Math.cos(subA) * 24, by + Math.sin(subA) * 24);
          ctx.stroke();
          ctx.restore();
        }
      }
      ctx.stroke();
    }

    // Outer hex glow rim
    ctx.lineWidth = 14;
    ctx.beginPath();
    for (let k = 0; k <= 6; k++) {
      const a = (k * Math.PI) / 3;
      const x = cx + Math.cos(a) * 234;
      const y = cy + Math.sin(a) * 234;
      if (k === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return this.trackTexture(tex);
  }

  private createAuroraTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;

    ctx.clearRect(0, 0, 512, 256);
    for (let x = 0; x < 512; x += 3) {
      const wave = 0.55 + 0.45 * Math.sin(x * 0.045) * Math.cos(x * 0.017);
      const edgeFade = Math.sin((x / 512) * Math.PI);
      const alpha = wave * edgeFade * 0.72;
      const grad = ctx.createLinearGradient(0, 12, 0, 244);
      grad.addColorStop(0, 'rgba(130, 88, 255, 0)');
      grad.addColorStop(0.24, `rgba(122, 92, 255, ${alpha * 0.55})`);
      grad.addColorStop(0.55, `rgba(54, 232, 214, ${alpha * 0.85})`);
      grad.addColorStop(0.82, `rgba(68, 255, 168, ${alpha})`);
      grad.addColorStop(1, 'rgba(68, 255, 168, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(x, 0, 3, 256);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return this.trackTexture(tex);
  }

  private createAircraftPanelTextures(
    baseColor: string,
    seamColor: string,
    repeatX: number,
    repeatY: number,
    isWing = false
  ): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;

    const bumpCanvas = document.createElement('canvas');
    bumpCanvas.width = size;
    bumpCanvas.height = size;
    const bCtx = bumpCanvas.getContext('2d')!;

    ctx.fillStyle = baseColor;
    ctx.fillRect(0, 0, size, size);

    bCtx.fillStyle = '#808080';
    bCtx.fillRect(0, 0, size, size);

    // Subtle brushed aluminum striations along X
    for (let y = 0; y < size; y += 3) {
      const alt = y % 6 === 0;
      ctx.fillStyle = alt ? 'rgba(255, 255, 255, 0.045)' : 'rgba(25, 25, 35, 0.035)';
      ctx.fillRect(0, y, size, 1.5);
      bCtx.fillStyle = alt ? 'rgba(155, 155, 155, 0.14)' : 'rgba(105, 105, 105, 0.14)';
      bCtx.fillRect(0, y, size, 1.5);
    }

    // 4x4 aircraft skin panels with subtle tonal variation
    const step = 128;
    for (let gx = 0; gx < 4; gx++) {
      for (let gy = 0; gy < 4; gy++) {
        const px = gx * step;
        const py = gy * step;
        if ((gx + gy) % 2 === 0) {
          ctx.fillStyle = 'rgba(255, 255, 255, 0.045)';
          ctx.fillRect(px + 2, py + 2, step - 4, step - 4);
        } else {
          ctx.fillStyle = 'rgba(0, 0, 0, 0.035)';
          ctx.fillRect(px + 2, py + 2, step - 4, step - 4);
        }
      }
    }

    // Panel grid seams
    ctx.strokeStyle = seamColor;
    ctx.lineWidth = 3;
    bCtx.strokeStyle = '#303030';
    bCtx.lineWidth = 3.5;
    for (let i = 0; i <= size; i += step) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(size, i);
      ctx.stroke();

      bCtx.beginPath();
      bCtx.moveTo(i, 0);
      bCtx.lineTo(i, size);
      bCtx.stroke();
      bCtx.beginPath();
      bCtx.moveTo(0, i);
      bCtx.lineTo(size, i);
      bCtx.stroke();
    }

    // Wing flap / aileron seam markings
    if (isWing) {
      ctx.strokeStyle = 'rgba(40, 12, 24, 0.45)';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(96, 0);
      ctx.lineTo(96, size);
      ctx.stroke();
      bCtx.strokeStyle = '#202020';
      bCtx.lineWidth = 6;
      bCtx.beginPath();
      bCtx.moveTo(96, 0);
      bCtx.lineTo(96, size);
      bCtx.stroke();
    }

    // Rivets along panel seams
    for (let gx = 0; gx < 4; gx++) {
      for (let gy = 0; gy < 4; gy++) {
        const px = gx * step;
        const py = gy * step;
        for (let off = 14; off <= step - 14; off += 25) {
          const pts: Array<[number, number]> = [
            [px + off, py + 10],
            [px + off, py + step - 10],
            [px + 10, py + off],
            [px + step - 10, py + off],
          ];
          for (const [rx, ry] of pts) {
            ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
            ctx.beginPath();
            ctx.arc(rx, ry, 2.2, 0, Math.PI * 2);
            ctx.fill();

            bCtx.fillStyle = '#d4d4d4';
            bCtx.beginPath();
            bCtx.arc(rx, ry, 2.2, 0, Math.PI * 2);
            bCtx.fill();
          }
        }
      }
    }

    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.wrapS = THREE.RepeatWrapping;
    map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(repeatX, repeatY);

    const bumpMap = new THREE.CanvasTexture(bumpCanvas);
    bumpMap.wrapS = THREE.RepeatWrapping;
    bumpMap.wrapT = THREE.RepeatWrapping;
    bumpMap.repeat.set(repeatX, repeatY);

    return {
      map: this.trackTexture(map),
      bumpMap: this.trackTexture(bumpMap),
    };
  }

  private createWingRoundelTexture(): THREE.CanvasTexture {
    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = '#f6efe2';
    ctx.beginPath();
    ctx.arc(256, 256, 240, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(25, 34, 56, 0.35)';
    ctx.lineWidth = 8;
    ctx.stroke();

    ctx.fillStyle = '#1e429f';
    ctx.beginPath();
    ctx.arc(256, 256, 192, 0, Math.PI * 2);
    ctx.fill();

    // Crisp metallic 5-pointed gold star
    ctx.fillStyle = '#ffd166';
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? 156 : 68;
      const a = (i * Math.PI) / 5 - Math.PI / 2;
      const px = 256 + Math.cos(a) * r;
      const py = 256 + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.lineWidth = 4;
    ctx.stroke();

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return this.trackTexture(tex);
  }

  private createCargoHatchStencilTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;

    ctx.clearRect(0, 0, 512, 256);
    ctx.strokeStyle = 'rgba(72, 62, 54, 0.55)';
    ctx.lineWidth = 8;
    ctx.strokeRect(18, 18, 476, 220);

    // Inner double cargo door seam
    ctx.strokeStyle = 'rgba(52, 46, 42, 0.5)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(256, 18);
    ctx.lineTo(256, 238);
    ctx.stroke();

    // Yellow corner caution stripes
    ctx.strokeStyle = 'rgba(235, 168, 32, 0.85)';
    ctx.lineWidth = 6;
    ctx.setLineDash([24, 14]);
    ctx.strokeRect(32, 32, 448, 192);
    ctx.setLineDash([]);

    ctx.font = '800 38px Fredoka, Nunito, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(205, 58, 72, 0.82)';
    ctx.fillText('SKYWING-07', 256, 128);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return this.trackTexture(tex);
  }

  private createPropBlurTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;

    ctx.clearRect(0, 0, 128, 128);
    const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 62);
    grad.addColorStop(0, 'rgba(255, 255, 255, 0.0)');
    grad.addColorStop(0.35, 'rgba(235, 244, 255, 0.34)');
    grad.addColorStop(0.82, 'rgba(255, 255, 255, 0.45)');
    grad.addColorStop(1, 'rgba(255, 255, 255, 0.0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(64, 64, 62, 0, Math.PI * 2);
    ctx.fill();

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return this.trackTexture(tex);
  }

  // =========================================================================
  // MAP 1: SUBMARINE (Expanded 21.0 x 8.6 main hull + 4.0 x 5.2 bow & stern)
  // =========================================================================
  private buildSubmarine(): void {
    const { map: deckTex, bumpMap: deckBumpTex } = this.createSteelDeckTextures();
    const chevronTex = this.createHazardChevronTexture();
    const markTex = this.createDeckMarkTexture('AP-07');
    const hatchStencilTex = this.createHatchStencilTexture();
    const grateTex = this.createDrainGrateTexture();

    const navyMat = new THREE.MeshStandardMaterial({
      color: 0x223e5b,
      roughness: 0.48,
      metalness: 0.32,
    });
    const darkHullMat = new THREE.MeshStandardMaterial({
      color: 0x16293d,
      roughness: 0.44,
      metalness: 0.38,
    });
    const deckMat = new THREE.MeshStandardMaterial({
      map: deckTex,
      bumpMap: deckBumpTex,
      bumpScale: 0.032,
      roughness: 0.56,
      metalness: 0.24,
    });
    const chevronMat = new THREE.MeshStandardMaterial({
      map: chevronTex,
      roughness: 0.52,
      metalness: 0.14,
    });
    const yellowMat = new THREE.MeshStandardMaterial({
      color: 0xf9c23c,
      roughness: 0.44,
      metalness: 0.18,
    });
    const darkIronMat = new THREE.MeshStandardMaterial({
      color: 0x1b2632,
      roughness: 0.52,
      metalness: 0.42,
    });
    const ropeMat = new THREE.MeshStandardMaterial({
      color: 0xd6b57e,
      roughness: 0.9,
      metalness: 0.0,
    });
    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xe6a145,
      roughness: 0.26,
      metalness: 0.82,
    });
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0x8deff2,
      emissive: 0x2ec4b6,
      emissiveIntensity: 0.45,
      roughness: 0.12,
      metalness: 0.15,
    });
    const cabinGlowMat = new THREE.MeshStandardMaterial({
      color: 0xffd584,
      emissive: 0xff9f1c,
      emissiveIntensity: 1.05,
      roughness: 0.25,
    });
    const grateMat = new THREE.MeshStandardMaterial({
      map: grateTex,
      roughness: 0.5,
      metalness: 0.45,
    });

    // Main Hull Deck: Box (21.0 x 1.2 x 8.6) at (0, -0.6, 0) (top y = 0)
    const hull = new THREE.Mesh(new THREE.BoxGeometry(21.0, 1.2, 8.6), deckMat);
    hull.position.set(0, -0.6, 0);
    hull.receiveShadow = true;
    hull.castShadow = true;
    this.root.add(hull);
    this.floorMeshes.push(hull);

    // AP-07 Deck Stencils & Circular Hatch Stencils on fore/aft deck (flush y=0.004)
    const markMat = new THREE.MeshBasicMaterial({
      map: markTex,
      transparent: true,
      depthWrite: false,
    });
    const hatchStencilMat = new THREE.MeshBasicMaterial({
      map: hatchStencilTex,
      transparent: true,
      depthWrite: false,
    });
    const decalGeo = new THREE.PlaneGeometry(2.8, 1.4);
    const hatchStencilGeo = new THREE.PlaneGeometry(1.85, 1.85);
    for (const side of [-1, 1]) {
      const decal = new THREE.Mesh(decalGeo, markMat);
      decal.rotation.x = -Math.PI / 2;
      decal.position.set(side * 8.4, 0.004, 0);
      this.root.add(decal);

      const hStencil = new THREE.Mesh(hatchStencilGeo, hatchStencilMat);
      hStencil.rotation.x = -Math.PI / 2;
      hStencil.position.set(side * 5.8, 0.004, 0);
      this.root.add(hStencil);
    }

    // Flush low-profile (<= 0.035m) circular escape hatches
    const hatchRimGeo = new THREE.CylinderGeometry(0.7, 0.74, 0.014, 20);
    const hatchLidGeo = new THREE.CylinderGeometry(0.58, 0.62, 0.01, 18);
    const hatchWheelGeo = new THREE.TorusGeometry(0.18, 0.01, 6, 12);
    for (const hx of [-5.8, 5.8]) {
      const rim = new THREE.Mesh(hatchRimGeo, darkIronMat);
      rim.position.set(hx, 0.007, 0);
      rim.receiveShadow = true;
      this.root.add(rim);

      const lid = new THREE.Mesh(hatchLidGeo, navyMat);
      lid.position.set(hx, 0.019, 0);
      lid.receiveShadow = true;
      this.root.add(lid);

      const wheel = new THREE.Mesh(hatchWheelGeo, brassMat);
      wheel.rotation.x = Math.PI / 2;
      wheel.position.set(hx, 0.024, 0);
      this.root.add(wheel);
    }

    // Flush deck drainage grates (<= 0.02m height)
    const grateGeo = new THREE.BoxGeometry(1.4, 0.018, 0.75);
    for (const gx of [-6.4, 6.4]) {
      for (const gz of [-2.85, 2.85]) {
        const grate = new THREE.Mesh(grateGeo, grateMat);
        grate.position.set(gx, 0.009, gz);
        grate.receiveShadow = true;
        this.root.add(grate);
      }
    }

    // Hazard curb trim along outer deck edges (height 0.028m, top <= 0.03m)
    const curbGeo = new THREE.BoxGeometry(20.6, 0.026, 0.22);
    for (const side of [-1, 1]) {
      const curb = new THREE.Mesh(curbGeo, chevronMat);
      curb.position.set(0, 0.013, side * 4.18);
      curb.receiveShadow = true;
      this.root.add(curb);
    }

    // Cast-iron bollards with mooring rope loops along outer perimeter (|z| >= 4.15)
    const bollardGeo = new THREE.CylinderGeometry(0.11, 0.14, 0.24, 10);
    const bollardCapGeo = new THREE.CylinderGeometry(0.15, 0.13, 0.05, 10);
    const ropeLoopGeo = new THREE.TorusGeometry(0.13, 0.032, 6, 12);
    const buoyGeo = new THREE.TorusGeometry(0.36, 0.1, 8, 16);
    const lifeRingMat = new THREE.MeshStandardMaterial({ color: 0xff595e, roughness: 0.58 });

    for (const side of [-1, 1]) {
      for (const bx of [-8.8, -5.0, 0, 5.0, 8.8]) {
        const bollard = new THREE.Mesh(bollardGeo, darkIronMat);
        bollard.position.set(bx, 0.12, side * 4.18);
        bollard.castShadow = true;
        this.root.add(bollard);

        const cap = new THREE.Mesh(bollardCapGeo, darkIronMat);
        cap.position.set(bx, 0.25, side * 4.18);
        this.root.add(cap);

        const rope = new THREE.Mesh(ropeLoopGeo, ropeMat);
        rope.rotation.x = Math.PI / 2;
        rope.position.set(bx, 0.09, side * 4.18);
        this.root.add(rope);
      }

      for (const lx of [-6.6, 6.6]) {
        const ring = new THREE.Mesh(buoyGeo, lifeRingMat);
        ring.position.set(lx, -0.52, side * 4.35);
        this.root.add(ring);
      }
    }

    // Streamlined curved dark navy lower hull strictly below y = -0.06
    const belly = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 3.6, 20.8, 20), darkHullMat);
    belly.rotation.z = Math.PI / 2;
    belly.scale.set(0.25, 1, 1); // y_max = -1.2 + 4.2*0.25 = -0.15 <= -0.06
    belly.position.set(0, -1.2, 0);
    this.root.add(belly);

    // Bow & Stern Boxes offset to y = -0.508 to avoid coplanar y=0 z-fighting
    const bow = new THREE.Mesh(new THREE.BoxGeometry(4.0, 1.0, 5.2), navyMat);
    bow.position.set(12.0, -0.508, 0);
    bow.receiveShadow = true;
    bow.castShadow = true;
    this.root.add(bow);
    this.floorMeshes.push(bow);

    const stern = new THREE.Mesh(new THREE.BoxGeometry(4.0, 1.0, 5.2), navyMat);
    stern.position.set(-12.0, -0.508, 0);
    stern.receiveShadow = true;
    stern.castShadow = true;
    this.root.add(stern);
    this.floorMeshes.push(stern);

    // Bow/stern yellow edge trim strips (strictly flush on top of bow/stern y=-0.008)
    const endTrimGeo = new THREE.BoxGeometry(3.8, 0.016, 0.18);
    for (const ex of [-12.0, 12.0]) {
      for (const side of [-1, 1]) {
        const trim = new THREE.Mesh(endTrimGeo, yellowMat);
        trim.position.set(ex, 0.0, side * 2.48);
        trim.receiveShadow = true;
        this.root.add(trim);
      }
    }

    // Streamlined curved bow lower hull & nose dome (y_max <= -0.08 <= -0.06)
    const bowLowerHull = new THREE.Mesh(new THREE.CylinderGeometry(2.55, 2.2, 4.0, 16), darkHullMat);
    bowLowerHull.rotation.z = Math.PI / 2;
    bowLowerHull.scale.set(0.35, 1, 1); // y_max = -1.0 + 2.55*0.35 = -0.107 <= -0.06
    bowLowerHull.position.set(12.0, -1.0, 0);
    this.root.add(bowLowerHull);

    const bowNose = new THREE.Mesh(new THREE.SphereGeometry(2.52, 18, 14), darkHullMat);
    bowNose.scale.set(1.15, 0.21, 1.0); // y_max = -0.64 + 2.52*0.21 = -0.11 <= -0.06
    bowNose.position.set(13.9, -0.64, 0);
    bowNose.castShadow = true;
    this.root.add(bowNose);

    const bowNoseCap = new THREE.Mesh(new THREE.SphereGeometry(1.15, 14, 10), yellowMat);
    bowNoseCap.scale.set(1.2, 0.32, 0.9); // y_max = -0.78 + 0.368 = -0.41 <= -0.06
    bowNoseCap.position.set(15.65, -0.78, 0);
    this.root.add(bowNoseCap);

    // Twin submerged bow diving hydroplanes (strictly below y = -0.06)
    const hydroplaneGeo = new THREE.BoxGeometry(1.65, 0.14, 1.75);
    for (const side of [-1, 1]) {
      const fin = new THREE.Mesh(hydroplaneGeo, navyMat);
      fin.position.set(12.35, -0.78, side * 3.15);
      fin.rotation.y = side * -0.22;
      fin.rotation.x = side * 0.06;
      this.root.add(fin);

      const finTip = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.15, 0.18), yellowMat);
      finTip.position.set(12.15, -0.78, side * 3.96);
      finTip.rotation.y = side * -0.22;
      this.root.add(finTip);
    }

    // Streamlined curved stern lower hull & tapered tail cone (y_max <= -0.08 <= -0.06)
    const sternLowerHull = new THREE.Mesh(new THREE.CylinderGeometry(2.55, 2.1, 4.0, 16), darkHullMat);
    sternLowerHull.rotation.z = Math.PI / 2;
    sternLowerHull.scale.set(0.35, 1, 1);
    sternLowerHull.position.set(-12.0, -1.0, 0);
    this.root.add(sternLowerHull);

    const sternCone = new THREE.Mesh(new THREE.ConeGeometry(2.35, 3.0, 16), darkHullMat);
    sternCone.rotation.z = Math.PI / 2;
    sternCone.scale.set(0.24, 1, 1.04); // y_max = -0.68 + 2.35*0.24 = -0.116 <= -0.06
    sternCone.position.set(-14.3, -0.68, 0);
    this.root.add(sternCone);

    // Stern stabilizer planes & rudder fin (kept strictly below y = -0.06)
    const sternRudder = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.9, 0.14), navyMat);
    sternRudder.position.set(-14.8, -0.72, 0); // top = -0.27 <= -0.06
    this.root.add(sternRudder);
    for (const side of [-1, 1]) {
      const sternFin = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.14, 1.45), navyMat);
      sternFin.position.set(-14.6, -0.74, side * 1.45);
      this.root.add(sternFin);
    }

    // Spinning brass propeller at x = -15.6 with hub & foaming wake rings
    const propGroup = new THREE.Group();
    propGroup.position.set(-15.6, -0.72, 0);
    const propHub = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.55, 12), brassMat);
    propHub.rotation.z = Math.PI / 2;
    propHub.position.x = -0.18;
    propGroup.add(propHub);
    const propBladeGeo = new THREE.BoxGeometry(0.1, 1.25, 0.36);
    for (let i = 0; i < 4; i++) {
      const blade = new THREE.Mesh(propBladeGeo, brassMat);
      blade.rotation.x = (i * Math.PI) / 4;
      blade.rotation.y = 0.25;
      propGroup.add(blade);
    }
    this.root.add(propGroup);
    this.subPropeller = propGroup;

    for (let w = 0; w < 2; w++) {
      const wakeMesh = new THREE.Mesh(
        new THREE.RingGeometry(0.65, 1.55, 22),
        new THREE.MeshBasicMaterial({
          color: 0xffffff,
          transparent: true,
          opacity: 0.45,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      wakeMesh.rotation.x = -Math.PI / 2;
      wakeMesh.position.set(-16.2 - w * 1.1, -1.12, 0);
      this.root.add(wakeMesh);
      this.subWakeRings.push(wakeMesh);
    }

    // Central Conning Tower: Box (4.4 x 2.9 x 3.4) at (0, 1.45, 0) (top y = 2.9)
    const tower = new THREE.Mesh(new THREE.BoxGeometry(4.4, 2.9, 3.4), navyMat);
    tower.position.set(0, 1.45, 0);
    tower.castShadow = true;
    tower.receiveShadow = true;
    this.root.add(tower);
    this.floorMeshes.push(tower);

    const towerBand = new THREE.Mesh(new THREE.BoxGeometry(4.46, 0.48, 3.46), yellowMat);
    towerBand.position.set(0, 1.72, 0);
    this.root.add(towerBand);

    // Angled bridge windows with warm glowing cabin interior
    const bridgeBacking = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.52, 2.4), cabinGlowMat);
    bridgeBacking.position.set(2.14, 2.38, 0);
    this.root.add(bridgeBacking);

    const bridgeVisor = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.1, 2.75), darkHullMat);
    bridgeVisor.position.set(2.28, 2.66, 0);
    bridgeVisor.rotation.z = -0.18;
    this.root.add(bridgeVisor);

    const frontPaneGeo = new THREE.BoxGeometry(0.08, 0.46, 0.68);
    for (const pz of [-0.82, 0, 0.82]) {
      const pane = new THREE.Mesh(frontPaneGeo, glassMat);
      pane.position.set(2.22, 2.38, pz);
      pane.rotation.z = -0.16;
      this.root.add(pane);
    }

    // Side cabin portholes & glowing bridge strip + port/starboard nav lights
    const portholeFrameGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.1, 14);
    const portholeGlassGeo = new THREE.CylinderGeometry(0.23, 0.23, 0.12, 12);
    const sideCabinWinGeo = new THREE.BoxGeometry(1.15, 0.38, 0.08);
    for (const side of [-1, 1]) {
      const cabinGlow = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.3, 0.06), cabinGlowMat);
      cabinGlow.position.set(0.95, 2.38, side * 1.69);
      this.root.add(cabinGlow);

      const sideWin = new THREE.Mesh(sideCabinWinGeo, glassMat);
      sideWin.position.set(0.95, 2.38, side * 1.72);
      this.root.add(sideWin);

      for (const px of [-1.2, 0, 1.2]) {
        const frame = new THREE.Mesh(portholeFrameGeo, brassMat);
        frame.rotation.x = Math.PI / 2;
        frame.position.set(px, 1.72, side * 1.74);
        this.root.add(frame);

        const glass = new THREE.Mesh(portholeGlassGeo, glassMat);
        glass.rotation.x = Math.PI / 2;
        glass.position.set(px, 1.72, side * 1.75);
        this.root.add(glass);
      }

      // Port (red, -Z) and Starboard (green, +Z) navigation lights
      const navColor = side < 0 ? 0xff3b5c : 0x2ee67a;
      const navMat = new THREE.MeshStandardMaterial({
        color: navColor,
        emissive: navColor,
        emissiveIntensity: 1.4,
        roughness: 0.2,
      });
      const navBox = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.24, 0.18), darkHullMat);
      navBox.position.set(0.95, 2.66, side * 1.76);
      this.root.add(navBox);

      const navBulb = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), navMat);
      navBulb.position.set(1.06, 2.66, side * 1.82);
      this.root.add(navBulb);
    }

    // Brass ladder & grab rails along tower
    const rungGeo = new THREE.CylinderGeometry(0.03, 0.03, 0.72, 6);
    for (const side of [-1, 1]) {
      for (const rx of [-2.22, 2.22]) {
        // Side rails for ladder
        const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.95, 6), brassMat);
        rail.position.set(rx, 2.38, side * 0.36);
        this.root.add(rail);
      }
      // Grab rail along side of tower
      const grabBar = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 3.6, 8), brassMat);
      grabBar.rotation.z = Math.PI / 2;
      grabBar.position.set(0, 1.25, side * 1.74);
      this.root.add(grabBar);
    }
    for (const ry of [2.05, 2.32, 2.58, 2.82]) {
      for (const rx of [-2.22, 2.22]) {
        const rung = new THREE.Mesh(rungGeo, brassMat);
        rung.rotation.x = Math.PI / 2;
        rung.position.set(rx, ry, 0);
        this.root.add(rung);
      }
    }

    // West & East Upper Steps: Box (1.0 x 1.9 x 2.8) at (±2.55, 0.95, 0) (top y = 1.9)
    // West & East Lower Steps: Box (1.1 x 0.9 x 2.8) at (±3.4, 0.45, 0) (top y = 0.9)
    const lowerStepGeo = new THREE.BoxGeometry(1.1, 0.9, 2.8);
    const lowerTreadGeo = new THREE.BoxGeometry(1.06, 0.05, 2.74);
    const upperStepGeo = new THREE.BoxGeometry(1.0, 1.9, 2.8);
    const upperTreadGeo = new THREE.BoxGeometry(0.96, 0.05, 2.74);

    for (const side of [-1, 1]) {
      const lowerStep = new THREE.Mesh(lowerStepGeo, navyMat);
      lowerStep.position.set(side * 3.4, 0.45, 0);
      lowerStep.castShadow = true;
      lowerStep.receiveShadow = true;
      this.root.add(lowerStep);
      this.floorMeshes.push(lowerStep);

      const lowerTread = new THREE.Mesh(lowerTreadGeo, chevronMat);
      lowerTread.position.set(side * 3.4, 0.878, 0);
      lowerTread.receiveShadow = true;
      this.root.add(lowerTread);

      const upperStep = new THREE.Mesh(upperStepGeo, navyMat);
      upperStep.position.set(side * 2.55, 0.95, 0);
      upperStep.castShadow = true;
      upperStep.receiveShadow = true;
      this.root.add(upperStep);
      this.floorMeshes.push(upperStep);

      const upperTread = new THREE.Mesh(upperTreadGeo, chevronMat);
      upperTread.position.set(side * 2.55, 1.878, 0);
      upperTread.receiveShadow = true;
      this.root.add(upperTread);
    }

    // Telescopic periscope + rotating radar dish + whip antennas + warning beacons on tower top (y=2.9)
    const periscope = new THREE.Group();
    periscope.position.set(0.45, 2.9, 0);
    const periLower = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.19, 0.55, 12), darkHullMat);
    periLower.position.y = 0.275;
    const periUpper = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.72, 12), brassMat);
    periUpper.position.y = 0.82;
    const periHead = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.22, 0.24), yellowMat);
    periHead.position.set(0.15, 1.15, 0);
    const periLens = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.08, 12), glassMat);
    periLens.rotation.z = Math.PI / 2;
    periLens.position.set(0.39, 1.15, 0);
    periscope.add(periLower, periUpper, periHead, periLens);
    this.root.add(periscope);
    this.subPeriscope = periscope;

    const radarGroup = new THREE.Group();
    radarGroup.position.set(-0.9, 2.9, 0);
    const radarMast = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 0.85, 10), darkIronMat);
    radarMast.position.y = 0.425;
    const radarBar = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.18, 0.92), yellowMat);
    radarBar.position.y = 0.88;
    const radarDish = new THREE.Mesh(
      new THREE.CylinderGeometry(0.34, 0.14, 0.18, 12),
      brassMat
    );
    radarDish.rotation.z = Math.PI / 2;
    radarDish.position.set(0.12, 0.88, 0);
    radarGroup.add(radarMast, radarBar, radarDish);
    this.root.add(radarGroup);
    this.subRadar = radarGroup;

    // Slim whip antennas
    const whipGeo = new THREE.CylinderGeometry(0.014, 0.028, 1.65, 6);
    for (const wz of [-1.25, 1.25]) {
      const whip = new THREE.Mesh(whipGeo, darkIronMat);
      whip.position.set(-1.75, 2.9 + 0.825, wz);
      whip.rotation.z = 0.12;
      this.root.add(whip);
    }

    // Warning beacons & pulsing siren halos
    for (const bx of [-1.65, 1.65]) {
      const beaconMat = new THREE.MeshStandardMaterial({
        color: 0xff4d6d,
        emissive: 0xff2a55,
        emissiveIntensity: 0.25,
        roughness: 0.2,
      });
      const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.24, 12), beaconMat);
      beacon.position.set(bx, 3.02, 1.25);
      this.root.add(beacon);
      this.subBeacons.push(beaconMat);

      const halo = new THREE.Mesh(
        new THREE.SphereGeometry(0.46, 12, 10),
        new THREE.MeshBasicMaterial({
          color: 0xff3b5c,
          transparent: true,
          opacity: 0,
          depthWrite: false,
        })
      );
      halo.position.set(bx, 3.05, 1.25);
      halo.visible = false;
      this.root.add(halo);
      this.subSirenHalos.push(halo);
    }

    // Ocean & horizon: 32x32 animated sunlit wave surface (190x190)
    const oceanGeo = new THREE.PlaneGeometry(190, 190, 32, 32);
    oceanGeo.rotateX(-Math.PI / 2);
    const posAttr = oceanGeo.attributes.position as THREE.BufferAttribute;
    this.subOceanBaseY = new Float32Array(posAttr.count);
    for (let i = 0; i < posAttr.count; i++) {
      this.subOceanBaseY[i] = posAttr.getY(i);
    }

    const oceanMat = new THREE.MeshPhysicalMaterial({
      color: 0x16bdd4,
      roughness: 0.14,
      metalness: 0.08,
      clearcoat: 0.88,
      clearcoatRoughness: 0.1,
      transparent: true,
      opacity: 0.82,
    });
    const oceanMesh = new THREE.Mesh(oceanGeo, oceanMat);
    oceanMesh.position.set(0, -1.2, 0);
    oceanMesh.receiveShadow = true;
    this.root.add(oceanMesh);
    this.subOceanMesh = oceanMesh;
    this.subWaterPlane = oceanMesh;

    const deepFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(240, 240),
      new THREE.MeshBasicMaterial({ color: 0x074157 })
    );
    deepFloor.rotation.x = -Math.PI / 2;
    deepFloor.position.y = -7.2;
    this.root.add(deepFloor);

    // Wider scaled hull foam ring: RingGeometry(11.6, 12.8, 44) scaled (1.24, 0.43, 1)
    const foamMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.54,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const foam = new THREE.Mesh(new THREE.RingGeometry(11.6, 12.8, 44), foamMat);
    foam.rotation.x = -Math.PI / 2;
    foam.scale.set(1.24, 0.43, 1);
    foam.position.set(0, -1.16, 0);
    this.root.add(foam);
    this.subFoamRing = foam;

    // Gently bobbing distant red/white channel buoys
    const buoyBaseGeo = new THREE.CylinderGeometry(0.58, 0.68, 0.52, 12);
    const buoyMidGeo = new THREE.CylinderGeometry(0.42, 0.54, 0.52, 12);
    const buoyTopGeo = new THREE.CylinderGeometry(0.12, 0.24, 0.65, 10);
    const buoyLightGeo = new THREE.SphereGeometry(0.18, 10, 8);
    const buoyWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf4f8fc, roughness: 0.5 });
    const buoyRedMat = new THREE.MeshStandardMaterial({ color: 0xef476f, roughness: 0.45 });
    const buoyLightMat = new THREE.MeshStandardMaterial({
      color: 0xffd166,
      emissive: 0xffb703,
      emissiveIntensity: 1.1,
    });

    const buoyCoords: Array<[number, number]> = [
      [-26, -18],
      [25, -20],
      [-30, 14],
      [29, 15],
      [4, -32],
    ];
    buoyCoords.forEach(([bx, bz], idx) => {
      const bg = new THREE.Group();
      const b1 = new THREE.Mesh(buoyBaseGeo, buoyRedMat);
      b1.position.y = 0.05;
      const b2 = new THREE.Mesh(buoyMidGeo, buoyWhiteMat);
      b2.position.y = 0.55;
      const b3 = new THREE.Mesh(buoyTopGeo, buoyRedMat);
      b3.position.y = 1.08;
      const b4 = new THREE.Mesh(buoyLightGeo, buoyLightMat);
      b4.position.y = 1.48;
      bg.add(b1, b2, b3, b4);
      bg.position.set(bx, -1.2, bz);
      this.root.add(bg);
      this.subBuoys.push({
        group: bg,
        baseY: -1.2,
        phase: idx * 1.4,
        bobAmp: 0.14,
        bobSpeed: 1.9,
        tiltAmp: 0.1,
      });
    });

    // Distant rocky sea-stacks / islands with warm coastal lighthouse silhouettes
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x455a64, roughness: 0.88 });
    const turfMat = new THREE.MeshStandardMaterial({ color: 0x56a36b, roughness: 0.84 });
    const lighthouseRedMat = new THREE.MeshStandardMaterial({ color: 0xe63946, roughness: 0.55 });
    const lighthouseWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.6 });
    const lanternMat = new THREE.MeshStandardMaterial({
      color: 0xffe08a,
      emissive: 0xffb703,
      emissiveIntensity: 1.35,
    });

    const islandSpecs: Array<{ x: number; z: number; r: number; h: number; lighthouse?: boolean }> = [
      { x: -58, z: -62, r: 9.5, h: 12, lighthouse: true },
      { x: 64, z: -72, r: 12, h: 14, lighthouse: true },
      { x: -16, z: -84, r: 14, h: 18 },
      { x: 32, z: -92, r: 11, h: 21 },
      { x: -82, z: -18, r: 10, h: 13 },
      { x: 84, z: -22, r: 11, h: 15 },
    ];
    for (let i = 0; i < islandSpecs.length; i++) {
      const isl = islandSpecs[i];
      const ig = new THREE.Group();
      ig.position.set(isl.x, -3.5, isl.z);

      const baseRock = new THREE.Mesh(new THREE.ConeGeometry(isl.r, isl.h, 7), rockMat);
      baseRock.position.y = isl.h * 0.45;
      baseRock.rotation.y = i * 1.1;
      ig.add(baseRock);

      const sideSpire = new THREE.Mesh(
        new THREE.ConeGeometry(isl.r * 0.58, isl.h * 0.72, 6),
        rockMat
      );
      sideSpire.position.set(isl.r * 0.52, isl.h * 0.3, isl.r * 0.28);
      ig.add(sideSpire);

      if (isl.lighthouse) {
        const shelf = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 4.2, 2.2, 8), turfMat);
        shelf.position.set(-isl.r * 0.28, 3.2, 2.2);
        ig.add(shelf);

        const lhBase = new THREE.Mesh(
          new THREE.CylinderGeometry(0.95, 1.35, 3.2, 10),
          lighthouseWhiteMat
        );
        lhBase.position.set(-isl.r * 0.28, 5.8, 2.2);
        const lhBand = new THREE.Mesh(
          new THREE.CylinderGeometry(0.8, 0.96, 2.4, 10),
          lighthouseRedMat
        );
        lhBand.position.set(-isl.r * 0.28, 8.6, 2.2);
        const lhLantern = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 1.1, 10), lanternMat);
        lhLantern.position.set(-isl.r * 0.28, 10.35, 2.2);
        const lhRoof = new THREE.Mesh(new THREE.ConeGeometry(1.05, 1.1, 10), lighthouseRedMat);
        lhRoof.position.set(-isl.r * 0.28, 11.45, 2.2);
        ig.add(lhBase, lhBand, lhLantern, lhRoof);
      }

      this.root.add(ig);
    }

    // Drifting sunlit cumulus clouds
    const cloudMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.92,
      metalness: 0.0,
    });
    const puffGeo = new THREE.SphereGeometry(2.6, 10, 8);
    for (let i = 0; i < 12; i++) {
      const cg = new THREE.Group();
      const puffs = 3 + (i % 3);
      for (let p = 0; p < puffs; p++) {
        const puff = new THREE.Mesh(puffGeo, cloudMat);
        const sc = 0.85 + ((i + p) % 3) * 0.38;
        puff.scale.set(1.45 * sc, 0.72 * sc, 1.08 * sc);
        puff.position.set((p - 1) * 2.7, (p % 2) * 0.8, ((i + p) % 2 - 0.5) * 1.4);
        cg.add(puff);
      }
      cg.position.set(
        -95 + (i / 12) * 190,
        21 + (i % 4) * 3.5,
        -48 - (i % 5) * 14
      );
      this.root.add(cg);
      this.subClouds.push({
        group: cg,
        speed: 1.6 + (i % 4) * 0.45,
        span: 105,
        zRange: 60,
      });
    }
  }

  private updateSubmarine(hazard: HazardSnapshot | null, dt: number, time: number): void {
    const waterLevel = hazard?.map === 'submarine' ? hazard.waterLevel : -1.2;
    const rising = hazard?.map === 'submarine' ? hazard.rising : false;

    if (this.subWaterPlane) {
      this.subWaterPlane.position.y += (waterLevel - this.subWaterPlane.position.y) * Math.min(1, dt * 12);
    }
    if (this.subFoamRing && this.subWaterPlane) {
      this.subFoamRing.position.y = this.subWaterPlane.position.y + 0.04;
      const pulse = 1 + Math.sin(time * 2.5) * 0.025;
      this.subFoamRing.scale.set(1.24 * pulse, 0.43 * pulse, 1);
      this.subFoamRing.visible = this.subWaterPlane.position.y < 0.35;
    }
    if (this.subWaterPlane) {
      for (let i = 0; i < this.subWakeRings.length; i++) {
        const ring = this.subWakeRings[i];
        const phase = (time * 1.7 + i * 0.5) % 1;
        ring.position.y = this.subWaterPlane.position.y + 0.05;
        ring.position.x = -16.1 - phase * 2.4;
        ring.scale.setScalar(0.75 + phase * 1.15);
        (ring.material as THREE.MeshBasicMaterial).opacity = (1 - phase) * 0.52;
        ring.visible = this.subWaterPlane.position.y < -0.15;
      }
    }

    const wy = this.subWaterPlane ? this.subWaterPlane.position.y : -1.2;
    for (const buoy of this.subBuoys) {
      const bob = Math.sin(time * buoy.bobSpeed + buoy.phase) * buoy.bobAmp;
      buoy.group.position.y = wy + bob;
      buoy.group.rotation.z = Math.sin(time * 1.5 + buoy.phase) * buoy.tiltAmp;
      buoy.group.rotation.x = Math.cos(time * 1.3 + buoy.phase) * buoy.tiltAmp * 0.7;
    }

    for (const cloud of this.subClouds) {
      cloud.group.position.x += cloud.speed * dt;
      if (cloud.group.position.x > cloud.span) {
        cloud.group.position.x = -cloud.span;
      }
    }

    this.waveAccum += dt;
    if (this.waveAccum >= 0.033 && this.subOceanMesh && this.subOceanBaseY) {
      this.waveAccum %= 0.033;
      const geo = this.subOceanMesh.geometry;
      const pos = geo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const z = pos.getZ(i);
        const wave =
          Math.sin(x * 0.24 + time * 2.1) * 0.16 +
          Math.cos(z * 0.28 + time * 1.7) * 0.14;
        pos.setY(i, this.subOceanBaseY[i] + wave);
      }
      pos.needsUpdate = true;
      geo.computeVertexNormals();
    }

    if (this.subPeriscope) {
      this.subPeriscope.rotation.y = Math.sin(time * 0.85) * 1.15;
    }
    if (this.subRadar) {
      this.subRadar.rotation.y = time * 2.2;
    }
    if (this.subPropeller) {
      this.subPropeller.rotation.x = time * 9.5;
    }

    for (let i = 0; i < this.subBeacons.length; i++) {
      const mat = this.subBeacons[i];
      const halo = this.subSirenHalos[i];
      if (rising) {
        const flash = 0.5 + 0.5 * Math.sin(time * 12 + i * Math.PI);
        mat.emissiveIntensity = 0.4 + flash * 1.8;
        if (halo) {
          halo.visible = true;
          halo.scale.setScalar(0.85 + flash * 0.65);
          (halo.material as THREE.MeshBasicMaterial).opacity = 0.18 + flash * 0.32;
        }
      } else {
        mat.emissiveIntensity = 0.22;
        if (halo) halo.visible = false;
      }
    }
  }

  // =========================================================================
  // MAP 2: ICEBERG (Expanded Center R=6.2, 6 Outer R=4.4 @ Ring 9.8)
  // =========================================================================
  private buildIceberg(): void {
    const { map: snowTex, bumpMap: snowBumpTex } = this.createSnowCrystalTextures();
    const crackTex = this.createIceCrackTexture();
    const auroraTex = this.createAuroraTexture();

    // Dark glassy Arctic ocean (220x220)
    const oceanGeo = new THREE.PlaneGeometry(220, 220, 28, 28);
    oceanGeo.rotateX(-Math.PI / 2);
    const oceanPos = oceanGeo.attributes.position as THREE.BufferAttribute;
    this.iceOceanBaseY = new Float32Array(oceanPos.count);
    for (let i = 0; i < oceanPos.count; i++) {
      this.iceOceanBaseY[i] = oceanPos.getY(i);
    }

    const oceanMat = new THREE.MeshPhysicalMaterial({
      color: 0x084f73,
      roughness: 0.15,
      metalness: 0.14,
      clearcoat: 0.85,
      clearcoatRoughness: 0.12,
    });
    const ocean = new THREE.Mesh(oceanGeo, oceanMat);
    ocean.position.y = -3.2;
    ocean.receiveShadow = true;
    this.root.add(ocean);
    this.iceOceanMesh = ocean;

    // Shimmering translucent Aurora Borealis ribbon across upper northern sky
    this.iceAuroraMat = new THREE.MeshBasicMaterial({
      map: auroraTex,
      transparent: true,
      opacity: 0.68,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const auroraGeo = new THREE.CylinderGeometry(96, 102, 26, 28, 1, true, Math.PI * 0.62, Math.PI * 0.76);
    const auroraRibbon = new THREE.Mesh(auroraGeo, this.iceAuroraMat);
    auroraRibbon.position.set(0, 32, -8);
    auroraRibbon.rotation.z = 0.08;
    this.root.add(auroraRibbon);

    // Majestic snow-capped polar mountain peaks encircling the horizon (r >= 64m)
    const mtnIceMat = new THREE.MeshStandardMaterial({
      color: 0x628fb2,
      roughness: 0.65,
      metalness: 0.05,
    });
    const snowCapMat = new THREE.MeshStandardMaterial({
      color: 0xf4fbff,
      roughness: 0.42,
    });

    for (let i = 0; i < 16; i++) {
      const angle = (i / 16) * Math.PI * 2 + 0.12;
      const dist = 66 + (i % 3) * 14;
      const h = 16 + (i % 4) * 6.5;
      const r = 9.5 + (i % 3) * 3.2;

      const peakGroup = new THREE.Group();
      peakGroup.position.set(Math.cos(angle) * dist, -3.5, Math.sin(angle) * dist);
      peakGroup.rotation.y = i * 0.85;

      const base = new THREE.Mesh(new THREE.ConeGeometry(r, h, 5), mtnIceMat);
      base.position.y = h * 0.46;
      peakGroup.add(base);

      const cap = new THREE.Mesh(new THREE.ConeGeometry(r * 0.56, h * 0.54, 5), snowCapMat);
      cap.position.y = h * 0.72;
      peakGroup.add(cap);

      this.root.add(peakGroup);
    }

    // Polar Vista props at radius >= 28m (well clear of 14.2m outer floes)
    const shelfMat = new THREE.MeshStandardMaterial({
      map: snowTex,
      roughness: 0.42,
      metalness: 0.04,
    });
    const shelfWallMat = new THREE.MeshStandardMaterial({
      color: 0x2f8eb8,
      roughness: 0.3,
      metalness: 0.08,
    });
    const snowWhiteMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82 });
    const carrotMat = new THREE.MeshStandardMaterial({ color: 0xff7b00, roughness: 0.6 });
    const coalMat = new THREE.MeshStandardMaterial({ color: 0x222630, roughness: 0.4 });
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x8d5832, roughness: 0.78 });
    const pineMat = new THREE.MeshStandardMaterial({ color: 0x216b4a, roughness: 0.82 });
    const roofRedMat = new THREE.MeshStandardMaterial({ color: 0xd64550, roughness: 0.55 });
    const scarfColors = [0xff595e, 0x38b6ff, 0x8ac926, 0xffca3a];

    // Gently bobbing drift-ice chunks at r = 28..52m
    const driftGeo = new THREE.CylinderGeometry(1.7, 1.3, 0.7, 6);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + 0.35;
      const d = 28 + (i % 4) * 6;
      const chunk = new THREE.Mesh(driftGeo, shelfMat);
      chunk.scale.set(0.75 + (i % 3) * 0.32, 0.85, 0.8 + ((i + 1) % 3) * 0.28);
      chunk.position.set(Math.cos(a) * d, -3.1, Math.sin(a) * d);
      chunk.rotation.y = i * 0.7;
      this.root.add(chunk);
      this.iceDriftProps.push({
        group: chunk,
        baseY: -3.1,
        phase: i * 1.1,
        bobAmp: 0.11,
        bobSpeed: 1.5,
        tiltAmp: 0.04,
      });
    }

    // Helper for snow-dusted spruce pines
    const buildPine = (x: number, y: number, z: number, scale: number): THREE.Group => {
      const tg = new THREE.Group();
      tg.position.set(x, y, z);
      tg.scale.setScalar(scale);
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 0.9, 6), woodMat);
      trunk.position.y = 0.45;
      tg.add(trunk);
      for (let tier = 0; tier < 3; tier++) {
        const cone = new THREE.Mesh(
          new THREE.ConeGeometry(0.92 - tier * 0.2, 1.05, 7),
          pineMat
        );
        cone.position.y = 1.0 + tier * 0.68;
        tg.add(cone);

        const capSnow = new THREE.Mesh(
          new THREE.ConeGeometry(0.68 - tier * 0.15, 0.52, 7),
          snowWhiteMat
        );
        capSnow.position.y = 1.24 + tier * 0.68;
        tg.add(capSnow);
      }
      return tg;
    };

    // Distant wooden arctic research lighthouse/outpost + signpost on NE ice shelf (r ~ 34m)
    const outpostPos = new THREE.Vector3(21, -2.35, -27); // r = 34.2m >= 28m
    const outpostShelf = new THREE.Mesh(new THREE.CylinderGeometry(4.6, 5.2, 1.8, 7), shelfWallMat);
    outpostShelf.position.set(outpostPos.x, -3.25, outpostPos.z);
    const outpostSnow = new THREE.Mesh(new THREE.CylinderGeometry(4.65, 4.6, 0.36, 7), shelfMat);
    outpostSnow.position.set(outpostPos.x, -2.25, outpostPos.z);
    this.root.add(outpostShelf, outpostSnow);

    const outpost = new THREE.Group();
    outpost.position.set(outpostPos.x, -2.07, outpostPos.z);
    outpost.lookAt(0, -2.07, 0);

    const cabin = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.9, 2.2), woodMat);
    cabin.position.set(-0.6, 0.95, 0);
    const cabinRoof = new THREE.Mesh(new THREE.ConeGeometry(2.15, 1.15, 4), roofRedMat);
    cabinRoof.rotation.y = Math.PI / 4;
    cabinRoof.position.set(-0.6, 2.45, 0);
    const cabinSnowRoof = new THREE.Mesh(new THREE.ConeGeometry(1.75, 0.72, 4), snowWhiteMat);
    cabinSnowRoof.rotation.y = Math.PI / 4;
    cabinSnowRoof.position.set(-0.6, 2.75, 0);

    this.iceBeaconMat = new THREE.MeshStandardMaterial({
      color: 0xffd166,
      emissive: 0xffa600,
      emissiveIntensity: 1.5,
    });
    const cabinWin = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.65, 0.1), this.iceBeaconMat);
    cabinWin.position.set(-0.6, 1.05, 1.12);

    // Wooden lighthouse tower next to cabin
    const towerBase = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.95, 3.8, 8), woodMat);
    towerBase.position.set(1.35, 1.9, -0.35);
    const towerLantern = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.58, 0.9, 8), this.iceBeaconMat);
    towerLantern.position.set(1.35, 4.2, -0.35);
    const towerRoof = new THREE.Mesh(new THREE.ConeGeometry(0.88, 0.9, 8), roofRedMat);
    towerRoof.position.set(1.35, 5.05, -0.35);

    // Wooden arctic signpost
    const postPole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 1.75, 6), woodMat);
    postPole.position.set(-2.6, 0.85, 1.2);
    const signBoard = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.36, 0.1), woodMat);
    signBoard.position.set(-2.4, 1.45, 1.2);
    signBoard.rotation.z = 0.08;

    outpost.add(cabin, cabinRoof, cabinSnowRoof, cabinWin, towerBase, towerLantern, towerRoof, postPole, signBoard);
    outpost.add(buildPine(-2.5, 0, -1.3, 1.1));
    outpost.add(buildPine(2.5, 0, 1.1, 0.9));
    this.root.add(outpost);

    // Distant ice shelves with snow-dusted spruce pines & cheering snowmen (r >= 29m)
    const shelfAngles = [2.25, 3.15, 4.0, 5.65];
    shelfAngles.forEach((angle, idx) => {
      const dist = 33 + (idx % 2) * 5;
      const sx = Math.cos(angle) * dist;
      const sz = Math.sin(angle) * dist;

      const sWall = new THREE.Mesh(new THREE.CylinderGeometry(3.1, 3.6, 1.7, 6), shelfWallMat);
      sWall.position.set(sx, -3.25, sz);
      const sCap = new THREE.Mesh(new THREE.CylinderGeometry(3.15, 3.1, 0.34, 6), shelfMat);
      sCap.position.set(sx, -2.28, sz);
      this.root.add(sWall, sCap);

      this.root.add(buildPine(sx - 1.2, -2.1, sz - 0.8, 1.05));
      if (idx % 2 === 0) {
        this.root.add(buildPine(sx + 1.35, -2.1, sz - 0.5, 0.82));
      }

      // Cheering snowman
      const snowman = new THREE.Group();
      snowman.position.set(sx + 0.3, -2.1, sz + 0.6);
      snowman.lookAt(0, -2.1, 0);

      const bottom = new THREE.Mesh(new THREE.SphereGeometry(0.56, 12, 10), snowWhiteMat);
      bottom.position.y = 0.45;
      const mid = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 10), snowWhiteMat);
      mid.position.y = 1.16;
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 10), snowWhiteMat);
      head.position.y = 1.72;
      const nose = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.26, 6), carrotMat);
      nose.rotation.x = Math.PI / 2;
      nose.position.set(0, 1.72, 0.36);
      const scarf = new THREE.Mesh(
        new THREE.TorusGeometry(0.29, 0.065, 6, 14),
        new THREE.MeshStandardMaterial({
          color: scarfColors[idx % scarfColors.length],
          roughness: 0.78,
        })
      );
      scarf.rotation.x = Math.PI / 2;
      scarf.position.y = 1.46;
      snowman.add(bottom, mid, head, nose, scarf);

      for (const side of [-1, 1]) {
        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.042, 6, 6), coalMat);
        eye.position.set(side * 0.11, 1.79, 0.27);
        snowman.add(eye);

        const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.58, 5), woodMat);
        arm.position.set(side * 0.52, 1.38, 0.08);
        arm.rotation.z = side * -0.85;
        snowman.add(arm);
      }

      this.root.add(snowman);
      this.iceDriftProps.push({
        group: snowman,
        baseY: -2.1,
        phase: idx * 1.7,
        bobAmp: 0.09,
        bobSpeed: 3.4,
        tiltAmp: 0.08,
      });
    });

    // Center Hex (id: 0, R=6.2) & 6 Outer Hexes (id: 1..6, R=4.4 @ ring 9.8)
    this.createIceTile(0, 0, 0, 6.2, snowTex, snowBumpTex, crackTex);
    for (let k = 0; k < 6; k++) {
      const a = (k * Math.PI) / 3;
      this.createIceTile(k + 1, Math.cos(a) * 9.8, Math.sin(a) * 9.8, 4.4, snowTex, snowBumpTex, crackTex);
    }

    // 220 falling snowflakes across 56x18x56
    const snowCount = 220;
    const positions = new Float32Array(snowCount * 3);
    for (let i = 0; i < snowCount; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 56;
      positions[i * 3 + 1] = -2.5 + Math.random() * 18;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 56;
    }
    const snowGeo = new THREE.BufferGeometry();
    snowGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const snowMat = new THREE.PointsMaterial({
      color: 0xffffff,
      size: 0.22,
      transparent: true,
      opacity: 0.88,
    });
    const snow = new THREE.Points(snowGeo, snowMat);
    this.root.add(snow);
    this.snowPoints = snow;
  }

  private createIceTile(
    id: number,
    x: number,
    z: number,
    radius: number,
    snowTex: THREE.CanvasTexture,
    snowBumpTex: THREE.CanvasTexture,
    crackTex: THREE.CanvasTexture
  ): void {
    const group = new THREE.Group();
    group.position.set(x, -0.7, z);

    const snowTopMat = new THREE.MeshPhysicalMaterial({
      map: snowTex,
      bumpMap: snowBumpTex,
      bumpScale: 0.018,
      roughness: 0.28,
      metalness: 0.02,
      clearcoat: 0.58,
      clearcoatRoughness: 0.22,
    });
    const upperGlacierMat = new THREE.MeshPhysicalMaterial({
      color: 0x4cc4f4,
      roughness: 0.18,
      metalness: 0.08,
      clearcoat: 0.75,
      transparent: true,
      opacity: 0.94,
    });
    const deepGlacierMat = new THREE.MeshPhysicalMaterial({
      color: 0x167aa6,
      roughness: 0.22,
      metalness: 0.1,
      clearcoat: 0.6,
    });

    // Crisp beveled snow crust cap flush at world y = 0.0 (local y = +0.70)
    const cap = new THREE.Mesh(
      new THREE.CylinderGeometry(radius, radius * 0.985, 0.24, 6),
      snowTopMat
    );
    cap.position.y = 0.58; // 0.58 + 0.12 = 0.70 -> world y = 0.0
    cap.receiveShadow = true;
    cap.castShadow = true;
    group.add(cap);

    // Subtle snow crust overhang rim just under the top edge
    const snowRim = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 1.015, radius * 0.975, 0.1, 6),
      snowTopMat
    );
    snowRim.position.y = 0.49; // strictly below top 0.70
    group.add(snowRim);

    // Stepped translucent deep-teal/cyan glacial ice cliff wall
    const cliff = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.975, radius * 0.89, 0.82, 6),
      upperGlacierMat
    );
    cliff.position.y = 0.03;
    cliff.receiveShadow = true;
    cliff.castShadow = true;
    group.add(cliff);

    // Submerged deep glacial keel & faceted icicle ledges extending down into ocean (world y=-3.4)
    const keel = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.89, radius * 0.68, 2.35, 6),
      deepGlacierMat
    );
    keel.position.y = -1.55;
    keel.receiveShadow = true;
    group.add(keel);

    const ledgeGeo = new THREE.ConeGeometry(radius * 0.22, 0.95, 5);
    for (let s = 0; s < 3; s++) {
      const la = (s * Math.PI * 2) / 3 + (id * 0.5);
      const ledge = new THREE.Mesh(ledgeGeo, upperGlacierMat);
      ledge.rotation.x = Math.PI;
      ledge.position.set(Math.cos(la) * radius * 0.82, -0.58, Math.sin(la) * radius * 0.82);
      group.add(ledge);
    }

    // Subtle turquoise subsurface waterline collar (sits at world y ~ -3.14)
    const collarGeo = new THREE.RingGeometry(radius * 0.82, radius * 1.15, 6);
    collarGeo.rotateX(-Math.PI / 2);
    collarGeo.rotateY(Math.PI / 6);
    const collar = new THREE.Mesh(
      collarGeo,
      new THREE.MeshBasicMaterial({
        color: 0x3ef0ff,
        transparent: true,
        opacity: 0.3,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    collar.position.y = -2.44; // -0.7 - 2.44 = -3.14 (right at Arctic ocean surface)
    group.add(collar);

    // Full-tile multi-branch jagged glowing ice crack overlay aligned to hex corners
    const crackGeo = new THREE.CircleGeometry(radius * 0.96, 6);
    crackGeo.rotateX(-Math.PI / 2);
    crackGeo.rotateY(Math.PI / 6);
    const crackMesh = new THREE.Mesh(
      crackGeo,
      new THREE.MeshBasicMaterial({
        map: crackTex,
        color: 0x00f5ff,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
      })
    );
    crackMesh.position.y = 0.715;
    crackMesh.visible = false;
    group.add(crackMesh);

    this.root.add(group);
    this.iceTiles.set(id, {
      id,
      baseX: x,
      baseZ: z,
      group,
      capMesh: cap,
      crackMesh,
      active: true,
    });
  }

  private updateIceberg(hazard: HazardSnapshot | null, dt: number, time: number): void {
    this.iceWaveAccum += dt;
    if (this.iceWaveAccum >= 0.045 && this.iceOceanMesh && this.iceOceanBaseY) {
      this.iceWaveAccum %= 0.045;
      const geo = this.iceOceanMesh.geometry;
      const pos = geo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const z = pos.getZ(i);
        pos.setY(
          i,
          this.iceOceanBaseY[i] +
            Math.sin(x * 0.16 + time * 1.4) * 0.1 +
            Math.cos(z * 0.18 + time * 1.2) * 0.09
        );
      }
      pos.needsUpdate = true;
    }

    for (const prop of this.iceDriftProps) {
      prop.group.position.y = prop.baseY + Math.sin(time * prop.bobSpeed + prop.phase) * prop.bobAmp;
      prop.group.rotation.z = Math.sin(time * 1.3 + prop.phase) * prop.tiltAmp;
    }

    if (this.iceAuroraMat) {
      this.iceAuroraMat.opacity = 0.56 + 0.18 * Math.sin(time * 0.65);
    }
    if (this.iceBeaconMat) {
      this.iceBeaconMat.emissiveIntensity = 1.15 + 0.55 * Math.sin(time * 2.1);
    }

    if (this.snowPoints) {
      const pos = this.snowPoints.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        let y = pos.getY(i) - dt * 1.45;
        let x = pos.getX(i) + Math.sin(time + i) * dt * 0.38;
        if (y < -2.5) {
          y = 15.5;
          x = (Math.random() - 0.5) * 56;
        }
        pos.setXY(i, x, y);
      }
      pos.needsUpdate = true;
    }

    if (hazard?.map !== 'iceberg') return;

    for (const tileState of hazard.tiles) {
      const visual = this.iceTiles.get(tileState.id);
      if (!visual) continue;

      if (tileState.state === 'gone') {
        visual.group.visible = false;
        visual.active = false;
        continue;
      }

      visual.group.visible = true;
      visual.active = tileState.state === 'solid' || tileState.state === 'shaking';

      if (tileState.state === 'shaking') {
        const jx = Math.sin(time * 42 + tileState.id) * 0.095;
        const jz = Math.cos(time * 37 + tileState.id) * 0.095;
        visual.group.position.set(visual.baseX + jx, -0.7, visual.baseZ + jz);
        visual.group.rotation.set(
          Math.sin(time * 30) * 0.045,
          0,
          Math.cos(time * 28) * 0.045
        );
        visual.crackMesh.visible = true;
        const mat = visual.crackMesh.material as THREE.MeshBasicMaterial;
        mat.opacity = 0.55 + 0.45 * Math.abs(Math.sin(time * 12));
        mat.color.setHex(Math.sin(time * 14) > 0 ? 0x00f5ff : 0xff595e);
      } else if (tileState.state === 'sinking') {
        visual.group.position.set(visual.baseX, -0.7 + tileState.sinkY, visual.baseZ);
        visual.group.rotation.set(0.18, 0, Math.sin(tileState.id) * 0.22);
        visual.crackMesh.visible = true;
      } else {
        visual.group.position.set(visual.baseX, -0.7, visual.baseZ);
        visual.group.rotation.set(0, 0, 0);
        visual.crackMesh.visible = false;
      }
    }
  }

  // =========================================================================
  // MAP 3: SKYWING (Expanded 21.2 x 5.4 fuselage, 7.2 x 23.2 wings, 4 engines)
  // =========================================================================
  private buildSkywing(): void {
    const planeGroup = new THREE.Group();
    this.root.add(planeGroup);
    this.planeGroup = planeGroup;

    const { map: creamPanelTex, bumpMap: creamBumpTex } = this.createAircraftPanelTextures(
      '#f6efe2',
      'rgba(165, 138, 114, 0.36)',
      6,
      2
    );
    const { map: redPanelTex, bumpMap: redBumpTex } = this.createAircraftPanelTextures(
      '#df395f',
      'rgba(92, 12, 34, 0.32)',
      3,
      6,
      true
    );
    const roundelTex = this.createWingRoundelTexture();
    const cargoStencilTex = this.createCargoHatchStencilTexture();
    const blurTex = this.createPropBlurTexture();

    const creamMat = new THREE.MeshStandardMaterial({
      map: creamPanelTex,
      bumpMap: creamBumpTex,
      bumpScale: 0.02,
      roughness: 0.38,
      metalness: 0.24,
    });
    const redMat = new THREE.MeshStandardMaterial({
      map: redPanelTex,
      bumpMap: redBumpTex,
      bumpScale: 0.022,
      roughness: 0.38,
      metalness: 0.22,
    });
    const plainRedMat = new THREE.MeshStandardMaterial({
      color: 0xdf395f,
      roughness: 0.42,
      metalness: 0.18,
    });
    const walkStripMat = new THREE.MeshStandardMaterial({
      color: 0x2c323b,
      roughness: 0.88,
      metalness: 0.08,
    });
    const darkMetalMat = new THREE.MeshStandardMaterial({
      color: 0x262b34,
      roughness: 0.32,
      metalness: 0.76,
    });
    const chromeMat = new THREE.MeshStandardMaterial({
      color: 0xc8d2de,
      roughness: 0.22,
      metalness: 0.85,
    });
    const windowMat = new THREE.MeshStandardMaterial({
      color: 0x8be9fd,
      emissive: 0x2ec4b6,
      emissiveIntensity: 0.32,
      roughness: 0.12,
      metalness: 0.25,
    });
    const dashGlowMat = new THREE.MeshStandardMaterial({
      color: 0xffd166,
      emissive: 0xff9f1c,
      emissiveIntensity: 1.1,
      roughness: 0.25,
    });
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xffd166,
      roughness: 0.28,
      metalness: 0.55,
    });

    // Fuselage: Box (21.2 x 1.2 x 5.4) at (0, -0.6, 0) (top y = 0)
    const fuselage = new THREE.Mesh(new THREE.BoxGeometry(21.2, 1.2, 5.4), creamMat);
    fuselage.position.set(0, -0.6, 0);
    fuselage.receiveShadow = true;
    fuselage.castShadow = true;
    planeGroup.add(fuselage);
    this.floorMeshes.push(fuselage);

    // Flush cargo hatch seams on fuselage top (y = 0.004)
    const cargoHatchDecal = new THREE.Mesh(
      new THREE.PlaneGeometry(6.8, 3.4),
      new THREE.MeshBasicMaterial({
        map: cargoStencilTex,
        transparent: true,
        depthWrite: false,
      })
    );
    cargoHatchDecal.rotation.x = -Math.PI / 2;
    cargoHatchDecal.position.set(-0.4, 0.004, 0);
    planeGroup.add(cargoHatchDecal);

    // Curved crimson lower belly strictly below y = -0.06
    const underBelly = new THREE.Mesh(new THREE.CylinderGeometry(2.62, 2.62, 20.8, 20), plainRedMat);
    underBelly.rotation.z = Math.PI / 2;
    underBelly.scale.set(0.44, 1, 1); // y_max = -1.28 + 2.62*0.44 = -0.127 <= -0.06
    underBelly.position.set(0, -1.28, 0);
    planeGroup.add(underBelly);

    // Side fuselage racing stripes & side portholes
    const sideStripeGeo = new THREE.BoxGeometry(20.6, 0.24, 0.06);
    const sideWinGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.08, 12);
    for (const side of [-1, 1]) {
      const stripe = new THREE.Mesh(sideStripeGeo, plainRedMat);
      stripe.position.set(0, -0.52, side * 2.71);
      planeGroup.add(stripe);

      for (const wx of [-5.2, -3.2, -1.2, 1.2, 3.2, 5.2]) {
        const sw = new THREE.Mesh(sideWinGeo, windowMat);
        sw.rotation.x = Math.PI / 2;
        sw.position.set(wx, -0.26, side * 2.71);
        planeGroup.add(sw);
      }
    }

    // Rounded nose cone strictly below y = -0.06 + nose spinner & 3-blade prop + blur disc
    const nose = new THREE.Mesh(new THREE.SphereGeometry(2.55, 18, 14), plainRedMat);
    nose.scale.set(0.95, 0.2, 1.0); // y_max = -0.62 + 2.55*0.20 = -0.11 <= -0.06
    nose.position.set(10.6, -0.62, 0);
    planeGroup.add(nose);

    const noseSpinner = new THREE.Mesh(new THREE.ConeGeometry(0.38, 0.68, 12), goldMat);
    noseSpinner.rotation.z = -Math.PI / 2;
    noseSpinner.position.set(13.15, -0.58, 0);
    planeGroup.add(noseSpinner);

    const blurMat = new THREE.MeshBasicMaterial({
      map: blurTex,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    const frontProp = new THREE.Group();
    frontProp.position.set(12.92, -0.58, 0);
    const noseBladeGeo = new THREE.BoxGeometry(0.08, 2.35, 0.22);
    for (let b = 0; b < 3; b++) {
      const blade = new THREE.Mesh(noseBladeGeo, darkMetalMat);
      blade.rotation.x = (b * Math.PI * 2) / 3;
      frontProp.add(blade);
    }
    planeGroup.add(frontProp);
    this.propellers.push(frontProp);

    const frontBlurDisc = new THREE.Mesh(new THREE.CircleGeometry(1.32, 24), blurMat);
    frontBlurDisc.rotation.y = Math.PI / 2;
    frontBlurDisc.position.set(12.93, -0.58, 0);
    planeGroup.add(frontBlurDisc);
    this.propBlurDiscs.push(frontBlurDisc);

    // Wings: Box (7.2 x 0.9 x 23.2) at (0, -0.458, 0) (top y = -0.008)
    const wings = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.9, 23.2), redMat);
    wings.position.set(0, -0.458, 0);
    wings.receiveShadow = true;
    wings.castShadow = true;
    planeGroup.add(wings);
    this.floorMeshes.push(wings);

    // Smooth wing leading-edge bevel tube along x = +3.56 (strictly below y = -0.06)
    const leadingEdge = new THREE.Mesh(new THREE.CylinderGeometry(0.39, 0.39, 23.1, 14), plainRedMat);
    leadingEdge.rotation.x = Math.PI / 2;
    leadingEdge.position.set(3.56, -0.46, 0); // y_max = -0.46 + 0.39 = -0.07 <= -0.06
    leadingEdge.castShadow = true;
    planeGroup.add(leadingEdge);

    // Anti-slip wing-walk strips, metallic roundels, upswept wingtips & blinking beacons
    const roundelGeo = new THREE.CylinderGeometry(1.25, 1.25, 0.016, 24);
    const roundelMat = new THREE.MeshStandardMaterial({
      map: roundelTex,
      roughness: 0.36,
      metalness: 0.25,
    });
    const wingWalkGeo = new THREE.BoxGeometry(3.8, 0.01, 0.72);
    const wingTipStripeGeo = new THREE.BoxGeometry(1.4, 0.014, 1.8);
    const engineCowlingGeo = new THREE.CylinderGeometry(0.41, 0.43, 1.35, 16);
    const exhaustRingGeo = new THREE.TorusGeometry(0.39, 0.05, 8, 16);
    const spinnerGeo = new THREE.ConeGeometry(0.24, 0.44, 10);
    const wingBladeGeo = new THREE.BoxGeometry(0.06, 1.72, 0.16);
    const blurDiscGeo = new THREE.CircleGeometry(0.95, 22);

    for (const side of [-1, 1]) {
      // Anti-slip wing-walk strips on wing top (y = -0.003)
      const walkStrip = new THREE.Mesh(wingWalkGeo, walkStripMat);
      walkStrip.position.set(-0.2, -0.003, side * 3.85);
      walkStrip.receiveShadow = true;
      planeGroup.add(walkStrip);

      // Wing stripe & metallic roundel
      const wingStripe = new THREE.Mesh(wingTipStripeGeo, creamMat);
      wingStripe.position.set(0, -0.002, side * 9.8);
      wingStripe.receiveShadow = true;
      planeGroup.add(wingStripe);

      const roundel = new THREE.Mesh(roundelGeo, roundelMat);
      roundel.position.set(-0.2, -0.002, side * 6.8);
      roundel.receiveShadow = true;
      planeGroup.add(roundel);

      // Upswept winglet at |z| = 11.75 (cleanly outside walkable ±11.6 wing span)
      const winglet = new THREE.Mesh(new THREE.BoxGeometry(3.6, 1.35, 0.24), plainRedMat);
      winglet.position.set(-0.4, 0.18, side * 11.75);
      winglet.rotation.x = side * -0.24;
      winglet.castShadow = true;
      planeGroup.add(winglet);

      // Port (red, -Z) / Starboard (green, +Z) blinking navigation beacon on winglet tip
      const beaconColor = side < 0 ? 0xff2a4b : 0x20f070;
      const beaconMat = new THREE.MeshStandardMaterial({
        color: beaconColor,
        emissive: beaconColor,
        emissiveIntensity: 1.5,
        roughness: 0.2,
      });
      const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), beaconMat);
      beacon.position.set(-0.4, 0.88, side * 11.92);
      planeGroup.add(beacon);
      this.skyWingBeacons.push(beaconMat);

      // 4 detailed wing-mounted radial engines (z = ±4.8 and z = ±8.6)
      for (const ezMag of [4.8, 8.6]) {
        const ez = side * ezMag;
        const cowling = new THREE.Mesh(engineCowlingGeo, darkMetalMat);
        cowling.rotation.z = Math.PI / 2;
        cowling.position.set(3.92, -0.48, ez); // y_max = -0.48 + 0.41 = -0.07 <= -0.06
        cowling.castShadow = true;
        planeGroup.add(cowling);

        const exhaustRing = new THREE.Mesh(exhaustRingGeo, chromeMat);
        exhaustRing.rotation.y = Math.PI / 2;
        exhaustRing.position.set(4.56, -0.48, ez);
        planeGroup.add(exhaustRing);

        const spinner = new THREE.Mesh(spinnerGeo, goldMat);
        spinner.rotation.z = -Math.PI / 2;
        spinner.position.set(4.82, -0.48, ez);
        planeGroup.add(spinner);

        const prop = new THREE.Group();
        prop.position.set(4.68, -0.48, ez);
        for (let b = 0; b < 3; b++) {
          const blade = new THREE.Mesh(wingBladeGeo, darkMetalMat);
          blade.rotation.x = (b * Math.PI * 2) / 3;
          prop.add(blade);
        }
        planeGroup.add(prop);
        this.propellers.push(prop);

        const blurDisc = new THREE.Mesh(blurDiscGeo, blurMat);
        blurDisc.rotation.y = Math.PI / 2;
        blurDisc.position.set(4.69, -0.48, ez);
        planeGroup.add(blurDisc);
        this.propBlurDiscs.push(blurDisc);
      }
    }

    // Tail Stabilizer: Box (4.4 x 0.8 x 9.6) at (-8.8, -0.2, 0) (top y = 0.2)
    const tail = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.8, 9.6), creamMat);
    tail.position.set(-8.8, -0.2, 0);
    tail.receiveShadow = true;
    tail.castShadow = true;
    planeGroup.add(tail);
    this.floorMeshes.push(tail);

    const tailTrim = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.018, 9.4), plainRedMat);
    tailTrim.position.set(-9.9, 0.209, 0);
    tailTrim.receiveShadow = true;
    planeGroup.add(tailTrim);

    // Tall swept vertical rudder fin with racing livery stripes at tail (-8.8, -0.2, 0)
    const finShape = new THREE.Shape();
    finShape.moveTo(-1.8, 0);
    finShape.lineTo(1.5, 0);
    finShape.lineTo(-0.35, 3.05);
    finShape.lineTo(-1.75, 3.05);
    finShape.closePath();

    const finGeo = new THREE.ExtrudeGeometry(finShape, {
      depth: 0.36,
      bevelEnabled: false,
    });
    finGeo.translate(0, 0, -0.18);
    const tailFin = new THREE.Mesh(finGeo, plainRedMat);
    tailFin.position.set(-9.2, 0.2, 0);
    tailFin.castShadow = true;
    tailFin.receiveShadow = true;
    planeGroup.add(tailFin);

    const finStripe = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.28, 0.39), goldMat);
    finStripe.position.set(-9.8, 2.35, 0);
    planeGroup.add(finStripe);

    // Cockpit cabin: Box (3.2 x 1.1 x 3.2) at (7.6, 0.55, 0) (top y = 1.1)
    const cockpit = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.1, 3.2), plainRedMat);
    cockpit.position.set(7.6, 0.55, 0);
    cockpit.castShadow = true;
    cockpit.receiveShadow = true;
    planeGroup.add(cockpit);
    this.floorMeshes.push(cockpit);

    const cockpitRoofTrim = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.03, 3.0), creamMat);
    cockpitRoofTrim.position.set(7.6, 1.1, 0);
    cockpitRoofTrim.receiveShadow = true;
    planeGroup.add(cockpitRoofTrim);

    // Warm glowing cockpit dash behind angled multi-pane windshield
    const cockpitDash = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.42, 2.45), dashGlowMat);
    cockpitDash.position.set(9.12, 0.6, 0);
    planeGroup.add(cockpitDash);

    const frontGlassGeo = new THREE.BoxGeometry(0.08, 0.62, 0.66);
    for (const wz of [-0.78, 0, 0.78]) {
      const pane = new THREE.Mesh(frontGlassGeo, windowMat);
      pane.position.set(9.2, 0.64, wz);
      pane.rotation.z = -0.14;
      planeGroup.add(pane);
    }

    const sideGlassGeo = new THREE.BoxGeometry(1.15, 0.44, 0.08);
    for (const side of [-1, 1]) {
      const sidePane = new THREE.Mesh(sideGlassGeo, windowMat);
      sidePane.position.set(7.9, 0.66, side * 1.61);
      planeGroup.add(sidePane);
    }

    const roofAntenna = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.04, 0.75, 6), darkMetalMat);
    roofAntenna.position.set(6.55, 1.46, 0);
    roofAntenna.rotation.z = 0.25;
    planeGroup.add(roofAntenna);

    // Atmospheric sky-sea: 3 depth layers of fluffy cumulus clouds
    const cloudMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.92,
      metalness: 0.0,
    });
    const cirrusMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    });
    const puffGeo = new THREE.SphereGeometry(1.4, 10, 8);

    // Layer 1: Endless cloud carpet below (12 clusters)
    for (let i = 0; i < 12; i++) {
      const cg = new THREE.Group();
      for (let p = 0; p < 4; p++) {
        const puff = new THREE.Mesh(puffGeo, cloudMat);
        const sc = 2.6 + ((i + p) % 3) * 0.9;
        puff.scale.set(1.65 * sc, 0.62 * sc, 1.25 * sc);
        puff.position.set((p - 1.5) * 3.8, (p % 2) * 0.7, ((i + p) % 2 - 0.5) * 2.4);
        cg.add(puff);
      }
      cg.position.set(
        (Math.random() - 0.5) * 170,
        -19 - Math.random() * 10,
        (Math.random() - 0.5) * 130
      );
      this.root.add(cg);
      this.clouds.push({
        group: cg,
        speed: 6.5 + Math.random() * 3.5,
        span: 85,
        zRange: 130,
      });
    }

    // Layer 2: Sunlit mid-level cloud banks rushing past (14 clusters)
    for (let i = 0; i < 14; i++) {
      const cg = new THREE.Group();
      const puffCount = 3 + (i % 3);
      for (let p = 0; p < puffCount; p++) {
        const puff = new THREE.Mesh(puffGeo, cloudMat);
        const sc = 1.15 + ((i + p) % 3) * 0.55;
        puff.scale.set(1.45 * sc, 0.76 * sc, 1.12 * sc);
        puff.position.set((p - 1) * 2.1, (p % 2) * 0.6, ((i + p) % 2 - 0.5) * 1.4);
        cg.add(puff);
      }
      cg.position.set(
        (Math.random() - 0.5) * 140,
        -4.5 - Math.random() * 8.5,
        (Math.random() - 0.5) * 100
      );
      this.root.add(cg);
      this.clouds.push({
        group: cg,
        speed: 17 + Math.random() * 9,
        span: 70,
        zRange: 100,
      });
    }

    // Layer 3: High wispy cirrus streaks (8 clusters)
    const cirrusGeo = new THREE.SphereGeometry(2.2, 8, 6);
    for (let i = 0; i < 8; i++) {
      const cg = new THREE.Group();
      for (let p = 0; p < 2; p++) {
        const wisp = new THREE.Mesh(cirrusGeo, cirrusMat);
        wisp.scale.set(3.8 + p * 0.8, 0.22, 0.85);
        wisp.position.set(p * 6.5, p * 0.4, p * 1.1);
        cg.add(wisp);
      }
      cg.position.set(
        (Math.random() - 0.5) * 160,
        15 + Math.random() * 10,
        -25 - Math.random() * 65
      );
      this.root.add(cg);
      this.clouds.push({
        group: cg,
        speed: 22 + Math.random() * 8,
        span: 85,
        zRange: 70,
      });
    }

    // 26 wind-streak ribbons spanning ±15 across the wider wings
    const ribbonGeo = new THREE.PlaneGeometry(4.2, 0.12);
    ribbonGeo.rotateX(-Math.PI / 2);
    const ribbonMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    for (let i = 0; i < 26; i++) {
      const mesh = new THREE.Mesh(ribbonGeo.clone(), ribbonMat.clone());
      const offset = new THREE.Vector3(
        (Math.random() - 0.5) * 30,
        0.35 + Math.random() * 2.5,
        (Math.random() - 0.5) * 30
      );
      mesh.position.copy(offset);
      this.root.add(mesh);
      this.windRibbons.push({
        mesh,
        offset,
        speedScale: 0.8 + Math.random() * 0.65,
      });
    }
    ribbonGeo.dispose();
    ribbonMat.dispose();
  }

  private updateSkywing(hazard: HazardSnapshot | null, dt: number, time: number): void {
    for (const prop of this.propellers) {
      prop.rotation.x += dt * 32;
    }
    for (const disc of this.propBlurDiscs) {
      disc.rotation.z += dt * 16;
    }
    for (let i = 0; i < this.skyWingBeacons.length; i++) {
      const pulse = Math.sin(time * 6.5 + i * Math.PI) > 0.35 ? 2.2 : 0.25;
      this.skyWingBeacons[i].emissiveIntensity = pulse;
    }

    for (const cloud of this.clouds) {
      cloud.group.position.x -= cloud.speed * dt;
      if (cloud.group.position.x < -cloud.span) {
        cloud.group.position.x = cloud.span;
        cloud.group.position.z =
          cloud.zRange === 70 ? -25 - Math.random() * 65 : (Math.random() - 0.5) * cloud.zRange;
      }
    }

    let targetTiltZ = 0;
    let windX = 0;
    let windZ = 0;
    let windStrength = 0;
    if (hazard?.map === 'skywing') {
      targetTiltZ = hazard.planeTiltZ;
      windX = hazard.windX;
      windZ = hazard.windZ;
      windStrength = hazard.windStrength;
    }

    if (this.planeGroup) {
      this.currentPlaneTiltZ += (targetTiltZ - this.currentPlaneTiltZ) * Math.min(1, dt * 6);
      this.planeGroup.rotation.x = this.currentPlaneTiltZ;
    }

    const activeGust = windStrength > 0.5;
    const wLen = Math.hypot(windX, windZ) || 1;
    const dirX = windX / wLen;
    const dirZ = windZ / wLen;
    const ribbonYaw = Math.atan2(dirZ, dirX);

    for (const r of this.windRibbons) {
      const mat = r.mesh.material as THREE.MeshBasicMaterial;
      if (!activeGust) {
        mat.opacity = Math.max(0, mat.opacity - dt * 2.5);
        continue;
      }

      mat.opacity = Math.min(0.68, windStrength / 13);
      const speed = (12 + windStrength * 1.45) * r.speedScale;
      r.offset.x += dirX * speed * dt;
      r.offset.z += dirZ * speed * dt;
      if (Math.abs(r.offset.x) > 15) r.offset.x = -Math.sign(r.offset.x) * 15;
      if (Math.abs(r.offset.z) > 15) r.offset.z = -Math.sign(r.offset.z) * 15;

      r.mesh.position.copy(r.offset);
      r.mesh.rotation.y = -ribbonYaw;
    }
  }
}
