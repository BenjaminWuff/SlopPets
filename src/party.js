// The pets that live together on the screen, without drawing: they line up, do something and go back to where they were.
// step() moves them and says what each one has to do now ({ dir, look, anim, say, fx, spin, groove }).

const HOP = 46, HOP_MS = 450, SPEED = 240; // px, ms, px/s
const hop = (t) => (t > 0 && t < HOP_MS ? HOP * Math.sin((t / HOP_MS) * Math.PI) : 0);
const says = (who, text, rest = {}) => (k) => ({ ...rest, ...(k === who ? { say: text } : {}) });
const all = (what) => () => what;

// n pets; slot(k): place of the k-th, from the left; gap between two.
// A step is { ms, do(k), hop(k, ms) } or { walk(k): x, speed(k) }.
const SCENES = {
  baile(n, { slot, gap, shuffle }) {
    const G = { groove: true }, partner = (k) => ((k ^ 1) < n ? k ^ 1 : k);
    const wave = (at) => ({ ms: 180 * (n - 1) + HOP_MS + 100, do: all(G), hop: (k, t) => hop(t - 180 * at(k)) });
    const together = { ms: 1000, do: all(G), hop: (k, t) => hop(t % 500) };
    const moves = [
      [{ walk: (k) => slot(k) + gap * 0.35 }, { walk: (k) => slot(k) - gap * 0.35 }, { walk: slot }],
      [wave((k) => k), wave((k) => n - 1 - k)],
      [{ walk: (k) => slot(partner(k)) }, together, { walk: slot }], // swap places
      [{ ms: 750, do: all({ ...G, spin: true }) }, together],
    ];
    return [
      { ms: 1900, do: says(0, 'Ya, como lo ensayamos.', { ...G, fx: '🎶' }) },
      ...shuffle(moves).flat(),
      { ms: 2700, do: all({ anim: 'jumping', fx: '🎉' }) },
      { ms: 2200, do: says(n - 1, 'Esto no sale de aquí.') },
    ];
  },
  telefono(n) { // one tells the next, and it gets better every time
    const lines = ['Hay reunión a las cinco.', 'Dicen que hay pizza a las cinco.', 'Dicen que nos pagan en pizza.', 'El jefe se fue a vender pizzas.', 'Que no hay jefe. Y hay pizza.', 'Que ahora el jefe soy yo.', 'Que nos dan el viernes libre.'];
    return [
      ...Array.from({ length: n - 1 }, (_, k) => ({ ms: n > 4 ? 1900 : 2600, do: (j) => (j === k ? { say: lines[k], look: 1 } : j === k + 1 ? { anim: 'review', look: -1 } : {}) })),
      { ms: 2400, do: says(n - 1, '¡NOS SUBEN EL SUELDO!', { anim: 'jumping', fx: '🎉' }) },
      { ms: 2400, do: says(0, 'No. Reunión. A las cinco.') },
      { ms: 2800, do: all({ anim: 'failed' }) },
    ];
  },
  foto: (n) => [
    { ms: 2300, do: says(0, 'Foto grupal. Digan “deadline”.', { look: 1 }) },
    { ms: 1700, do: says(1, '¡DEADLINE!', { anim: 'waving' }) },
    { ms: 1500, do: all({ fx: '📸' }) },
    { ms: 2600, do: (k) => (k === n - 1 ? { anim: 'failed', say: 'Salí con los ojos cerrados.' } : {}) },
    { ms: 2000, do: says(0, 'Perfecta. Se publica.') },
  ],
  domino: (n) => [
    { ms: 2200, do: says(0, 'Permiso, voy pasando.', { look: 1 }) },
    ...Array.from({ length: n - 1 }, (_, j) => ({ ms: 650, do: (k) => (k === j + 1 ? { anim: 'failed', fx: '💥' } : {}) })),
    { ms: 2500, do: all({}) },
    { ms: 2200, do: says(0, 'Ya estaban así cuando llegué.', { look: 1 }) },
  ],
  jefe: (n) => [
    { ms: 1900, do: says(n - 1, '¡VIENE EL JEFE!', { look: 1 }) },
    { ms: 3600, do: all({ anim: 'running' }) },
    { ms: 1900, do: says(0, '…Ya se fue.', { anim: 'review' }) },
    { ms: 2700, do: all({ anim: 'jumping', fx: '🎶' }) },
  ],
  carrera(n, { slot, rnd, run }) {
    const winner = Math.floor(rnd() * n), to = run > 0 ? 1 : -1;
    return [
      { ms: 2100, do: says(0, 'El último arregla los bugs.', { look: to }) },
      { ms: 700, do: all({ look: to }), hop: (k, t) => hop(t) / 3 },
      { walk: (k) => slot(k) + run, speed: (k) => (k === winner ? 420 : 230 + 70 * rnd()) },
      { ms: 2500, do: (k) => (k === winner ? { anim: 'jumping', fx: '🏆' } : { anim: 'failed' }) },
      { ms: 2200, do: says((winner + 1) % n, 'Con viento en contra no vale.') },
    ];
  },
};

