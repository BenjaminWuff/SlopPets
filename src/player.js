// Plays a pet inside a canvas of an app window. pet: what main sends ({ sheetUrl, art, json }).
// player.show(state) repeats one animation; without it, it goes through all of them.
(function (root) {
  const { STATES, resolveLayout, CELL_W, CELL_H, PAD_X, PAD_TOP } = root.PetLayout, { motion, duration } = root.PetMotion, { makePuppet, movedByApp } = root.PetSheet;
  const W = CELL_W + 2 * PAD_X, H = CELL_H + PAD_TOP;
  const TOUR = ['idle', 'waving', 'running-right', 'jumping', 'review', 'running', 'failed', 'waiting'];
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const playing = new Set(), seen = new IntersectionObserver((list) => list.forEach((e) => { e.target.onScreen = e.isIntersecting; }));
  let queue = Promise.resolve(); // one drawing at a time: cutting it takes a moment, and the pets on the screen share the process

  function petPlayer(canvas, pet) {
    let puppet = null, img = null, layout = null, only = null, since = performance.now();
    let turn = Math.floor(Math.random() * TOUR.length), state = still.matches ? 'idle' : TOUR[turn]; // each one starts somewhere else
    const player = { canvas, show(name) { only = STATES[name] ? name : null; state = only || 'idle'; since = performance.now(); } };
    player.ready = queue = queue.then(async () => {
      await new Promise((r) => setTimeout(r, 15));
      const image = await new Promise((ok, fail) => { const i = new Image(); i.onload = () => ok(i); i.onerror = fail; i.src = pet.sheetUrl; });
      if (movedByApp(pet)) puppet = makePuppet(image, pet.art, pet.json);
      else { img = image; layout = resolveLayout(image.naturalWidth, image.naturalHeight, pet.json); }
      if (puppet || img) { playing.add(player); return true; }
    }).catch(() => false);
    const lasts = () => (puppet ? (state === 'idle' || state.startsWith('running-') ? 2000 : duration(state, puppet.states[state].length))
      : Math.max(1, Math.round(1600 / total())) * total());
    const total = () => STATES[state].durations.reduce((a, b) => a + b, 0);

    player.draw = (now) => {
      if (!only && !still.matches && now - since > lasts()) { state = TOUR[++turn % TOUR.length]; since = now; }
      const wide = Math.round(canvas.clientWidth * devicePixelRatio), t = still.matches ? 0 : now - since;
      if (!wide) return;
      if (canvas.width !== wide) { canvas.width = wide; canvas.height = Math.round((wide * H) / W); }
      const g = canvas.getContext('2d'), unit = wide / W;
      g.setTransform(unit, 0, 0, unit, 0, 0);
      g.clearRect(0, 0, W, H);
      if (puppet) {
        const poses = puppet.states[state], m = motion(state, t, poses.length, puppet.move), p = poses[m.i];
        const k = Math.min(puppet.k * p.zoom, (W - 4) / p.w, (H - 4) / p.base), left = Math.min(Math.max(W / 2 - p.cx * k, 2), W - 2 - p.w * k) - W / 2;
        g.translate(W / 2 + m.dx, H - 2 + m.dy - Math.abs(Math.sin(m.rot)) * CELL_W / 4);
        g.rotate(m.rot);
        g.scale(m.sx, m.sy);
        g.drawImage(p.pose, left, -p.base * k, p.w * k, p.h * k);
      } else {
        const { row, durations } = STATES[state], k = Math.min(CELL_W / layout.fw, CELL_H / layout.fh);
        let frame = 0;
        for (let left = t % total(); left >= durations[frame]; frame++) left -= durations[frame];
        g.drawImage(img, (frame % layout.cols) * layout.fw, (row < layout.rows ? row : 0) * layout.fh, layout.fw, layout.fh, (W - layout.fw * k) / 2, H - layout.fh * k, layout.fw * k, layout.fh * k);
      }
    };
    seen.observe(canvas);
    return player;
  }

  let last = 0;
  (function tick(now) {
    requestAnimationFrame(tick);
    if (now - last < 32) return; // 30 per second is enough for these drawings
    last = now;
    for (const p of playing) if (!p.canvas.isConnected) { playing.delete(p); seen.unobserve(p.canvas); } else if (p.canvas.onScreen) p.draw(performance.now());
  })(0);

  root.petPlayer = petPlayer;
})(this);
