// Run: npm test
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { resolveLayout, STATES } = require('../src/layout');
const { mapEvent } = require('../src/events');
const { discoverPets } = require('../src/pets');
const { ASSISTANTS, withOurs, withoutOurs, isConnected, connect } = require('../src/hooks');

// layout: v1, v2, half-size, pet.json overrides
assert.deepStrictEqual(resolveLayout(1536, 1872), { cols: 8, rows: 9, fw: 192, fh: 208 });
assert.deepStrictEqual(resolveLayout(1536, 2288), { cols: 8, rows: 11, fw: 192, fh: 208 });
assert.deepStrictEqual(resolveLayout(768, 936), { cols: 8, rows: 9, fw: 96, fh: 104 });
assert.deepStrictEqual(resolveLayout(1000, 900, { frameWidth: 100, frameHeight: 100 }), { cols: 10, rows: 9, fw: 100, fh: 100 });
assert.deepStrictEqual(resolveLayout(800, 900, { grid: { cols: 8, rows: 9 } }), { cols: 8, rows: 9, fw: 100, fh: 100 });
assert.strictEqual(STATES.review.row, 8);
assert.strictEqual(STATES.waving.durations.length, 4);

// events
assert.deepStrictEqual(mapEvent({ hook_event_name: 'PreToolUse', tool_name: 'Read', tool_input: { file_path: 'C:\\a\\b\\main.js' } }), { base: 'running', text: 'Leyendo main.js', flash: 'review' });
assert.strictEqual(mapEvent({ hook_event_name: 'Notification', notification_type: 'permission_prompt' }).base, 'waiting');
assert.strictEqual(mapEvent({ hook_event_name: 'PostToolUseFailure', error: 'x' }).flash, 'failed');
assert.strictEqual(mapEvent({ hook_event_name: 'Stop' }).base, 'idle');
assert.ok(['waving', 'jumping'].includes(mapEvent({ hook_event_name: 'Stop' }).flash));
assert.strictEqual(mapEvent({ hook_event_name: 'StopFailure', error: 'rate_limit' }).flash, 'failed');
assert.strictEqual(mapEvent({ hook_event_name: 'Nope' }), null);
assert.strictEqual(mapEvent('garbage'), null);

// pets: first root wins, webp/png, spritesheetPath cannot escape the folder
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pets-'));
const mk = (root, id, files) => {
  fs.mkdirSync(path.join(tmp, root, id), { recursive: true });
  for (const [f, c] of Object.entries(files)) fs.writeFileSync(path.join(tmp, root, id, f), c);
};
mk('a', 'boba', { 'pet.json': '{"name":"Boba A"}', 'spritesheet.webp': 'x' });
mk('b', 'Boba', { 'spritesheet.png': 'x' });
mk('b', 'mochi', { 'pet.json': '{"spritesheetPath":"../../a/boba/spritesheet.webp"}' });
mk('b', 'png', { 'pet.json': 'not json', 'spritesheet.png': 'x' });
const pets = discoverPets([path.join(tmp, 'a'), path.join(tmp, 'b')]);
assert.deepStrictEqual(pets.map((p) => p.id), ['boba', 'png']);
assert.strictEqual(pets[0].name, 'Boba A');
fs.rmSync(tmp, { recursive: true, force: true });

// chroma: background gone, purple shadow -> translucent black, pink fringe -> no longer pink
const { unmixMagenta } = require('../src/chroma');
const mix = (fg, a) => fg.map((v, i) => Math.round(a * v + (1 - a) * [255, 0, 255][i]));
const px = Uint8ClampedArray.from([254, 6, 253, 255, ...mix([0, 0, 0], 0.6), 255, ...mix([100, 120, 40], 0.5), 255, 90, 140, 60, 255]);
unmixMagenta(px);
assert.strictEqual(px[3], 0);
assert.ok(px[4] < 3 && px[5] < 3 && px[6] < 3 && Math.abs(px[7] - 153) <= 2, 'shadow ' + px.slice(4, 8));
assert.ok(Math.min(px[8], px[10]) - px[9] <= 0 && px[11] < 255, 'fringe still pink ' + px.slice(8, 12)); // exact color is unrecoverable; no pink is the goal
assert.deepStrictEqual([...px.slice(12)], [90, 140, 60, 255]); // no magenta: untouched

// wander: this user's layout (external 1920x1080 left, laptop 1280x720 @150% right)
const { wanderStep } = require('../src/wander');
const ext = { bounds: { x: -1920, y: 1, width: 1920, height: 1080 }, workArea: { x: -1920, y: 1, width: 1920, height: 1032 } };
const lap = { bounds: { x: 0, y: 0, width: 1280, height: 720 }, workArea: { x: 0, y: 0, width: 1280, height: 672 } };
const box = (x, y) => ({ x, y, width: 190, height: 256 });
assert.deepStrictEqual(wanderStep(box(-400, 735), 5, [ext, lap]), { x: -395, y: 735 });  // normal step
assert.deepStrictEqual(wanderStep(box(-192, 735), 5, [ext, lap]), { x: -1920, y: 735 }); // out the right of external -> in on its left
assert.deepStrictEqual(wanderStep(box(2, 300), -5, [lap, ext]), { x: 1090, y: 300 });   // out the left of laptop -> in on its right
assert.deepStrictEqual(wanderStep(box(500, 500), 5, [ext, lap]), { x: 505, y: 416 });    // kept inside the work area

// clock banter
const { clockMessage: clock, DEFAULT_PHRASES } = require('../src/clock');
const clockMessage = (date, rnd) => clock(date, DEFAULT_PHRASES, rnd);
const at = (d, h, m) => new Date(2026, 11, d, h, m); // Dec 2026: 14 = Monday, 19 = Saturday
assert.ok(clockMessage(at(14, 17, 27), () => 1).text.includes('papito, apaga'));      // 3 min before 17:30
assert.ok(clockMessage(at(18, 17, 27), () => 1).text.includes('Viernes'));      // Friday version
assert.ok(clockMessage(at(14, 12, 50), () => 1).text.includes('.50'));
assert.ok(clockMessage(at(14, 10, 25), () => 1).text.includes('riquito'));
assert.strictEqual(clockMessage(at(19, 17, 27), () => 0), null);      // weekend: quiet
assert.strictEqual(clockMessage(at(14, 11, 7), () => 0.5), null);     // no random line this minute
assert.ok(clockMessage(at(14, 11, 7), () => 0).text);                 // random line
assert.strictEqual(clockMessage(at(14, 21, 7), () => 0), null);       // after work: quiet

