# SlopPets

Mascota de escritorio que reacciona a lo que hacen Claude Code y Codex. También sirve sin usar ninguna IA. Lee mascotas en el formato de las **Codex Pets**, así que sirven las de [Petdex](https://petdex.dev) y codex-pets.net.

- Ventana pequeña, transparente, sin bordes y siempre encima. Los clics atraviesan la ventana salvo sobre la mascota.
- Arrástrala a donde quieras: corre hacia la izquierda o la derecha según el movimiento y recuerda dónde la dejaste.
- Al cambiar de dirección se da vuelta como una hoja de papel.
- Al pasarle el mouse por encima, saluda.
- **Ctrl+M** muestra u oculta la mascota desde cualquier app (mientras SlopPets está abierta, Ctrl+M deja de llegar a las demás apps).
- En reposo hace sus gestos por turnos, de vez en cuando (saluda, su gracia, revisa, espera). 
- **Dos modos, se cambian solos:** parte en modo *relajado*, donde pasea y hace todos sus gestos. Con el primer aviso de una IA pasa a modo *trabajo*: reacciona a lo que hace la IA, no pasea, y entre medio solo saluda, hace su gracia, revisa o espera. Tras 5 minutos sin avisos vuelve al relajado.
- Arranca sola con Windows (activado por defecto). Para desactivarlo: clic derecho → *Configuración* → desmarca **Abrir al encender el PC**.
- **Manéjala tú:** un clic sobre la mascota y la mueves con las flechas; espacio hace su gracia. Esc o un clic en otra parte la suelta. Mientras la manejas tiene un borde amarillo.
- **Agárrala con el mouse:** queda colgando y se balancea según cómo la muevas. Si su lámina es de 24 poses, además se sorprende, patalea furiosa y termina ofendida de brazos cruzados.
- **Trabajar cuando escribo** (viene activado; se apaga en clic derecho → *Configuración*): hace su animación de trabajo mientras tecleas. No lee las teclas: solo mira que el PC esté en uso con el mouse quieto, así que la rueda del mouse también cuenta.
- **Juegos con teclado** (clic derecho → *Jugar*): juega la mascota sobre la que hiciste clic. Flechas o A/D para moverla, espacio para saltar, Esc para salir. Si haces clic en otra parte queda en pausa, y al terminar cada una vuelve a su lugar. Se guarda tu récord en cada juego. Las reglas están en `src/arcade.js` y los dibujos en `assets/juegos` (salen de `tools/juegos.jpeg` con `python tools/cut-game-art.py`).
  - **Lluvia de bugs:** atrapa cafés (1 punto) y tickets cerrados (3), esquiva bugs y reuniones. 3 vidas, cada vez más rápido. Las otras mascotas en pantalla te roban lo que pueden.
  - **Salta la barra:** corre por abajo de la pantalla y salta cables, sillas y al jefe. 3 vidas.
  - **Penales:** eres el arquero y otra mascota te patea sin parar, cada vez más difícil, hasta que te metan 3 goles; al patear, un círculo marca dónde va la pelota, y si tiene una flecha hay que saltar (si hay una sola en pantalla, llega una a patear).
- **Tirar la pelota** (**Ctrl+Shift+Q** o clic derecho → *Jugar*): la pelota aparece en tu mouse; aprieta, mueve y suelta para lanzarla con esa fuerza. La mascota baja a buscarla y le pega una y otra vez. Puedes atraparla con un clic y volver a lanzarla (el atajo también te la devuelve a la mano). Dura 15 segundos de juego, sin contar el tiempo en tu mano, y explota en confeti. Si hay varias mascotas juegan todas: cada una tiene su propia velocidad, la pega la que llega primero y al final celebra la que más veces la tocó. Para guardarla antes: clic derecho con la pelota en la mano. Si tu mouse está en otro monitor, la mascota va para allá.
- **Varias a la vez:** clic derecho → *Invocar mascota…* abre una ventana con todas tus mascotas haciendo sus animaciones, de la más reciente a la más antigua y con buscador. Ahí las invocas (hasta 6), las sacas, las exportas o importas otras. La principal se elige ahí mismo: con varias en pantalla, *Hacer principal*; si sacas a la principal, otra toma su lugar. Cada una se arrastra, se maneja y pasea por su cuenta, y se recuerda dónde quedó. Cada 1 o 2 minutos hacen algo juntas (baile de hasta 4, foto grupal, teléfono malogrado, dominó, carrera o "viene el jefe"); *Jugar* → *Bailar juntas* lo pide al tiro (si hay una sola en pantalla, llega otra a bailar). Para quitar una sin borrarla: clic derecho sobre ella → *Sacar a …*. Solo la principal reacciona a la IA, y dice las frases del día; si está trabajando, las demás siguen sin ella. Las escenas están en `src/party.js`.
- **Visitas:** cada 3 a 20 minutos (2 a 10 en modo viernes), llega otra de tus mascotas al azar, también si hay varias en pantalla. Si Claude o Codex está trabajando en ese momento, espera a que termine. Conversa, pelea, baila o hace como que trabaja con la principal, y se va. Clic derecho → *Jugar* → *Invitar a otra mascota* para que venga una ahora. Las escenas y diálogos están en `src/visit.js`.
- **Modo viernes:** los viernes desde las 16:30 se pone un gorrito, baila más, cambia el tono de sus frases y recibe más visitas. Clic derecho → *Jugar* → *Modo viernes* lo prende o apaga cualquier día.
- **Siesta:** si no tocas el PC en 1 minuto y 40 segundos (y Claude no está trabajando), se duerme con gorro y Zzz; despierta cuando vuelves. Clic derecho → *Jugar* → *Mandar a dormir* / *Despertar*; un clic también la despierta. Lo que pasa solo (visitas, siesta, viernes) se apaga en *Configuración*. Los gorros los dibuja la app (`src/hat.js`), que busca la cabeza en cada pose.
- Hazle **3 clics rápidos** para hacerle cariño: hace una animación y le salen corazones. Ambas cosas se eligen en clic derecho → *Personalizar* → *Cariño*.
- Clic derecho sobre la mascota o en el ícono de la bandeja: *Jugar*, *Invocar mascota…* y *Crear mascota…*; *Opciones de mascota* (regenerar sprites, importar, exportar, borrar); *Personalizar* (tamaño, frases y globitos, cariño); *Configuración* (pasear por la pantalla, que viene activado: si sale por un borde entra por el otro; lo que hace sola, abrir con Windows, y conectar con Claude Code y Codex); mostrar u ocultar, y salir. Un clic en el ícono la muestra o la oculta.
- **Frases:** cada mascota usa una plantilla. La *Predeterminada* sigue la jornada (lunes a viernes, 8:45–17:30): entrada, 🎶 cafecito 🎶, almuerzo, salida y tallas al azar. En clic derecho → *Personalizar* → *Frases* eliges otra para la mascota en pantalla; en *Editar frases…* (o al crear una mascota) armas las tuyas: nombre, cuántas frases quieras, y para cada una hora y días. Sin hora, la dice al azar cerca de una vez por hora, entre la primera y la última frase con hora del día. Se guardan en `~/.claude-pets/frases.json`. Solo habla con los globitos activados.
- Globito con lo que está haciendo la IA ("Editando main.js", "¿Me das permiso?"…).

## Instalar

Requisitos: Node.js 18 o superior.

```powershell
cd ruta\a\ClaudePets
npm install
```

> Si `npm install` falla al descargar Electron (en esta red GitHub está bloqueado), usa el mirror. El zip se sigue verificando contra el `checksums.json` del paquete de npm:
> ```powershell
> $env:ELECTRON_MIRROR="https://registry.npmmirror.com/-/binary/electron/"; npm install
> ```

Electron queda fijado en la v33 porque las versiones nuevas exigen Node 22 para instalarse.

## Ejecutar

**La forma simple:** doble clic en **SlopPets** en el escritorio. Ese acceso directo abre `dist\SlopPets-win32-x64\SlopPets.exe`.

Para regenerar el ejecutable después de cambiar el código:

```powershell
npm run package
```

(Con GitHub bloqueado, antepón `ELECTRON_MIRROR` igual que en `npm install`.) La carpeta `dist\SlopPets-win32-x64` se puede copiar a otro PC tal cual; no necesita Node.

**Instalador para compartir:** después de `npm run package`, `npm run installer` crea `dist\Instalar SlopPets.exe` (receta en `tools\installer.iss`). Lleva la app y las mascotas públicas de `mascotas/`. Si SlopPets ya está instalada, la actualiza (y la cierra antes, si está abierta). No pide administrador, no toca las mascotas que la otra persona ya tenga, aunque se llamen igual, y al desinstalar pregunta si borrar también las mascotas (por defecto, no). El desinstalador queda en la carpeta de la app como *Desinstalar SlopPets*, y también en Configuración de Windows → Aplicaciones. Antes de compartir una versión nueva, sube `version` en `package.json`. Al desinstalar, Claude Code y Codex se desconectan solos; si la vuelves a instalar, se conectan los que lo estaban (Codex puede pedir aprobar los avisos otra vez). No está firmado: Windows puede mostrar una advertencia.

**Instalador de la familia:** `npm run installer-familia` crea `dist\Instalar SlopPets (familia).exe`: lo mismo, más las mascotas de la carpeta `familia/`. Esa carpeta no va a git ni a GitHub (está en `.gitignore`), así que sus mascotas solo viajan en ese instalador. Para agregar una, copia su carpeta (con `pet.json` y su imagen) a `familia/` y vuelve a armarlo. Es la misma app y se actualiza igual: quien lo instale recibe las versiones nuevas y las mascotas públicas con *Actualizar SlopPets*, y conserva sus mascotas familiares. La diferencia son las mascotas: trae las familiares y deja fuera algunas públicas (`NotThese` en `tools\installer.iss`). `familia\familia.json` lleva sus frases (`templates` y `phrases`) y las públicas que *Actualizar* no debe traer (`skip`). Para otra variante, crea `familia\<nombre>.iss` con `#define Familia`, `FamilyName` (el nombre del instalador), `NotFamily` (las que deja fuera, como `",\carpeta"`) e `#include "..\tools\installer.iss"`; `npm run release` también la arma.

Para desarrollo:

```powershell
npm start
```

La mascota aparece abajo a la derecha. Si no ves la mascota, busca el ícono en la bandeja del sistema (la flecha `^` junto al reloj).

## Actualizar

SlopPets revisa sola si hay una versión nueva, al abrirse y cada 6 horas. Si la hay, la mascota avisa y aparece el botón **¡Actualízame, nueva versión!** arriba en el menú del clic derecho y en *Invocar mascota…*. Un clic basta: descarga, instala y vuelve a abrirse sola.

Sin versión nueva, en el mismo menú está **Actualizar SlopPets**, que busca en el momento. Los dos hacen lo mismo:

1. Trae las mascotas nuevas de `mascotas/` en GitHub (rama `main`, según `mascotas/index.json`) a `~/.claude-pets/pets`. Se salta las que ya tienes con la misma carpeta o el mismo nombre (sin importar mayúsculas), nunca reemplaza ni borra una tuya, y no vuelve a traer las que borraste.
2. Si el último *Release* de GitHub tiene una versión mayor que la instalada, baja su instalador, lo corre sin preguntas y SlopPets vuelve sola. Si algo falla, avisa y sigue con la versión que tenía. Con `npm start` solo avisa (se actualiza con `git pull`).

Necesita que el repo sea público. No usa la API de GitHub (que limita a 60 consultas por hora), sino archivos y páginas normales. La lógica está en `src/update.js`.

**Publicar una versión:** sube `version` en `package.json`, haz commit y push, y corre:

```powershell
npm run release -- "qué trae de nuevo"
```

Arma el instalador y lo sube como *Release* con `gh`. De paso arma el de la familia con la misma versión, que queda solo en `dist\` y no se sube. **Mascotas nuevas para todos:** copia su carpeta (con `pet.json` y su imagen) a `mascotas/`, corre `npm run mascotas` (actualiza `mascotas/index.json`; `npm test` falla si se te olvida), y haz commit y push. No hace falta una versión nueva. Las familiares van en `familia/`, nunca en `mascotas/`.

## Conectarla a Claude Code o a Codex

Si el PC tiene Claude Code, SlopPets se conecta sola la primera vez que se abre y lo avisa; si la desconectas, no insiste. A mano: clic derecho → *Configuración* → **Conectar con Claude Code** o **Conectar con Codex**. Se pueden usar las dos a la vez, y desmarcar para quitarlas. Desde una terminal: `npm run install-hooks` (para Codex, `npm run install-hooks -- codex`).

**Codex** guarda los avisos en `~/.codex/hooks.json` y pide aprobarlos la primera vez: reinícialo, escribe `/hooks` (o *Settings → Hooks* en la app) y acéptalos. Necesita una versión de Codex con hooks `async`. Usa `curl.exe`, que viene con Windows 10 y 11.

**Claude Code:** agrega hooks `http` a `~/.claude/settings.json` (todos tus proyectos) que envían cada evento a `http://127.0.0.1:47821/event`. No toca tus otros hooks y deja una copia en `settings.json.claude-pets.bak`. Reinicia las sesiones de Claude Code abiertas para que los carguen.

| Evento | Animación | Globito |
|---|---|---|
| `PreToolUse` al leer o buscar | review, luego running | "Leyendo x", "Buscando…" |
| `UserPromptSubmit`, `PreToolUse`, `PostToolUse` | running | "Pensando…", "Leyendo x", "$ comando"… |
| `Stop` | waving o jumping, luego idle | "¡Listo!" |
| `PostToolUseFailure`, `StopFailure` | failed | "Ups, algo falló" / "Error: …" |
| `Notification` (permiso, espera), `PermissionRequest` | waiting | "¿Me das permiso?" / "Te espero…" |
| `SessionStart` | waving | "¡Hola!" |
| `Interrupt` (Codex) | idle | — |
| 60 s sin eventos mientras trabajaba, 5 min mientras esperaba | idle | — |

Para quitarlos:

```powershell
npm run uninstall-hooks
```

Si la app está cerrada, Claude Code y Codex siguen funcionando normal. Puede que muestren un aviso de que el hook falló.

Para probar sin Claude, envía un evento a mano con curl:

```powershell
curl.exe -X POST http://127.0.0.1:47821/event -H "Content-Type: application/json" -d '{\"hook_event_name\":\"Notification\",\"notification_type\":\"permission_prompt\"}'
```

## ChatGPT, Gemini y Claude en el navegador (en pausa)

> Por ahora no aparece en el menú. Para reactivarlo, descomenta la línea de `openWebWindow` en `buildMenu` (`src/main.js`).

Con la extensión de la carpeta `extension/` (Chrome o Edge): clic derecho → *Configuración* → **Conectar con ChatGPT, Gemini y Claude web…** abre una ventana que guía los pasos (abrir la página de extensiones, activar el modo de desarrollador y arrastrar un icono) y avisa cuando quedó conectada. La mascota trabaja mientras la IA escribe y celebra al terminar. La extensión solo mira la dirección de cada pedido, nunca el contenido, y solo le habla a la app en tu PC. Si uno de esos sitios cambia sus direcciones, deja de reaccionar a ese hasta actualizar `extension/background.js`.

## Compartir mascotas

Clic derecho → *Opciones de mascota*. **Exportar** guarda la mascota en pantalla en un `.zip` con su imagen y su plantilla de frases, si es tuya (el prompt no va). **Importar** lee esos `.zip` y los de sitios de Codex Pets; nunca reemplaza una que ya tengas.

## Agregar mascotas

Se buscan en estas carpetas. Si dos se llaman igual, gana la primera:

1. `~/.claude-pets/pets/` (la carpeta propia; clic derecho → *Opciones de mascota* → *Abrir carpeta*)
2. `~/.codex/pets/`
3. `~/.petdex/pets/`
4. `pets/` de este proyecto (trae a **SlopPet**, la mascota inicial)

En `mascotas/` hay más mascotas que no vienen dentro de la app: para usar una, copia su carpeta a `~/.claude-pets/pets`.

Cada mascota es una carpeta:

```
~/.claude-pets/pets/boba/
├── pet.json
└── spritesheet.webp   (o spritesheet.png)
```

- **Desde Petdex:** `npx petdex install boba`. Queda en `~/.petdex/pets/boba/` y aparece sola.
- **Desde codex-pets.net u otro sitio:** descomprime el zip dentro de `~/.claude-pets/pets/` para que quede `~/.claude-pets/pets/<nombre>/pet.json`.
- Luego, clic derecho → *Invocar mascota…* (la lista se actualiza sola).
- **Para borrar una:** clic derecho → *Opciones de mascota* → *Borrar definitivamente*, o clic derecho sobre ella en *Invocar mascota…* → *Borrar a …*. Siempre hay que marcar una casilla para confirmar, y la manda a la Papelera de reciclaje. Para quitarla de la pantalla sin borrarla está *Sacar*, en *Invocar mascota…*. SlopPet, la predeterminada, y las de otras carpetas (`.codex`, `.petdex`) no se pueden borrar desde ahí.

### Crear tu propia mascota

La IA solo dibuja 24 poses quietas, en una sola imagen; **el movimiento lo hace la app** (`src/motion.js`). Sirve la versión gratis de Gemini o ChatGPT.

1. Clic derecho → **Crear mascota…**: nombre, cómo es, cómo se mueve (camina, rueda o vuela) y, si quieres, qué hace en cada acción. Lo que dejes vacío usa el texto por defecto (`ACTIONS` en `src/create-pet.js`). Ahí mismo eliges su plantilla de frases. El prompt queda **listo y copiado** (también en `PROMPT.txt`).
2. Pégalo en Gemini. Adjuntar una foto o dibujo del personaje es opcional, pero sale más parecido.
3. Descarga la imagen y súbela en la misma ventana (elegir, arrastrar o pegar), con el nombre que tenga. Si la cierras antes, queda pendiente en **Crear mascota…**.
4. La app revisa la imagen: si no trae las 24 poses no la acepta. La mascota aparece de inmediato.

**Para las mascotas de antes** (láminas de 12 o 16 poses): siguen funcionando igual. Con clic derecho → *Opciones de mascota* → **Regenerar sprites de…** copias su imagen y un prompt que pide la lámina nueva completa con el mismo personaje. Al subirla reemplaza a la anterior, que queda en su carpeta como `anterior.jpg.bak`: para volver atrás, borra la nueva y quítale el `.bak`.

Poses, en 6 filas de 4: 1 quieto, 2 gesto, 3 saludo, 4 espera · 5-12 moverse · 13-15 su gracia, 16 revisar · 17-18 trabajar, 19-20 falla · 21-24 cuando la agarras. El fondo se borra si es magenta o de un color liso.

La app cuenta las filas en la imagen, así que también lee las láminas antiguas de 16 y 12 poses (4 y 3 filas de 4). En `pet.json`, `"move"` puede ser `walk`, `roll` o `fly`, y `"hello"` es la frase que dice al aparecer (se edita en *Frases*; opcional).

Las hojas 8×9 hechas con IA (`"chromaKey": "#FF00FF"` en `pet.json`) también las mueve la app: mantiene cada pose en vez de pasarlas rápido. Las Codex Pets normales se reproducen tal cual. Las mascotas de láminas de poses son propias de SlopPets: Codex no las lee.

### Formato (compatible con Codex)

- `spritesheet.webp|png`: grilla de **8 columnas**, cuadros de **192×208**. v1 = 8×9 (1536×1872), v2 = 8×11 (1536×2288). Se aceptan otros tamaños si mantienen la proporción.
- Filas (cuadros usados): 0 `idle` (6) · 1 `running-right` (8) · 2 `running-left` (8) · 3 `waving` (4) · 4 `jumping` (5) · 5 `failed` (8) · 6 `waiting` (6) · 7 `running` (6) · 8 `review` (6). Las filas 9 y 10 de la v2 no se usan.
- `pet.json`: se usan `displayName` o `name` para el menú y `spritesheetPath` si existe. Opcionales: `frameWidth`/`frameHeight`, `frameSize: {width, height}` o `grid: {cols, rows}`. Si no vienen, el tamaño se deduce de la imagen.

## Otros comandos

- `npm test`: autoprueba (formato de grilla, eventos, búsqueda de mascotas, instalador de hooks).
- Puerto distinto: define `CLAUDE_PETS_PORT` al ejecutar `npm start` y también `npm run install-hooks`.

La posición, la mascota elegida y la plantilla de frases de cada una se guardan en `%APPDATA%\claude-pets\config.json`. SlopPets antes se llamaba Claude Pets: esa carpeta, `~/.claude-pets` y el `name` de `package.json` conservan el nombre antiguo para no perder lo guardado.
