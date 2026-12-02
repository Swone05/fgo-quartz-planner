// 内置快照：网络不可用时也能演示完整流程。
// 素材数据来自 Atlas Academy「nice」从者数据，人工整理为紧凑结构。

export const ROSTER = [
  '摩根',
  '阿尔托莉雅·卡斯特',
  '奥伯龙',
  '妖精骑士兰斯洛特',
  '杀生院祈荒',
  '太空伊什塔尔',
  '库库尔坎',
  '特斯卡特利波卡',
  '吉尔伽美什',
  '梅林',
  '斯卡哈·斯卡蒂',
  '阿瓦隆女士',
  '阿尔托莉雅·潘德拉贡',
  '贞德',
];

const ICON = (id) => `https://static.atlasacademy.io/CN/Items/${id}.png`;

export const MORGAN_FALLBACK = {
  id: 704000,
  name: '摩根',
  className: 'berserker',
  classLabel: 'Berserker',
  rarity: 5,
  face: 'https://static.atlasacademy.io/CN/Faces/f_7040000.png',
  source: 'snapshot',
  qp: { ascension: 4400000, skills: 163200000 },
  ascension: [
    { id: 7007, name: '狂阶银棋', icon: ICON(7007), amount: 17 },
    { id: 6511, name: '禁断书页', icon: ICON(6511), amount: 8 },
    { id: 7107, name: '狂阶金像', icon: ICON(7107), amount: 17 },
    { id: 6514, name: '人工生命体幼体', icon: ICON(6514), amount: 10 },
    { id: 6525, name: '智慧之圣甲虫像', icon: ICON(6525), amount: 6 },
    { id: 6542, name: '真理之卵', icon: ICON(6542), amount: 5 },
  ],
  skills: [
    { id: 6007, name: '狂之辉石', icon: ICON(6007), amount: 51 },
    { id: 6107, name: '狂之魔石', icon: ICON(6107), amount: 51 },
    { id: 6207, name: '狂之秘石', icon: ICON(6207), amount: 51 },
    { id: 6514, name: '人工生命体幼体', icon: ICON(6514), amount: 45 },
    { id: 6511, name: '禁断书页', icon: ICON(6511), amount: 45 },
    { id: 6546, name: '悠久果实', icon: ICON(6546), amount: 45 },
    { id: 6550, name: '梦幻的鳞粉', icon: ICON(6550), amount: 72 },
    { id: 6999, name: '传承结晶', icon: ICON(6999), amount: 3 },
  ],
};

// 日服原始日期，页面会按「千里眼偏移」换算成国服预计日期。
export const MORGAN_BANNERS = [
  { title: '见鬼去吧！ 南瓜农场屠杀推荐召唤3', page: '见鬼去吧！ 南瓜农场屠杀推荐召唤3', start: 1789894800, end: 1791345540 },
  { title: '「乡愁永巡刻盘 过去的迦勒底」开幕前夕纪念活动 第2弹推荐召唤', page: '「乡愁永巡刻盘 过去的迦勒底」开幕前夕纪念活动 第2弹推荐召唤', start: 1779267600, end: 1779854340 },
  { title: '复刻 水怪危机推荐召唤', page: '复刻 水怪危机推荐召唤', start: 1773910800, end: 1775707140 },
  { title: '「第2部 终章」开幕！ 从者全骑推荐召唤', page: '「第2部 终章」开幕！ 从者全骑推荐召唤', start: 1765357200, end: 1767193140 },
  { title: '「Road to 终章」第5次发布纪念 摩根推荐召唤', page: '「Road to 终章」第5次发布纪念 摩根推荐召唤', start: 1762160400, end: 1762747140 },
];

