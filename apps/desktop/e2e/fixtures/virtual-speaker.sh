#!/usr/bin/env bash
# Gives a machine without a sound card a PipeWire of its own with one virtual speaker, for the specs that play
# sound and hear it back:
#   xvfb-run -a dbus-run-session -- bash e2e/fixtures/virtual-speaker.sh pnpm exec playwright test …
# Needs the packages pipewire, wireplumber and pipewire-pulse.
set -euo pipefail

work=$(mktemp -d)
runtime="$work/runtime"
mkdir -m 700 "$runtime"
mkdir -p "$work/config/pipewire/pipewire.conf.d"
cat > "$work/config/pipewire/pipewire.conf.d/speaker.conf" <<'CONF'
context.objects = [ { factory = adapter args = {
  factory.name = support.null-audio-sink node.name = virtual-speaker node.description = virtual-speaker media.class = Audio/Sink
  audio.position = [ FL FR ] monitor.channel-volumes = true priority.session = 1000 priority.driver = 1000
} } ]
CONF

# WirePlumber 0.4 (Ubuntu 24.04) stops at its Bluetooth monitor where systemd-logind does not run, before the
# script that connects programs to the speaker.
if [ -d /usr/share/wireplumber/bluetooth.lua.d ]; then
  cp -r /usr/share/wireplumber "$work/wireplumber"
  sed -i '/bluetooth.lua/d' "$work/wireplumber/wireplumber.conf"
  export WIREPLUMBER_CONFIG_DIR="$work/wireplumber" WIREPLUMBER_DATA_DIR="$work/wireplumber"
fi

export PIPEWIRE_RUNTIME_DIR="$runtime" PULSE_RUNTIME_PATH="$runtime/pulse"
pids=()
trap 'kill "${pids[@]}" 2>/dev/null || true; rm -rf "$work"' EXIT
for server in pipewire wireplumber pipewire-pulse; do
  XDG_CONFIG_HOME="$work/config" "$server" >"$work/$server.log" 2>&1 &
  pids+=($!)
  sleep 1
done
[[ $(wpctl status) == *virtual-speaker* ]] || { cat "$work"/*.log >&2; exit 1; }

export MIKA_E2E_SPEAKER=1
"$@"
