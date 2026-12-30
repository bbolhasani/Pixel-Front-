import test from 'node:test';
import assert from 'node:assert/strict';
import { generateMap, tileIndex } from './mapGen';
import {
  canBuildOnTile,
  computeCaptureCost,
  evaluateMatchOutcome,
  getMissileBlastTiles,
  recomputeFactionStats,
} from './rules';
import { FactionId, FactionState, MAP_HEIGHT, MAP_WIDTH, VICTORY_LAND_SHARE } from './types';

function makeFactions(): Record<FactionId, FactionState> {
  const mk = (id: FactionId): FactionState => ({
    id,
    troops: 100,
    maxTroops: 400,
    gold: 200,
    goldPerSec: 0,
    troopsPerSec: 0,
    tilesOwned: 0,
    cities: 0,
    factories: 0,
    barracks: 0,
    airports: 0,
    defenses: 0,
    ports: 0,
    silos: 0,
    alive: id !== 0,
    hqX: 0,
    hqY: 0,
    peakTiles: 0,
    peakTroops: 0,
    missilesLaunched: 0,
    capturesCount: 0,
    allies: {},
    aiCooldown: 1,
    aiBuildCooldown: 5,
    aiMissileCooldown: 20,
  });
  return { 0: mk(0), 1: mk(1), 2: mk(2), 3: mk(3), 4: mk(4) };
}

test('map generation creates fair open spawns, biomes, landmarks, and exact tile count for all maps', () => {
  for (const mapId of ['river', 'islands', 'continent', 'desert', 'arctic', 'volcanic'] as const) {
    const gm = generateMap(mapId, 123);
    assert.equal(gm.tiles.length, MAP_WIDTH * MAP_HEIGHT);
    assert.ok(gm.totalLandTiles > 300, `Expected substantial land on ${mapId}`);

    for (const fid of [1, 2, 3, 4] as FactionId[]) {
      const sp = gm.spawns[fid];
      const hq = gm.tiles[tileIndex(sp.x, sp.y)];
      assert.equal(hq.owner, fid);
      assert.equal(hq.building, 'hq');
      assert.equal(hq.terrain, 'grass');
      const owned = gm.tiles.filter((t) => t.owner === fid).length;
      assert.equal(owned, 21, `Each faction should start with 21 tiles on ${mapId}`);
      const barracksCount = gm.tiles.filter((t) => t.owner === fid && t.building === 'barracks').length;
      assert.equal(barracksCount, 1, `Each faction should start with 1 barracks on ${mapId}`);
    }

    const landmarks = gm.tiles.filter((t) => t.landmark !== undefined);
    assert.ok(landmarks.length >= 2, `Expected strategic landmarks on ${mapId}`);
    const decorated = gm.tiles.filter((t) => t.decor > 0);
    assert.ok(decorated.length > 40, `Expected rich micro-decor details on ${mapId}`);
    assert.ok(
      gm.tiles.some((t) => t.elevation > 0.35),
      `Expected varied elevation relief on ${mapId}`
    );

    if (mapId === 'desert') {
      assert.ok(gm.tiles.some((t) => t.biome === 'arid'), 'Desert map must contain arid biome');
      assert.ok(gm.tiles.some((t) => t.biome === 'meadow'), 'Desert map must contain green oases');
    } else if (mapId === 'arctic') {
      assert.ok(gm.tiles.some((t) => t.biome === 'tundra'), 'Arctic map must contain tundra biome');
    } else if (mapId === 'volcanic') {
      assert.ok(gm.tiles.some((t) => t.biome === 'volcanic'), 'Volcanic map must contain volcanic biome');
    }
  }
});

test('recomputeFactionStats computes troop capacity and S-curve growth', () => {
  const gm = generateMap('continent', 1);
  const factions = makeFactions();
  recomputeFactionStats(gm.tiles, factions, 'normal');

  assert.equal(factions[1].tilesOwned, 21);
  assert.ok(factions[1].maxTroops > 700);
  assert.ok(factions[1].troopsPerSec > 0);
  assert.ok(factions[1].goldPerSec > 0);

  // Adding a city boosts maxTroops by 300
  const prevMax = factions[1].maxTroops;
  const openTile = gm.tiles.find((t) => t.owner === 1 && t.building === null)!;
  openTile.building = 'city';
  recomputeFactionStats(gm.tiles, factions, 'normal');
  assert.equal(factions[1].maxTroops, prevMax + 300);
});

test('computeCaptureCost respects terrain and defense turret bonuses', () => {
  const gm = generateMap('river', 7);
  const grass = gm.tiles.find((t) => t.owner === 0 && t.terrain === 'grass' && t.building === null)!;
  const mtn = gm.tiles.find((t) => t.owner === 0 && t.terrain === 'mountain')!;
  const grassCost = computeCaptureCost(grass, 1, null);
  const mtnCost = computeCaptureCost(mtn, 1, null);
  assert.ok(mtnCost > grassCost * 2);

  // Enemy defense post increases capture cost significantly
  const factions = makeFactions();
  factions[2].tilesOwned = 10;
  factions[2].troops = 100;
  grass.owner = 2;
  grass.defenseBonus = 1.0;
  const normalEnemyCost = computeCaptureCost(grass, 1, factions[2]);
  grass.defenseBonus = 2.65;
  const defendedEnemyCost = computeCaptureCost(grass, 1, factions[2]);
  assert.ok(defendedEnemyCost > normalEnemyCost * 2);
});

test('canBuildOnTile enforces ownership, gold, and coastal requirement for port', () => {
  const gm = generateMap('islands', 5);
  const factions = makeFactions();
  const ownEmpty = gm.tiles.find((t) => t.owner === 1 && t.building === null)!;

  assert.equal(canBuildOnTile(gm.tiles, factions[1], ownEmpty.x, ownEmpty.y, 'city').ok, true);

  // Poor faction rejected
  factions[1].gold = 10;
  assert.equal(canBuildOnTile(gm.tiles, factions[1], ownEmpty.x, ownEmpty.y, 'city').ok, false);

  // Cannot build on neutral tile
  factions[1].gold = 500;
  const neutral = gm.tiles.find((t) => t.owner === 0 && t.terrain === 'grass')!;
  assert.equal(canBuildOnTile(gm.tiles, factions[1], neutral.x, neutral.y, 'city').ok, false);

  // Inland tile rejects port
  const hq = gm.tiles[tileIndex(gm.spawns[1].x, gm.spawns[1].y)];
  const inland = gm.tiles.find(
    (t) => t.owner === 1 && t.building === null && Math.abs(t.x - hq.x) + Math.abs(t.y - hq.y) === 1
  )!;
  assert.equal(canBuildOnTile(gm.tiles, factions[1], inland.x, inland.y, 'port').ok, false);
});

test('missile blast returns symmetric circular tile set inside bounds', () => {
  const centerBlast = getMissileBlastTiles(20, 14, 2);
  assert.ok(centerBlast.length >= 13 && centerBlast.length <= 21);

  const cornerBlast = getMissileBlastTiles(0, 0, 2);
  assert.ok(cornerBlast.length < centerBlast.length);
  assert.ok(cornerBlast.every((idx) => idx >= 0 && idx < MAP_WIDTH * MAP_HEIGHT));
});

test('evaluateMatchOutcome triggers victory at land threshold or elimination, defeat at 0 tiles', () => {
  const factions = makeFactions();
  const totalLand = 1000;
  factions[1].tilesOwned = 100;
  factions[2].tilesOwned = 100;
  factions[3].tilesOwned = 0;
  factions[3].alive = false;
  factions[4].tilesOwned = 0;
  factions[4].alive = false;
  assert.equal(evaluateMatchOutcome(factions, totalLand), 'ongoing');

  // Threshold victory
  factions[1].tilesOwned = Math.ceil(totalLand * VICTORY_LAND_SHARE);
  assert.equal(evaluateMatchOutcome(factions, totalLand), 'victory');

  // Elimination victory
  factions[1].tilesOwned = 200;
  factions[2].alive = false;
  factions[2].tilesOwned = 0;
  assert.equal(evaluateMatchOutcome(factions, totalLand), 'victory');

  // Defeat
  factions[1].alive = false;
  factions[1].tilesOwned = 0;
  assert.equal(evaluateMatchOutcome(factions, totalLand), 'defeat');
});

