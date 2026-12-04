#!/usr/bin/env python3
"""Download CC0 Poly Haven assets (1k) into game/assets/{models,textures,hdri}. Uses curl (urllib gets 403).
usage: polyhaven_fetch.py"""
import json, os, subprocess, sys
ROOT = '/opt/data/projects/warzone/game/assets'
API = 'https://api.polyhaven.com/files/'

def sh(*a):
    return subprocess.run(a, capture_output=True, text=True)

def get_json(asset):
    r = sh('curl', '-s', '-m', '60', API + asset)
    try:
        return json.loads(r.stdout)
    except Exception:
        return None

def dl(url, dest):
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    if os.path.exists(dest) and os.path.getsize(dest) > 100:
        return True
    r = sh('curl', '-sL', '-m', '300', '-o', dest, '-w', '%{http_code}', url)
    ok = r.stdout.strip() == '200' and os.path.getsize(dest) > 100
    if not ok:
        print('  FAIL', url, r.stdout); 
        if os.path.exists(dest): os.remove(dest)
    return ok

MODELS = ['concrete_road_barrier', 'concrete_road_barrier_02', 'Barrel_01', 'barrel_03', 'wooden_military_crate', 'old_military_crate',
          'metal_jerrycan_green', 'propane_tank', 'portable_generator', 'flood_lights', 'street_lamp_01', 'security_light', 'old_tyre',
          'modular_chainlink_fence', 'modular_factory_facade', 'modular_urban_apartments_facade', 'modular_electricity_poles', 'large_iron_gate',
          'hand_truck', 'trashbag', 'metal_trash_can', 'vintage_radio_transceiver', 'cement_bag', 'barrel_stove', 'medical_box', 'covered_car',
          'rusted_wheel_rim_01', 'ammo_box', 'metal_jerrycan', 'rollershutter_door']
TEXTURES = ['asphalt_02', 'damaged_concrete_floor', 'concrete_debris', 'dirty_concrete', 'broken_brick_wall', 'factory_brick', 'corrugated_iron',
            'burned_ground_01', 'cracked_concrete_wall', 'concrete_floor_damaged_01', 'rust_coarse_01', 'rusty_metal_02']
HDRIS = ['sunset_jhbcentral']

def main():
    for m in MODELS:
        d = get_json(m)
        if not d or 'gltf' not in d:
            print('skip model', m); continue
        g = d['gltf'].get('1k', {}).get('gltf')
        if not g: print('no 1k', m); continue
        base = f'{ROOT}/models/ph/{m}/'
        ok = dl(g['url'], base + os.path.basename(g['url']))
        for rel, inc in g.get('include', {}).items():
            ok = dl(inc['url'], base + rel) and ok
        print('model', m, 'ok' if ok else 'PARTIAL')
    for t in TEXTURES:
        d = get_json(t)
        if not d: print('skip tex', t); continue
        got = []
        for key, name in (('Diffuse', 'diff'), ('nor_gl', 'nor'), ('arm', 'arm')):
            e = d.get(key, {}).get('1k', {}).get('jpg')
            if e and dl(e['url'], f'{ROOT}/textures/ph/{t}_{name}.jpg'): got.append(name)
        print('tex', t, got)
    for h in HDRIS:
        d = get_json(h)
        if not d: print('skip hdri', h); continue
        for res in ('2k',):
            e = d['hdri'][res]['hdr']
            print('hdri', h, res, dl(e['url'], f'{ROOT}/hdri/{h}_{res}.hdr'))

main()