// the user's own phrases: any time, any day, random ones without hours
const own = [{ time: '22:15', days: 'all', text: 'tarde' }, { time: '09:00', days: '6', text: 'sábado' }];
assert.strictEqual(clock(at(19, 22, 15), own).text, 'tarde');
assert.strictEqual(clock(at(19, 9, 0), own).text, 'sábado');
assert.strictEqual(clock(at(14, 9, 0), own), null);
assert.strictEqual(clock(at(14, 3, 0), [{ time: '', days: 'all', text: 'x' }], () => 0).text, 'x');
assert.strictEqual(clock(at(14, 3, 0), [], () => 0), null);

// turning: starts as the mirror image, ends exactly as drawn, never a flat line, settles on the target
const { paper, turnEase } = require('../src/motion');
for (const u of [-80, 50]) {
  assert.ok(Math.abs(paper(u, 0, -1).x + u) < 1e-9 && Math.abs(paper(u, Math.PI, -1).x - u) < 1e-9);
  assert.ok(Math.abs(paper(u, Math.PI, 1).x + u) < 1e-9 && Math.abs(paper(u, 0, 1).x - u) < 1e-9);
}
assert.ok(paper(90, Math.PI / 2, 1).x > 5);
assert.ok(Math.abs(turnEase(0)) < 1e-9 && Math.abs(turnEase(1) - 1) < 1e-9 && turnEase(0.75) > 1);

// ball game: thrown from anywhere, however hard: two kicks, all inside the screen, and it ends
const { createGame } = require('../src/game');
for (const w of [1280, 2560]) for (const s of [0.3, 0.6, 1.2]) for (const at of [0, 0.4, 1]) for (const y of [260, 660]) for (const [fx, fy, vx, vy] of [[-50, 0, 9000, -9000], [w / 2, 300, 0, 0], [w + 50, 900, -800, 500], [200, 600, -3000, -200]]) {
  const floor = 660, margin = Math.max(200, 192 * s + 24) / 2, r = Math.max(11, 27 * s), seen = [];
  const game = createGame({ w, floor, r, from: { x: fx, y: fy }, pet: { x: margin + at * (w - 2 * margin), y, reach: 70 * s, h: 208 * s, margin } });
  for (let k = 0; k < 500; k++) assert.deepStrictEqual(game.step(1 / 120), []); // in the hand nothing happens
  game.hold(fx, fy); game.release(vx, vy);
  let t = 0;
  for (; game.phase !== 'over' && t < 24; t += 1 / 120) {
    seen.push(...game.step(1 / 120).map((e) => e.type));
    const { ball, pet } = game;
    assert.ok(ball.x >= r - 1 && ball.x <= w - r + 1 && ball.y >= r - 1 && ball.y <= floor - r + 1 && pet.x >= margin - 1 && pet.x <= w - margin + 1 && pet.y <= floor, 'fuera de la pantalla');
  }
  const what = JSON.stringify({ w, s, at, y, fx, vx, t });
  const kicks = seen.filter((x) => x === 'kick').length;
  assert.ok(kicks >= 4 && kicks < 30, what + ' golpes ' + kicks);
  assert.ok(seen.includes('pop') && Math.abs(t - 16.42) < 0.2 && Math.abs(game.pet.y - y) < 3, what); // 15 s + the burst
}
for (const n of [2, 4, 8]) { // the whole team: inside the screen, nobody faster than it can, more than one touches the ball, one can be taken away
  const mates = Array.from({ length: n - 1 }, (_, i) => ({ x: 150 + i * 120, y: 660 - i * 40, speed: 280 + i * 35 }));
  const game = createGame({ w: 1280, floor: 660, r: 16, from: { x: 300, y: 300 }, pet: { x: 1100, y: 660, reach: 42, h: 125, margin: 100, speed: 540 }, mates });
  game.release(500, -300);
  let t = 0, taken = null;
  for (; game.phase !== 'over' && t < 24; t += 1 / 120) {
    if (t > 8 && !taken) { game.drop(1); taken = { ...game.pets[1] }; }
    const before = game.pets.map((p) => p.x);
    game.step(1 / 120);
    game.pets.forEach((p, i) => assert.ok(p.x >= 99 && p.x <= 1181 && p.y <= 660 && Math.abs(p.x - before[i]) <= p.speed / 120 + 1e-6));
  }
  assert.ok(game.phase === 'over' && game.pets.filter((p) => p.kicks).length > 1 && game.kicks === game.pets.reduce((a, p) => a + p.kicks, 0) && game.kicks < 45, JSON.stringify(game.pets.map((p) => p.kicks)));
  assert.ok(game.pets[1].x === taken.x && game.pets[1].kicks === taken.kicks);
}
for (const [y, end] of [[645, 660], [400, 400]]) { // almost on the floor it ends on the floor; higher up, back where it was
  const game = createGame({ w: 1280, floor: 660, r: 16, from: { x: 300, y: 300 }, pet: { x: 900, y, reach: 42, h: 125, margin: 100 } });
  game.release(500, 0); for (let k = 0; k < 20 * 120; k++) game.step(1 / 120);
  assert.ok(game.phase === 'over' && Math.abs(game.pet.y - end) < 1, `${y} -> ${game.pet.y}`);
}
{ // caught and thrown again: the clock stops in the hand, the pet waits under it
  const game = createGame({ w: 1280, floor: 660, r: 16, from: { x: 300, y: 300 }, pet: { x: 900, y: 660, reach: 42, h: 125, margin: 100 } });
  const run = (s) => { for (let k = 0; k < s * 120; k++) game.step(1 / 120); };
  game.release(500, 0); run(5);
  for (let n = 0; n < 5; n++) { game.take(200, 200); run(10); assert.ok(game.phase === 'held' && game.ball.x === 200 && Math.abs(game.pet.x - 200) < 60); game.release(800, -400); run(1); }
  assert.ok(game.phase === 'play' && Math.abs(game.left - 5) < 0.1);
  run(5.1); assert.ok(game.phase !== 'play');
  game.take(1, 1); assert.notStrictEqual(game.phase, 'held'); // too late
}

