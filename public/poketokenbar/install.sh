#!/bin/bash
set -euo pipefail

ORIGIN="${1:?Uso: curl -fsSL <Token Clash>/poketokenbar/install.sh | bash -s <Token Clash>}"
ORIGIN="${ORIGIN%/}"
[[ "$ORIGIN" =~ ^https://[A-Za-z0-9.-]+(:[0-9]+)?$ || "$ORIGIN" =~ ^http://(localhost|127\.0\.0\.1)(:[0-9]+)?$ ]] || { printf '\n✗ %s no parece la dirección de Token Clash.\n' "$ORIGIN" >&2; exit 1; }
RELEASES="https://github.com/baseba/token-clash/releases/download"
APP_NAME="PokeTokenBar"
APP_ID="io.github.chattymin.poketokenbar"

say() { printf '\n==> %s\n' "$1"; }
fail() { printf '\n✗ %s\n' "$1" >&2; exit 1; }

[[ "$(uname -s)" == "Darwin" ]] || fail "PokeTokenBar es una app de macOS: corre esto en tu Mac."
MACOS_MAJOR="$(sw_vers -productVersion | cut -d. -f1)"
[[ "$MACOS_MAJOR" -ge 14 ]] || fail "PokeTokenBar necesita macOS 14 Sonoma o más nuevo; tienes $(sw_vers -productVersion)."
if command -v brew >/dev/null && brew list --cask poke-token-bar >/dev/null 2>&1; then
  fail "Tienes PokeTokenBar instalado con Homebrew, y brew upgrade lo volvería a la versión oficial. Corre: brew uninstall --cask poke-token-bar (tu Pokédex no se borra), y vuelve a intentarlo."
fi

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
download() { /usr/bin/curl -fsSL --retry 2 --proto "$1" --proto-redir "$1" "$2" -o "$3" 2>>"$WORK/download.log"; }

say "Buscando la última versión"
PROTOCOL="=https"
[[ "$ORIGIN" == https://* ]] || PROTOCOL="=http"
download "$PROTOCOL" "$ORIGIN/poketokenbar/version.json" "$WORK/version.json" || fail "No pude hablar con Token Clash en $ORIGIN. Revisa tu conexión y vuelve a intentarlo."
VERSION="$(plutil -extract version raw -o - "$WORK/version.json" 2>/dev/null || true)"
[[ "$VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$ ]] || fail "Token Clash no publicó una versión válida de PokeTokenBar; no instalo nada."

say "Bajando PokeTokenBar $VERSION"
ZIP="$APP_NAME-$VERSION.zip"
download "=https" "$RELEASES/poketokenbar-v$VERSION/$ZIP" "$WORK/$ZIP" &&
  download "=https" "$RELEASES/poketokenbar-v$VERSION/$ZIP.sha256" "$WORK/$ZIP.sha256" ||
  fail "No pude bajar PokeTokenBar $VERSION. Si Token Clash la acaba de publicar, espera unos minutos; si no, revisa tu conexión. Después vuelve a intentarlo."
EXPECTED="$(awk '{ print $1; exit }' "$WORK/$ZIP.sha256")"
[[ "$EXPECTED" =~ ^[0-9a-f]{64}$ && "$(shasum -a 256 "$WORK/$ZIP" | cut -d' ' -f1)" == "$EXPECTED" ]] || fail "La app que bajé no calza con su huella; no instalo nada. Vuelve a intentarlo."
ditto -x -k "$WORK/$ZIP" "$WORK/unzipped" || fail "No pude abrir la app que bajé; no instalo nada."
APP="$WORK/unzipped/$APP_NAME.app"
[[ "$(plutil -extract CFBundleIdentifier raw -o - "$APP/Contents/Info.plist" 2>/dev/null)" == "$APP_ID" &&
  "$(plutil -extract CFBundleShortVersionString raw -o - "$APP/Contents/Info.plist" 2>/dev/null)" == "$VERSION" ]] ||
  fail "La app que bajé no es PokeTokenBar $VERSION; no instalo nada."
xattr -cr "$APP"
plutil -replace TokenClashOrigin -string "$ORIGIN" "$APP/Contents/Info.plist"

say "Firmando la app en tu Mac"
SIGNING_NAME="PokeTokenBar Local"
SIGNING_KEYCHAIN="$HOME/Library/Keychains/login.keychain-db"
signing_identity() {
  security find-identity -p codesigning "$SIGNING_KEYCHAIN" 2>/dev/null | awk -v name="\"$SIGNING_NAME\"" 'index($0, name) { print $2; exit }' || true
}
create_signing_identity() {
  printf '[req]\ndistinguished_name = dn\nx509_extensions = v3\nprompt = no\n[dn]\nCN = %s\n[v3]\nkeyUsage = critical, digitalSignature\nextendedKeyUsage = critical, codeSigning\nbasicConstraints = critical, CA:false\n' "$SIGNING_NAME" > "$WORK/signing.cnf"
  /usr/bin/openssl req -x509 -newkey rsa:2048 -nodes -keyout "$WORK/signing.key" -out "$WORK/signing.crt" -days 3650 -config "$WORK/signing.cnf" 2>/dev/null &&
    /usr/bin/openssl pkcs12 -export -inkey "$WORK/signing.key" -in "$WORK/signing.crt" -name "$SIGNING_NAME" -out "$WORK/signing.p12" -passout pass:token-clash 2>/dev/null &&
    security import "$WORK/signing.p12" -k "$SIGNING_KEYCHAIN" -P token-clash -T /usr/bin/codesign >/dev/null 2>&1
}
SIGNING_ID="$(signing_identity)"
if [[ -z "$SIGNING_ID" ]] && create_signing_identity; then
  SIGNING_ID="$(signing_identity)"
fi
if [[ -z "$SIGNING_ID" ]] || ! codesign --force --sign "$SIGNING_ID" "$APP" >/dev/null 2>&1; then
  codesign --force --sign - "$APP" >/dev/null 2>&1 || fail "No pude firmar la app; no instalo nada."
fi

launched_by_the_app() {
  local pid=$$
  while [[ -n "$pid" && "$pid" -gt 1 ]]; do
    [[ "$(ps -o comm= -p "$pid")" == "/Applications/$APP_NAME.app/Contents/MacOS/$APP_NAME" ]] && return 0
    pid="$(ps -o ppid= -p "$pid" | tr -d ' ')"
  done
  return 1
}
quit_the_app() {
  pgrep -x "$APP_NAME" >/dev/null || return 0
  osascript -e "tell application id \"$APP_ID\" to quit" >/dev/null 2>&1 || true
  for _ in $(seq 50); do
    pgrep -x "$APP_NAME" >/dev/null || return 0
    sleep 0.2
  done
  pkill -x "$APP_NAME" || true
}

say "Instalando en /Applications"
FROM_THE_APP=0
launched_by_the_app && FROM_THE_APP=1
[[ "$FROM_THE_APP" == 1 ]] || quit_the_app
rm -rf "/Applications/.$APP_NAME.app.new"
cp -R "$APP" "/Applications/.$APP_NAME.app.new"
rm -rf "/Applications/$APP_NAME.app"
mv "/Applications/.$APP_NAME.app.new" "/Applications/$APP_NAME.app"

[[ "$FROM_THE_APP" == 1 ]] || open "/Applications/$APP_NAME.app"
say "Listo: PokeTokenBar $VERSION, con las regiones de Kalos a Paldea. Tu Pokédex sigue donde estaba. Cuando Token Clash publique un parche nuevo, la app te avisa."
