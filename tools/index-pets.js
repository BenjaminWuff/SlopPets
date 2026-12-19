// npm run mascotas: writes mascotas/index.json, the list "Actualizar SlopPets" reads to know which pets are on GitHub.
// Run it after adding or changing a pet in mascotas/, then commit and push. npm test fails while it is out of date.
const fs = require('fs');
const path = require('path');
const { petsIn, INDEX } = require('../src/update');

const root = path.join(__dirname, '..', 'mascotas');
const index = petsIn(root);
fs.writeFileSync(path.join(root, INDEX), JSON.stringify(index, null, 2) + '\n');
console.log(`${INDEX}: ${Object.keys(index).join(', ')}`);