// the games the user plays: everybody inside the screen, they get lost by doing nothing, playing well pays, shots are always reachable
const { ARCADE } = require('../src/arcade');
{
  let seed = 1;
  const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const start = (what, w, s, mates = []) => ARCADE[what]({ w, floor: 660, random, pet: { x: w - 10, y: 400, reach: 70 * s, h: 208 * s, margin: Math.max(200, 192 * s + 24) / 2 }, mates });
  const play = (game, w, margin, keys, limit) => {
    for (let t = 0; !game.over && t < limit; t += 1 / 120) {
      game.step(1 / 120, keys(game));
      for (const p of game.pets) assert.ok(p.x >= margin - 1 && p.x <= w - margin + 1 && p.y <= 660 && p.y > 0, 'fuera de la pantalla');
      assert.ok(game.things.length < 40 && game.hits <= game.lives);
    }
    return game;
  };
  const still = () => ({ x: 0, jump: false });
  const run = (dx) => (Math.abs(dx) < 8 ? 0 : Math.sign(dx));
  const good = {
    rain: (g) => { // runs from what is about to fall on it, and for what is good
      const [me] = g.pets, low = g.things.filter((t) => t.y > 250), bad = low.find((t) => t.bad && Math.abs(t.x - me.x) < 110), ok = low.find((t) => !t.bad);
      return { x: bad ? (me.x < 200 ? 1 : me.x > 1080 ? -1 : Math.sign(me.x - bad.x) || 1) : ok ? run(ok.x - me.x) : 0, jump: false };
    },
    hop: (g) => ({ x: 0, jump: g.things.some((t) => !t.done && t.x > g.pet0 && t.x - g.pet0 < g.ahead) }),
    shots: (g) => { const [me] = g.pets, t = g.target; g.seen = t ? (g.seen || 0) + 1 / 120 : 0; return { x: g.seen > 0.2 ? run(t.x - me.x) : t ? 0 : run(640 - me.x), jump: g.seen > 0.2 && t.high }; }, // sees the circle, and 0.2 s later goes for it
  };
  for (const what of ['rain', 'hop', 'shots']) for (const w of [1280, 2560]) for (const s of [0.3, 0.6, 1.2]) for (const n of [0, 1, 5]) {
    const margin = Math.max(200, 192 * s + 24) / 2, mates = Array.from({ length: n }, (_, i) => ({ x: 200 + i * 90, y: 300 + i * 50, speed: 280 + i * 50 }));
    const game = play(start(what, w, s, mates), w, margin, still, 400);
    assert.ok(game.over, `${what} no termina`);
    assert.deepStrictEqual(game.step(1 / 120, still()), []); // over is over
  }
  for (const what of ['rain', 'hop', 'shots']) {
    const mean = (keys) => { let sum = 0; for (let i = 0; i < 20; i++) { const g = start(what, 1280, 0.6); g.pet0 = 281.6; g.ahead = 90; sum += play(g, 1280, 100, keys, 60).score; } return sum / 20; };
    const lazy = mean(still), skilled = mean(good[what]);
    assert.ok(skilled > lazy * 2 + 2, `${what}: jugando ${skilled}, quieto ${lazy}`);
    if (process.env.VERBOSE) console.log(what, 'jugando', skilled, 'quieto', lazy);
  }
}

// visits: every scene ends, both pets only do things they know, the guest stays on the screen; can be cut at any moment
const { createVisit, SCENES } = require('../src/visit');
for (const scene of Object.keys(SCENES)) for (const hostX of [100, 640, 1180]) for (const cut of [null, 0.1, 2, 9]) {
  const visit = createVisit({ hostX, left: 100, right: 1180, gap: 99, scene });
  let t = 0, entered = false, gone = false, talk = 0;
  for (; !visit.over && t < 60; t += 0.016) {
    if (cut !== null && t > cut) visit.leave();
    const news = visit.step(0.016);
    assert.ok(visit.x >= 100 && visit.x <= 1180);
    if (!news) continue;
    for (const who of [news.guest, news.host]) {
      assert.ok(!who.anim || STATES[who.anim], who.anim);
      assert.ok(Math.abs(who.look) === 1);
      if (who.say) { talk++; assert.ok(who.say.length < 60); }
    }
    entered = entered || news.guest.enter; gone = gone || news.guest.exit;
  }
  assert.ok(visit.over && gone && t < 45 && (cut !== null || (entered && talk >= 5)), JSON.stringify({ scene, hostX, cut, t }));
}

// Friday mode hours
const { isFriday, FRIDAY } = require('../src/clock');
assert.deepStrictEqual([at(18, 16, 29), at(18, 16, 30), at(18, 23, 59), at(17, 17, 0), at(19, 0, 1)].map(isFriday), [false, true, true, false, false]);
assert.ok(FRIDAY.phrases.includes('Con más calma el lunes.'));

// phrase templates: saved, cleaned, renamed if repeated, deleted; a broken file is kept aside
const phrases = require('../src/phrases');
const pdir = fs.mkdtempSync(path.join(os.tmpdir(), 'frases-')), pfile = path.join(pdir, 'sub', 'frases.json');
assert.deepStrictEqual(phrases.listTemplates(pfile).map((x) => x.id), ['default']);
const t1 = phrases.saveTemplate({ name: ' Mías ', phrases: [{ time: '25:00', days: 'x', text: ' hola  tú ' }, { time: '08:05', days: '1', text: '' }] }, pfile);
assert.deepStrictEqual(t1.phrases, [{ time: '', days: 'week', text: 'hola tú' }]);
const t2 = phrases.saveTemplate({ name: 'Mías', phrases: [] }, pfile);
assert.ok(t2.name === 'Mías 2' && t2.id !== t1.id);
phrases.saveTemplate({ ...t1, name: 'Otra' }, pfile);
assert.strictEqual(phrases.getTemplate(t1.id, pfile).name, 'Otra');
assert.throws(() => phrases.saveTemplate({ id: t1.id, name: ' ' }, pfile));
assert.throws(() => phrases.saveTemplate({ id: 'default', name: 'x' }, pfile));
phrases.removeTemplate(t1.id, pfile);
assert.strictEqual(phrases.getTemplate(t1.id, pfile).id, 'default');
fs.writeFileSync(pfile, '{roto');
assert.strictEqual(phrases.listTemplates(pfile).length, 1);
assert.strictEqual(fs.readFileSync(pfile + '.danado', 'utf8'), '{roto');
fs.rmSync(pdir, { recursive: true, force: true });

