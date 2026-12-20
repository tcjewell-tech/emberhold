import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  EXTRA_HERO_IDS, EXTRA_HEROES, HERO_ASPECTS, aspectOf, applyAspectToHeroDef,
  describeAspect, heroBuildSummary, EXTRA_STRUCTS, ADJACENCY_SYNERGIES,
  computeAdjacencies, describeAdjacency, structureProfile, mortarCanReach,
  mortarPathPoint, jumpPadDestination, EXTRA_ENEMIES, EXTRA_BOSSES,
  enemyBehaviorProfile, bossPhaseConfig, EXTRA_ECLIPSES, eclipseRuleSummary,
  EXTRA_RELICS, EXTRA_SYNERGIES, computeSynergyEffects, describeRelic,
  EXTRA_SHRINES, evaluateMerchantOffer, CONVOY_DEF, convoyWindow,
  convoyRouteLength, convoyPathPoint, convoyPosition, EXTRA_PINGS,
  contentManifest, validateContentTables,
} from '../public/content.js';
import {
  HEROES, STRUCTS, RELICS, ENEMIES, CELL, inArena, createGame, addStruct, snapshot,
} from '../public/sim.js';

const heroes = { ...HEROES, ...EXTRA_HEROES };
const structs = { ...STRUCTS, ...EXTRA_STRUCTS };
const relics = { ...RELICS, ...EXTRA_RELICS };
const json = value => JSON.parse(JSON.stringify(value));
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, a + ' vs ' + b);

function piece(id, type, cx, cy, changes) {
  return {
    id, type, cx, cy, team: 0, hp: structs[type].hp, wait: 0,
    x: (cx + 0.5) * CELL, y: (cy + 0.5) * CELL, ...changes,
  };
}

test('content loads independently and the definitions round-trip as plain JSON', () => {
  const source = readFileSync(new URL('../public/content.js', import.meta.url), 'utf8')
    .replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, '');
  assert.doesNotMatch(source, /\b(?:import|window|document|setTimeout|setInterval|requestAnimationFrame)\b/);
  assert.doesNotMatch(source, /Math\.random|Date\.now|performance\.now/);
  const data = [
    EXTRA_HEROES, HERO_ASPECTS, EXTRA_STRUCTS, ADJACENCY_SYNERGIES, EXTRA_ENEMIES,
    EXTRA_BOSSES, EXTRA_ECLIPSES, EXTRA_RELICS, EXTRA_SYNERGIES, EXTRA_SHRINES, CONVOY_DEF,
  ];
  assert.deepEqual(json(data), data);
  assert.deepEqual(validateContentTables(), []);
});

test('manifest contains exactly the expansion IDs and a fresh copy of each list', () => {
  const manifest = contentManifest();
  assert.deepEqual(manifest.heroes, ['cinder', 'prism', 'bramble']);
  assert.deepEqual(manifest.heroes, EXTRA_HERO_IDS);
  assert.deepEqual(Object.keys(EXTRA_HEROES), EXTRA_HERO_IDS);
  assert.deepEqual(manifest.structs, ['mortar', 'relay', 'jumppad']);
  assert.deepEqual(manifest.adjacency, ['shatter_rounds', 'reinforced_plating', 'overcharged_relay', 'ember_conduit']);
  assert.deepEqual(manifest.enemies, ['sapper', 'hexer', 'burrower', 'leech']);
  assert.deepEqual(manifest.bosses, ['leviathan', 'void_weaver']);
  assert.deepEqual(manifest.eclipses, ['solar_flare', 'phantom_fog', 'twin_moon']);
  assert.deepEqual(manifest.relics, [
    'cryo_core', 'ember_heart', 'ricochet', 'aegis_weave', 'bounty_hunter', 'adrenaline',
    'siege_breaker', 'phase_cloak', 'tesla_pylon', 'scrap_magnet', 'berserker', 'chrono_shard',
  ]);
  assert.deepEqual(manifest.synergies, [
    'shatter_storm', 'phoenix_protocol', 'chain_lightning', 'iron_fortress', 'greed_engine', 'time_warp',
  ]);
  assert.deepEqual(manifest.shrines, ['merchant_anvil']);
  assert.deepEqual(manifest.offers, EXTRA_SHRINES.merchant_anvil.offers.map(row => row.id));
  assert.deepEqual(manifest.escorts, CONVOY_DEF.escorts.map(row => row.type));
  assert.deepEqual(manifest.pings, ['build', 'heal', 'boss']);
  assert.deepEqual(manifest.pings, EXTRA_PINGS);
  const before = json(manifest);
  manifest.heroes.reverse();
  manifest.aspects.dart.pop();
  manifest.pings.push('junk');
  assert.deepEqual(contentManifest(), before);
});

