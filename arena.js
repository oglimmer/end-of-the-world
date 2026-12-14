import { moveTowardsVelocity, turnTowards } from './movement.js';

export const RADIUS = 18;
export const weapons = [
  { id: 'pistol', name: 'Pistol', ammo: Infinity, damage: 9, rate: 5, color: 0xffdd66 },
  { id: 'mg3', name: 'MG3', ammo: 90, damage: 6, rate: 17, color: 0xff9743 },
  { id: 'scatter', name: 'Scatter', ammo: 15, damage: 10, rate: 1.8, color: 0xff7722 },
  { id: 'arc', name: 'Arc', ammo: 20, damage: 24, rate: 3, color: 0x54faff },
  { id: 'nova', name: 'Nova', ammo: 9, damage: 62, rate: 1.2, color: 0xff4caa },
];

export const monsters = {
  zombie: { hp: 32, speed: 2.45, radius: 0.55, damage: 10, points: 100 },
  mini: { hp: 9, speed: 3.2, radius: 0.34, damage: 6, points: 25 },
  skitter: { hp: 21, speed: 4.9, radius: 0.46, damage: 9, points: 75 },
  spitter: { hp: 36, speed: 3.1, radius: 0.54, damage: 11, points: 150 },
  brute: { hp: 115, speed: 2.1, radius: 0.91, damage: 17, points: 250 },
  king: { hp: 1060, speed: 2.6, radius: 1.3, damage: 21, points: 2000 },
};

export const waves = [
  { name: 'First bite', pack: 'zsszsszszs', interval: 2.45, batch: 2 },
  { name: 'Spit storm', pack: 'fszszffsszfszssfzz', interval: 2.4, batch: 3 },
  { name: 'Stampede', pack: 'bszfszbssffszsbzszbfsz', interval: 2.45, batch: 3 },
  { name: 'Overrun', pack: 'sbzfssbfzzssbffbszsfszbzsbfsszfs', interval: 2.5, batch: 4 },
  { name: 'The Rot King', pack: 'kssfzbsfszbsffssb', interval: 2.8, batch: 2 },
];
// Waves past the scripted five are endless: bigger packs, tougher monsters, a king every 5th wave.
export function waveAt(i) {
  if (i < waves.length) return waves[i];
  const base = waves[3].pack,
    n = Math.min(60, 16 + 3 * i);
  const pack = Array.from({ length: n }, (_, k) => base[(k * 7 + i) % base.length]).join('');
  return i % 5 === 4
    ? { name: 'The Rot King returns', pack: 'k' + pack.slice(0, n / 2), interval: 2.6, batch: 3 }
    : { name: 'Endless ' + (i + 1), pack, interval: 2.4, batch: Math.min(6, 4 + Math.floor((i - 5) / 5)) };
}
export const toughness = i => 1 + 0.15 * Math.max(0, i - waves.length + 1);
const types = { z: 'zombie', s: 'skitter', f: 'spitter', b: 'brute', k: 'king' };

export const perks = [
  {
    name: 'Hot rounds',
    description: '+25% damage for every weapon',
    apply(g) {
      g.power += 0.25;
    },
  },
  {
    name: 'Thick skin',
    description: '+30 max health and heal 50 HP',
    apply(g) {
      g.maxHP += 30;
      g.heal(50);
    },
  },
  {
    name: 'Aftershock',
    description: 'Dash hits for 35 more damage and recharges faster',
    apply(g) {
      g.shock += 35;
      g.recharge *= 0.8;
    },
  },
  {
    name: 'Rapid fire',
    description: '+25% firing speed for every weapon',
    apply(g) {
      g.rate += 0.25;
    },
  },
  {
    name: 'Scavenger',
    description: 'Refill all weapons and heal 40 HP',
    apply(g) {
      g.refill(1);
      g.heal(40);
    },
  },
  {
    name: 'Frostbite',
    description: 'Hits slow enemies for 1.5 seconds',
    apply(g) {
      g.frost = true;
    },
  },
];
export const choices = [
  [0, 1, 2],
  [3, 4, 5],
  [2, 0, 4],
  [1, 3, 0],
];

