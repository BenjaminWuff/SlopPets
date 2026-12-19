// npm run release -- "qué trae de nuevo"
// Builds the installer and publishes it as a GitHub release, so "Actualizar SlopPets" finds it.
// Before: raise "version" in package.json, commit and push. New pets only need to be pushed in mascotas/.
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const { INSTALLER } = require('../src/update');
const { version } = require('../package.json');

const root = path.join(__dirname, '..');
const run = (cmd, args, quiet) => spawnSync(cmd, args, { cwd: root, shell: process.platform === 'win32', stdio: quiet ? 'pipe' : 'inherit', encoding: 'utf8' });
const stop = (message) => { console.error(`\n${message}\n`); process.exit(1); };
const tag = `v${version}`;

if (run('gh', ['--version'], true).status !== 0) stop('Falta gh (GitHub CLI): https://cli.github.com');
if (run('gh', ['release', 'view', tag], true).status === 0) stop(`Ya existe la versión ${version}. Sube "version" en package.json.`);
if (run('git', ['status', '--porcelain'], true).stdout.trim()) stop('Hay cambios sin commit. Haz commit y push antes de publicar.');
run('git', ['fetch', '--quiet'], true);
if (run('git', ['rev-list', '--count', '@{u}..HEAD'], true).stdout.trim() !== '0') stop('Hay commits sin subir. Haz git push antes de publicar.');

if (run('npm', ['test'], true).status !== 0) stop('npm test falla (¿falta npm run mascotas?).');
for (const script of ['package', 'installer']) if (run('npm', ['run', script]).status !== 0) stop(`Falló npm run ${script}.`);

const notes = process.argv.slice(2).join(' ') || `SlopPets ${version}`;
const sha = run('git', ['rev-parse', 'HEAD'], true).stdout.trim();
// a fixed name: the app downloads releases/download/<tag>/Instalar-SlopPets.exe
fs.copyFileSync(path.join(root, 'dist', 'Instalar SlopPets.exe'), path.join(root, 'dist', INSTALLER));
const made = run('gh', ['release', 'create', tag, path.join('dist', INSTALLER), '--title', `SlopPets ${version}`, '--notes', notes, '--target', sha]);
if (made.status !== 0) stop('No pude crear la versión en GitHub.');
console.log(`\nListo: SlopPets ${version} publicada. "Actualizar SlopPets" ya la ofrece.`);

// The family installer, same version, so the one you share is never behind. It stays on this PC: never uploaded.
const family = path.join(root, 'familia');
const hasFamily = fs.existsSync(family) && fs.readdirSync(family, { withFileTypes: true }).some((d) => d.isDirectory() && fs.existsSync(path.join(family, d.name, 'pet.json')));
if (!hasFamily) console.log('(No hay mascotas en familia/: no armé el instalador de la familia.)');
else if (run('npm', ['run', 'installer-familia']).status !== 0) console.error('\nLa versión está publicada, pero falló el instalador de la familia: corre npm run installer-familia.');
else console.log(`Instalador de la familia ${version}: dist\\Instalar SlopPets (familia).exe (solo en este PC, no se sube).`);
// and its variants
for (const f of hasFamily ? fs.readdirSync(family).filter((n) => n.endsWith('.iss')) : []) {
  if (run('npx', ['-y', 'innosetup-compiler@6.3.1', `familia/${f}`]).status !== 0) console.error(`\nFalló el instalador familia/${f}.`);
}