// create pet: slug, unique folder, files, prompt; any image name works, newest wins
const { createPetFolder, pendingPets, addImage, slugify, ACTIONS } = require('../src/create-pet');
assert.strictEqual(slugify('  Pingüino Ñandú! '), 'pinguino-nandu');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'newpet-'));
const d1 = createPetFolder(root, { name: 'Mi Gato', look: 'naranja\n y gordo', move: 'roll', actions: { gag: 'bota\nvasos', waving: '  ' } }), d2 = createPetFolder(root, { name: 'mi gato', move: 'constructor' });
assert.deepStrictEqual([path.basename(d1), path.basename(d2)], ['mi-gato', 'mi-gato-2']);
assert.deepStrictEqual(fs.readdirSync(d1).sort(), ['PROMPT.txt', 'pet.json']);
const prompt = fs.readFileSync(path.join(d1, 'PROMPT.txt'), 'utf8');
assert.ok(prompt.includes('PERSONAJE: Mi Gato. naranja y gordo\n') && prompt.includes('Su gracia, la acción que lo hace único, es: bota vasos.'));
assert.ok(prompt.includes(ACTIONS.waving) && !prompt.includes(ACTIONS.gag)); // blank -> default text
assert.ok(prompt.includes('NO tiene piernas') && !prompt.includes('Contacto'));
assert.deepStrictEqual(prompt.match(/^\d+\. (?=[A-ZÁÉÍÓÚ])/gm).map(parseFloat).slice(6), Array.from({ length: 24 }, (_, i) => i + 1)); // 6 rules, then 24 poses in order
assert.ok(prompt.includes('imagen de referencia') && prompt.includes('CERO SOMBRAS'));
{ // the picture: any name, checked by its content, only for pets that wait for one
  const up = fs.mkdtempSync(path.join(os.tmpdir(), 'subir-')), id = path.basename(createPetFolder(up, { name: 'Con Foto' }));
  assert.deepStrictEqual(pendingPets(up), [{ id: 'con-foto', name: 'Con Foto', rows: 6 }]);
  const asks = path.join(up, id, 'PROMPT.txt'), now = fs.readFileSync(asks, 'utf8');
  fs.writeFileSync(asks, 'con 16 poses en 4 filas de 4, en el orden'); assert.strictEqual(pendingPets(up)[0].rows, 4); fs.writeFileSync(asks, now); // asked before the 24-pose sheet
  for (const bad of [[id, Buffer.from('hola')], ['../con-foto', Buffer.from([0xff, 0xd8, 0xff, 1])], ['otra', Buffer.from([0xff, 0xd8, 0xff, 1])]]) assert.throws(() => addImage(up, ...bad));
  addImage(up, id, Buffer.from([0xff, 0xd8, 0xff, 1]));
  assert.deepStrictEqual([fs.readdirSync(path.join(up, id)).sort(), pendingPets(up)], [['PROMPT.txt', 'pet.json', 'spritesheet.jpg'], []]);
  fs.rmSync(up, { recursive: true, force: true });
}
assert.strictEqual(JSON.parse(fs.readFileSync(path.join(d1, 'pet.json'))).move, 'roll');
assert.strictEqual(JSON.parse(fs.readFileSync(path.join(d2, 'pet.json'))).move, 'walk');
assert.ok(!/undefined|null/.test(fs.readFileSync(path.join(d2, 'PROMPT.txt'), 'utf8')));
assert.throws(() => createPetFolder(root, { name: '!!!' }));
assert.throws(() => createPetFolder(root));
assert.strictEqual(discoverPets([root]).length, 0); // hidden until it has a drawing
fs.writeFileSync(path.join(d1, 'Gemini_Generated_Image_abc.PNG'), 'x');
fs.writeFileSync(path.join(d1, 'mejor.jpeg'), 'x');
fs.utimesSync(path.join(d1, 'Gemini_Generated_Image_abc.PNG'), 1000, 1000);
assert.deepStrictEqual(discoverPets([root]).map((p) => [p.name, p.art, path.basename(p.sheet)]), [['Mi Gato', 'poses', 'mejor.jpeg']]);
fs.rmSync(path.join(d1, 'mejor.jpeg'));
fs.writeFileSync(path.join(d1, 'spritesheet.jpeg'), 'x'); // old habit: still a pose sheet
assert.deepStrictEqual(discoverPets([root]).map((p) => [p.art, path.basename(p.sheet)]), [['poses', 'spritesheet.jpeg']]);
fs.rmSync(root, { recursive: true, force: true });

// poses: background removal and cutting
const { removeBackground, cutCells, countRows } = require('../src/poses');
const paint = (w, h, bg, rects) => {
  const px = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) px.set([...bg, 255], i * 4);
  for (const [x0, y0, x1, y1, c] of rects) for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) px.set([...c, 255], (y * w + x) * 4);
  return px;
};
// white background goes, white enclosed by the outline stays
const white = removeBackground(paint(40, 40, [255, 255, 255], [[10, 10, 30, 30, [0, 0, 0]], [15, 15, 25, 25, [255, 255, 255]]]), 40, 40);
assert.strictEqual(white[3], 0);
assert.strictEqual(white[(20 * 40 + 20) * 4 + 3], 255);
// a pink or red background that should have been magenta goes too, whole or as a box behind each pose; a red character with its outline stays
for (const bg of [[255, 0, 255], [215, 35, 210], [255, 40, 160], [235, 20, 110], 'boxes']) {
  const boxes = bg === 'boxes', figure = (x) => [[x, 20, x + 40, 90, [10, 10, 10]], [x + 5, 25, x + 35, 85, [200, 40, 30]]];
  const px = removeBackground(paint(200, 110, boxes ? [255, 0, 255] : bg, [...(boxes ? [[4, 4, 96, 106, [230, 45, 95]], [104, 4, 196, 106, [230, 45, 95]]] : []), ...figure(30), ...figure(130)]), 200, 110);
  const at = (x, y) => px[(y * 200 + x) * 4 + 3];
  assert.deepStrictEqual([at(1, 1), at(8, 8), at(100, 50), at(80, 100), at(50, 50), at(150, 22)], [0, 0, 0, 0, 255, 255], `fondo ${bg}`);
  assert.deepStrictEqual(cutCells(px, 200, 110, 2, 1).map((c) => [c.w, c.h, c.clipped]), [[40, 70, false], [40, 70, false]], `fondo ${bg}`);
}
// the left pose's foot crosses into the right cell: stays whole and does not leak
const sheet2 = removeBackground(paint(100, 50, [255, 0, 255], [[20, 10, 55, 45, [20, 80, 20]], [70, 10, 90, 45, [20, 20, 80]]]), 100, 50);
const [left, right] = cutCells(sheet2, 100, 50, 2, 1);
assert.deepStrictEqual([left.w, left.h, right.w, right.h], [35, 35, 20, 35]);
assert.ok(!left.clipped && !right.clipped);
// cut by the image edge -> reported; smoke off to one side does not move the anchor or the size
const [cutPose, smoky] = cutCells(removeBackground(paint(200, 100, [255, 0, 255], [[0, 20, 40, 90, [20, 80, 20]], [130, 40, 160, 90, [20, 80, 20]], [170, 5, 195, 30, [60, 60, 60]]]), 200, 100), 200, 100, 2, 1);
assert.ok(cutPose.clipped && !smoky.clipped);
assert.deepStrictEqual([smoky.bodyH, smoky.base, smoky.h, Math.round(smoky.feet), Math.round(smoky.torso)], [50, 85, 85, 15, 15]);
// a spark next to the left pose but already inside the right cell belongs to the left one
const sparks = cutCells(removeBackground(paint(200, 100, [255, 0, 255], [[40, 20, 96, 90, [20, 80, 20]], [103, 30, 108, 35, [200, 60, 0]], [140, 20, 180, 90, [20, 80, 20]]]), 200, 100), 200, 100, 2, 1);
assert.deepStrictEqual(sparks.map((c) => c.w), [68, 40]);
assert.strictEqual(cutCells(new Uint8ClampedArray(400), 10, 10, 1, 1)[0], null);

