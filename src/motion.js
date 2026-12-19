// Motion made by the app on top of a few still poses, like a paper cut-out: the AI only draws.
(function (root) {
  const { sin, cos, PI, abs, min, max, floor } = Math;

  // Pose sheets asked for in PROMPT.txt, by cell number.
  const SHEETS = {
    24: { cols: 4, rows: 6, grabbed: [20, 21, 22, 23], poses: { // grabbed: hanging from the mouse
      idle: [0, 1], waving: [2], waiting: [3], 'running-right': [4, 5, 6, 7, 8, 9, 10, 11], 'running-left': [4, 5, 6, 7, 8, 9, 10, 11],
      jumping: [12, 13, 14], review: [15], running: [16, 17], failed: [18, 19],
    } },
    // pets created before the 24-pose sheet
    16: { cols: 4, rows: 4, poses: {
      idle: [0, 1], waving: [2], waiting: [3], 'running-right': [4, 5, 6, 7], 'running-left': [4, 5, 6, 7],
      jumping: [8, 9, 10], review: [11], running: [12, 13], failed: [14, 15],
    } },
    12: { cols: 4, rows: 3, poses: {
      idle: [0, 1], 'running-right': [2, 3], 'running-left': [2, 3], waving: [4], jumping: [5, 6],
      running: [7], failed: [8, 9], waiting: [10], review: [11],
    } },
  };

  const STEP = 260; // ms per step; a walk cycle is two
  const ROLL_FRAME = 170; // ms per frame on wheels: slower, or the dust and tracks just flicker
  const SMOOTH = 80; // ms per frame of the 8-frame walk
  // How long each pose stays, and the minimum length of one-shot gestures (ms).
  const HOLD = { waving: 450, jumping: 550, failed: 480, waiting: 1500, running: 900, review: 1000 };
  const ONCE = { waving: 1600, jumping: 2400, failed: 3000, review: 2200 };
  const IDLE_REST = 5000, IDLE_TIC = 1300;
  const GESTURE = { waiting: 4000, running: 3500 }; // normally they last as long as Claude does; this is for showing them off
  const duration = (state, n) => max(ONCE[state] || GESTURE[state] || 1500, n * (HOLD[state] || 0));

  // state, ms since it began, number of poses, move = walk | roll | fly.
  // -> i: pose; dx, dy, rot, sx, sy: transform around the feet (192x208 units).
  function motion(state, t, n, move = 'walk') {
    const m = { i: 0, dx: 0, dy: 0, rot: 0, sx: 1, sy: 1 };
    const wave = (ms) => sin((t / ms) * 2 * PI);
    const squash = (k) => { m.sy *= 1 - k; m.sx *= 1 + k; };
    const going = state.startsWith('running-'), smooth = going && n >= 6, typing = state === 'running' && n === 2;
    let since = t; // time in the current pose

    if (state === 'idle') {
      const cycle = IDLE_REST + IDLE_TIC, c = t % cycle;
      if (n > 1 && c >= IDLE_REST) { m.i = 1 + (floor(t / cycle) % (n - 1)); since = c - IDLE_REST; }
      else since = t < IDLE_REST ? Infinity : c;
      squash(0.012 * wave(2600));
    } else {
      const hold = smooth ? SMOOTH : going && move === 'roll' ? ROLL_FRAME : going ? (2 * STEP) / max(n, 2) : typing ? 170 : ONCE[state] ? duration(state, n) / n : HOLD[state];
      m.i = floor(t / hold) % n;
      since = t % hold;
    }
    if (n > 1 && since < 180 && !going && !typing) squash(0.07 * cos((since / 180) * PI / 2)); // soft pop on pose change

    switch (state) {
      case 'running-right': case 'running-left':
        if (move === 'roll') { m.dy = -1.5 * abs(wave(230)); m.rot = 0.012 * wave(700); } // rattles along the ground
        else if (move === 'fly') m.rot = 0.04;
        else if (smooth) { // two steps drawn in n frames: lowest just after landing, highest before the next one
          m.dy = -2.5 * (1 - cos((t / (SMOOTH * n / 2) - 0.375) * 2 * PI));
          m.rot = 0.015 * sin((t / (SMOOTH * n)) * 2 * PI);
        } else if (n === 4) { // stride, pass, stride, pass: lowest mid-stride, highest mid-pass
          m.dy = -5 * abs(sin(((t - STEP / 4) / STEP) * PI));
          m.rot = 0.03 * cos(((t - STEP / 4) / STEP) * PI);
        } else { // too few frames: waddle to sell the steps
          m.dy = -9 * abs(sin((t / STEP) * PI));
          m.rot = 0.09 * cos((t / STEP) * PI);
        }
        break;
      case 'waving': m.rot = 0.07 * wave(420); break;
      case 'jumping': {
        if (n === 3) { // the gag, as drawn: gets ready, does it, celebrates
          const q = since / 800;
          if (m.i === 0) { squash(0.07 * q); m.dx = 1.5 * q * wave(70); }                     // winds up, trembling
          else if (m.i === 1 && move === 'walk') m.dy = -30 * sin(min(q / 0.7, 1) * PI);       // one big leap
          else if (m.i === 1) m.dx = -16 * sin(min(q / 0.6, 1) * PI) * (1 - q);                // kicks back
          else { m.dy = -(move === 'walk' ? 14 : 5) * abs(sin(q * 2 * PI)); m.rot = 0.04 * sin(q * 4 * PI); } // two happy hops
          break;
        }
        // otherwise: crouch, jump, land; three times
        const p = (t % 800) / 800;
        if (p < 0.2) squash(0.12 * sin((p / 0.2) * PI));
        else if (p < 0.75) { m.dy = -30 * sin(((p - 0.2) / 0.55) * PI); squash(-0.04); }
        else squash(0.09 * sin(((p - 0.75) / 0.25) * PI));
        break;
      }
      case 'failed': // shakes when the pose changes
        if (since < 350) m.dx = 4 * (1 - since / 350) * wave(90);
        break;
      case 'waiting':
        m.rot = 0.035 * wave(2400);
        m.dy = -3 * abs(wave(700));
        break;
      case 'running': // typing like mad
        m.dy = -1.6 * abs(wave(220));
        m.rot = 0.018 * wave(440);
        break;
      case 'review':
        m.rot = 0.05 * wave(2200);
        m.dx = 5 * wave(2200);
        break;
    }
    if (move === 'fly' && state !== 'failed') m.dy += 5 * wave(1700) - 9; // hovers
    return m;
  }

  // Turning around: the drawing is a sheet of paper seen from the front, spinning on its vertical axis.
  // angle: 0 faces right, PI faces left. side: which way the drawing already faces (1 right, -1 left).
  // u: distance from the axis -> where that point is seen (x), its size by perspective (k) and depth (z).
  function paper(u, angle, side) {
    const w = u * side, z = w * sin(angle), k = 600 / (600 + z);
    const bend = 9 * sin(angle) * min((w / 96) ** 2, 1.5); // bows with the air, so it never looks like a flat line
    return { x: (w * cos(angle) + bend) * k, k, z };
  }
  const TURN_MS = 520;
  // 0..1 -> progress: eases in and out, goes a little too far and settles back
  const turnEase = (p) => (p < 0.75 ? 1.07 * (1 - cos((p / 0.75) * PI)) / 2 : 1 + 0.07 * (1 + cos(((p - 0.75) / 0.25) * PI)) / 2);

  // Held by the mouse: hangs from that point like a pendulum. h: { angle, speed }, target: how far back the pull leaves it.
  function swing(h, dt, target) {
    for (let left = min(dt, 0.1); left > 0; left -= 1 / 120) {
      const s = min(left, 1 / 120);
      h.speed += ((target - h.angle) * 95 - h.speed * 5.5) * s;
      h.angle += h.speed * s;
    }
  }
  // Which of its n poses: the fright, then kicking one side and the other, and offended when nobody moves it for a while.
  const grabbedPose = (t, quiet, n) => min(t < 450 ? 0 : quiet > 2200 ? 3 : 1 + floor(t / 190) % 2, n - 1);

  const api = { swing, grabbedPose, motion, duration, SHEETS, paper, turnEase, TURN_MS };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.PetMotion = api;
})(this);