test('all hero definitions expose the classic weapon and ability fields', () => {
  const kits = {
    cinder: ['Cinder', 'Pyromancer', 'Flamethrower', 'Flame Wall', 'Supernova'],
    prism: ['Prism', 'Marksman', 'Railgun', 'Decoy Blink', 'Orbital Beam'],
    bramble: ['Bramble', 'Controller', 'Chakram', 'Snare Mine', 'Thorn Dome'],
  };
  for (const [kind, def] of Object.entries(EXTRA_HEROES)) {
    const { name, role, gun, q, r } = def;
    assert.deepEqual([name, role, gun.name, q.name, r.name], kits[kind]);
    assert.ok(def.hp > 0 && def.speed > 0 && def.passive && q.cd > 0 && q.text && r.text);
    assert.ok(gun.dmg > 0 && gun.rate > 0 && gun.speed > 0 && gun.range > 0);
    assert.ok(Number.isInteger(gun.pellets) && gun.pellets >= 1 && gun.spread >= 0);
  }
  const { cinder, prism, bramble } = EXTRA_HEROES;
  assert.ok(cinder.gun.cone > 0 && cinder.gun.burn.dps > 0 && cinder.r.splashR > 0);
  assert.ok(prism.gun.pierce > 0 && prism.q.ttl > 0 && prism.r.width > 0);
  assert.ok(bramble.gun.bounces > 0 && bramble.q.root > 0 && bramble.q.shred > 0 && bramble.r.reflect > 0);
});

test('all eight standard aspects leave their hero definition exactly unchanged', () => {
  assert.deepEqual(Object.keys(HERO_ASPECTS), ['anvil', 'dart', 'patch', 'cog', 'forge', ...EXTRA_HERO_IDS]);
  for (const [kind, pair] of Object.entries(HERO_ASPECTS)) {
    const base = heroes[kind];
    assert.equal(pair.length, 2);
    for (const aspect of [0, undefined, null, -1, 2, true, '1']) {
      const h = { kind, aspect };
      assert.equal(aspectOf(h), pair[0]);
      assert.deepEqual(applyAspectToHeroDef(h, base), base);
      assert.deepEqual(describeAspect(h, base).changes, []);
    }
    assert.equal(aspectOf({ kind, aspect: 1 }), pair[1]);
  }
  assert.equal(aspectOf({ kind: 'unknown' }), null);
  assert.equal(aspectOf(null), null);
  assert.equal(describeAspect({ kind: 'constructor' }), null);
  assert.equal(applyAspectToHeroDef({ kind: 'anvil' }), null);
});

test('alternate aspect previews match actual numeric changes and never compound', () => {
  for (const kind of Object.keys(HERO_ASPECTS)) {
    const base = heroes[kind], before = json(base);
    const h = { kind, aspect: 1 };
    const def = applyAspectToHeroDef(h, base);
    const preview = describeAspect(h, base);
    assert.notDeepEqual(def, base);
    assert.ok(preview.changes.length);
    for (const change of preview.changes) {
      const { part, key, mult, before, after } = change;
      assert.equal(before, (part === 'stat' ? base : base[part])[key]);
      assert.equal(after, (part === 'stat' ? def : def[part])[key]);
      close(after, before * mult);
      assert.ok(after > 0);
    }
    assert.deepEqual(applyAspectToHeroDef(h, base), def);
    assert.deepEqual(base, before);
  }
});

