#!/bin/bash
# blender.sh <args...> — run Blender 4.2.5 (MPFB extension installed) headless/with display :99. Interactive instances with MCP are already running on ports 9876 (mcp 'blender') and 9877 ('blender2').
. /opt/data/cache/aptu/env.sh
export DISPLAY=:99
exec /opt/data/toolchain/blender/blender-4.2.5-linux-x64/blender "$@" 2> >(grep -vE "ALSA" >&2)
