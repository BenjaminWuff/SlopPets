; Makes dist\Instalar SlopPets (familia).exe: the public installer + the pets of familia/, to share only with the family.
; familia/ is not in git (see .gitignore): put each family pet there as a folder with pet.json and its picture.
; First npm run package, then npm run installer-familia.
#define Familia
#include "installer.iss"
