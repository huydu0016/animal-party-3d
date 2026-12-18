import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import http from 'node:http';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { gunzipSync } from 'node:zlib';
import * as CANNON from 'cannon-es';
import WebSocket from 'ws';
import {
  ANIMAL_IDS,
  ANIMALS,
  BOSSES,
  DEFAULT_ANIMAL_ID,
  DEFAULT_CUSTOM_RULES,
  DEFAULT_INPUT,
  isValidAnimalId,
  MAP_IDS,
  MAPS,
  normalizeAnimalId,
  normalizeBotDifficulty,
  PHYSICS,
  ULTIMATES,
  WEAPON_TYPES,
} from '../shared/constants';
import { buildArena } from '../shared/simulation/ArenaBuilder';
import { BotAI } from '../shared/simulation/BotAI';
import { GameSimulation } from '../shared/simulation/GameSimulation';
import {
  createWireSnapshotDecoder,
  createWireSnapshotEncoder,
  isWireSnapshot,
} from '../shared/snapshotCodec';
import type {
  AnimalId,
  BossId,
  ClientMessage,
  CustomMapDefinition,
  FighterSnapshot,
  GameEventType,
  GameSnapshot,
  LanInfo,
  LobbyState,
  MapId,
  PlayerInput,
  PublicRoomInfo,
  RosterEntry,
  ServerMessage,
} from '../shared/types';

function assertFiniteSnapshot(snap: GameSnapshot, context: string): void {
  for (const f of snap.fighters) {
    const nums = [f.x, f.y, f.z, f.vx, f.vy, f.vz, f.facing, f.hp, f.stamina];
    for (const n of nums) {
      assert.ok(Number.isFinite(n), `${context}: Non-finite value on fighter ${f.id} (${f.name})`);
    }
  }
  for (const w of snap.weapons) {
    const nums = [w.x, w.y, w.z, w.vx, w.vy, w.vz, w.rotY, w.fuseTimer];
    for (const n of nums) {
      assert.ok(Number.isFinite(n), `${context}: Non-finite value on weapon ${w.id} (${w.type})`);
    }
  }
  if (snap.projectiles) {
    for (const p of snap.projectiles) {
      for (const n of [p.x, p.y, p.z, p.vx, p.vy, p.vz, p.rotY]) {
        assert.ok(Number.isFinite(n), `${context}: Non-finite value on projectile ${p.id}`);
      }
    }
  }
  if (snap.ball) {
    for (const n of [
      snap.ball.x,
      snap.ball.y,
      snap.ball.z,
      snap.ball.vx,
      snap.ball.vy,
      snap.ball.vz,
      snap.ball.spinX,
      snap.ball.spinZ,
    ]) {
      assert.ok(Number.isFinite(n), `${context}: Non-finite value on ball`);
    }
  }
  if (snap.crates) {
    for (const c of snap.crates) {
      for (const n of [c.x, c.y, c.z, c.vx, c.vy, c.vz, c.hp, c.yaw]) {
        assert.ok(Number.isFinite(n), `${context}: Non-finite value on crate ${c.id}`);
      }
    }
  }
  if (snap.mapProps) {
    for (const mp of snap.mapProps) {
      for (const n of [mp.x, mp.y, mp.z, mp.rotY, mp.cooldown]) {
        assert.ok(Number.isFinite(n), `${context}: Non-finite value on mapProp ${mp.id}`);
      }
    }
  }
  if (snap.candies) {
    for (const cd of snap.candies) {
      for (const n of [cd.x, cd.y, cd.z, cd.vx, cd.vy, cd.vz, cd.yaw, cd.points]) {
        assert.ok(Number.isFinite(n), `${context}: Non-finite value on candy ${cd.id}`);
      }
    }
  }
  if (snap.fogRadius !== undefined && snap.fogRadius !== null) {
    assert.ok(Number.isFinite(snap.fogRadius), `${context}: Non-finite fogRadius`);
  }
}

function makeInput(overrides: Partial<PlayerInput> = {}): PlayerInput {
  return { ...DEFAULT_INPUT, ...overrides };
}

function makeRoster(humanCount: number, botCount: number): RosterEntry[] {
  const animals = ANIMAL_IDS;
  const colors = ['#ff595e', '#ffca3a', '#8ac926', '#1982c4', '#9b5de5', '#ff7b00'];
  const accessories = ['goggles', 'beanie', 'scarf', 'sunglasses', 'cape', 'none'] as const;
  const roster: RosterEntry[] = [];
  for (let i = 0; i < humanCount; i++) {
    roster.push({
      id: `human_${i + 1}`,
      name: `Player ${i + 1}`,
      animal: animals[i % animals.length],
      isBot: false,
      color: colors[i % colors.length],
      accessory: accessories[i % accessories.length],
    });
  }
  for (let i = 0; i < botCount; i++) {
    const idx = humanCount + i;
    roster.push({
      id: `bot_${i + 1}`,
      name: `Bot ${i + 1}`,
      animal: animals[idx % animals.length],
      isBot: true,
      color: colors[idx % colors.length],
    });
  }
  return roster;
}

function verifyScriptedCombatAndWeapons(): void {
  console.log('1) Testing scripted combat (punch, dropkick, headbutt, grab/throw) & bomb weapon...');

  // 1a. Close-quarters scripted combat on submarine (3 passive targets so round doesn't end early)
  const sim = new GameSimulation({
    map: 'submarine',
    targetScore: 3,
    roster: makeRoster(3, 0),
  });

  const eventsSeen = new Set<GameEventType>();
  let sawCarrying = false;
  let sawDropkickAction = false;
  let sawHeadbuttAction = false;
  let sawKoAction = false;

  const collectEvents = (snap: GameSnapshot) => {
    assertFiniteSnapshot(snap, 'scripted-combat');
    for (const ev of snap.events) {
      eventsSeen.add(ev.type);
    }
  };

  // Phase 1: Position p1 and p2 safely along the wide deck (around x=4..6, z=0),
  // punch -> headbutt to KO -> grab overhead -> throw -> dropkick p3.
  let stage: 'position' | 'punch' | 'headbutt' | 'grab' | 'throw' | 'dropkick_prep' | 'dropkick' | 'done' =
    'position';
  let stageTicks = 0;

  for (let tick = 0; tick < 900 && stage !== 'done'; tick++) {
    const snapBefore = sim.getSnapshot();
    const p1 = snapBefore.fighters.find((f) => f.id === 'human_1')!;
    const p2 = snapBefore.fighters.find((f) => f.id === 'human_2')!;
    const p3 = snapBefore.fighters.find((f) => f.id === 'human_3')!;

    let input1: PlayerInput = makeInput();
    let input2: PlayerInput = makeInput();
    let input3: PlayerInput = makeInput();
    stageTicks++;

    if (stage === 'position') {
      // Walk p1 to (-5.6, 0.0) and p2 around West steps to (-4.4, 0.0) on wide West deck; keep p3 at (6.0, 0.0)
      const p2WayX = p2.x > -4.2 ? -4.4 : -4.4;
      const p2WayZ = p2.x > -3.8 ? -2.6 : 0.0;
      const d2x = p2WayX - p2.x;
      const d2z = p2WayZ - p2.z;
      const d2 = Math.hypot(d2x, d2z);
      if (d2 > 0.25) {
        input2 = makeInput({ moveX: d2x / d2, moveZ: d2z / d2, sprint: true });
      }
      const d1x = -5.6 - p1.x;
      const d1z = 0.0 - p1.z;
      const d1 = Math.hypot(d1x, d1z);
      if (d1 > 0.25) {
        input1 = makeInput({ moveX: d1x / d1, moveZ: d1z / d1, sprint: true });
      }
      const d3x = 6.0 - p3.x;
      const d3z = 0.0 - p3.z;
      const d3 = Math.hypot(d3x, d3z);
      if (d3 > 0.25) {
        input3 = makeInput({ moveX: d3x / d3, moveZ: d3z / d3, sprint: true });
      }

      const dist12 = Math.hypot(p2.x - p1.x, p2.z - p1.z);
      const d2Final = Math.hypot(-4.4 - p2.x, 0.0 - p2.z);
      if ((d1 <= 0.45 && d2Final <= 0.45 && dist12 < 1.55) || stageTicks > 150) {
        stage = 'punch';
        stageTicks = 0;
      }
    } else if (stage === 'punch') {
      const dx = p2.x - p1.x;
      const dz = p2.z - p1.z;
      const dist = Math.hypot(dx, dz);
      const dirX = dist > 0.01 ? dx / dist : 1;
      const dirZ = dist > 0.01 ? dz / dist : 0;
      input1 = makeInput({ moveX: dirX, moveZ: dirZ, punch: stageTicks === 1 });
      if (eventsSeen.has('hit') && stageTicks > 30) {
        stage = 'headbutt';
        stageTicks = 0;
      }
    } else if (stage === 'headbutt') {
      const dx = p2.x - p1.x;
      const dz = p2.z - p1.z;
      const dist = Math.hypot(dx, dz);
      const dirX = dist > 0.01 ? dx / dist : 1;
      const dirZ = dist > 0.01 ? dz / dist : 0;
      input1 = makeInput({
        moveX: dirX,
        moveZ: dirZ,
        headbutt: dist <= 1.5 && stageTicks % 46 === 1,
      });
      if (p1.action === 'headbutt') sawHeadbuttAction = true;
      if (p2.action === 'ko') {
        sawKoAction = true;
        stage = 'grab';
        stageTicks = 0;
      }
    } else if (stage === 'grab') {
      const dx = p2.x - p1.x;
      const dz = p2.z - p1.z;
      const dist = Math.hypot(dx, dz);
      const dirX = dist > 0.01 ? dx / dist : 1;
      const dirZ = dist > 0.01 ? dz / dist : 0;
      input1 = makeInput({
        moveX: dist > 1.2 ? dirX : 0,
        moveZ: dist > 1.2 ? dirZ : 0,
        grab: dist <= 1.65,
      });
      if (p1.action === 'carrying') {
        sawCarrying = true;
        stage = 'throw';
        stageTicks = 0;
      }
    } else if (stage === 'throw') {
      if (stageTicks < 6) {
        input1 = makeInput({ moveX: 0, moveZ: 1, grab: true });
      } else {
        input1 = makeInput({ moveX: 0, moveZ: 1, grab: false, punch: true });
      }
      if (eventsSeen.has('throw')) {
        stage = 'dropkick_prep';
        stageTicks = 0;
      }
    } else if (stage === 'dropkick_prep') {
      if (stageTicks > 25) {
        stage = 'dropkick';
        stageTicks = 0;
      }
    } else if (stage === 'dropkick') {
      const dx = p3.x - p1.x;
      const dz = p3.z - p1.z;
      const dist = Math.hypot(dx, dz);
      const dirX = dist > 0.01 ? dx / dist : -1;
      const dirZ = dist > 0.01 ? dz / dist : 0;
      input1 = makeInput({
        moveX: dirX,
        moveZ: dirZ,
        dropkick: stageTicks === 1,
      });
      if (p1.action === 'dropkick') sawDropkickAction = true;
      if (eventsSeen.has('dropkick') && sawDropkickAction && stageTicks > 10) {
        stage = 'done';
      }
    }

    sim.setInput('human_1', input1);
    sim.setInput('human_2', input2);
    sim.setInput('human_3', input3);
    sim.step(PHYSICS.FIXED_DT);
    collectEvents(sim.flushSnapshot());
  }

  assert.ok(eventsSeen.has('roundStart'), 'Expected roundStart event');
  assert.ok(eventsSeen.has('hit'), 'Expected punch/attack hit event');
  assert.ok(eventsSeen.has('dropkick') && sawDropkickAction, 'Expected dropkick event and action');
  assert.ok(eventsSeen.has('headbutt') && sawHeadbuttAction, 'Expected headbutt event and action');
  assert.ok(eventsSeen.has('ko') && sawKoAction, 'Expected KO event and state');
  assert.ok(eventsSeen.has('grab') && sawCarrying, 'Expected grab/carrying overhead state');
  assert.ok(eventsSeen.has('throw'), 'Expected throw event');

  sim.dispose();

  // 1b. Deterministic weapon pickup + bomb fuse + detonation test
  const origRandom = Math.random;
  try {
    // Returning (bombIdx + 0.95) / WEAPON_TYPES.length (~0.2269) guarantees:
    // - WEAPON_TYPES[Math.floor(r * 13)] === 'bomb'
    // - submarine getSafeDropPoint: zone >= 0.2 (main deck) & side < 0.5 (left deck near p1)
    const bombIdx = WEAPON_TYPES.indexOf('bomb');
    Math.random = () => (bombIdx + 0.95) / WEAPON_TYPES.length;

    const bombSim = new GameSimulation({
      map: 'submarine',
      targetScore: 3,
      roster: makeRoster(2, 0),
    });

    const bombEvents = new Set<GameEventType>();
    let pickedUpBomb = false;
    let aimTicks = 0;
    let threwBomb = false;

    for (let tick = 0; tick < 700; tick++) {
      const snap = bombSim.getSnapshot();
      const p1 = snap.fighters.find((f) => f.id === 'human_1')!;
      const p2 = snap.fighters.find((f) => f.id === 'human_2')!;
      const bomb = snap.weapons.find((w) => w.type === 'bomb');

      let input = makeInput();
      if (bomb && !bomb.holderId && !bomb.dropping && !pickedUpBomb) {
        const dx = bomb.x - p1.x;
        const dz = bomb.z - p1.z;
        const dist = Math.hypot(dx, dz);
        input = makeInput({
          moveX: dist > 0.15 ? dx / dist : 0,
          moveZ: dist > 0.15 ? dz / dist : 0,
          grab: dist < 1.75 && tick % 2 === 0,
        });
      } else if (p1.weaponType === 'bomb' && !threwBomb) {
        pickedUpBomb = true;
        aimTicks++;
        // Aim along the main submarine deck toward (-7.5, 0) and throw late-fuse so bomb explodes on deck
        const dx = -7.5 - p1.x;
        const dz = 0.0 - p1.z;
        const d = Math.hypot(dx, dz) || 1;
        const shouldThrow = aimTicks >= 185;
        input = makeInput({ moveX: dx / d, moveZ: dz / d, punch: shouldThrow });
        if (shouldThrow) threwBomb = true;
      }

      bombSim.setInput('human_1', input);
      bombSim.setInput('human_2', makeInput());
      bombSim.step(PHYSICS.FIXED_DT);

      const flushed = bombSim.flushSnapshot();
      assertFiniteSnapshot(flushed, 'bomb-test');
      for (const ev of flushed.events) {
        bombEvents.add(ev.type);
      }
      if (bombEvents.has('explosion')) break;
    }

    assert.ok(bombEvents.has('weaponDrop'), 'Expected weaponDrop event');
    assert.ok(pickedUpBomb && bombEvents.has('pickup'), 'Expected bomb pickup event');
    assert.ok(threwBomb && bombEvents.has('throw'), 'Expected bomb throw event');
    assert.ok(bombEvents.has('explosion'), 'Expected bomb explosion event');
    bombSim.dispose();
  } finally {
    Math.random = origRandom;
  }

  // 1c. Brawler Carry + Toss using dropkick (K / Right Click) while holding grab
  const tossSim = new GameSimulation({
    map: 'stadium',
    targetScore: 3,
    customRules: { weaponRate: 'off', enableChaos: false, enablePoisonFog: false },
    roster: makeRoster(3, 0),
  });
  let tossCarrying = false;
  let tossTriggered = false;
  let tossThrewEvent = false;
  let tossSelfDropkick = false;
  for (let tick = 0; tick < 600; tick++) {
    const s = tossSim.getSnapshot();
    const p1 = s.fighters.find((f) => f.id === 'human_1')!;
    const p2 = s.fighters.find((f) => f.id === 'human_2')!;
    const dx = p2.x - p1.x;
    const dz = p2.z - p1.z;
    const dist = Math.hypot(dx, dz) || 1;
    let in1 = makeInput();
    if (!tossCarrying) {
      if (p2.action !== 'ko') {
        in1 = makeInput({
          moveX: dist > 1.0 ? dx / dist : 0,
          moveZ: dist > 1.0 ? dz / dist : 0,
          headbutt: dist <= 1.5 && tick % 60 === 10,
        });
      } else {
        in1 = makeInput({
          moveX: dist > 1.1 ? dx / dist : 0,
          moveZ: dist > 1.1 ? dz / dist : 0,
          grab: dist <= 1.7,
        });
      }
      if (p1.action === 'carrying') {
        tossCarrying = true;
      }
    } else if (!tossTriggered) {
      tossTriggered = true;
      in1 = makeInput({ moveX: 0, moveZ: 1, grab: true, dropkick: true });
    } else {
      in1 = makeInput({ moveX: 0, moveZ: 1, grab: false });
    }
    tossSim.setInput('human_1', in1);
    tossSim.setInput('human_2', makeInput());
    tossSim.setInput('human_3', makeInput());
    tossSim.step(PHYSICS.FIXED_DT);
    const out = tossSim.flushSnapshot();
    assertFiniteSnapshot(out, `carry-dropkick-toss@${tick}`);
    if (out.events.some((e) => e.type === 'throw')) {
      tossThrewEvent = true;
      const p1After = out.fighters.find((f) => f.id === 'human_1')!;
      if (p1After.action === 'dropkick') tossSelfDropkick = true;
      break;
    }
    if (tossTriggered && out.fighters.find((f) => f.id === 'human_1')?.action === 'dropkick') {
      tossSelfDropkick = true;
    }
  }
  tossSim.dispose();
  assert.ok(tossCarrying, 'Expected p1 to carry KO opponent before dropkick-toss');
  assert.ok(tossThrewEvent, 'Expected pressing dropkick while carrying to emit throw event');
  assert.ok(!tossSelfDropkick, 'Expected dropkick while carrying to throw without self-dropkicking');

  console.log('   ✓ Scripted punch, dropkick, headbutt, KO, grab/throw (punch + dropkick-toss), and bomb explosion passed.');
}

function verifyMapSimulation(mapId: MapId): void {
  console.log(`2) Testing 600-tick + hazard/elimination simulation on map "${mapId}"...`);
  const sim = new GameSimulation({
    map: mapId,
    targetScore: 3,
    roster: makeRoster(1, 5),
  });

  const eventsSeen = new Set<GameEventType>();
  let sawWeaponSpawn = false;
  let sawWaterRise = false;
  let sawIceShaking = false;
  let sawIceSinkingOrGone = false;
  let sawSkyWindGust = false;
  let sawSkyTilt = false;
  let sawTrainSway = false;
  let sawTrainTunnel = false;
  let sawVolcanoGeyser = false;
  let sawVolcanoLavaRise = false;
  let sawHotpotBoil = false;
  let sawPirateWave = false;
  let sawBlackholePull = false;
  let sawCandyBelt = false;
  let sawNorthPoleBelt = false;
  let sawStudioFlash = false;
  let sawGauntletActive = false;
  let sawSkyTowerTiles = false;
  let sawElimination = false;

  // First 600 ticks: required baseline check with scripted player inputs + 5 bots
  // Then continue up to 2100 ticks (35s) to guarantee full hazard progression & eliminations
  const maxTicks = 2100;
  for (let tick = 0; tick < maxTicks; tick++) {
    const angle = tick * 0.045;
    const input = makeInput({
      moveX: Math.cos(angle),
      moveZ: Math.sin(angle),
      sprint: tick % 90 < 35,
      jump: tick % 75 === 10,
      punch: tick % 25 === 5,
      dropkick: tick % 110 === 20,
      headbutt: tick % 85 === 40,
      grab: tick % 120 >= 60 && tick % 120 <= 78,
      emote: tick === 30 ? 'wave' : tick === 150 ? 'dance' : null,
    });

    sim.setInput('human_1', input);
    sim.step(PHYSICS.FIXED_DT);

    const snap = sim.flushSnapshot();
    assertFiniteSnapshot(snap, `${mapId}@tick_${tick}`);

    for (const ev of snap.events) {
      eventsSeen.add(ev.type);
      if (ev.type === 'splash' || ev.type === 'fallout') {
        sawElimination = true;
      }
    }
    if (snap.fighters.some((f) => !f.alive)) {
      sawElimination = true;
    }
    if (snap.weapons.length > 0) {
      sawWeaponSpawn = true;
    }

    if (snap.hazard.map === 'submarine') {
      if (snap.hazard.rising && snap.hazard.waterLevel > -1.2) {
        sawWaterRise = true;
      }
    } else if (snap.hazard.map === 'iceberg') {
      for (const t of snap.hazard.tiles) {
        if (t.state === 'shaking') sawIceShaking = true;
        if (t.state === 'sinking' || t.state === 'gone' || t.sinkY < -0.1) {
          sawIceSinkingOrGone = true;
        }
      }
    } else if (snap.hazard.map === 'skywing') {
      if (snap.hazard.windStrength > 1.0) sawSkyWindGust = true;
      if (Math.abs(snap.hazard.planeTiltZ) > 0.02) sawSkyTilt = true;
    } else if (snap.hazard.map === 'train') {
      if (Math.abs(snap.hazard.swayX) > 0.005) sawTrainSway = true;
      if (snap.hazard.tunnelActive && snap.hazard.tunnelX < 28) sawTrainTunnel = true;
    } else if (snap.hazard.map === 'volcano') {
      if (snap.hazard.lavaLevel > -3.4) sawVolcanoLavaRise = true;
      if (snap.hazard.geysers.some((g) => g.state === 'erupting')) sawVolcanoGeyser = true;
    } else if (snap.hazard.map === 'hotpot') {
      if (snap.hazard.boilSide !== null && snap.hazard.steamIntensity > 0.4) sawHotpotBoil = true;
    } else if (snap.hazard.map === 'pirate') {
      if (Math.abs(snap.hazard.waveRoll) > 0.01) sawPirateWave = true;
    } else if (snap.hazard.map === 'blackhole') {
      if (snap.hazard.phase === 'sucking' && snap.hazard.pullStrength > 0.2) sawBlackholePull = true;
    } else if (snap.hazard.map === 'candy_factory') {
      if (Math.abs(snap.hazard.beltOffset) > 0.1) sawCandyBelt = true;
    } else if (snap.hazard.map === 'north_pole') {
      if (Math.abs(snap.hazard.beltOffset) > 0.1) sawNorthPoleBelt = true;
    } else if (snap.hazard.map === 'studio') {
      if (snap.hazard.phase === 'flash' && snap.hazard.flashPulse > 0.1) sawStudioFlash = true;
    } else if (snap.hazard.map === 'gauntlet') {
      if (Math.abs(snap.hazard.sweeperAngle1) > 0.1 && Math.abs(snap.hazard.beltOffset) > 0.05) {
        sawGauntletActive = true;
      }
    } else if (snap.hazard.map === 'sky_tower') {
      if ((snap.destructibleTiles?.length ?? 0) === 27) sawSkyTowerTiles = true;
    }

    if (tick === 599) {
      assert.ok(sawWeaponSpawn || eventsSeen.has('weaponDrop'), `${mapId}: weapons should spawn within 600 ticks`);
      assert.ok(
        eventsSeen.has('hit') || eventsSeen.has('dropkick') || eventsSeen.has('headbutt'),
        `${mapId}: combat events should emit within 600 ticks`
      );
    }

    // Once past 600 ticks and all map-specific checks are observed, we can finish cleanly
    if (tick >= 600 && sawElimination) {
      if (mapId === 'submarine' && sawWaterRise) break;
      if (mapId === 'iceberg' && sawIceShaking && sawIceSinkingOrGone) break;
      if (mapId === 'skywing' && sawSkyWindGust && sawSkyTilt) break;
      if (mapId === 'train' && sawTrainSway && sawTrainTunnel) break;
      if (mapId === 'volcano' && sawVolcanoGeyser && sawVolcanoLavaRise) break;
      if (mapId === 'hotpot' && sawHotpotBoil) break;
      if (mapId === 'pirate' && sawPirateWave) break;
      if (mapId === 'blackhole' && sawBlackholePull) break;
      if (mapId === 'candy_factory' && sawCandyBelt) break;
      if (mapId === 'studio' && sawStudioFlash) break;
    }
    if (tick >= 600 && (mapId === 'stadium' || mapId === 'ice_rink')) break;
  }

  if (mapId === 'submarine' && !sawWaterRise) {
    // Rapid 6-fighter brawls can end rounds before the 18s tide trigger; verify tide rise + splash directly
    const hazardSim = new GameSimulation({
      map: 'submarine',
      targetScore: 3,
      roster: makeRoster(2, 0),
    });
    let tideSplash = false;
    for (let t = 0; t < 2400; t++) {
      hazardSim.setInput('human_1', makeInput());
      hazardSim.setInput('human_2', makeInput());
      hazardSim.step(PHYSICS.FIXED_DT);
      const hSnap = hazardSim.flushSnapshot();
      assertFiniteSnapshot(hSnap, 'submarine-hazard');
      if (hSnap.hazard.map === 'submarine' && hSnap.hazard.rising && hSnap.hazard.waterLevel > 0.35) {
        sawWaterRise = true;
      }
      if (hSnap.events.some((e) => e.type === 'splash')) {
        tideSplash = true;
      }
      if (sawWaterRise && tideSplash) break;
    }
    hazardSim.dispose();
    assert.ok(tideSplash, 'submarine: rising water should eliminate deck fighters via splash');
  }

  if (mapId === 'iceberg' && (!sawIceShaking || !sawIceSinkingOrGone)) {
    const hazardSim = new GameSimulation({
      map: 'iceberg',
      targetScore: 3,
      roster: makeRoster(2, 0),
    });
    for (let t = 0; t < 1200; t++) {
      hazardSim.setInput('human_1', makeInput());
      hazardSim.setInput('human_2', makeInput());
      hazardSim.step(PHYSICS.FIXED_DT);
      const hSnap = hazardSim.flushSnapshot();
      assertFiniteSnapshot(hSnap, 'iceberg-hazard');
      if (hSnap.hazard.map === 'iceberg') {
        for (const tile of hSnap.hazard.tiles) {
          if (tile.state === 'shaking') sawIceShaking = true;
          if (tile.state === 'sinking' || tile.state === 'gone' || tile.sinkY < -0.1) {
            sawIceSinkingOrGone = true;
          }
        }
      }
      if (sawIceShaking && sawIceSinkingOrGone) break;
    }
    hazardSim.dispose();
  }

  if (mapId === 'train' && (!sawTrainSway || !sawTrainTunnel)) {
    const hazardSim = new GameSimulation({
      map: 'train',
      targetScore: 3,
      roster: makeRoster(2, 0),
    });
    for (let t = 0; t < 900; t++) {
      hazardSim.setInput('human_1', makeInput());
      hazardSim.setInput('human_2', makeInput());
      hazardSim.step(PHYSICS.FIXED_DT);
      const hSnap = hazardSim.flushSnapshot();
      assertFiniteSnapshot(hSnap, 'train-hazard');
      if (hSnap.hazard.map === 'train') {
        if (Math.abs(hSnap.hazard.swayX) > 0.005) sawTrainSway = true;
        if (hSnap.hazard.tunnelActive && hSnap.hazard.tunnelX < 28) sawTrainTunnel = true;
      }
      if (sawTrainSway && sawTrainTunnel) break;
    }
    hazardSim.dispose();
  }

  if (mapId === 'volcano' && (!sawVolcanoGeyser || !sawVolcanoLavaRise)) {
    const hazardSim = new GameSimulation({
      map: 'volcano',
      targetScore: 3,
      roster: makeRoster(3, 0),
    });
    for (let t = 0; t < 1200; t++) {
      hazardSim.setInput('human_1', makeInput());
      hazardSim.setInput('human_2', makeInput());
      hazardSim.setInput('human_3', makeInput());
      hazardSim.step(PHYSICS.FIXED_DT);
      const hSnap = hazardSim.flushSnapshot();
      assertFiniteSnapshot(hSnap, 'volcano-hazard');
      if (hSnap.hazard.map === 'volcano') {
        if (hSnap.hazard.lavaLevel > -3.4) sawVolcanoLavaRise = true;
        if (hSnap.hazard.geysers.some((g) => g.state === 'erupting')) sawVolcanoGeyser = true;
      }
      if (sawVolcanoGeyser && sawVolcanoLavaRise) break;
    }
    hazardSim.dispose();
  }

  if (mapId === 'blackhole' && !sawBlackholePull) {
    const hazardSim = new GameSimulation({
      map: 'blackhole',
      targetScore: 3,
      roster: makeRoster(2, 0),
    });
    for (let t = 0; t < 1200; t++) {
      hazardSim.setInput('human_1', makeInput());
      hazardSim.setInput('human_2', makeInput());
      hazardSim.step(PHYSICS.FIXED_DT);
      const hSnap = hazardSim.flushSnapshot();
      assertFiniteSnapshot(hSnap, 'blackhole-hazard');
      if (hSnap.hazard.map === 'blackhole' && hSnap.hazard.phase === 'sucking' && hSnap.hazard.pullStrength > 0.2) {
        sawBlackholePull = true;
        break;
      }
    }
    hazardSim.dispose();
  }

  if (mapId === 'submarine') {
    assert.ok(sawWaterRise, 'submarine: waterLevel should rise');
  } else if (mapId === 'iceberg') {
    assert.ok(sawIceShaking, 'iceberg: outer tiles should shake');
    assert.ok(sawIceSinkingOrGone, 'iceberg: shaking tiles should sink/gone');
  } else if (mapId === 'skywing') {
    assert.ok(sawSkyWindGust, 'skywing: wind gusts should activate');
    assert.ok(sawSkyTilt, 'skywing: plane should tilt during wind gust');
  } else if (mapId === 'train') {
    assert.ok(sawTrainSway, 'train: swayX should oscillate');
    assert.ok(sawTrainTunnel, 'train: tunnel gantry should sweep across train');
  } else if (mapId === 'volcano') {
    assert.ok(sawVolcanoGeyser, 'volcano: geysers should erupt');
    assert.ok(sawVolcanoLavaRise, 'volcano: lavaLevel should rise');
  } else if (mapId === 'hotpot') {
    assert.ok(sawHotpotBoil, 'hotpot: broth sides should boil');
  } else if (mapId === 'pirate') {
    assert.ok(sawPirateWave, 'pirate: waveRoll should oscillate');
  } else if (mapId === 'blackhole') {
    assert.ok(sawBlackholePull, 'blackhole: sucking phase should activate pullStrength > 0');
  } else if (mapId === 'candy_factory') {
    assert.ok(sawCandyBelt, 'candy_factory: beltOffset should scroll continuously');
  } else if (mapId === 'north_pole') {
    assert.ok(sawNorthPoleBelt, 'north_pole: beltOffset should scroll continuously');
  } else if (mapId === 'studio') {
    assert.ok(sawStudioFlash, 'studio: spotlight flash hazard should trigger');
  } else if (mapId === 'gauntlet') {
    assert.ok(sawGauntletActive, 'gauntlet: sweepers and conveyor belt should animate');
  } else if (mapId === 'sky_tower') {
    assert.ok(sawSkyTowerTiles, 'sky_tower: must expose 27 destructible tiles across 3 floors');
  } else if (mapId === 'ice_rink') {
    const lastSnap = sim.getSnapshot();
    assert.equal(lastSnap.hazard.map, 'ice_rink', 'ice_rink: hazard map must be ice_rink');
  } else if (mapId === 'stadium') {
    const lastSnap = sim.getSnapshot();
    assert.equal(lastSnap.hazard.map, 'stadium', 'stadium: hazard map must be stadium');
  }
  if (mapId !== 'stadium' && mapId !== 'ice_rink') {
    assert.ok(sawElimination, `${mapId}: expected at least one elimination`);
  }

  sim.dispose();
  console.log(
    `   ✓ ${mapId}: zero NaNs, weapons spawned, events=${[...eventsSeen].join(',')}, hazards verified.`
  );
}