test('findWaterPath strictly follows water tiles and rejects land-blocked routes', async () => {
  const { findWaterPath } = await import('./rules');
  const gm = generateMap('continent', 11);
  // Make a clean horizontal water channel on row 0 and separate lake at row 20
  const start = { x: 0, y: 0 };
  const goal = { x: 5, y: 0 };
  const path = findWaterPath(gm.tiles, start.x, start.y, goal.x, goal.y);
  assert.ok(path && path.length >= 6);
  for (const pt of path!) {
    const tx = Math.floor(pt.x);
    const ty = Math.floor(pt.y);
    assert.equal(gm.tiles[tileIndex(tx, ty)].terrain, 'water', 'Ship path must NEVER cross land!');
  }

  // Block row 0 with a wall of grass from y=0..27 at x=3
  for (let y = 0; y < MAP_HEIGHT; y++) {
    gm.tiles[tileIndex(3, y)].terrain = 'grass';
  }
  const blocked = findWaterPath(gm.tiles, 0, 0, 5, 0);
  assert.equal(blocked, null, 'Ship path must return null when blocked by land');
});

test('gold income is deliberately slow and hero passive bonuses apply', () => {
  const gm = generateMap('continent', 3);
  const fIron = makeFactions();
  recomputeFactionStats(gm.tiles, fIron, 'normal', 'iron');
  assert.ok(fIron[1].goldPerSec > 0.5 && fIron[1].goldPerSec < 2.2, `Expected slow base gold rate, got ${fIron[1].goldPerSec}`);

  const fEcon = makeFactions();
  recomputeFactionStats(gm.tiles, fEcon, 'normal', 'economist');
  assert.ok(fEcon[1].goldPerSec > fIron[1].goldPerSec * 1.25);
  assert.ok(fEcon[1].troopsPerSec > fIron[1].troopsPerSec * 1.2);

  const grass = gm.tiles.find((t) => t.owner === 0 && t.terrain === 'grass' && t.building === null)!;
  const costIron = computeCaptureCost(grass, 1, null, 'iron');
  const costEcon = computeCaptureCost(grass, 1, null, 'economist');
  assert.ok(costIron < costEcon, 'Iron commander must have stronger/cheaper attacks');
});

test('barracks boost attack strength and garrisons boost tile defense', async () => {
  const { computeBarracksAttackBonus, computeTileDefenseBonus, findNearestCoastNearTarget } = await import('./rules');
  const gm = generateMap('river', 9);
  const grass = gm.tiles.find((t) => t.owner === 0 && t.terrain === 'grass' && t.building === null)!;

  assert.equal(computeBarracksAttackBonus(0), 1);
  assert.ok(computeBarracksAttackBonus(2) > computeBarracksAttackBonus(0));
  assert.ok(computeCaptureCost(grass, 1, null, 'iron', 2) < computeCaptureCost(grass, 1, null, 'iron', 0));

  const baseDef = computeTileDefenseBonus(grass);
  grass.garrisonTroops = 50;
  assert.ok(computeTileDefenseBonus(grass) > baseDef);

  // Coastal snapping finds a shoreline tile near interior land
  const coastal = findNearestCoastNearTarget(gm.tiles, gm.spawns[1].x, gm.spawns[1].y, 2, 20);
  assert.ok(coastal !== null && coastal.terrain !== 'water');
});

test('tech upgrades alter combat stats and bomber jets drop bombs precisely at target', async () => {
  const gm = generateMap('river', 4);
  const factions = makeFactions();
  factions[1].tilesOwned = 20;
  factions[1].troops = 200;
  factions[2].tilesOwned = 20;
  factions[2].troops = 200;
  const t = gm.tiles.find((x) => x.owner === 0 && x.terrain === 'grass' && x.building === null)!;
  t.owner = 2;

  const baseAtk = computeCaptureCost(t, 1, factions[2], 'iron', 0, false, false);
  const artAtk = computeCaptureCost(t, 1, factions[2], 'iron', 0, true, false);
  assert.ok(artAtk < baseAtk, 'Artillery tech must strengthen player attacks');

  t.owner = 1;
  const baseDef = computeCaptureCost(t, 2, factions[1], 'iron', 0, false, false);
  const armDef = computeCaptureCost(t, 2, factions[1], 'iron', 0, false, true);
  assert.ok(armDef > baseDef, 'Armor tech must strengthen player defense');

  const { GameEngine } = await import('./engine');
  const eng = new GameEngine();
  eng.startGame('river', 'normal', 'striker');
  eng.triggerHeroAbility(); // queues 2 free bomber jets!
  eng.step(0.05);
  assert.ok(eng.missiles.length >= 1);
  const jet = eng.missiles[0];
  assert.equal(jet.bombDropped, false);
  // Advance jet to exact drop progress and verify jet sits directly over target!
  jet.progress = jet.dropAt;
  const pos = eng.getJetWorldPos(jet);
  assert.ok(Math.hypot(pos.x - jet.targetX, pos.y - jet.targetY) < 0.01, 'Jet must be directly over target when bomb drops');
});

test('conquest combo multiplier, XP rank progression, and medals compute accurately', async () => {
  const {
    computeComboGoldBonus,
    computeComboMultiplier,
    computeMatchXp,
    evaluateMedals,
    getRankInfo,
  } = await import('./progression');

  assert.equal(computeComboMultiplier(0), 1);
  assert.equal(computeComboMultiplier(5), 2);
  assert.equal(computeComboMultiplier(10), 3);
  assert.equal(computeComboMultiplier(16), 4);
  assert.equal(computeComboMultiplier(25), 5);
  assert.ok(computeComboGoldBonus(5) > computeComboGoldBonus(1));

  const r1 = getRankInfo(0);
  const r2 = getRankInfo(500);
  assert.equal(r1.level, 1);
  assert.ok(r2.level > r1.level);
  assert.ok(r2.progressPct >= 0 && r2.progressPct <= 100);

  const winXp = computeMatchXp({
    won: true,
    elapsedSec: 180,
    captures: 200,
    cratesClaimed: 2,
    eliminations: 3,
    missilesLaunched: 4,
    peakSharePct: 75,
    bestCombo: 18,
    difficulty: 'hard',
  });
  const loseXp = computeMatchXp({
    won: false,
    elapsedSec: 180,
    captures: 20,
    cratesClaimed: 0,
    eliminations: 0,
    missilesLaunched: 0,
    peakSharePct: 12,
    bestCombo: 3,
    difficulty: 'easy',
  });
  assert.ok(winXp > loseXp * 3);

  const medals = evaluateMedals({
    won: true,
    elapsedSec: 180,
    captures: 200,
    cratesClaimed: 2,
    eliminations: 3,
    missilesLaunched: 4,
    peakSharePct: 75,
    bestCombo: 18,
    difficulty: 'normal',
  });
  assert.equal(medals.length, 3);
});

test('supply crates spawn, award rewards, and update snapshot cleanly', async () => {
  const { GameEngine } = await import('./engine');
  const eng = new GameEngine();
  eng.startGame('river', 'normal', 'iron');
  const startGold = eng.factions[1].gold;
  const startTroops = eng.factions[1].troops;

  const targetTile = eng.tiles.find((t) => t.owner === 0 && t.terrain === 'grass' && t.building === null)!;
  const crate = eng.spawnSupplyCrate(targetTile);
  assert.ok(crate !== null);
  assert.equal(eng.supplyCrates.length, 1);

  const claimed = eng.claimSupplyCrate(crate!.id, 1);
  assert.equal(claimed, true);
  assert.equal(eng.supplyCrates.length, 0);
  assert.equal(eng.cratesClaimed, 1);
  assert.ok(
    eng.factions[1].gold > startGold ||
      eng.factions[1].troops > startTroops ||
      eng.pendingMissiles.length > 0,
    'Claiming crate must grant gold, troops, or airstrike'
  );
  const snap = eng.getSnapshot();
  assert.equal(snap.cratesClaimed, 1);
  assert.ok(snap.careerLevel >= 1);
});

