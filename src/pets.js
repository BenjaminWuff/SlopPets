// Finds pets: <root>/<id>/pet.json + one of
//   spritesheet.*        Codex format
//   any image (newest)   4x3 sheet of still poses, moved by the app; only in folders made by "Crear mascota"
const fs = require('fs');
const path = require('path');
const os = require('os');

const USER_PETS = path.join(os.homedir(), '.claude-pets', 'pets');

const BUNDLED = path.join(__dirname, '..', 'pets');
const DEFAULT_PET = 'sloppet'; // who shows up the first time

function petRoots() {
  return [
    USER_PETS,
    path.join(os.homedir(), '.codex', 'pets'),
    path.join(os.homedir(), '.petdex', 'pets'),
    BUNDLED,
  ];
}

function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; }
}

const EXTS = ['webp', 'png', 'jpg', 'jpeg']; // AI tools often save .jpg/.jpeg
const isFile = (p) => fs.existsSync(p) && fs.statSync(p).isFile();

function findArt(dir, json) {
  // Made by "Crear mascota" (chromaKey, no 8x9 grid): always a pose sheet, whatever the file is called,
  // even "spritesheet". The newest one, so a better version just gets dropped in.
  if (json.chromaKey && !json.grid) {
    const [newest] = fs.readdirSync(dir)
      .filter((f) => EXTS.includes(path.extname(f).slice(1).toLowerCase()))
      .map((f) => path.join(dir, f)).filter(isFile)
      .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);
    return newest && { art: 'poses', sheet: newest };
  }
  const candidates = [];
  const custom = json.spritesheetPath || json.spritesheet;
  if (typeof custom === 'string') {
    const p = path.resolve(dir, custom);
    if (p.startsWith(path.resolve(dir) + path.sep)) candidates.push(p); // never leave the pet folder
  }
  candidates.push(...EXTS.map((ext) => path.join(dir, `spritesheet.${ext}`)));
  const sheet = candidates.find(isFile);
  return sheet && { art: 'sheet', sheet };
}

function discoverPets(roots = petRoots()) {
  const seen = new Set();
  const pets = [];
  for (const root of roots) {
    let entries;
    try { entries = fs.readdirSync(root, { withFileTypes: true }); } catch { continue; }
    entries
      .filter((d) => d.isDirectory() && !d.name.startsWith('.'))
      .sort((a, b) => a.name.localeCompare(b.name))
      .forEach((d) => {
        const key = d.name.toLowerCase();
        if (seen.has(key)) return;
        const dir = path.join(root, d.name);
        const json = readJson(path.join(dir, 'pet.json')) || {};
        const found = findArt(dir, json);
        if (!found) return;
        seen.add(key);
        const name = [json.displayName, json.name].find((n) => typeof n === 'string' && n.trim());
        pets.push({ id: d.name, name: name ? name.trim() : d.name, dir, ...found, json,
          at: root === BUNDLED ? 0 : fs.statSync(dir).birthtimeMs }); // when it arrived
      });
  }
  return pets;
}

// What the app itself brings: always there, even if its folder in the user's own place is deleted.
const bundledPets = () => discoverPets([BUNDLED]);

module.exports = { bundledPets, DEFAULT_PET, discoverPets, petRoots, USER_PETS };
