// The "Crear mascota" window: step 1, describe it; step 2, upload the picture. Main closes it when the pet is ready.
const form = document.getElementById('form');
const error = document.getElementById('error');
const editor = phraseEditor(document.getElementById('phrases'));

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const { name, look, move, hello, ...actions } = Object.fromEntries(new FormData(form));
  const phrases = await editor;
  if (await phrases.flush() === false) { error.textContent = 'No pude guardar las frases. Intenta de nuevo.'; return; }
  const made = await window.pet.createPet({ name, look, move, actions, hello, phrases: phrases.id });
  error.textContent = made.error || '';
  if (!made.error) askImage(made);
});
document.getElementById('cancel').addEventListener('click', () => window.close());

// ---- Step 2
const $ = (id) => document.getElementById(id);
let made = null, busy = false, upgrade = false; // upgrade: the new sheet of a pet from before

function ask(pet, steps) {
  made = pet;
  $('ask').replaceChildren(...steps.map((text) => el('li', { textContent: text })));
  $('copied').textContent = $('image-error').textContent = '';
  $('step-form').hidden = true;
  $('step-image').hidden = false;
  [...$('steps').children].forEach((li, i) => li.toggleAttribute('aria-current', i === 1));
  scrollTo(0, 0);
  $('gemini').focus();
}

function askImage(pet, copied = true) { // not copied for a pending one: the clipboard may hold the picture itself
  $('step-title').textContent = `Sube la imagen de ${pet.name}`;
  ask(pet, ['Aprieta “Abrir Gemini”.', copied ? 'Pega el prompt con Ctrl+V (ya está copiado) y mándalo.' : 'Aprieta “Copiar prompt”, pégalo en Gemini con Ctrl+V y mándalo.', 'Cuando la dibuje, pon el mouse sobre la imagen y descárgala.']);
}

function askUpgrade(pet) {
  upgrade = true;
  $('title').textContent = document.title = 'Regenerar sprites';
  $('steps').hidden = true;
  $('step-title').textContent = `Regenerar los sprites de ${pet.name}`;
  $('step-text').textContent = 'Gemini la dibuja de nuevo en una sola imagen con todo: sus poses de siempre, una caminata más fluida y las de cuando la agarras. Reemplaza a la actual, que queda guardada en su carpeta.';
  ask(pet, ['Aprieta “Copiar su imagen”, abre Gemini y pégala con Ctrl+V.', 'Aprieta “Copiar prompt”, pégalo en el mismo mensaje y mándalo.', 'Cuando la dibuje, pon el mouse sobre la imagen y descárgala.']);
  $('reference').hidden = true;
  $('sheet').hidden = false;
  $('later').textContent = 'Cancelar';
  $('later-text').textContent = '';
}

const query = new URLSearchParams(location.search);
if (query.get('upgrade')) askUpgrade({ id: query.get('upgrade'), name: query.get('name'), rows: 6 });

window.pet.pendingPets().then((list) => {
  $('pending').hidden = !list.length || upgrade;
  $('pending-list').replaceChildren(...list.map((p) => el('div', { className: 'waiting' }, p.name,
    el('button', { type: 'button', textContent: 'Subir imagen', onclick: () => askImage(p, false) }))));
});

$('gemini').addEventListener('click', () => window.pet.openGemini());
$('copy').addEventListener('click', async () => { await (upgrade ? window.pet.upgradePrompt(made.id) : window.pet.copyPrompt(made.id)); $('copied').textContent = 'Prompt copiado'; });
$('sheet').addEventListener('click', async () => { $('copied').textContent = (await window.pet.copySheet(made.id)) ? 'Imagen copiada' : 'Te abrí su carpeta: arrastra la imagen a Gemini'; });
$('later').addEventListener('click', () => window.close());

// SlopPet acts out the field being filled in.
const DOING = { idle: 'Sin hacer nada', waving: 'Saludando', 'running-right': 'Al moverse', jumping: 'Su gracia', review: 'Leyendo o buscando', running: 'Trabajando', failed: 'Cuando algo falla', waiting: 'Esperándote' };
window.pet.examplePet().then(async (pet) => {
  $('example').hidden = false;
  const player = petPlayer($('preview'), pet);
  if (!await player.ready) { $('example').hidden = true; return; }
  const act = (state) => { player.show(state); $('doing').textContent = state ? `${pet.name}: ${DOING[state].toLowerCase()}` : `${pet.name} te muestra cómo se ve`; };
  act(document.activeElement.dataset.state);
  document.addEventListener('focusin', (e) => act(e.target.dataset.state));
});

// Looked at before it is kept. Returns what is wrong with it.
async function problem(file) {
  const url = URL.createObjectURL(file), image = new Image();
  try {
    await new Promise((ok, fail) => { image.onload = ok; image.onerror = fail; image.src = url; }); // not decode(): it never ends while another window covers this one
    const { grid, bad } = window.PetSheet.cutSheet(image);
    if (grid.rows !== made.rows || bad.length > 8) return `No encontré las ${made.rows * 4} poses en ${made.rows} filas de 4. Pídele a Gemini que la repita así, con las poses bien separadas.`;
    return '';
  } finally { URL.revokeObjectURL(url); }
}

async function upload(file) {
  if (!made || busy) return;
  if (!file) { $('image-error').textContent = 'Eso no es una imagen. Descárgala de Gemini y súbela.'; return; }
  busy = true;
  $('drop').classList.add('busy');
  $('image-error').textContent = '';
  let error = '';
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    error = await problem(file) || await (upgrade ? window.pet.upgradeImage : window.pet.addImage)(made.id, bytes);
  } catch { error = 'No pude leer ese archivo. Prueba descargándolo de nuevo.'; }
  $('image-error').textContent = error || '';
  busy = false;
  $('drop').classList.remove('busy');
  $('file').value = ''; // the same file can be tried again
}
$('file').addEventListener('change', (e) => e.target.files.length && upload(e.target.files[0]));
// The whole window takes the drop, so a near miss doesn't open the file instead.
document.addEventListener('dragover', (e) => { e.preventDefault(); $('drop').classList.add('over'); });
document.addEventListener('dragleave', () => $('drop').classList.remove('over'));
document.addEventListener('drop', (e) => { e.preventDefault(); $('drop').classList.remove('over'); upload(e.dataTransfer.files[0]); });
document.addEventListener('paste', (e) => { if (made && e.clipboardData.files.length) upload(e.clipboardData.files[0]); });
