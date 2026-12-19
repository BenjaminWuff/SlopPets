// Removes a magenta (#FF00FF) background from RGBA pixels, in place.
// Each pixel is treated as  p = a*fg + (1-a)*magenta  and unmixed:
// the magenta excess e = min(r, b) - g gives 1-a = e/255, then fg = (p - e*magenta)/a.
// Pure background -> transparent, purple shadows -> translucent dark, pink fringes -> original color.
(function (root) {
  // key: the magenta it really has, when it came out paler or darker.
  function unmixMagenta(px, key = [255, 0, 255]) {
    const full = Math.min(key[0], key[2]) - key[1];
    for (let i = 0; i < px.length; i += 4) {
      const r = px[i], g = px[i + 1], b = px[i + 2];
      const e = Math.min(r, b) - g;
      if (e <= 8) continue;                       // no magenta in this pixel
      const t = Math.min(e / full, 1), a = 1 - t;
      if (a < 0.08) { px[i + 3] = 0; continue; }  // background
      px[i] = Math.min(255, Math.round((r - t * key[0]) / a));
      px[i + 1] = Math.min(255, Math.round((g - t * key[1]) / a));
      px[i + 2] = Math.min(255, Math.round((b - t * key[2]) / a));
      px[i + 3] = Math.round(px[i + 3] * a);
    }
    return px;
  }

  const api = { unmixMagenta };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.PetChroma = api;
})(this);