// rows are counted from the drawing, also with a bit of smoke across a cut that 3 rows would not have
for (const rows of [3, 4, 6]) {
  const rects = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < 4; c++) rects.push([c * 60 + 10, r * 60 + 8, c * 60 + 50, r * 60 + 54, [20, 80, 20]]);
  if (rows === 6) rects.push([20, 175, 40, 190, [90, 90, 90]]);
  const px = removeBackground(paint(240, rows * 60, [255, 0, 255], rects), 240, rows * 60);
  for (const options of [[3, 4, 6], [6, 4, 3]]) assert.strictEqual(countRows(px, 240, rows * 60, options), rows);
}

{ // a walk of 8 that only opens and closes the legs is told apart from a real one; the sheet to attach goes without its walk
  const { cutCells, halfWalk } = require('../src/poses'), { eraseWalk } = require('../src/create-pet');
  const walk = (open) => halfWalk(cutCells(removeBackground(paint(480, 60, [255, 0, 255], open.flatMap((n, i) => [[i * 60 + 22, 6, i * 60 + 38, 36, [20, 80, 20]], [i * 60 + 22 - n, 36, i * 60 + 28 - n, 54, [20, 80, 20]], [i * 60 + 32 + n, 36, i * 60 + 38 + n, 54, [20, 80, 20]]])), 480, 60), 480, 60, 8, 1));
  assert.deepStrictEqual([walk([5, 0, 5, 0, 5, 0, 5, 0]), walk([5, 3, 0, 3, 5, 3, 0, 3]), walk([0, 0, 0, 0, 0, 0, 0, 0])], [true, false, false]);
  const rects = []; for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) rects.push([c * 60 + 10, r * 60 + 8, c * 60 + 50, r * 60 + 54, [20, 80, 20]]);
  const px = paint(240, 240, [255, 0, 255], rects); eraseWalk(px, 240, 240);
  assert.deepStrictEqual([0, 1, 2, 3].map((r) => px[((r * 60 + 30) * 240 + 30) * 4]), [20, 255, 20, 20]);
}