// 外号 / 简称 / 拼音 → 规范中文名。搜索时会先展开别名，再做前缀与包含匹配。
export const ALIASES = {
  '王姐': ['摩根'], '妖精王': ['摩根'], 'morgan': ['摩根'], 'mo': ['摩根'],
  '蛾子': ['奥伯龙'], '奥宝': ['奥伯龙'], 'oberon': ['奥伯龙'],
  '妖兰': ['妖精骑士兰斯洛特'], 'yaolan': ['妖精骑士兰斯洛特'],
  '妖高': ['妖精骑士高文'], '妖崔': ['妖精骑士崔斯坦'],
  '术呆': ['阿尔托莉雅·卡斯特'], 'c呆': ['阿尔托莉雅·卡斯特'], 'castoria': ['阿尔托莉雅·卡斯特'],
  '院院': ['杀生院祈荒'], '杀生院': ['杀生院祈荒'], '菩萨': ['杀生院祈荒'],
  '宇宙凛': ['太空伊什塔尔'], '太空凛': ['太空伊什塔尔'],
  '烟雾镜': ['特斯卡特利波卡'], '特斯卡': ['特斯卡特利波卡'],
  '大姐姐': ['库库尔坎'], '库库': ['库库尔坎'], 'kukulkan': ['库库尔坎'],
  '金闪闪': ['吉尔伽美什'], '闪闪': ['吉尔伽美什'], '金皮卡': ['吉尔伽美什'],
  '女梅林': ['阿瓦隆女士'], '泳装梅林': ['阿瓦隆女士'],
  '紫发老太婆': ['斯卡哈·斯卡蒂'], 'cba': ['斯卡哈·斯卡蒂'], 'rba': ['斯卡哈·斯卡蒂(Ruler)'],
  '呆毛': ['阿尔托莉雅·潘德拉贡'], '蓝呆': ['阿尔托莉雅·潘德拉贡'], 'saber': ['阿尔托莉雅·潘德拉贡'],
  '黑呆': ['阿尔托莉雅·潘德拉贡〔Alter〕'], '枪呆': ['阿尔托莉雅·潘德拉贡(Lancer)'],
  '弓呆': ['阿尔托莉雅·潘德拉贡(Archer)'], '尺呆': ['阿尔托莉雅·潘德拉贡(Ruler)'],
  '村姑': ['贞德'], '黑贞': ['贞德〔Alter〕'], '学妹': ['玛修·基列莱特'],
  '老福': ['夏洛克·福尔摩斯'], '政哥哥': ['始皇帝'], '超人熊': ['超人俄里翁'],
  '神祖': ['罗穆路斯·奎里努斯'], '双子': ['狄俄斯库里'], '姜子牙': ['太公望'],
  '狗哥': ['库·丘林'], '黑狗': ['库·丘林〔Alter〕'], '奶光': ['源赖光'],
  '酒吞': ['酒吞童子'], '茨木': ['茨木童子'], '天草': ['天草四郎'],
  'x毛': ['谜之女主角X'], '黑x毛': ['谜之女主角X〔Alter〕'],
  '北斋': ['葛饰北斋'], '阿比': ['阿比盖尔·威廉姆斯'],
  '迦摩': ['迦摩'], '爱神': ['迦摩'], '莉莉丝': ['谜之Alterego·Λ'], '溶解莉莉丝': ['谜之Alterego·Λ'],
  '羽蛇神': ['魁札尔·科亚特尔'], 'bb': ['BB'], '弓凛': ['伊什塔尔'],
  '枪凛': ['埃列什基伽勒'], '艾蕾': ['埃列什基伽勒'],
  '青子': ['苍崎青子'], '有珠': ['久远寺有珠'],
  '谦信': ['上杉谦信'], '信长': ['织田信长'],
};

export const DEFAULT_INCOME = {
  loginPerDay: 1,
  weeklyStones: 4,
  weeklyTickets: 1,
  eventStones: 80,
  eventTickets: 4,
  mainStones: 20,
  maintStones: 20,
};

export const INCOME_PRESETS = {
  casual: { label: '休闲', loginPerDay: 1, weeklyStones: 4, weeklyTickets: 1, eventStones: 30, eventTickets: 2, mainStones: 10, maintStones: 10 },
  normal: { ...DEFAULT_INCOME },
  hardcore: { label: '全勤', loginPerDay: 1, weeklyStones: 4, weeklyTickets: 1, eventStones: 150, eventTickets: 8, mainStones: 40, maintStones: 30 },
};

export const DEFAULT_STATE = {
  version: 1,
  servantName: '摩根',
  offsetMonths: 12,
  assets: { stones: 300, tickets: 12, paid: 0, pity: 0, extra: 0 },
  income: { ...DEFAULT_INCOME },
  ap: { current: 120, cap: 160, gold: 5, silver: 5, bronze: 10 },
  owned: {},
  manualBanners: [],
  checked: {},
};

export const CLASS_COLORS = {
  saber: '#4f7cff', archer: '#e05a5a', lancer: '#e0a63a', rider: '#3fb6a8',
  caster: '#8a6cf0', assassin: '#6b7f9e', berserker: '#c95a4e', shielder: '#5fa8d3',
  ruler: '#d4b45a', avenger: '#7d5ba6', alterEgo: '#b06fd0', moonCancer: '#d06f9e',
  foreigner: '#5a8fbf', pretender: '#9a7b4f',
};

export const SOURCES = [
  { label: 'Atlas Academy API', href: 'https://api.atlasacademy.io/docs', note: '从者、素材、中文名' },
  { label: 'Mooncell · fgo.wiki', href: 'https://fgo.wiki', note: '卡池千里眼、素材效率' },
  { label: 'Chaldea', href: 'https://chaldea.center', note: '素材规划参考' },
];
