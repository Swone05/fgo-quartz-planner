import {
  RATE_UP, PITY, pullsFrom, stonesForPulls, probAtLeastOne,
  pullsForConfidence, daysBetween, addMonths, parseTs, fmtDate, fmtInt, fmtPct,
  incomeForDays, projectedAt, farmsFromSMW, normalizeAtlasServant,
  mergeMaterials, apBudget, startOfDay, todayKey,
} from './core.js';
import {
  ROSTER, MORGAN_FALLBACK, MORGAN_BANNERS, DEFAULT_STATE, INCOME_PRESETS,
  CLASS_COLORS, SOURCES, ALIASES,
} from './data.js';

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => [...document.querySelectorAll(sel)];
const STORAGE_KEY = 'chaldea-cn-planner-v1';
const ATLAS = 'https://api.atlasacademy.io';
const MOONCELL = 'https://fgo.wiki/api.php';

const state = loadState();
let servant = null;
let rawBanners = [];
let banners = [];
let farms = {};
let plans = [];
let loadingBanners = false;

/* ---------------- 基础 ---------------- */

function loadState() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    if (!saved) return structuredClone(DEFAULT_STATE);
    return {
      ...structuredClone(DEFAULT_STATE),
      ...saved,
      assets: { ...DEFAULT_STATE.assets, ...(saved.assets || {}) },
      income: { ...DEFAULT_STATE.income, ...(saved.income || {}) },
      ap: { ...DEFAULT_STATE.ap, ...(saved.ap || {}) },
      owned: saved.owned || {},
      manualBanners: saved.manualBanners || [],
      checked: saved.checked || {},
    };
  } catch {
    return structuredClone(DEFAULT_STATE);
  }
}

let saveTimer = 0;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      const { cache, ...rest } = state;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(rest));
    } catch { /* 忽略配额错误 */ }
  }, 180);
}

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

function addDays(d, n) {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

function toast(msg, ms = 2600) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove('show'), ms);
}

function fetchJSON(url, timeout = 12000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeout);
  return fetch(url, { signal: ctrl.signal, mode: 'cors', credentials: 'omit' })
    .then((res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    })
    .finally(() => clearTimeout(timer));
}

async function mapLimit(items, limit, worker) {
  const out = new Array(items.length);
  let index = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (index < items.length) {
      const i = index++;
      out[i] = await worker(items[i], i);
    }
  });
  await Promise.all(runners);
  return out;
}

/* ---------------- 数据加载 ---------------- */

async function atlasSearch(name, region = 'CN') {
  const url = `${ATLAS}/basic/${region}/servant/search?name=${encodeURIComponent(name)}`;
  const data = await fetchJSON(url, 10000);
  return Array.isArray(data) ? data : [];
}

async function atlasServant(id, region = 'CN') {
  const data = await fetchJSON(`${ATLAS}/nice/${region}/servant/${id}`, 15000);
  const s = normalizeAtlasServant(data);
  s.region = region;
  s.rawName = data.name;
  return s;
}

const CATALOG_KEY = 'chaldea-catalog-v2';
let catalog = null;
let catalogPromise = null;

async function atlasBasic(region) {
  const data = await fetchJSON(`${ATLAS}/export/${region}/basic_servant.json`, 25000);
  return Array.isArray(data) ? data : [];
}

function addName(map, name, row) {
  const key = normName(name);
  if (key && !map.has(key)) map.set(key, row);
}

function rowFromBasic(basic, region, moon = null) {
  const baseName = basic.name || basic.overwriteName || '';
  const displayName = region === 'JP' && moon?.cn ? moon.cn : baseName;
  return {
    id: basic.id,
    region,
    displayName,
    cn: region === 'CN' ? baseName : (moon?.cn || ''),
    jp: region === 'JP' ? (basic.overwriteName || basic.name || '') : (moon?.jp || ''),
    page: moon?.page || baseName,
    className: basic.className || moon?.className || '',
    rarity: basic.rarity || moon?.rarity || 0,
    face: basic.face || '',
    overwrite: basic.overwriteName || '',
  };
}

/**
 * 全从者目录：Atlas CN/JP basic 导出 + Mooncell 中文名。
 * 不依赖 Atlas 的 name 搜索（官方名/真名不一致时会搜不到，例如妖精骑士兰斯洛特）。
 */
