// "Crear mascota": a pet folder + a prompt ready to paste in an image AI, with nothing to fill in.
// The AI only draws 24 still poses, in one sheet; the app moves them (motion.js).
const fs = require('fs');
const path = require('path');
const { SHEETS } = require('./motion');
const { countRows, removeBackground } = require('./poses');

function slugify(name) {
  return name.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
}

const oneLine = (text, max) => String(text || '').replace(/\s+/g, ' ').trim().slice(0, max);

// What the user can write for each action (all optional) and what goes in the prompt otherwise.
const ACTIONS = {
  idle: 'un gesto muy suyo',
  waving: 'saluda de forma exagerada',
  waiting: 'aburrido de esperar, mirando la hora con cara de "¿y?"',
  walking: '',
  gag: 'su acción más famosa, absurda y exagerada',
  review: 'mira por una lupa, con un ojo gigante y cara de sospecha',
  running: 'teclea furioso en un laptop, transpirando',
  failed: 'algo le explota en la cara y queda chamuscado, echando humo',
};

// Body rules and the 8 frames of rows 2 and 3 (poses 5 to 12), by how the character gets around.
const MOVES = {
  walk: {
    body: 'Camina con sus piernas. Proporción de caricatura: cabeza grande, cuerpo chico.',
    title: 'CAMINATA hacia la derecha, de perfil. Son 2 pasos completos: 4 cuadros por paso',
    how: 'La pierna A es la más cercana a quien mira; la pierna B es la de atrás y va pintada un tono más oscuro en los 8 cuadros, para no confundirlas. Del 5 al 8 avanza la pierna B; del 9 al 12 avanza la A. Los brazos se mueven al revés que las piernas. Si tiene cuatro patas, "pierna A" es la pata delantera de este lado junto con la trasera del otro lado, y "pierna B" son las otras dos.',
    frames: [
      'Contacto: la pierna A estirada adelante, apoyando el talón; la pierna B estirada atrás, en punta de pie.',
      'Baja: todo el peso cae sobre la pierna A, con la rodilla doblada; el pie B recién se despega atrás.',
      'Cruza: la pierna A derecha bajo el cuerpo; la pierna B doblada, con la rodilla pasando justo al lado de la A.',
      'Sube: empinado sobre la pierna A, que ya quedó atrás; la pierna B se estira hacia adelante, todavía en el aire.',
      'Contacto, al revés que el 5: la pierna B estirada adelante, apoyando el talón; la pierna A estirada atrás, en punta de pie.',
      'Baja, al revés que el 6: todo el peso cae sobre la pierna B, con la rodilla doblada; el pie A recién se despega atrás.',
      'Cruza, al revés que el 7: la pierna B derecha bajo el cuerpo; la pierna A doblada, con la rodilla pasando justo al lado de la B.',
      'Sube, al revés que el 8: empinado sobre la pierna B, que ya quedó atrás; la pierna A se estira hacia adelante, todavía en el aire.',
    ],
    same: 'Los 8 son DISTINTOS entre sí: no repitas ninguno. El error típico es dibujar solo "piernas abiertas, piernas juntas" y repetirlo: así NO sirve. Las piernas abiertas del todo aparecen solo en el 5 y el 9, y la fila 3 no es una copia de la fila 2: en ella las piernas están cambiadas. Solo cambian las piernas y los brazos; la cabeza, los ojos, la boca y el torso son idénticos en todos.',
  },
  roll: {
    body: 'Se mueve sobre sus ruedas u orugas. NO tiene piernas, pies ni zapatos: no se los dibujes en ninguna pose. Si una acción necesita manos, usa brazos mecánicos delgados.',
    title: 'AVANZANDO hacia la derecha, rodando',
    how: 'No tiene piernas ni pies: avanza sobre sus ruedas u orugas.',
    frames: [
      'Ruedas u orugas en su posición inicial; nace una nubecita de polvo atrás.',
      'Ruedas u orugas giradas 1/8 de vuelta; el polvo crece.',
      'Ruedas u orugas giradas 2/8 de vuelta; el polvo llega a su mayor tamaño.',
      'Ruedas u orugas giradas 3/8 de vuelta; el polvo empieza a alejarse.',
      'Ruedas u orugas giradas 4/8 de vuelta; ese polvo se deshace y nace otra nubecita.',
      'Ruedas u orugas giradas 5/8 de vuelta; la segunda nubecita crece.',
      'Ruedas u orugas giradas 6/8 de vuelta; la segunda llega a su mayor tamaño.',
      'Ruedas u orugas giradas 7/8 de vuelta; la segunda se deshace.',
    ],
    same: 'Solo cambian las ruedas u orugas y el polvo. El cuerpo es idéntico en los 8: nivelado, sin inclinarse, en la misma posición y con la misma cara.',
  },
  fly: {
    body: 'Vuela o flota, nunca toca el suelo. No le agregues piernas, alas ni otras partes que no tenga de verdad.',
    title: 'VOLANDO hacia la derecha, de perfil. Es un aleteo completo',
    how: 'Si no tiene alas, mueve lo que lo impulsa (hélice, capa, fuego, cola), sin agregarle partes nuevas.',
    frames: ['Alas arriba del todo.', 'Alas bajando, a un cuarto del recorrido.', 'Alas a la mitad, bajando con fuerza.', 'Alas bajando, casi abajo.', 'Alas abajo del todo.', 'Alas subiendo, a un cuarto del recorrido.', 'Alas a la mitad, subiendo, con las puntas dobladas hacia abajo.', 'Alas subiendo, casi arriba.'],
    same: 'Los 8 son DISTINTOS entre sí. Solo cambia lo que lo impulsa; el cuerpo es idéntico en todos, en la misma posición y con la misma cara.',
  },
};

