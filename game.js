import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { OutlineEffect } from 'three/addons/effects/OutlineEffect.js';
import { stickInput } from './movement.js';

import { Arena, RADIUS, cover, weapons, waveAt, perks, choices, monsters } from './arena.js';

const $ = selector => document.querySelector(selector);
const knobL = $('#knobL'),
  knobR = $('#knobR');
const VIEW_H = 13,
  PLAYER_SPEED = 6;
let game,
  mode = 'title',
  auto = false,
  muted = false,
  best = 0;
try {
  best = Number(localStorage.getItem('eotw.best')) || 0;
  muted = localStorage.getItem('eotw.muted') === 'true';
  auto = localStorage.getItem('eotw.auto') === 'true';
} catch {}
function save(key, value) {
  try {
    localStorage.setItem('eotw.' + key, value);
  } catch {}
}
$('#best').textContent = best.toLocaleString();
for (let i = 0; i < 36; i++) {
  const spark = document.createElement('i');
  spark.style.cssText =
    'left:' +
    Math.random() * 98 +
    '%;top:' +
    (50 + Math.random() * 54) +
    '%;animation-delay:' +
    -Math.random() * 6 +
    's';
  $('#sparks').append(spark);
}

// --- comic look: toon shading (3 light steps) + black outlines ---
const steps = new Uint8Array([90, 180, 255]);
const gradientMap = new THREE.DataTexture(steps, 3, 1, THREE.RedFormat);
gradientMap.minFilter = gradientMap.magFilter = THREE.NearestFilter;
gradientMap.needsUpdate = true;
const toon = (color, extra = {}) => new THREE.MeshToonMaterial({ color, gradientMap, ...extra });

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); // phones report 3; not worth the fill cost
document.body.appendChild(renderer.domElement);
const outline = new OutlineEffect(renderer, { defaultThickness: 0.0026, defaultColor: [0.08, 0.05, 0.05] });
const scene = new THREE.Scene();
// orange end-of-the-world haze: the top of the screen is farther from the camera, so it fades into it
scene.background = new THREE.Color(0xd9784a);
scene.fog = new THREE.Fog(0xd9784a, 30, 58);
scene.add(new THREE.HemisphereLight(0xfff4e8, 0x6a5a55, 1.6));
const sun = new THREE.DirectionalLight(0xffe2c0, 1.8);
sun.position.set(-6, 10, 4);
scene.add(sun);

const groundTex = new THREE.TextureLoader().load('assets/textures/ground.jpg');
groundTex.wrapS = groundTex.wrapT = THREE.MirroredRepeatWrapping; // mirroring hides the tile seams
groundTex.repeat.set(50, 50); // one tile ≈ 8 world units
groundTex.colorSpace = THREE.SRGBColorSpace;
groundTex.anisotropy = 8;
const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshBasicMaterial({ map: groundTex }));
ground.rotation.x = -Math.PI / 2;
ground.userData.outlineParameters = { visible: false };
scene.add(ground);

// fixed isometric angle; camera only translates to follow the player
const CAM_OFFSET = new THREE.Vector3(20, 20, 20);
const cameraTarget = new THREE.Vector3();
const camera = new THREE.OrthographicCamera();
const SIN_ELEV = CAM_OFFSET.y / CAM_OFFSET.length();

function resize() {
  const a = innerWidth / innerHeight;
  const h = Math.max(VIEW_H, 12 / a); // portrait phone: zoom out so the narrow side still shows 12 units
  Object.assign(camera, { left: (-h * a) / 2, right: (h * a) / 2, top: h / 2, bottom: -h / 2, near: 0.1, far: 200 });
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  if (game && mode !== 'play' && mode !== 'title') outline.render(scene, camera);
}
addEventListener('resize', resize);
resize();

// screen "up" on the stick = world (-1,0,-1) for this camera; rotate stick input by 45°
const C = Math.SQRT1_2;
const screenToWorld = (x, y) => new THREE.Vector3((x + y) * C, 0, (y - x) * C);

// --- models (Tripo GLBs); a missing model falls back to a primitive ---
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
async function loadModel(id, height, toy = false) {
  try {
    const gltf = await loader.loadAsync(`assets/models/${id}.glb`);
    const root = gltf.scene;
    root.traverse(o => {
      if (!o.isMesh) return;
      o.material = toon(0xffffff, { map: o.material.map ?? null, vertexColors: !!o.geometry.attributes.color });
      if (o.isSkinnedMesh) o.frustumCulled = false; // skinned bounds don't follow the animation
    });
    if (toy) return root;
    // Measure the rest pose so extended wing and foot motions do not shrink the body.
    const box = new THREE.Box3().setFromObject(root, id === 'spitter' || id === 'skitter');
    root.scale.setScalar(height / (box.max.y - box.min.y));
    root.position.y = -box.min.y * root.scale.y;
    root.rotation.y = -Math.PI / 2; // Tripo characters face +X; the game uses +Z as forward
    const wrap = new THREE.Group(); // wrap keeps scale/offset when the caller moves or clones it
    wrap.add(root);
    wrap.animations = gltf.animations;
    return wrap;
  } catch (e) {
    console.warn(`model ${id} not loaded, using a primitive`, e);
    return null;
  }
}
// Overrides an animated bone after mixer.update(): turns it so bone→child points along `dir` (world).
const _q = new THREE.Quaternion(),
  _wq = new THREE.Quaternion(),
  _pq = new THREE.Quaternion(),
  _a = new THREE.Vector3(),
  _b = new THREE.Vector3();
