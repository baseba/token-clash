import { PokeTokenBarInstallRow, XcodeToolsStep } from '../../components/PokeTokenBarInstall.tsx';

const GEN9_GRADUATES = 'Primeape, Girafarig, Dunsparce, Ursaring, Stantler y Bisharp';

export function PokeTokenBarGen9Card() {
  return (
    <div class="card">
      <h2>PokeTokenBar hasta la 9.ª generación</h2>
      <p>El PokeTokenBar oficial solo cría hasta Teselia (#649). Token Clash trae un parche que suma Kalos, Alola, Galar y Paldea: sus Pokémon eclosionan, evolucionan y se ven animados como aquí. Tu save sigue siendo el mismo.</p>
      <ol class="steps">
        <XcodeToolsStep />
        <li>
          Si instalaste PokeTokenBar con Homebrew, corre <code>brew uninstall --cask poke-token-bar</code>. Tu Pokédex no se borra, y así <code>brew upgrade</code> no te devuelve la oficial.
        </li>
        <li>Pega esto en la Terminal. Baja PokeTokenBar 2.5.7, le aplica el parche, lo compila y lo deja en Aplicaciones en unos minutos:</li>
      </ol>
      <PokeTokenBarInstallRow />
      <p>Después, en PokeTokenBar → Ajustes → Token Clash, inicia sesión con tu nombre de entrenador y tu contraseña, o con GitHub si lo vinculaste en tu perfil: tu save se sube solo cada vez que cambia, sin comandos.</p>
      <p class="muted small">{`Tu Pokédex, tus objetos y tus ajustes se quedan donde están, y si ya tenías el save automático por Terminal, la app encuentra tu sesión y la usa sola. Los graduados que ahora tienen una evolución nueva (${GEN9_GRADUATES}) pasan a su forma final al abrir el save, con el mismo perfil y la misma rareza. Las ramas nuevas, como Kleavor o Sylveon, salen criándolas con esta versión: Token Clash usa la forma que trae tu save.`}</p>
    </div>
  );
}