test('all five bomb types apply distinct costs, discounts, and tactical effects', async () => {
  const { BOMBS, BOMB_LIST } = await import('./types');
  const { GameEngine } = await import('./engine');

  assert.equal(BOMB_LIST.length, 5);
  assert.ok(BOMBS.nuclear.radius > BOMBS.tactical.radius);
  assert.ok(BOMBS.nuclear.troopLossMult < BOMBS.tactical.troopLossMult);

  const eng = new GameEngine();
  eng.startGame('river', 'normal', 'striker');
  eng.setBombType('nuclear');
  assert.equal(eng.getMissileCost(1), Math.round(BOMBS.nuclear.cost * 0.7), 'Striker discount applies to selected bomb');
  eng.setBombType('emp');
  assert.equal(eng.getMissileCost(1), Math.round(BOMBS.emp.cost * 0.7));
  assert.equal(eng.getSnapshot().selectedBombType, 'emp');

  // Helper: place an enemy defense turret + garrison tile and trigger a specific bomb detonation
  const setupTarget = () => {
    const t = eng.tiles.find((x) => x.owner === 0 && x.terrain === 'grass' && x.building === null && x.x > 10 && x.x < 80 && x.y > 10 && x.y < 44)!;
    t.owner = 2;
    t.building = 'defense';
    t.garrisonTroops = 40;
    t.defenseBonus = 2.65;
    t.fireTimer = 0;
    t.empTimer = 0;
    t.craterTimer = 0;
    eng.factions[2].alive = true;
    eng.factions[2].troops = 300;
    return t;
  };

  const dropBombNow = (tx: number, ty: number, bombType: 'tactical' | 'cluster' | 'napalm' | 'emp' | 'nuclear') => {
    const prev = eng.missiles.length;
    eng.factions[1].gold = 1000;
    const siloTile = eng.tiles.find((x) => x.owner === 1 && x.building === null && x.terrain !== 'water')!;
    siloTile.building = 'silo';
    eng.factions[1].silos = 1;
    const ok = eng.launchMissile(1, tx, ty, 1, bombType);
    assert.equal(ok, true, `Should launch ${bombType} bomb`);
    eng.hitstop = 0;
    eng.step(0.05); // dequeue pendingMissile
    assert.ok(eng.missiles.length > prev);
    const m = eng.missiles[eng.missiles.length - 1];
    assert.equal(m.bombType, bombType);
    // Advance jet directly to drop & detonate immediately
    m.progress = m.dropAt;
    m.bombDropped = true;
    m.bombFall = 0.99;
    eng.hitstop = 0;
    eng.step(0.05);
  };

  // 1) EMP disables defense & lowers capture cost while keeping building & owner intact
  const tEmp = setupTarget();
  const baseDefCost = computeCaptureCost(tEmp, 1, eng.factions[2], 'striker');
  dropBombNow(tEmp.x, tEmp.y, 'emp');
  assert.ok(tEmp.empTimer > 10, 'EMP must stun target tiles');
  assert.equal(tEmp.building, 'defense', 'EMP leaves buildings intact');
  assert.equal(tEmp.owner, 2, 'EMP leaves ownership intact');
  const empDefCost = computeCaptureCost(tEmp, 1, eng.factions[2], 'striker');
  assert.ok(empDefCost < baseDefCost, 'EMP must cut enemy tile defense bonus');
  assert.ok(tEmp.garrisonTroops < 40, 'EMP must halve garrison troops');

  // Verify EMP'd defense turret cannot fire AA flak tracers
  eng.flakTracers = [];
  eng.missiles.push({
    id: 99999,
    owner: 1,
    bombType: 'tactical',
    startX: tEmp.x + 1,
    startY: tEmp.y + 1,
    targetX: tEmp.x + 0.5,
    targetY: tEmp.y + 0.5,
    exitX: tEmp.x + 10,
    exitY: tEmp.y + 10,
    headingRad: 0,
    progress: 0.2,
    dropAt: 0.72,
    bombDropped: false,
    bombDetonated: false,
    intercepted: false,
    bombFall: 0,
    bombX: tEmp.x + 0.5,
    bombY: tEmp.y + 0.5,
    duration: 2,
    smokeAccum: 0,
  });
  eng.tiles.forEach((x) => {
    if (x !== tEmp && x.building === 'defense') x.building = null;
  });
  // Step enough for flakAccum >= 0.65
  for (let i = 0; i < 16; i++) eng.step(0.05);
  assert.equal(eng.flakTracers.length, 0, 'EMP-disabled AA turret must not fire flak tracers');
  eng.missiles = [];

  // 2) Napalm sets fireTimer and reduces defense bonus
  const tNap = setupTarget();
  const preNapCost = computeCaptureCost(tNap, 1, eng.factions[2], 'striker');
  dropBombNow(tNap.x, tNap.y, 'napalm');
  assert.ok(tNap.fireTimer > 8, 'Napalm must ignite tile with fireTimer');
  tNap.owner = 2; // compare same-owner defense penalty
  const postNapCost = computeCaptureCost(tNap, 1, eng.factions[2], 'striker');
  assert.ok(postNapCost < preNapCost, 'Napalm fire must reduce tile defense');

  // 3) Cluster spares fortified HQ while destroying nearby defense post
  const enemyHq = eng.tiles[tileIndex(eng.factions[2].hqX, eng.factions[2].hqY)];
  const adjTile = eng.tiles.find((x) => x.terrain !== 'water' && Math.abs(x.x - enemyHq.x) === 1 && x.y === enemyHq.y)!;
  adjTile.owner = 2;
  adjTile.building = 'defense';
  dropBombNow(enemyHq.x, enemyHq.y, 'cluster');
  assert.equal(enemyHq.building, 'hq', 'Cluster bomb must spare fortified HQ');
  assert.equal(adjTile.building, null, 'Cluster bomb must shred nearby defense turret');

  // 4) Nuclear wipes more faction troops & leaves a longer crater than tactical
  const tNuke = setupTarget();
  const beforeNukeTroops = eng.factions[2].troops;
  dropBombNow(tNuke.x, tNuke.y, 'nuclear');
  assert.ok(tNuke.craterTimer >= 30, 'Nuclear blast must leave a long-lasting crater');
  assert.ok(eng.factions[2].troops <= Math.max(8, beforeNukeTroops * 0.4), 'Nuclear blast must wipe ~65% of enemy troops');
});

