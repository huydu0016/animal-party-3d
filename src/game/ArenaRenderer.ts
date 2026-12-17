import * as THREE from 'three';
import type { HazardSnapshot, MapId } from '../../shared/types';
import { disposeHierarchy } from './WeaponMeshFactory';

interface IceTileVisual {
  id: number;
  baseX: number;
  baseZ: number;
  group: THREE.Group;
  crackRing: THREE.Mesh;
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

  // Submarine refs
  private subOceanMesh: THREE.Mesh | null = null;
  private subOceanBaseY: Float32Array | null = null;
  private subWaterPlane: THREE.Mesh | null = null;
  private subFoamRing: THREE.Mesh | null = null;
  private subPeriscope: THREE.Group | null = null;
  private subPropeller: THREE.Group | null = null;
  private subBeacons: THREE.MeshStandardMaterial[] = [];

  // Iceberg refs
  private iceOceanMesh: THREE.Mesh | null = null;
  private iceTiles = new Map<number, IceTileVisual>();
  private snowPoints: THREE.Points | null = null;

  // Skywing refs
  private planeGroup: THREE.Group | null = null;
  private propellers: THREE.Group[] = [];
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
    disposeHierarchy(this.root);
    this.root.clear();

    this.currentMap = null;
    this.subOceanMesh = null;
    this.subOceanBaseY = null;
    this.subWaterPlane = null;
    this.subFoamRing = null;
    this.subPeriscope = null;
    this.subPropeller = null;
    this.subBeacons = [];

    this.iceOceanMesh = null;
    this.iceTiles.clear();
    this.snowPoints = null;

