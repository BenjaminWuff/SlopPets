const { STATES, resolveLayout, CELL_W, CELL_H, PAD_X, PAD_TOP } = window.PetLayout;
const { motion, duration, SHEETS, paper, turnEase, TURN_MS, swing, grabbedPose } = window.PetMotion;
const { makePuppet, movedByApp } = window.PetSheet;
const IDLE_AFTER_MS = 60000;   // no hook events while "running" → back to idle
const BUBBLE_MS = 6000;
const FLASH_MIN_MS = 1200;     // one-shot animations repeat until at least this long
const STROLL = [150, 260];     // px/s while wandering: each walk picks its own
const FIDGETS = ['waving', 'jumping', 'review', 'waiting']; // not 'running' or 'failed': those say what the AI is doing
const FIDGETS_ALONE = [...FIDGETS, 'running', 'failed']; // no AI around (or nobody uses one): nothing to confuse them with
const ALONE_MS = 5 * 60e3;
const working = () => performance.now() - lastEvent < ALONE_MS; // work mode: the AI sets the tone. Otherwise, relaxed: everything goes
const rand = (min, max) => min + Math.random() * (max - min);
const DRIVE_SPEED = 260;       // px/s with the arrow keys
const PET_CLICKS = 3, PET_WINDOW_MS = 1500; // this many quick clicks = cariño

const STAGE_W = CELL_W + 2 * PAD_X, STAGE_H = CELL_H + PAD_TOP;
const cell = document.getElementById('cell'); // where the pet stands; the canvas is the larger stage around it
const canvas = document.getElementById('sprite');
const ctx = canvas.getContext('2d', { willReadFrequently: true });
const bubble = document.getElementById('bubble');
const sizer = document.getElementById('sizer');
const sizeInput = document.getElementById('size');

// Backing store in physical pixels: stays sharp on screens with Windows scaling (125%, 150%…).
let petScale = 0.6, dpr = 1;
let drawn = '', drawnAt = 0; // what is on the canvas (see look) and since when
function applyScale(scale) {
  petScale = scale;
  dpr = window.devicePixelRatio || 1;
  cell.style.width = `${Math.round(CELL_W * scale)}px`;
  cell.style.height = `${Math.round(CELL_H * scale)}px`;
  canvas.style.width = `${Math.round(STAGE_W * scale)}px`;
  canvas.style.height = `${Math.round(STAGE_H * scale)}px`;
  canvas.width = Math.round(STAGE_W * scale * dpr);
  canvas.height = Math.round(STAGE_H * scale * dpr);
  drawn = ''; // setting the size erased it
  ctx.imageSmoothingQuality = 'medium'; // 'high' looks the same at these sizes and takes four times longer
}
applyScale(0.6);

let img = null, layout = null; // Codex sheet, played frame by frame
let puppet = null;             // still poses that the app itself moves (see motion.js)
let base = 'idle', flash = null, flashUntil = 0;
let anim = null, animStart = 0, frame = 0, frameStart = 0;
let lastEvent = -Infinity; // last thing an AI told us
let drag = null, over = false, lastHover = 0, bubbleTimer = null, bubbleOn = true, panelOpen = false;
let petReaction = { anim: 'jumping', fx: '❤️' }, clicks = [];
let wanderOn = false, walk = null, walkCarry = 0, nextIdleMove = performance.now() + rand(6000, 12000), lastTick = performance.now();

const cycleMs = (name) => STATES[name].durations.reduce((a, b) => a + b, 0);

function playFlash(name) {
  if (!STATES[name]) return;
  flash = name;
  flashUntil = performance.now() + (puppet ? duration(name, puppet.states[name].length)
    : Math.ceil(FLASH_MIN_MS / cycleMs(name)) * cycleMs(name));
}

function say(text, force) {
  clearTimeout(bubbleTimer);
  if (!text || (!bubbleOn && !force)) { bubble.classList.remove('show'); return; }
  bubble.textContent = text;
  bubble.classList.add('show');
  if (base !== 'waiting') bubbleTimer = setTimeout(() => bubble.classList.remove('show'), BUBBLE_MS);
}

// ---- Hats (see hat.js). Looked for once per drawing, on a small copy, the first time it needs one.
const SMALL = 64; // px of the small copy for the height of the resting pose
let hat = null, heads = new Map(), resting = null; // resting: { head, patch, scale, … } of the pose everything is compared to