test('weather, world events, map pings, and multiplayer sync operate deterministically', async () => {
  const { WEATHERS } = await import('./types');
  const { GameEngine } = await import('./engine');

  assert.ok(WEATHERS.fog.flakMult < WEATHERS.clear.flakMult, 'Fog must weaken AA flak');

  const eng = new GameEngine();
  eng.startMultiplayerMatch({
    roomCode: 'AB12',
    mapId: 'river',
    difficulty: 'normal',
    seed: 12345,
    mySlot: 1,
    players: [
      { slot: 1, name: 'آریا', heroId: 'iron' },
      { slot: 2, name: 'سهراب', heroId: 'economist' },
    ],
    serverMode: true,
  });

  // Human slots must include 1 & 2, excluding AI bots 3 & 4
  assert.equal(eng.isMultiplayer, true);
  assert.equal(eng.humanSlots.has(1), true);
  assert.equal(eng.humanSlots.has(2), true);
  assert.equal(eng.humanSlots.has(3), false);
  assert.equal(eng.factionNames[2], 'سهراب');
  assert.equal(eng.factionHeroes[2], 'economist');

  // Weather cycling
  const prevWeather = eng.weather;
  eng.cycleWeather();
  assert.notEqual(eng.weather, prevWeather, 'cycleWeather must advance weather state');

  // World event: supplyStorm spawns 2 supply crates immediately
  eng.supplyCrates = [];
  eng.triggerWorldEvent('supplyStorm');
  assert.equal(eng.activeEvent?.kind, 'supplyStorm');
  assert.equal(eng.supplyCrates.length, 2, 'supplyStorm must spawn 2 supply crates');

  // World event: goldRush boosts goldPerSec cleanly
  eng.triggerWorldEvent('goldRush');
  eng.step(0.05);
  assert.equal(eng.activeEvent?.kind, 'goldRush');

  // Map pings clamp to valid bounds & decay cleanly
  eng.addPing(1, 20, 20, 'حمله');
  assert.equal(eng.pings.length, 1);
  assert.equal(eng.pings[0].label, 'حمله');
  eng.addPing(1, 999, -5, 'invalid');
  assert.equal(eng.pings.length, 1, 'Out-of-bounds ping must be rejected');

  // Authoritative sync payload -> client mirror
  const targetTile = eng.tiles.find((t) => t.owner === 0 && t.terrain === 'grass' && t.building === null)!;
  targetTile.owner = 2;
  targetTile.building = 'city';
  eng.factions[2].gold = 777;

  const fullSync = eng.buildSyncPayload(1, true);
  assert.ok(fullSync.fullTiles && fullSync.fullTiles.length > 0);

  const client = new GameEngine();
  client.startMultiplayerMatch({
    roomCode: 'AB12',
    mapId: 'river',
    difficulty: 'normal',
    seed: 12345,
    mySlot: 2,
    players: [
      { slot: 1, name: 'آریا', heroId: 'iron' },
      { slot: 2, name: 'سهراب', heroId: 'economist' },
    ],
  });
  client.applySyncPayload(fullSync);

  const clientTile = client.tiles[targetTile.y * 96 + targetTile.x];
  assert.equal(clientTile.owner, 2);
  assert.equal(clientTile.building, 'city');
  assert.equal(client.factions[2].gold, 777);
  assert.equal(client.weather, eng.weather);
  assert.equal(client.activeEvent?.kind, 'goldRush');
  assert.equal(client.getSnapshot().localFactionId, 2);
  assert.equal(client.getSnapshot().player.id, 2, 'Snapshot player must match localFactionId');

  // Delta sync captures subsequent tile change without sending fullTiles
  targetTile.owner = 1;
  const deltaSync = eng.buildSyncPayload(2, false);
  assert.equal(deltaSync.fullTiles, undefined);
  assert.ok(deltaSync.changedTiles && deltaSync.changedTiles.length >= 1);
  client.applySyncPayload(deltaSync);
  assert.equal(clientTile.owner, 1);
});

test('dispatchTroops supports air paratroopers, tank land paths, and ship coastal landings anywhere on map', async () => {
  const { findLandPath } = await import('./rules');
  const { GameEngine } = await import('./engine');

  const eng = new GameEngine();
  eng.startGame('islands', 'normal', 'iron');
  eng.factions[1].troops = 300;
  eng.factions[1].gold = 250;

  // Pick a friendly interior tile and a remote enemy/neutral tile on another island
  const ownTile = eng.tiles.find((t) => t.owner === 1 && t.terrain !== 'water')!;
  const remoteTile = eng.tiles.find(
    (t) =>
      t.terrain !== 'water' &&
      t.owner === 0 &&
      Math.hypot(t.x - ownTile.x, t.y - ownTile.y) > 25 &&
      findLandPath(eng.tiles, ownTile.x, ownTile.y, t.x, t.y) === null
  );

  // Air dispatch MUST be rejected without an airport, then succeeds once built!
  const airTarget = remoteTile ?? eng.tiles.find((t) => t.terrain !== 'water' && t.owner === 0)!;
  assert.equal(eng.dispatchTroops(1, airTarget.x, airTarget.y, 0.25, 'air'), false, 'Air dispatch must require an owned airport');
  const airportSpot = eng.tiles.find((t) => t.owner === 1 && t.terrain === 'grass' && t.building === null)!;
  assert.equal(eng.buildStructure(1, airportSpot.x, airportSpot.y, 'airport'), true, 'Must be able to build an airport');
  assert.equal(eng.factions[1].airports, 1);

  const preGold = eng.factions[1].gold;
  const preTroops = eng.factions[1].troops;
  assert.equal(eng.dispatchTroops(1, airTarget.x, airTarget.y, 0.25, 'air'), true);
  assert.ok(eng.factions[1].gold < preGold, 'Air dispatch charges gold');
  assert.ok(eng.factions[1].troops < preTroops, 'Air dispatch deducts troops');

  const plane = eng.units.find((u) => u.deployMode === 'air')!;
  assert.ok(plane, 'Air transport plane must spawn');
  // Reject water target for air drop
  const waterTile = eng.tiles.find((t) => t.terrain === 'water')!;
  assert.equal(eng.dispatchTroops(1, waterTile.x, waterTile.y, 0.2, 'air'), false);

  // Advance plane to arrival -> drops 3 paratroopers
  plane.progress = 1.05;
  eng.step(0.05);
  const paras = eng.units.filter((u) => u.isParatrooper);
  assert.equal(paras.length, 3, 'Arriving air transport must drop 3 paratroopers');
  // Land paratroopers -> establishes foothold attack AND actually conquers remote neutral tile + neighbors!
  const beforeAirTiles = eng.tiles.filter((t) => t.owner === 1).length;
  for (const p of paras) p.dropAltitude = 0.01;
  eng.step(0.05);
  assert.ok(
    eng.attacks.some((a) => a.attacker === 1 && a.targetX === airTarget.x && a.targetY === airTarget.y),
    'Paratrooper landing on neutral/enemy land must start an attack wave'
  );
  for (let s = 0; s < 12; s++) eng.step(0.05);
  assert.equal(airTarget.owner, 1, 'Air paratroopers MUST capture the remote landing tile');
  assert.ok(
    eng.tiles.filter((t) => t.owner === 1).length > beforeAirTiles + 1,
    'Air paratroopers MUST expand outward from the landing foothold'
  );

  // Air drop onto remote ENEMY tile must also capture enemy territory!
  const enemyTile = eng.tiles.find((t) => t.owner === 2 && t.terrain === 'grass' && t.building === null)!;
  eng.factions[1].troops = 500;
  eng.factions[1].gold = 200;
  eng.factions[2].troops = 80;
  assert.equal(eng.dispatchTroops(1, enemyTile.x, enemyTile.y, 0.3, 'air'), true);
  const p2 = eng.units.find((u) => u.deployMode === 'air')!;
  p2.progress = 1.05;
  eng.step(0.05);
  for (const p of eng.units.filter((u) => u.isParatrooper)) p.dropAltitude = 0.01;
  for (let s = 0; s < 14; s++) eng.step(0.05);
  assert.equal(enemyTile.owner, 1, 'Air paratroopers MUST capture remote enemy tile');

  // Tank dispatch strictly stays on land tiles, reinforces friendly tiles, AND captures remote empty tiles!
  eng.startGame('continent', 'normal', 'iron');
  eng.factions[1].troops = 300;
  eng.factions[1].gold = 100;
  const ownTarget = eng.tiles.find((t) => t.owner === 1 && t.terrain !== 'water' && t.building === null)!;
  const tPreGold = eng.factions[1].gold;
  assert.equal(eng.dispatchTroops(1, ownTarget.x, ownTarget.y, 0.2, 'tank'), true);
  assert.equal(eng.factions[1].gold, tPreGold, 'Tank dispatch must cost 0 gold');
  const tankUnit = eng.units.find((u) => u.deployMode === 'tank')!;
  assert.ok(tankUnit && tankUnit.path && tankUnit.path.every((wp) => {
    const ti = Math.floor(wp.y) * 96 + Math.floor(wp.x);
    return eng.tiles[ti].terrain !== 'water';
  }), 'Tank path must stay strictly on land tiles');

  // Arrive at own tile -> reinforces garrison!
  tankUnit.pathIndex = tankUnit.path!.length - 1;
  tankUnit.x = tankUnit.path![tankUnit.path!.length - 1].x;
  tankUnit.y = tankUnit.path![tankUnit.path!.length - 1].y;
  eng.step(0.05);
  assert.ok(ownTarget.garrisonTroops > 0, 'Friendly tank reinforcement must station garrison troops');

  // Tank dispatch onto a non-adjacent neutral land tile must conquer it!
  const distantNeutral = eng.tiles.find(
    (t) =>
      t.owner === 0 &&
      t.terrain === 'grass' &&
      Math.hypot(t.x - ownTarget.x, t.y - ownTarget.y) > 8 &&
      findLandPath(eng.tiles, ownTarget.x, ownTarget.y, t.x, t.y) !== null
  )!;
  eng.factions[1].troops = 300;
  assert.equal(eng.dispatchTroops(1, distantNeutral.x, distantNeutral.y, 0.3, 'tank'), true);
  const t2 = eng.units.find((u) => u.deployMode === 'tank')!;
  t2.pathIndex = t2.path!.length - 1;
  t2.x = t2.path![t2.path!.length - 1].x;
  t2.y = t2.path![t2.path!.length - 1].y;
  for (let s = 0; s < 12; s++) eng.step(0.05);
  assert.equal(distantNeutral.owner, 1, 'Tank dispatch MUST capture remote neutral tile on arrival');

  // Ship dispatch is free when faction owns a port
  eng.factions[1].ports = 1;
  assert.equal(eng.getDeployCost(1, 'ship'), 0, 'Ship dispatch must be free with a port');
});

