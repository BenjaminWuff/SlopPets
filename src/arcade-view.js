// Draws the games of arcade.js over the whole screen and tells main where the pets go. Clicks go through it, except on its panel.
const $ = (id) => document.getElementById(id);
const INFO = {
  rain: ['Lluvia de bugs', 'Muévete con ← → y salta con espacio. Atrapa lo verde: cafés (1) y tickets cerrados (3). Esquiva lo rojo: bugs y reuniones. Tienes 3 vidas.', (n) => `${n} ${n === 1 ? 'punto' : 'puntos'}`],
  hop: ['Salta la barra', 'Salta con espacio los cables, las sillas y al jefe. Cada vez va más rápido. Tienes 3 vidas.', (n) => `${n} ${n === 1 ? 'salto' : 'saltos'}`],
  shots: ['Penales', 'Eres el arquero: muévete con ← → y salta con espacio cuando el círculo tenga una flecha ⬆. Cada tiro es más difícil. Al tercer gol se acaba.', (n) => `${n} ${n === 1 ? 'atajada' : 'atajadas'}`],
};
const KEYS = { ArrowLeft: -1, a: -1, A: -1, ArrowRight: 1, d: 1, D: 1 }, JUMP = [' ', 'ArrowUp', 'w', 'W'];
const FORGOTTEN = 120; // seconds with the panel open: it goes away by itself

let what, world, game = null, best = 0, playing = false, last = 0, waiting = 0, panelAt = null, drawn = new Map(), held = [], jump = false;
const set = (id, text) => { if ($(id).textContent !== text) $(id).textContent = text; };

function panel(title, text, button, record = '') {
  playing = false;
  held = []; jump = false; waiting = 0;
  set('title', title); set('text', text); set('go', button); set('record', record);
  $('panel').hidden = false;
  const { x, y, width, height } = $('panel').getBoundingClientRect();
  panelAt = { x, y, width, height };
  $('go').disabled = true; // the last jump of a game is not a click on "Otra vez"
  setTimeout(() => { $('go').disabled = false; $('go').focus(); }, 500);
}

function go() {
  if (!game || game.over) {
    const pets = game ? game.pets : null, at = (p, i) => (pets ? { ...p, x: pets[i].x, y: pets[i].y, out: pets[i].out } : p);
    drawn.forEach((el) => el.remove()); drawn.clear();
    game = window.PetArcade[what]({ ...world, w: innerWidth, pet: at(world.pet, 0), mates: world.mates.map((m, i) => at(m, i + 1)) });
    if (game.goal) {
      const { x, half, h } = game.goal, post = world.pet.reach;
      Object.assign($('goal').style, { left: `${x - half - post}px`, width: `${2 * (half + post)}px`, top: `${world.floor - h}px`, height: `${h}px` });
      $('goal').hidden = false;
    }
  }
  $('hud').hidden = false;
  $('panel').hidden = true;
  panelAt = null;
  playing = true;
}

function drawThings() {
  const seen = new Set();
  for (const t of game.things) {
    seen.add(t.id);
    let el = drawn.get(t.id);
    if (!el) {
      el = document.createElement('div');
      el.className = `thing art ${t.kind} ${'bad' in t ? (t.bad ? 'bad' : 'good') : ''}`; // its drawing is in arcade.html
      el.style.height = `${2 * t.r * ('bad' in t ? 1.25 : 1)}px`; // those of the rain, a little bigger than what they touch
      $('field').append(el);
      drawn.set(t.id, el);
    }
    el.style.transform = `translate(${t.x}px, ${t.y}px) translate(-50%, -50%) rotate(${t.rot}rad) scale(${t.k || 1})`;
  }
  const at = game.target, ring = $('target');
  ring.hidden = !at;
  if (at) {
    ring.className = at.high ? 'high' : '';
    set('target', at.high ? '⬆' : '');
    Object.assign(ring.style, { width: `${2 * at.r}px`, height: `${2 * at.r}px`, fontSize: `${at.r}px`, transform: `translate(${at.x - at.r}px, ${at.y - at.r}px)` });
  }
  for (const [id, el] of drawn) if (!seen.has(id)) { el.remove(); drawn.delete(id); }
}

