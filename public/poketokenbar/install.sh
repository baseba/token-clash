#!/bin/bash
set -euo pipefail

ORIGIN="${1:?Uso: curl -fsSL <Token Clash>/poketokenbar/install.sh | bash -s <Token Clash>}"
ORIGIN="${ORIGIN%/}"
[[ "$ORIGIN" =~ ^https://[A-Za-z0-9.-]+(:[0-9]+)?$ || "$ORIGIN" =~ ^http://(localhost|127\.0\.0\.1)(:[0-9]+)?$ ]] || { printf '\n✗ %s no parece la dirección de Token Clash.\n' "$ORIGIN" >&2; exit 1; }
REPO="https://github.com/chattymin/PokeTokenBar.git"
TAG="v2.5.7"
COMMIT="c35225dcd6fc8fa2ed66040162b827b1886819bd"

say() { printf '\n==> %s\n' "$1"; }
fail() { printf '\n✗ %s\n' "$1" >&2; exit 1; }

[[ "$(uname -s)" == "Darwin" ]] || fail "PokeTokenBar es una app de macOS: corre esto en tu Mac."
xcrun --find swift >/dev/null 2>&1 || fail "Faltan las herramientas de compilación de Apple. Corre: xcode-select --install, y vuelve a intentarlo."
command -v git >/dev/null || fail "Falta git. Corre: xcode-select --install, y vuelve a intentarlo."
if command -v brew >/dev/null && brew list --cask poke-token-bar >/dev/null 2>&1; then
  fail "Tienes PokeTokenBar instalado con Homebrew, y brew upgrade lo volvería a la versión oficial. Corre: brew uninstall --cask poke-token-bar (tu Pokédex no se borra), y vuelve a intentarlo."
fi

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

UPDATE="Actualiza las herramientas de Apple en Ajustes del Sistema → General → Actualización de software (Command Line Tools for Xcode), o con softwareupdate --list y sudo softwareupdate -i \"<el nombre que aparezca>\". Si después sigue fallando, reinstálalas: sudo rm -rf /Library/Developer/CommandLineTools y luego xcode-select --install."
MACOS_MAJOR="$(sw_vers -productVersion | cut -d. -f1)"
[[ "$MACOS_MAJOR" -ge 14 ]] || fail "PokeTokenBar necesita macOS 14 Sonoma o más nuevo; tienes $(sw_vers -productVersion)."
SWIFT_MAJOR="$(xcrun swift --version 2>/dev/null | sed -n 's/.*Swift version \([0-9]*\).*/\1/p' | head -1)"
[[ "${SWIFT_MAJOR:-0}" -ge 6 ]] || fail "PokeTokenBar necesita Swift 6 o más (Command Line Tools for Xcode 16), y tienes Swift ${SWIFT_MAJOR:-?}. $UPDATE"
DEV="$(xcode-select -p)"
SWIFT_FLAGS=""
SWIFTC_FLAGS=""
stale_file_overlay() {
  local overlay="$WORK/toolchain-overlay.yaml" include="$DEV/usr/include/swift"
  local manifest="$DEV/usr/lib/swift/pm/ManifestAPI/PackageDescription.swiftmodule" roots="" files="" private public
  if [[ -f "$include/module.modulemap" && -f "$include/bridging.modulemap" && "$include/module.modulemap" -ot "$include/bridging.modulemap" ]]; then
    : > "$WORK/empty.modulemap"
    roots="{\"type\": \"directory\", \"name\": \"$include\", \"contents\": [{\"type\": \"file\", \"name\": \"module.modulemap\", \"external-contents\": \"$WORK/empty.modulemap\"}]}"
  fi
  for private in "$manifest"/*.private.swiftinterface; do
    public="${private%.private.swiftinterface}.swiftinterface"
    [[ -f "$private" && -f "$public" && "$private" -ot "$public" ]] || continue
    files="${files:+$files, }{\"type\": \"file\", \"name\": \"$(basename "$private")\", \"external-contents\": \"$public\"}"
  done
  [[ -n "$files" ]] && roots="${roots:+$roots, }{\"type\": \"directory\", \"name\": \"$manifest\", \"contents\": [$files]}"
  [[ -n "$roots" ]] || return 1
  printf '{"version": 0, "case-sensitive": "false", "roots": [%s]}\n' "$roots" > "$overlay"
  mkdir -p "$WORK/module-cache"
  SWIFTC_FLAGS="-vfsoverlay $overlay -Xcc -ivfsoverlay -Xcc $overlay -module-cache-path $WORK/module-cache"
  SWIFT_FLAGS="-Xmanifest -vfsoverlay -Xmanifest $overlay -Xmanifest -module-cache-path -Xmanifest $WORK/module-cache -Xswiftc -vfsoverlay -Xswiftc $overlay -Xswiftc -module-cache-path -Xswiftc $WORK/module-cache -Xcc -ivfsoverlay -Xcc $overlay"
}
probe_toolchain() {
  xcrun swiftc -typecheck $SWIFTC_FLAGS "$WORK/probe/Sources/Probe/main.swift" >"$WORK/probe.log" 2>&1 &&
    xcrun swift build --package-path "$WORK/probe" $SWIFT_FLAGS >>"$WORK/probe.log" 2>&1
}
mkdir -p "$WORK/probe/Sources/Probe"
printf '// swift-tools-version: 6.0\nimport PackageDescription\nlet package = Package(name: "Probe", platforms: [.macOS(.v14)], targets: [.executableTarget(name: "Probe")])\n' > "$WORK/probe/Package.swift"
printf 'import Foundation\nimport Observation\n@Observable final class Probe { var date = Date() }\nprint(Probe().date)\n' > "$WORK/probe/Sources/Probe/main.swift"
say "Revisando las herramientas de Apple"
if ! probe_toolchain && ! { stale_file_overlay && probe_toolchain; }; then
  grep -m 3 'error:' "$WORK/probe.log" >&2 || true
  fail "Tus herramientas de compilación de Apple no compilan ni un programa de prueba. $UPDATE"
fi
printf 'import SwiftUI\nstruct Probe: View { @State private var n = 0; var body: some View { Button("\\(n)") { n += 1 } } }\n' > "$WORK/probe/ui.swift"
PROBE_TARGET="$(uname -m)-apple-macos14"
if ! xcrun swiftc -target "$PROBE_TARGET" -typecheck $SWIFTC_FLAGS "$WORK/probe/ui.swift" >"$WORK/probe.log" 2>&1; then
  SDK_PICK=""
  while IFS= read -r sdk; do
    if xcrun swiftc -sdk "$sdk" -target "$PROBE_TARGET" -typecheck $SWIFTC_FLAGS "$WORK/probe/ui.swift" </dev/null >/dev/null 2>&1; then
      SDK_PICK="$sdk"
      break
    fi
  done < <(printf '%s\n' "$DEV"/SDKs/MacOSX[0-9]*.*.sdk | sort -rV)
  [[ -n "$SDK_PICK" ]] || fail "Tu SDK de macOS usa macros de SwiftUI que las Command Line Tools no traen, y no encontré otro SDK que compile. Instala Xcode desde la App Store y vuelve a intentarlo."
  export SDKROOT="$SDK_PICK"
  fi

say "Bajando PokeTokenBar"
git -c advice.detachedHead=false clone --quiet --depth 1 --branch "$TAG" "$REPO" "$WORK/PokeTokenBar" >"$WORK/clone.log" 2>&1 || { tail -3 "$WORK/clone.log" >&2; fail "No pude bajar PokeTokenBar. Revisa tu conexión y vuelve a intentarlo."; }
[[ "$(git -C "$WORK/PokeTokenBar" rev-parse HEAD)" == "$COMMIT" ]] || fail "La versión de PokeTokenBar que bajé no es la esperada; no instalo nada."

say "Aplicando el parche de Token Clash"
PROTOCOL="=https"
[[ "$ORIGIN" == https://* ]] || PROTOCOL="=http"
curl -fsSL --proto "$PROTOCOL" --proto-redir "$PROTOCOL" "$ORIGIN/poketokenbar/version.json" -o "$WORK/version.json"
curl -fsSL --proto "$PROTOCOL" --proto-redir "$PROTOCOL" "$ORIGIN/poketokenbar/gen6-9.patch" -o "$WORK/gen6-9.patch"
VERSION="$(plutil -extract version raw -o - "$WORK/version.json")"
[[ "$VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$ ]] || fail "La versión del parche ($VERSION) no tiene la forma esperada; no instalo nada."
[[ "$(shasum -a 256 "$WORK/gen6-9.patch" | cut -d' ' -f1)" == "$(plutil -extract patch raw -o - "$WORK/version.json")" ]] || fail "El parche que bajé no es el de la versión $VERSION; vuelve a intentarlo."
git -C "$WORK/PokeTokenBar" -c user.name="Token Clash" -c user.email="token-clash@localhost" am --quiet "$WORK/gen6-9.patch" >"$WORK/patch.log" 2>&1 || { tail -3 "$WORK/patch.log" >&2; fail "No pude aplicar el parche de Token Clash; no instalo nada."; }

say "Compilando (tarda unos minutos)"
APP_NAME="PokeTokenBar"
APP_ID="io.github.chattymin.poketokenbar"
LOGIN_AGENT="$APP_ID.login"
ARCH="$(uname -m)"
read -r -a BUILD_FLAGS <<< "$SWIFT_FLAGS"
build() { xcrun swift build --package-path "$WORK/PokeTokenBar" -c release --arch "$ARCH" ${BUILD_FLAGS[@]+"${BUILD_FLAGS[@]}"} "$@"; }
if ! build >"$WORK/build.log" 2>&1; then
  grep -m 10 'error:' "$WORK/build.log" >&2 || tail -10 "$WORK/build.log" >&2
  fail "PokeTokenBar no compiló. $UPDATE"
fi
BINARY="$(build --show-bin-path 2>/dev/null)/$APP_NAME"

APP="$WORK/$APP_NAME.app"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources" "$APP/Contents/Library/LaunchAgents"
cp "$BINARY" "$APP/Contents/MacOS/$APP_NAME"
strip -rSTx "$APP/Contents/MacOS/$APP_NAME" 2>/dev/null || strip -rSx "$APP/Contents/MacOS/$APP_NAME"
cp "$WORK/PokeTokenBar/assets/AppIcon.icns" "$APP/Contents/Resources/AppIcon.icns"
cat > "$APP/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>CFBundleIdentifier</key><string>$APP_ID</string>
    <key>CFBundleName</key><string>$APP_NAME</string>
    <key>CFBundleExecutable</key><string>$APP_NAME</string>
    <key>CFBundlePackageType</key><string>APPL</string>
    <key>CFBundleShortVersionString</key><string>$VERSION</string>
    <key>CFBundleVersion</key><string>$VERSION</string>
    <key>TokenClashOrigin</key><string>$ORIGIN</string>
    <key>LSMinimumSystemVersion</key><string>14.0</string>
    <key>CFBundleIconFile</key><string>AppIcon</string>
    <key>LSUIElement</key><true/>
    <key>NSHighResolutionCapable</key><true/>
    <key>CFBundleURLTypes</key>
    <array>
        <dict>
            <key>CFBundleURLName</key><string>$APP_ID.agent</string>
            <key>CFBundleURLSchemes</key><array><string>poketokenbar</string></array>
        </dict>
    </array>
</dict>
</plist>
PLIST
cat > "$APP/Contents/Library/LaunchAgents/$LOGIN_AGENT.plist" <<AGENT
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>Label</key><string>$LOGIN_AGENT</string>
    <key>ProgramArguments</key>
    <array>
        <string>/Applications/$APP_NAME.app/Contents/MacOS/$APP_NAME</string>
    </array>
    <key>RunAtLoad</key><true/>
    <key>KeepAlive</key>
    <dict>
        <key>SuccessfulExit</key><false/>
    </dict>
    <key>ThrottleInterval</key><integer>10</integer>
    <key>LimitLoadToSessionType</key><string>Aqua</string>
    <key>ProcessType</key><string>Interactive</string>
</dict>
</plist>
AGENT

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