test('defense turrets project aura, fire active artillery at units and waves, and stop when EMPd; bots use distinct heroes and full toolkit', async () => {
  const { computeDefenseAuraBonus } = await import('./rules');
  const { GameEngine } = await import('./engine');

  const eng = new GameEngine();
  eng.openHeroSelect();
  for (const hid of ['economist', 'admiral', 'striker', 'iron'] as const) {
    eng.selectHero(hid);
    assert.equal(eng.getSnapshot().heroId, hid, `selectHero('${hid}') must update snapshot.heroId`);
  }
  eng.selectHero('striker');
  eng.startGame('river', 'normal');
  assert.equal(eng.getSnapshot().heroId, 'striker', 'startGame after selectHero must preserve selected commander');

  eng.startGame('river', 'normal', 'iron');

  // Distinct bot commanders assigned automatically
  assert.equal(eng.factionHeroes[2], 'economist');
  assert.equal(eng.factionHeroes[3], 'striker');
  assert.equal(eng.factionHeroes[4], 'admiral');

  // Bots can unlock tech, deploy garrison, and trigger hero abilities
  eng.factions[2].gold = 600;
  eng.factions[2].troops = 300;
  assert.equal(eng.unlockTech('artillery', 2), true, 'Bot faction must be able to unlock artillery tech');
  assert.equal(eng.factionTechs[2].has('artillery'), true);
  assert.equal(eng.unlockedTechs.has('artillery'), false, 'Bot tech must stay isolated from player techs');
  const botTile = eng.tiles.find((t) => t.owner === 2 && t.terrain === 'grass' && t.building === null)!;
  assert.equal(eng.deployGarrison(2, botTile.x, botTile.y, 0.2), true, 'Bot faction must be able to deploy garrisons');
  assert.ok(botTile.garrisonTroops > 0);
  assert.equal(eng.triggerHeroAbilityFor(2), true, 'Bot faction must be able to trigger hero ability');
  assert.ok(eng.factionCooldowns[2] > 0);

  // Defense turret aura bonus: +0.45 when active within 2.2 tiles, 0 when EMP'd
  const defTile = eng.tiles.find(
    (t) =>
      t.owner === 1 &&
      t.terrain === 'grass' &&
      t.building === null &&
      eng.tiles.some((n) => n.owner === 1 && n.terrain === 'grass' && n !== t && Math.hypot(n.x - t.x, n.y - t.y) <= 1.5)
  )!;
  const nearTile = eng.tiles.find(
    (n) => n.owner === 1 && n.terrain === 'grass' && n !== defTile && Math.hypot(n.x - defTile.x, n.y - defTile.y) <= 1.5
  )!;
  // Remove any pre-existing defense turrets so this test isolates defTile
  for (const t of eng.tiles) if (t.building === 'defense') t.building = null;
  defTile.building = 'defense';
  defTile.empTimer = 0;

  assert.equal(computeDefenseAuraBonus(eng.tiles, nearTile.x, nearTile.y, 1), 0.45, 'Active defense turret must grant +0.45 neighbor aura');
  defTile.empTimer = 8;
  assert.equal(computeDefenseAuraBonus(eng.tiles, nearTile.x, nearTile.y, 1), 0, 'EMP-disabled defense turret must grant 0 aura');

  // Active defense artillery fires at nearby enemy attack waves AND enemy transport units
  defTile.empTimer = 0;
  eng.flakTracers = [];
  eng.attacks.push({
    id: 7777,
    attacker: 2,
    defender: 1,
    troops: 60,
    initialTroops: 60,
    frontier: [nearTile.y * 96 + nearTile.x],
    isNaval: false,
    originX: defTile.x + 3,
    originY: defTile.y,
    targetX: defTile.x + 2,
    targetY: defTile.y,
    accum: 0,
    tickInterval: 10,
  });
  for (let i = 0; i < 20; i++) eng.step(0.05);
  const shelledWave = eng.attacks.find((a) => a.id === 7777);
  assert.ok(shelledWave && shelledWave.troops < 60, 'Active defense turret must shell nearby enemy attack wave');
  assert.ok(eng.flakTracers.length > 0, 'Active defense turret must emit artillery tracer');

  // Active defense artillery also damages nearby enemy paratrooper/transport units
  eng.flakTracers = [];
  const enemyUnit = {
    id: 8888,
    owner: 2 as const,
    kind: 'soldier' as const,
    x: defTile.x + 2.5,
    y: defTile.y + 0.5,
    startX: defTile.x + 2.5,
    startY: defTile.y + 0.5,
    targetX: defTile.x + 0.5,
    targetY: defTile.y + 0.5,
    progress: 0.5,
    speed: 0.05,
    facingLeft: true,
    payloadTroops: 30,
    isParatrooper: true,
    dropAltitude: 1.5,
  };
  eng.units.push(enemyUnit);
  for (let i = 0; i < 20; i++) eng.step(0.05);
  assert.ok(enemyUnit.payloadTroops < 30, 'Active defense turret must shell nearby enemy unit');

  // EMP stops artillery shelling too
  eng.units = eng.units.filter((u) => u.id !== 8888);
  eng.flakTracers = [];
  defTile.empTimer = 10;
  const waveBefore = shelledWave.troops;
  for (let i = 0; i < 22; i++) eng.step(0.05);
  assert.equal(shelledWave.troops, waveBefore, 'EMP-disabled defense turret must not shell enemy wave');
  assert.equal(eng.flakTracers.length, 0, 'EMP-disabled defense turret must emit no tracers');
});

