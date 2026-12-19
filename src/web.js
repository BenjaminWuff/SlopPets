// The "Conectar el navegador" window. Browsers don't let an app install an extension, so it leaves each step one action away.
const $ = (id) => document.getElementById(id);

window.pet.web.browsers().then((list) => {
  $('browsers').replaceChildren(...list.map(({ id, name }) => {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = `Abrir ${name}`;
    b.onclick = async () => { $('copied').textContent = `Copié ${await window.pet.web.open(id)}. Pégalo arriba, donde van las direcciones.`; };
    return b;
  }));
  if (!list.length) $('copied').textContent = 'No encontré Chrome ni Edge en este PC.';
});
$('tile').addEventListener('dragstart', (e) => { e.preventDefault(); window.pet.web.drag(); });
$('path').addEventListener('click', async () => { await window.pet.web.copyPath(); $('path-copied').textContent = 'Copiada'; });
$('close').addEventListener('click', () => window.close());
window.pet.web.onConnected(() => { $('steps').hidden = true; $('done').hidden = false; $('close').focus(); });
