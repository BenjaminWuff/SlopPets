// The "Frases" window: what each pet says when it appears, which template it uses + the template editor.
async function drawPets() {
  if (document.activeElement.matches('#pets input')) return; // being written
  const { templates, pets, bubble } = await window.pet.phrases.list();
  document.getElementById('muted').hidden = bubble;
  document.getElementById('pets').replaceChildren(...pets.flatMap((p, i) => {
    const select = el('select', { id: `pet-${i}`, onchange: () => window.pet.phrases.assign(p.id, select.value) },
      ...templates.map((t) => new Option(t.name, t.id, false, t.id === p.template)));
    const hello = el('input', { value: p.hello, maxLength: 120, disabled: !p.mine, placeholder: 'Una al azar', ariaLabel: `Qué dice ${p.name} al aparecer`,
      title: p.mine ? 'Vacío: una distinta cada vez' : 'Esta mascota no está en tu carpeta, así que no se puede cambiar',
      oninput: async () => { document.getElementById('hello-status').textContent = (await window.pet.phrases.hello(p.id, hello.value)) ? '' : 'No pude guardar esa frase.'; } });
    return [el('label', { htmlFor: `pet-${i}`, textContent: p.name + (p.current ? ' (en pantalla)' : ''), title: p.name }), hello, select];
  }));
}
window.pet.phrases.list().then(({ pets }) => {
  const asked = new URLSearchParams(location.search).get('pet'); // the pet right-clicked to open this window
  const current = pets.find((p) => p.id === asked) || pets.find((p) => p.current);
  phraseEditor(document.getElementById('phrases'), { selected: current && current.template, onChange: drawPets });
});
window.addEventListener('focus', drawPets); // the menu or the other window may have changed something