function verifyBotDifficultiesAndModes(): void {
  console.log('2b) Testing bot difficulties (easy/medium/hard/insane), normalizeBotDifficulty, weapons mode, and duel 1v1 mode...');

  assert.equal(normalizeBotDifficulty('chill'), 'easy');
  assert.equal(normalizeBotDifficulty('normal'), 'medium');
  assert.equal(normalizeBotDifficulty('chaos'), 'insane');
  assert.equal(normalizeBotDifficulty('easy'), 'easy');
  assert.equal(normalizeBotDifficulty('medium'), 'medium');
  assert.equal(normalizeBotDifficulty('hard'), 'hard');
  assert.equal(normalizeBotDifficulty('insane'), 'insane');
  assert.equal(normalizeBotDifficulty('unknown'), 'medium');
  assert.equal(normalizeBotDifficulty(undefined), 'medium');

  // Verify easy / medium / hard / insane + setBotDifficulty live switch + bot personalities
  for (const difficulty of ['easy', 'medium', 'hard', 'insane'] as const) {
    const sim = new GameSimulation({
      map: 'submarine',
      targetScore: 3,
      botDifficulty: difficulty,
      soloMode: 'classic',
      roster: makeRoster(1, 3),
    });
    for (let tick = 0; tick < 360; tick++) {
      sim.setInput('human_1', makeInput({ moveX: Math.cos(tick * 0.05), moveZ: Math.sin(tick * 0.05) }));
      sim.step(PHYSICS.FIXED_DT);
      const snap = sim.flushSnapshot();
      assertFiniteSnapshot(snap, `difficulty-${difficulty}@${tick}`);
      if (tick === 0) {
        const bots = snap.fighters.filter((f) => f.isBot);
        assert.equal(bots.length, 3);
        for (const b of bots) {
          assert.ok(b.personality, `Bot ${b.id} must have a personality`);
        }
      }
      if (tick === 180) {
        sim.setBotDifficulty('insane');
      }
    }
    sim.dispose();
  }

  // Verify easy bots swing noticeably fewer times than insane bots over 18s
  const countBotSwings = (difficulty: 'easy' | 'insane'): number => {
    const sim = new GameSimulation({
      map: 'stadium',
      targetScore: 5,
      botDifficulty: difficulty,
      customRules: { weaponRate: 'off', enableChaos: false, enablePoisonFog: false },
      roster: makeRoster(0, 4),
    });
    let swings = 0;
    const prevActions = new Map<string, string>();
    for (let t = 0; t < 1080; t++) {
      sim.step(PHYSICS.FIXED_DT);
      const snap = sim.flushSnapshot();
      for (const f of snap.fighters) {
        const prev = prevActions.get(f.id);
        if (
          (f.action === 'punch' || f.action === 'headbutt' || f.action === 'dropkick') &&
          f.action !== prev
        ) {
          swings++;
        }
        prevActions.set(f.id, f.action);
      }
    }
    sim.dispose();
    return swings;
  };
  const easySwings = countBotSwings('easy');
  const insaneSwings = countBotSwings('insane');
  assert.ok(
    easySwings < insaneSwings * 0.75,
    `Expected easy bots (${easySwings} swings) to swing noticeably fewer times than insane bots (${insaneSwings} swings)`,
  );

  // Verify 'weapons' soloMode spawns faster & exceeds classic 4-weapon cap (up to 7 unheld)
  const weaponsSim = new GameSimulation({
    map: 'submarine',
    targetScore: 3,
    soloMode: 'weapons',
    botDifficulty: 'medium',
    roster: makeRoster(2, 0),
  });
  let maxUnheld = 0;
  let weaponDrops = 0;
  for (let tick = 0; tick < 1500; tick++) {
    weaponsSim.setInput('human_1', makeInput());
    weaponsSim.setInput('human_2', makeInput());
    weaponsSim.step(PHYSICS.FIXED_DT);
    const snap = weaponsSim.flushSnapshot();
    assertFiniteSnapshot(snap, `weapons-mode@${tick}`);
    for (const ev of snap.events) {
      if (ev.type === 'weaponDrop') weaponDrops++;
    }
    const unheld = snap.weapons.filter((w) => !w.holderId).length;
    if (unheld > maxUnheld) maxUnheld = unheld;
    if (maxUnheld >= 5 && weaponDrops >= 5) break;
  }
  weaponsSim.dispose();
  assert.ok(maxUnheld >= 5, `Expected weapons mode to allow >4 unheld weapons (got max ${maxUnheld})`);
  assert.ok(weaponDrops >= 5, `Expected accelerated weapon drops in weapons mode (got ${weaponDrops})`);

  // Verify 'duel' 1v1 mode with Boss bot
  const duelSim = new GameSimulation({
    map: 'iceberg',
    targetScore: 2,
    soloMode: 'duel',
    botDifficulty: 'insane',
    roster: [
      { id: 'human_1', name: 'Hero', animal: 'corgi', isBot: false, color: '#ff595e', accessory: 'goggles' },
      {
        id: 'boss_1',
        name: 'Boss Cá Sấu',
        animal: 'croc',
        isBot: true,
        color: '#ffca3a',
        accessory: 'cape',
        personality: 'brawler',
      },
    ],
  });
  for (let tick = 0; tick < 360; tick++) {
    duelSim.setInput('human_1', makeInput({ punch: tick % 30 === 5 }));
    duelSim.step(PHYSICS.FIXED_DT);
    const snap = duelSim.flushSnapshot();
    assertFiniteSnapshot(snap, `duel-mode@${tick}`);
    assert.equal(snap.fighters.length, 2, 'Duel mode should have exactly 2 fighters');
  }
  duelSim.dispose();
  // Verify all AnimalIds instantiate and simulate cleanly
  for (let batch = 0; batch * 6 < ANIMAL_IDS.length; batch++) {
    const batchAnimals = ANIMAL_IDS.slice(batch * 6, batch * 6 + 6);
    const roster = batchAnimals.map((animal, idx) => ({
      id: `a_${animal}`,
      name: animal,
      animal,
      isBot: idx > 0,
      color: '#ff595e',
    }));
    if (roster.length < 2) {
      roster.push({ id: 'a_pad', name: 'pad', animal: 'corgi', isBot: true, color: '#1982c4' });
    }
    const batchSim = new GameSimulation({
      map: batch % 2 === 0 ? 'train' : 'volcano',
      targetScore: 3,
      roster,
    });
    for (let t = 0; t < 60; t++) {
      batchSim.step(PHYSICS.FIXED_DT);
      assertFiniteSnapshot(batchSim.flushSnapshot(), `animals-batch-${batch}@${t}`);
    }
    batchSim.dispose();
  }

  console.log(
    `   ✓ easy/medium/hard/insane difficulties (swings easy=${easySwings} < insane=${insaneSwings}), normalizeBotDifficulty, setBotDifficulty(), weapons mode (maxUnheld=${maxUnheld}), duel 1v1, and all ${ANIMAL_IDS.length} animals verified.`
  );
}

function verifyNewModesAndMechanics(): void {
  console.log('2c) Testing soccer/stadium, teams, koth, 4 new weapons, ledge_grab, and spectator tomato...');

  // 1) Soccer mode on stadium: ball physics + goal scoring + slowMo + goalFlash
  const soccerSim = new GameSimulation({
    map: 'random',
    gameMode: 'soccer',
    targetScore: 2,
    roster: [
      { id: 'red_1', name: 'RedStriker', animal: 'corgi', isBot: false, color: '#ff595e', team: 'red' },
      { id: 'blue_1', name: 'BlueKeeper', animal: 'croc', isBot: false, color: '#1982c4', team: 'blue' },
    ],
  });
  let sawBallMove = false;
  let sawGoalEvent = false;
  let sawSlowMo = false;

  for (let tick = 0; tick < 1500; tick++) {
    const snapBefore = soccerSim.getSnapshot();
    assert.equal(snapBefore.map, 'stadium', 'Soccer mode must force stadium map');
    const ball = snapBefore.ball;
    assert.ok(ball, 'Soccer snapshot must include ball');
    const p1 = snapBefore.fighters.find((f) => f.id === 'red_1')!;
    const p2 = snapBefore.fighters.find((f) => f.id === 'blue_1')!;

    // Approach behind the ball along the shot line toward East goal (13.2, 0) so Red drives it on target
    const toGoalX = 13.2 - ball.x;
    const toGoalZ = 0 - ball.z;
    const toGoalLen = Math.hypot(toGoalX, toGoalZ) || 1;
    const dirGoalX = toGoalX / toGoalLen;
    const dirGoalZ = toGoalZ / toGoalLen;
    const approachX = ball.x - dirGoalX * 1.15;
    const approachZ = ball.z - dirGoalZ * 1.15;
    const dx = approachX - p1.x;
    const dz = approachZ - p1.z;
    const d = Math.hypot(dx, dz);
    const toBallX = ball.x - p1.x;
    const toBallZ = ball.z - p1.z;
    const toBallLen = Math.hypot(toBallX, toBallZ) || 1;
    const dotGoal = (toBallX / toBallLen) * dirGoalX + (toBallZ / toBallLen) * dirGoalZ;
    const aligned = p1.x < ball.x && dotGoal > 0.85 && Math.hypot(toBallX, toBallZ) < 2.25;
    const driveX = aligned ? dirGoalX * 2.0 : dx;
    const driveZ = aligned ? dirGoalZ * 2.0 : dz;
    const driveLen = Math.hypot(driveX, driveZ) || 1;
    const closeToBall = aligned;

    soccerSim.setInput(
      'red_1',
      makeInput({
        moveX: driveX / driveLen,
        moveZ: driveZ / driveLen,
        sprint: d > 1.2,
        punch: closeToBall && tick % 18 === 2,
      }),
    );
    // Keep blue_1 parked out near north sideline so center path to goal stays open
    const kDx = 3.2 - p2.x;
    const kDz = 5.8 - p2.z;
    const kDist = Math.hypot(kDx, kDz) || 1;
    soccerSim.setInput(
      'blue_1',
      makeInput({ moveX: kDist > 0.5 ? kDx / kDist : 0, moveZ: kDist > 0.5 ? kDz / kDist : 0 }),
    );

    soccerSim.step(PHYSICS.FIXED_DT);
    const snap = soccerSim.flushSnapshot();
    assertFiniteSnapshot(snap, `soccer@${tick}`);

    if (snap.ball && (Math.abs(snap.ball.vx) > 0.5 || Math.abs(snap.ball.x) > 0.5)) {
      sawBallMove = true;
    }
    if ((snap.slowMoTimer ?? 0) > 0.1) sawSlowMo = true;
    if (snap.events.some((e) => e.type === 'goal')) {
      sawGoalEvent = true;
      assert.ok((snap.teamScores?.red ?? 0) >= 1, 'Expected Red team score >= 1 after East goal');
      assert.equal(snap.hazard.map, 'stadium');
      if (snap.hazard.map === 'stadium') {
        assert.equal(snap.hazard.lastGoalTeam, 'red');
        assert.ok(snap.hazard.goalFlashTimer > 0);
      }
      break;
    }
  }
  soccerSim.dispose();
  assert.ok(sawBallMove, 'Soccer ball must roll/bounce when kicked');
  assert.ok(sawGoalEvent, 'Soccer goal event must trigger when ball enters East goal');
  assert.ok(sawSlowMo, 'Goal should trigger slowMoTimer');

  // 2) Teams mode: zero friendly-fire damage or grab between teammates
  const teamSim = new GameSimulation({
    map: 'submarine',
    gameMode: 'teams',
    targetScore: 3,
    roster: [
      { id: 'r1', name: 'Red1', animal: 'corgi', isBot: false, color: '#ff595e', team: 'red' },
      { id: 'r2', name: 'Red2', animal: 'otter', isBot: false, color: '#ffca3a', team: 'red' },
      { id: 'b1', name: 'Blue1', animal: 'croc', isBot: false, color: '#1982c4', team: 'blue' },
    ],
  });
  for (let tick = 0; tick < 240; tick++) {
    const snap = teamSim.getSnapshot();
    const r1 = snap.fighters.find((f) => f.id === 'r1')!;
    const r2 = snap.fighters.find((f) => f.id === 'r2')!;
    const dx = r2.x - r1.x;
    const dz = r2.z - r1.z;
    const dist = Math.hypot(dx, dz) || 1;
    teamSim.setInput(
      'r1',
      makeInput({
        moveX: dist > 1.0 ? dx / dist : dx / dist,
        moveZ: dist > 1.0 ? dz / dist : dz / dist,
        punch: tick % 24 === 5,
        headbutt: tick === 120,
        grab: tick > 150 && tick < 180,
      }),
    );
    teamSim.setInput('r2', makeInput());
    teamSim.setInput('b1', makeInput());
    teamSim.step(PHYSICS.FIXED_DT);
    const out = teamSim.flushSnapshot();
    assertFiniteSnapshot(out, `teams-ff@${tick}`);
    const r2Out = out.fighters.find((f) => f.id === 'r2')!;
    assert.equal(r2Out.hp, 100, 'Teammate must take zero friendly-fire damage');
    assert.equal(r2Out.grabbedById, null, 'Teammate must not be grabbable by teammate');
  }
  teamSim.dispose();

  // 3) KOTH mode: zone capture progress > 0 when occupying center
  const kothSim = new GameSimulation({
    map: 'iceberg',
    gameMode: 'koth',
    targetScore: 2,
    roster: makeRoster(2, 0),
  });
  let maxKothProgress = 0;
  for (let tick = 0; tick < 240; tick++) {
    const snapBefore = kothSim.getSnapshot();
    const p1 = snapBefore.fighters.find((f) => f.id === 'human_1')!;
    const p2 = snapBefore.fighters.find((f) => f.id === 'human_2')!;
    const dx = 0 - p1.x;
    const dz = 0 - p1.z;
    const dist = Math.hypot(dx, dz) || 1;
    kothSim.setInput(
      'human_1',
      makeInput({ moveX: dist > 0.35 ? dx / dist : 0, moveZ: dist > 0.35 ? dz / dist : 0, sprint: dist > 1 }),
    );
    // Move p2 outward toward East tile edge so center stays uncontested
    const d2x = 6.5 - p2.x;
    const d2z = 0 - p2.z;
    const d2 = Math.hypot(d2x, d2z) || 1;
    kothSim.setInput('human_2', makeInput({ moveX: d2 > 0.5 ? d2x / d2 : 0, moveZ: 0 }));
    kothSim.step(PHYSICS.FIXED_DT);
    const snap = kothSim.flushSnapshot();
    assertFiniteSnapshot(snap, `koth@${tick}`);
    assert.ok(snap.koth, 'KOTH snapshot must include koth state');
    maxKothProgress = Math.max(maxKothProgress, snap.koth.progressByKey['human_1'] ?? 0);
  }
  kothSim.dispose();
  assert.ok(maxKothProgress > 15, `Expected KOTH capture progress > 15%, got ${maxKothProgress}`);

  // 4) All 4 new weapons ('freeze', 'taser', 'plunger', 'banana') spawn & activate
  const origRandom = Math.random;
  try {
    const targetWeapons = ['freeze', 'taser', 'plunger', 'banana'] as const;
    for (const wType of targetWeapons) {
      const idx = WEAPON_TYPES.indexOf(wType);
      assert.ok(idx >= 0, `Missing ${wType} in WEAPON_TYPES`);
      const fixedR = (idx + 0.35) / WEAPON_TYPES.length;
      Math.random = () => fixedR;

      const wSim = new GameSimulation({
        map: 'stadium',
        soloMode: 'weapons',
        targetScore: 3,
        roster: makeRoster(2, 0),
      });

      const seenEvents = new Set<GameEventType>();
      let armedTrap = false;
      let triggeredEffect = false;

      for (let tick = 0; tick < 600; tick++) {
        const snap = wSim.getSnapshot();
        const p1 = snap.fighters.find((f) => f.id === 'human_1')!;
        const p2 = snap.fighters.find((f) => f.id === 'human_2')!;
        const dropped = snap.weapons.find((w) => w.type === wType && !w.holderId && !w.dropping);
        const trap = snap.projectiles?.find((p) => p.kind === 'banana_trap');

        let in1 = makeInput();
        let in2 = makeInput();

        // Keep p2 near (2.2, 0) unless walking onto an armed banana trap
        if (wType === 'banana' && trap && trap.armed) {
          armedTrap = true;
          const tdx = trap.x - p2.x;
          const tdz = trap.z - p2.z;
          const td = Math.hypot(tdx, tdz) || 1;
          in2 = makeInput({ moveX: tdx / td, moveZ: tdz / td });
        } else {
          const bdx = 2.0 - p2.x;
          const bdz = 0 - p2.z;
          const bd = Math.hypot(bdx, bdz);
          if (bd > 0.3) in2 = makeInput({ moveX: bdx / bd, moveZ: bdz / bd });
        }

        if (!p1.weaponId && dropped) {
          const wdx = dropped.x - p1.x;
          const wdz = dropped.z - p1.z;
          const wd = Math.hypot(wdx, wdz);
          in1 = makeInput({
            moveX: wd > 0.2 ? wdx / wd : 0,
            moveZ: wd > 0.2 ? wdz / wd : 0,
            sprint: wd > 1.4,
            grab: wd < 1.8 && tick % 2 === 0,
          });
        } else if (wType === 'banana' && trap) {
          in1 = makeInput();
        } else if (p1.weaponType === wType) {
          const edx = p2.x - p1.x;
          const edz = p2.z - p1.z;
          const ed = Math.hypot(edx, edz) || 1;
          const moveCloser =
            wType === 'taser' ? ed > 1.8 : wType === 'banana' ? ed > 2.1 : ed > 4.2;
          const aimed = Math.sin(p1.facing) * (edx / ed) + Math.cos(p1.facing) * (edz / ed) > 0.8;
          in1 = makeInput({
            moveX: moveCloser ? edx / ed : (edx / ed) * 0.2,
            moveZ: moveCloser ? edz / ed : (edz / ed) * 0.2,
            sprint: moveCloser && ed > 2.5,
            punch: aimed && tick % 15 === 3,
          });
        }

        wSim.setInput('human_1', in1);
        wSim.setInput('human_2', in2);
        wSim.step(PHYSICS.FIXED_DT);
        const out = wSim.flushSnapshot();
        assertFiniteSnapshot(out, `weapon-${wType}@${tick}`);
        for (const ev of out.events) seenEvents.add(ev.type);

        const p2Out = out.fighters.find((f) => f.id === 'human_2')!;
        if (wType === 'freeze' && seenEvents.has('freeze') && (p2Out.frozenTimer ?? 0) > 0) {
          triggeredEffect = true;
          break;
        }
        if (wType === 'taser' && seenEvents.has('shock') && (p2Out.shockedTimer ?? 0) > 0) {
          triggeredEffect = true;
          break;
        }
        if (wType === 'plunger' && seenEvents.has('plunger')) {
          triggeredEffect = true;
          break;
        }
        if (wType === 'banana' && seenEvents.has('slip')) {
          triggeredEffect = true;
          break;
        }
      }
      wSim.dispose();
      assert.ok(
        triggeredEffect,
        `Weapon "${wType}" should spawn & trigger effect (events=${[...seenEvents].join(',')}, armedTrap=${armedTrap})`,
      );
    }
  } finally {
    Math.random = origRandom;
  }

  // 5) Ledge Grab + Climb AND Spectator Tomato Throw
  const ledgeSim = new GameSimulation({
    map: 'submarine',
    targetScore: 3,
    roster: makeRoster(2, 0),
  });
  let sawLedgeGrab = false;
  let sawLedgeEvent = false;
  let ledgeClimbed = false;

  for (let tick = 0; tick < 360; tick++) {
    const snap = ledgeSim.getSnapshot();
    const p1 = snap.fighters.find((f) => f.id === 'human_1')!;
    let in1 = makeInput();
    if (!ledgeClimbed) {
      if (p1.action === 'ledge_grab' || p1.ledgeGrabbing) {
        sawLedgeGrab = true;
        in1 = makeInput({ grab: true, jump: true });
      } else if (!p1.grounded && p1.y <= 0.45 && p1.y >= -1.25) {
        in1 = makeInput({ moveX: 0, moveZ: -0.4, grab: true });
      } else {
        // Walk gently off the +Z edge of submarine deck (z=4.3)
        in1 = makeInput({ moveX: 0, moveZ: 0.48, grab: p1.z > 3.6 });
      }
    }
    ledgeSim.setInput('human_1', in1);
    ledgeSim.setInput('human_2', makeInput({ moveX: 0, moveZ: 0 }));
    ledgeSim.step(PHYSICS.FIXED_DT);
    const out = ledgeSim.flushSnapshot();
    assertFiniteSnapshot(out, `ledge@${tick}`);
    if (out.events.some((e) => e.type === 'ledge')) {
      sawLedgeEvent = true;
      ledgeClimbed = true;
      break;
    }
  }
  ledgeSim.dispose();
  assert.ok(sawLedgeGrab, 'Expected fighter to enter ledge_grab state when grabbing near edge');
  assert.ok(sawLedgeEvent, 'Expected ledge climb event after jumping from ledge_grab');

  // Spectator tomato throw
  const specSim = new GameSimulation({
    map: 'iceberg',
    targetScore: 3,
    roster: makeRoster(3, 0),
  });
  let threwTomato = false;
  let sawTomatoImpact = false;
  for (let tick = 0; tick < 450; tick++) {
    const snap = specSim.getSnapshot();
    const p1 = snap.fighters.find((f) => f.id === 'human_1')!;
    const p2 = snap.fighters.find((f) => f.id === 'human_2')!;
    const p3 = snap.fighters.find((f) => f.id === 'human_3')!;

    if (p1.alive) {
      // Run p1 straight off edge
      specSim.setInput('human_1', makeInput({ moveX: 0, moveZ: 1, sprint: true }));
    } else {
      specSim.setInput('human_1', makeInput({ punch: tick % 5 === 0 }));
      threwTomato = true;
    }
    // Keep p2 and p3 near center
    specSim.setInput('human_2', makeInput({ moveX: -p2.x * 0.2, moveZ: -p2.z * 0.2 }));
    specSim.setInput('human_3', makeInput({ moveX: -p3.x * 0.2, moveZ: -p3.z * 0.2 }));
    specSim.step(PHYSICS.FIXED_DT);
    const out = specSim.flushSnapshot();
    assertFiniteSnapshot(out, `spectator@${tick}`);
    if (out.events.some((e) => e.type === 'spectatorThrow')) {
      sawTomatoImpact = true;
      break;
    }
  }
  specSim.dispose();
  assert.ok(threwTomato && sawTomatoImpact, 'Expected eliminated human to throw tomato and emit spectatorThrow');

  console.log(
    '   ✓ soccer/stadium goal, teams zero-friendly-fire, koth capture, 4 new weapons, ledge_grab, and spectatorThrow verified.',
  );
}

function verifyWave1BProCombatPropsCratesCup(): void {
  console.log('2d) Testing Pro Combat (dodge/charge/parry/clash/combo), Crates, MapProps, Mutators, party_cup, and PhotoBooth...');

  // 1) Pro Combat: dodge, hold-to-charge smash, perfect parry, clash, comboCount
  const proSim = new GameSimulation({
    map: 'stadium',
    targetScore: 5,
    roster: [
      { id: 'p1', name: 'P1', animal: 'corgi', skin: 'golden', isBot: false, color: '#ff595e' },
      { id: 'p2', name: 'P2', animal: 'otter', skin: 'sakura', isBot: false, color: '#ffca3a' },
      { id: 'p3', name: 'P3', animal: 'dino', skin: 'obsidian', isBot: false, color: '#8ac926' },
    ],
  });

  const proEvents = new Set<GameEventType>();
  let sawDodge = false;
  let sawCharging = false;
  let sawParry = false;
  let sawClash = false;
  let sawCombo = false;

  // Step 1a: Walk p1 -> (-0.8, 0) & p2 -> (0.5, 0), test dodge roll
  for (let t = 0; t < 180; t++) {
    const s = proSim.getSnapshot();
    const f1 = s.fighters.find((f) => f.id === 'p1')!;
    const f2 = s.fighters.find((f) => f.id === 'p2')!;
    const f3 = s.fighters.find((f) => f.id === 'p3')!;
    assert.equal(f1.skin, 'golden');
    assert.equal(f2.skin, 'sakura');
    assert.equal(f3.skin, 'obsidian');

    proSim.setInput('p1', makeInput({
      moveX: f1.x < -0.8 ? 1 : 0,
      moveZ: -f1.z * 0.5,
      dodge: t === 10,
    }));
    proSim.setInput('p2', makeInput({
      moveX: f2.x > 0.5 ? -1 : 0,
      moveZ: -f2.z * 0.5,
    }));
    proSim.setInput('p3', makeInput({ moveX: -0.5, moveZ: 1 }));
    proSim.step(PHYSICS.FIXED_DT);
    const out = proSim.flushSnapshot();
    assertFiniteSnapshot(out, `pro-prep@${t}`);
    for (const ev of out.events) proEvents.add(ev.type);
    const f1Out = out.fighters.find((f) => f.id === 'p1')!;
    if (f1Out.action === 'dodge' || (f1Out.dodgeTimer ?? 0) > 0) sawDodge = true;
  }
  assert.ok(sawDodge && proEvents.has('dodge'), 'Expected dodge roll action and dodge event');

  // Step 1b: Hold-to-Charge Heavy Smash on p2 -> check action='charge', chargeRatio > 0, release -> 'chargeHit' & comboCount >= 1
  for (let t = 0; t < 95; t++) {
    const s = proSim.getSnapshot();
    const f1 = s.fighters.find((f) => f.id === 'p1')!;
    const f2 = s.fighters.find((f) => f.id === 'p2')!;
    const dx = f2.x - f1.x;
    const dz = f2.z - f1.z;
    const d = Math.hypot(dx, dz) || 1;
    const chargingWindow = t >= 15 && t < 58; // ~0.72s hold
    proSim.setInput('p1', makeInput({
      moveX: t < 15 || chargingWindow ? (dx / d) * 0.5 : 0,
      moveZ: t < 15 || chargingWindow ? (dz / d) * 0.5 : 0,
      punch: chargingWindow,
    }));
    proSim.setInput('p2', makeInput());
    proSim.step(PHYSICS.FIXED_DT);
    const out = proSim.flushSnapshot();
    assertFiniteSnapshot(out, `pro-charge@${t}`);
    for (const ev of out.events) proEvents.add(ev.type);
    const f1Out = out.fighters.find((f) => f.id === 'p1')!;
    if (f1Out.action === 'charge' && (f1Out.chargeRatio ?? 0) > 0.25) sawCharging = true;
    if ((f1Out.comboCount ?? 0) >= 1) sawCombo = true;
  }
  assert.ok(sawCharging, 'Expected fighter to enter charge action with chargeRatio > 0.25');
  assert.ok(proEvents.has('chargeHit'), 'Expected releasing charged smash to emit chargeHit');
  assert.ok(sawCombo, 'Expected comboCount >= 1 after landing hits');

  // Step 1c: Bubble Guard & Perfect Parry (bring p1 and p2 close, p2 raises guard just before p1 punches)
  for (let t = 0; t < 120; t++) {
    const s = proSim.getSnapshot();
    const f1 = s.fighters.find((f) => f.id === 'p1')!;
    const f2 = s.fighters.find((f) => f.id === 'p2')!;
    const dx = f2.x - f1.x;
    const dz = f2.z - f1.z;
    const d = Math.hypot(dx, dz) || 1;
    // Walk together for 50 ticks, then p2 taps guard at tick 60 while p1 punches at tick 61/62
    const walk = t < 55;
    proSim.setInput('p1', makeInput({
      moveX: walk ? dx / d : dx / d * 0.3,
      moveZ: walk ? dz / d : dz / d * 0.3,
      punch: t === 61,
    }));
    proSim.setInput('p2', makeInput({
      moveX: walk ? -dx / d : -dx / d * 0.3,
      moveZ: walk ? -dz / d : -dz / d * 0.3,
      guard: t >= 58 && t <= 72,
    }));
    proSim.step(PHYSICS.FIXED_DT);
    const out = proSim.flushSnapshot();
    assertFiniteSnapshot(out, `pro-parry@${t}`);
    for (const ev of out.events) {
      proEvents.add(ev.type);
      if (ev.type === 'parry') sawParry = true;
    }
    if (sawParry) break;
  }
  assert.ok(sawParry, 'Expected guard rising edge (<0.18s) to Perfect Parry incoming punch');

  // Step 1d: Attack Clash (wait for stagger/guard clear, walk into melee range & punch simultaneously)
  let clashStartTick = -1;
  for (let t = 0; t < 240; t++) {
    const s = proSim.getSnapshot();
    const f1 = s.fighters.find((f) => f.id === 'p1')!;
    const f2 = s.fighters.find((f) => f.id === 'p2')!;
    const dx = f2.x - f1.x;
    const dz = f2.z - f1.z;
    const d = Math.hypot(dx, dz) || 1;
    const ready =
      d <= 1.45 &&
      f1.statusEffect !== 'shocked' &&
      f2.statusEffect !== 'shocked' &&
      f1.action !== 'ko' &&
      f2.action !== 'ko' &&
      f1.action !== 'guard' &&
      f2.action !== 'guard';
    if (clashStartTick === -1 && ready) {
      clashStartTick = t;
    } else if (clashStartTick !== -1 && t > clashStartTick + 32) {
      clashStartTick = -1;
    }
    const pressNow = clashStartTick !== -1 && t === clashStartTick;
    proSim.setInput('p1', makeInput({
      moveX: (dx / d) * (d > 0.9 ? 1 : 0.35),
      moveZ: (dz / d) * (d > 0.9 ? 1 : 0.35),
      punch: pressNow,
    }));
    proSim.setInput('p2', makeInput({
      moveX: (-dx / d) * (d > 0.9 ? 1 : 0.35),
      moveZ: (-dz / d) * (d > 0.9 ? 1 : 0.35),
      punch: pressNow,
    }));
    proSim.step(PHYSICS.FIXED_DT);
    const out = proSim.flushSnapshot();
    assertFiniteSnapshot(out, `pro-clash@${t}`);
    if (out.events.some((e) => e.type === 'clash')) {
      sawClash = true;
      break;
    }
  }
  assert.ok(sawClash, 'Expected simultaneous mutual punches to emit clash event');

  // Step 1e: Wait for crate spawn + mutator activation + break a crate on stadium
  let sawCrate = false;
  let sawCrateBreak = false;
  let sawMutator = false;
  for (let t = 0; t < 1100; t++) {
    const s = proSim.getSnapshot();
    const f1 = s.fighters.find((f) => f.id === 'p1')!;
    if (s.crates && s.crates.length > 0) {
      sawCrate = true;
      const c = s.crates[0];
      const dx = c.x - f1.x;
      const dz = c.z - f1.z;
      const d = Math.hypot(dx, dz) || 1;
      proSim.setInput('p1', makeInput({
        moveX: d > 0.4 ? dx / d : 0,
        moveZ: d > 0.4 ? dz / d : 0,
        punch: d < 1.9 && t % 22 === 1,
      }));
    } else {
      proSim.setInput('p1', makeInput());
    }
    proSim.setInput('p2', makeInput());
    proSim.setInput('p3', makeInput());
    proSim.step(PHYSICS.FIXED_DT);
    const out = proSim.flushSnapshot();
    assertFiniteSnapshot(out, `crates-mutator@${t}`);
    if (out.events.some((e) => e.type === 'crateBreak')) sawCrateBreak = true;
    if (out.activeMutator) sawMutator = true;
    if (sawCrate && sawCrateBreak && sawMutator) break;
  }
  proSim.dispose();
  assert.ok(sawCrate && sawCrateBreak, 'Expected crate to spawn and break with crateBreak event');
  assert.ok(sawMutator, 'Expected Chaos Mutator to activate automatically');

  // 2) Interactive Map Props: submarine jump_pad, hotpot hazard_button, pirate cannon
  const padSim = new GameSimulation({ map: 'submarine', targetScore: 3, roster: makeRoster(2, 0) });
  let sawJumpPad = false;
  for (let t = 0; t < 150; t++) {
    const s = padSim.getSnapshot();
    const f1 = s.fighters.find((f) => f.id === 'human_1')!;
    const pad = s.mapProps?.find((p) => p.kind === 'jump_pad' && p.x < 0)!;
    assert.ok(pad, 'Submarine must expose left jump_pad in mapProps');
    const dx = pad.x - f1.x;
    const dz = pad.z - f1.z;
    const d = Math.hypot(dx, dz) || 1;
    padSim.setInput('human_1', makeInput({ moveX: dx / d, moveZ: dz / d }));
    padSim.step(PHYSICS.FIXED_DT);
    const out = padSim.flushSnapshot();
    if (out.events.some((e) => e.type === 'jumpPad')) {
      sawJumpPad = true;
      break;
    }
  }
  padSim.dispose();
  assert.ok(sawJumpPad, 'Expected walking onto submarine jump_pad to emit jumpPad event');

  const btnSim = new GameSimulation({ map: 'hotpot', targetScore: 3, roster: makeRoster(2, 0) });
  let sawButtonSurge = false;
  for (let t = 0; t < 280; t++) {
    const s = btnSim.getSnapshot();
    const f1 = s.fighters.find((f) => f.id === 'human_1')!;
    const btn = s.mapProps?.find((p) => p.kind === 'hazard_button')!;
    assert.ok(btn, 'Hotpot must expose hazard_button in mapProps');
    // Spawn[0] is on the NW tofu island (-4.6, -2.2); cross the chopstick bridge (z = -3.6) onto the center divider first
    const navX = f1.x < -0.6 ? 0 : btn.x;
    const navZ = f1.x < -0.6 ? -3.6 : btn.z;
    const dx = navX - f1.x;
    const dz = navZ - f1.z;
    const dNav = Math.hypot(dx, dz) || 1;
    const dBtn = Math.hypot(btn.x - f1.x, btn.z - f1.z);
    btnSim.setInput('human_1', makeInput({
      moveX: dBtn > 0.35 ? dx / dNav : 0,
      moveZ: dBtn > 0.35 ? dz / dNav : 0,
      grab: dBtn < 1.5 && t % 2 === 0,
    }));
    btnSim.step(PHYSICS.FIXED_DT);
    const out = btnSim.flushSnapshot();
    if (
      out.events.some((e) => e.type === 'chaosEvent') &&
      out.hazard.map === 'hotpot' &&
      out.hazard.boilSide === 'both'
    ) {
      sawButtonSurge = true;
      break;
    }
  }
  btnSim.dispose();
  assert.ok(sawButtonSurge, 'Expected pressing hotpot hazard_button to trigger both-sides boil');

  const canSim = new GameSimulation({ map: 'pirate', targetScore: 3, roster: makeRoster(2, 0) });
  let sawCannonFire = false;
  for (let t = 0; t < 160; t++) {
    const s = canSim.getSnapshot();
    const f1 = s.fighters.find((f) => f.id === 'human_1')!;
    const cannon = s.mapProps?.find((p) => p.kind === 'cannon' && p.x < 0)!;
    assert.ok(cannon, 'Pirate must expose West cannon in mapProps');
    const dx = cannon.x - f1.x;
    const dz = cannon.z - f1.z;
    const d = Math.hypot(dx, dz) || 1;
    canSim.setInput('human_1', makeInput({
      moveX: d > 0.35 ? dx / d : 0,
      moveZ: d > 0.35 ? dz / d : 0,
      grab: d < 1.55 && t % 2 === 0,
    }));
    canSim.step(PHYSICS.FIXED_DT);
    const out = canSim.flushSnapshot();
    if (
      out.events.some((e) => e.type === 'cannon') &&
      out.projectiles?.some((p) => p.kind === 'cannonball')
    ) {
      sawCannonFire = true;
      break;
    }
  }
  canSim.dispose();
  assert.ok(sawCannonFire, 'Expected firing pirate cannon to emit cannon event and cannonball projectile');

  // 3) party_cup mode rotation + match_end Podium Photo Booth (podiumBrawlTimer -> photoSnap)
  const cupSim = new GameSimulation({
    map: 'submarine',
    gameMode: 'party_cup',
    targetScore: 2,
    roster: makeRoster(2, 0),
  });
  const r1Snap = cupSim.getSnapshot();
  assert.equal(r1Snap.gameMode, 'party_cup');
  assert.equal(r1Snap.cupRoundMode, 'brawl');
  cupSim.startNextRound();
  const r2Snap = cupSim.getSnapshot();
  assert.equal(r2Snap.cupRoundMode, 'koth');
  assert.ok(r2Snap.koth, 'Party cup round 2 (koth) must initialize KOTH zone');

  // Force match_end from 2 round wins and verify podiumBrawlTimer -> photoSnap
  cupSim.resetMatch();
  let sawPhotoSnap = false;
  for (let roundPlay = 0; roundPlay < 2; roundPlay++) {
    for (let t = 0; t < 600; t++) {
      const snap = cupSim.getSnapshot();
      const f2 = snap.fighters.find((f) => f.id === 'human_2');
      const dirZ = f2 && f2.z < 0 ? -1 : 1;
      cupSim.setInput('human_1', makeInput());
      cupSim.setInput('human_2', makeInput({ moveX: 0, moveZ: dirZ, sprint: true }));
      cupSim.step(PHYSICS.FIXED_DT);
      const out = cupSim.flushSnapshot();
      if (out.phase === 'round_end') {
        // Fast-forward round_end
        for (let w = 0; w < 260; w++) {
          cupSim.step(PHYSICS.FIXED_DT);
          if (cupSim.getPhase() !== 'round_end') break;
        }
        break;
      }
      if (out.phase === 'match_end') break;
    }
  }
  assert.equal(cupSim.getPhase(), 'match_end', 'Expected party_cup match to reach match_end');
  for (let t = 0; t < 340; t++) {
    cupSim.step(PHYSICS.FIXED_DT);
    const out = cupSim.flushSnapshot();
    if (out.events.some((e) => e.type === 'photoSnap') && out.photoSnapped === true) {
      sawPhotoSnap = true;
      break;
    }
  }
  cupSim.dispose();
  assert.ok(sawPhotoSnap, 'Expected podiumBrawlTimer countdown in match_end to trigger photoSnap');

  console.log(
    '   ✓ Pro Combat (dodge/chargeHit/parry/clash/combo), crates, props (jump_pad/button/cannon), mutator, party_cup, and photoSnap verified.',
  );
}

