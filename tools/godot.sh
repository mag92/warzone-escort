#!/bin/bash
# godot.sh <args...>  — run Godot 4.4.1 under the virtual display with software Vulkan (lavapipe). Display :99 must be running (tools/start_display.sh).
. /opt/data/cache/aptu/env.sh
export DISPLAY=:99 VK_ICD_FILENAMES=/opt/data/cache/aptu/lvp_icd.json
exec /opt/data/toolchain/godot/Godot_v4.4.1-stable_linux.x86_64 "$@" 2> >(grep -vE "ALSA|libpulse|audio_driver|dummy driver|audio_server" >&2)
