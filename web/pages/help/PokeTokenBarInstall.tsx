import { copy } from '../../ui/clipboard.ts';

const installCommand = (origin: string): string => `curl -fsSL ${origin}/poketokenbar/install.sh | bash -s ${origin}`;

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