// For the 8 frames of every way of moving. To the right only: the app mirrors them to go left, so one that looks left would walk backwards.
const MOVING = `REGLAS DE ESTOS 8 CUADROS (mandan sobre cualquier otra indicación, también sobre la descripción del personaje):
- SIEMPRE HACIA LA DERECHA: en los 8, la cara, el cuerpo y el avance apuntan al borde derecho de la imagen. Ninguno mira a la izquierda, de frente ni hacia atrás, y la fila 3 mira al mismo lado que la fila 2. No dibujes la versión hacia la izquierda: el programa la hace solo, como espejo.
- BOCA CERRADA: si tiene boca, va cerrada y exactamente igual en los 8, aunque en la pose 1 la tenga abierta. Mientras se mueve no habla, no grita, no se ríe, no jadea ni muestra los dientes o la lengua.
- ANIMACIÓN FLUIDA: cada cuadro continúa el movimiento del anterior con un cambio pequeño y parejo, sin saltos ni poses repetidas, y del 12 al 5 sigue igual de suave. La cabeza y el torso quedan en el mismo punto de su cuadro: avanza como en una cinta de correr.`;

// The one sheet with everything. Pose order = SHEETS[24] in motion.js. who: the paragraphs about the character; a: what it does, by action.
const sheetPrompt = (who, m, walking, a) => `Dibuja UNA hoja de sprites (sprite sheet) para ANIMAR una mascota de escritorio.

PARA QUÉ ES: un programa corta la imagen en una cuadrícula exacta de 4 columnas por 6 filas y muestra las poses una tras otra en el mismo lugar, como un dibujo animado. Por eso cada pose es un cuadro de animación y todas tienen que calzar entre sí: si el personaje cambia de tamaño, de posición o de diseño, la animación tiembla y se ve mal.

FORMATO: una sola imagen VERTICAL (2:3, más alta que ancha), en la máxima resolución, con 24 poses del mismo personaje en 6 filas de 4:
- Fila 1: quieto, gesto, saludo, espera.
- Filas 2 y 3: cómo se mueve, 8 cuadros seguidos.
- Fila 4: su gracia en 3 cuadros, y revisando.
- Fila 5: trabajando en 2 cuadros, y algo sale mal en 2 cuadros.
- Fila 6: lo agarran, 4 cuadros.

${who}

REGLAS QUE NO PUEDES ROMPER
1. MISMO TAMAÑO: copia el personaje de la pose 1 en las otras 23, con el mismo alto, ancho, proporciones, colores y detalles. Siempre a la misma distancia: no lo acerques, alejes ni achiques para que quepa un efecto.
2. CUERPO COMPLETO Y NADA CORTADO: en las 24 poses se ve el personaje entero, de la cabeza hasta los pies (o hasta su parte más baja). Nunca un busto ni medio cuerpo, tampoco cuando trabaja: el laptop, la mesa o cualquier objeto va al lado o delante sin taparle las piernas, y nunca lo corta una línea de escritorio. Cada pose va en el centro de su propio cuadro invisible (un cuarto del ancho por un sexto del alto de la imagen) y ocupa como máximo el 75% de él. Brazos, antenas, armas, humo y explosiones también caben completos adentro, lejos del borde de la imagen y de las poses vecinas. Si un efecto no cabe, dibuja el efecto más chico, nunca el personaje.
3. SOLO LO QUE TIENE: no le agregues partes del cuerpo que el personaje no tiene.
4. FONDO LISO magenta puro #FF00FF, el mismo en toda la imagen: ni rojo ni rosado, sin degradado y sin recuadros de otro color detrás de las poses. Sin suelo, líneas, marcos, números ni texto. No uses magenta ni rosado fuerte en el personaje ni en los efectos.
5. CERO SOMBRAS: nada de sombra bajo los pies, en el suelo, detrás del personaje ni de los objetos, aunque salte, vuele o cuelgue. Tampoco brillo, resplandor ni transparencias: los efectos son de color sólido. El magenta llega parejo hasta el contorno.
6. MISMO SUELO: en las filas 1 a 5, el personaje se apoya exactamente a la misma altura de su cuadro.

FILA 1
1. Quieto, con su cara típica. Es la pose de referencia.
2. Misma posición que la 1, pero haciendo esto: ${a.idle}.
3. Saludo: ${a.waving}.
4. Esperando: ${a.waiting}.

FILAS 2 Y 3: ${m.title}. Son 8 cuadros seguidos de una sola animación que se repite en bucle: después del 12 vuelve el 5.${walking ? ` Forma de moverse: ${walking}.` : ''}
${m.how}
${m.frames.map((f, i) => `${i + 5}. ${f}`).join('\n')}
${m.same}
${MOVING}

FILA 4
Su gracia, la acción que lo hace único, es: ${a.gag}. Muéstrala en 3 cuadros:
13. Se prepara, justo antes de hacerlo, con cara de maldad.
14. Lo hace: el momento más exagerado de la acción.
15. Celebra, feliz, justo después.
16. Revisando: ${a.review}.

FILA 5
17. Trabajando: ${a.running}.
18. Igual que la 17, cambiando solo la parte que se mueve al hacerlo (por ejemplo, las manos). Las poses 17 y 18 se alternan rápido.
Algo sale mal: ${a.failed}. Cuéntalo en 2 cuadros:
19. El momento en que pasa, con cara de espanto.
20. Cómo queda después, derrotado.

FILA 6: LO AGARRAN. Una mano invisible lo tomó desde arriba, por la nuca o la parte más alta del cuerpo, y lo tiene colgando en el aire. NO dibujes la mano, ni un cursor, ni una cuerda. Está de frente, estirado hacia abajo por su propio peso y sin tocar el suelo. La cabeza queda en el mismo lugar en los 4: lo que cambia es el cuerpo que cuelga. Es una escena CÓMICA: está indignado, no sufriendo. En ninguno está triste, llorando ni con pena.
21. La sorpresa: cara de "¡¿OYE, QUÉ TE PASA?!", ojos enormes, cejas arriba, boca abierta y los brazos (o lo que tenga) abiertos hacia los lados. Nada sube más arriba que la cabeza.
22. Patalea para soltarse: el cuerpo se balancea hacia la izquierda. Furioso de caricatura: ceño fruncido, dientes apretados y mejillas infladas.
23. Patalea para el otro lado: el cuerpo se balancea hacia la derecha, con la misma furia, ahora reclamando a gritos.
24. Digno y ofendido: cuelga quieto, de brazos cruzados (si tiene brazos), con una ceja levantada y mirando de reojo con cara de "¿ya terminaste?".

Antes de entregar, revisa como animador: son 24 poses en 6 filas de 4, en orden, todas de cuerpo completo, ninguna cortada, ninguna con sombra, las 8 de moverse son distintas, miran todas a la derecha y tienen la boca cerrada, y al pasar de una a otra el personaje no cambia de tamaño ni de diseño.
`;