function verifyWave2BFidelity(): void {
  console.log('2e) Testing Wave 2B (4 weapons, disarm, exhaustion, swim+chill, poison fog, blackhole anchor, candy_heist, hockey, spectator & mapVote)...');

  // 1) 4 New Weapons ('nunchucks' selfBonk, 'shovel' scoop, 'sticky_bomb' attach+explode+disarm, 'leaf_blower' gust)
  const origRandom = Math.random;
  try {
    // nunchucks selfBonk (random < 0.18 guaranteed selfBonk -> selfBonk event)
    const nunIdx = WEAPON_TYPES.indexOf('nunchucks');
    Math.random = () => (nunIdx + 0.35) / WEAPON_TYPES.length;
    const nunSim = new GameSimulation({ map: 'stadium', soloMode: 'weapons', targetScore: 3, roster: makeRoster(2, 0) });
    let sawSelfBonk = false;
    for (let t = 0; t < 600; t++) {
      const s = nunSim.getSnapshot();
      const f1 = s.fighters.find((f) => f.id === 'human_1')!;
      const w = s.weapons.find((wp) => wp.type === 'nunchucks' && !wp.holderId && !wp.dropping);
      let in1 = makeInput();
      if (f1.weaponType === 'nunchucks') {
        in1 = makeInput({ punch: t % 24 === 1 });
      } else if (w) {
        const dx = w.x - f1.x;
        const dz = w.z - f1.z;
        const d = Math.hypot(dx, dz) || 1;
        in1 = makeInput({ moveX: dx / d, moveZ: dz / d, grab: d < 1.8 });
      }
      nunSim.setInput('human_1', in1);
      nunSim.step(PHYSICS.FIXED_DT);
      const out = nunSim.flushSnapshot();
      assertFiniteSnapshot(out, `nun@${t}`);
      if (out.events.some((e) => e.type === 'selfBonk')) {
        sawSelfBonk = true;
        break;
      }
    }
    nunSim.dispose();
    assert.ok(sawSelfBonk, 'Expected nunchucks rapid swing to emit selfBonk event');

    // sticky_bomb attach + explode + disarm + shovel scoop + leaf_blower gust
    for (const wType of ['shovel', 'sticky_bomb', 'leaf_blower'] as const) {
      const idx = WEAPON_TYPES.indexOf(wType);
      const fixedR = (idx + 0.35) / WEAPON_TYPES.length;
      Math.random = () => fixedR;
      const wSim = new GameSimulation({
        map: 'stadium',
        soloMode: 'weapons',
        targetScore: 3,
        roster: makeRoster(2, 0),
      });
      let verified = false;
      let sawAttached = false;
      let sawDisarm = false;
      for (let t = 0; t < 900; t++) {
        const s = wSim.getSnapshot();
        const f1 = s.fighters.find((f) => f.id === 'human_1')!;
        const f2 = s.fighters.find((f) => f.id === 'human_2')!;
        const targetWeapon = s.weapons.find((wp) => !wp.holderId && !wp.dropping && wp.type === wType);
        const anyWeaponForF2 = s.weapons.find((wp) => !wp.holderId && !wp.dropping && wp.id !== targetWeapon?.id);

        let in1 = makeInput();
        let in2 = makeInput();
        if (wType === 'sticky_bomb' && !f2.weaponId && anyWeaponForF2) {
          const dx2 = anyWeaponForF2.x - f2.x;
          const dz2 = anyWeaponForF2.z - f2.z;
          const d2 = Math.hypot(dx2, dz2) || 1;
          in2 = makeInput({ moveX: dx2 / d2, moveZ: dz2 / d2, grab: d2 < 1.8 });
        } else {
          // Keep f2 standing steady near center (0, 0) so f1 hits cleanly
          const dx2 = 0 - f2.x;
          const dz2 = 0 - f2.z;
          const d2 = Math.hypot(dx2, dz2) || 1;
          in2 = makeInput({ moveX: d2 > 0.6 ? dx2 / d2 : 0, moveZ: d2 > 0.6 ? dz2 / d2 : 0 });
        }

        if (f1.weaponType === wType) {
          const dx = f2.x - f1.x;
          const dz = f2.z - f1.z;
          const d = Math.hypot(dx, dz) || 1;
          const wantDist = wType === 'shovel' ? 1.8 : wType === 'sticky_bomb' ? 3.0 : 4.2;
          const align = (Math.sin(f1.facing) * dx + Math.cos(f1.facing) * dz) / d;
          in1 = makeInput({
            moveX: dx / d,
            moveZ: dz / d,
            punch:
              wType === 'leaf_blower'
                ? d < 5.0
                : d < wantDist + 0.8 && align > 0.75 && (wType === 'sticky_bomb' ? t % 20 === 1 : t % 6 === 1),
          });
        } else if (targetWeapon) {
          const dx = targetWeapon.x - f1.x;
          const dz = targetWeapon.z - f1.z;
          const d = Math.hypot(dx, dz) || 1;
          in1 = makeInput({ moveX: dx / d, moveZ: dz / d, grab: d < 1.8 });
        }
        wSim.setInput('human_1', in1);
        wSim.setInput('human_2', in2);
        wSim.step(PHYSICS.FIXED_DT);
        const out = wSim.flushSnapshot();
        assertFiniteSnapshot(out, `w2b-${wType}@${t}`);

        if (out.projectiles?.some((p) => p.kind === 'sticky_bomb' && p.attachedToId === 'human_2')) {
          sawAttached = true;
        }
        if (out.events.some((e) => e.type === 'disarm')) sawDisarm = true;

        const f2Out = out.fighters.find((f) => f.id === 'human_2')!;
        if (wType === 'shovel' && out.events.some((e) => e.type === 'hit' && e.weaponType === 'shovel') && f2Out.vy > 8.5) {
          verified = true;
          break;
        }
        if (wType === 'sticky_bomb' && sawAttached && out.events.some((e) => e.type === 'explosion')) {
          verified = true;
          break;
        }
        if (wType === 'leaf_blower' && out.events.some((e) => e.type === 'gust')) {
          verified = true;
          break;
        }
      }
      wSim.dispose();
      assert.ok(verified, `Expected ${wType} to activate Wave 2B effect (attached=${sawAttached}, disarm=${sawDisarm})`);
    }
  } finally {
    Math.random = origRandom;
  }

  // 2) Stamina Exhaustion + Poison Fog + Swim & Hypothermia
  const survSim = new GameSimulation({ map: 'iceberg', targetScore: 3, roster: makeRoster(2, 0) });
  let sawExhausted = false;
  let sawSwim = false;
  let sawChillClimb = false;
  let sawChillDeath = false;
  for (let t = 0; t < 480; t++) {
    const s = survSim.getSnapshot();
    const f1 = s.fighters.find((f) => f.id === 'human_1')!;
    const f2 = s.fighters.find((f) => f.id === 'human_2')!;
    // f1 sprints back and forth on West iceberg tile (-5.2, 0) to deplete stamina cleanly
    survSim.setInput('human_1', makeInput({ moveX: f1.x > -4.2 ? -1 : f1.x < -6.2 ? 1 : (t % 50 < 25 ? 1 : -1), moveZ: 0 - f1.z, sprint: true }));
    // f2 waits 45 ticks then walks off edge into cold water -> swims -> chills -> splashes
    const walkOff = t >= 45 && !f2.swimming;
    survSim.setInput('human_2', makeInput({ moveX: 0, moveZ: walkOff ? 1 : 0, sprint: walkOff }));
    survSim.step(PHYSICS.FIXED_DT);
    const out = survSim.flushSnapshot();
    assertFiniteSnapshot(out, `survival@${t}`);
    const f1Out = out.fighters.find((f) => f.id === 'human_1')!;
    const f2Out = out.fighters.find((f) => f.id === 'human_2')!;
    if (f1Out.exhausted && f1Out.action === 'exhausted') sawExhausted = true;
    if (f2Out.swimming && f2Out.action === 'swim' && (f2Out.chillProgress ?? 0) > 0) sawSwim = true;
    if (out.events.some((e) => e.type === 'splash' && e.actorId === 'human_2')) {
      sawChillDeath = true;
    }
    if (sawExhausted && sawSwim && sawChillDeath) break;
    if (f1Out.chillProgress && f1Out.chillProgress > 0) sawChillClimb = true;
  }
  survSim.dispose();
  assert.ok(sawExhausted, 'Expected sprinting to 0 stamina to trigger exhausted state');
  assert.ok(sawSwim && sawChillDeath, `Expected cold-water swimming & hypothermia splash (swim=${sawSwim}, chillDeath=${sawChillDeath}, climb=${sawChillClimb})`);

  // Deadly Green Poison Fog in final 28s
  const fogSim = new GameSimulation({ map: 'stadium', targetScore: 3, roster: makeRoster(2, 0) });
  let sawFog = false;
  let sawFogCough = false;
  for (let t = 0; t < 750; t++) {
    // f1 stands near right corner x=10, z=6 outside shrinking fogRadius
    fogSim.setInput('human_1', makeInput({ moveX: 0.7, moveZ: 0.4 }));
    fogSim.setInput('human_2', makeInput());
    fogSim.step(0.1); // Fast-forward 75s cleanly (0.1 clamped dt -> 6 fixedSteps per call)
    const out = fogSim.flushSnapshot();
    assertFiniteSnapshot(out, `fog@${t}`);
    if (out.fogRadius != null && out.fogRadius < 18.5) sawFog = true;
    if (out.events.some((e) => e.type === 'fogCough')) {
      sawFogCough = true;
      break;
    }
  }
  fogSim.dispose();
  assert.ok(sawFog && sawFogCough, 'Expected shrinking poison fog & fogCough event in final 28s');

  // 3) Blackhole Anchor Pillar Survival + Blackhole Pull
  const bhSim = new GameSimulation({ map: 'blackhole', targetScore: 3, roster: makeRoster(2, 0) });
  let sawAnchor = false;
  let sawBhPull = false;
  for (let t = 0; t < 1100; t++) {
    const s = bhSim.getSnapshot();
    const f1 = s.fighters.find((f) => f.id === 'human_1')!;
    const pillar = s.mapProps?.find((p) => p.kind === 'anchor_pillar')!;
    assert.ok(pillar, 'Blackhole map must expose anchor_pillar props');
    const dx = pillar.x - f1.x;
    const dz = pillar.z - f1.z;
    const d = Math.hypot(dx, dz) || 1;
    bhSim.setInput('human_1', makeInput({
      moveX: d > 0.9 ? dx / d : 0,
      moveZ: d > 0.9 ? dz / d : 0,
      grab: d <= 1.55 && s.hazard.map === 'blackhole' && s.hazard.phase !== 'calm',
    }));
    bhSim.setInput('human_2', makeInput());
    bhSim.step(PHYSICS.FIXED_DT);
    const out = bhSim.flushSnapshot();
    assertFiniteSnapshot(out, `blackhole@${t}`);
    const f1Out = out.fighters.find((f) => f.id === 'human_1')!;
    if (f1Out.anchoredPropId && f1Out.action === 'anchored') sawAnchor = true;
    if (out.events.some((e) => e.type === 'blackholePull')) sawBhPull = true;
    if (sawAnchor && sawBhPull) break;
  }
  bhSim.dispose();
  assert.ok(sawAnchor && sawBhPull, 'Expected blackhole anchor_pillar anchoring & blackholePull event');

  // 4) Candy Heist on Candy Factory (co-op carry & score)
  const candySim = new GameSimulation({
    map: 'candy_factory',
    gameMode: 'candy_heist',
    targetScore: 1,
    roster: [
      { id: 'r1', name: 'Red1', animal: 'corgi', isBot: false, color: '#ff595e', team: 'red' },
      { id: 'r2', name: 'Red2', animal: 'otter', isBot: false, color: '#ffca3a', team: 'red' },
      { id: 'b1', name: 'Blue1', animal: 'croc', isBot: false, color: '#1982c4', team: 'blue' },
    ],
  });
  let sawCandyScore = false;
  for (let t = 0; t < 900; t++) {
    const s = candySim.getSnapshot();
    assert.ok(s.candies && s.candies.length === 3, 'Candy Heist must spawn 3 candies');
    const cake = s.candies.find((c) => c.kind === 'golden_cake') ?? s.candies[0];
    const r1 = s.fighters.find((f) => f.id === 'r1')!;
    const r2 = s.fighters.find((f) => f.id === 'r2')!;
    for (const [id, rf] of [['r1', r1], ['r2', r2]] as const) {
      const carrying = cake.carrierIds.includes(id);
      const tx = carrying ? -10.8 : cake.x;
      const tz = carrying ? 0 : cake.z;
      const dx = tx - rf.x;
      const dz = tz - rf.z;
      const d = Math.hypot(dx, dz) || 1;
      candySim.setInput(id, makeInput({
        moveX: dx / d,
        moveZ: dz / d,
        grab: carrying || d < 2.0,
      }));
    }
    candySim.setInput('b1', makeInput());
    candySim.step(PHYSICS.FIXED_DT);
    const out = candySim.flushSnapshot();
    assertFiniteSnapshot(out, `candy@${t}`);
    if (out.events.some((e) => e.type === 'candyScore')) sawCandyScore = true;
    if (out.phase === 'match_end') break;
  }
  const candyEnd = candySim.getSnapshot();
  candySim.dispose();
  assert.ok(sawCandyScore, 'Expected delivering candy into Red Hopper to emit candyScore');
  assert.equal(candyEnd.phase, 'match_end', 'Expected candy_heist to finish on targetScore reach');

  // 5) Hockey Puck Goal on Ice Rink
  const hockeySim = new GameSimulation({
    map: 'ice_rink',
    gameMode: 'hockey',
    targetScore: 1,
    roster: [
      { id: 'r1', name: 'Red1', animal: 'husky', isBot: false, color: '#ff595e', team: 'red' },
      { id: 'b1', name: 'Blue1', animal: 'otter', isBot: false, color: '#1982c4', team: 'blue' },
    ],
  });
  let sawPuckGoal = false;
  for (let t = 0; t < 480; t++) {
    const s = hockeySim.getSnapshot();
    assert.equal(s.ball?.kind, 'puck', 'Hockey ball snapshot must have kind=puck');
    const f1 = s.fighters.find((f) => f.id === 'r1')!;
    const puck = s.ball!;
    const approachX = puck.x - 0.85;
    const dx = approachX - f1.x;
    const dz = puck.z - f1.z;
    const d = Math.hypot(dx, dz) || 1;
    hockeySim.setInput('r1', makeInput({
      moveX: d > 0.35 ? dx / d : 1,
      moveZ: d > 0.35 ? dz / d : 0,
      sprint: true,
      punch: Math.hypot(puck.x - f1.x, puck.z - f1.z) < 2.1 && t % 12 === 1,
    }));
    hockeySim.setInput('b1', makeInput({ moveX: 0, moveZ: 1 }));
    hockeySim.step(PHYSICS.FIXED_DT);
    const out = hockeySim.flushSnapshot();
    assertFiniteSnapshot(out, `hockey@${t}`);
    if (out.events.some((e) => e.type === 'goal')) {
      sawPuckGoal = true;
      break;
    }
  }
  hockeySim.dispose();
  assert.ok(sawPuckGoal, 'Expected hitting hockey puck into East goal to emit goal');

  // 6) Spectator Fish/Mini-Bomb + Post-Podium Map Vote
  const mvSim = new GameSimulation({
    map: 'iceberg',
    targetScore: 1,
    roster: makeRoster(3, 0),
  });
  let sawFishHit = false;
  let sawMiniBomb = false;
  let sawMapVoteWin = false;
  for (let t = 0; t < 2100; t++) {
    const s = mvSim.getSnapshot();
    if (s.phase === 'playing') {
      const f1 = s.fighters.find((f) => f.id === 'human_1')!;
      const f2 = s.fighters.find((f) => f.id === 'human_2')!;
      const f3 = s.fighters.find((f) => f.id === 'human_3')!;
      const d2c = Math.hypot(f2.x, f2.z);
      const d3c = Math.hypot(f3.x, f3.z);
      // f1 walks off edge to become spectator; throws fish then mini_bomb at center targets
      mvSim.setInput('human_1', f1.alive
        ? makeInput({ moveX: 0, moveZ: 1, sprint: true })
        : makeInput({ punch: t % 6 === 0, spectatorItem: sawFishHit ? 'mini_bomb' : 'fish' }));
      // Keep f2 & f3 anchored near center tile (0,0) so slippery_fish doesn't slide them off ice before mini_bomb lands;
      // once mini_bomb also fires, f2 steps off edge so human_3 wins cleanly!
      mvSim.setInput('human_2', sawFishHit && sawMiniBomb
        ? makeInput({ moveX: 0, moveZ: f2.swimming ? 0 : -1, sprint: !f2.swimming })
        : makeInput({
            moveX: d2c > 1.2 ? (-f2.x / d2c) * 0.7 : 0,
            moveZ: d2c > 1.2 ? (-f2.z / d2c) * 0.7 : 0,
          }));
      mvSim.setInput('human_3', makeInput({
        moveX: d3c > 1.2 ? (-f3.x / d3c) * 0.7 : 0,
        moveZ: d3c > 1.2 ? (-f3.z / d3c) * 0.7 : 0,
      }));
    } else if (s.phase === 'match_end' && s.mapVote) {
      assert.equal(s.mapVote.options.length, 3, 'mapVote must propose 3 distinct maps');
      if (!s.mapVote.votesByPlayerId['human_1']) {
        mvSim.castMapVote('human_1', s.mapVote.options[1]);
      }
      if (!s.mapVote.votesByPlayerId['human_2']) {
        mvSim.castMapVote('human_2', s.mapVote.options[1]);
      }
      if (!s.mapVote.votesByPlayerId['human_3']) {
        mvSim.castMapVote('human_3', s.mapVote.options[1]);
      }
    }
    mvSim.step(PHYSICS.FIXED_DT);
    const out = mvSim.flushSnapshot();
    assertFiniteSnapshot(out, `spec-vote@${t}`);
    if (out.events.some((e) => e.type === 'spectatorThrow')) sawFishHit = true;
    if (out.events.some((e) => e.type === 'explosion')) sawMiniBomb = true;
    if (out.events.some((e) => e.type === 'mapVoteWin') && out.mapVote?.winnerMap) {
      sawMapVoteWin = true;
      break;
    }
  }
  mvSim.dispose();
  assert.ok(sawFishHit && sawMiniBomb, `Expected spectator fish & mini_bomb impacts (fish=${sawFishHit}, bomb=${sawMiniBomb})`);
  assert.ok(sawMapVoteWin, 'Expected match_end post-photoSnap mapVote countdown -> mapVoteWin');

  console.log(
    '   ✓ Wave 2B (4 new weapons, disarm, exhaustion, swim+chill, fog, blackhole anchor, candy_heist, hockey, spectator items, mapVote) verified.',
  );
}

function verifyWave3BFeatures(): void {
  console.log('2f. Verifying Wave 3B (customRules, dojo + 2 dummies + spawnDojoWeapon, localCoop, telemetry & cosmetics)...');

  // A. Custom Rules: weaponRate: 'off', enableChaos: false, enablePoisonFog: false, gravityPreset: 'low', oneHitKo, knockbackMult: 2
  const crRoster = makeRoster(2, 0);
  const crSim = new GameSimulation({
    map: 'submarine',
    targetScore: 3,
    roster: crRoster,
    gameMode: 'brawl',
    customRules: {
      ...DEFAULT_CUSTOM_RULES,
      oneHitKo: true,
      knockbackMult: 2,
      gravityPreset: 'low',
      weaponRate: 'off',
      enablePoisonFog: false,
      enableChaos: false,
      enableColdSwim: false,
    },
  });

  const crInit = crSim.getSnapshot();
  assert.ok(crInit.customRules, 'GameSnapshot must emit customRules');
  assert.equal(crInit.customRules?.oneHitKo, true);
  assert.equal(crInit.customRules?.knockbackMult, 2);
  assert.equal(crInit.customRules?.gravityPreset, 'low');
  assert.equal(crInit.customRules?.weaponRate, 'off');
  assert.equal(crInit.customRules?.enablePoisonFog, false);
  assert.equal(crInit.customRules?.enableChaos, false);
  assert.equal(crInit.customRules?.enableColdSwim, false);

  // Settle both fighters on deck, then jump in low gravity vs normal gravity
  for (let i = 0; i < 60; i++) crSim.step(PHYSICS.FIXED_DT);
  const p1BeforeJump = crSim.getSnapshot().fighters[0].y;
  let lowGravApex = p1BeforeJump;
  for (let i = 0; i < 70; i++) {
    crSim.setInput('p1', makeInput({ jump: i < 4 }));
    crSim.step(PHYSICS.FIXED_DT);
    const yNow = crSim.getSnapshot().fighters[0].y;
    if (yNow > lowGravApex) lowGravApex = yNow;
  }

  const normSim = new GameSimulation({
    map: 'submarine',
    targetScore: 3,
    roster: makeRoster(2, 0),
    gameMode: 'brawl',
    customRules: {
      ...DEFAULT_CUSTOM_RULES,
      oneHitKo: false,
      knockbackMult: 1,
      gravityPreset: 'normal',
      weaponRate: 'rain',
      enablePoisonFog: true,
      enableChaos: true,
      enableColdSwim: true,
    },
  });
  for (let i = 0; i < 60; i++) normSim.step(PHYSICS.FIXED_DT);
  const normBaseY = normSim.getSnapshot().fighters[0].y;
  let normApex = normBaseY;
  for (let i = 0; i < 70; i++) {
    normSim.setInput('p1', makeInput({ jump: i < 4 }));
    normSim.step(PHYSICS.FIXED_DT);
    const yNow = normSim.getSnapshot().fighters[0].y;
    if (yNow > normApex) normApex = yNow;
  }
  assert.ok(
    lowGravApex - p1BeforeJump > (normApex - normBaseY) * 1.35,
    `Expected low gravity jump apex (${(lowGravApex - p1BeforeJump).toFixed(2)}) > 1.35x normal (${(normApex - normBaseY).toFixed(2)})`,
  );
  normSim.dispose();

  // Check weaponRate: 'off', enableChaos: false, enablePoisonFog: false across 70s of match time
  let sawChaos = false;
  for (let i = 0; i < 70 * 60; i++) {
    crSim.step(PHYSICS.FIXED_DT);
    const s = crSim.flushSnapshot();
    assert.equal(s.weapons.length, 0, 'weaponRate: off must prevent automatic weapon spawns');
    assert.equal(s.activeMutator, null, 'enableChaos: false must prevent chaos mutators');
    assert.equal(s.fogRadius, null, 'enablePoisonFog: false must keep fogRadius null');
    if (s.events.some((e) => e.type === 'chaosEvent')) sawChaos = true;
  }
  assert.ok(!sawChaos, 'enableChaos: false must emit zero chaosEvent');
  crSim.dispose();

  // Verify oneHitKo + immediate splash when enableColdSwim: false
  const koSim = new GameSimulation({
    map: 'submarine',
    targetScore: 2,
    roster: [
      { id: 'h1', name: 'Striker', animal: 'corgi', isBot: false, color: '#ff595e' },
      { id: 'h2', name: 'Target', animal: 'croc', isBot: false, color: '#1982c4' },
    ],
    gameMode: 'brawl',
    customRules: {
      ...DEFAULT_CUSTOM_RULES,
      oneHitKo: true,
      knockbackMult: 2,
      gravityPreset: 'normal',
      weaponRate: 'off',
      enablePoisonFog: false,
      enableChaos: false,
      enableColdSwim: false,
    },
  });
  for (let i = 0; i < 50; i++) koSim.step(PHYSICS.FIXED_DT);
  for (let i = 0; i < 180; i++) {
    const s = koSim.getSnapshot();
    const a = s.fighters[0];
    const b = s.fighters[1];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const dist = Math.hypot(dx, dz) || 1;
    koSim.setInput('h1', makeInput({
      moveX: dist > 1.25 ? dx / dist : 0,
      moveZ: dist > 1.25 ? dz / dist : 0,
      punch: dist <= 1.5 && i % 8 === 0,
    }));
    koSim.step(PHYSICS.FIXED_DT);
    const after = koSim.getSnapshot();
    if (after.fighters[1].action === 'ko') {
      assert.equal(after.fighters[1].hp, 0, 'oneHitKo must set target hp = 0 immediately on single hit');
      assert.ok((after.matchStats?.['h1']?.kos ?? 0) >= 1, 'matchStats kos must increment on oneHitKo');
      break;
    }
  }
  assert.equal(koSim.getSnapshot().fighters[1].action, 'ko', 'Expected oneHitKo to KO target cleanly');

  // Walk h1 off submarine deck with enableColdSwim: false -> immediate splash without swimming
  koSim.resetMatch();
  for (let i = 0; i < 40; i++) koSim.step(PHYSICS.FIXED_DT);
  let sawSplashDirect = false;
  let everSwam = false;
  for (let i = 0; i < 240; i++) {
    koSim.setInput('h1', makeInput({ moveX: 0, moveZ: 1, sprint: true }));
    koSim.step(PHYSICS.FIXED_DT);
    const s = koSim.flushSnapshot();
    const f1 = s.fighters[0];
    if (f1.swimming) everSwam = true;
    if (s.events.some((e) => e.type === 'splash' && e.actorId === 'h1') && !f1.alive) {
      sawSplashDirect = true;
      break;
    }
  }
  assert.ok(!everSwam && sawSplashDirect, 'enableColdSwim: false must eliminate via splash without swimming');
  koSim.dispose();

  // B. Practice Dojo + 2 idle dummies + 999s timer + spawnDojoWeapon + respawn + matchStats + cosmetics
  const dojoSim = new GameSimulation({
    map: 'stadium',
    targetScore: 3,
    gameMode: 'dojo',
    roster: [
      {
        id: 'local-1',
        name: 'Sensei',
        animal: 'dino',
        isBot: false,
        color: '#ff595e',
        trail: 'rainbow',
        title: 'parry_master',
      },
    ],
  });
  const dojoInit = dojoSim.getSnapshot();
  assert.ok(dojoInit.roundTimer > 950, `Expected Dojo 999s timer, got ${dojoInit.roundTimer}`);
  assert.equal(dojoInit.fighters.length, 3, 'Dojo must spawn 1 player + 2 punching dummies');
  assert.equal(dojoInit.fighters[0].trail, 'rainbow', 'Trail must propagate to FighterSnapshot');
  assert.equal(dojoInit.fighters[0].title, 'parry_master', 'Title must propagate to FighterSnapshot');
  const dummies = dojoInit.fighters.filter((f) => f.isDummy);
  assert.equal(dummies.length, 2, 'Expected exactly 2 dummies with isDummy: true');

  // Verify idle dummies stay standing without punching, and spawnDojoWeapon spawns all 13 weapons
  for (let i = 0; i < 60; i++) dojoSim.step(PHYSICS.FIXED_DT);
  for (const d of dojoSim.getSnapshot().fighters.filter((f) => f.isDummy)) {
    assert.ok(d.alive && d.action !== 'punch' && d.action !== 'dropkick', 'Dojo dummies must stay idle');
  }
  for (const wType of WEAPON_TYPES) {
    dojoSim.spawnDojoWeapon(wType, 'local-1');
  }
  const dojoAfterSpawn = dojoSim.getSnapshot();
  assert.ok(
    dojoAfterSpawn.weapons.some((w) => w.type === 'leaf_blower'),
    'spawnDojoWeapon must spawn requested weapons near player',
  );

  // Pick up weapon -> check usedWeapon telemetry
  let pickedDojoWpn = false;
  for (let i = 0; i < 90; i++) {
    const s = dojoSim.getSnapshot();
    const me = s.fighters[0];
    const nearestW = s.weapons[0];
    if (me.weaponType) {
      pickedDojoWpn = true;
      break;
    }
    if (nearestW) {
      const dx = nearestW.x - me.x;
      const dz = nearestW.z - me.z;
      const d = Math.hypot(dx, dz) || 1;
      dojoSim.setInput('local-1', makeInput({
        moveX: dx / d,
        moveZ: dz / d,
        grab: d < 1.75 && i % 4 === 0,
      }));
    }
    dojoSim.step(PHYSICS.FIXED_DT);
  }
  assert.ok(pickedDojoWpn, 'Player should pick up weapon spawned via spawnDojoWeapon');
  assert.equal(
    dojoSim.getSnapshot().matchStats?.['local-1']?.usedWeapon,
    true,
    'matchStats.usedWeapon must flip to true upon weapon pickup',
  );

  // Verify dummy fast KO wake (~1.1s) + rapid respawn (~1.0s) without ending Dojo phase
  let sawDummyKO = false;
  let sawDummyWake = false;
  for (let i = 0; i < 420; i++) {
    const s = dojoSim.getSnapshot();
    const me = s.fighters[0];
    const dum = s.fighters.find((f) => f.isDummy && f.alive);
    if (!dum) break;
    if (dum.action === 'ko') {
      sawDummyKO = true;
    } else if (sawDummyKO && dum.action !== 'ko') {
      sawDummyWake = true;
      break;
    }
    const dx = dum.x - me.x;
    const dz = dum.z - me.z;
    const d = Math.hypot(dx, dz) || 1;
    if (!sawDummyKO) {
      dojoSim.setInput('local-1', makeInput({
        moveX: d > 1.3 ? dx / d : 0,
        moveZ: d > 1.3 ? dz / d : 0,
        sprint: d > 2.2,
        headbutt: d <= 1.65 && i % 10 === 0,
        punch: d <= 1.65 && i % 6 === 3,
      }));
    } else {
      dojoSim.setInput('local-1', makeInput());
    }
    dojoSim.step(PHYSICS.FIXED_DT);
    assert.equal(dojoSim.getSnapshot().phase, 'playing', 'Dojo phase must stay playing continuously');
  }
  assert.ok(sawDummyKO && sawDummyWake, `Expected dummy KO & rapid wake in Dojo (ko=${sawDummyKO}, wake=${sawDummyWake})`);
  dojoSim.dispose();

  // Verify selfBonk telemetry cleanly on nunchucks
  const bonkSim = new GameSimulation({
    map: 'stadium',
    targetScore: 3,
    gameMode: 'dojo',
    roster: [{ id: 'local-1', name: 'Bonk', animal: 'otter', isBot: false, color: '#ffca3a' }],
  });
  for (let i = 0; i < 40; i++) bonkSim.step(PHYSICS.FIXED_DT);
  bonkSim.spawnDojoWeapon('nunchucks', 'local-1');
  let sawSelfBonkStat = false;
  for (let i = 0; i < 450; i++) {
    const s = bonkSim.getSnapshot();
    const me = s.fighters[0];
    if (!me.weaponType && s.weapons.length > 0) {
      const w = s.weapons[0];
      const dx = w.x - me.x;
      const dz = w.z - me.z;
      const d = Math.hypot(dx, dz) || 1;
      bonkSim.setInput('local-1', makeInput({ moveX: dx / d, moveZ: dz / d, grab: d < 1.8 && i % 4 === 0 }));
    } else if (me.weaponType === 'nunchucks') {
      bonkSim.setInput('local-1', makeInput({ punch: i % 10 === 0 }));
    }
    bonkSim.step(PHYSICS.FIXED_DT);
    if ((bonkSim.getSnapshot().matchStats?.['local-1']?.selfBonks ?? 0) >= 1) {
      sawSelfBonkStat = true;
      break;
    }
  }
  assert.ok(sawSelfBonkStat, 'Expected matchStats.selfBonks >= 1 after rapid nunchucks swings');
  bonkSim.dispose();

  // C. Local 2-Player Co-op (`localCoop: true`, balanced team assignment & independent inputs)
  const coopSim = new GameSimulation({
    map: 'stadium',
    targetScore: 3,
    localCoop: true,
    gameMode: 'teams',
    roster: [
      { id: 'local-1', name: 'P1', animal: 'corgi', isBot: false, team: 'red', color: '#ff595e' },
      { id: 'local-2', name: 'P2', animal: 'croc', isBot: false, team: 'red', color: '#ffca3a' },
      { id: 'bot_1', name: 'Bot1', animal: 'otter', isBot: true, color: '#8ac926' },
      { id: 'bot_2', name: 'Bot2', animal: 'dino', isBot: true, color: '#1982c4' },
    ],
  });
  const coopInit = coopSim.getSnapshot();
  assert.equal(coopInit.fighters.find((f) => f.id === 'bot_1')?.team, 'blue', 'Unassigned bot must balance onto blue against 2 red co-op players');
  assert.equal(coopInit.fighters.find((f) => f.id === 'bot_2')?.team, 'blue', 'Second unassigned bot must also balance onto blue');
  const p1Start = coopInit.fighters.find((f) => f.id === 'local-1')!;
  const p2Start = coopInit.fighters.find((f) => f.id === 'local-2')!;
  for (let i = 0; i < 45; i++) {
    coopSim.setInput('local-1', makeInput({ moveX: 0, moveZ: 1, sprint: true }));
    coopSim.setInput('local-2', makeInput({ moveX: 0, moveZ: -1, sprint: true }));
    coopSim.step(PHYSICS.FIXED_DT);
  }
  const coopEnd = coopSim.getSnapshot();
  const p1End = coopEnd.fighters.find((f) => f.id === 'local-1')!;
  const p2End = coopEnd.fighters.find((f) => f.id === 'local-2')!;
  assert.ok(p1End.z > p1Start.z + 1.0, 'local-1 must steer independently in localCoop');
  assert.ok(p2End.z < p2Start.z - 1.0, 'local-2 must steer independently in localCoop');
  coopSim.dispose();

  console.log(
    '   ✓ Wave 3B (customRules, dojo + dummies + spawnDojoWeapon, localCoop, telemetry & cosmetics) verified.',
  );
}