test('border wall blocks prevent passage until breached by sustained troops, tanks, or missiles', async () => {
  const { GameEngine } = await import('./engine');
  const { WALL_COST, WALL_MAX_HP, WALL_REPAIR_COST } = await import('./types');
  const { canBuildOnTile } = await import('./rules');

  const eng = new GameEngine();
  eng.startGame('continent', 'normal', 'iron');
  eng.factions[1].gold = 500;
  eng.factions[2].alive = true;
  eng.factions[2].troops = 500;

  // Build wall on an owned empty tile
  const wallTile = eng.tiles.find((t) => t.owner === 1 && t.terrain === 'grass' && t.building === null)!;
  const goldBefore = eng.factions[1].gold;
  assert.equal(eng.buildWall(1, wallTile.x, wallTile.y), true);
  assert.equal(wallTile.hasWall, true);
  assert.equal(wallTile.wallHp, WALL_MAX_HP);
  assert.equal(eng.factions[1].gold, goldBefore - WALL_COST);

  // Cannot place a building directly on top of a wall
  assert.equal(canBuildOnTile(eng.tiles, eng.factions[1], wallTile.x, wallTile.y, 'city').ok, false);

  // Damaged wall can be repaired for WALL_REPAIR_COST
  wallTile.wallHp = 50;
  const goldBeforeRepair = eng.factions[1].gold;
  assert.equal(eng.buildWall(1, wallTile.x, wallTile.y), true);
  assert.equal(wallTile.wallHp, WALL_MAX_HP);
  assert.equal(eng.factions[1].gold, goldBeforeRepair - WALL_REPAIR_COST);

  // Small enemy wave hits wall and is BLOCKED (owner remains 1, wall takes damage)
  const wIdx = wallTile.y * 96 + wallTile.x;
  eng.attacks.push({
    id: 9001,
    attacker: 2,
    defender: 1,
    troops: 24,
    initialTroops: 24,
    frontier: [wIdx],
    isNaval: true,
    originX: wallTile.x + 1,
    originY: wallTile.y,
    targetX: wallTile.x,
    targetY: wallTile.y,
    accum: 0.2,
    tickInterval: 0.08,
  });
  eng.step(0.05);
  assert.equal(wallTile.owner, 1, 'Small enemy wave must NOT capture walled tile');
  assert.equal(wallTile.hasWall, true, 'Wall must remain standing after small raid');
  assert.ok(wallTile.wallHp < WALL_MAX_HP, 'Wall must take siege damage');

  // Sustained army breaches the wall and captures it
  eng.attacks.push({
    id: 9002,
    attacker: 2,
    defender: 1,
    troops: 180,
    initialTroops: 180,
    frontier: [wIdx],
    isNaval: true,
    originX: wallTile.x + 1,
    originY: wallTile.y,
    targetX: wallTile.x,
    targetY: wallTile.y,
    accum: 0.2,
    tickInterval: 0.08,
  });
  for (let i = 0; i < 20; i++) eng.step(0.05);
  assert.equal(wallTile.hasWall, false, 'Sustained army siege must shatter wall');
  assert.equal(wallTile.owner, 2, 'Tile must flip after wall collapses');

  // Clear ongoing wave before isolated tank & missile wall tests
  eng.attacks = [];

  // Tank dispatch directly smashes an enemy border wall
  const tankWall = eng.tiles.find(
    (t) => t.owner === 1 && t.terrain === 'grass' && t.building === null && t !== wallTile
  )!;
  if (!tankWall) throw new Error('Expected owned tile for tank wall test');
  eng.factions[1].gold = 200;
  assert.equal(eng.buildWall(1, tankWall.x, tankWall.y), true);
  eng.units.push({
    id: 9003,
    kind: 'tank',
    owner: 2,
    x: tankWall.x + 0.5,
    y: tankWall.y + 0.5,
    startX: tankWall.x + 0.5,
    startY: tankWall.y + 0.5,
    targetX: tankWall.x + 0.5,
    targetY: tankWall.y + 0.5,
    progress: 0.5,
    speed: 2,
    facingLeft: true,
    deployMode: 'tank',
    payloadTroops: 80,
    targetTileX: tankWall.x,
    targetTileY: tankWall.y,
  });
  eng.step(0.05);
  assert.equal(tankWall.hasWall, false, 'Heavy tank column must smash through border wall');

  // Missile destroys border walls in blast radius
  const nukeWall = eng.tiles.find(
    (t) => t.owner === 1 && t.terrain === 'grass' && t.building === null && t !== wallTile && t !== tankWall
  )!;
  eng.factions[1].gold = 200;
  assert.equal(eng.buildWall(1, nukeWall.x, nukeWall.y), true);
  const sTile = eng.tiles.find((t) => t.owner === 2 && t.building === null && t.terrain !== 'water')!;
  sTile.building = 'silo';
  eng.factions[2].silos = 1;
  eng.factions[2].gold = 600;
  assert.equal(eng.launchMissile(2, nukeWall.x, nukeWall.y, 1, 'tactical'), true);
  eng.hitstop = 0;
  eng.step(0.05);
  const m = eng.missiles[eng.missiles.length - 1];
  m.progress = m.dropAt;
  m.bombDropped = true;
  m.bombFall = 0.99;
  eng.hitstop = 0;
  eng.step(0.05);
  assert.equal(nukeWall.hasWall, false, 'Tactical missile blast must destroy border wall');
});

test('bots continuously launch missiles, get commander discounts, and use abilities without stalling', async () => {
  const { GameEngine } = await import('./engine');
  const { BOMBS } = await import('./types');

  const eng = new GameEngine();
  eng.startGame('river', 'hard', 'iron');

  // Striker bot (faction 3) must receive its 30% missile discount
  assert.equal(
    eng.getMissileCost(3, 'tactical'),
    Math.round(BOMBS.tactical.cost * 0.7),
    'Striker bot must benefit from its commander missile cost discount'
  );

  // Give bots silos + modest economy and ensure they fire MORE than 2 missiles over simulated time
  // without stalling behind buildings/techs
  for (const bid of [2, 3, 4] as const) {
    const spot = eng.tiles.find((t) => t.owner === bid && t.building === null && t.terrain !== 'water')!;
    spot.building = 'silo';
    eng.factions[bid].silos = 1;
    eng.factions[bid].gold = 120;
    eng.factions[bid].aiMissileCooldown = 1;
  }

  // Simulate 110 seconds of live battle in 0.05s steps (2200 ticks)
  for (let i = 0; i < 2200; i++) {
    eng.hitstop = 0;
    eng.step(0.05);
  }

  const totalBotMissiles =
    eng.factions[2].missilesLaunched +
    eng.factions[3].missilesLaunched +
    eng.factions[4].missilesLaunched;
  assert.ok(
    totalBotMissiles >= 6,
    `Expected bots to keep firing missiles across the match, got only ${totalBotMissiles}`
  );
  // Confirm bots also spend on abilities / structures / techs
  const botsWithActivity = ([2, 3, 4] as const).filter(
    (id) => eng.factions[id].missilesLaunched >= 1 || eng.factionTechs[id].size >= 1
  ).length;
  assert.ok(botsWithActivity >= 2, 'Multiple bots should actively use missiles and techs');
});

test('all four defense types build with distinct costs, ranges, wall shelling, and radar detection', async () => {
  const { GameEngine } = await import('./engine');
  const { DEFENSES, DEFENSE_LIST } = await import('./types');
  const { hasActiveRadarNear } = await import('./rules');

  assert.equal(DEFENSE_LIST.length, 4);
  assert.ok(DEFENSES.sam.aaRadius > DEFENSES.flak.aaRadius);
  assert.ok(DEFENSES.artillery.artilleryRadius > DEFENSES.flak.artilleryRadius);
  assert.ok(DEFENSES.artillery.wallDamage > 0);
  assert.ok(DEFENSES.radar.radarRadius > 0);

  const eng = new GameEngine();
  eng.startGame('river', 'normal', 'iron');
  eng.factions[1].gold = 600;
  eng.factions[2].alive = true;

  const myLand = eng.tiles.filter((t) => t.owner === 1 && t.terrain === 'grass' && t.building === null);
  assert.ok(myLand.length >= 4);

  // Build SAM, Artillery, Radar, Flak and check exact gold deduction & tile.defenseType
  const g0 = eng.factions[1].gold;
  assert.equal(eng.buildStructure(1, myLand[0].x, myLand[0].y, 'defense', 'sam'), true);
  assert.equal(myLand[0].defenseType, 'sam');
  assert.equal(eng.factions[1].gold, g0 - DEFENSES.sam.cost);

  assert.equal(eng.buildStructure(1, myLand[1].x, myLand[1].y, 'defense', 'radar'), true);
  assert.equal(myLand[1].defenseType, 'radar');
  assert.equal(hasActiveRadarNear(eng.tiles, myLand[1].x + 2, myLand[1].y, 1), true);
  assert.equal(hasActiveRadarNear(eng.tiles, myLand[1].x + 2, myLand[1].y, 2), false);

  // EMP disables radar detection
  myLand[1].empTimer = 10;
  assert.equal(hasActiveRadarNear(eng.tiles, myLand[1].x + 2, myLand[1].y, 1), false);
  myLand[1].empTimer = 0;

  // Artillery shells an enemy border wall within 8 tiles!
  const artTile = myLand[2];
  assert.equal(eng.buildStructure(1, artTile.x, artTile.y, 'defense', 'artillery'), true);
  assert.equal(artTile.defenseType, 'artillery');
  const enemyWallTile = eng.tiles.find(
    (t) =>
      t.owner !== 1 &&
      t.terrain === 'grass' &&
      Math.hypot(t.x - artTile.x, t.y - artTile.y) >= 4 &&
      Math.hypot(t.x - artTile.x, t.y - artTile.y) <= 7
  )!;
  enemyWallTile.owner = 2;
  enemyWallTile.building = null;
  enemyWallTile.hasWall = true;
  enemyWallTile.wallHp = 100;
  eng.attacks = [];
  eng.units = [];
  eng.missiles = [];
  // Force artillery tick
  (eng as unknown as { turretArtilleryAccum: number }).turretArtilleryAccum = 1.0;
  eng.step(0.05);
  assert.ok(enemyWallTile.wallHp < 100, 'Heavy artillery defense must shell nearby enemy border walls');

  // SAM long-range AA fires at enemy aircraft outside flak range (distance ~10)
  const samTile = myLand[0];
  const farX = Math.min(90, samTile.x + 10);
  eng.units = [
    {
      id: 7777,
      kind: 'jet',
      aircraftType: 'transport',
      owner: 2,
      x: farX + 0.5,
      y: samTile.y + 0.5,
      startX: farX + 0.5,
      startY: samTile.y + 0.5,
      targetX: samTile.x + 0.5,
      targetY: samTile.y + 0.5,
      progress: 0.2,
      speed: 1,
      facingLeft: true,
    },
  ];
  eng.flakTracers = [];
  (eng as unknown as { flakAccum: number }).flakAccum = 0.7;
  eng.step(0.05);
  assert.ok(eng.flakTracers.length >= 1, 'SAM launcher must engage enemy aircraft at long range (~10 tiles)');
});

