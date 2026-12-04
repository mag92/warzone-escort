import json,struct,subprocess,sys,os,glob
G='/opt/data/cache/gt/node_modules/.bin/gltf-transform'
SRC='/opt/data/cache/scratch/phglb'; OUT='/opt/data/projects/warzone/game/assets/models/props'
os.makedirs(OUT,exist_ok=True)
TARGET={'default':6000,'modular_factory_facade':16000,'modular_urban_apartments_facade':16000,'modular_electricity_poles':8000,'modular_chainlink_fence':5000,'flood_lights':7000,'covered_car':14000,'vintage_radio_transceiver':5000,'large_iron_gate':8000}
TEX={'default':512,'modular_factory_facade':1024,'modular_urban_apartments_facade':1024,'covered_car':1024}
def tris(p):
    d=open(p,'rb').read(); l=struct.unpack('<I',d[12:16])[0]; j=json.loads(d[20:20+l]); n=0
    for m in j['meshes']:
        for pr in m['primitives']:
            n+=j['accessors'][pr['indices']]['count']//3 if 'indices' in pr else 0
    return n
for f in sorted(glob.glob(SRC+'/*.glb')):
    n=os.path.basename(f)[:-4]; t=tris(f); tgt=TARGET.get(n,TARGET['default']); ts=TEX.get(n,TEX['default'])
    cur=f
    sh=lambda *a: subprocess.run(a,capture_output=True,text=True)
    if t>tgt:
        sh(G,'weld',cur,'/tmp/_w.glb'); r=sh(G,'simplify','/tmp/_w.glb','/tmp/_s.glb','--ratio',str(round(tgt/t,4)),'--error','0.02'); cur='/tmp/_s.glb' if os.path.exists('/tmp/_s.glb') else cur
    sh(G,'resize',cur,'/tmp/_r.glb','--width',str(ts),'--height',str(ts))
    r=sh(G,'webp','/tmp/_r.glb',f'{OUT}/{n}.glb','--quality','82')
    if not os.path.exists(f'{OUT}/{n}.glb'): sh('cp','/tmp/_r.glb',f'{OUT}/{n}.glb')
    for x in ('/tmp/_w.glb','/tmp/_s.glb','/tmp/_r.glb'):
        if os.path.exists(x): os.remove(x)
    print(n,t,'->',tris(f'{OUT}/{n}.glb'),os.path.getsize(f'{OUT}/{n}.glb')//1024,'KB',flush=True)