function verifyWave4BSeason2(): void {
  console.log(`2g. Verifying Wave 4B Season 2.0 (3 Bosses, Parry boss_orb, Revive, ${ANIMAL_IDS.length} Ultimates, Gauntlet Race, Sky Tower, Custom Map)...`);

  // A. Boss 1: magma_rex + teammate downed + grab revive + bossHit
  const rexSim = new GameSimulation({
    map: 'volcano',
    targetScore: 1,
    gameMode: 'boss_raid',
    bossId: 'magma_rex',
    roster: [
      { id: 'h1', name: 'Healer', animal: 'corgi', isBot: false, color: '#ff595e' },
      { id: 'h2', name: 'Tank', animal: 'croc', isBot: false, color: '#1982c4' },
    ],
    customRules: {
      ...DEFAULT_CUSTOM_RULES,
      weaponRate: 'off',
      enableChaos: false,
      enablePoisonFog: false,
      enableColdSwim: false,
    },
  });
  const rexInit = rexSim.getSnapshot();
  assert.equal(rexInit.map, 'volcano');
  assert.equal(rexInit.boss?.id, 'magma_rex');
  assert.equal(rexInit.boss?.maxHp, BOSSES.magma_rex.maxHp);

  let sawBossHit = false;
  let sawDowned = false;
  let sawRevive = false;
  for (let i = 0; i < 2400; i++) {
    const cur = rexSim.getSnapshot();
    const h1 = cur.fighters.find((f) => f.id === 'h1')!;
    const h2 = cur.fighters.find((f) => f.id === 'h2')!;
    const b = cur.boss!;

    if (h2.action === 'downed') {
      sawDowned = true;
      const dx = h2.x - h1.x;
      const dz = h2.z - h1.z;
      const d = Math.hypot(dx, dz) || 1;
      const dy = h2.y - h1.y;
      const r1 = Math.hypot(h1.x, h1.z);
      const canGrabRevive = Math.abs(dy) <= 0.65 && d <= 1.85;
      rexSim.setInput(
        'h1',
        makeInput({
          moveX: canGrabRevive ? 0 : dx / d,
          moveZ: canGrabRevive ? 0 : dz / d,
          sprint: !canGrabRevive && d > 2.2,
          jump: !canGrabRevive && (dy > 0.35 || (r1 < 4.6 && r1 > 3.1 && h1.y < 1.2)) && i % 14 === 0,
          grab: canGrabRevive,
        }),
      );
      rexSim.setInput('h2', makeInput());
    } else {
      // h2 stays close to boss center (0, 0) so slams never knock h2 off octagon edge
      const d2b = Math.hypot(b.x - h2.x, b.z - h2.z) || 1;
      rexSim.setInput(
        'h2',
        makeInput({
          moveX: d2b > 1.2 ? (b.x - h2.x) / d2b : 0,
          moveZ: d2b > 1.2 ? (b.z - h2.z) / d2b : 0,
          jump: d2b > 2.6 && d2b < 4.8 && h2.y < 1.25 && i % 16 === 0,
        }),
      );
      if (!sawBossHit) {
        const d1b = Math.hypot(b.x - h1.x, b.z - h1.z) || 1;
        rexSim.setInput(
          'h1',
          makeInput({
            moveX: d1b > 2.4 ? (b.x - h1.x) / d1b : 0,
            moveZ: d1b > 2.4 ? (b.z - h1.z) / d1b : 0,
            jump: d1b > 2.6 && d1b < 4.8 && h1.y < 1.25 && i % 16 === 0,
            punch: d1b <= 4.3 && i % 10 === 0,
          }),
        );
      } else {
        // Kite cleanly outside roar (r=6.4) & any meteor telegraph while staying inside volcano octagon (apothem ~7.75)
        let targetX = -6.9;
        let targetZ = 0;
        let shouldDodge = false;
        for (const tl of b.telegraphs) {
          const tdx = h1.x - tl.x;
          const tdz = h1.z - tl.z;
          const td = Math.hypot(tdx, tdz);
          if (td <= tl.radius + 0.7) {
            if (tl.progress > 0.72) shouldDodge = true;
            // Shift along safe circle r=6.9 away from meteor
            const ang = Math.atan2(h1.z, h1.x) + 0.9;
            targetX = Math.cos(ang) * 6.9;
            targetZ = Math.sin(ang) * 6.9;
            break;
          }
        }
        const dxOut = targetX - h1.x;
        const dzOut = targetZ - h1.z;
        const dOut = Math.hypot(dxOut, dzOut) || 1;
        rexSim.setInput(
          'h1',
          makeInput({
            moveX: dOut > 0.6 ? dxOut / dOut : 0,
            moveZ: dOut > 0.6 ? dzOut / dOut : 0,
            sprint: dOut > 1.8 && h1.stamina > 25,
            dodge: shouldDodge,
          }),
        );
      }
    }

    rexSim.step(PHYSICS.FIXED_DT);
    const evSnap = rexSim.flushSnapshot();
    assertFiniteSnapshot(evSnap, `rex@${i}`);
    for (const ev of evSnap.events) {
      if (ev.type === 'bossHit') sawBossHit = true;
      if (ev.type === 'revive') sawRevive = true;
    }
    if (sawBossHit && sawDowned && sawRevive) break;
  }
  assert.ok(sawBossHit, 'magma_rex: expected bossHit event');
  assert.ok(sawDowned, 'magma_rex: expected teammate to enter downed state from boss hits');
  assert.ok(sawRevive, 'magma_rex: expected teammate grab revive event');
  assert.ok((rexSim.getSnapshot().boss?.hp ?? BOSSES.magma_rex.maxHp) < BOSSES.magma_rex.maxHp);
  rexSim.dispose();

  // B. Boss 2: kraken on pirate + cannonball stun
  const krakenSim = new GameSimulation({
    map: 'pirate',
    targetScore: 1,
    gameMode: 'boss_raid',
    bossId: 'kraken',
    roster: [
      { id: 'h1', name: 'Gunner', animal: 'golden', isBot: false, color: '#ff595e' },
      { id: 'h2', name: 'Mate', animal: 'otter', isBot: false, color: '#8ac926' },
    ],
    customRules: {
      ...DEFAULT_CUSTOM_RULES,
      weaponRate: 'off',
      enableChaos: false,
      enablePoisonFog: false,
    },
  });
  assert.equal(krakenSim.getSnapshot().map, 'pirate');
  assert.equal(krakenSim.getSnapshot().boss?.id, 'kraken');
  let sawCannonFire = false;
  let sawKrakenStun = false;
  for (let i = 0; i < 420; i++) {
    const cur = krakenSim.getSnapshot();
    const h1 = cur.fighters.find((f) => f.id === 'h1')!;
    const cannons = (cur.mapProps ?? []).filter((p) => p.kind === 'cannon');
    const cannon = cannons.sort(
      (a, b) => Math.hypot(a.x - h1.x, a.z - h1.z) - Math.hypot(b.x - h1.x, b.z - h1.z),
    )[0];
    if (cannon) {
      const dx = cannon.x - h1.x;
      const dz = cannon.z - h1.z;
      const d = Math.hypot(dx, dz) || 1;
      krakenSim.setInput(
        'h1',
        makeInput({
          moveX: d > 0.7 ? dx / d : 0,
          moveZ: d > 0.7 ? dz / d : 0,
          sprint: d > 1.8,
          grab: d <= 1.45 && i % 6 === 0,
        }),
      );
    }
    krakenSim.step(PHYSICS.FIXED_DT);
    const snap = krakenSim.flushSnapshot();
    assertFiniteSnapshot(snap, `kraken@${i}`);
    if (snap.events.some((e) => e.type === 'cannon')) sawCannonFire = true;
    if (snap.boss?.action === 'stunned' && snap.boss.stunnedTimer > 1.5) {
      sawKrakenStun = true;
      break;
    }
  }
  assert.ok(sawCannonFire, 'kraken: pirate cannon must fire');
  assert.ok(sawKrakenStun, 'kraken: pirate cannonball must stun kraken');
  krakenSim.dispose();

  // C. Boss 3: mecha_void on blackhole + reflectable boss_orb Perfect Parry (140 dmg + 3.5s stun)
  const voidSim = new GameSimulation({
    map: 'blackhole',
    targetScore: 1,
    gameMode: 'boss_raid',
    bossId: 'mecha_void',
    roster: [
      { id: 'h1', name: 'ParryAce', animal: 'dino', isBot: false, color: '#ffca3a' },
      { id: 'h2', name: 'Wingman', animal: 'husky', isBot: false, color: '#9b5de5' },
    ],
    customRules: {
      ...DEFAULT_CUSTOM_RULES,
      weaponRate: 'off',
      enableChaos: false,
      enablePoisonFog: false,
    },
  });
  assert.equal(voidSim.getSnapshot().map, 'blackhole');
  assert.equal(voidSim.getSnapshot().boss?.id, 'mecha_void');

  let sawOrbSpawn = false;
  let sawOrbReflect = false;
  let sawVoidStun = false;
  let voidHpBeforeReflect = BOSSES.mecha_void.maxHp;
  let guardHold1 = 0;
  let guardHold2 = 0;
  let guardCd1 = 0;
  let guardCd2 = 0;

  for (let i = 0; i < 900; i++) {
    const cur = voidSim.getSnapshot();
    const h1 = cur.fighters.find((f) => f.id === 'h1')!;
    const h2 = cur.fighters.find((f) => f.id === 'h2')!;
    const orb = cur.projectiles?.find((p) => p.kind === 'boss_orb' && !p.reflected);
    const reflectedOrb = cur.projectiles?.find((p) => p.kind === 'boss_orb' && p.reflected);
    if (orb) sawOrbSpawn = true;
    if (reflectedOrb) sawOrbReflect = true;
    if (!sawOrbReflect) {
      voidHpBeforeReflect = cur.boss?.hp ?? voidHpBeforeReflect;
    }

    if (guardCd1 > 0) guardCd1--;
    if (guardCd2 > 0) guardCd2--;
    if (orb) {
      const d1 = Math.hypot(orb.x - h1.x, orb.z - h1.z);
      const d2 = Math.hypot(orb.x - h2.x, orb.z - h2.z);
      if (guardHold1 === 0 && guardCd1 === 0 && d1 <= 2.35) {
        guardHold1 = 9;
        guardCd1 = 18;
      }
      if (guardHold2 === 0 && guardCd2 === 0 && d2 <= 2.35) {
        guardHold2 = 9;
        guardCd2 = 18;
      }
    }
    const guard1 = guardHold1 > 0;
    const guard2 = guardHold2 > 0;
    if (guardHold1 > 0) guardHold1--;
    if (guardHold2 > 0) guardHold2--;

    const targetPos = (f: FighterSnapshot, tx: number, tz: number, needGuard: boolean): PlayerInput => {
      const dx = tx - f.x;
      const dz = tz - f.z;
      const d = Math.hypot(dx, dz) || 1;
      const laserDanger = Boolean(cur.boss?.telegraphs.some((t) => t.kind === 'laser' && t.danger));
      return makeInput({
        moveX: !needGuard && d > 0.9 ? dx / d : 0,
        moveZ: !needGuard && d > 0.9 ? dz / d : 0,
        jump: !needGuard && laserDanger && i % 24 === 0,
        guard: needGuard,
      });
    };

    voidSim.setInput('h1', targetPos(h1, 4.4, 0, guard1));
    voidSim.setInput('h2', targetPos(h2, -4.4, 0, guard2));
    voidSim.step(PHYSICS.FIXED_DT);
    const snap = voidSim.flushSnapshot();
    assertFiniteSnapshot(snap, `void@${i}`);
    if (snap.events.some((e) => e.type === 'parry' && e.text?.includes('PHẢN CẦU'))) {
      sawOrbReflect = true;
    }
    if (sawOrbReflect && snap.boss?.action === 'stunned' && snap.boss.stunnedTimer >= 2.5) {
      sawVoidStun = true;
      assert.ok(
        voidHpBeforeReflect - snap.boss.hp >= 130,
        `Reflected boss_orb should deal ~140 dmg (dropped ${voidHpBeforeReflect - snap.boss.hp})`,
      );
      break;
    }
  }
  assert.ok(sawOrbSpawn, 'mecha_void: expected boss_orb projectile');
  assert.ok(sawOrbReflect, 'mecha_void: Perfect Parry must reflect boss_orb');
  assert.ok(sawVoidStun, 'mecha_void: reflected boss_orb must stun boss');
  voidSim.dispose();

  // D1. All Animal Ultimates verified cleanly in Practice Dojo (8 punches vs dummy -> +14% ultCharge each -> ult: true)
  const ultAnimalsSeen = new Set<string>();
  let sawGoldenSurge = false;
  let sawHuskyFreeze = false;
  const dojoUltSim = new GameSimulation({
    map: 'stadium',
    targetScore: 3,
    gameMode: 'dojo',
    roster: [{ id: 'ult_tester', name: 'UltCorgi', animal: 'corgi', isBot: false, color: '#ff595e' }],
    customRules: {
      ...DEFAULT_CUSTOM_RULES,
      weaponRate: 'off',
      enableChaos: false,
      enablePoisonFog: false,
      enableUltimates: true,
    },
  });
  for (const animal of ANIMAL_IDS) {
    dojoUltSim.resetMatch({
      roster: [{ id: 'ult_tester', name: ULTIMATES[animal].name, animal, isBot: false, color: '#ff595e' }],
    });
    let popped = false;
    for (let tick = 0; tick < 960; tick++) {
      const cur = dojoUltSim.getSnapshot();
      const me = cur.fighters.find((f) => f.id === 'ult_tester')!;
      const dummy =
        cur.fighters.find((f) => f.isDummy && f.alive && f.action !== 'ko' && f.invulnTimer <= 0) ??
        cur.fighters.find((f) => f.isDummy && f.alive && f.action !== 'ko') ??
        cur.fighters.find((f) => f.isDummy)!;
      const dx = (dummy?.x ?? 0) - me.x;
      const dz = (dummy?.z ?? 0) - me.z;
      const d = Math.hypot(dx, dz) || 1;
      const readyUlt = (me.ultCharge ?? 0) >= 100;
      dojoUltSim.setInput(
        'ult_tester',
        makeInput({
          moveX: d > 1.15 ? dx / d : 0,
          moveZ: d > 1.15 ? dz / d : 0,
          sprint: d > 1.8,
          punch: !readyUlt && d <= 1.85 && tick % 8 === 0,
          ult: readyUlt && tick % 4 === 0,
        }),
      );
      dojoUltSim.step(PHYSICS.FIXED_DT);
      const after = dojoUltSim.flushSnapshot();
      assertFiniteSnapshot(after, `ult_${animal}@${tick}`);
      if (after.events.some((e) => e.type === 'ultimate' && e.actorId === 'ult_tester' && e.animal === animal)) {
        popped = true;
        ultAnimalsSeen.add(animal);
        if (animal === 'golden') {
          const selfAfter = after.fighters.find((f) => f.id === 'ult_tester');
          if (
            after.events.some((e) => e.type === 'powerup' && e.actorId === 'ult_tester') &&
            (selfAfter?.powerTimer ?? 0) > 1.5
          ) {
            sawGoldenSurge = true;
          }
        }
        if (animal === 'husky') {
          if (
            after.events.some((e) => e.type === 'freeze' && e.actorId === 'ult_tester') &&
            after.fighters.some((f) => f.isDummy && (f.frozenTimer ?? 0) > 1.0)
          ) {
            sawHuskyFreeze = true;
          }
        }
      }
      if (popped && after.fighters[0].ultActiveTimer === 0) break;
    }
    assert.ok(popped, `Expected animal "${animal}" to charge and trigger its Ultimate`);
  }
  dojoUltSim.dispose();
  assert.equal(ultAnimalsSeen.size, ANIMAL_IDS.length, `All ${ANIMAL_IDS.length} Animal Ultimates must trigger`);
  assert.ok(sawGoldenSurge, 'golden Ultimate must trigger heroic speed/power surge');
  assert.ok(sawHuskyFreeze, 'husky Ultimate must emit blizzard freeze shockwave on nearby foes');

  // D2. Boss Defeat ('bossDefeat' + match_end) with 4 fighters raiding magma_rex
  const raidAnimals = ANIMAL_IDS.slice(0, 4);
  const defeatSim = new GameSimulation({
    map: 'volcano',
    targetScore: 1,
    gameMode: 'boss_raid',
    bossId: 'magma_rex',
    roster: raidAnimals.map((animal, idx) => ({
      id: `raid_${animal}`,
      name: ULTIMATES[animal].name,
      animal,
      isBot: false,
      color: ['#ff595e', '#ffca3a', '#8ac926', '#1982c4'][idx],
    })),
    customRules: {
      ...DEFAULT_CUSTOM_RULES,
      weaponRate: 'off',
      enableChaos: false,
      enablePoisonFog: false,
      enableUltimates: true,
    },
  });
  let sawBossDefeat = false;
  for (let tick = 0; tick < 2400; tick++) {
    const cur = defeatSim.getSnapshot();
    const b = cur.boss!;
    for (let idx = 0; idx < raidAnimals.length; idx++) {
      const fid = `raid_${raidAnimals[idx]}`;
      const f = cur.fighters.find((ft) => ft.id === fid);
      if (!f || !f.alive || f.action === 'downed') continue;
      const ang = (idx * Math.PI * 2) / 4;
      const tx = b.x + Math.cos(ang) * 2.25;
      const tz = b.z + Math.sin(ang) * 2.25;
      const dx = tx - f.x;
      const dz = tz - f.z;
      const dist = Math.hypot(dx, dz) || 1;
      const bDist = Math.hypot(b.x - f.x, b.z - f.z);
      defeatSim.setInput(
        fid,
        makeInput({
          moveX: dist > 0.6 ? dx / dist : bDist > 2.4 ? (b.x - f.x) / bDist : 0,
          moveZ: dist > 0.6 ? dz / dist : bDist > 2.4 ? (b.z - f.z) / bDist : 0,
          jump: bDist > 2.6 && bDist < 4.8 && f.y < 1.25 && tick % 18 === idx * 2,
          punch: bDist <= 4.4 && tick % 9 === idx % 3,
          ult: (f.ultCharge ?? 0) >= 100,
        }),
      );
    }
    defeatSim.step(PHYSICS.FIXED_DT);
    const after = defeatSim.flushSnapshot();
    assertFiniteSnapshot(after, `defeat@${tick}`);
    if (after.events.some((e) => e.type === 'bossDefeat')) sawBossDefeat = true;
    if (sawBossDefeat && after.phase === 'match_end') break;
  }
  assert.ok(sawBossDefeat, 'Boss Raid must kill magma_rex and emit bossDefeat');
  assert.equal(defeatSim.getSnapshot().phase, 'match_end', 'bossDefeat must conclude boss_raid match');
  assert.equal(defeatSim.getSnapshot().boss?.action, 'defeated');
  defeatSim.dispose();

  // Verify enableUltimates: false disables ultCharge gain
  const noUltSim = new GameSimulation({
    map: 'volcano',
    targetScore: 1,
    gameMode: 'boss_raid',
    bossId: 'magma_rex',
    roster: makeRoster(2, 0),
    customRules: {
      ...DEFAULT_CUSTOM_RULES,
      weaponRate: 'off',
      enableChaos: false,
      enablePoisonFog: false,
      enableUltimates: false,
    },
  });
  for (let i = 0; i < 180; i++) {
    const s = noUltSim.getSnapshot();
    const f1 = s.fighters[0];
    const b = s.boss!;
    const dx = b.x - f1.x;
    const dz = b.z - f1.z;
    const d = Math.hypot(dx, dz) || 1;
    noUltSim.setInput(
      f1.id,
      makeInput({
        moveX: d > 2.2 ? dx / d : 0,
        moveZ: d > 2.2 ? dz / d : 0,
        jump: d > 2.6 && d < 4.8 && f1.y < 1.25 && i % 16 === 0,
        punch: d <= 4.3 && i % 8 === 0,
        ult: true,
      }),
    );
    noUltSim.step(PHYSICS.FIXED_DT);
    const ev = noUltSim.flushSnapshot();
    assert.ok(!ev.events.some((e) => e.type === 'ultimate'), 'enableUltimates: false must block Ultimates');
    assert.equal(ev.fighters[0].ultCharge ?? 0, 0, 'enableUltimates: false must keep ultCharge at 0');
  }
  noUltSim.dispose();

  // E. Gauntlet (obstacle_race) + glassBreak + raceCheckpoint + raceFinish
  const raceSim = new GameSimulation({
    map: 'gauntlet',
    targetScore: 1,
    gameMode: 'obstacle_race',
    roster: [
      { id: 'racer1', name: 'Runner', animal: 'golden', isBot: false, color: '#ff595e' },
      { id: 'racer2', name: 'GlassTester', animal: 'corgi', isBot: false, color: '#1982c4' },
    ],
    customRules: {
      ...DEFAULT_CUSTOM_RULES,
      weaponRate: 'off',
      enableChaos: false,
      enablePoisonFog: false,
    },
  });
  assert.equal(raceSim.getSnapshot().map, 'gauntlet');
  let sawGlassBreak = false;
  let sawCheckpoint = false;
  let sawFinish = false;
  for (let i = 0; i < 3000; i++) {
    const cur = raceSim.getSnapshot();
    if (cur.phase !== 'playing') break;
    const r1 = cur.fighters.find((f) => f.id === 'racer1')!;
    const r2 = cur.fighters.find((f) => f.id === 'racer2')!;

    // Align r1 onto next solid glass pane (braking slightly before side-switching across rows so all 64 glass layouts clear cleanly)
    let mx1 = 0;
    let mz1 = -1;
    let jump1 = false;
    let sprint1 = r1.stamina > 22 && !r1.exhausted;
    if (r1.z < -5.5 && r1.z > -22.5 && cur.destructibleTiles) {
      const curSolid = cur.destructibleTiles.find(
        (t) => t.glass && !t.broken && t.maxHp > 10 && Math.abs(t.z - r1.z) <= 1.25,
      );
      const nextSolid = cur.destructibleTiles
        .filter((t) => t.glass && !t.broken && t.maxHp > 10 && t.z < r1.z - 0.85)
        .sort((a, b) => b.z - a.z)[0];
      if (curSolid && nextSolid && Math.sign(curSolid.x) !== Math.sign(nextSolid.x)) {
        const launchX = Math.sign(curSolid.x) * 0.85;
        if (Math.abs(r1.x - launchX) > 0.6 || r1.z > curSolid.z + 0.1) {
          mx1 = Math.abs(launchX - r1.x) > 0.2 ? Math.sign(launchX - r1.x) * 0.85 : 0;
          mz1 = r1.z > curSolid.z - 0.3 ? -0.45 : 0;
          sprint1 = false;
        } else {
          const dx = nextSolid.x - r1.x;
          const dz = nextSolid.z - r1.z;
          const dl = Math.hypot(dx, dz) || 1;
          mx1 = dx / dl;
          mz1 = dz / dl;
          jump1 = true;
        }
      } else if (nextSolid) {
        const dx = nextSolid.x - r1.x;
        const dz = nextSolid.z - r1.z;
        const dl = Math.hypot(dx, dz) || 1;
        mx1 = dx / dl;
        mz1 = dz / dl;
        if (r1.z - nextSolid.z <= 2.25 && r1.z - nextSolid.z >= 1.15) {
          jump1 = true;
        }
      } else if (curSolid) {
        const dx = curSolid.x - r1.x;
        mx1 = Math.abs(dx) > 0.2 ? Math.sign(dx) * 0.5 : 0;
        mz1 = -1;
        if (r1.z <= curSolid.z - 0.3) jump1 = true;
      }
    } else {
      const nextSolid = cur.destructibleTiles
        ?.filter((t) => t.glass && !t.broken && t.maxHp > 10 && t.z < r1.z - 0.7)
        .sort((a, b) => b.z - a.z)[0];
      let goalX = r1.z <= -22.2 || r1.z >= -3.5 ? 0 : r1.x;
      if (r1.z < -3.5 && r1.z >= -7.5 && nextSolid) {
        goalX = nextSolid.x;
      } else if (r1.z < 8.5 && r1.z > -3.5) {
        goalX = Math.sin(i * 0.05) * 1.2;
      }
      const dx = goalX - r1.x;
      mx1 = Math.abs(dx) > 0.2 ? Math.sign(dx) * 0.85 : 0;
      mz1 = -1;
      const nearObs = (r1.z >= 21.2 && r1.z <= 23.0) || (r1.z >= 15.2 && r1.z <= 17.0);
      const edge =
        (r1.z <= 27.7 && r1.z >= 26.8) ||
        (r1.z <= 11.7 && r1.z >= 10.8) ||
        (r1.z <= -4.65 && r1.z >= -5.6) ||
        (r1.z <= -29.3 && r1.z >= -30.5);
      jump1 = nearObs || edge;
    }
    raceSim.setInput(
      'racer1',
      makeInput({
        moveX: mx1,
        moveZ: mz1,
        sprint: sprint1,
        jump: r1.grounded && jump1,
      }),
    );

    // Steer r2 onto the nearest fragile glass pane (managing stamina cleanly so r2 never hits exhaustion)
    if (!sawGlassBreak && cur.destructibleTiles) {
      const fragile = cur.destructibleTiles
        .filter((t) => t.glass && !t.broken && t.maxHp === 1)
        .sort((a, b) => b.z - a.z)[0];
      if (fragile) {
        const dx2 = fragile.x - r2.x;
        const dz2 = fragile.z - r2.z;
        const d2 = Math.hypot(dx2, dz2) || 1;
        const gapJump2 =
          (r2.z <= 27.7 && r2.z >= 26.8) ||
          (r2.z <= 11.7 && r2.z >= 10.8) ||
          (r2.z <= -4.65 && r2.z >= -5.6) ||
          Math.abs(r2.z - 21.0) < 1.8 ||
          Math.abs(r2.z - 15.0) < 1.8;
        raceSim.setInput(
          'racer2',
          makeInput({
            moveX: dx2 / d2,
            moveZ: dz2 / d2,
            sprint: r2.stamina > 22 && !r2.exhausted,
            jump: r2.grounded && gapJump2,
          }),
        );
      }
    } else {
      raceSim.setInput('racer2', makeInput());
    }

    raceSim.step(PHYSICS.FIXED_DT);
    const snap = raceSim.flushSnapshot();
    assertFiniteSnapshot(snap, `gauntlet@${i}`);
    for (const ev of snap.events) {
      if (ev.type === 'glassBreak') sawGlassBreak = true;
      if (ev.type === 'raceCheckpoint') sawCheckpoint = true;
      if (ev.type === 'raceFinish') sawFinish = true;
    }
    if (sawGlassBreak && sawCheckpoint && sawFinish) break;
  }
  const r1End = raceSim.getSnapshot().fighters.find((f) => f.id === 'racer1')!;
  assert.ok(sawGlassBreak, 'gauntlet: expected glassBreak event on fragile glass pane');
  assert.ok(sawCheckpoint, 'gauntlet: expected raceCheckpoint events');
  assert.ok(
    sawFinish,
    `gauntlet: expected raceFinish event at finish arch (r1 at x=${r1End.x},y=${r1End.y},z=${r1End.z},prog=${r1End.raceProgress},alive=${r1End.alive})`,
  );
  raceSim.dispose();

  // F. Sky Tower: 27 destructible tiles & tileBreak
  const towerSim = new GameSimulation({
    map: 'sky_tower',
    targetScore: 2,
    gameMode: 'brawl',
    roster: makeRoster(2, 2),
    customRules: {
      ...DEFAULT_CUSTOM_RULES,
      weaponRate: 'off',
      enableChaos: false,
      enablePoisonFog: false,
    },
  });
  const towerInit = towerSim.getSnapshot();
  assert.equal(towerInit.destructibleTiles?.length, 27);
  let sawTileBreak = false;
  for (let i = 0; i < 420; i++) {
    const f = towerSim.getSnapshot().fighters[0];
    const d = Math.hypot(f.x, f.z) || 1;
    towerSim.setInput(
      f.id,
      makeInput({
        moveX: d > 0.6 ? -f.x / d : 0,
        moveZ: d > 0.6 ? -f.z / d : 0,
        dropkick: i % 40 === 10,
      }),
    );
    towerSim.step(PHYSICS.FIXED_DT);
    const s = towerSim.flushSnapshot();
    assertFiniteSnapshot(s, `sky_tower@${i}`);
    if (s.events.some((e) => e.type === 'tileBreak')) {
      sawTileBreak = true;
      assert.ok((s.destructibleTiles?.filter((t) => t.broken).length ?? 0) >= 1);
      break;
    }
  }
  assert.ok(sawTileBreak, 'sky_tower: standing/fighting must break destructible floor tiles');
  towerSim.dispose();

  // G. Custom Map Definition: colliders, spawn, jump_pad, cannon
  const testCustomMap: CustomMapDefinition = {
    id: 'verify_custom_1',
    name: 'Trạm Vũ Trụ',
    theme: 'space',
    pieces: [
      { id: 'c_isl', kind: 'island', x: 0, y: 0, z: 0 },
      { id: 'c_ice', kind: 'ice', x: 5.5, y: 0, z: 0 },
      { id: 'c_pad', kind: 'jump_pad', x: 0, y: 0, z: 2.2 },
      { id: 'c_can', kind: 'cannon', x: -3.2, y: 0, z: 0, rotY: Math.PI / 2 },
      { id: 'c_sp1', kind: 'spawn', x: 0, y: 0.8, z: -2.0 },
    ],
  };
  const customSim = new GameSimulation({
    map: 'custom',
    targetScore: 2,
    gameMode: 'brawl',
    customMap: testCustomMap,
    roster: makeRoster(2, 0),
    customRules: {
      ...DEFAULT_CUSTOM_RULES,
      weaponRate: 'off',
      enableChaos: false,
      enablePoisonFog: false,
    },
  });
  const cInit = customSim.getSnapshot();
  assert.equal(cInit.map, 'custom');
  assert.equal(cInit.hazard.map, 'custom');
  if (cInit.hazard.map === 'custom') {
    assert.equal(cInit.hazard.theme, 'space');
  }
  assert.equal(cInit.customMap?.id, 'verify_custom_1');
  let sawCustomJumpPad = false;
  let sawCustomCannon = false;
  for (let i = 0; i < 360; i++) {
    const s = customSim.getSnapshot();
    const f1 = s.fighters[0];
    const target = !sawCustomJumpPad ? { x: 0, z: 2.2 } : { x: -3.2, z: 0 };
    const dx = target.x - f1.x;
    const dz = target.z - f1.z;
    const d = Math.hypot(dx, dz) || 1;
    customSim.setInput(
      f1.id,
      makeInput({
        moveX: d > 0.45 ? dx / d : 0,
        moveZ: d > 0.45 ? dz / d : 0,
        grab: sawCustomJumpPad && d <= 1.4 && i % 6 === 0,
      }),
    );
    customSim.step(PHYSICS.FIXED_DT);
    const evSnap = customSim.flushSnapshot();
    assertFiniteSnapshot(evSnap, `custom@${i}`);
    if (evSnap.events.some((e) => e.type === 'jumpPad')) sawCustomJumpPad = true;
    if (evSnap.events.some((e) => e.type === 'cannon')) sawCustomCannon = true;
    if (sawCustomJumpPad && sawCustomCannon) break;
  }
  assert.ok(sawCustomJumpPad, 'custom map: jump_pad piece must launch fighter');
  assert.ok(sawCustomCannon, 'custom map: cannon piece must fire cannonball');
  customSim.dispose();

  console.log(
    `   ✓ Wave 4B Season 2.0 (3 Bosses, Perfect Parry boss_orb, Revive, ${ANIMAL_IDS.length} Ultimates, Gauntlet Race, Sky Tower, Custom Map) verified.`,
  );
}

