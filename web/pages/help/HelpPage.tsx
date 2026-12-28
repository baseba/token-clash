import { createMemo, createSignal, For, Show } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { me } from '../../auth/session.ts';
import { HELP_LINKS, HELP_SECTIONS } from '../../lib/help.ts';
import { SearchField } from '../../ui/SearchField.tsx';
import { searchable } from '../stats/stats.ts';
import { HackerGuide } from './HackerGuide.tsx';
import { PokeTokenBarInstallRow } from './PokeTokenBarInstall.tsx';

const TITLE = 'Ayuda · Token Clash';
const GEN9_GRADUATES = 'Primeape, Girafarig, Dunsparce, Ursaring, Stantler y Bisharp';

type TopicKey = keyof typeof HELP_SECTIONS;

const QUESTIONS: Record<TopicKey, string> = {
  play: '¿Qué es Token Clash y cómo empiezo?',
  phone: '¿Puedo jugar desde el celular?',
  duel: '¿Cómo juego contra otra persona?',
  doubles: '¿Cómo funcionan los dobles?',
  duo: '¿Cómo armo una sala 2 vs 2?',
  tournament: '¿Cómo funcionan los torneos?',
  ai: '¿Cómo juego contra la IA?',
  tower: '¿Qué es la Torre?',
  rules: '¿Cuáles son las reglas de la pelea?',
  timers: '¿Qué pasa si se acaba el tiempo o alguien se va?',
  collection: '¿Cómo armo mi equipo?',
  shop: '¿Cómo gano tokens y qué puedo comprar?',
  unlocks: '¿Cómo desbloqueo entrenadores?',
  ranking: '¿Cómo funciona el ranking?',
  spectators: '¿Cómo miro una pelea o dejo que miren la mía?',
  chat: '¿Cómo funciona el chat?',
  radio: '¿Qué es la radio?',
  save: '¿Cómo subo o actualizo mi save?',
  pokeTokenBar: '¿Cómo instalo PokeTokenBar de Token Clash?',
  appGithub: '¿Puedo entrar en PokeTokenBar con GitHub?',
  hacker: '¿Cómo subo el save desde la Terminal?',
  account: '¿Cómo entro desde otro dispositivo?',
  github: '¿Cómo vinculo GitHub?',
  sessions: '¿Cómo cierro sesión?',
};

const GROUPS: { title: string; topics: TopicKey[] }[] = [
  { title: 'Primeros pasos', topics: ['play', 'phone'] },
  { title: 'Formas de jugar', topics: ['duel', 'doubles', 'duo', 'tournament', 'ai', 'tower'] },
  { title: 'Durante la pelea', topics: ['rules', 'timers'] },
  { title: 'Colección, tienda y ranking', topics: ['collection', 'shop', 'unlocks', 'ranking'] },
  { title: 'Mirar y conversar', topics: ['spectators', 'chat', 'radio'] },
  { title: 'Tu save y PokeTokenBar', topics: ['save', 'pokeTokenBar', 'appGithub', 'hacker'] },
  { title: 'Tu cuenta', topics: ['account', 'github', 'sessions'] },
];

function ProfileAccountLink() {
  return (
    <a href="/perfil#cuenta" data-link="">
      Perfil → Cuenta
    </a>
  );
}

