// The ball game, without drawing: the user throws the ball and the pets run after it and kick it, whoever gets there first.
// The user can catch it and throw it again; after PLAY_TIME it bursts.
// Units: screen px, y down. step() moves everything and returns what just happened, for the drawing and the pet.
(function (root) {
  const G = 1900, BOUNCE = 0.66;
  const PLAY_TIME = 15; // seconds; the time in the user's hand doesn't count
  const { abs, sqrt, sign, min, max } = Math;

  // world: { w, floor, r: ball radius, from: {x, y}, pet: {x, y: its feet, reach, h, margin} }
  // mates: [{x, y, speed}], the other pets that play, of the same size; speed: px/s
  // reach: from the pet's middle to its nose; margin: how close to the sides the pet's middle may get
  function createGame({ w, floor, r, from, pet, mates = [] }) {
    const wall = max(pet.margin - pet.reach, r); // the ball turns back where the pet can still get it
    const ball = { x: min(max(from.x, wall), w - wall), y: min(max(from.y, r), floor - r), vx: 0, vy: 0, spin: 0, r };
    const pets = [pet, ...mates].map((p, i) => ({ x: min(max(p.x, pet.margin), w - pet.margin), y: p.y, home: p.y > floor - pet.h / 2 ? floor : p.y, /* almost on the floor: it stays there, going up again looks like a mistake */ vy: 0, dir: 0, look: 0, speed: p.speed || 430, wait: 0.25 + i * 0.05, kicks: 0, out: false }));
    const game = { ball, pets, pet: pets[0], kicks: 0, phase: 'held', time: 0, left: PLAY_TIME, floor };
    let rest = 0; // after a kick, until the next one
    const room = pet.x < w / 2 ? 1 : -1;

    // Sends the ball up by lift and down to the floor dist away.
    function launch(dist, lift) {
      lift = min(lift, max(ball.y - r, 30)); // not above the screen
      ball.vy = -sqrt(2 * G * lift);
      ball.vx = dist / (-ball.vy / G + sqrt((2 * max(floor - r - ball.y + lift, 0)) / G));
    }
    // In the user's hand, then thrown with the speed of that hand.
    game.hold = (x, y) => { if (game.phase === 'held') { ball.x = min(max(x, wall), w - wall); ball.y = min(max(y, r), floor - r); } };
    game.take = (x, y) => { if (game.phase === 'play') { game.phase = 'held'; ball.vx = ball.vy = 0; game.hold(x, y); } };
    game.release = (vx, vy) => {
      if (game.phase !== 'held') return;
      const fast = min(1, 2400 / Math.hypot(vx, vy, 1));
      ball.vx = vx * fast; ball.vy = vy * fast;
      game.phase = 'play'; game.thrown = true; pets.forEach((p, i) => { p.wait = 0.25 + i * 0.05; }); // they watch the throw before running
    };

    game.step = (dt) => {
      const events = [];
      game.time += dt;
      const gap = pet.reach + r * 0.6, playing = pets.filter((p) => !p.out), far = (p) => abs(ball.x - p.x);
      for (const p of playing) {
        p.dir = 0;
        if (far(p) > pet.reach * 0.6) p.look = sign(ball.x - p.x); // keeps its eyes on the ball
        if (game.phase === 'gone' || game.phase === 'over' || !game.thrown) p.y += (p.home - p.y) * min(dt * 7, 1); // back up to where the user had it
        else { p.vy += G * dt; p.y = min(p.y + p.vy * dt, floor); if (p.y === floor) p.vy = 0; } // down to the floor, to play
      }
      // The closest one goes for the ball; the others queue at both sides, or they would all be one on top of the other.
      const run = (ready) => {
        const queue = { 1: 0, [-1]: 0 };
        [...playing].sort((a, b) => far(a) - far(b)).forEach((p, rank) => {
          const side = sign(p.x - ball.x) || 1;
          if (rank) queue[side]++;
          const dx = ball.x + side * queue[side] * pet.reach * 1.7 - p.x;
          if (!ready(p) || abs(dx) <= (rank ? pet.reach * 0.3 : gap * 0.8)) return;
          p.dir = sign(dx);
          p.x = min(max(p.x + p.dir * min(p.speed * dt, abs(dx)), pet.margin), w - pet.margin);
        });
      };
      if (game.phase === 'held') { if (game.thrown) run(() => true); return events; } // they want it back: wait under the hand
      if (game.phase === 'play' && (game.left -= dt) <= 0) game.pop();
      ball.vy += G * dt;
      ball.x += ball.vx * dt;
      ball.y += ball.vy * dt;
      ball.spin += (ball.vx * dt) / r;
      if (ball.x < wall || ball.x > w - wall) { ball.x = min(max(ball.x, wall), w - wall); ball.vx *= -0.75; }
      if (ball.y < r) { ball.y = r; ball.vy *= -0.6; }
      if (ball.y > floor - r) {
        ball.y = floor - r;
        const speed = ball.vy;
        ball.vy = speed > 110 ? -speed * BOUNCE : 0;
        ball.vx *= ball.vy ? 0.82 : max(1 - 1.8 * dt, 0);
        if (ball.vy) events.push({ type: 'bounce', power: min(speed / 900, 1) });
      }

      rest -= dt;
      for (const p of playing) p.wait -= dt;
      if (game.phase === 'play') {
        const p = rest <= 0 && floor - ball.y < pet.h * 0.7 && playing.filter((q) => q.wait <= 0 && far(q) <= gap && floor - q.y < 20).sort((a, b) => far(a) - far(b))[0];
        if (p) {
          const dir = sign(ball.x - p.x) || room;
          game.kicks++; p.kicks++;
          ball.y = min(ball.y, floor - r - 2);
          // against the wall it sends the ball back over its head
          const free = dir > 0 ? w - wall - ball.x : ball.x - wall, long = game.kicks % 2 ? 400 : 300;
          launch(free < 150 ? -dir * min(long, w * 0.4) : dir * min(long, free * 0.9), game.kicks % 2 ? 170 : 240);
          events.push({ type: 'kick', who: pets.indexOf(p), dir, x: ball.x - dir * r, y: ball.y });
          p.wait = 0.45; rest = playing.length > 1 ? 0.3 : 0.45;
        }
        run((q) => q.wait <= 0);
      }
      if (game.phase === 'pop' && game.time > 0.22) { game.phase = 'gone'; game.time = 0; events.push({ type: 'pop' }); }
      if (game.phase === 'gone' && game.time > 1.2) game.phase = 'over';
      return events;
    };
    game.drop = (i) => { if (pets[i]) pets[i].out = true; }; // the user took that one
    game.pop = () => { if (['held', 'play'].includes(game.phase)) { game.phase = 'pop'; game.time = 0; } };
    return game;
  }

  if (typeof module === 'object' && module.exports) module.exports = { createGame };
  else root.PetGame = { createGame };
})(this);
