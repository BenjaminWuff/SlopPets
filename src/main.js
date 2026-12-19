const { app, BrowserWindow, Tray, Menu, ipcMain, screen, shell, nativeImage, nativeTheme, globalShortcut, clipboard, powerMonitor, dialog, systemPreferences } = require('electron');
const http = require('http');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { pathToFileURL } = require('url');
const { discoverPets, bundledPets, USER_PETS, DEFAULT_PET } = require('./pets');
const { mapEvent } = require('./events');
const { createPetFolder, pendingPets, addImage, upgradeImage, upgradePrompt, upgradeSheet, eraseWalk, setHello, slugify } = require('./create-pet');
const { exportPet, importPet } = require('./share');
const { newer, fetchNewPets, latestRelease, download } = require('./update');
const { createVisit } = require('./visit');
const { createParty, SCENES } = require('./party');
const { wanderStep } = require('./wander');
const { isFriday } = require('./clock');
const { ASSISTANTS, isConnected, connect } = require('./hooks');
const { listTemplates, getTemplate, saveTemplate, removeTemplate } = require('./phrases');
const { adoptFamily } = require('./familia');
const { CELL_W, CELL_H, PAD_X } = require('./layout');

const PORT = Number(process.env.CLAUDE_PETS_PORT) || 47821;
const TOGGLE_KEY = 'CommandOrControl+M';
const BALL_KEY = 'CommandOrControl+Shift+Q'; // free in VS Code, Visual Studio and Claude; Ctrl + one letter never is
// What a triple click ("cariño") plays: any Codex state + an emoji burst.
const PET_ANIMS = [['jumping', 'Su gracia / saltar'], ['waving', 'Saludar'], ['review', 'Revisar'], ['running', 'Trabajar'], ['waiting', 'Esperar'], ['failed', 'Accidentarse']];
const PET_FX = [['❤️', 'Corazones'], ['⭐', 'Estrellas'], ['✨', 'Brillos'], ['🎉', 'Confeti'], ['', 'Sin efecto']];
const SCALE_MIN = 0.3, SCALE_MAX = 1.2, SCALE_DEFAULT = 0.6;
const SIZES = [[0.4, 'Chica'], [0.6, 'Mediana'], [0.9, 'Grande']];
const CONFIG = path.join(app.getPath('userData'), 'config.json');

let win, tray, pets = [], config = {}, menuOpen = false, portBusy = false;
let quietUntil = 0, quietTimer = null; // "Silenciar por 1 hora"
const BUBBLE_ROOM = 130; // px kept free above and below the pet
// Each pet window also carries: headroom (empty units above the head in its cell), below (its bubble), asleep, driven (with the arrow keys), inside (the mouse), and petId if it is a companion.
const MAX_CREW = 5; // 6 with the main one
let crew = []; // windows of the companions: more pets that stay on the screen with the main one (win)
const allPets = () => [win, ...crew].filter((w) => w && !w.isDestroyed());
const toAll = (...message) => allPets().forEach((w) => w.webContents.send(...message));
const petOf = (e) => (!e.sender || (win && e.sender === win.webContents) ? win : crew.find((w) => w.webContents === e.sender)); // undefined: a guest
let party = null; // { sim, pets: their windows, timer }: the pets on screen doing something together
let visit = null; // { w: the guest's window, sim, timer, … }
let ball = null, ballTimer = null; // the window of the game being played: the ball, or one of arcade.js (then it has .arcade)
const windows = {}; // open app windows, by page

// Memory: every window in one process instead of one each, and no graphics card for a few small drawings.
// With 6 pets: 610 MB -> 200 MB.
app.commandLine.appendSwitch('process-per-site');
app.disableHardwareAcceleration();

if (!app.requestSingleInstanceLock()) app.exit(0); // quit() would still run whenReady

function loadConfig() {
  try { config = JSON.parse(fs.readFileSync(CONFIG, 'utf8')); } catch { config = {}; }
}
function saveConfig() {
  try { fs.writeFileSync(CONFIG, JSON.stringify(config, null, 2)); } catch (err) { console.error('config', err); }
}

// The uninstaller runs SlopPets.exe --desconectar: the AIs stop calling a pet that is gone. Which ones is kept in config,
// to connect them again if SlopPets comes back. With another copy open, the lock above ends this first: that one still listens.
const LEAVING = process.argv.includes('--desconectar');
if (LEAVING) {
  loadConfig();
  const was = Object.keys(ASSISTANTS).filter(isConnected), off = was.filter((id) => { try { connect(id, false); return true; } catch (err) { console.error(id, err); return false; } });
  if (off.length) { config.reconnect = off; saveConfig(); }
  app.exit(0);
}

// Saved position, or bottom-right of the primary screen if it is off every display now.
function startPosition() {
  const { w: WIN_W, h: WIN_H } = winSize();
  const onScreen = (x, y) => screen.getAllDisplays().some(({ workArea: a }) =>
    x + WIN_W / 2 >= a.x && x + WIN_W / 2 <= a.x + a.width && y + WIN_H / 2 >= a.y && y + WIN_H / 2 <= a.y + a.height);
  if (Number.isFinite(config.x) && Number.isFinite(config.y) && onScreen(config.x, config.y)) return { x: config.x, y: config.y };
  return homePosition();
}

// Window = stage (sprite + room for its effects) at the chosen scale + room for the bubble above and below.
function winSize(w = win) {
  const s = config.scale || SCALE_DEFAULT;
  const box = Math.max(200, Math.round(CELL_W * s) + 24); // what has to stay on screen: pet + bubble
  const pad = Math.round(PAD_X * s);
  return { w: box + 2 * pad, h: Math.round(CELL_H * s) + 2 * BUBBLE_ROOM, box, pad,
    top: BUBBLE_ROOM + Math.round(((w && w.headroom) || 0) * s), bottom: BUBBLE_ROOM }; // from the window's edges to the pet itself
}

// The part of the window that counts for screen edges: the pet. The empty room around it may hang out.
function petBox(w = win) {
  // our own size, not the window's: that one can be off right after crossing to a screen with other scaling
  const b = w.getBounds(), { h, box, pad, top, bottom } = winSize(w);
  return { x: b.x + pad, y: b.y + top, width: box, height: h - top - bottom };
}

function movePetBox(x, y, w = win) {
  const { pad, top } = winSize(w);
  moveTo(x - pad, y - top, w);
}

function homePosition() {
  const { w: WIN_W, h: WIN_H, pad, bottom } = winSize();
  const a = screen.getPrimaryDisplay().workArea;
  return { x: a.x + a.width - WIN_W + pad - 40, y: a.y + a.height - WIN_H + bottom }; // standing on the taskbar
}

function savePosition() {
  [config.x, config.y] = win.getPosition();
  config.companions = crew.map((w) => { const { x, y } = w.getBounds(); return { id: w.petId, x, y }; });
  saveConfig();
}

// Pull the window fully inside the work area of the display it is mostly on.
function keepOnScreen(w = win) {
  const b = petBox(w), a = screen.getDisplayMatching(b).workArea;
  const clamp = (v, min, max) => Math.min(Math.max(v, min), max);
  movePetBox(clamp(b.x, a.x, a.x + a.width - b.width), clamp(b.y, a.y, a.y + a.height - b.height), w);
}

// setBounds with a fixed size: setPosition can grow the window on scaled Windows displays.
function moveTo(x, y, w = win) {
  const size = winSize(w);
  w.setBounds({ x: Math.round(x), y: Math.round(y), width: size.w, height: size.h });
  const b = petBox(w), below = b.y - screen.getDisplayMatching(b).workArea.y < 80; // no room above for the bubble
  if (below !== w.below) w.webContents.send('bubble-below', w.below = below);
}

// Resize around the pets' feet so they grow in place.
function setScale(scale) {
  if (ball && ball.arcade) endBall(); // it is made to the old size
  cutVisit(); endParty();
  const before = allPets().map((p) => [p, p.getBounds()]);
  config.scale = Math.min(Math.max(Number(scale) || SCALE_DEFAULT, SCALE_MIN), SCALE_MAX);
  const { w, h } = winSize();
  for (const [p, b] of before) moveTo(b.x + (b.width - w) / 2, b.y + b.height - h, p);
  for (const p of crew) p.webContents.send('scale', scaleMessage());
}

