import type { JSX } from '@solidjs/web';
import { copy } from '../ui/clipboard.ts';

const SYNC_LABEL = 'com.token-clash.sync';
const SYNC_DIR = '~/Library/Application\\ Support/TokenClash';
export const POKETOKENBAR_ANCHOR = 'poketokenbar';

const shellQuote = (text: string): string => `'${text.replace(/'/g, `'\\''`)}'`;

export function syncRenameCommand(oldName: string, newName: string): string {
  return `security delete-generic-password -s token-clash -a ${shellQuote(oldName)} >/dev/null 2>&1
USUARIO=${shellQuote(newName)}
printf '%s' "$USUARIO" > ${SYNC_DIR}/usuario
security add-generic-password -U -s token-clash -a "$USUARIO" -w`;
}

function syncScript(server: string, httpsOnly: boolean): string {
  return `#!/bin/bash
set -uo pipefail
DIR="$HOME/Library/Application Support/TokenClash"
SAVE="$HOME/Library/Application Support/PokeTokenBar/companion-state.json"
LOG="$HOME/Library/Logs/TokenClash/sync.log"
mkdir -p "$(dirname "$LOG")"
log() { printf '%s %s\\n' "$(date '+%Y-%m-%d %H:%M:%S')" "$1" >> "$LOG"; }
NAME=$(cat "$DIR/usuario")
PASSWORD=$(security find-generic-password -s token-clash -a "$NAME" -w 2>/dev/null) || { log "Falta tu contraseña en el Llavero"; exit 1; }
escape() { printf '%s' "$1" | sed 's/[\\\\"]/\\\\&/g'; }
STATUS=$(printf 'user = "%s:%s"\\n' "$(escape "$NAME")" "$(escape "$PASSWORD")" \\
  | curl --config - --silent${httpsOnly ? " --proto '=https' --tlsv1.2" : ''} --max-time 60 \\
      --output /dev/null --write-out '%{http_code}' \\
      --header 'Content-Type: application/json' --data-binary @"$SAVE" ${server}/api/sync)
unset PASSWORD
log "HTTP $STATUS"`;
}

function syncPlist(): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>${SYNC_LABEL}</string>
  <key>ProgramArguments</key>
  <array><string>/bin/bash</string><string>$HOME/Library/Application Support/TokenClash/sync.sh</string></array>
  <key>WatchPaths</key>
  <array><string>$HOME/Library/Application Support/PokeTokenBar/companion-state.json</string></array>
  <key>ThrottleInterval</key><integer>300</integer>
  <key>StartInterval</key><integer>3600</integer>
</dict>
</plist>`;
}

export function CommandBlock(props: { text: string }) {
  return (
    <div class="hk-code">
      <pre>
        <code>{props.text}</code>
      </pre>
      <button class="btn sm hk-copy" type="button" onClick={() => void copy(props.text, 'Copiado')}>
        Copiar
      </button>
    </div>
  );
}

function Heading(props: { children: JSX.Element }) {
  return (
    <h3>
      <span class="hk-hash" aria-hidden="true">
        {'## '}
      </span>
      {props.children}
    </h3>
  );
}

function Step(props: { title: string; note?: JSX.Element; command: string }) {
  return (
    <li>
      <b>{props.title}</b>
      {props.note ? <p>{props.note}</p> : null}
      <CommandBlock text={props.command} />
    </li>
  );
}

export function HackerGuide() {
  const server = location.origin;
  const httpsOnly = location.protocol === 'https:';
  const plistPath = `~/Library/LaunchAgents/${SYNC_LABEL}.plist`;
  return (
    <section class="hacker" aria-label="Modo hacker: subir el save automáticamente">
      <div class="hk-bar">
        <span class="hk-dots" aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
        <span>token-clash-sync — README.md</span>
      </div>
      <div class="hk-body">
        <h2>
          <span class="hk-hash" aria-hidden="true">
            {'# '}
          </span>
          Save automático
        </h2>
        <p>Tu Mac sube el save de PokeTokenBar cada vez que cambia (como mucho cada 5 minutos). Solo necesitas la Terminal y tu nombre de entrenador y contraseña de Token Clash.</p>
        <p>
          Con el PokeTokenBar de Token Clash no hace falta: inicia sesión en Ajustes → Token Clash y la app lo sube sola. Si ya tienes este save automático, la app encuentra tu sesión y la usa sin que escribas nada.{' '}
          <a href={`/coleccion#${POKETOKENBAR_ANCHOR}`} data-link="">
            Instalarlo →
          </a>
        </p>

        <Heading>Qué se envía</Heading>
        <p>
          Tu archivo <code>companion-state.json</code> por HTTPS. El servidor guarda solo tus Pokémon y tus tokens; el resto del archivo se descarta.
        </p>

        <Heading>Seguridad</Heading>
        <ul>
          <li>La contraseña queda en el Llavero de macOS, nunca en archivos ni en el historial.</li>
          <li>Esta conexión solo puede actualizar tu save: no inicia sesión ni cambia nada más.</li>
          <li>Para cortarla, cambia tu contraseña en el perfil.</li>
        </ul>

        <Heading>Instalación</Heading>
        <p class="hk-muted">
          Copia cada bloque en la Terminal. En el primero cambia <code>{'<usuario>'}</code> por tu nombre de entrenador.
        </p>
        <ol class="hk-steps">
          <Step
            title="Guarda tu usuario y contraseña"
            note="La Terminal te pide la contraseña dos veces; no se ve al escribirla."
            command={`USUARIO='<usuario>'
mkdir -p ${SYNC_DIR}
printf '%s' "$USUARIO" > ${SYNC_DIR}/usuario
security add-generic-password -U -s token-clash -a "$USUARIO" -w`}
          />
          <Step
            title="Crea el script"
            command={`cat > ${SYNC_DIR}/sync.sh <<'EOF'
${syncScript(server, httpsOnly)}
EOF
chmod 700 ${SYNC_DIR}/sync.sh`}
          />
          <Step
            title="Actívalo"
            command={`cat > ${plistPath} <<EOF
${syncPlist()}
EOF
launchctl bootstrap gui/$(id -u) ${plistPath}`}
          />
          <Step
            title="Pruébalo"
            note={
              <span>
                Debe decir <code>HTTP 200</code>. Si dice 401, revisa el usuario o la contraseña.
              </span>
            }
            command={`bash ${SYNC_DIR}/sync.sh; tail -n 1 ~/Library/Logs/TokenClash/sync.log`}
          />
        </ol>

        <details class="hk-details">
          <summary>Desinstalar</summary>
          <CommandBlock
            text={`launchctl bootout gui/$(id -u)/${SYNC_LABEL}
security delete-generic-password -s token-clash -a "$(cat ${SYNC_DIR}/usuario)"
rm -rf ${plistPath} ${SYNC_DIR} ~/Library/Logs/TokenClash`}
          />
        </details>
      </div>
    </section>
  );
}
