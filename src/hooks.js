// Connects the AI assistants: adds (or removes) our hooks in their settings. Each one then tells the pet what it is doing.
// Other hooks are left untouched; ours are recognised by their address.
const fs = require('fs');
const path = require('path');
const os = require('os');

const PORT = Number(process.env.CLAUDE_PETS_PORT) || 47821;
const URL = `http://127.0.0.1:${PORT}/event`;
const ASSISTANTS = {
  claude: {
    name: 'Claude Code',
    file: () => path.join(os.homedir(), '.claude', 'settings.json'),
    events: ['SessionStart', 'UserPromptSubmit', 'PreToolUse', 'PostToolUse', 'PostToolUseFailure',
      'PermissionRequest', 'Notification', 'Stop', 'StopFailure', 'SessionEnd'],
    hook: () => ({ type: 'http', url: URL, timeout: 2 }),
    next: 'Reinicia las sesiones de Claude Code que tengas abiertas.',
  },
  codex: { // no http hooks there: curl (part of Windows) forwards the same JSON. No quotes: it must read the same in any shell.
    name: 'Codex',
    file: () => path.join(process.env.CODEX_HOME || path.join(os.homedir(), '.codex'), 'hooks.json'),
    events: ['SessionStart', 'UserPromptSubmit', 'PreToolUse', 'PostToolUse', 'PermissionRequest', 'Stop', 'Interrupt', 'SessionEnd'],
    // async: Codex never waits for the pet. SessionEnd can't be.
    hook: (event) => ({ type: 'command', command: `curl.exe -s -m 1 -X POST -T - ${URL}`, timeout: 2, ...(event !== 'SessionEnd' && { async: true }) }),
    next: 'Falta un paso: Codex pide aprobar los avisos nuevos. Reinícialo, escribe /hooks en la terminal (o entra a Settings → Hooks en la app) y acepta los de SlopPets.',
  },
};

const isOurs = (h) => /\bhttp:\/\/127\.0\.0\.1:\d+\/event$/.test(String((h && (h.url || h.command)) || ''));

function withoutOurs(settings) {
  const hooks = { ...(settings.hooks || {}) };
  for (const ev of Object.keys(hooks)) {
    if (!Array.isArray(hooks[ev]) || !hooks[ev].some((g) => (g.hooks || []).some(isOurs))) continue;
    hooks[ev] = hooks[ev]
      .map((g) => ({ ...g, hooks: (g.hooks || []).filter((h) => !isOurs(h)) }))
      .filter((g) => g.hooks.length);
    if (!hooks[ev].length) delete hooks[ev];
  }
  const out = { ...settings, hooks };
  if (!Object.keys(hooks).length) delete out.hooks;
  return out;
}

function withOurs(settings, id = 'claude') {
  const out = withoutOurs(settings), { events, hook } = ASSISTANTS[id];
  out.hooks = out.hooks || {};
  for (const ev of events) out.hooks[ev] = [...(out.hooks[ev] || []), { hooks: [hook(ev)] }];
  return out;
}

function isConnected(id) {
  try { return Object.values(JSON.parse(fs.readFileSync(ASSISTANTS[id].file(), 'utf8')).hooks).some((gs) => gs.some((g) => g.hooks.some(isOurs))); } catch { return false; }
}

// Leaves a copy of the file next to it. Throws, changing nothing, if the file can't be understood.
function connect(id, on) {
  const file = ASSISTANTS[id].file();
  let settings = {};
  if (fs.existsSync(file)) {
    try { settings = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')); } catch (err) { throw new Error(`no pude leer ${file}, así que no cambié nada (${err.message})`); }
    if (!settings || typeof settings !== 'object' || Array.isArray(settings)) throw new Error(`${file} no tiene el formato esperado, así que no cambié nada`);
    fs.copyFileSync(file, file + '.claude-pets.bak');
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(on ? withOurs(settings, id) : withoutOurs(settings), null, 2) + '\n');
  return file;
}

module.exports = { ASSISTANTS, withOurs, withoutOurs, isConnected, connect };