test('all four aircraft types launch, loiter, intercept bombers, strafe walls, and drop stealth mini-bombs', async () => {
  const { GameEngine } = await import('./engine');
  const { AIRCRAFT_LIST, AIRCRAFT_TYPES } = await import('./types');

  assert.equal(AIRCRAFT_LIST.length, 4);

  const eng = new GameEngine();
  eng.startGame('river', 'normal', 'iron');
  eng.factions[1].gold = 600;
  eng.factions[1].troops = 10; // Intentionally below minTroops=16 to verify fighter & gunship bypass troops!

  // Build an airport before launching aircraft
  const airportSpot = eng.tiles.find((t) => t.owner === 1 && t.terrain === 'grass' && t.building === null)!;
  assert.equal(eng.buildStructure(1, airportSpot.x, airportSpot.y, 'airport'), true);
  assert.equal(eng.factions[1].airports, 1);
  eng.factions[1].gold = 600;

  const enemyTile = eng.tiles.find((t) => t.owner === 2 && t.terrain === 'grass' && t.building === null)!;

  // Fighter & gunship require NO troops and start loitering missions
  assert.equal(eng.dispatchTroops(1, enemyTile.x, enemyTile.y, 0.3, 'air', 'fighter'), true);
  assert.equal(eng.dispatchTroops(1, enemyTile.x, enemyTile.y, 0.3, 'air', 'gunship'), true);
  assert.equal(eng.factions[1].troops, 10, 'Fighter and Gunship must not deduct troops');

  // Verify fighter intercepts an enemy bomber jet while loitering
  const fighter = eng.units.find((u) => u.aircraftType === 'fighter')!;
  fighter.progress = 1;
  fighter.x = enemyTile.x + 2.5;
  fighter.y = enemyTile.y + 0.5;
  fighter.fireCooldown = 0;
  eng.missiles = [
    {
      id: 8888,
      owner: 2,
      bombType: 'tactical',
      startX: enemyTile.x + 1,
      startY: enemyTile.y + 0.5,
      targetX: enemyTile.x + 0.5,
      targetY: enemyTile.y + 0.5,
      exitX: enemyTile.x - 10,
      exitY: enemyTile.y + 0.5,
      headingRad: Math.PI,
      progress: 0.2,
      dropAt: 0.72,
      bombDropped: false,
      bombDetonated: false,
      intercepted: false,
      bombFall: 0,
      bombX: enemyTile.x + 0.5,
      bombY: enemyTile.y + 0.5,
      duration: 2,
      smokeAccum: 0,
    },
  ];
  eng.step(0.05);
  assert.equal(eng.missiles[0].intercepted, true, 'Patrolling fighter must intercept incoming enemy bomber');

  // Verify gunship damages enemy border wall while loitering
  enemyTile.hasWall = true;
  enemyTile.wallHp = 100;
  const gunship = eng.units.find((u) => u.aircraftType === 'gunship')!;
  gunship.progress = 1;
  gunship.x = enemyTile.x + 1.5;
  gunship.y = enemyTile.y + 0.5;
  gunship.fireCooldown = 0;
  eng.attacks = [];
  eng.step(0.05);
  assert.ok(enemyTile.wallHp < 100, 'Loitering gunship must damage nearby enemy border walls');

  // Verify stealth requires troops, costs AIRCRAFT_TYPES.stealth.cost, and drops precision bomb damaging walls & garrison
  eng.factions[1].troops = 100;
  eng.factions[1].gold = 300;
  enemyTile.hasWall = true;
  enemyTile.wallHp = 100;
  enemyTile.garrisonTroops = 40;
  assert.equal(eng.dispatchTroops(1, enemyTile.x, enemyTile.y, 0.3, 'air', 'stealth'), true);
  assert.equal(eng.factions[1].gold, 300 - AIRCRAFT_TYPES.stealth.cost);
  const stealth = eng.units.find((u) => u.aircraftType === 'stealth')!;
  stealth.progress = 0.99;
  stealth.x = enemyTile.x + 0.5;
  stealth.y = enemyTile.y + 0.5;
  eng.step(0.05);
  assert.ok(enemyTile.wallHp <= 20, 'Stealth precision mini-bomb must heavily damage target wall');
  assert.ok(enemyTile.garrisonTroops <= 20, 'Stealth precision mini-bomb must halve target garrison');
});

test('AA interception probability is lethal and falling aircraft wreckage damages tiles, walls, and buildings', async () => {
  const { computeAaInterceptChance, applyAircraftCrashToTiles } = await import('./rules');
  const { DEFENSES } = await import('./types');
  const { GameEngine } = await import('./engine');

  // Single-roll AA probability checks
  const flakVsTransport = computeAaInterceptChance(DEFENSES.flak.aaChance, false, 1.0, 0, false);
  const samVsStealthUnspotted = computeAaInterceptChance(DEFENSES.sam.aaChance, false, 1.0, 0.48, false);
  const samVsStealthWithRadar = computeAaInterceptChance(DEFENSES.sam.aaChance, true, 1.0, 0.48, true);
  assert.ok(flakVsTransport >= 0.45, 'Flak must reliably threaten incoming transports');
  assert.ok(samVsStealthWithRadar > samVsStealthUnspotted, 'Radar exposure must sharply raise SAM hit probability vs stealth');
  assert.ok(samVsStealthWithRadar >= 0.8, 'Radar-assisted SAM must dominate spotted stealth aircraft');

  // Wreckage ground destruction check (destroys non-HQ building, damages walls & troops, leaves crater + fire)
  const eng = new GameEngine();
  eng.startGame('river', 'normal', 'iron');
  const target = eng.tiles.find((t) => t.owner === 2 && t.terrain === 'grass' && t.building === null)!;
  target.building = 'factory';
  target.garrisonTroops = 50;
  target.hasWall = true;
  target.wallHp = 60;
  eng.factions[2].troops = 200;

  const report = applyAircraftCrashToTiles(eng.tiles, eng.factions, target.x + 0.5, target.y + 0.5, 2.2, true, 46);
  assert.equal(report.hitWater, false);
  assert.ok(report.destroyedBuildings >= 1, 'Bomber wreckage must destroy non-HQ building on direct crash');
  assert.equal(target.building, null);
  assert.ok(target.craterTimer >= 20, 'Crash must scorch a blast crater');
  assert.ok(target.fireTimer >= 5, 'Crash must ignite wreckage fire');
  assert.ok(target.garrisonTroops < 50, 'Crash must kill garrison troops');
  assert.ok(eng.factions[2].troops < 200, 'Crash must reduce owner troops');
  assert.ok(report.breachedWalls >= 1 || target.wallHp < 60, 'Crash must damage/breach border wall');

  // HQ must remain standing even under a direct plane crash
  const hq = eng.tiles.find((t) => t.owner === 2 && t.building === 'hq')!;
  applyAircraftCrashToTiles(eng.tiles, eng.factions, hq.x + 0.5, hq.y + 0.5, 2.2, true, 46);
  assert.equal(hq.building, 'hq', 'HQ building must not be deleted by a single plane crash');

  // End-to-end falling wreck -> ground impact leaves smoldering groundWreck
  const land = eng.tiles.find((t) => t.owner === 2 && t.terrain === 'grass' && t.building === null)!;
  eng.fallingWrecks = [];
  eng.groundWrecks = [];
  eng.spawnFallingWreck(2, 'jet', land.x + 0.5, land.y + 0.5, 0, 0, true, 'تست');
  assert.equal(eng.fallingWrecks.length, 1);
  for (let i = 0; i < 40; i++) eng.step(0.05);
  assert.equal(eng.fallingWrecks.length, 0, 'Falling wreck must finish diving into ground');
  assert.ok(eng.groundWrecks.length >= 1, 'Impacted aircraft must leave a smoldering ground wreck');
  assert.ok(land.craterTimer > 0, 'Impacted aircraft must leave a crater on impact tile');
});