function currentPet() {
  return pets.find((p) => p.id === config.petId) || pets.find((p) => p.id === DEFAULT_PET) || pets[0];
}

// picked: chosen by the user just now, so the pet says something; 'upgrade': it just got its new sheet; 'join': it comes to stay with the others
const fileUrl = (file) => `${pathToFileURL(file).href}?v=${fs.statSync(file).mtimeMs}`; // reload if the file was replaced
const petMessage = (pet, picked = false) => ({
  id: pet.id, name: pet.name, art: pet.art, json: pet.json, picked,
  sheetUrl: fileUrl(pet.sheet),
});

function sendPet(picked = false) {
  const pet = currentPet();
  if (!win || !pet) return;
  win.webContents.send('pet', petMessage(pet, picked));
  sendPhrases();
}

// config.phrases: { petId: templateId }; pets not in it use the built-in template.
const templateOf = (petId) => getTemplate((config.phrases || {})[petId]);

function sendPhrases() {
  const pet = currentPet();
  if (win && pet) win.webContents.send('phrases', templateOf(pet.id).phrases);
}

function assignPhrases(petId, templateId) {
  config.phrases = { ...config.phrases, [petId]: templateId };
  saveConfig();
  sendPhrases();
}

const scaleMessage = () => ({ scale: config.scale || SCALE_DEFAULT, min: SCALE_MIN, max: SCALE_MAX });

// Start at login. Unpackaged (npm start) we must register electron.exe + this app folder.
function loginItemOptions() {
  return app.isPackaged ? {} : { path: process.execPath, args: [path.resolve(app.getAppPath())] };
}
const startsAtLogin = () => app.getLoginItemSettings(loginItemOptions()).openAtLogin;
const setStartsAtLogin = (on) => app.setLoginItemSettings({ openAtLogin: on, ...loginItemOptions() });



function petReaction() {
  return { anim: config.petAnim || 'jumping', fx: config.petFx ?? '❤️' };
}

function sendPetReaction() {
  toAll('pet-reaction', petReaction());
}

const bubblesOn = () => config.bubble !== false && Date.now() >= quietUntil;
const sendBubble = () => toAll('bubble', bubblesOn());

function sendSettings(w) { // to a window that just loaded
  w.webContents.send('bubble', bubblesOn());
  w.webContents.send('scale', scaleMessage());
  w.webContents.send('wander', config.wander !== false);
  w.webContents.send('pet-reaction', petReaction());
  w.webContents.send('friday', friday, false);
}

function setQuiet(ms) {
  clearTimeout(quietTimer);
  quietUntil = Date.now() + ms;
  if (ms) quietTimer = setTimeout(sendBubble, ms + 50);
  sendBubble();
}

function setVisible(visible) {
  config.visible = visible;
  saveConfig();
  if (!visible) { endBall(); endVisit(); endParty(); }
  allPets().forEach((w) => (visible ? w.showInactive() : w.hide()));
  if (visible) keepOnTop();
}

// parent: the app window that asked, so the dialog opens over it
async function exportToFile(pet, parent) {
  const id = slugify(pet.name) || 'mascota';
  const { filePath } = await dialog.showSaveDialog(...(parent ? [parent] : []), { title: `Exportar a ${pet.name}`, defaultPath: path.join(app.getPath('desktop'), `${id}.zip`), filters: [{ name: 'Mascota', extensions: ['zip'] }] });
  if (!filePath) return;
  try { fs.writeFileSync(filePath, exportPet(pet, id, templateOf(pet.id))); } catch (err) { return dialog.showErrorBox('No pude exportarla', err.message); }
  shell.showItemInFolder(filePath);
}

async function importFromFile(parent) {
  const { filePaths: [file] } = await dialog.showOpenDialog(...(parent ? [parent] : []), { title: 'Importar mascota', properties: ['openFile'], filters: [{ name: 'Mascota', extensions: ['zip'] }] });
  if (!file) return;
  try {
    if (fs.statSync(file).size > 60e6) throw new Error('el archivo pesa demasiado');
    const { id, phrases } = importPet(USER_PETS, fs.readFileSync(file));
    showNewPet(id);
    if (!phrases) return;
    const t = saveTemplate({ name: phrases.name || currentPet().name, phrases: phrases.phrases });
    assignPhrases(id, t.id);
  } catch (err) { dialog.showErrorBox('No pude importarla', err.message); }
}

// ---- Updates. The app looks for a newer release by itself; one click on "¡Actualízame…!" brings the new pets of the repo
// (never one the user already has, nor one they deleted), downloads the installer and runs it. SlopPets closes and comes back alone.
const CHECK_EVERY = 6 * 3600e3, UPDATE_LABEL = '¡Actualízame, nueva versión!';
let update = null, updating = null; // the newer release, if any; and what it is doing now, in words
const updateState = () => (update ? { version: update.version, label: updating || UPDATE_LABEL, busy: !!updating } : null);
function updateStep(text) {
  if (text === updating) return;
  updating = text;
  if (windows.gallery) windows.gallery.webContents.send('gallery-update', updateState());
}

async function checkUpdate() {
  if (updating || !app.isPackaged) return; // with npm start it is updated with git pull
  let release;
  try { release = await latestRelease(); } catch { return; } // no internet: next time
  if (updating || !release || !newer(release.version, update ? update.version : app.getVersion())) return;
  update = release;
  updateStep(null);
  if (windows.gallery) windows.gallery.webContents.send('gallery-update', updateState());
  if (win && Date.now() >= quietUntil && !aiBusy()) win.webContents.send('say', '¡Hay una versión nueva! Clic derecho y actualízame.');
}

async function bringNewPets() {
  const here = [...discoverPets(), ...pendingPets(USER_PETS)];
  let folders = [];
  try { folders = fs.readdirSync(USER_PETS); } catch { /* none yet */ }
  const { added } = await fetchNewPets({ dest: USER_PETS, have: { ids: [...here.map((p) => p.id), ...folders, ...(config.deleted || [])], names: here.map((p) => p.name) } });
  if (added.length) refreshPets();
  return added;
}

async function updateApp() {
  if (updating) return;
  updateStep('Buscando…');
  const say = (message, detail, type = 'info') => dialog.showMessageBox({ type, title: 'Actualizar SlopPets', message, detail });
  let leaving = false;
  try {
    const added = await bringNewPets().catch((err) => { if (update) return []; throw err; }); // the app matters more
    const release = await latestRelease().catch((err) => { if (update) return update; throw err; });
    const petsNote = added.length ? `${added.length === 1 ? 'Llegó una mascota nueva' : `Llegaron ${added.length} mascotas nuevas`}: ${added.map((p) => p.name).join(', ')}. Invócalas en clic derecho → Invocar mascota…` : 'No hay mascotas nuevas.';
    if (!release || !newer(release.version, app.getVersion())) { update = null; say(`Ya tienes la última versión (${app.getVersion()}).`, petsNote); return; }
    if (!app.isPackaged) { say(`Hay una versión nueva (${release.version}).`, `${petsNote}\n\nEsta copia corre con npm start: actualízala con git pull.`); return; }
    update = release;
    const file = await download(release.url, path.join(app.getPath('temp'), `SlopPets-${release.version}.exe`), { onProgress: (n) => updateStep(`Descargando… ${n}%`) });
    updateStep('Instalando…');
    // SOLOAPP: no pets from the installer, they came above
    let setup;
    try {
      setup = spawn(file, ['/SILENT', '/SUPPRESSMSGBOXES', '/NORESTART', '/SOLOAPP=1'], { detached: true, stdio: 'ignore' });
      await new Promise((ok, no) => { setup.once('spawn', ok); setup.once('error', no); });
    } catch { throw new Error('Windows no dejó abrir el instalador; a veces es el antivirus. Intenta de nuevo en un rato.'); }
    setup.unref();
    leaving = true;
    setTimeout(() => app.quit(), 500); // the installer would close it anyway, and opens it again when done
  } catch (err) {
    say('No pude actualizar.', `${err.message}\n\nSigues con la versión ${app.getVersion()}, que funciona igual.`, 'error');
  } finally {
    if (!leaving) updateStep(null);
  }
}

// A pet that just arrived takes the stage.
function showNewPet(id, picked = true) {
  pets = discoverPets();
  endBall(); endVisit();
  setVisible(true);
  choosePet(id, picked);
}

