#!/opt/data/cache/pwvenv/bin/python
"""qa_shots.py — local headless Chromium (SwiftShader) QA driver. usage: qa_shots.py <scene> [quality]
scenes: spawn | fight | boss | win | lose | title | all"""
import os, sys, time, json
os.environ['PLAYWRIGHT_BROWSERS_PATH'] = '/opt/data/cache/pw-browsers'
from playwright.sync_api import sync_playwright
OUT = '/opt/data/projects/warzone/screenshots/raw/'
BOT = open('/opt/data/projects/warzone/agents/bot.js').read()
scene = sys.argv[1] if len(sys.argv) > 1 else 'spawn'
quality = sys.argv[2] if len(sys.argv) > 2 else 'high'
scale = sys.argv[3] if len(sys.argv) > 3 else None

def run():
    with sync_playwright() as p:
        b = p.chromium.launch(channel=os.environ.get('CHAN') or None, args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl', '--no-sandbox'])
        pg = b.new_page(viewport={'width': 1280, 'height': 720})
        logs = []
        pg.on('console', lambda m: logs.append(m.type + ': ' + m.text[:200]) if m.type in ('error', 'warning') else None)
        pg.on('pageerror', lambda e: logs.append('PAGEERROR ' + str(e)[:300]))
        url = f'http://localhost:8765/index.html?autostart=1&god=1&seed=21&paused=1&quality={quality}' + (f'&scale={scale}' if scale else '')
        t0 = time.time(); pg.goto(url, wait_until='load', timeout=120000)
        pg.wait_for_function('window.__gameReady === true', timeout=180000)
        print('ready in', round(time.time() - t0, 1), 's', flush=True)
        pg.evaluate(BOT)
        def q(n): return json.loads(pg.evaluate(f'__runq({n})'))
        def snap(name):
            pg.evaluate('__snap()'); pg.wait_for_timeout(int(os.environ.get('SNAPWAIT','500')))
            pg.screenshot(path=OUT + name + '.png', timeout=240000); print('saved', name, flush=True)
        if scene in ('spawn', 'all'):
            q(20); snap('q_spawn')
        if scene in ('fight', 'all'):
            pg.evaluate('window.__range=14')
            for i in range(400):
                r = q(30)
                near = pg.evaluate('Math.min(...__game.enemies.active.filter(e=>e.hp>0).map(e=>Math.hypot(e.root.position.x-__game.player.pos.x,e.root.position.z-__game.player.pos.z)),99)')
                if i % 20 == 0: print(i, r['t'], r['wp'], r['en'], round(near,1), flush=True)
                if near < 11: break
            print(r, near); q(8); snap('q_fight')
        print('LOGS', logs[:12])
        print('stats', pg.evaluate('JSON.stringify(__game.stats())')[:300])
        b.close()
run()