test('attack helicopter fires rockets, destroys enemy non-HQ buildings, and suppresses garrisons', async () => {
  const { GameEngine } = await import('./engine');
  const eng = new GameEngine();
  eng.startGame('river', 'normal', 'iron');
  eng.factions[1].gold = 500;
  eng.factions[2].alive = true;
  eng.factions[2].troops = 180;

  // Build airport so gunship can launch
  const airportSpot = eng.tiles.find((t) => t.owner === 1 && t.terrain === 'grass' && t.building === null)!;
  assert.equal(eng.buildStructure(1, airportSpot.x, airportSpot.y, 'airport'), true);
  eng.factions[1].gold = 500;

  // Isolate an enemy tile with a city and clear nearby enemy walls/buildings/units/waves
  const enemyTile = eng.tiles.find((t) => t.owner === 2 && t.terrain === 'grass' && t.building === null)!;
  for (const t of eng.tiles) {
    if (t.owner === 2 && t.building !== 'hq') {
      t.building = null;
      t.defenseType = undefined;
      t.buildingHp = undefined;
    }
    if (t.owner === 2) {
      t.hasWall = false;
      t.wallHp = 0;
    }
  }
  enemyTile.building = 'city';
  enemyTile.buildingHp = undefined;
  enemyTile.garrisonTroops = 40;
  eng.attacks = [];
  eng.missiles = [];

  assert.equal(eng.dispatchTroops(1, enemyTile.x, enemyTile.y, 0.3, 'air', 'gunship'), true);
  const gunship = eng.units.find((u) => u.aircraftType === 'gunship')!;
  assert.ok(gunship, 'Gunship unit must spawn');
  gunship.progress = 1;
  gunship.x = enemyTile.x + 1.5;
  gunship.y = enemyTile.y + 0.5;
  gunship.fireCooldown = 0;
  eng.samInterceptors = [];

  // First rocket hit: damages city from 100 -> 50 and launches curving rocket
  eng.step(0.05);
  assert.equal(enemyTile.building, 'city', 'City should survive the first rocket hit');
  assert.equal(enemyTile.buildingHp, 50, 'First gunship rocket hit must drop buildingHp to 50');
  assert.ok(eng.samInterceptors.length >= 1, 'Gunship must launch visible rocket projectile');
  assert.ok(enemyTile.fireTimer > 0, 'Gunship rocket must ignite target building');

  // Second rocket hit: destroys the city completely
  gunship.fireCooldown = 0;
  eng.step(0.05);
  assert.equal(enemyTile.building, null, 'Second gunship rocket hit must destroy enemy non-HQ building');
  assert.equal(enemyTile.buildingHp, undefined);

  // Fallback suppression: with no waves/units/walls/buildings left in range, gunship strafes garrison & enemy troops
  const troopsBefore = eng.factions[2].troops;
  const garBefore = enemyTile.garrisonTroops;
  gunship.fireCooldown = 0;
  eng.flakTracers = [];
  eng.step(0.05);
  assert.ok(eng.flakTracers.length >= 1, 'Gunship fallback suppression must emit cannon tracers');
  assert.ok(
    eng.factions[2].troops < troopsBefore || enemyTile.garrisonTroops < garBefore,
    'Gunship fallback suppression must reduce enemy troops or garrison'
  );
});

test('shared authoritative action validator rejects invalid payloads and clamps valid actions', async () => {
  const { applyAuthoritativeAction, sanitizeRoomText } = await import('./actionValidator');
  const { GameEngine } = await import('./engine');

  assert.equal(sanitizeRoomText('  آریا\u0007  فرمانده  ', 18, 'پیش‌فرض'), 'آریا فرمانده');
  assert.equal(sanitizeRoomText('   ', 18, 'پیش‌فرض'), 'پیش‌فرض');

  const eng = new GameEngine();
  eng.startMultiplayerMatch({
    roomCode: 'T123',
    mapId: 'river',
    difficulty: 'normal',
    seed: 99,
    mySlot: 1,
    players: [{ slot: 1, name: 'آریا', heroId: 'iron' }],
    serverMode: true,
  });

  // Invalid / out-of-bounds / chat rejected cleanly
  assert.equal(applyAuthoritativeAction(eng, 1, 'آریا', null), null);
  assert.equal(applyAuthoritativeAction(eng, 1, 'آریا', { type: 'chat', text: 'hi' }), null);
  assert.equal(applyAuthoritativeAction(eng, 1, 'آریا', { type: 'ping', tx: 999, ty: 5, label: 'x' }), null);
  assert.equal(applyAuthoritativeAction(eng, 1, 'آریا', { type: 'build', tx: 1, ty: 1, building: 'hq' }), null);

  // Valid ping is sanitized & applied
  const ping = applyAuthoritativeAction(eng, 1, 'آریا', { type: 'ping', tx: 10, ty: 10, label: 'حمله\nفوری' });
  assert.deepEqual(ping, { type: 'ping', tx: 10, ty: 10, label: 'حمله فوری' });

  // Attack ratio clamped safely to [0.1, 0.95]
  eng.factions[1].troops = 300;
  const ownTile = eng.tiles.find((t) => t.owner === 1 && t.terrain === 'grass' && t.building === null)!;
  eng.factions[1].gold = 500;
  const wallRes = applyAuthoritativeAction(eng, 1, 'آریا', { type: 'wall', tx: ownTile.x, ty: ownTile.y });
  assert.deepEqual(wallRes, { type: 'wall', tx: ownTile.x, ty: ownTile.y });
  assert.equal(ownTile.hasWall, true);
});

test('classifyP2pError silently reconnects on transient signaling drops after room creation', async () => {
  const { classifyP2pError } = await import('./actionValidator');

  // Before room creation
  assert.equal(classifyP2pError('unavailable-id', false, 0), 'retry-id');
  assert.equal(classifyP2pError('unavailable-id', false, 4), 'fatal');
  assert.equal(classifyP2pError('network', false, 0), 'fatal');
  assert.equal(classifyP2pError('peer-unavailable', false, 0), 'fatal');
  assert.equal(classifyP2pError('webrtc', false, 0), 'fatal');

  // After room creation (BP26 lobby already open!)
  assert.equal(classifyP2pError('network', true, 0), 'reconnect');
  assert.equal(classifyP2pError('socket-error', true, 0), 'reconnect');
  assert.equal(classifyP2pError('socket-closed', true, 0), 'reconnect');
  assert.equal(classifyP2pError('server-error', true, 0), 'reconnect');
  assert.equal(classifyP2pError('unavailable-id', true, 0), 'reconnect');
  assert.equal(classifyP2pError('webrtc', true, 0), 'fatal');
});

test('extractRoomCode parses raw codes, whitespace, lowercase, and full invite URLs', async () => {
  const { extractRoomCode } = await import('./actionValidator');

  assert.equal(extractRoomCode('bp26'), 'BP26');
  assert.equal(extractRoomCode('  ab 12  '), 'AB12');
  assert.equal(extractRoomCode('https://example.github.io/game/?room=bp26'), 'BP26');
  assert.equal(extractRoomCode('https://example.com/?foo=1&room=Z9K4&bar=2'), 'Z9K4');
  assert.equal(extractRoomCode(''), '');
});