// Takes the main place. If it was a companion, they swap.
function choosePet(id, picked = true) {
  const was = currentPet(), w = crew.find((c) => c.petId === id);
  config.petId = id;
  if (w && was) { w.petId = was.id; w.webContents.send('pet', petMessage(was)); }
  savePosition();
  sendPet(picked);
}

// Web AIs: browsers don't let an app open their extensions page or install anything, so the window guides the user.
const EXTENSION = path.join(__dirname, '..', 'extension');
const BROWSERS = { chrome: ['Chrome', 'Google/Chrome/Application/chrome.exe', 'chrome://extensions'], edge: ['Edge', 'Microsoft/Edge/Application/msedge.exe', 'edge://extensions'] };
const browserExe = (id) => ['ProgramFiles', 'ProgramFiles(x86)', 'LOCALAPPDATA'].map((v) => path.join(process.env[v] || '', BROWSERS[id][1])).find((f) => fs.existsSync(f));
function openWebWindow() {
  const a = screen.getPrimaryDisplay().workArea, width = 460, height = Math.min(660, a.height - 40);
  // stays above the browser, to drag from it
  openWindow('web', 'Conectar el navegador', { width, height, minWidth: 400, x: a.x + a.width - width - 20, y: a.y + a.height - height - 20, alwaysOnTop: true });
}

// Claude Code comes connected: once per PC, saying so. If they disconnect it later, it stays that way.
function connectClaudeOnce() {
  const back = config.reconnect || []; // installed again: as it was before uninstalling
  if (back.length) {
    delete config.reconnect;
    saveConfig();
    for (const id of back) if (ASSISTANTS[id] && !isConnected(id) && fs.existsSync(path.dirname(ASSISTANTS[id].file()))) connectAssistant(id, true);
  }
  if (config.claudeOffered || !fs.existsSync(path.dirname(ASSISTANTS.claude.file()))) return; // not installed yet: next start
  config.claudeOffered = true;
  saveConfig();
  if (!isConnected('claude')) connectAssistant('claude', true);
}

function connectAssistant(id, on) {
  const { name, next } = ASSISTANTS[id];
  try { connect(id, on); } catch (err) { return dialog.showErrorBox(`No pude ${on ? 'conectar' : 'desconectar'} ${name}`, err.message); }
  dialog.showMessageBox({ type: 'info', title: 'SlopPets', message: on ? `${name} conectado` : `${name} desconectado`, detail: on ? `${next}\n\nPara desconectarlo: clic derecho en la mascota → Configuración.` : 'La mascota ya no recibirá sus avisos.', buttons: ['Entendido'] });
}

// Only AI sheets of the user's own folder can get a second sheet.
const canUpgrade = (pet) => pet.art === 'poses' && path.dirname(pet.dir) === USER_PETS;

// Only pets of the user's own folder, and not the ones of the app: those would come back.
const canDelete = (pet) => path.dirname(pet.dir) === USER_PETS && !bundledPets().some((p) => p.id.toLowerCase() === pet.id.toLowerCase());

// Always asks, in the window of the pets and in its look (gallery.js): the button stays off until the box is checked, so never by a slip.
function deletePet({ id, name }) {
  openGallery();
  const page = windows.gallery.webContents, ask = () => page.send('gallery-delete', { id, name });
  if (page.isLoading()) page.once('did-finish-load', ask); else ask();
}
// What can be deleted: the user's own pets, also those still waiting for their picture
const deletable = () => [...pets.filter(canDelete), ...pendingPets(USER_PETS)];

// Goes to the recycle bin, so it can be undone.
async function removePet({ id, name }) {
  const drawn = pets.some((p) => p.id === id);
  try { await shell.trashItem(path.join(USER_PETS, id)); } catch (err) {
    return dialog.showErrorBox('No pude borrarla', `${name} sigue en su carpeta. ${err.message}`);
  }
  if (drawn) { config.deleted = [...new Set([...(config.deleted || []), id])]; saveConfig(); } // so updating doesn't bring it back
  const wasCurrent = currentPet()?.id === id;
  endVisit(); // the guest could be the deleted one
  pets = discoverPets();
  if (pets.length) tidyCrew();
  if (!wasCurrent || !pets.length) return;
  endBall();
  config.petId = currentPet().id;
  saveConfig();
  sendPet(true);
}

// on: the pet that was right-clicked, null from the tray.
function buildMenu(on) {
  const pet = currentPet(), scale = config.scale || SCALE_DEFAULT;
  const mine = [...pets.filter(canDelete), ...pendingPets(USER_PETS).map((p) => ({ ...p, name: `${p.name} (sin imagen)` }))];
  const option = (key, value) => () => { config[key] = value; saveConfig(); sendPetReaction(); };
  const onScreen = (p) => p === pet || crew.some((w) => w.petId === p.id), clicked = on && (on === win ? pet : pets.find((p) => p.id === on.petId));
  const target = clicked || pet; // what the pet options act on: the one right-clicked, the main one from the tray
  const line = { type: 'separator' };
  // a setting with a check mark; after: what to do once it is saved
  const setting = (label, key, checked, after = () => {}) => ({ label, type: 'checkbox', checked, click: (item) => { config[key] = item.checked; saveConfig(); after(item.checked); } });
  // Short on purpose: the daily things here, the rest one level down.
  return Menu.buildFromTemplate([
    ...(update ? [{ label: updating || UPDATE_LABEL, enabled: !updating, click: updateApp }, line] : []),
    {
      label: 'Jugar',
      submenu: [
        { label: 'Tirar la pelota', accelerator: BALL_KEY, registerAccelerator: false, click: takeBall },
        { label: 'Lluvia de bugs', click: () => playArcade('rain', on) },
        { label: 'Salta la barra', click: () => playArcade('hop', on) },
        { label: 'Penales', click: () => playArcade('shots', on) },
        line,
        { label: 'Bailar juntas', enabled: pets.length > 1, click: danceNow },
        { label: 'Invitar a otra mascota', enabled: !visit && !ball && pets.some((p) => !onScreen(p)), click: () => { setVisible(true); startVisit(); } },
        line,
        { label: win && win.asleep ? 'Despertar' : 'Mandar a dormir', enabled: !ball && !visit,
          click: () => { setVisible(true); toAll('sleep', !win.asleep); } },
        { label: 'Modo viernes', type: 'checkbox', checked: friday,
          click: (item) => { setVisible(true); fridayByHand = item.checked; checkFriday(); } },
      ],
    },
    { label: 'Invocar mascota…', click: openGallery },
    { label: 'Crear mascota…', click: openCreator },
    line,
    {
      label: 'Opciones de mascota',
      submenu: [
        { label: target ? `Regenerar sprites de ${target.name}…` : 'Regenerar sprites…', enabled: !!target && canUpgrade(target), click: () => openWindow('creator', 'Regenerar sprites', { query: { upgrade: target.id, name: target.name } }) },
        line,
        { label: 'Importar…', click: () => importFromFile() },
        { label: target ? `Exportar ${target.name}…` : 'Exportar…', enabled: !!target, click: () => exportToFile(target) },
        { label: 'Abrir carpeta', click: () => { fs.mkdirSync(USER_PETS, { recursive: true }); shell.openPath(USER_PETS); } },
        line,
        { label: 'Borrar definitivamente', enabled: mine.length > 0, submenu: mine.map((p) => ({ label: `${p.name}…`, click: () => deletePet(p) })) },
      ],
    },
    {
      label: 'Personalizar',
      submenu: [
        {
          label: 'Tamaño',
          submenu: [
            // checkbox, not radio: Electron always marks one radio, and a custom size matches none
            ...SIZES.map(([size, label]) => ({ label, type: 'checkbox', checked: Math.abs(scale - size) < 0.01,
              click: () => { setScale(size); win.webContents.send('scale', scaleMessage()); allPets().forEach((w) => keepOnScreen(w)); savePosition(); } })),
            line,
            { label: 'Personalizado…', click: () => { setVisible(true); win.webContents.send('sizer'); } },
          ],
        },
        {
          label: target && crew.length ? `Frases de ${target.name}` : 'Frases',
          submenu: [
            ...(target ? listTemplates().map((t) => ({ label: t.name, type: 'radio', checked: t.id === templateOf(target.id).id,
              click: () => assignPhrases(target.id, t.id) })) : []),
            line,
            { label: 'Editar frases…', click: () => openWindow('frases', 'Frases', target ? { query: { pet: target.id } } : {}) },
            line,
            setting('Mostrar globitos', 'bubble', config.bubble !== false, sendBubble),
            { label: 'Silenciar por 1 hora', type: 'checkbox', checked: Date.now() < quietUntil, enabled: config.bubble !== false,
              click: (item) => setQuiet(item.checked ? 3600e3 : 0) },
          ],
        },
        {
          label: 'Cariño (3 clics)',
          submenu: [
            ...PET_ANIMS.map(([id, label]) => ({ label, type: 'radio', checked: petReaction().anim === id, click: option('petAnim', id) })),
            line,
            ...PET_FX.map(([fx, label]) => ({ label: fx ? `${fx} ${label}` : label, type: 'radio', checked: petReaction().fx === fx, click: option('petFx', fx) })),
          ],
        },
      ],
    },
    {
      label: 'Configuración',
      submenu: [
        setting('Pasear por la pantalla', 'wander', config.wander !== false, (on) => toAll('wander', on)),
        setting('Trabajar cuando escribo', 'typing', config.typing !== false),
        setting('Recibir visitas', 'visits', config.visits !== false),
        setting('Dormirse si no uso el PC', 'naps', config.naps !== false),
        setting('Modo viernes automático', 'friday', config.friday !== false, checkFriday),
        line,
        setting('Abrir al encender el PC', 'autostart', startsAtLogin(), setStartsAtLogin),
        line,
        ...Object.entries(ASSISTANTS).map(([id, { name }]) => ({ label: `Conectar con ${name}`, type: 'checkbox', checked: isConnected(id), click: (item) => connectAssistant(id, item.checked) })),
        // Web AIs: on hold, so not offered. To bring it back:
        // { label: 'Conectar con ChatGPT, Gemini y Claude web…', click: openWebWindow },
        ...(portBusy ? [{ label: `Sin avisos: otra app usa el puerto ${PORT}`, enabled: false }] : []),
        line,
        { label: `SlopPets ${app.getVersion()}`, enabled: false },
      ],
    },
    ...(update ? [] : [{ label: updating || 'Actualizar SlopPets', enabled: !updating, click: updateApp }]),
    line,
    ...(clicked && crew.length ? [{ label: `Sacar a ${clicked.name}`, click: () => takeOut(on) }] : []),
    { label: win && win.isVisible() ? 'Ocultar' : 'Mostrar', accelerator: TOGGLE_KEY, registerAccelerator: false,
      click: () => setVisible(!win.isVisible()) },
    { label: 'Salir', click: () => app.quit() },
  ]);
}

