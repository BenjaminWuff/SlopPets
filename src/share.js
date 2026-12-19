// Share a pet as one .zip: pet.json + its picture + its phrases. Also opens the zips of Codex pet sites.
// A zip comes from someone else: only those files are read, by their content, and they get our own names.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { newFolder, imageExt } = require('./create-pet');

const MAX_IMAGE = 40e6, MAX_JSON = 1e6;
const CRC = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const crc32 = (b) => { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };

// files: [[name, Buffer]]. Stored without compression: the picture already is.
function writeZip(files) {
  const parts = [], index = [];
  let at = 0;
  for (const [name, data] of files) {
    const n = Buffer.from(name), h = Buffer.alloc(30), c = Buffer.alloc(46);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x800, 6); h.writeUInt16LE(0x21, 12); // utf-8 names; 1-1-1980
    h.writeUInt32LE(crc32(data), 14); h.writeUInt32LE(data.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(n.length, 26);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); h.copy(c, 6, 4, 30); c.writeUInt32LE(at, 42);
    parts.push(h, n, data); index.push(c, n);
    at += 30 + n.length + data.length;
  }
  const dir = Buffer.concat(index), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, dir, end]);
}

// [{ name, read(max) }]
function readZip(b) {
  const end = b.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6]));
  if (end < 0) throw new Error('no es un archivo .zip');
  const files = [];
  for (let i = 0, p = b.readUInt32LE(end + 16); i < b.readUInt16LE(end + 10); i++) {
    if (b.readUInt32LE(p) !== 0x02014b50) throw new Error('el .zip está dañado');
    const method = b.readUInt16LE(p + 10), size = b.readUInt32LE(p + 20), n = b.readUInt16LE(p + 28), head = b.readUInt32LE(p + 42);
    files.push({
      name: b.toString('utf8', p + 46, p + 46 + n).replace(/\\/g, '/'),
      read(max) {
        const from = head + 30 + b.readUInt16LE(head + 26) + b.readUInt16LE(head + 28), raw = b.subarray(from, from + size);
        if (raw.length > max || ![0, 8].includes(method)) throw new Error('trae un archivo demasiado grande o en un formato que no conozco');
        try { return method ? zlib.inflateRawSync(raw, { maxOutputLength: max }) : raw; } catch { throw new Error('el .zip está dañado o trae un archivo demasiado grande'); }
      },
    });
    p += 46 + n + b.readUInt16LE(p + 30) + b.readUInt16LE(p + 32);
  }
  return files;
}

// pet: from discoverPets. The prompt stays home: it is the user's own text and nobody needs it.
function exportPet(pet, id, template) {
  const { spritesheet, ...json } = pet.json, sheet = `spritesheet${path.extname(pet.sheet).toLowerCase()}`;
  return writeZip([
    ['pet.json', Buffer.from(JSON.stringify({ ...json, id, displayName: pet.name, spritesheetPath: sheet }, null, 2) + '\n')],
    [sheet, fs.readFileSync(pet.sheet)],
    ...(template.fixed ? [] : [['frases.json', Buffer.from(JSON.stringify({ name: template.name, phrases: template.phrases }, null, 2) + '\n')]]),
  ]);
}

// Puts it in a new folder of root. Returns { id, phrases: { name, phrases } or null }.
function importPet(root, zip) {
  let files;
  try { files = readZip(zip); } catch (err) { throw err instanceof RangeError ? new Error('el .zip está dañado') : err; }
  const base = (f) => f.name.split('/').pop();
  const main = files.filter((f) => base(f) === 'pet.json').sort((a, b) => a.name.length - b.name.length)[0];
  if (!main) throw new Error('ese .zip no trae una mascota (le falta pet.json)');
  const dir = main.name.slice(0, -'pet.json'.length), here = files.filter((f) => f.name.startsWith(dir));
  const parse = (f) => { try { const v = JSON.parse(f.read(MAX_JSON).toString('utf8').replace(/^\uFEFF/, '')); return v && typeof v === 'object' && !Array.isArray(v) ? v : null; } catch { return null; } };
  const json = parse(main);
  if (!json) throw new Error('su pet.json no se entiende');
  const said = String(json.spritesheetPath || json.spritesheet || '').replace(/\\/g, '/').replace(/^\.\//, '');
  const images = here.filter((f) => /\.(png|jpe?g|webp)$/i.test(f.name));
  const image = images.find((f) => f.name === dir + said) || images.find((f) => /^spritesheet\./i.test(base(f))) || (images.length === 1 && images[0]);
  if (!image) throw new Error('no encontré su imagen');
  const data = image.read(MAX_IMAGE), ext = imageExt(data);
  if (!ext) throw new Error('su imagen no es PNG, JPG ni WEBP');

  const name = [json.displayName, json.name, json.id].find((n) => typeof n === 'string' && n.trim()) || 'Mascota';
  const to = newFolder(root, name), id = path.basename(to);
  const { spritesheet, ...rest } = json;
  try {
    fs.writeFileSync(path.join(to, `spritesheet.${ext}`), data);
    fs.writeFileSync(path.join(to, 'pet.json'), JSON.stringify({ ...rest, id, displayName: name.trim().slice(0, 40), spritesheetPath: `spritesheet.${ext}` }, null, 2) + '\n');
  } catch (err) { fs.rmSync(to, { recursive: true, force: true }); throw err; }
  const extra = here.find((f) => f.name === dir + 'frases.json'), phrases = extra && parse(extra);
  return { id, phrases: phrases && Array.isArray(phrases.phrases) ? phrases : null };
}

module.exports = { exportPet, importPet, writeZip };
