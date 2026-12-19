// Picks a phrase template and edits the user's own ones. Everything is saved as it is typed.
// Used by the "Crear mascota" and "Frases" windows.
const DAY_NAMES = [['week', 'Lunes a viernes'], ['all', 'Todos los días'], ['1', 'Lunes'], ['2', 'Martes'], ['3', 'Miércoles'], ['4', 'Jueves'], ['5', 'Viernes'], ['6', 'Sábado'], ['0', 'Domingo']];

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

// onChange(templates) runs when the list of templates or a name changes.
async function phraseEditor(root, { selected = 'default', onChange = () => {} } = {}) {
  const UNNAMED = 'Mis frases';
  let templates = [], current = null, timer = null, failed = false, saving = Promise.resolve();

  const select = el('select', { ariaLabel: 'Plantilla de frases' });
  const body = el('div');
  const status = el('p', { className: 'status', role: 'status' });
  const button = (text, onclick, props = {}) => el('button', { type: 'button', textContent: text, onclick, ...props });
  // Asked here and not with confirm(): that stops every window of the app, pets included, and Windows may not give the keyboard back.
  const remove = button('Eliminar', () => (sure(remove.dataset.sure !== 'yes') ? note(`¿Eliminar "${current.name}"? Las mascotas que la usan vuelven a la predeterminada.`) : deleteCurrent()), { className: 'quiet', onblur: () => sure(false) });
  function sure(asking) {
    remove.dataset.sure = asking ? 'yes' : '';
    remove.textContent = asking ? 'Sí, eliminar' : 'Eliminar';
    return asking;
  }
  root.append(
    el('div', { className: 'row' }, select,
      button('+ Nueva', () => add({ name: UNNAMED, phrases: [] }), { title: 'Crear una plantilla vacía' }),
      button('Duplicar', () => add({ name: `${current.name} (copia)`.slice(0, 40), phrases: current.phrases }), { title: 'Crear una plantilla a partir de esta' }),
      remove),
    body, status);

  const note = (text, bad) => { status.textContent = text; status.classList.toggle('error', Boolean(bad)); };

  function drawSelect() {
    select.replaceChildren(...templates.map((t) => new Option(t.name, t.id, false, t.id === current.id)));
  }

  async function reload(id) {
    templates = (await window.pet.phrases.list()).templates;
    failed = false;
    current = templates.find((t) => t.id === id) || templates[0];
    drawSelect();
    drawBody();
    onChange(templates);
  }

  async function add(template) {
    if (await flush() === false) return;
    const { saved, error } = await window.pet.phrases.save(template);
    if (error) return note(error, true);
    await reload(saved.id);
    note('');
    const name = body.querySelector('input');
    name.focus(); name.select();
  }

  async function deleteCurrent() {
    clearTimeout(timer); timer = null;
    try { await window.pet.phrases.remove(current.id); } catch { return note('No pude eliminarla. Intenta de nuevo.', true); }
    await reload('default');
    note('Plantilla eliminada');
  }

  function save() {
    clearTimeout(timer); timer = null;
    const { id, name, phrases } = current;
    saving = saving.then(async () => {
      const { error } = await window.pet.phrases.save({ id, name, phrases }).catch((err) => ({ error: err.message }));
      failed = Boolean(error);
      const now = error && await window.pet.phrases.list().catch(() => null);
      if (now && !now.templates.some((t) => t.id === id)) { // deleted from the other window
        await reload('default');
        note('Esa plantilla ya no existe. Quedó la predeterminada.');
        return true;
      }
      note(error ? `No pude guardar: ${error}` : 'Guardado', error);
      if (!error) { drawSelect(); onChange(templates); }
      return !error;
    });
    return saving;
  }
  const changed = () => { note('Guardando…'); clearTimeout(timer); timer = setTimeout(save, 350); };
  const flush = () => (timer || failed ? save() : saving); // resolves to false if it can't be saved; asked again, it tries again
  window.addEventListener('pagehide', () => { if (timer) save(); });

  function phraseRow(phrase) {
    const row = el('div', { className: 'phrase' });
    const time = el('input', { type: 'time', value: phrase.time, ariaLabel: 'Hora', oninput: () => { phrase.time = time.value; changed(); } });
    const days = el('select', { ariaLabel: 'Días', onchange: () => { phrase.days = days.value; changed(); } }, ...DAY_NAMES.map(([v, label]) => new Option(label, v, false, v === phrase.days)));
    const text = el('input', { value: phrase.text, maxLength: 160, placeholder: 'Qué dice', ariaLabel: 'Frase', oninput: () => { phrase.text = text.value; changed(); } });
    row.append(time, days, text, button('×', () => { current.phrases.splice(current.phrases.indexOf(phrase), 1); row.remove(); changed(); }, { className: 'quiet', title: 'Quitar frase', ariaLabel: 'Quitar frase' }));
    return row;
  }

  function drawBody() {
    sure(false);
    remove.hidden = Boolean(current.fixed);
    if (current.fixed) {
      const dayName = Object.fromEntries(DAY_NAMES);
      body.replaceChildren(el('ul', { className: 'fixed', tabIndex: 0, ariaLabel: 'Frases de la plantilla predeterminada' }, ...current.phrases.map((p) =>
        el('li', {}, el('span', { textContent: p.time ? p.time + (p.days === 'week' ? '' : ` ${dayName[p.days]}`) : 'Al azar' }), p.text))));
      note('Esta plantilla no se edita. Usa Duplicar para partir de ella.');
      return;
    }
    const name = el('input', { value: current.name, maxLength: 40, oninput: () => { current.name = name.value.trim() || UNNAMED; changed(); }, onchange: () => { name.value = current.name; } });
    const rows = el('div', {}, ...current.phrases.map(phraseRow));
    body.replaceChildren(
      el('label', {}, 'Nombre de la plantilla', name),
      el('p', { className: 'hint', textContent: 'Con hora, la dice justo a esa hora. Sin hora, al azar, más o menos una vez por hora.' }),
      el('div', { className: 'heads' }, el('span', { textContent: 'Hora' }), el('span', { textContent: 'Días' }), el('span', { textContent: 'Frase' })),
      rows,
      button('+ Agregar frase', () => {
        const phrase = { time: '', days: 'week', text: '' };
        current.phrases.push(phrase);
        const row = phraseRow(phrase);
        rows.append(row);
        row.querySelector('input').focus();
      }, { className: 'add' }));
    note('');
  }

  select.onchange = async () => {
    const id = select.value;
    if (await flush() === false) { drawSelect(); return; } // not saved: stay here, so nothing is lost
    await reload(id);
  };
  await reload(selected);
  return { flush, get id() { return current.id; } };
}