// The pet window normally never takes the keyboard; only for its menu or while driven.
function takeFocus(w) {
  w.setFocusable(true);
  w.setSkipTaskbar(true); // becoming focusable can bring back the taskbar button
  w.focus();
}

// Picks up pets installed, or deleted from the disk, while running.
function refreshPets() {
  const was = currentPet()?.id;
  pets = discoverPets();
  if (currentPet()?.id !== was) sendPet();
  if (pets.length) tidyCrew();
}

// From the tray icon, or from a right-click on the pet itself.
function openMenu(onPet, w) {
  refreshPets();
  if (onPet === true && w.isDestroyed()) return; // it was just deleted from the disk
  const menu = buildMenu(onPet === true ? w : null);
  menu.on('menu-will-show', () => { menuOpen = true; });
  menu.on('menu-will-close', () => { menuOpen = false; });
  if (onPet !== true) return tray.popUpContextMenu(menu);
  // Windows only dismisses a popup menu on an outside click if its window is the active one,
  // so the (normally unfocusable) pet window takes focus just while its menu is open.
  takeFocus(w);
  menu.popup({ window: w, callback: () => { if (w.isDestroyed()) return; w.setFocusable(false); w.blur(); } });
}

function openWindow(page, title, { query, ...options } = {}) {
  if (windows[page] && !query) return windows[page].focus();
  if (windows[page]) windows[page].destroy(); // asked for another pet
  const w = windows[page] = new BrowserWindow({
    width: 980, height: Math.min(800, screen.getPrimaryDisplay().workArea.height - 40), minWidth: 600, minHeight: 320,
    title, backgroundColor: '#10141f', autoHideMenuBar: true, maximizable: false, fullscreenable: false,
    icon: path.join(__dirname, '..', 'assets', 'icon.ico'),
    webPreferences: { preload: path.join(__dirname, 'preload.js') }, ...options,
  });
  w.removeMenu();
  w.loadFile(path.join(__dirname, `${page}.html`), { query });
  w.on('closed', () => { if (windows[page] === w) delete windows[page]; });
}

// Rows of 5, always: wide enough for them, and never so narrow that the buttons don't fit
const openGallery = () => openWindow('gallery', 'Invocar mascota', { width: Math.min(1180, screen.getPrimaryDisplay().workArea.width - 40), minWidth: 900 });
const openCreator = () => openWindow('creator', 'Crear mascota');

let friday = false, fridayByHand = null, fridayClock = false, awayTold = false;
function checkFriday() {
  const clock = config.friday !== false && isFriday(new Date());
  if (clock !== fridayClock) fridayByHand = null; // what was chosen by hand lasts until the clock has something new to say
  fridayClock = clock;
  const now = fridayByHand ?? clock;
  if (now === friday) return;
  friday = now;
  if (friday) planVisit();
  toAll('friday', friday, true);
}

// Nobody at the PC for a while: the pet may fall asleep; and it wakes up when someone is back.
const NAP_AFTER = 100; // seconds; NAP_AGAIN_MS in renderer.js goes with it
function watchAway() {
  const seconds = powerMonitor.getSystemIdleTime(), away = config.naps !== false && seconds >= NAP_AFTER;
  if (away || awayTold) toAll('away', away ? seconds : 0);
  awayTold = away;
}

// Someone typing: the PC is in use and the mouse is still. It never knows which keys, only that there is activity.
// shortcut: scrolling or clicking without moving the mouse looks the same; telling them apart needs a keyboard hook, which antivirus dislike.
let typingSince = 0, typingTold = false, mouseAt = '';
function watchTyping() {
  const p = screen.getCursorScreenPoint(), at = `${p.x},${p.y}`, now = Date.now();
  const active = config.typing !== false && at === mouseAt && powerMonitor.getSystemIdleTime() < 1;
  mouseAt = at;
  if (!active) typingSince = 0; else if (!typingSince) typingSince = now;
  const typing = active && now - typingSince >= 1500; // a loose key or click is not typing
  if (typing !== typingTold) toAll('typing', typingTold = typing);
}

// Windows can push a topmost window behind the taskbar or another topmost app; re-assert it.
function keepOnTop() {
  if (!win || win.isDestroyed() || menuOpen) return; // don't cover our own menu
  for (const w of allPets()) {
    w.setAlwaysOnTop(true, 'screen-saver');
    if (w.isVisible()) w.moveTop();
  }
  if (ball && !ball.isDestroyed() && ball.isVisible()) ball.moveTop(); // or the pet would cover it when you go to catch it
}

// Asks where the mouse is instead of using { forward: true }: that relies on a Windows mouse hook that
// Windows may drop without notice, and then the pet could no longer be grabbed.
function watchCursor() {
  setInterval(() => {
    const p = screen.getCursorScreenPoint();
    for (const w of allPets()) {
      if (!w.isVisible()) continue;
      const b = w.getBounds(), now = p.x >= b.x && p.x < b.x + b.width && p.y >= b.y && p.y < b.y + b.height;
      if (now || w.inside) w.webContents.send('cursor', { x: p.x - b.x, y: p.y - b.y }); // once more on the way out
      w.inside = now;
    }
  }, 40);
}

// Sharing a process, only the first window keeps its see-through background: the rest turn white unless told again once loaded.
const seeThrough = (w) => w.webContents.on('dom-ready', () => w.setBackgroundColor('#00000000'));

