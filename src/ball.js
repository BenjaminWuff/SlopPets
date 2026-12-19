// Draws the ball game over the whole screen (clicks go through it) and tells main where the pets go.
// Only what changes is painted: the ball is a small picture that moves, the field just has the sparks.
const field = document.getElementById('field'), ballAt = document.getElementById('ball'), shade = document.getElementById('shade');
const sparks = field.getContext('2d'), small = ballAt.getContext('2d');
let g = sparks;
const INK = '#2b2522', TAU = Math.PI * 2;
const CONFETTI = ['#1e5bc6', '#ffd54a', '#e4572e', '#2fb67c'];
const between = (a, b) => a + Math.random() * (b - a);
const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

let game = null, bits = [], squash = 0, last = 0;

// { kind: 'dust' | 'star' | 'paper' | 'ring' | 'hit', life in seconds, … }
const add = (bit) => bits.push({ vx: 0, vy: 0, turn: 0, rot: 0, age: 0, ...bit });

function effects(e) {
  const { x, y, r } = game.ball;
  if (e.type === 'bounce') {
    squash = e.power;
    if (e.power > 0.3) for (const side of [-1, 1]) for (let i = 0; i < 2; i++)
      add({ kind: 'dust', x: x + side * r * 0.5, y: game.floor - 2, vx: side * between(30, 90), vy: -between(10, 35), size: r * between(0.18, 0.32), life: 0.4 });
  } else if (e.type === 'kick') {
    squash = -0.8;
    add({ kind: 'hit', x: e.x, y: e.y, size: r * 1.5, life: 0.22, rot: between(0, 1) });
  } else if (e.type === 'pop') {
    add({ kind: 'ring', x, y, size: r * 2.6, life: 0.35 });
    for (let i = 0; i < (calm ? 0 : 26); i++) {
      const a = between(0, TAU), v = between(90, 360);
      add({ kind: i % 5 ? 'paper' : 'star', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 140, rot: a, turn: between(-9, 9),
        size: r * between(0.32, 0.55), color: i % 5 ? CONFETTI[i % 4] : '#ffd54a', life: between(0.7, 1.15) });
    }
  }
}

function star(size, points = 5, inner = 0.45) {
  g.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const a = (i * Math.PI) / points - Math.PI / 2, d = i % 2 ? size * inner : size;
    g.lineTo(Math.cos(a) * d, Math.sin(a) * d);
  }
  g.closePath();
}

function drawBit(b) {
  const p = b.age / b.life;
  g.save();
  g.translate(b.x, b.y);
  g.globalAlpha = p < 0.6 ? 1 : (1 - p) / 0.4;
  if (b.kind === 'dust') {
    g.globalAlpha = 0.55 * (1 - p); g.fillStyle = '#cfc6bb';
    g.beginPath(); g.arc(0, 0, b.size * (1 + p), 0, TAU); g.fill();
  } else if (b.kind === 'ring') {
    g.lineWidth = 5 * (1 - p); g.strokeStyle = '#ffffff';
    g.beginPath(); g.arc(0, 0, b.size * (0.4 + 0.8 * Math.sqrt(p)), 0, TAU); g.stroke();
  } else if (b.kind === 'hit') {
    g.rotate(b.rot); g.scale(0.6 + 0.6 * p, 0.6 + 0.6 * p);
    g.fillStyle = '#ffd54a'; g.strokeStyle = INK; g.lineWidth = 2; g.lineJoin = 'round';
    star(b.size, 8, 0.55); g.fill(); g.stroke();
  } else {
    g.rotate(b.rot); g.fillStyle = b.color; g.strokeStyle = INK; g.lineWidth = 1;
    if (b.kind === 'star') { star(b.size); g.fill(); g.stroke(); }
    else { g.scale(1, Math.cos(b.rot * 2)); g.fillRect(-b.size / 2, -b.size / 3, b.size, b.size * 0.66); } // flutters
  }
  g.restore();
}

// A football: white, dark patches that roll, and light that stays put.
function drawBall() {
  const { x, y, r, spin, vy } = game.ball;
  let grow = game.left < 2.5 && !calm ? 1 + 0.07 * Math.sin(game.left * 22) : 1; // about to burst
  if (game.phase === 'pop') grow = 1 + 0.35 * Math.sin(Math.min(game.time / 0.22, 1) * Math.PI / 2);

  const height = Math.max(game.floor - r - y, 0), near = Math.max(1 - height / 320, 0.15);
  shade.style.opacity = 0.28 * near;
  shade.style.transform = `translate(${x - r}px, ${game.floor - 1 - r * 0.18}px) scale(${0.5 + 0.5 * near})`;
  ballAt.style.transform = `translate(${x - 2 * r}px, ${y - 2 * r}px)`;

  g = small;
  g.clearRect(0, 0, 4 * r, 4 * r);
  g.save();
  g.translate(2 * r, 3 * r);
  const stretch = squash ? -0.24 * squash : Math.min(Math.abs(vy) / 9000, 0.08);
  g.scale((1 - stretch * 0.8) * grow, (1 + stretch) * grow);
  g.translate(0, -r);
  g.save();
  g.beginPath(); g.arc(0, 0, r, 0, TAU); g.fillStyle = '#ffffff'; g.fill(); g.clip();
  g.rotate(spin);
  g.fillStyle = INK; g.strokeStyle = INK; g.lineWidth = r * 0.09; g.lineJoin = 'round';
  const at = (a, d) => [Math.cos(a) * d * r, Math.sin(a) * d * r];
  g.beginPath(); for (let i = 0; i < 5; i++) g.lineTo(...at((i * TAU) / 5, 0.36)); g.closePath(); g.fill();
  for (let i = 0; i < 5; i++) {
    const a = (i * TAU) / 5;
    g.beginPath(); g.moveTo(...at(a, 0.36)); g.lineTo(...at(a, 0.74)); g.stroke();
    g.beginPath(); g.moveTo(...at(a, 0.7)); g.lineTo(...at(a + 0.34, 0.86)); g.lineTo(...at(a + 0.3, 1.1)); g.lineTo(...at(a - 0.3, 1.1)); g.lineTo(...at(a - 0.34, 0.86)); g.closePath(); g.fill();
    g.beginPath(); g.moveTo(...at(a + 0.34, 0.86)); g.lineTo(...at(a + TAU / 5 - 0.34, 0.86)); g.stroke();
  }
  g.restore();
  const light = g.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.1, 0, 0, r);
  light.addColorStop(0, 'rgba(255,255,255,.55)'); light.addColorStop(0.45, 'rgba(255,255,255,0)'); light.addColorStop(1, 'rgba(20,16,40,.32)');
  g.fillStyle = light; g.strokeStyle = INK; g.lineWidth = Math.max(r * 0.12, 1.5);
  g.beginPath(); g.arc(0, 0, r, 0, TAU); g.fill(); g.stroke();
  g.restore();
  g = sparks;
}

