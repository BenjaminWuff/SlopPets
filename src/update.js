// "Actualizar SlopPets": the new pets of mascotas/ in the GitHub repo, and the installer of its latest release.
// Never touches a pet the user already has: one with the same folder or the same name is skipped.
const fs = require('fs');
const path = require('path');

const REPO = 'BenjaminWuff/SlopPets';
const BRANCH = 'main';
const FOLDER = 'mascotas';
const SKIP = /(\.bak|\.zip)$|^PROMPT\.txt$/i; // what the installer doesn't share either
const MAX_FILE = 30e6;
const HEADERS = { 'User-Agent': 'SlopPets', Accept: 'application/vnd.github+json' };

// "0.10.1" > "0.9.3"; a leading v is fine
function newer(a, b) {
  const parts = (v) => String(v).replace(/^v/i, '').split(/[.-]/).map((n) => parseInt(n, 10) || 0);
  const [x, y] = [parts(a), parts(b)];
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
}

async function getJson(url, fetcher) {
  const res = await fetcher(url, { headers: HEADERS });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(res.status === 403 ? 'GitHub pidió esperar un rato (demasiadas consultas). Prueba en unos minutos.' : `GitHub respondió ${res.status}`);
  return res.json();
}

async function getBytes(url, fetcher) {
  const res = await fetcher(url, { headers: { 'User-Agent': 'SlopPets' } });
  if (!res.ok) throw new Error(`no pude bajar ${decodeURIComponent(url.split('/').pop())} (${res.status})`);
  return Buffer.from(await res.arrayBuffer());
}

// { id: [paths] } from the repo tree: mascotas/<id>/<files...>
function petsInTree(tree) {
  const found = {};
  for (const item of tree || []) {
    const [top, id, ...rest] = String(item.path).split('/');
    if (item.type !== 'blob' || top !== FOLDER || !rest.length || !/^[\w.-]+$/.test(id) || id.startsWith('.')) continue;
    if (rest.some((p) => p === '..' || p.startsWith('.')) || SKIP.test(rest[rest.length - 1]) || item.size > MAX_FILE) continue;
    (found[id] = found[id] || []).push(rest.join('/'));
  }
  return found;
}

const nameOf = (json, id) => [json && json.displayName, json && json.name].find((n) => typeof n === 'string' && n.trim())?.trim() || id;

// have: { ids, names } of every pet already here, any case. Returns { added: [{ id, name }], skipped: [names] }.
async function fetchNewPets({ dest, have, fetcher = fetch, repo = REPO }) {
  const tree = await getJson(`https://api.github.com/repos/${repo}/git/trees/${BRANCH}?recursive=1`, fetcher);
  if (!tree) throw new Error(`no encontré ${repo} en GitHub. ¿Es público?`);
  const ids = new Set([...have.ids].map((s) => s.toLowerCase())), names = new Set([...have.names].map((s) => s.toLowerCase()));
  const raw = (p) => `https://raw.githubusercontent.com/${repo}/${BRANCH}/${p.split('/').map(encodeURIComponent).join('/')}`;
  const added = [], skipped = [];
  for (const [id, files] of Object.entries(petsInTree(tree.tree))) {
    if (ids.has(id.toLowerCase()) || !files.includes('pet.json')) { if (ids.has(id.toLowerCase())) skipped.push(id); continue; }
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

// The latest release: { version, url } of its installer, or null if there is none
async function latestRelease({ fetcher = fetch, repo = REPO } = {}) {
  const rel = await getJson(`https://api.github.com/repos/${repo}/releases/latest`, fetcher);
  const exe = rel && (rel.assets || []).find((a) => /\.exe$/i.test(a.name));
  return exe ? { version: String(rel.tag_name).replace(/^v/i, ''), url: exe.browser_download_url } : null;
}

async function download(url, file, fetcher = fetch) {
  fs.writeFileSync(file, await getBytes(url, fetcher));
  return file;
}

module.exports = { REPO, newer, petsInTree, fetchNewPets, latestRelease, download };