function petWindow({ x, y }) {
  const { w, h } = winSize();
  const p = new BrowserWindow({
    x, y, width: w, height: h,
    transparent: true, frame: false, resizable: false, hasShadow: false,
    alwaysOnTop: true, skipTaskbar: true, focusable: false, show: false,
    webPreferences: { preload: path.join(__dirname, 'preload.js') },
  });
  p.setAlwaysOnTop(true, 'screen-saver');
  seeThrough(p);
  p.setIgnoreMouseEvents(true); // renderer turns clicks on over the sprite
  p.webContents.on('render-process-gone', () => setTimeout(() => { if (!p.isDestroyed()) p.reload(); }, 1000)); // they share it: if it ever fails, all come back
  return p;
}

// ---- Companions: more pets that stay on the screen. Only the main one reacts to the AI, says the phrases of the day and gets visits.
function addCompanion(id, at) { // at: where it was the last time; without it, it was chosen just now
  const pet = pets.find((p) => p.id === id), b = win.getBounds();
  if (!pet || pet === currentPet() || crew.length >= MAX_CREW || crew.some((w) => w.petId === id)) return;
  const w = petWindow(at || { x: freeSpot(), y: b.y });
  w.petId = id;
  crew.push(w);
  w.on('closed', () => { crew = crew.filter((c) => c !== w); });
  w.webContents.on('did-finish-load', () => {
    sendSettings(w);
    const now = pets.find((p) => p.id === w.petId);
    if (now) w.webContents.send('pet', petMessage(now, !at && 'join'));
    if (config.visible !== false) w.showInactive();
  });
  w.loadFile(path.join(__dirname, 'index.html'));
  nextPartyAt = Date.now() + 9000; // they get along soon
}

// The closest place beside the main one where nobody stands.
function freeSpot() {
  const me = petBox(), area = screen.getDisplayMatching(me).workArea, gap = companionGap(), x = win.getBounds().x;
  const others = allPets().map((w) => w.getBounds().x);
  for (let k = 1; k * gap < area.width; k++) for (const to of [-k * gap, k * gap]) {
    if (me.x + to >= area.x && me.x + me.width + to <= area.x + area.width && others.every((o) => Math.abs(o - x - to) > gap * 0.7)) return Math.round(x + to);
  }
  return Math.round(x - gap);
}

// Off the screen, not deleted. If it is the main one, a companion takes over right where it is.
function takeOut(w) {
  if (w === win) {
    if (!crew.length) return;
    endBall(); endVisit(); endParty();
    const next = crew[0], { x, y } = next.getBounds();
    config.petId = next.petId;
    moveTo(x, y);
    sendPet();
    w = next;
  }
  leaveParty(w); leaveBall(w);
  crew = crew.filter((c) => c !== w);
  w.destroy();
  savePosition();
}

// Those deleted from the disk leave, and nobody is there twice.
function tidyCrew() {
  for (const w of [...crew]) if (!pets.some((p) => p.id === w.petId) || currentPet().id === w.petId) takeOut(w);
}

// Always possible with two pets: whatever they were doing together stops, and if the main one is alone, another comes to dance.
function danceNow() {
  const guest = visit && visit.pet;
  setVisible(true); endBall(); endVisit(); endParty();
  if (crew.length) startParty('baile', true); else startVisit('baile', guest);
}

const companionGap = () => Math.max(190 * (config.scale || SCALE_DEFAULT), 80);

const DANCERS = 4; // at most
const PARTY_EVERY = [50, 130]; // seconds between the things they do together
let nextPartyAt = 0, lastScene = null, aiBase = 'idle';
const aiBusy = () => aiBase !== 'idle' && Date.now() - lastEventAt < (aiBase === 'waiting' ? 5 : 1) * 60e3; // as long as the renderer shows it

function partiesOnTheirOwn() {
  if (!crew.length || Date.now() < nextPartyAt || party || visit || ball || menuOpen || awayTold || windows.creator || Date.now() < quietUntil
    || !win.isVisible() || allPets().some((w) => w.driven)) return;
  const scenes = Object.keys(SCENES).filter((s) => s !== lastScene);
  startParty(lastScene !== 'baile' && Math.random() < (friday ? 0.6 : 0.3) ? 'baile' : scenes[Math.floor(Math.random() * scenes.length)]);
}

// asked: the user wants it now, so everybody comes. Otherwise whoever is asleep or working for the AI is left alone.
function startParty(scene, asked) {
  nextPartyAt = Date.now() + (PARTY_EVERY[0] + Math.random() * (PARTY_EVERY[1] - PARTY_EVERY[0])) * 1000;
  let guests = allPets().filter((w) => asked || !(w.asleep || (w === win && aiBusy())));
  if (party || visit || ball || guests.length < 2) return;
  lastScene = scene;
  if (scene === 'baile' && guests.length > DANCERS) { // some that stand next to each other, so they don't dance over the rest
    const from = Math.floor(Math.random() * (guests.length - DANCERS + 1));
    guests = guests.sort((a, b) => a.getBounds().x - b.getBounds().x).slice(from, from + DANCERS);
  }
  const half = winSize().w / 2, host = guests[0], b = petBox(host), area = screen.getDisplayMatching(b).workArea;
  const still = systemPreferences.getAnimationSettings().prefersReducedMotion;
  const places = guests.map((w) => { const p = w.getBounds(); return { x: p.x + half, y: p.y }; });
  const sim = createParty({ places, scene, x: places.reduce((sum, p) => sum + p.x, 0) / places.length, y: places[0].y, left: area.x + b.width / 2, right: area.x + area.width - b.width / 2, gap: companionGap() });
  const at = []; // where each window was put, to move it only when it changes
  let last = Date.now();
  party = { sim, pets: guests, timer: setInterval(() => {
    const now = Date.now(), news = sim.step(Math.min(now - last, 100) / 1000);
    last = now;
    guests.forEach((w, i) => {
      const p = sim.pets[i], x = Math.round(p.x - half), y = Math.round(p.y - (still ? 0 : p.up));
      if (p.gone || w.isDestroyed() || at[i] === `${x},${y}`) return;
      at[i] = `${x},${y}`;
      moveTo(x, y, w);
    });
    for (const { i, ...what } of news) {
      if (guests[i].isDestroyed()) continue;
      guests[i].webContents.send('play', what);
      if (what.say) guests[i].moveTop(); // its bubble, over the one next to it
    }
    if (sim.over) endParty();
  }, 16) };
}

function endParty() {
  if (!party) return;
  const { sim, pets: guests, timer } = party, half = winSize().w / 2;
  party = null;
  clearInterval(timer);
  guests.forEach((w, i) => {
    const { gone, home } = sim.pets[i];
    if (w.isDestroyed() || gone) return;
    w.webContents.send('play', null);
    if (!sim.over) moveTo(home.x - half, home.y, w); // cut short: back to where the user had it
  });
  allPets().forEach((w) => keepOnScreen(w));
  savePosition();
}

const inParty = (w) => { const i = party ? party.pets.indexOf(w) : -1; return i >= 0 && !party.sim.pets[i].gone ? i : -1; };

// The user took this one: it is theirs at once and the others go on.
function leaveParty(w) {
  const i = inParty(w);
  if (i < 0) return;
  party.sim.drop(i);
  w.webContents.send('play', null);
}

function createWindow() {
  win = petWindow(startPosition());
  win.loadFile(path.join(__dirname, 'index.html'));
  win.webContents.on('did-finish-load', () => {
    sendPet();
    sendSettings(win);
    checkFriday();
    keepOnScreen();
    if (config.visible !== false) win.showInactive();
  });
}

function startServer() {
  const server = http.createServer((req, res) => {
    if (req.method !== 'POST' || req.url !== '/event') { res.writeHead(404).end(); return; }
    let body = '', size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size <= 5e6) body += chunk; // big Write payloads: keep the head, it has the event name
    });
    req.on('end', () => {
      res.writeHead(204).end(); // empty 2xx = success with no decision for Claude Code
      let event;
      try { event = JSON.parse(body); } catch { return; }
      const action = mapEvent(event);
      if (event && event.hook_event_name === 'WebConnected' && windows.web) windows.web.webContents.send('web-connected');
      lastEventAt = Date.now();
      if (!action || !win) return;
      if (action.base) aiBase = action.base;
      if (action.base === 'waiting') cutVisit(); // Claude has a question: that goes first
      if (aiBusy() && inParty(win) >= 0 && !party.sim.pets[inParty(win)].busy) { party.sim.busy(inParty(win)); win.webContents.send('play', null); }
      win.webContents.send('event', action);
      for (const w of crew) w.webContents.send('event', {}); // the AI is working: no pretending to work or to fail
    });
  });
  server.on('error', (err) => {
    console.error('server', err.message);
    portBusy = true;
    if (tray) tray.setToolTip(`SlopPets: puerto ${PORT} ocupado, no recibirá eventos`);
  });
  server.listen(PORT, '127.0.0.1');
}

