import * as CANNON from 'cannon-es';
import type {
  CustomMapDefinition,
  CustomMapTheme,
  DestructibleTileSnapshot,
  HazardSnapshot,
  IceTileState,
  MapId,
  MapPropSnapshot,
  TeamId,
} from '../types';
import { MAP_IDS, MAPS } from '../constants';

export const COL_ARENA = 1;
export const COL_FIGHTER = 2;
export const COL_WEAPON = 4;
export const COL_BALL = 8;

interface IceTileInternal extends IceTileState {
  body: CANNON.Body;
  radius: number;
  shakeTimer: number;
  removedFromWorld: boolean;
}

export interface ArenaHazardFighterInput {
  id: string;
  x: number;
  y: number;
  z: number;
  alive: boolean;
  knockedOut: boolean;
}

export interface ArenaHazardForce {
  id: string;
  impulseX: number;
  impulseY: number;
  impulseZ: number;
  damage: number;
  hitText?: string;
}

export interface ArenaHazardEvent {
  type: 'hit' | 'explosion' | 'glassBreak' | 'tileBreak';
  x: number;
  y: number;
  z: number;
  targetId?: string;
  text?: string;
  intensity?: number;
}

export interface ClimbableWall {
  kind: 'box' | 'cylinder';
  x: number;
  z: number;
  halfW: number;
  halfD: number;
  radius: number;
  minY: number;
  maxY: number;
}

export interface ArenaHandle {
  map: MapId;
  arenaMaterial: CANNON.Material;
  arenaBodies: CANNON.Body[];
  isOverSafeGround(x: number, z: number, margin?: number): boolean;
  getSafeDropPoint(rng?: () => number): { x: number; y: number; z: number };
  getSurfaceY(x: number, z: number): number | null;
  getKothCenter(): { x: number; y: number; z: number };
  getInitialMapProps(): MapPropSnapshot[];
  updateHazard(dt: number, roundTimer: number, suddenDeath: boolean): void;
  getHazardSnapshot(): HazardSnapshot;
  getEliminationType(y: number): 'splash' | 'fallout' | null;
  getWindForce(): { fx: number; fz: number };
  getWaterSurfaceY?(): number | null;
  getClimbableWalls?(): ClimbableWall[];
  getConveyorForce?(): {
    beltDir: number;
    beltSpeed: number;
    minX: number;
    maxX: number;
    maxAbsZ: number;
    axis?: 'x' | 'z';
    minZ?: number;
    maxZ?: number;
  } | null;
  getConveyorZones?(): Array<{
    beltDir: number;
    beltSpeed: number;
    minX: number;
    maxX: number;
    minZ: number;
    maxZ: number;
    axis: 'x' | 'z';
  }>;
  consumeSleighDrop?(): boolean;
  getBlackholeState?(): { phase: 'calm' | 'warning' | 'sucking'; pullStrength: number } | null;
  getFighterHazardForces?(fighters: ArenaHazardFighterInput[]): ArenaHazardForce[];
  consumeHazardEvents?(): ArenaHazardEvent[];
  triggerGoalFlash?(team: TeamId): void;
  triggerHazardSurge?(): void;
  getDestructibleTiles?(): DestructibleTileSnapshot[];
  stepDestructibleFloor?(
    fighters: ArenaHazardFighterInput[],
    dt: number,
  ): Array<{ type: 'tileBreak' | 'glassBreak'; x: number; y: number; z: number; text: string }>;
  damageTileAt?(
    x: number,
    y: number,
    z: number,
    radius: number,
    dmg: number,
  ): Array<{ type: 'tileBreak' | 'glassBreak'; x: number; y: number; z: number; text: string }>;
  getCustomSpawnPoints?(): Array<[number, number, number]>;
  getPlazaPads?(): Array<{ map: MapId; x: number; z: number; radius: number }>;
  setPlazaVoteCounts?(countsByMap: Record<string, number>): void;
  setPlazaGachaUser?(name: string | null): void;
  getPlazaGachaPos?(): { x: number; z: number; radius: number };
  dispose(): void;
}

function createStaticBox(
  world: CANNON.World,
  material: CANNON.Material,
  wx: number,
  wy: number,
  wz: number,
  x: number,
  y: number,
  z: number,
  rotY = 0,
): CANNON.Body {
  const body = new CANNON.Body({
    mass: 0,
    type: CANNON.Body.STATIC,
    material,
    position: new CANNON.Vec3(x, y, z),
    collisionFilterGroup: COL_ARENA,
    collisionFilterMask: COL_FIGHTER | COL_WEAPON | COL_BALL,
  });
  if (rotY !== 0) {
    body.quaternion.setFromAxisAngle(new CANNON.Vec3(0, 1, 0), rotY);
  }
  body.addShape(new CANNON.Box(new CANNON.Vec3(wx * 0.5, wy * 0.5, wz * 0.5)));
  world.addBody(body);
  return body;
}

function createStaticCylinder(
  world: CANNON.World,
  material: CANNON.Material,
  x: number,
  y: number,
  z: number,
  radius: number,
  height: number,
  segments: number,
): CANNON.Body {
  const body = new CANNON.Body({
    mass: 0,
    type: CANNON.Body.STATIC,
    material,
    position: new CANNON.Vec3(x, y, z),
    collisionFilterGroup: COL_ARENA,
    collisionFilterMask: COL_FIGHTER | COL_WEAPON | COL_BALL,
  });
  body.addShape(new CANNON.Cylinder(radius, radius, height, segments));
  world.addBody(body);
  return body;
}

function isPointInRotatedBox2D(
  x: number,
  z: number,
  cx: number,
  cz: number,
  rotY: number,
  halfW: number,
  halfD: number,
  margin: number,
): boolean {
  const dx = x - cx;
  const dz = z - cz;
  const cos = Math.cos(rotY);
  const sin = Math.sin(rotY);
  const u = dx * cos - dz * sin;
  const v = dx * sin + dz * cos;
  return (
    Math.abs(u) <= Math.max(0.05, halfW - margin) &&
    Math.abs(v) <= Math.max(0.05, halfD - margin)
  );
}

const OCT_SIN = Math.sin(Math.PI / 8); // ~0.3826834324
const OCT_COS = Math.cos(Math.PI / 8); // ~0.9238795325

/**
 * Exact point-in-octagon test matching CANNON.Cylinder(R, R, h, 8),
 * whose vertices sit at theta = k * pi/4 starting on +Z.
 */
function isPointInOctagon(
  x: number,
  z: number,
  cx: number,
  cz: number,
  radius: number,
  margin: number,
): boolean {
  const r = Math.max(0.1, radius - margin);
  const dx = Math.abs(x - cx);
  const dz = Math.abs(z - cz);
  const apothem = r * OCT_COS;
  return OCT_SIN * dx + OCT_COS * dz <= apothem && OCT_COS * dx + OCT_SIN * dz <= apothem;
}

function isPointInBox2D(
  x: number,
  z: number,
  cx: number,
  cz: number,
  halfW: number,
  halfD: number,
  margin: number,
): boolean {
  return (
    Math.abs(x - cx) <= Math.max(0.05, halfW - margin) &&
    Math.abs(z - cz) <= Math.max(0.05, halfD - margin)
  );
}

/**
 * Exact point-in-hexagon test matching CANNON.Cylinder(R, R, h, 6),
 * whose vertices sit at theta = k * pi/3 starting on +Z.
 */
function isPointInHex(x: number, z: number, cx: number, cz: number, radius: number, margin: number): boolean {
  const r = Math.max(0.1, radius - margin);
  const dx = Math.abs(x - cx);
  const dz = Math.abs(z - cz);
  const apothem = r * 0.8660254037844386;
  return dx <= apothem && 0.5 * dx + 0.8660254037844386 * dz <= apothem;
}

