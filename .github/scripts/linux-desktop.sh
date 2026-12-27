#!/usr/bin/env bash
# Runs a command inside a small but real Linux desktop: display, window manager, compositor, sound output and a
# default browser. Call it under dbus-run-session (the accessibility bus hangs from the session bus).
set -euo pipefail

# The E2E app then sees the real menu, not the one with a pretend calculator.
export MIKA_E2E_REAL_DESKTOP=1
export DISPLAY="${DISPLAY:-:97}" XDG_SESSION_TYPE=x11
export XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-$(mktemp -d)}"
unset WAYLAND_DISPLAY
chmod 700 "$XDG_RUNTIME_DIR"
pids=()
trap 'kill "${pids[@]}" 2>/dev/null || true' EXIT

Xvfb "$DISPLAY" -screen 0 1280x800x24 -nolisten tcp >/dev/null 2>&1 & pids+=($!)
for _ in $(seq 50); do xdpyinfo >/dev/null 2>&1 && break; sleep 0.1; done
xsetroot -solid '#312e81' || true
openbox >/dev/null 2>&1 & pids+=($!)
# Without a compositor, as no real desktop is today, the transparent windows of Mika are black boxes.
picom --backend xrender >/dev/null 2>&1 & pids+=($!)
pulseaudio --daemonize=no --exit-idle-time=-1 -n -L module-native-protocol-unix \
  -L 'module-null-sink sink_name=speakers' >/dev/null 2>&1 & pids+=($!)
for _ in $(seq 50); do pactl info >/dev/null 2>&1 && break; sleep 0.1; done

if [[ -n "${DESKTOP_BROWSER:-}" ]]; then
  apps="$HOME/.local/share/applications"
  mkdir -p "$apps"
  printf '[Desktop Entry]\nType=Application\nName=Browser\nExec=%s %%U\nMimeType=x-scheme-handler/http;x-scheme-handler/https;text/html;\n' \
    "$DESKTOP_BROWSER" > "$apps/mika-e2e-browser.desktop"
  xdg-mime default mika-e2e-browser.desktop x-scheme-handler/http x-scheme-handler/https
fi
"$@"
