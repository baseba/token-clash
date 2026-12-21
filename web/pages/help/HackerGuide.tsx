import type { JSX } from '@solidjs/web';
import { copy } from '../../ui/clipboard.ts';
import { HELP_LINKS } from '../../lib/help.ts';

const SYNC_LABEL = 'com.token-clash.sync';
const SYNC_DIR = '~/Library/Application\\ Support/TokenClash';

const shellQuote = (text: string): string => `'${text.replace(/'/g, `'\\''`)}'`;

export function syncRenameCommand(newName: string): string {
  return `printf '%s' ${shellQuote(newName)} > ${SYNC_DIR}/usuario`;
}

const curlSecurity = (httpsOnly: boolean): string => (httpsOnly ? " --proto '=https' --tlsv1.2" : '');

function signInCommand(server: string, httpsOnly: boolean): string {
  return `USUARIO='<usuario>'
mkdir -p ${SYNC_DIR}
printf '%s' "$USUARIO" > ${SYNC_DIR}/usuario
security delete-generic-password -s token-clash -a "$USUARIO" >/dev/null 2>&1 || true
printf 'Contraseña de Token Clash: '; read -rs CLAVE; echo
escape() { printf '%s' "$1" | sed 's/[\\\\"]/\\\\&/g'; }
RESPUESTA=$(printf '{"name":"%s","password":"%s"}' "$(escape "$USUARIO")" "$(escape "$CLAVE")" \\
  | curl --silent${curlSecurity(httpsOnly)} --max-time 30 --header 'Content-Type: application/json' \\
      --data-binary @- --write-out '\\n%{http_code}' ${server}/api/login)
unset CLAVE
unset -f escape
ESTADO=\${RESPUESTA##*$'\\n'}
case "$ESTADO" in
  200) (umask 077; printf '%s' "\${RESPUESTA%$'\\n'*}" | plutil -extract token raw -o - - > ${SYNC_DIR}/sesion) \\
    && chmod 600 ${SYNC_DIR}/sesion && echo 'Listo: sesión guardada.' ;;
  401) echo 'Usuario o contraseña incorrectos. Vuelve a copiar este bloque.' ;;
  000) echo 'No se pudo conectar con Token Clash. Revisa tu conexión y vuelve a copiar este bloque.' ;;
  *) echo "Token Clash respondió HTTP $ESTADO. Prueba de nuevo en unos minutos." ;;
esac
unset RESPUESTA ESTADO`;
}

function syncScript(server: string, httpsOnly: boolean): string {
  return `#!/bin/bash
set -uo pipefail
DIR="$HOME/Library/Application Support/TokenClash"
SAVE="$HOME/Library/Application Support/PokeTokenBar/companion-state.json"
LOG="$HOME/Library/Logs/TokenClash/sync.log"
mkdir -p "$(dirname "$LOG")"
log() { printf '%s %s\\n' "$(date '+%Y-%m-%d %H:%M:%S')" "$1" >> "$LOG"; }
TOKEN=$(cat "$DIR/sesion" 2>/dev/null) || { log "Falta tu sesión: vuelve a copiar el primer bloque del modo hacker"; exit 1; }
STATUS=$(printf 'header = "Authorization: Bearer %s"\\n' "$TOKEN" \\
  | curl --config - --silent${curlSecurity(httpsOnly)} --max-time 60 \\
      --output /dev/null --write-out '%{http_code}' \\
      --header 'Content-Type: application/json' --data-binary @"$SAVE" ${server}/api/sync)
unset TOKEN
log "HTTP $STATUS"
if [ "$STATUS" = 401 ]; then log "Tu sesión ya no vale: vuelve a copiar el primer bloque del modo hacker"; fi`;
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
          <a href={HELP_LINKS.pokeTokenBar} data-link="">
            Instalarlo →
          </a>
        </p>

        <Heading>Qué se envía</Heading>
        <p>
          Tu archivo <code>companion-state.json</code> por HTTPS. El servidor guarda solo tus Pokémon y tus tokens; el resto del archivo se descarta.
        </p>

        <Heading>Seguridad</Heading>
        <ul>
          <li>Tu contraseña se usa una sola vez, para abrir una sesión. No queda en archivos ni en el historial, y nada lee el Llavero de macOS.</li>
          <li>Solo se guarda el token de esa sesión, en un archivo que solo tú puedes leer. Vale como tu sesión del navegador: no lo compartas.</li>
          <li>Para cortarla, desinstala el save automático: el comando cierra esa sesión en el servidor.</li>
        </ul>

        <Heading>Instalación</Heading>
        <p class="hk-muted">
          Copia cada bloque en la Terminal. En el primero cambia <code>{'<usuario>'}</code> por tu nombre de entrenador.
        </p>
        <p class="hk-muted">Si ya lo habías configurado, vuelve a copiar los bloques 1 y 2: así deja de usar el Llavero y borra la contraseña que guardaba ahí.</p>
        <ol class="hk-steps">
          <Step
            title="Abre tu sesión"
            note="La Terminal te pide la contraseña una vez; no se ve al escribirla."
            command={signInCommand(server, httpsOnly)}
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
                Debe decir <code>HTTP 200</code>. Si dice 401, vuelve a copiar el primer bloque.
              </span>
            }
            command={`bash ${SYNC_DIR}/sync.sh; tail -n 1 ~/Library/Logs/TokenClash/sync.log`}
          />
        </ol>

        <details class="hk-details">
          <summary>Desinstalar</summary>
          <CommandBlock
            text={`launchctl bootout gui/$(id -u)/${SYNC_LABEL}
printf 'header = "Authorization: Bearer %s"\\n' "$(cat ${SYNC_DIR}/sesion)" \\
  | curl --config - --silent${curlSecurity(httpsOnly)} --max-time 30 --output /dev/null --request POST ${server}/api/logout
rm -f ${plistPath} ${SYNC_DIR}/sesion ${SYNC_DIR}/usuario ${SYNC_DIR}/sync.sh ~/Library/Logs/TokenClash/sync.log`}
          />
        </details>
      </div>
    </section>
  );
}