    this.planeGroup = null;
    this.propellers = [];
    this.clouds = [];
    this.windRibbons = [];
    this.currentPlaneTiltZ = 0;
  }

  public dispose(): void {
    this.clear();
  }

  // =========================================================================
  // MAP 1: SUBMARINE
  // =========================================================================
  private buildSubmarine(): void {
    const navyMat = new THREE.MeshStandardMaterial({
      color: 0x264463,
      roughness: 0.52,
      metalness: 0.28,
    });
    const deckMat = new THREE.MeshStandardMaterial({
      color: 0x355c7d,
      roughness: 0.65,
      metalness: 0.16,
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

    // Lower curved belly under hull
    const belly = new THREE.Mesh(new THREE.CylinderGeometry(3.15, 2.7, 16.0, 16), navyMat);
    belly.rotation.z = Math.PI / 2;
    belly.scale.set(0.65, 1, 1);
    belly.position.set(0, -1.35, 0);
    this.root.add(belly);

    // Bow: Box (3.2 x 1.0 x 4.0) at (9.2, -0.508, 0) (offset avoids coplanar y=0 z-fighting with hull)
    const bow = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.0, 4.0), navyMat);
    bow.position.set(9.2, -0.508, 0);
    bow.receiveShadow = true;
    bow.castShadow = true;
    this.root.add(bow);

    // Decorative yellow submarine nose cone past x=10.8 (below deck surface)
    const nose = new THREE.Mesh(new THREE.SphereGeometry(1.9, 16, 14), yellowMat);
    nose.scale.set(1.1, 0.55, 1.04);
    nose.position.set(10.75, -0.55, 0);
    nose.castShadow = true;
    this.root.add(nose);

    // Stern: Box (3.2 x 1.0 x 4.0) at (-9.2, -0.508, 0) (offset avoids coplanar y=0 z-fighting with hull)
    const stern = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.0, 4.0), navyMat);
    stern.position.set(-9.2, -0.508, 0);
    stern.receiveShadow = true;
    stern.castShadow = true;
    this.root.add(stern);

    // Stern rounded tail & spinning brass propeller
    const tailCap = new THREE.Mesh(new THREE.ConeGeometry(1.85, 2.2, 12), yellowMat);
    tailCap.rotation.z = Math.PI / 2;
    tailCap.scale.set(0.56, 1, 1);
    tailCap.position.set(-11.4, -0.55, 0);
    this.root.add(tailCap);

    const propGroup = new THREE.Group();
    propGroup.position.set(-12.55, -0.55, 0);
    for (let i = 0; i < 4; i++) {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.25, 0.34), brassMat);
      blade.rotation.x = (i * Math.PI) / 4;
      propGroup.add(blade);
    }
    this.root.add(propGroup);
    this.subPropeller = propGroup;

    // Yellow safety stripes along hull deck edges
    for (const side of [-1, 1]) {
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(15.6, 0.04, 0.24), yellowMat);
      stripe.position.set(0, 0.01, side * 3.02);
      stripe.receiveShadow = true;
      this.root.add(stripe);

      // Decorative marine bollards near deck corners
      for (const bx of [-6.8, -3.8, 3.8, 6.8]) {
        const bollard = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 0.22, 10), darkTrimMat);
        bollard.position.set(bx, 0.1, side * 2.98);
        bollard.castShadow = true;
        this.root.add(bollard);
      }

      // Cute orange life buoys along side hull
      for (const lx of [-5.2, 5.2]) {
        const buoy = new THREE.Mesh(
          new THREE.TorusGeometry(0.32, 0.095, 8, 16),
          new THREE.MeshStandardMaterial({ color: 0xff595e, roughness: 0.6 })
        );
        buoy.position.set(lx, -0.45, side * 3.24);
        this.root.add(buoy);
      }
    }

    // Central Conning Tower: Box (4.0 x 2.9 x 2.8) at (0, 1.45, 0) (top y = 2.9)
    const tower = new THREE.Mesh(new THREE.BoxGeometry(4.0, 2.9, 2.8), yellowMat);
    tower.position.set(0, 1.45, 0);
    tower.castShadow = true;
    tower.receiveShadow = true;
    this.root.add(tower);

    // Navy stripe band around conning tower
    const towerBand = new THREE.Mesh(new THREE.BoxGeometry(4.06, 0.52, 2.86), navyMat);
    towerBand.position.set(0, 1.85, 0);
    this.root.add(towerBand);

    // Glowing portholes on tower sides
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

    // Climbable steps on both sides of tower:
    // Lower: (1.2 x 0.9 x 2.4) at (±3.2, 0.45, 0)
    // Upper: (1.0 x 1.9 x 2.4) at (±2.3, 0.95, 0)
    for (const side of [-1, 1]) {
      const lowerStep = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.9, 2.4), navyMat);
      lowerStep.position.set(side * 3.2, 0.45, 0);
      lowerStep.castShadow = true;
      lowerStep.receiveShadow = true;
      this.root.add(lowerStep);

      const lowerTread = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.08, 2.36), yellowMat);
      lowerTread.position.set(side * 3.2, 0.87, 0);
      lowerTread.receiveShadow = true;
      this.root.add(lowerTread);

      const upperStep = new THREE.Mesh(new THREE.BoxGeometry(1.0, 1.9, 2.38), navyMat);
      upperStep.position.set(side * 2.3, 0.95, 0);
      upperStep.castShadow = true;
      upperStep.receiveShadow = true;
      this.root.add(upperStep);

      const upperTread = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.08, 2.36), yellowMat);
      upperTread.position.set(side * 2.3, 1.87, 0);
      upperTread.receiveShadow = true;
      this.root.add(upperTread);
    }

    // Periscope & Warning Beacons on top of tower (x = ±1.4, z = 0)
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
    }

    // Animated rising translucent ocean surface
    const oceanGeo = new THREE.PlaneGeometry(130, 130, 44, 44);
    oceanGeo.rotateX(-Math.PI / 2);
    const posAttr = oceanGeo.attributes.position as THREE.BufferAttribute;
    this.subOceanBaseY = new Float32Array(posAttr.count);
    for (let i = 0; i < posAttr.count; i++) {
      this.subOceanBaseY[i] = posAttr.getY(i);
    }

    const oceanMat = new THREE.MeshStandardMaterial({
      color: 0x1ac8db,
      roughness: 0.16,
      metalness: 0.1,
      transparent: true,
      opacity: 0.78,
    });
    const oceanMesh = new THREE.Mesh(oceanGeo, oceanMat);
    oceanMesh.position.set(0, -1.2, 0);
    oceanMesh.receiveShadow = true;
    this.root.add(oceanMesh);
    this.subOceanMesh = oceanMesh;
    this.subWaterPlane = oceanMesh;

    // Deep seabed tint beneath translucent water
    const deepFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(150, 150),
      new THREE.MeshBasicMaterial({ color: 0x0b5269 })
    );
    deepFloor.rotation.x = -Math.PI / 2;
    deepFloor.position.y = -6.5;
    this.root.add(deepFloor);

    // Foam trim ring hugging the submarine hull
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

  private updateSubmarine(hazard: HazardSnapshot | null, _dt: number, time: number): void {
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

    // Gentle wave vertices on ocean
    if (this.subOceanMesh && this.subOceanBaseY) {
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
      if (rising) {
        const flash = 0.5 + 0.5 * Math.sin(time * 12 + i * Math.PI);
        mat.emissiveIntensity = 0.4 + flash * 1.8;
      } else {
        mat.emissiveIntensity = 0.18;
      }
    }
  }

  // =========================================================================
  // MAP 2: ICEBERG
  // =========================================================================
  private buildIceberg(): void {
    // Deep arctic sea
    const oceanGeo = new THREE.PlaneGeometry(140, 140, 32, 32);
    oceanGeo.rotateX(-Math.PI / 2);
    const oceanMat = new THREE.MeshStandardMaterial({
      color: 0x0b729c,
      roughness: 0.22,
      metalness: 0.12,
    });
    const ocean = new THREE.Mesh(oceanGeo, oceanMat);
    ocean.position.y = -3.2;
    ocean.receiveShadow = true;
    this.root.add(ocean);
    this.iceOceanMesh = ocean;

    // Distant decorative low-poly icebergs around the horizon
    const bgIceMat = new THREE.MeshStandardMaterial({
      color: 0xdff6ff,
      roughness: 0.6,
      metalness: 0.05,
    });
    for (let i = 0; i < 10; i++) {
      const angle = (i / 10) * Math.PI * 2 + 0.2;
      const dist = 25 + (i % 3) * 6;
      const h = 3.5 + (i % 4) * 2.2;
      const berg = new THREE.Mesh(new THREE.ConeGeometry(2.6 + (i % 3) * 0.9, h, 5), bgIceMat);
      berg.position.set(Math.cos(angle) * dist, -3.2 + h * 0.42, Math.sin(angle) * dist);
      berg.rotation.y = i * 0.9;
      this.root.add(berg);
    }

    // Center hex floe (id: 0) radius 4.8 + 6 outer hex floes (id: 1..6) radius 3.4 at dist 7.6
    this.createIceTile(0, 0, 0, 4.8);
    for (let k = 0; k < 6; k++) {
      const a = (k * Math.PI) / 3;
      this.createIceTile(k + 1, Math.cos(a) * 7.6, Math.sin(a) * 7.6, 3.4);
    }

    // Gentle drifting 3D snowflakes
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

  private createIceTile(id: number, x: number, z: number, radius: number): void {
    const group = new THREE.Group();
    group.position.set(x, -0.7, z);

    const snowTopMat = new THREE.MeshStandardMaterial({
      color: 0xf4fbff,
      roughness: 0.42,
      metalness: 0.06,
    });
    const glacierMat = new THREE.MeshStandardMaterial({
      color: 0x5cc8ff,
      roughness: 0.22,
      metalness: 0.1,
    });

    // Top frost cap (height 0.28, top at +0.7 -> world y = 0.0)
    const cap = new THREE.Mesh(
      new THREE.CylinderGeometry(radius, radius * 0.99, 0.28, 6),
      snowTopMat
    );
    cap.position.y = 0.56;
    cap.receiveShadow = true;
    cap.castShadow = true;
    group.add(cap);

    // Glacier crystal base (height 1.12)
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.99, radius * 0.86, 1.12, 6),
      glacierMat
    );
    base.position.y = -0.14;
    base.receiveShadow = true;
    base.castShadow = true;
    group.add(base);

    // Glowing warning crack ring visible while shaking
    const crackRing = new THREE.Mesh(
      new THREE.RingGeometry(radius * 0.55, radius * 0.92, 6),
      new THREE.MeshBasicMaterial({
        color: 0x00f5ff,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
      })
    );
    crackRing.rotation.x = -Math.PI / 2;
    crackRing.rotation.z = Math.PI / 6;
    crackRing.position.y = 0.715;
    crackRing.visible = false;
    group.add(crackRing);

    this.root.add(group);
    this.iceTiles.set(id, { id, baseX: x, baseZ: z, group, crackRing });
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
        continue;
      }

      visual.group.visible = true;
      if (tileState.state === 'shaking') {
        const jx = Math.sin(time * 42 + tileState.id) * 0.09;
        const jz = Math.cos(time * 37 + tileState.id) * 0.09;
        visual.group.position.set(visual.baseX + jx, -0.7, visual.baseZ + jz);
        visual.group.rotation.set(
          Math.sin(time * 30) * 0.045,
          0,
          Math.cos(time * 28) * 0.045
        );
        visual.crackRing.visible = true;
        const mat = visual.crackRing.material as THREE.MeshBasicMaterial;
        mat.opacity = 0.45 + 0.55 * Math.abs(Math.sin(time * 11));
        mat.color.setHex(Math.sin(time * 14) > 0 ? 0x00f5ff : 0xff595e);
      } else if (tileState.state === 'sinking') {
        visual.group.position.set(visual.baseX, -0.7 + tileState.sinkY, visual.baseZ);
        visual.group.rotation.set(0.18, 0, Math.sin(tileState.id) * 0.22);
        visual.crackRing.visible = true;
      } else {
        visual.group.position.set(visual.baseX, -0.7, visual.baseZ);
        visual.group.rotation.set(0, 0, 0);
        visual.crackRing.visible = false;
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

    const creamMat = new THREE.MeshStandardMaterial({
      color: 0xfff5e4,
      roughness: 0.48,
      metalness: 0.14,
    });
    const redMat = new THREE.MeshStandardMaterial({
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

    // Fuselage: Box (16.0 x 1.2 x 3.8) at (0, -0.6, 0) (top y = 0)
    const fuselage = new THREE.Mesh(new THREE.BoxGeometry(16.0, 1.2, 3.8), creamMat);
    fuselage.position.set(0, -0.6, 0);
    fuselage.receiveShadow = true;
    fuselage.castShadow = true;
    planeGroup.add(fuselage);

    // Decorative rounded belly & racing stripes on fuselage
    const underBelly = new THREE.Mesh(new THREE.CylinderGeometry(1.85, 1.85, 15.8, 16), redMat);
    underBelly.rotation.z = Math.PI / 2;
    underBelly.scale.set(0.55, 1, 1);
    underBelly.position.set(0, -1.25, 0);
    planeGroup.add(underBelly);

    for (const side of [-1, 1]) {
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(15.6, 0.24, 0.08), redMat);
      stripe.position.set(0, -0.5, side * 1.92);
      planeGroup.add(stripe);
    }

    // Wings: Box (5.2 x 0.9 x 17.2) at (0, -0.458, 0) (offset avoids coplanar y=0 z-fighting with fuselage)
    const wings = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.9, 17.2), redMat);
    wings.position.set(0, -0.458, 0);
    wings.receiveShadow = true;
    wings.castShadow = true;
    planeGroup.add(wings);

    // White wing roundel stripes & circles on wingtips
    for (const side of [-1, 1]) {
      const wingStripe = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.03, 1.5), creamMat);
      wingStripe.position.set(0, 0.002, side * 6.8);
      wingStripe.receiveShadow = true;
      planeGroup.add(wingStripe);

      const starDisk = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 0.03, 18), goldMat);
      starDisk.position.set(0, 0.002, side * 5.2);
      starDisk.receiveShadow = true;
      planeGroup.add(starDisk);

      // Twin Wing Radial Engines + Spinning Propellers (front edge of wing x = +2.8, z = ±4.5)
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
    }

    // Tail Stabilizer: Box (3.4 x 0.8 x 7.4) at (-6.8, -0.2, 0) (top y = 0.2)
    const tail = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.8, 7.4), creamMat);
    tail.position.set(-6.8, -0.2, 0);
    tail.receiveShadow = true;
    tail.castShadow = true;
    planeGroup.add(tail);

    const tailTrim = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.04, 7.2), redMat);
    tailTrim.position.set(-7.6, 0.21, 0);
    tailTrim.receiveShadow = true;
    planeGroup.add(tailTrim);

    // Vertical Tail Fin at rear (x = -7.8 out of spawn paths)
    const tailFin = new THREE.Mesh(new THREE.BoxGeometry(2.0, 2.3, 0.36), redMat);
    tailFin.position.set(-7.5, 1.3, 0);
    tailFin.castShadow = true;
    tailFin.receiveShadow = true;
    planeGroup.add(tailFin);

    // Cockpit Dome Obstacle: Box (2.6 x 1.1 x 2.6) at (5.8, 0.55, 0)
    const cockpit = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.1, 2.6), redMat);
    cockpit.position.set(5.8, 0.55, 0);
    cockpit.castShadow = true;
    cockpit.receiveShadow = true;
    planeGroup.add(cockpit);

    const cockpitRoof = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.2, 2.4), creamMat);
    cockpitRoof.position.set(5.8, 1.12, 0);
    planeGroup.add(cockpitRoof);

    const windshield = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.62, 2.15), windowMat);
    windshield.position.set(7.05, 0.64, 0);
    planeGroup.add(windshield);

    // Nose cone & main front propeller at x = +8.2
    const nose = new THREE.Mesh(new THREE.SphereGeometry(1.55, 14, 12), redMat);
    nose.scale.set(0.85, 0.55, 1.15);
    nose.position.set(8.0, -0.55, 0);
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

    // Fluffy streaming 3D clouds beneath & around the plane
    const cloudMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.92,
      metalness: 0.0,
    });
    for (let i = 0; i < 18; i++) {
      const cg = new THREE.Group();
      const puffCount = 3 + (i % 3);
      for (let p = 0; p < puffCount; p++) {
        const s = 1.4 + ((i + p) % 3) * 0.65;
        const puff = new THREE.Mesh(new THREE.SphereGeometry(s, 10, 8), cloudMat);
        puff.scale.set(1.35, 0.72, 1.1);
        puff.position.set((p - 1) * 1.4, (p % 2) * 0.45, ((i + p) % 2 - 0.5) * 0.9);
        cg.add(puff);
      }
      cg.position.set(
        (Math.random() - 0.5) * 90,
        -5.5 - Math.random() * 14,
        (Math.random() - 0.5) * 58
      );
      this.root.add(cg);
      this.clouds.push({
        group: cg,
        speed: 14 + Math.random() * 10,
        span: 48,
      });
    }

    // Wind gust streak ribbons across the plane
    const ribbonGeo = new THREE.PlaneGeometry(3.2, 0.14);
    ribbonGeo.rotateX(-Math.PI / 2);
    const ribbonMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    for (let i = 0; i < 14; i++) {
      const mesh = new THREE.Mesh(ribbonGeo.clone(), ribbonMat.clone());
      const offset = new THREE.Vector3(
        (Math.random() - 0.5) * 14,
        0.35 + Math.random() * 2.2,
        (Math.random() - 0.5) * 16
      );
      mesh.position.copy(offset);
      this.root.add(mesh);
      this.windRibbons.push({
        mesh,
        offset,
        speedScale: 0.8 + Math.random() * 0.6,
      });
    }
    ribbonGeo.dispose();
    ribbonMat.dispose();
  }

  private updateSkywing(hazard: HazardSnapshot | null, dt: number, _time: number): void {
    // Spin propellers rapidly
    for (const prop of this.propellers) {
      prop.rotation.x += dt * 28;
    }

    // Stream clouds along -X to convey fast forward flight toward +X
    for (const cloud of this.clouds) {
      cloud.group.position.x -= cloud.speed * dt;
      if (cloud.group.position.x < -cloud.span) {
        cloud.group.position.x = cloud.span;
        cloud.group.position.z = (Math.random() - 0.5) * 58;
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

      mat.opacity = Math.min(0.62, windStrength / 14);
      const speed = (10 + windStrength * 1.4) * r.speedScale;
      r.offset.x += dirX * speed * dt;
      r.offset.z += dirZ * speed * dt;
      if (Math.abs(r.offset.x) > 10) r.offset.x = -Math.sign(r.offset.x) * 10;
      if (Math.abs(r.offset.z) > 10) r.offset.z = -Math.sign(r.offset.z) * 10;

      r.mesh.position.copy(r.offset);
      r.mesh.rotation.y = -ribbonYaw;
    }
  }
}