function smallCopy(src, sx, sy, sw, sh, scale) {
  const c = document.createElement('canvas');
  c.width = Math.max(Math.round(sw * scale), 1); c.height = Math.max(Math.round(sh * scale), 1);
  const g = c.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingQuality = 'high';
  g.drawImage(src, sx, sy, sw, sh, 0, 0, c.width, c.height);
  return [g.getImageData(0, 0, c.width, c.height).data, c.width, c.height];
}

// src: picture with this pose at sx, sy, sw, sh; rest: the same for the resting one (its middle and its feet in restAt).
// It is drawn at left, top with scale k; cx, base: its middle and its feet, in its own px.
function wearHat(src, sx, sy, sw, sh, rest, left, top, k, cx, base) {
  const { findHead, headPatch, followHead, drawHat } = window.PetHat;
  if (!resting) {
    const r = puppet ? puppet.states.idle[0] : { w: layout.fw, h: layout.fh, cx: layout.fw / 2, base: layout.fh };
    const scale = SMALL / r.h, copy = smallCopy(rest, 0, 0, r.w, r.h, scale), head = findHead(...copy);
    resting = head ? { head, scale, cx: r.cx, base: r.base, patch: headPatch(...copy, head) } : {};
  }
  if (!resting.head) return;
  const key = puppet ? src : `${sx},${sy}`;
  if (!heads.has(key)) {
    const { head, scale, patch } = resting;
    const guess = { x: head.x + (cx - resting.cx) * scale, y: head.y + (base - resting.base) * scale, w: head.w };
    const found = followHead(...smallCopy(src, sx, sy, sw, sh, scale), patch, guess);
    heads.set(key, { x: found.x / scale, y: found.y / scale, w: found.w / scale });
  }
  const at = heads.get(key), tall = puppet ? puppet.states.idle[0].bodyH * puppet.k : CELL_H;
  const size = Math.min(Math.max(at.w * k * (hat === 'party' ? 0.5 : 0.8), tall * 0.16), tall * (hat === 'party' ? 0.27 : 0.42));
  ctx.save();
  ctx.translate(left + at.x * k, top + at.y * k + size * 0.1);
  if (hat === 'party') ctx.rotate(0.12);
  drawHat(ctx, hat, size);
  ctx.restore();
}

// ---- Mood: Friday afternoon and naps
const FRI = window.PetClock.FRIDAY, any = (list) => list[Math.floor(Math.random() * list.length)];
const NAP_AGAIN_MS = 100e3; // awake at least this long: as NAP_AFTER in main.js
const WAKE = ['¿Qué? No, si estaba pensando.', 'Estaba en una reunión. Por dentro.', 'No dormía. Descansaba los ojos.', '¿Ya es viernes? ¿No? Cinco minutos más.'];
let friday = false, asleep = false, awakeSince = -Infinity, nextZ = 0;
const wearing = () => { hat = asleep ? 'night' : friday ? 'party' : null; };

window.pet.onFriday((on, hello) => {
  friday = on;
  if (!hello || asleep) return wearing();
  spin();
  setTimeout(wearing, TURN_MS / 2); // it shows up with the hat on, or without it
  if (!on) return;
  burst('🎉');
  say(FRI.hello[0]);
  setTimeout(() => { if (friday && !asleep && base !== 'waiting') { playFlash('jumping'); say(FRI.hello[1]); } }, 5000);
});

function sleep() {
  if (asleep || drag || driving || play || panelOpen || base !== 'idle') return;
  stopWalk();
  flash = null;
  asleep = true;
  window.pet.asleep(true);
  nextZ = performance.now() + 1500;
  say('Cinco minutos. Estoy pensando.');
  wearing();
}
function wake(line) {
  awakeSince = performance.now();
  if (!asleep) return;
  asleep = false;
  window.pet.asleep(false);
  wearing();
  document.querySelectorAll('.zzz').forEach((z) => z.remove());
  if (!line) return;
  playFlash('jumping');
  say(any(WAKE));
}
let napping = false; // it fell asleep by itself: wakes up when somebody is back
window.pet.onSleep((on) => { if (!on) return wake(true); napping = false; base = 'idle'; stopDriving(); sleep(); });
window.pet.onAway((seconds) => {
  if (!seconds) { if (asleep && napping) wake(true); return; }
  if (asleep || performance.now() - awakeSince < NAP_AGAIN_MS) return;
  sleep();
  napping = asleep;
});