// motion: valid pose and finite transform for every state, at any time
const { motion, duration, SHEETS } = require('../src/motion');
// no drawing is left out: every pose of the sheets belongs to some state
for (const [n, sheet] of Object.entries(SHEETS)) assert.deepStrictEqual([...new Set([...Object.values(sheet.poses).flat(), ...(sheet.grabbed || [])])].sort((a, b) => a - b), Array.from({ length: Number(n) }, (_, i) => i));
for (const { cols, rows, poses, grabbed = [] } of Object.values(SHEETS)) {
  assert.deepStrictEqual(Object.keys(poses).sort(), Object.keys(STATES).sort());
  assert.deepStrictEqual([...new Set([...Object.values(poses).flat(), ...grabbed])].sort((x, y) => x - y), Array.from({ length: cols * rows }, (_, i) => i)); // every drawing is used
}
// contract: the pose each animation shows is the one the prompt asks for with that number
const MEANS = {
  idle: [/^Quieto/, /^Misma posición/], waving: [/^Saludo/], waiting: [/^Esperando/],
  jumping: [/^Se prepara/, /^Lo hace/, /^Celebra/], review: [/^Revisando/], running: [/^Trabajando/, /^Igual que la 17/],
  failed: [/^El momento en que pasa/, /^Cómo queda después/],
};
const FRAMES = {
  walk: [/^Contacto:/, /^Baja:/, /^Cruza:/, /^Sube:/, /^Contacto, al revés que el 5/, /^Baja, al revés que el 6/, /^Cruza, al revés que el 7/, /^Sube, al revés que el 8/],
  roll: [/inicial/, ...[1, 2, 3, 4, 5, 6, 7].map((n) => new RegExp(`${n}/8`))], fly: [/arriba/, /bajando/, /bajando/, /abajo/, /abajo/, /subiendo/, /subiendo/, /subiendo/],
};
const HELD = [/^La sorpresa/, /hacia la izquierda/, /hacia la derecha/, /^Digno y ofendido/];
const ask = fs.mkdtempSync(path.join(os.tmpdir(), 'prompt-')), { upgradePrompt, upgradeImage } = require('../src/create-pet');
for (const move of ['walk', 'roll', 'fly']) for (const upgrade of [false, true]) {
  const dir = createPetFolder(ask, { name: move, move, actions: { walking: 'corre rapido' } }), text = upgrade ? upgradePrompt({ dir, name: 'Uno', json: { move } }) : fs.readFileSync(path.join(dir, 'PROMPT.txt'), 'utf8');
  for (const rule of ['SIEMPRE HACIA LA DERECHA', 'BOCA CERRADA', 'ANIMACIÓN FLUIDA', 'miran todas a la derecha']) assert.ok(text.includes(rule), move + rule);
  if (upgrade) assert.ok(text.includes('están MAL hechos: no los copies') && !/menos poses|tiene 4 filas/.test(text)); // the old sheet may have 24 poses too, or still show its walk (webp)
  assert.ok(!/undefined|\[object/.test(text) && text.includes('CUERPO COMPLETO') && text.includes('Forma de moverse: corre rapido.'));
  const asked = {};
  for (const [, n, line] of text.slice(text.indexOf('\nFILA 1\n')).matchAll(/^(\d+)\. (.+)$/gm)) asked[n] = line;
  assert.strictEqual(Object.keys(asked).length, 24);
  for (const [state, cells] of Object.entries({ ...SHEETS[24].poses, grabbed: SHEETS[24].grabbed })) {
    const want = state === 'grabbed' ? HELD : MEANS[state] || FRAMES[move];
    assert.strictEqual(cells.length, want.length, state);
    cells.forEach((cell, i) => assert.ok(want[i].test(asked[cell + 1]), `${move} ${state}: pose ${cell + 1} = ${asked[cell + 1]}`));
  }
}
fs.rmSync(ask, { recursive: true, force: true });
// and the body moves with the drawing: highest while the legs pass, gag in three acts
const height = (t) => -motion('running-right', t, 4, 'walk').dy;
assert.ok(height(65) < 0.1 && height(195) > 4.9 && height(325) < 0.1 && height(455) > 4.9);
assert.deepStrictEqual([400, 1200, 2000].map((t) => motion('jumping', t, 3, 'roll').i), [0, 1, 2]);
assert.ok(motion('jumping', 1000, 3, 'roll').dy === 0 && motion('jumping', 1000, 3, 'roll').dx < -3); // a tank recoils, it does not leap
assert.strictEqual(mapEvent({ hook_event_name: 'PreToolUse', tool_name: 'Read', tool_input: {} }).flash, 'review');
assert.strictEqual(mapEvent({ hook_event_name: 'PreToolUse', tool_name: 'Edit', tool_input: {} }).flash, undefined);
for (const state of Object.keys(STATES)) for (const n of [1, 2, 3, 4, 8]) for (const move of ['walk', 'roll', 'fly', undefined]) for (let t = 0; t < 14000; t += 37) {
  const m = motion(state, t, n, move);
  assert.ok(Number.isInteger(m.i) && m.i >= 0 && m.i < n, state);
  for (const k of ['dx', 'dy', 'rot', 'sx', 'sy']) assert.ok(Number.isFinite(m[k]), state + k);
}
assert.deepStrictEqual([10, 140, 270, 400, 530].map((t) => motion('running-right', t, 4).i), [0, 1, 2, 3, 0]);
assert.notStrictEqual(motion('running-right', 100, 2).i, motion('running-right', 300, 2).i); // legs alternate
assert.strictEqual(motion('failed', duration('failed', 2) - 1, 2).i, 1); // a gesture ends on its last pose

// hooks: keeps foreign hooks, idempotent, clean uninstall
const mine = { type: 'command', command: 'echo hi' };
const start = { model: 'x', hooks: { Stop: [{ hooks: [mine] }] } };
const once = withOurs(start);
assert.deepStrictEqual(withOurs(once), once);
assert.strictEqual(Object.keys(once.hooks).length, ASSISTANTS.claude.events.length);
assert.deepStrictEqual(once.hooks.Stop[0].hooks[0], mine);
assert.deepStrictEqual(withoutOurs(once), start);
assert.deepStrictEqual(withoutOurs(withOurs({})), { });
{ // Codex: same thing in its own file; other hooks stay, a broken file is left alone
  const was = process.env.CODEX_HOME, dir = process.env.CODEX_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'codex-')), file = path.join(dir, 'hooks.json');
  const mine = { hooks: { Stop: [{ hooks: [{ type: 'command', command: 'echo hola' }] }], PreToolUse: [] } };
  fs.writeFileSync(file, JSON.stringify(mine));
  connect('codex', true); connect('codex', true);
  const now = JSON.parse(fs.readFileSync(file, 'utf8')).hooks;
  assert.ok(isConnected('codex') && now.Stop.length === 2 && now.Stop[1].hooks[0].async && !now.SessionEnd[0].hooks[0].async);
  for (const [ev] of Object.entries(now)) for (const g of now[ev]) for (const h of g.hooks) assert.ok(!/["'&|;%$]/.test(h.command), h.command); // same in any shell
  connect('codex', false);
  assert.deepStrictEqual([isConnected('codex'), JSON.parse(fs.readFileSync(file, 'utf8')).hooks], [false, { Stop: mine.hooks.Stop }]);
  fs.writeFileSync(file, '{roto'); assert.throws(() => connect('codex', true)); assert.strictEqual(fs.readFileSync(file, 'utf8'), '{roto');
  if (was === undefined) delete process.env.CODEX_HOME; else process.env.CODEX_HOME = was;
  fs.rmSync(dir, { recursive: true, force: true });
}
assert.strictEqual(mapEvent({ hook_event_name: 'PreToolUse', tool_name: 'apply_patch', tool_input: { command: '*** Begin Patch\n*** Update File: src/app/main.py\n@@' } }).text, 'Editando main.py');
assert.strictEqual(mapEvent({ hook_event_name: 'PreToolUse', tool_name: 'apply_patch', tool_input: {} }).text, 'Editando archivos');
assert.strictEqual(mapEvent({ hook_event_name: 'Interrupt' }).base, 'idle');

// hats: the head is found under an antenna, and followed when it moves, even behind an explosion
const { findHead, headPatch, followHead } = require('../src/hat');
const pet = (dx, dy, extra = []) => removeBackground(paint(80, 64, [255, 0, 255], [...extra, [40 + dx, 4 + dy, 42 + dx, 14 + dy, [20, 20, 20]], [28 + dx, 14 + dy, 52 + dx, 34 + dy, [200, 160, 60]], [34 + dx, 20 + dy, 38 + dx, 24 + dy, [10, 10, 10]], [22, 34, 58, 62, [40, 80, 160]]]), 80, 64);
const still = pet(0, 0), head = findHead(still, 80, 64);
assert.ok(Math.abs(head.x - 40) <= 1 && head.y === 14 && Math.abs(head.w - 24) <= 1, JSON.stringify(head));
const moved = followHead(pet(6, -3, [[4, 0, 30, 30, [250, 120, 20]]]), 80, 64, headPatch(still, 80, 64, head), head);
assert.ok(Math.abs(moved.x - 46) <= 1 && Math.abs(moved.y - 11) <= 1, JSON.stringify(moved));

{ // share: out and back in, always in a new folder; nothing in a zip can choose where it lands
  const { exportPet, importPet, writeZip } = require('../src/share');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'share-')), jpg = Buffer.from([0xff, 0xd8, 0xff, 9, 8, 7]);
  const dir = createPetFolder(root, { name: 'Ñandú Uno', look: 'secreto' }); addImage(root, path.basename(dir), jpg);
  const [pet] = discoverPets([root]), zip = exportPet(pet, 'nandu', { name: 'Mías', phrases: [{ text: 'hola' }] });
  assert.ok(!zip.includes('secreto'));
  const got = importPet(root, zip), back = discoverPets([root]).find((p) => p.id === got.id);
  assert.ok(got.id !== pet.id && back.name === 'Ñandú Uno' && back.art === 'poses' && back.json.move === 'walk' && fs.readFileSync(back.sheet).equals(jpg));
  assert.deepStrictEqual([got.phrases.name, importPet(root, exportPet(pet, 'nandu', { fixed: true })).phrases], ['Mías', null]);
  const J = (o) => Buffer.from(JSON.stringify(o));
  const evil = importPet(root, writeZip([['x/../../fuera.txt', jpg], ['p/pet.json', J({ id: '../../mal', displayName: '../../mal', spritesheetPath: '../a.jpg' })], ['p/a.jpg', jpg], ['p/virus.exe', jpg]]));
  assert.deepStrictEqual([path.dirname(path.join(root, evil.id)), fs.readdirSync(path.join(root, evil.id)).sort()], [root, ['pet.json', 'spritesheet.jpg']]);
  const before = fs.readdirSync(root).length;
  for (const bad of [Buffer.from('hola'), zip.subarray(0, 90), zip.subarray(60), writeZip([['a.jpg', jpg]]), writeZip([['pet.json', J({ id: 'a' })]]), writeZip([['pet.json', J({ id: 'a' })], ['a.png', Buffer.from('MZ')]]), writeZip([['pet.json', Buffer.from('[]')], ['a.jpg', jpg]])]) assert.throws(() => importPet(root, bad));
  assert.strictEqual(fs.readdirSync(root).length, before);
  fs.rmSync(root, { recursive: true, force: true });
}

