import * as CANNON from 'cannon-es';
import type { HazardSnapshot, IceTileState, MapId } from '../types';
import { MAPS } from '../constants';

export const COL_ARENA = 1;
export const COL_FIGHTER = 2;
export const COL_WEAPON = 4;

interface IceTileInternal extends IceTileState {
  body: CANNON.Body;
  radius: number;
  shakeTimer: number;
  removedFromWorld: boolean;
}

export interface ArenaHandle {
  map: MapId;
  arenaBodies: CANNON.Body[];
  isOverSafeGround(x: number, z: number, margin?: number): boolean;
  getSafeDropPoint(rng?: () => number): { x: number; y: number; z: number };
  getSurfaceY(x: number, z: number): number | null;
  updateHazard(dt: number, roundTimer: number, suddenDeath: boolean): void;
  getHazardSnapshot(): HazardSnapshot;
  getEliminationType(y: number): 'splash' | 'fallout' | null;
  getWindForce(): { fx: number; fz: number };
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
): CANNON.Body {
  const body = new CANNON.Body({
    mass: 0,
    type: CANNON.Body.STATIC,
    material,
    position: new CANNON.Vec3(x, y, z),
    collisionFilterGroup: COL_ARENA,
    collisionFilterMask: COL_FIGHTER | COL_WEAPON,
  });
  body.addShape(new CANNON.Box(new CANNON.Vec3(wx * 0.5, wy * 0.5, wz * 0.5)));
  world.addBody(body);
  return body;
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
    friction: mapId === 'iceberg' ? 0.05 : 0.45,
    restitution: 0.25,
    contactEquationStiffness: 1e7,
    contactEquationRelaxation: 3,
  });

  world.addContactMaterial(fighterGroundContact);
  world.addContactMaterial(weaponGroundContact);

  const arenaBodies: CANNON.Body[] = [];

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
      arenaBodies,
      isOverSafeGround,
      getSafeDropPoint,
      getSurfaceY,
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
        collisionFilterMask: COL_FIGHTER | COL_WEAPON,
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
      arenaBodies,
      isOverSafeGround,
      getSafeDropPoint,
      getSurfaceY,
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
      dispose() {
        for (const body of arenaBodies) {
          if (body.world) world.removeBody(body);
        }
        world.removeContactMaterial(fighterGroundContact);
        world.removeContactMaterial(weaponGroundContact);
      },
    };
  }

  // skywing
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
    arenaBodies,
    isOverSafeGround,
    getSafeDropPoint,
    getSurfaceY,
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
      // Scale lateral push cleanly relative to 1.5kg mass & 0.55 skywing friction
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