function snore(now) {
  if (!asleep || now < nextZ) return;
  nextZ = now + 1100;
  const r = cell.getBoundingClientRect(), z = document.createElement('span');
  z.className = 'zzz';
  z.textContent = 'Z';
  z.style.left = `${r.left + r.width * (side > 0 ? 0.72 : 0.6)}px`;
  z.style.top = `${r.top + r.height * 0.22}px`;
  z.addEventListener('animationend', () => z.remove());
  document.body.appendChild(z);
}

// The whole pet, whatever it is doing: breathes deeply asleep, sways to the music on Friday.
function mood(now) {
  let rot = 0, sy = 1;
  if (reducedMotion.matches) return { rot, sy };
  if (asleep) { rot = 0.07 * side; sy = 0.95 + 0.03 * Math.sin(now / 560); }
  else if (anim === 'idle' && (play ? play.groove : friday)) { // by the clock, so that several dance in time
    const beat = Math.sin((Date.now() % 1e7) / 310), big = play ? 2 : 1;
    rot = 0.045 * big * beat; sy = 1 - 0.025 * big * Math.abs(beat);
  }
  return { rot, sy };
}
function moodTransform(now) {
  const { rot, sy } = mood(now);
  if (!rot && sy === 1) return;
  const x = canvas.width / 2, y = canvas.height * (STAGE_H - 2) / STAGE_H;
  ctx.translate(x, y); ctx.rotate(rot); ctx.scale(2 - sy, sy); ctx.translate(-x, -y);
}

const pose = (t) => motion(anim, reducedMotion.matches || asleep ? 0 : t, puppet.states[anim].length, puppet.move);

// What is about to be drawn, to half a pixel (breathing, to one): painting the same thing again is what costs the most.
function look(now) {
  const { rot, sy } = mood(now), px = 2 * petScale * dpr, tall = px * CELL_H;
  const m = puppet ? pose(now - animStart) : { i: frame, dx: 0, dy: 0, rot: 0, sx: 1, sy: 1 };
  return [anim, m.i, side, hat, ...[rot, sy, m.rot].map((v) => Math.round(v * tall)), ...[m.sx, m.sy].map((v) => Math.round(v * tall / 2)), Math.round(m.dx * px), Math.round(m.dy * px)].join();
}

function drawPuppet(t, now) {
  const held = hang && !hang.free && puppet.grabbed, poses = held || puppet.states[anim];
  const m = held ? { i: grabbedPose(now - hang.since, now - hang.movedAt, held.length), dx: 0, dy: 0, rot: 0, sx: 1, sy: 1 } : pose(t);
  const p = poses[m.i];
  // The stage has room for effects; only something bigger than the whole stage gets scaled down.
  const fit = held ? (STAGE_H - 4 - LIFT) / Math.max(...held.map((q) => q.bodyH * q.zoom)) : Infinity; // one size for the four
  const k = Math.min(Math.min(puppet.k, fit) * p.zoom, (STAGE_W - 4) / p.w, (STAGE_H - 4) / p.base), w = p.w * k;
  const flip = puppet.mirrorLeft ? side : 1;
  const left = Math.min(Math.max(STAGE_W / 2 - p.cx * k, 2), STAGE_W - 2 - w) - STAGE_W / 2;
  ctx.save();
  ctx.scale(canvas.width / STAGE_W, canvas.height / STAGE_H);
  ctx.translate(STAGE_W / 2 + m.dx, STAGE_H - 2 + m.dy - Math.abs(Math.sin(m.rot)) * CELL_W / 4);
  ctx.rotate(m.rot);
  ctx.scale(m.sx * flip, m.sy);
  const long = held && Math.max(...held.map((q) => q.bodyH * q.zoom)) * Math.min(puppet.k, fit);
  const top = held ? (p.bodyH - p.base) * k - long : -p.base * k; // held from above: the head stays put, the legs kick
  ctx.drawImage(p.pose, left, top, w, p.h * k);
  if (hat) wearHat(p.pose, 0, 0, p.w, p.h, puppet.states.idle[0].pose, left, top, k, p.cx, p.base);
  ctx.restore();
}

// ---- Held by the mouse: hangs from the point it was grabbed by and swings as it is pulled; lands with a bounce.
const LIFT = 18; // feet off the ground: room for them to stretch and swing without being cut
let hang = null; // { x, y: that point in the canvas, angle, speed, pull: px/s of the mouse, since, movedAt, free: when it was let go }

function hangStep(now, dt) {
  if (!hang) return;
  hang.pull *= Math.exp(-dt / 0.09); // no news from the mouse: it stopped
  swing(hang, dt, hang.free ? 0 : Math.min(Math.max(hang.pull / 1000, -0.6), 0.6));
  if (hang.free && now - hang.free > 500 && Math.abs(hang.angle) < 0.01 && Math.abs(hang.speed) < 0.05) hang = null;
}

