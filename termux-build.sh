#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
VERSION_FILE="$ROOT_DIR/VERSION"
CHANGELOG_FILE="$ROOT_DIR/CHANGE.md"
RELEASE_DIR="$ROOT_DIR/releases"

if [ ! -f "$VERSION_FILE" ]; then
  echo "1.0.0" > "$VERSION_FILE"
fi

CURRENT_VERSION="$(tr -d '[:space:]' < "$VERSION_FILE")"
IFS='.' read -r MAJOR MINOR PATCH <<< "$CURRENT_VERSION"
NEXT_PATCH=$((PATCH + 1))
NEW_VERSION="${MAJOR}.${MINOR}.${NEXT_PATCH}"

echo "$NEW_VERSION" > "$VERSION_FILE"

TODAY="$(date +%Y-%m-%d)"
{
  echo ""
  echo "## [${NEW_VERSION}] - ${TODAY}"
  echo "### Build"
  echo "- Built versioned Android APK \`releases/SupriyaAI-v${NEW_VERSION}.apk\` via Termux build pipeline."
} >> "$CHANGELOG_FILE"

echo "=== Building SUPRIYA AI v${NEW_VERSION} ==="

cd "$ROOT_DIR/android"

# On Termux ARM64, override aapt2 with system aapt2 if present
EXTRA_PROPS=""
if command -v aapt2 >/dev/null 2>&1; then
  AAPT2_BIN="$(command -v aapt2)"
  EXTRA_PROPS="-Pandroid.aapt2FromMavenOverride=${AAPT2_BIN}"
fi

if [ -x "./gradlew" ]; then
  ./gradlew assembleDebug $EXTRA_PROPS
else
  gradle assembleDebug $EXTRA_PROPS
fi

mkdir -p "$RELEASE_DIR"
BUILT_APK="$(find "$ROOT_DIR/android/app/build/outputs/apk/debug" -name "*.apk" | head -n 1)"

if [ -z "$BUILT_APK" ]; then
  echo "Error: APK output not found after Gradle build."
  exit 1
fi

OUT_APK="$RELEASE_DIR/SupriyaAI-v${NEW_VERSION}.apk"
cp "$BUILT_APK" "$OUT_APK"

echo "=== Build Complete ==="
echo "Version: v${NEW_VERSION}"
echo "APK: ${OUT_APK}"
