import { For, Show } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { me } from '../../auth/session.ts';
import { HackerGuide } from './HackerGuide.tsx';
import { HELP_LINKS, HELP_SECTIONS } from '../../lib/help.ts';
import { PokeTokenBarInstallRow, XcodeToolsStep } from './PokeTokenBarInstall.tsx';

const TITLE = 'Ayuda · Token Clash';
const GEN9_GRADUATES = 'Primeape, Girafarig, Dunsparce, Ursaring, Stantler y Bisharp';

type TopicKey = keyof typeof HELP_SECTIONS;

const QUESTIONS: Record<TopicKey, string> = {
  play: '¿Cómo se juega?',
  pokeTokenBar: '¿Cómo instalo PokeTokenBar de Token Clash?',
  save: '¿Cómo subo o actualizo mi save?',
  hacker: '¿Cómo subo el save desde la Terminal?',
  account: '¿Cómo entro desde otro dispositivo?',
  phone: '¿Puedo jugar desde el celular?',
};

const TOPIC_KEYS = Object.keys(QUESTIONS) as TopicKey[];

function Topic(props: { topic: TopicKey; children: JSX.Element }) {
  return (
    <section class="card help-topic" id={HELP_SECTIONS[props.topic]}>
      <h2>{QUESTIONS[props.topic]}</h2>
      {props.children}
    </section>
  );
}

function PlayTopic() {
  return (
    <Topic topic="play">
      <p>PokeTokenBar vive en la barra de menú de tu Mac: cada token que gastas en Claude Code, Codex y otras herramientas de IA incuba un huevo y hace crecer a su Pokémon. En Token Clash peleas con los Pokémon que criaste.</p>
      <ol class="steps">
        <li>Crea tu cuenta con tu nombre de entrenador, una contraseña y el save de PokeTokenBar.</li>
        <li>En Colección arma tu equipo de 6 y elige los movimientos y la habilidad de cada uno.</li>
        <li>En Inicio elige una batalla: contra otro jugador con un link, en la cola, en un torneo, contra la IA o subiendo la Torre.</li>
      </ol>
      <p class="muted small">Todos pelean a nivel 100, sin importar el nivel del save: gana la estrategia, no quién quemó más tokens.</p>
    </Topic>
  );
}