test('every adjacency recipe works both ways on all eight neighboring cells', () => {
  for (const [kind, rule] of Object.entries(ADJACENCY_SYNERGIES)) {
    for (const [source, target] of rule.pairs) {
      assert.ok(structs[source] && structs[target]);
      for (const [type, partner] of [[source, target], [target, source]]) {
        const options = describeAdjacency(type);
        assert.ok(options.some(o => o.kind === kind && o.partner === partner && o.recipient === target));
      }
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
        if (!dx && !dy) continue;
        const a = piece(10, source, 5, 5), b = piece(3, target, 5 + dx, 5 + dy);
        const graph = computeAdjacencies([a, b]);
        assert.deepEqual(graph, computeAdjacencies([b, a]));
        assert.equal(graph.links.length, 1);
        const link = graph.links[0];
        assert.equal(link.kind, kind);
        assert.equal(link.diagonal, !!(dx && dy));
        assert.equal(link.recipient, b.id);
        assert.equal(link.a, dy < 0 || (!dy && dx < 0) ? b.id : a.id);
        assert.deepEqual(graph.byId[a.id].neighbors, [b.id]);
        assert.deepEqual(graph.byId[b.id].neighbors, [a.id]);
        assert.deepEqual(graph.byId[a.id].effects, {});
        assert.deepEqual(graph.byId[b.id].effects, rule.effect);
        assert.equal(graph.countsByTeam[0][kind], 1);
      }
    }
  }
  assert.deepEqual(describeAdjacency('spikes'), []);
});

test('adjacency excludes rivals, dead pieces, overlapping cells and unfinished builds', () => {
  assert.deepEqual(computeAdjacencies([]), { byId: {}, links: [], countsByTeam: {} });
  const a = piece(1, 'frost', 5, 5), b = piece(2, 'turret', 6, 5);
  for (const changes of [
    { team: 1 }, { hp: 0 }, { hp: -1 }, { wait: 0.001 }, { dead: true }, { cx: 5 },
    { cx: 7 }, { cy: 7 }, { type: 'spikes' }, { cx: 5.5 }, { id: 1 },
  ]) {
    assert.equal(computeAdjacencies([a, { ...b, ...changes }]).links.length, 0);
  }
  const graph = computeAdjacencies([a, { ...b, wait: 1 }]);
  assert.equal(graph.byId[2], undefined);
  assert.deepEqual(graph.byId[1].synergies, []);
  delete b.wait;
  assert.equal(computeAdjacencies([a, b]).links.length, 1);
});

test('adjacency order is geometric, with separate team counts and nonstacking effects', () => {
  const pieces = [
    piece(5, 'mortar', 4, 4), piece(9, 'relay', 3, 4), piece(1, 'relay', 5, 5),
    piece(8, 'frost', 5, 3), piece(7, 'relay', 4, 3),
    piece(3, 'wall', 4, 5, { team: 2 }), piece(4, 'shield', 3, 5, { team: 2 }),
  ];
  const before = json(pieces);
  const graph = computeAdjacencies(pieces);
  assert.deepEqual(pieces, before);
  assert.deepEqual(graph.byId[5].neighbors, [7, 8, 9, 1]);
  assert.deepEqual(graph.byId[5].counts, { overcharged_relay: 3, ember_conduit: 1 });
  assert.deepEqual(graph.byId[5].synergies, ['overcharged_relay', 'ember_conduit']);
  assert.deepEqual(graph.byId[5].effects, { range: 1.15, output: 1.15 });
  assert.deepEqual(graph.countsByTeam, {
    0: { overcharged_relay: 3, ember_conduit: 1 }, 2: { reinforced_plating: 1 },
  });
  for (let i = 0; i < pieces.length; i++) {
    const rotated = [...pieces.slice(i), ...pieces.slice(0, i)];
    assert.equal(JSON.stringify(computeAdjacencies(rotated)), JSON.stringify(graph));
  }
  assert.deepEqual(json(graph), graph);
});

test('live sim pieces match snapshots and construction finishes without changing s.sv', () => {
  const game = createGame(15);
  const pylon = addStruct(game, 'frost', 0, 40, 40);
  const turret = addStruct(game, 'turret', 0, 41, 40);
  const sv = game.sv;
  assert.equal(computeAdjacencies(game.structs).byId[pylon.id], undefined);
  pylon.wait = 0;
  assert.equal(game.sv, sv);
  const graph = computeAdjacencies(game.structs);
  assert.deepEqual(graph, computeAdjacencies(JSON.parse(snapshot(game)).structs));
  assert.equal(structureProfile(turret, graph, structs).chilledDmg, 1.25);
});

