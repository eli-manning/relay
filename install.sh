#!/bin/sh
# Installs Relay, or updates it, on a Mac or Linux.
#   curl -fsSL https://raw.githubusercontent.com/eli-manning/relay/main/install.sh | sh
# It downloads the latest release from github.com/eli-manning/relay, checks it, and puts the app in place.
set -eu
from=https://github.com/eli-manning/relay/releases/latest/download
say() { printf '%s\n' "$*"; }
stop() { printf '%s\n' "$*" >&2; exit 1; }
get() { curl -fL --retry 3 --progress-bar -o "$2" "$1" || stop "The download didn't finish. Check your connection and try again."; }

mac() {
  [ "$(uname -m)" = arm64 ] || [ "$(sysctl -n hw.optional.arm64 2>/dev/null)" = 1 ] || stop "Relay needs a Mac with Apple silicon (M1 or newer)."
  sw_vers -productVersion | awk -F. '{ exit !($1 > 14 || ($1 == 14 && $2 >= 4)) }' || stop "Relay needs macOS 14.4 or later. You have $(sw_vers -productVersion)."
  dir=${RELAY_DIR:-/Applications}; [ -w "$dir" ] || dir=$HOME/Applications
  mkdir -p "$dir"; app=$dir/Relay.app
  if [ -e "$app" ]; then
    [ "$(defaults read "$app/Contents/Info" CFBundleIdentifier 2>/dev/null)" = com.elimanning.relay ] || stop "There's already a different app at $app. Move it first, then run this again."
    if pgrep -f "^$app/Contents/MacOS/" >/dev/null; then stop "Relay is open. Quit it, then run this again."; fi
  fi
  say "Downloading Relay..."
  get "$from/Relay-Mac.dmg" "$tmp/Relay.dmg"
  mkdir "$tmp/disk"
  hdiutil attach -quiet -nobrowse -readonly -mountpoint "$tmp/disk" "$tmp/Relay.dmg" || stop "The download could not be opened."
  # Only install a copy signed by Relay's developer.
  codesign --verify --deep --strict -R='identifier "com.elimanning.relay" and anchor apple generic and certificate leaf[subject.OU] = "6K4VZU48G9"' "$tmp/disk/Relay.app" 2>/dev/null || stop "This download isn't signed by Relay's developer, so it was not installed."
  ditto "$tmp/disk/Relay.app" "$tmp/Relay.app"
  hdiutil detach -quiet "$tmp/disk" || true
  # The copy being replaced goes back if the new one can't be put in place.
  if [ -e "$app" ]; then mv "$app" "$tmp/old.app"; fi
  mv "$tmp/Relay.app" "$app" || { if [ -e "$tmp/old.app" ]; then mv "$tmp/old.app" "$app"; fi; stop "Relay could not be copied to $dir."; }
  say "Relay $(defaults read "$app/Contents/Info" CFBundleShortVersionString) is in $dir."
  [ -n "${RELAY_NO_OPEN:-}" ] || open "$app"
}

linux() {
  case $(uname -m) in
    x86_64 | amd64) ;;
    *) stop "The Linux download is for 64-bit Intel and AMD computers. You can build Relay yourself: https://github.com/eli-manning/relay#build-it-yourself" ;;
  esac
  curl -fsSL "$from/latest-linux.yml" -o "$tmp/list" || stop "Couldn't reach GitHub. Check your connection and try again."
  if command -v apt-get >/dev/null && command -v dpkg >/dev/null; then kind=deb; else kind=AppImage; fi
  file=$(sed -n "s/^ *- url: \(Relay-[A-Za-z0-9._-]*\.$kind\)\$/\1/p" "$tmp/list" | head -n 1)
  [ -n "$file" ] || stop "No Linux download was found."
  want=$(grep -A1 "url: $file\$" "$tmp/list" | sed -n 's/^ *sha512: //p' | head -n 1 | base64 -d | od -An -v -tx1 | tr -d ' \n')
  say "Downloading $file..."
  get "$from/$file" "$tmp/$file"
  [ "$(sha512sum "$tmp/$file" | cut -d' ' -f1)" = "$want" ] || stop "The download doesn't match the release, so it was not installed. Try again."
  if [ $kind = deb ]; then
    chmod 755 "$tmp"
    if [ "$(id -u)" = 0 ]; then root=; else root=sudo; say "Installing needs your password."; fi
    $root apt-get install -y "$tmp/$file" || stop "The install didn't finish. If it says packages can't be found, run: sudo apt-get update"
    say "Relay is installed. Open it from your apps, or run: relay-interview"
  else
    bin=$HOME/.local/bin; apps=${XDG_DATA_HOME:-$HOME/.local/share}/applications
    mkdir -p "$bin" "$apps"
    chmod 755 "$tmp/$file"; mv "$tmp/$file" "$bin/Relay.AppImage"
    printf '[Desktop Entry]\nType=Application\nName=Relay\nComment=Practice job interviews out loud\nExec="%s" %%U\nCategories=Education;\nTerminal=false\n' "$bin/Relay.AppImage" > "$apps/relay-interview.desktop"
    say "Relay is installed. Open it from your apps, or run: $bin/Relay.AppImage"
  fi
}

clean() {
  hdiutil detach -quiet "$tmp/disk" 2>/dev/null || true
  # Only ever the folder mktemp made for this run.
  rm -rf -- "${tmp:?}"
}

# Everything is read before anything runs, so a dropped connection can't run half of this.
main() {
  command -v curl >/dev/null || stop "This needs curl."
  tmp=$(mktemp -d); [ -d "$tmp" ] || stop "Couldn't make a temporary folder."
  trap clean EXIT; trap 'exit 1' INT TERM
  case $(uname -s) in
    Darwin) mac ;;
    Linux) linux ;;
    *) stop "On Windows, use the PowerShell command at https://github.com/eli-manning/relay#install" ;;
  esac
}
main