// places: [{ x, y }] of each pet; they meet at height y, around x, between left and right, gap apart.
function createParty({ places, x, y, left, right, gap, scene, rnd = Math.random }) {
  const clamp = (v, a, b) => Math.min(Math.max(v, a), b), n = places.length;
  gap = Math.min(gap, (right - left) / (n - 1));
  const width = gap * (n - 1), start = clamp(x - width / 2, left, right - width), slot = (k) => start + k * gap;
  const roomR = right - start - width, roomL = start - left, run = roomR >= roomL ? Math.min(roomR, 320) : -Math.min(roomL, 320);
  const shuffle = (list) => list.map((v) => [rnd(), v]).sort((a, b) => a[0] - b[0]).map(([, v]) => v);
  const line = places.map((p, i) => ({ i, x: p.x, y: p.y, up: 0, dir: 0, home: p })).sort((a, b) => a.x - b.x); // nobody has to cross over
  const home = { home: true, walk: (k) => line[k].home.x };
  const steps = [{ walk: slot }, ...SCENES[scene](n, { slot, gap, shuffle, rnd, run }), home];
  const party = { pets: [...line].sort((a, b) => a.i - b.i), over: false };
  let step = null, t = 0;
  const inwards = (k) => (k < (n - 1) / 2 ? 1 : -1);

  // Returns [{ i, ...what }] for those with something new to do.
  party.step = (dt) => {
    const news = [];
    if (party.over) return news;
    t += dt * 1000;
    if (step && step.walk) {
      let walking = false;
      line.forEach((p, k) => {
        if (p.gone || !p.to) return;
        const dx = p.to.x - p.x, dy = p.to.y - p.y, d = Math.hypot(dx, dy), move = p.speed * dt;
        if (d > move) { p.x += (dx / d) * move; p.y += (dy / d) * move; walking = true; return; }
        p.x = p.to.x; p.y = p.to.y; p.to = null; p.dir = 0;
        news.push({ i: p.i, dir: 0, look: inwards(k) });
      });
      if (walking) return news;
    } else if (step) {
      line.forEach((p, k) => { p.up = step.hop && !p.gone && !p.busy && t < step.ms ? step.hop(k, t) : 0; });
      if (t < step.ms) return news;
    }
    step = steps.shift();
    t = 0;
    if (!step) { party.over = true; return news; }
    const talks = !step.walk && line.some((_, k) => step.do(k).say);
    line.forEach((p, k) => {
      if (p.gone || (p.busy && !step.home)) return;
      if (!step.walk) return news.push({ i: p.i, dir: 0, look: inwards(k), ...(talks ? { say: null } : {}), ...step.do(k) }); // one bubble at a time
      p.to = step.home ? p.home : { x: clamp(step.walk(k), left, right), y };
      const d = Math.hypot(p.to.x - p.x, p.to.y - p.y);
      if (d < 1) return (p.to = null);
      p.speed = step.speed ? step.speed(k) : Math.max(SPEED, d / 2.5); // nobody waits long for one that was far away
      p.dir = Math.sign(p.to.x - p.x) || 1;
      news.push({ i: p.i, dir: p.dir, look: p.dir });
    });
    return news;
  };
  const enough = () => { // one alone doesn't dance
    if (line.filter((p) => !p.gone && !p.busy).length >= 2) return;
    steps.splice(0, Infinity, home);
    step = null;
    for (const p of line) { p.to = null; p.up = 0; }
  };
  // The user took it: it stays there.
  party.drop = (i) => { const p = party.pets[i]; p.gone = true; p.up = 0; enough(); };
  // The AI needs it: it does nothing more, except going back with the others at the end.
  party.busy = (i) => { const p = party.pets[i]; p.busy = true; p.to = null; p.up = 0; enough(); };
  return party;
}

module.exports = { createParty, SCENES };
