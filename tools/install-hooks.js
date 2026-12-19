// The same as clic derecho → Ayuda → Conectar con…, from a terminal: node tools/install-hooks.js [codex] [--uninstall]
const { ASSISTANTS, connect } = require('../src/hooks');

const id = process.argv.includes('codex') ? 'codex' : 'claude', on = !process.argv.includes('--uninstall');
try {
  const file = connect(id, on);
  console.log(on ? `${ASSISTANTS[id].name} conectado en ${file}\n${ASSISTANTS[id].next}` : `${ASSISTANTS[id].name} desconectado de ${file}`);
} catch (err) { console.error(`No pude: ${err.message}`); process.exit(1); }