function verifyWave8BNorthPoleAndAwards(): void {
  console.log('2h. Verifying Wave 8B (north_pole hearth/conveyors/blizzard/sleighDrop + extended matchStats & MVP awards)...');

  // 1) Collider geometry (courtyard y=0, hearth plinth y=0.25, center firebox pillar r=0.72) + opposing conveyors + blizzard vs hearth + sleighDrop
  const npSim = new GameSimulation({
    map: 'north_pole',
    targetScore: 1,
    gameMode: 'brawl',
    roster: [
      { id: 'np_cold', name: 'ColdTest', animal: 'golden', isBot: false, color: '#ff595e' },
      { id: 'np_warm', name: 'WarmTest', animal: 'husky', isBot: false, color: '#38bdf8' },
    ],
    customRules: {
      ...DEFAULT_CUSTOM_RULES,
      weaponRate: 'off',
      enableChaos: false,
      enablePoisonFog: false,
    },
  });

  // Settle on courtyard (top y=0 -> sphere center y ~ FIGHTER_RADIUS 0.55)
  for (let i = 0; i < 45; i++) npSim.step(PHYSICS.FIXED_DT);
  const settled = npSim.getSnapshot();
  assert.equal(settled.hazard.map, 'north_pole');
  const fCold0 = settled.fighters.find((f) => f.id === 'np_cold')!;
  assert.ok(Math.abs(fCold0.y - PHYSICS.FIGHTER_RADIUS) < 0.12, `Expected courtyard ground y~0.55, got ${fCold0.y}`);

  // Walk np_warm toward center (0, 0): must settle onto raised hearth plinth (top y=0.25 -> sphere y ~ 0.80) and be blocked by 0.72m firebox pillar
  for (let i = 0; i < 150; i++) {
    const cur = npSim.getSnapshot().fighters.find((f) => f.id === 'np_warm')!;
    const d = Math.hypot(cur.x, cur.z) || 1;
    npSim.setInput(
      'np_warm',
      makeInput({
        moveX: -cur.x / d,
        moveZ: -cur.z / d,
      }),
    );
    npSim.step(PHYSICS.FIXED_DT);
  }
  const onPlinth = npSim.getSnapshot().fighters.find((f) => f.id === 'np_warm')!;
  const plinthDist = Math.hypot(onPlinth.x, onPlinth.z);
  assert.ok(plinthDist >= 1.05 && plinthDist <= 2.6, `Expected hearth pillar to block center at r~1.27, got r=${plinthDist}`);
  assert.ok(Math.abs(onPlinth.y - (0.25 + PHYSICS.FIGHTER_RADIUS)) < 0.15, `Expected hearth plinth y~0.80, got ${onPlinth.y}`);

  // Run opposing North/South conveyor test: walk np_cold onto South belt (z=+6.3) and np_warm onto North belt (z=-6.3)
  npSim.resetMatch();
  for (let i = 0; i < 40; i++) npSim.step(PHYSICS.FIXED_DT);
  for (let i = 0; i < 180; i++) {
    const s = npSim.getSnapshot();
    const fc = s.fighters.find((f) => f.id === 'np_cold')!;
    const fw = s.fighters.find((f) => f.id === 'np_warm')!;
    const dcZ = 6.3 - fc.z;
    const dwZ = -6.3 - fw.z;
    npSim.setInput('np_cold', makeInput({ moveX: -fc.x * 0.25, moveZ: Math.abs(dcZ) > 0.35 ? Math.sign(dcZ) : 0 }));
    npSim.setInput('np_warm', makeInput({ moveX: -fw.x * 0.25, moveZ: Math.abs(dwZ) > 0.35 ? Math.sign(dwZ) : 0 }));
    npSim.step(PHYSICS.FIXED_DT);
  }
  // Coast with zero player input on both belts -> opposing X velocities!
  for (let i = 0; i < 45; i++) {
    npSim.setInput('np_cold', makeInput());
    npSim.setInput('np_warm', makeInput());
    npSim.step(PHYSICS.FIXED_DT);
  }
  const beltSnap = npSim.getSnapshot();
  const fcBelt = beltSnap.fighters.find((f) => f.id === 'np_cold')!;
  const fwBelt = beltSnap.fighters.find((f) => f.id === 'np_warm')!;
  assert.ok(
    fcBelt.vx * fwBelt.vx < -0.5,
    `Expected opposing North/South conveyor belts on north_pole (fc.vx=${fcBelt.vx}, fw.vx=${fwBelt.vx})`,
  );

  // Move np_cold outside hearth (x=7.5, z=0) and np_warm inside hearth (x=2.2, z=0), advance through sleighDrop (14s) and blizzard (18s -> chill freeze)
  npSim.resetMatch();
  for (let i = 0; i < 40; i++) npSim.step(PHYSICS.FIXED_DT);
  let sawSleighActive = false;
  let sawSleighDrop = false;
  let sawBlizzard = false;
  let sawBlizzardFreeze = false;
  let sawHearthWarm = false;
  let chilledPeakOutside = 0;
  let movedIntoHearthToWarm = false;

  for (let tick = 0; tick < 2400; tick++) {
    const cur = npSim.getSnapshot();
    const fc = cur.fighters.find((f) => f.id === 'np_cold')!;
    const fw = cur.fighters.find((f) => f.id === 'np_warm')!;
    const haz = cur.hazard.map === 'north_pole' ? cur.hazard : null;

    if (haz?.sleighActive) sawSleighActive = true;
    if (haz?.blizzardActive) sawBlizzard = true;

    // Warm fighter stays safely inside hearthRadius (2.2, 0)
    const dwx = 2.2 - fw.x;
    const dwz = 0 - fw.z;
    const dw = Math.hypot(dwx, dwz) || 1;
    npSim.setInput(
      'np_warm',
      makeInput({ moveX: dw > 0.35 ? dwx / dw : 0, moveZ: dw > 0.35 ? dwz / dw : 0 }),
    );

    // Cold fighter stands outside hearth at (7.5, 0) until frozen once by blizzard, then runs into hearth (2.2, 1.6) to melt chill & trigger hearthWarm!
    const targetColdX = movedIntoHearthToWarm ? 2.2 : 7.5;
    const targetColdZ = movedIntoHearthToWarm ? 1.6 : 0;
    const dcx = targetColdX - fc.x;
    const dcz = targetColdZ - fc.z;
    const dc = Math.hypot(dcx, dcz) || 1;
    npSim.setInput(
      'np_cold',
      makeInput({ moveX: dc > 0.45 ? dcx / dc : 0, moveZ: dc > 0.45 ? dcz / dc : 0 }),
    );

    npSim.step(PHYSICS.FIXED_DT);
    const evSnap = npSim.flushSnapshot();
    assertFiniteSnapshot(evSnap, `north_pole@${tick}`);
    const fcAfter = evSnap.fighters.find((f) => f.id === 'np_cold')!;
    const fwAfter = evSnap.fighters.find((f) => f.id === 'np_warm')!;
    if ((fcAfter.chillProgress ?? 0) > chilledPeakOutside) {
      chilledPeakOutside = fcAfter.chillProgress ?? 0;
    }
    assert.equal(fwAfter.chillProgress ?? 0, 0, 'Fighter inside hearthRadius must stay warm (chillProgress=0)');

    for (const ev of evSnap.events) {
      if (ev.type === 'sleighDrop') sawSleighDrop = true;
      if (ev.type === 'freeze' && ev.targetId === 'np_cold') {
        sawBlizzardFreeze = true;
        movedIntoHearthToWarm = true;
      }
      if (ev.type === 'hearthWarm' && ev.actorId === 'np_cold') {
        sawHearthWarm = true;
      }
    }
    if (sawSleighActive && sawSleighDrop && sawBlizzard && sawBlizzardFreeze && sawHearthWarm) break;
  }

  assert.ok(sawSleighActive, 'north_pole: Santa sleigh must sweep across map');
  assert.ok(sawSleighDrop, 'north_pole: sleigh midpoint must emit sleighDrop and drop gifts');
  assert.ok(sawBlizzard, 'north_pole: blizzardActive must trigger after 18s');
  assert.ok(chilledPeakOutside > 0.5 && sawBlizzardFreeze, 'north_pole: blizzard outside hearth must chill and freeze fighter');
  assert.ok(sawHearthWarm, 'north_pole: entering hearth while chilled must melt chill and emit hearthWarm');
  assert.ok(npSim.getSnapshot().crates.length >= 2 || npSim.getSnapshot().weapons.length >= 1, 'north_pole: sleighDrop must spawn crates/weapon');
  npSim.dispose();

  // 2) Guaranteed fallback award ('Ngôi Sao Giáng Sinh') on clean zero-action win + funny awards on crate break
  const awSim = new GameSimulation({
    map: 'north_pole',
    targetScore: 1,
    gameMode: 'brawl',
    roster: makeRoster(2, 0),
    customRules: {
      ...DEFAULT_CUSTOM_RULES,
      weaponRate: 'off',
      enableChaos: false,
      enablePoisonFog: false,
    },
  });
  for (let i = 0; i < 40; i++) awSim.step(PHYSICS.FIXED_DT);
  for (let i = 0; i < 240; i++) {
    awSim.setInput('human_2', makeInput({ moveX: 1, moveZ: 0, sprint: true }));
    awSim.step(PHYSICS.FIXED_DT);
    if (awSim.getSnapshot().phase === 'match_end') break;
  }
  const awEnd = awSim.getSnapshot();
  assert.equal(awEnd.phase, 'match_end');
  assert.ok((awEnd.awards?.length ?? 0) >= 1, 'match_end must always expose at least 1 MVP award (fallback Ngôi Sao Sàn Đấu)');
  assert.equal(awEnd.awards?.[0]?.title, 'Ngôi Sao Sàn Đấu');
  assert.ok(awEnd.matchStats?.['human_1'] && 'cratesBroken' in awEnd.matchStats['human_1']);
  assert.ok('freezes' in awEnd.matchStats['human_1'] && 'ultsUsed' in awEnd.matchStats['human_1']);
  awSim.dispose();

  console.log(
    '   ✓ Wave 8B (north_pole hearth/conveyors/blizzard/sleighDrop, extended matchStats & MVP awards) verified.',
  );
}

function verifyWave10B10PlayerAndControls(): void {
  console.log(
    '2i. Verifying Wave 10B (17x10=170 spawns over solid ground, 10P stress across 5 arenas + 5v5 teams + Boss HP scaling + buffers/turnaround/auto-aim)...',
  );

  // 1) Verify ALL 17 x 10 = 170 spawn points land cleanly over solid ArenaBuilder ground
  let verifiedSpawns = 0;
  for (const mapId of Object.keys(MAPS) as MapId[]) {
    const meta = MAPS[mapId];
    assert.equal(meta.spawnPoints.length, 10, `Map "${mapId}" must define 10 spawnPoints`);
    const world = new CANNON.World();
    const fMat = new CANNON.Material('fighter');
    const wMat = new CANNON.Material('weapon');
    const arena = buildArena(world, mapId, fMat, wMat, { isSoccerMode: mapId === 'stadium' });
    meta.spawnPoints.forEach(([sx, sy, sz], idx) => {
      assert.ok(
        arena.isOverSafeGround(sx, sz, 0.45),
        `Spawn ${mapId}[${idx}] (${sx},${sy},${sz}) must be over safe ground`,
      );
      const surfY = arena.getSurfaceY(sx, sz);
      assert.ok(surfY !== null && sy >= surfY + 0.5, `Spawn ${mapId}[${idx}] surfaceY check failed (surfY=${surfY}, sy=${sy})`);
      assert.equal(arena.getEliminationType(sy), null, `Spawn ${mapId}[${idx}] must not trigger immediate elimination`);
      verifiedSpawns += 1;
    });
    arena.dispose();
  }
  assert.equal(verifiedSpawns, 170, 'Expected 170 validated spawn points across 17 maps');

  // 2) 10-Fighter Stress Simulation Test across north_pole, pirate, submarine, stadium (5v5), and plaza for 320 ticks
  const stressMaps: Array<{ map: MapId; gameMode: 'brawl' | 'teams' | 'plaza' }> = [
    { map: 'north_pole', gameMode: 'brawl' },
    { map: 'studio', gameMode: 'brawl' },
    { map: 'pirate', gameMode: 'teams' },
    { map: 'submarine', gameMode: 'brawl' },
    { map: 'stadium', gameMode: 'teams' },
    { map: 'plaza', gameMode: 'plaza' },
  ];
  for (const cfg of stressMaps) {
    const roster10 = makeRoster(2, 8);
    assert.equal(roster10.length, 10);
    const sim10 = new GameSimulation({
      map: cfg.map,
      gameMode: cfg.gameMode,
      targetScore: 3,
      roster: roster10,
      customRules: {
        ...DEFAULT_CUSTOM_RULES,
        weaponRate: 'normal',
        enablePoisonFog: false,
      },
    });
    const init10 = sim10.getSnapshot();
    assert.equal(init10.fighters.length, 10, `${cfg.map}: expected 10 active fighters`);
    if (cfg.gameMode === 'teams') {
      const reds = init10.fighters.filter((f) => f.team === 'red');
      const blues = init10.fighters.filter((f) => f.team === 'blue');
      assert.equal(reds.length, 5, `${cfg.map} teams: expected 5 Red fighters`);
      assert.equal(blues.length, 5, `${cfg.map} teams: expected 5 Blue fighters`);
      if (cfg.map === 'stadium' || cfg.map === 'pirate') {
        assert.ok(reds.every((f) => f.x < 0), `${cfg.map}: all 5 Red fighters must spawn on West side`);
        assert.ok(blues.every((f) => f.x > 0), `${cfg.map}: all 5 Blue fighters must spawn on East side`);
      }
    }

    for (let tick = 0; tick < 320; tick++) {
      sim10.setInput('human_1', makeInput({ moveX: Math.sin(tick * 0.05) * 0.6, punch: tick % 25 === 0 }));
      sim10.setInput('human_2', makeInput({ moveZ: Math.cos(tick * 0.05) * 0.6, jump: tick % 50 === 0 }));
      sim10.step(PHYSICS.FIXED_DT);
      const snap = sim10.flushSnapshot();
      assertFiniteSnapshot(snap, `10p_${cfg.map}@${tick}`);
      // Zero tick-1 / spawn-grace fallouts during initial 45 ticks (0.75s)
      if (tick === 45) {
        const alive45 = snap.fighters.filter((f) => f.alive).length;
        assert.equal(alive45, 10, `${cfg.map}: expected all 10 fighters alive after spawn grace (got ${alive45})`);
      }
    }
    sim10.dispose();
  }

  // 3) 10-Player Boss Raid HP Scaling check
  const boss4Sim = new GameSimulation({
    map: 'volcano',
    gameMode: 'boss_raid',
    bossId: 'magma_rex',
    targetScore: 1,
    roster: makeRoster(4, 0),
  });
  const boss10Sim = new GameSimulation({
    map: 'volcano',
    gameMode: 'boss_raid',
    bossId: 'magma_rex',
    targetScore: 1,
    roster: makeRoster(2, 8),
  });
  assert.equal(boss4Sim.getSnapshot().boss?.maxHp, BOSSES.magma_rex.maxHp);
  const expectedBoss10Hp = Math.round(BOSSES.magma_rex.maxHp * (1 + 0.16 * 6));
  assert.equal(
    boss10Sim.getSnapshot().boss?.maxHp,
    expectedBoss10Hp,
    `Expected 10P Boss HP=${expectedBoss10Hp}`,
  );
  boss4Sim.dispose();
  boss10Sim.dispose();

  // 4) Office Combat Feel checks: 110ms jump buffer (no mid-air double jump), 120ms punch buffer, 1.42x turnaround, +/-22deg auto-aim
  const feelSim = new GameSimulation({
    map: 'stadium',
    targetScore: 3,
    roster: [
      { id: 'hero', name: 'OfficeHero', animal: 'corgi', isBot: false, color: '#ff595e' },
      { id: 'target', name: 'DummyBot', animal: 'croc', isBot: false, color: '#1982c4' },
    ],
    customRules: {
      ...DEFAULT_CUSTOM_RULES,
      weaponRate: 'off',
      enableChaos: false,
      enablePoisonFog: false,
    },
  });
  for (let i = 0; i < 40; i++) feelSim.step(PHYSICS.FIXED_DT);

  // Jump once, then buffer jump 4 ticks (67ms < 110ms) before touching down -> must cleanly auto-jump right on landing!
  let midAirJumps = 0;
  feelSim.setInput('hero', makeInput({ jump: true }));
  feelSim.step(PHYSICS.FIXED_DT);
  feelSim.setInput('hero', makeInput({ jump: false }));
  let rejumpedOnLanding = false;
  let wasAirborne = true;
  let touchedGroundOnce = false;
  for (let t = 0; t < 80; t++) {
    const before = feelSim.getSnapshot().fighters[0];
    // Try double jump mid-air at tick 12 -> vy must NOT spike upward in mid-air
    const tryDouble = t === 12;
    // Buffer jump 4 ticks before expected landing around t=46 -> wait for falling y < 1.1
    const preLandBuffer = wasAirborne && !touchedGroundOnce && before.vy < -1.0 && before.y < 1.05 && before.y > 0.62;
    feelSim.setInput('hero', makeInput({ jump: tryDouble || preLandBuffer }));
    feelSim.step(PHYSICS.FIXED_DT);
    const after = feelSim.getSnapshot().fighters[0];
    if (tryDouble && after.vy > before.vy + 2.0) midAirJumps += 1;
    if (after.grounded) touchedGroundOnce = true;
    if (touchedGroundOnce && after.vy > 4.0) {
      rejumpedOnLanding = true;
      break;
    }
    wasAirborne = !after.grounded;
  }
  assert.equal(midAirJumps, 0, 'Mid-air jump press must never trigger double jump');
  assert.ok(rejumpedOnLanding, 'Pre-landing jump within 110ms buffer must trigger clean jump on landing');

  // Punch buffer (160ms): fire punch 1, tap punch 2 inside recovery window (~6 ticks = 100ms before 0.36s cooldown ends) and release -> must execute punch 2 automatically!
  for (let i = 0; i < 45; i++) {
    feelSim.setInput('hero', makeInput());
    feelSim.step(PHYSICS.FIXED_DT);
  }
  feelSim.setInput('hero', makeInput({ punch: true }));
  feelSim.step(PHYSICS.FIXED_DT);
  feelSim.setInput('hero', makeInput({ punch: false }));
  let bufferedPunchFired = false;
  for (let t = 0; t < 35; t++) {
    // Punch 1 (Jab) launches on t=0 with cooldown=0.36s (~22 ticks). Buffer tap at t=16 (6 ticks = 100ms < 160ms before expiry) and release at t=17
    feelSim.setInput('hero', makeInput({ punch: t === 16 }));
    feelSim.step(PHYSICS.FIXED_DT);
    const curSnap = feelSim.getSnapshot().fighters[0];
    if (t >= 20 && curSnap.action === 'punch' && curSnap.moveVariant === 1) {
      bufferedPunchFired = true;
      break;
    }
  }
  assert.ok(bufferedPunchFired, 'Punch pressed inside 160ms recovery buffer must execute Cross (variant 1) automatically');

  // Auto-aim + 1.42x turnaround: hero sprints East (+X), suddenly reverses West (-X) -> strong turnaround deceleration; walk close to target within +/-20deg and punch -> faces target and hits!
  feelSim.resetMatch();
  for (let i = 0; i < 40; i++) feelSim.step(PHYSICS.FIXED_DT);
  for (let i = 0; i < 30; i++) {
    feelSim.setInput('hero', makeInput({ moveX: 1, sprint: true }));
    feelSim.step(PHYSICS.FIXED_DT);
  }
  const vxBeforeTurn = feelSim.getSnapshot().fighters[0].vx;
  for (let i = 0; i < 6; i++) {
    feelSim.setInput('hero', makeInput({ moveX: -1, sprint: true }));
    feelSim.step(PHYSICS.FIXED_DT);
  }
  const vxAfterTurn = feelSim.getSnapshot().fighters[0].vx;
  assert.ok(
    vxBeforeTurn > 4.0 && vxAfterTurn < vxBeforeTurn - 2.6,
    `Turnaround must decelerate briskly (before=${vxBeforeTurn}, after6ticks=${vxAfterTurn})`,
  );

  // Walk hero near target, align slightly off-axis (~15 deg within 2.4m), tap punch -> gentle auto-aim must hit target!
  feelSim.resetMatch();
  for (let i = 0; i < 40; i++) feelSim.step(PHYSICS.FIXED_DT);
  let autoAimHit = false;
  for (let i = 0; i < 180; i++) {
    const s = feelSim.getSnapshot();
    const h = s.fighters[0];
    const tgt = s.fighters[1];
    const dx = tgt.x - h.x;
    const dz = tgt.z - h.z;
    const d = Math.hypot(dx, dz) || 1;
    // Slight 14-degree offset while closing in, then stop turning and tap punch within 2.0m
    if (d > 1.75) {
      const ang = Math.atan2(dx, dz) + 0.24;
      feelSim.setInput('hero', makeInput({ moveX: Math.sin(ang), moveZ: Math.cos(ang), sprint: true }));
    } else {
      feelSim.setInput('hero', makeInput({ punch: i % 8 === 0 }));
    }
    feelSim.step(PHYSICS.FIXED_DT);
    if (feelSim.flushSnapshot().events.some((e) => e.type === 'hit' && e.actorId === 'hero')) {
      autoAimHit = true;
      break;
    }
  }
  assert.ok(autoAimHit, 'Gentle +/-22deg auto-aim within 2.45m must connect punch on slightly off-angle target');
  feelSim.dispose();

  console.log(
    '   ✓ Wave 10B (170 spawns, 10P stress x 6 arenas incl. studio, 5v5 teams, Boss HP scale, buffers, 1.42x turnaround & +/-22deg auto-aim) verified.',
  );
}

function verifyStudioFlashAndAnimalNormalization(): void {
  console.log('2j. Verifying 6-animal roster, normalizeAnimalId fallback, and Studio Flash Trap (floor hit vs platform safe)...');

  // 1) Roster & normalizeAnimalId unit + simulation checks
  assert.deepEqual(ANIMAL_IDS, ['corgi', 'croc', 'otter', 'dino', 'golden', 'husky']);
  assert.equal(Object.keys(ANIMALS).length, ANIMAL_IDS.length);
  assert.equal(Object.keys(ULTIMATES).length, ANIMAL_IDS.length);
  assert.equal(DEFAULT_ANIMAL_ID, 'corgi');

  for (const id of ANIMAL_IDS) {
    assert.equal(isValidAnimalId(id), true, `Expected "${id}" to be valid`);
    assert.equal(normalizeAnimalId(id), id, `Expected normalizeAnimalId("${id}") to preserve valid ID`);
  }

  const removedLegacyIds = ['cat', 'duck', 'panda', 'bunny', 'shiba', 'fox', 'penguin', 'pig'];
  for (const bad of [...removedLegacyIds, '', 'unknown', null, undefined, 42, {}]) {
    assert.equal(isValidAnimalId(bad), false, `Expected "${String(bad)}" to be invalid`);
    assert.equal(
      normalizeAnimalId(bad),
      'corgi',
      `Expected normalizeAnimalId("${String(bad)}") to fall back to "corgi"`,
    );
  }
  assert.equal(normalizeAnimalId('cat', 'husky'), 'husky', 'Custom fallback should be respected');

  // GameSimulation constructor + syncPlazaRoster defensive fallback for legacy removed IDs
  const legacySim = new GameSimulation({
    map: 'studio',
    targetScore: 1,
    roster: [
      { id: 'leg_1', name: 'OldCat', animal: 'cat' as unknown as AnimalId, isBot: false, color: '#ff595e' },
      { id: 'leg_2', name: 'OldShiba', animal: 'shiba' as unknown as AnimalId, isBot: false, color: '#1982c4' },
    ],
    customRules: { ...DEFAULT_CUSTOM_RULES, weaponRate: 'off', enableChaos: false, enablePoisonFog: false },
  });
  for (let i = 0; i < 30; i++) legacySim.step(PHYSICS.FIXED_DT);
  const legSnap = legacySim.flushSnapshot();
  assertFiniteSnapshot(legSnap, 'legacy-animal-fallback');
  for (const f of legSnap.fighters) {
    assert.equal(f.animal, 'corgi', `GameSimulation must normalize legacy animal on ${f.id} to "corgi"`);
  }
  legacySim.dispose();

  const plazaNormSim = new GameSimulation({
    map: 'plaza',
    gameMode: 'plaza',
    targetScore: 1,
    roster: [{ id: 'pl_1', name: 'OldDuck', animal: 'duck' as unknown as AnimalId, isBot: false, color: '#ffca3a' }],
  });
  assert.equal(plazaNormSim.getSnapshot().fighters[0]?.animal, 'corgi');
  plazaNormSim.syncPlazaRoster([
    { id: 'pl_1', name: 'OldPanda', animal: 'panda' as unknown as AnimalId, isBot: false, color: '#ffca3a' },
    { id: 'pl_2', name: 'OldFox', animal: 'fox' as unknown as AnimalId, isBot: false, color: '#1982c4' },
  ]);
  for (const f of plazaNormSim.getSnapshot().fighters) {
    assert.equal(f.animal, 'corgi', `syncPlazaRoster must normalize legacy animal on ${f.id} to "corgi"`);
  }
  plazaNormSim.dispose();

  // 2) Studio Flash Trap: hits grounded main-floor fighters (y ~= 0.55) and spares elevated platform fighters
  const studioSim = new GameSimulation({
    map: 'studio',
    targetScore: 3,
    roster: [
      { id: 'floor_1', name: 'FloorCorgi', animal: 'corgi', isBot: false, color: '#ff595e' },
      { id: 'floor_2', name: 'FloorCroc', animal: 'croc', isBot: false, color: '#ffca3a' },
      { id: 'floor_3', name: 'FloorOtter', animal: 'otter', isBot: false, color: '#8ac926' },
      { id: 'floor_4', name: 'FloorDino', animal: 'dino', isBot: false, color: '#1982c4' },
      { id: 'side_1', name: 'SideGolden', animal: 'golden', isBot: false, color: '#9b5de5' },
      { id: 'side_2', name: 'SideHusky', animal: 'husky', isBot: false, color: '#ff7b00' },
      { id: 'plinth_1', name: 'PlinthCorgi', animal: 'corgi', isBot: false, color: '#06d6a0' },
      { id: 'step_1', name: 'StepCroc', animal: 'croc', isBot: false, color: '#ff4d94' },
    ],
    customRules: {
      ...DEFAULT_CUSTOM_RULES,
      weaponRate: 'off',
      enableChaos: false,
      enablePoisonFog: false,
    },
  });

  // Settle all 8 fighters onto their studio surfaces
  for (let i = 0; i < 60; i++) studioSim.step(PHYSICS.FIXED_DT);
  const settled = studioSim.getSnapshot();
  const sFloor = settled.fighters.find((f) => f.id === 'floor_1')!;
  const sSide = settled.fighters.find((f) => f.id === 'side_1')!;
  const sPlinth = settled.fighters.find((f) => f.id === 'plinth_1')!;
  const sStep = settled.fighters.find((f) => f.id === 'step_1')!;

  assert.ok(
    Math.abs(sFloor.y - PHYSICS.FIGHTER_RADIUS) < 0.12,
    `Expected studio floor fighter y ~= 0.55, got ${sFloor.y}`,
  );
  assert.ok(
    Math.abs(sStep.y - (0.45 + PHYSICS.FIGHTER_RADIUS)) < 0.12,
    `Expected studio low step (topY=0.45) fighter y ~= 1.00, got ${sStep.y}`,
  );
  assert.ok(
    Math.abs(sSide.y - (0.75 + PHYSICS.FIGHTER_RADIUS)) < 0.12,
    `Expected studio side block (topY=0.75) fighter y ~= 1.30, got ${sSide.y}`,
  );
  assert.ok(
    Math.abs(sPlinth.y - (1.15 + PHYSICS.FIGHTER_RADIUS)) < 0.12,
    `Expected studio rear plinth (topY=1.15) fighter y ~= 1.70, got ${sPlinth.y}`,
  );
  // Spawn[6] must not overlap btn_studio at (0, 1.15, -5.6)
  assert.ok(
    Math.hypot(sPlinth.x - 0, sPlinth.z - -5.6) > 1.2,
    `Expected studio spawn[6] to clear btn_studio at (0, -5.6), got (${sPlinth.x}, ${sPlinth.z})`,
  );

  // Also test BotAI Studio Flash evasion when grounded at y ~= 0.55 during warning
  const studioBotAi = new BotAI();
  const studioWorld = new CANNON.World();
  const studioArenaHandle = buildArena(
    studioWorld,
    'studio',
    new CANNON.Material('f'),
    new CANNON.Material('w'),
  );
  let sawBotFlashEvade = false;
  let sawFlashPhase = false;
  let sawFloorHitEvent = false;
  let sawFloorLaunch = false;
  let plinthHitByFlash = false;
  let plinthWasInsideRadius = false;

  for (let tick = 0; tick < 960; tick++) {
    const cur = studioSim.getSnapshot();
    const fl1 = cur.fighters.find((f) => f.id === 'floor_1')!;
    const pl1 = cur.fighters.find((f) => f.id === 'plinth_1')!;

    // Guide floor_1 to (-1.5, 0) cleanly inside flash circle on main floor before flash hits
    if (!sawFlashPhase) {
      const fdx = -1.5 - fl1.x;
      const fdz = 0 - fl1.z;
      const fd = Math.hypot(fdx, fdz);
      studioSim.setInput(
        'floor_1',
        makeInput({ moveX: fd > 0.25 ? fdx / fd : 0, moveZ: fd > 0.25 ? fdz / fd : 0 }),
      );
      // Guide plinth_1 gently to (0, -4.52) on the Rear Director Plinth so distXZ (~4.52) < 4.6 while elevated at y ~= 1.70!
      const pdx = 0 - pl1.x;
      const pdz = -4.52 - pl1.z;
      const pd = Math.hypot(pdx, pdz);
      studioSim.setInput(
        'plinth_1',
        makeInput({
          moveX: pd > 0.08 ? (pdx / pd) * 0.45 : 0,
          moveZ: pd > 0.08 ? (pdz / pd) * 0.45 : 0,
        }),
      );
    } else {
      studioSim.setInput('floor_1', makeInput());
      studioSim.setInput('plinth_1', makeInput());
    }

    if (cur.hazard.map === 'studio' && cur.hazard.phase === 'warning' && !sawBotFlashEvade) {
      const botOut = studioBotAi.computeInput(
        fl1,
        cur,
        studioArenaHandle,
        PHYSICS.FIXED_DT,
        'medium',
      );
      if (Math.hypot(botOut.moveX, botOut.moveZ) > 0.5) {
        sawBotFlashEvade = true;
      }
    }

    studioSim.step(PHYSICS.FIXED_DT);
    const out = studioSim.flushSnapshot();
    assertFiniteSnapshot(out, `studio-flash@${tick}`);

    if (out.hazard.map === 'studio' && out.hazard.phase === 'flash') {
      if (!sawFlashPhase) {
        const plNow = out.fighters.find((f) => f.id === 'plinth_1')!;
        if (Math.hypot(plNow.x, plNow.z) < 4.6 && plNow.y >= 1.5) {
          plinthWasInsideRadius = true;
        }
      }
      sawFlashPhase = true;
    }

    for (const ev of out.events) {
      if (ev.type === 'hit' && ev.text === 'CHÓI MẮT!' && ev.targetId === 'floor_1') {
        sawFloorHitEvent = true;
      }
      if (ev.type === 'hit' && ev.text === 'CHÓI MẮT!' && ev.targetId === 'plinth_1') {
        plinthHitByFlash = true;
      }
    }

    if (sawFlashPhase) {
      const flAfter = out.fighters.find((f) => f.id === 'floor_1')!;
      if (flAfter.vy > 3.5 && flAfter.hp <= 88) {
        sawFloorLaunch = true;
      }
      if (sawFloorHitEvent && sawFloorLaunch && out.hazard.map === 'studio' && out.hazard.phase === 'calm') {
        break;
      }
    }
  }

  const endSnap = studioSim.getSnapshot();
  const endFloor = endSnap.fighters.find((f) => f.id === 'floor_1')!;
  const endSide = endSnap.fighters.find((f) => f.id === 'side_1')!;
  const endPlinth = endSnap.fighters.find((f) => f.id === 'plinth_1')!;
  const endStep = endSnap.fighters.find((f) => f.id === 'step_1')!;

  studioArenaHandle.dispose();
  studioSim.dispose();

  assert.ok(sawBotFlashEvade, 'BotAI on studio main floor (y ~= 0.55) must flee during Flash Trap warning');
  assert.ok(sawFlashPhase, 'Studio Flash Trap must enter flash phase');
  assert.ok(plinthWasInsideRadius, 'Expected plinth_1 to stand inside flash horizontal radius (r < 4.6) at y >= 1.5');
  assert.ok(sawFloorHitEvent, 'Studio Flash Trap must emit CHÓI MẮT! hit event for grounded floor fighter');
  assert.ok(sawFloorLaunch, 'Studio Flash Trap must launch and damage grounded floor fighter');
  assert.equal(endFloor.hp, 88, `Expected floor fighter HP = 88 after 12 flash damage, got ${endFloor.hp}`);
  assert.equal(plinthHitByFlash, false, 'Elevated Rear Plinth fighter inside flash radius must NOT be hit');
  assert.equal(endPlinth.hp, 100, `Expected elevated plinth fighter HP = 100, got ${endPlinth.hp}`);
  assert.equal(endStep.hp, 100, `Expected elevated low-step fighter HP = 100, got ${endStep.hp}`);
  assert.equal(endSide.hp, 100, `Expected elevated side-block fighter HP = 100, got ${endSide.hp}`);

  console.log(
    '   ✓ 6-animal roster, normalizeAnimalId fallback, BotAI studio dodge, and Studio Flash Trap (hits floor y~0.55, spares elevated platforms) verified.',
  );
}