function pointBone(bone, child, dir) {
  bone.updateWorldMatrix(true, true);
  const from = child.getWorldPosition(_a).sub(bone.getWorldPosition(_b)).normalize();
  _q.setFromUnitVectors(from, dir);
  bone.getWorldQuaternion(_wq);
  bone.parent.getWorldQuaternion(_pq);
  bone.quaternion.copy(_pq.invert().multiply(_q.multiply(_wq)));
}
const arm = (root, side) => ['Upperarm', 'Forearm', 'Hand'].map(n => root.getObjectByName(`${side}_${n}`));
const clip = (clips, name) => clips.find(c => c.name.toLowerCase().includes(name)) ?? clips[0];
const enemyHeights = { zombie: 1.5, skitter: 1.23, spitter: 1.53, brute: 2.26, king: 3.14 };

// end-of-the-world props (Tripo models), cover and decorative perimeter.
// A missing model falls back to a simple shape.
const PROPS = [
  // id, height in world units, fallback [geometry, color, y]
  ['car', 1.3, [new THREE.BoxGeometry(1.6, 1.2, 3), 0xb0623a, 0.6]],
  ['barricade', 1.0, [new THREE.BoxGeometry(1.6, 0.9, 0.2), 0xe0b030, 0.45]],
  ['fire_barrel', 1.1, [new THREE.CylinderGeometry(0.4, 0.4, 1.1, 12), 0xa8432f, 0.55]],
  ['tire_stack', 0.8, [new THREE.CylinderGeometry(0.5, 0.5, 0.8, 12), 0x2a2a2a, 0.4]],
  ['street_lamp', 3.0, [new THREE.CylinderGeometry(0.1, 0.1, 3, 8), 0x555555, 1.5]],
  ['crates', 1.3, [new THREE.BoxGeometry(1, 1.3, 1), 0xb07a45, 0.65]],
];
const AMMO_HEIGHT = 0.72;
const [survivorModel, enemyEntries, propModels, toyEntries, ammoCrate] = await Promise.all([
  loadModel('survivor', 1.6),
  Promise.all(Object.entries(enemyHeights).map(async ([id, height]) => [id, await loadModel(id, height)])),
  Promise.all(PROPS.map(([id, h]) => loadModel(id, h))),
  Promise.all(weapons.slice(2).map(async ({ id }) => [id, await loadModel(id, null, true)])),
  loadModel('ammo_crate', AMMO_HEIGHT),
]);
const enemyModels = Object.fromEntries(enemyEntries);
const toys = Object.fromEntries(toyEntries);

const disk = new THREE.CircleGeometry(1, 32);
const ring = new THREE.RingGeometry(0.93, 1, 64);
const flat = (color, opacity = 1) =>
  new THREE.MeshBasicMaterial({ color, transparent: opacity < 1, opacity, depthWrite: false });
const shade = flat(0x190f21, 0.36);
function decal(parent, material, r, geometry = disk, y = 0.025) {
  const m = new THREE.Mesh(geometry, material);
  m.rotation.x = -Math.PI / 2;
  m.scale.setScalar(r);
  m.position.y = y;
  parent.add(m);
  return m;
}
function prop(id, x, z, angle) {
  const i = PROPS.findIndex(p => p[0] === id);
  const [geo, color, y] = PROPS[i][2];
  const m = propModels[i]?.clone() ?? new THREE.Mesh(geo, toon(color));
  m.position.set(x, propModels[i] ? 0 : y, z);
  m.rotation.y = angle;
  scene.add(m);
  const shadow = decal(scene, shade, id === 'car' ? 1.5 : 0.77);
  shadow.position.set(x, 0.012, z);
}
cover.forEach(([id, x, z], i) => prop(id, x, z, i * 2.7));
// Junk wall just outside the rim; more pieces for a bigger arena.
const junk = Math.round(RADIUS * 2.5);
for (let i = 0; i < junk; i++) {
  const a = (i * 2 * Math.PI) / junk,
    r = RADIUS + 3 + (i % 3) * 1.5;
  prop(PROPS[i % 6][0], Math.sin(a) * r, Math.cos(a) * r, -a);
}
const paint = flat(0xffcd48, 0.8);
const stripes = Math.round(RADIUS * 6);
for (let i = 0; i < stripes; i++) {
  const a = (i * 2 * Math.PI) / stripes;
  const stripe = decal(scene, paint, 1, new THREE.PlaneGeometry(0.72, 0.18));
  stripe.rotation.order = 'YXZ';
  stripe.rotation.y = a + 0.5;
  stripe.position.set(Math.sin(a) * RADIUS, 0.02, Math.cos(a) * RADIUS);
}
// --- player ---
const player = new THREE.Group();
let playerMixer = null,
  idleAction = null,
  runAction = null,
  runWeight = 0;