const TOPIC_BODIES: Record<TopicKey, () => JSX.Element> = {
  play: () => (
    <>
      <p>PokeTokenBar vive en la barra de menú de tu Mac: cada token que gastas en Claude Code, Codex y otras herramientas de IA incuba un huevo y hace crecer a su Pokémon. En Token Clash peleas con los Pokémon que criaste.</p>
      <ol class="steps">
        <li>Crea tu cuenta con tu nombre de entrenador, una contraseña y el save de PokeTokenBar.</li>
        <li>En Colección arma tu equipo de 6 y elige los movimientos y la habilidad de cada uno.</li>
        <li>En Inicio → Nueva batalla elige contra quién: otra persona, la IA, un torneo o la Torre.</li>
      </ol>
      <p class="muted small">Todos pelean a nivel 100, sin importar el nivel del save: gana la estrategia, no quién quemó más tokens.</p>
    </>
  ),
  phone: () => (
    <>
      <p>Sí. Entra con tu nombre y contraseña, o con GitHub, y juega con el save que ya subiste. Para subir uno nuevo, usa el Mac.</p>
      <p>Para abrir Token Clash desde la pantalla de inicio, a pantalla completa:</p>
      <ul class="steps">
        <li>
          En iPhone o iPad, en Safari toca <b>Compartir</b> y luego <b>Agregar a inicio</b>.
        </li>
        <li>
          En Android, abre el menú <b>⋮</b> del navegador y elige <b>Instalar app</b> o <b>Agregar a la pantalla principal</b>.
        </li>
      </ul>
    </>
  ),
  duel: () => (
    <>
      <p>
        En Inicio → Nueva batalla elige <b>Contra otro jugador</b> e <b>Individual</b>.
      </p>
      <ul class="steps">
        <li>
          <b>Pública:</b> entras a una sala abierta del mismo modo, o abres una que aparece en <b>Salas abiertas</b> para todos.
        </li>
        <li>
          <b>Privada:</b> solo entra quien tenga el link. Cópialo y compártelo.
        </li>
      </ul>
      <p>Cuando llega el rival, los dos aprietan «¡Estoy listo!» y parte la cuenta regresiva.</p>
      <p class="muted small">Puedes salir de la sala a mirar otra página: queda arriba, con un botón para volver, y los turnos siguen corriendo. Si alguien cierra la pestaña antes de empezar, la sala lo espera 30 segundos: si era quien la abrió, se cierra; si era el rival, vuelve a quedar abierta. Una sala sin rival se cierra sola a los 20 minutos.</p>
    </>
  ),
  doubles: () => (
    <>
      <p>En dobles pelean dos Pokémon por lado al mismo tiempo: de los 6 de tu equipo eliges 4, y cada turno dura 90 segundos.</p>
      <ul class="steps">
        <li>
          <b>Contra otra persona:</b> elige <b>Contra otro jugador</b> y <b>Dobles</b>. Entras a la solocola, que te junta con quien lleve más rato esperando en el mismo modo. Puedes recorrer Token Clash mientras buscas: cuando aparezca un rival, te llevamos a la pelea. Si cierras la pestaña, dejas de buscar.
        </li>
        <li>
          <b>Contra la IA:</b> elige <b>La IA</b> y <b>Dobles</b>. También puedes hacerlo mientras esperas en la solocola.
        </li>
      </ul>
      <p class="muted small">Algunos movimientos solo sirven en dobles: en Colección los verás marcados.</p>
    </>
  ),
  duo: () => (
    <>
      <p>
        Elige <b>Contra otro jugador</b> y <b>2 vs 2</b>. La sala tiene cuatro asientos, dos por lado. Cada jugador elige 3 Pokémon y maneja a uno de los dos que su lado tiene en el campo.
      </p>
      <ul class="steps">
        <li>La sala no busca gente sola: comparte el link, o espera a que alguien llegue desde Salas abiertas.</li>
        <li>Quien la abre puede sentar IAs en los asientos vacíos o sacar a alguien.</li>
        <li>La pelea parte sola cuando los cuatro asientos están ocupados y las personas están conectadas.</li>
      </ul>
      <p class="muted small">Si tu compañero se desconecta por 30 segundos, la IA juega su parte hasta que vuelva. Para rendirse, tienen que estar de acuerdo los dos.</p>
    </>
  ),
  tournament: () => (
    <>
      <p>
        Elige <b>Torneo</b>: de 4, 8 o 16 jugadores, individual o 2 vs 2. En 2 vs 2 las parejas se sortean al empezar.
      </p>
      <ul class="steps">
        <li>
          <b>Público:</b> te suma a un torneo abierto con la misma configuración, o abre uno nuevo. <b>Privado:</b> solo entra quien tenga el link.
        </li>
        <li>Quien lo crea puede rellenar los asientos con IAs, sacar jugadores o cerrarlo.</li>
        <li>Empieza cuando todos los asientos están ocupados y todos marcaron que están listos. Las IAs siempre lo están.</li>
        <li>Las llaves se sortean y son de eliminación directa, con 15 segundos entre peleas. Un empate se define al azar.</li>
      </ul>
      <p class="muted small">Si sales de la página del torneo antes de que empiece, pierdes tu asiento a los 30 segundos; si eras quien lo creó, el torneo se cierra. Ya empezado, si no llegas a tu pelea en 45 segundos, el servidor juega por ti con un reloj de 15 segundos por turno.</p>
    </>
  ),
  ai: () => (
    <>
      <p>
        Elige <b>La IA</b>, individual o dobles, y una dificultad: <b>Fácil</b>, <b>Media</b>, <b>Difícil</b>, <b>Muy difícil</b> o <b>Skynet</b>. Skynet es Jev, un modelo de decisiones: aparece cuando está disponible y solo juega individual.
      </p>
      <p>La pelea empieza de inmediato, con Pokémon de la 1.ª a la 9.ª generación.</p>
      <p class="muted small">Ganarle a la IA en las dificultades altas desbloquea entrenadores.</p>
    </>
  ),
  tower: () => (
    <>
      <p>En la Torre subes piso a piso desde el nivel 5. Elige el largo (10, 25 o 50 pisos, o infinita) y al empezar quédate con 3 de 6 Pokémon de tu colección.</p>
      <ul class="steps">
        <li>El nivel máximo sube con cada piso, hasta 100.</li>
        <li>Cada 5 pisos hay un gimnasio, y cada 25 el Alto Mando y el campeón.</li>
        <li>Cada subida trae un rumor que cambia algo de las reglas.</li>
        <li>Después de cada victoria descansas y eliges una recompensa (dos después de un jefe). Puedes volver a sortearlas una vez por parada.</li>
        <li>Un movimiento que ganas como recompensa queda para toda la subida: lo saben todos los que pueden aprenderlo, también los que reclutes después.</li>
      </ul>
      <p class="muted small">Si pierdes, la subida termina; también puedes abandonarla. Tu avance se guarda entre pisos. El puntaje depende del piso al que llegas, tu equipo y la dificultad.</p>
    </>
  ),
  rules: () => (
    <>
      <ul class="steps">
        <li>
          <b>Batalla con tu equipo:</b> peleas con los 6 de tu equipo, con los movimientos que elegiste.
        </li>
        <li>
          <b>Batalla aleatoria:</b> los dados sortean 6 especies de tu colección y, si tienes varias variantes, cuál te toca, siempre en su última evolución, con movimientos y habilidad al azar. En la preparación puedes cambiar uno.
        </li>
      </ul>
      <p>Antes de pelear ves los 6 del rival y eliges los tuyos: 3 en individual, 4 en dobles y 3 cada uno en 2 vs 2. El primero que eliges sale a pelear.</p>
      <p class="muted small">Todos pelean a nivel 100 (menos en la Torre), con 4 movimientos cada uno. Si se llega a 100 turnos, gana quien conserva más vida; con la misma vida, es empate.</p>
    </>
  ),
  timers: () => (
    <ul class="steps">
      <li>
        <b>Preparación:</b> tienes 80 segundos para elegir. Si se acaba, se completa al azar.
      </li>
      <li>
        <b>Turno:</b> 60 segundos, o 90 en dobles y 2 vs 2. Si se acaba, la máquina elige por ti.
      </li>
      <li>
        <b>Si alguien se va:</b> en la cola y en los torneos, quien no está conectado tiene solo 15 segundos por turno y el servidor juega por él.
      </li>
      <li>
        <b>Rendirse:</b> está en la barra de la pelea. En 2 vs 2 tienen que estar de acuerdo los dos.
      </li>
    </ul>
  ),
  collection: () => (
    <>
      <p>En Colección eliges tu equipo de 6, sin repetir especie. El primero es el líder y sale primero a pelear.</p>
      <p>Cada especie aparece una vez y solo en su última evolución; los que aún pueden evolucionar quedan registrados en la Pokédex. Los que recibieron su evolución en una generación posterior, como Onix o Electabuzz, cuentan aparte: si criaste un Steelix, también tienes su Onix. Las regionales, como Raichu de Alola, son Pokémon aparte. Si tienes varias formas, toca «variantes» en su tarjeta para elegir cuál usar. Con ✨ la pasas a shiny y con ♂♀ cambias su género; «Todos en shiny» los cambia todos de una vez. Si te llega el shiny de la forma que estás usando, queda elegido solo. Cada una guarda sus propios movimientos y ajustes.</p>
      <p>Las variantes se desbloquean en PokeTokenBar: solo puedes elegir las que vienen en tu save.</p>
      <p>Toca un Pokémon para editar su habilidad, su naturaleza, sus EVs (hasta 252 por estadística y 510 en total) y hasta 4 movimientos.</p>
      <p class="muted small">Cuando actualizas el save, tus cambios a los Pokémon que ya tenías se conservan. La rareza no cambia nada en la pelea.</p>
    </>
  ),
  shop: () => (
    <>
      <p>La moneda son tus tokens: los que trae tu save, más los que ganas reciclando, menos lo que gastas. Suben cada vez que actualizas el save.</p>
      <ul class="steps">
        <li>
          <b>Perfil → Tienda:</b> Poké Balls, marcos de ventana, marcos de perfil y entrenadores, desde 100 M hasta 5.000 M según la rareza. Los cambios de color cuestan menos.
        </li>
        <li>
          <b>Reciclaje:</b> cambia tus Pokémon repetidos por tokens según su rareza. Un shiny vale el triple. Otra forma, otro color o un macho y una hembra que se ven distintos no son repetidos. Si reciclaste uno que ahora cuenta como variante, vuelve a tu colección al actualizar el save y se descuentan los tokens que te dio.
        </li>
      </ul>
    </>
  ),
  unlocks: () => (
    <>
      <p>Muchos entrenadores se desbloquean jugando: ganándole a la IA en las dificultades altas, ganando peleas con ranking o coronándote en torneos. Cuando desbloqueas uno, te avisamos y lo eliges en tu perfil.</p>
      <p class="muted small">Para comprar la versión de otro color de un entrenador, primero tienes que tener al original.</p>
    </>
  ),
  ranking: () => (
    <>
      <p>Todos parten con 1000 de Elo. Solo cuentan las peleas individuales entre dos personas, fuera de los torneos: los dobles, el 2 vs 2, los torneos, la IA y la Torre no cambian tu Elo.</p>
      <p class="muted small">Apareces en el ranking de Stats después de tu primera pelea con ranking.</p>
    </>
  ),
  spectators: () => (
    <>
      <p>
        En Inicio, <b>Juegos en vivo</b> muestra las peleas que se están jugando ahora. Toca <b>Mirar</b> para entrar como espectador.
      </p>
      <p>
        Tu pelea aparece ahí solo si tú o tu rival tocan <b>Habilitar espectadores</b> en la barra de la pelea. Tócalo de nuevo para sacarla. En un torneo se hace desde su página y vale para todas sus peleas.
      </p>
      <p class="muted small">Ese botón decide si la pelea aparece en Juegos en vivo. Quien tenga el link de la sala puede entrar a mirar igual.</p>
    </>
  ),
  chat: () => (
    <>
      <p>Cada sala y cada torneo tiene su chat, en el botón Chat. Junto a cada nombre se ve si es jugador o espectador.</p>
      <p class="muted small">Necesitas una cuenta para escribir. Los mensajes tienen hasta 200 caracteres.</p>
    </>
  ),
  radio: () => <p>El botón de radio, arriba, pone música en todo el sitio: elige una canción o sintoniza una estación. Apagada, suena la música de cada pantalla.</p>,
  save: () => (
    <>
      <p>Hay tres formas, de la más cómoda a la más manual:</p>
      <ol class="steps">
        <li>
          <b>Sola, desde la app.</b> Con <a href={HELP_LINKS.pokeTokenBar} data-link="">el PokeTokenBar de Token Clash</a> inicias sesión una vez en Ajustes → Token Clash, con tu contraseña o{' '}
          <a href={HELP_LINKS.appGithub} data-link="">
            con GitHub
          </a>
          , y el save se sube cada vez que cambia.
        </li>
        <li>
          <b>Con el archivo.</b> En PokeTokenBar: Ajustes → Backup & Transfer → Exportar. Después, en Colección → Actualizar save, sube ese archivo.
        </li>
        <li>
          <b>Desde la Terminal.</b> Si usas el PokeTokenBar oficial y no quieres exportar a mano, <a href={HELP_LINKS.hacker} data-link="">el modo hacker</a> lo sube solo.
        </li>
      </ol>
      <p class="muted small">El save se sube desde el Mac, donde PokeTokenBar lo guarda.</p>
    </>
  ),
  pokeTokenBar: () => (
    <>
      <p>El PokeTokenBar oficial solo cría hasta Teselia (#649). El de Token Clash cría las nueve generaciones, de Kanto a Paldea, animadas como aquí, y sube tu save solo. Sirve para partir de cero o para pasarte desde el oficial: tu save sigue siendo el mismo.</p>
      <ol class="steps">
        <li>
          Si instalaste PokeTokenBar con Homebrew, corre <code>brew uninstall --cask poke-token-bar</code>. Tu Pokédex no se borra, y así <code>brew upgrade</code> no te devuelve la oficial.
        </li>
        <li>Pega esto en la Terminal. Baja la app que Token Clash ya dejó armada, revisa que llegue intacta y la deja en Aplicaciones en segundos. Solo necesitas macOS 14 Sonoma o más nuevo, sin Xcode ni nada más:</li>
      </ol>
      <PokeTokenBarInstallRow />
      <p>
        Después, en PokeTokenBar → Ajustes → Token Clash, inicia sesión con tu nombre de entrenador y tu contraseña, o con GitHub si lo vinculaste en tu perfil: tu save se sube solo cada vez que cambia. Si partes de cero, tu primer huevo eclosiona a los 5 M de tokens; cuando tengas tus primeros Pokémon, crea tu cuenta aquí.
      </p>
      <p>Cuando Token Clash publica una versión nueva, la app te avisa y se actualiza con un clic.</p>
      <p class="muted small">
        Qué hace en tu Mac, por si te lo pregunta seguridad: baja la app de los releases de github.com/baseba/token-clash, revisa su huella y su firma, la copia en Aplicaciones y guarda la dirección de Token Clash en sus preferencias. No pide tu contraseña del Mac, no toca el Llavero, no crea certificados ni le quita la cuarentena a nada. Tu sesión de Token Clash queda en un archivo que solo tú puedes leer.
      </p>
      <p class="muted small">{`Tu Pokédex, tus objetos y tus ajustes se quedan donde están, y si ya tenías el save automático por Terminal, la app encuentra tu sesión y la usa sola. Los graduados que ahora tienen una evolución nueva (${GEN9_GRADUATES}) pasan a su forma final al abrir el save, con el mismo perfil y la misma rareza. Las ramas nuevas, como Kleavor o Sylveon, salen criándolas con esta versión: Token Clash usa la forma que trae tu save.`}</p>
    </>
  ),
  appGithub: () => (
    <>
      <p>
        Sí, si ya{' '}
        <a href={HELP_LINKS.github} data-link="">
          vinculaste GitHub
        </a>{' '}
        a tu cuenta. En PokeTokenBar → Ajustes → Token Clash, toca <b>Iniciar sesión con GitHub</b> y confirma en el navegador.
      </p>
      <ul class="steps">
        <li>Apenas entras, la app sube tu save.</li>
        <li>Después lo revisa cada minuto y lo vuelve a subir cuando cambia, como mucho cada 5 minutos.</li>
      </ul>
      <p class="muted small">La app guarda solo una sesión, nunca tu contraseña, en un archivo que solo tu usuario del Mac puede leer.</p>
    </>
  ),
  hacker: () => (
    <>
      <Show when={me()?.hasPassword === false} fallback={<p class="muted small">Entra con tu nombre de entrenador y tu contraseña de Token Clash.</p>}>
        <p class="muted small">
          {'Entra con tu nombre de entrenador y tu contraseña, y tu cuenta todavía no tiene una: '}
          <a href="/perfil#cuenta" data-link="">
            agrégala en tu perfil
          </a>
          {' antes de seguir.'}
        </p>
      </Show>
      <HackerGuide />
    </>
  ),
  account: () => (
    <>
      <p>Con una contraseña entras con tu nombre de entrenador y el mismo save desde cualquier navegador. Agrégala en <ProfileAccountLink />: tiene que tener entre 8 y 128 caracteres.</p>
      <p class="muted small">Si creaste la cuenta sin contraseña ni GitHub, solo vive en este navegador: si borras sus datos, la pierdes.</p>
    </>
  ),
  github: () => (
    <>
      <p>
        En <ProfileAccountLink />, toca <b>Vincular GitHub</b>. Desde ese momento puedes elegir <b>Entrar con GitHub</b> al iniciar sesión en otro dispositivo, y también en PokeTokenBar.
      </p>
      <p class="muted small">Entrar con un GitHub que no vinculaste no funciona: primero vincúlalo desde tu perfil.</p>
    </>
  ),
  sessions: () => (
    <>
      <p>
        En <ProfileAccountLink />, toca <b>Cerrar sesión</b>. Se cierra en este dispositivo y se borra la copia del save que guardaba el navegador.
      </p>
      <p class="muted small">Puedes tener hasta 10 sesiones abiertas: al abrir otra, se cierra la más antigua. Para cerrar sesión necesitas una contraseña o GitHub; si no, no podrías volver a entrar.</p>
    </>
  ),
};

const matchesAll = (text: string, words: string[]): boolean => words.every((word) => text.includes(word));

export function HelpPage(): JSX.Element {
  document.title = TITLE;
  const [query, setQuery] = createSignal('');
  const topics = new Map<TopicKey, HTMLElement>();
  const shown = createMemo(() => {
    const words = searchable(query()).split(/\s+/).filter(Boolean);
    const all = GROUPS.flatMap((group) => group.topics);
    return new Set(words.length === 0 ? all : all.filter((topic) => matchesAll(searchable(topics.get(topic)?.textContent ?? QUESTIONS[topic]), words)));
  });
  const anyShown = (keys: TopicKey[]) => keys.some((topic) => shown().has(topic));
  return (
    <div class="help">
      <section class="help-head">
        <h1>Ayuda</h1>
        <SearchField placeholder="Busca: torneo, save, GitHub, espectadores…" aria-label="Buscar en la ayuda" value={query()} onInput={(event) => setQuery(event.currentTarget.value)} />
        <Show when={shown().size === 0}>
          <p class="muted help-empty">No encontramos nada con eso. Prueba con otra palabra.</p>
        </Show>
        <nav class="help-index" aria-label="Preguntas">
          <For each={GROUPS}>
            {(group) => (
              <div class="help-index-group" hidden={!anyShown(group.topics)}>
                <h2>{group.title}</h2>
                <ul>
                  <For each={group.topics}>
                    {(topic) => (
                      <li hidden={!shown().has(topic)}>
                        <a href={HELP_LINKS[topic]} data-link="">
                          {QUESTIONS[topic]}
                        </a>
                      </li>
                    )}
                  </For>
                </ul>
              </div>
            )}
          </For>
        </nav>
      </section>
      <For each={GROUPS}>
        {(group) => (
          <div class="help-group" hidden={!anyShown(group.topics)}>
            <h2>{group.title}</h2>
            <For each={group.topics}>
              {(topic) => (
                <section class="card help-topic" id={HELP_SECTIONS[topic]} hidden={!shown().has(topic)} ref={(element) => topics.set(topic, element)}>
                  <h3>{QUESTIONS[topic]}</h3>
                  {TOPIC_BODIES[topic]()}
                </section>
              )}
            </For>
          </div>
        )}
      </For>
    </div>
  );
}