function verifyCombatCombosAndSongPhiCuoc(): void {
  console.log(
    '2k. Verifying Punch Combo (0/1/2), Kick Combo (Front Snap -> Roundhouse -> Song Phi Cuoc), Sprinting/Airborne Song Phi Cuoc knockback, and BotAI combos...',
  );

  // 1) Barehand 3-Hit Punch Combo cycling (0=Left Jab, 1=Right Cross, 2=Rising Uppercut)
  const punchSim = new GameSimulation({
    map: 'stadium',
    targetScore: 3,
    roster: [
      { id: 'hero', name: 'ComboHero', animal: 'corgi', isBot: false, color: '#ff595e' },
      { id: 'target', name: 'Target', animal: 'croc', isBot: false, color: '#1982c4' },
    ],
    customRules: { ...DEFAULT_CUSTOM_RULES, weaponRate: 'off', enableChaos: false, enablePoisonFog: false },
  });
  for (let i = 0; i < 45; i++) punchSim.step(PHYSICS.FIXED_DT);

  const punchVariantsSeen: number[] = [];
  const punchHitTexts = new Set<string>();
  let punchPressTicks = 0;
  for (let t = 0; t < 240 && (punchVariantsSeen.length < 3 || punchHitTexts.size < 3); t++) {
    const cur = punchSim.getSnapshot();
    const h = cur.fighters[0];
    const tgt = cur.fighters[1];
    const dx = tgt.x - h.x;
    const dz = tgt.z - h.z;
    const d = Math.hypot(dx, dz) || 1;
    const close = d <= 1.55;
    if (close) punchPressTicks++;
    // Fire quick tap punches every 32 ticks (~0.53s, inside 0.95s combo window & past 0.46s cooldown)
    const tapPunch = close && punchPressTicks % 32 === 1;
    punchSim.setInput(
      'hero',
      makeInput({
        moveX: d > 1.05 ? dx / d : (dx / d) * 0.25,
        moveZ: d > 1.05 ? dz / d : (dz / d) * 0.25,
        punch: tapPunch,
      }),
    );
    punchSim.setInput('target', makeInput());
    punchSim.step(PHYSICS.FIXED_DT);
    const out = punchSim.flushSnapshot();
    assertFiniteSnapshot(out, `punch-combo@${t}`);
    const hAfter = out.fighters[0];
    if (hAfter.action === 'punch' && hAfter.moveVariant !== undefined) {
      if (punchVariantsSeen[punchVariantsSeen.length - 1] !== hAfter.moveVariant) {
        punchVariantsSeen.push(hAfter.moveVariant);
      }
    }
    for (const ev of out.events) {
      if (ev.type === 'hit' && ev.actorId === 'hero' && ev.text) {
        punchHitTexts.add(ev.text);
      }
    }
  }
  punchSim.dispose();
  assert.deepEqual(
    punchVariantsSeen,
    [0, 1, 2],
    `Expected barehand punch combo to cycle moveVariant [0, 1, 2], got [${punchVariantsSeen.join(', ')}]`,
  );
  assert.ok(
    punchHitTexts.has('BỐP!') && punchHitTexts.has('CHÁT!') && punchHitTexts.has('MÓC HÀM!'),
    `Expected punch combo hit callouts BỐP!/CHÁT!/MÓC HÀM!, got ${[...punchHitTexts].join(', ')}`,
  );

  // 2) Grounded 3-Hit Kick Combo: 0 (Front Snap) -> 1 (Spinning Roundhouse) -> 2 (Song Phi Cuoc!)
  const kickSim = new GameSimulation({
    map: 'stadium',
    targetScore: 3,
    roster: [
      { id: 'kicker', name: 'KickHero', animal: 'husky', isBot: false, color: '#ff595e' },
      { id: 'dummy', name: 'StandDummy', animal: 'otter', isBot: false, color: '#1982c4' },
    ],
    customRules: { ...DEFAULT_CUSTOM_RULES, weaponRate: 'off', enableChaos: false, enablePoisonFog: false },
  });
  for (let i = 0; i < 45; i++) kickSim.step(PHYSICS.FIXED_DT);

  const kickVariants: number[] = [];
  const kickEventTexts: string[] = [];
  let sawRoundhouseSpin = false;
  let sawSongPhiAirborne = false;

  // Trigger standing kicks at ticks 0, 38 (~0.63s, past 0.48s cd, inside 1.05s window), 80 (~0.70s later, past 0.58s cd, inside 1.15s window)
  for (let t = 0; t < 160; t++) {
    const pressKick = t === 0 || t === 38 || t === 80;
    kickSim.setInput('kicker', makeInput({ dropkick: pressKick }));
    kickSim.setInput('dummy', makeInput());
    kickSim.step(PHYSICS.FIXED_DT);
    const out = kickSim.flushSnapshot();
    assertFiniteSnapshot(out, `kick-combo@${t}`);
    const kf = out.fighters[0];
    if (kf.action === 'dropkick' && kf.moveVariant === 1 && kf.spinY > 0.2) {
      sawRoundhouseSpin = true;
    }
    if (kf.action === 'dropkick' && kf.moveVariant === 2 && !kf.grounded && kf.vy > 2.5 && kf.tiltX < -0.8) {
      sawSongPhiAirborne = true;
    }
    for (const ev of out.events) {
      if (ev.type === 'dropkick' && ev.actorId === 'kicker') {
        kickVariants.push(ev.moveVariant ?? -1);
        if (ev.text) kickEventTexts.push(ev.text);
      }
    }
  }
  assert.deepEqual(
    kickVariants,
    [0, 1, 2],
    `Expected grounded 3-kick combo variants [0, 1, 2], got [${kickVariants.join(', ')}]`,
  );
  assert.deepEqual(
    kickEventTexts,
    ['ĐÁ THẲNG!', 'ĐÁ XOAY!', 'SONG PHI CƯỚC!'],
    `Expected kick callouts ĐÁ THẲNG! -> ĐÁ XOAY! -> SONG PHI CƯỚC!, got ${kickEventTexts.join(' -> ')}`,
  );
  assert.ok(sawRoundhouseSpin, 'Spinning Roundhouse Kick (variant 1) must apply spinY rotation');
  assert.ok(sawSongPhiAirborne, '3rd kick combo Song Phi Cuoc (variant 2) must launch horizontally airborne');

  // 3) Direct Airborne Song Phi Cuoc trigger (jump -> midair kick -> immediately variant 2)
  kickSim.resetMatch();
  for (let i = 0; i < 45; i++) kickSim.step(PHYSICS.FIXED_DT);
  let sawAirDirectSongPhi = false;
  for (let t = 0; t < 60; t++) {
    kickSim.setInput('kicker', makeInput({ jump: t === 0, dropkick: t === 6 }));
    kickSim.step(PHYSICS.FIXED_DT);
    const out = kickSim.flushSnapshot();
    if (out.events.some((e) => e.type === 'dropkick' && e.actorId === 'kicker' && e.moveVariant === 2)) {
      sawAirDirectSongPhi = true;
      break;
    }
  }
  assert.ok(sawAirDirectSongPhi, 'Airborne kick must immediately trigger Song Phi Cuoc (moveVariant=2)');

  // 4) Sprinting Song Phi Cuoc impact: strong aerial knockback + 30 damage + SONG PHI CƯỚC! hit callout
  kickSim.resetMatch();
  for (let i = 0; i < 45; i++) kickSim.step(PHYSICS.FIXED_DT);
  let sawSprintSongPhiLaunch = false;
  let sawSongPhiHit = false;
  let targetLaunchedSpeed = 0;
  for (let t = 0; t < 180; t++) {
    const cur = kickSim.getSnapshot();
    const kf = cur.fighters[0];
    const df = cur.fighters[1];
    const dx = df.x - kf.x;
    const dz = df.z - kf.z;
    const d = Math.hypot(dx, dz) || 1;
    const fireSongPhi = !sawSprintSongPhiLaunch && d <= 3.1;
    kickSim.setInput(
      'kicker',
      makeInput({
        moveX: dx / d,
        moveZ: dz / d,
        sprint: true,
        dropkick: fireSongPhi,
      }),
    );
    kickSim.setInput('dummy', makeInput());
    kickSim.step(PHYSICS.FIXED_DT);
    const out = kickSim.flushSnapshot();
    assertFiniteSnapshot(out, `sprint-songphi@${t}`);
    if (out.events.some((e) => e.type === 'dropkick' && e.actorId === 'kicker' && e.moveVariant === 2)) {
      sawSprintSongPhiLaunch = true;
    }
    if (
      out.events.some(
        (e) =>
          e.type === 'hit' &&
          e.actorId === 'kicker' &&
          e.targetId === 'dummy' &&
          e.moveVariant === 2 &&
          e.text === 'SONG PHI CƯỚC!',
      )
    ) {
      sawSongPhiHit = true;
      const tgtAfter = out.fighters[1];
      targetLaunchedSpeed = Math.hypot(tgtAfter.vx, tgtAfter.vy, tgtAfter.vz);
      assert.equal(tgtAfter.hp, 70, `Expected Song Phi Cuoc to deal 30 dmg (hp=70), got ${tgtAfter.hp}`);
      break;
    }
  }
  kickSim.dispose();
  assert.ok(sawSprintSongPhiLaunch, 'Sprinting kick must immediately trigger Song Phi Cuoc (moveVariant=2)');
  assert.ok(sawSongPhiHit, 'Sprinting Song Phi Cuoc must hit opponent with SONG PHI CƯỚC! event');
  assert.ok(
    targetLaunchedSpeed > 8.5,
    `Expected strong Song Phi Cuoc knockback speed > 8.5, got ${targetLaunchedSpeed.toFixed(2)}`,
  );

  // 5) BotAI executes varied combos and Song Phi Cuoc during live matches
  const botComboSim = new GameSimulation({
    map: 'stadium',
    targetScore: 5,
    botDifficulty: 'hard',
    roster: makeRoster(0, 4),
    customRules: { ...DEFAULT_CUSTOM_RULES, weaponRate: 'off', enableChaos: false, enablePoisonFog: false },
  });
  let botSawComboVariant = false;
  let botSawSongPhi = false;
  for (let t = 0; t < 1200; t++) {
    botComboSim.step(PHYSICS.FIXED_DT);
    const out = botComboSim.flushSnapshot();
    assertFiniteSnapshot(out, `bot-combos@${t}`);
    for (const f of out.fighters) {
      if ((f.action === 'punch' || f.action === 'dropkick') && (f.moveVariant ?? 0) >= 1) {
        botSawComboVariant = true;
      }
    }
    if (out.events.some((e) => e.type === 'dropkick' && e.moveVariant === 2)) {
      botSawSongPhi = true;
    }
    if (botSawComboVariant && botSawSongPhi) break;
  }
  botComboSim.dispose();
  assert.ok(botSawComboVariant, 'Hard BotAI should execute varied combo moves (moveVariant >= 1)');
  assert.ok(botSawSongPhi, 'Hard BotAI should execute Flying Song Phi Cuoc (dropkick moveVariant=2)');

  // 6) Delayed barehand active hit frame (no Frame-0 hit before fist extends; lands ~50ms / ticks 3..5)
  const delaySim = new GameSimulation({
    map: 'stadium',
    targetScore: 3,
    roster: [
      { id: 'hero', name: 'CrispHero', animal: 'corgi', isBot: false, color: '#ff595e' },
      { id: 'target', name: 'Target', animal: 'croc', isBot: false, color: '#1982c4' },
    ],
    customRules: { ...DEFAULT_CUSTOM_RULES, weaponRate: 'off', enableChaos: false, enablePoisonFog: false },
  });
  for (let i = 0; i < 45; i++) delaySim.step(PHYSICS.FIXED_DT);
  for (let i = 0; i < 120; i++) {
    const s = delaySim.getSnapshot();
    const h = s.fighters[0];
    const tgt = s.fighters[1];
    const dx = tgt.x - h.x;
    const dz = tgt.z - h.z;
    const d = Math.hypot(dx, dz) || 1;
    if (d <= 1.2) break;
    delaySim.setInput('hero', makeInput({ moveX: dx / d, moveZ: dz / d }));
    delaySim.setInput('target', makeInput());
    delaySim.step(PHYSICS.FIXED_DT);
  }
  delaySim.flushSnapshot();
  // Press on 1 tick, release on next tick so Jab launches cleanly on tick 0 of observation
  delaySim.setInput('hero', makeInput({ punch: true }));
  delaySim.setInput('target', makeInput());
  delaySim.step(PHYSICS.FIXED_DT);
  delaySim.flushSnapshot();
  delaySim.setInput('hero', makeInput({ punch: false }));
  let jabHitTickOffset = -1;
  let sawJabLaunch = false;
  for (let t = 0; t < 12; t++) {
    delaySim.step(PHYSICS.FIXED_DT);
    const out = delaySim.flushSnapshot();
    if (t === 0 && out.fighters[0].action === 'punch') sawJabLaunch = true;
    if (out.events.some((e) => e.type === 'hit' && e.actorId === 'hero' && e.targetId === 'target')) {
      jabHitTickOffset = t;
      break;
    }
  }
  delaySim.dispose();
  assert.ok(sawJabLaunch, 'Expected Jab to launch on punch release tick');
  assert.ok(
    jabHitTickOffset >= 2 && jabHitTickOffset <= 5,
    `Expected barehand Jab hit to land after wind-up delay (ticks 2..5), got tick offset ${jabHitTickOffset}`,
  );

  // 7) 160ms input buffers (rapid J-J-J & K-K-K), zero post-kick phantom 'run', clean Roundhouse 360° spin settle, zero dodge spin/tilt snap, zero Song Phi Cuoc landing stumble
  const polishSim = new GameSimulation({
    map: 'stadium',
    targetScore: 3,
    roster: [
      { id: 'hero', name: 'ProFighter', animal: 'husky', isBot: false, color: '#ff595e' },
      { id: 'dummy', name: 'Dummy', animal: 'otter', isBot: false, color: '#1982c4' },
    ],
    customRules: { ...DEFAULT_CUSTOM_RULES, weaponRate: 'off', enableChaos: false, enablePoisonFog: false },
  });
  for (let i = 0; i < 45; i++) polishSim.step(PHYSICS.FIXED_DT);

  // 7a) Rapid buffered J-J-J (tap at t=0, t=15 (~233ms after launch), t=38 (~233ms after Cross))
  const rapidPunchVariants: number[] = [];
  for (let t = 0; t < 90; t++) {
    polishSim.setInput('hero', makeInput({ punch: t === 0 || t === 15 || t === 38 }));
    polishSim.setInput('dummy', makeInput());
    polishSim.step(PHYSICS.FIXED_DT);
    const f0 = polishSim.flushSnapshot().fighters[0];
    if (f0.action === 'punch' && f0.moveVariant !== undefined) {
      if (rapidPunchVariants[rapidPunchVariants.length - 1] !== f0.moveVariant) {
        rapidPunchVariants.push(f0.moveVariant);
      }
    }
  }
  assert.deepEqual(
    rapidPunchVariants,
    [0, 1, 2],
    `Expected rapid 160ms-buffered J-J-J to chain [0, 1, 2], got [${rapidPunchVariants.join(', ')}]`,
  );

  // 7b) Rapid buffered K-K-K + verify Roundhouse spin reaches ~2π while staying grounded + zero Song Phi Cuoc landing stumble/bounce
  polishSim.resetMatch();
  for (let i = 0; i < 45; i++) polishSim.step(PHYSICS.FIXED_DT);
  const rapidKickVariants: number[] = [];
  let maxRoundhouseSpin = 0;
  let roundhouseLeftGround = false;
  let songPhiAirborneSeen = false;
  let songPhiLandedTick = -1;
  let songPhiPostLandStumbleOrBounce = false;
  for (let t = 0; t < 160; t++) {
    // K1 at t=0 (cd 0.44s -> expires t=27); K2 buffered at t=18 (150ms < 160ms -> fires t=27, cd 0.54s -> expires t=60); K3 buffered at t=52 (133ms < 160ms -> fires t=60)
    polishSim.setInput('hero', makeInput({ dropkick: t === 0 || t === 18 || t === 52 }));
    polishSim.setInput('dummy', makeInput());
    polishSim.step(PHYSICS.FIXED_DT);
    const out = polishSim.flushSnapshot();
    const f0 = out.fighters[0];
    for (const ev of out.events) {
      if (ev.type === 'dropkick' && ev.actorId === 'hero') {
        rapidKickVariants.push(ev.moveVariant ?? -1);
      }
    }
    if (f0.action === 'dropkick' && f0.moveVariant === 1) {
      if (f0.spinY > maxRoundhouseSpin) maxRoundhouseSpin = f0.spinY;
      if (!f0.grounded) roundhouseLeftGround = true;
    }
    if (f0.action === 'dropkick' && f0.moveVariant === 2 && !f0.grounded) {
      songPhiAirborneSeen = true;
    } else if (songPhiAirborneSeen && songPhiLandedTick === -1 && f0.grounded) {
      songPhiLandedTick = t;
    }
    if (songPhiLandedTick !== -1 && t >= songPhiLandedTick && t <= songPhiLandedTick + 10) {
      // Must stay cleanly grounded in 'idle' without popping back airborne ('jump'), stumbling (|tiltZ| > 0.15), or phantom-running
      if (!f0.grounded || f0.action === 'jump' || f0.action === 'run' || Math.abs(f0.tiltZ) > 0.15) {
        songPhiPostLandStumbleOrBounce = true;
      }
    }
  }
  assert.deepEqual(
    rapidKickVariants,
    [0, 1, 2],
    `Expected rapid 160ms-buffered K-K-K to chain [0, 1, 2], got [${rapidKickVariants.join(', ')}]`,
  );
  assert.ok(
    maxRoundhouseSpin > 5.8 && maxRoundhouseSpin <= Math.PI * 2 + 0.05,
    `Expected Roundhouse spinY S-curve to finish near 2π (~6.28), got ${maxRoundhouseSpin.toFixed(3)}`,
  );
  assert.equal(roundhouseLeftGround, false, 'Grounded Spinning Roundhouse (variant 1) must keep plant foot grounded');
  assert.ok(songPhiLandedTick !== -1, 'Expected Song Phi Cuoc to land cleanly within window');
  assert.equal(
    songPhiPostLandStumbleOrBounce,
    false,
    'Song Phi Cuoc touchdown must NOT trigger landing stumble wobble, upward bounce, or phantom run',
  );

  // 7c) Zero post-kick phantom 'run' after standalone Front Snap Kick (0) and Spinning Roundhouse (1) with zero WASD
  polishSim.resetMatch();
  for (let i = 0; i < 45; i++) polishSim.step(PHYSICS.FIXED_DT);
  let phantomRunTicks = 0;
  for (let t = 0; t < 110; t++) {
    // Standing K1 at t=0 (ends ~t=23), standing K2 at t=45 (ends ~t=73) — observe 20+ quiet ticks after each
    polishSim.setInput('hero', makeInput({ dropkick: t === 0 || t === 45 }));
    polishSim.setInput('dummy', makeInput());
    polishSim.step(PHYSICS.FIXED_DT);
    const f0 = polishSim.flushSnapshot().fighters[0];
    if (f0.action === 'run') phantomRunTicks++;
  }
  assert.equal(
    phantomRunTicks,
    0,
    `Expected zero phantom 'run' frames after standing kicks with zero WASD, got ${phantomRunTicks}`,
  );

  // 7d) Dodge must emit zero root spinY and zero root tiltX/tiltZ (no 135° yaw snap)
  polishSim.resetMatch();
  for (let i = 0; i < 45; i++) polishSim.step(PHYSICS.FIXED_DT);
  let sawDodge = false;
  let dodgeSnapDetected = false;
  for (let t = 0; t < 40; t++) {
    polishSim.setInput('hero', makeInput({ dodge: t === 0 }));
    polishSim.setInput('dummy', makeInput());
    polishSim.step(PHYSICS.FIXED_DT);
    const f0 = polishSim.flushSnapshot().fighters[0];
    if (f0.action === 'dodge') {
      sawDodge = true;
      if (Math.abs(f0.spinY) > 1e-4 || Math.abs(f0.tiltX) > 1e-4 || Math.abs(f0.tiltZ) > 1e-4) {
        dodgeSnapDetected = true;
      }
    }
  }
  polishSim.dispose();
  assert.ok(sawDodge, 'Expected dodge input to enter dodge action');
  assert.equal(dodgeSnapDetected, false, 'Dodge must keep root spinY/tiltX/tiltZ at 0 to prevent exit snap');

  console.log(
    `   ✓ Punch combo [0,1,2], Kick combo (ĐÁ THẲNG -> ĐÁ XOAY -> SONG PHI CƯỚC), delayed hit frame (tick=${jabHitTickOffset}), 160ms buffers, clean Roundhouse 360°/dodge/Song Phi Cuoc landings, and BotAI combos verified.`,
  );
}

function verifyWireSnapshotCodec(): void {
  console.log('2l. Verifying WireSnapshotEncoder/Decoder round-trip fidelity and payload budgets (4P < 2.2KB, 10P < 4.5KB)...');

  const codecScenarios: Array<{ map: MapId; count: number; maxAvgBytes: number }> = [
    { map: 'studio', count: 4, maxAvgBytes: 2200 },
    { map: 'studio', count: 10, maxAvgBytes: 4500 },
    { map: 'iceberg', count: 10, maxAvgBytes: 4500 },
    { map: 'sky_tower', count: 10, maxAvgBytes: 6200 },
  ];

  const avgByScenario: string[] = [];
  for (const sc of codecScenarios) {
    const sim = new GameSimulation({
      map: sc.map,
      targetScore: 3,
      botDifficulty: 'hard',
      roster: makeRoster(1, sc.count - 1).map((r) => ({
        ...r,
        accessory: 'crown',
        loadout: { head: 'crown', eyes: 'goggles', back: 'cape' },
        skin: 'golden',
        trail: 'rainbow',
        title: 'parry_master',
      })),
      customRules: { ...DEFAULT_CUSTOM_RULES },
    });
    const encoder = createWireSnapshotEncoder();
    const decoder = createWireSnapshotDecoder();

    // Legacy full GameSnapshot passthrough check
    const initialFull = sim.getSnapshot();
    assert.equal(isWireSnapshot(initialFull), false);
    assert.equal(decoder.decode(initialFull), initialFull, 'Legacy full GameSnapshot must pass through decode() untouched');

    const deltaBytes: number[] = [];
    for (let t = 0; t < 180; t++) {
      sim.step(PHYSICS.FIXED_DT);
      if (t % 2 !== 0) continue;
      const raw = sim.flushSnapshot();
      const wire = encoder.encode(raw);
      assert.equal(isWireSnapshot(wire), true, 'Encoded snapshot must carry _w=1 marker');
      const json = JSON.stringify({ type: 'game_snapshot', snapshot: wire });
      const parsed = (JSON.parse(json) as { snapshot: typeof wire }).snapshot;
      const decoded = decoder.decode(parsed);

      assertFiniteSnapshot(decoded, `wire-codec-${sc.map}-${sc.count}p@${t}`);
      assert.equal(decoded.map, raw.map);
      assert.equal(decoded.round, raw.round);
      assert.equal(decoded.phase, raw.phase);
      assert.equal(decoded.fighters.length, raw.fighters.length);
      assert.equal(decoded.weapons.length, raw.weapons.length);
      assert.equal(decoded.events.length, raw.events.length);
      assert.equal(decoded.hazard.map, raw.hazard.map);
      if (raw.hazard.map === 'iceberg' && decoded.hazard.map === 'iceberg') {
        assert.equal(decoded.hazard.tiles.length, raw.hazard.tiles.length);
      }
      if (raw.destructibleTiles) {
        assert.equal(decoded.destructibleTiles?.length, raw.destructibleTiles.length);
      }
      assert.equal(decoded.customRules?.weaponRate, raw.customRules?.weaponRate);
      for (let i = 0; i < raw.fighters.length; i++) {
        const rf = raw.fighters[i];
        const df = decoded.fighters[i];
        assert.equal(df.id, rf.id);
        assert.equal(df.name, rf.name);
        assert.equal(df.animal, rf.animal);
        assert.equal(df.color, rf.color);
        assert.equal(df.isBot, rf.isBot);
        assert.equal(df.action, rf.action);
        assert.equal(df.grounded, rf.grounded);
        assert.equal(df.alive, rf.alive);
        assert.equal(df.loadout?.head, rf.loadout?.head);
        assert.equal(df.skin, rf.skin);
        assert.equal(df.trail, rf.trail);
        assert.equal(df.title, rf.title);
        assert.ok(Math.abs(df.x - rf.x) <= 0.011 && Math.abs(df.y - rf.y) <= 0.011 && Math.abs(df.z - rf.z) <= 0.011);
        assert.ok(Math.abs(df.hp - rf.hp) <= 0.011 && Math.abs(df.stamina - rf.stamina) <= 0.011);
      }

      if (t > 10 && wire._f !== 1) {
        deltaBytes.push(Buffer.byteLength(json, 'utf8'));
      }
    }
    sim.dispose();
    const avgB = Math.round(deltaBytes.reduce((a, b) => a + b, 0) / Math.max(1, deltaBytes.length));
    avgByScenario.push(`${sc.map}(${sc.count}P)=${avgB}B`);
    assert.ok(
      avgB < sc.maxAvgBytes,
      `${sc.map} ${sc.count}P wire delta avg ${avgB}B exceeded budget ${sc.maxAvgBytes}B`,
    );
  }

  console.log(`   ✓ WireSnapshotEncoder/Decoder lossless round-trip & byte budgets verified (${avgByScenario.join(', ')}).`);
}