const playerVelocity = new THREE.Vector3();
if (survivorModel) {
  player.add(survivorModel);
  if (survivorModel.animations.length) {
    playerMixer = new THREE.AnimationMixer(survivorModel);
    idleAction = playerMixer.clipAction(clip(survivorModel.animations, 'idle')).play();
    runAction = playerMixer.clipAction(clip(survivorModel.animations, 'run'));
    if (runAction === idleAction) runAction = null;
    else runAction.setEffectiveWeight(0).play();
  }
} else {
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.4, 0.8), toon(0x5a8a3a));
  body.position.y = 0.8;
  player.add(body);
}
// chunky toy pistol; its origin is the grip, so it sits in the hand
const gun = new THREE.Group();
const gunBody = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.12, 0.32), toon(0x3a3a3a));
gunBody.position.set(0, 0.05, 0.1);
const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.18, 10), toon(0x222222));
barrel.rotation.x = Math.PI / 2;
barrel.position.set(0, 0.07, 0.33);
const grip = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.16, 0.08), toon(0xc0662f));
grip.rotation.x = 0.3;
grip.position.set(0, -0.04, 0);
const muzzle = new THREE.Object3D();
muzzle.position.set(0, 0.07, 0.45);
const pistol = new THREE.Group();
pistol.add(gunBody, barrel, grip);
// MG3: long olive machine gun with an ammo box
const mg = new THREE.Group();
for (const [w, h, d, x, y, z, c] of [
  [0.1, 0.13, 0.75, 0, 0.06, 0.2, 0x4f5a34], // body
  [0.05, 0.05, 0.45, 0, 0.07, 0.78, 0x222222], // barrel
  [0.08, 0.12, 0.3, 0, 0.03, -0.3, 0x4f5a34], // stock
  [0.14, 0.14, 0.16, -0.1, -0.03, 0.15, 0x7a6a3a], // ammo box
  [0.07, 0.16, 0.07, 0, -0.04, 0, 0x2b2b2b], // grip
]) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), toon(c));
  m.position.set(x, y, z);
  mg.add(m);
}
mg.visible = false;
const guns = [pistol, mg, ...weapons.slice(2).map(w => toys[w.id] || pistol.clone())];
gun.add(...guns, muzzle);
decal(player, shade, 0.58);
decal(player, flat(0xffea75), 0.68, ring, 0.04);
gun.position.set(-0.3, 0.8, 0.35); // fallback when there is no hand bone
player.add(gun);
const gunArm = survivorModel ? arm(survivorModel, 'R') : null;
scene.add(player);
// --- sound: Web Audio, so fast MG3 fire can overlap without lag ---
const audio = new AudioContext(),
  sfx = {};
for (const n of ['pistol', 'mg3', 'hurt', 'pickup', 'game_over'])
  fetch(`assets/sfx/${n}.mp3`)
    .then(r => r.arrayBuffer())
    .then(b => audio.decodeAudioData(b))
    .then(buf => (sfx[n] = buf))
    .catch(() => {});
// browsers keep audio muted until the first click / key / tap
for (const ev of ['pointerdown', 'keydown', 'touchstart']) addEventListener(ev, () => audio.resume(), { once: true });
function play(name, vol = 1, maxLen, rate = 1) {
  if (muted || !sfx[name]) return;
  const src = audio.createBufferSource(),
    gain = audio.createGain();
  src.buffer = sfx[name];
  src.playbackRate.value = rate;
  gain.gain.value = vol;
  src.connect(gain).connect(audio.destination);
  src.start(0, 0, maxLen);
}

// A dry knock with a soft attack and a short, low body. Build it once so
// rapid hits only need a buffer source, with slight pitch variation.
function makeImpact() {
  const buffer = audio.createBuffer(1, Math.ceil(audio.sampleRate * 0.1), audio.sampleRate);
  const data = buffer.getChannelData(0);
  const smoothing = 1 - Math.exp((-2 * Math.PI * 1700) / audio.sampleRate);
  let noise = 0;
  for (let i = 0; i < data.length; i++) {
    const t = i / audio.sampleRate;
    noise += smoothing * (Math.random() * 2 - 1 - noise);
    const body = Math.sin(2 * Math.PI * 152 * t) + 0.42 * Math.sin(2 * Math.PI * 237 * t);
    const envelope = Math.min(1, t * 900, (0.1 - t) * 200);
    data[i] = envelope * (0.38 * body * Math.exp(-49 * t) + 1.1 * noise * Math.exp(-94 * t));
  }
  return buffer;
}
sfx.impact = makeImpact();
let nextImpact = 0;
function enemyImpact(kill) {
  if (muted || audio.currentTime < nextImpact) return;
  nextImpact = audio.currentTime + 0.075;
  const rate = (kill ? 0.78 : 1) * (0.94 + Math.random() * 0.12);
  play('impact', kill ? 0.22 : 0.14, undefined, rate);
}

