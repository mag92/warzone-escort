#!/opt/data/cache/pwvenv/bin/python
import os, sys, json
os.environ['PLAYWRIGHT_BROWSERS_PATH'] = '/opt/data/cache/pw-browsers'
from playwright.sync_api import sync_playwright
OUT = '/opt/data/projects/warzone/screenshots/final/'
BOT = open('/opt/data/projects/warzone/agents/bot.js').read()
q = sys.argv[1] if len(sys.argv) > 1 else 'high'
with sync_playwright() as p:
    b = p.chromium.launch(args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'])
    pg = b.new_page(viewport={'width': 1280, 'height': 720})
    logs = []; pg.on('console', lambda m: logs.append(m.text[:140]) if m.type in ('error', 'warning') and 'GPU stall' not in m.text else None)
    pg.goto(f'http://localhost:8765/index.html?autostart=1&god=1&seed=21&paused=1&quality={q}', wait_until='load', timeout=120000)
    pg.wait_for_function('window.__gameReady === true', timeout=240000)
    pg.evaluate('window.requestAnimationFrame = () => 0'); pg.evaluate(BOT)
    pg.evaluate("window.__bot=()=>{const G=__game; const a=G.ally.root.position,p=G.player; const o=p.aimRay().origin; p.yaw=Math.atan2(-(a.x-o.x),-(a.z-o.z)); p.pitch=0.02; G.input.fire=false;}")
    pg.evaluate('__runq(300)')
    pg.evaluate('__snap()'); pg.evaluate('__game.renderer.getContext().finish()'); pg.wait_for_timeout(2000)
    pg.screenshot(path=OUT + f'hero_{q}_spawn.png', timeout=240000)
    print(pg.evaluate('JSON.stringify(__game.stats()).slice(0,220)')); print(logs[:6]); b.close()