// What each pet does about it, for its own window.
const ACTS = { hit: { anim: 'failed', fx: '💥' }, trip: { anim: 'failed', fx: '💥' }, steal: { fx: '☕' }, save: { anim: 'jumping', fx: '🧤' }, goal: { anim: 'failed' }, fail: { anim: 'failed' }, party: { anim: 'jumping', fx: '🎉' } };
function tell(e, acts) {
  if (ACTS[e.type]) acts[e.who] = { ...ACTS[e.type], ...(e.say && { say: e.say }) };
  if (e.type === 'kick') acts[e.who] = { kick: e.dir };
  if (!e.text) return;
  const pop = document.createElement('div');
  pop.className = 'pop';
  pop.textContent = e.text;
  pop.style.left = `${e.x - 12}px`; pop.style.top = `${e.y - 20}px`;
  pop.addEventListener('animationend', () => pop.remove());
  $('field').append(pop);
}

function over(acts) {
  const [title, , count] = INFO[what], record = game.score > best;
  best = Math.max(best, game.score);
  acts[0] = record ? { anim: 'jumping', fx: '🏆' } : { ...acts[0], anim: 'failed' };
  const stolen = game.stolen ? ` Te robaron ${game.stolen === 1 ? 'uno' : game.stolen}.` : '';
  panel(title, `Hiciste ${count(game.score)}.${stolen}`, 'Otra vez', record ? '🏆 ¡Nuevo récord!' : `Tu récord: ${best}`);
}

function frame(now) {
  let left = Math.min((now - last) / 1000, 0.1);
  last = now;
  const acts = {};
  if (playing) {
    while (left > 0 && !game.over) { // small steps: same game on slow and fast screens
      for (const e of game.step(Math.min(left, 1 / 120), { x: held.length ? KEYS[held[held.length - 1]] : 0, jump })) tell(e, acts);
      jump = false;
      left -= 1 / 120;
    }
    drawThings();
    [...$('lives').children].forEach((el, i) => el.classList.toggle('lost', i >= game.lives - game.hits)); set('score', String(game.score)); set('best', `Récord ${Math.max(best, game.score)}`);
    if (game.over) over(acts);
  } else if ((waiting += left) > FORGOTTEN) return window.pet.arcadeStep({ over: true });
  window.pet.arcadeStep({ panel: panelAt, score: game ? game.score : 0, pets: game ? game.pets.map((p, i) => ({ x: p.x, y: p.y, dir: playing ? p.dir : 0, look: p.look, ...acts[i] })) : [] });
  requestAnimationFrame(frame);
}

window.pet.onArcade((sent) => {
  ({ what, best, ...world } = sent);
  const [title, text] = INFO[what];
  $('icon').classList.add({ rain: 'coffee', hop: 'boss', shots: 'gloves' }[what]);
  panel(title, text, 'Jugar', best ? `Tu récord: ${best}` : '');
  last = performance.now();
  requestAnimationFrame(frame);
});
window.pet.onBallDrop((i) => { if (world.mates[i - 1]) world.mates[i - 1].out = true; if (game) game.drop(i); });

const quit = () => window.pet.arcadeStep({ over: true });
$('go').addEventListener('click', go);
$('quit').addEventListener('click', quit);
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') return quit();
  if (!playing) return;
  if (JUMP.includes(e.key)) { if (!e.repeat) jump = true; }
  else if (KEYS[e.key]) { if (!e.repeat) held = held.filter((k) => k !== e.key).concat(e.key); }
  else return;
  e.preventDefault();
});
document.addEventListener('keyup', (e) => { held = held.filter((k) => k !== e.key); });
// The keys go to another app now: wait for the user.
window.addEventListener('blur', () => { if (playing) panel('En pausa', 'Aquí te espero. Tu partida sigue donde quedó.', 'Seguir'); });