assert.ok(fs.readFileSync(path.join(__dirname, '../extension/background.js'), 'utf8').includes("'http://127.0.0.1:47821/event'")); // same door as the app

{ // what the app brings, with the one that shows up the first time
  const { petRoots, DEFAULT_PET } = require('../src/pets');
  const brought = discoverPets([petRoots().at(-1)]);
  assert.deepStrictEqual(brought.map((p) => [p.id, p.at]), [['sloppet', 0]]);
  assert.ok(brought.some((p) => p.id === DEFAULT_PET));
}

{ // a pet from before gets its new sheet: replaced, and the first one kept where the app does not read it
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'upgrade-')), jpg = Buffer.from([0xff, 0xd8, 0xff, 1]), png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 2]);
  const dir = createPetFolder(root, { name: 'Uno' }), names = () => fs.readdirSync(dir).sort();
  fs.writeFileSync(path.join(dir, 'mi dibujo.JPG'), jpg);
  upgradeImage(discoverPets([root])[0], png);
  assert.deepStrictEqual(names(), ['PROMPT.txt', 'anterior.JPG.bak', 'pet.json', 'spritesheet.png']);
  upgradeImage(discoverPets([root])[0], Buffer.concat([png, png])); // again: the first one stays safe
  assert.throws(() => upgradeImage(discoverPets([root])[0], Buffer.from('MZ')));
  assert.deepStrictEqual([names(), fs.readFileSync(path.join(dir, 'anterior.JPG.bak')), fs.readFileSync(discoverPets([root])[0].sheet).length], [['PROMPT.txt', 'anterior.JPG.bak', 'pet.json', 'spritesheet.png'], jpg, 10]);
  fs.rmSync(root, { recursive: true, force: true });
}

{ // its own phrase when it appears: written, changed and removed without touching the rest
  const { setHello } = require('../src/create-pet'), root = fs.mkdtempSync(path.join(os.tmpdir(), 'hello-'));
  const dir = createPetFolder(root, { name: 'Uno', hello: ' Hola\n a todos ' }), json = () => JSON.parse(fs.readFileSync(path.join(dir, 'pet.json'), 'utf8')), { hello, ...rest } = json();
  assert.strictEqual(hello, 'Hola a todos');
  setHello(dir, 'Otra'); assert.deepStrictEqual(json(), { ...rest, hello: 'Otra' });
  setHello(dir, '  '); assert.deepStrictEqual(json(), rest);
  assert.ok(!('hello' in JSON.parse(fs.readFileSync(path.join(createPetFolder(root, { name: 'Dos' }), 'pet.json'), 'utf8'))));
  fs.rmSync(root, { recursive: true, force: true });
}

{ // held by the mouse
  const { swing, grabbedPose } = require('../src/motion');
  const h = { angle: 0, speed: 0 };
  for (let i = 0; i < 60; i++) swing(h, 1 / 60, 0.6);
  assert.ok(h.angle > 0.3 && h.angle < 1.2);
  for (let i = 0; i < 180; i++) swing(h, 1 / 60, 0);
  assert.ok(Math.abs(h.angle) < 0.01); // settles
  assert.deepStrictEqual([[100, 0, 4], [700, 0, 4], [800, 0, 4], [5000, 3000, 4], [5000, 3000, 1]].map((a) => grabbedPose(...a)), [0, 2, 1, 3, 0]);
}

{ // companions: every scene ends with everybody back home, inside the screen; one can be taken or called away at any moment
  const { createParty, SCENES } = require('../src/party');
  for (const scene of Object.keys(SCENES)) for (const n of [2, 3, 4, 8]) for (const cut of [null, 'drop', 'busy']) for (const when of cut ? [0, 3, 9] : [0]) {
    const places = [{ x: 1100, y: 500 }, { x: 150, y: 80 }, { x: 600, y: 500 }, { x: 620, y: 300 }, { x: 100, y: 9 }, { x: 300, y: 500 }, { x: 900, y: 500 }, { x: 1180, y: 500 }].slice(0, n), what = JSON.stringify({ scene, n, cut, when });
    const party = createParty({ places, x: 1100, y: 500, left: 100, right: 1180, gap: 114, scene });
    let t = 0, frozen = null, talk = 0, together = false;
    for (; !party.over && t < 90; t += 0.016) {
      if (cut && !frozen && t >= when) { party[cut](0); frozen = { ...party.pets[0] }; }
      const news = party.step(0.016);
      for (const p of party.pets) assert.ok(p.x >= 100 && p.x <= 1180 && p.up >= 0, what);
      if (frozen && cut === 'drop') assert.ok(!news.some((m) => m.i === 0) && party.pets[0].x === frozen.x, what);
      assert.ok(news.filter((m) => m.say).length <= 1, what);
      talk += news.filter((m) => m.say).length;
      for (const m of news) assert.ok((!m.anim || STATES[m.anim]) && Math.abs(m.look) === 1 && (!m.say || m.say.length < 60), what);
      together = together || news.filter((m) => m.anim === 'jumping').length === n;
    }
    assert.ok(party.over && t < 45, what + t);
    party.pets.forEach((p, i) => { if (!p.gone) assert.deepStrictEqual([p.x, p.y, p.up], [places[i].x, places[i].y, 0], what); });
    if (!cut) assert.ok(talk >= 2 && (scene !== 'baile' || together), what);
  }
}

