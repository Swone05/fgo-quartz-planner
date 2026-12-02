# 迦勒底规划室 · 国服 B 服圣晶石 / 素材 / 体力规划

一个纯前端的 FGO 国服 B 服规划网页：选一位从者，自动读取「千里眼」卡池、素材需求和 Free 本效率，算出攒石来源、抽卡概率与 AP 预算。

**在线地址**：<https://swone05.github.io/fgo-quartz-planner/>  
**仓库**：<https://github.com/Swone05/fgo-quartz-planner>

## 运行

浏览器直接打开 `index.html` 会因 ES Module 的同源限制而失败，需要起一个本地静态服务器：

```powershell
cd fgo-planner
python -m http.server 8787
```

然后访问 <http://127.0.0.1:8787/>。

也可以双击 `启动.bat`（会尝试 `py` / `python`）。

## 对应需求

1. **攒石规划**：选择从者后，按 Mooncell 的日服卡池记录 + 千里眼偏移（默认 +12 月）换算国服预计时间，列出最近几个 UP 池；每个池子给出届时圣晶石、可抽数、至少一宝概率，并把石头拆成「现有 / 每日登录 / 周常 / 活动 / 主线幕间 / 维护纪念 / 额外」来源。**卡池标题可点击跳转 Mooncell 对应页面。**
2. **素材规划**：读取 Atlas Academy 的灵基再临、技能 310 素材（含 QP）；每项素材匹配 Mooncell「道具一览关卡」的最高效率关卡（AP/个、掉率），**素材名、关卡名均可点击跳转 Mooncell**，并提示活动商店优先。
3. **体力规划**：输入当前 AP、AP 上限、苹果库存，按 288 AP/天自回体计算到最近卡池前的可用 AP，对比素材需求，给出缺口、需要多少管 AP，以及每日素材分配。
4. **智能搜索**：本地合并 Atlas CN/JP 从者目录与 Mooncell 中文名，支持外号/简称/拼音（王姐、蛾子、妖兰、术呆、烟雾镜、yaolan 等），并标出 **国服未实装（日服先行）** 的从者；日服先行从者可查看日文素材并按千里眼规划卡池。
5. **额外功能**：330 抽保底 / 十一连模拟器、千里眼偏移切换、目标把握（50/80/90/95/保底）、手动添加目标卡池、素材库存与完成度、复制素材清单、规划 JSON 导入导出、本地自动存档、手机适配。

## 数据来源

- **Atlas Academy API**（`api.atlasacademy.io`）：CN 区从者中文名、职阶、头像、灵基/技能素材、QP。
- **Mooncell / fgo.wiki**：卡池记录与推荐从者（SMW `#ask`）、素材效率（`道具一览关卡` 属性）。
- **Chaldea**：规划口径参考。

页面会实时请求上述公开接口；网络失败时回退到内置摩根示例数据，并在页面上标注「内置快照」。

## 计算口径

- 3 圣晶石 = 1 抽；30 石 = 11 连（每 10 次召唤赠送 1 次）。
- 单 UP 五星概率 0.8%；330 抽确定召唤，呼符计入次数。
- 千里眼偏移默认为 +12 个月，仅用于「大概规划」，国服实际排期可能提前或延后。
- 素材 AP 为按掉率折算的期望值，未计入关卡首通、羁绊、QP 等收益。
- 苹果：金 = 100% AP 上限，银 = 50%，铜 = 10%。

## 目录

```
index.html      页面结构
styles.css      蓝色主题样式
app.js          交互、数据请求与渲染
core.js         纯计算（概率、攒石、AP、素材解析）
data.js         内置示例数据与默认配置
tools/e2e.mjs   Edge headless + CDP 自检脚本
```

## 部署到 GitHub Pages

仓库是纯静态站点，直接部署根目录即可：

```powershell
# 在 fgo-planner 目录
git init
git add .
git commit -m "FGO CN planner"
gh repo create <你的用户名>/fgo-quartz-planner --public --source . --remote origin --push
gh api -X POST repos/<你的用户名>/fgo-quartz-planner/pages `
  -f "source[branch]=main" -f "source[path]=/"
```

成功后访问 `https://<你的用户名>.github.io/fgo-quartz-planner/`。

**费用**：GitHub 公共仓库 + Pages 免费；软限制约 1GB 站点、100GB/月流量、10 次构建/小时，个人规划工具远低于限制。无需服务器、数据库或 GitHub Actions；自定义域名可选（域名注册本身可能收费）。Atlas / Mooncell 接口免费。

## 说明

非官方工具，数据可能滞后；重要抽卡/素材决策请以游戏内公告为准。所有输入只保存在本机 `localStorage`。