// Props with collision. Leave open lanes through the centre.
export const cover = [
  ['crates', -5, 2, 0.73],
  ['fire_barrel', 2, -5, 0.43],
  ['tire_stack', 4, 4, 0.54],
  ['barricade', -2, -7, 0.76],
  ['car', -9, -3, 1.18],
  ['crates', -3, 9, 0.72],
  ['fire_barrel', 7, -6, 0.43],
  ['tire_stack', -8, 6, 0.58],
  ['car', 9, 1, 1.14],
];

export const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const point = (x = 0, z = 0) => ({ x, z });
const offset = (p, angle, d) => point(p.x + Math.sin(angle) * d, p.z + Math.cos(angle) * d);
const bearing = (a, b) => Math.atan2(b.x - a.x, b.z - a.z);
const origin = point();
function pushOut(p, x, z, min) {
  const d = Math.hypot(p.x - x, p.z - z);
  if (d >= min) return;
  if (!d) {
    p.x += min;
    return;
  }
  p.x = x + ((p.x - x) * min) / d;
  p.z = z + ((p.z - z) * min) / d;
}
function avoidProps(p, r) {
  for (const [, x, z, size] of cover) pushOut(p, x, z, r + size);
}
function bound(p, limit) {
  const d = distance(p, origin);
  if (d > limit) {
    p.x *= limit / d;
    p.z *= limit / d;
  }
}

// Earliest contact along the whole step, including targets at the muzzle.
export function impact(a, b, target, r) {
  const x = target.x - a.x,
    z = target.z - a.z;
  const dx = b.x - a.x,
    dz = b.z - a.z,
    len = dx * dx + dz * dz;
  const c = x * x + z * z - r * r;
  if (c <= 0) return 0;
  const dot = x * dx + z * dz,
    disc = dot * dot - len * c;
  if (dot <= 0 || disc < 0) return Infinity;
  const t = (dot - Math.sqrt(disc)) / len;
  return t <= 1 ? t : Infinity;
}