function verifyPackages1And3GameplayFixes(): void {
  console.log(
    '2m. Verifying Packages 1 & 3 (Soccer winnerName/0:00/respawn, Candy celebrate, Dojo hazard lock, 1-touch weapon swap/drop, Counter Triangle, Grab anti-exploit & wall-safe throw, all 6 ULTs)...',
  );

  // 1) Soccer: goal round_end sets winnerId/winnerName (never false-draw), 0:00 leader wins vs tied Sudden Death Golden Goal, & 2.5s OOB respawn
  const socSim = new GameSimulation({
    map: 'stadium',
    targetScore: 3,
    gameMode: 'soccer',
    roster: [
      { id: 'r1', name: 'RedCorgi', animal: 'corgi', isBot: false, color: '#ff595e', team: 'red' },
      { id: 'b1', name: 'BlueCroc', animal: 'croc', isBot: false, color: '#1982c4', team: 'blue' },
    ],
    customRules: { ...DEFAULT_CUSTOM_RULES, weaponRate: 'off', enableChaos: false },
  });
  for (let i = 0; i < 30; i++) socSim.step(PHYSICS.FIXED_DT);
  const socInt = socSim as unknown as {
    ballBody: CANNON.Body | null;
    roundTimer: number;
    fighters: Array<{ id: string; body: CANNON.Body; alive: boolean; hp: number }>;
  };
  assert.ok(socInt.ballBody, 'Soccer mode must spawn a ballBody');

  // Tied 0-0 at 0:00 must stay in playing (Sudden Death Golden Goal)
  socInt.roundTimer = 0.05;
  for (let i = 0; i < 15; i++) socSim.step(PHYSICS.FIXED_DT);
  assert.equal(socSim.getSnapshot().phase, 'playing', 'Tied 0:00 in Soccer must continue in Sudden Death Golden Goal');

  // Restore timer and score 1-0 for Red -> round_end must populate winnerId & winnerName (no false draw!)
  socInt.roundTimer = 45;
  socInt.ballBody.position.set(13.1, 0.8, 0);
  socInt.ballBody.velocity.set(3, 0, 0);
  socSim.step(PHYSICS.FIXED_DT);
  const socGoalSnap = socSim.flushSnapshot();
  assert.equal(socGoalSnap.phase, 'round_end', 'Soccer goal below targetScore must enter round_end');
  assert.equal(socGoalSnap.winnerId, 'team_red', 'Soccer goal round_end must expose winnerId=team_red');
  assert.equal(socGoalSnap.winnerName, 'Đội Đỏ', 'Soccer goal round_end must expose winnerName=Đội Đỏ (no false draw)');
  assert.equal(socGoalSnap.teamScores?.red, 1);

  // Advance past round_end into Round 2, test OOB respawn (2.5s), then test 0:00 timeout leader win
  for (let i = 0; i < 200; i++) {
    socSim.step(PHYSICS.FIXED_DT);
    if (socSim.getSnapshot().phase === 'playing') break;
  }
  assert.equal(socSim.getSnapshot().phase, 'playing', 'Soccer must resume Round 2 after round_end');
  assert.equal(socSim.getSnapshot().winnerId, null, 'initRound must clear winnerId on next round');
  assert.equal(socSim.getSnapshot().winnerName, null, 'initRound must clear winnerName on next round');

  const b1Soccer = socInt.fighters.find((f) => f.id === 'b1')!;
  b1Soccer.body.position.set(0, -10, 0);
  socSim.step(PHYSICS.FIXED_DT);
  assert.equal(b1Soccer.alive, false, 'OOB soccer fighter should briefly enter eliminated state');
  for (let i = 0; i < 165; i++) socSim.step(PHYSICS.FIXED_DT);
  const socRespSnap = socSim.getSnapshot();
  const b1Resp = socRespSnap.fighters.find((f) => f.id === 'b1')!;
  assert.equal(b1Resp.alive, true, 'Soccer OOB fighter must respawn within ~2.5s');
  assert.equal(b1Resp.hp, 100, 'Respawned soccer fighter must reset to full HP');

  // Leader (Red 1-0) hits 0:00 -> immediate match_end for Red!
  socInt.roundTimer = 0.05;
  for (let i = 0; i < 15; i++) socSim.step(PHYSICS.FIXED_DT);
  const socTimeSnap = socSim.getSnapshot();
  assert.equal(socTimeSnap.phase, 'match_end', 'Soccer 0:00 with a leading team must end match immediately');
  assert.equal(socTimeSnap.winnerId, 'r1');
  assert.equal(socTimeSnap.winnerName, 'Đội Đỏ');
  socSim.dispose();

  // 2) Brawl with enablePoisonFog: false must resolve 0:00 tiebreaker by highest HP instead of stalling forever
  const noFogSim = new GameSimulation({
    map: 'studio',
    targetScore: 1,
    gameMode: 'brawl',
    roster: [
      { id: 'nf1', name: 'HighHP', animal: 'corgi', isBot: false, color: '#ff595e' },
      { id: 'nf2', name: 'LowHP', animal: 'otter', isBot: false, color: '#1982c4' },
    ],
    customRules: { ...DEFAULT_CUSTOM_RULES, enablePoisonFog: false, weaponRate: 'off', enableChaos: false },
  });
  for (let i = 0; i < 20; i++) noFogSim.step(PHYSICS.FIXED_DT);
  const noFogInt = noFogSim as unknown as {
    roundTimer: number;
    fighters: Array<{ id: string; hp: number }>;
  };
  noFogInt.fighters[1].hp = 42;
  noFogInt.roundTimer = 0.05;
  for (let i = 0; i < 15; i++) noFogSim.step(PHYSICS.FIXED_DT);
  const nfSnap = noFogSim.getSnapshot();
  assert.equal(nfSnap.phase, 'match_end', 'enablePoisonFog:false at 0:00 must award round by highest HP');
  assert.equal(nfSnap.winnerId, 'nf1');
  noFogSim.dispose();

  // 3) Candy Heist: delivery celebrate must auto-expire in ~0.85s (never stuck in celebrate!)
  const chSim = new GameSimulation({
    map: 'candy_factory',
    targetScore: 5,
    gameMode: 'candy_heist',
    roster: [
      { id: 'cr1', name: 'CandyRed', animal: 'corgi', isBot: false, color: '#ff595e', team: 'red' },
      { id: 'cb1', name: 'CandyBlue', animal: 'husky', isBot: false, color: '#1982c4', team: 'blue' },
    ],
    customRules: { ...DEFAULT_CUSTOM_RULES, weaponRate: 'off', enableChaos: false },
  });
  for (let i = 0; i < 25; i++) chSim.step(PHYSICS.FIXED_DT);
  const chInt = chSim as unknown as {
    fighters: Array<{ id: string; body: CANNON.Body; facing: number; carriedCandyId: string | null; action: string }>;
    candies: Array<{ id: string; body: CANNON.Body; carrierIds: string[]; lastCarrierId: string | null }>;
  };
  const chRed = chInt.fighters.find((f) => f.id === 'cr1')!;
  const candy0 = chInt.candies[0];
  assert.ok(candy0, 'Candy Heist must spawn initial candies');
  chRed.body.position.set(-10.0, 0.8, 0);
  chRed.facing = -Math.PI / 2;
  chRed.carriedCandyId = candy0.id;
  chRed.action = 'dragging';
  candy0.carrierIds = [chRed.id];
  candy0.lastCarrierId = chRed.id;
  candy0.body.position.set(-10.4, 0.8, 0);
  chSim.setInput('cr1', makeInput({ grab: true, moveX: -1 }));
  chSim.step(PHYSICS.FIXED_DT);
  assert.equal(chRed.action, 'celebrate', 'Candy delivery should trigger brief celebrate action');
  chSim.setInput('cr1', makeInput());
  for (let i = 0; i < 65; i++) chSim.step(PHYSICS.FIXED_DT);
  assert.notEqual(chRed.action, 'celebrate', 'Candy Heist celebrate action must expire cleanly within ~1s');
  chSim.dispose();

  // 4) Dojo on studio disables Studio Flash Trap (zero shock/flash damage on main floor over 15s)
  const dojoStudio = new GameSimulation({
    map: 'studio',
    targetScore: 3,
    gameMode: 'dojo',
    roster: [{ id: 'dj1', name: 'DojoHero', animal: 'corgi', isBot: false, color: '#ff595e' }],
    customRules: { ...DEFAULT_CUSTOM_RULES, weaponRate: 'off', enableChaos: false },
  });
  const djInt = dojoStudio as unknown as {
    fighters: Array<{ id: string; body: CANNON.Body; hp: number }>;
  };
  let dojoFlashCount = 0;
  for (let i = 0; i < 900; i++) {
    djInt.fighters[0].body.position.set(0, 0.56, 0);
    djInt.fighters[0].body.velocity.set(0, 0, 0);
    dojoStudio.step(PHYSICS.FIXED_DT);
    const snap = dojoStudio.flushSnapshot();
    for (const ev of snap.events) {
      if (ev.type === 'shock' || ev.text?.includes('CHÓI MẮT')) dojoFlashCount += 1;
    }
  }
  assert.equal(dojoFlashCount, 0, 'Dojo mode must disable Studio Flash Trap & map hazards');
  assert.equal(djInt.fighters[0].hp, 100, 'Dojo fighter must take zero hazard damage on studio');
  dojoStudio.dispose();

  // 5) 1-Touch Weapon Swap & Drop on rising-edge Grab
  const wpnSim = new GameSimulation({
    map: 'studio',
    targetScore: 3,
    gameMode: 'brawl',
    roster: [
      { id: 'w1', name: 'Swapper', animal: 'corgi', isBot: false, color: '#ff595e' },
      { id: 'w2', name: 'Observer', animal: 'golden', isBot: false, color: '#1982c4' },
    ],
    customRules: { ...DEFAULT_CUSTOM_RULES, weaponRate: 'off', enableChaos: false, enablePoisonFog: false },
  });
  for (let i = 0; i < 30; i++) wpnSim.step(PHYSICS.FIXED_DT);
  const wpnInt = wpnSim as unknown as {
    fighters: Array<{ id: string; body: CANNON.Body; weaponType: WeaponType | null; grabCooldown: number }>;
    weapons: Array<{ id: string; type: WeaponType; x: number; y: number; z: number; body: CANNON.Body; dropping: boolean }>;
    spawnSpecificWeapon: (t: WeaponType, f?: number, pt?: { x: number; y: number; z: number }) => void;
  };
  wpnInt.fighters[0].body.position.set(-2, 0.56, 0);
  wpnInt.fighters[1].body.position.set(6, 0.56, 0);
  wpnInt.spawnSpecificWeapon('pan', 0, { x: -2, y: 0.4, z: 0.4 });
  wpnInt.spawnSpecificWeapon('bat', 0, { x: 2, y: 0.4, z: 0.4 });
  for (const w of wpnInt.weapons) {
    w.dropping = false;
    w.y = 0.4;
    w.body.position.set(w.x, w.y, w.z);
  }
  wpnSim.setInput('w1', makeInput({ grab: true }));
  wpnSim.step(PHYSICS.FIXED_DT);
  assert.equal(wpnInt.fighters[0].weaponType, 'pan', 'Grab near pan must equip pan');
  wpnSim.setInput('w1', makeInput({ grab: false }));
  for (let i = 0; i < 20; i++) wpnSim.step(PHYSICS.FIXED_DT);

  // Move to bat and tap Grab -> 1-touch swap from pan to bat!
  wpnInt.fighters[0].body.position.set(2, 0.56, 0);
  wpnSim.setInput('w1', makeInput({ grab: true }));
  wpnSim.step(PHYSICS.FIXED_DT);
  assert.equal(wpnInt.fighters[0].weaponType, 'bat', '1-touch Grab near ground bat while holding pan must swap to bat');
  wpnSim.setInput('w1', makeInput({ grab: false }));
  for (let i = 0; i < 20; i++) wpnSim.step(PHYSICS.FIXED_DT);

  // Move away from all weapons and tap Grab -> clean 1-touch drop!
  wpnInt.fighters[0].body.position.set(0, 0.56, 5);
  wpnSim.setInput('w1', makeInput({ grab: true }));
  wpnSim.step(PHYSICS.FIXED_DT);
  assert.equal(wpnInt.fighters[0].weaponType, null, '1-touch Grab away from ground weapons must cleanly drop held weapon');
  wpnSim.dispose();

  // 6) Counter Triangle: Charged Guard-Break, Perfect Dodge Reward, Reflective Projectile Perfect Parry
  const triSim = new GameSimulation({
    map: 'studio',
    targetScore: 3,
    gameMode: 'brawl',
    roster: [
      { id: 't1', name: 'Striker', animal: 'corgi', isBot: false, color: '#ff595e' },
      { id: 't2', name: 'Defender', animal: 'otter', isBot: false, color: '#1982c4' },
    ],
    customRules: { ...DEFAULT_CUSTOM_RULES, weaponRate: 'off', enableChaos: false, enablePoisonFog: false },
  });
  for (let i = 0; i < 30; i++) triSim.step(PHYSICS.FIXED_DT);
  const triInt = triSim as unknown as {
    fighters: Array<{
      id: string;
      body: CANNON.Body;
      facing: number;
      hp: number;
      stamina: number;
      ultCharge: number;
      dodgeCooldown: number;
      action: string;
      guarding: boolean;
      guardElapsed: number;
      shockedTimer: number;
      invulnTimer: number;
      weaponId: string | null;
      weaponType: WeaponType | null;
    }>;
    projectiles: Array<{
      id: string;
      kind: string;
      ownerId: string;
      x: number;
      y: number;
      z: number;
      vx: number;
      vy: number;
      vz: number;
      rotY: number;
      armed: boolean;
      armTimer: number;
      life: number;
      reflected?: boolean;
    }>;
  };
  const t1 = triInt.fighters[0];
  const t2 = triInt.fighters[1];

  // 6a) Charged Heavy Smash breaks Bubble Guard (💔 VỠ KHIÊN! + KO)
  t1.body.position.set(-0.6, 0.56, 0);
  t1.facing = Math.PI / 2;
  t2.body.position.set(0.6, 0.56, 0);
  t2.facing = -Math.PI / 2;
  for (let i = 0; i < 42; i++) {
    triSim.setInput('t1', makeInput({ punch: true }));
    triSim.setInput('t2', makeInput({ guard: i >= 24 }));
    triSim.step(PHYSICS.FIXED_DT);
  }
  triSim.flushSnapshot();
  let sawGuardBreak = false;
  let guardBrokenKo = false;
  for (let i = 0; i < 20; i++) {
    triSim.setInput('t1', makeInput({ punch: false }));
    triSim.setInput('t2', makeInput({ guard: true }));
    triSim.step(PHYSICS.FIXED_DT);
    const snap = triSim.flushSnapshot();
    if (snap.events.some((e) => e.text?.includes('VỠ KHIÊN'))) sawGuardBreak = true;
    if (t2.action === 'ko') guardBrokenKo = true;
  }
  assert.ok(sawGuardBreak && guardBrokenKo, 'Charged Heavy Smash must shatter active Bubble Guard into 💔 VỠ KHIÊN! KO');

  // 6b) Perfect Dodge reward (+20 stamina, +14% ultCharge, shortened dodgeCooldown)
  triSim.resetMatch();
  for (let i = 0; i < 30; i++) triSim.step(PHYSICS.FIXED_DT);
  const pd1 = triInt.fighters[0];
  const pd2 = triInt.fighters[1];
  pd1.body.position.set(-0.7, 0.56, 0);
  pd1.facing = Math.PI / 2;
  pd2.body.position.set(0.7, 0.56, 0);
  pd2.facing = -Math.PI / 2;
  pd2.stamina = 70;
  pd2.ultCharge = 0;
  triSim.flushSnapshot();
  // pd1 starts punch (frame 1), pd2 dodges on frame 2 while pd1 is mid-punch
  triSim.setInput('t1', makeInput({ punch: true }));
  triSim.setInput('t2', makeInput());
  triSim.step(PHYSICS.FIXED_DT);
  triSim.setInput('t1', makeInput({ punch: false }));
  triSim.setInput('t2', makeInput({ dodge: true, moveZ: 1 }));
  triSim.step(PHYSICS.FIXED_DT);
  const pdSnap = triSim.flushSnapshot();
  assert.ok(
    pdSnap.events.some((e) => e.type === 'dodge' && e.text?.includes('NÉ ĐỈNH')),
    'Dodging near an attacking rival must emit ⚡ NÉ ĐỈNH!',
  );
  assert.ok(pd2.ultCharge >= 14, `Perfect Dodge must grant +14% ultCharge (got ${pd2.ultCharge})`);
  assert.ok(pd2.stamina >= 75, `Perfect Dodge must refund stamina (got ${pd2.stamina})`);
  assert.ok(pd2.dodgeCooldown < 0.72, `Perfect Dodge must shorten dodge cooldown (got ${pd2.dodgeCooldown})`);

  // 6c) Reflective Projectile Perfect Parry (freeze_bolt reflects at 1.35x back to shooter, zero remote shock!)
  triSim.resetMatch();
  for (let i = 0; i < 55; i++) triSim.step(PHYSICS.FIXED_DT);
  const rp1 = triInt.fighters[0];
  const rp2 = triInt.fighters[1];
  rp1.body.position.set(-5.0, 0.56, 0);
  rp2.body.position.set(0, 0.56, 0);
  rp2.facing = -Math.PI / 2;
  triSim.setInput('t1', makeInput());
  triSim.setInput('t2', makeInput({ guard: true }));
  triSim.step(PHYSICS.FIXED_DT);
  triSim.flushSnapshot();
  triInt.projectiles.push({
    id: 'test_bolt_1',
    kind: 'freeze_bolt',
    ownerId: rp1.id,
    x: -0.6,
    y: 0.9,
    z: 0,
    vx: 20,
    vy: 0,
    vz: 0,
    rotY: Math.PI / 2,
    armed: true,
    armTimer: 0,
    life: 2.0,
  });
  triSim.step(PHYSICS.FIXED_DT);
  const rpSnap = triSim.flushSnapshot();
  const reflProj = triInt.projectiles.find((p) => p.id === 'test_bolt_1');
  assert.ok(
    rpSnap.events.some((e) => e.type === 'parry' && e.text?.includes('PHẢN ĐẠN')),
    'Perfect Guard vs projectile must emit 🛡️ PHẢN ĐẠN!',
  );
  assert.ok(reflProj && reflProj.reflected === true && reflProj.ownerId === rp2.id, 'Reflected projectile must flip ownerId & set reflected=true');
  assert.ok(reflProj.vx < -24, `Reflected projectile must accelerate 1.35x toward shooter (got vx=${reflProj.vx})`);
  assert.equal(rp1.shockedTimer, 0, 'Original shooter far away must not be remotely stunned on projectile parry');
  triSim.dispose();

  // 7) Grab anti-exploit (Guard blocks Grab, <0.25s tap has no spin throw, >=0.25s hold emits 🌀 NÉM XOAY! + spinY, wall-safe KO throw)
  const grabSim = new GameSimulation({
    map: 'stadium',
    targetScore: 3,
    gameMode: 'brawl',
    roster: [
      { id: 'g1', name: 'Grappler', animal: 'croc', isBot: false, color: '#ff595e' },
      { id: 'g2', name: 'Target', animal: 'corgi', isBot: false, color: '#1982c4' },
    ],
    customRules: { ...DEFAULT_CUSTOM_RULES, weaponRate: 'off', enableChaos: false, enablePoisonFog: false },
  });
  for (let i = 0; i < 55; i++) grabSim.step(PHYSICS.FIXED_DT);
  const gInt = grabSim as unknown as {
    fighters: Array<{
      id: string;
      body: CANNON.Body;
      facing: number;
      action: string;
      spinY: number;
      hp: number;
      koTimer: number;
    }>;
  };
  const g1 = gInt.fighters[0];
  const g2 = gInt.fighters[1];

  // 7a) Guard blocks Grab
  g1.body.position.set(-0.55, 0.56, 0);
  g1.facing = Math.PI / 2;
  g2.body.position.set(0.55, 0.56, 0);
  g2.facing = -Math.PI / 2;
  grabSim.setInput('g2', makeInput({ guard: true }));
  grabSim.step(PHYSICS.FIXED_DT);
  grabSim.setInput('g1', makeInput({ grab: true }));
  grabSim.step(PHYSICS.FIXED_DT);
  assert.notEqual(g1.action, 'grabbing', 'Active Guard must block awake Grab');

  // 7b) 1-tick tap release does NOT emit 🌀 NÉM XOAY!
  grabSim.setInput('g1', makeInput({ grab: false }));
  grabSim.setInput('g2', makeInput({ guard: false }));
  for (let i = 0; i < 40; i++) grabSim.step(PHYSICS.FIXED_DT);
  g1.body.position.set(-0.55, 0.56, 0);
  g2.body.position.set(0.55, 0.56, 0);
  grabSim.flushSnapshot();
  grabSim.setInput('g1', makeInput({ grab: true }));
  grabSim.step(PHYSICS.FIXED_DT);
  assert.equal(g1.action, 'grabbing', 'Grab should latch onto unguarded rival');
  grabSim.setInput('g1', makeInput({ grab: false }));
  grabSim.step(PHYSICS.FIXED_DT);
  const tapReleaseEvents = grabSim.flushSnapshot().events;
  assert.ok(
    !tapReleaseEvents.some((e) => e.text?.includes('NÉM XOAY')),
    'Quick <0.25s Grab tap release must not trigger 🌀 NÉM XOAY! lob exploit',
  );

  // 7c) Holding Grab >= 0.25s then releasing DOES trigger 🌀 NÉM XOAY! with airborne spinY > 0
  for (let i = 0; i < 40; i++) grabSim.step(PHYSICS.FIXED_DT);
  g1.body.position.set(-0.55, 0.56, 0);
  g2.body.position.set(0.55, 0.56, 0);
  grabSim.flushSnapshot();
  grabSim.setInput('g1', makeInput({ grab: true }));
  for (let i = 0; i < 20; i++) grabSim.step(PHYSICS.FIXED_DT);
  grabSim.setInput('g1', makeInput({ grab: false }));
  grabSim.step(PHYSICS.FIXED_DT);
  const holdReleaseSnap = grabSim.flushSnapshot();
  assert.ok(
    holdReleaseSnap.events.some((e) => e.type === 'throw' && e.text?.includes('NÉM XOAY')),
    'Holding Grab >= 0.25s then releasing must emit 🌀 NÉM XOAY!',
  );
  grabSim.step(PHYSICS.FIXED_DT);
  assert.ok(g2.spinY > 0, `Thrown opponent should preserve airborne spinY > 0 (got ${g2.spinY})`);

  // 7d) Wall-safe KO throw near Stadium south wall (inner face z = 7.5): victim must stay inside arena (z < 7.45)
  grabSim.resetMatch();
  for (let i = 0; i < 55; i++) grabSim.step(PHYSICS.FIXED_DT);
  const wg1 = gInt.fighters[0];
  const wg2 = gInt.fighters[1];
  wg2.action = 'ko';
  wg2.koTimer = 3.0;
  wg2.hp = 0;
  wg1.body.position.set(0, 0.56, 6.75);
  wg1.facing = 0; // facing +Z directly into south wall (z = 7.5)
  wg2.body.position.set(0, 0.56, 6.1);
  grabSim.setInput('g1', makeInput({ grab: true }));
  grabSim.step(PHYSICS.FIXED_DT);
  assert.equal(wg1.action, 'carrying', 'Grab near KO rival must enter carrying');
  wg1.body.position.set(0, 0.56, 6.8);
  wg1.facing = 0;
  grabSim.setInput('g1', makeInput({ grab: false }));
  grabSim.step(PHYSICS.FIXED_DT);
  assert.ok(
    wg2.body.position.z < 7.45,
    `Wall-safe KO throw must clamp release position inside Stadium wall z<7.45 (got z=${wg2.body.position.z.toFixed(2)})`,
  );
  grabSim.dispose();

  // 8) All 6 Ultimates: Croc active dash, Golden/Husky single-hit dedupe, Corgi landing meteor slam, invuln respect
  const testUltSingleHit = (animal: 'golden' | 'husky') => {
    const uSim = new GameSimulation({
      map: 'studio',
      targetScore: 3,
      gameMode: 'brawl',
      roster: [
        { id: 'u1', name: 'Ulter', animal, isBot: false, color: '#ff595e' },
        { id: 'u2', name: 'Victim', animal: 'otter', isBot: false, color: '#1982c4' },
      ],
      customRules: { ...DEFAULT_CUSTOM_RULES, weaponRate: 'off', enableChaos: false, enablePoisonFog: false },
    });
    for (let i = 0; i < 55; i++) uSim.step(PHYSICS.FIXED_DT);
    const uInt = uSim as unknown as {
      fighters: Array<{ id: string; body: CANNON.Body; ultCharge: number; hp: number }>;
    };
    uInt.fighters[0].body.position.set(-0.8, 0.56, 0);
    uInt.fighters[1].body.position.set(0.8, 0.56, 0);
    uInt.fighters[0].ultCharge = 100;
    uSim.flushSnapshot();
    let hitCount = 0;
    for (let t = 0; t < 40; t++) {
      uSim.setInput('u1', makeInput({ ult: t === 0 }));
      uSim.step(PHYSICS.FIXED_DT);
      const snap = uSim.flushSnapshot();
      hitCount += snap.events.filter((e) => e.type === 'hit' && e.targetId === 'u2').length;
    }
    assert.equal(hitCount, 1, `${animal} ULT must hit each target exactly ONCE (no double-hit), got ${hitCount}`);
    uSim.dispose();
  };
  testUltSingleHit('golden');
  testUltSingleHit('husky');

  // 8b) Croc active 0.55s dash hits rival standing 4.0m ahead
  const crocSim = new GameSimulation({
    map: 'studio',
    targetScore: 3,
    gameMode: 'brawl',
    roster: [
      { id: 'c1', name: 'CrocDash', animal: 'croc', isBot: false, color: '#2ecc71' },
      { id: 'c2', name: 'Rival', animal: 'golden', isBot: false, color: '#f1c40f' },
    ],
    customRules: { ...DEFAULT_CUSTOM_RULES, weaponRate: 'off', enableChaos: false, enablePoisonFog: false },
  });
  for (let i = 0; i < 55; i++) crocSim.step(PHYSICS.FIXED_DT);
  const cInt = crocSim as unknown as {
    fighters: Array<{ id: string; body: CANNON.Body; facing: number; ultCharge: number; hp: number }>;
  };
  cInt.fighters[0].body.position.set(-2.0, 0.56, 0);
  cInt.fighters[0].facing = Math.PI / 2;
  cInt.fighters[1].body.position.set(2.0, 0.56, 0); // 4.0m ahead (outside instant 2.8m radius, inside dash path!)
  cInt.fighters[0].ultCharge = 100;
  let crocDashHit = false;
  for (let t = 0; t < 40; t++) {
    crocSim.setInput('c1', makeInput({ ult: t === 0 }));
    crocSim.step(PHYSICS.FIXED_DT);
    if (crocSim.flushSnapshot().events.some((e) => e.text?.includes('CẮN QUĂNG'))) crocDashHit = true;
  }
  assert.ok(crocDashHit && cInt.fighters[1].hp < 100, 'Croc ULT active 0.55s dash must strike rival 4.0m ahead');
  crocSim.dispose();

  // 8c) Corgi landing meteor slam + Dino ULT respecting invulnTimer
  const corgiSim = new GameSimulation({
    map: 'studio',
    targetScore: 3,
    gameMode: 'brawl',
    roster: [
      { id: 'k1', name: 'CorgiMeteor', animal: 'corgi', isBot: false, color: '#f39c12' },
      { id: 'k2', name: 'Rival', animal: 'husky', isBot: false, color: '#3498db' },
    ],
    customRules: { ...DEFAULT_CUSTOM_RULES, weaponRate: 'off', enableChaos: false, enablePoisonFog: false },
  });
  for (let i = 0; i < 55; i++) corgiSim.step(PHYSICS.FIXED_DT);
  const kInt = corgiSim as unknown as {
    fighters: Array<{ id: string; body: CANNON.Body; facing: number; ultCharge: number; hp: number; invulnTimer: number }>;
  };
  kInt.fighters[0].body.position.set(-1.5, 0.56, 0);
  kInt.fighters[0].facing = Math.PI / 2;
  kInt.fighters[1].body.position.set(2.2, 0.56, 0);
  kInt.fighters[0].ultCharge = 100;
  let sawMeteorSlam = false;
  for (let t = 0; t < 85; t++) {
    corgiSim.setInput('k1', makeInput({ ult: t === 0 }));
    corgiSim.step(PHYSICS.FIXED_DT);
    if (corgiSim.flushSnapshot().events.some((e) => e.text?.includes('GIÁNG ĐỊA'))) sawMeteorSlam = true;
  }
  assert.ok(sawMeteorSlam, 'Corgi ULT landing must trigger 💥 GIÁNG ĐỊA! meteor-slam shockwave');

  // Invuln respect check on Dino ULT
  const dinoSim = new GameSimulation({
    map: 'studio',
    targetScore: 3,
    gameMode: 'brawl',
    roster: [
      { id: 'd1', name: 'DinoRoar', animal: 'dino', isBot: false, color: '#27ae60' },
      { id: 'd2', name: 'InvulnFoe', animal: 'otter', isBot: false, color: '#9b59b6' },
    ],
    customRules: { ...DEFAULT_CUSTOM_RULES, weaponRate: 'off', enableChaos: false, enablePoisonFog: false },
  });
  for (let i = 0; i < 55; i++) dinoSim.step(PHYSICS.FIXED_DT);
  const dInt = dinoSim as unknown as {
    fighters: Array<{ id: string; body: CANNON.Body; ultCharge: number; hp: number; invulnTimer: number }>;
  };
  dInt.fighters[0].body.position.set(-0.6, 0.56, 0);
  dInt.fighters[1].body.position.set(0.6, 0.56, 0);
  dInt.fighters[0].ultCharge = 100;
  dInt.fighters[1].invulnTimer = 1.0;
  dinoSim.setInput('d1', makeInput({ ult: true }));
  for (let t = 0; t < 12; t++) dinoSim.step(PHYSICS.FIXED_DT);
  assert.equal(dInt.fighters[1].hp, 100, 'Ultimates must respect target invulnTimer');
  corgiSim.dispose();
  dinoSim.dispose();

  console.log(
    '   ✓ Packages 1 & 3 (Soccer winnerName/0:00/respawn, no-fog 0:00, Candy celebrate, Dojo hazard lock, 1-touch swap/drop, Counter Triangle, Grab anti-exploit & wall-safe throw, all 6 ULTs) verified.',
  );
}

function httpGetRaw(
  url: string,
  headers: Record<string, string> = {},
): Promise<{ status: number; headers: http.IncomingHttpHeaders; body: Buffer }> {
  return new Promise((resolve, reject) => {
    const req = http.get(url, { headers }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (chunk: Buffer) => chunks.push(chunk));
      res.on('end', () => {
        resolve({
          status: res.statusCode ?? 0,
          headers: res.headers,
          body: Buffer.concat(chunks),
        });
      });
    });
    req.on('error', reject);
  });
}

class WsTestClient {
  readonly ws: WebSocket;
  readonly messages: ServerMessage[] = [];
  playerId: string | null = null;
  latestLobby: LobbyState | null = null;
  snapshots: GameSnapshot[] = [];
  rawSnapshotBytes: number[] = [];

  private readonly snapshotDecoder = createWireSnapshotDecoder();
  private waiters: Array<{
    predicate: (msg: ServerMessage) => boolean;
    resolve: (msg: ServerMessage) => void;
    reject: (err: Error) => void;
  }> = [];

  constructor(url: string) {
    this.ws = new WebSocket(url);
    this.ws.on('message', (data) => {
      const rawText = data.toString();
      const msg = JSON.parse(rawText) as ServerMessage;
      if (msg.type === 'game_snapshot') {
        this.rawSnapshotBytes.push(Buffer.byteLength(rawText, 'utf8'));
        msg.snapshot = this.snapshotDecoder.decode(msg.snapshot);
        this.snapshots.push(msg.snapshot);
      } else if (msg.type === 'room_joined') {
        this.playerId = msg.playerId;
        this.latestLobby = msg.lobby;
      } else if (msg.type === 'lobby_state') {
        this.latestLobby = msg.lobby;
      }
      this.messages.push(msg);

      for (let i = this.waiters.length - 1; i >= 0; i--) {
        const w = this.waiters[i];
        if (w.predicate(msg)) {
          this.waiters.splice(i, 1);
          w.resolve(msg);
        }
      }
    });
  }

  async open(): Promise<void> {
    if (this.ws.readyState === WebSocket.OPEN) return;
    await new Promise<void>((resolve, reject) => {
      this.ws.once('open', () => resolve());
      this.ws.once('error', (err) => reject(err));
    });
  }

  send(msg: ClientMessage): void {
    this.ws.send(JSON.stringify(msg));
  }

  waitFor(predicate: (msg: ServerMessage) => boolean, timeoutMs = 6000): Promise<ServerMessage> {
    const existing = this.messages.find(predicate);
    if (existing) return Promise.resolve(existing);

    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        const idx = this.waiters.findIndex((w) => w.resolve === resolve);
        if (idx !== -1) this.waiters.splice(idx, 1);
        reject(new Error(`Timed out after ${timeoutMs}ms waiting for WebSocket message`));
      }, timeoutMs);

      this.waiters.push({
        predicate,
        resolve: (msg) => {
          clearTimeout(timer);
          resolve(msg);
        },
        reject: (err) => {
          clearTimeout(timer);
          reject(err);
        },
      });
    });
  }

  close(): void {
    try {
      this.ws.close();
    } catch {
      // ignore
    }
  }
}

async function waitForServer(url: string, timeoutMs = 10000): Promise<Response> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return res;
    } catch {
      // Retry until ready
    }
    await delay(120);
  }
  throw new Error(`Server at ${url} did not respond within ${timeoutMs}ms`);
}

async function terminateProcess(proc: ChildProcess): Promise<void> {
  if (proc.exitCode !== null || proc.killed) return;
  proc.kill('SIGTERM');
  await Promise.race([
    new Promise<void>((resolve) => proc.once('exit', () => resolve())),
    delay(2500),
  ]);
  if (proc.exitCode === null && process.platform === 'win32' && proc.pid) {
    await new Promise<void>((resolve) => {
      const killer = spawn('taskkill', ['/PID', String(proc.pid), '/T', '/F'], {
        stdio: 'ignore',
      });
      killer.once('exit', () => resolve());
      killer.once('error', () => resolve());
    });
  }
}