async function loadCatalog() {
  if (catalog) return catalog;
  if (catalogPromise) return catalogPromise;
  try {
    const cached = JSON.parse(localStorage.getItem(CATALOG_KEY) || 'null');
    if (cached?.data?.length && Date.now() - cached.at < 86400000) {
      catalog = cached.data;
      return catalog;
    }
  } catch { /* ignore */ }

  catalogPromise = (async () => {
    const [cn, jp, moon] = await Promise.all([
      atlasBasic('CN').catch(() => []),
      atlasBasic('JP').catch(() => []),
      (async () => {
        const query = '[[分类:从者]]|?中文名称|?日文名称|?稀有度|?职阶|limit=500';
        const url = `${MOONCELL}?action=ask&format=json&origin=*&query=${encodeURIComponent(query)}`;
        const json = await fetchJSON(url, 15000);
        const results = json?.query?.results || {};
        return Object.entries(results).map(([page, row]) => {
          const p = row.printouts || {};
          return {
            page,
            cn: (p['中文名称'] && p['中文名称'][0]) || page,
            jp: (p['日文名称'] && p['日文名称'][0]) || '',
            rarity: Number((p['稀有度'] && p['稀有度'][0]) || 0),
            className: (p['职阶'] && p['职阶'][0]) || '',
          };
        }).filter((x) => x.cn);
      })().catch(() => []),
    ]);

    const cnByName = new Map();
    const cnById = new Map();
    for (const b of cn) {
      cnById.set(b.id, b);
      addName(cnByName, b.name, b);
      addName(cnByName, b.overwriteName, b);
    }
    const jpByName = new Map();
    const jpById = new Map();
    for (const b of jp) {
      jpById.set(b.id, b);
      addName(jpByName, b.name, b);
      addName(jpByName, b.overwriteName, b);
    }

    const rows = [];
    const used = new Set();
    for (const m of moon) {
      const cnHit = cnByName.get(normName(m.page)) || cnByName.get(normName(m.cn));
      if (cnHit) {
        rows.push(rowFromBasic(cnHit, 'CN', m));
        used.add(`CN:${cnHit.id}`);
        continue;
      }
      const jpHit = jpByName.get(normName(m.jp)) || jpByName.get(normName(m.page));
      if (jpHit) {
        rows.push(rowFromBasic(jpHit, 'JP', m));
        used.add(`JP:${jpHit.id}`);
        continue;
      }
      // 只有 Mooncell 资料、Atlas 尚未收录的条目
      rows.push({
        id: null, region: '?', displayName: m.cn, cn: m.cn, jp: m.jp,
        page: m.page, className: m.className, rarity: m.rarity, face: '', overwrite: '',
      });
    }
    // 补上 Atlas 有、Mooncell 没匹配到的
    for (const b of cn) {
      if (!used.has(`CN:${b.id}`)) rows.push(rowFromBasic(b, 'CN'));
    }
    const cnIds = new Set(cn.map((x) => x.id));
    for (const b of jp) {
      if (!cnIds.has(b.id) && !used.has(`JP:${b.id}`)) rows.push(rowFromBasic(b, 'JP'));
    }

    const seen = new Set();
    catalog = rows.filter((r) => {
      const key = r.id ? `${r.region}:${r.id}` : `page:${r.page}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    try { localStorage.setItem(CATALOG_KEY, JSON.stringify({ at: Date.now(), data: catalog })); } catch { /* quota */ }
    return catalog;
  })().catch((err) => {
    console.warn('从者目录加载失败', err);
    return [];
  }).finally(() => { catalogPromise = null; });

  return catalogPromise;
}

function normName(s) {
  return String(s || '').toLowerCase().replace(/[\s·・ー―\-_/]/g, '');
}

/** 把「王姐 / 蛾子 / 术呆 / yaolan」展开成规范名。 */
function expandAliases(query) {
  const q = String(query || '').trim();
  const nq = normName(q);
  const terms = new Set([q]);
  for (const [alias, targets] of Object.entries(ALIASES)) {
    const na = normName(alias);
    if (!na) continue;
    if (nq === na || (nq.length >= 2 && (nq.includes(na) || na.includes(nq)))) {
      targets.forEach((t) => terms.add(t));
    }
  }
  return [...terms].filter(Boolean);
}

async function mooncellBanners(name) {
  const query = `[[分类:限时召唤]][[推荐召唤从者::${name}]]|?SummonTitleCN|?SummonStartJP|?SummonEndJP|sort=SummonStartJP|order=desc|limit=12`;
  const url = `${MOONCELL}?action=ask&format=json&origin=*&query=${encodeURIComponent(query)}`;
  const json = await fetchJSON(url, 12000);
  const results = json?.query?.results || {};
  return Object.entries(results).map(([title, row]) => {
    const p = row.printouts || {};
    return {
      title: (p.SummonTitleCN && p.SummonTitleCN[0]) || title,
      page: title,
      start: p.SummonStartJP?.[0]?.timestamp,
      end: p.SummonEndJP?.[0]?.timestamp,
    };
  }).filter((b) => b.start);
}

async function mooncellFarm(material) {
  const query = `[[${material}]]|?道具一览关卡`;
  const url = `${MOONCELL}?action=ask&format=json&origin=*&query=${encodeURIComponent(query)}`;
  const json = await fetchJSON(url, 10000);
  const row = json?.query?.results?.[material];
  return farmsFromSMW(row?.printouts?.['道具一览关卡']);
}

function projectBanners(raw) {
  const now = new Date();
  const cutoff = addDays(startOfDay(now), -5);
  const list = (raw || []).map((b) => ({
    ...b,
    cnStart: addMonths(parseTs(b.start), state.offsetMonths),
    cnEnd: addMonths(parseTs(b.end), state.offsetMonths),
    manual: false,
    url: b.page ? `https://fgo.wiki/w/${encodeURIComponent(b.page)}` : (b.url || ''),
  }));
  const manual = (state.manualBanners || []).map((m) => {
    const start = new Date(`${m.date}T00:00:00`);
    return {
      title: m.title || '手动目标卡池',
      cnStart: start,
      cnEnd: addDays(start, 7),
      manual: true,
    };
  });
  return [...list, ...manual]
    .filter((b) => b.cnStart && b.cnEnd && b.cnEnd >= cutoff)
    .sort((a, b) => a.cnStart - b.cnStart)
    .slice(0, 8);
}

function buildPlans() {
  const now = new Date();
  plans = banners.map((b) => {
    const proj = projectedAt(
      state.income, now, b.cnStart,
      state.assets.stones, state.assets.tickets, state.assets.extra,
    );
    proj.sources = [
      { key: 'current', label: '现有圣晶石', color: '#94a3b8', stones: state.assets.stones, tickets: 0 },
      ...proj.sources.filter((s) => s.stones > 0 || s.tickets > 0),
    ];
    const need = pullsForConfidence(state.confidence ?? 0.9, state.assets.pity);
    const needStones = stonesForPulls(need, proj.tickets);
    const gap = Math.max(0, needStones - proj.stones);
    const chance = probAtLeastOne(proj.pulls, state.assets.pity);
    return { ...b, proj, need, needStones, gap, chance };
  });
}

/* ---------------- 渲染 ---------------- */

function renderAll() {
  buildPlans();
  renderHeader();
  renderDashboard();
  renderBanners();
  renderQuartzSummary();
  renderMaterials();
  renderAP();
  renderSim();
  renderSources();
}

function renderHeader() {
  const face = servant?.face || MORGAN_FALLBACK.face;
  const name = servant?.displayName || servant?.name || state.servantName || '选择从者';
  $('#topFace').src = face;
  $('#topName').textContent = name;
}

function setTab(name) {
  $$('.tab').forEach((t) => t.classList.toggle('is-active', t.dataset.tab === name));
  $$('.view').forEach((v) => v.classList.toggle('is-active', v.dataset.view === name));
  if (name === 'dashboard') renderDashboard();
  if (name === 'quartz') { renderBanners(); renderQuartzSummary(); }
  if (name === 'materials') renderMaterials();
  if (name === 'ap') renderAP();
  if (name === 'sim') renderSim();
  history.replaceState(null, '', `#${name}`);
}

function renderDashboard() {
  buildPlans();
  const s = servant || MORGAN_FALLBACK;
  const displayName = s.displayName || s.name;
  $('#heroFace').src = s.face;
  $('#heroName').textContent = displayName;
  $('#heroClass').textContent = s.classLabel || s.className || '—';
  $('#heroRarity').textContent = '★'.repeat(s.rarity || 5);
  $('#heroSource').textContent = s.region === 'JP'
    ? 'Atlas JP · 国服未实装'
    : s.source === 'snapshot' ? '内置快照' : 'Atlas 实时';
  $('#heroOffset').textContent = `千里眼 +${state.offsetMonths} 月`;
  $('#heroNote').textContent = s.region === 'JP'
    ? '该从者国服尚未实装：素材为日服数据（日文素材名），卡池按千里眼偏移推算，供提前攒石参考。'
    : s.source === 'snapshot'
      ? '当前使用内置摩根数据。联机后可搜索任意从者，素材与卡池会自动更新。'
      : '已从 Atlas 读取从者数据，卡池与素材效率来自 Mooncell。';
  const link = $('#heroLink');
  if (link) {
    link.href = `https://fgo.wiki/w/${encodeURIComponent(displayName)}`;
    link.hidden = false;
  }

  const nearest = plans[0];
  if (nearest) {
    $('#metricDays').textContent = `${Math.max(0, nearest.proj.days)} 天`;
    $('#metricBanner').textContent = fmtDate(nearest.cnStart);
    $('#metricStones').textContent = fmtInt(nearest.proj.stones);
    $('#metricPulls').textContent = `${fmtInt(nearest.proj.pulls)} 抽`;
    $('#metricChance').textContent = fmtPct(nearest.chance);
    $('#metricChanceNote').textContent = `${nearest.proj.tickets} 呼符 · 保底 ${PITY - state.assets.pity} 抽`;
    $('#metricChance').style.color = nearest.chance >= 0.9 ? 'var(--green)'
      : nearest.chance >= 0.5 ? 'var(--gold)' : 'var(--red)';
  } else {
    $('#metricDays').textContent = '—';
    $('#metricBanner').textContent = loadingBanners ? '读取卡池中' : '可手动添加';
    $('#metricStones').textContent = '—';
    $('#metricPulls').textContent = '—';
    $('#metricChance').textContent = '—';
    $('#metricChanceNote').textContent = '单 UP 0.8%';
    $('#metricChance').style.color = '';
  }

  renderChart();
  renderMiniBanners();
  renderDashMaterials();
  renderTips();
}

function renderChart() {
  const svg = $('#stoneChart');
  const now = new Date();
  const target = plans[0] ? plans[0].cnStart : addDays(now, 60);
  const totalDays = Math.max(1, daysBetween(now, target));
  const steps = 8;
  const points = [];
  for (let i = 0; i <= steps; i++) {
    const d = addDays(now, (totalDays * i) / steps);
    const p = projectedAt(state.income, now, d,
      state.assets.stones, state.assets.tickets, state.assets.extra);
    points.push({ d, stones: p.stones });
  }
  const targetStones = plans[0] ? plans[0].needStones : 0;
  const maxY = Math.max(100, ...points.map((p) => p.stones), targetStones);
  const pad = { l: 46, r: 14, t: 14, b: 26 };
  const w = 640, h = 240;
  const x = (i) => pad.l + (i / steps) * (w - pad.l - pad.r);
  const y = (v) => h - pad.b - (v / (maxY * 1.08)) * (h - pad.t - pad.b);

  const path = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(p.stones).toFixed(1)}`).join(' ');
  const area = `${path} L${x(steps).toFixed(1)},${h - pad.b} L${x(0).toFixed(1)},${h - pad.b} Z`;

  const grid = [0, 0.25, 0.5, 0.75, 1].map((f) => {
    const yy = y(maxY * f);
    return `<line x1="${pad.l}" y1="${yy.toFixed(1)}" x2="${w - pad.r}" y2="${yy.toFixed(1)}" stroke="rgba(110,168,255,.1)" />
      <text x="${pad.l - 8}" y="${(yy + 3).toFixed(1)}" fill="#667f9f" font-size="9" text-anchor="end">${fmtInt(maxY * f)}</text>`;
  }).join('');

  const targetLine = targetStones > 0 ? `
    <line x1="${pad.l}" y1="${y(targetStones).toFixed(1)}" x2="${w - pad.r}" y2="${y(targetStones).toFixed(1)}"
      stroke="rgba(232,197,106,.75)" stroke-dasharray="5 5" />
    <text x="${w - pad.r}" y="${(y(targetStones) - 6).toFixed(1)}" fill="#e8c56a" font-size="9" text-anchor="end">
      ${fmtPct(state.confidence ?? 0.9)} 需求 ${fmtInt(targetStones)} 石
    </text>` : '';

  svg.innerHTML = `
    <defs>
      <linearGradient id="areaFill" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#38bdf8" stop-opacity=".35"/>
        <stop offset="100%" stop-color="#2563eb" stop-opacity="0"/>
      </linearGradient>
      <linearGradient id="lineStroke" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stop-color="#2563eb"/><stop offset="100%" stop-color="#6ee7f9"/>
      </linearGradient>
    </defs>
    ${grid}
    ${targetLine}
    <path d="${area}" fill="url(#areaFill)"/>
    <path d="${path}" fill="none" stroke="url(#lineStroke)" stroke-width="2.4" stroke-linejoin="round"/>
    <circle cx="${x(steps)}" cy="${y(points[steps].stones)}" r="4.5" fill="#6ee7f9"/>
    <text x="${x(steps) - 4}" y="${y(points[steps].stones) - 9}" fill="#dff6ff" font-size="10" text-anchor="end">${fmtInt(points[steps].stones)} 石</text>
    <text x="${pad.l}" y="${h - 6}" fill="#667f9f" font-size="9">${fmtDate(now)}</text>
    <text x="${w - pad.r}" y="${h - 6}" fill="#667f9f" font-size="9" text-anchor="end">${fmtDate(target)}</text>
  `;

  const legend = [...new Set((plans[0]?.proj.sources || []).map((s) => s.key))];
  const sourceLegend = legend.map((key) => {
    const src = plans[0].proj.sources.find((s) => s.key === key);
    return `<span><i style="background:${src.color}"></i>${esc(src.label)} ${fmtInt(src.stones)}</span>`;
  }).join('');
  $('#sourceLegend').innerHTML = sourceLegend
    + `<span><i style="background:#e8c56a"></i>目标所需</span>`;
  $('#chartHint').textContent = plans[0]
    ? `到 ${fmtDate(plans[0].cnStart)} · 共 ${plans[0].proj.days} 天`
    : '未来 60 天';
}

function renderMiniBanners() {
  const el = $('#dashBanners');
  if (!plans.length) {
    el.innerHTML = `<div class="empty">暂无千里眼卡池。可在「攒石」页手动添加目标日期。</div>`;
    return;
  }
  el.innerHTML = plans.slice(0, 4).map((p) => `
    <div class="mini-banner">
      <span class="date">${fmtDate(p.cnStart)}</span>
      <span class="name" title="${esc(p.title)}">${p.url ? `<a href="${esc(p.url)}" target="_blank" rel="noreferrer noopener">${esc(p.title)}</a>` : esc(p.title)}</span>
      <span class="p">${fmtPct(p.chance)}</span>
    </div>`).join('');
}

function renderDashMaterials() {
  const el = $('#dashMaterials');
  if (!servant) { el.innerHTML = `<div class="empty">选择从者后显示</div>`; return; }
  const rows = [
    { label: '灵基再临', kind: 'ascension' },
    { label: '技能 310', kind: 'skills' },
  ];
  const totals = completion('ascension');
  el.innerHTML = rows.map((r) => {
    const pct = completion(r.kind);
    return `<div class="progress-row">
      <span>${r.label}</span>
      <span class="bar"><i style="width:${(pct * 100).toFixed(1)}%"></i></span>
      <b>${(pct * 100).toFixed(0)}%</b>
    </div>`;
  }).join('') + `
    <div class="source-list-inline" style="margin-top:2px">
      <span>合计完成度 <b>${(totals * 100).toFixed(0)}%</b></span>
      <span>QP 需求 <b>${fmtInt((servant.qp?.ascension || 0) + (servant.qp?.skills || 0))}</b></span>
    </div>`;
}

function completion(kind) {
  const items = servant?.[kind] || [];
  let need = 0, have = 0;
  for (const item of items) {
    need += item.amount;
    have += Math.min(item.amount, Number(state.owned[item.name] || 0));
  }
  return need ? have / need : 0;
}

function renderTips() {
  const tips = [];
  if (plans[0]) {
    tips.push(`距离「${plans[0].title}」还有 <b>${plans[0].proj.days}</b> 天，按当前收入可攒 <b>${fmtInt(plans[0].proj.stones)}</b> 石（${plans[0].proj.pulls} 抽）。`);
    if (plans[0].chance < 0.9) {
      tips.push(`该池至少一宝概率 <b>${fmtPct(plans[0].chance)}</b>；想达到 90% 还差 <b>${fmtInt(plans[0].gap)}</b> 石。`);
    } else {
      tips.push(`该池已超过 90% 把握，可以留一部分石头给后面的卡池。`);
    }
  } else {
    tips.push('还没有目标卡池：先选从者，或在「攒石」页手动填写预计日期。');
  }
  const expensive = materialRows().filter((m) => m.deficit > 0 && m.ap > 0).sort((a, b) => b.ap - a.ap)[0];
  if (expensive) tips.push(`素材缺口最大的是 <b>${esc(expensive.name)}</b>，约需 <b>${fmtInt(expensive.ap)}</b> AP，建议优先活动商店兑换。`);
  tips.push('AP 每 5 分钟恢复 1 点，睡前清到上限以下，避免自然溢出。');
  $('#dailyTips').innerHTML = tips.map((t) => `<li>${t}</li>`).join('');
}

function renderBanners() {
  buildPlans();
  const el = $('#bannerList');
  if (loadingBanners) {
    el.innerHTML = `<div class="empty"><span class="loading">正在读取千里眼卡池…</span></div>`;
    return;
  }
  if (!plans.length) {
    el.innerHTML = `<div class="empty">没有找到未来卡池。可手动添加目标，或检查从者名是否与 Mooncell 页面一致。</div>`;
    return;
  }
  el.innerHTML = plans.map((p, i) => {
    const cls = p.chance >= 0.9 ? 'ok' : p.chance >= 0.5 ? 'mid' : 'low';
    const soon = p.proj.days <= 30 && p.proj.days >= 0;
    const segments = p.proj.sources.map((s) => {
      const pct = p.proj.stones ? (s.stones / p.proj.stones) * 100 : 0;
      return `<i style="width:${pct.toFixed(2)}%;background:${s.color}" title="${esc(s.label)} ${fmtInt(s.stones)}"></i>`;
    }).join('');
    const chips = p.proj.sources.filter((s) => s.stones > 0).map((s) =>
      `<span><i style="background:${s.color}"></i>${esc(s.label)} <b>${fmtInt(s.stones)}</b></span>`).join('');
    const pityText = state.assets.pity > 0 ? ` · 保底计数 ${state.assets.pity}` : '';
    return `
      <article class="banner-card ${soon ? 'soon' : ''}">
        <div>
          <div class="banner-title">${p.url ? `<a href="${esc(p.url)}" target="_blank" rel="noreferrer noopener">${esc(p.title)} <span class="ext">↗</span></a>` : esc(p.title)}</div>
          <div class="banner-meta">
            <span>国服预计 <b>${fmtDate(p.cnStart)}</b> ~ ${fmtDate(p.cnEnd)}</span>
            <span>${p.proj.days >= 0 ? `还有 <b>${p.proj.days}</b> 天` : '已开始'}</span>
            <span>可抽 <b>${fmtInt(p.proj.pulls)}</b> 次</span>
            ${p.manual ? '<span>手动目标</span>' : ''}
          </div>
          <div class="source-bar">${segments}</div>
          <div class="source-legend">${chips}</div>
          <div class="source-list-inline" style="margin-top:8px">
            <span>现有 <b>${fmtInt(state.assets.stones)}</b> 石</span>
            <span>呼符 <b>${fmtInt(p.proj.tickets)}</b></span>
            <span>共 <b>${fmtInt(p.proj.stones)}</b> 石</span>
            <span>${fmtPct(state.confidence ?? 0.9)} 需 <b>${fmtInt(p.need)}</b> 抽 / ${fmtInt(p.needStones)} 石${pityText}</span>
          </div>
        </div>
        <div class="banner-side">
          <span class="big-chance ${cls}">${fmtPct(p.chance)}</span>
          <small>至少获得 1 张 UP 五星</small>
          <div class="prob-track"><i style="width:${(p.chance * 100).toFixed(1)}%"></i></div>
          <small>${p.gap > 0 ? `距 ${fmtPct(state.confidence ?? 0.9)} 把握还差 ${fmtInt(p.gap)} 石` : '已满足目标把握'}</small>
          <small>天井还差 ${PITY - state.assets.pity} 抽</small>
          ${p.manual ? `<button class="link" data-remove-manual="${i}" type="button" style="text-align:left">删除此目标</button>` : ''}
        </div>
      </article>`;
  }).join('');
}

function renderQuartzSummary() {
  buildPlans();
  const el = $('#quartzSummary');
  const p = plans[0];
  if (!p) {
    el.innerHTML = `<div class="empty">选择从者并读取卡池后，这里会给出攒石结论。</div>`;
    return;
  }
  const conf = state.confidence ?? 0.9;
  const monthly = incomeForDays(state.income, 30.4375, 0);
  const need = pullsForConfidence(conf, state.assets.pity);
  const gapPulls = Math.max(0, need - p.proj.pulls);
  el.innerHTML = `
    <div class="summary-grid">
      <div class="summary-item"><span>最近卡池</span><strong>${fmtDate(p.cnStart)}</strong></div>
      <div class="summary-item"><span>届时圣晶石</span><strong>${fmtInt(p.proj.stones)}</strong></div>
      <div class="summary-item"><span>可抽次数</span><strong>${fmtInt(p.proj.pulls)}</strong></div>
      <div class="summary-item"><span>至少一宝</span><strong>${fmtPct(p.chance)}</strong></div>
    </div>
    <p>按当前收入（约 <b>${fmtInt(monthly.stones)}</b> 石 + <b>${fmtInt(monthly.tickets)}</b> 呼符 / 月），到「${esc(p.title)}」预计可攒
      <b>${fmtInt(p.proj.stones)}</b> 石、<b>${fmtInt(p.proj.tickets)}</b> 张呼符，合计 <b>${fmtInt(p.proj.pulls)}</b> 抽，
      至少出一张 UP 五星的概率为 <b>${fmtPct(p.chance)}</b>。</p>
    <p>若目标是 <b>${fmtPct(conf)}</b> 把握，需要 <b>${fmtInt(p.need)}</b> 抽（约 <b>${fmtInt(p.needStones)}</b> 石）；
      ${gapPulls > 0 ? `目前还差 <b>${fmtInt(gapPulls)}</b> 抽 / <b>${fmtInt(p.gap)}</b> 石。` : `<b>已经够了</b>，剩余资源可以留给后续卡池。`}</p>
    <p class="hint">多个卡池是独立测算，不能把同一批石头重复计算；请以最近的目标为主要参考。</p>
  `;
}

function materialRows() {
  if (!servant) return [];
  const merged = mergeMaterials(servant);
  return merged.map((m) => {
    const owned = Number(state.owned[m.name] || 0);
    const deficit = Math.max(0, m.amount - owned);
    const farm = (farms[m.name] || [])[0];
    const ap = farm && deficit > 0 ? Math.round(deficit * farm.apPerDrop) : 0;
    return { ...m, owned, deficit, farm, ap };
  }).sort((a, b) => (b.ap - a.ap) || (b.deficit - a.deficit));
}

function renderMaterials() {
  buildPlans();
  const el = $('#matTable');
  if (!servant) {
    el.innerHTML = `<div class="empty">选择从者后显示素材。</div>`;
    $('#matServantName').textContent = '选择从者后，列出灵基再临与技能 310 的全部素材。';
    return;
  }
  const matName = servant.displayName || servant.name;
  $('#matServantName').textContent = `${matName} · ${servant.classLabel} · 灵基再临 + 技能 310（含 ${fmtInt((servant.qp?.ascension || 0) + (servant.qp?.skills || 0))} QP）${servant.region === 'JP' ? ' · 日服数据，素材名为日文' : ''}`;

  const tab = state.matTab || 'all';
  $$('#matTab button').forEach((b) => b.classList.toggle('is-active', b.dataset.mat === tab));
  const rows = materialRows().map((m) => {
    const amount = tab === 'all' ? m.amount : (m[tab] || 0);
    const deficit = Math.max(0, amount - m.owned);
    const ap = m.farm && deficit > 0 ? Math.round(deficit * m.farm.apPerDrop) : 0;
    return { ...m, amount, deficit, ap };
  }).filter((m) => tab === 'all' || m[tab] > 0);
  if (!rows.length) {
    el.innerHTML = `<div class="empty">这个分类没有素材。</div>`;
  } else {
    el.innerHTML = rows.map((m) => {
      const alts = (farms[m.name] || []).length;
      const wikiHref = servant.region === 'JP'
        ? `https://fgo.wiki/w/特殊:搜索?search=${encodeURIComponent(m.name)}`
        : `https://fgo.wiki/w/${encodeURIComponent(m.name)}`;
      const farmHtml = m.farm
        ? `<b>${esc(m.farm.chapter)} · ${esc(m.farm.spot)}</b><br>${m.farm.url
          ? `<a href="${esc(m.farm.url)}" target="_blank" rel="noreferrer noopener">${esc(m.farm.quest)}</a>`
          : esc(m.farm.quest)} <span class="ap">(${m.farm.apPerDrop} AP/个 · ${m.farm.rate}%)</span>${alts > 1 ? `<span class="hint"> · 另 ${alts - 1} 个备选</span>` : ''}`
        : `<span class="farm-none">${servant.region === 'JP' ? '国服未实装，日文素材暂未匹配效率；' : '未找到效率数据，'}<a href="${wikiHref}" target="_blank" rel="noreferrer noopener">在 Mooncell 查询</a></span>`;
      return `<div class="mat-row">
        <a class="mat-name" href="${wikiHref}" target="_blank" rel="noreferrer noopener" title="打开 Mooncell 素材页">
          ${m.icon ? `<img src="${esc(m.icon)}" alt="" loading="lazy" onerror="this.style.visibility='hidden'">` : ''}
          <span>${esc(m.name)}</span>
        </a>
        <span class="num need" data-label="需求">${fmtInt(m.amount)}</span>
        <span class="owned" data-label="已有"><input type="number" min="0" step="1" value="${m.owned}" data-owned="${esc(m.name)}" aria-label="${esc(m.name)} 已有数量"></span>
        <span class="num deficit ${m.deficit === 0 ? 'zero' : ''}" data-label="缺口">${m.deficit === 0 ? '✓' : fmtInt(m.deficit)}</span>
        <div class="farm-cell">${farmHtml}</div>
        <span class="ap-cell" data-label="预计 AP">${m.ap ? fmtInt(m.ap) : '—'}</span>
      </div>`;
    }).join('');
  }
  renderMaterialStats();
  renderMaterialSummary();
}

