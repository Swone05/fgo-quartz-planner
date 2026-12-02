import { setTimeout as sleep } from 'node:timers/promises';
const PORT = Number(process.env.CDP_PORT || 9232);
const BASE = process.env.BASE_URL || 'http://127.0.0.1:8787/';
let ws, nextId = 1; const pending = new Map();
const send = (method, params = {}) => { const id = nextId++; ws.send(JSON.stringify({ id, method, params })); return new Promise((res, rej) => pending.set(id, { res, rej })); };
const evaluate = async (expression) => { const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.text + ' ' + (r.exceptionDetails.exception?.description || '')); return r.result?.value; };
async function waitFor(expr, timeout = 20000) { const t = Date.now(); while (Date.now() - t < timeout) { try { if (await evaluate(expr)) return true; } catch {} await sleep(300); } return false; }

const list = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
const page = list.find((t) => t.type === 'page' && t.url.includes(new URL(BASE).host));
ws = new WebSocket(page.webSocketDebuggerUrl);
ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { const { res, rej } = pending.get(m.id); pending.delete(m.id); m.error ? rej(new Error(m.error.message)) : res(m.result); } };
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
await send('Runtime.enable');
await waitFor('document.readyState === "complete"');
await sleep(10000); // 等目录加载（CN/JP basic 导出约 1MB）

const queries = ['王姐', '蛾子', 'yaolan', '小野小町', '花咲翁'];
const out = {};
for (const q of queries) {
  await evaluate(`(() => { document.querySelector('#btnServant').click(); const i=document.querySelector('#svtSearch'); i.value=${JSON.stringify(q)}; document.querySelector('#btnSearch').click(); })()`);
  await sleep(2500);
  out[q] = await evaluate(`[...document.querySelectorAll('#svtResults .result-row')].slice(0,3).map(r=>({text:r.innerText.replace(/\\n/g,' | '), region:r.dataset.region, id:r.dataset.pick}))`);
}

// 点击日服先行结果，验证能载入
await evaluate(`(() => { document.querySelector('#btnServant').click(); const i=document.querySelector('#svtSearch'); i.value='花咲翁'; document.querySelector('#btnSearch').click(); })()`);
await sleep(2500);
await evaluate(`document.querySelector('#svtResults .result-row')?.click()`);
const jpLoaded = await waitFor('document.querySelector("#heroName").textContent.includes("花咲")', 20000);
out.jp = {
  loaded: jpLoaded,
  hero: await evaluate('document.querySelector("#heroName").textContent'),
  source: await evaluate('document.querySelector("#heroSource").textContent'),
  note: await evaluate('document.querySelector("#heroNote").textContent.slice(0,80)'),
  materials: await evaluate('document.querySelectorAll("#matTable .mat-row").length'),
};

// 链接检查（回到默认摩根页刷新）
await send('Page.navigate', { url: BASE });
await sleep(8000);
out.links = await evaluate(`(() => ({
  banner: document.querySelector('.banner-title a')?.href || '',
  mini: document.querySelector('.mini-banner .name a')?.href || '',
  hero: document.querySelector('#heroLink')?.href || '',
  material: document.querySelector('#matTable .mat-name')?.href || '',
  farm: document.querySelector('#matTable .farm-cell a')?.href || '',
}))()`);

console.log(JSON.stringify(out, null, 2));
ws.close();