// ---- Ball game: a see-through window over the pet's screen runs it and says where each pet goes. All those on the screen play.
// It starts in the user's hand: click and let go to throw it. The same shortcut brings it back to the hand,
// or puts it away if it was there already.
function takeBall() {
  if (ball && ball.arcade) endBall();
  if (ball) {
    const p = screen.getCursorScreenPoint(), o = ball.getBounds(), here = p.x >= o.x && p.x < o.x + o.width && p.y >= o.y && p.y < o.y + o.height;
    return ball.thrown && here ? ball.webContents.send('ball-take', p.x - o.x, p.y - o.y) : ball.webContents.send('ball-stop');
  }
  endVisit(); endParty();
  setVisible(true);
  keepOnScreen();
  const from = screen.getCursorScreenPoint(), area = screen.getDisplayNearestPoint(from).workArea, s = config.scale || SCALE_DEFAULT;
  openField('ball.html', allPets(), area, (w, world) => {
    for (const p of w.team) if (!p.isDestroyed()) p.webContents.send('play', { dir: 0, held: true });
    w.webContents.send('ball', { ...world, r: Math.max(11, Math.round(27 * s)), from: { x: from.x - w.origin.x, y: from.y - w.origin.y } });
  });
}

// The see-through window of a game, and the team brought to its screen. start(window, world) when it is ready.
function openField(page, team, area, start, focusable = false) {
  const s = config.scale || SCALE_DEFAULT, speeds = runSpeeds(team);
  for (const p of team) {
    const b = petBox(p), on = screen.getDisplayMatching(b).workArea;
    // playing on the other monitor: it comes in by the side that is closer to it
    if (on.x !== area.x || on.y !== area.y) movePetBox(b.x < area.x ? area.x : area.x + area.width - b.width, area.y + area.height - b.height, p);
  }
  const w = ball = new BrowserWindow({
    ...area, transparent: true, frame: false, resizable: false, movable: false, hasShadow: false,
    alwaysOnTop: true, skipTaskbar: true, focusable, show: false,
    webPreferences: { preload: path.join(__dirname, 'preload.js') },
  });
  seeThrough(w);
  w.team = team; w.out = new Set(); // out: those the user took
  w.setAlwaysOnTop(true, 'screen-saver');
  w.setBounds(area); // again: the first size can be off on a screen with other scaling
  w.on('closed', () => { if (ball === w) endBall(); });
  w.webContents.on('did-finish-load', () => {
    if (ball !== w) return;
    const o = w.origin = w.getBounds();
    if (focusable) w.show(); else w.showInactive();
    keepOnTop();
    const places = team.map((p, i) => { const b = petBox(p.isDestroyed() ? win : p); return { x: b.x + b.width / 2 - o.x, y: b.y + b.height - o.y, speed: speeds[i] }; });
    start(w, { floor: area.y + area.height - o.y, pet: { ...places[0], reach: 70 * s, h: CELL_H * s, margin: petBox().width / 2 }, mates: places.slice(1) });
  });
  w.loadFile(path.join(__dirname, page));
  ballTimer = setTimeout(endBall, 8000); // renewed on every step: if its window ever stalls, the pet is freed
}

function endBall() {
  if (!ball) return;
  const w = ball;
  ball = null;
  clearTimeout(ballTimer);
  if (!w.isDestroyed()) w.destroy();
  nextPartyAt = Math.max(nextPartyAt, Date.now() + 20e3); // they catch their breath
  if (!win || win.isDestroyed()) return;
  for (const p of w.team) {
    if (w.out.has(p) || p.isDestroyed()) continue; // the user already has it
    p.webContents.send('play', null);
    if (w.homes) movePetBox(...w.homes[w.team.indexOf(p)], p); // back to where the user had it
    keepOnScreen(p);
  }
  if (w.guest && !w.guest.isDestroyed()) w.guest.destroy();
  savePosition();
}

// The user took this one: it stops following the ball, which bursts if nobody is left to play.
function leaveBall(w) {
  if (!ball || ball.out.has(w) || !ball.team.includes(w)) return;
  ball.out.add(w);
  if (ball.arcade && w === ball.team[0]) { endBall(); return w.webContents.send('play', null); } // nobody to drive
  ball.webContents.send('ball-drop', ball.team.indexOf(w));
  if (!ball.arcade && ball.team.every((p) => ball.out.has(p))) { ball.left = true; ball.webContents.send('ball-stop'); }
  if (!w.isDestroyed()) w.webContents.send('play', null);
}

// How fast each one runs: always the same for each pet, and never two alike in a game.
function runSpeeds(team) {
  const ids = team.map((w) => (w === win ? currentPet().id : w.petId));
  if (ids.length === 1) return [430];
  const hash = (id) => [...id].reduce((h, c) => (Math.imul(h, 31) + c.codePointAt(0)) >>> 0, 7);
  const order = [...ids].sort((a, b) => hash(a) - hash(b) || (a < b ? -1 : 1));
  return ids.map((id) => 280 + (260 * order.indexOf(id)) / (ids.length - 1));
}

ipcMain.on('ball-step', (e, { pets: moves, won, held, over, ball: at }) => {
  if (!ball || e.sender !== ball.webContents) return;
  if (over) return endBall();
  ballTimer.refresh();
  ball.thrown = !held; // false: in the hand
  // Clicks are the user's, except on the ball: there they catch it. Some room around it, because it moves fast.
  const c = screen.getCursorScreenPoint();
  const onBall = held || (at.live && !ball.left && Math.hypot(c.x - ball.origin.x - at.x, c.y - ball.origin.y - at.y) < at.r + 16);
  if (onBall !== ball.takesMouse) ball.setIgnoreMouseEvents(!(ball.takesMouse = onBall));
  leadTeam(moves, ({ kicks, ...move }, i) => {
    const best = won === i && moves.length > 1 ? { say: kicks === 1 ? 'Un toque. Con eso bastó.' : `${kicks} toques. Pidan autógrafos en fila.`, fx: '🏆' } : {};
    return { ...move, held, anim: won >= 0 && 'jumping', ...best }; // they celebrate, each with its own gag
  });
});

// Each pet of the game where it says; act: what it does there.
function leadTeam(moves, act) {
  moves.forEach(({ x, y, ...move }, i) => {
    const w = ball.team[i];
    if (!w || ball.out.has(w) || w.isDestroyed() || !Number.isFinite(x) || !Number.isFinite(y)) return;
    const b = petBox(w), toX = Math.round(ball.origin.x + x - b.width / 2), toY = Math.round(ball.origin.y + y - b.height);
    if (toX !== b.x || toY !== b.y) movePetBox(toX, toY, w);
    w.webContents.send('play', act(move, i));
  });
}

// ---- The games where the user drives a pet with the keyboard (arcade.js): rain, hop or shots. who: the pet's window, the main one if none.
// Its window needs the keyboard; clicking anywhere else pauses it.
function playArcade(what, who) {
  setVisible(true); endBall(); endVisit(); endParty();
  for (const p of allPets()) keepOnScreen(p);
  const player = who && !who.isDestroyed() ? who : win, others = allPets().filter((p) => p !== player);
  const team = [player, ...(what === 'rain' ? others : what === 'shots' ? others.slice(0, 1) : [])]; // hop is played alone
  const homes = team.map((p) => { const b = petBox(p), a = screen.getDisplayMatching(b).workArea, floor = a.y + a.height - b.height; return [b.x, b.y > floor - (CELL_H * (config.scale || SCALE_DEFAULT)) / 2 ? floor : b.y]; }) /* as in the ball game: almost on the floor is the floor */, area = screen.getDisplayMatching(petBox(player)).workArea;
  let guest = null;
  if (what === 'shots' && !others.length) { // somebody has to shoot
    const free = pets.filter((p) => p !== currentPet()), pet = free[Math.floor(Math.random() * free.length)];
    if (pet) {
      const b = player.getBounds();
      team.push(guest = guestWindow(pet, { x: b.x, y: b.y }, () => { if (!guest.isDestroyed()) { guest.webContents.send('play', { dir: 0, enter: true }); guest.showInactive(); keepOnTop(); } }));
      homes.push([0, 0]);
    }
  }
  openField('arcade.html', team, area, (w, world) => {
    for (const p of team) if (!p.isDestroyed()) p.webContents.send('play', { dir: 0 });
    w.webContents.send('arcade', { ...world, what, best: (config.records || {})[what] || 0 });
  }, true);
  Object.assign(ball, { arcade: what, homes, guest });
  ball.setIgnoreMouseEvents(true);
}