function renderMaterialStats() {
  if (!servant) return;
  const rows = materialRows();
  const total = rows.reduce((s, m) => s + m.amount, 0);
  const ap = rows.reduce((s, m) => s + m.ap, 0);
  $('#statKinds').textContent = rows.length;
  $('#statTotal').textContent = fmtInt(total);
  $('#statAP').textContent = fmtInt(ap);
}

function renderMaterialSummary() {
  const rows = materialRows();
  const ap = rows.reduce((s, m) => s + m.ap, 0);
  const days = ap / 288;
  const missingFarm = rows.filter((m) => m.deficit > 0 && !m.farm).length;
  const top = rows.filter((m) => m.deficit > 0 && m.ap > 0).slice(0, 3);
  $('#matSummary').innerHTML = `
    <p>灵基 + 技能 310 共需 <b>${fmtInt(rows.reduce((s, m) => s + m.amount, 0))}</b> 份素材；
      按当前最高效 Free 本折算，缺口约 <b>${fmtInt(ap)}</b> AP，相当于 <b>${days.toFixed(1)}</b> 天自回体。</p>
    ${top.length ? `<p>最耗体力的三项：${top.map((m) => `<b>${esc(m.name)}</b>（${fmtInt(m.ap)} AP）`).join('、')}。</p>` : ''}
    <p>活动商店通常比 Free 本更划算：金色素材、传承结晶、新素材优先换；铜素材可等 AP 减半或长草期再补。
      当前活动与兑换列表见 <a href="https://fgo.wiki/w/%E6%B4%BB%E5%8A%A8%E4%B8%80%E8%A7%88" target="_blank" rel="noreferrer noopener">Mooncell 活动一览</a>。</p>
    ${missingFarm ? `<p class="hint">${missingFarm} 项素材未匹配到效率数据（可能是新素材或 Mooncell 数据缺失），已按 0 AP 处理，请手动估算。</p>` : ''}
  `;
}