function promptText(name, look, move, actions) {
  const a = Object.fromEntries(Object.keys(ACTIONS).map((key) => [key, oneLine(actions && actions[key], 300) || ACTIONS[key]])), m = MOVES[move];
  return sheetPrompt(`PERSONAJE: ${name}${look ? `. ${look}` : ''}
Si adjunté una imagen de referencia, el personaje es ese: copia su cara, colores, ropa y detalles.
CUERPO: ${m.body}
ESTILO: caricatura cómica, contorno negro grueso, colores planos, expresiones muy exageradas, humor absurdo. Si la descripción del PERSONAJE pide otra cosa, manda la descripción.`, m, a.walking, a);
}

// Temporary, until the pets from before have their new sheet: everything named "upgrade", here and in the other files.
// Asks for the whole new sheet from the old one: the drawing already tells what it does, except how it moves (in its first prompt).
function upgradePrompt(pet) {
  let first = '';
  try { first = fs.readFileSync(path.join(pet.dir, 'PROMPT.txt'), 'utf8'); } catch {}
  const [, walking] = / Forma de moverse: (.+)\.$/m.exec(first) || [], m = MOVES[Object.hasOwn(MOVES, pet.json.move) ? pet.json.move : 'walk'];
  const same = (what) => `lo mismo que hace en la hoja adjunta cuando ${what}`;
  return sheetPrompt(`PERSONAJE: es exactamente el de la imagen adjunta${pet.name ? ` (${pet.name})` : ''}. La adjunta es su hoja de sprites actual: copia su cara, colores, ropa, proporciones, estilo de dibujo y grosor del contorno. No lo rediseñes.
QUÉ HACER CON LA HOJA ADJUNTA: esta hoja nueva la REEMPLAZA, así que tiene que traer todo. Las poses que ya existen (quieto, gesto, saludo, espera, su gracia, revisando, trabajando, algo sale mal y, si los trae, los 4 cuadros en que lo agarran) vuelve a dibujarlas con la misma idea, cara y objetos, en el lugar que indica este texto. Los 8 cuadros de moverse son NUEVOS: invéntalos desde cero con las instrucciones de las filas 2 y 3. El espacio vacío de la adjunta es donde iban y lo borré a propósito; si todavía los ves, están MAL hechos: no los copies, ni su dirección, ni su boca, ni sus piernas. Si en alguna pose de la adjunta le faltan las piernas o está cortado, dibújalo completo. La adjunta puede tener menos filas: la distribución que vale es la de este texto, 6 filas de 4.
CUERPO: ${m.body}`, m, walking, {
    idle: 'el mismo gesto de la segunda pose de la hoja adjunta', waving: same('saluda'), waiting: same('espera'),
    gag: 'la misma escena de la hoja adjunta, en los 3 cuadros justo antes del de revisar',
    review: same('revisa'), running: same('trabaja'), failed: 'la misma escena de la hoja adjunta, en los 2 cuadros que siguen a los de trabajar',
  });
}