function tone(start, end, duration, volume = 0.07) {
  if (muted) return;
  const osc = audio.createOscillator(),
    gain = audio.createGain(),
    now = audio.currentTime;
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(start, now);
  osc.frequency.exponentialRampToValueAtTime(end, now + duration);
  gain.gain.setValueAtTime(volume, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
  osc.connect(gain).connect(audio.destination);
  osc.start();
  osc.stop(now + duration);
}
const aim = new THREE.Vector3();
const keys = {};
let mouseDown = false,
  clickPending = false,
  mouseAim = null,
  dashRequested = false;
function pointer(e) {
  if (e.pointerType === 'touch') return;
  mouseAim = new THREE.Vector2((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2);
}
renderer.domElement.onpointermove = pointer;
renderer.domElement.onpointerdown = e => {
  if (e.pointerType === 'touch' || mode !== 'play') return;
  pointer(e);
  if (!e.button) mouseDown = clickPending = true;
  if (e.button === 2) dashRequested = true;
};
renderer.domElement.oncontextmenu = e => e.preventDefault();
addEventListener('pointerup', e => {
  if (!e.button) mouseDown = false;
});
addEventListener('wheel', e => {
  if (mode === 'play' && e.deltaY) game.cycle(Math.sign(e.deltaY));
});
// touch: floating twin sticks. Left half of the screen moves, right half aims + fires.
const TOUCH_R = 80; // px for a full push
const touchSticks = {}; // side -> { id, x0, y0, x, y }

function knob(side, t) {
  const el = side === 'L' ? knobL : knobR;
  el.style.display = t ? 'block' : 'none';
  if (!t) return;
  el.style.left = t.x0 + 'px';
  el.style.top = t.y0 + 'px';
  const [x, y] = touchVec(t);
  el.style.setProperty('--x', x * TOUCH_R + 'px');
  el.style.setProperty('--y', y * TOUCH_R + 'px');
}
function touchVec(t) {
  const dx = t.x - t.x0,
    dy = t.y - t.y0,
    l = Math.hypot(dx, dy);
  return l > TOUCH_R ? [dx / l, dy / l] : [dx / TOUCH_R, dy / TOUCH_R];
}
renderer.domElement.addEventListener(
  'touchstart',
  e => {
    if (mode !== 'play') return;
    e.preventDefault(); // also stops the fake mouse events
    mouseAim = null;
    for (const c of e.changedTouches) {
      const side = c.clientX < innerWidth / 2 ? 'L' : 'R';
      if (touchSticks[side]) continue;
      touchSticks[side] = { id: c.identifier, x0: c.clientX, y0: c.clientY, x: c.clientX, y: c.clientY };
      knob(side, touchSticks[side]);
    }
  },
  { passive: false },
);
renderer.domElement.addEventListener(
  'touchmove',
  e => {
    e.preventDefault();
    for (const c of e.changedTouches)
      for (const side in touchSticks) {
        const t = touchSticks[side];
        if (t?.id === c.identifier) {
          t.x = c.clientX;
          t.y = c.clientY;
          knob(side, t);
        }
      }
  },
  { passive: false },
);
const touchEnd = e => {
  for (const c of e.changedTouches)
    for (const side in touchSticks)
      if (touchSticks[side]?.id === c.identifier) {
        delete touchSticks[side];
        knob(side, null);
      }
};
addEventListener('touchend', touchEnd);
addEventListener('touchcancel', touchEnd);

// Releasing focus must not leave the survivor walking or firing by itself.
function clearInput() {
  for (const key in keys) delete keys[key];
  mouseDown = clickPending = dashRequested = false;
  for (const side in touchSticks) {
    delete touchSticks[side];
    knob(side, null);
  }
}
const stick = stickInput;
function readInput(pad) {
  let move = new THREE.Vector3(),
    aimDir = null,
    fire = false;
  if (pad) {
    const [mx, my] = stick(pad.axes[0], pad.axes[1]);
    move.add(screenToWorld(mx, my));
    const [ax, ay] = stick(pad.axes[2] ?? 0, pad.axes[3] ?? 0);
    if (ax || ay) {
      aimDir = screenToWorld(ax, ay);
      fire = true;
    }
  }
  const kx = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0),
    ky = (keys.KeyS ? 1 : 0) - (keys.KeyW ? 1 : 0);
  if (kx || ky) move.add(screenToWorld(kx, ky));
  if (touchSticks.L) {
    const [x, y] = stick(...touchVec(touchSticks.L));
    move.add(screenToWorld(x, y));
  }
  if (touchSticks.R) {
    const [x, y] = stick(...touchVec(touchSticks.R));
    if (x || y) {
      aimDir = screenToWorld(x, y);
      fire = true;
    }
  }

  if (!aimDir && mouseAim) {
    // Intersect at torso height, so pointing at a sprite's centre hits its feet in XZ.
    const delta = screenToWorld(mouseAim.x * camera.right, (-mouseAim.y * camera.top) / SIN_ELEV);
    aimDir = delta
      .add(cameraTarget)
      .add(new THREE.Vector3(0.64, 0, 0.64))
      .sub(player.position);
  }
  if (move.lengthSq() > 1) move.normalize();
  return { move, aim: aimDir, fire: fire || mouseDown || clickPending, dash: dashRequested, auto };
}
const clock = new THREE.Clock();

// embers drifting up in a box that follows the player
const EMBERS = 250,
  EMBER_BOX = 30;
const emberPos = new Float32Array(EMBERS * 3).map((_, i) =>
  i % 3 === 1 ? Math.random() * 6 : (Math.random() - 0.5) * EMBER_BOX,
);
const embers = new THREE.Points(
  new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(emberPos, 3)),
  new THREE.PointsMaterial({ color: 0xffa040, size: 4, sizeAttenuation: false, fog: false }),
);
embers.userData.outlineParameters = { visible: false };
embers.frustumCulled = false;
scene.add(embers);
function updateEmbers(dt, t) {
  const h = EMBER_BOX / 2;
  for (let i = 0; i < EMBERS; i++) {
    const k = i * 3;
    emberPos[k] += Math.sin(t + i) * 0.4 * dt - 0.3 * dt; // wobble + light wind
    emberPos[k + 1] += (0.6 + (i % 5) * 0.15) * dt;
    if (emberPos[k + 1] > 6) emberPos[k + 1] = 0;
    // keep each ember inside the box around the player
    for (const [a, c] of [
      [k, player.position.x],
      [k + 2, player.position.z],
    ])
      emberPos[a] = ((((emberPos[a] - c + h) % EMBER_BOX) + EMBER_BOX) % EMBER_BOX) - h + c;
  }
  embers.geometry.attributes.position.needsUpdate = true;
}
function updateLocomotion(speed, dt) {
  if (!runAction) return;
  const ratio = speed / PLAYER_SPEED;
  runWeight = THREE.MathUtils.damp(runWeight, Math.min(1, ratio * 3), 18, dt);
  idleAction.setEffectiveWeight(1 - runWeight);
  runAction.setEffectiveWeight(runWeight);
  // Keep the gait phase through direction changes; reverse it for backpedaling.
  const forwardSpeed = playerVelocity.x * Math.sin(player.rotation.y) + playerVelocity.z * Math.cos(player.rotation.y);
  runAction.setEffectiveTimeScale(Math.max(0.1, ratio) * (forwardSpeed < -0.1 ? -1 : 1));
}