function hangTransform(now) {
  if (!hang || reducedMotion.matches) return;
  const unit = canvas.width / STAGE_W, ground = canvas.height - 2 * unit;
  const below = Math.min(Math.max((ground - hang.y) / (CELL_H * unit), 0.35), 1); // grabbed by the feet there is little left to swing
  const t = now - (hang.free || hang.since), kick = hang.free ? 0 : 0.05 * Math.sin(t / 55) * Math.exp(-t / 500);
  if (!hang.free) ctx.translate(0, -LIFT * unit * Math.min(t / 150, 1));
  else ctx.translate(0, -LIFT * unit * Math.max(1 - t / 90, 0));
  ctx.translate(hang.x, hang.y); ctx.rotate(hang.angle * below + kick); ctx.translate(-hang.x, -hang.y);
  const sy = hang.free ? 1 - 0.16 * Math.exp(-t / 130) * Math.cos(t / 60) : 1 + 0.05 * Math.min(t / 150, 1);
  const x = canvas.width / 2, y = hang.free ? ground : hang.y;
  ctx.translate(x, y); ctx.scale(2 - sy, sy); ctx.translate(-x, -y);
}

// Turning around like a sheet of paper. side: 1 right, -1 left; angle goes from one to the other (0 to PI).
let side = 1, angle = 0, turnFrom = 0, turnStart = -Infinity;
const sheetCopy = document.createElement('canvas');

function face(now) {
  // Our own art keeps looking where it last went; Codex sheets have fixed drawings, so only running-left looks left.
  const next = play && play.look && puppet && puppet.mirrorLeft ? play.look : anim === 'running-left' ? -1 : anim === 'running-right' || !(puppet && puppet.mirrorLeft) ? 1 : side;
  if (next === side) return;
  side = next;
  turnFrom = angle; // halfway through another turn: go on from there
  turnStart = now;
}
// All the way round, to look the same way again.
function spin() {
  turnFrom = (side < 0 ? Math.PI : 0) + 2 * Math.PI;
  angle = turnFrom;
  turnStart = performance.now();
}

// Redraws what is on the canvas in thin vertical strips, each where the turning sheet puts it.
function drawTurn(now) {
  const target = side < 0 ? Math.PI : 0, p = reducedMotion.matches ? 1 : (now - turnStart) / TURN_MS;
  angle = p >= 1 ? target : turnFrom + (target - turnFrom) * turnEase(p);
  if (p >= 1) return;
  const W = canvas.width, H = canvas.height, unit = W / STAGE_W, ground = H - 2 * unit, step = 1; // wider strips look like a comb
  sheetCopy.width = W; sheetCopy.height = H;
  sheetCopy.getContext('2d').drawImage(canvas, 0, 0);
  ctx.clearRect(0, 0, W, H);
  const strips = [];
  for (let sx = 0; sx < W; sx += step) {
    const a = paper((sx - W / 2) / unit, angle, side), b = paper((sx + step - W / 2) / unit, angle, side);
    strips.push({ sx, x: Math.min(a.x, b.x) * unit + W / 2, w: Math.abs(b.x - a.x) * unit + 0.8, k: a.k, z: a.z });
  }
  strips.sort((a, b) => b.z - a.z); // far ones first
  for (const s of strips) ctx.drawImage(sheetCopy, s.sx, 0, step, H, s.x, ground - ground * s.k, s.w, H * s.k);
  ctx.globalCompositeOperation = 'source-atop'; // seen from the side it gets less light
  ctx.fillStyle = `rgba(20, 16, 40, ${0.3 * Math.abs(Math.sin(angle))})`;
  ctx.fillRect(0, 0, W, H);
  ctx.globalCompositeOperation = 'source-over';
}
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

// Empty units between the top of the cell and the head, so the pet can touch the top of the screen.
function emptyAbove() {
  if (puppet) { const p = puppet.states.idle[0]; return CELL_H - 2 - p.base * puppet.k; }
  if (!img) return 0;
  const c = document.createElement('canvas');
  c.width = CELL_W; c.height = CELL_H;
  const g = c.getContext('2d'), k = Math.min(CELL_W / layout.fw, CELL_H / layout.fh);
  g.drawImage(img, 0, 0, layout.fw, layout.fh, 0, CELL_H - layout.fh * k, layout.fw * k, layout.fh * k);
  const px = g.getImageData(0, 0, CELL_W, CELL_H).data;
  for (let i = 3; i < px.length; i += 4) if (px[i] > 20) return Math.floor(i / 4 / CELL_W);
  return 0;
}

