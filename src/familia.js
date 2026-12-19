// What the family installer brings besides its pets, in ~/.claude-pets/familia.json: { skip: [pet ids], templates: [{ id, name, phrases }], phrases: { pet id: template id } }.
// Taken once, at the next start, and the file goes away. Nothing the user already chose changes, so installing again is safe.
const fs = require('fs');
const path = require('path');
const os = require('os');
const { addTemplates } = require('./phrases');

const FAMILY = path.join(os.homedir(), '.claude-pets', 'familia.json');

// Changes config; true if there is something to save.
function adoptFamily(config, file = FAMILY, templatesFile) {
  let extra;
  try { extra = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')); } catch { return false; } // not the family one, or already taken
  try {
    addTemplates(extra.templates || [], templatesFile);
    config.phrases = { ...(extra.phrases || {}), ...(config.phrases || {}) };
    config.deleted = [...new Set([...(config.deleted || []), ...(extra.skip || [])])]; // updating doesn't bring these
    fs.rmSync(file, { force: true });
    return true;
  } catch (err) { console.error('familia', err); return false; }
}

module.exports = { adoptFamily };
