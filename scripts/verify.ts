import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import WebSocket from 'ws';
import { ANIMAL_IDS, DEFAULT_INPUT, MAP_IDS, PHYSICS, WEAPON_TYPES } from '../shared/constants';
import { GameSimulation } from '../shared/simulation/GameSimulation';
import type {
  ClientMessage,
  FighterSnapshot,
  GameEventType,
  GameSnapshot,
  LanInfo,
  LobbyState,
  MapId,
  PlayerInput,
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
  const animals = ['corgi', 'cat', 'duck', 'panda', 'bunny', 'croc'] as const;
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
        // Aim toward center conning tower face (0, 0) and throw mid-fuse so bomb explodes over deck
        const dx = 0.0 - p1.x;
        const dz = 0.0 - p1.z;
        const d = Math.hypot(dx, dz) || 1;
        const shouldThrow = aimTicks >= 130;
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

  console.log('   ✓ Scripted punch, dropkick, headbutt, KO, grab/throw, and bomb explosion passed.');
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
  console.log('2b) Testing bot difficulties (chill/normal/chaos), weapons mode, and duel 1v1 mode...');

  // Verify chill / normal / chaos + setBotDifficulty live switch + bot personalities
  for (const difficulty of ['chill', 'normal', 'chaos'] as const) {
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
        sim.setBotDifficulty('chaos');
      }
    }
    sim.dispose();
  }

  // Verify 'weapons' soloMode spawns faster & exceeds classic 4-weapon cap (up to 7 unheld)
  const weaponsSim = new GameSimulation({
    map: 'submarine',
    targetScore: 3,
    soloMode: 'weapons',
    botDifficulty: 'normal',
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
    botDifficulty: 'chaos',
    roster: [
      { id: 'human_1', name: 'Hero', animal: 'corgi', isBot: false, color: '#ff595e', accessory: 'goggles' },
      {
        id: 'boss_1',
        name: 'Boss Gấu Trúc',
        animal: 'panda',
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
  // Verify all 12 AnimalIds instantiate and simulate cleanly
  for (let batch = 0; batch < 2; batch++) {
    const batchAnimals = ANIMAL_IDS.slice(batch * 6, batch * 6 + 6);
    const batchSim = new GameSimulation({
      map: batch === 0 ? 'train' : 'volcano',
      targetScore: 3,
      roster: batchAnimals.map((animal, idx) => ({
        id: `a_${animal}`,
        name: animal,
        animal,
        isBot: idx > 0,
        color: '#ff595e',
      })),
    });
    for (let t = 0; t < 60; t++) {
      batchSim.step(PHYSICS.FIXED_DT);
      assertFiniteSnapshot(batchSim.flushSnapshot(), `animals-batch-${batch}@${t}`);
    }
    batchSim.dispose();
  }

  console.log(
    `   ✓ chill/normal/chaos difficulties, setBotDifficulty(), weapons mode (maxUnheld=${maxUnheld}), duel 1v1, and all 12 animals verified.`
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
      { id: 'blue_1', name: 'BlueKeeper', animal: 'duck', isBot: false, color: '#1982c4', team: 'blue' },
    ],
  });
  let sawBallMove = false;
  let sawGoalEvent = false;
  let sawSlowMo = false;

  for (let tick = 0; tick < 900; tick++) {
    const snapBefore = soccerSim.getSnapshot();
    assert.equal(snapBefore.map, 'stadium', 'Soccer mode must force stadium map');
    const ball = snapBefore.ball;
    assert.ok(ball, 'Soccer snapshot must include ball');
    const p1 = snapBefore.fighters.find((f) => f.id === 'red_1')!;
    const p2 = snapBefore.fighters.find((f) => f.id === 'blue_1')!;

    // Position red_1 slightly west of ball to drive it East into +X goal (x > 12.15 => Red scores)
    const approachX = ball.x - 1.15;
    const approachZ = ball.z;
    const dx = approachX - p1.x;
    const dz = approachZ - p1.z;
    const d = Math.hypot(dx, dz);
    const aligned = p1.x < ball.x && Math.abs(p1.z - ball.z) < 0.9;
    const driveX = aligned ? ball.x + 1.0 - p1.x : dx;
    const driveZ = aligned ? ball.z - p1.z : dz;
    const driveLen = Math.hypot(driveX, driveZ) || 1;
    const closeToBall = Math.hypot(ball.x - p1.x, ball.z - p1.z) < 2.25 && aligned;

    soccerSim.setInput(
      'red_1',
      makeInput({
        moveX: driveX / driveLen,
        moveZ: driveZ / driveLen,
        sprint: d > 1.2,
        punch: closeToBall && tick % 18 === 2,
      }),
    );
    // Keep blue_1 parked out near north-west corner so path to goal stays open
    const kDx = -8 - p2.x;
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
      { id: 'r2', name: 'Red2', animal: 'cat', isBot: false, color: '#ffca3a', team: 'red' },
      { id: 'b1', name: 'Blue1', animal: 'duck', isBot: false, color: '#1982c4', team: 'blue' },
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
      { id: 'p2', name: 'P2', animal: 'cat', skin: 'sakura', isBot: false, color: '#ffca3a' },
      { id: 'p3', name: 'P3', animal: 'duck', skin: 'obsidian', isBot: false, color: '#8ac926' },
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
      { id: 'r2', name: 'Red2', animal: 'cat', isBot: false, color: '#ffca3a', team: 'red' },
      { id: 'b1', name: 'Blue1', animal: 'duck', isBot: false, color: '#1982c4', team: 'blue' },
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
      { id: 'r1', name: 'Red1', animal: 'penguin', isBot: false, color: '#ff595e', team: 'red' },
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
  for (let t = 0; t < 1600; t++) {
    const s = mvSim.getSnapshot();
    if (s.phase === 'playing') {
      const f1 = s.fighters.find((f) => f.id === 'human_1')!;
      const f2 = s.fighters.find((f) => f.id === 'human_2')!;
      // f1 walks off edge to become spectator; throws fish then mini_bomb at stationary f3
      mvSim.setInput('human_1', f1.alive
        ? makeInput({ moveX: 0, moveZ: 1, sprint: true })
        : makeInput({ punch: t % 6 === 0, spectatorItem: sawFishHit ? 'mini_bomb' : 'fish' }));
      // Once mini_bomb also fires, f2 also steps off edge so human_3 wins!
      mvSim.setInput('human_2', sawFishHit && sawMiniBomb
        ? makeInput({ moveX: 0, moveZ: f2.swimming ? 0 : -1, sprint: !f2.swimming })
        : makeInput());
      mvSim.setInput('human_3', makeInput());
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

class WsTestClient {
  readonly ws: WebSocket;
  readonly messages: ServerMessage[] = [];
  playerId: string | null = null;
  latestLobby: LobbyState | null = null;
  snapshots: GameSnapshot[] = [];

  private waiters: Array<{
    predicate: (msg: ServerMessage) => boolean;
    resolve: (msg: ServerMessage) => void;
    reject: (err: Error) => void;
  }> = [];

  constructor(url: string) {
    this.ws = new WebSocket(url);
    this.ws.on('message', (data) => {
      const msg = JSON.parse(data.toString()) as ServerMessage;
      this.messages.push(msg);
      if (msg.type === 'room_joined') {
        this.playerId = msg.playerId;
        this.latestLobby = msg.lobby;
      } else if (msg.type === 'lobby_state') {
        this.latestLobby = msg.lobby;
      } else if (msg.type === 'game_snapshot') {
        this.snapshots.push(msg.snapshot);
      }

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
    assert.ok(html.includes('Animal Party'), 'GET / should serve dist/client/index.html');

    const manifestRes = await fetch('http://127.0.0.1:3456/models/manifest.json');
    assert.equal(manifestRes.status, 200, 'GET /models/manifest.json should return 200');
    const manifestJson = (await manifestRes.json()) as { models?: Record<string, string> };
    assert.ok(manifestJson && typeof manifestJson.models === 'object', 'manifest.json must contain models object');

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
    client2.send({ type: 'join_room', roomCode, name: 'GuestCat', animal: 'cat', accessory: 'scarf' });
    const joined2 = await client2.waitFor((m) => m.type === 'room_joined');
    assert.equal(joined2.type, 'room_joined');
    assert.equal(joined2.roomCode, roomCode);
    await client1.waitFor((m) => m.type === 'lobby_state' && m.lobby.players.length === 2);

    // Switch animals + multi-slot loadout + skin + team + sticker chat + ready + update settings
    client1.send({ type: 'select_animal', animal: 'panda' });
    client1.send({
      type: 'select_loadout',
      loadout: { head: 'crown', eyes: 'sunglasses', back: 'angel_wings' },
    });
    client1.send({ type: 'select_skin', skin: 'golden' });
    client1.send({ type: 'select_team', team: 'red' });
    client2.send({ type: 'select_animal', animal: 'duck' });
    client2.send({ type: 'select_accessory', accessory: 'cape' });
    client2.send({ type: 'select_skin', skin: 'sakura' });
    client2.send({ type: 'select_team', team: 'blue' });
    client2.send({ type: 'toggle_ready' });
    client1.send({ type: 'lobby_chat', stickerId: 'soccer' });
    client1.send({
      type: 'update_settings',
      settings: { map: 'iceberg', botCount: 2, targetScore: 2, botDifficulty: 'chaos', gameMode: 'teams' },
    });

    const chatBroadcast = await client2.waitFor((m) => m.type === 'lobby_chat');
    assert.equal(chatBroadcast.type, 'lobby_chat');
    assert.equal(chatBroadcast.message.emoji, '⚽');

    await client2.waitFor(
      (m) =>
        m.type === 'lobby_state' &&
        m.lobby.settings.map === 'iceberg' &&
        m.lobby.settings.botCount === 2 &&
        m.lobby.settings.botDifficulty === 'chaos' &&
        m.lobby.settings.gameMode === 'teams' &&
        m.lobby.players.some(
          (p) =>
            p.id === client1.playerId &&
            p.animal === 'panda' &&
            p.accessory === 'crown' &&
            p.skin === 'golden' &&
            p.loadout?.eyes === 'sunglasses' &&
            p.loadout?.back === 'angel_wings' &&
            p.team === 'red',
        ) &&
        m.lobby.players.some(
          (p) =>
            p.id === client2.playerId &&
            p.animal === 'duck' &&
            p.accessory === 'cape' &&
            p.skin === 'sakura' &&
            p.team === 'blue' &&
            p.ready,
        ),
    );

    // Start match
    client1.send({ type: 'start_game' });
    const [firstSnapMsg1, firstSnapMsg2] = await Promise.all([
      client1.waitFor((m) => m.type === 'game_snapshot'),
      client2.waitFor((m) => m.type === 'game_snapshot'),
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
      firstSnapMsg1.snapshot.fighters.find((f) => f.id === client2.playerId)?.accessory,
      'cape',
      'Player 2 accessory should carry into match snapshot'
    );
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

    assert.ok(client1.snapshots.length >= 10, `Expected c1 to receive >=10 snapshots, got ${client1.snapshots.length}`);
    assert.ok(client2.snapshots.length >= 10, `Expected c2 to receive >=10 snapshots, got ${client2.snapshots.length}`);

    const latest1 = client1.snapshots[client1.snapshots.length - 1];
    const latest2 = client2.snapshots[client2.snapshots.length - 1];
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
      `   ✓ Server /api/lan-info, room ${roomCode}, ping/pong, 2-decimal rounded 40Hz snapshots (${client1.snapshots.length}/${client2.snapshots.length}) verified.`
    );

    // 4) Verify WebRTC P2P signaling relay, rtc_ready, and p2p_start
    const p2pHost = new WsTestClient('ws://127.0.0.1:3456/ws');
    const p2pGuest = new WsTestClient('ws://127.0.0.1:3456/ws');
    await Promise.all([p2pHost.open(), p2pGuest.open()]);
    try {
      p2pHost.send({ type: 'create_room', name: 'P2PHost', animal: 'corgi' });
      const p2pJoined1 = await p2pHost.waitFor((m) => m.type === 'room_joined');
      assert.equal(p2pJoined1.type, 'room_joined');

      p2pGuest.send({ type: 'join_room', roomCode: p2pJoined1.roomCode, name: 'P2PGuest', animal: 'duck' });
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
      await p2pHost.waitFor((m) => m.type === 'game_snapshot' && m.snapshot.map === 'iceberg');

      // Walk guest off iceberg deck into cold water until eliminated -> host wins match -> photoSnap -> mapVote
      for (let tick = 0; tick < 180; tick++) {
        p2pGuest.send({
          type: 'input',
          input: makeInput({ moveX: 0, moveZ: 1, sprint: true, seq: tick + 1 }),
        });
        const mvFound = p2pHost.messages.find(
          (m) => m.type === 'game_snapshot' && m.snapshot.phase === 'match_end' && m.snapshot.mapVote,
        );
        if (mvFound) break;
        await delay(50);
      }

      const voteReadyMsg = await p2pHost.waitFor(
        (m) => m.type === 'game_snapshot' && m.snapshot.phase === 'match_end' && Boolean(m.snapshot.mapVote),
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
  assert.equal(ANIMAL_IDS.length, 12, 'Expected 12 animals in ANIMAL_IDS');
  assert.equal(MAP_IDS.length, 11, 'Expected 11 maps in MAP_IDS');
  assert.equal(WEAPON_TYPES.length, 13, 'Expected 13 weapon types in WEAPON_TYPES');
  verifyScriptedCombatAndWeapons();
  for (const mapId of MAP_IDS) {
    verifyMapSimulation(mapId);
  }
  verifyBotDifficultiesAndModes();
  verifyNewModesAndMechanics();
  verifyWave1BProCombatPropsCratesCup();
  verifyWave2BFidelity();
  await verifyMultiplayerServerE2E();
  console.log('\nALL AUTOMATED VERIFICATION CHECKS PASSED!');
}

main().catch((err) => {
  console.error('\nVERIFICATION FAILED:', err);
  process.exit(1);
});
