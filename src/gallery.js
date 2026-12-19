// The "Invocar mascota" window: every pet showing what it does, the newest first.
const $ = (id) => document.getElementById(id);
const cards = new Map(); // id -> { root, url, … }: kept between updates, so no drawing is loaded twice
const plain = (text) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

function makeCard(pet) {
  const root = document.createElement('article'), canvas = document.createElement('canvas'), stage = document.createElement('div');
  const name = document.createElement('h2'), badge = document.createElement('span'), actions = document.createElement('div');
  root.className = 'pet'; stage.className = 'stage'; badge.className = 'badge'; actions.className = 'actions';
  canvas.setAttribute('aria-hidden', 'true');
  name.textContent = name.title = pet.name;
  const button = (className) => { const b = document.createElement('button'); b.type = 'button'; b.className = className; b.onclick = () => act(b.dataset.what, pet.id); actions.append(b); return b; };
  const summon = button('summon'), save = button('quiet'), remove = button('remove');
  save.textContent = 'Exportar';
  save.dataset.what = 'export';
  save.setAttribute('aria-label', `Exportar a ${pet.name}`);
  remove.textContent = '×';
  remove.title = 'Borrar';
  remove.setAttribute('aria-label', `Borrar a ${pet.name}`);
  remove.onclick = () => askDelete(pet);
  remove.hidden = !pet.mine; // the one of the app always stays
  stage.append(canvas, badge, remove);
  root.append(stage, name, actions);
  petPlayer(canvas, pet).ready.then((ok) => { if (!ok) stage.classList.add('broken'); });
  return { root, badge, summon, url: pet.sheetUrl, name: pet.name };
}

function show({ pets, max }) {
  const on = pets.filter((p) => p.on).length;
  $('count').textContent = `${on} de ${max} en pantalla`;
  for (const id of [...cards.keys()]) if (!pets.some((p) => p.id === id)) { cards.get(id).root.remove(); cards.delete(id); }
  pets.forEach((p, i) => {
    let c = cards.get(p.id);
    if (c && (c.url !== p.sheetUrl || c.name !== p.name)) { c.root.remove(); c = null; } // a new drawing
    if (!c) cards.set(p.id, c = makeCard(p));
    c.root.classList.toggle('on', p.on);
    c.badge.textContent = p.main ? 'Principal' : p.on ? 'En pantalla' : '';
    c.summon.dataset.what = p.on ? 'out' : 'summon';
    c.summon.textContent = p.on ? 'Sacar' : 'Invocar';
    c.summon.setAttribute('aria-label', `${c.summon.textContent} a ${p.name}`);
    c.summon.disabled = p.on ? on === 1 : on >= max;
    c.summon.title = !c.summon.disabled ? '' : p.on ? 'Es la única en pantalla' : `Máximo ${max} a la vez: saca una primero`;
    if ($('pets').children[i] !== c.root) $('pets').insertBefore(c.root, $('pets').children[i] || null);
  });
  filter();
}

function filter() {
  const q = plain($('search').value);
  let found = 0;
  for (const c of cards.values()) { const hit = plain(c.name).includes(q); c.root.hidden = !hit; found += hit; }
  $('empty').hidden = found > 0;
  $('empty').textContent = cards.size ? `Ninguna mascota se llama “${$('search').value.trim()}”.` : 'Todavía no tienes mascotas. Crea la primera.';
}

const act = async (what, id) => show(await window.pet.galleryDo(what, id));
function askDelete(pet) {
  const sure = $('sure');
  $('sure-title').textContent = `¿Borrar a ${pet.name} para siempre?`;
  sure.returnValue = '';
  sure.onclose = () => { if (sure.returnValue === 'yes') act('delete', pet.id); };
  sure.showModal();
}
const refresh = async () => show(await window.pet.gallery());
$('search').addEventListener('input', filter);
$('import').addEventListener('click', () => act('import'));
$('create').addEventListener('click', () => window.pet.openCreator());
window.addEventListener('focus', refresh); // the menu or a new pet may have changed something
refresh();
