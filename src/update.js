// "Actualizar SlopPets": the new pets of mascotas/ in the GitHub repo, and the installer of its latest release.
// Never touches a pet the user already has: one with the same folder or the same name is skipped.
// No GitHub API (60 calls an hour per IP, often shared): mascotas/index.json and the releases/latest redirect are plain web.
const fs = require('fs');
const path = require('path');

const REPO = 'BenjaminWuff/SlopPets';
const BRANCH = 'main';
const FOLDER = 'mascotas';
const SKIP = /(\.bak|\.zip)$|^PROMPT\.txt$/i; // what the installer doesn't share either
const MAX_FILE = 30e6;
const INDEX = 'index.json'; // { id: [files] }, made by npm run mascotas
const INSTALLER = 'Instalar-SlopPets.exe'; // the name tools/release.js uploads it with

// "0.10.1" > "0.9.3"; a leading v is fine
function newer(a, b) {
  const parts = (v) => String(v).replace(/^v/i, '').split(/[.-]/).map((n) => parseInt(n, 10) || 0);
  const [x, y] = [parts(a), parts(b)];
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
}

async function getBytes(url, fetcher) {
  const res = await fetcher(url, { headers: { 'User-Agent': 'SlopPets' } });
  if (!res.ok) throw new Error(`no pude bajar ${decodeURIComponent(url.split('/').pop())} (${res.status})`);
  return Buffer.from(await res.arrayBuffer());
}

// { id: [files] } of the pets in a folder: what mascotas/index.json holds
function petsIn(root) {
  const found = {};
  const walk = (dir, rel) => fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name)).flatMap((d) => {
    if (d.name.startsWith('.')) return [];
    const r = rel ? `${rel}/${d.name}` : d.name;
    if (d.isDirectory()) return walk(path.join(dir, d.name), r);
    return SKIP.test(d.name) || fs.statSync(path.join(dir, d.name)).size > MAX_FILE ? [] : [r];
  });
  for (const d of fs.readdirSync(root, { withFileTypes: true })) {
    if (!d.isDirectory() || !/^[\w.-]+$/.test(d.name) || d.name.startsWith('.')) continue;
    const files = walk(path.join(root, d.name), '');
    if (files.includes('pet.json')) found[d.name] = files;
  }
  return Object.fromEntries(Object.entries(found).sort(([a], [b]) => a.localeCompare(b)));
}

// The index as it came from the web: only safe ids and paths, never .. or hidden files
function cleanIndex(index) {
  const found = {};
  for (const [id, files] of Object.entries(index && typeof index === 'object' ? index : {})) {
    if (!/^[\w.-]+$/.test(id) || id.startsWith('.') || !Array.isArray(files)) continue;
    const ok = files.filter((f) => typeof f === 'string' && f && !f.split('/').some((p) => !p || p === '..' || p.startsWith('.') || /[\\:]/.test(p)) && !SKIP.test(f.split('/').pop()));
    if (ok.includes('pet.json')) found[id] = ok;
  }
  return found;
}

const nameOf = (json, id) => [json && json.displayName, json && json.name].find((n) => typeof n === 'string' && n.trim())?.trim() || id;

// have: { ids, names } of every pet already here, any case. Returns { added: [{ id, name }], skipped: [names] }.
async function fetchNewPets({ dest, have, fetcher = fetch, repo = REPO }) {
  const raw = (p) => `https://raw.githubusercontent.com/${repo}/${BRANCH}/${p.split('/').map(encodeURIComponent).join('/')}`;
  const res = await fetcher(raw(`${FOLDER}/${INDEX}`), { headers: { 'User-Agent': 'SlopPets' } });
  if (res.status === 404) throw new Error(`no encontré las mascotas de ${repo} en GitHub. ¿Es público?`);
  if (!res.ok) throw new Error(`GitHub respondió ${res.status}`);
  const index = cleanIndex(await res.json());
  const ids = new Set([...have.ids].map((s) => s.toLowerCase())), names = new Set([...have.names].map((s) => s.toLowerCase()));
  const added = [], skipped = [];
  for (const [id, files] of Object.entries(index)) {
    if (ids.has(id.toLowerCase())) { skipped.push(id); continue; }
    const json = JSON.parse((await getBytes(raw(`${FOLDER}/${id}/pet.json`), fetcher)).toString('utf8'));
    const name = nameOf(json, id);
    if (names.has(name.toLowerCase())) { skipped.push(name); continue; }
    // Built aside and moved in whole, pet.json last: the app never sees half a pet.
    const tmp = path.join(path.dirname(dest), '.actualizando', id);
    fs.rmSync(tmp, { recursive: true, force: true });
    for (const f of files.filter((f) => f !== 'pet.json')) {
      const file = path.join(tmp, ...f.split('/'));
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, await getBytes(raw(`${FOLDER}/${id}/${f}`), fetcher));
    }
    fs.mkdirSync(tmp, { recursive: true });
    fs.writeFileSync(path.join(tmp, 'pet.json'), JSON.stringify(json, null, 2));
    fs.mkdirSync(dest, { recursive: true });
    fs.renameSync(tmp, path.join(dest, id));
    ids.add(id.toLowerCase()); names.add(name.toLowerCase());
    added.push({ id, name });
  }
  fs.rmSync(path.join(path.dirname(dest), '.actualizando'), { recursive: true, force: true });
  return { added, skipped };
}

// The latest release: { version, url } of its installer, or null if there is none.
// github.com/<repo>/releases/latest sends to .../releases/tag/<tag>, or to .../releases when there is none.
async function latestRelease({ fetcher = fetch, repo = REPO } = {}) {
  const res = await fetcher(`https://github.com/${repo}/releases/latest`, { headers: { 'User-Agent': 'SlopPets' } });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`GitHub respondió ${res.status}`);
  const tag = /\/releases\/tag\/([^/?#]+)/.exec(res.url || '');
  if (!tag) return null;
  const name = decodeURIComponent(tag[1]);
  return { version: name.replace(/^v/i, ''), url: `https://github.com/${repo}/releases/download/${tag[1]}/${INSTALLER}` };
}

// onProgress: 0 to 100. The file gets its name only when it is whole.
async function download(url, file, { fetcher = fetch, onProgress = () => {} } = {}) {
  const res = await fetcher(url, { headers: { 'User-Agent': 'SlopPets' } });
  if (!res.ok) throw new Error(`no pude bajar la versión nueva (${res.status})`);
  const total = Number(res.headers.get('content-length')) || 0, part = `${file}.part`, out = fs.openSync(part, 'w');
  let got = 0;
  try {
    for await (const chunk of res.body) { fs.writeSync(out, chunk); got += chunk.length; if (total) onProgress(Math.floor((got / total) * 100)); }
  } finally { fs.closeSync(out); }
  if (total && got !== total) throw new Error('la descarga llegó incompleta. Intenta de nuevo.');
  fs.renameSync(part, file);
  return file;
}

module.exports = { REPO, INDEX, INSTALLER, newer, petsIn, cleanIndex, fetchNewPets, latestRelease, download };