ipcMain.on('arcade-step', (e, { pets: moves, panel, score, over }) => {
  if (!ball || !ball.arcade || e.sender !== ball.webContents) return;
  if (over) return endBall();
  ballTimer.refresh();
  const best = (config.records || {})[ball.arcade] || 0;
  if (Number.isFinite(score) && score > best) config.records = { ...config.records, [ball.arcade]: score }; // endBall saves it
  const c = screen.getCursorScreenPoint(), x = c.x - ball.origin.x, y = c.y - ball.origin.y;
  const onPanel = !!panel && x >= panel.x && x < panel.x + panel.width && y >= panel.y && y < panel.y + panel.height;
  if (onPanel !== ball.takesMouse) ball.setIgnoreMouseEvents(!(ball.takesMouse = onPanel));
  leadTeam(moves, (move) => move);
});

// ---- Visits: another pet, in its own window (the same page), led from here by visit.js.
const VISIT_EVERY = [3, 20], VISIT_EVERY_FRIDAY = [2, 10]; // minutes between visits that come on their own
let lastEventAt = 0, nextVisitAt = 0;
function planVisit() {
  const [from, to] = friday ? VISIT_EVERY_FRIDAY : VISIT_EVERY;
  nextVisitAt = Date.now() + (from + Math.random() * (to - from)) * 60e3;
}

function visitsOnTheirOwn() {
  if (Date.now() < nextVisitAt) return;
  if (config.visits === false || visit || party || ball || menuOpen || awayTold || !win.isVisible() || win.asleep || allPets().some((w) => w.driven)
    || Date.now() < quietUntil || aiBusy()) return; // later: the AI is working, or they are in the middle of something
  startVisit();
}

function startVisit(scene = friday && Math.random() < 0.6 ? 'baile' : undefined, who) {
  planVisit();
  pets = discoverPets();
  const others = pets.filter((p) => p !== currentPet() && !crew.some((w) => w.petId === p.id));
  if (visit || ball || !others.length) return;
  endParty();
  keepOnScreen();
  const guest = others.find((p) => who && p.id === who.id) || others[Math.floor(Math.random() * others.length)], { w, h, pad } = winSize(), s = config.scale || SCALE_DEFAULT;
  const b = petBox(), area = screen.getDisplayMatching(b).workArea;
  const sim = createVisit({ hostX: b.x + b.width / 2, left: area.x + b.width / 2, right: area.x + area.width - b.width / 2, gap: Math.max(190 * s, 80),
    scene });
  const g = guestWindow(guest, { x: Math.round(sim.x - w / 2), y: win.getBounds().y });
  visit = { w: g, pet: guest, sim, timer: null, y: win.getBounds().y, start: null };
  const mine = visit;
  g.on('closed', () => { if (visit === mine) endVisit(); });
  mine.timer = setTimeout(endVisit, 10000); // its drawing never loaded
  mine.start = () => { // its drawing is ready (it told its headroom)
    mine.start = null;
    clearTimeout(mine.timer);
    let last = Date.now();
    mine.timer = setInterval(() => {
      const now = Date.now(), news = sim.step(Math.min(now - last, 100) / 1000);
      last = now;
      if (sim.over) return endVisit();
      g.setBounds({ x: Math.round(sim.x - w / 2), y: mine.y, width: w, height: h });
      if (!news) return;
      // one bubble at a time: they stand close together
      if (news.guest.say) news.host.say = null; else if (news.host.say) news.guest.say = null;
      g.webContents.send('play', { dir: sim.dir, ...news.guest });
      if (news.guest.enter) g.showInactive();
      if (!sim.leaving) win.webContents.send('play', { dir: 0, ...news.host });
    }, 16);
  };
}

// A pet that is here only for a while.
function guestWindow(pet, at, ready = () => {}) {
  const g = petWindow(at);
  g.webContents.on('did-finish-load', () => {
    g.webContents.send('scale', scaleMessage());
    g.webContents.send('bubble', bubblesOn());
    g.webContents.send('bubble-below', win.below === true);
    g.webContents.send('friday', friday, false);
    g.webContents.send('pet', petMessage(pet));
    ready();
  });
  g.loadFile(path.join(__dirname, 'index.html'));
  return g;
}

function endVisit() {
  if (!visit) return;
  const { w, timer, sim } = visit;
  visit = null;
  clearInterval(timer);
  if (!w.isDestroyed()) w.destroy();
  if (win && !win.isDestroyed() && !sim.leaving) win.webContents.send('play', null);
}

// The user or Claude needs the pet: it is free at once and the guest goes.
function cutVisit() {
  if (!visit || visit.sim.leaving) return;
  if (visit.start) return endVisit();
  visit.sim.leave();
  win.webContents.send('play', null);
}

// What each pet window asks for is about itself. w: that window.
const onPet = (channel, act) => ipcMain.on(channel, (e, ...args) => { const w = petOf(e); if (w) act(w, ...args); });
const take = (w) => { if (w === win) cutVisit(); leaveBall(w); leaveParty(w); }; // the user's hand goes first