test('structure definitions and linked profiles respect tier and construction state', () => {
  for (const [type, row] of Object.entries(EXTRA_STRUCTS)) {
    assert.ok(row.cost > 0 && row.hp > 0 && row.buildTime > 0);
    assert.equal(row.blocks, type !== 'jumppad');
  }
  const relay = piece(1, 'relay', 2, 3);
  const shield = piece(2, 'shield', 1, 3);
  const wall = piece(3, 'wall', 1, 4);
  const turret = piece(4, 'turret', 3, 4, { tier: 3 });
  const graph = computeAdjacencies([relay, shield, wall, turret]);
  close(structureProfile(relay, graph).scrapPerSec, EXTRA_STRUCTS.relay.scrapPerSec * 1.15);
  close(structureProfile(turret, graph, structs).range, (STRUCTS.turret.range + 40) * 1.15);
  assert.equal(structureProfile(wall, graph, structs).taken, 0.8);
  assert.equal(structureProfile({ ...wall, wait: 1 }, graph, structs).taken, 1);
  assert.equal(structureProfile({ type: 'ghost' }), null);
});

test('mortar aim respects both inclusive range boundaries and the relay bonus', () => {
  const mortar = piece(1, 'mortar', 5, 5);
  const graph = computeAdjacencies([mortar, piece(2, 'relay', 6, 6), piece(3, 'frost', 4, 4)]);
  const { minRange, range, rate, burn } = EXTRA_STRUCTS.mortar;
  const target = d => ({ x: mortar.x, y: mortar.y + d });
  assert.equal(mortarCanReach(mortar, target(minRange - 1)), false);
  assert.equal(mortarCanReach(mortar, target(minRange)), true);
  assert.equal(mortarCanReach(mortar, target(range)), true);
  assert.equal(mortarCanReach(mortar, target(range + 1)), false);
  assert.equal(mortarCanReach(mortar, target(range + 1), graph), true);
  assert.equal(mortarCanReach({ ...mortar, wait: 0.1 }, target(range), graph), false);
  assert.equal(structureProfile(mortar, graph).burn, null);
  assert.equal(structureProfile({ ...mortar, tier: 2 }, graph).burn, null);
  assert.deepEqual(structureProfile({ ...mortar, tier: 3 }, graph).burn, burn);
  close(structureProfile(mortar, graph).rate, rate * 1.15);
});

test('mortar arc peaks at half flight and lands at its initial aim point', () => {
  const a = { x: 8, y: 6 }, b = { x: 28, y: 60 };
  const { flightTime, height } = EXTRA_STRUCTS.mortar.arc;
  assert.deepEqual(mortarPathPoint(a, b, -1), { ...a, height: 0, landed: false });
  assert.deepEqual(mortarPathPoint(a, b, flightTime / 2), { x: 18, y: 33, height, landed: false });
  assert.deepEqual(mortarPathPoint(a, b, flightTime + 10), { ...b, height: 0, landed: true });
});

test('a ready jump pad launches a living ally in the placed direction', () => {
  const pad = piece(3, 'jumppad', 6, 6, { aim: Math.PI / 2 });
  const { triggerR, launchDist } = EXTRA_STRUCTS.jumppad;
  const h = { x: pad.x + triggerR, y: pad.y, alive: true, team: 0 };
  const dest = jumpPadDestination(pad, h);
  close(dest.x, h.x);
  close(dest.y, h.y + launchDist);
  for (const changes of [{ team: 2 }, { alive: false }, { out: true }, { x: h.x + 1 }]) {
    assert.equal(jumpPadDestination(pad, { ...h, ...changes }), null);
  }
  for (const changes of [{ cd: 1 }, { wait: 1 }, { hp: 0 }, { type: 'relay' }]) {
    assert.equal(jumpPadDestination({ ...pad, ...changes }, h), null);
  }
});

test('enemy profiles point to real mechanics and use the same units as classic enemies', () => {
  for (const [id, row] of Object.entries({ ...EXTRA_ENEMIES, ...EXTRA_BOSSES })) {
    const profile = enemyBehaviorProfile(id);
    for (const key of ['hp', 'speed', 'dmg', 'rate', 'r', 'bounty']) assert.ok(row[key] > 0);
    assert.equal(profile.name, row.name);
    assert.equal(profile.boss, Object.hasOwn(EXTRA_BOSSES, id));
    assert.ok(row[profile.mechanic] && profile.reach > 0 && profile.radius > 0);
  }
  const { sapper, hexer, leech, burrower } = EXTRA_ENEMIES;
  assert.ok(sapper.fuse.suicide && sapper.fuse.structMult > 1);
  assert.ok(hexer.aura.channel > 0 && hexer.aura.shield > 0 && hexer.aura.speed > 1);
  assert.ok(leech.drain.heroShield > 0 && leech.drain.emberShield > 0);
  assert.equal(enemyBehaviorProfile('burrower').warning, burrower.tunnel.crackTime);
  assert.ok(burrower.tunnel.dist > CELL);
  assert.equal(enemyBehaviorProfile('toString'), null);
});

