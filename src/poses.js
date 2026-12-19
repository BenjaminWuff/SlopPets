// Turns a character image or an AI pose sheet into clean cut-outs: no background, one per cell,
// anchored on the body so poses line up even when the AI did not center them.
(function (root) {
  const unmixMagenta = (typeof module === 'object' && module.exports ? require('./chroma') : root.PetChroma).unmixMagenta;

  // AIs asked for magenta sometimes paint a pink or a red one, in the whole sheet or as a box behind each pose.
  const pinkish = (r, g, b) => r - g > 90 && b - g > 15;
  const reddish = (r, g) => r - g > 60; // what a pink box looks like once the magenta is taken out of it
  const median = (list) => list.sort((a, b) => a - b)[list.length >> 1];

  // Erases a pink background from the pixels of start inwards, up to the outline; also what is left of it between arms and legs.
  function erasePink(px, w, h, start, [x0, y0, x1, y1] = [0, 0, w - 1, h - 1], like = pinkish) {
    const seeds = start.filter((p) => px[p * 4 + 3] > 20 && like(px[p * 4], px[p * 4 + 1], px[p * 4 + 2]));
    if (!seeds.length) return;
    const bg = [0, 1, 2].map((c) => median(seeds.map((p) => px[p * 4 + c])));
    const far = (i, r, g, b) => Math.abs(px[i] - r) + Math.abs(px[i + 1] - g) + Math.abs(px[i + 2] - b);
    const gone = new Uint8Array(w * h), stack = [];
    const drop = (p) => { gone[p] = 1; stack.push(p); };
    for (const p of seeds) if (!gone[p]) drop(p);
    const around = (p) => { const x = p % w, y = (p - x) / w; return [x > x0 ? p - 1 : -1, x < x1 ? p + 1 : -1, y > y0 ? p - w : -1, y < y1 ? p + w : -1].filter((q) => q >= 0); };
    while (stack.length) {
      const p = stack.pop(), i = p * 4;
      for (const q of around(p)) {
        const j = q * 4;
        if (gone[q] || px[j + 3] <= 20 || !like(px[j], px[j + 1], px[j + 2])) continue;
        if (far(j, ...bg) < 90 || far(j, px[i], px[i + 1], px[i + 2]) < 14) drop(q); // a gradient changes little by little
      }
    }
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const p = y * w + x; if (!gone[p] && far(p * 4, ...bg) < (like === reddish ? 18 : 45)) gone[p] = 1; }
    // The rim is a mix of background and dark outline: take the background out of it.
    const size = bg[0] ** 2 + bg[1] ** 2 + bg[2] ** 2;
    for (let pass = 0; pass < 2; pass++) {
      const rim = [];
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const p = y * w + x; if (!gone[p] && px[p * 4 + 3] && around(p).some((q) => gone[q])) rim.push(p); }
      for (const p of rim) {
        const i = p * 4;
        if (px[i] - px[i + 1] > 20 && (like === reddish || px[i + 2] - px[i + 1] > 5)) {
          const t = Math.min((px[i] * bg[0] + px[i + 1] * bg[1] + px[i + 2] * bg[2]) / size, 0.95);
          for (let c = 0; c < 3; c++) px[i + c] = (px[i + c] - t * bg[c]) / (1 - t);
          px[i + 3] *= 1 - t;
        }
        gone[p] = 2;
      }
    }
    for (let p = 0; p < w * h; p++) if (gone[p] === 1) px[p * 4 + 3] = 0;
  }

  // Pink boxes left behind the poses: a piece that fills its rectangle and whose four sides are of one same red is not a character.
  function clearBoxes(px, w, h) {
    let red = 0;
    for (let i = 0; i < px.length; i += 4) red += px[i + 3] > 20 && reddish(px[i], px[i + 1]);
    if (red < w * h * 0.02) return px;
    const seen = new Uint8Array(w * h), queue = new Int32Array(w * h);
    for (let start = 0; start < w * h; start++) {
      if (seen[start] || px[start * 4 + 3] <= 20) continue;
      let head = 0, tail = 0, x0 = w, x1 = 0, y0 = h, y1 = 0;
      queue[tail++] = start; seen[start] = 1;
      while (head < tail) {
        const p = queue[head++], x = p % w, y = (p - x) / w;
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        for (const q of [x ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w]) if (q >= 0 && q < w * h && !seen[q] && px[q * 4 + 3] > 20) { seen[q] = 1; queue[tail++] = q; }
      }
      if (x1 - x0 < 20 || y1 - y0 < 20 || tail < (x1 - x0 + 1) * (y1 - y0 + 1) * 0.8) continue;
      const sides = [];
      for (let x = x0 + 3; x <= x1 - 3; x++) sides.push((y0 + 3) * w + x, (y1 - 3) * w + x);
      for (let y = y0 + 3; y <= y1 - 3; y++) sides.push(y * w + x0 + 3, y * w + x1 - 3);
      const color = [0, 1, 2].map((c) => median(sides.map((p) => px[p * 4 + c])));
      if (!reddish(...color) || sides.filter((p) => px[p * 4 + 3] > 20 && color.every((v, c) => Math.abs(px[p * 4 + c] - v) < 40)).length < sides.length * 0.8) continue;
      for (let k = 0; k < tail; k++) { // its outermost pixels are a blend with what was around
        const p = queue[k], x = p % w, y = (p - x) / w;
        if (x < x0 + 3 || x > x1 - 3 || y < y0 + 3 || y > y1 - 3) px[p * 4 + 3] = 0;
      }
      erasePink(px, w, h, sides, [x0, y0, x1, y1], reddish);
    }
    return px;
  }

  // Transparent image: untouched. Magenta: unmixed. Pink: see erasePink. Other flat color: erased inwards from the edges.
  // shortcut: photos with a busy background stay as they are; needs an AI matting model to do better.
  function removeBackground(px, w, h) {
    const corners = [0, w - 1, (h - 1) * w, h * w - 1].map((i) => i * 4);
    if (corners.some((i) => px[i + 3] < 250)) return px;
    const bg = [0, 1, 2].map((c) => corners.reduce((sum, i) => sum + px[i + c], 0) / 4);
    const edge = [];
    for (let x = 0; x < w; x++) edge.push(x, (h - 1) * w + x);
    for (let y = 1; y < h - 1; y++) edge.push(y * w, y * w + w - 1);
    if (edge.filter((p) => pinkish(px[p * 4], px[p * 4 + 1], px[p * 4 + 2])).length > edge.length * 0.6) {
      const key = [0, 1, 2].map((c) => median(edge.map((p) => px[p * 4 + c]))), full = Math.min(key[0], key[2]) - key[1];
      if (full > 235) unmixMagenta(px); // as it was asked for
      else if (full > 120 && Math.abs(key[0] - key[2]) < 40) unmixMagenta(px, key);
      else erasePink(px, w, h, edge);
      return clearBoxes(px, w, h);
    }
    const far = (i) => Math.abs(px[i] - bg[0]) + Math.abs(px[i + 1] - bg[1]) + Math.abs(px[i + 2] - bg[2]);
    if (corners.some((i) => far(i) > 60)) return px;
    const stack = [], seen = new Uint8Array(w * h);
    const push = (p) => { if (!seen[p] && far(p * 4) < 60) { seen[p] = 1; stack.push(p); } };
    for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
    for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
    while (stack.length) {
      const p = stack.pop(), x = p % w;
      px[p * 4 + 3] = 0;
      if (x) push(p - 1);
      if (x < w - 1) push(p + 1);
      if (p >= w) push(p - w);
      if (p < w * (h - 1)) push(p + w);
    }
    // Anti-aliased rim: fade the 2 pixels next to the erased area by how much background they still hold.
    for (let pass = 0; pass < 2; pass++) {
      const rim = [];
      for (let p = 0; p < w * h; p++) {
        if (seen[p]) continue;
        const x = p % w;
        if ((x && seen[p - 1]) || (x < w - 1 && seen[p + 1]) || (p >= w && seen[p - w]) || (p < w * (h - 1) && seen[p + w])) rim.push(p);
      }
      for (const p of rim) { seen[p] = 1; px[p * 4 + 3] = Math.min(255, far(p * 4) * 255 / 400); }
    }
    return px;
  }

  // AI sheets often draw faint grid lines on cell borders. Near each border, clear a pixel row/column
  // only when it is visible along most of the cell side: a line is, the pet's feet are not.
  function clearGridLines(px, w, l) {
    const op = (x, y) => px[(y * w + x) * 4 + 3] > 8;
    const clear = (x, y) => { px[(y * w + x) * 4 + 3] = 0; };
    const bx = Math.max(2, Math.round(l.fw * 0.04)), by = Math.max(2, Math.round(l.fh * 0.04));
    for (let r = 0; r < l.rows; r++) for (let k = 0; k < l.cols; k++) {
      const x0 = Math.round(k * l.fw), x1 = Math.round((k + 1) * l.fw), y0 = Math.round(r * l.fh), y1 = Math.round((r + 1) * l.fh);
      for (let y = y0; y < y1; y++) {
        if (y >= y0 + by && y < y1 - by) continue;
        let n = 0; for (let x = x0; x < x1; x++) n += op(x, y);
        if (n > 0.75 * (x1 - x0)) for (let x = x0; x < x1; x++) clear(x, y);
      }
      for (let x = x0; x < x1; x++) {
        if (x >= x0 + bx && x < x1 - bx) continue;
        let n = 0; for (let y = y0; y < y1; y++) n += op(x, y);
        if (n > 0.75 * (y1 - y0)) for (let y = y0; y < y1; y++) clear(x, y);
      }
    }
  }

  // How many rows the drawing really has: cutting in the right places crosses (almost) no character.
  // px already without background. 6 rows also cut cleanly in 3, so among the clean ones the one with more rows wins.
  function countRows(px, w, h, options) {
    const crossing = (rows) => {
      let n = 0;
      for (let r = 1; r < rows; r++) {
        const y = Math.round((h * r) / rows);
        for (let x = 0; x < w; x++) n += px[(y * w + x) * 4 + 3] > 20;
      }
      return n / (rows - 1);
    };
    const cuts = options.map((rows) => ({ rows, n: crossing(rows) })), best = Math.min(...cuts.map((c) => c.n));
    return Math.max(...cuts.filter((c) => c.n <= best + w * 0.08).map((c) => c.rows));
  }

  // Each connected blob goes whole to the cell holding its center, so feet or props that cross
  // a cell border are neither cut nor leaked into the neighbour. Returns cols*rows crops (or null).
  function cutCells(px, w, h, cols, rows) {
    const cw = w / cols, ch = h / rows, solid = (p) => px[p * 4 + 3] > 20;
    const cellAt = (x, y) => Math.min(rows - 1, Math.floor(y / ch)) * cols + Math.min(cols - 1, Math.floor(x / cw));
    const main = new Array(cols * rows).fill(null), loose = [], clipped = new Set(); // biggest blob = the character itself
    const owner = new Int16Array(w * h).fill(-1), blob = new Int32Array(w * h).fill(-1), seen = new Uint8Array(w * h), queue = new Int32Array(w * h);
    for (let start = 0; start < w * h; start++) {
      if (seen[start] || !solid(start)) continue;
      let head = 0, tail = 0, x0 = w, x1 = 0, y0 = h, y1 = 0;
      queue[tail++] = start; seen[start] = 1;
      while (head < tail) {
        const p = queue[head++], x = p % w, y = (p - x) / w;
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        for (const q of [x ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w])
          if (q >= 0 && q < w * h && !seen[q] && solid(q)) { seen[q] = 1; queue[tail++] = q; }
      }
      if (tail < cw * ch * 0.0003) continue; // compression specks
      const thin = Math.min(x1 - x0, y1 - y0) < 3 && Math.max((x1 - x0) / cw, (y1 - y0) / ch) > 0.5;
      if (thin) continue; // leftover grid line
      const merged = x1 - x0 > cw * 1.5 || y1 - y0 > ch * 1.5; // neighbours touching: cut by the grid
      const cell = cellAt((x0 + x1) / 2, (y0 + y1) / 2);
      if (!merged && (!main[cell] || tail > main[cell].n)) main[cell] = { n: tail, x0, x1, y0, y1, id: start };
      if (!merged) loose.push({ cell, n: tail, x0, x1, y0, y1, id: start });
      if (x0 === 0 || y0 === 0 || x1 === w - 1 || y1 === h - 1) clipped.add(cell);
      for (let i = 0; i < tail; i++) {
        owner[queue[i]] = merged ? cellAt(queue[i] % w, Math.floor(queue[i] / w)) : cell;
        blob[queue[i]] = start;
        if (merged) clipped.add(owner[queue[i]]);
      }
    }
    // Sparks and puffs that drifted into the next cell go back to the nearest character.
    const moved = new Map();
    for (const b of loose) {
      if (main[b.cell].id === b.id) continue;
      let best = b.cell, near = Infinity;
      main.forEach((m, cell) => {
        if (!m) return;
        const gap = Math.hypot(Math.max(m.x0 - b.x1, b.x0 - m.x1, 0), Math.max(m.y0 - b.y1, b.y0 - m.y1, 0));
        if (gap < near || (gap === near && cell === b.cell)) { near = gap; best = cell; }
      });
      if (best !== b.cell) moved.set(b.id, best);
    }
    if (moved.size) for (let p = 0; p < w * h; p++) if (moved.has(blob[p])) owner[p] = moved.get(blob[p]);
    const boxes = Array.from({ length: cols * rows }, () => ({ x0: w, x1: -1, y0: h, y1: -1, n: 0 }));
    for (let p = 0; p < w * h; p++) {
      if (owner[p] < 0) continue;
      const b = boxes[owner[p]], x = p % w, y = (p - x) / w;
      if (x < b.x0) b.x0 = x; if (x > b.x1) b.x1 = x; if (y < b.y0) b.y0 = y; if (y > b.y1) b.y1 = y;
      b.n++;
    }
    return boxes.map((b, cell) => {
      if (!b.n) return null;
      const bw = b.x1 - b.x0 + 1, bh = b.y1 - b.y0 + 1, data = new Uint8ClampedArray(bw * bh * 4);
      for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
        const p = (y + b.y0) * w + x + b.x0;
        if (owner[p] === cell) data.set(px.subarray(p * 4, p * 4 + 4), (y * bw + x) * 4);
      }
      // Anchors taken from the character alone, so a cloud of smoke does not push it aside:
      // torso = center of its upper half, feet = center of its lowest quarter, base = its lowest row.
      const c = main[cell] || { y0: b.y0, y1: b.y1, id: null };
      const center = (from, to) => {
        let sum = 0, n = 0;
        for (let y = from; y <= to; y++) for (let x = b.x0; x <= b.x1; x++) {
          const p = y * w + x;
          if (owner[p] === cell && (c.id === null || blob[p] === c.id)) { sum += x; n++; }
        }
        return n ? sum / n - b.x0 : bw / 2;
      };
      const tall = c.y1 - c.y0;
      return {
        w: bw, h: bh, data, clipped: clipped.has(cell), bodyH: tall + 1, base: c.y1 + 1 - b.y0,
        torso: center(c.y0, Math.round(c.y0 + tall / 2)), feet: center(Math.round(c.y1 - tall / 4), c.y1),
      };
    });
  }

  // AIs often draw a walk of 8 as stride, legs together, stride, legs together…: 4 steps instead of 2, so it would run at double speed.
  // Then a frame looks more like the one after the next than like the next one. walk: crops of cutCells.
  function halfWalk(walk) {
    if (walk.length < 8 || walk.some((p) => !p)) return false;
    const solid = (p, x, y) => x >= 0 && x < p.w && y >= 0 && y < p.h && p.data[(y * p.w + x) * 4 + 3] > 20;
    const differ = (a, b) => { // how much their silhouettes do, lined up by torso and feet
      const dx = Math.round(a.torso - b.torso), dy = a.base - b.base;
      let out = 0, n = 0;
      for (let y = Math.min(0, dy); y < Math.max(a.h, b.h + dy); y++) for (let x = Math.min(0, dx); x < Math.max(a.w, b.w + dx); x++) {
        const s = solid(a, x, y), t = solid(b, x - dx, y - dy);
        n += s; out += s !== t;
      }
      return out / n;
    };
    const gap = (far) => walk.reduce((sum, p, i) => sum + differ(p, walk[(i + far) % walk.length]), 0) / walk.length;
    const next = gap(1);
    return next > 0.05 && gap(2) < next * 0.7;
  }

  const api = { removeBackground, clearGridLines, countRows, cutCells, halfWalk };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.PetPoses = api;
})(this);
