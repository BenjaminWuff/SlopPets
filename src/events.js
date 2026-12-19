// Maps a Claude Code or Codex hook payload (Codex sends the same fields) to what the pet should do.
// Returns { base?, flash?, text? } or null:
//   base  = new resting state (stays until the next event)
//   flash = one-shot animation played on top, then back to base
//   text  = speech bubble (null clears nothing, undefined keeps current)
const { basename } = require('path').win32; // win32 splits on both / and \

const short = (s, n = 32) => {
  s = String(s || '').replace(/\s+/g, ' ').trim();
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
};

const LOOKING = ['Read', 'Grep', 'Glob', 'WebFetch', 'WebSearch'];

function toolText(name, input) {
  input = input || {};
  const file = input.file_path || input.notebook_path || input.path;
  switch (name) {
    case 'Read': return `Leyendo ${short(basename(file || ''), 24)}`;
    case 'Edit': case 'MultiEdit': case 'Write': case 'NotebookEdit':
      return `Editando ${short(basename(file || ''), 24)}`;
    case 'Bash': case 'PowerShell': return `$ ${short(input.command, 28)}`;
    case 'apply_patch': // Codex: the files are inside the patch
      return `Editando ${short(basename((/^\*\*\* (?:Add|Update|Delete) File: (.+)$/m.exec(String(input.command || input.input || '')) || [])[1] || 'archivos'), 24)}`;
    case 'Grep': case 'Glob': return `Buscando ${short(input.pattern, 22)}`;
    case 'WebFetch': case 'WebSearch': return 'Buscando en la web…';
    case 'Task': case 'Agent': return 'Llamando a un ayudante…';
    default: return `Usando ${short(String(name || '').replace(/^mcp__/, ''), 24)}`;
  }
}

function mapEvent(e) {
  if (!e || typeof e !== 'object') return null;
  switch (e.hook_event_name) {
    case 'WebConnected': return { flash: 'jumping', text: '¡Listo! Ahora te veo en el navegador' }; // our own extension, just installed
    case 'SessionStart': return { flash: 'waving', text: '¡Hola!' };
    case 'UserPromptSubmit': return { base: 'running', text: 'Pensando…' };
    case 'PreToolUse': return {
      base: 'running', text: toolText(e.tool_name, e.tool_input),
      ...(LOOKING.includes(e.tool_name) && { flash: 'review' }), // reads are over in an instant: let the gesture play
    };
    case 'PostToolUse': return { base: 'running' };
    case 'PostToolUseFailure':
      return e.is_interrupt ? { base: 'idle', text: null } : { flash: 'failed', text: 'Ups, algo falló' };
    case 'PermissionRequest': return { base: 'waiting', text: '¿Me das permiso?' };
    case 'Notification':
      if (e.notification_type === 'permission_prompt') return { base: 'waiting', text: '¿Me das permiso?' };
      if (e.notification_type === 'idle_prompt') return { base: 'waiting', text: 'Te espero…' };
      if (e.notification_type === 'elicitation_dialog' || e.notification_type === 'agent_needs_input')
        return { base: 'waiting', text: short(e.message) || 'Necesito tu respuesta' };
      return null;
    case 'Stop': return { base: 'idle', flash: Math.random() < 0.5 ? 'waving' : 'jumping', text: '¡Listo!' };
    case 'StopFailure': return { base: 'idle', flash: 'failed', text: `Error: ${short(e.error, 24)}` };
    case 'Interrupt': // Codex: the user stopped it
    case 'SessionEnd': return { base: 'idle', text: null };
    default: return null;
  }
}

module.exports = { mapEvent, toolText };
