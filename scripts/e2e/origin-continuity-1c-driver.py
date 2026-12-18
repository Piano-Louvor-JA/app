import subprocess, sys, os, json, time, urllib.request, socket, shutil
import websocket
app, out, label = sys.argv[1:4]
cdp = 9444 if label == "seed" else 9445
env = dict(os.environ)
cmd = ["xvfb-run","-a","-s","-screen 0 1280x800x24","node_modules/electron/dist/electron",".","--no-sandbox",f"--remote-debugging-port={cdp}"]
log = open(f"{out}/electron-{label}.log","w")
p = subprocess.Popen(cmd, cwd=app, env=env, stdout=log, stderr=subprocess.STDOUT, start_new_session=True)
def targets():
    try: return json.load(urllib.request.urlopen(f"http://127.0.0.1:{cdp}/json", timeout=2))
    except Exception: return []
main=None
for _ in range(90):
    time.sleep(1)
    ts=[t for t in targets() if t.get("type")=="page" and "lang=" in t.get("url","")]
    if ts: main=ts[0]; break
if not main:
    print("NO_MAIN_TARGET"); os.killpg(p.pid,15); sys.exit(4)
ws = websocket.create_connection(main["webSocketDebuggerUrl"], timeout=20)
def ev(expr):
    ws.send(json.dumps({"id":1,"method":"Runtime.evaluate","params":{"expression":expr,"returnByValue":True,"awaitPromise":True}}))
    while True:
        m=json.loads(ws.recv())
        if m.get("id")==1: return m["result"]["result"].get("value")
time.sleep(3)
if label=="seed":
    js = """(async()=>{
      const db = await new Promise((res,rej)=>{const r=indexedDB.open('louvorja-workspace-cache',1);r.onupgradeneeded=()=>{if(!r.result.objectStoreNames.contains('records'))r.result.createObjectStore('records')};r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)});
      await new Promise((res,rej)=>{const tx=db.transaction('records','readwrite');tx.objectStore('records').put({marker:'CATALOGO-1C'},'db:test:seed1c');tx.oncomplete=res;tx.onerror=()=>rej(tx.error)});
      localStorage.setItem('seed1c_pref','PREF-1C');
      return JSON.stringify({origin:location.origin,seeded:true});
    })()"""
else:
    js = """(async()=>{
      const db = await new Promise((res,rej)=>{const r=indexedDB.open('louvorja-workspace-cache',1);r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)});
      const val = db.objectStoreNames.contains('records') ? await new Promise(res=>{const q=db.transaction('records','readonly').objectStore('records').get('db:test:seed1c');q.onsuccess=()=>res(q.result??null)}) : 'NO_STORE';
      return JSON.stringify({origin:location.origin,idb:val,pref:localStorage.getItem('seed1c_pref')});
    })()"""
res = ev(js)
print(f"{label.upper()}_RESULT", res)
time.sleep(6)  # flush leveldb (localStorage commit ~5s)
phases = ev("typeof window.louvorja")
ws.close()
os.killpg(p.pid, 15)
try: p.wait(15)
except Exception: os.killpg(p.pid, 9)
