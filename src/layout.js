// Codex pet atlas: row per state, 8 columns, 192x208 cells (v1 8x9, v2 8x11).
// Frame counts and durations copied from petdex (crates/petdex-core/src/animation.rs).
(function (root) {
  const uniform = (n, ms, lastMs) => Array.from({ length: n }, (_, i) => (i === n - 1 ? lastMs : ms));

  const STATES = {
    idle: { row: 0, durations: [280, 110, 110, 140, 140, 320] },
    'running-right': { row: 1, durations: uniform(8, 120, 220) },
    'running-left': { row: 2, durations: uniform(8, 120, 220) },
    waving: { row: 3, durations: uniform(4, 140, 280) },
    jumping: { row: 4, durations: uniform(5, 140, 280) },
    failed: { row: 5, durations: uniform(8, 140, 240) },
    waiting: { row: 6, durations: uniform(6, 150, 260) },
    running: { row: 7, durations: uniform(6, 120, 220) },
    review: { row: 8, durations: uniform(6, 150, 280) },
  };

  const COLS = 8, ROWS = 9, CELL_W = 192, CELL_H = 208;
  // Free room around the cell (cell units) so smoke, shots and jumps are not cut or shrunk.
  const PAD_X = 80, PAD_TOP = 50;
  const posInt = (v) => (Number.isInteger(v) && v > 0 ? v : 0);

  // Same resolution order as petdex's sprite_loader.rs.
  function resolveLayout(w, h, json) {
    json = json || {};
    const fromFrame = (fw, fh) => {
      if (fw && fh && fw <= w && fh <= h) return { cols: Math.floor(w / fw), rows: Math.floor(h / fh), fw, fh };
    };
    let l = fromFrame(posInt(json.frameWidth), posInt(json.frameHeight));
    if (!l && json.frameSize) l = fromFrame(posInt(json.frameSize.width), posInt(json.frameSize.height));
    if (!l && json.grid) {
      const cols = posInt(json.grid.cols), rows = posInt(json.grid.rows);
      if (cols && rows && cols <= w && rows <= h) l = { cols, rows, fw: Math.floor(w / cols), fh: Math.floor(h / rows) };
    }
    if (l) return l;

    const fw = Math.floor(w / COLS);
    const fh = Math.round((fw * CELL_H) / CELL_W);
    if (fh > 0) {
      const rows = Math.floor(h / fh);
      const near = rows >= ROWS && Math.abs(h - fh * Math.round(h / fh)) <= 4;
      if ((rows > 0 && h % fh === 0) || near) return { cols: COLS, rows, fw, fh };
    }
    return { cols: COLS, rows: ROWS, fw, fh: Math.floor(h / ROWS) };
  }

  const api = { STATES, resolveLayout, CELL_W, CELL_H, PAD_X, PAD_TOP };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.PetLayout = api;
})(this);