function apDays() {
  const target = plans[0]?.cnStart;
  if (!target) return 30;
  return Math.max(0, daysBetween(new Date(), target));
}

function renderAP() {
  buildPlans();
  const days = apDays();
  const budget = apBudget(state.ap, days);
  const rows = materialRows();
  const need = rows.reduce((s, m) => s + m.ap, 0);
  const gap = need - budget.total;
  const applesNeeded = gap > 0 ? Math.ceil(gap / Math.max(1, budget.cap || state.ap.cap)) : 0;

  $('#apDeadline').textContent = plans[0]
    ? `目标：${fmtDate(plans[0].cnStart)} · ${days} 天`
    : '未设置卡池，按 30 天估算';

  $('#apSummary').innerHTML = `
    <div class="ap-kpi"><span>目标前自然 AP</span><strong>${fmtInt(budget.natural)}</strong></div>
    <div class="ap-kpi"><span>苹果折算 AP</span><strong>${fmtInt(budget.apples)}</strong></div>
    <div class="ap-kpi"><span>当前 AP</span><strong>${fmtInt(budget.current)}</strong></div>
    <div class="ap-kpi"><span>总可用 AP</span><strong>${fmtInt(budget.total)}</strong></div>
    <div class="ap-kpi wide ${gap > 0 ? 'bad' : 'ok'}">
      <span>素材需求 ${fmtInt(need)} AP · ${gap > 0 ? '缺口' : '盈余'} ${fmtInt(Math.abs(gap))} AP</span>
      <strong>${gap > 0 ? `还需约 ${applesNeeded} 管 AP（金苹果）` : '按当前库存可以刷完'}</strong>
    </div>
  `;

  const top = rows.filter((m) => m.deficit > 0 && m.ap > 0).slice(0, 3);
  const alloc = top.map((m) => {
    const share = need > 0 ? m.ap / need : 0;
    const apDay = 288 * share;
    const runs = m.farm && m.farm.apPerRun > 0 ? Math.max(1, Math.round(apDay / m.farm.apPerRun)) : 0;
    return `${esc(m.name)} ${Math.round(apDay)} AP/天${runs ? `（约 ${runs} 次）` : ''}`;
  }).join(' · ');
  $('#apSummary').insertAdjacentHTML('beforeend', `
    <div class="ap-kpi wide"><span>每日自回体分配</span><strong>${alloc || '—'}</strong></div>
  `);

  const el = $('#apSchedule');
  const active = rows.filter((m) => m.deficit > 0);
  if (!active.length) {
    el.innerHTML = `<div class="empty">没有素材缺口，或尚未选择从者。</div>`;
    return;
  }
  el.innerHTML = active.map((m) => {
    const dayNeed = m.ap / 288;
    const perDay = days > 0 ? m.deficit / days : m.deficit;
    const stateCls = m.ap === 0 ? '' : dayNeed <= days ? 'ok' : (dayNeed <= days * 1.5 ? 'warn' : 'bad');
    const stateText = m.ap === 0 ? '缺效率数据' : dayNeed <= days ? '来得及' : dayNeed <= days * 1.5 ? '偏紧' : '来不及';
    return `<div class="ap-row">
      <div class="mat-name">
        ${m.icon ? `<img src="${esc(m.icon)}" alt="" loading="lazy" onerror="this.style.visibility='hidden'">` : ''}
        <span>${esc(m.name)}</span>
      </div>
      <span class="num" data-label="缺口">${fmtInt(m.deficit)}</span>
      <span class="num" data-label="预计 AP">${m.ap ? fmtInt(m.ap) : '—'}</span>
      <span class="num" data-label="自回体">${m.ap ? dayNeed.toFixed(1) : '—'}</span>
      <span class="num" data-label="每日">${m.ap && days > 0 ? `${perDay.toFixed(1)} / 天` : '—'}</span>
      <span>${stateCls ? `<span class="status-pill ${stateCls}">${stateText}</span>` : `<span class="hint">${stateText}</span>`}</span>
    </div>`;
  }).join('');
}

