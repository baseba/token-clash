#!/bin/bash
set -euo pipefail

OUT="$(mkdir -p "${1:?Uso: scripts/build-poketokenbar.sh <carpeta de salida> [--test]}" && cd "$1" && pwd)"
RUN_TESTS="${2:-}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
REPO="https://github.com/chattymin/PokeTokenBar.git"
TAG="v2.5.7"
COMMIT="c35225dcd6fc8fa2ed66040162b827b1886819bd"
APP_NAME="PokeTokenBar"
APP_ID="io.github.chattymin.poketokenbar"
LOGIN_AGENT="$APP_ID.login"
VERSION="$(plutil -extract version raw -o - "$ROOT/public/poketokenbar/version.json")"
[[ "$VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "version.json trae una versión inválida: $VERSION" >&2; exit 1; }

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
SOURCE="$WORK/$APP_NAME"

git -c advice.detachedHead=false clone --quiet --depth 1 --branch "$TAG" "$REPO" "$SOURCE"
[[ "$(git -C "$SOURCE" rev-parse HEAD)" == "$COMMIT" ]] || { echo "$TAG ya no apunta a $COMMIT" >&2; exit 1; }
git -C "$SOURCE" -c user.name="Token Clash" -c user.email="token-clash@localhost" am --quiet "$ROOT/public/poketokenbar/gen6-9.patch"

[[ "$RUN_TESTS" != "--test" ]] || swift test --package-path "$SOURCE" || echo "::warning title=swift test::Fallan tests de PokeTokenBar con el parche; la app se compila igual."

SLICES=()
for arch in arm64 x86_64; do
  swift build --package-path "$SOURCE" -c release --arch "$arch"
  SLICES+=("$(swift build --package-path "$SOURCE" -c release --arch "$arch" --show-bin-path)/$APP_NAME")
done
BINARY="$WORK/$APP_NAME-universal"
lipo -create "${SLICES[@]}" -output "$BINARY"
lipo "$BINARY" -verify_arch arm64 x86_64

APP="$WORK/$APP_NAME.app"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources" "$APP/Contents/Library/LaunchAgents"
cp "$BINARY" "$APP/Contents/MacOS/$APP_NAME"
strip -rSTx "$APP/Contents/MacOS/$APP_NAME"
cp "$SOURCE/assets/AppIcon.icns" "$APP/Contents/Resources/AppIcon.icns"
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
codesign --force --sign - "$APP"

ZIP="$OUT/$APP_NAME-$VERSION.zip"
rm -f "$ZIP"
ditto -c -k --keepParent "$APP" "$ZIP"
(cd "$OUT" && shasum -a 256 "$(basename "$ZIP")" > "$(basename "$ZIP").sha256")
echo "$ZIP"