window.pet.onBubbleBelow((on) => cell.classList.toggle('below', on));

// The ball game, a visit or its companions lead the pet, null when it is over. Any of:
// { dir, look: 1 | -1, kick, anim, say, fx, spin, groove, held: the user has the ball, enter, exit: a guest shows up or goes }
let play = null;
window.pet.onPlay((p) => {
  if (p && !play) { wake(); stopWalk(); stopDriving(); flash = null; }
  play = p;
  if (!p) return;
  if (p.kick) {
    const push = p.kick * 12;
    canvas.animate([{ transform: 'translateX(-50%)' }, { transform: `translateX(calc(-50% + ${push}px)) rotate(${p.kick * 9}deg)`, offset: 0.3 }, { transform: 'translateX(-50%)' }],
      { duration: reducedMotion.matches ? 0 : 300, easing: 'ease-out' });
  }
  if (p.anim) playFlash(p.anim);
  if (p.say !== undefined) say(p.say);
  if (p.fx) burst(p.fx);
  if (p.spin) spin();
  if (p.enter || p.exit) { // unfolds and folds like the paper it is
    const open = [{ transform: 'translateX(-50%) scale(0, 1.12)' }, { transform: 'translateX(-50%) scale(1.06, .97)', offset: 0.75 }, { transform: 'translateX(-50%)' }];
    canvas.animate(p.enter ? open : open.reverse(), { duration: reducedMotion.matches ? 0 : 420, easing: 'ease-in-out', fill: 'forwards' });
  }
});

const loadImage = (url) => new Promise((ok, fail) => { const i = new Image(); i.onload = () => ok(i); i.onerror = fail; i.src = url; });
let petLoads = 0;
// What it says when it appears, unless it has its own phrase ("hello" in pet.json).
const HELLO = ['Llegué. ¿Qué rompemos hoy?', 'Tranquilos, ya llegó el talento.', '¿Me extrañaban? Mientan si es necesario.', 'Ya, ¿dónde me siento?', 'Vengo por el puesto de jefe.',
  'Permiso, permiso, persona importante.', 'No toqué nada y ya está fallando.', 'Me pagan por aparecer. Listo, aparecí.', '¿Quién pidió refuerzos?', 'Bonito escritorio. Ahora es mío.',
  'Prometo portarme bien hasta el almuerzo.', 'Esta vez sí leí el manual. Mentira.', 'Hola. Vengo con hambre y opiniones.', 'Llegué tarde, pero llegué con estilo.'];
const HELLO_JOIN = ['¿Aquí es la junta?', 'Me dijeron que había comida.', 'Vengo a hacer bulto.'];
window.pet.onPet(async (p) => {
  const turn = ++petLoads;
  let next;
  try { next = await loadImage(p.sheetUrl); } catch { return say(`No pude cargar ${p.name}`); }
  if (turn !== petLoads) return; // another one was chosen meanwhile
  const still = movedByApp(p);
  puppet = still ? makePuppet(next, p.art, p.json) : null;
  if (still && !puppet) say(`No encontré ningún dibujo en ${p.name}`, true);
  else if (p.picked === 'upgrade') say('Miren cómo camino ahora.');
  else if (p.picked && p.json && typeof p.json.hello === 'string' && p.json.hello.trim()) say(p.json.hello.trim().slice(0, 120));
  else if (p.picked) say(any(p.picked === 'join' ? [...HELLO, ...HELLO_JOIN] : HELLO));
  layout = resolveLayout(next.naturalWidth, next.naturalHeight, p.json);
  img = still ? null : next;
  anim = null; drawn = '';
  heads = new Map(); resting = null; // other heads
  window.pet.headroom(emptyAbove());
});

window.pet.onScale(({ scale, min, max }) => {
  sizeInput.min = Math.round(min * 100);
  sizeInput.max = Math.round(max * 100);
  sizeInput.value = Math.round(scale * 100);
  applyScale(scale);
});

// Size bar: the whole window takes clicks while it is open.
window.pet.onSizer(() => {
  panelOpen = true;
  sizer.hidden = false;
  say(null);
  window.pet.setIgnore(false);
});
sizeInput.addEventListener('input', () => {
  const scale = sizeInput.value / 100;
  applyScale(scale);
  window.pet.setScale(scale);
});
document.getElementById('size-done').addEventListener('click', () => {
  panelOpen = false;
  sizer.hidden = true;
  over = false;
  window.pet.setIgnore(true);
  window.pet.scaleDone();
});