function renderSim() {
  // 初始化输入不覆盖用户输入
  const pulls = $('#simPulls');
  if (pulls && !pulls.dataset.bound) {
    pulls.dataset.bound = '1';
    pulls.value = Math.max(1, plans[0]?.proj.pulls || 200);
  }
}

function runSimulation() {
  const maxPulls = Math.max(1, Math.min(990, Number($('#simPulls').value) || 200));
  const startPity = Math.max(0, Math.min(329, Number($('#simPity').value) || 0));
  const runs = Math.max(100, Math.min(20000, Number($('#simRuns').value) || 5000));
  let hits = 0, sum = 0;
  const buckets = new Array(20).fill(0);

  for (let r = 0; r < runs; r++) {
    let pity = startPity;
    let got = 0;
    for (let i = 1; i <= maxPulls; i++) {
      pity++;
      if (pity >= PITY || Math.random() < RATE_UP) { got = i; break; }
    }
    if (got) {
      hits++;
      sum += got;
      const idx = Math.min(19, Math.floor(((got - 1) / maxPulls) * 20));
      buckets[idx]++;
    }
  }
  const avg = hits ? sum / hits : 0;
  const p = hits / runs;
  $('#simResult').innerHTML = `
    <div class="sim-kpi"><span>至少一宝</span><strong>${fmtPct(p)}</strong></div>
    <div class="sim-kpi"><span>平均出货抽数</span><strong>${avg ? avg.toFixed(1) : '—'}</strong></div>
    <div class="sim-kpi"><span>计划抽数</span><strong>${maxPulls}</strong></div>
    <div class="sim-kpi"><span>天井触发</span><strong>${startPity + maxPulls >= PITY ? '是' : '否'}</strong></div>
    <div class="sim-kpi" style="grid-column:1/-1"><span>折算圣晶石</span><strong>${fmtInt(maxPulls * 3)}</strong></div>
  `;
  const maxBucket = Math.max(...buckets, 1);
  $('#simChart').innerHTML = buckets.map((n, i) => {
    const label = `${Math.floor((i / 20) * maxPulls) + 1}-${Math.floor(((i + 1) / 20) * maxPulls)} 抽`;
    return `<div class="sim-bar" style="height:${Math.max(2, (n / maxBucket) * 100)}%" title="${label}：${n} 次"></div>`;
  }).join('');
}