function updatePlayer(dt) {
  player.position.set(game.player.x, 0, game.player.z);
  player.rotation.y = game.face;
  playerVelocity.set(game.velocity.x, 0, game.velocity.z);
  aim.set(Math.sin(game.aim), 0, Math.cos(game.aim));
  guns.forEach((g, i) => (g.visible = i === game.weapon));
  muzzle.position.z = game.weapon ? 1 : 0.45;
  player.rotation.z = game.dash > 0 ? 0.26 : 0;
  updateLocomotion(playerVelocity.length(), dt);
  playerMixer?.update(dt);
  // Aim stays immediate even while the body finishes turning.
  gun.rotation.y = Math.atan2(aim.x, aim.z) - player.rotation.y;
  if (gunArm) {
    // right arm straight out along the aim, gun in the hand
    pointBone(gunArm[0], gunArm[1], aim);
    pointBone(gunArm[1], gunArm[2], aim);
    player.worldToLocal(gunArm[2].getWorldPosition(gun.position));
  }
}
// Each active entity owns a scene node. Geometry and non-flashing materials are shared.
const views = new Map(),
  effects = [],
  corpses = [];
const solid = new Map();
function bright(color) {
  if (!solid.has(color)) solid.set(color, new THREE.MeshBasicMaterial({ color, fog: false }));
  return solid.get(color);
}
const box = new THREE.BoxGeometry(),
  orb = new THREE.SphereGeometry(1, 12, 8);
const warning = flat(0xff2343, 0.48);
function piece(parent, geo, material, x, y, z, w, h = w, d = w) {
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.set(x, y, z);
  mesh.scale.set(w, h, d);
  parent.add(mesh);
  return mesh;
}
function pickupModel(heal, color) {
  const model = new THREE.Group();
  if (!heal && ammoCrate) {
    const crate = ammoCrate.clone();
    // The Tripo model is grounded. Center it on the pickup's hover pivot.
    crate.position.y = -AMMO_HEIGHT / 2;
    model.add(crate);
    return model;
  }
  // Keep the simple ammo icon available if the model fails to load.
  piece(model, box, bright(0x342339), 0, 0, 0, 0.89, 0.64, 0.58);
  piece(model, box, bright(color), 0, 0.28, 0, 0.94, 0.13, 0.62);
  for (const side of [-1, 1]) {
    if (heal) {
      piece(model, box, bright(color), 0, 0, side * 0.3, 0.42, 0.13, 0.03);
      piece(model, box, bright(color), 0, 0, side * 0.3, 0.13, 0.42, 0.03);
    } else for (let i = -1; i <= 1; i++) piece(model, box, bright(color), i * 0.2, 0, side * 0.3, 0.11, 0.31, 0.03);
  }
  return model;
}
function makeView(o) {
  const holder = new THREE.Group(),
    mats = [];
  let model, mixer, arms, lane;
  if (o.kind) {
    const zombie = ['zombie', 'mini'].includes(o.kind);
    const source = enemyModels[zombie ? 'zombie' : o.kind];
    model = source ? cloneSkinned(source) : new THREE.Mesh(orb, toon(0x71a348));
    if (o.kind === 'mini') model.scale.setScalar(0.55);
    // Tripo's walk lowers the hips from the bind pose on these two rigs.
    if (o.kind === 'brute' || o.kind === 'king') model.position.y = enemyHeights[o.kind] * 0.05;
    model.traverse(m => {
      if (!m.isMesh) return;
      m.material = m.material.clone();
      mats.push(m.material);
    });
    if (source?.animations.length) {
      mixer = new THREE.AnimationMixer(model);
      const action = mixer.clipAction(source.animations[0]).play();
      action.time = Math.random() * action.getClip().duration;
      if (zombie) arms = [arm(model, 'L'), arm(model, 'R')];
    }
    holder.add(model);
    decal(holder, shade, o.radius * 1.14);
    if (['brute', 'king', 'spitter'].includes(o.kind)) lane = piece(holder, box, warning, 0, 0.044, 4, 1, 0.014, 8);
  } else if ('heal' in o) {
    const color = o.heal ? 0x55ff9a : weapons[o.weapon].color;
    model = pickupModel(o.heal, color);
    holder.add(model);
    decal(holder, shade, 0.57);
    decal(holder, bright(color), o.heal ? 0.73 : 0.8, ring);
  } else {
    const size = o.hostile ? 0.22 : o.id === 'nova' ? 0.21 : 0.091;
    piece(holder, orb, bright(o.color), 0, 0.71, 0, size, size, o.hostile ? size : 0.38);
    if (o.hostile) decal(holder, bright(0xc7ff47), 0.24, ring);
  }
  scene.add(holder);
  const view = { holder, model, mixer, mats, arms, lane };
  views.set(o, view);
  return view;
}
function release(view) {
  scene.remove(view.holder);
  view.mats.forEach(m => m.dispose());
  view.model?.traverse(m => m.skeleton?.dispose());
}
function sync(dt) {
  const active = new Set([...game.enemies, ...game.shots, ...game.drops]);
  for (const [o, v] of views)
    if (!active.has(o)) {
      views.delete(o);
      if (o.kind === 'mini' && o.hp <= 0 && corpses.length < 14) {
        v.model.rotation.x = -Math.PI / 2;
        v.model.position.y = 0.16;
        for (const m of v.mats) {
          m.emissive.setScalar(0);
          m.color.setHex(0x8a8f80);
        }
        corpses.push({ ...v, life: 4 });
      } else release(v);
    }
  for (let i = corpses.length - 1; i >= 0; i--) {
    const c = corpses[i];
    c.life -= dt;
    c.holder.scale.setScalar(Math.max(0, Math.min(1, c.life)));
    if (c.life <= 0) {
      release(c);
      corpses.splice(i, 1);
    }
  }
  for (const o of active) {
    const { holder, model, mixer, mats, arms, lane } = views.get(o) ?? makeView(o);
    holder.position.set(o.x, 0, o.z);
    if (!o.kind) {
      if (model) {
        model.rotation.y = Math.PI / 4 + Math.sin(game.time * 2) * 0.5;
        model.position.y = 0.54 + Math.sin(game.time * 4) * 0.1;
      } else holder.rotation.y = o.angle;
      continue;
    }
    holder.rotation.y = o.wind ? o.lock : o.face;
    if (lane) {
      lane.visible = o.wind > 0;
      const length = o.ranged ? 10 : o.kind === 'king' ? 10.2 : 8.1;
      lane.position.z = length / 2;
      lane.scale.set(o.ranged ? 0.27 : o.radius * 2, 0.014, length);
    }
    const speed = Math.hypot(o.velocity.x, o.velocity.z);
    if (arms) {
      // Only the original shamblers reach towards the survivor.
      mixer.update((dt * speed) / (3 * model.scale.x));
      const fwd = new THREE.Vector3(Math.sin(o.face), -0.15, Math.cos(o.face)).normalize();
      for (const [up, fore, hand] of arms) {
        pointBone(up, fore, fwd);
        pointBone(fore, hand, fwd);
      }
    } else if (o.kind === 'spitter') {
      mixer?.update(dt);
      model.position.y = 0.43 + Math.sin(o.age * 5) * 0.135;
    } else if (o.kind === 'skitter') {
      mixer?.update(dt * speed / monsters.skitter.speed);
      model.rotation.z = Math.cos(o.age * 22) * 0.007 * speed;
    } else {
      // Keep the walk readable when a Brute or the King breaks into a charge.
      mixer?.update(dt * Math.min(1.8, speed / monsters[o.kind].speed));
      model.rotation.x = o.wind ? -0.14 : o.rush ? 0.29 : 0;
    }
    for (const m of mats) {
      m.emissive.setHex(o.flash > 0 ? 0xffffff : o.wind ? 0x9c102a : o.slow > 0 ? 0x007eae : 0);
    }
  }
}
let toastUntil = 0,
  redFlash = 0;