window.pet.onWander((on) => { wanderOn = on; if (!on) stopWalk(); });

// A few bubbles in a row, shown even if the bubble option is off.
// The user is typing: works along. It is not an AI, so the mood (work or relaxed) stays as it was.
let typing = false, typingEnds = -Infinity;
window.pet.onTyping((on) => { typing = on; if (!on) typingEnds = performance.now(); if (on) { flash = null; stopWalk(); } });
const typesAlong = (now) => typing || now - typingEnds < 1200; // a short pause to think is still typing

window.pet.onPetReaction((r) => { petReaction = r; });

// Emoji floating up from the pet's head (pointer-events: none, removed when done).
function burst(fx) {
  if (!fx) return;
  const r = cell.getBoundingClientRect();
  for (let i = 0; i < 7; i++) {
    const el = document.createElement('span');
    el.className = 'fx';
    el.textContent = fx;
    el.style.left = `${r.left + r.width / 2 + rand(-r.width / 3, r.width / 3)}px`;
    el.style.top = `${r.top + r.height * 0.25}px`;
    el.style.animationDelay = `${i * 90}ms`;
    el.style.setProperty('--drift', `${rand(-25, 25)}px`);
    el.addEventListener('animationend', () => el.remove());
    document.body.appendChild(el);
  }
}

function registerClick() {
  const now = performance.now();
  clicks = clicks.filter((t) => now - t < PET_WINDOW_MS).concat(now);
  if (clicks.length < PET_CLICKS) return;
  clicks = [];
  stopWalk();
  playFlash(petReaction.anim);
  burst(petReaction.fx);
}

window.pet.onBubble((on) => { bubbleOn = on; if (!on) say(null); });

window.pet.onSay((text) => { if (base !== 'waiting' && !asleep) say(text); }); // news of the app itself: a question of the AI goes first
window.pet.onEvent((a) => {
  lastEvent = performance.now();
  stopWalk();
  if (a.text || (a.base && a.base !== 'idle')) wake();
  if (friday && a.text) {
    if (a.text === '¡Listo!') a.text = any(FRI.done);
    else if (a.text.startsWith('Editando') && Math.random() < 0.3) a.text += '… un viernes. Valiente.';
  }
  if (base === 'waiting' && a.base && a.base !== 'waiting' && a.text === undefined) say(null); // answered: the question goes away
  if (a.base) base = a.base;
  if (a.base && a.text !== undefined) flash = null; // something new started: don't keep showing the last gesture
  if (a.flash) playFlash(a.flash);
  if (a.text !== undefined) say(a.text);
});

function stopWalk() {
  if (!walk) return;
  walk = null;
  window.pet.dragEnd(); // clamp + save where it stopped
}

// ---- Click the pet to drive it: arrows move, space does its gag, Esc or clicking elsewhere lets go.
const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
const held = new Set();
let driving = false, driveHint = true, driveFacing = 1, driveX = 0, driveY = 0;

function startDriving() {
  if (driving || panelOpen) return;
  stopWalk();
  driving = true;
  canvas.classList.add('driving');
  window.pet.drive(true);
  if (driveHint) say('Flechas: moverme. Espacio: mi gracia. Esc: soltarme', true);
  driveHint = false;
}
function stopDriving() {
  if (!driving) return;
  driving = false;
  held.clear();
  canvas.classList.remove('driving');
  window.pet.dragEnd(); // clamp + save where it stopped
  window.pet.drive(false);
}
window.addEventListener('blur', stopDriving);
document.addEventListener('keydown', (e) => {
  if (!driving) return;
  if (e.key === 'Escape') stopDriving();
  else if (ARROWS[e.key]) held.add(e.key);
  else if (e.key === ' ' && !e.repeat) playFlash('jumping');
  else return;
  e.preventDefault();
});
document.addEventListener('keyup', (e) => held.delete(e.key));

function driveStep(dt) {
  if (!driving || drag || !held.size) { driveX = driveY = 0; return; }
  let x = 0, y = 0;
  for (const key of held) { x += ARROWS[key][0]; y += ARROWS[key][1]; }
  if (x) driveFacing = x;
  driveX += (x * DRIVE_SPEED * dt) / 1000;
  driveY += (y * DRIVE_SPEED * dt) / 1000;
  const dx = Math.trunc(driveX), dy = Math.trunc(driveY);
  driveX -= dx; driveY -= dy;
  if (dx || dy) window.pet.wanderStep(dx, dy);
}