function PokeTokenBarTopic() {
  return (
    <Topic topic="pokeTokenBar">
      <p>El PokeTokenBar oficial solo cría hasta Teselia (#649). El de Token Clash cría las nueve generaciones, de Kanto a Paldea, animadas como aquí, y sube tu save solo. Sirve para partir de cero o para pasarte desde el oficial: tu save sigue siendo el mismo.</p>
      <ol class="steps">
        <XcodeToolsStep />
        <li>
          Si instalaste PokeTokenBar con Homebrew, corre <code>brew uninstall --cask poke-token-bar</code>. Tu Pokédex no se borra, y así <code>brew upgrade</code> no te devuelve la oficial.
        </li>
        <li>Pega esto en la Terminal. Baja PokeTokenBar, le aplica el parche de Token Clash, lo compila y lo deja en Aplicaciones en unos minutos:</li>
      </ol>
      <PokeTokenBarInstallRow />
      <p>
        Después, en PokeTokenBar → Ajustes → Token Clash, inicia sesión con tu nombre de entrenador y tu contraseña, o con GitHub si lo vinculaste en tu perfil: tu save se sube solo cada vez que cambia. Si partes de cero, tu primer huevo eclosiona a los 5 M de tokens; cuando tengas tus primeros Pokémon, crea tu cuenta aquí.
      </p>
      <p>Cuando Token Clash publica una versión nueva, la app te avisa y se actualiza con un clic.</p>
      <p class="muted small">{`Tu Pokédex, tus objetos y tus ajustes se quedan donde están, y si ya tenías el save automático por Terminal, la app encuentra tu sesión y la usa sola. Los graduados que ahora tienen una evolución nueva (${GEN9_GRADUATES}) pasan a su forma final al abrir el save, con el mismo perfil y la misma rareza. Las ramas nuevas, como Kleavor o Sylveon, salen criándolas con esta versión: Token Clash usa la forma que trae tu save.`}</p>
    </Topic>
  );
}

function SaveTopic() {
  return (
    <Topic topic="save">
      <p>Hay tres formas, de la más cómoda a la más manual:</p>
      <ol class="steps">
        <li>
          <b>Sola, desde la app.</b> Con <a href={HELP_LINKS.pokeTokenBar} data-link="">el PokeTokenBar de Token Clash</a> inicias sesión una vez en Ajustes → Token Clash y el save se sube cada vez que cambia.
        </li>
        <li>
          <b>Con el archivo.</b> En PokeTokenBar: Ajustes → Backup & Transfer → Exportar. Después, en Colección → Actualizar save, sube ese archivo.
        </li>
        <li>
          <b>Desde la Terminal.</b> Si usas el PokeTokenBar oficial y no quieres exportar a mano, <a href={HELP_LINKS.hacker} data-link="">el modo hacker</a> lo sube solo.
        </li>
      </ol>
      <p class="muted small">El save se sube desde el Mac, donde PokeTokenBar lo guarda.</p>
    </Topic>
  );
}

function HackerTopic() {
  return (
    <Topic topic="hacker">
      <Show
        when={me()?.hasPassword === false}
        fallback={<p class="muted small">Entra con tu nombre de entrenador y tu contraseña de Token Clash.</p>}
      >
        <p class="muted small">
          {'Entra con tu nombre de entrenador y tu contraseña, y tu cuenta todavía no tiene una: '}
          <a href="/perfil#cuenta" data-link="">
            agrégala en tu perfil
          </a>
          {' antes de seguir.'}
        </p>
      </Show>
      <HackerGuide />
    </Topic>
  );
}

function AccountTopic() {
  return (
    <Topic topic="account">
      <p>
        Con una contraseña entras con tu nombre de entrenador y el mismo save desde cualquier navegador. Agrégala en{' '}
        <a href="/perfil#cuenta" data-link="">
          Perfil → Cuenta
        </a>
        , donde también puedes vincular GitHub para entrar con un clic.
      </p>
      <p class="muted small">Si creaste la cuenta sin contraseña, solo vive en este navegador: si borras sus datos, la pierdes.</p>
    </Topic>
  );
}

function PhoneTopic() {
  return (
    <Topic topic="phone">
      <p>Sí. Entra con tu nombre y contraseña y juega con el save que ya subiste; para subir uno nuevo, usa el Mac.</p>
      <p>Para abrir Token Clash desde la pantalla de inicio, a pantalla completa:</p>
      <ul class="steps">
        <li>
          En iPhone o iPad, en Safari toca <b>Compartir</b> y luego <b>Agregar a inicio</b>.
        </li>
        <li>
          En Android, abre el menú <b>⋮</b> del navegador y elige <b>Instalar app</b> o <b>Agregar a la pantalla principal</b>.
        </li>
      </ul>
    </Topic>
  );
}

export function HelpPage(): JSX.Element {
  document.title = TITLE;
  return (
    <div class="help">
      <section>
        <h1>Ayuda</h1>
        <nav class="help-index" aria-label="Preguntas">
          <ul>
            <For each={TOPIC_KEYS}>
              {(topic) => (
                <li>
                  <a href={HELP_LINKS[topic]} data-link="">
                    {QUESTIONS[topic]}
                  </a>
                </li>
              )}
            </For>
          </ul>
        </nav>
      </section>
      <PlayTopic />
      <PokeTokenBarTopic />
      <SaveTopic />
      <HackerTopic />
      <AccountTopic />
      <PhoneTopic />
    </div>
  );
}
