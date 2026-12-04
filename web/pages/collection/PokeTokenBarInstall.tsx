import { copy } from '../../ui/clipboard.ts';

const installCommand = (origin: string): string => `curl -fsSL ${origin}/poketokenbar/install.sh | bash -s ${origin}`;

export function XcodeToolsStep() {
  return (
    <li>
      Ten al día las herramientas de Apple. Si nunca has compilado en tu Mac, instálalas con <code>xcode-select --install</code>; si ya las tienes, instala lo que aparezca de «Command Line Tools» en Ajustes del Sistema → General → Actualización de software. El instalador las revisa antes de partir y te dice si falta algo.
    </li>
  );
}

export function PokeTokenBarInstallRow() {
  const command = installCommand(location.origin);
  return (
    <div class="row">
      <code class="install-command">{command}</code>
      <button class="btn sm" type="button" onClick={() => void copy(command, 'Copiado')}>
        Copiar
      </button>
    </div>
  );
}