/* ---------------- 从者加载 ---------------- */

function applyServant(s) {
  servant = s;
  state.servantName = s.displayName || s.name;
  state.servantRegion = s.region || 'CN';
  state.confidence = state.confidence ?? 0.9;
  state.servantCache = { data: s, at: Date.now() };
  save();
  renderHeader();
  renderDashboard();
  renderMaterials();
  renderAP();
}

async function loadServantById(id, nameHint = '', region = 'CN') {
  closeModal();
  toast('正在读取从者数据…');
  try {
    const s = await atlasServant(id, region);
    s.displayName = nameHint || s.name;
    applyServant(s);
    toast(`已载入 ${s.displayName}`);
    await loadBanners(s.displayName);
    await loadFarms(s);
  } catch (err) {
    console.warn(err);
    if (nameHint === '摩根' || !nameHint) {
      useFallback();
      toast('Atlas 连接失败，已切换到内置摩根数据');
    } else {
      toast('从者数据读取失败，请稍后重试');
    }
  }
}

async function loadServantByName(name) {
  try {
    const cat = await loadCatalog();
    const hit = cat.find((x) => normName(x.displayName) === normName(name) || normName(x.cn) === normName(name))
      || rankCatalog(cat, expandAliases(name))[0];
    if (hit?.id) { await loadServantById(hit.id, hit.displayName, hit.region); return; }
    const list = await atlasSearch(name, 'CN');
    if (!list.length) { toast('没有找到这个从者，试试更完整的名字'); return; }
    const exact = list.find((x) => x.name === name) || list[0];
    await loadServantById(exact.id, exact.name, 'CN');
  } catch (err) {
    console.warn(err);
    if (name === '摩根') { useFallback(); toast('Atlas 连接失败，使用内置摩根数据'); }
    else toast('搜索失败，请检查网络');
  }
}

async function refreshMorgan() {
  try {
    const s = await atlasServant(704000);
    if (state.servantName !== '摩根') return;
    applyServant(s);
    await loadBanners('摩根');
    await loadFarms(s);
  } catch (err) {
    console.warn('Atlas 刷新失败，继续使用内置数据', err);
  }
}

function useFallback() {
  const s = structuredClone(MORGAN_FALLBACK);
  s.displayName = s.name;
  s.region = 'CN';
  applyServant(s);
  rawBanners = MORGAN_BANNERS;
  banners = projectBanners(rawBanners);
  loadFarms(MORGAN_FALLBACK);
  renderAll();
}

async function loadBanners(name) {
  loadingBanners = true;
  renderBanners();
  try {
    const raw = await mooncellBanners(name);
    rawBanners = raw.length ? raw : (name === '摩根' ? MORGAN_BANNERS : []);
    banners = projectBanners(rawBanners);
  } catch (err) {
    console.warn(err);
    rawBanners = name === '摩根' ? MORGAN_BANNERS : [];
    banners = projectBanners(rawBanners);
    if (banners.length) toast('Mooncell 连接失败，卡池使用内置快照');
    else toast('卡池数据获取失败，可在攒石页手动添加');
  } finally {
    loadingBanners = false;
    renderBanners();
    renderDashboard();
    renderQuartzSummary();
    renderAP();
  }
}

