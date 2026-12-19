// One wandering step inside the display the pet is on: leaving by one side, it comes back in
// by the other (never crosses to another monitor). Returns the new {x, y}.
function wanderStep(bounds, dx, displays) {
  const cx = bounds.x + bounds.width / 2, cy = bounds.y + bounds.height / 2;
  const d = displays.find(({ bounds: a }) => cx >= a.x && cx < a.x + a.width && cy >= a.y && cy < a.y + a.height) || displays[0];
  const a = d.workArea;
  let x = bounds.x + dx;
  if (dx > 0 && x + bounds.width > a.x + a.width) x = a.x;
  if (dx < 0 && x < a.x) x = a.x + a.width - bounds.width;
  const y = Math.min(Math.max(bounds.y, a.y), a.y + a.height - bounds.height);
  return { x, y };
}

module.exports = { wanderStep };
