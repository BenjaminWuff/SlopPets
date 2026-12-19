// Hats on any pet, without asking for more drawings: finds the head in the resting pose and follows it in the rest.
(function (root) {
  const { abs, min, max, round } = Math;

  // Which pixels belong to the biggest thing in the picture: the character, not what floats around it.
  function biggest(px, w, h) {
    const group = new Int32Array(w * h);
    let best = 0, most = 0, id = 0;
    for (let start = 0; start < w * h; start++) {
      if (group[start] || px[start * 4 + 3] <= 120) continue;
      const stack = [start];
      let n = 0;
      group[start] = ++id;
      while (stack.length) {
        const i = stack.pop(), x = i % w;
        n++;
        for (let dy = -w; dy <= w; dy += w) for (let dx = -1; dx <= 1; dx++) {
          const j = i + dy + dx;
          if (x + dx < 0 || x + dx >= w || j < 0 || j >= w * h || group[j] || px[j * 4 + 3] <= 120) continue;
          group[j] = id; stack.push(j);
        }
      }
      if (n > most) { most = n; best = id; }
    }
    return (x, y) => most > 0 && group[y * w + x] === best;
  }

  // px: RGBA of one small picture. Top of the head: the first row with something wide enough to be a head
  // (antennas, guns and smoke wisps are thinner). Returns { x, y, w: how wide the head is } or null.
  function findHead(px, w, h) {
    const runs = [], mine = biggest(px, w, h);
    let body = 0;
    for (let y = 0; y < h; y++) {
      let best = { n: 0, x: 0 }, n = 0;
      for (let x = 0; x <= w; x++) {
        if (x < w && mine(x, y)) { n++; continue; }
        if (n > best.n) best = { n, x: x - n / 2 };
        n = 0;
      }
      runs.push(best);
      body = max(body, best.n);
    }
    const y = runs.findIndex((r) => r.n >= max(body * 0.24, 3));
    if (y < 0) return null;
    const bottom = h - 1 - [...runs].reverse().findIndex((r) => r.n > 0);
    const at = runs[min(y + round((bottom - y) * 0.1), h - 1)]; // a bit lower: the width of the head itself
    return { x: at.x, y, w: at.n };
  }

  // The piece of picture around the head, to look for it in other poses.
  function headPatch(px, w, h, head) {
    const half = max(round(min(head.w * 0.5, h * 0.22)), 4), tall = max(round(h * 0.24), 6);
    const x0 = round(head.x) - half, y0 = head.y - 1, data = [];
    for (let y = 0; y < tall; y++) for (let x = 0; x < half * 2; x++) data.push(...pixel(px, w, h, x0 + x, y0 + y));
    return { data, w: half * 2, h: tall, dx: head.x - x0, dy: head.y - y0 };
  }
  function pixel(px, w, h, x, y) {
    if (x < 0 || y < 0 || x >= w || y >= h) return [0, 0, 0, 0];
    const i = (y * w + x) * 4, a = px[i + 3] / 255;
    return [px[i] * a, px[i + 1] * a, px[i + 2] * a, px[i + 3]];
  }

  // Where the head of the resting pose is in another picture of the same size. guess: where it would be if it
  // had not moved. Falls back to the outline when the face changed too much.
  function followHead(px, w, h, patch, guess) {
    const reach = round(h * 0.3), flat = new Float32Array(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) flat.set(pixel(px, w, h, x, y), (y * w + x) * 4);
    let best = { cost: Infinity };
    const cx = round(guess.x - patch.dx), cy = round(guess.y - patch.dy);
    for (const flip of [false, true]) for (let oy = -reach; oy <= reach; oy++) for (let ox = -reach; ox <= reach; ox++) {
      let cost = (abs(ox) + abs(oy)) * 0.25 * patch.w * patch.h; // the nearest of two equal ones
      for (let y = 0, i = 0; y < patch.h && cost < best.cost; y++) for (let x = 0; x < patch.w; x++, i += 4) {
        const sx = cx + ox + (flip ? patch.w - 1 - x : x), sy = cy + oy + y;
        const j = sx < 0 || sy < 0 || sx >= w || sy >= h ? -1 : (sy * w + sx) * 4;
        for (let c = 0; c < 4; c++) cost += abs(patch.data[i + c] - (j < 0 ? 0 : flat[j + c]));
      }
      if (cost < best.cost) best = { cost, x: cx + ox + (flip ? patch.w - patch.dx : patch.dx), y: cy + oy + patch.dy };
    }
    if (best.cost / (patch.w * patch.h * 4) < 34) return { x: best.x, y: best.y, w: guess.w };
    return findHead(px, w, h) || guess;
  }

  const INK = '#2b2522';
  // Drawn standing on (0, 0); size: the width of its brim.
  const HATS = {
    party(g, size) {
      const w = size / 2, h = size * 1.15;
      const cone = new Path2D();
      cone.moveTo(-w, 0); cone.quadraticCurveTo(0, size * 0.2, w, 0); cone.lineTo(0, -h); cone.closePath();
      g.fillStyle = '#1e5bc6'; g.fill(cone);
      g.save(); g.clip(cone);
      g.strokeStyle = '#ffd54a'; g.lineWidth = size * 0.13;
      for (let i = 0; i < 3; i++) { const y = -h * (0.08 + i * 0.31); g.beginPath(); g.moveTo(-size, y + size * 0.32); g.lineTo(size, y - size * 0.32); g.stroke(); }
      g.restore();
      g.strokeStyle = INK; g.stroke(cone);
      ball(g, 0, -h, size * 0.15, '#e4572e');
    },
    night(g, size) {
      const w = size / 2;
      g.beginPath(); g.moveTo(-w * 0.9, 0);
      g.bezierCurveTo(-w * 0.9, -size * 0.75, w * 0.3, -size * 0.95, w * 1.45, -size * 0.12);
      g.bezierCurveTo(w * 1.1, -size * 0.36, w * 0.95, -size * 0.3, w * 0.9, 0); g.closePath();
      g.fillStyle = '#5b7fd1'; g.fill(); g.strokeStyle = INK; g.stroke();
      g.beginPath(); g.roundRect(-w, -size * 0.1, size, size * 0.22, size * 0.11); g.fillStyle = '#ffffff'; g.fill(); g.stroke();
      ball(g, w * 1.5, -size * 0.06, size * 0.15, '#ffffff');
    },
  };
  function ball(g, x, y, r, color) {
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fillStyle = color; g.fill(); g.strokeStyle = INK; g.stroke();
  }
  function drawHat(g, kind, size) {
    g.lineJoin = 'round';
    g.lineWidth = max(size * 0.065, 2);
    HATS[kind](g, size);
  }

  const api = { findHead, headPatch, followHead, drawHat };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.PetHat = api;
})(this);