function frame(now) {
  let left = Math.min((now - last) / 1000, 0.1);
  last = now;
  const dt = left;
  let kick = 0, who = -1, popped = false;
  while (left > 0) { // small steps: same game on slow and fast screens
    for (const e of game.step(Math.min(left, 1 / 120))) {
      effects(e);
      if (e.type === 'kick') { kick = e.dir; who = e.who; }
      if (e.type === 'pop') popped = true;
    }
    left -= 1 / 120;
  }
  squash = Math.abs(squash) < 0.05 ? 0 : squash * Math.exp(-dt * 14);
  for (const b of bits) {
    g.clearRect(b.x - b.size * 2.5, b.y - b.size * 2.5, b.size * 5, b.size * 5);
    b.age += dt; b.x += b.vx * dt; b.y += b.vy * dt; b.rot += b.turn * dt;
    if (b.kind === 'paper' || b.kind === 'star') { b.vy += 620 * dt; b.vx *= 1 - 1.5 * dt; }
  }
  bits = bits.filter((b) => b.age < b.life);

  document.body.classList.toggle('held', game.phase === 'held');
  if (game.phase !== 'gone' && game.phase !== 'over') drawBall(); else ballAt.hidden = shade.hidden = true;
  bits.forEach(drawBit);
  const best = Math.max(...game.pets.map((p) => p.kicks));
  window.pet.ballStep({ pets: game.pets.map((p, i) => ({ x: p.x, y: p.y, dir: p.dir, look: p.look, kick: i === who ? kick : 0, kicks: p.kicks })), won: popped && game.kicks > 0 ? game.pets.findIndex((p) => p.kicks === best) : -1, ball: { x: game.ball.x, y: game.ball.y, r: game.ball.r, live: game.phase === 'play' }, held: game.phase === 'held', over: game.phase === 'over' });
  if (game.phase !== 'over') requestAnimationFrame(frame);
}

window.pet.onBall((world) => {
  const dpr = window.devicePixelRatio || 1;
  field.width = Math.round(innerWidth * dpr); field.height = Math.round(innerHeight * dpr);
  g.scale(dpr, dpr);
  ballAt.width = ballAt.height = Math.ceil(4 * world.r * dpr);
  ballAt.style.width = ballAt.style.height = `${4 * world.r}px`;
  small.scale(dpr, dpr);
  shade.style.width = `${2 * world.r}px`; shade.style.height = `${0.36 * world.r}px`;
  game = window.PetGame.createGame({ w: innerWidth, ...world });
  last = performance.now();
  requestAnimationFrame(frame);
});
window.pet.onBallDrop((i) => game && game.drop(i));
window.pet.onBallStop(() => game && game.pop());
window.pet.onBallTake((x, y) => { hand = []; game && game.take(x, y); });

// The ball follows the mouse; pressing and letting go throws it as fast as the hand was moving.
let hand = [], pressed = false;
document.addEventListener('pointermove', (e) => {
  if (!game || game.phase !== 'held') return;
  const now = performance.now();
  hand = hand.filter((h) => now - h.t < 90).concat({ t: now, x: e.clientX, y: e.clientY });
  game.hold(e.clientX, e.clientY);
});
document.addEventListener('pointerdown', (e) => {
  if (!game) return;
  if (game.phase === 'play') { hand = []; game.take(e.clientX, e.clientY); } // caught (main only lets clicks in near the ball)
  if (game.phase !== 'held') return;
  if (e.button) return game.pop(); // right click: put it away
  pressed = true;
  document.body.classList.add('pressed');
  field.setPointerCapture(e.pointerId);
});
document.addEventListener('pointerup', (e) => {
  if (!game || !pressed) return;
  pressed = false;
  const now = performance.now(), [first] = hand.filter((h) => now - h.t < 90);
  const s = first ? Math.max((now - first.t) / 1000, 0.016) : 1;
  game.release(first ? (e.clientX - first.x) / s : 0, first ? (e.clientY - first.y) / s : 0);
});