// The sheet to attach: the first it had, sharper than a redrawn one, and without its walk, or the AI copies it instead of drawing the new one.
// px: BGRA or RGBA, changed in place.
const upgradeSheet = (pet) => { const old = fs.readdirSync(pet.dir).find((f) => f.endsWith('.bak')); return old ? path.join(pet.dir, old) : pet.sheet; };
function eraseWalk(px, w, h) {
  const sheets = Object.values(SHEETS), rows = countRows(removeBackground(Uint8ClampedArray.from(px), w, h), w, h, sheets.map((s) => s.rows));
  const { cols, poses } = sheets.find((s) => s.rows === rows), back = px.slice(0, 4);
  for (const i of poses['running-right']) {
    const c = i % cols, r = Math.floor(i / cols);
    for (let y = Math.round((r * h) / rows); y < Math.round(((r + 1) * h) / rows); y++) for (let x = Math.round((c * w) / cols); x < Math.round(((c + 1) * w) / cols); x++) px.set(back, (y * w + x) * 4);
  }
}

// Changes what it says when it appears, and nothing else of its pet.json. Empty: back to the ones of the app.
const HELLO_MAX = 120;
function setHello(dir, text) {
  const file = path.join(dir, 'pet.json'), json = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
  fs.writeFileSync(file, JSON.stringify({ ...json, hello: oneLine(text, HELLO_MAX) || undefined }, null, 2) + '\n');
}