function toast(message) {
  $('#toast').textContent = message;
  toastUntil = game.time + 1.45;
}
function pulse(mesh, life, animate) {
  scene.add(mesh);
  effects.push({ mesh, life, total: life, animate });
}
function burst(p, color, n) {
  for (let i = 0; i < n; i++) {
    const m = new THREE.Mesh(box, bright(color)),
      a = (i * 2 * Math.PI) / n;
    pulse(m, 0.2 + Math.random() * 0.17, t => {
      m.position.set(p.x + t * Math.cos(a), 0.55 + Math.sin(t * 3) * 0.65, p.z + t * Math.sin(a));
      m.rotation.set(a, t * 6, a + t * 4);
      m.scale.setScalar(0.145 * (1 - t));
    });
  }
}
function events(dt) {
  let hit = false, kill = false;
  for (const e of game.events) {
    if (e.type === 'wave') {
      toast('Wave ' + (game.wave + 1) + '  /  ' + waveAt(game.wave).name);
      tone(220, 780, 0.42);
    } else if (e.type === 'fire') {
      const flash = new THREE.Mesh(orb, bright(e.color));
      muzzle.getWorldPosition(flash.position);
      pulse(flash, 0.075, t => flash.scale.setScalar(0.235 * (1 - t)));
      if (e.id === 'mg3') play('mg3', 0.28, 0.15);
      if (e.id === 'pistol') play('pistol', 0.45);
      if (e.id === 'arc') tone(1350, 138, 0.22, 0.17);
      if (e.id === 'nova') tone(480, 44, 0.4, 0.24);
      if (e.id === 'scatter') {
        play('mg3', 0.45, 0.25);
        tone(160, 28, 0.32, 0.28);
      }
    } else if (e.type === 'kill') {
      kill = true;
      burst(e, e.kind === 'spitter' ? 0xde62ff : 0xffc448, 9);
    } else if (e.type === 'hit') {
      hit = true;
      burst(e, e.color, 3);
    } else if (e.type === 'blast') {
      const wave = decal(scene, bright(e.color), 0.1, ring, 0.08);
      wave.position.set(e.x, 0.08, e.z);
      pulse(wave, 0.25, t => wave.scale.setScalar(e.radius * Math.sin(t * 3.14)));
      burst(e, e.color, 13);
      tone(200, 33, 0.3, 0.28);
    } else if (e.type === 'arc') {
      const start = new THREE.Vector3(e.x, 0.77, e.z),
        end = new THREE.Vector3(e.end.x, 0.77, e.end.z);
      const arc = new THREE.Mesh(box, bright(e.color));
      arc.position.lerpVectors(start, end, 0.5);
      arc.lookAt(end);
      pulse(arc, 0.19, t => arc.scale.set(0.12 * (1 - t), 0.12 * (1 - t), start.distanceTo(end)));
    } else if (e.type === 'hurt') {
      play('hurt');
      redFlash = 0.5;
    } else if (e.type === 'spit') tone(360, 100, 0.18);
    else if (e.type === 'pickup') {
      play('pickup');
      toast(e.heal ? '+25 HP' : weapons[e.weapon].name + '!');
    }
  }
  // Keep every visual burst, but play one cue for the whole volley.
  if (hit || kill) enemyImpact(kill);
  game.events.length = 0;
  redFlash = Math.max(0, redFlash - dt * 2);
  $('#hurt').style.opacity = redFlash;
  for (let i = effects.length - 1; i >= 0; i--) {
    const fx = effects[i];
    fx.life -= dt;
    if (fx.life <= 0) {
      scene.remove(fx.mesh);
      effects.splice(i, 1);
    } else fx.animate(1 - fx.life / fx.total);
  }
}