test('Leviathan loses shielding per turret and Void Weaver splits once at half scaled health', () => {
  assert.equal(EXTRA_BOSSES.leviathan.name, 'Iron Leviathan');
  assert.equal(EXTRA_BOSSES.void_weaver.name, 'Void Weaver');
  const armored = bossPhaseConfig('leviathan');
  const damaged = bossPhaseConfig('leviathan', { turretsAlive: 1 });
  const exposed = bossPhaseConfig('leviathan', { turretsAlive: 0 });
  assert.equal(armored.turretsAlive, 2);
  assert.ok(armored.taken > 0 && armored.taken < damaged.taken && damaged.taken < exposed.taken);
  assert.equal(exposed.taken, 1);
  const state = { max: 5000, hp: 2500 };
  const phase = bossPhaseConfig('void_weaver', state);
  assert.equal(phase.spawnMirages, 2);
  assert.equal(phase.mirageHp, 5000 * EXTRA_BOSSES.void_weaver.split.hpMult);
  assert.ok(phase.beam.sweep > 0 && phase.beam.windup > 0);
  assert.equal(bossPhaseConfig('void_weaver', { ...state, hp: 2501 }).spawnMirages, 0);
  assert.equal(bossPhaseConfig('void_weaver', { ...state, splitDone: true }).spawnMirages, 0);
  assert.equal(bossPhaseConfig('void_weaver', { hp: 0 }).phase, 'dead');
  assert.equal(bossPhaseConfig('leech'), null);
});

test('eclipse summaries only activate their own rules during the configured phase', () => {
  const day = eclipseRuleSummary('solar_flare', 'day');
  assert.ok(day.active && day.hazard.every > day.hazard.windup && day.scrapMult > 1);
  const night = eclipseRuleSummary('solar_flare', 'night');
  assert.equal(night.hazard, null);
  assert.equal(night.scrapMult, 1);
  const fog = eclipseRuleSummary('phantom_fog');
  assert.ok(fog.vision < 1 && fog.minimap < 1);
  assert.equal(eclipseRuleSummary('phantom_fog', 'day').vision, 1);
  const twins = eclipseRuleSummary('twin_moon', 'night');
  assert.equal(twins.minibosses, 2);
  assert.ok(twins.bossHp < 1 && twins.bossDmg < 1);
  assert.equal(eclipseRuleSummary('twin_moon', 'day').minibosses, 0);
  assert.equal(eclipseRuleSummary(null), null);
});

test('every synergy has exactly two distinct valid requirements and previews its missing partner', () => {
  assert.equal(Object.keys(relics).length, 24);
  for (const row of Object.values(EXTRA_RELICS)) {
    assert.ok(row.name && row.text && row.tag && [1, 2, 3].includes(row.tier));
    assert.ok(Object.keys(row.stats).length);
  }
  for (const [id, duo] of Object.entries(EXTRA_SYNERGIES)) {
    const [a, b] = duo.req;
    assert.equal(duo.req.length, 2);
    assert.ok(a !== b && relics[a] && relics[b]);
    assert.deepEqual(computeSynergyEffects([a, a]), { active: [], effects: {} });
    assert.deepEqual(computeSynergyEffects([b, a, b]), { active: [id], effects: duo.effect });
    const preview = describeRelic(b, [a], relics).duos.find(row => row.kind === id);
    assert.equal(preview.partner, a);
    assert.equal(preview.completes, true);
    assert.equal(preview.active, false);
    assert.ok(describeRelic(a, [a, b], relics).duos.some(row => row.kind === id && row.active));
  }
  const all = Object.keys(relics);
  const result = computeSynergyEffects({ relics: all });
  assert.deepEqual(result.active, Object.keys(EXTRA_SYNERGIES));
  assert.deepEqual(result, computeSynergyEffects([...all].reverse()));
  assert.equal(result.effects.qReset, true);
  assert.equal(describeRelic('__proto__'), null);
});