onPet('drag-move', (w, { x, y }) => { take(w); moveTo(x, y, w); });
ipcMain.on('headroom', (e, units) => { // the pet's drawing changed: its head is somewhere else
  if (visit && e.sender === visit.w.webContents) return visit.start && visit.start();
  const w = petOf(e);
  if (!w) return;
  w.headroom = Math.min(Math.max(Number(units) || 0, 0), CELL_H / 2);
  if (!ball && inParty(w) < 0) keepOnScreen(w);
});
onPet('asleep', (w, on) => { w.asleep = on; });
onPet('drag-end', (w) => {
  if (inParty(w) >= 0) return; // it was out for a walk when they called it
  keepOnScreen(w);
  savePosition();
});
onPet('set-ignore', (w, ignore) => w.setIgnoreMouseEvents(ignore));
onPet('menu', (w) => openMenu(true, w));
ipcMain.on('set-scale', (_e, scale) => win && setScale(scale));
onPet('drive', (w, on) => {
  w.driven = on; // not isFocused(): Windows can leave the window active after its menu
  if (on) { take(w); takeFocus(w); }
  else if (!menuOpen) {
    w.setFocusable(false);
    if (w.isFocused()) w.blur(); // Esc: give the keyboard back to the app below
  }
});
onPet('wander-step', (w, dx, dy = 0) => {
  if (!Number.isFinite(dx) || !Number.isFinite(dy) || inParty(w) >= 0) return;
  const b = petBox(w), was = w.stepped;
  // With Windows at 125% or 150% the window lands up to 1 px off: counting from there, it walked slower to one side than to the other.
  if (was && Math.abs(was.x - b.x) <= 2 && Math.abs(was.y - b.y) <= 2) Object.assign(b, was);
  const next = w.stepped = wanderStep({ ...b, y: b.y + dy }, dx, screen.getAllDisplays());
  movePetBox(next.x, next.y, w);
});
// Step 1: the folder and the prompt. Returns { id, name } or { error }.
ipcMain.handle('create-pet', (_e, pet) => {
  let dir;
  try { dir = createPetFolder(USER_PETS, pet); } catch (err) { return { error: `No pude crearla: ${err.message}` }; }
  const id = path.basename(dir);
  assignPhrases(id, getTemplate(pet.phrases).id);
  copyPrompt(id);
  return pendingPets(USER_PETS).find((p) => p.id === id);
});
function copyPrompt(id) {
  if (pendingPets(USER_PETS).some((p) => p.id === id)) clipboard.writeText(fs.readFileSync(path.join(USER_PETS, id, 'PROMPT.txt'), 'utf8'));
}
// The "Invocar mascota" window: every pet, the newest first. Each action gives back how things are now.
function gallery() {
  refreshPets();
  const pet = currentPet();
  return { max: MAX_CREW + 1, update: updateState(), pets: [...pets].sort((a, b) => b.at - a.at).map((p) => ({ ...petMessage(p), main: p === pet, on: p === pet || crew.some((w) => w.petId === p.id) })) };
}
ipcMain.handle('gallery', gallery);
ipcMain.handle('gallery-do', async (_e, what, id) => {
  refreshPets();
  const pet = pets.find((p) => p.id === id);
  if (what === 'import') await importFromFile(windows.gallery);
  else if (what === 'delete') { const gone = deletable().find((p) => p.id === id); if (gone) await removePet(gone); }
  else if (pet) {
    if (what === 'export') await exportToFile(pet, windows.gallery);
    else if (what === 'main') { if (crew.some((c) => c.petId === id)) choosePet(id); }
    else if (what === 'summon') { setVisible(true); addCompanion(id); savePosition(); }
    else if (what === 'out') { const w = currentPet().id === id ? win : crew.find((c) => c.petId === id); if (w) takeOut(w); }
  }
  return gallery();
});
ipcMain.on('update-app', () => updateApp());
// Right-click on one of its pets
ipcMain.on('gallery-menu', (e, id) => {
  const w = windows.gallery, pet = pets.find((p) => p.id === id);
  if (!pet || !w || e.sender !== w.webContents) return;
  const menu = Menu.buildFromTemplate([{ label: canDelete(pet) ? `Borrar a ${pet.name}…` : `${pet.name} no se puede borrar desde aquí`, enabled: canDelete(pet), click: () => deletePet(pet) }]);
  menu.on('menu-will-show', () => { menuOpen = true; });
  menu.on('menu-will-close', () => { menuOpen = false; });
  menu.popup({ window: w });
});
// The one that acts out each field in "Crear mascota": always the pet of the app.
ipcMain.handle('example-pet', () => petMessage(bundledPets().find((p) => p.id === DEFAULT_PET)));
ipcMain.on('open-creator', openCreator);
ipcMain.handle('pending-pets', () => pendingPets(USER_PETS));
ipcMain.handle('copy-prompt', (_e, id) => copyPrompt(id));
ipcMain.on('open-gemini', () => shell.openExternal('https://gemini.google.com/app'));
// Step 2: its picture. The pet shows up at once. Returns the error to show, if any.
ipcMain.handle('add-image', (_e, id, bytes) => {
  try { addImage(USER_PETS, id, bytes); } catch (err) { return `No pude usarla: ${err.message}`; }
  showNewPet(id);
  if (windows.creator) windows.creator.close();
});
// A pet from before: the new sheet, from the one it has.
const upgradable = (id) => { pets = discoverPets(); return pets.find((p) => p.id === id && canUpgrade(p)); };
ipcMain.handle('upgrade-prompt', (_e, id) => { const pet = upgradable(id); if (pet) clipboard.writeText(upgradePrompt(pet)); return !!pet; });
ipcMain.handle('copy-sheet', (_e, id) => {
  const pet = upgradable(id);
  if (!pet) return false;
  const image = nativeImage.createFromBuffer(fs.readFileSync(upgradeSheet(pet))), { width, height } = image.getSize();
  if (image.isEmpty()) { shell.showItemInFolder(pet.sheet); return false; } // webp: it can't be copied, so it is shown
  const px = image.toBitmap();
  eraseWalk(px, width, height);
  clipboard.writeImage(nativeImage.createFromBitmap(px, { width, height }));
  return true;
});
ipcMain.handle('upgrade-image', (_e, id, bytes) => {
  const pet = upgradable(id);
  if (!pet) return 'Esa mascota ya no está.';
  try { upgradeImage(pet, bytes); } catch (err) { return `No pude usarla: ${err.message}`; }
  showNewPet(id, 'upgrade');
  if (windows.creator) windows.creator.close();
});
ipcMain.handle('web-browsers', () => Object.keys(BROWSERS).filter(browserExe).map((id) => ({ id, name: BROWSERS[id][0] })));
ipcMain.handle('web-open', (_e, id) => {
  if (!Object.hasOwn(BROWSERS, id) || !browserExe(id)) return '';
  clipboard.writeText(BROWSERS[id][2]);
  spawn(browserExe(id), ['--new-window'], { detached: true, stdio: 'ignore' }).on('error', (err) => console.error('browser', err.message)).unref();
  return BROWSERS[id][2];
});
ipcMain.handle('web-path', () => clipboard.writeText(EXTENSION));
ipcMain.on('web-drag', (e) => e.sender.startDrag({ file: EXTENSION, icon: path.join(EXTENSION, 'icon.png') }));
ipcMain.handle('phrases-list', () => {
  pets = discoverPets();
  const current = currentPet();
  return {
    templates: listTemplates(), bubble: config.bubble !== false,
    pets: pets.map((p) => ({ id: p.id, name: p.name, template: templateOf(p.id).id, current: p === current, hello: typeof p.json.hello === 'string' ? p.json.hello : '', mine: path.dirname(p.dir) === USER_PETS })),
  };
});
ipcMain.handle('phrases-save', (_e, template) => {
  try { return { saved: saveTemplate(template) }; } catch (err) { return { error: err.message }; } finally { sendPhrases(); }
});
ipcMain.handle('phrases-remove', (_e, id) => { removeTemplate(id); sendPhrases(); });
ipcMain.handle('set-hello', (_e, petId, text) => { // only in the user's own folder: the others belong to other apps
  const pet = pets.find((p) => p.id === petId && path.dirname(p.dir) === USER_PETS);
  try { setHello(pet.dir, text); } catch { return false; }
  pets = discoverPets();
  return true;
});
ipcMain.handle('phrases-assign', (_e, petId, id) => assignPhrases(petId, id));
ipcMain.on('scale-done', () => { if (win) { allPets().forEach((w) => keepOnScreen(w)); savePosition(); } });

app.whenReady().then(() => {
  if (LEAVING) return;
  nativeTheme.themeSource = 'dark'; // title bars and lists of the app windows
  loadConfig();
  if (adoptFamily(config)) saveConfig();
  if (app.isPackaged) app.setLoginItemSettings({ openAtLogin: false, name: 'electron.app.Claude Pets' }); // its old name: two would start
  setStartsAtLogin(config.autostart !== false); // on by default; re-registered so it points at this exe
  pets = discoverPets();
  tray = new Tray(nativeImage.createFromPath(path.join(__dirname, '..', 'assets', 'tray.png')));
  tray.setToolTip('SlopPets');
  tray.on('click', () => setVisible(!win.isVisible()));
  tray.on('right-click', openMenu);
  createWindow();
  for (const c of Array.isArray(config.companions) ? config.companions : []) if (c) addCompanion(c.id, Number.isFinite(c.x) && Number.isFinite(c.y) ? { x: c.x, y: c.y } : undefined);
  startServer();
  connectClaudeOnce();
  watchCursor();
  setInterval(keepOnTop, 2000);
  planVisit();
  setInterval(visitsOnTheirOwn, 30000);
  setInterval(partiesOnTheirOwn, 3000);
  setInterval(watchAway, 1000);
  setInterval(watchTyping, 400);
  setInterval(checkFriday, 10000);
  setTimeout(() => {
    checkUpdate(); // after it says hello
    fs.rm(path.join(app.getPath('temp'), `SlopPets-${app.getVersion()}.exe`), { force: true }, () => {}); // the installer that brought this version
  }, 10000);
  setInterval(checkUpdate, CHECK_EVERY);
  // Global: it takes Ctrl+M away from other apps while SlopPets runs.
  if (!globalShortcut.register(TOGGLE_KEY, () => setVisible(!win.isVisible())))
    console.error(`No pude registrar ${TOGGLE_KEY}: otra app ya lo usa`);
  if (!globalShortcut.register(BALL_KEY, takeBall)) console.error(`No pude registrar ${BALL_KEY}: otra app ya lo usa`);
});

app.on('will-quit', () => globalShortcut.unregisterAll());
app.on('window-all-closed', (e) => e.preventDefault()); // live in the tray
