#!/opt/data/cache/pwvenv/bin/python
"""qa_final.py QUALITY [scale] — capture the final screenshot set in local headless Chromium (SwiftShader).
Disables the page's own rAF loop after ready (it renders faster than SwiftShader can consume and blocks the page)."""
import os, sys, time, json
os.environ['PLAYWRIGHT_BROWSERS_PATH'] = '/opt/data/cache/pw-browsers'
from playwright.sync_api import sync_playwright
OUT = '/opt/data/projects/warzone/screenshots/final/'
os.makedirs(OUT, exist_ok=True)
BOT = open('/opt/data/projects/warzone/agents/bot.js').read()
quality = sys.argv[1] if len(sys.argv) > 1 else 'medium'
W = 'http://localhost:8765/index.html'
logs = []

def load(p, url, god=True):
    pg = p.new_page(viewport={'width': 1280, 'height': 720})
    pg.on('console', lambda m: logs.append(m.type + ': ' + m.text[:160]) if m.type == 'error' else None)
    pg.on('pageerror', lambda e: logs.append('PAGEERROR ' + str(e)[:200]))
    pg.goto(url, wait_until='load', timeout=120000)
    pg.wait_for_function('window.__gameReady === true', timeout=240000)
    pg.evaluate('window.requestAnimationFrame = () => 0')
    pg.evaluate(BOT)
    return pg

def snap(pg, name, wait=800):
    pg.evaluate('__snap()'); pg.wait_for_timeout(wait)
    pg.screenshot(path=OUT + name + '.png', timeout=240000); print('saved', name, flush=True)

def q(pg, n): return json.loads(pg.evaluate(f'__runq({n})'))

def near(pg): return pg.evaluate('Math.min(...__game.enemies.active.filter(e=>e.hp>0).map(e=>Math.hypot(e.root.position.x-__game.player.pos.x,e.root.position.z-__game.player.pos.z)),99)')

def showcard(pg):
    pg.evaluate("""(()=>{const e=document.querySelector('.wz-end'); if(!e) return; e.style.transition='none'; e.style.animation='none'; e.style.opacity='1';})()""")

with sync_playwright() as p:
    b = p.chromium.launch(channel=os.environ.get('CHAN') or None, args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'])
    # 1 title (not autostarted)
    pg = b.new_page(viewport={'width': 1280, 'height': 720}); pg.goto(f'{W}?seed=5&quality={quality}', wait_until='load', timeout=120000)
    pg.wait_for_function('window.__gameReady === true', timeout=240000); pg.wait_for_timeout(3000)
    pg.evaluate('window.requestAnimationFrame = () => 0'); pg.evaluate('__game.step(1)'); pg.wait_for_timeout(800)
    pg.screenshot(path=OUT + '01_title.png', timeout=240000); print('saved title', flush=True); pg.close()
    # 2 spawn / 3 escort in progress
    pg = load(b, f'{W}?autostart=1&god=1&seed=21&paused=1&quality={quality}')
    pg.evaluate("window.__bot=()=>{const G=__game; const a=G.ally.root.position,p=G.player; const o=p.aimRay().origin; p.yaw=Math.atan2(-(a.x-o.x),-(a.z-o.z)); p.pitch=0.02; G.input.fire=false;}")
    q(pg, 2); snap(pg, '02_spawn')
    q(pg, 420); snap(pg, '03_escort_street')
    pg.evaluate(BOT); pg.evaluate('window.__range=14')
    # 4 firefight (close-ish) + 5 hold/kneel threat
    got = 0
    for i in range(500):
        r = q(pg, 20)
        n = near(pg); ks = pg.evaluate('__game.ally.kneelAmt')
        if got == 0 and (n < 16 or ks > 0.8) and r['en'] >= 2:
            q(pg, 6); snap(pg, '04_firefight'); got = 1; last = r['t']
        if got == 1 and r['t'] > last + 6 and r['en'] >= 1 and ks > 0.6:
            q(pg, 4); snap(pg, '05_rookie_under_threat'); got = 2
        if got >= 2 or r['ph'] != 'playing': break
    print('fight', r, got, flush=True); pg.close()
    # 6 boss
    pg = load(b, f'{W}?autostart=1&god=1&seed=33&paused=1&quality={quality}')
    pg.evaluate('window.__range=45; __game.skipToLoader()')
    for i in range(30):
        r = q(pg, 40)
        if i >= 4 and pg.evaluate("(__game.state.bossWarn||'').indexOf('EXPOSED')>=0"): break
    snap(pg, '06_boss'); pg.close()
    # 7 win (full non-god clear) / 8 lose
    pg = load(b, f'{W}?autostart=1&god=0&seed=11&paused=1&quality={quality}')
    pg.evaluate('window.__range=30')
    t0 = time.time()
    for i in range(600):
        r = q(pg, 200)
        if r['ph'] != 'playing' or time.time() - t0 > 900: break
    print('clear', r, flush=True)
    pg.evaluate('__game.step(1)'); showcard(pg); snap(pg, '07_victory', 1500); pg.close()
    pg = load(b, f'{W}?autostart=1&god=0&seed=11&paused=1&quality={quality}')
    pg.evaluate('__game.step(1)'); q(pg, 60); pg.evaluate('__game.player.takeDamage(1000)'); q(pg, 90); pg.evaluate('__game.step(60)')
    showcard(pg); snap(pg, '08_defeat', 1500); pg.close()
    print('ERRORS', logs[:10])
    b.close()