export class Arena {
  constructor(random = Math.random) {
    this.random = random;
    this.player = point();
    this.velocity = point();
    this.aim = Math.PI / 4;
    this.face = this.aim;
    this.hp = this.maxHP = 100;
    this.power = this.rate = 1;
    this.recharge = 2.5;
    this.shock = 20;
    // Only the pistol at the start. Other weapons drop from monsters.
    this.owned = weapons.map((w, i) => !i);
    this.ammo = weapons.map((w, i) => (i ? 0 : w.ammo));
    this.weapon = 0;
    this.time = this.score = this.kills = this.combo = this.streak = 0;
    this.dash = this.cooldown = this.hurt = this.fire = 0;
    this.wave = -1;
    this.enemies = [];
    this.events = [];
    this.nextWave();
  }
  emit(type, p, extra = {}) {
    this.events.push({ type, x: p.x, z: p.z, ...extra });
  }
  heal(n) {
    this.hp = Math.min(this.maxHP, this.hp + n);
  }
  refill(fraction) {
    weapons.forEach((w, i) => {
      if (this.owned[i]) this.ammo[i] = Math.min(w.ammo, this.ammo[i] + Math.ceil(w.ammo * fraction));
    });
  }
  nextWave() {
    this.wave++;
    this.phase = 'play';
    this.shots = [];
    this.drops = [];
    this.spawned = 0;
    this.remaining = [...waveAt(this.wave).pack].reduce((n, c) => n + (c === 'z' ? 4 : 1), 0);
    this.timer = 1.8;
    this.dash = this.cooldown = this.streak = this.fire = this.combo = 0;
    this.hurt = 0.65;
    this.velocity = point();
    this.spawnNext();
    this.spawnNext();
    this.emit('wave', this.player);
  }
  choose(index) {
    if (this.phase !== 'upgrade' || !choices[this.wave % choices.length].includes(index)) return;
    perks[index].apply(this);
    this.heal(10);
    this.refill(0.3);
    this.nextWave();
  }
  equip(index) {
    if (this.ammo[index] > 0) this.weapon = index;
  }
  cycle(step) {
    let i = this.weapon;
    do {
      i = (i + weapons.length + step) % weapons.length;
    } while (!this.ammo[i]);
    this.equip(i);
  }
  spawnNext() {
    const wave = waveAt(this.wave),
      n = this.spawned++;
    const kind = types[wave.pack[n]];
    const angle = n < 2 ? (n ? -0.55 : Math.PI + 0.65) : this.random() * Math.PI * 2;
    const pos = offset(this.player, angle, n < 2 ? 8 : 10 + this.random() * 3);
    if (distance(pos, origin) > RADIUS + 2) {
      // Reflect spawns into the arena if the survivor hugs the rim.
      Object.assign(pos, offset(this.player, bearing(this.player, origin) + this.random() * 2 - 1, 10));
    }
    avoidProps(pos, 1);
    this.spawn(kind, pos);
  }
  spawn(kind, pos) {
    const maxHp = monsters[kind].hp * toughness(this.wave);
    const e = {
      ...pos,
      ...monsters[kind],
      hp: maxHp,
      maxHp,
      kind,
      face: bearing(pos, this.player),
      velocity: point(),
      attack: 1 + this.random(),
      age: 0,
      flash: 0,
      slow: 0,
      wind: 0,
      rush: 0,
      pattern: 0,
    };
    this.enemies.push(e);
    return e;
  }
  nearest(p, range, exclude = []) {
    let best;
    for (const e of this.enemies) {
      const d = distance(p, e);
      if (e.hp > 0 && d < range && !exclude.includes(e)) {
        best = e;
        range = d;
      }
    }
    return best;
  }
  damage(e, n) {
    e.hp -= n;
    e.flash = 0.08;
    if (this.frost) e.slow = 1.5;
  }
  takeHit(n) {
    if (this.hurt > 0 || this.dash > 0) return;
    this.hp = Math.max(0, this.hp - n);
    this.hurt = 0.65;
    this.combo = 0;
    this.emit('hurt', this.player);
  }
  shoot() {
    const w = weapons[this.weapon];
    this.emit('fire', this.player, { id: w.id, color: w.color });
    const spread = w.id === 'scatter' ? 3 : 0;
    for (let k = -spread; k <= spread; k++) {
      const angle = this.aim + k * 0.105;
      this.shots.push({
        ...this.player,
        angle,
        speed: w.id === 'nova' ? 16 : 32,
        life: spread ? 0.28 : 0.78,
        damage: w.damage * this.power,
        color: w.color,
        id: w.id,
      });
    }
    this.fire += 1 / (w.rate * this.rate);
    if (--this.ammo[this.weapon] === 0) this.weapon = 0;
  }
  resolveShot(b, t) {
    if (b.id === 'nova') {
      this.emit('blast', b, { radius: 3, color: b.color });
      for (const e of this.enemies) if (distance(b, e) < 3 + e.radius) this.damage(e, b.damage);
    } else if (t) {
      this.damage(t, b.damage);
      this.emit('hit', b, { color: b.color });
      if (b.id === 'arc') {
        const chain = [t];
        while (chain.length < 4) {
          const next = this.nearest(t, 4.5, chain);
          if (!next) break;
          this.emit('arc', t, { end: { ...next }, color: b.color });
          this.damage(next, b.damage * 0.8);
          chain.push(next);
          t = next;
        }
      }
    }
  }
  updateShots(dt) {
    this.shots = this.shots.filter(b => {
      const end = offset(b, b.angle, b.speed * Math.min(dt, b.life));
      b.life -= dt;
      if (b.hostile) {
        if (impact(b, end, this.player, 0.49) !== Infinity) {
          this.takeHit(b.damage);
          return false;
        }
      } else {
        let target,
          first = Infinity;
        for (const e of this.enemies) {
          if (e.hp <= 0) continue;
          const t = impact(b, end, e, e.radius + 0.13);
          if (t < first) {
            target = e;
            first = t;
          }
        }
        if (target || b.life <= 0) {
          const t = Math.min(1, first);
          b.x += (end.x - b.x) * t;
          b.z += (end.z - b.z) * t;
          this.resolveShot(b, target);
          return false;
        }
      }
      Object.assign(b, end);
      return b.life > 0;
    });
  }
  attack(e, dt, d, angle) {
    const king = e.kind === 'king',
      spit = e.kind === 'spitter';
    if (!king && !spit && e.kind !== 'brute') return;
    const enraged = king && e.hp < monsters.king.hp / 2;
    if (e.rush > 0) {
      e.rush = Math.max(0, e.rush - dt);
      if (!e.rush) {
        e.velocity = point();
        if (king) this.volley(e, 12, Math.PI / 6);
      }
    } else if (e.wind > 0) {
      e.wind = Math.max(0, e.wind - dt);
      if (!e.wind) {
        if (e.ranged) this.volley(e, king ? 7 : 1, 0.24);
        else e.rush = king ? 0.68 : 0.54;
        e.attack = spit ? 2.45 : enraged ? 0.95 : king ? 1.6 : 3;
      }
    } else if ((e.attack -= dt) <= 0 && d < 10) {
      e.ranged = spit || (king && ++e.pattern % 2 === 0);
      e.wind = spit ? 0.48 : enraged ? 0.52 : 0.83;
      e.lock = angle;
    }
  }
  volley(e, count, spread) {
    for (let i = 0; i < count; i++)
      this.shots.push({
        x: e.x,
        z: e.z,
        angle: e.lock + (i - (count - 1) / 2) * spread,
        speed: 6.4,
        life: 2.6,
        damage: e.kind === 'king' ? 14 : 11,
        color: 0xbbff42,
        hostile: true,
      });
    this.emit('spit', e);
  }
  advanceEnemy(e, dt) {
    const p = this.player,
      d = distance(p, e),
      angle = bearing(e, p);
    const flying = e.kind === 'spitter';
    e.age += dt;
    e.flash -= dt;
    e.slow -= dt;
    this.attack(e, dt, d, angle);
    const contact = e.radius + 0.32;
    const speed = e.speed * (e.slow > 0 ? 0.6 : 1);
    let direction = angle;
    let pace = Math.min(speed, Math.max(0, d - contact) * 8);
    if (flying && d < 6) {
      direction += d < 4 ? Math.PI : Math.PI / 2;
      pace *= 0.62;
    }
    if (e.kind === 'skitter' && d > 2) direction += Math.sin(e.age * 6) * 0.46;
    if (e.wind || e.rush) {
      direction = e.lock;
      e.velocity = offset(origin, direction, e.rush ? 15 : 0);
    } else {
      // Steer around the front face of props to avoid sticking head-on.
      if (!flying)
        for (const [, x, z, r] of cover) {
          const to = bearing(e, { x, z }) - direction;
          if (Math.cos(to) > 0.46 && Math.hypot(e.x - x, e.z - z) < e.radius + r + 0.55)
            direction += Math.sin(to) > 0 ? -1.27 : 1.27;
        }
      moveTowardsVelocity(e, e.velocity, offset(origin, direction, pace), 20, dt);
    }
    if (e.rush) {
      e.x += e.velocity.x * dt;
      e.z += e.velocity.z * dt;
      bound(e, RADIUS + 1);
    }
    e.face = turnTowards(e.face, e.wind || e.rush ? e.lock : angle, dt * 7);
    if (!e.rush) {
      for (const other of this.enemies) if (other !== e) pushOut(e, other.x, other.z, (other.radius + e.radius) * 0.86);
      if (!flying) avoidProps(e, e.radius * 0.8);
    }
    if (distance(e, p) < contact + 0.09 && !e.wind) this.takeHit(e.damage);
  }
  kill(e) {
    this.kills++;
    this.remaining--;
    this.combo = Math.min(5, this.combo + 1);
    this.streak = 2.5;
    const points = e.points * this.combo;
    this.score += points;
    this.emit('kill', e, { points, kind: e.kind });
    if (e.kind === 'zombie') {
      for (let i = 0; i < 3; i++) this.spawn('mini', offset(e, (i * 2 * Math.PI) / 3, 0.6));
    }
    if (this.kills % 6 === 0 || e.kind === 'brute') {
      const heal = this.hp < this.maxHP * 0.75 && this.random() < 0.6;
      const drop = { x: e.x, z: e.z, heal, weapon: heal ? 0 : 1 + Math.floor(this.random() * (weapons.length - 1)) };
      bound(drop, RADIUS - 0.5);
      avoidProps(drop, 0.4);
      this.drops.push(drop);
    }
  }
  tick(dt, input) {
    if (this.phase !== 'play') return;
    this.time += dt;
    this.hurt -= dt;
    this.cooldown -= dt;
    if ((this.streak -= dt) <= 0) this.combo = 0;
    const p = this.player,
      move = input.move;
    const target = input.auto && !input.fire && this.nearest(p, 14);
    if (target) this.aim = bearing(p, target);
    else if (input.aim) this.aim = bearing(origin, input.aim);
    else if (move.x || move.z) this.aim = bearing(origin, move);
    this.face = turnTowards(this.face, this.aim, 12 * dt);
    if (input.dash && this.cooldown <= 0) {
      this.dash = 0.18;
      this.cooldown = this.recharge;
      this.velocity = offset(origin, move.x || move.z ? bearing(origin, move) : this.aim, 21);
      this.hurt = 0.32;
      this.emit('blast', p, { radius: 2.6, color: 0x5dfbfb });
      for (const e of this.enemies) if (distance(e, p) < 2.6 + e.radius) this.damage(e, this.shock);
    }
    if (this.dash) {
      const step = Math.min(dt, this.dash);
      p.x += this.velocity.x * step;
      p.z += this.velocity.z * step;
      this.dash -= step;
      if (!this.dash) this.velocity = point();
    } else {
      const v = point(move.x * 6, move.z * 6);
      const braking = v.x * this.velocity.x + v.z * this.velocity.z < this.velocity.x ** 2 + this.velocity.z ** 2;
      moveTowardsVelocity(p, this.velocity, v, braking ? 48 : 36, dt);
    }
    avoidProps(p, 0.34);
    bound(p, RADIUS);
    this.fire = Math.max(-dt, this.fire - dt);
    if ((input.fire || target) && this.fire <= 0) this.shoot();
    const wave = waveAt(this.wave);
    if (this.spawned < wave.pack.length && (this.timer -= dt) <= 0) {
      for (let i = 0; i < wave.batch && this.spawned < wave.pack.length; i++) this.spawnNext();
      this.timer += wave.interval;
    }
    this.updateShots(dt);
    for (const e of [...this.enemies]) {
      if (e.hp <= 0) {
        this.enemies.splice(this.enemies.indexOf(e), 1);
        this.kill(e);
      } else this.advanceEnemy(e, dt);
    }
    this.drops = this.drops.filter(drop => {
      if (distance(p, drop) > 1.24 || (drop.heal && this.hp === this.maxHP)) return true;
      if (drop.heal) this.heal(25);
      else {
        this.owned[drop.weapon] = true;
        this.ammo[drop.weapon] = weapons[drop.weapon].ammo;
        if (!this.weapon) this.weapon = drop.weapon;
      }
      this.emit('pickup', drop, { heal: drop.heal, weapon: drop.weapon });
      return false;
    });
    if (this.hp <= 0) this.phase = 'lost';
    else if (!this.enemies.length && this.spawned === wave.pack.length)
      this.phase = 'upgrade';
  }
}