async function loadFarms(s) {
  if (!s) return;
  const names = [...new Set([...(s.ascension || []), ...(s.skills || [])].map((m) => m.name))];
  const cached = state.farmCache || {};
  const today = todayKey();
  await mapLimit(names, 4, async (name) => {
    if (cached[name]?.date === today) { farms[name] = cached[name].data; return; }
    try {
      farms[name] = await mooncellFarm(name);
      cached[name] = { date: today, data: farms[name] };
    } catch { farms[name] = farms[name] || []; }
  });
  state.farmCache = cached;
  save();
  renderMaterials();
  renderAP();
  renderDashboard();
}

/* ---------------- 从者弹窗 ---------------- */

function openModal() {
  $('#servantModal').hidden = false;
  renderRoster();
  setTimeout(() => $('#svtSearch').focus(), 40);
}

function closeModal() {
  $('#servantModal').hidden = true;
}

function renderRoster() {
  $('#rosterChips').innerHTML = ROSTER.map((n) => `<button type="button" data-roster="${esc(n)}">${esc(n)}</button>`).join('');
}

function rankCatalog(rows, terms) {
  const normTerms = terms.map(normName).filter(Boolean);
  const out = [];
  for (const s of rows) {
    const names = [s.displayName, s.cn, s.jp, s.page, s.overwrite].filter(Boolean).map(normName);
    let score = 99;
    for (const t of normTerms) {
      if (!t) continue;
      for (const n of names) {
        if (n === t) score = Math.min(score, 0);
        else if (n.startsWith(t)) score = Math.min(score, 1);
        else if (t.length >= 2 && n.includes(t)) score = Math.min(score, 2);
      }
    }
    if (score < 99) out.push({ ...s, score });
  }
  out.sort((a, b) => a.score - b.score || (b.rarity || 0) - (a.rarity || 0) || a.displayName.length - b.displayName.length);
  const seen = new Set();
  return out.filter((x) => {
    const key = x.id ? `${x.region}:${x.id}` : `page:${x.page}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

async function searchServants() {
  const q = $('#svtSearch').value.trim();
  if (!q) return;
  const status = $('#searchStatus');
  const results = $('#svtResults');
  status.innerHTML = '<span class="loading">搜索中…（含国服未实装从者）</span>';
  results.innerHTML = '';
  const terms = expandAliases(q);
  try {
    const cat = await loadCatalog();
    let rows = cat.length ? rankCatalog(cat, terms).slice(0, 10) : [];
    if (!rows.length) {
      const [cn, jp] = await Promise.all([
        atlasSearch(q, 'CN').catch(() => []),
        atlasSearch(q, 'JP').catch(() => []),
      ]);
      rows = [
        ...cn.map((s) => ({ ...s, region: 'CN', displayName: s.name })),
        ...jp.map((s) => ({ ...s, region: 'JP', displayName: s.overwriteName || s.name })),
      ];
    }
    if (!rows.length) {
      status.textContent = '没有结果。支持中文名、外号、简称和拼音，例如：王姐 / 蛾子 / 妖兰 / 术呆 / yaolan。';
      return;
    }
    status.textContent = `找到 ${rows.length} 位从者（含国服未实装），点击载入：`;
    results.innerHTML = rows.map((s) => {
      const region = s.region || 'CN';
      const badge = region === 'JP' ? '日服先行' : region === 'CN' ? '国服' : '仅资料';
      const cls = String(s.className || '').toUpperCase();
      const sub = [cls, '★'.repeat(s.rarity || 5)].filter(Boolean).join(' · ');
      const altName = s.overwrite && normName(s.overwrite) !== normName(s.displayName)
        ? s.overwrite
        : (s.jp && normName(s.jp) !== normName(s.displayName) ? s.jp : '');
      return `
      <button class="result-row" type="button" data-pick="${s.id || ''}" data-name="${esc(s.displayName || s.name)}" data-region="${region}">
        <img src="${esc(s.face || '')}" alt="" loading="lazy" onerror="this.style.visibility='hidden'">
        <span class="r-main">
          <span class="r-name">${esc(s.displayName || s.name)}
            <span class="region-badge ${region === 'JP' ? 'jp' : region === 'CN' ? 'cn' : 'none'}">${badge}</span>
          </span>
          <span class="r-meta">${esc(sub)}${altName ? ` · ${esc(altName)}` : ''}${!s.id ? ' · 暂无游戏数据' : ''}</span>
        </span>
      </button>`;
    }).join('');
  } catch (err) {
    console.warn(err);
    status.textContent = 'Atlas / Mooncell 连接失败。可点击下方「使用内置摩根数据」继续。';
  }
}

/* ---------------- 输入 ---------------- */

function bindInputs() {
  const bindNum = (sel, obj, key, after) => {
    const el = $(sel);
    if (!el) return;
    el.addEventListener('input', () => {
      const v = Math.max(0, Number(el.value) || 0);
      obj[key] = v;
      save();
      after?.();
    });
  };

  bindNum('#stones', state.assets, 'stones', refreshPlans);
  bindNum('#tickets', state.assets, 'tickets', refreshPlans);
  bindNum('#paid', state.assets, 'paid', refreshPlans);
  bindNum('#pity', state.assets, 'pity', refreshPlans);
  bindNum('#extra', state.assets, 'extra', refreshPlans);

  $$('[data-income]').forEach((el) => {
    el.addEventListener('input', () => {
      state.income[el.dataset.income] = Math.max(0, Number(el.value) || 0);
      save();
      refreshPlans();
      renderIncomeTotal();
    });
  });

  $$('#incomePreset button').forEach((btn) => {
    btn.addEventListener('click', () => {
      const preset = INCOME_PRESETS[btn.dataset.preset];
      if (!preset) return;
      state.income = { ...DEFAULT_STATE.income, ...preset };
      delete state.income.label;
      syncInputs();
      save();
      refreshPlans();
    });
  });

  $('#offset').addEventListener('change', () => {
    state.offsetMonths = Number($('#offset').value) || 0;
    banners = projectBanners(rawBanners);
    save();
    refreshPlans();
  });

  $('#confidence')?.addEventListener('change', () => {
    state.confidence = Number($('#confidence').value) || 0.9;
    save();
    refreshPlans();
  });

  ['apCurrent', 'apCap', 'gold', 'silver', 'bronze'].forEach((id) => {
    const el = $(`#${id}`);
    if (!el) return;
    el.addEventListener('input', () => {
      const key = { apCurrent: 'current', apCap: 'cap', gold: 'gold', silver: 'silver', bronze: 'bronze' }[id];
      state.ap[key] = Math.max(id === 'apCap' ? 1 : 0, Number(el.value) || 0);
      save();
      renderAP();
    });
  });

  $('#matTab').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-mat]');
    if (!btn) return;
    state.matTab = btn.dataset.mat;
    $$('#matTab button').forEach((b) => b.classList.toggle('is-active', b === btn));
    save();
    renderMaterials();
  });

  $('#matTable').addEventListener('change', (e) => {
    const input = e.target.closest('input[data-owned]');
    if (!input) return;
    state.owned[input.dataset.owned] = Math.max(0, Number(input.value) || 0);
    save();
    renderMaterials();
    renderAP();
    renderDashboard();
  });

  $('#bannerList').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-remove-manual]');
    if (!btn) return;
    const idx = Number(btn.dataset.removeManual);
    const target = plans[idx];
    if (!target?.manual) return;
    state.manualBanners = state.manualBanners.filter((m) => !(m.title === target.title && m.date === fmtDate(target.cnStart)));
    banners = projectBanners(rawBanners);
    save();
    refreshPlans();
  });

  $('#btnManualBanner').addEventListener('click', () => {
    const title = $('#manualTitle').value.trim() || '手动目标卡池';
    const date = $('#manualDate').value;
    if (!date) { toast('请选择卡池日期'); return; }
    state.manualBanners.push({ title, date });
    $('#manualTitle').value = '';
    banners = projectBanners(rawBanners);
    save();
    refreshPlans();
    toast('已添加手动目标');
  });

  $('#btnSim').addEventListener('click', runSimulation);
  $('#btnCopyMats').addEventListener('click', copyMaterials);

  $('#btnExport').addEventListener('click', exportPlan);
  $('#btnImport').addEventListener('click', () => $('#importFile').click());
  $('#importFile').addEventListener('change', importPlan);
  $('#btnReset').addEventListener('click', () => {
    if (!confirm('恢复默认设置？当前输入会被清空。')) return;
    localStorage.removeItem(STORAGE_KEY);
    location.reload();
  });
}

