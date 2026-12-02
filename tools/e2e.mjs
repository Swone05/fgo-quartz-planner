// 使用 Edge headless + CDP 做一次端到端自检（搜索从者、素材、卡池、模拟）。
import { setTimeout as sleep } from 'node:timers/promises';
import fs from 'node:fs';

const PORT = Number(process.env.CDP_PORT || 9223);
const BASE = 'http://127.0.0.1:8787/';
const results = {};

async function getJSON(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`HTTP ${r.status} ${url}`);
  return r.json();
}

let ws;
let nextId = 1;
const pending = new Map();

function send(method, params = {}) {
  const id = nextId++;
  ws.send(JSON.stringify({ id, method, params }));
  return new Promise((resolve, reject) => pending.set(id, { resolve, reject }));
}

async function evalJS(expression, awaitPromise = true) {
  const r = await send('Runtime.evaluate', {
    expression, awaitPromise, returnByValue: true, userGesture: true,
  });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.text + ' ' + (r.exceptionDetails.exception?.description || ''));
  return r.result?.value;
}

async function waitFor(expression, timeout = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    try {
      if (await evalJS(expression)) return true;
    } catch { /* 页面导航中 */ }
    await sleep(250);
  }
  return false;
}

async function main() {
  // 找到页面目标
  let targets = [];
  for (let i = 0; i < 40; i++) {
    try { targets = await getJSON(`http://127.0.0.1:${PORT}/json`); } catch { /* retry */ }
    if (targets.some((t) => t.type === 'page' && t.url.includes('8787'))) break;
    await sleep(250);
  }
  const page = targets.find((t) => t.type === 'page' && t.url.includes('8787'));
  if (!page) throw new Error('未找到页面目标');

  ws = new WebSocket(page.webSocketDebuggerUrl);
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(msg.error.message));
      else resolve(msg.result);
    }
  };
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });

  await send('Runtime.enable');
  await send('Page.enable');
  results.ready = await waitFor('document.readyState === "complete"');
  results.title = await evalJS('document.title');
  results.defaultServant = await evalJS('document.querySelector("#heroName").textContent');
  results.defaultSource = await evalJS('document.querySelector("#heroSource").textContent');
  results.bannerCount = await evalJS('document.querySelectorAll(".banner-card").length');

  // 打开弹窗并搜索
  await evalJS('document.querySelector("#btnServant").click()');
  await sleep(300);
  results.modalOpen = await evalJS('!document.querySelector("#servantModal").hidden');
  await evalJS(`
    const inp = document.querySelector('#svtSearch');
    inp.value = '奥伯龙';
    inp.dispatchEvent(new Event('input', {bubbles:true}));
    document.querySelector('#btnSearch').click();
  `);
  await waitFor('document.querySelectorAll("[data-pick]").length > 0', 12000);
  results.searchCount = await evalJS('document.querySelectorAll("[data-pick]").length');
  results.searchText = await evalJS('document.querySelector("#searchStatus").textContent');

  if (results.searchCount > 0) {
    await evalJS('document.querySelector("[data-pick]").click()');
    results.loaded = await waitFor('document.querySelector("#heroName").textContent === "奥伯龙"', 18000);
    await waitFor('document.querySelectorAll(".banner-card").length > 0', 18000);
    await sleep(2500);
    results.heroName = await evalJS('document.querySelector("#heroName").textContent');
    results.heroSource = await evalJS('document.querySelector("#heroSource").textContent');
    results.materialRows = await evalJS('document.querySelectorAll("#matTable .mat-row").length');
    results.farmCells = await evalJS('document.querySelectorAll("#matTable .farm-cell").length');
    results.bannerCards = await evalJS('document.querySelectorAll(".banner-card").length');
    results.firstBanner = await evalJS('document.querySelector(".banner-title")?.textContent || ""');
  }

  // 素材页截图
  await evalJS('document.querySelector("[data-tab=materials]").click()');
  await sleep(1200);
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('e2e-materials.png', Buffer.from(shot.data, 'base64'));

  // 模拟器
  await evalJS('document.querySelector("[data-tab=sim]").click()');
  await sleep(300);
  await evalJS(`
    document.querySelector('#simPulls').value = 330;
    document.querySelector('#simRuns').value = 3000;
    document.querySelector('#btnSim').click();
  `);
  await sleep(1200);
  results.sim = await evalJS('document.querySelector("#simResult").innerText.replace(/\\n/g," | ")');

  // 素材分段视图与来源条宽度
  await evalJS('document.querySelector("[data-tab=materials]").click(); document.querySelector("[data-mat=ascension]").click()');
  await sleep(500);
  results.ascRows = await evalJS('[...document.querySelectorAll("#matTable .mat-row")].slice(0,3).map(r=>r.innerText.replace(/\\n/g," | "))');
  results.sourceWidths = await evalJS('[...document.querySelectorAll(".banner-card .source-bar i")].slice(0,6).map(i=>i.style.width)');

  // 手机尺寸截图
  await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 1200, deviceScaleFactor: 2, mobile: true });
  await evalJS('document.querySelector("[data-tab=dashboard]").click()');
  await sleep(800);
  const shot2 = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('e2e-mobile.png', Buffer.from(shot2.data, 'base64'));
  results.mobileOverflow = await evalJS('document.documentElement.scrollWidth + " / " + innerWidth');

  await evalJS('document.querySelector("[data-tab=dashboard]").click(); document.querySelector("#btnServant").click()');
  await sleep(600);
  const shot3 = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('e2e-modal.png', Buffer.from(shot3.data, 'base64'));

  console.log(JSON.stringify(results, null, 2));
  ws.close();
}

main().catch((e) => { console.error('E2E FAIL', e); process.exit(1); });