// A new empty folder named after the pet. Never reuses one.
function newFolder(root, name) {
  const base = slugify(name);
  if (!base) throw new Error('el nombre necesita al menos una letra o número');
  fs.mkdirSync(root, { recursive: true });
  let id = base, n = 2;
  while (fs.existsSync(path.join(root, id))) id = `${base}-${n++}`;
  fs.mkdirSync(path.join(root, id));
  return path.join(root, id);
}

function createPetFolder(root, { name, look, move, actions, hello } = {}) {
  const displayName = oneLine(name, 40);
  if (!Object.hasOwn(MOVES, move)) move = 'walk';
  const dir = newFolder(root, displayName), id = path.basename(dir);

  fs.writeFileSync(path.join(dir, 'pet.json'), JSON.stringify({
    id, displayName, description: 'Mascota creada con SlopPets',
    chromaKey: '#FF00FF', // marks art made by an AI: background erased, moved by the app
    move,                 // walk | roll | fly
    hello: oneLine(hello, HELLO_MAX) || undefined, // what it says when it appears; without it, the app picks one
  }, null, 2) + '\n');
  fs.writeFileSync(path.join(dir, 'PROMPT.txt'), promptText(displayName, oneLine(look, 300), move, actions));
  return dir;
}

// Pets made here that still have no drawing: [{ id, name, rows }], newest first. rows: how many its prompt asks for (older ones, fewer).
const IMAGES = { png: [0x89, 0x50, 0x4e, 0x47], jpg: [0xff, 0xd8, 0xff], webp: [0x52, 0x49, 0x46, 0x46] };
const imageExt = (data) => Object.keys(IMAGES).find((e) => IMAGES[e].every((b, i) => data[i] === b)); // by its content, not its name
const hasImage = (dir) => fs.readdirSync(dir).some((f) => /\.(png|jpe?g|webp)$/i.test(f));
function pendingPets(root) {
  let names;
  try { names = fs.readdirSync(root); } catch { return []; }
  return names.flatMap((id) => {
    const dir = path.join(root, id);
    try {
      const json = JSON.parse(fs.readFileSync(path.join(dir, 'pet.json'), 'utf8'));
      if (!json.chromaKey || json.grid || hasImage(dir) || !fs.existsSync(path.join(dir, 'PROMPT.txt'))) return [];
      const [, rows] = /(\d) filas de 4/.exec(fs.readFileSync(path.join(dir, 'PROMPT.txt'), 'utf8')) || [];
      return [{ id, name: String(json.displayName || id), rows: Number(rows) || 6, at: fs.statSync(dir).mtimeMs }];
    } catch { return []; }
  }).sort((a, b) => b.at - a.at).map(({ at, ...pet }) => pet);
}

// Puts the uploaded picture in the pet's folder, whatever it was called. Only for pets still waiting for one.
function addImage(root, id, bytes) {
  if (!pendingPets(root).some((p) => p.id === id)) throw new Error('esa mascota ya no está esperando una imagen');
  const { data, ext } = checkImage(bytes);
  fs.writeFileSync(path.join(root, id, `spritesheet.${ext}`), data);
}

// The new sheet of a pet that already had one. The first one it had is kept, with a name the app does not read.
function upgradeImage(pet, bytes) {
  const { data, ext } = checkImage(bytes), file = path.join(pet.dir, `spritesheet.${ext}`);
  if (!fs.readdirSync(pet.dir).some((f) => f.endsWith('.bak'))) fs.copyFileSync(pet.sheet, path.join(pet.dir, `anterior${path.extname(pet.sheet)}.bak`));
  fs.writeFileSync(file, data);
  if (path.resolve(pet.sheet).toLowerCase() !== path.resolve(file).toLowerCase()) fs.rmSync(pet.sheet);
}

function checkImage(bytes) {
  const data = Buffer.from(bytes);
  if (data.length > 40e6) throw new Error('la imagen pesa demasiado (máximo 40 MB)');
  const ext = imageExt(data);
  if (!ext) throw new Error('tiene que ser una imagen PNG, JPG o WEBP');
  return { data, ext };
}

module.exports = { setHello, upgradeImage, upgradePrompt, upgradeSheet, eraseWalk, newFolder, imageExt, pendingPets, addImage, createPetFolder, slugify, ACTIONS, MOVES };
