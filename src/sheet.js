// Turns a sheet drawn by an AI into clean poses, one per cell. Used by the pet and to check an upload before keeping it.
(function (root) {
  const SHEETS = Object.values(root.PetMotion.SHEETS), { removeBackground, countRows, clearGridLines, cutCells, halfWalk } = root.PetPoses;

  // grid: { cols, rows }, or the one of SHEETS that fits: the drawing is trusted, not pet.json (a new sheet may be dropped in an older pet's folder).
  // -> { grid, cells, bad, half }; bad: numbers of the poses that are missing or cut; half: its walk of 8 is really one of 4, repeated.
  function cutSheet(image, grid) {
    const c = document.createElement('canvas');
    const shrink = Math.min(1, 2400 / Math.max(image.naturalWidth, image.naturalHeight)); // phone photos
    c.width = Math.round(image.naturalWidth * shrink); c.height = Math.round(image.naturalHeight * shrink);
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(image, 0, 0, c.width, c.height);
    const px = g.getImageData(0, 0, c.width, c.height).data;
    removeBackground(px, c.width, c.height);
    if (!grid) { const n = countRows(px, c.width, c.height, SHEETS.map((s) => s.rows)); grid = SHEETS.find((s) => s.rows === n); }
    const { cols, rows } = grid;
    clearGridLines(px, c.width, { cols, rows, fw: c.width / cols, fh: c.height / rows });
    const cuts = cutCells(px, c.width, c.height, cols, rows), half = !!grid.poses && halfWalk(grid.poses['running-right'].map((i) => cuts[i]));
    const cells = cuts.map((cut) => {
      if (!cut) return null;
      const pose = document.createElement('canvas');
      pose.width = cut.w; pose.height = cut.h;
      pose.getContext('2d').putImageData(new ImageData(cut.data, cut.w, cut.h), 0, 0);
      return { ...cut, data: null, pose, cx: cut.feet, zoom: 1 };
    });
    return { grid, cells, half, bad: cells.map((p, i) => (!p || p.clipped ? i + 1 : 0)).filter(Boolean) };
  }

  // Codex sheets play as they are; sheets drawn by an AI (chromaKey) are held and moved by the app.
  function movedByApp({ art, json }) {
    const key = json && json.chromaKey;
    return art !== 'sheet' || (typeof key === 'string' && key.toUpperCase() === '#FF00FF');
  }

  // Still poses -> { states: {state: [pose]}, k, mirrorLeft }. Each pose is a cut-out canvas.
  function makePuppet(image, art, json) {
    const { grid: sheet, cells, half } = cutSheet(image, art === 'poses' ? null : { cols: 8, rows: 9 });
    const first = cells.find(Boolean);
    if (!first) return null;
    const states = {};
    for (const [name, st] of Object.entries(root.PetLayout.STATES)) {
      let pick = art === 'poses' ? sheet.poses[name] : st.durations.map((_, i) => st.row * 8 + i);
      // AI walk rows repeat one stride with small errors: one clean pose looks better than the flicker.
      if (art === 'sheet' && name.startsWith('running-')) pick = pick.slice(0, 1);
      if (half && name.startsWith('running-')) pick = pick.slice(0, 4); // at the pace of a walk of 4
      states[name] = pick.map((i) => cells[i]).filter(Boolean);
      if (name.startsWith('running-') && pick.length > 6) { const good = states[name].filter((p) => !p.clipped); if (good.length >= 6) states[name] = good; } // long walk: a spoiled frame is not missed
      if (!states[name].length) states[name] = [first];
    }
    // Walk frames line up by the torso and share one height: small AI size errors would look like trembling.
    const going = states['running-right'], heights = going.map((p) => p.bodyH).sort((a, b) => a - b), mid = heights[heights.length >> 1];
    for (const p of art === 'poses' ? going : []) {
      p.cx = p.torso;
      if (Math.abs(mid / p.bodyH - 1) < 0.15) p.zoom = mid / p.bodyH;
    }
    const ref = states.idle[0];
    // Held: the spoiled ones are skipped, and they line up by the torso.
    const grabbed = (sheet.grabbed || []).map((i) => cells[i]).filter((p) => p && !p.clipped);
    for (const p of grabbed) p.cx = p.torso;
    // One scale (k) for every pose, so the character never grows or shrinks between gestures.
    return { states, grabbed: grabbed.length ? grabbed : null, move: json.move, k: Math.min(165 / ref.bodyH, 184 / ref.w), mirrorLeft: art !== 'sheet' };
  }

  root.PetSheet = { cutSheet, makePuppet, movedByApp };
})(this);
