const BASE = 'http://127.0.0.1:9333';

let pendingId = null;
let pendingResolve = null;
let pendingTimer = null;

async function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

function wsConnect(url) {
  return new Promise((resolve, reject) => {
    const sock = new WebSocket(url);
    const to = setTimeout(() => { try { sock.close(); } catch {} reject(new Error('ws timeout')); }, 8000);
    sock.onopen = () => { clearTimeout(to); resolve({ sock }); };
    sock.onerror = (e) => { clearTimeout(to); reject(new Error('ws err ' + JSON.stringify(e))); };
    sock.onmessage = (ev) => {
      let d = null;
      try { d = JSON.parse(ev.data); } catch (e2) { return; }
      if (d.id && d.id === pendingId) {
        clearTimeout(pendingTimer);
        const res = pendingResolve;
        pendingId = null;
        res(d);
      }
    };
  });
}

function send({ sock }, id, method, params) {
  return new Promise((resolve, reject) => {
    pendingId = id;
    pendingResolve = resolve;
    pendingTimer = setTimeout(() => reject(new Error('cmd timeout ' + method)), 8000);
    sock.send(JSON.stringify({ id, method, params }));
  });
}

function evalExpr(sock, id, expr) {
  return send({ sock }, id, 'Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }).then(r => {
    if (r.error) throw new Error('eval err ' + JSON.stringify(r.error));
    return r.result && r.result.result && r.result.result.value;
  });
}

async function main() {
  let list = null;
  for (let i = 0; i < 20; i++) {
    try { list = await (await fetch(BASE + '/json/list')).json(); break; } catch { await sleep(250); }
  }
  if (!list) throw new Error('CDP nunca subiu');
  let page = null;
  for (let i = 0; i < 40 && !page; i++) {
    page = list.find(t => t.type === 'page' && !/popup|projection|remote|devtools/i.test(t.url || '') && !(t.url || '').startsWith('data:'));
    if (!page) { await sleep(250); try { list = await (await fetch(BASE + '/json/list')).json(); } catch {} }
  }
  if (!page) throw new Error('página principal nunca subiu');
  console.log('TARGET', page && page.url);
  const { sock } = await wsConnect(page.webSocketDebuggerUrl);
  await send({ sock }, 2, 'Runtime.enable');
  await send({ sock }, 3, 'Page.enable');

  const t0 = Date.now();
  let ready = false;
  let readyAtPerf = null;
  while (Date.now() - t0 < 25000) {
    const r = await evalExpr(sock, 4, `(() => {
      const body = document.querySelector('.app-frame__body');
      const kids = body ? [...body.children].filter(c => !(c.className || '').includes('starting-overlay')).length : 0;
      return { ready: kids >= 1, perfNow: Math.round(performance.now()), done: window.__PIANO_BOOT_DONE__ ?? null };
    })()`);
    if (r) { readyAtPerf = r.done ?? r.perfNow; if (r.ready) { ready = true; break; } }
    await sleep(150);
  }
  const msToShell = readyAtPerf != null ? readyAtPerf : (Date.now() - t0);

  await sleep(2500);
  await send({ sock }, 5, 'HeapProfiler.enable');
  await send({ sock }, 6, 'HeapProfiler.collectGarbage');
  await sleep(300);
  const heap = await evalExpr(sock, 7, `performance.memory ? performance.memory.usedJSHeapSize : 0`);
  const heapMB = Math.round((heap || 0) / 1048576);

  const paint = await evalExpr(sock, 8, `(() => {
    const nav = performance.getEntriesByType('navigation')[0] || {};
    const fp = performance.getEntriesByType('paint').find(e => e.name === 'first-paint');
    const fcp = performance.getEntriesByType('paint').find(e => e.name === 'first-contentful-paint');
    return { domContentLoaded: Math.round(nav.domContentLoadedEventEnd || 0), loadEvent: Math.round(nav.loadEventEnd || 0), firstPaint: fp ? Math.round(fp.startTime) : null, firstContentfulPaint: fcp ? Math.round(fcp.startTime) : null };
  })()`);

  console.log(JSON.stringify({ ok: true, msToShell, heapMB, paint }));
  try { sock.close(); } catch {}
  process.exit(0);
}

main().catch(e => { console.log('PROBE_ERR ' + e.message); process.exit(1); });