// In turns, in random order: every gesture gets seen before any comes back.
let fidgets = [], fidgetsAlone = false;
function nextFidget() {
  const alone = !working();
  if (!fidgets.length || alone !== fidgetsAlone) fidgets = (alone ? FIDGETS_ALONE : FIDGETS).map((f) => [Math.random(), f]).sort((a, b) => a[0] - b[0]).map(([, f]) => f);
  fidgetsAlone = alone;
  return fidgets.pop();
}

// While idle: now and then a small gesture, or (if enabled) a walk across the screens.
function idleLife(now, dt) {
  const pointed = over && now - cursorMoved < 3000; // a mouse left lying there doesn't stop it
  const free = base === 'idle' && !flash && !drag && !panelOpen && !pointed && !driving && !play && !asleep && !typesAlong(now);
  if (!free) { stopWalk(); return; }
  if (walk) {
    if (now > walk.until) { stopWalk(); nextIdleMove = now + rand(5000, 12000); return; }
    walkCarry += (walk.dir * walk.speed * dt) / 1000;
    const step = Math.trunc(walkCarry);
    if (step) { walkCarry -= step; window.pet.wanderStep(step); }
    return;
  }
  if (now < nextIdleMove) return;
  nextIdleMove = now + (friday ? rand(5000, 10000) : rand(8000, 18000));
  if (wanderOn && !working() && Math.random() < 0.6) walk = { dir: Math.random() < 0.5 ? 1 : -1, speed: rand(...STROLL), until: now + rand(2000, 5000) };
  else if (friday && Math.random() < 0.6) { playFlash('jumping'); burst('🎶'); }
  else playFlash(nextFidget());
}

function wanted(now) {
  if (hang && !hang.free) return 'idle';
  if (play && play.dir) return play.dir > 0 ? 'running-right' : 'running-left';
  if (walk) return walk.dir > 0 ? 'running-right' : 'running-left';
  if (asleep) return 'idle';
  if (flash && now < flashUntil) return flash;
  flash = null;
  if (held.size) return driveFacing > 0 ? 'running-right' : 'running-left';
  if (base !== 'idle' && now - lastEvent > (base === 'running' ? IDLE_AFTER_MS : ALONE_MS)) { base = 'idle'; say(null); }
  if (base === 'idle' && !play && !driving && typesAlong(now)) return 'running';
  return play ? 'idle' : base;
}

function loop() {
  const now = performance.now(); // one clock, whoever calls: that of requestAnimationFrame runs a little behind
  idleLife(now, Math.min(now - lastTick, 100));
  driveStep(Math.min(now - lastTick, 100));
  hangStep(now, (now - lastTick) / 1000);
  lastTick = now;
  const name = wanted(now);
  if (name !== anim) { anim = name; frame = 0; frameStart = animStart = now; }
  face(now);
  if (window.devicePixelRatio !== dpr) applyScale(petScale); // moved to a screen with other scaling
  const d = STATES[anim].durations;
  while (now - frameStart >= d[frame]) { frameStart += d[frame]; frame = (frame + 1) % d.length; }
  snore(now);
  // Every frame of the screen only in the hand or turning around. Otherwise, when something changes, at most 30 times per second.
  const smooth = hang || now - turnStart < TURN_MS + 50;
  if (smooth) requestAnimationFrame(loop);
  else setTimeout(loop, walk || held.size ? 16 : 33); // 16: its window moves from here
  const next = smooth ? '' : look(now);
  if (!smooth && (next === drawn || now - drawnAt < 28)) return;
  drawn = next; drawnAt = now;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.save();
  moodTransform(now);
  hangTransform(now);
  if (puppet) drawPuppet(now - animStart, now);
  else if (img && layout) {
    const row = STATES[anim].row < layout.rows ? STATES[anim].row : 0;
    const col = asleep ? 0 : frame % layout.cols;
    const unit = canvas.width / STAGE_W, k = Math.min(CELL_W / layout.fw, CELL_H / layout.fh) * unit; // no stretching
    const dw = layout.fw * k, dh = layout.fh * k;
    ctx.drawImage(img, col * layout.fw, row * layout.fh, layout.fw, layout.fh, (canvas.width - dw) / 2, canvas.height - dh, dw, dh);
    if (hat) wearHat(img, col * layout.fw, row * layout.fh, layout.fw, layout.fh, img, (canvas.width - dw) / 2, canvas.height - dh, k, layout.fw / 2, layout.fh);
  }
  ctx.restore();
  if (angle !== (side < 0 ? Math.PI : 0)) drawTurn(now);
}
requestAnimationFrame(loop);

