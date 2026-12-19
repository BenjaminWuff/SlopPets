// A visit, without drawing: another pet shows up, walks to the one at home, something happens, and it leaves.
// step() gives where the guest is and, when something new happens, what each one does ({ look, anim, say, fx }).

const GREETINGS = [
  ['Permiso, ¿hay café?', 'Hay, pero es instantáneo.'],
  ['Pasaba a hacer como que trabajo.', 'Siéntate, somos dos.'],
  ['¿Está el jefe?', 'No. Habla fuerte no más.'],
  ['Vengo por lo de la reunión.', '¿Cuál de las ocho?'],
  ['Buenas. ¿Aquí es donde no funciona nada?', 'Aquí mismo. Pasa.'],
];
const GOODBYES = [
  ['Ya, me voy antes de que me den pega.', 'Cobarde.'],
  ['Me llevo el café.', 'Oye. OYE.'],
  ['Si preguntan, estuve acá todo el día.', '¿Quién eres tú?'],
  ['Cualquier cosa, me mandas un ticket.', 'Lo cierro altiro.'],
];
// One thing at a time: [ms, what the guest does, what the host does]
const SCENES = {
  duelo: [
    [2200, { say: '¿Vamos a pelear o no?' }, {}],
    [1900, { anim: 'jumping' }, {}],
    [2600, {}, { anim: 'failed', fx: '💥' }],
    [1500, {}, { say: 'Ah, ¿sí?' }],
    [1900, {}, { anim: 'jumping' }],
    [2600, { anim: 'failed', fx: '💥' }, {}],
    [2200, { say: 'Ya, empate.', anim: 'waving' }, { anim: 'waving' }],
  ],
  baile: [
    [1800, { say: 'Súbele, súbele.' }, {}],
    [2500, { anim: 'jumping', fx: '🎶' }, { anim: 'jumping', fx: '🎶' }],
    [600, { look: 'away' }, { look: 'away' }],
    [600, { look: 'other' }, { look: 'other' }],
    [2500, { anim: 'jumping', fx: '🎶' }, { anim: 'jumping', fx: '🎶' }],
    [2400, {}, { say: 'Esto nunca pasó.' }],
  ],
  copucha: [
    [2600, { say: 'Te cuento algo, pero no digas que fui yo.' }, { anim: 'review' }],
    [2600, { say: 'Quieren subir a producción el viernes.' }, {}],
    [2800, {}, { say: 'No.', anim: 'failed' }],
    [2200, { anim: 'jumping', fx: '😂' }, {}],
  ],
  pega: [
    [2400, {}, { say: 'Escribe rápido, que parezca urgente.' }],
    [2400, { anim: 'running' }, { anim: 'running' }],
    [2400, { say: '¿Qué estás escribiendo?', anim: 'running' }, { anim: 'running' }],
    [2400, { anim: 'running' }, { say: 'Nada. ¿Y tú?', anim: 'running' }],
    [2000, { say: 'Lo mismo.', anim: 'waving' }, {}],
  ],
};
const SPEED = 240; // px/s

// hostX: middle of the pet at home; left/right: how far the guest's middle may go; gap: distance between both
function createVisit({ hostX, left, right, gap, scene, rnd = Math.random }) {
  const pick = (list) => list[Math.floor(rnd() * list.length)];
  const side = hostX - left > right - hostX ? -1 : 1; // comes from where there is more room
  const meet = Math.min(Math.max(hostX + side * gap, left), right);
  const far = Math.min(Math.max(meet + side * 520, left), right);
  const [hi, hiBack] = pick(GREETINGS), [bye, byeBack] = pick(GOODBYES);

  const steps = [
    { ms: 600, guest: { enter: true }, host: {} },
    { walk: meet },
    { ms: 2300, guest: { say: hi, anim: 'waving' }, host: {} },
    { ms: 2300, guest: {}, host: { say: hiBack, anim: 'waving' } },
    ...(SCENES[scene] || pick(Object.values(SCENES))).map(([ms, guest, host]) => ({ ms, guest, host })),
    { ms: 2300, guest: { say: bye, anim: 'waving' }, host: {} },
    { ms: 1500, guest: {}, host: { say: byeBack } },
    { walk: far },
    { ms: 450, guest: { exit: true }, host: {} },
  ];
  const visit = { x: far, dir: 0, over: false };
  let pause = 0, current = null;

  // look: 'other' (default) faces the other pet, 'away' turns its back
  const doing = (what, towards) => ({ ...what, look: what.look === 'away' ? -towards : towards });

  // Returns { guest, host } when a step begins, else null.
  visit.step = (dt) => {
    if (visit.over) return null;
    if (current && current.walk !== undefined) {
      const d = current.walk - visit.x, move = SPEED * dt;
      if (Math.abs(d) > move) { visit.x += Math.sign(d) * move; return null; }
      visit.x = current.walk;
    } else if (current && (pause -= dt * 1000) > 0) return null;
    current = steps.shift();
    if (!current) { visit.over = true; visit.dir = 0; return null; }
    visit.dir = current.walk === undefined ? 0 : Math.sign(current.walk - visit.x);
    pause = current.ms || 0;
    return { guest: doing(current.guest || {}, visit.dir || -side), host: doing(current.host || {}, side) };
  };
  // Cut short: it says so and goes.
  visit.leave = () => {
    if (visit.leaving) return;
    visit.leaving = true;
    const last = steps[steps.length - 1];
    steps.splice(0, Infinity, ...(last && last.guest.exit ? [{ ms: 1300, guest: { say: 'Uy, pega. Me voy.' } }, { walk: far }, last] : steps));
    current = null;
  };
  return visit;
}

module.exports = { createVisit, SCENES };