test('hero summaries separate base volley damage from conditional and empowered stats', () => {
  const h = {
    kind: 'prism', aspect: 1, relics: ['chrono_shard', 'overcharge', 'cryo_core'],
    empowered: ['chrono_shard', 'berserker'],
  };
  const before = json(h);
  const summary = heroBuildSummary(h);
  assert.deepEqual(summary.synergies, ['time_warp']);
  assert.equal(summary.effects.qReset, true);
  assert.equal(summary.stats.killQCut, 0.5);
  assert.equal(summary.stats.chillTime, 0.6);
  assert.equal(describeRelic('berserker', h).empowered, false);
  assert.equal(EXTRA_RELICS.chrono_shard.stats.killQCut, 0.4);
  const def = applyAspectToHeroDef(h);
  close(summary.dps, def.gun.dmg * def.gun.rate);
  assert.equal(summary.qCooldown, def.q.cd);
  assert.deepEqual(h, before);
  assert.equal(heroBuildSummary({ kind: 'anvil' }, HEROES.anvil).volley, 66);
  assert.equal(heroBuildSummary({ kind: 'ghost' }), null);
});

const merchant = EXTRA_SHRINES.merchant_anvil;
const team = { alive: true, scrap: 100, ember: { hp: 1400, max: 1500 } };
const hero = { alive: true, relics: ['pierce', 'tesla_pylon'], empowered: ['pierce'] };

test('merchant quotes are pure and enforce each exact team price', () => {
  assert.equal(merchant.name, "Merchant's Anvil");
  const before = json([team, hero]);
  for (const { id } of merchant.offers) {
    const cost = merchant.costs[id];
    const low = evaluateMerchantOffer(id, { ...team, scrap: cost - 1 }, hero);
    assert.deepEqual(low, { id, cost, ok: false, reason: 'scrap', shortfall: 1 });
    const exact = evaluateMerchantOffer(id, { ...team, scrap: cost }, hero);
    assert.ok(exact.ok && exact.remaining === 0 && exact.shortfall === 0);
    assert.equal(evaluateMerchantOffer(id, team, hero).remaining, team.scrap - cost);
  }
  assert.deepEqual([team, hero], before);
  assert.equal(evaluateMerchantOffer('constructor', team, hero).reason, 'unknown');
  assert.equal(evaluateMerchantOffer('repair', { ...team, alive: false }, hero).reason, 'eliminated');
  assert.equal(evaluateMerchantOffer('draft', team, { ...hero, out: true }).reason, 'unavailable');
});

test('merchant limits healing, filters empowered targets and checks draft capacity', () => {
  const quote = (id, changes) => evaluateMerchantOffer(id, team, { ...hero, ...changes });
  const repair = hp => evaluateMerchantOffer('repair', { ...team, ember: { hp, max: 1500 } }, hero);
  assert.equal(repair(0).reason, 'eliminated');
  assert.equal(repair(1).reward.heal, 200);
  assert.equal(repair(1499).reward.heal, 1);
  assert.equal(repair(1500).reason, 'full');
  assert.deepEqual(quote('empower').reward.targets, ['tesla_pylon']);
  assert.equal(quote('empower', { empowered: hero.relics }).reason, 'no_target');
  assert.equal(quote('empower', { relics: [] }).reason, 'no_target');
  assert.equal(quote('draft', { relics: Object.keys(relics).slice(0, 8) }).reason, 'cap');
  assert.equal(quote('draft', { draft: {}, pendingDrafts: 4 }).reason, 'queue_full');
  assert.equal(quote('draft', { draft: {}, pendingDrafts: 3 }).reward.draftCap, 8);
});

test('convoy uses known escorts and a finite in-arena route it can finish before expiry', () => {
  const { escorts, route, ttl, speed, relicChest, scrapReward } = CONVOY_DEF;
  for (const { type, count } of escorts) assert.ok(ENEMIES[type] && Number.isInteger(count) && count > 0);
  assert.ok(relicChest && scrapReward > 0);
  for (const p of route) assert.ok(inArena(p.x, p.y, CELL));
  const length = convoyRouteLength();
  assert.ok(length > 0 && length < speed * ttl);
  assert.equal(convoyPosition(-1), null);
  assert.equal(convoyPosition(ttl), null);
  assert.equal(convoyPosition(ttl - 0.01).arrived, true);
  const first = convoyPosition(0), second = convoyPosition(1);
  close(Math.hypot(first.x - second.x, first.y - second.y), speed);
  close(second.progress, speed / length);
  assert.deepEqual(convoyPosition(12.3), convoyPosition(12.3, json(CONVOY_DEF)));
});