async function verifyMultiplayerServerE2E(): Promise<void> {
  console.log('3) Testing dist/server/index.js HTTP + WebSocket multiplayer E2E on PORT=3456...');
  const serverPath = path.resolve(process.cwd(), 'dist/server/index.js');
  const proc = spawn(process.execPath, [serverPath], {
    cwd: process.cwd(),
    env: { ...process.env, PORT: '3456' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let stdout = '';
  let stderr = '';
  proc.stdout?.on('data', (chunk) => {
    stdout += chunk.toString();
  });
  proc.stderr?.on('data', (chunk) => {
    stderr += chunk.toString();
  });

  let c1: WsTestClient | null = null;
  let c2: WsTestClient | null = null;

  try {
    const lanRes = await waitForServer('http://127.0.0.1:3456/api/lan-info');
    const lanInfo = (await lanRes.json()) as LanInfo;
    assert.ok(Array.isArray(lanInfo.ips), 'lan-info ips must be an array');
    assert.equal(lanInfo.port, 3456, 'lan-info port must equal 3456');
    assert.ok('publicUrl' in lanInfo, 'lan-info must include publicUrl field');

    const htmlRes = await fetch('http://127.0.0.1:3456/');
    assert.equal(htmlRes.status, 200, 'GET / should return 200');
    const html = await htmlRes.text();
    assert.ok(html.includes('Fluffy Brawl'), 'GET / should serve dist/client/index.html');

    // Verify gzip compression on static JS bundle & ETag/304 caching on /models/*.glb
    const scriptMatch = html.match(/src="(\/assets\/[^"]+\.js)"/);
    if (scriptMatch) {
      const jsPath = scriptMatch[1];
      const gzRes = await httpGetRaw(`http://127.0.0.1:3456${jsPath}`, {
        'Accept-Encoding': 'gzip',
      });
      assert.equal(gzRes.status, 200, `GET ${jsPath} (gzip) should return 200`);
      assert.equal(gzRes.headers['content-encoding'], 'gzip', `GET ${jsPath} must serve Content-Encoding: gzip`);
      const unzipped = gunzipSync(gzRes.body);
      assert.ok(
        gzRes.body.length < unzipped.length * 0.5,
        `Expected gzipped JS bundle (${gzRes.body.length}B) to be <50% of raw (${unzipped.length}B)`,
      );
      const jsEtag = gzRes.headers.etag;
      assert.ok(typeof jsEtag === 'string' && jsEtag.length > 0, `GET ${jsPath} must include ETag`);
      const notModJs = await httpGetRaw(`http://127.0.0.1:3456${jsPath}`, {
        'Accept-Encoding': 'gzip',
        'If-None-Match': jsEtag,
      });
      assert.equal(notModJs.status, 304, `GET ${jsPath} with matching If-None-Match must return 304`);
    }

    const glbRes = await httpGetRaw('http://127.0.0.1:3456/models/corgi.glb');
    assert.equal(glbRes.status, 200, 'GET /models/corgi.glb should return 200');
    const glbCc = String(glbRes.headers['cache-control'] ?? '');
    assert.ok(
      glbCc.includes('max-age=3600') && !glbCc.includes('no-store'),
      `Expected /models/corgi.glb Cache-Control to include max-age=3600 without no-store, got "${glbCc}"`,
    );
    const glbEtag = glbRes.headers.etag;
    assert.ok(typeof glbEtag === 'string' && glbEtag.length > 0, 'GET /models/corgi.glb must include strong ETag');
    const glb304 = await httpGetRaw('http://127.0.0.1:3456/models/corgi.glb', {
      'If-None-Match': glbEtag,
    });
    assert.equal(glb304.status, 304, 'GET /models/corgi.glb with matching If-None-Match must return 304');

    const manifestRes = await fetch('http://127.0.0.1:3456/models/manifest.json');
    assert.equal(manifestRes.status, 200, 'GET /models/manifest.json should return 200');
    const manifestJson = (await manifestRes.json()) as { models?: Record<string, string> };
    assert.ok(manifestJson && typeof manifestJson.models === 'object', 'manifest.json must contain models object');
    for (const modelAnimal of ['corgi', 'croc', 'dino', 'otter', 'golden', 'husky'] as const) {
      const modelPath = manifestJson.models[modelAnimal];
      assert.equal(modelPath, `/models/${modelAnimal}.glb`, `manifest must list /models/${modelAnimal}.glb`);
      const glbRes = await fetch(`http://127.0.0.1:3456${modelPath}`);
      assert.equal(glbRes.status, 200, `GET ${modelPath} should return HTTP 200`);
      const glbBuf = await glbRes.arrayBuffer();
      assert.ok(glbBuf.byteLength > 1000, `Expected non-empty binary for ${modelPath}, got ${glbBuf.byteLength}B`);
      const magic = new TextDecoder().decode(new Uint8Array(glbBuf, 0, 4));
      assert.equal(magic, 'glTF', `${modelPath} must start with glTF binary magic header`);
    }

    const client1 = new WsTestClient('ws://127.0.0.1:3456/ws');
    const client2 = new WsTestClient('ws://127.0.0.1:3456/ws');
    c1 = client1;
    c2 = client2;
    await Promise.all([client1.open(), client2.open()]);

    // Host creates room with initial accessory
    client1.send({ type: 'create_room', name: 'HostCorgi', animal: 'corgi', accessory: 'goggles' });
    const joined1 = await client1.waitFor((m) => m.type === 'room_joined');
    assert.equal(joined1.type, 'room_joined');
    const roomCode = joined1.roomCode;
    assert.match(roomCode, /^[A-Z0-9]{4}$/, `Room code should be 4 chars, got ${roomCode}`);
    assert.equal(joined1.lobby.players[0]?.accessory, 'goggles', 'Host initial accessory should be goggles');

    // Guest joins room with initial accessory
    client2.send({ type: 'join_room', roomCode, name: 'GuestCroc', animal: 'croc', accessory: 'scarf' });
    const joined2 = await client2.waitFor((m) => m.type === 'room_joined');
    assert.equal(joined2.type, 'room_joined');
    assert.equal(joined2.roomCode, roomCode);
    await client1.waitFor((m) => m.type === 'lobby_state' && m.lobby.players.length === 2);

    // Switch animals + multi-slot loadout + skin + team + sticker chat + ready + update settings
    client1.send({ type: 'select_animal', animal: 'dino' });
    client1.send({
      type: 'select_loadout',
      loadout: { head: 'crown', eyes: 'sunglasses', back: 'angel_wings' },
    });
    client1.send({ type: 'select_skin', skin: 'golden' });
    client1.send({ type: 'select_cosmetics', trail: 'flame', title: 'hotpot_god' });
    client1.send({ type: 'select_team', team: 'red' });
    client2.send({ type: 'select_animal', animal: 'otter' });
    client2.send({ type: 'select_accessory', accessory: 'cape' });
    client2.send({ type: 'select_skin', skin: 'sakura' });
    client2.send({ type: 'select_cosmetics', trail: 'snow', title: 'ice_storm' });
    client2.send({ type: 'select_team', team: 'blue' });
    client2.send({ type: 'toggle_ready' });
    client1.send({ type: 'lobby_chat', stickerId: 'soccer' });
    client1.send({
      type: 'update_settings',
      settings: { map: 'iceberg', botCount: 2, targetScore: 2, botDifficulty: 'insane', gameMode: 'teams' },
    });

    const chatBroadcast = await client2.waitFor((m) => m.type === 'lobby_chat');
    assert.equal(chatBroadcast.type, 'lobby_chat');
    assert.equal(chatBroadcast.message.emoji, '⚽');

    await client2.waitFor(
      (m) =>
        m.type === 'lobby_state' &&
        m.lobby.settings.map === 'iceberg' &&
        m.lobby.settings.botCount === 2 &&
        m.lobby.settings.botDifficulty === 'insane' &&
        m.lobby.settings.gameMode === 'teams' &&
        m.lobby.players.some(
          (p) =>
            p.id === client1.playerId &&
            p.animal === 'dino' &&
            p.accessory === 'crown' &&
            p.skin === 'golden' &&
            p.loadout?.eyes === 'sunglasses' &&
            p.loadout?.back === 'angel_wings' &&
            p.team === 'red',
        ) &&
        m.lobby.players.some(
          (p) =>
            p.id === client2.playerId &&
            p.animal === 'otter' &&
            p.accessory === 'cape' &&
            p.skin === 'sakura' &&
            p.team === 'blue' &&
            p.ready,
        ),
    );

    // Start match
    client1.send({ type: 'start_game' });
    const [firstSnapMsg1, firstSnapMsg2] = await Promise.all([
      client1.waitFor((m) => m.type === 'game_snapshot' && !m.snapshot.isPlaza),
      client2.waitFor((m) => m.type === 'game_snapshot' && !m.snapshot.isPlaza),
    ]);
    assert.equal(firstSnapMsg1.type, 'game_snapshot');
    assert.equal(firstSnapMsg2.type, 'game_snapshot');
    assert.equal(firstSnapMsg1.snapshot.map, 'iceberg');
    assert.equal(firstSnapMsg1.snapshot.fighters.length, 4, 'Expected 2 players + 2 bots = 4 fighters');
    assert.equal(
      firstSnapMsg1.snapshot.fighters.find((f) => f.id === client1.playerId)?.accessory,
      'crown',
      'Player 1 accessory should carry into match snapshot'
    );
    assert.equal(
      firstSnapMsg1.snapshot.fighters.find((f) => f.id === client1.playerId)?.skin,
      'golden',
      'Player 1 skin should carry into match snapshot'
    );
    assert.equal(
      firstSnapMsg1.snapshot.fighters.find((f) => f.id === client1.playerId)?.trail,
      'flame',
      'Player 1 trail should carry into match snapshot via select_cosmetics'
    );
    assert.equal(
      firstSnapMsg1.snapshot.fighters.find((f) => f.id === client1.playerId)?.title,
      'hotpot_god',
      'Player 1 title should carry into match snapshot via select_cosmetics'
    );
    assert.equal(
      firstSnapMsg1.snapshot.fighters.find((f) => f.id === client2.playerId)?.accessory,
      'cape',
      'Player 2 accessory should carry into match snapshot'
    );

    // Check GET /api/rooms exposes live room metadata
    const roomsRes = await fetch('http://127.0.0.1:3456/api/rooms');
    assert.equal(roomsRes.status, 200, 'Expected GET /api/rooms HTTP 200');
    const roomsBody = (await roomsRes.json()) as { rooms: PublicRoomInfo[] };
    const listed = roomsBody.rooms.find((r) => r.roomCode === roomCode);
    assert.ok(listed, `Expected GET /api/rooms to list active room ${roomCode}`);
    assert.equal(listed.playerCount, 2);
    assert.equal(listed.maxFighters, PHYSICS.MAX_FIGHTERS);
    assert.equal(listed.spectatorCount, 0);
    assert.equal(listed.phase, 'playing');
    assert.equal(
      firstSnapMsg1.snapshot.fighters.find((f) => f.id === client2.playerId)?.skin,
      'sakura',
      'Player 2 skin should carry into match snapshot'
    );

    const initialPos = new Map<string, { x: number; z: number }>();
    for (const f of firstSnapMsg1.snapshot.fighters) {
      initialPos.set(f.id, { x: f.x, z: f.z });
    }

    // Drive both players with inputs over ~1.2 seconds (including seq for reconciliation check)
    for (let step = 0; step < 30; step++) {
      client1.send({
        type: 'input',
        input: makeInput({
          moveX: 1,
          moveZ: 0.35,
          sprint: true,
          jump: step === 4,
          punch: step === 10 || step === 20,
          seq: step + 1,
        }),
      });
      client2.send({
        type: 'input',
        input: makeInput({
          moveX: -1,
          moveZ: -0.35,
          sprint: true,
          headbutt: step === 12,
          seq: step + 1,
        }),
      });
      await delay(40);
    }

    const matchSnaps1 = client1.snapshots.filter((s) => !s.isPlaza && s.map === 'iceberg');
    const matchSnaps2 = client2.snapshots.filter((s) => !s.isPlaza && s.map === 'iceberg');
    assert.ok(matchSnaps1.length >= 10, `Expected c1 to receive >=10 snapshots, got ${matchSnaps1.length}`);
    assert.ok(matchSnaps2.length >= 10, `Expected c2 to receive >=10 snapshots, got ${matchSnaps2.length}`);

    const latest1 = matchSnaps1[matchSnaps1.length - 1];
    const latest2 = matchSnaps2[matchSnaps2.length - 1];
    assertFiniteSnapshot(latest1, 'ws-c1-latest');
    assertFiniteSnapshot(latest2, 'ws-c2-latest');

    // Verify WebSocket ping -> pong RTT response
    const pingSentAt = 123456.75;
    client1.send({ type: 'ping', t: pingSentAt });
    const pongMsg = await client1.waitFor((m) => m.type === 'pong');
    assert.equal(pongMsg.type, 'pong');
    assert.equal(pongMsg.t, pingSentAt, 'Server pong must echo exact client ping timestamp');

    // Verify compactSnapshot 2-decimal rounding on broadcasted snapshots from tickAllRooms
    const isRounded2 = (n: number): boolean => Math.abs(n - Math.round(n * 100) / 100) < 1e-9;
    assert.ok(isRounded2(latest1.roundTimer), `Expected rounded roundTimer, got ${latest1.roundTimer}`);
    for (const f of latest1.fighters) {
      for (const val of [f.x, f.y, f.z, f.vx, f.vy, f.vz, f.facing, f.stamina]) {
        assert.ok(isRounded2(val), `Expected <=2 decimal rounded value on fighter ${f.id}, got ${val}`);
      }
    }

    const movedEnough = (f: FighterSnapshot): boolean => {
      const init = initialPos.get(f.id)!;
      return Math.hypot(f.x - init.x, f.z - init.z) > 0.4;
    };

    const p1Latest = latest1.fighters.find((f) => f.id === client1.playerId)!;
    const p2Latest = latest2.fighters.find((f) => f.id === client2.playerId)!;
    const botsLatest = latest1.fighters.filter((f) => f.isBot);

    assert.ok(movedEnough(p1Latest), 'Player 1 should move from spawn in game_snapshot');
    assert.ok(movedEnough(p2Latest), 'Player 2 should move from spawn in game_snapshot');
    assert.ok(botsLatest.some(movedEnough), 'Bots should move in game_snapshot');
    assert.ok((latest1.tick ?? 0) >= 1, `Expected monotonic snapshot tick >= 1, got ${latest1.tick}`);
    assert.ok((p1Latest.lastInputSeq ?? 0) >= 1, `Expected player 1 lastInputSeq >= 1, got ${p1Latest.lastInputSeq}`);
    assert.ok((p2Latest.lastInputSeq ?? 0) >= 1, `Expected player 2 lastInputSeq >= 1, got ${p2Latest.lastInputSeq}`);

    console.log(
      `   ✓ Server /api/lan-info, room ${roomCode}, ping/pong, 2-decimal rounded 40Hz snapshots (${matchSnaps1.length}/${matchSnaps2.length}) verified.`
    );

    // 4) Verify WebRTC P2P signaling relay, rtc_ready, and p2p_start
    const p2pHost = new WsTestClient('ws://127.0.0.1:3456/ws');
    const p2pGuest = new WsTestClient('ws://127.0.0.1:3456/ws');
    await Promise.all([p2pHost.open(), p2pGuest.open()]);
    try {
      p2pHost.send({ type: 'create_room', name: 'P2PHost', animal: 'corgi' });
      const p2pJoined1 = await p2pHost.waitFor((m) => m.type === 'room_joined');
      assert.equal(p2pJoined1.type, 'room_joined');

      p2pGuest.send({ type: 'join_room', roomCode: p2pJoined1.roomCode, name: 'P2PGuest', animal: 'golden' });
      await p2pGuest.waitFor((m) => m.type === 'room_joined');
      await p2pHost.waitFor((m) => m.type === 'lobby_state' && m.lobby.players.length === 2);

      // Signal offer & answer relay
      p2pHost.send({
        type: 'rtc_signal',
        targetId: p2pGuest.playerId!,
        signal: { kind: 'offer', sdp: 'v=0-offer-test' },
      });
      const relayedOffer = await p2pGuest.waitFor(
        (m) => m.type === 'rtc_signal' && m.signal.kind === 'offer'
      );
      assert.equal(relayedOffer.type, 'rtc_signal');
      assert.equal(relayedOffer.fromId, p2pHost.playerId);

      p2pGuest.send({
        type: 'rtc_signal',
        targetId: p2pHost.playerId!,
        signal: { kind: 'answer', sdp: 'v=0-answer-test' },
      });
      const relayedAnswer = await p2pHost.waitFor(
        (m) => m.type === 'rtc_signal' && m.signal.kind === 'answer'
      );
      assert.equal(relayedAnswer.type, 'rtc_signal');
      assert.equal(relayedAnswer.fromId, p2pGuest.playerId);

      // Guest reports WebRTC DataChannels open -> rtc_ready
      p2pGuest.send({ type: 'rtc_ready', ready: true });
      await p2pHost.waitFor(
        (m) =>
          m.type === 'lobby_state' &&
          m.lobby.players.some((p) => p.id === p2pGuest.playerId && p.p2pReady === true)
      );

      // Host starts P2P match -> both receive p2p_start
      p2pHost.send({ type: 'start_game', mode: 'p2p' });
      const [start1, start2] = await Promise.all([
        p2pHost.waitFor((m) => m.type === 'p2p_start'),
        p2pGuest.waitFor((m) => m.type === 'p2p_start'),
      ]);
      assert.equal(start1.type, 'p2p_start');
      assert.equal(start2.type, 'p2p_start');
      assert.equal(start1.roster.length, 5, 'Expected 2 humans + 3 default bots in p2p_start roster');

      // Host returns room to lobby via p2p_match_ended
      p2pHost.send({ type: 'p2p_match_ended' });
      await p2pGuest.waitFor((m) => m.type === 'lobby_state' && m.lobby.phase === 'lobby');
      console.log(`   ✓ WebRTC P2P signaling relay, rtc_ready, p2p_start, and p2p_match_ended (room ${p2pJoined1.roomCode}) verified.`);

      // 5) Verify WS vote_map & seamless server auto-rematch onto winnerMap
      p2pHost.send({
        type: 'update_settings',
        settings: { map: 'iceberg', botCount: 0, targetScore: 1, gameMode: 'brawl' },
      });
      await p2pGuest.waitFor(
        (m) =>
          m.type === 'lobby_state' &&
          m.lobby.settings.map === 'iceberg' &&
          m.lobby.settings.botCount === 0 &&
          m.lobby.settings.targetScore === 1,
      );
      p2pHost.send({ type: 'start_game', mode: 'server' });
      await p2pHost.waitFor((m) => m.type === 'game_snapshot' && !m.snapshot.isPlaza && m.snapshot.map === 'iceberg');

      // Walk guest off iceberg deck into cold water until eliminated -> host wins match -> photoSnap -> mapVote
      for (let tick = 0; tick < 180; tick++) {
        p2pGuest.send({
          type: 'input',
          input: makeInput({ moveX: 0, moveZ: 1, sprint: true, seq: tick + 1 }),
        });
        const mvFound = p2pHost.messages.find(
          (m) => m.type === 'game_snapshot' && !m.snapshot.isPlaza && m.snapshot.phase === 'match_end' && m.snapshot.mapVote,
        );
        if (mvFound) break;
        await delay(50);
      }

      const voteReadyMsg = await p2pHost.waitFor(
        (m) => m.type === 'game_snapshot' && !m.snapshot.isPlaza && m.snapshot.phase === 'match_end' && Boolean(m.snapshot.mapVote),
        12000,
      );
      assert.equal(voteReadyMsg.type, 'game_snapshot');
      const mvOpts = voteReadyMsg.snapshot.mapVote!.options;
      assert.equal(mvOpts.length, 3, 'WS mapVote must expose 3 distinct map options');
      const chosenMap = mvOpts.find((m) => m !== 'iceberg') ?? mvOpts[0];

      p2pHost.send({ type: 'vote_map', map: chosenMap });
      p2pGuest.send({ type: 'vote_map', map: chosenMap });

      await p2pHost.waitFor(
        (m) =>
          m.type === 'game_snapshot' &&
          m.snapshot.mapVote?.votesByPlayerId[p2pHost.playerId!] === chosenMap &&
          m.snapshot.mapVote?.votesByPlayerId[p2pGuest.playerId!] === chosenMap,
        6000,
      );
      const rematchedSnap = await p2pHost.waitFor(
        (m) =>
          m.type === 'game_snapshot' &&
          !m.snapshot.isPlaza &&
          m.snapshot.phase === 'playing' &&
          m.snapshot.map === chosenMap,
        10000,
      );
      assert.equal(rematchedSnap.type, 'game_snapshot');
      console.log(`   ✓ WS vote_map & seamless server rematch onto "${chosenMap}" verified.`);
    } finally {
      p2pHost.close();
      p2pGuest.close();
    }

    // 6) Verify 11-player Spectator Queue (>10 active cap), auto-server on >=7 humans, leave rotation, play_again rotation, sessionLeaderboard, onFireStreak & WS dojo_spawn_weapon
    const qClients: WsTestClient[] = [];
    for (let i = 0; i < 11; i++) {
      const qc = new WsTestClient('ws://127.0.0.1:3456/ws');
      await qc.open();
      qClients.push(qc);
    }
    try {
      const qHost = qClients[0];
      qHost.send({
        type: 'create_room',
        name: 'QHost',
        animal: 'corgi',
        trail: 'starlight',
        title: 'blackhole_king',
      });
      const qJoined0 = await qHost.waitFor((m) => m.type === 'room_joined');
      assert.equal(qJoined0.type, 'room_joined');
      const qCode = qJoined0.roomCode;

      for (let i = 1; i < 11; i++) {
        qClients[i].send({
          type: 'join_room',
          roomCode: qCode,
          name: `QPlayer${i + 1}`,
          animal: ANIMAL_IDS[i % ANIMAL_IDS.length],
        });
        await qClients[i].waitFor((m) => m.type === 'room_joined');
      }

      const fullLobbyMsg = await qHost.waitFor(
        (m) => m.type === 'lobby_state' && m.lobby.players.length === 11,
      );
      assert.equal(fullLobbyMsg.type, 'lobby_state');
      assert.equal(fullLobbyMsg.lobby.maxRoomPlayers, 12, 'LobbyState must report maxRoomPlayers = 12');
      assert.equal(fullLobbyMsg.lobby.maxFighters, 10, 'LobbyState must report maxFighters = 10');
      assert.equal(
        fullLobbyMsg.lobby.players.filter((p) => !p.isSpectatorQueue).length,
        10,
        'First 10 players must be active fighters',
      );
      const q11Id = qClients[10].playerId!;
      assert.equal(
        fullLobbyMsg.lobby.players.find((p) => p.id === q11Id)?.isSpectatorQueue,
        true,
        '11th player must enter with isSpectatorQueue: true',
      );

      const rooms11Res = await fetch('http://127.0.0.1:3456/api/rooms');
      assert.equal(rooms11Res.status, 200);
      const rooms11Json = (await rooms11Res.json()) as { rooms: PublicRoomInfo[] };
      const listedQ = rooms11Json.rooms.find((r) => r.roomCode === qCode);
      assert.ok(listedQ, 'GET /api/rooms must include 11-player room');
      assert.equal(listedQ.playerCount, 11);
      assert.equal(listedQ.maxFighters, 10);
      assert.equal(listedQ.spectatorCount, 1);

      // Verify when an active player leaves in lobby, 11th queued player promotes to active immediately, then re-join fills queue again
      const leavingClient = qClients[9];
      leavingClient.send({ type: 'leave_room' });
      const promotedLobbyMsg = await qHost.waitFor(
        (m) =>
          m.type === 'lobby_state' &&
          m.lobby.players.length === 10 &&
          m.lobby.players.find((p) => p.id === q11Id)?.isSpectatorQueue === false,
      );
      assert.equal(promotedLobbyMsg.type, 'lobby_state');
      // Re-join leavingClient as 11th -> becomes new queued spectator (qLastId)
      leavingClient.send({
        type: 'join_room',
        roomCode: qCode,
        name: 'QPlayer11Rejoin',
        animal: 'husky',
      });
      await leavingClient.waitFor((m) => m.type === 'room_joined');
      const rejoinedLobbyMsg = await qHost.waitFor(
        (m) =>
          m.type === 'lobby_state' &&
          m.lobby.players.length === 11 &&
          m.lobby.players.find((p) => p.id === leavingClient.playerId)?.isSpectatorQueue === true,
      );
      assert.equal(rejoinedLobbyMsg.type, 'lobby_state');
      const qQueuedId = leavingClient.playerId!;
      const qQueuedClient = leavingClient;

      qHost.send({
        type: 'update_settings',
        settings: {
          map: 'iceberg',
          botCount: 0,
          targetScore: 1,
          gameMode: 'brawl',
          customRules: {
            oneHitKo: true,
            knockbackMult: 2,
            gravityPreset: 'normal',
            weaponRate: 'off',
            enablePoisonFog: false,
            enableChaos: false,
            enableColdSwim: false,
          },
        },
      });
      await qHost.waitFor(
        (m) =>
          m.type === 'lobby_state' &&
          m.lobby.settings.map === 'iceberg' &&
          m.lobby.settings.customRules?.oneHitKo === true &&
          m.lobby.settings.customRules?.enableColdSwim === false,
      );

      // Even if client requests mode: 'p2p' with 10 active humans (>=7), server enforces authoritative game_snapshot!
      qHost.send({ type: 'start_game', mode: 'p2p' });
      const m1Start = await qHost.waitFor(
        (m) => m.type === 'game_snapshot' && !m.snapshot.isPlaza && m.snapshot.map === 'iceberg',
      );
      assert.equal(m1Start.type, 'game_snapshot');
      assert.equal(m1Start.snapshot.fighters.length, 10, 'Match fighters must support all 10 active players');
      assert.ok(
        !m1Start.snapshot.fighters.some((f) => f.id === qQueuedId),
        '11th queued spectator must not spawn in fighters',
      );

      // Queued 11th spectator throws a mini_bomb live during Match 1
      qQueuedClient.send({
        type: 'input',
        input: makeInput({ punch: true, spectatorItem: 'mini_bomb', seq: 1 }),
      });
      const specThrowSnap = await qHost.waitFor(
        (m) =>
          m.type === 'game_snapshot' &&
          Boolean(m.snapshot.projectiles?.some((p) => p.kind === 'mini_bomb' && p.ownerId === qQueuedId)),
      );
      assert.equal(specThrowSnap.type, 'game_snapshot');

      // Eliminate active non-host fighters quickly by walking radially outward off iceberg with enableColdSwim: false
      const m1OutVecs = new Map<string, { mx: number; mz: number }>();
      for (const f of m1Start.snapshot.fighters) {
        const d = Math.hypot(f.x, f.z) || 1;
        m1OutVecs.set(f.id, { mx: f.x / d, mz: f.z / d });
      }
      for (let tick = 0; tick < 180; tick++) {
        for (const qc of qClients.slice(1)) {
          if (qc === qQueuedClient) continue;
          const vec = (qc.playerId ? m1OutVecs.get(qc.playerId) : null) ?? { mx: 0, mz: 1 };
          qc.send({
            type: 'input',
            input: makeInput({ moveX: vec.mx, moveZ: vec.mz, sprint: true, seq: tick + 1 }),
          });
        }
        const m1End = qHost.messages.find(
          (m) => m.type === 'game_snapshot' && !m.snapshot.isPlaza && m.snapshot.phase === 'match_end',
        );
        if (m1End) break;
        await delay(50);
      }
      const m1EndMsg = await qHost.waitFor(
        (m) => m.type === 'game_snapshot' && !m.snapshot.isPlaza && m.snapshot.phase === 'match_end',
        10000,
      );
      assert.equal(m1EndMsg.type, 'game_snapshot');
      assert.equal(m1EndMsg.snapshot.winnerId, qHost.playerId, 'Host should win Match 1');
      const lb1 = m1EndMsg.snapshot.sessionLeaderboard?.find((e) => e.playerId === qHost.playerId);
      assert.ok(lb1 && lb1.wins === 1 && lb1.winStreak === 1, 'sessionLeaderboard must record Match 1 win');

      // play_again -> queued 11th player rotates FAIRLY into active fighters, while Match 2 runs for Host winStreak = 2
      const prePlayAgainIdx = qHost.messages.length;
      qHost.send({ type: 'play_again' });
      await qHost.waitFor(
        (m) =>
          m.type === 'lobby_state' &&
          m.lobby.players.find((p) => p.id === qQueuedId)?.isSpectatorQueue === false,
      );
      const m2Start = await qHost.waitFor(
        (m) =>
          qHost.messages.indexOf(m) >= prePlayAgainIdx &&
          m.type === 'game_snapshot' &&
          !m.snapshot.isPlaza &&
          m.snapshot.phase === 'playing' &&
          m.snapshot.fighters.some((f) => f.id === qQueuedId),
      );
      assert.equal(m2Start.type, 'game_snapshot');
      assert.equal(m2Start.snapshot.fighters.length, 10);

      // Eliminate all active non-host fighters in Match 2 so Host hits winStreak === 2 -> onFireStreak === true
      const activeNonHostIds = new Set(
        m2Start.snapshot.fighters.filter((f) => f.id !== qHost.playerId).map((f) => f.id),
      );
      const m2OutVecs = new Map<string, { mx: number; mz: number }>();
      for (const f of m2Start.snapshot.fighters) {
        const d = Math.hypot(f.x, f.z) || 1;
        m2OutVecs.set(f.id, { mx: f.x / d, mz: f.z / d });
      }
      const m2StartIdx = qHost.messages.length;
      for (let tick = 0; tick < 180; tick++) {
        for (const qc of qClients.slice(1)) {
          if (qc.playerId && activeNonHostIds.has(qc.playerId)) {
            const vec = m2OutVecs.get(qc.playerId) ?? { mx: 0, mz: 1 };
            qc.send({
              type: 'input',
              input: makeInput({ moveX: vec.mx, moveZ: vec.mz, sprint: true, seq: 300 + tick }),
            });
          }
        }
        const m2End = qHost.messages.slice(m2StartIdx).find(
          (m) => m.type === 'game_snapshot' && !m.snapshot.isPlaza && m.snapshot.phase === 'match_end',
        );
        if (m2End) break;
        await delay(50);
      }
      const m2EndMsg = await qHost.waitFor(
        (m) =>
          qHost.messages.indexOf(m) >= m2StartIdx &&
          m.type === 'game_snapshot' &&
          !m.snapshot.isPlaza &&
          m.snapshot.phase === 'match_end',
        10000,
      );
      assert.equal(m2EndMsg.type, 'game_snapshot');
      const lb2 = m2EndMsg.snapshot.sessionLeaderboard?.find((e) => e.playerId === qHost.playerId);
      assert.ok(lb2 && lb2.wins === 2 && lb2.winStreak === 2, 'sessionLeaderboard must track winStreak === 2');
      assert.equal(
        m2EndMsg.snapshot.fighters.find((f) => f.id === qHost.playerId)?.onFireStreak,
        true,
        'Fighter with winStreak >= 2 must have onFireStreak: true',
      );

      // Standalone solo Dojo WS check -> verify legacy removed animal ID falls back to 'corgi' + start_game with 1 human + dojo_spawn_weapon
      const dojoClient = new WsTestClient('ws://127.0.0.1:3456/ws');
      await dojoClient.open();
      try {
        dojoClient.send({ type: 'create_room', name: 'DojoWS', animal: 'panda' as unknown as AnimalId });
        const dojoJoined = await dojoClient.waitFor((m) => m.type === 'room_joined');
        assert.equal(dojoJoined.type, 'room_joined');
        assert.equal(
          dojoJoined.lobby.players[0]?.animal,
          'corgi',
          'Server RoomManager must normalize legacy removed animal ID in create_room to "corgi"',
        );
        dojoClient.send({
          type: 'update_settings',
          settings: { map: 'stadium', gameMode: 'dojo', botCount: 0 },
        });
        await dojoClient.waitFor((m) => m.type === 'lobby_state' && m.lobby.settings.gameMode === 'dojo');
        dojoClient.send({ type: 'start_game', mode: 'server' });
        const dojoStart = await dojoClient.waitFor((m) => m.type === 'game_snapshot' && m.snapshot.gameMode === 'dojo');
        assert.equal(dojoStart.type, 'game_snapshot');
        assert.equal(dojoStart.snapshot.fighters.filter((f) => f.isDummy).length, 2);
        dojoClient.send({ type: 'dojo_spawn_weapon', weapon: 'shovel' });
        const dojoWpnSnap = await dojoClient.waitFor(
          (m) => m.type === 'game_snapshot' && m.snapshot.weapons.some((w) => w.type === 'shovel'),
        );
        assert.equal(dojoWpnSnap.type, 'game_snapshot');
      } finally {
        dojoClient.close();
      }

      console.log(
        '   ✓ WS 11-player Spectator Queue (>10 cap), 7+ server enforcement, leave promotion, fair rotation, sessionLeaderboard, onFireStreak, GET /api/rooms & dojo_spawn_weapon verified.',
      );

      // 7) Verify Season 2.0 WS Live Lobby Plaza (isPlaza: true, plaza_interact, vote pad -> settings.map) & set_custom_map
      const plazaHost = new WsTestClient('ws://127.0.0.1:3456/ws');
      const plazaGuest = new WsTestClient('ws://127.0.0.1:3456/ws');
      await Promise.all([plazaHost.open(), plazaGuest.open()]);
      try {
        plazaHost.send({ type: 'create_room', name: 'PlazaHost', animal: 'otter' });
        const pj1 = await plazaHost.waitFor((m) => m.type === 'room_joined');
        assert.equal(pj1.type, 'room_joined');
        const initialPlazaMsg = await plazaHost.waitFor(
          (m) => m.type === 'game_snapshot' && m.snapshot.isPlaza === true,
        );
        assert.equal(initialPlazaMsg.type, 'game_snapshot');
        assert.equal(initialPlazaMsg.snapshot.map, 'plaza');
        assert.equal(initialPlazaMsg.snapshot.hazard.map, 'plaza');

        plazaGuest.send({ type: 'join_room', roomCode: pj1.roomCode, name: 'PlazaGuest', animal: 'dino' });
        await plazaGuest.waitFor((m) => m.type === 'room_joined');
        const joinedPlazaSnap = await plazaHost.waitFor(
          (m) =>
            m.type === 'game_snapshot' &&
            m.snapshot.isPlaza === true &&
            m.snapshot.fighters.length === 2,
        );
        assert.equal(joinedPlazaSnap.type, 'game_snapshot');

        // Walk PlazaHost to Gacha Kiosk at (0, 0, 5.5) and send plaza_interact -> expect plazaGacha event
        for (let tick = 0; tick < 60; tick++) {
          const latestP = plazaHost.snapshots.filter((s) => s.isPlaza).at(-1);
          const fHost = latestP?.fighters.find((f) => f.id === plazaHost.playerId);
          const dx = 0 - (fHost?.x ?? 0);
          const dz = 5.5 - (fHost?.z ?? 0);
          const d = Math.hypot(dx, dz) || 1;
          plazaHost.send({
            type: 'input',
            input: makeInput({
              moveX: d > 0.6 ? dx / d : 0,
              moveZ: d > 0.6 ? dz / d : 0,
              sprint: d > 1.5,
              seq: tick + 1,
            }),
          });
          if (d <= 1.2) break;
          await delay(40);
        }
        plazaHost.send({ type: 'plaza_interact' });
        const gachaSnap = await plazaGuest.waitFor(
          (m) =>
            m.type === 'game_snapshot' &&
            m.snapshot.isPlaza === true &&
            m.snapshot.events.some((e) => e.type === 'plazaGacha'),
        );
        assert.equal(gachaSnap.type, 'game_snapshot');
        if (gachaSnap.snapshot.hazard.map === 'plaza') {
          assert.equal(gachaSnap.snapshot.hazard.gachaTriggeredBy, 'PlazaHost');
        }

        // Walk both PlazaHost and PlazaGuest onto first Plaza vote pad -> majority syncs room.settings.map
        const padTarget =
          gachaSnap.snapshot.hazard.map === 'plaza' ? gachaSnap.snapshot.hazard.padVotes[0] : null;
        assert.ok(padTarget, 'Expected Plaza padVotes[0]');
        let syncedMapViaPad = false;
        for (let tick = 0; tick < 120; tick++) {
          const latestP = plazaHost.snapshots.filter((s) => s.isPlaza).at(-1);
          for (const pc of [plazaHost, plazaGuest]) {
            const pf = latestP?.fighters.find((f) => f.id === pc.playerId);
            const dx = padTarget.x - (pf?.x ?? 0);
            const dz = padTarget.z - (pf?.z ?? 0);
            const d = Math.hypot(dx, dz) || 1;
            pc.send({
              type: 'input',
              input: makeInput({
                moveX: d > 0.45 ? dx / d : 0,
                moveZ: d > 0.45 ? dz / d : 0,
                sprint: d > 1.8,
                seq: 200 + tick,
              }),
            });
          }
          if (plazaHost.latestLobby?.settings.map === padTarget.map) {
            syncedMapViaPad = true;
            break;
          }
          await delay(40);
        }
        assert.ok(syncedMapViaPad, `Expected Plaza pad majority to sync lobby settings.map to ${padTarget.map}`);

        // Verify Plaza vote pad does NOT overwrite room.settings.map when a map-locked gameMode (e.g. soccer) is selected
        plazaHost.send({ type: 'update_settings', settings: { gameMode: 'soccer' } });
        await plazaHost.waitFor(
          (m) =>
            m.type === 'lobby_state' &&
            m.lobby.settings.gameMode === 'soccer' &&
            m.lobby.settings.map === 'stadium',
        );
        await delay(350);
        assert.equal(
          plazaHost.latestLobby?.settings.map,
          'stadium',
          'Plaza vote pad must not overwrite map-locked soccer mode back to another arena',
        );
        plazaHost.send({ type: 'update_settings', settings: { gameMode: 'brawl' } });
        await plazaHost.waitFor((m) => m.type === 'lobby_state' && m.lobby.settings.gameMode === 'brawl');

        // Send set_custom_map and launch custom match
        const customDef: CustomMapDefinition = {
          id: 'ws_custom_1',
          name: 'WS Đảo Lửa',
          theme: 'lava',
          pieces: [
            { id: 'w1', kind: 'island', x: 0, y: 0, z: 0 },
            { id: 'w2', kind: 'jump_pad', x: 0, y: 0, z: 2.2 },
            { id: 'w3', kind: 'spawn', x: 0, y: 0.8, z: -2.0 },
          ],
        };
        plazaHost.send({ type: 'set_custom_map', customMap: customDef });
        await plazaGuest.waitFor(
          (m) =>
            m.type === 'lobby_state' &&
            m.lobby.settings.map === 'custom' &&
            m.lobby.settings.customMap?.id === 'ws_custom_1',
        );
        plazaHost.send({ type: 'update_settings', settings: { botCount: 0 } });
        await plazaHost.waitFor((m) => m.type === 'lobby_state' && m.lobby.settings.botCount === 0);
        plazaHost.send({ type: 'start_game', mode: 'server' });
        const customMatchStart = await plazaGuest.waitFor(
          (m) =>
            m.type === 'game_snapshot' &&
            !m.snapshot.isPlaza &&
            m.snapshot.map === 'custom',
        );
        assert.equal(customMatchStart.type, 'game_snapshot');
        assert.equal(customMatchStart.snapshot.customMap?.id, 'ws_custom_1');
        console.log('   ✓ WS Live Lobby Plaza (plaza_interact, vote pad -> settings.map) & set_custom_map verified.');
      } finally {
        plazaHost.close();
        plazaGuest.close();
      }
    } finally {
      for (const qc of qClients) qc.close();
    }
  } catch (err) {
    console.error('Server stdout:', stdout);
    console.error('Server stderr:', stderr);
    throw err;
  } finally {
    c1?.close();
    c2?.close();
    await terminateProcess(proc);
  }
}

async function main(): Promise<void> {
  assert.equal(ANIMAL_IDS.length, 6, 'Expected 6 animals in ANIMAL_IDS');
  assert.equal(Object.keys(ANIMALS).length, ANIMAL_IDS.length, 'Expected ANIMALS count to match ANIMAL_IDS.length');
  assert.equal(Object.keys(ULTIMATES).length, ANIMAL_IDS.length, 'Expected ULTIMATES count to match ANIMAL_IDS.length');
  assert.equal(MAP_IDS.length, 15, 'Expected 15 maps in MAP_IDS');
  assert.equal(Object.keys(MAPS).length, 17, 'Expected 17 total maps in MAPS');
  assert.equal(WEAPON_TYPES.length, 13, 'Expected 13 weapon types in WEAPON_TYPES');
  verifyScriptedCombatAndWeapons();
  for (const mapId of MAP_IDS) {
    verifyMapSimulation(mapId);
  }
  verifyBotDifficultiesAndModes();
  verifyNewModesAndMechanics();
  verifyWave1BProCombatPropsCratesCup();
  verifyWave2BFidelity();
  verifyWave3BFeatures();
  verifyWave4BSeason2();
  verifyWave8BNorthPoleAndAwards();
  verifyWave10B10PlayerAndControls();
  verifyStudioFlashAndAnimalNormalization();
  verifyCombatCombosAndSongPhiCuoc();
  verifyWireSnapshotCodec();
  verifyPackages1And3GameplayFixes();
  await verifyMultiplayerServerE2E();
  console.log('\nALL AUTOMATED VERIFICATION CHECKS PASSED!');
}

main().catch((err) => {
  console.error('\nVERIFICATION FAILED:', err);
  process.exit(1);
});
