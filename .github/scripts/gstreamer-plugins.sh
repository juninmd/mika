#!/usr/bin/env bash
# GStreamer plugins the Linux AppImage needs for sound, microphone and media in WebKitGTK (issue #286).
#   gstreamer-plugins.sh stage <dir>            copies them out of the system, for GSTREAMER_PLUGINS_DIR
#   gstreamer-plugins.sh check <file.AppImage>  fails if the package came out without one of them
# AppRun points GStreamer at the AppImage's OWN plugin folder and ignores the system's: a plugin missing
# there is missing for every user. A list, not the whole system folder: the rest of the "good" set drags in
# terminal, camera and CD libraries the app never uses, two of them (gpm, slang) under the GPL.
set -euo pipefail

PLUGINS=(
  coreelements app typefindfunctions playback autodetect pulseaudio alsa volume
  audioconvert audioresample audiorate audiomixer audiofx interleave level audiotestsrc
  audioparsers wavparse mpg123 ogg vorbis opus flac matroska isomp4 id3demux encoding gio
  videoconvertscale videorate videofilter vpx pbtypes
)

stage() {
  local target="${1:?missing the target folder}" source
  source="${GSTREAMER_SYSTEM_DIR:-/usr/lib/$(uname -m)-linux-gnu/gstreamer-1.0}"
  mkdir -p "$target"
  for plugin in "${PLUGINS[@]}"; do cp "$source/libgst$plugin.so" "$target/"; done
}

check() {
  local appimage work missing=0
  appimage="$(readlink -f "${1:?missing the AppImage}")"
  work="$(mktemp -d)"
  trap 'rm -rf "$work"' RETURN
  (cd "$work" && "$appimage" --appimage-extract 'usr/lib/gstreamer-1.0/*' >/dev/null)
  for plugin in "${PLUGINS[@]}"; do
    [ -f "$work/squashfs-root/usr/lib/gstreamer-1.0/libgst$plugin.so" ] && continue
    echo "::error::GStreamer plugin \"$plugin\" is not in the AppImage: sound or microphone broken on Linux."
    missing=1
  done
  return "$missing"
}

case "${1:-}" in
  stage | check) "$@" ;;
  *) echo "usage: $0 stage <dir> | check <file.AppImage>" >&2; exit 2 ;;
esac
