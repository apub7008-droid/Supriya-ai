#!/data/data/com.termux/files/usr/bin/bash
set -euo pipefail

echo "=== SUPRIYA AI — Termux Android Build Environment Setup ==="

pkg update -y && pkg upgrade -y
pkg install -y openjdk-17 gradle wget unzip git aapt2 android-tools

SDK_DIR="$HOME/android-sdk"
CMDLINE_DIR="$SDK_DIR/cmdline-tools"

mkdir -p "$CMDLINE_DIR"

if [ ! -d "$CMDLINE_DIR/latest" ]; then
  echo "Downloading Android SDK command-line tools..."
  wget -q -O /tmp/cmdline-tools.zip "https://dl.google.com/android/repository/commandlinetools-linux-11076708_latest.zip"
  unzip -q /tmp/cmdline-tools.zip -d "$CMDLINE_DIR"
  mv "$CMDLINE_DIR/cmdline-tools" "$CMDLINE_DIR/latest"
  rm -f /tmp/cmdline-tools.zip
fi

export ANDROID_HOME="$SDK_DIR"
export ANDROID_SDK_ROOT="$SDK_DIR"
export PATH="$CMDLINE_DIR/latest/bin:$SDK_DIR/platform-tools:$PATH"

yes | sdkmanager --licenses >/dev/null 2>&1 || true
sdkmanager "platform-tools" "platforms;android-34" "build-tools;34.0.0"

cat > android/local.properties <<EOF
sdk.dir=$SDK_DIR
EOF

if ! grep -q "ANDROID_HOME" "$HOME/.bashrc" 2>/dev/null; then
  {
    echo "export ANDROID_HOME=\"$SDK_DIR\""
    echo "export ANDROID_SDK_ROOT=\"$SDK_DIR\""
    echo "export PATH=\"\$ANDROID_HOME/cmdline-tools/latest/bin:\$ANDROID_HOME/platform-tools:\$PATH\""
  } >> "$HOME/.bashrc"
fi

echo "Setup complete! Set your key with: export GEMINI_API_KEY=\"your_key\""
echo "Then run: ./termux-build.sh"