// Clicks pass through the window except over the pet's visible pixels.
function opaqueAt(clientX, clientY) {
  const r = canvas.getBoundingClientRect();
  const x = Math.floor((clientX - r.left) * canvas.width / r.width), y = Math.floor((clientY - r.top) * canvas.height / r.height);
  if (x < 0 || y < 0 || x >= canvas.width || y >= canvas.height) return false;
  return ctx.getImageData(x, y, 1, 1).data[3] > 20;
}

function setOver(value) {
  if (value === over) return;
  over = value;
  window.pet.setIgnore(!over);
  const now = performance.now();
  if (over && !flash && !play && !asleep && base === 'idle' && now - lastHover > 3000) { lastHover = now; playFlash('waving'); }
}

// Main tells where the mouse is (see watchCursor): the window itself gets no mouse events while clicks go through it.
let cursorMoved = -Infinity, cursorAt = '';
window.pet.onCursor(({ x, y }) => {
  if (cursorAt !== `${x},${y}`) cursorMoved = performance.now();
  cursorAt = `${x},${y}`;
  if (drag || panelOpen) return;
  if (play && play.held) { setOver(false); window.pet.setIgnore(true); return; } // the hand with the ball comes first
  setOver(opaqueAt(x, y));
  window.pet.setIgnore(!over); // said every time, so it can never stay out of step
});

canvas.addEventListener('contextmenu', (e) => { e.preventDefault(); stopDriving(); window.pet.openMenu(); });

canvas.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  if (asleep) wake(true);
  canvas.setPointerCapture(e.pointerId);
  canvas.classList.add('dragging');
  drag = { offX: e.clientX, offY: e.clientY, startX: e.screenX, startY: e.screenY, lastX: e.screenX, lastAt: performance.now(), moved: false };
});
canvas.addEventListener('pointermove', (e) => {
  if (!drag) return;
  if (!e.buttons) return endDrag(); // the release was never seen
  const now = performance.now();
  if (!drag.moved && Math.abs(e.screenX - drag.startX) + Math.abs(e.screenY - drag.startY) > 4) {
    drag.moved = true;
    const r = canvas.getBoundingClientRect(), k = canvas.width / r.width;
    hang = { x: (drag.offX - r.left) * k, y: (drag.offY - r.top) * k, angle: hang ? hang.angle : 0, speed: 0, pull: 0, since: now, movedAt: now, free: 0 };
    flash = null;
  }
  if (drag.moved && now - drag.lastAt >= 8) {
    hang.pull += ((e.screenX - drag.lastX) / (now - drag.lastAt) * 1000 - hang.pull) * 0.5;
    hang.movedAt = drag.lastAt = now; drag.lastX = e.screenX;
  }
  window.pet.dragMove(e.screenX - drag.offX, e.screenY - drag.offY);
});
function endDrag() {
  if (!drag) return;
  drag = null;
  if (hang) hang.free = performance.now();
  canvas.classList.remove('dragging');
  window.pet.dragEnd();
}
canvas.addEventListener('lostpointercapture', endDrag); // e.g. the PC was locked while dragging
canvas.addEventListener('pointerup', (e) => {
  if (!drag) return;
  const wasClick = !drag.moved;
  endDrag();
  if (!panelOpen) setOver(opaqueAt(e.clientX, e.clientY));
  if (wasClick) { startDriving(); registerClick(); }
});

// The pet's phrases: checked twice a minute, each minute at most once; only shown with the bubble on.
let lastClockMinute = '', phrases = [];
window.pet.onPhrases((list) => { phrases = list; });
setInterval(() => {
  const now = new Date(), key = now.toDateString() + now.getHours() + ':' + now.getMinutes();
  if (key === lastClockMinute || base === 'waiting') return; // a pending question to the user comes first
  lastClockMinute = key;
  let msg = window.PetClock.clockMessage(now, phrases);
  if (asleep && !(msg && msg.fixed)) return;
  if (friday && !(msg && msg.fixed)) msg = Math.random() < 1 / 10 ? { text: any(FRI.phrases) } : null;
  if (!msg || (!msg.fixed && base !== 'idle')) return; // random ones don't talk over Claude's work
  wake();
  if (bubbleOn) playFlash(msg.fixed ? 'jumping' : 'waving');
  say(msg.text);
}, 30000);