// family installer: its phrases and left-out pets are taken once, and never over what the user chose
{
  const { adoptFamily } = require('../src/familia');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'familia-')), file = path.join(dir, 'familia.json'), frases = path.join(dir, 'frases.json');
  const extra = { skip: ['b'], templates: [{ id: 't1', name: 'Uno', phrases: [{ time: '', days: 'all', text: 'hola' }] }, { id: 't2', name: 'Dos', phrases: [] }], phrases: { p: 't1', q: 't2' } };
  const config = { deleted: ['a'], phrases: { q: 'default' } };
  assert.strictEqual(adoptFamily(config, file, frases), false);
  fs.writeFileSync(file, JSON.stringify(extra));
  phrases.addTemplates([{ id: 't1', name: 'Mía', phrases: [] }], frases);
  for (let i = 0; i < 2; i++) { // installed twice
    fs.writeFileSync(file, JSON.stringify(extra));
    assert.strictEqual(adoptFamily(config, file, frases), true);
    assert.ok(!fs.existsSync(file));
    assert.deepStrictEqual(config, { deleted: ['a', 'b'], phrases: { p: 't1', q: 'default' } });
    assert.deepStrictEqual(phrases.listTemplates(frases).map((x) => x.name).slice(1), ['Mía', 'Dos']);
  }
  fs.rmSync(dir, { recursive: true });
}

// update: newer versions, which files of mascotas/ count, new pets without duplicates
const { newer, petsIn, cleanIndex, fetchNewPets, latestRelease, INDEX } = require('../src/update');
assert.ok(newer('0.10.0', '0.9.9') && newer('v1.0.0', '0.9.0') && newer('0.2.1', '0.2'));
assert.ok(!newer('0.2.0', '0.2.0') && !newer('0.1.9', '0.2.0'));
assert.deepStrictEqual(cleanIndex({ a: ['pet.json', 'spritesheet.jpg', 'PROMPT.txt', 'old.jpg.bak', '../x.js', '.git/x', 'c:\\x'], '.x': ['pet.json'], 'b/c': ['pet.json'], sin: ['a.jpg'], mal: 'pet.json' }),
  { a: ['pet.json', 'spritesheet.jpg'] });
// mascotas/index.json has to match the folder: else "Actualizar" misses pets (fix: npm run mascotas)
assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'mascotas', INDEX), 'utf8')), petsIn(path.join(__dirname, '..', 'mascotas')), 'mascotas/index.json is out of date: npm run mascotas');

(async () => {
  const index = { nueva: ['pet.json', 'spritesheet.jpg'], 'misma-carpeta': ['pet.json', 'spritesheet.jpg'], 'mismo-nombre': ['pet.json', 'spritesheet.jpg'] };
  const files = {
    [`mascotas/${INDEX}`]: index,
    'mascotas/nueva/pet.json': JSON.stringify({ displayName: 'Nueva' }), 'mascotas/nueva/spritesheet.jpg': 'img',
    'mascotas/misma-carpeta/pet.json': JSON.stringify({ displayName: 'Otra' }), 'mascotas/misma-carpeta/spritesheet.jpg': 'img',
    'mascotas/mismo-nombre/pet.json': JSON.stringify({ displayName: 'pelusa' }), 'mascotas/mismo-nombre/spritesheet.jpg': 'img',
  };
  const reply = (status, body, url = '') => ({ status, ok: status < 300, url, json: async () => body, arrayBuffer: async () => Buffer.from(body) });
  const fetcher = async (url) => {
    if (url.endsWith('/releases/latest')) return reply(200, '', 'https://github.com/BenjaminWuff/SlopPets/releases/tag/v0.3.0');
    const p = decodeURIComponent(url.split('/main/')[1] || '');
    return p in files ? reply(200, files[p]) : reply(404, '');
  };
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sloppets-update-')), dest = path.join(root, 'pets');
  fs.mkdirSync(path.join(dest, 'Misma-Carpeta'), { recursive: true });
  fs.writeFileSync(path.join(dest, 'Misma-Carpeta', 'pet.json'), '{"displayName":"Mía"}');
  const got = await fetchNewPets({ dest, have: { ids: ['Misma-Carpeta'], names: ['Pelusa', 'Mía'] }, fetcher });
  assert.deepStrictEqual(got.added, [{ id: 'nueva', name: 'Nueva' }]);
  assert.deepStrictEqual(got.skipped.sort(), ['misma-carpeta', 'pelusa']);
  assert.strictEqual(fs.readFileSync(path.join(dest, 'nueva', 'spritesheet.jpg'), 'utf8'), 'img');
  assert.strictEqual(fs.readFileSync(path.join(dest, 'Misma-Carpeta', 'pet.json'), 'utf8'), '{"displayName":"Mía"}'); // untouched
  assert.ok(!fs.existsSync(path.join(root, '.actualizando')));
  assert.deepStrictEqual((await fetchNewPets({ dest, have: { ids: ['nueva', 'Misma-Carpeta'], names: ['Nueva', 'pelusa'] }, fetcher })).added, []);
  assert.deepStrictEqual(await latestRelease({ fetcher }), { version: '0.3.0', url: 'https://github.com/BenjaminWuff/SlopPets/releases/download/v0.3.0/Instalar-SlopPets.exe' });
  assert.strictEqual(await latestRelease({ fetcher: async () => reply(200, '', 'https://github.com/BenjaminWuff/SlopPets/releases') }), null); // none yet
  await assert.rejects(fetchNewPets({ dest, have: { ids: [], names: [] }, fetcher: async () => reply(404, '') }), /público/);
  fs.rmSync(root, { recursive: true, force: true });
  console.log('selfcheck OK');
})().catch((err) => { console.error(err); process.exit(1); });
