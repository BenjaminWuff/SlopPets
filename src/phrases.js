// The user's phrase templates, in ~/.claude-pets/frases.json: [{ id, name, phrases }].
const fs = require('fs');
const path = require('path');
const os = require('os');
const { DEFAULT_PHRASES } = require('./clock');

const DEFAULT = { id: 'default', name: 'Predeterminada', phrases: DEFAULT_PHRASES, fixed: true };
const FILE = path.join(os.homedir(), '.claude-pets', 'frases.json');
const DAYS = ['week', 'all', '0', '1', '2', '3', '4', '5', '6'];

const oneLine = (text, max) => String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

function cleanPhrases(list) {
  return (Array.isArray(list) ? list : []).map((p) => ({
    time: /^([01]\d|2[0-3]):[0-5]\d$/.test(p && p.time) ? p.time : '',
    days: DAYS.includes(p && p.days) ? p.days : 'week',
    text: oneLine(p && p.text, 160),
  })).filter((p) => p.text);
}

function load(file) {
  let raw;
  try { raw = fs.readFileSync(file, 'utf8'); } catch { return []; }
  try {
    return JSON.parse(raw).filter((t) => t && typeof t.id === 'string' && t.id !== DEFAULT.id)
      .map((t) => ({ id: t.id, name: oneLine(t.name, 40) || 'Sin nombre', phrases: cleanPhrases(t.phrases) }));
  } catch {
    fs.copyFileSync(file, `${file}.danado`); // unreadable: keep it before the next save replaces it
    return [];
  }
}

function store(file, templates) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const json = JSON.stringify(templates, null, 2) + '\n', tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, json);
  try { fs.renameSync(tmp, file); } // never leaves a half-written file
  catch { fs.writeFileSync(file, json); } // Windows: an antivirus may be holding it for a moment
}

const listTemplates = (file = FILE) => [DEFAULT, ...load(file)];
const getTemplate = (id, file = FILE) => listTemplates(file).find((t) => t.id === id) || DEFAULT;

// Without id: a new one. Returns the saved template.
function saveTemplate({ id, name, phrases } = {}, file = FILE) {
  const templates = load(file), clean = { id, name: oneLine(name, 40), phrases: cleanPhrases(phrases) };
  if (!clean.name) throw new Error('Ponle un nombre a la plantilla');
  if (id) {
    const i = templates.findIndex((t) => t.id === id);
    if (i < 0) throw new Error('Esa plantilla ya no existe');
    templates[i] = clean;
  } else {
    clean.id = `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    const base = clean.name;
    for (let n = 2; listTemplates(file).some((t) => t.name === clean.name); n++) clean.name = `${base} ${n}`;
    templates.push(clean);
  }
  store(file, templates);
  return clean;
}

// Templates that come with their id (the family installer); the ones already here stay as they are.
function addTemplates(list, file = FILE) {
  const templates = load(file), fresh = list.filter((t) => !templates.some((h) => h.id === t.id));
  if (fresh.length) store(file, [...templates, ...fresh]);
}

function removeTemplate(id, file = FILE) {
  store(file, load(file).filter((t) => t.id !== id));
}

module.exports = { listTemplates, getTemplate, saveTemplate, addTemplates, removeTemplate };