function refreshPlans() {
  buildPlans();
  renderDashboard();
  renderBanners();
  renderQuartzSummary();
  renderAP();
}

function syncInputs() {
  $('#stones').value = state.assets.stones;
  $('#tickets').value = state.assets.tickets;
  $('#paid').value = state.assets.paid;
  $('#pity').value = state.assets.pity;
  $('#extra').value = state.assets.extra;
  $$('[data-income]').forEach((el) => { el.value = state.income[el.dataset.income] ?? 0; });
  $('#offset').value = state.offsetMonths;
  $('#apCurrent').value = state.ap.current;
  $('#apCap').value = state.ap.cap;
  $('#gold').value = state.ap.gold;
  $('#silver').value = state.ap.silver;
  $('#bronze').value = state.ap.bronze;
  if ($('#confidence')) $('#confidence').value = state.confidence ?? 0.9;
  renderIncomeTotal();
}

function renderIncomeTotal() {
  const inc = incomeForDays(state.income, 30.4375, 0);
  $('#incomeTotal').textContent = fmtInt(inc.stones);
  $('#incomeTickets').textContent = fmtInt(inc.tickets);
}

/* ---------------- 导入导出 ---------------- */

async function copyMaterials() {
  if (!servant) { toast('请先选择从者'); return; }
  const rows = materialRows().filter((m) => m.deficit > 0);
  if (!rows.length) { toast('没有素材缺口'); return; }
  const text = [
    `${servant.name} 素材缺口（灵基 + 技能 310）`,
    ...rows.map((m) => `${m.name} x${m.deficit}${m.farm ? `（${m.farm.spot} · ${m.farm.apPerDrop} AP/个）` : ''}`),
    `预计 AP：${fmtInt(rows.reduce((s, m) => s + m.ap, 0))}`,
  ].join('\n');
  try {
    await navigator.clipboard.writeText(text);
    toast('素材清单已复制');
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
    toast('素材清单已复制');
  }
}

function exportPlan() {
  const data = { ...state };
  delete data.cache;
  delete data.farmCache;
  delete data.servantCache;
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `fgo-plan-${todayKey()}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
  toast('规划已导出');
}

function importPlan(e) {
  const file = e.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const data = JSON.parse(String(reader.result));
      Object.assign(state, {
        ...DEFAULT_STATE,
        ...data,
        assets: { ...DEFAULT_STATE.assets, ...(data.assets || {}) },
        income: { ...DEFAULT_STATE.income, ...(data.income || {}) },
        ap: { ...DEFAULT_STATE.ap, ...(data.ap || {}) },
      });
      save();
      syncInputs();
      banners = projectBanners(rawBanners);
      refreshPlans();
      renderMaterials();
      toast('规划已导入');
    } catch {
      toast('导入失败：文件不是有效 JSON');
    }
  };
  reader.readAsText(file);
}

/* ---------------- 初始化 ---------------- */

function initTabs() {
  $$('[data-tab]').forEach((el) => {
    el.addEventListener('click', (e) => {
      e.preventDefault();
      setTab(el.dataset.tab);
    });
  });
  const hash = location.hash.replace('#', '');
  if (['dashboard', 'quartz', 'materials', 'ap', 'sim', 'about'].includes(hash)) setTab(hash);
}

function initModal() {
  $('#btnServant').addEventListener('click', openModal);
  $('#btnChangeServant').addEventListener('click', openModal);
  $$('[data-close-modal]').forEach((el) => el.addEventListener('click', closeModal));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeModal(); });

  $('#btnSearch').addEventListener('click', searchServants);
  $('#svtSearch').addEventListener('keydown', (e) => { if (e.key === 'Enter') searchServants(); });
  $('#rosterChips').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-roster]');
    if (!btn) return;
    $('#svtSearch').value = btn.dataset.roster;
    searchServants();
  });
  $('#svtResults').addEventListener('click', (e) => {
    const row = e.target.closest('[data-pick]');
    if (!row) return;
    const id = Number(row.dataset.pick);
    if (!id) { toast('该从者暂无 Atlas 游戏数据，可先查看 Mooncell 资料'); return; }
    loadServantById(id, row.dataset.name, row.dataset.region || 'CN');
  });
  $('#btnOffline').addEventListener('click', () => { closeModal(); useFallback(); });
}

function init() {
  initTabs();
  initModal();
  bindInputs();
  syncInputs();
  renderSources();
  renderAll();

  const cached = state.servantCache?.data;
  if (cached && (cached.displayName || cached.name) === state.servantName) {
    servant = cached;
    renderAll();
    loadBanners(cached.displayName || cached.name);
    loadFarms(cached);
  } else if (state.servantName === '摩根' && !state.servantRegion) {
    servant = structuredClone(MORGAN_FALLBACK);
    servant.displayName = '摩根';
    servant.region = 'CN';
    renderAll();
    loadBanners('摩根');
    loadFarms(servant);
    refreshMorgan();
  } else if (state.servantName) {
    loadServantByName(state.servantName);
  } else {
    useFallback();
  }

  loadCatalog().catch(() => {});
  $('#footUpdated').textContent = `页面数据：${todayKey()}`;
}

function renderSources() {
  const el = $('#sourceList');
  if (!el) return;
  el.innerHTML = SOURCES.map((s) => `
    <li>
      <div><a href="${s.href}" target="_blank" rel="noreferrer noopener">${esc(s.label)}</a><br><span>${esc(s.note)}</span></div>
      <span>↗</span>
    </li>`).join('');
}

init();