test('convoy schedule distinguishes waiting, active, expired and unscheduled days', () => {
  const { minWave, waveMod, spawnDelay, ttl } = CONVOY_DEF;
  assert.equal(convoyWindow(0, 0), null);
  assert.equal(convoyWindow(minWave + 1, spawnDelay), null);
  assert.equal(convoyWindow(minWave, 0).untilSpawn, spawnDelay);
  assert.equal(convoyWindow(minWave, spawnDelay - 0.01).active, false);
  assert.deepEqual(convoyWindow(minWave, spawnDelay), { active: true, age: 0, remaining: ttl, untilSpawn: 0 });
  assert.equal(convoyWindow(minWave + waveMod, spawnDelay + ttl - 1).remaining, 1);
  assert.equal(convoyWindow(minWave, spawnDelay + ttl).active, false);
});

test('convoy samples by distance across unequal segments, bends and repeated waypoints', () => {
  const route = [{ x: 0, y: 0 }, { x: 3, y: 0 }, { x: 3, y: 0 }, { x: 3, y: 7 }];
  assert.equal(convoyRouteLength(route), 10);
  assert.deepEqual(convoyPathPoint(-1, route), { x: 0, y: 0, angle: 0, segment: 0 });
  assert.deepEqual(convoyPathPoint(0.3, route), { x: 3, y: 0, angle: Math.PI / 2, segment: 2 });
  assert.deepEqual(convoyPathPoint(0.5, route), { x: 3, y: 2, angle: Math.PI / 2, segment: 2 });
  assert.deepEqual(convoyPathPoint(2, route), { x: 3, y: 7, angle: Math.PI / 2, segment: 2 });
  assert.deepEqual(convoyPathPoint(0.9, route.slice(1, 3)), { x: 3, y: 0, angle: 0, segment: 0 });
  assert.equal(convoyPathPoint(0.5, []), null);
  assert.equal(convoyPathPoint(NaN), null);
});

test('validation identifies broken references, modifiers, prices and routes without mutating tables', () => {
  function invalid(table, value, change, path) {
    const copy = json(value);
    change(copy);
    const errors = validateContentTables({ [table]: copy });
    assert.ok(errors.some(message => message.includes(path)), JSON.stringify(errors));
  }
  invalid('heroes', EXTRA_HEROES, t => t.prism.gun.rate = 0, 'heroes.prism.gun.rate');
  invalid('aspects', HERO_ASPECTS, t => t.dart[0].statMod.hp = 2, 'aspects.dart.0');
  invalid('aspects', HERO_ASPECTS, t => t.prism[1].qMod.typo = 1.2, 'unknown stat');
  invalid('structs', EXTRA_STRUCTS, t => t.mortar.minRange = 999, 'empty firing area');
  invalid('adjacency', ADJACENCY_SYNERGIES, t => t.ember_conduit.pairs.push(['wall', 'shield']), 'duplicate pair');
  invalid('synergies', EXTRA_SYNERGIES, t => t.time_warp.req[1] = 'typo', 'synergies.time_warp');
  invalid('synergies', EXTRA_SYNERGIES, t => t.time_warp.req.fill('pierce'), 'synergies.time_warp');
  invalid('relics', EXTRA_RELICS, t => t.ricochet.stats.chillTime = 2, 'duplicate modifier');
  invalid('bosses', EXTRA_BOSSES, t => t.leviathan.turrets.shieldPerTurret = 1, 'invulnerable');
  invalid('eclipses', EXTRA_ECLIPSES, t => t.twin_moon.phase = 'dusk', 'invalid phase');
  invalid('shrines', EXTRA_SHRINES, t => delete t.merchant_anvil.costs.repair, 'invalid price');
  invalid('convoy', CONVOY_DEF, t => t.route[0].x = Infinity, 'convoy.route');
  invalid('convoy', CONVOY_DEF, t => t.ttl = 1, 'invalid travel distance');
  invalid('convoy', CONVOY_DEF, t => t.escorts[0].type = 'ghost', 'unknown type');
  invalid('pings', EXTRA_PINGS, t => t.push('boss'), 'duplicate id');
  assert.deepEqual(validateContentTables(), []);
});
