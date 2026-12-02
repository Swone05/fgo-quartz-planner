// 核心计算：全部为纯函数，可单独测试。
export const RATE_UP = 0.008;      // 五星单 UP 概率
export const PITY = 330;           // 确定召唤（天井）抽数
export const PULL_COST = 3;        // 每抽圣晶石
export const BONUS_EVERY = 10;     // 每 10 次召唤赠送 1 次
export const NATURAL_AP_PER_DAY = 288;

export function totalPullsByPaid(paid) {
  paid = Math.max(0, Math.floor(paid));
  return paid + Math.floor(paid / BONUS_EVERY);
}

/** 现有石头 + 呼符，考虑十一连赠送，最多能抽几发。 */
export function pullsFrom(stones, tickets = 0, includeBonus = true) {
  const paid = Math.max(0, Math.floor(stones / PULL_COST)) + Math.max(0, Math.floor(tickets));
  return includeBonus ? totalPullsByPaid(paid) : paid;
}

/** 想抽 total 发，至少需要多少付费抽（不含赠抽）。 */
export function paidPullsFor(total) {
  total = Math.max(0, Math.ceil(total));
  if (total === 0) return 0;
  let lo = 0, hi = total;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (totalPullsByPaid(mid) >= total) hi = mid;
    else lo = mid + 1;
  }
  return lo;
}

/** 想抽 total 发，在已有 tickets 张呼符时，还需要多少圣晶石。 */
export function stonesForPulls(total, tickets = 0) {
  const needPaid = paidPullsFor(total);
  const fromTickets = Math.min(Math.max(0, tickets), needPaid);
  return Math.max(0, needPaid - fromTickets) * PULL_COST;
}

/** 抽 n 发，至少出一张 UP 五星的概率；counter 为当前保底计数。 */
export function probAtLeastOne(pulls, counter = 0) {
  pulls = Math.max(0, Math.floor(pulls));
  counter = Math.max(0, Math.floor(counter));
  if (counter + pulls >= PITY) return 1;
  return 1 - Math.pow(1 - RATE_UP, pulls);
}

/** 达到目标把握所需抽数（受天井限制）。 */
export function pullsForConfidence(confidence, counter = 0) {
  const cap = Math.max(0, PITY - Math.max(0, counter));
  if (confidence >= 1) return cap;
  if (confidence <= 0) return 0;
  const natural = Math.ceil(Math.log(1 - confidence) / Math.log(1 - RATE_UP));
  return Math.min(natural, cap);
}

/** 天井还差多少抽；已触发则返回 0。 */
export function pityRemaining(counter = 0) {
  return Math.max(0, PITY - Math.max(0, counter));
}

export function parseTs(ts) {
  return new Date(Number(ts) * 1000);
}

export function startOfDay(d) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

export function daysBetween(from, to) {
  const a = startOfDay(from).getTime();
  const b = startOfDay(to).getTime();
  return Math.round((b - a) / 86400000);
}

export function addMonths(date, months) {
  const d = new Date(date);
  const day = d.getDate();
  d.setMonth(d.getMonth() + Number(months || 0));
  if (d.getDate() < day) d.setDate(0);
  return d;
}

export function fmtDate(d) {
  const x = new Date(d);
  const p = (n) => String(n).padStart(2, '0');
  return `${x.getFullYear()}-${p(x.getMonth() + 1)}-${p(x.getDate())}`;
}

export function fmtInt(n) {
  return Math.round(Number(n) || 0).toLocaleString('zh-CN');
}

export function fmtPct(p, digits = 1) {
  return `${(Number(p) * 100).toFixed(digits)}%`;
}

export const INCOME_META = [
  { key: 'login',   label: '每日登录', color: '#3b82f6' },
  { key: 'weekly',  label: '周常任务', color: '#22d3ee' },
  { key: 'event',   label: '活动奖励', color: '#818cf8' },
  { key: 'main',    label: '主线 / 幕间', color: '#38bdf8' },
  { key: 'maint',   label: '维护 / 纪念', color: '#a5b4fc' },
  { key: 'extra',   label: '额外收入', color: '#e8c56a' },
];

/**
 * 从今天到目标日的收入明细。
 * income: { loginPerDay, weeklyStones, weeklyTickets, eventStones, eventTickets, mainStones, maintStones }
 * extraStones: 用户填写的一次性额外收入。
 */
export function incomeForDays(income, days, extraStones = 0) {
  const d = Math.max(0, Number(days) || 0);
  const sources = [];
  const push = (key, stones, tickets = 0) => {
    const meta = INCOME_META.find((m) => m.key === key);
    sources.push({ key, label: meta.label, color: meta.color, stones: stones, tickets: tickets });
  };
  push('login', (income.loginPerDay || 0) * d);
  push('weekly', (income.weeklyStones || 0) * d / 7, (income.weeklyTickets || 0) * d / 7);
  push('event', (income.eventStones || 0) * d / 30.4375, (income.eventTickets || 0) * d / 30.4375);
  push('main', (income.mainStones || 0) * d / 30.4375);
  push('maint', (income.maintStones || 0) * d / 30.4375);
  if (extraStones) push('extra', Number(extraStones) || 0);
  const stones = sources.reduce((s, x) => s + x.stones, 0);
  const tickets = sources.reduce((s, x) => s + x.tickets, 0);
  return { sources, stones, tickets };
}

