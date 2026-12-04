#!/bin/bash
# starts Xvfb :99 (patched xkb path) if not running, plus the two Blender MCP instances if their ports are closed
. /opt/data/cache/aptu/env.sh
ln -sfn /opt/data/cache/aptu/sysroot/usr/bin /tmp/xb
pgrep -f "Xvfb.patched :99" >/dev/null || (nohup /opt/data/cache/aptu/Xvfb.patched :99 -screen 0 1920x1080x24 -nolisten tcp -xkbdir $S/usr/share/X11/xkb >/dev/null 2>&1 &)
sleep 2
for p in 9876 9877; do
  (echo > /dev/tcp/127.0.0.1/$p) 2>/dev/null || (DISPLAY=:99 BLENDER_MCP_PORT=$p nohup /opt/data/toolchain/blender/blender-4.2.5-linux-x64/blender --python /opt/data/toolchain/blender-mcp/startup_mcp.py >/opt/data/cache/scratch/blender_$p.log 2>&1 &)
done
