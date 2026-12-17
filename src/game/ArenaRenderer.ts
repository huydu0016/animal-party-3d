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

interface CloudPuff {
  group: THREE.Group;
  speed: number;
  span: number;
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
  private subWakeRing: THREE.Mesh | null = null;
  private subPeriscope: THREE.Group | null = null;
  private subPropeller: THREE.Group | null = null;
  private subBeacons: THREE.MeshStandardMaterial[] = [];
  private subSirenHalos: THREE.Mesh[] = [];
  private waveAccum = 0;

  // Iceberg refs
  private iceOceanMesh: THREE.Mesh | null = null;
  private iceTiles = new Map<number, IceTileVisual>();
  private snowPoints: THREE.Points | null = null;

  // Skywing refs
  private planeGroup: THREE.Group | null = null;
  private propellers: THREE.Group[] = [];
  private propBlurDiscs: THREE.Mesh[] = [];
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
      if (ax <= 2.05 && az <= 1.45) return 2.9;
      if (ax >= 1.75 && ax <= 2.85 && az <= 1.25) return 1.9;
      if (ax >= 2.55 && ax <= 3.85 && az <= 1.25) return 0.9;
      if (ax <= 8.05 && az <= 3.25) return 0;
      if (ax <= 10.85 && az <= 2.05) return 0;
      return null;
    }

    if (map === 'iceberg') {
      if (hazard?.map === 'iceberg') {
        const tiles = hazard.tiles;
        for (let i = 0; i < tiles.length; i++) {
          const t = tiles[i];
          if (t.state !== 'solid' && t.state !== 'shaking') continue;
          const r = t.id === 0 ? 4.8 : 3.4;
          const dx = x - t.x;
          const dz = z - t.z;
          if (dx * dx + dz * dz <= r * r) return 0;
        }
        return null;
      }
      if (x * x + z * z <= 4.8 * 4.8) return 0;
      for (let k = 0; k < 6; k++) {
        const a = (k * Math.PI) / 3;
        const dx = x - Math.cos(a) * 7.6;
        const dz = z - Math.sin(a) * 7.6;
        if (dx * dx + dz * dz <= 3.4 * 3.4) return 0;
      }
      return null;
    }

    // skywing
    const ax = Math.abs(x);
    const az = Math.abs(z);
    if (x >= 4.45 && x <= 7.15 && az <= 1.35) return 1.1;
    if (x >= -8.55 && x <= -5.05 && az <= 3.75) return 0.2;
    if (ax <= 8.05 && az <= 1.95) return 0;
    if (ax <= 2.65 && az <= 8.65) return 0;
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
    this.subWakeRing = null;
    this.subPeriscope = null;
    this.subPropeller = null;
    this.subBeacons = [];
    this.subSirenHalos = [];
    this.waveAccum = 0;

    this.iceOceanMesh = null;
    this.iceTiles.clear();
    this.snowPoints = null;

    this.planeGroup = null;
    this.propellers = [];
    this.propBlurDiscs = [];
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
  // PROCEDURAL TEXTURES
  // =========================================================================
  private createSteelDeckTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = '#365f82';
    ctx.fillRect(0, 0, 256, 256);

    // Subtle brushed steel horizontal streaks
    for (let y = 0; y < 256; y += 3) {
      ctx.fillStyle = y % 6 === 0 ? 'rgba(255,255,255,0.04)' : 'rgba(12,24,38,0.05)';
      ctx.fillRect(0, y, 256, 1.5);
    }

    // Panel grid seams & corner rivets
    ctx.strokeStyle = 'rgba(16, 32, 48, 0.45)';
    ctx.lineWidth = 3;
    ctx.strokeRect(2, 2, 124, 124);
    ctx.strokeRect(130, 2, 124, 124);
    ctx.strokeRect(2, 130, 124, 124);
    ctx.strokeRect(130, 130, 124, 124);

    ctx.fillStyle = 'rgba(180, 215, 245, 0.38)';
    for (const px of [10, 118, 138, 246]) {
      for (const py of [10, 118, 138, 246]) {
        ctx.beginPath();
        ctx.arc(px, py, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(6, 2.5);
    return this.trackTexture(tex);
  }

  private createHazardChevronTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = '#ffc83d';
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = '#212529';
    for (let i = -128; i < 256; i += 32) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + 16, 0);
      ctx.lineTo(i + 16 - 128, 128);
      ctx.lineTo(i - 128, 128);
      ctx.closePath();
      ctx.fill();
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(1.4, 2.2);
    return this.trackTexture(tex);
  }

  private createDeckMarkTexture(label: string): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;

    ctx.clearRect(0, 0, 256, 128);
    ctx.strokeStyle = 'rgba(255, 214, 79, 0.72)';
    ctx.lineWidth = 5;
    ctx.strokeRect(12, 14, 232, 100);

    ctx.font = '900 54px Fredoka, Nunito, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(255, 232, 130, 0.85)';
    ctx.fillText(label, 128, 66);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return this.trackTexture(tex);
  }

  private createSnowCrystalTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = '#effaff';
    ctx.fillRect(0, 0, 256, 256);

    let seed = 42;
    const rand = (): number => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    for (let i = 0; i < 650; i++) {
      const x = rand() * 256;
      const y = rand() * 256;
      const r = 1.5 + rand() * 5;
      ctx.fillStyle = rand() > 0.5 ? 'rgba(182, 232, 255, 0.45)' : 'rgba(255, 255, 255, 0.85)';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Soft icy facet lines
    ctx.strokeStyle = 'rgba(148, 218, 255, 0.35)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 18; i++) {
      ctx.beginPath();
      ctx.moveTo(rand() * 256, rand() * 256);
      ctx.lineTo(rand() * 256, rand() * 256);
      ctx.stroke();
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(2, 2);
    return this.trackTexture(tex);
  }

  private createIceCrackTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;

    ctx.clearRect(0, 0, 256, 256);
    const cx = 128;
    const cy = 128;

    // Glowing radial fractures spanning the entire hex tile
    ctx.strokeStyle = '#ffffff';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    for (let i = 0; i < 9; i++) {
      const baseA = (i / 9) * Math.PI * 2 + 0.15;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      let r = 0;
      let a = baseA;
      while (r < 118) {
        r += 20 + ((i * 7) % 12);
        a += (i % 2 === 0 ? 1 : -1) * 0.16;
        const px = cx + Math.cos(a) * r;
        const py = cy + Math.sin(a) * r;
        ctx.lineTo(px, py);

        if (r > 35 && r < 95) {
          ctx.save();
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.moveTo(px, py);
          const branchA = a + (i % 2 === 0 ? -0.65 : 0.65);
          ctx.lineTo(px + Math.cos(branchA) * 24, py + Math.sin(branchA) * 24);
          ctx.stroke();
          ctx.restore();
        }
      }
      ctx.stroke();
    }

    // Outer hex glow rim
    ctx.lineWidth = 8;
    ctx.beginPath();
    for (let k = 0; k <= 6; k++) {
      const a = (k * Math.PI) / 3;
      const x = cx + Math.cos(a) * 116;
      const y = cy + Math.sin(a) * 116;
      if (k === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return this.trackTexture(tex);
  }

  private createAircraftPanelTexture(baseColor: string, seamColor: string, repeatX: number, repeatY: number): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = baseColor;
    ctx.fillRect(0, 0, 256, 256);

    ctx.strokeStyle = seamColor;
    ctx.lineWidth = 2.5;
    for (let i = 0; i <= 256; i += 64) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, 256);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(256, i);
      ctx.stroke();
    }

    ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
    for (let x = 8; x < 256; x += 64) {
      for (let y = 8; y < 256; y += 64) {
        ctx.beginPath();
        ctx.arc(x, y, 2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    return this.trackTexture(tex);
  }

  private createWingRoundelTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = '#fff5e4';
    ctx.beginPath();
    ctx.arc(128, 128, 120, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#1d4ed8';
    ctx.beginPath();
    ctx.arc(128, 128, 96, 0, Math.PI * 2);
    ctx.fill();

    // 5-pointed gold star
    ctx.fillStyle = '#ffd166';
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? 78 : 34;
      const a = (i * Math.PI) / 5 - Math.PI / 2;
      const px = 128 + Math.cos(a) * r;
      const py = 128 + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();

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
  // MAP 1: SUBMARINE
  // =========================================================================
  private buildSubmarine(): void {
    const deckTex = this.createSteelDeckTexture();
    const chevronTex = this.createHazardChevronTexture();
    const markTex = this.createDeckMarkTexture('AP-01');

    const navyMat = new THREE.MeshStandardMaterial({
      color: 0x264463,
      roughness: 0.52,
      metalness: 0.28,
    });
    const deckMat = new THREE.MeshStandardMaterial({
      map: deckTex,
      roughness: 0.58,
      metalness: 0.22,
    });
    const chevronMat = new THREE.MeshStandardMaterial({
      map: chevronTex,
      roughness: 0.52,
      metalness: 0.14,
    });
    const yellowMat = new THREE.MeshStandardMaterial({
      color: 0xffc83d,
      roughness: 0.45,
      metalness: 0.15,
    });
    const darkTrimMat = new THREE.MeshStandardMaterial({
      color: 0x1d2d3e,
      roughness: 0.5,
      metalness: 0.35,
    });
    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xf4a261,
      roughness: 0.28,
      metalness: 0.78,
    });
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0x90f1ef,
      emissive: 0x2ec4b6,
      emissiveIntensity: 0.35,
      roughness: 0.15,
    });

    // Main Hull Deck: Box (16.0 x 1.2 x 6.4) at (0, -0.6, 0) (top y = 0)
    const hull = new THREE.Mesh(new THREE.BoxGeometry(16.0, 1.2, 6.4), deckMat);
    hull.position.set(0, -0.6, 0);
    hull.receiveShadow = true;
    hull.castShadow = true;
    this.root.add(hull);
    this.floorMeshes.push(hull);

    // AP-01 Deck Markings on left & right fore/aft deck
    for (const mx of [-5.8, 5.8]) {
      const decal = new THREE.Mesh(
        new THREE.PlaneGeometry(2.6, 1.3),
        new THREE.MeshBasicMaterial({ map: markTex, transparent: true, depthWrite: false })
      );
      decal.rotation.x = -Math.PI / 2;
      decal.position.set(mx, 0.012, 0);
      this.root.add(decal);
    }

    // Lower curved belly under hull (kept strictly below y = 0 deck)
    const belly = new THREE.Mesh(new THREE.CylinderGeometry(3.15, 2.7, 16.0, 16), navyMat);
    belly.rotation.z = Math.PI / 2;
    belly.scale.set(0.36, 1, 1);
    belly.position.set(0, -1.25, 0);
    this.root.add(belly);

    // Bow & Stern offset to -0.508 to avoid coplanar y=0 z-fighting
    const bow = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.0, 4.0), navyMat);
    bow.position.set(9.2, -0.508, 0);
    bow.receiveShadow = true;
    bow.castShadow = true;
    this.root.add(bow);
    this.floorMeshes.push(bow);

    const nose = new THREE.Mesh(new THREE.SphereGeometry(1.9, 16, 14), yellowMat);
    nose.scale.set(1.1, 0.25, 1.04);
    nose.position.set(10.75, -0.56, 0);
    nose.castShadow = true;
    this.root.add(nose);

    const stern = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.0, 4.0), navyMat);
    stern.position.set(-9.2, -0.508, 0);
    stern.receiveShadow = true;
    stern.castShadow = true;
    this.root.add(stern);
    this.floorMeshes.push(stern);

    const tailCap = new THREE.Mesh(new THREE.ConeGeometry(1.85, 2.2, 12), yellowMat);
    tailCap.rotation.z = Math.PI / 2;
    tailCap.scale.set(0.26, 1, 1);
    tailCap.position.set(-11.4, -0.56, 0);
    this.root.add(tailCap);

    const propGroup = new THREE.Group();
    propGroup.position.set(-12.55, -0.68, 0);
    for (let i = 0; i < 4; i++) {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.12, 0.34), brassMat);
      blade.rotation.x = (i * Math.PI) / 4;
      propGroup.add(blade);
    }
    this.root.add(propGroup);
    this.subPropeller = propGroup;

    // Foaming stern wake ring behind spinning propeller
    const wakeMesh = new THREE.Mesh(
      new THREE.RingGeometry(0.55, 1.45, 22),
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.45,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    wakeMesh.rotation.x = -Math.PI / 2;
    wakeMesh.position.set(-13.1, -1.12, 0);
    this.root.add(wakeMesh);
    this.subWakeRing = wakeMesh;

    for (const side of [-1, 1]) {
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(15.6, 0.04, 0.24), yellowMat);
      stripe.position.set(0, 0.01, side * 3.02);
      stripe.receiveShadow = true;
      this.root.add(stripe);

      for (const bx of [-6.8, -3.8, 3.8, 6.8]) {
        const bollard = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 0.22, 10), darkTrimMat);
        bollard.position.set(bx, 0.1, side * 2.98);
        bollard.castShadow = true;
        this.root.add(bollard);
      }

      for (const lx of [-5.2, 5.2]) {
        const buoy = new THREE.Mesh(
          new THREE.TorusGeometry(0.32, 0.095, 8, 16),
          new THREE.MeshStandardMaterial({ color: 0xff595e, roughness: 0.6 })
        );
        buoy.position.set(lx, -0.45, side * 3.24);
        this.root.add(buoy);
      }
    }

    // Central Conning Tower
    const tower = new THREE.Mesh(new THREE.BoxGeometry(4.0, 2.9, 2.8), yellowMat);
    tower.position.set(0, 1.45, 0);
    tower.castShadow = true;
    tower.receiveShadow = true;
    this.root.add(tower);
    this.floorMeshes.push(tower);

    const towerBand = new THREE.Mesh(new THREE.BoxGeometry(4.06, 0.52, 2.86), navyMat);
    towerBand.position.set(0, 1.85, 0);
    this.root.add(towerBand);

    for (const side of [-1, 1]) {
      for (const px of [-0.95, 0.95]) {
        const frame = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.1, 16), brassMat);
        frame.rotation.x = Math.PI / 2;
        frame.position.set(px, 1.85, side * 1.42);
        this.root.add(frame);

        const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.12, 14), glassMat);
        glass.rotation.x = Math.PI / 2;
        glass.position.set(px, 1.85, side * 1.43);
        this.root.add(glass);
      }
    }

    // Climbable steps with diagonal hazard chevron treads
    for (const side of [-1, 1]) {
      const lowerStep = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.9, 2.4), navyMat);
      lowerStep.position.set(side * 3.2, 0.45, 0);
      lowerStep.castShadow = true;
      lowerStep.receiveShadow = true;
      this.root.add(lowerStep);
      this.floorMeshes.push(lowerStep);

      const lowerTread = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.08, 2.36), chevronMat);
      lowerTread.position.set(side * 3.2, 0.87, 0);
      lowerTread.receiveShadow = true;
      this.root.add(lowerTread);

      const upperStep = new THREE.Mesh(new THREE.BoxGeometry(1.0, 1.9, 2.38), navyMat);
      upperStep.position.set(side * 2.3, 0.95, 0);
      upperStep.castShadow = true;
      upperStep.receiveShadow = true;
      this.root.add(upperStep);
      this.floorMeshes.push(upperStep);

      const upperTread = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.08, 2.34), chevronMat);
      upperTread.position.set(side * 2.3, 1.87, 0);
      upperTread.receiveShadow = true;
      this.root.add(upperTread);
    }

    // Rotating periscope & warning beacons with pulsing siren halos
    const periscope = new THREE.Group();
    periscope.position.set(0, 2.9, 0);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 1.1, 12), darkTrimMat);
    mast.position.y = 0.55;
    mast.castShadow = true;
    periscope.add(mast);

    const head = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.24, 0.26), yellowMat);
    head.position.set(0.14, 1.08, 0);
    head.castShadow = true;
    periscope.add(head);

    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.08, 12), glassMat);
    lens.rotation.z = Math.PI / 2;
    lens.position.set(0.38, 1.08, 0);
    periscope.add(lens);
    this.root.add(periscope);
    this.subPeriscope = periscope;

    for (const bx of [-1.45, 1.45]) {
      const beaconMat = new THREE.MeshStandardMaterial({
        color: 0xff4d6d,
        emissive: 0xff2a55,
        emissiveIntensity: 0.2,
        roughness: 0.2,
      });
      const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 0.26, 12), beaconMat);
      beacon.position.set(bx, 3.03, 0.9);
      this.root.add(beacon);
      this.subBeacons.push(beaconMat);

      const halo = new THREE.Mesh(
        new THREE.SphereGeometry(0.44, 12, 10),
        new THREE.MeshBasicMaterial({
          color: 0xff3b5c,
          transparent: true,
          opacity: 0,
          depthWrite: false,
        })
      );
      halo.position.set(bx, 3.05, 0.9);
      halo.visible = false;
      this.root.add(halo);
      this.subSirenHalos.push(halo);
    }

    // Glistening translucent ocean surface (20x20 optimized vertex wave grid)
    const oceanGeo = new THREE.PlaneGeometry(130, 130, 20, 20);
    oceanGeo.rotateX(-Math.PI / 2);
    const posAttr = oceanGeo.attributes.position as THREE.BufferAttribute;
    this.subOceanBaseY = new Float32Array(posAttr.count);
    for (let i = 0; i < posAttr.count; i++) {
      this.subOceanBaseY[i] = posAttr.getY(i);
    }

    const oceanMat = new THREE.MeshPhysicalMaterial({
      color: 0x1ac8db,
      roughness: 0.14,
      metalness: 0.08,
      clearcoat: 0.85,
      clearcoatRoughness: 0.12,
      transparent: true,
      opacity: 0.8,
    });
    const oceanMesh = new THREE.Mesh(oceanGeo, oceanMat);
    oceanMesh.position.set(0, -1.2, 0);
    oceanMesh.receiveShadow = true;
    this.root.add(oceanMesh);
    this.subOceanMesh = oceanMesh;
    this.subWaterPlane = oceanMesh;

    const deepFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(150, 150),
      new THREE.MeshBasicMaterial({ color: 0x0b5269 })
    );
    deepFloor.rotation.x = -Math.PI / 2;
    deepFloor.position.y = -6.5;
    this.root.add(deepFloor);

    const foamMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.52,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const foam = new THREE.Mesh(new THREE.RingGeometry(8.5, 9.4, 36), foamMat);
    foam.rotation.x = -Math.PI / 2;
    foam.scale.set(1.25, 0.44, 1);
    foam.position.set(0, -1.16, 0);
    this.root.add(foam);
    this.subFoamRing = foam;
  }

  private updateSubmarine(hazard: HazardSnapshot | null, dt: number, time: number): void {
    const waterLevel = hazard?.map === 'submarine' ? hazard.waterLevel : -1.2;
    const rising = hazard?.map === 'submarine' ? hazard.rising : false;

    if (this.subWaterPlane) {
      this.subWaterPlane.position.y += (waterLevel - this.subWaterPlane.position.y) * 0.25;
    }
    if (this.subFoamRing && this.subWaterPlane) {
      this.subFoamRing.position.y = this.subWaterPlane.position.y + 0.04;
      const pulse = 1 + Math.sin(time * 2.5) * 0.025;
      this.subFoamRing.scale.set(1.25 * pulse, 0.44 * pulse, 1);
      this.subFoamRing.visible = this.subWaterPlane.position.y < 0.35;
    }
    if (this.subWakeRing && this.subWaterPlane) {
      this.subWakeRing.position.y = this.subWaterPlane.position.y + 0.06;
      const wPulse = 0.8 + ((time * 1.8) % 1) * 0.9;
      this.subWakeRing.scale.setScalar(wPulse);
      const wMat = this.subWakeRing.material as THREE.MeshBasicMaterial;
      wMat.opacity = (1 - ((time * 1.8) % 1)) * 0.55;
      this.subWakeRing.visible = this.subWaterPlane.position.y < -0.15;
    }

    this.waveAccum += dt;
    if (this.waveAccum >= 0.033 && this.subOceanMesh && this.subOceanBaseY) {
      this.waveAccum %= 0.033;
      const geo = this.subOceanMesh.geometry;
      const pos = geo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const z = pos.getZ(i);
        const wave = Math.sin(x * 0.28 + time * 2.2) * 0.14 + Math.cos(z * 0.32 + time * 1.8) * 0.12;
        pos.setY(i, this.subOceanBaseY[i] + wave);
      }
      pos.needsUpdate = true;
    }

    if (this.subPeriscope) {
      this.subPeriscope.rotation.y = Math.sin(time * 0.85) * 1.1;
    }
    if (this.subPropeller) {
      this.subPropeller.rotation.x = time * 8;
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
        mat.emissiveIntensity = 0.18;
        if (halo) halo.visible = false;
      }
    }
  }

  // =========================================================================
  // MAP 2: ICEBERG
  // =========================================================================
  private buildIceberg(): void {
    const snowTex = this.createSnowCrystalTexture();
    const crackTex = this.createIceCrackTexture();

    const oceanGeo = new THREE.PlaneGeometry(140, 140, 32, 32);
    oceanGeo.rotateX(-Math.PI / 2);
    const oceanMat = new THREE.MeshPhysicalMaterial({
      color: 0x0b729c,
      roughness: 0.18,
      metalness: 0.1,
      clearcoat: 0.75,
    });
    const ocean = new THREE.Mesh(oceanGeo, oceanMat);
    ocean.position.y = -3.2;
    ocean.receiveShadow = true;
    this.root.add(ocean);
    this.iceOceanMesh = ocean;

    // Distant decorative low-poly icebergs + cute snowmen!
    const bgIceMat = new THREE.MeshStandardMaterial({
      map: snowTex,
      roughness: 0.5,
      metalness: 0.04,
    });
    const snowWhiteMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 });
    const carrotMat = new THREE.MeshStandardMaterial({ color: 0xff7b00, roughness: 0.6 });
    const coalMat = new THREE.MeshStandardMaterial({ color: 0x222630, roughness: 0.4 });
    const scarfColors = [0xff595e, 0x38b6ff, 0x8ac926, 0xffca3a];

    for (let i = 0; i < 10; i++) {
      const angle = (i / 10) * Math.PI * 2 + 0.2;
      const dist = 25 + (i % 3) * 6;
      const h = 3.5 + (i % 4) * 2.2;
      const bx = Math.cos(angle) * dist;
      const bz = Math.sin(angle) * dist;

      const berg = new THREE.Mesh(new THREE.ConeGeometry(2.6 + (i % 3) * 0.9, h, 5), bgIceMat);
      berg.position.set(bx, -3.2 + h * 0.42, bz);
      berg.rotation.y = i * 0.9;
      this.root.add(berg);

      // Cute snowman cheering from 4 of the distant flat berg shelves
      if (i % 3 === 0) {
        const ledge = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.5, 1.4, 6), bgIceMat);
        ledge.position.set(bx * 0.84, -2.5, bz * 0.84);
        this.root.add(ledge);

        const snowman = new THREE.Group();
        snowman.position.set(bx * 0.84, -1.8, bz * 0.84);
        snowman.lookAt(0, -1.8, 0);

        const bottom = new THREE.Mesh(new THREE.SphereGeometry(0.55, 12, 10), snowWhiteMat);
        bottom.position.y = 0.45;
        const mid = new THREE.Mesh(new THREE.SphereGeometry(0.4, 12, 10), snowWhiteMat);
        mid.position.y = 1.15;
        const head = new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 10), snowWhiteMat);
        head.position.y = 1.7;
        const nose = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.24, 6), carrotMat);
        nose.rotation.x = Math.PI / 2;
        nose.position.set(0, 1.7, 0.34);
        const scarf = new THREE.Mesh(
          new THREE.TorusGeometry(0.28, 0.065, 6, 14),
          new THREE.MeshStandardMaterial({
            color: scarfColors[i % scarfColors.length],
            roughness: 0.8,
          })
        );
        scarf.rotation.x = Math.PI / 2;
        scarf.position.y = 1.44;
        snowman.add(bottom, mid, head, nose, scarf);

        for (const side of [-1, 1]) {
          const eye = new THREE.Mesh(new THREE.SphereGeometry(0.04, 6, 6), coalMat);
          eye.position.set(side * 0.11, 1.77, 0.26);
          snowman.add(eye);
        }
        this.root.add(snowman);
      }
    }

    this.createIceTile(0, 0, 0, 4.8, snowTex, crackTex);
    for (let k = 0; k < 6; k++) {
      const a = (k * Math.PI) / 3;
      this.createIceTile(k + 1, Math.cos(a) * 7.6, Math.sin(a) * 7.6, 3.4, snowTex, crackTex);
    }

    const snowCount = 140;
    const positions = new Float32Array(snowCount * 3);
    for (let i = 0; i < snowCount; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 34;
      positions[i * 3 + 1] = Math.random() * 14;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 34;
    }
    const snowGeo = new THREE.BufferGeometry();
    snowGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const snowMat = new THREE.PointsMaterial({
      color: 0xffffff,
      size: 0.2,
      transparent: true,
      opacity: 0.85,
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
    crackTex: THREE.CanvasTexture
  ): void {
    const group = new THREE.Group();
    group.position.set(x, -0.7, z);

    const snowTopMat = new THREE.MeshPhysicalMaterial({
      map: snowTex,
      roughness: 0.24,
      metalness: 0.02,
      clearcoat: 0.55,
      clearcoatRoughness: 0.22,
    });
    const glacierMat = new THREE.MeshPhysicalMaterial({
      color: 0x5cc8ff,
      roughness: 0.2,
      metalness: 0.08,
      clearcoat: 0.65,
    });

    const cap = new THREE.Mesh(
      new THREE.CylinderGeometry(radius, radius * 0.99, 0.28, 6),
      snowTopMat
    );
    cap.position.y = 0.56;
    cap.receiveShadow = true;
    cap.castShadow = true;
    group.add(cap);

    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.99, radius * 0.86, 1.12, 6),
      glacierMat
    );
    base.position.y = -0.14;
    base.receiveShadow = true;
    base.castShadow = true;
    group.add(base);

    // Full-tile jagged glowing ice crack overlay aligned to hex corners
    const crackGeo = new THREE.CircleGeometry(radius * 0.96, 6);
    crackGeo.rotateX(-Math.PI / 2);
    crackGeo.rotateY(Math.PI / 6);
    const crackMesh = new THREE.Mesh(
      crackGeo,
      new THREE.MeshBasicMaterial({
        map: crackTex,
        color: 0x00f5ff,
        transparent: true,
        opacity: 0.9,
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
    if (this.iceOceanMesh) {
      this.iceOceanMesh.position.y = -3.2 + Math.sin(time * 1.4) * 0.08;
    }

    if (this.snowPoints) {
      const pos = this.snowPoints.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        let y = pos.getY(i) - dt * 1.4;
        let x = pos.getX(i) + Math.sin(time + i) * dt * 0.35;
        if (y < -2.5) {
          y = 12;
          x = (Math.random() - 0.5) * 34;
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
        const jx = Math.sin(time * 42 + tileState.id) * 0.09;
        const jz = Math.cos(time * 37 + tileState.id) * 0.09;
        visual.group.position.set(visual.baseX + jx, -0.7, visual.baseZ + jz);
        visual.group.rotation.set(
          Math.sin(time * 30) * 0.045,
          0,
          Math.cos(time * 28) * 0.045
        );
        visual.crackMesh.visible = true;
        const mat = visual.crackMesh.material as THREE.MeshBasicMaterial;
        mat.opacity = 0.5 + 0.5 * Math.abs(Math.sin(time * 12));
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
  // MAP 3: SKYWING
  // =========================================================================
  private buildSkywing(): void {
    const planeGroup = new THREE.Group();
    this.root.add(planeGroup);
    this.planeGroup = planeGroup;

    const creamPanelTex = this.createAircraftPanelTexture('#fff5e4', 'rgba(180,145,115,0.34)', 5, 2);
    const redPanelTex = this.createAircraftPanelTexture('#ef476f', 'rgba(110,16,42,0.28)', 3, 5);
    const roundelTex = this.createWingRoundelTexture();
    const blurTex = this.createPropBlurTexture();

    const creamMat = new THREE.MeshStandardMaterial({
      map: creamPanelTex,
      roughness: 0.44,
      metalness: 0.16,
    });
    const redMat = new THREE.MeshStandardMaterial({
      map: redPanelTex,
      roughness: 0.42,
      metalness: 0.18,
    });
    const plainRedMat = new THREE.MeshStandardMaterial({
      color: 0xef476f,
      roughness: 0.45,
      metalness: 0.16,
    });
    const darkMetalMat = new THREE.MeshStandardMaterial({
      color: 0x2b303a,
      roughness: 0.35,
      metalness: 0.72,
    });
    const windowMat = new THREE.MeshStandardMaterial({
      color: 0x8be9fd,
      emissive: 0x2ec4b6,
      emissiveIntensity: 0.25,
      roughness: 0.15,
      metalness: 0.2,
    });
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xffd166,
      roughness: 0.32,
      metalness: 0.45,
    });

    // Fuselage: Box (16.0 x 1.2 x 3.8) at (0, -0.6, 0)
    const fuselage = new THREE.Mesh(new THREE.BoxGeometry(16.0, 1.2, 3.8), creamMat);
    fuselage.position.set(0, -0.6, 0);
    fuselage.receiveShadow = true;
    fuselage.castShadow = true;
    planeGroup.add(fuselage);
    this.floorMeshes.push(fuselage);

    const underBelly = new THREE.Mesh(new THREE.CylinderGeometry(1.85, 1.85, 15.8, 16), plainRedMat);
    underBelly.rotation.z = Math.PI / 2;
    underBelly.scale.set(0.55, 1, 1);
    underBelly.position.set(0, -1.25, 0);
    planeGroup.add(underBelly);

    for (const side of [-1, 1]) {
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(15.6, 0.24, 0.08), plainRedMat);
      stripe.position.set(0, -0.5, side * 1.92);
      planeGroup.add(stripe);
    }

    // Wings: Box (5.2 x 0.9 x 17.2) at (0, -0.458, 0)
    const wings = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.9, 17.2), redMat);
    wings.position.set(0, -0.458, 0);
    wings.receiveShadow = true;
    wings.castShadow = true;
    planeGroup.add(wings);
    this.floorMeshes.push(wings);

    // Rounded wing leading-edge bevel tubes along x = +2.6 and wingtip caps
    const leadingEdge = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.44, 17.16, 12), plainRedMat);
    leadingEdge.rotation.x = Math.PI / 2;
    leadingEdge.position.set(2.58, -0.458, 0);
    leadingEdge.castShadow = true;
    planeGroup.add(leadingEdge);

    const blurMat = new THREE.MeshBasicMaterial({
      map: blurTex,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    for (const side of [-1, 1]) {
      const wingStripe = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.03, 1.5), creamMat);
      wingStripe.position.set(0, 0.002, side * 6.8);
      wingStripe.receiveShadow = true;
      planeGroup.add(wingStripe);

      const roundel = new THREE.Mesh(
        new THREE.CylinderGeometry(0.95, 0.95, 0.03, 22),
        new THREE.MeshStandardMaterial({ map: roundelTex, roughness: 0.45 })
      );
      roundel.position.set(0, 0.002, side * 5.2);
      roundel.receiveShadow = true;
      planeGroup.add(roundel);

      const engineCowling = new THREE.Mesh(
        new THREE.CylinderGeometry(0.58, 0.68, 1.35, 14),
        darkMetalMat
      );
      engineCowling.rotation.z = Math.PI / 2;
      engineCowling.position.set(2.85, -0.35, side * 4.5);
      engineCowling.castShadow = true;
      planeGroup.add(engineCowling);

      const spinner = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.48, 10), goldMat);
      spinner.rotation.z = -Math.PI / 2;
      spinner.position.set(3.68, -0.35, side * 4.5);
      planeGroup.add(spinner);

      const prop = new THREE.Group();
      prop.position.set(3.55, -0.35, side * 4.5);
      for (let b = 0; b < 3; b++) {
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.6, 0.16), darkMetalMat);
        blade.rotation.x = (b * Math.PI * 2) / 3;
        prop.add(blade);
      }
      planeGroup.add(prop);
      this.propellers.push(prop);

      const blurDisc = new THREE.Mesh(new THREE.CircleGeometry(0.92, 22), blurMat);
      blurDisc.rotation.y = Math.PI / 2;
      blurDisc.position.set(3.56, -0.35, side * 4.5);
      planeGroup.add(blurDisc);
      this.propBlurDiscs.push(blurDisc);
    }

    // Tail Stabilizer
    const tail = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.8, 7.4), creamMat);
    tail.position.set(-6.8, -0.2, 0);
    tail.receiveShadow = true;
    tail.castShadow = true;
    planeGroup.add(tail);
    this.floorMeshes.push(tail);

    const tailTrim = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.04, 7.2), plainRedMat);
    tailTrim.position.set(-7.6, 0.21, 0);
    tailTrim.receiveShadow = true;
    planeGroup.add(tailTrim);

    const tailFin = new THREE.Mesh(new THREE.BoxGeometry(2.0, 2.3, 0.36), plainRedMat);
    tailFin.position.set(-7.5, 1.3, 0);
    tailFin.castShadow = true;
    tailFin.receiveShadow = true;
    planeGroup.add(tailFin);

    // Cockpit Dome Obstacle
    const cockpit = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.1, 2.6), plainRedMat);
    cockpit.position.set(5.8, 0.55, 0);
    cockpit.castShadow = true;
    cockpit.receiveShadow = true;
    planeGroup.add(cockpit);
    this.floorMeshes.push(cockpit);

    const cockpitRoof = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.2, 2.4), creamMat);
    cockpitRoof.position.set(5.8, 1.12, 0);
    planeGroup.add(cockpitRoof);

    const windshield = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.62, 2.15), windowMat);
    windshield.position.set(7.05, 0.64, 0);
    planeGroup.add(windshield);

    const nose = new THREE.Mesh(new THREE.SphereGeometry(1.55, 14, 12), plainRedMat);
    nose.scale.set(0.85, 0.32, 1.15);
    nose.position.set(8.0, -0.62, 0);
    planeGroup.add(nose);

    const frontProp = new THREE.Group();
    frontProp.position.set(9.15, -0.5, 0);
    for (let b = 0; b < 3; b++) {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.1, 0.22), darkMetalMat);
      blade.rotation.x = (b * Math.PI * 2) / 3;
      frontProp.add(blade);
    }
    planeGroup.add(frontProp);
    this.propellers.push(frontProp);

    const frontBlurDisc = new THREE.Mesh(new THREE.CircleGeometry(1.22, 24), blurMat);
    frontBlurDisc.rotation.y = Math.PI / 2;
    frontBlurDisc.position.set(9.16, -0.5, 0);
    planeGroup.add(frontBlurDisc);
    this.propBlurDiscs.push(frontBlurDisc);

    // Richer multi-depth fluffy clouds (mid & deep cloud bank + fast wisps)
    const cloudMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.92,
      metalness: 0.0,
    });
    for (let i = 0; i < 24; i++) {
      const cg = new THREE.Group();
      const isDeep = i >= 16;
      const puffCount = 3 + (i % 3);
      for (let p = 0; p < puffCount; p++) {
        const s = (isDeep ? 2.2 : 1.3) + ((i + p) % 3) * 0.6;
        const puff = new THREE.Mesh(new THREE.SphereGeometry(s, 10, 8), cloudMat);
        puff.scale.set(1.38, 0.72, 1.1);
        puff.position.set((p - 1) * 1.45, (p % 2) * 0.45, ((i + p) % 2 - 0.5) * 0.9);
        cg.add(puff);
      }
      cg.position.set(
        (Math.random() - 0.5) * 100,
        isDeep ? -16 - Math.random() * 10 : -4.8 - Math.random() * 9,
        (Math.random() - 0.5) * 66
      );
      this.root.add(cg);
      this.clouds.push({
        group: cg,
        speed: isDeep ? 8 + Math.random() * 5 : 15 + Math.random() * 11,
        span: 52,
      });
    }

    const ribbonGeo = new THREE.PlaneGeometry(3.8, 0.11);
    ribbonGeo.rotateX(-Math.PI / 2);
    const ribbonMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    for (let i = 0; i < 18; i++) {
      const mesh = new THREE.Mesh(ribbonGeo.clone(), ribbonMat.clone());
      const offset = new THREE.Vector3(
        (Math.random() - 0.5) * 15,
        0.35 + Math.random() * 2.2,
        (Math.random() - 0.5) * 16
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

  private updateSkywing(hazard: HazardSnapshot | null, dt: number, _time: number): void {
    for (const prop of this.propellers) {
      prop.rotation.x += dt * 32;
    }
    for (const disc of this.propBlurDiscs) {
      disc.rotation.z += dt * 16;
    }

    for (const cloud of this.clouds) {
      cloud.group.position.x -= cloud.speed * dt;
      if (cloud.group.position.x < -cloud.span) {
        cloud.group.position.x = cloud.span;
        cloud.group.position.z = (Math.random() - 0.5) * 66;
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
      const speed = (11 + windStrength * 1.45) * r.speedScale;
      r.offset.x += dirX * speed * dt;
      r.offset.z += dirZ * speed * dt;
      if (Math.abs(r.offset.x) > 10) r.offset.x = -Math.sign(r.offset.x) * 10;
      if (Math.abs(r.offset.z) > 10) r.offset.z = -Math.sign(r.offset.z) * 10;

      r.mesh.position.copy(r.offset);
      r.mesh.rotation.y = -ribbonYaw;
    }
  }
}