const buttons = weapons.map((w, i) => {
  const btn = document.createElement('button');
  btn.style.setProperty('--tint', '#' + w.color.toString(16).padStart(6, '0'));
  btn.innerHTML = '<small>' + (i + 1) + '</small>' + w.name + '<em></em>';
  btn.onclick = () => game.equip(i);
  $('#loadout').append(btn);
  return btn;
});
function label(el, value) {
  if (el.textContent !== String(value)) el.textContent = value;
}
// Project to the playfield edges, including narrow phones where the spitter
// can attack from just beyond the horizontal field of view.
const markers = [];
function edgeMarkers() {
  let count = 0;
  const halfW = innerWidth / 2,
    halfH = innerHeight / 2;
  for (const e of game.enemies) {
    const x = e.x - cameraTarget.x,
      z = e.z - cameraTarget.z;
    const dx = ((x - z) * C) / camera.right;
    const dy = ((x + z) * C * SIN_ELEV - 0.54) / camera.top;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 1) continue;
    if (!markers[count]) {
      const marker = document.createElement('i');
      marker.className = 'marker';
      $('#hud').append(marker);
      markers.push(marker);
    }
    const el = markers[count++];
    el.hidden = false;
    const scale = Math.min((1 - 15 / halfW) / Math.abs(dx), (1 - 15 / halfH) / Math.abs(dy));
    el.style.transform =
      'translate(' +
      dx * halfW * scale +
      'px,' +
      dy * halfH * scale +
      'px) rotate(' +
      Math.atan2(dy * halfH, dx * halfW) +
      'rad)';
  }
  for (; count < markers.length; count++) markers[count].hidden = true;
}
function hud() {
  edgeMarkers();
  label($('#health span'), game.hp);
  $('#health i').style.width = (game.hp / game.maxHP) * 100 + '%';
  label($('#score'), game.score.toLocaleString() + ' pts' + (game.combo > 1 ? '   ×' + game.combo : ''));
  label($('#wave strong'), 'Wave ' + (game.wave + 1));
  label($('#wave div'), game.kills + ' kills   ·   ' + game.remaining + ' left');
  const boss = game.enemies.find(e => e.kind === 'king');
  $('#boss').hidden = !boss;
  if (boss) $('#boss i').style.width = (boss.hp / boss.maxHp) * 100 + '%';
  $('#dash').disabled = game.cooldown > 0;
  label($('#dash span'), game.cooldown > 0 ? game.cooldown.toFixed(1) + 's' : 'Dash');
  $('#toast').style.opacity = game.time < toastUntil ? 1 : 0;
  buttons.forEach((b, i) => {
    b.classList.toggle('equipped', game.weapon === i);
    b.disabled = !game.ammo[i];
    label(b.querySelector('em'), i ? game.ammo[i] : '∞');
  });
}
let selected = 0;
const options = $('#options');
function setMode(next) {
  mode = next;
  clearInput();
  $('#overlay').hidden = next === 'play' || next === 'title';
  $('#title').hidden = next !== 'title' && next !== 'help';
  $('#hud').hidden = next === 'title' || next === 'help';
  $('#pause').hidden = $('#auto').hidden = next !== 'play';
  $('#full').hidden = next !== 'title' || !document.fullscreenEnabled;
  $('nav').hidden = !$('#overlay').hidden;
  $('#hud').inert = next !== 'play';
  $('#title').inert = next !== 'title';
  document.activeElement?.blur();
}
function select(index) {
  selected = (index + options.childElementCount) % options.childElementCount;
  [...options.children].forEach((el, i) => el.classList.toggle('selected', selected === i));
}
function menu(next, caption, title, actions) {
  setMode(next);
  $('header').textContent = caption;
  $('h2').textContent = title;
  $('#instructions').hidden = next !== 'help';
  options.replaceChildren();
  selected = 0;
  actions.forEach(([name, action, detail], i) => {
    const b = document.createElement('button');
    b.className = detail ? 'choice' : i ? '' : 'primary';
    b.innerHTML = detail ? '<span>' + (i + 1) + ' · ' + name + '</span><small>' + detail + '</small>' : name;
    b.onclick = action;
    options.append(b);
  });
  if (next === 'upgrade') select(0);
}
function start() {
  for (const v of [...views.values(), ...corpses]) release(v);
  views.clear();
  for (const fx of effects) scene.remove(fx.mesh);
  effects.length = corpses.length = 0;
  cameraTarget.set(0, 0, 0);
  player.position.set(0, 0, 0);
  redFlash = runWeight = 0;
  mouseAim = null;
  game = new Arena();
  setMode('play');
}
function title() {
  $('#best').textContent = best.toLocaleString();
  setMode('title');
}
function pause() {
  if (mode === 'play')
    menu('pause', 'Wave ' + (game.wave + 1) + '  /  ' + waveAt(game.wave).name, 'Paused', [
      ['Resume', () => setMode('play')],
      ['Restart run', start],
      ['Main menu', title],
    ]);
  else if (mode === 'pause') setMode('play');
}
function finish() {
  if (game.phase === 'upgrade') {
    play('pickup');
    menu(
      'upgrade',
      'Wave ' + (game.wave + 1) + ' clear  ·  +10 HP & ammo',
      'Pick a perk',
      choices[game.wave % choices.length].map(index => [
        perks[index].name,
        () => {
          game.choose(index);
          setMode('play');
        },
        perks[index].description,
      ]),
    );
  } else {
    play('game_over');
    best = Math.max(best, game.score);
    save('best', best);
    menu(
      game.phase,
      'Wave ' + (game.wave + 1) + ' · ' + game.kills + ' kills · ' + game.score.toLocaleString() + ' pts · Best ' + best.toLocaleString(),
      'Overrun!',
      [
        ['Play again', start],
        ['Main menu', title],
      ],
    );
  }
}
function settings() {
  $('#sound use').setAttribute('href', muted ? '#muted' : '#volume');
  $('#sound').setAttribute('aria-label', muted ? 'Unmute' : 'Mute');
  $('#auto').setAttribute('aria-pressed', String(auto));
}
function toggleAuto() {
  auto = !auto;
  save('auto', auto);
  settings();
  toast(auto ? 'Auto fire on' : 'Manual fire');
}
$('#sound').onclick = () => {
  muted = !muted;
  save('muted', muted);
  settings();
  tone(500, 700, 0.1);
};
$('#auto').onclick = toggleAuto;
$('#dash').onpointerdown = () => {
  dashRequested = true;
};
$('#full').onclick = () =>
  document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
