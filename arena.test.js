import test from 'node:test';
import assert from 'node:assert/strict';
import { Arena, choices, impact, monsters, RADIUS, waveAt, waves, weapons } from './arena.js';

const idle = { move: { x: 0, z: 0 } };
function emptyArena() {
  const g = new Arena(() => 0.5);
  g.enemies = [];
  return g;
}

test('swept shots hit the closest body, including a target inside the muzzle', () => {
  const start = { x: 0, z: 0 },
    end = { x: 0, z: 10 };
  assert.equal(impact(start, end, { x: 0, z: 5 }, 1), 0.4);
  assert.equal(impact(start, end, start, 1), 0);
  assert.equal(impact(start, end, { x: 0, z: -5 }, 1), Infinity);
  const g = emptyArena();
  const far = g.spawn('zombie', { x: 0, z: 4 });
  const near = g.spawn('zombie', { x: 0, z: 2 });
  g.aim = 0;
  g.shoot();
  g.updateShots(0.2);
  assert.equal(near.hp, monsters.zombie.hp - weapons[0].damage);
  assert.equal(far.hp, monsters.zombie.hp);
});

test('scatter consumes one charge per fan and falls back to infinite pistol', () => {
  const g = emptyArena();
  g.owned.fill(true);
  g.refill(1);
  g.ammo[2] = 1;
  g.equip(2);
  g.shoot();
  assert.equal(new Set(g.shots.map(b => b.angle)).size, 7);
  assert.equal(g.ammo[2], 0);
  assert.equal(g.weapon, 0);
  g.cycle(1);
  g.cycle(1);
  assert.equal(g.weapon, 3);
  g.refill(1);
  assert.deepEqual(
    g.ammo,
    weapons.map(w => w.ammo),
  );
});

test('Arc chains once per target and Nova has a limited blast radius', () => {
  for (const weapon of [3, 4]) {
    const g = emptyArena();
    const group = [0, 2, 4, 6, 8].map(x => g.spawn('brute', { x, z: 2 }));
    g.aim = 0;
    g.ammo[weapon] = 1;
    g.equip(weapon);
    g.shoot();
    g.updateShots(0.2);
    assert.deepEqual(
      group.map(e => monsters.brute.hp - e.hp).map(Math.round),
      weapon === 3 ? [24, 19, 19, 19, 0] : [62, 62, 0, 0, 0],
    );
  }
});

test('a split keeps the wave open until every mini is gone', () => {
  const g = emptyArena();
  g.spawned = waves[0].pack.length;
  g.remaining = 4;
  g.spawn('zombie', { x: 3, z: 0 }).hp = 0;
  g.tick(0.01, idle);
  assert.equal(g.phase, 'play');
  assert.equal(g.remaining, 3);
  assert.deepEqual(
    g.enemies.map(e => e.kind),
    ['mini', 'mini', 'mini'],
  );
  g.enemies.forEach(e => (e.hp = 0));
  g.tick(0.01, idle);
  assert.equal(g.phase, 'upgrade');
  assert.equal(g.remaining, 0);
  const t = g.time;
  g.tick(0.01, idle);
  assert.equal(g.time, t);
  g.choose(5);
  assert.equal(g.wave, 0);
  g.choose(0);
  assert.equal(g.wave, 1);
  assert.equal(g.power, 1.25);
  assert.equal(g.shots.length, 0);
});

test('dash shocks once, protects the player and travels equally at different frame rates', () => {
  for (const hz of [30, 60, 144]) {
    const g = emptyArena();
    const target = g.spawn('brute', { x: 0, z: 1 });
    g.hurt = 0;
    g.aim = 0;
    for (let i = 0; i < Math.ceil(0.25 * hz); i++) g.tick(1 / hz, { ...idle, dash: true });
    assert.equal(g.hp, 100);
    assert.equal(target.hp, monsters.brute.hp - 20);
    assert.ok(Math.abs(g.player.z - 3.78) < 1e-8);
    assert.ok(g.cooldown > 2);
  }
});

test('brutes lock their charge direction and spitters release dodgeable shots', () => {
  const g = emptyArena();
  for (const kind of ['brute', 'spitter']) {
    const e = g.spawn(kind, { x: 0, z: -5 });
    e.attack = 0;
    g.advanceEnemy(e, 0.01);
    assert.ok(e.wind > 0);
    g.player.x = 2;
    for (let i = 0; i < 85; i++) g.advanceEnemy(e, 0.01);
    if (kind === 'brute') {
      assert.ok(e.rush > 0);
      assert.equal(e.x, 0);
    } else {
      assert.ok(g.shots[0].hostile);
      assert.equal(g.shots[0].angle, 0);
    }
    g.player.x = 0;
  }
});

test('healing is capped, ammunition is replenished and death stops play', () => {
  const g = emptyArena();
  g.hp = 90;
  g.ammo[1] = 0;
  g.drops = [
    { x: 0, z: 0, heal: true },
    { x: 0, z: 0, heal: false, weapon: 1 },
  ];
  g.tick(0.01, idle);
  assert.equal(g.hp, 100);
  assert.ok(g.ammo[1] > 0);
  assert.equal(g.drops.length, 0);
  g.hurt = 0;
  g.takeHit(100);
  g.tick(0.01, idle);
  assert.equal(g.phase, 'lost');
});

test('the run starts with only the pistol and a weapon crate gives a full weapon', () => {
  const g = emptyArena();
  assert.deepEqual(g.ammo.slice(1), [0, 0, 0, 0]);
  g.refill(1);
  assert.deepEqual(g.ammo.slice(1), [0, 0, 0, 0]);
  g.drops.push({ x: 0, z: 0, heal: false, weapon: 2 });
  g.tick(0.01, idle);
  assert.equal(g.ammo[2], weapons[2].ammo);
  assert.equal(g.weapon, 2);
  g.ammo[2] = 0;
  g.refill(1);
  assert.equal(g.ammo[2], weapons[2].ammo);
});

test('waves never end: a king every fifth wave and tougher monsters', () => {
  assert.equal(waveAt(4), waves[4]);
  for (let i = 5; i < 40; i++) {
    const w = waveAt(i);
    assert.ok(w.pack.length > 0 && w.batch > 0);
    assert.equal(w.pack.includes('k'), i % 5 === 4);
  }
  const g = emptyArena();
  g.wave = 9;
  assert.ok(g.spawn('zombie', { x: 3, z: 0 }).hp > monsters.zombie.hp);
});

test('a seeded run can clear the first five waves, including the king, inside the arena', () => {
  let seed = 1;
  const g = new Arena(() => (seed = (seed * 16807) % 2147483647) / 2147483647);
  let sawBoss = false;
  for (let i = 0; i < 180 * 60 && g.wave < 5 && g.phase !== 'lost'; i++) {
    if (g.phase === 'upgrade') g.choose(choices[g.wave % choices.length][0]);
    const a = g.time * 0.85;
    g.tick(1 / 60, { move: { x: Math.cos(a), z: Math.sin(a) }, auto: true, dash: true });
    g.events.length = 0;
    sawBoss ||= g.enemies.some(e => e.kind === 'king');
    assert.ok(Math.hypot(g.player.x, g.player.z) <= RADIUS + 1e-8);
  }
  assert.ok(sawBoss);
  assert.equal(g.wave, 5);
  assert.ok(g.score > 0);
});