export function buildArena(
  world: CANNON.World,
  mapId: MapId,
  fighterMaterial: CANNON.Material,
  weaponMaterial: CANNON.Material,
  options?: {
    isSoccerMode?: boolean;
    customMap?: CustomMapDefinition | null;
    plazaVoteOptions?: MapId[];
  },
): ArenaHandle {
  const arenaMaterial = new CANNON.Material(`arena_${mapId}`);
  const groundFriction = mapId === 'iceberg' ? 0.04 : MAPS[mapId].friction;

  const fighterGroundContact = new CANNON.ContactMaterial(fighterMaterial, arenaMaterial, {
    friction: groundFriction,
    restitution: 0.06,
    contactEquationStiffness: 1e7,
    contactEquationRelaxation: 3,
  });
  const weaponGroundContact = new CANNON.ContactMaterial(weaponMaterial, arenaMaterial, {
    friction: mapId === 'iceberg' || mapId === 'ice_rink' ? 0.05 : 0.45,
    restitution: 0.25,
    contactEquationStiffness: 1e7,
    contactEquationRelaxation: 3,
  });

  world.addContactMaterial(fighterGroundContact);
  world.addContactMaterial(weaponGroundContact);

  const arenaBodies: CANNON.Body[] = [];

  if (mapId === 'gauntlet') {
    arenaBodies.push(
      createStaticBox(world, arenaMaterial, 12, 1.4, 10, 0, -0.7, 32), // Start Deck
      createStaticBox(world, arenaMaterial, 12, 1.4, 14, 0, -0.7, 18), // Sweeper Deck
      createStaticBox(world, arenaMaterial, 9, 1.4, 14, 0, -0.7, 2), // Hammer + Reverse Conveyor
      createStaticBox(world, arenaMaterial, 10, 1.4, 8, 0, -0.7, -26), // Jump-Pad Deck
      createStaticBox(world, arenaMaterial, 14, 1.4, 8, 0, -0.7, -35), // Finish Arch Deck
    );

    const glassRows = [-8.2, -10.9, -13.6, -16.3, -19.0, -21.7];
    interface GlassTileInternal extends DestructibleTileSnapshot {
      body: CANNON.Body;
    }
    const glassTiles: GlassTileInternal[] = [];
    glassRows.forEach((gz, rowIdx) => {
      const fragileSide = Math.random() < 0.5 ? -1 : 1;
      for (const side of [-1, 1] as const) {
        const gx = side * 2.2;
        const isFragile = side === fragileSide;
        const body = createStaticBox(world, arenaMaterial, 3.6, 0.36, 2.2, gx, -0.18, gz);
        arenaBodies.push(body);
        glassTiles.push({
          id: `glass_${rowIdx}_${side < 0 ? 'l' : 'r'}`,
          floor: 1,
          x: gx,
          y: 0,
          z: gz,
          wx: 3.6,
          wz: 2.2,
          hp: isFragile ? 1 : 999,
          maxHp: isFragile ? 1 : 999,
          broken: false,
          glass: true,
          body,
        });
      }
    });

    let time = 0;
    let sweeperAngle1 = 0;
    let sweeperAngle2 = Math.PI * 0.5;
    let hammerAngle1 = 0;
    let hammerAngle2 = 0;
    let beltOffset = 0;
    const hitCooldowns = new Map<string, number>();
    const pendingHazardEvents: ArenaHazardEvent[] = [];

    const solidDecks = [
      { cx: 0, cz: 32, hw: 6, hd: 5 },
      { cx: 0, cz: 18, hw: 6, hd: 7 },
      { cx: 0, cz: 2, hw: 4.5, hd: 7 },
      { cx: 0, cz: -26, hw: 5, hd: 4 },
      { cx: 0, cz: -35, hw: 7, hd: 4 },
    ];

    const getSurfaceY = (x: number, z: number): number | null => {
      for (const d of solidDecks) {
        if (isPointInBox2D(x, z, d.cx, d.cz, d.hw, d.hd, 0)) return 0;
      }
      for (const g of glassTiles) {
        if (!g.broken && isPointInBox2D(x, z, g.x, g.z, g.wx * 0.5, g.wz * 0.5, 0)) return 0;
      }
      return null;
    };

    const isOverSafeGround = (x: number, z: number, margin = 0): boolean => {
      for (const d of solidDecks) {
        if (isPointInBox2D(x, z, d.cx, d.cz, d.hw, d.hd, margin)) return true;
      }
      for (const g of glassTiles) {
        if (!g.broken && isPointInBox2D(x, z, g.x, g.z, g.wx * 0.5, g.wz * 0.5, margin)) {
          return true;
        }
      }
      return false;
    };

    return {
      map: mapId,
      arenaMaterial,
      arenaBodies,
      isOverSafeGround,
      getSafeDropPoint(rng: () => number = Math.random) {
        const pick = rng();
        if (pick < 0.3) return { x: (rng() * 2 - 1) * 4.5, y: 0, z: 18 + (rng() * 2 - 1) * 5 };
        if (pick < 0.6) return { x: (rng() * 2 - 1) * 3.5, y: 0, z: 2 + (rng() * 2 - 1) * 5 };
        if (pick < 0.8) return { x: (rng() * 2 - 1) * 3.8, y: 0, z: -26 + (rng() * 2 - 1) * 2.5 };
        return { x: (rng() * 2 - 1) * 4.8, y: 0, z: 32 + (rng() * 2 - 1) * 3.5 };
      },
      getSurfaceY,
      getKothCenter: () => ({ x: 0, y: 0, z: 2 }),
      getInitialMapProps: (): MapPropSnapshot[] => [
        { id: 'pad_gauntlet_l', kind: 'jump_pad', x: -2.6, y: 0, z: -26, rotY: 0, cooldown: 0, activeTimer: 0 },
        { id: 'pad_gauntlet_r', kind: 'jump_pad', x: 2.6, y: 0, z: -26, rotY: 0, cooldown: 0, activeTimer: 0 },
      ],
      updateHazard(dt: number) {
        time += dt;
        sweeperAngle1 += dt * 1.9;
        sweeperAngle2 -= dt * 2.2;
        hammerAngle1 = Math.sin(time * 2.1) * 1.05;
        hammerAngle2 = Math.sin(time * 2.1 + Math.PI) * 1.05;
        beltOffset = (beltOffset + dt * 3.4) % 4;
        for (const [k, rem] of hitCooldowns.entries()) {
          if (rem <= dt) hitCooldowns.delete(k);
          else hitCooldowns.set(k, rem - dt);
        }
      },
      getHazardSnapshot(): HazardSnapshot {
        return {
          map: 'gauntlet',
          time,
          sweeperAngle1,
          sweeperAngle2,
          hammerAngle1,
          hammerAngle2,
          beltOffset,
          warning: null,
        };
      },
      getEliminationType(y: number) {
        return y < MAPS.gauntlet.killY ? 'fallout' : null;
      },
      getWindForce() {
        return { fx: 0, fz: 0 };
      },
      getConveyorForce() {
        return {
          beltDir: 1,
          beltSpeed: 3.4,
          minX: -4.5,
          maxX: 4.5,
          maxAbsZ: 9.0,
          axis: 'z',
          minZ: -5.0,
          maxZ: 9.0,
        };
      },
      getDestructibleTiles(): DestructibleTileSnapshot[] {
        return glassTiles.map(({ body: _b, ...snap }) => ({ ...snap }));
      },
      stepDestructibleFloor(fighters) {
        const events: Array<{ type: 'tileBreak' | 'glassBreak'; x: number; y: number; z: number; text: string }> = [];
        for (const g of glassTiles) {
          if (g.broken || g.hp > 500) continue;
          for (const f of fighters) {
            if (!f.alive) continue;
            if (
              Math.abs(f.x - g.x) <= g.wx * 0.5 &&
              Math.abs(f.z - g.z) <= g.wz * 0.5 &&
              Math.abs(f.y - 0.55 - g.y) <= 0.55
            ) {
              g.hp = 0;
              g.broken = true;
              if (g.body.world) world.removeBody(g.body);
              events.push({
                type: 'glassBreak',
                x: g.x,
                y: g.y,
                z: g.z,
                text: '💎 KÍNH VỠ!',
              });
              break;
            }
          }
        }
        return events;
      },
      damageTileAt(x, _y, z, radius, dmg) {
        const events: Array<{ type: 'tileBreak' | 'glassBreak'; x: number; y: number; z: number; text: string }> = [];
        if (dmg < 10) return events;
        for (const g of glassTiles) {
          if (g.broken || g.hp > 500) continue;
          if (Math.hypot(g.x - x, g.z - z) <= radius + 1.5) {
            g.hp = 0;
            g.broken = true;
            if (g.body.world) world.removeBody(g.body);
            events.push({ type: 'glassBreak', x: g.x, y: g.y, z: g.z, text: '💎 KÍNH VỠ!' });
          }
        }
        return events;
      },
      getFighterHazardForces(fighters) {
        const forces: ArenaHazardForce[] = [];
        const sweepers = [
          { key: 'sw1', bz: 21.0, ang: sweeperAngle1, omega: 1.9 },
          { key: 'sw2', bz: 15.0, ang: sweeperAngle2, omega: -2.2 },
        ];
        const hammers = [
          { key: 'hm1', bz: 5.2, ang: hammerAngle1, phase: time * 2.1 },
          { key: 'hm2', bz: -1.2, ang: hammerAngle2, phase: time * 2.1 + Math.PI },
        ];

        for (const f of fighters) {
          if (!f.alive) continue;
          if (f.y < 1.15 && f.y > -0.8) {
            for (const sw of sweepers) {
              const cdKey = `${sw.key}_${f.id}`;
              if (hitCooldowns.has(cdKey)) continue;
              const ux = Math.cos(sw.ang);
              const uz = Math.sin(sw.ang);
              const dx = f.x;
              const dz = f.z - sw.bz;
              const along = dx * ux + dz * uz;
              const perp = -dx * uz + dz * ux;
              if (Math.abs(along) <= 4.8 && Math.abs(perp) <= 0.78) {
                hitCooldowns.set(cdKey, 0.45);
                const sign = (along >= 0 ? 1 : -1) * Math.sign(sw.omega);
                const tx = -uz * sign;
                const tz = ux * sign;
                forces.push({
                  id: f.id,
                  impulseX: tx * 12.5,
                  impulseY: 5.0,
                  impulseZ: tz * 12.5,
                  damage: 10,
                  hitText: '🌀 QUÉT SẠCH!',
                });
                pendingHazardEvents.push({
                  type: 'hit',
                  x: f.x,
                  y: f.y + 0.5,
                  z: f.z,
                  text: '🌀 QUÉT SẠCH!',
                  intensity: 1.1,
                });
              }
            }
          }

          for (const hm of hammers) {
            const cdKey = `${hm.key}_${f.id}`;
            if (hitCooldowns.has(cdKey)) continue;
            const hx = Math.sin(hm.ang) * 4.6;
            const hy = 5.2 - Math.cos(hm.ang) * 4.6;
            if (Math.hypot(f.x - hx, f.y - hy, f.z - hm.bz) <= 1.35) {
              hitCooldowns.set(cdKey, 0.55);
              const swingSign = Math.cos(hm.phase) >= 0 ? 1 : -1;
              forces.push({
                id: f.id,
                impulseX: swingSign * 15.5,
                impulseY: 6.2,
                impulseZ: -1.5,
                damage: 16,
                hitText: '🔨 BÚA ĐẬP!',
              });
              pendingHazardEvents.push({
                type: 'hit',
                x: f.x,
                y: f.y + 0.5,
                z: f.z,
                text: '🔨 BÚA ĐẬP!',
                intensity: 1.25,
              });
            }
          }
        }
        return forces;
      },
      consumeHazardEvents() {
        if (pendingHazardEvents.length === 0) return [];
        return pendingHazardEvents.splice(0, pendingHazardEvents.length);
      },
      dispose() {
        for (const body of arenaBodies) {
          if (body.world) world.removeBody(body);
        }
        world.removeContactMaterial(fighterGroundContact);
        world.removeContactMaterial(weaponGroundContact);
      },
    };
  }

  if (mapId === 'sky_tower') {
    interface TowerTileInternal extends DestructibleTileSnapshot {
      body: CANNON.Body;
    }
    const tiles: TowerTileInternal[] = [];
    const floors = [
      { floor: 3, topY: 8.4 },
      { floor: 2, topY: 4.2 },
      { floor: 1, topY: 0.0 },
    ];
    const coords = [-4.2, 0, 4.2];
    for (const fl of floors) {
      for (const gx of coords) {
        for (const gz of coords) {
          const isOuterCorner = fl.floor === 1 && Math.abs(gx) > 2 && Math.abs(gz) > 2;
          const hp = isOuterCorner ? 130 : 60;
          const body = createStaticBox(world, arenaMaterial, 4.0, 0.55, 4.0, gx, fl.topY - 0.275, gz);
          arenaBodies.push(body);
          tiles.push({
            id: `tower_f${fl.floor}_${gx}_${gz}`,
            floor: fl.floor,
            x: gx,
            y: fl.topY,
            z: gz,
            wx: 4.0,
            wz: 4.0,
            hp,
            maxHp: hp,
            broken: false,
            body,
          });
        }
      }
    }

    let time = 0;

    const getSurfaceY = (x: number, z: number): number | null => {
      let highest: number | null = null;
      for (const t of tiles) {
        if (t.broken) continue;
        if (isPointInBox2D(x, z, t.x, t.z, 2.0, 2.0, 0)) {
          if (highest === null || t.y > highest) highest = t.y;
        }
      }
      return highest;
    };

    const isOverSafeGround = (x: number, z: number, margin = 0): boolean => {
      for (const t of tiles) {
        if (!t.broken && isPointInBox2D(x, z, t.x, t.z, 2.0, 2.0, margin)) return true;
      }
      return false;
    };

    return {
      map: mapId,
      arenaMaterial,
      arenaBodies,
      isOverSafeGround,
      getSafeDropPoint(rng: () => number = Math.random) {
        const solid = tiles.filter((t) => !t.broken);
        const pool = solid.length > 0 ? solid : tiles;
        const t = pool[Math.floor(rng() * pool.length)];
        return { x: t.x + (rng() * 2 - 1) * 1.1, y: t.y, z: t.z + (rng() * 2 - 1) * 1.1 };
      },
      getSurfaceY,
      getKothCenter: () => ({ x: 0, y: 0, z: 0 }),
      getInitialMapProps: (): MapPropSnapshot[] => [],
      updateHazard(dt: number) {
        time += dt;
      },
      getHazardSnapshot(): HazardSnapshot {
        return {
          map: 'sky_tower',
          time,
          remainingFloor3: tiles.filter((t) => t.floor === 3 && !t.broken).length,
          remainingFloor2: tiles.filter((t) => t.floor === 2 && !t.broken).length,
          remainingFloor1: tiles.filter((t) => t.floor === 1 && !t.broken).length,
          warning: null,
        };
      },
      getEliminationType(y: number) {
        return y < MAPS.sky_tower.killY ? 'fallout' : null;
      },
      getWindForce() {
        return { fx: 0, fz: 0 };
      },
      getDestructibleTiles(): DestructibleTileSnapshot[] {
        return tiles.map(({ body: _b, ...snap }) => ({ ...snap }));
      },
      stepDestructibleFloor(fighters, dt) {
        const events: Array<{ type: 'tileBreak' | 'glassBreak'; x: number; y: number; z: number; text: string }> = [];
        for (const t of tiles) {
          if (t.broken) continue;
          let standing = 0;
          for (const f of fighters) {
            if (!f.alive) continue;
            if (
              Math.abs(f.x - t.x) <= 2.05 &&
              Math.abs(f.z - t.z) <= 2.05 &&
              Math.abs(f.y - 0.55 - t.y) <= 0.58
            ) {
              standing += 1;
            }
          }
          if (standing > 0) {
            t.hp = Math.max(0, t.hp - 24 * standing * dt);
            if (t.hp <= 0) {
              t.broken = true;
              if (t.body.world) world.removeBody(t.body);
              events.push({ type: 'tileBreak', x: t.x, y: t.y, z: t.z, text: '🧱 SẬP SÀN!' });
            }
          }
        }
        return events;
      },
      damageTileAt(x, y, z, radius, dmg) {
        const events: Array<{ type: 'tileBreak' | 'glassBreak'; x: number; y: number; z: number; text: string }> = [];
        for (const t of tiles) {
          if (t.broken) continue;
          if (Math.hypot(t.x - x, t.z - z) <= radius + 1.4 && Math.abs(t.y - y) <= 2.5) {
            t.hp = Math.max(0, t.hp - dmg);
            if (t.hp <= 0) {
              t.broken = true;
              if (t.body.world) world.removeBody(t.body);
              events.push({ type: 'tileBreak', x: t.x, y: t.y, z: t.z, text: '🧱 VỠ SÀN!' });
            }
          }
        }
        return events;
      },
      dispose() {
        for (const body of arenaBodies) {
          if (body.world) world.removeBody(body);
        }
        world.removeContactMaterial(fighterGroundContact);
        world.removeContactMaterial(weaponGroundContact);
      },
    };
  }

  if (mapId === 'plaza') {
    arenaBodies.push(createStaticBox(world, arenaMaterial, 22, 1.4, 18, 0, -0.7, 0));

    const padMaps: MapId[] =
      options?.plazaVoteOptions && options.plazaVoteOptions.length >= 3
        ? options.plazaVoteOptions.slice(0, 3)
        : ['submarine', 'volcano', 'gauntlet'];
    const padCoords = [-6, 0, 6];
    const padVotes = padMaps.map((m, i) => ({
      map: m,
      count: 0,
      x: padCoords[i] ?? 0,
      z: -5,
    }));

    let time = 0;
    let gachaTriggeredBy: string | null = null;
    let gachaLabelTimer = 0;

    return {
      map: mapId,
      arenaMaterial,
      arenaBodies,
      isOverSafeGround: (x, z, margin = 0) => isPointInBox2D(x, z, 0, 0, 11, 9, margin),
      getSafeDropPoint: (rng = Math.random) => ({
        x: (rng() * 2 - 1) * 7.5,
        y: 0,
        z: (rng() * 2 - 1) * 5.5,
      }),
      getSurfaceY: (x, z) => (isPointInBox2D(x, z, 0, 0, 11, 9, 0) ? 0 : null),
      getKothCenter: () => ({ x: 0, y: 0, z: 0 }),
      getInitialMapProps: (): MapPropSnapshot[] => [
        { id: 'pad_plaza_l', kind: 'jump_pad', x: -7.5, y: 0, z: 2.5, rotY: 0, cooldown: 0, activeTimer: 0 },
        { id: 'pad_plaza_r', kind: 'jump_pad', x: 7.5, y: 0, z: 2.5, rotY: 0, cooldown: 0, activeTimer: 0 },
      ],
      updateHazard(dt: number) {
        time += dt;
        if (gachaLabelTimer > 0) {
          gachaLabelTimer = Math.max(0, gachaLabelTimer - dt);
          if (gachaLabelTimer <= 0) gachaTriggeredBy = null;
        }
      },
      getHazardSnapshot(): HazardSnapshot {
        return {
          map: 'plaza',
          time,
          padVotes: padVotes.map((pv) => ({ ...pv })),
          gachaTriggeredBy,
          warning: null,
        };
      },
      getEliminationType: (y) => (y < MAPS.plaza.killY ? 'fallout' : null),
      getWindForce: () => ({ fx: 0, fz: 0 }),
      getPlazaPads: () => padVotes.map((pv) => ({ map: pv.map, x: pv.x, z: pv.z, radius: 1.85 })),
      setPlazaVoteCounts(countsByMap: Record<string, number>) {
        for (const pv of padVotes) {
          pv.count = countsByMap[pv.map] ?? 0;
        }
      },
      setPlazaGachaUser(name: string | null) {
        gachaTriggeredBy = name;
        gachaLabelTimer = name ? 3.0 : 0;
      },
      getPlazaGachaPos: () => ({ x: 0, z: 5.5, radius: 2.5 }),
      dispose() {
        for (const body of arenaBodies) {
          if (body.world) world.removeBody(body);
        }
        world.removeContactMaterial(fighterGroundContact);
        world.removeContactMaterial(weaponGroundContact);
      },
    };
  }

  if (mapId === 'custom') {
    const def = options?.customMap;
    const theme: CustomMapTheme =
      def?.theme === 'lava' ||
      def?.theme === 'space' ||
      def?.theme === 'candy' ||
      def?.theme === 'ice'
        ? def.theme
        : 'ocean';
    const customName = def?.name?.trim() || 'Đấu Trường Tự Tạo';

    const iceMaterial = new CANNON.Material('arena_custom_ice');
    const fighterIceContact = new CANNON.ContactMaterial(fighterMaterial, iceMaterial, {
      friction: 0.08,
      restitution: 0.06,
      contactEquationStiffness: 1e7,
      contactEquationRelaxation: 3,
    });
    const weaponIceContact = new CANNON.ContactMaterial(weaponMaterial, iceMaterial, {
      friction: 0.05,
      restitution: 0.25,
      contactEquationStiffness: 1e7,
      contactEquationRelaxation: 3,
    });
    world.addContactMaterial(fighterIceContact);
    world.addContactMaterial(weaponIceContact);

    interface CustomWalkableBox {
      cx: number;
      cz: number;
      halfW: number;
      halfD: number;
      rotY: number;
      topY: number;
    }
    const walkableBoxes: CustomWalkableBox[] = [];
    const customProps: MapPropSnapshot[] = [];
    const climbWalls: ClimbableWall[] = [];
    const customSpawns: Array<[number, number, number]> = [];
    let propSeq = 0;

    const pieces = def?.pieces ?? [];
    for (const piece of pieces.slice(0, 48)) {
      const px = Number.isFinite(piece.x) ? Math.max(-16, Math.min(16, piece.x)) : 0;
      const py = Number.isFinite(piece.y) ? Math.max(0, Math.min(10, piece.y)) : 0;
      const pz = Number.isFinite(piece.z) ? Math.max(-16, Math.min(16, piece.z)) : 0;
      const rotY = Number.isFinite(piece.rotY) ? (piece.rotY as number) : 0;

      if (piece.kind === 'island' || piece.kind === 'ice') {
        const mat = piece.kind === 'ice' ? iceMaterial : arenaMaterial;
        arenaBodies.push(createStaticBox(world, mat, 4.0, 1.2, 4.0, px, py - 0.6, pz, rotY));
        walkableBoxes.push({ cx: px, cz: pz, halfW: 2.0, halfD: 2.0, rotY, topY: py });
      } else if (piece.kind === 'bridge') {
        arenaBodies.push(createStaticBox(world, arenaMaterial, 4.0, 0.45, 2.4, px, py - 0.225, pz, rotY));
        walkableBoxes.push({ cx: px, cz: pz, halfW: 2.0, halfD: 1.2, rotY, topY: py });
      } else if (piece.kind === 'wall') {
        arenaBodies.push(createStaticBox(world, arenaMaterial, 4.0, 2.6, 1.0, px, py + 1.3, pz, rotY));
        climbWalls.push({ kind: 'box', x: px, z: pz, halfW: 2.0, halfD: 0.5, radius: 0, minY: py, maxY: py + 2.6 });
      } else if (piece.kind === 'jump_pad' || piece.kind === 'cannon' || piece.kind === 'hazard_button') {
        customProps.push({
          id: `cprop_${++propSeq}`,
          kind: piece.kind,
          x: px,
          y: py,
          z: pz,
          rotY,
          cooldown: 0,
          activeTimer: 0,
        });
      } else if (piece.kind === 'anchor_pillar') {
        arenaBodies.push(createStaticCylinder(world, arenaMaterial, px, py + 1.0, pz, 0.42, 2.0, 10));
        customProps.push({
          id: `cprop_${++propSeq}`,
          kind: 'anchor_pillar',
          x: px,
          y: py,
          z: pz,
          rotY,
          cooldown: 0,
          activeTimer: 0,
        });
        climbWalls.push({ kind: 'cylinder', x: px, z: pz, halfW: 0, halfD: 0, radius: 0.42, minY: py, maxY: py + 2.0 });
      } else if (piece.kind === 'spawn') {
        customSpawns.push([px, py + 1.2, pz]);
      }
    }

    if (walkableBoxes.length === 0) {
      arenaBodies.push(createStaticBox(world, arenaMaterial, 14, 1.2, 14, 0, -0.6, 0));
      walkableBoxes.push({ cx: 0, cz: 0, halfW: 7, halfD: 7, rotY: 0, topY: 0 });
    }

    let time = 0;

    return {
      map: mapId,
      arenaMaterial,
      arenaBodies,
      isOverSafeGround(x, z, margin = 0) {
        return walkableBoxes.some((b) =>
          isPointInRotatedBox2D(x, z, b.cx, b.cz, b.rotY, b.halfW, b.halfD, margin),
        );
      },
      getSafeDropPoint(rng = Math.random) {
        const b = walkableBoxes[Math.floor(rng() * walkableBoxes.length)];
        return {
          x: b.cx + (rng() * 2 - 1) * Math.max(0.4, b.halfW - 0.6),
          y: b.topY,
          z: b.cz + (rng() * 2 - 1) * Math.max(0.4, b.halfD - 0.6),
        };
      },
      getSurfaceY(x, z) {
        let best: number | null = null;
        for (const b of walkableBoxes) {
          if (isPointInRotatedBox2D(x, z, b.cx, b.cz, b.rotY, b.halfW, b.halfD, 0)) {
            if (best === null || b.topY > best) best = b.topY;
          }
        }
        return best;
      },
      getKothCenter: () => ({ x: walkableBoxes[0].cx, y: walkableBoxes[0].topY, z: walkableBoxes[0].cz }),
      getInitialMapProps: () => customProps.map((p) => ({ ...p })),
      getClimbableWalls: () => climbWalls,
      getCustomSpawnPoints: () =>
        customSpawns.length > 0
          ? customSpawns
          : walkableBoxes.slice(0, 6).map((b) => [b.cx, b.topY + 1.2, b.cz] as [number, number, number]),
      updateHazard(dt: number) {
        time += dt;
      },
      getHazardSnapshot(): HazardSnapshot {
        return {
          map: 'custom',
          time,
          theme,
          name: customName,
          warning: null,
        };
      },
      getEliminationType: (y) => (y < MAPS.custom.killY ? 'fallout' : null),
      getWindForce: () => ({ fx: 0, fz: 0 }),
      dispose() {
        for (const body of arenaBodies) {
          if (body.world) world.removeBody(body);
        }
        world.removeContactMaterial(fighterGroundContact);
        world.removeContactMaterial(weaponGroundContact);
        world.removeContactMaterial(fighterIceContact);
        world.removeContactMaterial(weaponIceContact);
      },
    };
  }

  if (mapId === 'submarine') {
    arenaBodies.push(
      createStaticBox(world, arenaMaterial, 21.0, 1.2, 8.6, 0, -0.6, 0), // Main hull deck
      createStaticBox(world, arenaMaterial, 4.0, 1.0, 5.2, 12.0, -0.5, 0), // Bow
      createStaticBox(world, arenaMaterial, 4.0, 1.0, 5.2, -12.0, -0.5, 0), // Stern
      createStaticBox(world, arenaMaterial, 4.4, 2.9, 3.4, 0, 1.45, 0), // Conning tower
      createStaticBox(world, arenaMaterial, 1.1, 0.9, 2.8, -3.4, 0.45, 0), // West lower step
      createStaticBox(world, arenaMaterial, 1.1, 0.9, 2.8, 3.4, 0.45, 0), // East lower step
      createStaticBox(world, arenaMaterial, 1.0, 1.9, 2.8, -2.55, 0.95, 0), // West upper step
      createStaticBox(world, arenaMaterial, 1.0, 1.9, 2.8, 2.55, 0.95, 0), // East upper step
    );

    let elapsed = 0;
    let waterLevel = -1.2;
    let rising = false;
    let warning: string | null = null;

    const getSurfaceY = (x: number, z: number): number | null => {
      if (isPointInBox2D(x, z, 0, 0, 2.2, 1.7, 0)) return 2.9;
      if (
        isPointInBox2D(x, z, -2.55, 0, 0.5, 1.4, 0) ||
        isPointInBox2D(x, z, 2.55, 0, 0.5, 1.4, 0)
      ) {
        return 1.9;
      }
      if (
        isPointInBox2D(x, z, -3.4, 0, 0.55, 1.4, 0) ||
        isPointInBox2D(x, z, 3.4, 0, 0.55, 1.4, 0)
      ) {
        return 0.9;
      }
      if (
        isPointInBox2D(x, z, 0, 0, 10.5, 4.3, 0) ||
        isPointInBox2D(x, z, 12.0, 0, 2.0, 2.6, 0) ||
        isPointInBox2D(x, z, -12.0, 0, 2.0, 2.6, 0)
      ) {
        return 0.0;
      }
      return null;
    };

    const isOverSafeGround = (x: number, z: number, margin = 0): boolean => {
      if (waterLevel > 0.35) {
        // When flooded, only steps above water & conning tower remain safe
        if (isPointInBox2D(x, z, 0, 0, 2.2, 1.7, margin)) return true;
        if (
          waterLevel < 1.55 &&
          (isPointInBox2D(x, z, -2.55, 0, 0.5, 1.4, margin) ||
            isPointInBox2D(x, z, 2.55, 0, 0.5, 1.4, margin))
        ) {
          return true;
        }
        return false;
      }
      return (
        isPointInBox2D(x, z, 0, 0, 10.5, 4.3, margin) ||
        isPointInBox2D(x, z, 12.0, 0, 2.0, 2.6, margin) ||
        isPointInBox2D(x, z, -12.0, 0, 2.0, 2.6, margin)
      );
    };

    const getSafeDropPoint = (rng: () => number = Math.random) => {
      if (waterLevel > 0.35) {
        const x = (rng() * 2 - 1) * 1.6;
        const z = (rng() * 2 - 1) * 1.15;
        return { x, y: 2.9, z };
      }
      const zone = rng();
      let x = 0;
      let z = 0;
      if (zone < 0.2) {
        x = (rng() * 2 - 1) * 1.6;
        z = (rng() * 2 - 1) * 1.15;
      } else {
        // Pick left or right deck away from tower footprint
        const side = rng() < 0.5 ? -1 : 1;
        x = side * (4.3 + rng() * 5.2);
        z = (rng() * 2 - 1) * 3.1;
      }
      const surf = getSurfaceY(x, z) ?? 0;
      return { x, y: surf, z };
    };

    return {
      map: mapId,
      arenaMaterial,
      arenaBodies,
      isOverSafeGround,
      getSafeDropPoint,
      getSurfaceY,
      getKothCenter: () => ({ x: 0, y: 2.9, z: 0 }),
      getInitialMapProps: (): MapPropSnapshot[] => [
        { id: 'pad_sub_w', kind: 'jump_pad', x: -7.5, y: 0, z: 0, rotY: 0, cooldown: 0, activeTimer: 0 },
        { id: 'pad_sub_e', kind: 'jump_pad', x: 7.5, y: 0, z: 0, rotY: 0, cooldown: 0, activeTimer: 0 },
        { id: 'btn_sub', kind: 'hazard_button', x: 0, y: 2.9, z: -1.1, rotY: 0, cooldown: 0, activeTimer: 0 },
      ],
      triggerHazardSurge() {
        elapsed = Math.max(elapsed, 18);
        rising = true;
        waterLevel = Math.min(2.35, Math.max(waterLevel + 0.65, 0.45));
        warning = '🚨 NÚT KHẨN CẤP! THỦY TRIỀU DÂNG ĐỘT NGỘT!';
      },
      updateHazard(dt: number, _roundTimer: number, suddenDeath: boolean) {
        elapsed += dt;
        if (elapsed >= 18 || suddenDeath) {
          rising = true;
          const speed = suddenDeath ? 0.24 : 0.135;
          waterLevel = Math.min(2.35, waterLevel + speed * dt);
          warning = '⚠️ THỦY TRIỀU ĐANG DÂNG! LEO LÊN THÁP!';
        }
      },
      getHazardSnapshot(): HazardSnapshot {
        return {
          map: 'submarine',
          waterLevel,
          rising,
          warning,
        };
      },
      getEliminationType(y: number) {
        return y < waterLevel - 0.35 ? 'splash' : null;
      },
      getWindForce() {
        return { fx: 0, fz: 0 };
      },
      getWaterSurfaceY() {
        return waterLevel;
      },
      getClimbableWalls(): ClimbableWall[] {
        return [
          { kind: 'box', x: 0, z: 0, halfW: 2.2, halfD: 1.7, radius: 0, minY: 0, maxY: 2.9 },
          { kind: 'box', x: -2.55, z: 0, halfW: 0.5, halfD: 1.4, radius: 0, minY: 0, maxY: 1.9 },
          { kind: 'box', x: 2.55, z: 0, halfW: 0.5, halfD: 1.4, radius: 0, minY: 0, maxY: 1.9 },
        ];
      },
      dispose() {
        for (const body of arenaBodies) {
          if (body.world) world.removeBody(body);
        }
        world.removeContactMaterial(fighterGroundContact);
        world.removeContactMaterial(weaponGroundContact);
      },
    };
  }

  if (mapId === 'iceberg') {
    const tiles: IceTileInternal[] = [];

    const addHexTile = (id: number, x: number, z: number, radius: number) => {
      const body = new CANNON.Body({
        mass: 0,
        type: CANNON.Body.STATIC,
        material: arenaMaterial,
        position: new CANNON.Vec3(x, -0.7, z),
        collisionFilterGroup: COL_ARENA,
        collisionFilterMask: COL_FIGHTER | COL_WEAPON | COL_BALL,
      });
      body.addShape(new CANNON.Cylinder(radius, radius, 1.4, 6));
      world.addBody(body);
      arenaBodies.push(body);
      tiles.push({
        id,
        x,
        z,
        state: 'solid',
        sinkY: 0,
        body,
        radius,
        shakeTimer: 0,
        removedFromWorld: false,
      });
    };

    addHexTile(0, 0, 0, 6.2);
    for (let k = 0; k < 6; k++) {
      const a = (k * Math.PI) / 3;
      addHexTile(k + 1, Math.cos(a) * 9.8, Math.sin(a) * 9.8, 4.4);
    }

    let elapsed = 0;
    let nextCrackCooldown = 0;
    let warning: string | null = null;
    // Seeded-ish pseudo index or Math.random for picking tiles
    const pickOuterSolidTile = (): IceTileInternal | null => {
      const candidates = tiles.filter((t) => t.id !== 0 && t.state === 'solid');
      if (candidates.length === 0) return null;
      return candidates[Math.floor(Math.random() * candidates.length)];
    };

    const getSurfaceY = (x: number, z: number): number | null => {
      for (const t of tiles) {
        if (t.state === 'solid' || t.state === 'shaking') {
          if (isPointInHex(x, z, t.x, t.z, t.radius, 0)) {
            return 0;
          }
        }
      }
      return null;
    };

    const isOverSafeGround = (x: number, z: number, margin = 0): boolean => {
      for (const t of tiles) {
        if (t.state === 'solid' && isPointInHex(x, z, t.x, t.z, t.radius, margin)) {
          return true;
        }
      }
      return false;
    };

    const getSafeDropPoint = (rng: () => number = Math.random) => {
      const solidTiles = tiles.filter((t) => t.state === 'solid');
      const tile = solidTiles[Math.floor(rng() * solidTiles.length)] ?? tiles[0];
      const angle = rng() * Math.PI * 2;
      const dist = rng() * tile.radius * 0.55;
      return {
        x: tile.x + Math.cos(angle) * dist,
        y: 0,
        z: tile.z + Math.sin(angle) * dist,
      };
    };

    return {
      map: mapId,
      arenaMaterial,
      arenaBodies,
      isOverSafeGround,
      getSafeDropPoint,
      getSurfaceY,
      getKothCenter: () => ({ x: 0, y: 0, z: 0 }),
      getInitialMapProps: (): MapPropSnapshot[] => [],
      updateHazard(dt: number, _roundTimer: number, suddenDeath: boolean) {
        elapsed += dt;
        const interval = suddenDeath ? 3.8 : 7.5;

        if (elapsed >= 10 || suddenDeath) {
          nextCrackCooldown -= dt;
          if (nextCrackCooldown <= 0) {
            const picked = pickOuterSolidTile();
            if (picked) {
              picked.state = 'shaking';
              picked.shakeTimer = suddenDeath ? 2.1 : 3.2;
            }
            nextCrackCooldown = interval;
          }
        }

        let anyShaking = false;
        for (const t of tiles) {
          if (t.state === 'shaking') {
            anyShaking = true;
            t.shakeTimer -= dt;
            if (t.shakeTimer <= 0) {
              t.state = 'sinking';
              if (!t.removedFromWorld && t.body.world) {
                world.removeBody(t.body);
                t.removedFromWorld = true;
              }
            }
          } else if (t.state === 'sinking') {
            t.sinkY -= 2.4 * dt;
            if (t.sinkY <= -4.2) {
              t.sinkY = -4.2;
              t.state = 'gone';
            }
          }
        }

        warning = anyShaking ? '❄️ SÀN BĂNG ĐANG NỨT! VÀO GIỮA NGAY!' : null;
      },
      getHazardSnapshot(): HazardSnapshot {
        return {
          map: 'iceberg',
          tiles: tiles.map((t) => ({
            id: t.id,
            x: t.x,
            z: t.z,
            state: t.state,
            sinkY: t.sinkY,
          })),
          warning,
        };
      },
      getEliminationType(y: number) {
        return y < -2.6 ? 'splash' : null;
      },
      getWindForce() {
        return { fx: 0, fz: 0 };
      },
      getWaterSurfaceY() {
        return -0.95;
      },
      dispose() {
        for (const body of arenaBodies) {
          if (body.world) world.removeBody(body);
        }
        world.removeContactMaterial(fighterGroundContact);
        world.removeContactMaterial(weaponGroundContact);
      },
    };
  }

  if (mapId === 'skywing') {
    arenaBodies.push(
      createStaticBox(world, arenaMaterial, 21.2, 1.2, 5.4, 0, -0.6, 0), // Fuselage
      createStaticBox(world, arenaMaterial, 7.2, 0.9, 23.2, 0, -0.45, 0), // Wings
      createStaticBox(world, arenaMaterial, 4.4, 0.8, 9.6, -8.8, -0.2, 0), // Tail stabilizer
      createStaticBox(world, arenaMaterial, 3.2, 1.1, 3.2, 7.6, 0.55, 0), // Cockpit dome obstacle
    );

    let cycleClock = 0;
    let gustIndex = 0;
    let windX = 0;
    let windZ = 0;
    let windStrength = 0;
    let planeTiltZ = 0;
    let warning: string | null = null;

    const getSurfaceY = (x: number, z: number): number | null => {
      if (isPointInBox2D(x, z, 7.6, 0, 1.6, 1.6, 0)) return 1.1;
      if (isPointInBox2D(x, z, -8.8, 0, 2.2, 4.8, 0)) return 0.2;
      if (
        isPointInBox2D(x, z, 0, 0, 10.6, 2.7, 0) ||
        isPointInBox2D(x, z, 0, 0, 3.6, 11.6, 0)
      ) {
        return 0.0;
      }
      return null;
    };

    const isOverSafeGround = (x: number, z: number, margin = 0): boolean => {
      return (
        isPointInBox2D(x, z, 0, 0, 10.6, 2.7, margin) ||
        isPointInBox2D(x, z, 0, 0, 3.6, 11.6, margin) ||
        isPointInBox2D(x, z, -8.8, 0, 2.2, 4.8, margin)
      );
    };

    const getSafeDropPoint = (rng: () => number = Math.random) => {
      const zone = rng();
      let x = 0;
      let z = 0;
      if (zone < 0.5) {
        // Fuselage center area (avoid cockpit dome)
        x = -5.6 + rng() * 10.6;
        z = (rng() * 2 - 1) * 1.9;
      } else if (zone < 0.85) {
        // Wings
        x = (rng() * 2 - 1) * 2.7;
        const side = rng() < 0.5 ? -1 : 1;
        z = side * (3.2 + rng() * 6.8);
      } else {
        // Tail stabilizer
        x = -8.8 + (rng() * 2 - 1) * 1.5;
        z = (rng() * 2 - 1) * 3.8;
      }
      const surf = getSurfaceY(x, z) ?? 0;
      return { x, y: surf, z };
    };

    return {
      map: mapId,
      arenaMaterial,
      arenaBodies,
      isOverSafeGround,
      getSafeDropPoint,
      getSurfaceY,
      getKothCenter: () => ({ x: 0, y: 0, z: 0 }),
      getInitialMapProps: (): MapPropSnapshot[] => [],
      updateHazard(dt: number, _roundTimer: number, suddenDeath: boolean) {
        const calmDuration = suddenDeath ? 0.6 : 2.0;
        const warnDuration = 2.5;
        const gustDuration = 4.5;
        const totalCycle = calmDuration + warnDuration + gustDuration;

        cycleClock += dt;
        if (cycleClock >= totalCycle) {
          cycleClock -= totalCycle;
          gustIndex += 1;
        }

        const dir = gustIndex % 2 === 0 ? 1 : -1;
        const peakStrength = suddenDeath ? 12.5 : 11.0;

        if (cycleClock < calmDuration) {
          warning = null;
          windX = 0;
          windZ = 0;
          windStrength = 0;
          planeTiltZ *= Math.exp(-6 * dt);
        } else if (cycleClock < calmDuration + warnDuration) {
          warning = '💨 SẮP CÓ GIÓ BÃO! BÁM CHẶT!';
          const u = (cycleClock - calmDuration) / warnDuration;
          windX = dir * 0.2;
          windZ = dir * 1;
          windStrength = 0;
          planeTiltZ = dir * 0.025 * Math.sin(u * Math.PI);
        } else {
          warning = null;
          const gTime = cycleClock - calmDuration - warnDuration;
          const rampIn = Math.min(1, gTime / 0.55);
          const rampOut = Math.min(1, (gustDuration - gTime) / 0.55);
          const env = Math.max(0, Math.min(rampIn, rampOut));
          windX = dir * 0.2;
          windZ = dir * 1;
          windStrength = peakStrength * env;
          planeTiltZ = dir * 0.14 * env;
        }
      },
      getHazardSnapshot(): HazardSnapshot {
        return {
          map: 'skywing',
          windX,
          windZ,
          windStrength,
          planeTiltZ,
          warning,
        };
      },
      getEliminationType(y: number) {
        return y < -5.5 ? 'fallout' : null;
      },
      getWindForce() {
        if (windStrength <= 0.05) return { fx: 0, fz: 0 };
        return {
          fx: windX * windStrength * 2.1,
          fz: windZ * windStrength * 2.1,
        };
      },
      dispose() {
        for (const body of arenaBodies) {
          if (body.world) world.removeBody(body);
        }
        world.removeContactMaterial(fighterGroundContact);
        world.removeContactMaterial(weaponGroundContact);
      },
    };
  }

  if (mapId === 'train') {
    arenaBodies.push(
      createStaticBox(world, arenaMaterial, 8.2, 1.6, 6.4, 9.2, -0.8, 0), // Front Locomotive Deck
      createStaticBox(world, arenaMaterial, 3.0, 1.0, 5.2, 6.8, 0.5, 0), // Engine Cab Roof
      createStaticBox(world, arenaMaterial, 9.6, 1.6, 6.4, 0, -0.8, 0), // Middle Passenger Car
      createStaticBox(world, arenaMaterial, 8.2, 1.6, 6.4, -9.2, -0.8, 0), // Rear Caboose Deck
      createStaticBox(world, arenaMaterial, 2.8, 1.0, 4.6, -10.2, 0.5, 0), // Caboose Cupola Roof
      createStaticBox(world, arenaMaterial, 1.0, 0.4, 2.8, 4.95, -0.22, 0), // Front gangway
      createStaticBox(world, arenaMaterial, 1.0, 0.4, 2.8, -4.95, -0.22, 0), // Rear gangway
    );

    let elapsed = 0;
    let cycleClock = 0;
    let tunnelX = 28;
    let tunnelActive = false;
    let swayX = 0;
    const speed = 28;
    let warning: string | null = null;
    const hitThisSweep = new Set<string>();
    const pendingHazardEvents: ArenaHazardEvent[] = [];

    const getSurfaceY = (x: number, z: number): number | null => {
      if (isPointInBox2D(x, z, 6.8, 0, 1.5, 2.6, 0)) return 1.0;
      if (isPointInBox2D(x, z, -10.2, 0, 1.4, 2.3, 0)) return 1.0;
      if (
        isPointInBox2D(x, z, 9.2, 0, 4.1, 3.2, 0) ||
        isPointInBox2D(x, z, 0, 0, 4.8, 3.2, 0) ||
        isPointInBox2D(x, z, -9.2, 0, 4.1, 3.2, 0)
      ) {
        return 0.0;
      }
      if (
        isPointInBox2D(x, z, 4.95, 0, 0.5, 1.4, 0) ||
        isPointInBox2D(x, z, -4.95, 0, 0.5, 1.4, 0)
      ) {
        return -0.02;
      }
      return null;
    };

    const isOverSafeGround = (x: number, z: number, margin = 0): boolean => {
      return (
        isPointInBox2D(x, z, 9.2, 0, 4.1, 3.2, margin) ||
        isPointInBox2D(x, z, 0, 0, 4.8, 3.2, margin) ||
        isPointInBox2D(x, z, -9.2, 0, 4.1, 3.2, margin) ||
        isPointInBox2D(x, z, 4.95, 0, 0.5, 1.4, margin) ||
        isPointInBox2D(x, z, -4.95, 0, 0.5, 1.4, margin)
      );
    };

    const getSafeDropPoint = (rng: () => number = Math.random) => {
      const zone = rng();
      let x = 0;
      let z = 0;
      if (zone < 0.44) {
        x = (rng() * 2 - 1) * 3.8;
        z = (rng() * 2 - 1) * 2.4;
      } else if (zone < 0.72) {
        x = 9.0 + (rng() * 2 - 1) * 3.2;
        z = (rng() * 2 - 1) * 2.3;
      } else {
        x = -9.0 + (rng() * 2 - 1) * 3.1;
        z = (rng() * 2 - 1) * 2.2;
      }
      const surf = getSurfaceY(x, z) ?? 0;
      return { x, y: surf, z };
    };

    return {
      map: mapId,
      arenaMaterial,
      arenaBodies,
      isOverSafeGround,
      getSafeDropPoint,
      getSurfaceY,
      getKothCenter: () => ({ x: 0, y: 0, z: 0 }),
      getInitialMapProps: (): MapPropSnapshot[] => [
        { id: 'pad_train_w', kind: 'jump_pad', x: -8.5, y: 0, z: 2.1, rotY: 0, cooldown: 0, activeTimer: 0 },
        { id: 'pad_train_e', kind: 'jump_pad', x: 8.5, y: 0, z: 2.1, rotY: 0, cooldown: 0, activeTimer: 0 },
      ],
      updateHazard(dt: number, _roundTimer: number, suddenDeath: boolean) {
        elapsed += dt;
        swayX = Math.sin(elapsed * 2.1) * 0.028;

        const period = suddenDeath ? 7.0 : 12.0;
        const warnDur = 2.4;
        const sweepDur = 56 / 36; // ~1.556s
        const calmDur = Math.max(1.5, period - warnDur - sweepDur);

        cycleClock += dt;
        if (cycleClock >= calmDur + warnDur + sweepDur) {
          cycleClock -= calmDur + warnDur + sweepDur;
          tunnelActive = false;
          tunnelX = 28;
          hitThisSweep.clear();
        }

        if (cycleClock < calmDur) {
          warning = null;
          tunnelActive = false;
          tunnelX = 28;
        } else if (cycleClock < calmDur + warnDur) {
          warning = '🚧 CỔNG HẦM PHÍA TRƯỚC! XUỐNG KHỎI NÓC CAO!';
          tunnelActive = false;
          tunnelX = 28;
        } else {
          if (!tunnelActive) {
            tunnelActive = true;
            tunnelX = 28;
            hitThisSweep.clear();
          }
          warning = '🚧 CỔNG HẦM PHÍA TRƯỚC! XUỐNG KHỎI NÓC CAO!';
          tunnelX -= 36 * dt;
          if (tunnelX <= -28) {
            tunnelX = -28;
          }
        }
      },
      getHazardSnapshot(): HazardSnapshot {
        return {
          map: 'train',
          speed,
          swayX,
          tunnelX,
          tunnelActive,
          warning,
        };
      },
      getEliminationType(y: number) {
        return y < -5.2 ? 'fallout' : null;
      },
      getWindForce() {
        return { fx: 0, fz: 0 };
      },
      getFighterHazardForces(fighters) {
        if (!tunnelActive) return [];
        const forces: ArenaHazardForce[] = [];
        for (const f of fighters) {
          if (!f.alive || hitThisSweep.has(f.id)) continue;
          if (Math.abs(f.x - tunnelX) < 1.9 && f.y > 1.25) {
            hitThisSweep.add(f.id);
            forces.push({
              id: f.id,
              impulseX: -20,
              impulseY: 6.8,
              impulseZ: (f.z >= 0 ? 1 : -1) * 3.0,
              damage: 22,
              hitText: 'RẦM! CỔNG HẦM!',
            });
            pendingHazardEvents.push({
              type: 'hit',
              x: f.x,
              y: f.y + 0.5,
              z: f.z,
              text: 'RẦM! CỔNG HẦM!',
              intensity: 1.35,
            });
          }
        }
        return forces;
      },
      consumeHazardEvents() {
        if (pendingHazardEvents.length === 0) return [];
        return pendingHazardEvents.splice(0, pendingHazardEvents.length);
      },
      dispose() {
        for (const body of arenaBodies) {
          if (body.world) world.removeBody(body);
        }
        world.removeContactMaterial(fighterGroundContact);
        world.removeContactMaterial(weaponGroundContact);
      },
    };
  }

  if (mapId === 'stadium') {
    arenaBodies.push(
      createStaticBox(world, arenaMaterial, 24.0, 1.2, 15.0, 0, -0.6, 0),
      createStaticBox(world, arenaMaterial, 2.4, 1.2, 6.6, -13.2, -0.6, 0),
      createStaticBox(world, arenaMaterial, 2.4, 1.2, 6.6, 13.2, -0.6, 0),
      createStaticBox(world, arenaMaterial, 24.8, 2.2, 0.8, 0, 0.9, 7.9),
      createStaticBox(world, arenaMaterial, 24.8, 2.2, 0.8, 0, 0.9, -7.9),
      createStaticBox(world, arenaMaterial, 0.8, 2.2, 4.8, -12.4, 0.9, 5.5),
      createStaticBox(world, arenaMaterial, 0.8, 2.2, 4.8, -12.4, 0.9, -5.5),
      createStaticBox(world, arenaMaterial, 0.8, 2.2, 4.8, 12.4, 0.9, 5.5),
      createStaticBox(world, arenaMaterial, 0.8, 2.2, 4.8, 12.4, 0.9, -5.5),
      createStaticBox(world, arenaMaterial, 0.6, 3.6, 6.8, -14.4, 1.6, 0),
      createStaticBox(world, arenaMaterial, 0.6, 3.6, 6.8, 14.4, 1.6, 0),
      createStaticBox(world, arenaMaterial, 2.2, 3.6, 0.4, -13.3, 1.6, 3.2),
      createStaticBox(world, arenaMaterial, 2.2, 3.6, 0.4, -13.3, 1.6, -3.2),
      createStaticBox(world, arenaMaterial, 2.2, 3.6, 0.4, 13.3, 1.6, 3.2),
      createStaticBox(world, arenaMaterial, 2.2, 3.6, 0.4, 13.3, 1.6, -3.2),
      createStaticBox(world, arenaMaterial, 2.2, 0.4, 6.8, -13.3, 3.5, 0),
      createStaticBox(world, arenaMaterial, 2.2, 0.4, 6.8, 13.3, 3.5, 0),
    );

    let lastGoalTeam: TeamId | null = null;
    let goalFlashTimer = 0;
    let warning: string | null = null;

    const getSurfaceY = (x: number, z: number): number | null => {
      const ax = Math.abs(x);
      const az = Math.abs(z);
      if (ax <= 12.0 && az <= 7.5) return 0;
      if (ax <= 14.2 && az <= 3.2) return 0;
      return null;
    };

    const isOverSafeGround = (x: number, z: number, margin = 0): boolean => {
      return (
        isPointInBox2D(x, z, 0, 0, 12.0, 7.5, margin) ||
        isPointInBox2D(x, z, -13.2, 0, 1.0, 3.2, margin) ||
        isPointInBox2D(x, z, 13.2, 0, 1.0, 3.2, margin) ||
        isPointInBox2D(x, z, 0, 0, 14.2, 3.2, margin)
      );
    };

    const getSafeDropPoint = (rng: () => number = Math.random) => ({
      x: (rng() * 2 - 1) * 9.0,
      y: 0,
      z: (rng() * 2 - 1) * 5.2,
    });

    return {
      map: mapId,
      arenaMaterial,
      arenaBodies,
      isOverSafeGround,
      getSafeDropPoint,
      getSurfaceY,
      getKothCenter: () => ({ x: 0, y: 0, z: 0 }),
      getInitialMapProps: (): MapPropSnapshot[] => [],
      updateHazard(dt: number, _roundTimer: number, suddenDeath: boolean) {
        if (goalFlashTimer > 0) {
          goalFlashTimer = Math.max(0, goalFlashTimer - dt);
        }
        if (goalFlashTimer > 0 && lastGoalTeam) {
          warning =
            lastGoalTeam === 'red'
              ? '⚽ VÀOOO! ĐỘI ĐỎ GHI BÀN!'
              : '⚽ VÀOOO! ĐỘI XANH GHI BÀN!';
        } else if (suddenDeath && options?.isSoccerMode) {
          warning = '⚡ BÀN THẮNG VÀNG! ĐỘI NÀO GHI BÀN THẮNG NGAY!';
        } else {
          warning = null;
        }
      },
      triggerGoalFlash(team: TeamId) {
        lastGoalTeam = team;
        goalFlashTimer = 2.6;
        warning =
          team === 'red' ? '⚽ VÀOOO! ĐỘI ĐỎ GHI BÀN!' : '⚽ VÀOOO! ĐỘI XANH GHI BÀN!';
      },
      getHazardSnapshot(): HazardSnapshot {
        return {
          map: 'stadium',
          lastGoalTeam,
          goalFlashTimer,
          warning,
        };
      },
      getEliminationType(y: number) {
        return y < -5.8 ? 'fallout' : null;
      },
      getWindForce() {
        return { fx: 0, fz: 0 };
      },
      dispose() {
        for (const body of arenaBodies) {
          if (body.world) world.removeBody(body);
        }
        world.removeContactMaterial(fighterGroundContact);
        world.removeContactMaterial(weaponGroundContact);
      },
    };
  }

  if (mapId === 'hotpot') {
    arenaBodies.push(
      createStaticBox(world, arenaMaterial, 2.6, 1.0, 15.0, 0, -0.5, 0),
      createStaticBox(world, arenaMaterial, 5.2, 1.2, 4.6, -5.6, -0.6, -3.6),
      createStaticBox(world, arenaMaterial, 5.2, 1.2, 4.6, 5.6, -0.6, 3.6),
      createStaticCylinder(world, arenaMaterial, -5.6, -0.6, 3.6, 3.1, 1.2, 16),
      createStaticCylinder(world, arenaMaterial, 5.6, -0.6, -3.6, 3.1, 1.2, 16),
      createStaticCylinder(world, arenaMaterial, -10.6, -0.6, 0, 3.3, 1.2, 16),
      createStaticCylinder(world, arenaMaterial, 10.6, -0.6, 0, 3.3, 1.2, 16),
      createStaticBox(world, arenaMaterial, 3.4, 0.4, 2.2, -2.2, -0.22, -3.6),
      createStaticBox(world, arenaMaterial, 3.4, 0.4, 2.2, 2.2, -0.22, -3.6),
      createStaticBox(world, arenaMaterial, 3.4, 0.4, 2.2, -2.2, -0.22, 3.6),
      createStaticBox(world, arenaMaterial, 3.4, 0.4, 2.2, 2.2, -0.22, 3.6),
      createStaticBox(world, arenaMaterial, 3.4, 0.4, 2.2, -8.2, -0.22, 0),
      createStaticBox(world, arenaMaterial, 3.4, 0.4, 2.2, 8.2, -0.22, 0),
    );

    let time = 0;
    let boilCycle = 0;
    let boilPhaseIdx = 0;
    let boilSide: 'left' | 'right' | 'both' | null = null;
    let steamIntensity = 0;
    let surgeTimer = 0;
    let warning: string | null = null;
    const steamCooldowns = new Map<string, number>();
    const pendingHazardEvents: ArenaHazardEvent[] = [];

    const isInsideHotpotPlatform = (x: number, z: number, margin: number): boolean => {
      const mRadLotus = Math.max(0.1, 3.1 - margin);
      const mRadMush = Math.max(0.1, 3.3 - margin);
      return (
        isPointInBox2D(x, z, 0, 0, 1.3, 7.5, margin) ||
        isPointInBox2D(x, z, -5.6, -3.6, 2.6, 2.3, margin) ||
        isPointInBox2D(x, z, 5.6, 3.6, 2.6, 2.3, margin) ||
        Math.hypot(x + 5.6, z - 3.6) <= mRadLotus ||
        Math.hypot(x - 5.6, z + 3.6) <= mRadLotus ||
        Math.hypot(x + 10.6, z) <= mRadMush ||
        Math.hypot(x - 10.6, z) <= mRadMush ||
        isPointInBox2D(x, z, -2.2, -3.6, 1.7, 1.1, margin) ||
        isPointInBox2D(x, z, 2.2, -3.6, 1.7, 1.1, margin) ||
        isPointInBox2D(x, z, -2.2, 3.6, 1.7, 1.1, margin) ||
        isPointInBox2D(x, z, 2.2, 3.6, 1.7, 1.1, margin) ||
        isPointInBox2D(x, z, -8.2, 0, 1.7, 1.1, margin) ||
        isPointInBox2D(x, z, 8.2, 0, 1.7, 1.1, margin)
      );
    };

    const getSurfaceY = (x: number, z: number): number | null => {
      if (
        isPointInBox2D(x, z, 0, 0, 1.3, 7.5, 0) ||
        isPointInBox2D(x, z, -5.6, -3.6, 2.6, 2.3, 0) ||
        isPointInBox2D(x, z, 5.6, 3.6, 2.6, 2.3, 0) ||
        Math.hypot(x + 5.6, z - 3.6) <= 3.1 ||
        Math.hypot(x - 5.6, z + 3.6) <= 3.1 ||
        Math.hypot(x + 10.6, z) <= 3.3 ||
        Math.hypot(x - 10.6, z) <= 3.3
      ) {
        return 0;
      }
      if (
        isPointInBox2D(x, z, -2.2, -3.6, 1.7, 1.1, 0) ||
        isPointInBox2D(x, z, 2.2, -3.6, 1.7, 1.1, 0) ||
        isPointInBox2D(x, z, -2.2, 3.6, 1.7, 1.1, 0) ||
        isPointInBox2D(x, z, 2.2, 3.6, 1.7, 1.1, 0) ||
        isPointInBox2D(x, z, -8.2, 0, 1.7, 1.1, 0) ||
        isPointInBox2D(x, z, 8.2, 0, 1.7, 1.1, 0)
      ) {
        return -0.02;
      }
      return null;
    };

    const isOverSafeGround = (x: number, z: number, margin = 0): boolean =>
      isInsideHotpotPlatform(x, z, margin);

    const getSafeDropPoint = (rng: () => number = Math.random) => {
      const zone = rng();
      if (zone < 0.25) {
        return { x: (rng() * 2 - 1) * 0.85, y: 0, z: (rng() * 2 - 1) * 5.6 };
      }
      if (zone < 0.45) {
        return { x: -5.6 + (rng() * 2 - 1) * 1.9, y: 0, z: -3.6 + (rng() * 2 - 1) * 1.6 };
      }
      if (zone < 0.65) {
        return { x: 5.6 + (rng() * 2 - 1) * 1.9, y: 0, z: 3.6 + (rng() * 2 - 1) * 1.6 };
      }
      if (zone < 0.82) {
        return { x: -5.6 + (rng() * 2 - 1) * 1.8, y: 0, z: 3.6 + (rng() * 2 - 1) * 1.8 };
      }
      return { x: 5.6 + (rng() * 2 - 1) * 1.8, y: 0, z: -3.6 + (rng() * 2 - 1) * 1.8 };
    };

    return {
      map: mapId,
      arenaMaterial,
      arenaBodies,
      isOverSafeGround,
      getSafeDropPoint,
      getSurfaceY,
      getKothCenter: () => ({ x: 0, y: 0, z: 0 }),
      getInitialMapProps: (): MapPropSnapshot[] => [
        { id: 'pad_hotpot_w', kind: 'jump_pad', x: -10.6, y: 0, z: 0, rotY: 0, cooldown: 0, activeTimer: 0 },
        { id: 'pad_hotpot_e', kind: 'jump_pad', x: 10.6, y: 0, z: 0, rotY: 0, cooldown: 0, activeTimer: 0 },
        { id: 'btn_hotpot', kind: 'hazard_button', x: 0, y: 0, z: 0, rotY: 0, cooldown: 0, activeTimer: 0 },
      ],
      triggerHazardSurge() {
        surgeTimer = 3.8;
        boilSide = 'both';
        steamIntensity = 1.0;
        warning = '♨️ LẨU SÔI CỰC ĐỘ! TRÁNH MÉP NƯỚC DÙNG!';
      },
      updateHazard(dt: number, _roundTimer: number, suddenDeath: boolean) {
        time += dt;
        for (const [fid, rem] of steamCooldowns) {
          if (rem - dt <= 0) steamCooldowns.delete(fid);
          else steamCooldowns.set(fid, rem - dt);
        }

        if (surgeTimer > 0) {
          surgeTimer = Math.max(0, surgeTimer - dt);
          boilSide = 'both';
          steamIntensity = 1.0;
          warning = '♨️ LẨU SÔI CỰC ĐỘ! TRÁNH MÉP NƯỚC DÙNG!';
          return;
        }

        const calmDur = suddenDeath ? 1.8 : 4.0;
        const warnDur = 2.0;
        const boilDur = 3.6;
        const cycleDur = calmDur + warnDur + boilDur;
        boilCycle += dt;
        if (boilCycle >= cycleDur) {
          boilCycle -= cycleDur;
          boilPhaseIdx += 1;
        }

        const sides: Array<'left' | 'right' | 'both'> = ['left', 'right', 'both'];
        const activeSide = sides[boilPhaseIdx % sides.length];

        if (boilCycle < calmDur) {
          boilSide = null;
          steamIntensity = 0.2;
          warning = null;
        } else if (boilCycle < calmDur + warnDur) {
          boilSide = activeSide;
          steamIntensity = 0.45 + 0.25 * ((boilCycle - calmDur) / warnDur);
          warning =
            activeSide === 'left'
              ? '🌶️ NGĂN CAY SẮP SÔI BÙNG!'
              : activeSide === 'right'
                ? '🍲 NGĂN XƯƠNG SẮP SÔI BÙNG!'
                : '♨️ CẢ NỒI LẨU SẮP SÔI TRÀO!';
        } else {
          boilSide = activeSide;
          steamIntensity = 1.0;
          warning =
            activeSide === 'left'
              ? '🌶️ NƯỚC LẨU CAY ĐANG SÔI SÙNG SỤC!'
              : activeSide === 'right'
                ? '🍲 NƯỚC XƯƠNG ĐANG SÔI SÙNG SỤC!'
                : '♨️ LẨU SÔI HAI NGĂN! CẨN THẬN HƠI NÓNG!';
        }
      },
      getHazardSnapshot(): HazardSnapshot {
        return {
          map: 'hotpot',
          mapId: 'hotpot',
          time,
          boilSide,
          steamIntensity,
          warning,
        };
      },
      getEliminationType(y: number) {
        return y < -2.2 ? 'splash' : null;
      },
      getWindForce() {
        return { fx: 0, fz: 0 };
      },
      getFighterHazardForces(fighters) {
        if (!boilSide || steamIntensity < 0.7) return [];
        const forces: ArenaHazardForce[] = [];
        for (const f of fighters) {
          if (!f.alive || steamCooldowns.has(f.id) || f.y > 1.15) continue;
          const onActiveSide =
            boilSide === 'both' ||
            (boilSide === 'left' && f.x < -0.6) ||
            (boilSide === 'right' && f.x > 0.6);
          if (!onActiveSide) continue;
          if (isInsideHotpotPlatform(f.x, f.z, 0.55)) continue;

          steamCooldowns.set(f.id, 1.35);
          forces.push({
            id: f.id,
            impulseX: (f.x > 0 ? -1 : 1) * 4.5,
            impulseY: 12.2,
            impulseZ: (f.z > 0 ? -1 : 1) * 3.5,
            damage: 8,
            hitText: '♨️ HƠI SÔI!',
          });
          pendingHazardEvents.push({
            type: 'hit',
            x: f.x,
            y: f.y + 0.5,
            z: f.z,
            text: '♨️ HƠI SÔI!',
            intensity: 1.0,
          });
        }
        return forces;
      },
      consumeHazardEvents() {
        if (pendingHazardEvents.length === 0) return [];
        return pendingHazardEvents.splice(0, pendingHazardEvents.length);
      },
      dispose() {
        for (const body of arenaBodies) {
          if (body.world) world.removeBody(body);
        }
        world.removeContactMaterial(fighterGroundContact);
        world.removeContactMaterial(weaponGroundContact);
      },
    };
  }

  if (mapId === 'pirate') {
    arenaBodies.push(
      createStaticBox(world, arenaMaterial, 8.4, 1.6, 16.8, -7.4, -0.8, 0),
      createStaticBox(world, arenaMaterial, 8.4, 1.6, 16.8, 7.4, -0.8, 0),
      createStaticBox(world, arenaMaterial, 7.8, 1.0, 4.2, -7.4, 0.5, -6.2),
      createStaticBox(world, arenaMaterial, 7.8, 1.0, 4.2, 7.4, 0.5, -6.2),
      createStaticBox(world, arenaMaterial, 3.8, 0.5, 1.3, -7.4, 0.25, -3.45),
      createStaticBox(world, arenaMaterial, 3.8, 0.5, 1.3, 7.4, 0.25, -3.45),
      createStaticBox(world, arenaMaterial, 7.0, 0.5, 2.6, 0, -0.25, -2.6),
      createStaticBox(world, arenaMaterial, 7.0, 0.5, 2.6, 0, -0.25, 3.6),
    );

    let time = 0;
    let waveRoll = 0;
    let cannonCooldown = 0;
    let warning: string | null = null;

    const getSurfaceY = (x: number, z: number): number | null => {
      if (
        isPointInBox2D(x, z, -7.4, -6.2, 3.9, 2.1, 0) ||
        isPointInBox2D(x, z, 7.4, -6.2, 3.9, 2.1, 0)
      ) {
        return 1.0;
      }
      if (
        isPointInBox2D(x, z, -7.4, -3.45, 1.9, 0.65, 0) ||
        isPointInBox2D(x, z, 7.4, -3.45, 1.9, 0.65, 0)
      ) {
        return 0.5;
      }
      if (
        isPointInBox2D(x, z, -7.4, 0, 4.2, 8.4, 0) ||
        isPointInBox2D(x, z, 7.4, 0, 4.2, 8.4, 0) ||
        isPointInBox2D(x, z, 0, -2.6, 3.5, 1.3, 0) ||
        isPointInBox2D(x, z, 0, 3.6, 3.5, 1.3, 0)
      ) {
        return 0.0;
      }
      return null;
    };

    const isOverSafeGround = (x: number, z: number, margin = 0): boolean => {
      return (
        isPointInBox2D(x, z, -7.4, 0, 4.2, 8.4, margin) ||
        isPointInBox2D(x, z, 7.4, 0, 4.2, 8.4, margin) ||
        isPointInBox2D(x, z, 0, -2.6, 3.5, 1.3, margin) ||
        isPointInBox2D(x, z, 0, 3.6, 3.5, 1.3, margin)
      );
    };

    const getSafeDropPoint = (rng: () => number = Math.random) => {
      const zone = rng();
      if (zone < 0.45) {
        return { x: -7.4 + (rng() * 2 - 1) * 3.1, y: 0, z: -1.5 + rng() * 8.2 };
      }
      if (zone < 0.9) {
        return { x: 7.4 + (rng() * 2 - 1) * 3.1, y: 0, z: -1.5 + rng() * 8.2 };
      }
      const gz = rng() < 0.5 ? -2.6 : 3.6;
      return { x: (rng() * 2 - 1) * 2.4, y: 0, z: gz + (rng() * 2 - 1) * 0.7 };
    };

    return {
      map: mapId,
      arenaMaterial,
      arenaBodies,
      isOverSafeGround,
      getSafeDropPoint,
      getSurfaceY,
      getKothCenter: () => ({ x: 0, y: 0, z: -2.6 }),
      getInitialMapProps: (): MapPropSnapshot[] => [
        { id: 'pad_pirate_w', kind: 'jump_pad', x: -7.4, y: 0, z: 6.2, rotY: 0, cooldown: 0, activeTimer: 0 },
        { id: 'pad_pirate_e', kind: 'jump_pad', x: 7.4, y: 0, z: 6.2, rotY: 0, cooldown: 0, activeTimer: 0 },
        {
          id: 'cannon_pirate_w',
          kind: 'cannon',
          x: -4.1,
          y: 0,
          z: 0.5,
          rotY: Math.PI / 2,
          cooldown: 0,
          activeTimer: 0,
        },
        {
          id: 'cannon_pirate_e',
          kind: 'cannon',
          x: 4.1,
          y: 0,
          z: 0.5,
          rotY: -Math.PI / 2,
          cooldown: 0,
          activeTimer: 0,
        },
      ],
      updateHazard(dt: number, _roundTimer: number, suddenDeath: boolean) {
        time += dt;
        const amp = suddenDeath ? 0.11 : 0.065;
        waveRoll = Math.sin(time * 1.15) * amp;
        cannonCooldown = Math.max(0, cannonCooldown - dt);
        warning = Math.abs(waveRoll) > 0.055 ? '🏴‍☠️ SÓNG LỚN NGHIÊNG TÀU! BẮN ĐẠI BÁC NGAY!' : null;
      },
      getHazardSnapshot(): HazardSnapshot {
        return {
          map: 'pirate',
          mapId: 'pirate',
          time,
          waveRoll,
          cannonCooldown,
          warning,
        };
      },
      getEliminationType(y: number) {
        return y < -3.2 ? 'splash' : null;
      },
      getWindForce() {
        return { fx: waveRoll * 26, fz: 0 };
      },
      getWaterSurfaceY() {
        return -1.05;
      },
      getClimbableWalls(): ClimbableWall[] {
        return [
          { kind: 'box', x: -7.4, z: -6.2, halfW: 3.9, halfD: 2.1, radius: 0, minY: 0, maxY: 1.0 },
          { kind: 'box', x: 7.4, z: -6.2, halfW: 3.9, halfD: 2.1, radius: 0, minY: 0, maxY: 1.0 },
        ];
      },
      dispose() {
        for (const body of arenaBodies) {
          if (body.world) world.removeBody(body);
        }
        world.removeContactMaterial(fighterGroundContact);
        world.removeContactMaterial(weaponGroundContact);
      },
    };
  }

  if (mapId === 'blackhole') {
    arenaBodies.push(createStaticCylinder(world, arenaMaterial, 0, -0.6, 0, 11.8, 1.2, 24));
    const pillarCoords: Array<{ id: string; x: number; z: number }> = [
      { id: 'pillar_nw', x: -6.2, z: -5.2 },
      { id: 'pillar_ne', x: 6.2, z: -5.2 },
      { id: 'pillar_sw', x: -6.2, z: 5.2 },
      { id: 'pillar_se', x: 6.2, z: 5.2 },
    ];
    for (const pc of pillarCoords) {
      arenaBodies.push(createStaticCylinder(world, arenaMaterial, pc.x, 1.0, pc.z, 0.42, 2.0, 10));
    }

    let time = 0;
    let phase: 'calm' | 'warning' | 'sucking' = 'calm';
    let phaseClock = 0;
    let pullStrength = 0;
    let timeToNext = 10;
    let warning: string | null = null;
    let surgeRequested = false;

    const getSurfaceY = (x: number, z: number): number | null =>
      Math.hypot(x, z) <= 11.8 ? 0.0 : null;

    const isOverSafeGround = (x: number, z: number, margin = 0): boolean =>
      Math.hypot(x, z) <= Math.max(0.5, 11.8 - margin);

    const getSafeDropPoint = (rng: () => number = Math.random) => {
      const a = rng() * Math.PI * 2;
      const r = 1.6 + rng() * 7.8;
      return { x: Math.cos(a) * r, y: 0, z: Math.sin(a) * r };
    };

    return {
      map: mapId,
      arenaMaterial,
      arenaBodies,
      isOverSafeGround,
      getSafeDropPoint,
      getSurfaceY,
      getKothCenter: () => ({ x: 0, y: 0, z: 0 }),
      getInitialMapProps: (): MapPropSnapshot[] =>
        pillarCoords.map((pc) => ({
          id: pc.id,
          kind: 'anchor_pillar',
          x: pc.x,
          y: 0,
          z: pc.z,
          rotY: 0,
          cooldown: 0,
          activeTimer: 0,
        })),
      triggerHazardSurge() {
        surgeRequested = true;
      },
      updateHazard(dt: number, _roundTimer: number, suddenDeath: boolean) {
        time += dt;
        phaseClock += dt;
        const calmDur = suddenDeath ? 5.5 : 10.0;
        const warnDur = 3.0;
        const suckDur = 5.5;

        if (surgeRequested && phase === 'calm') {
          surgeRequested = false;
          phase = 'warning';
          phaseClock = 0;
        }

        if (phase === 'calm') {
          pullStrength = 0;
          timeToNext = Math.max(0, calmDur - phaseClock);
          warning = null;
          if (phaseClock >= calmDur) {
            phase = 'warning';
            phaseClock = 0;
            timeToNext = warnDur;
          }
        } else if (phase === 'warning') {
          pullStrength = Math.min(0.28, (phaseClock / warnDur) * 0.28);
          timeToNext = Math.max(0, warnDur - phaseClock);
          warning = '🕳️ BÁM CỘT NGAY!';
          if (phaseClock >= warnDur) {
            phase = 'sucking';
            phaseClock = 0;
            timeToNext = suckDur;
          }
        } else {
          const ramp = Math.min(1, phaseClock / 0.65);
          pullStrength = (suddenDeath ? 1.25 : 1.0) * ramp;
          timeToNext = Math.max(0, suckDur - phaseClock);
          warning = '🌀 HỐ ĐEN ĐANG HÚT XOÁY! GIỮ CHẶT TRỤ CỘT!';
          if (phaseClock >= suckDur) {
            phase = 'calm';
            phaseClock = 0;
            pullStrength = 0;
            timeToNext = calmDur;
            warning = null;
          }
        }
      },
      getHazardSnapshot(): HazardSnapshot {
        return {
          map: 'blackhole',
          time,
          phase,
          pullStrength,
          timeToNext,
          warning,
        };
      },
      getEliminationType(y: number) {
        return y < MAPS.blackhole.killY ? 'fallout' : null;
      },
      getWindForce() {
        return { fx: 0, fz: 0 };
      },
      getBlackholeState() {
        return { phase, pullStrength };
      },
      getClimbableWalls(): ClimbableWall[] {
        return pillarCoords.map((pc) => ({
          kind: 'cylinder',
          x: pc.x,
          z: pc.z,
          halfW: 0,
          halfD: 0,
          radius: 0.42,
          minY: 0,
          maxY: 2.0,
        }));
      },
      dispose() {
        for (const body of arenaBodies) {
          if (body.world) world.removeBody(body);
        }
        world.removeContactMaterial(fighterGroundContact);
        world.removeContactMaterial(weaponGroundContact);
      },
    };
  }

  if (mapId === 'north_pole') {
    // Courtyard floor: x in [-11.5, 11.5], z in [-8.8, 8.8], top y = 0
    arenaBodies.push(createStaticBox(world, arenaMaterial, 23.0, 1.4, 17.6, 0, -0.7, 0));
    // Central raised Hearth Stone Plinth: r = 2.85, top strictly at y = 0.25
    arenaBodies.push(createStaticCylinder(world, arenaMaterial, 0, -0.175, 0, 2.85, 0.85, 16));
    // Solid Hearth Firebox / Tree trunk pillar at center: r = 0.72 up to y = 3.5
    arenaBodies.push(createStaticCylinder(world, arenaMaterial, 0, 1.75, 0, 0.72, 3.5, 12));

    let time = 0;
    let beltOffset = 0;
    let beltDir = 1;
    let beltSwitchClock = 0;
    const hearthRadius = 5.4;
    let blizzardClock = 0;
    let blizzardActive = false;
    let blizzardTimer = 0;
    let sleighClock = 0;
    let sleighActive = false;
    let sleighX = -18;
    const sleighZ = 0;
    let sleighMidDropped = false;
    let pendingSleighDrop = false;
    let warning: string | null = null;

    const northPoleConveyors: Array<{
      beltDir: number;
      beltSpeed: number;
      minX: number;
      maxX: number;
      minZ: number;
      maxZ: number;
      axis: 'x' | 'z';
    }> = [
      {
        beltDir: -beltDir,
        beltSpeed: 3.4,
        minX: -9.5,
        maxX: 9.5,
        minZ: -7.6,
        maxZ: -5.0,
        axis: 'x',
      },
      {
        beltDir: beltDir,
        beltSpeed: 3.4,
        minX: -9.5,
        maxX: 9.5,
        minZ: 5.0,
        maxZ: 7.6,
        axis: 'x',
      },
    ];

    const getSurfaceY = (x: number, z: number): number | null => {
      if (Math.hypot(x, z) <= 2.85) return 0.25;
      if (Math.abs(x) <= 11.5 && Math.abs(z) <= 8.8) return 0.0;
      return null;
    };

    const isOverSafeGround = (x: number, z: number, margin = 0): boolean =>
      isPointInBox2D(x, z, 0, 0, 11.5, 8.8, margin);

    const getSafeDropPoint = (rng: () => number = Math.random) => {
      let x = (rng() * 2 - 1) * 8.5;
      let z = (rng() * 2 - 1) * 6.5;
      const r = Math.hypot(x, z);
      if (r < 1.35) {
        const ang = rng() * Math.PI * 2;
        x = Math.cos(ang) * 2.1;
        z = Math.sin(ang) * 2.1;
      }
      return {
        x,
        y: Math.hypot(x, z) <= 2.85 ? 0.25 : 0,
        z,
      };
    };

    return {
      map: mapId,
      arenaMaterial,
      arenaBodies,
      isOverSafeGround,
      getSafeDropPoint,
      getSurfaceY,
      getKothCenter: () => ({ x: 0, y: 0.25, z: 0 }),
      getInitialMapProps: (): MapPropSnapshot[] => [
        { id: 'pad_np_l', kind: 'jump_pad', x: -8.5, y: 0, z: 0, rotY: 0, cooldown: 0, activeTimer: 0 },
        { id: 'pad_np_r', kind: 'jump_pad', x: 8.5, y: 0, z: 0, rotY: 0, cooldown: 0, activeTimer: 0 },
      ],
      updateHazard(dt: number, _roundTimer: number, suddenDeath: boolean) {
        time += dt;

        beltSwitchClock += dt;
        const switchPeriod = suddenDeath ? 9.5 : 14.0;
        if (beltSwitchClock >= switchPeriod) {
          beltSwitchClock = 0;
          beltDir = -beltDir;
        }
        const beltRate = suddenDeath ? 3.2 : 2.3;
        beltOffset += beltDir * beltRate * dt;

        if (blizzardActive) {
          blizzardTimer -= dt;
          if (blizzardTimer <= 0) {
            blizzardActive = false;
            blizzardTimer = 0;
            warning = sleighActive ? '🛷 Ông Già Noel sắp thả quà!' : null;
          }
        } else {
          blizzardClock += dt;
          const blizPeriod = suddenDeath ? 12.0 : 18.0;
          if (blizzardClock >= blizPeriod) {
            blizzardClock = 0;
            blizzardActive = true;
            blizzardTimer = 8.0;
            warning = '❄️ Bão tuyết Bắc Cực! Lại gần Lò Sưởi giữa làng!';
          }
        }

        if (sleighActive) {
          sleighX += (36 / 4.2) * dt;
          if (!sleighMidDropped && sleighX >= 0) {
            sleighMidDropped = true;
            pendingSleighDrop = true;
          }
          if (sleighX >= 18) {
            sleighActive = false;
            sleighX = -18;
            if (!blizzardActive) warning = null;
          }
        } else {
          sleighClock += dt;
          const sleighPeriod = suddenDeath ? 10.5 : 14.0;
          if (sleighClock >= sleighPeriod) {
            sleighClock = 0;
            sleighActive = true;
            sleighX = -18;
            sleighMidDropped = false;
            if (!blizzardActive) {
              warning = '🛷 Ông Già Noel đang bay tới thả quà!';
            }
          }
        }
      },
      getHazardSnapshot(): HazardSnapshot {
        return {
          map: 'north_pole',
          time,
          beltOffset,
          beltDir,
          sleighActive,
          sleighX,
          sleighZ,
          hearthRadius,
          blizzardActive,
          warning,
        };
      },
      getEliminationType(y: number) {
        return y < MAPS.north_pole.killY ? 'fallout' : null;
      },
      getWindForce() {
        return { fx: 0, fz: 0 };
      },
      getConveyorZones() {
        northPoleConveyors[0].beltDir = -beltDir;
        northPoleConveyors[1].beltDir = beltDir;
        return northPoleConveyors;
      },
      consumeSleighDrop() {
        if (!pendingSleighDrop) return false;
        pendingSleighDrop = false;
        return true;
      },
      dispose() {
        for (const body of arenaBodies) {
          if (body.world) world.removeBody(body);
        }
        world.removeContactMaterial(fighterGroundContact);
        world.removeContactMaterial(weaponGroundContact);
      },
    };
  }

  if (mapId === 'studio') {
    // Main polished studio floor: x in [-11, 11], z in [-8, 8], top y = 0
    arenaBodies.push(createStaticBox(world, arenaMaterial, 22.0, 1.4, 16.0, 0, -0.7, 0));
    // Rear elevated Director Plinth: x in [-3.4, 3.4], z in [-6.9, -4.3], top y = 1.15
    arenaBodies.push(createStaticBox(world, arenaMaterial, 6.8, 1.15, 2.6, 0, 0.575, -5.6));
    // Left & Right raised Studio Blocks: top y = 0.75
    arenaBodies.push(createStaticBox(world, arenaMaterial, 3.6, 0.75, 3.6, -6.8, 0.375, -3.8));
    arenaBodies.push(createStaticBox(world, arenaMaterial, 3.6, 0.75, 3.6, 6.8, 0.375, -3.8));
    // Left & Right front low step blocks: top y = 0.45
    arenaBodies.push(createStaticBox(world, arenaMaterial, 2.8, 0.45, 2.4, -5.4, 0.225, 4.2));
    arenaBodies.push(createStaticBox(world, arenaMaterial, 2.8, 0.45, 2.4, 5.4, 0.225, 4.2));

    let time = 0;
    let cycleTimer = 0;
    let phase: 'calm' | 'warning' | 'flash' = 'calm';
    let flashPulse = 0;
    let flashHitIds = new Set<string>();
    let warning: string | null = null;
    const pendingEvents: ArenaHazardEvent[] = [];

    const getSurfaceY = (x: number, z: number): number | null => {
      if (Math.abs(x) <= 3.4 && z >= -6.9 && z <= -4.3) return 1.15;
      if (Math.abs(Math.abs(x) - 6.8) <= 1.8 && z >= -5.6 && z <= -2.0) return 0.75;
      if (Math.abs(Math.abs(x) - 5.4) <= 1.4 && z >= 3.0 && z <= 5.4) return 0.45;
      if (Math.abs(x) <= 11.0 && Math.abs(z) <= 8.0) return 0.0;
      return null;
    };

    const isOverSafeGround = (x: number, z: number, margin = 0): boolean =>
      isPointInBox2D(x, z, 0, 0, 11.0, 8.0, margin);

    const getSafeDropPoint = (rng: () => number = Math.random) => {
      const x = (rng() * 2 - 1) * 8.6;
      const z = (rng() * 2 - 1) * 6.0;
      return {
        x,
        y: getSurfaceY(x, z) ?? 0,
        z,
      };
    };

    return {
      map: mapId,
      arenaMaterial,
      arenaBodies,
      isOverSafeGround,
      getSafeDropPoint,
      getSurfaceY,
      getKothCenter: () => ({ x: 0, y: 0, z: 0 }),
      getInitialMapProps: (): MapPropSnapshot[] => [
        { id: 'pad_studio_l', kind: 'jump_pad', x: -9.0, y: 0, z: 0, rotY: 0, cooldown: 0, activeTimer: 0 },
        { id: 'pad_studio_r', kind: 'jump_pad', x: 9.0, y: 0, z: 0, rotY: 0, cooldown: 0, activeTimer: 0 },
        { id: 'btn_studio', kind: 'hazard_button', x: 0, y: 1.15, z: -5.6, rotY: 0, cooldown: 0, activeTimer: 0 },
      ],
      triggerHazardSurge() {
        if (phase === 'calm') {
          phase = 'warning';
          cycleTimer = 1.1;
          warning = '🎬 Đèn Flash Studio Bùng Nổ! Nhảy Lên Bục Cao!';
        }
      },
      updateHazard(dt: number, _roundTimer: number, suddenDeath: boolean) {
        time += dt;
        if (phase === 'calm') {
          flashPulse = Math.max(0, flashPulse - dt * 2.5);
          cycleTimer += dt;
          const period = suddenDeath ? 7.5 : 11.5;
          if (cycleTimer >= period) {
            cycleTimer = 2.2;
            phase = 'warning';
            warning = '🎬 Đèn Flash Sân Khấu Sắp Bùng Nổ! Lên Bục!';
          }
        } else if (phase === 'warning') {
          cycleTimer -= dt;
          if (cycleTimer <= 0) {
            phase = 'flash';
            cycleTimer = 0.75;
            flashPulse = 1.0;
            flashHitIds = new Set<string>();
            warning = '⚡ BÙNG NỔ ÁNH SÁNG STUDIO!';
            pendingEvents.push({
              type: 'explosion',
              x: 0,
              y: 0.3,
              z: 0,
              text: 'FLASH!',
              intensity: 1.1,
            });
          }
        } else {
          cycleTimer -= dt;
          flashPulse = Math.max(0, cycleTimer / 0.75);
          if (cycleTimer <= 0) {
            phase = 'calm';
            cycleTimer = 0;
            flashPulse = 0;
            warning = null;
          }
        }
      },
      getHazardSnapshot(): HazardSnapshot {
        return {
          map: 'studio',
          time,
          spotlightAngle: time * 0.85,
          phase,
          flashPulse,
          warning,
        };
      },
      getEliminationType(y: number) {
        return y < MAPS.studio.killY ? 'fallout' : null;
      },
      getWindForce() {
        return { fx: 0, fz: 0 };
      },
      getFighterHazardForces(fighters) {
        if (phase !== 'flash') return [];
        const forces: ArenaHazardForce[] = [];
        for (const f of fighters) {
          // Main studio floor is y = 0 -> fighter sphere center sits at y ~= FIGHTER_RADIUS (0.55).
          // Lowest elevated step block is topY = 0.45 -> fighter center sits at y ~= 1.00.
          // Threshold 0.85 hits all grounded floor fighters while sparing anyone on elevated blocks or mid-jump.
          if (!f.alive || flashHitIds.has(f.id) || f.y >= 0.85) continue;
          const distXZ = Math.hypot(f.x, f.z);
          if (distXZ > 4.6) continue;
          flashHitIds.add(f.id);
          const dirX = distXZ > 0.05 ? f.x / distXZ : 0;
          const dirZ = distXZ > 0.05 ? f.z / distXZ : 1;
          forces.push({
            id: f.id,
            impulseX: dirX * 14.5,
            impulseY: 9.5,
            impulseZ: dirZ * 14.5,
            damage: 12,
            hitText: 'CHÓI MẮT!',
          });
          pendingEvents.push({
            type: 'hit',
            x: f.x,
            y: f.y + 0.5,
            z: f.z,
            targetId: f.id,
            text: 'CHÓI MẮT!',
            intensity: 1.25,
          });
        }
        return forces;
      },
      consumeHazardEvents() {
        if (pendingEvents.length === 0) return [];
        return pendingEvents.splice(0, pendingEvents.length);
      },
      dispose() {
        for (const body of arenaBodies) {
          if (body.world) world.removeBody(body);
        }
        world.removeContactMaterial(fighterGroundContact);
        world.removeContactMaterial(weaponGroundContact);
      },
    };
  }

  if (mapId === 'candy_factory') {
    arenaBodies.push(createStaticBox(world, arenaMaterial, 24.0, 1.4, 16.0, 0, -0.7, 0));

    let time = 0;
    let beltOffset = 0;
    let beltDir = 1;
    let switchClock = 0;
    let warning: string | null = null;
    let warnTimer = 0;

    const getSurfaceY = (x: number, z: number): number | null =>
      Math.abs(x) <= 12.0 && Math.abs(z) <= 8.0 ? 0.0 : null;

    const isOverSafeGround = (x: number, z: number, margin = 0): boolean =>
      isPointInBox2D(x, z, 0, 0, 12.0, 8.0, margin);

    const getSafeDropPoint = (rng: () => number = Math.random) => ({
      x: (rng() * 2 - 1) * 8.8,
      y: 0,
      z: (rng() * 2 - 1) * 5.8,
    });

    return {
      map: mapId,
      arenaMaterial,
      arenaBodies,
      isOverSafeGround,
      getSafeDropPoint,
      getSurfaceY,
      getKothCenter: () => ({ x: 0, y: 0, z: 0 }),
      getInitialMapProps: (): MapPropSnapshot[] => [],
      updateHazard(dt: number, _roundTimer: number, suddenDeath: boolean) {
        time += dt;
        switchClock += dt;
        const switchPeriod = suddenDeath ? 6.5 : 10.0;
        if (switchClock >= switchPeriod) {
          switchClock = 0;
          beltDir = -beltDir;
          warnTimer = 2.4;
          warning = '🍬 BĂNG CHUYỀN ĐỔI CHIỀU!';
        }
        if (warnTimer > 0) {
          warnTimer = Math.max(0, warnTimer - dt);
          if (warnTimer <= 0) warning = null;
        }
        const beltRate = suddenDeath ? 3.2 : 2.3;
        beltOffset += beltDir * beltRate * dt;
      },
      getHazardSnapshot(): HazardSnapshot {
        return {
          map: 'candy_factory',
          time,
          beltOffset,
          beltDir,
          warning,
        };
      },
      getEliminationType(y: number) {
        return y < MAPS.candy_factory.killY ? 'fallout' : null;
      },
      getWindForce() {
        return { fx: 0, fz: 0 };
      },
      getConveyorForce() {
        return {
          beltDir,
          beltSpeed: 2.8,
          minX: -11.5,
          maxX: 11.5,
          maxAbsZ: 2.4,
        };
      },
      dispose() {
        for (const body of arenaBodies) {
          if (body.world) world.removeBody(body);
        }
        world.removeContactMaterial(fighterGroundContact);
        world.removeContactMaterial(weaponGroundContact);
      },
    };
  }

  if (mapId === 'ice_rink') {
    arenaBodies.push(
      createStaticBox(world, arenaMaterial, 26.0, 1.4, 16.0, 0, -0.7, 0), // Main ice sheet
      createStaticBox(world, arenaMaterial, 2.0, 1.4, 5.4, -13.1, -0.7, 0), // West goal crease
      createStaticBox(world, arenaMaterial, 2.0, 1.4, 5.4, 13.1, -0.7, 0), // East goal crease
      // North & South dasher boards
      createStaticBox(world, arenaMaterial, 26.0, 1.3, 0.7, 0, 0.65, -8.35),
      createStaticBox(world, arenaMaterial, 26.0, 1.3, 0.7, 0, 0.65, 8.35),
      // West & East dasher end boards flanking goal openings (|z| <= 2.5 at x = ±12.6)
      createStaticBox(world, arenaMaterial, 0.7, 1.3, 5.5, -12.95, 0.65, -5.25),
      createStaticBox(world, arenaMaterial, 0.7, 1.3, 5.5, -12.95, 0.65, 5.25),
      createStaticBox(world, arenaMaterial, 0.7, 1.3, 5.5, 12.95, 0.65, -5.25),
      createStaticBox(world, arenaMaterial, 0.7, 1.3, 5.5, 12.95, 0.65, 5.25),
      // Goal cage back/side/top enclosures
      createStaticBox(world, arenaMaterial, 0.5, 2.4, 5.6, -14.25, 1.2, 0),
      createStaticBox(world, arenaMaterial, 0.5, 2.4, 5.6, 14.25, 1.2, 0),
      createStaticBox(world, arenaMaterial, 1.8, 2.4, 0.35, -13.4, 1.2, -2.65),
      createStaticBox(world, arenaMaterial, 1.8, 2.4, 0.35, -13.4, 1.2, 2.65),
      createStaticBox(world, arenaMaterial, 1.8, 2.4, 0.35, 13.4, 1.2, -2.65),
      createStaticBox(world, arenaMaterial, 1.8, 2.4, 0.35, 13.4, 1.2, 2.65),
      createStaticBox(world, arenaMaterial, 1.8, 0.35, 5.6, -13.4, 2.45, 0),
      createStaticBox(world, arenaMaterial, 1.8, 0.35, 5.6, 13.4, 2.45, 0),
    );

    let time = 0;
    let lastGoalTeam: TeamId | null = null;
    let goalFlashTimer = 0;
    let warning: string | null = null;

    const getSurfaceY = (x: number, z: number): number | null => {
      const ax = Math.abs(x);
      const az = Math.abs(z);
      if (ax <= 13.0 && az <= 8.0) return 0.0;
      if (ax <= 14.1 && az <= 2.7) return 0.0;
      return null;
    };

    const isOverSafeGround = (x: number, z: number, margin = 0): boolean =>
      isPointInBox2D(x, z, 0, 0, 13.0, 8.0, margin) ||
      isPointInBox2D(x, z, 0, 0, 14.1, 2.6, margin) ||
      isPointInBox2D(x, z, -13.1, 0, 1.0, 2.6, margin) ||
      isPointInBox2D(x, z, 13.1, 0, 1.0, 2.6, margin);

    const getSafeDropPoint = (rng: () => number = Math.random) => ({
      x: (rng() * 2 - 1) * 9.5,
      y: 0,
      z: (rng() * 2 - 1) * 5.6,
    });

    return {
      map: mapId,
      arenaMaterial,
      arenaBodies,
      isOverSafeGround,
      getSafeDropPoint,
      getSurfaceY,
      getKothCenter: () => ({ x: 0, y: 0, z: 0 }),
      getInitialMapProps: (): MapPropSnapshot[] => [],
      updateHazard(dt: number, _roundTimer: number, suddenDeath: boolean) {
        time += dt;
        if (goalFlashTimer > 0) {
          goalFlashTimer = Math.max(0, goalFlashTimer - dt);
          if (goalFlashTimer <= 0) {
            warning = suddenDeath ? '🔥 BÀN THẮNG VÀNG! SÚT PUCK NGAY!' : null;
          }
        } else {
          warning = suddenDeath ? '🔥 BÀN THẮNG VÀNG! SÚT PUCK NGAY!' : null;
        }
      },
      triggerGoalFlash(team: TeamId) {
        lastGoalTeam = team;
        goalFlashTimer = 2.4;
        warning = team === 'red' ? '🏒 VÀOOO! ĐỘI ĐỎ GHI BÀN!' : '🏒 VÀOOO! ĐỘI XANH GHI BÀN!';
      },
      getHazardSnapshot(): HazardSnapshot {
        return {
          map: 'ice_rink',
          time,
          lastGoalTeam,
          goalFlashTimer,
          warning,
        };
      },
      getEliminationType(y: number) {
        return y < MAPS.ice_rink.killY ? 'fallout' : null;
      },
      getWindForce() {
        return { fx: 0, fz: 0 };
      },
      getClimbableWalls(): ClimbableWall[] {
        return [
          { kind: 'box', x: 0, z: -8.35, halfW: 13.0, halfD: 0.35, radius: 0, minY: 0, maxY: 1.3 },
          { kind: 'box', x: 0, z: 8.35, halfW: 13.0, halfD: 0.35, radius: 0, minY: 0, maxY: 1.3 },
        ];
      },
      dispose() {
        for (const body of arenaBodies) {
          if (body.world) world.removeBody(body);
        }
        world.removeContactMaterial(fighterGroundContact);
        world.removeContactMaterial(weaponGroundContact);
      },
    };
  }

  // volcano
  const addStaticCylinder = (
    x: number,
    y: number,
    z: number,
    radius: number,
    height: number,
    segments: number,
  ) => {
    arenaBodies.push(createStaticCylinder(world, arenaMaterial, x, y, z, radius, height, segments));
  };

  addStaticCylinder(0, -0.7, 0, 8.8, 1.4, 8); // Main Octagon Temple
  addStaticCylinder(0, 0.45, 0, 3.2, 0.9, 8); // Central Sun Altar

  const outerIslands: Array<{ x: number; z: number; rotY: number; bx: number; bz: number }> = [];
  for (const sx of [-1, 1] as const) {
    for (const sz of [-1, 1] as const) {
      const ix = sx * 8.49;
      const iz = sz * 8.49;
      const rotY = sx === sz ? -Math.PI / 4 : Math.PI / 4;
      const bx = sx * 6.4;
      const bz = sz * 6.4;
      addStaticCylinder(ix, -0.6, iz, 3.2, 1.2, 6);
      arenaBodies.push(createStaticBox(world, arenaMaterial, 4.2, 0.6, 2.4, bx, -0.32, bz, rotY));
      outerIslands.push({ x: ix, z: iz, rotY, bx, bz });
    }
  }

  const geysers: Array<{
    id: number;
    x: number;
    z: number;
    state: 'idle' | 'warning' | 'erupting';
    timer: number;
  }> = [
    { id: 0, x: 5.4, z: 0, state: 'idle', timer: 0 },
    { id: 1, x: -2.7, z: 4.7, state: 'idle', timer: 0 },
    { id: 2, x: -2.7, z: -4.7, state: 'idle', timer: 0 },
  ];

  let elapsed = 0;
  let lavaLevel = -3.4;
  let geyserCooldown = 4.0;
  let nextGeyserIdx = 0;
  let warning: string | null = null;
  const eruptedHitIds = new Map<number, Set<string>>();
  const pendingHazardEvents: ArenaHazardEvent[] = [];

  const getSurfaceY = (x: number, z: number): number | null => {
    if (isPointInOctagon(x, z, 0, 0, 3.2, 0)) return 0.9;
    if (isPointInOctagon(x, z, 0, 0, 8.8, 0)) return 0.0;
    for (const isl of outerIslands) {
      if (isPointInHex(x, z, isl.x, isl.z, 3.2, 0)) return 0.0;
      if (isPointInRotatedBox2D(x, z, isl.bx, isl.bz, isl.rotY, 2.1, 1.2, 0)) return -0.02;
    }
    return null;
  };

  const isOverSafeGround = (x: number, z: number, margin = 0): boolean => {
    if (isPointInOctagon(x, z, 0, 0, 8.8, margin)) return true;
    for (const isl of outerIslands) {
      if (isPointInHex(x, z, isl.x, isl.z, 3.2, margin)) return true;
      if (isPointInRotatedBox2D(x, z, isl.bx, isl.bz, isl.rotY, 2.1, 1.2, margin)) return true;
    }
    return false;
  };

  const getSafeDropPoint = (rng: () => number = Math.random) => {
    const zone = rng();
    if (zone < 0.72) {
      const a = rng() * Math.PI * 2;
      const d = rng() * 6.4;
      const x = Math.cos(a) * d;
      const z = Math.sin(a) * d;
      return { x, y: getSurfaceY(x, z) ?? 0, z };
    }
    const isl = outerIslands[Math.floor(rng() * outerIslands.length)];
    const a = rng() * Math.PI * 2;
    const d = rng() * 1.9;
    const x = isl.x + Math.cos(a) * d;
    const z = isl.z + Math.sin(a) * d;
    return { x, y: 0, z };
  };

  return {
    map: mapId,
    arenaMaterial,
    arenaBodies,
    isOverSafeGround,
    getSafeDropPoint,
    getSurfaceY,
    getKothCenter: () => ({ x: 0, y: 0.9, z: 0 }),
    getInitialMapProps: (): MapPropSnapshot[] => [
      { id: 'btn_volcano', kind: 'hazard_button', x: 0, y: 0.9, z: 0, rotY: 0, cooldown: 0, activeTimer: 0 },
    ],
    triggerHazardSurge() {
      elapsed = Math.max(elapsed, 14);
      lavaLevel = Math.min(-0.85, lavaLevel + 0.45);
      for (const g of geysers) {
        if (g.state === 'idle') {
          g.state = 'warning';
          g.timer = 1.2;
          break;
        }
      }
      warning = '🌋 NÚT PHUN TRÀO! DUNG NHAM DÂNG GẤP!';
    },
    updateHazard(dt: number, _roundTimer: number, suddenDeath: boolean) {
      elapsed += dt;
      if (elapsed >= 14 || suddenDeath) {
        const lavaSpeed = suddenDeath ? 0.13 : 0.06;
        lavaLevel = Math.min(-0.85, lavaLevel + lavaSpeed * dt);
      }

      const cycleGap = suddenDeath ? 4.0 : 6.5;
      if (elapsed >= 4.0 || suddenDeath) {
        geyserCooldown -= dt;
        if (geyserCooldown <= 0) {
          const g = geysers[nextGeyserIdx % geysers.length];
          nextGeyserIdx += 1;
          if (g.state === 'idle') {
            g.state = 'warning';
            g.timer = 2.2;
          }
          geyserCooldown = cycleGap;
        }
      }

      let anyWarning = false;
      for (const g of geysers) {
        if (g.state === 'warning') {
          anyWarning = true;
          g.timer -= dt;
          if (g.timer <= 0) {
            g.state = 'erupting';
            g.timer = 1.1;
            eruptedHitIds.set(g.id, new Set<string>());
            pendingHazardEvents.push({
              type: 'explosion',
              x: g.x,
              y: 0.4,
              z: g.z,
              text: 'PHUN TRÀO!',
              intensity: 1.25,
            });
          }
        } else if (g.state === 'erupting') {
          g.timer -= dt;
          if (g.timer <= 0) {
            g.state = 'idle';
            g.timer = 0;
            eruptedHitIds.delete(g.id);
          }
        }
      }

      warning = anyWarning ? '🌋 DUNG NHAM PHUN TRÀO! TRÁNH VÒNG LỬA!' : null;
    },
    getHazardSnapshot(): HazardSnapshot {
      return {
        map: 'volcano',
        lavaLevel,
        geysers: geysers.map((g) => ({
          id: g.id,
          x: g.x,
          z: g.z,
          state: g.state,
          timer: g.timer,
        })),
        warning,
      };
    },
    getEliminationType(y: number) {
      return y < lavaLevel + 0.25 ? 'splash' : null;
    },
    getWindForce() {
      return { fx: 0, fz: 0 };
    },
    getFighterHazardForces(fighters) {
      const forces: ArenaHazardForce[] = [];
      for (const g of geysers) {
        if (g.state !== 'erupting') continue;
        let hitSet = eruptedHitIds.get(g.id);
        if (!hitSet) {
          hitSet = new Set<string>();
          eruptedHitIds.set(g.id, hitSet);
        }
        for (const f of fighters) {
          if (!f.alive || hitSet.has(f.id) || f.y >= 2.2) continue;
          const dx = f.x - g.x;
          const dz = f.z - g.z;
          const distXZ = Math.hypot(dx, dz);
          if (distXZ > 2.4) continue;

          hitSet.add(f.id);
          const dirX = distXZ > 0.05 ? dx / distXZ : 0;
          const dirZ = distXZ > 0.05 ? dz / distXZ : 1;
          forces.push({
            id: f.id,
            impulseX: dirX * 16.5,
            impulseY: 17.2,
            impulseZ: dirZ * 16.5,
            damage: 18,
            hitText: 'NÓNG QUÁ!',
          });
          pendingHazardEvents.push({
            type: 'hit',
            x: f.x,
            y: f.y + 0.5,
            z: f.z,
            text: 'NÓNG QUÁ!',
            intensity: 1.2,
          });
        }
      }
      return forces;
    },
    consumeHazardEvents() {
      if (pendingHazardEvents.length === 0) return [];
      return pendingHazardEvents.splice(0, pendingHazardEvents.length);
    },
    dispose() {
      for (const body of arenaBodies) {
        if (body.world) world.removeBody(body);
      }
      world.removeContactMaterial(fighterGroundContact);
      world.removeContactMaterial(weaponGroundContact);
    },
  };
}