/** 某一天（从 start 起）累计的石头与呼符。 */
export function projectedAt(income, start, target, baseStones = 0, baseTickets = 0, extraStones = 0) {
  const days = Math.max(0, daysBetween(start, target));
  const inc = incomeForDays(income, days, extraStones);
  const stones = Math.max(0, baseStones) + inc.stones;
  const tickets = Math.max(0, baseTickets) + inc.tickets;
  return {
    days,
    sources: inc.sources,
    stones: Math.floor(stones),
    tickets: Math.floor(tickets),
    pulls: pullsFrom(stones, tickets),
  };
}

/** 把 SMW「道具一览关卡」解析成关卡列表（带 Mooncell 链接）。 */
export function farmsFromSMW(raw) {
  const list = Array.isArray(raw) ? raw : (raw ? [raw] : []);
  const out = [];
  for (const row of list) {
    const text = row && row['关卡链接'] && row['关卡链接'].item && row['关卡链接'].item[0];
    if (!text) continue;
    const links = [...String(text).matchAll(/\[\[([^\]|#]+)(?:#([^\]|]+))?\|([^\]]+)\]\]/g)]
      .map((m) => ({ page: m[1].trim(), anchor: (m[2] || '').trim(), label: m[3].trim() }));
    const m = String(text).match(/\(\s*([\d.]+)\s*AP\s*\/\s*([\d.]+)%\s*\)/);
    if (!links.length || !m) continue;
    const apPerDrop = Number(m[1]);
    const rate = Number(m[2]);
    const target = links[2] || links[1] || links[0];
    out.push({
      chapter: links[0]?.label || '',
      spot: links[1]?.label || '',
      quest: links[2]?.label || '',
      url: target ? `https://fgo.wiki/w/${encodeURIComponent(target.page)}${target.anchor ? `#${encodeURIComponent(target.anchor)}` : ''}` : '',
      apPerDrop,
      rate,
      apPerRun: Number((apPerDrop * rate / 100).toFixed(1)),
    });
  }
  return out.sort((a, b) => a.apPerDrop - b.apPerDrop).slice(0, 3);
}

const CLASS_LABELS = {
  saber: 'Saber', archer: 'Archer', lancer: 'Lancer', rider: 'Rider',
  caster: 'Caster', assassin: 'Assassin', berserker: 'Berserker',
  shielder: 'Shielder', ruler: 'Ruler', avenger: 'Avenger',
  alterEgo: 'Alterego', moonCancer: 'MoonCancer', foreigner: 'Foreigner',
  pretender: 'Pretender', beast: 'Beast', beastII: 'Beast II', grandCaster: 'Grand Caster',
};

function collectStages(obj, multiplier = 1) {
  const map = new Map();
  let qp = 0;
  let crystal = 0;
  if (!obj) return { items: [], qp: 0 };
  for (const stage of Object.values(obj)) {
    if (!stage) continue;
    qp += (Number(stage.qp) || 0) * multiplier;
    for (const entry of stage.items || []) {
      const item = entry.item;
      if (!item) continue;
      const amount = (Number(entry.amount) || 0) * multiplier;
      if (!amount) continue;
      const key = String(item.id || item.name);
      const cur = map.get(key) || {
        id: item.id, name: item.name, icon: item.icon, amount: 0,
      };
      cur.amount += amount;
      map.set(key, cur);
      if (item.name === '传承结晶') crystal += amount;
    }
  }
  return { items: [...map.values()], qp };
}

/** 把 Atlas nice servant 压缩成本站需要的结构。 */
export function normalizeAtlasServant(raw) {
  if (!raw || !raw.id) throw new Error('从者数据不完整');
  const asc = collectStages(raw.ascensionMaterials, 1);
  const skills = collectStages(raw.skillMaterials, 3);
  const face = raw.extraAssets?.faces?.ascension?.['1']
    || raw.extraAssets?.faces?.ascension?.['2']
    || raw.extraAssets?.faces?.ascension?.['3']
    || (raw.id ? `https://static.atlasacademy.io/CN/Faces/f_${raw.id}0.png` : '');
  return {
    id: raw.id,
    name: raw.name,
    className: raw.className,
    classLabel: CLASS_LABELS[raw.className] || raw.className || '',
    rarity: raw.rarity || 0,
    face,
    ascension: asc.items,
    skills: skills.items,
    qp: { ascension: asc.qp, skills: skills.qp },
    source: 'atlas',
  };
}

/** 合并灵基 + 技能素材（按名称去重），并给出总计。 */
export function mergeMaterials(servant) {
  const map = new Map();
  for (const kind of ['ascension', 'skills']) {
    for (const item of servant[kind] || []) {
      const key = item.name;
      const cur = map.get(key) || { ...item, amount: 0, ascension: 0, skills: 0 };
      cur[kind] = (cur[kind] || 0) + item.amount;
      cur.amount += item.amount;
      cur.icon = cur.icon || item.icon;
      map.set(key, cur);
    }
  }
  return [...map.values()];
}

export function apBudget(ap, days) {
  const d = Math.max(0, Number(days) || 0);
  const cap = Math.max(1, Number(ap.cap) || 160);
  const natural = NATURAL_AP_PER_DAY * d;
  const apples = (Number(ap.gold) || 0) * cap
    + (Number(ap.silver) || 0) * cap * 0.5
    + (Number(ap.bronze) || 0) * cap * 0.1;
  const current = Math.max(0, Number(ap.current) || 0);
  return {
    days: d,
    natural: Math.floor(natural),
    apples: Math.floor(apples),
    current,
    total: Math.floor(current + natural + apples),
    daily: NATURAL_AP_PER_DAY,
  };
}

/** 简单的本地日期键，用于缓存。 */
export function todayKey() {
  return fmtDate(new Date());
}
