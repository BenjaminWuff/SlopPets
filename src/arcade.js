// The games where the user drives the pet, without drawing: rain (Lluvia de bugs), hop (Salta la barra) and shots (Penales).
// Units: screen px, y down; sizes and speeds go with h, the height of the pet. A game is:
// { pets: [the user's, ...mates], things: what is drawn, score, over, lives, hits: how many are gone, step(dt, keys) }
// step gives back what just happened: { type, who, say }. keys: { x: -1 | 0 | 1, jump: just pressed }
(function (root) {
  const { abs, sign, min, max, sqrt, sin, PI } = Math;
  const AIR = 0.62, RISE = 1.35; // a jump: seconds in the air, height in h
  // Each game has its level: 0 at the start, 1 is hard, and it goes on up to its own top, where only luck keeps anyone alive for long.
  const LIVES = 3, SAFE = 1.3;   // seconds without losing another life
  const SAYS = {
    bug: ['Funcionaba en mi computador.', 'Eso no es bug, es sorpresa.', '¿Quién subió eso?'],
    meeting: ['Eso pudo ser un correo.', '¿Reunión? ¿Ahora?', 'Estoy en silencio. Por dentro no.'],
    cable: ['¿Quién dejó ese cable ahí?'], chair: ['La silla me atacó primero.'], boss: ['Justo iba a trabajar, jefe.'],
    save: ['¡Atajada!', 'Por aquí no pasa nadie.', 'Ni el viento.'], goal: ['Me dio el sol.', 'El arco es muy grande.', 'Esa era de prueba.'],
  };

  // world: { w, floor, pet: {x, y: its feet, reach, h, margin}, mates: [{x, y, speed, out}], random }
  function stage({ w, floor, pet, mates = [], random = Math.random }) {
    const { h, margin } = pet, g = (8 * RISE * h) / AIR ** 2, inside = (x) => min(max(x, margin), w - margin);
    const pets = [pet, ...mates].map((p) => ({ x: inside(p.x), y: p.y, vy: 0, dir: 0, look: 0, speed: p.speed || 430, out: !!p.out, wait: 0, wants: 0 }));
    let id = 0, safe = 0;
    const game = { pets, things: [], score: 0, over: false, time: 0, lives: LIVES, hits: 0 };
    game.drop = (i) => { if (pets[i]) pets[i].out = true; }; // the user took that one
    const say = (kind) => SAYS[kind][Math.floor(random() * SAYS[kind].length)];
    return {
      game, me: pets[0], h, inside, random, say,
      add: (thing) => { game.things.push({ id: ++id, rot: 0, ...thing }); return game.things[game.things.length - 1]; },
      clean: () => { game.things = game.things.filter((t) => !t.gone); },
      go(p, dir, speed, dt) { p.dir = dir; if (dir) p.look = dir; p.x = inside(p.x + dir * speed * dt); },
      // up with the key (pressed a little early counts too), down to the floor
      jump(p, pressed, dt) {
        p.wants = pressed ? 0.12 : p.wants - dt;
        if (p.wants > 0 && p.y >= floor) { p.vy = -sqrt(2 * g * RISE * h); p.wants = 0; }
        p.vy += g * dt; p.y += p.vy * dt;
        if (p.y >= floor) { p.y = floor; p.vy = 0; }
      },
      tick(dt) { game.time += dt; safe -= dt; },
      hit(kind, events) {
        if (safe > 0) return;
        safe = SAFE;
        game.over = ++game.hits >= LIVES;
        events.push({ type: 'hit', who: 0, say: say(kind) });
      },
    };
  }

  // Coffees and closed tickets are points, bugs and meetings take a life. The mates steal what they can.
  function rain(world) {
    const { w, floor, pet } = world, { game, me, h, inside, random, add, clean, go, jump, tick, hit } = stage(world);
    const r = max(0.17 * h, 15), speed = min(max(0.4 * w, 480), 800);
    let next = 0.4;
    game.stolen = 0;
    game.step = (dt, keys) => {
      const events = [], level = min(game.time / 40, 3.2);
      if (game.over) return events;
      tick(dt);
      if ((next -= dt) <= 0) {
        next = 0.85 / (1 + 1.4 * level) / max(1, w / 1600);
        const bad = random() < min(0.35 + 0.25 * level, 0.8), rare = random() < 0.3;
        // half of them near the pet: standing still doesn't pay
        add({ kind: bad ? (rare ? 'meeting' : 'bug') : rare ? 'ticket' : 'coffee', bad, r, y: -r,
          x: inside(random() < 0.5 ? me.x + (random() - 0.5) * 0.45 * w : random() * w), turn: (random() - 0.5) * 0.35 });
      }
      const v = floor * (0.3 + 0.4 * level);
      go(me, keys.x, speed, dt); jump(me, keys.jump, dt);
      const taken = new Set();
      for (const p of game.pets.slice(1)) {
        if (p.out) continue;
        jump(p, false, dt);
        p.dir = 0;
        if ((p.wait -= dt) > 0) continue;
        const near = (t) => abs(t.x - p.x);
        const [t] = game.things.filter((t) => !t.bad && !taken.has(t) && t.y > floor * 0.35 && near(t) / p.speed < (floor - h / 2 - t.y) / v).sort((a, b) => near(a) - near(b));
        if (!t) continue;
        taken.add(t);
        if (near(t) > pet.reach * 0.4) go(p, sign(t.x - p.x), p.speed, min(dt, near(t) / p.speed));
      }
      for (const t of game.things) {
        t.y += v * dt; t.rot += t.turn * dt;
        const who = game.pets.findIndex((p) => !p.out && abs(t.x - p.x) < pet.reach * 0.75 + r * 0.6 && t.y > p.y - h * 0.95 && t.y < p.y + r);
        if (who >= 0) {
          t.gone = true;
          if (who && t.bad) { game.pets[who].wait = 2; events.push({ type: 'trip', who }); }
          else if (who) { game.stolen++; game.pets[who].wait = 2.5; events.push({ type: 'steal', who }); }
          else if (t.bad) hit(t.kind, events);
          else { game.score += t.kind === 'ticket' ? 3 : 1; events.push({ type: 'good', who, text: t.kind === 'ticket' ? '+3' : '+1', x: t.x, y: t.y }); }
        } else if (t.y > floor - r) t.gone = true;
        if (game.over) break;
      }
      clean();
      return events;
    };
    return game;
  }

  // The pet runs on the taskbar, things come at it: one button, jump.
  const ON_FLOOR = { cable: [0.16, 0.25], chair: [0.29, 0.19], boss: [0.4, 0.26] }; // half their height and width, in h
  function hop(world) {
    const { w, floor, pet } = world, { game, me, h, inside, random, add, clean, jump, tick, hit } = stage(world);
    const spot = inside(0.22 * w), base = max(3.4 * h, 0.28 * w);
    let next = 1;
    game.step = (dt, keys) => {
      const events = [], level = min(game.time / 50, 3.2), v = base * (1 + 1.1 * level);
      if (game.over) return events;
      tick(dt);
      jump(me, keys.jump, dt);
      const dx = spot - me.x; // first to its place
      me.x += sign(dx) * min(abs(dx), 900 * dt);
      me.dir = abs(dx) > 1 ? sign(dx) : 1; me.look = me.dir;
      if (abs(dx) <= 1 && (next -= dt) <= 0) {
        next = max(1 - 0.12 * level, 0.7) + (1.1 * random()) / (1 + 0.6 * level); // always more than a jump
        const kinds = Object.keys(ON_FLOOR), kind = kinds[Math.floor(random() * (game.time < 8 ? 2 : 3))], [r, half] = ON_FLOOR[kind].map((n) => n * h);
        add({ kind, r, half, x: w + half, y: floor - r });
      }
      for (const t of game.things) {
        t.x -= v * dt;
        if (!t.done && abs(t.x - me.x) < t.half * 0.75 + pet.reach * 0.5 && me.y > floor - 1.7 * t.r) { t.done = true; hit(t.kind, events); }
        else if (!t.done && t.x < me.x - t.half - pet.reach) { t.done = true; game.score++; events.push({ type: 'good', who: 0, text: '+1', x: me.x, y: me.y - h }); }
        if (t.x < -t.half) t.gone = true;
      }
      clean();
      return events;
    };
    return game;
  }

  // The goal is at the bottom, seen from the front; a mate shoots from further up. Shot after shot, harder each time, until three go in.
  function shots(world) {
    const { w, floor, pet } = world, { game, me, h, random, say, add, clean, go, jump, tick } = stage(world);
    const r = max(0.15 * h, 13), shooter = game.pets[1], spot = { x: w / 2, y: max(floor - 2.5 * h, 1.1 * h) };
    const goal = game.goal = { x: w / 2, half: min(1.9 * h, w / 2 - pet.margin), h: 1.6 * h }, from = { x: spot.x, y: spot.y + r };
    let taken = 0, phase = 'place', left = 0, flight = 0, aim = null, ball = null;
    const placed = () => abs(me.x - goal.x) <= goal.half;
    game.step = (dt, keys) => {
      const events = [], level = min(taken / 6, 2.2); // harder with every shot
      if (game.over) return events;
      tick(dt);
      jump(me, keys.jump, dt);
      if (!placed()) go(me, sign(goal.x - me.x), 900, dt);
      else { go(me, keys.x, 3.6 * h, dt); me.x = min(max(me.x, goal.x - goal.half), goal.x + goal.half); }
      let ready = true;
      if (shooter && !shooter.out) {
        const dx = spot.x - shooter.x, dy = spot.y - shooter.y, far = Math.hypot(dx, dy), k = min((900 * dt) / (far || 1), 1);
        shooter.x += dx * k; shooter.y += dy * k;
        ready = far < 2;
        shooter.dir = ready || abs(dx) < 2 ? 0 : sign(dx);
      }
      left -= dt;
      if (phase === 'place' && ready && placed() && left <= 0) {
        const side = random() < 0.5 ? -1 : 1, high = random() < 0.45;
        aim = { x: goal.x + side * (0.2 + 0.8 * random()) * (goal.half - r), high, y: floor - h * (high ? 1.25 + 0.12 * random() : 0.15 + 0.35 * random()), hint: random() < 0.75 ? side : -side }; // now and then it looks the other way
        ball = add({ kind: 'ball', r, k: 0.6, ...from });
        phase = 'aim'; left = 0.9 + 0.7 * random();
      } else if (phase === 'aim') {
        if (shooter && left < 0.45) shooter.look = aim.hint;
        if (left <= 0) {
          phase = 'fly'; left = flight = 0.92 / (1 + 0.46 * level); // short enough for a jump made on seeing the arrow to still be up
          events.push({ type: 'kick', who: 1, dir: sign(aim.x - from.x) });
        }
      } else if (phase === 'fly') {
        const p = min(1 - left / flight, 1);
        // where it goes, a moment after the kick, later each time: without it nobody can tell a high one
        if (!game.target && flight - left > min(0.15 + 0.13 * level, flight / 2)) game.target = { x: aim.x, y: aim.y, r: r * 1.5, high: aim.high };
        ball.x = from.x + (aim.x - from.x) * p; ball.y = from.y + (aim.y - from.y) * p - (aim.high ? 0.5 : 0.1) * h * sin(PI * p); // high ones float, low ones come straight
        ball.k = 0.6 + 0.4 * p; ball.rot += 9 * dt;
        if (p === 1) {
          const saved = abs(ball.x - me.x) < pet.reach + r && ball.y > me.y - 1.05 * h && ball.y < me.y + r;
          taken++;
          if (!saved) game.hits++;
          game.target = null;
          if (saved) { game.score++; ball.vx = (sign(ball.x - me.x) || 1) * 3 * h; ball.vy = -4 * h; }
          events.push(...(saved ? [{ type: 'save', who: 0, say: say('save') }, { type: 'fail', who: 1 }] : [{ type: 'goal', who: 0, say: say('goal') }, { type: 'party', who: 1 }]));
          phase = 'after'; left = 1.2;
        }
      } else if (phase === 'after') {
        if (ball.vx) { ball.vy += 12 * h * dt; ball.x += ball.vx * dt; ball.y = min(ball.y + ball.vy * dt, floor - r); ball.rot += 12 * dt; }
        if (left <= 0) {
          ball.gone = true;
          game.over = game.hits >= LIVES;
          phase = 'place'; left = 0.3;
        }
      }
      clean();
      return events;
    };
    return game;
  }

  const ARCADE = { rain, hop, shots };
  if (typeof module === 'object' && module.exports) module.exports = { ARCADE };
  else root.PetArcade = ARCADE;
})(this);
