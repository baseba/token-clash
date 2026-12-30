# Token Clash

Batallas por turnos entre jugadores con los Pokémon que cada uno crió en
[PokeTokenBar](https://github.com/chattymin/PokeTokenBar) a punta de tokens.

En vivo: **https://clash.mirrordev.xyz**

> **Un proyecto personal, solo para jugar entre compañeros de pega.** Token Clash no es un juego para el público ni
> lo va a ser: no se publica, no se promociona, no se vende y no tiene ni va a tener ningún uso comercial. El código
> está a la vista y el sitio existe para que un grupo chico de compañeros de trabajo juegue entre sí, nada más. No
> tiene relación con Nintendo, Creatures, GAME FREAK ni The Pokémon Company, ni con los fan games y proyectos cuyos
> datos y recursos usamos (PokeAPI, Pokémon Showdown, PokeRogue, Pokémon Reborn, pokeemerald-rogue, los decompilados
> de pret y otros): sus autores no lo respaldan ni participan en él. Cada recurso lleva su crédito en
> [Créditos](#créditos). Si eres autor de alguno y prefieres que no lo usemos, abre un issue y lo sacamos.

## Cómo se juega

1. En PokeTokenBar: Ajustes → Backup & Transfer → Exportar (`PokeTokenBar-Save-YYYY-MM-DD.json`).
2. En la web, **Crear cuenta** con tu nombre de entrenador, una contraseña y el save. Con el mismo nombre y
   contraseña entras desde otro dispositivo.
3. En **Colección** armas tu equipo de 6 y eliges los movimientos y la habilidad de cada uno.
4. En **Nueva batalla** eliges el modo: con tu equipo o aleatoria (los dados sortean de tu colección), contra otro
   jugador (sala pública o privada, dobles en la solocola o una sala 2 vs 2), un torneo de 4, 8 o 16, individual o 2 vs 2, o contra la IA. **La Torre**
   es una subida de pisos con Pokémon de tu colección que crecen en el camino.

Cada uno ve los 6 del otro y elige 3, o 4 en dobles, donde salen dos Pokémon por lado a la vez. Todos pelean a nivel
100, sin importar el nivel del save: gana la estrategia, no quién quemó más tokens. Fuera de la Torre no hay objetos.
Los dobles se juegan contra la IA o en la solocola, que te empareja con otro jugador del mismo modo y, mientras
esperas, te deja pelear contra la IA. En una sala 2 vs 2 se sientan cuatro, dos por lado: quien la arma invita amigos
por link, la deja en Salas abiertas para que cualquiera se siente o sienta IAs en los asientos libres, y la pelea parte cuando la sala se llena. Cada
uno elige 3 de sus 6 y manda solo a su Pokémon, y ahí sirven los movimientos que solo funcionan en 2 vs 2, como
Refuerzo o Señuelo. El 2 vs 2 no cuenta para el ranking. Lo demás se ve jugando.

## Desarrollo

```sh
nvm use              # toma la versión de .nvmrc
npm install
npm run dev          # levanta Nest en :8080 y Vite en http://localhost:5173 (recarga al guardar), datos en ./data
npm test             # typecheck, build de web/, chequeos, specs, e2e y tests del frontend
npm run build        # TypeScript → dist/ y web/ → dist/web/
npm run db:generate  # tras cambiar un *.schema.ts: genera la migración SQL en drizzle/
```

Node 22.13 o más (usa `node:sqlite`). `npm run dev` y `npm test` avisan si la versión de tu terminal es más vieja.
Para probar sin tu propio save, sube `test/fixtures/export.json`. Las reglas del código están en
[AGENTS.md](AGENTS.md).

### El parche de PokeTokenBar (`public/poketokenbar/`)

El PokeTokenBar oficial cría solo hasta la #649. `gen6-9.patch` lo abre hasta la #1025: regiones de Kalos a Paldea,
sprites animados de las mismas tiras de Essentials que usa el juego, y los graduados con la cadena cortada que pasan a
su forma final nueva. También cría las formas del juego (Meowth de Alola, Dialga Origen, Urshifu Fluido, un
Arceus o un Silvally por tipo…) como formas de su especie, con sus propios tipos y stats: el huevo las sortea como
cualquier otra forma, y las evoluciones que solo alcanza una forma regional (Perrserker, Obstagoon…) quedan abiertas
solo para ella. La colección muestra aparte al macho y a la hembra cuando se dibujan distinto. También agrupa como el juego: una forma
regional es otro Pokémon, con su propio lugar, y no salen las formas que el juego no cría (las de combate de Castform,
Cherrim y Darmanitan, ni las que no cambian nada, como Sinistea Genuina). Eternatus Dinamax Infinito ya no existe: quien lo
tenía pasa al Eternatus original o, si tenía los dos, a un legendario que le falte, el mismo en la app
(`EternamaxRetirement.swift`) y en el juego (`src/trainers/domain/eternamax.ts`). El job
`poketokenbar` de `.github/workflows/ci.yml` corre `scripts/build-poketokenbar.sh`, que clona el tag oficial, revisa su
commit, aplica el parche, compila la app universal (Apple Silicon e Intel) y la comprime. En los PRs que tocan
`public/poketokenbar/` o el script, la compila y corre `swift test`; en cada push a `main` publica el release
`poketokenbar-v<versión>` si no existe. `swift test` solo avisa, sin frenar el build, porque hoy fallan algunos tests de Swift con el parche. El job `test` lo espera, así que el deploy, que espera a `test`, nunca sirve un
`version.json` sin su release. `install.sh` solo baja ese release, revisa su `sha256` y su firma, y
la instala: el jugador no necesita las herramientas de Apple. La página Ayuda (`/ayuda#poketokenbar`) muestra
el comando. El aviso de actualización de las apps ya instaladas abre `/coleccion#poketokenbar`, que redirige ahí.
`test/web/poketokenbar-patch.test.js` revisa que el parche anime las mismas especies con los mismos archivos y tiempos
que `public/upstream/essentials.json`, y que críe las mismas formas, en las mismas líneas, que el catálogo.

En el catálogo, una forma con otros tipos, stats o habilidades es una especie propia de `src/catalog/data/pokeapi.json`
(`scripts/import-species-forms.mjs`). Las que solo cambian de aspecto, o de tipo como Arceus, están en
`cosmetic-forms.json`, y `female-sprites.json` lista las especies con sprite de hembra. La colección guarda uno de cada
variante (`src/catalog/domain/variant.ts`): forma, color y, si se dibujan distinto, sexo. Solo se puede usar una
variante que venga en el save: se desbloquean en PokeTokenBar. Solo lo que repite las tres
cosas cuenta como repetido. La colección y los sorteos dejan fuera a los que
aún evolucionan (`standsAlone` en `src/catalog/domain/pokedex.ts`), salvo que su evolución haya llegado en una generación posterior, como Onix o Electabuzz,
o que su forma no evolucione, como Pikachu con gorra; si el jugador no tiene ninguno en su etapa final, ve los que tenga. La Torre no los separa: ofrece
la línea completa, porque ahí se puede detener la evolución (`wholeLines` en `src/tower/domain/lab.ts`). Una forma regional es otro Pokémon
(`distinctSpecies`): tiene su tarjeta, cuenta aparte en los sorteos y puede ir en el equipo junto a la normal. En pantalla cada especie aparece una vez, con la variante que el jugador prefiere, y los
sorteos eligen primero la especie y después una de sus variantes (`drawSpecies` en
`src/combat/domain/random-party.ts`). Los equipos de la IA además pesan cada especie por su rareza (`RARITY_CHANCE` en
`src/combat/domain/ai.ts`): un legendario (`src/catalog/data/legendaries.json`) es lo que menos sale, pero no hay máximo por equipo. Si un Pokémon ya
reciclado deja de ser repetido, al importar el save vuelve a la colección y se descuentan sus tokens
(`withoutReturned` en `src/trainers/domain/recycling.ts`).

En Ajustes, la app parchada entra a Token Clash con nombre y contraseña o con GitHub. Con GitHub hace ella misma la
autorización con PKCE, vuelve por `/auth/github/callback` con un `state` que empieza con `poketokenbar.` (esa página
lo devuelve a `tokenclash-poketokenbar://github`) y sube el save a `/api/sync` con la sesión de `/api/login/github`
como `Bearer`.

Cuando PokeTokenBar saque una versión nueva, aplica el parche sobre ella y vuelve a exportarlo:

```sh
git clone https://github.com/chattymin/PokeTokenBar.git && cd PokeTokenBar
git switch -c gen6-9 v2.5.7 && git am ../token-clash/public/poketokenbar/gen6-9.patch
git rebase --onto <tag nuevo> v2.5.7 && swift test
git format-patch --stdout --no-signature <tag nuevo>..HEAD > ../token-clash/public/poketokenbar/gen6-9.patch
```

y cambia `TAG` y `COMMIT` en `scripts/build-poketokenbar.sh`.

Cada cambio al parche lleva una versión nueva en `version.json`: la versión oficial más un número de build
(`2.5.7.1`, `2.5.7.2`…) y el `sha256` del parche, que el test exige. El CI la graba en la app al compilarla y el
instalador le agrega la dirección de Token Clash, y la app parchada solo ofrece actualizarse cuando `version.json` trae una más nueva: el
botón «Actualizar» corre este mismo instalador en segundo plano (log en `~/Library/Logs/TokenClash/update.log`),
nunca instala la versión oficial. El instalador no cierra la app que lo lanzó: al terminar, la app se cierra sola y
abre la nueva.

La app parchada nunca guarda la contraseña: al iniciar sesión con nombre y contraseña la cambia por una sesión en
`/api/login`, igual que con GitHub, y sube con `Bearer`. Guarda solo el token de esa sesión, en
`~/Library/Application Support/TokenClash/poketokenbar-sign-in.json`, legible solo por el jugador, y no en el llavero:
macOS le da a cada compilación de una app sin equipo de Apple su propia partición del llavero (`cdhash`), así que el
llavero volvía a pedir la contraseña del Mac después de cada actualización, con cualquier firma. Una contraseña que guardó una
versión anterior en el archivo se cambia por una sesión en la próxima subida y se borra. La app no lee ni escribe el
llavero para Token Clash: los agentes de seguridad de las empresas (Wazuh y otros) marcan como robo de credenciales
que un programa lea secretos del llavero. Con el save automático por Terminal activo, toma la sesión que ese script
guardó en `~/Library/Application Support/TokenClash/sesion`.

El instalador tampoco hace nada que esos agentes lean como manipulación: no quita la cuarentena, no crea certificados,
no vuelve a firmar ni modifica la app. La instala tal como la firmó el CI y guarda la dirección de Token Clash en sus
preferencias (`defaults write io.github.chattymin.poketokenbar TokenClashOrigin`).

### Chequeo de estructura (`npm run deslop`)

`tools/deslop/` es un port de [`deslop-please`](https://github.com/deterministic-machines/deslop-please) a
TypeScript. Revisa `src/` (con `tsconfig.json`) y `web/` (con `--project tsconfig.web.json --package web`), y corre
en `npm test`: cualquier diagnóstico hace fallar el test. El código de test no cuenta, tampoco los `*.setup.ts(x)` de
Vitest.

| Regla | Reporta |
| --- | --- |
| `module-cycle` | Carpetas o archivos hermanos que se usan en círculo. |
| `tangle` | Clases, funciones o constantes que se conocen en círculo, en más de un módulo o más de siete. |
| `field-leak` | Código de afuera que trabaja sobre un campo de una clase que guarda sus campos. |
| `shallow-module` | Una carpeta que muestra más de siete funciones, con una lista de más de siete, y no esconde más de las que muestra. Un dominio con módulo de Nest se juzga entero, no capa por capa. |
| `wide-directory` | Una carpeta con más de 15 archivos y carpetas. |
| `long-file` | Un archivo con más de 2.000 líneas. |
| `unused-export` | Un export que ningún código de producción usa, ni en su propio archivo, y un re-export (`export { x } from`) por el que nadie importa. |
| `unreachable-file` | Un archivo al que ningún punto de entrada llega por sus imports, con `import type` e `import()` incluidos. |

Los puntos de entrada de las dos últimas son `main.ts(x)` y `*.main.ts` en la raíz del paquete (`src/main.ts`,
`src/jev-proxy.main.ts` y `web/main.tsx`, el script de `web/index.html`) y los `*.schema.ts`, que drizzle-kit carga
por su ruta: lo que exportan cuenta como usado. Un paquete sin punto de entrada hace fallar `npm test` con un error
que pide nombrar el archivo que arranca el programa, porque renombrarlo apagaría estas dos reglas sin avisar. Un spec
no cuenta como uso: un export que solo usa su spec es código muerto, y el spec prueba el original o se borra con él.
Todavía no ven un `export *` fuera de un punto de entrada ni los miembros de una clase o de un tipo, y un archivo
que solo declara globales (`declare global`) sale como inalcanzable.

Hay una sola excepción, en `tools/deslop/debt.allow`: `shallow-module` en `src::catalog::domain`, una biblioteca
de consulta que usan cinco dominios y `web`, cada uno para algo distinto. El día que el catálogo deje de mostrar
más de lo que esconde, borra la entrada: una entrada que ya no hace falta solo avisa, no falla. Un diagnóstico
nuevo se arregla en el código, no en ese archivo. `web/` no tiene excepciones. Para ver también lo excusado:
`node dist/tools/deslop/main.js` sin `--allow`.

Cada diferencia a propósito con el original y cada caso que la regla no ve está fijado en una fila de
`tools/deslop/lint/leaks.rows.spec.ts`, `leaks.spec.ts` (por ejemplo `Object.assign`), `check.parity.spec.ts`,
`shallow.spec.ts` o `tools/deslop/cli.spec.ts`. Una forma nueva se agrega como fila. Todavía sin fila, `field-leak`
tampoco ve: un cast aplicado después del uso, `Reflect` y `.call`, las claves computadas, el estado en closures o en
variables de módulo, y los generadores.

### Chequeos de tipos y estado (`npm run checks`)

`tools/checks/` revisa con el type checker de TypeScript el código de producción de `src/` (`tsconfig.json`) y de
`web/` (`tsconfig.web.json`), sin los tests, y corre en `npm test`.

| Regla | Reporta |
| --- | --- |
| `exhaustive-union-switch` | Un `switch` sobre una unión finita de literales (o el discriminante de una unión discriminada) que no nombra cada caso, o que los esconde en un `default`. |
| `no-type-escape` | `any` explícito, un cast doble (`as unknown as`) y la aserción `!`. |
| `no-floating-promises` | Una promesa (o una unión que la incluye) que nadie recibe, sea una sentencia, la derecha de `&&`, `||` o `??` (la izquierda es una prueba), una rama de `?:` o `,`, o el cuerpo de una flecha sin llaves y sin `async` cuya firma esperada devuelve `void`, sin `await`, sin `.catch(handler)` ni `.then(ok, error)`, y sin `void` que la marque como lanzada a propósito. |
| `no-unvalidated-parse` | Un `JSON.parse` (el global, se llame como se llame) cuyo resultado se usa como `any`: leído, guardado sin tipo o con un tipo inventado, o pasado a algo que no recibe `unknown`. Pasa si cae en un schema de Zod, un type guard o una variable `unknown`. |
| `implicit-state-bag` | Un tipo o una clase con un campo `state`, `phase`, `stage`, `status` o `kind` de literales junto a cuatro o más campos opcionales o nulables, en vez de una unión discriminada. |
| `parallel-state-signals` | Una función o un módulo con tres o más `createSignal` booleanos o nulables, o una clase con tres o más campos privados así: una máquina de estado escondida. |
| `restricted-create-effect` | Un `createEffect` que llama en el acto al setter de un `createSignal`: directo, como su efecto, por una función del mismo archivo o en un callback que corre ahí mismo (`forEach`, `untrack`, `runWithOwner`, el ejecutor de una `Promise`, una función invocada al tiro, lo que corre antes de un `await` que lo precede en su mismo camino). Va `createMemo` o el evento que cambia el valor. También uno con un cómputo constante (`() => undefined`) que hace de `onMount`: va `onSettled`. |
| `no-raw-timers` | Un `setTimeout` o `setInterval` cuyo handle se pierde, o se guarda sin que nada en el archivo lo limpie con `clearTimeout` o `clearInterval`, y uno sin demora o con demora `0`. |
| `no-single-letter-names` | Un nombre de una letra al declarar una variable, un parámetro, una función, una clase, un tipo, una propiedad (también `#x`), una etiqueta de tupla, un genérico en minúscula o el nombre local de un `import` (`* as p`, `as p`). Pasan `i`, `j` y `_` como variable o parámetro, los parámetros de una flecha de una sola expresión que no se guarda en una variable o un campo, los de una función que recibe exactamente `(a, b)` y devuelve un número o un booleano, un genérico en mayúscula (`<T>`), un parámetro o una variable cuyo tipo es `Random`, aunque sea inferido u opcional, y lo que vive dentro de una función que devuelve `Random`. Las claves de un objeto literal, métodos incluidos, se juzgan en el tipo que las declara. Una propiedad que repiten los miembros de una misma unión cuenta una vez. |
| `thin-controller` | En un `*.controller.ts` de `src/`: un `import` de valores desde una carpeta `domain/` o `infrastructure/` (con `import type` pasa), cualquier `throw`, y un parámetro del constructor de un `@Controller` cuyo tipo (sin `undefined` ni `null`) no se declara en una carpeta `src/<dominio>/application/`. |

`tools/checks/` corre sin deuda: no hay `debt.allow`, y un hallazgo nuevo se arregla en el código. El CLI todavía
acepta `--allow <archivo>` y `--update-allow <archivo>`, una línea por hallazgo (`<regla> <archivo>::<ámbito>`), para
medir la deuda de una regla nueva antes de activarla; volver a pasarle un archivo en `npm test` se pregunta. Una
regla nueva es un archivo en `tools/checks/rules/`, con su spec al lado, y una entrada en `tools/checks/registry.ts`.

Las reglas de estado todavía no ven los campos heredados con `extends` ni los tipos armados con `&`, y
`no-single-letter-names` no ve los specs: ahí los nombres completos siguen siendo una regla de `AGENTS.md`.
`restricted-create-effect` no sigue funciones de otros archivos, métodos, alias de un setter ni setters que llegan por props. `no-raw-timers` da
por manejado un handle que se devuelve, que queda en un objeto o un arreglo, o que se pasa a una función o a un método que
no lo guarda en su receptor (guardar es `add`, `push`, `unshift`, `set` o `splice`), y no sigue uno sacado con destructuring.
`thin-controller` no ve las ramas ni los ciclos de un método, la inyección por propiedad, un `import()` dinámico ni
un `throw` escondido en otro archivo de `interface/`.

### Mutantes (`npm run mutants`)

Que los specs pasen no dice si prueban lo que cambió. `npm run mutants -- --mutate src/arena/domain/party.ts:40-60`
le hace a esas líneas cambios chicos, uno a la vez (mutantes: `<` por `<=`, un `if` que siempre entra, un string
vacío), con [StrykerJS](https://stryker-mutator.io/), y por cada uno corre los specs que importan el archivo. Sin
rango muta el archivo entero, y `--mutate` se repite. Cada mutante termina en uno de estos estados:

| Estado | Qué pasó | ¿Pasa? |
| --- | --- | --- |
| `Killed` | un test falló con el cambio | sí |
| `Timeout` | los tests no terminaron, casi siempre un ciclo infinito: si lo cortó el reloj y no el contador de vueltas, se corre otra vez, solo, y vale el segundo resultado (si esa segunda corrida no lo trae, falla) | sí |
| `Survived` | todos los tests que pasan por esa línea siguieron en verde | no |
| `NoCoverage` | ningún test pasa por esa línea | no |

Un mutante que no muere sale así, con los tests que pasan por la línea:

```
src/combat/domain/battle.ts:155:7-155:19 EqualityOperator lock != null → lock == null
  Survived: every covering test still passed with this change.
  covering tests:
    src/combat/domain/battle.spec.ts > …
```

Se arregla con un test que falle con ese cambio. Si el cambio no cambia lo que hace el programa (un mutante
equivalente), se declara en `tools/mutants/equivalent.allow`: el archivo con dónde empieza y termina el cambio
(`línea:columna-línea:columna`), el mutador, el reemplazo como string de JSON y por qué no cambia nada. La salida trae
la línea lista para copiar, y una entrada que ya no calza con un mutante vivo en las líneas revisadas hace fallar la
revisión. Nunca con un comentario `// Stryker disable`.

En cada PR, el job `mutants` del CI corre `npm run mutants -- --base <base del PR>`: muta solo las líneas de
producción que el PR cambia dentro de una carpeta `domain/` (los specs no; un archivo que solo declara tipos, tampoco)
y falla igual, con el mismo informe en el resumen del job. Si el PR no agrega ni cambia esas líneas, pasa en segundos.
Si entre un push y el siguiente solo cambiaron archivos `.spec.ts`, reusa lo que ya probó (`--incremental <archivo>`,
el modo incremental de Stryker) y vuelve a correr los mutantes de los tests nuevos o cambiados: el caso de agregar el
test que faltaba. Cualquier otro archivo que cambie (un helper de tests, `shared/`, datos, configuración) hace correr
todo de nuevo. Stryker tiene 24 de los 30 minutos del job: si no le alcanzan, falla y pide partir el PR. Como
referencia, en el CI las 34 líneas de `battle.ts:127-160` (111 mutantes) toman 8 minutos, y los 5 mutantes de un getter
de `party.ts`, 3 segundos.

Cada domingo de madrugada, el workflow `Mutants weekly` (también se corre a mano desde Actions) muta todo `domain/` en
`main`. `npm run mutants:plan` lo parte en trozos de hasta 300 líneas hechos de statements enteros, para que ningún
mutante quede entre dos trozos (un statement más largo va solo en su trozo), y reparte los archivos en 16 jobs según un
hash de su ruta, así que un archivo cae siempre en el mismo job. Cada job corre sus trozos uno tras otro con
`--html <archivo>` y `--json <archivo>`. No bloquea nada: un mutante vivo deja el job en verde, con el informe en su
resumen, y lo ponen en rojo un trozo que falla (código de salida 2) o termina sin informe, o un job que se pasa de
tiempo. Cada corrida deja, por 90 días: `mutants-leg-<n>` con el HTML y el JSON de cada trozo de ese job;
`mutants-report-<intento>`, que junta todos, y `mutants-summary-<intento>`, que `npm run mutants:summary` arma con
los JSON. El resumen dice de qué commit es y si se permitía reusar corridas anteriores (de dónde trajo cada job lo que
reusó lo dice el resumen de la corrida en Actions), y trae, por archivo, cuántos mutantes terminaron en cada estado
(los declarados equivalentes se cuentan ahí y además aparte); la lista de los que no murieron, con archivo, span,
estado, mutador, original, reemplazo y los primeros tests que los cubren; las entradas de `equivalent.allow` que ya no
calzan, y los trozos que no dejaron resumen, que además ponen en rojo el job del resumen. Un `Survived` sin tests que
lo cubran está en código que corre al cargar el módulo: lo corren todos los tests, y Stryker no los anota. El
veredicto es el del resumen y el JSON: el HTML no ve el segundo intento de los mutantes que cortó el reloj. Cada job
guarda lo que probó (`--incremental`) en el artefacto `mutants-incremental-leg-<n>`, y al empezar lo trae de un
intento anterior de la misma corrida o, si no hay, del artefacto más nuevo de ese job en `main`: así un job que se
pasó de tiempo sigue desde el último trozo que terminó, y el que cortó el reloj empieza de nuevo. Reusar vale mientras
solo cambien el archivo mutado y sus specs, porque Stryker no ve un cambio en lo que el archivo importa: por eso el
primer domingo de cada mes no trae corridas anteriores, y a mano se puede pedir lo mismo con `fresh` marcado. Como
referencia, en el CI el job más pesado (`damage.ts`, `ai.ts` y `battle.ts`, 4.142 mutantes) toma 4 horas y 54 minutos
de los 320 que tiene, y una corrida completa, unas 22 horas de runner repartidas en 6 jobs a la vez.

`tools/stryker-node-test/` es el test runner de Stryker para `node:test`: corre los specs compilados del sandbox en el
mismo proceso con `run({ isolation: 'none' })`, un archivo a la vez y del más cercano al archivo mutado al más lejano,
y para en el primero que mata al mutante. En cada mutante vuelve a importar todo el código del sandbox, así
que un mutante en el código de un módulo también se prueba. Detrás de un caché perezoso, el mutante queda cubierto
solo por el primer test que llena el caché, y puede salir vivo aunque otro test lo mataría. Los hooks de nivel superior
de un spec (`before`, `beforeEach`…) corren solo alrededor de sus propios tests y `mock` se resetea al terminar cada
archivo, como si cada uno tuviera su proceso. `run-files.spec.ts` se cae si una versión nueva de Node cambia cómo
termina `run()`. Solo conoce los `test()` de nivel superior: un spec con `describe` hace fallar la corrida inicial.

## Cómo está armado

Una carpeta de `src/` por dominio (`trainers`, `arena`, `combat`, `catalog`, `tower`, `radio`, `chat`, `stats`),
más `realtime` (WebSocket), `web` (archivos estáticos y vistas previas de links), `shared`, `platform` (la plomería
de Nest) y `app` (la raíz de composición). `src/architecture.spec.ts` dice en una tabla qué carpeta usa a cuál.
Fuera de `src/`, `shared/` guarda los módulos de JS sin dependencias que usan a la vez el servidor, `scripts/` y el
navegador (tipos, fórmulas, tienda, entrenadores, radio, música). El servidor los sirve en `/shared/` y `public/` los
importa como `../shared/<archivo>.js?v=dev`.

El frontend es Solid 2.0. `web/` (Solid, `@solidjs/router` y Vite) se compila a `dist/web/`: la página y sus bundles
con hash, que el servidor busca antes que `public/`. Su router (`web/App.tsx`) es dueño de la URL: `/equipo` y
`/tienda` redirigen a `/coleccion` y `/perfil` con su query y su hash, y cualquier ruta desconocida, al inicio. El
shell (`web/shell/Shell.tsx`) dibuja la cabecera, el sonido, la radio, los toasts y los tooltips alrededor de
`<main id="app">`, donde dibuja la ruta, y sigue los links `data-link` por el router: un click con modificador, de otro
origen, con `target="_blank"` o `download` queda para el navegador, y solo un link sube la página al inicio, nunca
Atrás ni Adelante. Solid también es dueño de la sesión y de los manifests de sprites. Las rutas viven en
`web/pages/`: `/`, en `web/pages/home/`, `/pokedex`, en `web/pages/pokedex/`, `/stats` y
el perfil público `/entrenador/:id`, en `web/pages/stats/`, `/perfil` (tu cuenta, el tema de colores y la tienda), en
`web/pages/profile/`, `/reciclaje`, en `web/pages/recycling/`, `/coleccion` (tu equipo, tu colección y el editor de
cada Pokémon, que abre en un panel lateral con `?p=`), en `web/pages/collection/`, `/t/:id` (la sala del torneo, las llaves en vivo con su sorteo y el chat),
en `web/pages/room/tournament/`, `/b/:id` (la sala de la pelea: sala abierta, sala llena, cuenta regresiva, preparación con
los dados y la pelea misma), en `web/pages/room/battle/` (con `lobby/`, `prep/` y `combat/`), `/cola/:id` (la espera de la solocola,
con el botón para jugar contra la IA desde el primer segundo, y la sala 2 vs 2 con sus cuatro asientos, las IAs y la invitación), en `web/pages/queue/`, `/torre` (el laboratorio, los resultados de cada piso, los
caminos, los premios, los reclutas y la próxima pelea), en `web/pages/tower/` (el equipo y sus premios, en `team/`), y `/ayuda` (las preguntas frecuentes: instalar PokeTokenBar, subir el save, el modo hacker por Terminal, la cuenta y el celular), en `web/pages/help/`. Lo que comparten varias rutas vive en
la raíz de `web/`, una carpeta por tema: `api/` (el cliente HTTP y las vistas que devuelve el servidor), `state/`
(señales, almacenamiento, toasts, sonido y manifests de sprites), `theme/` (el tema de colores y el modo retro), `lib/` (textos, esperas y los tamaños, modos y niveles de la pelea), `ui/` (íconos, pantalla de carga,
buscador, globo de diálogo y portapapeles), `auth/` (la sesión, entrar, la cuenta y subir la partida), `trainer/` (avatar, nombre de skin y
récord), `mon/` (sprite, tipos, género y habilidad), `details/` (naturaleza, stats y movimientos) y `roster/` (la
tarjeta y la fila del equipo). Una ruta también le presta piezas suyas a otra, como `SignedIn` y los logros (`achievements.ts`) de `home/` o
`PrepInfoCard` de la pelea. `/auth/github/callback`, en
`web/pages/auth/`, es adonde vuelve GitHub: revisa el `state` que guardó la pestaña (`web/auth/github.ts`, con PKCE)
y entra o vincula la cuenta, salvo que el `state` empiece con `poketokenbar.`: ese inicio lo empezó PokeTokenBar, y
la página le devuelve la misma query por `tokenclash-poketokenbar://github` sin tocar lo que guardó la pestaña. La Torre guarda la subida en
`tower-store.ts`, que la vuelve a dibujar entera después de cada respuesta, como antes, y abre sus diálogos desde ahí
para que se cierren al salir; el mapa de cada piso lo dibuja `tower-map.js` dentro de `tower-map.ts`, que lo reusa
mientras no cambia el piso, y los letreros de cada camino entran al mapa con un `Portal`. El ranking de la Torre es el
mismo componente en `/torre` y en `/stats` (`web/pages/stats/TowerStats.tsx`). La pelea separa lo que Solid dibuja
(marcadores, equipos, controles, resultado, diálogos y la barra de sala) de lo que corre sin componentes de Solid y dibuja a mano con `element` (`web/pages/room/battle/combat/engine/`): el controlador de la arena (`arena.ts`)
mueve los sprites, los entrenadores y los efectos de `fx.js` dentro de `.battle-field`, y `combat.ts` reproduce los
eventos de cada turno en orden y con sus tiempos (`combat-events.ts`, con los textos en `narration.ts`), y al salir
corta la cola, los sonidos y los timers. La barra de sala se dibuja con un `Portal` en el hueco que el shell deja
entre la cabecera y `<main>` (`web/shell/RoomBarSlot.tsx`). Al salir de una sala, el shell mantiene el asiento:
`web/pages/room/mine/my-rooms.ts` pide a `GET /api/me/rooms` las salas donde el jugador sigue sentado, deja un WebSocket
abierto por cada una y `MyRooms.tsx`, al lado, las muestra con su estado y un botón para volver. Las piezas de sala (chat flotante, asientos, botón de
listo, espectadores, confeti, el WebSocket con reconexión de `live-socket.ts` y el del torneo) viven en
`web/pages/room/`, junto a las dos salas que las usan. Cuando una pelea de torneo termina, `follow.ts` espera el resultado, avisa con
`setCameFromMatch` (`web/pages/room/tournament-handoff.ts`) y las llaves marcan el resultado antes de seguir a la próxima
pelea. Una ruta de Solid que pide sesión, como `/torre`, se envuelve en `SignedIn` (`web/pages/home/`), que muestra la
portada mientras no hay sesión; `/coleccion` manda al inicio, como antes. El aviso de cambios sin guardar del editor
vive en la página (`useBeforeLeave` y `beforeunload`), y un link que el editor frena no deja pendiente la subida al
inicio. `web/` no empaqueta los módulos de
`shared/` ni de `public/`: los carga desde la URL versionada que sirve el servidor (`web/served.ts`), así el navegador
tiene una sola copia de cada uno, también en el Vite de desarrollo (`vite.config.ts`).

La solocola y la sala 2 vs 2 viven en `arena` y en memoria, como la presencia y las peleas. `Party`
(`src/arena/domain/party.ts`) es una cola de un jugador o una sala de cuatro asientos con su líder, que sienta o saca
IAs y jugadores; una sala pública con asientos libres sale en Salas abiertas (`LobbyService`). `pairUp` (`queue.ts`)
junta a los dos de la solocola que llevan más rato buscando en el mismo modo. `QueueService`
(`src/arena/application/queue.service.ts`) guarda los sockets de cada miembro, arma la pelea con `DuelService` cuando la sala se llena y
espera al miembro que se desconecta antes de cerrar la sala o liberar su asiento. La revancha de un 2 vs 2 nombra la
pelea que terminó: el primero que la pide arma la sala con las mismas IAs, y los demás vuelven al lado en que
pelearon. En 2 vs 2, cada uno manda solo a su Pokémon: `LiveBattleService` le pasa a la IA (`partners.ts`) el asiento
de quien no vuelve a tiempo y cuenta la rendición de un lado como un voto que el compañero confirma.

### ¿Por qué no se ve como la guía de Nest?

La guía de Nest arma una carpeta por feature con su `dto/`, `entities/`, controller, service y module. Acá el primer
nivel es igual, una carpeta por dominio con su `*.module.ts`, pero adentro hay capas:

| Guía por feature | Acá | Por qué |
| --- | --- | --- |
| `users.service.ts` hace reglas y acceso a datos | `domain/` (reglas) + `application/` (casos de uso) | las reglas se testean sin Nest ni base de datos |
| `entities/user.entity.ts` es el objeto y la tabla a la vez | `domain/trainer.ts` + `infrastructure/trainer.schema.ts` + un mapper | el dominio no depende de cómo se guarda |
| `dto/` junto al controller | `interface/dto/` | igual, dentro de la capa que habla HTTP |

Para un CRUD basta la estructura por feature. Las capas valen la pena cuando hay reglas de verdad (un torneo, una
pelea, un equipo que no repite especie) y para mostrar la regla de dependencia, que es el objetivo de esta demo:

```
src/trainers/
  domain/           reglas en TypeScript puro: trainer.ts, save-file.ts y el puerto trainer.repository.ts
  application/      casos de uso: trainers.service.ts, accounts.service.ts, shop.service.ts
  infrastructure/   el adaptador: trainer.schema.ts (Drizzle), trainer.mapper.ts, drizzle-trainer.repository.ts
  interface/        HTTP: dto/, trainers.controller.ts, session.guard.ts, trainer.presenter.ts
  trainers.module.ts
```

`domain/` no importa ninguna otra capa, ni Nest, ni Drizzle. El puerto es una clase abstracta que sirve de token de
inyección, y el módulo exporta sus servicios, nunca su repositorio: otro dominio que quiere cambiar algo de
`trainers` se lo pide a `TrainersService`.

### Recorrido de una petición

`POST /api/challenges/:id/accept`, entrar a la sala de otro:

```
SecurityHeadersMiddleware, ApiProtectionMiddleware   cabeceras, origen y límite por IP   (platform/http)
SessionGuard (@Authenticated)                        Bearer token → Trainer, o 401       (trainers/interface)
ChallengesController.accept                          lee la URL, llama al caso de uso    (arena/interface)
ChallengesService.accept                             orquesta                            (arena/application)
  joinableRoom(challenge, …)                         ¿se puede entrar? regla pura        (arena/domain/lobby.ts)
    Challenge.joinBlocker(trainerId)                   las reglas de la sala misma       (arena/domain)
  DuelService.join → Challenge.join(...)             cambia el agregado                  (arena/domain)
    ChallengeRepository.save(challenge)                lo guarda                         (arena/infrastructure)
ArenaViews.challenge                                 lo que ve el cliente                (arena/application)
```

Si una regla dice que no, el dominio lanza un `DomainError` con un tipo (`conflict`, `not-found`…), nunca un código
HTTP, y `DomainErrorFilter` (`platform/http`) lo traduce a 409, 404… Un DTO (un esquema de Zod en `interface/dto/`)
revisa la forma de la petición antes del controller, con `@Body({ schema: NewChallengeDto })`. Lo que depende del
estado, como si al torneo le queda lugar, lo revisa el dominio.

### Cómo agregar algo

Ejemplo: "un entrenador puede ponerle un título a su perfil".

1. **Dominio:** `title` en `TrainerState` y `Trainer.setTitle()` con sus reglas, probado en `trainer.spec.ts`.
2. **Persistencia:** la columna en `trainer.schema.ts`, el campo en `trainer.mapper.ts` y `npm run db:generate`.
3. **Caso de uso:** `TrainersService.updateProfile()` llama a `setTitle()` y guarda.
4. **Entrada:** `title` en `UpdateProfileDto` (y en `trainer-dtos.spec.ts`), y en `trainerSummary` para que el
   frontend lo vea.

Si la arena quiere mostrar el título, lo pide con `TrainersService.byId()`. Nunca lee la tabla `trainers`.

## Tu primer PR

Necesitas una cuenta de GitHub, [Git](https://git-scm.com/downloads) y Node 22.13 o más nuevo.

1. **Haz fork.** En https://github.com/baseba/token-clash aprieta **Fork** y después **Create fork**.
2. **Clona tu fork:**

   ```sh
   git clone https://github.com/<tu-usuario>/token-clash.git
   cd token-clash
   git remote add upstream https://github.com/baseba/token-clash.git
   ```

   `origin` es tu fork, donde subes tus cambios; `upstream` es el repo original, de donde traes lo nuevo.
3. **Crea una rama.** No trabajes directo en `main`: `git switch -c arregla-bug-de-la-tienda`.
4. **Haz el cambio y pruébalo** con `npm install`, `npm run dev` y `npm test` (ver [Desarrollo](#desarrollo)).
   `npm test` tiene que pasar.
5. **Commitea y sube la rama:**

   ```sh
   git status
   git add -A
   git commit -m "fix(shop): el botón de comprar se desactiva sin tokens"
   git push -u origin arregla-bug-de-la-tienda
   ```

   Revisa en `git status` que vayan solo los archivos que cambiaste.
6. **Abre el PR.** En tu fork aparece **Compare & pull request** (si no, **Pull requests** → **New pull request**).
   Revisa que diga `base repository: baseba/token-clash` y `base: main`. Ponle un título como `fix(shop): …` y cuenta
   qué arregla y por qué.
7. **Responde la revisión** con más commits en la misma rama y `git push`: el PR se actualiza solo.

`main` solo acepta PRs con el CI en verde, y al mergear se despliega solo a https://clash.mirrordev.xyz. Si `main`
avanzó mientras trabajabas, commitea lo tuyo y ponte al día con `git fetch upstream` y `git rebase upstream/main`.
Si Git se detiene por un conflicto, arregla los archivos que nombra, haz `git add` de cada uno y sigue con
`git rebase --continue` (`git rebase --abort` te deja como estabas). Después corre `npm test` de nuevo. Si ya habías
subido la rama, súbela con `git push --force-with-lease`.

¿Solo quieres reportar un bug o proponer una idea? Abre un [issue](https://github.com/baseba/token-clash/issues/new).

## Deploy

La app corre en Podman, en un contenedor sin puertos publicados, solo lectura, sin capabilities y en una red interna
sin salida. Solo `cloudflared` (en esa red y en una con salida) la alcanza. Skynet le pregunta a Jev por
`token-clash-jev`, un proxy en las mismas dos redes que reenvía `POST /v1/systemone` a TypeSafe y le agrega la
clave: la app no tiene salida ni la clave. "Entrar con GitHub" pasa por el mismo proxy: `POST /github/identify`
canjea el código con el client secret, que solo tiene el proxy, y le devuelve a la app el id y el login de GitHub.
Los datos viven en `DATA_DIR/token-clash.db` (SQLite) y nada se borra.
Las peleas en curso viven en memoria: reiniciar las corta.

Una sola vez: el túnel (`cloudflared tunnel create token-clash`,
`cloudflared tunnel route dns token-clash clash.mirrordev.xyz` y su token en el secret
`cloudflared-token-clash-token` de Podman) y la clave de Jev
(`podman secret create token-clash-jev-key archivo-con-la-clave`). Sin el proxy, Skynet juega como Muy difícil.
Para "Entrar con GitHub": una OAuth App en GitHub con el callback `https://clash.mirrordev.xyz/auth/github/callback`,
su Client ID en `GITHUB_CLIENT_ID` de los dos `.container` y su client secret en Podman
(`podman secret create token-clash-github-secret archivo-con-el-secret`). Sin el secret, `token-clash-jev` no
arranca; sin `GITHUB_CLIENT_ID`, la app no muestra el botón.

**Automático.** `token-clash-deploy.timer` corre `deploy/deploy.sh` cada 2 minutos: cuando `origin/main` tiene un
commit con el CI en verde y no hay peleas en curso, construye la imagen y reinicia, y si no queda sana vuelve a la
anterior. Un merge que sube la versión de `public/poketokenbar/version.json` se despliega recién cuando el job
`poketokenbar` publicó su release (unos 10 minutos): antes, el aviso de actualización mandaría a bajar una app que
todavía no existe. Si ese job falla, el deploy no sale hasta que lo arregles. Un cambio en `deploy/*.container`, `*.network`, `*.service`, `*.timer` o `deploy.sh` no se despliega solo:
queda en el log (`journalctl --user -u token-clash-deploy -n 50`) hasta que alguien lo instale a mano. Para instalar
o actualizar el deploy automático:

```sh
cd ~/code/token-clash
install -m 755 deploy/deploy.sh ~/.local/bin/token-clash-deploy
cp deploy/token-clash-deploy.{service,timer} ~/.config/systemd/user/
systemctl --user daemon-reload
systemctl --user enable --now token-clash-deploy.timer
```

**A mano**, para cambios del host o con el automático apagado, cuando nadie esté peleando:

```sh
cd ~/code/token-clash
git pull --ff-only
cp deploy/*.container deploy/*.network ~/.config/containers/systemd/   # si cambiaron
systemctl --user daemon-reload
podman tag token-clash token-clash:previous
podman build --format docker -t token-clash -f deploy/Containerfile .
systemctl --user restart token-clash
systemctl --user restart token-clash-jev   # usa la misma imagen
```

Volver a la versión anterior: `podman tag token-clash:previous token-clash:latest && systemctl --user restart token-clash`.

## Créditos

Proyecto personal sin fines comerciales, que no se publica para el público: existe solo para jugar entre
compañeros de pega (ver la nota del inicio). Pokémon y sus nombres son de Nintendo, Creatures Inc. y GAME FREAK inc.
Los datos y recursos de terceros son de sus autores, con sus licencias; aquí solo se usan para ese fin.

- Datos y sprites: [PokeAPI](https://pokeapi.co/) (especies, stats, tipos, habilidades y movimientos que aprende
  cada una, en `src/catalog/data/`; lo que no describe en español lo escribimos en
  `scripts/spanish-descriptions.json`); gritos: [PokeAPI/cries](https://github.com/PokeAPI/cries).
- Sprites animados de 6ª a 9ª generación y de las formas regionales posteriores a Negro/Blanco (Alola, Galar, Hisui,
  Paldea), y de los que tienen mal el shiny en Negro/Blanco, como Arceus: el pack del [Animated Pokemon System](https://eeveeexpo.com/resources/1544/)
  de Lucidious89 (basado en el Generation 8 Pack de Golisopod User y en EBDX de Luka S.J.), que tomamos de la copia de
  [rh-hideout-chinese/pokemon-engine](https://github.com/rh-hideout-chinese/pokemon-engine) fijada a un commit. Los
  sprites son de los colaboradores de los Smogon X/Y, Sun/Moon, Sword/Shield y Scarlet/Violet Sprite Projects, de los
  autores del plugin "Sprites Animados" (Tenshi of War, DPertierra, Skyflyer y los demás que lista el pack) y de
  Lucidious89, Regis, Rod, Kayzering y LcorpOfficial.
  `npm run sprites` los ubica (`public/upstream/essentials.json`) y `npm install` los baja y convierte en PNG
  animados en `public/animated/`; no se versionan. `npm run dev` los vuelve a generar si la lista cambió.
- Movimientos y su texto: [Pokémon Showdown](https://github.com/smogon/pokemon-showdown) (MIT), de donde salen los
  datos de combate de cada movimiento.
- Música: las pistas de [PokeRogue](https://github.com/pagefaultgames/pokerogue-assets) (las
  composiciones de la comunidad, como `cave`, `tall_grass`, `snowy_forest`, `lake`, `sea` o `plains`, son de Bird_Obsession,
  Lmz, Andr06 y Firel con CC BY-NC-SA 4.0; el resto lo marcan como material de Nintendo). El navegador las carga de jsDelivr.
- Sprites de entrenadores: [PokeRogue](https://github.com/pagefaultgames/pokerogue-assets) (material de Nintendo,
  Creatures y GAME FREAK; `bug_type_superfan` es de Chani von Karpa y `aliana`, `celosia` y `mable` de Red, con
  CC BY-NC-SA 4.0). Se descargan al instalar y no se versionan.
- La Torre: íconos de objetos de [PokeRogue](https://github.com/pagefaultgames/pokerogue-assets) (CC BY-NC-SA 4.0
  salvo lo que marcan como material de Nintendo) y de [PokeAPI/sprites](https://github.com/PokeAPI/sprites) (los
  objetos equipados), que el navegador carga de jsDelivr; sprites de mapa de los entrenadores de
  [Pokabbie/pokeemerald-rogue](https://github.com/Pokabbie/pokeemerald-rogue) y de los decompilados
  [pret/pokeemerald](https://github.com/pret/pokeemerald), [pret/pokefirered](https://github.com/pret/pokefirered) y
  [pret/pokeplatinum](https://github.com/pret/pokeplatinum) (material de Nintendo, Creatures y GAME FREAK). Se
  descargan al instalar, fijados a un commit, y no se versionan.
- Animaciones de batalla, sus sonidos, la Poké Ball y los efectos de sonido: [PokeRogue](https://github.com/pagefaultgames/pokerogue-assets), de
  Pagefault Games y sus colaboradores. Las animaciones y los sonidos `PRSFX-` son de
  [Pokémon Reborn](https://www.rebornevo.com/); las animaciones `GEN8-` son del Gen 8 Animation Project
  (CC BY-NC-SA 4.0). El navegador carga las hojas y los audios de jsDelivr; no se versionan.
- Fuente de la miniatura de los links: [Nunito](https://github.com/googlefonts/nunito), de The Nunito Project Authors
  (SIL Open Font License 1.1, en `assets/fonts/OFL.txt`).
- Fuentes del modo retro: [Jersey 15](https://github.com/scfried/soft-type-jersey), de The Soft Type Project Authors,
  y [VT323](https://github.com/google/fonts/tree/main/ofl/vt323), de The VT323 Project Authors (SIL Open Font License
  1.1, en `public/fonts/jersey-15-OFL.txt` y `public/fonts/vt323-OFL.txt`).