$('#help').onclick = () => menu('help', 'Field guide', 'How to play', [['Got it', title]]);
$('#pause').onclick = pause;
$('#play').onclick = start;
$('#play').disabled = false;
$('#play span').textContent = 'Play';
settings();
title();

function command(code) {
  if (code === 'Escape' || code === 'KeyP') {
    if (mode === 'help') title();
    else pause();
  } else if (mode === 'play') {
    if (code === 'Space') dashRequested = true;
    if (code === 'KeyF') toggleAuto();
    if (/^Digit[1-5]$/.test(code)) game.equip(+code.at(-1) - 1);
    if (code === 'KeyQ' || code === 'KeyE') game.cycle(code === 'KeyQ' ? -1 : 1);
  } else if (mode === 'title') {
    if (code === 'Enter' || code === 'Space') start();
  } else if (code === 'Enter' || code === 'Space') options.children[selected].click();
  else if (mode === 'upgrade' && /^Digit[1-3]$/.test(code)) options.children[+code.at(-1) - 1].click();
  else if (code === 'ArrowDown' || code === 'ArrowUp') select(selected + (code === 'ArrowUp' ? -1 : 1));
}
addEventListener('keydown', e => {
  if (['Enter', 'Space'].includes(e.code)) {
    if (e.target instanceof HTMLButtonElement && mode !== 'play') return;
    e.preventDefault();
  }
  keys[e.code] = true;
  if (!e.repeat) command(e.code);
});
addEventListener('keyup', e => (keys[e.code] = false));
function focusLost() {
  if (mode === 'play') pause();
  else clearInput();
}
addEventListener('blur', focusLost);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) focusLost();
});
let previous = [];
function pollPad() {
  const pad = Array.from(navigator.getGamepads?.() ?? []).find(Boolean);
  const pressed = pad?.buttons.map(b => b.pressed) ?? [];
  const mapping = {
    0: mode === 'play' ? 'Space' : 'Enter',
    1: 'Escape',
    3: 'KeyF',
    4: 'KeyQ',
    5: 'KeyE',
    9: 'Escape',
    12: 'ArrowUp',
    13: 'ArrowDown',
  };
  for (const [i, key] of Object.entries(mapping)) if (pressed[i] && !previous[i]) command(key);
  previous = pressed;
  return pad;
}

function frame() {
  const dt = Math.min(clock.getDelta(), 0.08);
  const pad = pollPad();
  if (mode === 'play') {
    const input = readInput(pad);
    clickPending = false;
    // Keep dash distance, fire rate and contact tests stable on slow displays.
    const steps = Math.max(1, Math.ceil(dt * 90));
    for (let i = 0; i < steps; i++) {
      game.tick(dt / steps, input);
      input.dash = dashRequested = false;
    }
    updatePlayer(dt);
    sync(dt);
    events(dt);
    updateEmbers(dt, game.time);
    cameraTarget.lerp(player.position, 1 - Math.exp(-12 * dt));
    camera.position.copy(cameraTarget).add(CAM_OFFSET);
    camera.lookAt(cameraTarget);
    hud();
    outline.render(scene, camera);
    if (game.phase !== 'play') finish();
  }
  requestAnimationFrame(frame);
}
frame();
